// 手牌分析：向聽、聽牌、進張（16 張制：5 面子＋1 對；另含嚦咕嚦咕＝七對＋一刻）
//
// 作法：向聽 = 「離最近的胡牌型還缺幾張」− 1。每一門花色各自算好
// 「湊出 m 組面子＋p 個對子要補幾張」的小表（12 格，用到才算、算過就留著），
// 再把四門合併取最小。這是精確值，不是搭子估算，也不會去等不存在的第五張。
//
// seen34 一律指「我看得見的全部張數，含自己手牌」，剩餘 = 4 − seen。
import { kindOf } from './tiles.js';

const P5 = [1, 5, 25, 125, 625, 3125, 15625, 78125, 390625];
const POW = new Int32Array(34);           // 每種牌在該門鍵值裡的權重
const SUIT = new Uint8Array(34);          // 0-2 數牌、3 字牌
for (let k = 0; k < 34; k++) { SUIT[k] = k < 27 ? k / 9 | 0 : 3; POW[k] = P5[k < 27 ? k % 9 : k - 27]; }

// ---- 單門小表 ----
const HASH = Array.from({ length: 34 }, (_, k) => Math.floor((Math.sin(k * 78.233 + 1.7) * 43758.5453 % 1 + 1) * 1.6e13) + k); // 手牌雜湊（線性，可增減）
const INF = 60;
const idxSuit = new Int32Array(1953125);   // 鍵 → pool 起點＋1（0＝還沒算）
const idxHonor = new Int32Array(78125);
let pool = new Uint8Array(12 * 4096), used = 0;
const d9 = new Uint8Array(9);
let cur = new Uint8Array(12 * 9), nxt = new Uint8Array(12 * 9);

function alloc() {
  if (used + 12 > pool.length) { const p = new Uint8Array(pool.length * 2); p.set(pool); pool = p; }
  const at = used; used += 12; return at;
}
// 狀態：[m*2+p][a*3+b]，a＝上一格開始的順子數、b＝上上格開始的順子數（同順三組＝三刻，故各 ≤2）
function buildSuit(key) {
  for (let i = 0, x = key; i < 9; i++) { d9[i] = x % 5; x = x / 5 | 0; }
  cur.fill(INF); cur[0] = 0;
  for (let i = 0; i < 9; i++) {
    nxt.fill(INF);
    const have = d9[i], maxC = i < 7 ? 2 : 0;
    for (let mp = 0; mp < 12; mp++) for (let ab = 0; ab < 9; ab++) {
      const v = cur[mp * 9 + ab]; if (v >= INF) continue;
      const m = mp >> 1, p = mp & 1, a = ab / 3 | 0, b = ab % 3;
      for (let c = 0; c <= maxC; c++) for (let t = 0; t < 2; t++) {
        const m2 = m + c + t; if (m2 > 5) break;
        for (let q = p; q < 2; q++) {
          const need = a + b + c + t * 3 + (q - p) * 2; if (need > 4) break;
          const at = (m2 * 2 + q) * 9 + c * 3 + a, w = v + (need > have ? need - have : 0);
          if (w < nxt[at]) nxt[at] = w;
        }
      }
    }
    const s = cur; cur = nxt; nxt = s;
  }
  const at = alloc();
  for (let mp = 0; mp < 12; mp++) pool[at + mp] = cur[mp * 9];
  idxSuit[key] = at + 1;
  return at;
}
function buildHonor(key) {
  const t = new Uint8Array(12).fill(INF); t[0] = 0;
  for (let i = 0, x = key; i < 7; i++) {
    const have = x % 5; x = x / 5 | 0;
    const c3 = have < 3 ? 3 - have : 0, c2 = have < 2 ? 2 - have : 0;
    for (let m = 5; m >= 0; m--) for (let p = 1; p >= 0; p--) {
      let v = t[m * 2 + p];
      if (m) v = Math.min(v, t[m * 2 - 2 + p] + c3);
      if (p) v = Math.min(v, t[m * 2] + c2);
      t[m * 2 + p] = v;
    }
  }
  const at = alloc();
  for (let i = 0; i < 12; i++) pool[at + i] = Math.min(t[i], INF);
  idxHonor[key] = at + 1;
  return at;
}
const row = (s, key) => s < 3 ? (idxSuit[key] || buildSuit(key) + 1) - 1 : (idxHonor[key] || buildHonor(key) + 1) - 1;

