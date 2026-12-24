/* Plataforma de estudos: lições, verificação de conhecimento, simulado e relatório.
   Tudo roda no navegador. O progresso fica em localStorage (chave estudos:v1). */
(function () {
  'use strict';

  var TRACKS = [
    { id: 'trt23', file: 'data/trt23.json' },
    { id: 'az900', file: 'data/az900.json' },
    { id: 'az104', file: 'data/az104.json' },
    { id: 'ingles', file: 'data/ingles.json' }
  ];
  var KEY = 'estudos:v1';
  var cache = {};     // id -> track json (ou null se indisponível)
  var meta = {};      // id -> índices (unidades, questões)
  var app = document.getElementById('app');
  var run = null;     // sessão de prova em andamento

  /* ---------- utilidades ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pct(n, d) { return d ? Math.round(100 * n / d) : 0; }
  function fmtTime(s) { s = Math.max(0, Math.round(s)); var m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  function fmtDate(t) { var d = new Date(t); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  var OK_TAGS = 'p h4 ul ol li b i em strong code pre br table thead tbody tr th td a div span svg g rect text line path circle ellipse defs marker polygon polyline tspan'.split(' ');
  var OK_ATTR = 'class href cx cy d fill font-family font-size font-weight height id marker-end markerHeight markerWidth orient r refX refY rx ry stroke stroke-dasharray stroke-linecap stroke-linejoin stroke-width text-anchor transform viewBox width x y x1 y1 x2 y2 points markerUnits colspan rowspan lang'.split(' ');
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
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* armazenamento indisponível */ } }
  function ts(id) {
    var s = load();
    if (!s.tracks[id]) s.tracks[id] = { done: {}, att: {}, sims: [] };
    return s.tracks[id];
  }
  function record(id, q, ok, mode, ms) {
    var t = ts(id), a = t.att[q.id] || (t.att[q.id] = { n: 0, c: 0, lo: 0, t: 0, h: [] });
    a.n++; if (ok) a.c++; a.lo = ok ? 1 : 0; a.t = Date.now(); a.h.push(ok ? 1 : 0); if (a.h.length > 6) a.h.shift();
    if (ms) a.ms = Math.round(ms);
  }

  /* ---------- dados ---------- */
  function fetchTrack(id) {
    if (id in cache) return Promise.resolve(cache[id]);
    var f = TRACKS.filter(function (t) { return t.id === id; })[0];
    if (!f) return Promise.resolve(null);
    return fetch(f.file).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      cache[id] = d; index(d); return d;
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
  function allTracks() { return Promise.all(TRACKS.map(function (t) { return fetchTrack(t.id); })).then(function (a) { return a.filter(Boolean); }); }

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
    var h = (location.hash || '#/').replace(/^#/, '').split('/').filter(Boolean).map(decodeURIComponent);
    if (run) { if (run.timer) clearInterval(run.timer); run = null; }
    nav(h);
    if (!h.length) return viewHome();
    if (h[0] === 'relatorio') return viewGlobalReport();
    if (h[0] === 't' && h[1]) {
      return fetchTrack(h[1]).then(function (d) {
        if (!d) return setApp('<p class="empty">Esta trilha ainda não está disponível.</p><p><a href="#/">Voltar</a></p>');
        var sub = h[2];
        if (!sub) return viewTrack(d);
        if (sub === 'u' && h[3]) return viewUnit(d, h[3]);
        if (sub === 'quiz' && h[3]) return viewQuiz(d, h[3]);
        if (sub === 'sim') return viewSimSetup(d);
        if (sub === 'reforco') return startReinforce(d);
        if (sub === 'erros') return startErrors(d);
        if (sub === 'relatorio') return viewReport(d);
        if (sub === 'fontes') return viewSources(d);
        viewTrack(d);
      });
    }
    viewHome();
  }
  function setApp(html) { app.innerHTML = html; window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  function nav(h) {
    var el = document.getElementById('topnav'); if (!el) return;
    el.innerHTML = TRACKS.map(function (t) {
      var d = cache[t.id]; var title = d ? d.short || d.title : t.id;
      return '<a href="#/t/' + t.id + '"' + (h[0] === 't' && h[1] === t.id ? ' class="on"' : '') + '>' + esc(navName(t.id, title)) + '</a>';
    }).join('') + '<a href="#/relatorio"' + (h[0] === 'relatorio' ? ' class="on"' : '') + '>Relatório geral</a>';
  }
  function navName(id, title) { return { trt23: 'TRT-23', az900: 'AZ-900', az104: 'AZ-104', ingles: 'Inglês' }[id] || title; }

  /* ---------- telas ---------- */
  function viewHome() {
    allTracks().then(function (list) {
      nav([]);
      var html = '<h1>Estudos</h1><p class="muted">Trilhas com lições curtas, verificação de conhecimento, simulados e um relatório que mostra o que está forte e o que precisa de reforço.</p><div class="grid">';
      TRACKS.forEach(function (t) {
        var d = cache[t.id];
        if (!d) { html += '<div class="card"><h3>' + esc(navName(t.id, t.id)) + '</h3><p class="muted sm">Em preparação.</p></div>'; return; }
        var s = trackSummary(d);
        html += '<a class="card" href="#/t/' + d.id + '"><span class="tag">' + esc(kindName(d.kind)) + '</span><h3 style="margin-top:.6rem">' + esc(d.title) + '</h3>' +
          '<p class="muted sm">' + esc(d.subtitle || '') + '</p>' +
          '<div class="bar" aria-hidden="true"><i style="width:' + pct(s.done, s.units) + '%"></i></div>' +
          '<p class="sm muted" style="margin:.4rem 0 0">' + s.done + ' de ' + s.units + ' unidades concluídas<br>' + s.qs + ' questões no banco' +
          (s.acc != null ? '<br>Acerto atual: <b>' + s.acc + '%</b>' : '') + (s.last ? '<br>Último simulado: <b>' + pct(s.last.correct, s.last.n) + '%</b>' : '') + '</p></a>';
      });
      html += '</div>';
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
  function kindName(k) { return { concurso: 'Concurso público', certificacao: 'Certificação', idioma: 'Idioma' }[k] || k; }

  function viewTrack(d) {
    var s = trackSummary(d), st = modStats(d), t = ts(d.id);
    var html = '<div class="crumbs"><a href="#/">Estudos</a> / ' + esc(navName(d.id)) + '</div><h1>' + esc(d.title) + '</h1><p class="muted">' + esc(d.subtitle || '') + '</p>';
    if (d.exam) html += '<p class="sm muted">' + esc(d.exam.note || '') + (d.exam.sourceUrl ? ' <a href="' + esc(d.exam.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Fonte</a>' : '') + '</p>';
    html += '<div class="stat"><div><b>' + pct(s.done, s.units) + '%</b><span>' + s.done + ' de ' + s.units + ' unidades</span></div><div><b>' + s.qs + '</b><span>questões no banco</span></div><div><b>' + (s.acc == null ? '-' : s.acc + '%') + '</b><span>acerto nas questões vistas</span></div><div><b>' + s.sims + '</b><span>simulados feitos</span></div></div>';
    html += '<div class="row noprint"><a class="btn pri" href="#/t/' + d.id + '/sim">Fazer simulado</a><a class="btn" href="#/t/' + d.id + '/reforco">Treino dos pontos fracos</a><a class="btn" href="#/t/' + d.id + '/erros">Caderno de erros</a><a class="btn" href="#/t/' + d.id + '/relatorio">Relatório</a><a class="btn" href="#/t/' + d.id + '/fontes">Fontes</a></div>';
    var next = meta[d.id].order.filter(function (u) { return !t.done[u]; })[0];
    if (next) html += '<p style="margin-top:1rem"><a class="btn" href="#/t/' + d.id + '/u/' + next + '">Continuar de onde parou: ' + esc(meta[d.id].units[next].title) + '</a></p>';
    html += '<h2>Conteúdo</h2><div class="field"><label for="busca">Buscar unidade</label><input id="busca" type="search" placeholder="Digite parte do título" style="font:inherit;padding:.45rem .6rem;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--text)"></div><div id="mods">';
    st.forEach(function (x) {
      html += '<details class="mod"' + (st.length <= 4 ? ' open' : '') + '><summary><span><b>' + esc(x.mod.title) + '</b>' + (x.mod.weight ? ' <span class="tag">' + esc(x.mod.weight) + '</span>' : '') + '<br><span class="muted sm">' + esc(x.mod.summary || '') + '</span></span>' +
        '<span class="row" style="flex:none"><span class="muted sm">' + x.done + '/' + x.units + '</span><span class="pill ' + x.cls + '">' + LABEL[x.cls] + (x.acc != null ? ' ' + x.acc + '%' : '') + '</span></span></summary><div class="units">';
      x.mod.units.forEach(function (u) {
        html += '<a class="unit" data-t="' + esc(u.title.toLowerCase()) + '" href="#/t/' + d.id + '/u/' + u.id + '"><span class="dot' + (t.done[u.id] ? ' done' : '') + '">' + (t.done[u.id] ? '✓' : '') + '</span><span style="flex:1">' + esc(u.title) + '</span><span class="muted sm">' + (u.minutes || '') + (u.minutes ? ' min' : '') + '</span></a>';
      });
      html += '<div style="padding:.6rem 1rem" class="noprint"><a class="btn sm" href="#/t/' + d.id + '/quiz/' + x.mod.id + '">Verificação do módulo (' + x.total + ' questões)</a></div></div></details>';
    });
    html += '</div>';
    setApp(html);
    var b = document.getElementById('busca');
    if (b) b.addEventListener('input', function () {
      var v = b.value.toLowerCase();
      Array.prototype.forEach.call(document.querySelectorAll('.unit'), function (a) { a.style.display = !v || a.getAttribute('data-t').indexOf(v) >= 0 ? '' : 'none'; });
      if (v) Array.prototype.forEach.call(document.querySelectorAll('details.mod'), function (x) { x.open = true; });
    });
  }

  function viewUnit(d, uid) {
    var m = meta[d.id], u = m.units[uid]; if (!u) return viewTrack(d);
    var i = m.order.indexOf(uid), prev = m.order[i - 1], nxt = m.order[i + 1], t = ts(d.id), mod = d.modules.filter(function (x) { return x.id === m.modOf[uid]; })[0];
    var html = '<div class="crumbs"><a href="#/">Estudos</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a> / ' + esc(mod.title) + '</div><h1>' + esc(u.title) + '</h1>' +
      '<div class="lesson">' + safe(u.html) + '</div>';
    var src = '';
    if (u.basis) src += '<p class="sm muted"><b>Base:</b> ' + esc(u.basis) + '</p>';
    if (u.sources && u.sources.length) src += '<p class="sm muted"><b>Fontes:</b> ' + u.sources.map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title || s.url) + '</a>'; }).join(' · ') + '</p>';
    html += src;
    var qs = m.byUnit[uid];
    if (qs.length) {
      html += '<h2>Verificação de conhecimento</h2><div id="uq"></div>';
    }
    html += '<div class="row spread noprint" style="margin-top:1.2rem"><span>' + (prev ? '<a class="btn" href="#/t/' + d.id + '/u/' + prev + '">Anterior</a>' : '') + '</span>' +
      '<button id="mark" class="' + (t.done[uid] ? '' : 'pri') + '" type="button">' + (t.done[uid] ? 'Desmarcar como concluída' : 'Marcar como concluída') + '</button>' +
      '<span>' + (nxt ? '<a class="btn" href="#/t/' + d.id + '/u/' + nxt + '">Próxima</a>' : '<a class="btn" href="#/t/' + d.id + '">Voltar ao conteúdo</a>') + '</span></div>';
    setApp(html);
    document.getElementById('mark').addEventListener('click', function () {
      if (t.done[uid]) delete t.done[uid]; else t.done[uid] = Date.now();
      save(); viewUnit(d, uid);
    });
    if (qs.length) { var host = document.getElementById('uq'); qs.forEach(function (q, k) { host.appendChild(questionEl(d, q, k + 1, { feedback: true, mode: 'unit' })); }); }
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
      if (o.onAnswer) o.onAnswer(ok);
    });
    return box;
  }

  /* ---------- verificação de módulo / reforço / erros (feedback imediato) ---------- */
  function sessionView(d, title, qs, back) {
    var html = '<div class="crumbs"><a href="#/">Estudos</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>' + esc(title) + '</h1>';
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
    var html = '<div class="crumbs"><a href="#/">Estudos</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Simulado</h1>' +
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
  function startRun(d, qs, secs) {
    run = { d: d, items: qs.map(prepare), ans: qs.map(function () { return []; }), flags: {}, cur: 0, secs: secs, left: secs, start: Date.now(), times: qs.map(function () { return 0; }), mark: Date.now() };
    renderRun();
    if (secs) run.timer = setInterval(function () {
      run.left = Math.max(0, run.secs - Math.round((Date.now() - run.start) / 1000));
      var el = document.getElementById('tm'); if (el) el.textContent = fmtTime(run.left);
      if (run.left <= 0) finishRun(true);
    }, 1000);
  }
  function renderRun() {
    var r = run, it = r.items[r.cur], q = it.q, multi = q.type === 'multi', sel = r.ans[r.cur];
    var html = '<div class="row spread"><b>Simulado: ' + esc(navName(r.d.id)) + '</b><span>' + (r.secs ? 'Tempo restante <span class="timer" id="tm">' + fmtTime(r.left) + '</span>' : 'Sem limite de tempo') + '</span></div>' +
      '<div class="nav" role="navigation" aria-label="Questões">' + r.items.map(function (_, i) { return '<button type="button" data-i="' + i + '" class="' + (i === r.cur ? 'cur ' : '') + (r.ans[i].length ? 'ans ' : '') + (r.flags[i] ? 'flag' : '') + '">' + (i + 1) + '</button>'; }).join('') + '</div>' +
      '<div class="q"><div class="muted sm">Questão ' + (r.cur + 1) + ' de ' + r.items.length + (multi ? ' · selecione todas as corretas' : '') + '</div><div class="stem">' + safe(q.q) + '</div>' +
      it.order.map(function (oi) { return '<label class="opt' + (sel.indexOf(oi) >= 0 ? ' sel' : '') + '"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="rq" value="' + oi + '"' + (sel.indexOf(oi) >= 0 ? ' checked' : '') + '><span>' + safe(q.options[oi]) + '</span></label>'; }).join('') + '</div>' +
      '<div class="row spread"><span class="row"><button type="button" id="pv"' + (r.cur ? '' : ' disabled') + '>Anterior</button><button type="button" id="nx"' + (r.cur < r.items.length - 1 ? '' : ' disabled') + '>Próxima</button><button type="button" id="fl">' + (r.flags[r.cur] ? 'Desmarcar revisão' : 'Marcar para revisar') + '</button></span><button type="button" class="pri" id="fin">Finalizar</button></div>';
    setApp(html);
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
    var d = r.d, by = {}, correct = 0, wrong = [], t = ts(d.id), m = meta[d.id];
    r.items.forEach(function (it, i) {
      var q = it.q, ok = isRight(q, r.ans[i]); if (ok) correct++; else wrong.push(q.id);
      var b = by[q.module] || (by[q.module] = [0, 0]); b[1]++; if (ok) b[0]++;
      if (r.ans[i].length || true) record(d.id, q, ok, 'sim', r.times[i] * 1000);
    });
    var secs = Math.round((Date.now() - r.start) / 1000);
    var rec = { ts: Date.now(), n: r.items.length, correct: correct, secs: secs, limit: r.secs, by: by, wrong: wrong, unanswered: r.ans.filter(function (a) { return !a.length; }).length };
    t.sims.push(rec); save();
    var items = r.items, ans = r.ans; run = null;
    viewResult(d, rec, items, ans, timeout);
  }
  function viewResult(d, rec, items, ans, timeout) {
    var target = (d.exam && d.exam.passPercent) || 70, p = pct(rec.correct, rec.n), ok = p >= target;
    var html = '<div class="crumbs"><a href="#/">Estudos</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Resultado do simulado</h1>' + (timeout ? '<p class="muted">O tempo acabou e a prova foi encerrada.</p>' : '') +
      '<div class="stat"><div><b class="score" style="font-size:1.8rem">' + p + '%</b><span>' + rec.correct + ' de ' + rec.n + ' acertos</span></div><div><b>' + fmtTime(rec.secs) + '</b><span>tempo gasto</span></div><div><b>' + target + '%</b><span>meta de referência</span></div><div><b>' + rec.unanswered + '</b><span>sem resposta</span></div></div>' +
      '<p>' + (ok ? 'Você ficou acima da meta de referência neste simulado.' : 'Você ficou abaixo da meta de referência neste simulado. Veja abaixo onde reforçar.') + ' A meta é apenas uma referência de estudo' + (d.exam && d.exam.passPercent ? '' : ' (o critério oficial deve ser conferido no edital)') + '.</p>';
    html += '<h2>Por módulo</h2><table class="rep"><tr><th>Módulo</th><th>Acertos</th><th>Desempenho</th><th></th></tr>';
    d.modules.forEach(function (mod) {
      var b = rec.by[mod.id]; if (!b) return; var a = pct(b[0], b[1]), cls = a >= 80 ? 'ok' : a >= 60 ? 'warn' : 'bad';
      html += '<tr><td>' + esc(mod.title) + '</td><td>' + b[0] + '/' + b[1] + '</td><td><div class="bar ' + cls + '" style="width:140px"><i style="width:' + a + '%"></i></div></td><td><span class="pill ' + cls + '">' + a + '%</span></td></tr>';
    });
    html += '</table><div class="row noprint" style="margin:1rem 0"><a class="btn pri" href="#/t/' + d.id + '/relatorio">Relatório completo</a><a class="btn" href="#/t/' + d.id + '/sim">Novo simulado</a><a class="btn" href="#/t/' + d.id + '/reforco">Treino dos pontos fracos</a></div>';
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
    var html = '<div class="crumbs"><a href="#/">Estudos</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Relatório: ' + esc(d.title) + '</h1><p class="muted sm">Gerado em ' + fmtDate(Date.now()) + '. Considera a última resposta dada a cada questão. Um módulo só é classificado depois de pelo menos 3 questões respondidas.</p>';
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
    var html = '<div class="crumbs"><a href="#/">Estudos</a> / <a href="#/t/' + d.id + '">' + esc(navName(d.id)) + '</a></div><h1>Fontes e limites</h1>';
    if (d.exam && d.exam.sourceUrl) html += '<p>' + esc(d.exam.note || '') + ' <a href="' + esc(d.exam.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Fonte oficial</a></p>';
    if (d.notes && d.notes.length) html += '<ul>' + d.notes.map(function (n) { return '<li>' + esc(n).replace(/(https:\/\/[^\s)]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>') + '</li>'; }).join('') + '</ul>';
    var seen = {}, list = [];
    d.modules.forEach(function (mod) { mod.units.forEach(function (u) { (u.sources || []).forEach(function (s) { if (!seen[s.url]) { seen[s.url] = 1; list.push(s); } }); }); });
    if (list.length) html += '<h2>Páginas consultadas (' + list.length + ')</h2><ul>' + list.map(function (s) { return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title || s.url) + '</a></li>'; }).join('') + '</ul>';
    html += '<p class="muted sm">As questões são autorais, escritas para estudo, e não reproduzem provas reais. O conteúdo foi conferido nas fontes indicadas em cada lição, mas as regras oficiais mudam: confirme sempre no edital ou no site do exame antes de decidir algo importante.</p>';
    setApp(html);
  }

  /* ---------- backup e tema ---------- */
  function download(name, text, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  document.getElementById('backup').addEventListener('click', function () {
    var c = document.createElement('div'); c.className = 'card'; c.style.cssText = 'position:fixed;right:1rem;bottom:1rem;z-index:9;max-width:340px';
    c.innerHTML = '<h3>Backup do progresso</h3><p class="sm muted">Exporte para guardar ou levar para outro navegador. Importar substitui o progresso atual.</p><div class="row"><button type="button" id="bx" class="pri">Exportar</button><button type="button" id="bi">Importar</button><button type="button" id="bc" class="ghost">Fechar</button></div><input type="file" id="bf" accept="application/json" hidden>';
    document.body.appendChild(c);
    c.querySelector('#bc').onclick = function () { c.remove(); };
    c.querySelector('#bx').onclick = function () { download('estudos-progresso-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(load())); };
    c.querySelector('#bi').onclick = function () { c.querySelector('#bf').click(); };
    c.querySelector('#bf').onchange = function (e) {
      var f = e.target.files[0]; if (!f) return; var rd = new FileReader();
      rd.onload = function () { try { var j = JSON.parse(rd.result); if (!j || typeof j.tracks !== 'object') throw 0; if (!window.confirm('Substituir o progresso atual pelo arquivo importado?')) return; mem = j; save(); c.remove(); route(); } catch (x) { window.alert('Arquivo inválido.'); } };
      rd.readAsText(f);
    };
  });
  document.getElementById('theme').addEventListener('click', function () {
    var r = document.documentElement, cur = r.getAttribute('data-theme') || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'), nx = cur === 'dark' ? 'light' : 'dark';
    r.setAttribute('data-theme', nx); try { localStorage.setItem('theme', nx); } catch (e) { /* sem armazenamento */ }
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', function (e) { if (run) { e.preventDefault(); e.returnValue = ''; } });
  allTracks().then(route);
})();
