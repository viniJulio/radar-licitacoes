// Peças comuns às páginas de assinatura, entrada e conta (a página inicial tem as suas próprias, em app.js).
(function () {
  'use strict';
  var C = window.RADAR_CONFIG || {};

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls, text, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // Textos que vêm do config.js: <span data-cfg="priceFounder"> e blocos que somem quando o valor está vazio.
  function aplicarConfig(root) {
    Object.keys(C).forEach(function (k) {
      $all('[data-cfg="' + k + '"]', root).forEach(function (e) { e.textContent = C[k]; });
      $all('[data-cfg-wrap="' + k + '"]', root).forEach(function (e) { e.hidden = !C[k]; });
    });
  }

  // Demonstração fixa: a meta radar-demo só existe na cópia de demonstração (scripts/empacotar-demo.mjs).
  // Nada sai do navegador e as páginas viram "telas" de uma página só.
  var DEMO_FIXO = !!document.querySelector('meta[name="radar-demo"]');

  function post(url, payload) {
    if (DEMO_FIXO) return Promise.resolve({ ok: false, status: 404, error: 'demo' });
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}), credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'json' }; }).then(function (j) { j.status = r.status; return j; }); });
  }
  function get(url) {
    if (DEMO_FIXO) return Promise.resolve({ ok: false, status: 404, error: 'demo' });
    return fetch(url, { credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'json' }; }).then(function (j) { j.status = r.status; return j; }); });
  }
  // Hospedagem só de arquivos (GitHub Pages, por exemplo) responde 404 ou 405 a /api/*: versão de demonstração.
  function ehDemo(r) { return !r.ok && (r.status === 404 || r.status === 405); }

  // Ir para outra página. Na demonstração de página única, vira troca de tela pela âncora (#entrar, #conta...).
  function irPara(pagina) {
    if (DEMO_FIXO) { location.hash = '#' + pagina; return; }
    location.href = pagina + '.html';
  }

  // Memória da sessão de demonstração (só quando não há servidor).
  var memoria = {};
  function demoGuardar(k, v) { memoria[k] = v; try { sessionStorage.setItem('radar-demo-' + k, JSON.stringify(v)); } catch (e) { /* sem storage */ } }
  function demoLer(k) {
    if (k in memoria) return memoria[k];
    try { var v = sessionStorage.getItem('radar-demo-' + k); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function demoApagar(k) { delete memoria[k]; try { sessionStorage.removeItem('radar-demo-' + k); } catch (e) { /* sem storage */ } }


  // ---- páginas que começam sozinhas quando abrem, ou quando a demonstração de página única as mostra ----
  var paginas = {};
  var MODO_ROTEADOR = !!document.querySelector('meta[name="radar-router"]');
  function registrar(nome, iniciar) {
    paginas[nome] = iniciar;
    var m = $('[data-pagina="' + nome + '"]');
    if (m && !MODO_ROTEADOR) iniciar();
  }
  function mostrou(nome) { if (paginas[nome]) paginas[nome](); }

  // ---- datas e linhas de compra (iguais às da prévia da página inicial) ----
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

  // Uma compra do resumo completo: prazo, objeto, órgão, valor, marca ME/EPP, itens e link do edital.
  function linhaDeCompra(b, now, parent) {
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
    el('span', 'val', b.valor != null ? brl(b.valor) : 'valor não informado', tags);
    if (b.itens > 0 && b.exclusivos === b.itens) el('span', 'badge', 'Exclusiva ME/EPP', tags);
    else if (b.exclusivos > 0) el('span', 'badge', b.exclusivos + ' de ' + b.itens + ' itens exclusivos ME/EPP', tags);
    if (b.amostra && b.amostra.length) el('p', 'items', 'Itens: ' + b.amostra.join(' | '), body);
    if (/^https:\/\/pncp\.gov\.br\/app\/editais\//.test(b.link || '')) {
      var a = el('a', 'edital', 'Abrir edital no PNCP ↗', body);
      a.href = b.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
    }
    return row;
  }
  // Compras de uma área, as abertas pelo prazo e as encerradas no fim.
  function ordenarPorPrazo(lista, now) {
    return lista.slice().sort(function (a, b) {
      var fa = parseBRT(a.encerramento), fb = parseBRT(b.encerramento);
      var oa = fa && fa <= now, ob = fb && fb <= now;
      if (oa !== ob) return oa ? 1 : -1;
      return (fa ? fa.getTime() : Infinity) - (fb ? fb.getTime() : Infinity);
    });
  }

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  // WhatsApp do Brasil: DDD + número (10 ou 11 dígitos), com ou sem o 55 na frente.
  function whatsappValido(s) {
    var d = soDigitos(s);
    if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
    return /^[1-9][0-9]9?[0-9]{8}$/.test(d) && (d.length === 10 || d.length === 11);
  }

  function brData(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  }

  window.RadarComum = { $: $, $all: $all, el: el, C: C, aplicarConfig: aplicarConfig, DEMO_FIXO: DEMO_FIXO, post: post, get: get, ehDemo: ehDemo,
    irPara: irPara, demoGuardar: demoGuardar, demoLer: demoLer, demoApagar: demoApagar, EMAIL_RE: EMAIL_RE, whatsappValido: whatsappValido, soDigitos: soDigitos, brData: brData,
    registrar: registrar, mostrou: mostrou, parseBRT: parseBRT, prazo: prazo, brl: brl, linhaDeCompra: linhaDeCompra, ordenarPorPrazo: ordenarPorPrazo };
  aplicarConfig(document);
})();
