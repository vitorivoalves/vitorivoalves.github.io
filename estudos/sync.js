/* Login obrigatório (e-mail/senha ou Google) e sincronização do progresso com Firebase (Auth + Firestore).
   A conta é identificada pelo e-mail (único no Firebase Authentication); os dados ficam em users/{uid}.
   Local primeiro: o progresso é gravado no navegador e mesclado com a nuvem. */
(function () {
  'use strict';
  var cfg = window.FIREBASE_CONFIG;
  var S = window.Sync = { enabled: !!cfg, user: null, status: '', merge: mergeTrack, lib: function () { return lib(); } };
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
    /* recursos extras: cada chave é mesclada pelo carimbo de data mais recente (ou união) */
    function newer(x, y) { return (y && (y.ts || y.t || 0) > ((x && (x.ts || x.t)) || 0)) ? y : (x || y); }
    function mapMerge(ka, kb, pick) { var r = {}, kk; for (kk in (ka || {})) r[kk] = ka[kk]; for (kk in (kb || {})) r[kk] = (kk in r) ? pick(r[kk], kb[kk]) : kb[kk]; return r; }
    if (a.last || b.last) o.last = newer(a.last, b.last);
    if (a.plan || b.plan) o.plan = newer(a.plan, b.plan);
    if (a.notes || b.notes) o.notes = mapMerge(a.notes, b.notes, newer);
    if (a.fav || b.fav) o.fav = mapMerge(a.fav, b.fav, newer);
    if (a.rev || b.rev) o.rev = mapMerge(a.rev, b.rev, newer);
    if (a.days || b.days) o.days = mapMerge(a.days, b.days, function (x, y) { return { q: Math.max(x.q || 0, y.q || 0), u: Math.max(x.u || 0, y.u || 0) }; });
    if (a.badges || b.badges) o.badges = mapMerge(a.badges, b.badges, function (x, y) { return Math.min(x, y); });
    if (a.goal || b.goal) o.goal = newer(a.goal, b.goal);
    if (a.enr || b.enr) o.enr = mapMerge(a.enr, b.enr, newer);
    if (a.lastTrack || b.lastTrack) o.lastTrack = newer(a.lastTrack, b.lastTrack);
    return o;
  }

  /* ---------- Firebase ---------- */
  function lib() {
    if (fb) return fb;
    fb = Promise.all([import(BASE + 'firebase-app.js'), import(BASE + 'firebase-auth.js'), import(BASE + 'firebase-firestore.js')]).then(function (m) {
      var app = m[0].initializeApp(cfg);
      return { M: m[0], app: app, A: m[1], F: m[2], auth: m[1].getAuth(app), db: m[2].getFirestore(app) };
    });
    fb.catch(function () { fb = null; });
    return fb;
  }
  var MSG = {
    'auth/requires-recent-login': 'Por segurança, entre novamente e tente de novo.',
    'auth/invalid-email': 'E-mail inválido.', 'auth/missing-password': 'Digite a senha.', 'auth/weak-password': 'Senha fraca. Use pelo menos 10 caracteres.',
    'auth/email-already-in-use': 'Não foi possível criar a conta com estes dados. Se já tem conta, use Entrar.', 'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.', 'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.', 'auth/network-request-failed': 'Sem conexão com o serviço.',
    'auth/operation-not-allowed': 'Este método de login não está ativado no projeto Firebase.', 'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase.',
    'auth/popup-closed-by-user': 'Login com Google cancelado.', 'auth/cancelled-popup-request': 'Login com Google cancelado.', 'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere pop-ups e tente de novo.',
    'auth/account-exists-with-different-credential': 'Já existe uma conta com este e-mail usando senha. Entre com e-mail e senha.', 'auth/user-disabled': 'Conta desativada.'
  };
  function errText(e) { return MSG[e && e.code] || 'Não foi possível concluir. ' + (e && e.code ? '(' + e.code + ')' : ''); }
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
      return Promise.all(jobs).then(function () { setStatus('Sincronizado às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })); if (window.Admin) window.Admin.pushSummary(); });
    }).catch(function () { setStatus('Falha ao sincronizar. Tentarei de novo na próxima alteração.'); }).then(function () { busy = false; });
  }
  S.dirty = function () { if (!S.user) return; clearTimeout(timer); timer = setTimeout(function () { push(); }, 2500); };

  /* ---------- contas: usuário único ---------- */
  function getProfile(L, uid) {
    return L.F.getDoc(L.F.doc(L.db, 'users', uid, 'profile', 'main')).then(function (d) { return d.exists() ? d.data() : null; });
  }
  /* cria o perfil na primeira entrada (nome padrão: nome do Google ou parte local do e-mail) */
  function ensureProfile(L, user) {
    var dn = String(user.displayName || '').trim().replace(/\s+/g, ' ').slice(0, 40) || String(user.email || '').split('@')[0].slice(0, 40) || 'estudante';
    var p = { c: Date.now(), n: dn, p: '', la: Date.now(), e: String(user.email || '').toLowerCase().slice(0, 120) };
    return L.F.setDoc(L.F.doc(L.db, 'users', user.uid, 'profile', 'main'), p).then(function () { S.firstLogin = true; if (window.Admin) { window.Admin.start(L, user); window.Admin.count('g', 'users'); } return p; });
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
    var outer = el('div', { 'class': 'gate-in', role: 'main' });
    var logo = el('div', { 'class': 'gate-logo', 'aria-hidden': 'true' }); logo.innerHTML = '<svg viewBox="0 0 64 64" focusable="false"><rect class="v-bg" width="64" height="64" rx="14"/><path class="v-mark" d="M16 20l16 28 16-28"/></svg>'; outer.appendChild(logo);
    outer.appendChild(el('h1', { 'class': 'gate-t' }, view === 'new' ? 'Criar sua conta' : (view === 'login' ? 'Entrar no Cursário' : 'Cursário')));
    var c = el('div', { 'class': 'gate-box' }); outer.appendChild(c);
    var msg = el('p', { 'class': 'sm', role: 'alert', 'aria-live': 'polite', id: 'g-m' }); msg.style.minHeight = '1.3em';
    function say(t, ok) { var m = document.getElementById('g-m') || msg; m.style.color = ok ? 'var(--ok)' : 'var(--bad)'; m.textContent = t || ''; }
    function busyBtns(b) { Array.prototype.forEach.call(outer.querySelectorAll('button'), function (x) { x.disabled = b; }); }
    function act(fn) {
      say('Aguarde...', true); (document.getElementById('g-m') || msg).style.color = 'var(--muted)'; busyBtns(true);
      return lib().then(fn).then(function () { busyBtns(false); }, function (e) { busyBtns(false); say(e && e.code ? errText(e) : 'Não foi possível carregar o serviço de login. Verifique a conexão.'); });
    }
    function google(L) { return L.A.signInWithPopup(L.auth, new L.A.GoogleAuthProvider()); }
    function gbtn(label) { var b = el('button', { type: 'button', 'class': 'gbtn' }); b.innerHTML = GLOGO; b.appendChild(document.createTextNode(' ' + label)); b.addEventListener('click', function () { act(google); }); return b; }
    function sep() { return el('p', { 'class': 'sep sm muted' }, 'ou'); }

    if (view === 'login' || view === 'new') {
      var f = el('form', { novalidate: 'novalidate' });
      if (view === 'login') {
        f.appendChild(field('g-u', 'E-mail', 'email', 'username'));
        var pf = pwField('g-p', 'Senha', 'current-password');
        var rs = el('button', { type: 'button', 'class': 'linkbtn sm' }, 'Esqueceu a senha?');
        pf.insertBefore(rs, pf.firstChild.nextSibling); pf.firstChild.classList.add('lbl'); rs.classList.add('forgot');
        f.appendChild(pf);
        f.appendChild(msg);
        f.appendChild(el('button', { type: 'submit', 'class': 'pri full' }, 'Entrar'));
        rs.addEventListener('click', function () {
          var v = f.querySelector('#g-u').value.trim(); if (!v) { say('Digite seu e-mail.'); return; }
          act(function (L) { return L.A.sendPasswordResetEmail(L.auth, v).catch(function () {}); }).then(function () { say('Se a conta existir, enviamos um link para redefinir a senha. Se não chegar, veja a pasta de spam.', true); });
        });
        f.addEventListener('submit', function (ev) {
          ev.preventDefault(); var v = f.querySelector('#g-u').value.trim(), p = f.querySelector('#g-p').value;
          if (!v || !p) { say('Preencha e-mail e senha.'); return; }
          act(function (L) { return L.A.signInWithEmailAndPassword(L.auth, v, p); });
        });
      } else {
        f.appendChild(field('g-e', 'E-mail', 'email', 'email'));
        f.appendChild(pwField('g-p', 'Senha (mínimo ' + PWMIN + ' caracteres)', 'new-password'));
        f.appendChild(msg);
        f.appendChild(el('button', { type: 'submit', 'class': 'pri full' }, 'Criar conta'));
        f.addEventListener('submit', function (ev) {
          ev.preventDefault(); var e = f.querySelector('#g-e').value.trim(), p = f.querySelector('#g-p').value;
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { say('E-mail inválido.'); return; }
          if (p.length < PWMIN) { say('Use uma senha com pelo menos ' + PWMIN + ' caracteres.'); return; }
          act(function (L) { return L.A.createUserWithEmailAndPassword(L.auth, e, p).then(function (cr) { return L.A.sendEmailVerification(cr.user).catch(function () {}); }); });
        });
      }
      c.appendChild(f);
      c.appendChild(sep()); c.appendChild(gbtn(view === 'new' ? 'Cadastrar com Google' : 'Continuar com Google'));
      var alt = el('div', { 'class': 'gate-alt' }), lk = el('button', { type: 'button', 'class': 'linkbtn' }, view === 'new' ? 'Entrar' : 'Criar uma conta');
      lk.addEventListener('click', function () { gate(view === 'new' ? 'login' : 'new'); });
      alt.appendChild(document.createTextNode(view === 'new' ? 'Já tem uma conta? ' : 'Novo por aqui? ')); alt.appendChild(lk); outer.appendChild(alt);
    } else if (view === 'blocked') {
      c.appendChild(el('h2', { 'class': 'gate-h' }, 'Conta bloqueada'));
      c.appendChild(el('p', { 'class': 'sm' }, 'O acesso desta conta ao Cursário foi bloqueado pelo administrador. Se acha que foi um engano, responda ao e-mail de contato indicado na política de privacidade.'));
      var bo = el('button', { type: 'button', 'class': 'pri full' }, 'Sair'); bo.addEventListener('click', function () { signOut(); }); c.appendChild(bo);
    } else if (view === 'verify') {
      c.appendChild(el('h2', { 'class': 'gate-h' }, 'Confirme seu e-mail'));
      var p1 = el('p', { 'class': 'sm' }); p1.textContent = 'Enviamos um link de confirmação para ' + (note || '') + '. Abra o link e depois clique em Já confirmei.'; c.appendChild(p1);
      var p2 = el('p', { 'class': 'sm muted' }); p2.textContent = 'Não chegou? Veja também a pasta de spam ou lixo eletrônico. O remetente é noreply@estudos-vitor-be91c.firebaseapp.com. Se estiver lá, marque como Não é spam.'; c.appendChild(p2);
      c.appendChild(msg);
      var ok = el('button', { type: 'button', 'class': 'pri full' }, 'Já confirmei');
      ok.addEventListener('click', function () { act(function (L) { return L.auth.currentUser.reload().then(function () { return L.auth.currentUser.getIdToken(true); }).then(function () { if (L.auth.currentUser.emailVerified) return handle(L.auth.currentUser); say('E-mail ainda não confirmado.'); }); }); });
      var rv = el('button', { type: 'button' }, 'Reenviar e-mail'); rv.style.marginTop = '.6rem';
      rv.addEventListener('click', function () { act(function (L) { return L.A.sendEmailVerification(L.auth.currentUser).then(function () { say('E-mail reenviado.', true); }); }); });
      var so = el('button', { type: 'button', 'class': 'ghost sm' }, 'Sair'); so.style.marginTop = '.6rem'; so.addEventListener('click', function () { signOut(); });
      c.appendChild(ok); c.appendChild(rv); c.appendChild(so);
    } else if (view === 'error') {
      c.appendChild(el('p', {}, 'Não foi possível carregar o serviço de login. Verifique a conexão e tente de novo.'));
      var rt = el('button', { type: 'button', 'class': 'pri full' }, 'Tentar de novo'); rt.addEventListener('click', function () { location.reload(); }); c.appendChild(rt);
    }
    var fo = el('p', { 'class': 'sm muted gate-foot' }); var pa = el('a', { href: 'privacidade.html', target: '_blank', rel: 'noopener' }, 'Política de privacidade'); fo.appendChild(pa);
    outer.appendChild(fo); g.appendChild(outer); document.body.appendChild(g);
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
      return L.F.getDoc(L.F.doc(L.db, 'blocked', u.uid)).then(function (b) { return b.exists(); }, function () { return false; }).then(function (isBlocked) {
        if (isBlocked) { S.user = null; gate('blocked'); return null; }
        return getProfile(L, u.uid).then(function (p) { return p || ensureProfile(L, u); });
      }).then(function (p) {
        if (!p) return null;
        var em = String(u.email || '').toLowerCase().slice(0, 120);
        if (em && p.e !== em) { p.e = em; L.F.updateDoc(L.F.doc(L.db, 'users', u.uid, 'profile', 'main'), { e: em }).catch(function () {}); }
        if (S.firstLogin || !nameOk(p.n)) return onboard(L, u, p).then(function (np) { S.firstLogin = false; return np; });
        return p;
      }).then(function (p) {
        if (!p) return;
        S.user = u; S.profile = p; unlock(); widget(); S.refresh(); bindUser(u.uid);
        if (window.Admin) window.Admin.start(L, u);
        if (!p.la || Date.now() - p.la > 864e5) { p.la = Date.now(); L.F.updateDoc(L.F.doc(L.db, 'users', u.uid, 'profile', 'main'), { la: p.la }).catch(function () {}); }
        setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); });
      });
    });
  }

  /* ---------- perfil e conta ---------- */
  function dispName() { var p = S.profile || {}; return (p.n || String((S.user && S.user.email) || '').split('@')[0] || '').trim(); }
  S.greeting = function () { return S.user ? dispName().split(' ')[0] : ''; };
  S.refresh = function () { var h = location.hash; if (h === '' || h === '#' || h === '#/' || h === '#/conta') window.dispatchEvent(new HashChangeEvent('hashchange')); };
  /* ---------- nome e foto ---------- */
  function splitName(n) { var a = String(n || '').trim().replace(/\s+/g, ' ').split(' '); return { f: a[0] || '', l: a.slice(1).join(' ') }; }
  function nameOk(n) { var s = splitName(n); return s.f.length >= 2 && s.l.length >= 2 && String(n).trim().length <= 40; }
  function joinName(f, l) { return (String(f).trim() + ' ' + String(l).trim()).replace(/\s+/g, ' '); }
  var PRESETS = [
    ['book', 'Livro', '#1e40af', 'M5 4h13a1 1 0 0 1 1 1v14H6a2 2 0 0 0-2 2V5a1 1 0 0 1 1-1zM8 8h7M8 12h7'],
    ['rocket', 'Foguete', '#9f1239', 'M12 3c3 2 5 5 5 9l-2 3H9l-2-3c0-4 2-7 5-9zM9 15l-2 4M15 15l2 4M12 9v.01'],
    ['star', 'Estrela', '#92400e', 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.100-.9z'],
    ['chip', 'Processador', '#374151', 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4'],
    ['globe', 'Globo', '#0e7490', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'],
    ['bolt', 'Raio', '#6b21a8', 'M13 2L5 14h6l-1 8 8-12h-6z'],
    ['leaf', 'Folha', '#047857', 'M5 19c0-9 5-14 15-14 0 10-5 15-14 15M5 19l8-8'],
    ['cloud', 'Nuvem', '#1d4ed8', 'M7 18a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 8.500 4.500 4.500 0 0 1 17 18z'],
    ['shield', 'Escudo', '#166534', 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4'],
    ['code', 'Código', '#111111', 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14'],
    ['wifi', 'Rede', '#b45309', 'M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.500 16.500a5 5 0 0 1 7 0M12 20v.01'],
    ['mountain', 'Montanha', '#525252', 'M2 20l7-12 4 7 3-4 6 9z']
  ];
  function preset(id) { for (var i = 0; i < PRESETS.length; i++) if ('i:' + PRESETS[i][0] === id) return PRESETS[i]; return null; }
  function presetSvg(pr) { return '<svg viewBox="0 0 24 24" width="100%" height="100%" focusable="false" aria-hidden="true"><rect width="24" height="24" fill="' + pr[2] + '"/><g transform="translate(4.800 4.800) scale(.6)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + pr[3] + '"/></g></svg>'; }
  function validPhoto(p) { return typeof p === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(p) && p.length < 40000; }
  function avatarOf(val, name, size) {
    var box = el('span', { 'class': 'avatar', 'aria-hidden': 'true' }), pr = preset(val);
    box.style.width = box.style.height = size + 'px'; box.style.fontSize = Math.round(size * 0.45) + 'px';
    if (validPhoto(val)) { var i = el('img', { alt: '', src: val }); box.appendChild(i); }
    else if (pr) { box.innerHTML = presetSvg(pr); }
    else { box.textContent = (String(name || '').charAt(0) || '?').toUpperCase(); }
    return box;
  }
  function avatar(size) { var p = S.profile || {}; return avatarOf(p.p, dispName(), size); }
  /* seletor de foto: enviar imagem, escolher um ícone pronto ou ficar com a inicial */
  function picker(init, getName, say) {
    var st = { v: init || '' }, box = el('div', { 'class': 'picker' }), pv = el('div', { 'class': 'pk-pv' });
    var grid = el('div', { 'class': 'pk-grid', role: 'group', 'aria-label': 'Ícones prontos' });
    var file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: 'hidden' });
    function draw() {
      pv.innerHTML = ''; pv.appendChild(avatarOf(st.v, getName(), 72));
      Array.prototype.forEach.call(grid.children, function (b) { b.setAttribute('aria-pressed', st.v === 'i:' + b.getAttribute('data-k') ? 'true' : 'false'); });
      rm.disabled = !st.v;
    }
    PRESETS.forEach(function (pr) {
      var b = el('button', { type: 'button', 'class': 'pk-b', 'data-k': pr[0], 'aria-label': 'Ícone: ' + pr[1], 'aria-pressed': 'false' });
      b.innerHTML = presetSvg(pr); b.addEventListener('click', function () { st.v = 'i:' + pr[0]; draw(); }); grid.appendChild(b);
    });
    var row = el('div', { 'class': 'row pk-row' });
    var up = el('button', { type: 'button' }, 'Enviar foto'); up.addEventListener('click', function () { file.click(); });
    var rm = el('button', { type: 'button', 'class': 'ghost' }, 'Remover');
    rm.addEventListener('click', function () { st.v = ''; draw(); });
    file.addEventListener('change', function () {
      var fl = file.files[0]; if (!fl) return; say('Processando imagem...', true);
      resizePhoto(fl).then(function (img) { st.v = img; say('', true); draw(); }, function (e) { say(e && e.message ? e.message : 'Não foi possível usar a imagem.'); });
      file.value = '';
    });
    row.appendChild(up); row.appendChild(rm); row.appendChild(file);
    var top = el('div', { 'class': 'pk-top' }); top.appendChild(pv); top.appendChild(row);
    box.appendChild(top); box.appendChild(grid); draw();
    return { node: box, get: function () { return st.v; }, redraw: draw };
  }

  /* ---------- primeiro acesso: completar o perfil ---------- */
  function onboard(L, u, p) {
    return new Promise(function (resolve) {
      lock();
      var g = document.getElementById('gate'); if (g) g.remove();
      g = el('div', { id: 'gate', 'class': 'gate' });
      var outer = el('div', { 'class': 'gate-in', role: 'main' });
      var logo = el('div', { 'class': 'gate-logo', 'aria-hidden': 'true' }); logo.innerHTML = '<svg viewBox="0 0 64 64" focusable="false"><rect class="v-bg" width="64" height="64" rx="14"/><path class="v-mark" d="M16 20l16 28 16-28"/></svg>'; outer.appendChild(logo);
      outer.appendChild(el('h1', { 'class': 'gate-t' }, 'Complete seu perfil'));
      var c = el('div', { 'class': 'gate-box' }); outer.appendChild(c);
      c.appendChild(el('p', { 'class': 'sm muted', style: 'margin-top:0' }, 'Nome e sobrenome são obrigatórios. A foto é opcional e pode ser trocada depois em Minha conta.'));
      var msg = el('p', { 'class': 'sm', role: 'alert', 'aria-live': 'polite', id: 'g-m' }); msg.style.minHeight = '1.3em';
      function say(t, ok) { msg.style.color = ok ? 'var(--ok)' : 'var(--bad)'; msg.textContent = t || ''; }
      var local = String(u.email || '').split('@')[0].slice(0, 40), seed = String(u.displayName || (p.n && p.n !== local ? p.n : '')).trim(), sn = splitName(seed);
      var f = el('form', { novalidate: 'novalidate' }), two = el('div', { 'class': 'two' });
      var fn = field('o-f', 'Nome', 'text', 'given-name', { maxlength: '30', autocapitalize: 'words' }), ln = field('o-l', 'Sobrenome', 'text', 'family-name', { maxlength: '30', autocapitalize: 'words' });
      fn.querySelector('input').value = sn.f; ln.querySelector('input').value = sn.l;
      two.appendChild(fn); two.appendChild(ln); f.appendChild(two);
      f.appendChild(el('p', { 'class': 'lbl2' }, 'Foto de perfil (opcional)'));
      var pk = picker(validPhoto(p.p) || preset(p.p) ? p.p : '', function () { return fn.querySelector('input').value; }, say);
      fn.querySelector('input').addEventListener('input', pk.redraw);
      f.addEventListener('input', function () { if (msg.textContent && msg.style.color !== 'var(--ok)') say(''); });
      f.appendChild(pk.node); f.appendChild(msg);
      var go = el('button', { type: 'submit', 'class': 'pri full' }, 'Continuar'); f.appendChild(go);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var n = joinName(fn.querySelector('input').value, ln.querySelector('input').value);
        if (!nameOk(n)) { say(n.length > 40 ? 'Nome e sobrenome somam mais de 40 caracteres. Use só o último sobrenome.' : 'Informe nome e sobrenome (mínimo de 2 letras cada).'); return; }
        go.disabled = true; say('Salvando...', true);
        var patch = { n: n, p: pk.get() };
        L.F.updateDoc(L.F.doc(L.db, 'users', u.uid, 'profile', 'main'), patch).then(function () { p.n = n; p.p = patch.p; resolve(p); }, function () { go.disabled = false; say('Não foi possível salvar. Verifique a conexão e tente de novo.'); });
      });
      c.appendChild(f);
      var out = el('p', { 'class': 'gate-foot' }); var ob = el('button', { type: 'button', 'class': 'linkbtn sm' }, 'Sair'); ob.addEventListener('click', function () { signOut(); }); out.appendChild(ob); outer.appendChild(out);
      g.appendChild(outer); document.body.appendChild(g); fn.querySelector('input').focus();
    });
  }
  function widget() {
    var host = document.getElementById('acct'); if (!host) return;
    host.innerHTML = '';
    if (!S.user) return;
    var b = el('button', { type: 'button', 'class': 'ghost acct-btn', id: 'acct-btn', 'aria-label': 'Minha conta' });
    b.appendChild(avatar(24)); b.appendChild(el('span', {}, 'Olá, ' + S.greeting()));
    b.addEventListener('click', function () { location.hash = '#/conta'; }); host.appendChild(b);
  }
  /* reduz a foto para 160x160 JPEG antes de guardar (sem enviar a imagem original) */
  function resizePhoto(file) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\/(jpeg|png|webp|gif)$/.test(file.type) || file.size > 8e6) { rej(new Error('Escolha uma imagem JPG, PNG ou WebP de até 8 MB.')); return; }
      var rd = new FileReader();
      rd.onerror = function () { rej(new Error('Não foi possível ler a imagem.')); };
      rd.onload = function () {
        var im = new Image();
        im.onerror = function () { rej(new Error('Imagem inválida.')); };
        im.onload = function () {
          var c = document.createElement('canvas'); c.width = c.height = 160; var g = c.getContext('2d'), m = Math.min(im.width, im.height);
          g.fillStyle = '#fff'; g.fillRect(0, 0, 160, 160); g.drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, 160, 160);
          var q = 0.85, out = c.toDataURL('image/jpeg', q);
          while (out.length > 30000 && q > 0.3) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
          out.length < 40000 ? res(out) : rej(new Error('Imagem muito complexa. Tente outra.'));
        };
        im.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }
  function saveProfile(patch) {
    return lib().then(function (L) {
      return L.F.updateDoc(L.F.doc(L.db, 'users', L.auth.currentUser.uid, 'profile', 'main'), patch).then(function () { for (var k in patch) S.profile[k] = patch[k]; widget(); S.refresh(); });
    });
  }
  function reauth(L, pw) {
    var u = L.auth.currentUser;
    if (isPasswordUser(u)) return L.A.reauthenticateWithCredential(u, L.A.EmailAuthProvider.credential(u.email, pw));
    return L.A.reauthenticateWithPopup(u, new L.A.GoogleAuthProvider());
  }
  function deleteAccount(L, pw) {
    var u = L.auth.currentUser, uid = u.uid, F = L.F;
    return reauth(L, pw).then(function () {
      return F.getDocs(F.collection(L.db, 'users', uid, 'tracks'));
    }).then(function (snap) {
      var jobs = []; snap.forEach(function (d) { jobs.push(F.deleteDoc(d.ref || F.doc(L.db, 'users', uid, 'tracks', d.id))); });
      return Promise.all(jobs);
    }).then(function () { return (S.profile && S.profile.username) ? F.deleteDoc(F.doc(L.db, 'usernames', S.profile.username)).catch(function () {}) : null; })
      .then(function () { return F.deleteDoc(F.doc(L.db, 'users', uid, 'profile', 'main')); })
      .then(function () { return L.A.deleteUser(u); });
  }
  /* ---------- página Minha conta (seções que expandem e recolhem) ---------- */
  function section(acc, id, title, hint, open, cls) {
    var d = el('details', { 'class': 'sec' + (cls ? ' ' + cls : ''), id: 'sec-' + id });
    if (open) d.setAttribute('open', '');
    var sm = el('summary', {}); sm.appendChild(el('span', {}, title)); if (hint) sm.appendChild(el('span', { 'class': 'sm muted hint' }, hint)); d.appendChild(sm);
    var body = el('div', { 'class': 'sec-b' }); d.appendChild(body);
    var msg = el('p', { 'class': 'sm', role: 'status', 'aria-live': 'polite' }); msg.style.minHeight = '1.3em';
    function say(t, ok) { msg.style.color = ok ? 'var(--ok)' : 'var(--bad)'; msg.textContent = t || ''; }
    d.addEventListener('toggle', function () { if (d.open) Array.prototype.forEach.call(acc.querySelectorAll('details.sec[open]'), function (o) { if (o !== d) o.removeAttribute('open'); }); });
    acc.appendChild(d); return { d: d, body: body, msg: msg, say: say };
  }
  S.section = section; S.el = el; S.field = field;
  S.viewAccount = function (setApp, openId) {
    if (!S.user) { location.hash = '#/'; return; }
    setApp('', true);
    var app = document.getElementById('app'), root = el('div', { 'class': 'acct-pg' });
    var cr = el('div', { 'class': 'crumbs' }); var home = el('a', { href: '#/' }, 'Cursário'); cr.appendChild(home); cr.appendChild(document.createTextNode(' / Minha conta')); root.appendChild(cr);
    root.appendChild(el('h1', {}, 'Minha conta'));
    var top = el('div', { 'class': 'acct-top card' }); top.appendChild(avatar(64));
    var who = el('div', {}); who.appendChild(el('b', {}, dispName())); who.appendChild(el('div', { 'class': 'sm muted' }, S.user.email || '')); top.appendChild(who); root.appendChild(top);
    var acc = el('div', { 'class': 'acc' }); root.appendChild(acc);

    /* Perfil */
    var P = section(acc, 'perfil', 'Perfil', 'Nome e foto', openId ? openId === 'perfil' : true);
    var sp = splitName(dispName()), two = el('div', { 'class': 'two' });
    var fn = field('p-f1', 'Nome', 'text', 'given-name', { maxlength: '30' }), ln = field('p-f2', 'Sobrenome', 'text', 'family-name', { maxlength: '30' });
    fn.querySelector('input').value = sp.f; ln.querySelector('input').value = sp.l; two.appendChild(fn); two.appendChild(ln); P.body.appendChild(two);
    var pk = picker(validPhoto((S.profile || {}).p) || preset((S.profile || {}).p) ? S.profile.p : '', function () { return fn.querySelector('input').value; }, P.say);
    P.body.appendChild(el('p', { 'class': 'lbl2' }, 'Foto de perfil')); P.body.appendChild(pk.node);
    var sv = el('button', { type: 'button', 'class': 'pri' }, 'Salvar perfil');
    sv.addEventListener('click', function () {
      var n = joinName(fn.querySelector('input').value, ln.querySelector('input').value);
      if (!nameOk(n)) { P.say(n.length > 40 ? 'Nome e sobrenome somam mais de 40 caracteres. Use só o último sobrenome.' : 'Informe nome e sobrenome (mínimo de 2 letras cada).'); return; }
      P.say('Salvando...', true); saveProfile({ n: n, p: pk.get() }).then(function () { S.flash = 'Perfil salvo.'; P.say('Perfil salvo.', true); }, function () { P.say('Não foi possível salvar.'); });
    });
    var r1 = el('div', { 'class': 'row' }); r1.appendChild(sv); P.body.appendChild(r1); P.body.appendChild(P.msg);

    /* Sincronização */
    var Y = section(acc, 'sync', 'Sincronização', 'Progresso em todos os aparelhos', openId === 'sync');
    Y.body.appendChild(el('p', { 'class': 'sm' }, 'Seu progresso, notas, favoritos e metas ficam guardados na sua conta e voltam quando você entra em outro aparelho.'));
    Y.body.appendChild(el('p', { 'class': 'sm muted', id: 'acct-st' }, S.status || ''));
    var sy = el('button', { type: 'button' }, 'Sincronizar agora'); sy.addEventListener('click', function () { setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); }); });
    var r2 = el('div', { 'class': 'row' }); r2.appendChild(sy); Y.body.appendChild(r2);

    /* Segurança */
    var G = section(acc, 'seg', 'Segurança', 'Senha e sessão', openId === 'seg');
    G.body.appendChild(el('p', { 'class': 'sm' }, 'Entrada com ' + (isPasswordUser(S.user) ? 'e-mail e senha' : 'conta Google') + ': ' + (S.user.email || '') + '.'));
    var r3 = el('div', { 'class': 'row' });
    if (isPasswordUser(S.user)) { var pr = el('button', { type: 'button' }, 'Alterar senha por e-mail'); pr.addEventListener('click', function () { lib().then(function (L) { return L.A.sendPasswordResetEmail(L.auth, S.user.email); }).then(function () { G.say('Enviamos um link para ' + S.user.email + '.', true); }, function () { G.say('Não foi possível enviar o e-mail.'); }); }); r3.appendChild(pr); }
    var so = el('button', { type: 'button' }, 'Sair deste aparelho'); so.addEventListener('click', function () { setStatus('Saindo...'); signOut(); }); r3.appendChild(so);
    G.body.appendChild(r3); G.body.appendChild(G.msg);

    /* Privacidade */
    var V = section(acc, 'priv', 'Privacidade e dados', 'Seus direitos (LGPD)', openId === 'priv');
    V.body.appendChild(el('p', { 'class': 'sm' }, 'Guardamos apenas o que a conta precisa: e-mail, nome, foto ou ícone e o seu progresso. Nada é vendido ou usado para publicidade.'));
    var pv = el('p', { 'class': 'sm' }); pv.appendChild(el('a', { href: 'privacidade.html', target: '_blank', rel: 'noopener' }, 'Ler a política de privacidade')); V.body.appendChild(pv);

    /* Excluir conta */
    var D = section(acc, 'del', 'Excluir minha conta', 'Ação definitiva', openId === 'del', 'danger');
    D.body.appendChild(el('p', { 'class': 'sm' }, 'Apaga seu perfil, foto e progresso. Não dá para desfazer.'));
    var cf = el('div', { 'class': 'field' }); cf.appendChild(el('label', { 'for': 'p-c' }, 'Digite seu e-mail (' + S.user.email + ') para confirmar')); var ci = el('input', { id: 'p-c', type: 'text', autocomplete: 'off', autocapitalize: 'none' }); cf.appendChild(ci); D.body.appendChild(cf);
    var pwi = null;
    if (isPasswordUser(S.user)) { var pf = el('div', { 'class': 'field' }); pf.appendChild(el('label', { 'for': 'p-pw' }, 'Senha atual')); pwi = el('input', { id: 'p-pw', type: 'password', autocomplete: 'current-password' }); pf.appendChild(pwi); D.body.appendChild(pf); }
    else D.body.appendChild(el('p', { 'class': 'sm muted' }, 'Você confirmará com sua conta Google em uma janela.'));
    var del = el('button', { type: 'button', 'class': 'danger-btn' }, 'Excluir conta definitivamente');
    del.addEventListener('click', function () {
      if (ci.value.trim().toLowerCase() !== String(S.user.email || '').toLowerCase()) { D.say('O e-mail digitado não confere.'); return; }
      if (pwi && !pwi.value) { D.say('Digite a senha atual.'); return; }
      del.disabled = true; D.say('Excluindo...', true);
      lib().then(function (L) { return deleteAccount(L, pwi ? pwi.value : null); }).then(function () { wipeLocal(); location.hash = '#/'; location.reload(); }, function (e) { del.disabled = false; D.say(e && e.code ? errText(e) : 'Não foi possível excluir. Tente sair e entrar novamente.'); });
    });
    D.body.appendChild(del); D.body.appendChild(D.msg);

    app.appendChild(root);
    if (S.flash) { P.say(S.flash, true); S.flash = ''; }
    var f = openId ? null : fn.querySelector('input'); if (f && window.matchMedia && !window.matchMedia('(pointer:coarse)').matches) f.focus();
  };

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
