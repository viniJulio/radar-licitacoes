// Filtro por palavras, UF, valor e modalidade sobre o texto do objeto da compra.
import { norm } from './text.js';

// "mão de obra" é uma expressão própria: sem isto, o termo "obra" casaria dentro dela.
const prep = (s) => norm(s).replace(/\bmao de obra\b/g, 'maodeobra');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Termo → regex. Compara sem acento e em palavras inteiras.
 *  "arroz"     casa "arroz" e "arrozes" (plural com s ou es).
 *  "aliment*"  casa qualquer palavra que comece com "aliment" (alimento, alimentícios, alimentação).
 *  "material de limpeza" casa a expressão exata.
 */
export function termRegex(term) {
  const n = prep(term);
  const star = n.endsWith('*');
  const core = escapeRe(n.replace(/\*$/, ''));
  const body = star ? `${core}[a-z0-9]*` : `${core}(?:s|es)?`;
  return { term, re: new RegExp(`(^|[^a-z0-9])${body}(?![a-z0-9])`) };
}

/**
 * filtro = {
 *   include: [termos]        // qualquer um basta
 *   exclude: [termos]        // qualquer um elimina
 *   ufs: ['PR','SC']         // vazio = todas
 *   minValor, maxValor       // em reais, sobre o valor total estimado
 *   semValor: true           // aceita compras sem valor informado (padrão: true)
 *   modalidades: [6, 8]      // ids do PNCP; vazio = todas
 * }
 */
export function compileFilter(f = {}) {
  return {
    include: (f.include ?? []).map(termRegex),
    exclude: (f.exclude ?? []).map(termRegex),
    ufs: new Set((f.ufs ?? []).map((u) => String(u).toUpperCase())),
    minValor: f.minValor ?? null,
    maxValor: f.maxValor ?? null,
    semValor: f.semValor !== false,
    modalidades: f.modalidades?.length ? new Set(f.modalidades.map(Number)) : null,
  };
}

/** Devolve { ok, hits } para uma compra normalizada. */
export function matchBid(bid, cf) {
  const text = prep(bid.objeto);
  if (cf.ufs.size && !cf.ufs.has(bid.uf)) return { ok: false, hits: [] };
  if (cf.modalidades && !cf.modalidades.has(Number(bid.modalidadeId))) return { ok: false, hits: [] };
  if (bid.valor == null) {
    if (!cf.semValor) return { ok: false, hits: [] };
  } else {
    if (cf.minValor != null && bid.valor < cf.minValor) return { ok: false, hits: [] };
    if (cf.maxValor != null && bid.valor > cf.maxValor) return { ok: false, hits: [] };
  }
  for (const x of cf.exclude) if (x.re.test(text)) return { ok: false, hits: [] };
  if (!cf.include.length) return { ok: true, hits: [] };
  const hits = cf.include.filter((t) => t.re.test(text)).map((t) => t.term);
  return { ok: hits.length > 0, hits };
}

export function filterBids(bids, filter) {
  const cf = compileFilter(filter);
  const out = [];
  for (const b of bids) {
    const m = matchBid(b, cf);
    if (m.ok) out.push({ ...b, hits: m.hits });
  }
  return out;
}
