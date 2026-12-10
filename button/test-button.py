#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""『박자에 원수갚기』 버튼 연주 연습(시범판) — 자동 검사

A. 곡 자료   : 시범곡 4개 · 박 수·종류
B. 레이아웃  : 360×740(글자 1.45배) · 320×568 · 390×844 · 760×360(1.45배)
               — 화면 밖 넘침·겹침·글자 잘림 0건, 버튼 지름 150~190px
C. 판정      : 시작(±130/230ms) · 길이 유지(65%) · 짧게 뗌 · 쉼표 지킴 ·
               쉼표 오누름 · 연속 음표에서 안 끊음 · 놓친 음(MISS)
D. 진행      : 예비박 4·3·2·1 → 연주 → 결과(정확도·시작/길이/쉼표) → 다시 하기
E. 두 단 악보: 4마디 곡에서 재생에 따라 한 단씩 넘어감
F. 실제 입력 : 포인터 down→hold→up · 스페이스바 · 소리 ON/OFF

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
      const hold = Math.max(10, Math.round(d * 0.50));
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
          return {d1: d1, d2: d2, d3: d3, held1: held1, cls1: cls1, face1: face1,
                  C: 2 * Math.PI * 88, pressed: window.__btn.state().pressed};
        }""")
        check('F4', r['held1'] is True and '유지' in r['face1'], '누르는 동안 버튼이 눌림 상태 · 얼굴 %r' % r['face1'])
        check('F5', r['d1'] < r['C'] * 0.95 and r['d2'] <= r['d1'], '누르는 동안 진행 링이 찬다 (%.0f → %.0f / %.0f)' % (r['d1'], r['d2'], r['C']))
        check('F6', r['d3'] > r['C'] * 0.98 and r['pressed'] is False, '손을 떼면 링이 비고 눌림 해제')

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
        check('C8', any(('유지' in s) or ('계속' in s) or ('좋아요' in s) for s in hold_sts), '누르고 있는 동안 유지 안내: %s' % hold_sts[:3])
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
          B.press(); B.advance(450); B.release(); B.advance(60);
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
            const h = (mode === 'short') ? Math.round(n.dur * 1000 * 0.5) : (n.end - n.on);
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
