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

export function infoBasica(b, now) {
  const fim = parseBRT(b.encerramento);
  return {
    objeto: truncate(sentenceCase(b.objeto), 170),
    orgao: titleCase(b.orgao),
    local: linhaLocal(b),
    valor: b.valorOculto ? 'valor: só no plano completo' : b.valor != null ? brl(b.valor) : 'valor não informado',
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

// ---- resumo por área (plano grátis ou completo) ----

function rodapePlano(res, limites) {
  if (res.plano !== 'gratis') return '';
  return `No plano grátis o resumo mostra até ${limites.porArea} licitações por área, sem valor, sem lista de itens e sem a marca ME/EPP.`;
}

export function toTextAreas({ nome, res, limites, now = new Date() }) {
  const out = [`RADAR ${nome.toUpperCase()} — ${res.total} licitação(ões) com propostas abertas em ${res.grupos.length} área(s)`, ''];
  for (const g of res.grupos) {
    out.push(`== ${g.nome.toUpperCase()} (${g.total}) ==`, '');
    g.mostradas.forEach((b, i) => {
      const x = infoBasica(b, now);
      out.push(`${i + 1}. ${x.objeto}`, `   ${x.orgao} — ${x.local}`, `   ${x.valor} | Propostas até ${x.prazo}${x.selo ? ' | ' + x.selo : ''}`);
      if (x.amostra) out.push(`   Itens: ${x.amostra}`);
      out.push(`   ${x.link}`, '');
    });
    if (g.ocultas) out.push(`+${g.ocultas} nesta área no plano completo.`, '');
  }
  const r = rodapePlano(res, limites);
  if (r) out.push(r);
  return out.join('\n');
}

export function toHtmlAreas({ nome, res, limites, now = new Date(), rodape = '' }) {
  const blocos = res.grupos.map((g) => {
    const cards = g.mostradas.map((b) => {
      const x = infoBasica(b, now);
      return `<tr><td style="padding:12px 0;border-bottom:1px solid #e5e7eb">
<div style="font-size:15px;line-height:1.4;color:#111827"><strong>${escapeHtml(x.objeto)}</strong></div>
<div style="font-size:13px;color:#4b5563;margin-top:4px">${escapeHtml(x.orgao)} — ${escapeHtml(x.local)}</div>
<div style="font-size:13px;color:${b.valorOculto ? '#9ca3af' : '#111827'};margin-top:4px">${escapeHtml(x.valor)} · Propostas até <strong>${escapeHtml(x.prazo)}</strong>${x.selo ? ` · <span style="color:#047857">${escapeHtml(x.selo)}</span>` : ''}</div>
${x.amostra ? `<div style="font-size:12px;color:#6b7280;margin-top:4px">Itens: ${escapeHtml(x.amostra)}</div>` : ''}
<div style="margin-top:6px"><a href="${escapeHtml(x.link)}" style="color:#1d4ed8;font-size:13px">Abrir edital no PNCP</a></div>
</td></tr>`;
    }).join('\n');
    const mais = g.ocultas ? `<tr><td style="padding:8px 0;font-size:13px;color:#6b7280">+${g.ocultas} nesta área no plano completo.</td></tr>` : '';
    return `<tr><td><h2 style="font-size:15px;margin:22px 0 2px;color:#0d6b5f;text-transform:uppercase;letter-spacing:.04em">${escapeHtml(g.nome)} <span style="color:#6b7280;font-weight:400">(${g.total})</span></h2></td></tr>\n${cards}\n${mais}`;
  }).join('\n');
  const r = rodapePlano(res, limites);
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f9fafb;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="600" style="max-width:600px;background:#fff;padding:20px 24px" cellpadding="0" cellspacing="0">
<tr><td><h1 style="font-size:18px;margin:0 0 4px;color:#111827">Radar ${escapeHtml(nome)}</h1>
<p style="font-size:13px;color:#6b7280;margin:0 0 8px">${res.total} licitação(ões) com propostas abertas, em ${res.grupos.length} área(s); em cada área, as que fecham primeiro vêm antes.</p></td></tr>
${blocos}
<tr><td>${r ? `<p style="font-size:13px;color:#4b5563;margin-top:16px;padding:10px;background:#f3f4f6;border-radius:6px">${escapeHtml(r)}</p>` : ''}<p style="font-size:12px;color:#9ca3af;margin-top:16px">Dados do Portal Nacional de Contratações Públicas (PNCP). Confira sempre o edital: prazos e regras podem ser alterados pelo órgão. ${escapeHtml(rodape)}</p></td></tr>
</table></td></tr></table></body></html>`;
}

export function toTelegramAreas({ nome, res, limites, now = new Date(), maxChars = 3800 }) {
  if (!res.grupos.length) return [`<b>Radar ${escapeHtml(nome)}</b>\nNenhuma licitação nova hoje.`];
  const blocos = [];
  for (const g of res.grupos) {
    blocos.push(`<b>${escapeHtml(g.nome)}</b> (${g.total})\n\n`);
    g.mostradas.forEach((b, i) => {
      const x = infoBasica(b, now);
      blocos.push(`<b>${i + 1}. ${escapeHtml(x.objeto)}</b>\n${escapeHtml(x.orgao)} — ${escapeHtml(x.local)}\n${escapeHtml(x.valor)} · até ${escapeHtml(x.prazo)}${x.selo ? `\n✅ ${escapeHtml(x.selo)}` : ''}\n<a href="${escapeHtml(x.link)}">Abrir edital</a>\n\n`);
    });
    if (g.ocultas) blocos.push(`+${g.ocultas} nesta área no plano completo.\n\n`);
  }
  const r = rodapePlano(res, limites);
  if (r) blocos.push(`${escapeHtml(r)}\n`);
  const cab = `<b>Radar ${escapeHtml(nome)}</b> — ${res.total} licitação(ões) em ${res.grupos.length} área(s)\n\n`;
  const msgs = []; let cur = cab;
  for (const bloco of blocos) {
    if (cur.length + bloco.length > maxChars && cur.length > cab.length) { msgs.push(cur.trimEnd()); cur = ''; }
    cur += bloco;
  }
  if (cur.trim()) msgs.push(cur.trimEnd());
  return msgs;
}
