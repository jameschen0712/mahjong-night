// 帳號與同步：登入流程、什麼時候同步、設定頁與標題的帳號區塊。合併規則在 cloud-merge.js，同步步驟在 cloud.js。
// Firebase 套件只在這台連過帳號、或打開登入畫面時才載入。登入狀態和撲克練習室共用（同一個網域、同一個 Firebase 專案）。
//
// mode()：none 這個網址不能登入｜off 沒登入｜offer 撲克那邊已經登入，可以一鍵連結｜wait 正在確認登入狀態｜on 已連結
//         out 連過，但現在登出了｜other 連的是 A，現在登入的卻是 B（撲克那邊換了帳號），一定要玩家自己選
import { go, sheet, confirmBox, toast, current, report, holdNew } from './app.js';
import * as store from '../store.js';
import { esc, on } from './pagekit.js';
import { createCloud } from '../cloud.js';
import { ACHIEVEMENTS } from '../content.js';
import { rankTitle } from '../progress.js';

const SITE = 'https://jameschen0712.github.io/mahjong-night/';
const official = () => ['jameschen0712.github.io', 'localhost', '127.0.0.1'].includes(location.hostname);   // 本機只給自動測試用；資料由雲端的安全規則保護，和網域無關
const st = { user: null, known: false, ready: false, phase: 'idle', at: 0, msg: '', joining: false }, subs = new Set();
const tell = () => { for (const f of subs) try { f(); } catch (e) { report(e); } };
let B = null, loading = null, timer = 0, due = 0, retry = 0, dirty = false, stale = false, asked = 0;
const lazy = {}; for (const k of ['getProgress', 'updateProgress', 'getChunk', 'putChunk', 'dropChunk', 'sweep']) lazy[k] = (...a) => B[k](...a);
const busy = () => current() === 'table';
const cloud = createCloud({ backend: lazy, busy });
export const linked = () => cloud.link();
export function mode() {
  if (!official()) return 'none'; const c = cloud.link(), u = st.user;
  return c ? u ? u.uid === c.uid ? 'on' : 'other' : st.known ? 'out' : 'wait' : u ? 'offer' : 'off';
}
export const watch = f => { subs.add(f); return () => subs.delete(f); };

/** 先載好套件：按下登入時才能立刻開視窗，晚一步就會被當成彈出廣告擋掉。手機上 Firebase 要等第一次 onUser 之後才算準備好 */
export const prepare = () => !official() ? Promise.reject(new Error('site')) : loading ||= import('../cloud-backend.js').then(m => {
  B = m; setTimeout(() => { if (!st.ready) { st.ready = true; tell(); } }, 12000);
  m.onUser(u => { const was = st.user?.uid; st.user = u; st.known = st.ready = true; if (mode() === 'on') { st.at = cloud.link().at || 0; if (was !== u.uid && !st.joining) sync(); } else { clearTimeout(timer); timer = 0; st.phase = 'idle'; } tell(); });
  tell(); return m;
}).catch(e => { loading = null; throw e; });

