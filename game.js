/* ══════════════════════════════════════════════════════════════
   박자에 원수갚기 · 스테이지 리듬 게임
   - 1~21과 실제 악보 데이터(RB_DATA)를 그대로 쓴다
   - 라운드 1: 들리는 리듬과 같은 악보 고르기 (리듬 퀴즈)
   - 라운드 2: 4박 예비 카운트 뒤 메트로놈에 맞춰 북 두드리기
   - 별(1~3)·최고 점수·클리어를 localStorage 에 남긴다
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var DATA = window.RB_DATA || { parts: [], lessons: [] };
  var LESSONS = DATA.lessons || [];
  var PARTS = DATA.parts || [];
  var BYNO = {};
  LESSONS.forEach(function (L) { BYNO[L.no] = L; });
  var COLORS = { 1: '#1f5fd8', 2: '#0e8a8d', 3: '#8a4bbd', 4: '#c2410c', 5: '#0f7a4a', 6: '#b0317f' };

  var PERFECT_MS = 110;
  var GOOD_MS = 210;

  /* ─────────── 도우미 ─────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function starsText(n) {
    var out = '';
    for (var i = 0; i < 3; i++) out += i < n ? '★' : '☆';
    return out;
  }
  function starsHTML(n) {
    var out = '';
    for (var i = 0; i < 3; i++) out += '<span class="' + (i < n ? 'st' : '') + '">' + (i < n ? '★' : '☆') + '</span>';
    return out;
  }

  /* ─────────── 저장 ─────────── */
  var SKEY = 'beatGame21.v1';
  var store = { stars: {}, best: {}, cleared: {}, bpm: 60, sound: true };
  function loadStore() {
    try {
      var raw = localStorage.getItem(SKEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      if (o.stars && typeof o.stars === 'object') store.stars = o.stars;
      if (o.best && typeof o.best === 'object') store.best = o.best;
      if (o.cleared && typeof o.cleared === 'object') store.cleared = o.cleared;
      if (o.bpm === 60 || o.bpm === 72 || o.bpm === 84) store.bpm = o.bpm;
      if (typeof o.sound === 'boolean') store.sound = o.sound;
    } catch (e) { /* 무시 */ }
  }
  function saveStore() {
    try { localStorage.setItem(SKEY, JSON.stringify(store)); } catch (e) { /* 무시 */ }
  }
  loadStore();

  /* ─────────── 소리 ─────────── */
  var AC = null, MASTER = null, ACTIVE = [];
  var G = { mode: 'map', sound: store.sound, bpm: store.bpm, lesson: null };

  function ensureAudio() {
    if (AC) {
      if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} }
      return AC;
    }
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try {
      AC = new C();
      MASTER = AC.createGain();
      MASTER.gain.value = 0.85;
      MASTER.connect(AC.destination);
    } catch (e) { AC = null; }
    return AC;
  }
  function unlockAudio() {
    var a = ensureAudio();
    if (a && a.state === 'suspended') { try { a.resume(); } catch (e) {} }
  }
  function audioLive() { return !!AC && AC.state === 'running'; }

  function toneAt(when, freq, dur, type, vol, glideTo) {
    if (!G.sound) return;
    var a = ensureAudio();
    if (!a) return;
    var t = Math.max(when, a.currentTime + 0.002);
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, glideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol || 0.25), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(MASTER);
    o.start(t); o.stop(t + dur + 0.03);
    ACTIVE.push(o);
    o.onended = function () { var k = ACTIVE.indexOf(o); if (k >= 0) ACTIVE.splice(k, 1); };
  }
  function noiseAt(when, dur, vol) {
    if (!G.sound) return;
    var a = ensureAudio();
    if (!a) return;
    var t = Math.max(when, a.currentTime + 0.002);
    var n = Math.max(1, Math.floor(a.sampleRate * dur));
    var buf = a.createBuffer(1, n, a.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = a.createBufferSource(); src.buffer = buf;
    var g = a.createGain(); g.gain.value = vol || 0.2;
    var f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    src.connect(f); f.connect(g); g.connect(MASTER);
    src.start(t);
    ACTIVE.push(src);
    src.onended = function () { var k = ACTIVE.indexOf(src); if (k >= 0) ACTIVE.splice(k, 1); };
  }
  function stopAllAudio() {
    ACTIVE.slice().forEach(function (s) { try { s.stop(0); } catch (e) {} });
    ACTIVE = [];
  }

  var SEMI = [0, 1, 3, 5, 7, 8, 10];
  function stepFreq(step) {
    var oct = Math.floor(step / 7), idx = step - oct * 7;
    var midi = 64 + SEMI[idx] + 12 * oct;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  function clickAt(when, accent) {
    toneAt(when, accent ? 1568 : 1046, 0.055, 'square', accent ? 0.13 : 0.085);
  }
  function noteAt(when, step) {
    var f = step == null ? 660 : stepFreq(step);
    toneAt(when, f, 0.32, 'triangle', 0.2);
    toneAt(when, f * 2, 0.13, 'sine', 0.06);
  }
  function drumAt(when) {
    toneAt(when, 190, 0.12, 'sine', 0.28, 95);
    noiseAt(when, 0.09, 0.16);
  }
  function chime(good) {
    var a = ensureAudio(); if (!a) return;
    if (good) { toneAt(a.currentTime, 880, 0.14, 'sine', 0.16); toneAt(a.currentTime + 0.1, 1320, 0.2, 'sine', 0.14); }
    else { toneAt(a.currentTime, 320, 0.18, 'triangle', 0.16); toneAt(a.currentTime + 0.12, 240, 0.24, 'triangle', 0.14); }
  }

  /* ─────────── 악보 데이터 ─────────── */
  var CELL_CACHE = {};
  function cellsOf(item) {
    var key = item.no + '|' + item.title + '|' + item.measures.length;
    if (CELL_CACHE[key]) return CELL_CACHE[key];
    var cells = [], idx = 0;
    item.measures.forEach(function (m, mi) {
      m.forEach(function (c) { cells.push({ t: mi * 4 + c.t, d: c.d, s: c.s, m: mi, i: idx++ }); });
    });
    CELL_CACHE[key] = cells;
    return cells;
  }
  function trimItem(item, n) {
    var measures = item.measures.slice(0, n);
    var cells = [], idx = 0;
    measures.forEach(function (m, mi) {
      m.forEach(function (c) { cells.push({ t: mi * 4 + c.t, d: c.d, s: c.s, m: mi, i: idx++ }); });
    });
    return { measures: measures, type: 'rhythm', _cells: cells, kind: item.kind, title: item.title };
  }
  function isDense(item) {
    return item.measures.some(function (m) { return m.length > 6; });
  }
  function buildSystems(item, wide, perArg) {
    var meas = item.measures;
    var per = perArg || (wide ? 1 : (isDense(item) ? 1 : 2));
    var cells = cellsOf(item);
    var out = [];
    for (var k = 0; k < meas.length; k += per) {
      var sc = [];
      for (var q = k; q < Math.min(k + per, meas.length); q++) {
        cells.forEach(function (c) { if (c.m === q) sc.push(c); });
      }
      out.push({
        cells: sc, first: k === 0, measures: Math.min(per, meas.length - k),
        measureNo: k + 1, index0: sc.length ? sc[0].i : 0, per: per
      });
    }
    return out;
  }
  function sysSvg(sys, item, opts) {
    var b0 = sys.measureNo - 1;
    var type = opts.type || (item.type === 'staff' ? 'staff' : 'rhythm');
    var mapped = sys.cells.map(function (c) {
      return { t: c.t - c.m * 4, dur: c.d, rest: c.s == null, step: c.s, m: c.m - b0 };
    });
    return RBScore.system(mapped, {
      type: type,
      wide: !!opts.wide,
      vbW: opts.vbW,
      first: sys.first,
      measures: sys.measures,
      measureNo: opts.noNum ? 0 : sys.measureNo,
      index0: sys.index0,
      melody: type === 'staff',
      last: sys.measureNo + sys.measures - 1 >= item.measures.length
    });
  }

  /* 구음 (책의 읽는 법) */
  function lyricOf(dur, rest) {
    if (rest) return dur >= 1 ? '쉼' : (dur >= 0.7 ? '쉼-읏' : '읏');
    var d = Math.round(dur * 6) / 6;
    if (d >= 3.9) return '따-아-아-아-안';
    if (d >= 2.9) return '따-아-아-안';
    if (d >= 1.9) return '따-아-안';
    if (d >= 1.4) return '따-아-아';
    if (d >= 0.9) return '따 안';
    if (d >= 0.7) return '따-아 디';
    if (d >= 0.4) return '따';
    if (d >= 0.3) return '따';
    return '디';
  }
  function sayOf(item, n) {
    var cells = cellsOf(item).filter(function (c) { return c.m < n; });
    var groups = [];
    for (var m = 0; m < n; m++) {
      var line = cells.filter(function (c) { return c.m === m; })
        .map(function (c) { return lyricOf(c.d, c.s == null); });
      if (line.length) groups.push(line.join(' – '));
    }
    return groups.join('　/　');
  }

  /* ─────────── 화면 전환 ─────────── */
  var SCREENS = ['scrMap', 'scrStart', 'scrQuiz', 'scrTap', 'scrResult'];
  function show(id) {
    SCREENS.forEach(function (s) { $(s).hidden = (s !== id); });
    window.scrollTo(0, 0);
  }

  /* ─────────── ① 스테이지 맵 ─────────── */
  function renderMap() {
    var body = $('mapBody');
    var html = '';
    PARTS.forEach(function (p) {
      var done = p.lessons.filter(function (n) { return store.cleared[n]; }).length;
      html += '<section class="partblock" style="--pn:' + COLORS[p.no] + '">' +
        '<div class="parthead"><span class="partno">' + esc(p.label) + '</span>' +
        '<span class="parttitle">' + esc(p.title) + '</span>' +
        '<span class="partbar">' + done + '/' + p.lessons.length + ' 클리어</span></div><div class="lvlist">';
      p.lessons.forEach(function (n) {
        var L = BYNO[n];
        if (!L) return;
        var s = store.stars[n] || 0;
        var best = store.best[n] || 0;
        html += '<button class="lv" type="button" data-lv="' + n + '" data-cleared="' + (store.cleared[n] ? 1 : 0) +
          '" style="--pn:' + COLORS[p.no] + '">' +
          '<span class="lvno">' + n + '</span>' +
          '<span class="lvmain"><span class="lvtitle">' + esc(L.title) + '</span>' +
          '<span class="lvsub">' + esc(L.sub || ('제' + L.part + '부')) + '</span></span>' +
          '<span class="lvright"><span class="lvstars">' + starsHTML(s) + '</span>' +
          '<span class="lvbest' + (best ? ' new' : '') + '">' + (best ? '최고 ' + best + '점' : '도전 전') + '</span></span></button>';
      });
      html += '</div></section>';
    });
    body.innerHTML = html;
    updateTotals();
    paintSettings();
  }
  function updateTotals() {
    var sum = 0;
    Object.keys(store.stars).forEach(function (k) { sum += store.stars[k] || 0; });
    $('totalStars').innerHTML = '<span>★</span> ' + sum + '<small>/' + (LESSONS.length * 3) + '</small>';
  }
  function paintSettings() {
    document.querySelectorAll('.segbtn').forEach(function (b) {
      b.classList.toggle('on', +b.getAttribute('data-bpm') === G.bpm);
      b.setAttribute('aria-pressed', +b.getAttribute('data-bpm') === G.bpm ? 'true' : 'false');
    });
    var sb = $('soundBtn');
    sb.textContent = G.sound ? '🔊 소리' : '🔇 꺼짐';
    sb.setAttribute('aria-pressed', G.sound ? 'true' : 'false');
  }

  /* ─────────── ② 과 시작 ─────────── */
  function openStart(no) {
    var L = BYNO[no];
    if (!L) return;
    G.lesson = no;
    G.mode = 'start';
    $('stHead').textContent = no + '과';
    $('stPart').textContent = '제' + L.part + '부';
    $('stChip').textContent = '제' + L.part + '부 · ' + (PARTS.filter(function (p) { return p.no === L.part; })[0] || {}).title;
    $('stChip').style.setProperty('--pn', COLORS[L.part]);
    $('stTitle').textContent = L.title;
    $('stSub').textContent = L.sub || '';
    $('stStars').textContent = starsText(store.stars[no] || 0);
    var best = store.best[no] || 0;
    $('stBest').innerHTML = best
      ? '내 최고 기록 <b>' + best + '점</b> · 별 <b>' + starsText(store.stars[no] || 0) + '</b>'
      : '아직 도전하지 않았어요 — 첫 별을 모아 보세요!';
    var go = $('stGo');
    go.textContent = (store.best[no] ? '다시 도전 ▶' : '게임 시작 ▶');
    show('scrStart');
  }

  /* ─────────── ③ 리듬 퀴즈 ─────────── */
  function sigOf(item, n) {
    var out = [];
    for (var m = 0; m < Math.min(n, item.measures.length); m++) {
      out.push(item.measures[m].map(function (c) {
        return (c.s == null ? 'r' : 'n') + (Math.round(c.d * 12) / 12).toFixed(2);
      }).join('.'));
    }
    return out.join('|');
  }
  function allItems() {
    var out = [];
    LESSONS.forEach(function (L) {
      L.stages.forEach(function (st) {
        st.items.forEach(function (it) { out.push({ L: L, item: it }); });
      });
    });
    return out;
  }
  var ALL = allItems();

  function buildQuiz(no) {
    var L = BYNO[no];
    var own = [];
    L.stages.forEach(function (st) { st.items.forEach(function (it) { own.push(it); }); });
    /* 두 마디로 보여 줄지 — 음이 촘촘한 과(한 마디에 일곱 음 이상)는 한 마디만 크게 */
    var nMeas = own.some(function (it) {
      return it.measures.slice(0, 2).some(function (m) { return m.length > 6; });
    }) ? 1 : 2;
    var sigs = {};
    own.forEach(function (it) { sigs[sigOf(it, nMeas)] = 1; });
    if (Object.keys(sigs).length < 3) nMeas = 1;

    var poolOwn = own.filter(function (it) { return it.measures.some(function (m) { return m.some(function (c) { return c.s != null; }); }); });
    if (!poolOwn.length) poolOwn = own.slice();
    var poolPart = ALL.filter(function (o) { return o.L.part === L.part; }).map(function (o) { return o.item; });
    var poolAll = ALL.map(function (o) { return o.item; });

    function pickDistractors(target, used) {
      var tSig = sigOf(target, nMeas);
      var out = [];
      function scan(pool) {
        for (var i = 0; i < pool.length && out.length < 2; i++) {
          var it = pool[(i * 7 + no * 3 + out.length * 5) % pool.length];
          var sg = sigOf(it, nMeas);
          if (sg === tSig) continue;
          if (out.some(function (x) { return sigOf(x, nMeas) === sg; })) continue;
          if (used.indexOf(it) >= 0) continue;
          out.push(it);
        }
      }
      scan(poolOwn);
      if (out.length < 2) scan(poolPart);
      if (out.length < 2) scan(poolAll);
      return out;
    }

    var targets = [];
    var stride = Math.max(1, Math.floor(poolOwn.length / 3));
    for (var k = 0; k < 3; k++) {
      var t = poolOwn[Math.min(poolOwn.length - 1, k * stride)];
      if (targets.indexOf(t) < 0) targets.push(t);
    }
    while (targets.length < 3 && poolOwn.length) {
      var extra = poolOwn[targets.length % poolOwn.length];
      if (targets.indexOf(extra) < 0) targets.push(extra); else break;
    }

    var qs = [];
    targets.forEach(function (tgt, qi) {
      var used = targets.slice(0, qi);
      var ds = pickDistractors(tgt, used);
      if (!ds.length) return;
      var opts = [tgt].concat(ds.slice(0, 2));
      // 섞기 (문제마다 다르게)
      var seed = (qi * 3 + no * 5) % 3;
      var rot = opts.slice(seed).concat(opts.slice(0, seed));
      if (rot.length < 3) return;
      qs.push({ item: tgt, opts: rot, nMeas: nMeas, answer: rot.indexOf(tgt) });
    });
    return qs;
  }

  var QZ = { qs: [], i: 0, answered: false, correctFirst: 0, score: 0, chosen: -1, playing: false, timer: 0 };

  function startQuiz(no) {
    QZ.qs = buildQuiz(no);
    QZ.i = 0;
    QZ.correctFirst = 0;
    QZ.score = 0;
    G.mode = 'quiz';
    $('qzHead').textContent = no + '과 퀴즈';
    show('scrQuiz');
    renderQuestion();
  }

  function qzSayVisible() { return !$('qzSayBox').hidden; }

  /* 보기 카드 — 음표가 서로 부딪히지 않는 가장 좁은 viewBox(가장 큰 악보)를 찾는다 */
  function optionSvg(ti) {
    var vbW = 185;
    while (vbW <= 620) {
      var o = sysSvg({ cells: ti._cells, first: true, measures: ti.measures.length, measureNo: 1, index0: 0 },
        ti, { type: 'rhythm', wide: false, vbW: vbW, noNum: true });
      if (!o.tight) {
        /* 마지막 음표와 겹세로줄 사이에 숨 쉴 틈을 조금 더 준다 */
        vbW = Math.round(vbW * 1.09);
        return sysSvg({ cells: ti._cells, first: true, measures: ti.measures.length, measureNo: 1, index0: 0 },
          ti, { type: 'rhythm', wide: false, vbW: vbW, noNum: true }).svg;
      }
      vbW = Math.round(vbW * 1.05);
    }
    return sysSvg({ cells: ti._cells, first: true, measures: ti.measures.length, measureNo: 1, index0: 0 },
      ti, { type: 'rhythm', wide: false, vbW: vbW, noNum: true }).svg;
  }

  function renderQuestion() {
    stopAllAudio();
    QZ.answered = false;
    QZ.chosen = -1;
    var q = QZ.qs[QZ.i];
    if (!q) { endQuiz(); return; }
    $('qzProg').textContent = (QZ.i + 1) + ' / ' + QZ.qs.length;
    $('qzScore').textContent = QZ.score + '점';
    $('qzNext').hidden = true;
    $('qzHint').textContent = '보기를 누르면 바로 채점해요';
    $('qzSay').setAttribute('aria-pressed', 'false');
    $('qzSayBox').hidden = true;
    var old = document.querySelector('.qzfb');
    if (old) old.parentNode.removeChild(old);
    var box = $('qzOpts');
    var html = '';
    q.opts.forEach(function (it, i) {
      var ti = trimItem(it, q.nMeas);
      html += '<button class="opt" type="button" data-opt="' + i + '" aria-label="' + (i + 1) + '번 악보">' +
        '<span class="optno">' + (i + 1) + '</span>' +
        '<span class="optscore">' + optionSvg(ti) + '</span></button>';
    });
    box.innerHTML = html;
    playQuestion();
  }

  function playQuestion() {
    var q = QZ.qs[QZ.i];
    if (!q) return;
    stopAllAudio();
    QZ.playing = true;
    var pb = $('qzPlay');
    pb.textContent = '◼ 듣는 중…';
    var beatSec = 60 / G.bpm;
    var cells = cellsOf(q.item).filter(function (c) { return c.m < q.nMeas; });
    var a = ensureAudio();
    var t0 = (a ? a.currentTime : 0) + 0.3;
    var beats = q.nMeas * 4;
    for (var b = 0; b < beats; b++) {
      if (a && audioLive()) clickAt(t0 + b * beatSec, b % 4 === 0);
    }
    cells.forEach(function (c) {
      if (c.s == null) return;
      if (a && audioLive()) noteAt(t0 + c.t * beatSec, c.s);
    });
    var dur = beats * beatSec + 0.35;
    clearTimeout(QZ.timer);
    QZ.timer = setTimeout(function () {
      QZ.playing = false;
      pb.textContent = '▶ 다시 듣기';
    }, dur * 1000);
  }

  function answer(i) {
    if (QZ.answered) return;
    var q = QZ.qs[QZ.i];
    if (!q) return;
    QZ.answered = true;
    QZ.chosen = i;
    var right = (i === q.answer);
    if (right) { QZ.correctFirst++; QZ.score += 100; chime(true); }
    else { chime(false); }
    $('qzScore').textContent = QZ.score + '점';
    document.querySelectorAll('#qzOpts .opt').forEach(function (b) {
      var k = +b.getAttribute('data-opt');
      if (k === q.answer) b.classList.add('right');
      else if (k === i) b.classList.add('wrong');
      else b.classList.add('dim');
      b.disabled = true;
      if (k === q.answer) b.insertAdjacentHTML('beforeend', '<span class="optmark">⭕</span>');
      else if (k === i) b.insertAdjacentHTML('beforeend', '<span class="optmark">✕</span>');
    });
    var fb = document.createElement('p');
    fb.className = 'qzfb ' + (right ? 'ok' : 'no');
    var say = sayOf(q.item, q.nMeas);
    fb.innerHTML = right
      ? '⭕ 정답! <b>' + esc(q.item.title) + '</b> — ' + esc(say || q.item.guide || '')
      : '❌ 아쉬워요. 정답은 <b>' + (q.answer + 1) + '번</b> — ' + esc(q.item.title) + '<br>' + esc(say);
    $('qzOpts').parentNode.insertBefore(fb, $('qzFoot'));
    $('qzHint').textContent = right ? '잘 들었어요!' : '‘다시 듣기’로 한 번 더 들어 보세요';
    $('qzNext').hidden = false;
    $('qzSayBox').hidden = true;
    $('qzSay').setAttribute('aria-pressed', 'false');
    stopAllAudio();
    clearTimeout(QZ.timer);
    QZ.playing = false;
    $('qzPlay').textContent = '▶ 다시 듣기';
  }

  function nextQuestion() {
    QZ.i++;
    if (QZ.i >= QZ.qs.length) endQuiz();
    else renderQuestion();
  }
  function endQuiz() {
    G.mode = 'tap';
    startTapRound(G.lesson);
  }

  /* ─────────── ④ 리듬 두드리기 ─────────── */
  var T = {
    active: false, songs: [], songIx: 0, item: null, systems: [], winStart: 0, nShow: 2,
    onsets: [], cells: [], judged: {}, score: 0, combo: 0, maxCombo: 0,
    perfect: 0, good: 0, miss: 0, startAbs: 0, beatSec: 0.5, endSec: 0,
    running: false, countShown: -1, curOn: -1, curSys: -1, lastJudge: '',
    raf: 0, timeOffset: 0
  };

  function isLand() { return window.innerWidth > window.innerHeight; }

  function chooseTapItems(no) {
    var L = BYNO[no];
    var items = [];
    L.stages.forEach(function (st, si) {
      st.items.forEach(function (it) { items.push({ it: it, st: si }); });
    });
    /* 그 과의 리듬 연습곡을 먼저 고름 — 멜로디(오선) 곡만 있는 과는 그대로 */
    var rhythm = items.filter(function (x) { return x.it.type !== 'staff'; });
    var pool = rhythm.length ? rhythm : items;
    var out = [];
    var sorted = pool.slice().sort(function (x, y) {
      if (y.st !== x.st) return y.st - x.st;                       /* 뒷 단계(더 어려운 곡) 먼저 */
      if (y.it.measures.length !== x.it.measures.length) return y.it.measures.length - x.it.measures.length;
      var nx = x.it.measures.reduce(function (s, m) { return s + m.length; }, 0);
      var ny = y.it.measures.reduce(function (s, m) { return s + m.length; }, 0);
      return ny - nx;
    });
    for (var i = 0; i < sorted.length && out.length < 2; i++) out.push(sorted[i].it);
    /* 여덟 마디짜리 긴 곡 둘은 너무 길어서 — 두 곡 합쳐 12마디가 넘으면 한 곡만 */
    if (out.length === 2 && out[0].measures.length + out[1].measures.length > 12) out = [out[0]];
    return out.slice(0, 2);
  }

  function startTapRound(no) {
    G.mode = 'tap';
    T.songs = chooseTapItems(no);
    T.songIx = 0;
    T.score = 0; T.combo = 0; T.maxCombo = 0;
    T.perfect = 0; T.good = 0; T.miss = 0;
    T.running = false;
    T.timeOffset = 0;
    $('tpHead').textContent = no + '과 두드리기';
    $('tpScore').textContent = '0';
    show('scrTap');
    loadSong(0);
  }

  function loadSong(ix) {
    T.songIx = ix;
    T.item = T.songs[ix];
    if (!T.item) { finishStage(); return; }
    T.cells = cellsOf(T.item);
    T.judged = {};
    T.curOn = -1;
    T.curSys = -1;
    T.winStart = 0;
    T.countShown = -1;
    T.onsets = T.cells.filter(function (c) { return c.s != null; }).map(function (c) {
      return { i: c.i, beat: c.t, judged: null, ms: 0 };
    });
    T.beatSec = 60 / G.bpm;
    T.onsets.forEach(function (o) { o.ms = o.beat * T.beatSec * 1000; });
    T.endSec = T.item.measures.length * 4 * T.beatSec + 0.9;
    $('tpSong').textContent = (ix + 1) + ' / ' + T.songs.length + '곡';
    $('tpJudge').textContent = '준비…';
    $('tpJudge').className = 'judgetag';
    $('tpCombo').textContent = '';
    layoutTapScore(true);
    applyMarks();
    T.running = false;
    // 곧바로 4박 예비 카운트
    setTimeout(function () {
      if (G.mode === 'tap' && T.songIx === ix) beginSong();
    }, 550);
  }

  function layoutTapScore(resetPage) {
    var box = $('tpScoreBox'), inner = $('tpScoreInner');
    if (!T.item) return;
    var wide = isLand();
    var availW = Math.max(80, (inner.clientWidth || box.clientWidth) - 6);
    var availH = Math.max(60, (inner.clientHeight || box.clientHeight) - 6);
    var gap = 6;
    var base = wide ? 520 : (T.item.type === 'staff' ? 330 : 342);
    /* 악보를 최대한 크게 — 한 단 한 마디씩 보여 주고, 지금 연주하는 줄 아래에
       다음 줄이 늘 미리 보이게 두 단을 세운다. (한 마디짜리 곡은 한 단) */
    var list = buildSystems(T.item, wide, 1);
    T.systems = list;
    var nShow = Math.min(2, list.length);
    T.nShow = nShow;
    var w = resetPage ? 0 : clamp(T.winStart, 0, Math.max(0, list.length - nShow));
    T.winStart = w;
    var shown = list.slice(w, w + nShow);

    function draw(vbW) {
      return shown.map(function (s) { return sysSvg(s, T.item, { wide: wide, vbW: vbW }); });
    }
    /* ① 음표가 서로 부딪히지 않는 가장 좁은 폭(가장 큰 악보)을 찾는다 */
    var vbW = base, out = draw(base);
    for (var t = 0; t < 14; t++) {
      if (!out.some(function (o) { return o.tight; })) break;
      vbW = Math.round(vbW * 1.06);
      out = draw(vbW);
    }
    /* ② 그 폭에서 두 단이 칸 높이를 꽉 채우도록 폭을 맞춘다 */
    var hMax = 0;
    out.forEach(function (o) { hMax = Math.max(hMax, o.height || 0); });
    var slotH = Math.max(24, Math.floor((availH - gap * (nShow - 1)) / nShow));
    if (hMax > 0) {
      var want = Math.round(hMax * availW / slotH);
      if (want < vbW) {
        var trial = draw(want), guard = 0;
        while (trial.some(function (o) { return o.tight; }) && guard++ < 12) {
          want = Math.round(want * 1.05);
          trial = draw(want);
        }
        vbW = want; out = trial;
      } else if (want > vbW) {
        vbW = Math.min(want, Math.round(base * 2.4));   /* 너무 작아지지 않게 */
        out = draw(vbW);
      }
    }
    T.vbW = vbW;
    inner.innerHTML = '<div class="page">' + out.map(function (o) { return o.svg; }).join('') + '</div>';
    T.curOn = -1;
    applyMarks();
  }

  function sysIndexOfBeat(beat) {
    var meas = Math.floor(beat / 4);
    for (var i = 0; i < T.systems.length; i++) {
      var s = T.systems[i];
      if (meas >= s.measureNo - 1 && meas < s.measureNo - 1 + s.measures) return i;
    }
    return T.systems.length - 1;
  }

  function beginSong() {
    var a = ensureAudio();
    var lead = 0.25;
    var countBeats = 4;
    /* 시계는 곡을 시작할 때 한 번 정한다 — 시작 뒤에 오디오가 깨어나면
       시계가 갑자기 바뀌어 카운트가 되감기는 일이 없게 */
    T.clockAudio = !!(a && a.state === 'running');
    var absNow = T.clockAudio ? a.currentTime : performance.now() / 1000;
    T.startAbs = absNow + lead + countBeats * T.beatSec;
    T.timeOffset = 0;
    if (a && T.clockAudio) {
      for (var b = 0; b < countBeats; b++) clickAt(absNow + lead + b * T.beatSec, b === 0);
      // 본 연주: 메트로놈 + 음(구음 대신 악기 소리)
      var beats = T.item.measures.length * 4;
      for (var k = 0; k < beats; k++) clickAt(T.startAbs + k * T.beatSec, k % 4 === 0);
      T.cells.forEach(function (c) {
        if (c.s == null) return;
        noteAt(T.startAbs + c.t * T.beatSec, c.s);
      });
    }
    T.running = true;
    $('tpCount').hidden = false;
    updateCount(-0.001);
    cancelAnimationFrame(T.raf);
    T.raf = requestAnimationFrame(loop);
  }

  function nowSec() { return (clockAbs() - T.startAbs) + T.timeOffset; }
  function clockAbs() {
    if (T.clockAudio && AC && AC.state === 'running') return AC.currentTime;
    return performance.now() / 1000;
  }

  function updateCount(t) {
    var n = Math.ceil(-t / T.beatSec);
    n = clamp(n, 1, 4);
    if (n !== T.countShown) {
      T.countShown = n;
      var el = $('tpCountN');
      el.textContent = n;
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    }
  }

  function loop() {
    if (!T.running) return;
    var t = nowSec();
    if (t < 0) {
      updateCount(t);
    } else {
      if (!$('tpCount').hidden) { $('tpCount').hidden = true; T.countShown = -1; }
      var beatNow = t / T.beatSec;
      var dots = $('tpBeats').children;
      var curBeat = Math.floor(beatNow) % 4;
      for (var d = 0; d < dots.length; d++) {
        dots[d].classList.toggle('on', d === curBeat && beatNow >= 0);
      }
      paintPlayhead(beatNow);
      checkMiss(t * 1000);
      var sys = sysIndexOfBeat(beatNow);
      if (sys >= 0 && sys !== T.curSys) {
        T.curSys = sys;
        var want = clamp(sys, 0, Math.max(0, T.systems.length - T.nShow));
        if (want !== T.winStart) { T.winStart = want; layoutTapScore(); }
      }
      if (t > T.endSec) { endSong(); return; }
    }
    T.raf = requestAnimationFrame(loop);
  }

  function paintPlayhead(beatNow) {
    var cur = null;
    for (var i = 0; i < T.cells.length; i++) {
      if (T.cells[i].t <= beatNow + 1e-6) cur = T.cells[i]; else break;
    }
    var idx = cur ? cur.i : -1;
    if (idx === T.curOn) return;
    var inner = $('tpScoreInner');
    var prev = inner.querySelector('g.beat.on');
    if (prev) prev.classList.remove('on');
    if (idx >= 0) {
      var el = inner.querySelector('g.beat[data-i="' + idx + '"]');
      if (el) el.classList.add('on');
    }
    T.curOn = idx;
  }

  function checkMiss(ms) {
    for (var i = 0; i < T.onsets.length; i++) {
      var o = T.onsets[i];
      if (o.judged) continue;
      if (ms > o.ms + GOOD_MS) {
        o.judged = 'miss';
        T.judged[o.i] = 'miss';
        T.miss++;
        T.combo = 0;
        updateHud();
        markNote(o.i, 'miss');
      }
    }
  }

  function markNote(cellI, kind) {
    var el = $('tpScoreInner').querySelector('g.beat[data-i="' + cellI + '"]');
    if (!el) return;
    el.classList.remove('hit-perfect', 'hit-good', 'beat-miss');
    if (kind === 'perfect') el.classList.add('hit-perfect');
    else if (kind === 'good') el.classList.add('hit-good');
    else el.classList.add('beat-miss');
  }
  function applyMarks() {
    Object.keys(T.judged).forEach(function (k) { markNote(+k, T.judged[k]); });
  }

  function updateHud() {
    $('tpScore').textContent = String(T.score);
    $('tpCombo').textContent = T.combo > 1 ? '🔥 ' + T.combo + ' 콤보' : '';
  }

  function flashJudge(kind, text) {
    var pop = $('tpPop');
    pop.className = 'popjudge ' + kind;
    pop.textContent = text;
    void pop.offsetWidth;
    pop.classList.add('show');
    $('tpJudge').textContent = text;
    $('tpJudge').className = 'judgetag ' + kind;
  }

  function judgeTap(ms) {
    if (!T.running) return;
    var best = -1, bestAbs = 1e9, bestDelta = 0;
    for (var i = 0; i < T.onsets.length; i++) {
      var o = T.onsets[i];
      if (o.judged) continue;
      var dt = ms - o.ms;
      if (Math.abs(dt) < bestAbs) { bestAbs = Math.abs(dt); best = i; bestDelta = dt; }
    }
    if (best >= 0 && bestAbs <= GOOD_MS) {
      var kind = bestAbs <= PERFECT_MS ? 'perfect' : 'good';
      var o2 = T.onsets[best];
      o2.judged = kind;
      T.judged[o2.i] = kind;
      T.combo++;
      T.maxCombo = Math.max(T.maxCombo, T.combo);
      if (kind === 'perfect') { T.perfect++; T.score += 100 + Math.min(50, T.combo * 2); }
      else { T.good++; T.score += 60 + Math.min(30, T.combo * 2); }
      markNote(o2.i, kind);
      flashJudge(kind, kind === 'perfect' ? 'PERFECT!' : 'GOOD!');
      updateHud();
      if (G.sound) drumAt(AC && AC.state === 'running' ? AC.currentTime : 0);
    } else if (best >= 0 && bestAbs <= 420) {
      flashJudge(T.lastJudge === 'early' ? 'good' : 'good', bestDelta < 0 ? '조금 빨라요' : '조금 늦어요');
      T.lastJudge = bestDelta < 0 ? 'early' : 'late';
      if (G.sound) noiseAt(AC && AC.state === 'running' ? AC.currentTime : 0, 0.05, 0.08);
    }
  }

  function onPad() {
    if (!T.running) return;
    var pad = $('tpPad');
    pad.classList.add('hit');
    setTimeout(function () { pad.classList.remove('hit'); }, 80);
    judgeTap(nowSec() * 1000);
  }

  function endSong() {
    T.running = false;
    cancelAnimationFrame(T.raf);
    stopAllAudio();
    $('tpCount').hidden = true;
    // 남은 음표는 MISS 로 정리
    T.onsets.forEach(function (o) {
      if (!o.judged) {
        o.judged = 'miss'; T.judged[o.i] = 'miss'; T.miss++; markNote(o.i, 'miss');
      }
    });
    updateHud();
    if (T.songIx + 1 < T.songs.length) {
      flashJudge('good', '1곡 완료!');
      setTimeout(function () {
        if (G.mode !== 'tap') return;
        $('tpScoreInner').innerHTML = '';
        loadSong(T.songIx + 1);
      }, 900);
    } else {
      setTimeout(function () { if (G.mode === 'tap') finishStage(); }, 500);
    }
  }

  /* ─────────── ⑤ 결과 ─────────── */
  function finishStage() {
    T.running = false;
    cancelAnimationFrame(T.raf);
    stopAllAudio();
    G.mode = 'result';
    var totalNotes = T.perfect + T.good + T.miss;
    var tapAcc = totalNotes ? (T.perfect + T.good * 0.6) / totalNotes : 0;
    var qRate = QZ.qs.length ? QZ.correctFirst / QZ.qs.length : 0;
    var rate = tapAcc * 0.7 + qRate * 0.3;
    var stars = rate >= 0.85 ? 3 : (rate >= 0.6 ? 2 : 1);
    var total = QZ.score + T.score;
    var no = G.lesson;
    var prevStars = store.stars[no] || 0;
    var prevBest = store.best[no] || 0;
    store.stars[no] = Math.max(prevStars, stars);
    store.best[no] = Math.max(prevBest, total);
    store.cleared[no] = true;
    saveStore();

    $('rsHead').textContent = no + '과 ' + (stars === 3 ? '완벽 클리어!' : '클리어!');
    $('rsStars').innerHTML = starsHTML(stars);
    $('rsStars').setAttribute('aria-label', '별 ' + stars + '개');
    var L = BYNO[no];
    $('rsTitle').textContent = no + '과 · ' + (L ? L.title : '');
    $('rsScore').textContent = String(total);
    $('rsAcc').textContent = Math.round(tapAcc * 100) + '%';
    $('rsPerfect').textContent = String(T.perfect);
    $('rsGood').textContent = String(T.good);
    $('rsMiss').textContent = String(T.miss);
    $('rsCombo').textContent = String(T.maxCombo);
    $('rsQuiz').textContent = '퀴즈 ' + QZ.qs.length + '문제 중 ' + QZ.correctFirst + '개 정답';
    var bestEl = $('rsBest');
    if (total >= prevBest && prevBest > 0) bestEl.textContent = '🎉 내 최고 점수 갱신! (' + prevBest + '점 → ' + total + '점)';
    else if (prevBest > 0) bestEl.textContent = '내 최고 점수 ' + prevBest + '점';
    else bestEl.textContent = '첫 도전 완료! 최고 ' + total + '점으로 저장했어요';
    bestEl.className = 'resbest' + (prevBest > 0 && total < prevBest ? ' none' : '');
    var nextNo = no + 1 <= LESSONS.length ? no + 1 : 0;
    $('rsNext').hidden = !nextNo;
    $('rsNext').textContent = nextNo ? (nextNo + '과 가기 ▶') : '';
    show('scrResult');
    renderMap();
  }

  /* ─────────── 이벤트 ─────────── */
  $('mapBody').addEventListener('click', function (e) {
    var b = e.target.closest('.lv');
    if (!b) return;
    unlockAudio();
    openStart(+b.getAttribute('data-lv'));
  });
  document.querySelectorAll('.segbtn').forEach(function (b) {
    b.addEventListener('click', function () {
      G.bpm = +b.getAttribute('data-bpm');
      store.bpm = G.bpm;
      saveStore();
      paintSettings();
    });
  });
  $('soundBtn').addEventListener('click', function () {
    G.sound = !G.sound;
    store.sound = G.sound;
    saveStore();
    paintSettings();
    if (G.sound) { unlockAudio(); chime(true); }
  });
  var resetArm = 0;
  $('resetBtn').addEventListener('click', function () {
    if (Date.now() - resetArm > 3500) {
      resetArm = Date.now();
      $('resetBtn').textContent = '정말 지울까요? (한 번 더 누르세요)';
      setTimeout(function () { $('resetBtn').textContent = '기록 지우기'; }, 3500);
      return;
    }
    store.stars = {}; store.best = {}; store.cleared = {};
    saveStore();
    resetArm = 0;
    $('resetBtn').textContent = '기록 지우기';
    renderMap();
  });

  $('stBack').addEventListener('click', function () { G.mode = 'map'; show('scrMap'); renderMap(); });
  $('stGo').addEventListener('click', function () {
    unlockAudio();
    startQuiz(G.lesson);
  });

  $('qzBack').addEventListener('click', function () {
    stopAllAudio(); clearTimeout(QZ.timer); G.mode = 'map'; show('scrMap'); renderMap();
  });
  $('qzPlay').addEventListener('click', function () { unlockAudio(); playQuestion(); });
  $('qzSay').addEventListener('click', function () {
    var q = QZ.qs[QZ.i];
    if (!q) return;
    var box = $('qzSayBox');
    if (!box.hidden) { box.hidden = true; $('qzSay').setAttribute('aria-pressed', 'false'); return; }
    box.textContent = '구음: ' + sayOf(q.item, q.nMeas);
    box.hidden = false;
    $('qzSay').setAttribute('aria-pressed', 'true');
  });
  $('qzOpts').addEventListener('click', function (e) {
    var b = e.target.closest('.opt');
    if (!b) return;
    unlockAudio();
    answer(+b.getAttribute('data-opt'));
  });
  $('qzNext').addEventListener('click', nextQuestion);

  $('tpBack').addEventListener('click', function () {
    T.running = false;
    cancelAnimationFrame(T.raf);
    stopAllAudio();
    G.mode = 'map'; show('scrMap'); renderMap();
  });
  $('tpPad').addEventListener('pointerdown', function (e) {
    e.preventDefault();
    unlockAudio();
    if (!T.running && G.mode === 'tap' && T.item) { beginSong(); return; }
    onPad();
  });
  document.addEventListener('keydown', function (e) {
    if (G.mode !== 'tap') return;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      unlockAudio();
      if (!T.running && T.item) beginSong(); else onPad();
    }
  });

  $('rsRetry').addEventListener('click', function () { QZ.score = 0; startQuiz(G.lesson); });
  $('rsNext').addEventListener('click', function () {
    var next = G.lesson + 1;
    if (next > LESSONS.length) next = 1;
    openStart(next);
  });
  $('rsMap').addEventListener('click', function () { G.mode = 'map'; show('scrMap'); renderMap(); });

  var resizeT = 0;
  window.addEventListener('resize', function () {
    if (G.mode !== 'tap' || !T.item) return;
    clearTimeout(resizeT);
    resizeT = setTimeout(function () { layoutTapScore(); }, 120);
  });
  window.addEventListener('orientationchange', function () {
    if (G.mode !== 'tap' || !T.item) return;
    setTimeout(function () { layoutTapScore(); }, 250);
  });

  /* ─────────── 시작 ─────────── */
  renderMap();
  show('scrMap');
  paintSettings();

  /* 검사·안내용 (읽기 전용 + 테스트 훅) */
  window.__game = {
    store: store,
    mode: function () { return G.mode; },
    lesson: function () { return G.lesson; },
    openStart: openStart,
    startQuiz: startQuiz,
    quiz: function () {
      var q = QZ.qs[QZ.i];
      return {
        i: QZ.i, n: QZ.qs.length, answered: QZ.answered, score: QZ.score,
        correctFirst: QZ.correctFirst, answer: q ? q.answer : -1,
        opts: q ? q.opts.length : 0, answering: q ? q.item.title : ''
      };
    },
    answer: answer,
    next: nextQuestion,
    startTap: startTapRound,
    tap: function () {
      return {
        songIx: T.songIx, songs: T.songs.length, running: T.running,
        score: T.score, combo: T.combo, maxCombo: T.maxCombo,
        perfect: T.perfect, good: T.good, miss: T.miss,
        onsets: T.onsets.map(function (o) { return { ms: Math.round(o.ms), judged: o.judged }; }),
        t: Math.round(nowSec() * 1000), endMs: Math.round(T.endSec * 1000),
        systems: T.systems.length, winStart: T.winStart, nShow: T.nShow,
        svgs: document.querySelectorAll('#tpScoreInner svg').length,
        beats: T.item ? T.item.measures.length * 4 : 0
      };
    },
    tapAt: function (ms) { judgeTap(ms); },
    pad: onPad,
    skip: function (sec) { T.timeOffset += sec; },
    finish: finishStage
  };
})();
