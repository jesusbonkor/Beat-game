#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실제 터치(안드로이드·삼성 브라우저 모사)로 길게 눌러도 브라우저가 pointercancel로 가로채지 않는지 확인

- 4분음표를 손가락으로 400ms · 1500ms 눌러 본다
- 둘째 손가락(멀티터치)이 닿았다 떨어져도 첫 음이 끊기지 않는지 본다
- 버튼에 닿은 손가락 이벤트(pointerdown/up/cancel·contextmenu)를 전부 기록
실행: python3 verify-touch-1211h.py
"""
import os, sys, json, time
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'https://jesusbonkor.github.io/Beat-game/button/?v=20261211h')
CHROME = os.environ.get('CHROME', '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libroot/usr/lib/x86_64-linux-gnu:/workspace/.libroot/lib/x86_64-linux-gnu')

REC = r"""
(() => {
  window.__pe = [];
  ['pointerdown','pointerup','pointercancel','pointermove','contextmenu','touchstart','touchend','touchcancel']
    .forEach(t => document.addEventListener(t, e => {
      if (t === 'pointermove') { if (window.__pe.filter(x => x.t === 'pointermove').length < 6) window.__pe.push({t: t}); return; }
      window.__pe.push({t: t, id: (e.pointerId === undefined ? null : e.pointerId)});
    }, true));
})();
"""

def center(pg):
    return pg.evaluate("() => { const r = document.getElementById('bigBtn').getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height/2}; }")

def send(cdp, kind, points=None):
    tp = [] if kind == 'touchEnd' else points
    cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': tp})

def tap(cdp, pt):
    send(cdp, 'touchStart', [{'x': pt['x'], 'y': pt['y'], 'id': 1, 'radiusX': 12, 'radiusY': 12, 'force': 1}])
    time.sleep(0.09)
    try:
        send(cdp, 'touchEnd')
    except Exception:
        pass

def wait_now(pg, target, timeout=6.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        v = pg.evaluate("() => window.__btn.now()")
        if v >= target:
            return v
        time.sleep(0.02)
    return pg.evaluate("() => window.__btn.now()")

def start_and_ready(pg, cdp, pt):
    """예비박을 걸고 첫 음 직전(ms -150)까지 기다린다"""
    tap(cdp, pt)
    pg.wait_for_timeout(120)
    n = wait_now(pg, -150)
    return n

def main():
    fails = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--force-color-profile=srgb'])
        ctx = b.new_context(viewport={'width': 360, 'height': 740}, device_scale_factor=2,
                            is_mobile=True, has_touch=True, user_agent=(
            'Mozilla/5.0 (Linux; Android 13; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) '
            'SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36'))
        pg = ctx.new_page()
        pg.add_init_script(REC)
        pg.goto(BASE)
        pg.wait_for_timeout(600)
        cdp = ctx.new_cdp_session(pg)
        pt = center(pg)

        # ① 4분음표를 손가락으로 400ms
        print('① 첫 음 직전 ms=%.0f 에 손가락을 댄다' % start_and_ready(pg, cdp, pt))
        send(cdp, 'touchStart', [{'x': pt['x'], 'y': pt['y'], 'id': 1, 'radiusX': 12, 'radiusY': 12, 'force': 1}])
        pg.wait_for_timeout(400)
        send(cdp, 'touchEnd')
        pg.wait_for_timeout(250)
        st = pg.evaluate("() => window.__btn.state()")
        ev = pg.evaluate("() => window.__pe")
        n0 = st['notes'][0]
        pop = pg.evaluate("() => document.getElementById('pop').textContent")
        print('   4분음표 400ms — onset=%s hold=%s q=%s pop=%r' % (n0['onset'], n0['hold'], n0['q'], pop))
        print('   이벤트:', [e['t'] for e in ev if e['t'] != 'pointermove'])
        if not (n0['hold'] == 'ok' and n0['onset'] in ('perfect', 'good')):
            fails.append('실제 터치 400ms → %s' % n0)
        if any(e['t'] in ('pointercancel', 'touchcancel') for e in ev):
            fails.append('실제 터치에서 pointercancel 발생: %s' % [e for e in ev if 'cancel' in e['t']])
        if any(e['t'] == 'contextmenu' for e in ev):
            fails.append('길게 누르기에 contextmenu 발생')

        # ② 1과 첫 음을 1500ms 길게 (음표 길이보다 오래)
        pg.goto(BASE); pg.wait_for_timeout(500)
        pg.evaluate("() => { window.__pe = []; }")
        cdp = ctx.new_cdp_session(pg)
        pt = center(pg)
        print('② 길게 — 첫 음 직전 ms=%.0f' % start_and_ready(pg, cdp, pt))
        send(cdp, 'touchStart', [{'x': pt['x'], 'y': pt['y'], 'id': 1, 'radiusX': 12, 'radiusY': 12, 'force': 1}])
        pg.wait_for_timeout(1500)
        send(cdp, 'touchEnd')
        pg.wait_for_timeout(250)
        ev2 = pg.evaluate("() => window.__pe")
        s2 = pg.evaluate("() => window.__btn.state()")
        print('   1500ms — note0 hold=%s q=%s' % (s2['notes'][0]['hold'], s2['notes'][0]['q']))
        print('   이벤트:', [e['t'] for e in ev2 if e['t'] != 'pointermove'])
        if any(e['t'] in ('pointercancel', 'touchcancel') for e in ev2):
            fails.append('1500ms 길게 눌러도 취소됨: %s' % [e for e in ev2 if 'cancel' in e['t']])
        if s2['notes'][0]['hold'] != 'ok':
            fails.append('1500ms 길게 → %s' % s2['notes'][0])

        # ③ 둘째 손가락 — 첫 손가락은 실제 터치로 누른 채, 다른 pointerId로 닿았다 떨어짐
        pg.goto(BASE); pg.wait_for_timeout(500)
        pg.evaluate("() => { window.__pe = []; }")
        cdp = ctx.new_cdp_session(pg)
        pt = center(pg)
        print('③ 둘째 손가락 — 첫 음 직전 ms=%.0f' % start_and_ready(pg, cdp, pt))
        send(cdp, 'touchStart', [{'x': pt['x'], 'y': pt['y'], 'id': 1, 'radiusX': 12, 'radiusY': 12, 'force': 1}])
        pg.wait_for_timeout(150)
        pg.evaluate("""() => {
          window.dispatchEvent(new PointerEvent('pointerdown', {pointerId: 99, pointerType: 'touch', bubbles: true}));
          window.dispatchEvent(new PointerEvent('pointerup', {pointerId: 99, pointerType: 'touch', bubbles: true}));
        }""")
        pg.wait_for_timeout(200)
        mid = pg.evaluate("() => window.__btn.state()")
        pg.wait_for_timeout(150)
        send(cdp, 'touchEnd')
        pg.wait_for_timeout(250)
        s3 = pg.evaluate("() => window.__btn.state()")
        print('   둘째 손가락 뗀 직후 pressed=%s · 첫 음 hold=%s q=%s' %
              (mid['pressed'], s3['notes'][0]['hold'], s3['notes'][0]['q']))
        if mid['pressed'] is not True:
            fails.append('둘째 손가락 떨어짐에 첫 손가락 눌림이 풀림')
        if s3['notes'][0]['hold'] != 'ok':
            fails.append('멀티터치 → %s' % s3['notes'][0])

        b.close()
    print('\n결과:', '모두 통과' if not fails else '실패 %d' % len(fails))
    for f in fails:
        print('  실패:', f)
    return 1 if fails else 0

if __name__ == '__main__':
    sys.exit(main())
