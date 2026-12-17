// POST /api/pedido — registra o pedido do plano completo (dados de contato obrigatórios) e devolve o endereço de pagamento.
// O pagamento em si é feito no provedor; este endpoint nunca recebe cartão, Pix nem documento.
import { json, mesmaOrigem, idAleatorio, normalizarEmail, normalizarWhatsapp, textoLinha, iso } from '../../src/conta/seguranca.js';
import { urlDePagamento } from '../../src/conta/servico.js';

const MAX_CORPO = 4096;

export async function onRequestPost({ request, env }) {
  if (!mesmaOrigem(request)) return json({ ok: false, error: 'origin' }, 403);
  if (!env.DB) return json({ ok: false, error: 'config' }, 500);

  let b;
  try {
    const raw = await request.text();
    if (raw.length > MAX_CORPO) return json({ ok: false, error: 'tamanho' }, 413);
    b = JSON.parse(raw);
  } catch { return json({ ok: false, error: 'json' }, 400); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ ok: false, error: 'json' }, 400);

  if (b.website) return json({ ok: true, pedido: 'x', pagamentoUrl: null }); // isca de robô: finge sucesso

  // todos os campos abaixo são obrigatórios; o erro diz qual falhou
  const nome = textoLinha(b.nome, 100);
  if (nome.length < 3 || !/\p{L}/u.test(nome)) return json({ ok: false, error: 'nome' }, 400);
  const email = normalizarEmail(b.email);
  if (!email) return json({ ok: false, error: 'email' }, 400);
  const whatsapp = normalizarWhatsapp(b.whatsapp);
  if (!whatsapp) return json({ ok: false, error: 'whatsapp' }, 400);
  const empresa = textoLinha(b.empresa, 120);
  if (empresa.length < 2) return json({ ok: false, error: 'empresa' }, 400);
  if (b.aceite !== true) return json({ ok: false, error: 'aceite' }, 400);

  const origem = String(b.origem || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60);
  const agora = iso();

  try {
    // repetir o envio em seguida devolve o mesmo pedido, em vez de criar vários
    const recente = await env.DB.prepare(
      `SELECT id FROM pedidos WHERE email = ?1 AND status = 'pendente' AND criado_em > ?2 ORDER BY criado_em DESC LIMIT 1`
    ).bind(email, iso(new Date(Date.now() - 10 * 60000))).first();
    const id = recente?.id ?? idAleatorio();
    if (recente) {
      await env.DB.prepare('UPDATE pedidos SET nome = ?1, whatsapp = ?2, empresa = ?3 WHERE id = ?4').bind(nome, whatsapp, empresa, id).run();
    } else {
      await env.DB.prepare(
        `INSERT INTO pedidos (id, email, nome, whatsapp, empresa, origem, criado_em) VALUES (?1,?2,?3,?4,?5,?6,?7)`
      ).bind(id, email, nome, whatsapp, empresa, origem, agora).run();
    }
    // quem pede o plano completo também entra na lista, marcado como interessado
    await env.DB.prepare(
      `INSERT INTO leads (email, fundador, origem, consent_at, created_at, updated_at) VALUES (?1, 1, ?2, ?3, ?3, ?3)
       ON CONFLICT(email) DO UPDATE SET fundador = 1, updated_at = ?3`
    ).bind(email, origem, agora).run();
    return json({ ok: true, pedido: id, pagamentoUrl: urlDePagamento(env, { id, email, nome }) });
  } catch {
    return json({ ok: false, error: 'db' }, 500);
  }
}

export async function onRequest() { return json({ ok: false, error: 'metodo' }, 405); }