function conv(A, ao, bo, out) {            // out[m,p] = min A[m1,p1]+pool[m2,p2]
  for (let m = 0; m < 6; m++) {
    let v0 = INF, v1 = INF;
    for (let i = 0; i <= m; i++) {
      const a0 = A[ao + i * 2], a1 = A[ao + i * 2 + 1], j = bo + (m - i) * 2, b0 = pool[j], b1 = pool[j + 1];
      if (a0 + b0 < v0) v0 = a0 + b0;
      if (a0 + b1 < v1) v1 = a0 + b1;
      if (a1 + b0 < v1) v1 = a1 + b0;
    }
    out[m * 2] = v0; out[m * 2 + 1] = v1;
  }
}
function join(A, M, bo) {                  // 合併後「M 面子＋1 對」缺幾張
  let v = INF;
  for (let i = 0; i <= M; i++) {
    const j = bo + (M - i) * 2, x = A[i * 2] + pool[j + 1], y = A[i * 2 + 1] + pool[j];
    if (x < v) v = x; if (y < v) v = y;
  }
  return v;
}

// ---- 嚦咕嚦咕：七對＋一刻；四張相同可當兩對 ----
function liguDist(c) {
  let S = 0, P = 0, T = 0, Q = 0;
  for (let k = 0; k < 34; k++) switch (c[k]) { case 1: S++; break; case 2: P++; break; case 3: T++; break; case 4: Q++; }
  // 先決定刻子從哪裡來（四張、三張、兩張、單張、空的），剩下湊七對：
  // 四張算兩對；單張補成對、三張補成四張都只差 1；再不夠就得憑空生一對（差 2）
  let best = INF;
  for (let src = 0; src < 5; src++) {
    const q = Q - (src === 4), t = T - (src === 3), p = P - (src === 2), s = S - (src === 1);
    if (q < 0 || t < 0 || p < 0 || s < 0) continue;
    const lack = Math.max(0, 7 - 2 * q - t - p), d = Math.max(0, 3 - src) + lack + Math.max(0, lack - s - t);
    if (d < best) best = d;
  }
  return best;
}

// ---- 供電腦內部快速增減牌的手牌物件 ----
const T1 = new Uint8Array(12), T2 = new Uint8Array(12), T3 = new Uint8Array(12);
const PRE = [new Uint8Array(12), new Uint8Array(12), new Uint8Array(12), new Uint8Array(12)];
export class Hand {
  constructor(counts, meldCount) {
    this.c = Uint8Array.from(counts); this.key = [0, 0, 0, 0]; this.need = 5 - meldCount; this.hash = 0;
    for (let k = 0; k < 34; k++) { this.key[SUIT[k]] += this.c[k] * POW[k]; this.hash += this.c[k] * HASH[k]; }
  }
  add(k) { this.c[k]++; this.key[SUIT[k]] += POW[k]; this.hash += HASH[k]; }
  sub(k) { this.c[k]--; this.key[SUIT[k]] -= POW[k]; this.hash -= HASH[k]; }
  shanten(ligu = true) {                     // ligu=false：只看 5 面子＋1 對，不算嚦咕嚦咕
    const K = this.key, r0 = row(0, K[0]), r1 = row(1, K[1]), r2 = row(2, K[2]), r3 = row(3, K[3]);
    conv(pool, r0, r1, T1); conv(T1, 0, r2, T2);
    let v = join(T2, this.need, r3);
    if (ligu && this.need === 5) v = Math.min(v, liguDist(this.c));
    return v - 1;
  }
  // 摸到哪些牌會讓向聽前進：把結果寫進 out（kind 陣列），回傳目前向聽
  improve(out) {
    const K = this.key, r0 = row(0, K[0]), r1 = row(1, K[1]), r2 = row(2, K[2]), r3 = row(3, K[3]);
    conv(pool, r0, r1, T1); conv(pool, r2, r3, T2);
    conv(T2, 0, r1, PRE[0]); conv(T2, 0, r0, PRE[1]); conv(T1, 0, r3, PRE[2]); conv(T1, 0, r2, PRE[3]);
    const M = this.need, std = join(PRE[3], M, r3), li = M === 5 ? liguDist(this.c) : INF, d = std < li ? std : li;
    out.length = 0; let lone = -1;             // 前後兩格都沒牌的單張，彼此效果相同，算一次就好
    for (let k = 0; k < 34; k++) {
      const c = this.c; if (c[k] >= 4) continue;
      if (li !== d && !c[k] && (k >= 27 || !((k % 9 && c[k - 1]) || (k % 9 > 1 && c[k - 2]) || (k % 9 < 8 && c[k + 1]) || (k % 9 < 7 && c[k + 2])))) {
        if (lone < 0) lone = join(PRE[SUIT[k]], M, row(SUIT[k], K[SUIT[k]] + POW[k])) < d ? 1 : 0;
        if (lone) out.push(k); continue;
      }
      const s = SUIT[k]; let ok = false;
      if (std === d) ok = join(PRE[s], M, row(s, K[s] + POW[k])) < d;
      if (!ok && li === d) { this.c[k]++; ok = liguDist(this.c) < d; this.c[k]--; }
      if (ok) out.push(k);
    }
    return d - 1;
  }
  // 打掉哪些牌向聽不會變差：寫進 out，回傳目前（含多一張時）的向聽
  spare(out) {
    const K = this.key, r0 = row(0, K[0]), r1 = row(1, K[1]), r2 = row(2, K[2]), r3 = row(3, K[3]);
    conv(pool, r0, r1, T1); conv(pool, r2, r3, T2);
    conv(T2, 0, r1, PRE[0]); conv(T2, 0, r0, PRE[1]); conv(T1, 0, r3, PRE[2]); conv(T1, 0, r2, PRE[3]);
    const M = this.need, std = join(PRE[3], M, r3), li = M === 5 ? liguDist(this.c) : INF, d = std < li ? std : li;
    out.length = 0;
    for (let k = 0; k < 34; k++) {
      if (!this.c[k]) continue;
      const s = SUIT[k]; let ok = std === d && join(PRE[s], M, row(s, K[s] - POW[k])) <= d;
      if (!ok && li === d) { this.c[k]--; ok = liguDist(this.c) <= d; this.c[k]++; }
      if (ok) out.push(k);
    }
    return d - 1;
  }
}

