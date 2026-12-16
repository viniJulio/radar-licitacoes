// Cliente da API pública do PNCP (consulta). Não precisa de chave.
// Documentação oficial: https://pncp.gov.br/api/consulta/swagger-ui/index.html
import { parseBRT, stripHtml } from './text.js';

export const BASE_CONSULTA = 'https://pncp.gov.br/api/consulta/v1';
export const BASE_ITENS = 'https://pncp.gov.br/api/pncp/v1';
export const MAX_PAGE_SIZE = 50; // a API recusa tamanhoPagina maior que 50 neste endpoint

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET com tentativas para 429 e 5xx. Devolve null quando a API responde 204. */
export async function getJson(url, { fetchImpl = fetch, retries = 3, backoffMs = 1000 } = {}) {
  let lastErr;
  for (let a = 0; a <= retries; a++) {
    try {
      const r = await fetchImpl(url, { headers: { Accept: 'application/json', 'User-Agent': 'radar-licitacoes' } });
      if (r.status === 204) return null;
      if (r.ok) return await r.json();
      if (r.status === 429 || r.status >= 500) { lastErr = new Error(`PNCP ${r.status}`); }
      else { const e = new Error(`PNCP ${r.status} em ${url}`); e.fatal = true; throw e; }
    } catch (e) {
      if (e.fatal) throw e;
      lastErr = e;
    }
    if (a < retries) await sleep(backoffMs * 2 ** a);
  }
  throw lastErr;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function linkEdital({ cnpj, ano, seq }) {
  return `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${seq}`;
}

/** Converte o registro bruto do PNCP no formato que o resto do código usa. */
export function normalizeBid(raw) {
  const cnpj = raw.orgaoEntidade?.cnpj ?? null;
  const valor = num(raw.valorTotalEstimado);
  return {
    id: raw.numeroControlePNCP,
    cnpj,
    ano: raw.anoCompra,
    seq: raw.sequencialCompra,
    objeto: stripHtml(raw.objetoCompra),
    valor: valor && valor > 0 ? valor : null, // zero e ausente significam "não informado"
    orgao: raw.orgaoEntidade?.razaoSocial ?? '',
    esfera: raw.orgaoEntidade?.esferaId ?? '',
    unidade: raw.unidadeOrgao?.nomeUnidade ?? '',
    municipio: raw.unidadeOrgao?.municipioNome ?? '',
    uf: raw.unidadeOrgao?.ufSigla ?? '',
    modalidade: raw.modalidadeNome ?? '',
    modalidadeId: raw.modalidadeId ?? null,
    srp: Boolean(raw.srp),
    processo: raw.processo ?? '',
    publicadoEm: raw.dataPublicacaoPncp ?? null,
    abertura: raw.dataAberturaProposta ?? null,
    encerramento: raw.dataEncerramentoProposta ?? null,
    situacao: raw.situacaoCompraNome ?? '',
    linkOrigem: raw.linkSistemaOrigem ?? null,
    link: cnpj ? linkEdital({ cnpj, ano: raw.anoCompra, seq: raw.sequencialCompra }) : null,
  };
}

/** Só vale como "aberta" se o encerramento ainda não passou. */
export function aindaAberta(bid, now = new Date()) {
  const fim = parseBRT(bid.encerramento);
  return Boolean(fim && fim.getTime() > now.getTime());
}

/**
 * Percorre as compras com recebimento de propostas aberto.
 * dataFinal = AAAAMMDD, limite superior do encerramento das propostas.
 */
export async function* openBids({
  dataFinal, uf, modalidade, maxPages = Infinity, fetchImpl = fetch, pauseMs = 150, onPage,
}) {
  for (let pagina = 1; pagina <= maxPages; pagina++) {
    const qs = new URLSearchParams({ dataFinal, pagina: String(pagina), tamanhoPagina: String(MAX_PAGE_SIZE) });
    if (uf) qs.set('uf', uf);
    if (modalidade) qs.set('codigoModalidadeContratacao', String(modalidade));
    const d = await getJson(`${BASE_CONSULTA}/contratacoes/proposta?${qs}`, { fetchImpl });
    if (!d || !Array.isArray(d.data) || d.data.length === 0) return;
    onPage?.({ pagina, totalPaginas: d.totalPaginas, totalRegistros: d.totalRegistros });
    for (const raw of d.data) yield normalizeBid(raw);
    if (pagina >= (d.totalPaginas ?? pagina)) return;
    if (pauseMs) await sleep(pauseMs);
  }
}

// Modalidades do PNCP que interessam a fornecedor (ids oficiais).
export const MODALIDADES = {
  4: 'Concorrência eletrônica', 5: 'Concorrência presencial', 6: 'Pregão eletrônico', 7: 'Pregão presencial',
  8: 'Dispensa', 9: 'Inexigibilidade', 12: 'Credenciamento',
};
export const MODALIDADES_PADRAO = [6, 8, 4]; // pregão eletrônico, dispensa, concorrência eletrônica

/**
 * Compras publicadas num intervalo de datas (AAAAMMDD), uma modalidade por vez (a API exige).
 * É o caminho do envio diário: ~1.200 pregões eletrônicos por dia no país, 25 páginas de 50.
 * Compras com encerramento já vencido ficam de fora.
 */
export async function* publishedBids({
  dataInicial, dataFinal = dataInicial, modalidade, uf, maxPages = Infinity, fetchImpl = fetch, pauseMs = 150, onPage,
}) {
  for (let pagina = 1; pagina <= maxPages; pagina++) {
    const qs = new URLSearchParams({
      dataInicial, dataFinal, codigoModalidadeContratacao: String(modalidade),
      pagina: String(pagina), tamanhoPagina: String(MAX_PAGE_SIZE),
    });
    if (uf) qs.set('uf', uf);
    const d = await getJson(`${BASE_CONSULTA}/contratacoes/publicacao?${qs}`, { fetchImpl });
    if (!d || !Array.isArray(d.data) || d.data.length === 0) return;
    onPage?.({ modalidade, pagina, totalPaginas: d.totalPaginas, totalRegistros: d.totalRegistros });
    for (const raw of d.data) yield normalizeBid(raw);
    if (pagina >= (d.totalPaginas ?? pagina)) return;
    if (pauseMs) await sleep(pauseMs);
  }
}

// ---- itens da compra (descrição de cada item e se é exclusivo para ME/EPP) ----

export function beneficioDoItem(nome) {
  const t = String(nome ?? '').toLowerCase();
  if (t.includes('exclusiv')) return 'exclusivo';
  if (t.includes('cota')) return 'cota';
  if (t.includes('subcontrat')) return 'subcontratacao';
  return null;
}

export function normalizeItem(raw) {
  return {
    n: raw.numeroItem,
    descricao: stripHtml(raw.descricao),
    quantidade: num(raw.quantidade),
    unidade: raw.unidadeMedida ?? '',
    valorUnitario: num(raw.valorUnitarioEstimado),
    valorTotal: num(raw.valorTotal),
    beneficio: beneficioDoItem(raw.tipoBeneficioNome),
    beneficioNome: raw.tipoBeneficioNome ?? '',
    material: raw.materialOuServico ?? '',
  };
}

export async function fetchItems({ cnpj, ano, seq }, { fetchImpl = fetch, maxPages = 5 } = {}) {
  const out = [];
  for (let p = 1; p <= maxPages; p++) {
    const url = `${BASE_ITENS}/orgaos/${cnpj}/compras/${ano}/${seq}/itens?pagina=${p}&tamanhoPagina=100`;
    const d = await getJson(url, { fetchImpl });
    const list = Array.isArray(d) ? d : d?.data;
    if (!list?.length) break;
    out.push(...list.map(normalizeItem));
    if (list.length < 100) break;
  }
  return out;
}

/** Resumo dos itens: quantos, quantos exclusivos para ME/EPP, e as primeiras descrições. */
export function resumoItens(items, max = 3) {
  return {
    total: items.length,
    exclusivos: items.filter((i) => i.beneficio === 'exclusivo').length,
    cotas: items.filter((i) => i.beneficio === 'cota').length,
    amostra: items.slice(0, max).map((i) => i.descricao),
  };
}
