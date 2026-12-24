import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/progress.js';
import { data, DEFAULTS, levelOf } from '../js/store.js';
import { newHand, start, act, legal, pending } from '../js/engine.js';
import { rng } from '../js/tiles.js';
import { VENUES } from '../js/content.js';

beforeEach(() => { const d = data(); for (const k in d) delete d[k]; Object.assign(d, structuredClone(DEFAULTS)); });

export function playHand(seed, mode = 'free') {
  const r = rng(seed), params = { dealer: seed % 4, round: 0, streak: 0, seed, opts: {} }, s = newHand(params), judges = [];
  start(s);
  while (s.phase !== 'end') {
    const p = pending(s)[0], l = legal(s, p), a = l.find(x => x.t === 'ron' || x.t === 'tsumo') || l[Math.floor(r() * l.length)];
    if (p === 0) judges.push({ step: s.log.length, type: s.phase === 'claim' ? 'claim' : 'discard', grade: 'good', score: 100 });
    act(s, p, a);
  }
  return { rec: { id: 'h' + seed, t: seed, mode, venue: 'yard', seats: ['ming', 'meiling', 'hao'], params, actions: s.log, judges, result: s.result }, s };
}

test('連擊與經驗值', () => {
  for (let i = 1; i <= 9; i++) assert.equal(P.onDecision({ grade: 'good' }).combo, i);
  assert.equal(P.onDecision({ grade: 'ok' }).xp, P.XP.ok + 5);
  assert.equal(P.onDecision({ grade: 'minor' }).combo, 0);
  assert.equal(P.onDecision({ grade: 'bad' }).xp, 0);
  assert.equal(data().stats.bestCombo, 10); assert.equal(data().stats.goodDecisions, 9);
  P.onDecision({ grade: 'good' }, 61000); assert.equal(data().stats.slowThink, 1);
  assert.doesNotThrow(() => P.onDecision(null));
});

test('一局結束：統計、重播與成就', () => {
  let wins = 0, ex = 0;
  for (let seed = 1; seed <= 12; seed++) { const { rec, s } = playHand(seed); P.onHand(rec, s); if (s.result.winners.some(w => w.seat === 0)) wins++; if (s.result.type === 'exhaust') ex++; }
  const st = data().stats;
  assert.equal(st.hands, 12); assert.equal(st.wins || 0, wins); assert.equal(st.exhausts || 0, ex);
  assert.equal(st.opponentsMet, 3); assert.ok(st.skipClaim > 0);
  assert.ok(data().achievements.clean1); assert.ok(data().xp >= 12 * P.XP.hand);
});

test('重播結果與原局相同；壞掉的牌譜不丟錯', () => {
  const { rec, s } = playHand(33);
  assert.deepEqual(P.replayHand(rec).result, s.result);
  assert.doesNotThrow(() => P.onHand({ ...rec, actions: [{ seat: 2, action: { t: 'tsumo' } }] }));
  assert.doesNotThrow(() => P.onHand({ ...rec, params: undefined, actions: null, judges: undefined }));
});

test('重打不計戰績', () => {
  const { rec, s } = playHand(5, 'retry'), before = JSON.stringify(data());
  assert.deepEqual(P.onHand(rec, s), { xp: 0, unlocked: [], levelUp: null });
  assert.equal(JSON.stringify(data()), before);
  assert.equal(P.onRetry({ before: 60, after: 80 }).better, true); assert.equal(P.onRetry({ before: 80, after: 80 }).better, false); P.onRetry();
  assert.equal(data().stats.retries, 3); assert.equal(data().stats.retryBetter, 1);
});

test('放槍讓連續安全局歸零，最長紀錄保留', () => {
  const r = x => ({ seats: [], judges: [], params: { seed: 1 }, actions: [], result: x });
  for (let i = 0; i < 3; i++) P.onHand(r({ type: 'exhaust', winners: [], loser: null }));
  P.onHand(r({ type: 'ron', winners: [{ seat: 1, tai: 1, items: [] }], loser: 0 }));
  assert.equal(data().stats.safeStreak, 3); assert.equal(data().stats.safeNow, 0);
});

test('胡牌統計', () => {
  P.onHand({ seats: ['ming'], judges: [], params: { seed: 1 }, actions: [], result: { type: 'tsumo', loser: null, winners: [{ seat: 0, tai: 12, items: ['menqingTsumo', 'qingyise', 'haidi', 'afterKong', 'pengpeng'].map(id => ({ id })) }] } });
  const st = data().stats;
  for (const k of ['wins', 'tsumoWins', 'menqingWins', 'flushWins', 'lastTileWins', 'kongDrawWins', 'pongpongWins']) assert.equal(st[k], 1, k);
  assert.equal(st.maxTai, 12); assert.ok(data().achievements.lastTile);
});

