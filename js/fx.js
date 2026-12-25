// 《聽牌夜》動畫特效。只依 getBoundingClientRect，可用於任何 DOM 結構；需載入 fx.css。
// 每個函式都回傳 Promise，且一定會 resolve（不會 reject）。
// 「命中即放行」：discard/claim/callout 等在畫面命中時就 resolve，餘韻自行播完並清除。

const D = document;
const INK = '#1a1420';
const EASE_OUT = 'cubic-bezier(.16,.9,.3,1)';
const EASE_IN = 'cubic-bezier(.6,0,.9,.4)';
const BACK = 'cubic-bezier(.2,1.5,.4,1)';
const MAX_JOBS = 48;
const MAX_PARTS = 420;

let rate = 1;
let forced = null;
let avoidSel = '[data-fx-avoid]';
let host = null;
let layer = null;
const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const isReduced = () => (forced == null ? mq.matches : forced);

const clamp = (v, a, b) => (b < a ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const pick = (a) => a[(Math.random() * a.length) | 0];
const num = (n) => Math.round(n).toLocaleString('en-US');
const elOf = (x) => { if (typeof x === 'string') { try { return D.querySelector(x); } catch (e) { return null; } } return x instanceof Element ? x : null; };
const list = (x) => (x == null ? [] : typeof x === 'string' ? list(elOf(x)) : x instanceof Element || !(Symbol.iterator in Object(x)) ? [x] : Array.from(x));

/* ───────── 工作排程：可加速、可跳過、有逾時保險 ───────── */

const jobs = new Set();
const timers = new Set();
const owners = new WeakMap(); // 同一元素的同類動畫只留最新一個

class Timer {
  constructor(ms, fn) { this.left = Math.max(0, ms); this.fn = fn; timers.add(this); this.arm(); }
  arm() {
    this.t0 = performance.now();
    this.id = setTimeout(() => { timers.delete(this); this.fn(); }, this.left / rate);
  }
  rescale(old) {
    clearTimeout(this.id);
    this.left = Math.max(0, this.left - (performance.now() - this.t0) * old);
    this.arm();
  }
  clear() { clearTimeout(this.id); timers.delete(this); }
}

class Job {
  constructor(cap) {
    this.done = false;
    this.anims = new Set(); this.nodes = new Set(); this.waits = new Set(); this.timers = new Set();
    this.finals = [];
    this.promise = new Promise((r) => { this.go = r; }); // go()：提前放行，餘韻續播
    this.at(cap, () => this.end());
    if (jobs.size >= MAX_JOBS) jobs.values().next().value.end();
    jobs.add(this);
  }
  at(ms, fn) {
    if (this.done) return null;
    const t = new Timer(ms, () => { this.timers.delete(t); fn(); });
    this.timers.add(t);
    return t;
  }
  wait(ms) {
    if (this.done) return Promise.resolve();
    return new Promise((r) => { this.waits.add(r); this.at(ms, () => { this.waits.delete(r); r(); }); });
  }
  anim(el, frames, o = {}) {
    if (this.done || !el || !el.animate) return Promise.resolve();
    let { duration = 200, delay = 0, easing = 'linear', fill = 'both', composite } = o;
    if (isReduced()) {
      frames = frames.filter((f) => 'opacity' in f).map((f) => ({ opacity: f.opacity }));
      if (frames.length < 2) return Promise.resolve();
      duration = Math.min(duration, 140); delay *= 0.5;
    }
    let a;
    try {
      const opt = { duration, delay, easing, fill };
      if (composite) opt.composite = composite;
      a = el.animate(frames, opt);
      a.playbackRate = rate;
    } catch (e) { return Promise.resolve(); }
    this.anims.add(a);
    return new Promise((r) => {
      this.waits.add(r);
      const fin = () => { a.onfinish = a.oncancel = null; if (t) { t.clear(); this.timers.delete(t); } this.waits.delete(r); r(); };
      const t = this.at(duration + delay + 60, fin);
      a.onfinish = a.oncancel = fin;
    });
  }
  // 暫時隱藏呼叫端的元素；不留下任何 inline style
  hide(el) {
    if (this.done || !(el instanceof Element)) return () => {};
    const a = el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1e7, fill: 'both' });
    this.anims.add(a);
    return () => { a.cancel(); this.anims.delete(a); };
  }
  el(cls, css, parent, html) {
    const n = D.createElement('div');
    n.className = cls;
    if (css) Object.assign(n.style, css);
    if (html != null) n.innerHTML = html;
    if (!this.done) { (parent || ensureLayer()).appendChild(n); if (!parent) this.nodes.add(n); }
    return n;
  }
  end() {
    if (this.done) return;
    this.done = true;
    jobs.delete(this);
    this.timers.forEach((t) => t.clear());
    for (const f of this.finals) { try { f(); } catch (e) { /* 元素可能已不存在 */ } }
    this.anims.forEach((a) => { a.onfinish = a.oncancel = null; try { a.cancel(); } catch (e) { /* 已移除 */ } });
    this.nodes.forEach((n) => n.remove());
    this.waits.forEach((r) => r());
    this.waits.clear(); this.anims.clear(); this.nodes.clear(); this.timers.clear();
    this.go();
  }
}

function run(cap, fn, final, own) {
  if (own && own[0] && typeof own[0] === 'object') {
    let m = owners.get(own[0]);
    if (!m) owners.set(own[0], (m = {}));
    if (m[own[1]]) m[own[1]].end();
    own = [m, own[1]];
  } else own = null;
  const j = new Job(cap);
  if (own) own[0][own[1]] = j;
  if (final) j.finals.push(final);
  if (own) j.finals.push(() => { if (own[0][own[1]] === j) delete own[0][own[1]]; });
  if (D.hidden || !D.body) { j.end(); return j.promise; }
  const oops = (e) => { console.warn('[fx]', e); j.end(); };
  try { Promise.resolve(fn(j)).then(() => j.end(), oops); } catch (e) { oops(e); }
  return j.promise;
}

/** 設定倍速（進行中的動畫立即套用）；不帶參數則回傳目前倍速。 */
export function speed(x) {
  if (x === undefined) return rate;
  const old = rate;
  rate = clamp(Number(x) || 1, 0.1, 20);
  if (rate === old) return rate;
  [...timers].forEach((t) => t.rescale(old));
  jobs.forEach((j) => j.anims.forEach((a) => { try { a.updatePlaybackRate(rate); } catch (e) { /* 略 */ } }));
  return rate;
}
/** 立即完成所有進行中的動畫（ambient 除外）。 */
export function skip() {
  [...jobs].forEach((j) => j.end());
  clearParticles();
  return Promise.resolve();
}
/** true/false 強制開關減少動態；null 跟隨系統。 */
export function reduced(v) { if (v !== undefined) { forced = v; wake(); } return isReduced(); }
/** 設定 speech 要避開的元素選擇器。 */
export function avoid(sel) { avoidSel = sel; }
/** 指定特效圖層掛在哪個元素（預設 body；開 <dialog> 時可改掛 dialog）。 */
export function mount(el) { host = el; if (layer) (el || D.body).appendChild(layer); }
/** 先記下元素位置，重繪 DOM 後仍可把結果當作 from/to 傳入。 */
export function rectOf(el) { return pose(el); }

D.addEventListener('visibilitychange', () => { if (D.hidden) skip(); });

/* ───────── 省電：沒人碰、切到背景、被抽屜或結算蓋住、低電量時，裝飾動畫停掉 ───────── */

const REST = 20000;            // 幾毫秒沒碰就讓背景粒子和眨眼休息
let touched = performance.now(), low = false, lifeT = 0;
const wakers = new Set();      // 休息中的背景粒子，被叫醒時重新開始
const resting = () => D.hidden || isReduced() || low || performance.now() - touched > REST;
const covered = () => !!D.querySelector('#sheets .sheet-wrap, [data-over]:not([hidden])');
function wake() { [...wakers].forEach((f) => f()); live(); }
for (const t of ['pointerdown', 'keydown', 'touchend']) addEventListener(t, () => { const was = resting(); touched = performance.now(); if (was) wake(); }, { capture: true, passive: true });
D.addEventListener('visibilitychange', () => { clearTimeout(lifeT); lifeT = 0; if (!D.hidden) { touched = performance.now(); wake(); } });
// 電量低於兩成又沒在充電（Android 才查得到；iPhone 的低耗電模式改看每秒張數，見 ambient）
try { navigator.getBattery?.().then((b) => { const f = () => { low = b.level < 0.2 && !b.charging; if (!low) wake(); }; b.onlevelchange = b.onchargingchange = f; f(); }, () => {}); } catch (e) { /* 不支援 */ }
// iPhone 低耗電模式會把網頁鎖在每秒 30 張：量到就不播背景粒子（只關這個，出牌動畫不降級）
let half = false;
function gauge() {
  const a = []; let p = 0, n = 0;
  const f = (now) => { if (D.hidden) return; if (p) a.push(now - p); p = now; if (++n < 14) return void requestAnimationFrame(f); a.sort((x, y) => x - y); const was = half; half = a[2] > 28; if (was && !half) wake(); };
  requestAnimationFrame(f);
}
/** 測試用：是否正在休息 */
export const idle = () => resting();

// 眨眼與燈閃：每隔幾秒挑一個動一下，平常一格都不重畫
const BLINK = [{ transform: 'scaleY(1)' }, { transform: 'scaleY(.08)', offset: 0.5 }, { transform: 'scaleY(1)' }];
const FLICK = [{ opacity: 1 }, { opacity: 0.35, offset: 0.25 }, { opacity: 1, offset: 0.5 }, { opacity: 0.6, offset: 0.7 }, { opacity: 1 }];
function live() {
  clearTimeout(lifeT); lifeT = 0;
  if (resting()) return;
  lifeT = setTimeout(() => {
    try {
      const cover = covered(), seen = (e) => { const r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight && !e.closest('.shade, .cr-pic, .st-act:not(.talk)') && (!cover || !e.closest('.tb > .sp')); };
      const eyes = [...D.querySelectorAll('svg .eyes')].filter(seen), lamps = [...D.querySelectorAll('.bg svg .neon, .bg svg .lamp, .tt-logo .neon')];
      if (eyes.length) pick(eyes).animate(BLINK, { duration: 170 });
      if (lamps.length && Math.random() < 0.6) pick(lamps).animate(FLICK, { duration: 260, easing: 'steps(5)' });
    } catch (e) { /* 裝飾而已 */ }
    live();
  }, 1600 + Math.random() * 2600);
}
live();

/* ───────── 圖層與定位 ───────── */

