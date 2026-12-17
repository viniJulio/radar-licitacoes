// Cloudflare Pages Function: POST /api/lead
// Cadastro em dois passos. O passo 1 manda só e-mail e consentimento; o passo 2 acrescenta as preferências.
// Reenviar o passo 1 nunca apaga o que já foi salvo (COALESCE). Não guarda IP.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UFS = new Set(['PR', 'SC']);
// mesmas chaves de src/niches.js (um teste confere) mais "outros"
const AREAS = new Set(['alimentos', 'limpeza', 'escritorio', 'ti', 'saude', 'combustivel', 'veiculos', 'obras', 'uniformes', 'mobiliario', 'eventos', 'educacao', 'ambiente', 'manutencao', 'servicos', 'outros']);
const CANAIS = new Set(['email', 'whatsapp', 'telegram']);
const MAX_BODY = 4096;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Texto livre: sem caracteres de controle, espaços normalizados, até 200 caracteres. */
const CONTROLE = new RegExp('[\\x00-\\x1f\\x7f' + String.fromCharCode(0x2028, 0x2029) + ']+', 'g');
export function limpaTermos(v) {
  return String(v ?? '').replace(CONTROLE, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export async function onRequestPost({ request, env }) {
  // Aceita só requisições vindas do próprio site (quando o navegador envia Origin).
  const origin = request.headers.get('Origin');
  if (origin) {
    let host = null;
    try { host = new URL(origin).host; } catch { /* origem inválida */ }
    if (host !== new URL(request.url).host) return json({ ok: false, error: 'origin' }, 403);
  }
  if (!env.DB) return json({ ok: false, error: 'config' }, 500);

  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_BODY) return json({ ok: false, error: 'tamanho' }, 413);

  let b;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ ok: false, error: 'tamanho' }, 413);
    b = JSON.parse(raw);
  } catch { return json({ ok: false, error: 'json' }, 400); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ ok: false, error: 'json' }, 400);

  if (b.website) return json({ ok: true }); // campo isca preenchido por robô: finge sucesso

  const email = String(b.email || '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return json({ ok: false, error: 'email' }, 400);
  if (b.consent !== true) return json({ ok: false, error: 'consent' }, 400);

  // Campos do passo 2: null = "não informado agora" (o valor salvo antes é mantido).
  let ufs = null;
  if (Array.isArray(b.ufs)) {
    const v = [...new Set(b.ufs.map((u) => String(u).toUpperCase()).filter((u) => UFS.has(u)))].sort();
    ufs = v.length ? v.join(',') : null;
  }
  let areas = null;
  if (Array.isArray(b.areas)) {
    const v = [...new Set(b.areas.map((a) => String(a)).filter((a) => AREAS.has(a)))].sort();
    areas = v.join(','); // lista vazia = "todas" (sobrescreve uma escolha anterior); sem o campo = não mexe
  }
  const termos = b.termos === undefined ? null : limpaTermos(b.termos);
  const canal = CANAIS.has(b.canal) ? b.canal : null;
  const fundador = typeof b.fundador === 'boolean' ? (b.fundador ? 1 : 0) : null;
  const origem = String(b.origem || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60);

  try {
    await env.DB.prepare(
      `INSERT INTO leads (email, ufs, areas, termos, canal, fundador, origem, consent_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, datetime('now'), datetime('now'), datetime('now'))
       ON CONFLICT(email) DO UPDATE SET
         ufs = COALESCE(excluded.ufs, leads.ufs),
         areas = COALESCE(excluded.areas, leads.areas),
         termos = COALESCE(excluded.termos, leads.termos),
         canal = COALESCE(excluded.canal, leads.canal),
         fundador = COALESCE(excluded.fundador, leads.fundador),
         origem = CASE WHEN leads.origem = '' THEN excluded.origem ELSE leads.origem END,
         updated_at = datetime('now')`
    ).bind(email, ufs, areas, termos, canal, fundador, origem).run();
  } catch (e) {
    return json({ ok: false, error: 'db' }, 500);
  }
  return json({ ok: true });
}

export async function onRequest() {
  return json({ ok: false, error: 'method' }, 405);
}
