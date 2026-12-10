/*! 认真体 · renzhen-write v0.1（2026-12-02）— 让网页现场一笔一笔写字
 * 代码：MIT（LICENSE.txt）。汉字骨架派生自 Make Me a Hanzi（Arphic Public License，ARPHICPL.TXT）；字母来自 Hershey Simplex。
 * 用法见 README.md、demo.html。 */
(function () {
var window = Object.create(self);   // 引擎的全局变量都收在这里，不碰页面上的变量
/* ---- pen.js ---- */
/* pen.js — 一支笔：把折线画成手写的笔迹（勾线笔 / 铅笔 / 彩铅涂色）
 * 所有笔迹都先「重采样 → 手抖 → 按段落笔」，所以同一条线每次画出来都略有不同。 */
(function () {
  'use strict';
  const P = {};

  /* ---------- 随机数 ---------- */
  P.rng = function (seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  P.hash = function (str, salt) {
    let h = 2166136261 ^ (salt || 0);
    for (const c of String(str)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  P.gauss = function (rnd) { return (rnd() + rnd() + rnd() - 1.5) / 0.75; };
  /* 平滑的一维噪声，输出约 [-1,1] */
  P.noise1 = function (rnd) {
    const N = 97, v = new Float32Array(N);
    for (let i = 0; i < N; i++) v[i] = rnd() * 2 - 1;
    return function (t) {
      const i = Math.floor(t), f = t - i;
      const a = v[((i % N) + N) % N], b = v[(((i + 1) % N) + N) % N];
      const s = f * f * (3 - 2 * f);
      return a + (b - a) * s;
    };
  };

  /* ---------- 几何 ---------- */
  P.len = function (pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };
  P.rdp = function rdp(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const ax = pts[0][0], ay = pts[0][1], bx = pts[pts.length - 1][0], by = pts[pts.length - 1][1];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    let best = -1, bi = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = L > 1e-6 ? Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L : Math.hypot(pts[i][0] - ax, pts[i][1] - ay);
      if (d > best) { best = d; bi = i; }
    }
    if (best <= eps) return [pts[0], pts[pts.length - 1]];
    return rdp(pts.slice(0, bi + 1), eps).slice(0, -1).concat(rdp(pts.slice(bi), eps));
  };
  /* 等距重采样；返回 [x,y,s]（s 为弧长） */
  P.resample = function (pts, ds) {
    const out = [];
    if (!pts.length) return out;
    out.push([pts[0][0], pts[0][1], 0]);
    let s = 0, carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const x0 = pts[i - 1][0], y0 = pts[i - 1][1], x1 = pts[i][0], y1 = pts[i][1];
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 1e-9) continue;
      let t = ds - carry;
      while (t <= L) { out.push([x0 + (x1 - x0) * t / L, y0 + (y1 - y0) * t / L, s + t]); t += ds; }
      carry = L - (t - ds);
      s += L;
    }
    const last = pts[pts.length - 1];
    const pl = out[out.length - 1];
    if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > ds * 0.25) out.push([last[0], last[1], s]);
    else { pl[0] = last[0]; pl[1] = last[1]; pl[2] = s; }
    return out;
  };
  /* Catmull-Rom 平滑（开口 / 闭合） */
  P.smooth = function (pts, closed, seg) {
    seg = seg || 8;
    const n = pts.length, out = [];
    if (n < 3) return pts.slice();
    const get = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      for (let k = 0; k < seg; k++) {
        const t = k / seg, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    out.push(closed ? out[0].slice() : pts[n - 1].slice());
    return out;
  };
  P.ellipse = function (cx, cy, rx, ry, a0, a1, n) {
    a0 = a0 == null ? 0 : a0; a1 = a1 == null ? Math.PI * 2 : a1; n = n || 28;
    const out = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
    return out;
  };

  /* ---------- 手抖 ----------
   * amp: 低频抖动幅度(px)；freq: 每 px 的周期数；人手画长线会有轻微的弯，短线几乎不抖。 */
  P.tremble = function (pts, amp, rnd, opt) {
    opt = opt || {};
    const n1 = P.noise1(rnd), n2 = P.noise1(rnd);
    const f1 = opt.freq || 0.018, f2 = f1 * 4.3;
    const ph = rnd() * 50;
    const out = new Array(pts.length);
    const total = pts.length ? pts[pts.length - 1][2] : 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const s = pts[i][2];
      // 两端收住，中段才弯：短笔画几乎是直的
      const env = total > 0 ? Math.min(1, Math.min(s, total - s) / Math.max(6, amp * 6)) : 0;
      const off = (n1(ph + s * f1) * amp + n2(ph * 1.7 + s * f2) * amp * 0.12) * (0.35 + 0.65 * env);
      out[i] = [pts[i][0] - ty * off, pts[i][1] + tx * off, s];
    }
    return out;
  };

  /* ---------- 笔 ----------
   * 一条笔迹 = { pts:[[x,y,s]...], w, color, kind:'marker'|'pencil', alpha, seed }
   * prepare() 生成好每段的宽度，draw() 可以只画 [i0,i1) 段，方便做书写动画。 */
  P.prepare = function (raw, opt) {
    const w = opt.w;
    const rnd = P.rng(opt.seed || 1);
    const ds = Math.max(0.7, Math.min(3, w * 0.35));
    let pts = P.resample(raw, ds);
    if (opt.wobble > 0 && pts.length > 1) pts = P.tremble(pts, opt.wobble, rnd, opt);
    const pn = P.noise1(rnd);
    const total = pts.length ? pts[pts.length - 1][2] : 0;
    const widths = new Float32Array(pts.length);
    const kind = opt.kind || 'marker';
    for (let i = 0; i < pts.length; i++) {
      const s = pts[i][2];
      let k = 1 + pn(s * 0.03) * (kind === 'pencil' ? 0.18 : 0.07);
      // 起笔略重（墨点），收笔略轻
      if (kind === 'marker' && opt.blob) {
        // 马克笔的「墨团」：笔尖落下、停住的地方墨水洇开，两头比中间粗一圈
        k *= 1 + opt.blob[0] * Math.exp(-s / (w * 0.7));
        k *= 1 + opt.blob[1] * Math.exp(-(total - s) / (w * 0.7));
      } else if (kind === 'marker') {
        k *= 1 + 0.10 * Math.exp(-s / (w * 1.1));
        k *= 1 - 0.07 * Math.exp(-(total - s) / (w * 1.5));
      } else {
        k *= 0.75 + 0.25 * Math.min(1, s / (w * 3)) ;
        k *= 0.7 + 0.3 * Math.min(1, (total - s) / (w * 4));
      }
      widths[i] = Math.max(0.35, w * k);
    }
    return { pts, widths, total, color: opt.color || '#1d1b19', kind, alpha: opt.alpha == null ? 1 : opt.alpha, seed: opt.seed || 1, w };
  };

  P.draw = function (ctx, st, i0, i1) {
    const pts = st.pts, ws = st.widths, n = pts.length;
    if (n === 0) return;
    i0 = Math.max(0, i0 || 0); i1 = Math.min(n, i1 == null ? n : i1);
    if (i1 <= i0) return;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = st.color; ctx.fillStyle = st.color;
    if (st.kind === 'crayon') {
      // 彩铅：一遍，透明度忽深忽浅，multiply 叠色
      const rnd = P.rng(st.seed * 13 + i0);
      ctx.globalCompositeOperation = 'multiply';
      for (let i = Math.max(1, i0); i < i1; i++) {
        ctx.globalAlpha = st.alpha * (0.45 + rnd() * 0.4);
        ctx.lineWidth = ws[i] * (0.8 + rnd() * 0.3);
        ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      }
    } else if (st.kind === 'pencil') {
      // 铅笔：两三遍细线 + 颗粒（随机透明度），重叠处自然更深
      const rnd = P.rng(st.seed * 7 + i0);
      ctx.globalCompositeOperation = 'multiply';
      for (let pass = 0; pass < 2; pass++) {
        const jx = (rnd() - 0.5) * st.w * 0.35, jy = (rnd() - 0.5) * st.w * 0.35;
        for (let i = Math.max(1, i0); i < i1; i++) {
          ctx.globalAlpha = st.alpha * (0.22 + rnd() * 0.3);
          ctx.lineWidth = ws[i] * (0.55 + rnd() * 0.25);
          ctx.beginPath();
          ctx.moveTo(pts[i - 1][0] + jx, pts[i - 1][1] + jy);
          ctx.lineTo(pts[i][0] + jx + (rnd() - 0.5) * 0.4, pts[i][1] + jy + (rnd() - 0.5) * 0.4);
          ctx.stroke();
        }
      }
    } else {
      ctx.globalAlpha = st.alpha;
      if (n === 1 || st.total < st.w * 0.3) {
        ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], ws[0] / 2, 0, Math.PI * 2); ctx.fill();
      } else {
        // 宽度变化很小，按段落笔；不透明墨水不会在段与段之间叠出珠子
        for (let i = Math.max(1, i0); i < i1; i++) {
          ctx.lineWidth = (ws[i - 1] + ws[i]) / 2;
          ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  /* 闭合形状：先用纸色填白（遮住后面的线），再描边。返回描边笔迹（给动画用）。 */
  P.closedPath = function (poly, overshoot) {
    // 小孩画圈：终点不会刚好回到起点——要么多画一截（按周长比例），要么差一点没合上
    const n = poly.length;
    if (n < 3) return poly.slice();
    const ring = poly.concat([poly[0]]);
    let L = 0; for (let i = 1; i < ring.length; i++) L += Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
    const ov = overshoot == null ? 0.06 : overshoot;
    const d = Math.min(Math.abs(ov) * L, 40);
    const walk = (pts, dist) => { // 从 pts[0] 开始走 dist 的距离，返回经过的点
      const out = []; let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (acc + l >= dist) { const t = (dist - acc) / (l || 1); out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]); return out; }
        out.push(pts[i]); acc += l;
      }
      return out;
    };
    if (ov >= 0) return ring.concat(walk(ring, d));
    // 没合上：从末尾往回截掉 d
    const rev = ring.slice().reverse();
    const cut = walk(rev, d);
    const keep = ring.length - cut.length;
    return ring.slice(0, Math.max(2, keep)).concat([cut[cut.length - 1]]);
  };

  /* 彩铅/蜡笔涂色：之字形来回涂，允许涂出边界一点点 */
  P.scribble = function (poly, opt) {
    const rnd = P.rng(opt.seed || 3);
    const ang = opt.angle == null ? -0.9 : opt.angle;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    // 旋转到涂色方向的坐标系
    const rot = poly.map(([x, y]) => [x * ca + y * sa, -x * sa + y * ca]);
    let minU = 1e9, maxU = -1e9;
    rot.forEach(([u]) => { minU = Math.min(minU, u); maxU = Math.max(maxU, u); });
    const gap = opt.gap || 5;
    const zig = [];
    let dir = 1;
    for (let u = minU + gap * 0.5; u < maxU; u += gap * (0.55 + rnd() * 0.9)) {
      // 求这条扫描线与多边形的交点
      const xs = [];
      for (let i = 0; i < rot.length; i++) {
        const a = rot[i], b = rot[(i + 1) % rot.length];
        if ((a[0] <= u && b[0] > u) || (b[0] <= u && a[0] > u)) xs.push(a[1] + (u - a[0]) / (b[0] - a[0]) * (b[1] - a[1]));
      }
      if (xs.length < 2) continue;
      xs.sort((p, q) => p - q);
      const lo = xs[0], hi = xs[xs.length - 1];
      const inset = opt.inset == null ? 1.5 : opt.inset;
      const out = (opt.outside || 0.0);
      let v0 = lo + inset - (rnd() < out ? rnd() * gap * 1.2 : rnd() * 1.5);
      let v1 = hi - inset + (rnd() < out ? rnd() * gap * 1.2 : -rnd() * 1.5);
      if (v1 < v0) continue;
      if (dir < 0) { const t = v0; v0 = v1; v1 = t; }
      zig.push([u, v0], [u + gap * 0.45, v1]);
      dir = -dir;
    }
    // 转回画布坐标
    return zig.map(([u, v]) => [u * ca - v * sa, u * sa + v * ca]);
  };

  /* 纸张颗粒：一张随机灰度贴图，multiply 到整张图上 */
  let grainCanvas = null;
  P.grain = function () {
    if (grainCanvas) return grainCanvas;
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const id = g.createImageData(256, 256);
    const rnd = P.rng(12345);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = 255 - Math.floor(Math.pow(rnd(), 3) * 26);
      id.data[i] = v; id.data[i + 1] = v; id.data[i + 2] = Math.max(0, v - 2); id.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    grainCanvas = c;
    return c;
  };

  window.Pen = P;
})();

/* ---- hand.js ---- */
/* hand.js v2 — 「认真的小孩」写字。
 * 数据：Make Me a Hanzi 的笔画中线（楷体骨架，按标准笔顺）。
 * 一个字的处理流程（每一步都有自己的随机流，可以单独看）：
 *   0 骨架 → 1 拉直（弧变直线、横平竖直但手会偏） → 2 部件（偏旁分家、大小不一）
 *   → 3 习惯（按笔画类型：横总往上翘、捺拉很长、钩忘了写……来自「笔迹人格」）
 *   → 4 起收笔（出头 / 碰不到）→ 5 整字（歪一点、扁一点）→ 交给 pen.js 写出来。
 * 「笔迹人格」(writer DNA)：同一个人写所有字都带着同一套习惯，换一个种子就是换一个人。 */
