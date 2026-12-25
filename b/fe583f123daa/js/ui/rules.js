// 規則：怎麼打、台數表（含牌例）、牌桌用語。
import { header, go } from './app.js';
import { GLOSSARY } from '../content.js';
import { data } from '../store.js';
import { onGlossary } from '../progress.js';
import { on, tiles, esc, icon, celebrate } from './pagekit.js';

const n = (s, b) => [...s].map(c => +c - 1 + b), m = s => n(s, 0), p = s => n(s, 9), b = s => n(s, 18), z = s => n(s, 27);
// 牌例：每段是一組（kind）
const EX = {
  平胡: [m('234'), m('678'), p('345'), p('567'), b('456'), b('88')], 碰碰胡: [m('222'), p('555'), p('888'), b('333'), z('111'), b('99')],
  混一色: [p('123'), p('456'), p('777'), p('99'), z('222'), z('666')], 清一色: [b('123'), b('234'), b('567'), b('678'), b('999'), b('55')],
  小三元: [z('555'), z('666'), z('77'), m('234'), p('678'), b('345')], 大三元: [z('555'), z('666'), z('777'), m('234'), p('678'), b('55')],
  小四喜: [z('111'), z('222'), z('333'), z('44'), m('345'), p('789')], 大四喜: [z('111'), z('222'), z('333'), z('444'), m('345'), p('55')],
  字一色: [z('111'), z('222'), z('555'), z('666'), z('777'), z('44')], 嚦咕嚦咕: [m('11'), m('44'), p('22'), p('77'), b('33'), b('66'), z('11'), z('555')],
  花槓: [[34, 35, 36, 37]], 三元牌: [z('555')], 獨聽: [b('46'), b('12'), z('5')],
};
const TAI_GROUP = [['最常見', ['莊家', '連N拉N', '門清', '自摸', '獨聽', '平胡', '三元牌', '圈風刻', '門風刻', '正花', '花槓']], ['要一點運氣', ['搶槓', '槓上開花', '海底撈月', '河底撈魚', '半求人', '全求人']], ['做牌', ['三暗刻', '碰碰胡', '混一色', '小三元', '四暗刻', '五暗刻']], ['傳說等級', ['清一色', '大三元', '小四喜', '嚦咕嚦咕', '八仙過海', '七搶一', '大四喜', '字一色', '地胡', '天胡']]];
const ex = (g, w = 22) => `<div class="ru-ex">${g.map(k => tiles(k, { w, kinds: true, wrap: 'tight' })).join('')}</div>`;
const HOW = () => `
  <article class="paper ru-goal"><h2 class="title">五組加一對，就胡了</h2>${ex([m('234'), p('678'), b('345'), p('444'), z('555'), b('99')], 24)}<p>三張連號或三張一樣算一組。手上平常 16 張，胡的那張是第 17 張。</p></article>
  <button class="btn main wide press" data-tut>${icon('hint')}跟著教學打一遍</button>
  <ol class="ru-steps">
    <li><b>摸一張，打一張</b><p>輪到你就從牌牆摸一張，再丟一張到牌河。摸到花牌會自動補。</p></li>
    <li><b>吃：只能吃上家</b><p>左邊那家打的牌，能跟你手上兩張連號，就可以吃。</p>${ex([p('78'), p('9')])}</li>
    <li><b>碰、槓：誰打的都行</b><p>手上有一對可以碰，有三張可以槓。槓完會多補一張。</p>${ex([b('55'), b('5')])}</li>
    <li><b>聽牌，等最後一張</b><p>自己摸到叫自摸，三家都付。別人打出來叫放槍，由他一個人付。</p></li>
    <li><b>同時有人要</b><p>胡最優先，再來是碰和槓，最後才是吃。</p></li>
    <li><b>過水</b><p>能胡別人的牌卻沒胡，到自己下次摸牌前，都不能再胡別人的。</p></li>
    <li><b>流局與連莊</b><p>牌牆剩 16 張就流局，不付點數。莊家胡或流局就連莊，否則換下家當莊。</p></li>
  </ol>
  <article class="card stack"><h2 class="sub">點數怎麼算</h2><p class="ru-math"><b>底</b><i>＋</i><b>台數 × 每台</b></p><p>底 ${data().rules.base}、每台 ${data().rules.unit}：胡 3 台就是 ${data().rules.base + 3 * data().rules.unit} 點。</p><p class="muted">莊家參與的那一筆，再加 1 台；連 N 次莊，再加 2N 台。</p></article>`;
