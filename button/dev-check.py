#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""빠른 확인용: 화면 크기별 겹침·넘침 수치 + 스크린샷"""
import os, sys, json
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'file:///workspace/work/beat-game-web/button/index.html')
CHROME = os.environ.get('CHROME', '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libroot/usr/lib/x86_64-linux-gnu:/workspace/.libroot/lib/x86_64-linux-gnu')

MEASURE = r"""
() => {
  const out = {vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight};
  const r = el => { const b = el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),r:Math.round(b.right),b:Math.round(b.bottom)}; };
  const q = s => document.querySelector(s);
  out.boxes = {};
  ['.topbar','.scorebox','.padzone','#status','#bigBtn','.footline','#scoreInner','.songrow','.setrow'].forEach(s=>{ const el=q(s); if(el) out.boxes[s]=r(el); });
  out.svg = [...document.querySelectorAll('#scoreInner svg')].map(s=>r(s));
  out.btnRound = (()=>{const b=r(q('#bigBtn')); return b.w;})();
  out.statusText = q('#status').textContent;
  out.face = q('#face').textContent + ' / ' + q('#faceSub').textContent;
  // 글자 잘림 검사
  out.clip = [];
  document.querySelectorAll('.wrap *').forEach(el=>{
    if (!el.offsetParent) return;
    const cs = getComputedStyle(el);
    if (cs.overflow === 'visible' && (el.scrollWidth > el.clientWidth+5 || el.scrollHeight > el.clientHeight+5) && el.children.length === 0 && el.textContent.trim()) out.clip.push({t: el.textContent.trim().slice(0,18), sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight});
  });
  return out;
}
"""

def run(w, h, zoom, shot=None, tag=''):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--force-color-profile=srgb'])
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2)
        errs = []
        pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.goto(BASE)
        pg.wait_for_timeout(400)
        if zoom != 1:
            pg.evaluate("""(z)=>{document.querySelectorAll('body *:not(svg):not(svg *)').forEach(el=>{
                if(el.dataset.z) return; const fs=parseFloat(getComputedStyle(el).fontSize);
                if(fs){el.style.fontSize=(fs*z).toFixed(1)+'px'; el.dataset.z='1';}}); window.dispatchEvent(new Event('resize'));}""", zoom)
            pg.wait_for_timeout(300)
        m = pg.evaluate(MEASURE)
        print('== %s %dx%d zoom %.2f' % (tag, w, h, zoom))
        print(json.dumps(m, ensure_ascii=False))
        if errs: print('ERRS:', errs)
        if shot:
            pg.screenshot(path=shot)
            print('shot', shot)
        b.close()

if __name__ == '__main__':
    w = int(sys.argv[1]) if len(sys.argv) > 1 else 360
    h = int(sys.argv[2]) if len(sys.argv) > 2 else 740
    z = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
    shot = sys.argv[4] if len(sys.argv) > 4 else None
    run(w, h, z, shot, tag='%dx%d' % (w, h))
