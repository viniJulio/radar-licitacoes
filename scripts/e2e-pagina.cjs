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
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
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

  async function novaPagina(opts = {}, { leadStatus = 200, leadBody = { ok: true }, query = '', rota = '/', ir = true } = {}) {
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
    if (ir) await page.goto(base + (rota === '/' ? '/' + query : rota));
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
        const radar = document.querySelector('.radar');
        const x = +b.getAttribute('cx') - +radar.dataset.cx, y = +b.getAttribute('cy') - +radar.dataset.cy;
        const angulo = ((Math.atan2(x, -y) * 180 / Math.PI) + 360) % 360;
        const atraso = b.getAnimations()[0].effect.getTiming().delay;
        const op = (ms) => { em(ms); return +getComputedStyle(b).opacity; };
        em(atraso + 50); const feixe = anguloDoFeixe();
        return { angulo, atraso, T, feixe, antes: op(atraso - 150), logoApos: op(atraso + 50), meio: op(atraso + 0.4 * T), fim: op(atraso + 0.85 * T), proximaVolta: op(atraso + T + 50) };
      });
    });
    assert.ok(r.length >= 12, 'cidades no radar: ' + r.length);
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
    ok('radar em forma de mapa: ' + r.length + ' cidades só acendem quando o feixe passa e esmaecem até a próxima volta');
    await ctx.close();
  }

  // 2c. o radar tem o formato de PR e SC e é centralizado no celular
  {
    const { ctx, page } = await novaPagina();
    await page.waitForSelector('.radar .borda path');
    const info = await page.evaluate(() => {
      const r = document.querySelector('.radar');
      const paths = [...r.querySelectorAll('.borda path')];
      const lit = getComputedStyle(r.querySelector('.lit')).clipPath;
      // cada cidade precisa estar dentro de um dos estados (testa com o próprio navegador)
      const svg = r.querySelector('.r-base');
      const fora = [...r.querySelectorAll('.blip')].filter((b) => {
        const pt = svg.createSVGPoint(); pt.x = +b.getAttribute('cx'); pt.y = +b.getAttribute('cy');
        return !paths.some((p) => p.isPointInFill(pt));
      }).length;
      const box = r.getBoundingClientRect();
      return { estados: paths.length, lit, fora, ratio: box.width / box.height, esperado: +r.dataset.largura / +r.dataset.altura, textos: [...r.querySelectorAll('text')].map((t) => t.textContent) };
    });
    assert.equal(info.estados, 2, 'dois contornos: PR e SC');
    assert.match(info.lit, /url\(.*mapa-luz.*\)/, 'o feixe é recortado no formato do mapa');
    assert.equal(info.fora, 0, 'toda cidade cai dentro de PR ou SC');
    assert.ok(Math.abs(info.ratio - info.esperado) < 0.01, `proporção do mapa: ${info.ratio} x ${info.esperado}`);
    assert.deepEqual(info.textos, [], 'o mapa não tem siglas escritas');
    ok('radar: tem o formato de PR e SC, o feixe é recortado no mapa e toda cidade fica dentro dos estados');
    // a troca do radar não pode mexer no resto da página: seções na ordem certa, direto dentro do <main>, e os números no lugar
    const estrutura = await (async () => {
      const c2 = await browser.newContext({ viewport: { width: 1200, height: 900 } });
      const pg = await c2.newPage();
      await pg.route('**/api/**', (r) => r.fulfill({ status: 204 }));
      await pg.goto(base + '/'); await pg.waitForSelector('.radar .borda path');
      const r = await pg.evaluate(() => ({
        filhos: [...document.querySelector('main[data-pagina="inicio"]').children].map((e) => e.id),
        fatos: document.querySelectorAll('#numeros .fact').length,
        alturaHero: document.querySelector('.hero').getBoundingClientRect().height,
        radarNoHero: !!document.querySelector('.hero .radar'),
      }));
      await c2.close(); return r;
    })();
    assert.deepEqual(estrutura.filhos, ['topo', 'numeros', 'exemplo', 'como', 'planos', 'duvidas', 'lista', 'privacidade']);
    assert.equal(estrutura.fatos, 3);
    assert.ok(estrutura.alturaHero < 1100, 'o herói não engole as outras seções: ' + estrutura.alturaHero);
    assert.equal(estrutura.radarNoHero, true);
    ok('página inicial: oito seções na ordem certa, três números no lugar e o radar dentro do herói');
    await ctx.close();
    for (const largura of [360, 390, 430]) {
      const m = await browser.newContext({ viewport: { width: largura, height: 800 }, isMobile: true, hasTouch: true });
      const pg = await m.newPage();
      await pg.route('**/api/**', (r) => r.fulfill({ status: 204 }));
      await pg.goto(base + '/'); await pg.waitForSelector('.radar .borda path');
      const c = await pg.evaluate(() => { const b = document.querySelector('.radar').getBoundingClientRect(); return { esq: b.left, dir: window.innerWidth - b.right, w: b.width }; });
      assert.ok(Math.abs(c.esq - c.dir) <= 1.5, `${largura}px: radar centralizado (esquerda ${c.esq.toFixed(1)}, direita ${c.dir.toFixed(1)})`);
      assert.ok(c.w >= 240, `${largura}px: radar com tamanho útil (${c.w.toFixed(0)}px)`);
      await m.close();
    }
    ok('celular (360, 390 e 430 px): o radar fica centralizado, com margens iguais dos dois lados');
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

  // 7. os CTAs do plano completo levam à página de assinatura (e contam o clique)
  {
    const { ctx, page, log } = await novaPagina();
    const links = await page.locator('a[data-cta="fundador"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    assert.ok(links.length >= 2 && links.every((h) => h === 'assinar.html'), 'CTAs vão para assinar.html: ' + links);
    assert.equal(await page.locator('a.entrar').getAttribute('href'), 'entrar.html');
    ok('CTAs do plano completo apontam para a página de assinatura; menu tem "Entrar"');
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

  // 10. página de assinatura: campos obrigatórios, pedido, caminho para o pagamento
  {
    const { ctx, page } = await novaPagina({}, { rota: '/assinar.html' });
    const pedidos = [];
    let resposta = { ok: true, pedido: 'p1', pagamentoUrl: 'https://pagamento.exemplo/pagar?ref=p1' };
    await page.route('**/api/pedido', async (route) => { pedidos.push(JSON.parse(route.request().postData())); await route.fulfill({ status: resposta.ok ? 200 : 400, contentType: 'application/json', body: JSON.stringify(resposta) }); });
    const f = page.locator('#form-assinar');
    const enviar = async () => { await f.locator('button[type=submit]').click(); };
    await enviar();
    assert.match(await f.locator('.err').textContent(), /nome completo/);
    await f.locator('#a-nome').fill('Maria da Silva'); await enviar();
    assert.match(await f.locator('.err').textContent(), /e-mail/);
    await f.locator('#a-email').fill('maria@loja.com.br'); await enviar();
    assert.match(await f.locator('.err').textContent(), /WhatsApp/);
    await f.locator('#a-whatsapp').fill('1234'); await enviar();
    assert.match(await f.locator('.err').textContent(), /WhatsApp/);
    await f.locator('#a-whatsapp').fill('(41) 99999-1234'); await enviar();
    assert.match(await f.locator('.err').textContent(), /empresa/);
    await f.locator('#a-empresa').fill('Loja da Maria'); await enviar();
    assert.match(await f.locator('.err').textContent(), /condições/);
    assert.equal(pedidos.length, 0, 'nada enviado enquanto faltar campo obrigatório');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'a-aceite', 'o foco vai para o campo com problema');
    // os cinco campos são obrigatórios no HTML também
    assert.equal(await f.locator('input[required]').count(), 4);
    await f.locator('#a-aceite').check(); await enviar();
    await page.waitForSelector('#apos:not([hidden])');
    assert.deepEqual(pedidos[0], { nome: 'Maria da Silva', email: 'maria@loja.com.br', whatsapp: '(41) 99999-1234', empresa: 'Loja da Maria', aceite: true, origem: '', website: '' });
    assert.equal(await f.isVisible(), false);
    const href = await page.locator('#apos a.btn').getAttribute('href');
    assert.equal(href, 'https://pagamento.exemplo/pagar?ref=p1');
    assert.match(await page.locator('#apos').innerText(), /maria@loja\.com\.br/);
    assert.match(await page.locator('.summary').innerText(), /R\$ 29/);
    ok('assinatura: 5 campos obrigatórios validados um a um, pedido enviado, botão leva ao pagamento');
    await ctx.close();

    // sem endereço de pagamento configurado: diz a verdade
    const b = await novaPagina({}, { rota: '/assinar.html?o=Grupo-TI' });
    const ped2 = [];
    await b.page.route('**/api/pedido', async (route) => { ped2.push(JSON.parse(route.request().postData())); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, pedido: 'p2', pagamentoUrl: null }) }); });
    const f2 = b.page.locator('#form-assinar');
    await f2.locator('#a-nome').fill('João Souza'); await f2.locator('#a-email').fill('joao@x.com.br'); await f2.locator('#a-whatsapp').fill('+55 41 3333-4444'); await f2.locator('#a-empresa').fill('Souza ME'); await f2.locator('#a-aceite').check();
    await f2.locator('button[type=submit]').click();
    await b.page.waitForSelector('#apos:not([hidden])');
    assert.equal(ped2[0].origem, 'grupo-ti');
    assert.match(await b.page.locator('#apos').innerText(), /ainda não está liberado/);
    assert.equal(await b.page.locator('#apos a.btn').count(), 0, 'sem link de pagamento inventado');
    // erro do servidor aponta o campo
    await b.ctx.close();

    const c = await novaPagina({}, { rota: '/assinar.html' });
    await c.page.route('**/api/pedido', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'whatsapp' }) }));
    const f3 = c.page.locator('#form-assinar');
    await f3.locator('#a-nome').fill('Ana Lima'); await f3.locator('#a-email').fill('ana@x.com.br'); await f3.locator('#a-whatsapp').fill('(11) 98888-7777'); await f3.locator('#a-empresa').fill('Ana Ltda'); await f3.locator('#a-aceite').check();
    await f3.locator('button[type=submit]').click();
    await c.page.waitForFunction(() => document.querySelector('#form-assinar .err').textContent.length > 0);
    assert.match(await f3.locator('.err').textContent(), /WhatsApp/);
    assert.equal(await f3.locator('button[type=submit]').isDisabled(), false);
    ok('assinatura: sem link de pagamento o texto não promete o que não existe; erro do servidor volta ao campo certo');
    await c.ctx.close();
  }

  // 11. entrar: login, erros sem revelar quem é assinante, esqueci a senha
  {
    const { ctx, page } = await novaPagina({}, { rota: '/entrar.html' });
    let respostaLogin = { status: 401, corpo: { ok: false, error: 'credenciais' } };
    const logins = [], esqueci = [];
    await page.route('**/api/conta/login', async (route) => { logins.push(JSON.parse(route.request().postData())); await route.fulfill({ status: respostaLogin.status, contentType: 'application/json', body: JSON.stringify(respostaLogin.corpo) }); });
    await page.route('**/api/conta/esqueci', async (route) => { esqueci.push(JSON.parse(route.request().postData())); await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    await page.route('**/api/conta/me', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false}' }));
    const f = page.locator('#form-entrar');
    assert.equal(await f.locator('#e-senha').getAttribute('type'), 'password');
    assert.equal(await f.locator('#e-email').getAttribute('autocomplete'), 'username');
    assert.equal(await f.locator('#e-senha').getAttribute('autocomplete'), 'current-password');
    await f.locator('button[type=submit]').click();
    assert.match(await f.locator('.err').textContent(), /e-mail/);
    await f.locator('#e-email').fill('maria@loja.com.br'); await f.locator('button[type=submit]').click();
    assert.match(await f.locator('.err').textContent(), /senha/i);
    assert.equal(logins.length, 0);
    await f.locator('#e-senha').fill('errada12345'); await f.locator('button[type=submit]').click();
    await page.waitForFunction(() => /incorretos/.test(document.querySelector('#form-entrar .err').textContent));
    assert.equal(await f.locator('#e-senha').inputValue(), '', 'a senha digitada é apagada depois do erro');
    assert.deepEqual(logins[0], { email: 'maria@loja.com.br', senha: 'errada12345' });
    respostaLogin = { status: 429, corpo: { ok: false, error: 'bloqueado', minutos: 12 } };
    await f.locator('#e-senha').fill('outra123456'); await f.locator('button[type=submit]').click();
    await page.waitForFunction(() => /12 minutos/.test(document.querySelector('#form-entrar .err').textContent));
    // esqueci a senha
    await page.click('#alternar-esqueci');
    assert.equal(await page.locator('#form-esqueci').isVisible(), true);
    assert.equal(await page.locator('#form-entrar').isVisible(), false);
    assert.equal(await page.locator('#x-email').inputValue(), 'maria@loja.com.br', 'leva o e-mail já digitado');
    await page.locator('#form-esqueci button[type=submit]').click();
    await page.waitForSelector('#esqueci-ok:not([hidden])');
    assert.match(await page.locator('#esqueci-ok').textContent(), /Se existir uma assinatura/);
    assert.deepEqual(esqueci[0], { email: 'maria@loja.com.br' });
    await page.click('#alternar-esqueci');
    assert.equal(await page.locator('#form-entrar').isVisible(), true);
    ok('entrar: validação, erro igual para tudo, aviso de bloqueio, senha apagada após erro, "esqueci" sem revelar se a conta existe');
    await ctx.close();
  }

  // 12. área do assinante: dados, resumo completo, preferências, troca de senha, sair
  {
    const compras = [
      { id: 'a1', area: 'obras', uf: 'PR', objeto: 'Pavimentação de ruas', orgao: 'Município de Teste', municipio: 'Curitiba', modalidade: 'Pregão - Eletrônico', valor: 123456.78, encerramento: '2099-01-10T09:00:00', link: 'https://pncp.gov.br/app/editais/1/2026/1', itens: 2, exclusivos: 2, amostra: ['Asfalto'] },
      { id: 't1', area: 'ti', uf: 'SC', objeto: 'Notebooks', orgao: 'Município de Teste', municipio: 'Joinville', modalidade: 'Dispensa', valor: 9000, encerramento: '2099-01-05T09:00:00', link: 'https://pncp.gov.br/app/editais/1/2026/2', itens: 3, exclusivos: 0, amostra: [] },
    ];
    const catalogo = [{ chave: 'obras', nome: 'Obras', curto: 'Obras' }, { chave: 'ti', nome: 'TI', curto: 'TI e telecom' }, { chave: 'outros', nome: 'Outros objetos', curto: 'Outros objetos' }];
    const conta = { email: 'maria@loja.com.br', nome: 'Maria da Silva', empresa: 'Loja da Maria', whatsapp: '5541999991234', planoAte: '2099-02-01T00:00:00.000Z', ativo: true, senhaTrocada: false, areas: [], ufs: ['PR', 'SC'], termos: '' };
    const { ctx, page } = await novaPagina({}, { ir: false });
    const chamadas = [];
    await page.route('**/api/conta/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, conta, catalogo }) }));
    await page.route('**/api/conta/resumo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, geradoEm: '2026-12-17T12:00:00.000Z', periodo: 'entre 15/12 e 17/12/2026', totalNoResumo: 5, areas: [{ chave: 'obras', nome: 'Obras', curto: 'Obras', total: 1 }, { chave: 'ti', nome: 'TI', curto: 'TI e telecom', total: 1 }], compras }) }));
    for (const a of ['preferencias', 'senha', 'sair']) await page.route(`**/api/conta/${a}`, async (r) => { chamadas.push([a, JSON.parse(r.request().postData() || '{}')]); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    await page.goto(base + '/conta.html');
    await page.waitForSelector('#c-resumo .bid');
    assert.match(await page.locator('#c-ola').textContent(), /Olá, Maria/);
    assert.match(await page.locator('#c-stat-plano').textContent(), /ativo/);
    assert.equal(await page.locator('#c-ate').textContent(), '01/02/2099');
    assert.equal(await page.locator('#c-empresa').textContent(), 'Loja da Maria');
    assert.equal(await page.locator('#c-alerta-senha').isVisible(), true, 'avisa que a senha ainda é a gerada');
    const texto = await page.locator('#c-resumo').innerText();
    assert.match(texto, /R\$\s*123\.456,78/, 'o assinante vê o valor');
    assert.match(texto, /Exclusiva ME\/EPP/);
    assert.match(texto, /Itens: Asfalto/);
    assert.equal(await page.locator('#c-resumo .gbox').count(), 2);
    assert.equal(await page.locator('#c-resumo .val.lock').count(), 0, 'nada bloqueado na área do assinante');
    assert.equal(await page.locator('#c-areas input').count(), 3);
    // preferências
    await page.locator('#c-areas input[value=ti]').check(); await page.locator('#c-ufs input[value=PR]').uncheck(); await page.fill('#c-termos', 'notebook, cimento');
    await page.locator('#form-prefs button[type=submit]').click();
    await page.waitForSelector('#c-prefs-ok:not([hidden])');
    assert.deepEqual(chamadas.find((c) => c[0] === 'preferencias')[1], { areas: ['ti'], ufs: ['SC'], termos: 'notebook, cimento' });
    await page.locator('#c-ufs input[value=SC]').uncheck(); await page.locator('#form-prefs button[type=submit]').click();
    assert.match(await page.locator('#form-prefs .err').textContent(), /estado/);
    // senha
    const fs2 = page.locator('#form-senha');
    await page.fill('#c-atual', 'SenhaGerada12'); await page.fill('#c-nova', 'curta1'); await fs2.locator('button[type=submit]').click();
    assert.match(await fs2.locator('.err').textContent(), /10 a 72/);
    await page.fill('#c-nova', 'somenteletrasaqui'); await fs2.locator('button[type=submit]').click();
    assert.match(await fs2.locator('.err').textContent(), /letra e número/);
    await page.fill('#c-nova', 'NovaSenha123'); await page.fill('#c-conf', 'NovaSenha124'); await fs2.locator('button[type=submit]').click();
    assert.match(await fs2.locator('.err').textContent(), /não são iguais/);
    await page.fill('#c-conf', 'NovaSenha123'); await fs2.locator('button[type=submit]').click();
    await page.waitForSelector('#c-senha-ok:not([hidden])');
    assert.deepEqual(chamadas.find((c) => c[0] === 'senha')[1], { atual: 'SenhaGerada12', nova: 'NovaSenha123' });
    assert.equal(await page.locator('#c-alerta-senha').isVisible(), false);
    assert.equal(await page.inputValue('#c-nova'), '', 'campos de senha limpos');
    // sair
    await page.route('**/entrar.html', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>entrar</title>' }));
    await page.click('#c-sair');
    await page.waitForURL('**/entrar.html');
    assert.ok(chamadas.some((c) => c[0] === 'sair'));
    ok('área do assinante: plano, resumo completo sem bloqueios, preferências, troca de senha com regras, sair');
    await ctx.close();
  }

  // 13. área do assinante sem sessão volta para a entrada; plano vencido não mostra o resumo
  {
    const a = await novaPagina({}, { ir: false });
    await a.page.route('**/api/conta/me', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":"nao_logado"}' }));
    await a.page.route('**/entrar.html', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>entrar</title>' }));
    await a.page.goto(base + '/conta.html');
    await a.page.waitForURL('**/entrar.html');
    await a.ctx.close();
    const b = await novaPagina({}, { ir: false });
    await b.page.route('**/api/conta/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, conta: { email: 'a@b.com', nome: 'Ana Lima', empresa: 'Ana', whatsapp: '', planoAte: '2020-01-01T00:00:00.000Z', ativo: false, senhaTrocada: true, areas: [], ufs: ['PR'], termos: '' }, catalogo: [] }) }));
    await b.page.goto(base + '/conta.html');
    await b.page.waitForSelector('#c-alerta-plano:not([hidden])');
    assert.equal(await b.page.locator('#resumo-bloco').isVisible(), false);
    assert.match(await b.page.locator('#c-stat-plano').textContent(), /Vencido/);
    ok('área do assinante: sem sessão volta para a entrada; plano vencido esconde o resumo e oferece renovar');
    await b.ctx.close();
  }

  // 14. sem servidor (hospedagem só de arquivos): as três páginas viram demonstração navegável
  {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'text/html', body: 'nao' }));
    await page.goto(base + '/conta.html');
    await page.waitForURL('**/entrar.html'); // sem sessão de demonstração, volta para entrar
    await page.fill('#e-email', 'visita@exemplo.com'); await page.fill('#e-senha', 'qualquer'); await page.click('#form-entrar button[type=submit]');
    await page.waitForURL('**/conta.html');
    await page.waitForSelector('#c-resumo .bid');
    assert.match(await page.locator('#c-ola').textContent(), /Olá, Assinante/);
    assert.ok(await page.locator('#c-areas input').count() >= 12);
    assert.equal(await page.locator('#c-resumo .gbox').count(), 1, 'com muitas áreas, abre uma por vez');
    const antes = await page.locator('#c-chips .chip').count();
    assert.ok(antes >= 12, 'chips de área: ' + antes);
    await page.locator('#c-areas input[value=obras]').check(); await page.locator('#form-prefs button[type=submit]').click();
    await page.waitForFunction((n) => document.querySelectorAll('#c-chips .chip').length < n, antes);
    assert.equal(await page.locator('#c-chips .chip').count(), 2, 'só "todas" e obras: a preferência filtra o resumo também na demonstração');
    await page.click('#c-sair');
    await page.waitForURL('**/entrar.html');
    assert.deepEqual(erros, []);
    ok('sem servidor: entrar com qualquer senha, ver o resumo de exemplo, filtrar por área, sair');
    await ctx.close();
  }

  // 15. demonstração de página única (artifact): as quatro páginas viram telas, sem nenhuma chamada de rede
  {
    const { execFileSync } = require('node:child_process');
    const os = require('node:os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-demo-'));
    execFileSync(process.execPath, [path.join(__dirname, 'empacotar-demo.mjs'), dir], { stdio: 'pipe' });
    const srv2 = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      const f = path.join(dir, u.pathname === '/' ? 'index.html' : u.pathname);
      if (!f.startsWith(dir) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
    });
    await new Promise((r) => srv2.listen(0, r));
    const b2 = `http://127.0.0.1:${srv2.address().port}`;
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    const api = [], erros = [];
    page.on('request', (r) => { if (r.url().includes('/api/')) api.push(r.url()); });
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) erros.push(m.text()); });
    page.on('pageerror', (e) => erros.push(e.message));
    const visivel = (n) => page.locator(`main[data-pagina="${n}"]`).isVisible();
    await page.goto(b2 + '/');
    await page.waitForSelector('#ex-list li');
    assert.equal(await visivel('inicio'), true);
    assert.equal(await visivel('assinar') || await visivel('entrar') || await visivel('conta'), false);
    assert.match(await page.locator('.demofaixa').textContent(), /demonstração/i);

    // inicial → assinar (CTA do plano completo) → pedido simulado
    await page.click('#planos a[data-cta="fundador"]');
    await page.waitForSelector('main[data-pagina="assinar"]:not([hidden])');
    assert.equal(await visivel('assinar'), true);
    assert.equal(await visivel('inicio'), false);
    await page.fill('#a-nome', 'Maria da Silva'); await page.fill('#a-email', 'maria@loja.com.br'); await page.fill('#a-whatsapp', '(41) 99999-1234'); await page.fill('#a-empresa', 'Loja da Maria'); await page.check('#a-aceite');
    await page.click('#form-assinar button[type=submit]');
    await page.waitForSelector('#apos:not([hidden])');
    assert.match(await page.locator('#apos').innerText(), /demonstração/i);
    await page.click('#apos a.btn');
    await page.waitForSelector('main[data-pagina="entrar"]:not([hidden])');
    assert.equal(await visivel('entrar'), true);

    // entrar com qualquer senha → conta com o resumo de exemplo
    await page.fill('#e-email', 'visita@exemplo.com'); await page.fill('#e-senha', 'qualquer'); await page.click('#form-entrar button[type=submit]');
    await page.waitForSelector('main[data-pagina="conta"]:not([hidden])');
    await page.waitForSelector('#c-resumo .bid');
    assert.equal(await visivel('conta'), true);
    assert.match(await page.locator('#c-resumo').innerText(), /R\$\s*\d/);
    // âncora interna da conta (#seguranca) continua na tela da conta
    await page.click('#c-alerta-senha a');
    assert.equal(await visivel('conta'), true);
    await page.click('#c-sair');
    await page.waitForSelector('main[data-pagina="entrar"]:not([hidden])');
    // sem sessão, a conta manda de volta para a entrada
    await page.evaluate(() => { location.hash = '#conta'; });
    await page.waitForSelector('main[data-pagina="entrar"]:not([hidden])');
    // âncora de seção de outra tela abre a tela certa
    await page.evaluate(() => { location.hash = '#planos'; });
    await page.waitForFunction(() => !document.querySelector('main[data-pagina="inicio"]').hidden);
    assert.equal(await visivel('inicio'), true);
    // brand e botão voltar do navegador
    await page.goBack();
    assert.deepEqual(api, [], 'nenhuma chamada a /api na demonstração de página única');
    assert.deepEqual(erros, [], 'sem erros no console: ' + erros.join(' | '));
    ok('demonstração de página única: início → assinar → entrar → conta → sair, âncoras e voltar do navegador, sem rede');
    await ctx.close(); srv2.close(); fs.rmSync(dir, { recursive: true, force: true });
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
    await ctx.close();
    // as três páginas novas, no celular
    for (const rota of ['/assinar.html', '/entrar.html', '/conta.html']) {
      const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const pg = await m.newPage();
      await pg.route('**/api/**', (r) => r.fulfill({ status: 404, body: '' }));
      await pg.evaluate(() => 0);
      await pg.goto(base + '/entrar.html'); await pg.evaluate(() => sessionStorage.setItem('radar-demo-sessao', JSON.stringify({ email: 'a@b.com' })));
      await pg.goto(base + rota); await pg.waitForTimeout(400);
      if (rota === '/conta.html') await pg.waitForSelector('#c-resumo .bid');
      const sobra = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(sobra <= 0, `${rota}: sem rolagem lateral no celular (${sobra})`);
      const peq = await pg.evaluate(() => [...document.querySelectorAll('button, a.btn, input:not([type=checkbox]):not([type=hidden]), select, summary')].filter((e) => e.offsetParent && !e.closest('.hp') && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 70)));
      assert.deepEqual(peq, [], `${rota}: alvos de toque com ao menos 44px`);
      await m.close();
    }
    ok('celular 390px: início e as três páginas novas sem rolagem lateral e com alvos de toque de 44px');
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
