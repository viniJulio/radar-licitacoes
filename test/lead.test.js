// As funções do Cloudflare rodando contra um SQLite de verdade (node:sqlite) com o schema.sql.
// O D1 aceita o mesmo SQL; aqui só simulo a interface prepare().bind().run().
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as lead, onRequest as leadOther, limpaTermos } from '../functions/api/lead.js';
import { onRequestPost as event } from '../functions/api/event.js';

let sqlite, env;
const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema);
  env = { DB: { prepare: (sql) => { const st = sqlite.prepare(sql); return { bind: (...a) => ({ run: async () => st.run(...a) }) }; } } };
});

const req = (body, { origin = 'https://radar.example', headers = {} } = {}) =>
  new Request('https://radar.example/api/lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const send = (body, opts) => lead({ request: req(body, opts), env });
const rows = () => sqlite.prepare('SELECT * FROM leads ORDER BY id').all().map((r) => ({ ...r }));
const ok = { email: 'Maria@Loja.com.br ', consent: true, origem: 'Grupo-TI' };

test('passo 1: grava e-mail normalizado, origem e consentimento', async () => {
  const r = await send(ok);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  const [l] = rows();
  assert.equal(l.email, 'maria@loja.com.br');
  assert.equal(l.origem, 'grupo-ti');
  assert.ok(l.consent_at && l.created_at && l.updated_at);
  assert.equal(l.ufs, null);
  assert.equal(l.fundador, null);
});

test('passo 2 completa o cadastro', async () => {
  await send(ok);
  await send({ ...ok, ufs: ['SC', 'PR'], areas: ['ti', 'obras', 'ti'], termos: 'switch, cabeamento', canal: 'whatsapp', fundador: true });
  assert.equal(rows().length, 1);
  const [l] = rows();
  assert.equal(l.ufs, 'PR,SC');
  assert.equal(l.areas, 'obras,ti');
  assert.equal(l.termos, 'switch, cabeamento');
  assert.equal(l.canal, 'whatsapp');
  assert.equal(l.fundador, 1);
});

test('reenviar o passo 1 não apaga as preferências já salvas', async () => {
  await send({ ...ok, ufs: ['PR'], areas: ['saude'], termos: 'licença', canal: 'telegram', fundador: true });
  await send({ email: 'maria@loja.com.br', consent: true, origem: 'outro' });
  const [l] = rows();
  assert.equal(l.ufs, 'PR');
  assert.equal(l.areas, 'saude');
  assert.equal(l.canal, 'telegram');
  assert.equal(l.fundador, 1);
  assert.equal(l.origem, 'grupo-ti', 'a origem do primeiro contato é mantida');
});

test('fundador pode ser desmarcado depois (false não é "não informado")', async () => {
  await send({ ...ok, fundador: true });
  await send({ ...ok, fundador: false });
  assert.equal(rows()[0].fundador, 0);
});

test('e-mail inválido, ausente ou longo demais', async () => {
  for (const email of ['', 'sem-arroba', 'a@b', 'a@b.c', ' ', 'x'.repeat(250) + '@a.com']) {
    const r = await send({ email, consent: true });
    assert.equal(r.status, 400, email);
    assert.equal((await r.json()).error, 'email');
  }
  assert.equal(rows().length, 0);
});

test('sem consentimento não grava (só true vale)', async () => {
  for (const consent of [false, undefined, 'true', 1, null]) {
    const r = await send({ email: 'a@b.com', consent });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error, 'consent');
  }
  assert.equal(rows().length, 0);
});

test('campo isca: finge sucesso e não grava', async () => {
  const r = await send({ ...ok, website: 'http://spam' });
  assert.equal(r.status, 200);
  assert.equal(rows().length, 0);
});

test('valores fora da lista viram "não informado"', async () => {
  await send({ ...ok, ufs: ['SP', 'RJ'], areas: 'ti', canal: 'pombo', fundador: 'sim', termos: undefined });
  const [l] = rows();
  assert.equal(l.ufs, null);
  assert.equal(l.areas, null);
  assert.equal(l.canal, null);
  assert.equal(l.fundador, null);
});

test('UFs: ignora as que não existem e remove repetidas', async () => {
  await send({ ...ok, ufs: ['pr', 'PR', 'SP', 'sc'] });
  assert.equal(rows()[0].ufs, 'PR,SC');
});

test('termos: limpa controle e quebra de linha, corta em 200', async () => {
  assert.equal(limpaTermos('notebook,\nswitch\t\u0000 x'), 'notebook, switch x');
  assert.equal(limpaTermos('a'.repeat(500)).length, 200);
  assert.equal(limpaTermos(null), '');
  await send({ ...ok, termos: "'); DROP TABLE leads;--" });
  assert.equal(rows().length, 1, 'texto é parâmetro, não SQL');
  assert.equal(rows()[0].termos, "'); DROP TABLE leads;--");
});

