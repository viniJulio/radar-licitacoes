#!/usr/bin/env node
// Gera o radar em forma de mapa de Paraná e Santa Catarina (markup do radar e CSS dos tempos) a partir do SVG do Brasil.
//   npm pack @svg-maps/brazil@2.0.0   # e descompacte; o arquivo é package/brazil.svg
//   node scripts/gerar-mapa-radar.mjs /caminho/para/package/brazil.svg
// Escreve entre <!-- radar:inicio --> e <!-- radar:fim --> em public/index.html e entre /* radar-mapa:inicio */ e /* radar-mapa:fim */ em public/style.css.
//
// Crédito do mapa (licença exige): contornos de PR e SC adaptados de "Brazil", de MapSVG (https://mapsvg.com/maps/brazil),
// licença Creative Commons Attribution 4.0, distribuídos em @svg-maps/brazil. O crédito está no rodapé da página.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const origem = process.argv[2];
if (!origem) { console.error('Uso: node scripts/gerar-mapa-radar.mjs <brazil.svg>'); process.exit(1); }
const svg = fs.readFileSync(origem, 'utf8');

// ---- caminhos de PR e SC ----
function dePath(id) {
  const m = new RegExp(`<path[^>]*id="${id}"[^>]*d="([^"]+)"`).exec(svg) ?? new RegExp(`<path[^>]*d="([^"]+)"[^>]*id="${id}"`).exec(svg);
  if (!m) throw new Error(`caminho ${id} não encontrado`);
  return m[1];
}
function pontos(d) { // só m, l, h, v, z (relativos ou absolutos), que é o que o arquivo usa
  const toks = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  const subs = [[]]; let cmd = null, x = 0, y = 0;
  for (let i = 0; i < toks.length;) {
    if (/[A-Za-z]/.test(toks[i])) { cmd = toks[i++]; if (/[zZ]/.test(cmd)) { subs.push([]); continue; } }
    if (/[mMlL]/.test(cmd)) {
      const a = +toks[i++], b = +toks[i++];
      if (cmd === 'm' || cmd === 'l') { x += a; y += b; } else { x = a; y = b; }
      subs.at(-1).push([x, y]);
      cmd = cmd === 'm' ? 'l' : cmd === 'M' ? 'L' : cmd;
    } else if (/[hH]/.test(cmd)) { const a = +toks[i++]; x = cmd === 'h' ? x + a : a; subs.at(-1).push([x, y]); }
    else if (/[vV]/.test(cmd)) { const a = +toks[i++]; y = cmd === 'v' ? y + a : a; subs.at(-1).push([x, y]); }
    else throw new Error(`comando não tratado: ${cmd}`);
  }
  return subs.filter((s) => s.length > 2);
}
const bruto = { PR: pontos(dePath('pr')), SC: pontos(dePath('sc')) };
const todos = Object.values(bruto).flat(2);
const minX = Math.min(...todos.map((p) => p[0])), maxX = Math.max(...todos.map((p) => p[0]));
const minY = Math.min(...todos.map((p) => p[1])), maxY = Math.max(...todos.map((p) => p[1]));

// ---- ajuste para a caixa do radar ----
const H = 380, PAD = 14;
const esc = (H - 2 * PAD) / (maxY - minY);
const W = Math.round((maxX - minX) * esc + 2 * PAD);
const T = (p) => [(p[0] - minX) * esc + PAD, (p[1] - minY) * esc + PAD];
const poli = { PR: bruto.PR.map((s) => s.map(T)), SC: bruto.SC.map((s) => s.map(T)) };
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const pathDe = (subs) => subs.map((s) => 'M' + s.map((p) => `${n1(p[0])} ${n1(p[1])}`).join('L') + 'Z').join('');
const dPR = pathDe(poli.PR), dSC = pathDe(poli.SC);

// ---- projeção das cidades: equiretangular com cos(latitude), calibrada pela caixa geográfica de PR+SC ----
const LON0 = -54.62, LON1 = -48.02, LAT0 = -22.52, LAT1 = -29.35; // oeste, leste, norte, sul
const proj = (lon, lat) => T([minX + ((lon - LON0) / (LON1 - LON0)) * (maxX - minX), minY + ((LAT0 - lat) / (LAT0 - LAT1)) * (maxY - minY)]);
function dentro(pt, polis) {
  for (const poly of polis) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
    }
    if (c) return true;
  }
  return false;
}
const todosPoli = [...poli.PR, ...poli.SC];

