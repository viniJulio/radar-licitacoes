import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classificar, NICHOS, ORDEM, OUTROS, nomeDaArea } from '../src/niches.js';
import { PLANOS, aplicarPlano, limitarCampos } from '../src/planos.js';
import { toTextAreas, toHtmlAreas, toTelegramAreas } from '../src/digest.js';

const bid = (o) => ({ id: String(Math.random()), objeto: '', uf: 'PR', valor: 50000, modalidadeId: 6, orgao: 'MUNICIPIO DE TESTE', municipio: 'Curitiba',
  modalidade: 'Pregão - Eletrônico', encerramento: '2026-12-30T09:00:00', link: 'https://pncp.gov.br/app/editais/1/2026/1', ...o });

test('toda área do catálogo tem lugar na ordem de prioridade (e vice-versa)', () => {
  assert.deepEqual([...ORDEM].sort(), Object.keys(NICHOS).sort());
});

test('classificar: área principal por objeto real', () => {
  const casos = [
    ['Aquisição de gêneros alimentícios para a merenda escolar', 'alimentos'],
    ['Fornecimento de cestas básicas', 'alimentos'],
    ['Registro de preços para aquisição de materiais de expediente', 'escritorio'],
    ['Aquisição de notebooks e impressoras', 'ti'],
    ['Contratação de solução de TIC com firewall e licenças', 'ti'],
    ['Aquisição de medicamentos e materiais hospitalares', 'saude'],
    ['Aquisição de caminhão-baú zero quilômetro', 'veiculos'],
    ['Locação de máquina pesada com operador', 'veiculos'],
    ['Execução de obra de pavimentação asfáltica, com materiais e mão de obra', 'obras'],
    ['Prestação de serviços de limpeza e conservação predial', 'servicos'],
    ['Manutenção preventiva e corretiva da rede de iluminação pública', 'manutencao'],
    ['Manutenção de aparelhos de ar condicionado', 'manutencao'],
    ['Aquisição de kits de material escolar', 'educacao'],
    ['Aquisição de caixas d\'água e lixeiras', 'ambiente'],
    ['Fornecimento de óleo diesel S10', 'combustivel'],
    ['Aquisição de uniformes escolares', 'uniformes'],
    ['Contratação de trios elétricos para o carnaval', 'eventos'],
    ['Aquisição de móveis planejados e cadeiras', 'mobiliario'],
  ];
  for (const [objeto, esperado] of casos) assert.equal(classificar(bid({ objeto })).area, esperado, objeto);
});

test('classificar: sem pista vira "outros"; várias pistas listam todas as áreas', () => {
  assert.equal(classificar(bid({ objeto: 'Revisão de contrato administrativo' })).area, OUTROS.chave);
  const c = classificar(bid({ objeto: 'Aquisição de notebooks e de material de expediente' }));
  assert.ok(c.areas.includes('ti') && c.areas.includes('escritorio'));
  assert.equal(c.area, 'ti', 'a ordem de prioridade decide a principal');
});

test('"mão de obra" não vira obra, mas obra com mão de obra continua sendo obra', () => {
  assert.notEqual(classificar(bid({ objeto: 'Prestação de serviços de mão de obra para manutenção de veículos' })).area, 'obras');
  assert.equal(classificar(bid({ objeto: 'Execução da obra de reforma, com fornecimento de materiais e mão de obra' })).area, 'obras');
});

test('nomeDaArea', () => {
  assert.equal(nomeDaArea('ti'), NICHOS.ti.nome);
  assert.equal(nomeDaArea('nao-existe'), OUTROS.nome);
});

// ---- planos ----
const lote = () => [
  ...Array.from({ length: 9 }, (_, i) => bid({ objeto: 'Aquisição de notebooks', area: 'ti', valor: 1000 * (i + 1), encerramento: `2026-12-${String(20 + i).padStart(2, '0')}T09:00:00`, itens: { total: 3, exclusivos: 3, amostra: ['Notebook'] } })),
  ...Array.from({ length: 3 }, (_, i) => bid({ objeto: 'Fornecimento de gêneros alimentícios', area: 'alimentos', encerramento: `2026-12-2${i}T09:00:00` })),
  bid({ objeto: 'Revisão de textos', area: 'outros' }),
];

test('plano grátis: no máximo 5 por área, mais urgentes primeiro, e "outros" por último', () => {
  const r = aplicarPlano(lote(), 'gratis');
  const ti = r.grupos.find((g) => g.chave === 'ti');
  assert.equal(ti.total, 9);
  assert.equal(ti.mostradas.length, 5);
  assert.equal(ti.ocultas, 4);
  assert.deepEqual(ti.mostradas.map((b) => b.encerramento.slice(8, 10)), ['20', '21', '22', '23', '24']);
  assert.equal(r.grupos.at(-1).chave, 'outros');
  assert.equal(r.grupos[0].chave, 'ti', 'maior área primeiro');
  assert.equal(r.total, 13);
  assert.equal(r.mostradasTotal, 9);
  assert.equal(r.ocultasTotal, 4);
});

test('plano grátis esconde valor, itens e marca ME/EPP; o original não muda', () => {
  const original = bid({ valor: 1234, itens: { total: 2, exclusivos: 2, amostra: ['x'] }, area: 'ti' });
  const livre = limitarCampos(original, 'gratis');
  assert.equal(livre.valor, null);
  assert.equal(livre.valorOculto, true);
  assert.equal(livre.itens, undefined);
  assert.equal(original.valor, 1234);
  assert.ok(original.itens);
  const completo = limitarCampos(original, 'completo');
  assert.equal(completo.valor, 1234);
  assert.ok(completo.itens);
});

