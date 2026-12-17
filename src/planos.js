// Limites do plano grátis e do plano completo (de fundador). Os números são hipóteses para validar,
// não regras de mercado: ajuste aqui e o resumo, o script de amostra e a página seguem.
import { classificar, ORDEM, OUTROS, nomeDaArea } from './niches.js';
import { parseBRT } from './text.js';

export const PLANOS = {
  gratis: {
    nome: 'Grátis',
    porArea: 5,        // licitações por área em cada resumo
    valor: false,      // valor estimado
    itens: false,      // lista de itens e marca de exclusividade ME/EPP
    filtros: false,    // termos próprios, faixa de valor, "só ME/EPP"
  },
  completo: {
    nome: 'Plano de fundador',
    porArea: Infinity,
    valor: true,
    itens: true,
    filtros: true,
  },
};

const porPrazo = (a, b) => (parseBRT(a.encerramento)?.getTime() ?? Infinity) - (parseBRT(b.encerramento)?.getTime() ?? Infinity);

/** Descarta o que o plano não mostra. Devolve uma cópia: o original não é alterado. */
export function limitarCampos(bid, plano) {
  const p = PLANOS[plano];
  if (!p) throw new Error(`Plano desconhecido: ${plano}. Opções: ${Object.keys(PLANOS).join(', ')}`);
  const b = { ...bid };
  if (!p.valor) { b.valor = null; b.valorOculto = true; }
  if (!p.itens) { delete b.itens; b.itensOcultos = true; }
  return b;
}

/**
 * Agrupa por área principal, ordena cada área pelo prazo e corta no limite do plano.
 * areas: lista de chaves que o assinante escolheu (vazio = todas). Só o plano completo aceita escolher.
 */
export function aplicarPlano(bids, plano = 'gratis', { areas = [] } = {}) {
  const p = PLANOS[plano];
  if (!p) throw new Error(`Plano desconhecido: ${plano}. Opções: ${Object.keys(PLANOS).join(', ')}`);
  const escolhidas = p.filtros && areas.length ? new Set(areas) : null;
  const mapa = new Map();
  for (const b of bids) {
    const area = b.area ?? classificar(b).area;
    if (escolhidas && !escolhidas.has(area)) continue;
    if (!mapa.has(area)) mapa.set(area, []);
    mapa.get(area).push({ ...b, area });
  }
  const grupos = [...mapa.entries()].map(([chave, lista]) => {
    const ordenada = lista.sort(porPrazo);
    const mostradas = ordenada.slice(0, p.porArea).map((b) => limitarCampos(b, plano));
    return { chave, nome: chave === OUTROS.chave ? OUTROS.nome : nomeDaArea(chave), total: ordenada.length, mostradas, ocultas: ordenada.length - mostradas.length };
  });
  // maiores áreas primeiro; "outros" sempre por último
  grupos.sort((a, b) => (a.chave === OUTROS.chave) - (b.chave === OUTROS.chave) || b.total - a.total || ORDEM.indexOf(a.chave) - ORDEM.indexOf(b.chave));
  const total = grupos.reduce((s, g) => s + g.total, 0);
  const mostradasTotal = grupos.reduce((s, g) => s + g.mostradas.length, 0);
  return { plano, grupos, total, mostradasTotal, ocultasTotal: total - mostradasTotal };
}
