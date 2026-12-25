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
    if (a.lastTrack || b.lastTrack) o.lastTrack = newer(a.lastTrack, b.lastTrack);
    if (a.own || b.own) o.own = mapMerge(a.own, b.own, newer);
    if (a.cls || b.cls) o.cls = mapMerge(a.cls, b.cls, newer);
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
      return Promise.all(jobs).then(function () { setStatus('Sincronizado às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })); });
    }).catch(function () { setStatus('Falha ao sincronizar. Tentarei de novo na próxima alteração.'); }).then(function () { busy = false; });
  }
  S.dirty = function () { if (!S.user) return; clearTimeout(timer); timer = setTimeout(function () { push(); }, 2500); };

  /* ---------- contas: usuário único ---------- */
  function getProfile(L, uid) {
    return L.F.getDoc(L.F.doc(L.db, 'users', uid, 'profile', 'main')).then(function (d) { return d.exists() ? d.data() : null; });
  }
  /* cria o perfil na primeira entrada (nome padrão: nome do Google ou parte local do e-mail) */
  function ensureProfile(L, user) {
    var dn = String(S.pendingName || user.displayName || '').trim().replace(/\s+/g, ' ').slice(0, 40) || String(user.email || '').split('@')[0].slice(0, 40) || 'estudante';
    var p = { c: Date.now(), n: dn, p: '', la: Date.now() };
    return L.F.setDoc(L.F.doc(L.db, 'users', user.uid, 'profile', 'main'), p).then(function () { S.pendingName = ''; return p; });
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
    outer.appendChild(el('h1', { 'class': 'gate-t' }, view === 'new' ? 'Criar sua conta' : (view === 'login' ? 'Entrar no Estudos' : 'Estudos')));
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
          act(function (L) { return L.A.sendPasswordResetEmail(L.auth, v).catch(function () {}); }).then(function () { say('Se a conta existir, enviamos um link para redefinir a senha.', true); });
        });
        f.addEventListener('submit', function (ev) {
          ev.preventDefault(); var v = f.querySelector('#g-u').value.trim(), p = f.querySelector('#g-p').value;
          if (!v || !p) { say('Preencha e-mail e senha.'); return; }
          act(function (L) { return L.A.signInWithEmailAndPassword(L.auth, v, p); });
        });
      } else {
        var nf = field('g-n', 'Nome (opcional)', 'text', 'name', { maxlength: '40' }); nf.querySelector('input').removeAttribute('required'); f.appendChild(nf);
        f.appendChild(field('g-e', 'E-mail', 'email', 'email'));
        f.appendChild(pwField('g-p', 'Senha (mínimo ' + PWMIN + ' caracteres)', 'new-password'));
        f.appendChild(msg);
        f.appendChild(el('button', { type: 'submit', 'class': 'pri full' }, 'Criar conta'));
        f.addEventListener('submit', function (ev) {
          ev.preventDefault(); var n = f.querySelector('#g-n').value.trim(), e = f.querySelector('#g-e').value.trim(), p = f.querySelector('#g-p').value;
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { say('E-mail inválido.'); return; }
          if (p.length < PWMIN) { say('Use uma senha com pelo menos ' + PWMIN + ' caracteres.'); return; }
          S.pendingName = n;
          act(function (L) { return L.A.createUserWithEmailAndPassword(L.auth, e, p).then(function (cr) { return L.A.sendEmailVerification(cr.user).catch(function () {}); }); });
        });
      }
      c.appendChild(f);
      c.appendChild(sep()); c.appendChild(gbtn(view === 'new' ? 'Cadastrar com Google' : 'Continuar com Google'));
      var alt = el('div', { 'class': 'gate-alt' }), lk = el('button', { type: 'button', 'class': 'linkbtn' }, view === 'new' ? 'Entrar' : 'Criar uma conta');
      lk.addEventListener('click', function () { gate(view === 'new' ? 'login' : 'new'); });
      alt.appendChild(document.createTextNode(view === 'new' ? 'Já tem uma conta? ' : 'Novo por aqui? ')); alt.appendChild(lk); outer.appendChild(alt);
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
      return getProfile(L, u.uid).then(function (p) { return p || ensureProfile(L, u); }).then(function (p) {
        S.user = u; S.profile = p; unlock(); widget(); S.refresh(); bindUser(u.uid);
        if (!p.la || Date.now() - p.la > 864e5) { p.la = Date.now(); L.F.updateDoc(L.F.doc(L.db, 'users', u.uid, 'profile', 'main'), { la: p.la }).catch(function () {}); }
        setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); });
      });
    });
  }

  /* ---------- perfil e conta ---------- */
  function dispName() { var p = S.profile || {}; return (p.n || String((S.user && S.user.email) || '').split('@')[0] || '').trim(); }
  S.greeting = function () { return S.user ? dispName().split(' ')[0] : ''; };
  S.refresh = function () { var h = location.hash; if (h === '' || h === '#' || h === '#/') window.dispatchEvent(new HashChangeEvent('hashchange')); };
  function validPhoto(p) { return typeof p === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(p) && p.length < 40000; }
  function avatar(size) {
    var p = S.profile || {}, box = el('span', { 'class': 'avatar', 'aria-hidden': 'true' });
    box.style.width = box.style.height = size + 'px'; box.style.fontSize = Math.round(size * 0.45) + 'px';
    if (validPhoto(p.p)) { var i = el('img', { alt: '', src: p.p }); box.appendChild(i); } else { box.textContent = (dispName().charAt(0) || '?').toUpperCase(); }
    return box;
  }
  function widget() {
    var host = document.getElementById('acct'); if (!host) return;
    host.innerHTML = '';
    if (!S.user) return;
    var b = el('button', { type: 'button', 'class': 'ghost acct-btn', id: 'acct-btn', 'aria-label': 'Minha conta' });
    b.appendChild(avatar(24)); b.appendChild(el('span', {}, 'Olá, ' + S.greeting()));
    b.addEventListener('click', openDlg); host.appendChild(b);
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
      /* remove o resumo compartilhado em turmas das quais o aluno participa */
      var gm = (localMem().tracks || {})._g, cls = (gm && gm.cls) || {};
      return Promise.all(Object.keys(cls).map(function (c) { return F.deleteDoc(F.doc(L.db, 'classes', c, 'members', uid)).catch(function () {}); }));
    }).then(function () {
      return F.getDocs(F.collection(L.db, 'users', uid, 'tracks'));
    }).then(function (snap) {
      var jobs = []; snap.forEach(function (d) { jobs.push(F.deleteDoc(d.ref || F.doc(L.db, 'users', uid, 'tracks', d.id))); });
      return Promise.all(jobs);
    }).then(function () { return (S.profile && S.profile.username) ? F.deleteDoc(F.doc(L.db, 'usernames', S.profile.username)).catch(function () {}) : null; })
      .then(function () { return F.deleteDoc(F.doc(L.db, 'users', uid, 'profile', 'main')); })
      .then(function () { return L.A.deleteUser(u); });
  }
  function openDlg() {
    var old = document.getElementById('acct-dlg'); if (old) old.remove();
    if (!S.user) return;
    var d = el('div', { id: 'acct-dlg', 'class': 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'acct-t' });
    function close() { d.remove(); }
    var c = el('div', { 'class': 'dlg-in card acct' });
    c.appendChild(el('h3', { id: 'acct-t' }, 'Minha conta'));
    var top = el('div', { 'class': 'acct-top' }); var av = avatar(64); top.appendChild(av);
    var who = el('div', {}); var u1 = el('div', {}); u1.appendChild(el('b', {}, dispName())); who.appendChild(u1); who.appendChild(el('div', { 'class': 'sm muted' }, S.user.email || '')); top.appendChild(who); c.appendChild(top);
    var msg = el('p', { 'class': 'sm', role: 'status', 'aria-live': 'polite' }); msg.style.minHeight = '1.3em';
    function say(t, ok) { msg.style.color = ok ? 'var(--ok)' : 'var(--bad)'; msg.textContent = t || ''; }
    var f = el('div', { 'class': 'field' }); f.appendChild(el('label', { 'for': 'p-n' }, 'Nome de exibição (aparece em "Olá, ...")'));
    var inp = el('input', { id: 'p-n', type: 'text', maxlength: '40', autocomplete: 'name' }); inp.value = dispName(); f.appendChild(inp); c.appendChild(f);
    var row = el('div', { 'class': 'row' });
    var sv = el('button', { type: 'button', 'class': 'pri' }, 'Salvar nome');
    sv.addEventListener('click', function () { var n = inp.value.trim().replace(/\s+/g, ' '); if (n.length < 1 || n.length > 40) { say('Use de 1 a 40 caracteres.'); return; } say('Salvando...', true); saveProfile({ n: n }).then(function () { say('Nome atualizado.', true); }, function () { say('Não foi possível salvar.'); }); });
    var file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: 'hidden', id: 'p-f' });
    var ph = el('button', { type: 'button' }, 'Trocar foto'); ph.addEventListener('click', function () { file.click(); });
    var rm = el('button', { type: 'button', 'class': 'ghost' }, 'Remover foto'); rm.addEventListener('click', function () { say('Salvando...', true); saveProfile({ p: '' }).then(function () { close(); openDlg(); }, function () { say('Não foi possível salvar.'); }); });
    file.addEventListener('change', function () { var fl = file.files[0]; if (!fl) return; say('Processando imagem...', true); resizePhoto(fl).then(function (img) { return saveProfile({ p: img }); }).then(function () { close(); openDlg(); }, function (e) { say(e && e.message && !e.code ? e.message : 'Não foi possível salvar a foto.'); }); });
    row.appendChild(sv); row.appendChild(ph); row.appendChild(rm); row.appendChild(file); c.appendChild(row);
    c.appendChild(msg);
    c.appendChild(el('hr', { 'class': 'sepl' }));
    var st = el('p', { 'class': 'sm muted', id: 'acct-st' }, S.status || ''); c.appendChild(st);
    var r2 = el('div', { 'class': 'row' });
    var sy = el('button', { type: 'button' }, 'Sincronizar agora'); sy.addEventListener('click', function () { setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); }); });
    r2.appendChild(sy);
    if (isPasswordUser(S.user)) { var pr = el('button', { type: 'button' }, 'Alterar senha por e-mail'); pr.addEventListener('click', function () { lib().then(function (L) { return L.A.sendPasswordResetEmail(L.auth, S.user.email); }).then(function () { say('Enviamos um link para ' + S.user.email + '.', true); }, function () { say('Não foi possível enviar o e-mail.'); }); }); r2.appendChild(pr); }
    var so = el('button', { type: 'button' }, 'Sair'); so.addEventListener('click', function () { setStatus('Saindo...'); signOut(); }); r2.appendChild(so);
    c.appendChild(r2);
    var pv = el('p', { 'class': 'sm' }); var al = el('a', { href: 'privacidade.html', target: '_blank', rel: 'noopener' }, 'Política de privacidade'); pv.appendChild(al); c.appendChild(pv);
    c.appendChild(el('hr', { 'class': 'sepl' }));
    var dz = el('details', { 'class': 'danger' }); dz.appendChild(el('summary', {}, 'Excluir minha conta'));
    dz.appendChild(el('p', { 'class': 'sm' }, 'Apaga seu perfil, foto e progresso. Não dá para desfazer.'));
    var cf = el('div', { 'class': 'field' }); cf.appendChild(el('label', { 'for': 'p-c' }, 'Digite seu e-mail (' + S.user.email + ') para confirmar')); var ci = el('input', { id: 'p-c', type: 'text', autocomplete: 'off', autocapitalize: 'none' }); cf.appendChild(ci); dz.appendChild(cf);
    var pwi = null;
    if (isPasswordUser(S.user)) { var pf = el('div', { 'class': 'field' }); pf.appendChild(el('label', { 'for': 'p-pw' }, 'Senha atual')); pwi = el('input', { id: 'p-pw', type: 'password', autocomplete: 'current-password' }); pf.appendChild(pwi); dz.appendChild(pf); }
    else dz.appendChild(el('p', { 'class': 'sm muted' }, 'Você confirmará com sua conta Google em uma janela.'));
    var del = el('button', { type: 'button', 'class': 'danger-btn' }, 'Excluir conta definitivamente');
    del.addEventListener('click', function () {
      if (ci.value.trim().toLowerCase() !== String(S.user.email || '').toLowerCase()) { say('O e-mail digitado não confere.'); return; }
      if (pwi && !pwi.value) { say('Digite a senha atual.'); return; }
      del.disabled = true; say('Excluindo...', true);
      lib().then(function (L) { return deleteAccount(L, pwi ? pwi.value : null); }).then(function () { wipeLocal(); location.reload(); }, function (e) { del.disabled = false; say(e && e.code ? errText(e) : 'Não foi possível excluir. Tente sair e entrar novamente.'); });
    });
    dz.appendChild(del); c.appendChild(dz);
    var cl = el('button', { type: 'button', 'class': 'ghost' }, 'Fechar'); cl.style.marginTop = '.8rem'; cl.addEventListener('click', close); c.appendChild(cl);
    d.appendChild(c);
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    document.body.appendChild(d); inp.focus();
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
