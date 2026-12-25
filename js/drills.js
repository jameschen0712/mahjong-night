// 特訓場出題：next(kind, {level 1-5, leaks, random}) → 題目
//   {id,kind,title,prompt,hand:[ids],melds?,rivers?,flowers?,info?,options:[{id,label,tile?}],multi,answer:[id],best,explain,seconds}
//   options[].note：選錯這一項時的說明；有 note 就顯示 lead＋note，沒有就顯示 explain。
//   options[].tile：何切／防守是手上的實體牌 id；聽牌是牌種 kind。answer 有多個且 multi=false 表示任一個都對。
//   melds：何切／防守是四家 [[..]×4]（0 是自己），聽牌／算台是自己的 [meld]。info 見 drill.js 頁面。
import { kindOf, nameOf, counts, sortIds } from './tiles.js';
import { score, waitsOf, isWinCounts } from './score.js';
import { waits, Hand } from './hand.js';
import { evaluate, readTable } from './bot-eval.js';
import { decide, paramsFor } from './bot.js';
import { kindsText } from './coach.js';
import * as E from './engine.js';

const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const pick = (r, a) => a[Math.floor(r() * a.length)];
const shuffled = (r, a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let serial = 0;
const uid = k => `${k}-${Date.now().toString(36)}-${(serial++).toString(36)}`;
const opt = (id, tile) => ({ id: String(id), label: nameOf(id), tile });

// 發牌器：同一題內同種牌不會超過四張
class Bag {
  constructor(r) { this.r = r; this.free = range(0, 34).map(k => shuffled(r, range(k * 4, k * 4 + 4))); }
  has(k, n = 1) { return this.free[k].length >= n; }
  take(k) { return this.free[k].pop(); }
  many(ks) { const c = {}; for (const k of ks) c[k] = (c[k] || 0) + 1; for (const k in c) if (!this.has(k, c[k])) return null; return ks.map(k => this.take(k)); }
}
// 隨機一組面子（kind 陣列）；suits 限定花色，pTrip 出刻子的機率，honor 是否可用字牌
function setKinds(r, suits, pTrip, honor) {
  if (r() < pTrip) { const k = honor && r() < .45 ? 27 + Math.floor(r() * 7) : pick(r, suits) * 9 + Math.floor(r() * 9); return [k, k, k]; }
  const k = pick(r, suits) * 9 + Math.floor(r() * 7); return [k, k + 1, k + 2];
}
const loop = (f, what) => { for (let i = 0; i < 4000; i++) { const q = f(); if (q) return q; } throw new Error('出題失敗 ' + what); };

export function next(kind, { level = 1, leaks = [], random = Math.random } = {}) {
  level = Math.max(1, Math.min(5, Math.round(level) || 1));
  const ids = new Set((leaks || []).map(l => typeof l === 'string' ? l : l?.id));
  const f = { discard: qDiscard, wait: qWait, tai: qTai, defense: qDefense }[kind]; if (!f) throw new Error('沒有這種題目 ' + kind);
  return loop(() => f(random, level, ids), kind);
}

// ---- 何切 ----
// 從成胡的牌抽換幾張，再請最強電腦算每張的價值；答案要明顯好過其他選項才出題
function qDiscard(r, L, leaks) {
  const miss = L <= 1 ? 1 : L <= 3 ? pick(r, [1, 2]) : pick(r, [2, 2, 3]), nm = L <= 1 ? pick(r, [1, 2, 3]) : L <= 3 ? pick(r, [0, 1, 2]) : pick(r, [0, 0, 1]);
  const suits = shuffled(r, [0, 1, 2]).slice(0, L >= 4 ? 2 : 3), bag = new Bag(r), hand = [], melds = [];
  for (let i = 0; i < 5; i++) {
    const ks = setKinds(r, suits, i < nm ? .5 : .22, true), t = bag.many(ks); if (!t) return null;
    if (i < nm) melds.push({ type: ks[0] === ks[1] ? 'pong' : 'chi', tiles: sortIds(t), from: ks[0] === ks[1] ? 1 + Math.floor(r() * 3) : 3, claimed: t[0] }); else hand.push(...t);
  }
  const pk = r() < .3 ? 27 + Math.floor(r() * 7) : pick(r, suits) * 9 + Math.floor(r() * 9), p = bag.many([pk, pk]); if (!p) return null; hand.push(...p);
  for (let i = 0; i <= miss; i++) hand.splice(Math.floor(r() * hand.length), 1);
  while (hand.length < 17 - 3 * nm) { const k = r() < (L >= 3 ? .06 : .25) ? 27 + Math.floor(r() * 7) : pick(r, suits) * 9 + Math.floor(r() * 9); if (!bag.has(k)) return null; hand.push(bag.take(k)); }
  sortIds(hand).forEach((x, i) => { hand[i] = x; });
  const seatWind = Math.floor(r() * 4), roundWind = Math.floor(r() * 2), dealer = (4 - seatWind) % 4;
  const view = { seat: 0, turn: 0, phase: 'turn', hand, drawn: null, seatWind, roundWind, dealer, round: roundWind, streak: 0, melds: [melds, [], [], []], flowers: [[], [], [], []], rivers: [[], [], [], []], left: 56, last: null, log: [], opts: { base: 100, unit: 20 } };
  const legal = hand.map(id => ({ t: 'discard', id })), seen = new Set();
  const os = evaluate(view, legal, paramsFor('balanced', 'hard')).options.filter(o => !seen.has(o.kind) && seen.add(o.kind));
  const b = os[0]; if (b.shanten < 0 || b.shanten > miss || new Hand(counts(hand), nm).shanten() < 0) return null;
  // 有用的牌也要最多，理由才講得清楚
  const most = Math.max(...os.filter(o => o.shanten === b.shanten).map(o => o.total)); if (b.total < most) return null;
  const good = os.filter(o => o.shanten === b.shanten && o.total === b.total && b.value - o.value < 3); if (good.length > 2) return null;
  if (os.some(o => !good.includes(o) && o.shanten === b.shanten && o.total === b.total)) return null;   // 有別張一樣好卻不算對，就不出這題
  const gap = [22, 15, 11, 8, 6][L - 1], bad = os.filter(o => !good.includes(o) && b.value - o.value >= gap && (o.shanten > b.shanten || o.total < b.total)); if (bad.length < 3) return null;
  // 難題要有「差一點點」的陷阱；弱點題則限定題型
  const near = bad[0], sameS = near.shanten === b.shanten;
  if (L >= 3 && (!sameS || (b.kind >= 27 && counts(hand)[b.kind] === 1))) return null;
  if (leaks.has('narrow') && !sameS && r() < .7) return null;
  if (leaks.has('backward') && sameS && r() < .6) return null;
  if ((leaks.has('wait') || leaks.has('tenpai')) && b.shanten !== 0 && r() < .7) return null;
  const opts = [...good, ...bad.slice(0, (L >= 3 ? 6 : 5) - good.length)].sort((x, y) => x.kind - y.kind), idOf = k => hand.find(i => kindOf(i) === k);
  const lefts = o => o.kinds.filter(x => x.left), B = '打' + nameOf(b.kind);
  const say = o => o.shanten === 0 ? `聽${kindsText(lefts(o).map(x => x.k))} ${o.total} 張` : `離聽牌差 ${o.shanten} 張，有用的牌 ${lefts(o).length} 種 ${o.total} 張`;
  const tail = near.shanten > b.shanten ? `打${nameOf(near.kind)}會退一步，變成差 ${near.shanten} 張。` : `打${nameOf(near.kind)}只剩 ${near.total} 張。`;
  const lead = `${B}，${say(b)}。${good[1] ? `打${nameOf(good[1].kind)}也一樣好。` : ''}`;
  const note = o => o.shanten > b.shanten ? `你打${nameOf(o.kind)}會退一步，變成差 ${o.shanten} 張。` : `你打${nameOf(o.kind)}，${b.shanten ? '有用的牌' : '能胡的牌'}只剩 ${o.total} 張。`;
  return {
    id: uid('discard'), kind: 'discard', title: '何切', prompt: b.shanten === 0 ? '打哪張，聽得最寬？' : '這手該打哪張？', hand, melds: view.melds, info: { seatWind, roundWind },
    options: opts.map(o => ({ ...opt(o.kind, idOf(o.kind)), note: good.includes(o) ? '' : note(o) })), lead, multi: false, answer: good.map(o => String(o.kind)), best: String(b.kind),
    explain: lead + tail, seconds: [30, 30, 35, 40, 45][L - 1],
  };
}

// ---- 聽牌 ----
function qWait(r, L, leaks) {
  const nm = [pick(r, [3, 4]), pick(r, [2, 3]), pick(r, [1, 2, 3]), pick(r, [0, 1, 2]), pick(r, [0, 1])][L - 1];
  const main = Math.floor(r() * 3), suits = L <= 1 ? [0, 1, 2] : L <= 3 ? shuffled(r, [0, 1, 2]).slice(0, 2) : [main], bag = new Bag(r), melds = [], hand = [];
  const pT = L <= 1 ? .2 : .4;
  for (let i = 0; i < 5; i++) {
    const ks = setKinds(r, i < nm ? [0, 1, 2] : suits, i < nm ? .5 : pT, i < nm || L <= 3), t = bag.many(ks); if (!t) return null;
    if (i < nm) melds.push({ type: ks[0] === ks[1] ? 'pong' : 'chi', tiles: sortIds(t), from: 3, claimed: t[0] }); else hand.push(...t);
  }
  const pk = pick(r, suits) * 9 + Math.floor(r() * 9), p = bag.many([pk, pk]); if (!p) return null; hand.push(...p);
  hand.splice(Math.floor(r() * hand.length), 1);
  const c = counts(hand), ks = waitsOf(hand, melds), own = counts([...hand, ...melds.flatMap(m => m.tiles)]);
  if (String(ks) !== String(waits(c, nm).filter(k => own[k] < 4))) return null;      // 兩套獨立算法必須一致
  const [lo, hi] = [[1, 2], [2, 3], [2, 4], [3, 6], [4, 9]][L - 1]; if (ks.length < lo || ks.length > hi) return null;
  if ((leaks.has('wait') || leaks.has('tenpai')) && ks.length < 2) return null;
  // 干擾選項：聽牌附近、看起來也像的牌
  const nearBy = new Set(); for (const k of [...ks, ...hand.map(kindOf)]) for (const d of [-3, -2, -1, 0, 1, 2, 3]) { const x = k + d; if (k < 27 ? x >= 0 && x < 27 && (x / 9 | 0) === (k / 9 | 0) : !d) nearBy.add(x); }
  const dist = x => Math.min(...ks.map(k => x < 27 && k < 27 && (x / 9 | 0) === (k / 9 | 0) ? Math.abs(x - k) : 6)) + r() * 2;
  const fake = [...nearBy].filter(x => !ks.includes(x) && own[x] < 4).map(x => [dist(x), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const n = Math.min(10, Math.max(5 + (L > 2 ? 1 : 0) + (L > 3 ? 1 : 0), ks.length + 2)); if (fake.length < n - ks.length) return null;
  const all = [...ks, ...fake.slice(0, n - ks.length)].sort((a, b) => a - b);
  sortIds(hand).forEach((x, i) => { hand[i] = x; });
  if (all.every(k => hand.includes(k))) return null;             // 避免 kind 與實體牌 id 混淆
  const left = ks.reduce((a, k) => a + 4 - own[k], 0);
  return {
    id: uid('wait'), kind: 'wait', title: '聽牌', prompt: '這手聽哪幾張？全部選出來', hand, melds, options: all.map(k => opt(k, k)), multi: true, answer: ks.map(String), best: String(ks[0]),
    explain: `聽${kindsText(ks)}，共 ${ks.length} 種 ${left} 張。${waitTip(c, ks, nm)}${fullTip(c, own, nm)}`, seconds: [25, 30, 40, 55, 70][L - 1],
  };
}
// 牌型上能胡、但四張都在自己手上（含吃碰）的牌，不算聽；要講清楚，免得以為漏了答案
function fullTip(c0, own, nm) {
  const c = c0.slice(), ks = own.flatMap((n, k) => { if (n < 4) return []; c[k]++; const w = isWinCounts(c, nm); c[k]--; return w ? [k] : []; });
  return ks.length ? `${kindsText(ks)}四張都在自己這邊，不算聽。` : '';
}
// 用「哪一塊負責聽」說明：拿掉完整面子後剩下的核心
function waitTip(c0, ks, nm) {
  const need = 5 - nm; let core = null;
  const rec = (c, from, left) => {
    const tot = c.reduce((a, b) => a + b, 0);
    if (!core || tot < core.reduce((a, b) => a + b, 0)) { if (String(waits(c, 5 - (tot - 1) / 3)) === String(ks)) core = c.slice(); else return; }
    if (tot <= 1) return;
    for (let k = from; k < 34; k++) {
      if (c[k] >= 3) { c[k] -= 3; rec(c, k, left - 1); c[k] += 3; }
      if (k < 27 && k % 9 < 7 && c[k] && c[k + 1] && c[k + 2]) { c[k]--; c[k + 1]--; c[k + 2]--; rec(c, k, left - 1); c[k]++; c[k + 1]++; c[k + 2]++; }
    }
  };
  rec(c0.slice(), 0, need);
  if (!core) return '';
  const l = []; core.forEach((n, k) => { for (let i = 0; i < n; i++) l.push(k); });
  const [a, b, x, y] = l;
  if (l.length === 1) return `其他都湊好了，只剩${nameOf(a)}沒有伴，等另一張來配成一對，叫單吊。`;
  if (l.length === 4 && a === b && x === y) return `${nameOf(a)}和${nameOf(x)}各有一對，哪一對先變三張，另一對就當眼睛。`;
  if (l.length === 4 && new Set(l).size === 3) {
    const pair = l.find((k, i) => l.indexOf(k) !== i), two = l.filter(k => k !== pair);
    if (two.length === 2 && two[0] < 27 && two[1] < 27 && (two[0] / 9 | 0) === (two[1] / 9 | 0) && two[1] - two[0] <= 2) return `${nameOf(pair)}當眼睛，剩下${kindsText(two)}等人來接${two[1] - two[0] === 2 ? '中間那張' : ks.length === 1 ? '，只有一邊能接' : '，兩邊都能接'}。`;
  }
  return l.length < c0.reduce((a, b) => a + b, 0) ? `先拿掉已經湊好三張的，看${kindsText(l)}這一塊就清楚了。` : '每一塊都互相牽連，要整手一起看。';
}

// ---- 算台 ----
function qTai(r, L) {
  const theme = pick(r, [['simple'], ['simple', 'flush', 'honor'], ['flush', 'honor', 'pong', 'simple', 'ping'], ['flush', 'honor', 'pong', 'an', 'ping'], ['flush', 'honor', 'pong', 'an', 'ligu', 'pure']][L - 1]);
  const bag = new Bag(r), melds = [], hand = [], suits = theme === 'flush' || theme === 'pure' ? [Math.floor(r() * 3)] : [0, 1, 2];
  const seatWind = Math.floor(r() * 4), roundWind = Math.floor(r() * 4);
  if (theme === 'ligu') { const ks = shuffled(r, range(0, 34)).slice(0, 8); for (const [i, k] of ks.entries()) hand.push(...bag.many(i ? [k, k] : [k, k, k])); }
  else {
    const nm = theme === 'an' ? pick(r, [0, 1]) : theme === 'ping' ? pick(r, [0, 1, 2]) : pick(r, [0, 1, 2, 3, 4]), pT = { pong: 1, an: .8, ping: 0, honor: .6 }[theme] ?? .25;
    for (let i = 0; i < 5; i++) {
      let ks = setKinds(r, suits, pT, theme !== 'pure'); if (theme === 'honor' && i < 2) { const k = pick(r, [31, 32, 33, 27 + seatWind, 27 + roundWind]); ks = [k, k, k]; }
      const t = bag.many(ks); if (!t) return null;
      if (i >= 5 - nm) melds.push({ type: ks[0] !== ks[1] ? 'chi' : L >= 3 && r() < .15 && bag.has(ks[0]) ? (t.push(bag.take(ks[0])), pick(r, ['kong', 'ankong'])) : 'pong', tiles: sortIds(t), from: 3, claimed: t[0] }); else hand.push(...t);
    }
    const pk = theme !== 'ping' && theme !== 'pure' && r() < .35 ? 27 + Math.floor(r() * 7) : pick(r, suits) * 9 + Math.floor(r() * 9), p = bag.many([pk, pk]); if (!p) return null; hand.push(...p);
  }
  for (const m of melds) if (m.type === 'ankong') m.from = m.claimed = null;
  const winId = pick(r, hand), tsumo = r() < .4, isDealer = L >= 4 && r() < .3, streak = isDealer && r() < .5 ? 1 + Math.floor(r() * 2) : 0;
  const flowers = theme !== 'ping' && r() < .5 ? shuffled(r, range(136, 144)).slice(0, 1 + Math.floor(r() * 2)) : [];
  const flags = L >= 4 && r() < .15 ? (tsumo ? pick(r, [{ lastTile: true }, { afterKong: true }]) : { lastTile: true }) : {};
  if (flags.afterKong && !melds.some(m => m.type.includes('kong'))) delete flags.afterKong;
  const sw = isDealer ? 0 : seatWind || 1, res = score({ hand, melds, flowers, winId, tsumo, seatWind: sw, roundWind, isDealer, streak, flags }); if (!res) return null;
  const items = [...res.items, ...res.dealerItems], total = res.tai + res.dealerTai, n = items.length;
  const [lo, hi] = [[1, 3], [2, 4], [2, 5], [3, 7], [4, 9]][L - 1]; if (n < lo || n > hi || (L === 1 && total > 6)) return null;
  // 干擾：漏算其中一項、多算常見的一台
  const cand = new Set(); for (const i of items) cand.add(total - i.tai); for (const d of [1, -1, 2, -2, 3, 4]) cand.add(total + d);
  cand.delete(total); const fake = shuffled(r, [...cand].filter(x => x >= 0).slice(0, 5)).slice(0, 3); if (fake.length < 3) return null;
  const nums = [total, ...fake].sort((a, b) => a - b), tags = [];
  if (flags.lastTile) tags.push('最後一張'); if (flags.afterKong) tags.push('槓後補牌'); tags.push('胡' + nameOf(kindOf(winId)));
  sortIds(hand).forEach((x, i) => { hand[i] = x; });
  // 看起來像有台、其實不算的牌，補一句原因
  const wc = counts([...hand, ...melds.flatMap(m => m.tiles)]), dead = [27, 28, 29, 30].filter(k => wc[k] >= 3 && k !== 27 + sw && k !== 27 + roundWind), off = flowers.filter(f => (f - 136) % 4 !== sw);
  const idle = items.some(i => i.tai >= 8) ? '' : dead.length ? `${kindsText(dead)}不是圈風也不是你的門風，不算台。` : off.length ? `你是${nameOf(27 + sw)}，${off.map(f => nameOf(kindOf(f))).join('、')}不是你的花，不算台。` : '';
  return {
    id: uid('tai'), kind: 'tai', title: '算台', prompt: isDealer ? '這手總共幾台？（含莊家台）' : '這手總共幾台？', hand, melds, flowers, info: { seatWind: sw, roundWind, isDealer, streak, tsumo, winId, tags, flags },
    options: nums.map(x => ({ id: String(x), label: x + ' 台' })), multi: false, answer: [String(total)], best: String(total),
    explain: (n ? items.map(i => `${i.name} ${i.tai}`).join('、') : '沒有台') + `，合計 ${total} 台。${idle}`, seconds: [30, 40, 45, 60, 70][L - 1],
  };
}

// ---- 防守 ----
// 用電腦實際打一局，停在有人很像聽牌的時候。正解一律是「講得出道理的絕對安全」：
//   剛打過（大家最後一次動手牌之後有人打過、沒人胡），或四張都看得見的字牌
function qDefense(r, L) {
  const s = E.newHand({ dealer: Math.floor(r() * 4), round: Math.floor(r() * 2), seed: Math.floor(r() * 2 ** 31) }), found = [];
  E.start(s);
  const st = range(0, 4).map(() => pick(r, ['caller', 'rush', 'balanced', 'big']));
  for (let g = 0; s.phase !== 'end' && g < 400; g++) {
    const p = E.pending(s)[0], l = E.legal(s, p), v = E.view(s, p);
    if (p === 0 && s.phase === 'turn' && !l.some(a => a.t === 'tsumo') && v.hand.length >= 7) { const q = defenseFrom(v, r, L); if (q) found.push(q); }
    E.act(s, p, decide(v, l, { style: st[p], level: 'mid', random: r }));
  }
  return found.length ? pick(r, found) : null;
}
function defenseFrom(v, r, L) {
  const tb = readTable(v), foe = [...tb.opp].sort((a, b) => b.pT - a.pT)[0];
  if (foe.pT < .3 || (L <= 2 && foe.melds.length < 3)) return null;
  const hc = counts(v.hand), ks = range(0, 34).filter(k => hc[k]), WHO = ['你', '下家', '對家', '上家'], w = WHO[foe.seat];
  const lastOf = k => tb.opp.filter(o => v.rivers[o.seat].length && !v.rivers[o.seat].at(-1).claimed && kindOf(v.rivers[o.seat].at(-1).id) === k);
  const reason = k => {
    if (k >= 27 && tb.left[k] === 0) return `${nameOf(k)}四張都看得到了，沒有人能靠它胡。`;
    if (tb.prob[k] === 0 && lastOf(k).length) return `${WHO[lastOf(k)[0].seat]}剛打過${nameOf(k)}，之後沒有人換過手牌，也沒人胡，跟著打最穩。`;
    return null;
  };
  const safe = ks.filter(k => reason(k)), risky = ks.filter(k => tb.prob[k] >= .012 && !(k >= 27 && tb.left[k] === 0)).sort((a, b) => tb.prob[b] - tb.prob[a]);
  if (!safe.length || safe.length > 3 || risky.length < 3) return null;
  // 難題的陷阱：他很早以前打過（後來換過牌就不算安全）、外面只剩一兩張的牌
  const trap = risky.filter(k => foe.own[k] || tb.left[k] <= 1);
  if (L >= 4 && !trap.length) return null;
  const n = L <= 1 ? 3 : L <= 3 ? 4 : 5, bad = [...new Set([...(L >= 3 ? trap.slice(0, 2) : []), ...risky])].slice(0, n); if (bad.length < 3) return null;
  const a = safe.slice(0, 2), opts = [...a, ...bad].sort((x, y) => x - y), id = k => v.hand.find(i => kindOf(i) === k), t = bad.find(k => foe.own[k]), worst = bad.reduce((x, y) => tb.prob[y] > tb.prob[x] ? y : x);
  const note = L >= 3 && t !== undefined ? `${nameOf(t)}他雖然打過，但後來又換過手牌，不保證安全。` : `${nameOf(worst)}最容易中。`;
  return {
    id: uid('defense'), kind: 'defense', title: '防守', prompt: foe.melds.length >= 3 ? `${w}吃碰 ${foe.melds.length} 組，打哪張最安全？` : `${w}像是聽了，打哪張最安全？`,
    hand: sortIds(v.hand), melds: v.melds, rivers: v.rivers, flowers: [], info: { seatWind: v.seatWind, roundWind: v.roundWind, left: v.left },
    options: opts.map(k => ({ ...opt(k, id(k)), note: a.includes(k) ? '' : foe.own[k] ? `你選的${nameOf(k)}${w}打過，但後來又換過手牌，不保證安全。` : `你選的${nameOf(k)}還${k === worst ? '最容易中' : '可能有人在等'}。`.replace('還最', '最') })), lead: reason(a[0]), multi: false, answer: a.map(String), best: String(a[0]), explain: reason(a[0]) + note, seconds: [25, 30, 35, 40, 45][L - 1],
  };
}
