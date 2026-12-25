// 牌譜列表。點一列直接進重播；上方固定放弱點報告入口。
import { go, header, report } from './app.js';
import { hands } from '../store.js';
import { VENUE_BY_ID } from '../content.js';
import { avgOf } from '../progress.js';
import { matchScore } from '../coach-score.js';
import { icon, on, pts, when, charName, MODE, tiles, esc } from './pagekit.js';
import * as audio from '../audio.js';

export const isMiss = j => j.grade === 'minor' || j.grade === 'bad';
/** 台數含莊家台，和結算頁一致 */
export const fullTai = w => (w?.tai ?? 0) + (w?.dealerTai || 0);
/** 這局對玩家來說的結果：[字, 樣式, 說明] */
export function outcome(h) {
  const r = h.result || {}, w = (r.winners || []).find(x => x.seat === 0), who = r.winners?.[0] ? charName(h.seats?.[r.winners[0].seat - 1]) : '';
  if (w) return r.type === 'tsumo' ? ['自摸', 'win', `${fullTai(w)} 台`] : ['胡', 'win', `${fullTai(w)} 台`];
  if (r.type === 'exhaust') return ['流局', 'even', '沒有人胡'];
  if (r.type === 'ron' && r.loser === 0) return ['放槍', 'lose', `${who}胡 ${fullTai(r.winners[0])} 台`];
  return r.type === 'tsumo' ? ['被自摸', 'lose', `${who} ${fullTai(r.winners[0])} 台`] : ['旁觀', 'even', `${who}胡 ${fullTai(r.winners?.[0])} 台`];
}
const FILTER = [['all', '全部', () => true], ['miss', '有失誤', h => h.judges?.some(isMiss)], ['win', '有胡', h => outcome(h)[1] === 'win'], ['gun', '放槍', h => outcome(h)[0] === '放槍']];
let last = 'all';
export function mount(root, { filter } = {}) {
  if (filter) last = filter;
  let all = [], shown = 30, dead = false;
  root.innerHTML = `${header('牌譜')}<div class="page"><button class="lg-report card tap press" data-report>${icon('chart')}<span><b>弱點報告</b><small data-sum>看看最常虧在哪裡</small></span>${icon('next')}</button>
    <div class="seg">${FILTER.map(([k, t]) => `<button data-f="${k}">${t}</button>`).join('')}</div><div class="list lg-list"></div></div>`;
  const list = root.querySelector('.lg-list');
  const row = h => {
    const [t, c, sub] = outcome(h), avg = avgOf(h.judges), n = (h.judges || []).filter(isMiss).length, win = (h.result?.winners || []).find(w => w.seat === 0) || h.result?.winners?.[0], d = h.delta?.[0] ?? h.result?.delta?.[0] ?? 0;
    return `<button class="lg-row press" data-id="${h.id}"><span class="lg-res ${c}">${t}</span><span class="lg-mid"><b>${VENUE_BY_ID[h.venue]?.name || '牌桌'}</b><small>${MODE[h.mode] || ''}・${when(h.t)}</small><small class="lg-sub">${win?.winId != null ? tiles([win.winId], { w: 16 }) : ''}${esc(sub)}</small></span>
      <span class="lg-num"><b class="num ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${pts(d)}</b>${avg === null ? '' : `<small>決策 ${Math.round(avg)}</small>`}${n ? `<i class="chip minor">${n} 個失誤</i>` : avg === null ? '' : `<i class="chip good">無失誤</i>`}</span></button>`;
  };
  function paint() {
    root.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === last));
    const a = all.filter(FILTER.find(f => f[0] === last)[2]);
    list.innerHTML = a.length ? a.slice(0, shown).map(row).join('') + (a.length > shown ? '<button class="btn ghost press" data-more>再看更早的</button>' : '')
      : all.length ? `<div class="empty">${{ miss: '最近沒有失誤，漂亮。', win: '還沒有胡牌的紀錄。', gun: '還沒放過槍，守得很好。' }[last] || ''}</div>`
        : `<div class="empty stack"><p>還沒有牌譜。<br>打完一局，這裡就會自動記下來。</p><button class="btn main press" data-play>去打一局</button></div>`;
  }
  hands().then(a => {
    if (dead) return; all = a.filter(h => h.mode !== 'retry');
    const avg = matchScore(all.slice(0, 20).map(h => h.judges || []));
    if (avg !== null) root.querySelector('[data-sum]').textContent = `最近 ${Math.min(20, all.length)} 局，決策平均 ${Math.round(avg)} 分`;
    paint();
  }).catch(e => { report(e); paint(); });
  on(root, {
    '[data-f]': b => { last = b.dataset.f; shown = 30; paint(); }, '[data-more]': () => { shown += 30; paint(); },
    '[data-id]': b => go('replay', { handId: b.dataset.id }), '[data-report]': () => go('report'), '[data-play]': () => go('career', { open: 'yard' }),
  });
  audio.music('title');
  return { unmount: () => { dead = true; } };
}