(function () {
  'use strict';
  const P = window.Pen;
  const H = {};
  const EM = 1024;
  H.EM = EM;

  /* ---------- 数据：可以分几包加载（先加载页面用到的小包，再补全量） ---------- */
  const IDX = new Map(), ANCHOR = new Map();
  let seen = 0;
  function decode(pack) {
    if (pack.anchors) for (const k in pack.anchors) ANCHOR.set(k, pack.anchors[k]);
    const s = atob(pack.b64);
    const bin = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
    let off = 0;
    for (const ch of pack.chars) {
      if (!IDX.has(ch)) IDX.set(ch, { bin, off });
      const ns = bin[off]; off += 2;
      for (let k = 0; k < ns; k++) { const np = bin[off] & 63; off += 1 + np * 2; }
    }
  }
  function sync() {
    const packs = window.HANZI_PACKS || (window.HANZI_DATA ? [window.HANZI_DATA] : []);
    while (seen < packs.length) decode(packs[seen++]);
  }
  H.addPack = function (pack) { (window.HANZI_PACKS = window.HANZI_PACKS || []).push(pack); sync(); H.version++; };
  H.version = 0;
  H.count = function () { sync(); return IDX.size; };
  H.hasHan = function (ch) { sync(); return IDX.has(ch); };
  H.han = function (ch) {
    sync();
    const e = IDX.get(ch); if (!e) return null;
    const bin = e.bin; let p = e.off;
    const ns = bin[p++], dec = bin[p++];
    const strokes = [];
    for (let s = 0; s < ns; s++) {
      const h = bin[p++], np = h & 63, comp = h >> 6, pts = [];
      for (let i = 0; i < np; i++) pts.push([bin[p++] * 4, bin[p++] * 4]);
      strokes.push({ comp, pts });
    }
    return { dec, strokes, anchor: ANCHOR.get(ch) || null };
  };

  /* ---------- 标点（全角，em=1024，y 向下），我手画的 ---------- */
  const dot = (x, y) => [[x - 6, y - 9], [x + 7, y + 10]];
  const arc = (cx, cy, rx, ry, a0, a1, n) => P.ellipse(cx, cy, rx, ry, a0, a1, n || 10);
  const nine = (x, y) => [[x, y], [x + 22, y + 52], [x + 6, y + 112], [x - 24, y + 160]];       // 「9」：上面重，尾巴往左下
  const six = (x, y) => [[x + 24, y], [x - 6, y + 48], [x - 22, y + 108], [x, y + 160]];       // 「6」：尾巴在上，往下收
  const PUNCT = {
    // 中文标点照国标的位置：，。、：；放在字格左下，紧贴前一个字；“ 靠右贴后一个字，” 靠左贴前一个字
    '，': { a: 0.62, s: [[[104, 800], [136, 860], [112, 930], [70, 975]]] },
    ',': { a: 0.36, s: [[[150, 820], [176, 870], [156, 935], [120, 975]]] },
    '。': { a: 0.62, s: [arc(138, 870, 72, 68, -2.2, 4.3, 14)] },
    '.': { a: 0.34, s: [dot(150, 900)] },
    '、': { a: 0.6, s: [[[80, 800], [200, 915]]] },
    '！': { a: 0.42, s: [[[220, 170], [228, 690]], dot(230, 880)] },
    '!': { a: 0.36, s: [[[170, 230], [176, 690]], dot(178, 880)] },
    '？': { a: 0.7, s: [[[170, 330], [215, 215], [330, 160], [460, 190], [510, 300], [455, 420], [345, 490], [335, 680]], dot(338, 880)] },
    '?': { a: 0.62, s: [[[150, 360], [190, 250], [295, 200], [410, 228], [455, 330], [405, 440], [305, 505], [297, 690]], dot(300, 880)] },
    '：': { a: 0.52, s: [dot(140, 450), dot(140, 820)] },
    ':': { a: 0.32, s: [dot(150, 520), dot(150, 860)] },
    '；': { a: 0.52, s: [dot(140, 450), [[140, 790], [166, 845], [142, 925], [104, 970]]] },
    '“': { a: 0.62, s: [six(330, 150), six(470, 150)] },
    '”': { a: 0.62, s: [nine(110, 150), nine(250, 150)] },
    '"': { a: 0.5, s: [[[170, 180], [160, 360]], [[300, 180], [290, 360]]] },
    '‘': { a: 0.46, s: [six(330, 150)] },
    '’': { a: 0.46, s: [nine(110, 150)] },
    "'": { a: 0.3, s: [[[150, 180], [142, 360]]] },
    '「': { a: 0.62, s: [[[600, 110], [300, 116], [306, 560]]] },
    '」': { a: 0.62, s: [[[330, 470], [336, 910], [30, 916]]] },
    '『': { a: 0.7, s: [[[700, 80], [250, 86], [256, 620]], [[610, 236], [416, 240], [420, 500]]] },
    '』': { a: 0.7, s: [[[450, 400], [456, 950], [20, 956]], [[296, 560], [300, 806], [110, 810]]] },
    '（': { a: 0.55, s: [arc(560, 520, 230, 430, 2.05, 4.25, 12)] },
    '）': { a: 0.55, s: [arc(-20, 520, 230, 430, -1.1, 1.1, 12)] },
    '(': { a: 0.42, s: [arc(400, 520, 210, 420, 2.1, 4.2, 12)] },
    ')': { a: 0.42, s: [arc(20, 520, 210, 420, -1.05, 1.05, 12)] },
    '《': { a: 0.68, s: [[[520, 200], [260, 520], [520, 840]], [[660, 200], [400, 520], [660, 840]]] },
    '》': { a: 0.68, s: [[[40, 200], [300, 520], [40, 840]], [[180, 200], [440, 520], [180, 840]]] },
    '—': { a: 1.0, s: [[[40, 525], [990, 515]]] },
    '-': { a: 0.5, s: [[[80, 560], [420, 556]]] },
    '–': { a: 0.62, s: [[[60, 560], [560, 552]]] },
    '…': { a: 1.0, s: [dot(170, 560), dot(500, 560), dot(830, 560)] },
    '·': { a: 0.4, s: [dot(200, 540)] },
    '～': { a: 0.9, s: [[[80, 560], [200, 470], [330, 500], [450, 600], [580, 620], [720, 520]]] },
    '~': { a: 0.75, s: [[[60, 580], [170, 490], [290, 520], [400, 610], [520, 630], [640, 540]]] },
    '/': { a: 0.5, s: [[[420, 160], [80, 900]]] },
    '+': { a: 0.6, s: [[[300, 330], [300, 760]], [[90, 545], [510, 545]]] },
    '%': { a: 0.85, s: [arc(200, 330, 100, 120, 0, 6.4, 12), [[640, 180], [160, 900]], arc(600, 760, 100, 120, 0, 6.4, 12)] },
    '@': { a: 0.95, s: [[[620, 470], [520, 400], [410, 430], [370, 560], [430, 650], [540, 620], [620, 470], [630, 640], [720, 660], [800, 540], [770, 360], [620, 250], [430, 240], [260, 340], [210, 540], [290, 760], [470, 850], [680, 800]]] },
    '♪': { a: 0.6, s: [arc(200, 800, 95, 75, 0, 6.4, 10), [[290, 790], [300, 200], [470, 320]]] },
    '♡': { a: 0.9, s: [[[450, 860], [200, 620], [130, 420], [210, 270], [350, 260], [450, 400], [550, 260], [690, 270], [770, 420], [700, 620], [450, 860]]] },
    // 2026-12-02 自由画布要写价目牌、公告：钱、括号、乘号、温度、箭头、星星、勾（和数字一样高：上到 256，下到基线 900）
    '¥': { a: 0.6, s: [[[100, 262], [300, 560], [500, 258]], [[300, 560], [302, 900]], [[150, 612], [452, 608]], [[150, 742], [452, 738]]] },
    '￥': { a: 0.72, s: [[[160, 262], [370, 560], [580, 258]], [[370, 560], [372, 900]], [[214, 612], [530, 608]], [[214, 742], [530, 738]]] },
    '€': { a: 0.72, s: [arc(440, 580, 250, 320, 5.45, 0.85, 14), [[90, 500], [440, 496]], [[90, 640], [440, 636]]] },
    '【': { a: 0.62, s: [[[586, 110], [322, 114], [328, 930], [590, 934]], [[532, 172], [384, 174], [388, 872], [536, 876]]] },
    '】': { a: 0.62, s: [[[36, 110], [300, 114], [294, 930], [32, 934]], [[90, 172], [238, 174], [234, 872], [86, 876]]] },
    '×': { a: 0.62, s: [[[130, 386], [482, 806]], [[482, 386], [130, 806]]] },
    '°': { a: 0.36, s: [arc(170, 280, 62, 60, -1.6, 4.9, 12)] },
    '℃': { a: 0.98, s: [arc(140, 270, 60, 58, -1.6, 4.9, 12), arc(620, 590, 250, 310, 5.5, 0.78, 14)] },
    '→': { a: 1.0, s: [[[80, 545], [900, 540]], [[720, 400], [905, 542], [722, 690]]] },
    '←': { a: 1.0, s: [[[930, 545], [110, 540]], [[292, 400], [105, 542], [290, 690]]] },
    '↑': { a: 0.6, s: [[[300, 905], [306, 140]], [[150, 320], [306, 134], [462, 322]]] },
    '↓': { a: 0.6, s: [[[300, 128], [306, 892]], [[150, 702], [306, 898], [462, 700]]] },
    '★': { a: 1.0, s: [[[512, 130], [277, 854], [893, 410], [131, 410], [747, 854], [512, 130]]] },
    '☆': { a: 1.0, s: [[[512, 130], [277, 854], [893, 410], [131, 410], [747, 854], [512, 130]]] },
    '✓': { a: 0.82, s: [[[90, 560], [300, 830], [740, 180]]] },
    '√': { a: 0.82, s: [[[90, 560], [300, 830], [740, 180]]] }
  };
  // 中文输入法打出来的全角字母、数字、符号（ＡＢＣ１２３％＋…）：照半角的写。中文自己的全角标点（，。！？：；（）～）不动
  const FW_KEEP = new Set(Array.from('！（），：；？～'));
  const normCh = ch => { const c = ch.codePointAt(0); return c >= 0xFF01 && c <= 0xFF5E && !FW_KEEP.has(ch) ? String.fromCodePoint(c - 0xFEE0) : ch; };
  PUNCT['．'] = PUNCT['.']; PUNCT['﹏'] = PUNCT['～'];
  const SPACE = { ' ': 0.4, '　': 1.0, '\t': 1.2 };
  H.PUNCT_COUNT = Object.keys(PUNCT).length;
  // 这个字写得出来吗（汉字要看数据下没下到：整套数据没下完时，小字库里没有的字也算写不出）。写不出的会画成小方框
  H.canWrite = function (ch) { ch = normCh(ch); return ch === '\n' || ch in SPACE || !!PUNCT[ch] || !!(window.LATIN_DATA && window.LATIN_DATA[ch]) || H.hasHan(ch); };

  /* ---------- 小工具 ---------- */
  const g = P.gauss;
  function bboxOf(strokes) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of strokes) for (const [x, y] of s) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x0 > x1) { x0 = x1 = y0 = y1 = 0; }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  function affine(strokes, cx, cy, sx, sy, rot, tx, ty) {
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const st of strokes) for (const p of st) {
      const x = (p[0] - cx) * sx, y = (p[1] - cy) * sy;
      p[0] = cx + x * c - y * s + tx; p[1] = cy + x * s + y * c + ty;
    }
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const normA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

  /* ---------- 结构守护 ----------
   * 稚拙可以，写错字不行：天≠夫（撇不能从上面那一横穿出去）、己≠已≠巳（横接在竖上的位置不能跑）、
   * 土≠士（两横谁长谁短不能反过来）、十 不能散开。
   * 每个字先把骨架里笔画之间的关系记下来（只算一次）：哪两笔交叉、哪一笔的头接在别的笔上的什么位置、哪两横谁长。
   * 写完第 4 步对一遍：出头太多就剪短、两横长短反了就缩回去；修不了的就换个种子重写，再不行就写规矩一点。 */
  const TOPO = new Map();
  function nearOn(p, s) {          // 点到折线最近的距离 + 最近点在这条线上的位置（从起点量的长度）
    if (s.length === 1) return { d: Math.hypot(p[0] - s[0][0], p[1] - s[0][1]), at: 0 };
    let best = 1e9, at = 0, acc = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L) : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
      if (d < best) { best = d; at = acc + t * L; }
      acc += L;
    }
    return { d: best, at };
  }
  function crossing(A, B) {        // 两笔交叉得最深的一处：交点往四个方向各还有多长
    const LA = P.len(A), LB = P.len(B);
    let best = null, sa = 0;
    for (let i = 1; i < A.length; i++) {
      const a0 = A[i - 1], a1 = A[i], rx = a1[0] - a0[0], ry = a1[1] - a0[1], la = Math.hypot(rx, ry);
      let sb = 0;
      for (let j = 1; j < B.length; j++) {
        const b0 = B[j - 1], b1 = B[j], sx = b1[0] - b0[0], sy = b1[1] - b0[1], lb = Math.hypot(sx, sy);
        const den = rx * sy - ry * sx;
        if (Math.abs(den) > 1e-9) {
          const qx = b0[0] - a0[0], qy = b0[1] - a0[1];
          const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            const pa = sa + t * la, pb = sb + u * lb, depth = Math.min(pa, LA - pa, pb, LB - pb);
            if (!best || depth > best.depth) best = { depth, pa, qa: LA - pa, pb, qb: LB - pb };
          }
        }
        sb += lb;
      }
      sa += la;
    }
    return best;
  }
  const boxNear = (a, b, m) => !(a.x1 + m < b.x0 || b.x1 + m < a.x0 || a.y1 + m < b.y0 || b.y1 + m < a.y0);
  function topoOf(ch, getSrc) {
    let T = TOPO.get(ch);
    if (T) return T;
    const src = getSrc(), n = src.length, bbs = src.map(s => bboxOf([s])), lens = src.map(s => P.len(s));
    const cross = new Map(), hp = [], tj = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const c = boxNear(bbs[i], bbs[j], 2) ? crossing(src[i], src[j]) : null;
      if (c && c.depth > 0) cross.set(i * 64 + j, c.depth);
    }
    // 一笔的头/尾接在另一笔的中段（像「天」的撇头顶着第一横的中间、「土」的竖脚踩在底横中间）
    for (let i = 0; i < n; i++) {
      if (src[i].length < 2 || lens[i] < 60) continue;
      for (const e of [0, 1]) {
        const p = e ? src[i][src[i].length - 1] : src[i][0];
        for (let j = 0; j < n; j++) {
          if (j === i || lens[j] < 150 || src[j].length < 2 || !boxNear(bbs[i], bbs[j], 52)) continue;
          const r = nearOn(p, src[j]);
          if (r.d > 50) continue;
          const t = r.at / lens[j];
          if (t < 0.2 || t > 0.8) continue;
          const k = nearSeg(p, src[j]), A = src[j][k], B = src[j][k + 1];
          const ux = B[0] - A[0], uy = B[1] - A[1], ul = Math.hypot(ux, uy) || 1;
          const bp = bodyPoint(src[i], e, 45), sb = ((bp[0] - A[0]) * uy - (bp[1] - A[1]) * ux) / ul;
          if (Math.abs(sb) >= 6) tj.push({ i, e, j, sg: Math.sign(sb) });
        }
      }
    }
    const types = src.map(s => classify(s).type);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (types[i] !== 'h' || types[j] !== 'h' || Math.abs(bbs[i].cy - bbs[j].cy) < 60) continue;
      const sI = lens[i] < lens[j] ? i : j, lI = sI === i ? j : i, r = lens[sI] / lens[lI];
      if (r < 0.8) hp.push({ s: sI, l: lI, r });
    }
    const hh = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (types[i] !== 'h' || types[j] !== 'h' || Math.abs(bbs[i].cy - bbs[j].cy) > 60) continue;
      const [l, r] = bbs[i].cx < bbs[j].cx ? [i, j] : [j, i];
      if (bbs[r].x0 - bbs[l].x1 > 40) hh.push({ l, r });
    }
    T = { cross, hp, tj, types, lens, hh };
    TOPO.set(ch, T);
    return T;
  }
  function trimStart(s, cut) {     // 从起点剪掉 cut 那么长
    let acc = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + L >= cut) { const t = (cut - acc) / (L || 1); s.splice(0, i, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); return; }
      acc += L;
    }
  }
  const trimEnd = (s, cut) => { s.reverse(); trimStart(s, cut); s.reverse(); };
  // f 沿着笔画往里是变大的：把开头 f < target 的那一截剪掉（边界插值）
  function cutStartWhere(s, f, target) {
    if (s.length < 2 || f(s[0]) >= target) return true;
    for (let i = 1; i < s.length; i++) {
      const fb = f(s[i]);
      if (fb >= target) { const a = s[i - 1], b = s[i], fa = f(a), t = (target - fa) / ((fb - fa) || 1); s.splice(0, i, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); return true; }
    }
    return false;
  }
  const cutEndWhere = (s, f, target) => { s.reverse(); const ok = cutStartWhere(s, f, target); s.reverse(); return ok; };
  function nearSeg(p, s) {
    let best = 1e9, k = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
      if (d < best) { best = d; k = i - 1; }
    }
    return k;
  }
  function bodyPoint(s, e, dist) {   // 从起点（e=0）或终点（e=1）往笔画里走 dist 那么远
    const pts = e ? s.slice().reverse() : s;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + L >= dist) { const t = (dist - acc) / (L || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
      acc += L;
    }
    return pts[pts.length - 1];
  }
  // 对照骨架检查、能修就修；返回修不了的地方有几处
  function guard(T, st, o) {
    const n = st.length;
    let bad = 0, split0 = 0, eps1 = 5, snap1 = 0.6;
    const bbs = st.map(s => bboxOf([s]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const cs = T.cross.get(i * 64 + j) || 0;
      const close = boxNear(bbs[i], bbs[j], 2);
      let c = close ? crossing(st[i], st[j]) : null;
      if (cs > 45) { if (o && o.skipCross && cs < 90 && o.skipCross.has(i * 64 + j)) continue; if (!c || c.depth < Math.min(15, cs * 0.25)) bad++; continue; }   // 原来明明交叉（十、艹、女），写散了（浅的、本来就是「接口」的交叉交给笔迹模型的接口规则）
      if (cs >= 20 || !c) continue;
      for (let pass = 0; pass < 2 && c; pass++) {                       // 原来不交叉，现在穿出去了
        const arms = [[c.pa, i, 0], [c.qa, i, 1], [c.pb, j, 0], [c.qb, j, 1]].sort((a, b) => a[0] - b[0]);
        const [poke, k, end] = arms[0];
        const host = k === i ? Math.min(c.pb, c.qb) : Math.min(c.pa, c.qa);
        const mid = host > 70;                 // 穿过另一笔的中段（像「夫」）要严；两笔在角上交叉（像「口」的角）宽一点
        if (poke <= (mid ? 40 : 75)) break;
        if (poke > 260) { bad++; break; }      // 不是出头，是真的交叉了：修不了
        (end ? trimEnd : trimStart)(st[k], poke - (mid ? 22 : 45));
        c = crossing(st[i], st[j]);
      }
    }
    for (const r of T.tj) {
      const sI = st[r.i], hJ = st[r.j];
      if (!sI || !hJ || sI.length < 2 || hJ.length < 2) continue;
      const p = r.e ? sI[sI.length - 1] : sI[0];
      const k = nearSeg(p, hJ), A = hJ[k], B = hJ[k + 1];
      const ux = B[0] - A[0], uy = B[1] - A[1], ul = Math.hypot(ux, uy) || 1;
      const sd = q => ((q[0] - A[0]) * uy - (q[1] - A[1]) * ux) / ul;
      const sg = r.sg, f = q => sd(q) * sg;
      if (f(p) < -24) {                                   // 撇头从第一横上面冒出去了（天→夫）：剪回来，只留一点点
        const ok = r.e ? cutEndWhere(sI, f, -10) : cutStartWhere(sI, f, -10);
        if (!ok) bad++;
      }
      if (T.types[r.j] === 'h') {                         // 接口滑到横的两头（或者滑出去了）：把横补长，让它还接在中段
        const H0 = hJ[0], H1 = hJ[hJ.length - 1];
        const vx = H1[0] - H0[0], vy = H1[1] - H0[1], L = Math.hypot(vx, vy) || 1, wx = vx / L, wy = vy / L;
        const q = r.e ? sI[sI.length - 1] : sI[0];
        const proj = (q[0] - H0[0]) * wx + (q[1] - H0[1]) * wy, m = 0.16 * L;
        if (proj < m) { const d = m - proj; hJ[0] = [H0[0] - wx * d, H0[1] - wy * d]; }
        else if (proj > L - m) { const d = proj - (L - m); hJ[hJ.length - 1] = [H1[0] + wx * d, H1[1] + wy * d]; }
      }
    }
    for (let i = 0; i < n; i++) {               // 一笔写得太短（只剩不到六成），这一笔就等于没写
      if (T.lens[i] > 180 && P.len(st[i]) < T.lens[i] * (o && o.minLen || 0.6)) bad++;
    }
    for (const h of T.hh) {                     // 同一高度原来分开的两横，不许连成一横
      const a = bboxOf([st[h.l]]), b = bboxOf([st[h.r]]);
      if (b.x0 - a.x1 < 18 && Math.abs(a.cy - b.cy) < 50) bad++;
    }
    for (const h of T.hp) {                    // 「土」「士」：两横的长短不能反
      const ls = P.len(st[h.s]), ll = P.len(st[h.l]);
      if (ls / ll > Math.min(0.77, h.r + 0.15)) { const k = Math.min(0.74, h.r + 0.1) * ll / ls, bb = bboxOf([st[h.s]]); affine([st[h.s]], bb.cx, bb.cy, k, k, 0, 0, 0); }
    }
    return bad;
  }

  /* ---------- 笔迹人格 ----------
   * 一组「这个人写字的习惯」。数值都在 1 附近或 0 附近，乘上稚拙度才起作用。 */
  const DNA_KEYS = ['slant', 'hTilt', 'vSlant', 'hLen', 'naLen', 'naFlat', 'hook', 'compGap', 'radical', 'aspect', 'flat', 'sizeVar', 'baseVar', 'track', 'overshoot', 'steady', 'weight', 'dot', 'loose'];
  H.writer = function (seed, over) {
    const r = P.rng((seed >>> 0) * 2654435761 + 17);
    const d = {
      seed,
      slant: g(r) * 0.03,                 // 整个字往哪边歪（弧度，正 = 顺时针 = 往右下歪）
      hTilt: -0.035 + g(r) * 0.03,        // 横的倾斜：负 = 往上翘
      vSlant: g(r) * 0.035,               // 竖的倾斜
      hLen: 1 + g(r) * 0.07,              // 横写长还是写短
      naLen: 1 + Math.abs(g(r)) * 0.16,   // 捺拉多长
      naFlat: r() * 0.45,                 // 捺压得多平
      hook: 0.55 + r() * 0.9,             // 钩：<0.75 常常忘了写，>1.25 写得特别大
      compGap: 0.5 + r() * 0.9,           // 左右/上下两半分家的程度
      radical: g(r) * 0.07,               // 偏旁写大(+)还是写小(-)
      aspect: 1 + g(r) * 0.05,            // 字宽(>1)还是瘦(<1)
      flat: r() * 0.07,                   // 字扁不扁
      sizeVar: 0.7 + r() * 0.6,           // 字一会儿大一会儿小
      baseVar: 0.7 + r() * 0.6,           // 基线跳不跳
      track: 0.09 + r() * 0.12,           // 字距
      overshoot: 6 + g(r) * 12,           // 出头(+) / 碰不到(-)
      steady: 0.75 + r() * 0.55,          // 手抖程度
      weight: 1 + g(r) * 0.06,            // 下笔轻重
      dot: ['dot', 'tick', 'dash'][Math.floor(r() * 3)], // 点怎么写
      loose: 0.8 + r() * 0.4              // 笔画之间松不松（每一笔整体挪动的幅度）
    };
    return Object.assign(d, over || {});
  };
  // 几个写字的人（给网站用）。c 是认真程度，跟「拿去用」里的字体一样：认真的小学生 0.68、小芽 0.9（小芽原来 1.05，做字体时收到 0.9，网站也跟着改）
  H.PERSONAS = {
    kid: { name: '认真的小学生', c: 0.68, dna: { seed: 7, slant: 0.0, hTilt: -0.15, vSlant: 0.0, hLen: 1.06, naLen: 1.2, naFlat: 0.2, hook: 1.1, compGap: 0.9, radical: 0.02, aspect: 1.0, flat: 0.02, sizeVar: 0.85, baseVar: 0.8, track: 0.16, overshoot: 8, steady: 0.8, weight: 1.0, dot: 'tick', loose: 0.9 } },
    lefty: { name: '用左手写字的店长', c: 0.92, dna: { seed: 21, slant: -0.15, hTilt: 0.035, vSlant: -0.07, hLen: 0.92, naLen: 1.0, naFlat: 0.05, hook: 0.6, compGap: 1.2, radical: -0.06, aspect: 0.9, flat: 0.0, sizeVar: 1.5, baseVar: 1.45, track: 0.15, overshoot: -8, steady: 2.0, weight: 1.06, dot: 'dot', loose: 1.35 } },
    rush: { name: '赶着下班的阿杰', c: 0.74, dna: { seed: 33, slant: 0.14, hTilt: -0.06, vSlant: 0.1, hLen: 1.05, naLen: 1.5, naFlat: 0.35, hook: 0.45, compGap: 0.55, radical: 0.0, aspect: 1.04, flat: 0.1, sizeVar: 0.7, baseVar: 0.7, track: 0.07, overshoot: 18, steady: 1.1, weight: 0.94, dot: 'dash', loose: 0.8 } },
    sprout: { name: '刚学写字的小芽', c: 0.9, dna: { seed: 45, slant: 0.0, hTilt: -0.02, vSlant: 0.02, hLen: 1.02, naLen: 1.05, naFlat: 0.2, hook: 1.6, compGap: 1.45, radical: 0.12, aspect: 1.05, flat: 0.0, sizeVar: 1.9, baseVar: 1.7, track: 0.22, overshoot: 14, steady: 1.2, weight: 1.08, dot: 'dot', loose: 1.4 } }
  };
  H.DEFAULT_DNA = H.PERSONAS.kid.dna;

  /* 把人格翻译成「老师的评语」：挑最明显的几条 */
  H.describe = function (d, n) {
    const notes = [];
    const add = (score, text) => { if (score > 0) notes.push({ score, text }); };
    add((-0.045 - d.hTilt) / 0.02, '写横总往上翘');
    add((d.hTilt - 0.0) / 0.02, '横老是往下掉');
    add((d.naLen - 1.15) / 0.08, '捺拉得特别长');
    add((0.75 - d.hook) / 0.15, '钩经常忘了写');
    add((d.hook - 1.25) / 0.15, '钩写得特别大');
    add((d.compGap - 1.1) / 0.2, '左右两半总是分家');
    add((d.sizeVar - 1.2) / 0.15, '字一会儿大一会儿小');
    add((d.slant - 0.03) / 0.02, '字往右边倒');
    add((-0.03 - d.slant) / 0.02, '字往左边倒');
    add((d.track - 0.17) / 0.03, '字和字隔得很开');
    add((0.11 - d.track) / 0.02, '字挤在一起');
    add((d.steady - 1.25) / 0.15, '手有一点抖');
    add((d.flat - 0.05) / 0.015, '字有点扁');
    add((d.overshoot - 15) / 5, '笔画老出头');
    add((-2 - d.overshoot) / 4, '笔画常常碰不到');
    add((d.radical - 0.05) / 0.02, '偏旁写得比较大');
    add((-0.04 - d.radical) / 0.02, '偏旁写得小小的');
    if (d.dot === 'dash') notes.push({ score: 0.4, text: '点写成一小横' });
    if (d.dot === 'dot') notes.push({ score: 0.3, text: '点就是一个小圆点' });
    if (d.dot === 'tick') notes.push({ score: 0.2, text: '点都是斜斜的一下' });
    notes.sort((a, b) => b.score - a.score);
    return notes.slice(0, n || 3).map(x => x.text);
  };

  /* ---------- 笔画类型（看几何形状判断） ---------- */
  function classify(pts) {
    const L = P.len(pts);
    const a = pts[0], b = pts[pts.length - 1];
    const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const s = P.rdp(pts, 26);
    const seg = [];
    for (let i = 1; i < s.length; i++) { const dx = s[i][0] - s[i - 1][0], dy = s[i][1] - s[i - 1][1]; seg.push({ dx, dy, len: Math.hypot(dx, dy), ang: Math.atan2(dy, dx) }); }
    let hook = false;
    if (seg.length >= 2) {
      const last = seg[seg.length - 1], prev = seg[seg.length - 2];
      if (last.len < Math.max(95, L * 0.24) && Math.abs(normA(last.ang - prev.ang)) > 1.55) hook = true;
    }
    const deg = x => x * 180 / Math.PI;
    // 捺：第一段往右下走、最后一段不往上挑（「厶」的撇折、各种提都不是捺；当成捺会被「尾巴往下」掰坏）
    const naShape = seg.length > 0 && seg.every(q => q.len < L * 0.15 || (deg(q.ang) <= 100 && deg(q.ang) >= -12));   // 没有一段像样的往左下走或往上挑
    let type = 'other';
    if (L < 150 && seg.length <= 2 && !hook) type = 'dot';
    else if (chord / (L || 1) > 0.9 || seg.length === 1) {
      const an = deg(Math.atan2(b[1] - a[1], b[0] - a[0]));
      if (an > -22 && an < 24) type = 'h';
      else if (an >= 62 && an <= 114) type = 'v';
      else if (an > 114 && an < 175) type = 'pie';
      else if (an >= 24 && an < 62) type = L > 170 ? (naShape ? 'na' : 'other') : 'dot';
      else if (an <= -22 && an > -80) type = 'ti';
    } else {
      const a0 = deg(seg[0].ang);
      if (a0 > -22 && a0 < 24) type = 'hz';
      else if (a0 >= 62 && a0 <= 114) type = 'vz';
      else if (a0 > 114) type = 'pz';
      // 楷体的捺带波浪：几段方向都差不多朝右下
      const an = deg(Math.atan2(b[1] - a[1], b[0] - a[0]));
      if (an >= 20 && an < 62 && L > 250 && !hook && naShape) type = 'na';
    }
    return { type, hook, L };
  }
  H.classify = classify;

  /* ---------- 各步骤 ---------- */
  // 1. 拉直 + 横平竖直（段长保持，后面的点跟着走）
  function straighten(pts, c, r, eps, snap) {
    let p = eps > 0 ? P.rdp(pts, eps) : pts.map(q => q.slice());
    if (p.length < 2) return p;
    const out = [p[0].slice()];
    for (let i = 1; i < p.length; i++) {
      const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1];
      let L = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
      const axis = Math.round(th / (Math.PI / 2)) * (Math.PI / 2);
      const dd = th - axis;
      if (Math.abs(dd) < 0.27) th = axis + dd * (1 - snap);
      th += g(r) * 0.045 * c;
      L *= 1 + g(r) * 0.08 * c;
      const q = out[i - 1];
      out.push([q[0] + Math.cos(th) * L, q[1] + Math.sin(th) * L]);
    }
    return out;
  }
  // 3. 按笔画类型加上这个人的习惯
  function habit(pts, cls, d, c, r) {
    if (pts.length < 2) return pts;
    const k = c;                         // 习惯的强度跟着稚拙度走
    const bb = bboxOf([pts]);
    const rotAbout = (cx, cy, a) => affine([pts], cx, cy, 1, 1, a, 0, 0);
    const n = pts.length;
    switch (cls.type) {
      case 'h': case 'ti':
        rotAbout(bb.cx, bb.cy, d.hTilt * k + g(r) * 0.02 * k);
        affine([pts], bb.cx, bb.cy, 1 + (d.hLen - 1) * k * 1.4, 1, 0, 0, 0);
        break;
      case 'hz':
        rotAbout(pts[0][0], pts[0][1], d.hTilt * k * 0.7);
        break;
      case 'v': case 'vz':
        rotAbout(pts[0][0], pts[0][1], d.vSlant * k);          // 正数 = 往右倒（和 slant 同一个方向）
        break;
      case 'na': {
        // 捺：拉长一点、压平一点。但整笔至少还往下 24°，尾巴至少往下 17°，最多伸出 0.12 个字宽
        const a = pts[0], b = pts[n - 1];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const flat = Math.max(0, Math.min(ang * d.naFlat * k, ang - 0.42));
        rotAbout(a[0], a[1], -flat);
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const e = Math.min((d.naLen - 1) * k * L * 1.3, EM * (cls.top ? 0.025 : 0.12));
        const p1 = pts[n - 1], p0 = pts[n - 2];
        const l2 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
        p1[0] += (p1[0] - p0[0]) / l2 * e; p1[1] += (p1[1] - p0[1]) / l2 * e;
        tailDown(pts, 0.3);
        break;
      }
      case 'dot': {
        const a = pts[0], b = pts[n - 1];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        if (d.dot === 'dot') { const s = 0.35 + 0.4 * (1 - k); pts.length = 0; pts.push([mx - (b[0] - a[0]) * s / 2, my - (b[1] - a[1]) * s / 2], [mx + (b[0] - a[0]) * s / 2, my + (b[1] - a[1]) * s / 2]); }
        else if (d.dot === 'dash') { const a0 = Math.atan2(b[1] - a[1], b[0] - a[0]); const ang = L < 120 ? a0 * (1 - 0.6 * k) : a0; const l = L * (1 + (L < 120 ? 0.3 : 0.1) * k); pts.length = 0; pts.push([mx - Math.cos(ang) * l / 2, my - Math.sin(ang) * l / 2], [mx + Math.cos(ang) * l / 2, my + Math.sin(ang) * l / 2]); }
        else { pts.length = 0; pts.push([a[0], a[1]], [b[0], b[1]]); }
        break;
      }
      default: break;
    }
    // 钩：写大、写小，或者干脆忘了写
    if (cls.hook && pts.length >= 3) {
      const m = pts.length;
      const h = d.hook;
      if (h < 0.75 && r() < (0.75 - h) * 2.2 * k) pts.pop();
      else {
        const s = 1 + (h - 1) * k;
        const p1 = pts[m - 1], p0 = pts[m - 2];
        p1[0] = p0[0] + (p1[0] - p0[0]) * s; p1[1] = p0[1] + (p1[1] - p0[1]) * s;
      }
    }
    return pts;
  }
  // 尾巴往下：最后一段的角度至少 minA（弧度，y 向下为正）
  function tailDown(pts, minA) {
    const n = pts.length; if (n < 2) return;
    const p1 = pts[n - 1], p0 = pts[n - 2];
    const ta = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    if (ta >= minA || ta < -Math.PI / 2) return;
    const tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    p1[0] = p0[0] + Math.cos(minA) * tl; p1[1] = p0[1] + Math.sin(minA) * tl;
  }
  // 4. 起笔收笔：出头或者没碰到
  function ends(pts, c, r, bias) {
    if (pts.length < 2) return pts;
    const ext = (a, b, k) => {
      const dx = a[0] - b[0], dy = a[1] - b[1], L = Math.hypot(dx, dy) || 1;
      const e = Math.max(-L * 0.4, k);
      a[0] += dx / L * e; a[1] += dy / L * e;
    };
    const n = pts.length;
    ext(pts[0], pts[1], (bias + g(r) * 30) * c);
    ext(pts[n - 1], pts[n - 2], (bias + g(r) * 36) * c);
    return pts;
  }

  // 被笔画围起来的空白有几块（笔宽 0.085 个字宽，16 个单位一格；太小的不算）
  const HOLE_PEN = EM * 0.085, CELL = 16;
  function holesOf(strokes) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of strokes) for (const p of s) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    if (x0 > x1) return 0;
    const pad = Math.ceil(HOLE_PEN / CELL) + 2;
    const W = Math.ceil((x1 - x0) / CELL) + pad * 2, Hh = Math.ceil((y1 - y0) / CELL) + pad * 2;
    const g = new Uint8Array(W * Hh), r = HOLE_PEN / 2 / CELL, r2 = r * r, ox = x0 / CELL - pad, oy = y0 / CELL - pad;
    for (const st of strokes) for (let i = 0; i < st.length; i++) {
      const a = st[i > 0 ? i - 1 : 0], b = st[i];
      const ax = a[0] / CELL - ox, ay = a[1] / CELL - oy, dx = b[0] / CELL - ox - ax, dy = b[1] / CELL - oy - ay, L2 = dx * dx + dy * dy;
      const gx0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - r)), gx1 = Math.min(W - 1, Math.ceil(Math.max(ax, ax + dx) + r));
      const gy0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - r)), gy1 = Math.min(Hh - 1, Math.ceil(Math.max(ay, ay + dy) + r));
      for (let y = gy0; y <= gy1; y++) for (let x = gx0; x <= gx1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        let t = L2 ? (px * dx + py * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t, ey = py - dy * t;
        if (ex * ex + ey * ey <= r2) g[y * W + x] = 1;
      }
    }
    const stack = [];
    const fill = (k0, mark) => {
      let n = 0; g[k0] = mark; stack.push(k0);
      while (stack.length) {
        const k = stack.pop(), x = k % W; n++;
        if (x > 0 && !g[k - 1]) { g[k - 1] = mark; stack.push(k - 1); }
        if (x < W - 1 && !g[k + 1]) { g[k + 1] = mark; stack.push(k + 1); }
        if (k >= W && !g[k - W]) { g[k - W] = mark; stack.push(k - W); }
        if (k < W * (Hh - 1) && !g[k + W]) { g[k + W] = mark; stack.push(k + W); }
      }
      return n;
    };
    fill(0, 2);                                       // 外面
    let holes = 0;
    for (let k = 0; k < W * Hh; k++) if (!g[k] && fill(k, 3) >= 6) holes++;
    return holes;
  }
  H.holesOf = holesOf;
  // 上下两部分笔画之间最近的距离（不看外框，看笔画本身）
  function compClear(strokes, comps) {
    const A = [], B = [];
    strokes.forEach((st, i) => { if (comps[i] === 0) A.push(st); else if (comps[i] === 1) B.push(st); });
    if (!A.length || !B.length) return 1e9;
    let m = 1e9;
    for (const a of A) {
      const pts = a.length > 1 ? P.resample(a, 24) : a;
      for (const p of pts) for (const b of B) { const d = nearOn(p, b).d; if (d < m) m = d; }
    }
    return m;
  }
  function splitOf(strokes, comps, dec) {
    if (!(dec >= 1 && dec <= 4)) return 0;
    const g0 = strokes.filter((s, i) => comps[i] === 0), g1 = strokes.filter((s, i) => comps[i] === 1);
    if (!g0.length || !g1.length) return 0;
    const a = bboxOf(g0), b = bboxOf(g1);
    return (dec === 1 || dec === 3) ? b.x0 - a.x1 : b.y0 - a.y1;
  }
  /* ---------- 生成一个字（em 坐标，0..EM） ----------
   * opt: { c 稚拙度, dna 人格, seed 这个字的种子, upto 只做到第几步(0..5), straight }
   * 返回 { kind, ch, strokes:[[ [x,y],… ]], types, adv, bb, ns } */
  function glyphOnce(ch, opt) {
    opt = opt || {};
    let c = opt.c == null ? 0.72 : opt.c;
    let bad = 0, split0 = 0, eps1 = 5, snap1 = 0.6;
    const vary = opt.vary == null ? 1 : opt.vary;
    const d = opt.dna || H.DEFAULT_DNA;
    const seed = (opt.seed >>> 0) || P.hash(ch, 1);
    const upto = opt.upto == null ? 9 : opt.upto;
    const R = k => P.rng((seed ^ Math.imul(k + 1, 0x9E3779B1)) >>> 0);
    const rStraight = R(1), rComp = R(2), rHabit = R(3), rEnds = R(4), rOrder = R(5), rWhole = R(6), rSize = R(7);
    if (ch in SPACE) return { kind: 'space', ch, strokes: [], types: [], adv: SPACE[ch] * EM * (1 + (rSize() - 0.5) * 0.5 * c), bb: bboxOf([]), ns: 0 };

    let strokes = null, kind = 'han', dec = 0, comps = null;
    const gl = H.hasHan(ch) ? H.han(ch) : null;
    if (gl) {
      dec = gl.dec;
      // 笔画越多越难认：变形收一点
      c = c * clamp(1.25 - gl.strokes.length / 22, 0.55, 1);
      strokes = gl.strokes.map(s => s.pts.map(p => p.slice()));
      comps = gl.strokes.map(s => s.comp);
      split0 = splitOf(strokes, comps, dec);
    } else if (PUNCT[ch]) {
      kind = 'punct';
      strokes = PUNCT[ch].s.map(s => s.map(p => p.slice()));
    } else if (window.LATIN_DATA && window.LATIN_DATA[ch]) {
      kind = 'latin';
      const L = window.LATIN_DATA[ch], k = 0.92;
      strokes = L.s.map(s => s.map(([x, y]) => [x * k + 30, 900 + y * k]));
      if (!strokes.length) return { kind: 'space', ch, strokes: [], types: [], adv: L.a * k * (1 + (rSize() - 0.5) * 0.4 * c), bb: bboxOf([]), ns: 0 };
    } else {
      kind = 'unknown';      // 没有笔画数据：画个小方框（像不会写，画了个框）
      strokes = [[[220, 260], [800, 256], [806, 820], [214, 826], [220, 250]]];
    }
    const types = kind === 'han' ? strokes.map(classify) : strokes.map(() => ({ type: 'other', hook: false }));

    /* 1. 拉直 */
    if (upto >= 1) {
      const eps = kind === 'latin' ? 4 + 10 * c : kind === 'han' ? 5 + (opt.straight == null ? 58 : opt.straight) * c : 0;
      const snap = kind === 'han' ? 0.6 + 0.35 * c : 0.2;
      eps1 = eps; snap1 = snap;
      strokes = strokes.map(s => straighten(s, (kind === 'han' ? c : c * 0.6) * vary, rStraight, eps, snap));
    }
    const bbS = bboxOf(strokes);   // 骨架拉直以后的宽度：后面横、捺伸出去的界线以它为准
    /* 2. 部件：分家、大小不一 */
    if (upto >= 2 && kind === 'han' && comps && c > 0) {
      const groups = {};
      strokes.forEach((s, i) => { const k = comps[i]; (groups[k] = groups[k] || []).push(s); });
      const keys = Object.keys(groups).filter(k => k !== '3');
      if (keys.length > 1) {
        // 上下结构透口气：骨架里两部分挨得比笔还近（「茶」的草字头和「人」），写的时候多拉开一点，小字号下才不会粘在一起
        let breathe = 0;
        if ((dec === 2 || dec === 4) && gl) {
          const T2 = topoOf(ch, () => gl.strokes.map(q => q.pts));
          if (T2.clear0 == null) T2.clear0 = compClear(gl.strokes.map(q => q.pts), comps);
          if (T2.clear0 >= 25 && T2.clear0 < 1e9) breathe = Math.max(0, 95 - T2.clear0) * 0.6;   // 两部分交叉在一起的（「果」）不拉
        }
        const gap = (0.45 + rComp() * 0.5) * 42 * c * d.compGap + breathe;
        const enc = dec >= 5 ? 0.35 : 1;          // 包围结构：只轻轻晃，不然「旬」会散成「印」
        for (const k of keys) {
          const gs = groups[k], bb = bboxOf(gs);
          const idx = +k;
          let sc = 1 + g(rComp) * 0.11 * c * vary * enc;
          if (idx === 0 && (dec === 1 || dec === 3)) sc *= 1 + d.radical * c * 2;   // 偏旁的大小习惯
          const stack = dec === 2 || dec === 4;   // 上下结构：左右错开会像断成两截，少挪一点
          let tx = g(rComp) * 20 * c * vary * enc * d.loose * (stack ? 0.35 : 1), ty = g(rComp) * 20 * c * vary * enc * d.loose;
          if (dec === 1 || dec === 3) tx += (idx === 0 ? -gap : idx === 1 && dec === 1 ? gap : (idx - 1) * gap);
          if (dec === 2 || dec === 4) ty += (idx === 0 ? -gap : idx === 1 && dec === 2 ? gap : (idx - 1) * gap);
          // 随机挪动只许让两部分分开，不许挤到一起（「茶」的草字头压到「人」上）
          if (dec === 1 || dec === 2) {
            const away = idx === 0 ? -1 : 1, m = gap * 0.25;
            if (dec === 1) tx = away < 0 ? Math.min(tx, -m) : Math.max(tx, m);
            else ty = away < 0 ? Math.min(ty, -m) : Math.max(ty, m);
          }
          affine(gs, bb.cx, bb.cy, sc * (1 + g(rComp) * 0.04 * c), sc * (1 + g(rComp) * 0.04 * c), g(rComp) * 0.035 * c * enc, tx, ty);
        }
      }
    }
    /* 3. 习惯 */
    if (kind === 'han' && comps && (dec === 2 || dec === 4)) types.forEach((t, i) => { if (comps[i] === 0) t.top = true; });   // 上半部分
    if (upto >= 3 && kind === 'han') strokes = strokes.map((s, i) => habit(s, types[i], d, c, rHabit));
    /* 4. 起收笔 + 每一笔整体挪一点 */
    if (upto >= 4) {
      strokes = strokes.map(s => {
        if (kind === 'han') ends(s, c * Math.sqrt(vary), rEnds, d.overshoot);
        const bb = bboxOf([s]);
        const ls = 1 + Math.max(-0.08, g(rEnds) * 0.1 * c * vary);
        affine([s], bb.cx, bb.cy, ls, ls, g(rEnds) * 0.04 * c * vary, g(rEnds) * 15 * c * vary * d.loose, g(rEnds) * 15 * c * vary * d.loose);
        return s;
      });
      if (kind === 'han') {
        const lim0 = bbS.x0 - EM * 0.02, lim1 = bbS.x1 + EM * 0.05;   // 横、捺不许伸出去太多（大字号下会读成多了一个「一」）
        strokes.forEach((st, i) => {
          const ty = types[i] && types[i].type;
          if (ty !== 'h' && ty !== 'hz' && ty !== 'na' && ty !== 'ti') return;
          // 把整笔按比例收回到界线里（只动 x，保持形状）
          let x0 = 1e9, x1 = -1e9; st.forEach(([x]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); });
          if (x0 >= lim0 && x1 <= lim1) return;
          const nx0 = Math.max(x0, lim0), nx1 = Math.min(x1, lim1);
          const k2 = (nx1 - nx0) / Math.max(1, x1 - x0);
          st.forEach(p => { p[0] = nx0 + (p[0] - x0) * k2; });
        });
        if (gl) {
          bad = guard(topoOf(ch, () => gl.strokes.map(q => q.pts)), strokes);
          // 两个部件比骨架里多叠了一大截（「天」的「大」顶到「一」上面去）：算写坏了，换种子。在「歪一点」之前量（错切会让左右两半的框看起来叠在一起）
          if (comps && (dec === 2 || dec === 4)) {   // 只管上下结构：左右结构里左边的提、捺伸到右边底下是正常的
            if (splitOf(strokes, comps, dec) - split0 < -45) bad++;
            const T = topoOf(ch, () => gl.strokes.map(q => q.pts));
            if (T.clear0 == null) T.clear0 = compClear(gl.strokes.map(q => q.pts), comps);
            if (T.clear0 >= 40 && T.clear0 < 1e9 && compClear(strokes, comps) < Math.max(18, T.clear0 * 0.45)) bad++;   // 上下两部分挤到一起（「茶」的草字头碰到「人」）
          }
          // 己（开口）/ 已（半口）/ 巳（闭口）：竖弯钩的起笔高度卡在锚点范围里；右下角保持开口
          if (gl.anchor && gl.anchor.length >= 5) {
            const [ci, bi, ai, lo, hi] = gl.anchor, v = strokes[ci], hb = strokes[bi], ha = strokes[ai];
            if (v && hb && ha && v.length > 1 && hb.length > 1 && ha.length > 1) {
              const ya = ha[0][1], yb = Math.min(hb[0][1], hb[hb.length - 1][1]), gap = Math.max(40, yb - ya);
              const ylo = ya + lo * gap, yhi = ya + hi * gap;
              if (v[0][1] < ylo) cutStartWhere(v, q => q[1], ylo);                       // 起笔太高：剪下来
              else if (v[0][1] > yhi) {                                                    // 起笔太低：顺着起笔方向往上补
                const dx = v[0][0] - v[1][0], dy = v[0][1] - v[1][1];
                v[0] = dy < -1e-3 ? [v[0][0] + dx * (yhi - v[0][1]) / dy, yhi] : [v[0][0], yhi];
              }
              const ybot = Math.max(...v.map(q => q[1]));
              const hookLim = yb + 0.45 * (ybot - yb);
              if (v[v.length - 1][1] < hookLim) cutEndWhere(v, q => q[1], hookLim);       // 钩不许翘到中间那一横
              if (ha[ha.length - 1][1] > yb + 14) cutEndWhere(ha, q => -q[1], -(yb + 14)); // 横折的竖不许伸下去把右边封上
            }
          }
        }
      }
      // 笔顺不按规矩：偶尔反着写、偶尔两笔对调（只影响动画）
      if (kind === 'han' && c > 0 && !opt.keepOrder) {
        strokes.forEach((s, i) => { if (rOrder() < 0.12 * c && s.length > 1) strokes[i] = s.reverse(); });
        for (let i = 0; i + 1 < strokes.length; i++) if (rOrder() < 0.07 * c) { const t = strokes[i]; strokes[i] = strokes[i + 1]; strokes[i + 1] = t; const tt = types[i]; types[i] = types[i + 1]; types[i + 1] = tt; i++; }
      }
    }
    /* 5. 整个字：歪一点、扁一点 */
    if (upto >= 5) {
      const rot = d.slant * c * 0.3 + g(rWhole) * (kind === 'latin' ? 0.1 : 0.05) * c * vary;
      const flat = 1 - (d.flat + rWhole() * 0.04) * c;
      const wide = d.aspect * (1 + g(rWhole) * 0.05 * c * vary);
      const cy0 = kind === 'latin' ? 700 : EM / 2;
      affine(strokes, EM / 2, cy0, wide, flat, rot, 0, 0);
      const shear = d.slant * c * 1.2;
      if (shear) for (const st of strokes) for (const p of st) p[0] -= (p[1] - cy0) * shear;
      if (kind === 'han' && gl) {
        const T = topoOf(ch, () => gl.strokes.map(q => q.pts));
        if (T.holes == null) T.holes = holesOf(gl.strokes.map(q => q.pts));
        const h = holesOf(strokes);
        if (h > T.holes) {
          // 骨架的笔画中线在接口处本来就是断开的，「拉直」也会让缝合上或张开：
          // 拿同样拉直、但不带随机的骨架当参照——只有个人习惯多封出来的口才算写坏
          const key = eps1.toFixed(0) + ':' + snap1.toFixed(2);
          T.ref = T.ref || {};
          if (T.ref[key] == null) { const z = () => 0.5; T.ref[key] = holesOf(gl.strokes.map(q => straighten(q.pts, 0, z, eps1, snap1))); }
          if (h > Math.max(T.holes, T.ref[key])) bad++;
        }
      }
    }

    // 质量下限用：两个部件之间空了多少（em 单位里的像素，左右结构看横向，上下结构看纵向）
    const split = kind === 'han' && comps ? splitOf(strokes, comps, dec) : 0;


    const bb = bboxOf(strokes);
    let adv, shift;
    if (kind === 'han' || kind === 'unknown') {
      const w = Math.max(bb.w, EM * 0.42);
      shift = -bb.x0 + (w - bb.w) / 2;
      adv = w;
    } else if (kind === 'latin') {
      // 字母：左右各留一样的边距；很窄的字母（I、i、l、!）放在格子中间
      adv = Math.max(bb.w + 110, EM * 0.24);
      shift = -bb.x0 + (adv - bb.w) / 2;
    } else {
      shift = 0;
      adv = PUNCT[ch].a * EM;
    }
    if (opt.keepX) shift = 0;
    strokes.forEach(s => s.forEach(p => { p[0] += shift; }));
    return { kind, ch, strokes, types, adv, bb: bboxOf(strokes), ns: kind === 'han' ? strokes.length : 0, split, bad, seed, c: opt.c == null ? 0.72 : opt.c };
  }
  // 写一个字：结构被写坏了就换个种子重写；换了五次还不行，就一次比一次写得规矩
  H.glyph = function (ch, opt) {
    opt = opt || {};
    if (opt.dna && opt.dna.model && window.HandModel) return window.HandModel.siteGlyph(ch, opt);   // 笔迹模型学出来的人（棒棒体、吸管体、学你的字）
    const first = glyphOnce(ch, opt);
    if (!first.bad) return first;
    const base = (opt.seed >>> 0) || P.hash(ch, 1), c0 = opt.c == null ? 0.72 : opt.c;
    let best = first;
    for (let k = 1; k <= 9; k++) {
      const o = Object.assign({}, opt, { seed: (base + Math.imul(k, 0x6C8E9CF5)) >>> 0 });
      if (k > 5) o.c = c0 * [0.75, 0.55, 0.4, 0.2][k - 6];
      const gph = glyphOnce(ch, o);
      if (!gph.bad) return gph;
      if (gph.bad < best.bad) best = gph;
    }
    return best;
  };
  H.retryStats = () => ({ cached: TOPO.size });

  /* 有质量下限的生成：左右/上下两半分得太开（像「吧」写成「口 巴」）就换个种子重写，最多 tries 次 */
  H.tidyGlyph = function (ch, opt, tries) {
    const d = opt.dna || H.DEFAULT_DNA;
    const thr = EM * (0.04 + 0.02 * clamp((d.compGap || 1) - 1, 0, 1));
    let best = null;
    for (let k = 0; k <= tries; k++) {
      const gph = H.glyph(ch, Object.assign({}, opt, { seed: ((opt.seed >>> 0) + Math.imul(k, 0x2545F491)) >>> 0 }));
      if (gph.kind !== 'han' || gph.split <= thr) return gph;
      if (!best || gph.split < best.split) best = gph;
    }
    return best;
  };

  /* 讲解用：同一个字，每一步之后的样子 */
  H.stages = function (ch, opt) {
    const out = [];
    const fin = H.glyph(ch, Object.assign({}, opt, { keepX: true }));
    for (let k = 0; k <= 5; k++) out.push(glyphOnce(ch, Object.assign({}, opt, { seed: fin.seed, c: fin.c, upto: k, keepX: true })).strokes);
    return out;
  };

  /* ---------- 标记语法 ----------
   *  ~~划掉~~   *强调色*   __下划线__   ^^写大一点^^   换行：\n */
  H.parse = function (text) {
    const out = []; let st = { del: false, acc: false, ul: false, big: false };
    let span = 0, i = 0;
    const flip = (k) => { st = Object.assign({}, st, { [k]: !st[k] }); span++; };
    while (i < text.length) {
      if (text.startsWith('~~', i)) { flip('del'); i += 2; continue; }
      if (text.startsWith('__', i)) { flip('ul'); i += 2; continue; }
      if (text.startsWith('^^', i)) { flip('big'); i += 2; continue; }
      if (text[i] === '*') { flip('acc'); i += 1; continue; }
      const cp = text.codePointAt(i); const raw = String.fromCodePoint(cp), ch = normCh(raw);
      out.push({ ch, del: st.del, acc: st.acc, ul: st.ul, big: st.big, span, src: i, n: raw.length });   // src、n：这个字在原文里从第几个位置开始、占几个位置（自由画布在纸上放光标用）
      i += raw.length;
    }
    return out;
  };

  /* ---------- 排一段手写字 ----------
   * opt: x,y(块左上), size(px/字), c, seed, dna, lead, align, maxWidth(px), color, accent, weight, track, indent
   * 每个字有自己的种子（跟它在第几个位置、是什么字有关），所以往后加字不会改变前面已经写好的字。
   * 返回 { strokes:[{pts(px), color, w, ci, li, kind, ch, type}], bbox, lines, blockW, glyphs } */
  H.layout = function (text, opt) {
    if (opt && opt.dna && opt.dna.model && window.HandModel && !opt.glyphFn) return window.HandModel.siteLayout(text, opt);
    const c = opt.c == null ? 0.72 : opt.c;
    const d = opt.dna || H.DEFAULT_DNA;
    const seed = (opt.seed >>> 0) || 7;
    const size = opt.size;
    const toks = H.parse(text);
    const lines = [[]];
    for (const t of toks) { if (t.ch === '\n') lines.push([]); else lines[lines.length - 1].push(t); }
    const maxW = opt.maxWidth ? opt.maxWidth / size : Infinity;
    const trackBase = opt.track == null ? d.track : opt.track + (d.track - 0.15) * 0.5;

    // 先生成每个字（各用各的种子），按真实宽度换行。
    // 中文排版规则：行首不放「，。、」这类标点（避头），行尾不放「“（《」（避尾）；最后一行别只剩一个字。
    const NO_START = /[，。、！？：；」』）》”’…·～,.!?:;)]/;
    const NO_END = /[「『（《“‘(]/;
    const AFTER = /[了的着过吧呢啊呀吗么]/, BEFORE = /[也就都还才又很最在把和与比是被]/;
    const trackVar = opt.trackVar == null ? 0.12 : opt.trackVar;
    const wrapped = [], wrappedHL = [];   // wrappedHL：每一行是原文的第几段（按回车分的段；一段太长会折成几行）
    let gi = 0;
    for (let hl = 0; hl < lines.length; hl++) {
      const ln = lines[hl];
      let cur = [], w = 0;
      const start = wrapped.length;
      for (const t of ln) {
        const cs = P.hash(t.ch, Math.imul(seed, 7919) + Math.imul(gi + 1, 104729)) >>> 0;
        const gopt = { c, dna: d, seed: cs, straight: opt.straight, keepOrder: opt.keepOrder, vary: opt.vary };
        const gph = opt.glyphFn ? opt.glyphFn(t.ch, gopt, gi) : opt.tidy ? H.tidyGlyph(t.ch, gopt, opt.tidy) : H.glyph(t.ch, gopt);
        const r = P.rng(cs ^ 0x5bd1e995);
        const est = gph.adv / EM + (gph.kind === 'space' ? 0 : trackBase + 0.08);
        if (w + est > maxW && cur.length) {
          // 要换行了：往回看最多 4 个字，挑一个读起来顺的地方断开
          let cut = cur.length, best = 0;
          for (let j = cur.length; j >= Math.max(1, cur.length - 4); j--) {
            const prev = cur[j - 1].tok.ch, next = j < cur.length ? cur[j].tok.ch : t.ch;
            if (NO_START.test(next) || NO_END.test(prev)) continue;
            const sc = /[，。、！？：；,.!?;:）」』》”’ ]/.test(prev) ? 3 : AFTER.test(prev) ? 2 : BEFORE.test(next) ? 2 : j === cur.length ? 1 : 0;
            if (sc > best) { best = sc; cut = j; }
          }
          // 英文单词、数字不从中间断：往回找空格
          const isW = ch => /[A-Za-z0-9]/.test(ch);
          if (isW(t.ch) && isW(cur[cur.length - 1].tok.ch)) {
            for (let j = cur.length - 1; j >= Math.max(1, cur.length - 16); j--) if (cur[j].tok.ch === ' ') { cut = j + 1; best = 3; break; }
          }
          // 实在找不到：照避头避尾规则，把上一个字一起带下去
          if (best === 0) {
            cut = cur.length;
            while (cut > 1 && (NO_START.test(cut < cur.length ? cur[cut].tok.ch : t.ch) || NO_END.test(cur[cut - 1].tok.ch))) cut--;
          }
          { // 括号里不断行
            const OPEN = '「『（《“‘(', CLOSE = '」』）》”’)';
            let depth = 0, openAt = -1;
            for (let j = 0; j < cut; j++) { const ch = cur[j].tok.ch; if (OPEN.includes(ch)) { if (depth === 0) openAt = j; depth++; } else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1); }
            if (depth > 0 && openAt > 0) cut = openAt;
          }
          const carry = cur.splice(cut);
          wrapped.push(cur); wrappedHL.push(hl); cur = carry; w = carry.reduce((a, x) => a + x.g.adv / EM + trackBase + 0.08, 0);
        }
        cur.push({ tok: t, g: gph, r, gi }); w += est; gi++;
      }
      wrapped.push(cur); wrappedHL.push(hl);
      // 最后一行只剩一个字（标点不算）：从上一行借一个字下来
      const n = wrapped.length;
      const solid = row => row.filter(x => x.g.kind !== 'punct' && x.g.kind !== 'space').length;
      if (n - start >= 2 && solid(wrapped[n - 1]) <= 1 && wrapped[n - 2].length >= 4) wrapped[n - 1].unshift(wrapped[n - 2].pop());
    }

    const placed = [], lineInfo = [];
    let y = 0, drift = 0;
    wrapped.forEach((ln, li) => {
      const lr = P.rng(P.hash('line', seed * 31 + li));
      let x = li === 0 ? 0 : (lr() - 0.35) * 0.55 * c * (opt.indent == null ? 1 : opt.indent);
      const items = [];
      let lineH = 1;
      ln.forEach(({ tok, g: gph, r }, k) => {
        let s = 1 + g(r) * (gph.kind === 'latin' ? 0.05 : 0.1) * c * d.sizeVar;   // 字母忽大忽小会像写错了大小写
        if (gph.kind === 'han' && r() < 0.07 * c * d.sizeVar) s *= 1.17;       // 有的字写着写着就大了
        s = clamp(s, 0.8, 1.32);
        if (tok.big) s *= 1.38;
        if (gph.kind === 'punct') s = Math.min(s, 1.05);
        drift = clamp(drift + g(r) * 0.033 * c * d.baseVar, -0.11, 0.11);
        let dy = (drift + g(r) * 0.028 * c * d.baseVar) * (gph.kind === 'latin' ? 0.4 : 1);   // 字母的基线要稳（r 不能浮起来）
        if (gph.kind === 'han' && k > 0 && r() < 0.05 * c * d.baseVar) dy += 0.18;   // 偶尔一个字掉下去
        const nx = ln[k + 1];
        const tight = nx && NO_START.test(nx.tok.ch);
        const track = gph.kind === 'space' ? 0 : tight ? 0.02 : gph.kind === 'latin' ? 0.03 + r() * 0.04 * c : trackBase + (0.02 + r() * trackVar) * c;
        items.push({ g: gph, x, dy, s, tok, li });
        x += (gph.adv / EM) * s + (gph.kind === 'punct' ? 0.02 : track);
        lineH = Math.max(lineH, s);
      });
      const inkW = (opt.weight || 0.058) * d.weight * 1.02;   // 两边各半个笔宽
      for (let k = 1; k < items.length; k++) {
        const A = items[k - 1], B = items[k];
        if (A.g.kind === 'space' || B.g.kind === 'space' || !A.g.strokes.length || !B.g.strokes.length) continue;
        const aR = A.x + (A.g.bb.x1 / EM) * A.s, bL = B.x + (B.g.bb.x0 / EM) * B.s;
        const need = (/[。，、]/.test(B.tok.ch) ? 0.1 : B.g.kind === 'punct' || A.g.kind === 'punct' ? 0.06 : 0.09) + inkW - (bL - aR);
        if (need > 0) for (let j = k; j < items.length; j++) items[j].x += need;
      }
      const width = items.length ? Math.max(...items.map(it => it.x + (it.g.adv / EM) * it.s)) : 0;
      lineInfo.push({ y, width, h: lineH, items, hl: wrappedHL[li] });
      items.forEach(it => { it.y = y; placed.push(it); });
      y += (opt.lead || 1.32) * Math.max(1, lineH * 0.92);
    });

    const blockW = Math.max(0, ...lineInfo.map(l => l.width));
    lineInfo.forEach(l => {
      let off = 0;
      if (opt.align === 'center') off = (blockW - l.width) / 2;
      else if (opt.align === 'right') off = blockW - l.width;
      l.off = off;
      l.items.forEach(it => { it.x += off; });
    });

    const weight = (opt.weight || 0.058) * d.weight;
    const strokes = [], spans = {}, glyphs = [];
    placed.forEach((it, ci) => {
      const k = size * it.s / EM;
      const ox = opt.x + it.x * size, oy = opt.y + (it.y + it.dy) * size - (it.s - 1) * size * 0.5;
      const color = it.tok.acc ? (opt.accent || '#7fae3a') : (opt.color || '#1d1b19');
      const thin = it.g.kind === 'han' ? clamp(1.12 - it.g.ns * 0.013, 0.74, 1.05) : 1;   // 复杂的字笔细一点
      glyphs.push({ ch: it.tok.ch, kind: it.g.kind, x: ox + it.g.bb.x0 * k, y: oy + it.g.bb.y0 * k, w: it.g.bb.w * k, h: it.g.bb.h * k, ci, li: it.li, split: (it.g.split || 0) * k,
        src: it.tok.src, n: it.tok.n, ax: ox, aw: (it.g.adv / EM) * it.s * size, ly: opt.y + it.y * size });   // ax、aw：这个字占的那一格（左边、宽）；ly：这一行的顶
      it.g.strokes.forEach((st, si) => {
        strokes.push({ pts: st.map(([x, y]) => [ox + x * k, oy + y * k]), color, w: size * weight * Math.pow(it.s, 0.5) * thin, ci, li: it.li, kind: it.g.kind, ch: it.tok.ch, type: it.g.types[si] && it.g.types[si].type });
      });
      for (const key of ['del', 'ul']) {
        if (!it.tok[key] || it.g.kind === 'space') continue;
        const id = key + it.tok.span + ':' + it.li;
        const bb = it.g.bb;
        const x0 = ox + bb.x0 * k, x1 = ox + bb.x1 * k, ym = oy + bb.cy * k, yb = oy + Math.max(bb.y1, 860) * k;
        const sp = spans[id] || (spans[id] = { key, x0, x1, ym: [], yb: [], ci, color, li: it.li, span: it.tok.span });
        sp.x0 = Math.min(sp.x0, x0); sp.x1 = Math.max(sp.x1, x1); sp.ym.push(ym); sp.yb.push(yb); sp.ci = ci;
      }
    });
    // 划掉：一两道，略往上斜；下划线：波浪
    Object.values(spans).forEach(sp => {
      const r = P.rng(P.hash(sp.key, seed * 17 + sp.span * 131 + sp.li));
      const avg = a => a.reduce((p, q) => p + q, 0) / a.length;
      const w = size * weight * 0.9;
      if (sp.key === 'del') {
        const n = r() < 0.45 ? 2 : 1;
        for (let j = 0; j < n; j++) {
          const yy = avg(sp.ym) + (j - (n - 1) / 2) * size * 0.11 + g(r) * size * 0.03;
          const tilt = (-0.04 + g(r) * 0.03) * (sp.x1 - sp.x0);
          strokes.push({ pts: [[sp.x0 - size * 0.12, yy - tilt / 2], [sp.x1 + size * 0.14, yy + tilt / 2]], color: opt.color || '#1d1b19', w, ci: sp.ci + 0.5, li: sp.li, kind: 'del' });
        }
      } else {
        const yy = Math.max(...sp.yb) + size * 0.08;
        const pts = []; const n = Math.max(3, Math.round((sp.x1 - sp.x0) / (size * 0.35)));
        for (let j = 0; j <= n; j++) pts.push([sp.x0 - size * 0.05 + (sp.x1 - sp.x0 + size * 0.1) * j / n, yy + (j % 2 ? 1 : -1) * size * 0.035 + g(r) * size * 0.01]);
        strokes.push({ pts: P.smooth(pts, false, 6), color: sp.color, w, ci: sp.ci + 0.5, li: sp.li, kind: 'ul' });
      }
    });
    strokes.sort((a, b) => a.ci - b.ci);

    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    strokes.forEach(s => s.pts.forEach(([x, yy]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy); }));
    if (!strokes.length) { x0 = x1 = opt.x; y0 = y1 = opt.y; }
    // rows：每一行的顶、高、是原文的第几段、空行的光标放在哪（对齐方式决定）
    const rows = lineInfo.map(l => ({ y: opt.y + l.y * size, h: l.h * size, hl: l.hl, x0: opt.x + (l.off || 0) * size }));
    return { strokes, bbox: { x0, y0, x1, y1 }, lines: lineInfo.length, blockW: blockW * size, glyphs, rows };
  };

  H._int = { topoOf, guard, holesOf, bboxOf, affine, straighten, crossing, nearOn, nearSeg, trimStart, trimEnd, cutStartWhere, cutEndWhere, splitOf, compClear, PUNCT, SPACE };
  window.Hand = H;
})();

