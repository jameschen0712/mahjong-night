// 《聽牌夜》角色美術：portrait(id, mood, {flip}) 與 fullArt(id)
import { L, sp, ink, path, inks, line, flat, oval, uid, cel, eye, shut, brow, mouth, finger, spark, drop } from './characters-kit.js';
import { CAST } from './characters-cast.js';
import { BOSS } from './characters-boss.js';

export const IDS = Object.keys(CAST);
export const MOODS = ['idle', 'think', 'happy', 'angry', 'shock', 'win'];

// 各情緒預設：el/er 眼、bl/br 眉（in/out 正值向上）、m 嘴、head [旋轉, dx, dy]
const EX = {
  idle: { m: ['smile'], head: [0, 0, 0] },
  think: { el: { o: 0.95, gx: 3, gy: -3 }, er: { o: 0.95, gx: 3.4, gy: -3 }, bl: { in: -1, out: -1 }, br: { in: 5, out: 4 }, m: ['pout'], head: [5, 1, 0] },
  happy: { el: { shut: 7 }, er: { shut: 8 }, bl: { in: 3, out: 2 }, br: { in: 3, out: 2 }, m: ['open'], head: [-5, 0, 1] },
  angry: { el: { o: 0.9, in: 0.35, ir: 0.86 }, er: { o: 0.9, in: 0.35, ir: 0.86 }, bl: { in: -7, out: 4 }, br: { in: -7, out: 4 }, m: ['grit'], head: [-2, -1, 4] },
  shock: { el: { o: 1.4, ir: 0.55, gx: 0, gy: 1 }, er: { o: 1.4, ir: 0.55, gx: 0, gy: 1 }, bl: { in: 7, out: 4 }, br: { in: 7, out: 4 }, m: ['o'], head: [2, 2, -3] },
  win: { el: { o: 1.12, gx: -1 }, er: { o: 1.12, gx: -1 }, bl: { in: 2, out: 5 }, br: { in: 2, out: 6 }, m: ['laugh'], head: [-6, 1, -1] },
};

const merge = (c, k) => { const a = EX[k], b = c.mo?.[k] || {}; const m = { ...a, ...b };
  if (k === 'win' && m.el.shut && !b.bl) m.bl = { in: 5, out: 2 };
  if (k === 'win' && m.er.shut && !b.br) m.br = { in: 5, out: 2 };
  return m; };

export function headArt(c, k) {
  const m = merge(c, k), s = c.skin, e = c.eyes;
  const one = (q, o = {}, side) => (o.shut ? shut(q, o.shut) : eye(q, o));
  const l = { ...e, ...e.l, s: -1 }, r = { ...e, ...e.r, s: 1 };
  const bl = { ...c.brow, ...c.brow.l, s: -1 }, br = { ...c.brow, ...c.brow.r, s: 1 };
  let ins = (c.face?.(k) || '');
  if (k === 'happy' || k === 'win' || c.blush) ins += oval(l.x - 2, l.y + 15, 9, 5, c.blushc || '#f0605e', 'opacity=".32"') + oval(r.x + 7, r.y + 15, 10, 5.4, c.blushc || '#f0605e', 'opacity=".32"');
  if (k === 'shock' || k === 'angry') {
    const i = uid();
    ins += `<linearGradient id="${i}" x2="0" y2="1"><stop offset=".25" stop-color="${k === 'shock' ? '#3d5cc4' : '#e02c38'}" stop-opacity=".55"/><stop offset="1" stop-color="${k === 'shock' ? '#3d5cc4' : '#e02c38'}" stop-opacity="0"/></linearGradient>` + path('M40 20H164V104H40Z', `url(#${i})`);
  }
  let g = (c.ear ? c.ear(s, k) : ear(s)) + cel(sp(c.head), s[0], s[1], { ins, ...(c.hs || {}) });
  g += (c.nose || '');
  g += c.jaw?.(k) || '';
  const [mk, mo] = m.m;
  g += mouth(mk, c.mouth.x + (mo?.x || 0), c.mouth.y + (mo?.y || 0), c.mouth.w * (mo?.w || 1), { lip: c.mouth.lip, line: c.mouth.line, ...mo });
  g += c.beard?.(k) || '';
  g += `<g class="eyes">${one(l, m.el)}${one(r, m.er)}</g>`;
  const bd = brow(bl, m.bl || {}) + brow(br, m.br || {});
  const bw = c.brow.edge ? `stroke="${L}" stroke-width="2.4"` : '';
  const bs = path(bd, c.brow.c || L, bw);
  g += c.browOver ? (c.front?.(k) || '') + bs : bs + (c.front?.(k) || '');
  return g + (c.acc?.(k) || '');
}

