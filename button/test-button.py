#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""『박자에 원수갚기』 버튼 연주 연습(시범판) — 자동 검사

A. 곡 자료   : 시범곡 4개 · 박 수·종류
B. 레이아웃  : 360×740(글자 1.45배) · 320×568 · 390×844 · 760×360(1.45배)
               — 화면 밖 넘침·겹침·글자 잘림 0건, 버튼 지름 150~190px
C. 판정      : 시작(±180/280ms) · 길이 유지 · 짧게 뗌 · 쉼표 지킴 ·
               쉼표 오누름 · 연속 음표에서 안 끊음 · 놓친 음(MISS)
H. 길이 기준 : 4분음표(1박)는 30%만 눌러도 완주 · 링은 35%에서 꽉 참 ·
               2분음표 등 긴 음은 55%에서 완주 · 30~55%만 '짧았어요'
               · 연속 4분음표에서 시작이 깎이지 않음 · 늦게 눌러도 억울하지 않음
J. 휴대폰 입력: 4분음표 300·400ms 누르면 '짧았어요' 없음 · 2분음표 60% 완주 ·
               둘째 손가락이 떨어져도 손 뗌이 아님 · pointercancel(브라우저 제스처)에
               '짧았어요' 없이 완주 · 버튼 CSS(touch-action:none·user-select:none)
I. 시작 여유 : ±180ms PERFECT · ±280ms GOOD · ±300ms 은 놓침 · 8분음표가 붙어 있어도
               누른 음이 엉뚱한 음으로 가지 않음(음 순서대로 하나씩)
D. 진행      : 예비박 4·3·2·1 → 연주 → 결과(정확도·시작/길이/쉼표) → 다시 하기
E. 두 단 악보: 4마디 곡에서 재생에 따라 한 단씩 넘어감
F. 실제 입력 : 포인터 down→hold→up · 스페이스바 · 소리 ON/OFF
M. 모바일 오디오: AudioContext가 suspended로 시작해 resume()이 늦게 풀리는 환경에서도
               예비박·본박 메트로놈이 실제로 울리는가 · 첫 음 −120ms/0ms 입력이 무시되지 않는가

실행: python3 test-button.py
      BASE=https://jesusbonkor.github.io/Beat-game/button/ python3 test-button.py
