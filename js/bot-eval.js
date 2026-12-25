// 電腦與教練共用的「腦」：把每個選項換算成「預期點數」。只吃 view。
//
//   分數 ＝ 之後會胡的期望值 − 之後硬衝的風險 − 這張牌現在就放槍的風險
//
// 胡牌期望值：向聽 0～2 直接往後推（摸到哪張→打哪張→再摸…），向聽 3 以上用進張數估。
// 危險度：對每一家分別估「是否聽牌」與「這張會不會中」，權重由大量自我對局擬合（tools/arena.mjs fit）。
import { kindOf } from './tiles.js';
import { flowerWind } from './score.js';
import { Hand, seenOf, handIds } from './hand.js';

const sig = x => 1 / (1 + Math.exp(-x));
export const W = {
  // 聽牌機率：常數、面子數、面子數²、打過張數、張數²/10、連續摸打、面子×張數/10
  ten: [-7.602, 0.776, 0.023, 0.854, -0.308, 0.366, -0.263],
  // 放槍機率（見 tileFeatures）
  hit: [-3.137, 1.314, 0.85, 0.059, 0.277, -0.781, 1.113, -1.589, 0.298, -1.48, -0.254, -0.233, 0.172, 0.557],
  haz: 0.13, haz0: 0.012, hazGrow: 0.04, claim: 0.6, ron: 0.8, phi0: 0.25, phi1: 0.075, gclaim: 0.6,
};

export const BASE_STYLE = { tai: 1, risk: .7, future: .4, meld: 0, plan: 0.6, depth: 1, wide: 4, closed: 0, look: 1, back: .35, guard: 5, kongBack: 1 };

