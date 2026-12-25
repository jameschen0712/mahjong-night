// 進度：經驗值、等級、星數、成就、stat 計數。純邏輯，不碰 DOM；資料都在 store.data()。
//
// 【牌桌組呼叫】
//   onDecision(judge, ms)      每次玩家決定後 → {xp, combo}（combo＝目前連擊，minor／bad 歸零）
//   onHand(record, finalState) 每局結束後 → {xp, unlocked:[成就], levelUp}（retry 模式不計，回傳 xp 0）
//   onMatch({mode, venue, points, rank, avgScore, bossBeaten})
//        → {stars 這場拿到幾顆, marks:{done,score,rank}, total 該站累計星數, newStars 新增幾顆, unlockedVenue, story:'after'|null, xp, unlocked, levelUp}
//        魔王桌輸了 bossBeaten 傳 false；星星每種各自保留，之後補拿也算。
//   onRetry({before, after})   重打結束：before／after＝決策平均（沒有就不傳）→ {better, unlocked}
//   levelUp：null | {from, to, title:稱號名, rewards:[{type:'back'|'skin'|'title', id, name}]}
// 【頁面組呼叫】 onDrill onReview onGlossary onTutorial onStory；【查詢】 rankTitle venueInfo nextStep rewardsBetween achievementList
import { data, save, levelOf, stat, statMax } from './store.js';
import { VENUES, VENUE_BY_ID, TITLES, ACHIEVEMENTS } from './content.js';
import { BACKS, SKINS } from './art/tiles-art.js';
import { newHand, start, act, view } from './engine.js';
import { waitsOf } from './score.js';
import { handScore } from './coach-score.js';
import { seenOf } from './hand.js';

export const XP = { good: 3, ok: 2, minor: 1, bad: 0, hand: 10, clean: 8, star: 40, boss: 80, match: 15, drill: 4, tutorial: 60 };

// ───── 等級與稱號 ─────
export const titleName = i => (TITLES[Math.max(0, Math.min(TITLES.length - 1, i))] || TITLES[0]).name;
export const rankTitle = level => titleName(level - 1);
export const level = () => levelOf(data().xp).level;
/** 目前掛在名字旁的稱號。settings.title：0＝自動用最新，n＝第 n 級的稱號 */
export const myTitle = () => { const t = data().settings.title, l = level(); return rankTitle(t && t <= l ? t : l); };
export function rewardsBetween(from, to) {
  const inRange = x => x.unlockLevel > from && x.unlockLevel <= to;
  return [
    ...BACKS.filter(inRange).map(b => ({ type: 'back', id: b.id, name: b.name, level: b.unlockLevel })),
    ...SKINS.filter(inRange).map(s => ({ type: 'skin', id: s.id, name: s.name, level: s.unlockLevel })),
    ...TITLES.filter(t => t.level > from && t.level <= to).map(t => ({ type: 'title', id: t.level, name: t.name, level: t.level })),
  ].sort((a, b) => a.level - b.level);
}
const addXp = n => { data().xp += n; return n; };
function takeLevelUp() {
  const d = data(), to = level(), from = d.levelSeen || 1;
  if (to <= from) return null;
  d.levelSeen = to;
  return { from, to, title: rankTitle(to), rewards: rewardsBetween(from, to) };
}

// ───── 成就 ─────
function takeUnlocked() {
  const d = data(), out = [];
  for (const a of ACHIEVEMENTS) if (!d.achievements[a.id] && (d.stats[a.stat] || 0) >= a.goal) { d.achievements[a.id] = Date.now(); out.push(a); }
  return out;
}
export const achievementList = () => { const d = data(); return ACHIEVEMENTS.map(a => ({ ...a, have: Math.min(a.goal, d.stats[a.stat] || 0), at: d.achievements[a.id] || 0 })); };
const done = r => { const o = { ...r, unlocked: takeUnlocked(), levelUp: takeLevelUp() }; save(); return o; };
const mark = (key, id) => { const s = data().seen, a = s[key] || (s[key] = []); if (a.includes(id)) return false; a.push(id); return true; };

// ───── 牌桌 ─────
export function onDecision(judge, ms = 0) {
  const d = data(), g = judge?.grade, fine = g === 'good' || g === 'ok';
  if (judge?.trivial && fine) return { xp: 0, combo: d.combo || 0 };       // 選哪個都差不多：不算連擊也不中斷
  d.combo = fine ? (d.combo || 0) + 1 : 0;
  if (fine) statMax('bestCombo', d.combo);
  if (g === 'good') { stat('goodDecisions'); if (ms > 60000) stat('slowThink'); }
  return { xp: addXp((XP[g] || 0) + (fine && d.combo % 10 === 0 ? 5 : 0)), combo: d.combo };
}

/** 一局的決策分（只算真的有差別的決定；沒有就是 null） */
export const avgOf = handScore;

