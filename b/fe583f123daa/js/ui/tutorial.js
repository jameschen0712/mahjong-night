// 新手教學：照 TUTORIAL 腳本一步一步互動。做對才往下，做錯給提示，隨時可以離開。
import { go, confirmBox } from './app.js';
import { TUTORIAL } from '../content.js';
import { kindOf, nameOf, sortIds } from '../tiles.js';
import { onTutorial } from '../progress.js';
import { data } from '../store.js';
import { portrait } from '../art/characters.js';
import { icon, on, tiles, tileFace, esc, celebrate, handFit } from './pagekit.js';
import { enter } from './career.js';
import * as audio from '../audio.js';
import * as fx from '../fx.js';

const POS = ['你', '下家', '對家', '上家'], WHO = [null, 'ming', 'meiling', 'hao'], once = {}, head = k => WHO[k] ? once[k] ||= `<span class="avatar">${portrait(WHO[k], 'idle')}</span>` : '';
export function mount(root) {
  let i = 0, solved = false, picked = new Set(), dead = false;
  root.innerHTML = `<div class="tu-top"><button class="btn small ghost press" data-quit>${icon('close')}離開</button><div class="tu-prog" aria-hidden="true">${TUTORIAL.map(() => '<i></i>').join('')}</div><small class="num" data-n></small></div>
    <div class="tu-coach"><span class="tu-face"></span><div class="tu-say" aria-live="polite"><b></b><p></p></div></div><div class="tu-desk"></div><div class="tu-hand"></div><div class="tu-act"></div>`;
  const $ = s => root.querySelector(s), desk = $('.tu-desk'), hand = $('.tu-hand'), actEl = $('.tu-act');
  const face = m => { $('.tu-face').innerHTML = portrait('grandma', m); };
  const say = (title, text, cls = '') => { const e = $('.tu-say'); e.className = 'tu-say ' + cls; e.innerHTML = `<b>${esc(title)}</b><p>${esc(text)}</p>`; };
  const canTap = (st, id) => !solved && (st.action.type === 'tapTile' || st.action.type === 'discard') && id != null;
  const good = (st, id) => st.action.type === 'tapTile' ? st.action.kinds.includes(kindOf(id)) : st.action.type === 'discard' && st.action.ids.some(x => kindOf(x) === kindOf(id));

  /** 做對之後的樣子：打出的牌進牌河、碰吃的牌攤開，讓人看到自己做了什麼 */
  function after(st) {
    const a = st.action, ids = a.ids || [], rest = st.hand.filter(x => !ids.includes(x));
    if (a.type === 'discard') return { ...st, hand: st.drawn == null ? rest : [...rest, st.drawn], drawn: null, rivers: st.rivers.map((x, k) => k ? x : [...x, ids[0]]), fresh: ids[0] };
    if (a.type === 'pong' || a.type === 'chi') return { ...st, hand: rest, offer: null, melds: [...st.melds, { type: a.type, tiles: sortIds([...ids, st.offer.id]), fresh: true }] };
    if (a.type === 'tsumo') return { ...st, hand: [...st.hand, st.drawn], drawn: null, won: st.drawn };
    return st;
  }
  function deskHtml(st) {
    if (st.showcase) return st.flowers ? `<div class="tu-show"><small>花牌</small>${tiles(st.flowers, { w: 34 })}</div>` : '';
    const r = (st.rivers || [[], [], [], []]).map((x, k) => st.offer?.from === k ? [...x, st.offer.id] : x);
    const col = k => `<div class="tu-r tr${k} ${st.offer?.from === k ? 'hot' : ''}"><span class="tu-who">${head(k)}<small>${POS[k]}</small></span>${tiles(r[k], { w: r[k].length > 4 ? 'var(--tur5, 22px)' : 'var(--tur, 30px)', cls: (id, n) => st.offer?.from === k && n === r[k].length - 1 ? 'offer' : id === st.fresh ? 'fresh' : '' })}</div>`;
    return `<div class="tu-table ${st.target === 'river' ? 'focus' : ''}">${[2, 3, 1, 0].map(col).join('')}<div class="tu-mid" aria-hidden="true"><svg viewBox="0 0 60 60"><path d="M36.2 53.2A24 24 0 1 0 18 50.8"/><path d="M14.2 42.6L18 50.8L9 51.6"/></svg><b>輪流<br>打牌</b></div></div>`;
  }
  function handHtml(st) {
    const tag = 'button', cls = id => `${solved && good(st, id) && st.action.type === 'tapTile' || id === st.won ? 'win' : ''}`;
    const row = (ids, o = {}) => tiles(ids, { w: 'var(--tuw)', tag, cls, attr: id => `data-t="${id}" aria-label="${nameOf(kindOf(id))}" ${canTap(st, id) ? '' : 'tabindex="-1"'}`, ...o });
    const melds = (st.melds || []).length ? `<div class="tu-melds">${st.melds.map(m => `<span class="${m.fresh ? 'fresh' : ''}"><small>${m.type === 'chi' ? '吃' : '碰'}</small>${tiles(m.tiles, { w: 32, wrap: 'tight' })}</span>`).join('')}</div>` : '';
    if (st.groups) return `<div class="tu-groups">${st.groups.map(g => `<span>${row(g, { wrap: 'tight' })}</span>`).join('')}</div>`;
    const all = sortIds(st.hand); if (st.drawn != null) all.push(st.drawn);
    const big = st.showcase && all.length <= 9 ? { per: all.length === 9 ? 3 : 4, w: 64 } : null;   // 認牌的步驟：一門一排，放大看清楚
    const fit = big ? { w: `min(${big.w}px, calc((100vw - 90px) / ${big.per}), calc(9.5 * var(--vh)))`, style: `--per:${big.per}` } : handFit(all.length);
    return `${melds}${tiles(all, { ...fit, tag, wrap: 'hand-fit tu-row', cls: (id, n) => `${cls(id)} ${id === st.drawn && n === all.length - 1 ? 'drawn' : ''}`, attr: id => `data-t="${id}" aria-label="${nameOf(kindOf(id))}" ${canTap(st, id) ? '' : 'tabindex="-1"'}` })}`;
  }
  function actHtml(st) {
    if (solved) return `<button class="btn main big wide press" data-next>${i === TUTORIAL.length - 1 ? '學會了' : '下一步'}${icon('next')}</button>`;
    const t = st.action.type;
    if (t === 'pong' || t === 'chi') return `<div class="row"><button class="btn big press" data-no>過</button><button class="btn cyan big press tu-claim" data-do>${t === 'pong' ? '碰' : '吃'}${tiles(sortIds([...st.action.ids, st.offer.id]), { w: 24, wrap: 'tight' })}</button></div>`;
    if (t === 'tsumo') return `<button class="btn red big wide press" data-do>自摸</button>`;
    if (t === 'pickWaits') return `<p class="tu-ask">${esc(st.task)}</p><div class="tu-pick">${st.choices.map(k => `<button class="tu-c press ${picked.has(k) ? 'on' : ''}" data-c="${k}" aria-pressed="${picked.has(k)}" aria-label="${nameOf(k)}">${tileFace(k)}</button>`).join('')}</div><button class="btn main big wide press" data-ok ${picked.size ? '' : 'disabled'}>選好了</button>`;
    return `<p class="tu-tip">${icon('hint')}${esc(st.task)}</p>`;
  }
  function paint() {
    const st = solved ? after(TUTORIAL[i]) : TUTORIAL[i];
    desk.innerHTML = deskHtml(st); hand.innerHTML = handHtml(st); hand.className = `tu-hand ${st.groups || st.showcase ? 'show' : ''} ${solved ? '' : ['tapTile', 'discard'].includes(st.action.type) ? 'live' : ''}`; actEl.innerHTML = actHtml(st);
    root.classList.toggle('lone', !!st.showcase);
    $('[data-n]').textContent = `${i + 1}/${TUTORIAL.length}`;
    root.querySelectorAll('.tu-prog i').forEach((e, k) => { e.className = k < i || (k === i && solved) ? 'on' : k === i ? 'now' : ''; });
  }
  function step(n) { fx.skip(); i = n; solved = false; picked = new Set(); const st = TUTORIAL[i]; face('idle'); say(st.title, st.text); paint(); root.scrollTop = 0; }
  function win() {
    const st = TUTORIAL[i]; solved = true; face(st.action.type === 'tsumo' ? 'win' : 'happy'); say(st.ok, '', 'ok');
    audio.sfx({ pong: 'pong', chi: 'chi', tsumo: 'tsumo', discard: 'discard' }[st.action.type] || 'good'); if (st.id === 'chiDiscard') audio.sfx('tenpai');
    paint(); if (st.action.type === 'tsumo') fx.confetti();
  }
  function miss(el) { const st = TUTORIAL[i]; face('think'); say(st.title, st.wrong || st.text, 'no'); audio.sfx('bad', { gain: .6 }); el?.animate?.([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], 200); }
  function finish() {
    const r = onTutorial(); audio.sfx('star'); face('win'); say('可以上桌了', '忘記也沒關係，牌桌上有聽牌提示，隨時能問教練。', 'ok');
    root.classList.add('lone'); desk.innerHTML = ''; hand.className = 'tu-hand show'; hand.innerHTML = tiles([1, 2, 3, 12, 13, 14, 31, 31], { w: 38, kinds: true, wrap: 'tight' });
    actEl.innerHTML = `<div class="stack"><button class="btn main big wide press" data-first>${icon('play')}去阿嬤家，打第一場</button><div class="row"><button class="btn press" data-drill>先練幾題</button><button class="btn press" data-home>回首頁</button></div></div>`;
    root.querySelectorAll('.tu-prog i').forEach(e => { e.className = 'on'; }); celebrate(r);
  }
  on(root, {
    '[data-quit]': async () => { if (i > 0 && i < TUTORIAL.length - 1 && !data().tutorialDone && !await confirmBox('先離開教學？', '下次可以從首頁或「規則」再進來。', '離開', '繼續學')) return; if (!dead) go('title'); },
    '[data-next]': () => i === TUTORIAL.length - 1 ? finish() : step(i + 1),
    '[data-do]': win,
    '[data-no]': b => miss(b),
    '[data-c]': b => { const k = +b.dataset.c; picked.has(k) ? picked.delete(k) : picked.add(k); audio.sfx('sort'); actEl.innerHTML = actHtml(TUTORIAL[i]); },
    '[data-ok]': b => { const w = TUTORIAL[i].action.kinds; if (w.length === picked.size && w.every(k => picked.has(k))) win(); else miss(b); },
    '[data-t]': b => { const st = TUTORIAL[i], id = +b.dataset.t; if (!canTap(st, id)) { if (!solved && st.action.type === 'tsumo') miss(b); return; } good(st, id) ? win() : miss(b); },
    '[data-first]': () => enter('yard', false, { type: 'hands', n: 4 }), '[data-drill]': () => go('drill', { kind: 'wait' }), '[data-home]': () => go('title'),
  });
  audio.music('drill'); step(0);
  return { unmount: () => { dead = true; } };
}
