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
const BAK = KEY + '-bak', SPARE = '~save';   // BAK：上次正常開啟時的備份；SPARE：localStorage 寫不進去時改存 IndexedDB
// 同時開兩個分頁時只有最新的那個能存檔：開啟時把自己的代號寫進 OWNER，代號被換掉就停手（見 onLost）
const OWNER = KEY + '-tab', ME = Math.random().toString(36).slice(2) + Date.now().toString(36);
let lost = false, claimed = false, lostFn = null;
function claim() { if (claimed) return; claimed = true; try { localStorage.setItem(OWNER, ME); } catch { /* 被禁用：無法判斷，就當作只有一個分頁 */ } }
/** 這個分頁還有存檔權嗎 */
export function owns() {
  if (lost || !claimed) return !lost;
  let o = null; try { o = localStorage.getItem(OWNER); } catch { /* 被禁用 */ }
  if (o && o !== ME) { lost = true; lostFn?.(); }
  return !lost;
}
/** 被較新的分頁接手時呼叫一次 */
export function onLost(fn) { lostFn = fn; try { addEventListener('storage', e => { if (e.key === OWNER || e.key === null) owns(); }); document.addEventListener('visibilitychange', owns); } catch { /* 非瀏覽器 */ } }
let mem = null, db = null, writable = true, spareBusy = false, spareNext = false; const memHands = new Map();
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
  return o;
}
const read = k => { try { const x = JSON.parse(localStorage.getItem(k)); return isObj(x) ? x : null; } catch { return null; } };
export function data() {
  if (!mem) {
    claim();
    const x = read(KEY); mem = clean(x || read(BAK));
    if (x) try { localStorage.setItem(BAK, JSON.stringify({ ...x, match: null, retry: null })); } catch { /* 沒空間就不留備份 */ }
  }
  return mem;
}
export function save() {
  if (!owns()) return false;
  const d = data(); d.savedAt = Date.now(); let t; try { t = JSON.stringify(d); } catch { return false; }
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
  const q = indexedDB.open('tingpai-night', 1), t = setTimeout(() => no(new Error('timeout')), 3000);
  q.onupgradeneeded = () => q.result.createObjectStore('hands', { keyPath: 'id' });
  q.onsuccess = () => { clearTimeout(t); const c = q.result; c.onclose = () => { if (db === c) db = null; }; c.onversionchange = () => { c.close(); if (db === c) db = null; }; ok(c); };
  q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
});
export async function open() {
  if (db) return true;
  try { db = await connect(); } catch { db = null; return false; }
  try {   // 上次 localStorage 寫不進去，進度在 IndexedDB 裡比較新：接回來（保留同一個物件參照）
    const r = await tx('readonly', o => o.get(SPARE)), x = r && JSON.parse(r.data), d = data();
    if (isObj(x) && (x.savedAt || 0) > (d.savedAt || 0)) { for (const k in d) delete d[k]; Object.assign(d, clean(x)); }
  } catch { /* 沒有就算了 */ }
  return true;
}
const once = (mode, f) => new Promise((ok, no) => { const t = db.transaction('hands', mode), q = f(t.objectStore('hands')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('abort')); });
// 手機瀏覽器放到背景太久會斷線：斷了就重連再試一次
async function tx(mode, f) {
  try { return await once(mode, f); } catch (e) {
    if (e?.name !== 'InvalidStateError' && e?.name !== 'UnknownError' && db) throw e;
    db = null; db = await connect(); return once(mode, f);
  }
}
let had = false;   // 曾經連上過，才值得重連
const ready = () => (had ||= !!db);
export async function hands() {
  let a = []; if (ready()) try { a = (await tx('readonly', o => o.getAll())).filter(h => h.id !== SPARE); } catch { /* 用記憶體裡的 */ }
  const got = new Set(a.map(h => h.id)); for (const h of memHands.values()) if (!got.has(h.id)) a.push(h);
  return a.filter(h => isObj(h) && isObj(h.params) && Array.isArray(h.actions)).sort((x, y) => y.t - x.t);
}
// id 開頭是時間，鍵的順序就是先後：只留最新的 keep 局
const trim = keep => tx('readwrite', o => { const q = o.getAllKeys(); q.onsuccess = () => { const k = q.result.filter(i => i !== SPARE); for (const i of k.slice(0, Math.max(0, k.length - keep))) o.delete(i); }; });
export async function putHand(h) {
  memHands.set(h.id, h);
  if (ready()) for (const keep of [MAX_HANDS, 60, 10]) try { await tx('readwrite', o => o.put(h)); memHands.delete(h.id); await trim(keep); return; } catch (e) { if (e?.name !== 'QuotaExceededError') break; try { await trim(keep >> 1); } catch { break; } }   // 容量不足：清掉舊的再試
  while (memHands.size > 60) memHands.delete(memHands.keys().next().value);
}
export async function getHand(id) { return memHands.get(id) || (await hands()).find(h => h.id === id) || null; }
export async function clearHands() { memHands.clear(); try { localStorage.removeItem(BAK); } catch { /* 被禁用 */ } if (ready()) await tx('readwrite', o => o.clear()); }
export async function exportAll() { return JSON.stringify({ app: KEY, data: data(), hands: await hands() }); }
export async function importAll(text) {
  const x = JSON.parse(text); if (x?.app !== KEY || !isObj(x.data)) throw new Error('這不是《聽牌夜》的備份檔');
  mem = clean(x.data); save();
  const a = (Array.isArray(x.hands) ? x.hands : []).filter(h => isObj(h) && typeof h.id === 'string' && isObj(h.params) && Array.isArray(h.actions));
  for (const h of a.sort((p, q) => p.t - q.t).slice(-MAX_HANDS)) await putHand(h);
}
