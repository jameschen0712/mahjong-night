// 《聽牌夜》音色庫：所有聲音在記憶體內用數學算出來（加法／模態合成），不含任何音檔。
// bake(key) 是純函式，回傳 {data, sr, ls, le}；ls/le 為無縫循環區（秒），沒有就是單次播放。
const TAU = Math.PI * 2;
const SR = 32000, HI = 44100;
export const hz = m => 440 * 2 ** ((m - 69) / 12);

export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

const buf = (sec, sr) => new Float32Array(Math.ceil(sec * sr));

// 疊加一組衰減正弦模態：[頻率, 振幅, T60 秒]。用遞迴式，不逐點呼叫 Math.sin。
function modes(d, sr, list, at = 0) {
  const i0 = Math.round(at * sr);
  for (const [f, a, t60] of list) {
    if (f > sr * 0.45 || f < 10) continue;
    const w = TAU * f / sr, r = Math.exp(-6.91 / (t60 * sr)), c = 2 * Math.cos(w) * r, rr = r * r;
    const end = Math.min(d.length, i0 + Math.ceil(t60 * sr * 1.15));
    let y1 = 0, y2 = -a * Math.sin(w) / r;
    for (let i = i0; i < end; i++) { const y = c * y1 - rr * y2; d[i] += y1; y2 = y1; y1 = y; }
  }
  return d;
}
function biquad(d, sr, type, f, q = 0.7) {
  const w = TAU * Math.min(f, sr * 0.45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  let b0, b1, b2;
  if (type === 'lp') { b1 = 1 - cs; b0 = b2 = b1 / 2; }
  else if (type === 'hp') { b1 = -(1 + cs); b0 = b2 = -b1 / 2; }
  else { b0 = al; b1 = 0; b2 = -al; }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i], y = (b0 * x + b1 * x1 + b2 * x2 + 2 * cs * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y;
  }
  return d;
}
function noise(sec, sr, R, env) {
  const d = buf(sec, sr);
  for (let i = 0; i < d.length; i++) d[i] = (R() * 2 - 1) * env(i / sr);
  return d;
}
function mix(d, s, g = 1, at = 0, sr = HI) {
  const o = Math.round(at * sr), n = Math.min(s.length, d.length - o);
  for (let i = 0; i < n; i++) d[o + i] += s[i] * g;
  return d;
}
function finish(d, sr, peak = 1, atk = 0.0015) {
  let mean = 0; for (const v of d) mean += v; mean /= d.length;
  let m = 1e-9;
  const a = Math.max(1, atk * sr | 0), z = Math.min(d.length >> 2, 0.03 * sr | 0);
  for (let i = 0; i < d.length; i++) {
    let v = d[i] - mean;
    if (i < a) v *= i / a;
    if (i > d.length - z) v *= (d.length - 1 - i) / z;
    d[i] = v; if (v > m) m = v; else if (-v > m) m = -v;
  }
  for (let i = 0; i < d.length; i++) d[i] *= peak / m;
  return { data: d, sr };
}

