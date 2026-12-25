// 《聽牌夜》規則引擎（純函式＋純 JSON 狀態）。規則見 docs/RULES.md。
//
// 流程：const s=newHand({dealer,round,streak,seed,opts}); start(s) → 事件；
//   while(s.phase!=='end') for(const p of pending(s)) act(s,p, 從 legal(s,p) 選一個) → 事件；之後 nextHand(s)
//   act 之後 pending 會變，請每次 act 後重新呼叫 pending。claim 階段收齊所有回應才結算。
//   phase：'deal'(尚未 start) | 'turn' | 'claim' | 'end'
//
// 【legal(s, seat)】→ action[]（輪不到就是 []）
//   turn ：{t:'discard',id}（手上每張實體牌各一個）{t:'tsumo'} {t:'ankong',kind} {t:'addkong',id}
//          剛吃／碰完只會有 discard（不能自摸、不能槓）。沒有 pass：不想自摸／槓就直接打牌。
//   claim：{t:'ron'} {t:'kong'} {t:'pong',ids:[2]} {t:'chi',ids:[2]} {t:'pass'}（ids 為自己手上的牌；pass 一定有）
//   act 收到的 action 內容必須等於 legal 給的其中一個，否則丟錯且 s 不變。
//
// 【view(s, seat)】AI／教練唯一可用的資訊：
//   { seat, hand:[ids 已排序，含剛摸的那張], drawn:自己剛摸的 id|null（別人摸牌時一律 null）,
//     seatWind, roundWind (0-3), phase, turn, dealer, round, streak,
//     handCounts:[4] 各家暗手張數, melds:[[{type,tiles,from,claimed}]×4]（暗槓為公開）, flowers:[ids×4],
//     rivers:[[{id,claimed?,tsumogiri}]×4], left 剩餘可摸張數,
//     last:{id,from,kong?:true}|null 最近一張打出的牌；claim 階段就是要回應的那張（kong=true 表示搶槓）,
//     passed:自己目前是否過水中, log:[{seat,action}] 只含已公開生效的動作（不含任何人的「過」）,
//     opts, result }
//   不含：別人手牌、牌牆、seed、誰在考慮／誰過水。
//
// 【s 額外欄位】wall/head/tail 牌牆與頭尾指標、firstDealer 起莊座位、passed:[4] 過水、
//   opt/resp claim 階段各家選項與已收回應、bloom 是否為補牌（槓上開花用）、seed。
//   補花不留在手上；s.hands[turn] 含 drawn。log 含 pass，log 項目 ok:true 代表該叫牌真的生效；
//   重播＝同參數 newHand → start → 依序 act(log[i].seat, log[i].action)。
//   melds 的 addkong 另有 added:後加的那張。被搶槓時該槓還原為 pong，被搶的牌放進該家 rivers（claimed,robbed:true）。
//   放槍胡的牌留在牌河（claimed:true），不會搬進胡家 s.hands；result.winners[].hand 才含胡的那張。
//
// 【opts】base 100、unit 20、multiRon true（一炮多響；false=截胡）、kongUpper true（可明槓上家；false=上家的牌只能碰）、
//   flowerWin true（八仙過海／七搶一，湊成立即自動結束）、flowerBloom true（摸牌補花後自摸也算槓上開花）
//
// 【事件】（完整資訊，給介面用；要給單一座位看請用 maskEvent(ev, seat)）
//   {e:'deal',seat:莊家,hands:[補花前的牌×4]}  {e:'flower',seat,id:花牌,repl:補進的牌|null,left}
//   {e:'draw',seat,id,left,kong:是否槓後補牌}（摸到花時照樣先給 draw，後面接 flower）
//   {e:'discard',seat,id,tsumogiri}  {e:'chi'|'pong'|'kong',seat,id:叫的牌,ids:手上出的牌,from,meld}
//   {e:'ankong',seat,kind,meld}  {e:'addkong',seat,id,meld}
//   {e:'ron',seat,id,from,tai,items,robKong,flowerWin}（一炮多響就連續多個）  {e:'tsumo',seat,id,tai,items,flowerWin}
//   {e:'exhaust',seat:null}
//
// 【result】{type, winners:[{seat,tai,items,winId,hand,waits,dealerTai,pays:[{from,tai,dealerTai,amount}],flowerWin}],
//   loser, delta:[4], robKong, dealerItems:[{id,name,tai}]}
//   winners[].tai／items 不含莊家連莊台；每筆付款的實際台數看 pays[].tai。flowerWin 時 winId 是花牌、hand 不成胡型。
import { ALL, rng, kindOf, isFlower, sortIds } from './tiles.js';
import { isWin, score, waitsOf, payments, dealerTaiOf, dealerItemsOf } from './score.js';

