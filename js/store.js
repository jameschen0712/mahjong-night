// 存檔（單一真相）：小資料放 localStorage，牌譜放 IndexedDB；兩者失敗時退回記憶體，不丟錯。
const KEY = 'tingpai-night-v1';
export const DEFAULTS = {
  v: 1, name: '你', tutorialDone: false, xp: 0, combo: 0,
  settings: { music: 0.6, sfx: 0.9, speed: 1, tap: 'double', rows: 2, hints: true, danger: false, coach: true, back: 'jade', skin: 'auto', title: 0, reduced: false },
  rules: { base: 100, unit: 20, multiRon: true, flowerWin: true, flowerBloom: true },
  career: {},      // {venueId:{stars, bossBeaten, bossLost, best, storyBefore, storyBoss, storyAfter}}
  stats: {},       // 成就 stat 計數，見 content.js 檔頭
  achievements: {}, // {id: 時間}
  seen: { chars: [], terms: [], drills: [], bosses: [] },
  free: { seats: null, hands: 4 },
  match: null,     // 進行中的牌局（可續玩）
};
let mem = null, db = null; const memHands = new Map();
const merge = (d, x) => { const o = structuredClone(d); for (const k in x || {}) o[k] = d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && x[k] && typeof x[k] === 'object' ? { ...o[k], ...x[k] } : x[k]; return o; };
export function data() {
  if (!mem) { let x = {}; try { x = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* 存檔壞掉就重來 */ } mem = merge(DEFAULTS, x); }
  return mem;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(data())); return true; } catch { return false; } }
export function update(fn) { fn(data()); save(); return data(); }
// 等級：第 n 級升下一級需 100+40n
export function levelOf(xp) { let l = 1, r = xp, need = 140; while (r >= need && l < 30) { r -= need; l++; need = 100 + 40 * l; } return { level: l, into: r, need }; }
export const stat = (id, n = 1) => { const s = data().stats; s[id] = (s[id] || 0) + n; };
export const statMax = (id, v) => { const s = data().stats; s[id] = Math.max(s[id] || 0, v); };
// 牌譜
export async function open() {
  if (db) return true;
  try {
    db = await new Promise((ok, no) => { const q = indexedDB.open('tingpai-night', 1); q.onupgradeneeded = () => q.result.createObjectStore('hands', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked')); setTimeout(() => no(new Error('timeout')), 3000); });
  } catch { db = null; }
  return !!db;
}
const run = (mode, f) => new Promise((ok, no) => { const t = db.transaction('hands', mode), q = f(t.objectStore('hands')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
export async function hands() { let a; try { a = db ? await run('readonly', o => o.getAll()) : [...memHands.values()]; } catch { a = [...memHands.values()]; } return a.sort((x, y) => y.t - x.t); }
export async function putHand(h) { memHands.set(h.id, h); if (db) try { await run('readwrite', o => o.put(h)); } catch { /* 容量不足時保留在記憶體 */ } }
export async function getHand(id) { return memHands.get(id) || (await hands()).find(h => h.id === id) || null; }
export async function clearHands() { memHands.clear(); if (db) await run('readwrite', o => o.clear()); }
export async function exportAll() { return JSON.stringify({ app: KEY, data: data(), hands: await hands() }); }
export async function importAll(text) { const x = JSON.parse(text); if (x.app !== KEY || !x.data) throw new Error('這不是《聽牌夜》的備份檔'); mem = merge(DEFAULTS, x.data); save(); for (const h of x.hands || []) await putHand(h); }