function ensureLayer() {
  if (layer && layer.isConnected) return layer;
  if (!layer) {
    layer = D.createElement('div');
    layer.className = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.appendChild(cv);
  }
  (host && host.isConnected ? host : D.body).appendChild(layer);
  return layer;
}
function view() {
  const r = ensureLayer().getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width || innerWidth, h: r.height || innerHeight };
}
function angleOf(el) {
  let a = 0;
  for (let n = el; n && n !== D.documentElement; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.transform && s.transform !== 'none') { const m = new DOMMatrixReadOnly(s.transform); a += Math.atan2(m.b, m.a) * 57.29578; }
    if (s.rotate && s.rotate !== 'none') a += parseFloat(s.rotate) || 0;
  }
  a = ((a + 180) % 360 + 360) % 360 - 180;
  return Math.abs(a) < 0.5 ? 0 : a;
}
// → {x,y 中心（圖層座標）, w,h 未旋轉尺寸, rot, el, ok}
function pose(t) {
  if (t && t.isPose) return t;
  if (typeof t === 'string') t = elOf(t);
  const v = view();
  const p = { isPose: true, x: v.w / 2, y: v.h / 2, w: 40, h: 54, rot: 0, el: null, ok: false };
  if (!t) return p;
  if (t instanceof Element) {
    p.el = t;
    if (!t.isConnected) return p;
    const r = t.getBoundingClientRect();
    if (!r.width && !r.height) return p;
    p.x = r.left + r.width / 2 - v.x; p.y = r.top + r.height / 2 - v.y;
    p.rot = angleOf(t); p.w = r.width; p.h = r.height;
    const q = Math.abs(p.rot) % 180;
    if (q > 45 && q < 135) { p.w = r.height; p.h = r.width; }
    if (q % 90 > 2 && q % 90 < 88 && t.offsetWidth) { p.w = t.offsetWidth; p.h = t.offsetHeight; }
    p.ok = true;
    return p;
  }
  const w = t.width || t.w || 0, h = t.height || t.h || 0;
  p.x = (t.left ?? t.x ?? 0) + w / 2 - v.x; p.y = (t.top ?? t.y ?? 0) + h / 2 - v.y;
  if (w) p.w = w; if (h) p.h = h;
  p.ok = true;
  return p;
}
const tileLike = (p) => p.ok && p.w <= 130 && p.h <= 170 && p.h / p.w > 0.55 && p.h / p.w < 2.1 && Math.abs(p.h / p.w - 1) > 0.09; // 正方形多半是頭像或容器