/* ---------- 音階樂器 ---------- */
// 撥弦：撥點 beta 決定泛音缺口，dec 為基音 T60，tilt 越大高泛音衰減越快。
function pluck(f, { n = 14, beta = 0.21, dec = 2, tilt = 0.35, roll = 1, inh = 0.00012, len = 2 }) {
  const L = [];
  for (let k = 1; k <= n; k++) L.push([f * k * Math.sqrt(1 + inh * k * k), Math.sin(Math.PI * beta * k) / k ** roll, dec / (1 + tilt * (k - 1))]);
  return modes(buf(len, SR), SR, L);
}
// 持續音：單週期波表＋漸入的抖音；頻率對齊循環長度，所以循環點完全無縫。
function sustain(f, harm, { vib = 5, depth = 0.2, breath = 0, det = 0, R }) {
  const Lp = 2, pre = 0.5, T = 2048, tab = new Float32Array(T + 1);
  harm.forEach((a, k) => { if (a && f * (k + 1) < SR * 0.42) for (let i = 0; i <= T; i++) tab[i] += a * Math.sin(TAU * (k + 1) * i / T + k * k * 0.7); });
  const d = buf(pre + Lp, SR), fr = Math.round(f * Lp) / Lp, beta = depth / 12 * Math.LN2 * f / vib;
  const voices = det ? [[-det, 0.13], [0, 0.5], [det, 0.81]] : [[0, 0]];
  for (const [df, ph] of voices) for (let i = 0; i < d.length; i++) {
    const t = i / SR, dp = Math.min(1, Math.max(0, (t - 0.12) / 0.36));
    let p = (fr + df) * t + ph + beta * dp * Math.sin(TAU * vib * t) / TAU;
    p -= Math.floor(p); const x = p * T, j = x | 0; d[i] += tab[j] + (tab[j + 1] - tab[j]) * (x - j);
  }
  if (breath) for (let k = 0; k < 36; k++) { // 週期性氣音（隨機相位的窄帶分音）
    const fb = Math.round((f * (0.9 + R() * 3.2)) * Lp) / Lp, ph = R() * TAU, a = breath * (0.3 + R() * 0.7);
    if (fb > SR * 0.4) continue;
    const w = TAU * fb / SR, c = 2 * Math.cos(w); let y1 = a * Math.sin(ph - w), y2 = a * Math.sin(ph - 2 * w);
    for (let i = 0; i < d.length; i++) { const y = c * y1 - y2; d[i] += y; y2 = y1; y1 = y; }
  }
  let m = 1e-9; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] /= m;
  return { data: d, sr: SR, ls: pre, le: pre + Lp };
}
const harm = (n, fn) => Array.from({ length: n }, (_, i) => fn(i + 1));
const formant = (f, k, list) => list.reduce((s, [c, w, g]) => s + g * Math.exp(-(((f * k - c) / w) ** 2)), 0);

