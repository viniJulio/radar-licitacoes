import { test } from 'node:test';
import assert from 'node:assert/strict';
import { termRegex, compileFilter, matchBid, filterBids } from '../src/match.js';
import { filtroDoNicho, NICHOS } from '../src/niches.js';

const bid = (o) => ({ id: 'x', objeto: '', uf: 'PR', valor: 10000, modalidadeId: 6, ...o });

test('termo sem asterisco casa palavra inteira, com plural', () => {
  const { re } = termRegex('pao');
  assert.ok(re.test('aquisicao de pao frances'));
  assert.ok(!re.test('paes e bolos')); // plural irregular: o nicho lista "pao" e "paes" como termos separados
  assert.ok(!re.test('papel a4')); // "pao" não está em "papel"
  assert.ok(!re.test('espaco'));
  assert.ok(termRegex('computador').re.test('computadores novos'));
});

test('asterisco casa por prefixo', () => {
  const { re } = termRegex('aliment*');
  assert.ok(re.test('generos alimenticios'));
  assert.ok(re.test('alimentacao escolar'));
  assert.ok(!re.test('malimentado'));
});

test('expressão com espaços', () => {
  assert.ok(termRegex('material de limpeza').re.test('aquisicao de material de limpeza e higiene'));
  assert.ok(!termRegex('material de limpeza').re.test('material de escritorio'));
});

test('acentos e caixa não atrapalham (o texto é normalizado antes)', () => {
  const cf = compileFilter({ include: ['gêneros alimentícios'] });
  assert.ok(matchBid(bid({ objeto: 'AQUISIÇÃO DE GÊNEROS ALIMENTÍCIOS' }), cf).ok);
});

test('exclude vence include', () => {
  const cf = compileFilter({ include: ['obra'], exclude: ['mao de obra'] });
  assert.ok(matchBid(bid({ objeto: 'execução de obra de reforma' }), cf).ok);
  assert.ok(!matchBid(bid({ objeto: 'serviços de mão de obra para manutenção' }), cf).ok);
});

test('UF, faixa de valor e modalidade', () => {
  const cf = compileFilter({ include: ['pneu'], ufs: ['pr', 'SC'], minValor: 1000, maxValor: 50000, modalidades: [6] });
  assert.ok(matchBid(bid({ objeto: 'pneus' }), cf).ok);
  assert.ok(!matchBid(bid({ objeto: 'pneus', uf: 'SP' }), cf).ok);
  assert.ok(!matchBid(bid({ objeto: 'pneus', valor: 999 }), cf).ok);
  assert.ok(!matchBid(bid({ objeto: 'pneus', valor: 50001 }), cf).ok);
  assert.ok(!matchBid(bid({ objeto: 'pneus', modalidadeId: 8 }), cf).ok);
});

test('compra sem valor entra por padrão e sai com semValor:false', () => {
  assert.ok(matchBid(bid({ objeto: 'pneus', valor: null }), compileFilter({ include: ['pneu'], maxValor: 1000 })).ok);
  assert.ok(!matchBid(bid({ objeto: 'pneus', valor: null }), compileFilter({ include: ['pneu'], maxValor: 1000, semValor: false })).ok);
});

test('sem include aceita tudo que passa nos demais filtros', () => {
  assert.ok(matchBid(bid({ objeto: 'qualquer coisa' }), compileFilter({ ufs: ['PR'] })).ok);
});

test('filterBids devolve os termos que bateram', () => {
  const r = filterBids([bid({ objeto: 'Compra de notebook e impressora' })], { include: ['notebook', 'impressora', 'toner'] });
  assert.deepEqual(r[0].hits, ['notebook', 'impressora']);
});

test('todos os nichos compilam e têm termos', () => {
  for (const k of Object.keys(NICHOS)) {
    const f = filtroDoNicho(k);
    assert.ok(f.include.length > 3, k);
    assert.doesNotThrow(() => compileFilter(f), k);
  }
  assert.throws(() => filtroDoNicho('inexistente'), /Nicho desconhecido/);
});

// Casos que vieram de conferir amostras reais do PNCP: falsos positivos que já aconteceram.
test('calibragem: falsos positivos reais ficam de fora', () => {
  const casos = [
    ['ti', 'Contratação de serviços de transporte escolar com motorista e monitor'],
    ['ti', 'Monitoramento preventivo e apoio operacional de portaria'],
    ['ti', 'Aquisição de 20 mesas para computador destinadas ao laboratório de informática'],
    ['obras', 'Prestação de serviços de mão de obra para manutenção de veículos'],
    ['mobiliario', 'Credenciamento de clínicas e unidades móveis de atendimento veterinário'],
    ['mobiliario', 'Alienação de bens móveis inservíveis'],
    ['alimentos', 'Contratação de serviços de hospedagem e refeições'],
    ['limpeza', 'Aquisição de glicosímetros e lancetas descartáveis'],
    ['mobiliario', 'Prestação de serviços de hotelaria, apto individual, com ar condicionado'],
    ['ti', 'Credenciamento de leiloeiros oficiais, com sistema de informática'],
  ];
  for (const [nicho, objeto] of casos) {
    const [r] = filterBids([bid({ objeto })], filtroDoNicho(nicho));
    assert.equal(r, undefined, `${nicho}: "${objeto}" não deveria casar`);
  }
});

test('calibragem: casos que devem casar', () => {
  const casos = [
    ['ti', 'Aquisição de notebooks e impressoras para as escolas'],
    ['alimentos', 'Aquisição de gêneros alimentícios para a merenda escolar'],
    ['mobiliario', 'Registro de preços para aquisição de mobiliário escolar e cadeiras'],
    ['obras', 'Execução de obra de pavimentação e drenagem'],
    ['eventos', 'Locação de estrutura de sonorização para eventos'],
    ['combustivel', 'Fornecimento de óleo diesel S10 e gasolina comum'],
  ];
  for (const [nicho, objeto] of casos) {
    const [r] = filterBids([bid({ objeto })], filtroDoNicho(nicho));
    assert.ok(r, `${nicho}: "${objeto}" deveria casar`);
  }
});