function fill(node, html, src) {
  if (typeof html === 'string') node.innerHTML = html;
  else if (html instanceof Node) node.appendChild(html.cloneNode(true));
  else if (src && src.el) {
    const c = src.el.cloneNode(true);
    c.removeAttribute('id');
    Object.assign(c.style, { position: 'static', margin: 0, width: '100%', height: '100%', transform: 'none', rotate: 'none', scale: 'none', translate: 'none', visibility: 'visible', opacity: 1 });
    node.appendChild(c);
  } else node.classList.add('fx-blank');
}
// 牌飛到容器時，用來源大小落在容器中央
function landing(A, B) {
  if (tileLike(B)) return B;
  const s = tileLike(A) ? A : { w: 34, h: 46 };
  const k = B.ok ? Math.min(1, (B.h / s.h) || 1, (B.w / s.w) || 1) : 1;
  return { ...B, w: s.w * Math.max(k, 0.5), h: s.h * Math.max(k, 0.5) };
}
function flyer(j, html, A, B) {
  const n = j.el('fx-tile', { left: `${B.x - B.w / 2}px`, top: `${B.y - B.h / 2}px`, width: `${B.w}px`, height: `${B.h}px` });
  fill(n, html, A);
  return n;
}
const outCubic = (t) => 1 - (1 - t) ** 3;
const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const inQuad = (t) => t * t;
// 由 A 到 B 的拋物線（node 本體已放在 base 位置）
function arc(A, B, base, { lift = 0, spin = 0, bump = 0, ease = outCubic, steps = 10, sb = 1 } = {}) {
  const f = [];
  const dr = ((B.rot - A.rot + 540) % 360) - 180;
  const sA = A.w / base.w, sB = (B.w / base.w) * sb;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, e = ease(t), up = Math.sin(Math.PI * t);
    const x = lerp(A.x, B.x, e) - base.x, y = lerp(A.y, B.y, e) - base.y - lift * up;
    f.push({ transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${(A.rot + dr * e + spin * up).toFixed(1)}deg) scale(${(lerp(sA, sB, e) + bump * up).toFixed(3)})` });
  }
  return f;
}
const at = (B, sx = 1, sy = sx, dy = 0) => ({ transform: `translate(0px,${dy}px) rotate(${B.rot}deg) scale(${sx},${sy})` });

/* ───────── 粒子（全部特效共用一張 canvas） ───────── */

const cv = D.createElement('canvas');
cv.className = 'fx-canvas';
let ctx = null, parts = [], raf = 0, last = 0, cw = 0, ch = 0;

const sprites = {};
function sprite(key, size, draw) {
  if (sprites[key]) return sprites[key];
  const c = D.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.translate(size / 2, size / 2);
  draw(g, size / 2);
  return (sprites[key] = c);
}
const glow = (col) => sprite('g' + col, 64, (g, r) => {
  const k = g.createRadialGradient(0, 0, 0, 0, 0, r);
  k.addColorStop(0, '#fff'); k.addColorStop(0.18, col); k.addColorStop(0.45, col + '55'); k.addColorStop(1, col + '00');
  g.fillStyle = k; g.fillRect(-r, -r, r * 2, r * 2);
});
const soft = (col) => sprite('s' + col, 128, (g, r) => {
  const k = g.createRadialGradient(0, 0, 0, 0, 0, r);
  k.addColorStop(0, col + 'cc'); k.addColorStop(0.5, col + '55'); k.addColorStop(1, col + '00');
  g.fillStyle = k; g.fillRect(-r, -r, r * 2, r * 2);
});
const bokeh = (col) => sprite('b' + col, 96, (g, r) => {
  const k = g.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 0.95);
  k.addColorStop(0, col + '44'); k.addColorStop(0.85, col + '88'); k.addColorStop(1, col + '00');
  g.fillStyle = k; g.fillRect(-r, -r, r * 2, r * 2);
});
// 雲煙：多個圓疊出不規則邊緣
const puff = (col) => sprite('p' + col, 128, (g, r) => {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, d = i ? r * 0.34 : 0, x = Math.cos(a) * d, y = Math.sin(a) * d, q = r * (i ? 0.36 + (i % 3) * 0.08 : 0.55);
    const k = g.createRadialGradient(x, y, 0, x, y, q);
    k.addColorStop(0, col + '66'); k.addColorStop(0.6, col + '33'); k.addColorStop(1, col + '00');
    g.fillStyle = k; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill();
  }
});
const coinSp = () => sprite('coin', 64, (g, r) => {
  g.fillStyle = INK; g.beginPath(); g.arc(0, 0, r * 0.98, 0, 7); g.fill();
  g.fillStyle = '#e0912a'; g.beginPath(); g.arc(0, 0, r * 0.84, 0, 7); g.fill();
  g.fillStyle = '#ffc95c'; g.beginPath(); g.arc(-r * 0.06, -r * 0.08, r * 0.72, 0, 7); g.fill();
  g.fillStyle = '#b36a1c'; g.fillRect(-r * 0.24, -r * 0.24, r * 0.48, r * 0.48);
  g.fillStyle = INK; g.fillRect(-r * 0.17, -r * 0.17, r * 0.34, r * 0.34);
  g.strokeStyle = '#fff3dc'; g.lineWidth = r * 0.1; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, r * 0.6, 3.4, 4.5); g.stroke();
});
const starPath = (g, r, k = 0.46) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * k : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
const starSp = (col) => sprite('st' + col, 64, (g, r) => {
  g.lineJoin = 'round'; starPath(g, r * 0.8); g.strokeStyle = INK; g.lineWidth = r * 0.32; g.stroke(); g.fillStyle = col; g.fill();
  g.fillStyle = '#ffffff99'; g.beginPath(); g.arc(-r * 0.16, -r * 0.2, r * 0.14, 0, 7); g.fill();
});
const petalSp = (a, b) => sprite('pt' + a, 64, (g, r) => {
  const k = g.createLinearGradient(0, -r, 0, r); k.addColorStop(0, a); k.addColorStop(1, b);
  g.fillStyle = k; g.beginPath(); g.moveTo(0, r * 0.9);
  g.bezierCurveTo(-r * 0.9, r * 0.2, -r * 0.6, -r * 0.8, -r * 0.12, -r * 0.8); g.lineTo(0, -r * 0.6); g.lineTo(r * 0.12, -r * 0.8);
  g.bezierCurveTo(r * 0.6, -r * 0.8, r * 0.9, r * 0.2, 0, r * 0.9); g.fill();
  g.strokeStyle = '#ffffff77'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, r * 0.7); g.lineTo(0, -r * 0.3); g.stroke();
});

function fitCanvas() {
  const v = view(), dpr = Math.min(2, devicePixelRatio || 1);
  cw = v.w; ch = v.h;
  const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  ctx = ctx || cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function emit(p) {
  if (parts.length >= MAX_PARTS || isReduced() || D.hidden) return;
  parts.push(Object.assign({ t: 0, delay: 0, vx: 0, vy: 0, g: 0, drag: 0, rot: 0, vr: 0, s0: 10, s1: 10, a: 1, fade: 0.4, flip: 0 }, p));
  if (!raf) { fitCanvas(); cv.style.display = 'block'; last = performance.now(); raf = requestAnimationFrame(tick); }
}
function clearParticles() {
  parts = [];
  cancelAnimationFrame(raf); raf = 0;
  if (ctx) ctx.clearRect(0, 0, cw, ch);
  cv.style.display = 'none';
}
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000) * rate;
  last = now;
  ctx.clearRect(0, 0, cw, ch);
  let n = 0;
  const dpr = cv.width / cw;
  for (const p of parts) {
    if (p.delay > 0) { p.delay -= dt; parts[n++] = p; continue; }
    p.t += dt;
    const k = p.t / p.life;
    if (k >= 1 || p.y > ch + 80) { if (p.end) p.end(p); continue; }
    if (p.path) {
      const e = inOut(k), u = 1 - e, q = p.path;
      p.x = u * u * q[0] + 2 * u * e * q[2] + e * e * q[4]; p.y = u * u * q[1] + 2 * u * e * q[3] + e * e * q[5];
    } else {
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.g * dt;
      p.x += (p.vx + (p.sway ? Math.sin(p.t * 3 + p.rot) * p.sway : 0)) * dt; p.y += p.vy * dt;
    }
    p.rot += p.vr * dt;
    const s = lerp(p.s0, p.s1, outCubic(k));
    ctx.globalAlpha = p.a * (k > 1 - p.fade ? (1 - k) / p.fade : 1);
    ctx.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
    if (p.streak) { // 火花拖尾
      const m = Math.hypot(p.vx, p.vy) || 1, L = Math.min(p.streak, m * 0.045) + 1;
      ctx.strokeStyle = p.col; ctx.lineWidth = s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - (p.vx / m) * L, p.y - (p.vy / m) * L); ctx.stroke();
    } else {
      const c = Math.cos(p.rot), si = Math.sin(p.rot), f = p.flip ? Math.cos(p.t * p.flip + p.ph) : 1;
      ctx.setTransform(dpr * c, dpr * si, -dpr * si * f, dpr * c * f, dpr * p.x, dpr * p.y);
      if (p.img) ctx.drawImage(p.img, -s / 2, -s / 2, s, s);
      else { ctx.fillStyle = f < 0 ? p.col2 : p.col; ctx.fillRect(-s / 2, -s / 3, s, s / 1.5); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    parts[n++] = p;
  }
  parts.length = n;
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (n) raf = requestAnimationFrame(tick); else clearParticles();
}

const WARM = ['#ffb84d', '#fff3dc', '#ff8a3d'];
const PAPER = [['#ff4f5e', '#b52a3f'], ['#ffb84d', '#c77a1d'], ['#35c9b8', '#1c7d78'], ['#fff3dc', '#cdb893'], ['#7a6cf0', '#4a3fae']];
const LIFE = { spark: 420, coin: 900, star: 700, petal: 1500, smoke: 700 };

function spray(kind, x0, y0, n, pow = 1, r = 0) { // r：起始半徑，避免蓋住主體
  for (let i = 0; i < n; i++) {
    const a = rnd(6.283), v = rnd(0.35, 1) * pow, cx = Math.cos(a), sy = Math.sin(a), x = x0 + cx * r, y = y0 + sy * r;
    if (kind === 'spark') {
      emit(i % 4 === 0
        ? { x, y, vx: cx * v * 190, vy: sy * v * 190, drag: 3, g: 260, life: rnd(0.25, 0.5), s0: rnd(12, 22), s1: 3, img: glow('#ffb84d'), add: 1 }
        : { x, y, vx: cx * v * 560, vy: sy * v * 560, drag: 5, g: 420, life: rnd(0.2, 0.42), s0: rnd(2, 4), s1: 0.8, col: pick(WARM), streak: 26 });
    } else if (kind === 'coin') {
      emit({ x, y, vx: cx * v * 210, vy: -rnd(200, 480) * pow, g: 1250, drag: 0.4, life: rnd(0.7, 0.95), s0: rnd(15, 24), s1: 18, img: coinSp(), flip: rnd(9, 17), ph: rnd(6), rot: rnd(6), vr: rnd(-3, 3), fade: 0.2 });
    } else if (kind === 'star') {
      emit({ x, y, vx: cx * v * 330, vy: sy * v * 330 - 60, drag: 3, g: 300, life: rnd(0.45, 0.72), s0: rnd(12, 26), s1: 5, img: starSp(pick(['#ffb84d', '#fff3dc', '#ffd98a'])), rot: rnd(6), vr: rnd(-7, 7) });
    } else if (kind === 'petal') {
      emit({ x, y, vx: cx * v * 230, vy: sy * v * 200 - 110, drag: 1.9, g: 150, life: rnd(1, 1.55), s0: rnd(12, 21), s1: 12, img: pick([petalSp('#ffd3d8', '#ff7f94'), petalSp('#fff3dc', '#ffb3b8')]), flip: rnd(3, 6), ph: rnd(6), rot: rnd(6), vr: rnd(-3, 3), sway: 34 });
    } else {
      emit({ x: x + cx * 16, y: y + sy * 8, vx: cx * v * 120, vy: sy * v * 60 - 26, drag: 3.4, life: rnd(0.4, 0.72), s0: rnd(16, 28), s1: rnd(46, 84), a: 0.55, img: puff('#d9cbb8'), rot: rnd(6), vr: rnd(-0.6, 0.6), fade: 0.8 });
    }
  }
}

/** kind: spark coin star petal smoke；opts {count, power} */
export function burst(el, kind = 'spark', opts = {}) {
  return run(2500, (j) => {
    if (isReduced()) return null;
    const p = pose(el);
    spray(kind, p.x, p.y, opts.count || { spark: 22, coin: 14, star: 14, petal: 18, smoke: 9 }[kind] || 14, opts.power || 1);
    return j.wait(LIFE[kind] || 600);
  });
}
export function confetti() {
  return run(4000, (j) => {
    if (isReduced()) return null;
    const v = view();
    for (let i = 0; i < 120; i++) {
      const L = i % 2, c = pick(PAPER), sp = rnd(0.55, 1), a = rnd(0.2, 0.62);
      emit({ x: L ? -8 : v.w + 8, y: v.h * 0.72, vx: (L ? 1 : -1) * Math.sin(a) * sp * 1150, vy: -Math.cos(a) * sp * 1450, drag: 1.7, g: 620, life: rnd(1.7, 2.6), delay: rnd(0.16), s0: rnd(8, 13), s1: 9, col: c[0], col2: c[1], flip: rnd(5, 12), ph: rnd(6), rot: rnd(6), vr: rnd(-4, 4), sway: 46, fade: 0.25 });
    }
    return j.wait(2200);
  });
}

/* ───────── 牌的動作 ───────── */

let shakeJob = null;
/** level 0.4～3；目標為 [data-fx-shake]，否則 #app，再否則 body 第一個區塊。 */
export function shake(level = 1) {
  const el = D.querySelector('[data-fx-shake]') || D.getElementById('app') || D.querySelector('body > :not(.fx-layer):not(script):not(style)');
  if (!el || isReduced() || !(level > 0)) return Promise.resolve();
  if (shakeJob && !shakeJob.done) { if (shakeJob.level > level) return Promise.resolve(); shakeJob.end(); }
  return run(1200, (j) => {
    shakeJob = j; j.level = level;
    const amp = 3.2 * level, n = 4 + Math.round(level * 2), f = [{ transform: 'translate(0px,0px)' }];
    for (let i = 1; i < n; i++) {
      const k = amp * (1 - i / n) ** 1.4, s = i % 2 ? 1 : -1;
      f.push({ transform: `translate(${(s * k * rnd(0.35, 0.8)).toFixed(1)}px,${(s * k).toFixed(1)}px) rotate(${(s * k * 0.035).toFixed(3)}deg)` });
    }
    f.push({ transform: 'translate(0px,0px)' });
    return j.anim(el, f, { duration: 90 + level * 90, fill: 'none', composite: 'add' });
  });
}

/** 牌牆升起：el 的子元素依序推出。 */
export function buildWall(el) {
  if (typeof el === 'string') el = elOf(el);
  return run(2000, (j) => {
    const kids = el && el.children && el.children.length ? [...el.children] : list(el);
    const per = Math.min(18, 420 / Math.max(1, kids.length));
    return Promise.all(kids.map((k, i) => j.anim(k, [
      { transform: 'translate(0px,26px) scale(.7)', opacity: 0 },
      { transform: 'translate(0px,-5px) scale(1.05)', opacity: 1, offset: 0.65 },
      { transform: 'none', opacity: 1 },
    ], { duration: 220, delay: i * per, easing: 'ease-out', fill: 'backwards' })));
  });
}

/**
 * toEls：牌元素陣列、每座位一個陣列的二維陣列，或座位容器陣列。
 * html：字串、陣列或 (i)=>html；預設用牌背色塊。
 */
export function dealTiles(fromEl, toEls, html) {
  return run(5000, async (j) => {
    let rows = list(toEls);
    let packs = [];
    const chunk = (a) => { const o = []; for (let i = 0; i < a.length; i += 4) o.push(a.slice(i, i + 4)); return o; };
    if (rows.length && (Array.isArray(rows[0]) || rows[0] instanceof NodeList || rows[0] instanceof HTMLCollection)) {
      const s = rows.map((r) => chunk([...r]));
      for (let i = 0; i < Math.max(...s.map((r) => r.length)); i++) s.forEach((r) => r[i] && packs.push(r[i]));
    } else packs = chunk(rows);
    const A = pose(fromEl), V = view();
    let items = packs.map((pk) => pk.map((el) => ({ el, B: pose(el) })));
    if (items.length && (rows.length <= 4 && !Array.isArray(rows[0]) || !items.flat().some((x) => tileLike(x.B)))) { // 容器：每家四輪、每輪四張
      const seats = items.flat(); items = [];
      for (let r = 0; r < 4; r++) for (const s of seats) {
        const c = Math.cos(s.B.rot * 0.01745), sn = Math.sin(s.B.rot * 0.01745);
        items.push([0, 1, 2, 3].map((k) => { const o = (k - 1.5) * 24; return { box: 1, B: { ...s.B, x: clamp(s.B.x, 52, V.w - 52) + o * c, y: s.B.y + o * sn, w: 24, h: 32 } }; }));
      }
    }
    if (isReduced()) { await Promise.all(items.flat().map((x) => j.anim(x.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, fill: 'none' }))); return; }
    const gap = Math.min(70, 1100 / Math.max(1, items.length));
    let i = 0;
    const src = { ...A, w: tileLike(A) ? A.w : 24, h: tileLike(A) ? A.h : 32 };
    const all = [];
    items.forEach((pk, g) => pk.forEach((x, k) => {
      const idx = i++;
      if (!x.B.ok) return;
      const show = x.el ? j.hide(x.el) : () => {};
      const h = typeof html === 'function' ? html(idx) : Array.isArray(html) ? html[idx] : html;
      all.push(j.wait(g * gap + k * 9).then(async () => {
        if (j.done) return;
        const n = flyer(j, h, { ...src, el: null }, x.B);
        await j.anim(n, arc({ ...src, x: src.x + (k - 1.5) * src.w * 0.9 }, x.B, x.B, { lift: 22, bump: 0.12, steps: 6 }), { duration: 190 });
        show();
        if (x.el) j.anim(x.el, [{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 90, fill: 'none', composite: 'add' });
        n.remove(); j.nodes.delete(n);
      }));
    }));
    await Promise.all(all);
  });
}

/** 摸牌：toEl 為手牌中已排好的那張（飛行時自動隱藏）或手牌容器。 */
export function draw(fromEl, toEl, html) {
  return run(1200, async (j) => {
    const A0 = pose(fromEl), B = landing(A0, pose(toEl));
    if (!B.ok) return;
    if (isReduced()) { await j.anim(B.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: 'none' }); return; }
    const A = tileLike(A0) ? A0 : { ...A0, w: B.w * 0.7, h: B.h * 0.7 };
    if (tileLike(pose(toEl))) j.hide(B.el);
    const n = flyer(j, html, html == null ? { el: tileLike(B) ? B.el : null } : A, B);
    const up = { ...B, y: B.y - Math.min(16, B.h * 0.25) };
    await j.anim(n, arc({ ...A, rot: B.rot }, up, B, { lift: 10, bump: 0.06, steps: 8 }), { duration: 170 });
    j.go();
    const d = up.y - B.y;
    await j.anim(n, [at(B, 1, 1, d), { ...at(B, 1.03, 0.95, 1), offset: 0.6 }, at(B)], { duration: 110, easing: 'ease-in' });
  });
}

/** 打牌：toEl 為牌河中已放好的那張（飛行時自動隱藏）或牌河容器。落桌瞬間 resolve。 */
export function discard(fromEl, toEl, html) {
  return run(1200, async (j) => {
    const A0 = pose(fromEl), T = pose(toEl), B = landing(A0, T);
    if (!T.ok) return;
    if (isReduced()) { await j.anim(B.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: 'none' }); return; }
    const A = tileLike(A0) ? A0 : { ...A0, w: B.w * 1.1, h: B.h * 1.1 };
    if (tileLike(T)) {
      j.hide(B.el);   // 牌河的最後一張會放大顯示：直接落成那個大小，落桌時才不會再跳一下
      const g = T.el.firstElementChild?.getBoundingClientRect(); if (!T.rot && g && g.width > B.w && g.width < B.w * 2) { B.w = g.width; B.h = g.height; }
    }
    flying = j;
    const sh = j.el('fx-shadow', { left: `${B.x - B.w * 0.7}px`, top: `${B.y - B.h * 0.4}px`, width: `${B.w * 1.4}px`, height: `${B.h}px` });
    const n = flyer(j, html, html == null && !A0.el ? { el: tileLike(T) ? T.el : null } : A0, B);
    const dist = Math.hypot(A.x - B.x, A.y - B.y), dur = clamp(130 + dist * 0.22, 160, 230);
    j.anim(sh, [{ transform: `translate(${A.x - B.x}px,${A.y - B.y + 20}px) scale(1.3)`, opacity: 0.25 }, { transform: 'translate(0px,3px) scale(1)', opacity: 0.8 }], { duration: dur, easing: 'ease-out' });
    await j.anim(n, arc(A, B, B, { lift: clamp(dist * 0.16, 18, 54), spin: (B.x < A.x ? -1 : 1) * 14, bump: 0.32, ease: (t) => t * 0.45 + outCubic(t) * 0.55 }), { duration: dur });
    j.go();
    if (j.done) return;
    for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1; emit({ x: B.x + s * B.w * 0.4, y: B.y + B.h * 0.4, vx: s * rnd(40, 120), vy: -rnd(8, 34), drag: 4, life: rnd(0.22, 0.36), s0: 7, s1: rnd(20, 30), a: 0.45, img: puff('#fff3dc'), fade: 0.8 }); }
    shake(0.4);
    await j.anim(n, [at(B, 1.1, 0.88, 1), { ...at(B, 0.96, 1.05, -5), offset: 0.4 }, { ...at(B, 1.03, 0.97, 0), offset: 0.75 }, at(B)], { duration: 170, easing: 'ease-out' });
  });
}

let flying = null;   // 還在桌面彈動的那張打出的牌
const KIND_COL = { chi: '#35c9b8', pong: '#ffb84d', kong: '#ff4f5e', ankong: '#ff4f5e', addkong: '#ff4f5e' };
const ringSVG = (c) => `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="82" fill="none" stroke="${INK}" stroke-width="16" opacity=".5"/><circle cx="100" cy="100" r="82" fill="none" stroke="${c}" stroke-width="9"/><circle cx="100" cy="100" r="66" fill="none" stroke="#fff3dc" stroke-width="3" stroke-dasharray="26 18"/></svg>`;
function ring(j, x, y, size, col, dur = 260) {
  const r = j.el('fx-ring', { left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px` }, null, ringSVG(col));
  return j.anim(r, [{ transform: 'scale(.25)', opacity: 1 }, { transform: 'scale(1) rotate(20deg)', opacity: 0 }], { duration: dur, easing: 'ease-out' });
}

