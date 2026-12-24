import test from 'node:test';
import assert from 'node:assert/strict';
import { next } from '../js/drills.js';
import { rng, kindOf, counts } from '../js/tiles.js';
import { score, waitsOf } from '../js/score.js';
import { waits } from '../js/hand.js';

const EMOJI = /\p{Extended_Pictographic}/u;
function common(q) {
  assert.ok(q.title && q.prompt && q.explain && q.seconds > 0); assert.ok(!EMOJI.test(q.explain + q.prompt));
  assert.ok(q.explain.length < 130, q.explain); assert.ok(!/undefined|NaN/.test(JSON.stringify(q)), JSON.stringify(q));
  const ids = q.options.map(o => o.id); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.length >= 4);
  assert.ok(q.answer.length && q.answer.every(a => ids.includes(a)) && q.answer.includes(q.best)); assert.ok(q.answer.length < ids.length);
  const melds = Array.isArray(q.melds?.[0]) ? q.melds.flat() : q.melds || [];
  const vis = [...q.hand, ...melds.flatMap(m => m.tiles), ...(q.rivers || []).flat().filter(d => !d.claimed).map(d => d.id)];
  assert.equal(new Set(vis).size, vis.length, '實體牌重複'); assert.ok(counts(vis).every(n => n <= 4));
  const mine = Array.isArray(q.melds?.[0]) ? q.melds[0] : q.melds || [];
  assert.equal(q.hand.length + 3 * mine.length, q.kind === 'wait' ? 16 : 17);
  return mine;
}
const N = 2000;
for (const kind of ['discard', 'wait', 'tai', 'defense']) test(`${kind} ${N} 題`, () => {
  const r = rng(kind.length * 97), t = performance.now(); let worst = 0;
  for (let i = 0; i < N; i++) {
    const level = i % 5 + 1, t1 = performance.now(), q = next(kind, { level, random: r, leaks: i % 3 ? [] : [{ id: pickLeak(i) }] }); worst = Math.max(worst, performance.now() - t1);
    const mine = common(q);
    if (kind === 'wait') { assert.deepEqual(q.answer.map(Number), waitsOf(q.hand, mine)); const w = waits(counts(q.hand), mine.length); for (const a of q.answer) assert.ok(w.includes(+a)); }
    if (kind === 'tai') { const I = q.info, s = score({ hand: q.hand, melds: mine, flowers: q.flowers, ...I }); assert.equal(String(s.tai + s.dealerTai), q.answer[0]); assert.ok(q.hand.includes(I.winId)); }
    if (kind === 'discard' || kind === 'defense') for (const o of q.options) { assert.ok(q.hand.includes(o.tile)); assert.equal(kindOf(o.tile), +o.id); }
    if (kind === 'defense') for (const a of q.answer.map(Number)) {
      const last = q.rivers.slice(1).some(x => x.length && !x.at(-1).claimed && kindOf(x.at(-1).id) === a);
      const all = [...q.hand, ...q.melds.flat().flatMap(m => m.tiles), ...q.rivers.flat().filter(d => !d.claimed).map(d => d.id)].filter(x => kindOf(x) === a).length;
      assert.ok(last || (a >= 27 && all === 4));
    }
  }
  console.log(kind, '平均', ((performance.now() - t) / N).toFixed(1), 'ms 最慢', worst.toFixed(0), 'ms');
});
const pickLeak = i => ['narrow', 'backward', 'wait', 'tenpai', 'danger', 'value'][i % 6];
