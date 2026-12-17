// Teste da página no navegador real (Chromium via Playwright), com o backend simulado.
//   node scripts/e2e-pagina.cjs [pasta-de-capturas]
// Não faz parte do `npm test` porque precisa do Playwright instalado.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const pub = path.join(__dirname, '..', 'public');
const outDir = process.argv[2] || null;
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
// Mesmos cabeçalhos do arquivo _headers, para o teste pegar violação de CSP de verdade.
const headers = Object.fromEntries(fs.readFileSync(path.join(pub, '_headers'), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(pub, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!f.startsWith(pub) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream', ...headers });
  res.end(fs.readFileSync(f));
});

let passed = 0;
const ok = (name) => { passed++; console.log('PASS', name); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();

  async function novaPagina(opts = {}, { leadStatus = 200, leadBody = { ok: true }, query = '' } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1, ...opts });
    const page = await ctx.newPage();
    const log = { console: [], requests: [], leads: [], events: [] };
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.console.push(m.text()); });
    page.on('pageerror', (e) => log.console.push('pageerror: ' + e.message));
    page.on('request', (r) => log.requests.push(r.url()));
    await page.route('**/api/lead', async (route) => {
      log.leads.push(JSON.parse(route.request().postData()));
      await route.fulfill({ status: leadStatus, contentType: 'application/json', body: JSON.stringify(leadBody) });
    });
    await page.route('**/api/event', async (route) => {
      log.events.push(JSON.parse(route.request().postData()));
      await route.fulfill({ status: 204 });
    });
    await page.goto(base + '/' + query);
    return { ctx, page, log };
  }

  // 1. carga limpa, sem terceiros, sem violação de CSP
  {
    const { ctx, page, log } = await novaPagina();
    await page.waitForSelector('#ex-list li');
    assert.deepEqual(log.console, [], 'console limpo: ' + log.console.join(' | '));
    const externos = log.requests.filter((u) => !u.startsWith(base) && !u.startsWith('data:'));
    assert.deepEqual(externos, [], 'sem requisição a terceiros');
    assert.ok(log.events.some((e) => e.type === 'view'), 'beacon view enviado');
    const cookies = await ctx.cookies();
    assert.equal(cookies.length, 0, 'sem cookies');
    ok('carrega sem erro, sem terceiros, sem cookies, com CSP estrita');
    await ctx.close();
  }

  // 2. prévia: todas as áreas, plano grátis com limites e plano completo sem eles
  {
    const { PLANOS } = await import('../src/planos.js');
    const { ctx, page, log } = await novaPagina();
    await page.waitForSelector('#ex-list li');
    const dados = await page.evaluate(() => JSON.parse(document.getElementById('exemplo-data').textContent));
    assert.ok(dados.areas.length >= 12, 'áreas na prévia: ' + dados.areas.length);
    assert.equal(await page.locator('.chip[data-area]').count(), dados.areas.length + 1, 'um chip por área mais o "todas"');

    // o limite que a página anuncia é o mesmo do código que monta o resumo
    assert.equal(await page.evaluate(() => document.querySelector('[data-cfg="freePorArea"]').textContent), String(PLANOS.gratis.porArea));

    // --- plano grátis ---
    assert.equal(await page.locator('.seg[data-plano="gratis"]').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#lock-info').textContent(), new RegExp(`até ${PLANOS.gratis.porArea} licitações por área`));
    assert.equal(await page.locator('#ex-list .gbox').count(), 4, 'começa com as 4 maiores áreas');
    assert.match(await page.locator('#ex-more').textContent(), new RegExp(`outras ${dados.areas.length - 4} áreas`));
    const maxLinhas = await page.locator('#ex-list .gbox').evaluateAll((g) => Math.max(...g.map((x) => x.querySelectorAll('li.bid').length)));
    assert.ok(maxLinhas <= PLANOS.gratis.porArea, 'no máximo 5 por área no grátis: ' + maxLinhas);
    const textoGratis = await page.locator('#ex-list').innerText();
    assert.ok(!/R\$\s*\d/.test(textoGratis), 'nenhum valor em reais no grátis');
    assert.equal(await page.locator('#ex-list .badge, #ex-list .items').count(), 0, 'sem marca ME/EPP nem itens no grátis');
    assert.equal(await page.locator('#ex-list li.bid .val.lock').count(), await page.locator('#ex-list li.bid').count());
    assert.match(textoGratis, /nesta área no plano completo/);
    assert.equal(await page.locator('#up-cta').isVisible(), true);
    assert.equal(await page.locator('.chip[data-f="me"]').getAttribute('aria-disabled'), 'true');
    // filtro bloqueado: não muda a lista, avisa e conta o clique
    const antes = await page.locator('#ex-list li.bid').count();
    await page.click('.chip[data-f="me"]', { force: true }); // aria-disabled: o navegador de teste não clicaria sozinho
    assert.equal(await page.locator('#ex-list li.bid').count(), antes);
    assert.ok(await page.locator('#lock-info.flash').count() === 1, 'aviso de bloqueio piscou');
    assert.ok(log.events.some((e) => e.type === 'bloqueado' && e.tag === 'me'));
    // o JSON da prévia não é segredo, mas o texto na tela do grátis não pode mostrar o que o plano esconde
    await page.click('#ex-more');
    assert.equal(await page.locator('#ex-list .gbox').count(), dados.areas.length);
    assert.ok(!/R\$\s*\d/.test(await page.locator('#ex-list').innerText()));

    // área e UF no grátis
    await page.click('.chip[data-area]:not([data-area=""]) >> nth=0');
    assert.equal(await page.locator('#ex-list .gbox').count(), 1);
    assert.ok((await page.locator('#ex-list li.bid').count()) <= PLANOS.gratis.porArea);
    await page.click('.chip[data-area=""]');
    await page.click('.chip[data-v="PR"]');
    const metas = await page.locator('#ex-list .meta').allTextContents();
    assert.ok(metas.length > 0 && metas.every((m) => m.includes('/PR')), 'filtro PR no grátis');
    await page.click('.chip[data-v=""]');

    // --- plano completo ---
    await page.click('.seg[data-plano="completo"]');
    assert.equal(await page.locator('#up-cta').isVisible(), false);
    assert.equal(await page.locator('.chip[data-f="me"]').getAttribute('aria-disabled'), 'false');
    assert.ok(log.events.some((e) => e.type === 'plano' && e.tag === 'completo'));
    await page.click('.chip[data-area]:not([data-area=""]) >> nth=0'); // a maior área
    const todasDaArea = await page.locator('#ex-list li.bid').count();
    const primeiraArea = dados.areas[0];
    const naPrevia = dados.compras.filter((b) => b.area === primeiraArea.chave).length;
    assert.equal(todasDaArea, naPrevia, 'completo mostra todas as da prévia, sem o corte do grátis');
    assert.ok(todasDaArea > PLANOS.gratis.porArea, 'a maior área tem mais de 5 para o corte fazer diferença');
    const textoCompleto = await page.locator('#ex-list').innerText();
    assert.match(textoCompleto, /R\$\s*\d/, 'valor aparece no completo');
    assert.equal(await page.locator('#ex-list .val.lock').count(), 0);
    await page.click('.chip[data-area=""]');
    await page.click('#ex-more');
    assert.ok(await page.locator('#ex-list .badge').count() > 0, 'marca ME/EPP aparece no completo');
    const total = await page.locator('#ex-list li.bid').count();
    assert.equal(total, dados.compras.length);
    // filtros do completo
    await page.click('.chip[data-f="me"]');
    const me = await page.locator('#ex-list li.bid').count();
    assert.ok(me > 0 && me < total, 'ME/EPP reduz: ' + me);
    assert.equal(await page.locator('#ex-list li.bid').count(), await page.locator('#ex-list li.bid:has(.badge)').count(), 'todas as linhas têm a marca');
    await page.click('.chip[data-f="ate80"]');
    const valores = await page.locator('#ex-list .val').allTextContents();
    for (const v of valores) { const n = Number(v.replace(/[^\d,]/g, '').replace(',', '.')); assert.ok(n <= 80000, 'até 80 mil: ' + v); }
    await page.click('.chip[data-f="me"]'); await page.click('.chip[data-f="ate80"]');
    assert.equal(await page.locator('#ex-list li.bid').count(), total);
    // voltar ao grátis zera os filtros bloqueados
    await page.click('.chip[data-f="me"]');
    await page.click('.seg[data-plano="gratis"]');
    assert.equal(await page.locator('.chip[data-f="me"]').getAttribute('aria-pressed'), 'false');
    // links do edital só para o domínio do PNCP e com rel seguro
    const links = await page.locator('#ex-list a.edital').evaluateAll((as) => as.map((a) => [a.href, a.rel, a.target]));
    assert.ok(links.length > 20);
    for (const [h, rel, t] of links) { assert.match(h, /^https:\/\/pncp\.gov\.br\/app\/editais\//); assert.match(rel, /noopener/); assert.equal(t, '_blank'); }
    ok(`prévia: ${dados.areas.length} áreas, grátis com limite de ${PLANOS.gratis.porArea} por área e sem valor/itens/ME-EPP, completo sem limite, filtros bloqueados no grátis`);
    await ctx.close();
  }

  // 2b. radar: cada ponto só acende quando o feixe passa por cima dele e apaga até a próxima volta
  {
    const { ctx, page } = await novaPagina();
    await page.waitForSelector('.blip');
    const r = await page.evaluate(() => {
      const anims = document.getAnimations();
      anims.forEach((a) => a.pause());
      const beam = document.querySelector('.beam');
      const T = parseFloat(getComputedStyle(document.querySelector('.radar')).getPropertyValue('--T')) * 1000;
      const anguloDoFeixe = () => { const m = new DOMMatrixReadOnly(getComputedStyle(beam).transform); return ((Math.atan2(m.b, m.a) * 180 / Math.PI) + 360) % 360; };
      const em = (ms) => anims.forEach((a) => { a.currentTime = ms; });
      return [...document.querySelectorAll('.blip')].map((b) => {
        const x = +b.getAttribute('cx') - 200, y = +b.getAttribute('cy') - 200;
        const angulo = ((Math.atan2(x, -y) * 180 / Math.PI) + 360) % 360;
        const atraso = b.getAnimations()[0].effect.getTiming().delay;
        const op = (ms) => { em(ms); return +getComputedStyle(b).opacity; };
        em(atraso + 50); const feixe = anguloDoFeixe();
        return { angulo, atraso, T, feixe, antes: op(atraso - 150), logoApos: op(atraso + 50), meio: op(atraso + 0.4 * T), fim: op(atraso + 0.85 * T), proximaVolta: op(atraso + T + 50) };
      });
    });
    assert.ok(r.length >= 8, 'pontos do radar: ' + r.length);
    for (const b of r) {
      const esperado = (b.angulo + 360 * 50 / b.T) % 360;
      const dif = Math.abs(((b.feixe - esperado + 540) % 360) - 180);
      assert.ok(dif < 1.2, `feixe a ${b.feixe.toFixed(1)}° quando o ponto de ${b.angulo.toFixed(0)}° acende (esperado ${esperado.toFixed(1)}°)`);
      assert.equal(b.antes, 0, 'apagado antes de o feixe chegar');
      assert.ok(b.logoApos > 0.9, 'aceso logo depois da passagem: ' + b.logoApos);
      assert.ok(b.meio > 0.05 && b.meio < 0.9, 'esmaecendo no meio da volta: ' + b.meio);
      assert.ok(b.fim < 0.02, 'apagado antes da próxima passagem: ' + b.fim);
      assert.ok(b.proximaVolta > 0.9, 'acende de novo na volta seguinte: ' + b.proximaVolta);
    }
    ok('radar: ' + r.length + ' pontos só acendem quando o feixe passa e esmaecem até a próxima volta');
    await ctx.close();
  }

  // 3. prazo conta a partir de "agora" e compras vencidas ficam apagadas e no fim de cada área
  {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date('2026-12-22T15:00:00Z') }); // 12:00 em Brasília
    await page.route('**/api/**', (r) => r.fulfill({ status: 204 }));
    await page.goto(base + '/');
    await page.waitForSelector('#ex-list li');
    await page.click('.seg[data-plano="completo"]');
    await page.click('#ex-more');
    const grupos = await page.locator('#ex-list .gbox').evaluateAll((g) => g.map((x) => [...x.querySelectorAll('li.bid')].map((l) => l.className)));
    const todas = grupos.flat();
    const over = todas.filter((c) => c.includes('over')).length;
    assert.ok(over >= 5 && over < todas.length, 'algumas encerradas: ' + over + ' de ' + todas.length);
    for (const g of grupos) {
      const i = g.findIndex((c) => c.includes('over'));
      if (i >= 0) assert.ok(g.slice(i).every((c) => c.includes('over')), 'encerradas no fim da área');
    }
    const primeiro = await page.locator('#ex-list li.bid .when b').first().textContent();
    assert.match(primeiro, /hoje|amanhã|em \d+ dias|em \d+ h|encerrada/);
    await page.clock.setFixedTime(new Date('2027-03-01T15:00:00Z'));
    await page.reload(); await page.waitForSelector('#ex-list li');
    await page.click('.seg[data-plano="completo"]'); await page.click('#ex-more');
    assert.equal(await page.locator('#ex-list li.bid.over').count(), await page.locator('#ex-list li.bid').count());
    ok('contagem de prazo relativa ao relógio; encerradas apagadas e no fim de cada área');
    await ctx.close();
  }

  // 4. cadastro, passo 1: validações
  {
    const { ctx, page, log } = await novaPagina({}, { query: '?o=Grupo-TI!' });
    const f = page.locator('form.lead-form[data-where="hero"]');
    await f.locator('button[type=submit]').click();
    assert.match(await f.locator('.err').textContent(), /e-mail/);
    await f.locator('input[name=email]').fill('quase@');
    await f.locator('button[type=submit]').click();
    assert.match(await f.locator('.err').textContent(), /e-mail/);
    await f.locator('input[name=email]').fill('  Maria@Loja.com.br ');
    await f.locator('button[type=submit]').click();
    assert.match(await f.locator('.err').textContent(), /concordância/);
    assert.equal(log.leads.length, 0, 'nada enviado enquanto inválido');
    await f.locator('input[name=consent]').check();
    await f.locator('button[type=submit]').click();
    await page.waitForSelector('.detail');
    assert.equal(log.leads.length, 1);
    assert.deepEqual(log.leads[0], { email: 'maria@loja.com.br', consent: true, origem: 'grupo-ti', website: '' });
    assert.equal(await f.isVisible(), false, 'formulário some após o sucesso');
    assert.ok(log.events.some((e) => e.type === 'lead' && e.tag === 'hero'));
    ok('passo 1: validações, payload normalizado, origem do link, evento de funil');

    // 5. passo 2
    const d = page.locator('.detail').first();
    await d.locator('input[name=uf][value=PR]').uncheck();
    await d.locator('input[name=uf][value=SC]').uncheck();
    await d.locator('button[type=submit]').click();
    assert.match(await d.locator('.err').textContent(), /estado/);
    await d.locator('input[name=uf][value=SC]').check();
    assert.equal(await d.locator('input[name=area]').count(), (await page.evaluate(() => JSON.parse(document.getElementById('exemplo-data').textContent).areas.length)), 'uma caixa por área');
    await d.locator('input[name=area][value=ti]').check();
    await d.locator('input[name=area][value=obras]').check();
    await d.locator('input[name=termos]').fill('switch, cabeamento');
    await d.locator('select[name=canal]').selectOption('whatsapp');
    await d.locator('input[name=fundador]').check();
    await d.locator('button[type=submit]').click();
    await page.waitForSelector('[data-copy]');
    assert.equal(log.leads.length, 2);
    assert.deepEqual(log.leads[1], { email: 'maria@loja.com.br', consent: true, origem: 'grupo-ti', ufs: ['SC'], areas: ['obras', 'ti'], termos: 'switch, cabeamento', canal: 'whatsapp', fundador: true });
    assert.match(await page.locator('.detail [data-msg]').textContent(), /plano de fundador/);
    ok('passo 2: exige um estado, envia preferências, confirma interesse no plano sem cobrar');
    await ctx.close();
  }

  // 6. pular o passo 2 e copiar o link
  {
    const { ctx, page, log } = await novaPagina({ permissions: ['clipboard-read', 'clipboard-write'] });
    const f = page.locator('form.lead-form[data-where="fim"]');
    await f.locator('input[name=email]').fill('joao@ti.com.br');
    await f.locator('input[name=consent]').check();
    await f.locator('button[type=submit]').click();
    await page.waitForSelector('.detail [data-skip]');
    await page.click('[data-skip]');
    await page.waitForSelector('[data-copy]');
    await page.click('[data-copy]');
    await page.waitForSelector('[data-copied]:not([hidden])');
    assert.equal(log.leads.length, 1, 'pular não envia nada além do passo 1');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^http:\/\/127\.0\.0\.1:\d+\/$/);
    ok('pular o passo 2 mantém só o cadastro básico; botão de copiar o link funciona');
    await ctx.close();
  }

  // 6b. hospedagem estática (sem backend): modo demonstração, sem enganar ninguém
  {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'text/html', body: '<h1>404</h1>' }));
    await page.goto(base + '/');
    const f = page.locator('form.lead-form[data-where="hero"]');
    await f.locator('input[name=email]').fill('teste@ti.com.br');
    await f.locator('input[name=consent]').check();
    await f.locator('button[type=submit]').click();
    await page.waitForSelector('.detail');
    assert.match(await page.locator('.detail .ok-box').first().textContent(), /demonstração.*não grava nada/i);
    await page.locator('.detail button[type=submit]').click();
    await page.waitForSelector('[data-copy]');
    assert.match(await page.locator('.detail .ok-box').textContent(), /nada foi gravado.*Nenhum e-mail será enviado/);
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex, nofollow');
    ok('sem backend (404): modo demonstração avisa que nada foi gravado; página fora dos buscadores');
    await ctx.close();
  }

  // 6c. demonstração fixa (meta radar-demo): nenhuma chamada de rede, fluxo completo, sem botão de copiar
  {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    const chamadas = [];
    page.on('request', (r) => { if (r.url().includes('/api/')) chamadas.push(r.url()); });
    await page.route('**/', async (route) => {
      const resp = await route.fetch();
      const body = (await resp.text()).replace('<head>', '<head><meta name="radar-demo" content="1">');
      await route.fulfill({ response: resp, body });
    });
    await page.goto(base + '/');
    await page.waitForSelector('#ex-list li');
    const f = page.locator('form.lead-form[data-where="fim"]');
    await f.locator('input[name=email]').fill('demo@ti.com.br');
    await f.locator('input[name=consent]').check();
    await f.locator('button[type=submit]').click();
    await page.waitForSelector('.detail');
    await page.locator('.detail button[type=submit]').click();
    await page.waitForSelector('.detail .ok-box');
    assert.match(await page.locator('.detail .ok-box').textContent(), /nada foi gravado/);
    assert.equal(await page.locator('[data-share]').isVisible(), false);
    assert.deepEqual(chamadas, [], 'nenhuma chamada a /api na demonstração fixa');
    ok('demonstração fixa: fluxo completo sem nenhuma chamada de rede');
    await ctx.close();
  }

  // 7. CTA do plano de fundador pré-marca o interesse
  {
    const { ctx, page } = await novaPagina();
    await page.click('a[data-cta="fundador"]');
    const f = page.locator('form.lead-form[data-where="hero"]');
    await f.locator('input[name=email]').fill('ana@ti.com.br');
    await f.locator('input[name=consent]').check();
    await f.locator('button[type=submit]').click();
    await page.waitForSelector('.detail');
    assert.equal(await page.locator('.detail input[name=fundador]').isChecked(), true);
    ok('"Quero entrar" no plano de fundador vem com o interesse marcado');
    await ctx.close();
  }

  // 8. backend fora do ar: mensagem, botão volta, nada some
  {
    const { ctx, page } = await novaPagina({}, { leadStatus: 500, leadBody: { ok: false, error: 'db' } });
    const f = page.locator('form.lead-form[data-where="hero"]');
    await f.locator('input[name=email]').fill('a@b.com');
    await f.locator('input[name=consent]').check();
    await f.locator('button[type=submit]').click();
    await page.waitForFunction(() => document.querySelector('.err').textContent.length > 0);
    assert.match(await f.locator('.err').textContent(), /Tente de novo/);
    assert.equal(await f.locator('button[type=submit]').isDisabled(), false);
    assert.equal(await f.isVisible(), true);
    ok('erro do servidor: mensagem clara, botão reabilitado, formulário preservado');
    await ctx.close();
  }

  // 9. celular, tema escuro e capturas
  {
    const { ctx, page } = await novaPagina({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.waitForSelector('#ex-list li');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 0, 'sem rolagem horizontal no celular: ' + over);
    const pequenos = await page.evaluate(() => [...document.querySelectorAll('button, a.btn, input:not([type=checkbox]):not(.hp input), select, summary')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 60)));
    assert.deepEqual(pequenos, [], 'alvos de toque com ao menos 44px');
    if (outDir) { fs.mkdirSync(outDir, { recursive: true }); await page.screenshot({ path: path.join(outDir, 'mobile.png') }); await page.screenshot({ path: path.join(outDir, 'mobile-completa.png'), fullPage: true }); }
    ok('celular 390px: sem rolagem lateral e alvos de toque de 44px');
    await ctx.close();
  }
  {
    const { ctx, page } = await novaPagina({ viewport: { width: 1200, height: 900 }, colorScheme: 'dark' });
    await page.waitForSelector('#ex-list li');
    if (outDir) await page.screenshot({ path: path.join(outDir, 'escuro.png') });
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.notEqual(bg, 'rgb(244, 240, 230)');
    ok('tema escuro aplicado');
    await ctx.close();
  }
  {
    const { ctx, page } = await novaPagina({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
    await page.waitForSelector('#ex-list li');
    if (outDir) { await page.screenshot({ path: path.join(outDir, 'topo.png') }); await page.screenshot({ path: path.join(outDir, 'completa.png'), fullPage: true }); }
    await ctx.close();
  }

  await browser.close(); server.close();
  console.log(`\n${passed} verificações passaram.`);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
