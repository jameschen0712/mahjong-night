import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { decide } from '../js/bot.js';
import { duel, botOf, playHand } from '../tools/arena.mjs';
import { run } from '../tools/blunder.mjs';

const STYLES = ['rush', 'caller', 'safe', 'balanced', 'big'], LEVELS = ['easy', 'mid', 'hard'];
test('每種風格×難度都打得完，且不改動輸入', () => {
  for (const L of LEVELS) for (const S of STYLES) for (let i = 0; i < 12; i++) {
    const bot = (v, l, r) => { const f = JSON.stringify([v, l]), a = decide(v, l, { level: L, style: S, random: r }); assert.ok(l.includes(a)); assert.equal(JSON.stringify([v, l]), f); return a; };
    assert.equal(playHand([bot, bot, bot, bot], i * 13 + 5, { dealer: i % 4 }).phase, 'end');
  }
});
test('不偷看：別家手牌與牌牆換掉，決定不變', () => {
  const s = E.newHand({ seed: 42 }); E.start(s);
  for (let n = 0; n < 60 && s.phase !== 'end'; n++) {
    const p = E.pending(s)[0], l = E.legal(s, p), t = structuredClone(s); t.wall.reverse(); for (let j = 0; j < 4; j++) if (j !== p) t.hands[j] = t.hands[j].map(() => 0); t.seed = 0;
    for (const level of LEVELS) assert.deepEqual(decide(E.view(s, p), l, { level, random: () => .5 }), decide(E.view(t, p), l, { level, random: () => .5 }));
    E.act(s, p, decide(E.view(s, p), l, { level: 'mid', random: () => .5 }));
  }
});
test('hard 決策 < 25ms、能胡就胡', () => {
  let ms = 0, n = 0;
  for (let i = 0; i < 25; i++) playHand([0, 1, 2, 3].map(() => (v, l, r) => { const t = performance.now(), a = decide(v, l, { level: 'hard', random: r }); ms += performance.now() - t; n++; if (l.some(x => x.t === 'ron' || x.t === 'tsumo')) assert.ok(a.t === 'ron' || a.t === 'tsumo'); return a; }), i + 900);
  assert.ok(ms / n < 25, String(ms / n));
});
test('強度：hard > mid > easy（完整數據見 tools/arena.mjs）', () => {
  for (const [a, b] of [['hard', 'mid'], ['mid', 'easy']]) { const r = duel(botOf(a, 'balanced'), botOf(b, 'balanced'), 700, 3, 60000); console.log(a, b, r.m.toFixed(1), '±', r.se.toFixed(1)); assert.ok(r.m > 0); }
});
test('不走蠢棋：沒道理的倒退（含拆聽牌）幾乎為零、能胡必胡（tools/blunder.mjs）', () => {
  for (const level of ['hard', 'mid']) {
    const { R, hands } = run(level, 80, 11, { budgetMs: 40000 }), sum = k => Object.values(R).reduce((a, q) => a + q[k], 0);
    assert.ok(sum('無') <= hands / 40, `${level} 沒道理的倒退 ${sum('無')}`); assert.equal(sum('拆聽無'), 0); assert.equal(sum('不胡'), 0);
  }
});
