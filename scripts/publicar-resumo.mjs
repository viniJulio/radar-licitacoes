#!/usr/bin/env node
// Publica o resumo do dia na área do assinante.
//   node scripts/sample-digest.mjs --niche todas --uf PR,SC --dias 3 --enrich --out saida
//   SITE_URL=https://seu-site ADMIN_TOKEN=... node scripts/publicar-resumo.mjs saida/compras.json
// Use --simular para só conferir o que seria enviado. O ADMIN_TOKEN é o mesmo segredo configurado no Cloudflare; não o grave em arquivos.
import fs from 'node:fs';
import { compactarCompra } from '../src/resumo.js';
import { classificar } from '../src/niches.js';
import { parseBRT, fmtDateTimeBR } from '../src/text.js';

const args = process.argv.slice(2);
const simular = args.includes('--simular');
const arquivo = args.find((a) => !a.startsWith('--'));
if (!arquivo) { console.error('Uso: node scripts/publicar-resumo.mjs <compras.json> [--simular]'); process.exit(1); }
const brutas = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
if (!Array.isArray(brutas) || !brutas.length) { console.error('Arquivo sem compras.'); process.exit(1); }
for (const b of brutas) b.area ??= classificar(b).area;

const compras = brutas.map(compactarCompra);
const dias = brutas.map((b) => b.publicadoEm).filter(Boolean).sort();
const dia = (iso) => fmtDateTimeBR(parseBRT(iso)).split(' ')[0];
const periodo = dias.length ? `entre ${dia(dias[0])} e ${dia(dias.at(-1))}` : '';
const corpo = JSON.stringify({ periodo, compras });
console.log(`${compras.length} compras, ${periodo || 'sem período'}, ${(corpo.length / 1024).toFixed(0)} KB`);
if (simular) { console.log('Simulação: nada foi enviado.'); process.exit(0); }

const { SITE_URL, ADMIN_TOKEN } = process.env;
if (!SITE_URL || !ADMIN_TOKEN || !SITE_URL.startsWith('https://')) { console.error('Defina SITE_URL (https://...) e ADMIN_TOKEN no ambiente.'); process.exit(1); }
const r = await fetch(`${SITE_URL.replace(/\/+$/, '')}/api/admin/resumo`, { method: 'POST', headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' }, body: corpo });
const j = await r.json().catch(() => ({}));
if (!r.ok || !j.ok) { console.error(`Falhou (${r.status}):`, JSON.stringify(j)); process.exit(1); }
console.log(`Publicado: ${j.compras} compras${j.descartadas ? `, ${j.descartadas} descartadas por formato` : ''}.`);
