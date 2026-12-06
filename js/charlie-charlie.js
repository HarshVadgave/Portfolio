/* ==========================================================
   CHARLIE CHARLIE — portfolio mini game (vanilla JS, no deps)
   Fictional entertainment simulation. Results are random.
   ========================================================== */
(function () {
  'use strict';
  if (window.CharlieCharlie) return; // never initialise twice

  /* ---------- CONFIG (edit me) ---------- */
  var CFG = {
      // Your logo. Add data-cc-logo to it to be 100% sure, else these are tried.
    logoSelector: '.nav-logo, [data-cc-logo]',
    tripleClickMs: 800,
    thinkMs: 1400,        // suspense before spinning
    spinMs: 5200,         // spin + slow down
    minTurns: 4,          // full rotations before settling
    answers: ['YES', 'NO', 'MAYBE']
  };

  var reduceMotionMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  /* ---------- State ---------- */
  var root = null, els = {};
  var state = 'closed';              // closed | intro | idle | waiting | spinning | result
  var lastTrigger = null;
  var rafId = 0, thinkTimer = 0, runToken = 0;
  var topAngle = 90, bottomAngle = 0; // direction the pencil TIP points, degrees clockwise from "up"
  var audio = { ctx: null, on: false };

  /* ---------- Markup ---------- */
  function build() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'cc-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Charlie Charlie game');
    root.dataset.state = 'intro';
    root.innerHTML =
      '<div class="cc-panel" tabindex="-1">' +
        '<div class="cc-topbar">' +
          '<span class="cc-topbar__title">CHARLIE.EXE // fiction</span>' +
          '<div class="cc-topbar__actions">' +
            '<button type="button" class="cc-btn cc-btn--small cc-btn--sound" data-cc="sound" aria-pressed="false">SOUND: OFF</button>' +
            '<button type="button" class="cc-btn cc-btn--small cc-btn--pink" data-cc="exit">EXIT GAME ×</button>' +
          '</div>' +
        '</div>' +

        '<section class="cc-screen cc-screen--intro cc-grain">' +
          '<div class="cc-dots" aria-hidden="true"><i></i><i></i><i></i></div>' +
          '<h2 class="cc-title"><span>Charlie</span><span>Charlie</span></h2>' +
          '<div class="cc-sub">ARE YOU THERE?</div>' +
          '<p class="cc-lead">Some questions are better left unasked.</p>' +
          '<p class="cc-disclaimer">A fictional interactive game for entertainment.</p>' +
          '<button type="button" class="cc-btn cc-btn--big" data-cc="start">START THE GAME →</button>' +
        '</section>' +

        '<section class="cc-screen cc-screen--game">' +
          '<h2 class="cc-heading">Charlie <em>Charlie</em></h2>' +
          '<div class="cc-board" aria-label="Game board: YES and NO quadrants with two crossed pencils">' +
            '<div class="cc-quad cc-quad--yes" data-q="tl">YES</div>' +
            '<div class="cc-quad cc-quad--no" data-q="tr">NO</div>' +
            '<div class="cc-quad cc-quad--no" data-q="bl">NO</div>' +
            '<div class="cc-quad cc-quad--yes" data-q="br">YES</div>' +
            pencilHTML('bottom') + pencilHTML('top') +
          '</div>' +

          '<form class="cc-form" novalidate>' +
            '<label class="cc-label" for="cc-question">ASK YOUR QUESTION</label>' +
            '<input class="cc-input" id="cc-question" type="text" maxlength="120" autocomplete="off" placeholder="Charlie, Charlie, are you there?">' +
            '<div class="cc-error" role="alert" aria-live="assertive"></div>' +
            '<button type="submit" class="cc-btn cc-btn--big">ASK CHARLIE →</button>' +
          '</form>' +

          '<div class="cc-status" role="status" aria-live="polite"></div>' +

          '<div class="cc-result" data-answer="">' +
            '<p class="cc-q-echo"></p>' +
            '<p class="cc-result__label">CHARLIE\'S ANSWER</p>' +
            '<p class="cc-result__answer" aria-live="polite"></p>' +
            '<div class="cc-result__actions">' +
              '<button type="button" class="cc-btn" data-cc="again">ASK AGAIN ↻</button>' +
              '<button type="button" class="cc-btn cc-btn--pink" data-cc="exit">EXIT GAME ×</button>' +
            '</div>' +
          '</div>' +
          '<p class="cc-note">Random simulation. Nothing supernatural here.</p>' +
        '</section>' +
      '</div>';
    document.body.appendChild(root);

    els.panel = root.querySelector('.cc-panel');
    els.form = root.querySelector('.cc-form');
    els.input = root.querySelector('.cc-input');
    els.error = root.querySelector('.cc-error');
    els.status = root.querySelector('.cc-status');
    els.result = root.querySelector('.cc-result');
    els.answer = root.querySelector('.cc-result__answer');
    els.echo = root.querySelector('.cc-q-echo');
    els.top = root.querySelector('.cc-pencil--top');
    els.bottom = root.querySelector('.cc-pencil--bottom');
    els.sound = root.querySelector('[data-cc="sound"]');
    els.quads = root.querySelectorAll('.cc-quad');

    // Listeners are attached exactly once, here.
    root.addEventListener('click', onRootClick);
    els.form.addEventListener('submit', function (e) { e.preventDefault(); askQuestion(); });
    els.input.addEventListener('input', function () { setError(''); });
    root.addEventListener('keydown', trapTab);
    renderPencils();
  }

  function pencilHTML(which) {
    return '<div class="cc-pencil cc-pencil--' + which + '" aria-hidden="true">' +
      '<span class="cc-pencil__eraser"></span><span class="cc-pencil__ferrule"></span>' +
      '<span class="cc-pencil__body"></span>' +
      '<span class="cc-pencil__wood"><span class="cc-pencil__lead"></span></span></div>';
  }

  /* ---------- Open / close ---------- */
  function openGame(trigger) {
    if (state !== 'closed') return;
    build();
    lastTrigger = trigger && trigger.focus ? trigger : document.activeElement;
    resetBoard();
    setState('intro');
    var sbw = window.innerWidth - document.documentElement.clientWidth;
    if (sbw > 0) document.documentElement.style.setProperty('--cc-sbw', sbw + 'px');
    document.documentElement.classList.add('cc-lock');
    if (sbw > 0) document.body.style.paddingRight = sbw + 'px';
    root.classList.add('cc-open');
    document.addEventListener('keydown', onDocKey);
    els.panel.focus({ preventScroll: true });
    var startBtn = root.querySelector('[data-cc="start"]');
    if (startBtn) startBtn.focus({ preventScroll: true });
  }

  function closeGame() {
    if (state === 'closed') return;
    cancelActivity();
    stopAudio();
    root.classList.remove('cc-open');
    document.removeEventListener('keydown', onDocKey);
    document.documentElement.classList.remove('cc-lock');
    document.body.style.paddingRight = '';
    state = 'closed';
    var t = lastTrigger;
    lastTrigger = null;
    if (t && document.contains(t)) t.focus({ preventScroll: true });
    resetBoard();
  }

  /* ---------- Flow ---------- */
  function startGame() {
    if (state !== 'intro') return;
    setState('idle');
    els.input.focus({ preventScroll: true });
  }

  function askQuestion() {
    if (state !== 'idle') return; // blocks repeat submissions mid-animation
    var q = els.input.value.trim();
    if (q.length < 3) {
      setError('Type a real question first (3+ characters).');
      els.input.setAttribute('aria-invalid', 'true');
      els.input.focus();
      return;
    }
    setError('');
    els.echo.textContent = '“' + q + '”';
    els.input.blur();
    setState('waiting');
    els.status.textContent = 'Charlie is listening';
    var token = ++runToken;
    thinkTimer = setTimeout(function () {
      if (token !== runToken || state !== 'waiting') return;
      var answer = pickAnswer();
      setState('spinning');
      els.status.textContent = 'Charlie is answering';
      animatePencils(answer, token);
    }, reduceMotionMQ.matches ? 400 : CFG.thinkMs);
  }

  // Balanced: uniform pick across YES / NO / MAYBE
  function pickAnswer() {
    var a = CFG.answers;
    if (window.crypto && crypto.getRandomValues) {
      var buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return a[buf[0] % a.length];
    }
    return a[Math.floor(Math.random() * a.length)];
  }

  // Quadrant centres (tip angle, clockwise from up): TR=NO 45, BR=YES 135, BL=NO 225, TL=YES 315
  function targetFor(answer) {
    var jitter = function (n) { return (Math.random() * 2 - 1) * n; };
    if (answer === 'YES') return (Math.random() < .5 ? 315 : 135) + jitter(14);
    if (answer === 'NO') return (Math.random() < .5 ? 45 : 225) + jitter(14);
    return (Math.random() < .5 ? 90 : 270) + jitter(4); // MAYBE: lands right on the dividing line
  }

  function animatePencils(answer, token) {
    cancelAnimationFrame(rafId);
    var reduce = reduceMotionMQ.matches;
    var duration = reduce ? 700 : CFG.spinMs;
    var start = topAngle % 360;
    var target = targetFor(answer);
    var end = target;
    while (end < start + (reduce ? 0 : CFG.minTurns * 360)) end += 360;
    var bottomBase = bottomAngle;
    var t0 = performance.now();
    var lastTick = Math.floor(start / 45);

    function frame(now) {
      if (token !== runToken || state !== 'spinning') return;
      var t = Math.min((now - t0) / duration, 1);
      var eased = 1 - Math.pow(1 - t, 4);                  // fast start, long slow-down
      var jitter = reduce ? 0 : Math.sin(t * 70) * 3 * Math.pow(1 - t, 2);
      topAngle = start + (end - start) * eased + jitter;
      // bottom pencil: independent small drift that dies out
      bottomAngle = bottomBase + (reduce ? 0 : Math.sin(t * 22 + 1) * 5 * (1 - t));
      renderPencils();
      var tick = Math.floor(topAngle / 45);
      if (tick !== lastTick && t < 0.97) { lastTick = tick; playTick(1 - t); }
      if (t < 1) { rafId = requestAnimationFrame(frame); }
      else {
        topAngle = end % 360; bottomAngle = bottomBase; renderPencils();
        showResult(answer);
      }
    }
    rafId = requestAnimationFrame(frame);
  }

  function showResult(answer) {
    if (state !== 'spinning') return;
    setState('result');
    els.result.dataset.answer = answer;
    els.answer.textContent = answer;
    highlightQuadrant();
    playReveal(answer);
    var again = root.querySelector('[data-cc="again"]');
    if (again) again.focus({ preventScroll: true });
  }

  function resetGame() {
    if (state !== 'result') return;
    resetBoard();
    setState('idle');
    els.input.focus({ preventScroll: true });
  }

  /* ---------- Sound (OFF by default, Web Audio, no files) ---------- */
  function toggleSound() {
    audio.on = !audio.on;
    if (audio.on) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { audio.on = false; return syncSoundBtn(); }
        audio.ctx = audio.ctx || new AC();       // created inside a user gesture
        if (audio.ctx.state === 'suspended') audio.ctx.resume();
        playTick(.8);
      } catch (e) { audio.on = false; }
    } else { stopAudio(); }
    syncSoundBtn();
  }
  function syncSoundBtn() {
    if (!els.sound) return;
    els.sound.setAttribute('aria-pressed', String(audio.on));
    els.sound.textContent = 'SOUND: ' + (audio.on ? 'ON' : 'OFF');
  }
  function stopAudio() {
    audio.on = false;
    if (audio.ctx) { try { audio.ctx.close(); } catch (e) {} audio.ctx = null; }
    syncSoundBtn();
  }
  function beep(freq, dur, type, vol) {
    if (!audio.on || !audio.ctx) return;
    var c = audio.ctx, o = c.createOscillator(), g = c.createGain(), n = c.currentTime;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, n);
    g.gain.exponentialRampToValueAtTime(0.0001, n + dur);
    o.connect(g); g.connect(c.destination);
    o.start(n); o.stop(n + dur + .02);
  }
  function playTick(slow) { beep(180 + 220 * slow, .05, 'square', .035); }
  function playReveal(a) {
    if (a === 'YES') { beep(520, .12, 'square', .05); setTimeout(function () { beep(780, .2, 'square', .05); }, 120); }
    else if (a === 'NO') { beep(300, .14, 'sawtooth', .05); setTimeout(function () { beep(190, .25, 'sawtooth', .05); }, 130); }
    else { beep(400, .12, 'triangle', .06); setTimeout(function () { beep(400, .12, 'triangle', .06); }, 220); }
  }

  /* ---------- Helpers ---------- */
  function setState(s) { state = s; root.dataset.state = s; }
  function setError(msg) {
    els.error.textContent = msg;
    if (!msg) els.input.removeAttribute('aria-invalid');
  }
  function renderPencils() {
    // pencil is drawn pointing right (=90°), so rotate by angle-90
    els.top.style.transform = 'translate(-50%,-50%) rotate(' + (topAngle - 90) + 'deg)';
    els.bottom.style.transform = 'translate(-50%,-50%) rotate(' + (bottomAngle - 90) + 'deg)';
  }
  function highlightQuadrant() {
    var a = ((topAngle % 360) + 360) % 360, key = null;
    if (el_isNear(a, 90) || el_isNear(a, 270)) return; // MAYBE: on the line, no quadrant lit
    key = a < 90 ? 'tr' : a < 180 ? 'br' : a < 270 ? 'bl' : 'tl';
    var q = root.querySelector('[data-q="' + key + '"]');
    if (q) q.classList.add('cc-hit');
  }
  function el_isNear(a, b) { return Math.abs(a - b) < 9; }
  function resetBoard() {
    cancelActivity();
    topAngle = 90; bottomAngle = 0;
    if (!els.top) return;
    renderPencils();
    els.input.value = '';
    setError('');
    els.result.dataset.answer = '';
    els.answer.textContent = '';
    Array.prototype.forEach.call(els.quads, function (q) { q.classList.remove('cc-hit'); });
  }
  function cancelActivity() {
    runToken++;
    cancelAnimationFrame(rafId); rafId = 0;
    clearTimeout(thinkTimer); thinkTimer = 0;
  }

  /* ---------- Events ---------- */
  function onRootClick(e) {
    var btn = e.target.closest('[data-cc]');
    if (!btn || !root.contains(btn)) return; // clicks inside the panel never close it
    switch (btn.dataset.cc) {
      case 'start': startGame(); break;
      case 'again': resetGame(); break;
      case 'sound': toggleSound(); break;
      case 'exit': closeGame(); break;
    }
  }
  function onDocKey(e) { if (e.key === 'Escape') { e.preventDefault(); closeGame(); } }
  function trapTab(e) {
    if (e.key !== 'Tab') return;
    var f = Array.prototype.filter.call(
      root.querySelectorAll('button, input, [href]'),
      function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- Portfolio integration ---------- */
  function injectHeroButton() {
    if (document.querySelector('.cc-play-btn')) return;
    var wrap = document.querySelector('.hero-btns');
    var ref = wrap && wrap.querySelector('.btn');
    if (!wrap) { console.warn('[CharlieCharlie] .hero-btns not found. Add <button data-cc-open>PLAY CHARLIE CHARLIE ↗</button> manually.'); return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = (ref ? 'btn ' : '') + 'cc-play-btn'; // reuse .btn for identical size/spacing
    b.textContent = 'PLAY CHARLIE CHARLIE ↗';
    b.setAttribute('data-cc-open', '');
    wrap.appendChild(b);
  }

  function bindEntryPoints() {
    // One delegated listener covers the injected button and any [data-cc-open] you add by hand.
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-cc-open]');
      if (t) { e.preventDefault(); openGame(t); }
    });

    // Easter egg: 3 clicks on the logo within tripleClickMs. Never preventDefault -> normal logo behaviour stays.
    var count = 0, timer = 0;
    document.addEventListener('click', function (e) {
      var logo = e.target.closest && e.target.closest(CFG.logoSelector);
      if (!logo || logo.closest('.cc-overlay')) return;
      count++;
      clearTimeout(timer);
      timer = setTimeout(function () { count = 0; }, CFG.tripleClickMs);
      if (count >= 3) { count = 0; clearTimeout(timer); openGame(logo); }
    }, true);
  }

  function init() { injectHeroButton(); bindEntryPoints(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.CharlieCharlie = {
    openGame: openGame, closeGame: closeGame, startGame: startGame, askQuestion: askQuestion,
    animatePencils: animatePencils, showResult: showResult, resetGame: resetGame, toggleSound: toggleSound
  };
})();
