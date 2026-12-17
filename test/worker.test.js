// O site como Worker: arquivos embutidos, cabeçalhos, rotas da API e modo demonstração.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { montarSite } from '../scripts/gerar-ativos.mjs';
import { criarWorker, achar, BANNER_DEMO } from '../worker/roteador.js';

const pub = fileURLToPath(new URL('../public/', import.meta.url));
const site = montarSite(pub);
const worker = criarWorker(site);
const get = (caminho, env = {}, init = {}) => worker.fetch(new Request(`https://radar.example${caminho}`, init), env);
const post = (caminho, env = {}, corpo = {}) => get(caminho, env, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });

test('cada arquivo de public/ é entregue idêntico ao do disco, com o tipo certo', async () => {
  const chaves = Object.keys(site.assets);
  assert.ok(chaves.length >= 12 && chaves.includes('/index.html') && chaves.includes('/demo-resumo.json'));
  assert.ok(!chaves.includes('/_headers'), 'o _headers vira regra, não é servido');
  for (const k of chaves) {
    const r = await get(k);
    assert.equal(r.status, 200, k);
    assert.equal(r.headers.get('content-type'), site.assets[k].type, k);
    const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
    assert.equal(sha(Buffer.from(await r.arrayBuffer())), sha(fs.readFileSync(path.join(pub, k.slice(1)))), `${k}: conteúdo igual ao do disco`);
  }
});

test('o pacote cabe no limite do Worker gratuito com folga', () => {
  const total = Object.values(site.assets).reduce((n, a) => n + a.b64.length, 0);
  assert.ok(total < 2 * 1024 * 1024, `arquivos embutidos: ${Math.round(total / 1024)} KiB em base64`);
});

test('cabeçalhos de segurança do _headers valem para todas as respostas, inclusive 404', async () => {
  for (const caminho of ['/', '/assinar', '/style.css', '/nao-existe']) {
    const r = await get(caminho);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', caminho);
    assert.equal(r.headers.get('x-frame-options'), 'DENY', caminho);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'; script-src 'self'; style-src 'self'/, caminho);
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/, caminho);
  }
});

test('endereços limpos, raiz, HEAD e cache', async () => {
  assert.equal((await get('/')).status, 200);
  assert.match(await (await get('/assinar')).text(), /Seus dados de contato/);
  assert.match(await (await get('/entrar/')).text(), /Área do assinante/);
  assert.equal((await get('/')).headers.get('cache-control'), 'no-cache');
  assert.match((await get('/style.css')).headers.get('cache-control'), /public, max-age=\d+/);
  const h = await get('/', {}, { method: 'HEAD' });
  assert.equal(h.status, 200);
  assert.equal((await h.text()), '');
  assert.equal((await get('/index.html', {}, { method: 'HEAD' })).headers.get('content-type'), 'text/html; charset=utf-8');
});

test('arquivo inexistente: 404 sem vazar nada; tentativas de sair da pasta não funcionam', async () => {
  for (const caminho of ['/nao-existe', '/nao-existe.js', '/../package.json', '/%2e%2e/package.json', '/a/../../etc/passwd', '/index.html%00.png', '/%E0%A4%A', '/_headers', '/.generated/ativos.json', '/schema.sql', '/wrangler.worker.jsonc']) {
    const r = await get(caminho);
    assert.equal(r.status, 404, caminho);
    assert.ok(!/ativos|schema|wrangler|root:/.test(await r.text()), caminho);
  }
  assert.equal(achar('/../x', site.assets), null);
  assert.equal(achar('/%zz', site.assets), null);
});

test('método não permitido em arquivo estático', async () => {
  for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const r = await get('/', {}, { method: m, body: m === 'DELETE' ? undefined : '{}' });
    assert.equal(r.status, 405, m);
    assert.equal(r.headers.get('allow'), 'GET, HEAD');
  }
});

