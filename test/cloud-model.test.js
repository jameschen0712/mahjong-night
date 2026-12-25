// 雲端同步的獨立模型檢查：真實總和由這裡自己的帳本算，不看 cloud.js 的中間狀態。
// 假雲端比照 Firestore：每台有自己的登入身分、只能碰自己的、不收 undefined、1MB 上限、寫入要通過版本檢查、斷線可能很晚才寫進去、額度與權限會被拒。
import test from 'node:test'; import assert from 'node:assert/strict';
import { device, copy, LS, IDB, settle } from './lib/devices.mjs';

const fail = code => Object.assign(new Error(code), { code });
function rules(v, at = '') { if (v === undefined || typeof v === 'number' && !Number.isFinite(v)) throw fail('invalid-argument ' + at); if (v && typeof v === 'object') for (const k in v) rules(v[k], at + '.' + k); }
function Cloud(rnd = Math.random) {
  const D = new Map(), C = { D, reads: 0, writes: 0, calls: 0, bad: [], chaos: 0, deny: '', noWrite: '', late: 30, ver: 0, delay: 2 };
  const nap = ms => new Promise(r => ms ? setTimeout(r, ms) : setImmediate(r));
  const put = (path, v, ver) => { if (ver !== undefined && (D.get(path)?.ver || 0) !== ver) return false; if (v === null) D.delete(path); else D.set(path, { v: copy(v), ver: ++C.ver }); C.writes++; return true; };
  C.backend = me => {   // me.uid＝這台現在登入的人
    const net = async (path, write) => {
      C.calls++; const kind = rnd() < C.chaos ? ['lost', 'ack', 'late'][rnd() * 3 | 0] : ''; await nap(rnd() * C.delay | 0);
      if (kind === 'lost' || me.offline) throw fail('unavailable'); if (C.deny) throw fail(C.deny); if (write && C.noWrite) throw fail(C.noWrite);
      const u = path.split('/')[1]; if (u !== me.uid) throw fail('permission-denied'); if (!/^users\/\w+\/(mahjong\/progress|mahjongHands\/[\w-]*)$/.test(path)) { C.bad.push(path); throw fail('permission-denied'); }
      if (kind === 'late' && write) { setTimeout(write, rnd() * C.late); throw fail('unavailable'); }
      const r = write?.(); if (kind) throw fail('unavailable'); await nap(rnd() * C.delay | 0); return r;
    };
    const P = u => `users/${u}/mahjong/progress`, H = (u, i) => `users/${u}/mahjongHands/${i}`, get = async p => { await net(p); C.reads++; const x = D.get(p); return x ? copy(x.v) : null; };
    const tx = async (p, f) => { for (let i = 0; i < 5; i++) { const v = D.get(p)?.ver || 0, next = f(await get(p)); if (!next) return next; rules(next); if (Buffer.byteLength(JSON.stringify(next)) > 1048000) throw fail('invalid-argument size'); if (await net(p, () => put(p, next, v))) return next; } throw fail('aborted'); };
    return { getProgress: u => get(P(u)), updateProgress: (u, f) => tx(P(u), f), getChunk: (u, i) => get(H(u, i)), putChunk: (u, i, d) => tx(H(u, i), () => d), dropChunk: (u, i) => net(H(u, i), () => put(H(u, i), null)),
      async sweep(u, bad) { await net(H(u, '')); for (const [k, x] of [...D]) if (k.startsWith(H(u, ''))) { C.reads++; if (bad(copy(x.v))) await net(k, () => put(k, null)); } } };
  };
  C.doc = u => D.get(`users/${u}/mahjong/progress`)?.v; C.save = u => C.doc(u) && JSON.parse(C.doc(u).save);
  C.batches = u => [...D].filter(([k]) => k.startsWith(`users/${u}/mahjongHands/`)); C.ids = u => { const idx = JSON.parse(C.doc(u)?.index || '{}'); return C.batches(u).filter(([k]) => k.split('/')[3] in idx).flatMap(([, x]) => JSON.parse(x.v.data)).map(h => h.id); };
  C.cost = async f => { const r = C.reads, w = C.writes; await f(); return [C.reads - r, C.writes - w]; };
  return C;
}
async function dev(C, uid = 'u', o = {}) { const me = { uid, offline: false }, clock = o.clock || { ms: 0 }, d = await device({ backend: C.backend(me) }, { ...o, clock }); return Object.assign(wrap(d), { me, clock }); }
function wrap(d) { const re = d.reopen; d.restart = async () => Object.assign(wrap(await re()), { me: d.me, clock: d.clock }); return d; }
const swap = async (d, uid) => { d.me.uid = uid; await d.cloud.switchTo(uid, uid.toUpperCase()); };
let serial = 0;
/** 打一局：編號帶著主人，混到別人帳號一眼就看得出來 */
async function hand(d, L, owner = d.me.uid, pad = 0) {
  const id = `${d.now().toString(36)}-${owner}${(++serial).toString(36)}`, x0 = d.data().xp;
  const h = { id, t: d.now(), mode: 'free', venue: 'yard', seats: ['ming', 'meiling', 'hao'], params: { seed: serial }, actions: [], judges: [{ step: 1, grade: 'good', score: 100 }], points: [0, 0, 0, 0], ...(pad && { pad: 'x'.repeat(pad) }), result: { type: 'exhaust', loser: null, winners: [] } };
  d.progress.onDecision(h.judges[0], 1); d.progress.onHand(h); if (L) { L.xp += d.data().xp - x0; L.hands++; L.ids.add(id); } await d.store.putHand(h); return id;
}
const drill = (d, L, ok = true) => { const x0 = d.data().xp; d.progress.onDrill({ kind: 'tai', correct: ok }); if (L) { L.xp += d.data().xp - x0; L.drills++; if (ok) L.right++; } };
const book = () => ({ xp: 0, hands: 0, drills: 0, right: 0, ids: new Set() });
const calm = async (...ds) => { for (let i = 0; i < 4; i++) for (const d of ds) await d.sync(d.me.uid); };
const check = async (d, L, why) => { const x = d.data(); assert.deepEqual({ xp: x.xp, hands: x.stats.hands || 0, drills: x.drills?.tai?.n || 0, right: x.drills?.tai?.ok || 0 }, { xp: L.xp, hands: L.hands, drills: L.drills, right: L.right }, why); assert.deepEqual(await d.ids(), [...L.ids].sort(), why + ' 牌譜'); };

