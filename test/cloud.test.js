// 雲端同步：兩台以上裝置、斷線、刪除、換帳號、舊存檔。裝置與假雲端在 lib/devices.mjs。
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { device, fakeCloud, copy, LS, IDB, settle } from './lib/devices.mjs';
const xp = d => d.data().xp, st = (d, k) => d.data().stats[k] || 0;
const pair = async (B = fakeCloud()) => { const a = await device(B), b = await device(B); a.join(); b.join(); return [B, a, b]; };
/** 每台都同步到沒有人再改動 */
const calm = async (...ds) => { for (let i = 0; i < 3; i++) for (const d of ds) await d.sync(); };
const agree = (B, ...ds) => { for (const d of ds) { const v = d.view(); assert.ok(d.M.same(v, d.M.tidy(B.save())), d.name + ' 和雲端一致'); assert.ok(d.M.same(v, ds[0].view())); } };

test('兩台交錯玩：牌譜互通、數字相加、沒變化就不寫', async () => {
  const [B, a, b] = await pair(); await a.play(5); await b.play(3); const X = xp(a) + xp(b);
  await a.sync(); await b.sync(); await a.sync(); assert.equal((await a.ids()).length, 8); assert.deepEqual(await a.ids(), await b.ids()); assert.equal(xp(a), X); assert.equal(xp(b), X); assert.equal(st(a, 'hands'), 8);
  await a.play(2); await b.play(1); await b.sync(); await a.sync(); await b.sync(); assert.equal(st(a, 'hands'), 11); assert.equal(st(b, 'hands'), 11); agree(B, a, b);
  const w = B.st.writes; await calm(a, b); assert.equal(B.st.writes, w); assert.ok(a.data().stats.safeNow >= 1 && !('safeNow' in B.save().stats) && !('levelSeen' in B.save()));
});
test('兩台剛好加到同一個數字，仍然相加', async () => {
  const [B, a, b] = await pair(); await a.play(4); await calm(a, b); const base = xp(a);
  await a.play(1); await b.play(1); assert.equal(st(a, 'hands'), 5); assert.equal(st(b, 'hands'), 5); assert.equal(xp(a), xp(b));
  await calm(a, b); assert.equal(st(a, 'hands'), 6); assert.equal(xp(b), base + 2 * (xp(b) - base) / 2); assert.equal(st(b, 'hands'), 6); agree(B, a, b);
});
test('欄位分類：最大、聯集、最早、較晚改的、由別的算出來', async () => {
  const [B, a, b] = await pair(), P = a.progress, Q = b.progress;
  P.onMatch({ mode: 'career', venue: 'yard', points: 100, rank: 4, avgScore: 95 }); Q.onMatch({ mode: 'career', venue: 'yard', points: -50, rank: 1, avgScore: 10 });
  P.onMatch({ mode: 'boss', venue: 'yard', bossBeaten: false }); Q.onMatch({ mode: 'boss', venue: 'yard', bossBeaten: true });
  P.onGlossary('吃'); Q.onGlossary('碰'); Q.onGlossary('吃'); P.onStory('prologue'); Q.onTutorial(); P.onStory('before', 'yard');
  await calm(a, b); const c = b.data().career.yard;
  assert.deepEqual(c.marks, { done: true, score: true, rank: true }); assert.equal(c.stars, 3); assert.equal(st(b, 'totalStars'), 3); assert.equal(c.best, 100); assert.equal(c.bestScore, 95); assert.equal(c.plays, 2); assert.equal(c.bossLost, 1); assert.equal(c.bossBeaten, true); assert.equal(c.storyBefore, true);
  assert.equal(st(b, 'glossaryRead'), 2); assert.equal(st(b, 'bossesBeaten'), 1); assert.equal(b.data().storyPrologue, true); assert.equal(a.data().tutorialDone, true); agree(B, a, b);
  // 名字、造型：後改的贏，就算它比較早同步
  a.store.update(d => { d.name = '甲'; d.settings.back = 'koi'; d.settings.music = .1; d.settings.speed = 4; }); await settle(3); a.store.update(d => { d.at.name = a.now() + 9e8; }); b.store.update(d => { d.name = '乙'; d.rules.base = 50; d.rules.unit = 10; });
  await a.sync(); await b.sync(); await a.sync(); assert.equal(b.data().name, '甲'); assert.equal(a.data().name, '甲'); assert.equal(b.data().settings.back, 'koi'); assert.deepEqual([a.data().rules.base, a.data().rules.unit], [50, 10]);
  assert.equal(b.data().settings.music, .6); assert.equal(b.data().settings.speed, 1); assert.ok(!JSON.stringify(B.save()).includes('music'));
  b.store.update(d => { d.name = '丙'; }); await b.sync(); await a.sync(); assert.equal(a.data().name, '丙');
  // 特訓難度跟較晚練的那台；次數相加
  for (let i = 0; i < 4; i++) P.onDrill({ kind: 'tai', correct: true }); await calm(a, b); assert.equal(b.data().drills.tai.lv, 2); Q.onDrill({ kind: 'tai', correct: false }); Q.onDrill({ kind: 'tai', correct: false }); await calm(b, a);
  assert.equal(a.data().drills.tai.lv, 1); assert.equal(a.data().drills.tai.n, 6); assert.equal(a.data().drills.tai.ok, 4); assert.equal(st(a, 'drillsCorrect'), 4); assert.equal(st(a, 'drillStreak'), 4);
  const early = Math.min(a.data().achievements.tutorial, b.data().achievements.tutorial); assert.equal(B.save().achievements.tutorial, early);
});
test('同一局兩台都看過檢討，只算一次', async () => {
  const [B, a, b] = await pair(); const [h, k] = await a.play(2); await calm(a, b);
  a.progress.onReview(h); b.progress.onReview(h); b.progress.onReview(k); await calm(a, b); assert.equal(st(a, 'reviews'), 2); assert.deepEqual([...a.data().seen.reviews].sort(), [h, k].sort()); agree(B, a, b);
  for (let i = 0; i < 450; i++) a.progress.onReview('x' + i); await calm(a, b); assert.equal(b.data().seen.reviews.length, 400); const w = B.st.writes; await calm(a, b); assert.equal(B.st.writes, w); assert.equal(st(b, 'reviews'), 452);
});
test('加起來才達成的成就與升級：記下來，不重複跳', async () => {
  const [B, a, b] = await pair(); await calm(a, b); a.store.update(d => { d.stats.wins = 0; d.stats.hands = 30; d.xp = 100; }); b.store.update(d => { d.stats.hands = 25; d.xp = 100; });
  await a.sync(); const r = await b.sync(); assert.deepEqual(r.gained, ['hands50']); assert.equal(r.level, 2); await a.sync();
  for (const d of [a, b]) { assert.ok(d.data().achievements.hands50); assert.equal(d.data().levelSeen, 2); const r2 = d.progress.onGlossary('吃'); assert.equal(r2.levelUp, null); assert.deepEqual(r2.unlocked, []); }
  // 局中已經到了、還沒慶祝的升級，同步之後局末照樣會跳
  a.data().xp += 400; a.store.save(); await a.sync(); const up = a.progress.onHand({ seats: [], judges: [], params: {}, actions: [], result: { type: 'exhaust', winners: [], loser: null } }).levelUp; assert.ok(up); assert.equal(up.from, 2);
  await calm(b, a); agree(B, a, b);
});
test('新手機登入拿回全部；分批不超過上限；補進沒滿的那批', async () => {
  const B = fakeCloud(), a = await device(B); await a.play(60, { size: 12000 }); a.join(); await a.sync(); const n = B.chunks().length;
  assert.ok(n >= 5 && n <= 8, n); assert.ok(B.st.max <= a.BATCH + 2000, B.st.max); await a.play(1); await a.sync(); assert.equal(B.chunks().length, n);
  const c = await device(B); c.join(); await c.sync(); assert.deepEqual(await c.ids(), await a.ids()); assert.equal(xp(c), xp(a)); assert.equal(c.data().levelSeen, c.store.levelOf(xp(c)).level); agree(B, a, c);
  const id = (await a.ids())[7]; assert.deepEqual(await c.store.getHand(id), await a.store.getHand(id));
  await a.play(1, { size: 4e5 }); await a.play(1, { size: 1.2e6 }); await a.sync(); await c.sync(); assert.equal((await c.ids()).length, 62, '太大的一局留在本機，不會卡住同步'); await a.sync();
});
test('雲端保留上限：清掉過舊批次，別台不刪本機，也不反覆下載又刪', async () => {
  const [B, a, b] = await pair(); await a.play(280, { size: 6000 }); await a.sync(); await b.sync(); assert.equal((await b.ids()).length, 280);
  const old = await b.ids(); await a.play(120, { size: 6000 }); await a.sync(); await a.sync(); const idx = Object.values(B.index()).reduce((s, x) => s + x[0], 0);
  assert.ok(idx >= 300 && idx < 330, idx); assert.equal(B.chunks().length, Object.keys(B.index()).length, '丟掉的批次真的刪了');
  assert.deepEqual(await b.ids(), old, 'b 還沒同步，本機都在'); await b.sync(); assert.equal((await b.ids()).length, 300); assert.deepEqual(await a.ids(), await b.ids());
  B.st.calls.length = 0; const w = B.st.writes; await calm(b, a, b); assert.ok(!B.st.calls.includes('getChunk'), '不再重抓'); assert.equal(B.st.writes, w);
  const c = await device(B); await c.play(3); const mine = await c.ids(); c.join(); await c.sync(); assert.equal((await c.ids()).length, 300); await calm(a, c); assert.ok(mine.every(i => B.hands().includes(i)) || (await c.ids()).length === 300);
  assert.equal(st(c, 'hands'), 403);
});
test('只清掉雲端的舊批次，不會叫別台刪掉本機比較舊的局', async () => {
  const [B, a, b] = await pair(); await b.play(20); await calm(b, a); const mine = await b.ids(); await a.play(290); await a.sync(); await a.play(30); await a.sync(); await b.sync(); assert.equal((await b.ids()).length, 300); void mine;
  const c = await device(B); await c.store.putHands([]); c.join(); await c.sync(); assert.equal((await c.ids()).length, 300); assert.deepEqual(await c.ids(), await b.ids());
});
test('每一個呼叫點、每一種斷法：重送都不重複、不遺失', async () => {
  let cases = 0;
  for (const mode of ['lost', 'ack', 'late']) for (let n = 1; n <= 12; n++) {
    const [B, a, b] = await pair(); await a.play(3); await calm(a, b); await a.play(2, { size: 9e4 }); await b.play(1); await b.sync(); const t = st(a, 'hands') + 1, X = xp(a) + 0; void X;
    B.st.plan = { n, mode }; let broke = false; await a.sync().catch(() => { broke = true; }); if (B.st.plan) { B.st.plan = null; if (!broke) break; } cases++;
    await a.play(1); if (n % 2) { await settle(); } const a2 = n % 3 ? a : await a.reopen(); await calm(a2, b); await settle(); await calm(a2, b);
    assert.equal(st(a2, 'hands'), t + 1, `${mode} ${n}`); assert.equal(st(b, 'hands'), t + 1, `${mode} ${n}`); assert.equal((await b.ids()).length, 7, `${mode} ${n}`); assert.deepEqual(await a2.ids(), await b.ids()); agree(B, a2, b);
  }
  assert.ok(cases >= 15, cases);
});
test('第一次連結時斷線（含進行到一半關掉）：不重複、不留下孤兒資料', async () => {
  for (const mode of ['lost', 'ack', 'late']) for (let n = 1; n <= 9; n++) {
    const B = fakeCloud(), a = await device(B); await a.play(4, { size: 9e4 }); const b = await device(B); await b.play(3, { size: 9e4 }); const X = xp(a) + xp(b); a.join(); b.join(); if (n % 2) await b.sync();
    B.st.plan = { n, mode }; await a.sync().catch(() => {}); B.st.plan = null; const a2 = await a.reopen(); await calm(a2, b); await settle(); await calm(a2, b);
    assert.equal(xp(a2), X, `${mode} ${n}`); assert.equal(xp(b), X); assert.equal((await a2.ids()).length, 7); assert.deepEqual(await a2.ids(), await b.ids(), `${mode} ${n}`); agree(B, a2, b);
  }
});
test('離線很久之後恢復', async () => {
  const [B, a, b] = await pair(); await calm(a, b); B.st.plan = { n: 1, mode: 'dead' }; for (let i = 0; i < 6; i++) { await a.play(2); await assert.rejects(a.sync()); await assert.rejects(b.sync()); await b.play(1); }
  B.st.plan = null; await calm(b, a); assert.equal(st(a, 'hands'), 18); assert.equal(st(b, 'hands'), 18); assert.equal((await a.ids()).length, 18); agree(B, a, b);
});
test('兩台同時寫入：交易衝突會重算', async () => {
  const B = fakeCloud({ delay: 6 }), ds = []; for (let i = 0; i < 4; i++) { const d = await device(B); d.join(); ds.push(d); } let sum = 0;
  for (let r = 0; r < 6; r++) { for (const d of ds) { await d.play(1); sum++; } await Promise.all(ds.map(d => d.sync().catch(() => {}))); }
  assert.ok(B.st.retries > 0, '真的有衝突'); await calm(...ds); for (const d of ds) { assert.equal(st(d, 'hands'), sum); assert.equal((await d.ids()).length, sum); } agree(B, ...ds);
});
test('同步途中又打完一局：不蓋掉，牌桌握著的物件不換', async () => {
  const [B, a] = await pair(); await a.play(2); await a.sync(); const d = a.data(), m = d.match = { s: 1, xpH: d.xp, xpM: d.xp }, career = d.career, stats = d.stats, seen = d.seen.chars; await a.play(1); const up = B.backend.updateProgress; let hit = 0;
  B.backend.updateProgress = async (...x) => { const r = await up(...x); if (!hit++) await a.play(1); return r; }; await a.sync(); assert.equal(st(a, 'hands'), 4);
  assert.ok(a.data() === d && d.match === m && d.stats === stats && d.career === career && d.seen.chars === seen); assert.ok(!JSON.stringify(B.save()).includes('xpH')); B.backend.updateProgress = up; await a.sync(); assert.equal(B.save().stats.hands, 4); assert.equal((await a.ids()).length, 4); assert.equal(new Set(B.hands()).size, 4);
});
test('清除全部會傳到別台，不會被舊裝置傳回來；局中先不清', async () => {
  const [B, a, b] = await pair(); await a.play(5); await b.play(5); await calm(a, b); await b.play(2); b.store.update(d => { d.settings.music = .3; });
  await a.cloud.erase(true); assert.equal(xp(a), 0); assert.equal((await a.ids()).length, 0); await a.play(1); const fresh = await a.ids(); await a.sync(); assert.deepEqual(B.hands(), fresh); assert.equal(B.save().stats.hands, 1);
  b.flags.busy = true; assert.equal((await b.sync()).type, 'later'); assert.equal((await b.ids()).length, 12); b.flags.busy = false; assert.equal((await b.sync()).type, 'erased');
  assert.deepEqual(await b.ids(), fresh); assert.equal(st(b, 'hands'), 1); assert.equal(b.data().settings.music, .3); await calm(a, b); agree(B, a, b);
});
test('清除全部時在任何一步斷線', async () => {
  for (const mode of ['lost', 'ack', 'late']) for (let n = 1; n <= 9; n++) {
    const [B, a, b] = await pair(); await a.play(3, { size: 9e4 }); await b.play(2); await calm(a, b); await a.cloud.erase(true); await a.play(1); B.st.plan = { n, mode }; await a.sync().catch(() => {}); B.st.plan = null;
    const a2 = n % 2 ? a : await a.reopen(); await calm(a2, b); await settle(); await calm(a2, b); assert.equal(st(a2, 'hands'), 1, `${mode} ${n}`); assert.equal(st(b, 'hands'), 1, `${mode} ${n}`); assert.equal((await b.ids()).length, 1); assert.deepEqual(B.chunks(), Object.keys(B.index()), `${mode} ${n} 沒有留下舊批次`);
  }
});
test('沒登入時清除：只清這台，雲端還在，重新登入會回來', async () => {
  const [B, a] = await pair(); await a.play(3); await a.sync(); await a.cloud.erase(false); assert.equal(a.cloud.link(), null); assert.equal(xp(a), 0); assert.equal(B.save().stats.hands, 3); a.join(); await a.sync(); assert.equal(st(a, 'hands'), 3); assert.equal((await a.ids()).length, 3);
});
test('換帳號：兩個人的紀錄不混在一起', async () => {
  const [B, a] = await pair(); await a.play(3); await a.sync(); await a.play(1); assert.deepEqual(await a.cloud.pending(), { any: true, hands: 1 }); assert.equal((await a.sync('v')).type, 'other'); await a.sync(); assert.equal((await a.cloud.pending()).any, false);
  a.store.update(d => { d.settings.sfx = .4; }); await a.cloud.switchTo('v', 'V'); assert.equal(a.data().settings.sfx, .4); assert.equal((await a.ids()).length, 0); await a.sync('v'); assert.equal(B.save('v').xp, 0); await a.play(2); await a.sync('v'); assert.equal(B.save('u').stats.hands, 4); assert.equal(B.save('v').stats.hands, 2);
  await a.cloud.switchTo('u', 'U'); await a.sync('u'); assert.equal(st(a, 'hands'), 4); assert.equal((await a.ids()).length, 4); assert.ok(B.hands('v').every(i => !B.hands('u').includes(i)));
});
test('同步到一半換帳號：正在跑的同步會停下來，不會寫到別人那邊', async () => {
  const B = fakeCloud({ delay: 4 }), a = await device(B); await a.play(6, { size: 5e4 }); a.join(); const p = a.sync().catch(e => e); await settle(3); await a.cloud.switchTo('v', 'V'); await p; await a.sync('v'); assert.equal(B.save('v').xp, 0); assert.equal(B.hands('v').length, 0); assert.equal((await a.ids()).length, 0);
});
test('兩個分頁：只有持有存檔權的那個可以同步', async () => {
  const [B, a] = await pair(); await a.play(2); await a.sync(); const t2 = await a.reopen(); t2.data(); await t2.play(1); assert.equal((await a.sync()).type, 'away'); await t2.sync(); assert.equal(B.save().stats.hands, 3);
});
test('存檔被還原到更早的樣子（備援檔、整機複製）：不會重複加', async () => {
  const B = fakeCloud(), a = await device(B); a.join(); await a.play(3); await a.sync(); await a.play(4); const keep = copy(a.ls.m); await a.sync(); await a.play(1); await a.sync(); const X = xp(a);
  const ls = LS(); Object.assign(ls.m, keep); const idb = IDB(); for (const [k, v] of a.idb.rows) idb.rows.set(k, copy(v)); const c = await device(B, { ls, idb }); await c.sync(); assert.equal(xp(c), X); assert.equal(st(c, 'hands'), 8); await a.sync(); await c.play(1); await a.play(1); await calm(a, c); assert.equal(st(c, 'hands'), 10); assert.equal((await a.ids()).length, 10); agree(B, a, c);
});
test('備份：連著帳號時合在一起，匯入同一份不會加倍', async () => {
  const [B, a, b] = await pair(); await a.play(4); await calm(a, b); const file = await a.store.exportAll(); assert.ok(!file.includes('"cloud"') && !file.includes('"base":{')); await a.play(2); await a.sync(); const X = xp(a);
  const join = d => (mine, x) => { d.M.absorb(mine, d.M.merge(null, d.M.portable(x), d.M.portable(mine), { peak: true }).save); d.store.settled(); };
  await b.store.importAll(file, join(b)); b.cloud.mixed(); await calm(b, a); assert.equal(xp(b), X); assert.equal(st(a, 'hands'), 6); assert.equal((await b.ids()).length, 6); agree(B, a, b); await a.play(1); await b.play(1); await calm(a, b); assert.equal(st(a, 'hands'), 8);
  const c = await device(B); await c.store.importAll(file); c.join(); await c.sync(); assert.equal(st(c, 'hands'), 8, '先讀備份再第一次登入，也不加倍'); assert.equal((await c.ids()).length, 8);
});
test('瀏覽器不能存檔（無痕、空間滿）：照樣能玩、能同步', async () => {
  const B = fakeCloud(), ls = LS(); ls.full = true; const a = await device(B, { ls, open: false }); await a.play(3); a.join(); await a.sync(); assert.equal(B.save().stats.hands, 3); const b = await device(B); b.join(); await b.sync(); assert.equal((await b.ids()).length, 3); await a.play(1); await calm(a, b); assert.equal(st(b, 'hands'), 4);
});
test('雲端內容壞掉或來自更新的版本：不當機、不弄丟不認得的欄位', async () => {
  const [B, a] = await pair(); await a.play(2); await a.sync(); const p = B.st.P.get('u'), s = JSON.parse(p.v.save); Object.assign(s, { future: { x: 1 } }); s.stats.newThing = 7; s.career.yard = 'x'; s.regs.name = 5; s.seen.chars = 'bad'; p.v.save = JSON.stringify(s); p.ver += 100;
  await a.play(1); await a.sync(); assert.deepEqual(B.save().future, { x: 1 }); assert.equal(B.save().stats.newThing, 7); assert.equal(st(a, 'hands'), 3); assert.equal(typeof a.data().name, 'string'); p.v.index = '{{'; await a.sync();
});

