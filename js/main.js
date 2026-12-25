// 進入點：載入存檔 → 掛牌面 sprite → 進標題（或網址 #畫面名）。window.__mj 為自動測試鉤子。
import { boot, go, superseded, lookNew, build, current, errors, report, toast, applyAudio } from './ui/app.js';
import * as store from './store.js';
import { mountSprite } from './art/tiles-art.js';
import * as fx from './fx.js';
import * as account from './ui/account.js';
import './ui/touch.js';

export const VERSION = '1.0.0';
// 牌桌掛載時會把自己的控制器放進 hook.table：{state(), legal(), act(a), autoplay(on), speed(x)}
export const hook = { table: null };
window.__mj = {
  version: VERSION, errors, hook,
  screen: () => current(), lookNew, build,
  go: (name, params) => go(name, params),
  state: () => hook.table?.state() ?? null,
  legal: () => hook.table?.legal() ?? [],
  act: a => hook.table?.act(a) ?? false,
  autoplay: on => { hook.auto = !!on; hook.table?.autoplay(!!on); return !!on; },
  speed: x => { hook.speed = x; hook.table?.speed(x); return x; },
  fxStats: () => fx.stats(),
};

function applyPrefs() {
  const s = store.data().settings;
  fx.reduced(s.reduced ? true : undefined);
  document.documentElement.classList.toggle('reduced', !!s.reduced);
}
async function init() {
  store.onLost(() => superseded());
  boot(); applyPrefs(); mountSprite();
  document.documentElement.dataset.debug = new URLSearchParams(location.search).get('debug') || '';
  await store.open(); applyPrefs(); applyAudio();   // 進度可能剛從備援處接回來
  if (!store.persistent()) toast('這個瀏覽器不讓存檔：可以玩，但關掉後進度不會留下', 5000);
  navigator.storage?.persist?.().catch(() => {}); account.start();
  const want = location.hash.slice(1); if (want) history.replaceState(null, '', location.pathname + location.search);
  // 牌桌上按重新整理：直接回到原本那一手
  let live = ''; try { live = sessionStorage.getItem('mj-table') || ''; } catch { /* 無痕模式 */ }
  const d = store.data();
  if (!want && live === 'retry' && d.retry?.m) await go('table', { mode: 'retry', resume: true });
  else if (!want && live === 'match' && d.match?.s) await go('table', { resume: true });
  else { if (d.retry) d.retry = null; await go(want && want !== 'title' ? want : 'title'); }
  if (!current()) { toast('首頁還沒準備好，先開一桌'); await go('table', { mode: 'free' }); }
  if (!current()) window.__stuck?.();
}
init().catch(e => { report(e); toast('啟動時出了點狀況，請重新整理'); });
