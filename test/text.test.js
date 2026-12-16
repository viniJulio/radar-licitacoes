import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, escapeHtml, stripHtml, titleCase, truncate, sentenceCase, parseBRT, fmtDateTimeBR, ymdBR, prazoTexto, brl } from '../src/text.js';

test('norm tira acento, caixa e espaços', () => {
  assert.equal(norm('  AQUISIÇÃO   de  Pão  '), 'aquisicao de pao');
  assert.equal(norm(null), '');
});

test('escapeHtml escapa os cinco caracteres perigosos', () => {
  assert.equal(escapeHtml(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
});

test('stripHtml remove tags e entidades de texto digitado por órgão', () => {
  assert.equal(stripHtml('IMPRESSORA <p>MULTI&nbsp;<br>COLOR &amp; mais</p>'), 'IMPRESSORA MULTI COLOR & mais');
  assert.equal(stripHtml('2 < 3 e 5 > 4'), '2 < 3 e 5 > 4'); // não é tag
});

test('titleCase só mexe em texto todo minúsculo ou todo maiúsculo', () => {
  assert.equal(titleCase('Municipio de santo antonio da platina'), 'Municipio de Santo Antonio da Platina');
  assert.equal(titleCase('MUNICIPIO DE SAO PAULO'), 'Municipio de Sao Paulo');
  assert.equal(titleCase("Municipio de itapejara d'oeste"), "Municipio de Itapejara d'Oeste");
  assert.equal(titleCase('Prefeitura Municipal de Foz do Iguaçu'), 'Prefeitura Municipal de Foz do Iguaçu');
});

test('truncate corta em palavra e põe reticências', () => {
  const t = truncate('uma frase bem longa que precisa ser cortada em algum ponto razoável', 30);
  assert.ok(t.length <= 31);
  assert.ok(t.endsWith('…'));
  assert.equal(truncate('curto', 30), 'curto');
});

test('sentenceCase só age em texto todo maiúsculo', () => {
  assert.equal(sentenceCase('AQUISIÇÃO DE PÃO'), 'Aquisição de pão');
  assert.equal(sentenceCase('Aquisição de PNAE'), 'Aquisição de PNAE');
});

test('datas do PNCP são horário de Brasília', () => {
  const d = parseBRT('2026-12-24T08:00:01');
  assert.equal(d.toISOString(), '2026-12-24T11:00:00.000Z');
  assert.equal(fmtDateTimeBR(d), '24/12 08:00');
  assert.equal(parseBRT('lixo'), null);
  assert.equal(parseBRT(null), null);
});

test('ymdBR usa o dia de Brasília, não o de UTC', () => {
  // 01:30 UTC de 16/12 ainda é 22:30 de 15/12 em Brasília
  assert.equal(ymdBR(new Date('2026-12-16T01:30:00Z')), '20261215');
  assert.equal(ymdBR(new Date('2026-12-16T01:30:00Z'), 1), '20261216');
});

test('prazoTexto', () => {
  const now = new Date('2026-12-16T15:00:00Z'); // 12:00 em Brasília
  assert.equal(prazoTexto(parseBRT('2026-12-16T09:00:00'), now), 'encerrada');
  assert.equal(prazoTexto(parseBRT('2026-12-16T17:00:00'), now), 'hoje');
  assert.equal(prazoTexto(parseBRT('2026-12-16T13:00:00'), now), 'em 1 h');
  assert.equal(prazoTexto(parseBRT('2026-12-17T08:00:00'), now), 'amanhã');
  assert.equal(prazoTexto(parseBRT('2026-12-24T08:00:00'), now), 'em 8 dias');
  assert.equal(prazoTexto(null, now), '');
});

test('brl formata em reais', () => {
  assert.equal(brl(1234.5).replace(/ /g, ' '), 'R$ 1.234,50');
  assert.equal(brl(null), '');
});
