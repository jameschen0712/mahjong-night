// 《聽牌夜》算台。規則說明見 docs/RULES.md。本檔不依賴 engine.js，AI 與介面可直接使用。
//
// score({hand, melds, flowers, winId, tsumo, seatWind, roundWind, isDealer, streak, waits, flags})
//   hand：暗手牌實體 id，「含」胡的那張（張數 = 17 - 3*melds.length；槓也算一組）
//   melds：[{type:'chi'|'pong'|'kong'|'ankong'|'addkong', tiles}]；flowers：花牌 id
//   waits：胡之前的聽牌 kind[]（可省略，會自動計算）；flags：{robKong,afterKong,lastTile,heaven,earth}
//   → {tai, items:[{id,name,tai}], dealerTai, dealerItems, waits}；不成胡回傳 null
//   tai／items「不含」莊家與連莊台；那部分放在 dealerTai（只在莊家參與的付款才加，見 payments）
// isWin(ids, meldCount)        ids 含胡的那張
// isWinCounts(counts34, meldCount)  同上，吃張數陣列（最快）
// waitsOf(ids, melds)          ids 不含胡的那張 → kind[]；自己已握滿四張（含副露）的牌不算聽
// flowerWind(kind)             花牌對應的風位 0-3（春梅=東 夏蘭=南 秋菊=西 冬竹=北）
// dealerTaiOf(streak)          1+2N；dealerItemsOf(streak) → 顯示用項目
// payments({winners:[{seat,tai}], loser, dealer, streak, base, unit})
//   loser=null 為自摸 → {delta:[4], pays:[[{from,tai,dealerTai,amount}]]}（pays 與 winners 同順序，tai 已含 dealerTai）
import { counts, kindOf, isFlower, nameOf } from './tiles.js';

const isOpen = m => m.type !== 'ankong';
export const flowerWind = k => [0, 1, 2, 3, 0, 1, 3, 2][k - 34];

// ---- 胡牌判定 ----
// 一門（起點 o、長度 n）是否能全部拆成面子；chi=false 為字牌
const T = new Int8Array(9);
function setsOnly(n, chi) {
  for (let i = 0; i < n; i++) {
    const r = T[i];
    if (r < 0) return false;
    const m = r % 3;           // 刻子不影響可行性：餘數必須由順子吃掉
    if (m) {
      if (!chi || i > n - 3) return false;
      T[i + 1] -= m; T[i + 2] -= m;
    }
  }
  return true;
}
const SUITS = [[0, 9, true], [9, 9, true], [18, 9, true], [27, 7, false]];
function standard(c, meldCount) {
  let pairSuit = -1, total = 0;
  for (let s = 0; s < 4; s++) {
    let n = 0; const [o, l] = SUITS[s];
    for (let i = 0; i < l; i++) n += c[o + i];
    total += n;
    if (n % 3 === 1) return false;
    if (n % 3 === 2) { if (pairSuit >= 0) return false; pairSuit = s; }
  }
  if (total !== 17 - 3 * meldCount || pairSuit < 0) return false;
  for (let s = 0; s < 4; s++) {
    if (s === pairSuit) continue;
    const [o, l, chi] = SUITS[s];
    for (let i = 0; i < l; i++) T[i] = c[o + i];
    if (!setsOnly(l, chi)) return false;
  }
  const [o, l, chi] = SUITS[pairSuit];
  for (let p = 0; p < l; p++) {
    if (c[o + p] < 2) continue;
    for (let i = 0; i < l; i++) T[i] = c[o + i];
    T[p] -= 2;
    if (setsOnly(l, chi)) return true;
  }
  return false;
}
// 嚦咕嚦咕：七對＋一刻，四張相同視為兩對
function liguCheck(c, meldCount) {
  if (meldCount) return false;
  let odd = 0, total = 0;
  for (let k = 0; k < 34; k++) {
    total += c[k];
    if (c[k] & 1) { if (c[k] !== 3 || odd) return false; odd = 1; }
  }
  return total === 17 && odd === 1;
}
export const isWinCounts = (c, meldCount = 0) => standard(c, meldCount) || liguCheck(c, meldCount);
export function isWin(ids, meldCount = 0) {
  if (ids.length !== 17 - 3 * meldCount) return false;
  for (const i of ids) if (isFlower(i)) return false;
  return isWinCounts(counts(ids), meldCount);
}

