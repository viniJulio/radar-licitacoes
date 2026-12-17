// Cloudflare Pages Function: POST /api/event
// Conta eventos do funil (sem cookie, sem IP, sem identificação).

const TYPES = new Set(['view', 'filtro', 'cta', 'lead', 'detalhe', 'copiar', 'plano', 'bloqueado']);
const TAGS = new Set(['', 'uf', 'me', 'ate80', 'mais', 'area', 'gratis', 'completo', 'hero', 'fim', 'grátis', 'fundador']);

export async function onRequestPost({ request, env }) {
  const empty = () => new Response(null, { status: 204 });
  try {
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) return empty();
    if (!env.DB) return empty();
    const raw = await request.text();
    if (raw.length > 512) return empty();
    const b = JSON.parse(raw);
    if (!b || !TYPES.has(b.type)) return empty();
    const tag = TAGS.has(String(b.tag || '')) ? String(b.tag || '') : '';
    await env.DB.prepare(`INSERT INTO events (type, tag) VALUES (?1, ?2)`).bind(b.type, tag).run();
  } catch (e) { /* métrica nunca deve quebrar a página */ }
  return empty();
}

export async function onRequest() {
  return new Response(null, { status: 405 });
}