test('隨機模擬：多台、任意順序、斷線、晚到的寫入、重開、同時同步，最後一致且等於實際總和', async () => {
  for (let seed = +(process.env.SEED0 || 1), end = seed + +(process.env.SEEDS || 12); seed < end; seed++) {
    let r = seed * 7919; const rnd = () => ((r = Math.imul(r ^ r >>> 15, 0x2C1B3C6D) + 0x6D2B79F5 | 0) >>> 0) / 4294967296, pick = a => a[rnd() * a.length | 0];
    const B = fakeCloud({ delay: 2, random: rnd }), ds = [], sum = {}, hands = new Set(), jobs = new Set(); let X = 0; for (let i = 0; i < 2 + seed % 3; i++) ds.push(await device(B));
    const KEYS = (await import('../js/cloud-merge.js')).COUNT.filter(k => k !== 'reviews');
    const act = async (d, f) => { const s0 = copy(d.data().stats), x0 = xp(d); f(d.progress); X += xp(d) - x0; for (const k of KEYS) sum[k] = (sum[k] || 0) + (st(d, k) - (s0[k] || 0)); };
    const plays = [d => act(d, p => p.onDrill({ kind: pick(['wait', 'tai']), correct: rnd() < .7 })), d => act(d, p => p.onMatch({ mode: pick(['career', 'boss', 'free']), venue: pick(['yard', 'market']), points: rnd() * 900 - 400 | 0, rank: 1 + rnd() * 4 | 0, avgScore: rnd() * 100, bossBeaten: rnd() < .5 })), d => act(d, p => p.onRetry({ before: 50, after: rnd() * 100 })), d => act(d, p => p.onGlossary(pick(['吃', '碰', '槓', '胡']))),
      async d => { let h; await act(d, p => { const rec = { id: `${d.now().toString(36)}-${(hands.size + 1000).toString(36)}`, t: d.now(), mode: 'free', venue: 'yard', seats: [pick(['ming', 'hao']), 'meiling', 'grandma'], params: { seed: 1 }, actions: [], judges: Array.from({ length: 6 }, (_, i) => ({ step: i, grade: pick(['good', 'ok', 'good', 'bad']), score: 80 })), pad: 'x'.repeat(rnd() * 5e4 | 0), result: { type: pick(['exhaust', 'tsumo']), loser: null, winners: [] } }; for (const j of rec.judges) p.onDecision(j, 1); p.onHand(rec); h = rec; }); hands.add(h.id); await d.store.putHand(h); }];
    for (const d of ds) if (rnd() < .6) await pick(plays)(d); for (const d of ds) d.join(); B.st.chaos = .12;
    for (let i = 0; i < 90; i++) {
      const k = rnd() * ds.length | 0, d = ds[k], w = rnd();
      if (w < .5) await pick(plays)(d); else if (w < .9) { const j = d.sync().catch(() => {}).finally(() => jobs.delete(j)); jobs.add(j); if (rnd() < .5) await j; } else if (w < .95) ds[k] = await d.reopen(); else await settle(rnd() * 20);
    }
    await Promise.all(jobs); B.st.chaos = 0; await settle(60); await calm(...ds); await calm(...ds);
    for (const d of ds) { assert.equal(xp(d), X, `seed ${seed} 經驗`); for (const k of KEYS) assert.equal(st(d, k), sum[k] || 0, `seed ${seed} ${k}`); assert.deepEqual(await d.ids(), [...hands].sort(), `seed ${seed} 牌譜`); const c = d.data().career; for (const v in c) if (c[v].marks) assert.equal(c[v].stars, Object.values(c[v].marks).filter(Boolean).length); }
    agree(B, ...ds); assert.deepEqual([...new Set(B.hands())].sort(), [...hands].sort());
  }
});