export function waitsOf(ids, melds = []) {
  const c = counts(ids), own = c.slice(), out = [];
  if (ids.length !== 16 - 3 * melds.length) return out;
  for (const m of melds) for (const i of m.tiles) own[kindOf(i)]++;
  for (let k = 0; k < 34; k++) {
    if (own[k] >= 4) continue;
    c[k]++;
    if (isWinCounts(c, melds.length)) out.push(k);
    c[k]--;
  }
  return out;
}

// ---- 拆法列舉：回傳 [{pair, sets:[{k, chi}]}] ----
function decompose(c0, need) {
  const c = c0.slice(), out = [], sets = [];
  let pair = -1;
  const rec = k => {
    while (k < 34 && !c[k]) k++;
    if (k === 34) { if (sets.length === need && pair >= 0) out.push({ pair, sets: sets.slice() }); return; }
    if (c[k] >= 3) { c[k] -= 3; sets.push({ k, chi: false }); rec(k); sets.pop(); c[k] += 3; }
    if (pair < 0 && c[k] >= 2) { c[k] -= 2; pair = k; rec(k); pair = -1; c[k] += 2; }
    if (k < 27 && k % 9 < 7 && c[k + 1] && c[k + 2]) {
      c[k]--; c[k + 1]--; c[k + 2]--; sets.push({ k, chi: true });
      rec(k);
      sets.pop(); c[k]++; c[k + 1]++; c[k + 2]++;
    }
  };
  rec(0);
  return out;
}

const it = (id, name, tai) => ({ id, name, tai });
const sum = a => a.reduce((x, i) => x + i.tai, 0);

function flowerItems(flowers, seatWind) {
  if (flowers.length === 8) return [it('eightFlowers', '八仙過海', 8)];
  const ks = flowers.map(kindOf), out = [];
  for (const [lo, name] of [[34, '春夏秋冬'], [38, '梅蘭竹菊']]) {
    const g = ks.filter(k => k >= lo && k < lo + 4);
    if (g.length === 4) out.push(it('flowerKong', '花槓 ' + name, 2));
    else for (const k of g) if (flowerWind(k) === seatWind) out.push(it('flower', '正花 ' + nameOf(k), 1));
  }
  return out;
}

export const dealerTaiOf = streak => 1 + 2 * (streak || 0);
export const dealerItemsOf = streak => streak
  ? [it('dealer', '莊家', 1), it('streak', `連${streak}拉${streak}`, 2 * streak)] : [it('dealer', '莊家', 1)];

