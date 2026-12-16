// Utilitários de texto, datas e dinheiro. Sem dependências, roda em Node e em Cloudflare Workers.

/** Minúsculas, sem acento, espaços normalizados. */
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ENTIDADES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

/** Tira marcação HTML e entidades de textos digitados por órgãos (o PNCP às vezes devolve <p>…&nbsp;). */
export function stripHtml(s) {
  return String(s ?? '')
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/&(#?\w+);/g, (m, e) => ENTIDADES[e] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

/** "MUNICIPIO DE SAO PAULO" ou "municipio de sao paulo" → "Municipio de Sao Paulo". Preserva siglas curtas já maiúsculas só se o texto for misto. */
export function titleCase(s) {
  const small = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'a', 'o']);
  const t = String(s ?? '').trim();
  const mixed = /[a-z]/.test(t) && /[A-Z]/.test(t.slice(1)) && t !== t.toUpperCase();
  if (mixed) return t; // já tem capitalização própria
  return t.toLowerCase().split(' ').map((w, i) => {
    if (i > 0 && small.has(w)) return w;
    return w.replace(/^(["'(]*)(\p{L})/u, (m, a, b) => a + b.toUpperCase())
      .replace(/^([dD]')(\p{L})/u, (m, a, b) => 'd\'' + b.toUpperCase()); // d'Oeste
  }).join(' ');
}

/** Corta em limite de caracteres sem quebrar palavra e acrescenta reticências. */
export function truncate(s, max = 220) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-–]+$/, '') + '…';
}

/** "ALIMENTOS PARA MERENDA" → "Alimentos para merenda". Só quando o texto vem todo em maiúsculas. */
export function sentenceCase(s) {
  const t = String(s ?? '');
  const letters = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (!letters || letters !== letters.toUpperCase()) return t;
  const low = t.toLowerCase();
  return low.charAt(0).toUpperCase() + low.slice(1);
}

// O PNCP envia datas sem fuso. São horário de Brasília (UTC-3, sem horário de verão desde 2019).
export function parseBRT(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s ?? ''));
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0) + 3, +(m[5] ?? 0)));
}

const pad = (n) => String(n).padStart(2, '0');

/** Data e hora em Brasília: "24/12 08:00". */
export function fmtDateTimeBR(date) {
  if (!date) return '';
  const d = new Date(date.getTime() - 3 * 3600 * 1000);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "AAAAMMDD" de um instante, em Brasília. */
export function ymdBR(date, plusDays = 0) {
  const d = new Date(date.getTime() - 3 * 3600 * 1000 + plusDays * 86400000);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** Texto curto do prazo: "hoje", "amanhã", "em 8 dias", "encerrada". */
export function prazoTexto(date, now = new Date()) {
  if (!date) return '';
  const ms = date.getTime() - now.getTime();
  if (ms <= 0) return 'encerrada';
  const hours = ms / 3600000;
  const dayNow = ymdBR(now), dayEnd = ymdBR(date);
  if (dayNow === dayEnd) return hours < 3 ? `em ${Math.max(1, Math.round(hours))} h` : 'hoje';
  if (ymdBR(now, 1) === dayEnd) return 'amanhã';
  const days = Math.round((Date.UTC(+dayEnd.slice(0, 4), +dayEnd.slice(4, 6) - 1, +dayEnd.slice(6)) -
    Date.UTC(+dayNow.slice(0, 4), +dayNow.slice(4, 6) - 1, +dayNow.slice(6))) / 86400000);
  return `em ${days} dias`;
}

export function brl(n) {
  if (n == null || !Number.isFinite(n)) return '';
  return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
