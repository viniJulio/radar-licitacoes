#!/usr/bin/env node
// Gera um resumo real a partir do PNCP.
//   NODE_USE_ENV_PROXY=1 node scripts/sample-digest.mjs --niche ti --uf PR,SC --dias 1 --max 20 --enrich
// Opções:
//   --niche   chave de src/niches.js (padrão: ti) ou "todas": todas as áreas, agrupadas, nos planos grátis e completo
//   --areas   (só com todas) áreas do plano completo, separadas por vírgula; vazio = todas
//   --incluir termos extras separados por vírgula     --excluir termos a eliminar
//   --uf      UFs separadas por vírgula (vazio = Brasil)
//   --dias    publicadas nos últimos N dias (padrão 1)
//   --modalidades ids separados por vírgula (padrão 6,8,4)
//   --min / --max-valor   faixa de valor em reais
//   --me      só compras com item exclusivo para ME/EPP (exige --enrich)
//   --enrich  lê os itens de cada compra encontrada (1 chamada por compra; até --enrich-max, padrão 200, ou 800 com "todas")
//   --max     limite de compras no resumo (padrão 30)
//   --out     pasta de saída (padrão ./saida)
import fs from 'node:fs';
import path from 'node:path';
import { NICHOS, filtroDoNicho, classificar } from '../src/niches.js';
import { PLANOS, aplicarPlano } from '../src/planos.js';
import { filterBids } from '../src/match.js';
import { publishedBids, aindaAberta, fetchItems, resumoItens, MODALIDADES_PADRAO } from '../src/pncp.js';
import { ymdBR } from '../src/text.js';
import { toText, toHtml, toTelegram, assunto, ordenar, toTextAreas, toHtmlAreas, toTelegramAreas } from '../src/digest.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
const lista = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

const niche = args.niche ?? 'ti';
const todas = niche === 'todas';
if (!todas && !NICHOS[niche]) { console.error(`Área desconhecida: ${niche}. Opções: ${Object.keys(NICHOS).join(', ')}, todas`); process.exit(1); }
const ufs = lista(args.uf).map((u) => u.toUpperCase());
const dias = Number(args.dias ?? 1);
const modalidades = lista(args.modalidades).map(Number);
const mods = modalidades.length ? modalidades : MODALIDADES_PADRAO;
const max = Number(args.max ?? 30);
const outDir = path.resolve(args.out ?? 'saida');
const now = new Date();

const extras = {
  include: lista(args.incluir), exclude: lista(args.excluir), ufs,
  minValor: args.min ? Number(args.min) : null, maxValor: args['max-valor'] ? Number(args['max-valor']) : null,
};
// "todas": só UF e faixa de valor filtram; a área vem da classificação
const filtro = todas ? { include: extras.include, exclude: extras.exclude, ufs, minValor: extras.minValor, maxValor: extras.maxValor } : filtroDoNicho(niche, extras);
const nomeDoResumo = todas ? `${ufs.join(' e ') || 'Brasil'} · todas as áreas` : NICHOS[niche].nome;

console.error(`${todas ? 'Todas as áreas' : 'Área: ' + NICHOS[niche].nome} | UFs: ${ufs.join(',') || 'Brasil'} | últimos ${dias} dia(s) | modalidades ${mods.join(',')}`);
const t0 = Date.now();
let lidas = 0;
const encontradas = [];
for (const mod of mods) {
  // com UF informada, uma chamada por UF (a API aceita uma UF por vez)
  for (const uf of ufs.length ? ufs : [undefined]) {
    for await (const b of publishedBids({
      dataInicial: ymdBR(now, -(dias - 1)), dataFinal: ymdBR(now), modalidade: mod, uf,
      onPage: ({ pagina, totalPaginas }) => process.stderr.write(`\r  modalidade ${mod}${uf ? ' ' + uf : ''}: página ${pagina}/${totalPaginas}   `),
    })) {
      lidas++;
      if (aindaAberta(b, now)) encontradas.push(b);
    }
  }
}
process.stderr.write('\n');
let achadas = filterBids(encontradas, filtro);
if (todas) for (const b of achadas) b.area = classificar(b).area;
console.error(`Lidas ${lidas} compras publicadas, ${encontradas.length} ainda abertas, ${achadas.length} ${todas ? 'no filtro' : 'na área'} (${Math.round((Date.now() - t0) / 1000)} s)`);

if (args.enrich || args.me) {
  let i = 0;
  const alvo = achadas.slice(0, Number(args['enrich-max'] ?? (todas ? 800 : 200)));
  async function worker() {
    while (i < alvo.length) {
      const b = alvo[i++];
      try { b.itens = resumoItens(await fetchItems(b)); } catch { /* segue sem itens */ }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (args.me) achadas = alvo.filter((b) => b.itens?.exclusivos > 0);
  console.error(`Itens lidos para ${alvo.length} compras${args.me ? `; ${achadas.length} com item exclusivo ME/EPP` : ''}`);
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'compras.json'), JSON.stringify(achadas, null, 2));

if (todas) {
  // um resumo por plano: o grátis (limites) e o completo (tudo, nas áreas escolhidas)
  for (const plano of ['gratis', 'completo']) {
    const res = aplicarPlano(achadas, plano, { areas: lista(args.areas) });
    const d = { nome: nomeDoResumo, res, limites: PLANOS[plano], now };
    fs.writeFileSync(path.join(outDir, `resumo-${plano}.txt`), toTextAreas(d));
    fs.writeFileSync(path.join(outDir, `resumo-${plano}.html`), toHtmlAreas(d));
    fs.writeFileSync(path.join(outDir, `resumo-${plano}.telegram.json`), JSON.stringify(toTelegramAreas(d), null, 2));
    console.error(`Plano ${PLANOS[plano].nome}: ${res.mostradasTotal} de ${res.total} licitações em ${res.grupos.length} áreas`);
  }
  console.error(`Arquivos em ${outDir}`);
} else {
  const nome = nomeDoResumo;
  const data = { nome, bids: ordenar(achadas).slice(0, max), total: achadas.length, now, limite: max };
  fs.writeFileSync(path.join(outDir, 'resumo.txt'), toText(data));
  fs.writeFileSync(path.join(outDir, 'resumo.html'), toHtml(data));
  fs.writeFileSync(path.join(outDir, 'resumo.telegram.json'), JSON.stringify(toTelegram(data), null, 2));
  console.error(`${assunto({ nome, total: achadas.length, now })}\nArquivos em ${outDir}`);
}
