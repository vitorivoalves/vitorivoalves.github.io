/* Página de tratamento das ações de e-mail do Firebase Authentication (redefinir senha, confirmar e-mail,
   desfazer troca de e-mail). O Firebase abre esta página com ?mode=...&oobCode=...&apiKey=...&lang=...
   Tudo é escrito com textContent; o continueUrl só é seguido se for do mesmo site, na mesma pasta desta página. */
(function () {
  'use strict';
  var cfg = window.FIREBASE_CONFIG, box = document.getElementById('box');
  var BASE = 'https://www.gstatic.com/firebasejs/10.14.1/', PWMIN = 10;
  var q = new URLSearchParams(location.search), mode = q.get('mode'), code = q.get('oobCode');
  var MSG = {
    'auth/expired-action-code': 'Este link expirou. Peça um novo na tela de entrada.',
    'auth/invalid-action-code': 'Este link já foi usado ou é inválido. Peça um novo na tela de entrada.',
    'auth/user-disabled': 'Esta conta está desativada.', 'auth/user-not-found': 'Não encontramos a conta deste link.',
    'auth/weak-password': 'Senha fraca. Use pelo menos ' + PWMIN + ' caracteres.', 'auth/network-request-failed': 'Sem conexão com o serviço.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.'
  };
  function m(e) { return MSG[e && e.code] || 'Não foi possível concluir. Tente de novo ou peça um novo link.'; }
  function el(t, a, x) { var n = document.createElement(t), k; for (k in (a || {})) n.setAttribute(k, a[k]); if (x != null) n.textContent = x; return n; }
  function show() { box.textContent = ''; for (var i = 0; i < arguments.length; i++) box.appendChild(arguments[i]); }
  function safeNext() {
    var c = q.get('continueUrl');
    try { var u = new URL(c, location.href); if (u.origin === location.origin && u.pathname.indexOf(location.pathname.replace(/[^\/]*$/, '')) === 0) return u.href; } catch (e) { }
    return './';
  }
  function done(title, text, ok) {
    var go = el('a', { 'class': 'btn pri full', href: safeNext() }, ok ? 'Continuar' : 'Voltar ao Cursário');
    go.style.textAlign = 'center';
    show(el('h1', { 'class': 'gate-t' }, title), el('p', { role: ok ? 'status' : 'alert' }, text), go);
    go.focus();
  }
  function fail(e) { done('Não foi possível concluir', m(e), false); }
  if (!cfg || !mode || !code) { done('Link incompleto', 'Abra o link diretamente do e-mail recebido. Se precisar, peça um novo na tela de entrada.', false); return; }

  Promise.all([import(BASE + 'firebase-app.js'), import(BASE + 'firebase-auth.js')]).then(function (x) {
    var A = x[1], auth = A.getAuth(x[0].initializeApp(cfg));
    if (mode === 'resetPassword') return reset(A, auth);
    if (mode === 'verifyEmail') return A.applyActionCode(auth, code).then(function () { done('E-mail confirmado', 'Sua conta está confirmada. Agora é só entrar.', true); }, fail);
    if (mode === 'recoverEmail') return recover(A, auth);
    done('Ação não reconhecida', 'Este tipo de link não é tratado aqui.', false);
  }).catch(function () { done('Sem conexão', 'Não foi possível carregar o serviço. Verifique sua internet e abra o link de novo.', false); });

  function reset(A, auth) {
    return A.verifyPasswordResetCode(auth, code).then(function (email) {
      var f = el('form', { novalidate: '' }), fl = el('div', { 'class': 'field' }), lb = el('label', { 'for': 'np' }, 'Nova senha (mínimo ' + PWMIN + ' caracteres)');
      var inp = el('input', { id: 'np', type: 'password', autocomplete: 'new-password', minlength: String(PWMIN), required: '' });
      var msg = el('p', { role: 'alert', 'class': 'muted' }), btn = el('button', { type: 'submit', 'class': 'pri full' }, 'Salvar nova senha');
      fl.appendChild(lb); fl.appendChild(inp);
      f.appendChild(fl); f.appendChild(msg); f.appendChild(btn);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (inp.value.length < PWMIN) { msg.textContent = 'Use uma senha com pelo menos ' + PWMIN + ' caracteres.'; inp.focus(); return; }
        btn.disabled = true;
        A.confirmPasswordReset(auth, code, inp.value).then(function () { done('Senha alterada', 'Pronto. Entre com a nova senha.', true); }, function (e) { btn.disabled = false; msg.textContent = m(e); });
      });
      show(el('h1', { 'class': 'gate-t' }, 'Criar nova senha'), el('p', null, 'Conta: ' + email), f);
      inp.focus();
    }, fail);
  }
  function recover(A, auth) {
    return A.checkActionCode(auth, code).then(function (info) {
      var old = info && info.data && info.data.email;
      return A.applyActionCode(auth, code).then(function () {
        var b = el('button', { type: 'button', 'class': 'pri full' }, 'Redefinir a senha por segurança'), msg = el('p', { role: 'status', 'class': 'muted' });
        b.addEventListener('click', function () {
          b.disabled = true;
          A.sendPasswordResetEmail(auth, old).then(function () { msg.textContent = 'Enviamos um link para ' + old + '.'; }, function (e) { b.disabled = false; msg.textContent = m(e); });
        });
        show(el('h1', { 'class': 'gate-t' }, 'E-mail restaurado'), el('p', null, 'O e-mail da conta voltou a ser ' + (old || 'o anterior') + '. Se você não pediu a troca, redefina a senha agora.'), b, msg);
      });
    }).catch(fail);
  }
})();
