// Pedido, pagamento, senha, login, sessão e resumo: as funções reais contra um SQLite de verdade (node:sqlite) com o schema.sql.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as pedido } from '../functions/api/pedido.js';
import { onRequestPost as webhook, normalizar } from '../functions/api/webhook-pagamento.js';
import { onRequest as conta } from '../functions/api/conta/[acao].js';
import { onRequest as admin } from '../functions/api/admin/[acao].js';
import {
  senhaAleatoria, hashSenha, verificarSenha, iguaisSeguro, normalizarWhatsapp, normalizarEmail, textoLinha, senhaAceitavel, sha256Hex,
} from '../src/conta/seguranca.js';
import { filtrarResumo, urlDePagamento } from '../src/conta/servico.js';
import { montarEmailAcesso } from '../src/conta/email.js';

const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const SITE = 'https://radar.example';
let sqlite, env, emails, fetchOriginal, falharEmail;

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema);
  const prep = (sql) => {
    const st = sqlite.prepare(sql);
    const com = (...a) => ({ run: async () => st.run(...a), first: async () => st.get(...a) ?? null, all: async () => ({ results: st.all(...a) }) });
    return { bind: com, ...com() }; // o D1 aceita executar direto, sem bind
  };
  env = { DB: { prepare: prep }, WEBHOOK_TOKEN: 'tok-secreto', ADMIN_TOKEN: 'adm-secreto', EMAIL_API_KEY: 'k', EMAIL_FROM: 'Radar <radar@exemplo.com.br>', SITE_URL: SITE, PBKDF2_ITER: '1000' };
  emails = []; falharEmail = false;
  fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    emails.push({ url, headers: init.headers, corpo: JSON.parse(init.body) });
    return falharEmail ? { ok: false, status: 500 } : { ok: true, status: 200 };
  };
});
afterEach(() => { globalThis.fetch = fetchOriginal; });