export const RESERVE = 16;
export const DEFAULT_OPTS = { base: 100, unit: 20, multiRon: true, kongUpper: true, flowerWin: true, flowerBloom: true };
const SEATS = [0, 1, 2, 3];
const copyAct = a => a.ids ? { ...a, ids: a.ids.slice() } : { ...a };
const copyMeld = m => ({ ...m, tiles: m.tiles.slice() });
const byKind = (hand, k) => hand.filter(i => kindOf(i) === k);

export function shuffle(seed) {
  const r = rng(seed), w = ALL.slice();
  for (let i = 143; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; }
  return w;
}

// 排出指定牌局的牌牆（教學與測試用）。draws 不分座位，照實際摸牌順序。hands[座位]＝起手牌（莊家可給 17 張，最後一張是第 17 張；不足會補滿）、
// draws＝開局後依序摸的牌、tail＝依序從牌尾補的牌。
// 其餘隨機；noFlower=true 時沒指定的花放進保留區，補牌總數不超過 max(4, tail 張數) 就不會摸到。
export function stackWall({ dealer = 0, hands = [], draws = [], tail = [], seed = 1, noFlower = true }) {
  const w = new Array(144).fill(-1), used = new Set();
  const put = (i, id) => { if (used.has(id) || w[i] !== -1 || !(id >= 0 && id < 144)) throw new Error('stackWall 牌重複或位置衝突 ' + id); used.add(id); w[i] = id; };
  SEATS.forEach(seat => (hands[seat] || []).forEach((id, n) => {
    if (n >= (seat === dealer ? 17 : 16)) throw new Error('stackWall 手牌太多');
    put(n === 16 ? 64 : (n >> 2) * 16 + ((seat - dealer + 4) % 4) * 4 + (n & 3), id);
  }));
  draws.forEach((id, n) => put(65 + n, id));
  tail.forEach((id, n) => put(143 - n, id));
  let rest = shuffle(seed).filter(i => !used.has(i));
  if (noFlower) {
    const fl = rest.filter(isFlower); rest = rest.filter(i => !isFlower(i));
    let p = 143 - Math.max(tail.length, 4);
    for (const f of fl) { while (w[p] !== -1) p--; w[p--] = f; }
  }
  for (let i = 0; i < 144; i++) if (w[i] === -1) w[i] = rest.pop();
  return w;
}

export function newHand({ dealer = 0, round = 0, streak = 0, seed = 1, opts = {}, wall, firstDealer = 0 } = {}) {
  if (wall && (wall.length !== 144 || new Set(wall).size !== 144 || wall.some(i => !Number.isInteger(i) || i < 0 || i > 143)))
    throw new Error('wall 必須是 0..143 的一個排列');
  return {
    phase: 'deal', turn: dealer, dealer, round, streak, firstDealer, seed,
    hands: [[], [], [], []], drawn: null, melds: [[], [], [], []], flowers: [[], [], [], []], rivers: [[], [], [], []],
    wall: wall ? wall.slice() : shuffle(seed), head: 0, tail: 144, left: 144 - RESERVE,
    last: null, passed: [false, false, false, false], bloom: false, opt: null, resp: null,
    log: [], opts: { ...DEFAULT_OPTS, ...opts }, result: null,
  };
}

const sync = s => { s.left = s.tail - s.head - RESERVE; };
const front = s => { const id = s.wall[s.head++]; sync(s); return id; };
const back = s => { const id = s.wall[--s.tail]; sync(s); return id; };
const drop = (h, id) => { h.splice(h.indexOf(id), 1); };
const add = (s, seat, id) => { const h = s.hands[seat]; let i = h.length; while (i && h[i - 1] > id) i--; h.splice(i, 0, id); };

export function start(s) {
  if (s.phase !== 'deal') throw new Error('已經開局');
  const ev = [], d = s.dealer;
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) for (let n = 0; n < 4; n++) s.hands[(d + i) % 4].push(front(s));
  s.drawn = front(s); s.hands[d].push(s.drawn);
  ev.push({ e: 'deal', seat: d, hands: s.hands.map(h => h.slice()) });
  // 補花：莊家起輪流，把手上的花補完換下一家；補進來又是花，等下一輪再補
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < 4; i++) {
      const seat = (d + i) % 4;
      for (const f of s.hands[seat].filter(isFlower)) {
        again = true;
        drop(s.hands[seat], f); s.flowers[seat].push(f);
        if (flowerWin(s, seat, f, ev)) { s.hands = s.hands.map(sortIds); return ev; }
        const repl = back(s); s.hands[seat].push(repl);
        if (s.drawn === f) s.drawn = repl;
        ev.push({ e: 'flower', seat, id: f, repl, left: s.left });
      }
    }
  }
  s.hands = s.hands.map(sortIds);
  s.phase = 'turn'; s.turn = d;
  return ev;
}