"""
import os, sys, json, time, math
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'file:///workspace/work/beat-game-web/button/index.html')
CHROME = os.environ.get('CHROME', '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libroot/usr/lib/x86_64-linux-gnu:/workspace/.libroot/lib/x86_64-linux-gnu')

fails, notes = [], []
def check(tag, ok, msg=''):
    line = ('OK  ' if ok else '!!  ') + '[%s] %s' % (tag, msg)
    notes.append(line)
    print(line, flush=True)
    if not ok:
        fails.append('%s: %s' % (tag, msg))

def zoom_once(pg, z):
    if z == 1:
        return
    pg.evaluate("""(z)=>{document.querySelectorAll('body *:not(svg):not(svg *)').forEach(el=>{
        if(el.dataset.z) return;
        const fs=parseFloat(getComputedStyle(el).fontSize);
        if(fs){el.style.fontSize=(fs*z).toFixed(1)+'px'; el.dataset.z='1';}
      }); window.dispatchEvent(new Event('resize'));}""", z)
    pg.wait_for_timeout(120)

MEASURE = r"""
() => {
  const r = el => { const b = el.getBoundingClientRect(); return {x:b.x,y:b.y,w:b.width,h:b.height,r:b.right,b:b.bottom}; };
  const q = s => document.querySelector(s);
  const out = {vw: innerWidth, vh: innerHeight,
               sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight};
  out.boxes = {};
  ['.topbar','.scorebox','.padzone','#status','#bigBtn','.footline','#scoreInner','.songrow','.setrow'].forEach(s=>{
    const el=q(s); if(el) out.boxes[s]=r(el);
  });
  out.svg = [...document.querySelectorAll('#scoreInner svg')].map(s=>r(s));
  out.btn = r(q('#bigBtn'));
  out.clip = [];
  document.querySelectorAll('.wrap *').forEach(el=>{
    if (!el.offsetParent) return;
    if (el.children.length || !el.textContent.trim()) return;
    const cs = getComputedStyle(el);
    if (cs.overflow !== 'visible') return;
    if (el.scrollWidth > el.clientWidth + 5 || el.scrollHeight > el.clientHeight + 5)
      out.clip.push({t: el.textContent.trim().slice(0,16), sw: el.scrollWidth, cw: el.clientWidth});
  });
  out.over = [];
  document.querySelectorAll('.wrap button, .wrap p, .wrap svg').forEach(el=>{
    const b = r(el);
    if (b.w < 1 && b.h < 1) return;
    if (b.x < -0.6 || b.y < -0.6 || b.r > innerWidth + 0.6 || b.b > innerHeight + 0.6)
      out.over.push({tag: el.tagName + '.' + (el.className.baseVal !== undefined ? el.className.baseVal : el.className),
                     x: Math.round(b.x), y: Math.round(b.y), r: Math.round(b.r), b: Math.round(b.b)});
  });
  return out;
}
"""

# ───────────────────────── 곡 연주 스크립트 (가상 시계) ─────────────────────────
# 페이지 안에서 실행: perfect / early / short / noRelease / restHold / skip 시나리오
PLAY = r"""
(mode) => {
  const B = window.__btn;
  B.test(true);
  B.select(0);
  const log = [];
  const st = () => B.state();
  B.start();
  log.push({at:'count', phase: st().phase, status: st().status, face: st().face});
  B.advance(1000); log.push({at:'count1', n: document.getElementById('countN').textContent, status: st().status});
  B.advance(1000);
  B.advance(1000);
  B.advance(1000);   // 곡 시작
  log.push({at:'go', phase: st().phase, status: st().status, countHidden: document.getElementById('countIn').hidden});
  let notes = st().notes;
  let t = 0;
  for (let k = 0; k < notes.length; k++) {
    const n = notes[k];
    if (mode === 'perfect') {
      if (n.on > t) { B.advance(n.on - t); t = n.on; }
      log.push({at:'approach' + k, status: st().status});
      B.press();
      B.advance(20); t += 20;
      log.push({at:'press' + k, status: st().status, onset: st().notes[k].onset, cls: document.querySelector('g.beat[data-i=\"' + n.i + '\"]').getAttribute('class')});
      const hold = Math.max(40, Math.round((n.end - (n.on + 30)) * 0.5));
      B.advance(hold); t += hold;
      log.push({at:'hold' + k, status: st().status, cls: document.querySelector('g.beat[data-i=\"' + n.i + '\"]').getAttribute('class')});
      const rest = Math.max(0, n.end - (n.on + 30) - hold);
      B.advance(rest); t += rest;
      B.release(); t += 30;
      B.advance(30);
    } else if (mode === 'early') {
      const target = Math.max(t, n.on - 100);       /* 쉼표 뒤 음은 100ms 먼저 눌러 본다 */
      if (target > t) { B.advance(target - t); t = target; }
      B.press();
      const hold2 = n.end - t;
      B.advance(hold2); t = n.end;
      B.release();
      B.advance(10); t += 10;
    } else if (mode === 'short') {
      const d = Math.round(n.dur * 1000);
      if (n.on > t) { B.advance(n.on - t); t = n.on; }
      B.press();
      const hold = Math.max(10, Math.round(d * 0.20));
      B.advance(hold); t += hold; B.release();
      B.advance(20); t += 20;
    } else if (mode === 'noRelease') {
      if (k === 0) { if (n.on > t) { B.advance(n.on - t); t = n.on; } B.press(); }
    } else if (mode === 'skip') {
      // 아무것도 하지 않는다
    }
  }
  // 마지막: 곡 끝까지
  const total = st().notes.length ? st().notes[st().notes.length - 1].end : 0;
  const tail = 8 * 1000 + 900 - t;
  if (tail > 0) B.advance(tail);
  const s = st();
  return {log: log, state: s, pop: document.getElementById('pop').textContent};
}
"""

HOLD_RUN = r"""
(cfg) => {
  const B = window.__btn;
  const pop = () => document.getElementById('pop').textContent;
  B.test(true); B.select(cfg.song || 0); B.start(); B.advance(4000);
  const go = (t) => { const d = t - B.now(); if (d > 0) B.advance(d); };
  const pops = [], statuses = [];
  for (const n of B.state().notes) {
    go(n.on + (cfg.late || 0));
    B.press();
    const target = n.on + (n.end - n.on) * cfg.frac;
    const now = B.now();
    if (target > now) B.advance(target - now);
    statuses.push(B.state().status);
    B.release();
    pops.push(pop());
    B.advance(10);
  }
  B.advance(5000);
  return {pops: pops, statuses: statuses, state: B.state()};
}
"""

RING_GAUGE = r"""
() => {
  const B = window.__btn;
  const ring = document.getElementById('ringFg');
  const btn = document.getElementById('bigBtn');
  const read = () => ({
    st: B.state().status,
    off: parseFloat(getComputedStyle(ring).strokeDashoffset),
    cls: ring.getAttribute('class'),
    full: btn.classList.contains('full')
  });
  B.test(true); B.select(0); B.start(); B.advance(4000);   /* t=0 · 4분음표(1박=1000ms) */
  B.press();
  B.advance(200); const at20 = read();                    /* 20% — 아직 덜 참 */
  B.advance(200); const at40 = read();                    /* 40% — 35%를 넘긴 지점 */
  B.advance(600); const at100 = read();                   /* 곡 끝까지 누름 */
  B.release(); B.advance(20);
  const s = B.state();
  return {at20: at20, at40: at40, at100: at100, C: 2 * Math.PI * 88,
          note0: s.notes[0], pop: document.getElementById('pop').textContent,
          offAfter: parseFloat(getComputedStyle(ring).strokeDashoffset), pressed: s.pressed};
}
"""

# 60%에서 손을 떼는 판정 (frac=0.60 근처)
HOLD_RELEASE = r"""
(cfg) => {
  const B = window.__btn;
  const pop = () => document.getElementById('pop').textContent;
  B.test(true); B.select(0); B.start(); B.advance(4000);
  const n = B.state().notes[0];                    /* 1박 = 1000ms */
  const d = n.on - B.now(); if (d > 0) B.advance(d);
  B.press();
  const target = n.on + Math.round((n.end - n.on) * cfg.frac);
  const d2 = target - B.now(); if (d2 > 0) B.advance(d2);
  const st = B.state().status;
  B.release(); B.advance(30);
  const s = B.state();
  return {status: st, note0: s.notes[0], pop: pop(), perfect: s.perfect, good: s.good, miss: s.miss};
}
"""

# 시작 여유 — 한 음만 골라 늦게/빠르게 눌러 본다
ONSET_ONE = r"""
(cfg) => {
  const B = window.__btn;
  const pop = () => document.getElementById('pop').textContent;
  B.test(true); B.select(cfg.song || 0); B.start();
  B.advance(4000 + Math.min(0, cfg.shift));      /* 음보다 먼저 누르는 경우엔 예비박 안에서 */
  const notes = B.state().notes;
  const n = notes[cfg.k || 0];
  const t = n.on + cfg.shift;
  const d = t - B.now(); if (d > 0) B.advance(d);
  B.press();
  B.advance(40);
  const s = B.state();
  B.release(); B.advance(20);
  return {onset: s.notes[cfg.k || 0].onset, others: s.notes.filter(x => x.onset).map(x => x.i),
          pop: pop(), phase: s.phase, on: n.on};
}
"""

# 시작 여유 — 곡 전체를 shift 만큼 밀어서 눌러도 음이 엉뚱하게 가지 않는가
ONSET_SEQ = r"""
(cfg) => {
  const B = window.__btn;
  B.test(true); B.select(cfg.song); B.start(); B.advance(4000);
  const out = [];
  const notes = B.state().notes;
  for (let k = 0; k < notes.length; k++) {
    const n = notes[k];
    const t = n.on + cfg.shift;
    const d = t - B.now(); if (d > 0) B.advance(d);
    B.press();
    const sNow = B.state();
    const got = sNow.notes.filter(x => x.onset).map(x => x.i);
    const rel = Math.max(t + 40, t + Math.round(n.dur * 1000 * 0.6));
    const d2 = rel - B.now(); if (d2 > 0) B.advance(d2);
    B.release();
    out.push({k: k, ni: n.i, onset: sNow.notes[k].onset, got: got});
    B.advance(10);
  }
  B.advance(7000);
  const s = B.state();
  return {seq: out, state: s};
}
"""

# 한 음만 골라 정해진 ms 만큼 누르고 뗀다 (휴대폰에서 300~400ms 누르는 경우)
HOLD_MS = r"""
(cfg) => {
  const B = window.__btn;
  const pop = () => document.getElementById('pop').textContent;
  B.test(true); B.select(cfg.song || 0); B.start(); B.advance(4000);
  const n = B.state().notes[cfg.k || 0];
  const d = n.on - B.now(); if (d > 0) B.advance(d);
  B.press();
  B.advance(cfg.ms);
  const status = B.state().status;
  B.release(); B.advance(30);
  const s = B.state();
  return {status: status, pop: pop(), note0: s.notes[cfg.k || 0],
          notes: s.notes.map(x => [x.i, x.dur, x.onset, x.hold, x.q]),
          miss: s.miss, good: s.good, perfect: s.perfect, pressed: s.pressed};
}
"""

# 둘째 손가락(다른 pointerId)이 닿았다 떨어져도 손 뗌으로 잡히지 않는가
MULTITOUCH = r"""
() => {
  const B = window.__btn;
  const btn = document.getElementById('bigBtn');
  B.test(true); B.select(0); B.start(); B.advance(4000);
  btn.dispatchEvent(new PointerEvent('pointerdown', {pointerId: 11, bubbles: true, cancelable: true, pointerType: 'touch'}));
  B.advance(200);
  /* 다른 손가락이 버튼 옆에 닿았다 떨어짐 */
  window.dispatchEvent(new PointerEvent('pointerdown', {pointerId: 12, bubbles: true, pointerType: 'touch'}));
  window.dispatchEvent(new PointerEvent('pointerup', {pointerId: 12, bubbles: true, pointerType: 'touch'}));
  const stillPressed = B.state().pressed;
  B.advance(200);                          /* 첫 손가락은 400ms째 */
  const status = B.state().status;
  btn.dispatchEvent(new PointerEvent('pointerup', {pointerId: 11, bubbles: true, cancelable: true, pointerType: 'touch'}));
  B.advance(20);
  const s = B.state();
  return {stillPressed: stillPressed, status: status, note0: s.notes[0],
          pressed: s.pressed, pop: document.getElementById('pop').textContent};
}
"""

# 브라우저가 제스처(스크롤·길게 누르기)로 포인터를 가져간 경우(pointercancel)
CANCEL = r"""
() => {
  const B = window.__btn;
  const btn = document.getElementById('bigBtn');
  B.test(true); B.select(0); B.start(); B.advance(4000);
  btn.dispatchEvent(new PointerEvent('pointerdown', {pointerId: 21, bubbles: true, cancelable: true, pointerType: 'touch'}));
  B.advance(120);
  const popAtPress = document.getElementById('pop').textContent;
  window.dispatchEvent(new PointerEvent('pointercancel', {pointerId: 21, bubbles: true, pointerType: 'touch'}));
  B.advance(10);
  /* 어떤 브라우저는 cancel 뒤에 up을 한 번 더 보낸다 — 이것도 손 뗌이 아니다 */
  window.dispatchEvent(new PointerEvent('pointerup', {pointerId: 21, bubbles: true, pointerType: 'touch'}));
  B.advance(190);
  const midPressed = B.state().pressed;
  B.advance(760);                          /* 1080ms — 음표(1000ms) 끝을 지남 */
  const s = B.state();
  return {popAtPress: popAtPress, midPressed: midPressed, note0: s.notes[0],
          pressed: s.pressed, status: s.status,
          pop: document.getElementById('pop').textContent};
}
"""

REST_HOLD = r"""
() => {
  const B = window.__btn;
  B.test(true); B.select(0); B.start();
  B.advance(4000);
  B.press();                       // t=0 첫 음부터 계속 누른다
  let pop = '';
  const frames = [];
  for (let ms = 50; ms <= 3600; ms += 50) {
    B.advance(50);
    const t = document.getElementById('pop').textContent;
    if (t.indexOf('쉼표') >= 0) pop = t;
    if (ms % 500 === 0) {
      const s = B.state();
      frames.push({ms: ms, status: s.status, rest0: s.rests[0].hit, combo: s.combo});
    }
  }
  const after = B.state();
  B.release();
  B.advance(200);
  return {after: after, pop: pop, released: B.state(), frames: frames};
}
"""

PAGING = r"""
() => {
  const B = window.__btn;
  B.test(true); B.select(3);      // 4마디 곡
  B.start(); B.advance(4000);
  const seq = [B.state().winStart];
  const notes = B.state().notes;
  for (const n of notes) {
    const cur = B.state();
    const now = B.now();
    if (n.on > now) B.advance(n.on - now);
    const cur2 = B.state();
    if (seq[seq.length-1] !== cur2.winStart) seq.push(cur2.winStart);
    B.press();
    const now2 = B.now();
    if (n.end - now2 > 0) B.advance(n.end - now2);
    B.release();
    const cur3 = B.state();
    if (seq[seq.length-1] !== cur3.winStart) seq.push(cur3.winStart);
  }
  B.advance(2000);
  return {seq: seq, final: B.state()};
}
"""

MOBILE_SIM = r"""
(() => {
  const Orig = window.AudioContext || window.webkitAudioContext;
  const SND = { clicks: [], tones: [], others: [], resumes: 0 };
  window.__snd = SND;
  window.__resumeDelay = 120;              /* resume()이 이만큼 늦게 끝난다 (실제 모바일) */
  const proto = Orig.prototype;
  const osc = proto.createOscillator;
  proto.createOscillator = function () {
    const o = osc.call(this);
    const ostart = o.start;
    o.start = function (when) {
      try {
        const rec = { type: o.type, f: o.frequency.value,
                      when: (when === undefined ? this.context.currentTime : when),
                      ct: this.context.currentTime, st: this.context.state };
        const key = (o.type === 'square') ? 'clicks' : (o.type === 'sawtooth' ? 'tones' : 'others');
        SND[key].push(rec);
      } catch (e) {}
      return ostart.apply(this, arguments);
    };
    return o;
  };
  class Patched extends Orig {
    constructor(...a) {
      super(...a);
      this.__st = 'suspended';
      Object.defineProperty(this, 'state', { get: () => this.__st, configurable: true });
    }
    resume() {
      SND.resumes++;
      if (this.__st === 'running') { try { Orig.prototype.resume.call(this); } catch (e) {} return Promise.resolve(); }
      const ctx = this;
      return new Promise(function (res) {
        setTimeout(function () {
          ctx.__st = 'running';
          try { Orig.prototype.resume.call(ctx); } catch (e) {}
          res();
        }, window.__resumeDelay);
      });
    }
  }
  window.AudioContext = Patched;
  window.webkitAudioContext = Patched;
})();
"""

FIRST_NOTE = r"""
(at) => {
  const B = window.__btn;
  const pop = () => document.getElementById('pop').textContent;
  B.test(true); B.select(0);
  const t0 = window.__snd.tones.length;
  B.start();
  B.advance(4000 + at);                 /* at = −120(조금 빠름) / 0(정박) / −600(너무 빠름) */
  const pre = B.state();
  B.press();
  const pressed = B.state();
  const tone = window.__snd.tones.length - t0;
  B.advance(50);
  const held = B.state();
  B.advance(700);                        /* 첫 음(1박) 60% 넘게 유지 */
  const status = B.state().status;
  B.release();
  const after = B.state();
  return {prePhase: pre.phase, phase: pressed.phase, onset: pressed.notes[0].onset,
          pop: pop(), countHidden: document.getElementById('countIn').hidden,
          tone: tone, heldStatus: held.status, holdStatus: status,
          note0: after.notes[0], pressedAfter: after.pressed};
}
"""

def run_layout(pg, w, h, z, tag):
    pg.set_viewport_size({'width': w, 'height': h})
    pg.wait_for_timeout(150)
    zoom_once(pg, z)
    pg.wait_for_timeout(200)
    m = pg.evaluate(MEASURE)
    ok = True
    if m['sw'] > w + 1 or m['sh'] > h + 1:
        check(tag, False, '화면 밖 넘침 scroll %dx%d (화면 %dx%d)' % (m['sw'], m['sh'], w, h)); ok = False
    if m['over']:
        check(tag, False, '화면 밖 요소 %s' % json.dumps(m['over'][:3], ensure_ascii=False)); ok = False
    if m['clip']:
        check(tag, False, '글자 잘림 %s' % json.dumps(m['clip'][:3], ensure_ascii=False)); ok = False
    sb, pz = m['boxes']['.scorebox'], m['boxes']['.padzone']
    def hit(a, c):
        return not (a['r'] <= c['x'] + 0.5 or c['r'] <= a['x'] + 0.5 or a['b'] <= c['y'] + 0.5 or c['b'] <= a['y'] + 0.5)
    if hit(sb, pz):
        check(tag, False, '악보칸과 버튼칸이 겹친다 %s / %s' % (json.dumps(sb), json.dumps(pz))); ok = False
    st0, fb = m['boxes']['#status'], m['boxes']['.footline']
    if hit(st0, m['btn']) or hit(fb, m['btn']):
        check(tag, False, '상태 글자·아래줄이 버튼과 겹친다'); ok = False
    if pz['b'] > h + 1:
        check(tag, False, '버튼칸이 화면 아래로 %.0f' % (pz['b'] - h)); ok = False
    for i, s in enumerate(m['svg']):
        if s['x'] < sb['x'] - 1 or s['r'] > sb['r'] + 1 or s['y'] < sb['y'] - 1 or s['b'] > sb['b'] + 1:
            check(tag, False, '악보 %d번째 단이 악보칸 밖 %s' % (i + 1, json.dumps(s))); ok = False
    bt = m['btn']
    if not (140 <= bt['w'] <= 200):
        check(tag, False, '버튼 지름 %.0fpx (150~190 기대)' % bt['w']); ok = False
    if bt['b'] > h + 1:
        check(tag, False, '버튼이 화면 아래로 %.0f' % (bt['b'] - h)); ok = False
    if ok:
        check(tag, True, '넘침·겹침·잘림 0건 · 버튼 %.0fpx · 악보 %d단' % (bt['w'], len(m['svg'])))
    return m

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required'])
        pg = b.new_page(viewport={'width': 360, 'height': 740}, device_scale_factor=2)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
        pg.goto(BASE)
        pg.wait_for_timeout(400)

        # ── A. 곡 자료 ──
        songs = pg.evaluate("() => window.__btn.songs()")
        check('A0', len(songs) == 4, '시범곡 %d개' % len(songs))
        for s in songs:
            print('     - %s %s / %s · %d박 · %s' % (s['badge'], s['name'], s['sub'], s['beats'], s['type']))
        check('A1', [s['beats'] for s in songs] == [8, 8, 8, 16], '박 수 %s' % [s['beats'] for s in songs])
        check('A2', songs[3]['type'] == 'staff', '11과는 오선 멜로디')

        # ── B. 레이아웃 ──
        for (w, h, z) in [(360, 740, 1.0), (360, 740, 1.45), (320, 568, 1.45), (390, 844, 1.0), (760, 360, 1.0), (760, 360, 1.45)]:
            pg.goto(BASE); pg.wait_for_timeout(350)
            run_layout(pg, w, h, z, 'B %dx%d%s' % (w, h, '' if z == 1 else ' ×%.2f' % z))

        # ── F. 실제 입력(포인터·스페이스바) ──
        pg.goto(BASE); pg.set_viewport_size({'width': 360, 'height': 740}); pg.wait_for_timeout(300)
        pg.click('#bigBtn')
        pg.wait_for_timeout(600)
        st = pg.evaluate("() => window.__btn.state()")
        check('F1', st['phase'] in ('count', 'play'), '포인터로 시작 → 단계 %s' % st['phase'])
        cnt = pg.evaluate("() => document.getElementById('countIn').hidden ? '' : document.getElementById('countN').textContent")
        check('F2', cnt in ('3', '4', '2'), '예비박 숫자 %r' % cnt)
        for _ in range(30):
            pg.wait_for_timeout(400)
            st = pg.evaluate("() => window.__btn.state()")
            if st['phase'] != 'count':
                break
        check('F3', st['phase'] == 'play', '4박 뒤 연주 단계 %s' % st['phase'])

        # 버튼을 누르고 있는 동안 게이지가 차오르는가 (가상 시계로 정확히)
        pg.goto(BASE); pg.wait_for_timeout(300)
        r = pg.evaluate("""() => {
          const B = window.__btn; B.test(true); B.select(0); B.start(); B.advance(4000);
          B.press(); B.advance(300);
          const d1 = parseFloat(getComputedStyle(document.getElementById('ringFg')).strokeDashoffset);
          const held1 = document.getElementById('bigBtn').classList.contains('held');
          const cls1 = document.getElementById('ringFg').getAttribute('class');
          const face1 = document.getElementById('face').textContent;
          B.advance(500);
          const d2 = parseFloat(getComputedStyle(document.getElementById('ringFg')).strokeDashoffset);
          B.release(); B.advance(200);
          const d3 = parseFloat(getComputedStyle(document.getElementById('ringFg')).strokeDashoffset);
          const keepCls = document.getElementById('ringFg').getAttribute('class');
          B.advance(400);
          const d4 = parseFloat(getComputedStyle(document.getElementById('ringFg')).strokeDashoffset);
          return {d1: d1, d2: d2, d3: d3, d4: d4, keepCls: keepCls, held1: held1, cls1: cls1, face1: face1,
                  C: 2 * Math.PI * 88, pressed: window.__btn.state().pressed};
        }""")
        check('F4', r['held1'] is True and '유지' in r['face1'], '누르는 동안 버튼이 눌림 상태 · 얼굴 %r' % r['face1'])
        check('F5', r['d1'] < r['C'] * 0.95 and r['d2'] <= r['d1'], '누르는 동안 진행 링이 찬다 (%.0f → %.0f / %.0f)' % (r['d1'], r['d2'], r['C']))
        check('F6', r['d3'] < r['C'] * 0.05 and 'full' in (r['keepCls'] or ''), '완주한 음은 뗀 직후에도 금빛 꽉 찬 링이 잠깐 남는다 (%.0f · %r)' % (r['d3'], r['keepCls']))
        check('F6a', r['d4'] > r['C'] * 0.98 and r['pressed'] is False, '잠시 뒤 링이 비고 눌림 해제 (%.0f)' % r['d4'])

        # 실제 포인터 down→up 이 정상 동작하는가 (연주 중)
        pg.keyboard.press('Space')
        pg.wait_for_timeout(200)
        box = pg.evaluate("() => { const r = document.getElementById('bigBtn').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; }")
        pg.mouse.move(box['x'], box['y'])
        pg.mouse.down()
        pg.wait_for_timeout(250)
        down = pg.evaluate("() => window.__btn.state().pressed")
        pg.mouse.up()
        pg.wait_for_timeout(150)
        after = pg.evaluate("() => window.__btn.state().pressed")
        check('F6b', down is True and after is False, '포인터 누름·뗌이 눌림 상태에 반영 (down=%s, up=%s)' % (down, after))

        # 스페이스바
        pg.keyboard.press('Space')
        pg.wait_for_timeout(300)
        st = pg.evaluate("() => window.__btn.state()")
        check('F7', st['phase'] in ('count', 'play'), '스페이스바로도 시작 (%s)' % st['phase'])

        # 소리 끄기
        pg.click('#soundBtn')
        snd = pg.evaluate("() => document.getElementById('soundBtn').getAttribute('aria-pressed')")
        check('F8', snd == 'false', '소리 OFF 로 바뀜')
        pg.click('#soundBtn')

        # ── F9·F10. 소리 경로 · 실제 시간에서의 연주 ──
        pg9 = b.new_page(viewport={'width': 360, 'height': 740})
        pg9.add_init_script("""
          window.__osc = 0;
          const AC = window.AudioContext || window.webkitAudioContext;
          const o = AC.prototype.createOscillator;
          AC.prototype.createOscillator = function () { window.__osc++; return o.apply(this, arguments); };
        """)
        pg9.goto(BASE); pg9.wait_for_timeout(300)
        pg9.click('#bigBtn')
        for _ in range(30):
            pg9.wait_for_timeout(400)
            st = pg9.evaluate("() => window.__btn.state()")
            if st['phase'] == 'play':
                break
        before = pg9.evaluate("() => window.__osc")
        box9 = pg9.evaluate("() => { const r = document.getElementById('bigBtn').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; }")
        pg9.mouse.move(box9['x'], box9['y']); pg9.mouse.down()
        pg9.wait_for_timeout(400)
        during = pg9.evaluate("() => ({osc: window.__osc, st: window.__btn.state()})")
        pg9.mouse.up(); pg9.wait_for_timeout(200)
        check('F9', during['osc'] > before, '누르면 소리(오실레이터)가 만들어진다 (%d → %d)' % (before, during['osc']))
        check('F10', during['st']['pressed'] is True, '실제 시간에서도 누름이 잡힌다')
        pg9.evaluate("() => window.__btn.finish()")
        pg9.wait_for_timeout(200)
        check('F11', pg9.evaluate("() => !document.getElementById('result').hidden"), '실제 흐름으로 끝까지 진행돼 결과가 뜬다')
        pg9.close()

        # ── C. 판정 ──
        pg.goto(BASE); pg.wait_for_timeout(300)
        pg.goto(BASE); pg.wait_for_timeout(300)
        r = pg.evaluate(PLAY, 'perfect')
        st = r['state']
        check('C1', st['result'] is not None, '곡이 끝나고 결과 화면이 뜬다')
        check('C2', st['result'] and st['result']['acc'] == '100', '완벽 연주 정확도 %s' % (st['result'] or {}).get('acc'))
        check('C3', st['result'] and st['result']['onset'] == '6/6', '시작 정확 %s' % (st['result'] or {}).get('onset'))
        check('C4', st['result'] and st['result']['hold'] == '6/6', '길이 유지 %s (1박 이상 6음)' % (st['result'] or {}).get('hold'))
        check('C5', st['result'] and st['result']['rest'] == '2/2', '쉼표 지킴 %s' % (st['result'] or {}).get('rest'))
        check('C6', st['miss'] == 0 and st['perfect'] == 6, 'PERFECT %d · MISS %d' % (st['perfect'], st['miss']))
        sts = [l.get('status') for l in r['log'] if l['at'].startswith('press')]
        check('C7', all(('PERFECT' in s) or ('유지' in s) for s in sts), '누르면 바로 상태 표시: %s' % sts[:3])
        hold_sts = [l.get('status') for l in r['log'] if l['at'].startswith('hold')]
        check('C8', any(('유지' in s) or ('계속' in s) or ('좋아요' in s) or ('OK' in s) for s in hold_sts), '누르고 있는 동안 유지·완주 안내: %s' % hold_sts[:3])
        cnt_status = [l.get('status') for l in r['log'] if l['at'] == 'count']
        check('C9', any('4 · 3 · 2 · 1' in (s or '') for s in cnt_status), '예비박 안내: %s' % cnt_status)

        r = pg.evaluate(PLAY, 'early')
        st = r['state']
        check('C10', st['good'] + st['perfect'] == 6 and st['result']['rest'] == '2/2', '100ms 먼저 눌러도 인정 (PERFECT %d · GOOD %d · MISS %d · 쉼표 %s)' % (st['perfect'], st['good'], st['miss'], st['result']['rest']))

        r = pg.evaluate(PLAY, 'short')
        st = r['state']
        check('C11', st['good'] >= 4 and st['miss'] == 0, '반만 누르고 떼면 GOOD(짧았어요) %d개 · MISS %d' % (st['good'], st['miss']))

        r = pg.evaluate(PLAY, 'noRelease')
        st = r['state']
        check('C12', st['miss'] >= 2, '첫 음만 계속 누르면 뒤 음은 MISS (%d개)' % st['miss'])
        check('C13', '끊' in (r['pop'] or '') or 'MISS' in (r['pop'] or ''), '연속 음표 안내 문구: %r' % r['pop'])

        r = pg.evaluate(REST_HOLD)
        a = r['after']
        check('C14', a['rests'][0]['hit'] is True, '쉼표에서 계속 누르면 쉼표 위반으로 기록')
        check('C15', '쉼표' in (r['pop'] or ''), '쉼표 경고 문구: %r' % r['pop'])
        check('C16', a['combo'] == 0, '쉼표 위반 뒤 콤보 0')
        check('C17', r['released']['pressed'] is False, '손을 떼면 눌림 해제')

        r = pg.evaluate(PLAY, 'skip')
        st = r['state']
        check('C18', st['miss'] == 6 and st['result']['acc'] == '0', '아무것도 안 누르면 전부 MISS (정확도 %s)' % (st['result'] or {}).get('acc'))

        # ── E. 두 단 넘김 ──
        r = pg.evaluate(PAGING)
        check('E1', r['seq'][0] == 0 and r['seq'][-1] >= 1, '4마디 곡에서 한 단씩 넘어감: %s' % r['seq'])
        check('E2', r['final']['result'] is not None and r['final']['result']['acc'] == '100', '11과 완벽 연주 정확도 %s' % (r['final']['result'] or {}).get('acc'))

        # ── D. 결과 화면 단추 ──
        pg.goto(BASE); pg.wait_for_timeout(300)
        pg.evaluate(PLAY, 'perfect')
        pg.wait_for_timeout(250)
        vis = pg.evaluate("() => !document.getElementById('result').hidden")
        check('D1', vis, '결과 카드가 보인다')
        acc_txt = pg.evaluate("() => document.getElementById('resAcc').textContent + '%'")
        check('D2', acc_txt == '100%', '결과 카드 정확도 %s' % acc_txt)
        pg.click('#resAgain')
        pg.wait_for_timeout(300)
        st = pg.evaluate("() => window.__btn.state()")
        check('D3', st['phase'] in ('count', 'play') and st['result'] is None, '다시 하기 → 새로 시작 (%s)' % st['phase'])
        pg.evaluate("() => { window.__btn.test(true); window.__btn.finish(); }")
        pg.wait_for_timeout(150)
        pg.click('#resClose')
        pg.wait_for_timeout(200)
        st = pg.evaluate("() => window.__btn.state()")
        check('D4', st['phase'] == 'idle' and st['result'] is None, '다른 시범곡 → 처음 화면')

        # 곡 고르기
        pg.click('.songchip[data-song="2"]')
        pg.wait_for_timeout(400)
        cap = pg.evaluate("() => document.getElementById('scoreCap').textContent")
        check('D5', '9과' in cap, '곡을 바꾸면 악보·설명도 바뀐다: %s' % cap)
        svgs = pg.evaluate("() => document.querySelectorAll('#scoreInner svg').length")
        check('D6', svgs >= 1, '바뀐 곡 악보 %d단' % svgs)

        # 빠르기
        pg.click('.segbtn[data-bpm="72"]')
        pg.wait_for_timeout(300)
        bpm = pg.evaluate("() => window.__btn.state().bpm")
        check('D7', bpm == 72, '빠르기 72 로 바뀜')

        # ── G. 캐릭터 · 이펙트 · 연주 한마디 ──
        pg.goto(BASE); pg.wait_for_timeout(300)
        g = pg.evaluate("""() => {
          const B = window.__btn;
          const out = {};
          out.idleFace = B.state().faceKind;
          B.test(true); B.select(0); B.start(); B.advance(4000);
          B.press(); B.advance(30);
          out.pressFace = B.state().faceKind;
          out.fx = B.state().fx;
          out.pressStatus = B.state().status;
          B.advance(400); B.release();
          out.holdFace = null;
          return out;
        }""")
        check('G1', g['idleFace'] == 'idle', '대기 표정 %s' % g['idleFace'])
        check('G2', g['fx'] > 0, '누르는 순간 음표 파티클 %d개' % g['fx'])
        check('G3', g['pressFace'] in ('star', 'go'), '누르면 표정이 바뀐다 (%s)' % g['pressFace'])

        g2 = pg.evaluate("""() => {
          const B = window.__btn;
          B.test(true); B.select(0); B.start(); B.advance(4000);
          B.press();
          for (let i = 0; i < 68; i++) B.advance(50);   /* 쉼표까지 계속 누름 */
          return {face: B.state().faceKind, bubble: B.state().bubble, status: B.state().status};
        }""")
        check('G4', g2['face'] == 'shock', '쉼표 오누름 → 놀란 표정 (%s)' % g2['face'])
        check('G5', '쉼표' in (g2['bubble'] or ''), '말풍선: %r' % g2['bubble'])

        g3 = pg.evaluate("""() => {
          const B = window.__btn;
          B.test(true); B.select(0); B.start(); B.advance(4000);
          B.press(); B.advance(200); B.release(); B.advance(60);
          return {face: B.state().faceKind, bubble: B.state().bubble};
        }""")
        check('G6', g3['face'] == 'sweat' and '길게' in (g3['bubble'] or ''), '짧게 뗌 → 땀 표정 · 말풍선 %r' % g3['bubble'])

        g4 = pg.evaluate("""() => {
          const B = window.__btn;
          B.test(true); B.select(0); B.start(); B.advance(4000);
          const go = (ms) => { const d = ms - B.now(); if (d > 0) B.advance(d); };
          for (const n of B.state().notes.slice(0, 3)) { go(n.on); B.press(); go(n.end); B.release(); B.advance(5); }
          return {combo: B.state().combo, face: B.state().faceKind, bubble: B.state().bubble};
        }""")
        check('G7', g4['combo'] >= 3 and ('콤보' in (g4['bubble'] or '')), '콤보 3 → 말풍선 %r' % g4['bubble'])

        pg.goto(BASE); pg.wait_for_timeout(300)
        g5 = pg.evaluate("""(mode) => {
          const B = window.__btn;
          B.test(true); B.select(0); B.start(); B.advance(4000);
          const go = (ms) => { const d = ms - B.now(); if (d > 0) B.advance(d); };
          go(0);
          for (const n of B.state().notes) {
            go(n.on); B.press();
            const h = (mode === 'short') ? Math.round(n.dur * 1000 * 0.20) : (n.end - n.on);
            B.advance(h); B.release(); B.advance(10);
          }
          go(8700);
          const s = B.state();
          return {face: s.faceKind, confetti: s.confetti, word: s.resWord, stars: s.resStars, acc: s.result && s.result.acc};
        }""", 'short')
        check('G8', g5['confetti'] > 20, '결과 화면에 꽃가루 %d장' % g5['confetti'])
        check('G9', g5['face'] == 'cheer', '결과에서 만세 표정 (%s)' % g5['face'])
        check('G10', '긴 음' in (g5['word'] or ''), '오늘의 연주 한마디: %r' % g5['word'])
        check('G11', g5['stars'].count('★') >= 1, '별 표시 %r' % g5['stars'])

        g6 = pg.evaluate("""() => {
          const B = window.__btn;
          B.test(true); B.select(0); B.start(); B.advance(4000);
          const go = (ms) => { const d = ms - B.now(); if (d > 0) B.advance(d); };
          go(0);
          for (const n of B.state().notes) { go(n.on); B.press(); go(n.end); B.release(); B.advance(10); }
          go(8700);
          return B.state().resWord;
        }""")
        check('G12', '완벽' in (g6 or ''), '완벽 연주 한마디: %r' % g6)

        # ── H. 길이 기준 (4분음표 30% · 긴 음 55%) ──
        pg.goto(BASE); pg.wait_for_timeout(300)
        h1 = pg.evaluate(RING_GAUGE)
        C0 = h1['C']
        check('H1', h1['at20']['off'] > C0 * 0.10 and not h1['at20']['full'],
              '4분음표 20%% 시점에는 링이 아직 덜 참 (offset %.0f / %.0f)' % (h1['at20']['off'], C0))
        check('H2', h1['at40']['off'] < C0 * 0.02 and h1['at40']['full'] and 'full' in (h1['at40']['cls'] or ''),
              '4분음표는 35%% 지점(40%%)에 링이 한 바퀴 꽉 참 (offset %.1f · class %r)' % (h1['at40']['off'], h1['at40']['cls']))
        check('H3', 'OK' in (h1['at40']['st'] or '') and '떼' in (h1['at40']['st'] or ''),
              '35%% 시점 안내 문구 %r' % h1['at40']['st'])
        check('H4', h1['at40']['st'] != h1['at20']['st'], '20%%와 40%% 안내가 다르다 (%r → %r)' % (h1['at20']['st'], h1['at40']['st']))
        check('H5', h1['at40']['full'] and 'ok' in (h1['at40']['cls'] or ''),
              '꽉 찬 링이 금빛(ok) 클래스로 바뀌다 (%r)' % h1['at40']['cls'])
        check('H6', h1['at100']['full'] and h1['pressed'] is False and h1['offAfter'] > C0 * 0.98,
              '끝까지 눌러도 꽉 찬 상태 유지 · 떼면 링이 비고 눌림 해제')

        hr = pg.evaluate(HOLD_RELEASE, {'frac': 0.30})
        n0 = hr['note0']
        check('H6a', n0['hold'] == 'ok' and n0['q'] == 'perfect' and '짧' not in (hr['pop'] or ''),
              '4분음표를 30%%(300ms)만 누르고 떼어도 완주 (hold=%s · q=%s · pop=%r)' % (n0['hold'], n0['q'], hr['pop']))
        hr2 = pg.evaluate(HOLD_RELEASE, {'frac': 0.25})
        check('H6b', hr2['note0']['hold'] == 'short' and '짧' in (hr2['pop'] or ''),
              '4분음표 25%%(250ms)는 아직 짧았어요 (hold=%s · pop=%r)' % (hr2['note0']['hold'], hr2['pop']))

        h2 = pg.evaluate(HOLD_RUN, {'song': 0, 'frac': 0.35})
        st2 = h2['state']
        check('H7', st2['result'] is not None and st2['result']['acc'] == '100',
              '1과를 35%%씩만 눌러 끝까지 → 정확도 %s' % (st2['result'] or {}).get('acc'))
        check('H8', st2['result'] is not None and st2['result']['hold'] == '6/6' and st2['result']['rest'] == '2/2',
              '길이 유지 %s · 쉼표 지킴 %s' % ((st2['result'] or {}).get('hold'), (st2['result'] or {}).get('rest')))
        check('H9', all(n['onset'] == 'perfect' for n in st2['notes']), '4분음표 35%%+65%% 패턴에서 시작(onset)이 깎이지 않음: %s' % [n['onset'] for n in st2['notes']])
        check('H10', all('짧' not in (p or '') for p in h2['pops']) and st2['miss'] == 0,
              '떼는 순간 "짧았어요" 0건 · MISS %d · pop %s' % (st2['miss'], h2['pops'][:3]))
        check('H11', all(('OK' in (s or '')) or ('떼' in (s or '')) for s in h2['statuses']),
              '35%% 지점마다 "OK! 떼셔도 돼요" 안내: %s' % h2['statuses'][:2])

        h3 = pg.evaluate(HOLD_RUN, {'song': 1, 'frac': 0.55})
        st3 = h3['state']
        check('H12', st3['result'] is not None and st3['result']['acc'] == '100' and st3['miss'] == 0,
              '3과(2박 음 포함) 긴 음 55%%에서 완주 → 정확도 %s · MISS %d' % ((st3['result'] or {}).get('acc'), st3['miss']))

        h3b = pg.evaluate(HOLD_RUN, {'song': 3, 'frac': 0.55})
        st3b = h3b['state']
        check('H12b', st3b['result'] is not None and st3b['result']['acc'] == '100' and st3b['miss'] == 0,
              '11과(8분·점리듬 섞인 4마디) 55%% 홀드 정확도 %s · MISS %d' % ((st3b['result'] or {}).get('acc'), st3b['miss']))

        h4 = pg.evaluate(HOLD_RUN, {'song': 0, 'frac': 0.62, 'late': 250})
        st4 = h4['state']
        check('H13', all('짧' not in (p or '') for p in h4['pops']) and st4['miss'] == 0,
              '250ms(새 허용오차 끝자락) 늦게 눌러도 링 꽉 차고 떼면 "짧았어요" 없음: %s' % h4['pops'][:3])
        check('H14', st4['good'] + st4['perfect'] == len(st4['notes']), '늦게 눌러도 전부 인정 (PERFECT %d · GOOD %d · MISS %d)' % (st4['perfect'], st4['good'], st4['miss']))

        h5 = pg.evaluate(HOLD_RUN, {'song': 1, 'frac': 0.50})
        st5 = h5['state']
        check('H15', any('짧' in (p or '') for p in h5['pops']),
              '긴 음(2박)을 50%%만 누르면 여전히 "짧았어요" — 긴 음 기준은 헐거워지지 않음: %s' % h5['pops'][:2])

        h6 = pg.evaluate("""
        () => {
          const B = window.__btn;
          B.test(true); B.select(0); B.start(); B.advance(4000);
          B.press(); B.advance(700); B.release(); B.advance(50);
          const s750 = B.state().status;
          B.advance(220);                       /* 970ms — 다음 박 30ms 전 */
          const s970 = B.state().status;
          return {s750: s750, s970: s970};
        }""")
        check('H16', '누르세요' not in (h6['s750'] or ''), '떼자마자 "누르세요!"로 돌변하지 않는다: %r' % h6['s750'])
        check('H17', '누르세요' in (h6['s970'] or ''), '다음 박이 가까워지면 다시 누르라고 안내: %r' % h6['s970'])

        # ── J. 휴대폰 입력 — 억울한 '짧았어요'가 없는가 ──
        pg.goto(BASE); pg.wait_for_timeout(300)
        j0 = pg.evaluate("""() => {
          const cs = getComputedStyle(document.getElementById('bigBtn'));
          return {ta: cs.touchAction,
                  us: cs.getPropertyValue('user-select') || cs.getPropertyValue('-webkit-user-select'),
                  callout: cs.getPropertyValue('-webkit-touch-callout'),
                  drag: cs.getPropertyValue('-webkit-user-drag')};
        }""")
        check('J1', (j0['ta'] or '') == 'none' and (j0['us'] or '') == 'none' and (j0['drag'] or '') == 'none',
              '버튼에 제스처 차단 CSS — touch-action:%r user-select:%r user-drag:%r touch-callout:%r'
              % (j0['ta'], j0['us'], j0['drag'], j0['callout'] or '(-webkit 전용: 브라우저 미지원)'))

        j2 = pg.evaluate(HOLD_MS, {'song': 0, 'k': 0, 'ms': 400})
        check('J2', j2['note0']['hold'] == 'ok' and '짧' not in (j2['pop'] or ''),
              '4분음표를 400ms 누르고 떼면 완주 · "짧았어요" 없음 (hold=%s · pop=%r)'
              % (j2['note0']['hold'], j2['pop']))
        j3 = pg.evaluate(HOLD_MS, {'song': 0, 'k': 0, 'ms': 300})
        check('J3', j3['note0']['hold'] == 'ok' and '짧' not in (j3['pop'] or ''),
              '4분음표를 300ms만 톡~꾹 눌러도 완주 (hold=%s · pop=%r)' % (j3['note0']['hold'], j3['pop']))
        j4 = pg.evaluate(HOLD_MS, {'song': 0, 'k': 0, 'ms': 500})
        check('J4', j4['note0']['hold'] == 'ok' and j4['note0']['q'] == 'perfect' and '짧' not in (j4['pop'] or ''),
              '4분음표 500ms(절반)는 아무 불평 없이 PERFECT (hold=%s · q=%s)' % (j4['note0']['hold'], j4['note0']['q']))
        j5 = pg.evaluate(HOLD_MS, {'song': 1, 'k': 2, 'ms': 1200})
        check('J5', j5['note0']['hold'] == 'ok' and j5['note0']['dur'] == 2 and '짧' not in (j5['pop'] or ''),
              '2분음표(2박)를 60%%(1200ms) 눌러도 완주 (hold=%s · pop=%r)' % (j5['note0']['hold'], j5['pop']))
        j6 = pg.evaluate(HOLD_MS, {'song': 1, 'k': 2, 'ms': 1000})
        check('J6', j6['note0']['hold'] == 'short' and '짧' in (j6['pop'] or ''),
              '2분음표 50%%(1000ms)는 여전히 "짧았어요" — 긴 음 기준은 남아 있음 (hold=%s)' % j6['note0']['hold'])

        j7 = pg.evaluate(MULTITOUCH)
        check('J7', j7['stillPressed'] is True and j7['note0']['hold'] == 'ok' and '짧' not in (j7['pop'] or ''),
              '둘째 손가락이 떨어져도 손 뗌 아님 · 첫 음은 완주 (pressed=%s · hold=%s · pop=%r)'
              % (j7['stillPressed'], j7['note0']['hold'], j7['pop']))

        j8 = pg.evaluate(CANCEL)
        check('J8', j8['midPressed'] is True and j8['note0']['hold'] == 'ok' and '짧' not in (j8['pop'] or ''),
              'pointercancel(브라우저 제스처)에도 "짧았어요" 없이 완주 (pressed=%s · hold=%s · pop=%r)'
              % (j8['midPressed'], j8['note0']['hold'], j8['pop']))
        check('J9', j8['pressed'] is False and j8['note0']['q'] == 'perfect',
              '제스처로 잃은 뒤 음표 끝에서 눌림이 조용히 풀리고 PERFECT (pressed=%s · q=%s)'
              % (j8['pressed'], j8['note0']['q']))

        # ── I. 시작 여유 ±180/±280ms · 음 순서 안전 ──
        pg.goto(BASE); pg.wait_for_timeout(300)
        i1 = pg.evaluate(ONSET_ONE, {'k': 0, 'shift': 175})
        check('I1', i1['onset'] == 'perfect' and i1['others'] == [0],
              '175ms 늦게 눌러도 PERFECT · 그 음 하나만 기록 (%s · %s)' % (i1['onset'], i1['others']))
        i2 = pg.evaluate(ONSET_ONE, {'k': 0, 'shift': 250})
        check('I2', i2['onset'] == 'good' and i2['others'] == [0],
              '250ms(±28%%) 늦게 눌러도 GOOD 으로 인정 (%s)' % i2['onset'])
        i3 = pg.evaluate(ONSET_ONE, {'k': 0, 'shift': 300})
        check('I3', i3['onset'] == 'miss',
              '300ms 늦으면 그 음은 놓침 — 여유가 무한정 헐거워지지 않음 (%s)' % i3['onset'])
        i4 = pg.evaluate(ONSET_ONE, {'k': 0, 'shift': -175})
        check('I4', i4['onset'] == 'perfect' and i4['phase'] == 'play',
              '175ms 먼저 눌러도 PERFECT (%s · %s)' % (i4['onset'], i4['phase']))
        i5 = pg.evaluate(ONSET_ONE, {'k': 0, 'shift': -270})
        check('I5', i5['onset'] == 'good', '-270ms 먼저 눌러도 GOOD (%s)' % i5['onset'])
        i6 = pg.evaluate(ONSET_ONE, {'k': 0, 'shift': -320})
        check('I6', i6['onset'] is None and i6['phase'] == 'count',
              '320ms 너무 이른 누름은 첫 음으로 새지 않음 (%s · %s)' % (i6['onset'], i6['phase']))

        i7 = pg.evaluate(ONSET_SEQ, {'song': 0, 'shift': 250})
        seq7 = i7['seq']
        want7 = [[x['ni'] for x in seq7[:k + 1]] for k in range(len(seq7))]
        check('I7', all(x['onset'] for x in seq7) and [x['got'] for x in seq7] == want7,
              '4분음표 곡을 250ms 씩 늦게 눌러도 음이 순서대로 하나씩 (%s · %s)'
              % ([x['onset'] for x in seq7], [x['got'] for x in seq7]))
        check('I8', i7['state']['miss'] == 0 and i7['state']['good'] + i7['state']['perfect'] == len(seq7),
              '밀어서 눌러도 MISS 0 (PERFECT %d · GOOD %d · MISS %d)'
              % (i7['state']['perfect'], i7['state']['good'], i7['state']['miss']))

        i9 = pg.evaluate(ONSET_SEQ, {'song': 3, 'shift': 200})
        seq9 = i9['seq']
        want9 = [[x['ni'] for x in seq9[:k + 1]] for k in range(len(seq9))]
        check('I9', all(x['onset'] for x in seq9) and [x['got'] for x in seq9] == want9,
              '8분음표가 붙은 11과도 한 음씩 차례로 (엉뚱한 음 없음): %s · %s'
              % ([x['onset'] for x in seq9], [x['got'] for x in seq9]))
        check('I10', i9['state']['miss'] == 0,
              '11과를 200ms 씩 밀어도 MISS %d · PERFECT %d · GOOD %d'
              % (i9['state']['miss'], i9['state']['perfect'], i9['state']['good']))

        # ── M. 모바일 오디오(늦게 풀리는 AudioContext) · 메트로놈 · 첫 음 ──
        pgM = b.new_page(viewport={'width': 360, 'height': 740})
        pgM.add_init_script(MOBILE_SIM)
        pgM.goto(BASE); pgM.wait_for_timeout(250)
        m0 = pgM.evaluate("() => window.__snd.resumes")
        pgM.click('#bigBtn')
        pgM.wait_for_timeout(1100)
        m1 = pgM.evaluate("""() => ({audio: window.__btn.audio(), phase: window.__btn.state().phase,
                                     clicks: window.__snd.clicks.length, resumes: window.__snd.resumes}) """)
        check('M1', m1['clicks'] >= 1 and m1['audio']['state'] == 'running',
              'AudioContext가 suspended로 시작해도 첫 예비박 클릭이 울린다 (resume %d회 · 클릭 %d개 · %s)'
              % (m1['resumes'], m1['clicks'], m1['audio']['state']))
        pgM.wait_for_timeout(4200)
        m2 = pgM.evaluate("""() => ({clicks: window.__snd.clicks, audio: window.__btn.audio(),
                                     phase: window.__btn.state().phase}) """)
        cl = m2['clicks']
        check('M2', len(cl) >= 5 and m2['phase'] in ('play', 'done'),
              '예비박 4·3·2·1과 본박 메트로놈이 모두 울린다 (클릭 %d개 · %s)' % (len(cl), m2['phase']))
        check('M3', all(c['when'] >= c['ct'] - 0.05 for c in cl),
              '모든 클릭이 지나간 시각이 아니라 앞선 시각으로 예약된다 (%s)'
              % [(round(c['when'] - c['ct'], 3)) for c in cl[:5]])
        check('M4', any(c['f'] == 1500 for c in cl) and any(c['f'] == 1000 for c in cl),
              '첫 박 강세(1500Hz)와 보통 박(1000Hz)이 모두 있다')
        pgM.close()

        # 오디오가 아주 늦게(1.6초) 풀려도 남은 예비박·본박이 울리는가
        pgL = b.new_page(viewport={'width': 360, 'height': 740})
        pgL.add_init_script(MOBILE_SIM)
        pgL.goto(BASE); pgL.wait_for_timeout(200)
        pgL.evaluate("() => { window.__resumeDelay = 1600; }")
        pgL.click('#bigBtn')
        pgL.wait_for_timeout(5300)
        ml = pgL.evaluate("""() => ({clicks: window.__snd.clicks.map(c => +(c.when - c.ct).toFixed(3)),
                                      audio: window.__btn.audio(), phase: window.__btn.state().phase}) """)
        check('M5', len(ml['clicks']) >= 4 and ml['phase'] in ('play', 'done'),
              '1.6초 늦게 오디오가 풀려도 남은 예비박·본박이 울린다 (클릭 %d개 · %s)'
              % (len(ml['clicks']), ml['clicks']))
        check('M6', sum(1 for d in ml['clicks'] if d < 0.05) <= 2,
              '밀린 클릭을 한꺼번에 몰아 치지 않는다 (즉시 %d개)' % sum(1 for d in ml['clicks'] if d < 0.05))
        pgL.close()

        # 첫 음 — 조금 빠른 -120ms / 정박 0ms / 너무 빠른 -600ms
        pgF = b.new_page(viewport={'width': 360, 'height': 740})
        pgF.add_init_script(MOBILE_SIM)
        pgF.goto(BASE); pgF.wait_for_timeout(200)
        e1 = pgF.evaluate(FIRST_NOTE, -120)
        check('M7', e1['prePhase'] == 'count' and e1['phase'] == 'play' and e1['onset'] == 'perfect',
              '-120ms(조금 빠름)에 누른 첫 음이 무시되지 않는다 (예비박 %s → %s · onset %s)'
              % (e1['prePhase'], e1['phase'], e1['onset']))
        check('M8', e1['tone'] >= 1 and 'PERFECT' in (e1['pop'] or ''),
              '첫 음에서 바로 소리(TONE)가 시작되고 PERFECT 표시 (%d · %r)' % (e1['tone'], e1['pop']))
        check('M9', e1['countHidden'] is True and '유지' in (e1['heldStatus'] or ''),
              '첫 음을 누른 순간 예비박 화면이 사라지고 유지 안내 (%r)' % e1['heldStatus'])
        check('M10', e1['note0']['hold'] == 'ok' and e1['note0']['q'] == 'perfect' and e1['pressedAfter'] is False,
              '-120ms에 눌러 60%% 넘게 유지하면 완주 (hold=%s · q=%s)' % (e1['note0']['hold'], e1['note0']['q']))

        e2 = pgF.evaluate(FIRST_NOTE, 0)
        check('M11', e2['phase'] == 'play' and e2['onset'] == 'perfect' and e2['tone'] >= 1,
              '정박(0ms)에 누른 첫 음도 PERFECT + 소리 (%s · tone %d)' % (e2['onset'], e2['tone']))

        e3 = pgF.evaluate(FIRST_NOTE, -600)
        check('M12', e3['phase'] == 'count' and e3['onset'] is None and e3['pressedAfter'] is False,
              '예비박 중 너무 이른(-600ms) 누름은 첫 음으로 새지 않는다 (%s · onset %s)'
              % (e3['phase'], e3['onset']))

        e4 = pgF.evaluate(FIRST_NOTE, -250)
        check('M14', e4['phase'] == 'play' and e4['onset'] == 'good' and e4['tone'] >= 1,
              '예비박 끝자락 -250ms 에 누른 첫 음도 GOOD + 소리 (%s · tone %d)'
              % (e4['onset'], e4['tone']))

        # 시작 누름의 손가락이 첫 음으로 새지 않는가 (실제 포인터)
        pgP = b.new_page(viewport={'width': 360, 'height': 740})
        pgP.add_init_script(MOBILE_SIM)
        pgP.goto(BASE); pgP.wait_for_timeout(200)
        pgP.click('#bigBtn')
        pgP.wait_for_timeout(500)
        p1 = pgP.evaluate("""() => ({phase: window.__btn.state().phase, pressed: window.__btn.state().pressed,
                                    onset: window.__btn.state().notes[0].onset}) """)
        check('M13', p1['phase'] == 'count' and p1['pressed'] is False and p1['onset'] is None,
              '시작을 누르고 뗀 손가락은 첫 음으로 기록되지 않는다')
        pgP.close()
        pgF.close()

        if errs:
            check('Z', False, '브라우저 오류: %s' % errs[:3])
        else:
            check('Z', True, '브라우저 오류 없음')

        b.close()

    print('\n──── 결과 ────')
    print('통과 %d · 실패 %d' % (len(notes) - len(fails), len(fails)))
    for f in fails:
        print('  실패:', f)
    return 1 if fails else 0

if __name__ == '__main__':
    sys.exit(main())