// ---- 公開介面 ----
/** 向聽數：0＝聽牌、-1＝胡 */
export const shanten = (counts34, meldCount = 0) => new Hand(counts34, meldCount).shanten();

/** 聽哪些牌（沒聽牌回傳 []）；不管外面還剩幾張 */
export function waits(counts34, meldCount = 0) {
  const out = []; return new Hand(counts34, meldCount).improve(out) === 0 ? out : [];
}

/** 進張：{shanten, kinds:[{k,left}], total}。seen34 含自己手牌；省略時只扣自己手牌 */
export function ukeire(counts34, meldCount = 0, seen34 = counts34) {
  const ks = [], s = new Hand(counts34, meldCount).improve(ks), kinds = [];
  let total = 0;
  for (const k of ks) { const left = Math.max(0, 4 - Math.max(seen34[k], counts34[k])); kinds.push({ k, left }); total += left; }
  return { shanten: s, kinds, total };
}

/** 從 view 數出看得見的每種張數（自己手牌＋所有副露＋牌河） */
export function seenOf(view) {
  const c = new Array(34).fill(0), add = id => { if (id != null && id >= 0 && id < 136) c[id >> 2]++; };
  handIds(view).forEach(add);
  for (const ms of view.melds) for (const m of ms) if (m.tiles) m.tiles.forEach(add);
  for (const r of view.rivers) for (const d of r) if (!d.claimed) add(d.id);
  return c;
}
/** 自己的暗牌（含剛摸的那張） */
export function handIds(view) {
  const h = view.hand || view.hands[view.seat];
  return view.drawn != null && view.drawn >= 0 && view.turn === view.seat && !h.includes(view.drawn) ? [...h, view.drawn] : h;
}

/** 每種可打的牌打掉後的狀況，由好到壞：[{kind, shanten, total, kinds}] */
export function discards(view) {
  const c = new Array(34).fill(0), seen = seenOf(view);
  for (const id of handIds(view)) if (id < 136) c[kindOf(id)]++;
  const h = new Hand(c, view.melds[view.seat].length), res = [], ks = [];
  for (let k = 0; k < 34; k++) {
    if (!c[k]) continue;
    h.sub(k);
    const s = h.improve(ks), kinds = []; let total = 0;
    for (const x of ks) { const left = Math.max(0, 4 - seen[x]); kinds.push({ k: x, left }); total += left; }
    h.add(k);
    res.push({ kind: k, shanten: s, total, kinds });
  }
  return res.sort((a, b) => a.shanten - b.shanten || b.total - a.total || b.kinds.length - a.kinds.length || b.kind - a.kind);
}
