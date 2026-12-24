// 引擎隨機測試：node tools/fuzz.mjs [局數=50000] [起始 seed=1]
// 每一步檢查：144 張守恆、張數、左右餘張、付款總和 0、不卡住、不合法動作不改狀態；抽樣檢查重播與 JSON 序列化後續打一致
import { newHand, start, legal, act, pending, view, nextHand } from '../js/engine.js';
import { score, isWin, waitsOf } from '../js/score.js';
import { rng, kindOf, isFlower } from '../js/tiles.js';

const N = +process.argv[2] || 50000, S0 = +process.argv[3] || 1;
const must = (c, m) => { if (!c) throw new Error(m); };
const seen = new Uint32Array(144); let stamp = 0;

function check(s) {
  stamp++; let n = 0;
  const put = id => { must(seen[id] !== stamp, '牌重複 ' + id); seen[id] = stamp; n++; };
  for (let p = 0; p < 4; p++) {
    s.hands[p].forEach((i, x, h) => { must(!isFlower(i), '手上有花'); must(!x || h[x - 1] < i || s.phase === 'end', '手牌未排序'); put(i); });
    s.flowers[p].forEach(put);
    for (const m of s.melds[p]) { must(m.tiles.length === (m.type === 'chi' || m.type === 'pong' ? 3 : 4), '副露張數'); m.tiles.forEach(put); }
  }
  const claimed = new Set(s.melds.flat().map(m => m.claimed));
  for (const r of s.rivers) for (const x of r) if (claimed.has(x.id)) must(x.claimed, 'claimed 未標'); else put(x.id);
  for (let i = s.head; i < s.tail; i++) put(s.wall[i]);
  must(n === 144, '總張數 ' + n);
  must(s.left === s.tail - s.head - 16 && s.left >= 0, 'left');
  for (let p = 0; p < 4; p++) {
    const size = s.hands[p].length + 3 * s.melds[p].length;
    if (s.phase === 'turn') must(size === (p === s.turn ? 17 : 16), `張數 座位${p}=${size}`);
    else if (s.phase === 'claim') must(size === 16, `claim 張數 座位${p}=${size}`);
  }
}
function choose(l, r, s, p) {
  const w = l.find(a => a.t === 'ron' || a.t === 'tsumo');
  if (w && r() < 0.85) return w;
  const c = l.filter(a => a.t !== 'discard');
  if (c.length && (s.phase === 'claim' ? r() < 0.9 : r() < 0.7)) return c[Math.floor(r() * c.length)];
  if (s.phase === 'claim') return c[Math.floor(r() * c.length)];
  // 半數時間打孤張，讓牌局有機會成胡
  const d = l.filter(a => a.t === 'discard');
  if (r() < 0.05) return d[Math.floor(r() * d.length)];
  const ks = d.map(a => kindOf(a.id));
  const val = k => ks.reduce((t, x) => t + (x === k ? 3 : k < 27 && x < 27 && (k / 9 | 0) === (x / 9 | 0) ? (Math.abs(x - k) === 1 ? 2 : Math.abs(x - k) === 2 ? 1 : 0) : 0), 0);
  let b = d[0], bv = 99; for (const a of d) { const v = val(kindOf(a.id)) + r() * 0.5; if (v < bv) { bv = v; b = a; } }
  return b;
}
const stat = { ron: 0, tsumo: 0, exhaust: 0, multi: 0, rob: 0, flowerWin: 0, steps: 0 }, ids = {};
const t0 = performance.now(); let maxTai = 0, meta = { dealer: 0, round: 0, streak: 0 };
for (let g = 0; g < N; g++) {
  const seed = S0 + g, r = rng(seed * 7919), opts = { multiRon: seed % 3 !== 0, base: 100, unit: 20 };
  const p0 = { ...meta, seed, opts }; let s = newHand(p0), swap = seed % 10 === 0 ? 5 + Math.floor(r() * 40) : -1, twin = null;
  try {
    let ev = start(s); check(s); let steps = 0;
    while (s.phase !== 'end') {
      const pd = pending(s); must(pd.length, '卡住：無人可動作'); must(++steps < 700, '太多步');
      for (let p = 0; p < 4; p++) must((legal(s, p).length > 0) === pd.includes(p), 'pending 與 legal 不符');
      const p = pd[Math.floor(r() * pd.length)], l = legal(s, p), a = choose(l, r, s, p);
      if (steps === swap) twin = JSON.parse(JSON.stringify(s));
      if (steps % 16 === 0) { const b = JSON.stringify(s); let bad = 0; try { act(s, p, { t: 'discard', id: -1 }); } catch { bad = 1; } must(bad && JSON.stringify(s) === b, '不合法動作改了狀態'); view(s, p); }
      ev = act(s, p, a); check(s);
      if (twin) { must(JSON.stringify(act(twin, p, JSON.parse(JSON.stringify(a)))) === JSON.stringify(ev), '序列化後事件不同'); must(JSON.stringify(twin) === JSON.stringify(s), '序列化後狀態不同'); }
    }
    stat.steps += steps;
    const R = s.result; stat[R.type]++;
    must(R.delta.reduce((x, y) => x + y, 0) === 0, 'delta 不為 0'); must(ev.at(-1).e === R.type, '結尾事件');
    if (R.type === 'exhaust') must(s.left === 0 && !R.winners.length, '流局'); else must(R.winners.length > 0, '沒有胡家');
    if (R.winners.length > 1) { stat.multi++; must(opts.multiRon, '截胡卻多響'); }
    if (R.robKong) stat.rob++;
    let gain = 0;
    for (const w of R.winners) {
      gain += w.pays.reduce((x, y) => x + y.amount, 0); maxTai = Math.max(maxTai, w.tai);
      must(w.tai === w.items.reduce((x, y) => x + y.tai, 0), 'tai 加總');
      for (const i of w.items) ids[i.name.split(' ')[0]] = (ids[i.name.split(' ')[0]] || 0) + 1;
      if (w.flowerWin) { stat.flowerWin++; continue; }
      must(isWin(w.hand, s.melds[w.seat].length) && w.hand.includes(w.winId) && w.waits.includes(kindOf(w.winId)), '胡牌與聽牌');
    }
    must(gain === R.delta.filter(x => x > 0).reduce((x, y) => x + y, 0) || R.winners.some(w => R.delta[w.seat] <= 0), '收支');
    if (seed % 10 === 1) {   // 同參數＋同 log 重播
      const q = newHand(p0); start(q); for (const e of s.log) act(q, e.seat, e.action);
      must(JSON.stringify(q) === JSON.stringify(s), '重播不同');
    }
    meta = nextHand(s);
  } catch (e) { console.error(`seed=${seed} meta=${JSON.stringify(p0)}\n`, e); process.exit(1); }
}
const sec = (performance.now() - t0) / 1000;
console.log(`通過 ${N} 局，${sec.toFixed(1)}s，平均 ${(stat.steps / N).toFixed(1)} 步，最高 ${maxTai} 台`); console.log(stat); console.log(ids);
// 純引擎效能（不含檢查）
{
  const M = 2000, games = []; for (let g = 0; g < M; g++) { const r = rng(g), s = newHand({ seed: g }); start(s); while (s.phase !== 'end') { const p = pending(s)[0]; act(s, p, choose(legal(s, p), r, s, p)); } games.push(s); }
  const t = performance.now(); let worst = 0;
  for (const s of games) { const a = performance.now(), q = newHand({ seed: s.seed }); start(q); for (const e of s.log) act(q, e.seat, e.action); worst = Math.max(worst, performance.now() - a); }
  console.log(`一局平均 ${((performance.now() - t) / M).toFixed(3)}ms，最慢 ${worst.toFixed(2)}ms`);
  const wins = games.flatMap(s => s.result.winners.filter(w => !w.flowerWin).map(w => ({ hand: w.hand, melds: s.melds[w.seat], winId: w.winId, tsumo: s.result.type === 'tsumo' })));
  const t2 = performance.now(); for (const w of wins) score(w); console.log(`score 平均 ${((performance.now() - t2) / wins.length).toFixed(4)}ms（${wins.length} 手，含重算聽牌）`);
}
