/* Sincronização opcional do progresso com Firebase (login por e-mail e senha + Firestore).
   Local primeiro: o site sempre grava no navegador; com login, também envia e mescla com a nuvem. */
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
    'auth/invalid-email': 'E-mail inválido.', 'auth/missing-password': 'Digite a senha.', 'auth/weak-password': 'Senha fraca. Use pelo menos 8 caracteres.',
    'auth/email-already-in-use': 'Já existe uma conta com este e-mail. Use Entrar.', 'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.', 'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.', 'auth/network-request-failed': 'Sem conexão com o serviço.',
    'auth/operation-not-allowed': 'Login por e-mail e senha não está ativado no projeto Firebase.', 'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase (Authentication, Configurações, Domínios autorizados).'
  };
  function errText(e) { return MSG[e && e.code] || 'Não foi possível concluir. ' + (e && e.code ? '(' + e.code + ')' : ''); }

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

  /* ---------- interface ---------- */
  function widget() {
    var host = document.getElementById('acct'); if (!host) return;
    host.innerHTML = '';
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.id = 'acct-btn';
    b.textContent = S.user ? 'Conta: ' + (S.user.email || '').split('@')[0] : 'Entrar'; b.addEventListener('click', openDlg); host.appendChild(b);
  }
  function openDlg() {
    var old = document.getElementById('acct-dlg'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'acct-dlg'; d.className = 'dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'acct-t');
    function close() { d.remove(); }
    if (S.user) {
      d.innerHTML = '<div class="dlg-in card"><h3 id="acct-t">Sua conta</h3><p class="sm">Conectado como <b></b>.</p><p class="sm muted" id="acct-st"></p><div class="row"><button type="button" id="a-sync" class="pri">Sincronizar agora</button><button type="button" id="a-out">Sair</button><button type="button" id="a-x" class="ghost">Fechar</button></div></div>';
      d.querySelector('b').textContent = S.user.email; d.querySelector('#acct-st').textContent = S.status || '';
      d.querySelector('#a-sync').addEventListener('click', function () { setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); }); });
      d.querySelector('#a-out').addEventListener('click', function () { lib().then(function (L) { return L.A.signOut(L.auth); }).then(close); });
      d.querySelector('#a-x').addEventListener('click', close);
    } else {
      d.innerHTML = '<div class="dlg-in card"><h3 id="acct-t">Entrar para salvar o progresso</h3><p class="sm muted">O progresso continua salvo neste navegador. Com uma conta, ele também fica disponível em outros dispositivos.</p>' +
        '<form id="a-f" novalidate><div class="field"><label for="a-e">E-mail</label><input id="a-e" type="email" autocomplete="username" required></div><div class="field"><label for="a-p">Senha (mínimo 8 caracteres)</label><input id="a-p" type="password" autocomplete="current-password" required minlength="8"></div>' +
        '<p id="a-m" class="sm" role="alert" style="min-height:1.3em;color:var(--bad)"></p><div class="row"><button type="submit" class="pri" id="a-in">Entrar</button><button type="button" id="a-new">Criar conta</button><button type="button" id="a-rs" class="ghost">Esqueci a senha</button><button type="button" id="a-x" class="ghost">Cancelar</button></div></form></div>';
      var m = d.querySelector('#a-m');
      function vals() { return { e: d.querySelector('#a-e').value.trim(), p: d.querySelector('#a-p').value }; }
      function run(fn) { m.style.color = 'var(--muted)'; m.textContent = 'Aguarde...'; lib().then(fn).then(function () { close(); }).catch(function (e) { m.style.color = 'var(--bad)'; m.textContent = e && e.code ? errText(e) : 'Não foi possível carregar o serviço de login. Verifique a conexão.'; }); }
      d.querySelector('#a-f').addEventListener('submit', function (ev) { ev.preventDefault(); var v = vals(); if (!v.e || !v.p) { m.textContent = 'Preencha e-mail e senha.'; return; } run(function (L) { return L.A.signInWithEmailAndPassword(L.auth, v.e, v.p); }); });
      d.querySelector('#a-new').addEventListener('click', function () { var v = vals(); if (!v.e) { m.textContent = 'Digite o e-mail.'; return; } if (v.p.length < 8) { m.textContent = 'Use uma senha com pelo menos 8 caracteres.'; return; } run(function (L) { return L.A.createUserWithEmailAndPassword(L.auth, v.e, v.p); }); });
      d.querySelector('#a-rs').addEventListener('click', function () { var v = vals(); if (!v.e) { m.textContent = 'Digite o e-mail para receber o link.'; return; } lib().then(function (L) { return L.A.sendPasswordResetEmail(L.auth, v.e); }).then(function () { m.style.color = 'var(--ok)'; m.textContent = 'Se o e-mail existir, enviamos um link para redefinir a senha.'; }).catch(function (e) { m.style.color = 'var(--bad)'; m.textContent = errText(e); }); });
      d.querySelector('#a-x').addEventListener('click', close);
    }
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    document.body.appendChild(d);
    var f = d.querySelector('input,button'); if (f) f.focus();
  }

  if (S.enabled) {
    widget();
    lib().then(function (L) {
      L.A.onAuthStateChanged(L.auth, function (u) {
        S.user = u; widget();
        if (u) { setStatus('Sincronizando...'); pull().catch(function () { setStatus('Falha ao sincronizar.'); }); } else { lastSent = {}; setStatus(''); }
      });
    }).catch(function () { setStatus('Serviço de login indisponível.'); });
  }
})();