const ear = s => cel(sp('136,86 142,80 150,83 151,95 146,107 138,108'), s[0], s[1], { dx: -4, dy: -2, rw: 2.6, lw: 3, w2: 1 }) + inks('141,90,146,88,146,97,1.2 141,98,143,96,144,102,1', L, 0.7);

/* ---- 手勢 ---- */
const sleeve = (d, c) => cel(sp(d), c[0], c[1], { dx: -8, dy: -2, rw: 3.4 });
const CUFF = {
  chin: '108,206! 104,184 103,170! 128,166! 138,184 146,206!', fist: '14,206! 20,186 21,166! 50,165! 54,186 62,206!',
  tile: '18,206! 22,190 21,176! 50,174! 54,188 60,206!', peace: '16,206! 21,188 22,172! 49,171! 53,188 60,206!',
};
const palm = (d, s) => cel(sp(d), s[0], s[1], { dx: -6, dy: -4, rw: 3 });
const H = {
  chin: (s, n) => palm('101,172 98,158 104,148 122,146 131,156 129,172 115,178', s) +
    finger('116,150 102,149 91,143', 8, s, n && [91, 143.5, -65]) + finger('123,156 129,143 126,129', 7.8, s, n && [126, 129.5, 8]) +
    finger('117,158 104,158', 7.4, s) + finger('117,165.6 104,165.6', 7.2, s) + finger('116,172.6 106,172.6', 6.4, s),
  fist: s => palm('18,168 15,150 19,136 36,131 52,137 55,152 49,168 34,172', s) +
    finger('22,137 20,149', 8, s) + finger('30,134 30,150', 8.4, s) + finger('39,134 38,150', 8.4, s) + finger('47,137 46,149', 7.8, s) + finger('53,150 45,158 30,157', 8.2, s),
  tile: (s, n) => palm('20,176 17,160 24,150 46,148 54,160 50,177 34,181', s) +
    finger('48,158 52,142 46,132', 7.6, s, n && [46, 132, -20]) + tile(18, 114, -6) + finger('24,164 26,152 27,144', 8.4, s, n && [27, 144, 6]) + finger('48,166 36,164', 7.4, s) + finger('48,173 37,172', 7, s),
  peace: (s, n) => finger('27,150 21,132 17,117', 8.2, s, n && [17, 118, -14]) + finger('38,148 41,130 43,114', 8.2, s, n && [43, 115, 8]) +
    palm('20,172 17,158 22,147 44,145 53,154 50,172 35,177', s) +
    finger('46,152 45,163', 7.6, s) + finger('37,154 37,165', 7.8, s) + finger('22,158 32,163 41,160', 8, s, n && [40, 160.5, 80]),
};
const nails = c => (c.nail ? [c.skin[0], c.skin[1], c.nail] : c.skin);
// 立繪用：把手腕放在 (x,y)，k 倍率、r 旋轉、f 左右翻
export const handAt = (c, h, x, y, k = 1.3, r = 0, f = 1, sk) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k * f} ${k}) translate(${h === 'chin' ? -116 : -35} -172)">${H[h](sk || nails(c), c.nail)}</g>`;
export function tile(x, y, a = 0, k = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${k})"><path d="M5-3H27Q30-3 30 0V30Q30 33 27 33H5Z" fill="#1c8a6b" stroke="${L}" stroke-width="3"/><path d="M1 0H22Q25 0 25 3V31Q25 34 22 34H1Q-2 34-2 31V3Q-2 0 1 0Z" fill="#fff3dc" stroke="${L}" stroke-width="2.4"/><path d="M11.5 5V29M5 11H18V20H5Z" fill="none" stroke="#e8404f" stroke-width="3"/></g>`;
}

