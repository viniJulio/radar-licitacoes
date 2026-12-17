// Caminho completo, sem simulação do servidor: o navegador (Chromium) fala com o Worker de verdade (worker/roteador.js, o mesmo
// que vai ao Cloudflare: arquivos embutidos + functions/api/*), rodando sobre um SQLite de verdade. Só duas coisas são de mentira: o provedor de pagamento
// (o "pagamento" é a chamada do webhook feita aqui) e o provedor de e-mail (o e-mail é capturado, não enviado).
//   node scripts/e2e-completo.cjs
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');
const { chromium } = require('playwright');

const raiz = path.join(__dirname, '..');
const pub = path.join(raiz, 'public');
const imp = (rel) => import(pathToFileURL(path.join(raiz, rel)).href);
let passou = 0;
const ok = (n) => { passou++; console.log('PASS', n); };

(async () => {
  const { criarWorker } = await imp('worker/roteador.js');
  const { montarSite } = await imp('scripts/gerar-ativos.mjs');
  const worker = criarWorker(montarSite(pub));
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(path.join(raiz, 'schema.sql'), 'utf8'));
  const prep = (sql) => { const st = sqlite.prepare(sql); const com = (...a) => ({ run: async () => st.run(...a), first: async () => st.get(...a) ?? null, all: async () => ({ results: st.all(...a) }) }); return { bind: com, ...com() }; };
  const emails = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, init) => { emails.push(JSON.parse(init.body)); return { ok: true, status: 200 }; };
  const env = { DB: { prepare: prep }, WEBHOOK_TOKEN: 'tok', ADMIN_TOKEN: 'adm', EMAIL_API_KEY: 'k', EMAIL_FROM: 'Radar <radar@exemplo.com.br>', SITE_URL: 'http://127.0.0.1', PBKDF2_ITER: '2000',
    CHECKOUT_URL: 'https://pagamento.exemplo/pagar?ref={pedido}&email={email}' };

  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const corpo = Buffer.concat(chunks);
    const request = new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : corpo });
    const r = await worker.fetch(request, env, { waitUntil() {} });
    const cab = {}; r.headers.forEach((v, k) => { cab[k] = v; });
    const cookies = r.headers.getSetCookie?.() ?? [];
    if (cookies.length) cab['set-cookie'] = cookies;
    res.writeHead(r.status, cab);
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  env.SITE_URL = base;
  const rows = (t) => sqlite.prepare(`SELECT * FROM ${t}`).all().map((x) => ({ ...x }));

  // o resumo do dia, publicado como o script faria
  const demo = JSON.parse(fs.readFileSync(path.join(pub, 'demo-resumo.json'), 'utf8'));
  const pub1 = await fetchOriginal(`${base}/api/admin/resumo`, { method: 'POST', headers: { Authorization: 'Bearer adm', 'Content-Type': 'application/json' }, body: JSON.stringify({ periodo: demo.periodo, compras: demo.compras }) });
  assert.equal((await pub1.json()).ok, true);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  const erros = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|402|429)/.test(m.text())) erros.push(m.text()); });
  page.on('pageerror', (e) => erros.push(e.message));

  // status de uma chamada feita pelo próprio navegador, com o cookie de sessão de verdade
  // (page.request não manda cookie Secure por http, e as checagens de "recusado" passariam sem provar nada)
  const status = (url) => page.evaluate((u) => fetch(u, { credentials: 'same-origin' }).then((r) => r.status), url);

  // 1. assinar
  await page.goto(`${base}/assinar.html`);
  await page.fill('#a-nome', 'Maria da Silva'); await page.fill('#a-email', 'Maria@Loja.com.br'); await page.fill('#a-whatsapp', '(41) 99999-1234'); await page.fill('#a-empresa', 'Loja da Maria'); await page.check('#a-aceite');
  await page.click('#form-assinar button[type=submit]');
  await page.waitForSelector('#apos a.btn');
  const [ped] = rows('pedidos');
  assert.equal(ped.status, 'pendente');
  assert.equal(await page.locator('#apos a.btn').getAttribute('href'), `https://pagamento.exemplo/pagar?ref=${ped.id}&email=maria%40loja.com.br`);
  assert.equal(rows('contas').length, 0, 'sem pagamento não existe conta nem acesso');
  ok('assinatura: pedido gravado com os dados de contato e link de pagamento montado; ainda sem conta');

  // 2. sem pagar, não entra
  await page.goto(`${base}/conta.html`);
  await page.waitForURL('**/entrar.html');
  assert.equal(await status('/api/conta/resumo'), 401);
  ok('antes do pagamento: a área do assinante manda para a entrada e a API recusa');

  // 3. "pagamento": o provedor avisa o webhook
  const aviso = await fetchOriginal(`${base}/api/webhook-pagamento`, { method: 'POST', headers: { 'x-webhook-token': 'tok', 'Content-Type': 'application/json' }, body: JSON.stringify({ evento: 'pago', pedido: ped.id, pagamentoId: 'pg_1' }) });
  assert.equal(aviso.status, 200);
  assert.equal(emails.length, 1);
  const senhaGerada = /Senha: (\S+)/.exec(emails[0].text)[1];
  assert.deepEqual(emails[0].to, ['maria@loja.com.br']);
  assert.ok(emails[0].text.includes(`${base}/entrar.html`));
  ok('pagamento confirmado: conta criada e senha enviada para o e-mail do pedido');

  // 4. entrar com a senha gerada
  await page.goto(`${base}/entrar.html`);
  await page.fill('#e-email', 'maria@loja.com.br'); await page.fill('#e-senha', senhaGerada);
  await page.click('#form-entrar button[type=submit]');
  await page.waitForURL('**/conta.html');
  await page.waitForSelector('#c-resumo .bid');
  assert.match(await page.locator('#c-ola').textContent(), /Olá, Maria/);
  assert.equal(await page.locator('#c-empresa').textContent(), 'Loja da Maria');
  assert.equal(await page.locator('#c-alerta-senha').isVisible(), true);
  assert.match(await page.locator('#c-resumo').innerText(), /R\$\s*\d/, 'o assinante vê valores');
  const cookies = await ctx.cookies();
  const sessao = cookies.find((c) => c.name === 'radar_sessao');
  assert.ok(sessao && sessao.httpOnly && sessao.sameSite === 'Strict' && sessao.secure, 'cookie HttpOnly, Secure e SameSite=Strict');
  assert.ok(!(await page.evaluate(() => document.cookie)).includes('radar_sessao'), 'o JavaScript da página não enxerga o cookie');
  assert.equal(await status('/api/conta/resumo'), 200, 'controle: logado, a API responde');
  ok('login: abre a área do assinante com resumo completo; cookie protegido');

  // 5. preferências filtram o resumo de verdade (no servidor)
  const chipsAntes = await page.locator('#c-chips .chip').count();
  assert.ok(chipsAntes > 10, 'sem escolha, o resumo traz muitas áreas: ' + chipsAntes);
  await page.locator('#c-areas input[value=obras]').check();
  await page.click('#form-prefs button[type=submit]');
  await page.waitForSelector('#c-prefs-ok:not([hidden])');
  await page.waitForFunction((n) => document.querySelectorAll('#c-chips .chip').length < n, chipsAntes);
  assert.equal(await page.locator('#c-chips .chip').count(), 2, 'só "todas" e obras');
  assert.equal(await page.locator('#c-resumo .gbox').count(), 1);
  assert.equal(rows('contas')[0].areas, 'obras');
  ok('preferências: só obras, e o servidor devolve só obras');

  // 6. trocar a senha
  await page.fill('#c-atual', senhaGerada); await page.fill('#c-nova', 'MinhaSenha2026'); await page.fill('#c-conf', 'MinhaSenha2026');
  await page.click('#form-senha button[type=submit]');
  await page.waitForSelector('#c-senha-ok:not([hidden])');
  assert.equal(await page.locator('#c-alerta-senha').isVisible(), false);
  assert.equal(rows('contas')[0].senha_trocada, 1);
  ok('troca de senha: aviso some e o banco registra');

  // 7. sair: a API passa a recusar
  await page.click('#c-sair');
  await page.waitForURL('**/entrar.html');
  assert.equal(await status('/api/conta/resumo'), 401);
  assert.equal(await status('/api/conta/me'), 401);
  assert.equal(rows('sessoes').length, 0);
  ok('sair: sessão apagada no servidor e API recusa');

  // 8. a senha gerada não vale mais; a nova vale
  await page.fill('#e-email', 'maria@loja.com.br'); await page.fill('#e-senha', senhaGerada);
  await page.click('#form-entrar button[type=submit]');
  await page.waitForFunction(() => /incorretos/.test(document.querySelector('#form-entrar .err').textContent));
  await page.fill('#e-senha', 'MinhaSenha2026');
  await page.click('#form-entrar button[type=submit]');
  await page.waitForURL('**/conta.html');
  await page.waitForSelector('#c-resumo-info');
  assert.equal(await page.locator('#c-alerta-senha').isVisible(), false);
  ok('depois da troca: a senha gerada deixa de valer e a nova entra');
  await page.click('#c-sair'); await page.waitForURL('**/entrar.html');

  // 9. força bruta: trava na interface
  for (let i = 0; i < 5; i++) {
    await page.fill('#e-email', 'maria@loja.com.br'); await page.fill('#e-senha', 'tentativa' + i + 'x');
    await page.click('#form-entrar button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#form-entrar .err').textContent.length > 0 && !document.querySelector('#form-entrar button[type=submit]').disabled);
  }
  await page.fill('#e-senha', 'MinhaSenha2026'); await page.click('#form-entrar button[type=submit]');
  await page.waitForFunction(() => /Muitas tentativas/.test(document.querySelector('#form-entrar .err').textContent));
  assert.equal(new URL(page.url()).pathname, '/entrar.html');
  ok('5 erros seguidos: o login trava, mesmo com a senha certa, e a tela explica');

  // 10. plano vencido: entra, mas não vê o resumo
  sqlite.exec(`DELETE FROM tentativas; UPDATE contas SET plano_ate = '2000-01-01T00:00:00.000Z'`);
  await page.fill('#e-senha', 'MinhaSenha2026'); await page.click('#form-entrar button[type=submit]');
  await page.waitForURL('**/conta.html');
  await page.waitForSelector('#c-alerta-plano:not([hidden])');
  assert.equal(await page.locator('#resumo-bloco').isVisible(), false);
  assert.equal(await status('/api/conta/resumo'), 402);
  ok('plano vencido: entra na conta, vê o aviso de renovação e a API de resumo responde 402');

  // 11. o mesmo Worker em modo demonstração (é o que vai ao ar primeiro): API desligada, páginas viram demonstração navegável
  env.DEMO_MODE = '1';
  const antes = rows('contas').length + rows('pedidos').length + rows('leads').length;
  const pgDemo = await ctx.newPage();
  const errosDemo = [];
  pgDemo.on('pageerror', (e) => errosDemo.push(e.message));
  await pgDemo.goto(`${base}/`);
  assert.match(await pgDemo.locator('.demofaixa').textContent(), /Versão de demonstração/);
  await pgDemo.click('a.entrar');
  await pgDemo.waitForURL('**/entrar.html');
  await pgDemo.fill('#e-email', 'visita@exemplo.com'); await pgDemo.fill('#e-senha', 'qualquer');
  await pgDemo.click('#form-entrar button[type=submit]');
  await pgDemo.waitForURL('**/conta.html');
  await pgDemo.waitForSelector('#c-resumo .bid');
  assert.match(await pgDemo.locator('.demofaixa').textContent(), /demonstração/i);
  await pgDemo.goto(`${base}/assinar.html`);
  await pgDemo.fill('#a-nome', 'Maria da Silva'); await pgDemo.fill('#a-email', 'demo@x.com.br'); await pgDemo.fill('#a-whatsapp', '(41) 99999-1234'); await pgDemo.fill('#a-empresa', 'Loja'); await pgDemo.check('#a-aceite');
  await pgDemo.click('#form-assinar button[type=submit]');
  await pgDemo.waitForSelector('#apos:not([hidden])');
  assert.match(await pgDemo.locator('#apos').innerText(), /demonstração/i);
  assert.equal(rows('contas').length + rows('pedidos').length + rows('leads').length, antes, 'a demonstração não gravou nada no banco');
  assert.deepEqual(errosDemo, []);
  delete env.DEMO_MODE;
  ok('modo demonstração do Worker: faixa, API desligada, entrar com qualquer senha, pedido simulado, nada gravado no banco');

  assert.deepEqual(erros, [], 'sem erros no console');
  await browser.close(); server.close(); globalThis.fetch = fetchOriginal;
  console.log(`\n${passou} verificações passaram.`);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
