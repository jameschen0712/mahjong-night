// 進度的合併規則（純函式，不碰畫面、網路與存檔）。
//
// 每個欄位屬於下面其中一類，test/cloud.test.js 會掃 progress.js 確認沒有漏掉的計數：
//   累加    xp、COUNT 裡的 stats、career.plays／bossLost、drills.n／ok —— 雲端 ＋（這台現在 − 上次同步時）
//   取最大  PEAK 裡的 stats、career.best／bestScore
//   聯集    seen.*、career.marks、看過的劇情、打贏的魔王、完成教學
//   最早    achievements 的解鎖時間
//   較晚改的 名字、規則、牌背、桌布、稱號、特訓難度、魔王桌是否還欠一場（store.regs，改動時間在 at）
//   由別的欄位算出來 stars＝marks 的個數；DERIVED 裡的 stats
//   只留本機 combo、safeNow、drillNow（進行中的連續紀錄）、levelSeen、音量速度手勢、match、retry、free、savedAt
import { ACHIEVEMENTS } from './content.js';
import { DEFAULTS, levelOf, regs, setRegs } from './store.js';

export const COUNT = ['hands', 'wins', 'tsumoWins', 'goodDecisions', 'cleanHands', 'foldSaves', 'goodLoss', 'wideWaits', 'skipClaim', 'menqingWins', 'flushWins', 'pongpongWins', 'liguWins', 'robKongWins', 'lastTileWins', 'kongDrawWins', 'drillsCorrect', 'reviews', 'retries', 'retryBetter', 'rematchWins', 'exhausts', 'grandmaDishes', 'slowThink'];
export const PEAK = ['bestCombo', 'safeStreak', 'maxTai', 'drillStreak', 'tutorialDone', 'storyDone'];
export const DERIVED = { opponentsMet: p => p.seen.chars?.length, bossesBeaten: p => p.seen.bosses?.length, drillKinds: p => p.seen.drills?.length, glossaryRead: p => p.seen.terms?.length, totalStars: p => Object.values(p.career).reduce((a, c) => a + (c.stars || 0), 0) };
export const LOCAL = ['safeNow', 'drillNow'];
const FLAGS = ['tutorialDone', 'storyPrologue', 'storyEnding'], CFLAGS = ['bossBeaten', 'storyBefore', 'storyBoss', 'storyAfter'], MARKS = ['done', 'score', 'rank'], REVIEWS = 400;
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x), copy = x => JSON.parse(JSON.stringify(x)), num = x => Number.isFinite(x) ? x : undefined;
const sorted = x => Array.isArray(x) ? x.map(sorted) : isObj(x) ? Object.fromEntries(Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => [k, sorted(x[k])])) : x;
export const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const DEF = regs(structuredClone(DEFAULTS)), defOf = k => k.startsWith('drill.') ? [1, 0] : k.startsWith('owed.') ? false : DEF[k];
// 超出遊戲用得到的範圍＝資料壞了
const RANGE = (k, v) => k === 'stake' ? v.every(n => n > 0 && n <= 1e5) : k === 'title' ? v >= 0 && v < 1e3 : k.startsWith('drill.') ? v[0] >= 1 && v[0] <= 5 : true;
export const blank = () => ({ v: 1, xp: 0, stats: {}, career: {}, achievements: {}, seen: {}, drills: {}, flags: {}, regs: {}, at: {} });