/**
 * els：[被吃碰的牌, ...手上的牌]，元素、rectOf() 或 {from, html}。
 * toEl：副露（子元素會逐張對位並暫時隱藏）或副露區容器。拍合瞬間 resolve。
 */
export function claim(els, toEl, kind = 'pong') {
  flying?.end();   // 剛落桌的牌馬上被叫走：先收掉餘韻，同一張牌才不會出現兩次
  return run(1600, async (j) => {
    const src = list(els).map((e) => (e && e.from !== undefined && !(e instanceof Element) ? { A: pose(e.from), html: e.html } : { A: pose(e) })).filter((s) => s.A.ok);
    const T = pose(toEl);
    if (!src.length || !T.ok) return;
    if (isReduced()) { await j.anim(T.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, fill: 'none' }); return; }
    const n = src.length;
    let slots, box = T.el ? [...T.el.children] : [];
    if (box.length === 1 && box[0].children.length >= n) box = [...box[0].children];
    box = box.slice(-n);
    const boxP = box.map(pose);
    let cIdx = n > 2 ? 1 : 0;
    if (box.length === n && boxP.every(tileLike)) {
      slots = boxP;
      const m = box.findIndex((b) => b.matches('[data-claimed],.claimed'));
      if (m >= 0) cIdx = m;
      box.forEach((b) => j.hide(b));
    } else {
      const ref = tileLike(src[0].A) ? src[0].A : { w: 28, h: 38 };
      const k = clamp(T.h / ref.h, 0.6, 1), w = ref.w * k, h = ref.h * k, a = T.rot * 0.01745;
      slots = src.map((_, i) => { const o = (i - (n - 1) / 2) * w; return { ...T, el: null, x: T.x + o * Math.cos(a), y: T.y + o * Math.sin(a), w, h }; });
    }
    const order = [cIdx, ...slots.map((_, i) => i).filter((i) => i !== cIdx)];
    const c = Math.cos(T.rot * 0.01745), sn = Math.sin(T.rot * 0.01745);
    const mid = { x: slots.reduce((a, s) => a + s.x, 0) / n, y: slots.reduce((a, s) => a + s.y, 0) / n };
    const V = view(), xs = slots.map((q, i) => q.x + Math.sign(i - cIdx) * 20 * c);
    const hw = slots[0].w * 0.62, sx = Math.max(0, hw - Math.min(...xs)) - Math.max(0, Math.max(...xs) + hw - V.w);
    const fly = src.map((s, i) => {
      const B = slots[order[i]], side = Math.sign(order[i] - cIdx);
      if (s.A.el && s.A.el.isConnected) j.hide(s.A.el);
      const node = flyer(j, s.html, s.A, B);
      node.style.zIndex = i ? 1 : 2;
      const up = { ...B, x: B.x + side * 20 * c + sx, y: B.y + side * 20 * sn - (i ? 6 : 34) };
      const sb = i ? 1.15 : 1.65;
      j.anim(node, arc(s.A, up, B, { lift: i ? 8 : 40, spin: i ? 0 : 24, steps: 8, sb }), { duration: 170 });
      return { node, B, up, sb };
    });
    await j.wait(175);
    if (j.done) return;
    await Promise.all(fly.map((f) => j.anim(f.node, [
      { transform: `translate(${f.up.x - f.B.x}px,${f.up.y - f.B.y}px) rotate(${f.B.rot}deg) scale(${f.sb})` },
      at(f.B, 0.96),
    ], { duration: 80, easing: EASE_IN })));
    if (j.done) return;
    j.go();
    const col = KIND_COL[kind] || KIND_COL.pong, big = /kong/.test(kind);
    spray('spark', mid.x, mid.y, big ? 26 : 16, big ? 1 : 0.75);
    spray('smoke', mid.x, mid.y + 8, big ? 7 : 4, 0.8);
    shake(big ? 1.6 : 0.9);
    ring(j, mid.x, mid.y, big ? 210 : 150, col);
    await Promise.all(fly.map((f) => j.anim(f.node, [at(f.B, 0.96), { ...at(f.B, 1.08, 1.08, -3), offset: 0.45 }, at(f.B)], { duration: 200, easing: 'ease-out' })));
  });
}

/* ───────── 書法大字 ───────── */

// 毛筆橫掃：主體＋兩端飛白＋墨點（固定種子，圖形可重複使用）
const brushCache = {};
function brush(col, seed = 7) {
  const key = col + seed;
  if (brushCache[key]) return brushCache[key];
  let s = seed;
  const r = (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };
  let body = '';
  for (let i = 0; i < 17; i++) { // 一束束筆毛
    const k = i / 16, y = 34 + k * 92, bow = Math.sin(k * Math.PI);
    const x0 = 34 - bow * 20 + r(0, 16), x1 = 366 + bow * 18 - r(0, 46) - (i % 3 === 0 ? 24 : 0), w = 4.5 + bow * 5;
    const dy = r(-4, 4);
    body += `<path d="M${x0.toFixed(0)} ${(y + 5).toFixed(0)}Q200 ${(y - 13 + dy).toFixed(0)} ${x1.toFixed(0)} ${(y - 4 + dy).toFixed(0)}" stroke-width="${w.toFixed(1)}"/>`;
  }
  let dots = '';
  for (let i = 0; i < 13; i++) { const L = i % 3 === 0; dots += `<circle cx="${(L ? r(2, 40) : r(330, 398)).toFixed(0)}" cy="${r(14, 146).toFixed(0)}" r="${r(1.2, 5.5).toFixed(1)}"/>`; }
  return (brushCache[key] = `<svg viewBox="0 0 400 160" preserveAspectRatio="none"><g fill="none" stroke="${col}" stroke-linecap="round">${body}</g><path d="M42 50Q200 22 338 44Q352 84 330 112Q200 126 46 112Q30 82 42 50Z" fill="${col}"/><g fill="${col}">${dots}</g></svg>`);
}
// 集中線：由外往內的不等長楔形
const rayCache = {};
function rays(col, n = 34, inner = 0.4) {
  const key = col + n + inner;
  if (rayCache[key]) return rayCache[key];
  let p = '';
  for (let i = 0; i < n; i++) {
    const a = ((i + ((i * 7) % 5) * 0.14) / n) * 6.283, w = 0.012 + ((i * 13) % 7) * 0.0058, q = 200 * (inner + ((i * 11) % 9) * 0.03);
    p += `M${(200 + Math.cos(a) * q).toFixed(1)} ${(200 + Math.sin(a) * q).toFixed(1)}L${(200 + Math.cos(a - w) * 290).toFixed(1)} ${(200 + Math.sin(a - w) * 290).toFixed(1)}L${(200 + Math.cos(a + w) * 290).toFixed(1)} ${(200 + Math.sin(a + w) * 290).toFixed(1)}Z`;
  }
  return (rayCache[key] = `<svg viewBox="0 0 400 400"><path d="${p}" fill="${col}"/></svg>`);
}
function glyphs(j, parent, text, size) {
  return [...text].map((c, i) => {
    const n = j.el('fx-glyph', { fontSize: `${size}px` }, parent);
    n.dataset.t = c;
    const s = D.createElement('span'); s.textContent = c; n.appendChild(s);
    n.style.setProperty('--tilt', `${i % 2 ? 4 : -5}deg`);
    n.style.setProperty('--sink', `${i % 2 ? 0.05 : -0.03}em`);
    return n;
  });
}

