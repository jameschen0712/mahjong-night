import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, createGame, createRetry, isLast, ranks } from '../js/game.js';
import { newHand, start, act, legal, view } from '../js/engine.js';
import { decide } from '../js/bot.js';
import { rng, kindOf } from '../js/tiles.js';
import { model, apply, snapshot } from '../js/ui/table-model.js';

const RUNS = +(process.env.RUNS || 1000);
const players = ['easy', 'easy', 'mid'].map((level, i) => ({ id: 'b' + i, style: ['rush', 'caller', 'balanced'][i], level }));
const cfg = (seed, hands) => ({ mode: 'free', venue: 'yard', seats: ['ming', 'meiling', 'hao'], players: [null, ...players], hands, seed });
// 便宜的隨機電腦：速度快、會走到各種奇怪分支
const wild = (v, l, { random }) => {
  const w = l.find(a => a.t === 'tsumo' || a.t === 'ron'); if (w && random() < .8) return w;
  const c = l.filter(a => a.t !== 'discard' && a.t !== 'pass'); if (c.length && random() < .6) return c[Math.floor(random() * c.length)];
  return l[Math.floor(random() * l.length)];
};
const human = (s, l) => wild(null, l, { random: rng(s.seed + s.log.length * 7919) });

// 跑完整場；cutAt：每隔幾個玩家決定就存檔→丟掉→從 JSON 重建
async function playMatch(m, { brain = { decide: wild }, cut = 0, check = false } = {}) {
  let n = 0, md = null; const errs = [];
  for (;;) {
    let g, cutNow = false;
    const ui = {
      error: e => errs.push(e),
      ask: ({ id, legal: l, s }) => {
        n++;
        if (cut && n % cut === 0) { cutNow = true; queueMicrotask(() => g.stop()); return; }
        const a = human(s, l);
        queueMicrotask(() => {
          assert.equal(g.submit(id, { t: 'discard', id: 999 }), false, '不合法動作要被拒絕');
          assert.equal(g.submit(id - 1, a), false, '過期的點擊要被拒絕');
          assert.equal(g.submit(id, a), true); assert.equal(g.submit(id, a), false, '重複點擊要被拒絕');
        });
      },
      events: check ? (evs, s) => {
        if (evs[0].e === 'deal') md = model(s, true);
        for (const e of evs) apply(md, e);
        assert.deepEqual(md, snapshot(s));
      } : undefined,
    };
    g = createGame(m, ui, brain); await g.run();
    if (cutNow) { m = JSON.parse(JSON.stringify(m)); continue; }
    assert.equal(errs.length, 0, String(errs[0]?.stack));
    assert.equal(m.status, 'handEnd');
    if (isLast(m)) { assert.equal(g.next(), false); assert.equal(m.status, 'over'); return m; }
    g.stop(); const h = m.handNo; const g2 = createGame(m, { ...ui, ask() {} }, brain); m.status = 'handEnd'; g2.next(); g2.stop(); assert.equal(m.handNo, h + 1);
  }
}
const strip = m => JSON.stringify({ p: m.points, h: m.history, s: m.s });

test(`隨機對局 ${RUNS} 局都能打完，畫面模型與引擎一致`, async () => {
  let hands = 0, seed = 1; const types = {};
  while (hands < RUNS) {
    const m = await playMatch(createMatch(cfg(seed++, seed % 5 ? { type: 'hands', n: 4 } : { type: 'round', n: 1 })), { check: true });
    hands += m.handNo; assert.equal(m.points.reduce((a, b) => a + b, 0), 0);
    for (const h of m.history) types[h.type] = (types[h.type] || 0) + 1;
    if (m.hands.type === 'round') assert.ok(m.handNo >= 4);
  }
  assert.ok(types.ron && types.tsumo && types.exhaust, JSON.stringify(types));
});
test('真正的電腦對局', { timeout: 170000 }, async () => {
  let hands = 0; const n = Math.max(8, RUNS / 25);
  for (let seed = 1; hands < n; seed++) hands += (await playMatch(createMatch(cfg(seed, { type: 'hands', n: 4 })), { brain: { decide }, check: true })).handNo;
});
test('任意步驟存檔恢復，結果完全一致', async () => {
  for (let seed = 1; seed <= 40; seed++) {
    const a = await playMatch(createMatch(cfg(seed, { type: 'hands', n: 2 }))), b = await playMatch(createMatch(cfg(seed, { type: 'hands', n: 2 })), { cut: 2 + seed % 5 });
    assert.equal(strip(a), strip(b));
  }
});
test('介面丟錯或永遠不回應、電腦丟錯，牌局照樣走完', async () => {
  const m = createMatch(cfg(5, { type: 'hands', n: 1 })); let g, errs = 0;
  g = createGame(m, { events: () => { throw new Error('x'); }, think: () => Promise.reject(new Error('y')), error: () => errs++, ask: ({ id, legal: l, s }) => setTimeout(() => g.submit(id, human(s, l))) },
    { decide: () => { throw new Error('bot'); }, judge: () => { throw new Error('judge'); } });
  await g.run(); assert.equal(m.status, 'handEnd'); assert.ok(errs > 5);
});
test('牌譜可重播、可從任一步重打', async () => {
  const m = await playMatch(createMatch(cfg(9, { type: 'hands', n: 1 }))), r = JSON.parse(JSON.stringify(m.last));
  const s = newHand(r.params); start(s); for (const a of r.actions) act(s, a.seat, a.action);
  assert.deepEqual(JSON.parse(JSON.stringify(s.result)), r.result);
  for (let step = 0; step < r.actions.length; step += 7) { const q = createRetry(r, step, m.players); assert.equal(q.s.log.length, step); const e = await playMatch(q); assert.equal(e.status, 'over'); }
});
test('評分會寫進牌譜；名次同分玩家優先', async () => {
  const m = createMatch(cfg(3, { type: 'hands', n: 1 })); let g, seen = 0;
  g = createGame(m, { ask: ({ id, legal: l, s }) => g.submit(id, human(s, l)), judged: () => seen++ }, { decide: wild, judge: (v, l, a) => ({ grade: 'good', score: 100 }) });
  await g.run(); assert.ok(seen > 3); assert.equal(m.last.judges.length, seen);
  assert.deepEqual(ranks([0, 0, 5, -5]), [2, 3, 1, 4]);
});
