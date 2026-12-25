/* Recursos de estudo: retomar, revisão espaçada, busca, caderno, metas, selos, certificado,
   domínios do exame, plano de estudo, lembretes, turmas, acessibilidade e modo offline.
   Depende de window.EstudosCore (estudos.js). O progresso extra vive no mesmo objeto sincronizado. */
(function () {
  'use strict';
  var C = window.EstudosCore;
  if (!C) return;
  var esc = C.esc, pct = C.pct, DAY = 864e5;
  var INTERVALS = [1, 3, 7, 14, 30];       // dias entre revisões
  var GOALS = [5, 10, 20, 30, 50];
  var G = '_g';                            // pseudo-trilha com dados globais (meta, selos, turmas)

  function g() { return C.ts(G); }
  function pad(n) { return ('0' + n).slice(-2); }
  function dkey(t) { var d = new Date(t || Date.now()); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function tracks() { return C.TRACKS.map(function (t) { return C.cache[t.id]; }).filter(Boolean); }
  function plain(html) { return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim(); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function A(href, text, cls) { return '<a' + (cls ? ' class="' + cls + '"' : '') + ' href="' + href + '">' + text + '</a>'; }
  function crumbs(d, extra) { return '<div class="crumbs"><a href="#/">Estudos</a>' + (d ? ' / <a href="#/t/' + d.id + '">' + esc(C.navName(d.id)) + '</a>' : '') + (extra ? ' / ' + extra : '') + '</div>'; }

  /* ---------- aviso rápido (região viva) ---------- */
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = msg; t.className = 'show';
    clearTimeout(toast.h); toast.h = setTimeout(function () { t.className = ''; }, 6000);
  }

  /* ---------- atividade diária, meta e sequência ---------- */
  function day(k) { var x = g(); if (!x.days) x.days = {}; return x.days[k || dkey()] || (x.days[k || dkey()] = { q: 0, u: 0 }); }
  function goalN() { var x = g(); return (x.goal && x.goal.n) || 10; }
  function streak() {
    var x = g().days || {}, n = 0, t = Date.now();
    function act(k) { var v = x[k]; return v && (v.q > 0 || v.u > 0); }
    if (!act(dkey(t))) t -= DAY;
    while (act(dkey(t))) { n++; t -= DAY; }
    return n;
  }

  /* ---------- revisão espaçada ---------- */
  function dueList(d) {
    var t = C.ts(d.id), now = Date.now(), r = t.rev || {};
    return d.questions.filter(function (q) { var e = r[q.id]; return e && e.d > 0 && e.d <= now; })
      .sort(function (a, b) { return r[a.id].d - r[b.id].d; });
  }
  function nextDue(d) {
    var r = C.ts(d.id).rev || {}, m = 0;
    Object.keys(r).forEach(function (k) { if (r[k].d > 0 && (!m || r[k].d < m)) m = r[k].d; });
    return m;
  }
  function onAnswer(id, q, ok) {
    var t = C.ts(id), r = t.rev || (t.rev = {}), cur = r[q.id], now = Date.now();
    if (!ok) r[q.id] = { s: 0, d: now + DAY, t: now };
    else if (cur && cur.d > 0 && cur.d <= now) {
      var s = cur.s + 1;
      r[q.id] = s >= INTERVALS.length ? { s: s, d: 0, t: now } : { s: s, d: now + INTERVALS[s] * DAY, t: now };
    }
    day().q++;
  }
  function onUnitDone() { day().u++; }
  function viewReview(d) {
    var due = dueList(d);
    if (!due.length) {
      var nd = nextDue(d);
      return C.setApp(crumbs(d, 'Revisão') + '<h1>Revisão espaçada</h1><p class="lead">Nada para revisar agora.</p><p class="muted">' + (nd ? 'A próxima revisão está prevista para ' + C.fmtDate(nd) + '.' : 'Quando você errar uma questão, ela volta aqui depois de 1, 3, 7, 14 e 30 dias.') + '</p><p class="muted sm">Cada acerto na revisão aumenta o intervalo; cada erro reinicia o ciclo. Revisar em intervalos crescentes é uma técnica de prática de recuperação apoiada em pesquisa sobre memória.</p><p>' + A('#/t/' + d.id, 'Voltar ao curso', 'btn') + '</p>');
    }
    C.sessionView(d, 'Revisão espaçada (' + due.length + ' para hoje)', due.slice(0, 20), '#/t/' + d.id);
  }

  /* ---------- continuar de onde parou ---------- */
  function onUnitView(d, u) {
    var t = C.ts(d.id), now = Date.now();
    t.last = { u: u.id, ts: now };
    var x = g(); x.lastTrack = { id: d.id, ts: now };
    C.save();
  }
  function resumeInfo() {
    var x = g().lastTrack; if (!x) return null;
    var d = C.cache[x.id]; if (!d) return null;
    var l = C.ts(d.id).last, u = l && C.meta[d.id].units[l.u]; if (!u) return null;
    return { d: d, u: u };
  }

  /* ---------- favoritos e anotações ---------- */
  function isFav(d, key) { var f = (C.ts(d.id).fav || {})[key]; return !!(f && f.on); }
  function setFav(d, key, on) { var t = C.ts(d.id); if (!t.fav) t.fav = {}; t.fav[key] = { on: on, ts: Date.now() }; C.save(); }
  function unitTools(d, u) {
    var host = document.querySelector('.unitnav'); if (!host) return;
    var t = C.ts(d.id), note = ((t.notes || {})[u.id] || {}).t || '';
    var s = document.createElement('section'); s.className = 'tools noprint'; s.setAttribute('aria-label', 'Favorito e anotações');
    s.innerHTML = '<h2>Suas anotações</h2><div class="row"><button type="button" id="favu" aria-pressed="' + isFav(d, 'u:' + u.id) + '">' + (isFav(d, 'u:' + u.id) ? 'Remover dos favoritos' : 'Favoritar esta lição') + '</button><span class="muted sm">Fica salvo na sua conta. ' + A('#/caderno', 'Abrir caderno') + '</span></div><p class="hint">Atalhos no computador: Alt + seta esquerda volta uma lição; Alt + seta direita conclui e continua.</p>' +
      '<label class="sm muted" for="note" style="display:block;margin-top:.6rem">Anotação desta lição (até 2000 caracteres, texto simples)</label><textarea id="note" maxlength="2000" rows="4"></textarea><span class="sm muted" id="note-st" role="status"></span>';
    host.parentNode.insertBefore(s, host);
    var ta = s.querySelector('#note'); ta.value = note;
    var tm = null;
    ta.addEventListener('input', function () {
      document.getElementById('note-st').textContent = 'Salvando...';
      clearTimeout(tm); tm = setTimeout(function () {
        var tt = C.ts(d.id); if (!tt.notes) tt.notes = {};
        tt.notes[u.id] = { t: ta.value.slice(0, 2000), ts: Date.now() }; C.save();
        var st = document.getElementById('note-st'); if (st) st.textContent = 'Salvo.';
      }, 700);
    });
    s.querySelector('#favu').addEventListener('click', function (e) {
      var b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true'; setFav(d, 'u:' + u.id, on);
      b.setAttribute('aria-pressed', on); b.textContent = on ? 'Remover dos favoritos' : 'Favoritar esta lição';
    });
  }
  function qInit(box, d, q) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ghost qfav noprint';
    function paint() { var on = isFav(d, 'q:' + q.id); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Favorita' : 'Favoritar'; b.setAttribute('aria-label', on ? 'Remover questão dos favoritos' : 'Favoritar questão'); }
    paint(); b.addEventListener('click', function () { setFav(d, 'q:' + q.id, !isFav(d, 'q:' + q.id)); paint(); });
    box.insertBefore(b, box.firstChild);
  }
  function qAfter(box, d, q, ok, sel) {
    var fb = box.querySelector('.fb'); if (!fb) return;
    var u = C.meta[d.id].units[q.unit], html = '';
    if (q.why && q.why.length) {
      var rows = q.options.map(function (o, i) { return q.why[i] ? '<li><b>' + C.safe(o) + '</b>: ' + C.safe(q.why[i]) + '</li>' : ''; }).join('');
      if (rows) html += '<details class="why"><summary>Por que cada alternativa</summary><ul>' + rows + '</ul></details>';
    }
    if (u) html += '<p class="sm" style="margin:.4rem 0 0">' + A('#/t/' + d.id + '/u/' + q.unit, 'Ver na lição: ' + esc(u.title)) + '</p>';
    if (html) fb.insertAdjacentHTML('beforeend', html);
  }
  function viewNotebook() {
    var favU = [], favQ = [], notes = [];
    tracks().forEach(function (d) {
      var t = C.ts(d.id), m = C.meta[d.id];
      Object.keys(t.fav || {}).forEach(function (k) {
        if (!t.fav[k].on) return;
        if (k.indexOf('u:') === 0 && m.units[k.slice(2)]) favU.push({ d: d, u: m.units[k.slice(2)], ts: t.fav[k].ts });
        if (k.indexOf('q:') === 0 && m.qs[k.slice(2)]) favQ.push({ d: d, q: m.qs[k.slice(2)], ts: t.fav[k].ts });
      });
      Object.keys(t.notes || {}).forEach(function (uid) { var n = t.notes[uid]; if (n.t && m.units[uid]) notes.push({ d: d, u: m.units[uid], n: n }); });
    });
    var h = crumbs(null, 'Caderno') + '<h1>Caderno</h1><p class="muted">Suas anotações e favoritos de todas as trilhas. Ficam salvos na sua conta.</p>';
    h += '<h2>Anotações (' + notes.length + ')</h2>' + (notes.length ? notes.sort(function (a, b) { return b.n.ts - a.n.ts; }).map(function (x) { return '<div class="card" style="margin:.6rem 0"><b>' + A('#/t/' + x.d.id + '/u/' + x.u.id, esc(x.u.title)) + '</b> <span class="muted sm">' + esc(C.navName(x.d.id)) + ' · ' + C.fmtDate(x.n.ts) + '</span><p class="note-t">' + esc(x.n.t) + '</p></div>'; }).join('') : '<p class="empty">Você ainda não escreveu anotações. Elas aparecem no fim de cada lição.</p>');
    h += '<h2>Lições favoritas (' + favU.length + ')</h2>' + (favU.length ? '<ul>' + favU.sort(function (a, b) { return b.ts - a.ts; }).map(function (x) { return '<li>' + A('#/t/' + x.d.id + '/u/' + x.u.id, esc(x.u.title)) + ' <span class="muted sm">' + esc(C.navName(x.d.id)) + '</span></li>'; }).join('') + '</ul>' : '<p class="empty">Nenhuma lição favoritada.</p>');
    h += '<h2>Questões favoritas (' + favQ.length + ')</h2>' + (favQ.length ? favQ.sort(function (a, b) { return b.ts - a.ts; }).map(function (x) { return '<div class="card" style="margin:.6rem 0"><div class="muted sm">' + esc(C.navName(x.d.id)) + '</div><div class="stem">' + C.safe(x.q.q) + '</div><p class="sm" style="margin:.4rem 0 0">' + A('#/t/' + x.d.id + '/u/' + x.q.unit, 'Ver na lição') + '</p></div>'; }).join('') : '<p class="empty">Nenhuma questão favoritada. Use o botão Favoritar no canto da questão.</p>');
    C.setApp(h);
  }

  /* ---------- busca ---------- */
  var idx = null;
  function buildIndex() {
    idx = [];
    tracks().forEach(function (d) { d.modules.forEach(function (mod) { mod.units.forEach(function (u) { var tx = plain(u.html); idx.push({ d: d, mod: mod, u: u, tx: tx, nt: norm(u.title), nx: norm(tx) }); }); }); });
  }
  function search(qs) {
    if (!idx) buildIndex();
    var toks = norm(qs).split(/\s+/).filter(function (x) { return x.length > 1; });
    if (!toks.length) return [];
    var out = [];
    idx.forEach(function (e) {
      var sc = 0, ok = true;
      toks.forEach(function (tk) {
        var inT = e.nt.indexOf(tk) >= 0, c = 0, p = -1;
        while ((p = e.nx.indexOf(tk, p + 1)) >= 0 && c < 20) c++;
        if (!inT && !c) ok = false; sc += (inT ? 8 : 0) + c;
      });
      if (ok) out.push({ e: e, sc: sc });
    });
    out.sort(function (a, b) { return b.sc - a.sc; });
    return out.slice(0, 30).map(function (o) {
      var e = o.e, p = e.nx.indexOf(toks[0]); if (p < 0) p = 0;
      var from = Math.max(0, p - 60), sn = e.tx.slice(from, from + 200);
      var html = esc(sn);
      toks.forEach(function (tk) { html = html.replace(new RegExp('(' + tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); });
      return { e: e, snip: (from ? '... ' : '') + html + ' ...' };
    });
  }
  function viewSearch(qs) {
    var res = search(qs);
    var h = crumbs(null, 'Busca') + '<h1>Busca</h1><form id="srch2" class="row noprint" role="search"><input type="search" id="q2" value="' + esc(qs) + '" aria-label="Buscar nos cursos" placeholder="Termo ou comando"><button class="pri" type="submit">Buscar</button></form>';
    if (!qs) h += '<p class="muted">Digite um termo para procurar nas lições de todas as trilhas.</p>';
    else h += '<p class="muted">' + res.length + ' resultado' + (res.length === 1 ? '' : 's') + ' para <b>' + esc(qs) + '</b>.</p>' + res.map(function (r) {
      return '<div class="card" style="margin:.6rem 0"><b>' + A('#/t/' + r.e.d.id + '/u/' + r.e.u.id, esc(r.e.u.title)) + '</b><div class="muted sm">' + esc(C.navName(r.e.d.id)) + ' · ' + esc(r.e.mod.title) + '</div><p class="sm" style="margin:.4rem 0 0">' + r.snip + '</p></div>';
    }).join('');
    C.setApp(h, true);
    if (!qs) { var q2 = document.getElementById('q2'); if (q2) q2.focus(); }
    document.getElementById('srch2').addEventListener('submit', function (e) { e.preventDefault(); location.hash = '#/busca/' + encodeURIComponent(document.getElementById('q2').value.trim()); });
  }

  /* ---------- selos ---------- */
  function trackDone(d) { var t = C.ts(d.id); return C.meta[d.id].order.every(function (u) { return t.done[u]; }); }
  function chapsPassed(d) { var t = C.ts(d.id); return d.modules.every(function (m) { return t.chap[m.id] && t.chap[m.id].best >= 70; }); }
  function trackComplete(d) { return trackDone(d) && chapsPassed(d); }
  function stats() {
    var s = { units: 0, att: 0, passed: 0, perfect: 0, sims: 0, sim80: 0, labs: 0, revOld: 0 };
    tracks().forEach(function (d) {
      var t = C.ts(d.id);
      s.units += Object.keys(t.done).length;
      Object.keys(t.att).forEach(function (k) { s.att += t.att[k].n || 0; });
      Object.keys(t.chap).forEach(function (m) { if (t.chap[m].best >= 70) s.passed++; if (t.chap[m].best >= 100) s.perfect++; });
      s.sims += t.sims.length; t.sims.forEach(function (x) { if (pct(x.correct, x.n) >= 80) s.sim80++; });
      Object.keys(t.labs || {}).forEach(function (l) { if (t.labs[l] && t.labs[l].done) s.labs++; });
      Object.keys(t.rev || {}).forEach(function (k) { if (t.rev[k].s >= 2) s.revOld++; });
    });
    var days = g().days || {}; s.goalDay = Object.keys(days).some(function (k) { return days[k].q >= goalN(); });
    s.streak = streak(); s.best = Math.max(s.streak, g().bestStreak || 0);
    return s;
  }
  var BADGES = [
    { id: 'primeira-licao', t: 'Primeira lição', d: 'Concluiu uma lição.', f: function (s) { return s.units >= 1; } },
    { id: 'dez-licoes', t: 'Dez lições', d: 'Concluiu 10 lições.', f: function (s) { return s.units >= 10; } },
    { id: 'cem-questoes', t: 'Cem respostas', d: 'Respondeu 100 questões.', f: function (s) { return s.att >= 100; } },
    { id: 'quinhentas-questoes', t: 'Quinhentas respostas', d: 'Respondeu 500 questões.', f: function (s) { return s.att >= 500; } },
    { id: 'capitulo-aprovado', t: 'Capítulo aprovado', d: 'Passou de 70% em uma prova de capítulo.', f: function (s) { return s.passed >= 1; } },
    { id: 'capitulo-perfeito', t: 'Capítulo perfeito', d: 'Fez 100% em uma prova de capítulo.', f: function (s) { return s.perfect >= 1; } },
    { id: 'primeiro-simulado', t: 'Primeiro simulado', d: 'Concluiu um simulado.', f: function (s) { return s.sims >= 1; } },
    { id: 'simulado-80', t: 'Simulado acima de 80%', d: 'Fez 80% ou mais em um simulado.', f: function (s) { return s.sim80 >= 1; } },
    { id: 'primeiro-lab', t: 'Mão na massa', d: 'Concluiu um laboratório.', f: function (s) { return s.labs >= 1; } },
    { id: 'meta-do-dia', t: 'Meta batida', d: 'Atingiu a meta diária de questões.', f: function (s) { return s.goalDay; } },
    { id: 'sequencia-3', t: 'Três dias seguidos', d: 'Estudou 3 dias seguidos.', f: function (s) { return s.best >= 3; } },
    { id: 'sequencia-7', t: 'Uma semana seguida', d: 'Estudou 7 dias seguidos.', f: function (s) { return s.best >= 7; } },
    { id: 'sequencia-30', t: 'Um mês seguido', d: 'Estudou 30 dias seguidos.', f: function (s) { return s.best >= 30; } },
    { id: 'memoria-em-dia', t: 'Memória em dia', d: '20 questões passaram da segunda revisão.', f: function (s) { return s.revOld >= 20; } }
  ];
  var checking = false;
  function checkBadges() {
    if (checking) return; checking = true;
    try {
      var x = g(); if (!x.badges) x.badges = {};
      var s = stats(), got = [];
      if (s.streak > (x.bestStreak || 0)) x.bestStreak = s.streak;
      BADGES.forEach(function (b) { if (!x.badges[b.id] && b.f(s)) { x.badges[b.id] = Date.now(); got.push(b.t); } });
      tracks().forEach(function (d) { var id = 'trilha-' + d.id; if (!x.badges[id] && trackComplete(d)) { x.badges[id] = Date.now(); got.push('Trilha concluída: ' + C.navName(d.id)); } });
      if (got.length) { toast('Novo selo: ' + got.join(', ')); C.save(); }
    } finally { checking = false; }
  }
  function viewBadges() {
    checkBadges();
    var x = g().badges || {}, h = crumbs(null, 'Selos') + '<h1>Selos</h1><p class="muted">Conquistas por marcos de estudo. São registros internos da plataforma, sem validade fora dela.</p><div class="grid">';
    BADGES.forEach(function (b) { h += badgeCard(b.t, b.d, x[b.id]); });
    tracks().forEach(function (d) { var id = 'trilha-' + d.id; h += badgeCard('Trilha concluída: ' + C.navName(d.id), 'Todas as lições e todas as provas de capítulo acima de 70%.', x[id], trackComplete(d) ? '#/t/' + d.id + '/certificado' : ''); });
    C.setApp(h + '</div>');
  }
  function badgeCard(t, d, ts, link) {
    return '<div class="card badge' + (ts ? ' got' : '') + '"><b>' + esc(t) + '</b><p class="sm muted" style="margin:.3rem 0">' + esc(d) + '</p><span class="pill ' + (ts ? 'ok' : 'none') + '">' + (ts ? 'Conquistado em ' + new Date(ts).toLocaleDateString('pt-BR') : 'Bloqueado') + '</span>' + (link ? ' ' + A(link, 'Certificado') : '') + '</div>';
  }

  /* ---------- certificado de conclusão (imprimir ou salvar em PDF) ---------- */
  function viewCert(d) {
    var done = trackComplete(d), t = C.ts(d.id), m = C.meta[d.id];
    if (!done) {
      var missU = m.order.filter(function (u) { return !t.done[u]; }).length, missC = d.modules.filter(function (x) { return !(t.chap[x.id] && t.chap[x.id].best >= 70); }).length;
      return C.setApp(crumbs(d, 'Certificado') + '<h1>Certificado de conclusão</h1><p class="lead">Ainda não liberado.</p><ul><li>Lições a concluir: <b>' + missU + '</b></li><li>Provas de capítulo abaixo de 70%: <b>' + missC + '</b></li></ul><p>' + A('#/t/' + d.id, 'Voltar ao curso', 'btn') + '</p>');
    }
    var x = g(); if (!x.badges) x.badges = {};
    var when = x.badges['trilha-' + d.id] || Date.now(), best = 0; t.sims.forEach(function (s) { best = Math.max(best, pct(s.correct, s.n)); });
    var mins = d.modules.reduce(function (a, mod) { return a + mod.units.reduce(function (b, u) { return b + (u.minutes || 0); }, 0); }, 0);
    var nm = (window.Sync && window.Sync.greeting && window.Sync.greeting()) || '';
    var avg = Math.round(d.modules.reduce(function (a, mod) { return a + t.chap[mod.id].best; }, 0) / d.modules.length);
    var h = crumbs(d, 'Certificado') + '<h1 class="noprint">Certificado de conclusão</h1><div class="row noprint"><div class="field" style="margin:0"><label for="cn">Nome no certificado</label><input id="cn" type="text" maxlength="60" value="' + esc(nm) + '"></div><button class="pri" type="button" id="cp">Imprimir ou salvar em PDF</button></div>' +
      '<div class="cert"><p class="cert-k">Certificado de conclusão de estudo</p><p>Certificamos que</p><p class="cert-n" id="cname">' + esc(nm || 'Nome do estudante') + '</p><p>concluiu todas as lições e foi aprovado(a) em todas as provas de capítulo da trilha</p><p class="cert-t">' + esc(d.title) + '</p>' +
      '<p class="cert-m">' + m.order.length + ' lições · carga estimada de ' + C.fmtMin(mins) + ' · média nas provas de capítulo: ' + avg + '%' + (best ? ' · melhor simulado: ' + best + '%' : '') + '</p><p>Concluído em ' + new Date(when).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) + '</p>' +
      '<p class="cert-f">Documento declaratório emitido pela plataforma pessoal de estudos (vitorivoalves.github.io/estudos). Não é certificação oficial de nenhuma instituição, banca ou fabricante e não tem validade para concursos ou processos seletivos.</p></div>';
    C.setApp(h);
    document.getElementById('cn').addEventListener('input', function (e) { document.getElementById('cname').textContent = e.target.value.trim() || 'Nome do estudante'; });
    document.getElementById('cp').addEventListener('click', function () { document.body.classList.add('certprint'); window.print(); setTimeout(function () { document.body.classList.remove('certprint'); }, 500); });
  }

  /* ---------- mapa de domínios ---------- */
  function wnum(s) { var m = String(s || '').match(/(\d+(?:[.,]\d+)?)(?:\s*[-–a]\s*(\d+(?:[.,]\d+)?))?/); if (!m) return 0; var a = parseFloat(m[1].replace(',', '.')), b = m[2] ? parseFloat(m[2].replace(',', '.')) : a; return (a + b) / 2; }
  function viewDomains(d) {
    var st = C.modStats(d), tw = st.reduce(function (a, s) { return a + wnum(s.mod.weight); }, 0) || st.length;
    var rows = st.map(function (s) { var w = wnum(s.mod.weight) || 1; return { s: s, w: w, share: pct(w, tw), gap: s.acc == null ? null : w * (100 - s.acc) / 100 }; });
    var cov = 0, sum = 0; rows.forEach(function (r) { if (r.s.cls !== 'none') { cov += r.w; sum += r.w * r.s.acc; } });
    var ready = cov ? Math.round(sum / cov) : null, covp = pct(cov, tw);
    var top = rows.filter(function (r) { return r.gap != null; }).sort(function (a, b) { return b.gap - a.gap; }).slice(0, 3);
    var h = crumbs(d, 'Domínios') + '<h1>Mapa de domínios</h1><p class="muted">Seu acerto em cada capítulo, ponderado pelo peso informado no guia oficial da prova (campo de peso de cada capítulo). É uma estimativa de estudo, não uma previsão de nota.</p>';
    h += '<div class="stat"><div><b>' + (ready == null ? '-' : ready + '%') + '</b><span>acerto ponderado estimado</span></div><div><b>' + covp + '%</b><span>do peso já coberto (3 ou mais questões)</span></div></div>';
    h += '<h2>Onde ganhar mais pontos</h2>' + (top.length ? '<ol>' + top.map(function (r) { return '<li>' + A('#/t/' + d.id + '/quiz/' + r.s.mod.id, esc(r.s.mod.title)) + ' <span class="muted sm">peso ' + esc(r.s.mod.weight || '-') + ', acerto ' + r.s.acc + '%</span></li>'; }).join('') + '</ol>' : '<p class="empty">Responda a pelo menos 3 questões de um capítulo para ele entrar na análise.</p>');
    h += '<h2>Todos os capítulos</h2><table class="rep"><tr><th>Capítulo</th><th>Peso</th><th>Acerto</th><th>Situação</th></tr>' + rows.map(function (r) {
      return '<tr><td>' + esc(r.s.mod.title) + '</td><td>' + esc(r.s.mod.weight || '-') + '</td><td><div class="bar ' + (r.s.cls === 'none' ? '' : r.s.cls) + '" style="width:110px"><i style="width:' + (r.s.acc || 0) + '%"></i></div></td><td><span class="pill ' + r.s.cls + '">' + (r.s.cls === 'none' ? 'Poucos dados' : r.s.acc + '%') + '</span></td></tr>';
    }).join('') + '</table><p class="sm muted">Fonte dos pesos: guia oficial citado em Fontes e limites ' + A('#/t/' + d.id + '/fontes', 'desta trilha') + '. Os pesos mudam com as versões da prova.</p>';
    C.setApp(h);
  }

  /* ---------- plano de estudo e calendário ---------- */
  function parseDate(s) { var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function buildPlan(d, p) {
    var t = C.ts(d.id), m = C.meta[d.id], end = parseDate(p.date), start = new Date(); start.setHours(0, 0, 0, 0);
    if (!end) return null;
    var items = [];
    d.modules.forEach(function (mod) {
      mod.units.forEach(function (u) { if (!t.done[u.id]) items.push({ k: 'u', id: u.id, title: u.title, min: u.minutes || 10, href: '#/t/' + d.id + '/u/' + u.id }); });
      if (!(t.chap[mod.id] && t.chap[mod.id].best >= 70)) items.push({ k: 'p', id: mod.id, title: 'Prova do capítulo: ' + mod.title, min: 15, href: '#/t/' + d.id + '/m/' + mod.id + '#prova' });
    });
    var days = Math.round((end - start) / DAY);                 // dias até a prova
    var reserve = Math.min(3, Math.max(0, days - 1));            // dias finais para simulado e erros
    var avail = Math.max(0, days - reserve), per = Math.max(15, p.min || 60);
    var total = items.reduce(function (a, i) { return a + i.min; }, 0);
    var need = avail ? Math.ceil(total / avail) : total;
    var plan = [], cur = 0, i = 0;
    for (var k = 0; k < avail || i < items.length; k++) {
      if (k >= avail + 60) break;
      var date = new Date(start.getTime() + k * DAY), list = [], used = 0;
      while (i < items.length && (used === 0 || used + items[i].min <= per)) { list.push(items[i]); used += items[i].min; i++; }
      if (!list.length) break;
      plan.push({ date: date, items: list, min: used, late: k >= avail });
    }
    for (var r = 0; r < reserve; r++) {
      var dt = new Date(end.getTime() - (reserve - r) * DAY);
      plan.push({ date: dt, items: [r === reserve - 1 ? { k: 's', title: 'Simulado final e revisão dos erros', min: 60, href: '#/t/' + d.id + '/sim' } : { k: 's', title: 'Revisão espaçada e caderno de erros', min: 30, href: '#/t/' + d.id + '/revisao' }], min: r === reserve - 1 ? 60 : 30 });
    }
    return { plan: plan, total: total, need: need, days: days, avail: avail, late: plan.some(function (x) { return x.late; }), done: !items.length };
  }
  function ics(d, p, pl) {
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//vitorivoalves//estudos//PT-BR', 'CALSCALE:GREGORIAN'], hh = (p.rem && p.rem.h) || '20:00';
    function fmt(dt, hm) { return dt.getFullYear() + pad(dt.getMonth() + 1) + pad(dt.getDate()) + 'T' + hm.replace(':', '') + '00'; }
    function tx(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    pl.plan.forEach(function (x, n) {
      var hm = hh.split(':'), s = new Date(x.date); s.setHours(+hm[0], +hm[1], 0, 0); var e = new Date(s.getTime() + Math.max(15, x.min) * 60000);
      L.push('BEGIN:VEVENT', 'UID:estudos-' + d.id + '-' + n + '-' + dkey(x.date) + '@vitorivoalves.github.io', 'DTSTAMP:' + stamp, 'DTSTART:' + fmt(s, pad(s.getHours()) + ':' + pad(s.getMinutes())), 'DTEND:' + fmt(e, pad(e.getHours()) + ':' + pad(e.getMinutes())),
        'SUMMARY:' + tx('Estudar ' + C.navName(d.id) + ' (' + x.min + ' min)'), 'DESCRIPTION:' + tx(x.items.map(function (i) { return i.title; }).join('\n')), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + tx('Hora de estudar ' + C.navName(d.id)), 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT');
    });
    var ex = parseDate(p.date); L.push('BEGIN:VEVENT', 'UID:estudos-' + d.id + '-prova@vitorivoalves.github.io', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + dkey(ex).replace(/-/g, ''), 'SUMMARY:' + tx('Prova: ' + d.title), 'END:VEVENT', 'END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }
  function viewPlan(d) {
    var t = C.ts(d.id), p = t.plan || {}, today = dkey(), h = crumbs(d, 'Plano') + '<h1>Plano de estudo</h1><p class="muted">Informe a data da prova e quanto tempo você tem por dia. O plano distribui as lições e provas de capítulo que faltam e reserva os últimos dias para simulado e revisão.</p>';
    h += '<div class="card"><div class="row"><div class="field" style="margin:0"><label for="pd">Data da prova</label><input id="pd" type="date" min="' + today + '" value="' + esc(p.date || '') + '"></div><div class="field" style="margin:0"><label for="pm">Minutos por dia</label><input id="pm" type="number" min="15" max="480" step="5" value="' + (p.min || 60) + '"></div><button class="pri" type="button" id="ps">Gerar plano</button></div></div>';
    var pl = p.date && parseDate(p.date) ? buildPlan(d, p) : null;
    if (p.date && !pl) h += '<p class="empty">Data inválida.</p>';
    if (pl) {
      if (pl.days < 1) h += '<p class="empty">A data da prova precisa ser depois de hoje.</p>';
      else if (pl.done) h += '<p class="lead">Você já concluiu todas as lições e provas de capítulo. Use o tempo restante com simulados e revisão espaçada.</p>';
      else {
        h += '<div class="stat"><div><b>' + pl.days + '</b><span>dias até a prova</span></div><div><b>' + C.fmtMin(pl.total) + '</b><span>de conteúdo restante</span></div><div><b>' + pl.need + ' min</b><span>por dia para chegar a tempo</span></div></div>';
        if (pl.late || pl.need > (p.min || 60)) h += '<p class="callout warn">No ritmo de ' + (p.min || 60) + ' min por dia o conteúdo não cabe antes da prova. Aumente para cerca de ' + pl.need + ' min por dia ou adie a data.</p>';
        h += '<h2>Próximos dias</h2><table class="rep"><tr><th>Dia</th><th>Atividades</th><th>Tempo</th></tr>' + pl.plan.slice(0, 14).map(function (x) {
          return '<tr><td>' + x.date.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }) + '</td><td>' + x.items.map(function (i) { return A(i.href, esc(i.title)); }).join('<br>') + '</td><td>' + x.min + ' min</td></tr>';
        }).join('') + '</table>' + (pl.plan.length > 14 ? '<p class="sm muted">Mostrando 14 de ' + pl.plan.length + ' dias. O calendário baixado traz todos.</p>' : '');
        h += '<div class="row noprint"><button type="button" id="pi">Baixar calendário (.ics)</button><span class="sm muted">Abre no Google Agenda, Outlook ou Apple Calendário, com alarme 10 minutos antes.</span></div><div class="row noprint" style="margin-top:.5rem"><label for="ph" class="sm">Horário do estudo no calendário</label><input id="ph" type="time" value="' + esc((p.rem && p.rem.h) || '20:00') + '"></div>';
      }
    }
    C.setApp(h);
    document.getElementById('ps').addEventListener('click', function () {
      var dv = document.getElementById('pd').value, mv = Math.max(15, Math.min(480, parseInt(document.getElementById('pm').value, 10) || 60));
      if (!parseDate(dv)) return toast('Escolha a data da prova.');
      var tt = C.ts(d.id); tt.plan = { date: dv, min: mv, rem: (tt.plan && tt.plan.rem) || { h: '20:00' }, ts: Date.now() }; C.save(); viewPlan(d);
    });
    var bi = document.getElementById('pi');
    if (bi) bi.addEventListener('click', function () {
      var tt = C.ts(d.id), hv = document.getElementById('ph').value || '20:00'; tt.plan.rem = { h: hv }; tt.plan.ts = Date.now(); C.save();
      C.download('plano-' + d.id + '.ics', ics(d, tt.plan, pl), 'text/calendar');
    });
  }

  /* ---------- lembrete diário (notificação do navegador, enquanto a página estiver aberta) ---------- */
  function remCfg() { var x = g(); return (x.goal && x.goal.rem) || null; }
  function remDue() {
    var r = remCfg(); if (!r || !r.on) return false;
    var hm = String(r.h || '20:00').split(':'), now = new Date(), at = new Date(); at.setHours(+hm[0], +hm[1], 0, 0);
    return now >= at && day().q < goalN() && day().u < 1;
  }
  function tick() {
    if (!remDue()) return;
    var k = dkey(), seen; try { seen = localStorage.getItem('estudos:rem'); } catch (e) { seen = k; }
    if (seen === k) return;
    try { localStorage.setItem('estudos:rem', k); } catch (e) { /* sem armazenamento */ }
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Hora de estudar', { body: 'Você ainda não bateu a meta de hoje (' + day().q + ' de ' + goalN() + ' questões).', icon: 'icon-192.png' }); } catch (e) { /* alguns navegadores móveis exigem service worker */ }
    }
  }

  /* ---------- bloco da página inicial ---------- */
  function homeBlock() {
    var h = '', r = resumeInfo(), n = goalN(), dd = day(), sk = streak(), due = 0, dueLinks = [];
    if (r) h += '<div class="card resume"><span class="muted sm">Continuar de onde parou</span><h3 style="margin:.2rem 0 .5rem">' + esc(r.u.title) + '</h3><p class="sm muted" style="margin:0 0 .6rem">' + esc(r.d.title) + '</p>' + A('#/t/' + r.d.id + '/u/' + r.u.id, 'Continuar', 'btn pri') + '</div>';
    tracks().forEach(function (d) { var c = dueList(d).length; if (c) { due += c; dueLinks.push(A('#/t/' + d.id + '/revisao', esc(C.navName(d.id)) + ' (' + c + ')')); } });
    var rc = remCfg() || {};
    h += '<div class="card goalbox"><div class="row spread"><b>Meta de hoje</b><span class="sm muted">Sequência: <b>' + sk + '</b> ' + (sk === 1 ? 'dia' : 'dias') + '</span></div>' +
      '<div class="bar' + (dd.q >= n ? ' ok' : '') + '" style="margin:.5rem 0" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + Math.min(dd.q, n) + '" aria-label="Meta diária de questões"><i style="width:' + Math.min(100, pct(dd.q, n)) + '%"></i></div>' +
      '<p class="sm muted" style="margin:0 0 .5rem">' + dd.q + ' de ' + n + ' questões hoje · ' + dd.u + ' lição(ões) concluída(s)</p>' +
      '<div class="row"><label class="sm" for="goal-sel">Meta diária</label><select id="goal-sel" data-x="goal">' + GOALS.map(function (v) { return '<option value="' + v + '"' + (v === n ? ' selected' : '') + '>' + v + ' questões</option>'; }).join('') + '</select>' +
      '<label class="chk sm"><input type="checkbox" id="rem-on" data-x="rem"' + (rc.on ? ' checked' : '') + '> Lembrete às</label><input type="time" id="rem-h" data-x="remh" aria-label="Horário do lembrete" value="' + esc(rc.h || '20:00') + '"></div>' +
      (rc.on ? '<p class="sm muted" style="margin:.4rem 0 0">O aviso aparece se a página estiver aberta (ou instalada) no horário. Para lembretes com a página fechada, baixe o calendário do Plano de estudo.</p>' : '') +
      (remDue() ? '<p class="callout warn" style="margin:.6rem 0 0">Você ainda não bateu a meta de hoje.</p>' : '') + '</div>';
    if (due) h += '<div class="card"><b>Revisões para hoje: ' + due + '</b><p class="sm muted" style="margin:.3rem 0">Questões que você errou voltam em intervalos crescentes.</p><div class="row">' + dueLinks.join('') + '</div></div>';
    h += '<div class="row hubs">' + A('#/caderno', 'Caderno', 'btn') + A('#/selos', 'Selos', 'btn') + A('#/turmas', 'Turmas', 'btn') + '</div>';
    return '<div class="grid homeextra">' + h + '</div>';
  }
  document.addEventListener('change', function (e) {
    var x = e.target && e.target.getAttribute && e.target.getAttribute('data-x'); if (!x) return;
    var gg = g(); if (!gg.goal) gg.goal = {};
    if (x === 'goal') gg.goal.n = parseInt(e.target.value, 10) || 10;
    else if (x === 'rem') {
      if (!gg.goal.rem) gg.goal.rem = { h: '20:00' };
      gg.goal.rem.on = e.target.checked;
      if (e.target.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    } else if (x === 'remh') { if (!gg.goal.rem) gg.goal.rem = {}; gg.goal.rem.h = e.target.value || '20:00'; }
    gg.goal.ts = Date.now(); C.save(); C.rerender();
  });

  /* ---------- turmas (visão de instrutor) ---------- */
  function codeNew() { var a = new Uint8Array(12), s = '', al = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; crypto.getRandomValues(a); for (var i = 0; i < 12; i++) s += al[a[i] % al.length]; return s; }
  function summary() {
    var out = [];
    tracks().forEach(function (d) {
      var s = C.trackSummary(d), t = C.ts(d.id), cp = d.modules.filter(function (m) { return t.chap[m.id] && t.chap[m.id].best >= 70; }).length;
      if (s.done || s.seen || s.sims) out.push({ id: d.id, d: s.done, u: s.units, a: s.acc, c: cp, m: d.modules.length, s: s.sims, l: s.last ? pct(s.last.correct, s.last.n) : null });
    });
    return JSON.stringify(out);
  }
  var pubT = null;
  function publish(force) {
    var S = window.Sync, cls = g().cls || {}, codes = Object.keys(cls).filter(function (k) { return cls[k].on; });
    if (!S || !S.user || !S.lib || !codes.length) return;
    clearTimeout(pubT); pubT = setTimeout(function () {
      S.lib().then(function (L) {
        var uid = L.auth.currentUser.uid, nm = String((S.greeting && S.greeting()) || 'estudante').slice(0, 40), s = summary().slice(0, 6000);
        return Promise.all(codes.map(function (c) { return L.F.setDoc(L.F.doc(L.db, 'classes', c, 'members', uid), { n: nm, s: s, u: Date.now() }).catch(function () { }); }));
      }).catch(function () { });
    }, force ? 200 : 8000);
  }
  var clsHandler = null;
  function viewClasses() {
    var S = window.Sync, h = crumbs(null, 'Turmas') + '<h1>Turmas</h1>';
    if (!S || !S.enabled) return C.setApp(h + '<p class="empty">As turmas dependem do login na conta, que não está ativo neste site.</p>');
    if (!S.user) return C.setApp(h + '<p class="empty">Entre na sua conta para usar turmas.</p>');
    var x = g(), own = Object.keys(x.own || {}).filter(function (k) { return x.own[k].on; }), mine = Object.keys(x.cls || {}).filter(function (k) { return x.cls[k].on; });
    h += '<p class="muted">Uma turma deixa um instrutor acompanhar o resumo de progresso dos alunos que escolherem participar. O aluno só compartilha depois de confirmar, vê exatamente o que é enviado e pode sair a qualquer momento.</p>';
    h += '<h2>Sou aluno</h2><div class="card"><div class="field" style="margin:0 0 .6rem"><label for="jc">Código da turma</label><input id="jc" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"></div><div class="row"><button type="button" id="jb">Procurar turma</button></div><div id="jm" role="status" class="sm muted" style="margin-top:.5rem"></div></div>';
    if (mine.length) h += '<ul class="cls">' + mine.map(function (k) { return '<li><b>' + esc(x.cls[k].n || k) + '</b> <button type="button" class="ghost" data-leave="' + esc(k) + '">Sair da turma</button></li>'; }).join('') + '</ul>';
    h += '<h2>Sou instrutor</h2><div class="card"><div class="field" style="margin:0 0 .6rem"><label for="cn2">Nome da nova turma</label><input id="cn2" type="text" maxlength="60"></div><button type="button" id="cb" class="pri">Criar turma</button><div id="cm" role="status" class="sm muted" style="margin-top:.5rem"></div></div>';
    if (own.length) h += '<ul class="cls">' + own.map(function (k) { return '<li><b>' + esc(x.own[k].n) + '</b> <span class="muted sm">código <code>' + esc(k) + '</code></span> <button type="button" data-open="' + esc(k) + '">Ver alunos</button> <button type="button" class="ghost" data-del="' + esc(k) + '">Excluir turma</button></li>'; }).join('') + '</ul><div id="roster"></div>';
    C.setApp(h);
    var sh = document.getElementById('jm'), ch = document.getElementById('cm');
    document.getElementById('jb').addEventListener('click', function () {
      var c = document.getElementById('jc').value.trim().toUpperCase(); if (c.length < 8) { sh.textContent = 'Digite o código completo.'; return; }
      sh.textContent = 'Procurando...';
      S.lib().then(function (L) { return L.F.getDoc(L.F.doc(L.db, 'classes', c)); }).then(function (snap) {
        if (!snap.exists()) { sh.textContent = 'Turma não encontrada.'; return; }
        var cn = snap.data().n;
        sh.innerHTML = 'Turma <b>' + esc(cn) + '</b>. Ao participar, o instrutor passa a ver seu <b>nome de exibição</b> e, por trilha: lições concluídas, acerto geral, capítulos aprovados e simulados. Não vê respostas, anotações nem e-mail. <div class="row" style="margin-top:.5rem"><button type="button" class="pri" id="jy">Participar e compartilhar</button></div>';
        document.getElementById('jy').addEventListener('click', function () {
          var gg = g(); if (!gg.cls) gg.cls = {}; gg.cls[c] = { n: cn, on: true, ts: Date.now() }; C.save(); publish(true); toast('Você entrou na turma ' + cn + '.'); setTimeout(viewClasses, 500);
        });
      }).catch(function () { sh.textContent = 'Não foi possível consultar a turma agora.'; });
    });
    document.getElementById('cb').addEventListener('click', function () {
      var n = document.getElementById('cn2').value.trim(); if (!n) { ch.textContent = 'Dê um nome à turma.'; return; }
      var code = codeNew(); ch.textContent = 'Criando...';
      S.lib().then(function (L) { return L.F.setDoc(L.F.doc(L.db, 'classes', code), { o: L.auth.currentUser.uid, n: n.slice(0, 60), c: Date.now() }); }).then(function () {
        var gg = g(); if (!gg.own) gg.own = {}; gg.own[code] = { n: n.slice(0, 60), on: true, ts: Date.now() }; C.save(); viewClasses();
      }).catch(function () { ch.textContent = 'Não foi possível criar a turma. As regras de turmas podem não estar publicadas no Firestore.'; });
    });
    if (clsHandler) app().removeEventListener('click', clsHandler);
    clsHandler = clsClick; app().addEventListener('click', clsHandler);
    function clsClick(e) {
      var b = e.target.closest && e.target.closest('button'); if (!b) return;
      var lv = b.getAttribute('data-leave'), op = b.getAttribute('data-open'), dl = b.getAttribute('data-del');
      if (lv) S.lib().then(function (L) { return L.F.deleteDoc(L.F.doc(L.db, 'classes', lv, 'members', L.auth.currentUser.uid)); }).catch(function () { }).then(function () { var gg = g(); gg.cls[lv] = { n: gg.cls[lv].n, on: false, ts: Date.now() }; C.save(); viewClasses(); });
      if (op) roster(op);
      if (dl && window.confirm('Excluir a turma e remover o vínculo de todos os alunos? Não dá para desfazer.')) {
        S.lib().then(function (L) {
          return L.F.getDocs(L.F.collection(L.db, 'classes', dl, 'members')).then(function (snap) { var j = []; snap.forEach(function (m) { j.push(L.F.deleteDoc(L.F.doc(L.db, 'classes', dl, 'members', m.id))); }); return Promise.all(j); }).then(function () { return L.F.deleteDoc(L.F.doc(L.db, 'classes', dl)); });
        }).catch(function () { }).then(function () { var gg = g(); gg.own[dl] = { n: gg.own[dl].n, on: false, ts: Date.now() }; C.save(); viewClasses(); });
      }
    }
    function roster(code) {
      var host = document.getElementById('roster'); host.innerHTML = '<p class="muted">Carregando alunos...</p>';
      S.lib().then(function (L) { return L.F.getDocs(L.F.collection(L.db, 'classes', code, 'members')); }).then(function (snap) {
        var rows = []; snap.forEach(function (m) { var v = m.data(), s = []; try { s = JSON.parse(v.s) || []; } catch (e) { /* resumo inválido */ } rows.push({ n: v.n, u: v.u, s: s }); });
        if (!rows.length) { host.innerHTML = '<h3>' + esc(g().own[code].n) + '</h3><p class="empty">Nenhum aluno entrou ainda. Envie o código <code>' + esc(code) + '</code>.</p>'; return; }
        rows.sort(function (a, b) { return String(a.n).localeCompare(String(b.n), 'pt-BR'); });
        host.innerHTML = '<h3>' + esc(g().own[code].n) + ' (' + rows.length + ' aluno' + (rows.length > 1 ? 's' : '') + ')</h3><table class="rep"><tr><th>Aluno</th><th>Trilha</th><th>Lições</th><th>Acerto</th><th>Capítulos aprovados</th><th>Simulados</th><th>Atualizado</th></tr>' + rows.map(function (r) {
          if (!r.s.length) return '<tr><td>' + esc(r.n) + '</td><td colspan="5" class="muted">Sem atividade</td><td>' + C.fmtDate(r.u) + '</td></tr>';
          return r.s.map(function (s, i) { return '<tr><td>' + (i ? '' : esc(r.n)) + '</td><td>' + esc(C.navName(s.id)) + '</td><td>' + s.d + '/' + s.u + '</td><td>' + (s.a == null ? '-' : s.a + '%') + '</td><td>' + s.c + '/' + s.m + '</td><td>' + s.s + (s.l != null ? ' (último ' + s.l + '%)' : '') + '</td><td>' + (i ? '' : C.fmtDate(r.u)) + '</td></tr>'; }).join('');
        }).join('') + '</table><div class="row noprint" style="margin-top:.6rem"><button type="button" id="rcsv">Exportar CSV</button></div>';
        document.getElementById('rcsv').addEventListener('click', function () {
          var lines = [['aluno', 'trilha', 'licoes_concluidas', 'licoes_total', 'acerto_percentual', 'capitulos_aprovados', 'capitulos_total', 'simulados', 'atualizado']];
          rows.forEach(function (r) { r.s.forEach(function (s) { lines.push([r.n, s.id, s.d, s.u, s.a == null ? '' : s.a, s.c, s.m, s.s, new Date(r.u).toISOString()]); }); });
          C.download('turma-' + code + '.csv', lines.map(function (r) { return r.map(function (c) { var v = String(c); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\n'), 'text/csv');
        });
      }).catch(function () { host.innerHTML = '<p class="empty">Não foi possível carregar os alunos.</p>'; });
    }
  }
  function app() { return document.getElementById('app'); }

  /* ---------- acessibilidade ---------- */
  var AK = 'estudos:a11y';
  function a11yGet() { try { return JSON.parse(localStorage.getItem(AK)) || {}; } catch (e) { return {}; } }
  function a11yApply(o) {
    var r = document.documentElement;
    r.style.fontSize = (o.fs && o.fs !== 100) ? o.fs + '%' : '';
    r.classList.toggle('hc', !!o.hc); r.classList.toggle('rm', !!o.rm); r.classList.toggle('ls', !!o.ls);
  }
  window.EstudosA11y = { apply: a11yApply, get: a11yGet };
  function a11yDialog() {
    var o = a11yGet(), dlg = document.createElement('dialog'); dlg.className = 'a11y'; dlg.setAttribute('aria-labelledby', 'a11y-t');
    dlg.innerHTML = '<h2 id="a11y-t" style="margin-top:0">Acessibilidade</h2><div class="field"><label for="a-fs">Tamanho do texto</label><select id="a-fs">' + [100, 115, 130, 150].map(function (v) { return '<option value="' + v + '"' + ((o.fs || 100) === v ? ' selected' : '') + '>' + v + '%</option>'; }).join('') + '</select></div>' +
      '<label class="chk"><input type="checkbox" id="a-hc"' + (o.hc ? ' checked' : '') + '> Contraste alto</label><label class="chk"><input type="checkbox" id="a-ls"' + (o.ls ? ' checked' : '') + '> Mais espaço entre linhas e palavras</label><label class="chk"><input type="checkbox" id="a-rm"' + (o.rm ? ' checked' : '') + '> Reduzir animações</label>' +
      '<p class="sm muted">As opções ficam salvas neste dispositivo. Atalhos: <kbd>/</kbd> ou <kbd>Ctrl</kbd>+<kbd>K</kbd> abrem a busca; <kbd>Esc</kbd> fecha janelas.</p><div class="row"><button type="button" class="pri" id="a-ok">Fechar</button><button type="button" class="ghost" id="a-rs">Restaurar padrão</button></div>';
    document.body.appendChild(dlg);
    function save() { var n = { fs: +dlg.querySelector('#a-fs').value, hc: dlg.querySelector('#a-hc').checked, ls: dlg.querySelector('#a-ls').checked, rm: dlg.querySelector('#a-rm').checked }; try { localStorage.setItem(AK, JSON.stringify(n)); } catch (e) { /* sem armazenamento */ } a11yApply(n); }
    ['#a-fs', '#a-hc', '#a-ls', '#a-rm'].forEach(function (s) { dlg.querySelector(s).addEventListener('change', save); });
    dlg.querySelector('#a-ok').addEventListener('click', function () { dlg.close(); });
    dlg.querySelector('#a-rs').addEventListener('click', function () { try { localStorage.removeItem(AK); } catch (e) { /* sem armazenamento */ } a11yApply({}); dlg.close(); });
    dlg.addEventListener('close', function () { dlg.remove(); });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }

  /* ---------- offline e instalação ---------- */
  function offlineBanner() {
    var b = document.getElementById('offline');
    if (!b) { b = document.createElement('div'); b.id = 'offline'; b.setAttribute('role', 'status'); b.textContent = 'Você está offline. Seu progresso fica salvo neste aparelho e sincroniza quando a conexão voltar.'; document.body.appendChild(b); }
    b.className = navigator.onLine ? '' : 'show';
  }
  window.addEventListener('online', function () { offlineBanner(); if (window.Sync && window.Sync.dirty) window.Sync.dirty(); });
  window.addEventListener('offline', offlineBanner);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* sem offline */ }); });
  }

  /* ---------- busca no cabeçalho e atalhos ---------- */
  function bindHeader() {
    var f = document.getElementById('srch'), i = document.getElementById('q'), ab = document.getElementById('a11y-btn');
    if (f) f.addEventListener('submit', function (e) { e.preventDefault(); var v = i.value.trim(); if (v) { location.hash = '#/busca/' + encodeURIComponent(v); i.blur(); } });
    if (ab) ab.addEventListener('click', a11yDialog);
    document.addEventListener('keydown', function (e) {
      var tg = e.target && e.target.tagName, typing = tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT' || (e.target && e.target.isContentEditable);
      if (((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) && i) { e.preventDefault(); i.focus(); i.select(); }
    });
  }


  /* ---------- interface de celular: barra inferior e folha "Mais" ---------- */
  var IC = {
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10 8.5l5 3.5-5 3.5z"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>'
  };
  var bnav = null;
  function buildNav() {
    bnav = document.createElement('nav'); bnav.className = 'bnav'; bnav.setAttribute('aria-label', 'Navegação principal');
    bnav.innerHTML = '<a href="#/" data-k="home">' + IC.home + '<span>Início</span></a><a href="#/" data-k="resume">' + IC.play + '<span>Continuar</span></a><a href="#/busca/" data-k="search">' + IC.search + '<span>Buscar</span></a><a href="#/caderno" data-k="book">' + IC.book + '<span>Caderno</span></a><button type="button" data-k="more" aria-haspopup="dialog">' + IC.more + '<span>Mais</span></button>';
    document.body.appendChild(bnav);
    bnav.querySelector('[data-k=more]').addEventListener('click', openSheet);
    syncNav(); window.addEventListener('hashchange', syncNav);
  }
  function syncNav() {
    if (!bnav) return;
    var h = location.hash || '#/', r = resumeInfo(), a = bnav.querySelector('[data-k=resume]');
    a.setAttribute('href', r ? '#/t/' + r.d.id + '/u/' + r.u.id : '#/');
    var k = h === '#/' || h === '' || h === '#' ? 'home' : (h.indexOf('#/busca') === 0 ? 'search' : (h.indexOf('#/caderno') === 0 ? 'book' : (/^#\/t\/[^/]+\/u\//.test(h) ? 'resume' : '')));
    Array.prototype.forEach.call(bnav.querySelectorAll('[data-k]'), function (n) { var on = n.getAttribute('data-k') === k; n.classList.toggle('on', on); if (on) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); });
  }
  function openSheet() {
    var d = document.createElement('dialog'); d.className = 'sheet'; d.setAttribute('aria-labelledby', 'sh-t');
    var tr = tracks().map(function (t) { return A('#/t/' + t.id, '<span>' + esc(C.navName(t.id)) + '</span><span class="muted sm">' + pct(C.trackSummary(t).done, C.trackSummary(t).units) + '%</span>'); }).join('');
    d.innerHTML = '<h2 id="sh-t">Menu</h2><div class="grp">Trilhas</div><div class="links">' + tr + A('#/relatorio', '<span>Relatório geral</span>') + '</div>' +
      '<div class="grp">Seu espaço</div><div class="links">' + A('#/selos', '<span>Selos</span>') + A('#/turmas', '<span>Turmas</span>') + '</div>' +
      '<div class="grp">Preferências</div><div class="links"><button type="button" data-a="a11y"><span>Acessibilidade</span></button><button type="button" data-a="theme"><span>Alternar tema claro e escuro</span></button>' + A('../', '<span>Voltar ao site</span>') + A('privacidade.html', '<span>Política de privacidade</span>') + '</div><button type="button" class="pri full" data-a="close" style="width:100%">Fechar</button>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-a]'), a = e.target.closest && e.target.closest('a');
      if (b) { var k = b.getAttribute('data-a'); if (k === 'close') d.close(); if (k === 'theme') document.getElementById('theme').click(); if (k === 'a11y') { d.close(); a11yDialog(); } }
      else if (a && a.getAttribute('href').charAt(0) === '#') d.close();
      else if (e.target === d) d.close();
    });
    d.addEventListener('close', function () { d.remove(); });
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }

  /* ---------- interface de computador: atalhos de teclado ---------- */
  document.addEventListener('keydown', function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    var tg = e.target && e.target.tagName; if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') return;
    if (e.key === 'ArrowLeft') { var p = document.querySelector('.unitnav a.btn'); if (p) { e.preventDefault(); p.click(); } }
    if (e.key === 'ArrowRight') { var n = document.getElementById('mark'); if (n) { e.preventDefault(); n.click(); } }
  });

  /* ---------- roteamento ---------- */
  function route(h) {
    if (h[0] === 'caderno') { viewNotebook(); return true; }
    if (h[0] === 'selos') { viewBadges(); return true; }
    if (h[0] === 'busca') { viewSearch(h[1] || ''); return true; }
    if (h[0] === 'turmas') { viewClasses(); return true; }
    return false;
  }
  function trackRoute(d, sub) {
    if (sub === 'revisao') { viewReview(d); return true; }
    if (sub === 'plano') { viewPlan(d); return true; }
    if (sub === 'certificado') { viewCert(d); return true; }
    if (sub === 'dominios') { viewDomains(d); return true; }
    return false;
  }
  function toolLinks(d) {
    var n = dueList(d).length;
    return '<a href="#/t/' + d.id + '/revisao">Revisão espaçada' + (n ? ' (' + n + ')' : '') + '</a><a href="#/t/' + d.id + '/dominios">Mapa de domínios</a><a href="#/t/' + d.id + '/plano">Plano de estudo</a>' + (trackComplete(d) ? '<a href="#/t/' + d.id + '/certificado">Certificado</a>' : '');
  }
  var timer = null;
  function afterSave() { checkBadges(); publish(false); }

  window.Extras = {
    route: route, trackRoute: trackRoute, onAnswer: onAnswer, onUnitDone: onUnitDone, onUnitView: onUnitView, unitTools: unitTools,
    qInit: qInit, qAfter: qAfter, homeBlock: homeBlock, toolLinks: toolLinks, afterSave: afterSave, resume: resumeInfo
  };
  bindHeader(); offlineBanner(); buildNav();
  timer = setInterval(tick, 60000); document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  setTimeout(function () { tick(); checkBadges(); }, 3000);
})();