// ---- 局面整理 ----
export function readTable(view) {
  const me = view.seat, seen = seenOf(view), left = new Array(34);
  let U = 0;
  for (let k = 0; k < 34; k++) { left[k] = Math.max(0, 4 - seen[k]); U += left[k]; }
  const opp = [];
  for (let j = 0; j < 4; j++) if (j !== me) opp.push({
    seat: j, melds: view.melds[j], n: view.rivers[j].length, safe: new Set(), own: new Uint8Array(34),
    streak: 0, wind: (j - view.dealer + 4) % 4, suitDisc: [0, 0, 0, 0],
  });
  // 走一遍公開紀錄：某家最後一次動到手牌之後，外面打過而他沒胡的牌，對他就是安全牌
  const at = [0, 0, 0, 0];
  for (const { seat, action: a } of view.log) {
    if (a.t === 'discard') {
      const r = view.rivers[seat][at[seat]++], k = kindOf(a.id);
      for (const o of opp) {
        if (o.seat === seat) {
          if (r && r.tsumogiri) o.streak++; else { o.streak = 0; o.safe.clear(); }
          o.own[k] = 1; o.suitDisc[k < 27 ? k / 9 | 0 : 3]++;
        }
        o.safe.add(k);
      }
    } else if (a.t !== 'ron' && a.t !== 'tsumo') for (const o of opp) if (o.seat === seat) { o.safe.clear(); o.streak = 0; }
  }
  // 正要回應的那張還沒結算，不能當安全牌
  for (const o of opp) {
    o.pT = sig(dot(W.ten, tenFeatures(o)));
    o.suits = [0, 0, 0, 0]; let tai = 0, chi = 0;
    for (const m of o.melds) {
      const k = kindOf(m.tiles[0]); o.suits[k < 27 ? k / 9 | 0 : 3]++;
      if (m.type === 'chi') chi++;
      else tai += honorTai(k, o.wind, view.roundWind);
    }
    const num = o.suits.slice(0, 3).filter(x => x).length;
    o.flush = num <= 1 && o.melds.length >= 2 ? o.suits.slice(0, 3).findIndex(x => x) : -1;
    const f = o.flush, dn = o.suitDisc[0] + o.suitDisc[1] + o.suitDisc[2];
    if (f >= 0 && dn >= 4 && o.suitDisc[f] / dn > .25) o.flush = -1;
    if (o.flush >= 0) tai += 2 + (o.melds.length > 2 ? 1 : 0);
    if (!chi && o.melds.length >= 2) tai += o.melds.length;
    o.tai = 1.5 + .55 * (tai + flowerTai(view.flowers[o.seat], o.wind));
  }
  const { base, unit } = view.opts || { base: 100, unit: 20 }, dT = 1 + 2 * view.streak;
  for (const o of opp) o.loss = base + unit * (o.tai + (o.seat === view.dealer || me === view.dealer ? dT : 0));
  const risk = new Float64Array(34), prob = new Float64Array(34);
  let avg = 0;
  for (let k = 0; k < 34; k++) {
    let miss = 1;
    for (const o of opp) { const p = hitProb(o, k, left); risk[k] += p * o.loss; miss *= 1 - p; }
    prob[k] = 1 - miss; avg += risk[k] * left[k];
  }
  return { view, me, seen, left, U: Math.max(1, U), opp, risk, prob, avgRisk: avg / Math.max(1, U), base, unit, dT };
}
export const tenFeatures = o => { const m = o.melds.length, n = Math.min(o.n, 20); return [1, m, m * m, n, n * n / 10, Math.min(o.streak, 6), m * n / 10]; };
const dot = (w, x) => { let s = 0; for (let i = 0; i < x.length; i++) s += w[i] * x[i]; return s; };
const F = new Float64Array(14);
export function tileFeatures(o, k, left) {
  F.fill(0); F[0] = 1; F[1] = Math.log(o.pT + 1e-4);
  const L = left[k] / 4; F[6] = L; F[5] = left[k] >= 2 ? left[k] * (left[k] - 1) / 12 : 0;
  if (k < 27) {
    const n = k % 9, u = i => n + i >= 0 && n + i < 9 ? left[k + i] / 4 : 0, cut = i => n + i >= 0 && n + i < 9 && o.own[k + i];
    if (n >= 2) { const v = u(-2) * u(-1); if (n === 2) F[4] += v; else if (cut(-3)) F[3] += v; else F[2] += v; }
    if (n <= 6) { const v = u(2) * u(1); if (n === 6) F[4] += v; else if (cut(3)) F[3] += v; else F[2] += v; }
    if (n >= 1 && n <= 7) F[4] += u(-1) * u(1);
    F[8] = (cut(-1) ? 1 : 0) + (cut(1) ? 1 : 0) + .5 * ((cut(-2) ? 1 : 0) + (cut(2) ? 1 : 0));
    const s = k / 9 | 0; F[10] = o.suits[s];
    F[11] = o.flush >= 0 && o.flush !== s ? 1 : 0; F[12] = o.flush === s ? 1 : 0;
    F[13] = o.suitDisc[s] / Math.max(4, o.n);
  } else { F[7] = 1; F[12] = o.flush >= 0 ? .5 : 0; }
  F[9] = o.own[k];
  return F;
}
function hitProb(o, k, left) {
  if (o.safe.has(k)) return 0;
  return Math.min(.6, sig(dot(W.hit, tileFeatures(o, k, left))));
}
const honorTai = (k, seatW, roundW) => k >= 31 ? 1 : k >= 27 ? (k === 27 + seatW ? 1 : 0) + (k === 27 + roundW ? 1 : 0) : 0;
function flowerTai(fl, w) {
  let t = 0; const g = [0, 0];
  for (const id of fl) { const k = kindOf(id); g[k < 38 ? 0 : 1]++; if (flowerWind(k) === w) t++; }
  return t + (g[0] === 4 ? 1 : 0) + (g[1] === 4 ? 1 : 0);
}

