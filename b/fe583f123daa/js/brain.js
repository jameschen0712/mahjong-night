// 電腦與教練的呼叫端：優先丟給背景 worker；worker 不能用、逾時或丟錯時改在主執行緒算，結果完全相同。
import { decide } from './bot.js';
import { judge } from './coach.js';
import { rng } from './tiles.js';
const LOCAL = { decide: (v, l, o) => decide(v, l, { ...o, random: rng(o.seed) }), judge };
const LIMIT = 2500;
let w = null, off = false, seq = 0; const wait = new Map();
const kill = () => { off = true; try { w?.terminate(); } catch { /* 已經停了 */ } w = null; for (const f of [...wait.values()]) f(); wait.clear(); };
function worker() {
  if (w || off || typeof Worker === 'undefined') return w;
  try {
    w = new Worker(new URL('./brain-worker.js', import.meta.url), { type: 'module' });
    w.onerror = w.onmessageerror = kill; w.onmessage = ({ data }) => { const f = wait.get(data.id); wait.delete(data.id); f?.(data); };
  } catch { off = true; w = null; }
  return w;
}
const call = (fn, args) => new Promise((ok, no) => {
  const local = () => { try { ok(LOCAL[fn](...args)); } catch (e) { no(e); } }, k = worker(); if (!k) return local();
  const id = ++seq, t = setTimeout(() => { wait.delete(id); kill(); local(); }, LIMIT);
  wait.set(id, d => { clearTimeout(t); if (d?.ok) ok(d.r); else local(); });
  try { k.postMessage({ id, fn, args }); } catch { wait.delete(id); clearTimeout(t); local(); }
});
export const brain = {
  decide: (v, l, { style, level, seed }) => call('decide', [v, l, { style, level, seed }]),
  judge: (v, l, a) => call('judge', [v, l, a]),
};
export const usingWorker = () => !!w;
worker();
