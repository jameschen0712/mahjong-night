// 角色繪圖工具箱：手繪輪廓點 → 貝茲曲線、賽璐珞分層、五官與手
export const L = '#1a1420';
export const RIM = '#56d8cb';
// 相對座標、負號當分隔，省位元組
const rel = a => a.map((v, i) => (i && v >= 0 ? ' ' : '') + v).join('');
const R = n => Math.round(n * 10) / 10;

// "x,y x,y! ..." 依序穿過各點的平滑曲線；加 ! 為尖角（髮尾、衣角）
const memo = new Map();
export function sp(str, open) {
  const key = str + (open ? '~' : '');
  let out = memo.get(key);
  if (out) return out;
  const p = str.trim().split(/\s+/).map(s => {
    const c = s.endsWith('!');
    const [x, y] = (c ? s.slice(0, -1) : s).split(',').map(Number);
    return { x: Math.round(x), y: Math.round(y), c };
  });
  const n = p.length;
  p.forEach((q, i) => {
    let a = p[i - 1], b = p[i + 1];
    if (!open) { a = p[(i + n - 1) % n]; b = p[(i + 1) % n]; }
    if (q.c || !a || !b) { q.c = true; return; }
    const m = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    q.tx = (b.x - a.x) / m; q.ty = (b.y - a.y) / m;
  });
  out = `M${R(p[0].x)} ${R(p[0].y)}`;
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const a = p[i], b = p[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y) * 0.36;
    let ax = a.x, ay = a.y, bx = b.x, by = b.y;
    if (!a.c) { ax += a.tx * len; ay += a.ty * len; }
    if (!b.c) { bx -= b.tx * len; by -= b.ty * len; }
    if (a.c) { ax += (bx - a.x) * 0.36; ay += (by - a.y) * 0.36; }
    if (b.c) { bx += (ax - b.x) * 0.36; by += (ay - b.y) * 0.36; }
    out += 'c' + rel([ax - a.x, ay - a.y, bx - a.x, by - a.y, b.x - a.x, b.y - a.y].map(Math.round));
  }
  if (!open) out += 'Z';
  memo.set(key, out);
  return out;
}

// 兩頭尖、中間粗的筆觸（經過三點）；可一次多筆 "x1,y1,xm,ym,x2,y2,w ..."
export function ink(str) {
  return str.trim().split(/\s+/).map(s => {
    const [a, b, m, n, c, d, w = 1.6] = s.split(',').map(Number);
    const l = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / l * w, ny = (c - a) / l * w;
    const qx = 2 * m - (a + c) / 2, qy = 2 * n - (b + d) / 2;
    return `M${R(a)} ${R(b)}q` + rel([qx + nx - a, qy + ny - b, c - a, d - b, qx - nx - c, qy - ny - d, a - c, b - d].map(R)) + 'z';
  }).join('');
}