test('plano completo: sem corte, com campos, e respeita as áreas escolhidas', () => {
  const todas = aplicarPlano(lote(), 'completo');
  assert.equal(todas.ocultasTotal, 0);
  assert.equal(todas.grupos.find((g) => g.chave === 'ti').mostradas.length, 9);
  const so = aplicarPlano(lote(), 'completo', { areas: ['alimentos'] });
  assert.deepEqual(so.grupos.map((g) => g.chave), ['alimentos']);
  // o grátis não aceita escolher áreas
  const gratis = aplicarPlano(lote(), 'gratis', { areas: ['alimentos'] });
  assert.ok(gratis.grupos.length > 1);
});

test('plano desconhecido falha com mensagem clara', () => {
  assert.throws(() => aplicarPlano([], 'vip'), /Plano desconhecido/);
  assert.throws(() => limitarCampos({}, 'vip'), /Plano desconhecido/);
});

test('limites do grátis e do completo são os que a página anuncia', () => {
  assert.equal(PLANOS.gratis.porArea, 5);
  assert.equal(PLANOS.gratis.valor, false);
  assert.equal(PLANOS.completo.porArea, Infinity);
});

// ---- resumo por área ----
const now = new Date('2026-12-16T15:00:00Z');

test('texto do plano grátis avisa os limites e o que ficou de fora', () => {
  const res = aplicarPlano(lote(), 'gratis');
  const t = toTextAreas({ nome: 'PR e SC', res, limites: PLANOS.gratis, now });
  assert.match(t, /== INFORMÁTICA, SOFTWARE E TELECOM \(9\) ==/);
  assert.match(t, /\+4 nesta área no plano completo/);
  assert.match(t, /valor: só no plano completo/);
  assert.match(t, /até 5 licitações por área, sem valor, sem lista de itens e sem a marca ME\/EPP/);
  assert.ok(!/exclusiva para ME\/EPP/.test(t), 'a marca ME/EPP não vaza no grátis');
  assert.ok(!/R\$ 1\.000/.test(t), 'o valor não vaza no grátis');
});

test('texto do plano completo mostra valor, itens e marca; sem aviso de limite', () => {
  const res = aplicarPlano(lote(), 'completo');
  const t = toTextAreas({ nome: 'PR e SC', res, limites: PLANOS.completo, now });
  assert.match(t, /R\$ 1\.000,00/);
  assert.match(t, /exclusiva para ME\/EPP/);
  assert.match(t, /Itens: Notebook/);
  assert.ok(!/plano completo\./.test(t));
});

test('HTML por área escapa texto externo e mantém o rodapé do grátis', () => {
  const mal = bid({ objeto: '<img src=x onerror=alert(1)>', orgao: '"><script>x</script>', area: 'ti' });
  const html = toHtmlAreas({ nome: 'PR e SC', res: aplicarPlano([mal], 'gratis'), limites: PLANOS.gratis, now });
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script>x'));
  assert.match(html, /No plano grátis/);
});

test('Telegram por área: cada mensagem cabe em 4096 e as áreas aparecem', () => {
  const muitos = Array.from({ length: 40 }, (_, i) => bid({ objeto: 'Objeto longo '.repeat(25) + i, area: ['ti', 'obras', 'saude', 'alimentos'][i % 4] }));
  const msgs = toTelegramAreas({ nome: 'PR e SC', res: aplicarPlano(muitos, 'completo'), limites: PLANOS.completo, now });
  for (const m of msgs) assert.ok(m.length <= 4096, `mensagem com ${m.length}`);
  assert.ok(msgs.join('\n').includes('Obras, engenharia'));
  assert.equal(toTelegramAreas({ nome: 'X', res: aplicarPlano([], 'gratis'), limites: PLANOS.gratis, now })[0].includes('Nenhuma'), true);
});

import { compactarCompra } from '../src/resumo.js';
test('compactarCompra: formato enxuto da página e da área do assinante', () => {
  const c = compactarCompra({ id: 'x', area: 'ti', objeto: 'AQUISIÇÃO DE NOTEBOOKS', orgao: 'MUNICIPIO DE TESTE', municipio: 'Curitiba', uf: 'PR', modalidade: 'Dispensa', valor: 10, encerramento: '2027-01-10T09:00:00', link: 'https://pncp.gov.br/app/editais/1/2026/1', itens: { total: 3, exclusivos: 2, amostra: ['a', 'b', 'c'] }, publicadoEm: 'x', cnpj: 'sobra' });
  assert.deepEqual(Object.keys(c).sort(), ['amostra', 'area', 'encerramento', 'exclusivos', 'id', 'itens', 'link', 'modalidade', 'municipio', 'objeto', 'orgao', 'uf', 'valor']);
  assert.equal(c.objeto, 'Aquisição de notebooks');
  assert.equal(c.orgao, 'Municipio de Teste');
  assert.equal(c.itens, 3);
  assert.equal(c.exclusivos, 2);
  assert.equal(c.amostra.length, 2);
  assert.equal(compactarCompra({ ...c, itens: undefined, valor: undefined }).itens, 0);
});
