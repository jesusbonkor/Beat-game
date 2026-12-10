#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""시범판 화면 사진 찍기 (button/shots/)"""
import os
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'file:///workspace/work/beat-game-web/button/index.html')
CHROME = os.environ.get('CHROME', '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libroot/usr/lib/x86_64-linux-gnu:/workspace/.libroot/lib/x86_64-linux-gnu')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')

HELP = r"""
const B = window.__btn;
const go = (ms) => { const d = ms - B.now(); if (d > 0) B.advance(d); };
"""

def pg_new(b, w=360, h=740, zoom=1.0):
    pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2)
    pg.goto(BASE)
    pg.wait_for_timeout(350)
    if zoom != 1:
        pg.evaluate("""(z)=>{document.querySelectorAll('body *:not(svg):not(svg *)').forEach(el=>{
            const fs=parseFloat(getComputedStyle(el).fontSize);
            if(fs){el.style.fontSize=(fs*z).toFixed(1)+'px';}});}""", zoom)
        pg.wait_for_timeout(200)
    return pg

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME)

        # ① 시작 전
        pg = pg_new(b)
        pg.screenshot(path=os.path.join(OUT, '01-start.png'))
        pg.close()

        # ② 예비박 (4·3·2·1)
        pg = pg_new(b)
        pg.evaluate("() => { const B = window.__btn; B.test(true); B.select(0); B.start(); B.advance(2300); }")
        pg.screenshot(path=os.path.join(OUT, '02-count.png'))
        pg.close()

        # ③ 3과 · 두 박 음을 꾹 누르는 중 (게이지가 차오름)
        pg = pg_new(b)
        pg.evaluate("() => { const B = window.__btn; B.test(true); B.select(1); B.start(); }")
        pg.evaluate("() => { %s go(2000); B.press(); go(2950); B.release(); go(3000); B.press(); go(3950); B.release(); go(4000); B.press(); B.advance(1450); }" % HELP)
        pg.screenshot(path=os.path.join(OUT, '03-hold.png'))
        print('hold:', pg.evaluate("() => window.__btn.state()['status']"))
        pg.close()

        # ④ 쉼표 — 손 떼고 쉬는 순간 (1과)
        pg = pg_new(b)
        pg.evaluate("() => { const B = window.__btn; B.test(true); B.select(0); B.start(); }")
        pg.evaluate("() => { %s go(0); B.press(); go(950); B.release(); go(1000); B.press(); go(1950); B.release(); go(2000); B.press(); go(2950); B.release(); go(3400); }" % HELP)
        pg.wait_for_timeout(1300)                       # 말풍선·이펙트가 지나간 뒤
        pg.evaluate("() => window.__btn.advance(0)")
        pg.wait_for_timeout(120)
        pg.screenshot(path=os.path.join(OUT, '04-rest.png'))
        print('rest:', pg.evaluate("() => window.__btn.state()['status']"),
              pg.evaluate("() => window.__btn.state()['faceKind']"))
        pg.close()

        # ⑤ 결과 (완벽 연주)
        pg = pg_new(b)
        pg.evaluate("""() => {
          const B = window.__btn;
          B.test(true); B.select(0); B.start();
          const go = (ms) => { const d = ms - B.now(); if (d > 0) B.advance(d); };
          go(0);
          for (const n of B.state().notes) {
            go(n.on); B.press(); go(n.end); B.release(); B.advance(10);
          }
          go(8700);
        }""")
        pg.wait_for_timeout(120)
        pg.screenshot(path=os.path.join(OUT, '05-result.png'))
        print('result:', pg.evaluate("() => window.__btn.state()['result']"))
        pg.close()

        # ⑥ 11과 오선 멜로디 (4마디)
        pg = pg_new(b)
        pg.evaluate("() => { const B = window.__btn; B.test(true); B.select(3); B.start(); }")
        pg.evaluate("() => window.__btn.select(3)")
        pg.wait_for_timeout(250)
        pg.screenshot(path=os.path.join(OUT, '06-melody.png'))
        pg.close()

        # ⑦ 가로 화면 (760×360)
        pg = pg_new(b, 760, 360)
        pg.evaluate("() => { const B = window.__btn; B.test(true); B.select(1); B.start(); }")
        pg.evaluate("() => { %s go(2000); B.press(); go(2950); B.release(); go(3000); B.press(); go(3950); B.release(); go(4000); B.press(); B.advance(900); }" % HELP)
        pg.screenshot(path=os.path.join(OUT, '07-landscape.png'))
        pg.close()

        # ⑧ 글자 1.45배
        pg = pg_new(b, zoom=1.45)
        pg.screenshot(path=os.path.join(OUT, '08-bigtext.png'))
        pg.close()

        b.close()

if __name__ == '__main__':
    main()
