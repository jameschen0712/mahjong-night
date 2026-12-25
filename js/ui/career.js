// 生涯：五站夜路。點一站在同頁抽屜開打；底部永遠告訴你下一步。
import { go, header, sheet, toast } from './app.js';
import { data } from '../store.js';
import { VENUES, LINEUPS, CHAR_BY_ID } from '../content.js';
import { venueInfo, nextStep, BOSS_STARS } from '../progress.js';
import { icon, esc, on, avatar, stars, thumbOf, startTable, reveal } from './pagekit.js';
import { portrait } from '../art/characters.js';
import * as audio from '../audio.js';

const NTH = ['一', '二', '三', '四', '五'];
const storyTo = (part, venue, next) => ({ name: 'story', params: { part, venue, next } });
/** 進桌前該播的劇情串起來 */
export function enter(venue, boss, hands) {
  const v = venueInfo(venue), params = { mode: boss ? 'boss' : 'career', venue, seats: LINEUPS[venue][boss ? 'boss' : 'normal'], hands };
  startTable(params, () => {
    let to = { name: 'table', params };
    if (boss ? !v.storyBoss : !v.storyBefore) to = storyTo(boss ? 'boss' : 'before', venue, to);
    if (venue === 'yard' && !boss && !data().storyPrologue) to = storyTo('prologue', venue, to);
    go(to.name, to.params);
  });
}
const doStory = part => part === 'ending' ? go('story', { part, venue: 'tower', next: { name: 'career', params: {} } }) : go('story', { part: 'after', venue: part, next: part === 'tower' ? { name: 'story', params: { part: 'ending', venue: 'tower', next: { name: 'career', params: {} } } } : { name: 'career', params: {} } });