// 八仙過海／七搶一：花 f 剛亮在 seat 面前。成立時（含亮花事件）結束本局
function flowerWin(s, seat, f, ev) {
  if (!s.opts.flowerWin) return false;
  let w = SEATS.find(x => s.flowers[x].length === 8), loser = null, id = f;
  if (w === undefined) {
    w = SEATS.find(x => s.flowers[x].length === 7);
    loser = SEATS.find(x => s.flowers[x].length === 1);
    if (w === undefined || loser === undefined) return false;
    id = s.flowers[loser][0];
  }
  ev.push({ e: 'flower', seat, id: f, repl: null, left: s.left });
  s.drawn = null;
  const items = [loser === null ? { id: 'eightFlowers', name: '八仙過海', tai: 8 } : { id: 'robFlower', name: '七搶一', tai: 8 }];
  finish(s, [{ seat: w, tai: 8, items, winId: id, hand: sortIds(s.hands[w]), waits: [], flowerWin: true }], loser, false, ev);
  return true;
}

function finish(s, winners, loser, robKong, ev) {
  const p = payments({ winners, loser, dealer: s.dealer, streak: s.streak, base: s.opts.base, unit: s.opts.unit });
  winners.forEach((w, i) => { w.flowerWin = !!w.flowerWin; w.dealerTai = w.seat === s.dealer ? dealerTaiOf(s.streak) : 0; w.pays = p.pays[i]; });
  const type = !winners.length ? 'exhaust' : loser === null ? 'tsumo' : 'ron';
  s.result = { type, winners, loser, delta: p.delta, robKong, dealerItems: dealerItemsOf(s.streak) };
  s.phase = 'end'; s.opt = s.resp = null;
  if (type === 'exhaust') ev.push({ e: 'exhaust', seat: null });
  for (const w of winners) {
    const e = { e: type, seat: w.seat, id: w.winId, tai: w.tai, items: w.items.map(x => ({ ...x })), flowerWin: w.flowerWin };
    if (type === 'ron') { e.from = loser; e.robKong = robKong; }
    ev.push(e);
  }
}

// seat 摸牌（kong=從牌尾補）。摸到花就連續補；沒有牌可摸即流局
function drawFor(s, seat, kong, ev) {
  if (s.left <= 0) { s.drawn = null; finish(s, [], null, false, ev); return; }
  s.turn = seat; s.phase = 'turn'; s.passed[seat] = false; s.bloom = kong;
  let id = kong ? back(s) : front(s);
  ev.push({ e: 'draw', seat, id, left: s.left, kong });
  while (isFlower(id)) {
    s.flowers[seat].push(id);
    if (flowerWin(s, seat, id, ev)) return;
    if (s.left <= 0) {
      ev.push({ e: 'flower', seat, id, repl: null, left: s.left });
      s.drawn = null; finish(s, [], null, false, ev); return;
    }
    const f = id; id = back(s);
    if (s.opts.flowerBloom) s.bloom = true;
    ev.push({ e: 'flower', seat, id: f, repl: id, left: s.left });
  }
  add(s, seat, id); s.drawn = id;
}

const windOf = (s, seat) => (seat - s.dealer + 4) % 4;
function winner(s, seat, winId, tsumo, flags) {
  const hand = tsumo ? s.hands[seat].slice() : sortIds([...s.hands[seat], winId]);
  const before = s.hands[seat].filter(i => i !== winId);
  const r = score({
    hand, melds: s.melds[seat], flowers: s.flowers[seat], winId, tsumo, seatWind: windOf(s, seat), roundWind: s.round,
    waits: waitsOf(before, s.melds[seat]), flags,
  });
  return { seat, tai: r.tai, items: r.items, winId, hand, waits: r.waits };
}

function chiSets(hand, k) {
  if (k >= 27) return [];
  const n = k % 9, find = x => hand.find(i => kindOf(i) === x), out = [];
  for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
    if (n + a < 0 || n + b > 8) continue;
    const x = find(k + a), y = find(k + b);
    if (x !== undefined && y !== undefined) out.push([x, y]);
  }
  return out;
}