const CALLS = {
  吃: { cls: 'chi', ink: '#0f4f4c', size: 0.23, p: 'spark' },
  碰: { cls: 'pong', ink: '#7c3b10', size: 0.25, p: 'spark' },
  槓: { cls: 'kong', ink: '#7c1430', size: 0.27, p: 'spark', shake: 1.4 },
  補花: { cls: 'flower', ink: '#7d2749', size: 0.15, p: 'petal' },
  聽: { cls: 'ting', ink: '#1f2440', size: 0.27, p: 'star', shake: 0.8 },
  胡: { cls: 'win', ink: '#a01030', size: 0.52, win: 1 },
  自摸: { cls: 'win tsumo', ink: '#a01030', size: 0.39, win: 1 },
};
/** 喊牌大字。一般約 250ms resolve；胡／自摸約 0.95 秒 resolve。 */
export function callout(seatEl, text) {
  const c = CALLS[text] || { cls: 'pong', ink: '#1f2440', size: 0.8 / Math.max(3, [...String(text)].length), p: 'spark' };
  return run(3200, async (j) => {
    const v = view(), p = pose(seatEl), unit = Math.min(v.w, v.h * 0.62, 560), size = unit * c.size, n = [...text].length;
    const pull = c.win ? 0.62 : 0.2, W = size * (n * 0.98 + 1.1), H = size * 1.5;
    let x = clamp(lerp(p.x, v.w / 2, pull), W / 2 + 4, v.w - W / 2 - 4); const y = clamp(lerp(p.y, v.h * 0.45, pull), H / 2 + 8, v.h - H / 2 - 8);
    if (!c.win && p.w < 90) { const q = p.w / 2 + W / 2 - size * 0.18; x = clamp(p.x < v.w / 2 ? Math.max(x, p.x + q) : Math.min(x, p.x - q), W / 2 + 4, v.w - W / 2 - 4); }   // 不蓋住喊牌的人和他亮出來的牌
    if (c.win) { return winCall(j, c, text, x, y, W, H, size, v); }
    const box = j.el(`fx-call ${c.cls}`, { left: `${x - W / 2}px`, top: `${y - H / 2}px`, width: `${W}px`, height: `${H}px` });
    const ink = j.el('fx-brush', null, box, brush(c.ink, 7 + n));
    const row = j.el('fx-row', null, box);
    const g = glyphs(j, row, text, size);
    const dx = clamp((p.x - x) * 0.6, -90, 90), dy = clamp((p.y - y) * 0.6, -90, 90);
    j.anim(ink, [{ transform: 'scale(.1,.7)', opacity: 0 }, { transform: 'scale(1.06,1)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 170, easing: EASE_OUT });
    j.at(150, () => { spray(c.p || 'spark', x, y, c.p === 'petal' ? 16 : 14, 0.95); if (c.shake) shake(c.shake); });
    await Promise.all(g.map((e, i) => j.anim(e, [
      { transform: `translate(${dx}px,${dy}px) scale(.3) rotate(-16deg)`, opacity: 0 },
      { transform: 'translate(0px,0px) scale(1.42) rotate(3deg)', opacity: 1, offset: 0.5 },
      { transform: 'translate(0px,0px) scale(.93) rotate(0deg)', opacity: 1, offset: 0.8 },
      { transform: 'none', opacity: 1 },
    ], { duration: 220, delay: i * 50 })));
    j.go();
    await j.wait(isReduced() ? 420 : 330);
    await j.anim(box, [{ transform: 'none', opacity: 1 }, { transform: 'translate(0px,-14px) scale(1.06)', opacity: 0 }], { duration: 150, easing: 'ease-in' });
  }, null, [elOf(seatEl) || cv, 'call']);
}
async function winCall(j, c, text, x, y, W, H, size, v) {
  const dim = j.el('fx-dim');
  const R = Math.hypot(v.w, v.h) * 1.25;
  const ray = j.el('fx-abs', { left: `${x - R / 2}px`, top: `${y - R / 2}px`, width: `${R}px`, height: `${R}px` }, null, rays('#ffb84d', 40, 0.24));
  const box = j.el(`fx-call ${c.cls}`, { left: `${x - W / 2}px`, top: `${y - H / 2}px`, width: `${W}px`, height: `${H}px` });
  const ink = j.el('fx-brush', null, box, brush(c.ink, 21));
  const row = j.el('fx-row', null, box);
  const g = glyphs(j, row, text, size);
  const flash = j.el('fx-flash');
  j.anim(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 120 });
  j.anim(ray, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 });
  j.anim(ink, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 });
  const hit = (i) => {
    if (j.done) return;
    const gx = x + (i - (g.length - 1) / 2) * size;
    shake(i === g.length - 1 ? 3 : 1.6);
    spray('spark', gx, y, 46, 1.5); spray('smoke', gx, y + size * 0.3, 8, 1.8);
    if (i === 0) {
      j.anim(flash, [{ opacity: 0.5 }, { opacity: 0 }], { duration: 200, easing: 'ease-out' });
      j.anim(ink, [{ transform: 'scale(.35,.6)', opacity: 1 }, { transform: 'scale(1.14,1.12)', opacity: 1, offset: 0.35 }, { transform: 'scale(1.04)', opacity: 1 }], { duration: 300, easing: EASE_OUT });
      j.anim(ray, [{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.75, offset: 0.12 }, { transform: 'scale(1.12) rotate(3deg)', opacity: 0.4 }], { duration: 1000, easing: 'ease-out' });
      ring(j, x, y, size * 3, '#ffb84d', 420);
    }
  };
  await Promise.all(g.map(async (e, i) => {
    j.anim(e, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 });
    await j.wait(60 + i * 170);
    await j.anim(e, [{ transform: 'translate(0px,-20px) scale(3.4) rotate(-14deg)', opacity: 0 }, { transform: 'translate(0px,-8px) scale(2.3) rotate(-9deg)', opacity: 1, offset: 0.45 }, { transform: 'scale(.94)', opacity: 1 }], { duration: 190, easing: EASE_IN });
    hit(i);
    await j.anim(e, [{ transform: 'scale(.94,.9)' }, { transform: 'scale(1.09)', offset: 0.35 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
  }));
  j.anim(row, [{ transform: 'none' }, { transform: 'scale(1.05)' }], { duration: 760 });
  spray('coin', x, y, 16, 1.25);
  await j.wait(480);
  j.go();
  await j.wait(200);
  await Promise.all([
    j.anim(box, [{ transform: 'none', opacity: 1 }, { transform: 'scale(1.22)', opacity: 0 }], { duration: 200, easing: 'ease-in' }),
    j.anim(ray, [{ opacity: 0.4 }, { opacity: 0 }], { duration: 180 }),
    j.anim(dim, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }),
  ]);
}

/* ───────── 胡牌結算 ───────── */

/** 手牌容器（或牌陣列）依序攤開；最後一張（或 .win-tile/[data-win]）特別亮相。 */
export function winReveal(el) {
  if (typeof el === 'string') el = elOf(el);
  return run(4000, async (j) => {
    const kids = el instanceof Element ? [...el.children] : list(el);
    if (!kids.length) return;
    const w = kids.find((k) => k.matches && k.matches('[data-win],.win-tile')) || kids[kids.length - 1];
    const p = pose(w), rest = kids.filter((k) => k !== w), per = Math.min(38, 520 / Math.max(1, rest.length));
    const all = rest.map((k, i) => j.anim(k, [
      { transform: 'perspective(420px) translate(0px,-12px) rotateX(-86deg)', opacity: 0 },
      { transform: 'perspective(420px) translate(0px,-9px) rotateX(16deg) scale(1.08)', opacity: 1, offset: 0.55 },
      { transform: 'perspective(420px) translate(0px,2px) rotateX(-5deg)', opacity: 1, offset: 0.8 },
      { transform: 'perspective(420px) rotateX(0deg)', opacity: 1 },
    ], { duration: 230, delay: i * per, easing: 'ease-out', fill: 'backwards' }));
    all.push(j.anim(w, [
      { transform: 'translate(0px,-60px) scale(2.3) rotate(-12deg)', opacity: 0 },
      { transform: 'translate(0px,-40px) scale(2) rotate(-6deg)', opacity: 1, offset: 0.35 },
      { transform: 'scale(.92,.86)', opacity: 1, offset: 0.62 },
      { transform: 'translate(0px,-6px) scale(1.1)', opacity: 1, offset: 0.8 },
      { transform: 'none', opacity: 1 },
    ], { duration: 340, delay: rest.length * per + 120, easing: 'ease-in', fill: 'backwards' }));
    const t = rest.length * per + 120 + 210;
    j.at(t, () => { spray('spark', p.x, p.y, 24, 1.1, 18); spray('star', p.x, p.y, 8, 1, 20); ring(j, p.x, p.y, 130, '#ffb84d'); shake(1.2); });
    await Promise.all(all);
    await j.wait(120);
  }, null, [el, 'reveal']);
}

/** 清空 el 後寫入台數表並逐條蹦出；內容在完成後保留。items: [{name, tai}] */
export function taiList(el, items) {
  if (typeof el === 'string') el = elOf(el);
  const its = list(items);
  if (!el) return Promise.resolve();
  const sum = its.reduce((a, b) => a + (Number(b.tai) || 0), 0);
  const wrap = D.createElement('div');
  wrap.className = `fx-tai${its.length > 3 ? ' two' : ''}`;
  const rows = its.map((it) => {
    const r = D.createElement('div'); r.className = 'fx-tai-row';
    const a = D.createElement('span'); a.textContent = it.name;
    const b = D.createElement('b'); b.textContent = it.tai; const u = D.createElement('i'); u.textContent = '台'; b.appendChild(u);
    r.append(a, b); wrap.appendChild(r); return r;
  });
  const tot = D.createElement('div'); tot.className = 'fx-tai-total';
  const lab = D.createElement('span'); lab.textContent = '合計';
  const total = D.createElement('strong'); const u = D.createElement('i'); u.textContent = '台';
  total.textContent = sum; tot.append(lab, total, u); wrap.appendChild(tot);
  el.replaceChildren(wrap); // 先寫入完整內容，背景分頁也看得到結果
  return run(9000, async (j) => {
    if (isReduced()) { total.textContent = sum; await j.anim(wrap, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, fill: 'none' }); return; }
    const per = its.length ? clamp(1700 / its.length, 110, 260) : 0;
    let acc = 0;
    total.textContent = '0';
    j.anim(tot, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: 'none' });
    rows.forEach((r, i) => {
      const big = (Number(its[i].tai) || 0) >= 4;
      j.anim(r, [
        { transform: `translate(34px,0px) scale(${big ? 1.7 : 1.3})`, opacity: 0 },
        { transform: 'translate(-4px,0px) scale(.97)', opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 },
      ], { duration: big ? 220 : 160, delay: i * per, easing: 'ease-out', fill: 'backwards' });
      j.at(i * per + 110, () => {
        acc += Number(its[i].tai) || 0; total.textContent = acc;
        const k = Math.min(1.7, 1.2 + acc * 0.02);
        j.anim(total, [{ transform: `scale(${k})` }, { transform: 'none' }], { duration: 170, easing: 'ease-out', fill: 'none' });
        if (big) { const p = pose(r); spray('spark', p.x + p.w * 0.46, p.y, 12, 0.7, 12); shake(0.7); }
      });
    });
    await j.wait(rows.length * per + 170);
    if (j.done) return;
    const p = pose(total);
    ring(j, p.x, p.y, 150, '#ff4f5e', 320); spray('star', p.x, p.y, Math.min(20, 6 + sum), 1.1, 34);
    await j.anim(total, [{ transform: 'scale(1)' }, { transform: 'scale(1.75)', offset: 0.3 }, { transform: 'scale(.95)', offset: 0.7 }, { transform: 'none' }], { duration: 320, easing: 'ease-out', fill: 'none' });
  }, () => { total.textContent = sum; }, [el, 'tai']);
}

