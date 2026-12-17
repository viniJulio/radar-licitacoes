// /api/admin/<ação> — só para o dono do serviço (Authorization: Bearer <ADMIN_TOKEN>).
//   POST resumo   { periodo, compras:[...] }  publica o resumo que os assinantes veem
//   POST liberar  { pedido }                  marca um pedido como pago (para cobrar fora do provedor, por exemplo Pix manual)
//   POST reenviar { email }                   gera uma senha nova e envia
import { json, iguaisSeguro, iso, normalizarEmail, textoLinha } from '../../../src/conta/seguranca.js';
import { liberarPedido, reenviarAcesso, AREAS_VALIDAS } from '../../../src/conta/servico.js';

const MAX_RESUMO = 1500000; // o D1 aceita linhas de até 2 MB
const MANTER = 14;          // resumos guardados

function autorizado(request, env) {
  const m = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '');
  return Boolean(env.ADMIN_TOKEN && m && iguaisSeguro(m[1], env.ADMIN_TOKEN));
}

const campo = (v, max) => textoLinha(v, max);
function compactar(b) {
  const out = {
    id: campo(b.id, 60), area: AREAS_VALIDAS.has(b.area) ? b.area : 'outros', objeto: campo(b.objeto, 240), orgao: campo(b.orgao, 120),
    municipio: campo(b.municipio, 80), uf: campo(b.uf, 2).toUpperCase(), modalidade: campo(b.modalidade, 40),
    valor: Number.isFinite(b.valor) ? b.valor : null, encerramento: campo(b.encerramento, 19), link: campo(b.link, 200),
    itens: Number.isInteger(b.itens) ? b.itens : 0, exclusivos: Number.isInteger(b.exclusivos) ? b.exclusivos : 0,
    amostra: Array.isArray(b.amostra) ? b.amostra.slice(0, 2).map((x) => campo(x, 90)) : [],
  };
  return /^https:\/\/pncp\.gov\.br\/app\/editais\//.test(out.link) && out.id && out.objeto ? out : null;
}

const ACOES = {
  async resumo({ request, env }) {
    const b = await request.json().catch(() => null);
    if (!b || !Array.isArray(b.compras) || b.compras.length < 1 || b.compras.length > 5000) return json({ ok: false, error: 'compras' }, 400);
    const compras = b.compras.map(compactar).filter(Boolean);
    if (!compras.length) return json({ ok: false, error: 'compras' }, 400);
    const texto = JSON.stringify(compras);
    if (texto.length > MAX_RESUMO) return json({ ok: false, error: 'grande_demais', bytes: texto.length }, 413);
    await env.DB.prepare('INSERT INTO resumos (gerado_em, periodo, json) VALUES (?1, ?2, ?3)').bind(iso(), campo(b.periodo, 60), texto).run();
    await env.DB.prepare(`DELETE FROM resumos WHERE id NOT IN (SELECT id FROM resumos ORDER BY id DESC LIMIT ${MANTER})`).run();
    return json({ ok: true, compras: compras.length, descartadas: b.compras.length - compras.length });
  },
  async liberar({ request, env }) {
    const b = await request.json().catch(() => ({}));
    const r = await liberarPedido(env, b.pedido, { provedor: 'manual', pagamentoId: campo(b.referencia, 80) || null });
    return json({ ok: r.ok, ...r }, r.status === 'nao_encontrado' ? 404 : 200);
  },
  async reenviar({ request, env }) {
    const b = await request.json().catch(() => ({}));
    const email = normalizarEmail(b.email);
    const conta = email && await env.DB.prepare('SELECT * FROM contas WHERE email = ?1').bind(email).first();
    if (!conta) return json({ ok: false, error: 'conta' }, 404);
    const r = await reenviarAcesso(env, conta);
    return json({ ok: r.ok, motivo: r.motivo ?? null, valeJa: r.valeJa });
  },
};

export async function onRequest({ request, env, params }) {
  const acao = Array.isArray(params?.acao) ? params.acao[0] : params?.acao;
  if (!Object.hasOwn(ACOES, acao)) return json({ ok: false, error: 'rota' }, 404);
  if (request.method !== 'POST') return json({ ok: false, error: 'metodo' }, 405);
  if (!env.DB || !env.ADMIN_TOKEN) return json({ ok: false, error: 'config' }, 503);
  if (!autorizado(request, env)) return json({ ok: false, error: 'nao_autorizado' }, 401);
  try { return await ACOES[acao]({ request, env }); } catch { return json({ ok: false, error: 'erro' }, 500); }
}
