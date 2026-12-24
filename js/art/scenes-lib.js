// 場景美術共用畫筆：色票、賽璐珞漸層、光暈、常用道具。只給 scenes*.js 使用。
export const K = '#1a1420';
let serial = 0;
const f1 = v => String(Math.abs(v) >= 90 ? Math.round(v) : +(+v).toFixed(1));
const tidy = d => d.replace(/-?\d+\.\d+/g, f1);
export const FONT = "'Noto Sans TC','PingFang TC','Microsoft JhengHei','Noto Sans CJK TC',sans-serif";
export const SERIF = "'Noto Serif TC','Songti TC','PMingLiU','Noto Serif CJK TC',serif";

export function pen(seed = 7) {
  const pre = 'sc' + (serial++).toString(36) + '-';
  const memo = {};
  let defs = '', n = 0, s = seed * 7919 + 13;
  const rnd = (a = 1, b) => { s = (s * 16807) % 2147483647; const v = s / 2147483647; return b === undefined ? v * a : a + v * (b - a); };
  const def = (key, make) => { if (!memo[key]) { memo[key] = pre + (n++).toString(36); defs += make(memo[key]); } return memo[key]; };
  const sw = w => w === undefined ? '' : w === 0 ? ' stroke="none"' : ` stroke-width="${w}"`;
  const a = {
    rnd, def,
    get defs() { return defs; },
    // 兩階賽璐珞：a 亮面、b 暗面，硬邊界；ang 角度、at 分界位置
    two(c1, c2, ang = 40, at = .6) {
      const t = ang * Math.PI / 180, x = Math.cos(t), y = Math.sin(t), ox = x < 0 ? 1 : 0, oy = y < 0 ? 1 : 0;
      return `url(#${def('t' + [c1, c2, ang, at], id => `<linearGradient id="${id}" x1="${ox}" y1="${oy}" x2="${f1(ox + x)}" y2="${f1(oy + y)}"><stop offset="${at}" stop-color="${c1}"/><stop offset="${at + .01}" stop-color="${c2}"/></linearGradient>`)})`;
    },
    // 三階：亮邊／本色／暗面
    three(c1, c2, c3, ang = 0, p = .22, q = .68) {
      const t = ang * Math.PI / 180;
      return `url(#${def('h' + [c1, c2, c3, ang, p, q], id => `<linearGradient id="${id}" x2="${f1(Math.cos(t))}" y2="${f1(Math.sin(t))}"><stop offset="${p}" stop-color="${c1}"/><stop offset="${p + .01}" stop-color="${c2}"/><stop offset="${q}" stop-color="${c2}"/><stop offset="${q + .01}" stop-color="${c3}"/></linearGradient>`)})`;
    },
    // 平滑線性漸層：stops=[[位置,色,透明度]...]
    lin(stops, x = 0, y = 1) {
      return `url(#${def('l' + JSON.stringify([stops, x, y]), id => `<linearGradient id="${id}" x2="${x}" y2="${y}">${stops.map(([o, c, p]) => `<stop offset="${o}" stop-color="${c}"${p === undefined ? '' : ` stop-opacity="${p}"`}/>`).join('')}</linearGradient>`)})`;
    },
    rad(stops, ex = '') {
      return `url(#${def('r' + JSON.stringify([stops, ex]), id => `<radialGradient id="${id}" ${ex}>${stops.map(([o, c, p]) => `<stop offset="${o}" stop-color="${c}"${p === undefined ? '' : ` stop-opacity="${p}"`}/>`).join('')}</radialGradient>`)})`;
    },
    glow(x, y, r, c, o = .6, ry = r, ex = '') {
      return `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(r)}" ry="${f1(ry)}" fill="${a.rad([[0, c, 1], [.22, c, .55], [.55, c, .16], [1, c, 0]])}" opacity="${o}" stroke="none"${ex}/>`;
    },
    clip(d) { return `clip-path="url(#${def('c' + d, id => `<clipPath id="${id}"><path d="${tidy(d)}"/></clipPath>`)})"`; },
    p: (d, f, w, ex = '') => `<path d="${tidy(d)}" fill="${f}"${sw(w)}${ex && ' ' + ex}/>`,
    // 稍微歪斜的手繪方塊
    r(x, y, w, h, f, k, j = 1.6) {
      const o = () => rnd(-j, j);
      return a.p(`M${x + o()} ${y + o()}L${x + w + o()} ${y + o()}L${x + w + o()} ${y + h + o()}L${x + o()} ${y + h + o()}Z`, f, k);
    },
    rr: (x, y, w, h, rx, f, k, ex = '') => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${rx}" fill="${f}"${sw(k)}${ex && ' ' + ex}/>`,
    c: (x, y, r, f, k) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${f}"${sw(k)}/>`,
    e: (x, y, rx, ry, f, k, ex = '') => `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${f}"${sw(k)}${ex && ' ' + ex}/>`,
    l: (d, c = K, w = 4, ex = '') => `<path d="${tidy(d)}" fill="none" stroke="${c}" stroke-width="${w}"${ex && ' ' + ex}/>`,
    // 有描邊的管狀線（藤條、鐵管、樹根）
    tube: (d, c, w, hi, o = 6) => a.l(d, K, w + o) + a.l(d, c, w) + (hi ? a.l(d, hi, Math.max(1.4, w * .3), `transform="translate(${f1(-w * .18)} ${f1(-w * .18)})"`) : ''),
    t: (x, y, size, str, f, ex = '') => `<text x="${f1(x)}" y="${f1(y)}" font-size="${size}" fill="${f}" stroke="none" text-anchor="middle" font-weight="900" font-family="${FONT}"${ex && ' ' + ex}>${str}</text>`,
    vt: (x, y, size, str, f, ex = '', gap = 1.12) => `<g fill="${f}" stroke="none" font-size="${size}" text-anchor="middle" font-weight="900" font-family="${FONT}" ${ex}>${[...str].map((ch, i) => `<text x="${f1(x)}" y="${f1(y + i * size * gap)}">${ch}</text>`).join('')}</g>`,
    g: (str, ex = '') => `<g${ex && ' ' + ex}>${str}</g>`,
    at: (x, y, sc, str, ex = '') => `<g transform="translate(${f1(x)} ${f1(y)})${sc !== 1 ? ` scale(${sc})` : ''}"${ex && ' ' + ex}>${str}</g>`,
  };

  // ── 道具 ──
  // 搪瓷燈罩鎢絲燈
  a.pendant = (x, top, y, s = 1, c1 = '#3f8f7a', c2 = '#1f5648', glow = '#ffb84d') => a.g(
    a.l(`M${x} ${top}L${x} ${y - 46 * s}`, K, 6 * s) +
    a.glow(x, y + 14 * s, 250 * s, glow, .8) +
    a.p(`M${x - 13 * s} ${y - 50 * s}h${26 * s}l${4 * s} ${20 * s}C${x + 60 * s} ${y - 22 * s} ${x + 88 * s} ${y - 2 * s} ${x + 96 * s} ${y + 16 * s}Q${x} ${y + 34 * s} ${x - 96 * s} ${y + 16 * s}C${x - 88 * s} ${y - 2 * s} ${x - 60 * s} ${y - 22 * s} ${x - 17 * s} ${y - 30 * s}Z`, a.two(c1, c2, 10, .62), 5) +
    a.l(`M${x - 74 * s} ${y + 1 * s}C${x - 58 * s} ${y - 14 * s} ${x - 40 * s} ${y - 20 * s} ${x - 22 * s} ${y - 23 * s}`, '#fff3dc', 4 * s, 'opacity=".65"') +
    a.e(x, y + 17 * s, 92 * s, 12 * s, '#fff0c0', 4) +
    a.c(x, y + 24 * s, 19 * s, '#fffbe8', 3) + a.glow(x, y + 24 * s, 80 * s, '#fff3c4', .95), 'class="lamp"');
  // 裸燈泡
  a.bulb = (x, y, s = 1, c = '#ffb84d') => a.g(
    a.glow(x, y + 12 * s, 105 * s, c, .75) + a.rr(x - 6 * s, y - 12 * s, 12 * s, 14 * s, 2, '#5b4a3c', 3) +
    a.p(`M${x - 6 * s} ${y + 2 * s}C${x - 20 * s} ${y + 16 * s} ${x - 12 * s} ${y + 32 * s} ${x} ${y + 32 * s}S${x + 20 * s} ${y + 16 * s} ${x + 6 * s} ${y + 2 * s}Z`, '#fff6d2', 3) +
    a.l(`M${x - 4 * s} ${y + 16 * s}l4 -5 4 5`, '#ff9a3d', 2.4) + a.glow(x, y + 16 * s, 40 * s, '#fff3c4', .8), 'class="lamp"');
  // 紅燈籠
  a.lantern = (x, y, s = 1, ch = '') => a.g(
    a.glow(x, y, 120 * s, '#ff5a3c', .7) + a.l(`M${x} ${y - 62 * s}V${y - 44 * s}`, K, 4 * s) +
    a.l(`M${x} ${y + 44 * s}v${34 * s}`, '#ffb84d', 5 * s) +
    a.e(x, y, 48 * s, 40 * s, a.rad([[0, '#ffd27a'], [.38, '#ff7a45'], [.72, '#e2333f'], [1, '#a81d35']], 'cy=".55"'), 4 * Math.max(.6, s)) +
    a.l(`M${x - 17 * s} ${y - 37 * s}q${-15 * s} ${37 * s} 0 ${74 * s}M${x + 17 * s} ${y - 37 * s}q${15 * s} ${37 * s} 0 ${74 * s}`, '#8f1730', 2.4 * s, 'opacity=".7"') +
    a.rr(x - 20 * s, y - 47 * s, 40 * s, 11 * s, 2, '#ffb84d', 3 * Math.max(.6, s)) + a.rr(x - 20 * s, y + 36 * s, 40 * s, 11 * s, 2, '#d98a2e', 3 * Math.max(.6, s)) +
    (ch ? a.t(x, y + 14 * s, f1(38 * s), ch, '#5c1020') : ''), 'class="lamp"');
  // 透視麻將桌：back y、寬、深；含牌牆、牌河、門前牌
  a.table = (cx, y, w, d, o = {}) => {
    const { felt = ['#23806a', '#15574a'], wood = ['#a8623a', '#6b3526'], legs = 'wood', leg = 200, back = .4, tile = '#1c6b57', cloth = '' } = o;
    const pt = (u, v, h = 0) => { const hw = w * (back + (.5 - back) * v); return [cx + (u - .5) * 2 * hw, y + d * v * (.86 + .14 * v) - h * (.8 + .2 * v)]; };
    const q = (u0, v0, u1, v1, h = 0) => `M${pt(u0, v0, h)}L${pt(u1, v0, h)}L${pt(u1, v1, h)}L${pt(u0, v1, h)}Z`;
    const bl = pt(0, 0), br = pt(1, 0), fl = pt(0, 1), fr = pt(1, 1), th = 26;
    let z = a.e(cx, y + d + leg * .86, w * .62, d * .42, '#0c0a18', 0, 'opacity=".45"');
    const lg = (x, yy, h, t) => a.p(`M${x - t} ${yy}h${2 * t}l${-t * .4} ${h}h${-t * 1.2}Z`, a.two(wood[0], wood[1], 0, .45));
    if (legs === 'wood') z += lg(bl[0] + 26, bl[1] + 20, d + leg * .55, 10) + lg(br[0] - 26, br[1] + 20, d + leg * .55, 10) + lg(fl[0] + 24, fl[1], leg, 15) + lg(fr[0] - 24, fr[1], leg, 15);
    if (legs === 'x') z += a.tube(`M${fl[0] + 40} ${fl[1]}L${fr[0] - 70} ${fr[1] + leg}M${fr[0] - 40} ${fr[1]}L${fl[0] + 70} ${fl[1] + leg}`, wood[1], 11, wood[0]);
    if (legs === 'carved') z += lg(bl[0] + 30, bl[1] + 20, d + leg * .5, 12) + lg(br[0] - 30, br[1] + 20, d + leg * .5, 12) +
      a.p(`M${fl[0] + 6} ${fl[1] + 14}h${w - 12}v18q-30 6 -40 34q-10 30 -4 ${leg - 78}q2 22 24 30h-52q4 -60 -8 -${leg - 78}q-10 -34 -60 -34h-${w - 268}q-50 0 -60 34q-12 60 -8 ${leg - 78}h-52q22 -8 24 -30q6 -${leg - 112} -4 -${leg - 78}q-10 -28 -28 -34Z`, a.two(wood[0], wood[1], 90, .3)) +
      a.l(`M${cx - 80} ${fl[1] + 36}h52v14h-30v-6M${cx + 80} ${fl[1] + 36}h-52v14h30v-6M${cx - 12} ${fl[1] + 43}h24`, '#e8a850', 4, 'opacity=".75"');
    z += a.p(`M${fl}L${fr}L${fr[0]} ${fr[1] + th}L${fl[0]} ${fl[1] + th}Z`, a.two(wood[0], wood[1], 0, .6), 5) + a.p(q(0, 0, 1, 1), wood[0], 5) +
      a.l(`M${bl[0] + 6} ${bl[1] + 5}L${fl[0] + 8} ${fl[1] - 3}`, '#ffd89a', 3, 'opacity=".6"') + a.p(q(.045, .055, .955, .945), felt[0], 3.4) + a.p(`M${pt(.955, .055)}L${pt(.955, .945)}L${pt(.045, .945)}Q${pt(.72, .8)} ${pt(.955, .055)}Z`, felt[1], 0) + cloth;
    z += a.glow(...pt(.45, .42), w * .3, '#ffe3a0', .45, d * .36);
    // 牌牆：長條方塊＋一次畫完分隔線
    const wall = (u0, v0, u1, v1, h, n, vert, top, face) => {
      let s = a.p(`M${pt(u0, v1, h)}L${pt(u1, v1, h)}L${pt(u1, v1)}L${pt(u0, v1)}Z`, face, 2.4) + a.p(q(u0, v0, u1, v1, h), top, 2.4), m = '';
      for (let i = 1; i < n; i++) { const t = i / n; if (vert) { const v = v0 + (v1 - v0) * t; m += `M${pt(u0, v, h)}L${pt(u1, v, h)}`; } else { const u = u0 + (u1 - u0) * t; m += `M${pt(u, v0, h)}L${pt(u, v1, h)}L${pt(u, v1)}`; } }
      return s + a.l(m, K, 1.6);
    };
    const iv = '#fff3dc', ivs = '#dcc39e';
    z += wall(.24, .115, .76, .15, 25, 15, 0, ivs, tile);
    z += wall(.24, .22, .72, .275, 20, 12, 0, tile, iv) + wall(.17, .25, .21, .78, 20, 10, 1, tile, iv) + wall(.79, .25, .83, .78, 20, 10, 1, tile, iv);
    z += wall(.075, .2, .1, .8, 27, 13, 1, iv, iv) + wall(.9, .2, .925, .8, 27, 13, 1, iv, iv);
    let ds = '', dt = '', mk = '', mr = '';
    for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) {
      if (j === 1 && i > 1 && i < 5) continue; if (rnd() < .16) continue;
      const u = .29 + i * .061 + rnd(-.006, .006), v = .36 + j * .115 + rnd(-.008, .008);
      ds += q(u, v, u + .05, v + .09); dt += q(u, v, u + .05, v + .09, 6);
      const m = pt(u + .025, v + .047, 6); const s = `M${m[0] - 4} ${m[1]}h8`; if (rnd() < .5) mk += s; else mr += s;
    }
    z += a.p(ds, tile, 2) + a.p(dt, iv, 1.8) + a.l(mk, '#1c6b57', 5) + a.l(mr, '#d8343f', 5);
    z += wall(.24, .7, .76, .755, 20, 12, 0, tile, iv);
    // 我方立牌：牌面朝鏡頭
    const hh = 34, L = pt(.2, .9), R = pt(.8, .9); let sep = '', g1 = '', g2 = '';
    for (let i = 0; i < 16; i++) { const x = L[0] + (R[0] - L[0]) * (i + .5) / 16; if (i) sep += `M${L[0] + (R[0] - L[0]) * i / 16} ${L[1] - hh}v${hh}`; (i % 3 ? g1 : g2); const s = `M${x} ${L[1] - hh * .7}v${hh * .38}`; if (i % 4 === 1 || i > 13) g2 += s; else g1 += s; }
    z += a.p(`M${L[0]} ${L[1] - hh}l5 -9H${R[0] - 5}L${R[0]} ${L[1] - hh}Z`, ivs, 2.4) + a.r(L[0], L[1] - hh, R[0] - L[0], hh, iv, 2.6, 0) + a.l(sep, K, 1.6) + a.l(g1, '#1c6b57', 5.5) + a.l(g2, '#d8343f', 5.5);
    return z;
  };
  // 茶杯
  a.cup = (x, y, s = 1, c = '#e9f2e6') => a.p(`M${x - 15 * s} ${y - 20 * s}h${30 * s}l${-4 * s} ${22 * s}q${-11 * s} ${6 * s} ${-22 * s} 0Z`, a.two(c, '#9fb8b0', 0, .6), 3 * s) + a.e(x, y - 20 * s, 15 * s, 5 * s, '#c9772e', 2.6 * s);
  // 盆栽
  a.pot = (x, y, s, c = '#c0623c', leaf = '#2f7a56', dark = '#1c4d42') => {
    let z = '';
    for (let i = 0; i < 9; i++) { const t = (i - 4) / 4, h = (92 - Math.abs(t) * 34 + rnd(12)) * s, x2 = x + t * 62 * s, y2 = y - 48 * s - h * .8; z += a.p(`M${x + t * 8 * s} ${y - 46 * s}Q${x + t * 18 * s} ${y2 - 4 * s} ${x2} ${y2}Q${x2 - 2 * s} ${y2 + 32 * s} ${x + t * 8 * s + 6 * s} ${y - 46 * s}Z`, i % 2 ? leaf : dark, 3 * s); }
    return z + a.p(`M${x - 30 * s} ${y - 48 * s}h${60 * s}l${-8 * s} ${48 * s}h${-44 * s}Z`, a.two(c, '#7a3528', 0, .55), 3.6 * s) + a.r(x - 34 * s, y - 56 * s, 68 * s, 13 * s, a.two(c, '#8a3d2c', 0, .6), 3.4 * s, .5);
  };
  // 塑膠圓凳
  a.stool = (x, y, s = 1, c = '#e2414e', d = '#8f1f38') => a.p(`M${x - 38 * s} ${y + 8 * s}l${-13 * s} ${92 * s}h${18 * s}l${12 * s} ${-60 * s}h${42 * s}l${12 * s} ${60 * s}h${18 * s}l${-13 * s} ${-92 * s}Z`, a.two(c, d, 0, .55), 4 * s) + a.e(x, y + 4 * s, 45 * s, 15 * s, d, 4 * s) + a.e(x, y - 3 * s, 45 * s, 15 * s, a.two(c, d, 25, .8), 4 * s) + a.e(x, y - 3 * s, 11 * s, 3.4 * s, K, 0);
  // 坐著的貓（背影／側臉）
  a.cat = (x, y, s = 1, c = '#3a2f45', d = '#241c30', rim = '#ffb84d') => a.at(x, y, s,
    a.l('M34 -8q44 4 40 -30q-2 -16 10 -20', K, 17) + a.l('M34 -8q44 4 40 -30q-2 -16 10 -20', c, 10) +
    a.p('M-34 0q-10 -58 14 -82q-10 -22 -6 -48l17 14q12 -5 24 0l16 -15q6 26 -5 48q26 30 18 83Z', a.two(c, d, 0, .55), 4) +
    a.l('M-30 -8q-6 -50 14 -74q-9 -18 -8 -36', rim, 3.4, 'opacity=".9"') + a.l('M-10 -96q4 4 8 0M8 -96q4 4 8 0', '#ffd98a', 3) + a.p('M1 -88l5 0l-2.5 4Z', '#ff8a8a', 0) + a.l('M-12 0q2 -18 -2 -30M14 0q-2 -18 2 -30', K, 2.6));
  // 整張畫面的暗部：四角與下方
  a.shade = (c = '#0d0b18', o = .75) => a.rr(0, 0, 900, 1600, 0, a.lin([[0, c, .2], [.1, c, 0], [.56, c, 0], [.8, c, o * .7], [1, c, o]]), 0) +
    a.rr(0, 0, 900, 1600, 0, a.lin([[0, c, .42], [.17, c, 0], [.83, c, 0], [1, c, .42]], 1, 0), 0);
  return a;
}

export const wrap = (a, body, vb = '0 0 900 1600', par = 'xMidYMid slice', cls = 'scene', tf = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="${vb}" preserveAspectRatio="${par}" aria-hidden="true"><defs>${a.defs}</defs><g stroke="${K}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"${tf}>${body}</g></svg>`;
