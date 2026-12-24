import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { advise, judge, tenpai, danger, weakness, handScore, matchScore } from '../js/coach.js';
import { decide } from '../js/bot.js';
import { rng, kindOf } from '../js/tiles.js';
import { waitsOf } from '../js/score.js';

const GR = { good: 100, ok: 85, minor: 45, bad: 0 }, STY = ['rush', 'caller', 'safe', 'balanced', 'big'];
function record(seed, level, each) {
  const s = E.newHand({ seed, dealer: seed % 4 }), r = rng(seed), judges = []; E.start(s);
  while (s.phase !== 'end') {
    const p = E.pending(s)[0], l = E.legal(s, p), v = E.view(s, p), frozen = JSON.stringify([v, l]);
    const a = !p && level === 'random' ? l[r() * l.length | 0] : decide(v, l, { level: p ? 'mid' : level, style: STY[(seed + p) % 5], random: r });
    if (p === 0 && l.length > 1) { const j = judge(v, l, a); each?.(v, l, a, j); judges.push({ type: a.t === 'discard' ? 'discard' : v.phase === 'claim' ? 'claim' : 'kong', ...j, act: a }); assert.equal(JSON.stringify([v, l]), frozen, '不可改動輸入'); }
    E.act(s, p, a);
  }
  return { t: seed, judges, result: s.result, seat: 0 };
}
test('judge／advise 格式正確、互相一致', () => {
  let ms = 0, n = 0, worst = 0;
  for (let i = 1; i <= 60; i++) record(i, 'easy', (v, l, a, j) => {
    assert.equal(j.score, GR[j.grade]); assert.ok(j.title && j.why && l.includes(j.best)); assert.ok(!/undefined|NaN|null/.test(j.title + j.why), j.why); assert.ok(j.why.length < 90, j.why);
    const d = advise(v, l); assert.ok(l.includes(d.best)); assert.ok(d.options.length && d.options.every(o => o.label && o.why && !/undefined|NaN/.test(o.why)));
    const t = performance.now(), g = judge(v, l, d.best); const x = performance.now() - t; ms += x; n++; worst = Math.max(worst, x); assert.equal(g.grade, 'good');
  });
  console.log('judge 平均', (ms / n).toFixed(2), 'ms 最慢', worst.toFixed(1), 'ms'); assert.ok(ms / n < 60);
});
test('有胡沒胡一定是 bad', () => {
  let hit = 0;
  for (let i = 1; i <= 120; i++) record(i, 'mid', (v, l, a) => { if (a.t !== 'ron' && a.t !== 'tsumo') return; const other = l.find(x => x.t === 'pass' || x.t === 'discard'); hit++; const j = judge(v, l, other); assert.equal(j.grade, 'bad'); assert.equal(j.best.t, a.t); });
  assert.ok(hit > 5);
});
test('整局決策分：亂打 < 45、easy 約 60、mid 約 80、hard 88 以上', () => {
  const avg = L => {
    const hs = []; let good = 0, n = 0;
    for (let i = 1; i <= 150; i++) { const js = record(i, L).judges; for (const j of js) { assert.ok(j.stake >= 0 && typeof j.trivial === 'boolean'); if (!j.trivial) { n++; if (j.grade === 'good') good++; } } hs.push(js); }
    const m = matchScore(hs); console.log(L, '整局分', m.toFixed(1), '有差別的決定', (n / 150).toFixed(1), '其中 good', (100 * good / n).toFixed(0) + '%'); return m;
  };
  const r = avg('random'), e = avg('easy'), m = avg('mid'), h = avg('hard');
  assert.ok(r < 45, 'random ' + r); assert.ok(e >= 58 && e <= 70, 'easy ' + e); assert.ok(m >= 74 && m <= 83, 'mid ' + m); assert.ok(h >= 88, 'hard ' + h);
});
test('handScore 邊界', () => {
  assert.equal(handScore([]), null); assert.equal(handScore([{ grade: 'good', score: 100, trivial: true, stake: 0, loss: 0 }]), null);
  assert.equal(handScore([{ score: 100, stake: 10, loss: 1, trivial: false }]), 100); assert.equal(handScore([{ score: 80 }, { score: 100 }]), 90);
  assert.equal(handScore([{ score: 0, stake: 5, loss: 90, trivial: false }]), 24);
});
test('tenpai 與規則一致；danger 在 0..1', () => {
  let n = 0;
  for (let i = 1; i <= 60; i++) record(i, 'hard', v => {
    for (const t of tenpai(v)) { const h = v.hand.slice(); if (t.discard != null) h.splice(h.findIndex(x => kindOf(x) === t.discard), 1); assert.deepEqual(t.waits.map(w => w.k), waitsOf(h, v.melds[0])); assert.ok(t.waits.every(w => w.left >= 0 && w.left <= 4 && w.tai >= 0)); n++; }
    const d = danger(v); assert.ok(Object.values(d).every(p => p >= 0 && p <= 1));
  });
  assert.ok(n > 30);
});
test('weakness 報告', () => {
  const recs = []; for (let i = 1; i <= 25; i++) recs.push(record(i, 'easy')); const w = weakness(JSON.parse(JSON.stringify(recs)));
  assert.equal(w.n, 25); assert.ok(w.leaks.length); assert.ok(w.leaks.every(l => l.id && l.title && l.detail && l.count && ['discard', 'wait', 'tai', 'defense'].includes(l.drill)));
  assert.ok(w.byType.every(t => t.err <= t.n)); assert.ok(w.style.title); assert.deepEqual(weakness([]).leaks, []);
  console.log(JSON.stringify({ ...w, trend: w.trend.dir }).slice(0, 900));
});