// ---- centro do giro: centroide (ponderado pela área) dos contornos principais ----
function areaCentroide(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    a += f; cx += (poly[j][0] + poly[i][0]) * f; cy += (poly[j][1] + poly[i][1]) * f;
  }
  a /= 2; return { a: Math.abs(a), x: cx / (6 * a), y: cy / (6 * a) };
}
const cs = todosPoli.map(areaCentroide);
const soma = cs.reduce((s, c) => s + c.a, 0);
const C = [cs.reduce((s, c) => s + c.a * c.x, 0) / soma, cs.reduce((s, c) => s + c.a * c.y, 0) / soma];
if (!dentro(C, todosPoli)) throw new Error('o centro do giro caiu fora do mapa');
const R = Math.ceil(Math.max(...todosPoli.flat().map((p) => Math.hypot(p[0] - C[0], p[1] - C[1]))) + 4);

// ---- cidades (pontos que acendem quando o feixe passa) ----
// [nome, UF, lon, lat, tamanho, urgente]
const CIDADES = [
  ['Curitiba', 'PR', -49.27, -25.43, 5.2, 0], ['Londrina', 'PR', -51.16, -23.31, 4.3, 1], ['Maringá', 'PR', -51.94, -23.42, 4, 0],
  ['Ponta Grossa', 'PR', -50.16, -25.09, 3.8, 0], ['Cascavel', 'PR', -53.46, -24.96, 4, 0], ['Foz do Iguaçu', 'PR', -54.45, -25.52, 3.8, 0],
  ['Guarapuava', 'PR', -51.46, -25.39, 3.6, 0], ['Francisco Beltrão', 'PR', -53.06, -26.08, 3.4, 0],
  ['Florianópolis', 'SC', -48.52, -27.60, 5.2, 0], ['Joinville', 'SC', -48.85, -26.30, 4.4, 1], ['Blumenau', 'SC', -49.07, -26.92, 3.8, 0],
  ['Chapecó', 'SC', -52.62, -27.10, 4, 0], ['Criciúma', 'SC', -49.37, -28.68, 3.8, 0], ['Lages', 'SC', -50.33, -27.82, 3.8, 0],
];
const cidades = CIDADES.map(([nome, uf, lon, lat, r, hot]) => {
  let p = proj(lon, lat);
  // cidades da costa podem cair um pouco fora do contorno simplificado: o ponto é puxado para o centro até entrar (no máximo 10 unidades)
  if (!dentro(p, todosPoli)) {
    const dx = C[0] - p[0], dy = C[1] - p[1], d = Math.hypot(dx, dy);
    let passo = 0.5;
    while (!dentro(p, todosPoli) && passo <= 10) { p = [p[0] + (dx / d) * 0.5, p[1] + (dy / d) * 0.5]; passo += 0.5; }
    if (!dentro(p, todosPoli)) throw new Error(`${nome} caiu fora do contorno: ${p.map(n1)}`);
    console.log(`  (${nome} ficava fora do contorno simplificado e foi puxada ${(passo - 0.5).toFixed(1)} unidades para dentro)`);
  }
  const ang = ((Math.atan2(p[0] - C[0], -(p[1] - C[1])) * 180) / Math.PI + 360) % 360;
  return { nome, uf, p, r, hot, ang };
});
// o rótulo vai num ponto livre de cada estado
const ROTULOS = [['PR', -52.05, -24.2], ['SC', -51.55, -26.75]].map(([t, lon, lat]) => ({ t, p: proj(lon, lat) }));
for (const r of ROTULOS) {
  if (!dentro(r.p, todosPoli)) throw new Error(`rótulo ${r.t} fora do mapa`);
  for (const c of cidades) if (Math.hypot(c.p[0] - r.p[0], c.p[1] - r.p[1]) < 16) throw new Error(`rótulo ${r.t} colado em ${c.nome}`);
}

