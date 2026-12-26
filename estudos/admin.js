/* Painel administrativo do Cursário.
   Acesso: só quem tem o documento admins/<uid> (criado à mão no console do Firebase).
   As regras do Firestore são a proteção real; esta tela apenas some para quem não é admin. */
(function () {
  'use strict';
  var C = window.EstudosCore, S = window.Sync;
  if (!C || !S) return;
  var L = null, uid = null, adm = '', docs = [], notice = null, started = '';
  var esc = C.esc;
  var ROLES = { super: 'Super admin', admin: 'Administrador', users: 'Administrador de usuários', editor: 'Editor de cursos', analyst: 'Analista' };
  var PERM = { notice: ['super', 'admin'], catalog: ['super', 'admin', 'editor'], courses: ['super', 'admin', 'editor'], stats: ['super', 'admin', 'analyst'], users: ['super', 'admin', 'users'], roles: ['super'] };
  function can(k) { return !!adm && (PERM[k] || []).indexOf(adm) >= 0; }
  var A = window.Admin = { start: start, isAdmin: function () { return !!adm; }, can: can, role: function () { return adm; }, roleName: function (r) { return ROLES[r || adm] || ''; }, view: view, count: count, fetchCourse: fetchCourse, pushSummary: pushSummary };

  function ref() { var a = Array.prototype.slice.call(arguments); return L.F.doc.apply(null, [L.db].concat(a)); }

  /* ---------- início da sessão: admin?, catálogo e aviso ---------- */
  function start(lib, user) {
    if (started === user.uid) return Promise.resolve();
    started = user.uid; L = lib; uid = user.uid; var F = L.F;
    var p1 = F.getDoc(ref('admins', uid)).then(function (d) { adm = d.exists() && ROLES[d.data().role] ? d.data().role : ''; }, function () { adm = ''; });
    var p2 = F.getDocs(F.collection(L.db, 'catalog')).then(function (snap) { docs = []; snap.forEach(function (d) { var o = d.data(); o.id = d.id; docs.push(o); }); }, function () { docs = []; });
    var p3 = F.getDoc(ref('config', 'notice')).then(function (d) { notice = d.exists() ? d.data() : null; }, function () { notice = null; });
    return Promise.all([p1, p2, p3]).then(function () {
      C.applyCatalog(docs); showNotice(); C.renderNav(); pushSummary();
      var h = location.hash; if (h === '' || h === '#' || h === '#/' || h === '#/cursos') window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  }

  /* ---------- aviso no topo ---------- */
  function showNotice() {
    var old = document.getElementById('notice'); if (old) old.remove();
    if (!notice || !notice.on || !notice.t) return;
    var seen = ''; try { seen = localStorage.getItem('estudos:notice'); } catch (e) { /* sem armazenamento */ }
    if (seen && String(seen) === String(notice.u)) return;
    var n = document.createElement('div'); n.id = 'notice'; n.className = 'notice ' + (notice.k === 'warn' ? 'k-warn' : 'k-info'); n.setAttribute('role', 'status');
    var sp = document.createElement('span'); sp.textContent = notice.t; n.appendChild(sp);
    if (notice.l && /^https:\/\//i.test(notice.l)) { var a = document.createElement('a'); a.href = notice.l; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'Saiba mais'; n.appendChild(a); }
    var x = document.createElement('button'); x.type = 'button'; x.className = 'xbtn'; x.setAttribute('aria-label', 'Dispensar aviso'); x.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    x.addEventListener('click', function () { try { localStorage.setItem('estudos:notice', String(notice.u)); } catch (e) { /* sem armazenamento */ } n.remove(); });
    n.appendChild(x);
    var app = document.getElementById('app'); app.parentNode.insertBefore(n, app);
  }

  /* ---------- resumo no perfil (o administrador lê só isto, nunca notas nem respostas) ---------- */
  var sumTimer = null, lastSum = '';
  function pushSummary() {
    if (!L || !uid) return;
    clearTimeout(sumTimer);
    sumTimer = setTimeout(function () {
      var o = {}; C.mine().forEach(function (t) { var tt = C.ts(t.id); o[t.id] = [Object.keys(tt.done || {}).length, Math.max.apply(null, [0].concat(Object.keys(tt.done || {}).map(function (k) { return tt.done[k]; }))) ]; });
      var j = JSON.stringify(o); if (j.length > 700 || j === lastSum) return; lastSum = j;
      L.F.updateDoc(ref('users', uid, 'profile', 'main'), { sm: j }).catch(function () { lastSum = ''; });
    }, 4000);
  }

  /* ---------- contadores anônimos ---------- */
  function count(doc, key) {
    if (!L || !uid) return;
    var F = L.F, r = ref('stats', doc), o = {};
    F.updateDoc(r, (o[key] = F.increment(1), o)).catch(function () { var p = {}; p[key] = 1; return F.setDoc(r, p).catch(function () { /* regras ainda não publicadas: ignora */ }); });
  }

  /* ---------- cursos criados no painel ---------- */
  function textToHtml(t) {
    function inl(s) { return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>'); }
    return String(t || '').split(/\n\s*\n/).map(function (b) {
      var ls = b.split('\n').filter(function (x) { return x.trim(); }); if (!ls.length) return '';
      if (/^## /.test(ls[0])) return '<h4>' + inl(ls[0].slice(3)) + '</h4>' + (ls.length > 1 ? '<p>' + ls.slice(1).map(inl).join('<br>') + '</p>' : '');
      if (ls.every(function (x) { return /^- /.test(x); })) return '<ul>' + ls.map(function (x) { return '<li>' + inl(x.slice(2)) + '</li>'; }).join('') + '</ul>';
      if (ls.every(function (x) { return /^\d+\. /.test(x); })) return '<ol>' + ls.map(function (x) { return '<li>' + inl(x.replace(/^\d+\. /, '')) + '</li>'; }).join('') + '</ol>';
      return '<p>' + ls.map(inl).join('<br>') + '</p>';
    }).join('');
  }
  function parseSrc(t) { return String(t || '').split('\n').map(function (l) { var p = l.split('|'); return { title: (p[0] || '').trim(), url: (p[1] || '').trim() }; }).filter(function (s) { return s.title && /^https:\/\//i.test(s.url); }); }
  function build(m) {
    var qs = [];
    var mods = m.modules.map(function (mo, i) {
      var mid = 'm' + (i + 1);
      return { id: mid, title: mo.title, summary: mo.summary || '', weight: '', units: mo.units.map(function (u, j) {
        var uid2 = mid + 'u' + (j + 1);
        (u.qs || []).forEach(function (q, k) {
          var opts = [], ans = 0; q.o.forEach(function (t, ix) { if (String(t).trim()) { if (ix === q.a) ans = opts.length; opts.push(String(t).trim()); } });
          if (!String(q.q || '').trim() || opts.length < 2) return;
          qs.push({ id: m.id + '-' + uid2 + '-' + (k + 1), unit: uid2, module: mid, type: 'single', level: 1, q: q.q, options: opts, answer: [ans], explain: esc(q.e || '') });
        });
        return { id: uid2, title: u.title, minutes: +u.minutes || 5, html: textToHtml(u.text), sources: parseSrc(u.src) };
      }) };
    });
    var n = qs.length;
    return { id: m.id, title: m.title, subtitle: m.subtitle || '', kind: m.kind || 'livre', short: m.short || m.title, lang: 'pt-BR',
      exam: { name: 'Simulado: ' + m.title, questions: Math.min(40, n), minutes: Math.max(10, Math.min(60, n)), passPercent: +m.pass || 70, note: 'Simulado interno do curso, com questões escritas pelo autor.', sourceUrl: '' },
      modules: mods, questions: qs, x: { intro: { about: m.about || m.subtitle || '' } } };
  }
  function fetchCourse(id) {
    return L.F.getDoc(ref('courses', id)).then(function (d) {
      if (!d.exists()) return null;
      var m = JSON.parse(d.data().j); m.id = id; return build(m);
    });
  }
  function blankCourse(id, title) { return { id: id, title: title, subtitle: '', short: '', kind: 'livre', about: '', pass: 70, modules: [{ title: 'Capítulo 1', summary: '', units: [{ title: 'Lição 1', minutes: 5, text: '', src: '', qs: [] }] }] }; }
  function problems(m) {
    var p = [];
    if (!m.title.trim()) p.push('Informe o título do curso.');
    if (!m.modules.length) p.push('Adicione ao menos um capítulo.');
    var nq = 0;
    m.modules.forEach(function (mo, i) {
      if (!mo.title.trim()) p.push('Capítulo ' + (i + 1) + ' sem título.');
      if (!mo.units.length) p.push('Capítulo ' + (i + 1) + ' sem lições.');
      mo.units.forEach(function (u, j) {
        var w = 'Capítulo ' + (i + 1) + ', lição ' + (j + 1);
        if (!u.title.trim()) p.push(w + ' sem título.');
        if (!u.text.trim()) p.push(w + ' sem conteúdo.');
        if (!parseSrc(u.src).length) p.push(w + ' sem fonte (use "Título | https://...").');
        (u.qs || []).forEach(function (q, k) {
          var ok = q.o.filter(function (t) { return String(t).trim(); });
          if (!q.q.trim() || ok.length < 2 || !String(q.o[q.a] || '').trim()) p.push(w + ', questão ' + (k + 1) + ' incompleta (enunciado, ao menos 2 alternativas e a correta marcada).'); else nq++;
        });
      });
    });
    if (nq < 5) p.push('Escreva ao menos 5 questões válidas para o simulado (hoje: ' + nq + ').');
    return p;
  }

  /* ---------- páginas ---------- */
  function mk(tag, attrs, text) { return S.el(tag, attrs, text); }
  function docOf(id) { for (var i = 0; i < docs.length; i++) if (docs[i].id === id) return docs[i]; return null; }
  function putDoc(o) { var i; for (i = 0; i < docs.length; i++) if (docs[i].id === o.id) { docs[i] = o; break; } if (i === docs.length) docs.push(o); C.applyCatalog(docs); C.renderNav(); }
  function isSuperRole() { return adm === 'super'; }
  /* campo de categoria: escolhe uma existente ou digita uma nova */
  function catField(id, cur) {
    var f = mk('div', { 'class': 'field' }), dl = mk('datalist', { id: id + '-l' });
    C.categories().forEach(function (g) { dl.appendChild(mk('option', { value: g })); });
    f.appendChild(mk('label', { 'for': id }, 'Categoria'));
    f.appendChild(mk('input', { id: id, type: 'text', list: id + '-l', maxlength: '40', autocomplete: 'off', value: cur || '', placeholder: 'Escolha uma existente ou digite uma nova' }));
    f.appendChild(mk('p', { 'class': 'sm muted' }, 'Ao digitar um nome que ainda não existe, a categoria é criada junto com o curso.'));
    return f;
  }
  function cleanCat(v) { v = String(v || '').replace(/\s+/g, ' ').trim(); return v.length >= 2 && v.length <= 40 ? v : ''; }
  function saveCat(o) { var id = o.id, b = {}; Object.keys(o).forEach(function (k) { if (k !== 'id') b[k] = o[k]; }); b.u = Date.now(); return L.F.setDoc(ref('catalog', id), b).then(function () { b.id = id; putDoc(b); }); }

  function view(h, setApp) {
    if (h[1] === 'curso' && h[2]) { if (!can('courses')) { location.replace('#/admin'); return; } return editor(h[2], setApp); }
    setApp('', true);
    var app = document.getElementById('app'), root = mk('div', { 'class': 'acct-pg adm' });
    var cr = mk('div', { 'class': 'crumbs' }); cr.appendChild(mk('a', { href: '#/' }, 'Cursário')); cr.appendChild(document.createTextNode(' / Administração')); root.appendChild(cr);
    root.appendChild(mk('h1', {}, 'Administração'));
    root.appendChild(mk('p', { 'class': 'sm muted' }, 'Sua função: ' + ROLES[adm] + '. Você vê só as seções permitidas para ela. Alterações valem para todos os usuários.'));
    root.appendChild(mk('p', { 'class': 'sm' })).appendChild(mk('a', { href: 'doc/' }, 'Documentação técnica do Cursário'));
    var acc = mk('div', { 'class': 'acc' }); root.appendChild(acc);
    if (can('notice')) secNotice(acc); if (can('catalog')) secCatalog(acc); if (can('courses')) secCourses(acc); if (can('stats')) secStats(acc); if (can('users')) secUsers(acc);
    app.appendChild(root);
  }

  function secNotice(acc) {
    var n = notice || { on: false, t: '', k: 'info', l: '' };
    var S1 = S.section(acc, 'aviso', 'Avisos', n.on ? 'Aviso ativo' : 'Nenhum aviso ativo', true);
    var f1 = S.field('a-t', 'Texto do aviso (até 300 caracteres)', 'text', 'off', { maxlength: '300' }); f1.querySelector('input').removeAttribute('required'); f1.querySelector('input').value = n.t || '';
    var f2 = S.field('a-l', 'Link opcional (https://...)', 'url', 'off', { maxlength: '300' }); f2.querySelector('input').removeAttribute('required'); f2.querySelector('input').value = n.l || '';
    var f3 = mk('div', { 'class': 'field' }); f3.appendChild(mk('label', { 'for': 'a-k' }, 'Tipo'));
    var sel = mk('select', { id: 'a-k' }); [['info', 'Informação'], ['warn', 'Atenção']].forEach(function (o) { var op = mk('option', { value: o[0] }, o[1]); if ((n.k || 'info') === o[0]) op.selected = true; sel.appendChild(op); }); f3.appendChild(sel);
    var lab = mk('label', { 'class': 'chk' }); var on = mk('input', { type: 'checkbox', id: 'a-on' }); on.checked = !!n.on; lab.appendChild(on); lab.appendChild(document.createTextNode(' Mostrar o aviso no topo do Cursário'));
    [f1, f2, f3, lab].forEach(function (x) { S1.body.appendChild(x); });
    var b = mk('button', { type: 'button', 'class': 'pri' }, 'Salvar aviso');
    b.addEventListener('click', function () {
      var t = f1.querySelector('input').value.trim(), l = f2.querySelector('input').value.trim();
      if (on.checked && !t) { S1.say('Escreva o texto do aviso.'); return; }
      if (l && !/^https:\/\//i.test(l)) { S1.say('O link precisa começar com https://'); return; }
      var o = { on: on.checked, t: t, k: sel.value, l: l, u: Date.now() };
      S1.say('Salvando...', true);
      L.F.setDoc(ref('config', 'notice'), o).then(function () { notice = o; showNotice(); S1.say('Aviso salvo.', true); }, function () { S1.say('Não foi possível salvar. As regras do Firestore já foram publicadas?'); });
    });
    var r = mk('div', { 'class': 'row' }); r.appendChild(b); S1.body.appendChild(r); S1.body.appendChild(S1.msg);
  }

  function secCatalog(acc) {
    var Sx = S.section(acc, 'catalogo', 'Catálogo de cursos', 'Ordem, nomes, capas e visibilidade', false);
    var list = mk('div', { 'class': 'cat-list' }); Sx.body.appendChild(list);
    Sx.body.appendChild(mk('p', { 'class': 'sm muted' }, 'Cursos não visíveis aparecem apenas para quem gerencia cursos. Só o super admin libera um curso para os demais usuários. Categoria: escolha uma existente ou digite uma nova. Os dados dos cursos originais não mudam; só o modo como são apresentados.'));
    var all = C.ALL.slice();
    Promise.all(all.map(function (t) { return C.fetchTrack(t.id); })).then(function (ds) {
      all.forEach(function (t, i) {
        var d = ds[i], c = docOf(t.id) || {}, o0 = (d && d.o0) || d || {};
        var row = mk('div', { 'class': 'cat-row card', 'data-id': t.id, 'data-n': t.remote ? '1' : '' });
        var head = mk('div', { 'class': 'row spread' }); head.appendChild(mk('b', {}, (d && d.o0 ? d.o0.title : (d && d.title)) || t.id));
        var mv = mk('span', { 'class': 'row' });
        [['up', 'Subir', '↑'], ['down', 'Descer', '↓']].forEach(function (a) { var bt = mk('button', { type: 'button', 'class': 'ghost sm', 'data-mv': a[0], 'aria-label': a[1] + ' ' + t.id }, a[2]); mv.appendChild(bt); });
        head.appendChild(mv); row.appendChild(head);
        function fld(k, lab, val, ph) { var f = S.field('c-' + k + '-' + t.id, lab, 'text', 'off', { maxlength: k === 's' ? '200' : '80' }); var inp = f.querySelector('input'); inp.removeAttribute('required'); inp.value = val || ''; inp.placeholder = ph || ''; inp.setAttribute('data-k', k); row.appendChild(f); }
        fld('t', 'Título', c.t || '', o0.title || ''); fld('a', 'Nome curto (menu)', c.a || '', o0.short || ''); fld('s', 'Subtítulo', c.s || '', o0.subtitle || '');
        var f4 = mk('div', { 'class': 'field' }); f4.appendChild(mk('label', { 'for': 'c-c-' + t.id }, 'Capa'));
        var sc = mk('select', { id: 'c-c-' + t.id, 'data-k': 'c' }); C.COVERS.forEach(function (k) { var op = mk('option', { value: k }, k); if ((c.c || (C.COVERS.indexOf(t.id) >= 0 ? t.id : 'livre1')) === k) op.selected = true; sc.appendChild(op); }); f4.appendChild(sc); row.appendChild(f4);
        var cf = catField('c-g-' + t.id, C.catOf(t.id)); cf.querySelector('input').setAttribute('data-k', 'g'); row.appendChild(cf);
        var lb = mk('label', { 'class': 'chk' }); var hid = mk('input', { type: 'checkbox', 'data-k': 'h' }); hid.checked = !C.isHidden(t.id); if (!isSuperRole()) hid.disabled = true; lb.appendChild(hid); lb.appendChild(document.createTextNode(' Visível para os usuários' + (isSuperRole() ? '' : ' (só o super admin altera)'))); row.appendChild(lb);
        list.appendChild(row);
      });
    });
    list.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-mv]'); if (!b) return; var row = b.closest('.cat-row');
      if (b.getAttribute('data-mv') === 'up' && row.previousElementSibling) list.insertBefore(row, row.previousElementSibling);
      if (b.getAttribute('data-mv') === 'down' && row.nextElementSibling) list.insertBefore(row.nextElementSibling, row);
      b.focus();
    });
    var sv = mk('button', { type: 'button', 'class': 'pri' }, 'Salvar catálogo');
    sv.addEventListener('click', function () {
      var rows = Array.prototype.slice.call(list.querySelectorAll('.cat-row')); Sx.say('Salvando...', true);
      Promise.all(rows.map(function (row, i) {
        var id = row.getAttribute('data-id'), prev = docOf(id) || {}, o = { id: id, o: i * 10, h: isSuperRole() ? !row.querySelector('[data-k=h]').checked : C.isHidden(id), g: cleanCat(row.querySelector('[data-k=g]').value) || C.catOf(id), c: row.querySelector('[data-k=c]').value };
        ['t', 'a', 's'].forEach(function (k) { var v = row.querySelector('[data-k=' + k + ']').value.trim(); if (v) o[k] = v; });
        if (prev.k) o.k = prev.k; if (row.getAttribute('data-n') || prev.n) o.n = true;
        return saveCat(o);
      })).then(function () { Sx.say('Catálogo salvo.', true); }, function () { Sx.say('Não foi possível salvar. As regras do Firestore já foram publicadas?'); });
    });
    var r = mk('div', { 'class': 'row' }); r.appendChild(sv); Sx.body.appendChild(r); Sx.body.appendChild(Sx.msg);
  }

  function secCourses(acc) {
    var Sx = S.section(acc, 'cursos', 'Cursos novos', 'Criar e editar cursos livres', false);
    var box = mk('div', {}); Sx.body.appendChild(box);
    function draw() {
      box.innerHTML = '';
      var mineList = docs.filter(function (c) { return c.n; });
      if (!mineList.length) box.appendChild(mk('p', { 'class': 'sm muted' }, 'Nenhum curso novo ainda.'));
      mineList.forEach(function (c) {
        var row = mk('div', { 'class': 'row spread cat-row card' }); var t = mk('span', {}); t.appendChild(mk('b', {}, c.t || c.id)); t.appendChild(mk('span', { 'class': 'tag', style: 'margin-left:.5rem' }, c.h ? 'Oculto' : 'Visível')); row.appendChild(t);
        var r = mk('span', { 'class': 'row' }); r.appendChild(mk('a', { 'class': 'btn', href: '#/admin/curso/' + c.id }, 'Editar')); r.appendChild(mk('a', { 'class': 'btn', href: '#/t/' + c.id }, 'Pré-visualizar')); row.appendChild(r); box.appendChild(row);
      });
      var f1 = S.field('n-t', 'Título do novo curso', 'text', 'off', { maxlength: '80' }); f1.querySelector('input').removeAttribute('required');
      var f2 = S.field('n-i', 'Identificador (letras minúsculas, números e hífen)', 'text', 'off', { maxlength: '30' }); f2.querySelector('input').removeAttribute('required');
      var f3 = catField('n-g', ''); box.appendChild(f1); box.appendChild(f2); box.appendChild(f3);
      var b = mk('button', { type: 'button', 'class': 'pri' }, 'Criar curso');
      b.addEventListener('click', function () {
        var t = f1.querySelector('input').value.trim(), id = f2.querySelector('input').value.trim().toLowerCase();
        if (!t) { Sx.say('Informe o título.'); return; }
        if (!/^[a-z0-9-]{3,30}$/.test(id)) { Sx.say('Identificador inválido (3 a 30 caracteres: a-z, 0-9 e hífen).'); return; }
        if (C.ALL.some(function (x) { return x.id === id; })) { Sx.say('Já existe um curso com esse identificador.'); return; }
        var g = cleanCat(f3.querySelector('input').value); if (!g) { Sx.say('Informe a categoria (2 a 40 caracteres).'); return; }
        Sx.say('Criando...', true);
        L.F.setDoc(ref('courses', id), { j: JSON.stringify(blankCourse(id, t)), u: Date.now() }).then(function () {
          return saveCat({ id: id, n: true, h: true, g: g, t: t, o: (docs.length + 10) * 10, c: 'livre1', k: 'livre' });
        }).then(function () { location.hash = '#/admin/curso/' + id; }, function () { Sx.say('Não foi possível criar. As regras do Firestore já foram publicadas?'); });
      });
      var r = mk('div', { 'class': 'row' }); r.appendChild(b); box.appendChild(r); box.appendChild(Sx.msg);
    }
    draw();
  }

  function secStats(acc) {
    var Sx = S.section(acc, 'stats', 'Estatísticas', 'Números anônimos de uso', false), out = mk('div', {}); Sx.body.appendChild(out);
    Sx.body.appendChild(mk('p', { 'class': 'sm muted' }, 'Contadores sem identificação de pessoas: acessos à página do curso, inscrições, lições concluídas e conclusões. São indicativos, não auditoria.'));
    function load() {
      out.textContent = 'Carregando...'; var F = L.F, ids = ['g'].concat(C.ALL.map(function (t) { return 't_' + t.id; }));
      Promise.all(ids.map(function (id) { return F.getDoc(ref('stats', id)).then(function (d) { return d.exists() ? d.data() : {}; }, function () { return null; }); })).then(function (r) {
        if (r[0] === null) { out.textContent = 'Sem permissão de leitura. Publique as regras do Firestore.'; return; }
        var h = '<p><b>Contas criadas:</b> ' + (r[0].users || 0) + '</p><table class="rep"><tr><th>Curso</th><th>Acessos</th><th>Inscrições</th><th>Lições concluídas</th><th>Conclusões</th></tr>';
        C.ALL.forEach(function (t, i) { var s = r[i + 1] || {}, c = docOf(t.id) || {}, d = C.cache[t.id]; h += '<tr><td>' + esc(c.t || (d && d.o0 ? d.o0.title : (d && d.title)) || t.id) + '</td><td>' + (s.views || 0) + '</td><td>' + (s.enr || 0) + '</td><td>' + (s.units || 0) + '</td><td>' + (s.done || 0) + '</td></tr>'; });
        out.innerHTML = h + '</table>';
      });
    }
    var b = mk('button', { type: 'button' }, 'Atualizar'); b.addEventListener('click', load); var r = mk('div', { 'class': 'row' }); r.appendChild(b); Sx.body.appendChild(r);
    load();
  }

  function secUsers(acc) {
    var Sx = S.section(acc, 'usuarios', 'Usuários', 'Contas, inscrições, bloqueio' + (can('roles') ? ' e funções' : ''), false), out = mk('div', {}), blocked = {}, rows = [], roles = {};
    Sx.body.appendChild(mk('p', { 'class': 'sm muted' }, 'Mostra nome, e-mail, datas, cursos e lições concluídas. Anotações, respostas e fotos não são lidas. Bloquear impede a conta de ler e gravar dados no Cursário' + (can('roles') ? '. Em cada conta você também define a função administrativa' : '') + '; excluir o login ou redefinir senha continua sendo feito no console do Firebase (Authentication).'));
    var inv = mk('div', { 'class': 'card' }); inv.appendChild(mk('h3', {}, 'Adicionar usuário'));
    inv.appendChild(mk('p', { 'class': 'sm muted' }, 'Cria a conta com uma senha aleatória que ninguém vê e envia ao e-mail um link para a pessoa definir a própria senha. O nome e a foto ela preenche no primeiro acesso. Você continua conectado.'));
    var ie = S.field('u-new', 'E-mail da nova conta', 'email', 'off', { maxlength: '120' });
    inv.appendChild(ie); var ib = mk('button', { type: 'button', 'class': 'pri' }, 'Criar conta e enviar convite'); inv.appendChild(ib); var imsg = mk('p', { 'class': 'sm', role: 'status' }); inv.appendChild(imsg);
    function iSay(t, ok) { imsg.style.color = ok ? 'var(--ok)' : 'var(--bad)'; imsg.textContent = t; }
    function rnd() { var a = new Uint8Array(24); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return x.toString(16).padStart(2, '0'); }).join('') + 'Aa1!'; }
    ib.addEventListener('click', function () {
      var em = ie.querySelector('input').value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) || em.length > 120) { iSay('Informe um e-mail válido.'); return; }
      ib.disabled = true; iSay('Criando a conta...', true);
      var app2 = (L.M.getApps().filter(function (x) { return x.name === 'convite'; })[0]) || L.M.initializeApp(L.app.options, 'convite');
      var a2 = L.A.getAuth(app2);
      L.A.createUserWithEmailAndPassword(a2, em, rnd()).then(function () {
        return L.A.sendPasswordResetEmail(a2, em);
      }).then(function () {
        iSay('Conta criada. Enviamos para ' + em + ' o link para definir a senha. A pessoa aparece na lista depois do primeiro acesso.', true); ie.querySelector('input').value = '';
      }, function (e) {
        var c = e && e.code || '';
        iSay(c === 'auth/email-already-in-use' ? 'Já existe uma conta com esse e-mail.' : c === 'auth/invalid-email' ? 'E-mail inválido.' : c === 'auth/operation-not-allowed' ? 'Cadastro por e-mail e senha está desativado no Firebase.' : 'Não foi possível criar a conta. Tente novamente.');
      }).then(function () { return L.A.signOut(a2).catch(function () {}); }).then(function () { ib.disabled = false; });
    });
    Sx.body.appendChild(inv);
    var q = S.field('u-q', 'Buscar por nome ou e-mail', 'search', 'off', { maxlength: '60' }); q.querySelector('input').removeAttribute('required'); Sx.body.appendChild(q);
    Sx.body.appendChild(out);
    function fmt(t) { return t ? new Date(t).toLocaleDateString('pt-BR') : '-'; }
    function paint() {
      var term = q.querySelector('input').value.trim().toLowerCase();
      var list = rows.filter(function (r) { return !term || (r.n || '').toLowerCase().indexOf(term) >= 0 || (r.e || '').toLowerCase().indexOf(term) >= 0; });
      out.innerHTML = '<p class="sm"><b>' + rows.length + '</b> contas' + (term ? ' (' + list.length + ' na busca)' : '') + '.</p>';
      var t = mk('div', { 'class': 'u-list' });
      list.forEach(function (r) {
        var sm = {}; try { sm = JSON.parse(r.sm || '{}'); } catch (e) { sm = {}; }
        var cs = Object.keys(sm).map(function (id) { var c = docOf(id) || {}; var d = C.cache[id]; var tot = d ? d.modules.reduce(function (a2, m2) { return a2 + m2.units.length; }, 0) : 0; return esc(c.t || (d && d.o0 ? d.o0.title : (d && d.title)) || id) + ' (' + sm[id][0] + (tot ? '/' + tot : '') + ')'; });
        var isB = !!blocked[r.uid], self = r.uid === uid;
        var card = mk('div', { 'class': 'card u-row' });
        card.innerHTML = '<div class="row spread"><b>' + esc(r.n || '(sem nome)') + '</b><span class="tag">' + (isB ? 'Bloqueada' : 'Ativa') + (roles[r.uid] ? ' · ' + esc(ROLES[roles[r.uid]] || roles[r.uid]) : '') + (self ? ' · você' : '') + '</span></div><div class="sm muted">' + esc(r.e || 'e-mail ainda não registrado (aparece no próximo login da pessoa)') + '</div><div class="sm">Cadastro: ' + fmt(r.c) + ' · Último acesso: ' + fmt(r.la) + '</div><div class="sm">Cursos: ' + (cs.length ? cs.join(', ') : 'nenhum') + '</div>';
        if (!self && can('roles')) {
          var rw = mk('div', { 'class': 'row' }); rw.style.marginTop = '.5rem';
          var sel = mk('select', { 'aria-label': 'Função de ' + (r.n || r.uid) }); [['', 'Sem função administrativa']].concat(Object.keys(ROLES).map(function (k) { return [k, ROLES[k]]; })).forEach(function (o) { var op = mk('option', { value: o[0] }, o[1]); if ((roles[r.uid] || '') === o[0]) op.selected = true; sel.appendChild(op); });
          var sb = mk('button', { type: 'button' }, 'Salvar função'); rw.appendChild(sel); rw.appendChild(sb); card.appendChild(rw);
          sb.addEventListener('click', function () {
            var v = sel.value, cur = roles[r.uid] || '';
            if (v === cur) { Sx.say('Nenhuma mudança.', true); return; }
            var op = v ? L.F.setDoc(ref('admins', r.uid), { role: v, e: r.e || '', n: r.n || '', u: Date.now() }) : L.F.deleteDoc(ref('admins', r.uid));
            op.then(function () { if (v) roles[r.uid] = v; else delete roles[r.uid]; Sx.say(v ? 'Função definida: ' + ROLES[v] + '.' : 'Função removida.', true); paint(); }, function () { Sx.say('Não foi possível alterar a função. As regras do Firestore já foram publicadas?'); });
          });
        }
        if (!self && (can('roles') || !roles[r.uid])) {
          var b = mk('button', { type: 'button', 'class': isB ? '' : 'ghost' }, isB ? 'Desbloquear' : 'Bloquear'); b.style.marginTop = '.5rem'; b.setAttribute('aria-label', (isB ? 'Desbloquear ' : 'Bloquear ') + (r.n || r.uid));
          var armed = false;
          b.addEventListener('click', function () {
            if (!isB && !armed) { armed = true; b.textContent = 'Confirmar bloqueio'; setTimeout(function () { armed = false; if (b.isConnected) b.textContent = 'Bloquear'; }, 4000); return; }
            var op = isB ? L.F.deleteDoc(ref('blocked', r.uid)) : L.F.setDoc(ref('blocked', r.uid), { u: Date.now() });
            op.then(function () { if (isB) delete blocked[r.uid]; else blocked[r.uid] = 1; Sx.say(isB ? 'Conta desbloqueada.' : 'Conta bloqueada.', true); paint(); }, function () { Sx.say('Não foi possível alterar. As regras do Firestore já foram publicadas?'); });
          });
          card.appendChild(b);
        }
        t.appendChild(card);
      });
      out.appendChild(t);
    }
    function load() {
      out.textContent = 'Carregando...'; var F = L.F;
      Promise.all([F.getDocs(F.collectionGroup(L.db, 'profile')), F.getDocs(F.collection(L.db, 'blocked')), F.getDocs(F.collection(L.db, 'admins')).catch(function () { return null; })]).then(function (r) {
        rows = []; r[0].forEach(function (d) { var o = d.data(); o.uid = d.ref.parent.parent.id; rows.push(o); });
        rows.sort(function (x, y) { return (y.la || 0) - (x.la || 0); });
        blocked = {}; r[1].forEach(function (d) { blocked[d.id] = 1; });
        roles = {}; if (r[2]) r[2].forEach(function (d) { roles[d.id] = d.data().role; });
        paint();
      }, function () { out.textContent = 'Sem permissão de leitura. Publique as regras do Firestore.'; });
    }
    q.querySelector('input').addEventListener('input', paint);
    var b2 = mk('button', { type: 'button' }, 'Atualizar lista'); b2.addEventListener('click', load); var r2 = mk('div', { 'class': 'row' }); r2.appendChild(b2); Sx.body.appendChild(r2); Sx.body.appendChild(Sx.msg);
    Sx.d.addEventListener('toggle', function () { if (Sx.d.open && !rows.length) load(); });
  }

  /* ---------- editor de curso ---------- */
  function editor(id, setApp) {
    setApp('', true);
    var app = document.getElementById('app'), root = mk('div', { 'class': 'adm ed' }); app.appendChild(root);
    root.textContent = 'Carregando curso...';
    L.F.getDoc(ref('courses', id)).then(function (d) {
      var m; try { m = d.exists() ? JSON.parse(d.data().j) : null; } catch (e) { m = null; }
      if (!m) { root.textContent = 'Curso não encontrado.'; return; }
      m.id = id; paint(m, root, id);
    }, function () { root.textContent = 'Sem permissão para ler o curso.'; });
  }
  function setPath(m, path, val) { var p = path.split('.'), o = m; for (var i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = val; }
  function paint(m, root, id) {
    var cat = docOf(id) || {}, keepY = window.scrollY;
    function inp(path, label, val, o) { o = o || {}; return '<div class="field"><label for="f-' + path + '">' + label + '</label>' + (o.area ? '<textarea id="f-' + path + '" data-p="' + path + '" rows="' + o.area + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + '>' + esc(val) + '</textarea>' : '<input id="f-' + path + '" data-p="' + path + '" type="' + (o.type || 'text') + '" value="' + esc(val) + '"' + (o.max ? ' maxlength="' + o.max + '"' : '') + '>') + '</div>'; }
    function body() {
      var h = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/admin">Administração</a> / Editar curso</div><h1>' + esc(m.title || id) + '</h1>';
      h += '<p class="sm muted">' + (cat.h ? 'Oculto: só aparece para quem gerencia cursos (pré-visualização). ' + (isSuperRole() ? 'Publique para liberar aos usuários.' : 'O super admin libera o curso para os usuários.') : 'Visível no catálogo para os usuários.') + '</p><div class="row bar-top"><button type="button" class="pri" data-act="save">Salvar rascunho</button>' + (isSuperRole() ? '<button type="button" data-act="publish">' + (cat.h ? 'Publicar' : 'Salvar e manter publicado') + '</button>' : '') + '<a class="btn" href="#/t/' + id + '">Pré-visualizar</a><button type="button" class="ghost" data-act="export">Exportar JSON</button><button type="button" class="ghost" data-act="import">Importar JSON</button><input type="file" accept="application/json" hidden id="imp"></div><p class="sm" role="status" aria-live="polite" id="ed-m" style="min-height:1.3em"></p>';
      h += '<div class="card">' + inp('title', 'Título', m.title, { max: 80 }) + inp('short', 'Nome curto (menu)', m.short || '', { max: 20 }) + inp('subtitle', 'Subtítulo', m.subtitle || '', { max: 200 }) + inp('about', 'Sobre o curso (página inicial)', m.about || '', { area: 3 }) + inp('pass', 'Nota mínima do simulado (%)', m.pass || 70, { type: 'number' }) + '<div class="field"><label for="f-cat">Categoria</label><input id="f-cat" type="text" list="f-cat-l" maxlength="40" autocomplete="off" value="' + esc(C.catOf(id)) + '" placeholder="Escolha uma existente ou digite uma nova"><datalist id="f-cat-l">' + C.categories().map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist><p class="sm muted">Escolha uma categoria existente ou digite um nome novo para criá-la.</p></div></div>';
      m.modules.forEach(function (mo, i) {
        h += '<div class="card ed-mod"><div class="row spread"><h2 style="margin:0">Capítulo ' + (i + 1) + '</h2><span class="row"><button type="button" class="ghost sm" data-act="mup" data-i="' + i + '" aria-label="Subir capítulo ' + (i + 1) + '">↑</button><button type="button" class="ghost sm" data-act="mdn" data-i="' + i + '" aria-label="Descer capítulo ' + (i + 1) + '">↓</button><button type="button" class="ghost sm" data-act="mdel" data-i="' + i + '">Remover</button></span></div>' + inp('modules.' + i + '.title', 'Título do capítulo', mo.title, { max: 80 }) + inp('modules.' + i + '.summary', 'Resumo', mo.summary || '', { max: 200 });
        mo.units.forEach(function (u, j) {
          var p = 'modules.' + i + '.units.' + j;
          h += '<details class="sec ed-u"><summary><span>Lição ' + (j + 1) + ': ' + esc(u.title || 'sem título') + '</span><span class="sm muted hint">' + (u.qs || []).length + ' questões</span></summary><div class="sec-b">' + inp(p + '.title', 'Título da lição', u.title, { max: 80 }) + inp(p + '.minutes', 'Minutos de leitura', u.minutes, { type: 'number' }) +
            inp(p + '.text', 'Conteúdo', u.text, { area: 10, ph: 'Parágrafos separados por linha em branco. "## Título", "- item", "1. item", **negrito**, `código`, [texto](https://...)' }) + inp(p + '.src', 'Fontes (uma por linha: Título | https://...)', u.src || '', { area: 3 });
          (u.qs || []).forEach(function (q, k) {
            var pq = p + '.qs.' + k;
            h += '<fieldset class="ed-q"><legend>Questão ' + (k + 1) + '</legend>' + inp(pq + '.q', 'Enunciado', q.q, { area: 2 });
            q.o.forEach(function (t, z) { h += '<div class="opt-row"><input type="radio" name="c-' + i + '-' + j + '-' + k + '" data-ans="' + pq + '.a" value="' + z + '"' + (q.a === z ? ' checked' : '') + ' aria-label="Alternativa ' + (z + 1) + ' é a correta"><input type="text" data-p="' + pq + '.o.' + z + '" value="' + esc(t) + '" aria-label="Alternativa ' + (z + 1) + '" placeholder="Alternativa ' + (z + 1) + '"></div>'; });
            h += inp(pq + '.e', 'Explicação (aparece após responder)', q.e || '', { area: 2 }) + '<button type="button" class="ghost sm" data-act="qdel" data-i="' + i + '" data-j="' + j + '" data-k="' + k + '">Remover questão</button></fieldset>';
          });
          h += '<div class="row"><button type="button" class="sm" data-act="qadd" data-i="' + i + '" data-j="' + j + '">Adicionar questão</button><button type="button" class="ghost sm" data-act="udel" data-i="' + i + '" data-j="' + j + '">Remover lição</button></div></div></details>';
        });
        h += '<div class="row"><button type="button" class="sm" data-act="uadd" data-i="' + i + '">Adicionar lição</button></div></div>';
      });
      return h + '<div class="row"><button type="button" data-act="madd">Adicionar capítulo</button></div>';
    }
    var opened = Array.prototype.map.call(root.querySelectorAll('details.ed-u[open]'), function (d, ix) { return d.querySelector('summary span').textContent; });
    root.innerHTML = body();
    Array.prototype.forEach.call(root.querySelectorAll('details.ed-u'), function (d) { if (opened.indexOf(d.querySelector('summary span').textContent) >= 0) d.setAttribute('open', ''); });
    window.scrollTo(0, keepY);
    function say(t, ok) { var e = document.getElementById('ed-m'); if (e) { e.style.color = ok ? 'var(--ok)' : 'var(--bad)'; e.textContent = t || ''; } }
    function persist(publish) {
      var errs = problems(m);
      if (publish && errs.length) { say('Antes de publicar: ' + errs.slice(0, 3).join(' ') + (errs.length > 3 ? ' (e mais ' + (errs.length - 3) + ')' : '')); return; }
      var j = JSON.stringify(m); if (j.length > 900000) { say('O curso passou do limite de tamanho. Divida em cursos menores.'); return; }
      say('Salvando...', true);
      L.F.setDoc(ref('courses', id), { j: j, u: Date.now() }).then(function () {
        var gi = document.getElementById('f-cat'), gv = cleanCat(gi ? gi.value : '') || C.catOf(id);
        var o = { id: id, n: true, g: gv, h: publish && isSuperRole() ? false : (cat.h !== false), t: m.title, o: cat.o != null ? cat.o : 9999, c: cat.c || 'livre1', k: 'livre' };
        if (m.short) o.a = m.short; if (m.subtitle) o.s = m.subtitle; return saveCat(o);
      }).then(function () { cat = docOf(id) || cat; delete C.cache[id]; if (publish) paint(m, root, id); say(publish ? 'Curso publicado.' : 'Rascunho salvo.', true); }, function () { say('Não foi possível salvar. As regras do Firestore já foram publicadas?'); });
    }
    root.oninput = function (e) {
      var t = e.target, p = t.getAttribute && t.getAttribute('data-p'); if (!p) return;
      setPath(m, p, t.type === 'number' ? (+t.value || 0) : t.value);
    };
    root.onchange = function (e) { var t = e.target, p = t.getAttribute && t.getAttribute('data-ans'); if (p) setPath(m, p, +t.value); if (t.id === 'imp' && t.files[0]) { var rd = new FileReader(); rd.onload = function () { try { var n = JSON.parse(rd.result); if (!n || !Array.isArray(n.modules)) throw new Error('x'); n.id = id; m = n; paint(m, root, id); say('JSON importado. Revise e salve.', true); } catch (er) { say('Arquivo inválido: use um JSON exportado por este editor.'); } }; rd.readAsText(t.files[0]); } };
    root.onclick = function (e) {
      var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
      var a = b.getAttribute('data-act'), i = +b.getAttribute('data-i'), j = +b.getAttribute('data-j'), k = +b.getAttribute('data-k');
      function mv(arr, x, d) { var y = x + d; if (y < 0 || y >= arr.length) return; var t = arr[x]; arr[x] = arr[y]; arr[y] = t; }
      if (a === 'save') return persist(false);
      if (a === 'publish') return persist(true);
      if (a === 'export') { var bl = new Blob([JSON.stringify(m, null, 1)], { type: 'application/json' }), u = URL.createObjectURL(bl), l = document.createElement('a'); l.href = u; l.download = id + '.json'; l.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); return; }
      if (a === 'import') return document.getElementById('imp').click();
      if (a === 'madd') m.modules.push({ title: 'Capítulo ' + (m.modules.length + 1), summary: '', units: [{ title: 'Lição 1', minutes: 5, text: '', src: '', qs: [] }] });
      if (a === 'mdel') { if (m.modules.length < 2) { say('O curso precisa de ao menos um capítulo.'); return; } m.modules.splice(i, 1); }
      if (a === 'mup') mv(m.modules, i, -1); if (a === 'mdn') mv(m.modules, i, 1);
      if (a === 'uadd') m.modules[i].units.push({ title: 'Lição ' + (m.modules[i].units.length + 1), minutes: 5, text: '', src: '', qs: [] });
      if (a === 'udel') { if (m.modules[i].units.length < 2) { say('O capítulo precisa de ao menos uma lição.'); return; } m.modules[i].units.splice(j, 1); }
      if (a === 'qadd') { var u2 = m.modules[i].units[j]; (u2.qs = u2.qs || []).push({ q: '', o: ['', '', '', ''], a: 0, e: '' }); }
      if (a === 'qdel') m.modules[i].units[j].qs.splice(k, 1);
      paint(m, root, id);
    };
  }
})();