// 算出別家對 id 的選項；沒人可動作回傳 false
function openClaim(s, id, from, kong) {
  const k = kindOf(id), opt = [[], [], [], []];
  let any = false;
  for (const seat of SEATS) {
    if (seat === from) continue;
    const h = s.hands[seat], o = opt[seat];
    if (!s.passed[seat] && isWin([...h, id], s.melds[seat].length)) o.push({ t: 'ron' });
    if (!kong && s.left > 0) {   // 最後一張打出後只能胡
      const same = byKind(h, k);
      if (same.length === 3 && (s.opts.kongUpper !== false || seat !== (from + 1) % 4)) o.push({ t: 'kong' });
      if (same.length >= 2) o.push({ t: 'pong', ids: same.slice(0, 2) });
      if (seat === (from + 1) % 4) for (const ids of chiSets(h, k)) o.push({ t: 'chi', ids });
    }
    if (o.length) { o.push({ t: 'pass' }); any = true; }
  }
  if (!any) return false;
  s.phase = 'claim'; s.opt = opt; s.resp = [null, null, null, null];
  return true;
}

export function pending(s) {
  if (s.phase === 'turn') return [s.turn];
  if (s.phase === 'claim') return SEATS.filter(x => s.opt[x].length && !s.resp[x]);
  return [];
}

export function legal(s, seat) {
  if (s.phase === 'claim') return s.resp[seat] ? [] : s.opt[seat].map(copyAct);
  if (s.phase !== 'turn' || seat !== s.turn) return [];
  const h = s.hands[seat], out = [];
  if (s.drawn !== null) {
    if (isWin(h, s.melds[seat].length)) out.push({ t: 'tsumo' });
    if (s.left > 0) {
      for (let i = 0; i + 3 < h.length; i++) if (h[i] % 4 === 0 && h[i + 3] === h[i] + 3) out.push({ t: 'ankong', kind: kindOf(h[i]) });
      for (const m of s.melds[seat]) if (m.type === 'pong') {
        const id = h.find(i => kindOf(i) === kindOf(m.tiles[0]));
        if (id !== undefined) out.push({ t: 'addkong', id });
      }
    }
  }
  for (const id of h) out.push({ t: 'discard', id });
  return out;
}

const same = (a, b) => a.t === b.t && a.id === b.id && a.kind === b.kind &&
  (a.ids ? !!b.ids && a.ids.length === b.ids.length && a.ids.every(i => b.ids.includes(i)) : !b.ids);

export function act(s, seat, action) {
  const a = action && typeof action === 'object' && legal(s, seat).find(x => same(x, action));
  if (!a) throw new Error(`不合法的動作：座位 ${seat} ${JSON.stringify(action)}（phase=${s.phase} turn=${s.turn}）`);
  const ev = [];
  if (s.phase === 'claim') {
    s.log.push({ seat, action: a });
    s.resp[seat] = copyAct(a);
    if (a.t !== 'ron' && s.opt[seat][0].t === 'ron') s.passed[seat] = true;   // 過水
    if (!pending(s).length) resolve(s, ev);
    return ev;
  }
  const h = s.hands[seat], virgin = !s.log.length;
  s.log.push({ seat, action: a });
  if (a.t === 'tsumo') {
    const flags = {
      heaven: seat === s.dealer && virgin,
      earth: seat !== s.dealer && !s.rivers[seat].length && s.melds.every(m => !m.length),
      afterKong: s.bloom, lastTile: s.left === 0,
    };
    finish(s, [winner(s, seat, s.drawn, true, flags)], null, false, ev);
  } else if (a.t === 'ankong') {
    const tiles = byKind(h, a.kind);
    for (const i of tiles) drop(h, i);
    const meld = { type: 'ankong', tiles, from: null, claimed: null };
    s.melds[seat].push(meld);
    ev.push({ e: 'ankong', seat, kind: a.kind, meld: copyMeld(meld) });
    s.last = null;
    drawFor(s, seat, true, ev);
  } else if (a.t === 'addkong') {
    const m = s.melds[seat].find(x => x.type === 'pong' && kindOf(x.tiles[0]) === kindOf(a.id));
    drop(h, a.id);
    m.type = 'addkong'; m.tiles = sortIds([...m.tiles, a.id]); m.added = a.id;
    s.drawn = null; s.last = { id: a.id, from: seat, kong: true };
    ev.push({ e: 'addkong', seat, id: a.id, meld: copyMeld(m) });
    if (!openClaim(s, a.id, seat, true)) { s.last = null; drawFor(s, seat, true, ev); }
  } else {
    const tsumogiri = a.id === s.drawn;
    drop(h, a.id); s.drawn = null; s.bloom = false;
    s.rivers[seat].push({ id: a.id, tsumogiri });
    s.last = { id: a.id, from: seat };
    ev.push({ e: 'discard', seat, id: a.id, tsumogiri });
    if (!openClaim(s, a.id, seat, false)) drawFor(s, (seat + 1) % 4, false, ev);
  }
  return ev;
}

