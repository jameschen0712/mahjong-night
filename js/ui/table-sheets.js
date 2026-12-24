// 牌桌上的抽屜：選單（含設定）、教練提示、對手資訊、台數表。全部不離開牌局。
import { WINDS } from '../tiles.js';
import { CHAR_BY_ID } from '../content.js';
import { t, tk, meldHtml, pic, pts } from './table-view.js';
import { actionText, plain } from './table-hints.js';
import { sheet, esc, applyAudio } from './app.js';
import { data, save } from '../store.js';

export const SPEEDS = [[1, '1x'], [2, '2x'], [4, '瞬間']];
const seg = (key, label, opts, cur) => `<div class="set"><b>${label}</b><div class="seg" data-key="${key}">${opts.map(([v, n]) => `<button aria-pressed="${String(v) === String(cur)}" data-v="${v}">${n}</button>`).join('')}</div></div>`;
const sw = (key, label, on) => `<label class="switch"><input type="checkbox" data-sw="${key}" ${on ? 'checked' : ''}><i></i><span>${label}</span></label>`;

export function menuSheet({ onChange, onLeave, onClose, retry }) {
  const s = data().settings;
  const h = sheet({
    title: '休息一下', onClose, html: `<div class="row"><button class="btn ghost press" data-leave>${retry ? '結束重打' : '離開牌桌'}</button><button class="btn main press" data-close>繼續打牌</button></div><p class="muted">${retry ? '重打不會影響戰績。' : '離開會自動保留這一局，隨時可以接著打。'}</p>
      ${seg('speed', '速度', SPEEDS, s.speed)}${seg('tap', '出牌方式', [['double', '點兩下'], ['single', '點一下']], s.tap)}${seg('rows', '直式手牌', [[2, '兩排（大）'], [1, '一排']], s.rows)}
      <div>${sw('hints', '提示聽牌和有用的牌', s.hints)}${sw('coach', '每一手的即時評語', s.coach)}${sw('danger', '標示安全牌與危險牌', s.danger)}</div>
      <div class="set"><b>音樂</b><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-vol="music" aria-label="音樂音量"></div><div class="set"><b>音效</b><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" data-vol="sfx" aria-label="音效音量"></div>
      <button class="btn ghost press" data-tai>台數表</button>`,
  });
  h.el.addEventListener('click', e => {
    const b = e.target.closest('.seg button');
    if (b) { const p = b.parentElement, k = p.dataset.key; s[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; p.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); save(); onChange(k); }
    if (e.target.closest('[data-leave]')) { h.close(); onLeave(); }
    if (e.target.closest('[data-tai]')) taiSheet();
  });
  h.el.addEventListener('input', e => { const k = e.target.dataset.vol; if (k) { s[k] = +e.target.value; applyAudio(); save(); } const w = e.target.dataset.sw; if (w) { s[w] = e.target.checked; save(); onChange(w); } });
  return h;
}
const TAI = [['莊家', '1'], ['連 N 拉 N', '2N'], ['門清', '1'], ['自摸', '1'], ['門清自摸', '3'], ['獨聽', '1'], ['搶槓', '1'], ['槓上開花', '1'], ['海底撈月', '1'], ['河底撈魚', '1'], ['圈風', '1'], ['門風', '1'], ['中發白每組', '1'], ['正花每張', '1'], ['花槓', '2'], ['平胡', '2'], ['全求人', '2'], ['半求人', '1'], ['三暗刻', '2'], ['四暗刻', '5'], ['五暗刻', '8'], ['碰碰胡', '4'], ['小三元', '4'], ['大三元', '8'], ['小四喜', '8'], ['大四喜', '16'], ['混一色', '4'], ['清一色', '8'], ['字一色', '16'], ['嚦咕嚦咕', '8'], ['八仙過海', '8'], ['七搶一', '8'], ['地胡', '16'], ['天胡', '24']];
export const taiSheet = () => sheet({ title: '台數表', html: `<div class="tt">${TAI.map(([n, v]) => `<div><span>${n}</span><b>${v} 台</b></div>`).join('')}</div>` });

export function oppSheet(m, s) {
  const c = CHAR_BY_ID[m.seats[s - 1]], S = m.s; if (!c) return null;
  const dis = S.rivers[s].filter(x => !x.claimed).length;
  return sheet({ title: c.name, html: `<div class="op"><span class="avatar">${pic(c.id)}</span><div><h3>${esc(c.job)}</h3><p>${WINDS[(s - S.dealer + 4) % 4]}家${s === S.dealer ? '（莊家）' : ''}・${pts(m.points[s])} 點・手上 ${S.hands[s].length} 張</p><p>${esc(c.bio)}</p></div></div>
    <div class="paper"><b>怎麼對付</b><p>${esc(c.tell)}</p></div>
    <div class="set"><b>吃碰槓</b><div class="big-ms">${S.melds[s].map(meldHtml).join('') || '<span class="muted">還沒有</span>'}</div></div>
    <div class="set"><b>花牌 ${S.flowers[s].length} 張</b><div class="rvb">${S.flowers[s].map(i => t(i)).join('') || '<span class="muted">還沒有</span>'}</div></div>
    <div class="set"><b>打過的牌 ${dis} 張</b><div class="rvb">${S.rivers[s].map(x => t(x.id, x.claimed ? 'gone' : '')).join('') || '<span class="muted">還沒打牌</span>'}</div></div>` });
}

const actTiles = (a, v) => {
  if (!a || typeof a !== 'object') return '';
  if (a.t === 'discard' || a.t === 'addkong') return t(a.id); if (a.t === 'ankong') return tk(a.kind);
  if (a.t === 'chi' || a.t === 'pong') return [...a.ids, v.last.id].sort((x, y) => x - y).map(i => t(i)).join('');
  return v.last && a.t !== 'pass' && a.t !== 'tsumo' ? t(v.last.id) : '';
};
export function coachSheet({ advice, view: v, waits, act, live }) {
  const same = (a, b) => a && b && JSON.stringify(a) === JSON.stringify(b);
  const wt = waits?.length ? `<div class="set"><b>現在聽</b><div class="line">${waits.map(w => `<span class="wt2">${tk(w.k)}<span>剩 ${w.left} 張<br>${w.tai} 台</span></span>`).join('')}</div></div>` : '';
  if (!live) return sheet({ title: '教練', html: wt || '<p>現在還沒輪到你。輪到你選牌或有牌可以叫的時候，再來問我。</p><p class="muted">等待時可以先看看別人打了什麼、收了什麼花色。</p>' });
  const ops = (advice.options || []).filter(o => o.action).slice(0, 6); if (!ops.some(o => same(o.action, advice.best))) ops.unshift({ action: advice.best, label: '', why: '' });
  ops.sort((a, b) => same(b.action, advice.best) - same(a.action, advice.best));
  const h = sheet({ title: '教練怎麼看', html: `${wt}<div class="list">${ops.slice(0, 5).map((o, i) => `<div class="ad ${i ? '' : 'best'}"><span class="ts">${actTiles(o.action, v)}</span><b>${esc(actionText(o.action, v))}</b>${i ? '<span></span>' : `<button class="btn small main press" data-do>就這樣打</button>`}<p>${esc(plain(o.why || o.label))}</p></div>`).join('')}</div>` });
  h.el.querySelector('[data-do]')?.addEventListener('click', () => { h.close(); act(ops[0].action); });
  return h;
}