/** 銅錢由付款者飛向收款者，兩端浮出 −n / +n。多筆同時付時用 {minus, plus} 指定合計字樣，0 表示不顯示。 */
export function pointsTo(fromEl, toEl, n, { minus = n, plus = n } = {}) {
  n = Math.abs(Number(n) || 0);
  return run(3000, async (j) => {
    const A = pose(fromEl), B = pose(toEl), v = view();
    if (!n) return;
    const label = (p, txt, cls) => {
      const t = j.el(`fx-pts ${cls}`, { left: `${clamp(p.x, 56, v.w - 56) - 90}px`, top: `${clamp(p.y, 40, v.h - 24) - 20}px` });
      t.textContent = txt; t.dataset.t = txt;
      return j.anim(t, [
        { transform: 'translate(0px,8px) scale(.5)', opacity: 0 }, { transform: 'translate(0px,-8px) scale(1.25)', opacity: 1, offset: 0.16 },
        { transform: 'translate(0px,-10px) scale(1)', opacity: 1, offset: 0.28 }, { transform: 'translate(0px,-16px) scale(1)', opacity: 1, offset: 0.78 }, { transform: 'translate(0px,-34px) scale(1)', opacity: 0 },
      ], { duration: 900 });
    };
    if (minus) label(A, `−${num(minus)}`, 'minus');
    const c = clamp(Math.round(5 + n / 60), 6, 20), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, px = -(B.y - A.y), py = B.x - A.x;
    for (let i = 0; i < c; i++) {
      const k = rnd(-0.32, 0.32);
      emit({ x: A.x, y: A.y, path: [A.x + rnd(-10, 10), A.y + rnd(-10, 10), mx + px * k, my + py * k - 40, B.x + rnd(-8, 8), B.y + rnd(-8, 8)], life: 0.42, delay: i * 0.024, s0: 15, s1: 20, img: coinSp(), flip: rnd(9, 16), ph: rnd(6), rot: rnd(6), fade: 0.05, end: (p) => spray('spark', p.x, p.y, 2, 0.5) });
    }
    await j.wait(isReduced() ? 60 : 400);
    const lab = plus ? label(B, `+${num(plus)}`, 'plus') : null;
    if (!j.done && B.el) j.anim(B.el, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: 220, fill: 'none', composite: 'add' });
    await j.wait(isReduced() ? 100 : 260);
    j.go();
    await lab;
  });
}

/** 數字滾動；fmt 可自訂格式。 */
export function countUp(el, a, b, fmt = num) {
  if (typeof el === 'string') el = elOf(el);
  if (!el) return Promise.resolve();
  a = Number(a) || 0; b = Number(b) || 0;
  return run(2500, async (j) => {
    if (isReduced() || a === b) return;
    const dur = clamp(260 + Math.log10(Math.abs(b - a) + 1) * 170, 300, 900);
    el.textContent = fmt(a);
    let k = 0, t0 = performance.now(), id = 0;
    const step = (now) => {
      if (j.done) return;
      k += Math.max(0, now - t0) * rate / dur; t0 = Math.max(t0, now);
      if (k < 1) { el.textContent = fmt(lerp(a, b, outCubic(k))); id = requestAnimationFrame(step); }
    };
    id = requestAnimationFrame(step);
    j.finals.push(() => cancelAnimationFrame(id));
    await j.wait(dur);
    el.textContent = fmt(b); cancelAnimationFrame(id); k = 1;
    await j.anim(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 160, fill: 'none', composite: 'add' });
  }, () => { el.textContent = fmt(b); }, [el, 'count']);
}

/** 手感連擊；el 省略時顯示在右側偏上。n<2 只清除目前顯示。 */
export function combo(n, el) {
  n = Number(n) || 0;
  return run(2600, async (j) => {
    if (n < 2) return;
    const v = view(), tier = n >= 20 ? 4 : n >= 12 ? 3 : n >= 7 ? 2 : n >= 4 ? 1 : 0;
    const size = Math.min(v.w, 520) * (0.085 + Math.min(n, 24) * 0.0032);
    const W = size * 3.4, H = size * 1.7;
    const p = el ? pose(el) : { x: v.w - W / 2 - 6, y: v.h * 0.3 };
    const x = clamp(p.x, W / 2 + 6, v.w - W / 2 - 6), y = clamp(p.y, H / 2 + 6, v.h - H / 2 - 6);
    const box = j.el(`fx-combo t${tier}`, { left: `${x - W / 2}px`, top: `${y - H / 2}px`, width: `${W}px`, height: `${H}px`, fontSize: `${size}px` });
    if (tier >= 1) j.el('fx-brush', null, box, brush(['', '#5a3410', '#7c2a12', '#7c1430', '#3a1d5c'][tier], 11));
    const r = j.el('fx-combo-in', null, box);
    const lab = j.el('fx-combo-lab', null, r); lab.textContent = '手感';
    const nn = j.el('fx-combo-n', null, r); nn.textContent = `×${n}`; nn.dataset.t = `×${n}`;
    j.at(110, () => { if (tier) spray(tier > 2 ? 'star' : 'spark', x, y, 6 + tier * 5, 0.6 + tier * 0.15); if (tier > 2) shake(0.8); });
    await j.anim(box, [
      { transform: 'translate(26px,0px) scale(.5) rotate(8deg)', opacity: 0 }, { transform: `scale(${1.22 + tier * 0.08}) rotate(-7deg)`, opacity: 1, offset: 0.55 }, { transform: 'scale(1) rotate(-4deg)', opacity: 1 },
    ], { duration: 220, easing: 'ease-out' });
    j.go();
    await j.wait(620);
    await j.anim(box, [{ transform: 'scale(1) rotate(-4deg)', opacity: 1 }, { transform: 'translate(0px,-18px) scale(.94) rotate(-4deg)', opacity: 0 }], { duration: 200, easing: 'ease-in' });
  }, null, [cv, 'combo']);
}