test('星星各自保留、二星開魔王、贏了開下一站', () => {
  assert.equal(P.venueInfo('market').locked, true); assert.deepEqual(P.nextStep(), { type: 'play', venue: 'yard' });
  let r = P.onMatch({ mode: 'career', venue: 'yard', points: -300, rank: 4, avgScore: 90 });
  assert.equal(r.stars, 2); assert.equal(r.newStars, 2); assert.equal(r.unlockedVenue, null);
  assert.equal(P.nextStep().type, 'boss');
  r = P.onMatch({ mode: 'career', venue: 'yard', points: 500, rank: 1, avgScore: 10 });
  assert.equal(r.stars, 2); assert.equal(r.total, 3); assert.equal(r.newStars, 1);
  r = P.onMatch({ mode: 'career', venue: 'yard', points: 0, rank: 4, avgScore: 0 });
  assert.equal(r.stars, 1); assert.equal(r.total, 3); assert.equal(data().career.yard.best, 500);
  r = P.onMatch({ mode: 'boss', venue: 'yard', bossBeaten: false });
  assert.equal(r.story, null); assert.equal(data().stats.grandmaDishes, 1);
  r = P.onMatch({ mode: 'boss', venue: 'yard', bossBeaten: true });
  assert.equal(r.unlockedVenue, 'market'); assert.equal(r.story, 'after'); assert.equal(data().stats.rematchWins, 1);
  assert.equal(P.venueInfo('market').locked, false);
  assert.deepEqual(P.nextStep(), { type: 'story', part: 'after', venue: 'yard' });
  P.onStory('after', 'yard'); assert.deepEqual(P.nextStep(), { type: 'play', venue: 'market' });
  r = P.onMatch({ mode: 'boss', venue: 'yard', bossBeaten: true });
  assert.equal(r.unlockedVenue, null); assert.equal(r.story, null); assert.equal(data().stats.rematchWins, 1); assert.equal(data().stats.bossesBeaten, 1);
});

test('整條生涯走得完', () => {
  for (const v of VENUES) {
    assert.deepEqual(P.nextStep(), { type: 'play', venue: v.id });
    P.onMatch({ mode: 'career', venue: v.id, points: 1, rank: 1, avgScore: v.targetScore });
    P.onMatch({ mode: 'boss', venue: v.id, bossBeaten: true }); P.onStory('after', v.id);
  }
  assert.equal(P.nextStep().part, 'ending'); P.onStory('ending');
  assert.equal(P.nextStep().type, 'done');
  for (const a of ['stars15', 'boss5', 'story']) assert.ok(data().achievements[a], a);
});

test('升級只回報一次，獎勵正確', () => {
  data().xp = 1000; const r = P.onMatch({ mode: 'free', points: 0, rank: 2, avgScore: 50 });
  assert.equal(r.stars, 0); assert.equal(r.levelUp.to, levelOf(data().xp).level); assert.equal(r.levelUp.title, P.rankTitle(r.levelUp.to));
  assert.ok(r.levelUp.rewards.some(x => x.type === 'back')); assert.ok(r.levelUp.rewards.every(x => x.level > 1 && x.level <= r.levelUp.to));
  assert.equal(P.onDrill({ kind: 'wait', correct: true }).levelUp, null);
  assert.equal(P.rankTitle(1), '剛坐下的'); assert.equal(P.rankTitle(99), '聽牌夜的主人');
});

test('特訓、檢討、詞條、教學', () => {
  for (const k of ['discard', 'wait', 'tai', 'defense']) P.onDrill({ kind: k, correct: true });
  assert.equal(P.onDrill({ kind: 'wait', correct: true }).streak, 5); assert.equal(P.onDrill({ kind: 'wait', correct: false }).streak, 0);
  assert.equal(data().stats.drillStreak, 5); assert.ok(data().achievements.drillAll); assert.equal(data().drills.wait.n, 3); assert.equal(data().drills.wait.ok, 2);
  assert.equal(P.drillLevel('tai'), 1); for (let i = 0; i < 40; i++) P.onDrill({ kind: 'tai', correct: true }); assert.equal(P.drillLevel('tai'), 5);
  P.onDrill({ kind: 'tai', correct: false }); assert.equal(P.drillLevel('tai'), 5); P.onDrill({ kind: 'tai', correct: false }); assert.equal(P.drillLevel('tai'), 4);
  P.onReview('a'); P.onReview('a'); P.onReview('b'); assert.equal(data().stats.reviews, 2);
  P.onGlossary('吃'); P.onGlossary('吃'); assert.equal(data().stats.glossaryRead, 1);
  assert.ok(P.onTutorial().unlocked.some(a => a.id === 'tutorial')); assert.equal(P.onTutorial().xp, 0); assert.equal(data().tutorialDone, true);
});