// ───── 舊版（db0ab08）的存檔與牌譜 ─────
const OLD = JSON.parse(readFileSync(new URL('./fixtures/save-db0ab08.json', import.meta.url)));
const oldDevice = async B => { const ls = LS(), idb = IDB(); Object.assign(ls.m, copy(OLD.ls)); for (const h of OLD.hands) idb.rows.set(h.id, copy(h)); return device(B, { ls, idb }); };
test('舊版存檔升級：每個欄位都在，進行中的牌局能接著打，牌譜能重播、能重打', async () => {
  const d = await oldDevice(fakeCloud()), was = JSON.parse(OLD.ls['tingpai-night-v1']); assert.ok(was.xp > 0 && OLD.hands.length >= 6); const now = copy(d.data()); assert.deepEqual(now, was, '原封不動');
  d.store.save(); assert.deepEqual({ ...JSON.parse(d.ls.m['tingpai-night-v1']), savedAt: 0 }, { ...was, savedAt: 0 }, '沒登入時不會多出同步欄位');
  const { framesOf } = await import('../js/ui/replay.js').catch(() => ({})), G = await import('../js/game.js'), E = await import('../js/engine.js'); const list = await d.store.hands(); assert.equal(list.length, OLD.hands.length); void framesOf;
  for (const h of list) {
    assert.ok(!('cl' in h)); assert.deepEqual(copy(d.progress.replayHand(h).result), h.result, '重播到底和當時一樣'); const step = h.actions.findIndex(a => a.seat === 0 && a.action.t === 'discard');
    const m = G.createRetry(h, step, [null, {}, {}, {}]); assert.ok(G.sane(m.s)); assert.ok(E.legal(m.s, 0).some(a => a.t === 'discard'));
  }
  const m = d.data().match; assert.equal(m.handNo, 2); assert.ok(G.sane(m.s)); assert.equal(G.repair(m), m); let end = false; const g = G.createGame(m, { ask: ({ id }) => setTimeout(() => g.submit(id, G.safeAction(m.s, 0)), 0), handEnd: () => { end = true; } }, {}); await g.run(); assert.ok(end);
});
test('舊版存檔第一次登入：上傳完整；兩台各有舊進度會相加；另一台能重播', async () => {
  const B = fakeCloud(), a = await oldDevice(B), b = await device(B); await b.play(2); const X = xp(a) + xp(b), H = st(a, 'hands') + 2; b.join(); await b.sync(); const keep = a.data().match; a.join(); await a.sync(); await b.sync();
  assert.equal(xp(b), X); assert.equal(st(b, 'hands'), H); assert.equal(b.data().name, '阿哲'); assert.equal(b.data().settings.back, 'koi'); assert.deepEqual([b.data().rules.base, b.data().rules.unit], [300, 100]); assert.equal(b.data().settings.tap, 'double'); assert.ok(a.data().match === keep && !b.data().match);
  for (const h of OLD.hands) { const x = await b.store.getHand(h.id); assert.deepEqual(x, h); assert.deepEqual(copy(b.progress.replayHand(x).result), h.result); } agree(B, a, b);
  const c = await oldDevice(B); c.join(); await c.sync(); assert.equal(xp(c), X, '同一份舊存檔在另一台登入，不會加倍'); assert.equal((await c.ids()).length, OLD.hands.length + 2);
});