function resolve(s, ev) {
  const { id, from, kong } = s.last, order = [1, 2, 3].map(i => (from + i) % 4);
  const pick = (...t) => order.filter(x => s.resp[x] && t.includes(s.resp[x].t));
  const mark = seat => { for (let i = s.log.length - 1; i >= 0; i--) if (s.log[i].seat === seat) { s.log[i].ok = true; return; } };
  const river = s.rivers[from];
  let rons = pick('ron');
  if (rons.length) {
    if (!s.opts.multiRon) rons = rons.slice(0, 1);
    rons.forEach(mark);
    if (kong) {
      const m = s.melds[from].find(x => x.added === id);
      m.type = 'pong'; m.tiles = m.tiles.filter(i => i !== id); delete m.added;
      river.push({ id, tsumogiri: false, claimed: true, robbed: true });
    } else river[river.length - 1].claimed = true;
    const flags = { robKong: !!kong, lastTile: !kong && s.left === 0 };
    finish(s, rons.map(x => winner(s, x, id, false, flags)), from, !!kong, ev);
    return;
  }
  const seat = [...pick('pong', 'kong'), ...pick('chi')][0];
  const a = seat === undefined ? null : s.resp[seat];
  s.opt = s.resp = null;
  if (!a) {
    if (kong) { s.last = null; drawFor(s, from, true, ev); } else drawFor(s, (from + 1) % 4, false, ev);
    return;
  }
  mark(seat);
  river[river.length - 1].claimed = true;
  const ids = a.t === 'kong' ? byKind(s.hands[seat], kindOf(id)) : a.ids;
  for (const i of ids) drop(s.hands[seat], i);
  const meld = { type: a.t, tiles: sortIds([...ids, id]), from, claimed: id };
  s.melds[seat].push(meld);
  ev.push({ e: a.t, seat, id, ids: ids.slice(), from, meld: copyMeld(meld) });
  s.phase = 'turn'; s.turn = seat; s.drawn = null; s.bloom = false;
  if (a.t === 'kong') drawFor(s, seat, true, ev);
}

const CLAIMS = new Set(['ron', 'kong', 'pong', 'chi']);
export function view(s, seat) {
  return {
    seat, hand: s.hands[seat].slice(), drawn: s.turn === seat ? s.drawn : null,
    seatWind: windOf(s, seat), roundWind: s.round,
    phase: s.phase, turn: s.turn, dealer: s.dealer, round: s.round, streak: s.streak,
    handCounts: s.hands.map(h => h.length),
    melds: s.melds.map(a => a.map(copyMeld)), flowers: s.flowers.map(a => a.slice()),
    rivers: s.rivers.map(a => a.map(x => ({ ...x }))), left: s.left, last: s.last && { ...s.last },
    passed: s.passed[seat],
    log: s.log.filter(l => l.action.t !== 'pass' && (l.ok || !CLAIMS.has(l.action.t))).map(l => ({ seat: l.seat, action: copyAct(l.action) })),
    opts: { ...s.opts }, result: s.result && JSON.parse(JSON.stringify(s.result)),
  };
}

// 把事件遮成某座位看得到的樣子（別人的起手牌、摸的牌、補進的牌都變 null）
export function maskEvent(ev, seat) {
  if (ev.e === 'deal') return { ...ev, hands: ev.hands.map((h, i) => i === seat ? h.slice() : h.map(() => null)) };
  if (ev.seat === seat) return { ...ev };
  if (ev.e === 'draw') return { ...ev, id: null };
  if (ev.e === 'flower') return { ...ev, repl: null, masked: true };
  return { ...ev };
}

export function nextHand(s) {
  if (s.phase !== 'end') throw new Error('本局尚未結束');
  const { firstDealer } = s;
  if (s.result.type === 'exhaust' || s.result.winners.some(w => w.seat === s.dealer))
    return { dealer: s.dealer, round: s.round, streak: s.streak + 1, firstDealer };
  const dealer = (s.dealer + 1) % 4;
  return { dealer, round: (s.round + (dealer === firstDealer ? 1 : 0)) % 4, streak: 0, firstDealer };
}
