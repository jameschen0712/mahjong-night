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
let cur = null, token = 0, stack = [], failed = 0, tried = 0;
export const current = () => cur?.name;
/** 切換畫面。opts.replace：不留在返回堆疊 */
export async function go(name, params = {}, opts = {}) {
  const my = ++token;
  if (cur && newer && (name === 'title' || name === 'career') && (await swapNew(name) || my !== token)) return;
  let mod; try { mod = await SCREENS[name](); failed = 0; } catch (e) {   // 沒網路，或這版的檔案已經從網站上清掉了（分頁開了很久沒關）
    report(e); if (my !== token) return; toast('這一頁載入失敗，請再試一次'); await lookNew(true);
    if (my === token && (newer || ++failed > 1 && cur)) await swapNew(name, true);   // 有些瀏覽器會記住失敗的檔案，再按也沒用，只能重新整理
    return;
  }
  if (my !== token) return;
  try { cur?.view?.unmount?.(); } catch (e) { report(e); }
  closeSheets();
  if (cur && !opts.replace && !opts.back) stack.push({ name: cur.name, params: cur.params });
  if (opts.replace) while (stack.at(-1)?.name === name) stack.pop();   // 打完一場回到地圖：地圖不重複疊，按一次返回就回得去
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
  if (BUILD === 'dev' || newer || document.hidden || (!force && Math.abs(Date.now() - looked) < 180000)) return;
  looked = Date.now();
  try {
    const t = await (await fetch(`./?t=${Date.now()}`, { cache: 'no-store' })).text(), v = t.match(/<meta name="build" content="(\w+)">/)?.[1];
    if (!v || v === 'dev' || v === BUILD) return;
    let was = ''; try { was = sessionStorage.getItem('mj-new'); } catch { /* 無痕模式 */ }
    const [wv, wt] = (was || '').split('|'); if (wv === v && Math.abs(Date.now() - wt) < 900000) return;   // 剛換過還是舊的（快取還沒過期）：15 分鐘後再試，免得一直重整
    newer = v; if (cur?.name === 'title' && !document.querySelector('#sheets .sheet-wrap')) swapNew('title');
  } catch { /* 沒網路就下次再看 */ }
}
/** 重新整理換成新版。先確定連得上才動手：玩到一半斷網的人不會卡在瀏覽器的錯誤頁 */
async function swapNew(name, broken) {
  const wait = () => [...holds].some(f => { try { return f(); } catch { return false; } });
  if (!newer && !broken || navigator.onLine === false || wait() || (!broken && Math.abs(Date.now() - tried) < 60000)) return false;
  const my = token, open = document.querySelectorAll('#sheets .sheet-wrap').length; tried = Date.now(); try { if (!(await fetch(`./?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout?.(2500) })).ok) return false; } catch { return false; }
  if (my !== token || wait() || document.querySelectorAll('#sheets .sheet-wrap').length > open) return false;   // 等的時候玩家又按了別的
  try { sessionStorage.setItem('mj-new', `${newer || BUILD}|${Date.now()}`); sessionStorage.removeItem('mj-table'); } catch { return false; }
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
/** 聲音要點一下才能恢復時的提示：不擋觸控，並挑一條沒有按鈕、手牌、結果文字的位置；畫面換了就重新找位置 */
function soundTip(on) {
  clearInterval(soundTip.t); document.querySelector('.snd-tip')?.remove(); if (!on) return;
  const t = document.createElement('div'); t.className = 'snd-tip'; t.setAttribute('role', 'status'); t.innerHTML = `${icon('sound')}<span>點一下畫面，恢復聲音</span>`; document.body.append(t);
  const tap = 'button,a,input,select,label', solid = tap + ',h1,.t,.ht,.av,[data-fx-avoid]', css = getComputedStyle(t), x0 = parseFloat(css.left) || 8, y0 = parseFloat(css.top) || 8;
  const place = () => {
    const W = innerWidth, H = innerHeight, { width: w, height: h } = t.getBoundingClientRect(), box = [];
    for (const e of document.querySelectorAll('#app *, #sheets *')) {   // 按鈕最不能擋，其次是牌與文字
      const hard = e.matches(solid); if (!hard && ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
      const r = e.getBoundingClientRect(); if (r.width && r.height && r.bottom > 0 && r.top < H && e.checkVisibility?.() !== false) box.push([r.left, r.top, r.right, r.bottom, e.matches(tap) ? 8 : hard ? 1.5 : 1]);
    }
    let at = null, cost = 1e9; const top = document.getElementById('screen')?.querySelector('.top')?.getBoundingClientRect().bottom || 0;
    for (const x of [(W - w) / 2, x0, W - w - x0]) for (let y = Math.max(y0, top - 14); y < H - h - 8; y += 4) {
      let c = x === (W - w) / 2 ? 0 : 60; for (const [l, u, r, b, k] of box) c += k * Math.max(0, Math.min(r, x + w) - Math.max(l, x)) * Math.max(0, Math.min(b, y + h) - Math.max(u, y));
      if (c < cost - 1) { cost = c; at = [x, y]; }
    }
    if (cost > 200 && !t.classList.contains('mini')) { t.classList.add('mini'); return place(); }   // 擠滿文字的結算頁：縮小塞進兩列之間
    if (at) { t.style.left = at[0] + 'px'; t.style.top = at[1] + 'px'; }
  };
  try { place(); soundTip.t = setInterval(() => { if (!document.hidden) place(); }, 800); } catch (e) { report(e); }
}
export function applyAudio() { const s = data().settings; audio.setVolumes({ music: s.music, sfx: s.sfx }); }
export function boot() {
  addEventListener('error', e => report(e.error || e.message)); addEventListener('unhandledrejection', e => report(e.reason));
  audio.onNeedTap(soundTip);   // 解鎖、切出去再回來都在 audio.js 自己處理
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { const w = [...document.querySelectorAll('#sheets .sheet-wrap')].pop(); if (w?._dismiss) w._close(); } });
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.dataset.quiet) audio.sfx('tap'); if (e.target.closest('[data-back]')) back(); });
  document.addEventListener('visibilitychange', () => lookNew()); addEventListener('pageshow', () => lookNew()); setInterval(() => lookNew(), 600000);
  applyAudio();
}
