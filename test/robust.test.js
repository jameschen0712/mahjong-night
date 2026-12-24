// 存檔損毀、舊版缺欄位、牌局狀態壞掉：都要能接著玩。
import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, DEFAULTS } from '../js/store.js';
import { createMatch, createGame, sane, repair, safeAction } from '../js/game.js';
import { act, start, pending, legal } from '../js/engine.js';

const mk = (seed, n = 1) => createMatch({ mode: 'free', seats: ['ming', 'meiling', 'hao'], players: [null, {}, {}, {}], hands: { type: 'hands', n }, seed });
const step = s => { const p = pending(s)[0], l = legal(s, p); act(s, p, l[(s.log.length * 7 + p) % l.length]); };

test('任何型別錯誤的存檔都能整理成可用資料', () => {
  for (const bad of [null, 1, 'x', [], { settings: null, career: 5, stats: { hands: 'a' }, seen: { chars: 3 }, match: 'x', xp: 'NaN' }, { career: { yard: null }, free: null, rules: [], match: { s: {} }, retry: {} }]) {
    const d = clean(bad);
    assert.deepEqual(Object.keys(d.settings).sort(), Object.keys(DEFAULTS.settings).sort());
    assert.equal(typeof d.xp, 'number'); assert.ok(Array.isArray(d.seen.chars)); assert.equal(d.match, null); assert.ok(!d.retry);
    for (const c of Object.values(d.career)) assert.equal(typeof c, 'object');
  }
});
test('舊版缺欄位的存檔：保留舊進度、補上新欄位，進行中的牌局不丟', () => {
  const m = mk(3), d = clean({ v: 1, xp: 500, career: { yard: { stars: 2 } }, settings: { music: 0 }, storyPrologue: true, match: m });
  assert.equal(d.xp, 500); assert.equal(d.career.yard.stars, 2); assert.equal(d.settings.music, 0); assert.equal(d.settings.tap, 'double'); assert.equal(d.storyPrologue, true); assert.equal(d.match, m);
  assert.equal(clean({ match: { ...m, status: 'handEnd', last: null } }).match, null);
});
test('sane：正常牌局每一步都算完好', () => {
  for (let seed = 1; seed <= 60; seed++) { const s = mk(seed).s; assert.ok(sane(s)); start(s); for (let i = 0; s.phase !== 'end' && i < 900; i++) { assert.ok(sane(s), `seed ${seed} step ${i}`); step(s); } assert.ok(sane(s)); }
});
test('repair：狀態壞了用紀錄救回；紀錄也壞了就重發這局並保留點數', () => {
  const m = mk(9); start(m.s); for (let i = 0; i < 20; i++) step(m.s);
  const good = JSON.stringify(m.s); m.points = [100, -50, -50, 0];
  m.s.hands[2] = []; repair(m); assert.equal(JSON.stringify(m.s), good);
  m.s.phase = 'claim'; m.s.resp = null; m.s.log[3] = { seat: 9 }; repair(m);
  assert.equal(m.s.phase, 'deal'); assert.equal(m.handNo, 1); assert.deepEqual(m.points, [100, -50, -50, 0]);
});
test('流程中途丟錯不會停住：重發這局後仍能打完', async () => {
  const m = mk(5); let broke = false, ended = false;
  const g = createGame(m, { ask: ({ id, s }) => { if (!broke) { broke = true; s.hands = null; } setTimeout(() => g.submit(id, safeAction(m.s, 0)), 0); }, handEnd: () => { ended = true; }, error() {} }, {});
  await Promise.race([g.run(), new Promise((_, no) => setTimeout(() => no(new Error('卡住')), 20000).unref())]);
  assert.ok(broke && ended); assert.equal(m.status, 'handEnd');
});
