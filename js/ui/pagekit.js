// 頁面組共用小零件：頭像、牌排、星星、場景底圖、開桌（含「有一桌還沒打完」的確認）、解鎖提示。
import { go, sheet, esc, toast } from './app.js';
import { data, update } from '../store.js';
import { icon, tileFace } from '../art/tiles-art.js';
import { portrait } from '../art/characters.js';
import { scene, thumb } from '../art/scenes.js';
import { kindOf } from '../tiles.js';
import { VENUE_BY_ID, CHAR_BY_ID } from '../content.js';
import * as audio from '../audio.js';
import * as fx from '../fx.js';

export { icon, tileFace, esc };
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
export const sceneBg = (id, cls = 'dim') => `<div class="bg ${cls}">${once('s' + id, () => scene(id))}</div>`;
export const thumbOf = id => once('t' + id, () => thumb(id));
export const avatar = (id, s = 56, mood = 'idle') => CHAR_BY_ID[id] ? `<span class="avatar" style="--s:${s}px">${portrait(id, mood)}</span>` : `<span class="avatar avatar-me" style="--s:${s}px"><b>${esc((data().name || '你').slice(0, 1))}</b></span>`;
export const charName = id => id ? CHAR_BY_ID[id]?.name || id : data().name || '你';
/** 一排牌。list：實體 id 陣列；opt.kinds=true 代表 list 是 kind；cls(id,i) 可加 class；tag 'button' 可點（data-i data-id） */
export function tiles(list, { w = 34, kinds = false, cls, tag = 'span', attr, wrap = '', style = '' } = {}) {
  return `<div class="tiles ${wrap}" style="--tw:${typeof w === 'number' ? w + 'px' : w};${style}">${list.map((id, i) => `<${tag} class="pt ${cls?.(id, i) || ''}" data-i="${i}" data-id="${id}" ${tag === 'button' ? 'data-quiet="1"' : ''} ${attr?.(id, i) || ''}>${tileFace(kinds ? id : kindOf(id))}</${tag}>`).join('')}</div>`;
}
/** 手牌排列：10 張內一排，再多就平均分兩排。side＝左右留白 px，max＝每張最大寬 */
export const handFit = (n, side = 38, max = 52) => { const per = n <= 10 ? Math.max(9, n) : Math.ceil(n / 2); return { w: `min(calc((100vw - ${side}px) / ${Math.max(9, per)}), ${max}px)`, wrap: 'hand-fit', style: `--per:${per}` }; };
export const MELD = { chi: '吃', pong: '碰', kong: '明槓', ankong: '暗槓', addkong: '加槓' };
export const meldsHtml = (ms, w = 26) => ms.map(m => `<span class="meld"><small>${MELD[m.type]}</small>${tiles(m.tiles, { w, wrap: 'tight' })}</span>`).join('');
export const stars = (n, max = 3, cls = '') => `<span class="stars ${cls}" role="img" aria-label="${n} 顆星，共 ${max} 顆">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}">${icon(i < n ? 'star' : 'starEmpty')}</i>`).join('')}</span>`;
export const GRADE = { good: '好棋', ok: '可以', minor: '小失誤', bad: '失誤' };
export const gradeChip = g => `<span class="chip ${g}">${GRADE[g] || g}</span>`;
export const pts = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US');
export function when(t) {
  const d = new Date(t), now = new Date(), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((day(now) - day(d)) / 864e5);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return n <= 0 ? `今天 ${hm}` : n === 1 ? `昨天 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}
export const MODE = { career: '生涯', boss: '魔王桌', free: '自由桌', retry: '重打' };
/** 事件代理：on(root, {'[data-x]': (el, e) => …}) */
export function on(root, map, type = 'click') {
  root.addEventListener(type, e => { for (const sel in map) { const el = e.target.closest(sel); if (el && root.contains(el) && !el.disabled) { map[sel](el, e); return; } } });
}
/** 進行中的牌局摘要；沒有就 null */
export function matchInfo() {
  const m = data().match; if (!m || m.status === 'over') return null;
  const venue = VENUE_BY_ID[m.venue];
  return { venue, mode: m.mode, text: [MODE[m.mode], venue?.name, m.handNo && m.mode !== 'retry' ? `第 ${m.handNo} 局` : ''].filter(Boolean).join('・') };
}
/** 開新桌。有未完成的牌局會先問；next 可換成先播劇情等其他畫面 */
export function startTable(params, open = () => go('table', params)) {
  const m = matchInfo();
  if (!m || params.mode === 'retry') return open();   // 重打另外存，不會動到還沒打完的那一桌
  const s = sheet({ title: '有一桌還沒打完', cls: 'confirm', html: `<p>${esc(m.text)}</p><p class="muted">開新的一桌，舊的那桌就不留了。</p><div class="stack"><button class="btn main press" data-k>${icon('play')}繼續那一桌</button><button class="btn ghost press" data-n>開新的</button></div>` });
  on(s.el, { '[data-k]': () => { s.close(); go('table', { resume: true }); }, '[data-n]': () => { s.close(); update(d => { d.match = null; }); open(); } });
}
/** 顯示 progress 回傳的成就與升級 */
export function celebrate(r) {
  if (!r) return;
  const q = [];
  if (r.levelUp) q.push(['level', `升到 ${r.levelUp.to} 級「${r.levelUp.title}」`]);
  for (const a of r.unlocked || []) q.push(['unlock', `成就「${a.name}」`]);
  q.forEach(([s, t], i) => setTimeout(() => { audio.sfx(s); toast(t, 2400); }, i * 2500));
  if (r.levelUp) fx.confetti();
}
/** 讓元素捲進可視範圍（只捲自己的捲動區） */
export const reveal = (el, block = 'nearest') => el?.scrollIntoView({ block, behavior: data().settings.reduced ? 'auto' : 'smooth' });