/** 用引擎重播一局：每步前呼叫 fn(s, i, entry)，回傳最後的 s。actions 損壞時停在能重播的地方 */
export function replayHand(record, fn = () => {}, upto = Infinity) {
  const s = newHand(record.params); start(s);
  const acts = record.actions || [];
  for (let i = 0; i < acts.length && i < upto; i++) {
    if (fn(s, i, acts[i]) === false) break;
    act(s, acts[i].seat, acts[i].action);
  }
  return s;
}

/** 需要重播才知道的統計（真實手牌只在局後使用） */
export function analyse(record) {
  const out = { fold: false, wide: false, skips: 0 }, good = new Set((record.judges || []).filter(j => j.grade === 'good').map(j => j.step));
  let mine = false;
  const check = s => {
    const my = waitsOf(s.hands[0], s.melds[0]);
    if (my.length) { if (!out.wide) { const seen = seenOf(view(s, 0)); if (my.reduce((a, k) => a + Math.max(0, 4 - seen[k]), 0) >= 6) out.wide = true; } }
    else if (!out.fold && [1, 2, 3].some(x => s.hands[x].length % 3 === 1 && waitsOf(s.hands[x], s.melds[x]).length)) out.fold = true;
  };
  replayHand(record, (s, i, { seat, action }) => {
    if (mine && s.hands[0].length % 3 === 1) check(s);
    mine = seat === 0 && action.t === 'discard';
    if (seat === 0 && action.t === 'pass' && good.has(i) && (s.opt?.[0] || []).some(a => a.t === 'chi' || a.t === 'pong')) out.skips++;
  });
  return out;
}

export function onHand(record, finalState) {
  if (record.mode === 'retry') return { xp: 0, unlocked: [], levelUp: null };
  const d = data(), res = record.result || finalState?.result, js = record.judges || [], avg = avgOf(js);
  const win = res?.winners?.find(w => w.seat === 0), dealtIn = res?.type === 'ron' && res.loser === 0;
  let xp = XP.hand;
  stat('hands');
  if (res?.type === 'exhaust') stat('exhausts');
  const clean = js.length >= 5 && !js.some(j => j.grade === 'minor' || j.grade === 'bad');
  if (clean) { stat('cleanHands'); xp += XP.clean; }
  d.stats.safeNow = dealtIn ? 0 : (d.stats.safeNow || 0) + 1;
  statMax('safeStreak', d.stats.safeNow);
  if (!win && avg !== null && avg >= 90) stat('goodLoss');
  for (const c of record.seats || []) mark('chars', c);
  statMax('opponentsMet', d.seen.chars.length);
  if (win) {
    const has = (...ids) => win.items.some(i => ids.includes(i.id));
    stat('wins');
    if (res.type === 'tsumo') stat('tsumoWins');
    if (has('menqing', 'menqingTsumo')) stat('menqingWins');
    if (has('hunyise', 'qingyise')) stat('flushWins');
    if (has('pengpeng')) stat('pongpongWins');
    if (has('ligu')) stat('liguWins');
    if (has('robKong')) stat('robKongWins');
    if (has('haidi', 'hedi')) stat('lastTileWins');
    if (has('afterKong')) stat('kongDrawWins');
    statMax('maxTai', win.tai);
  }
  try {
    const a = analyse(record);
    if (a.wide) stat('wideWaits');
    if (a.fold && !dealtIn && !win) stat('foldSaves');
    if (a.skips) stat('skipClaim', a.skips);
  } catch { /* 牌譜不完整時略過這幾項統計 */ }
  return done({ xp: addXp(xp) });
}

export function onMatch({ mode, venue, points = 0, rank = 4, avgScore = 0, bossBeaten = false }) {
  if (mode === 'retry') return { stars: 0, unlockedVenue: null, story: null, xp: 0, unlocked: [], levelUp: null };
  const d = data(), v = VENUE_BY_ID[venue], out = { stars: 0, newStars: 0, total: 0, marks: null, unlockedVenue: null, story: null };
  let xp = XP.match;
  if (v && mode === 'career') {
    const c = d.career[venue] ||= {}, marks = { done: true, score: avgScore >= v.targetScore, rank: rank <= 2 }, had = c.stars || 0;
    c.marks = Object.fromEntries(['done', 'score', 'rank'].map(k => [k, !!(c.marks?.[k] || marks[k])]));
    c.stars = Object.values(c.marks).filter(Boolean).length;
    c.best = Math.max(c.best ?? -Infinity, points); c.bestScore = Math.max(c.bestScore || 0, Math.round(avgScore)); c.plays = (c.plays || 0) + 1;
    Object.assign(out, { marks, stars: Object.values(marks).filter(Boolean).length, total: c.stars, newStars: c.stars - had });
    xp += out.newStars * XP.star;
    statMax('totalStars', VENUES.reduce((a, x) => a + (d.career[x.id]?.stars || 0), 0));
  } else if (v && mode === 'boss') {
    const c = d.career[venue] ||= {};
    out.total = c.stars || 0;
    if (bossBeaten) {
      if (!c.bossBeaten) {
        c.bossBeaten = true; xp += XP.boss;
        const n = VENUES[VENUES.indexOf(v) + 1]; out.unlockedVenue = n ? n.id : null;
      }
      if (c.bossOwed) { c.bossOwed = false; stat('rematchWins'); }
      if (!c.storyAfter) out.story = 'after';
      mark('bosses', v.boss); statMax('bossesBeaten', d.seen.bosses.length);
    } else { c.bossLost = (c.bossLost || 0) + 1; c.bossOwed = true; if (v.boss === 'grandma') stat('grandmaDishes'); }
  }
  return done({ ...out, xp: addXp(xp) });
}

