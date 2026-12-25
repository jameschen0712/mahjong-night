// 同一個決定，評分每次都要一樣：重算、打亂順序、快取冷熱、存檔再讀、背景執行緒、從牌譜重播。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import * as E from '../js/engine.js';
import { advise, judge, weakness } from '../js/coach.js';
import { decide } from '../js/bot.js';
import { next } from '../js/drills.js';
import { rng } from '../js/tiles.js';
import { createMatch, createGame, createRetry } from '../js/game.js';

const J = x => JSON.stringify(x), copy = x => JSON.parse(J(x));
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** 收集一批玩家要做決定的局面，動作故意隨機挑，才會有好有壞 */
function spots(hands) {
  const out = [];
  for (let seed = 1; seed <= hands; seed++) {
    const s = E.newHand({ seed, dealer: seed % 4 }), r = rng(seed); E.start(s);
    while (s.phase !== 'end') {
      const p = E.pending(s)[0], l = E.legal(s, p), v = E.view(s, p), a = !p && r() < .5 ? l[r() * l.length | 0] : decide(v, l, { level: 'mid', random: r });
      if (!p && l.length > 1) out.push({ v: copy(v), l: copy(l), a: copy(a) });
      E.act(s, p, a);
    }
  }
  return out;
}
const S = spots(24), first = S.map(x => J(judge(x.v, x.l, x.a)));
test('重算三輪、每輪打亂順序，結果一字不差', () => {
  assert.ok(S.length > 250, String(S.length)); assert.ok(new Set(first.map(x => JSON.parse(x).grade)).size === 4, '四種等第都要有');
  for (let k = 0; k < 3; k++) for (const i of shuffle(S.keys(), rng(k + 9))) assert.equal(J(judge(S[i].v, S[i].l, S[i].a)), first[i]);
});
test('先問教練、先算別的局面，都不影響評分；教練推薦的那手一定是好棋', () => {
  for (const [i, x] of S.entries()) if (i % 3 === 0) { const d = advise(x.v, x.l); assert.equal(J(judge(x.v, x.l, x.a)), first[i]); const g = judge(x.v, x.l, d.best); assert.equal(g.grade, 'good'); assert.equal(J(g.best), J(d.best)); }
});
test('存檔再讀回來、選項順序打亂：等第與分數不變', () => {
  const r = rng(5);
  for (const [i, x] of S.entries()) { const a = JSON.parse(first[i]), b = judge(copy(x.v), shuffle(x.l, r), copy(x.a)); for (const k of ['grade', 'score', 'loss', 'stake', 'trivial', 'tag', 'title']) assert.equal(b[k], a[k], `${i} ${k}`); }
});
test('全新的執行緒（快取全空、順序相反）算出來一樣', async () => {
  const url = new URL('../js/coach.js', import.meta.url).href;
  const w = new Worker(`import('${url}').then(({judge})=>{const {parentPort,workerData:S}=require('node:worker_threads');parentPort.postMessage(S.map((_,i)=>S.length-1-i).map(i=>[i,JSON.stringify(judge(S[i].v,S[i].l,S[i].a))]))})`, { eval: true, workerData: S });
  const r = await new Promise((ok, no) => { w.on('message', ok); w.on('error', no); }); await w.terminate();
  for (const [i, x] of r) assert.equal(x, first[i]);
});
const play = async (m, pick) => { let g; const done = new Promise(ok => { g = createGame(m, { ask: ({ id, legal, s }) => queueMicrotask(() => g.submit(id, pick(legal, s))), handEnd: ok }, { decide: (v, l, o) => decide(v, l, o), judge }); }); g.run(); await done; g.stop(); return m; };
test('牌桌上的評分＝從牌譜重播再算；中途重新整理漏掉的也補得一樣', async () => {
  for (let seed = 1; seed <= 6; seed++) {
    const r = rng(seed), P = [null, ...[1, 2, 3].map(i => ({ id: 'ming', style: 'balanced', level: 'mid' }))], mk = () => createMatch({ seats: ['ming', 'grandma', 'meiling'], players: P, hands: { type: 'hands', n: 1 }, seed });
    const m = await play(mk(), l => l[r() * l.length | 0]), rec = copy(m.last); assert.ok(rec.judges.length > 3);
    for (const j of rec.judges) {   // 用重打的入口回到那一步
      const s = createRetry(rec, j.step, P).s, again = judge(E.view(s, 0), E.legal(s, 0), j.act); for (const k of ['grade', 'score', 'loss', 'stake', 'title', 'why']) assert.equal(again[k], j[k], `第 ${j.step} 步 ${k}`);
    }
    const n = rec.judges.length >> 1, cut = rec.judges[n].step, half = mk(); half.s = createRetry(rec, cut, P).s; half.hands0 = rec.hands0;   // 前半段的評分全部弄丟
    const acts = rec.actions;
    const h2 = copy(half); await play(h2, (l, s) => acts.slice(s.log.length).find(x => x.seat === 0).action); assert.deepEqual(copy(h2.last.judges), rec.judges);
  }
});
test('弱點報告：同一批牌譜結果固定', () => {
  const recs = [1, 2, 3, 4].map(k => ({ judges: S.map((x, i) => ({ ...JSON.parse(first[i]), type: 'discard', step: i, act: x.a })).filter((_, i) => i % 4 === k - 1) })), a = J(weakness(recs));
  for (let i = 0; i < 5; i++) assert.equal(J(weakness(copy(recs))), a);
});
test('特訓題：同一組亂數出同一題，正解與說明固定', () => {
  const strip = q => J({ ...q, id: 0 });
  for (const k of ['discard', 'wait', 'tai', 'defense']) for (let i = 1; i <= 5; i++) { const a = strip(next(k, { level: i, random: rng(i) })); next('discard', { random: rng(i + 50) }); assert.equal(strip(next(k, { level: i, random: rng(i) })), a); }
});
