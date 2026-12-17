#!/usr/bin/env node
// Lê public/ e gera .generated/ativos.json: os arquivos do site em base64 mais as regras de cabeçalho do _headers.
// O Worker (worker/entrada.js) entrega esses arquivos por dentro dele. É o mesmo caminho do Dia Zero:
// neste ambiente em nuvem o envio de arquivos estáticos da Cloudflare falha (um proxy troca a credencial),
// então os arquivos viajam dentro do próprio Worker.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

function* percorrer(dir) {
  for (const nome of fs.readdirSync(dir)) {
    const p = path.join(dir, nome);
    if (fs.statSync(p).isDirectory()) yield* percorrer(p);
    else yield p;
  }
}

/** { assets: { "/index.html": { type, b64 } }, rules: [{ prefix, headers }] } a partir de uma pasta. */
export function montarSite(dir) {
  const assets = {};
  for (const arq of percorrer(dir)) {
    const chave = '/' + path.relative(dir, arq).split(path.sep).join('/');
    if (chave === '/_headers') continue;
    const type = TIPOS[path.extname(arq)];
    if (!type) throw new Error(`Tipo de arquivo sem Content-Type conhecido: ${chave}`);
    assets[chave] = { type, b64: fs.readFileSync(arq).toString('base64') };
  }
  if (!assets['/index.html']) throw new Error('public/index.html não existe.');
  const rules = [];
  const cab = path.join(dir, '_headers');
  if (fs.existsSync(cab)) {
    let atual = null;
    for (const linha of fs.readFileSync(cab, 'utf8').split('\n')) {
      if (!linha.trim() || linha.trim().startsWith('#')) continue;
      if (!/^\s/.test(linha)) { const p = linha.trim(); atual = { prefix: p === '/*' ? '/' : p.replace(/\*$/, ''), headers: {} }; rules.push(atual); }
      else if (atual) { const i = linha.indexOf(':'); atual.headers[linha.slice(0, i).trim().toLowerCase()] = linha.slice(i + 1).trim(); }
    }
  }
  return { assets, rules };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const site = montarSite(path.join(raiz, 'public'));
  const saida = path.join(raiz, '.generated', 'ativos.json');
  fs.mkdirSync(path.dirname(saida), { recursive: true });
  fs.writeFileSync(saida, JSON.stringify(site));
  const total = Object.values(site.assets).reduce((n, a) => n + a.b64.length, 0);
  console.log(`${Object.keys(site.assets).length} arquivos embutidos (${Math.round(total / 1024)} KiB em base64), ${site.rules.length} regra(s) de cabeçalho.`);
}