/* ---- latin-data.js ---- */
/* Single-stroke Latin glyphs converted from the Hershey Simplex Roman font (futural.jhf).
 * The Hershey Fonts were originally created by Dr. A. V. Hershey while working at the U. S. National Bureau of Standards.
 * The format of the Font data in this distribution was originally created by James Hurt, Cognition, Inc. See licenses/. */
window.LATIN_DATA={"0":{"a":667,"s":[[[300,-700],[200,-667],[133,-567],[100,-400],[100,-300],[133,-133],[200,-33],[300,0],[367,0],[467,-33],[533,-133],[567,-300],[567,-400],[533,-567],[467,-667],[367,-700],[300,-700]]]},"1":{"a":667,"s":[[[200,-567],[267,-600],[367,-700],[367,0]]]},"2":{"a":667,"s":[[[133,-533],[133,-567],[167,-633],[200,-667],[267,-700],[400,-700],[467,-667],[500,-633],[533,-567],[533,-500],[500,-433],[433,-333],[100,0],[567,0]]]},"3":{"a":667,"s":[[[167,-700],[533,-700],[333,-433],[433,-433],[500,-400],[533,-367],[567,-267],[567,-200],[533,-100],[467,-33],[367,0],[267,0],[167,-33],[133,-67],[100,-133]]]},"4":{"a":667,"s":[[[433,-700],[100,-233],[600,-233]],[[433,-700],[433,0]]]},"5":{"a":667,"s":[[[500,-700],[167,-700],[133,-400],[167,-433],[267,-467],[367,-467],[467,-433],[533,-367],[567,-267],[567,-200],[533,-100],[467,-33],[367,0],[267,0],[167,-33],[133,-67],[100,-133]]]},"6":{"a":667,"s":[[[533,-600],[500,-667],[400,-700],[333,-700],[233,-667],[167,-567],[133,-400],[133,-233],[167,-100],[233,-33],[333,0],[367,0],[467,-33],[533,-100],[567,-200],[567,-233],[533,-333],[467,-400],[367,-433],[333,-433],[233,-400],[167,-333],[133,-233]]]},"7":{"a":667,"s":[[[567,-700],[233,0]],[[100,-700],[567,-700]]]},"8":{"a":667,"s":[[[267,-700],[167,-667],[133,-600],[133,-533],[167,-467],[233,-433],[367,-400],[467,-367],[533,-300],[567,-233],[567,-133],[533,-67],[500,-33],[400,0],[267,0],[167,-33],[133,-67],[100,-133],[100,-233],[133,-300],[200,-367],[300,-400],[433,-433],[500,-467],[533,-533],[533,-600],[500,-667],[400,-700],[267,-700]]]},"9":{"a":667,"s":[[[533,-467],[500,-367],[433,-300],[333,-267],[300,-267],[200,-300],[133,-367],[100,-467],[100,-500],[133,-600],[200,-667],[300,-700],[333,-700],[433,-667],[500,-600],[533,-467],[533,-300],[500,-133],[433,-33],[333,0],[267,0],[167,-33],[133,-100]]]}," ":{"a":533,"s":[]},"!":{"a":333,"s":[[[167,-700],[167,-233]],[[167,-67],[133,-33],[167,0],[200,-33],[167,-67]]]},"\"":{"a":533,"s":[[[133,-700],[133,-467]],[[400,-700],[400,-467]]]},"#":{"a":700,"s":[[[367,-833],[133,233]],[[567,-833],[333,233]],[[133,-400],[600,-400]],[[100,-200],[567,-200]]]},"$":{"a":667,"s":[[[267,-833],[267,133]],[[400,-833],[400,133]],[[567,-600],[500,-667],[400,-700],[267,-700],[167,-667],[100,-600],[100,-533],[133,-467],[167,-433],[233,-400],[433,-333],[500,-300],[533,-267],[567,-200],[567,-100],[500,-33],[400,0],[267,0],[167,-33],[100,-100]]]},"%":{"a":800,"s":[[[700,-700],[100,0]],[[267,-700],[333,-633],[333,-567],[300,-500],[233,-467],[167,-467],[100,-533],[100,-600],[133,-667],[200,-700],[267,-700],[333,-667],[433,-633],[533,-633],[633,-667],[700,-700]],[[567,-233],[500,-200],[467,-133],[467,-67],[533,0],[600,0],[667,-33],[700,-100],[700,-167],[633,-233],[567,-233]]]},"&":{"a":867,"s":[[[767,-400],[767,-433],[733,-467],[700,-467],[667,-433],[633,-367],[567,-200],[500,-100],[433,-33],[367,0],[233,0],[167,-33],[133,-67],[100,-133],[100,-200],[133,-267],[167,-300],[400,-433],[433,-467],[467,-533],[467,-600],[433,-667],[367,-700],[300,-667],[267,-600],[267,-533],[300,-433],[367,-333],[533,-100],[600,-33],[667,0],[733,0],[767,-33],[767,-67]]]},"'":{"a":333,"s":[[[167,-633],[133,-667],[167,-700],[200,-667],[200,-600],[167,-533],[133,-500]]]},"(":{"a":467,"s":[[[367,-833],[300,-767],[233,-667],[167,-533],[133,-367],[133,-233],[167,-67],[233,67],[300,167],[367,233]]]},")":{"a":467,"s":[[[100,-833],[167,-767],[233,-667],[300,-533],[333,-367],[333,-233],[300,-67],[233,67],[167,167],[100,233]]]},"*":{"a":533,"s":[[[267,-500],[267,-100]],[[100,-400],[433,-200]],[[433,-400],[100,-200]]]},"+":{"a":867,"s":[[[433,-600],[433,0]],[[133,-300],[733,-300]]]},",":{"a":267,"s":[[[167,-133],[133,-100],[100,-133],[133,-167],[167,-133],[167,-67],[100,0]]]},"-":{"a":867,"s":[[[133,-300],[733,-300]]]},".":{"a":267,"s":[[[133,-167],[100,-133],[133,-100],[167,-133],[133,-167]]]},"/":{"a":733,"s":[[[667,-833],[67,233]]]},":":{"a":267,"s":[[[133,-400],[100,-367],[133,-333],[167,-367],[133,-400]],[[133,-167],[100,-133],[133,-100],[167,-133],[133,-167]]]},";":{"a":267,"s":[[[133,-400],[100,-367],[133,-333],[167,-367],[133,-400]],[[167,-133],[133,-100],[100,-133],[133,-167],[167,-133],[167,-67],[100,0]]]},"<":{"a":800,"s":[[[667,-600],[133,-300],[667,0]]]},"=":{"a":867,"s":[[[133,-400],[733,-400]],[[133,-200],[733,-200]]]},">":{"a":800,"s":[[[133,-600],[667,-300],[133,0]]]},"?":{"a":600,"s":[[[100,-533],[100,-567],[133,-633],[167,-667],[233,-700],[367,-700],[433,-667],[467,-633],[500,-567],[500,-500],[467,-433],[433,-400],[300,-333],[300,-233]],[[300,-67],[267,-33],[300,0],[333,-33],[300,-67]]]},"@":{"a":900,"s":[[[600,-433],[567,-500],[500,-533],[400,-533],[333,-500],[300,-467],[267,-367],[267,-267],[300,-200],[367,-167],[467,-167],[533,-200],[567,-267]],[[400,-533],[333,-467],[300,-367],[300,-267],[333,-200],[367,-167]],[[600,-533],[567,-267],[567,-200],[633,-167],[700,-167],[767,-233],[800,-333],[800,-400],[767,-500],[733,-567],[667,-633],[600,-667],[500,-700],[400,-700],[300,-667],[233,-633],[167,-567],[133,-500],[100,-400],[100,-300],[133,-200],[167,-133],[233,-67],[300,-33],[400,0],[500,0],[600,-33],[667,-67],[700,-100]],[[633,-533],[600,-267],[600,-200],[633,-167]]]},"A":{"a":600,"s":[[[300,-700],[33,0]],[[300,-700],[567,0]],[[133,-233],[467,-233]]]},"B":{"a":700,"s":[[[133,-700],[133,0]],[[133,-700],[433,-700],[533,-667],[567,-633],[600,-567],[600,-500],[567,-433],[533,-400],[433,-367]],[[133,-367],[433,-367],[533,-333],[567,-300],[600,-233],[600,-133],[567,-67],[533,-33],[433,0],[133,0]]]},"C":{"a":700,"s":[[[600,-533],[567,-600],[500,-667],[433,-700],[300,-700],[233,-667],[167,-600],[133,-533],[100,-433],[100,-267],[133,-167],[167,-100],[233,-33],[300,0],[433,0],[500,-33],[567,-100],[600,-167]]]},"D":{"a":700,"s":[[[133,-700],[133,0]],[[133,-700],[367,-700],[467,-667],[533,-600],[567,-533],[600,-433],[600,-267],[567,-167],[533,-100],[467,-33],[367,0],[133,0]]]},"E":{"a":633,"s":[[[133,-700],[133,0]],[[133,-700],[567,-700]],[[133,-367],[400,-367]],[[133,0],[567,0]]]},"F":{"a":600,"s":[[[133,-700],[133,0]],[[133,-700],[567,-700]],[[133,-367],[400,-367]]]},"G":{"a":700,"s":[[[600,-533],[567,-600],[500,-667],[433,-700],[300,-700],[233,-667],[167,-600],[133,-533],[100,-433],[100,-267],[133,-167],[167,-100],[233,-33],[300,0],[433,0],[500,-33],[567,-100],[600,-167],[600,-267]],[[433,-267],[600,-267]]]},"H":{"a":733,"s":[[[133,-700],[133,0]],[[600,-700],[600,0]],[[133,-367],[600,-367]]]},"I":{"a":267,"s":[[[133,-700],[133,0]]]},"J":{"a":533,"s":[[[400,-700],[400,-167],[367,-67],[333,-33],[267,0],[200,0],[133,-33],[100,-67],[67,-167],[67,-233]]]},"K":{"a":700,"s":[[[133,-700],[133,0]],[[600,-700],[133,-233]],[[300,-400],[600,0]]]},"L":{"a":567,"s":[[[133,-700],[133,0]],[[133,0],[533,0]]]},"M":{"a":800,"s":[[[133,-700],[133,0]],[[133,-700],[400,0]],[[667,-700],[400,0]],[[667,-700],[667,0]]]},"N":{"a":733,"s":[[[133,-700],[133,0]],[[133,-700],[600,0]],[[600,-700],[600,0]]]},"O":{"a":733,"s":[[[300,-700],[233,-667],[167,-600],[133,-533],[100,-433],[100,-267],[133,-167],[167,-100],[233,-33],[300,0],[433,0],[500,-33],[567,-100],[600,-167],[633,-267],[633,-433],[600,-533],[567,-600],[500,-667],[433,-700],[300,-700]]]},"P":{"a":700,"s":[[[133,-700],[133,0]],[[133,-700],[433,-700],[533,-667],[567,-633],[600,-567],[600,-467],[567,-400],[533,-367],[433,-333],[133,-333]]]},"Q":{"a":733,"s":[[[300,-700],[233,-667],[167,-600],[133,-533],[100,-433],[100,-267],[133,-167],[167,-100],[233,-33],[300,0],[433,0],[500,-33],[567,-100],[600,-167],[633,-267],[633,-433],[600,-533],[567,-600],[500,-667],[433,-700],[300,-700]],[[400,-133],[600,67]]]},"R":{"a":700,"s":[[[133,-700],[133,0]],[[133,-700],[433,-700],[533,-667],[567,-633],[600,-567],[600,-500],[567,-433],[533,-400],[433,-367],[133,-367]],[[367,-367],[600,0]]]},"S":{"a":667,"s":[[[567,-600],[500,-667],[400,-700],[267,-700],[167,-667],[100,-600],[100,-533],[133,-467],[167,-433],[233,-400],[433,-333],[500,-300],[533,-267],[567,-200],[567,-100],[500,-33],[400,0],[267,0],[167,-33],[100,-100]]]},"T":{"a":533,"s":[[[267,-700],[267,0]],[[33,-700],[500,-700]]]},"U":{"a":733,"s":[[[133,-700],[133,-200],[167,-100],[233,-33],[333,0],[400,0],[500,-33],[567,-100],[600,-200],[600,-700]]]},"V":{"a":600,"s":[[[33,-700],[300,0]],[[567,-700],[300,0]]]},"W":{"a":800,"s":[[[67,-700],[233,0]],[[400,-700],[233,0]],[[400,-700],[567,0]],[[733,-700],[567,0]]]},"X":{"a":667,"s":[[[100,-700],[567,0]],[[567,-700],[100,0]]]},"Y":{"a":600,"s":[[[33,-700],[300,-367],[300,0]],[[567,-700],[300,-367]]]},"Z":{"a":667,"s":[[[567,-700],[100,0]],[[100,-700],[567,-700]],[[100,0],[567,0]]]},"[":{"a":467,"s":[[[133,-833],[133,233]],[[167,-833],[167,233]],[[133,-833],[367,-833]],[[133,233],[367,233]]]},"\\":{"a":467,"s":[[[0,-700],[467,100]]]},"]":{"a":467,"s":[[[300,-833],[300,233]],[[333,-833],[333,233]],[[100,-833],[333,-833]],[[100,233],[333,233]]]},"^":{"a":533,"s":[[[267,-767],[0,-300]],[[267,-767],[533,-300]]]},"_":{"a":600,"s":[[[0,233],[600,233]]]},"`":{"a":267,"s":[[[167,-533],[100,-467],[100,-400],[133,-367],[167,-400],[133,-433],[100,-400]]]},"a":{"a":633,"s":[[[500,-467],[500,0]],[[500,-367],[433,-433],[367,-467],[267,-467],[200,-433],[133,-367],[100,-267],[100,-200],[133,-100],[200,-33],[267,0],[367,0],[433,-33],[500,-100]]]},"b":{"a":633,"s":[[[133,-700],[133,0]],[[133,-367],[200,-433],[267,-467],[367,-467],[433,-433],[500,-367],[533,-267],[533,-200],[500,-100],[433,-33],[367,0],[267,0],[200,-33],[133,-100]]]},"c":{"a":600,"s":[[[500,-367],[433,-433],[367,-467],[267,-467],[200,-433],[133,-367],[100,-267],[100,-200],[133,-100],[200,-33],[267,0],[367,0],[433,-33],[500,-100]]]},"d":{"a":633,"s":[[[500,-700],[500,0]],[[500,-367],[433,-433],[367,-467],[267,-467],[200,-433],[133,-367],[100,-267],[100,-200],[133,-100],[200,-33],[267,0],[367,0],[433,-33],[500,-100]]]},"e":{"a":600,"s":[[[100,-267],[500,-267],[500,-333],[467,-400],[433,-433],[367,-467],[267,-467],[200,-433],[133,-367],[100,-267],[100,-200],[133,-100],[200,-33],[267,0],[367,0],[433,-33],[500,-100]]]},"f":{"a":400,"s":[[[333,-700],[267,-700],[200,-667],[167,-567],[167,0]],[[67,-467],[300,-467]]]},"g":{"a":633,"s":[[[500,-467],[500,67],[467,167],[433,200],[367,233],[267,233],[200,200]],[[500,-367],[433,-433],[367,-467],[267,-467],[200,-433],[133,-367],[100,-267],[100,-200],[133,-100],[200,-33],[267,0],[367,0],[433,-33],[500,-100]]]},"h":{"a":633,"s":[[[133,-700],[133,0]],[[133,-333],[233,-433],[300,-467],[400,-467],[467,-433],[500,-333],[500,0]]]},"i":{"a":267,"s":[[[100,-700],[133,-667],[167,-700],[133,-733],[100,-700]],[[133,-467],[133,0]]]},"j":{"a":333,"s":[[[167,-700],[200,-667],[233,-700],[200,-733],[167,-700]],[[200,-467],[200,100],[167,200],[100,233],[33,233]]]},"k":{"a":567,"s":[[[133,-700],[133,0]],[[467,-467],[133,-133]],[[267,-267],[500,0]]]},"l":{"a":267,"s":[[[133,-700],[133,0]]]},"m":{"a":1000,"s":[[[133,-467],[133,0]],[[133,-333],[233,-433],[300,-467],[400,-467],[467,-433],[500,-333],[500,0]],[[500,-333],[600,-433],[667,-467],[767,-467],[833,-433],[867,-333],[867,0]]]},"n":{"a":633,"s":[[[133,-467],[133,0]],[[133,-333],[233,-433],[300,-467],[400,-467],[467,-433],[500,-333],[500,0]]]},"o":{"a":633,"s":[[[267,-467],[200,-433],[133,-367],[100,-267],[100,-200],[133,-100],[200,-33],[267,0],[367,0],[433,-33],[500,-100],[533,-200],[533,-267],[500,-367],[433,-433],[367,-467],[267,-467]]]},"p":{"a":633,"s":[[[133,-467],[133,233]],[[133,-367],[200,-433],[267,-467],[367,-467],[433,-433],[500,-367],[533,-267],[533,-200],[500,-100],[433,-33],[367,0],[267,0],[200,-33],[133,-100]]]},"q":{"a":633,"s":[[[500,-467],[500,233]],[[500,-367],[433,-433],[367,-467],[267,-467],[200,-433],[133,-367],[100,-267],[100,-200],[133,-100],[200,-33],[267,0],[367,0],[433,-33],[500,-100]]]},"r":{"a":433,"s":[[[133,-467],[133,0]],[[133,-267],[167,-367],[233,-433],[300,-467],[400,-467]]]},"s":{"a":567,"s":[[[467,-367],[433,-433],[333,-467],[233,-467],[133,-433],[100,-367],[133,-300],[200,-267],[367,-233],[433,-200],[467,-133],[467,-100],[433,-33],[333,0],[233,0],[133,-33],[100,-100]]]},"t":{"a":400,"s":[[[167,-700],[167,-133],[200,-33],[267,0],[333,0]],[[67,-467],[300,-467]]]},"u":{"a":633,"s":[[[133,-467],[133,-133],[167,-33],[233,0],[333,0],[400,-33],[500,-133]],[[500,-467],[500,0]]]},"v":{"a":533,"s":[[[67,-467],[267,0]],[[467,-467],[267,0]]]},"w":{"a":733,"s":[[[100,-467],[233,0]],[[367,-467],[233,0]],[[367,-467],[500,0]],[[633,-467],[500,0]]]},"x":{"a":567,"s":[[[100,-467],[467,0]],[[467,-467],[100,0]]]},"y":{"a":533,"s":[[[67,-467],[267,0]],[[467,-467],[267,0],[200,133],[133,200],[67,233],[33,233]]]},"z":{"a":567,"s":[[[467,-467],[100,0]],[[100,-467],[467,-467]],[[100,0],[467,0]]]},"{":{"a":467,"s":[[[300,-833],[233,-800],[200,-767],[167,-700],[167,-633],[200,-567],[233,-533],[267,-467],[267,-400],[200,-333]],[[233,-800],[200,-733],[200,-667],[233,-600],[267,-567],[300,-500],[300,-433],[267,-367],[133,-300],[267,-233],[300,-167],[300,-100],[267,-33],[233,0],[200,67],[200,133],[233,200]],[[200,-267],[267,-200],[267,-133],[233,-67],[200,-33],[167,33],[167,100],[200,167],[233,200],[300,233]]]},"|":{"a":267,"s":[[[133,-833],[133,233]]]},"}":{"a":467,"s":[[[167,-833],[233,-800],[267,-767],[300,-700],[300,-633],[267,-567],[233,-533],[200,-467],[200,-400],[267,-333]],[[233,-800],[267,-733],[267,-667],[233,-600],[200,-567],[167,-500],[167,-433],[200,-367],[333,-300],[200,-233],[167,-167],[167,-100],[200,-33],[233,0],[267,67],[267,133],[233,200]],[[267,-267],[200,-200],[200,-133],[233,-67],[267,-33],[300,33],[300,100],[267,167],[233,200],[167,233]]]},"~":{"a":800,"s":[[[100,-200],[100,-267],[133,-367],[200,-400],[267,-400],[333,-367],[467,-267],[533,-233],[600,-233],[667,-267],[700,-333]],[[100,-267],[133,-333],[200,-367],[267,-367],[333,-333],[467,-233],[533,-200],[600,-200],[667,-233],[700,-333],[700,-400]]]},"":{"a":533,"s":[[[0,-700],[0,0],[33,0],[33,-700],[67,-700],[67,0],[100,0],[100,-700],[133,-700],[133,0],[167,0],[167,-700],[200,-700],[200,0],[233,0],[233,-700],[267,-700],[267,0],[300,0],[300,-700],[333,-700],[333,0],[367,0],[367,-700],[400,-700],[400,0],[433,0],[433,-700],[467,-700],[467,0],[500,0],[500,-700],[533,-700],[533,0]]]}};

/* ---- ink.js ---- */
/* ink.js — 把「手写字排版」和「简笔画图元」编译成一张作画清单（ops），可以一次画完，也可以按时间一笔一笔画。
 * op: {op:'fill', poly, color} | {op:'stroke', st(Pen.prepare 的结果), pause(ms, 这一笔之前停多久)} */
(function () {
  'use strict';
  const P = window.Pen;
  const I = {};

  I.resolve = function (c, pal) {
    if (c === 'ink') return pal.ink;
    if (c === 'accent') return pal.accent;
    if (c === 'accent2') return pal.accent2;
    if (c === 'leaf') return pal.leaf || pal.accent;   // 叶子的颜色可以单独关掉（网站上只有小芽是绿的）
    if (c === 'paper') return pal.paper;
    return c;
  };

  /* 手写字 → ops。每笔之间停一下，每个字之间停久一点，换行停更久 */
  I.hand = function (layout, opt) {
    const ops = [];
    const rnd = P.rng(opt.seed || 5);
    let lastCi = -1, lastLi = -1;
    layout.strokes.forEach((s, i) => {
      const st = P.prepare(s.pts, { w: s.w * (opt.weightK || 1), color: s.color, wobble: s.w * (opt.wobble == null ? 0.22 : opt.wobble) * (opt.steady || 1), freq: opt.freq || 0.016, seed: (opt.seed || 1) * 31 + i * 7, kind: opt.pen === 'pencil' ? 'pencil' : 'marker', blob: s.blob || opt.blob });
      let pause = 70 + rnd() * 90;
      if (s.ci !== lastCi) pause = 160 + rnd() * 220;
      if (s.li !== lastLi && lastLi >= 0) pause = 420 + rnd() * 300;
      if (s.kind === 'del' || s.kind === 'ul') pause = 300 + rnd() * 200;
      if (rnd() < 0.03) pause += 500 + rnd() * 600;       // 想一想这个字怎么写
      ops.push({ op: 'stroke', st, pause, speed: opt.speed || 1 });
      lastCi = s.ci; lastLi = s.li;
    });
    return ops;
  };

  /* 简笔画 → ops。T: 场景坐标 → 画布像素；k: 场景单位对应多少像素 */
  I.doodle = function (items, T, k, pal, opt) {
    const ops = [];
    const rnd = P.rng(opt.seed || 9);
    items.forEach((it, i) => {
      const pts = it.pts.map(T);
      const w = it.w * k * (opt.lineK || 1);
      const seed = (opt.seed || 1) * 131 + i * 17 + (opt.frame || 0) * 7919;
      const wob = w * (opt.wobble == null ? 0.45 : opt.wobble);
      if (it.t === 'shape') {
        if (it.fill) { const fc = I.resolve(it.fill, pal); if (fc && fc !== 'none') ops.push({ op: 'fill', poly: pts, color: fc }); }
        const sc = it.scrib && I.resolve(it.scrib.color, pal);
        if (it.scrib && sc && sc !== 'none') {
          const poly = it.scrib.poly ? it.scrib.poly.map(T) : pts;
          const zig = P.scribble(poly, { gap: (it.scrib.gap || 4) * k, angle: it.scrib.angle == null ? -0.9 : it.scrib.angle, seed, inset: w * 0.6, outside: 0.25 });
          if (zig.length > 1) ops.push({ op: 'stroke', st: P.prepare(zig, { w: Math.max(1, w * 0.95), color: I.resolve(it.scrib.color, pal), wobble: w * 0.25, seed: seed + 1, kind: 'crayon', alpha: 0.9 }), pause: 120, speed: 2.6 });
        }
        if (it.ink) {
          const path = P.closedPath(pts, (rnd() < 0.7 ? 1 : -0.4) * (0.04 + rnd() * 0.07));
          ops.push({ op: 'stroke', st: P.prepare(path, { w, color: I.resolve(it.ink, pal), wobble: wob, freq: 0.03 / Math.max(0.5, k / 3), seed, kind: opt.pen === 'pencil' ? 'pencil' : 'marker' }), pause: 90 + rnd() * 120, speed: 1 });
        }
      } else {
        ops.push({ op: 'stroke', st: P.prepare(pts, { w, color: I.resolve(it.ink, pal), wobble: wob, freq: 0.03 / Math.max(0.5, k / 3), seed, kind: opt.pen === 'pencil' ? 'pencil' : 'marker' }), pause: 80 + rnd() * 110, speed: 1 });
      }
    });
    return ops;
  };

  I.drawOp = function (ctx, op, upto) {
    if (op.op === 'fill') {
      ctx.save(); ctx.fillStyle = op.color; ctx.beginPath();
      op.poly.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.closePath(); ctx.fill(); ctx.restore();
    } else if (op.op === 'stroke') {
      P.draw(ctx, op.st, 0, upto == null ? op.st.pts.length : upto);
    }
  };
  I.drawAll = function (ctx, ops) { ops.forEach(op => I.drawOp(ctx, op)); };

  /* 场景放到画布上：box 适配到 (cx, cy, 宽 W) 的区域 */
  I.placeScene = function (scene, x, y, W, anchor) {
    const [x0, y0, x1, y1] = scene.box;
    const k = W / (x1 - x0);
    const ax = anchor === 'center' ? (x0 + x1) / 2 : x0;
    const T = ([sx, sy]) => [x + (sx - ax) * k, y + (sy - y0) * k];
    return { T, k, h: (y1 - y0) * k, w: W };
  };

  window.Ink = I;
})();

/* ---- exporters.js ---- */
/* exporters.js — 把「一笔一笔写」的作画清单导出成 PNG、SVG、会写字的 SVG、Lottie、视频、GIF 动图。
 * 视频要先加载 mp4.js（逐帧编码后装进 MP4），GIF 要先加载 gif.js；网站在点按钮时才加载这两个，插件用不到。
 * scene = { W, H, paper: 颜色 | null(透明), grain: 纸纹(默认有), ops: Ink.hand / Ink.doodle 的结果, small: { text, x, y, size, color, font } | null, title }
 * op.layer === 'doodle' 的是插画：叠在字的下面（和网页上一样），但按时间轴写的顺序不变（先写字，再画画）。
 * 时间轴和网站上的 play() 一样：落笔前停一下，每一笔按长度匀速写，所以导出的动画和网页上看到的节奏一致。
 * 自由画布（canvas.html）还会放两种「整块出现」的东西，按排在清单里的先后，轮到时淡入（fade 毫秒，默认 260）：
 *   { op:'print', text, size, color, font:'sans'|'serif', bold, track(字距，按字号), lead(行高，按字号), align, w(换行宽度，0 = 不换行), m:[a,b,c,d,e,f], alpha }  印刷体文字
 *   { op:'image', img(画得出来的图), href(data: 地址，SVG / Lottie 用), nw, nh(原图像素), w, h, m, alpha }                                        图片
 *   m 是从这一块自己的坐标（左上角是 0,0）到画面的变换（只有平移、旋转）。 */
