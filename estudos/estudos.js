/* Plataforma de estudos: lições, verificação de conhecimento, simulado e relatório.
   Tudo roda no navegador. O progresso fica em localStorage (chave estudos:v1). */
(function () {
  'use strict';

  var BASE = [
    /* g = categoria padrão; dh = restrito por padrão (só quem gerencia cursos vê, até o super admin liberar); cv = capa padrão */
    { id: 'trt23', file: 'data/trt23.json', g: 'Concursos públicos', dh: true },
    { id: 'ccna', file: 'data/ccna.json', g: 'Certificações de TI', dh: true },
    { id: 'az900', file: 'data/az900.json', g: 'Certificações de TI', dh: true },
    { id: 'az104', file: 'data/az104.json', g: 'Certificações de TI', dh: true },
    { id: 'ingles', file: 'data/ingles.json', g: 'Idiomas', dh: true },
    { id: 'seguranca-digital', nm: 'Segurança digital', file: 'data/seguranca-digital.json', g: 'Segurança e cidadania digital', cv: 'livre5' },
    { id: 'lgpd-cidadao', nm: 'LGPD', file: 'data/lgpd-cidadao.json', g: 'Segurança e cidadania digital', cv: 'livre6' },
    { id: 'educacao-financeira', nm: 'Educação financeira', file: 'data/educacao-financeira.json', g: 'Finanças e negócios', cv: 'livre7' },
    { id: 'empreendedorismo-mei', nm: 'Empreendedorismo e MEI', file: 'data/empreendedorismo-mei.json', g: 'Finanças e negócios', cv: 'livre9' },
    { id: 'python-intro', nm: 'Python', file: 'data/python-intro.json', g: 'Programação e dados', cv: 'livre8' }
  ];
  function baseOf(id) { return BASE.filter(function (b) { return b.id === id; })[0]; }
  function catOf(id) { var c = CAT[id], b = baseOf(id); return (c && c.g) || (b && b.g) || 'Outros cursos'; }
  function isHidden(id) { var t = ALL.filter(function (x) { return x.id === id; })[0]; return !!(t && t.h); }
  function canSeeHidden() { return !!(window.Admin && window.Admin.can && window.Admin.can('courses')); }
  function categories(vis) { var seen = {}, out = []; (vis ? TRACKS : ALL).forEach(function (t) { var g = catOf(t.id); if (!seen[g]) { seen[g] = 1; out.push(g); } }); return out; }
  /* TRACKS = cursos listados; ALL = todos (inclui ocultos e rascunhos); CAT = ajustes do catálogo (Firestore) */
  var TRACKS = BASE.slice(), ALL = BASE.slice(), CAT = {};
  var COVERS = ['trt23', 'ccna', 'az900', 'az104', 'ingles', 'livre1', 'livre2', 'livre3', 'livre4', 'livre5', 'livre6', 'livre7', 'livre8', 'livre9'];
  function over(d) { d.cat = catOf(d.id); var c = CAT[d.id]; if (!c) return d; if (!d.o0) d.o0 = { title: d.title, subtitle: d.subtitle, kind: d.kind, short: d.short }; d.title = c.t || d.o0.title; d.subtitle = c.s != null && c.s !== '' ? c.s : d.o0.subtitle; d.kind = c.k || d.o0.kind; d.short = c.a || d.o0.short; return d; }
  function applyCatalog(docs) {
    CAT = {}; (docs || []).forEach(function (c) { CAT[c.id] = c; });
    var all = BASE.map(function (t, i) { return { id: t.id, file: t.file, i: i }; });
    (docs || []).forEach(function (c) { if (c.n && /^[a-z0-9-]{3,30}$/.test(c.id) && !all.some(function (x) { return x.id === c.id; })) all.push({ id: c.id, remote: true, i: all.length }); });
    all.forEach(function (t) { var c = CAT[t.id]; t.o = c && typeof c.o === 'number' ? c.o : t.i * 10; t.h = c && typeof c.h === 'boolean' ? c.h : !!(baseOf(t.id) && baseOf(t.id).dh); });
    all.sort(function (a, b) { return a.o - b.o; });
    ALL.length = 0; Array.prototype.push.apply(ALL, all);
    TRACKS.length = 0; var mgr = canSeeHidden(); all.forEach(function (t) { if (!t.h || mgr) TRACKS.push(t); });
    Object.keys(cache).forEach(function (k) { if (cache[k]) over(cache[k]); });
  }
  /* inscrições: ficam na conta (pseudo-trilha _g); quem já tem progresso num curso conta como inscrito */
  function genr() { var g = ts('_g'); if (!g.enr) g.enr = {}; return g.enr; }
  function hasProgress(id) { var s = load().tracks[id]; return !!(s && (Object.keys(s.done || {}).length || Object.keys(s.att || {}).length || (s.sims || []).length)); }
  function enrolled(id) { var e = genr()[id]; return e ? e.e === 1 : hasProgress(id); }
  function enroll(id, on) { genr()[id] = { e: on ? 1 : 0, t: Date.now() }; save(); if (on) stat('t_' + id, 'enr'); }
  function mine() { return TRACKS.filter(function (t) { return enrolled(t.id); }); }
  function stat(doc, key) { try { if (window.Admin) window.Admin.count(doc, key); } catch (e) { /* estatística é opcional */ } }
  var KEY = 'estudos:v1', VER = '20261226j';
  var cache = {};     // id -> track json (ou null se indisponível)
  var meta = {};      // id -> índices (unidades, questões)
  var app = document.getElementById('app');
  var run = null;     // sessão de prova em andamento
  var curTrack = null, curH = [];  // trilha e rota atuais (para a linha do tempo)
  var PASS_CHAP = 70, CHAP_Q = 15;

  /* ---------- utilidades ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pct(n, d) { return d ? Math.round(100 * n / d) : 0; }
  function fmtTime(s) { s = Math.max(0, Math.round(s)); var m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  function fmtDate(t) { var d = new Date(t); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  var OK_TAGS = 'p h4 ul ol li b i em strong code pre br table thead tbody tr th td a div span svg g rect text line path circle ellipse defs marker polygon polyline tspan'.split(' ');
  var OK_ATTR = 'class href cx cy d fill font-family font-size font-weight height id marker-end markerHeight markerWidth orient r refX refY rx ry stroke stroke-dasharray stroke-linecap stroke-linejoin stroke-width text-anchor transform viewBox role aria-label width x y x1 y1 x2 y2 points markerUnits colspan rowspan lang'.split(' ');
  var DROP = 'script style iframe object embed img link meta form input button textarea select video audio'.split(' ');
  function clean(node) {
    Array.prototype.slice.call(node.childNodes).forEach(function (ch) {
      if (ch.nodeType === 3) return;
      if (ch.nodeType !== 1) { node.removeChild(ch); return; }
      var tag = ch.localName.toLowerCase();
      if (DROP.indexOf(tag) >= 0) { node.removeChild(ch); return; }
      if (OK_TAGS.indexOf(tag) < 0) { clean(ch); while (ch.firstChild) node.insertBefore(ch.firstChild, ch); node.removeChild(ch); return; }
      Array.prototype.slice.call(ch.attributes).forEach(function (a) {
        var n = a.name;
        if (OK_ATTR.indexOf(n) < 0 && OK_ATTR.indexOf(n.toLowerCase()) < 0) { ch.removeAttribute(n); return; }
        if (n === 'href') {
          if (!/^https:\/\//i.test(a.value)) ch.removeAttribute(n); else { ch.setAttribute('rel', 'noopener noreferrer'); ch.setAttribute('target', '_blank'); }
        }
      });
      if ((tag === 'pre' || (tag === 'table' && !(ch.closest && ch.closest('.fig')))) && !ch.hasAttribute('tabindex')) { ch.setAttribute('tabindex', '0'); }
      if (tag === 'div' && ch.getAttribute('class') === 'fig') { ch.setAttribute('tabindex', '0'); ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'Figura'); }
      clean(ch);
    });
  }
  function safe(html) {
    var doc = new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html');
    clean(doc.body);
    return doc.body.innerHTML;
  }

  /* ---------- armazenamento ---------- */
  var mem = null;
  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { mem = {}; }
    if (!mem.tracks) mem.tracks = {};
    return mem;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* armazenamento indisponível */ } if (window.Extras) window.Extras.afterSave(); if (window.Sync && window.Sync.dirty) window.Sync.dirty(); }
  window.EstudosStore = { get: function () { return load(); }, replace: function (m) { mem = m; try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* sem armazenamento */ } if (!run) route(); } };
  function ts(id) {
    var s = load();
    if (!s.tracks[id]) s.tracks[id] = { done: {}, att: {}, sims: [], chap: {}, labs: {} };
    if (!s.tracks[id].labs) s.tracks[id].labs = {};
    if (!s.tracks[id].chap) s.tracks[id].chap = {};
    return s.tracks[id];
  }
  function record(id, q, ok, mode, ms) {
    var t = ts(id), a = t.att[q.id] || (t.att[q.id] = { n: 0, c: 0, lo: 0, t: 0, h: [] });
    a.n++; if (ok) a.c++; a.lo = ok ? 1 : 0; a.t = Date.now(); a.h.push(ok ? 1 : 0); if (a.h.length > 6) a.h.shift();
    if (ms) a.ms = Math.round(ms);
    if (window.Extras) window.Extras.onAnswer(id, q, ok);
  }

  /* ---------- dados ---------- */
  function fetchTrack(id) {
    if (id in cache) return Promise.resolve(cache[id]);
    var f = ALL.filter(function (t) { return t.id === id; })[0];
    if (!f) return Promise.resolve(null);
    if (f.remote) return (window.Admin ? window.Admin.fetchCourse(id) : Promise.resolve(null)).then(function (d) { if (!d) { cache[id] = null; return null; } d.x = d.x || {}; cache[id] = over(d); index(d); return d; }, function () { cache[id] = null; return null; });
    return fetch(f.file + '?v=' + VER).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      return fetch('data/meta-' + id + '.json?v=' + VER).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (x) {
        d.x = x || {};
        return fetch('data/labs-' + id + '.json?v=' + VER).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (lb) {
          if (lb && lb.length) d.labs = lb; cache[id] = over(d); index(d); return d;
        });
      });
    }).catch(function () { cache[id] = null; return null; });
  }
  function index(d) {
    var m = { units: {}, order: [], qs: {}, byUnit: {}, byMod: {}, modOf: {} };
    d.modules.forEach(function (mod) {
      m.byMod[mod.id] = [];
      mod.units.forEach(function (u) { m.units[u.id] = u; m.modOf[u.id] = mod.id; m.order.push(u.id); m.byUnit[u.id] = []; });
    });
    d.questions.forEach(function (q) {
      m.qs[q.id] = q; if (m.byUnit[q.unit]) m.byUnit[q.unit].push(q); if (m.byMod[q.module]) m.byMod[q.module].push(q);
    });
    meta[d.id] = m;
  }
  function loadAll() { return Promise.all(TRACKS.map(function (t) { return fetchTrack(t.id); })).then(function (a) { return a.filter(Boolean); }); }
  function allTracks() { return loadAll().then(function (a) { return a.filter(function (d) { return enrolled(d.id); }); }); }

  /* ---------- estatísticas ---------- */
  function modStats(d) {
    var t = ts(d.id), m = meta[d.id];
    return d.modules.map(function (mod) {
      var qs = m.byMod[mod.id], seen = 0, ok = 0, n = 0, c = 0;
      qs.forEach(function (q) { var a = t.att[q.id]; if (a) { seen++; ok += a.lo; n += a.n; c += a.c; } });
      var units = mod.units.length, done = mod.units.filter(function (u) { return t.done[u.id]; }).length;
      var acc = seen ? pct(ok, seen) : null;
      var cls = seen < 3 ? 'none' : (acc >= 80 ? 'ok' : (acc >= 60 ? 'warn' : 'bad'));
      return { mod: mod, total: qs.length, seen: seen, acc: acc, cls: cls, units: units, done: done, attempts: n, correct: c };
    });
  }
  var LABEL = { ok: 'Forte', warn: 'Atenção', bad: 'Reforçar', none: 'Poucos dados' };
  function trackSummary(d) {
    var t = ts(d.id), m = meta[d.id], tot = m.order.length, done = m.order.filter(function (u) { return t.done[u]; }).length;
    var seen = 0, ok = 0; d.questions.forEach(function (q) { var a = t.att[q.id]; if (a) { seen++; ok += a.lo; } });
    var last = t.sims.length ? t.sims[t.sims.length - 1] : null;
    return { units: tot, done: done, qs: d.questions.length, seen: seen, acc: seen ? pct(ok, seen) : null, last: last, sims: t.sims.length };
  }
  function weakUnits(d, limit) {
    var t = ts(d.id), m = meta[d.id], out = [];
    m.order.forEach(function (uid) {
      var qs = m.byUnit[uid], miss = 0, seen = 0;
      qs.forEach(function (q) { var a = t.att[q.id]; if (a) { seen++; if (!a.lo) miss++; } });
      if (miss) out.push({ uid: uid, miss: miss, seen: seen, total: qs.length });
    });
    out.sort(function (a, b) { return b.miss - a.miss || (b.miss / b.seen) - (a.miss / a.seen); });
    return out.slice(0, limit || 10);
  }

  /* ---------- roteamento ---------- */
  function route() {
    document.body.classList.remove('inrun');
    var h = (location.hash || '#/').replace(/^#/, '').split('#')[0].split('/').filter(Boolean).map(decodeURIComponent);
    if (run) { if (run.timer) clearInterval(run.timer); run = null; }
    nav(h); curTrack = null; curH = h;
    if (!h.length) return viewHome();
    if (h[0] === 'relatorio') return viewGlobalReport();
    if (h[0] === 'cursos') return viewCatalog(h[1] || '');
    if (h[0] === 'admin') { if (window.Admin && window.Admin.isAdmin()) return window.Admin.view(h, setApp); return viewHome(); }
    if (h[0] === 'conta') { if (window.Sync && window.Sync.user && window.Sync.viewAccount) return window.Sync.viewAccount(setApp); return viewHome(); }
    if (window.Extras && h[0] !== 't' && window.Extras.route(h)) return;
    if (h[0] === 't' && h[1]) {
      return fetchTrack(h[1]).then(function (d) {
        if (!d) return setApp('<p class="empty">Esta trilha ainda não está disponível.</p><p><a href="#/">Voltar</a></p>');
        var sub = h[2]; curTrack = d;
        if (!sub) return viewIntro(d);
        if (sub !== 'fontes' && !enrolled(d.id) && !(window.Admin && window.Admin.can('courses'))) { location.replace('#/t/' + d.id); return; }
        if (sub === 'links') return viewLinks(d);
        if (sub === 'lab') return viewLab(d, h[3]);
        if (sub === 'm' && h[3]) return viewChapter(d, h[3]);
        if (sub === 'prova' && h[3]) return startChapterExam(d, h[3]);
        if (sub === 'u' && h[3]) return viewUnit(d, h[3]);
        if (sub === 'quiz' && h[3]) return viewQuiz(d, h[3]);
        if (sub === 'sim') return viewSimSetup(d);
        if (sub === 'reforco') return startReinforce(d);
        if (sub === 'erros') return startErrors(d);
        if (sub === 'relatorio') return viewReport(d);
        if (sub === 'fontes') return viewSources(d);
        if (window.Extras && window.Extras.trackRoute(d, sub)) return;
        viewIntro(d);
      });
    }
    viewHome();
  }
  function setApp(html, focus) {
    var shell = curTrack && !focus;
    app.className = shell ? 'wide' : '';
    if (shell) {
      app.innerHTML = '<div class="course">' + sidebar(curTrack) + '<div class="content"><button type="button" class="side-toggle noprint" id="stg" aria-expanded="false" aria-controls="side">Conteúdo do curso</button>' + html + '</div></div><div class="scrim" id="scrim"></div>';
      var side = document.getElementById('side'), tg = document.getElementById('stg');
      function shut() { side.classList.remove('open'); document.body.classList.remove('lock'); tg.setAttribute('aria-expanded', 'false'); }
      tg.addEventListener('click', function () { var o = side.classList.toggle('open'); document.body.classList.toggle('lock', o); tg.setAttribute('aria-expanded', o ? 'true' : 'false'); });
      document.getElementById('scrim').addEventListener('click', shut);
      side.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) shut(); });
      var on = side.querySelector('[aria-current]'); if (on && side.scrollTo) side.scrollTop = Math.max(0, on.offsetTop - 120);
    } else { app.innerHTML = html; document.body.classList.remove('lock'); }
    window.scrollTo(0, 0); app.focus({ preventScroll: true });
    /* transição suave: só o conteúdo anima; a barra lateral do curso permanece estável */
    var pg = app.querySelector('.content') || app; pg.classList.remove('pg-in'); void pg.offsetWidth; pg.classList.add('pg-in');
    vigOff();
  }
  function nav(h) {
    var el = document.getElementById('topnav'); if (!el) return;
    el.innerHTML = mine().map(function (t) {
      var d = cache[t.id]; var title = d ? d.short || d.title : t.id;
      return '<a href="#/t/' + t.id + '"' + (h[0] === 't' && h[1] === t.id ? ' class="on"' : '') + '>' + esc(navName(t.id, title)) + '</a>';
    }).join('') + '<a href="#/cursos"' + (h[0] === 'cursos' ? ' class="on"' : '') + '>Catálogo</a><a href="#/relatorio"' + (h[0] === 'relatorio' ? ' class="on"' : '') + '>Relatório geral</a>' + (window.Admin && window.Admin.isAdmin() ? '<a href="#/admin"' + (h[0] === 'admin' ? ' class="on"' : '') + '>Admin</a>' : '');
  }
  /* banners gerados (WebP 16:9) têm prioridade sobre as capas em SVG quando existem */
  var BANNERS = ['az900', 'az104', 'ccna', 'trt23', 'seguranca-digital', 'ingles', 'lgpd-cidadao', 'educacao-financeira', 'python-intro', 'empreendedorismo-mei'];
  function coverUrl(id) { var c = CAT[id], k = c && c.c; if (BANNERS.indexOf(id) >= 0) return 'img/banners/' + id + '.webp?v=' + VER; if (COVERS.indexOf(k) < 0) k = (baseOf(id) && baseOf(id).cv) || (COVERS.indexOf(id) >= 0 ? id : 'livre1'); return 'img/capas/' + k + '.svg?v=' + VER; }
  function navName(id, title) { var c = CAT[id]; if (c && c.a) return c.a; return { trt23: 'TRT-23', ccna: 'CCNA', az900: 'AZ-900', az104: 'AZ-104', ingles: 'Inglês' }[id] || (baseOf(id) && baseOf(id).nm) || (cache[id] && (cache[id].short || cache[id].title)) || title || id; }

  /* ---------- telas ---------- */
  function cardMine(d) {
    var s = trackSummary(d);
    return '<a class="card" href="#/t/' + d.id + '"><img class="cover" src="' + coverUrl(d.id) + '" alt="" width="640" height="360" loading="lazy" onerror="this.remove()"><span class="tag">' + esc(kindName(d.kind)) + '</span>' + (isHidden(d.id) ? ' <span class="tag" title="Visível só para quem gerencia cursos">Oculto</span>' : '') + '<h3 style="margin-top:.6rem">' + esc(d.title) + '</h3>' +
      '<p class="muted sm">' + esc(d.subtitle || '') + '</p>' +
      '<div class="bar" aria-hidden="true"><i style="width:' + pct(s.done, s.units) + '%"></i></div>' +
      '<p class="sm muted" style="margin:.4rem 0 0">' + s.done + ' de ' + s.units + ' unidades concluídas<br>' + s.qs + ' questões no banco' +
      (s.acc != null ? '<br>Acerto atual: <b>' + s.acc + '%</b>' : '') + (s.last ? '<br>Último simulado: <b>' + pct(s.last.correct, s.last.n) + '%</b>' : '') + '</p></a>';
  }
  function cardOpen(d) {
    var s = trackSummary(d), mins = d.modules.reduce(function (a, mod) { return a + chapMinutes(mod); }, 0);
    return '<div class="card"><img class="cover" src="' + coverUrl(d.id) + '" alt="" width="640" height="360" loading="lazy" onerror="this.remove()"><span class="tag">' + esc(kindName(d.kind)) + '</span>' + (isHidden(d.id) ? ' <span class="tag" title="Visível só para quem gerencia cursos">Oculto</span>' : '') + '<h3 style="margin-top:.6rem">' + esc(d.title) + '</h3>' +
      '<p class="muted sm">' + esc(d.subtitle || '') + '</p><p class="sm muted" style="margin:.2rem 0 .7rem">' + d.modules.length + ' capítulos · ' + s.units + ' lições' + (mins ? ' · cerca de ' + fmtMin(mins) : '') + '</p>' +
      '<div class="row"><button type="button" class="pri" data-enr="' + esc(d.id) + '">Inscrever-se</button><a class="btn" href="#/t/' + d.id + '">Ver detalhes</a></div></div>';
  }
  function catalogHtml(list, withHead) {
    var open = list.filter(function (d) { return !enrolled(d.id); });
    var h = (withHead ? '<h2 id="catalogo">Cursos disponíveis</h2>' : '');
    if (!open.length) return h + '<p class="empty">' + (list.length ? 'Você já está inscrito em todos os cursos disponíveis.' : 'Nenhum curso disponível no momento.') + '</p>';
    var groups = [], idx = {};
    open.forEach(function (d) { var g = d.cat || catOf(d.id); if (idx[g] == null) { idx[g] = groups.length; groups.push({ g: g, l: [] }); } groups[idx[g]].l.push(d); });
    return h + groups.map(function (x) {
      return '<section class="cat-group" aria-label="' + esc(x.g) + '"><h3 class="cat-h">' + esc(x.g) + '</h3><div class="grid">' + x.l.map(cardOpen).join('') + '</div></section>';
    }).join('');
  }
  function slug(g) { return String(g).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function cardCat(d) {
    var s = trackSummary(d), mins = d.modules.reduce(function (a, mod) { return a + chapMinutes(mod); }, 0), on = enrolled(d.id);
    return '<div class="card"><img class="cover" src="' + coverUrl(d.id) + '" alt="" width="640" height="360" loading="lazy" onerror="this.remove()"><span class="tag">' + esc(kindName(d.kind)) + '</span>' + (isHidden(d.id) ? ' <span class="tag" title="Visível só para quem gerencia cursos">Oculto</span>' : '') + (on ? ' <span class="tag">Inscrito</span>' : '') + '<h3 style="margin-top:.6rem">' + esc(d.title) + '</h3>' +
      '<p class="muted sm">' + esc(d.subtitle || '') + '</p><p class="sm muted" style="margin:.2rem 0 .7rem">' + d.modules.length + ' capítulos · ' + s.units + ' lições' + (mins ? ' · cerca de ' + fmtMin(mins) : '') + '</p>' +
      '<div class="row">' + (on ? '<a class="btn pri" href="#/t/' + d.id + '">Abrir curso</a>' : '<button type="button" class="pri" data-enr="' + esc(d.id) + '">Inscrever-se</button><a class="btn" href="#/t/' + d.id + '">Ver detalhes</a>') + '</div></div>';
  }
  /* catálogo: categorias, busca e filtro por tipo; a home mostra só um atalho */
  function viewCatalog(sel) {
    loadAll().then(function (list) {
      nav(['cursos']);
      var cats = []; list.forEach(function (d) { var g = d.cat || catOf(d.id); if (cats.indexOf(g) < 0) cats.push(g); });
      var cur = ''; cats.forEach(function (g) { if (slug(g) === sel) cur = g; });
      var kinds = []; list.forEach(function (d) { if (kinds.indexOf(d.kind) < 0) kinds.push(d.kind); });
      var html = '<div class="crumbs"><a href="#/">Cursário</a> / Catálogo' + (cur ? ' / ' + esc(cur) : '') + '</div><h1>' + (cur ? esc(cur) : 'Catálogo de cursos') + '</h1>' +
        '<p class="muted">Escolha uma categoria, busque pelo nome ou filtre por tipo. Inscreva-se para o curso passar a aparecer em Meus cursos, com progresso, relatório e simulados. Você pode cancelar a inscrição sem perder o progresso.</p>' +
        '<nav class="chips" aria-label="Categorias"><a class="chip' + (cur ? '' : ' on') + '" href="#/cursos"' + (cur ? '' : ' aria-current="page"') + '>Todas</a>' + cats.map(function (g) { var on = g === cur; return '<a class="chip' + (on ? ' on' : '') + '" href="#/cursos/' + slug(g) + '"' + (on ? ' aria-current="page"' : '') + '>' + esc(g) + '</a>'; }).join('') + '</nav>' +
        '<div class="row cat-filters"><div class="field"><label for="cq">Buscar</label><input id="cq" type="search" autocomplete="off" placeholder="Nome ou assunto do curso"></div><div class="field"><label for="ck">Tipo</label><select id="ck"><option value="">Todos</option>' + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(kindName(k)) + '</option>'; }).join('') + '</select></div></div>' +
        '<p id="cn" class="sm muted" role="status" aria-live="polite"></p><div id="cl"></div><p><a href="#/">Voltar para Meus cursos</a></p>';
      setApp(html);
      var q = document.getElementById('cq'), k = document.getElementById('ck'), box = document.getElementById('cl'), cnt = document.getElementById('cn');
      function paint() {
        var t = q.value.trim().toLowerCase(), kd = k.value;
        var f = list.filter(function (d) {
          if (cur && (d.cat || catOf(d.id)) !== cur) return false;
          if (kd && d.kind !== kd) return false;
          return !t || (d.title + ' ' + (d.subtitle || '') + ' ' + (d.cat || '')).toLowerCase().indexOf(t) >= 0;
        });
        cnt.textContent = f.length + (f.length === 1 ? ' curso encontrado.' : ' cursos encontrados.');
        if (!f.length) { box.innerHTML = '<p class="empty">Nenhum curso encontrado com esses filtros.</p>'; return; }
        if (cur || t || kd) { box.innerHTML = '<div class="grid">' + f.map(cardCat).join('') + '</div>'; return; }
        box.innerHTML = cats.map(function (g) {
          var l = f.filter(function (d) { return (d.cat || catOf(d.id)) === g; }); if (!l.length) return '';
          return '<section class="cat-group" aria-label="' + esc(g) + '"><div class="row spread"><h2 class="cat-h">' + esc(g) + '</h2><a href="#/cursos/' + slug(g) + '">Ver todos (' + l.length + ')</a></div><div class="rail" tabindex="0" role="group" aria-label="Cursos de ' + esc(g) + '">' + l.map(cardCat).join('') + '</div></section>';
        }).join('');
      }
      q.addEventListener('input', paint); k.addEventListener('change', paint); paint();
    });
  }
  function viewHome() {
    loadAll().then(function (all) {
      var list = all.filter(function (d) { return enrolled(d.id); });
      nav([]);
      var gr = window.Sync && window.Sync.greeting ? window.Sync.greeting() : '';
      var html = '<img class="banner" src="img/capas/banner-plataforma.svg?v=' + VER + '" alt="" width="1600" height="360" onerror="this.remove()"><h1>' + (gr ? 'Olá, ' + esc(gr) : 'Cursário') + '</h1><p class="muted">Trilhas com lições curtas, verificação de conhecimento, simulados e um relatório que mostra o que está forte e o que precisa de reforço.</p>' + (window.Admin && window.Admin.isAdmin() ? '<p class="admin-short"><a class="btn pri" href="#/admin">Abrir painel de administração</a></p>' : '') + (window.Extras ? window.Extras.homeBlock() : '') + '<h2>Meus cursos</h2>' + (list.length ? '<div class="grid">' : '');
      list.forEach(function (d) { html += cardMine(d); });
      html += list.length ? '</div>' : '<p class="empty">Você ainda não está inscrito em nenhum curso. Abra o catálogo abaixo para começar.</p>';
      var cats = categories(true), nOpen = all.filter(function (d) { return !enrolled(d.id); }).length;
      html += '<h2 id="catalogo">Explorar cursos</h2><p class="muted">' + (nOpen ? nOpen + (nOpen === 1 ? ' curso disponível' : ' cursos disponíveis') + ' para se inscrever, em ' + cats.length + (cats.length === 1 ? ' categoria.' : ' categorias.') : 'Você já está inscrito em todos os cursos disponíveis.') + '</p><nav class="chips" aria-label="Categorias de cursos">' + cats.map(function (g) { return '<a class="chip" href="#/cursos/' + slug(g) + '">' + esc(g) + '</a>'; }).join('') + '</nav><p><a class="btn pri" href="#/cursos">Abrir o catálogo</a></p>';
      var weak = [];
      list.forEach(function (d) { modStats(d).forEach(function (s) { if (s.cls === 'bad' || s.cls === 'warn') weak.push({ d: d, s: s }); }); });
      weak.sort(function (a, b) { return a.s.acc - b.s.acc; });
      html += '<h2>Prioridades de reforço</h2>';
      if (!weak.length) html += '<p class="empty">Ainda não há dados suficientes. Responda a verificações de conhecimento ou faça um simulado, e os pontos fracos aparecem aqui.</p>';
      else html += '<table class="rep"><tr><th>Trilha</th><th>Módulo</th><th>Acerto</th><th></th></tr>' + weak.slice(0, 8).map(function (w) {
        return '<tr><td>' + esc(navName(w.d.id)) + '</td><td>' + esc(w.s.mod.title) + '</td><td><span class="pill ' + w.s.cls + '">' + w.s.acc + '%</span></td><td><a href="#/t/' + w.d.id + '/quiz/' + w.s.mod.id + '">Treinar</a></td></tr>';
      }).join('') + '</table>';
      setApp(html);
    });
  }
  function kindName(k) { return { concurso: 'Concurso público', certificacao: 'Certificação', idioma: 'Idioma', livre: 'Curso livre' }[k] || k; }

  function viewTrack(d) { return viewIntro(d); }


  /* ---------- estrutura do curso (linha do tempo) ---------- */
  function chapState(d, mod) {
    var t = ts(d.id), done = mod.units.filter(function (u) { return t.done[u.id]; }).length, c = t.chap[mod.id] || null;
    return { done: done, units: mod.units.length, exam: c, passed: !!(c && c.best >= PASS_CHAP), complete: done === mod.units.length && mod.units.length > 0 };
  }
  function activeKey() {
    var d = curTrack, h = curH, sub = h[2]; if (!d) return '';
    if (!sub) return 'intro';
    if (sub === 'm' || sub === 'prova' || sub === 'quiz') return sub === 'prova' ? 'prova:' + h[3] : 'm:' + h[3];
    if (sub === 'u') return 'u:' + h[3];
    if (sub === 'lab') return h[3] ? 'lab:' + h[3] : 'lab';
    return sub;
  }
  function sidebar(d) {
    var base = '#/t/' + d.id, key = activeKey(), m = meta[d.id], t = ts(d.id), s = trackSummary(d);
    var curMod = key.indexOf('u:') === 0 ? m.modOf[key.slice(2)] : (/^(m|prova):/.test(key) ? key.split(':')[1] : null);
    function item(href, label, k, extra) { return '<li class="tl-i' + (key === k ? ' on' : '') + '"><a href="' + href + '"' + (key === k ? ' aria-current="page"' : '') + '><span class="nd"></span><span class="lb">' + label + '</span>' + (extra || '') + '</a></li>'; }
    var h = '<aside class="side" id="side" aria-label="Navegação do curso"><div class="side-in"><div class="tl-head"><a class="tl-title" href="' + base + '">' + esc(d.title) + '</a><div class="bar" aria-hidden="true"><i style="width:' + pct(s.done, s.units) + '%"></i></div><span class="muted sm">' + pct(s.done, s.units) + '% concluído · ' + s.done + ' de ' + s.units + ' lições</span></div><ol class="tl">';
    h += item(base, 'Introdução', 'intro') + item(base + '/links', 'Links úteis', 'links');
    d.modules.forEach(function (mod, i) {
      var cs = chapState(d, mod), open = curMod === mod.id, cls = 'tl-i chap' + (open ? ' open' : '') + (cs.passed ? ' passed' : (cs.complete ? ' complete' : ''));
      h += '<li class="' + cls + '"><a href="' + base + '/m/' + mod.id + '"' + (key === 'm:' + mod.id ? ' aria-current="page"' : '') + (key === 'm:' + mod.id ? ' class="cur"' : '') + '><span class="nd">' + (cs.passed ? '✓' : (i + 1)) + '</span><span class="lb">' + esc(mod.title.replace(/\s*\([^)]*\)\s*$/, '')) + '</span><span class="cnt">' + cs.done + '/' + cs.units + '</span></a>';
      if (open) {
        h += '<ol class="sub">' + mod.units.map(function (u) {
          var on = key === 'u:' + u.id;
          return '<li class="su' + (t.done[u.id] ? ' dn' : '') + (on ? ' on' : '') + '"><a href="' + base + '/u/' + u.id + '"' + (on ? ' aria-current="page"' : '') + '><span class="dt"></span>' + esc(u.title) + '</a></li>';
        }).join('') + '<li class="su ex' + (cs.passed ? ' dn' : '') + (key === 'prova:' + mod.id ? ' on' : '') + '"><a href="' + base + '/m/' + mod.id + '#prova"><span class="dt"></span>Prova do capítulo' + (cs.exam ? ' <b>' + cs.exam.best + '%</b>' : '') + '</a></li></ol>';
      }
      h += '</li>';
    });
    if (d.labs && d.labs.length) {
      var ld = d.labs.filter(function (l) { return t.labs[l.id] && t.labs[l.id].done; }).length;
      h += '<li class="tl-i chap' + (key.indexOf('lab:') === 0 || key === 'lab' ? ' open' : '') + (ld === d.labs.length ? ' passed' : '') + '"><a href="' + base + '/lab"' + (key === 'lab' ? ' aria-current="page" class="cur"' : '') + '><span class="nd">' + (ld === d.labs.length ? '✓' : 'L') + '</span><span class="lb">Laboratórios</span><span class="cnt">' + ld + '/' + d.labs.length + '</span></a>';
      if (key.indexOf('lab') === 0) h += '<ol class="sub">' + d.labs.map(function (l) { var on = key === 'lab:' + l.id; return '<li class="su' + (t.labs[l.id] && t.labs[l.id].done ? ' dn' : '') + (on ? ' on' : '') + '"><a href="' + base + '/lab/' + l.id + '"' + (on ? ' aria-current="page"' : '') + '><span class="dt"></span>' + esc(l.title) + '</a></li>'; }).join('') + '</ol>';
      h += '</li>';
    }
    h += item(base + '/sim', 'Simulado final', 'sim') + item(base + '/relatorio', 'Relatório de desempenho', 'relatorio');
    h += '</ol><div class="tl-tools"><b class="muted sm">Ferramentas</b><a href="' + base + '/reforco">Treino dos pontos fracos</a><a href="' + base + '/erros">Caderno de erros</a>' + (window.Extras ? window.Extras.toolLinks(d) : '') + '<a href="' + base + '/fontes">Fontes e limites</a></div></div></aside>';
    return h;
  }
  function nextUnit(d) { var t = ts(d.id); return meta[d.id].order.filter(function (u) { return !t.done[u]; })[0] || null; }
  function chapMinutes(mod) { return mod.units.reduce(function (a, u) { return a + (parseInt(u.minutes, 10) || 0); }, 0); }
  function fmtMin(n) { return n >= 60 ? Math.floor(n / 60) + ' h ' + (n % 60 ? (n % 60) + ' min' : '') : n + ' min'; }

  /* ---------- introdução ---------- */
  var viewed = {};
  function viewIntro(d) {
    var s = trackSummary(d), x = d.x || {}, intro = x.intro || {}, nu = nextUnit(d), t = ts(d.id);
    if (!viewed[d.id]) { viewed[d.id] = 1; stat('t_' + d.id, 'views'); }
    if (t.last && meta[d.id].units[t.last.u] && !t.done[t.last.u]) nu = t.last.u;
    var mins = d.modules.reduce(function (a, mod) { return a + chapMinutes(mod); }, 0);
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / ' + esc(navName(d.id)) + '</div><img class="herocover" src="' + coverUrl(d.id) + '" alt="" width="640" height="230" onerror="this.remove()"><div class="hero"><span class="tag">' + esc(kindName(d.kind)) + '</span><h1>' + esc(d.title) + '</h1><p class="lead">' + esc(intro.about || d.subtitle || '') + '</p>' +
      (!enrolled(d.id) ? '<div class="row noprint"><button type="button" class="pri big" data-enr="' + esc(d.id) + '">Inscrever-se neste curso</button><a class="btn big" href="#/t/' + d.id + '/fontes">Fontes e limites</a></div></div>' : '<div class="row noprint"><a class="btn pri big" href="' + (nu ? '#/t/' + d.id + '/u/' + nu : '#/t/' + d.id + '/sim') + '">' + ((s.done || t.last) ? (nu ? 'Continuar o curso' : 'Fazer o simulado final') : 'Começar o curso') + '</a><a class="btn big" href="#/t/' + d.id + '/links">Links úteis</a></div></div>');
    if (enrolled(d.id)) html += '<p class="noprint" style="margin:.2rem 0 0"><button type="button" class="ghost sm" data-unenr="' + esc(d.id) + '">Cancelar inscrição</button> <span class="sm muted">O progresso é mantido.</span></p>';
    html += '<div class="stat"><div><b>' + d.modules.length + '</b><span>capítulos</span></div><div><b>' + s.units + '</b><span>lições' + (mins ? ' · cerca de ' + fmtMin(mins) : '') + '</span></div><div><b>' + s.qs + '</b><span>questões no banco</span></div><div><b>' + pct(s.done, s.units) + '%</b><span>seu progresso</span></div></div>';
    if (d.labs && d.labs.length) html += '<div class="card" style="margin:1rem 0"><b>' + d.labs.length + ' laboratórios práticos</b><p class="sm muted" style="margin:.2rem 0 .6rem">' + (d.labs[0].exercises ? 'Exercícios interativos no navegador (montar frases, completar, corrigir, ouvir e escrever), verificados automaticamente.' : 'Terminal Cisco IOS simulado no navegador, com tarefas verificadas automaticamente.') + '</p><a class="btn" href="#/t/' + d.id + '/lab">Abrir laboratórios</a></div>';
    var obj = intro.objectives && intro.objectives.length ? intro.objectives : d.modules.map(function (mod) { return mod.title; });
    html += '<h2>O que você vai aprender</h2><ul class="objs">' + obj.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ul>';
    html += '<h2>Estrutura do curso</h2><div class="syl">' + d.modules.map(function (mod, i) {
      var cs = chapState(d, mod);
      return '<a class="syl-r" href="#/t/' + d.id + '/m/' + mod.id + '"><span class="nd' + (cs.passed ? ' ok' : '') + '">' + (cs.passed ? '✓' : (i + 1)) + '</span><span class="syl-t"><b>' + esc(mod.title) + '</b><span class="muted sm">' + cs.units + ' lições · ' + fmtMin(chapMinutes(mod)) + (mod.weight ? ' · ' + esc(mod.weight) : '') + '</span></span><span class="muted sm">' + cs.done + '/' + cs.units + (cs.exam ? ' · prova ' + cs.exam.best + '%' : '') + '</span></a>';
    }).join('') + '</div>';
    var ex = intro.exam || [];
    if (ex.length || (d.exam && d.exam.note)) {
      html += '<h2>Sobre a prova</h2>';
      if (ex.length) html += '<table class="rep">' + ex.map(function (e) { return '<tr><th style="width:11rem">' + esc(e.label) + '</th><td>' + esc(e.value) + '</td></tr>'; }).join('') + '</table>';
      if (d.exam && d.exam.note) html += '<p class="sm muted">' + esc(d.exam.note) + (d.exam.sourceUrl ? ' <a href="' + esc(d.exam.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Fonte oficial</a>' : '') + '</p>';
    }
    var how = intro.how && intro.how.length ? intro.how : ['Leia a lição, resolva a verificação de conhecimento no fim dela e marque como concluída.', 'Ao terminar o capítulo, faça a prova do capítulo (meta de ' + PASS_CHAP + '%).', 'Faça simulados completos e use o relatório para ver pontos fortes e fracos.'];
    html += '<h2>Como estudar aqui</h2><ol>' + how.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ol>';
    if (intro.plan && intro.plan.length) html += '<h2>Roteiro sugerido</h2><ol>' + intro.plan.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ol>';
    html += '<p class="sm muted" style="margin-top:1.5rem">As questões são autorais. O conteúdo foi conferido nas fontes citadas em cada lição. <a href="#/t/' + d.id + '/fontes">Fontes e limites</a>.</p>';
    setApp(html);
  }

  /* ---------- links úteis ---------- */
  function viewLinks(d) {
    var x = d.x || {}, links = x.links || [];
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Links úteis</h1><p class="muted">Documentos oficiais e materiais de apoio para ' + esc(navName(d.id)) + '. Os links abrem em outra aba.</p>';
    if (!links.length) html += '<p class="empty">Ainda não há links cadastrados. Veja as páginas consultadas em <a href="#/t/' + d.id + '/fontes">Fontes e limites</a>.</p>';
    else {
      var groups = [], by = {};
      links.forEach(function (l) { var g = l.group || 'Outros'; if (!by[g]) { by[g] = []; groups.push(g); } by[g].push(l); });
      groups.forEach(function (g) {
        html += '<h2>' + esc(g) + '</h2><div class="grid">' + by[g].map(function (l) {
          return '<a class="card" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer"><h3>' + esc(l.title) + '</h3><p class="sm muted" style="margin:.2rem 0 .5rem">' + esc(l.desc || '') + '</p><span class="sm muted">' + esc(l.url.replace(/^https?:\/\//, '').split('/')[0]) + '</span></a>';
        }).join('') + '</div>';
      });
    }
    html += '<p class="sm muted" style="margin-top:1.4rem">Todas as páginas usadas para escrever as lições estão em <a href="#/t/' + d.id + '/fontes">Fontes e limites</a>.</p>';
    setApp(html);
  }

  /* ---------- laboratórios ---------- */
  function viewLab(d, lid) {
    var labs = d.labs || [], t = ts(d.id);
    if (!lid) {
      var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Laboratórios</h1><p class="lead">' + (labs.length && labs[0].exercises ? 'Pratique com exercícios interativos: monte frases, complete, corrija, ouça e escreva. As respostas são verificadas na hora e cada laboratório pede pelo menos 80% de acerto.' : 'Pratique configuração em um terminal Cisco IOS simulado, direto no navegador. Cada laboratório tem tarefas que são verificadas automaticamente.') + '</p>';
      if (!labs.length) return setApp(html + '<p class="empty">Esta trilha ainda não tem laboratórios.</p>');
      html += '<div class="syl">' + labs.map(function (l, i) { var st = t.labs[l.id], mod = l.module && d.modules.filter(function (x) { return x.id === l.module; })[0]; return '<a class="syl-r" href="#/t/' + d.id + '/lab/' + l.id + '"><span class="nd' + (st && st.done ? ' ok' : '') + '">' + (st && st.done ? '✓' : (i + 1)) + '</span><span class="syl-t"><b>' + esc(l.title) + '</b><span class="muted sm">' + (mod ? esc(mod.title) + ' · ' : '') + (l.minutes ? l.minutes + ' min · ' : '') + (l.exercises ? l.exercises.length + ' exercícios' : l.tasks.length + ' tarefas') + '</span></span><span class="muted sm">' + (st && st.done ? (st.helped ? 'concluído com ajuda' : 'concluído') : '') + '</span></a>'; }).join('') + '</div>' +
        (labs[0].exercises ? '<p class="sm muted" style="margin-top:1rem">Os exercícios são de estudo, com questões originais. A voz dos exercícios de áudio usa o sintetizador do seu navegador e pode soar diferente em cada aparelho.</p>' : '<p class="sm muted" style="margin-top:1rem">O simulador cobre um subconjunto de comandos IOS e confere a configuração, não o tráfego real. Não substitui o Packet Tracer nem equipamento físico. Verifique sempre a sintaxe na documentação da Cisco.</p>');
      return setApp(html);
    }
    var lab = labs.filter(function (l) { return l.id === lid; })[0]; if (!lab) return viewLab(d);
    var ix = labs.indexOf(lab), nx = labs[ix + 1], st = t.labs[lab.id] || (t.labs[lab.id] = {});
    var html2 = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a> / <a href="#/t/' + d.id + '/lab">Laboratórios</a></div><span class="tag">Laboratório ' + (ix + 1) + ' de ' + labs.length + '</span><h1>' + esc(lab.title) + '</h1>' +
      '<div class="lesson">' + safe(lab.briefing || '') + (lab.topology ? safe(lab.topology) : '') + '</div>' +
      (lab.exercises ? '<h2>Exercícios</h2><div id="labhost"></div>' : '<h2>Tarefas <span class="muted sm" id="lcount"></span></h2><ol class="tasks">' + lab.tasks.map(function (k, i) { return '<li id="lt' + i + '"><span class="bx" aria-hidden="true"></span><span>' + esc(k.text) + '</span></li>'; }).join('') + '</ol>' +
      '<h2>Terminal</h2><div id="labhost"></div>');
    if (lab.sources && lab.sources.length) html2 += '<p class="sm muted"><b>Fontes:</b> ' + lab.sources.map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title || s.url) + '</a>'; }).join(' · ') + '</p>';
    html2 += '<div class="unitnav noprint"><a class="btn" href="#/t/' + d.id + '/lab">Todos os laboratórios</a>' + (nx ? '<a class="btn" href="#/t/' + d.id + '/lab/' + nx.id + '">Próximo laboratório</a>' : '') + '</div>';
    setApp(html2);
    if (lab.exercises) { if (window.EnLab) window.EnLab.mount(document.getElementById('labhost'), lab, st, { onDone: function () { save(); } }); return; }
    if (!window.Labs) return;
    window.Labs.mount(document.getElementById('labhost'), lab, st, { onDone: function () { save(); } });
    window.__lab = null;
  }

  /* ---------- capítulo ---------- */
  function viewChapter(d, mid) {
    var m = meta[d.id], mod = d.modules.filter(function (x) { return x.id === mid; })[0]; if (!mod) return viewIntro(d);
    var ix = d.modules.indexOf(mod), prev = d.modules[ix - 1], nxt = d.modules[ix + 1], t = ts(d.id), cs = chapState(d, mod), qn = m.byMod[mid].length;
    var nu = mod.units.filter(function (u) { return !t.done[u.id]; })[0];
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a> / Capítulo ' + (ix + 1) + '</div><span class="tag">Capítulo ' + (ix + 1) + ' de ' + d.modules.length + '</span><h1>' + esc(mod.title) + '</h1>' + (mod.summary ? '<p class="lead">' + esc(mod.summary) + '</p>' : '');
    html += '<div class="stat"><div><b>' + cs.done + '/' + cs.units + '</b><span>lições concluídas</span></div><div><b>' + fmtMin(chapMinutes(mod)) + '</b><span>tempo estimado</span></div><div><b>' + qn + '</b><span>questões do capítulo</span></div><div><b>' + (cs.exam ? cs.exam.best + '%' : '-') + '</b><span>melhor nota na prova</span></div></div>';
    html += '<div class="row noprint"><a class="btn pri big" href="#/t/' + d.id + '/u/' + (nu || mod.units[0].id) + '">' + (cs.done ? (nu ? 'Continuar o capítulo' : 'Rever a primeira lição') : 'Começar o capítulo') + '</a></div>';
    html += '<h2>Lições</h2><div class="syl">' + mod.units.map(function (u, i) {
      var dn = !!t.done[u.id];
      return '<a class="syl-r" href="#/t/' + d.id + '/u/' + u.id + '"><span class="nd' + (dn ? ' ok' : '') + '">' + (dn ? '✓' : (i + 1)) + '</span><span class="syl-t"><b>' + esc(u.title) + '</b></span><span class="muted sm">' + (u.minutes ? u.minutes + ' min' : '') + '</span></a>';
    }).join('') + '</div>';
    var n = Math.min(CHAP_Q, qn);
    html += '<h2 id="prova">Prova do capítulo</h2><div class="card"><p style="margin-top:0">' + n + ' questões sorteadas deste capítulo, sem correção durante a prova e com revisão completa no fim. Meta de ' + PASS_CHAP + '% para concluir o capítulo.' + (cs.complete ? '' : ' Recomendado depois de concluir todas as lições.') + '</p>' +
      (cs.exam ? '<p class="sm muted">Tentativas: ' + cs.exam.tries + ' · última nota: ' + cs.exam.last + '% · melhor nota: ' + cs.exam.best + '%' + (cs.passed ? ' · <b style="color:var(--ok)">capítulo aprovado</b>' : '') + '</p>' : '') +
      '<div class="row noprint"><a class="btn pri" href="#/t/' + d.id + '/prova/' + mid + '">' + (cs.exam ? 'Refazer a prova' : 'Fazer a prova do capítulo') + '</a><a class="btn" href="#/t/' + d.id + '/quiz/' + mid + '">Praticar com correção imediata</a></div></div>';
    html += '<div class="row spread noprint" style="margin-top:1.4rem"><span>' + (prev ? '<a class="btn" href="#/t/' + d.id + '/m/' + prev.id + '">Capítulo anterior</a>' : '') + '</span><span>' + (nxt ? '<a class="btn" href="#/t/' + d.id + '/m/' + nxt.id + '">Próximo capítulo</a>' : '<a class="btn" href="#/t/' + d.id + '/sim">Simulado final</a>') + '</span></div>';
    setApp(html);
    if (location.hash.indexOf('#prova') > -1) { var e = document.getElementById('prova'); if (e) e.scrollIntoView(); }
  }
  function startChapterExam(d, mid) {
    var m = meta[d.id], mod = d.modules.filter(function (x) { return x.id === mid; })[0]; if (!mod) return viewIntro(d);
    var qs = shuffle(m.byMod[mid]).slice(0, CHAP_Q);
    if (!qs.length) return setApp('<p class="empty">Este capítulo ainda não tem questões.</p>');
    startRun(d, qs, 0, { title: 'Prova do capítulo: ' + mod.title, chapter: mid });
  }
  function viewUnit(d, uid) {
    var m = meta[d.id], u = m.units[uid]; if (!u) return viewIntro(d);
    var t = ts(d.id), mod = d.modules.filter(function (x) { return x.id === m.modOf[uid]; })[0], ix = d.modules.indexOf(mod);
    var k = mod.units.indexOf(u), prevU = mod.units[k - 1], nextU = mod.units[k + 1], nxtMod = d.modules[ix + 1];
    var prevHref = prevU ? '#/t/' + d.id + '/u/' + prevU.id : '#/t/' + d.id + '/m/' + mod.id;
    var nextHref = nextU ? '#/t/' + d.id + '/u/' + nextU.id : '#/t/' + d.id + '/m/' + mod.id + '#prova';
    var nextLabel = nextU ? 'Próxima lição' : 'Ir para a prova do capítulo';
    var cs = chapState(d, mod);
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a> / <a href="#/t/' + d.id + '/m/' + mod.id + '">Capítulo ' + (ix + 1) + ': ' + esc(mod.title) + '</a></div>' +
      '<p class="sm muted" style="margin:0 0 .3rem">Lição ' + (k + 1) + ' de ' + mod.units.length + (u.minutes ? ' · ' + u.minutes + ' min' : '') + '</p><div class="bar" style="max-width:260px;margin-bottom:.8rem" aria-hidden="true"><i style="width:' + pct(cs.done, cs.units) + '%"></i></div><h1>' + esc(u.title) + '</h1>' +
      '<div class="lesson">' + safe(u.html) + '</div>';
    var src = '';
    if (u.basis) src += '<p class="sm muted"><b>Base:</b> ' + esc(u.basis) + '</p>';
    if (u.sources && u.sources.length) src += '<p class="sm muted"><b>Fontes:</b> ' + u.sources.map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title || s.url) + '</a>'; }).join(' · ') + '</p>';
    html += src;
    var qs = m.byUnit[uid];
    if (qs.length) html += '<h2>Verificação de conhecimento</h2><div id="uq"></div>';
    html += '<div class="unitnav noprint"><a class="btn" href="' + prevHref + '">' + (prevU ? 'Lição anterior' : 'Voltar ao capítulo') + '</a>' +
      '<button id="mark" class="pri" type="button">' + (t.done[uid] ? 'Próxima: ' + nextLabel.toLowerCase() : 'Concluir e continuar') + '</button>' +
      (t.done[uid] ? '<button id="unmark" type="button" class="ghost">Desmarcar como concluída</button>' : '') + '</div>';
    setApp(html);
    if (window.Extras) { window.Extras.onUnitView(d, u); window.Extras.unitTools(d, u); }
    document.getElementById('mark').addEventListener('click', function () {
      if (!t.done[uid]) {
        t.done[uid] = Date.now(); if (window.Extras) window.Extras.onUnitDone(); save(); stat('t_' + d.id, 'units');
        var sm = trackSummary(d); if (sm.done >= sm.units && !t.cc) { t.cc = 1; save(); stat('t_' + d.id, 'done'); }
      }
      location.hash = nextHref;
    });
    var um = document.getElementById('unmark');
    if (um) um.addEventListener('click', function () { delete t.done[uid]; save(); viewUnit(d, uid); });
    if (qs.length) { var host = document.getElementById('uq'); qs.forEach(function (q, kk) { host.appendChild(questionEl(d, q, kk + 1, { feedback: true, mode: 'unit' })); }); }
  }

  /* ---------- questões ---------- */
  function fixedOrder(q) { return q.type === 'tf' || q.options.some(function (o) { return /^(nenhum|todas|ambas|todos)/i.test(String(o).replace(/<[^>]+>/g, '').trim()); }); }
  function prepare(q) { // embaralha opções mantendo o gabarito
    var idx = q.options.map(function (_, i) { return i; });
    if (!fixedOrder(q)) idx = shuffle(idx);
    return { q: q, order: idx };
  }
  function isRight(q, sel) { var a = q.answer.slice().sort().join(','), b = sel.slice().sort().join(','); return a === b; }

  function questionEl(d, q, num, o) {
    var p = prepare(q), box = document.createElement('div'); box.className = 'q';
    var multi = q.type === 'multi', done = false, t0 = Date.now();
    var html = '<div class="muted sm">Questão ' + num + (multi ? ' · selecione todas as corretas' : '') + '</div><div class="stem">' + safe(q.q) + '</div>';
    p.order.forEach(function (oi, pos) {
      html += '<label class="opt" data-i="' + oi + '"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="q' + esc(q.id) + '_' + Math.random().toString(36).slice(2, 6) + '" value="' + oi + '"><span>' + safe(q.options[oi]) + '</span></label>';
    });
    html += '<div class="row" style="margin-top:.6rem"><button type="button" class="pri chk-btn">Responder</button></div><div class="fb"></div>';
    box.innerHTML = html;
    if (window.Extras) window.Extras.qInit(box, d, q);
    var btn = box.querySelector('.chk-btn');
    function sel() { return Array.prototype.map.call(box.querySelectorAll('input:checked'), function (x) { return +x.value; }); }
    Array.prototype.forEach.call(box.querySelectorAll('.opt'), function (l) { l.addEventListener('click', function () { if (!done) setTimeout(function () { Array.prototype.forEach.call(box.querySelectorAll('.opt'), function (x) { x.classList.toggle('sel', x.querySelector('input').checked); }); }, 0); }); });
    btn.addEventListener('click', function () {
      if (done) return; var s = sel(); if (!s.length) { box.querySelector('.fb').innerHTML = '<p class="muted sm">Escolha uma opção.</p>'; return; }
      done = true; var ok = isRight(q, s);
      record(d.id, q, ok, o.mode, Date.now() - t0); save();
      Array.prototype.forEach.call(box.querySelectorAll('.opt'), function (l) {
        var i = +l.getAttribute('data-i'); l.classList.add('locked'); l.querySelector('input').disabled = true;
        if (q.answer.indexOf(i) >= 0) l.classList.add('right'); else if (s.indexOf(i) >= 0) l.classList.add('wrong');
      });
      btn.style.display = 'none';
      box.querySelector('.fb').innerHTML = '<div class="explain ' + (ok ? 'ok' : 'bad') + '"><b>' + (ok ? 'Correto.' : 'Incorreto.') + '</b> ' + safe(q.explain || '') + '</div>';
      if (window.Extras) window.Extras.qAfter(box, d, q, ok, s);
      if (o.onAnswer) o.onAnswer(ok);
    });
    return box;
  }

  /* ---------- verificação de módulo / reforço / erros (feedback imediato) ---------- */
  function sessionView(d, title, qs, back) {
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>' + esc(title) + '</h1>';
    if (!qs.length) return setApp(html + '<p class="empty">Não há questões para esta seleção.</p><p><a class="btn" href="' + back + '">Voltar</a></p>');
    html += '<p class="muted">' + qs.length + ' questões com correção imediata. <span id="prog"></span></p><div id="qs"></div><div id="end"></div>';
    setApp(html);
    var host = document.getElementById('qs'), right = 0, answered = 0;
    qs.forEach(function (q, k) {
      host.appendChild(questionEl(d, q, k + 1, { mode: 'practice', onAnswer: function (ok) {
        answered++; if (ok) right++;
        document.getElementById('prog').textContent = 'Respondidas ' + answered + ' de ' + qs.length + ', acertos ' + right + '.';
        if (answered === qs.length) document.getElementById('end').innerHTML = '<div class="card" style="margin-top:1rem"><h3>Concluído: ' + right + ' de ' + qs.length + ' (' + pct(right, qs.length) + '%)</h3><div class="row"><a class="btn pri" href="#/t/' + d.id + '/relatorio">Ver relatório</a><a class="btn" href="' + back + '">Voltar</a></div></div>';
      } }));
    });
  }
  function viewQuiz(d, mid) {
    var m = meta[d.id], mod = d.modules.filter(function (x) { return x.id === mid; })[0]; if (!mod) return viewTrack(d);
    sessionView(d, 'Verificação: ' + mod.title, shuffle(m.byMod[mid]).slice(0, 20), '#/t/' + d.id);
  }
  function startReinforce(d) { // prioriza questões erradas, não vistas em módulos fracos e antigas
    var t = ts(d.id), m = meta[d.id], st = modStats(d), weakMod = {};
    st.forEach(function (s) { weakMod[s.mod.id] = s.cls === 'bad' ? 3 : s.cls === 'warn' ? 2 : s.cls === 'none' ? 1.5 : 1; });
    var scored = d.questions.map(function (q) {
      var a = t.att[q.id], w = weakMod[q.module];
      if (!a) w *= 1.2; else if (!a.lo) w *= 3; else w *= 0.4 + Math.min(1, (Date.now() - a.t) / (7 * 864e5)) * 0.6;
      return { q: q, s: w * (0.6 + Math.random() * 0.8) };
    }).sort(function (a, b) { return b.s - a.s; });
    sessionView(d, 'Treino dos pontos fracos', scored.slice(0, 15).map(function (x) { return x.q; }), '#/t/' + d.id);
  }
  function startErrors(d) {
    var t = ts(d.id), m = meta[d.id];
    var qs = d.questions.filter(function (q) { var a = t.att[q.id]; return a && !a.lo; });
    sessionView(d, 'Caderno de erros', shuffle(qs).slice(0, 30), '#/t/' + d.id);
  }

  /* ---------- simulado ---------- */
  function viewSimSetup(d) {
    var e = d.exam || {}, total = d.questions.length, defN = Math.min(e.questions || 40, total), defMin = e.minutes || Math.max(10, Math.round(defN * 1.5));
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Simulado</h1>' +
      '<p class="muted">Modo prova: a correção só aparece no fim. Você pode marcar questões para revisar e navegar livremente.</p>' +
      '<div class="card"><div class="field"><label for="sn">Número de questões (máximo ' + total + ')</label><input id="sn" type="number" min="5" max="' + total + '" value="' + defN + '"></div>' +
      '<div class="field"><label for="sm">Tempo em minutos (0 para sem limite)</label><input id="sm" type="number" min="0" max="600" value="' + defMin + '"></div>' +
      '<div class="field"><label>Módulos</label>' + d.modules.map(function (mod) { return '<label class="chk"><input type="checkbox" class="mm" value="' + mod.id + '" checked> ' + esc(mod.title) + ' <span class="muted sm">(' + meta[d.id].byMod[mod.id].length + ')</span></label>'; }).join('') + '</div>' +
      '<div class="field"><label for="sf">Seleção</label><select id="sf"><option value="rand">Aleatória, proporcional aos módulos</option><option value="weak">Dar mais peso aos meus pontos fracos</option><option value="new">Priorizar questões que ainda não vi</option></select></div>' +
      '<button id="go" class="pri" type="button">Iniciar simulado</button></div>';
    setApp(html);
    document.getElementById('go').addEventListener('click', function () {
      var mods = Array.prototype.map.call(document.querySelectorAll('.mm:checked'), function (x) { return x.value; });
      if (!mods.length) return;
      var pool = d.questions.filter(function (q) { return mods.indexOf(q.module) >= 0; });
      var n = Math.max(1, Math.min(pool.length, parseInt(document.getElementById('sn').value, 10) || defN));
      var mins = Math.max(0, parseInt(document.getElementById('sm').value, 10) || 0), f = document.getElementById('sf').value, t = ts(d.id), st = {};
      modStats(d).forEach(function (s) { st[s.mod.id] = s.cls; });
      var sc = pool.map(function (q) {
        var a = t.att[q.id], w = 1;
        if (f === 'weak') { w = st[q.module] === 'bad' ? 3 : st[q.module] === 'warn' ? 2 : 1; if (a && !a.lo) w *= 2; }
        if (f === 'new') w = a ? 0.3 : 3;
        return { q: q, s: w * Math.random() };
      }).sort(function (a, b) { return b.s - a.s; });
      var pick = (f === 'rand' ? shuffle(pool) : sc.map(function (x) { return x.q; })).slice(0, n);
      startRun(d, shuffle(pick), mins * 60);
    });
  }
  function startRun(d, qs, secs, opts) {
    opts = opts || {};
    run = { title: opts.title, chapter: opts.chapter, d: d, items: qs.map(prepare), ans: qs.map(function () { return []; }), flags: {}, cur: 0, secs: secs, left: secs, start: Date.now(), times: qs.map(function () { return 0; }), mark: Date.now() };
    renderRun();
    if (secs) run.timer = setInterval(function () {
      run.left = Math.max(0, run.secs - Math.round((Date.now() - run.start) / 1000));
      var el = document.getElementById('tm'); if (el) el.textContent = fmtTime(run.left);
      if (run.left <= 0) finishRun(true);
    }, 1000);
  }
  function renderRun() {
    var r = run, it = r.items[r.cur], q = it.q, multi = q.type === 'multi', sel = r.ans[r.cur];
    var html = '<div class="row spread"><b>' + esc(r.title || ('Simulado: ' + navName(r.d.id))) + '</b><span>' + (r.secs ? 'Tempo restante <span class="timer" id="tm">' + fmtTime(r.left) + '</span>' : 'Sem limite de tempo') + '</span></div>' +
      '<div class="nav" role="navigation" aria-label="Questões">' + r.items.map(function (_, i) { return '<button type="button" data-i="' + i + '" class="' + (i === r.cur ? 'cur ' : '') + (r.ans[i].length ? 'ans ' : '') + (r.flags[i] ? 'flag' : '') + '">' + (i + 1) + '</button>'; }).join('') + '</div>' +
      '<div class="q"><div class="muted sm">Questão ' + (r.cur + 1) + ' de ' + r.items.length + (multi ? ' · selecione todas as corretas' : '') + '</div><div class="stem">' + safe(q.q) + '</div>' +
      it.order.map(function (oi) { return '<label class="opt' + (sel.indexOf(oi) >= 0 ? ' sel' : '') + '"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="rq" value="' + oi + '"' + (sel.indexOf(oi) >= 0 ? ' checked' : '') + '><span>' + safe(q.options[oi]) + '</span></label>'; }).join('') + '</div>' +
      '<div class="row spread"><span class="row"><button type="button" id="pv"' + (r.cur ? '' : ' disabled') + '>Anterior</button><button type="button" id="nx"' + (r.cur < r.items.length - 1 ? '' : ' disabled') + '>Próxima</button><button type="button" id="fl">' + (r.flags[r.cur] ? 'Desmarcar revisão' : 'Marcar para revisar') + '</button></span><button type="button" class="pri" id="fin">Finalizar</button></div>';
    setApp(html, true); document.body.classList.add('inrun');
    Array.prototype.forEach.call(app.querySelectorAll('.nav button'), function (b) { b.addEventListener('click', function () { go(+b.getAttribute('data-i')); }); });
    Array.prototype.forEach.call(app.querySelectorAll('input[name=rq]'), function (inp) {
      inp.addEventListener('change', function () {
        r.ans[r.cur] = Array.prototype.map.call(app.querySelectorAll('input[name=rq]:checked'), function (x) { return +x.value; });
        Array.prototype.forEach.call(app.querySelectorAll('.q .opt'), function (x) { x.classList.toggle('sel', x.querySelector('input').checked); });
        var nb = app.querySelector('.nav button[data-i="' + r.cur + '"]'); if (nb) nb.classList.toggle('ans', r.ans[r.cur].length > 0);
      });
    });
    document.getElementById('pv').addEventListener('click', function () { go(r.cur - 1); });
    document.getElementById('nx').addEventListener('click', function () { go(r.cur + 1); });
    document.getElementById('fl').addEventListener('click', function () { r.flags[r.cur] = !r.flags[r.cur]; renderRun(); });
    document.getElementById('fin').addEventListener('click', function () {
      var un = r.ans.filter(function (a) { return !a.length; }).length, fl = Object.keys(r.flags).filter(function (k) { return r.flags[k]; }).length;
      var msg = 'Finalizar o simulado?' + (un ? '\n' + un + ' questão(ões) sem resposta.' : '') + (fl ? '\n' + fl + ' marcada(s) para revisão.' : '');
      if (window.confirm(msg)) finishRun(false);
    });
  }
  function go(i) {
    var r = run; r.times[r.cur] += (Date.now() - r.mark) / 1000; r.mark = Date.now();
    r.cur = Math.max(0, Math.min(r.items.length - 1, i)); renderRun();
  }
  function finishRun(timeout) {
    var r = run; if (!r) return; if (r.timer) { clearInterval(r.timer); r.timer = null; }
    r.times[r.cur] += (Date.now() - r.mark) / 1000;
    var d = r.d, by = {}, byU = {}, correct = 0, wrong = [], t = ts(d.id), m = meta[d.id];
    r.items.forEach(function (it, i) {
      var q = it.q, ok = isRight(q, r.ans[i]); if (ok) correct++; else wrong.push(q.id);
      var b = by[q.module] || (by[q.module] = [0, 0]); b[1]++; if (ok) b[0]++;
      var bu = byU[q.unit] || (byU[q.unit] = [0, 0]); bu[1]++; if (ok) bu[0]++;
      if (r.ans[i].length || true) record(d.id, q, ok, 'sim', r.times[i] * 1000);
    });
    var secs = Math.round((Date.now() - r.start) / 1000);
    var rec = { ts: Date.now(), n: r.items.length, correct: correct, secs: secs, limit: r.secs, by: by, wrong: wrong, unanswered: r.ans.filter(function (a) { return !a.length; }).length };
    rec.byU = byU;
    if (r.chapter) {
      rec.chapter = r.chapter;
      var c = t.chap[r.chapter] || (t.chap[r.chapter] = { best: 0, tries: 0 });
      var pc = pct(correct, r.items.length); c.last = pc; c.tries++; c.ts = rec.ts; if (pc > c.best) c.best = pc;
    } else t.sims.push(rec);
    save();
    var items = r.items, ans = r.ans; run = null; document.body.classList.remove('inrun');
    viewResult(d, rec, items, ans, timeout);
  }
  function viewResult(d, rec, items, ans, timeout) {
    var target = rec.chapter ? PASS_CHAP : ((d.exam && d.exam.passPercent) || 70), p = pct(rec.correct, rec.n), ok = p >= target;
    var cmod = rec.chapter ? d.modules.filter(function (x) { return x.id === rec.chapter; })[0] : null;
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a>' + (cmod ? ' / <a href="#/t/' + d.id + '/m/' + cmod.id + '">' + esc(cmod.title) + '</a>' : '') + '</div><h1>' + (cmod ? 'Resultado da prova do capítulo' : 'Resultado do simulado') + '</h1>' + (timeout ? '<p class="muted">O tempo acabou e a prova foi encerrada.</p>' : '') +
      '<div class="stat"><div><b class="score" style="font-size:1.8rem">' + p + '%</b><span>' + rec.correct + ' de ' + rec.n + ' acertos</span></div><div><b>' + fmtTime(rec.secs) + '</b><span>tempo gasto</span></div><div><b>' + target + '%</b><span>meta de referência</span></div><div><b>' + rec.unanswered + '</b><span>sem resposta</span></div></div>' +
      '<p>' + (cmod ? (ok ? 'Capítulo concluído com ' + p + '%. Você pode seguir para o próximo.' : 'Abaixo de ' + PASS_CHAP + '%. Revise as lições indicadas na revisão abaixo e refaça a prova.') : (ok ? 'Você ficou acima da meta de referência neste simulado.' : 'Você ficou abaixo da meta de referência neste simulado. Veja abaixo onde reforçar.')) + ' A meta é apenas uma referência de estudo' + (cmod || (d.exam && d.exam.passPercent) ? '' : ' (o critério oficial deve ser conferido no edital)') + '.</p>';
    if (cmod) {
      html += '<h2>Por lição</h2><table class="rep"><tr><th>Lição</th><th>Acertos</th><th></th></tr>' + cmod.units.filter(function (u) { return rec.byU && rec.byU[u.id]; }).map(function (u) {
        var b = rec.byU[u.id], a = pct(b[0], b[1]), cls = a >= 80 ? 'ok' : a >= 60 ? 'warn' : 'bad';
        return '<tr><td><a href="#/t/' + d.id + '/u/' + u.id + '">' + esc(u.title) + '</a></td><td>' + b[0] + '/' + b[1] + '</td><td><span class="pill ' + cls + '">' + a + '%</span></td></tr>';
      }).join('') + '</table>';
      var ix = d.modules.indexOf(cmod), nx = d.modules[ix + 1];
      html += '<div class="row noprint" style="margin:1rem 0"><a class="btn pri" href="' + (ok && nx ? '#/t/' + d.id + '/m/' + nx.id : '#/t/' + d.id + '/prova/' + cmod.id) + '">' + (ok && nx ? 'Próximo capítulo' : 'Refazer a prova') + '</a><a class="btn" href="#/t/' + d.id + '/m/' + cmod.id + '">Voltar ao capítulo</a>' + (ok ? '<a class="btn" href="#/t/' + d.id + '/prova/' + cmod.id + '">Refazer a prova</a>' : '') + '</div>';
    } else {
    html += '<h2>Por módulo</h2><table class="rep"><tr><th>Módulo</th><th>Acertos</th><th>Desempenho</th><th></th></tr>';
    d.modules.forEach(function (mod) {
      var b = rec.by[mod.id]; if (!b) return; var a = pct(b[0], b[1]), cls = a >= 80 ? 'ok' : a >= 60 ? 'warn' : 'bad';
      html += '<tr><td>' + esc(mod.title) + '</td><td>' + b[0] + '/' + b[1] + '</td><td><div class="bar ' + cls + '" style="width:140px"><i style="width:' + a + '%"></i></div></td><td><span class="pill ' + cls + '">' + a + '%</span></td></tr>';
    });
    html += '</table><div class="row noprint" style="margin:1rem 0"><a class="btn pri" href="#/t/' + d.id + '/relatorio">Relatório completo</a><a class="btn" href="#/t/' + d.id + '/sim">Novo simulado</a><a class="btn" href="#/t/' + d.id + '/reforco">Treino dos pontos fracos</a></div>';
    }
    html += '<h2>Revisão das questões</h2><div class="row noprint"><label class="chk"><input type="checkbox" id="onlyw"> Mostrar só as que errei ou deixei em branco</label></div><div id="rev"></div>';
    setApp(html);
    var host = document.getElementById('rev');
    function draw() {
      var only = document.getElementById('onlyw').checked; host.innerHTML = '';
      items.forEach(function (it, i) {
        var q = it.q, s = ans[i], good = isRight(q, s); if (only && good) return;
        var el = document.createElement('div'); el.className = 'q';
        var mu = meta[d.id].units[q.unit];
        el.innerHTML = '<div class="muted sm">Questão ' + (i + 1) + ' · ' + (good ? 'acertou' : (s.length ? 'errou' : 'em branco')) + '</div><div class="stem">' + safe(q.q) + '</div>' +
          q.options.map(function (o, oi) { var c = q.answer.indexOf(oi) >= 0 ? ' right' : (s.indexOf(oi) >= 0 ? ' wrong' : ''); return '<div class="opt locked' + c + '"><span>' + safe(o) + '</span></div>'; }).join('') +
          '<div class="explain ' + (good ? 'ok' : 'bad') + '">' + safe(q.explain || '') + '</div>' + (mu ? '<p class="sm"><a href="#/t/' + d.id + '/u/' + q.unit + '">Revisar a lição: ' + esc(mu.title) + '</a></p>' : '');
        host.appendChild(el);
      });
      if (!host.children.length) host.innerHTML = '<p class="empty">Nada a mostrar.</p>';
    }
    document.getElementById('onlyw').addEventListener('change', draw); draw();
  }

  /* ---------- relatório ---------- */
  function lineChart(sims) {
    if (sims.length < 2) return '<p class="empty">O gráfico de evolução aparece a partir do segundo simulado.</p>';
    var W = 560, H = 180, pad = 28, n = sims.length, pts = sims.map(function (s, i) { return [pad + i * (W - 2 * pad) / (n - 1), H - pad - (H - 2 * pad) * pct(s.correct, s.n) / 100, pct(s.correct, s.n)]; });
    var g = [0, 25, 50, 75, 100].map(function (v) { var y = H - pad - (H - 2 * pad) * v / 100; return '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + y + '" y2="' + y + '" stroke="currentColor" stroke-opacity=".15"/><text x="2" y="' + (y + 4) + '" font-size="10" fill="currentColor" fill-opacity=".6">' + v + '</text>'; }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Evolução do percentual de acertos nos simulados">' + g + '<polyline fill="none" stroke="var(--info)" stroke-width="2" points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' +
      pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5" fill="var(--info)"/><text x="' + p[0].toFixed(1) + '" y="' + (p[1] - 8).toFixed(1) + '" font-size="10" text-anchor="middle" fill="currentColor">' + p[2] + '</text>'; }).join('') + '</svg>';
  }
  function viewReport(d) {
    var t = ts(d.id), m = meta[d.id], s = trackSummary(d), st = modStats(d);
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Relatório: ' + esc(d.title) + '</h1><p class="muted sm">Gerado em ' + fmtDate(Date.now()) + '. Considera a última resposta dada a cada questão. Um módulo só é classificado depois de pelo menos 3 questões respondidas.</p>';
    html += '<div class="stat"><div><b>' + pct(s.done, s.units) + '%</b><span>lições concluídas</span></div><div><b>' + s.seen + '/' + s.qs + '</b><span>questões já vistas</span></div><div><b>' + (s.acc == null ? '-' : s.acc + '%') + '</b><span>acerto geral</span></div><div><b>' + s.sims + '</b><span>simulados</span></div></div>';
    var strong = st.filter(function (x) { return x.cls === 'ok'; }), weak = st.filter(function (x) { return x.cls === 'bad'; }), mid = st.filter(function (x) { return x.cls === 'warn'; }), nod = st.filter(function (x) { return x.cls === 'none'; });
    html += '<h2>Pontos fortes</h2>' + (strong.length ? '<ul>' + strong.map(function (x) { return '<li><b>' + esc(x.mod.title) + '</b>: ' + x.acc + '% em ' + x.seen + ' questões</li>'; }).join('') + '</ul>' : '<p class="empty">Ainda nenhum módulo com 80% ou mais em pelo menos 3 questões.</p>');
    html += '<h2>Pontos fracos e o que reforçar</h2>';
    if (!weak.length && !mid.length) html += '<p class="empty">Nenhum módulo abaixo de 80% por enquanto.</p>';
    else html += '<ul>' + weak.concat(mid).sort(function (a, b) { return a.acc - b.acc; }).map(function (x) { return '<li><b>' + esc(x.mod.title) + '</b>: ' + x.acc + '% (' + LABEL[x.cls].toLowerCase() + '). <a href="#/t/' + d.id + '/quiz/' + x.mod.id + '">Treinar o módulo</a></li>'; }).join('') + '</ul>';
    if (nod.length) html += '<p class="muted sm">Sem dados suficientes: ' + nod.map(function (x) { return esc(x.mod.title); }).join('; ') + '.</p>';
    var wu = weakUnits(d, 8);
    html += '<h2>Plano de reforço (lições mais ligadas aos seus erros)</h2>' + (wu.length ? '<ol>' + wu.map(function (w) { var u = m.units[w.uid]; return '<li><a href="#/t/' + d.id + '/u/' + w.uid + '">' + esc(u.title) + '</a> <span class="muted sm">(' + w.miss + ' erro' + (w.miss > 1 ? 's' : '') + ' em ' + w.seen + ' vistas)</span></li>'; }).join('') + '</ol>' : '<p class="empty">Quando houver erros registrados, as lições a revisar aparecem aqui, em ordem de prioridade.</p>');
    html += '<h2>Desempenho por módulo</h2><table class="rep"><tr><th>Módulo</th><th>Lições</th><th>Questões vistas</th><th>Acerto</th><th>Situação</th></tr>' + st.map(function (x) {
      return '<tr><td>' + esc(x.mod.title) + '</td><td>' + x.done + '/' + x.units + '</td><td>' + x.seen + '/' + x.total + '</td><td><div class="bar ' + (x.cls === 'none' ? '' : x.cls) + '" style="width:110px"><i style="width:' + (x.cls === 'none' ? 0 : (x.acc || 0)) + '%"></i></div></td><td><span class="pill ' + x.cls + '">' + LABEL[x.cls] + (x.acc != null ? ' ' + x.acc + '%' : '') + '</span></td></tr>';
    }).join('') + '</table>';
    // por nível
    var lv = { 1: [0, 0], 2: [0, 0], 3: [0, 0] };
    d.questions.forEach(function (q) { var a = t.att[q.id]; if (a) { var L = lv[q.level || 2] || (lv[q.level || 2] = [0, 0]); L[1]++; L[0] += a.lo; } });
    html += '<h2>Por nível de dificuldade</h2><table class="rep"><tr><th>Nível</th><th>Acerto</th><th>Questões vistas</th></tr>' + [1, 2, 3].map(function (k) { return '<tr><td>' + ['', 'Fácil', 'Médio', 'Difícil'][k] + '</td><td>' + (lv[k][1] ? pct(lv[k][0], lv[k][1]) + '%' : '-') + '</td><td>' + lv[k][1] + '</td></tr>'; }).join('') + '</table>';
    // tempo
    var ms = [], total = 0, cnt = 0; d.questions.forEach(function (q) { var a = t.att[q.id]; if (a && a.ms) { total += a.ms; cnt++; } });
    if (cnt) html += '<p class="muted sm">Tempo médio por questão nas respostas registradas: ' + Math.round(total / cnt / 1000) + ' s.</p>';
    html += '<h2>Evolução nos simulados</h2>' + lineChart(t.sims);
    if (t.sims.length) html += '<table class="rep"><tr><th>Data</th><th>Questões</th><th>Acertos</th><th>Tempo</th></tr>' + t.sims.slice().reverse().slice(0, 10).map(function (x) { return '<tr><td>' + fmtDate(x.ts) + '</td><td>' + x.n + '</td><td>' + pct(x.correct, x.n) + '% (' + x.correct + ')</td><td>' + fmtTime(x.secs) + '</td></tr>'; }).join('') + '</table>';
    html += '<div class="row noprint" style="margin-top:1.2rem"><a class="btn pri" href="#/t/' + d.id + '/reforco">Treino dos pontos fracos</a><a class="btn" href="#/t/' + d.id + '/erros">Caderno de erros</a><a class="btn" href="#/t/' + d.id + '/sim">Novo simulado</a><button type="button" id="prt">Imprimir ou salvar em PDF</button><button type="button" id="csv">Exportar CSV</button></div>';
    setApp(html);
    document.getElementById('prt').addEventListener('click', function () { window.print(); });
    document.getElementById('csv').addEventListener('click', function () {
      var rows = [['modulo', 'questoes_vistas', 'questoes_total', 'acerto_percentual', 'licoes_concluidas', 'licoes_total', 'situacao']].concat(st.map(function (x) { return [x.mod.title, x.seen, x.total, x.acc == null ? '' : x.acc, x.done, x.units, LABEL[x.cls]]; }));
      download(d.id + '-relatorio.csv', rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n'), 'text/csv');
    });
  }
  function viewGlobalReport() {
    allTracks().then(function (list) {
      var html = '<h1>Relatório geral</h1><p class="muted sm">Visão de todas as trilhas. Abra o relatório de cada uma para o plano de reforço detalhado.</p>';
      list.forEach(function (d) {
        var s = trackSummary(d), st = modStats(d), weak = st.filter(function (x) { return x.cls === 'bad' || x.cls === 'warn'; }).sort(function (a, b) { return a.acc - b.acc; }).slice(0, 3), strong = st.filter(function (x) { return x.cls === 'ok'; }).sort(function (a, b) { return b.acc - a.acc; }).slice(0, 3);
        html += '<div class="card" style="margin:1rem 0"><div class="row spread"><h3>' + esc(d.title) + '</h3><a href="#/t/' + d.id + '/relatorio">Relatório completo</a></div>' +
          '<p class="sm muted">' + s.done + '/' + s.units + ' lições · ' + s.seen + '/' + s.qs + ' questões vistas · acerto ' + (s.acc == null ? '-' : s.acc + '%') + ' · ' + s.sims + ' simulados</p>' +
          '<p class="sm"><b>Fortes:</b> ' + (strong.length ? strong.map(function (x) { return esc(x.mod.title) + ' (' + x.acc + '%)'; }).join('; ') : 'sem dados suficientes') + '</p>' +
          '<p class="sm"><b>Reforçar:</b> ' + (weak.length ? weak.map(function (x) { return esc(x.mod.title) + ' (' + x.acc + '%)'; }).join('; ') : 'nada abaixo de 80% por enquanto') + '</p></div>';
      });
      html += '<div class="row noprint"><button type="button" id="prt">Imprimir ou salvar em PDF</button></div>';
      setApp(html); document.getElementById('prt').addEventListener('click', function () { window.print(); });
    });
  }
  function viewSources(d) {
    var html = '<div class="crumbs"><a href="#/">Cursário</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Fontes e limites</h1>';
    if (d.exam && d.exam.sourceUrl) html += '<p>' + esc(d.exam.note || '') + ' <a href="' + esc(d.exam.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Fonte oficial</a></p>';
    if (d.notes && d.notes.length) html += '<ul>' + d.notes.map(function (n) { return '<li>' + esc(n).replace(/(https:\/\/[^\s)]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>') + '</li>'; }).join('') + '</ul>';
    var seen = {}, list = [];
    d.modules.forEach(function (mod) { mod.units.forEach(function (u) { (u.sources || []).forEach(function (s) { if (!seen[s.url]) { seen[s.url] = 1; list.push(s); } }); }); });
    if (list.length) html += '<h2>Páginas consultadas (' + list.length + ')</h2><ul>' + list.map(function (s) { return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title || s.url) + '</a></li>'; }).join('') + '</ul>';
    html += '<p class="muted sm">As questões são autorais, escritas para estudo, e não reproduzem provas reais. O conteúdo foi conferido nas fontes indicadas em cada lição, mas as regras oficiais mudam: confirme sempre no edital ou no site do exame antes de decidir algo importante.</p>';
    setApp(html);
  }

  /* ---------- exportação de relatório e tema ---------- */
  function download(name, text, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  document.getElementById('theme').addEventListener('click', function () {
    var r = document.documentElement, cur = r.getAttribute('data-theme') || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'), nx = cur === 'dark' ? 'light' : 'dark';
    r.setAttribute('data-theme', nx); try { localStorage.setItem('theme', nx); } catch (e) { /* sem armazenamento */ }
  });
  /* ---------- vinheta com a logo: troca de página e de conteúdo ---------- */
  var vig = document.createElement('div'), vigT = null, vigReady = false;
  vig.className = 'vignette'; vig.setAttribute('aria-hidden', 'true');
  vig.innerHTML = '<svg viewBox="0 0 64 64" focusable="false"><rect class="v-bg" width="64" height="64" rx="14"/><path class="v-mark" d="M16 20l16 28 16-28"/></svg>';
  document.body.appendChild(vig);
  function noMotion() { return document.documentElement.classList.contains('rm'); }
  function vigOff() { clearTimeout(vigT); if (!vig.classList.contains('is-on')) return; vigT = setTimeout(function () { vig.classList.remove('is-on'); }, 300); }
  window.addEventListener('hashchange', function () {
    if (noMotion() || !vigReady) return route();
    clearTimeout(vigT); vig.classList.add('is-on');
    setTimeout(route, 260);
    vigT = setTimeout(function () { vig.classList.remove('is-on'); }, 2500);   // segurança se a tela não for redesenhada
  });
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) vig.classList.remove('is-on'); });
  /* links para outras páginas do site (voltar ao site, privacidade): a logo cobre e a página seguinte continua */
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a[href]');
    if (!a || ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0 || a.target === '_blank' || a.hasAttribute('download') || noMotion()) return;
    var u; try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.origin !== location.origin || u.pathname === location.pathname) return;
    ev.preventDefault(); try { sessionStorage.setItem('vig', '1'); } catch (err) { /* sem armazenamento */ }
    vig.classList.add('is-on'); setTimeout(function () { location.href = a.href; }, 420);
  });
  window.addEventListener('beforeunload', function (e) { if (run) { e.preventDefault(); e.returnValue = ''; } });
  var armed = null;
  document.addEventListener('click', function (e) {
    var u = e.target.closest && e.target.closest('[data-unenr]');
    if (u) { var uid = u.getAttribute('data-unenr'); if (armed !== uid) { armed = uid; u.textContent = 'Confirmar cancelamento'; setTimeout(function () { armed = null; if (u.isConnected) u.textContent = 'Cancelar inscrição'; }, 4000); return; } armed = null; enroll(uid, false); location.hash = '#/'; return; }
    var b = e.target.closest && e.target.closest('[data-enr]'); if (!b) return;
    var id = b.getAttribute('data-enr'); enroll(id, true); nav(curH || []); route();
  });
  window.EstudosCore = { isHidden: isHidden, categories: categories, catOf: catOf, mine: mine, enrolled: enrolled, enroll: enroll, renderNav: function () { nav(curH || []); }, applyCatalog: applyCatalog, COVERS: COVERS, ALL: ALL, CAT: function () { return CAT; }, fetchTrack: fetchTrack, safe: safe, ts: ts, save: save, meta: meta, cache: cache, TRACKS: TRACKS, esc: esc, pct: pct, setApp: setApp, navName: navName, fmtMin: fmtMin, fmtDate: fmtDate, safe: safe, sessionView: sessionView, download: download, modStats: modStats, trackSummary: trackSummary, rerender: route };
  allTracks().then(function () { route(); setTimeout(function () { vigReady = true; }, 400); });
})();
