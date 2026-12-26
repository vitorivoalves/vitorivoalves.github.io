/* Laboratório de exercícios (inglês): montar frases, completar, corrigir, escolher, ouvir (voz do navegador), ditado e escrita guiada.
   Formato: lab.exercises = [{ t, q, ... }]. Tipos: order, gap, fix, choice, listen, dictate, write. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[\u2018\u2019\u00b4`]/g, "'").replace(/[\u201c\u201d]/g, '"')
      .replace(/\s+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').replace(/[.!?]+$/, '').trim();
  }
  function okText(v, answers) { var n = norm(v); return (answers || []).some(function (a) { return norm(a) === n; }); }
  function shuffle(a) { var b = a.slice(), i, j, t; for (i = b.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = b[i]; b[i] = b[j]; b[j] = t; } return b; }
  var HAS_TTS = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  function speak(text, slow) {
    if (!HAS_TTS) return false;
    try {
      window.speechSynthesis.cancel();
      var u = new window.SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = slow ? 0.65 : 0.95;
      var v = window.speechSynthesis.getVoices().filter(function (x) { return /^en/i.test(x.lang); })[0]; if (v) u.voice = v;
      window.speechSynthesis.speak(u); return true;
    } catch (e) { return false; }
  }

  function mount(host, lab, state, hooks) {
    hooks = hooks || {};
    var ex = (lab.exercises || []).slice(), n = ex.length, i = 0, score = 0, helped = false, answered = false, picked = [];
    var results = new Array(n);
    host.innerHTML = '<div class="enlab" role="region" aria-label="Exercícios do laboratório"><div class="row spread"><b id="elp"></b><span class="sm muted" id="els"></span></div><div class="bar" aria-hidden="true"><i id="elb" style="width:0"></i></div><div id="elx" style="margin-top:1rem"></div><div id="elm" class="sm" role="status" aria-live="polite" style="margin:.6rem 0"></div><div class="row"><button type="button" class="pri" id="elc">Verificar</button><button type="button" id="eln" hidden>Próximo</button><button type="button" class="ghost sm" id="elh">Dica</button></div></div>';
    var X = host.querySelector('#elx'), M = host.querySelector('#elm'), C = host.querySelector('#elc'), N = host.querySelector('#eln'), H = host.querySelector('#elh');

    function head() {
      host.querySelector('#elp').textContent = 'Exercício ' + Math.min(i + 1, n) + ' de ' + n;
      host.querySelector('#els').textContent = score + ' correto' + (score === 1 ? '' : 's');
      host.querySelector('#elb').style.width = Math.round(i / n * 100) + '%';
    }
    function say(t, cls) { M.className = 'sm' + (cls ? ' ' + cls : ''); M.style.color = cls === 'ok' ? 'var(--ok)' : cls === 'bad' ? 'var(--bad)' : ''; M.innerHTML = t; }
    function draw() {
      if (i >= n) return finish();
      var e = ex[i]; answered = false; picked = []; N.hidden = true; C.hidden = false; C.disabled = false; M.textContent = ''; head();
      var h = '<p class="enq" id="enq">' + esc(e.q || '') + '</p>';
      if (e.t === 'order') {
        e._w = shuffle(e.words);
        h += '<div class="en-out" id="eno" aria-live="polite" aria-label="Sua frase" style="min-height:2.6rem"></div><div class="en-bank" id="enb"></div><div class="row"><button type="button" class="ghost sm" id="enr">Limpar</button></div>';
      } else if (e.t === 'gap' || e.t === 'fix' || e.t === 'dictate') {
        if (e.t === 'dictate') h += '<div class="row"><button type="button" id="enp">Ouvir</button><button type="button" class="ghost sm" id="enps">Ouvir devagar</button></div>' + (HAS_TTS ? '' : '<p class="sm muted">Seu navegador não tem voz sintética. Use o botão abaixo para ler o texto.</p><button type="button" class="ghost sm" id="ent">Mostrar o texto</button><p id="entx" class="sm" hidden>' + esc(e.say) + '</p>');
        if (e.t === 'fix') h += '<p class="en-wrong"><code>' + esc(e.wrong) + '</code></p>';
        if (e.t === 'gap' && e.text) h += '<p class="en-gap">' + esc(e.text) + '</p>';
        h += '<div class="field"><label for="eni">Sua resposta</label><input id="eni" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>';
      } else if (e.t === 'choice' || e.t === 'listen') {
        if (e.t === 'listen') h += '<div class="row"><button type="button" id="enp">Ouvir</button><button type="button" class="ghost sm" id="enps">Ouvir devagar</button></div>' + (HAS_TTS ? '' : '<p class="sm muted">Seu navegador não tem voz sintética. O texto fica disponível abaixo.</p><p class="sm"><i>' + esc(e.say) + '</i></p>');
        h += '<div role="radiogroup" aria-label="Alternativas" class="en-opts">' + e.o.map(function (o, k) { return '<label class="chk en-opt"><input type="radio" name="eno" value="' + k + '"> <span>' + esc(o) + '</span></label>'; }).join('') + '</div>';
      } else if (e.t === 'write') {
        h += '<div class="field"><label for="enw">Seu texto em inglês</label><textarea id="enw" rows="5" lang="en"></textarea><p class="sm muted" id="enwc">0 palavras</p></div><p class="sm"><b>Confira o seu texto:</b></p><div class="en-chk">' + (e.checklist || []).map(function (c, k) { return '<label class="chk"><input type="checkbox" data-k="' + k + '"> <span>' + esc(c) + '</span></label>'; }).join('') + '</div>';
      }
      X.innerHTML = h;
      wire(e);
    }
    function wire(e) {
      var inp = X.querySelector('#eni'); if (inp) { inp.focus(); inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); check(); } }); }
      var p = X.querySelector('#enp'); if (p) { p.addEventListener('click', function () { speak(e.say, false); }); X.querySelector('#enps').addEventListener('click', function () { speak(e.say, true); }); }
      var tb = X.querySelector('#ent'); if (tb) tb.addEventListener('click', function () { X.querySelector('#entx').hidden = false; });
      if (e.t === 'order') {
        var bank = X.querySelector('#enb'), out = X.querySelector('#eno');
        function paint() {
          out.innerHTML = picked.map(function (k, z) { return '<button type="button" class="en-w on" data-z="' + z + '">' + esc(e._w[k]) + '</button>'; }).join('');
          bank.innerHTML = e._w.map(function (w, k) { return picked.indexOf(k) >= 0 ? '' : '<button type="button" class="en-w" data-k="' + k + '">' + esc(w) + '</button>'; }).join('');
        }
        paint();
        bank.addEventListener('click', function (ev) { var b = ev.target.closest('[data-k]'); if (!b || answered) return; picked.push(+b.getAttribute('data-k')); paint(); });
        out.addEventListener('click', function (ev) { var b = ev.target.closest('[data-z]'); if (!b || answered) return; picked.splice(+b.getAttribute('data-z'), 1); paint(); });
        X.querySelector('#enr').addEventListener('click', function () { if (answered) return; picked = []; paint(); });
      }
      var w = X.querySelector('#enw'); if (w) w.addEventListener('input', function () { var c = (w.value.trim().match(/\S+/g) || []).length; X.querySelector('#enwc').textContent = c + (c === 1 ? ' palavra' : ' palavras'); });
    }
    function check() {
      if (answered) return; var e = ex[i], ok = false, shown = '';
      if (e.t === 'order') { if (!picked.length) { say('Toque nas palavras para montar a frase.', 'bad'); return; } var s = picked.map(function (k) { return e._w[k]; }).join(' '); ok = okText(s, [e.a].concat(e.alt || [])); shown = e.a; }
      else if (e.t === 'gap' || e.t === 'fix' || e.t === 'dictate') { var v = X.querySelector('#eni').value; if (!v.trim()) { say('Escreva a resposta.', 'bad'); return; } var ans = e.t === 'dictate' ? [e.say].concat(e.alt || []) : e.a; ok = okText(v, ans); shown = ans[0]; }
      else if (e.t === 'choice' || e.t === 'listen') { var r = X.querySelector('input[name=eno]:checked'); if (!r) { say('Escolha uma alternativa.', 'bad'); return; } ok = +r.value === e.a; shown = e.o[e.a]; }
      else if (e.t === 'write') {
        var txt = X.querySelector('#enw').value, words = (txt.trim().match(/\S+/g) || []).length, boxes = X.querySelectorAll('.en-chk input'), all = Array.prototype.every.call(boxes, function (b) { return b.checked; });
        if (words < (e.min || 20)) { say('Escreva pelo menos ' + (e.min || 20) + ' palavras (você escreveu ' + words + ').', 'bad'); return; }
        if (!all) { say('Releia o texto e marque todos os itens da lista antes de verificar.', 'bad'); return; }
        ok = true; shown = e.model;
      }
      answered = true; C.hidden = true; N.hidden = false; N.focus(); results[i] = ok; if (ok) score++;
      var extra = e.explain ? ' ' + esc(e.explain) : '';
      if (e.t === 'write') say('<b>Texto registrado.</b> Compare com este exemplo e ajuste o seu:<br><i>' + esc(shown) + '</i>' + extra, 'ok');
      else say(ok ? '<b>Correto.</b>' + extra : '<b>Ainda não.</b> Resposta esperada: <b>' + esc(shown) + '</b>.' + extra, ok ? 'ok' : 'bad');
      head();
    }
    function finish() {
      var pass = lab.pass || 0.8, ratio = n ? score / n : 1, done = ratio >= pass;
      host.querySelector('#elb').style.width = '100%';
      var miss = ex.map(function (e, k) { return results[k] ? '' : '<li>' + esc(e.q || e.wrong || '') + '</li>'; }).join('');
      X.innerHTML = '<h3>Resultado: ' + score + ' de ' + n + ' (' + Math.round(ratio * 100) + '%)</h3><p>' + (done ? '<b style="color:var(--ok)">Laboratório concluído.</b>' : 'Para concluir, acerte pelo menos ' + Math.round(pass * 100) + '%. Refaça e tente de novo.') + '</p>' + (miss ? '<p class="sm"><b>Reveja:</b></p><ul class="sm">' + miss + '</ul>' : '');
      M.textContent = ''; C.hidden = true; N.hidden = true; H.hidden = true;
      var r = document.createElement('button'); r.type = 'button'; r.className = 'pri'; r.textContent = 'Refazer'; r.addEventListener('click', function () { i = 0; score = 0; results = new Array(n); H.hidden = false; draw(); }); X.appendChild(r);
      if (done && !state.done) { state.done = Date.now(); state.helped = helped; if (hooks.onDone) hooks.onDone(state); }
      state.best = Math.max(state.best || 0, Math.round(ratio * 100)); if (hooks.onDone && !done) hooks.onDone(state);
    }
    C.addEventListener('click', check);
    N.addEventListener('click', function () { i++; draw(); });
    H.addEventListener('click', function () { var e = ex[i]; if (!e || answered) return; helped = true; say('Dica: ' + esc(e.tip || 'Releia a regra da lição relacionada e tente de novo.')); });
    draw();
    return { status: function () { return { i: i, n: n, score: score }; }, _check: check, _ex: ex };
  }
  window.EnLab = { mount: mount, _norm: norm, _okText: okText };
})();