(function () {
  'use strict';
  const P = window.Pen, I = window.Ink;
  const X = {};
  const FONT = '"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei",sans-serif';
  const SERIF = '"Songti SC","STSong","Noto Serif CJK SC","Noto Serif SC","Source Han Serif SC","SimSun",serif';
  X.FONT = FONT; X.SERIF = SERIF;
  const isArt = op => op.layer === 'doodle';
  const isFlat = op => op.op === 'print' || op.op === 'image';

  /* ---------- 印刷体文字块：量字、换行（canvas 里画和 SVG 里写用同一份位置，两边一模一样） ----------
   * 每个字后面空 track 个字号（空格只空四分之一）；行高 lead 个字号，字的基线在这一行正中往下 0.38 个字号。
   * 换行：汉字之间哪里都能断；连着的字母、数字不拆开；行首不放「，。」这类标点。 */
  let mctx = null;
  const fontOf = op => `${op.bold ? 700 : 400} ${op.size}px ${op.font === 'serif' ? SERIF : FONT}`;
  X.fontOf = fontOf;
  const NO_START = /^[，。、！？：；」』）》”’…,.!?:;)]/;
  X.printLayout = function (op) {
    const key = [op.text, op.size, op.font, op.bold, op.track, op.lead, op.align, op.w].join('\u0001');
    if (op._lay && op._lay.key === key) return op._lay;
    if (!mctx) mctx = document.createElement('canvas').getContext('2d');
    mctx.font = fontOf(op);
    const size = op.size, tr = size * (op.track == null ? 0.12 : op.track), lineH = size * (op.lead || 1.5), maxW = op.w > 0 ? op.w : Infinity;
    const adv = ch => mctx.measureText(ch).width + (/\s/.test(ch) ? tr * 0.25 : tr);
    const lines = [];
    // 每个字记着它在原文里的位置 i（自由画布在纸上放光标用），每一行记着是第几段 hl
    let p0 = 0;
    String(op.text == null ? '' : op.text).split('\n').forEach((para, hl) => {
      const toks = Array.from(para.matchAll(/[A-Za-z0-9][A-Za-z0-9'’.,:%-]*|\s+|[\s\S]/gu));
      let cur = [], x = 0, soft = false;
      const flush = wrap => { while (cur.length && /\s/.test(cur[cur.length - 1].ch)) { x -= cur.pop().a; } lines.push({ spans: cur, width: Math.max(0, x - (cur.length ? tr : 0)), hl }); cur = []; x = 0; soft = !!wrap; };
      for (const mt of toks) {
        const tk = mt[0];
        let at = p0 + mt.index;
        const chars = Array.from(tk), ws = chars.map(adv), tw = ws.reduce((a, b) => a + b, 0);
        const space = /^\s+$/.test(tk);
        if (cur.length && !space && !NO_START.test(tk) && x + tw - tr > maxW) flush(true);
        if (space && !cur.length && soft) continue;   // 折行以后，行首的空格不要（段首的空格照留）
        chars.forEach((ch, i) => {
          if (cur.length && x + ws[i] - tr > maxW && chars.length > 1 && !space) flush(true);   // 一个词比一行还长：只好拆开
          cur.push({ ch, x, a: ws[i], i: at }); x += ws[i]; at += ch.length;
        });
      }
      flush();
      p0 += para.length + 1;
    });
    const width = maxW < Infinity ? maxW : Math.max(0, ...lines.map(l => l.width));
    lines.forEach((l, i) => {
      const off = op.align === 'center' ? (width - l.width) / 2 : op.align === 'right' ? width - l.width : 0;
      l.y = i * lineH; l.base = i * lineH + lineH / 2 + size * 0.38; l.off = off;
      if (off) l.spans.forEach(s => { s.x += off; });
    });
    op._lay = { key, lines, width, height: Math.max(lineH, lines.length * lineH), lineH };
    return op._lay;
  };
  const mat = op => op.m || [1, 0, 0, 1, 0, 0];
  X.drawPrint = function (ctx, op, alpha) {
    const L = X.printLayout(op);
    ctx.save(); ctx.transform(...mat(op));
    ctx.globalAlpha *= (op.alpha == null ? 1 : op.alpha) * (alpha == null ? 1 : alpha);
    ctx.fillStyle = op.color || '#1d1b19'; ctx.font = fontOf(op); ctx.textBaseline = 'alphabetic';
    for (const l of L.lines) for (const s of l.spans) if (!/\s/.test(s.ch)) ctx.fillText(s.ch, s.x, l.base);
    ctx.restore();
  };
  X.drawImageOp = function (ctx, op, alpha) {
    if (!op.img) return;
    ctx.save(); ctx.transform(...mat(op));
    ctx.globalAlpha *= (op.alpha == null ? 1 : op.alpha) * (alpha == null ? 1 : alpha);
    ctx.drawImage(op.img, 0, 0, op.w, op.h);
    ctx.restore();
  };
  // 什么都能画：笔画、填色交给 Ink，文字块、图片在这里
  function drawAny(ctx, op, alpha) {
    if (op.op === 'print') X.drawPrint(ctx, op, alpha);
    else if (op.op === 'image') X.drawImageOp(ctx, op, alpha);
    else I.drawOp(ctx, op);
  }
  X.drawAny = drawAny;

  /* ---------- 时间轴 ---------- */
  X.timeline = function (ops, o) {
    o = o || {};
    const speed = o.speed || 1, v0 = (o.pxPerMs || 0.95) * speed, pauseK = o.pauseK == null ? 0.5 : o.pauseK;
    let t = o.delay || 0;
    const items = [];
    for (const op of ops) {
      if (op.op === 'pause') { t += op.ms / speed; continue; }
      if (op.op === 'fill') { items.push({ op, t0: t, t1: t }); continue; }
      if (isFlat(op)) { const dur = Math.max(0, (op.fade == null ? 260 : op.fade) / speed); items.push({ op, t0: t, t1: t + dur }); t += dur; continue; }
      if (op.op !== 'stroke') continue;
      if (op.pause) t += op.pause * pauseK / speed;
      const dur = Math.max(16, op.st.total / (v0 * (op.speed || 1)));
      items.push({ op, t0: t, t1: t + dur });
      t += dur;
    }
    return { items, end: t };
  };

  /* ---------- 共用 ---------- */
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  const isDot = st => st.pts.length === 1 || st.total < st.w * 0.3;
  const meanW = st => { let s = 0; for (let i = 0; i < st.widths.length; i++) s += st.widths[i]; return s / (st.widths.length || 1); };
  const simplify = (st, eps) => P.rdp(st.pts.map(p => [p[0], p[1]]), eps);
  const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function smallSpans(sm) {   // 印刷体小字：手动字距（和网页上画在 canvas 里的一样：每个字后面空 0.2 个字）
    const out = []; if (!sm || !sm.text) return out;
    const cv = document.createElement('canvas').getContext('2d'); cv.font = `400 ${sm.size}px ${sm.font || FONT}`;
    let x = sm.x;
    for (const ch of sm.text) { out.push({ ch, x }); x += cv.measureText(ch).width + sm.size * (ch === ' ' ? 0.05 : 0.2); }
    return out;
  }
  X.drawSmall = function (ctx, sm, alpha) {
    if (!sm || !sm.text) return;
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.fillStyle = sm.color; ctx.font = `400 ${sm.size}px ${sm.font || FONT}`; ctx.textBaseline = 'top';
    let x = sm.x;
    for (const ch of sm.text) { ctx.fillText(ch, x, sm.y); x += ctx.measureText(ch).width + sm.size * (ch === ' ' ? 0.05 : 0.2); }
    ctx.restore();
  };
  function paperLayer(ctx, W, H, paper, grain) {
    if (!paper) return;
    ctx.save(); ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
    if (grain !== false) { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.5; ctx.fillStyle = ctx.createPattern(P.grain(), 'repeat'); ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }
  X.paperLayer = paperLayer;
  /* 一次画完：插画在下，字在上 */
  X.drawScene = function (ctx, scene) {
    for (const op of scene.ops) if (isArt(op)) drawAny(ctx, op);
    for (const op of scene.ops) if (!isArt(op)) drawAny(ctx, op);
    X.drawSmall(ctx, scene.small);
  };

  /* ---------- PNG：默认两倍分辨率（印刷也够）。o.type = 'image/jpeg' 就存成 JPG（有照片时文件小得多；JPG 没有透明，透明底垫白） ---------- */
  X.png = function (scene, o) {
    o = o || {};
    const k = o.scale || 2, cv = document.createElement('canvas'), jpg = o.type === 'image/jpeg';
    cv.width = Math.round(scene.W * k); cv.height = Math.round(scene.H * k);
    const ctx = cv.getContext('2d');
    if (jpg && !scene.paper) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height); }
    paperLayer(ctx, cv.width, cv.height, scene.paper, scene.grain);
    ctx.save(); ctx.scale(k, k); X.drawScene(ctx, scene); ctx.restore();
    return new Promise(res => cv.toBlob(res, jpg ? 'image/jpeg' : 'image/png', jpg ? (o.quality || 0.9) : undefined));
  };

  /* ---------- SVG：每一笔一条路径；animate 时每一笔按时间轴「写」出来（CSS 动画，不需要脚本） ---------- */
  X.svg = function (scene, o) {
    o = o || {};
    const W = scene.W, H = scene.H, anim = !!o.animate, loop = o.loop !== false;
    const tl = X.timeline(scene.ops, o);
    const hold = o.hold == null ? 2200 : o.hold;
    const T = (tl.end + (anim ? hold : 0)) / 1000;
    const pct = ms => (Math.max(0, Math.min(100, ms / 1000 / T * 100))).toFixed(3);
    const css = [], art = [], text = [];
    let n = 0, xlink = false;
    const appear = (id, t0) => css.push(`#${id}{animation-name:k${id}}@keyframes k${id}{0%,${pct(t0)}%{opacity:0}${pct(t0 + 1)}%,100%{opacity:1}}`);
    for (const it of tl.items) {
      const op = it.op, els = isArt(op) ? art : text, id = 's' + (n++);
      if (isFlat(op)) {   // 文字块、图片：一个 <g>，带着自己的位置和角度；动画里到时间淡入
        const a = op.alpha == null ? 1 : op.alpha;
        let body;
        if (op.op === 'image') { xlink = true; body = `<image x="0" y="0" width="${r1(op.w)}" height="${r1(op.h)}" preserveAspectRatio="none" xlink:href="${op.href}"/>`; }
        else {
          const L = X.printLayout(op);
          body = `<text font-family='${(op.font === 'serif' ? SERIF : FONT).replace(/'/g, '')}' font-size="${r2(op.size)}" font-weight="${op.bold ? 700 : 400}" fill="${op.color || '#1d1b19'}">` +
            L.lines.map(l => l.spans.filter(s => !/\s/.test(s.ch)).map(s => `<tspan x="${r1(s.x)}" y="${r1(l.base)}">${escXml(s.ch)}</tspan>`).join('')).join('') + '</text>';
        }
        els.push(`<g class="fx"${anim ? ` id="${id}"` : ''} transform="matrix(${mat(op).map(v => Math.round(v * 10000) / 10000).join(' ')})"${a < 1 && !anim ? ` opacity="${r2(a)}"` : ''}>${body}</g>`);
        if (anim) css.push(`#${id}{animation-name:k${id}}@keyframes k${id}{0%,${pct(it.t0)}%{opacity:0}${pct(Math.max(it.t1, it.t0 + 1))}%,100%{opacity:${r2(a)}}}`);
        continue;
      }
      if (op.op === 'fill') {   // 插画里先填纸色、再描边的形状：到时间才出现
        els.push(`<path${anim ? ` id="${id}"` : ''} d="M${op.poly.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L')}Z" fill="${op.color}" stroke="none"/>`);
        if (anim) appear(id, it.t0);
        continue;
      }
      const st = op.st;
      const alpha = st.alpha != null && st.alpha < 1 ? ` opacity="${r2(st.alpha)}"` : '';
      if (isDot(st)) {
        els.push(`<circle${anim ? ` id="${id}"` : ''} cx="${r1(st.pts[0][0])}" cy="${r1(st.pts[0][1])}" r="${r2(st.widths[0] / 2)}" fill="${st.color}" stroke="none"${alpha}/>`);
        if (anim) appear(id, it.t0);
        continue;
      }
      const pts = simplify(st, o.eps || 0.35);
      const d = 'M' + pts.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L');
      const w = r2(meanW(st));
      if (!anim) { els.push(`<path d="${d}" stroke="${st.color}" stroke-width="${w}"${alpha}/>`); continue; }
      const L = r1(P.len(pts) + 0.5);
      els.push(`<path id="${id}" d="${d}" stroke="${st.color}" stroke-width="${w}"${alpha}/>`);
      css.push(`#${id}{stroke-dasharray:${L} ${r1(L + w * 2 + 2)};animation-name:k${id}}@keyframes k${id}{0%,${pct(it.t0)}%{stroke-dashoffset:${L};opacity:0}${pct(it.t0 + 1)}%{opacity:1}${pct(it.t1)}%,100%{stroke-dashoffset:0;opacity:1}}`);
    }
    let small = '';
    if (scene.small && scene.small.text) {
      const sm = scene.small, spans = smallSpans(sm), base = r1(sm.y + sm.size * 0.88);   // 按字母基线放（设计软件不认 dominant-baseline）
      small = `<text class="sm" font-family='${FONT.replace(/'/g, '')}' font-size="${r2(sm.size)}" fill="${sm.color}">` +
        spans.map(s => `<tspan x="${r1(s.x)}" y="${base}">${escXml(s.ch)}</tspan>`).join('') + '</text>';
      if (anim) css.push(`.sm{animation-name:ksm}@keyframes ksm{0%,${pct(tl.end)}%{opacity:0}${pct(tl.end + 500)}%,100%{opacity:1}}`);
    }
    let head = '';
    if (anim) {
      const it = loop ? 'infinite' : '1';
      const fadeAt = loop ? pct(tl.end + hold - 450) : null;
      head = `<style>path,circle,.sm,.fx{animation-duration:${T.toFixed(3)}s;animation-timing-function:linear;animation-iteration-count:${it};animation-fill-mode:both}` +
        (loop ? `.w{animation:kw ${T.toFixed(3)}s linear infinite}@keyframes kw{0%,${fadeAt}%{opacity:1}100%{opacity:0}}` : '') +
        css.join('') + '@media (prefers-reduced-motion:reduce){path,circle,.sm,.fx,.w{animation:none!important}}</style>';
    }
    const bg = scene.paper ? `<rect width="${W}" height="${H}" fill="${scene.paper}"/>` : '';
    const g = (cls, els) => els.length ? `<g class="${cls}" fill="none" stroke-linecap="round" stroke-linejoin="round">${els.join('')}</g>` : '';
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"${xlink ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : ''} viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
      `<title>${escXml(scene.title || '认真体')}</title><desc>Made with 认真体 (Renzhen Type). Glyph skeletons derived from Make Me a Hanzi (Arphic Public License).</desc>` +
      head + bg + `<g class="w">` + g('art', art) + g('ink', text) + `${small}</g></svg>\n`;
  };

  /* ---------- Lottie（bodymovin 5.x JSON）：每一笔一组「路径 + 修剪路径 + 描边」，修剪的终点按时间轴从 0 走到 100；
   *            插画的填色形状到时间才出现。字一层、插画一层（插画在下） ---------- */
  X.lottie = function (scene, o) {
    o = o || {};
    const fr = o.fps || 30, tl = X.timeline(scene.ops, o), hold = o.hold == null ? 1500 : o.hold;
    const op = Math.ceil((tl.end + hold) / 1000 * fr);
    const F = ms => Math.round(ms / 1000 * fr * 100) / 100;
    const rgb = c => {
      const m = /^rgba?\(([^)]+)\)$/.exec(c);
      const v = m ? m[1].split(',').slice(0, 3).map(x => +x) : (h => h.length === 3 ? h.split('').map(x => parseInt(x + x, 16)) : [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)))(c.replace('#', ''));
      return v.map(x => Math.round(x / 255 * 1000) / 1000).concat([1]);
    };
    const lin = { i: { x: [1], y: [1] }, o: { x: [0], y: [0] } };
    const tr = opacity => ({ ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: opacity || { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 } });
    const shape = (pts, closed) => ({ ty: 'sh', nm: '路径', hd: false, ks: { a: 0, k: { c: closed, v: pts, i: pts.map(() => [0, 0]), o: pts.map(() => [0, 0]) } } });
    let n = 0;
    // 一笔（或者一块填色）→ 一组
    function groupOf(it) {
      const f0 = F(it.t0);
      if (it.op.op === 'fill') {
        const pts = it.op.poly.map(p => [r1(p[0]), r1(p[1])]);
        const show = f0 > 0 ? { a: 1, k: [{ t: 0, s: [0], h: 1 }, { t: f0, s: [100], h: 1 }] } : null;
        return { ty: 'gr', nm: '填色 ' + (++n), np: 2, bm: 0, hd: false, it: [shape(pts, true), { ty: 'fl', nm: '色', hd: false, c: { a: 0, k: rgb(it.op.color) }, o: { a: 0, k: 100 }, r: 1, bm: 0 }, tr(show)] };
      }
      if (it.op.op !== 'stroke') return null;
      const st = it.op.st;
      let pts = isDot(st) ? [[st.pts[0][0], st.pts[0][1]], [st.pts[0][0] + 0.1, st.pts[0][1]]] : simplify(st, o.eps || 0.35);
      pts = pts.map(p => [r1(p[0]), r1(p[1])]);
      const f1 = Math.max(F(it.t1), f0 + 1);
      return { ty: 'gr', nm: '笔 ' + (++n), np: 3, bm: 0, hd: false, it: [
        shape(pts, false),
        { ty: 'tm', nm: '写', hd: false, m: 1, s: { a: 0, k: 0 }, o: { a: 0, k: 0 }, e: { a: 1, k: [Object.assign({ t: f0, s: [0] }, lin), { t: f1, s: [100] }] } },
        { ty: 'st', nm: '笔', hd: false, c: { a: 0, k: rgb(st.color) }, o: { a: 0, k: Math.round((st.alpha == null ? 1 : st.alpha) * 100) }, w: { a: 0, k: r2(meanW(st)) }, lc: 2, lj: 2, ml: 4, bm: 0 },
        tr()
      ] };
    }
    const ks = { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [0, 0, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } };
    const layers = [], assets = [];
    let ind = 1;
    const shapeLayer = (nm, shapes) => ({ ddd: 0, ind: ind++, ty: 4, nm, sr: 1, ks, ao: 0, shapes, ip: 0, op, st: 0, bm: 0 });
    const art = [];
    if (!scene.ops.some(isFlat)) {
      const text = [];
      for (const it of tl.items) { const g = groupOf(it); if (g) (isArt(it.op) ? art : text).push(g); }
      // Lottie 里排在前面的在上面：字 → 插画 → 纸；同一层里也是后写的在上面
      if (text.length) layers.push(shapeLayer('手写', text.reverse()));
    } else {
      // 有文字块、图片（自由画布）：按先后分层——连着的笔画放一层，每个文字块、每张图片单独一层（图片层，素材直接嵌在文件里）
      const up = [];   // 从下往上
      let run = null, nFlat = 0;   // nFlat：素材编号（每个文字块、每张图片一个，不能重）
      for (const it of tl.items) {
        if (isArt(it.op)) { const g = groupOf(it); if (g) art.push(g); continue; }
        if (isFlat(it.op)) { run = null; up.push(flatLayer(it, nFlat++)); continue; }
        const g = groupOf(it); if (!g) continue;
        if (!run) { run = []; up.push({ shapes: run }); }
        run.push(g);
      }
      let k = 0;
      for (let i = up.length - 1; i >= 0; i--) {
        const L = up[i];
        if (L.shapes) layers.push(shapeLayer('手写 ' + (++k), L.shapes.reverse()));
        else { assets.push(L.asset); layers.push(Object.assign({ ind: ind++ }, L.layer)); }
      }
    }
    if (art.length) layers.push(shapeLayer('插画', art.reverse()));
    if (scene.paper) layers.push({ ddd: 0, ind: ind++, ty: 1, nm: '纸', sr: 1, ks, ao: 0, sw: scene.W, sh: scene.H, sc: scene.paper, ip: 0, op, st: 0, bm: 0 });
    return { v: '5.7.4', fr, ip: 0, op, w: scene.W, h: scene.H, nm: scene.title || '认真体', ddd: 0, assets, layers, markers: [] };

    // 文字块：先在画布上按两倍画好，存成 PNG 素材；图片：用原图。图层按 m 摆到位，到时间淡入
    function flatLayer(it, i) {
      const fop = it.op, m = mat(fop), sc = Math.hypot(m[0], m[1]) || 1, deg = Math.atan2(m[1], m[0]) * 180 / Math.PI;
      const alpha = Math.round((fop.alpha == null ? 1 : fop.alpha) * 100);
      let asset, ax = 0, ay = 0, sx, sy;
      if (fop.op === 'image') {
        asset = { id: 'img_' + i, w: fop.nw, h: fop.nh, u: '', p: fop.href, e: 1 };
        sx = fop.w / fop.nw * sc * 100; sy = fop.h / fop.nh * sc * 100;
      } else {
        const L = X.printLayout(fop), R = 2, pad = Math.ceil(fop.size * 0.3);
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.ceil((L.width + pad * 2) * R)); cv.height = Math.max(1, Math.ceil((L.height + pad * 2) * R));
        const c2 = cv.getContext('2d'); c2.scale(R, R); c2.translate(pad, pad);
        X.drawPrint(c2, Object.assign({}, fop, { m: null, alpha: 1, _lay: L }));
        asset = { id: 'txt_' + i, w: cv.width, h: cv.height, u: '', p: cv.toDataURL('image/png'), e: 1 };
        ax = pad * R; ay = pad * R; sx = sy = sc * 100 / R;
      }
      const f0 = F(it.t0), f1 = F(it.t1);
      const o2 = f1 > f0 ? { a: 1, k: [Object.assign({ t: f0, s: [0] }, lin), { t: f1, s: [alpha] }] } : f0 > 0 ? { a: 1, k: [{ t: 0, s: [0], h: 1 }, { t: f0, s: [alpha], h: 1 }] } : { a: 0, k: alpha };
      const lks = { o: o2, r: { a: 0, k: r2(deg) }, p: { a: 0, k: [r2(m[4]), r2(m[5]), 0] }, a: { a: 0, k: [ax, ay, 0] }, s: { a: 0, k: [r2(sx), r2(sy), 100] } };
      return { asset, layer: { ddd: 0, ty: 2, nm: fop.op === 'image' ? '图片' : '文字', refId: asset.id, sr: 1, ks: lks, ao: 0, ip: 0, op, st: 0, bm: 0 } };
    }
  };

  /* ---------- 一帧一帧地画：视频和 GIF 共用 ----------
   * fr = X.frames(scene, { fps, maxSide, lead, hold, bg, grain, read })
   *   第 f 帧画的是时间轴上第 f / fps 秒的样子（开头先停 lead 毫秒，写完再停 hold 毫秒），跟页面忙不忙、过了多久无关。
   *   fr.frame(f) 画到第 f 帧（f 只能往前走），返回画好的 canvas；一共 fr.N 帧、fr.T 毫秒。
   *   插画一层、字一层，叠在纸上（插画在字下面，和网页上一样）；印刷体小字在字写完以后 0.5 秒淡入。
   *   bg：没有纸（透明底）时垫的颜色，null 就保持透明；read：要逐帧读像素（GIF），画布都放在内存里，读起来快。 */
  X.frames = function (scene, o) {
    o = o || {};
    const fps = o.fps || 30, tl = X.timeline(scene.ops, o), lead = o.lead == null ? 400 : o.lead, hold = o.hold == null ? 1800 : o.hold;
    const fade = scene.small && scene.small.text ? 500 : 0;
    const T = lead + tl.end + fade + hold;
    const k = Math.min(1, (o.maxSide || 1920) / Math.max(scene.W, scene.H));
    const W = Math.round(scene.W * k / 2) * 2, H = Math.round(scene.H * k / 2) * 2;   // H.264 要偶数宽高
    const opt2d = o.read ? { willReadFrequently: true } : undefined;
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const out = mk(), paper = mk(), artCv = mk(), inkCv = mk();
    const octx = out.getContext('2d', opt2d), actx = artCv.getContext('2d', opt2d), ictx = inkCv.getContext('2d', opt2d);
    const bg = scene.paper || o.bg || null;
    if (bg) paperLayer(paper.getContext('2d', opt2d), W, H, bg, o.grain != null ? o.grain : scene.grain);
    actx.scale(k, k); ictx.scale(k, k);
    const drawn = new Array(tl.items.length).fill(0);
    let next = 0;   // 还没写完的第一笔
    function at(t) {
      let fading = null;   // 正在淡入的文字块、图片：淡入时盖在最上面单独画，出齐了才画进字的那一层（反复半透明叠画，边缘会越叠越重）
      for (let i = next; i < tl.items.length; i++) {
        const it = tl.items[i], ctx = isArt(it.op) ? actx : ictx;
        if (t < it.t0) break;
        if (it.op.op === 'fill') { if (!drawn[i]) { I.drawOp(ctx, it.op); drawn[i] = 1; } if (i === next) next++; continue; }
        if (isFlat(it.op)) {
          if (t < it.t1) { fading = { op: it.op, a: (t - it.t0) / (it.t1 - it.t0) }; break; }
          if (!drawn[i]) { drawAny(ctx, it.op); drawn[i] = 1; }
          if (i === next) next++;
          continue;
        }
        const st = it.op.st, n = st.pts.length;
        const s = it.t1 > it.t0 ? (t - it.t0) / (it.t1 - it.t0) * st.total : st.total;
        let j = drawn[i]; while (j < n && st.pts[j][2] <= s) j++;
        if (t >= it.t1) j = n;
        if (j > drawn[i]) { P.draw(ctx, st, drawn[i], j); drawn[i] = j; }
        if (j >= n && i === next) next++;
      }
      octx.clearRect(0, 0, W, H);
      if (bg) octx.drawImage(paper, 0, 0);
      octx.drawImage(artCv, 0, 0); octx.drawImage(inkCv, 0, 0);
      if (fading) { octx.save(); octx.scale(k, k); drawAny(octx, fading.op, fading.a); octx.restore(); }
      if (scene.small && t > tl.end) { octx.save(); octx.scale(k, k); X.drawSmall(octx, scene.small, Math.min(1, (t - tl.end) / 500)); octx.restore(); }
      return out;
    }
    return { W, H, k, fps, T, N: Math.floor(T * fps / 1000) + 1, canvas: out, ctx: octx, frame: f => at(f * 1000 / fps - lead) };
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- 视频 ----------
   * 首选 WebCodecs：一帧一帧编码，每一帧带着自己的时间戳（第 f 帧就是第 f / 30 秒），再装进 MP4（mp4.js，要先加载）。
   *   以前用 MediaRecorder 按真实时间录：录的时候页面一忙（刚打开时还在排后面的版面、下汉字数据），那几秒就没有新画面，
   *   之后又一下子补上好几帧——放出来就是开头几秒不动、然后从后面接着写。逐帧编码和页面忙不忙无关，一般还比实时快。
   * 没有 WebCodecs、不支持 H.264（或者编码器出错）时，才退回 MediaRecorder 实时录：
   *   o.beforeRecord() 先让页面把手上的活干完；等录像机真的开始了再走时间轴；中途卡了不追赶，后面整体往后挪
   *   （视频里会停一下，但不会快进、不会丢字）。
   * o.onProgress(已经做到的毫秒, 总毫秒, 'encode' | 'record') */
  const recType = function () {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
    const list = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return list.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }) || null;
  };
  X.recorderType = recType;
  X.videoType = function () { return (window.VideoEncoder && window.VideoFrame ? 'video/mp4' : null) || recType(); };
  // H.264：先试 Baseline（没有 B 帧，帧的顺序就是播放顺序），level 4.0 够 1920×1080 / 1080×1920 每秒 30 帧
  async function pickAvc(W, H, fps, bitrate) {
    for (const codec of ['avc1.42e028', 'avc1.42e02a', 'avc1.42e032', 'avc1.4d0028', 'avc1.640028']) {
      const cfg = { codec, width: W, height: H, bitrate, framerate: fps, avc: { format: 'avc' } };
      try { const r = await VideoEncoder.isConfigSupported(cfg); if (r && r.supported) return cfg; } catch (e) { /* 这个配置不认，试下一个 */ }
    }
    return null;
  }
  async function viaCodec(scene, o) {
    const M = window.RenzhenMp4, fps = o.fps || 30;
    const fr = X.frames(scene, Object.assign({}, o, { fps, bg: '#ffffff' }));
    const cfg = await pickAvc(fr.W, fr.H, fps, o.bitrate || 8e6);
    if (!cfg) return null;
    const samples = []; let desc = null, err = null;
    const enc = new VideoEncoder({
      output(chunk, meta) {
        const d = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (d && !desc) desc = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d.slice(0));
        const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b);
        samples.push({ data: b, ts: chunk.timestamp, key: chunk.type === 'key' });
      },
      error(e) { err = e; }
    });
    const us = 1e6 / fps;
    let yieldAt = performance.now();
    try {
      enc.configure(cfg);
      for (let f = 0; f < fr.N; f++) {
        if (err) throw err;
        if (o.cancelled && o.cancelled()) throw new Error('取消了');
        fr.frame(f);
        const vf = new VideoFrame(fr.canvas, { timestamp: Math.round(f * us), duration: Math.round(us), alpha: 'discard' });
        enc.encode(vf, { keyFrame: f % (fps * 2) === 0 });   // 两秒一个关键帧，拖动时跳得准
        vf.close();
        while (enc.encodeQueueSize > 4 && !err) await sleep(2);
        if (o.onProgress) o.onProgress(Math.min(fr.T, (f + 1) * 1000 / fps), fr.T, 'encode');
        if (performance.now() - yieldAt > 24) { await sleep(0); yieldAt = performance.now(); }   // 让一让：进度能刷新，页面不卡
      }
      await enc.flush();
    } finally { if (enc.state !== 'closed') enc.close(); }
    if (err) throw err;
    if (samples.length < 2) return null;
    for (let i = 1; i < samples.length; i++) if (samples[i].ts <= samples[i - 1].ts) return null;   // 出了 B 帧：这个简单的封装不处理，改用录的
    const avcC = desc || M.avcC(samples);
    return { blob: M.mux({ width: fr.W, height: fr.H, samples, avcC }), ext: 'mp4', type: 'video/mp4' };
  }
  async function viaRecorder(scene, o) {
    const type = recType();
    if (!type) throw new Error('这个浏览器不能录视频');
    const fps = o.fps || 30, dt = 1000 / fps;
    const fr = X.frames(scene, Object.assign({}, o, { fps, bg: '#ffffff' }));
    const stream = fr.canvas.captureStream(0), track = stream.getVideoTracks()[0];
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: o.bitrate || 8e6 });
    const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(res => { rec.onstop = res; });
    const started = new Promise(res => { rec.onstart = res; });
    rec.start(250);
    fr.frame(0); track.requestFrame();
    await Promise.race([started, sleep(1500)]);   // 录像机真的开始了再走时间轴（Chrome 里要等几百毫秒）
    let t0 = performance.now();
    for (let f = 0; f < fr.N; f++) {
      if (o.cancelled && o.cancelled()) break;
      fr.frame(f); track.requestFrame();
      if (o.onProgress) o.onProgress(Math.min(fr.T, (f + 1) * dt), fr.T, 'record');
      const due = t0 + (f + 1) * dt, now = performance.now();
      if (now > due + 2 * dt) t0 += now - due;   // 页面卡了一下：不追赶（追赶会把好几帧挤在一起，看着像快进），后面整体往后挪
      await sleep(Math.max(0, t0 + (f + 1) * dt - performance.now()));
    }
    rec.stop(); await stopped;
    track.stop();
    return { blob: new Blob(chunks, { type: type.split(';')[0] }), ext: /mp4/.test(type) ? 'mp4' : 'webm', type };
  }
  X.video = async function (scene, o) {
    o = o || {};
    if (window.VideoEncoder && window.VideoFrame && window.RenzhenMp4) {
      try { const r = await viaCodec(scene, o); if (r) return r; }
      catch (e) { if (/取消/.test(e && e.message)) throw e; console.warn('逐帧编码没成，改成实时录：', e); }
    }
    if (o.beforeRecord) await o.beforeRecord();
    return viaRecorder(scene, o);
  };

  /* ---------- GIF 动图（gif.js，要先加载）：一帧一帧画，和上一帧比，只存变了的那一块 ----------
   * 默认每秒 20 帧、长边 720（聊天、网页里够看，文件不大）。调色板按写完的样子挑；透明底时 GIF 只有全透明和不透明，字的边缘会硬一点。
   * 写完以后停 2 秒，再从头写（一直循环）。o.onProgress(已经做到的毫秒, 总毫秒) */
  X.gif = async function (scene, o) {
    o = o || {};
    const G = window.RenzhenGif;
    if (!G) throw new Error('GIF 编码器没加载');
    const fps = o.fps || 20, dt = 1000 / fps, transparent = !scene.paper;
    const fr = X.frames(scene, Object.assign({ maxSide: 720, hold: 2000 }, o, { fps, bg: null, read: true }));
    const W = fr.W, H = fr.H;
    // 调色板：先画一张写完的
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    const fctx = full.getContext('2d', { willReadFrequently: true });
    if (scene.paper) paperLayer(fctx, W, H, scene.paper, o.grain != null ? o.grain : scene.grain);
    fctx.save(); fctx.scale(fr.k, fr.k); X.drawScene(fctx, scene); fctx.restore();
    const enc = G.encoder(W, H, G.palette(fctx.getImageData(0, 0, W, H).data, { transparent }), { transparent, loop: 0 });
    let yieldAt = performance.now();
    for (let f = 0; f < fr.N; f++) {
      if (o.cancelled && o.cancelled()) throw new Error('取消了');
      fr.frame(f);
      enc.push(fr.ctx.getImageData(0, 0, W, H).data);
      enc.wait(dt);
      if (o.onProgress) o.onProgress(Math.min(fr.T, (f + 1) * dt), fr.T);
      if (performance.now() - yieldAt > 24) { await sleep(0); yieldAt = performance.now(); }
    }
    return { blob: enc.finish(), ext: 'gif', type: 'image/gif', w: W, h: H };
  };

  window.RenzhenExport = X;
})();

/* ---- analysis.js ---- */
/* analysis.js — 笔迹测量：把一个写好的字（按笔顺的笔画折线）和标准骨架对齐，量出「这个人是怎么写的」。
 * 浏览器和 node 都能用（node 里先 globalThis.window = globalThis 再加载 pen.js、hand.js、strokes-data.js）。
 *
 * 对齐分三层，量出来的东西一层一层剥掉：
 *   1. 相似变换（只有缩放 + 平移）：把写的字放进骨架的 1024 em 格子里，得到「字有多大、写在哪」；
 *   2. 整字线性变换 A（2×2）：字的胖瘦（aspect）、竖往哪边倒（slant）、右边比左边高多少（rise）；
 *   3. 去掉 A 以后，每一笔、每个接口、每个部件和骨架的差别：角度、长短、两头伸出去多少、弯不弯、
 *      接口是出头还是没碰到、部件放大缩小挪了多少。
 * 这些量按笔画类型汇总起来，就是这个人的「笔迹模型参数」（见 model.js）。 */