function stop(v, next) {
  const x = venueInfo(v.id), boss = CHAR_BY_ID[v.boss], now = next.venue === v.id && next.type !== 'done';
  const tag = x.locked ? `${icon('lock')}先贏過${CHAR_BY_ID[x.needs.boss].name}` : x.bossBeaten ? `${icon('crown')}贏過${boss.name}了` : x.bossReady ? `${boss.name}在等你` : x.stars ? `再 ${BOSS_STARS - x.stars} 顆星，${boss.name}就上桌` : '可以開打';
  return `<li class="cr-stop ${x.locked ? 'locked' : ''} ${now ? 'now' : ''} ${x.bossBeaten ? 'done' : ''}" style="--ac:${v.accent}"><button class="cr-card press" data-v="${v.id}" ${x.locked ? 'aria-disabled="true"' : ''}>
    <span class="cr-pic" aria-hidden="true">${thumbOf(v.id)}</span>
    <span class="cr-boss ${x.bossReady || x.bossBeaten ? '' : 'shade'}">${portrait(v.boss, x.bossBeaten ? 'happy' : 'idle')}</span>
    <span class="cr-info"><small>第${NTH[x.index]}夜</small><b>${esc(v.name)}</b>${stars(x.stars)}<em>${tag}</em></span></button></li>`;
}
function openVenue(id) {
  const x = venueInfo(id), v = x.v, boss = CHAR_BY_ID[v.boss], seats = LINEUPS[id].normal;
  if (x.locked) { toast(`先贏過${CHAR_BY_ID[x.needs.boss].name}，這裡就開門`); audio.sfx('bad', { gain: .5 }); return; }
  const goal = (k, t) => `<li class="${x.marks[k] ? 'got' : ''}">${icon(x.marks[k] ? 'star' : 'starEmpty')}${t}</li>`;
  const seen = [['storyBefore', 'before', '開場'], ['storyBoss', 'boss', '魔王桌前'], ['storyAfter', 'after', '勝利後']].filter(([k]) => x[k]);
  const bossHtml = `<section class="cr-duel ${x.bossReady ? 'ready' : ''}" style="--ac:${v.accent}"><span class="cr-face ${x.bossReady ? '' : 'shade'}">${portrait(v.boss, 'idle')}</span><div><h3 class="sub">魔王桌・${boss.name}</h3><p class="muted">${x.bossReady ? esc(boss.tell) : `拿到 ${BOSS_STARS} 顆星，${boss.name}就會坐下來。`}</p>${x.bossReady ? `<button class="btn ${x.bossBeaten ? 'ghost' : 'red'} wide press" data-boss>${x.bossBeaten ? '再戰一次' : `挑戰${boss.name}`}・${v.bossHands} 局</button>` : ''}</div></section>`;
  const play = `<section class="stack"><ul class="cr-goals">${goal('done', '打完整場')}${goal('score', `決策平均 ${v.targetScore} 分${x.bestScore ? `<small>最高 ${x.bestScore}</small>` : ''}`)}${goal('rank', '名次前二')}</ul>
    <div class="row"><button class="btn ${x.bossReady && !x.bossBeaten ? '' : 'main'} press cr-go" data-n="round"><span>打一圈<small>每人都當莊，約 20 分</small></span></button><button class="btn ${x.bossReady && !x.bossBeaten ? '' : 'cyan'} press cr-go" data-n="hands"><span>快速 ${v.hands} 局<small>星星一樣拿，約 8 分</small></span></button></div></section>`;
  const s = sheet({ title: v.name, cls: 'cr-sheet', html: `<p>${esc(v.desc)}</p>${x.bossReady && !x.bossBeaten ? bossHtml + play : play}
    <ul class="cr-foes">${seats.map((c, i) => `<li>${avatar(c, 52)}<div><b>${CHAR_BY_ID[c].name}</b><small>${['下家', '對家', '上家'][i]}・${CHAR_BY_ID[c].job}</small><p>${esc(CHAR_BY_ID[c].tell)}</p></div></li>`).join('')}</ul>
    ${x.bossReady && !x.bossBeaten ? '' : bossHtml}
    ${seen.length ? `<div class="line"><span class="muted">重看故事</span>${seen.map(([, p, t]) => `<button class="btn ghost small press" data-story="${p}">${t}</button>`).join('')}</div>` : ''}` });
  on(s.el, {
    '[data-boss]': () => enter(id, true, { type: 'hands', n: v.bossHands }),
    '[data-n]': b => enter(id, false, b.dataset.n === 'round' ? { type: 'round', n: v.rounds } : { type: 'hands', n: v.hands }),
    '[data-story]': b => go('story', { part: b.dataset.story, venue: id, next: { name: 'career', params: { open: id } } }),
  });
}
export function mount(root, { open } = {}) {
  const n = nextStep(), v = venueInfo(n.venue).v, total = VENUES.reduce((a, x) => a + venueInfo(x.id).stars, 0), boss = CHAR_BY_ID[v.boss].name;
  const cta = { play: `在${v.name}開打`, boss: `挑戰${boss}`, story: n.part === 'ending' ? '看結局' : '聽接下來的故事', stars: `回${v.name}補星星`, done: '全部走完了，再打一桌' }[n.type];
  root.innerHTML = `${header('生涯', `<span class="chip lamp">${icon('star')}<b class="num">${total}/15</b></span>`)}
    <ol class="page cr-road">${VENUES.map(x => stop(x, n)).join('')}</ol>
    <div class="foot"><div class="cr-foot"><button class="btn ${n.type === 'boss' ? 'red' : 'main'} big wide press" data-next>${icon(n.type === 'boss' ? 'crown' : 'play')}${esc(cta)}</button></div></div>`;
  audio.music('title');
  const next = () => n.type === 'story' ? doStory(n.part === 'ending' ? 'ending' : n.venue) : openVenue(n.venue);
  on(root, { '[data-v]': b => openVenue(b.dataset.v), '[data-next]': next });
  requestAnimationFrame(() => root.querySelector('.cr-stop.now')?.scrollIntoView({ block: 'center' }));
  if (open) { if (n.type === 'story' && n.venue === open) requestAnimationFrame(() => reveal(root.querySelector('[data-next]'))); else if (!venueInfo(open).locked) openVenue(open); }
  return {};
}