const INST = {
  ep: f => finish(modes(buf(2.2, SR), SR, [[f, 1, 2.4], [f * 2.001, 0.22, 1.3], [f * 3, 0.1, 0.8], [f * 4.002, 0.035, 0.5], [f * 7.02, 0.05, 0.16], [f * 14.1, 0.025, 0.06]]), SR),
  piano: f => { const L = []; for (let k = 1; k <= 12; k++) { const a = Math.exp(-0.42 * (k - 1)) * (k === 7 ? 0.4 : 1), g = f * k * Math.sqrt(1 + 0.0004 * k * k), t = 2.6 / (1 + 0.28 * k) * Math.min(1.3, 300 / f + 0.5); L.push([g, a, t], [g * 1.0007, a * 0.5, t * 1.3]); } return finish(modes(buf(2.2, SR), SR, L), SR); },
  vib: f => { const d = modes(buf(2.4, SR), SR, [[f, 1, 2.6], [f * 3.98, 0.2, 0.7], [f * 9.6, 0.05, 0.1]]); for (let i = 0; i < d.length; i++) d[i] *= 1 - 0.16 * (0.5 - 0.5 * Math.cos(TAU * 4.6 * i / SR)); return finish(d, SR); },
  mar: f => finish(modes(buf(0.9, SR), SR, [[f, 1, 0.75], [f * 3.93, 0.24, 0.16], [f * 9.3, 0.07, 0.05]]), SR),
  bell: f => finish(modes(buf(2, SR), SR, [[f, 1, 1.9], [f * 2.003, 0.35, 1.2], [f * 3.01, 0.16, 0.7], [f * 5.43, 0.08, 0.3]]), SR),
  uke: f => finish(pluck(f, { n: 10, beta: 0.27, dec: 0.75, tilt: 0.5, roll: 1.25, len: 0.8 }), SR),
  nylon: f => finish(pluck(f, { n: 12, beta: 0.24, dec: 1.7, tilt: 0.45, roll: 1.2, len: 1.6 }), SR),
  zheng: f => { const d = pluck(f, { n: 18, beta: 0.12, dec: 2.4, tilt: 0.24, roll: 1.05, len: 2.2 }); modes(d, SR, [[f * 1.0016, 0.2, 2]]); return finish(d, SR, 1, 0.001); },
  ubass: f => finish(pluck(f, { n: 9, beta: 0.3, dec: 1.15, tilt: 0.3, roll: 0.95, len: 1.3 }), SR, 1, 0.004),
  sbass: f => finish(modes(buf(0.9, SR), SR, harm(12, k => [f * k, 0.95 ** k / k ** 1.05, 0.9 / (1 + 0.3 * k)])), SR, 1, 0.004),
  arp: f => finish(modes(buf(0.7, SR), SR, harm(10, k => [f * k, (k % 2 ? 1 : 0.55) / k ** 1.2, 0.6 / (1 + 0.4 * k)])), SR, 1, 0.002),
  stac: f => { const L = []; for (let k = 1; k <= 14; k++) for (const x of [0.9975, 1, 1.0027]) L.push([f * k * x, (1 / k) * (0.5 + formant(f, k, [[600, 500, 0.8], [1800, 900, 0.4]])), 0.42 / (1 + 0.06 * k)]); return finish(modes(buf(0.45, SR), SR, L), SR, 1, 0.012); },
  pad: (f, R) => sustain(f, harm(7, k => 1 / k ** 2), { vib: 0.5, depth: 0.02, det: 0.5, R }),
  strs: (f, R) => sustain(f, harm(12, k => (1 / k ** 1.25) * (0.5 + formant(f, k, [[500, 400, 0.7], [1500, 800, 0.3]]))), { vib: 5, depth: 0.1, det: 1, R }),
  reed: (f, R) => sustain(f, harm(11, k => (k % 2 ? 1 : 0.24) / k ** 1.3), { vib: 4.5, depth: 0.12, breath: 0.004, R }),
  acc: (f, R) => sustain(f, harm(10, k => (0.4 + formant(f, k, [[900, 700, 0.7]])) / k ** 0.9), { vib: 5, depth: 0.04, det: 1.5, R }),
  flute: (f, R) => sustain(f, [1, 0.32, 0.16, 0.05, 0.02], { vib: 5, depth: 0.22, breath: 0.009, R }),
  erhu: (f, R) => sustain(f, harm(14, k => (0.22 + formant(f, k, [[800, 450, 1], [2100, 700, 0.4]])) / k ** 0.85), { vib: 5.5, depth: 0.3, breath: 0.002, R }),
  lead: (f, R) => sustain(f, harm(9, k => (k % 2 ? 1 : 0.4) / k ** 1.45), { vib: 5, depth: 0.16, det: 0.5, R }),
};
/* ---------- 打擊 ---------- */
function drum(f0, f1, drop, dec, click, R, len = dec * 1.1) {
  const d = buf(len, HI); let p = 0;
  for (let i = 0; i < d.length; i++) { const t = i / HI; p += (f1 + (f0 - f1) * Math.exp(-t / drop)) / HI; d[i] = (Math.sin(TAU * p) + 0.18 * Math.sin(TAU * 2 * p)) * Math.exp(-6.91 * t / dec); }
  return mix(d, biquad(noise(0.03, HI, R, t => Math.exp(-t / 0.004)), HI, 'lp', 2500), click);
}
const DRUM = {
  kick: R => finish(drum(130, 52, 0.022, 0.34, 0.5, R), HI),
  skick: R => finish(drum(95, 55, 0.02, 0.26, 0.2, R), HI, 1, 0.003),
  taiko: R => { const d = drum(120, 72, 0.05, 0.75, 0.7, R); modes(d, HI, [[163, 0.28, 0.4], [231, 0.18, 0.28], [330, 0.1, 0.16]]); return finish(d, HI); },
  tom: R => { const d = drum(210, 138, 0.03, 0.34, 0.6, R); modes(d, HI, [[290, 0.2, 0.18], [410, 0.1, 0.1]]); return finish(d, HI); },
  snare: R => { const d = modes(buf(0.24, HI), HI, [[190, 0.8, 0.13], [335, 0.4, 0.09]]); return finish(mix(d, biquad(noise(0.22, HI, R, t => Math.exp(-t / 0.045)), HI, 'bp', 2600, 0.6), 1.1), HI); },
  rim: R => finish(mix(modes(buf(0.09, HI), HI, [[520, 0.7, 0.05], [1720, 1, 0.035], [2480, 0.4, 0.02]]), noise(0.004, HI, R, () => 1), 0.2), HI, 1, 0.0005),
  hat: R => finish(biquad(biquad(noise(0.07, HI, R, t => Math.exp(-t / 0.013)), HI, 'hp', 6200), HI, 'lp', 10500), HI, 1, 0.0008),
  shaker: R => finish(biquad(noise(0.11, HI, R, t => Math.min(1, t / 0.025) * Math.exp(-t / 0.024)), HI, 'bp', 5600, 1.1), HI),
  ride: R => { const L = []; for (let k = 0; k < 22; k++) L.push([2300 + R() * 6200, 0.3 + R() * 0.7, 0.25 + R() * 0.6]); L.push([3180, 2.4, 0.5]); return finish(mix(modes(buf(0.8, HI), HI, L), biquad(noise(0.02, HI, R, t => Math.exp(-t / 0.004)), HI, 'hp', 4000), 3), HI, 1, 0.0008); },
  brush: R => finish(biquad(noise(0.17, HI, R, t => Math.exp(-t / 0.035) * (0.7 + 0.3 * R())), HI, 'bp', 2900, 0.6), HI, 1, 0.004),
  sweep: R => finish(biquad(noise(0.62, HI, R, t => Math.sin(Math.PI * Math.min(1, t / 0.6)) ** 1.6), HI, 'bp', 3000, 0.7), HI),
  wood: R => finish(modes(buf(0.12, HI), HI, [[820, 1, 0.08], [1960, 0.35, 0.04], [3300, 0.1, 0.02]]), HI, 1, 0.0006),
  fish: R => finish(modes(buf(0.2, HI), HI, [[392, 1, 0.15], [905, 0.3, 0.07], [1600, 0.12, 0.03]]), HI, 1, 0.001),
  clap: R => { const d = buf(0.2, HI); [0, 0.011, 0.021].forEach((t, i) => mix(d, noise(0.15, HI, R, x => Math.exp(-x / (i === 2 ? 0.035 : 0.005))), 0.8, t)); return finish(biquad(d, HI, 'bp', 1500, 0.8), HI); },
  gong: R => { // 大鑼：低沉、慢慢綻開
    const d = modes(buf(3.2, HI), HI, [[98, 0.8, 3.4], [147.5, 0.7, 3], [196.8, 1, 2.8], [262, 0.6, 2.3], [331, 0.5, 2], [418, 0.4, 1.6], [523, 0.3, 1.3], [700, 0.25, 1], [910, 0.2, 0.8], [1260, 0.13, 0.6]]);
    const h = modes(buf(3.2, HI), HI, Array.from({ length: 16 }, () => [1200 + R() * 3300, 0.09, 0.7 + R()]));
    for (let i = 0; i < h.length; i++) h[i] *= 1 - Math.exp(-i / HI / 0.12);
    return finish(mix(d, h), HI, 1, 0.004);
  },
  xluo: R => { // 小鑼：音高往上揚
    const d = buf(0.75, HI), P = [[1, 1, 0.6], [1.53, 0.5, 0.45], [2.31, 0.35, 0.3], [3.2, 0.15, 0.2]];
    for (const [k, a, t6] of P) { let p = 0; for (let i = 0; i < d.length; i++) { const t = i / HI; p += 610 * k * (1.13 - 0.13 * Math.exp(-t / 0.09)) / HI; d[i] += a * Math.sin(TAU * p) * Math.exp(-6.91 * t / t6); } }
    return finish(d, HI, 1, 0.001);
  },
  bo: R => finish(biquad(biquad(noise(0.5, HI, R, t => Math.exp(-t / 0.11) * (0.8 + 0.2 * Math.sin(TAU * 31 * t))), HI, 'hp', 1800), HI, 'lp', 7500), HI, 1, 0.002),
  crash: R => finish(biquad(biquad(noise(1.9, HI, R, t => Math.exp(-t / 0.42)), HI, 'hp', 2200), HI, 'lp', 8500), HI, 1, 0.004),
  crackle: R => { const d = noise(4, HI, R, () => 0.012); for (let i = 0; i < 26; i++) modes(d, HI, [[900 + R() * 2600, 0.15 + R() ** 3 * 0.85, 0.003 + R() * 0.004]], R() * 3.9); return finish(biquad(d, HI, 'lp', 4500), HI); },
  /* ---------- 麻將牌與介面 ---------- */
  // 牌碰牌：硬塑膠短模態
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map(i => ['c' + i, R => finish(tile(buf(0.07, HI), R, 0, 1, 0.12), HI, 1, 0.0003)])),
  // 打牌：塑膠「啪」＋木桌
  ...Object.fromEntries([0, 1, 2, 3, 4].map(i => ['d' + i, R => {
    const d = buf(0.3, HI), v = 0.94 + R() * 0.12;
    modes(d, HI, [[118 * v, 1.0, 0.15], [205 * v, 0.95, 0.12], [342 * v, 0.7, 0.08], [610 * v, 0.55, 0.05], [980 * v, 0.4, 0.032]]);
    mix(d, biquad(noise(0.05, HI, R, t => Math.exp(-t / 0.007)), HI, 'bp', 1900, 0.6), 2);
    tile(d, R, 0, 1.9, 0); tile(d, R, 0.014 + R() * 0.008, 0.5, 0); // 牌邊落下的第二響
    return finish(d, HI, 1, 0.0003);
  }])),
  // 重拍（碰槓胡）
  ...Object.fromEntries([0, 1].map(i => ['h' + i, R => {
    const d = drum(150, 74, 0.03, 0.42, 0.9, R);
    modes(d, HI, [[176, 0.8, 0.2], [298, 0.6, 0.12], [540, 0.45, 0.07], [890, 0.3, 0.04]]);
    tile(d, R, 0, 0.8, 0); tile(d, R, 0.012, 0.5, 0); tile(d, R, 0.026, 0.25, 0);
    return finish(d, HI, 1, 0.0004);
  }])),
  ...Object.fromEntries([0, 1, 2].map(i => ['rub' + i, R => { // 摸牌：指腹擦過桌布再輕點
    let g = 1; const d = noise(0.17, HI, R, t => { if (R() < 0.02) g = 0.45 + R() * 0.55; return g * Math.sin(Math.PI * Math.min(1, t / 0.12)) ** 1.3; });
    biquad(biquad(d, HI, 'bp', 1500 + i * 200, 1), HI, 'lp', 4200); tile(d, R, 0.105, 0.16, 0.05); return finish(d, HI);
  }])),
  wash: R => { // 洗牌：近兩百顆牌互撞＋桌布摩擦
    const n = 2.1, d = buf(n + 0.1, HI), env = t => Math.min(1, t / 0.18) * Math.min(1, (n - t) / 0.5) * (0.62 + 0.38 * Math.sin(TAU * 2.1 * t - 0.9));
    for (let i = 0; i < 280; i++) { const t = R() * (n - 0.08); tile(d, R, t, Math.max(0, env(t)) * (0.25 + R() ** 1.6 * 0.6), 0.25); }
    mix(d, biquad(noise(n, HI, R, t => Math.max(0, env(t))), HI, 'bp', 900, 0.5), 0.3);
    return finish(d, HI);
  },
  dice: R => { const d = buf(0.95, HI); let t = 0, a = 1, g = 0.12; while (t < 0.85) { modes(d, HI, [[(2900 + R() * 500), 0.7 * a, 0.02], [4700 + R() * 700, 0.4 * a, 0.012], [420 + R() * 60, 0.5 * a, 0.03]], t); if (R() < 0.7) modes(d, HI, [[3300 + R() * 500, 0.5 * a, 0.018]], t + 0.02 + R() * 0.02); t += g * (0.75 + R() * 0.4); g *= 0.86; a *= 0.87; if (g < 0.02) break; } return finish(d, HI, 1, 0.0003); },
  ui: R => finish(modes(buf(0.1, HI), HI, [[720, 1, 0.07], [1440, 0.25, 0.035], [2300, 0.12, 0.012]]), HI, 1, 0.0015),
  tick: R => finish(modes(buf(0.06, HI), HI, [[1250, 1, 0.035], [2650, 0.4, 0.018]]), HI, 1, 0.0008),
  swish: R => finish(biquad(noise(0.22, HI, R, t => Math.sin(Math.PI * t / 0.22) ** 2), HI, 'bp', 1300, 0.8), HI),
  rise: R => { const d = noise(0.9, HI, R, t => (t / 0.9) ** 2.4); let y = 0; for (let i = 0; i < d.length; i++) { const c = 0.03 + 0.35 * (i / d.length) ** 2; y += c * (d[i] - y); d[i] = y; } return finish(biquad(d, HI, 'hp', 350), HI); },
  hb: R => { const d = drum(74, 50, 0.03, 0.22, 0.1, R, 0.5); modes(d, HI, [[104, 0.5, 0.12], [156, 0.22, 0.08]]); mix(d, drum(66, 46, 0.03, 0.2, 0.08, R, 0.25), 0.7, 0.23); modes(d, HI, [[96, 0.35, 0.1]], 0.23); return finish(d, HI, 1, 0.004); },
};
function tile(d, R, at, a, wood) {
  const v = 0.9 + R() * 0.22;
  modes(d, HI, [[1480 * v, 0.5 * a, 0.022], [2350 * v, 1 * a, 0.026], [3720 * v, 0.6 * a, 0.017], [5150 * v, 0.28 * a, 0.01], [7300 * v, 0.1 * a, 0.006], ...(wood ? [[410 * v, wood * a * 2, 0.04]] : [])], at);
  return d;
}

