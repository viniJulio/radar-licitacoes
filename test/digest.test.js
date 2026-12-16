import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toText, toHtml, toTelegram, ordenar, assunto } from '../src/digest.js';

const now = new Date('2026-12-16T15:00:00Z');
const mk = (o) => ({
  id: 'i', objeto: 'Aquisição de notebooks', orgao: 'MUNICIPIO DE TESTE', municipio: 'Curitiba', uf: 'PR', modalidade: 'Pregão - Eletrônico',
  valor: 50000, encerramento: '2026-12-20T09:00:00', link: 'https://pncp.gov.br/app/editais/1/2026/1', ...o,
});

test('ordenar põe quem fecha primeiro na frente e quem não tem data no fim', () => {
  const r = ordenar([mk({ id: 'c', encerramento: '2026-12-30T09:00:00' }), mk({ id: 'n', encerramento: null }), mk({ id: 'a', encerramento: '2026-12-18T09:00:00' })]);
  assert.deepEqual(r.map((b) => b.id), ['a', 'c', 'n']);
});

test('HTML escapa texto vindo do PNCP (nada de script ou imagem injetada)', () => {
  const mal = mk({ objeto: '<script>alert(1)</script><img src=x onerror=alert(2)>', orgao: '"><b>x</b>', municipio: '<i>y</i>' });
  const html = toHtml({ nome: 'Teste <b>', bids: [mal], now });
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('"><b>x'));
  assert.ok(html.includes('&lt;'));
  assert.ok(html.includes('Radar Teste &lt;b&gt;'));
});

test('HTML: link do edital presente e prazo em horário de Brasília', () => {
  const html = toHtml({ nome: 'TI', bids: [mk()], now });
  assert.ok(html.includes('href="https://pncp.gov.br/app/editais/1/2026/1"'));
  assert.ok(html.includes('20/12 09:00'));
  assert.ok(html.includes('em 4 dias'));
  assert.ok(html.includes('R$'));
});

test('texto: valor não informado e selo ME/EPP', () => {
  const t = toText({ nome: 'TI', bids: [mk({ valor: null, itens: { total: 3, exclusivos: 3, amostra: ['Notebook 16GB'] } }), mk({ itens: { total: 4, exclusivos: 1, amostra: [] } })], now });
  assert.match(t, /valor não informado/);
  assert.match(t, /exclusiva para ME\/EPP/);
  assert.match(t, /1 de 4 itens exclusivos para ME\/EPP/);
  assert.match(t, /Itens: Notebook 16GB/);
});

test('"total" maior que a lista mostrada avisa que há mais', () => {
  const t = toText({ nome: 'TI', bids: [mk()], total: 41, now });
  assert.match(t, /41 licitação/);
  assert.match(t, /…e mais 40\./);
});

test('Telegram: nenhuma mensagem passa de 4096 caracteres e nenhum item é cortado ao meio', () => {
  const bids = Array.from({ length: 40 }, (_, i) => mk({ id: String(i), objeto: 'Objeto longo '.repeat(30) + i, encerramento: `2026-12-${String(17 + (i % 10)).padStart(2, '0')}T09:00:00` }));
  const msgs = toTelegram({ nome: 'TI', bids, limite: 40, now });
  assert.ok(msgs.length > 1);
  for (const m of msgs) {
    assert.ok(m.length <= 4096, `mensagem com ${m.length}`);
    assert.equal((m.match(/<b>/g) || []).length, (m.match(/<\/b>/g) || []).length);
    assert.equal((m.match(/<a /g) || []).length, (m.match(/<\/a>/g) || []).length);
  }
  const todos = msgs.join('\n');
  for (let i = 0; i < 40; i++) assert.ok(todos.includes(`${i + 1}. `), `item ${i + 1}`);
});

test('Telegram: lista vazia gera uma mensagem de "nenhuma"', () => {
  const m = toTelegram({ nome: 'TI', bids: [], now });
  assert.equal(m.length, 1);
  assert.match(m[0], /Nenhuma/);
});

test('assunto no singular e no plural', () => {
  assert.match(assunto({ nome: 'TI', total: 1, now }), /1 licitação em/);
  assert.match(assunto({ nome: 'TI', total: 7, now }), /7 licitações em/);
  assert.match(assunto({ nome: 'TI', total: 0, now }), /nenhuma licitação nova/);
});
