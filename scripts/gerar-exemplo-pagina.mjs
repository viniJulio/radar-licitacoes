#!/usr/bin/env node
// Atualiza a prévia da página de captura com compras reais.
//   node scripts/gerar-exemplo-pagina.mjs saida/compras.json
// Gere o arquivo antes com: node scripts/sample-digest.mjs --niche ti --uf PR,SC --dias 5 --enrich --max 60 --out saida
// Escreve entre <script id="exemplo-data"> ... </script> em public/index.html.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { truncate, sentenceCase, titleCase, parseBRT, fmtDateTimeBR, ymdBR } from '../src/text.js';

const origem = process.argv[2];
if (!origem) { console.error('Uso: node scripts/gerar-exemplo-pagina.mjs <compras.json>'); process.exit(1); }
const compras = JSON.parse(fs.readFileSync(origem, 'utf8'));
if (!Array.isArray(compras) || !compras.length) { console.error('Arquivo sem compras.'); process.exit(1); }

const dia = (iso) => fmtDateTimeBR(parseBRT(iso)).split(' ')[0];
const pubs = compras.map((b) => b.publicadoEm).filter(Boolean).sort();
const periodo = pubs.length ? `entre ${dia(pubs[0])} e ${dia(pubs.at(-1))}/${parseBRT(pubs.at(-1)).getUTCFullYear()}` : '';

const itens = compras.map((b) => ({
  id: b.id,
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

const dados = { geradoEm: new Date().toISOString(), periodo, compras: itens };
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
console.log(`Prévia atualizada: ${itens.length} compras (${periodo}).`);
