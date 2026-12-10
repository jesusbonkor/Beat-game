/* ══════════════════════════════════════════════════════════
   박자에 원수갚기 · 악보 그리기
   - 단선 리듬보 / 오선 멜로디 — 한 시스템 = 한두 마디
   - 4분·2분·온음·점4분·점2분·8분·점8분·16분, 셋잇단(8분·4분), 갖가지 쉼표
   - 마디줄은 단선에서는 그은 줄 가운데에 걸치고,
     마디줄·겹세로줄과 음표(머리·기둥·점·갈고리·쉼표)는 절대 겹치지 않는다
   ══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var W = 360;
  var VB = 360;
  var REST_D = 'M2.6 -14.6L5 -10L-2.6 -4.4L5.2 0.6L-2.8 5.6L2.6 10.2C4.4 11.8 3.6 14.2 -0.8 14.8';
  var CLEF = 'm12.049 3.5296c0.305 3.1263-2.019 5.6563-4.0772 7.7014-0.9349 0.897-0.155 0.148-0.6437 0.594-0.1022-0.479-0.2986-1.731-0.2802-2.11 0.1304-2.6939 2.3198-6.5875 4.2381-8.0236 0.309 0.5767 0.563 0.6231 0.763 1.8382zm0.651 16.142c-1.232-0.906-2.85-1.144-4.3336-0.885-0.1913-1.255-0.3827-2.51-0.574-3.764 2.3506-2.329 4.9066-5.0322 5.0406-8.5394 0.059-2.232-0.276-4.6714-1.678-6.4836-1.7004 0.12823-2.8995 2.156-3.8019 3.4165-1.4889 2.6705-1.1414 5.9169-0.57 8.7965-0.8094 0.952-1.9296 1.743-2.7274 2.734-2.3561 2.308-4.4085 5.43-4.0046 8.878 0.18332 3.334 2.5894 6.434 5.8702 7.227 1.2457 0.315 2.5639 0.346 3.8241 0.099 0.2199 2.25 1.0266 4.629 0.0925 6.813-0.7007 1.598-2.7875 3.004-4.3325 2.192-0.5994-0.316-0.1137-0.051-0.478-0.252 1.0698-0.257 1.9996-1.036 2.26-1.565 0.8378-1.464-0.3998-3.639-2.1554-3.358-2.262 0.046-3.1904 3.14-1.7356 4.685 1.3468 1.52 3.833 1.312 5.4301 0.318 1.8125-1.18 2.0395-3.544 1.8325-5.562-0.07-0.678-0.403-2.67-0.444-3.387 0.697-0.249 0.209-0.059 1.193-0.449 2.66-1.053 4.357-4.259 3.594-7.122-0.318-1.469-1.044-2.914-2.302-3.792zm0.561 5.757c0.214 1.991-1.053 4.321-3.079 4.96-0.136-0.795-0.172-1.011-0.2626-1.475-0.4822-2.46-0.744-4.987-1.116-7.481 1.6246-0.168 3.4576 0.543 4.0226 2.184 0.244 0.577 0.343 1.197 0.435 1.812zm-5.1486 5.196c-2.5441 0.141-4.9995-1.595-5.6343-4.081-0.749-2.153-0.5283-4.63 0.8207-6.504 1.1151-1.702 2.6065-3.105 4.0286-4.543 0.183 1.127 0.366 2.254 0.549 3.382-2.9906 0.782-5.0046 4.725-3.215 7.451 0.5324 0.764 1.9765 2.223 2.7655 1.634-1.102-0.683-2.0033-1.859-1.8095-3.227-0.0821-1.282 1.3699-2.911 2.6513-3.198 0.4384 2.869 0.9413 6.073 1.3797 8.943-0.5054 0.1-1.0211 0.143-1.536 0.143z';

  var SOLFA = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' };
  var DIAT = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  var LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

  /* 마디줄·음표 사이 최소 여백 (SVG 단위) */
  var BAR_GAP = 5;        /* 마디줄 중심 → 악보 잉크 */
  var NOTE_GAP = 3;       /* 음표와 음표 사이 잉크 여백 */

  /* 기둥 길이 (음표 크기 s 의 배수) — 3.4 의 120% = 4.08.
     갈고리·빔도 같은 값을 기둥 끝으로 쓴다. */
  var STEM_MUL = 3.4 * 1.20;

  /* ── 음표 머리 치수 (오선 한 칸 s 의 배수) ──
     오선(5줄)에서는 머리 세로 높이가 한 칸(1.0 s)을 넘지 않아야
     칸에 놓인 음표가 위아래 오선 줄을 덮지 않는다. 서양악보 규격대로
     가로 1.22 s · 세로 0.95 s 의 통통한 타원이 되도록 잡았다(예전 0.775 s 는
     눈에 띄게 작았다). 돌린(-20°) 타원의 세로 지름 = 2·√((rx·sin)² + (ry·cos)²).
     단선 리듬보는 위아래에 줄이 없으므로 훨씬 크고 굵게 — 어르신이 멀리서도
     알아보도록 오선 머리보다 확실히 크게 잡는다. */
  var HEAD_S = { rx: 0.63, ry: 0.45 };     /* 오선: 가로 1.22 s · 세로 0.95 s */
  var HEAD_R = { rx: 0.88, ry: 0.58 };     /* 단선 리듬보: 가로 1.70 s · 세로 1.25 s */
  var HEAD_TILT = 20;      /* 기울기(도) — 오른쪽으로 살짝 기울인다 */
  var STEM_HW = 0.95;      /* 기둥 굵기 1.9 의 절반 (SVG 단위) */
  /* 2분음표 고리 두께 — 예전 0.16 은 안쪽 구멍이 머리 높이를 거의 다 먹어
     위아래 벽이 0.05 s(폰에서 0.4px)로 얇아져 머리가 보이지 않았다.
     0.22 s 로 두껍게 잡아 반음표 머리가 또렷한 고리로 보이게 한다. */
  var HOLE_T = 0.22;

  /* ── 점 (점음표·점쉼표) ──
     예전 점은 반지름 0.15 s(오선 1.1) 로 머리에 비해 너무 작아 눈에 띄지 않았다.
     머리 높이(오선 0.95 s · 단선 1.25 s)의 절반 남짓 되도록 키운다 —
     오선 지름 0.49 s · 단선 지름 0.64 s. 머리 오른쪽 끝에서 점 왼쪽 끝까지
     DOT_GAP 만큼 띄워 기둥·머리와 붙지 않게 한다. */
  var DOT_R = { staff: 0.245, rhythm: 0.32 };     /* 점 반지름 — s 의 배수 */
  var DOT_GAP = { staff: 0.20, rhythm: 0.22 };    /* 머리 끝 → 점 왼쪽 끝 */

  function geomOfType(type) { return type === 'staff' ? HEAD_S : HEAD_R; }
  function dotRadius(s, type) { return (type === 'staff' ? DOT_R.staff : DOT_R.rhythm) * s; }

  /* 음표 머리 오른쪽 끝에서 점 오른쪽 끝까지 거리 (중심 기준 가로 폭) */
  function dotRight(s, type) {
    var gap = type === 'staff' ? DOT_GAP.staff : DOT_GAP.rhythm;
    return headHalf(s, geomOfType(type)).w + gap * s + 2 * dotRadius(s, type);
  }

  /* 점의 세로 자리 — 오선은 점이 줄 위에 걸치지 않게
     줄에 놓인 음표는 위 칸으로 살짝 올리고, 칸에 놓인 음표는 그 칸에 그대로 둔다(표준 기보).
     단선 리듬보는 그은 줄 위로 올려 줄과 겹치지 않게 한다. */
  function dotDy(cy, top, s, isR) {
    if (isR) return -0.5 * s;
    var pos = (cy - top) / s;                 /* 0 = 맨 윗줄, 정수면 줄 위, .5 면 칸 */
    return Math.abs(pos - Math.round(pos)) < 0.05 ? -0.5 * s : 0;
  }

  /* 돌린 타원의 가로·세로 반지름 */
  function headHalf(s, G) {
    var a = -HEAD_TILT * Math.PI / 180;
    var c = Math.cos(a), sn = Math.sin(a);
    var rx = G.rx * s, ry = G.ry * s;
    return {
      w: Math.sqrt(rx * rx * c * c + ry * ry * sn * sn),
      h: Math.sqrt(rx * rx * sn * sn + ry * ry * c * c)
    };
  }

  /* 음표 머리에서 기둥이 붙는 x — 머리 오른쪽(위 기둥)·왼쪽(아래 기둥) 모서리 */
  function stemX(cx, up, s, G) {
    var off = headHalf(s, G).w - STEM_HW;
    return cx + (up ? off : -off);
  }

  /* 기둥이 머리에 닿는 y — 머리 테두리에서 시작해 안쪽으로 파고들지 않는다 */
  function headEdgeY(cy, up, s, dx, G) {
    var a = -HEAD_TILT * Math.PI / 180;
    var c = Math.cos(a), sn = Math.sin(a);
    var rx = G.rx * s, ry = G.ry * s;
    var P = 1 / (rx * rx), Q = 1 / (ry * ry);
    var A = P * sn * sn + Q * c * c;
    var B = 2 * dx * sn * c * (P - Q);
    var C = dx * dx * (P * c * c + Q * sn * sn) - 1;
    var disc = B * B - 4 * A * C;
    if (disc < 0) return 0;
    var sq = Math.sqrt(disc);
    var y1 = (-B - sq) / (2 * A), y2 = (-B + sq) / (2 * A);
    var y = up ? Math.min(y1, y2) : Math.max(y1, y2);
    return isNaN(y) ? 0 : y;
  }

  /* ── 음표값 분류 ──
     박 길이(d) 하나로 꼬리(갈고리) 수·빔 가능 여부·점·빈 머리를 정한다.
     · 8분(0.5)·점8분(0.75)·16분(0.25)·셋잇단 8분값(1/3)은 꼬리를 단다.
       빔에 묶이지 않은 채 홀로 있어도 꼬리가 보여야 8분음표로 읽힌다
       (점4분음표 뒤의 8분처럼 한 박에 혼자 있는 경우가 여기 해당).
     · 셋잇단 4분값(2/3)은 4분음표이므로 꼬리가 없다. 다만 한 박 안에서
       짧은 값과 이어지면 빔으로 묶는다(책의 '따-따' 표기).
     · 점4분(1.5)·점2분(3)·점8분(0.75)은 점을 찍는다. */
  function noteValue(d) {
    var v = { flags: 0, beam: false, dotted: false, hollow: false, whole: false, triplet: false };
    if (Math.abs(d - 0.25) < 0.02) { v.flags = 2; v.beam = true; }
    else if (Math.abs(d - 0.5) < 0.02) { v.flags = 1; v.beam = true; }
    else if (Math.abs(d - 0.75) < 0.02) { v.flags = 1; v.beam = true; v.dotted = true; }
    else if (Math.abs(d - 1 / 3) < 0.02) { v.flags = 1; v.beam = true; v.triplet = true; }
    else if (Math.abs(d - 2 / 3) < 0.02) { v.beam = true; v.triplet = true; }        /* 셋잇단 4분값 */
    else if (Math.abs(d - 4 / 3) < 0.02) { v.triplet = true; }                       /* 셋잇단 2분값 — 책과 같이 채운 머리 */
    else if (Math.abs(d - 1.5) < 0.02) { v.dotted = true; }                          /* 점4분음표 */
    else if (Math.abs(d - 3) < 0.02) { v.dotted = true; v.hollow = true; }            /* 점2분음표 */
    else if (Math.abs(d - 4) < 0.02) { v.whole = true; }
    else if (d >= 1.9 && d < 3.6) { v.hollow = true; }                                /* 2분음표 */
    return v;
  }
  /* 갈고리가 붙는 음표인가 */
  function isFlagged(d) { return noteValue(d).flags > 0; }

  function nameOf(step) {
    var a = 30 + step;
    return LET[((a % 7) + 7) % 7] + Math.floor(a / 7);
  }
  function solfaOf(step) { return SOLFA[nameOf(step)[0]]; }

  /* 박자 숫자 (1 2 3 4 · & · 트 · 렛 · 이 · 아) */
  function beatLabel(t, rest) {
    var base = Math.floor(t + 1e-6);
    var frac = +(t - base).toFixed(4);
    var num;
    if (Math.abs(frac) < 0.02) num = String(base + 1);
    else if (Math.abs(frac - 0.25) < 0.02) num = '이';
    else if (Math.abs(frac - 0.5) < 0.02) num = '&';
    else if (Math.abs(frac - 0.75) < 0.02) num = '아';
    else if (Math.abs(frac - 1 / 3) < 0.02) num = '트';
    else if (Math.abs(frac - 2 / 3) < 0.02) num = '렛';
    else num = String(base + 1);
    return rest ? '(' + num + ')' : num;
  }

  /* 구음 (책의 읽는 법 그대로) */
  function lyricOf(dur, rest, step) {
    if (rest) {
      if (dur >= 2) return '쉼';
      if (dur >= 1) return '쉼';
      if (dur >= 0.7) return '쉼-읏';
      return '읏';
    }
    if (step != null) return solfaOf(step);
    var d = Math.round(dur * 6) / 6;
    if (Math.abs(d - 4) < 0.02) return '따-아-아-아-안';
    if (Math.abs(d - 3) < 0.02) return '따-아-아-안';
    if (Math.abs(d - 2) < 0.02) return '따-아-안';
    if (Math.abs(d - 1.5) < 0.02) return '따-아-아';
    if (Math.abs(d - 1) < 0.02) return '따 안';
    if (Math.abs(d - 2 / 3) < 0.02) return '따';
    if (Math.abs(d - 0.75) < 0.02) return '따-아 디';
    if (Math.abs(d - 0.5) < 0.02) return '따';
    if (Math.abs(d - 1 / 3) < 0.02) return '따';
    if (Math.abs(d - 0.25) < 0.02) return '디';
    return '따';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ── 글자 폭 재기 ──
     박자 숫자·구음의 크기는 이웃 음표 사이 간격에 맞춰 줄이는데, 한글은 글자당
     거의 한 칸(1 em)이라 "글자 수 × 0.72" 로 짐작하면 실제보다 좁게 잡혀
     이웃 글자와 겹쳤다. 실제 글꼴로 재어 그만큼만 쓰게 한다. */
  var _mctx = null, _mr = {};
  function textRatio(txt) {
    if (_mr.hasOwnProperty(txt)) return _mr[txt];
    var r = String(txt).length * 0.72;
    try {
      if (!_mctx) {
        var cv = document.createElement('canvas');
        _mctx = cv.getContext('2d');
      }
      if (_mctx) {
        _mctx.font = '800 100px "Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';
        var m = _mctx.measureText(String(txt)).width / 100;
        if (m > 0.05) r = m;
      }
    } catch (e) { /* 재지 못하면 짐작값 */ }
    _mr[txt] = r;
    return r;
  }

  /* ── 음표 머리 ──
     채운 머리는 기울인 타원, 2분음표는 같은 타원에 안쪽 구멍을 evenodd로 뚫은
     고리(테두리 대신 채움) — 테두리 굵기를 빼지 않아도 되므로 채운 머리와
     같은 크기로 굵게 보인다. 온음표는 기울이지 않은 넓은 타원에
     양옆 벽이 두껍고 위아래가 뾰족한 안쪽 구멍(렌즈 모양)을 뚫는다.
     안쪽은 비어 있어 오선 줄이 머리 가운데로 그대로 지나간다. */
  function head(cx, cy, hollow, s, whole, G) {
    if (whole) {
      var wx = 1.02 * s, wy = 0.47 * s;      /* 바깥 타원 — 한 칸(0.94 s) 안에 드는 납작한 타원 */
      var ix = 0.68 * s, iy = 0.25 * s;      /* 안쪽 렌즈 구멍 */
      var wd = 'M' + (-wx).toFixed(2) + ' 0' +
        'A' + wx.toFixed(2) + ' ' + wy.toFixed(2) + ' 0 1 0 ' + wx.toFixed(2) + ' 0' +
        'A' + wx.toFixed(2) + ' ' + wy.toFixed(2) + ' 0 1 0 ' + (-wx).toFixed(2) + ' 0Z' +
        'M' + (-ix).toFixed(2) + ' 0' +
        'A' + ix.toFixed(2) + ' ' + iy.toFixed(2) + ' 0 0 1 ' + ix.toFixed(2) + ' 0' +
        'A' + ix.toFixed(2) + ' ' + iy.toFixed(2) + ' 0 0 1 ' + (-ix).toFixed(2) + ' 0Z';
      return '<path class="nw" fill-rule="evenodd" transform="translate(' + cx.toFixed(1) + ',' + cy.toFixed(1) + ')" d="' + wd + '"/>';
    }
    var rx = G.rx * s, ry = G.ry * s;
    var tr = 'rotate(-' + HEAD_TILT + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')';
    if (hollow) {
      /* 2분음표 — 바깥 타원에서 안쪽 타원을 뚫은 고리.
         안쪽은 바깥보다 꼭 t 만큼 작게 뚫어 위·아래·옆 벽이 어디서나 같은 두께가 되게 한다
         (예전에는 최소값 클램프 때문에 위아래 벽이 0.05 s 로 얇아져 머리가 사라져 보였다). */
      var t = HOLE_T * s;
      var ix2 = Math.max(0.24 * s, rx - t), iy2 = Math.max(0.12 * s, ry - t);
      var ox = -0.05 * t, oy = 0.05 * t;    /* 구멍을 왼쪽 아래로 조금 밀어 위·오른쪽 벽을 살짝 두껍게 */
      function ell(cx0, cy0, ax, ay) {
        return 'M' + (cx0 - ax).toFixed(1) + ' ' + cy0.toFixed(1) +
          'A' + ax.toFixed(1) + ' ' + ay.toFixed(1) + ' 0 1 0 ' + (cx0 + ax).toFixed(1) + ' ' + cy0.toFixed(1) +
          'A' + ax.toFixed(1) + ' ' + ay.toFixed(1) + ' 0 1 0 ' + (cx0 - ax).toFixed(1) + ' ' + cy0.toFixed(1) + 'Z';
      }
      /* 경로 좌표는 머리 중심이 원점 — translate 로 옮긴 뒤 그 자리에서 돌린다 */
      return '<path class="nhh" fill-rule="evenodd" transform="translate(' + cx.toFixed(1) + ',' + cy.toFixed(1) +
        ') rotate(-' + HEAD_TILT + ')" d="' + ell(0, 0, rx, ry) + ell(ox, oy, ix2, iy2) + '"/>';
    }
    return '<ellipse class="nh" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) +
      '" rx="' + rx.toFixed(2) + '" ry="' + ry.toFixed(2) + '" transform="' + tr + '"/>';
  }

  function stem(cx, cy, up, s, len, G) {
    var x = stemX(cx, up, s, G);
    var y1 = cy + headEdgeY(cy, up, s, x - cx, G);
    var y2 = cy + (up ? -len : len);
    return '<line class="stem" x1="' + x.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + y2.toFixed(1) + '"/>';
  }

  /* ── 갈고리(꼬리) ──
     Bravura(SMuFL) 정식 갈고리 글리프를 그대로 쓴다. 글리프 좌표는 1 em = 1000,
     오선 한 칸 = 250 단위이고 y 축이 위(+)라서 scale(k, -k) 로 뒤집어 그린다.
     원점이 기둥 끝이므로 translate(기둥 끝) 만 하면 제자리에 붙는다.
     · 위 기둥(flag8thUp)은 기둥 끝에서 오른쪽으로 불룩해지며 아래로 시원하게
       내려오고, 아래 기둥(flag8thDown)은 같은 모양을 위로 뒤집는다.
     · 16분음표는 같은 갈고리를 한 칸 안쪽(머리 쪽)에 0.85배로 하나 더 단다.
     · 크기는 이 앱 기둥 길이(4.08 s)에 맞춰 세로 0.95배로 잡아 기둥의 약 3/4까지
       내려오게 하고, 가로는 1.15배로 조금 넓혀 굵은 기둥·큰 머리와 무게가 맞게 한다.
     빔에 묶인 음표에는 갈고리를 달지 않는다(빔 판정은 system 안에서 한다). */
  var FLAG_K = { x: 1.15, y: 0.95 };        /* 가로·세로 배율 (s/250 기준) */
  var FLAG_U = 250;                         /* SMuFL 오선 한 칸 */
  var FLAG_RX = 264;                        /* 갈고리가 오른쪽으로 뻗는 최대치(글리프 단위) */
  var FLAG_EDGE_PAD = 6;                    /* 마디 끝 갈고리와 마디줄 사이 여백(SVG 단위) */
  var G_FLAG8_UP = 'M238 -790C238 -790 264 -695 264 -617C264 -492 212 -374 149 -274C98 -195 56 -109 40 -13C37 3 29 9 19 9C8 9 0 6 0 -6V-245C66 -257 161 -393 197 -478C212 -512 221 -569 221 -628C221 -673 214 -720 197 -765C195 -771 194 -776 194 -780C194 -796 204 -805 210 -809C211 -810 213 -810 215 -810C222 -810 234 -804 238 -790Z';
  var G_FLAG8_DN = 'M240 760C254 718 261 668 261 623C261 564 236 480 221 446C184 362 134 281 0 236V1C0 -9 8 -14 16 -14C25 -14 38 -8 40 8C57 103 131 190 182 269C245 368 306 487 306 612C306 690 286 761 278 793C275 804 269 808 262 808C250 808 237 796 237 777C237 772 238 766 240 760Z';
  var FLAG_16_STEP = 1.0;                  /* 16분 둘째 갈고리 — 첫 갈고리에서 한 칸 안쪽(머리 쪽) */
  var FLAG_16_SCALE = 0.85;                /* 둘째 갈고리는 조금 작게 — 머리에 닿지 않게 */

  /* 갈고리가 오른쪽으로 뻗는 폭 — 음표 자리(중심)에서 오른쪽 끝까지 */
  function flagRight(s, type) {
    var G = geomOfType(type);
    return headHalf(s, G).w - STEM_HW + FLAG_RX * FLAG_K.x * s / FLAG_U;
  }

  function flags(x, y, up, s, count) {
    var k = s / FLAG_U;
    var d = up ? G_FLAG8_UP : G_FLAG8_DN;
    var out = '';
    /* 16분음표는 둘째 갈고리를 한 칸 안쪽(머리 쪽)에 하나 더 단다. 둘째는 0.85배로
       조금 작게 그려 (1) 두 갈고리 사이가 환히 비어 한 덩어리로 뭉개지지 않고
       (2) 아래 기둥에서는 갈고리 끝이 음표 머리에 닿지 않는다.
       (Bravura 의 16분 글리프는 두 갈고리 사이가 좁아 작은 화면에서 뭉쳤다) */
    for (var i = 0; i < count; i++) {
      var f = i ? FLAG_16_SCALE : 1;
      var y0 = y + (up ? 1 : -1) * i * FLAG_16_STEP * s;
      out += '<path class="flag" transform="translate(' + x.toFixed(1) + ',' + y0.toFixed(1) + ') scale(' +
        (k * FLAG_K.x * f).toFixed(5) + ',' + (-k * FLAG_K.y * f).toFixed(5) + ')" d="' + d + '"/>';
    }
    return out;
  }

  /* ── 쉼표 ──
     4분·8분·16분 쉼표는 Bravura(SMuFL) 글리프를 그대로 쓴다.
     글리프 좌표는 오선 한 칸 = 250 단위, y축은 위가 + 이므로
     scale(s/250, -s/250) 으로 뒤집어 이 앱의 오선 칸(s)에 맞춘다.
     세로 기준은 오선 가운데 줄(단선은 그은 줄)이다. */
  var G_REST_Q = 'M78 -38C94 -58 108 -77 121 -98C123 -102 127 -110 127 -112C127 -113 127 -115 126 -116C124 -120 120 -121 115 -121C111 -121 103 -119 99 -118C94 -118 88 -115 83 -115C40 -115 1 -158 1 -211C1 -261 44 -310 117 -366C125 -372 135 -375 143 -375C150 -375 157 -373 158 -369C159 -366 160 -364 160 -362C160 -353 152 -345 144 -338C131 -338 120 -311 118 -302C115 -294 114 -285 114 -276C114 -245 129 -210 161 -204C166 -203 171 -203 177 -203C206 -203 239 -214 255 -220C256 -220 257 -221 258 -221C261 -222 263 -222 265 -222C268 -222 270 -221 270 -218C270 -206 244 -173 233 -161C195 -115 164 -78 164 -22C164 -18 165 -13 165 -9C169 49 205 97 231 138C234 143 235 148 235 153C235 163 231 172 231 172C231 172 83 348 66 365C61 370 54 373 48 373C38 373 28 366 28 352C28 347 29 342 32 336C36 325 93 274 93 202C93 165 78 122 33 75C23 65 19 54 19 46C19 32 29 22 29 22Z';
  var G_REST_8 = 'M134 107C134 144 104 174 67 174C30 174 0 144 0 107C0 86 12 68 27 56C36 50 45 45 55 43C63 41 72 39 81 39C95 39 109 42 120 46C134 50 143 54 156 61C158 62 160 62 161 62C165 62 166 58 166 53C166 50 166 46 165 42C162 27 90 -172 72 -238C72 -250 95 -251 101 -251C112 -251 126 -249 136 -241C139 -239 237 112 237 112C241 130 246 146 247 151C247 161 237 166 235 167C233 167 230 167 224 163C217 157 167 97 134 97Z';
  var G_REST_16 = 'M208 111C208 149 178 179 140 179C103 179 72 149 72 111C72 91 84 72 100 60C108 54 118 49 128 46C135 44 143 43 152 43C166 43 182 46 194 50C208 54 217 58 230 65C233 66 235 67 237 67C240 67 242 65 242 60C242 57 241 52 239 45C237 37 193 -101 184 -120C176 -139 149 -151 135 -151C136 -147 136 -144 136 -141C136 -103 105 -73 68 -73C30 -73 0 -103 0 -141C0 -161 12 -180 28 -192C36 -198 45 -203 55 -206C63 -208 71 -209 80 -209C94 -209 110 -206 122 -202C136 -198 142 -195 155 -188C157 -188 159 -190 159 -193C159 -194 158 -195 158 -196L63 -479C63 -480 62 -481 62 -482C62 -490 71 -500 93 -500C122 -500 127 -488 131 -477L247 -96C273 -11 292 56 292 56C292 56 317 144 319 157C319 159 320 160 320 161C320 167 312 171 310 172C305 172 302 170 299 168C292 162 242 102 208 101Z';

  function glyphRest(d, x, y, s) {
    var k = s / 250;
    return '<g class="rest"><path d="' + d + '" transform="translate(' + x.toFixed(1) + ',' + y.toFixed(1) +
      ') scale(' + k.toFixed(4) + ',' + (-k).toFixed(4) + ')"/></g>';
  }

  /* 점쉼표의 점 — 점음표의 점과 같은 크기·같은 여백 규칙을 쓴다 */
  function restDot(cx, cy, s, staff) {
    var r = (staff ? DOT_R.staff : DOT_R.rhythm) * s;
    return '<circle class="ndot" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r.toFixed(1) + '"/>';
  }
  function restDotX(right, s, staff) {
    return right + (staff ? DOT_GAP.staff : DOT_GAP.rhythm) * s + (staff ? DOT_R.staff : DOT_R.rhythm) * s;
  }
  /* 점쉼표의 오른쪽 끝까지 (중심 기준) */
  function restDotRight(right, s, staff) {
    return restDotX(right, s, staff) + (staff ? DOT_R.staff : DOT_R.rhythm) * s;
  }

  function restGlyph(cx, cy, dur, s, onStaff) {
    var d = Math.round(dur * 12) / 12;
    if (d >= 3.5) { /* 온쉼표 — 넷째 줄 아래에 매단다 */
      return '<rect class="rest-h" x="' + (cx - 0.75 * s).toFixed(1) + '" y="' + (cy - 1.1 * s).toFixed(1) +
        '" width="' + (1.5 * s).toFixed(1) + '" height="' + (0.55 * s).toFixed(1) + '" rx="' + (0.1 * s).toFixed(1) + '"/>' +
        (d >= 3.9 ? restDot(restDotX(0.75 * s, s, onStaff), cy - 1.42 * s, s, onStaff) : '');
    }
    if (d >= 1.6) { /* 2분쉼표 — 가운데 줄 위에 얹는다 (점2분쉼표는 점을 찍는다) */
      return '<rect class="rest-h" x="' + (cx - 0.75 * s).toFixed(1) + '" y="' + (cy - 0.55 * s).toFixed(1) +
        '" width="' + (1.5 * s).toFixed(1) + '" height="' + (0.55 * s).toFixed(1) + '" rx="' + (0.1 * s).toFixed(1) + '"/>' +
        (Math.abs(d - 3) < 0.02 ? restDot(cx + restDotX(0.75 * s, s, onStaff), cy - 0.5 * s, s, onStaff) : '');
    }
    if (d >= 1.4)  /* 점4분쉼표 */
      return glyphRest(G_REST_Q, cx - 0.54 * s, cy, s) + restDot(cx + restDotX(0.54 * s, s, onStaff), cy - 0.42 * s, s, onStaff);
    if (d >= 0.9)  /* 4분쉼표 */
      return glyphRest(G_REST_Q, cx - 0.54 * s, cy, s);
    if (d >= 0.3)  /* 8분쉼표 (셋잇단 8분쉼표 포함) */
      return glyphRest(G_REST_8, cx - 0.49 * s, cy, s);
    return glyphRest(G_REST_16, cx - 0.64 * s, cy, s);   /* 16분쉼표 */
  }

  function band(x, y, w, h, rx) {
    return '<rect class="band" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) +
      '" height="' + h.toFixed(1) + '" rx="' + (rx || 7) + '"/>';
  }

  /* 음표 하나가 차지하는 가로 폭 (중심에서 왼쪽/오른쪽) */
  function glyphExtent(c, d, s, type) {
    /* 머리 실제 반폭 + 여유 — 예전 1.25 s 는 머리(0.6 s)의 두 배가 넘어 마디마다
       자리를 지나치게 많이 잡았다(그 탓에 악보를 크게 그릴 수 없었다).
       다만 길이가 같은 음표들이 고르게 늘어서도록 모든 음표에 같은 값으로 준다 —
       음표마다 다르면 어떤 음표는 벌어지고 어떤 음표는 붙어 보인다. */
    var hw = 0.95 * s + 0.8;
    var L = hw, R = hw;
    var nv = noteValue(d);
    var flagged = nv.flags > 0;
    var dotted = nv.dotted;
    if (nv.whole) { L = R = 1.02 * s + 0.8; }   /* 온음표는 머리가 넓다 */
    if (c.rest) {
      var rs = type === 'staff';
      if (d >= 1.6) { L = Math.max(L, 0.85 * s); R = Math.max(R, restDotRight(0.75 * s, s, rs) + 0.5); }   /* 가로 쉼표 · 키운 점 */
      else if (d >= 1.4) { R = Math.max(R, restDotRight(0.54 * s, s, rs) + 0.5); }                         /* 점4분쉼표 */
      else if (d >= 0.9) { L = Math.max(L, 0.6 * s); R = Math.max(R, 0.6 * s); }  /* 4분쉼표 */
      else if (d >= 0.3) { L = Math.max(L, 0.55 * s); R = Math.max(R, 0.55 * s); } /* 8분쉼표 */
      else { L = Math.max(L, 0.7 * s); R = Math.max(R, 0.75 * s); }              /* 16분쉼표 */
    } else {
      if (flagged) R = Math.max(R, flagRight(s, type));  /* 갈고리 */
      if (dotted) R = Math.max(R, dotRight(s, type) + 0.5);   /* 키운 점 */
      if (type === 'staff' && (c.step <= -2 || c.step >= 8)) {
        L = Math.max(L, 0.87 * s + 0.8); R = Math.max(R, 0.87 * s + 0.8);   /* 덧줄 — 줄 길이만큼 */
      }
    }
    return { L: L, R: R };
  }

  /* ── 한 시스템 그리기 ── */
  /* cells: [{t,dur,step,rest}], opts: {type:'rhythm'|'staff', first, measures, mid, offset} */
  function system(cells, opts) {
    var type = opts.type;
    var first = !!opts.first;
    var nMeas = opts.measures || 2;
    var wide = !!opts.wide;            /* 가로 화면 — 한 단에 한 마디씩, 두 단을 한 쪽에 */
    var vbW = opts.vbW || (wide ? 520 : 360);
    var isR = type !== 'staff';
    var s = wide ? (isR ? 13.5 : 12.5) : (isR ? 8.2 : 7.6);
    var G = isR ? HEAD_R : HEAD_S;      /* 음표 머리 치수 — 단선은 더 크게 */
    var bw = Math.max(18, Math.round(headHalf(s, G).w * 2 + 0.7 * s));   /* 박자 칸 밝힘 폭 */
    var melody = opts.melody !== false && type === 'staff';
    /* 마지막 겹세로줄 오른쪽 여백을 16 으로 넉넉히 — 마지막 음표(머리·갈고리)가
       겹세로줄에 바싹 붙어 보이지 않게 한다(게임 쪽 조정). */
    var right = vbW - 16;
    /* 기둥 길이 — 가로 두 줄 배치에서는 조금 짧게 잡아 두 단이 다 들어가게 한다 */
    var stemLen = STEM_MUL * s * (wide ? 0.88 : 1);
    /* 음자리표·박자표 자리 — 음표 크기 s 에 맞춰 잡고, 그 뒤 첫 음표까지 넉넉한 여백을 둔다 */
    var clefK = (6.6 * s) / 40.77;
    var clefW = 2.9 * s;
    var tx = 7.5;
    var timeX = tx + clefW + 0.55 * s;
    var left;
    if (isR) {
      timeX = wide ? 1.7 * s : 18;                       /* 4/4 를 줄 왼쪽에 4 위아래로 */
      left = first ? Math.max(wide ? 2.4 * s : 30, timeX + 1.4 * s) : Math.max(13, 1.1 * s);
    } else {
      left = first ? (timeX + 0.9 * s + 1.0 * s) : (tx + clefW + 1.0 * s);
    }
    var mw = (right - left) / nMeas;
    var padT = 6, padB = wide ? 5 : 9;
    var fsNMax = wide ? 1.35 * s : 16;    /* 박자 숫자 글자 크기 상한 */
    var fsLMax = wide ? 1.5 * s : 17;     /* 구음(계이름) 글자 크기 상한 */
    var top, bottom, yline, H, barTop, barBot, ny;
    if (isR) {
      if (wide) {
        /* 단선은 음표가 줄 위에 얹히므로 줄 위 여백은 마디줄이 뻗는 만큼(2.2 s)만 두고,
           남는 높이를 음표 크기로 돌린다 */
        top = 14;
        yline = top + 2.4 * s;
        ny = yline + 2.0 * s;                              /* 박자 숫자·구음 줄 */
        H = Math.round(ny + fsLMax * 1.7 + padB);
      } else {
        yline = 56;
        top = yline - 4 * s;          /* 23.2 */
        ny = yline + 34;              /* 박자 숫자·구음 줄 */
        H = 124;
      }
      bottom = yline;
      barTop = yline - 2.2 * s;
      barBot = yline + 2.2 * s;
    } else {
      var tupUp = false;
      cells.forEach(function (c) {
        var d = Math.round(c.dur * 12) / 12;
        if (c.rest) return;
        if (noteValue(d).triplet) tupUp = true;
      });
      /* 오선 위아래 여백은 기둥이 실제로 뻗는 길이로 정한다.
         · 위: 올라간 기둥·셋잇단 괄호와 '3' 이 들어갈 자리
         · 아래: 내려간 기둥 끝이 박자 숫자와 부딪히지 않을 자리
         D4 처럼 오선 아래에 놓인 2분음표 머리도 잘리거나 가려지지 않게 넉넉히 둔다. */
      var upEnd = 0, downEnd = 0;
      cells.forEach(function (c) {
        if (c.rest) return;
        var d = Math.round(c.dur * 12) / 12;
        if (noteValue(d).whole) return;
        var rel = -c.step * (s / 2);                       /* 오선 맨 아랫줄 기준 상대 높이 */
        if (c.step < 3) upEnd = Math.min(upEnd, rel - stemLen);
        else downEnd = Math.max(downEnd, rel + stemLen);
      });
      /* 마디 번호(단 위 작은 숫자)가 잘리지 않을 만큼은 위를 비워 둔다 */
      top = Math.max(tupUp ? 2.4 * s + 6 : 0.6 * s + 7, padT - upEnd - 4 * s);
      top = Math.round(top * 10) / 10;
      bottom = top + 4 * s;
      yline = bottom;
      ny = bottom + Math.max(0.95 * s, downEnd + 1.2 * fsNMax + 3);
      H = Math.round(ny + fsLMax * 1.45 + padB);
      barTop = top;
      barBot = bottom;
    }
    /* 한 쪽에 놓이는 단들의 높이를 같게 맞출 때(opts.H) — 쪽마다 악보 크기가 달라지지 않게 */
    if (opts.H) H = opts.H;
    var bandH = Math.max(28, Math.round(H - (top - 14) - 6));
    var body = '';

    /* 오선 / 단선 */
    if (!isR) {
      for (var k = 0; k < 5; k++) {
        body += '<line class="sf-line" x1="8" y1="' + (top + k * s).toFixed(1) +
          '" x2="' + right + '" y2="' + (top + k * s).toFixed(1) + '"/>';
      }
      var ty = (bottom + 0.4 * s + 8) - 40.77 * clefK;
      body += '<g class="sf-clef" transform="translate(' + tx.toFixed(1) + ',' + ty.toFixed(1) + ') scale(' + clefK.toFixed(4) + ')"><path d="' + CLEF + '"/></g>';
      if (first) {
        body += '<text class="sf-time" x="' + timeX.toFixed(1) + '" y="' + (top + 2 * s + 0.6) + '" font-size="' + (1.85 * s) + '">4</text>';
        body += '<text class="sf-time" x="' + timeX.toFixed(1) + '" y="' + (top + 4 * s + 0.6) + '" font-size="' + (1.85 * s) + '">4</text>';
      }
    } else {
      body += '<line class="sf-line" x1="8" y1="' + yline + '" x2="' + right + '" y2="' + yline + '"/>';
      if (first) {
        body += '<text class="sf-time" x="' + timeX.toFixed(1) + '" y="' + (yline - 0.5 * s).toFixed(1) + '" font-size="' + (1.7 * s) + '">4</text>';
        body += '<text class="sf-time" x="' + timeX.toFixed(1) + '" y="' + (yline + 2.0 * s).toFixed(1) + '" font-size="' + (1.7 * s) + '">4</text>';
      }
    }

    /* 마디줄 — 단선은 줄 가운데를 걸쳐 위아래로 똑같이 뻗는다 */
    var lastIsFinal = opts.last !== false;
    for (var mI = 1; mI <= nMeas; mI++) {
      var bx = left + mw * mI;
      if (mI === nMeas && lastIsFinal) {
        body += '<line class="sf-bar" x1="' + (bx - 7).toFixed(1) + '" y1="' + barTop.toFixed(1) + '" x2="' + (bx - 7).toFixed(1) + '" y2="' + barBot.toFixed(1) + '"/>';
        body += '<line class="sf-bar-thick" x1="' + (bx - 2).toFixed(1) + '" y1="' + barTop.toFixed(1) + '" x2="' + (bx - 2).toFixed(1) + '" y2="' + barBot.toFixed(1) + '"/>';
      } else {
        body += '<line class="sf-bar" x1="' + bx.toFixed(1) + '" y1="' + barTop.toFixed(1) + '" x2="' + bx.toFixed(1) + '" y2="' + barBot.toFixed(1) + '"/>';
      }
    }
    /* 마디 번호 — 악보 맨 윗자락에 작게(잘리지 않게 top 바로 아래에) */
    if (opts.measureNo) {
      var fsM = isR ? (Math.round(Math.min(11, 0.5 * s + 2) * 10) / 10) : 6.5;
      for (var q = 0; q < nMeas; q++) {
        body += '<text class="sf-mnum" style="font-size:' + fsM + 'px" x="' + (left + mw * q + 2) + '" y="' + (top - 1).toFixed(1) + '">' + (opts.measureNo + q) + '</text>';
      }
    }

    /* ── 가로 자리 계산 ──
       마디마다 [왼쪽 벽 … 오른쪽 벽] 안에서
       음표 잉크(머리·점·갈고리·덧줄)가 마디줄에 닿지 않게 최소 간격을 지키며 배치한다. */
    var tight = false;      /* 음표 사이 최소 간격으로도 자리가 모자라 빽빽하게 밀어 넣었는가 */
    var gx = cells.map(function (c) {
      var d = Math.round(c.dur * 12) / 12;
      var e = glyphExtent(c, d, s, type);
      return { c: c, d: d, m: c.m || 0, t: c.t, L: e.L, R: e.R, x: 0 };
    });

    for (var mi = 0; mi < nMeas; mi++) {
      var mine = [];
      for (var i = 0; i < gx.length; i++) if (gx[i].m === mi) mine.push(gx[i]);
      if (!mine.length) continue;
      mine.sort(function (a, b) { return a.t - b.t; });
      var b0 = left + mw * mi, b1 = left + mw * (mi + 1);
      /* 마디줄 뒤 첫 음표도 세로줄에 붙지 않게, 칸 시작 쪽에 넉넉한 여백을 둔다 */
      var barPad = Math.max(BAR_GAP, 0.6 * s);
      var wallL = (mi === 0 ? left + 1 : b0 + barPad);
      /* 마디 끝 음표에 갈고리가 있으면 갈고리가 마디줄(겹세로줄)에 닿지 않도록
         오른쪽 벽을 조금 더 들인다 — 긴 꼬리가 세로줄에 부딪쳐 보이던 것을 막는다. */
      var lastCell = mine[mine.length - 1];
      var edgePad = (lastCell && !lastCell.c.rest && noteValue(lastCell.d).flags > 0) ? FLAG_EDGE_PAD : 0;
      var wallR = ((mi === nMeas - 1 && lastIsFinal) ? b1 - 7 : b1) - barPad - edgePad;
      var n = mine.length;
      var gaps = [], gsum = 0;
      for (i = 1; i < n; i++) {
        var gp = mine[i - 1].R + mine[i].L + NOTE_GAP;
        gaps.push(gp);
        gsum += gp;
      }
      var span = (wallR - mine[n - 1].R) - (wallL + mine[0].L);
      var squeezed = false;
      if (gsum > span && gsum > 0) {
        var f = Math.max(0.2, span / gsum);
        for (i = 0; i < gaps.length; i++) gaps[i] *= f;
        squeezed = true;
        tight = true;
      }
      /* 음표는 제 박 자리(그 음표·쉼표가 차지하는 길이)의 한가운데에 놓아
         마디 폭 전체에 박자 비율대로 고르게 퍼지게 한다 — 앞쪽에 몰리거나
         마디 끝에만 빈 자리가 크게 남지 않게(2026-12-11 목사님 지적). */
      var xs = mine.map(function (o) {
        var span4 = Math.min(o.d, 4 - o.t);
        if (!(span4 > 0)) span4 = 0.25;
        return b0 + ((o.t + span4 / 2) / 4) * (b1 - b0);
      });
      xs[0] = Math.max(xs[0], wallL + mine[0].L);
      for (i = 1; i < n; i++) xs[i] = Math.max(xs[i], xs[i - 1] + gaps[i - 1]);
      xs[n - 1] = Math.min(xs[n - 1], wallR - mine[n - 1].R);
      for (i = n - 2; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] - gaps[i]);
      xs[0] = Math.max(xs[0], wallL + mine[0].L);
      for (i = 1; i < n; i++) xs[i] = Math.max(xs[i], xs[i - 1] + gaps[i - 1]);
      /* 음이 많아 최소 간격으로도 자리가 모자랐을 때는 남는 자리를 음표 사이에 고루 나눠
         마디 끝에만 빈 자리가 남지 않게 한다. */
      if (squeezed && n > 1) {
        var slack = (wallR - mine[n - 1].R) - xs[n - 1];
        if (slack > 0.4) for (i = 0; i < n; i++) xs[i] += slack * (i / (n - 1));
      }
      for (i = 0; i < n; i++) mine[i].x = xs[i];
    }

    /* ── 셋잇단 빔의 기둥 방향 ──
       한 빔에 묶인 음표는 기둥 방향이 하나여야 빔이 그어진다. 셋잇단 리듬은
       가락이 올라가도 한 방향으로 묶어야 책처럼 읽힌다(음이 섞이면 빔을 못 긋고
       갈고리만 남아 조각조각 보인다). 가운데 줄(step 4)에서 먼 쪽을 따르되, 빔이나
       '3' 괄호가 박자·구음 글자에 닿으면 그때는 음표마다 원래 방향을 쓴다. */
    var stemUp = {};
    if (!isR) {
      var preG = [], curG = [];
      cells.forEach(function (c, i) {
        if (c.rest) { if (curG.length > 1) preG.push(curG); curG = []; return; }
        var dc = Math.round(c.dur * 12) / 12;
        var tv = noteValue(dc);
        var h = { i: i, t: c.t, d: dc, m: c.m || 0, step: c.step, beam: tv.beam, tup: tv.triplet };
        var f = curG[0];
        var fits = !!f && h.beam && h.i === curG[curG.length - 1].i + 1 && h.m === f.m &&
          Math.floor(h.t + 1e-6) === Math.floor(f.t + 1e-6) && (h.t + h.d - f.t) <= 1 + 1e-3;
        if (fits) curG.push(h);
        else { if (curG.length > 1) preG.push(curG); curG = h.beam ? [h] : []; }
      });
      if (curG.length > 1) preG.push(curG);
      var downLimit = ny - 0.8 * fsNMax - 4;   /* 빔이 박자 숫자·구음 글자에 닿지 않는 선 */
      preG.forEach(function (grp) {
        var hasTup = false, lo = Infinity, hi = -Infinity;
        grp.forEach(function (h) {
          if (h.tup) hasTup = true;
          if (h.step < lo) lo = h.step;
          if (h.step > hi) hi = h.step;
        });
        if (!hasTup) return;
        var upBeam = bottom - hi * (s / 2) - stemLen;
        var downBeam = bottom - lo * (s / 2) + stemLen;
        var upOk = upBeam >= 15, downOk = downBeam <= downLimit;
        var wantUp = (hi - 4) <= (4 - lo);
        if (wantUp ? !upOk : !downOk) {
          if (wantUp && downOk) wantUp = false;
          else if (!wantUp && upOk) wantUp = true;
          else return;                      /* 어느 쪽도 자리가 없으면 음표마다 원래 방향 */
        }
        grp.forEach(function (h) { stemUp[h.i] = wantUp; });
      });
    }

    /* ── 음표와 빔 ──
       음표마다 자리(cx)·기둥 방향을 먼저 정하고, 한 박 안에서 이어지는
       8분·16분·셋잇단 값을 빔으로 묶는다. 빔에 묶인 음표는 모든 기둥이
       빔 줄에 닿도록 기둥 길이를 저마다 맞춘다(음높이가 달라도 빔이 떠 보이지 않게). */
    var heads = [];
    cells.forEach(function (c, i) {
      var info = gx[i];
      var d = info.d;
      var nv = noteValue(d);
      var cy, up = true;
      if (!isR) {
        if (c.rest) { cy = bottom - 2 * s; up = true; }
        else { cy = bottom - c.step * (s / 2); up = stemUp.hasOwnProperty(i) ? stemUp[i] : (c.step < 3); }
      } else { cy = yline; up = true; }
      heads.push({ i: i, gi: (opts.index0 || 0) + i, cx: info.x, cy: cy, up: up, d: d, nv: nv,
        rest: !!c.rest, t: c.t, m: c.m || 0, step: c.step, flags: c.rest ? 0 : nv.flags,
        beam: !c.rest && nv.beam, sx: stemX(info.x, up, s, G), len: stemLen, beamY: null });
    });

    /* 빔 묶음 — 한 박 안에서 이어지고 기둥 방향이 같은 음표만 묶는다.
       음 길이의 합이 한 박을 넘으면(4분 셋잇단) 묶지 않는다. */
    function buildGroups(list) {
      var out = [], cur = [];
      list.forEach(function (h) {
        if (h.rest) { if (cur.length > 1) out.push(cur); cur = []; return; }
        var first = cur[0];
        var fits = !!first && h.beam && h.i === cur[cur.length - 1].i + 1 && h.m === first.m &&
          h.up === first.up && Math.floor(h.t + 1e-6) === Math.floor(first.t + 1e-6) &&
          (h.t + h.d - first.t) <= 1 + 1e-3;
        if (fits) cur.push(h);
        else { if (cur.length > 1) out.push(cur); cur = h.beam ? [h] : []; }
      });
      if (cur.length > 1) out.push(cur);
      return out;
    }
    /* 빔 줄 높이 — 위 기둥은 가장 높은 음, 아래 기둥은 가장 낮은 음에서 기둥 하나만큼.
       악보 위·아래나 박자 숫자·구음 쪽으로 지나치게 나가면 그만큼 줄여 잡는다.
       줄여서 기둥이 5 보다 짧아지는 묶음은 빔 대신 갈고리로 그린다. */
    var beamTopLimit = Math.max(6, barTop - 8), beamBotLimit = ny - fsNMax - 4;
    var groups = buildGroups(heads).filter(function (grp) {
      var up = grp[0].up;
      var cyMin = Infinity, cyMax = -Infinity;
      grp.forEach(function (h) { if (h.cy < cyMin) cyMin = h.cy; if (h.cy > cyMax) cyMax = h.cy; });
      var y = up ? cyMin - stemLen : cyMax + stemLen;
      y = up ? Math.max(y, beamTopLimit) : Math.min(y, beamBotLimit);
      var ok = true;
      grp.forEach(function (h) { if ((up ? h.cy - y : y - h.cy) < 5) ok = false; });
      if (!ok) return false;
      grp.forEach(function (h) { h.beamY = y; h.len = up ? h.cy - y : y - h.cy; });
      return true;
    });
    var beamed = {};
    groups.forEach(function (grp) { grp.forEach(function (h) { beamed[h.i] = 1; }); });

    var notes = '', lyric = '', nums = '';
    cells.forEach(function (c, i) {
      var hd = heads[i];
      var gi = hd.gi;
      var info = gx[i];
      var cx = info.x;
      var d = info.d;
      var g = '<g class="beat" data-i="' + gi + '" data-d="' + d.toFixed(4) + '">';
      g += band(cx - bw / 2, top - 16, bw, bandH, 6);
      var cy = hd.cy, up = hd.up;
      if (c.rest) {
        g += restGlyph(cx, cy, c.dur, s, !isR);
      } else {
        var nv = hd.nv;
        g += head(cx, cy, nv.hollow, s, nv.whole, G);
        if (!isR && c.step <= -2) {
          g += '<line class="sf-ledger" x1="' + (cx - 0.87 * s).toFixed(1) + '" y1="' + cy + '" x2="' + (cx + 0.87 * s).toFixed(1) + '" y2="' + cy + '"/>';
        }
        if (!isR && c.step >= 8) {
          g += '<line class="sf-ledger" x1="' + (cx - 0.87 * s).toFixed(1) + '" y1="' + cy + '" x2="' + (cx + 0.87 * s).toFixed(1) + '" y2="' + cy + '"/>';
        }
        if (!nv.whole) {
          g += stem(cx, cy, up, s, hd.len, G);
          /* 빔에 묶이지 않은 8분·16분 음표의 갈고리 — 음표와 함께 켜지도록
             같은 <g class="beat"> 안에 그린다. */
          if (!beamed[i] && hd.flags) g += flags(hd.sx, cy + (up ? -hd.len : hd.len), up, s, hd.flags);
        }
        if (nv.dotted) {
          var dr = dotRadius(s, type);
          var ddx = headHalf(s, G).w + (isR ? DOT_GAP.rhythm : DOT_GAP.staff) * s + dr;
          var ddy = dotDy(cy, top, s, isR);
          g += '<circle class="ndot" cx="' + (cx + ddx).toFixed(1) + '" cy="' + (cy + ddy).toFixed(1) + '" r="' + dr.toFixed(1) + '"/>';
        }
      }
      g += '</g>';
      notes += g;

      /* 박자 숫자·구음 — 이웃 음표와의 실제 간격에 맞춰 크기 조절 */
      var nxt = cells[i + 1] && cells[i + 1].m === c.m ? gx[i + 1] : null;
      var prv = cells[i - 1] && cells[i - 1].m === c.m ? gx[i - 1] : null;
      var gap = 48;
      if (nxt) gap = Math.min(gap, nxt.x - cx);
      if (prv) gap = Math.min(gap, cx - prv.x);
      gap = Math.max(9, gap);
      var lab = beatLabel(c.t, c.rest);
      if (c.rest && gap < 22) lab = lab.replace(/[()]/g, '');
      var lyr = lyricOf(c.dur, c.rest, melody ? c.step : null);
      /* 글자 폭은 실제 글꼴로 재어 맞춘다 — 한글은 글자당 거의 한 칸(1 em)이라
         글자 수로 짐작하면 이웃 글자와 겹쳤다(2026-12-11 목사님 지적). */
      var wN = textRatio(lab), wL = textRatio(lyr);
      var fsN = Math.min(fsNMax, gap * 0.92 / Math.max(0.4, wN));
      var fsL = Math.min(fsLMax, gap * 0.92 / Math.max(0.4, wL));
      fsN = Math.max(wide ? 0.62 * s : 6.6, fsN);
      fsL = Math.max(wide ? 0.66 * s : 6.6, fsL);
      var labW = wN * fsN;
      var nx0 = Math.max(cx, 4 + labW / 2);
      nums += '<text class="bnum' + (c.rest ? ' rest-t' : '') + '" x="' + nx0.toFixed(1) + '" y="' + ny +
        '" font-size="' + fsN.toFixed(1) + '">' + esc(lab) + '</text>';
      var lyrW = wL * fsL;
      var lx = Math.max(cx, 4 + lyrW / 2);
      lyric += '<text class="lyr' + (c.rest ? ' rest-t' : '') + '" x="' + lx.toFixed(1) + '" y="' + (ny + fsL * 1.18).toFixed(1) + '" font-size="' + fsL.toFixed(1) + '">' +
        esc(lyr) + '</text>';
    });

    /* 빔 — 묶인 음표의 기둥 끝을 잇는 줄. 16분음표는 둘째 줄을 안쪽에 하나 더. */
    var beamSvg = '';
    groups.forEach(function (grp) {
      var y = grp[0].beamY, up = grp[0].up;
      beamSvg += '<line class="beam" x1="' + grp[0].sx.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' +
        grp[grp.length - 1].sx.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>';
      var sixteen = grp.filter(function (h) { return h.flags > 1; });
      if (sixteen.length) {
        var y2 = y + (up ? 1.15 * s : -1.15 * s);
        /* 이어지는 16분음표 묶음마다 둘째 빔을 긋는다. 한 개만 있을 때
           (점8분음표 + 16분음표 꼴)는 기둥에서 안쪽으로 짧게 뻗어
           16분음표가 8분음표처럼 보이지 않게 한다. */
        var runs = [], run = [];
        grp.forEach(function (h) {
          if (h.flags > 1) run.push(h);
          else { if (run.length) runs.push(run); run = []; }
        });
        if (run.length) runs.push(run);
        runs.forEach(function (rn) {
          var xa = rn[0].sx, xb = rn[rn.length - 1].sx;
          if (rn.length === 1) {
            var k = grp.indexOf(rn[0]);
            var prevH = k > 0 ? grp[k - 1] : null, nextH = k < grp.length - 1 ? grp[k + 1] : null;
            var stub = 0.95 * s;
            if (nextH) xb = Math.min(nextH.sx - 1.2, xa + stub);
            if (prevH) xa = Math.max(prevH.sx + 1.2, (nextH ? xb : xa) - stub);
          }
          if (Math.abs(xb - xa) < 0.5) return;
          beamSvg += '<line class="beam thin" x1="' + xa.toFixed(1) + '" y1="' + y2.toFixed(1) + '" x2="' +
            xb.toFixed(1) + '" y2="' + y2.toFixed(1) + '"/>';
        });
      }
    });

    /* 셋잇단 괄호 — 셋잇단 값(1/3·2/3·4/3박)이 이어져 한 박 또는 두 박을 채우는
       묶음마다 '3' 괄호를 건다. 4분 셋잇단은 두 박을 채우므로 괄호도 두 박에
       걸치고, 괄호 높이는 그 묶음 안에서 가장 높이 선 기둥 끝보다 위로 잡는다. */
    var tup = '';
    var tgroups = [], tc = [], tsum = 0;
    cells.forEach(function (c, i) {
      var d = Math.round(c.dur * 12) / 12;
      var isT = noteValue(d).triplet;
      var prev = tc[tc.length - 1];
      var joined = !!prev && c.m === prev.m && Math.abs(c.t - (prev.t + prev.d)) < 0.02;
      if (!isT || (tc.length && !joined)) {
        if (tc.length >= 2) tgroups.push(tc);
        tc = []; tsum = 0;
      }
      if (!isT) return;
      tc.push({ i: i, t: c.t, d: d, m: c.m });
      tsum += d;
      if (Math.abs(tsum - 1) < 0.02 || Math.abs(tsum - 2) < 0.02) {
        if (tc.length >= 2) tgroups.push(tc);
        tc = []; tsum = 0;
      }
    });
    if (tc.length >= 2) tgroups.push(tc);
    tgroups.forEach(function (grp) {
      var x0 = gx[grp[0].i].x - 6;
      var x1 = gx[grp[grp.length - 1].i].x + 6;
      var tupY = top - 6;
      /* 괄호는 그 자리에서 가장 높이 올라간 잉크(위 기둥 끝·빔)보다 위에 걸어야
         기둥이나 빔이 괄호·'3' 을 뚫고 지나가지 않는다. */
      heads.forEach(function (h) {
        if (h.cx < x0 - 1 || h.cx > x1 + 1) return;
        var inkTop = h.cy;
        if (h.beamY != null) inkTop = Math.min(inkTop, h.beamY);
        if (h.up) inkTop = Math.min(inkTop, h.cy - h.len);
        tupY = Math.min(tupY, inkTop - 6);
      });
      tupY = Math.max(12, tupY);          /* 괄호·'3' 이 악보 위로 잘려 나가지 않게 */
      tup += '<path class="tup-br" d="M' + x0.toFixed(1) + ' ' + (tupY + 4) + ' L' + x0.toFixed(1) + ' ' + tupY +
        ' L' + x1.toFixed(1) + ' ' + tupY + ' L' + x1.toFixed(1) + ' ' + (tupY + 4) + '"/>';
      tup += '<text class="tup-n" x="' + ((x0 + x1) / 2).toFixed(1) + '" y="' + (tupY - 3) + '">3</text>';
    });

    var svg = '<svg class="sys" viewBox="0 0 ' + vbW + ' ' + H + '" role="img" aria-label="악보">' +
      body + notes + beamSvg + tup + nums + lyric + '</svg>';
    return { svg: svg, height: H, tight: tight };
  }

  global.RBScore = { system: system, nameOf: nameOf, solfaOf: solfaOf, W: W };
})(window);
