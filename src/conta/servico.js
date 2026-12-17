// Regras da assinatura: pedido, pagamento confirmado, conta, sessão e resumo. Tudo contra o D1 (binding "DB").
import { NICHOS, OUTROS } from '../niches.js';
import { compileFilter, matchBid } from '../match.js';
import { enviarEmail, montarEmailAcesso } from './email.js';
import {
  senhaAleatoria, hashSenha, verificarSenha, tokenAleatorio, sha256Hex, iso, maisDias, ITERACOES, DIAS_SESSAO,
} from './seguranca.js';

export const DIAS_PLANO = 31;
export const AREAS_VALIDAS = new Set([...Object.keys(NICHOS), OUTROS.chave]);
export const UFS_VALIDAS = new Set(['PR', 'SC']);
export const MAX_FALHAS = 5;
export const MINUTOS_BLOQUEIO = 15;
export const MINUTOS_ENTRE_ESQUECI = 10;

const mudancas = (r) => r?.meta?.changes ?? r?.changes ?? 0;
export const iteracoes = (env) => Number(env?.PBKDF2_ITER) || ITERACOES;

export const listaDe = (txt) => String(txt ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// ---------- pedido ----------

export function urlDePagamento(env, pedido) {
  const modelo = String(env.CHECKOUT_URL ?? '');
  if (!modelo.startsWith('https://')) return null;
  const sub = { pedido: pedido.id, email: pedido.email, nome: pedido.nome };
  return modelo.replace(/\{(pedido|email|nome)\}/g, (_, k) => encodeURIComponent(sub[k]));
}

// ---------- pagamento confirmado: cria ou renova a conta ----------

async function enviarAcesso(env, db, conta, senha, motivo) {
  const r = await enviarEmail(env, montarEmailAcesso(env, { nome: conta.nome, email: conta.email, senha, motivo }));
  if (r.ok && motivo === 'novo') {
    await db.prepare('UPDATE contas SET email_senha_enviado_em = ?1 WHERE id = ?2').bind(iso(), conta.id).run();
  }
  return r;
}

/** Gera uma senha nova e envia. Se a pessoa ainda nunca recebeu a primeira, ela vale já; senão fica pendente. */
export async function reenviarAcesso(env, conta) {
  const db = env.DB;
  const senha = senhaAleatoria();
  const h = await hashSenha(senha, iteracoes(env));
  const nuncaRecebeu = !conta.email_senha_enviado_em && !conta.senha_trocada;
  if (nuncaRecebeu) {
    await db.prepare('UPDATE contas SET senha_hash = ?1, senha_trocada = 0, atualizado_em = ?2 WHERE id = ?3').bind(h, iso(), conta.id).run();
  } else {
    await db.prepare('UPDATE contas SET senha_pendente_hash = ?1, senha_pendente_em = ?2, atualizado_em = ?2 WHERE id = ?3').bind(h, iso(), conta.id).run();
  }
  const r = await enviarAcesso(env, db, conta, senha, nuncaRecebeu ? 'novo' : 'nova_senha');
  return { ...r, valeJa: nuncaRecebeu };
}

/**
 * Chamado quando o pagamento de um pedido é confirmado (webhook do provedor ou liberação manual).
 * É seguro chamar mais de uma vez para o mesmo pedido: só a primeira cria/renova; as seguintes só
 * tentam reenviar o e-mail da senha se ele nunca saiu.
 * Devolve { ok, status: 'liberado' | 'renovado' | 'ja_liberado' | 'reenviado' | 'nao_encontrado', emailEnviado }.
 */
export async function liberarPedido(env, pedidoId, { provedor = null, pagamentoId = null } = {}) {
  const db = env.DB;
  const pedido = await db.prepare('SELECT * FROM pedidos WHERE id = ?1').bind(String(pedidoId ?? '')).first();
  if (!pedido) return { ok: false, status: 'nao_encontrado' };

  const marcou = mudancas(await db.prepare(
    `UPDATE pedidos SET status = 'pago', pago_em = ?1, provedor = ?2, pagamento_ref = ?3 WHERE id = ?4 AND status <> 'pago'`
  ).bind(iso(), provedor, pagamentoId, pedido.id).run());

  const agora = new Date();
  let conta = await db.prepare('SELECT * FROM contas WHERE email = ?1').bind(pedido.email).first();

  if (!marcou) {
    // repetição do aviso de pagamento: se o e-mail com a senha nunca saiu, tenta de novo
    if (conta && !conta.email_senha_enviado_em && !conta.senha_trocada) {
      const r = await reenviarAcesso(env, conta);
      return { ok: true, status: 'reenviado', emailEnviado: r.ok };
    }
    return { ok: true, status: 'ja_liberado', emailEnviado: true };
  }

  if (conta) {
    const base = new Date(Math.max(agora.getTime(), Date.parse(conta.plano_ate) || 0));
    await db.prepare('UPDATE contas SET plano_ate = ?1, atualizado_em = ?2 WHERE id = ?3').bind(iso(maisDias(base, DIAS_PLANO)), iso(), conta.id).run();
    await db.prepare('UPDATE pedidos SET conta_id = ?1 WHERE id = ?2').bind(conta.id, pedido.id).run();
    return { ok: true, status: 'renovado', emailEnviado: true };
  }

  const senha = senhaAleatoria();
  const h = await hashSenha(senha, iteracoes(env));
  try {
    await db.prepare(
      `INSERT INTO contas (email, nome, whatsapp, empresa, senha_hash, plano_ate, criado_em, atualizado_em) VALUES (?1,?2,?3,?4,?5,?6,?7,?7)`
    ).bind(pedido.email, pedido.nome, pedido.whatsapp, pedido.empresa, h, iso(maisDias(agora, DIAS_PLANO)), iso()).run();
  } catch {
    // outra chamada criou a conta no mesmo instante: só renova
    conta = await db.prepare('SELECT * FROM contas WHERE email = ?1').bind(pedido.email).first();
    if (!conta) throw new Error('conta não criada');
    return { ok: true, status: 'renovado', emailEnviado: true };
  }
  conta = await db.prepare('SELECT * FROM contas WHERE email = ?1').bind(pedido.email).first();
  await db.prepare('UPDATE pedidos SET conta_id = ?1 WHERE id = ?2').bind(conta.id, pedido.id).run();
  const r = await enviarAcesso(env, db, conta, senha, 'novo');
  return { ok: true, status: 'liberado', emailEnviado: r.ok };
}

// ---------- login, bloqueio e sessão ----------

export async function chaveTentativa(email) { return sha256Hex(`tentativa:${email}`); }

export async function bloqueio(db, chave) {
  const t = await db.prepare('SELECT falhas, bloqueado_ate FROM tentativas WHERE chave = ?1').bind(chave).first();
  if (t?.bloqueado_ate && Date.parse(t.bloqueado_ate) > Date.now()) {
    return { bloqueado: true, minutos: Math.max(1, Math.ceil((Date.parse(t.bloqueado_ate) - Date.now()) / 60000)) };
  }
  return { bloqueado: false };
}

export async function registrarFalha(db, chave) {
  const t = await db.prepare('SELECT falhas, bloqueado_ate FROM tentativas WHERE chave = ?1').bind(chave).first();
  const expirado = t?.bloqueado_ate && Date.parse(t.bloqueado_ate) <= Date.now();
  const falhas = (expirado ? 0 : (t?.falhas ?? 0)) + 1;
  const ate = falhas >= MAX_FALHAS ? iso(new Date(Date.now() + MINUTOS_BLOQUEIO * 60000)) : null;
  await db.prepare(
    `INSERT INTO tentativas (chave, falhas, bloqueado_ate) VALUES (?1, ?2, ?3)
     ON CONFLICT(chave) DO UPDATE SET falhas = ?2, bloqueado_ate = ?3`
  ).bind(chave, ate ? 0 : falhas, ate).run();
}

export async function limparFalhas(db, chave) { await db.prepare('DELETE FROM tentativas WHERE chave = ?1').bind(chave).run(); }

export async function criarSessao(db, contaId) {
  const token = tokenAleatorio(32);
  const agora = new Date();
  await db.prepare('DELETE FROM sessoes WHERE conta_id = ?1 AND expira_em < ?2').bind(contaId, iso(agora)).run();
  await db.prepare('INSERT INTO sessoes (token_hash, conta_id, criado_em, expira_em) VALUES (?1, ?2, ?3, ?4)')
    .bind(await sha256Hex(token), contaId, iso(agora), iso(maisDias(agora, DIAS_SESSAO))).run();
  return token;
}

/** Conta dona do cookie, ou null (sem cookie, desconhecido ou vencido). */
export async function contaDaSessao(db, token) {
  if (!token || token.length > 200) return null;
  const s = await db.prepare('SELECT conta_id, expira_em FROM sessoes WHERE token_hash = ?1').bind(await sha256Hex(token)).first();
  if (!s || Date.parse(s.expira_em) <= Date.now()) return null;
  return db.prepare('SELECT * FROM contas WHERE id = ?1').bind(s.conta_id).first();
}

export const planoAtivo = (conta) => Date.parse(conta.plano_ate) > Date.now();

export function perfilPublico(conta) {
  return {
    email: conta.email, nome: conta.nome, empresa: conta.empresa, whatsapp: conta.whatsapp,
    planoAte: conta.plano_ate, ativo: planoAtivo(conta), senhaTrocada: !!conta.senha_trocada,
    areas: listaDe(conta.areas), ufs: listaDe(conta.ufs), termos: conta.termos ?? '',
  };
}

export async function conferirSenhaDaConta(env, conta, senha) {
  if (await verificarSenha(senha, conta.senha_hash)) return 'normal';
  if (conta.senha_pendente_hash && await verificarSenha(senha, conta.senha_pendente_hash)) return 'pendente';
  return null;
}

// ---------- resumo do assinante ----------

/** Aplica as preferências da conta (estados, áreas e termos) ao resumo publicado. */
export function filtrarResumo(compras, conta) {
  const ufs = new Set(listaDe(conta.ufs));
  const areas = new Set(listaDe(conta.areas));
  const termos = listaDe(conta.termos);
  const cf = termos.length ? compileFilter({ include: termos }) : null;
  const semEscolha = !areas.size && !termos.length;
  return compras.filter((b) => {
    if (ufs.size && !ufs.has(b.uf)) return false;
    if (semEscolha) return true;
    if (areas.has(b.area)) return true;
    return Boolean(cf && matchBid(b, cf).ok);
  });
}

export function resumirAreas(compras) {
  const cont = new Map();
  for (const b of compras) cont.set(b.area, (cont.get(b.area) ?? 0) + 1);
  return [...cont.entries()]
    .sort((a, b) => (a[0] === OUTROS.chave) - (b[0] === OUTROS.chave) || b[1] - a[1])
    .map(([chave, total]) => ({ chave, total, nome: (NICHOS[chave] ?? OUTROS).nome, curto: (NICHOS[chave] ?? OUTROS).curto }));
}

/** Todas as áreas que dá para escolher, com nome e nome curto (para a tela de preferências). */
export function catalogoAreas() {
  return [...Object.entries(NICHOS).map(([chave, n]) => ({ chave, nome: n.nome, curto: n.curto })), { chave: OUTROS.chave, nome: OUTROS.nome, curto: OUTROS.curto }];
}
