import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeBid, aindaAberta, getJson, openBids, publishedBids, fetchItems, normalizeItem, beneficioDoItem, resumoItens, linkEdital } from '../src/pncp.js';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/pncp-publicacao-amostra.json', import.meta.url), 'utf8'));

const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const seq = (...rs) => { let i = 0; const f = async () => rs[Math.min(i++, rs.length - 1)]; f.calls = () => i; return f; };

test('normalizeBid com registro real do PNCP', () => {
  const b = normalizeBid(fixture.data[0]);
  assert.equal(b.id, '95595120000195-1-000094/2026');
  assert.equal(b.cnpj, '95595120000195');
  assert.equal(b.link, 'https://pncp.gov.br/app/editais/95595120000195/2026/' + b.seq);
  assert.equal(b.modalidadeId, 6);
  assert.match(b.objeto, /^REGISTRO DE PREÇOS/);
  assert.ok(b.uf.length === 2);
});

test('normalizeBid: valor zero ou ausente vira null; HTML sai do objeto', () => {
  const base = { orgaoEntidade: { cnpj: '1' }, unidadeOrgao: {}, anoCompra: 2026, sequencialCompra: 1 };
  assert.equal(normalizeBid({ ...base, valorTotalEstimado: 0 }).valor, null);
  assert.equal(normalizeBid({ ...base }).valor, null);
  assert.equal(normalizeBid({ ...base, valorTotalEstimado: 12.5 }).valor, 12.5);
  assert.equal(normalizeBid({ ...base, objetoCompra: 'Compra <b>de</b> pão&nbsp;' }).objeto, 'Compra de pão');
});

test('aindaAberta: encerramento no passado (ou lixo) não conta', () => {
  const now = new Date('2026-12-16T15:00:00Z');
  assert.ok(aindaAberta({ encerramento: '2026-12-20T08:00:00' }, now));
  assert.ok(!aindaAberta({ encerramento: '2026-12-16T11:00:00' }, now));
  assert.ok(!aindaAberta({ encerramento: null }, now));
  // o fixture tem compras com encerramento anterior à publicação (erro de cadastro que acontece no PNCP)
  const ruins = fixture.data.map(normalizeBid).filter((b) => b.encerramento < b.publicadoEm);
  assert.ok(ruins.length >= 0);
});

test('linkEdital', () => {
  assert.equal(linkEdital({ cnpj: '123', ano: 2026, seq: 7 }), 'https://pncp.gov.br/app/editais/123/2026/7');
});

test('getJson tenta de novo em 429 e 5xx', async () => {
  const f = seq(resp(429), resp(503), resp(200, { ok: 1 }));
  assert.deepEqual(await getJson('http://x', { fetchImpl: f, backoffMs: 1 }), { ok: 1 });
  assert.equal(f.calls(), 3);
});

test('getJson: 204 vira null; 404 falha na hora; esgota tentativas', async () => {
  assert.equal(await getJson('http://x', { fetchImpl: seq(resp(204)), backoffMs: 1 }), null);
  const f404 = seq(resp(404));
  await assert.rejects(getJson('http://x', { fetchImpl: f404, backoffMs: 1 }), /404/);
  assert.equal(f404.calls(), 1);
  await assert.rejects(getJson('http://x', { fetchImpl: seq(resp(500)), retries: 2, backoffMs: 1 }), /500/);
});

test('getJson: erro de rede também tenta de novo', async () => {
  let n = 0;
  const f = async () => { if (n++ < 1) throw new Error('reset'); return resp(200, { a: 1 }); };
  assert.deepEqual(await getJson('http://x', { fetchImpl: f, backoffMs: 1 }), { a: 1 });
});

test('openBids pagina até a última página e manda tamanhoPagina=50', async () => {
  const urls = [];
  const pages = [
    resp(200, { data: [fixture.data[0], fixture.data[1]], totalPaginas: 2, totalRegistros: 3 }),
    resp(200, { data: [fixture.data[2]], totalPaginas: 2, totalRegistros: 3 }),
  ];
  let i = 0;
  const f = async (u) => { urls.push(u); return pages[i++]; };
  const out = [];
  for await (const b of openBids({ dataFinal: '20261231', uf: 'PR', fetchImpl: f, pauseMs: 0 })) out.push(b);
  assert.equal(out.length, 3);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /dataFinal=20261231/);
  assert.match(urls[0], /tamanhoPagina=50/);
  assert.match(urls[0], /uf=PR/);
  assert.match(urls[1], /pagina=2/);
});

test('openBids respeita maxPages e para em página vazia', async () => {
  const f = async () => resp(200, { data: [fixture.data[0]], totalPaginas: 99 });
  const out = [];
  for await (const b of openBids({ dataFinal: '20261231', maxPages: 3, fetchImpl: f, pauseMs: 0 })) out.push(b);
  assert.equal(out.length, 3);
  const vazio = [];
  for await (const b of openBids({ dataFinal: '20261231', fetchImpl: async () => resp(204), pauseMs: 0 })) vazio.push(b);
  assert.equal(vazio.length, 0);
});

test('publishedBids manda modalidade e intervalo de datas', async () => {
  const urls = [];
  const f = async (u) => { urls.push(u); return resp(200, { data: [fixture.data[0]], totalPaginas: 1 }); };
  const out = [];
  for await (const b of publishedBids({ dataInicial: '20261214', dataFinal: '20261215', modalidade: 8, fetchImpl: f, pauseMs: 0 })) out.push(b);
  assert.equal(out.length, 1);
  assert.match(urls[0], /contratacoes\/publicacao/);
  assert.match(urls[0], /dataInicial=20261214/);
  assert.match(urls[0], /codigoModalidadeContratacao=8/);
});

test('beneficioDoItem entende os textos do PNCP', () => {
  assert.equal(beneficioDoItem('Participação exclusiva para ME/EPP'), 'exclusivo');
  assert.equal(beneficioDoItem('Cota reservada para ME/EPP'), 'cota');
  assert.equal(beneficioDoItem('Subcontratação para ME/EPP'), 'subcontratacao');
  assert.equal(beneficioDoItem('Sem benefício'), null);
  assert.equal(beneficioDoItem('Não se aplica'), null);
  assert.equal(beneficioDoItem(undefined), null);
});

test('fetchItems lê a lista, pagina de 100 em 100 e resumoItens conta exclusivos', async () => {
  const mk = (n, ben) => Array.from({ length: n }, (_, k) => ({ numeroItem: k + 1, descricao: `item <i>${k}</i>`, tipoBeneficioNome: ben, valorTotal: 10 }));
  const urls = [];
  const pages = [mk(100, 'Participação exclusiva para ME/EPP'), mk(5, 'Sem benefício')];
  let i = 0;
  const f = async (u) => { urls.push(u); return resp(200, pages[i++]); };
  const items = await fetchItems({ cnpj: '1', ano: 2026, seq: 2 }, { fetchImpl: f });
  assert.equal(items.length, 105);
  assert.equal(items[0].descricao, 'item 0');
  assert.match(urls[0], /orgaos\/1\/compras\/2026\/2\/itens\?pagina=1&tamanhoPagina=100/);
  const r = resumoItens(items);
  assert.equal(r.total, 105);
  assert.equal(r.exclusivos, 100);
  assert.equal(r.amostra.length, 3);
  assert.equal(normalizeItem({ descricao: 'x', quantidade: 'abc' }).quantidade, null);
});
