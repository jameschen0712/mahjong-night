// 自由桌：三個位子、場地、局數、底台一頁選完，直接開打。
import { header } from './app.js';
import { data, update } from '../store.js';
import { CHARS, CHAR_BY_ID, LINEUPS, VENUES } from '../content.js';
import { icon, esc, on, avatar, thumbOf, startTable } from './pagekit.js';
import * as audio from '../audio.js';

const LEN = [['4', '4 局'], ['8', '8 局'], ['r1', '一圈'], ['r4', '一將']];
const STAKES = [[50, 10], [100, 20], [300, 100]];
const LV = { easy: ['輕鬆', 'good'], mid: ['普通', 'lamp'], hard: ['厲害', 'bad'] };
const POS = ['下家', '對家', '上家'];
export function mount(root) {
  const d = data(), f = { venue: 'yard', len: '4', ...d.free }, r = { ...d.rules };
  let seats = (Array.isArray(f.seats) && f.seats.length === 3 && f.seats.every(c => CHAR_BY_ID[c]) ? f.seats : LINEUPS.free).slice(), at = 0;
  root.innerHTML = `${header('自由桌', `<button class="btn small ghost press" data-rand>${icon('replay')}隨機湊桌</button>`)}
  <div class="page">
    <section class="fr-table"></section>
    <p class="fr-key"><i class="lv-easy"></i>輕鬆<i class="lv-mid"></i>普通<i class="lv-hard"></i>厲害<small>先點上面的位子，再點人</small></p><section class="fr-cast">${CHARS.map(c => `<button class="fr-char press" data-c="${c.id}" aria-label="${c.name}，${LV[c.level][0]}">${avatar(c.id, 62)}<b>${c.name}</b><i class="lv lv-${c.level}">${LV[c.level][0]}</i></button>`).join('')}</section>
    <section class="stack"><h2 class="sub">打多久</h2><div class="seg" data-len>${LEN.map(([k, t]) => `<button data-l="${k}">${t}</button>`).join('')}</div><small class="muted" data-lenhint></small></section>
    <section class="stack"><h2 class="sub">在哪打</h2><div class="fr-venues">${VENUES.map(v => `<button class="press" data-v="${v.id}" aria-label="${v.name}">${thumbOf(v.id)}<b>${v.name.replace('收市後的', '').replace('榕樹下', '').replace('客廳', '').replace('招待所', '')}</b></button>`).join('')}</div></section>
    <section class="stack"><h2 class="sub">打多大</h2><div class="seg" data-stake>${STAKES.map(([b, u]) => `<button data-b="${b}" data-u="${u}">底 ${b}<br>每台 ${u}</button>`).join('')}</div><small class="muted" data-stakehint></small>
      <label class="switch"><input type="checkbox" data-multi ${r.multiRon ? 'checked' : ''}><i></i><span>一炮多響<br><small class="muted">關掉就是截胡，只有最近的一家能胡</small></span></label>
      <label class="switch"><input type="checkbox" data-kong ${r.kongUpper ? 'checked' : ''}><i></i><span>可以明槓上家<br><small class="muted">關掉後，上家打的牌只能吃或碰</small></span></label></section>
  </div><div class="foot"><div class="cr-foot"><button class="btn main big wide press" data-start>${icon('play')}開打</button></div></div>`;
  const $ = s => root.querySelector(s), box = $('.fr-table');
  const paint = () => {
    const c = CHAR_BY_ID[seats[at]];
    box.innerHTML = `<div class="fr-seats">${[2, 1, 0].map(i => `<button class="fr-seat fp${i} press ${i === at ? 'on' : ''}" data-s="${i}" aria-pressed="${i === at}">${avatar(seats[i], 74)}<span><small>${POS[i]}</small><b>${charName(seats[i])}</b></span></button>`).join('')}</div>
      <p class="fr-tell"><b>${c.name}</b><span class="chip ${LV[c.level][1]}">${LV[c.level][0]}</span>${esc(c.tell)}</p>`;
    root.querySelectorAll('[data-c]').forEach(b => { const i = seats.indexOf(b.dataset.c); b.classList.toggle('in', i >= 0); b.classList.toggle('on', i === at); });
    root.querySelectorAll('[data-l]').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === f.len));
    root.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === f.venue));
    root.querySelectorAll('[data-b]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.b === r.base && +b.dataset.u === r.unit));
    $('[data-lenhint]').textContent = { 4: '約 8 分鐘', 8: '約 16 分鐘', r1: '四個人都當過莊，約 20 分鐘', r4: '東南西北四圈，超過一小時' }[f.len];
    $('[data-stakehint]').textContent = `胡 3 台收 ${r.base + 3 * r.unit} 點`;
    update(x => { x.free = { ...x.free, ...f, seats: seats.slice() }; Object.assign(x.rules, r); });
  };
  const charName = id => CHAR_BY_ID[id].name;
  on(root, {
    '[data-s]': b => { at = +b.dataset.s; paint(); },
    '[data-c]': b => { const id = b.dataset.c, i = seats.indexOf(id); if (i === at) { at = (at + 1) % 3; } else if (i >= 0) { [seats[i], seats[at]] = [seats[at], seats[i]]; } else { seats[at] = id; at = (at + 1) % 3; } paint(); },
    '[data-l]': b => { f.len = b.dataset.l; paint(); }, '[data-v]': b => { f.venue = b.dataset.v; paint(); },
    '[data-b]': b => { r.base = +b.dataset.b; r.unit = +b.dataset.u; paint(); },
    '[data-rand]': () => { const p = CHARS.map(c => c.id); for (let i = p.length - 1; i; i--) { const j = Math.random() * (i + 1) | 0; [p[i], p[j]] = [p[j], p[i]]; } seats = p.slice(0, 3); at = 0; audio.sfx('dice'); paint(); },
    '[data-start]': () => startTable({ mode: 'free', venue: f.venue, seats, hands: f.len[0] === 'r' ? { type: 'round', n: +f.len[1] } : { type: 'hands', n: +f.len } }),
  });
  $('[data-kong]').onchange = e => { r.kongUpper = e.target.checked; paint(); };
  $('[data-multi]').onchange = e => { r.multiRon = e.target.checked; paint(); };
  paint(); audio.music('title');
  return {};
}