// ---- markup ----
const pct = (v, total) => `${(Math.round((v / total) * 10000) / 100).toString()}%`;
const aro = [1, 2 / 3, 1 / 3].map((f) => `<circle cx="${n1(C[0])}" cy="${n1(C[1])}" r="${n1(R * f)}"/>`).join('');
const html = `<!-- radar:inicio (gerado por scripts/gerar-mapa-radar.mjs; não edite à mão) -->
    <div class="radar" aria-hidden="true" data-cx="${n1(C[0])}" data-cy="${n1(C[1])}" data-largura="${W}" data-altura="${H}">
      <svg class="r-base" viewBox="0 0 ${W} ${H}" focusable="false">
        <defs><clipPath id="mapa-base"><path d="${dPR}"/><path d="${dSC}"/></clipPath></defs>
        <g class="uf"><path d="${dPR}"/><path d="${dSC}"/></g>
        <g class="grade" clip-path="url(#mapa-base)">${aro}<path d="M${n1(C[0])} ${n1(C[1] - R)}V${n1(C[1] + R)}M${n1(C[0] - R)} ${n1(C[1])}H${n1(C[0] + R)}"/></g>
        <g class="borda"><path d="${dPR}"/><path d="${dSC}"/></g>
        <g class="rotulos">${ROTULOS.map((r) => `<text x="${n1(r.p[0])}" y="${n1(r.p[1])}" text-anchor="middle">${r.t}</text>`).join('')}</g>
      </svg>
      <div class="lit"><div class="beam"></div></div>
      <svg class="r-blips" viewBox="0 0 ${W} ${H}" focusable="false">
        <g class="blips">
${cidades.map((c, i) => `          <circle class="blip${c.hot ? ' hot' : ''} b${i + 1}" cx="${n1(c.p[0])}" cy="${n1(c.p[1])}" r="${c.r}"/>`).join('\n')}
        </g>
      </svg>
      <svg class="r-defs" width="0" height="0" focusable="false"><defs><clipPath id="mapa-luz" clipPathUnits="objectBoundingBox"><path transform="scale(${(1 / W).toFixed(6)} ${(1 / H).toFixed(6)})" d="${dPR}${dSC}"/></clipPath></defs></svg>
    </div>
    <!-- radar:fim -->`;

const css = `/* radar-mapa:inicio (gerado por scripts/gerar-mapa-radar.mjs; não edite à mão) */
.radar{aspect-ratio:${W} / ${H}}
/* O feixe é um quadrado centrado no ponto de giro (${n1(C[0])}, ${n1(C[1])}) e com raio ${R}, em unidades do desenho de ${W} x ${H}. */
.beam{left:${pct(C[0] - R, W)};top:${pct(C[1] - R, H)};width:${pct(2 * R, W)};height:${pct(2 * R, H)}}
/* Atraso de cada ponto = (ângulo do ponto, no sentido horário a partir do topo, em relação ao centro do giro ÷ 360) × duração da volta. */
${cidades.map((c, i) => `.b${i + 1}{animation-delay:calc(var(--T) * ${(c.ang / 360).toFixed(4)})} /* ${c.nome}, ${Math.round(c.ang)}° */`).join('\n')}
/* radar-mapa:fim */`;

function trocar(arq, re, novo) {
  const t = fs.readFileSync(arq, 'utf8');
  if (!re.test(t)) throw new Error(`marcadores não encontrados em ${arq}`);
  fs.writeFileSync(arq, t.replace(re, () => novo));
}
const raiz = fileURLToPath(new URL('..', import.meta.url));
trocar(`${raiz}public/index.html`, /<!-- radar:inicio[\s\S]*?<!-- radar:fim -->/, html);
trocar(`${raiz}public/style.css`, /\/\* radar-mapa:inicio[\s\S]*?\/\* radar-mapa:fim \*\//, css);
console.log(`Radar gerado: desenho ${W}x${H}, giro em (${n1(C[0])}, ${n1(C[1])}), raio ${R}, ${cidades.length} cidades.`);
for (const c of cidades) console.log(`  ${c.nome.padEnd(18)} ${c.uf} ${String(Math.round(c.ang)).padStart(3)}°`);