/** 星星依序砸下；els 只傳「有拿到」的星。 */
export function starReveal(els) {
  return run(4000, (j) => Promise.all(list(els).map((e, i) => {
    const p = pose(e); // 動畫開始前量，才是落點
    j.at(i * 300 + 175, () => { spray('star', p.x, p.y, 8 + i * 4, 1.2 + i * 0.25, p.w * 0.6); spray('spark', p.x, p.y, 14, 1.1, p.w * 0.5); ring(j, p.x, p.y, p.w * 2.6, '#ffb84d', 320); shake(0.8 + i * 0.6); });
    return j.anim(e, [
      { transform: 'translate(0px,-40px) scale(3.2) rotate(-70deg)', opacity: 0 }, { transform: 'scale(.82) rotate(8deg)', opacity: 1, offset: 0.45 },
      { transform: 'scale(1.18) rotate(-4deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 },
    ], { duration: 390, delay: i * 300, easing: 'ease-in', fill: 'backwards' });
  })));
}

/* ───────── 對話框 ───────── */

const bubbles = new Map();
/** 對話框約 2.2 秒後消失才 resolve，一般不需 await。同座位新話蓋舊話。polite：找不到不擋牌的位置就不說。 */
export function speech(seatEl, text, { polite = false, gap = 15 } = {}) {
  return run(4500, async (j) => {
    const v = view(), p = pose(seatEl);
    const b = j.el('fx-speech');
    const s = D.createElement('span'); s.textContent = text; b.appendChild(s);
    const tail = j.el('fx-tail', null, b, `<svg viewBox="0 0 30 24"><path d="M2 0Q9 13 25 22Q24 9 28 0Z" fill="#fff3dc" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M0 -2H30V1.6H0Z" fill="#fff3dc"/></svg>`);
    const w = b.offsetWidth || 120, h = b.offsetHeight || 40, m = 8, g = gap;
    const bad = [];
    let marked = [];
    try { marked = [...D.querySelectorAll(avoidSel)]; } catch (e) { /* 選擇器無效 */ }
    for (const e of marked) { const r = e.getBoundingClientRect(); if (r.width) bad.push([r.left - v.x, r.top - v.y, r.right - v.x, r.bottom - v.y, +e.dataset?.fxAvoid || 4]); }
    if (!marked.length) bad.push([0, v.h * 0.74, v.w, v.h, 4]); // 未標記時保留下方手牌區
    bad.push([p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2, 2]);
    bubbles.forEach((r) => bad.push([...r, 3]));
    let best = null;
    const side = p.x > v.w / 2 ? -1 : 1;
    const cand = [
      ['up', p.x + side * w * 0.28, p.y - p.h / 2 - g - h / 2], ['down', p.x + side * w * 0.28, p.y + p.h / 2 + g + h / 2],
      ['right', p.x + p.w / 2 + g + w / 2, p.y], ['left', p.x - p.w / 2 - g - w / 2, p.y],
      ['right', p.x + p.w / 2 + g + w / 2, p.y + h * 0.9], ['left', p.x - p.w / 2 - g - w / 2, p.y + h * 0.9],
      ['up', p.x + side * w * 0.28, p.y - p.h / 2 - g * 2 - h * 1.5], ['down', p.x + side * w * 0.28, p.y + p.h / 2 + g * 2 + h * 1.5],
    ];
    cand.forEach(([d, cx, cy], i) => {
      const x = clamp(cx, w / 2 + m, v.w - w / 2 - m), y = clamp(cy, h / 2 + m, v.h - h / 2 - m);
      const R = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      let cost = i * 60 + Math.hypot(x - cx, y - cy) * 3;
      for (const q of bad) cost += Math.max(0, Math.min(R[2], q[2]) - Math.max(R[0], q[0])) * Math.max(0, Math.min(R[3], q[3]) - Math.max(R[1], q[1])) * q[4];
      if (!best || cost < best.cost) best = { cost, d, x, y, R };
    });
    if (polite && best.cost > 6500) { b.remove(); return; }
    b.style.left = `${best.R[0]}px`; b.style.top = `${best.R[1]}px`;
    const { x, y } = best, d = best.d === 'up' || best.d === 'down' ? best.d : p.y < best.R[1] ? 'down' : p.y > best.R[3] ? 'up' : best.d;   // 泡泡被擠到斜角時，尾巴改從上下緣伸出去，才不會指到隔壁的人
    const tx = clamp(p.x - best.R[0], 20, w - 20), ty = clamp(p.y - best.R[1], 16, h - 16);
    const flip = p.x < x ? -1 : 1;
    const T = { up: [tx, h, 0], down: [tx, 0, 180], right: [0, ty, 90], left: [w, ty, -90] }[d];
    tail.style.left = `${T[0] - 13}px`; tail.style.top = `${T[1] - 10.5}px`;
    tail.style.transform = `rotate(${T[2]}deg) translateY(9px) scaleX(${d === 'up' ? flip : d === 'down' ? -flip : 1})`;
    b.style.transformOrigin = `${T[0]}px ${T[1]}px`;
    bubbles.set(j, best.R); j.finals.push(() => bubbles.delete(j));
    await j.anim(b, [{ transform: 'scale(.2) rotate(-5deg)', opacity: 0 }, { transform: 'scale(1.08) rotate(1deg)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'ease-out' });
    await j.wait(1750 + Math.min(700, Math.max(0, [...String(text)].length - 12) * 45));
    await j.anim(b, [{ transform: 'none', opacity: 1 }, { transform: 'translate(0px,-6px) scale(.96)', opacity: 0 }], { duration: 220 });
  }, null, [elOf(seatEl) || cv, 'speech']);
}

/* ───────── 橫幅 ───────── */

const BANNERS = { boss: 'boss', clear: 'clear', level: 'level', big: 'big', 魔王登場: 'boss', 過關: 'clear', 等級提升: 'level', 大牌: 'big' };
/** kind: boss clear level big；text 可用「主標\n副標」。約 1.4～1.9 秒 resolve。 */
export function banner(text, kind = 'clear') {
  const k = BANNERS[kind] || 'clear';
  return run(5000, async (j) => {
    const v = view(), [t, sub] = String(text).split('\n'), cy = v.h * 0.42;
    const len = Math.max(2, [...t].length), M = Math.min(v.w, 560);
    const size = clamp((M * 0.84) / len, 26, M * { boss: 0.24, clear: 0.22, level: 0.17, big: 0.3 }[k]);
    const dim = j.el(`fx-dim ${k}`);
    j.anim(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    const box = j.el(`fx-banner ${k}`, { top: `${cy - size}px`, height: `${size * 2}px` });
    const out = [];
    const R = Math.max(v.w, v.h * 0.7) * 1.5;
    const back = (html, r = R, y = cy) => { const e = j.el('fx-abs', { left: `${v.w / 2 - r / 2}px`, top: `${y - r / 2}px`, width: `${r}px`, height: `${r}px` }, null, html); layer.insertBefore(e, box); out.push(e); return e; };
    const row = (cls = '') => { const r = j.el(`fx-row ${cls}`, null, box); return glyphs(j, r, t, size); };
    const subEl = () => { if (!sub) return null; const s = j.el('fx-sub', { fontSize: `${clamp(size * 0.3, 15, 24)}px` }, box); s.textContent = sub; return s; };
    const slam = (e, d, from = 2.8) => j.anim(e, [{ transform: `scale(${from})`, opacity: 0 }, { transform: 'scale(.93)', opacity: 1, offset: 0.6 }, { transform: 'scale(1.06)', opacity: 1, offset: 0.8 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: d, easing: 'ease-in' });
    let hold = 700;

    if (k === 'boss') { // 上下黑幕合攏＋紅色斜帶對切＋逐字砸落
      const bars = ['top', 'bottom'].map((s) => j.el('fx-bar', { [s]: 0 }, null)); out.push(...bars);
      bars.forEach((b, i) => { layer.insertBefore(b, box); j.anim(b, [{ transform: `translate(0px,${i ? 100 : -100}%)`, opacity: 1 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: EASE_OUT }); });
      const r = back(rays('#ff4f5e', 40, 0.36));
      j.anim(r, [{ transform: 'scale(1.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.55, offset: 0.2 }, { transform: 'scale(1.12) rotate(4deg)', opacity: 0.35 }], { duration: 1700, delay: 160, easing: 'ease-out' });
      ['a', 'b'].forEach((c, i) => { const s = j.el(`fx-slash ${c}`, null, box); j.anim(s, [{ transform: `translate(${i ? 110 : -110}%,0px)`, opacity: 1 }, { transform: 'translate(0%,0px)', opacity: 1 }], { duration: 220, delay: 60 + i * 60, easing: EASE_OUT }); });
      const g = row('tilt'), se = subEl();
      g.forEach((e, i) => { j.at(260 + i * 110 + 156, () => { shake(i === g.length - 1 ? 2.6 : 1.2); spray('spark', v.w / 2 + (i - (g.length - 1) / 2) * size, cy, 18, 1); if (i === g.length - 1) spray('smoke', v.w / 2, cy + size * 0.5, 12, 2.2); }); slam(e, 260 + i * 110); });
      if (se) j.anim(se, [{ transform: 'translate(-60px,0px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, delay: 340 + g.length * 110, easing: EASE_OUT });
      hold = 1100 + g.length * 110;
    } else if (k === 'clear') { // 光芒旋轉＋緞帶展開＋字彈跳＋彩紙
      const r = back(rays('#ffd98a', 18, 0.08));
      j.anim(r, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1) rotate(8deg)', opacity: 0.5, offset: 0.18 }, { transform: 'scale(1.05) rotate(34deg)', opacity: 0.35 }], { duration: 2200, easing: 'ease-out' });
      const rb = j.el('fx-ribbon', null, box, `<svg viewBox="0 0 400 120" preserveAspectRatio="none"><path d="M4 34L70 26V104L4 112L24 73Z" fill="#a01030" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M396 34L330 26V104L396 112L376 73Z" fill="#a01030" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M40 14Q200 -4 360 14V92Q200 76 40 92Z" fill="#ff4f5e" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M46 22Q200 5 354 22" fill="none" stroke="#ffb84d" stroke-width="3"/><path d="M46 83Q200 67 354 83" fill="none" stroke="#ffb84d" stroke-width="3"/></svg>`);
      j.anim(rb, [{ transform: 'scale(.05,.7)', opacity: 0 }, { transform: 'scale(1.08,1)', opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'ease-out' });
      const g = row('arch'), se = subEl();
      g.forEach((e, i) => j.anim(e, [{ transform: 'translate(0px,50px) scale(.2)', opacity: 0 }, { transform: 'translate(0px,-26px) scale(1.15,1.25)', opacity: 1, offset: 0.45 }, { transform: 'translate(0px,4px) scale(1.12,.86)', opacity: 1, offset: 0.75 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: 170 + i * 65, easing: 'ease-out' }));
      if (se) j.anim(se, [{ transform: 'translate(0px,16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, delay: 480, easing: EASE_OUT });
      j.at(240, () => { confetti(); shake(1); });
      hold = 1450;
    } else if (k === 'level') { // 徽章光環升起＋箭羽往上衝
      const bd = back(`<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="88" fill="#1f2440" stroke="${INK}" stroke-width="7"/><circle cx="100" cy="100" r="76" fill="none" stroke="#35c9b8" stroke-width="5"/><circle cx="100" cy="100" r="66" fill="none" stroke="#fff3dc" stroke-width="2" stroke-dasharray="3 9" stroke-linecap="round"/><g stroke="${INK}" stroke-width="5" stroke-linejoin="round"><path d="M100 86L142 124V146L100 110L58 146V124Z" fill="#35c9b8"/><path d="M100 34L146 78H120V106H80V78H54Z" fill="#ffb84d"/><path d="M100 46L124 70H112L100 58Z" fill="#fff3dc" stroke="none"/></g></svg>`, M * 0.66, cy - size * 0.35);
      const r = back(rays('#35c9b8', 26, 0.3), M * 1.5, cy - size * 0.35); layer.insertBefore(r, bd);
      j.anim(r, [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.7, offset: 0.3 }, { transform: 'scale(1.08) rotate(24deg)', opacity: 0.4 }], { duration: 1800, delay: 160, easing: 'ease-out' });
      j.anim(bd, [{ transform: 'translate(0px,160px) scale(.3) rotate(-150deg)', opacity: 0 }, { transform: 'translate(0px,-16px) scale(1.1) rotate(8deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'ease-out' });
      const g = row('low'), se = subEl();
      g.forEach((e, i) => j.anim(e, [{ transform: 'translate(0px,70px) scale(1,1.6)', opacity: 0 }, { transform: 'translate(0px,-10px) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: 260 + i * 50, easing: 'ease-out' }));
      if (se) j.anim(se, [{ transform: 'scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, delay: 520, easing: BACK });
      j.at(300, () => { ring(j, v.w / 2, cy - size * 0.35, M * 1.1, '#35c9b8', 500); spray('star', v.w / 2, cy - size * 0.35, 22, 1.5); for (let i = 0; i < 26; i++) emit({ x: v.w / 2 + rnd(-0.5, 0.5) * M, y: cy + rnd(60, 240), vy: -rnd(260, 620), drag: 0.6, life: rnd(0.6, 1.1), delay: rnd(0.4), s0: rnd(2, 4), s1: 1.5, col: pick(['#35c9b8', '#fff3dc', '#ffb84d']), streak: 30 }); });
      hold = 1250;
    } else { // 大牌：墨跡炸開＋金字＋銅錢花瓣
      const r = back(rays('#ffb84d', 44, 0.3));
      const bl = j.el('fx-brush wide', null, box, brush('#7c1430', 33));
      const g = row('tilt'), se = subEl(), fl = j.el('fx-flash');
      j.anim(fl, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 });
      j.anim(r, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 });
      j.anim(bl, [{ transform: 'scale(0,.8)', opacity: 1 }, { transform: 'scale(1.05,1)', opacity: 1, offset: 0.8 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: EASE_OUT });
      const gap = Math.min(150, 420 / g.length);
      g.forEach((e, i) => { slam(e, 200 + i * gap, 3.6); j.at(200 + i * gap + 150, () => { shake(1.5); spray('spark', v.w / 2 + (i - (g.length - 1) / 2) * size, cy, 22, 1.2); }); });
      if (se) j.anim(se, [{ transform: 'scale(1.8)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, delay: 420 + g.length * gap, easing: EASE_IN });
      j.at(330 + g.length * gap, () => {
        shake(3); spray('coin', v.w / 2, cy, 34, 1.6); spray('petal', v.w / 2, cy, 26, 1.9); ring(j, v.w / 2, cy, M * 1.3, '#ffb84d', 460);
        j.anim(fl, [{ opacity: 0.8 }, { opacity: 0 }], { duration: 240 });
        j.anim(r, [{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.75, offset: 0.12 }, { transform: 'scale(1.15) rotate(5deg)', opacity: 0.4 }], { duration: 1400, easing: 'ease-out' });
      });
      hold = 1150 + g.length * gap;
    }
    await j.wait(isReduced() ? 900 : hold);
    j.go();
    await j.wait(isReduced() ? 200 : 160);
    await Promise.all([
      j.anim(box, k === 'boss' ? [{ transform: 'none', opacity: 1 }, { transform: 'translate(40%,0px)', opacity: 0 }] : [{ transform: 'none', opacity: 1 }, { transform: 'translate(0px,-20px) scale(1.05)', opacity: 0 }], { duration: 200, easing: 'ease-in' }),
      ...out.map((e) => j.anim(e, [{ opacity: getComputedStyle(e).opacity }, { opacity: 0 }], { duration: 180 })),
      j.anim(dim, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 }),
    ]);
  }, null, [cv, 'banner']);
}

/* ───────── 場景氛圍 ───────── */

const ambients = new WeakMap();
const AMB = {
  yard: { n: 34, make: (w, h, f) => ({ x: rnd(w), y: rnd(h), vx: rnd(-5, 7), vy: rnd(-7, 3), s: rnd(3, 9), a: rnd(0.25, 0.8), tw: rnd(0.5, 1.4), img: glow('#ffb84d'), add: 1 }),
    bg(g, w, h, t) { const a = 0.13 + Math.sin(t * 0.7) * 0.02, k = g.createLinearGradient(w * 0.16, 0, w * 0.7, h * 0.72); k.addColorStop(0, `rgba(255,205,120,${a * 1.6})`); k.addColorStop(1, 'rgba(255,184,77,0)'); g.fillStyle = k; g.beginPath(); g.moveTo(w * 0.08, 0); g.lineTo(w * 0.34, 0); g.lineTo(w * 1.02, h * 0.78); g.lineTo(w * 0.36, h * 0.78); g.fill(); } },
  market: { n: 17, make: (w, h, f) => ({ x: rnd(w), y: f ? rnd(h) : h * 1.08, vx: rnd(-8, 8), vy: -rnd(18, 42), s: rnd(90, 220), grow: 16, a: rnd(0.12, 0.25), top: rnd(0.1, 0.5), img: puff('#dff3f0'), vr: rnd(-0.12, 0.12) }),
    n2: 8, make2: (w, h) => ({ x: rnd(w), y: rnd(h * 0.4), vy: rnd(3, 9), s: rnd(10, 26), a: 0.3, tw: rnd(0.3, 0.9), img: bokeh('#ffb84d'), add: 1 }) },
  temple: { n: 14, make: (w, h) => ({ x: rnd(w), y: h * rnd(0.55, 1), vx: rnd(-6, 10), vy: -rnd(16, 44), s: rnd(3, 7), a: rnd(0.5, 1), tw: rnd(2, 4), top: 0.15, img: glow('#ff8a3d'), add: 1 }),
    bg(g, w, h, t) { // 三縷香煙：層疊的正弦曲線，越高越散
      const k0 = g.createLinearGradient(0, h * 0.12, 0, h * 0.9);
      k0.addColorStop(0, 'rgba(236,224,214,0)'); k0.addColorStop(0.35, 'rgba(236,224,214,.055)'); k0.addColorStop(0.85, 'rgba(236,224,214,.07)'); k0.addColorStop(1, 'rgba(236,224,214,0)');
      g.strokeStyle = k0; g.lineJoin = 'round';
      for (let s = 0; s < 3; s++) for (let q = 0; q < 5; q++) {
        g.beginPath();
        for (let i = 0; i <= 22; i++) {
          const k = i / 22, amp = k * k * w * (0.09 + q * 0.026), y = h * (0.9 - k * 0.78), x = w * (0.2 + s * 0.3) + Math.sin(k * 5.2 - t * 0.8 + s * 2 + q * 0.42) * amp + Math.sin(k * 11 - t * 1.3 + q) * amp * 0.25;
          i ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.lineWidth = 2 + q * 4.5; g.stroke();
      }
    } },
  train: { n: 22, make: (w, h, f) => { const z = rnd(0.35, 1); return { x: f ? rnd(w) : w * 1.3, y: h * rnd(0.04, 0.5), vx: -z * w * 1.7, len: z * w * 0.42, s: 1.4 + z * 3.4, a: 0.12 + z * 0.4, col: pick(['#ffb84d', '#35c9b8', '#fff3dc', '#ff4f5e', '#8fd3ff']) }; } },
  tower: { n: 46, make: (w, h, f) => ({ x: rnd(w), y: f ? rnd(h) : h * 1.03, vx: rnd(-6, 6), vy: -rnd(9, 30), s: rnd(4, 12), a: rnd(0.4, 1), tw: rnd(1.4, 3.6), img: glow('#ffc95c'), add: 1 }),
    n2: 7, make2: (w, h) => ({ x: rnd(w), y: h * rnd(0.05, 0.45), vx: rnd(-3, 3), s: rnd(24, 60), a: 0.2, tw: rnd(0.2, 0.6), img: bokeh(pick(['#c58bff', '#ffb84d'])), add: 1 }) },
  title: { n: 24, make: (w, h, f) => ({ x: rnd(w), y: f ? rnd(h) : h * 1.03, vx: rnd(-5, 5), vy: -rnd(8, 26), s: rnd(4, 10), a: rnd(0.4, 0.9), tw: rnd(1, 2.6), img: glow('#ffb84d'), add: 1 }),
    n2: 13, make2: (w, h) => ({ x: rnd(w), y: rnd(h * 0.75), vx: rnd(-7, 7), vy: rnd(-4, 4), s: rnd(26, 84), a: 0.42, tw: rnd(0.2, 0.7), img: bokeh(pick(['#ff4f5e', '#35c9b8', '#ffb84d'])), add: 1 }) },
};
/** 在指定 canvas 播放場景粒子；venueId 為 null 則停止。不受 speed/skip 影響。 */
export function ambient(venueId, canvas) {
  if (!canvas || !canvas.getContext) return Promise.resolve();
  const old = ambients.get(canvas);
  if (old) old.stop();
  const spec = AMB[venueId], g = canvas.getContext('2d');
  if (!spec || !g) { if (g) g.clearRect(0, 0, canvas.width, canvas.height); return Promise.resolve(); }
  canvas.style.pointerEvents = 'none';
  let id = 0, tm = 0, dead = false, w = 0, h = 0, dpr = 1, ps = [], t = 0, prev = 0, lost = 0;
  const fit = () => {
    const nw = canvas.clientWidth || innerWidth, nh = canvas.clientHeight || innerHeight;
    if (nw === w && nh === h) return;
    w = nw; h = nh; dpr = venueId === 'title' ? 1 : 0.75; // 柔焦粒子不需要全解析度
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ps = [...Array(spec.n)].map(() => ({ ...spec.make(w, h, 1), mk: spec.make, ph: rnd(6), age: 9 }))
      .concat([...Array(spec.n2 || 0)].map(() => ({ ...spec.make2(w, h, 1), mk: spec.make2, ph: rnd(6), age: 9 })));
  };
  const paint = (dt) => {
    t += dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    if (spec.bg) spec.bg(g, w, h, t);
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.age += dt; p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; if (p.grow) p.s += p.grow * dt;
      const top = (p.top || 0) * h, r = p.len ? p.len + w * 0.3 : p.s + 10;
      if (p.y < top - p.s || p.y > h * 1.1 + p.s || p.x < -r || p.x > w + r) { ps[i] = { ...p.mk(w, h, 0), mk: p.mk, ph: rnd(6), age: 0 }; continue; }
      let a = p.a * Math.min(1, p.age * 1.2) * (p.tw ? 0.55 + 0.45 * Math.sin(t * p.tw + p.ph) : 1);
      if (p.top) a *= clamp((p.y - top) / (h * 0.3), 0, 1);
      if (a <= 0.004) continue;
      g.globalAlpha = a; g.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
      if (p.len) { const k = g.createLinearGradient(p.x, 0, p.x + p.len, 0); k.addColorStop(0, p.col); k.addColorStop(0.15, p.col + 'aa'); k.addColorStop(1, p.col + '00'); g.fillStyle = k; g.fillRect(p.x, p.y, p.len, p.s); }
      else g.drawImage(p.img, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
  };
  const loop = (now) => {
    if (dead) return;
    if (!canvas.isConnected) { if (++lost > 60) { stop(); return; } } else lost = 0;
    if (resting() || half) { id = tm = 0; wakers.add(start); return; }   // 停在原地，有人碰再繼續
    if (covered()) { next(400); return; }
    const dt = Math.min(0.08, (now - prev) / 1000); prev = now;
    if (!lost) { fit(); paint(dt); }
    next(step);
  };
  // 慢慢飄的光點每秒 20 張就夠順；車窗外的燈跑得快，給 30 張。用計時器等下一張，中間不佔用任何影格
  const step = venueId === 'train' ? 16 : 34;
  const next = (ms) => { tm = setTimeout(() => { id = requestAnimationFrame(loop); }, ms); };
  const start = () => { wakers.delete(start); if (!dead && !id && !tm) { if (half) gauge(); prev = performance.now(); next(0); } };
  const stop = () => { dead = true; wakers.delete(start); clearTimeout(tm); cancelAnimationFrame(id); if (ambients.get(canvas) === me) ambients.delete(canvas); };
  const me = { stop };
  ambients.set(canvas, me);
  fit(); paint(0.016);
  start();
  setTimeout(gauge, 3000);
  return Promise.resolve();
}

/** 測試用：目前進行中的工作、節點與粒子數。 */
export function stats() {
  return { jobs: jobs.size, timers: timers.size, nodes: layer ? layer.childElementCount - 1 : 0, particles: parts.length, running: !!raf };
}
