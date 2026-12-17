// Página de assinatura: valida os dados de contato, registra o pedido e leva ao pagamento.
(function () {
  'use strict';
  var R = window.RadarComum;
  if (!R || !R.$('[data-pagina="assinar"]')) return;
  var $ = R.$, el = R.el;
  var ligado = false;

  var MSG = {
    nome: 'Informe o seu nome completo.',
    email: 'Confira o e-mail: parece incompleto.',
    whatsapp: 'Informe o WhatsApp com DDD, por exemplo (41) 99999-9999.',
    empresa: 'Informe o nome da empresa ou o seu nome profissional.',
    aceite: 'Marque a caixa para concordar com as condições do plano.'
  };
  var CAMPO = { nome: '#a-nome', email: '#a-email', whatsapp: '#a-whatsapp', empresa: '#a-empresa', aceite: '#a-aceite' };

  function origem() {
    var q = new URLSearchParams(location.search);
    return (q.get('o') || q.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60);
  }

  function iniciar() {
    if (ligado) return;
    ligado = true;
    var form = $('#form-assinar'), apos = $('#apos'), painel = $('#painel-form'), err = $('.err', form);

    $('[data-abrir-condicoes]').addEventListener('click', function () { $('#condicoes').open = true; });

    function erro(campo) {
      err.textContent = MSG[campo];
      var c = $(CAMPO[campo]);
      $all(form).forEach(function (i) { i.removeAttribute('aria-invalid'); });
      c.setAttribute('aria-invalid', 'true');
      c.focus();
    }
    function $all(root) { return R.$all('input', root); }

    function mostrarApos(r, dados) {
      form.hidden = true;
      apos.hidden = false;
      apos.textContent = '';
      var box = el('div', null, null, apos);
      if (R.ehDemo(r)) {
        el('p', 'ok-box', 'Versão de demonstração: nenhum pedido foi gravado e nenhum pagamento foi feito. Em produção, aqui você seria levado ao pagamento.', box);
        var ir = el('a', 'btn primary', 'Ver a tela de entrada', box); ir.href = R.DEMO_FIXO ? '#entrar' : 'entrar.html';
        return;
      }
      el('h2', null, 'Pedido registrado', box);
      if (r.pagamentoUrl && /^https:\/\//.test(r.pagamentoUrl)) {
        el('p', null, 'Próximo passo: o pagamento. Ele é feito no processador de pagamentos, em outra página.', box);
        var a = el('a', 'btn primary block', 'Ir para o pagamento', box); a.href = r.pagamentoUrl; a.rel = 'noopener';
        el('p', 'hint', 'Depois que o pagamento for confirmado, a senha chega no e-mail ' + dados.email + ' e você entra na área do assinante.', box);
      } else {
        el('p', null, 'O pagamento ainda não está liberado nesta página. Seu pedido ficou registrado e eu vou falar com você pelo WhatsApp ou pelo e-mail que você informou para combinar o pagamento.', box);
        el('p', 'hint', 'Depois que o pagamento for confirmado, a senha chega no e-mail ' + dados.email + ' e você entra na área do assinante.', box);
      }
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      err.textContent = '';
      var d = {
        nome: form.elements.nome.value.replace(/\s+/g, ' ').trim(),
        email: form.elements.email.value.trim().toLowerCase(),
        whatsapp: form.elements.whatsapp.value.trim(),
        empresa: form.elements.empresa.value.replace(/\s+/g, ' ').trim()
      };
      if (d.nome.length < 3) return erro('nome');
      if (!R.EMAIL_RE.test(d.email) || d.email.length > 254) return erro('email');
      if (!R.whatsappValido(d.whatsapp)) return erro('whatsapp');
      if (d.empresa.length < 2) return erro('empresa');
      if (!form.elements.aceite.checked) return erro('aceite');

      var botao = $('button[type=submit]', form); botao.disabled = true;
      R.post('/api/pedido', { nome: d.nome, email: d.email, whatsapp: d.whatsapp, empresa: d.empresa, aceite: true, origem: origem(), website: form.elements.website.value })
        .then(function (r) {
          if (r.ok || R.ehDemo(r)) { mostrarApos(r, d); painel.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
          botao.disabled = false;
          if (MSG[r.error]) erro(r.error); else err.textContent = 'Não consegui registrar agora. Tente de novo em instantes.';
        })
        .catch(function () { botao.disabled = false; err.textContent = 'Sem conexão. Tente de novo em instantes.'; });
    });
  }

  R.registrar('assinar', iniciar);
})();
