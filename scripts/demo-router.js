// Só existe na cópia de demonstração de página única (scripts/empacotar-demo.mjs): as quatro páginas do site viram "telas"
// trocadas pela âncora da URL (#assinar, #entrar, #conta; sem âncora é a página inicial). Âncoras de seção (#como, #planos...)
// abrem a tela a que pertencem e rolam até elas.
(function () {
  'use strict';
  var TELAS = ['inicio', 'assinar', 'entrar', 'conta'];
  var atual = null;

  function mostrar(nome, ancora) {
    TELAS.forEach(function (t) { var m = document.querySelector('[data-pagina="' + t + '"]'); if (m) m.hidden = t !== nome; });
    if (atual !== nome) {
      atual = nome;
      window.scrollTo(0, 0);
      if (window.RadarComum) window.RadarComum.mostrou(nome);
    }
    if (ancora) { var e = document.getElementById(ancora); if (e) e.scrollIntoView(); }
  }

  function rotear() {
    var h = '';
    try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
    if (TELAS.indexOf(h) >= 0) return mostrar(h);
    if (!h) return mostrar('inicio');
    var alvo = document.getElementById(h);
    if (alvo) { var dono = alvo.closest('[data-pagina]'); return mostrar(dono ? dono.getAttribute('data-pagina') : 'inicio', h); }
    return mostrar(atual || 'inicio');
  }

  window.addEventListener('hashchange', rotear);
  rotear();
})();