// ---- 進攻：往後推的期望值 ----
const RHO = k => k >= 27 ? 1.1 : [1.1, .95, .8, .7, .7, .7, .8, .95, 1.1][k % 9];
const RH = Float64Array.from({ length: 34 }, (_, k) => RHO(k));
const TYP = [5, 15, 26, 38, 50, 62, 74, 86, 98];      // 各向聽的一般進張數
export class Planner {
  constructor(tb, style) {
    this.tb = tb; this.st = style;
    const v = tb.view;
    // Tnow：現在打牌之後還能摸幾次；T：若是在回應別人的牌而選擇「過」，還能摸幾次
    const d = v.phase === 'claim' && v.last ? (tb.me - v.last.from + 4) % 4 : 4;
    this.Tnow = Math.min(20, v.left >> 2); this.T = Math.max(this.Tnow, Math.min(21, (v.left + 4 - d) >> 2));
    this.curves = new Map(); this.reached = new Map(); this.useful = new Map();
    this.phi = Float64Array.from({ length: this.T + 1 }, (_, t) => Math.min(1, W.phi0 + W.phi1 * t)); // 越晚大家越小心，吃碰與放槍胡都變少
    this.memo = [new Map(), new Map(), new Map(), new Map()];   // 依展開深度分開記
    // hz[t]：還剩 t 次摸牌的那一巡，別人先胡（或局終）的機率
    this.hz = new Float64Array(this.T + 1);
    for (let t = 0; t <= this.T; t++) {
      let h = 0; for (const o of tb.opp) h += Math.min(.95, o.pT + W.hazGrow * (this.T - t));
      this.hz[t] = Math.min(.4, W.haz0 + h * W.haz);
    }
    const seat = v.seatWind, me = tb.me, isD = me === v.dealer;
    this.fixed = flowerTai(v.flowers[me], seat); this.hasFlower = v.flowers[me].length > 0;
    this.dealerRon = isD ? tb.dT : tb.dT / 3; this.dealerTsu = tb.dT * (isD ? 3 : 1);
    this.seat = seat; this.round = v.roundWind;
    this.G = this.generic();
  }
  setMelds(melds) {
    const m = { chi: 0, trip: 0, an: 0, open: 0, suit: 0, honor: 0, tai: 0, n: melds.length };
    for (const x of melds) {
      const k = kindOf(x.tiles[0]);
      if (k < 27) m.suit |= 1 << (k / 9 | 0); else m.honor = 1;
      if (x.type === 'chi') m.chi++; else { m.trip++; m.tai += honorTai(k, this.seat, this.round); if (x.type === 'ankong') m.an++; }
      if (x.type !== 'ankong') m.open++;
    }
    return m;
  }
  // 一般手牌在各向聽、剩 t 摸時的胡牌機率
  generic() {
    const T = this.T, G = [];
    for (let s = 0; s < 9; s++) {
      const a = new Float64Array(T + 1);
      for (let t = 1; t <= T; t++) { const h = this.hz[t], p = Math.min(.85, TYP[s] / this.tb.U * (1 + this.phi[t] * (s ? W.gclaim : 3 * W.ron))); a[t] = s ? p * G[s - 1][t - 1] + Math.max(0, 1 - p - h) * a[t - 1] : p + Math.max(0, 1 - p - h) * a[t - 1]; }
      G.push(a);
    }
    return G;
  }
  // 完成手牌的概略台數 → [放槍價值, 自摸價值]
  price(c, m, wk, nw) {
    let mask = m.suit, honor = m.honor, trips = 0, two = 0, tai = m.tai + this.fixed, ht = 0, dr = 0, only = true;
    for (let k = 0; k < 34; k++) {
      const n = c[k]; if (!n) continue;
      if (k < 27) mask |= 1 << (k / 9 | 0); else { honor = 1; if (n >= 3) ht += honorTai(k, this.seat, this.round); }
      if (n >= 3) trips++; else if (n === 2) two++; else only = false;
      if (n === 4) only = false;
      if (k >= 31 && n >= 2) dr++;
    }
    tai += ht;
    if (!mask) tai += 16; else if (mask === 1 || mask === 2 || mask === 4) tai += honor ? 4 : 8;
    const pp = only && !m.chi && two === 1 && trips + m.n === 5;
    if (pp) tai += 4;
    else if (!m.n && only && two === 7) tai += 8;
    const an = trips + m.an; let anR = an - (c[wk] === 3 ? 1 : 0);
    const A = x => x >= 5 ? 8 : x === 4 ? 5 : x === 3 ? 2 : 0;
    if (dr >= 3) tai += 2;
    if (nw === 1) tai++;
    let ron = tai + A(anR), tsu = tai + A(an) + 1;
    if (!m.open) { ron++; tsu += 2; }
    if (m.n === 5) ron++;
    if (!trips && !m.trip && !honor && !this.hasFlower && nw > 1 && !this.isLigu(c, m)) ron += 2;
    const { base, unit } = this.tb, w = unit * this.st.tai;
    return [base + w * ron + unit * this.dealerRon, 3 * (base + w * tsu) + unit * this.dealerTsu];
  }
  isLigu(c, m) { if (m.n) return false; let p = 0; for (let k = 0; k < 34; k++) if (c[k] === 2) p++; return p === 7; }
  // 打完牌後（等摸牌）的價值，回傳以「剩幾次摸牌」為索引的陣列
  value(h, m, depth) {
    const key = h.hash * 8 + h.need;
    const memo = this.memo[depth]; const r = memo.get(key); if (r) return r;
    const ks = []; const s = h.improve(ks), T = this.T, a = new Float64Array(T + 1), { left, U } = this.tb;
    if (s === 0) {
      let pt = 0, pr = 0, vt = 0, vr = 0;
      for (const k of ks) {
        if (!left[k]) continue;
        h.add(k); const [x, y] = this.price(h.c, m, k, ks.length); h.sub(k);
        const p = left[k] / U, q = 3 * p * RH[k] * W.ron;
        pt += p; pr += q; vt += p * y; vr += q * x;
      }
      for (let t = 1; t <= T; t++) {
        const f = this.phi[t], w = pt + pr * f, c = w > .8 ? .8 / w : 1;
        a[t] = c * (vt + vr * f) + Math.max(0, 1 - w * c - this.hz[t]) * a[t - 1];
      }
    } else if (s > 0 && s <= depth) this.step(h, m, ks, a, depth);
    else if (s > 0) (this.st.look ? this.guess2 : this.guess).call(this, h, m, ks, s, a);
    memo.set(key, a);
    return a;
  }
  // 向聽 1～depth：逐張展開進張
  step(h, m, ks, a, depth) {
    const { left, U } = this.tb, T = this.T; let tot = 0, totC = 0; const list = [];
    for (const k of ks) {
      const L = left[k]; if (!L) continue;
      const p = L / U;
      h.add(k); const best = this.bestAfter(h, m, depth); h.sub(k);
      // 能不能用吃碰完成：拿掉搭子後少一組，向聽有前進才算
      let pc = 0;
      if (h.c[k] >= 2) pc = 3 * RH[k] * W.claim; else if (k < 27 && this.canChi(h, k)) pc = RH[k] * W.claim;
      tot += p; totC += p * pc; list.push(p, p * pc * (m.open ? .97 : .88) * (1 - this.st.closed), best);
    }
    for (let t = 1; t <= T; t++) {
      const f = this.phi[t], q = tot + totC * f, sc = q > .85 ? .85 / q : 1;
      let v = 0; for (let i = 0; i < list.length; i += 3) v += (list[i] + list[i + 1] * f) * list[i + 2][t - 1];
      a[t] = v * sc + Math.max(0, 1 - q * sc - this.hz[t]) * a[t - 1];
    }
  }
  canChi(h, k) {
    const n = k % 9, c = h.c; let pairs = null;
    if (n >= 2 && c[k - 1] && c[k - 2]) pairs = [k - 2, k - 1];
    else if (n >= 1 && n <= 7 && c[k - 1] && c[k + 1]) pairs = [k - 1, k + 1];
    else if (n <= 6 && c[k + 1] && c[k + 2]) pairs = [k + 1, k + 2];
    return !!pairs;
  }
  // 手上多一張時，打掉哪張最好（回傳價值陣列）
  bestAfter(h, m, depth) {
    const ds = []; const s = h.spare(ds), T = this.T;
    if (!ds.length) return this.G[8];
    let cand = ds;
    if (s > 0 && ds.length > 1) {
      // 先用進張數挑出前幾名
      const sc = []; const ks = [], { left } = this.tb;
      for (const d of ds) { h.sub(d); h.improve(ks); let u = 0; for (const k of ks) u += left[k]; h.add(d); sc.push([u, d]); }
      sc.sort((x, y) => y[0] - x[0]);
      cand = sc.slice(0, s === 1 ? this.st.wide : Math.max(1, this.st.wide - 1)).map(x => x[1]);
    }
    let best = null, bv = -1; const mid = (T + 1) >> 1;
    for (const d of cand) { h.sub(d); const v = this.value(h, m, depth); h.add(d); const x = v[T] + v[mid]; if (x > bv) { bv = x; best = v; } }
    return best;
  }
  // 向聽較高：進張數 → 與一般手牌相比的快慢
  guess(h, m, ks, s, a) {
    const { left, U } = this.tb; let u = 0, uc = 0; for (const k of ks) { u += left[k]; uc += left[k] * (h.c[k] >= 2 ? 3 : k < 27 ? .7 : 0) * W.claim; }
    const T = this.T, nx = this.G[s - 1], v = this.taiGuess(h.c, m);
    for (let t = 1; t <= T; t++) { const p = Math.min(.85, (u + uc * this.phi[t]) / U); a[t] = p * nx[t - 1] * v + Math.max(0, 1 - p - this.hz[t]) * a[t - 1]; }
  }
  // 差 s 張、有 u 張有用時的胡牌機率曲線（之後當作一般手牌）
  curve(s, u) {
    const key = s * 256 + u; let a = this.curves.get(key); if (a) return a;
    const T = this.T, U = this.tb.U; a = new Float64Array(T + 1);
    for (let t = 1; t <= T; t++) { const p = Math.min(.85, u / U * (1 + this.phi[t] * (s ? W.gclaim : 3 * W.ron))); a[t] = p * (s ? this.G[s - 1][t - 1] : 1) + Math.max(0, 1 - p - this.hz[t]) * a[t - 1]; }
    this.curves.set(key, a); return a;
  }
  // 手上多一張時，打掉一張後最多能留下幾張有用的牌
  reach(h) {
    const key = h.hash * 8 + h.need; let best = this.reached.get(key); if (best != null) return best;
    const ds = [], ks = [], { left } = this.tb; h.spare(ds); best = 0;
    for (const d of ds) {
      h.sub(d); const k2 = h.hash * 8 + h.need; let u = this.useful.get(k2);
      if (u == null) { h.improve(ks); u = 0; for (const k of ks) u += left[k]; this.useful.set(k2, u); }
      h.add(d); if (u > best) best = u;
    }
    this.reached.set(key, best); return best;
  }
  // 差得還遠時：每張有用的牌摸進來之後「還剩多寬」都算，不會為了有用張數多就倒退
  guess2(h, m, ks, s, a) {
    const { left, U } = this.tb, T = this.T, list = []; let tot = 0, totC = 0;
    for (const k of ks) {
      if (!left[k]) continue; const p = left[k] / U, pc = p * W.claim * (h.c[k] >= 2 ? 3 : k < 27 && this.canChi(h, k) ? 1 : 0);
      h.add(k); const C = this.curve(s - 1, this.reach(h)); h.sub(k);
      tot += p; totC += pc; list.push([p, pc * (m.open ? .97 : .88) * (1 - this.st.closed), C]);
    }
    const v = this.taiGuess(h.c, m);
    for (let t = 1; t <= T; t++) {
      const f = this.phi[t], q = tot + totC * f, sc = q > .85 ? .85 / q : 1; let x = 0;
      for (const [p, pc, C] of list) x += (p + pc * f) * C[t - 1];
      a[t] = x * sc * v + Math.max(0, 1 - q * sc - this.hz[t]) * a[t - 1];
    }
  }
  taiGuess(c, m) {
    let tai = 1.3 + m.tai + this.fixed + (m.open ? 0 : .8);
    for (let k = 27; k < 34; k++) { const h = honorTai(k, this.seat, this.round); if (h) tai += h * (c[k] >= 3 ? 1 : c[k] === 2 ? .4 : 0); }
    const { base, unit } = this.tb, isT = .42;     // 自摸收三家
    return (base + unit * this.st.tai * tai) * (1 + 2 * isT) + unit * (this.dealerRon * (1 - isT) + this.dealerTsu * isT);
  }
  // 大牌路線（混一色／清一色／碰碰胡）：只看對路線有用的牌，估同樣的東西
  plan(h, m, T = this.Tnow) {
    let best = 0; const { left, U, base, unit } = this.tb;
    if (!T || !this.st.plan) return 0;
    const suitMask = m.suit;
    for (let s = 0; s < 3; s++) {
      if (suitMask & ~(1 << s)) continue;
      const c = new Uint8Array(34); let n = 0, hon = m.honor;
      for (let k = 0; k < 34; k++) if (k >= 27 || (k / 9 | 0) === s) { c[k] = h.c[k]; n += c[k]; if (k >= 27 && c[k] >= 2) hon = 1; }
      if (n < 16 - 3 * m.n - 6) continue;
      best = Math.max(best, this.planValue(new Hand(c, m.n), m, T, hon ? 4 : 7, k => k >= 27 || (k / 9 | 0) === s));
    }
    if (!m.chi) {
      let pairs = 0, tr = 0; for (let k = 0; k < 34; k++) { if (h.c[k] >= 3) tr++; else if (h.c[k] === 2) pairs++; }
      const need = 5 - m.n, dist = 2 * need + 1 - (2 * tr + pairs) - 0;       // 每刻差 0/1，對子可碰
      if (tr + pairs >= need && dist <= need + 1) {
        const s = Math.max(0, dist - 1); let u = 0;
        for (let k = 0; k < 34; k++) if (h.c[k] === 2) u += left[k];
        const nx = s ? this.G[Math.min(8, s)] : null; let a = 0;
        for (let t = 1; t <= T; t++) { const p = Math.min(.8, u / U * (1 + 2.2 * this.phi[t])); a = p * (nx ? nx[t - 1] * .8 : 1) + Math.max(0, 1 - p - this.hz[t]) * a; }
        best = Math.max(best, a * (base + unit * this.st.tai * (5.5 + m.tai + this.fixed + (tr >= 2 ? 1.5 : 0))) * 1.7);
      }
    }
    return best * this.st.plan;
  }
  planValue(h, m, T, tai, ok) {
    const ks = [], s = h.improve(ks), { left, U, base, unit } = this.tb;
    if (s > 5) return 0;
    let u = 0; for (const k of ks) if (ok(k)) u += left[k] * (h.c[k] >= 2 ? 1.8 : 1.1);
    const nx = s > 0 ? this.G[s - 1] : null; let a = 0;
    for (let t = 1; t <= T; t++) { const p = Math.min(.8, u / U * (1 + this.phi[t] * (s ? .5 : 2.2))); a = p * (nx ? nx[t - 1] : 1) + Math.max(0, 1 - p - this.hz[t]) * a; }
    let t2 = tai + 1 + m.tai + this.fixed; for (let k = 27; k < 34; k++) if (h.c[k] >= 2) t2 += honorTai(k, this.seat, this.round) * (h.c[k] >= 3 ? 1 : .6);
    return a * (base + unit * this.st.tai * t2) * 1.75;
  }
}

