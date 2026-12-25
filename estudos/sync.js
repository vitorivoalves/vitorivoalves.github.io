/* Login obrigatório (e-mail/senha ou Google) e sincronização do progresso com Firebase (Auth + Firestore).
   O usuário (username) é a chave única da conta: usernames/{usuario} aponta para o uid.
   Local primeiro: o progresso é gravado no navegador e mesclado com a nuvem. */
(function () {
  'use strict';
  var cfg = window.FIREBASE_CONFIG;
  var S = window.Sync = { enabled: !!cfg, user: null, status: '', merge: mergeTrack };
  var VERSION = '10.14.1', BASE = 'https://www.gstatic.com/firebasejs/' + VERSION + '/';
  var fb = null, timer = null, lastSent = {}, busy = false;

  /* ---------- mesclagem (pura, testável) ---------- */
  function mergeTrack(a, b) {
    a = a || {}; b = b || {};
    var o = { done: {}, att: {}, sims: [], chap: {}, labs: {} }, k;
    [a.done || {}, b.done || {}].forEach(function (m) { for (k in m) if (!o.done[k] || m[k] < o.done[k]) o.done[k] = m[k]; });
    var ka = Object.keys(a.att || {}).concat(Object.keys(b.att || {}));
    ka.forEach(function (q) {
      var x = (a.att || {})[q], y = (b.att || {})[q];
      o.att[q] = !x ? y : (!y ? x : ((y.t || 0) > (x.t || 0) ? y : x));
    });
    var seen = {};
    (a.sims || []).concat(b.sims || []).forEach(function (s) { if (!seen[s.ts]) { seen[s.ts] = 1; o.sims.push(s); } });
    o.sims.sort(function (p, q) { return p.ts - q.ts; });
    var cm = Object.keys(a.chap || {}).concat(Object.keys(b.chap || {}));
    cm.forEach(function (m) {
      var x = (a.chap || {})[m], y = (b.chap || {})[m];
      if (!x || !y) { o.chap[m] = x || y; return; }
      var n = (y.ts || 0) > (x.ts || 0) ? y : x;
      o.chap[m] = { best: Math.max(x.best || 0, y.best || 0), tries: Math.max(x.tries || 0, y.tries || 0), last: n.last, ts: n.ts };
    });
    var lk = Object.keys(a.labs || {}).concat(Object.keys(b.labs || {}));
    lk.forEach(function (l) {
      var x = (a.labs || {})[l], y = (b.labs || {})[l];
      if (!x || !y) { o.labs[l] = x || y; return; }
      o.labs[l] = (x.done && !y.done) ? x : (y.done && !x.done ? y : ((x.done || 0) <= (y.done || 0) ? x : y));
    });
    return o;
  }

  /* ---------- Firebase ---------- */
  function lib() {
    if (fb) return fb;
    fb = Promise.all([import(BASE + 'firebase-app.js'), import(BASE + 'firebase-auth.js'), import(BASE + 'firebase-firestore.js')]).then(function (m) {
      var app = m[0].initializeApp(cfg);
      return { A: m[1], F: m[2], auth: m[1].getAuth(app), db: m[2].getFirestore(app) };
    });
    fb.catch(function () { fb = null; });
    return fb;
  }
  var MSG = {
    'auth/invalid-email': 'E-mail inválido.', 'auth/missing-password': 'Digite a senha.', 'auth/weak-password': 'Senha fraca. Use pelo menos 10 caracteres.',
    'auth/email-already-in-use': 'Não foi possível criar a conta com estes dados. Se já tem conta, use Entrar.', 'auth/invalid-credential': 'Usuário ou senha incorretos.', 'auth/wrong-password': 'Usuário ou senha incorretos.',
    'auth/user-not-found': 'Usuário ou senha incorretos.', 'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.', 'auth/network-request-failed': 'Sem conexão com o serviço.',
    'auth/operation-not-allowed': 'Este método de login não está ativado no projeto Firebase.', 'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase.',
    'auth/popup-closed-by-user': 'Login com Google cancelado.', 'auth/cancelled-popup-request': 'Login com Google cancelado.', 'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere pop-ups e tente de novo.',
    'auth/account-exists-with-different-credential': 'Já existe uma conta com este e-mail usando senha. Entre com e-mail e senha.', 'auth/user-disabled': 'Conta desativada.'
  };
  function errText(e) { return MSG[e && e.code] || (e && e.message === 'username-taken' ? 'Este usuário já existe. Escolha outro.' : 'Não foi possível concluir. ' + (e && e.code ? '(' + e.code + ')' : '')); }
  var UNAME = /^[a-z0-9_]{3,20}$/;
  var PWMIN = 10;

  function localMem() { return window.EstudosStore.get(); }
  function setStatus(t) { S.status = t; var el = document.getElementById('acct-st'); if (el) el.textContent = t; }

  function pull() {
    return lib().then(function (L) {
      var uid = L.auth.currentUser.uid;
      return L.F.getDocs(L.F.collection(L.db, 'users', uid, 'tracks')).then(function (snap) {
        var mem = localMem(), changed = false;
        snap.forEach(function (d) {
          var remote; try { remote = JSON.parse(d.data().p); } catch (e) { return; }
          lastSent[d.id] = d.data().p;
          var merged = mergeTrack(mem.tracks[d.id], remote);
          if (JSON.stringify(merged) !== JSON.stringify(mem.tracks[d.id])) { mem.tracks[d.id] = merged; changed = true; }
        });
        if (changed) window.EstudosStore.replace(mem);
        return push(true);
      });
    });
  }
  function push(force) {
    if (!S.user || busy) return Promise.resolve();
    busy = true;
    return lib().then(function (L) {
      var uid = L.auth.currentUser.uid, mem = localMem(), jobs = [];
      Object.keys(mem.tracks).forEach(function (id) {
        var p = JSON.stringify(mem.tracks[id]);
        if (p === lastSent[id]) return;
        jobs.push(L.F.setDoc(L.F.doc(L.db, 'users', uid, 'tracks', id), { p: p, u: Date.now() }).then(function () { lastSent[id] = p; }));
      });
      return Promise.all(jobs).then(function () { setStatus('Sincronizado às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })); });
    }).catch(function () { setStatus('Falha ao sincronizar. Tentarei de novo na próxima alteração.'); }).then(function () { busy = false; });
  }
  S.dirty = function () { if (!S.user) return; clearTimeout(timer); timer = setTimeout(function () { push(); }, 2500); };

  /* ---------- contas: usuário único ---------- */
  function getProfile(L, uid) {
    return L.F.getDoc(L.F.doc(L.db, 'users', uid, 'profile', 'main')).then(function (d) { return d.exists() ? d.data() : null; });
  }
  /* reserva o usuário (create-only nas regras) e grava o perfil */
  function claim(L, user, name) {
    var ref = L.F.doc(L.db, 'usernames', name);
    return L.F.getDoc(ref).then(function (d) {
      if (d.exists()) throw new Error('username-taken');
      return L.F.setDoc(ref, { uid: user.uid, e: user.email });
    }).catch(function (e) {
      if (e && e.code === 'permission-denied') throw new Error('username-taken');
      throw e;
    }).then(function () {
      return L.F.setDoc(L.F.doc(L.db, 'users', user.uid, 'profile', 'main'), { username: name, c: Date.now() });
    });
  }
  function emailFor(L, login) {
    if (login.indexOf('@') > 0) return Promise.resolve(login);
    var n = login.toLowerCase();
    if (!UNAME.test(n)) return Promise.resolve(null);
    return L.F.getDoc(L.F.doc(L.db, 'usernames', n)).then(function (d) { return d.exists() ? d.data().e : null; }).catch(function () { return null; });
  }
  function isPasswordUser(u) { return (u.providerData || []).some(function (p) { return p.providerId === 'password'; }); }

  /* ---------- tela de acesso (obrigatória) ---------- */
  function lock() { document.documentElement.classList.add('locked'); }
  function unlock() { document.documentElement.classList.remove('locked'); var g = document.getElementById('gate'); if (g) g.remove(); }
  function el(tag, attrs, text) { var n = document.createElement(tag); for (var k in (attrs || {})) n.setAttribute(k, attrs[k]); if (text) n.textContent = text; return n; }
  function field(id, label, type, ac, extra) {
    var w = el('div', { 'class': 'field' }), l = el('label', { 'for': id }, label), i = el('input', { id: id, type: type, autocomplete: ac, required: 'required', autocapitalize: 'none', spellcheck: 'false' });
    for (var k in (extra || {})) i.setAttribute(k, extra[k]);
    w.appendChild(l); w.appendChild(i); return w;
  }
  function pwField(id, label, ac) {
    var w = field(id, label, 'password', ac, { minlength: String(PWMIN) });
    var t = el('button', { type: 'button', 'class': 'ghost sm pwt', 'aria-label': 'Mostrar senha', 'aria-pressed': 'false' }, 'Mostrar');
    t.addEventListener('click', function () { var i = w.querySelector('input'), sh = i.type === 'password'; i.type = sh ? 'text' : 'password'; t.textContent = sh ? 'Ocultar' : 'Mostrar'; t.setAttribute('aria-pressed', sh ? 'true' : 'false'); });
    w.appendChild(t); return w;
  }
  var GLOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.100 0 24s.9 7.600 2.600 10.800l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.300 0 11.600-2.100 15.500-5.700l-7.500-5.800c-2.100 1.400-4.800 2.300-8 2.300-6.300 0-11.600-4-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>';

  function gate(view, note) {
    lock();
    var g = document.getElementById('gate'); if (g) g.remove();
    g = el('div', { id: 'gate', 'class': 'gate' });
    var c = el('div', { 'class': 'gate-in card', role: 'main' });
    c.appendChild(el('h1', { 'class': 'gate-t' }, 'Estudos'));
    var msg = el('p', { 'class': 'sm', role: 'alert', 'aria-live': 'polite', id: 'g-m' }); msg.style.minHeight = '1.3em';
    function say(t, ok) { var m = document.getElementById('g-m') || msg; m.style.color = ok ? 'var(--ok)' : 'var(--bad)'; m.textContent = t || ''; }
    function busyBtns(b) { Array.prototype.forEach.call(c.querySelectorAll('button'), function (x) { x.disabled = b; }); }
    function act(fn) {
      say('Aguarde...', true); (document.getElementById('g-m') || msg).style.color = 'var(--muted)'; busyBtns(true);
      return lib().then(fn).then(function () { busyBtns(false); }, function (e) { busyBtns(false); say(e && (e.code || e.message === 'username-taken') ? errText(e) : 'Não foi possível carregar o serviço de login. Verifique a conexão.'); });
    }
    function google(L) { return L.A.signInWithPopup(L.auth, new L.A.GoogleAuthProvider()); }
    function gbtn(label) { var b = el('button', { type: 'button', 'class': 'gbtn' }); b.innerHTML = GLOGO; b.appendChild(document.createTextNode(' ' + label)); b.addEventListener('click', function () { act(google); }); return b; }
    function sep() { return el('p', { 'class': 'sep sm muted' }, 'ou'); }

    if (view === 'login' || view === 'new') {
      var tabs = el('div', { 'class': 'tabs', role: 'tablist' });
      [['login', 'Entrar'], ['new', 'Criar conta']].forEach(function (t) {
        var b = el('button', { type: 'button', role: 'tab', 'aria-selected': view === t[0] ? 'true' : 'false', 'class': view === t[0] ? 'on' : '' }, t[1]);
        b.addEventListener('click', function () { gate(t[0]); }); tabs.appendChild(b);
      });
      c.appendChild(tabs);
      var f = el('form', { novalidate: 'novalidate' });
      if (view === 'login') {
        f.appendChild(field('g-u', 'Usuário ou e-mail', 'text', 'username'));
        f.appendChild(pwField('g-p', 'Senha', 'current-password'));
        f.appendChild(msg);
        f.appendChild(el('button', { type: 'submit', 'class': 'pri full' }, 'Entrar'));
        var rs = el('button', { type: 'button', 'class': 'ghost sm' }, 'Esqueci a senha'); rs.style.marginTop = '.6rem';
        rs.addEventListener('click', function () {
          var v = f.querySelector('#g-u').value.trim(); if (!v) { say('Digite seu usuário ou e-mail.'); return; }
          act(function (L) { return emailFor(L, v).then(function (e) { return e ? L.A.sendPasswordResetEmail(L.auth, e).catch(function () {}) : null; }); }).then(function () { say('Se a conta existir, enviamos um link para redefinir a senha.', true); });
        });
        f.appendChild(rs);
        f.addEventListener('submit', function (ev) {
          ev.preventDefault(); var v = f.querySelector('#g-u').value.trim(), p = f.querySelector('#g-p').value;
          if (!v || !p) { say('Preencha usuário e senha.'); return; }
          act(function (L) { return emailFor(L, v).then(function (e) { if (!e) { var x = new Error('x'); x.code = 'auth/invalid-credential'; throw x; } return L.A.signInWithEmailAndPassword(L.auth, e, p); }); });
        });
      } else {
        f.appendChild(field('g-n', 'Usuário (3 a 20: letras minúsculas, números e _)', 'text', 'username', { maxlength: '20' }));
        f.appendChild(field('g-e', 'E-mail', 'email', 'email'));
        f.appendChild(pwField('g-p', 'Senha (mínimo ' + PWMIN + ' caracteres)', 'new-password'));
        f.appendChild(msg);
        f.appendChild(el('button', { type: 'submit', 'class': 'pri full' }, 'Criar conta'));
        f.addEventListener('submit', function (ev) {
          ev.preventDefault(); var n = f.querySelector('#g-n').value.trim().toLowerCase(), e = f.querySelector('#g-e').value.trim(), p = f.querySelector('#g-p').value;
          if (!UNAME.test(n)) { say('Usuário inválido. Use 3 a 20 caracteres: a-z, 0-9 e _.'); return; }
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { say('E-mail inválido.'); return; }
          if (p.length < PWMIN) { say('Use uma senha com pelo menos ' + PWMIN + ' caracteres.'); return; }
          act(function (L) {
            return L.F.getDoc(L.F.doc(L.db, 'usernames', n)).then(function (d) { if (d.exists()) throw new Error('username-taken'); })
              .then(function () { return L.A.createUserWithEmailAndPassword(L.auth, e, p); })
              .then(function (cr) {
                return claim(L, cr.user, n).then(function () { return L.A.sendEmailVerification(cr.user).catch(function () {}); }, function (er) { return cr.user.delete().catch(function () {}).then(function () { throw er; }); });
              });
          });
        });
      }
      c.appendChild(f);
      if (view === 'login' || view === 'new') { c.appendChild(sep()); c.appendChild(gbtn(view === 'new' ? 'Cadastrar com Google' : 'Entrar com Google')); }
    } else if (view === 'verify') {
      c.appendChild(el('h2', { 'class': 'gate-h' }, 'Confirme seu e-mail'));
      var p1 = el('p', { 'class': 'sm' }); p1.textContent = 'Enviamos um link de confirmação para ' + (note || '') + '. Abra o link e depois clique em Já confirmei.'; c.appendChild(p1);
      c.appendChild(msg);
      var ok = el('button', { type: 'button', 'class': 'pri full' }, 'Já confirmei');
      ok.addEventListener('click', function () { act(function (L) { return L.auth.currentUser.reload().then(function () { return L.auth.currentUser.getIdToken(true); }).then(function () { if (L.auth.currentUser.emailVerified) return handle(L.auth.currentUser); say('E-mail ainda não confirmado.'); }); }); });
      var rv = el('button', { type: 'button' }, 'Reenviar e-mail'); rv.style.marginTop = '.6rem';
      rv.addEventListener('click', function () { act(function (L) { return L.A.sendEmailVerification(L.auth.currentUser).then(function () { say('E-mail reenviado.', true); }); }); });
      var so = el('button', { type: 'button', 'class': 'ghost sm' }, 'Sair'); so.style.marginTop = '.6rem'; so.addEventListener('click', function () { signOut(); });
      c.appendChild(ok); c.appendChild(rv); c.appendChild(so);
    } else if (view === 'username') {
      c.appendChild(el('h2', { 'class': 'gate-h' }, 'Escolha seu usuário'));
      c.appendChild(el('p', { 'class': 'sm muted' }, 'O usuário identifica sua conta e não pode ser alterado depois.'));
      var f2 = el('form', { novalidate: 'novalidate' });
      f2.appendChild(field('g-n', 'Usuário (3 a 20: a-z, 0-9 e _)', 'text', 'username', { maxlength: '20' }));
      f2.appendChild(msg);
      f2.appendChild(el('button', { type: 'submit', 'class': 'pri full' }, 'Continuar'));
      f2.addEventListener('submit', function (ev) {
        ev.preventDefault(); var n = f2.querySelector('#g-n').value.trim().toLowerCase();
        if (!UNAME.test(n)) { say('Usuário inválido. Use 3 a 20 caracteres: a-z, 0-9 e _.'); return; }
        act(function (L) { return claim(L, L.auth.currentUser, n).then(function () { return handle(L.auth.currentUser); }); });
      });
      c.appendChild(f2);
      var so2 = el('button', { type: 'button', 'class': 'ghost sm' }, 'Sair'); so2.style.marginTop = '.6rem'; so2.addEventListener('click', function () { signOut(); }); c.appendChild(so2);
    } else if (view === 'error') {
      c.appendChild(el('p', {}, 'Não foi possível carregar o serviço de login. Verifique a conexão e tente de novo.'));
      var rt = el('button', { type: 'button', 'class': 'pri full' }, 'Tentar de novo'); rt.addEventListener('click', function () { location.reload(); }); c.appendChild(rt);
    }
    g.appendChild(c); document.body.appendChild(g);
    var first = c.querySelector('input'); if (first) first.focus();
  }

  function signOut() {
    return push().catch(function () {}).then(function () { return lib(); }).then(function (L) { return L.A.signOut(L.auth); }).then(function () { wipeLocal(); location.reload(); });
  }
  /* não deixa progresso de outra conta em um navegador compartilhado */
  function wipeLocal() { try { localStorage.removeItem('estudos:v1'); localStorage.removeItem('estudos:uid'); } catch (e) { /* sem armazenamento */ } }
  function bindUser(uid) {
    var prev = null; try { prev = localStorage.getItem('estudos:uid'); } catch (e) { /* sem armazenamento */ }
    if (prev !== uid) { window.EstudosStore.replace({ tracks: {} }); }
    try { localStorage.setItem('estudos:uid', uid); } catch (e) { /* sem armazenamento */ }
  }

  /* decide o que mostrar para o usuário autenticado */
  function handle(u) {
    return lib().then(function (L) {
      if (isPasswordUser(u) && !u.emailVerified) { S.user = null; gate('verify', u.email); return; }
      return getProfile(L, u.uid).then(function (p) {
        if (!p) { S.user = null; gate('username'); return; }
        S.user = u; S.username = p.username; unlock(); widget(); bindUser(u.uid);
        setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); });
      });
    });
  }

  /* ---------- conta (barra superior) ---------- */
  function widget() {
    var host = document.getElementById('acct'); if (!host) return;
    host.innerHTML = '';
    var b = el('button', { type: 'button', 'class': 'ghost', id: 'acct-btn' }, S.user ? 'Conta: ' + (S.username || '') : 'Entrar'); b.addEventListener('click', openDlg); host.appendChild(b);
  }
  function openDlg() {
    var old = document.getElementById('acct-dlg'); if (old) old.remove();
    if (!S.user) return;
    var d = el('div', { id: 'acct-dlg', 'class': 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'acct-t' });
    function close() { d.remove(); }
    d.innerHTML = '<div class="dlg-in card"><h3 id="acct-t">Sua conta</h3><p class="sm">Usuário: <b id="a-un"></b><br>E-mail: <span id="a-em"></span></p><p class="sm muted" id="acct-st"></p><div class="row"><button type="button" id="a-sync" class="pri">Sincronizar agora</button><button type="button" id="a-out">Sair</button><button type="button" id="a-x" class="ghost">Fechar</button></div></div>';
    d.querySelector('#a-un').textContent = S.username; d.querySelector('#a-em').textContent = S.user.email || ''; d.querySelector('#acct-st').textContent = S.status || '';
    d.querySelector('#a-sync').addEventListener('click', function () { setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); }); });
    d.querySelector('#a-out').addEventListener('click', function () { setStatus('Saindo...'); signOut(); });
    d.querySelector('#a-x').addEventListener('click', close);
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    document.body.appendChild(d);
    d.querySelector('button').focus();
  }

  if (S.enabled) {
    lock();
    lib().then(function (L) {
      L.A.onAuthStateChanged(L.auth, function (u) {
        if (!u) { S.user = null; lastSent = {}; setStatus(''); widget(); gate('login'); return; }
        handle(u).catch(function () { gate('error'); });
      });
    }).catch(function () { gate('error'); });
  } else { unlock(); }
})();
