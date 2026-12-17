(function () {
  'use strict';

  // ---- CONFIG: edite aqui antes de publicar ----
  var CONFIG = {
    contactEmail: '',      // e-mail para pedidos de exclusão (exibido na página). LGPD pede um canal de contato.
    priceFounder: 'R$ 29', // preço do plano de fundador. Esvazie ('') para não mostrar preço.
    freePorArea: '5',      // licitações por área no plano grátis (mesmo número de src/planos.js; o teste confere)
    about: ''              // 1 ou 2 frases sobre quem faz o serviço. Vazio: a pergunta "Quem faz isso?" some.
  };

  // ---- utilidades ----
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function applyConfig(root) {
    Object.keys(CONFIG).forEach(function (k) {
      $all('[data-cfg="' + k + '"]', root).forEach(function (el) { el.textContent = CONFIG[k]; });
      $all('[data-cfg-wrap="' + k + '"]', root).forEach(function (el) { el.hidden = !CONFIG[k]; });
    });
  }
  applyConfig(document);

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var quisFundador = false; // clicou em "Quero entrar" no plano de fundador

  function origem() {
    var q = new URLSearchParams(location.search);
    var o = q.get('o') || q.get('utm_source') || '';
    return o.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60);
  }

  // Contagem agregada de uso: sem cookie, sem identificação.
  // Demonstração fixa: a meta radar-demo só existe na cópia de demonstração (scripts/empacotar-demo.mjs).
  // Nesse modo nada sai do navegador: sem /api, sem contagem.
  var DEMO_FIXO = !!document.querySelector('meta[name="radar-demo"]');

  function beacon(type, tag) {
    if (DEMO_FIXO) return;
    try {
      var body = JSON.stringify({ type: type, tag: tag || '' });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/event', new Blob([body], { type: 'application/json' }));
      else fetch('/api/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true });
    } catch (e) { /* métrica nunca quebra a página */ }
  }
  beacon('view');

  function post(url, payload) {
    if (DEMO_FIXO) return Promise.resolve({ ok: false, status: 404, error: 'demo' });
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'json' }; }).then(function (j) { j.status = r.status; return j; }); });
  }

  // Hospedagem só de arquivos (ex.: GitHub Pages) responde 404 ou 405 a POST /api/lead: é a versão de demonstração.
  // O site de verdade responde sempre com JSON, então nunca cai aqui.
  function ehDemo(r) { return !r.ok && (r.status === 404 || r.status === 405); }
  var MSG_DEMO = 'Versão de demonstração: o cadastro não grava nada aqui. Você pode testar o fluxo inteiro.';

  // ---- prévia real ----
  var dataEl = $('#exemplo-data');
  var EX = { geradoEm: '', periodo: '', stats: {}, areas: [], compras: [] };
  try { EX = JSON.parse(dataEl.textContent); } catch (e) { /* sem prévia */ }
  var ST = EX.stats || {};
  var LIMITE_GRATIS = parseInt(CONFIG.freePorArea, 10) || 5;
  var AREAS_NO_INICIO = 4; // com "todas as áreas", começa mostrando as maiores e deixa o resto atrás de um botão

  // números da página vêm da própria medição que gerou a prévia
  (function () {
    var nomes = EX.areas.map(function (a) { return a.curto || a.nome; });
    var map = {
      periodo: EX.periodo || 'recentemente', porDia: ST.porDia, nAreas: ST.nAreas, total: ST.total, pctAte80: ST.pctAte80,
      pctExcl: ST.pctExcl, pctExclAte80: ST.pctExclAte80, pctOutros: ST.pctOutros,
      listaAreas: nomes.length ? nomes.join(', ') + '. Cada compra entra na área que as palavras do objeto indicam.' : ''
    };
    $all('[data-ex]').forEach(function (e) {
      var v = map[e.getAttribute('data-ex')];
      if (v !== undefined && v !== null && v !== '') e.textContent = v;
    });
  })();

  // O PNCP manda data e hora sem fuso: é horário de Brasília (UTC-3).
  function parseBRT(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || '');
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5])) : null;
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDia(d) { var x = new Date(d.getTime() - 3 * 3600000); return pad(x.getUTCDate()) + '/' + pad(x.getUTCMonth() + 1); }
  function fmtHora(d) { var x = new Date(d.getTime() - 3 * 3600000); return pad(x.getUTCHours()) + ':' + pad(x.getUTCMinutes()); }
  function diaBR(d) { var x = new Date(d.getTime() - 3 * 3600000); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); }

  function prazo(fim, now) {
    var ms = fim.getTime() - now.getTime();
    if (ms <= 0) return { txt: 'encerrada', cls: 'over' };
    var dias = Math.round((diaBR(fim) - diaBR(now)) / 86400000);
    if (dias === 0) return { txt: ms < 3 * 3600000 ? 'em ' + Math.max(1, Math.round(ms / 3600000)) + ' h' : 'hoje', cls: 'soon' };
    if (dias === 1) return { txt: 'amanhã', cls: 'soon' };
    return { txt: 'em ' + dias + ' dias', cls: dias <= 7 ? 'soon' : 'later' };
  }
  function brl(n) { return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  var estado = { plano: 'gratis', area: '', uf: '', me: false, ate80: false, expandido: false };
  var listEl = $('#ex-list'), countEl = $('#ex-count'), moreBtn = $('#ex-more'), lockInfo = $('#lock-info'), upCta = $('#up-cta'), chipsArea = $('#chips-area');

  function el(tag, cls, text, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  function filtrar() {
    var completo = estado.plano === 'completo';
    return EX.compras.filter(function (b) {
      if (estado.uf && b.uf !== estado.uf) return false;
      if (estado.area && b.area !== estado.area) return false;
      if (completo && estado.me && !(b.exclusivos > 0)) return false;
      if (completo && estado.ate80 && !(b.valor != null && b.valor <= 80000)) return false;
      return true;
    });
  }

  function linha(b, now, completo, parent) {
    var fim = parseBRT(b.encerramento);
    var pz = fim ? prazo(fim, now) : { txt: '', cls: 'later' };
    var row = el('li', 'bid ' + pz.cls, null, parent);
    var when = el('div', 'when', null, row);
    el('b', null, pz.txt, when);
    if (fim) el('span', null, 'até ' + fmtDia(fim) + ' ' + fmtHora(fim), when);
    var body = el('div', null, null, row);
    el('h4', null, b.objeto, body);
    el('p', 'meta', b.orgao + ' · ' + b.municipio + '/' + b.uf + ' · ' + b.modalidade, body);
    var tags = el('p', 'tags', null, body);
    if (completo) {
      el('span', 'val', b.valor != null ? brl(b.valor) : 'valor não informado', tags);
      if (b.itens > 0 && b.exclusivos === b.itens) el('span', 'badge', 'Exclusiva ME/EPP', tags);
      else if (b.exclusivos > 0) el('span', 'badge', b.exclusivos + ' de ' + b.itens + ' itens exclusivos ME/EPP', tags);
      if (b.amostra && b.amostra.length) el('p', 'items', 'Itens: ' + b.amostra.join(' | '), body);
    } else {
      el('span', 'val lock', 'valor, itens e marca ME/EPP: plano completo', tags);
    }
    if (/^https:\/\/pncp\.gov\.br\/app\/editais\//.test(b.link || '')) {
      var a = el('a', 'edital', 'Abrir edital no PNCP ↗', body);
      a.href = b.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
    }
  }

  function render() {
    var now = new Date();
    var completo = estado.plano === 'completo';
    var visiveis = filtrar();
    var filtrado = !!(estado.uf || (completo && (estado.me || estado.ate80)));
    var porArea = {};
    visiveis.forEach(function (b) { (porArea[b.area] = porArea[b.area] || []).push(b); });
    var grupos = EX.areas.filter(function (a) { return porArea[a.chave] && porArea[a.chave].length; });
    var escondidos = 0;
    if (!estado.area && !estado.expandido && grupos.length > AREAS_NO_INICIO) { escondidos = grupos.length - AREAS_NO_INICIO; grupos = grupos.slice(0, AREAS_NO_INICIO); }

    listEl.textContent = '';
    moreBtn.hidden = true;
    var linhas = 0;
    if (!grupos.length) el('p', 'empty', EX.compras.length ? 'Nenhuma compra com esses filtros na prévia.' : 'A prévia não está disponível agora.', listEl);
    grupos.forEach(function (g) {
      var rows = porArea[g.chave].slice().sort(function (a, b) {
        var fa = parseBRT(a.encerramento), fb = parseBRT(b.encerramento);
        var oa = fa && fa <= now, ob = fb && fb <= now;
        if (oa !== ob) return oa ? 1 : -1; // encerradas no fim
        return (fa ? fa.getTime() : Infinity) - (fb ? fb.getTime() : Infinity);
      });
      var mostradas = completo ? rows : rows.slice(0, LIMITE_GRATIS);
      var box = el('section', 'gbox', null, listEl);
      var head = el('h3', 'ghead', g.curto || g.nome, box);
      el('span', null, filtrado ? ' · ' + rows.length + ' na prévia' : ' · ' + g.total + ' no período', head);
      var ol = el('ol', 'list', null, box);
      mostradas.forEach(function (b) { linha(b, now, completo, ol); linhas++; });
      var total = filtrado ? rows.length : g.total;
      if (!completo && total > mostradas.length) el('p', 'gmore lock', '+' + (total - mostradas.length) + ' nesta área no plano completo', box);
      else if (completo && !filtrado && total > mostradas.length) el('p', 'gmore', 'A prévia mostra ' + mostradas.length + ' de ' + total + ' desta área; o resumo completo traz todas.', box);
    });
    if (escondidos) { moreBtn.hidden = false; moreBtn.textContent = 'Mostrar as outras ' + escondidos + ' áreas'; }
    countEl.textContent = linhas + (linhas === 1 ? ' compra' : ' compras') + ' na tela';
    lockInfo.textContent = completo
      ? 'Plano completo: as licitações das áreas que você escolher, sem corte, com valor, itens, marca ME/EPP e filtros.'
      : 'Plano grátis: até ' + LIMITE_GRATIS + ' licitações por área, sem valor, sem itens e sem a marca ME/EPP. Os filtros de ME/EPP e de valor são do plano completo.';
    lockInfo.classList.remove('flash');
    upCta.hidden = completo;
    $all('.chip[data-lock]').forEach(function (c) {
      c.setAttribute('aria-disabled', completo ? 'false' : 'true');
      c.classList.toggle('locked', !completo);
      c.setAttribute('aria-pressed', completo && estado[c.getAttribute('data-f')] ? 'true' : 'false');
    });
    $all('.seg').forEach(function (s) { s.setAttribute('aria-pressed', s.getAttribute('data-plano') === estado.plano ? 'true' : 'false'); });
    $all('.chip[data-area]').forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-area') === estado.area ? 'true' : 'false'); });
  }

  // chips de área: "todas" e uma por área, com o total do período
  (function () {
    function chip(area, texto) {
      var c = el('button', 'chip', texto, chipsArea);
      c.type = 'button'; c.setAttribute('data-area', area); c.setAttribute('aria-pressed', area === '' ? 'true' : 'false');
      c.addEventListener('click', function () { estado.area = area; estado.expandido = false; beacon('filtro', 'area'); render(); });
    }
    chip('', 'Todas as áreas (' + (ST.total || EX.compras.length) + ')');
    EX.areas.forEach(function (a) { chip(a.chave, (a.curto || a.nome) + ' (' + a.total + ')'); });
  })();

  $all('.seg').forEach(function (b) {
    b.addEventListener('click', function () {
      estado.plano = b.getAttribute('data-plano');
      if (estado.plano === 'gratis') { estado.me = false; estado.ate80 = false; }
      beacon('plano', estado.plano);
      render();
    });
  });
  $all('.chip[data-f]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var f = chip.getAttribute('data-f');
      if (chip.hasAttribute('data-lock') && estado.plano !== 'completo') {
        beacon('bloqueado', f);
        lockInfo.classList.remove('flash'); void lockInfo.offsetWidth; lockInfo.classList.add('flash');
        return;
      }
      if (f === 'uf') {
        estado.uf = chip.getAttribute('data-v');
        $all('.chip[data-f="uf"]').forEach(function (c) { c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'); });
      } else {
        estado[f] = !estado[f];
      }
      beacon('filtro', f === 'uf' ? 'uf' : f);
      render();
    });
  });
  moreBtn.addEventListener('click', function () { estado.expandido = true; beacon('filtro', 'mais'); render(); });
  render();

  // ---- cadastro em dois passos ----
  function mostraErro(form, msg) { var e = $('.err', form); e.textContent = msg || ''; }
  function bloqueia(form, on) { $all('button', form).forEach(function (b) { b.disabled = on; }); }

  function copiar(btn, wrap) {
    btn.addEventListener('click', function () {
      var url = location.origin + location.pathname;
      var done = function () { var c = $('[data-copied]', wrap); if (c) c.hidden = false; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copie o link:', url); });
      else window.prompt('Copie o link:', url);
      beacon('copiar');
    });
  }

  function passoFim(slot, msg, demo) {
    slot.textContent = '';
    var t = document.getElementById('tpl-fim').content.cloneNode(true);
    if (msg) $('[data-msg]', t).textContent = msg;
    if (demo) $('.ok-box', t).textContent = msg + ' Nenhum e-mail será enviado.';
    slot.appendChild(t);
    if (DEMO_FIXO) { $('[data-share]', slot).hidden = true; return; } // o link copiado seria o da hospedagem, não o da página
    copiar($('[data-copy]', slot), slot);
  }

  function passoDetalhes(slot, email, demo) {
    slot.textContent = '';
    slot.appendChild(document.getElementById('tpl-detalhes').content.cloneNode(true));
    applyConfig(slot);
    var form = $('form', slot);
    var areasBox = $('[data-areas]', slot);
    EX.areas.forEach(function (a) {
      var lab = el('label', 'check', null, areasBox);
      var inp = el('input', null, null, lab); inp.type = 'checkbox'; inp.name = 'area'; inp.value = a.chave;
      lab.appendChild(document.createTextNode(' '));
      el('span', null, a.curto || a.nome, lab);
    });
    var box = $('.detail', slot);
    if (demo) $('.ok-box', slot).textContent = MSG_DEMO;
    if (quisFundador) form.elements.fundador.checked = true;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('[data-skip]', form).addEventListener('click', function () { passoFim(slot, 'Tudo certo.'); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      mostraErro(form, '');
      var ufs = $all('input[name="uf"]:checked', form).map(function (i) { return i.value; });
      if (!ufs.length) { mostraErro(form, 'Marque pelo menos um estado.'); return; }
      var fundador = form.elements.fundador.checked;
      bloqueia(form, true);
      post('/api/lead', {
        email: email, consent: true, origem: origem(), ufs: ufs, areas: $all('input[name="area"]:checked', form).map(function (i) { return i.value; }),
        termos: form.elements.termos.value, canal: form.elements.canal.value, fundador: fundador
      }).then(function (r) {
        if (r.ok) { beacon('detalhe', fundador ? 'fundador' : ''); passoFim(slot, fundador ? 'Salvo. Marquei seu interesse no plano de fundador; não cobrei nada.' : 'Salvo, obrigado.'); }
        else if (ehDemo(r)) { passoFim(slot, 'Demonstração: nada foi gravado.', true); }
        else { bloqueia(form, false); mostraErro(form, 'Não consegui salvar agora. Tente de novo em instantes.'); }
      }).catch(function () { bloqueia(form, false); mostraErro(form, 'Sem conexão. Tente de novo em instantes.'); });
    });
  }

  $all('.lead-form').forEach(function (form) {
    var slot = form.parentNode.querySelector('.after');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      mostraErro(form, '');
      var email = form.elements.email.value.trim().toLowerCase();
      if (!EMAIL_RE.test(email) || email.length > 254) { mostraErro(form, 'Confira o e-mail: parece incompleto.'); form.elements.email.focus(); return; }
      if (!form.elements.consent.checked) { mostraErro(form, 'Marque a caixa de concordância para entrar na lista.'); return; }
      bloqueia(form, true);
      post('/api/lead', { email: email, consent: true, origem: origem(), website: form.elements.website.value })
        .then(function (r) {
          if (r.ok || ehDemo(r)) {
            beacon('lead', form.getAttribute('data-where'));
            form.hidden = true;
            passoDetalhes(slot, email, !r.ok);
          } else {
            bloqueia(form, false);
            mostraErro(form, r.error === 'email' ? 'Confira o e-mail: parece incompleto.'
              : r.error === 'consent' ? 'Marque a caixa de concordância para entrar na lista.'
              : 'Não consegui registrar agora. Tente de novo em instantes.');
          }
        })
        .catch(function () { bloqueia(form, false); mostraErro(form, 'Sem conexão. Tente de novo em instantes.'); });
    });
  });

  // chamadas para a lista: contam o clique
  $all('[data-cta]').forEach(function (a) {
    a.addEventListener('click', function () {
      if (a.getAttribute('data-cta') === 'fundador') quisFundador = true;
      beacon('cta', a.getAttribute('data-cta'));
    });
  });
})();
