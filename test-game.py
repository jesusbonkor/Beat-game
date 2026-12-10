#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""『박자에 원수갚기』 스테이지 리듬 게임 — 자동 검사

A. 데이터      : 6부 21과 · 연습 139 · 응용곡 42 가 그대로 실렸는가
B. 악보 조판   : 21과 전수 — 마디줄·음표·박자표 겹침, 꼬리·쉼표 글리프,
                 박자 숫자·구음 글자 겹침, 악보 밖 넘침 (0건이어야 함)
C. 레이아웃    : 360×740(글자 1.45배) · 280×480(1.45배) · 760×360 · 1280×800
                 — 화면 밖 넘침·글자 잘림·단추 겹침·아래로 잘림 0건
D. 게임 진행   : 퀴즈(정답/오답/다음) → 4박 예비 카운트 → 북 두드리기(포인터·
                 스페이스바·PERFECT/GOOD/MISS·콤보) → 결과 화면(별·정확도)
E. 저장·복원   : localStorage 에 별·최고 점수·클리어 저장, 새로고침 뒤 복원
F. 설정        : 속도(60/72/84) 반영, 소리 ON/OFF 저장

실행:  python3 test-game.py            (file:// 로)
      BASE=https://… python3 test-game.py   (라이브 주소로)
"""
import os, sys, json, time, math
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'file:///workspace/work/beat-game-web/index.html')
CHROME = os.environ.get('CHROME', '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libroot/usr/lib/x86_64-linux-gnu:/workspace/.libroot/lib/x86_64-linux-gnu')

fails, notes = [], []
def check(tag, ok, msg=''):
    line = ('OK  ' if ok else '!!  ') + '[%s] %s' % (tag, msg)
    notes.append(line)
    print(line, flush=True)
    if not ok: fails.append('%s: %s' % (tag, msg))

def zoom_once(pg, z):
    if z == 1: return
    pg.evaluate("""(z)=>{document.querySelectorAll('body *:not(svg):not(svg *)').forEach(el=>{
        if(el.dataset.z) return;
        const fs=parseFloat(getComputedStyle(el).fontSize);
        if(fs){el.style.fontSize=(fs*z).toFixed(1)+'px'; el.dataset.z='1';}
      });}""", z)

# ─────────────────────────── JS 검사식 ───────────────────────────
ENGRAVE = r"""
() => {
  const out=[];
  const R=el=>el.getBoundingClientRect();
  document.querySelectorAll('.engrave svg').forEach((svg,si)=>{
    const sb=svg.getBoundingClientRect(); const sc=sb.width/(svg.viewBox.baseVal.width||1);
    const rel=r=>({x:(r.x-sb.x)/sc,y:(r.y-sb.y)/sc,w:r.width/sc,h:r.height/sc});
    const beats=[...svg.querySelectorAll('g.beat')].map(g=>{
      let box=null;
      [...g.children].forEach(ch=>{ if(ch.classList.contains('band'))return;
        const r=rel(ch.getBoundingClientRect()); if(r.w<=0&&r.h<=0)return;
        if(!box) box={x:r.x,y:r.y,r:r.x+r.w,b:r.y+r.h};
        else {box.x=Math.min(box.x,r.x);box.y=Math.min(box.y,r.y);box.r=Math.max(box.r,r.x+r.w);box.b=Math.max(box.b,r.y+r.h);} });
      return {el:g,i:g.dataset.i,d:+g.dataset.d,box:box,rest:!!g.querySelector('.rest,.rest-h')};
    });
    const bars=[...svg.querySelectorAll('.sf-bar,.sf-bar-thick')].map(l=>{const r=rel(R(l));return {x:r.x+r.w/2,y0:r.y,y1:r.y+r.h};});
    const vw=svg.viewBox.baseVal.width, vh=svg.viewBox.baseVal.height;
    beats.forEach(b=>{ if(!b.box) return;
      bars.forEach(bar=>{ if(b.box.b<bar.y0-0.2||b.box.y>bar.y1+0.2) return;
        if(bar.x>b.box.x-2 && bar.x<b.box.r+2) out.push({k:'bar-note',svg:si,i:b.i}); });
    });
    for(let i=0;i<beats.length;i++) for(let j=i+1;j<beats.length;j++){
      const a=beats[i].box,c=beats[j].box; if(!a||!c)continue;
      if(a.x<c.r-0.8&&c.x<a.r-0.8&&a.y<c.b-0.8&&c.y<a.b-0.8) out.push({k:'note-note',svg:si,i:beats[i].i,j:beats[j].i});
    }
    const sorted=beats.filter(b=>b.box).sort((a,c)=>a.box.x-c.box.x);
    const first=sorted[0];
    if(first){
      [...svg.querySelectorAll('.sf-time')].forEach(t=>{ const r=rel(R(t));
        if(r.x<first.box.r&&r.x+r.w>first.box.x&&r.y<first.box.b&&r.y+r.h>first.box.y) out.push({k:'time-note',svg:si}); });
      const clef=svg.querySelector('.sf-clef');
      if(clef){ const r=rel(R(clef)); if(r.x<first.box.r&&r.x+r.w>first.box.x) out.push({k:'clef-note',svg:si}); }
    }
    beats.forEach(b=>{ if(!b.box)return;
      if(b.box.x<-1||b.box.r>vw+1||b.box.y<-1||b.box.b>vh+1) out.push({k:'outside',svg:si,i:b.i}); });
    beats.forEach(b=>{ if(b.rest){ if(!b.el.querySelector('.rest,.rest-h')) out.push({k:'no-rest',svg:si,i:b.i}); return; }
      const d=Math.abs(b.d);
      const flagged=Math.abs(d-0.5)<0.02||Math.abs(d-0.25)<0.02||Math.abs(d-0.75)<0.02||Math.abs(d-1/3)<0.02;
      if(flagged&&!b.el.querySelector('.flag')&&svg.querySelectorAll('.beam').length===0) out.push({k:'no-flag',svg:si,i:b.i});
    });
    ['bnum','lyr'].forEach(cls=>{
      const ts=[...svg.querySelectorAll('text.'+cls)].map(t=>rel(R(t)));
      for(let i=0;i<ts.length;i++) for(let j=i+1;j<ts.length;j++){
        const a=ts[i],c=ts[j];
        if(a.x<c.x+c.w-1.5&&c.x<a.x+a.w-1.5&&a.y<c.y+c.h-1.5&&c.y<a.y+a.h-1.5) out.push({k:'label-overlap',svg:si,cls:cls});
      }
    });
  });
  return out;
}"""

LAYOUT = r"""
() => {
  const out={hOver:[],offSide:[],clip:[],overlap:[],small:[],vOver:[]};
  const W=document.documentElement.clientWidth;
  if(document.documentElement.scrollWidth>W+1) out.hOver.push([document.documentElement.scrollWidth,W]);
  const scr=[...document.querySelectorAll('.screen')].find(s=>!s.hidden);
  if(!scr) return out;
  if(getComputedStyle(scr).overflowY==='hidden'&&scr.scrollHeight>scr.clientHeight+1) out.vOver.push([scr.id,scr.scrollHeight,scr.clientHeight]);
  const vis=(el)=>{
    const r=el.getBoundingClientRect(); let x0=r.left,y0=r.top,x1=r.right,y1=r.bottom;
    let p=el.parentElement;
    while(p&&p!==document.body){ const st=getComputedStyle(p);
      if(/hidden|auto|scroll/.test(st.overflowY+st.overflowX)){ const pr=p.getBoundingClientRect();
        x0=Math.max(x0,pr.left);y0=Math.max(y0,pr.top);x1=Math.min(x1,pr.right);y1=Math.min(y1,pr.bottom);} p=p.parentElement; }
    return {left:x0,top:y0,right:x1,bottom:y1,width:Math.max(0,x1-x0),height:Math.max(0,y1-y0)};
  };
  [...scr.querySelectorAll('*')].forEach(el=>{
    if(el.closest('svg')) return;
    const st=getComputedStyle(el);
    if(st.display==='none'||st.visibility==='hidden'||+st.opacity===0) return;
    const r=el.getBoundingClientRect(); if(r.width<1||r.height<1) return;
    if(r.left<-1||r.right>W+1) out.offSide.push([el.tagName+'.'+el.className,Math.round(r.left),Math.round(r.right)]);
    if(el.children.length===0&&el.textContent.trim()&&(st.overflow==='hidden'||st.textOverflow==='ellipsis')){
      if(el.scrollWidth>el.clientWidth+1) out.clip.push([el.tagName+'.'+el.className,el.textContent.trim().slice(0,18),el.scrollWidth,el.clientWidth]);
    }
  });
  const btns=[...scr.querySelectorAll('button')].filter(b=>{
    const st=getComputedStyle(b); return st.display!=='none'&&st.visibility!=='hidden'&&vis(b).width>1;
  }).map(b=>({el:b,r:vis(b),t:(b.textContent||'').trim().slice(0,12)}));
  for(let i=0;i<btns.length;i++) for(let j=i+1;j<btns.length;j++){
    const a=btns[i].r,c=btns[j].r;
    const ox=Math.min(a.right,c.right)-Math.max(a.left,c.left);
    const oy=Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top);
    if(ox>2&&oy>2&&!btns[i].el.contains(btns[j].el)&&!btns[j].el.contains(btns[i].el))
      out.overlap.push([btns[i].t,btns[j].t,Math.round(ox),Math.round(oy)]);
  }
  btns.forEach(b=>{ const r=b.el.getBoundingClientRect(); if(r.height<24||r.width<24) out.small.push([b.t,Math.round(r.width),Math.round(r.height)]); });
  if(scr.id==='scrTap'){ const pr=document.getElementById('tpPad').getBoundingClientRect();
    if(pr.bottom>window.innerHeight+1||pr.top<0) out.vOver.push(['pad',Math.round(pr.top),Math.round(pr.bottom)]); }
  return out;
}"""

def finish_lesson(pg):
    """지금 두드리기 중인 곡을 정확히 두드려 끝내고, 다음 곡/결과로 넘어간다"""
    for _ in range(4):
        if pg.evaluate('window.__game.mode()') != 'tap': return
        t = pg.evaluate('window.__game.tap()')
        for o in t['onsets']:
            if not o['judged']:
                pg.evaluate('window.__game.tapAt(%d)' % (o['ms'] + 20))
        pg.evaluate('window.__game.skip(60)')
        pg.wait_for_timeout(1500)

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required'])

        pg = b.new_page(viewport={'width': 360, 'height': 740})
        js_err = []
        pg.on('pageerror', lambda e: js_err.append(str(e)))
        pg.goto(BASE); pg.wait_for_timeout(400)

        # ─────────── A. 데이터 ───────────
        if 'A' in ONLY:
                    data = pg.evaluate("""() => {
                      const D = window.RB_DATA, kind = {};
                      let items = 0, stages = 0;
                      D.lessons.forEach(L => L.stages.forEach(st => { stages++; st.items.forEach(it => { items++; kind[it.kind] = (kind[it.kind]||0)+1; }); }));
                      return {parts: D.parts.length, lessons: D.lessons.length, stages: stages, items: items, kind: kind,
                              partLessons: D.parts.map(p => p.lessons.length), rows: document.querySelectorAll('.lv').length,
                              notes: D.lessons.reduce((s,L)=>s+L.stages.reduce((a,st)=>a+st.items.reduce((n,it)=>n+it.measures.reduce((q,m)=>q+m.length,0),0),0),0)};
                    }""")
                    check('A1', data['parts'] == 6 and data['lessons'] == 21, '부 %d · 과 %d' % (data['parts'], data['lessons']))
                    check('A2', data['kind'].get('ex') == 139 and data['kind'].get('song') == 42,
                          '연습 %s · 응용곡 %s (합 %d)' % (data['kind'].get('ex'), data['kind'].get('song'), data['items']))
                    check('A3', data['rows'] == 21, '스테이지 단추 %d개' % data['rows'])
                    check('A4', data['notes'] > 3000, '음표·쉼표 %d개' % data['notes'])
                    check('A5', not js_err, '첫 화면 JS 오류 %d' % len(js_err))
        # ─────────── B. 조판 (21과 전수) ───────────
        if 'B' in ONLY:
                    bad = []
                    for no in range(1, 22):
                        pg.evaluate('window.__game.startQuiz(%d)' % no); pg.wait_for_timeout(150)
                        q = pg.evaluate('window.__game.quiz()')
                        n = pg.evaluate("()=>document.querySelectorAll('.opt .optscore svg').length")
                        check('B%d-q' % no, n == 3 and q['n'] >= 2, '%d문제 · 보기 %d개' % (q['n'], n))
                        pg.evaluate("()=>document.querySelectorAll('.opt .optscore svg').forEach(s=>s.classList.add('engrave'))")
                        v = pg.evaluate(ENGRAVE)
                        bad += [['quiz', no] + list(x.values()) for x in v]
                        dup = pg.evaluate("""()=>{
                          const sig=svg=>[...svg.querySelectorAll('g.beat')].map(g=>g.dataset.d+(g.querySelector('.rest,.rest-h')?'r':'n')).join(',');
                          const s=[...document.querySelectorAll('.opt .optscore svg')].map(sig);
                          return s.length-new Set(s).size;
                        }""")
                        if dup: bad.append(['quiz-dup', no, dup])
                        pg.evaluate('window.__game.startTap(%d)' % no); pg.wait_for_timeout(800)
                        t = pg.evaluate('window.__game.tap()')
                        if not t['onsets']: bad.append(['tap-no-note', no])
                        if t['svgs'] < 1: bad.append(['tap-no-score', no])
                        pg.evaluate("()=>document.querySelectorAll('#tpScoreInner svg').forEach(s=>s.classList.add('engrave'))")
                        bad += [['tap', no] + list(x.values()) for x in pg.evaluate(ENGRAVE)]
                        pg.evaluate('window.__game.skip(60)'); pg.wait_for_timeout(1200)
                        pg.evaluate("()=>{document.getElementById('tpBack').click();}"); pg.wait_for_timeout(100)
                    check('B-all', len(bad) == 0, '조판 위반 %d건 %s' % (len(bad), json.dumps(bad[:4], ensure_ascii=False)))
        # ─────────── C. 레이아웃 ───────────
        if 'C' in ONLY:
                VIEWS = [(360, 740, 1), (360, 740, 1.45), (280, 480, 1), (280, 480, 1.45), (760, 360, 1), (1280, 800, 1)]
                pick = [int(x) for x in os.environ.get('VIEWS', '0,1,2,3,4,5').split(',')]
                for (W, H, Z) in [VIEWS[i] for i in pick]:
                        ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=2, is_mobile=W < 800, has_touch=W < 800)
                        g2 = ctx.new_page()
                        tag = '%dx%d%s' % (W, H, ('z%.2f' % Z) if Z != 1 else '')
                        errs = []
                        g2.on('pageerror', lambda e: errs.append(str(e)))
                        g2.goto(BASE); g2.evaluate("()=>localStorage.clear()"); g2.reload(); g2.wait_for_timeout(300)
                        zoom_once(g2, Z)
                        bad2 = []
                        def scan(name):
                            r = g2.evaluate(LAYOUT)
                            for k, v in r.items():
                                if v: bad2.append([name, k, v[:3]])
                        scan('map')
                        g2.click('.lv[data-lv="1"]'); g2.wait_for_timeout(150); zoom_once(g2, Z)
                        scan('start')
                        g2.click('#stGo'); g2.wait_for_timeout(350); zoom_once(g2, Z)
                        scan('quiz')
                        q = g2.evaluate('window.__game.quiz()')
                        g2.evaluate('window.__game.answer(%d)' % q['answer']); g2.wait_for_timeout(200); zoom_once(g2, Z)
                        scan('quiz-feedback')
                        g2.evaluate('window.__game.next()'); g2.wait_for_timeout(100)
                        g2.evaluate('window.__game.next()'); g2.wait_for_timeout(100)
                        g2.evaluate('window.__game.next()'); g2.wait_for_timeout(1400); zoom_once(g2, Z)
                        scan('tap')
                        finish_lesson(g2); g2.wait_for_timeout(500); zoom_once(g2, Z)
                        scan('result')
                        check('C-' + tag, not bad2 and not errs, '위반 %d건 %s %s' % (len(bad2), json.dumps(bad2[:3], ensure_ascii=False), errs[:1]))
                        ctx.close()
        # ─────────── D. 게임 진행 ───────────
        if 'D' in ONLY:
                    pg = b.new_page(viewport={'width': 360, 'height': 740}, device_scale_factor=2, has_touch=True)
                    errs = []
                    pg.on('pageerror', lambda e: errs.append(str(e)))
                    pg.goto(BASE); pg.evaluate("()=>localStorage.clear()"); pg.reload(); pg.wait_for_timeout(300)
                    pg.click('.lv[data-lv="3"]'); pg.wait_for_timeout(200)
                    check('D1', pg.evaluate('window.__game.mode()') == 'start', '과 시작 화면')
                    pg.click('#stGo'); pg.wait_for_timeout(350)
                    q = pg.evaluate('window.__game.quiz()')
                    check('D2', q['n'] == 3 and q['opts'] == 3, '퀴즈 %d문제 · 보기 3' % q['n'])
                    check('D3', pg.evaluate("()=>!!document.querySelector('#qzOpts .opt .optscore svg')"), '보기마다 악보 그림')
                    # 오답 → 정답 표시·해설
                    wrong = (q['answer'] + 1) % 3
                    pg.click('.opt[data-opt="%d"]' % wrong); pg.wait_for_timeout(250)
                    fb = pg.evaluate("""()=>{const f=document.querySelector('.qzfb'); const r=document.querySelector('.opt.right'); const w=document.querySelector('.opt.wrong');
                      return {fb: !!f, txt: f?f.textContent.trim().slice(0,40):'', right: !!r, wrong: !!w, next: !document.getElementById('qzNext').hidden};}""")
                    check('D4', fb['fb'] and fb['right'] and fb['wrong'] and fb['next'], '오답 피드백: %s' % fb['txt'])
                    # 구음 보기
                    pg.click('#qzSay'); pg.wait_for_timeout(150)
                    check('D5', pg.evaluate("()=>!document.getElementById('qzSayBox').hidden && document.getElementById('qzSayBox').textContent.length>4"), '구음 보기')
                    # 정답 → 점수
                    pg.click('#qzNext'); pg.wait_for_timeout(250)
                    q = pg.evaluate('window.__game.quiz()')
                    pg.click('.opt[data-opt="%d"]' % q['answer']); pg.wait_for_timeout(250)
                    sc = pg.evaluate("()=>document.getElementById('qzScore').textContent")
                    check('D6', sc.startswith('100'), '정답 100점 (%s)' % sc)
                    pg.click('#qzNext'); pg.wait_for_timeout(200)
                    q = pg.evaluate('window.__game.quiz()')
                    pg.click('.opt[data-opt="%d"]' % q['answer']); pg.wait_for_timeout(200)
                    pg.click('#qzNext'); pg.wait_for_timeout(1400)
                    check('D7', pg.evaluate('window.__game.mode()') == 'tap', '퀴즈 → 두드리기')
                    # 4박 예비 카운트
                    cnt = pg.evaluate("""()=>{const c=document.getElementById('tpCount'); return {hidden:c.hidden, n:document.getElementById('tpCountN').textContent};}""")
                    check('D8', (not cnt['hidden']) and cnt['n'] in ('4','3','2','1'), '예비 카운트 %s' % cnt['n'])
                    check('D9', pg.evaluate("()=>document.querySelectorAll('#tpBeats i').length") == 4, '4박 표시')
                    check('D10', pg.evaluate("()=>document.querySelectorAll('#tpScoreInner svg').length") >= 1, '악보 단 그려짐')
                    # 카운트가 끝나면 연주 시작
                    pg.wait_for_timeout(4200)
                    t = pg.evaluate('window.__game.tap()')
                    check('D11', t['running'] and t['t'] >= 0 and t['nShow'] == min(2, t['systems']), '연주 시작 t=%dms · 단 %d개 중 %d개' % (t['t'], t['systems'], t['nShow']))
                    # 쉼표 자리에는 점수가 안 붙는다
                    before = pg.evaluate('window.__game.tap()')
                    first_ms = before['onsets'][0]['ms']
                    pg.evaluate('window.__game.tapAt(%d)' % (first_ms + 400)); pg.wait_for_timeout(80)
                    after = pg.evaluate('window.__game.tap()')
                    check('D12', after['score'] == before['score'], '쉼표/빗나간 두드림은 점수 0 (%d→%d)' % (before['score'], after['score']))
                    # 포인터로 북 두드리기 (다음 음표에 맞춰)
                    t = pg.evaluate('window.__game.tap()')
                    nxt = next((o['ms'] for o in t['onsets'] if not o['judged']), None)
                    if nxt is not None:
                        wait = max(0, (nxt - t['t'] - 30) / 1000.0)
                        pg.wait_for_timeout(int(wait * 1000))
                        pg.click('#tpPad')
                        pg.wait_for_timeout(120)
                    t2 = pg.evaluate('window.__game.tap()')
                    check('D13', t2['perfect'] + t2['good'] >= 1, '북 두드림 판정 P%d G%d' % (t2['perfect'], t2['good']))
                    check('D14', pg.evaluate("()=>document.querySelectorAll('g.beat.hit-perfect,g.beat.hit-good').length") >= 1, '음표 색 피드백')
                    # 스페이스바
                    p0 = pg.evaluate('window.__game.tap()')
                    nxt = next((o['ms'] for o in p0['onsets'] if not o['judged']), None)
                    if nxt is not None:
                        wait = max(0, (nxt - p0['t'] - 25) / 1000.0)
                        pg.wait_for_timeout(int(wait * 1000))
                        pg.keyboard.press('Space')
                        pg.wait_for_timeout(120)
                    p1 = pg.evaluate('window.__game.tap()')
                    check('D15', p1['perfect'] + p1['good'] > t2['perfect'] + t2['good'], '스페이스바 판정 (P%d G%d)' % (p1['perfect'], p1['good']))
                    # 콤보
                    check('D16', p1['combo'] >= 1 and p1['maxCombo'] >= 1, '콤보 %d / 최대 %d' % (p1['combo'], p1['maxCombo']))
                    # 결과 화면
                    finish_lesson(pg); pg.wait_for_timeout(600)
                    check('D17', pg.evaluate('window.__game.mode()') == 'result', '결과 화면 진입')
                    res = pg.evaluate("""()=>{const q=s=>document.querySelector(s).textContent.trim();
                      return {stars:q('#rsStars'), score:q('#rsScore'), acc:q('#rsAcc'), p:q('#rsPerfect'), g:q('#rsGood'), m:q('#rsMiss'), c:q('#rsCombo'),
                              quiz:q('#rsQuiz'), best:q('#rsBest'), btns:[...document.querySelectorAll('.resbtns .btn')].filter(b=>!b.hidden).map(b=>b.textContent.trim())};}""")
                    check('D18', ('★' in res['stars']) and len(res['stars']) == 3, '별 %s' % res['stars'])
                    check('D19', int(res['score'].replace(',', '')) > 0 and res['acc'].endswith('%'), '총점 %s · 정확도 %s' % (res['score'], res['acc']))
                    check('D20', int(res['p']) >= 2, 'PERFECT %s · GOOD %s · MISS %s · 최대 콤보 %s' % (res['p'], res['g'], res['m'], res['c']))
                    check('D21', len(res['btns']) == 3, '결과 단추 %s' % res['btns'])
                    check('D22', not errs, 'JS 오류 %d' % len(errs))
        # ─────────── E. 저장·복원 ───────────
        if 'E' in ONLY:
                    st = pg.evaluate('()=>JSON.parse(localStorage.getItem("beatGame21.v1"))')
                    check('E1', st['stars'].get('3', 0) >= 1 and st['best'].get('3', 0) > 0 and st['cleared'].get('3'), '저장 %s' % json.dumps(st, ensure_ascii=False))
                    pg.click('#rsMap'); pg.wait_for_timeout(250)
                    row = pg.evaluate("""()=>{const b=document.querySelector('.lv[data-lv="3"]');
                      return {stars:b.querySelector('.lvstars').textContent, best:b.querySelector('.lvbest').textContent, cleared:b.dataset.cleared, total:document.getElementById('totalStars').textContent};}""")
                    check('E2', '★' in row['stars'] and row['cleared'] == '1' and '최고' in row['best'], '목록 표시 %s · %s · %s' % (row['stars'], row['best'], row['total']))
                    pg.reload(); pg.wait_for_timeout(400)
                    row2 = pg.evaluate("""()=>{const b=document.querySelector('.lv[data-lv="3"]'); return b.querySelector('.lvstars').textContent + '|' + b.querySelector('.lvbest').textContent;}""")
                    check('E3', row2 == row['stars'] + '|' + row['best'], '새로고침 복원 %s' % row2)
                    # 다시 도전 · 다음 과
                    pg.click('.lv[data-lv="3"]'); pg.wait_for_timeout(150)
                    check('E4', '다시 도전' in pg.evaluate("()=>document.getElementById('stGo').textContent"), '다시 도전 표시')
                    pg.evaluate('window.__game.startQuiz(3)'); pg.wait_for_timeout(150)
                    check('E5', pg.evaluate('window.__game.quiz()')['score'] == 0, '재도전 점수 초기화')
        # ─────────── F. 설정 ───────────
        if 'F' in ONLY:
                    pg.click('#qzBack'); pg.wait_for_timeout(150)
                    pg.click('.lv[data-lv="1"]'); pg.wait_for_timeout(100)
                    pg.evaluate('window.__game.startQuiz(1)'); pg.wait_for_timeout(100)
                    for _ in range(3):
                        pg.evaluate('window.__game.answer(0)'); pg.evaluate('window.__game.next()'); pg.wait_for_timeout(80)
                    pg.wait_for_timeout(900)
                    base_ms = pg.evaluate('window.__game.tap()')['onsets'][1]['ms']
                    pg.click('#tpBack'); pg.wait_for_timeout(150)
                    pg.click('.segbtn[data-bpm="84"]'); pg.wait_for_timeout(80)
                    pg.evaluate('window.__game.startTap(1)'); pg.wait_for_timeout(900)
                    fast_ms = pg.evaluate('window.__game.tap()')['onsets'][1]['ms']
                    check('F1', fast_ms < base_ms * 0.8, '속도 84 가 60 보다 빠름 (%dms → %dms)' % (base_ms, fast_ms))
                    check('F2', pg.evaluate("()=>document.querySelector('.segbtn[data-bpm=\\'84\\']').classList.contains('on')"), '속도 단추 표시')
                    pg.click('#tpBack'); pg.wait_for_timeout(100)
                    pg.click('#soundBtn'); pg.wait_for_timeout(100)
                    s1 = pg.evaluate('()=>({t:document.getElementById("soundBtn").textContent, p:document.getElementById("soundBtn").getAttribute("aria-pressed")})')
                    pg.reload(); pg.wait_for_timeout(300)
                    s2 = pg.evaluate('()=>({t:document.getElementById("soundBtn").textContent, p:document.getElementById("soundBtn").getAttribute("aria-pressed"), bpm:JSON.parse(localStorage.getItem("beatGame21.v1")).bpm})')
                    check('F3', s1['p'] == s2['p'] and s2['bpm'] == 84, '소리·속도 저장 %s / %s' % (s1, s2))
                    # 기록 지우기 (두 번 눌러 확인)
                    pg.click('#resetBtn'); pg.wait_for_timeout(100)
                    t1 = pg.evaluate("()=>document.getElementById('resetBtn').textContent")
                    pg.click('#resetBtn'); pg.wait_for_timeout(150)
                    t2 = pg.evaluate("()=>({btn:document.getElementById('resetBtn').textContent, stars:document.getElementById('totalStars').textContent})")
                    check('F4', '정말' in t1 and '0/63' in t2['stars'], '기록 지우기 %s / %s' % (t1, t2['stars']))

        b.close()

    print('\n검사 %d개 · 실패 %d개' % (len(notes), len(fails)))
    if fails:
        for f in fails: print('  ✗', f)
        sys.exit(1)

ONLY = os.environ.get('ONLY','ABCDEF')
main()
