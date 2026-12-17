// POST /api/webhook-pagamento — o provedor de pagamento avisa aqui que um pedido foi pago.
// Segurança: o provedor manda um segredo combinado (WEBHOOK_TOKEN) num cabeçalho. Sem ele, nada acontece.
// Formatos aceitos:
//   próprio:  { "evento": "pago", "pedido": "<id do pedido>", "pagamentoId": "...", "provedor": "..." }
//   no estilo do Asaas (não conferido na documentação oficial, que não pôde ser consultada daqui):
//             { "event": "PAYMENT_RECEIVED", "payment": { "id": "...", "externalReference": "<id do pedido>" } }
import { json, iguaisSeguro } from '../../src/conta/seguranca.js';
import { liberarPedido } from '../../src/conta/servico.js';

const EVENTOS_PAGO = new Set(['pago', 'PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED']);

export function normalizar(b) {
  if (!b || typeof b !== 'object') return null;
  if (typeof b.evento === 'string') return { evento: b.evento, pedido: b.pedido, pagamentoId: b.pagamentoId ?? null, provedor: b.provedor ?? 'generico' };
  if (typeof b.event === 'string' && b.payment && typeof b.payment === 'object') {
    return { evento: b.event, pedido: b.payment.externalReference, pagamentoId: b.payment.id ?? null, provedor: 'asaas' };
  }
  return null;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.WEBHOOK_TOKEN) return json({ ok: false, error: 'config' }, 503);
  const enviado = request.headers.get('x-webhook-token') ?? request.headers.get('asaas-access-token') ?? '';
  if (!iguaisSeguro(enviado, env.WEBHOOK_TOKEN)) return json({ ok: false, error: 'nao_autorizado' }, 401);

  let corpo;
  try { corpo = JSON.parse(await request.text()); } catch { return json({ ok: false, error: 'json' }, 400); }
  const ev = normalizar(corpo);
  if (!ev) return json({ ok: false, error: 'formato' }, 400);
  if (!EVENTOS_PAGO.has(ev.evento)) return json({ ok: true, ignorado: true });

  try {
    const r = await liberarPedido(env, ev.pedido, { provedor: ev.provedor, pagamentoId: ev.pagamentoId });
    if (r.status === 'nao_encontrado') return json({ ok: false, error: 'pedido' }, 404);
    // 500 faz o provedor tentar de novo mais tarde, e a repetição reenvia o e-mail que não saiu
    if (!r.emailEnviado) return json({ ok: false, error: 'email', status: r.status }, 500);
    return json({ ok: true, status: r.status });
  } catch {
    return json({ ok: false, error: 'db' }, 500);
  }
}

export async function onRequest() { return json({ ok: false, error: 'metodo' }, 405); }