export function onRetry({ before, after } = {}) {
  stat('retries');
  const better = Number.isFinite(before) && Number.isFinite(after) && after > before;
  if (better) stat('retryBetter');
  return done({ better });
}

// ───── 頁面 ─────
/** 特訓作答 → {xp, streak, ...}；看答案跳過請傳 correct:false */
export function onDrill({ kind, correct }) {
  const d = data(); let xp = 1;
  mark('drills', kind); statMax('drillKinds', d.seen.drills.length);
  const t = d.drills ||= {}, k = t[kind] ||= { n: 0, ok: 0 };
  k.n++;
  // 難度 1–5 跟著手感走：連對 4 題升一級，連錯 2 題降一級
  k.lv ||= 1; k.run = correct ? Math.max(0, k.run || 0) + 1 : Math.min(0, k.run || 0) - 1;
  if (k.run >= 4 && k.lv < 5) { k.lv++; k.run = 0; } else if (k.run <= -2) { k.lv = Math.max(1, k.lv - 1); k.run = 0; }
  d.stats.drillNow = correct ? (d.stats.drillNow || 0) + 1 : 0;
  if (correct) { k.ok++; stat('drillsCorrect'); statMax('drillStreak', d.stats.drillNow); xp = XP.drill; }
  return done({ xp: addXp(xp), streak: d.stats.drillNow });
}
export const drillLevel = kind => data().drills?.[kind]?.lv || 1;
/** 看完一局檢討；同一局只算一次 */
export function onReview(handId) {
  const s = data().seen, a = s.reviews ||= [];
  if (!a.includes(handId)) { a.push(handId); if (a.length > 400) a.shift(); stat('reviews'); }
  return done({});
}
export function onGlossary(term) { if (mark('terms', term)) statMax('glossaryRead', data().seen.terms.length); return done({}); }
export function onTutorial() {
  const d = data(), first = !d.stats.tutorialDone;
  d.tutorialDone = true; statMax('tutorialDone', 1);
  return done({ xp: first ? addXp(XP.tutorial) : 0 });
}
const STORY_KEY = { before: 'storyBefore', boss: 'storyBoss', after: 'storyAfter' };
/** 劇情播完或跳過都算看過 */
export function onStory(part, venue) {
  const d = data();
  if (part === 'prologue') d.storyPrologue = true;
  else if (part === 'ending') { d.storyEnding = true; statMax('storyDone', 1); }
  else if (STORY_KEY[part] && VENUE_BY_ID[venue]) (d.career[venue] ||= {})[STORY_KEY[part]] = true;
  return done({});
}

// ───── 生涯狀態 ─────
export const BOSS_STARS = 2;
export function venueInfo(id) {
  const i = VENUES.findIndex(v => v.id === id), v = VENUES[i], c = data().career[id] || {}, prev = VENUES[i - 1];
  const locked = i > 0 && !data().career[prev.id]?.bossBeaten;
  return { ...c, id, v, index: i, locked, needs: prev || null, stars: c.stars || 0, marks: c.marks || {}, bossReady: !locked && (c.stars || 0) >= BOSS_STARS, bossBeaten: !!c.bossBeaten };
}
/** 生涯下一步：{type:'play'|'boss'|'story'|'stars'|'done', venue, part?} */
export function nextStep() {
  const all = VENUES.map(v => venueInfo(v.id));
  for (const x of all) {
    if (x.locked) continue;
    if (x.bossBeaten && !x.storyAfter) return { type: 'story', part: 'after', venue: x.id };
    if (!x.bossBeaten) return { type: x.bossReady ? 'boss' : 'play', venue: x.id };
  }
  if (!data().storyEnding) return { type: 'story', part: 'ending', venue: 'tower' };
  const short = all.find(x => x.stars < 3);
  return short ? { type: 'stars', venue: short.id } : { type: 'done', venue: 'tower' };
}