const rows = (t) => sqlite.prepare(`SELECT * FROM ${t}`).all().map((r) => ({ ...r }));
const req = (caminho, { metodo = 'POST', corpo, cookie, headers = {}, origin = SITE } = {}) =>
  new Request(`${SITE}${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: metodo === 'GET' ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo ?? {}),
  });
const chamaConta = (acao, opts) => conta({ request: req(`/api/conta/${acao}`, { metodo: ['me', 'resumo'].includes(acao) ? 'GET' : 'POST', ...opts }), env, params: { acao } });
const chamaAdmin = (acao, corpo, token = 'adm-secreto') => admin({ request: req(`/api/admin/${acao}`, { corpo, origin: null, headers: token ? { Authorization: `Bearer ${token}` } : {} }), env, params: { acao } });
const dadosOk = { nome: 'Maria da Silva', email: 'Maria@Loja.com.br ', whatsapp: '(41) 99999-1234', empresa: 'Loja de Informática Maria', aceite: true };
const fazPedido = (extra = {}) => pedido({ request: req('/api/pedido', { corpo: { ...dadosOk, ...extra } }), env });
const pagar = (id, extra = {}) => webhook({ request: req('/api/webhook-pagamento', { corpo: { evento: 'pago', pedido: id, pagamentoId: 'pg_1', provedor: 'teste', ...extra }, origin: null, headers: { 'x-webhook-token': 'tok-secreto' } }), env });
const senhaDoEmail = (i = -1) => /Senha: (\S+)/.exec(emails.at(i).corpo.text)[1];
const cookieDe = (r) => /radar_sessao=([^;]+)/.exec(r.headers.get('Set-Cookie'))[1];

// um assinante já pago, com a senha recebida por e-mail
async function assinante() {
  const p = await (await fazPedido()).json();
  const r = await pagar(p.pedido);
  assert.equal(r.status, 200);
  return { email: 'maria@loja.com.br', senha: senhaDoEmail(), pedido: p.pedido };
}
const entrar = async (email, senha) => chamaConta('login', { corpo: { email, senha } });

// ---------------- segurança ----------------

test('senha gerada: 12 caracteres sem letras ambíguas, e diferente a cada vez', () => {
  const vistas = new Set();
  for (let i = 0; i < 200; i++) {
    const s = senhaAleatoria();
    assert.match(s, /^[A-HJ-NP-Za-km-z2-9]{12}$/);
    vistas.add(s);
  }
  assert.equal(vistas.size, 200);
});

test('hash de senha: confere a certa, recusa a errada e o lixo, e nunca guarda a senha', async () => {
  const h = await hashSenha('Segredo123x', 1000);
  assert.match(h, /^pbkdf2-sha256\$1000\$/);
  assert.ok(!h.includes('Segredo123x'));
  assert.equal(await verificarSenha('Segredo123x', h), true);
  assert.equal(await verificarSenha('segredo123x', h), false);
  assert.notEqual(h, await hashSenha('Segredo123x', 1000), 'sal diferente a cada hash');
  for (const lixo of ['', 'x', 'md5$1$a$b', 'pbkdf2-sha256$abc$a$b', 'pbkdf2-sha256$99999999$a$b', null, undefined]) assert.equal(await verificarSenha('x', lixo), false);
});

test('comparação em tempo constante, e-mail, WhatsApp e texto de uma linha', () => {
  assert.ok(iguaisSeguro('abc', 'abc'));
  assert.ok(!iguaisSeguro('abc', 'abd') && !iguaisSeguro('abc', 'ab') && !iguaisSeguro('', 'a'));
  assert.equal(normalizarEmail('  Ana@X.com.br '), 'ana@x.com.br');
  for (const ruim of ['', 'a@b', 'sem-arroba', 'a b@c.com', 'x'.repeat(250) + '@a.com', null]) assert.equal(normalizarEmail(ruim), null, String(ruim));
  assert.equal(normalizarWhatsapp('(41) 99999-1234'), '5541999991234');
  assert.equal(normalizarWhatsapp('+55 41 99999-1234'), '5541999991234');
  assert.equal(normalizarWhatsapp('4133334444'), '554133334444'); // fixo com 10 dígitos
  for (const ruim of ['', '123', '41 8888-77', '(41) 89999-1234', '0099999123', 'abc', '55', '5541999912345678']) assert.equal(normalizarWhatsapp(ruim), null, ruim);
  assert.equal(textoLinha('  a\nb\tc\u0000 d  ', 20), 'a b c d');
  assert.equal(textoLinha('x'.repeat(300), 10).length, 10);
  assert.ok(senhaAceitavel('abcdefgh12') && !senhaAceitavel('curta1') && !senhaAceitavel('somenteletras') && !senhaAceitavel('1234567890') && !senhaAceitavel('a1'.repeat(40)));
});

// ---------------- pedido (página de assinatura) ----------------

test('pedido: grava os dados de contato normalizados e marca o interesse na lista', async () => {
  const r = await fazPedido({ origem: 'Grupo-Obras!' });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.match(j.pedido, /^[0-9a-f]{24}$/);
  assert.equal(j.pagamentoUrl, null, 'sem CHECKOUT_URL não há endereço de pagamento');
  const [p] = rows('pedidos');
  assert.deepEqual({ email: p.email, nome: p.nome, whatsapp: p.whatsapp, empresa: p.empresa, status: p.status, origem: p.origem },
    { email: 'maria@loja.com.br', nome: 'Maria da Silva', whatsapp: '5541999991234', empresa: 'Loja de Informática Maria', status: 'pendente', origem: 'grupo-obras' });
  const [l] = rows('leads');
  assert.equal(l.email, 'maria@loja.com.br');
  assert.equal(l.fundador, 1);
});

test('pedido: cada campo obrigatório falta ou vem inválido e o erro diz qual', async () => {
  const casos = [
    [{ nome: '' }, 'nome'], [{ nome: 'Al' }, 'nome'], [{ nome: '12345' }, 'nome'],
    [{ email: '' }, 'email'], [{ email: 'sem-arroba' }, 'email'],
    [{ whatsapp: '' }, 'whatsapp'], [{ whatsapp: '123' }, 'whatsapp'],
    [{ empresa: '' }, 'empresa'], [{ empresa: 'x' }, 'empresa'],
    [{ aceite: false }, 'aceite'], [{ aceite: 'true' }, 'aceite'], [{ aceite: undefined }, 'aceite'],
  ];
  for (const [troca, esperado] of casos) {
    const r = await fazPedido(troca);
    assert.equal(r.status, 400, JSON.stringify(troca));
    assert.equal((await r.json()).error, esperado, JSON.stringify(troca));
  }
  assert.equal(rows('pedidos').length, 0);
});

test('pedido: endereço de pagamento vem do modelo configurado, com os dados codificados; modelo sem https é ignorado', async () => {
  env.CHECKOUT_URL = 'https://pagamento.exemplo/link/abc?ref={pedido}&email={email}&nome={nome}';
  const j = await (await fazPedido({ nome: 'José & Cia' })).json();
  const u = new URL(j.pagamentoUrl);
  assert.equal(u.searchParams.get('ref'), j.pedido);
  assert.equal(u.searchParams.get('email'), 'maria@loja.com.br');
  assert.equal(u.searchParams.get('nome'), 'José & Cia');
  assert.equal(urlDePagamento({ CHECKOUT_URL: 'http://inseguro/{pedido}' }, { id: 'x', email: 'a@b.c', nome: 'n' }), null);
  assert.equal(urlDePagamento({ CHECKOUT_URL: 'javascript:alert(1)' }, { id: 'x', email: 'a@b.c', nome: 'n' }), null);
});

test('pedido: repetir o envio logo em seguida devolve o mesmo pedido e atualiza os dados', async () => {
  const a = await (await fazPedido()).json();
  const b = await (await fazPedido({ empresa: 'Outro Nome Ltda' })).json();
  assert.equal(a.pedido, b.pedido);
  assert.equal(rows('pedidos').length, 1);
  assert.equal(rows('pedidos')[0].empresa, 'Outro Nome Ltda');
});

test('pedido: isca de robô, outra origem e corpo grande', async () => {
  assert.equal((await fazPedido({ website: 'http://spam' })).status, 200);
  assert.equal(rows('pedidos').length, 0);
  assert.equal((await pedido({ request: req('/api/pedido', { corpo: dadosOk, origin: 'https://evil.example' }), env })).status, 403);
  assert.equal((await fazPedido({ empresa: 'x'.repeat(5000) })).status, 413);
  assert.equal((await pedido({ request: req('/api/pedido', { corpo: '{ruim' }), env })).status, 400);
});

// ---------------- pagamento confirmado → conta, senha e e-mail ----------------

test('pagamento confirmado: cria a conta, gera a senha, manda por e-mail e a senha funciona no login', async () => {
  const p = await (await fazPedido()).json();
  const r = await pagar(p.pedido);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, 'liberado');

  const [c] = rows('contas');
  assert.equal(c.email, 'maria@loja.com.br');
  assert.equal(c.nome, 'Maria da Silva');
  assert.equal(c.whatsapp, '5541999991234');
  assert.equal(c.empresa, 'Loja de Informática Maria');
  assert.equal(c.senha_trocada, 0);
  assert.ok(c.email_senha_enviado_em);
  const dias = (Date.parse(c.plano_ate) - Date.now()) / 86400000;
  assert.ok(dias > 30.9 && dias < 31.1, 'plano vale 31 dias: ' + dias);
  assert.equal(rows('pedidos')[0].status, 'pago');
  assert.equal(rows('pedidos')[0].conta_id, c.id);

  assert.equal(emails.length, 1);
  assert.equal(emails[0].url, 'https://api.resend.com/emails');
  assert.equal(emails[0].headers.Authorization, 'Bearer k');
  assert.deepEqual(emails[0].corpo.to, ['maria@loja.com.br']);
  assert.match(emails[0].corpo.text, /https:\/\/radar\.example\/entrar\.html/);
  const senha = senhaDoEmail();
  assert.match(senha, /^[A-HJ-NP-Za-km-z2-9]{12}$/);
  assert.ok(!c.senha_hash.includes(senha), 'a senha não fica no banco');
  assert.equal((await entrar('maria@loja.com.br', senha)).status, 200);
});

test('e-mail de acesso: escapa o nome e traz o que a pessoa precisa', () => {
  const m = montarEmailAcesso(env, { nome: '<b>Zé</b> Silva', email: 'ze@x.com', senha: 'Abc123def456' });
  assert.ok(!m.html.includes('<b>Zé'));
  assert.match(m.html, /Abc123def456/);
  assert.match(m.texto, /Senha: Abc123def456/);
  assert.match(montarEmailAcesso(env, { nome: 'Ana', email: 'a@b.c', senha: 'x', motivo: 'nova_senha' }).texto, /continua valendo/);
});

test('webhook: exige o segredo, valida o formato e ignora eventos que não são pagamento', async () => {
  const p = await (await fazPedido()).json();
  const chama = (corpo, headers) => webhook({ request: req('/api/webhook-pagamento', { corpo, origin: null, headers }), env });
  assert.equal((await chama({ evento: 'pago', pedido: p.pedido }, {})).status, 401);
  assert.equal((await chama({ evento: 'pago', pedido: p.pedido }, { 'x-webhook-token': 'errado' })).status, 401);
  assert.equal(rows('contas').length, 0);
  const ok = { 'x-webhook-token': 'tok-secreto' };
  assert.equal((await chama({ nada: 1 }, ok)).status, 400);
  assert.deepEqual(await (await chama({ evento: 'criado', pedido: p.pedido }, ok)).json(), { ok: true, ignorado: true });
  assert.equal(rows('contas').length, 0);
  assert.equal((await chama({ evento: 'pago', pedido: 'nao-existe' }, ok)).status, 404);
  assert.equal((await webhook({ request: req('/api/webhook-pagamento', { corpo: '{ruim', origin: null, headers: ok }), env })).status, 400);
  assert.equal((await webhook({ request: req('/api/webhook-pagamento', { corpo: {}, origin: null }), env: { ...env, WEBHOOK_TOKEN: undefined } })).status, 503);
});

test('webhook: aceita o formato no estilo do Asaas e o cabeçalho dele', async () => {
  assert.deepEqual(normalizar({ event: 'PAYMENT_CONFIRMED', payment: { id: 'pay_1', externalReference: 'abc' } }), { evento: 'PAYMENT_CONFIRMED', pedido: 'abc', pagamentoId: 'pay_1', provedor: 'asaas' });
  assert.equal(normalizar(null), null);
  const p = await (await fazPedido()).json();
  const r = await webhook({ request: req('/api/webhook-pagamento', { corpo: { event: 'PAYMENT_RECEIVED', payment: { id: 'pay_9', externalReference: p.pedido } }, origin: null, headers: { 'asaas-access-token': 'tok-secreto' } }), env });
  assert.equal(r.status, 200);
  assert.equal(rows('pedidos')[0].provedor, 'asaas');
  assert.equal(rows('pedidos')[0].pagamento_ref, 'pay_9');
});

test('aviso de pagamento repetido ou simultâneo cria uma conta só e manda um e-mail só', async () => {
  const p = await (await fazPedido()).json();
  const [a, b, c] = await Promise.all([pagar(p.pedido), pagar(p.pedido), pagar(p.pedido)]);
  assert.deepEqual([a.status, b.status, c.status], [200, 200, 200]);
  assert.equal(rows('contas').length, 1);
  assert.equal(emails.length, 1);
  const depois = await (await pagar(p.pedido)).json();
  assert.equal(depois.status, 'ja_liberado');
  assert.equal(emails.length, 1);
});

test('e-mail que não saiu: o webhook responde erro (o provedor tenta de novo) e a repetição reenvia com senha nova', async () => {
  const p = await (await fazPedido()).json();
  falharEmail = true;
  const r1 = await pagar(p.pedido);
  assert.equal(r1.status, 500);
  assert.equal((await r1.json()).error, 'email');
  assert.equal(rows('contas')[0].email_senha_enviado_em, null);
  const senhaPerdida = senhaDoEmail();
  falharEmail = false;
  const r2 = await pagar(p.pedido);
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).status, 'reenviado');
  const senhaNova = senhaDoEmail();
  assert.notEqual(senhaNova, senhaPerdida);
  assert.equal((await entrar('maria@loja.com.br', senhaPerdida)).status, 401, 'a senha que nunca chegou deixa de valer');
  assert.equal((await entrar('maria@loja.com.br', senhaNova)).status, 200);
});

test('sem provedor de e-mail configurado: conta criada, e-mail marcado como não enviado', async () => {
  delete env.EMAIL_API_KEY;
  const p = await (await fazPedido()).json();
  assert.equal((await pagar(p.pedido)).status, 500);
  assert.equal(emails.length, 0);
  assert.equal(rows('contas').length, 1);
  assert.equal(rows('contas')[0].email_senha_enviado_em, null);
});

test('segundo pagamento do mesmo e-mail renova o plano a partir do fim do período, sem trocar a senha nem mandar e-mail', async () => {
  const { senha } = await assinante();
  const antes = rows('contas')[0];
  const p2 = await (await fazPedido()).json();
  assert.notEqual(p2.pedido, antes.id);
  assert.equal((await (await pagar(p2.pedido)).json()).status, 'renovado');
  const depois = rows('contas')[0];
  const dias = (Date.parse(depois.plano_ate) - Date.parse(antes.plano_ate)) / 86400000;
  assert.ok(dias > 30.9 && dias < 31.1, 'soma 31 dias ao fim do período: ' + dias);
  assert.equal(depois.senha_hash, antes.senha_hash);
  assert.equal(emails.length, 1);
  assert.equal((await entrar('maria@loja.com.br', senha)).status, 200);
});

// ---------------- login ----------------

test('login: cookie de sessão protegido, e a sessão guarda só o hash do token', async () => {
  const { email, senha } = await assinante();
  const r = await entrar(email, senha);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, precisaTrocar: true });
  const cookie = r.headers.get('Set-Cookie');
  for (const parte of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=604800']) assert.ok(cookie.includes(parte), parte);
  const token = cookieDe(r);
  const [s] = rows('sessoes');
  assert.equal(s.token_hash, await sha256Hex(token));
  assert.ok(!JSON.stringify(rows('sessoes')).includes(token), 'o token em si não está no banco');
  assert.ok(Date.parse(s.expira_em) > Date.now() + 6 * 86400000);
});

test('login errado: mesma resposta para senha errada e e-mail que não existe', async () => {
  const { email } = await assinante();
  const a = await entrar(email, 'senha-errada1');
  const b = await entrar('ninguem@x.com', 'senha-errada1');
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.deepEqual(await a.json(), await b.json());
  for (const corpo of [{}, { email, senha: '' }, { email: 'lixo', senha: 'x' }, { email, senha: 'x'.repeat(500) }]) {
    assert.equal((await chamaConta('login', { corpo })).status, 401);
  }
});

test('bloqueio: 5 erros seguidos travam por 15 minutos, mesmo para quem digitar a senha certa, e valem para e-mail que não existe', async () => {
  const { email, senha } = await assinante();
  for (let i = 0; i < 5; i++) assert.equal((await entrar(email, 'errada' + i)).status, 401);
  const preso = await entrar(email, senha);
  assert.equal(preso.status, 429);
  assert.equal((await preso.json()).error, 'bloqueado');
  for (let i = 0; i < 5; i++) await entrar('fantasma@x.com', 'x' + i);
  assert.equal((await entrar('fantasma@x.com', 'x')).status, 429, 'não revela se a conta existe');
  // passado o prazo, volta a funcionar
  sqlite.exec(`UPDATE tentativas SET bloqueado_ate = '2000-01-01T00:00:00.000Z'`);
  assert.equal((await entrar(email, senha)).status, 200);
  assert.equal(rows('tentativas').length, 1, 'o contador de quem entrou foi apagado; sobra só o do e-mail fantasma');
});

test('erro e acerto no meio não acumulam: o contador zera depois de entrar', async () => {
  const { email, senha } = await assinante();
  for (let i = 0; i < 4; i++) await entrar(email, 'errada' + i);
  assert.equal((await entrar(email, senha)).status, 200);
  for (let i = 0; i < 4; i++) await entrar(email, 'errada' + i);
  assert.equal((await entrar(email, senha)).status, 200);
});

test('/me: só com sessão válida; sessão vencida ou inventada não vale; sair apaga a sessão', async () => {
  const { email, senha } = await assinante();
  assert.equal((await chamaConta('me')).status, 401);
  assert.equal((await chamaConta('me', { cookie: 'radar_sessao=inventado' })).status, 401);
  const login = await entrar(email, senha);
  const cookie = `radar_sessao=${cookieDe(login)}`;
  const me = await (await chamaConta('me', { cookie })).json();
  assert.equal(me.conta.email, email);
  assert.equal(me.conta.nome, 'Maria da Silva');
  assert.equal(me.conta.ativo, true);
  assert.equal(me.conta.senhaTrocada, false);
  assert.equal(me.catalogo.length, 16, '15 áreas e "outros"');
  assert.ok(me.catalogo.every((a) => a.chave && a.nome && a.curto));
  assert.ok(!('senha_hash' in me.conta) && !JSON.stringify(me).includes('pbkdf2'), 'nada de hash na resposta');
  sqlite.exec(`UPDATE sessoes SET expira_em = '2000-01-01T00:00:00.000Z'`);
  assert.equal((await chamaConta('me', { cookie })).status, 401, 'sessão vencida');
  const login2 = await entrar(email, senha);
  const cookie2 = `radar_sessao=${cookieDe(login2)}`;
  const sair = await chamaConta('sair', { cookie: cookie2 });
  assert.equal(sair.status, 200);
  assert.match(sair.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal((await chamaConta('me', { cookie: cookie2 })).status, 401);
});

// ---------------- senha ----------------

test('trocar a senha: confere a atual, exige uma senha boa, derruba as outras sessões e invalida a antiga', async () => {
  const { email, senha } = await assinante();
  const cookieA = `radar_sessao=${cookieDe(await entrar(email, senha))}`;
  const cookieB = `radar_sessao=${cookieDe(await entrar(email, senha))}`;
  const troca = (corpo, cookie = cookieA) => chamaConta('senha', { corpo, cookie });
  assert.equal((await troca({ atual: senha, nova: 'x' })).status, 400);
  assert.equal((await (await troca({ atual: senha, nova: 'curta1' })).json()).error, 'senha_fraca');
  assert.equal((await (await troca({ atual: senha, nova: 'somenteletrasaqui' })).json()).error, 'senha_fraca');
  assert.equal((await (await troca({ atual: 'errada-errada1', nova: 'NovaSenha123' })).json()).error, 'senha_atual');
  assert.equal((await (await troca({ atual: senha, nova: senha })).json()).error, senhaAceitavel(senha) ? 'senha_igual' : 'senha_fraca');
  assert.equal((await chamaConta('senha', { corpo: { atual: senha, nova: 'NovaSenha123' } })).status, 401, 'sem sessão');
  assert.equal((await troca({ atual: senha, nova: 'NovaSenha123' })).status, 200);
  assert.equal((await chamaConta('me', { cookie: cookieA })).status, 200, 'a sessão atual continua');
  assert.equal((await chamaConta('me', { cookie: cookieB })).status, 401, 'a outra caiu');
  assert.equal((await entrar(email, senha)).status, 401, 'a senha gerada deixou de valer');
  const nova = await entrar(email, 'NovaSenha123');
  assert.equal(nova.status, 200);
  assert.deepEqual(await nova.json(), { ok: true, precisaTrocar: false });
  assert.equal(rows('contas')[0].senha_trocada, 1);
});

test('"esqueci": resposta igual exista a conta ou não; a senha nova só vale depois do primeiro login com ela', async () => {
  const { email, senha } = await assinante();
  emails.length = 0;
  const desconhecido = await chamaConta('esqueci', { corpo: { email: 'ninguem@x.com' } });
  const conhecido = await chamaConta('esqueci', { corpo: { email } });
  assert.deepEqual(await desconhecido.json(), await conhecido.json());
  assert.equal(emails.length, 1, 'e-mail só para quem tem conta');
  assert.deepEqual(emails[0].corpo.to, [email]);
  const nova = senhaDoEmail();
  assert.notEqual(nova, senha);
  assert.equal((await entrar(email, senha)).status, 200, 'quem só pediu a senha não perde o acesso: a antiga vale até usar a nova');
  const r = await entrar(email, nova);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).precisaTrocar, true);
  assert.equal((await entrar(email, senha)).status, 401, 'depois de usar a nova, a antiga cai');
  assert.equal(rows('contas')[0].senha_pendente_hash, null);
});

test('"esqueci": no máximo um e-mail a cada 10 minutos por conta, e e-mail inválido não faz nada', async () => {
  const { email } = await assinante();
  emails.length = 0;
  await chamaConta('esqueci', { corpo: { email } });
  await chamaConta('esqueci', { corpo: { email } });
  await chamaConta('esqueci', { corpo: { email } });
  assert.equal(emails.length, 1);
  sqlite.exec(`UPDATE contas SET senha_pendente_em = '2000-01-01T00:00:00.000Z'`);
  await chamaConta('esqueci', { corpo: { email } });
  assert.equal(emails.length, 2);
  await chamaConta('esqueci', { corpo: { email: 'lixo' } });
  await chamaConta('esqueci', { corpo: {} });
  assert.equal(emails.length, 2);
});

// ---------------- preferências e resumo ----------------

const compra = (id, area, uf, objeto, extra = {}) => ({ id, area, uf, objeto, orgao: 'Município de Teste', municipio: 'Curitiba', modalidade: 'Pregão - Eletrônico', valor: 1000, encerramento: '2027-01-10T09:00:00', link: `https://pncp.gov.br/app/editais/1/2026/${id.replace(/\D/g, '') || 1}`, itens: 2, exclusivos: 2, amostra: ['Item A'], ...extra });
const publicar = (compras, periodo = 'entre 15/12 e 17/12/2026') => chamaAdmin('resumo', { periodo, compras });
const lote = [
  compra('a1', 'obras', 'PR', 'Pavimentação'), compra('a2', 'obras', 'SC', 'Drenagem urbana'), compra('t1', 'ti', 'PR', 'Aquisição de notebooks'),
  compra('s1', 'saude', 'SC', 'Medicamentos'), compra('o1', 'outros', 'PR', 'Revisão de textos'),
];

test('preferências: só áreas e estados conhecidos, ao menos um estado, texto limpo', async () => {
  const { email, senha } = await assinante();
  const cookie = `radar_sessao=${cookieDe(await entrar(email, senha))}`;
  const salva = (corpo) => chamaConta('preferencias', { corpo, cookie });
  assert.equal((await salva({ areas: ['obras'], ufs: [] })).status, 400);
  assert.equal((await salva({ areas: ['obras'], ufs: ['SP'] })).status, 400);
  assert.equal((await chamaConta('preferencias', { corpo: { ufs: ['PR'] } })).status, 401);
  assert.equal((await salva({ areas: ['ti', 'hack', 'obras', 'ti', '<b>'], ufs: ['sc', 'PR', 'XX'], termos: '  notebook,\ncimento\t ' })).status, 200);
  const c = rows('contas')[0];
  assert.equal(c.areas, 'obras,ti');
  assert.equal(c.ufs, 'PR,SC');
  assert.equal(c.termos, 'notebook, cimento');
  assert.deepEqual((await (await chamaConta('me', { cookie })).json()).conta.areas, ['obras', 'ti']);
});

test('resumo: só para assinante com plano ativo; vencido recebe 402; sem resumo publicado vem vazio', async () => {
  const { email, senha } = await assinante();
  assert.equal((await chamaConta('resumo')).status, 401);
  const cookie = `radar_sessao=${cookieDe(await entrar(email, senha))}`;
  assert.deepEqual(await (await chamaConta('resumo', { cookie })).json(), { ok: true, vazio: true });
  await publicar(lote);
  const r = await (await chamaConta('resumo', { cookie })).json();
  assert.equal(r.ok, true);
  assert.equal(r.compras.length, 5);
  assert.equal(r.periodo, 'entre 15/12 e 17/12/2026');
  assert.ok(r.compras[0].valor === 1000 && r.compras[0].itens === 2, 'o completo traz valor e itens');
  sqlite.exec(`UPDATE contas SET plano_ate = '2000-01-01T00:00:00.000Z'`);
  const venc = await chamaConta('resumo', { cookie });
  assert.equal(venc.status, 402);
  assert.equal((await venc.json()).error, 'plano_vencido');
  assert.equal((await chamaConta('me', { cookie })).status, 200, 'dá para entrar e ver que venceu');
});

test('resumo filtrado pelas preferências: estados, áreas e termos', async () => {
  const { email, senha } = await assinante();
  const cookie = `radar_sessao=${cookieDe(await entrar(email, senha))}`;
  await publicar(lote);
  const ver = async () => (await (await chamaConta('resumo', { cookie })).json());
  const salvar = (p) => chamaConta('preferencias', { corpo: p, cookie });
  assert.equal((await ver()).compras.length, 5, 'sem escolha: tudo nos estados marcados');
  await salvar({ areas: ['obras'], ufs: ['PR', 'SC'] });
  assert.deepEqual((await ver()).compras.map((b) => b.id).sort(), ['a1', 'a2']);
  await salvar({ areas: ['obras'], ufs: ['SC'] });
  assert.deepEqual((await ver()).compras.map((b) => b.id), ['a2']);
  await salvar({ areas: [], ufs: ['PR', 'SC'], termos: 'notebook' });
  assert.deepEqual((await ver()).compras.map((b) => b.id), ['t1'], 'termo sozinho filtra pelo objeto');
  await salvar({ areas: ['saude'], ufs: ['PR', 'SC'], termos: 'notebook' });
  const r = await ver();
  assert.deepEqual(r.compras.map((b) => b.id).sort(), ['s1', 't1'], 'área OU termo');
  assert.deepEqual(r.areas.map((a) => a.chave).sort(), ['saude', 'ti']);
  assert.equal(r.totalNoResumo, 5);
  assert.equal(filtrarResumo(lote, { ufs: 'PR', areas: '', termos: '' }).length, 3);
});

// ---------------- admin ----------------

test('admin: exige o token certo', async () => {
  for (const token of [null, '', 'errado', 'adm-secreto-'])
    assert.equal((await chamaAdmin('resumo', { compras: lote }, token)).status, 401, String(token));
  assert.equal((await admin({ request: req('/api/admin/resumo', { corpo: {}, origin: null }), env: { ...env, ADMIN_TOKEN: undefined }, params: { acao: 'resumo' } })).status, 503);
  assert.equal((await admin({ request: req('/api/admin/resumo', { metodo: 'GET', origin: null, headers: { Authorization: 'Bearer adm-secreto' } }), env, params: { acao: 'resumo' } })).status, 405);
  assert.equal((await chamaAdmin('nada', {})).status, 404);
  assert.equal(rows('resumos').length, 0);
});

test('admin/resumo: compacta, descarta o que não é do PNCP, limita o tamanho e guarda só os últimos', async () => {
  const sujo = [...lote, { ...compra('x1', 'obras', 'PR', 'Link ruim'), link: 'https://evil.example/x' }, { id: '', objeto: '' }, compra('x2', 'hack', 'PR', 'Área inventada <script>')];
  const r = await (await publicar(sujo)).json();
  assert.equal(r.compras, 6);
  assert.equal(r.descartadas, 2);
  const guardado = JSON.parse(rows('resumos')[0].json);
  assert.equal(guardado.find((b) => b.id === 'x2').area, 'outros', 'área desconhecida vira "outros"');
  assert.ok(!guardado.some((b) => b.id === 'x1'));
  assert.equal((await chamaAdmin('resumo', { compras: [] })).status, 400);
  assert.equal((await chamaAdmin('resumo', { compras: 'x' })).status, 400);
  const gigante = Array.from({ length: 4000 }, (_, i) => compra(`g${i}`, 'obras', 'PR', 'x'.repeat(230), { orgao: 'y'.repeat(110), amostra: ['z'.repeat(85), 'w'.repeat(85)], link: `https://pncp.gov.br/app/editais/1/2026/${i}${'1'.repeat(150)}` }));
  assert.equal((await chamaAdmin('resumo', { compras: gigante })).status, 413);
  for (let i = 0; i < 20; i++) await publicar(lote, 'p' + i);
  assert.equal(rows('resumos').length, 14);
});

test('admin/liberar: libera um pedido pago fora do provedor (Pix manual) e manda a senha', async () => {
  const p = await (await fazPedido()).json();
  const r = await (await chamaAdmin('liberar', { pedido: p.pedido, referencia: 'pix-123' })).json();
  assert.equal(r.status, 'liberado');
  assert.equal(rows('pedidos')[0].provedor, 'manual');
  assert.equal(rows('pedidos')[0].pagamento_ref, 'pix-123');
  assert.equal(emails.length, 1);
  assert.equal((await chamaAdmin('liberar', { pedido: 'nao-existe' })).status, 404);
});

test('admin/reenviar: senha nova para quem perdeu o e-mail', async () => {
  const { email, senha } = await assinante();
  const antes = emails.length;
  assert.equal((await (await chamaAdmin('reenviar', { email })).json()).ok, true);
  assert.equal(emails.length, antes + 1);
  assert.equal((await entrar(email, senha)).status, 200, 'quem já recebeu a primeira não perde o acesso');
  assert.equal((await chamaAdmin('reenviar', { email: 'ninguem@x.com' })).status, 404);
});

// ---------------- proteção geral ----------------

test('POST de outra origem é recusado em todas as ações da conta; rota e método inexistentes também', async () => {
  for (const acao of ['login', 'sair', 'senha', 'esqueci', 'preferencias']) {
    assert.equal((await chamaConta(acao, { corpo: {}, origin: 'https://evil.example' })).status, 403, acao);
  }
  assert.equal((await chamaConta('nao-existe')).status, 404);
  assert.equal((await chamaConta('toString')).status, 404, 'não cai em propriedades herdadas do objeto');
  assert.equal((await conta({ request: req('/api/conta/login', { metodo: 'GET' }), env, params: { acao: 'login' } })).status, 405);
  assert.equal((await conta({ request: req('/api/conta/login', { corpo: { email: 'a@b.com', senha: 'x' } }), env: {}, params: { acao: 'login' } })).status, 500);
  assert.equal((await chamaConta('login', { corpo: '{ruim' })).status, 400);
  assert.equal((await chamaConta('login', { corpo: { email: 'a@b.com', senha: 'x'.repeat(5000) } })).status, 413);
});

// ---------------- provedores de e-mail e trava do lançamento ----------------
import { enviarEmail, separarRemetente, API_BREVO, API_RESEND } from '../src/conta/email.js';
import { conferir } from '../scripts/conferir-lancamento.mjs';

const msg = { para: 'ana@x.com.br', assunto: 'Assunto', texto: 'texto', html: '<p>html</p>' };

test('e-mail pelo Resend (padrão): endereço, cabeçalho e corpo', async () => {
  const r = await enviarEmail(env, msg);
  assert.deepEqual(r, { ok: true });
  assert.equal(emails[0].url, API_RESEND);
  assert.equal(emails[0].headers.Authorization, 'Bearer k');
  assert.deepEqual(emails[0].corpo, { from: 'Radar <radar@exemplo.com.br>', to: ['ana@x.com.br'], subject: 'Assunto', text: 'texto', html: '<p>html</p>' });
});

test('e-mail pelo Brevo: chave em api-key, remetente separado em nome e e-mail', async () => {
  const r = await enviarEmail({ ...env, EMAIL_PROVIDER: 'Brevo' }, msg);
  assert.deepEqual(r, { ok: true });
  assert.equal(emails[0].url, API_BREVO);
  assert.equal(emails[0].headers['api-key'], 'k');
  assert.ok(!('Authorization' in emails[0].headers));
  assert.deepEqual(emails[0].corpo, { sender: { name: 'Radar', email: 'radar@exemplo.com.br' }, to: [{ email: 'ana@x.com.br' }], subject: 'Assunto', htmlContent: '<p>html</p>', textContent: 'texto' });
  await enviarEmail({ ...env, EMAIL_PROVIDER: 'brevo', EMAIL_FROM: 'radar@exemplo.com.br' }, msg);
  assert.deepEqual(emails[1].corpo.sender, { email: 'radar@exemplo.com.br' });
});

test('e-mail: remetente, provedor desconhecido, falha do provedor e rede', async () => {
  assert.deepEqual(separarRemetente('"Radar de Licitações" <a@b.com>'), { nome: 'Radar de Licitações', email: 'a@b.com' });
  assert.deepEqual(separarRemetente('a@b.com'), { nome: '', email: 'a@b.com' });
  assert.equal((await enviarEmail({ ...env, EMAIL_PROVIDER: 'correio-da-esquina' }, msg)).motivo, 'provedor_desconhecido');
  assert.equal(emails.length, 0, 'provedor desconhecido não envia nada');
  falharEmail = true;
  assert.deepEqual(await enviarEmail(env, msg), { ok: false, motivo: 'http_500' });
  globalThis.fetch = async () => { throw new Error('rede'); };
  assert.deepEqual(await enviarEmail(env, msg), { ok: false, motivo: 'rede' });
  assert.equal((await enviarEmail({ ...env, EMAIL_API_KEY: '' }, msg)).motivo, 'nao_configurado');
});

test('trava do lançamento: sem e-mail de contato, preço ou banco, não deixa publicar', () => {
  const config = (contato, preco = 'R$ 29', sobre = 'Feito por mim.') => `window.RADAR_CONFIG = { contactEmail: '${contato}', priceFounder: '${preco}', about: '${sobre}' };`;
  const wr = (id) => `{ "name": "radar-licitacoes", "d1_databases": [{ "binding": "DB", "database_id": "${id}" }] }`;
  const bom = '942f937b-b825-44df-8cbd-e8369274c3c4';
  assert.deepEqual(conferir({ configJs: config('contato@exemplo.com.br'), wranglerJsonc: wr(bom) }), { bloqueios: [], avisos: [] });
  assert.match(conferir({ configJs: config(''), wranglerJsonc: wr(bom) }).bloqueios[0], /contactEmail/);
  assert.match(conferir({ configJs: config('lixo'), wranglerJsonc: wr(bom) }).bloqueios[0], /contactEmail/);
  assert.match(conferir({ configJs: config('a@b.com', ''), wranglerJsonc: wr(bom) }).bloqueios[0], /priceFounder/);
  assert.match(conferir({ configJs: config('a@b.com'), wranglerJsonc: wr('COLE_AQUI_O_ID_QUE_O_WRANGLER_MOSTRAR') }).bloqueios[0], /database_id/);
  assert.match(conferir({ configJs: config('a@b.com'), wranglerJsonc: wr(bom).replace('radar-licitacoes', 'dia-zero') }).bloqueios[0], /nome do Worker/);
  assert.match(conferir({ configJs: config('a@b.com'), wranglerJsonc: wr(bom).replace('"binding"', '"DEMO_MODE": "1", "binding"') }).bloqueios[0], /DEMO_MODE/);
  const r = conferir({ configJs: config('a@b.com', 'R$ 29', ''), wranglerJsonc: wr(bom), indexHtml: '<meta name="robots" content="noindex, nofollow">' });
  assert.equal(r.bloqueios.length, 0);
  assert.equal(r.avisos.length, 2, 'avisa do noindex e do "quem faz isso" vazio');
});

test('enquanto o repositório tiver os valores de exemplo, a trava barra o lançamento (depois de preenchidos, este teste não exige nada)', async () => {
  const fs2 = await import('node:fs');
  const raiz = new URL('../', import.meta.url);
  const configJs = fs2.readFileSync(new URL('public/config.js', raiz), 'utf8');
  const wranglerJsonc = fs2.readFileSync(new URL('wrangler.completo.jsonc', raiz), 'utf8');
  const { bloqueios } = conferir({ configJs, wranglerJsonc });
  if (wranglerJsonc.includes('COLE_AQUI')) assert.ok(bloqueios.some((b) => /database_id/.test(b)));
  if (/contactEmail:\s*''/.test(configJs)) assert.ok(bloqueios.some((b) => /contactEmail/.test(b)));
});
