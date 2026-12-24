// 《聽牌夜》牌面、牌背、徽章、骰子。全部為程式向量圖，不用漸層／filter／clipPath，
// 所以輸出沒有任何 id，可在同一頁重複呼叫；只有 sprite() 會產生 id="mjt-0..41"。
import { GLYPHS } from './tiles-glyphs.js';
import { nameOf } from '../tiles.js';
export { icon, ICON_NAMES } from './tiles-icons.js';

const LINE = '#1a1420', IVORY = '#fdf6e4', INK = '#17224f', RED = '#cb1b2c', GREEN = '#0b7a46', BLUE = '#1a4da6';
const n = v => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
const SVG = (vb, body, { w, cls = '', label = '', style = '' } = {}) => {
  const [, , vw, vh] = vb.split(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${w ? ` width="${w}" height="${n(w * vh / vw)}"` : ''}${cls ? ` class="${cls}"` : ''}${style ? ` style="${style}"` : ''}${label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"'}>${body}</svg>`;
};
/** 把字形塞進方框（置中、可壓扁），bold 為描邊加粗（字形座標單位） */
const glyph = (ch, x, y, w, h, fill, bold = 0) => {
  const [gw, gh, d] = GLYPHS[ch];
  const s2 = v => String(Math.round(v * 1000) / 1000).replace(/^0/, '');
  return `<path transform="translate(${n(x)} ${n(y)})scale(${s2(w / gw)} ${s2(h / gh)})" fill="${fill}"${bold ? ` stroke="${fill}" stroke-width="${bold}" stroke-linejoin="round"` : ''} d="${d}"/>`;
};
const line = (d, c, w, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const shape = (d, c, w = 1.4, o = LINE) => `<path d="${d}" fill="${c}"${w ? ` stroke="${o}" stroke-width="${w}" stroke-linejoin="round"` : ''}/>`;
/** 一次畫多個圓點：零長度線段＋圓頭，極省字元 */
const dots = (pts, c, d) => line(pts.map(([x, y]) => `M${n(x)} ${n(y)}h.01`).join(''), c, n(d));

/* ───────── 牌身 ───────── */
const BODY = `<rect x="1" y="1" width="58" height="78" rx="8" fill="var(--tb,#17795a)"/><path d="M2 75.3h56a8 8 0 0 1-7 3.7H9a8 8 0 0 1-7-3.7z" opacity=".3"/><rect x="1" y="1" width="58" height="73" rx="8" fill="#d3bd90"/><rect x="1" y="1" width="58" height="69.5" rx="8" fill="#f1e4c6"/><rect x="2.5" y="2" width="55" height="66.5" rx="6.5" fill="${IVORY}"/><path d="M4 11V9.5A6 6 0 0 1 10 3.5h40" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`.replace(/(\.\d)00/g, '$1');
const EDGE = `<rect x="1" y="1" width="58" height="78" rx="8" fill="none" stroke="${LINE}" stroke-width="1.7"/>`.replace('700', '7');

/* ───────── 萬 ───────── */
const NUM = '一二三四五六七八九';
// 各數字的顯示框 [x,y,w,h]，刻意壓寬以便在小尺寸辨識
const NBOX = [[7, 15, 46, 8], [7.5, 8, 45, 22], [7, 5.5, 46, 26], [9, 7, 42, 24], [7, 5.5, 46, 26], [7, 5, 46, 27], [7, 5, 46, 27], [6, 6, 48, 25], [7, 5, 46, 27]];
const wan = i => glyph(NUM[i], ...NBOX[i], INK, [4, 11, 11, 7, 10, 9, 11, 8, 8][i]) + glyph('萬', 9.5, 35, 41, 32, RED, 2.5);

/* ───────── 筒 ───────── */
const X2 = [19, 41], X3 = [12.4, 30, 47.6];
const grid = (xs, ys) => ys.flatMap(y => xs.map(x => [x, y]));
const PIN = [null,
  [30, [[BLUE, [[30, 18.7]]], [GREEN, [[30, 52.3]]]]],
  [21, [[BLUE, [[15.5, 14.8]]], [RED, [[30, 35.5]]], [GREEN, [[44.5, 56.2]]]]],
  [23, [[BLUE, [[16.5, 17], [43.5, 54]]], [GREEN, [[43.5, 17], [16.5, 54]]]]],
  [20.5, [[BLUE, [[14.8, 15], [45.2, 56]]], [RED, [[30, 35.5]]], [GREEN, [[45.2, 15], [14.8, 56]]]]],
  [18, [[GREEN, grid(X2, [13.5])], [RED, grid(X2, [38.5, 57.5])]]],
  [17, [[GREEN, [[12.6, 11.8], [30, 17.6], [47.4, 23.4]]], [RED, grid(X2, [41, 58.5])]]],
  [15, [[BLUE, grid([19.5, 40.5], [11.7, 27.6, 43.5, 59.4])]]],
  [16.4, [[GREEN, grid(X3, [13])], [RED, grid(X3, [35.5])], [BLUE, grid(X3, [58])]]]];
const ring = (pts, c, d) => dots(pts, c, d) + dots(pts, IVORY, d * .7) + dots(pts, c, d * .46) + (d > 19 ? dots(pts, IVORY, d * .16) : '');
const pol = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
const around = (cx, cy, r, k, off = 0) => Array.from({ length: k }, (_, i) => pol(cx, cy, r, off + i * 2 * Math.PI / k));
const pin = i => {
  if (i) return PIN[i][1].map(([c, p]) => ring(p, c, PIN[i][0])).join('');
  const c = [[30, 35.5]];
  return dots(c, GREEN, 51) + dots(c, IVORY, 43.5) + dots(around(30, 35.5, 17.4, 12), BLUE, 6.4) + dots(c, RED, 26) + dots(c, IVORY, 20)
    + dots(around(30, 35.5, 5.6, 6, .52), RED, 6) + dots(c, IVORY, 4.5);
};

/* ───────── 條 ───────── */
/** 一支兩節的竹子：[cx,cy,w,h,傾斜弧度]，兩端與中央有凸出的竹節 */
const stick = ([cx, cy, w, h, t = 0]) => {
  const a = w / 2, b = w * .4, H = h / 2, c = Math.min(2, h * .09), co = Math.cos(t), si = Math.sin(t);
  const q = (x, y) => `${n(cx + x * co - y * si)} ${n(cy + x * si + y * co)}`;
  // 右側輪廓（由上而下）；左側以 180 度旋轉重用
  const R = [[a - .8, -H], [a, -H + .8], [a, -H + c], [b, -H + 2 * c], [b, -1.6 * c], [a, -.5 * c], [a, .5 * c], [b, 1.6 * c], [b, H - 2 * c], [a, H - c], [a, H - .8], [a - .8, H]];
  return ['M' + R.concat(R.map(([x, y]) => [-x, -y])).map(v => q(...v)).join('L') + 'z',
    `M${q(-w * .13, -H + 2.5 * c)}L${q(-w * .13, -2.2 * c)}M${q(-w * .13, 2.2 * c)}L${q(-w * .13, H - 2.5 * c)}`];
};
const sticks = (list, c) => { const r = list.map(stick); return shape(r.map(x => x[0]).join(''), c, .9, c) + line(r.map(x => x[1]).join(''), '#fffdf2', n(list[0][2] * .13)); };
const sg = (xs, ys, w, h) => grid(xs, ys).map(p => [...p, w, h]);
const SOU = [null,
  [[BLUE, [[30, 19.3, 16, 29.5]]], [GREEN, [[30, 51.7, 16, 29.5]]]],
  [[BLUE, [[30, 19.3, 15, 29.5]]], [GREEN, sg([16.5, 43.5], [51.7], 15, 29.5)]],
  [[GREEN, [[17, 19.3, 15, 29.5], [43, 51.7, 15, 29.5]]], [BLUE, [[43, 19.3, 15, 29.5], [17, 51.7, 15, 29.5]]]],
  [[GREEN, [[12.5, 19.3, 13, 29.5], [47.5, 51.7, 13, 29.5]]], [BLUE, [[47.5, 19.3, 13, 29.5], [12.5, 51.7, 13, 29.5]]], [RED, [[30, 35.5, 13, 31]]]],
  [[GREEN, sg(X3, [19.3], 13, 29.5)], [BLUE, sg(X3, [51.7], 13, 29.5)]],
  [[RED, [[30, 13.3, 12, 18.6]]], [GREEN, sg(X3, [36], 12, 18.6)], [BLUE, sg(X3, [57.5], 12, 18.6)]],
  [[GREEN, [[8.6, 19.5, 8.6, 30], [51.4, 19.5, 8.6, 30], [22.6, 19.5, 7.8, 28, -.4], [37.4, 19.5, 7.8, 28, .4]]],
    [BLUE, [[8.6, 51.5, 8.6, 30], [51.4, 51.5, 8.6, 30], [22.6, 51.5, 7.8, 28, .4], [37.4, 51.5, 7.8, 28, -.4]]]],
  [[GREEN, sg([12.4], [14, 35.5, 57], 12, 18.6)], [RED, sg([30], [14, 35.5, 57], 12, 18.6)], [BLUE, sg([47.6], [14, 35.5, 57], 12, 18.6)]]];
// 一條：長尾小山雀，回頭站在竹枝上
const BIRD = line('M7 53.5C18 50 28 51 40 55', '#7a4a21', 4)
  + shape('M30 40C36 46 43 56 46 67.5L52 66C54 55 46 41 37 33z', BLUE) + shape('M34 38C42 44 51 53 55.5 62L56 53C52 43 45 35 38 30z', RED)
  + shape('M17 15C24 20 24 25 31 24C41 23 46 30 42 38C38 47 26 51 18 46C10 41 11 33 13 27C10 24 9 20 9.5 17C11 13 14 13 17 15z', GREEN)
  + shape('M13.5 28C18 32 22 34 22 40C22 44 20 46 18 46C10 41 11 33 13.5 28z', '#f7c65a', 0)
  + shape('M22 32C29 27 38 27 47 34C43 42 32 45 25 40C22 38 21 35 22 32z', BLUE) + line('M28 37C32 38 37 37 40 35M28 32.5C32 32 36 32 39 32.5', '#9fd0ff', 1.8)
  + shape('M14 13C11 9 12 5 16 3.5C16 6 18 7 20 5C22 8 21 12 18.5 14.5z', RED)
  + shape('M9.5 9.5a9 9 0 1 1 1 14.5a9 9 0 0 1-1-14.5z', GREEN) + shape('M7.8 14L2.8 18.5L8.5 20z', '#f5a623')
  + dots([[13.5, 16.5]], '#fff', 6.4) + dots([[13, 16.5]], LINE, 3.4)
  + line('M21 47L20 52M28 47.5V52', '#d9791b', 2.2);
const sou = i => i ? SOU[i].map(([c, l]) => sticks(l, c)).join('') : `<g transform="translate(2 1.8)scale(.94)">${BIRD}</g>`;

/* ───────── 字牌 ───────── */
const HONOR = [['東', INK], ['南', INK], ['西', INK], ['北', INK], ['中', RED], ['發', GREEN]];
const WHITE = `<rect x="9" y="9" width="42" height="53" rx="5" fill="none" stroke="${BLUE}" stroke-width="5"/><rect x="15.5" y="15.5" width="29" height="40" rx="2" fill="none" stroke="${BLUE}" stroke-width="1.7"/>` + dots([[19.5, 19.5], [40.5, 19.5], [19.5, 51.5], [40.5, 51.5]], BLUE, 3);
const honor = i => i === 6 ? WHITE : glyph(HONOR[i][0], i === 4 ? 9.5 : 6.5, i === 4 ? 5 : 8, i === 4 ? 41 : 47, i === 4 ? 61 : 55, HONOR[i][1], 4);

/* ───────── 花牌 ───────── */
const panel = c => `<rect x="4" y="4" width="52" height="62.5" rx="5" fill="${c}"/>`;
const mirror = s => s + `<g transform="matrix(-1 0 0 1 60 0)">${s}</g>`;
const rays = (cx, cy, r0, r1, k, off = 0) => Array.from({ length: k }, (_, i) => { const a = off + i * 2 * Math.PI / k, [x, y] = pol(cx, cy, r0, a), [u, v] = pol(cx, cy, r1, a); return `M${n(x)} ${n(y)}L${n(u)} ${n(v)}`; }).join('');
const plum = (x, y, s, off = -1.57) => { const p = around(x, y, s * .56, 5, off); return dots(p, LINE, s * .86 + 2.4) + dots(p, '#e8354a', s * .86) + dots([[x, y]], '#ffd7d2', s * .6) + dots([[x, y]], '#ffc233', s * .32); };
const FLOWERS = [
  () => panel('#ffdfe4')
    + mirror(shape('M29.5 46C26 32 8 26 6.5 36C5.5 46 18 51 29.5 48z', '#ff7a3d') + shape('M29.5 48C18 49 10 55 15 61.5C20 67 28 60 29.5 50z', '#ffc233') + dots([[14.5, 38]], '#fff3dc', 6) + dots([[19, 57]], '#e8354a', 4.5) + line('M30 42C28 36 27 34 24 32', LINE, 1.6))
    + line('M30 42V58', LINE, 4.4),
  () => panel('#cfeee2') + `<g transform="rotate(-14 30 46)">` + shape('M5.5 37H54.5A24.5 24.5 0 0 1 5.5 37z', '#12824a', 1.6) + shape('M10 37H50A20 20 0 0 1 10 37z', '#d8f2b8', 0) + shape('M13 37H47A17 17 0 0 1 13 37z', '#ec3347', 0)
    + line('M21 41.5l.8 1.5M30 41v1.8M39 41.5l-.8 1.5M26 47.5l.5 1.5M34 47.5l-.5 1.5', LINE, 2.4) + '</g>',
  () => panel('#ffe2ae') + dots([[42, 40]], '#fff6d6', 27) + line('M30 55L25 66', '#8c3a12', 3)
    + `<g transform="translate(31 46)rotate(14)">` + shape('M0-20L4-11L9-13L8-4L15-10L16-6L22-6L17 1L19 4L8 9L9 13L0 11L-9 13L-8 9L-19 4L-17 1L-22-6L-16-6L-15-10L-8-4L-9-13L-4-11z', '#e2531b') + line('M0 11V-11M0 7L-13-2M0 7L13-2', '#ffb35c', 1.7) + '</g>',
  () => panel('#cfe2f8') + line('M31 33C27 29 34 26 30 21M40 34C36 30 43 27 39 22', '#fff', 3) + dots([[17, 43], [43, 43]], LINE, 16) + dots([[17, 43], [43, 43]], '#ff8fa0', 13.4) + dots([[30, 41]], LINE, 18) + dots([[30, 41]], '#fff', 15.4)
    + shape('M6 45H54C54 57 45 64.5 30 64.5S6 57 6 45z', BLUE, 1.6) + line('M8 47.5H52', '#fff', 2.4) + line('M13 54l4 4 4-4 4 4 5-4 5 4 4-4 4 4 4-4', '#a9d2ff', 2),
  () => line('M8 66C16 56 22 52 30 50C40 47 46 40 52 27M30 50C34 56 40 59 50 60', LINE, 6) + line('M8 66C16 56 22 52 30 50C40 47 46 40 52 27M30 50C34 56 40 59 50 60', '#8a5330', 3.4)
    + plum(19, 43.5, 12.5) + plum(42.5, 37, 13.5, -1.2) + plum(37, 58, 10),
  () => line('M30 66C26 52 18 42 6 38M31 66C38 54 46 50 55 51M29 66C22 60 14 57 6 58', LINE, 5.6) + line('M30 66C26 52 18 42 6 38M31 66C38 54 46 50 55 51M29 66C22 60 14 57 6 58', '#2f9a4e', 3.2) + line('M30 65C31 58 34 52 38 45', GREEN, 2.6)
    + `<g transform="translate(3 3.5)">${shape('M35 38C29 31 31 24 36 21C41 25 42 32 37 38z', '#a45be0') + shape('M35 39C26 40 21 35 20 30C27 28 34 31 36 38z', '#a45be0') + shape('M37 38C39 30 46 27 53 29C52 36 46 40 38 40z', '#a45be0') + shape('M35 39C27 42 25 47 27 52C34 51 38 46 37 40z', '#c78cf5') + shape('M37 39C36 47 41 52 47 52C49 45 44 40 37 39z', '#c78cf5') + dots([[36.5, 39]], '#ffc233', 6)}</g>`,
  () => [[34, 8, 31, '#25a05a'], [48, 10, 26, '#148048']].map(([x, w, y, c]) => [y, y + (66 - y) / 3, y + (66 - y) * 2 / 3].map(v => { const h = (66 - y) / 3 - 2.2, a = w / 2; return shape(`M${n(x - a)} ${n(v)}Q${x} ${n(v - 1.6)} ${n(x + a)} ${n(v)}L${n(x + a - .9)} ${n(v + h / 2)}L${n(x + a)} ${n(v + h)}Q${x} ${n(v + h + 1.6)} ${n(x - a)} ${n(v + h)}L${n(x - a + .9)} ${n(v + h / 2)}z`, c); }).join('')).join('') + line('M46 29v6M46 42v6.5M46 55.5v6M32.5 34v5M32.5 45.5v5M32.5 57v5', '#a8e6a1', 1.8)
    + shape('M34 44C27 34 17 32 6 35C13 43 24 47 34 44z', '#2fae62') + shape('M34 47C24 44 13 48 7 57C18 59 29 56 34 47z', '#148048') + shape('M34 49C28 53 22 60 22 66C29 65 35 58 34 49z', '#2fae62'),
  () => shape('M25 55C17 45 10 44 5 45C6 54 14 60 26 59zM27 58C18 54 10 57 6 62C14 67 22 66 29 62z', '#2f9a4e')
    + line(rays(35, 47, 9, 14.6, 13), LINE, 8.4) + line(rays(35, 47, 9, 14.6, 13), '#ffb01f', 6) + line(rays(35, 47, 4.5, 8.8, 8, .2), LINE, 7.2) + line(rays(35, 47, 4.5, 8.8, 8, .2), '#ffd95a', 5) + dots([[35, 47]], '#e2641b', 7.4),
];
const FCH = '春夏秋冬梅蘭竹菊', FCOL = [RED, GREEN, '#a83a08', BLUE, RED, '#6b2fb0', GREEN, '#a83a08'];
const flower = i => FLOWERS[i]() + glyph(FCH[i], 5, 5, 25, 24, FCOL[i], 5) + glyph(String(i % 4 + 1), i % 4 ? 43 : 44, 6, i % 4 ? 10 : 8, 14, FCOL[i]);

const art = k => (k < 9 ? wan(k) : k < 18 ? pin(k - 9) : k < 27 ? sou(k - 18) : k < 34 ? honor(k - 27) : flower(k - 34)).replace(/(\.\d*?)0+(?=[^\d.])/g, (m, a) => a === '.' ? '' : a);

/* ───────── 牌背 ───────── */
const BK = {
  jade: ['翡翠綠', '#17795a', '#7fd6a8', c => line('M30 14L46 35.5L30 57L14 35.5zM30 22L40 35.5L30 49L20 35.5z', c, 2) + dots([[30, 35.5]], c, 6) + line('M9 17V9H17M43 9H51V17M51 54V62H43M17 62H9V54', c, 2)],
  rattan: ['藤編', '#b0722f', '#f3cf8a', c => line([0, 1, 2, 3].flatMap(r => [0, 1, 2].map(q => { const x = 11 + q * 14.5, y = 10 + r * 14.3; return (r + q) % 2 ? `M${n(x)} ${n(y)}v9M${n(x + 4.5)} ${n(y)}v9M${n(x + 9)} ${n(y)}v9` : `M${n(x)} ${n(y)}h9M${n(x)} ${n(y + 4.5)}h9M${n(x)} ${n(y + 9)}h9`; })).join(''), c, 2.4)],
  begonia: ['海棠玻璃', '#2b7f8c', '#c9f1ea', c => grid([18, 42], [18.5, 52.5]).concat([[30, 35.5]]).map(([x, y]) => dots(around(x, y, 5, 4), c, 7.4) + dots([[x, y]], '#ffb84d', 4.6)).join('') + line('M30 9v11M30 51v11M9 35.5h9M42 35.5h9', c, 1.8)],
  floortile: ['老花磚', '#a8412f', '#fff3dc', c => grid([18.5, 41.5], [24, 47]).map(([x, y]) => shape(`M${n(x - 10.5)} ${n(y - 10.5)}h21v21h-21z`, c, 0) + shape(`M${n(x)} ${n(y - 10.5)}l10.5 10.5l-10.5 10.5l-10.5-10.5z`, '#1c6b57', 0) + dots(around(x, y, 3.2, 4), '#ffb84d', 4.6)).join('') + line('M9 9H51M9 62H51', '#ffb84d', 2.4)],
  lantern: ['燈籠紅', '#c02838', '#ffb84d', c => line('M30 8v9M30 50v5M25 57v5M30 57v6M35 57v5', c, 2) + shape('M30 19C46 19 49 27 49 33.5S46 48 30 48S11 40 11 33.5S14 19 30 19z', c, 0) + line('M30 20v27M22.5 20.5C17 28 17 39 22.5 46.5M37.5 20.5C43 28 43 39 37.5 46.5', '#c02838', 2) + line('M22 18h16M22 49h16', '#fff3dc', 3)],
  neon: ['霓虹夜', '#23264f', '#ff4f6e', c => line('M39 17A15 15 0 1 0 45 38A12 12 0 0 1 39 17z', c, 2.6) + line('M10 49h40M15 55h30M21 61h18', '#35c9b8', 2.6) + dots([[45, 14], [49, 24]], '#ffb84d', 3.4)],
  wave: ['夜海浪', '#1f4f9a', '#bfe0ff', c => line([0, 1, 2, 3].flatMap(r => (r % 2 ? [22, 38] : [14, 30, 46]).map(x => { const y = 21 + r * 12.5; return `M${x - 7} ${n(y)}a7 7 0 0 1 14 0M${x - 3} ${n(y)}a3 3 0 0 1 6 0`; })).join(''), c, 2)],
  gold: ['墨夜鎏金', '#1d1a24', '#f0c35a', c => `<rect x="7.5" y="7.5" width="45" height="56" rx="3.5" fill="none" stroke="${c}" stroke-width="1.7"/>` + dots([[38, 23]], c, 14) + shape('M11 47L23 28L31 40L37 33L49 47z', '#3a3040', 1.8, c) + line('M11 52.5h24M40 52.5h9M15 58h9M29 58h17', c, 2)],
};
const LV = [1, 2, 4, 6, 8, 11, 14, 18];
export const BACKS = Object.keys(BK).map((id, i) => ({ id, name: BK[id][0], unlockLevel: LV[i], color: BK[id][1] }));
export const SKINS = [['classic', '經典綠絨', 1], ['yard', '阿嬤家碎花', 2], ['market', '菜市場帆布', 4], ['temple', '廟口石桌', 6], ['train', '末班夜車', 9], ['tower', '頂樓紫金', 12], ['jade', '翠玉', 15], ['ink', '水墨夜', 18]].map(([id, name, unlockLevel]) => ({ id, name, unlockLevel }));
const bk = id => BK[id] || BK.jade;
const tidy = s => s.replace(/(\.\d*?)0+(?=[^\d.])/g, (m, a) => a === '.' ? '' : a);

/** 牌背（蓋牌，底側露出象牙色），viewBox 0 0 60 80 */
export function tileBack(backId, { w } = {}) {
  const [, c, l, f] = bk(backId);
  return SVG('0 0 60 80', tidy(`<rect x="1" y="1" width="58" height="78" rx="8" fill="#c9b283"/><rect x="1" y="1" width="58" height="75" rx="8" fill="#f1e4c6"/><rect x="1" y="1" width="58" height="69.5" rx="8" fill="${c}"/><path d="M1 60v2.5a8 8 0 0 0 8 8h42a8 8 0 0 0 8-8V60a8 8 0 0 1-8 7H9a8 8 0 0 1-8-7z" fill="#000" opacity=".25"/>${f(l)}<path d="M4 11V9.5A6 6 0 0 1 10 3.5h40" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>${EDGE}`), { w, cls: 'tile tile-back' });
}
/** 別家立牌從側上方看：左側為牌背、右側為象牙面（右家請用 flip 鏡射），viewBox 0 0 34 60，往下排列即成一列 */
export function tileSide(backId, { w, flip } = {}) {
  const c = bk(backId)[1];
  const g = `<rect x="1" y="1" width="32" height="58" rx="6" fill="#d3bd90"/><rect x="1" y="1" width="32" height="50" rx="6" fill="${IVORY}"/><path d="M15 1H7a6 6 0 0 0-6 6v46a6 6 0 0 0 6 6h8z" fill="${c}"/><path d="M1 45v8a6 6 0 0 0 6 6h8v-8H7a6 6 0 0 1-6-6z" fill="#000" opacity=".28"/><path d="M4.5 11V8A3.5 3.5 0 0 1 8 4.5h3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".6"/><path d="M15 1v58" stroke="#000" stroke-width="1" opacity=".3"/><rect x="1" y="1" width="32" height="58" rx="6" fill="none" stroke="${LINE}" stroke-width="1.7"/>`;
  return SVG('0 0 34 60', tidy(flip ? `<g transform="matrix(-1 0 0 1 34 0)">${g}</g>` : g), { w, cls: 'tile tile-side' });
}

/* ───────── 牌面輸出 ───────── */
const cache = [];
const inner = k => cache[k] ||= tidy(BODY) + art(k) + EDGE;
let spriteOn = false;
/** 42 張牌的 <symbol> 集合字串；放進 body 一次即可 */
export const sprite = () => `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">${Array.from({ length: 42 }, (_, k) => `<symbol id="mjt-${k}" viewBox="0 0 60 80">${inner(k)}</symbol>`).join('')}</svg>`;
/** 把 sprite 掛到頁面並讓 tileFace 預設改用 <use>（可重複呼叫） */
export function mountSprite(doc = document) {
  if (!doc.getElementById('mjt-0')) doc.body.insertAdjacentHTML('afterbegin', sprite());
  spriteOn = true;
}
/**
 * 牌正面，viewBox 0 0 60 80。kind 0–41。
 * w：寬度 px（省略則由 CSS 決定）；back：牌背 id，決定底側顏色（也可在外層設 CSS 變數 --tb）；sprite：強制使用／不使用 <use>
 */
export function tileFace(kind, { w, back, sprite: s = spriteOn } = {}) {
  return SVG('0 0 60 80', s ? `<use href="#mjt-${kind}"/>` : inner(kind), { w, cls: 'tile tile-face', label: nameOf(kind), style: back ? `--tb:${bk(back)[1]}` : '' });
}

/* ───────── 徽章、骰子 ───────── */
const TIER = [['#c47a45', '#8a4a26', '#ffd9b0'], ['#aebccb', '#66768c', '#ffffff'], ['#ffc23d', '#c67a12', '#fff3c4'], ['#2fb58c', '#11694f', '#c8ffe6'], ['#a86af0', '#5b2ea6', '#ffd866']];
/** 等級徽章，viewBox 0 0 64 64；每 5 級換一種材質，21 級以上為紫金 */
export function badge(level, { w } = {}) {
  const lv = Math.max(1, Math.min(999, Math.floor(+level) || 1)), t = Math.min(4, Math.floor((lv - 1) / 5)), [a, b, c] = TIER[t];
  const s = String(lv), h = s.length > 2 ? 14 : 21, k = h / 74;
  const ws = [...s].map(d => GLYPHS[d][0] * k), tot = ws.reduce((x, y) => x + y, 0) + (s.length - 1) * 1.5;
  let x = 32 - tot / 2;
  const num = [...s].map((d, i) => { const g = glyph(d, x, 31 - h / 2, ws[i], h, LINE); x += ws[i] + 1.5; return g; }).join('');
  const p = around(32, 31, 21, 8, .3927);
  return SVG('0 0 64 64', dots(p, LINE, 19) + dots(p, b, 14.6) + dots([[32, 31]], b, 42) + dots(around(32, 31, 20.5, 8, .3927), a, 11) + dots([[32, 31]], LINE, 39) + dots([[32, 31]], a, 35) + dots([[32, 31]], '#fff3dc', 30)
    + line('M21 24A13 13 0 0 1 30 17.5', '#fff', 2.4) + num + (t > 2 ? shape('M22 9L20 1L27 5L32 -1L37 5L44 1L42 9z', c, 2, LINE).replace('-1L', '1L') : ''), { w, cls: 'badge', label: `等級 ${lv}` });
}
const PIP = [[], [[1, 1]], [[0, 0], [2, 2]], [[0, 0], [1, 1], [2, 2]], [[0, 0], [2, 0], [0, 2], [2, 2]], [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]]];
/** 骰子，viewBox 0 0 48 48；一點與四點為紅色 */
export function dice(v, { w } = {}) {
  const k = Math.max(1, Math.min(6, v | 0)), p = PIP[k].map(([x, y]) => [13.5 + x * 10.5, 12.5 + y * 10]);
  return SVG('0 0 48 48', `<rect x="2" y="2" width="44" height="44" rx="11" fill="#cdb78d" stroke="${LINE}" stroke-width="2.4"/><rect x="3.2" y="3.2" width="41.6" height="37" rx="10" fill="${IVORY}"/>`.replace(/(\.\d)00/g, '$1') + line('M7 14v-1.5A6 6 0 0 1 13 6.5h16', '#fff', 1.8) + dots(p, k === 1 || k === 4 ? RED : INK, k === 1 ? 15 : 8.2) + dots(p.map(([x, y]) => [x - (k === 1 ? 2.5 : 1.3), y - (k === 1 ? 2.5 : 1.3)]), '#fff', k === 1 ? 3.4 : 1.8), { w, cls: 'dice', label: `${k} 點` });
}