export const isDrum = n => n in DRUM;
export const hasInst = n => n in INST || n in DRUM;
// 每 3 個半音取樣一次，其餘以播放速率微移
export const zone = m => 3 * Math.round(m / 3);
export const keyOf = (inst, m) => isDrum(inst) ? inst : inst + ':' + zone(m);
export function bake(key) {
  const [n, m] = key.split(':'), R = rng(hash(key));
  return m === undefined ? DRUM[n](R) : INST[n](hz(+m), R);
}
// 演奏特性：r 釋音秒數、a 起音秒數、ring 讓它自然響完
export const PLAY = {
  ep: { r: 0.25 }, piano: { r: 0.18 }, vib: { ring: 1 }, mar: { ring: 1 }, bell: { ring: 1 }, uke: { r: 0.08 }, nylon: { r: 0.15 }, zheng: { ring: 1 },
  ubass: { r: 0.09 }, sbass: { r: 0.06 }, arp: { r: 0.1 }, stac: { ring: 1 }, pad: { a: 0.45, r: 0.7 }, strs: { a: 0.16, r: 0.35 },
  reed: { a: 0.045, r: 0.1 }, acc: { a: 0.06, r: 0.12 }, flute: { a: 0.06, r: 0.14 }, erhu: { a: 0.07, r: 0.13 }, lead: { a: 0.025, r: 0.18 },
};