/** 存檔裡要跟著帳號走的部分 */
export function portable(d) {
  const p = blank();
  p.xp = d.xp; p.stats = Object.fromEntries(Object.entries(d.stats).filter(([k]) => !LOCAL.includes(k)));
  for (const k in d.career) { const { bossOwed, ...c } = d.career[k]; p.career[k] = c; }
  p.achievements = { ...d.achievements }; for (const k in d.seen) p.seen[k] = d.seen[k].filter(x => typeof x === 'string');
  for (const k in d.drills) if (isObj(d.drills[k])) p.drills[k] = { n: d.drills[k].n || 0, ok: d.drills[k].ok || 0 };
  for (const k of FLAGS) if (d[k]) p.flags[k] = true;
  p.regs = regs(d); p.at = { ...d.at };
  return copy(p);
}
/** 任何來源 → 型別一定正確（不認得的欄位照留：可能是新版寫的，舊版不可以弄丟） */
export function tidy(x) {
  const b = blank(), p = { ...b, ...(isObj(x) ? JSON.parse(JSON.stringify(x), (k, v) => k.split('.').pop() in {} ? undefined : v) : {}) };
  for (const k in b) if (isObj(b[k]) && !isObj(p[k])) p[k] = {};
  p.xp = Math.max(0, num(p.xp) || 0);
  for (const g of ['stats', 'achievements', 'at']) for (const k in p[g]) if (num(p[g][k]) === undefined || p[g][k] < 0) delete p[g][k];
  for (const g of ['career', 'drills']) for (const k in p[g]) if (!isObj(p[g][k])) delete p[g][k];
  for (const k in p.seen) p.seen[k] = Array.isArray(p.seen[k]) ? [...new Set(p.seen[k].filter(v => typeof v === 'string'))] : [];
  for (const k in p.regs) { const d = defOf(k), v = p.regs[k]; if (d !== undefined && (typeof v !== typeof d || Array.isArray(d) && !(Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)) || !RANGE(k, v))) delete p.regs[k]; }
  if (p.regs.name) p.regs.name = p.regs.name.slice(0, 8);
  return p;
}

/**
 * 三方合併。base＝上次兩邊一樣時的樣子，mine＝這台現在，theirs＝雲端現在。
 * peak：分不清哪些已經算過時（讀了備份、存檔被還原過），計數改取較大值，寧可少算也不重複加。
 * 回傳 {save, gained:[因為加起來才達成的成就 id]}
 */