export function score({ hand, melds = [], flowers = [], winId, tsumo = false, seatWind = 0, roundWind = 0,
  isDealer = false, streak = 0, waits, flags = {} }) {
  if (!isWin(hand, melds.length)) return null;
  const c = counts(hand), wk = kindOf(winId);
  const first = !!(flags.heaven || flags.earth);
  if (!waits) { const i = hand.indexOf(winId), h = hand.slice(); if (i < 0) throw new Error('hand 必須含 winId'); h.splice(i, 1); waits = waitsOf(h, melds); }
  const open = melds.filter(isOpen).length, closed = open === 0;
  const allOpen = open === 5;

  // 與拆法無關的台
  const base = [];
  if (flags.heaven) base.push(it('heaven', '天胡', 24));
  else if (flags.earth) base.push(it('earth', '地胡', 16));
  else {
    if (tsumo && flags.afterKong) base.push(it('afterKong', '槓上開花', 1));
    if (flags.lastTile) base.push(tsumo ? it('haidi', '海底撈月', 1) : it('hedi', '河底撈魚', 1));
    if (!tsumo && flags.robKong) base.push(it('robKong', '搶槓', 1));
    if (allOpen) base.push(tsumo ? it('banqiu', '半求人', 1) : it('quanqiu', '全求人', 2));
    else if (waits.length === 1) base.push(it('single', '獨聽', 1));
  }
  const all = c.slice();
  for (const m of melds) for (const i of m.tiles) all[kindOf(i)]++;
  const suits = new Set(); let honor = false;
  for (let k = 0; k < 34; k++) if (all[k]) { if (k < 27) suits.add(Math.floor(k / 9)); else honor = true; }
  if (!suits.size) base.push(it('ziyise', '字一色', 16));
  else if (suits.size === 1) base.push(honor ? it('hunyise', '混一色', 4) : it('qingyise', '清一色', 8));
  base.push(...flowerItems(flowers, seatWind));

  const door = concealedBuiltIn => {   // 門清／自摸
    if (first) return [];
    if (closed && !concealedBuiltIn) return [tsumo ? it('menqingTsumo', '門清自摸', 3) : it('menqing', '門清', 1)];
    return tsumo ? [it('tsumo', '自摸', 1)] : [];
  };
  const honors = trip => {             // 字牌刻子與三元、四喜
    const out = [], d = [31, 32, 33].filter(trip), w = [27, 28, 29, 30].filter(trip);
    return { out, d, w };
  };
  const honorItems = (trip, pair) => {
    const { out, d, w } = honors(trip);
    if (d.length === 3) out.push(it('dasanyuan', '大三元', 8));
    else if (d.length === 2 && pair >= 31) out.push(it('xiaosanyuan', '小三元', 4));
    else for (const k of d) out.push(it('dragon', nameOf(k), 1));
    if (w.length === 4) out.push(it('dasixi', '大四喜', 16));
    else if (w.length === 3 && pair >= 27 && pair <= 30) out.push(it('xiaosixi', '小四喜', 8));
    else {
      if (w.includes(27 + roundWind)) out.push(it('roundWind', '圈風 ' + nameOf(27 + roundWind), 1));
      if (w.includes(27 + seatWind)) out.push(it('seatWind', '門風 ' + nameOf(27 + seatWind), 1));
    }
    return out;
  };

  let best = null, bestTai = -1;
  const offer = items => { const t = sum(items); if (t > bestTai) { bestTai = t; best = items; } };

  const mTrip = melds.filter(m => m.type !== 'chi').map(m => kindOf(m.tiles[0]));
  const mAn = melds.filter(m => m.type === 'ankong').length;
  for (const { pair, sets } of decompose(c, 5 - melds.length)) {
    const trips = new Set(mTrip); let closedTrip = mAn, chis = melds.length - mTrip.length;
    for (const s of sets) if (s.chi) chis++; else { trips.add(s.k); closedTrip++; }
    const common = [...door(false), ...honorItems(k => trips.has(k), pair)];
    if (chis === 0) common.push(it('pengpeng', '碰碰胡', 4));
    // 放槍胡時，胡的那張若湊成刻子，該刻不是暗刻；能放進順子或眼就優先，保留暗刻
    let an = closedTrip;
    if (!tsumo && !first) {
      const elsewhere = pair === wk || sets.some(s => s.chi && wk >= s.k && wk <= s.k + 2);
      if (!elsewhere) an--;
    }
    if (an === 3) common.push(it('sananke', '三暗刻', 2));
    else if (an === 4) common.push(it('sianke', '四暗刻', 5));
    else if (an === 5) common.push(it('wuanke', '五暗刻', 8));
    if (chis === 5 && pair < 27 && !tsumo && !first && !flowers.length && waits.length > 1 &&
      sets.some(s => s.chi && ((wk === s.k && s.k % 9 <= 5) || (wk === s.k + 2 && s.k % 9 >= 1))))
      common.push(it('pinghu', '平胡', 2));
    offer(common);
  }
  if (liguCheck(c, melds.length)) {
    const t = c.indexOf(3);
    offer([it('ligu', '嚦咕嚦咕', 8), ...door(true), ...honorItems(k => k === t, -1)]);
  }
  const items = [...best, ...base].sort((a, b) => b.tai - a.tai);
  return { tai: sum(items), items, dealerTai: isDealer ? dealerTaiOf(streak) : 0, dealerItems: isDealer ? dealerItemsOf(streak) : [], waits };
}

export function payments({ winners, loser = null, dealer, streak = 0, base = 100, unit = 20 }) {
  const delta = [0, 0, 0, 0];
  const pays = winners.map(w => {
    const from = loser === null ? [0, 1, 2, 3].filter(x => x !== w.seat) : [loser];
    return from.map(f => {
      const dealerTai = w.seat === dealer || f === dealer ? dealerTaiOf(streak) : 0;
      const tai = w.tai + dealerTai, amount = base + unit * tai;
      delta[f] -= amount; delta[w.seat] += amount;
      return { from: f, tai, dealerTai, amount };
    });
  });
  return { delta, pays };
}