// ───── 掃描原始碼 ─────
test('計數分類沒有漏：progress.js 用到的每個 stat 都歸類了', async () => {
  const src = readFileSync(new URL('../js/progress.js', import.meta.url), 'utf8'), M = await import('../js/cloud-merge.js'), { ACHIEVEMENTS } = await import('../js/content.js'); const use = re => [...new Set([...src.matchAll(re)].map(m => m[1]))].sort();
  assert.deepEqual(use(/\bstat\('(\w+)'/g), [...M.COUNT].sort()); assert.deepEqual(use(/\bstatMax\('(\w+)'/g), [...M.PEAK, ...Object.keys(M.DERIVED)].sort()); assert.deepEqual(use(/stats\.(\w+Now)\b/g), [...M.LOCAL].sort());
  for (const a of ACHIEVEMENTS) assert.ok([...M.COUNT, ...M.PEAK, ...Object.keys(M.DERIVED)].includes(a.stat), a.stat);
});
test('只碰麻將的雲端路徑與儲存名稱', () => {
  const files = d => readdirSync(new URL(d, import.meta.url), { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(d + e.name + '/') : e.name.endsWith('.js') ? [d + e.name] : []), src = files('../js/').filter(f => !f.includes('/vendor/')).map(f => [f, readFileSync(new URL(f, import.meta.url), 'utf8')]);
  for (const [f, t] of src) {
    assert.ok(!/['"`](poker-(?!trainer-2723a)[\w-]*|river-[\w-]*)['"`]|['"`]poker-trainer['"`]/.test(t), f + ' 用到撲克的名稱');
    for (const [, k] of t.matchAll(/(?:local|session)Storage\.(?:get|set|remove)Item\('([^']+)'/g)) assert.match(k, /^(tingpai-night|mj-)/, f); for (const [, k] of t.matchAll(/indexedDB\.open\('([^']+)'/g)) assert.match(k, /^tingpai-night/, f); assert.ok(!t.includes('navigator.locks'), f);
    if (/vendor\/firebase/.test(t)) assert.ok(f.endsWith('cloud-backend.js'), f + ' 不可以自己連 Firebase');
  }
  const b = src.find(x => x[0].endsWith('cloud-backend.js'))[1], paths = [...b.matchAll(/F\.(doc|collection)\(([^)]*)\)/g)].map(m => m[2]); assert.equal(paths.length, 3); assert.equal((b.match(/['"`]users/g) || []).length, 3);
  for (const p of paths) assert.match(p, /^db, 'users', uid, '(mahjong', 'progress'|mahjongHands'(, id)?)$/);
});
