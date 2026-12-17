// A compra no formato enxuto que vai para a página (prévia) e para a área do assinante (resumo publicado).
import { truncate, sentenceCase, titleCase } from './text.js';

export function compactarCompra(b) {
  return {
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
  };
}
