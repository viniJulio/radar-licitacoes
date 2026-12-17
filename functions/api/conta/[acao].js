// /api/conta/<ação> — login, sessão, senha, preferências e resumo do assinante.
//   POST login · POST sair · GET me · POST senha · POST esqueci · POST preferencias · GET resumo
import {
  json, mesmaOrigem, lerCookie, cookieSessao, cookieLimpar, iso, normalizarEmail, senhaAceitavel,
  hashSenha, verificarFalso, textoLinha,
} from '../../../src/conta/seguranca.js';
import {
  AREAS_VALIDAS, UFS_VALIDAS, MINUTOS_ENTRE_ESQUECI, chaveTentativa, bloqueio, registrarFalha, limparFalhas, criarSessao, contaDaSessao,
  planoAtivo, perfilPublico, catalogoAreas, conferirSenhaDaConta, filtrarResumo, resumirAreas, reenviarAcesso, iteracoes,
} from '../../../src/conta/servico.js';
import { sha256Hex } from '../../../src/conta/seguranca.js';

const MAX_CORPO = 4096;
const naoEncontrado = () => json({ ok: false, error: 'rota' }, 404);

async function corpo(request) {
  try {
    const raw = await request.text();
    if (raw.length > MAX_CORPO) return { erro: json({ ok: false, error: 'tamanho' }, 413) };
    const b = JSON.parse(raw || '{}');
    if (!b || typeof b !== 'object' || Array.isArray(b)) return { erro: json({ ok: false, error: 'json' }, 400) };
    return { b };
  } catch { return { erro: json({ ok: false, error: 'json' }, 400) }; }
}

async function autenticar(request, env) {
  const conta = await contaDaSessao(env.DB, lerCookie(request));
  return conta ?? null;
}
const naoLogado = () => json({ ok: false, error: 'nao_logado' }, 401);

