// Página de entrada: login com e-mail e senha, e pedido de senha nova por e-mail.
(function () {
  'use strict';
  var R = window.RadarComum;
  if (!R || !R.$('[data-pagina="entrar"]')) return;
  var $ = R.$;
  var ligado = false;

  function iniciar() {
    if (ligado) return;
    ligado = true;
    var fe = $('#form-entrar'), fx = $('#form-esqueci'), alternar = $('#alternar-esqueci'), lede = $('#entrar-lede');
    var errE = $('.err', fe), errX = $('.err', fx), okX = $('#esqueci-ok');

    alternar.addEventListener('click', function (ev) {
      ev.preventDefault();
      var abrir = fx.hidden;
      fx.hidden = !abrir; fe.hidden = abrir;
      alternar.textContent = abrir ? 'Voltar para o login' : 'Esqueci a senha';
      $('h1', alternar.closest('.panel')).textContent = abrir ? 'Receber uma senha nova' : 'Entrar';
      lede.hidden = abrir;
      if (abrir) { fx.elements.email.value = fe.elements.email.value; fx.elements.email.focus(); } else fe.elements.email.focus();
    });

    fe.addEventListener('submit', function (ev) {
      ev.preventDefault();
      errE.textContent = '';
      var email = fe.elements.email.value.trim().toLowerCase(), senha = fe.elements.senha.value;
      if (!R.EMAIL_RE.test(email)) { errE.textContent = 'Confira o e-mail: parece incompleto.'; fe.elements.email.focus(); return; }
      if (!senha) { errE.textContent = 'Digite a senha.'; fe.elements.senha.focus(); return; }
      var botao = $('button[type=submit]', fe); botao.disabled = true;
      R.post('/api/conta/login', { email: email, senha: senha })
        .then(function (r) {
          if (r.ok) { R.irPara('conta'); return; }
          if (R.ehDemo(r)) { R.demoGuardar('sessao', { email: email }); R.irPara('conta'); return; } // demonstração: qualquer senha entra
          botao.disabled = false;
          fe.elements.senha.value = '';
          if (r.error === 'bloqueado') errE.textContent = 'Muitas tentativas erradas. Tente de novo em ' + (r.minutos || 15) + ' minutos, ou peça uma senha nova.';
          else if (r.error === 'credenciais') errE.textContent = 'E-mail ou senha incorretos.';
          else errE.textContent = 'Não consegui entrar agora. Tente de novo em instantes.';
        })
        .catch(function () { botao.disabled = false; errE.textContent = 'Sem conexão. Tente de novo em instantes.'; });
    });

    fx.addEventListener('submit', function (ev) {
      ev.preventDefault();
      errX.textContent = ''; okX.hidden = true;
      var email = fx.elements.email.value.trim().toLowerCase();
      if (!R.EMAIL_RE.test(email)) { errX.textContent = 'Confira o e-mail: parece incompleto.'; fx.elements.email.focus(); return; }
      var botao = $('button[type=submit]', fx); botao.disabled = true;
      R.post('/api/conta/esqueci', { email: email })
        .then(function (r) {
          botao.disabled = false;
          if (r.ok || R.ehDemo(r)) {
            okX.hidden = false;
            okX.textContent = 'Se existir uma assinatura com esse e-mail, a senha nova já está a caminho.' + (R.ehDemo(r) ? ' (Demonstração: nada foi enviado.)' : '');
          } else errX.textContent = 'Não consegui enviar agora. Tente de novo em instantes.';
        })
        .catch(function () { botao.disabled = false; errX.textContent = 'Sem conexão. Tente de novo em instantes.'; });
    });
  }

  R.registrar('entrar', iniciar);
})();