(function () {
  'use strict';
  const P = window.Pen, H = window.Hand;
  const A = {};
  const EM = 1024;

  /* ---------- 几何小工具 ---------- */
  const len = pts => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };
  A.len = len;
  function resampleN(pts, n) {          // 按弧长等分成 n 个点
    if (pts.length === 1) return Array.from({ length: n }, () => pts[0].slice());
    const L = len(pts), out = [];
    let i = 1, acc = 0;
    for (let k = 0; k < n; k++) {
      const s = L * k / (n - 1);
      while (i < pts.length - 1 && acc + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < s) { acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); i++; }
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = Math.max(0, Math.min(1, (s - acc) / l));
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
  }
  A.resampleN = resampleN;
  const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const normA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  A.normA = normA;
  // 方向角的差：笔画可以反着写（撇从下往上），这里只比较「线的方向」，差别折到 (-90°, 90°]
  const dAxis = (a, b) => { let d = normA(a - b); if (d > Math.PI / 2) d -= Math.PI; if (d <= -Math.PI / 2) d += Math.PI; return d; };
  function nearOn(p, s) {
    if (s.length === 1) return { d: Math.hypot(p[0] - s[0][0], p[1] - s[0][1]), at: 0, k: 0 };
    let best = 1e9, at = 0, acc = 0, k = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L) : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
      if (d < best) { best = d; at = acc + t * L; k = i - 1; }
      acc += L;
    }
    return { d: best, at, k };
  }
  A.nearOn = nearOn;
  function bbox(list) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of list) for (const [x, y] of s) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  A.bbox = bbox;
  // 笔画尾巴（e=1）或开头（e=0）往外的方向：取离端点 span 以内的那一小段
  function endDir(s, e, span) {
    const pts = e ? s : s.slice().reverse();
    const p = pts[pts.length - 1];
    let acc = 0, q = pts[0];
    for (let i = pts.length - 2; i >= 0; i--) { acc += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); q = pts[i]; if (acc >= span) break; }
    const dx = p[0] - q[0], dy = p[1] - q[1], L = Math.hypot(dx, dy) || 1;
    return [dx / L, dy / L];
  }
  A.endDir = endDir;
  /* 从端点 p 沿方向 dir 的直线和折线 s 的交点：返回 τ（交点 = p + τ·dir），离 0 最近的那个；没有交点返回 null。
   * ext：把 s 的两头各延长一点再算（接口在 s 的头上时也能算） */
  function rayHit(p, dir, s, ext) {
    let pts = s;
    if (ext && s.length >= 2) {
      const d0 = endDir(s, 0, 30), d1 = endDir(s, 1, 30);
      pts = [[s[0][0] + d0[0] * ext, s[0][1] + d0[1] * ext]].concat(s, [[s[s.length - 1][0] + d1[0] * ext, s[s.length - 1][1] + d1[1] * ext]]);
    }
    let best = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], sx = b[0] - a[0], sy = b[1] - a[1];
      const den = dir[0] * sy - dir[1] * sx;
      if (Math.abs(den) < 1e-9) continue;
      const qx = a[0] - p[0], qy = a[1] - p[1];
      const tau = (qx * sy - qy * sx) / den, u = (qx * dir[1] - qy * dir[0]) / den;
      if (u < 0 || u > 1) continue;
      if (!best || Math.abs(tau) < Math.abs(best)) best = tau;
    }
    return best;
  }
  A.rayHit = rayHit;
  function rdp(pts, eps) { return P.rdp(pts, eps); }

  function segX(a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return false;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t > 0 && t < 1 && u > 0 && u < 1;
  }
  const crosses = (a, b) => { for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) if (segX(a[i - 1], a[i], b[j - 1], b[j])) return true; return false; };
  /* 去掉楷体起笔的「顿」和收笔的小回锋：第一段很短又拐了一下，就顺着第二段的方向接回去（钩不动） */
  A.deSerif = function (s, hookEnd) {
    const L = len(s); if (s.length < 3 || L < 60) return s;
    const out = s.map(p => p.slice());
    const seg = (a, b) => [b[0] - a[0], b[1] - a[1]];
    const angOf = v => Math.atan2(v[1], v[0]);
    const v0 = seg(out[0], out[1]), v1 = seg(out[1], out[2]), l0 = Math.hypot(v0[0], v0[1]), l1 = Math.hypot(v1[0], v1[1]) || 1;
    if (l0 < 0.22 * L && Math.abs(A.normA(angOf(v0) - angOf(v1))) > 0.4) { const k = Math.min(l0 * 0.5, l1 * 0.5); out[0] = [out[1][0] - v1[0] / l1 * k, out[1][1] - v1[1] / l1 * k]; }
    else if (l0 < 0.15 * L && out.length >= 4) {
      // 慢慢拐进来的「顿」（目 的左竖：48° → 63° → 90°）：和这一笔前四分之一的主方向比
      let acc = 0, q = out[out.length - 1]; for (let i = 2; i < out.length; i++) { acc += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); if (acc >= 0.25 * L) { q = out[i]; break; } }
      const vb = seg(out[1], q), lb = Math.hypot(vb[0], vb[1]) || 1;
      if (Math.abs(A.normA(angOf(v0) - angOf(vb))) > 0.5) { const k = Math.min(l0 * 0.5, lb * 0.3); out[0] = [out[1][0] - vb[0] / lb * k, out[1][1] - vb[1] / lb * k]; }
    }
    if (!hookEnd) {
      const n = out.length, w0 = seg(out[n - 2], out[n - 1]), w1 = seg(out[n - 3], out[n - 2]), m0 = Math.hypot(w0[0], w0[1]), m1 = Math.hypot(w1[0], w1[1]) || 1;
      if (m0 < 0.16 * L && Math.abs(A.normA(angOf(w0) - angOf(w1))) > 0.5) { const k = Math.min(m0 * 0.6, m1 * 0.5); out[n - 1] = [out[n - 2][0] + w1[0] / m1 * k, out[n - 2][1] + w1[1] / m1 * k]; }
    }
    return out;
  };

  /* ---------- 骨架里笔画之间的关系 ----------
   * T：一笔的头/尾顶在另一笔的中段（「土」的竖脚踩在底横中间）；
   * L：两笔的端点碰在一起（「口」的左上角）。返回 [{kind, i, e, j, je, at}] */
  /* 第二版：楷体骨架（笔画的中线）在框的角上常常没碰上——日 的左竖从框外面「顿」进来，离横折 80；
   * 中间那一横的中线比笔画短，离右边 120。只按「端点离另一笔 42 以内」找接口，这些角全被当成「自由端」剪短了，
   * 小 日 就散成「丨 三」。所以横、竖、折再加一条：顺着这一头的方向往前看，0.11 em 以内撞上一条和它差不多垂直的笔画，也算接口。
   * 撇、捺、点不加（心 的点、八 的两笔本来就不碰） */
  const RAY_TYPES = { h: 1, v: 1, hz: 1, vz: 1, ti: 0, pie: 0, na: 0, dot: 0, pz: 1, other: 1 };
  /* 笔画分类（在 hand.js 的基础上）：往左下走、离竖直超过 8°、不带钩的「竖」其实是陡撇（乍、生、斤 的第一笔）。
   * 当竖处理会被「拉正」成一竖，再加上整字往右下倒，撇就没了：昨 → 非 */
  A.classify = function (s) {
    const c = H.classify(s);
    if (c.type === 'v' && !c.hook && s.length >= 2) {
      const a = Math.atan2(s[s.length - 1][1] - s[0][1], s[s.length - 1][0] - s[0][0]);
      if (a > Math.PI / 2 + 9 && a < Math.PI - 0.5) return Object.assign({}, c, { type: 'pie', was: 'v' });
    }
    return c;
  };
  // comps：每一笔属于哪个部件（可选）。「往前看」只在同一个部件里找：框的角都在一个部件里；
  // 不同部件之间（麻 里的 广 和 林）本来就分开，一接上，里面的 木 就被拉散了
  A.relations = function (S, comps) {
    const n = S.length, lens = S.map(len), bbs = S.map(s => bbox([s]));
    const types = H && H.classify ? S.map(s => s.length >= 2 ? A.classify(s).type : 'dot') : S.map(() => 'other');
    const ok = i => S[i].length >= 2 && lens[i] >= 40, okJ = j => S[j].length >= 2 && lens[j] >= 60;
    const endP = (i, e) => e ? S[i][S[i].length - 1] : S[i][0];
    const sameComp = (i, j) => !comps || comps[i] == null || comps[i] === comps[j];
    // 和别的笔画交叉的笔（木 的横、十 的两笔）两头本来就是空着的，不「往前看」：只有框那样「头尾接别人、中间不交叉」的笔才看
    const crossPair = new Set(), crossAny = new Array(n).fill(false);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (S[i].length >= 2 && S[j].length >= 2 && crosses(S[i], S[j])) { crossPair.add(i * 256 + j); crossAny[i] = crossAny[j] = true; }
    const found = new Map();
    // 第一遍：端点离另一笔 42 以内（端点不能是两笔交叉穿过去的那一头，这里只要「接上」的）
    for (let i = 0; i < n; i++) { if (!ok(i)) continue; for (const e of [0, 1]) {
      const p = endP(i, e); let best = null;
      for (let j = 0; j < n; j++) {
        if (j === i || !okJ(j)) continue;
        const bj = bbs[j]; if (p[0] < bj.x0 - 50 || p[0] > bj.x1 + 50 || p[1] < bj.y0 - 50 || p[1] > bj.y1 + 50) continue;
        const r = nearOn(p, S[j]);
        if (r.d <= 42 && (!best || r.d < best.d)) best = { d: r.d, j, at: r.at / lens[j] };
      }
      if (best) found.set(i * 2 + e, best);
    } }
    // 第二遍：框的角（L）：横、竖、折的端点和另一笔横、竖、折的端点 70 以内，方向差不多垂直——口、日 的左上角、左下角
    const rayable = i => RAY_TYPES[types[i]] && lens[i] >= 90 && !crossAny[i];
    for (let i = 0; i < n; i++) { if (!ok(i) || !rayable(i)) continue; for (const e of [0, 1]) {
      if (found.has(i * 2 + e)) continue;
      const p = endP(i, e), dir = endDir(S[i], e, 50); let best = null;
      for (let j = 0; j < n; j++) {
        if (j === i || !okJ(j) || !sameComp(i, j) || !RAY_TYPES[types[j]]) continue;
        for (const ej of [0, 1]) {
          const q = endP(j, ej), dq = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dq > 70) continue;
          const dj = endDir(S[j], ej, 50), cos = Math.abs(dir[0] * dj[0] + dir[1] * dj[1]);
          if (cos < 0.6 && (!best || dq < best.d)) best = { d: dq, j, at: ej, ray: true };
        }
      }
      if (best) found.set(i * 2 + e, best);
    } }
    // 第三遍：往前看（0.13 em 以内撞上一笔和它差不多垂直的）。两种情况才算：
    //   · 撞上的是前面已经写好的笔（按笔顺）：写字的人只会朝纸上已经有的笔画去（乍 的横从撇上起笔、日 的中间一横收在右边）；
    //   · 接上以后围成一个圈：这两笔已经通过别的接口、交叉连在一起了。
    // 竹字头 左边 𠂉 的横往右看，看到的是右边那个还没写的 𠂉：不接（两横会连成一横）
    const par = Array.from({ length: n }, (v, i) => i), root = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
    for (const [k, r] of found) { const a = root(Math.floor(k / 2)), b = root(r.j); if (a !== b) par[a] = b; }
    for (const k of crossPair) { const a = root(Math.floor(k / 256)), b = root(k % 256); if (a !== b) par[a] = b; }
    for (let i = 0; i < n; i++) { if (!ok(i) || !rayable(i)) continue; for (const e of [0, 1]) {
      if (found.has(i * 2 + e)) continue;
      const p = endP(i, e), dir = endDir(S[i], e, 50); let best = null;
      for (let j = 0; j < n; j++) {
        if (j === i || !okJ(j) || !sameComp(i, j) || (j > i && root(i) !== root(j))) continue;
        const bj = bbs[j]; if (p[0] < bj.x0 - 140 || p[0] > bj.x1 + 140 || p[1] < bj.y0 - 140 || p[1] > bj.y1 + 140) continue;
        const tau = rayHit(p, dir, S[j], 36);
        if (tau == null || tau <= 0 || tau > 135) continue;
        const hit = [p[0] + dir[0] * tau, p[1] + dir[1] * tau], r = nearOn(hit, S[j]);
        const k = Math.min(S[j].length - 2, r.k), sd = [S[j][k + 1][0] - S[j][k][0], S[j][k + 1][1] - S[j][k][1]], sl = Math.hypot(sd[0], sd[1]) || 1;
        const cos = Math.abs((sd[0] * dir[0] + sd[1] * dir[1]) / sl);   // 撞上的那一段和这一笔的方向：差不多垂直才算（cos < 0.6，夹角 > 53°）
        if (cos < 0.6 && (!best || tau < best.d)) best = { d: tau, j, at: Math.max(0, Math.min(1, r.at / lens[j])), ray: true };
      }
      if (best) found.set(i * 2 + e, best);
    } }
    const out = [];
    for (let i = 0; i < n; i++) for (const e of [0, 1]) {
      const b = found.get(i * 2 + e); if (!b) continue;
      const kind = b.at > 0.1 && b.at < 0.9 ? 'T' : 'L';
      out.push({ kind, i, e, j: b.j, je: b.at < 0.5 ? 0 : 1, at: b.at, d: b.d, ray: !!b.ray });
    }
    return out;
  };
  /* 接口：端点相对另一笔「出头了多少」（正 = 穿过去了，负 = 没碰到）。em 单位 */
  A.overshoot = function (si, e, sj) {
    if (!si || !sj || si.length < 2 || sj.length < 2) return null;
    const p = e ? si[si.length - 1] : si[0];
    const dir = endDir(si, e, 60);
    const tau = rayHit(p, dir, sj, 140);
    if (tau == null || Math.abs(tau) > 260) return null;
    return -tau;
  };

  /* ---------- 拟合 ---------- */
  function fitSim(Ps, Qs) {   // q ≈ s·p + t（不转）
    let mpx = 0, mpy = 0, mqx = 0, mqy = 0; const n = Ps.length;
    for (let i = 0; i < n; i++) { mpx += Ps[i][0]; mpy += Ps[i][1]; mqx += Qs[i][0]; mqy += Qs[i][1]; }
    mpx /= n; mpy /= n; mqx /= n; mqy /= n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) { const px = Ps[i][0] - mpx, py = Ps[i][1] - mpy; num += px * (Qs[i][0] - mqx) + py * (Qs[i][1] - mqy); den += px * px + py * py; }
    const s = num / (den || 1);
    return { s, tx: mqx - s * mpx, ty: mqy - s * mpy };
  }
  function fit1(ps, qs) {      // q ≈ s·(p - mp) + mq；s = sd(q)/sd(p)（RMA，两边都有「误差」时不偏小）
    const n = ps.length; let mp = 0, mq = 0; for (let i = 0; i < n; i++) { mp += ps[i]; mq += qs[i]; } mp /= n; mq /= n;
    let vp = 0, vq = 0, cv = 0; for (let i = 0; i < n; i++) { vp += (ps[i] - mp) * (ps[i] - mp); vq += (qs[i] - mq) * (qs[i] - mq); cv += (ps[i] - mp) * (qs[i] - mq); }
    return { s: (cv < 0 ? -1 : 1) * Math.sqrt(vq / (vp || 1)), mp, mq, r: cv / Math.sqrt((vp * vq) || 1) };
  }
  function fitLin(Qs, Ws) {   // (w - cw) ≈ M (q - cq)
    const n = Qs.length; let cqx = 0, cqy = 0, cwx = 0, cwy = 0;
    for (let i = 0; i < n; i++) { cqx += Qs[i][0]; cqy += Qs[i][1]; cwx += Ws[i][0]; cwy += Ws[i][1]; }
    cqx /= n; cqy /= n; cwx /= n; cwy /= n;
    let sxx = 0, sxy = 0, syy = 0, bx0 = 0, bx1 = 0, by0 = 0, by1 = 0;
    for (let i = 0; i < n; i++) {
      const x = Qs[i][0] - cqx, y = Qs[i][1] - cqy, u = Ws[i][0] - cwx, v = Ws[i][1] - cwy;
      sxx += x * x; sxy += x * y; syy += y * y; bx0 += x * u; bx1 += y * u; by0 += x * v; by1 += y * v;
    }
    const det = sxx * syy - sxy * sxy || 1;
    const inv = [[syy / det, -sxy / det], [-sxy / det, sxx / det]];
    const M = [[inv[0][0] * bx0 + inv[0][1] * bx1, inv[1][0] * bx0 + inv[1][1] * bx1], [inv[0][0] * by0 + inv[0][1] * by1, inv[1][0] * by0 + inv[1][1] * by1]];
    return { M, cq: [cqx, cqy], cw: [cwx, cwy] };
  }
  const apply = (M, p, c0, c1) => { const x = p[0] - c0[0], y = p[1] - c0[1]; return [c1[0] + M[0][0] * x + M[0][1] * y, c1[1] + M[1][0] * x + M[1][1] * y]; };
  const inv2 = M => { const d = M[0][0] * M[1][1] - M[0][1] * M[1][0] || 1; return [[M[1][1] / d, -M[0][1] / d], [-M[1][0] / d, M[0][0] / d]]; };
  A.applyLin = apply; A.inv2 = inv2;

  /* 点 p 到折线 s 的投影：最近点 q、那一段的法向 n、带符号的垂直距离 o（只算垂直方向：顺着笔画方向的差别不算） */
  function proj(p, s) {
    let best = 1e18, q = s[0], n = [0, 1], o = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      if (L2 < 1e-9) continue;
      let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = a[0] + dx * t, qy = a[1] + dy * t, d2 = (p[0] - qx) * (p[0] - qx) + (p[1] - qy) * (p[1] - qy);
      if (d2 < best) { best = d2; const L = Math.sqrt(L2); q = [qx, qy]; n = [-dy / L, dx / L]; o = (p[0] - qx) * n[0] + (p[1] - qy) * n[1]; }
    }
    return { q, n, o };
  }
  A.proj = proj;
  /* 只用「垂直方向的偏差」拟合一个位移场 d(x,y) = Σ c·φ(x,y)：每个点给一个方程 n·d(q) = o。
   * 笔画两头剪短、伸长不影响（那是顺着笔画方向的），所以比「点对点」稳。ridge：系数往 0 收一点（点少的时候不乱跳） */
  function solve(M, y) {
    const p = y.length, A2 = M.map((r, i) => Array.from(r).concat([y[i]]));
    for (let c = 0; c < p; c++) {
      let piv = c; for (let r = c + 1; r < p; r++) if (Math.abs(A2[r][c]) > Math.abs(A2[piv][c])) piv = r;
      const tmp = A2[c]; A2[c] = A2[piv]; A2[piv] = tmp;
      const d = A2[c][c] || 1e-12;
      for (let r = 0; r < p; r++) if (r !== c) { const f = A2[r][c] / d; if (f) for (let k = c; k <= p; k++) A2[r][k] -= f * A2[c][k]; }
    }
    return A2.map((r, i) => r[p] / (r[i] || 1e-12));
  }
  function fitPerp(pts, basis, ridge) {
    const m = basis(0, 0).length, P = 2 * m;
    const XtX = Array.from({ length: P }, () => new Float64Array(P)), Xty = new Float64Array(P);
    for (const t of pts) {
      const f = basis(t.x, t.y), row = new Float64Array(P);
      for (let k = 0; k < m; k++) { row[k] = t.n[0] * f[k]; row[m + k] = t.n[1] * f[k]; }
      for (let a = 0; a < P; a++) { if (!row[a]) continue; Xty[a] += row[a] * t.o; for (let b = 0; b < P; b++) XtX[a][b] += row[a] * row[b]; }
    }
    for (let a = 0; a < P; a++) XtX[a][a] += (ridge[a % m] || 0) * Math.max(1, pts.length);
    const c = solve(XtX, Xty);
    return { a: Array.from(c.slice(0, m)), b: Array.from(c.slice(m)) };
  }
  A.fitPerp = fitPerp;
  // 二次位移场的基：坐标先归一到 [-1, 1]（字的中心是 512）
  const QB = (x, y) => [1, x, y, x * x, x * y, y * y];
  A.QB = QB;
  const WARP_RIDGE = [0, 0.002, 0.002, 0.02, 0.02, 0.02];
  A.warpAt = (W, x, y) => { const f = QB((x - 512) / 512, (y - 512) / 512); let dx = 0, dy = 0; for (let k = 0; k < 6; k++) { dx += W.a[k] * f[k]; dy += W.b[k] * f[k]; } return [dx, dy]; };
  /* 每一笔旁边有多少空：骨架里离它最近、又不和它相连（不交叉、不接上）的笔画有多远。没有就算 CLEAR_MAX */
  const CLEAR_MAX = 360;
  function polyDist(a, b) {
    let m = 1e9;
    for (const p of resampleN(a, 14)) m = Math.min(m, nearOn(p, b).d);
    for (const p of resampleN(b, 14)) m = Math.min(m, nearOn(p, a).d);
    return m;
  }
  A.clearance = function (S, rels, comps) {
    rels = rels || A.relations(S, comps);
    const n = S.length, link = new Set(rels.map(r => Math.min(r.i, r.j) * 256 + Math.max(r.i, r.j)));
    const bbs = S.map(s => bbox([s])), out = new Array(n).fill(CLEAR_MAX);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (S[i].length < 2 || S[j].length < 2 || link.has(i * 256 + j)) continue;
      const bi = bbs[i], bj = bbs[j];
      if (bi.x0 - bj.x1 > CLEAR_MAX || bj.x0 - bi.x1 > CLEAR_MAX || bi.y0 - bj.y1 > CLEAR_MAX || bj.y0 - bi.y1 > CLEAR_MAX) continue;
      if (crosses(S[i], S[j])) continue;
      const d = polyDist(S[i], S[j]);
      if (d < out[i]) out[i] = d; if (d < out[j]) out[j] = d;
    }
    return out.map(v => Math.max(20, v));
  };
  A.CLEAR_MAX = CLEAR_MAX;

  /* 一笔的「弯」：折线离弦最远的距离 / 弦长（拐角很硬的折笔不算，单独数拐角） */
  function bend(pts) {
    if (pts.length < 3) return 0;
    const a = pts[0], b = pts[pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let m = 0; for (const p of pts) m = Math.max(m, Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L);
    return m / L;
  }
  function corners(pts, eps, minTurn) {
    const s = rdp(pts, eps); let n = 0;
    for (let i = 1; i < s.length - 1; i++) { const d = Math.abs(normA(ang(s[i], s[i + 1]) - ang(s[i - 1], s[i]))); if (d > (minTurn || 0.9)) n++; }
    return n;
  }
  A.corners = corners;
  // 去掉像素台阶：轻微平滑 + 简化
  function clean(pts, eps) {
    if (pts.length < 3) return pts.map(p => p.slice());
    const sm = pts.map((p, i) => i === 0 || i === pts.length - 1 ? p.slice() : [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4]);
    return rdp(sm, eps);
  }

  /* ---------- 量一个字 ----------
   * sample: { ch, strokes: [[piece, piece…] 或 []], pen(px), widths? }（strokes 按标准笔顺，坐标随意：图片像素或画布像素都行） */
  A.measure = function (sample) {
    const gl = H.han(sample.ch); if (!gl) return null;
    const S = gl.strokes.map(s => s.pts.map(p => p.slice()));
    const types = S.map(s => A.classify(s));
    const comps = gl.strokes.map(s => s.comp);
    const K = 16;
    const Ps = [], Qs = [], idx = [];
    const Wraw = sample.strokes.map(pcs => (pcs || []).filter(p => p && p.length));
    S.forEach((s, i) => {
      const pcs = Wraw[i]; if (!pcs || !pcs.length) return;
      const w = [].concat(...pcs);
      if (w.length < 1) return;
      const rs = resampleN(s, K), rw = resampleN(w, K);
      for (let k = 0; k < K; k++) { Qs.push(rs[k]); Ps.push(rw[k]); idx.push(i); }
    });
    if (Ps.length < K) return null;
    // 横、竖各自拟合一个缩放（不转、不错切）：两个缩放之比就是字的胖瘦；几何平均当这个字的大小
    const ax = fit1(Ps.map(p => p[0]), Qs.map(q => q[0])), ay = fit1(Ps.map(p => p[1]), Qs.map(q => q[1]));
    const si = Math.sqrt(Math.abs(ax.s * ay.s));
    const sim = { s: si, tx: ax.mq - si * ax.mp, ty: ay.mq - si * ay.mp };
    const toEm = p => [sim.s * p[0] + sim.tx, sim.s * p[1] + sim.ty];             // 保留胖瘦：画出来对照用
    const toU = p => [ax.s * (p[0] - ax.mp) + ax.mq, ay.s * (p[1] - ay.mp) + ay.mq];  // 胖瘦也去掉：量每一笔用
    const Wem = Wraw.map(pcs => pcs.map(pc => pc.map(toEm)));
    // 先去掉胖瘦，再拟合整字的竖向错切：u_y − s_y ≈ k·(s_x − c)（右边整体比左边高多少）
    let sxx = 0, sxy = 0, cxm = 0; for (let k2 = 0; k2 < Qs.length; k2++) cxm += Qs[k2][0]; cxm /= Qs.length;
    for (let k2 = 0; k2 < Qs.length; k2++) { const u = toU(Ps[k2]), dx = Qs[k2][0] - cxm; sxx += dx * dx; sxy += dx * (u[1] - Qs[k2][1]); }
    const shear = sxy / (sxx || 1);
    void shear;
    /* 第二版的整字对齐：只用「垂直方向的偏差」（点到线），一轮一轮地拟合一个整字仿射（ICP）。
     * 第一版用「横竖各自的标准差之比」定缩放，再拟合竖向错切：笔画两头一剪短、部件写法和楷体不一样（轻 的 车），
     * 胖瘦就能量出 0.6～1.7，后面的角度、部件全跟着歪。点到线的距离不管笔画顺着方向剪了多少，只看「这一笔在不在该在的线上」。
     * 起点：写的墨迹外框对到骨架外框（横竖各一个缩放）。 */
    const wAll = [].concat(...Wraw.map(pcs => [].concat(...pcs))), sUsed = S.filter((s, i) => Wraw[i] && Wraw[i].length);
    const bwI = bbox([wAll]), bsI = bbox(sUsed);
    let G = [[bsI.w / Math.max(1e-6, bwI.w), 0], [0, bsI.h / Math.max(1e-6, bwI.h)]];
    let tv = [bsI.cx - G[0][0] * bwI.cx, bsI.cy - G[1][1] * bwI.cy];
    const mapG = p => [G[0][0] * p[0] + G[0][1] * p[1] + tv[0], G[1][0] * p[0] + G[1][1] * p[1] + tv[1]];
    const wSamp = Wraw.map(pcs => { if (!pcs || !pcs.length) return null; const w = [].concat(...pcs); return w.length >= 2 ? resampleN(w, 12) : null; });
    for (let it = 0; it < 6; it++) {
      const pp = [];
      S.forEach((s, i) => { if (!wSamp[i] || s.length < 2) return; for (const p0 of wSamp[i]) { const r = proj(mapG(p0), s); pp.push({ n: r.n, o: r.o, x: (r.q[0] - 512) / 512, y: (r.q[1] - 512) / 512 }); } });
      if (pp.length < 24) break;
      const f = fitPerp(pp, (x, y) => [1, x, y], [0, 0.004, 0.004]);
      // 现在：写的（映射后）≈ c + (I + J)(骨架 − c) + a0 → 修正：左乘 (I + J)⁻¹
      const Jm = [[1 + f.a[1] / 512, f.a[2] / 512], [f.b[1] / 512, 1 + f.b[2] / 512]], Ki = inv2(Jm);
      const t0 = [tv[0] - 512 - f.a[0], tv[1] - 512 - f.b[0]];
      G = [[Ki[0][0] * G[0][0] + Ki[0][1] * G[1][0], Ki[0][0] * G[0][1] + Ki[0][1] * G[1][1]], [Ki[1][0] * G[0][0] + Ki[1][1] * G[1][0], Ki[1][0] * G[0][1] + Ki[1][1] * G[1][1]]];
      tv = [512 + Ki[0][0] * t0[0] + Ki[0][1] * t0[1], 512 + Ki[1][0] * t0[0] + Ki[1][1] * t0[1]];
      if (Math.abs(f.a[1]) + Math.abs(f.a[2]) + Math.abs(f.b[1]) + Math.abs(f.b[2]) < 0.5 && Math.abs(f.a[0]) + Math.abs(f.b[0]) < 0.5) break;
    }
    const U = Wraw.map(pcs => pcs.map(pc => pc.map(mapG)));
    let res = 0;
    for (let k2 = 0; k2 < Ps.length; k2++) { const u = mapG(Ps[k2]); res += Math.hypot(u[0] - Qs[k2][0], u[1] - Qs[k2][1]); } res /= Ps.length;
    // 写的 = F·骨架（F = G⁻¹，只看线性部分），拆成生成时的顺序：先倒（slant），再抬（shear），再横向缩放（aspect）、整体大小 s
    const F = inv2(G), slantV = F[0][1] / (F[0][0] || 1e-9), sF = F[1][1] - F[1][0] * slantV;
    // aspect：写的宽 / 高（相对骨架）；shear：右边比左边高多少（竖向错切，负 = 往右上）；slant：下面比上面往右多少（正 = 竖的下端往右）
    const glob = { aspect: F[0][0] / (sF || 1e-9), shear: F[1][0] / (sF || 1e-9), slant: slantV };
    const penEm = sample.pen * sim.s;

    // 每一笔
    const strokes = [];
    S.forEach((s, i) => {
      const pcs = U[i]; const t = types[i];
      const rec = { i, type: t.type, hook: t.hook, Ls: len(s), missing: !pcs || !pcs.length };
      if (rec.missing) { strokes.push(rec); return; }
      const u = [].concat(...pcs.map(pc => clean(pc, 3)));
      const inkL = pcs.reduce((a, pc) => a + len(pc), 0);
      rec.pieces = pcs.length;
      rec.Lw = inkL;
      rec.ratio = inkL / Math.max(1, rec.Ls);
      const as = ang(s[0], s[s.length - 1]), aw = ang(u[0], u[u.length - 1]);
      rec.dAng = dAxis(aw, as);
      rec.angS = as; rec.angW = aw;
      // 两头：沿骨架起笔/收笔方向，写的比骨架多伸出去多少（正 = 伸出去，负 = 缩回来）
      const d0 = endDir(s, 0, 60), d1 = endDir(s, 1, 60);
      rec.ext0 = (u[0][0] - s[0][0]) * d0[0] + (u[0][1] - s[0][1]) * d0[1];
      rec.ext1 = (u[u.length - 1][0] - s[s.length - 1][0]) * d1[0] + (u[u.length - 1][1] - s[s.length - 1][1]) * d1[1];
      // 垂直方向偏了多少（整笔挪动）
      const mS = resampleN(s, 5)[2], mW = resampleN(u, 5)[2];
      rec.dx = mW[0] - mS[0]; rec.dy = mW[1] - mS[1];
      rec.bendS = bend(rdp(s, 4)); rec.bendW = bend(u);
      rec.cornS = corners(s, 18); rec.cornW = corners(u, 18);
      if (t.hook) {
        const sS = rdp(s, 26), sW = rdp(u, Math.max(6, penEm * 0.6));
        const hs = sS.length >= 2 ? Math.hypot(sS[sS.length - 1][0] - sS[sS.length - 2][0], sS[sS.length - 1][1] - sS[sS.length - 2][1]) : 0;
        const hw = sW.length >= 3 ? Math.hypot(sW[sW.length - 1][0] - sW[sW.length - 2][0], sW[sW.length - 1][1] - sW[sW.length - 2][1]) : 0;
        const turnW = sW.length >= 3 ? Math.abs(normA(ang(sW[sW.length - 2], sW[sW.length - 1]) - ang(sW[sW.length - 3], sW[sW.length - 2]))) : 0;
        rec.hookS = hs; rec.hookW = turnW > 0.8 ? hw : 0; rec.hookTurn = turnW;
      }
      if (sample.widths && sample.widths[i] && sample.pen) {
        const ws = [].concat(...sample.widths[i]);
        const sorted = ws.slice().sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)] || sample.pen;
        const wsFirst = sample.widths[i][0], wsLast = sample.widths[i][sample.widths[i].length - 1];
        rec.blob0 = Math.max(wsFirst[0] || 0, wsFirst[1] || 0) / med;
        rec.blob1 = Math.max(wsLast[wsLast.length - 1] || 0, wsLast[wsLast.length - 2] || 0) / med;
      }
      strokes.push(rec);
    });
    // 接口（顺便标出每一笔哪一头是「自由端」：不顶着、不碰着别的笔画）
    const Sd = S.map((s, i) => A.deSerif(s, types[i].hook));
    const relS = A.relations(Sd, comps);
    strokes.forEach(rec => { rec.free0 = !relS.some(r => r.i === rec.i && r.e === 0); rec.free1 = !relS.some(r => r.i === rec.i && r.e === 1); });
    const rels = relS.map(r => {
      const si = U[r.i], sj = U[r.j];
      if (!si || !si.length || !sj || !sj.length) return null;
      const wi = r.e ? si[si.length - 1] : si[0];   // 这一端所在的那一段
      const wj = [].concat(...sj);
      const os = A.overshoot(Sd[r.i], r.e, Sd[r.j]), ow = A.overshoot(wi, r.e, wj);
      if (os == null || ow == null) return Object.assign({}, r, { miss: true });
      return Object.assign({}, r, { os, ow, d: ow - os, ti: types[r.i].type, tj: types[r.j].type });
    }).filter(Boolean);
    // 垂直方向的偏差：每一笔采 12 个点，量它们离骨架这一笔多远（顺着笔画方向的差别是两头剪得不一样多，交给「长短」）
    const perp = [];
    S.forEach((s, i) => {
      const pcs = U[i]; if (!pcs || !pcs.length || s.length < 2) return;
      const w = [].concat(...pcs.map(pc => clean(pc, 3)));
      if (w.length < 2) return;
      for (const p of resampleN(w, 12)) { const r = proj(p, s); perp.push({ i, comp: comps[i], q: r.q, n: r.n, o: r.o, x: (r.q[0] - 512) / 512, y: (r.q[1] - 512) / 512 }); }
    });
    // 整个字的平滑变形（间架的整体变化：上紧下松、中间鼓一点……）：二次位移场；剩下的才是每一笔自己的偏差
    const warp = perp.length >= 24 ? fitPerp(perp, QB, WARP_RIDGE) : { a: [0, 0, 0, 0, 0, 0], b: [0, 0, 0, 0, 0, 0] };
    const clr = A.clearance(S, null, comps);
    strokes.forEach(rec => {
      if (rec.missing) return;
      const pp = perp.filter(t => t.i === rec.i); if (!pp.length) return;
      rec.off = mean(pp.map(t => t.o));
      rec.offRes = mean(pp.map(t => { const d = A.warpAt(warp, t.q[0], t.q[1]); return t.o - (t.n[0] * d[0] + t.n[1] * d[1]); }));
      rec.clear = clr[rec.i];
      rec.cid = sample.id || sample.ch;
    });
    // 部件：每个部件自己拟合一个「平移 + 横竖缩放 + 两个错切」（同样只用垂直方向的偏差）。
    // 原来用外框量，一笔伸长（茉 的捺）就会被当成整个部件挪了位置
    const compRec = [];
    if (gl.dec >= 1 && gl.dec <= 4) {
      const ks = [...new Set(comps)].filter(k => k !== 3).sort();
      for (const k of ks) {
        const ss = S.filter((s, i) => comps[i] === k);
        const pk = perp.filter(t => t.comp === k);
        if (!ss.length || pk.length < 12) continue;
        const bs = bbox(ss), sx = Math.max(120, bs.w / 2), sy = Math.max(120, bs.h / 2);
        const loc = pk.map(t => Object.assign({}, t, { x: (t.q[0] - bs.cx) / sx, y: (t.q[1] - bs.cy) / sy }));
        const f = fitPerp(loc, (x, y) => [1, x, y], [0.002, 0.08, 0.08]);
        compRec.push({ k, n: ss.length, sw: 1 + f.a[1] / sx, sh: 1 + f.b[2] / sy, dcx: f.a[0], dcy: f.b[0], bs });
      }
    }
    // 外框：骨架的 em 格子在原坐标里的位置（排版分析用）
    const em = { x: (0 - sim.tx) / sim.s, y: (0 - sim.ty) / sim.s, size: EM / sim.s };
    const inkW = bbox([].concat(...Wem)), inkS = bbox(S), inkImg = bbox([].concat(...Wraw));
    strokes.forEach(rec => { rec.pxEm = sim.s; });
    rels.forEach(r => { r.pxEm = sim.s; r.penEm = penEm; });
    return { ch: sample.ch, id: sample.id, dec: gl.dec, n: S.length, pxEm: sim.s, glob, penEm, res, strokes, rels, comps: compRec, warp, em, inkW, inkS, inkImg, Wem, U, S, types: types.map(t => t.type) };
  };

  /* ---------- 汇总：一组字 → 统计 ---------- */
  const mean = a => a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0;
  const sd = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((p, q) => p + (q - m) * (q - m), 0) / (a.length - 1)); };
  const med = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  A.mean = mean; A.sd = sd; A.med = med;
  function ols(xs, ys) {      // y = a + b x
    const n = xs.length; if (n < 3) return { a: mean(ys), b: 0 };
    const mx = mean(xs), my = mean(ys); let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) * (xs[i] - mx); sxy += (xs[i] - mx) * (ys[i] - my); }
    const b = sxx > 1e-9 ? sxy / sxx : 0;
    return { a: my - b * mx, b };
  }
  A.ols = ols;
  const GROUP = { h: 'h', ti: 'h', v: 'v', pie: 'pie', na: 'na', dot: 'dot', hz: 'fold', vz: 'fold', pz: 'fold', other: 'fold' };
  A.GROUP = GROUP;

  const PX_ERR = 0.8;
  const sdTrue = (vals, noiseVar) => { const o = sd(vals); return Math.sqrt(Math.max(0, o * o - noiseVar)); };
  A.PX_ERR = PX_ERR;
  A.aggregate = function (ms) {
    ms = ms.filter(Boolean);
    const msAll = ms;   // 字框、笔宽只看外框和墨迹，和对齐无关：所有字都算
    // 对不齐的字（剩下的平均偏差是别的字的 1.8 倍以上：描图出了问题，或者这个人这个字的写法和楷体差得太远）不拿来量细节
    if (ms.length >= 5) { const mr = med(ms.map(m => m.res)); const ok = ms.filter(m => m.res <= 1.8 * mr); if (ok.length >= Math.ceil(ms.length * 0.6)) ms = ok; }
    const all = [].concat(...ms.map(m => m.strokes.filter(s => !s.missing)));
    const out = { n: ms.length, strokes: all.length };
    const G = k => ms.map(m => m.glob[k]);
    out.glob = { aspect: [mean(G('aspect')), sd(G('aspect'))], shear: [mean(G('shear')), sd(G('shear'))], slant: [mean(G('slant')), sd(G('slant'))], res: mean(ms.map(m => m.res)) };
    out.pen = { w: med(msAll.map(m => m.penEm)) / EM, rel: med(msAll.map(m => m.penEm / Math.max(1, m.inkW.h))) };
    out.inkH = med(msAll.map(m => m.inkW.h)) / EM;
    // 字框：每个字的宽高比往一个固定的框靠多少（b=1 照骨架，b=0 全都写成一样的框）
    const FL = EM * 0.35, rr = b => Math.max(b.w, FL) / Math.max(b.h, FL);
    const lrs = msAll.map(m => Math.log(rr(m.inkS))), lrw = msAll.map(m => Math.log(rr(m.inkW)));
    const bf = ols(lrs, lrw), resid = lrw.map((v, i) => v - (bf.a + bf.b * lrs[i]));
    out.box = { a: bf.a, b: bf.b, sd: sd(resid), n: msAll.length };
    const b0 = all.filter(s => s.blob0 != null && s.Lw > 60).map(s => s.blob0), b1 = all.filter(s => s.blob1 != null && s.Lw > 60).map(s => s.blob1);
    out.pen.blob0 = med(b0); out.pen.blob1 = med(b1);
    // 按笔画类型
    out.type = {};
    for (const g of ['h', 'v', 'pie', 'na', 'dot', 'fold']) {
      const ss = all.filter(s => GROUP[s.type] === g);
      if (!ss.length) continue;
      const big = ss.filter(s => s.Ls > 90);
      const f0 = ss.filter(s => s.free0), f1 = ss.filter(s => s.free1);
      // 绝对角度：横 = 和水平线的夹角，竖 = 和竖直线的夹角（折到 ±90°）
      const fold90 = v => { let d = v; while (d > Math.PI / 2) d -= Math.PI; while (d <= -Math.PI / 2) d += Math.PI; return d; };
      const absW = big.map(s => g === 'v' ? fold90(s.angW - Math.PI / 2) : fold90(s.angW)), absS = big.map(s => g === 'v' ? fold90(s.angS - Math.PI / 2) : fold90(s.angS));
      const snapFit = ols(absS, absW);
      // 角度的随机部分拆成两份：整个字一起偏（= 整字的错切在变，不伤字形）和这一笔自己偏（同一个字里横和横不平行，会把字写乱）
      const angNoise = mean(big.map(s => 2 * Math.pow(PX_ERR * (s.pxEm || 0) / Math.max(30, s.Lw || s.Ls), 2)));
      const within = (() => {
        const res = big.map((s, k) => absW[k] - (snapFit.a + snapFit.b * absS[k]));
        const by = new Map(); big.forEach((s, k) => { const a = by.get(s.cid) || []; a.push(res[k]); by.set(s.cid, a); });
        let ss2 = 0, dof = 0; for (const a of by.values()) { if (a.length < 2) continue; const m = mean(a); for (const v of a) ss2 += (v - m) * (v - m); dof += a.length - 1; }
        return dof >= 2 ? Math.sqrt(Math.max(0, ss2 / dof - angNoise)) : null;
      })();
      // 弯的、折的笔画整笔转一个角度没有意义（曲 的横折会被认成捺）：转角只量「直的」那些
      const straight = big.filter(s => !s.cornS);
      // 垂直方向的偏差：这一笔自己的（去掉整字的平滑变形以后），和旁边的空间比
      const offs = ss.filter(s => s.offRes != null && s.clear != null);
      const offNoise = mean(offs.map(s => Math.pow(PX_ERR * (s.pxEm || 0), 2) / 6));
      const fitE0 = ols(ss.map(s => s.Ls), ss.map(s => s.ext0)), fitE1 = ols(ss.map(s => s.Ls), ss.map(s => s.ext1));
      out.type[g] = {
        n: ss.length,
        dAng: [mean(big.map(s => s.dAng)), sdTrue(big.map(s => s.dAng), mean(big.map(s => 2 * Math.pow(PX_ERR * (s.pxEm || 0) / Math.max(30, s.Lw || s.Ls), 2))))],
        Ls: mean(ss.map(s => s.Ls)),
        ratio: [mean(ss.map(s => s.ratio)), sd(ss.map(s => s.ratio))],
        ext0: [mean(ss.map(s => s.ext0)), sd(ss.map(s => s.ext0))],
        ext1: [mean(ss.map(s => s.ext1)), sd(ss.map(s => s.ext1))],
        e0L: fitE0, e1L: fitE1,                   // 两头伸出去的长度和这一笔本来多长的关系
        free0: [mean(f0.map(s => s.ext0)), sdTrue(f0.map(s => s.ext0), mean(f0.map(s => Math.pow(PX_ERR * (s.pxEm || 0), 2)))), f0.length], free1: [mean(f1.map(s => s.ext1)), sdTrue(f1.map(s => s.ext1), mean(f1.map(s => Math.pow(PX_ERR * (s.pxEm || 0), 2)))), f1.length],
        // 按这一笔自己的长度算的比例（写字的人是「把这一笔写短两成」，不是「少写 60 个单位」）
        fr0: [mean(f0.map(s => s.ext0 / s.Ls)), sdTrue(f0.map(s => s.ext0 / s.Ls), mean(f0.map(s => Math.pow(PX_ERR * (s.pxEm || 0) / s.Ls, 2)))), f0.length], fr1: [mean(f1.map(s => s.ext1 / s.Ls)), sdTrue(f1.map(s => s.ext1 / s.Ls), mean(f1.map(s => Math.pow(PX_ERR * (s.pxEm || 0) / s.Ls, 2)))), f1.length],
        abs: [mean(absW), sdTrue(absW, angNoise)], absS: mean(absS), snap: Math.max(0, Math.min(1, 1 - snapFit.b)), within,
        dStraight: [med(straight.map(s => s.dAng)), sdTrue(straight.map(s => s.dAng), angNoise), straight.length],
        off: [Math.sqrt(Math.max(0, mean(offs.map(s => s.offRes * s.offRes)) - offNoise)), med(offs.map(s => Math.abs(s.offRes) / s.clear)), offs.length, Math.sqrt(mean(offs.map(s => s.off * s.off)))],
        move: [sdTrue(ss.map(s => s.dx), mean(ss.map(s => Math.pow(PX_ERR * (s.pxEm || 0), 2)))), sdTrue(ss.map(s => s.dy), mean(ss.map(s => Math.pow(PX_ERR * (s.pxEm || 0), 2))))],
        bend: [mean(ss.filter(s => s.bendS > 0.04).map(s => s.bendW / s.bendS)), ss.filter(s => s.bendS > 0.04).length],
        lift: mean(ss.map(s => s.pieces > 1 ? 1 : 0))
      };
    }
    // 长短对比：log(写的长 / 骨架长) ~ log(骨架长 / 中位数)
    const Lm = med(all.map(s => s.Ls));
    const keep = all.filter(s => s.Ls > 30 && s.ratio > 0.05);
    out.contrast = ols(keep.map(s => Math.log(s.Ls / Lm)), keep.map(s => Math.log(s.ratio)));
    out.contrast.Lm = Lm;
    // 折笔：拐角处提笔的比例；弯笔被拉直了多少
    const folds = all.filter(s => s.cornS >= 1);
    out.fold = { n: folds.length, lift: mean(folds.map(s => s.pieces > 1 ? 1 : 0)), keepCorner: mean(folds.map(s => Math.min(1, s.cornW / s.cornS))) };
    const curved = all.filter(s => s.bendS > 0.05 && s.cornS === 0);
    out.curve = { n: curved.length, keep: mean(curved.map(s => s.bendW / s.bendS)) };
    const hooks = all.filter(s => s.hook);
    out.hook = { n: hooks.length, keep: mean(hooks.map(s => s.hookW > 0 ? 1 : 0)), len: mean(hooks.filter(s => s.hookW > 0).map(s => s.hookW / Math.max(1, s.hookS))) };
    // 接口
    const rels = [].concat(...ms.map(m => m.rels.filter(r => !r.miss)));
    const T = rels.filter(r => r.kind === 'T'), L = rels.filter(r => r.kind === 'L');
    // 留缝/出头的大小用中位数、截到 ±160（一两个特别远的「接口」多半是部件本来就分开，别让它带偏）
    const clip = v => Math.max(-160, Math.min(160, v));
    // 「看得见的缝」：端点离另一笔的中线，比半个笔宽还远 12 个单位以上（粗笔盖住的不算缝）
    const thr = r => 12 + (r.penEm || 0) / 2;
    const jstat = rs => { const gp = rs.filter(r => r.ow < -thr(r)), pk = rs.filter(r => r.ow > thr(r)), tc = rs.filter(r => r.ow >= -thr(r) && r.ow <= thr(r));
      return { n: rs.length, gap: rs.length ? gp.length / rs.length : 0, poke: rs.length ? pk.length / rs.length : 0, gapMu: med(gp.map(r => clip(r.ow))), gapSd: Math.min(60, sd(gp.map(r => clip(r.ow)))), pokeMu: med(pk.map(r => clip(r.ow))), pokeSd: Math.min(40, sd(pk.map(r => clip(r.ow)))), touchSd: sd(tc.map(r => r.ow)) }; };
    out.junction = { T: jstat(T), L: jstat(L), by: {} };
    const JG = { h: 'h', v: 'v', pie: 'x', na: 'x', dot: 'x', fold: 'f' };
    for (const k of ['h', 'v', 'x', 'f']) {
      out.junction.by[k] = jstat(rels.filter(r => JG[GROUP[r.ti]] === k));
      // 起笔（落笔挨着别的笔画）和收笔（停在别的笔画上）是两件事，分开统计
      out.junction.by[k + '0'] = jstat(rels.filter(r => JG[GROUP[r.ti]] === k && r.e === 0));
      out.junction.by[k + '1'] = jstat(rels.filter(r => JG[GROUP[r.ti]] === k && r.e === 1));
    }
    // 整个字的平滑变形：每一项系数在各个字之间的平均（习惯）和散开的程度（随机）
    const ws = ms.filter(m => m.warp);
    out.warp = { n: ws.length, mu: { a: [0, 1, 2, 3, 4, 5].map(k => mean(ws.map(m => m.warp.a[k]))), b: [0, 1, 2, 3, 4, 5].map(k => mean(ws.map(m => m.warp.b[k]))) }, sd: { a: [0, 1, 2, 3, 4, 5].map(k => sd(ws.map(m => m.warp.a[k]))), b: [0, 1, 2, 3, 4, 5].map(k => sd(ws.map(m => m.warp.b[k]))) } };
    // 每一笔自己的偏差 / 旁边的空间（所有笔画放在一起）
    const offAll = all.filter(s => s.offRes != null && s.clear != null);
    out.space = { n: offAll.length, rel: med(offAll.map(s => Math.abs(s.offRes) / s.clear)), abs: Math.sqrt(mean(offAll.map(s => s.offRes * s.offRes))), raw: Math.sqrt(mean(offAll.map(s => s.off * s.off))) };
    // 部件
    const cs = [].concat(...ms.map(m => m.comps.map(c => Object.assign({ dec: m.dec, nAll: m.n }, c))));
    const side = cs.filter(c => c.dec === 1), stack = cs.filter(c => c.dec === 2);
    out.comp = {
      lr: { n: side.length, left: compStat(side.filter(c => c.k === 0)), right: compStat(side.filter(c => c.k === 1)) },
      tb: { n: stack.length, top: compStat(stack.filter(c => c.k === 0)), bottom: compStat(stack.filter(c => c.k === 1)) },
      // 部件笔画多，就写小一点？ log(缩放) ~ log(这个部件的笔画数 / 整字笔画数)
      dense: ols(cs.map(c => Math.log(c.n / c.nAll)), cs.map(c => Math.log((c.sw + c.sh) / 2)))
    };
    return out;
  };
  function compStat(cs) {
    if (!cs.length) return null;
    return { n: cs.length, sw: mean(cs.map(c => c.sw)), sh: mean(cs.map(c => c.sh)), dcx: mean(cs.map(c => c.dcx)), dcy: mean(cs.map(c => c.dcy)) };
  }

  /* ---------- 一行字：字号、基线、字距、行往上走 ----------
   * ms：同一行的字（从左到右），用 em 格子在原图里的位置 */
  A.line = function (ms) {
    ms = ms.filter(Boolean).slice().sort((a, b) => a.em.x - b.em.x);
    if (ms.length < 2) return null;
    const sizes = ms.map(m => m.em.size), S0 = med(sizes);
    const cx = ms.map(m => (m.inkImg.x0 + m.inkImg.x1) / 2), cy = ms.map(m => (m.inkImg.y0 + m.inkImg.y1) / 2);
    const f = ols(cx, cy);
    const resid = cy.map((y, i) => (y - (f.a + f.b * cx[i])) / S0);
    const gaps = []; for (let i = 1; i < ms.length; i++) gaps.push((ms[i].inkImg.x0 - ms[i - 1].inkImg.x1) / S0);
    const adv = []; for (let i = 1; i < ms.length; i++) adv.push((cx[i] - cx[i - 1]) / S0);
    // 字间空白再按「字高」算一遍（字高是直接量的，不依赖 em 的估计）
    const Hm = med(ms.map(m => m.inkImg.h)), gapsH = []; for (let i = 1; i < ms.length; i++) gapsH.push((ms[i].inkImg.x0 - ms[i - 1].inkImg.x1) / Hm);
    return { n: ms.length, rise: f.b, base: sd(resid), size: sd(sizes.map(s => Math.log(s / S0))), gap: [mean(gaps), sd(gaps)], gapH: [mean(gapsH), sd(gapsH)], adv: [mean(adv), sd(adv)], emPx: S0, inkHpx: Hm };
  };

  window.Analysis = A;
})();

