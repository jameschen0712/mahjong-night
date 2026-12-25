// 畫面路由與共用元件。每個畫面模組：export function mount(root, params) → { unmount?() }
import * as audio from '../audio.js';
import { icon } from '../art/tiles-art.js';
import { data, save } from '../store.js';
const SCREENS = {
  title: () => import('./title.js'), career: () => import('./career.js'), story: () => import('./story.js'),
  table: () => import('./table.js'), free: () => import('./free.js'), drill: () => import('./drill.js'),
  log: () => import('./log.js'), replay: () => import('./replay.js'), report: () => import('./report.js'),
  settings: () => import('./settings.js'), rules: () => import('./rules.js'), tutorial: () => import('./tutorial.js'), wardrobe: () => import('./wardrobe.js'),
};
let cur = null, token = 0, stack = [];
export const current = () => cur?.name;
/** 切換畫面。opts.replace：不留在返回堆疊 */
export async function go(name, params = {}, opts = {}) {
  if (cur && (name === 'title' || name === 'career') && swapNew(name)) return;
  const my = ++token;
  let mod; try { mod = await SCREENS[name](); } catch (e) { report(e); toast('這一頁載入失敗，請再試一次'); return; }
  if (my !== token) return;
  try { cur?.view?.unmount?.(); } catch (e) { report(e); }
  closeSheets();
  if (cur && !opts.replace && !opts.back) stack.push({ name: cur.name, params: cur.params });
  if (name === 'title') stack = [];
  const root = document.createElement('main'); root.className = 'screen screen-' + name; root.id = 'screen';
  if (cur) { root.style.pointerEvents = 'none'; setTimeout(() => { root.style.pointerEvents = ''; }, 250); }   // 連點換頁時，多出來的那一下不要按到新頁的按鈕
  document.getElementById('app').replaceChildren(root);
  cur = { name, params, view: null };
  try { cur.view = mod.mount(root, params) || {}; } catch (e) { report(e); if (name !== 'title') { toast('畫面出了點狀況，已回到首頁'); go('title'); } else if (data().match || data().retry) { data().match = data().retry = null; save(); go('title'); } else root.innerHTML = '<div class="empty stack"><p>首頁沒開成功。</p><button class="btn main press" onclick="location.reload()">重新整理</button></div>'; }
}
export function back() { const p = stack.pop(); return p ? go(p.name, p.params, { back: true }) : go('title', {}, { back: true }); }
// ───── 新版本 ─────
// 加到主畫面或一直開著的分頁會停在舊版。回到前景時比對線上的版本碼，不同就等回到標題或地圖時換新，不打斷牌局。
const BUILD = document.querySelector('meta[name=build]')?.content || 'dev', holds = new Set();
let newer = '', looked = Date.now();
/** 正在登入之類不能重新整理的時候，登記一個回傳 true 的函式 */
export const holdNew = f => holds.add(f);
export const build = () => ({ now: BUILD, newer });
export async function lookNew(force = false) {
  if (BUILD === 'dev' || newer || document.hidden || (!force && Date.now() - looked < 180000)) return;
  looked = Date.now();
  try {
    const t = await (await fetch(`./?t=${Date.now()}`, { cache: 'no-store' })).text(), v = t.match(/<meta name="build" content="(\w+)">/)?.[1];
    if (!v || v === 'dev' || v === BUILD) return;
    let was = ''; try { was = sessionStorage.getItem('mj-new'); } catch { /* 無痕模式 */ }
    const [wv, wt] = (was || '').split('|'); if (wv === v && Date.now() - wt < 900000) return;   // 剛換過還是舊的（快取還沒過期）：15 分鐘後再試，免得一直重整
    newer = v; if (cur?.name === 'title' && !document.querySelector('#sheets .sheet-wrap')) swapNew('title');
  } catch { /* 沒網路就下次再看 */ }
}
function swapNew(name) {
  if (!newer || [...holds].some(f => { try { return f(); } catch { return false; } })) return false;
  try { sessionStorage.setItem('mj-new', `${newer}|${Date.now()}`); sessionStorage.removeItem('mj-table'); } catch { return false; }
  try { cur?.view?.unmount?.(); } catch (e) { report(e); }
  save(); newer = ''; location.replace(location.pathname + location.search + (name === 'career' ? '#career' : '#title')); location.reload(); return true;
}
export const errors = [];
export function report(e) { errors.push(String(e?.stack || e)); if (errors.length > 50) errors.shift(); console.error(e); }
/** HTML 跳脫 */
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** 標準頁首：返回鍵＋標題＋右側自訂 */
export const header = (title, right = '') => `<header class="top"><button class="icon-btn press" data-back aria-label="返回">${icon('back')}</button><h1>${esc(title)}</h1><div class="top-right">${right}</div></header>`;
export function toast(msg, ms = 2200) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); }
/** 由下滑出的抽屉；回傳 {el, close}。點背景或 Esc 關閉 */
export function sheet({ title = '', html = '', onClose, cls = '', dismissable = true } = {}) {
  document.querySelectorAll('#sheets .sheet-wrap').forEach(o => { if (title && o.dataset.t === title) o._close(); });   // 連點不會疊出兩張一樣的
  const w = document.createElement('div'); w.className = 'sheet-wrap ' + cls; w.dataset.t = title;
  w.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-head"><h2>${esc(title)}</h2>${dismissable ? `<button class="icon-btn press" data-close aria-label="關閉">${icon('close')}</button>` : ''}</div><div class="sheet-body">${html}</div></div>`;
  let closed = false;
  const close = v => { if (closed) return; closed = true; w.remove(); onClose?.(v); };
  w.addEventListener('click', e => { if (dismissable && (e.target === w || e.target.closest('[data-close]'))) close(); });
  w._close = close; w._dismiss = dismissable; document.getElementById('sheets').append(w); audio.sfx('open');
  return { el: w, close };
}
export const closeSheets = () => document.querySelectorAll('#sheets .sheet-wrap').forEach(w => w._close());
/** 確認框 → Promise<boolean> */
export const confirmBox = (title, text, yes = '確定', no = '取消', danger = false) => new Promise(ok => {
  const s = sheet({ title, html: `<p>${esc(text)}</p><div class="row"><button class="btn ghost press" data-n>${esc(no)}</button><button class="btn ${danger ? 'red' : 'main'} press" data-y>${esc(yes)}</button></div>`, cls: 'confirm', onClose: v => ok(!!v) });
  s.el.querySelector('[data-y]').onclick = () => s.close(true); s.el.querySelector('[data-n]').onclick = () => s.close(false);
});
/** 同一份進度在較新的分頁打開了：這裡停手並說明，按一下可以接回來 */
export function superseded() {
  let live = null; try { live = sessionStorage.getItem('mj-table'); } catch { /* 無痕模式 */ }
  token++; try { cur?.view?.unmount?.(); } catch (e) { report(e); }
  closeSheets(); audio.music(null); cur = { name: 'elsewhere', view: null }; stack = [];
  const root = document.createElement('main'); root.className = 'screen screen-elsewhere'; root.id = 'screen';
  root.innerHTML = `<div class="stack">${icon('table')}<h1>牌局換到新的分頁了</h1><p>為了不讓兩邊的進度互相蓋掉，這個分頁先停在這裡。最後一手已經存好。</p><button class="btn main big wide press" data-here>改在這裡繼續</button></div>`;
  root.querySelector('[data-here]').onclick = () => { try { if (live) sessionStorage.setItem('mj-table', live); } catch { /* 無痕模式 */ } location.reload(); };
  document.getElementById('app').replaceChildren(root);
}
export function applyAudio() { const s = data().settings; audio.setVolumes({ music: s.music, sfx: s.sfx }); }
export function boot() {
  addEventListener('error', e => report(e.error || e.message)); addEventListener('unhandledrejection', e => report(e.reason));
  addEventListener('pointerdown', () => { audio.unlock(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); audio.suspend(); } else audio.resume(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { const w = [...document.querySelectorAll('#sheets .sheet-wrap')].pop(); if (w?._dismiss) w._close(); } });
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.dataset.quiet) audio.sfx('tap'); if (e.target.closest('[data-back]')) back(); });
  document.addEventListener('visibilitychange', () => lookNew()); addEventListener('pageshow', () => lookNew()); setInterval(() => lookNew(), 600000);
  applyAudio();
}
