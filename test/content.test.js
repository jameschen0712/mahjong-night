import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../js/content.js';
import { counts, kindOf } from '../js/tiles.js';
const { VENUES, CHARS, LINES, LINE_EVENTS, STORY, TITLES, ACHIEVEMENTS, LINEUPS, TIPS, TUTORIAL, GLOSSARY } = C;
const IDS = 'ming meiling hao grandma fish flower butcher monkey nurse uncle coder singer conductor madam'.split(' ');
const MOODS = ['idle', 'think', 'happy', 'angry', 'shock', 'win'];
const EVENTS = 'greet chi pong kong tenpai win tsumo lose bigwin dealtIn exhaust taunt idle bossIntro bossWin bossLose'.split(' ');
const uniq = a => new Set(a).size === a.length;
const han = s => [...s.replace(/[\p{P}\s]/gu, '')].length;
const allStrings = o => typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(allStrings) : [];

// 獨立的胡牌判定（一般型）：sets 組＋1 對
function melds(c, n) {
  const i = c.findIndex(x => x > 0);
  if (i < 0) return n === 0;
  if (n === 0) return false;
  if (c[i] >= 3) { c[i] -= 3; const r = melds(c, n - 1); c[i] += 3; if (r) return true; }
  if (i < 27 && i % 9 < 7 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; const r = melds(c, n - 1); c[i]++; c[i + 1]++; c[i + 2]++; if (r) return true; }
  return false;
}
const isWin = (c, n) => c.some((x, i) => { if (x < 2) return false; c[i] -= 2; const r = melds(c, n); c[i] += 2; return r; });
const waits = (ids, n) => { const c = counts(ids); return c.flatMap((x, k) => { if (x >= 4) return []; c[k]++; const r = isWin(c, n); c[k]--; return r ? [k] : []; }); };

