#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""배포판(v=20261211h)에서 목사님이 짚은 두 경우를 직접 확인 + 화면 사진

1) 4분음표(60BPM 1박=1000ms)를 400ms 누르고 떼면 '짧았어요' 없이 완주
2) 2분음표(2박=2000ms)를 60%(1200ms) 누르면 완주
실행: python3 verify-live-1211h.py
"""
import os, json, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'https://jesusbonkor.github.io/Beat-game/button/?v=20261211h')
CHROME = os.environ.get('CHROME', '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libroot/usr/lib/x86_64-linux-gnu:/workspace/.libroot/lib/x86_64-linux-gnu')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots', 'live-1211h')
os.makedirs(OUT, exist_ok=True)

RUN = r"""
(cfg) => {
  const B = window.__btn;
  const pop = () => document.getElementById('pop').textContent;
  B.test(true); B.select(cfg.song); B.start(); B.advance(4000);
  const n = B.state().notes[cfg.k];
  const d = n.on - B.now(); if (d > 0) B.advance(d);
  B.press();
  B.advance(cfg.ms);
  const during = {status: B.state().status,
                  ring: document.getElementById('ringFg').getAttribute('class'),
                  full: document.getElementById('bigBtn').classList.contains('full')};
  B.release(); B.advance(40);
  const s = B.state();
  return {dur: n.dur, ms: cfg.ms, during: during, pop: pop(),
          hold: s.notes[cfg.k].hold, q: s.notes[cfg.k].q, miss: s.miss};
}
"""

def main():
    fails = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--force-color-profile=srgb'])
        pg = b.new_page(viewport={'width': 360, 'height': 740}, device_scale_factor=2)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE)
        pg.wait_for_timeout(700)

        # 4분음표 400ms
        r = pg.evaluate(RUN, {'song': 0, 'k': 0, 'ms': 400})
        print('4분음표 400ms:', json.dumps(r, ensure_ascii=False))
        if not (r['hold'] == 'ok' and '짧' not in r['pop']):
            fails.append('4분음표 400ms → %s' % r)
        pg.evaluate("""() => {
          const B = window.__btn; B.test(true); B.select(0); B.start(); B.advance(4000);
          B.press(); B.advance(400);
        }""")
        pg.wait_for_timeout(250)
        pg.screenshot(path=os.path.join(OUT, 'quarter-400ms-360.png'))

        # 4분음표 300ms
        r2 = pg.evaluate(RUN, {'song': 0, 'k': 3, 'ms': 300})
        print('4분음표 300ms:', json.dumps(r2, ensure_ascii=False))
        if not (r2['hold'] == 'ok' and '짧' not in r2['pop']):
            fails.append('4분음표 300ms → %s' % r2)

        # 2분음표 60%
        r3 = pg.evaluate(RUN, {'song': 1, 'k': 2, 'ms': 1200})
        print('2분음표 1200ms(60%):', json.dumps(r3, ensure_ascii=False))
        if not (r3['hold'] == 'ok' and '짧' not in r3['pop']):
            fails.append('2분음표 60% → %s' % r3)
        pg.evaluate("""() => {
          const B = window.__btn; B.test(true); B.select(1); B.start(); B.advance(4000);
          const go = (ms) => { const d = ms - B.now(); if (d > 0) B.advance(d); };
          go(4000); B.press(); go(5200);
        }""")
        pg.wait_for_timeout(250)
        pg.screenshot(path=os.path.join(OUT, 'half-1200ms-360.png'))

        # 2분음표 50%는 여전히 짧았어요
        r4 = pg.evaluate(RUN, {'song': 1, 'k': 2, 'ms': 1000})
        print('2분음표 1000ms(50%):', json.dumps(r4, ensure_ascii=False))
        if not (r4['hold'] == 'short' and '짧' in r4['pop']):
            fails.append('2분음표 50% 기준이 사라짐 → %s' % r4)

        # 버튼 CSS
        css = pg.evaluate("""() => {
          const cs = getComputedStyle(document.getElementById('bigBtn'));
          return {ta: cs.touchAction, us: cs.getPropertyValue('user-select'),
                  drag: cs.getPropertyValue('-webkit-user-drag')};
        }""")
        print('버튼 CSS:', json.dumps(css, ensure_ascii=False))
        if not (css['ta'] == 'none' and css['us'] == 'none'):
            fails.append('버튼 CSS %s' % css)

        # 결과 화면 (1과, 4분음표마다 400ms)
        res = pg.evaluate("""() => {
          const B = window.__btn; B.test(true); B.select(0); B.start(); B.advance(4000);
          const go = (ms) => { const d = ms - B.now(); if (d > 0) B.advance(d); };
          for (const n of B.state().notes) { go(n.on); B.press(); go(n.on + 400); B.release(); }
          go(9000);
          return B.state();
        }""")
        print('1과 전곡 400ms 씩 눌렀을 때 결과:', json.dumps(res['result'], ensure_ascii=False))
        if not (res['result'] and res['result']['acc'] == '100' and res['miss'] == 0):
            fails.append('1과 400ms 전곡 → %s (miss %s)' % (res['result'], res['miss']))
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(OUT, 'result-360.png'))

        # 가로 화면에서도 같은 판정
        pg.set_viewport_size({'width': 760, 'height': 360})
        r5 = pg.evaluate(RUN, {'song': 0, 'k': 0, 'ms': 400})
        print('가로 4분음표 400ms:', json.dumps(r5, ensure_ascii=False))
        if not (r5['hold'] == 'ok' and '짧' not in r5['pop']):
            fails.append('가로 4분음표 400ms → %s' % r5)

        if errs:
            fails.append('브라우저 오류: %s' % errs[:2])
        b.close()

    print('\n결과:', '모두 통과' if not fails else '실패 %d' % len(fails))
    for f in fails:
        print('  실패:', f)
    return 1 if fails else 0

if __name__ == '__main__':
    sys.exit(main())
