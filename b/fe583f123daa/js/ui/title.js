// 標題：第一眼就想坐下來打。選單做成一排立著的麻將牌。
import { go } from './app.js';
import { data, update, levelOf } from '../store.js';
import { titleArt, logo } from '../art/scenes.js';
import { badge } from '../art/tiles-art.js';
import { VENUE_BY_ID, CHAR_BY_ID } from '../content.js';
import { nextStep, myTitle } from '../progress.js';
import { icon, esc, on, matchInfo, startTable } from './pagekit.js';
import { applyAudio } from './app.js';
import * as audio from '../audio.js';
import * as fx from '../fx.js';
import * as account from './account.js';

let art = '';
const NAV = [['career', 'career', '生涯'], ['free', 'table', '自由桌'], ['drill', 'drill', '特訓'], ['log', 'book', '牌譜'], ['wardrobe', 'trophy', '收藏'], ['rules', 'help', '規則']];

function primary() {
  const d = data(), m = matchInfo();
  if (m) return `<button class="btn main big wide press cta" data-resume>${icon('play')}<span>繼續牌局<small>${esc(m.text)}</small></span></button>`;
  if (!d.tutorialDone && !d.stats.hands) return `<button class="btn main big wide press cta" data-go="tutorial">${icon('hint')}<span>教我打<small>三分鐘，沒打過也會</small></span></button><button class="btn red big wide press cta" data-quick>${icon('play')}<span>直接開打<small>和美玲姨、阿嬤、阿明打 4 局</small></span></button>`;
  const n = nextStep(), v = VENUE_BY_ID[n.venue], sub = { play: v.name, boss: `挑戰${CHAR_BY_ID[v.boss].name}`, story: '故事還有下文', stars: `${v.name}，把星星補滿`, done: '五夜走完，隨時再坐下' }[n.type];
  return `<button class="btn main big wide press cta" data-career="${n.venue}">${icon('play')}<span>繼續生涯<small>${esc(sub)}</small></span></button>`;
}
export function mount(root) {
  const d = data(), l = levelOf(d.xp), muted = !d.settings.music && !d.settings.sfx;
  art ||= titleArt();
  root.innerHTML = `<div class="bg">${art}<canvas class="amb"></canvas></div>
  <div class="tt-top"><button class="tt-me press" data-go="wardrobe" aria-label="等級 ${l.level}，${esc(myTitle())}">${badge(l.level, { w: 44 })}<span><b>${esc(myTitle())}</b><i class="bar"><i style="--v:${(l.into / l.need).toFixed(3)}"></i></i></span></button>
    <span class="line"><button class="icon-btn dark press" data-mute aria-label="${muted ? '開聲音' : '關聲音'}">${icon(muted ? 'mute' : 'sound')}</button><button class="icon-btn dark press" data-go="settings" aria-label="設定">${icon('gear')}</button></span></div>
  <h1 class="tt-logo" aria-label="聽牌夜">${logo()}</h1>
  <div class="tt-menu"><div class="stack">${primary()}</div>
    <nav class="tt-hand">${NAV.map(([to, ic, t]) => `<button class="tt-tile" data-go="${to}">${icon(ic)}<b>${t}</b></button>`).join('')}</nav><button class="tt-ac" data-account></button></div>`;
  fx.ambient('title', root.querySelector('.amb')); audio.music('title'); const stop = account.entry(root.querySelector('[data-account]'));
  on(root, {
    '[data-resume]': () => go('table', { resume: true }),
    '[data-quick]': () => startTable({ mode: 'free', venue: 'yard', seats: ['meiling', 'grandma', 'ming'], hands: { type: 'hands', n: 4 } }),
    '[data-career]': b => go('career', { open: b.dataset.career }),
    '[data-mute]': b => { update(x => { const s = x.settings; if (s.music || s.sfx) { s.was = [s.music, s.sfx]; s.music = s.sfx = 0; } else [s.music, s.sfx] = s.was || [0.6, 0.9]; }); applyAudio(); const off = !data().settings.music && !data().settings.sfx; b.innerHTML = icon(off ? 'mute' : 'sound'); b.setAttribute('aria-label', off ? '開聲音' : '關聲音'); },
    '[data-go]': b => go(b.dataset.go),
  });
  return { unmount: () => { stop(); fx.ambient(null, root.querySelector('.amb')); } };
}
