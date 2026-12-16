// Monta o resumo diário: texto puro, HTML de e-mail e mensagens de Telegram.
// Todo texto vindo do PNCP é escapado: o objeto da compra é digitado por terceiros.
import { escapeHtml, truncate, sentenceCase, titleCase, parseBRT, fmtDateTimeBR, prazoTexto, brl } from './text.js';

/** Ordena por urgência: quem fecha primeiro vem antes. */
export function ordenar(bids) {
  return [...bids].sort((a, b) => {
    const fa = parseBRT(a.encerramento)?.getTime() ?? Infinity;
    const fb = parseBRT(b.encerramento)?.getTime() ?? Infinity;
    return fa - fb;
  });
}

function linhaLocal(b) {
  return [b.municipio && b.uf ? `${b.municipio}/${b.uf}` : b.uf, b.modalidade].filter(Boolean).join(' · ');
}

function selo(b) {
  if (!b.itens) return '';
  const { total, exclusivos } = b.itens;
  if (!total) return '';
  if (exclusivos === total) return 'exclusiva para ME/EPP';
  if (exclusivos > 0) return `${exclusivos} de ${total} itens exclusivos para ME/EPP`;
  return '';
}

function infoBasica(b, now) {
  const fim = parseBRT(b.encerramento);
  return {
    objeto: truncate(sentenceCase(b.objeto), 170),
    orgao: titleCase(b.orgao),
    local: linhaLocal(b),
    valor: b.valor != null ? brl(b.valor) : 'valor não informado',
    prazo: fim ? `${fmtDateTimeBR(fim)} (${prazoTexto(fim, now)})` : '',
    selo: selo(b),
    amostra: b.itens?.amostra?.length ? b.itens.amostra.map((d) => truncate(d, 90)).join(' | ') : '',
    link: b.link,
  };
}

export function assunto({ nome, total, now = new Date() }) {
  const d = fmtDateTimeBR(now).split(' ')[0];
  return total === 0
    ? `Radar ${nome}: nenhuma licitação nova em ${d}`
    : `Radar ${nome}: ${total} licitaç${total === 1 ? 'ão' : 'ões'} em ${d}`;
}

export function toText({ nome, bids, total = bids.length, now = new Date(), limite = 30 }) {
  const lista = ordenar(bids).slice(0, limite);
  const out = [`RADAR ${nome.toUpperCase()} — ${total} licitação(ões) com propostas abertas`, ''];
  lista.forEach((b, i) => {
    const x = infoBasica(b, now);
    out.push(`${i + 1}. ${x.objeto}`);
    out.push(`   ${x.orgao} — ${x.local}`);
    out.push(`   ${x.valor} | Propostas até ${x.prazo}${x.selo ? ' | ' + x.selo : ''}`);
    if (x.amostra) out.push(`   Itens: ${x.amostra}`);
    out.push(`   ${x.link}`);
    out.push('');
  });
  if (total > lista.length) out.push(`…e mais ${total - lista.length}.`);
  return out.join('\n');
}

export function toHtml({ nome, bids, total = bids.length, now = new Date(), limite = 30, rodape = '' }) {
  const lista = ordenar(bids).slice(0, limite);
  const cards = lista.map((b) => {
    const x = infoBasica(b, now);
    return `<tr><td style="padding:14px 0;border-bottom:1px solid #e5e7eb">
<div style="font-size:15px;line-height:1.4;color:#111827"><strong>${escapeHtml(x.objeto)}</strong></div>
<div style="font-size:13px;color:#4b5563;margin-top:4px">${escapeHtml(x.orgao)} — ${escapeHtml(x.local)}</div>
<div style="font-size:13px;color:#111827;margin-top:4px">${escapeHtml(x.valor)} · Propostas até <strong>${escapeHtml(x.prazo)}</strong>${x.selo ? ` · <span style="color:#047857">${escapeHtml(x.selo)}</span>` : ''}</div>
${x.amostra ? `<div style="font-size:12px;color:#6b7280;margin-top:4px">Itens: ${escapeHtml(x.amostra)}</div>` : ''}
<div style="margin-top:6px"><a href="${escapeHtml(x.link)}" style="color:#1d4ed8;font-size:13px">Abrir edital no PNCP</a></div>
</td></tr>`;
  }).join('\n');
  const mais = total > lista.length ? `<p style="font-size:13px;color:#6b7280">…e mais ${total - lista.length} licitações.</p>` : '';
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f9fafb;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="600" style="max-width:600px;background:#fff;padding:20px 24px" cellpadding="0" cellspacing="0">
<tr><td><h1 style="font-size:18px;margin:0 0 4px;color:#111827">Radar ${escapeHtml(nome)}</h1>
<p style="font-size:13px;color:#6b7280;margin:0 0 8px">${total} licitação(ões) com propostas abertas; as que fecham primeiro vêm antes.</p></td></tr>
${cards}
<tr><td>${mais}<p style="font-size:12px;color:#9ca3af;margin-top:16px">Dados do Portal Nacional de Contratações Públicas (PNCP). Confira sempre o edital: prazos e regras podem ser alterados pelo órgão. ${escapeHtml(rodape)}</p></td></tr>
</table></td></tr></table></body></html>`;
}

/** Telegram aceita HTML limitado e 4096 caracteres por mensagem. Divide sem cortar um item ao meio. */
export function toTelegram({ nome, bids, total = bids.length, now = new Date(), limite = 30, maxChars = 3800 }) {
  const lista = ordenar(bids).slice(0, limite);
  const cab = `<b>Radar ${escapeHtml(nome)}</b> — ${total} licitação(ões) abertas\n\n`;
  const blocos = lista.map((b, i) => {
    const x = infoBasica(b, now);
    return `<b>${i + 1}. ${escapeHtml(x.objeto)}</b>\n${escapeHtml(x.orgao)} — ${escapeHtml(x.local)}\n${escapeHtml(x.valor)} · até ${escapeHtml(x.prazo)}${x.selo ? `\n✅ ${escapeHtml(x.selo)}` : ''}\n<a href="${escapeHtml(x.link)}">Abrir edital</a>\n\n`;
  });
  if (!blocos.length) return [`<b>Radar ${escapeHtml(nome)}</b>\nNenhuma licitação nova hoje.`];
  const msgs = [];
  let cur = cab;
  for (const bloco of blocos) {
    if (cur.length + bloco.length > maxChars && cur.length > cab.length) { msgs.push(cur.trimEnd()); cur = ''; }
    cur += bloco;
  }
  if (cur.trim()) msgs.push(cur.trimEnd());
  return msgs;
}