// ---- 把一手牌（待打）換成每張打法的分數 ----
const PUSH = [3, 2.6, 2.2, 1.8, 1.5, 1.2, 1, 1, 1];      // 各向聽若硬衝，大約還要冒險幾次
export function discardOptions(pl, h, meldList, { skip } = {}) {
  const { tb, st, Tnow: T } = pl, m = pl.setMelds(meldList), out = [], ks = [], { left } = tb;
  let bestS = 99;
  for (let k = 0; k < 34; k++) {
    if (!h.c[k] || (skip && skip(k))) continue;
    h.sub(k); const s = h.improve(ks); let u = 0; const kinds = [];
    for (const x of ks) { u += left[x]; kinds.push({ k: x, left: left[x] }); }
    h.add(k); if (s < bestS) bestS = s;
    out.push({ kind: k, shanten: s, total: u, kinds });
  }
  // 值得深算的：向聽最好的前幾名；其餘用估的
  const deep = out.filter(o => o.shanten === bestS).sort((a, b) => b.total - a.total).slice(0, st.root || 7);
  for (const o of out) {
    h.sub(o.kind);
    const dp = deep.includes(o) ? st.depth : Math.min(st.depth, 1);
    o.win = pl.value(h, m, dp)[T];
    const p = o.shanten > 0 ? pl.plan(h, m) : 0;
    if (p > o.win) { o.win = p; o.plan = true; }
    else if (o.shanten > bestS) o.win *= Math.max(0, 1 - st.back * (o.shanten - bestS));   // 倒退要有明顯好處才值得
    h.add(o.kind);
    o.risk = tb.risk[o.kind] * st.risk; o.prob = tb.prob[o.kind];
    o.net = settle(pl, o.win, o.shanten);
    o.value = o.net * (1 - Math.min(.6, o.prob)) - o.risk + (st.back ? idle(pl, h.c, o.kind) : 0);
  }
  if (st.guard) {
    let keep = null, wide = null;              // 不倒退裡分數最好的、等最寬的：跟兩個比都要有理由
    for (const o of out) if (o.shanten === bestS) { if (!keep || o.value > keep.value) keep = o; if (!wide || o.total > wide.total || (o.total === wide.total && tb.risk[o.kind] < tb.risk[wide.kind])) wide = o; }
    for (const o of out) if (o.shanten > bestS && !(excused(pl, h, m, keep, o) && (wide === keep || excused(pl, h, m, wide, o)))) { o.retreat = true; o.value = Math.min(o.value, keep.value - 3 * (o.shanten - bestS)); }
  }
  return out.sort((a, b) => b.value - a.value || b.total - a.total);
}
// 倒退（打完離聽牌更遠）要說得出理由：明顯比較安全、來不及胡了、放棄差很遠的嚦咕嚦咕、或真的靠近一條大牌路線。
// 只因為「有用的牌變多」就倒退，重洗牌打到底平均是虧的（tools/blunder.mjs ref）
function excused(pl, h, m, keep, o) {
  const { tb, st, Tnow: T } = pl, s = keep.shanten;
  if (s >= T || tb.risk[keep.kind] - tb.risk[o.kind] >= st.guard || (s === 0 && !keep.total)) return true;
  const at = (k, f) => { h.sub(k); const x = f(h); h.add(k); return x; };
  if (!m.n && s > 0 && o.total > keep.total) {
    const std = x => x.shanten(false); let b = 99; for (let k = 0; k < 34; k++) if (h.c[k]) b = Math.min(b, at(k, std));
    if (at(o.kind, std) <= b) return true;
  }
  const A = at(o.kind, x => routeNeeds(x, m)), B = at(keep.kind, x => routeNeeds(x, m));
  return A.some((n, i) => n < B[i] && n - s - 1 <= (s ? 2 : 1) && T >= n * 2);
}
// 混一色×3、清一色×3、碰碰胡各還差幾張（含胡的那張）；走不通＝99
function routeNeeds(h, m) {
  const out = [];
  for (let s = 0; s < 3; s++) for (const honor of [true, false]) {
    if ((m.suit & ~(1 << s)) || (!honor && m.honor)) { out.push(99); continue; }
    const c = new Uint8Array(34); for (let k = 0; k < 34; k++) if (k >= 27 ? honor : (k / 9 | 0) === s) c[k] = h.c[k];
    out.push(new Hand(c, m.n).shanten() + 1);
  }
  let t = 0, p = 0; const M = 5 - m.n; for (let k = 0; k < 34; k++) if (h.c[k] >= 3) t++; else if (h.c[k] === 2) p++;
  const tt = Math.min(t, M), pp = Math.min(p + t - tt, M - tt + 1);
  out.push(m.chi ? 99 : 2 * (M - tt) + 1 - pp + Math.max(0, M - tt - pp));
  return out;
}
// 差不多好的時候，先丟沒人作伴的牌：客風、有台的字牌、邊邊的數字
function idle(pl, c, k) {
  if (c[k] > 1) return 0;
  if (k >= 27) return honorTai(k, pl.seat, pl.round) ? .3 : .9;
  const n = k % 9; if ((n && c[k - 1]) || (n > 1 && c[k - 2]) || (n < 8 && c[k + 1]) || (n < 7 && c[k + 2])) return 0;
  return n === 0 || n === 8 ? .6 : n === 1 || n === 7 ? .45 : .2;
}
// 續攻的淨值：扣掉之後硬衝的風險；不划算就會收手，所以不會低於 0（但保留一點排序用的餘溫）
export function settle(pl, win, s) {
  const { tb, st, T } = pl, c = tb.avgRisk * st.risk * st.future * Math.min(T, PUSH[Math.max(0, Math.min(8, s))]);
  const x = win - c, z = 12; return x > z * 6 ? x : z * Math.log1p(Math.exp(x / z));
}

