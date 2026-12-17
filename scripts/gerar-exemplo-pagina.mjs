#!/usr/bin/env node
// Atualiza a prévia da página de captura com compras reais de todas as áreas.
//   node scripts/sample-digest.mjs --niche todas --uf PR,SC --dias 3 --enrich --out saida
//   node scripts/gerar-exemplo-pagina.mjs saida/compras.json
// Escreve entre <script id="exemplo-data"> ... </script> em public/index.html:
//   - areas: cada área com o total do período inteiro (todas as compras do arquivo)
//   - compras: até 12 por área (as publicadas mais recentemente, com prazo ainda longe), para a prévia
//   - stats: os números que a página cita (ritmo por dia, % até R$ 80 mil, % com item exclusivo ME/EPP...)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { truncate, sentenceCase, titleCase, parseBRT, fmtDateTimeBR } from '../src/text.js';
import { classificar, NICHOS, OUTROS, ORDEM } from '../src/niches.js';

const POR_AREA = 12;
const origem = process.argv[2];
if (!origem) { console.error('Uso: node scripts/gerar-exemplo-pagina.mjs <compras.json>'); process.exit(1); }
const todas = JSON.parse(fs.readFileSync(origem, 'utf8'));
if (!Array.isArray(todas) || !todas.length) { console.error('Arquivo sem compras.'); process.exit(1); }
for (const b of todas) b.area ??= classificar(b).area;

// ---- números da medição ----
const diaDe = (iso) => fmtDateTimeBR(parseBRT(iso)).split(' ')[0];
const pubs = todas.map((b) => b.publicadoEm).filter(Boolean).sort();
const diasDistintos = new Set(pubs.map(diaDe)).size || 1;
const ano = parseBRT(pubs.at(-1)).getUTCFullYear();
const periodo = `entre ${diaDe(pubs[0])} e ${diaDe(pubs.at(-1))}/${ano}`;
const comValor = todas.filter((b) => b.valor != null);
const ate80 = comValor.filter((b) => b.valor <= 80000);
const comItens = todas.filter((b) => b.itens?.total);
const excl = (b) => b.itens?.exclusivos > 0;
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const stats = {
  total: todas.length,
  dias: diasDistintos,
  porDia: Math.round(todas.length / diasDistintos),
  nAreas: new Set(todas.map((b) => b.area)).size,
  pctAte80: pct(ate80.length, comValor.length),
  pctExcl: pct(comItens.filter(excl).length, comItens.length),
  pctExclAte80: pct(ate80.filter((b) => b.itens?.total).filter(excl).length, ate80.filter((b) => b.itens?.total).length),
  pctOutros: pct(todas.filter((b) => b.area === OUTROS.chave).length, todas.length),
};

// ---- áreas, da maior para a menor; "outros" por último ----
const cont = {};
for (const b of todas) cont[b.area] = (cont[b.area] || 0) + 1;
const nomeCurto = (k) => (k === OUTROS.chave ? OUTROS : NICHOS[k]);
const areas = Object.keys(cont)
  .sort((a, b) => (a === OUTROS.chave) - (b === OUTROS.chave) || cont[b] - cont[a] || ORDEM.indexOf(a) - ORDEM.indexOf(b))
  .map((k) => ({ chave: k, nome: nomeCurto(k).nome, curto: nomeCurto(k).curto, total: cont[k] }));

// ---- compras da prévia: por área, as mais recentes com prazo ainda longe ----
const agora = Date.now();
const longe = (b) => (parseBRT(b.encerramento)?.getTime() ?? 0) > agora + 36 * 3600 * 1000;
const escolhidas = [];
for (const a of areas) {
  const lista = todas.filter((b) => b.area === a.chave);
  const boas = lista.filter(longe).sort((x, y) => (y.publicadoEm > x.publicadoEm ? 1 : -1));
  const resto = lista.filter((b) => !longe(b)).sort((x, y) => (y.publicadoEm > x.publicadoEm ? 1 : -1));
  escolhidas.push(...[...boas, ...resto].slice(0, POR_AREA));
}

const compras = escolhidas.map((b) => ({
  id: b.id,
  area: b.area,
  objeto: truncate(sentenceCase(b.objeto), 200),
  orgao: titleCase(b.orgao),
  municipio: b.municipio,
  uf: b.uf,
  modalidade: b.modalidade,
  valor: b.valor ?? null,
  encerramento: b.encerramento,
  link: b.link,
  itens: b.itens?.total ?? 0,
  exclusivos: b.itens?.exclusivos ?? 0,
  amostra: (b.itens?.amostra ?? []).slice(0, 2).map((d) => truncate(d, 70)),
}));

const dados = { geradoEm: new Date().toISOString(), periodo, stats, areas, compras };
// O caractere "menor que" vira escape unicode: nada que venha do PNCP consegue fechar a tag script.
const json = JSON.stringify(dados)
  .replace(/</g, '\\u003c')
  .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
  .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');

const arq = fileURLToPath(new URL('../public/index.html', import.meta.url));
const html = fs.readFileSync(arq, 'utf8');
const re = /(<script type="application\/json" id="exemplo-data">)[\s\S]*?(<\/script>)/;
if (!re.test(html)) { console.error('Bloco exemplo-data não encontrado em public/index.html'); process.exit(1); }
fs.writeFileSync(arq, html.replace(re, (_, a, b) => a + json + b));
console.log(`Prévia atualizada: ${compras.length} compras em ${areas.length} áreas (${periodo}); ${JSON.stringify(stats)}`);