// ───── App 內建瀏覽器 ─────
const UA = navigator.userAgent, isLine = /\bLine\//i.test(UA);
export const isApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
/** LINE、Facebook、Instagram 這類 App 裡面的瀏覽器：Google 不給登入，存檔也常常不保留 */
export const inApp = () => isLine || /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Barcelona|MicroMessenger|BytedanceWebview|musical_ly|TikTok|KAKAOTALK|LinkedInApp|Snapchat|Twitter|; wv\)/i.test(UA) || (/iPhone|iPad|iPod/.test(UA) && !/Safari\//.test(UA) && !isApp());
function guide() {
  const copyable = location.origin + location.pathname, who = /MicroMessenger/i.test(UA) ? '微信' : /Instagram/i.test(UA) ? 'Instagram' : /FB/.test(UA) ? 'Facebook' : isLine ? 'LINE' : '這個 App';
  const s = sheet({ title: '換到手機的瀏覽器', html: `<p>Google 不讓人在 ${who} 裡面登入。換到 Safari 或 Chrome 打開就可以了。</p>
    ${isLine ? `<button class="btn main big wide press" data-out>用手機瀏覽器打開</button>` : `<ol class="ac-steps"><li>按右上角（有的在右下角）的 <b>⋯</b></li><li>選「<b>用瀏覽器開啟</b>」或「在 Safari 中打開」</li><li>到「設定」按「用 Google 登入」</li></ol>`}
    <button class="btn wide press" data-copy>複製網址</button><p class="muted">${who === '這個 App' ? '這裡' : `在 ${who} 裡`}打的進度不會自動帶過去。想帶走，先到「設定」存一份備份。</p>` });
  on(s.el, { '[data-out]': () => { store.save(); location.href = copyable + '?openExternalBrowser=1'; }, '[data-copy]': async () => { try { await navigator.clipboard.writeText(copyable); toast('網址複製好了，貼到瀏覽器打開'); } catch { toast(copyable.replace('https://', ''), 6000); } } });
}

// ───── 登入、換帳號、登出 ─────
const WHY = { 'auth/popup-blocked': '瀏覽器擋住了登入視窗。請允許彈出視窗再按一次', 'auth/network-request-failed': '連不上網路，請稍後再試', 'auth/unauthorized-domain': '這個網址不能登入，請用正式網址', 'auth/operation-not-supported-in-this-environment': '這個瀏覽器不能登入，請用 Safari 或 Chrome 打開', 'auth/web-storage-unsupported': '這個瀏覽器不能存檔，沒辦法登入' };
/** 一定要在點擊當下呼叫，前面不可以有任何等待 */
export async function login() {
  if (inApp()) return guide();
  if (!st.ready) { toast('正在準備登入，馬上就好'); prepare().catch(() => toast('連不上網路，請稍後再試')); return; }
  if (st.joining && Date.now() - asked < 6000) return;
  const p = B.login(), mine = asked = Date.now(); st.joining = true; tell();
  setTimeout(() => { if (asked !== mine || !st.joining) return; tell(); if (!document.hidden) toast(isApp() ? '登入視窗沒跳出來的話，用 Safari 或 Chrome 打開網址再登入' : '登入視窗沒跳出來的話，可以再按一次', 5000); }, 6100);
  let u; try { u = await p; } catch (e) {
    if (asked !== mine) return; st.joining = false; tell();
    if (!/popup-closed|cancelled-popup|user-cancelled/.test(e?.code || '')) { report(e); toast(WHY[e?.code] || '登入沒有成功，請再試一次', 4500); }
    return;
  }
  st.user = u; st.known = true; await connect(u); if (asked === mine) st.joining = false; tell();
}
/** 登入視窗還開著，或正在換帳號：這時候不可以重新整理 */
export const joining = () => st.joining && Date.now() - asked < 180000;
const mineHere = () => { const d = store.data(); return d.xp > 0 || (d.stats.hands || 0) > 0; };
async function connect(u) {
  try {
    const c = cloud.link();
    if (!c) cloud.join(u.uid, u.name);
    else if (c.uid !== u.uid) {
      const left = await cloud.pending();
      if (mineHere() && !await confirmBox(`換成「${u.name}」？`, `這台現在是「${c.name || '另一個帳號'}」的紀錄，換了之後這台會改放「${u.name}」的。${left.any ? `「${c.name || '原本帳號'}」還有${left.hands ? ` ${left.hands} 局` : '一些進度'}沒上傳，換了就會不見。想留著，先用原本的帳號登入同步一次。` : `「${c.name || '原本帳號'}」的紀錄都在雲端，登入回去就看得到。`}`, '換過去', '先不要', left.any)) return;
      await cloud.switchTo(u.uid, u.name);
    }
    await sync(true);
  } catch (e) { report(e); toast('登入沒有完成，請再試一次'); }
}
async function logout() {
  if (!await confirmBox('要登出嗎？', '撲克練習室也會一起登出，兩邊的紀錄都還在。這台的進度會留著，可以繼續打；重新登入就會接著同步。', '登出')) return;
  if (dirty || st.phase !== 'ok') await Promise.race([sync(), new Promise(r => setTimeout(r, 8000))]);
  clearTimeout(timer); timer = 0; try { await B.logout(); st.user = null; toast('登出了，進度還在這台'); } catch (e) { report(e); toast('登出沒有成功，請再試一次'); } tell();
}

// ───── 什麼時候同步 ─────
// 打完一局後幾秒；其他改動 30 秒內（牌桌上 3 分鐘內）；切出去時；切回來時；網路恢復時。已經排好更早的就不往後延。
// hold：額度用完或權限被拒，這段時間不管打幾局、切幾次畫面都不再去連（按「立刻同步」例外）
let hold = 0; const clock = () => performance.now();
export function later(ms) { ms = Math.max(ms, hold - clock()); if (mode() !== 'on' || (timer && due <= Date.now() + ms)) return; clearTimeout(timer); due = Date.now() + ms; timer = setTimeout(() => sync(), ms); }
const wake = () => { if (clock() >= hold) sync(); else later(0); };
export async function sync(hello) {
  clearTimeout(timer); timer = 0; if (mode() !== 'on') return;
  if (st.phase === 'wait' && busy()) return later(20000);   // 等玩家離開牌桌就好，不用一直去問雲端
  const uid = st.user.uid; st.phase = 'busy'; st.msg = ''; dirty = false; tell();
  try {
    const r = await cloud.sync(uid); if (st.user?.uid !== uid) return; retry = hold = 0;
    if (r.type === 'other' || r.type === 'away') { st.phase = 'idle'; return tell(); }
    if (r.type === 'later') { st.phase = 'wait'; dirty = true; later(20000); return tell(); }
    st.phase = 'ok'; st.at = Date.now();
    if (r.type === 'erased') toast('這個帳號在別台清除了全部進度，這台也跟著清空了', 5000);
    else if (hello) toast(`${st.user.name}，紀錄同步好了`, 3000);
    else if (!busy() && (r.level || r.gained?.length)) toast(r.level ? `兩台加起來，升到 ${r.level} 級「${rankTitle(r.level)}」` : `兩台加起來，解鎖成就「${ACHIEVEMENTS.find(a => a.id === r.gained[0])?.name}」`, 3500);
    if (r.changed || r.type === 'erased' || hello) redraw(); if (dirty) later(30000);
  } catch (e) {
    if (st.user?.uid !== uid) return; const code = e?.code || ''; console.warn('[cloud]', code || e); dirty = true;
    st.phase = navigator.onLine === false || /unavailable|timeout|network|unknown/.test(code) || /fetch|network|load failed/i.test(e?.message || '') ? 'offline' : 'error';
    st.msg = /resource-exhausted/.test(code) ? '今天的免費額度用完了，之後會自動補上。' : /permission-denied|unauthenticated|user-token-expired/.test(code) ? '登入過期了，請登出再登入一次。' : '';
    if (/resource-exhausted|permission-denied/.test(code)) hold = clock() + 1800000;
    later(Math.min(600000, 15000 * 2 ** retry++)); if (hello) toast('登入了，但還沒同步成功，會自動再試', 3500);
  }
  tell();
}
/** 別台的紀錄進來了：重畫目前這一頁（牌桌、重播、開著抽屜、正在打字時不動） */
function redraw() {
  const s = current(), root = document.getElementById('screen'); stale = !!document.querySelector('#sheets .sheet-wrap');
  if (stale || !['title', 'career', 'log', 'settings', 'wardrobe'].includes(s) || document.activeElement?.matches?.('input:not([type=checkbox]):not([type=range])')) return;
  const y = root?.scrollTop || 0; go(s, {}, { back: true }).then(() => { const r = document.getElementById('screen'); if (r && y) r.scrollTop = y; });
}
export function start() {
  if (!official()) return; holdNew(joining);
  store.onSave(why => { dirty = true; if (why === 'hand') later(5000); else later(busy() ? 180000 : 30000); });
  addEventListener('online', () => { if (cloud.link() && !B) prepare().catch(() => {}); else wake(); });
  document.addEventListener('visibilitychange', () => { if (mode() !== 'on') return; if (document.hidden ? dirty : Date.now() - st.at > 60000) wake(); });
  const load = n => prepare().catch(() => { st.phase = 'offline'; tell(); setTimeout(() => { if (!B) load(n + 1); }, Math.min(300000, 15000 * 2 ** n)); });
  if (cloud.link()) setTimeout(() => load(0), 1200);
}

// ───── 清除與備份（設定頁用） ─────
const attached = () => ['on', 'wait'].includes(mode());
export function eraseText() {
  const c = cloud.link();
  return attached() ? '等級、生涯、成就和牌譜都會不見。雲端的麻將紀錄會一起刪掉，登入同一個帳號的其他手機、電腦也會清空。撲克練習室的紀錄不受影響。沒辦法復原。'
    : c ? `只清掉這台裝置的進度。現在沒有登入，「${c.name}」在雲端的紀錄不會動，之後登入就會回來。` : '等級、生涯、成就和牌譜都會不見，沒辦法復原。';
}
export async function erase() { await cloud.erase(attached()); dirty = true; sync(); tell(); }
export const importText = () => cloud.link() ? '備份會和現在的進度合在一起：數字留比較高的，牌譜兩邊都留。同步之後，雲端和其他裝置也會一樣。' : '現在的進度會換成備份裡的。';
export async function importAll(text) {
  if (!cloud.link()) return store.importAll(text);
  if (mode() === 'on') await Promise.race([sync(), new Promise(r => setTimeout(r, 8000))]);   // 先把這台還沒上傳的送出去，合併才不會少算
  await cloud.restore(text); sync();
}

// ───── 畫面 ─────
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? '剛剛' : m < 60 ? `${m} 分鐘前` : m < 1440 ? `${Math.round(m / 60)} 小時前` : `${Math.round(m / 1440)} 天前`; };
const status = () => st.phase === 'busy' ? '同步中…' : st.phase === 'wait' ? '離開牌桌後會繼續同步' : st.phase === 'offline' ? '現在連不上。可以繼續玩，連上後會自動補傳。' : st.phase === 'error' ? st.msg || '還沒同步成功，會自動再試。紀錄都在這台。' : st.at ? `已同步，${ago(st.at)}` : '準備同步';
const G = '<svg class="ac-g" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92a8.78 8.78 0 0 0 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>';
/** 帳號區塊的內容；設定頁與標題的抽屜共用 */
function body() {
  const m = mode(), c = cloud.link(), u = st.user, lock = st.joining && Date.now() - asked < 6000, wait = !inApp() && !st.ready;
  const btn = (t, cls = 'main') => `<button class="btn ${cls} wide press ac-in" data-login ${lock ? 'disabled' : ''}>${G}<span>${lock ? '在跳出來的視窗登入' : wait ? '正在準備登入' : t}</span></button>`;
  const why = '<p class="muted">等級、生涯、成就、造型和牌譜都會跟著帳號走，手機和電腦接著打。只有你自己讀得到。</p>';
  if (m === 'none') return `<p class="muted">正式網址可以用 Google 登入，換手機也接得上。這裡的進度只存在這台。</p><a class="btn wide press" href="${SITE}" target="_blank" rel="noopener">打開正式網址</a>`;
  if (m === 'on') return `<div class="ac-me"><span class="ac-face">${esc((u.name || '?').slice(0, 1))}</span><span><b>${esc(u.name)}</b><small>${esc(u.email)}</small></span></div>
    <p class="ac-st ${['offline', 'error'].includes(st.phase) ? 'bad' : ''}" role="status">${status()}</p><div class="row"><button class="btn press" data-sync ${st.phase === 'busy' ? 'disabled' : ''}>立刻同步</button><button class="btn ghost press" data-logout>登出</button></div>`;
  if (m === 'offer') return `<p>這個瀏覽器已經登入了 <b>${esc(u.name)}</b><small class="ac-mail">${esc(u.email)}・和撲克練習室共用登入</small></p><button class="btn main wide press" data-use>用「${esc(u.name)}」的帳號同步</button>${why}${btn('改用別的 Google 帳號', 'ghost')}`;
  if (m === 'other') return `<p class="ac-st bad" role="status">先停止同步，等你選一個</p><p>這台的紀錄是「<b>${esc(c.name)}</b>」的，但現在登入的是「<b>${esc(u.name)}</b>」，可能是在撲克練習室換了帳號。</p>${btn(`登入「${esc(c.name)}」，接著同步`)}<button class="btn wide press" data-use>這台換成「${esc(u.name)}」的紀錄</button>`;
  if (m === 'wait') return `<div class="ac-me"><span class="ac-face">${esc((c.name || '?').slice(0, 1))}</span><span><b>${esc(c.name)}</b></span></div><p class="ac-st ${st.phase === 'offline' ? 'bad' : ''}" role="status">${st.phase === 'offline' ? status() : '正在確認登入狀態'}</p>`;
  if (m === 'out') return `<p>「<b>${esc(c.name)}</b>」已經登出，進度還在這台，可以照常玩。${c.at ? `上次同步是${ago(c.at)}。` : ''}</p>${btn('登入，接著同步')}`;
  return why + btn('用 Google 登入');
}
/** 把帳號區塊放進 el，會自己更新。回傳停止更新的函式 */
export function panel(el) {
  let was = ''; const draw = () => { const h = body(); if (h !== was) el.innerHTML = was = h; }; draw();
  on(el, { '[data-login]': () => { login(); }, '[data-use]': () => { if (st.user) { st.joining = true; asked = Date.now(); connect(st.user).finally(() => { st.joining = false; tell(); }); } }, '[data-sync]': () => sync(), '[data-logout]': logout });
  if (official() && !inApp()) prepare().catch(() => { toast('連不上網路，登入要等一下再試'); });
  const off = watch(draw), t = setInterval(draw, 15000); return () => { off(); clearInterval(t); };
}
export function openPanel() {
  if (mode() === 'off' && inApp()) return guide();
  let off; const s = sheet({ title: '帳號與同步', html: '<div class="ac stack"></div>', onClose: () => { off?.(); if (stale) setTimeout(redraw, 0); } }); off = panel(s.el.querySelector('.ac'));
}
/** 標題上的一行小字 */
export function entry(el) {
  const draw = () => {
    const m = mode(), bad = ['out', 'other'].includes(m) || m === 'on' && st.phase === 'error'; el.hidden = m === 'none';
    const t = { off: '登入，換手機也接得上', offer: '登入，換手機也接得上', wait: '確認登入中', out: '已登出，還沒同步', other: '帳號不一樣，點這裡選', on: st.phase === 'busy' ? '同步中' : st.phase === 'offline' ? '離線，連上後自動補傳' : st.phase === 'error' ? '還沒同步，會自動再試' : st.at ? `已同步・${ago(st.at)}` : '準備同步' }[m];
    const h = `<i class="ac-dot ${bad ? 'bad' : m === 'on' && st.phase !== 'offline' ? 'on' : ''}"></i><span>${t}</span>`; if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
  };
  if (dirty) later(3000);   // 剛離開牌桌：整場結算的進度也送上去
  draw(); el.onclick = openPanel; const off = watch(draw), t = setInterval(draw, 30000); return () => { off(); clearInterval(t); };
}
