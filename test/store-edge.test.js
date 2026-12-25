// 存檔的極端情況：空間滿、手機時間調過、存檔壞掉、牌譜被瀏覽器清掉。瀏覽器裡的完整流程在 tools/e2e/upgrade.py。
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { device, fakeCloud, LS, IDB } from './lib/devices.mjs';
const KEY = 'tingpai-night-v1';
test('空間全滿：不會誤判成被別的分頁接手', async () => {
  const ls = LS(), set = ls.setItem; ls.m[KEY + '-tab'] = 'old'; ls.setItem = function (k, v) { if (k in this.m ? String(v).length > this.m[k].length : k !== KEY + '-tab') throw new Error('full'); set.call(this, k, v); };
  const d = await device(fakeCloud(), { ls }); d.data(); assert.ok(d.store.owns()); assert.notEqual(ls.m[KEY + '-tab'], 'old');
});
test('存檔時間只會往前：時間調回去後，備援檔不會蓋掉新的進度', async () => {
  const c = fakeCloud(), ls = LS(), idb = IDB(), far = Date.now() + 1e10; ls.m[KEY] = JSON.stringify({ xp: 500, savedAt: far });
  idb.rows.set('~save', { id: '~save', t: 0, data: JSON.stringify({ xp: 1, savedAt: far - 1 }) });
  let d = await device(c, { ls, idb }); d.store.update(x => { x.xp += 10; }); d = await d.reopen(); assert.equal(d.data().xp, 510);
  d.store.wipe(); d.store.save(); assert.ok(JSON.parse(ls.m[KEY]).savedAt > far);
});
test('存檔壞掉：退回最近一局打完的備份', async () => {
  let d = await device(fakeCloud()); await d.play(3); const xp = d.data().xp; d.ls.m[KEY] = d.ls.m[KEY].slice(0, 80); d = await d.reopen(); assert.equal(d.data().xp, xp); assert.equal(d.data().stats.hands, 3);
});
test('牌譜被瀏覽器清掉：連著帳號就從雲端拿回來，進度不重複加', async () => {
  const c = fakeCloud(); let d = await device(c); await d.play(5); d.join(); await d.sync(); const ids = await d.ids(), xp = d.data().xp;
  d.idb.rows.clear(); d = await d.reopen(); await d.sync(); assert.deepEqual(await d.ids(), ids); assert.equal(d.data().xp, xp); await d.play(1); await d.sync(); await d.sync(); assert.equal((await d.ids()).length, 6);
});
test('滿 300 局而手機時間停在很久以前：剛打完的那局留著', async () => {
  const idb = IDB(); for (let i = 0; i < 300; i++) idb.rows.set(`zz${1000 + i}`, { id: `zz${1000 + i}`, t: i, params: {}, actions: [] });
  const d = await device(fakeCloud(), { idb }), [id] = await d.play(1); assert.ok((await d.ids()).includes(id)); assert.ok(await d.store.getHand(id));
});