/* ---- 情緒外框效果 ---- */
const back = {
  win: () => { let d = ''; for (let i = 0; i < 12; i++) { const a = (i * 30 + 8) * Math.PI / 180, r = i % 2 ? 98 : 88, w = 0.085, f = q => `${(100 + Math.cos(q) * r).toFixed(0)} ${(96 + Math.sin(q) * r).toFixed(0)}`; d += `M100 96L${f(a - w)}L${f(a + w)}Z`; } return path(d, '#ffc94d', 'opacity=".85"'); },
};
const fx = {
  think: () => flat('M150 50q-3-1-3-8q-9-2-8-13q1-11 14-13q9-10 21-4q15-1 16 13q4 12-9 16q-7 9-19 6q-5 5-12 3z', '#fff3dc', 2.8) + oval(155, 32, 3)  + oval(166, 32, 3) + oval(177, 32, 3) + flat('M178 59a3.6 3.6 0 1 0 .1 0z', '#fff3dc', 2.2),
  happy: () => spark(24, 44, 11) + spark(178, 62, 8, '#ff9db0') + spark(38, 22, 5.5, '#ff9db0'),
  angry: () => `<g stroke-linecap="round">${line('M168 20q0 11-11 11M179 20q0 11 11 11M168 52q0-11-11-11M179 52q0-11 11-11', L, 9)}${line('M168 20q0 11-11 11M179 20q0 11 11 11M168 52q0-11-11-11M179 52q0-11 11-11', '#ff4f5e', 4.6)}</g>`,
  shock: () => inks('22,16,28,30,36,46,3 8,40,18,48,30,58,3 44,4,46,14,50,26,2.6 178,18,171,32,164,44,3 194,44,182,52,170,60,3', '#fff3dc') + drop(168, 82, 1.15),
  win: () => spark(178, 38, 12) + spark(22, 46, 8.5, '#fff3dc') + spark(186, 98, 7, '#ff9db0'),
};

export function portrait(id, mood = 'idle', { flip } = {}) {
  const c = CAST[id] || CAST.ming, k = EX[mood] ? mood : 'idle', m = merge(c, k);
  const [r, x, y] = m.head, P = [96, 150];
  const t = `transform="translate(${x} ${y}) rotate(${r} ${P[0]} ${P[1]})"`;
  const hand = c.hand?.[k] ?? { think: 'chin', win: 'fist' }[k];
  const cuff = c.cuff || c.cloth;
  const g = (back[k]?.() || '') + '<g class="body">' +
    (c.back ? `<g ${t}>${c.back(k)}</g>` : '') + c.torso(k) +
    `<g class="head" ${t}>${headArt(c, k)}</g>` + (c.over?.(k) || '') +
    (hand ? (typeof hand === 'function' ? hand() : sleeve(CUFF[hand], cuff) + H[hand](nails(c), c.nail)) : '') + '</g>' + (fx[k]?.() || '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="portrait c-${id} m-${k}" role="img" aria-label="${c.name}" stroke-linejoin="round" stroke-linecap="round">${flip ? `<g transform="translate(200 0) scale(-1 1)">${g}</g>` : g}</svg>`;
}

export function fullArt(id) {
  const b = BOSS[id];
  if (!b) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560" class="fullart c-${id}" role="img" aria-label="${CAST[id].name}" stroke-linejoin="round" stroke-linecap="round"><g class="body">${b(CAST[id], headArt, tile, handAt)}</g></svg>`;
}