export function merge(base, mine, theirs, { peak = false, now = Date.now() } = {}) {
  const B = base || blank(), out = copy(theirs);
  const add = (b, m, t) => { b = num(b) || 0; m = num(m) || 0; t = num(t) || 0; return peak ? Math.max(m, t) : Math.max(t, b) + Math.max(0, m - b); };   // 同一個世代裡雲端只會變多；比上次還少就是雲端壞了，不跟著變少
  const top = (m, t) => num(m) === undefined ? num(t) : num(t) === undefined ? m : Math.max(m, t);
  const keys = (a, b) => new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  out.xp = add(B.xp, mine.xp, theirs.xp);
  for (const k of keys(mine.stats, theirs.stats)) out.stats[k] = COUNT.includes(k) ? add(B.stats?.[k], mine.stats[k], theirs.stats[k]) : top(mine.stats[k], theirs.stats[k]);
  // 看過的東西；檢討清單有上限，所以只補這台新看的，不讓已經擠掉的舊項目跑回來
  for (const k of keys(mine.seen, theirs.seen)) {
    const t = theirs.seen[k] || [], T = new Set(t), old = new Set(B.seen?.[k] || []), fresh = (mine.seen[k] || []).filter(x => !T.has(x) && !(k === 'reviews' && old.has(x)));
    out.seen[k] = [...t, ...fresh];
    if (k === 'reviews') {
      out.seen[k] = out.seen[k].slice(-REVIEWS);
      if (!peak && out.stats.reviews) out.stats.reviews = Math.max(out.stats.reviews - (mine.seen[k] || []).filter(x => T.has(x) && !old.has(x)).length, theirs.stats.reviews || 0) || 0;   // 同一局兩台都看過，只算一次
    }
  }
  for (const v of keys(mine.career, theirs.career)) {
    const m = mine.career[v] || {}, t = theirs.career[v] || {}, b = B.career?.[v] || {}, c = out.career[v] = { ...t };
    for (const k in m) if (!(k in c)) c[k] = m[k];
    for (const k of ['plays', 'bossLost']) if (k in c) c[k] = add(b[k], m[k], t[k]);
    for (const k of ['best', 'bestScore']) { const x = top(m[k], t[k]); if (x === undefined) delete c[k]; else c[k] = x; }
    for (const k of CFLAGS) if (m[k] || t[k]) c[k] = true;
    if (m.marks || t.marks) { c.marks = Object.fromEntries(MARKS.map(k => [k, !!(m.marks?.[k] || t.marks?.[k])])); c.stars = MARKS.filter(k => c.marks[k]).length; }
    else if ('stars' in c) c.stars = top(m.stars, t.stars) || 0;
  }
  for (const k of keys(mine.drills, theirs.drills)) { const m = mine.drills[k], t = theirs.drills[k], b = B.drills?.[k]; out.drills[k] = { ...t, n: add(b?.n, m?.n, t?.n), ok: add(b?.ok, m?.ok, t?.ok) }; }
  for (const k of keys(mine.flags, theirs.flags)) out.flags[k] = !!(mine.flags[k] || theirs.flags[k]);
  for (const k of keys(mine.achievements, theirs.achievements)) { const a = [mine.achievements[k], theirs.achievements[k]].filter(x => x > 0); if (a.length) out.achievements[k] = Math.min(...a); }
  for (const k of keys(mine.regs, theirs.regs)) {
    const a = mine.at[k] || 0, b = theirs.at[k] || 0, m = mine.regs[k], t = theirs.regs[k];
    out.regs[k] = t === undefined ? m : m === undefined ? t : a > b ? m : b > a || !same(t, defOf(k)) ? t : m;   // 都沒記時間（舊存檔）：留下有改過的那個
    if (a || b) out.at[k] = Math.max(a, b);
  }
  for (const k in DERIVED) { const n = DERIVED[k](out) || 0; if (n || k in out.stats) out.stats[k] = Math.max(out.stats[k] || 0, n); }
  // 兩邊各自都還沒到、加起來才達成的成就：直接記下。已經有一邊到了的，留給那邊在局末照常跳出來
  const gained = [], got = (p, a) => (p.stats[a.stat] || 0) >= a.goal;
  for (const a of ACHIEVEMENTS) if (!out.achievements[a.id] && got(out, a) && !got(mine, a) && !got(theirs, a)) { out.achievements[a.id] = now; gained.push(a.id); }
  return { save: out, gained };
}

/** 把合併結果寫回正在使用的存檔：只改欄位，不換物件（牌局正握著它們）。回傳看得到的變化 */
export function absorb(d, p) {
  const was = portable(d), l0 = levelOf(d.xp).level, waiting = l0 > (d.levelSeen || 1), more = p.xp - d.xp;
  d.xp = p.xp;
  for (const g of ['stats', 'achievements']) Object.assign(d[g], p[g]);
  for (const k in p.seen) { const a = d.seen[k] ||= []; if (!same(a, p.seen[k])) a.splice(0, a.length, ...p.seen[k]); }
  for (const k in p.career) Object.assign(d.career[k] ||= {}, copy(p.career[k]));
  for (const k in p.drills) Object.assign((d.drills ||= {})[k] ||= {}, p.drills[k]);
  for (const k of FLAGS) if (p.flags[k]) d[k] = true;
  setRegs(d, copy(p.regs)); d.at = { ...p.at };
  // 等級是別台打上去的，那邊已經慶祝過；這台原本就等著要慶祝的升級照留
  const l = levelOf(d.xp).level; if (!waiting && l > l0) d.levelSeen = Math.max(d.levelSeen || 1, l);
  if (more && d.match) for (const k of ['xpM', 'xpH']) if (Number.isFinite(d.match[k])) d.match[k] += more;   // 結算的經驗條只畫這一局賺的
  return { changed: !same(was, portable(d)), level: l, up: l > l0 && !waiting };
}
