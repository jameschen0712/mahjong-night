// 收藏：牌背、桌布、稱號、成就。點了就換上。
import { header, toast } from './app.js';
import { data, update, levelOf } from '../store.js';
import { BACKS, SKINS, tileBack, badge } from '../art/tiles-art.js';
import { tableSkin } from '../art/scenes.js';
import { TITLES } from '../content.js';
import { achievementList, myTitle, rewardsBetween } from '../progress.js';
import { on, icon, esc, tiles } from './pagekit.js';
import * as audio from '../audio.js';

const skins = new Map(), skin = id => { if (!skins.has(id)) skins.set(id, tableSkin(id)); return skins.get(id); };
const KIND = { back: '牌背', skin: '桌布', title: '稱號' };
export function mount(root, { tab = 'back' } = {}) {
  const l = levelOf(data().xp), next = rewardsBetween(l.level, 30).find(x => x.type !== 'title');
  let cur = tab;
  root.innerHTML = `${header('收藏')}<div class="page">
    <section class="wd-me">${badge(l.level, { w: 72 })}<div><b class="sub" data-title></b><div class="bar"><i style="--v:${(l.into / l.need).toFixed(3)}"></i></div><small class="muted">${l.level >= 30 ? '已經滿級' : `再 <b class="num">${l.need - l.into}</b> 經驗升級`}${next ? `，${next.level} 級送${KIND[next.type]}「${next.name}」` : ''}</small></div></section>
    <div class="seg" role="tablist">${[['back', '牌背'], ['skin', '桌布'], ['title', '稱號'], ['ach', '成就']].map(([k, t]) => `<button role="tab" data-tab="${k}">${t}</button>`).join('')}</div>
    <div class="stack wd-body"></div></div>`;
  const body = root.querySelector('.wd-body');
  const lock = lv => lv > l.level ? `<em class="wd-lock">${icon('lock')}${lv} 級</em>` : '';
  const on1 = b => b ? `<em class="wd-on">${icon('check')}使用中</em>` : '';
  const preview = () => { const s = data().settings, id = s.skin === 'auto' ? 'classic' : s.skin; return `<div class="wd-prev" aria-hidden="true">${skin(id)}<div class="tiles" style="--tw:34px">${tileBack(s.back).repeat(7)}</div>${tiles([4, 5, 6, 13, 13, 31, 41], { w: 40, kinds: true, wrap: 'tight' })}</div>`; };
  function show(k) {
    cur = k; const s = data().settings;
    root.querySelector('[data-title]').textContent = myTitle();
    root.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === k));
    if (k === 'back') body.innerHTML = preview() + `<div class="wd-grid">${BACKS.map(x => `<button class="wd-item press ${s.back === x.id ? 'on' : ''} ${x.unlockLevel > l.level ? 'locked' : ''}" data-back-id="${x.id}" data-lv="${x.unlockLevel}">${tileBack(x.id)}<b>${x.name}</b>${lock(x.unlockLevel) || on1(s.back === x.id)}</button>`).join('')}</div>`;
    else if (k === 'skin') body.innerHTML = preview() + `<div class="wd-grid skins"><button class="wd-item press ${s.skin === 'auto' ? 'on' : ''}" data-skin="auto" data-lv="1"><span class="wd-cloth auto">${['yard', 'market', 'temple', 'train'].map(i => `<i>${skin(i)}</i>`).join('')}</span><b>跟著場地換</b>${on1(s.skin === 'auto')}</button>${SKINS.map(x => `<button class="wd-item press ${s.skin === x.id ? 'on' : ''} ${x.unlockLevel > l.level ? 'locked' : ''}" data-skin="${x.id}" data-lv="${x.unlockLevel}"><span class="wd-cloth">${skin(x.id)}</span><b>${x.name}</b>${lock(x.unlockLevel) || on1(s.skin === x.id)}</button>`).join('')}</div>`;
    else if (k === 'title') { const now = s.title && s.title <= l.level ? s.title : 0; body.innerHTML = `<div class="wd-titles"><button class="wd-title press ${now ? '' : 'on'}" data-title-id="0" data-lv="1"><b>自動用最新的</b></button>${TITLES.map(t => `<button class="wd-title press ${now === t.level ? 'on' : ''} ${t.level > l.level ? 'locked' : ''}" data-title-id="${t.level}" data-lv="${t.level}"><small class="num">${t.level}</small><b>${esc(t.name)}</b>${t.level > l.level ? icon('lock') : ''}</button>`).join('')}</div>`; }
    else {
      const a = achievementList(), got = a.filter(x => x.at).length;
      a.sort((x, y) => (y.at ? 1 : 0) - (x.at ? 1 : 0) || y.at - x.at || y.have / y.goal - x.have / x.goal);
      body.innerHTML = `<p class="muted">拿到 <b class="num">${got}</b> / ${a.length}</p><ul class="wd-ach">${a.map(x => { const hid = x.hidden && !x.at; return `<li class="${x.at ? 'got' : ''}"><span class="wd-medal">${icon(hid ? 'help' : 'trophy')}</span><div><b>${hid ? '？？？' : esc(x.name)}</b><p>${hid ? '打著打著就會遇到' : esc(x.desc)}</p>${x.at || hid || x.goal === 1 ? '' : `<div class="wd-p"><div class="bar"><i style="--v:${(x.have / x.goal).toFixed(3)}"></i></div><small class="num">${x.have}/${x.goal}</small></div>`}</div></li>`; }).join('')}</ul>`;
    }
  }
  const wear = (b, f) => { if (+b.dataset.lv > l.level) { audio.sfx('bad', { gain: .5 }); toast(`${b.dataset.lv} 級就能用，還差 ${+b.dataset.lv - l.level} 級`); return; } const y = root.scrollTop; update(d => f(d.settings)); audio.sfx('discard'); show(cur); root.scrollTop = y; };
  on(root, {
    '[data-tab]': b => show(b.dataset.tab),
    '[data-back-id]': b => wear(b, s => { s.back = b.dataset.backId; }), '[data-skin]': b => wear(b, s => { s.skin = b.dataset.skin; }), '[data-title-id]': b => wear(b, s => { s.title = +b.dataset.titleId; }),
  });
  show(tab);
  return {};
}