// ---- 評估所有合法動作 ----
export function evaluate(view, legal, style = BASE_STYLE) {
  const tb = readTable(view), pl = new Planner(tb, style), me = view.seat, melds = view.melds[me];
  const c = new Array(34).fill(0); for (const id of handIds(view)) c[kindOf(id)]++;
  const res = [];
  if (legal.some(a => a.t === 'discard')) {
    const h = new Hand(c, melds.length), opts = discardOptions(pl, h, melds), byKind = new Map(opts.map(o => [o.kind, o]));
    for (const a of legal) {
      if (a.t === 'discard') { const o = byKind.get(kindOf(a.id)); res.push({ ...o, action: a }); }
      else if (a.t === 'tsumo') res.push({ action: a, value: 1e4, win: 1e4 });
      else if (a.t === 'ankong') {
        const c2 = c.slice(); c2[a.kind] = 0; res.push(kongOption(pl, a, c2, [...melds, { type: 'ankong', tiles: [a.kind * 4] }], 0));
      } else if (a.t === 'addkong') {
        const k = kindOf(a.id), c2 = c.slice(); c2[k]--; res.push(kongOption(pl, a, c2, melds, tb.risk[k] * style.risk * 1.2));
      }
    }
    if (style.kongBack) keepKong(res);
  } else if (view.last) {
    const h = new Hand(c, melds.length), m = pl.setMelds(melds), k = kindOf(view.last.id), s = h.shanten();
    const ks = []; h.improve(ks); const kinds = ks.map(x => ({ k: x, left: tb.left[x] }));
    const w = Math.max(pl.value(h, m, style.depth)[pl.T], s > 0 ? pl.plan(h, m, pl.T) : 0);
    const base = { shanten: s, kinds, total: kinds.reduce((x, y) => x + y.left, 0), win: w, risk: 0 };
    for (const a of legal) {
      if (a.t === 'pass') res.push({ ...base, action: a, value: settle(pl, w, s) });
      else if (a.t === 'ron') res.push({ action: a, value: 1e4, win: 1e4 });
      else if (a.t === 'kong') {
        const c2 = c.slice(); c2[k] = 0; const o = kongOption(pl, a, c2, [...melds, { type: 'kong', tiles: [k * 4] }], 0);
        res.push(o);
      } else {
        const c2 = c.slice(); for (const i of a.ids) c2[kindOf(i)]--;
        const h2 = new Hand(c2, melds.length + 1), p2 = pl;
        const o = discardOptions(p2, h2, [...melds, { type: a.t, tiles: a.t === 'pong' ? [k * 4] : [Math.min(k, ...a.ids.map(kindOf)) * 4] }])[0];
        // 手上已經有三張還拿去碰，等於浪費；沒有更接近聽牌就不碰
        const waste = a.t === 'pong' && c[k] >= 3 && o.shanten >= s ? Math.max(4, settle(pl, w, s) * .1) : 0;
        res.push({ ...o, action: a, then: o.kind, value: waste ? Math.min(o.value + style.meld, settle(pl, w, s) - waste) : o.value + style.meld });
      }
    }
    if (style.kongBack) keepKong(res);
  }
  res.sort((a, b) => b.value - a.value);
  return { options: res, table: tb, planner: pl };
}
// 為了槓把順子或對子拆掉、離聽牌更遠，不划算：不槓至少一樣好
function keepKong(res) {
  let b = null, s = 99; for (const o of res) if (o.action.t === 'discard' || o.action.t === 'pass') { s = Math.min(s, o.shanten); if (!b || o.value > b.value) b = o; }
  if (b) for (const o of res) if (o.shanten > s && (o.action.t === 'ankong' || o.action.t === 'addkong' || o.action.t === 'kong')) o.value = Math.min(o.value, b.value - 3);
}
// 槓：多摸一張，手牌少一組
function kongOption(pl, action, c, melds, risk) {
  const h = new Hand(c, melds.length), m = pl.setMelds(melds), ks = [], s = h.improve(ks), T = pl.Tnow, v = pl.value(h, m, pl.st.depth)[T];
  // 立刻補一張：摸到有用的牌就直接前進
  let p = 0, gain = 0; const { left, U } = pl.tb;
  for (const k of ks) {
    if (!left[k]) continue; const q = left[k] / U; p += q; h.add(k);
    if (s === 0) gain += q * pl.price(h.c, m, k, ks.length)[1]; else gain += q * pl.bestAfter(h, m, pl.st.depth)[Math.max(0, T - 1)];
    h.sub(k);
  }
  const win = Math.max(gain + (1 - p) * v, s > 0 ? pl.plan(h, m) : 0);
  return { action, shanten: s, kinds: ks.map(k => ({ k, left: left[k] })), total: ks.reduce((x, k) => x + left[k], 0), win, risk, value: settle(pl, win, s) - risk };
}
