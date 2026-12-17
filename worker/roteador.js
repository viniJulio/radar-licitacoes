// O site inteiro como um Worker do Cloudflare: /api/* chama as mesmas funções de functions/api/* e o resto são os
// arquivos de public/ entregues por dentro do Worker. Assim o mesmo código roda no Cloudflare Pages ou como Worker.
//
// Modo demonstração (env.DEMO_MODE = "1"): nenhuma rota /api/* funciona (responde 404, e as páginas, ao ver o 404,
// viram uma demonstração navegável que não grava nada), uma faixa no topo avisa e o site pede aos buscadores para não indexar.
import * as lead from '../functions/api/lead.js';
import * as evento from '../functions/api/event.js';
import * as pedido from '../functions/api/pedido.js';
import * as webhook from '../functions/api/webhook-pagamento.js';
import * as conta from '../functions/api/conta/[acao].js';
import * as admin from '../functions/api/admin/[acao].js';

const ROTAS = { lead, event: evento, pedido, 'webhook-pagamento': webhook };
const COM_ACAO = { conta, admin }; // /api/conta/<ação> e /api/admin/<ação>
const METODOS = { GET: 'onRequestGet', POST: 'onRequestPost', PUT: 'onRequestPut', DELETE: 'onRequestDelete', HEAD: 'onRequestHead', OPTIONS: 'onRequestOptions' };

const json = (corpo, status) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

// ---- arquivos ----
const decodificados = new WeakMap();
function bytesDe(asset) {
  let b = decodificados.get(asset);
  if (!b) { const bin = atob(asset.b64); b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); decodificados.set(asset, b); }
  return b;
}

export const BANNER_DEMO = '<p class="demofaixa"><strong>Versão de demonstração.</strong> Nada é gravado, nenhum pagamento é feito e nenhum e-mail é enviado. Na entrada, qualquer e-mail e senha servem.</p>\n';

/** Arquivo para o caminho pedido: o próprio, "/" = index.html, ou "/assinar" = /assinar.html. Nulo se não existir. */
export function achar(pathname, assets) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return null; }
  if (p.includes('\0') || p.split('/').includes('..')) return null;
  if (p === '/') p = '/index.html';
  if (assets[p]) return { chave: p, asset: assets[p] };
  const ultimo = p.split('/').pop() ?? '';
  if (!ultimo.includes('.') && assets[`${p.replace(/\/$/, '')}.html`]) { const k = `${p.replace(/\/$/, '')}.html`; return { chave: k, asset: assets[k] }; }
  return null;
}

function cabecalhos(site, chave, asset, demo) {
  const h = new Headers({ 'Content-Type': asset.type });
  for (const r of site.rules) if (chave === r.prefix || chave.startsWith(r.prefix)) for (const [k, v] of Object.entries(r.headers)) h.set(k, v);
  h.set('Cache-Control', asset.type.startsWith('text/html') ? 'no-cache' : 'public, max-age=300');
  if (demo) h.set('X-Robots-Tag', 'noindex, nofollow');
  return h;
}

function servirArquivo(request, site, demo) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método não permitido', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const { pathname } = new URL(request.url);
  const achado = achar(pathname, site.assets);
  if (!achado) {
    const h = new Headers({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    for (const r of site.rules) for (const [k, v] of Object.entries(r.headers)) h.set(k, v);
    return new Response(request.method === 'HEAD' ? null : 'Página não encontrada.', { status: 404, headers: h });
  }
  const { chave, asset } = achado;
  const h = cabecalhos(site, chave, asset, demo);
  let corpo = bytesDe(asset);
  if (demo && asset.type.startsWith('text/html')) {
    corpo = new TextEncoder().encode(new TextDecoder().decode(corpo).replace('<header class="top">', BANNER_DEMO + '<header class="top">'));
  }
  return new Response(request.method === 'HEAD' ? null : corpo, { status: 200, headers: h });
}

// ---- rotas da API ----
async function chamarApi(request, env, ctx) {
  const partes = new URL(request.url).pathname.split('/').filter(Boolean); // ["api", "conta", "login"]
  const [, nome, acao, ...resto] = partes;
  let modulo = null, params = {};
  if (Object.hasOwn(ROTAS, nome ?? '') && acao === undefined) modulo = ROTAS[nome];
  else if (Object.hasOwn(COM_ACAO, nome ?? '') && acao !== undefined && resto.length === 0) { modulo = COM_ACAO[nome]; params = { acao }; }
  if (!modulo) return json({ ok: false, error: 'rota' }, 404);
  const especifico = modulo[METODOS[request.method]];
  const handler = especifico ?? modulo.onRequest;
  if (!handler) return json({ ok: false, error: 'metodo' }, 405);
  try { return await handler({ request, env, params, waitUntil: ctx?.waitUntil?.bind(ctx) ?? (() => {}), next: async () => json({ ok: false }, 404) }); }
  catch { return json({ ok: false, error: 'erro' }, 500); }
}

/** O Worker para um site já montado ({ assets, rules }). */
export function criarWorker(site) {
  return {
    async fetch(request, env = {}, ctx) {
      const { pathname } = new URL(request.url);
      const demo = String(env.DEMO_MODE ?? '') === '1';
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        if (demo) return json({ ok: false, error: 'demonstracao' }, 404);
        return chamarApi(request, env, ctx);
      }
      return servirArquivo(request, site, demo);
    },
  };
}