test('角色資料', () => {
  assert.deepEqual(CHARS.map(c => c.id), IDS);
  for (const c of CHARS) {
    for (const k of ['name', 'job', 'bio', 'tell']) assert.ok(c[k], c.id + k);
    assert.ok(['rush', 'caller', 'safe', 'balanced', 'big'].includes(c.style)); assert.ok(['easy', 'mid', 'hard'].includes(c.level));
  }
});
test('場景與座位', () => {
  assert.deepEqual(VENUES.map(v => v.id), ['yard', 'market', 'temple', 'train', 'tower']);
  for (const v of VENUES) {
    for (const k of ['name', 'subtitle', 'desc', 'targetScore', 'hands', 'music', 'skin']) assert.ok(v[k], v.id + k);
    assert.match(v.accent, /^#[0-9a-f]{6}$/);
    const l = LINEUPS[v.id];
    for (const a of [l.normal, l.boss]) { assert.equal(a.length, 3); assert.ok(uniq(a)); assert.ok(a.every(x => IDS.includes(x))); }
    assert.equal(l.boss[1], v.boss); assert.ok(!l.normal.includes(v.boss));
  }
  assert.equal(LINEUPS.free.length, 3); assert.ok(LINEUPS.free.every(x => IDS.includes(x)));
});
test('台詞齊全、長度、不重複', () => {
  assert.deepEqual(LINE_EVENTS, EVENTS); assert.deepEqual(Object.keys(LINES), IDS);
  const bad = [], seen = new Map();
  for (const id of IDS) {
    assert.deepEqual(Object.keys(LINES[id]).sort(), [...EVENTS].sort(), id);
    for (const e of EVENTS) {
      assert.ok(LINES[id][e].length >= 4, id + e);
      for (const s of LINES[id][e]) {
        if (!s.trim() || han(s) > 16) bad.push(`${id}.${e} 長度 ${s}`);
        if (seen.has(s)) bad.push(`重複 ${s} ${seen.get(s)} ${id}.${e}`); seen.set(s, `${id}.${e}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
test('劇情', () => {
  const segs = [STORY.prologue, STORY.ending];
  for (const v of VENUES) for (const k of ['before', 'boss', 'after']) segs.push(STORY.venues[v.id][k]);
  for (const s of segs) {
    assert.ok(s.length >= 4 && s.length <= 9, s[0].text);
    for (const l of s) { assert.ok([...IDS, 'me', 'narrator'].includes(l.who), l.who); assert.ok(MOODS.includes(l.mood), l.mood); assert.ok(l.text && han(l.text) <= 60, l.text); }
  }
});
test('稱號、成就、技巧、詞彙', () => {
  assert.deepEqual(TITLES.map(t => t.level), Array.from({ length: 30 }, (_, i) => i + 1)); assert.ok(uniq(TITLES.map(t => t.name)));
  assert.ok(ACHIEVEMENTS.length >= 28); assert.ok(uniq(ACHIEVEMENTS.map(a => a.id))); assert.ok(uniq(ACHIEVEMENTS.map(a => a.name)));
  const head = readFileSync(new URL('../js/content.js', import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n');
  for (const a of ACHIEVEMENTS) { assert.ok(a.name && a.desc && a.goal >= 1); assert.match(head, new RegExp(`//   ${a.stat} `), a.stat); }
  assert.ok(TIPS.length >= 60); assert.ok(uniq(TIPS.map(t => t.id))); assert.ok(uniq(TIPS.map(t => t.text)));
  for (const t of TIPS) assert.ok(han(t.text) <= 40, t.text);
  assert.ok(uniq(GLOSSARY.map(g => g.cat + g.term))); for (const g of GLOSSARY) assert.ok(g.term && g.def);
});
test('詞彙台數與規格一致', () => {
  const want = { 門清: 1, 自摸: 1, 搶槓: 1, 槓上開花: 1, 海底撈月: 1, 河底撈魚: 1, 獨聽: 1, 平胡: 2, 圈風刻: 1, 門風刻: 1, 三元牌: 1, 正花: 1, 花槓: 2, 全求人: 2, 半求人: 1, 三暗刻: 2, 四暗刻: 5, 五暗刻: 8, 碰碰胡: 4, 小三元: 4, 大三元: 8, 小四喜: 8, 大四喜: 16, 混一色: 4, 清一色: 8, 字一色: 16, 嚦咕嚦咕: 8, 八仙過海: 8, 七搶一: 8, 天胡: 24, 地胡: 16, 莊家: 1 };
  const got = Object.fromEntries(GLOSSARY.filter(g => g.cat === 'tai' && g.tai).map(g => [g.term, g.tai]));
  assert.deepEqual(got, want);
});
test('文字乾淨：無 emoji、無破折號、無亂碼', () => {
  for (const s of allStrings(C)) {
    assert.ok(!/\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F/u.test(s), s);
    assert.ok(!/[—–�]|undefined/.test(s), s);
  }
});
test('教學手牌合法、步驟連貫', () => {
  assert.ok(TUTORIAL.length <= 12); assert.ok(uniq(TUTORIAL.map(t => t.id)));
  let prev = null;
  for (const t of TUTORIAL) {
    assert.ok(['hand', 'river', 'melds', 'wall', 'actions', 'hint'].includes(t.target)); assert.ok(t.title && t.text && t.ok);
    if (t.rivers && !t.showcase) for (const w of [4, 7]) assert.ok(!t.rivers.flat().some(i => kindOf(i) === w));
    const drawn = t.drawn == null ? [] : [t.drawn], ms = t.melds || [];
    const all = [...t.hand, ...drawn, ...ms.flatMap(m => m.tiles), ...(t.rivers || []).flat(), ...(t.flowers || []), ...(t.offer ? [t.offer.id] : [])];
    assert.ok(uniq(all), t.id + ' 有重複的牌'); assert.ok(all.every(i => Number.isInteger(i) && i >= 0 && i < 144)); assert.ok(t.hand.every(i => i < 136));
    const a = t.action, held = [...t.hand, ...drawn];
    if (a.ids) assert.ok(a.ids.every(i => held.includes(i)), t.id);
    if (a.type === 'tapTile') assert.ok(a.kinds.every(k => t.hand.some(i => kindOf(i) === k)), t.id);
    if (t.groups) assert.deepEqual(t.groups.flat().sort(), [...t.hand].sort());
    if (t.showcase) continue;
    const size = held.length + ms.length * 3;
    assert.equal(size, a.type === 'discard' || a.type === 'tsumo' ? 17 : 16, t.id + ' 張數');
    // 由上一步推演，手牌、副露、自己的牌河要接得上
    if (prev && !t.newDeal) {
      const pa = prev.action; let h = [...prev.hand, ...(prev.drawn == null ? [] : [prev.drawn])];
      let river = [...prev.rivers[0]], n = (prev.melds || []).length;
      if (pa.type === 'discard') { h = h.filter(i => i !== pa.ids[0]); river.push(pa.ids[0]); }
      if (pa.type === 'pong' || pa.type === 'chi') {
        h = h.filter(i => !pa.ids.includes(i)); n++;
        assert.deepEqual([...ms.at(-1).tiles].sort(), [...pa.ids, prev.offer.id].sort()); assert.equal(ms.at(-1).claimed, prev.offer.id); assert.equal(ms.at(-1).from, prev.offer.from);
      }
      assert.deepEqual([...t.hand].sort(), h.sort(), t.id + ' 手牌接不上'); assert.deepEqual(t.rivers[0], river); assert.equal(ms.length, n);
    }
    if (a.type === 'pong') assert.ok(a.ids.every(i => kindOf(i) === kindOf(t.offer.id)));
    if (a.type === 'chi') { assert.equal(t.offer.from, 3); const k = [...a.ids, t.offer.id].map(kindOf).sort((x, y) => x - y); assert.ok(k[2] - k[0] === 2 && k[1] - k[0] === 1 && Math.floor(k[0] / 9) === Math.floor(k[2] / 9)); }
    if (a.type === 'pickWaits') { assert.deepEqual(a.kinds, waits(t.hand, 5 - ms.length)); assert.ok(a.kinds.every(k => t.choices.includes(k))); }
    if (a.type === 'tsumo') assert.ok(isWin(counts(held), 5 - ms.length));
    prev = t;
  }
  assert.ok(isWin(counts(TUTORIAL.find(t => t.id === 'goal').hand), 5));
  const last = TUTORIAL.find(t => t.id === 'chiDiscard');
  assert.deepEqual(waits(last.hand.filter(i => !last.action.ids.includes(i)), 5 - last.melds.length), [4, 7]);
});
test('技巧裡舉的牌例正確', () => {
  const base = [0, 4, 8, 24, 28, 32, 72, 76, 80, 108, 109, 110]; // 123萬 789萬 123條 東東東
  assert.deepEqual(waits([...base, 48, 52, 56, 60], 5), [12, 15]); // 四五六七筒單吊兩頭
  assert.deepEqual(waits([...base.slice(0, 9), 100, 101, 102, 108, 109, 112, 113], 5), [27, 28]); // 雙碰聽
});