test('模型：2–4 台、兩個帳號、任意順序與斷線、清除、換帳號、重開、時鐘不準', async () => {
  for (let seed = +(process.env.SEED0 || 1), end = seed + +(process.env.SEEDS || 25); seed < end; seed++) {
    let r = seed * 7919 + 13; const rnd = () => ((r = Math.imul(r ^ r >>> 15, 0x2C1B3C6D) + 0x6D2B79F5 | 0) >>> 0) / 4294967296;
    const C = Cloud(rnd), ds = [], book0 = { u: book(), v: book() }, jobs = new Set(); C.late = 40;
    for (let i = 0; i < 2 + seed % 3; i++) { const d = await dev(C, 'u', { clock: { ms: Math.round((rnd() * 12 - 6) * 36e5) } }); d.L = book0.u; if (rnd() < .5) await hand(d, d.L); d.join(); ds.push(d); }
    await calm(...ds); C.chaos = .13; const quiet = async () => { await Promise.all(jobs); C.chaos = 0; for (const d of ds) d.me.offline = false; await settle(70); await calm(...ds); };
    for (let i = 0; i < 110; i++) {
      const k = rnd() * ds.length | 0, d = ds[k], w = rnd();
      if (w < .3) await hand(d, d.L, d.me.uid, rnd() < .3 ? 5e4 : 0); else if (w < .5) drill(d, d.L, rnd() < .7);
      else if (w < .85) { const j = d.sync(d.me.uid).catch(e => { assert.match(String(e.code || e.message), /unavailable|aborted|again|permission/, e.stack); }).finally(() => jobs.delete(j)); jobs.add(j); if (rnd() < .4) await j; }
      else if (w < .9) ds[k] = Object.assign(await d.restart(), { L: d.L }); else if (w < .93) d.me.offline = !d.me.offline; else if (w < .96) d.clock.ms += Math.round((rnd() * 4 - 2) * 36e5);
      else if (w < .98) { await quiet(); const u = d.me.uid, L = book0[u] = book(); await d.cloud.erase(true); for (const o of ds) if (o.me.uid === u && o !== d) o.old = true; d.L = L; await hand(d, L); C.chaos = .13; await d.sync(u).catch(() => {}); await quiet(); for (const o of ds) if (o.me.uid === u) o.L = L; C.chaos = .13; }
      else { await quiet(); const to = d.me.uid === 'u' ? 'v' : 'u'; await swap(d, to); d.L = book0[to]; await d.sync(to); C.chaos = .13; }
      for (const u of 'uv') assert.ok(C.batches(u).every(([, x]) => JSON.parse(x.v.data).every(h => h.id.split('-')[1][0] === u)), `seed ${seed} ${i} 牌譜進了別人的帳號`);
    }
    await quiet(); await calm(...ds); for (const d of ds) await check(d, book0[d.me.uid], `seed ${seed} ${d.name}`); assert.deepEqual(C.bad, []);
    for (const u of 'uv') if (C.doc(u)) { assert.equal(C.save(u).xp, book0[u].xp, `seed ${seed} 雲端 ${u}`); assert.deepEqual([...new Set(C.ids(u))].sort(), [...book0[u].ids].sort()); assert.equal(C.batches(u).length, Object.keys(JSON.parse(C.doc(u).index)).length, `seed ${seed} 沒有孤兒批次`); }
    const idle = await C.cost(async () => { for (const d of ds) await d.sync(d.me.uid); }); assert.deepEqual(idle, [ds.length, 0], `seed ${seed} 沒事時每次同步只讀一次、不寫`);
  }
});
test('雲端文件整份不見：重新上傳，其他裝置沒上傳的不會跟著被清掉', async () => {
  const C = Cloud(), L = book(), a = await dev(C), b = await dev(C); a.join(); b.join(); await hand(a, L); await hand(b, L); await calm(a, b);
  await hand(b, L); C.D.delete('users/u/mahjong/progress'); await a.sync(); await calm(b, a); await check(a, L, 'a'); await check(b, L, 'b');
  C.D.clear(); await hand(a, L); await calm(b, a); await check(a, L, 'a2'); await check(b, L, 'b2'); const c = await dev(C); c.join(); await c.sync(); await check(c, L, 'c');
});
test('雲端文件變成空的或缺欄位：不當成「清除全部」，也不會一直失敗', async () => {
  for (const junk of [{}, { gen: null }, { gen: 5, save: 7 }, { gen: '' }]) {
    const C = Cloud(), L = book(), a = await dev(C), b = await dev(C); a.join(); b.join(); await hand(a, L); await calm(a, b); await hand(a, L); C.D.set('users/u/mahjong/progress', { v: junk, ver: ++C.ver + 1000 }); await calm(a, b); await check(a, L, 'a ' + JSON.stringify(junk)); await check(b, L, 'b');
  }
});
test('雲端內容亂掉：同步照常、不污染程式、數字型別正確', async () => {
  const C = Cloud(), L = book(), a = await dev(C); a.join(); await hand(a, L); await a.sync(); const p = C.D.get('users/u/mahjong/progress');
  const evil = '{"v":1,"xp":1e999,"stats":{"__proto__":{"x":1},"wins":"9","hands":-5},"career":{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"yard":{"marks":7,"plays":"a","best":{}}},"seen":{"terms":[1,"<img src=x onerror=alert(1)>"],"__proto__":["a"]},"drills":{"__proto__":{"n":1},"tai":{"n":"x"}},"achievements":{"x":"y"},"flags":{"__proto__":1},"regs":{"drill.__proto__":[3,4],"owed.__proto__":true,"drill.tai":[1e9,-7],"stake":[-1,1e300],"title":-3,"back":"<b>"},"at":{"stake":9e15,"title":9e15,"back":9e15,"drill.tai":9e15}}';
  p.v.save = evil; p.v.index = '{"a":5,"b":[1],"c":["x",null,{}],"__proto__":[1,2,3],"../data/progress":[1,2,3],"d":[1,1,1]}'; p.v.marks = '[1]'; p.v.trash = '{"x/y":1,"../../data/progress":1}'; p.ver = ++C.ver;
  await hand(a, L); await a.sync(); await a.sync(); a.data().rules.base = 0; a.store.save(); await a.sync(); await a.sync(); assert.deepEqual(await C.cost(() => a.sync()), [1, 0], '不會每次都寫'); a.data().rules.base = 100; assert.equal({}.polluted, undefined); assert.equal({}.lv, undefined); assert.equal({}.bossOwed, undefined); assert.deepEqual(C.bad, []);
  const d = a.data(); assert.ok(Number.isFinite(d.xp) && d.stats.hands >= 2 && d.drills.tai.lv <= 5 && d.rules.base > 0 && d.rules.unit < 1e6 && d.settings.title >= 0, JSON.stringify([d.rules, d.settings, d.drills]));
});
test('雲端內容隨機壞掉：不會丟例外，再同步兩次就安靜，自己的紀錄不變少', async () => {
  let r = 77; const rnd = () => ((r = Math.imul(r ^ r >>> 15, 0x2C1B3C6D) + 0x6D2B79F5 | 0) >>> 0) / 4294967296, junk = [null, -1, 1e300, 0.5, '', 'x', '<b>', true, [], {}, [null], { a: 1 }, [1, 'b'], '__proto__'];
  const smash = o => { const ks = Object.keys(o); if (!ks.length) return; const k = ks[rnd() * ks.length | 0]; if (o[k] && typeof o[k] === 'object' && rnd() < .75) return smash(o[k]); if (rnd() < .3) delete o[k]; else o[rnd() < .2 ? 'toString' : k] = junk[rnd() * junk.length | 0]; };
  const C = Cloud(), L = book(), a = await dev(C); C.delay = 0; a.join(); for (let i = 0; i < 3; i++) await hand(a, L); a.progress.onMatch({ mode: 'career', venue: 'yard', points: 5, rank: 1, avgScore: 90 }); L.xp = a.data().xp; await a.sync();
  for (let i = 0; i < 300; i++) {
    const p = C.D.get('users/u/mahjong/progress'), k = ['save', 'save', 'index', 'marks', 'trash'][rnd() * 5 | 0], o = JSON.parse(p.v[k]); for (let j = 0; j < 3; j++) smash(o); p.v[k] = rnd() < .05 ? p.v[k].slice(3) : JSON.stringify(o); p.ver = ++C.ver; if (rnd() < .1) for (const [, x] of C.batches('u')) x.v.data = '[{"id":"q","params":{},"actions":[]},null,3';
    const was = p.v[k]; await hand(a, L); await a.sync().catch(e => { throw new Error(`${i} ${k} ${was} ${e.stack}`); }); await a.sync(); await a.sync(); assert.deepEqual(await C.cost(() => a.sync()), [1, 0], `${i} ${k} ${was}`); const d = a.data(); assert.ok(d.xp >= L.xp && d.stats.hands >= L.hands, `${i} ${k} ${d.xp} ${L.xp} ${was}`); assert.equal({}.a, undefined);
    const { cloud: _, ...rest } = d; JSON.stringify(rest); for (const x of Object.values(d.stats)) assert.ok(Number.isFinite(x));
  }
  assert.deepEqual(C.bad, []);
});
test('兩台都在離線時清除：後連上的那台不會把前一台清除後的新紀錄再清一次', async () => {
  const C = Cloud(), a = await dev(C), b = await dev(C); a.join(); b.join(); await hand(a); await calm(a, b); const L = book();
  await b.cloud.erase(true); await hand(b, L); await a.cloud.erase(true); await hand(a, L); await a.sync(); await calm(b, a); await check(a, L, 'a'); await check(b, L, 'b');
});
test('慢好幾小時的手機按清除：舊批次照樣刪乾淨', async () => {
  const C = Cloud(), a = await dev(C), b = await dev(C, 'u', { clock: { ms: -5 * 36e5 } }); a.join(); b.join(); await hand(a); await calm(a, b);
  C.D.set('users/u/mahjongHands/orphan', { v: { gen: C.doc('u').gen, n: 0, data: '[]' }, ver: ++C.ver }); await b.cloud.erase(true); await b.sync(); await calm(a, b); assert.equal(C.batches('u').length, 0);
});
test('IndexedDB 暫時連不上時換帳號、清除：下次連上也不會把前一個人的牌譜帶過去', async () => {
  for (const how of ['switch', 'erase']) {
    const C = Cloud(), idb = IDB(), ls = LS(); let a = await dev(C, 'u', { idb, ls }); a.join(); for (let i = 0; i < 3; i++) await hand(a); await a.sync();
    idb.down = true; a = await a.restart(); assert.equal((await a.ids()).length, 0);
    if (how === 'switch') await swap(a, 'v'); else { await a.cloud.erase(false); a.me.uid = 'v'; a.cloud.join('v', 'V'); }
    await a.sync('v'); idb.down = false; a = await a.restart(); await a.sync('v'); await a.sync('v'); assert.deepEqual(await a.ids(), [], how); assert.deepEqual(C.ids('v'), [], how); assert.equal(C.ids('u').length, 3);
  }
});
test('IndexedDB 暫時連不上：恢復後不會把牌譜整批重傳，也不會漏拿別台的', async () => {
  const C = Cloud(), L = book(), idb = IDB(); let a = await dev(C, 'u', { idb }); const b = await dev(C); a.join(); b.join(); for (let i = 0; i < 5; i++) await hand(a, L); await calm(a, b);
  idb.down = true; await hand(a, L); await a.sync().catch(e => assert.equal(e.code, 'idb')); idb.down = false; await a.sync(); await settle(); idb.down = true; a = await a.restart(); await hand(b, L); await b.sync(); await a.sync(); drill(a, L); await a.sync(); idb.down = false; a = await a.restart(); await calm(a, b);
  await check(a, L, 'a'); await check(b, L, 'b'); assert.equal(C.ids('u').length, 7, '雲端沒有重複的牌譜');
});
test('讀舊備份時剛好有同步卡在半路：不會加兩次', async () => {
  const C = Cloud(), L = book(), a = await dev(C), b = await dev(C); a.join(); b.join(); for (let i = 0; i < 5; i++) await hand(a, L); await calm(a, b); const file = await a.store.exportAll(); await swap(b, 'v'); await b.sync('v'); await swap(b, 'u'); await b.sync();
  const c = await dev(C); c.join(); C.delay = 12; const p = c.sync().catch(() => {}); await settle(9);
  await c.cloud.restore(file); await p; await settle(60); await c.sync(); assert.equal(c.data().xp, L.xp); assert.equal(C.save('u').xp, L.xp); await calm(a, c); await check(a, L, 'a');
});
test('別人給的備份檔、壞掉的牌譜：夾帶的程式碼不會留下來', async () => {
  const C = Cloud(), a = await dev(C); await hand(a); const f = JSON.parse(await a.store.exportAll()), X = '<img src=x onerror=alert(1)>'; f.data.settings.back = X; f.hands = [{ ...f.hands[0], id: 'zz-1', seats: [X], judges: [null, { why: X }], t: X, result: { type: X, winners: [{ tai: X }] } }, { ...f.hands[0], id: '"><b>' }, { ...f.hands[0], id: '~save' }];
  await a.store.importAll(JSON.stringify(f)); assert.ok(!/[<>]/.test(JSON.stringify([a.data(), await a.store.hands()]))); assert.ok(!(await a.ids()).some(i => i === '~save' || i.includes('"'))); const h = await a.store.getHand('zz-1'); assert.equal(h.t, 0); assert.equal(h.judges.length, 1);
  a.join(); await a.sync(); const p = C.batches('u')[0][1]; p.v.data = JSON.stringify([{ ...f.hands[0], id: 'zz-2' }]); const b = await dev(C); b.join(); await b.sync(); assert.ok(!/[<>]/.test(JSON.stringify(await b.store.hands()))); assert.equal((await b.ids()).length, 1); assert.deepEqual(await C.cost(async () => { await b.sync(); await b.sync(); }), [2, 0]);
});
test('讀很舊的備份：不倒退、不加倍；備份裡已經被雲端修剪的局不會一直重傳', async () => {
  const C = Cloud(), L = book(), a = await dev(C), b = await dev(C); a.join(); b.join(); for (let i = 0; i < 4; i++) await hand(a, L); await calm(a, b); const file = await a.store.exportAll(); for (let i = 0; i < 3; i++) await hand(b, L); await calm(b, a);
  await b.cloud.restore(file); await calm(b, a); await check(a, L, 'a'); await check(b, L, 'b'); assert.deepEqual(await C.cost(() => calm(a, b)), [8, 0]);
});
test('超過保留上限、批次剛好滿、時鐘快慢不同：收斂、不反覆重傳', async () => {
  const C = Cloud(), a = await dev(C, 'u', { clock: { ms: 3 * 36e5 } }), b = await dev(C, 'u', { clock: { ms: -4 * 36e5 } }); a.join(); b.join(); C.delay = 0;
  for (let i = 0; i < 250; i++) await hand(a, null, 'u', 2e3 + i % 7); await calm(a, b); for (let i = 0; i < 90; i++) await hand(b, null, 'u', 2e3); await calm(a, b); for (let i = 0; i < 90; i++) await hand(a, null, 'u', 2e3); await calm(a, b);
  assert.deepEqual(await a.ids(), await b.ids()); assert.equal((await a.ids()).length, 300); assert.equal(a.data().stats.hands, 430); const n = C.ids('u'); assert.equal(new Set(n).size, n.length); assert.ok(n.length >= 300 && n.length < 400, n.length); assert.deepEqual(await C.cost(() => calm(a, b)), [8, 0]);
  // 剛好等於一批的上限，再多一個位元組就換新的一批
  const { BATCH } = a, C2 = Cloud(), c = await dev(C2); c.join(); const id = await hand(c), len = Buffer.byteLength(JSON.stringify(await c.store.getHand(id))) + 1; await c.store.clearHands();
  await hand(c); const one = await c.store.getHand((await c.ids())[0]); void one; await c.sync(); for (const extra of [BATCH - 2 - len * 2 - 40, 1, 200]) { await hand(c, null, 'u', Math.max(1, extra)); await c.sync(); } assert.ok(C2.batches('u').every(([, x]) => Buffer.byteLength(x.v.data) <= BATCH)); assert.equal(new Set(C2.ids('u')).size, 4); assert.deepEqual(await C2.cost(() => c.sync()), [1, 0]);
});
test('額度用完、權限被拒：不寫、不遺失，恢復後補上', async () => {
  for (const [k, code] of [['deny', 'resource-exhausted'], ['noWrite', 'resource-exhausted'], ['deny', 'permission-denied'], ['noWrite', 'permission-denied']]) {
    const C = Cloud(), L = book(), a = await dev(C), b = await dev(C); a.join(); b.join(); await hand(a, L); await calm(a, b); C[k] = code;
    for (let i = 0; i < 6; i++) { await hand(a, L); drill(b, L); const n = C.calls; await assert.rejects(a.sync(), e => e.code === code); await assert.rejects(b.sync(), e => e.code === code); assert.ok(C.calls - n <= 8, '一次同步不會自己重試不停'); }
    C[k] = ''; await calm(a, b); await check(a, L, 'a'); await check(b, L, 'b');
  }
});
test('每種情境的讀寫次數', async t => {
  const C = Cloud(), a = await dev(C), b = await dev(C); const say = async (n, f, max) => { const c = await C.cost(f); t.diagnostic(`${n}：讀 ${c[0]} 寫 ${c[1]}`); assert.ok(c[0] <= max[0] && c[1] <= max[1], `${n} ${c}`); };
  await hand(a); a.join(); b.join(); await say('第一次登入（有一局）', () => a.sync(), [3, 2]); await say('第二台登入', () => b.sync(), [4, 1]); await say('沒有變化', () => a.sync(), [1, 0]);
  await hand(a); await say('打完一局', () => a.sync(), [3, 2]); await say('另一台收一局', () => b.sync(), [2, 0]); drill(a); await say('只有進度變', () => a.sync(), [2, 1]); await a.cloud.erase(true); await say('清除全部', () => a.sync(), [6, 4]); await say('別台跟著清空', () => b.sync(), [3, 0]);
  const C2 = Cloud(), big = await dev(C2), c = await dev(C2); C2.delay = 0; for (let i = 0; i < 300; i++) await hand(big, null, 'u', 12000); big.join(); c.join(); const cost = async (n, f, max) => { const x = await C2.cost(f); t.diagnostic(`${n}：讀 ${x[0]} 寫 ${x[1]}`); assert.ok(x[0] <= max && x[1] <= max, `${n} ${x}`); };
  await cost('老玩家第一次登入（300 局、每局 12KB）', () => big.sync(), 40); await cost('新手機拿回 300 局', () => c.sync(), 40); await cost('滿了之後打 30 局、每局同步', async () => { for (let i = 0; i < 30; i++) { await hand(big, null, 'u', 12000); await big.sync(); } }, 100);
});
