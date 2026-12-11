/* ══════════════════════════════════════════════════════════════
   박자에 원수갚기 · 버튼 연주 연습 (시범판)
   - 큰 원형 버튼을 음표 길이만큼 꾹 누르고, 쉼표에서 손을 뗀다
   - 누르고 있는 동안 색소폰 느낌의 지속음이 나고, 떼면 즉시 멈춘다
   - 시작(Onset) · 길이 유지(Hold) · 쉼표(Rest)를 나눠서 채점한다
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var SONGS = window.BUTTON_SONGS || [];

  /* 판정 기준 — 시니어 학습자에게 넉넉하게
     길이 유지(Hold)는 음 길이에 따라 두 가지로 나눈다.
     · 1박(4분음표) 이하 — 박자에 맞춰 '톡~꾹' 누르는 것이 자연스러우므로
       30%만 눌러도 완주, 진행 링은 35%에서 꽉 찬다.
     · 2박 이상 긴 음 — '꾹 누르고 쉼표에서 떼기'가 취지이므로 55%에서 완주.
     이렇게 하면 60BPM 4분음표를 300~500ms 눌러 떼도 '짧았어요'가 뜨지 않는다. */
  var C = {
    PERFECT: 180,     /* 시작 ±180ms  → PERFECT (60BPM 1박 1000ms 기준 ±18%) */
    GOOD: 280,        /* 시작 ±280ms  → GOOD (±28%) — 안드로이드 터치·오디오 지연 몫 */
    TAP_DUR: 1.0,     /* 여기까지를 '짧은 음'(4분음표·8분음표)으로 본다 */
    TAP_FULL: 0.35,   /* 짧은 음: 음 길이의 35%에서 링이 한 바퀴 꽉 참 = 완주 */
    TAP_OK: 0.30,     /* 짧은 음: 30%(60BPM 4분음표 = 300ms)만 눌러도 완주 */
    TAP_SHORT: 0.10,  /* 짧은 음: 10~30% → 짧았어요, 그 아래는 MISS */
    LONG_FULL: 0.55,  /* 긴 음(2·3·4박): 55%에서 링이 꽉 참 = 완주 */
    LONG_OK: 0.55,    /* 긴 음: 55% 이상 누르면 길이 유지 성공 */
    LONG_SHORT: 0.30, /* 긴 음: 30~55% → 짧았어요, 그 아래는 MISS */
    HOLD_EPS: 0.002,  /* 링 꽉 참 판정의 틈 — 손끝 오차(1~2ms)는 꽉 찬 것으로 */
    TAP_MAX: 0.5,     /* 반 박 이하(8분음표)는 톡 눌러도 인정 */
    REST_GRACE: 200,  /* 쉼표가 시작된 뒤 이만큼은 늦게 떼어도 봐 준다 */
    AHEAD: 450,       /* 음표보다 이만큼 먼저 누르면 '조금 빨라요' */
    TAIL: 600         /* 곡 끝 여유 */
  };

  /* 음 길이에 따른 완주 기준 */
  function isTapNote(n) { return n.dur <= C.TAP_DUR + 1e-6; }
  function holdFull(n) { return isTapNote(n) ? C.TAP_FULL : C.LONG_FULL; }
  function holdOkAt(n) { return isTapNote(n) ? C.TAP_OK : C.LONG_OK; }
  function holdShortAt(n) { return isTapNote(n) ? C.TAP_SHORT : C.LONG_SHORT; }

  var S = {
    songIx: 0, bpm: 60, sound: true,
    phase: 'idle',              /* idle | count | play | done */
    cells: [], notes: [], rests: [], systems: [],
    beatMs: 1000, totalMs: 0,
    startAbs: 0, timeOffset: 0,
    clickTotal: 0, clickNext: 0, ignoreUntil: 0,
    vt: 0, test: false, raf: 0,
    pressed: false, downMs: 0, heldNote: null, ignoreUntilUp: false, cancelPending: false,
    ringKeep: -1, lastUpMs: -1e9,
    combo: 0, maxCombo: 0, points: 0,
    perfect: 0, good: 0, miss: 0,
    restHit: {},
    winStart: 0, nShow: 2, vbW: 340, svgW: 0,
    curHi: -1, countShown: -1, quiet: false,
    lastStatus: '', lastFace: '', lastSub: ''
  };

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function setText(el, t) { if (el && el.textContent !== t) el.textContent = t; }

  /* ───────────── 소리 ───────────── */
  var AC = null, MASTER = null, TONE = null, RESUMING = false;

  function ensureAudio() {
    if (AC) {
      if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} }
      return AC;
    }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      AC = new Ctx();
      MASTER = AC.createGain();
      MASTER.gain.value = 0.9;
      MASTER.connect(AC.destination);
    } catch (e) { AC = null; }
    return AC;
  }
  /* 무음 1샘플을 한 번 재생해 두면 모바일 브라우저(삼성 인터넷·안드로이드 크롬·iOS)에서
     오디오 잠금이 확실히 풀린다 */
  var PRIMED = false;
  function primeAudio(a) {
    if (PRIMED || !a || a.state !== 'running' || !a.createBufferSource) return;
    try {
      var buf = a.createBuffer(1, 1, a.sampleRate || 22050);
      var src = a.createBufferSource();
      src.buffer = buf;
      src.connect(a.destination);
      src.start(0);
      PRIMED = true;
    } catch (e) {}
  }
  function unlockAudio() {
    var a = ensureAudio();
    if (!a) return;
    if (a.state !== 'running') {
      /* 모바일에서는 resume()이 곧바로 끝나지 않는다 — 끝난 순간 남은 메트로놈을 채운다 */
      if (RESUMING) return;
      RESUMING = true;
      try {
        var pr = a.resume();
        var done = function () { RESUMING = false; primeAudio(a); scheduleClicks(); };
        if (pr && pr.then) pr.then(done, function () { RESUMING = false; });
        else done();
      } catch (e) { RESUMING = false; }
      return;
    }
    primeAudio(a);
  }

  /* 완주 알림음(링이 꽉 차는 순간) — 부드러운 두 음 */
  function okTick() {
    if (!S.sound) return;
    var a = ensureAudio(); if (!a) return;
    var t = a.currentTime + 0.002;
    [1318.5, 1760].forEach(function (fq, i) {
      var o = a.createOscillator(), g = a.createGain();
      o.type = 'sine'; o.frequency.value = fq;
      var t0 = t + i * 0.07;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.085, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      o.connect(g); g.connect(MASTER);
      o.start(t0); o.stop(t0 + 0.19);
    });
  }

  function clickAt(when, accent) {
    if (!S.sound) return;
    var a = ensureAudio(); if (!a) return;
    var t = Math.max(when, a.currentTime + 0.002);
    var o = a.createOscillator(), g = a.createGain();
    o.type = 'square';
    o.frequency.value = accent ? 1500 : 1000;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 0.10 : 0.055, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(MASTER);
    o.start(t); o.stop(t + 0.07);
  }

  var SEMI = [0, 1, 3, 5, 7, 8, 10];
  function stepFreq(step) {
    var oct = Math.floor(step / 7), idx = step - oct * 7;
    var midi = 64 + SEMI[((idx % 7) + 7) % 7] + 12 * oct;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /* 누르고 있는 동안 이어지는 색소폰·리드 느낌의 지속음 */
  function startTone(cell) {
    if (!S.sound) return;
    var a = ensureAudio(); if (!a) return;
    stopTone(true);
    var song = SONGS[S.songIx];
    var step = (cell && cell.step != null) ? cell.step : (song && song.pitch != null ? song.pitch : 2);
    var f = stepFreq(step);
    var t = a.currentTime;
    var o1 = a.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = f;
    var o2 = a.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 1.004;
    var lp = a.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = Math.min(2800, Math.max(700, f * 4.4)); lp.Q.value = 0.7;
    var g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.19, t + 0.055);      /* 짧고 따뜻한 어택 */
    var lfo = a.createOscillator(); lfo.frequency.value = 5.1;
    var lg = a.createGain(); lg.gain.value = f * 0.005;
    lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
    o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(MASTER);
    o1.start(t); o2.start(t); lfo.start(t);
    TONE = { o1: o1, o2: o2, lfo: lfo, g: g };
  }
  function stopTone(fast) {
    if (!TONE) return;
    var a = ensureAudio();
    var t0 = TONE; TONE = null;
    try {
      var t = a ? a.currentTime : 0;
      var r = fast ? 0.012 : 0.06;
      t0.g.gain.cancelScheduledValues(t);
      t0.g.gain.setValueAtTime(Math.max(0.0001, t0.g.gain.value), t);
      t0.g.gain.linearRampToValueAtTime(0.0001, t + r);
      t0.o1.stop(t + r + 0.03); t0.o2.stop(t + r + 0.03); t0.lfo.stop(t + r + 0.03);
    } catch (e) {}
  }

  /* ───────────── 곡 짓기 ───────────── */
  function buildSong() {
    var song = SONGS[S.songIx];
    if (!song) return;
    S.beatMs = 60000 / S.bpm;
    S.cells = []; S.notes = []; S.rests = [];
    song.measures.forEach(function (m, mi) {
      m.forEach(function (c) {
        var i = S.cells.length;
        var cell = {
          i: i, m: mi, t: mi * 4 + c.t, dur: c.d,
          step: (c.s == null ? null : c.s), rest: (c.s == null),
          onset: null, hold: null, q: null, downMs: 0, full: false
        };
        cell.onMs = cell.t * S.beatMs;
        cell.endMs = (cell.t + cell.dur) * S.beatMs;
        S.cells.push(cell);
        if (cell.rest) S.rests.push(cell); else S.notes.push(cell);
      });
    });
    S.totalMs = song.measures.length * 4 * S.beatMs;
    S.systems = song.measures.map(function (m, mi) {
      var first = null, list = [];
      S.cells.forEach(function (c) { if (c.m === mi) { if (!first) first = c; list.push(c); } });
      return { m: mi, cells: list, index0: first ? first.i : 0 };
    });
  }

  /* ───────────── 악보 그리기 ───────────── */
  function sysSvg(sys) {
    var song = SONGS[S.songIx];
    var mapped = sys.cells.map(function (c) {
      return { t: c.t - c.m * 4, dur: c.dur, rest: c.rest, step: c.step, m: 0 };
    });
    return RBScore.system(mapped, {
      type: song.type || 'rhythm',
      wide: false,
      vbW: S.vbW,
      first: sys.m === 0,
      measures: 1,
      measureNo: 0,
      index0: sys.index0,
      melody: !!song.melody,
      last: sys.m === song.measures.length - 1
    });
  }

  function layoutScore(reset) {
    var inner = $('scoreInner');
    var W = inner.clientWidth - 6;
    var H = inner.clientHeight - 4;
    if (W < 80 || H < 50 || !S.systems.length) return;

    if (reset) S.winStart = 0;
    var nShow = Math.min(2, S.systems.length);
    var user = S.systems;   /* 전체 마디 */
    S.winStart = clamp(S.winStart, 0, Math.max(0, user.length - 1));
    function fit(list, gap) {
      var vbW = 300, out = [], guard = 0;
      function draw(w) { S.vbW = w; return list.map(sysSvg); }
      out = draw(vbW);
      while (out.some(function (o) { return o.tight; }) && guard++ < 22) {
        vbW = Math.round(vbW * 1.06); out = draw(vbW);
      }
      guard = 0;
      while (guard++ < 46) {
        var total = gap * (out.length - 1);
        out.forEach(function (o) { total += W * o.height / vbW; });
        if (total <= H) break;
        vbW = Math.round(vbW * 1.06); out = draw(vbW);
      }
      var sumH = 0;
      out.forEach(function (o) { sumH += o.height; });
      var maxW = Math.floor((H - gap * (out.length - 1)) * vbW / Math.max(1, sumH));
      return { out: out, vbW: vbW, sw: Math.max(110, Math.min(W, maxW)) };
    }
    var GAP = 11;
    nShow = Math.min(nShow, user.length - S.winStart);
    var res = fit(user.slice(S.winStart, S.winStart + nShow), GAP);
    /* 두 단이 너무 작아지면(짧은 화면) 지금 줄 하나만 크게 — 페이지를 넘겨 가며 */
    if (res.sw < 190 && nShow > 1) {
      nShow = 1;
      res = fit(user.slice(S.winStart, S.winStart + 1), GAP);
    }
    S.nShow = nShow;
    S.vbW = res.vbW;
    S.svgW = res.sw;

    var html = '<div class="page">';
    res.out.forEach(function (o) {
      html += '<div class="syswrap" style="width:' + res.sw + 'px">' + o.svg + '</div>';
    });
    html += '</div>';
    inner.innerHTML = html;
    applyMarks();
    highlight(S.curHi);
  }

  function mark(i, cls) {
    var el = $('scoreInner').querySelector('g.beat[data-i="' + i + '"]');
    if (!el) return;
    el.classList.remove('hit-perfect', 'hit-good', 'beat-miss');
    if (cls) el.classList.add(cls);
  }
  function applyMarks() {
    S.notes.forEach(function (n) {
      if (n.q === 'perfect') mark(n.i, 'hit-perfect');
      else if (n.q === 'good') mark(n.i, 'hit-good');
      else if (n.q === 'miss') mark(n.i, 'beat-miss');
    });
    S.rests.forEach(function (r) { if (S.restHit[r.i]) mark(r.i, 'beat-miss'); });
  }
  function highlight(i) {
    var inner = $('scoreInner');
    var prev = inner.querySelector('g.beat.on');
    if (prev) prev.classList.remove('on');
    if (i >= 0) {
      var el = inner.querySelector('g.beat[data-i="' + i + '"]');
      if (el) el.classList.add('on');
    }
    S.curHi = i;
  }

  function flash(kind, text) {
    var pop = $('pop');
    pop.className = 'popjudge' + (kind ? ' ' + kind : '');
    pop.textContent = text;
    void pop.offsetWidth;
    pop.classList.add('show');
  }

  function status(text, cls) {
    var el = $('status');
    setText(el, text);
    var want = 'status' + (cls ? ' ' + cls : '');
    if (el.className !== want) el.className = want;
  }
  function face(main, sub) {
    setText($('face'), main);
    setText($('faceSub'), sub);
  }

  /* ───────────── 캐릭터 · 말풍선 ───────────── */
  var CH = { pulse: '', until: 0, base: '', bt1: 0, bt2: 0 };

  function setFace(f) {
    var el = $('char');
    if (el && el.getAttribute('data-face') !== f) el.setAttribute('data-face', f);
  }
  function bubble(text, ms) {
    var b = $('bubble');
    if (!b) return;
    b.textContent = text;
    b.hidden = false;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(CH.bt1); clearTimeout(CH.bt2);
    CH.bt1 = setTimeout(function () {
      b.classList.remove('show');
      CH.bt2 = setTimeout(function () { b.hidden = true; }, 220);
    }, ms || 1100);
  }
  function charPulse(f, text, ms) {
    if (S.quiet) return;
    CH.pulse = f;
    CH.until = Date.now() + (ms || 850);
    setFace(f);
    if (text) bubble(text, (ms || 850) + 260);
  }
  function updateChar(ms) {
    if (CH.pulse && Date.now() < CH.until) return;
    CH.pulse = '';
    var f = 'idle';
    if (S.phase === 'play') {
      var c = currentCell(ms);
      if (S.pressed && !S.heldNote) f = 'shock';
      else if (S.pressed && S.heldNote) f = 'focus';
      else if (c && !c.rest && (c.onMs - ms) <= 600) f = 'go';
    } else if (S.phase === 'done') {
      f = 'cheer';
    }
    if (f !== CH.base) { CH.base = f; setFace(f); }
  }

  /* ───────────── 터치 이펙트 · 꽃가루 ───────────── */
  var EMOJI = {
    press: ['🎵', '🎶', '✨', '⭐', '🎵'],
    perfect: ['✨', '⭐', '🎉'],
    good: ['💧', '✨'],
    miss: ['💧', '😅'],
    rest: ['🤫', '💦']
  };
  function fxAt(kind) {
    var layer = $('fxLayer');
    var el = $('bigBtn');
    if (!layer || !el) return;
    var r = el.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var list = EMOJI[kind] || EMOJI.press;
    var n = (kind === 'press') ? 5 : Math.min(3, list.length + 1);
    var R0 = r.width * 0.34;
    for (var i = 0; i < n; i++) {
      var d = document.createElement('span');
      d.className = 'pfx';
      d.textContent = list[i % list.length];
      var ang = -Math.PI / 2 + (i - (n - 1) / 2) * 0.5 + (Math.random() - 0.5) * 0.35;
      var dist = 46 + Math.random() * 66;
      d.style.left = (cx + Math.cos(ang) * R0) + 'px';
      d.style.top = (cy + Math.sin(ang) * R0) + 'px';
      d.style.fontSize = (16 + Math.random() * 11) + 'px';
      d.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      d.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      d.style.setProperty('--rot', (Math.random() * 70 - 35).toFixed(0) + 'deg');
      layer.appendChild(d);
      (function (node) {
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1020);
      })(d);
    }
    if (kind === 'press') {
      var ring = document.createElement('span');
      ring.className = 'ringburst';
      ring.style.left = cx + 'px';
      ring.style.top = cy + 'px';
      layer.appendChild(ring);
      setTimeout(function () { if (ring.parentNode) ring.parentNode.removeChild(ring); }, 780);
    }
  }
  function confetti(n) {
    var box = $('confetti');
    if (!box) return;
    box.innerHTML = '';
    var colors = ['#ffd23f', '#ff8a3d', '#2f6fe0', '#31c46f', '#ff5c8a', '#8a5cf6', '#28c2d6'];
    for (var i = 0; i < (n || 46); i++) {
      var p = document.createElement('i');
      var w = 6 + Math.random() * 7;
      p.style.left = (Math.random() * 100) + '%';
      p.style.width = w.toFixed(1) + 'px';
      p.style.height = (w * 1.4).toFixed(1) + 'px';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = (1.9 + Math.random() * 1.6).toFixed(2) + 's';
      p.style.animationDelay = (Math.random() * 0.55).toFixed(2) + 's';
      box.appendChild(p);
    }
    setTimeout(function () { box.innerHTML = ''; }, 4600);
  }
  function updateBeats(ms) {
    var dots = $('beatDots') ? $('beatDots').children : [];
    var beat = -1;
    if (S.phase === 'play') beat = Math.floor(ms / S.beatMs) % 4;
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('one', i === 0);
      dots[i].classList.toggle('on', i === beat);
    }
  }

  /* ───────────── 시계 ───────────── */
  /* 시간 기준은 언제나 performance.now() — 모바일에서 AudioContext가 늦게 깨어나도
     예비박·판정 시간이 튀지 않는다. 오디오는 소리를 낼 때만 쓴다. */
  var CLICK_LOOKAHEAD = 260;   /* ms — 이만큼 앞의 메트로놈을 미리 예약한다 */
  function clockSec() {
    if (S.test) return S.vt;
    return performance.now() / 1000;
  }
  function nowMs() { return (clockSec() - S.startAbs + S.timeOffset) * 1000; }

  /* 메트로놈 — 박자마다 게임 시간을 오디오 시간으로 옮겨 예약한다.
     AudioContext가 suspended 였다가 resume()으로 늦게 풀려도, 풀린 그 순간부터
     남은 예비박(4·3·2·1)과 본박을 확실히 울린다. 이미 한참 지난 박은 건너뛴다. */
  function scheduleClicks() {
    if (S.test || !S.clickTotal) return;
    var a = AC;
    if (!a || a.state !== 'running') return;
    if (S.phase !== 'count' && S.phase !== 'play') return;
    var now = nowMs();
    var nowA = a.currentTime;
    while (S.clickNext < S.clickTotal) {
      var k = S.clickNext;
      var ahead = (k - 4) * S.beatMs - now;    /* 곡 시작(0) 기준 — k=0이 예비박 '4' */
      if (ahead > CLICK_LOOKAHEAD) break;
      if (ahead < -S.beatMs * 0.6) { S.clickNext++; continue; }
      clickAt(ahead > 0 ? nowA + ahead / 1000 : nowA + 0.005, k % 4 === 0);
      S.clickNext++;
    }
  }

  /* ───────────── 판정 ───────────── */
  function nearestNote(ms) {
    var best = null, bd = 1e9;
    for (var i = 0; i < S.notes.length; i++) {
      var n = S.notes[i];
      if (n.onset) continue;
      var d = Math.abs(ms - n.onMs);
      if (d < bd) { bd = d; best = n; }
    }
    return (best && bd <= C.GOOD) ? best : null;
  }
  function restAt(ms) {
    for (var i = 0; i < S.rests.length; i++) {
      var r = S.rests[i];
      if (ms >= r.onMs && ms < r.endMs) return r;
    }
    return null;
  }
  function nextNoteAhead(ms) {
    for (var i = 0; i < S.notes.length; i++) {
      var n = S.notes[i];
      if (!n.onset && n.onMs >= ms) return n;
    }
    return null;
  }
  function currentCell(ms) {
    var cur = null;
    for (var i = 0; i < S.cells.length; i++) {
      if (S.cells[i].onMs <= ms + 1e-6) cur = S.cells[i]; else break;
    }
    return cur;
  }

  function resolveNote(n, late) {
    if (n.q) return;
    var q;
    if (n.onset === 'miss' || n.hold === 'miss') q = 'miss';
    else if (n.onset === 'perfect' && n.hold === 'ok') q = 'perfect';
    else q = 'good';
    n.q = q;
    if (q === 'miss') {
      S.combo = 0; S.miss++;
      flash('miss', late ? '새 음은 끊고 다시!' : 'MISS');
      mark(n.i, 'beat-miss');
      fxAt('miss');
      charPulse('sweat', late ? '새 음은 끊었다 다시!' : '앗, 놓쳤어요', 1100);
    } else {
      S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
      if (q === 'perfect') {
        S.perfect++; S.points += 100;
        mark(n.i, 'hit-perfect');
        if (S.combo >= 3) {
          fxAt('perfect');
          charPulse('star', '🔥 ' + S.combo + '콤보! 칼박자!', 950);
        } else {
          charPulse('star', '', 600);
        }
      } else {
        S.good++; S.points += 60;
        mark(n.i, 'hit-good');
        if (n.hold === 'short') {
          flash('good', '짧았어요!');
          fxAt('good');
          charPulse('sweat', '조금만 더 길게~', 1300);
        } else {
          charPulse('go', '', 500);
        }
      }
    }
    updateFoot();
  }

  function restViolation(r) {
    if (S.restHit[r.i]) return;
    S.restHit[r.i] = true;
    S.combo = 0;
    S.points = Math.max(0, S.points - 30);
    S.heldNote = null;
    stopTone();
    flash('rest', '쉼표예요! 손 떼세요');
    mark(r.i, 'beat-miss');
    fxAt('rest');
    charPulse('shock', '앗! 쉼표예요 🤫', 1500);
    updateFoot();
  }

  function beginPlay() {
    S.phase = 'play';
    S.countShown = -1;
    $('countIn').hidden = true;
  }

  function press() {
    /* 시작 누름의 손가락이 첫 음으로 새지 않게 — 단, pointerup을 놓쳐도 0.7초 뒤엔 풀린다 */
    if (S.ignoreUntilUp) {
      if (Date.now() < S.ignoreUntil) return;
      S.ignoreUntilUp = false;
    }
    /* 첫 음 판정 창(−280ms) 안이면 예비박 중이어도 첫 음 입력으로 받는다 */
    if (S.phase === 'count') {
      if (nowMs() < -C.GOOD) return;
      beginPlay();
    }
    if (S.phase !== 'play') return;
    /* 브라우저가 앞 손가락을 가져가(pointercancel) 눌림이 남아 있으면 새 누름으로 넘긴다 */
    if (S.pressed && S.cancelPending) { S.pressed = false; S.heldNote = null; S.cancelPending = false; stopTone(true); }
    if (S.pressed) return;
    var ms = nowMs();
    S.pressed = true; S.downMs = ms;
    S.heldNote = null;

    var n = nearestNote(ms);
    if (n) {
      var d = ms - n.onMs;
      n.onset = (Math.abs(d) <= C.PERFECT) ? 'perfect' : 'good';
      n.downMs = ms;
      S.heldNote = n;
      startTone(n);
      mark(n.i, n.onset === 'perfect' ? 'hit-perfect' : 'hit-good');
      flash(n.onset === 'perfect' ? 'perfect' : 'good', n.onset === 'perfect' ? 'PERFECT!' : 'GOOD!');
      fxAt('press');
      charPulse(n.onset === 'perfect' ? 'star' : 'go', '', 500);
      updateFoot();
      return;
    }

    var r = restAt(ms);
    var ahead = nextNoteAhead(ms);
    if (r && (ms - r.onMs) >= C.REST_GRACE && !(ahead && (ahead.onMs - ms) <= C.AHEAD)) {
      restViolation(r);
      return;
    }
    if (ahead && (ahead.onMs - ms) <= C.AHEAD) {
      status('조금 빨라요 — 다음 박에 누르세요', 'warn');
      face('조금 빨라요', '다음 박에 다시');
    }
  }

  /* 음표 안에서 지금 어디까지 왔는가 (0~1) — 늦게 눌렀어도 음표 자리로 본다 */
  function covered(n, ms) {
    return clamp((ms - n.onMs) / Math.max(1, n.dur * S.beatMs), 0, 1);
  }

  /* 브라우저가 제스처로 포인터를 가져간 경우 — 손을 뗀 것이 아니므로
     '짧았어요'로 채점하지 않고, 음표가 끝날 때까지 유지한 것으로 본다.
     음표 끝(checkTimers)에서 조용히 눌림을 푼다. */
  function cancelHold() {
    if (!S.pressed) return;
    if (!S.heldNote) {
      S.pressed = false;
      S.cancelPending = false;
      stopTone(true);
      return;
    }
    S.cancelPending = true;
    status('손가락은 그대로 — 끝까지 누르세요', 'hold');
  }

  function release() {
    if (!S.pressed) return;
    S.pressed = false;
    S.cancelPending = false;
    var ms = nowMs();
    stopTone();
    var n = S.heldNote; S.heldNote = null;
    S.lastUpMs = ms;
    if (n && n.onset && !n.hold) {
      var need = Math.max(1, n.dur * S.beatMs);
      var fromDown = (ms - n.downMs) / need;   /* 누른 뒤 지난 시간 */
      var into = (ms - n.onMs) / need;         /* 음표 안에서 도달한 자리 */
      var got = Math.max(fromDown, into);      /* 둘 중 넉넉한 쪽 — 늦게 눌러도 억울하지 않게 */
      if (n.dur <= C.TAP_MAX + 1e-6) n.hold = 'ok';
      /* 링이 꽉 찬 것으로 보는 0.2% 틈(HOLD_EPS)은 완주로 인정 —
         "OK! 떼셔도 돼요"가 뜬 순간에 떼었는데 '짧았어요'가 되지 않게 */
      else if (got >= holdOkAt(n) - C.HOLD_EPS) n.hold = 'ok';
      else if (got >= holdShortAt(n)) n.hold = 'short';
      else n.hold = 'miss';
      resolveNote(n);
      /* 완주한 음은 링이 꽉 찬 금빛 그대로 잠깐 남아 "다 채웠다"를 보여 준다 */
      if (n.hold === 'ok' && n.full) S.ringKeep = ms + 260;
    }
    updateRing(ms);
  }

  function checkTimers(ms) {
    var i, n;
    for (i = 0; i < S.notes.length; i++) {
      n = S.notes[i];
      if (!n.onset && ms > n.onMs + C.GOOD) {
        n.onset = 'miss'; n.hold = 'miss';
        resolveNote(n, true);
      }
    }
    for (i = 0; i < S.notes.length; i++) {
      n = S.notes[i];
      if (n.onset && n.onset !== 'miss' && !n.hold && ms >= n.endMs) {
        n.hold = 'ok';
        resolveNote(n);
      }
    }
    var r = restAt(ms);
    if (r && S.pressed && !S.restHit[r.i] && (ms - r.onMs) > C.REST_GRACE) {
      restViolation(r);
    }
    /* 제스처로 포인터를 잃은 뒤 음표가 끝나면 조용히 눌림을 푼다 */
    if (S.cancelPending) {
      var hn = S.heldNote;
      if (!S.pressed || !hn || ms >= hn.endMs + 40) {
        S.cancelPending = false;
        S.pressed = false;
        S.heldNote = null;
        POINTER = null;
        stopTone(true);
      }
    }
  }

  /* ───────────── 화면 갱신 ───────────── */
  function updateFoot() {
    setText($('combo'), S.combo > 1 ? '🔥 ' + S.combo + ' 콤보' : '');
    setText($('comboNum'), S.combo > 1 ? '🔥' + S.combo : '');
  }

  function updateStatus(ms) {
    if (S.phase === 'count') {
      status('4 · 3 · 2 · 1 — 손을 떼고 준비하세요', 'count');
      face('준비', '곧 시작해요');
      return;
    }
    var c = currentCell(ms);
    /* 예비박 끝자락에 먼저 누른 첫 음은 아직 currentCell이 없어도 그 음으로 안내한다 */
    if (!c && S.pressed && S.heldNote) c = S.heldNote;
    if (!c) {
      status('준비…', '');
      face('준비', '곧 나옵니다');
      return;
    }
    if (c.rest) {
      if (S.pressed) {
        status('쉼표예요! 손 떼세요', 'bad');
        face('손 떼세요', '쉼표');
      } else {
        status('쉼표 — 손 떼고 쉬세요', 'rest');
        face('쉬는 중', '쉼표');
      }
      return;
    }
    /* 음표 */
    if (S.pressed && S.heldNote === c) {
      var f = covered(c, ms);
      var left = c.endMs - ms;
      var next = S.cells[c.i + 1];
      var fullAt = holdFull(c);
      if (f >= fullAt - C.HOLD_EPS) {
        /* 링이 한 바퀴 다 찼다 — 이제 떼어도 100% 완주 */
        status('OK! 떼셔도 돼요', 'ok');
        face('OK!', left <= 220
          ? (next && next.rest ? '지금 떼고 쉬세요' : (next ? '지금 떼고 다시' : '지금 떼세요'))
          : (next && next.rest ? '떼고 쉬면 돼요' : (next ? '떼고 다시 누르기' : '이제 떼세요')));
      } else if (f >= holdOkAt(c)) {
        status('거의 다 왔어요!', 'hold');
        face('유지!', '조금만 더');
      } else {
        status('유지!', 'hold');
        face('유지!', '계속 누르세요');
      }
      return;
    }
    if (S.pressed) {
      status('새 음은 끊었다가 다시 누르세요', 'warn');
      face('끊고!', '다시 누르세요');
      return;
    }
    /* 방금 친 음 — 다음 음이 가까워질 때만 다시 누르라고 안내 */
    if (c.q === 'perfect' || c.q === 'good') {
      var nn = nextNoteAhead(ms);
      if (nn && (nn.onMs - ms) <= 380 && (ms - S.lastUpMs) >= 150) {
        status('누르세요!', 'go');
        face('누르세요!', nn.dur > C.TAP_MAX ? '길게' : '짧게');
      } else {
        status('좋아요 — 떼고 다음 박 준비', 'hold');
        face('잘했어요', nn ? '다음 박 준비' : '끝까지 왔어요');
      }
      return;
    }
    var dt = c.onMs - ms;
    if (dt <= 600) {
      status('누르세요!', 'go');
      face('누르세요!', c.dur > C.TAP_MAX ? '길게' : '짧게');
    } else {
      status('준비…', '');
      face('준비', '곧 나옵니다');
    }
  }

  var RING_C = 2 * Math.PI * 88;

  /* 링이 꽉 차는 순간 — 금빛으로 반짝이며 "OK" 소리 */
  function holdDone() {
    okTick();
  }
  function updateRing(ms) {
    var p = 0, cls = '', full = false;
    if (S.pressed) {
      var n = S.heldNote;
      if (n && n.onset) {
        var f = covered(n, ms);
        var fullAt = holdFull(n);
        p = clamp(f / fullAt, 0, 1);        /* 짧은 음 35% · 긴 음 55%에서 한 바퀴 꽉 */
        if (f >= holdOkAt(n)) cls = ' ok';
        if (f >= fullAt - C.HOLD_EPS) {
          cls += ' full'; full = true;
          if (!n.full) { n.full = true; holdDone(); }
        }
      } else {
        p = 1; cls = ' bad';
      }
    } else if (ms < S.ringKeep) {
      p = 1; cls = ' ok full';                     /* 방금 완주한 음의 금빛 링 */
    }
    var ring = $('ringFg');
    ring.style.strokeDashoffset = String(RING_C * (1 - p));
    var want = 'ringfg' + cls;
    if (ring.getAttribute('class') !== want) ring.setAttribute('class', want);
    var btn = $('bigBtn');
    btn.classList.toggle('held', !!(S.pressed && S.heldNote));
    btn.classList.toggle('bad', !!(S.pressed && !S.heldNote));
    btn.classList.toggle('full', full);
  }

  /* ───────────── 흐름 ───────────── */
  function resetStats() {
    S.combo = 0; S.maxCombo = 0; S.points = 0;
    S.perfect = 0; S.good = 0; S.miss = 0;
    S.restHit = {};
    S.curHi = -1;
    updateFoot();
  }

  function startSong() {
    var song = SONGS[S.songIx];
    if (!song) return;
    $('result').hidden = true;
    buildSong();
    resetStats();
    S.ignoreUntilUp = false;
    S.pressed = false;
    S.heldNote = null;
    S.cancelPending = false;
    S.ringKeep = -1;
    S.countShown = -1;
    S.winStart = 0;
    S.phase = 'count';
    CH.pulse = ''; CH.base = 'idle'; CH.until = 0;
    setFace('idle');
    layoutScore(true);
    highlight(-1);
    updateFoot();

    var beatSec = 60 / S.bpm;
    unlockAudio();
    if (S.test) {
      S.vt = 0;
      S.startAbs = 4 * beatSec;
      S.timeOffset = 0;
      S.clickTotal = 0; S.clickNext = 0;
    } else {
      S.startAbs = performance.now() / 1000 + 0.35 + 4 * beatSec;
      S.timeOffset = 0;
      S.clickTotal = 4 + song.measures.length * 4;
      S.clickNext = 0;
      scheduleClicks();          /* 오디오가 이미 살아 있으면 여기서 예비박부터 예약 */
    }
    $('countIn').hidden = false;
    $('bigBtn').classList.remove('tapstart');
    void $('bigBtn').offsetWidth;
    $('bigBtn').classList.add('tapstart');
    tick();
    loopStart();
  }

  function loopStart() {
    cancelAnimationFrame(S.raf);
    if (S.test) return;
    S.raf = requestAnimationFrame(loop);
  }
  function loop() {
    if (S.test) return;
    if (S.phase === 'idle' || S.phase === 'done') return;
    tick();
    S.raf = requestAnimationFrame(loop);
  }

  function tick() {
    if (S.phase !== 'count' && S.phase !== 'play') return;
    scheduleClicks();            /* 오디오가 방금 풀렸다면 여기서 남은 박을 울린다 */
    var ms = nowMs();
    if (S.phase === 'count') {
      if (ms < 0) {
        var n = clamp(Math.ceil(-ms / S.beatMs), 1, 4);
        if (n !== S.countShown) {
          S.countShown = n;
          var el = $('countN');
          el.textContent = n;
          el.style.animation = 'none';
          void el.offsetWidth;
          el.style.animation = '';
          var ch = $('char');
          ch.classList.remove('nod');
          void ch.offsetWidth;
          ch.classList.add('nod');
          setTimeout(function () { ch.classList.remove('nod'); }, 320);
        }
        updateStatus(ms);
        updateRing(ms);
        updateBeats(ms);
        updateChar(ms);
        return;
      }
      beginPlay();
    }
    checkTimers(ms);
    updateStatus(ms);
    updateRing(ms);
    updateChar(ms);
    updateBeats(ms);

    var cur = currentCell(ms);
    var mi = cur ? cur.m : 0;
    var want = clamp(mi, 0, S.systems.length - S.nShow);
    if (want !== S.winStart) { S.winStart = want; layoutScore(); }
    highlight(cur ? cur.i : -1);

    if (ms > S.totalMs + C.TAIL) finish();
  }

  function finish() {
    if (S.phase === 'done') return;
    S.phase = 'done';
    cancelAnimationFrame(S.raf);
    stopTone(true);
    S.pressed = false;
    S.heldNote = null;
    S.ignoreUntilUp = false;
    S.cancelPending = false;
    updateRing(nowMs());
    $('countIn').hidden = true;

    S.notes.forEach(function (n) {
      if (!n.q) {
        if (!n.onset) { n.onset = 'miss'; n.hold = 'miss'; }
        else if (!n.hold) { n.hold = 'ok'; }
        S.quiet = true;
        resolveNote(n);
        S.quiet = false;
      }
    });

    var notes = S.notes.length;
    var onsetOk = 0, needHold = 0, holdOk = 0;
    var wsum = 0;
    S.notes.forEach(function (n) {
      if (n.onset !== 'miss') onsetOk++;
      if (n.dur > C.TAP_MAX + 1e-6) { needHold++; if (n.hold === 'ok') holdOk++; }
      wsum += (n.q === 'perfect') ? 1 : (n.q === 'good' ? 0.6 : 0);
    });
    var restN = S.rests.length;
    var violated = 0;
    S.rests.forEach(function (r) { if (S.restHit[r.i]) violated++; });
    var restOk = restN - violated;
    var acc = notes ? Math.round(100 * wsum / notes) : 0;
    acc = Math.max(0, Math.min(100, acc - 6 * violated));

    var msg = acc >= 90 ? '훌륭해요! 숨이 딱 맞았어요.'
      : acc >= 70 ? '좋아요! 조금만 더 길게 이어 보세요.'
        : acc >= 40 ? '잘하고 있어요 — 한 번 더 해 봐요.'
          : '천천히, 한 음씩 다시 해 봐요.';

    var onsetRate = notes ? onsetOk / notes : 0;
    var holdRate = needHold ? holdOk / needHold : 1;
    var restRate = restN ? restOk / restN : 1;
    var stars = (acc >= 90 && restRate >= .8) ? 3 : (acc >= 65 ? 2 : 1);
    var sh = '';
    for (var si = 0; si < 3; si++) sh += '<span class="' + (si < stars ? 'st' : '') + '">' + (si < stars ? '★' : '☆') + '</span>';

    setText($('resAcc'), String(acc));
    setText($('resMsg'), msg);
    setText($('resOnset'), onsetOk + '/' + notes);
    setText($('resHold'), holdOk + '/' + needHold);
    setText($('resRest'), restOk + '/' + restN);
    $('resStars').innerHTML = sh;
    $('resStars').setAttribute('aria-label', '별 ' + stars + '개');
    setText($('resWord'), coachLine(acc, onsetRate, holdRate, restRate, violated));
    setText($('resLine'), 'PERFECT ' + S.perfect + ' · GOOD ' + S.good + ' · MISS ' + S.miss + ' · 최고 콤보 ' + S.maxCombo);
    var rc = $('resChar');
    if (rc) {
      var src = $('char');
      rc.innerHTML = src ? src.innerHTML : '';
      rc.setAttribute('data-face', 'cheer');
    }
    $('result').hidden = false;
    status(msg, acc >= 70 ? 'hold' : '');
    face('끝!', '다시 하려면 누르세요');
    setFace('cheer');
    CH.base = 'cheer'; CH.pulse = 'cheer'; CH.until = Date.now() + 60000;
    if (acc >= 35) confetti(acc >= 85 ? 56 : (acc >= 60 ? 44 : 30));
    bubble(acc >= 90 ? '완벽해요! 🎉' : acc >= 65 ? '잘했어요! 👏' : '한 번 더 해 봐요 💪', 2600);
  }

  /* 오늘의 연주 한마디 — 실제 기록으로 */
  function coachLine(acc, onsetRate, holdRate, restRate, violated) {
    if (onsetRate >= 0.85 && holdRate >= 0.85 && restRate >= 0.85) return '🎷 완벽한 색소폰 호흡이에요! 오늘은 이 곡을 다 이뤘어요.';
    if (holdRate < 0.65 && onsetRate >= 0.7) return '👏 박자 시작은 칼같아요! 긴 음을 조금만 더 붙잡아 볼까요?';
    if (restRate < 0.7) return '🤫 쉼표에서 손 떼는 것만 더 익히면 최고예요. 쉼표도 박자예요!';
    if (onsetRate < 0.6) return '🎯 누르는 순간이 조금 흔들렸어요. 메트로놈 “하나”에 딱 맞춰 보세요.';
    if (acc >= 70) return '💪 길게-짧게가 살아나고 있어요. 한 번 더 해 볼까요?';
    return '🌱 한 음씩 천천히 — 쉼표에서 손 떼는 것부터 익혀 봐요.';
  }

  function goIdle() {
    S.phase = 'idle';
    cancelAnimationFrame(S.raf);
    stopTone(true);
    S.pressed = false; S.heldNote = null; S.ignoreUntilUp = false; S.cancelPending = false;
    S.ringKeep = -1;
    S.clickTotal = 0; S.clickNext = 0;
    $('result').hidden = true;
    $('countIn').hidden = true;
    resetStats();
    buildSong();
    layoutScore(true);
    highlight(-1);
    updateRing(0);
    var song = SONGS[S.songIx];
    status(song ? song.hint : '', '');
    face('시작', '눌렀다 떼면 4박 뒤 시작');
    CH.pulse = ''; CH.base = 'idle'; CH.until = 0;
    setFace('idle');
    var b = $('bubble');
    if (b) { b.classList.remove('show'); b.hidden = true; }
    clearTimeout(CH.bt1); clearTimeout(CH.bt2);
    updateBeats(-1e9);
  }

  /* ───────────── 고르기 · 설정 ───────────── */
  function paint() {
    var row = $('songRow');
    var html = '';
    SONGS.forEach(function (s, i) {
      html += '<button class="songchip' + (i === S.songIx ? ' on' : '') + '" type="button" data-song="' + i +
        '" aria-pressed="' + (i === S.songIx ? 'true' : 'false') + '"><b>' + s.badge + '</b><span>' + s.name + '</span></button>';
    });
    row.innerHTML = html;
    var song = SONGS[S.songIx];
    if (song) {
      $('scoreCap').innerHTML = '<b>' + song.badge + ' · ' + song.name + '</b><span>' + song.sub + '</span>';
    }
    document.querySelectorAll('.segbtn').forEach(function (b) {
      var on = +b.getAttribute('data-bpm') === S.bpm;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var sb = $('soundBtn');
    sb.textContent = S.sound ? '🔊 소리' : '🔇 꺼짐';
    sb.setAttribute('aria-pressed', S.sound ? 'true' : 'false');
  }

  function selectSong(i) {
    if (i === S.songIx) { if (S.phase !== 'idle') goIdle(); return; }
    S.songIx = i;
    paint();
    goIdle();
  }
  function setBpm(v) {
    if (v === S.bpm) return;
    S.bpm = v;
    paint();
    goIdle();
  }
  function setSound(on) {
    S.sound = on;
    if (!on) stopTone(true);
    paint();
  }

  /* ───────────── 이벤트 ───────────── */
  $('songRow').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.songchip') : null;
    if (!b) return;
    unlockAudio();
    selectSong(+b.getAttribute('data-song'));
  });
  document.querySelectorAll('.segbtn').forEach(function (b) {
    b.addEventListener('click', function () { unlockAudio(); setBpm(+b.getAttribute('data-bpm')); });
  });
  $('soundBtn').addEventListener('click', function () {
    unlockAudio();
    setSound(!S.sound);
    if (S.sound) { ensureAudio(); clickAt(AC && AC.currentTime ? AC.currentTime : 0, true); }
  });

  var bigBtn = $('bigBtn');
  /* 지금 누르고 있는 손가락(pointerId) 하나만 따른다.
     둘째 손가락·손바닥이 버튼에 닿았다 떨어져도 그 '떨어짐'이 손 뗌으로 잡혀
     '짧았어요'가 되는 일이 없게 한다. */
  var POINTER = null;
  bigBtn.addEventListener('pointerdown', function (e) {
    if (POINTER !== null && e.pointerId !== POINTER) return;   /* 이미 다른 손가락이 누르고 있다 */
    POINTER = e.pointerId;
    e.preventDefault();
    try { bigBtn.setPointerCapture(e.pointerId); } catch (err) {}
    unlockAudio();
    if (S.phase === 'idle' || S.phase === 'done') {
      startSong();
      S.ignoreUntilUp = true; S.ignoreUntil = Date.now() + 700;
      return;
    }
    press();
  });
  /* 손을 뗄 때·클릭에서도 오디오 잠금을 다시 한 번 확실히 푼다 (삼성 인터넷·안드로이드 크롬) */
  ['click', 'touchend', 'pointerup', 'touchstart'].forEach(function (ev) {
    bigBtn.addEventListener(ev, function () { unlockAudio(); }, { passive: true });
  });
  /* 첫 터치가 어디에 닿든 오디오는 미리 깨워 둔다 */
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, unlockAudio, { passive: true });
  });
  function up() {
    /* 이미 제스처로 포인터를 잃었으면(pointercancel) 뒤따르는 up도 브라우저 사정 —
       손을 뗌으로 채점하지 않고, 음표 끝(checkTimers)에서 조용히 정리한다 */
    if (S.cancelPending) return;
    if (S.ignoreUntilUp) { S.ignoreUntilUp = false; S.pressed = false; return; }
    release();
  }
  /* 그 손가락의 끝(뗌·취소)인지 확인 — 다른 손가락이면 무시하고 false */
  function pointerDone(id) {
    if (POINTER !== null && id !== undefined && id !== POINTER) return false;
    POINTER = null;
    return true;
  }
  window.addEventListener('pointerup', function (e) {
    if (!pointerDone(e.pointerId)) return;
    up();
  });
  /* 브라우저가 스크롤·확대·길게 누르기 같은 제스처로 포인터를 가져간 경우(pointercancel).
     손가락은 아직 버튼 위에 있으므로 '손을 뗌'으로 채점하지 않는다 —
     음표 끝까지는 유지한 것으로 보고, 그때 조용히 눌림을 폰다. */
  window.addEventListener('pointercancel', function (e) {
    if (!pointerDone(e.pointerId)) return;
    if (S.ignoreUntilUp) { S.ignoreUntilUp = false; S.pressed = false; return; }
    cancelHold();
  });
  bigBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' && e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat) return;
    unlockAudio();
    if (S.phase === 'idle' || S.phase === 'done') { startSong(); S.ignoreUntilUp = true; S.ignoreUntil = Date.now() + 700; return; }
    press();
  });
  document.addEventListener('keyup', function (e) {
    if (e.code !== 'Space' && e.key !== ' ') return;
    e.preventDefault();
    up();
  });

  $('resAgain').addEventListener('click', function () { unlockAudio(); startSong(); });
  $('resClose').addEventListener('click', function () { goIdle(); });

  var rz = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rz);
    rz = setTimeout(function () { layoutScore(false); }, 90);
  });
  window.addEventListener('orientationchange', function () {
    setTimeout(function () { layoutScore(false); }, 220);
  });

  /* ───────────── 시작 ───────────── */
  $('ringFg').style.strokeDasharray = RING_C.toFixed(2);
  $('ringFg').style.strokeDashoffset = String(RING_C);

  buildSong();
  paint();
  goIdle();
  layoutScore(true);

  /* ───────────── 검사용 훅 ───────────── */
  window.__btn = {
    songs: function () {
      return SONGS.map(function (s, i) {
        return { i: i, id: s.id, badge: s.badge, name: s.name, sub: s.sub, type: s.type || 'rhythm', beats: s.measures.length * 4 };
      });
    },
    test: function (on) { S.test = !!on; if (on) cancelAnimationFrame(S.raf); },
    select: selectSong,
    bpm: setBpm,
    sound: setSound,
    start: startSong,
    advance: function (ms) {
      if (!S.test) throw new Error('test mode only');
      S.vt += ms / 1000;
      tick();
    },
    press: press,
    release: release,
    finish: finish,
    idle: goIdle,
    now: nowMs,
    audio: function () {
      return { state: AC ? AC.state : 'none', clickTotal: S.clickTotal, clickNext: S.clickNext, sound: S.sound };
    },
    state: function () {
      return {
        phase: S.phase, songIx: S.songIx, bpm: S.bpm,
        combo: S.combo, maxCombo: S.maxCombo, points: S.points,
        perfect: S.perfect, good: S.good, miss: S.miss, pressed: S.pressed,
        status: $('status').textContent, face: $('face').textContent,
        notes: S.notes.map(function (n) {
          return { i: n.i, on: Math.round(n.onMs), end: Math.round(n.endMs), dur: n.dur, onset: n.onset, hold: n.hold, q: n.q };
        }),
        rests: S.rests.map(function (r) {
          return { i: r.i, on: Math.round(r.onMs), end: Math.round(r.endMs), hit: !!S.restHit[r.i] };
        }),
        systems: S.systems.length, winStart: S.winStart, nShow: S.nShow,
        svgs: document.querySelectorAll('#scoreInner svg').length,
        faceKind: $('char').getAttribute('data-face'),
        bubble: $('bubble').hidden ? '' : $('bubble').textContent,
        fx: document.querySelectorAll('#fxLayer .pfx').length,
        confetti: document.querySelectorAll('#confetti i').length,
        resStars: $('resStars').textContent,
        resWord: $('resWord').textContent,
        result: $('result').hidden ? null : {
          acc: $('resAcc').textContent, onset: $('resOnset').textContent,
          hold: $('resHold').textContent, rest: $('resRest').textContent,
          msg: $('resMsg').textContent
        }
      };
    }
  };
})();
