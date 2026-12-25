// 雲端測試用：每台「裝置」有自己的 localStorage、IndexedDB、時鐘與一份獨立的程式；雲端是共用的假後端。
import { registerHooks } from 'node:module'; import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const DEV = globalThis.__dev = {};
registerHooks({
  resolve(s, ctx, next) { const r = next(s, ctx), d = ctx.parentURL?.match(/\?dev=[\w.]+$/)?.[0]; return d && s.startsWith('.') ? { ...r, url: r.url.split('?')[0] + d } : r; },
  load(u, ctx, next) {
    const d = u.match(/^(.*\/js\/.*)\?dev=((\w+)\.\w+)$/); if (!d) return next(u, ctx);
    return { format: 'module', shortCircuit: true, source: `const {localStorage,indexedDB,Date}=globalThis.__dev[${JSON.stringify(d[3])}];\n` + readFileSync(fileURLToPath(d[1]), 'utf8') };
  },
});
export const copy = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
export const LS = () => { const m = {}; return { m, full: false, getItem: k => k in m ? m[k] : null, setItem(k, v) { if (this.full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
/** 只做到 store.js 用得到的 IndexedDB */
/** down＝true：瀏覽器的 IndexedDB 連不上（iPhone 從背景回來偶爾會這樣） */
export function IDB() {
  const rows = new Map(), box = { rows, down: false }, later = f => setImmediate(f), ask = v => { const q = { result: v }; later(() => q.onsuccess?.()); return q; };
  const store = { getAll: () => ask([...rows.keys()].sort().map(k => copy(rows.get(k)))), getAllKeys: () => ask([...rows.keys()].sort()), get: k => ask(copy(rows.get(k))), put: v => { rows.set(v.id, copy(v)); return ask(v.id); }, delete: k => { rows.delete(k); return ask(); }, clear: () => { rows.clear(); return ask(); } };
  return Object.assign(box, { open() { const q = {}; later(() => { if (box.down) { q.error = new Error('idb'); return q.onerror?.(); } q.result = { createObjectStore() {}, close() {}, transaction() { if (box.down) throw Object.assign(new Error('idb'), { name: 'InvalidStateError' }); const t = { objectStore: () => store }; later(() => later(() => t.oncomplete?.())); return t; } }; q.onsuccess?.(); }); return q; } });
}
let no = 0;
export async function device(cloud, { ls = LS(), idb = IDB(), name = 'd' + ++no, session = 0, open = true, clock } = {}) {
  const mine = +name.slice(1), skew = 864e5 * mine + mine * 7331; class D extends Date { constructor(...a) { a.length ? super(...a) : super(D.now()); } static now() { return clock ? Date.now() + clock.ms : Date.now() - skew; } }
  DEV[name] = { localStorage: ls, indexedDB: idb, Date: D };
  const q = `?dev=${name}.s${session}`, at = f => import(new URL(`../../js/${f}`, import.meta.url).href + q);
  const store = await at('store.js'), progress = await at('progress.js'), M = await at('cloud-merge.js'), { createCloud, BATCH, CLOUD_HANDS } = await at('cloud.js');
  if (open) await store.open();
  const flags = { busy: false }, c = createCloud({ backend: cloud.backend, busy: () => flags.busy });
  const d = { name, ls, idb, store, progress, M, cloud: c, flags, BATCH, CLOUD_HANDS, data: store.data, now: D.now,
    sync: (u = 'u') => c.sync(u), join: (u = 'u') => c.join(u, u.toUpperCase()), ids: () => store.handIds(), view: () => M.portable(store.data()),
    /** 關掉重開：只剩存在硬碟裡的東西 */
    reopen: () => device(cloud, { ls, idb, name, session: session + 1, clock }),
    async play(n = 1, { win = false, size = 0, mode = 'free' } = {}) {
      const out = [];
      for (let i = 0; i < n; i++) {
        const seed = Math.random() * 2 ** 32 >>> 0, h = { id: `${D.now().toString(36)}-${(++no).toString(36)}${seed.toString(36)}`, t: D.now(), mode, venue: 'yard', seats: ['ming', 'meiling', 'hao'], params: { seed }, actions: [], judges: [{ step: 1, grade: 'good', score: 100 }], points: [0, 0, 0, 0], delta: [0, 0, 0, 0], hands0: [], handNo: 1, ...(size && { pad: '牌'.repeat(size / 3 | 0) }),
          result: { type: win ? 'tsumo' : 'exhaust', loser: null, delta: [0, 0, 0, 0], winners: win ? [{ seat: 0, tai: 3, items: [], pays: [] }] : [] } };
        progress.onDecision(h.judges[0], 10); progress.onHand(h); await store.putHand(h); out.push(h.id);
      }
      return out;
    } };
  return d;
}
/**
 * 假雲端。fail：接下來第幾次呼叫、哪一種斷法：
 *   lost  根本沒送到    ack   寫進去了但沒收到回應    late  回應斷了，稍後才真的寫進去    dead  從此每次都斷
 */
export function fakeCloud({ delay = 0, random = Math.random } = {}) {
  const P = new Map(), H = new Map(), st = { P, H, plan: null, chaos: 0, reads: 0, writes: 0, calls: [], retries: 0, max: 0 }; let ver = 0;
  const wait = () => new Promise(r => delay ? setTimeout(r, random() * delay) : setImmediate(r)), err = () => Object.assign(new Error('net'), { code: 'unavailable' });
  async function step(kind, write) {
    st.calls.push(kind); let mode = '';
    if (st.plan && --st.plan.n <= 0) { mode = st.plan.mode; if (mode !== 'dead') st.plan = null; } else if (random() < st.chaos) mode = ['lost', 'ack', 'late'][random() * 3 | 0];
    await wait(); if (mode === 'lost' || mode === 'dead') throw err();
    if (!write) { if (mode) throw err(); return; }
    if (mode === 'late') { setTimeout(() => { try { write(); } catch { /* 晚到的寫入輸給別人 */ } }, 1 + random() * 25); throw err(); }
    const r = write(); await wait(); if (mode === 'ack') throw err(); return r;
  }
  const get = m => k => m.has(k) ? copy(m.get(k).v) : null, bytes = v => { const n = Buffer.byteLength(JSON.stringify(v)); st.max = Math.max(st.max, n); if (n > 1048576) throw new Error('文件超過 1MB'); };
  const backend = {
    async getProgress(u) { await step('getProgress'); st.reads++; return get(P)(u); },
    async updateProgress(u, f) {
      for (let i = 0; i < 6; i++) {
        await step('txRead'); st.reads++; const at = P.get(u)?.ver || 0, next = f(get(P)(u)); if (!next) return next; bytes(next);
        const ok = await step('txWrite', () => { if ((P.get(u)?.ver || 0) !== at) return false; P.set(u, { v: copy(next), ver: ++ver }); st.writes++; return true; });
        if (ok) return next; st.retries++;
      }
      throw Object.assign(new Error('conflict'), { code: 'aborted' });
    },
    async getChunk(u, i) { await step('getChunk'); st.reads++; return get(H)(`${u}/${i}`); },
    async putChunk(u, i, d) { bytes(d); const k = `${u}/${i}`; for (let n = 0; n < 6; n++) { await step('putRead'); st.reads++; const at = H.get(k)?.ver || 0; if (await step('putChunk', () => { if ((H.get(k)?.ver || 0) !== at) return false; H.set(k, { v: copy(d), ver: ++ver }); st.writes++; return true; })) return; } throw err(); },
    dropChunk: (u, i) => step('dropChunk', () => { H.delete(`${u}/${i}`); st.writes++; }),
    async sweep(u, bad) { await step('sweep'); for (const [k, x] of [...H]) if (k.startsWith(u + '/')) { st.reads++; if (bad(x.v)) H.delete(k); } },
  };
  return { st, backend, save: (u = 'u') => { const p = P.get(u)?.v; return p && JSON.parse(p.save); }, index: (u = 'u') => JSON.parse(P.get(u)?.v.index || '{}'), chunks: (u = 'u') => [...H.keys()].filter(k => k.startsWith(u + '/')).map(k => k.split('/')[1]),
    hands: (u = 'u') => [...H].filter(([k]) => k.startsWith(u + '/')).flatMap(([, x]) => JSON.parse(x.v.data)).map(h => h.id) };
}
export const settle = (ms = 40) => new Promise(r => setTimeout(r, ms));