test('API: cada rota chega na função certa (sem banco, as funções respondem "config")', async () => {
  for (const caminho of ['/api/lead', '/api/pedido', '/api/webhook-pagamento']) {
    const r = await post(caminho, {}, {});
    assert.ok([500, 503].includes(r.status), `${caminho}: ${r.status}`);
    assert.match(r.headers.get('content-type'), /json/);
  }
  assert.equal((await post('/api/conta/login', {}, {})).status, 500);
  assert.equal((await post('/api/admin/resumo', {}, {})).status, 503);
  assert.equal((await get('/api/event', {}, { method: 'POST', body: '{}' })).status, 204, 'event responde 204 mesmo sem banco, para a métrica nunca quebrar a página');
});

test('API: rotas que não existem, métodos errados e nomes herdados do objeto', async () => {
  for (const caminho of ['/api', '/api/', '/api/nada', '/api/conta', '/api/conta/login/extra', '/api/constructor', '/api/__proto__', '/api/toString', '/api/conta/__proto__', '/api/lead/x']) {
    const r = await get(caminho);
    assert.equal(r.status, 404, caminho);
    assert.deepEqual(await r.json(), { ok: false, error: 'rota' });
  }
  assert.equal((await get('/api/event')).status, 405);
  assert.equal((await get('/api/pedido')).status, 405);
  assert.equal((await get('/api/admin/resumo', { DB: {}, ADMIN_TOKEN: 'x' })).status, 405);
  assert.equal((await get('/api/conta/login', { DB: {} })).status, 405);
});

test('API: um erro dentro da função vira 500, não derruba o Worker', async () => {
  const env = { DB: { prepare() { throw new Error('boom'); } } };
  const r = await get('/api/conta/me', env, { headers: { Cookie: 'radar_sessao=abc' } });
  assert.equal(r.status, 500);
  assert.deepEqual(await r.json(), { ok: false, error: 'erro' });
});

test('modo demonstração: API desligada (404), faixa no topo, fora dos buscadores', async () => {
  const demo = { DEMO_MODE: '1' };
  for (const [metodo, caminho] of [['GET', '/api/conta/me'], ['POST', '/api/pedido'], ['POST', '/api/lead'], ['POST', '/api/conta/login'], ['POST', '/api/event'], ['POST', '/api/webhook-pagamento']]) {
    const r = await get(caminho, demo, { method: metodo, body: metodo === 'POST' ? '{}' : undefined });
    assert.equal(r.status, 404, caminho);
    assert.equal((await r.json()).error, 'demonstracao');
  }
  for (const caminho of ['/', '/assinar', '/entrar.html', '/conta.html']) {
    const r = await get(caminho, demo);
    const html = await r.text();
    assert.equal(html.split(BANNER_DEMO).length - 1, 1, `${caminho}: faixa exatamente uma vez`);
    assert.ok(html.indexOf(BANNER_DEMO) < html.indexOf('<header class="top">'), 'faixa acima do cabeçalho');
    assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
  const css = await get('/style.css', demo);
  assert.ok(!(await css.text()).includes('Versão de demonstração'));
  const normal = await get('/', {});
  assert.ok(!(await normal.text()).includes(BANNER_DEMO), 'fora da demonstração não há faixa');
  assert.equal(normal.headers.get('x-robots-tag'), null);
  for (const valor of ['0', '', undefined, 'true']) assert.ok(!(await (await get('/', { DEMO_MODE: valor })).text()).includes(BANNER_DEMO), `DEMO_MODE=${valor} não liga a demonstração`);
});

test('a prévia embutida bate com o que a página diz (números vêm da mesma medição)', async () => {
  const html = await (await get('/')).text();
  const dados = JSON.parse(/<script type="application\/json" id="exemplo-data">([\s\S]*?)<\/script>/.exec(html)[1]);
  const demo = JSON.parse(await (await get('/demo-resumo.json')).text());
  assert.equal(dados.stats.total > 0 && dados.areas.length >= 12, true);
  assert.deepEqual(demo.areas, dados.areas);
  assert.equal(demo.compras.length, dados.compras.length);
});