test('origem do clique: só letras, números, hífen e sublinhado', async () => {
  await send({ ...ok, email: 'o@x.com', origem: '<script>alert(1)</script>' });
  assert.equal(rows()[0].origem, 'scriptalert1script');
});

test('Origin de outro site é recusado; sem Origin passa (curl, testes)', async () => {
  assert.equal((await send(ok, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await send(ok, { origin: 'lixo' })).status, 403);
  assert.equal(rows().length, 0);
  assert.equal((await send(ok, { origin: null })).status, 200);
});

test('JSON quebrado, vazio, lista ou corpo grande', async () => {
  assert.equal((await send('{nao e json')).status, 400);
  assert.equal((await send('null')).status, 400);
  assert.equal((await send('[1,2]')).status, 400);
  assert.equal((await send({ ...ok, termos: 'x'.repeat(5000) })).status, 413);
  assert.equal((await send('{}', { headers: { 'Content-Length': '99999' } })).status, 413);
  assert.equal(rows().length, 0);
});

test('sem binding DB devolve erro de configuração; erro do banco devolve 500', async () => {
  assert.equal((await lead({ request: req(ok), env: {} })).status, 500);
  const quebrado = { DB: { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('boom'); } }) }) } };
  const r = await lead({ request: req(ok), env: quebrado });
  assert.equal(r.status, 500);
  assert.equal((await r.json()).error, 'db');
});

test('outros métodos: 405', async () => {
  assert.equal((await leadOther()).status, 405);
});

// ---- eventos ----
const ev = (body, origin = 'https://radar.example') => event({
  request: new Request('https://radar.example/api/event', { method: 'POST', headers: origin ? { Origin: origin } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) }),
  env,
});
const evs = () => sqlite.prepare('SELECT type, tag FROM events ORDER BY id').all().map((r) => ({ ...r }));

test('eventos: grava tipos conhecidos, ignora o resto, sempre 204', async () => {
  for (const b of [{ type: 'view' }, { type: 'filtro', tag: 'me' }, { type: 'lead', tag: 'hero' }, { type: 'cta', tag: 'fundador' }]) assert.equal((await ev(b)).status, 204);
  assert.deepEqual(evs(), [{ type: 'view', tag: '' }, { type: 'filtro', tag: 'me' }, { type: 'lead', tag: 'hero' }, { type: 'cta', tag: 'fundador' }]);
  for (const b of [{ type: 'drop' }, 'lixo', null, { type: 'view', tag: '<x>' }]) assert.equal((await ev(b)).status, 204);
  assert.equal(evs().length, 5);
  assert.equal(evs().at(-1).tag, '', 'tag desconhecida vira vazia');
});

test('eventos: outro Origin e corpo grande são ignorados', async () => {
  assert.equal((await ev({ type: 'view' }, 'https://evil.example')).status, 204);
  assert.equal((await ev({ type: 'view', tag: 'x'.repeat(1000) })).status, 204);
  assert.equal(evs().length, 0);
});

test('áreas: só chaves conhecidas; lista vazia significa "todas" e sobrescreve; sem o campo não mexe', async () => {
  await send({ ...ok, areas: ['obras', 'hack', 'saude', '<b>'] });
  assert.equal(rows()[0].areas, 'obras,saude');
  await send({ email: 'maria@loja.com.br', consent: true });
  assert.equal(rows()[0].areas, 'obras,saude', 'passo 1 repetido não apaga');
  await send({ ...ok, areas: [] });
  assert.equal(rows()[0].areas, '', 'lista vazia = todas');
});

test('as áreas aceitas pelo backend são exatamente as do catálogo mais "outros"', async () => {
  const { NICHOS } = await import('../src/niches.js');
  for (const k of [...Object.keys(NICHOS), 'outros']) {
    await send({ email: `${k}@x.com`, consent: true, areas: [k] });
  }
  const salvas = rows().filter((r) => r.email.endsWith('@x.com')).map((r) => r.areas).sort();
  assert.deepEqual(salvas, [...Object.keys(NICHOS), 'outros'].sort(), 'alguma área do catálogo não passa no backend');
});

test('eventos novos: plano e bloqueado', async () => {
  for (const b of [{ type: 'plano', tag: 'completo' }, { type: 'bloqueado', tag: 'me' }, { type: 'filtro', tag: 'area' }]) assert.equal((await ev(b)).status, 204);
  assert.deepEqual(evs(), [{ type: 'plano', tag: 'completo' }, { type: 'bloqueado', tag: 'me' }, { type: 'filtro', tag: 'area' }]);
});