function taiTable() {
  const by = Object.fromEntries(GLOSSARY.filter(g => g.cat === 'tai').map(g => [g.term, g]));
  const row = t => { const g = by[t]; return g ? `<li><span class="ru-n ${(g.tai || 0) >= 8 ? 'top' : ''}">${g.tai || '2N'}</span><div><b>${esc(g.term)}</b><p>${esc(g.def)}</p>${EX[t] ? ex(EX[t], 20) : ''}</div></li>` : ''; };
  return `<p class="muted">沒有最低台數，0 台也能胡。牌型有好幾種拆法時，自動取最高的。</p>${TAI_GROUP.map(([t, l]) => `<section class="card ru-tai"><h2 class="sub">${t}</h2><ul>${l.map(row).join('')}</ul></section>`).join('')}
  <section class="card stack"><h2 class="sub">不會重複算的</h2><ul class="ru-dot"><li>門清又自摸，算 3 台，不再各加 1。</li><li>暗刻只算最高的一種。</li><li>大小三元不加三元牌，大小四喜不加圈風、門風。</li><li>花槓不再加同一套裡的正花。</li><li>全求人、半求人不加獨聽。</li><li>嚦咕嚦咕不加門清、碰碰胡和暗刻，自摸只算 1 台。</li><li>天胡、地胡不加門清、自摸、獨聽、槓上開花和海底撈月。</li><li>八仙過海、七搶一只算 8 台，莊家台照加。</li></ul></section>`;
}
const CAT = [['basic', '基本'], ['play', '動作'], ['wait', '聽牌'], ['tai', '台數']];
const TERMS = new Set(GLOSSARY.map(g => g.term)).size;   // 莊家、自摸在兩類都有，只算一次
const words = () => `<p class="muted">點一下看意思。看過 <b class="num" data-read>${data().seen.terms.length}</b> / ${TERMS}</p>${CAT.map(([c, t]) => `<section class="stack"><h2 class="sub">${t}</h2><div class="ru-words">${GLOSSARY.filter(g => g.cat === c).map(g => `<button class="ru-word ${data().seen.terms.includes(g.term) ? 'read' : ''}" data-w="${esc(g.term)}" data-c="${c}" aria-expanded="false">${esc(g.term)}</button>`).join('')}</div></section>`).join('')}`;
const TABS = [['how', '怎麼打', HOW], ['tai', '台數表', taiTable], ['words', '用語', words]];
export function mount(root, { tab = 'how' } = {}) {
  root.innerHTML = `${header('規則')}<div class="page"><div class="seg" role="tablist">${TABS.map(([k, t]) => `<button role="tab" data-tab="${k}">${t}</button>`).join('')}</div><div class="stack ru-body"></div></div>`;
  const show = k => { root.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === k)); root.querySelector('.ru-body').innerHTML = TABS.find(t => t[0] === k)[2](); root.scrollTop = 0; };
  on(root, {
    '[data-tab]': x => show(x.dataset.tab), '[data-tut]': () => go('tutorial'),
    '[data-w]': x => {
      const open = x.getAttribute('aria-expanded') === 'true';
      root.querySelectorAll('.ru-def').forEach(e => e.remove()); root.querySelectorAll('[aria-expanded="true"]').forEach(e => e.setAttribute('aria-expanded', 'false'));
      if (open) return;
      const g = GLOSSARY.find(e => e.term === x.dataset.w && e.cat === x.dataset.c), top = x.offsetTop; let last = x;
      while (last.nextElementSibling && last.nextElementSibling.offsetTop === top) last = last.nextElementSibling;
      const def = document.createElement('p'); def.className = 'ru-def paper'; def.innerHTML = `${g.tai ? `<b>${g.tai} 台</b>` : ''}${esc(g.def)}${EX[g.term] ? ex(EX[g.term], 20) : ''}`;
      last.after(def); x.setAttribute('aria-expanded', 'true'); root.querySelectorAll('[data-w]').forEach(e => { if (e.dataset.w === g.term) e.classList.add('read'); });
      const r = onGlossary(g.term); root.querySelector('[data-read]').textContent = data().seen.terms.length; celebrate(r);
    },
  });
  show(tab);
  return {};
}
