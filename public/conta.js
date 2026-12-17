// Área do assinante: situação do plano, resumo completo, preferências, troca de senha e sair.
(function () {
  'use strict';
  var R = window.RadarComum;
  if (!R || !R.$('[data-pagina="conta"]')) return;
  var $ = R.$, $all = R.$all, el = R.el;
  var ligado = false;
  var estado = { conta: null, catalogo: [], resumo: null, demo: false };

  function primeiroNome(n) { return String(n || '').split(' ')[0] || ''; }
  function livre(txt) { return String(txt || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean); }

  // ---------- desenho ----------
  function desenharConta() {
    var c = estado.conta;
    $('#c-ola').textContent = 'Olá' + (primeiroNome(c.nome) ? ', ' + primeiroNome(c.nome) : '');
    var stat = $('#c-stat-plano');
    stat.className = 'stat ' + (c.ativo ? 'ok' : 'bad');
    $('b', stat).textContent = c.ativo ? 'Completo, ativo' : 'Vencido';
    $('#c-ate').textContent = R.brData(c.planoAte);
    $('#c-empresa').textContent = c.empresa;
    $('#c-alerta-senha').hidden = c.senhaTrocada;
    $('#c-alerta-plano').hidden = c.ativo;
    $('#resumo-bloco').hidden = !c.ativo;

    var ufs = $('#c-ufs'); ufs.textContent = '';
    ['PR', 'SC'].forEach(function (u) {
      var lab = el('label', 'check', null, ufs);
      var i = el('input', null, null, lab); i.type = 'checkbox'; i.name = 'uf'; i.value = u; i.checked = c.ufs.indexOf(u) >= 0;
      lab.appendChild(document.createTextNode(' ')); el('span', null, u === 'PR' ? 'Paraná' : 'Santa Catarina', lab);
    });
    var areas = $('#c-areas'); areas.textContent = '';
    estado.catalogo.forEach(function (a) {
      var lab = el('label', 'check', null, areas);
      var i = el('input', null, null, lab); i.type = 'checkbox'; i.name = 'area'; i.value = a.chave; i.checked = c.areas.indexOf(a.chave) >= 0;
      lab.appendChild(document.createTextNode(' ')); el('span', null, a.curto || a.nome, lab);
    });
    $('#c-termos').value = c.termos || '';
  }

  var POR_AREA = 5; // com "todas as áreas", cada área mostra as primeiras; o botão abre a área inteira
  var areaSel = null; // null = ainda não escolheu: com muitas áreas, abre a maior; com poucas, mostra todas

  function desenharResumo() {
    var r = estado.resumo, info = $('#c-resumo-info'), box = $('#c-resumo'), chips = $('#c-chips');
    box.textContent = ''; chips.textContent = '';
    if (!r || r.vazio) { info.textContent = 'Ainda não há resumo publicado. Assim que o primeiro sair, ele aparece aqui.'; return; }
    info.textContent = 'Gerado em ' + R.brData(r.geradoEm) + (r.periodo ? ', ' + r.periodo : '') + '. ' + r.compras.length + ' compras dentro das suas preferências, de ' + r.totalNoResumo + ' no resumo.';
    if (!r.compras.length) { el('p', 'empty', 'Nenhuma compra do resumo bate com as suas preferências. Amplie as áreas ou os termos.', box); return; }
    if (areaSel === null) areaSel = r.areas.length > 3 ? r.areas[0].chave : '';
    if (areaSel && !r.areas.some(function (a) { return a.chave === areaSel; })) areaSel = r.areas.length > 3 ? r.areas[0].chave : '';

    function chip(chave, texto) {
      var c = el('button', 'chip', texto, chips);
      c.type = 'button'; c.setAttribute('aria-pressed', chave === areaSel ? 'true' : 'false');
      c.addEventListener('click', function () { areaSel = chave; desenharResumo(); });
    }
    chip('', 'Todas as áreas (' + r.compras.length + ')');
    r.areas.forEach(function (a) { chip(a.chave, (a.curto || a.nome) + ' (' + a.total + ')'); });

    var now = new Date();
    r.areas.forEach(function (a) {
      if (areaSel && a.chave !== areaSel) return;
      var rows = R.ordenarPorPrazo(r.compras.filter(function (b) { return b.area === a.chave; }), now);
      if (!rows.length) return;
      var g = el('section', 'gbox', null, box);
      var h = el('h3', 'ghead', a.curto || a.nome, g);
      el('span', null, ' · ' + rows.length, h);
      var ol = el('ol', 'list', null, g);
      var mostrar = areaSel ? rows : rows.slice(0, POR_AREA);
      mostrar.forEach(function (b) { R.linhaDeCompra(b, now, ol); });
      if (rows.length > mostrar.length) {
        var mais = el('p', 'more', null, g);
        var bt = el('button', 'btn', 'Ver as outras ' + (rows.length - mostrar.length) + ' de ' + (a.curto || a.nome), mais);
        bt.type = 'button';
        bt.addEventListener('click', function () { areaSel = a.chave; desenharResumo(); chips.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      }
    });
  }

  // ---------- dados ----------
  function filtrarDemo(compras, c) {
    var termos = livre(c.termos).map(function (t) { return t.toLowerCase(); });
    var semEscolha = !c.areas.length && !termos.length;
    return compras.filter(function (b) {
      if (c.ufs.indexOf(b.uf) < 0) return false;
      if (semEscolha || c.areas.indexOf(b.area) >= 0) return true;
      var txt = b.objeto.toLowerCase();
      return termos.some(function (t) { return txt.indexOf(t) >= 0; });
    });
  }
  function contaDemo() {
    var prefs = R.demoLer('prefs') || {};
    var fim = new Date(Date.now() + 31 * 86400000).toISOString();
    return {
      email: (R.demoLer('sessao') || {}).email, nome: 'Assinante de demonstração', empresa: 'Sua empresa (demonstração)', whatsapp: '',
      planoAte: fim, ativo: true, senhaTrocada: !!R.demoLer('senhaTrocada'),
      areas: prefs.areas || [], ufs: prefs.ufs || ['PR', 'SC'], termos: prefs.termos || ''
    };
  }
  var demoDados = null;
  function carregarDemo() {
    if (!R.demoLer('sessao')) { R.irPara('entrar'); return; }
    estado.demo = true;
    var pronto = demoDados ? Promise.resolve(demoDados) : fetch('demo-resumo.json').then(function (r) { return r.json(); }).then(function (j) { demoDados = j; return j; });
    pronto.then(function (j) {
      estado.conta = contaDemo();
      estado.catalogo = j.areas;
      desenharConta();
      var compras = filtrarDemo(j.compras, estado.conta);
      var cont = {};
      compras.forEach(function (b) { cont[b.area] = (cont[b.area] || 0) + 1; });
      estado.resumo = { geradoEm: j.geradoEm, periodo: j.periodo, totalNoResumo: j.compras.length, compras: compras,
        areas: j.areas.filter(function (a) { return cont[a.chave]; }).map(function (a) { return { chave: a.chave, nome: a.nome, curto: a.curto, total: cont[a.chave] }; }) };
      desenharResumo();
    }).catch(function () { $('#c-resumo-info').textContent = 'Não consegui carregar a demonstração.'; });
  }

  function carregarResumo() {
    $('#c-resumo-info').textContent = 'Carregando...';
    R.get('/api/conta/resumo').then(function (r) {
      if (r.status === 402) { estado.conta.ativo = false; desenharConta(); return; }
      if (r.status === 401) { R.irPara('entrar'); return; }
      if (!r.ok) { $('#c-resumo-info').textContent = 'Não consegui carregar o resumo agora. Tente de novo em instantes.'; return; }
      estado.resumo = r;
      desenharResumo();
    }).catch(function () { $('#c-resumo-info').textContent = 'Sem conexão. Tente de novo em instantes.'; });
  }

  function carregar() {
    R.get('/api/conta/me').then(function (r) {
      if (r.ok) { estado.demo = false; estado.conta = r.conta; estado.catalogo = r.catalogo || []; desenharConta(); if (r.conta.ativo) carregarResumo(); return; }
      if (r.status === 401) { R.irPara('entrar'); return; }
      if (R.ehDemo(r)) { carregarDemo(); return; }
      $('#c-resumo-info').textContent = 'Não consegui carregar a sua conta agora. Tente de novo em instantes.';
    }).catch(function () { $('#c-resumo-info').textContent = 'Sem conexão. Tente de novo em instantes.'; });
  }

  // ---------- ações ----------
  function sair(ev) {
    if (ev) ev.preventDefault();
    if (estado.demo || R.DEMO_FIXO) { R.demoApagar('sessao'); R.irPara('entrar'); return; }
    R.post('/api/conta/sair', {}).then(function () { R.irPara('entrar'); }).catch(function () { R.irPara('entrar'); });
  }

  function salvarPreferencias(ev) {
    ev.preventDefault();
    var form = ev.target, err = $('.err', form), ok = $('#c-prefs-ok');
    err.textContent = ''; ok.hidden = true;
    var ufs = $all('input[name="uf"]:checked', form).map(function (i) { return i.value; });
    var areas = $all('input[name="area"]:checked', form).map(function (i) { return i.value; });
    var termos = form.elements.termos.value;
    if (!ufs.length) { err.textContent = 'Marque pelo menos um estado.'; return; }
    var botao = $('button[type=submit]', form); botao.disabled = true;
    var depois = function () { botao.disabled = false; ok.hidden = false; };
    if (estado.demo) {
      R.demoGuardar('prefs', { areas: areas, ufs: ufs, termos: termos });
      botao.disabled = false; carregarDemo(); ok.hidden = false; return;
    }
    R.post('/api/conta/preferencias', { areas: areas, ufs: ufs, termos: termos }).then(function (r) {
      botao.disabled = false;
      if (r.ok) { estado.conta.areas = areas; estado.conta.ufs = ufs; estado.conta.termos = termos; depois(); carregarResumo(); }
      else if (r.status === 401) R.irPara('entrar');
      else err.textContent = r.error === 'ufs' ? 'Marque pelo menos um estado.' : 'Não consegui salvar agora. Tente de novo em instantes.';
    }).catch(function () { botao.disabled = false; err.textContent = 'Sem conexão. Tente de novo em instantes.'; });
  }

  function senhaBoa(s) { return s.length >= 10 && s.length <= 72 && /[A-Za-z]/.test(s) && /\d/.test(s); }
  function trocarSenha(ev) {
    ev.preventDefault();
    var form = ev.target, err = $('.err', form), ok = $('#c-senha-ok');
    err.textContent = ''; ok.hidden = true;
    var atual = form.elements.atual.value, nova = form.elements.nova.value, conf = form.elements.conf.value;
    if (!atual) { err.textContent = 'Digite a senha atual.'; form.elements.atual.focus(); return; }
    if (!senhaBoa(nova)) { err.textContent = 'A senha nova precisa ter de 10 a 72 caracteres, com letra e número.'; form.elements.nova.focus(); return; }
    if (nova !== conf) { err.textContent = 'As duas senhas novas não são iguais.'; form.elements.conf.focus(); return; }
    if (nova === atual) { err.textContent = 'A senha nova precisa ser diferente da atual.'; form.elements.nova.focus(); return; }
    var botao = $('button[type=submit]', form); botao.disabled = true;
    var feito = function () { botao.disabled = false; form.reset(); ok.hidden = false; estado.conta.senhaTrocada = true; $('#c-alerta-senha').hidden = true; };
    if (estado.demo) { R.demoGuardar('senhaTrocada', true); feito(); return; }
    R.post('/api/conta/senha', { atual: atual, nova: nova }).then(function (r) {
      if (r.ok) { feito(); return; }
      botao.disabled = false;
      if (r.status === 401) R.irPara('entrar');
      else if (r.error === 'senha_atual') err.textContent = 'A senha atual não confere.';
      else if (r.error === 'senha_fraca') err.textContent = 'A senha nova precisa ter de 10 a 72 caracteres, com letra e número.';
      else if (r.error === 'senha_igual') err.textContent = 'A senha nova precisa ser diferente da atual.';
      else err.textContent = 'Não consegui trocar agora. Tente de novo em instantes.';
    }).catch(function () { botao.disabled = false; err.textContent = 'Sem conexão. Tente de novo em instantes.'; });
  }

  function iniciar() {
    if (!ligado) {
      ligado = true;
      $('#c-sair').addEventListener('click', sair);
      var nav = $('#nav-sair'); if (nav) nav.addEventListener('click', sair);
      $('#form-prefs').addEventListener('submit', salvarPreferencias);
      $('#form-senha').addEventListener('submit', trocarSenha);
    }
    carregar();
  }

  R.registrar('conta', iniciar);
})();