const ACOES = {
  async login({ request, env }) {
    const { b, erro } = await corpo(request); if (erro) return erro;
    const email = normalizarEmail(b.email);
    const senha = typeof b.senha === 'string' ? b.senha : '';
    if (!email || !senha || senha.length > 200) return json({ ok: false, error: 'credenciais' }, 401);

    const chave = await chaveTentativa(email);
    const bl = await bloqueio(env.DB, chave);
    if (bl.bloqueado) return json({ ok: false, error: 'bloqueado', minutos: bl.minutos }, 429);

    const conta = await env.DB.prepare('SELECT * FROM contas WHERE email = ?1').bind(email).first();
    let qual = null;
    if (conta) qual = await conferirSenhaDaConta(env, conta, senha);
    else await verificarFalso(senha, iteracoes(env)); // gasta o mesmo tempo: não revela se o e-mail é de assinante

    if (!qual) {
      await registrarFalha(env.DB, chave);
      return json({ ok: false, error: 'credenciais' }, 401);
    }
    await limparFalhas(env.DB, chave);
    if (qual === 'pendente') {
      // entrou com a senha enviada por "esqueci": ela passa a valer e a antiga deixa de valer
      await env.DB.prepare('UPDATE contas SET senha_hash = senha_pendente_hash, senha_pendente_hash = NULL, senha_pendente_em = NULL, senha_trocada = 0, atualizado_em = ?1 WHERE id = ?2').bind(iso(), conta.id).run();
      await env.DB.prepare('DELETE FROM sessoes WHERE conta_id = ?1').bind(conta.id).run();
    }
    const token = await criarSessao(env.DB, conta.id);
    return json({ ok: true, precisaTrocar: qual === 'pendente' || !conta.senha_trocada }, 200, { 'Set-Cookie': cookieSessao(token) });
  },

  async sair({ request, env }) {
    const token = lerCookie(request);
    if (token) await env.DB.prepare('DELETE FROM sessoes WHERE token_hash = ?1').bind(await sha256Hex(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookieLimpar() });
  },

  async me({ request, env }) {
    const conta = await autenticar(request, env); if (!conta) return naoLogado();
    return json({ ok: true, conta: perfilPublico(conta), catalogo: catalogoAreas() });
  },

  async senha({ request, env }) {
    const conta = await autenticar(request, env); if (!conta) return naoLogado();
    const { b, erro } = await corpo(request); if (erro) return erro;
    const atual = typeof b.atual === 'string' ? b.atual : '';
    const nova = typeof b.nova === 'string' ? b.nova : '';
    if (!(await conferirSenhaDaConta(env, conta, atual))) return json({ ok: false, error: 'senha_atual' }, 400);
    if (!senhaAceitavel(nova)) return json({ ok: false, error: 'senha_fraca' }, 400);
    if (nova === atual) return json({ ok: false, error: 'senha_igual' }, 400);
    const h = await hashSenha(nova, iteracoes(env));
    await env.DB.prepare('UPDATE contas SET senha_hash = ?1, senha_pendente_hash = NULL, senha_pendente_em = NULL, senha_trocada = 1, atualizado_em = ?2 WHERE id = ?3').bind(h, iso(), conta.id).run();
    // as outras sessões deixam de valer; a atual continua
    const atualHash = await sha256Hex(lerCookie(request));
    await env.DB.prepare('DELETE FROM sessoes WHERE conta_id = ?1 AND token_hash <> ?2').bind(conta.id, atualHash).run();
    return json({ ok: true });
  },

  // Sempre responde igual, exista a conta ou não. Quem pede não ganha acesso: a senha vai só para o e-mail da conta.
  async esqueci({ request, env }) {
    const { b, erro } = await corpo(request); if (erro) return erro;
    const email = normalizarEmail(b.email);
    if (email) {
      const conta = await env.DB.prepare('SELECT * FROM contas WHERE email = ?1').bind(email).first();
      const recente = conta?.senha_pendente_em && Date.parse(conta.senha_pendente_em) > Date.now() - MINUTOS_ENTRE_ESQUECI * 60000;
      if (conta && !recente) await reenviarAcesso(env, conta);
    }
    return json({ ok: true });
  },

  async preferencias({ request, env }) {
    const conta = await autenticar(request, env); if (!conta) return naoLogado();
    const { b, erro } = await corpo(request); if (erro) return erro;
    const areas = Array.isArray(b.areas) ? [...new Set(b.areas.map(String).filter((a) => AREAS_VALIDAS.has(a)))].sort() : [];
    const ufs = Array.isArray(b.ufs) ? [...new Set(b.ufs.map((u) => String(u).toUpperCase()).filter((u) => UFS_VALIDAS.has(u)))].sort() : [];
    if (!ufs.length) return json({ ok: false, error: 'ufs' }, 400);
    const termos = textoLinha(b.termos, 200);
    await env.DB.prepare('UPDATE contas SET areas = ?1, ufs = ?2, termos = ?3, atualizado_em = ?4 WHERE id = ?5').bind(areas.join(','), ufs.join(','), termos, iso(), conta.id).run();
    return json({ ok: true });
  },

  async resumo({ request, env }) {
    const conta = await autenticar(request, env); if (!conta) return naoLogado();
    if (!planoAtivo(conta)) return json({ ok: false, error: 'plano_vencido', planoAte: conta.plano_ate }, 402);
    const r = await env.DB.prepare('SELECT gerado_em, periodo, json FROM resumos ORDER BY id DESC LIMIT 1').first();
    if (!r) return json({ ok: true, vazio: true });
    let todas;
    try { todas = JSON.parse(r.json); } catch { return json({ ok: false, error: 'resumo' }, 500); }
    const compras = filtrarResumo(todas, conta);
    return json({ ok: true, geradoEm: r.gerado_em, periodo: r.periodo, totalNoResumo: todas.length, areas: resumirAreas(compras), compras });
  },
};
const METODO = { login: 'POST', sair: 'POST', me: 'GET', senha: 'POST', esqueci: 'POST', preferencias: 'POST', resumo: 'GET' };

export async function onRequest(contexto) {
  const { request, env, params } = contexto;
  const acao = Array.isArray(params?.acao) ? params.acao[0] : params?.acao;
  if (!Object.hasOwn(ACOES, acao)) return naoEncontrado();
  if (request.method !== METODO[acao]) return json({ ok: false, error: 'metodo' }, 405);
  if (request.method === 'POST' && !mesmaOrigem(request)) return json({ ok: false, error: 'origin' }, 403);
  if (!env.DB) return json({ ok: false, error: 'config' }, 500);
  try { return await ACOES[acao](contexto); } catch { return json({ ok: false, error: 'erro' }, 500); }
}