/* ---- model.js ---- */
/* model.js — 笔迹模型：从骨架写出一个人的字，人的习惯全在一份「风格」(style) 里，风格可以从几个样本里学出来。
 *
 * 第一性原理：手写 = 笔尖在纸上留下的轨迹。轨迹由四件事决定，模型就分四层，每层的参数都能从样本里量出来：
 *   一、间架（脑子里这个字长什么样）：字的胖瘦、偏旁放大缩小挪到哪、横往哪个角度写、竖往哪边倒、笔画写长写短；
 *   二、运笔（手怎么动）：弯笔拉直还是保留、折笔的拐角、钩怎么出、笔画接上还是留缝还是出头；
 *   三、笔（工具）：多粗、两头有没有墨团、手抖不抖；
 *   四、行气（字和字）：一行往上走还是平、字号和基线跳不跳、字距、同一个字每次都一样（字体）还是每次都不同（手写）。
 * 同一套骨架（Make Me a Hanzi，标准笔顺），换一份风格就是换一个人。
 *
 * 依赖：pen.js、hand.js（骨架数据、笔画分类、结构守护、排版）、analysis.js（几何工具 + 从样本学风格）。 */
(function () {
  'use strict';
  const P = window.Pen, H = window.Hand, A = window.Analysis, I = H._int;
  const M = {};
  const EM = 1024;
  const g = P.gauss;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const len = A.len;
  const GROUP = A.GROUP;

  /* ---------- 几何 ---------- */
  function rot(pts, cx, cy, a) { const c = Math.cos(a), s = Math.sin(a); for (const p of pts) { const x = p[0] - cx, y = p[1] - cy; p[0] = cx + x * c - y * s; p[1] = cy + x * s + y * c; } }
  function chordAng(s) { return Math.atan2(s[s.length - 1][1] - s[0][1], s[s.length - 1][0] - s[0][0]); }
  const fold90 = v => { while (v > Math.PI / 2) v -= Math.PI; while (v <= -Math.PI / 2) v += Math.PI; return v; };
  // 一头伸长（d>0，顺着这一头的方向）或剪短（d<0，沿着笔画往回剪；至少留 minKeep）
  function extendEnd(s, e, d, minKeep) {
    if (s.length < 2 || !isFinite(d) || Math.abs(d) < 0.5) return;
    if (d > 0) {                         // 顺着最后一段（或第一段）的方向把端点推出去，不改拐角
      const n = s.length, p = e ? s[n - 1] : s[0], q = e ? s[n - 2] : s[1];
      const dx = p[0] - q[0], dy = p[1] - q[1], l = Math.hypot(dx, dy) || 1;
      p[0] += dx / l * d; p[1] += dy / l * d;
      return;
    }
    const L = len(s), cut = Math.min(-d, Math.max(0, L - (minKeep || L * 0.3)));
    if (cut <= 0) return;
    if (e) I.trimEnd(s, cut); else I.trimStart(s, cut);
  }
  // 把这一头相对另一笔的「出头量」设成 target（正 = 穿过去，负 = 留缝）
  function setOvershoot(si, e, sj, target, minKeep, maxCut) {
    const o = A.overshoot(si, e, sj);
    if (o == null) return false;
    // maxCut：这一头最多能剪多少——剪过了和别的笔画的交叉点，十 就散了（麻 里 木 的横被右边 木 的竖「接住」，一剪就把自己的十字剪没了）
    const d = Math.max(target - o, -len(si) * 0.3, maxCut == null || !isFinite(maxCut) ? -Infinity : -Math.max(0, maxCut));
    extendEnd(si, e, d, minKeep);
    return true;
  }
  // 两条折线按弧长对齐以后混合：a + k·(b − a)
  function blend(a, b, k) {
    const n = Math.max(8, Math.min(40, Math.round(len(b) / 18)));
    const ra = A.resampleN(a, n), rb = A.resampleN(b, n);
    return ra.map((p, i) => [p[0] + (rb[i][0] - p[0]) * k, p[1] + (rb[i][1] - p[1]) * k]);
  }

  /* ---------- 一、运笔的计划：弯笔拉直到什么程度 ----------
   * eps：拉直的强度（占笔长的比例，越大越直，折笔的拐角会留下）；curve：弯的地方保留几成。
   * 钩单独处理：先把钩那一小段拿下来，主体拉直，再接回去。 */
  const deSerif = A.deSerif;
  function planStroke(s, cls, st) {
    s = deSerif(s, cls.hook);
    const L = len(s);
    let hook = null, body = s;
    if (cls.hook && s.length >= 3) {
      const r = P.rdp(s, 26), k = r.length - 2, corner = r[k];
      let best = 0, bd = 1e9; s.forEach((p, i) => { const d = Math.hypot(p[0] - corner[0], p[1] - corner[1]); if (d < bd) { bd = d; best = i; } });
      if (best > 0 && best < s.length - 1) { body = s.slice(0, best + 1); hook = [corner.slice(), s[s.length - 1].slice()]; }
    }
    const Lb = len(body);
    const eps = clamp(st.plan.eps * Lb, 10, 90);
    let straight = P.rdp(body, eps), chord = false;
    // 捺：楷体的捺是「斜着下来 + 一段很平的捺脚」。写直线的人一笔拉到底（茉、轻 的捺都是一根直线）；
    // 留着那段捺脚，整字一抬，脚就平了甚至往上翘，捺看起来像一横（人 → 𠆢、大 → 𠂇一）。
    // 只管「软拐弯」的捺（拐角 < 55°）；竖弯钩那种硬拐角的不动
    // 撇也一样（柠、茉 的撇是一根直线）：留着楷体的弧，剪掉尾巴以后剩下的头几乎是竖的（昨 的「乍」就成了「丨」）
    if ((cls.type === 'na' || cls.type === 'pie') && !hook && st.plan.curve < 0.5 && straight.length === 3) {
      const a = straight[0], m = straight[1], b = straight[2];
      const turn = Math.abs(A.normA(Math.atan2(b[1] - m[1], b[0] - m[0]) - Math.atan2(m[1] - a[1], m[0] - a[0])));
      if (turn < 0.96) { straight = [a, b]; chord = true; }
    }
    let out = straight;
    if (st.plan.curve > 0.02 && body.length > 2 && !chord) {
      const soft = P.smooth(P.rdp(body, Math.max(8, Lb * 0.03)), false, 6);
      out = P.rdp(blend(straight, soft, st.plan.curve), 2.5);
    }
    out = out.map(p => p.slice());
    if (hook) out.push(hook[1]);
    return { pts: out, hook: !!hook };
  }

  /* ---------- 二、间架：每一笔的角度、长短、挪动 ----------
   * 第二版（棒棒体认不出来以后重新学的）：随机的那部分按「这一笔旁边有多少空」收——
   * 写字的人在笔画挤的地方会写得仔细（王 的三横可以随便歪，量 的五横就得平行），这在参考图里量得出来：
   * 每一笔自己的偏差大约是它和最近的、不相连的笔画之间距离的两成（啃 里的横几乎平行，王 里的横差了 20°）。 */
  const CAT_NA = 0.33;   // 捺至少比横往下 19°：再平就成了一横（人 → 𠆢、个 → 丁）
  function habit(s, cls, st, r, Lm, room) {
    const grp = GROUP[cls.type] || 'fold';
    const T = st.stroke[grp]; if (!T || s.length < 2) return;
    const L = len(s), b = I.bboxOf([s]);
    const kk = st.k == null ? 1 : st.k;
    // 随机偏差的上限：转角让两头偏出去的距离、整笔挪动的距离，都不超过旁边空间的 space 倍
    const SK = st.space && st.space.k, rm = room == null ? A.CLEAR_MAX : room;
    const capA = SK ? Math.atan(SK * rm / Math.max(60, L / 2)) : Infinity;
    const a00 = chordAng(s);
    // 角度：横、竖有「习惯的角度」（snap 多大程度上不管骨架原来的角度），其他笔画是相对骨架转一点
    if ((grp === 'h' || grp === 'v') && T.abs) {
      const a0 = grp === 'v' ? fold90(a00 - Math.PI / 2) : fold90(a00);
      const sdA = Math.min(T.within != null ? T.within : T.abs[1], capA);
      // 「往习惯的角度靠」最多靠 10°（竖 7°）：楷体里有点歪的横竖拉正，本来就斜的（短撇被认成竖、提被认成横）不能拉成横竖——
      // 昨 的「乍」那一撇又短又陡，被认成竖，一拉就成了「丨」，整个字读成「非」
      // 本来就离竖直 10° 以上的「竖」（陡撇、竖撇）不往竖直拉：它的斜就是它和竖的区别
      const far = grp === 'v' && Math.abs(a0) > 0.17;
      const toward = far ? 0 : clamp(kk * T.snap * (T.abs[0] - a0), -(grp === 'v' ? 0.12 : 0.18), grp === 'v' ? 0.12 : 0.18);
      const want = a0 + toward + g(r) * sdA * st.vary;
      const piv = grp === 'v' ? s[0] : [b.cx, b.cy];
      rot(s, piv[0], piv[1], want - a0);
    } else if (T.d) {
      // 只有「直的」笔画整笔转；带拐弯的（竖弯钩被认成捺、各种折）整笔转会把交叉点甩掉，只转一点点
      const simple = P.rdp(s, Math.max(12, L * 0.12)).length <= 2;
      const piv = grp === 'dot' ? [b.cx, b.cy] : s[0];
      let da = (T.d[0] * kk + g(r) * Math.min(T.d[1], capA) * st.vary) * (simple && grp !== 'fold' ? 1 : 0.3);
      // 笔画的「类」不能变：捺不能平成横，撇不能躺平、也不能立成竖
      if (simple && grp === 'na') { const a1 = A.normA(a00 + da); if (a1 < CAT_NA && a1 > -Math.PI / 2) da += CAT_NA - a1; }
      if (simple && grp === 'pie') { const a1 = a00 + da; if (a1 > Math.PI - 0.16) da -= a1 - (Math.PI - 0.16); if (a1 < Math.PI / 2 + 0.06 && a00 >= Math.PI / 2 + 0.06) da += Math.PI / 2 + 0.06 - a1; }
      rot(s, piv[0], piv[1], da);
    }
    // 网站上调出来的「点怎么写」：小圆点（缩成一小团）/ 一小横（放平、拉长一点）
    const md = st.mod && st.mod.dot;
    if (grp === 'dot' && md && md !== 'tick') {
      const c0 = I.bboxOf([s]), cx = (c0.x0 + c0.x1) / 2, cy = (c0.y0 + c0.y1) / 2;
      if (md === 'dot') for (const p of s) { p[0] = cx + (p[0] - cx) * 0.4; p[1] = cy + (p[1] - cy) * 0.4; }
      else { const a0 = chordAng(s), dir = Math.cos(a0) >= 0 ? 1 : -1, want = dir > 0 ? -0.12 : Math.PI + 0.12; rot(s, cx, cy, A.normA(want - a0)); for (const p of s) { p[0] = cx + (p[0] - cx) * 1.3; p[1] = cy + (p[1] - cy) * 1.3; } }
    }
    // 长短：两头分别伸缩（只管「自由端」，接口那一头后面单独设）；长笔画更长/更短由 contrast 决定
    const k = Math.pow(L / Lm, st.contrast) - 1;
    const cap = EM * 0.14;
    // kk：上面已经取过（calm）
    s._ext = [clamp(((T.e0 ? T.e0[0] * kk + g(r) * T.e0[1] * st.vary : 0) + k * 0.5 * kk) * L, -cap, cap), clamp(((T.e1 ? T.e1[0] * kk + g(r) * T.e1[1] * st.vary : 0) + k * 0.5 * kk) * L, -cap, cap)];
    // 整笔挪一点（松）：只往垂直于笔画的方向（顺着笔画的差别是两头剪得不一样多，前面已经管了）；挪多少受旁边空间限制
    if (T.off) {
      const sdM = Math.min(T.off[0], SK ? SK * rm : Infinity) * st.vary * st.loose;
      let dx, dy;
      if (grp === 'dot') { dx = g(r) * sdM; dy = g(r) * sdM; }
      else { const m = g(r) * sdM; dx = -Math.sin(a00) * m; dy = Math.cos(a00) * m; }
      for (const p of s) { p[0] += dx; p[1] += dy; }
    } else if (T.move) { const dx = g(r) * T.move[0] * st.vary * st.loose, dy = g(r) * T.move[1] * st.vary * st.loose; for (const p of s) { p[0] += dx; p[1] += dy; } }
  }
  /* 整个字的平滑变形：一个二次的位移场（上紧下松、中间鼓一点、左边低一点……），所有笔画一起动。
   * 参考图里，笔画的「挪动」有四分之三是这种一片一起动的：一起动就不会撞在一起，字形不乱 */
  function warpGlyph(strokes, st, r, vary, kk) {
    const W = st.warp; if (!W || !W.sd) return;
    const c = (mu, sd, k) => (mu ? mu[k] * kk : 0) + g(r) * (sd[k] || 0) * vary;
    // 常数项（平移）、横竖缩放交给排版和字框；倾斜、错切的平均值交给整字的 slant / shear，这里只要它们的随机部分
    const ca = [0, 0, c(null, W.sd.a, 2), c(W.mu.a, W.sd.a, 3), c(W.mu.a, W.sd.a, 4), c(W.mu.a, W.sd.a, 5)];
    const cb = [0, c(null, W.sd.b, 1), 0, c(W.mu.b, W.sd.b, 3), c(W.mu.b, W.sd.b, 4), c(W.mu.b, W.sd.b, 5)];
    for (const s of strokes) for (const p of s) {
      const f = A.QB((p[0] - 512) / 512, (p[1] - 512) / 512);
      let dx = 0, dy = 0; for (let k = 0; k < 6; k++) { dx += ca[k] * f[k]; dy += cb[k] * f[k]; }
      p[0] += dx; p[1] += dy;
    }
  }
  // 每一笔旁边的空间（骨架拉直以后量，一个字只算一次）
  const ROOM = new Map();
  function roomOf(key, src, comps) { let R = ROOM.get(key); if (!R) { R = A.clearance(typeof src === "function" ? src() : src, null, comps); ROOM.set(key, R); } return R; }
  // 钩：留着、缩短/放大、或者不写；turn = 钩和主体的夹角往 90° 靠（棒棒体的钩是一个硬拐的小短横）
  function hookHabit(s, st, r) {
    const hk = st.hook; if (!hk || s.length < 3) return;
    if (r() > hk.keep) { s.pop(); return; }
    const p1 = s[s.length - 1], p0 = s[s.length - 2], pm = s[s.length - 3];
    let a = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const ab = Math.atan2(p0[1] - pm[1], p0[0] - pm[0]);
    if (hk.square) { const turn = A.normA(a - ab); a = ab + Math.sign(turn || 1) * (Math.PI / 2 + (Math.abs(turn) - Math.PI / 2) * (1 - hk.square)); }
    const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * hk.len * (1 + g(r) * 0.15 * st.vary);
    p1[0] = p0[0] + Math.cos(a) * l; p1[1] = p0[1] + Math.sin(a) * l;
  }
  // 部件：左右/上下两部分各自缩放、挪动
  const NEUTRAL = { sw: 1, sh: 1, dcx: 0, dcy: 0 };
  function compHabit(strokes, comps, dec, st, r) {
    let rule = null;
    const mod = st.mod || {};
    if (dec === 1) rule = st.comp.lr ? [st.comp.lr.left, st.comp.lr.right] : (mod.comp || mod.radical) ? [NEUTRAL, NEUTRAL] : null;
    else if (dec === 2) rule = st.comp.tb ? [st.comp.tb.top, st.comp.tb.bottom] : mod.comp ? [NEUTRAL, NEUTRAL] : null;
    if (!rule) return;
    for (const k of [0, 1]) {
      const c0 = rule[k]; if (!c0) continue;
      // 网站上调的：两半分家（往两边推）、偏旁写大写小（只管左右结构的左边）
      const e = (mod.comp || 0) * 48 * (k === 0 ? -1 : 1), rs = dec === 1 && k === 0 ? 1 + 0.18 * (mod.radical || 0) : 1;
      const c = { sw: c0.sw * rs, sh: c0.sh * rs, dcx: c0.dcx + (dec === 1 ? e : 0), dcy: c0.dcy + (dec === 2 ? e : 0) };
      const gs = strokes.filter((s, i) => comps[i] === k); if (!gs.length) continue;
      const b = I.bboxOf(gs), j = st.vary * st.loose;
      const ck = st.compK * (st.k == null ? 1 : st.k);
      const sw = 1 + (c.sw - 1) * ck + g(r) * 0.05 * j, sh = 1 + (c.sh - 1) * ck + g(r) * 0.05 * j;
      const dx = c.dcx * ck + g(r) * 12 * j, dy = c.dcy * ck + g(r) * 12 * j;
      for (const s of gs) for (const p of s) { p[0] = b.cx + (p[0] - b.cx) * sw + dx; p[1] = b.cy + (p[1] - b.cy) * sh + dy; }
    }
  }
  // 接口：碰上 / 留缝 / 出头，按这个人的比例抽
  function junctionTarget(J, r, jm) {
    if (!J) return 0;
    if (jm) {   // jm < 0：更多留缝；jm > 0：更多出头（样本学到的细节按比例保留）
      J = Object.assign({}, J);
      if (jm < 0) { J.gap = J.gap + (0.85 - J.gap) * -jm; J.poke = J.poke * (1 + jm); J.gapMu = Math.min(J.gapMu || -40, -40); }
      else { J.gap = J.gap * (1 - jm); J.poke = J.poke + (0.6 - J.poke) * jm; J.pokeMu = Math.max(J.pokeMu || 25, 25); }
    }
    const u = r();
    if (u < J.gap) return Math.min(-8, J.gapMu + g(r) * J.gapSd * 0.7);
    if (u < J.gap + J.poke) return Math.max(8, J.pokeMu + g(r) * J.pokeSd * 0.7);
    return g(r) * (J.touchSd || 4);
  }

  // 己（开口）/ 已（半口）/ 巳（闭口）：竖弯钩的起笔高度卡在锚点范围里，右下角保持开口（和 hand.js 同一条规则）
  function anchorFix(gl, strokes) {
    if (!gl.anchor || gl.anchor.length < 5) return;
    const [ci, bi, ai, lo, hi] = gl.anchor, v = strokes[ci], hb = strokes[bi], ha = strokes[ai];
    if (!(v && hb && ha && v.length > 1 && hb.length > 1 && ha.length > 1)) return;
    const ya = ha[0][1], yb = Math.min(hb[0][1], hb[hb.length - 1][1]), gap = Math.max(40, yb - ya);
    const ylo = ya + lo * gap, yhi = ya + hi * gap;
    if (v[0][1] < ylo) I.cutStartWhere(v, q => q[1], ylo);
    else if (v[0][1] > yhi) { const dx = v[0][0] - v[1][0], dy = v[0][1] - v[1][1]; v[0] = dy < -1e-3 ? [v[0][0] + dx * (yhi - v[0][1]) / dy, yhi] : [v[0][0], yhi]; }
    const ybot = Math.max(...v.map(q => q[1])), hookLim = yb + 0.45 * (ybot - yb);
    if (v[v.length - 1][1] < hookLim) I.cutEndWhere(v, q => q[1], hookLim);
    if (ha[ha.length - 1][1] > yb + 14) I.cutEndWhere(ha, q => -q[1], -(yb + 14));
  }

  /* ---------- 写一个字 ----------
   * 返回的格式和 Hand.glyph 一样（排版、导出、字体都能直接用） */
  const RELS = new Map();
  // 接口在「去掉起笔的顿」的骨架上找（和测量时一样）：楷体起笔的「顿」会让 日 的左竖看起来离横折很远；
  // 但不能在「拉直以后」的骨架上找：撇一拉直，乍 的横头离撇就远了，接口就丢了（拉直是写法，哪两笔连着是字本身）
  function relsOf(key, srcFn, comps) { let R = RELS.get(key); if (!R) { R = A.relations(srcFn(), comps); RELS.set(key, R); } return R; }
  /* 哪些接口是「围起来的格子」的一个角（口、日、目 的角）：把笔画当点、接上和交叉当边，这条边在一个圈上就是。
   * 圈上的接口留缝要小（按这一笔旁边的空间算）：小 日 的角一开，就散成「丨 三」（昨 → 非）；不在圈上的（十、土 的接口）照这个人的习惯 */
  const ENC = new Map();
  function enclosed(key, rels, T0, srcFn) {
    let E = ENC.get(key); if (E) return E;
    const src = srcFn(), n = src.length, adj = Array.from({ length: n }, () => new Set());
    const add = (i, j) => { if (i === j || i >= n || j >= n) return; adj[i].add(j); adj[j].add(i); };
    rels.forEach(r => add(r.i, r.j));
    for (const [k, depth] of T0.cross) if (depth > 0) add(Math.floor(k / 64), k % 64);
    // 去掉 i–j 这条边，从 i 走到 j 的最短路（广度优先）：走得通，这个接口就在一个圈上；圈上的笔画围出来的框有多大
    const cycleOf = (i, j) => {
      const prev = new Map([[i, -1]]), q = [i];
      for (let h = 0; h < q.length; h++) { const u = q[h]; for (const v of adj[u]) { if ((u === i && v === j) || (u === j && v === i) || prev.has(v)) continue; prev.set(v, u); if (v === j) { const path = [j]; let w = u; while (w !== -1) { path.push(w); w = prev.get(w); } return path; } q.push(v); } }
      return null;
    };
    E = new Map();
    rels.forEach((r, k) => { const path = cycleOf(r.i, r.j); if (!path) return; const b = I.bboxOf(path.map(i => src[i])); E.set(k, Math.max(60, Math.min(b.w, b.h))); });
    ENC.set(key, E);
    return E;
  }
  function glyphOnce(ch, st, opt) {
    const seed = (opt.seed >>> 0) || P.hash(ch, 3);
    const R = k => P.rng((seed ^ Math.imul(k + 1, 0x9E3779B1)) >>> 0);
    const rH = R(1), rC = R(2), rJ = R(3), rG = R(4), rK = R(5), rW = R(6);
    const gl = H.han(ch);
    if (!gl) return otherGlyph(ch, st, seed, opt.keepX);
    let strokes = gl.strokes.map(s => s.pts.map(p => p.slice()));
    const comps = gl.strokes.map(s => s.comp), dec = gl.dec;
    const types = strokes.map(s => A.classify(s));
    const calm = opt.calm == null ? 1 : opt.calm;
    const upto = opt.upto == null ? 9 : opt.upto;
    const snapAt = k => finish(ch, 'han', strokes.map(s => s.map(p => p.slice())), types, seed, 0, calm, true);
    if (upto === 0) return snapAt(0);
    const vary = st.vary * calm * clamp(1.25 - gl.strokes.length / 22, 0.45, 1);
    const S = Object.assign({}, st, { vary, k: calm });
    const FL = EM * 0.35, ratioOf = b => Math.max(b.w, FL) / Math.max(b.h, FL);
    const bS = I.bboxOf(strokes), rS = ratioOf(bS);
    // 一、运笔计划
    const planned = strokes.map((s, i) => planStroke(s, types[i], calm < 1 ? Object.assign({}, S, { plan: { eps: S.plan.eps * (0.4 + 0.6 * calm), curve: S.plan.curve } }) : S));
    strokes = planned.map(p => p.pts);
    if (upto === 1) return snapAt(1);
    const Lm = A.med(strokes.map(len)) || 300;
    // 拓扑参照：同样拉直、但不带任何随机的骨架（楷体起笔的「顿」会让两笔看起来交叉，拉直以后就不交叉了，不能算写坏）
    const pkey = ch + '|' + st.plan.eps + '|' + st.plan.curve;
    const planSrc = () => gl.strokes.map((q, i) => planStroke(q.pts.map(p => p.slice()), A.classify(q.pts), { plan: st.plan }).pts);
    const T0 = I.topoOf(pkey, planSrc);
    const room = st.space ? roomOf(pkey, planSrc, comps) : null;
    // 二、部件 → 每一笔 → 整个字的平滑变形
    compHabit(strokes, comps, dec, S, rC);
    strokes.forEach((s, i) => habit(s, types[i], S, rH, Lm, room && room[i]));
    strokes.forEach((s, i) => { if (planned[i].hook) hookHabit(s, S, rK); });
    warpGlyph(strokes, S, rW, vary, calm);
    // 自由端伸缩；接口那一头按接口规则。
    // 拓扑不变：骨架里交叉的两笔（十、艹、女），剪短的时候不能剪过交叉点（至少还要穿出去一点）
    const rels = relsOf(ch, () => gl.strokes.map(q => A.deSerif(q.pts, A.classify(q.pts).hook)), comps);
    const inRel = new Set(rels.map(r => r.i * 2 + r.e));
    const lim = strokes.map(() => [Infinity, Infinity]), margin = st.crossKeep == null ? 26 : st.crossKeep;
    for (const [key, depth] of T0.cross) {
      if (depth <= 45) continue;
      const i = Math.floor(key / 64), j = key % 64;
      if (!strokes[i] || !strokes[j]) continue;
      const c = I.crossing(strokes[i], strokes[j]); if (!c) continue;
      lim[i][0] = Math.min(lim[i][0], c.pa - margin); lim[i][1] = Math.min(lim[i][1], c.qa - margin);
      lim[j][0] = Math.min(lim[j][0], c.pb - margin); lim[j][1] = Math.min(lim[j][1], c.qb - margin);
    }
    strokes.forEach((s, i) => { const ex = s._ext; if (!ex) return; for (const e of [0, 1]) if (!inRel.has(i * 2 + e)) extendEnd(s, e, Math.max(ex[e], -Math.max(0, lim[i][e])), len(s) * 0.3); delete s._ext; });
    if (upto === 2) return snapAt(2);
    const JG = { h: 'h', v: 'v', pie: 'x', na: 'x', dot: 'x', fold: 'f' };
    const enc = st.encCap ? enclosed(pkey, rels, T0, planSrc) : null, cornerGap = new Set();
    for (let ri = 0; ri < rels.length; ri++) {
      const r = rels[ri];
      const grp = JG[GROUP[types[r.i].type]] || 'f';
      const J = st.junction && ((st.junction.by && (st.junction.by[grp + r.e] || st.junction.by[grp])) || st.junction[r.kind]);
      let t = junctionTarget(J, rJ, st.mod && st.mod.junction);
      // 缝的宽度跟着这一笔的长短走：小 口 的缝也小（不然 口 就散成四笔）
      if (t < 0 && st.gapCap) t = Math.max(t, -st.gapCap * len(strokes[r.i]));
      // 接在撇、捺上的：缝最多是这一笔长度的 4%。横从撇上起笔（乍、午、年、失、生 的「𠂉」），一留缝，短短的撇就飘在外面，乍 读成「/ 下」；
      // 接在竖上的缝看起来还是「快碰上了」，接在斜笔上的就是「没关系」
      const tj = GROUP[types[r.j].type];
      if (t < 0 && (tj === 'pie' || tj === 'na')) t = Math.max(t, -0.04 * len(strokes[r.i]));
      // 格子多大（围成这个圈的几笔的外框，取短边）：小 日 的缝最多 20 出头，曲 的大框可以开一个口。
      // 同一个角只许一笔留缝：两笔都往回缩，角就开成一个大口子
      if (enc && enc.has(ri)) {
        const pair = Math.min(r.i, r.j) * 64 + Math.max(r.i, r.j);
        if (t < 0 && r.kind === 'L' && cornerGap.has(pair)) t = Math.max(t, 0);
        if (t < 0) { t = Math.max(t, -st.encCap * enc.get(ri)); if (r.kind === 'L') cornerGap.add(pair); }
      }
      setOvershoot(strokes[r.i], r.e, strokes[r.j], t * calm, len(strokes[r.i]) * 0.45, lim[r.i][r.e]);
    }
    // 结构守护（天≠夫、十 不能散……）
    anchorFix(gl, strokes);
    if (upto === 3) return snapAt(3);
    const relPair = new Set(rels.map(r => Math.min(r.i, r.j) * 64 + Math.max(r.i, r.j)));
    let bad = I.guard(T0, strokes, Object.assign({ skipCross: relPair }, st.guard));
    // 三、整个字：胖瘦、歪一点
    const asp = st.aspect[0] * (1 + g(rG) * st.aspect[1] * 0.5 * vary);
    const rr = g(rG) * (st.layout.rot || 0) * vary;
    const sh = st.shear ? st.shear[0] * calm + g(rG) * st.shear[1] * vary : 0;
    // 竖往哪边倒（下端往右为正）：整个字一起倒，不是每一竖各倒各的
    const sl = st.slant ? st.slant[0] * calm + g(rG) * st.slant[1] * vary : 0;
    if (sl) { const b0 = I.bboxOf(strokes); for (const s of strokes) for (const p of s) p[0] += sl * (p[1] - b0.cy); }
    if (sh) { const b0 = I.bboxOf(strokes); for (const s of strokes) for (const p of s) p[1] += sh * (p[0] - b0.cx); }
    if (st.box) {   // 字框：宽高比 = exp(a + b·log 骨架宽高比 + 噪声)
      const bH = I.bboxOf(strokes), rH = ratioOf(bH);
      const want = Math.exp((st.box.a + st.box.b * Math.log(rS)) * calm + Math.log(rS) * (1 - calm) + g(rG) * st.box.sd * vary);
      const kx = clamp(want / rH, 0.45, 2.2);
      for (const s of strokes) for (const p of s) { p[0] = bH.cx + (p[0] - bH.cx) * kx; }
    } else for (const s of strokes) for (const p of s) { p[0] = EM / 2 + (p[0] - EM / 2) * asp; }
    if (st.mod && (st.mod.aspect || st.mod.slant)) {
      const bM = I.bboxOf(strokes), ka = Math.exp(0.22 * (st.mod.aspect || 0)), sl = st.mod.slant || 0;
      for (const s of strokes) for (const p of s) { p[0] = bM.cx + (p[0] - bM.cx) * ka + sl * (bM.cy - p[1]); }
    }
    for (const s of strokes) rot(s, EM / 2, EM / 2, rr);
    return finish(ch, 'han', strokes, types, seed, bad, calm, opt.keepX);
  }
  function finish(ch, kind, strokes, types, seed, bad, calm, keepX) {
    strokes = strokes.filter(s => s.length >= 2 || (s.length === 1));
    const bb = I.bboxOf(strokes);
    let adv, shift;
    if (kind === 'han' || kind === 'unknown') { const w = Math.max(bb.w, EM * 0.36); shift = -bb.x0 + (w - bb.w) / 2; adv = w; }
    else if (kind === 'latin') { adv = Math.max(bb.w + 110, EM * 0.24); shift = -bb.x0 + (adv - bb.w) / 2; }
    else { shift = 0; adv = (I.PUNCT[ch] ? I.PUNCT[ch].a : 0.5) * EM; }
    if (!keepX) strokes.forEach(s => s.forEach(p => { p[0] += shift; }));
    return { kind, ch, strokes, types, adv, bb: I.bboxOf(strokes), ns: kind === 'han' ? strokes.length : 0, split: 0, bad, seed, c: 1, calm: calm == null ? 1 : calm };
  }
  // 标点、字母、数字：先用原来的引擎写得规矩一点，再套上这个人的笔（棒棒体拉直、吸管体压窄）
  const CALM = Object.assign({}, H.PERSONAS.kid.dna, { slant: 0, hTilt: 0, vSlant: 0, sizeVar: 0.3, baseVar: 0.3, overshoot: 0, steady: 0.5, loose: 0.3 });
  function otherGlyph(ch, st, seed, keepX) {
    const gph = H.glyph(ch, { c: st.latinC == null ? 0.25 : st.latinC, dna: CALM, seed, keepX: true });
    if (gph.kind === 'space') return gph;
    let strokes = gph.strokes.map(s => s.map(p => p.slice()));
    if (st.plan.curve < 0.5 && gph.kind === 'latin') strokes = strokes.map(s => P.rdp(s, 14 + 30 * (1 - st.plan.curve)).map(p => p.slice()));
    const cy = gph.kind === 'latin' ? 700 : EM / 2;
    const asp = st.latinAspect || st.aspect[0];
    if (gph.kind === 'latin') for (const s of strokes) for (const p of s) { p[0] = EM / 2 + (p[0] - EM / 2) * asp; }
    if (gph.kind === 'latin' && st.layout.latinRise) { const r = P.rng(seed); const a = g(r) * st.layout.latinRise; for (const s of strokes) rot(s, EM / 2, cy, a); }
    return finish(ch, gph.kind, strokes, gph.types, seed, 0, 1, keepX);
  }
  M.glyph = function (ch, st, opt) {
    opt = opt || {};
    const c0 = opt.calm == null ? 1 : opt.calm;
    const first = glyphOnce(ch, st, opt);
    if (!first.bad || first.kind !== 'han') return first;
    let best = first;
    const base = (opt.seed >>> 0) || P.hash(ch, 3);
    for (let k = 1; k <= 8; k++) {
      const o = Object.assign({}, opt, { seed: (base + Math.imul(k, 0x6C8E9CF5)) >>> 0 });
      if (k > 4) o.calm = c0 * [0.7, 0.5, 0.3, 0.1][k - 5];
      const gph = glyphOnce(ch, st, o);
      if (!gph.bad) return gph;
      if (gph.bad < best.bad) best = gph;
    }
    return best;
  };

  // 讲解用：同一个字每一步之后的样子（用最后写成的那一次的种子）
  M.stages = function (ch, st, opt) {
    const fin = M.glyph(ch, st, opt || {});
    if (fin.kind !== 'han') return null;
    const out = [];
    for (let k = 0; k <= 3; k++) out.push(glyphOnce(ch, st, { seed: fin.seed, calm: fin.calm, upto: k }).strokes);
    out.push(glyphOnce(ch, st, { seed: fin.seed, calm: fin.calm, keepX: true }).strokes);
    return { stages: out, final: fin };
  };
  // 两个人之间：所有数值参数按比例混合（风格空间是连续的）
  M.mix = function (a, b, t) {
    const lerp = (x, y) => {
      if (typeof x === 'number' && typeof y === 'number') return x + (y - x) * t;
      if (Array.isArray(x) || Array.isArray(y)) { const xa = x || (y || []).map(() => 0), ya = y || (x || []).map(() => 0); return xa.map((v, i) => lerp(v, ya[i])); }
      if (x && y && typeof x === 'object' && typeof y === 'object') { const o = {}; for (const k of new Set(Object.keys(x).concat(Object.keys(y)))) o[k] = k in x && k in y ? lerp(x[k], y[k]) : (t < 0.5 ? (k in x ? x[k] : y[k]) : (k in y ? y[k] : x[k])); return o; }
      return t < 0.5 ? x : y;
    };
    const o = lerp(a, b);
    if (!a.box || !b.box) o.box = t < 0.5 ? a.box : b.box;
    o.repeat = t < 0.5 ? a.repeat : b.repeat;
    o.id = 'mix'; o.name = '混合';
    return o;
  };

  /* ---------- 排一段字 ----------
   * 用 Hand.layout 的换行、标点、字距规则；字换成这个人写的。repeat=1 的风格（像字体）同一个字永远写成一样 */
  M.layout = function (text, st, opt) {
    opt = opt || {};
    const Ly = st.layout;
    const dna = Object.assign({}, H.DEFAULT_DNA, { track: Ly.track, sizeVar: Ly.sizeVar, baseVar: Ly.baseVar, weight: 1 });
    const seed = (opt.seed >>> 0) || 7;
    const S2 = opt.vary && opt.vary !== 1 ? Object.assign({}, st, { vary: st.vary * opt.vary }) : st;
    const L = H.layout(text, Object.assign({}, opt, {
      c: 1, dna, weight: opt.weight || st.pen.w,
      trackVar: opt.trackVar != null ? opt.trackVar : Ly.trackVar == null ? 0.12 : Ly.trackVar,
      indent: opt.indent != null ? opt.indent : Ly.indent == null ? 1 : Ly.indent,
      lead: opt.lead || Ly.lead || 1.32,
      glyphFn: (ch, gopt) => M.glyph(ch, S2, { seed: st.repeat ? P.hash(ch, seed) : gopt.seed, calm: opt.calm })
    }));
    // 一行字往上走（或往下掉）：按横坐标抬高
    if (Ly.rise) {
      const x0 = opt.x, size = opt.size;
      const lineRise = li => Ly.rise * (1 + g(P.rng(P.hash('rise', seed * 13 + li))) * (Ly.riseVar || 0));
      const capY = (Ly.riseCap == null ? 0.5 : Ly.riseCap) * size;
      const off = (x, k) => capY * Math.tanh((x - x0) * k / capY);
      L.strokes.forEach(s => { const k = lineRise(s.li); s.pts.forEach(p => { p[1] += off(p[0], k); }); });
      L.glyphs.forEach(gl => { const d = off(gl.x, lineRise(gl.li)); gl.y += d; if (gl.ly != null) gl.ly += d; });
      let y0 = 1e9, y1 = -1e9; L.strokes.forEach(s => s.pts.forEach(p => { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }));
      if (L.strokes.length) { L.bbox.y0 = y0; L.bbox.y1 = y1; }
      void size;
    }
    if (st.pen.blob) L.strokes.forEach(s => { s.blob = st.pen.blob; });
    if (st.pen.thinK) {
      const ns = new Map(); L.strokes.forEach(s => { if (s.kind === 'han') ns.set(s.ci, (ns.get(s.ci) || 0) + 1); });
      L.strokes.forEach(s => { if (s.kind !== 'han') return; const n = ns.get(s.ci) || 1, base = clamp(1.12 - n * 0.013, 0.74, 1.05), want = clamp(1.1 - n * st.pen.thinK, 0.5, 1.05); s.w *= want / base; });
    }
    return L;
  };
  // 画出来用的参数（给 Ink.hand）
  M.inkOpt = function (st, extra) { return Object.assign({ wobble: st.pen.wobble, steady: 1, blob: st.pen.blob, speed: st.pen.speed || 1 }, extra || {}); };

  /* ---------- 学：样本 → 风格 ----------
   * samples：[{ch, strokes:[[piece…]…], pen(px)}]（按标准笔顺；图片里描出来的、屏幕上写的都行）
   * base：没量到的参数用它补（比如样本里一个钩都没有） */
  M.learn = function (samples, base, over) {
    const ms = samples.map(s => A.measure(s)).filter(Boolean);
    const agg = A.aggregate(ms);
    return M.fromStats(agg, base, over);
  };
  const DEFAULT = {
    id: 'learned', name: '学出来的人', vary: 1, loose: 1, compK: 1, contrast: 0, repeat: 0, latinC: 0.25,
    pen: { w: 0.05, blob: null, wobble: 0.1, speed: 1 },
    plan: { eps: 0.06, curve: 0.5 },
    aspect: [1, 0.05],
    stroke: {},
    hook: { keep: 1, len: 1, square: 0 },
    junction: { T: { gap: 0, poke: 0, gapMu: -30, gapSd: 10, pokeMu: 20, pokeSd: 8, touchSd: 4 }, L: { gap: 0, poke: 0, gapMu: -30, gapSd: 10, pokeMu: 20, pokeSd: 8, touchSd: 4 } },
    comp: {},
    layout: { track: 0.15, sizeVar: 0.6, baseVar: 0.6, rise: 0, rot: 0.02 },
    guard: { minLen: 0.6 }
  };
  M.DEFAULT = DEFAULT;
  const pick = (v, d) => (v == null || (typeof v === 'number' && !isFinite(v))) ? d : v;
  M.fromStats = function (agg, base, over) {
    const b = JSON.parse(JSON.stringify(base || DEFAULT));
    const st = Object.assign({}, b);
    st.pen = Object.assign({}, b.pen, { w: pick(agg.pen && agg.pen.w, b.pen.w) });
    st.aspect = [pick(agg.glob.aspect[0], b.aspect[0]), pick(agg.glob.aspect[1], b.aspect[1])];
    st.shear = agg.glob.shear ? [pick(agg.glob.shear[0], 0), pick(agg.glob.shear[1], 0)] : [0, 0];
    if (agg.box && agg.box.n >= 4) {   // 样本少：斜率往 1（照骨架）缩，截距跟着保持「平均宽高比」不变
      const n = agg.box.n, b0 = clamp(agg.box.b, 0, 1), bb = Math.max(0.55, (n * b0 + 3 * 1) / (n + 3));   // 至少留一半「这个字本来的长宽比」：日 和 曰 主要就差在这里
      const mid = agg.box.a / Math.max(0.05, 1 - agg.box.b);   // 目标框的 log 宽高比
      // sd：每个字的胖瘦随机差多少，最多 12%（日 和 曰、旦 和 且 主要就差胖瘦，随机太大就分不清）
      st.box = { a: (1 - bb) * clamp(mid, -1, 1), b: bb, sd: clamp(pick(agg.box.sd, 0.08), 0.02, 0.12) };
    }
    st.plan = Object.assign({}, b.plan, { curve: clamp(pick(agg.curve && agg.curve.n >= 3 ? agg.curve.keep : null, b.plan.curve), 0, 1) });
    // 竖往哪边倒：整个字一起倒（第二版：单独量出来，不再混在每一竖的角度、部件挪动里）
    st.slant = agg.glob.slant ? [clamp(pick(agg.glob.slant[0], 0), -0.25, 0.25), clamp(pick(agg.glob.slant[1], 0) * 0.7, 0, 0.08)] : [0, 0];
    if (st.shear) st.shear[1] = clamp(st.shear[1] * 0.7, 0, 0.14);   // 各字之间错切差多少：有一部分是对齐的误差，打七折
    // 每一笔自己的随机偏差，最多是旁边空间的几成（量出来的中位数换算成标准差；夹在 0.15～0.35）
    st.space = { k: clamp(pick(agg.space && agg.space.n >= 12 ? agg.space.rel / 0.674 : null, 0.25), 0.15, 0.35) };
    st.gapCap = 0.22;
    st.encCap = 0.15;   // 围起来的格子的角：缝最多是旁边空间的 15%
    // 整个字的平滑变形：均值往 0 收（样本少），随机部分打八折（拟合本身带一点误差）；最多 45 个单位（字宽的 4%）
    if (agg.warp && agg.warp.n >= 3) {
      const n = agg.warp.n, sh = v => clamp(n * pick(v, 0) / (n + 4), -40, 40), sdv = v => clamp(pick(v, 0) * 0.8, 0, 45);
      st.warp = { mu: { a: agg.warp.mu.a.map(sh), b: agg.warp.mu.b.map(sh) }, sd: { a: agg.warp.sd.a.map(sdv), b: agg.warp.sd.b.map(sdv) } };
    }
    st.stroke = {};
    for (const grp of ['h', 'v', 'pie', 'na', 'dot', 'fold']) {
      const t = agg.type[grp], bt = (b.stroke && b.stroke[grp]) || {};
      if (!t) { if (b.stroke && b.stroke[grp]) st.stroke[grp] = bt; continue; }
      const few = t.n < 4;
      // 自由端：按比例（这一笔长度的几成），样本少就往 0 缩，夹在 ±18%（再多就不像这个字了：人 的两条腿剪掉一半就成了 𠆢）
      const fe = (f) => { if (!f || !f[2]) return [0, 0.05]; const n = f[2], mu = (n * pick(f[0], 0)) / (n + 6); return [clamp(mu, -0.18, 0.18), clamp(pick(f[1], 0.06), 0.02, 0.15)]; };
      const o = {
        e0: fe(t.fr0),
        e1: fe(t.fr1),
        // 垂直于笔画方向的挪动（这一笔自己的，去掉整个字的平滑变形以后）
        off: [clamp(pick(t.off && t.off[2] >= 3 ? t.off[0] : null, 18), 4, grp === 'dot' ? 40 : 32)]
      };
      if (grp === 'h' || grp === 'v') {
        o.abs = [pick(t.abs[0], 0), Math.max(0.01, pick(t.abs[1], 0.05))]; o.snap = few ? 0.5 : pick(t.snap, 0.5);
        o.within = clamp(pick(t.within, o.abs[1]), 0.01, 0.14);   // 同一个字里横和横、竖和竖之间差多少（最多 8°）
      } else {
        // 转角：只量直的笔画，中位数，样本少往 0 缩（4 个样本的先验），最多 ±0.2（11°）
        const ds = t.dStraight && t.dStraight[2] ? t.dStraight : [t.dAng[0], t.dAng[1], t.n];
        const n = ds[2], mu = n * pick(ds[0], 0) / (n + 4);
        o.d = [clamp(mu, -0.2, 0.2), clamp(pick(ds[1], 0.08) * (few ? 0.7 : 1), 0.02, grp === 'dot' ? 0.24 : 0.14)];
      }
      st.stroke[grp] = Object.assign({}, bt, o);
      delete st.stroke[grp].move;
    }
    if (agg.hook && agg.hook.n >= 2) st.hook = Object.assign({}, b.hook, { keep: agg.hook.keep, len: clamp(agg.hook.len || 1, 0.3, 1.8) });
    // 接口：样本少的组往「总体」缩（贝叶斯收缩，先验相当于 n0 个样本）
    const shrink = (x, n, prior, n0) => (x == null || !isFinite(x)) ? prior : (n * x + n0 * prior) / (n + n0);
    if (agg.junction) {
      const all = agg.junction.T;
      const prior = { gap: shrink(all.gap, all.n, 0.15, 6), poke: shrink(all.poke, all.n, 0.03, 6), gapMu: shrink(all.gapMu, all.n * all.gap, -50, 4), gapSd: pick(all.gapSd, 20), pokeMu: shrink(all.pokeMu, all.n * all.poke, 25, 4), pokeSd: pick(all.pokeSd, 10), touchSd: pick(all.touchSd, 4) };
      const one = (j, n0) => !j || !j.n ? Object.assign({}, prior) : { gap: shrink(j.gap, j.n, prior.gap, n0), poke: shrink(j.poke, j.n, prior.poke, n0), gapMu: shrink(j.gapMu, j.n * j.gap, prior.gapMu, n0), gapSd: pick(j.gapSd, prior.gapSd) || prior.gapSd, pokeMu: shrink(j.pokeMu, j.n * j.poke, prior.pokeMu, n0), pokeSd: pick(j.pokeSd, prior.pokeSd) || prior.pokeSd, touchSd: pick(j.touchSd, prior.touchSd) };
      st.junction = { T: one(all, 0), L: one(agg.junction.L, 8), by: {} };
      for (const k of ['h', 'v', 'x', 'f']) st.junction.by[k] = one(agg.junction.by && agg.junction.by[k], 5);
      // 起笔/收笔：往这一组缩（样本里没有的那一头就和这一组一样……再往「接上」缩一点）
      const oneTo = (j, base, n0) => { const p = base; if (!j || !j.n) return Object.assign({}, p, { gap: p.gap * 0.5, poke: p.poke * 0.5 }); return { gap: shrink(j.gap, j.n, p.gap * 0.5, n0), poke: shrink(j.poke, j.n, p.poke * 0.5, n0), gapMu: shrink(j.gapMu, j.n * j.gap, p.gapMu, n0), gapSd: pick(j.gapSd, p.gapSd) || p.gapSd, pokeMu: shrink(j.pokeMu, j.n * j.poke, p.pokeMu, n0), pokeSd: pick(j.pokeSd, p.pokeSd) || p.pokeSd, touchSd: pick(j.touchSd, p.touchSd) }; };
      for (const k of ['h', 'v', 'x', 'f']) for (const e of ['0', '1']) st.junction.by[k + e] = oneTo(agg.junction.by && agg.junction.by[k + e], st.junction.by[k], 3);
      M.clampJunction(st);
    }
    st.comp = {};
    if (agg.comp) {
      // 部件：样本少往「不动」缩（先验相当于 4 个样本），挪动最多 ±40、缩放 0.85～1.12（偏旁写得再小也得认得出是几个部件）
      const c = agg.comp;
      const one = x => { if (!x) return null; const n = x.n || 1, k = n / (n + 4); return { n, sw: clamp(1 + (pick(x.sw, 1) - 1) * k, 0.85, 1.12), sh: clamp(1 + (pick(x.sh, 1) - 1) * k, 0.85, 1.12), dcx: clamp(pick(x.dcx, 0) * k, -40, 40), dcy: clamp(pick(x.dcy, 0) * k, -40, 40) }; };
      if (c.lr && c.lr.left && c.lr.right) st.comp.lr = { left: one(c.lr.left), right: one(c.lr.right) };
      if (c.tb && c.tb.top && c.tb.bottom) st.comp.tb = { top: one(c.tb.top), bottom: one(c.tb.bottom) };
    }
    if (agg.contrast) st.contrast = clamp(pick(agg.contrast.b, 0), -0.3, 0.4);
    if (agg.lines && agg.lines.length) {
      const ls = agg.lines.filter(Boolean);
      const m = k => A.mean(ls.map(l => l[k]));
      // 字号忽大忽小：最多和认真体差不多（一行里一个字小一圈，读起来像写错了）
      st.layout = Object.assign({}, b.layout, { rise: pick(m('rise'), 0), sizeVar: clamp(pick(m('size'), 0.08) / 0.1, 0.05, 1.1), baseVar: clamp(pick(m('base'), 0.03) / 0.03, 0.05, 1.6) });
      const gap = A.mean(ls.map(l => l.gap[0]));
      if (isFinite(gap)) st.layout.track = clamp(gap - 0.06, 0.02, 0.6);
    }
    return Object.assign(st, over || {});
  };

  /* ---------- 网站接入 ----------
   * 一位「写字的人」的 dna 里带着 model（一份风格），Hand.layout / Hand.glyph 看到它就交给这里。
   * 网站的 c（认真 ↔ 随便）在这里是 calm：所有习惯一起收或放；weight 是网站「一支笔」的笔宽，按这个人笔的粗细比例换算。 */
  const SITE_W = 0.062;
  M.siteLayout = function (text, opt) {
    const st = opt.dna.model, o = Object.assign({}, opt);
    delete o.dna; delete o.c;
    o.calm = clamp(opt.c == null ? 1 : opt.c, 0.15, 1.35);
    if (opt.weight) o.weight = Math.max(opt.weight * st.pen.w / SITE_W, 1.15 / (opt.size || 40));   // 针管笔再细，小字也不能细到一个像素以下（会发灰）
    return M.layout(text, st, o);
  };
  M.siteGlyph = function (ch, opt) { return M.glyph(ch, opt.dna.model, { seed: opt.seed, calm: clamp(opt.c == null ? 1 : opt.c, 0.15, 1.35), keepX: opt.keepX }); };
  // 风格 → 网站和插件认的「笔迹人格」（dna 里放着这份风格；steady 给 Ink 的手抖用）
  M.dnaOf = function (st, seed) {
    return { model: st, seed: (seed >>> 0) || 7, steady: Math.max(0.02, (st.pen.wobble || 0) / 0.24), dot: (st.mod && st.mod.dot) || 'tick', sizeVar: 1, baseVar: 1, track: st.layout.track, weight: 1 };
  };
  M.register = function (styles) {
    [['zhixian', 51], ['shougao', 63]].forEach(([id, seed]) => {
      const st = styles && styles[id]; if (!st) return;
      H.PERSONAS[id] = { name: st.persona, font: st.name, c: 1, model: true, dna: M.dnaOf(st, seed) };
    });
  };
  // 屏幕上写的样本学出来的人：没量到的用这一份补（中等粗的笔、手有一点抖）
  M.learnBase = function () {
    const b = JSON.parse(JSON.stringify(DEFAULT));
    b.pen = { w: 0.055, blob: null, wobble: 0.12, speed: 1.1 };
    b.plan = { eps: 0.05, curve: 0.5 };
    b.guard = { minLen: 0.35 };
    b.layout = { track: 0.16, sizeVar: 0.7, baseVar: 0.7, rise: 0, rot: 0.02 };
    return b;
  };
  M.copy = st => JSON.parse(JSON.stringify(st));

  /* ---------- 人格代码 rz2：风格压成一串数字 ----------
   * 固定顺序的一张表，每个数留 3 位有效数字；没有的记 null。网站「复制链接」、插件的 hand="" 都认 */
  const PK = ['vary', 'loose', 'compK', 'contrast', 'repeat', 'latinC', 'latinAspect', 'pen.w', 'pen.wobble', 'pen.speed', 'pen.thinK', 'pen.blob.0', 'pen.blob.1', 'plan.eps', 'plan.curve',
    'aspect.0', 'aspect.1', 'shear.0', 'shear.1', 'box.a', 'box.b', 'box.sd', 'hook.keep', 'hook.len', 'hook.square',
    'layout.track', 'layout.sizeVar', 'layout.baseVar', 'layout.rise', 'layout.rot', 'layout.riseVar', 'layout.riseCap', 'layout.trackVar', 'layout.indent', 'guard.minLen',
    'mod.slant', 'mod.comp', 'mod.radical', 'mod.aspect', 'mod.junction'];
  for (const gp of ['h', 'v']) for (const f of ['e0.0', 'e0.1', 'e1.0', 'e1.1', 'move.0', 'move.1', 'abs.0', 'abs.1', 'snap']) PK.push('stroke.' + gp + '.' + f);
  for (const gp of ['pie', 'na', 'dot', 'fold']) for (const f of ['e0.0', 'e0.1', 'e1.0', 'e1.1', 'move.0', 'move.1', 'd.0', 'd.1']) PK.push('stroke.' + gp + '.' + f);
  for (const jk of ['h0', 'h1', 'v0', 'v1', 'x0', 'x1', 'f0', 'f1', 'h', 'v', 'x', 'f']) for (const f of ['gap', 'poke', 'gapMu', 'gapSd', 'pokeMu', 'pokeSd', 'touchSd']) PK.push('junction.by.' + jk + '.' + f);
  for (const c of ['lr.left', 'lr.right', 'tb.top', 'tb.bottom']) for (const f of ['sw', 'sh', 'dcx', 'dcy']) PK.push('comp.' + c + '.' + f);
  const getP = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  const setP = (o, path, v) => { const ks = path.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { const k = ks[i], nk = ks[i + 1]; if (a[k] == null || typeof a[k] !== 'object') a[k] = /^\d+$/.test(nk) ? [] : {}; a = a[k]; } a[ks[ks.length - 1]] = v; };
  const DOTS = ['tick', 'dot', 'dash'];
  // 第 3 版：加上第二版模型的参数（整字倾斜、平滑变形、按空间收的随机、缝的上限、每一笔垂直方向的挪动、同一个字里的角度差）
  const PK3 = PK.concat(['slant.0', 'slant.1', 'space.k', 'gapCap', 'encCap', 'stroke.h.within', 'stroke.v.within'],
    ['h', 'v', 'pie', 'na', 'dot', 'fold'].map(gp => 'stroke.' + gp + '.off.0'),
    [].concat(...['mu.a', 'mu.b', 'sd.a', 'sd.b'].map(k => [0, 1, 2, 3, 4, 5].map(i => 'warp.' + k + '.' + i))));
  M.pack = function (st) {
    return [3, DOTS.indexOf((st.mod && st.mod.dot) || 'tick')].concat(PK3.map(p => { const v = getP(st, p); return typeof v === 'number' && isFinite(v) ? +v.toPrecision(3) : null; }));
  };
  M.unpack = function (a) {
    if (!Array.isArray(a)) return null;
    const KEYS = a[0] === 3 && a.length === PK3.length + 2 ? PK3 : a[0] === 2 && a.length === PK.length + 2 ? PK : null;
    if (!KEYS) return null;
    const st = { id: 'mine', vary: 1, loose: 1, compK: 1, contrast: 0, repeat: 0, latinC: 0.25, pen: {}, plan: {}, aspect: [1, 0.05], shear: [0, 0], stroke: {}, hook: { keep: 1, len: 1, square: 0 }, junction: { T: {}, L: {}, by: {} }, comp: {}, layout: {}, guard: {}, mod: {} };
    KEYS.forEach((p, i) => { const v = a[i + 2]; if (typeof v === 'number' && isFinite(v)) setP(st, p, v); });
    if (a[0] === 2) {
      // 旧代码（第一版模型）：每一笔各挪各的、随机没有按空间收。打开的时候换成第二版的规矩，免得旧链接还是写乱
      for (const gp in st.stroke) {
        const T = st.stroke[gp];
        if (T.move && T.off == null) { T.off = [clamp((Math.abs(T.move[0] || 0) + Math.abs(T.move[1] || 0)) / 4, 4, 28)]; delete T.move; }
        if (T.abs && T.within == null) T.within = clamp(T.abs[1] * 0.6, 0.01, 0.14);
        if (T.d) T.d = [clamp(T.d[0] || 0, -0.2, 0.2), clamp(T.d[1] || 0.08, 0.02, 0.2)];
        for (const e of ['e0', 'e1']) if (T[e]) T[e][0] = clamp(T[e][0] || 0, -0.18, 0.18);
      }
      st.space = { k: 0.25 }; st.gapCap = 0.22; st.encCap = 0.15;
      for (const k in st.comp) for (const s in st.comp[k]) { const c = st.comp[k][s]; if (!c) continue; c.dcx = clamp(c.dcx || 0, -40, 40); c.dcy = clamp(c.dcy || 0, -40, 40); }
    }
    if (st.warp && !(st.warp.mu && st.warp.sd && st.warp.mu.a && st.warp.mu.b && st.warp.sd.a && st.warp.sd.b)) delete st.warp;
    if (st.slant && st.slant[0] == null) st.slant = [0, 0];
    if (st.box && (st.box.a == null || st.box.b == null)) delete st.box;
    if (!st.pen.blob || st.pen.blob[0] == null) st.pen.blob = null;
    if (!(st.pen.w > 0.005)) return null;
    st.pen.w = clamp(st.pen.w, 0.008, 0.14);
    st.mod.dot = DOTS[a[1]] || 'tick';
    st.layout = Object.assign({ track: 0.15, sizeVar: 0.6, baseVar: 0.6, rise: 0, rot: 0.02 }, st.layout);
    st.plan = Object.assign({ eps: 0.06, curve: 0.5 }, st.plan);
    st.guard = Object.assign({ minLen: 0.35 }, st.guard);
    for (const k in st.comp) { const c = st.comp[k]; for (const s in c) if (!c[s] || c[s].sw == null) delete c[s]; if (!Object.keys(c).length) delete st.comp[k]; }
    return st;
  };
  M.clampJunction = function (st) {
    const J = st.junction; if (!J) return;
    for (const j of [J.T, J.L].concat(J.by ? Object.values(J.by) : [])) {
      if (!j) continue;
      j.gap = clamp(j.gap, 0, 0.9); j.poke = clamp(j.poke, 0, 0.5);
      j.gapMu = clamp(j.gapMu, -130, -10); j.gapSd = clamp(j.gapSd || 15, 5, 45);
      j.pokeMu = clamp(j.pokeMu, 10, 90); j.pokeSd = clamp(j.pokeSd || 8, 3, 30);
    }
  };
  window.HandModel = M;
})();

