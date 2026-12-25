// 存檔（單一真相）：小資料放 localStorage，牌譜放 IndexedDB；兩者失敗時退回記憶體，不丟錯。
const KEY = 'tingpai-night-v1';
export const DEFAULTS = {
  v: 1, name: '你', tutorialDone: false, xp: 0, combo: 0,
  settings: { music: 0.6, sfx: 0.9, speed: 1, tap: 'double', rows: 2, hints: true, danger: false, coach: true, back: 'jade', skin: 'auto', title: 0, reduced: false },
  rules: { base: 100, unit: 20, multiRon: true, kongUpper: true, flowerWin: true, flowerBloom: true },
  career: {},      // {venueId:{stars, bossBeaten, bossLost, best, storyBefore, storyBoss, storyAfter}}
  stats: {},       // 成就 stat 計數，見 content.js 檔頭
  achievements: {}, // {id: 時間}
  seen: { chars: [], terms: [], drills: [], bosses: [] },
  free: { seats: null, hands: 4 },
  match: null,     // 進行中的牌局（可續玩）
};
// 牌譜只留最近 MAX_HANDS 局（一局約 10–20KB），手機容量不會一直長大。
export const MAX_HANDS = 300;
const BAK = KEY + '-bak', SPARE = '~save';   // BAK：上次開啟或打完一局時的備份；SPARE：localStorage 寫不進去時改存 IndexedDB
// 同時開兩個分頁時只有最新的那個能存檔：開啟時把自己的代號寫進 OWNER，代號被換掉就停手（見 onLost）
const WIPE = KEY + '-wipe';   // 要清牌譜但 IndexedDB 剛好連不上：先記著，下次連上就清，不然會混進下一個帳號
const OWNER = KEY + '-tab', ME = Math.random().toString(36).slice(2) + Date.now().toString(36);
let lost = false, claimed = false, lostFn = null;
function claim() { if (claimed) return; claimed = true; try { localStorage.setItem(OWNER, ME); } catch { try { localStorage.removeItem(OWNER); localStorage.setItem(OWNER, ME); } catch { /* 被禁用或全滿：無法判斷，就當作只有一個分頁；舊代號一定要拿掉，不然會以為自己被接手 */ } } }
/** 這個分頁還有存檔權嗎 */
export function owns() {
  if (lost || !claimed) return !lost;
  let o = null; try { o = localStorage.getItem(OWNER); } catch { /* 被禁用 */ }
  if (o && o !== ME) { lost = true; lostFn?.(); }
  return !lost;
}
/** 被較新的分頁接手時呼叫一次 */
export function onLost(fn) { lostFn = fn; try { addEventListener('storage', e => { if (e.key === OWNER || e.key === null) owns(); }); document.addEventListener('visibilitychange', owns); } catch { /* 非瀏覽器 */ } }
let mem = null, db = null, lastAt = 0, writable = true, spareBusy = false, spareNext = false; const memHands = new Map();
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
// 補上舊版缺的欄位；型別不對的欄位（存檔損毀）改用預設值，其他未知欄位照留
function merge(d, x) {
  const o = structuredClone(d); if (!isObj(x)) return o;
  for (const k in x) {
    const v = x[k];
    if (!(k in d) || d[k] === null) { if (v !== undefined) o[k] = v; }
    else if (isObj(d[k])) { if (isObj(v)) o[k] = merge(d[k], v); }
    else if (Array.isArray(d[k]) ? Array.isArray(v) : typeof v === typeof d[k] && (typeof v !== 'number' || Number.isFinite(v))) o[k] = v;
  }
  return o;
}
const okMatch = m => isObj(m) && isObj(m.s) && isObj(m.params) && isObj(m.hands) && ['points', 'seats', 'players', 'history', 'scores', 'judges'].every(k => Array.isArray(m[k])) && m.points.length === 4 && m.points.every(Number.isFinite) && m.seats.length === 3 && (m.status === 'hand' || isObj(m.last?.result)) ? m : null;
/** 任何來源的存檔 → 一定能用的資料 */
export function clean(x) {
  const o = merge(DEFAULTS, x);
  for (const k of ['career', 'stats', 'achievements']) for (const i in o[k]) if (k === 'career' ? !isObj(o[k][i]) : !Number.isFinite(o[k][i])) delete o[k][i];
  for (const i in o.seen) if (!Array.isArray(o.seen[i])) delete o.seen[i];
  if (o.free.seats && !Array.isArray(o.free.seats)) o.free.seats = null;
  o.match = okMatch(o.match); if (o.match) o.match.judges = o.match.judges.filter(isObj);
  if (o.retry && !okMatch(o.retry.m)) o.retry = null;
  for (const k of ['at', 'cloud']) if (k in o && !isObj(o[k])) delete o[k];
  return o;
}
const read = k => { try { const x = JSON.parse(localStorage.getItem(k)); return isObj(x) ? x : null; } catch { return null; } };
/** 整份換掉內容，但保留同一個物件（畫面手上握著 data() 的參照） */
const when = d => Number.isFinite(d.savedAt) ? d.savedAt : 0;
const refill = (d, x) => { lastAt = Math.max(lastAt, when(d)); for (const k in d) delete d[k]; return Object.assign(d, x); };
const backup = x => { try { localStorage.setItem(BAK, JSON.stringify({ ...x, match: null, retry: null })); } catch { /* 沒空間就不留備份 */ } };
export function data() {
  if (!mem) {
    claim();
    const x = read(KEY); mem = clean(x || read(BAK)); sig = regs(mem);
    if (x) backup(x);
  }
  return mem;
}
// ───── 跟著帳號走的「登記值」 ─────
// 這些值不能相加，也沒有誰比較大，兩台不同時以較晚改的為準。改動時間由 save() 比對後記在 d.at，寫入的地方不用管。
const REG = { name: d => d.name, stake: d => [d.rules.base, d.rules.unit], back: d => d.settings.back, skin: d => d.settings.skin, title: d => d.settings.title };
for (const k of ['multiRon', 'kongUpper', 'flowerWin', 'flowerBloom']) REG[k] = d => d.rules[k];
/** 目前的登記值 {名稱: 值}；drill.*＝特訓難度與手感 [lv, run]，owed.*＝這站的魔王還欠一場 */
export function regs(d) {
  const o = {}; for (const k in REG) o[k] = REG[k](d);
  for (const k in d.drills) if (isObj(d.drills[k])) o['drill.' + k] = [d.drills[k].lv || 1, d.drills[k].run || 0];
  for (const k in d.career) if (d.career[k].bossOwed !== undefined) o['owed.' + k] = !!d.career[k].bossOwed;
  return o;
}
export function setRegs(d, o) {
  for (const k in o) {
    const v = o[k], [a, b] = k.split('.');
    if (k === 'name') d.name = v; else if (k === 'stake') [d.rules.base, d.rules.unit] = v;
    else if (k === 'back' || k === 'skin' || k === 'title') d.settings[k] = v;
    else if (a === 'drill') Object.assign((d.drills ||= {})[b] ||= { n: 0, ok: 0 }, { lv: v[0], run: v[1] });
    else if (a === 'owed') (d.career[b] ||= {}).bossOwed = v;
    else if (k in REG) d.rules[k] = v;
  }
}
let sig = null, saveFn = null;
function stamp(d) {
  const now = regs(d); if (!sig) { sig = now; return; }
  for (const k in now) if (JSON.stringify(now[k]) !== JSON.stringify(sig[k])) (d.at ||= {})[k] = Math.max(Date.now(), (d.at[k] || 0) + 1);
  sig = now;
}
/** 內容是從別處合併進來的（不是玩家在這台改的）：不要當成新的改動 */
export const settled = () => { sig = regs(data()); };
/** 每次存檔後呼叫；why：'save' 或 'hand'（剛存了一局牌譜） */
export const onSave = fn => { saveFn = fn; };
const saved = why => { try { saveFn?.(why); } catch { /* 同步出錯不能影響存檔 */ } };
/** 清成全新的進度。keepDevice：留下這台裝置自己的設定（音量、速度、手勢） */
export function wipe(keepDevice = false) {
  const d = data(), { back, skin, title, ...own } = d.settings, x = structuredClone(DEFAULTS);
  if (keepDevice) x.settings = { ...x.settings, ...own };
  refill(d, x); settled();
}
export function save(quiet) {
  if (!owns()) return false;
  const d = data(); d.savedAt = lastAt = Math.max(Date.now(), lastAt + 1, when(d) + 1); stamp(d);   // 只會往前：手機時間被調回去時，備援檔才不會被誤認成比較新
  if (quiet !== true) saved('save'); let t; try { t = JSON.stringify(d); } catch { return false; }
  try { localStorage.setItem(KEY, t); return writable = true; } catch { /* 滿了或被禁用 */ }
  try { localStorage.removeItem(BAK); localStorage.setItem(KEY, t); return writable = true; } catch { /* 改存 IndexedDB */ }
  writable = false; spare(); return false;
}
async function spare() {
  if (!db || spareBusy) { spareNext = true; return; }
  spareBusy = true;
  do { spareNext = false; try { await tx('readwrite', o => o.put({ id: SPARE, t: 0, data: JSON.stringify(mem) })); } catch { break; } } while (spareNext);
  spareBusy = false;
}
/** 進度目前存得下來嗎（localStorage 或 IndexedDB 任一可用） */
export const persistent = () => (save(), lost || writable || !!db);
export function update(fn) { fn(data()); save(); return data(); }
// 等級：第 n 級升下一級需 100+40n
export function levelOf(xp) { let l = 1, r = xp, need = 140; while (r >= need && l < 30) { r -= need; l++; need = 100 + 40 * l; } return { level: l, into: r, need }; }
export const stat = (id, n = 1) => { const s = data().stats; s[id] = (s[id] || 0) + n; };
export const statMax = (id, v) => { const s = data().stats; s[id] = Math.max(s[id] || 0, v); };
// 牌譜
const connect = () => new Promise((ok, no) => {
  const q = indexedDB.open('tingpai-night', 1), t = setTimeout(() => { gaveUp = true; no(new Error('timeout')); }, 3000); let gaveUp = false;
  q.onupgradeneeded = () => q.result.createObjectStore('hands', { keyPath: 'id' });
  q.onsuccess = () => { clearTimeout(t); const c = q.result; if (gaveUp && db) return c.close(); c.onclose = () => { if (db === c) db = null; }; c.onversionchange = () => { c.close(); if (db === c) db = null; }; ok(c); if (gaveUp) { db = c; rescue(); } };
  q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
});
// 開得太慢（iPhone 剛開機常這樣）先讓玩家進去；晚一點連上時，把暫放在記憶體的牌譜存進去
async function rescue() { await owed(); for (const h of [...memHands.values()]) if (memHands.has(h.id)) await keepHand(h); }
export async function open() {
  if (db) return true;
  try { db = await connect(); } catch { db = null; return false; }
  await owed();
  try {   // 上次 localStorage 寫不進去，進度在 IndexedDB 裡比較新：接回來（保留同一個物件參照）
    const r = await tx('readonly', o => o.get(SPARE)), x = r && JSON.parse(r.data), d = data();
    if (isObj(x) && (x.savedAt || 0) > (d.savedAt || 0)) { refill(d, clean(x)); settled(); }
  } catch { /* 沒有就算了 */ }
  return true;
}
const once = (mode, f) => new Promise((ok, no) => { const t = db.transaction('hands', mode), q = f(t.objectStore('hands')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('abort')); });
// 手機瀏覽器放到背景太久會斷線：斷了就重連再試一次
async function tx(mode, f) {
  try { return await once(mode, f); } catch (e) {
    if (e?.name !== 'InvalidStateError' && e?.name !== 'UnknownError' && db) throw e;
    db = null; db = await connect(); if (memHands.size) setTimeout(rescue, 0); return once(mode, f);   // 斷線時打的還在記憶體，補存
  }
}
let had = false;   // 曾經連上過，才值得重連
const ready = () => (had ||= !!db);
/** 牌譜現在存得進硬碟嗎 */
export const handsReady = () => ready();
export async function hands() {
  let a = []; if (ready()) try { a = (await tx('readonly', o => o.getAll())).filter(h => h.id !== SPARE); } catch { /* 用記憶體裡的 */ }
  const got = new Set(a.map(h => h.id)); for (const h of memHands.values()) if (!got.has(h.id)) a.push(h);
  return a.filter(h => isObj(h) && isObj(h.params) && Array.isArray(h.actions)).sort((x, y) => y.t - x.t);
}
// 雲端同步用：只讀鍵、只讀需要的幾局，不把三百局全搬進記憶體
/** strict：讀不到就丟錯，不可以把「讀不到」當成「沒有」（同步會以為要整批重傳） */
export async function handIds(strict) {
  let a = []; if (ready()) try { a = (await tx('readonly', o => o.getAllKeys())).filter(k => k !== SPARE); } catch { if (strict) throw Object.assign(new Error('idb'), { code: 'idb' }); /* 用記憶體裡的 */ }
  return [...new Set([...a, ...memHands.keys()])].sort();
}
/** 外面來的牌譜（雲端、備份）：會讓畫面當掉的欄位先修好 */
// 外面來的文字換成全形符號：備份檔可能是別人給的，裡面的程式碼絕對不可以跑起來
const WIDE = { '<': '＜', '>': '＞', '&': '＆', '"': '”', "'": '’', '`': '｀' };
const plain = x => JSON.parse(JSON.stringify(x), (k, v) => k === '__proto__' ? undefined : typeof v === 'string' ? v.replace(/[<>&"'`]/g, c => WIDE[c]) : v);
const fixHand = x => { const h = plain(x); if (!Number.isFinite(h.t)) h.t = 0; h.judges = Array.isArray(h.judges) ? h.judges.filter(isObj) : []; return h; };
/** 一次存進多局（從雲端下載的）：已經有的不動，超過上限的舊局不存。回傳實際存了幾局 */
export async function putHands(list) {
  const have = new Set(await handIds()), all = [...have, ...list.map(h => h.id)].sort().slice(-MAX_HANDS), keep = new Set(all), add = list.filter(h => !have.has(h.id) && keep.has(h.id)).sort((a, b) => a.id < b.id ? 1 : -1).map(fixHand);
  let n = 0;
  for (let i = 0; i < add.length; i += 10) {
    const part = add.slice(i, i + 10);
    if (ready()) try { await tx('readwrite', o => { let q; for (const h of part) q = o.put(h); return q; }); n += part.length; continue; } catch (e) { if (e?.name === 'QuotaExceededError') break; }
    for (const h of part) if (memHands.size < 60) { memHands.set(h.id, h); n++; }
  }
  if (n && ready()) try { await trim(MAX_HANDS); } catch { /* 下次再修剪 */ }
  return n;
}
// id 開頭是時間，鍵的順序就是先後：只留最新的 keep 局。stay：剛存的這局一定留著（手機時間不準時，它可能排在最前面）
const trim = (keep, stay) => tx('readwrite', o => { const q = o.getAllKeys(); q.onsuccess = () => { const k = q.result.filter(i => i !== SPARE); for (const i of k.slice(0, Math.max(0, k.length - keep))) if (i !== stay) o.delete(i); }; });
export async function putHand(h) { await keepHand(h); if (mem && writable && owns()) backup(mem);   // 每打完一局更新備份：存檔真的壞掉時最多退一局
  saved('hand'); }
async function keepHand(h) {
  memHands.set(h.id, h);
  if (ready()) for (const keep of [MAX_HANDS, 60, 10]) try { await tx('readwrite', o => o.put(h)); memHands.delete(h.id); await trim(keep, h.id); return; } catch (e) { if (e?.name !== 'QuotaExceededError') break; try { await trim(keep >> 1); } catch { break; } }   // 容量不足：清掉舊的再試
  while (memHands.size > 60) memHands.delete(memHands.keys().next().value);
}
export async function getHand(id) { if (memHands.has(id)) return memHands.get(id); let h = null;
  if (ready()) try { h = await tx('readonly', o => o.get(id)); } catch { /* 讀不到就當作沒有 */ }
  return id !== SPARE && isObj(h) && isObj(h.params) && Array.isArray(h.actions) ? h : null; }
export async function clearHands() {
  memHands.clear(); try { localStorage.removeItem(BAK); localStorage.setItem(WIPE, '1'); } catch { /* 被禁用 */ }
  if (!ready()) return;
  await tx('readwrite', o => o.clear()); try { localStorage.removeItem(WIPE); } catch { /* 被禁用 */ }
  if (!writable) await spare();   // 備援檔也放在這裡，一起被清掉了，要補回去
}
async function owed() { try { if (localStorage.getItem(WIPE)) { await tx('readwrite', o => o.clear()); localStorage.removeItem(WIPE); } } catch { /* 下次再清 */ } }
export async function exportAll() { const { cloud, ...d } = data(); return JSON.stringify({ app: KEY, data: d, hands: await hands() }); }
/** 讀備份。join(現在的, 備份的)：已經連著帳號時改成合在一起，不是換掉 */
export async function importAll(text, join) {
  const x = plain(JSON.parse(text)); if (x?.app !== KEY || !isObj(x.data)) throw new Error('這不是《聽牌夜》的備份檔');
  const { cloud, ...own } = x.data, fresh = clean(own); if (join) join(data(), fresh); else { refill(data(), fresh); settled(); } save();
  const a = (Array.isArray(x.hands) ? x.hands : []).filter(h => isObj(h) && /^[\w-]{1,60}$/.test(h.id) && isObj(h.params) && Array.isArray(h.actions)).map(fixHand);
  for (const h of a.sort((p, q) => p.t - q.t).slice(-MAX_HANDS)) await keepHand(h);
  saved('hand');
}