export const path = (d, f, extra = '') => `<path d="${d}" fill="${f}"${extra && ' ' + extra}/>`;
export const inks = (s, c = L, o) => path(ink(s), c, o ? `opacity="${o}"` : '');
export const line = (d, c, w, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${extra && ' ' + extra}/>`;
// 小物件：單色＋外線
export const flat = (d, f, w = 2.6) => `<path d="${d}" fill="${f}" stroke="${L}" stroke-width="${w}"/>`;
export const oval = (x, y, a, b, f, extra = '') => (!b || a === b ? `<circle cx="${R(x)}" cy="${R(y)}" r="${a}"` : `<ellipse cx="${R(x)}" cy="${R(y)}" rx="${a}" ry="${b}"`) + ` fill="${f || L}"${extra && ' ' + extra}/>`;

let seq = 0;
export const uid = () => 'ch' + (seq++).toString(36);

// 主要塊面：亮面／暗面／霓虹描邊＋有粗細變化的外線
export function cel(d, f, s, o = {}) {
  // rl：此 x 以左不畫霓虹邊（避免髮束全部發亮）
  const { ins = '', rim = RIM, dx = -11, dy = -5, lw = 3.4, rw = 4.2, w2 = 1.6, rl } = o;
  const i = uid(), c = uid();
  const u = (x, y, a) => `<use href="#${i}"${x ? ` x="${x}"` : ''}${y ? ` y="${y}"` : ''} ${a}/>`;
  return `<clipPath id="${c}"><path id="${i}" d="${d}"/></clipPath>` +
    u(1, 1.2, `fill="${L}" stroke="${L}" stroke-width="${lw + w2}"`) +
    `<g clip-path="url(#${c})">` + u(0, 0, `fill="${rim || s}"`) +
    (rim ? u(-rw, 0, `fill="${s}"`) + (rl ? path(`M0 0H${rl}V200H0Z`, s) : '') : '') + u(dx, dy, `fill="${f}"`) + ins + '</g>' +
    u(0, 0, `fill="none" stroke="${L}" stroke-width="${lw}"`);
}

/* ---------- 眼睛 ---------- */
// e:{x,y,w,h,s(-1左 1右),tilt,iris,ir,lash,fold,shadow} m:{o,in,out,gx,gy,ir,low}
export function eye(e, m) {
  const { x, y, w, h, s, tilt = 1, iris = '#5b3424', ir = 6.4, lash = 2, thick = 3, white = '#fffaf0' } = e;
  const o = m.o ?? 1, hu = h * o, kin = m.in ?? 1, kout = m.out ?? 1, hd = h * 0.62 * (m.low ?? 1) * Math.min(1.15, o + 0.15);
  const ix = x - s * w, iy = y + 1.5, ox = x + s * w, oy = y - tilt;
  const up = `C${R(x - s * w * 0.62)} ${R(y - hu * 1.25 * kin)} ${R(x + s * w * 0.5)} ${R(y - hu * 1.35 * kout)} ${R(ox)} ${R(oy)}`;
  const shape = `M${R(ix)} ${R(iy)}${up}C${R(x + s * w * 0.62)} ${R(y + hd * 1.3)} ${R(x - s * w * 0.5)} ${R(y + hd * 1.35)} ${R(ix)} ${R(iy)}Z`;
  const c = uid(), r = ir * (m.ir ?? 1);
  const cx = x + (m.gx ?? -1), cy = y - hu * 0.12 + (m.gy ?? 0);
  const t = thick, fx = ox + s * lash, fy = oy - lash * 0.7;
  const lid = `M${R(ix - s)} ${R(iy + 0.6)}${up}L${R(fx)} ${R(fy)}C${R(x + s * w * 0.55)} ${R(y - hu * 1.35 * kout - t * 1.25)} ${R(x - s * w * 0.6)} ${R(y - hu * 1.25 * kin - t)} ${R(ix - s)} ${R(iy + 0.6)}Z`;
  let g = `<clipPath id="${c}"><path d="${shape}"/></clipPath>` + path(shape, white) +
    `<g clip-path="url(#${c})">` + oval(cx, cy, R(r), R(r * 1.12), iris) +
    oval(cx, cy + r * 0.5, R(r * 0.66), R(r * 0.5), e.glow || '#c98a4e') +
    oval(cx, cy, R(r * 0.5), R(r * 0.58), '#160f1a') +
    `<path d="M${R(ix)} ${R(iy)}${up}" fill="none" stroke="#3a2b52" stroke-opacity=".3" stroke-width="5"/>` +
    '</g>' + oval(cx - r * 0.36, cy - r * 0.38, R(r * 0.36), R(r * 0.36), '#fff') + oval(cx + r * 0.42, cy + r * 0.42, 1.1, 1.1, '#b9fff5') +
    path(lid, L) +
    inks(`${x - s * w * 0.35},${y + hd * 1.02},${x + s * w * 0.35},${y + hd * 0.98},${ox - s},${oy + 3},.8`, L, 0.75);
  if (e.fold) g += inks(`${x - s * w * 0.6},${y - hu * 1.05 * kin - t - e.fold * 0.7},${x + s * w * 0.1},${y - hu - t - e.fold},${ox + s * 2},${oy - t - e.fold * 0.4},.7`, e.foldc || L, 0.7);
  return g;
}
// 笑到瞇起來 ︶ 反向弧；k>0 向上拱，k<0 向下（安詳閉眼）
export function shut(e, k = 7, t = 2.3) {
  const { x, y, w, s } = e;
  const a = x - s * w, b = x + s * (w + 1), yy = y + (k > 0 ? 2.5 : -1);
  let g = inks(`${a},${yy},${x},${yy - k},${b},${yy - 0.5},${t}`);
  if (e.lash > 2.5) g += inks(`${b - s * 2},${yy - 2},${b + s * 1.5},${yy - 3},${b + s * 4},${yy - 5},1`);
  return g;
}
export function brow(b, m) {
  // b:{x,y,w,t,s,arch} m:{in,out}（正值往上）
  const { x, y, w, t, s, arch = 3 } = b, i = m.in || 0, o = m.out || 0;
  const ax = x - s * w, ay = y - i, zx = x + s * w, zy = y + 1 - o, mx = x + s * w * 0.25, my = y - arch - (i + o) / 2;
  return `M${R(ax)} ${R(ay + t * 0.5)}Q${R(ax - s * 1.2)} ${R(ay - t * 0.2)} ${R(ax + s)} ${R(ay - t * 0.6)}Q${R(mx)} ${R(my - t * 0.8)} ${R(zx)} ${R(zy)}Q${R(mx)} ${R(my + t * 0.9)} ${R(ax)} ${R(ay + t * 0.5)}Z`;
}

/* ---------- 嘴 ---------- */
const MD = '#6b1c2c', TG = '#f0697a', TH = '#fffaf0';
export function mouth(k, x, y, w, o = {}) {
  const l = x - w * 0.86, r = x + w, h = o.h ?? 1, lip = o.lip, lc = o.line || L;
  const out = lip ? ` stroke="${lip}" stroke-width="4"` : '';
  const closed = (d, up, low) => (lip ? path(up, lip) + path(low, lip) : '') + inks(d, lc);
  switch (k) {
    case 'smile': return closed(`${l},${y - 2},${x},${y + 3 * h},${r},${y - 3},1.7 ${r - 2},${y - 5},${r + 1},${y - 3},${r + 0.5},${y - 0.5},.8`,
      `M${R(l + 1)} ${y - 1}Q${R(x - 5)} ${y - 4} ${x - 1} ${y - 1.5}Q${R(x + 5)} ${y - 4} ${R(r - 1)} ${y - 2}Q${x} ${y + 6} ${R(l + 1)} ${y - 1}Z`,
      `M${R(l + 3)} ${y + 1}Q${x} ${R(y + 13)} ${R(r - 3)} ${y}Q${x} ${y + 5} ${R(l + 3)} ${y + 1}Z`) + (lip ? '' : inks(`${x - 4},${y + 8},${x},${y + 9},${x + 5},${y + 7.5},.7`, L, 0.45));
    case 'smirk': return closed(`${l + 2},${y + 2},${x},${y + 3.4},${r + 1},${y - 5},1.8 ${r - 2},${y - 6.5},${r + 2},${y - 5},${r + 2},${y - 1},.9`,
      `M${R(l + 2)} ${y + 2}Q${R(x - 4)} ${y - 3} ${x - 1} ${y}Q${R(x + 5)} ${y - 4} ${R(r)} ${y - 4}Q${x + 2} ${y + 6} ${R(l + 2)} ${y + 2}Z`,
      `M${R(l + 4)} ${y + 3}Q${x} ${y + 11} ${R(r - 3)} ${y - 1}Q${x} ${y + 6} ${R(l + 4)} ${y + 3}Z`);
    case 'flat': return closed(`${l},${y + 1},${x},${y},${r},${y + 0.6},1.5`,
      `M${R(l + 1)} ${y + 1}Q${R(x - 5)} ${y - 4} ${x - 1} ${y - 2}Q${R(x + 5)} ${y - 4} ${R(r - 1)} ${y + 1}Z`, `M${R(l + 3)} ${y + 1}Q${x} ${y + 9} ${R(r - 3)} ${y + 1}Z`) + (lip ? '' : inks(`${x - 4},${y + 6},${x},${y + 6.6},${x + 4},${y + 6},.7`, L, 0.45));
    case 'pout': return closed(`${x - w * 0.55},${y + 1},${x - 1},${y - 2.6},${x + w * 0.62},${y + 2},1.8`,
      `M${R(x - w * 0.5)} ${y + 1}Q${x - 3} ${y - 6} ${x} ${y - 3}Q${x + 4} ${y - 6} ${R(x + w * 0.6)} ${y + 1}Z`, `M${R(x - w * 0.4)} ${y + 1}Q${x} ${y + 8} ${R(x + w * 0.5)} ${y + 1}Q${x} ${y - 3} ${R(x - w * 0.4)} ${y + 1}Z`) + (lip ? '' : inks(`${x - 3},${y + 5},${x},${y + 6},${x + 4},${y + 5},.7`, L, 0.5));
    case 'open': case 'laugh': {
      const b = y + (k === 'laugh' ? 17 : 11.5) * h, t = y - 4;
      const top = `Q${x} ${y + 1} ${R(r + 1)} ${t - 1}`;
      const d = `M${R(l - 1)} ${t}${top}C${R(r - 0.5)} ${R(b - 4)} ${R(x + w * 0.5)} ${R(b)} ${x} ${R(b)}C${R(x - w * 0.55)} ${R(b)} ${R(l + 0.5)} ${R(b - 5)} ${R(l - 1)} ${t}Z`;
      return (lip ? `<path d="${d}" fill="none"${out}/>` : '') + path(d, MD) +
        path(`M${R(x - w * 0.55)} ${R(b - 2.5)}Q${x} ${R(b - 9)} ${R(x + w * 0.6)} ${R(b - 3)}Q${x} ${R(b + 1.5)} ${R(x - w * 0.55)} ${R(b - 2.5)}Z`, TG) +
        path(`M${R(l + 0.6)} ${t + 1}${top}Q${R(r - 1.5)} ${t + 4} ${R(r - 2.5)} ${t + 5}Q${x} ${y + 6} ${R(l + 2.2)} ${t + 5}Z`, TH) +
        `<path d="${d}" fill="none" stroke="${L}" stroke-width="${lip ? 1.4 : 2.4}"/>` + (o.gap ? path(`M${x + 1} ${y - 1}h4.5v5h-4.5z`, MD) : '');
    }
    case 'grit': {
      const d = `M${R(l)} ${y + 5}Q${R(l + 1)} ${y - 3} ${x} ${y - 4}Q${R(r - 1)} ${y - 4} ${R(r + 1)} ${y + 4}Q${R(r)} ${y + 8} ${x} ${y + 6}Q${R(l + 1)} ${y + 9} ${R(l)} ${y + 5}Z`;
      return (lip ? `<path d="${d}" fill="none"${out}/>` : '') + flat(d, TH, 2.4) +
        line(`M${R(l + 1)} ${y + 2}Q${x} ${y} ${R(r)} ${y + 1.4}M${R(x - w * 0.42)} ${y - 3}V${y + 6}M${x + 1} ${y - 4}V${y + 6}M${R(x + w * 0.5)} ${y - 3}V${y + 6}`, L, 1.1);
    }
    case 'shout': {
      const d = `M${R(l + 2)} ${y - 2}Q${x} ${y - 8} ${R(r - 1)} ${y - 3}C${R(r + 2)} ${y + 6} ${R(r)} ${y + 12} ${x + 1} ${y + 11}C${R(l)} ${y + 12} ${R(l - 1)} ${y + 6} ${R(l + 2)} ${y - 2}Z`;
      return (lip ? `<path d="${d}" fill="none"${out}/>` : '') + path(d, MD) + path(`M${R(l + 3)} ${y - 2}Q${x} ${y - 7} ${R(r - 2)} ${y - 3}L${R(r - 2)} ${y + 1}Q${x} ${y - 3} ${R(l + 3)} ${y + 2}Z`, TH) +
        path(`M${R(l + 4)} ${y + 9}Q${x} ${y + 2} ${R(r - 3)} ${y + 9}Q${x} ${y + 12} ${R(l + 4)} ${y + 9}Z`, TG) + `<path d="${d}" fill="none" stroke="${L}" stroke-width="${lip ? 1.4 : 2.4}"/>`;
    }
    case 'o': {
      const a = w * 0.52, d = `M${x} ${y - 5}C${R(x + a * 1.3)} ${y - 5} ${R(x + a * 1.35)} ${R(y + 12 * h)} ${x} ${R(y + 12 * h)}C${R(x - a * 1.35)} ${R(y + 12 * h)} ${R(x - a * 1.2)} ${y - 5} ${x} ${y - 5}Z`;
      return (lip ? `<path d="${d}" fill="none"${out}/>` : '') + path(d, MD) + path(`M${R(x - a * 0.62)} ${R(y + 10 * h)}Q${x} ${y + 3 * h} ${R(x + a * 0.62)} ${R(y + 10 * h)}Q${x} ${R(y + 12.5 * h)} ${R(x - a * 0.62)} ${R(y + 10 * h)}Z`, TG) + `<path d="${d}" fill="none" stroke="${L}" stroke-width="${lip ? 1.4 : 2.4}"/>`;
    }
    case 'wave': return line(`M${R(l + 1)} ${y + 2}q${R(w * 0.23)} -5 ${R(w * 0.46)} 0t${R(w * 0.46)} 0t${R(w * 0.46)} 0t${R(w * 0.4)} -1`, L, 2.4);
    case 'frown': return closed(`${l + 1},${y + 4},${x},${y - 2.5},${r},${y + 5},2`,
      `M${R(l + 1)} ${y + 4}Q${R(x - 4)} ${y - 6} ${x} ${y - 3}Q${R(x + 5)} ${y - 6} ${R(r - 1)} ${y + 4}Q${x} ${y - 3} ${R(l + 1)} ${y + 4}Z`, `M${R(l + 4)} ${y + 3}Q${x} ${y + 8} ${R(r - 3)} ${y + 3}Q${x} ${y - 3} ${R(l + 4)} ${y + 3}Z`) + (lip ? '' : inks(`${x - 4},${y + 5.5},${x},${y + 4.5},${x + 5},${y + 5.5},.8`, L, 0.5));
  }
  return '';
}

/* ---------- 手 ---------- */
// 手指＝一筆有骨節的粗線（外線＋膚色＋受光），pts 用 sp 的點
export const finger = (pts, w, sk, nail) => {
  const d = sp(pts, true);
  let g = line(d, L, w + 4.6) + line(d, sk[1], w) + line(d, sk[0], R(w * 0.62), 'transform="translate(-1.2 -1)"');
  if (nail) { const [a, b, r = 0] = nail; g += `<ellipse cx="${a}" cy="${b}" rx="${R(w * 0.24)}" ry="${R(w * 0.34)}" fill="${sk[2] || '#ffe3d4'}" transform="rotate(${r} ${a} ${b})"/>`; }
  return g;
};

/* ---------- 情緒符號 ---------- */
export const spark = (x, y, r, c = '#ffd873') => flat(`M${x} ${y - r}Q${R(x + r * 0.16)} ${R(y - r * 0.16)} ${x + r} ${y}Q${R(x + r * 0.16)} ${R(y + r * 0.16)} ${x} ${y + r}Q${R(x - r * 0.16)} ${R(y + r * 0.16)} ${x - r} ${y}Q${R(x - r * 0.16)} ${R(y - r * 0.16)} ${x} ${y - r}Z`, c, 2);
export const drop = (x, y, r = 1) => `<g transform="translate(${x} ${y}) scale(${r})"><path d="M0-9C5-2 7 2 6 6C4 11-4 11-6 6C-7 2-4-3 0-9Z" fill="#8fe6f2" stroke="${L}" stroke-width="2.2"/><path d="M-3 4Q-3 7 0 8" stroke="#fff" stroke-width="1.8" fill="none"/></g>`;