/* ---- styles.js ---- */
/* styles.js — 学出来的风格（tools/model/fit.mjs 生成，别手改；要改「看图补」的值去 fit.mjs 的 SEE）
 * zhixian：棒棒体（拿针管笔的设计师）；shougao：吸管体（写价目牌的店员） */
window.HAND_STYLES = {
 "zhixian": {
  "id": "zhixian",
  "name": "棒棒体",
  "vary": 1,
  "loose": 1,
  "compK": 1,
  "contrast": -0.0653,
  "repeat": 0,
  "latinC": 0.3,
  "pen": {
   "w": 0.0238,
   "blob": null,
   "wobble": 0,
   "speed": 1.7
  },
  "plan": {
   "eps": 0.09,
   "curve": 0.1599
  },
  "aspect": [
   1.0324,
   0.3258
  ],
  "stroke": {
   "h": {
    "e0": [
     -0.1107,
     0.15
    ],
    "e1": [
     -0.1757,
     0.1496
    ],
    "off": [
     21.7563
    ],
    "abs": [
     -0.0564,
     0.1723
    ],
    "snap": 0.5319,
    "within": 0.14
   },
   "v": {
    "e0": [
     -0.157,
     0.0943
    ],
    "e1": [
     -0.1603,
     0.1149
    ],
    "off": [
     16.1234
    ],
    "abs": [
     0.046,
     0.1141
    ],
    "snap": 0.8557,
    "within": 0.0879
   },
   "pie": {
    "e0": [
     0,
     0.05
    ],
    "e1": [
     -0.0323,
     0.02
    ],
    "off": [
     18
    ],
    "d": [
     0.124,
     0.14
    ]
   },
   "na": {
    "e0": [
     0,
     0.05
    ],
    "e1": [
     -0.0376,
     0.1439
    ],
    "off": [
     18.6775
    ],
    "d": [
     -0.0375,
     0.14
    ]
   },
   "dot": {
    "e0": [
     0.1303,
     0.1346
    ],
    "e1": [
     -0.0212,
     0.15
    ],
    "off": [
     24.3158
    ],
    "d": [
     -0.0553,
     0.24
    ]
   },
   "fold": {
    "e0": [
     0.0665,
     0.02
    ],
    "e1": [
     0.0544,
     0.02
    ],
    "off": [
     11.6262
    ],
    "d": [
     -0.0208,
     0.14
    ]
   }
  },
  "hook": {
   "keep": 1,
   "len": 0.75,
   "square": 0.75
  },
  "junction": {
   "T": {
    "gap": 0.5833,
    "poke": 0.0417,
    "gapMu": -56.3814,
    "gapSd": 28.6623,
    "pokeMu": 46.8584,
    "pokeSd": 8,
    "touchSd": 0
   },
   "L": {
    "gap": 0.367,
    "poke": 0.0692,
    "gapMu": -56.3812,
    "gapSd": 45,
    "pokeMu": 36.4111,
    "pokeSd": 8,
    "touchSd": 0
   },
   "by": {
    "h": {
     "gap": 0.4569,
     "poke": 0.0164,
     "gapMu": -74.6092,
     "gapSd": 45,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v": {
     "gap": 0.499,
     "poke": 0.0704,
     "gapMu": -47.7584,
     "gapSd": 23.4563,
     "pokeMu": 39.9308,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x": {
     "gap": 0.4218,
     "poke": 0.0921,
     "gapMu": -61.0824,
     "gapSd": 36.3646,
     "pokeMu": 32.2861,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f": {
     "gap": 0.5756,
     "poke": 0.0151,
     "gapMu": -57.5627,
     "gapSd": 16.627,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h0": {
     "gap": 0.9,
     "poke": 0.0035,
     "gapMu": -130,
     "gapSd": 45,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h1": {
     "gap": 0.1142,
     "poke": 0.0041,
     "gapMu": -74.6092,
     "gapSd": 45,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v0": {
     "gap": 0.3586,
     "poke": 0.1382,
     "gapMu": -56.9164,
     "gapSd": 23.4563,
     "pokeMu": 53.1297,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v1": {
     "gap": 0.8249,
     "poke": 0.0106,
     "gapMu": -49.0465,
     "gapSd": 25.131,
     "pokeMu": 39.9308,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x0": {
     "gap": 0.3421,
     "poke": 0.1138,
     "gapMu": -106.1588,
     "gapSd": 36.3646,
     "pokeMu": 35.9292,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x1": {
     "gap": 0.1582,
     "poke": 0.0345,
     "gapMu": -61.0824,
     "gapSd": 36.3646,
     "pokeMu": 32.2861,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f0": {
     "gap": 0.6959,
     "poke": 0.0025,
     "gapMu": -70.4692,
     "gapSd": 15.8426,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f1": {
     "gap": 0.3727,
     "poke": 0.0045,
     "gapMu": -53.4208,
     "gapSd": 16.627,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    }
   }
  },
  "comp": {
   "lr": {
    "left": {
     "n": 3,
     "sw": 0.9761,
     "sh": 1.0382,
     "dcx": -3.377,
     "dcy": 1.0649
    },
    "right": {
     "n": 3,
     "sw": 0.9756,
     "sh": 0.9727,
     "dcx": 0.0892,
     "dcy": 1.2388
    }
   },
   "tb": {
    "top": {
     "n": 3,
     "sw": 0.9829,
     "sh": 1.0194,
     "dcx": -3.9169,
     "dcy": -4.1644
    },
    "bottom": {
     "n": 3,
     "sw": 1.011,
     "sh": 0.9812,
     "dcx": 1.2778,
     "dcy": 1.9599
    }
   }
  },
  "layout": {
   "track": 0.1374,
   "sizeVar": 1.1,
   "baseVar": 0.4658,
   "rise": -0.0377,
   "rot": 0.02,
   "riseVar": 0.3,
   "riseCap": 0.45,
   "trackVar": 0.12,
   "indent": 0.6
  },
  "guard": {
   "minLen": 0.3
  },
  "shear": [
   -0.0766,
   0.0276
  ],
  "box": {
   "a": -0.0581,
   "b": 0.55,
   "sd": 0.12
  },
  "slant": [
   0.0686,
   0.0242
  ],
  "space": {
   "k": 0.2116
  },
  "gapCap": 0.22,
  "encCap": 0.15,
  "warp": {
   "mu": {
    "a": [
     1.9434,
     0.776,
     -0.2544,
     -8.1381,
     7.3491,
     -8.9721
    ],
    "b": [
     3.2443,
     -0.3885,
     -0.7969,
     -5.4944,
     -13.812,
     -12.9472
    ]
   },
   "sd": {
    "a": [
     2.0172,
     5.911,
     2.9818,
     19.608,
     14.6159,
     14.908
    ],
    "b": [
     7.7011,
     4.1232,
     4.7258,
     11.0325,
     21.9495,
     42.4
    ]
   }
  },
  "persona": "拿针管笔的设计师",
 },
 "zhixian_ref": {
  "id": "zhixian_ref",
  "name": "棒棒体（照原图）",
  "vary": 1,
  "loose": 1,
  "compK": 1,
  "contrast": -0.0653,
  "repeat": 0,
  "latinC": 0.3,
  "pen": {
   "w": 0.0232,
   "blob": null,
   "wobble": 0,
   "speed": 1.7
  },
  "plan": {
   "eps": 0.09,
   "curve": 0.1599
  },
  "aspect": [
   1.0324,
   0.3258
  ],
  "stroke": {
   "h": {
    "e0": [
     -0.1107,
     0.15
    ],
    "e1": [
     -0.1757,
     0.1496
    ],
    "off": [
     21.7563
    ],
    "abs": [
     -0.161,
     0.1723
    ],
    "snap": 0.5319,
    "within": 0.14
   },
   "v": {
    "e0": [
     -0.157,
     0.0943
    ],
    "e1": [
     -0.1603,
     0.1149
    ],
    "off": [
     16.1234
    ],
    "abs": [
     0.1314,
     0.1141
    ],
    "snap": 0.8557,
    "within": 0.0879
   },
   "pie": {
    "e0": [
     0,
     0.05
    ],
    "e1": [
     -0.0323,
     0.02
    ],
    "off": [
     18
    ],
    "d": [
     0.124,
     0.14
    ]
   },
   "na": {
    "e0": [
     0,
     0.05
    ],
    "e1": [
     -0.0376,
     0.1439
    ],
    "off": [
     18.6775
    ],
    "d": [
     -0.0375,
     0.14
    ]
   },
   "dot": {
    "e0": [
     0.1303,
     0.1346
    ],
    "e1": [
     -0.0212,
     0.15
    ],
    "off": [
     24.3158
    ],
    "d": [
     -0.0553,
     0.24
    ]
   },
   "fold": {
    "e0": [
     0.0665,
     0.02
    ],
    "e1": [
     0.0544,
     0.02
    ],
    "off": [
     11.6262
    ],
    "d": [
     -0.0208,
     0.14
    ]
   }
  },
  "hook": {
   "keep": 1,
   "len": 0.75,
   "square": 0.75
  },
  "junction": {
   "T": {
    "gap": 0.5833,
    "poke": 0.0417,
    "gapMu": -56.3814,
    "gapSd": 28.6623,
    "pokeMu": 46.8584,
    "pokeSd": 8,
    "touchSd": 0
   },
   "L": {
    "gap": 0.367,
    "poke": 0.0692,
    "gapMu": -56.3812,
    "gapSd": 45,
    "pokeMu": 36.4111,
    "pokeSd": 8,
    "touchSd": 0
   },
   "by": {
    "h": {
     "gap": 0.4569,
     "poke": 0.0164,
     "gapMu": -74.6092,
     "gapSd": 45,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v": {
     "gap": 0.499,
     "poke": 0.0704,
     "gapMu": -47.7584,
     "gapSd": 23.4563,
     "pokeMu": 39.9308,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x": {
     "gap": 0.4218,
     "poke": 0.0921,
     "gapMu": -61.0824,
     "gapSd": 36.3646,
     "pokeMu": 32.2861,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f": {
     "gap": 0.5756,
     "poke": 0.0151,
     "gapMu": -57.5627,
     "gapSd": 16.627,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h0": {
     "gap": 0.9,
     "poke": 0.0035,
     "gapMu": -130,
     "gapSd": 45,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h1": {
     "gap": 0.1142,
     "poke": 0.0041,
     "gapMu": -74.6092,
     "gapSd": 45,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v0": {
     "gap": 0.3586,
     "poke": 0.1382,
     "gapMu": -56.9164,
     "gapSd": 23.4563,
     "pokeMu": 53.1297,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v1": {
     "gap": 0.8249,
     "poke": 0.0106,
     "gapMu": -49.0465,
     "gapSd": 25.131,
     "pokeMu": 39.9308,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x0": {
     "gap": 0.3421,
     "poke": 0.1138,
     "gapMu": -106.1588,
     "gapSd": 36.3646,
     "pokeMu": 35.9292,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x1": {
     "gap": 0.1582,
     "poke": 0.0345,
     "gapMu": -61.0824,
     "gapSd": 36.3646,
     "pokeMu": 32.2861,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f0": {
     "gap": 0.6959,
     "poke": 0.0025,
     "gapMu": -70.4692,
     "gapSd": 15.8426,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f1": {
     "gap": 0.3727,
     "poke": 0.0045,
     "gapMu": -53.4208,
     "gapSd": 16.627,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    }
   }
  },
  "comp": {
   "lr": {
    "left": {
     "n": 3,
     "sw": 0.9761,
     "sh": 1.0382,
     "dcx": -3.377,
     "dcy": 1.0649
    },
    "right": {
     "n": 3,
     "sw": 0.9756,
     "sh": 0.9727,
     "dcx": 0.0892,
     "dcy": 1.2388
    }
   },
   "tb": {
    "top": {
     "n": 3,
     "sw": 0.9829,
     "sh": 1.0194,
     "dcx": -3.9169,
     "dcy": -4.1644
    },
    "bottom": {
     "n": 3,
     "sw": 1.011,
     "sh": 0.9812,
     "dcx": 1.2778,
     "dcy": 1.9599
    }
   }
  },
  "layout": {
   "track": 0.1336,
   "sizeVar": 1.1,
   "baseVar": 0.4658,
   "rise": -0.1078,
   "rot": 0.02,
   "riseVar": 0.3,
   "riseCap": 0.45,
   "trackVar": 0.12,
   "indent": 0.6
  },
  "guard": {
   "minLen": 0.3
  },
  "shear": [
   -0.2188,
   0.0789
  ],
  "box": {
   "a": -0.0581,
   "b": 0.55,
   "sd": 0.12
  },
  "slant": [
   0.1961,
   0.0693
  ],
  "space": {
   "k": 0.2116
  },
  "gapCap": 0.22,
  "encCap": 0.15,
  "warp": {
   "mu": {
    "a": [
     1.9434,
     0.776,
     -0.2544,
     -8.1381,
     7.3491,
     -8.9721
    ],
    "b": [
     3.2443,
     -0.3885,
     -0.7969,
     -5.4944,
     -13.812,
     -12.9472
    ]
   },
   "sd": {
    "a": [
     2.0172,
     5.911,
     2.9818,
     19.608,
     14.6159,
     14.908
    ],
    "b": [
     7.7011,
     4.1232,
     4.7258,
     11.0325,
     21.9495,
     42.4
    ]
   }
  },
  "persona": "拿针管笔的设计师",
 },
 "zhixian_half": {
  "id": "zhixian_half",
  "name": "棒棒体（只学了一半）",
  "vary": 1,
  "loose": 1,
  "compK": 1,
  "contrast": -0.138,
  "repeat": 0,
  "latinC": 0.3,
  "pen": {
   "w": 0.0227,
   "blob": null,
   "wobble": 0,
   "speed": 1.7
  },
  "plan": {
   "eps": 0.09,
   "curve": 0.1051
  },
  "aspect": [
   1.1534,
   0.4064
  ],
  "stroke": {
   "h": {
    "e0": [
     -0.1494,
     0.15
    ],
    "e1": [
     -0.1576,
     0.1066
    ],
    "off": [
     25.3108
    ],
    "abs": [
     -0.3475,
     0.2008
    ],
    "snap": 0.1747,
    "within": 0.14
   },
   "v": {
    "e0": [
     -0.1596,
     0.1268
    ],
    "e1": [
     -0.1552,
     0.13
    ],
    "off": [
     18.2072
    ],
    "abs": [
     0.1628,
     0.085
    ],
    "snap": 0.8984,
    "within": 0.0765
   },
   "pie": {
    "e0": [
     0,
     0.05
    ],
    "e1": [
     -0.0323,
     0.02
    ],
    "off": [
     18
    ],
    "d": [
     0.124,
     0.14
    ]
   },
   "na": {
    "e0": [
     0,
     0.05
    ],
    "e1": [
     -0.0376,
     0.1439
    ],
    "off": [
     18
    ],
    "d": [
     -0.0375,
     0.14
    ]
   },
   "dot": {
    "e0": [
     0.0888,
     0.02
    ],
    "e1": [
     0,
     0.15
    ],
    "off": [
     18
    ],
    "d": [
     0.0549,
     0.24
    ]
   },
   "fold": {
    "e0": [
     0.0005,
     0.02
    ],
    "e1": [
     -0.0085,
     0.02
    ],
    "off": [
     7.9548
    ],
    "d": [
     -0.0483,
     0.14
    ]
   }
  },
  "hook": {
   "keep": 1,
   "len": 0.75,
   "square": 0.75
  },
  "junction": {
   "T": {
    "gap": 0.5556,
    "poke": 0.1111,
    "gapMu": -69.332,
    "gapSd": 31.5827,
    "pokeMu": 46.8584,
    "pokeSd": 8,
    "touchSd": 0
   },
   "L": {
    "gap": 0.3496,
    "poke": 0.181,
    "gapMu": -60.74,
    "gapSd": 31.5827,
    "pokeMu": 36.4111,
    "pokeSd": 8,
    "touchSd": 0
   },
   "by": {
    "h": {
     "gap": 0.3933,
     "poke": 0.0787,
     "gapMu": -60.74,
     "gapSd": 31.5827,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v": {
     "gap": 0.3296,
     "poke": 0.1548,
     "gapMu": -62.172,
     "gapSd": 31.5827,
     "pokeMu": 39.9308,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x": {
     "gap": 0.4407,
     "poke": 0.1548,
     "gapMu": -59.4947,
     "gapSd": 45,
     "pokeMu": 32.2861,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f": {
     "gap": 0.5667,
     "poke": 0.0562,
     "gapMu": -55.7035,
     "gapSd": 27.3557,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h0": {
     "gap": 0.1967,
     "poke": 0.0393,
     "gapMu": -60.74,
     "gapSd": 31.5827,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h1": {
     "gap": 0.1967,
     "poke": 0.0393,
     "gapMu": -60.74,
     "gapSd": 31.5827,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v0": {
     "gap": 0.0989,
     "poke": 0.2464,
     "gapMu": -62.172,
     "gapSd": 31.5827,
     "pokeMu": 53.1297,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v1": {
     "gap": 0.2989,
     "poke": 0.0464,
     "gapMu": -63.962,
     "gapSd": 31.5827,
     "pokeMu": 39.9308,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x0": {
     "gap": 0.3335,
     "poke": 0.176,
     "gapMu": -82.5139,
     "gapSd": 45,
     "pokeMu": 35.9292,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x1": {
     "gap": 0.2204,
     "poke": 0.0774,
     "gapMu": -59.4947,
     "gapSd": 45,
     "pokeMu": 32.2861,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f0": {
     "gap": 0.57,
     "poke": 0.0169,
     "gapMu": -50.6671,
     "gapSd": 27.3557,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f1": {
     "gap": 0.2833,
     "poke": 0.0281,
     "gapMu": -55.7035,
     "gapSd": 27.3557,
     "pokeMu": 29.3717,
     "pokeSd": 8,
     "touchSd": 0
    }
   }
  },
  "comp": {
   "lr": {
    "left": {
     "n": 2,
     "sw": 0.988,
     "sh": 1.0326,
     "dcx": -2.3525,
     "dcy": 0.1324
    },
    "right": {
     "n": 2,
     "sw": 0.9737,
     "sh": 0.9692,
     "dcx": 0.1264,
     "dcy": 1.6154
    }
   },
   "tb": {
    "top": {
     "n": 2,
     "sw": 0.9938,
     "sh": 0.988,
     "dcx": -2.3194,
     "dcy": -7.2546
    },
    "bottom": {
     "n": 2,
     "sw": 1.0079,
     "sh": 0.9625,
     "dcx": 0.6092,
     "dcy": 3.2477
    }
   }
  },
  "layout": {
   "track": 0.0897,
   "sizeVar": 1.1,
   "baseVar": 0.6898,
   "rise": -0.0803,
   "rot": 0.02,
   "riseVar": 0.3,
   "riseCap": 0.45,
   "trackVar": 0.12,
   "indent": 0.6
  },
  "guard": {
   "minLen": 0.3
  },
  "shear": [
   -0.2204,
   0.1069
  ],
  "box": {
   "a": -0.0038,
   "b": 0.55,
   "sd": 0.12
  },
  "slant": [
   0.2407,
   0.0781
  ],
  "space": {
   "k": 0.2905
  },
  "gapCap": 0.22,
  "encCap": 0.15,
  "warp": {
   "mu": {
    "a": [
     0.9737,
     1.9418,
     -0.6476,
     -2.638,
     4.4667,
     -4.9089
    ],
    "b": [
     5.6134,
     -0.7185,
     -0.2218,
     -6.9769,
     -17.3078,
     -25.487
    ]
   },
   "sd": {
    "a": [
     1.233,
     7.3229,
     0.918,
     9.5762,
     17.6882,
     13.3763
    ],
    "b": [
     6.5858,
     3.0194,
     6.4234,
     9.2889,
     24.3177,
     40.9538
    ]
   }
  },
  "persona": "拿针管笔的设计师",
 },
 "shougao": {
  "id": "shougao",
  "name": "吸管体",
  "vary": 0.55,
  "loose": 0.6,
  "compK": 1,
  "contrast": 0.1277,
  "repeat": 1,
  "latinC": 0.15,
  "pen": {
   "w": 0.0697,
   "blob": [
    0.16,
    0.14
   ],
   "wobble": 0.03,
   "speed": 0.85,
   "thinK": 0.028
  },
  "plan": {
   "eps": 0.05,
   "curve": 0.398
  },
  "aspect": [
   0.7832,
   0.1617
  ],
  "stroke": {
   "h": {
    "e0": [
     -0.1138,
     0.15
    ],
    "e1": [
     -0.1687,
     0.0658
    ],
    "off": [
     12.1275
    ],
    "abs": [
     -0.0322,
     0.01
    ],
    "snap": 1,
    "within": 0.01
   },
   "v": {
    "e0": [
     -0.18,
     0.0584
    ],
    "e1": [
     -0.18,
     0.1222
    ],
    "off": [
     12.0743
    ],
    "abs": [
     0.2716,
     0.01
    ],
    "snap": 0.7655,
    "within": 0.01
   },
   "pie": {
    "e0": [
     -0.1737,
     0.15
    ],
    "e1": [
     -0.1233,
     0.1328
    ],
    "off": [
     4
    ],
    "d": [
     0.0031,
     0.02
    ]
   },
   "na": {
    "e0": [
     -0.0347,
     0.15
    ],
    "e1": [
     -0.0511,
     0.0273
    ],
    "off": [
     4.6056
    ],
    "d": [
     -0.0744,
     0.0794
    ]
   },
   "dot": {
    "e0": [
     -0.18,
     0.02
    ],
    "e1": [
     -0.137,
     0.15
    ],
    "off": [
     23.6512
    ],
    "d": [
     -0.2,
     0.24
    ]
   },
   "fold": {
    "e0": [
     -0.18,
     0.082
    ],
    "e1": [
     -0.1402,
     0.0436
    ],
    "off": [
     4
    ],
    "d": [
     -0.0057,
     0.14
    ]
   }
  },
  "hook": {
   "keep": 1,
   "len": 1,
   "square": 0.2
  },
  "junction": {
   "T": {
    "gap": 0.5,
    "poke": 0,
    "gapMu": -117.2843,
    "gapSd": 21.781,
    "pokeMu": null,
    "pokeSd": 8,
    "touchSd": 0
   },
   "L": {
    "gap": 0.2556,
    "poke": 0.0067,
    "gapMu": -90.3706,
    "gapSd": 21.781,
    "pokeMu": 25,
    "pokeSd": 8,
    "touchSd": 0
   },
   "by": {
    "h": {
     "gap": 0.3194,
     "poke": 0.0083,
     "gapMu": -90.3706,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v": {
     "gap": 0.4917,
     "poke": 0.005,
     "gapMu": -101.6068,
     "gapSd": 11.5791,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x": {
     "gap": 0.2917,
     "poke": 0.005,
     "gapMu": -94.8562,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f": {
     "gap": 0.3917,
     "poke": 0.005,
     "gapMu": -86.8076,
     "gapSd": 13.2359,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h0": {
     "gap": 0.1198,
     "poke": 0.0031,
     "gapMu": -90.3706,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h1": {
     "gap": 0.1597,
     "poke": 0.0042,
     "gapMu": -90.3706,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v0": {
     "gap": 0.9,
     "poke": 0.0009,
     "gapMu": -130,
     "gapSd": 11.5791,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v1": {
     "gap": 0.2458,
     "poke": 0.0025,
     "gapMu": -101.6068,
     "gapSd": 11.5791,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x0": {
     "gap": 0,
     "poke": 0.0011,
     "gapMu": -130,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x1": {
     "gap": 0.1094,
     "poke": 0.0019,
     "gapMu": -94.8562,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f0": {
     "gap": 0.5738,
     "poke": 0.0011,
     "gapMu": -88.2442,
     "gapSd": 13.2359,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f1": {
     "gap": 0.1469,
     "poke": 0.0019,
     "gapMu": -86.8076,
     "gapSd": 13.2359,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    }
   }
  },
  "comp": {
   "lr": {
    "left": {
     "n": 3,
     "sw": 0.9803,
     "sh": 1.0059,
     "dcx": -2.8404,
     "dcy": 2.6603
    },
    "right": {
     "n": 3,
     "sw": 0.9909,
     "sh": 0.9979,
     "dcx": 1.5281,
     "dcy": -9.489
    }
   },
   "tb": {
    "top": {
     "n": 1,
     "sw": 0.9924,
     "sh": 1.0017,
     "dcx": 0.7793,
     "dcy": -2.2538
    },
    "bottom": {
     "n": 1,
     "sw": 1.0053,
     "sh": 0.988,
     "dcx": -2.1016,
     "dcy": 1.6854
    }
   }
  },
  "layout": {
   "track": 0.3385,
   "sizeVar": 1.0025,
   "baseVar": 0.323,
   "rise": -0.0001,
   "rot": 0.004,
   "riseVar": 0,
   "trackVar": 0.02,
   "indent": 0
  },
  "guard": {
   "minLen": 0.22
  },
  "shear": [
   0.0148,
   0.0752
  ],
  "box": {
   "a": -0.2101,
   "b": 0.55,
   "sd": 0.12
  },
  "slant": [
   0.0207,
   0.0441
  ],
  "space": {
   "k": 0.15
  },
  "gapCap": 0.22,
  "encCap": 0.15,
  "warp": {
   "mu": {
    "a": [
     -0.6758,
     4.7179,
     -0.8179,
     0.0832,
     2.6454,
     -0.7969
    ],
    "b": [
     2.4664,
     0.4785,
     -1.8852,
     -6.0937,
     -8.3559,
     -6.8748
    ]
   },
   "sd": {
    "a": [
     2.6639,
     16.2205,
     5.977,
     10.0794,
     11.6359,
     4.3601
    ],
    "b": [
     5.0222,
     4.6461,
     6.1001,
     15.2736,
     11.4331,
     10.0204
    ]
   }
  },
  "persona": "写价目牌的店员",
  "latinAspect": 0.78
 },
 "shougao_half": {
  "id": "shougao_half",
  "name": "吸管体（只学了一半）",
  "vary": 0.55,
  "loose": 0.6,
  "compK": 1,
  "contrast": 0.0913,
  "repeat": 1,
  "latinC": 0.15,
  "pen": {
   "w": 0.0783,
   "blob": [
    0.16,
    0.14
   ],
   "wobble": 0.03,
   "speed": 0.85,
   "thinK": 0.028
  },
  "plan": {
   "eps": 0.05,
   "curve": 0.4619
  },
  "aspect": [
   0.7335,
   0.2032
  ],
  "stroke": {
   "h": {
    "e0": [
     -0.1157,
     0.15
    ],
    "e1": [
     -0.1183,
     0.15
    ],
    "off": [
     11.7105
    ],
    "abs": [
     -0.0379,
     0.01
    ],
    "snap": 1,
    "within": 0.01
   },
   "v": {
    "e0": [
     -0.1761,
     0.0972
    ],
    "e1": [
     -0.18,
     0.15
    ],
    "off": [
     15.4551
    ],
    "abs": [
     0.1299,
     0.01
    ],
    "snap": 0.5503,
    "within": 0.01
   },
   "pie": {
    "e0": [
     -0.0088,
     0.02
    ],
    "e1": [
     0.04,
     0.15
    ],
    "off": [
     4
    ],
    "d": [
     -0.0403,
     0.02
    ]
   },
   "na": {
    "e0": [
     0,
     0.05
    ],
    "e1": [
     0.1076,
     0.15
    ],
    "off": [
     18
    ],
    "d": [
     -0.072,
     0.02
    ]
   },
   "dot": {
    "e0": [
     -0.18,
     0.145
    ],
    "e1": [
     -0.0513,
     0.15
    ],
    "off": [
     25.4486
    ],
    "d": [
     -0.2,
     0.02
    ]
   },
   "fold": {
    "e0": [
     -0.0135,
     0.1268
    ],
    "e1": [
     -0.1031,
     0.15
    ],
    "off": [
     4
    ],
    "d": [
     -0.0298,
     0.02
    ]
   }
  },
  "hook": {
   "keep": 1,
   "len": 1,
   "square": 0.2
  },
  "junction": {
   "T": {
    "gap": 0.5455,
    "poke": 0,
    "gapMu": -117.2843,
    "gapSd": 21.781,
    "pokeMu": null,
    "pokeSd": 8,
    "touchSd": 0
   },
   "L": {
    "gap": 0.3247,
    "poke": 0.0085,
    "gapMu": -90.3706,
    "gapSd": 21.781,
    "pokeMu": 25,
    "pokeSd": 8,
    "touchSd": 0
   },
   "by": {
    "h": {
     "gap": 0.4059,
     "poke": 0.0106,
     "gapMu": -90.3706,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v": {
     "gap": 0.5029,
     "poke": 0.0053,
     "gapMu": -101.6068,
     "gapSd": 11.5791,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x": {
     "gap": 0.3029,
     "poke": 0.0053,
     "gapMu": -94.8562,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f": {
     "gap": 0.5037,
     "poke": 0.0066,
     "gapMu": -86.8076,
     "gapSd": 13.2359,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h0": {
     "gap": 0.2029,
     "poke": 0.0053,
     "gapMu": -90.3706,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "h1": {
     "gap": 0.2029,
     "poke": 0.0053,
     "gapMu": -90.3706,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v0": {
     "gap": 0.9,
     "poke": 0.001,
     "gapMu": -130,
     "gapSd": 11.5791,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "v1": {
     "gap": 0.2515,
     "poke": 0.0026,
     "gapMu": -101.6068,
     "gapSd": 11.5791,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x0": {
     "gap": 0.2661,
     "poke": 0.0011,
     "gapMu": -126.984,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "x1": {
     "gap": 0.1136,
     "poke": 0.002,
     "gapMu": -94.8562,
     "gapSd": 21.781,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f0": {
     "gap": 0.9,
     "poke": 0.0017,
     "gapMu": -79.8096,
     "gapSd": 13.2359,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    },
    "f1": {
     "gap": 0.2518,
     "poke": 0.0033,
     "gapMu": -86.8076,
     "gapSd": 13.2359,
     "pokeMu": 25,
     "pokeSd": 8,
     "touchSd": 0
    }
   }
  },
  "comp": {
   "lr": {
    "left": {
     "n": 2,
     "sw": 0.9854,
     "sh": 1.0032,
     "dcx": -2.6911,
     "dcy": 1.9958
    },
    "right": {
     "n": 2,
     "sw": 0.9895,
     "sh": 0.9977,
     "dcx": -0.099,
     "dcy": -2.254
    }
   }
  },
  "layout": {
   "track": 0.3576,
   "sizeVar": 1.1,
   "baseVar": 0.2247,
   "rise": -0.0009,
   "rot": 0.004,
   "riseVar": 0,
   "trackVar": 0.02,
   "indent": 0
  },
  "guard": {
   "minLen": 0.22
  },
  "shear": [
   0.038,
   0.0772
  ],
  "box": {
   "a": -0.3236,
   "b": 0.55,
   "sd": 0.12
  },
  "slant": [
   -0.0079,
   0.0523
  ],
  "space": {
   "k": 0.168
  },
  "gapCap": 0.22,
  "encCap": 0.15,
  "warp": {
   "mu": {
    "a": [
     -1.4668,
     4.881,
     -2.033,
     -1.9897,
     0.9724,
     1.0347
    ],
    "b": [
     1.6296,
     -0.6832,
     0.5894,
     -2.6618,
     -1.4009,
     -6.267
    ]
   },
   "sd": {
    "a": [
     4.2417,
     21.3041,
     2.74,
     10.5864,
     10.5586,
     7.0061
    ],
    "b": [
     5.025,
     4.0209,
     6.8514,
     12.5408,
     5.1158,
     11.2938
    ]
   }
  },
  "persona": "写价目牌的店员",
  "latinAspect": 0.78,
 }
};
/* 同一把尺子量出来的特征（网页上那张表用） */
window.HAND_SUMMARY = {"zhixian":{"penRel":3.1,"curveKeep":16,"hAbs":-22.9,"shear":-12,"slant":9.2,"vAbs":3,"aspect":1.03,"boxB":-0.25,"boxRatio":0.97,"gapT":58,"gapMu":6,"pokeT":4,"ratioH":0.73,"ratioV":0.74,"gapH":0.27,"rise":-6.2,"n":7,"strokes":55,"read":91},"shougao":{"penRel":8.1,"curveKeep":40,"hAbs":-3.7,"shear":1.1,"slant":-1.4,"vAbs":5.5,"aspect":0.78,"boxB":0.31,"boxRatio":0.67,"gapT":50,"gapMu":11,"pokeT":0,"ratioH":0.75,"ratioV":0.56,"gapH":0.52,"rise":0,"n":6,"strokes":50,"read":93.7},"kid":{"penRel":6.9,"curveKeep":6,"hAbs":-10.6,"shear":0.3,"slant":0.1,"vAbs":-4.5,"aspect":1.07,"boxB":0.63,"boxRatio":1.09,"gapT":33,"gapMu":5,"pokeT":0,"ratioH":0.98,"ratioV":0.96,"gapH":0.25,"rise":-0.4,"n":83,"strokes":680,"read":95.8}};
/* 登记成「写字的人」：网站、插件里 writer="zhixian" / "shougao" 就是 TA 们 */
if (window.HandModel && window.Hand) window.HandModel.register(window.HAND_STYLES);

/* ---- renzhen-write.src.js ---- */
/* <renzhen-write>：让网页现场一笔一笔写字（认真体网页插件的运行部分；打包见 tools/build-downloads.mjs）
 *
 *   <script src="renzhen-write.js"></script>
 *   <renzhen-write writer="kid">今天也要好好喝水</renzhen-write>
 *
 * 属性
 *   writer  写字的人：kid（认真的小学生，默认）| sprout（刚学写字的小芽）
 *           | zhixian（拿针管笔的设计师 · 棒棒体）| shougao（写价目牌的店员 · 吸管体）——后两位是笔迹模型从参考图里学出来的
 *           （lefty、rush 两位旧的写字的人网站上已经不展示，写了也照常能用）
 *   hand    人格代码：认真体网站「复制链接」里 ?hand= 后面那一串（也写在存下来的字体 zip 的说明里）；有它就不看 writer
 *           rz1. 开头是调出来的笔迹人格，rz2. 开头是笔迹模型的一份风格（写 8 个字学出来的、或者从棒棒体/吸管体调出来的）
 *   size    字号（px），默认跟着元素的 font-size
 *   color   墨色，默认跟着元素的 color
 *   speed   写字速度，默认 1；2 就是快一倍
 *   width   一行最宽多少 px，默认是外面那个容器的宽度
 *   align   多行时怎么对齐：left | center | right
 *   lead    行距，字号的倍数，默认 1.4
 *   loop    写完以后过几秒，换一种写法再写一遍；不写就只写一次
 *   still   不放动画，直接画好
 *   seed    固定写法：同一个数字，每次写出来都一样；不写就每次打开都不一样
 * 换行：在文字里放 <br>。
 *
 * 汉字数据 renzhen-data.js 和这个文件放在同一个目录会自动加载；放在别处，就在引入插件之前设 window.RENZHEN_DATA_URL。
 *
 * JS 接口
 *   await Renzhen.ready()                         等汉字数据加载好
 *   Renzhen.svg('文字', { writer, hand, size, color, animate, loop })   →  SVG 字符串（animate: true 是会写字的 SVG）
 *   Renzhen.writers                               预设的写字的人
 */
(function () {
  'use strict';
  const H = window.Hand, P = window.Pen, I = window.Ink, X = window.RenzhenExport;
  const me = document.currentScript && document.currentScript.src;
  const base = me ? me.replace(/[^/?#]*([?#].*)?$/, '') : '';

  /* ---------- 汉字数据：第一次用到时再加载（约 1.9 MB） ---------- */
  let dataP = null;
  const take = p => H.addPack(p);
  (self.RENZHEN_PACKS || []).forEach(take);
  function ready() {
    if (H.count() > 9000) return Promise.resolve();
    if (!dataP) dataP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = self.RENZHEN_DATA_URL || base + 'renzhen-data.js';
      s.async = true;
      s.onload = () => res();
      s.onerror = () => { dataP = null; rej(new Error('renzhen-write：汉字数据没加载上（' + s.src + '）')); };
      document.head.appendChild(s);
    });
    return dataP;
  }

  /* ---------- 写字的人：预设，或者认真体网站给的人格代码 ---------- */
  const KEYS = ['slant', 'hTilt', 'vSlant', 'hLen', 'naLen', 'naFlat', 'hook', 'compGap', 'radical', 'aspect', 'flat', 'sizeVar', 'baseVar', 'track', 'overshoot', 'steady', 'weight', 'loose'];
  const RANGE = { slant: [-0.3, 0.3], hTilt: [-0.3, 0.15], vSlant: [-0.2, 0.2], hLen: [0.8, 1.2], naLen: [0.8, 1.9], naFlat: [0, 0.6], hook: [0.2, 2.2], compGap: [0.3, 1.8], radical: [-0.15, 0.2], aspect: [0.8, 1.2], flat: [0, 0.15], sizeVar: [0.3, 2.2], baseVar: [0.3, 2.2], track: [0.02, 0.35], overshoot: [-20, 30], steady: [0.4, 2.5], weight: [0.8, 1.3], loose: [0.6, 1.6] };
  const DOTS = ['dot', 'tick', 'dash'];
  const clamp = (v, r) => Math.max(r[0], Math.min(r[1], v));
  function decodeHand(code) {
    try {
      const m2 = /^rz2\.([A-Za-z0-9_-]{16,8000})$/.exec(String(code || '').trim());
      if (m2) {   // 笔迹模型的风格（model.js 的 pack / unpack）
        const HM = window.HandModel; if (!HM) return null;
        const bin2 = atob(m2[1].replace(/-/g, '+').replace(/_/g, '/'));
        const a2 = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin2, c => c.charCodeAt(0))));
        if (!Array.isArray(a2) || a2.length !== 4) return null;
        const st = HM.unpack(a2[3]); if (!st) return null;
        return { name: String(a2[0] || ''), c: clamp(+a2[1] || 1, [0.15, 1.35]), dna: HM.dnaOf(st, +a2[2]) };
      }
      const m = /^rz1\.([A-Za-z0-9_-]{8,600})$/.exec(String(code || '').trim()); if (!m) return null;
      const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
      const a = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
      if (!Array.isArray(a) || a.length !== 4 + KEYS.length) return null;
      const dna = { seed: (+a[2] >>> 0) || 7, dot: DOTS[a[3]] || 'tick' };
      KEYS.forEach((k, i) => { const v = +a[4 + i]; dna[k] = isFinite(v) ? clamp(v, RANGE[k]) : H.PERSONAS.kid.dna[k]; });
      return { name: String(a[0] || ''), c: clamp(+a[1] || 0.7, [0.1, 1.3]), dna };
    } catch (e) { return null; }
  }
  function writerOf(o) {
    if (o.hand) { const w = decodeHand(o.hand); if (w) return w; console.warn('renzhen-write：人格代码认不出来，先用「认真的小学生」'); }
    const p = H.PERSONAS[o.writer] || H.PERSONAS.kid;
    return { name: p.name, c: p.c, dna: p.dna };
  }

  /* ---------- 排版 ---------- */
  const penW = size => Math.min(9, 0.5 + 0.062 * size) * (size < 28 ? 0.8 + 0.2 * Math.max(0, size - 14) / 14 : 1);
  function compose(text, o) {
    const w = writerOf(o), size = o.size || 48;
    const seed = o.seed != null && o.seed !== '' ? (+o.seed >>> 0) || 1 : (Math.random() * 1e9) >>> 0;
    const lay = H.layout(text, { x: 0, y: 0, size, c: w.c, dna: w.dna, seed, weight: penW(size) / size, lead: o.lead || 1.4, maxWidth: o.width || 0, align: o.align, color: o.color || '#1d1b18', accent: o.accent || '#7fae3a', tidy: 3 });
    lay.dna = w.dna;
    const pad = Math.ceil(penW(size) + size * 0.08);
    const dx = pad - lay.bbox.x0, dy = pad - lay.bbox.y0;
    lay.strokes.forEach(s => { s.pts = s.pts.map(([x, y]) => [x + dx, y + dy]); });
    const W = Math.ceil(lay.bbox.x1 - lay.bbox.x0 + pad * 2), Hh = Math.ceil(lay.bbox.y1 - lay.bbox.y0 + pad * 2);
    const ops = I.hand(lay, { seed: seed % 997 + 3, wobble: 0.24, steady: w.dna.steady || 1 });
    return { W: Math.max(W, 1), H: Math.max(Hh, 1), ops, paper: o.paper || null, small: null, title: text.replace(/\s+/g, ' ').trim() };
  }

  /* ---------- 一笔一笔写（和认真体网站同一个节奏） ---------- */
  function player(ctx, ops, speed, onDone) {
    const tl = X.timeline(ops, { pxPerMs: 0.95 * (speed || 1), pauseK: 0.5 });
    const drawn = new Array(tl.items.length).fill(0);
    let next = 0, t0 = 0, raf = 0, stopped = false;
    const step = now => {
      if (stopped) return;
      if (!t0) t0 = now;
      const t = now - t0;
      for (let i = next; i < tl.items.length; i++) {
        const it = tl.items[i];
        if (t < it.t0) break;
        if (it.op.op !== 'stroke') { if (i === next) next++; continue; }
        const st = it.op.st, n = st.pts.length;
        const s = it.t1 > it.t0 ? (t - it.t0) / (it.t1 - it.t0) * st.total : st.total;
        let j = drawn[i]; while (j < n && st.pts[j][2] <= s) j++;
        if (t >= it.t1) j = n;
        if (j > drawn[i]) { P.draw(ctx, st, drawn[i], j); drawn[i] = j; }
        if (j >= n && i === next) next++;
      }
      if (next >= tl.items.length) { if (onDone) onDone(); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return { stop() { stopped = true; cancelAnimationFrame(raf); } };
  }

  /* ---------- <renzhen-write> ---------- */
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function textOf(el) {   // <br> 换行；别的空白合成一个空格（跟 HTML 一样）
    let out = '';
    el.childNodes.forEach(n => { if (n.nodeType === 3) out += n.data.replace(/\s+/g, ' '); else if (n.nodeName === 'BR') out += '\n'; else if (n.nodeType === 1) out += textOf(n); });
    return out;
  }
  class RenzhenWrite extends HTMLElement {
    static get observedAttributes() { return ['writer', 'hand', 'size', 'color', 'speed', 'width', 'align', 'lead', 'loop', 'still', 'seed']; }
    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>:host{display:inline-block;line-height:0;vertical-align:middle;max-width:100%}:host([hidden]){display:none}canvas{display:block;max-width:100%;height:auto}</style><canvas part="canvas"></canvas>';
      this.cv = root.querySelector('canvas');
      this.job = null; this.timer = 0; this.seen = false; this.gen = 0;
    }
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
      this.io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !this.seen) { this.seen = true; this.render(!this.hasAttribute('still') && !reduce()); } }), { threshold: 0.2 });
      this.io.observe(this);
      this.mo = new MutationObserver(() => this.refresh());
      this.mo.observe(this, { childList: true, characterData: true, subtree: true });
      if (!this.hasAttribute('width') && this.parentElement && window.ResizeObserver) {
        let last = 0;
        this.ro = new ResizeObserver(() => { const w = this.parentElement && this.parentElement.clientWidth; if (w && Math.abs(w - last) > 24) { const first = !last; last = w; if (!first && this.seen) this.render(false); } });
        this.ro.observe(this.parentElement);
      }
    }
    disconnectedCallback() { [this.io, this.mo, this.ro].forEach(o => o && o.disconnect()); this.stop(); }
    attributeChangedCallback() { this.refresh(); }
    refresh() { if (!this.seen) return; clearTimeout(this.rt); this.rt = setTimeout(() => this.render(false), 30); }
    stop() { if (this.job) this.job.stop(); this.job = null; clearTimeout(this.timer); }
    opts() {
      const cs = getComputedStyle(this), a = k => this.getAttribute(k);
      const parentW = this.parentElement ? this.parentElement.clientWidth : 0;
      return {
        writer: a('writer') || 'kid', hand: a('hand'),
        size: +a('size') || parseFloat(cs.fontSize) || 32,
        color: a('color') || cs.color || '#1d1b18',
        speed: +a('speed') || 1,
        width: +a('width') || parentW || 0,
        align: a('align') || undefined, lead: +a('lead') || 1.4,
        seed: a('seed')
      };
    }
    async render(animate) {
      const gen = ++this.gen;
      this.stop();
      const text = textOf(this).trim();
      this.setAttribute('aria-label', text.replace(/\s+/g, ' '));
      try { await ready(); } catch (e) { console.error(e); return; }
      if (gen !== this.gen) return;
      const sc = compose(text, this.opts()), dpr = Math.min(2, self.devicePixelRatio || 1), cv = this.cv;
      cv.width = Math.round(sc.W * dpr); cv.height = Math.round(sc.H * dpr);
      cv.style.width = sc.W + 'px'; cv.style.aspectRatio = sc.W + ' / ' + sc.H;
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, sc.W, sc.H);
      const loop = parseFloat(this.getAttribute('loop'));
      const again = () => { if (loop > 0 && gen === this.gen) this.timer = setTimeout(() => this.render(true), loop * 1000); };
      if (!animate) { I.drawAll(ctx, sc.ops); return; }
      this.job = player(ctx, sc.ops, +this.getAttribute('speed') || 1, again);
    }
    /* 从头再写一遍（换一种写法） */
    rewrite() { this.seen = true; this.render(!reduce()); }
  }
  if (!customElements.get('renzhen-write')) customElements.define('renzhen-write', RenzhenWrite);

  self.Renzhen = {
    version: '0.1',
    ready,
    writers: Object.keys(H.PERSONAS).map(id => ({ id, name: H.PERSONAS[id].name })),
    decodeHand,
    svg(text, o) {
      o = o || {};
      if (H.count() < 9000 && /[㐀-鿿]/.test(text)) console.warn('renzhen-write：汉字数据还没加载好，先 await Renzhen.ready()');
      const sc = compose(String(text), Object.assign({ size: 64 }, o));
      return X.svg(sc, { animate: !!o.animate, loop: o.loop !== false, pxPerMs: 0.95 * (o.speed || 1), pauseK: 0.5 });
    },
    _pack: take
  };
})();

})();
