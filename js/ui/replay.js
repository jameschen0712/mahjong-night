// 逐步重播。每一格：對手的動作顯示「做完之後」，自己的決定顯示「做之前」並標出你打的與建議的。
import { go, header, toast, report } from './app.js';
import { getHand } from '../store.js';
import { kindOf, nameOf, WINDS } from '../tiles.js';
import { newHand, start, act } from '../engine.js';
import { onReview, avgOf } from '../progress.js';
import { VENUE_BY_ID } from '../content.js';
import { icon, on, avatar, charName, tiles, meldsHtml, gradeChip, pts, tileFace, celebrate, startTable, esc, handFit } from './pagekit.js';
import { isMiss, outcome, fullTai } from './log.js';
import * as audio from '../audio.js';

const CLAIM = { chi: '吃', pong: '碰', kong: '槓', ron: '胡' };
const actName = (a, last) => !a ? '' : a.t === 'discard' ? `打${nameOf(kindOf(a.id))}` : a.t === 'pass' ? '不拿' : a.t === 'tsumo' ? '自摸' : a.t === 'ankong' ? `暗槓${nameOf(a.kind)}` : a.t === 'addkong' ? `加槓${nameOf(kindOf(a.id))}` : `${CLAIM[a.t]}${last != null ? nameOf(kindOf(last)) : ''}`;
const claims = a => a.t in CLAIM;

/** 把一局切成一格一格：{i 動作索引, upto 重播到第幾個動作, seat, a, j 評價} */
export function framesOf(rec) {
  const judge = new Map((rec.judges || []).map(j => [j.step, j])), out = [{ i: -1, upto: 0, seat: null }], acts = rec.actions || [];
  const s = newHand(rec.params); start(s);
  for (let i = 0; i < acts.length; i++) {
    const { seat, action: a } = acts[i], j = judge.get(i), last = s.last?.id;
    act(s, seat, a);
    const mark = s.log[i].ok;
    if (seat === 0 && (a.t !== 'pass' || j)) out.push({ i, upto: i, seat, a, j, last });
    else if (seat !== 0 && a.t !== 'pass') out.push({ i, upto: null, seat, a, last, maybe: claims(a) && !mark });
  }
  // 叫牌要等同一輪都回應完才知道有沒有成立
  for (const f of out) if (f.upto === null) { let n = f.i + 1; if (claims(f.a)) { if (f.maybe && !s.log[f.i].ok) { f.drop = true; continue; } while (n < acts.length && (claims(acts[n].action) || acts[n].action.t === 'pass')) n++; } f.upto = n; }
  const r = out.filter(f => !f.drop);
  r.push({ i: acts.length, upto: acts.length, seat: null, end: true });
  return r;
}
export function mount(root, { handId, step } = {}) {
  let rec, frames = [], at = 0, open = false, play = 0, dead = false, miss = [];
  root.innerHTML = `${header('重播', `<button class="btn small press" data-open aria-pressed="false">${icon('eye')}攤牌</button>`)}<div class="rp-body"><div class="empty">正在翻牌譜</div></div>`;
  const body = root.querySelector('.rp-body'), $ = s => root.querySelector(s);
  const stateAt = n => { const s = newHand(rec.params); start(s); for (let i = 0; i < n; i++) act(s, rec.actions[i].seat, rec.actions[i].action); return s; };
  const name = seat => esc(charName(seat ? rec.seats?.[seat - 1] : null));   // 自己的名字可以打任何字

  function river(s, seat) {
    const r = s.rivers[seat], n = r.length - 1;
    return `<div class="rp-river ${r.length ? '' : 'none'}">${r.length ? tiles(r.map(x => x.id), { w: 21, cls: (_, i) => `${r[i].claimed ? 'gone' : ''} ${s.last && !s.last.kong && s.last.from === seat && i === n ? 'new' : ''}` }) : '<small class="muted">還沒出牌</small>'}</div>`;
  }
  function seatRow(s, seat) {
    const end = s.phase === 'end', show = open || end, wind = WINDS[(seat - s.dealer + 4) % 4], w = s.result?.winners.find(x => x.seat === seat), fl = s.flowers[seat];
    const hand = show ? tiles(w && !w.flowerWin ? w.hand : s.hands[seat], { w: 'var(--rps)', wrap: 'tight', cls: id => w && id === w.winId ? 'hit' : '' }) : `<small class="rp-cnt">手牌 ${s.hands[seat].length} 張</small>`;
    return `<section class="rp-seat ${frames[at].seat === seat ? 'on' : ''}"><div class="rp-who">${avatar(rec.seats?.[seat - 1], 36)}<small><b class="rp-w ${wind === '東' ? 'east' : ''}">${wind}</b>${name(seat)}</small></div><div class="rp-main"><div class="rp-hand">${hand}${s.melds[seat].length ? `<span class="rp-melds">${s.melds[seat].map(m => tiles(m.tiles, { w: 19, wrap: 'tight' })).join('')}</span>` : ''}${fl.length ? `<span class="rp-fl">${tiles(fl, { w: 15, wrap: 'tight' })}</span>` : ''}</div>${river(s, seat)}</div></section>`;
  }
  function panel(s, f) {
    if (f.end) {
      const r = s.result || rec.result, [t, c] = outcome(rec), avg = avgOf(rec.judges);
      return `<div class="rp-panel end"><div class="between"><b class="title">${t}</b><b class="num rp-d ${c === 'win' ? 'up' : c === 'lose' ? 'down' : ''}">${pts(r?.delta?.[0] || 0)}</b></div>
        ${(r?.winners || []).map(w => `<p><b>${name(w.seat)}</b> ${fullTai(w)} 台：${[...w.items, ...(w.dealerTai ? r.dealerItems || [] : [])].map(i => `${esc(i.name)} ${i.tai}`).join('、') || '沒有台，只收底'}</p>`).join('') || '<p>牌摸完了，沒有人胡。</p>'}
        <p class="muted">${avg === null ? '這局沒有需要評分的決定。' : `你的決策平均 ${Math.round(avg)} 分，${miss.length ? `有 ${miss.length} 個地方可以更好。` : '沒有失誤。'}`}</p></div>`;
    }
    if (f.i < 0) return `<div class="rp-panel"><b>發完牌了</b><p class="muted">${name(s.dealer)}當莊。按右邊的箭頭一步一步看${miss.length ? `，或直接跳到失誤（${miss.length} 個）` : ''}。</p></div>`;
    const tile = f.a.id ?? (claims(f.a) ? f.last : null), what = `<span class="rp-what">${tile != null ? tileFace(kindOf(tile), { w: 28 }) : ''}<b>${name(f.seat)}${f.a.t === 'pass' ? '' : '　'}${actName(f.a, f.last)}</b></span>`;
    if (!f.j) return `<div class="rp-panel"><div class="between">${what}</div></div>`;
    const b = f.j.best, diff = b && actName(b, f.last) !== actName(f.a, f.last);
    return `<div class="rp-panel ${f.j.grade}"><div class="between">${what}${gradeChip(f.j.grade)}</div>${diff ? `<p class="rp-best">${icon('hint')}建議 <b>${actName(b, f.last)}</b></p>` : ''}${f.j.title ? `<p><b>${esc(f.j.title)}</b></p>` : ''}${f.j.why ? `<p class="rp-why">${esc(f.j.why)}</p>` : ''}</div>`;
  }
  function paint() {
    const f = frames[at], s = stateAt(f.upto), my = s.hands[0], w = s.result?.winners.find(x => x.seat === 0), best = f.j?.best;
    const hand = w && !w.flowerWin ? w.hand : s.drawn != null && s.turn === 0 && my.includes(s.drawn) ? [...my.filter(x => x !== s.drawn), s.drawn] : my;
    const cut = f.seat === 0 && f.a.t === 'discard' ? f.a.id : null, tip = f.seat === 0 && best?.t === 'discard' && cut !== null && kindOf(best.id) !== kindOf(cut) ? hand.find(x => kindOf(x) === kindOf(best.id)) : null;
    const scroll = root.scrollTop;
    body.innerHTML = `<div class="rp-info"><span>${WINDS[s.round]}風圈${s.streak ? `・連 ${s.streak}` : ''}</span><span>${VENUE_BY_ID[rec.venue]?.name || ''}</span><span>剩 <b class="num">${s.left}</b> 張</span></div>
      ${[3, 2, 1].map(x => seatRow(s, x)).join('')}
      <section class="rp-me ${f.seat === 0 ? 'on' : ''}"><div class="line rp-mine"><b class="rp-w ${s.dealer === 0 ? 'east' : ''}">${WINDS[(4 - s.dealer) % 4]}</b><small>${name(0)}</small>${s.melds[0].length ? `<span class="rp-melds">${s.melds[0].map(m => tiles(m.tiles, { w: 22, wrap: 'tight' })).join('')}</span>` : ''}${s.flowers[0].length ? `<span class="rp-fl">${tiles(s.flowers[0], { w: 17, wrap: 'tight' })}</span>` : ''}${s.rivers[0].length ? river(s, 0) : ''}</div>
        ${tiles(hand, { ...handFit(hand.length, 62, 46), wrap: 'hand-fit rp-big', cls: id => `${id === cut ? 'cut' : ''} ${id === tip ? 'tip' : ''} ${w && id === w.winId ? 'hit' : ''} ${s.drawn === id && s.turn === 0 && !w ? 'drawn' : ''}` })}</section>
      ${panel(s, f)}`;
    root.scrollTop = f.seat === 0 || f.end ? 1e5 : scroll;   // 小螢幕上，輪到自己時直接看到手牌與評價
    $('[data-bar]').value = at; $('[data-pos]').textContent = `${at + 1} / ${frames.length}`;
    $('[data-prev]').disabled = !at; $('[data-nextf]').disabled = at === frames.length - 1;
    const can = nextMine() >= 0; $('[data-retry]').disabled = !can;
    if (f.end && !paint.done) { paint.done = true; celebrate(onReview(rec.id)); }
  }
  const nextMine = () => { for (let k = at; k < frames.length; k++) if (frames[k].seat === 0 && frames[k].a && frames[k].a.t !== 'pass') return k; for (let k = at; k >= 0; k--) if (frames[k].seat === 0 && frames[k].a && frames[k].a.t !== 'pass') return k; return -1; };
  const to = n => { at = Math.max(0, Math.min(frames.length - 1, n)); paint(); };
  const stop = () => { clearInterval(play); play = 0; const b = $('[data-play]'); if (b) { b.innerHTML = icon('play'); b.setAttribute('aria-label', '自動播放'); } };
  const jump = () => { if (!miss.length) { toast('這局沒有失誤'); return; } stop(); to(miss.find(k => k > at) ?? miss[0]); };

  getHand(handId).then(h => {
    if (dead) return;
    if (!h) { body.innerHTML = '<div class="empty stack"><p>找不到這局牌譜，可能已經清掉了。</p><button class="btn press" data-back>回牌譜</button></div>'; $('[data-open]').hidden = true; return; }
    rec = h; frames = framesOf(h); miss = frames.flatMap((f, k) => f.j && isMiss(f.j) ? [k] : []);
    const max = frames.length - 1;
    root.insertAdjacentHTML('beforeend', `<div class="foot rp-foot"><div class="rp-ctl"><button class="icon-btn press" data-play aria-label="自動播放">${icon('play')}</button><button class="icon-btn press" data-prev aria-label="上一步">${icon('back')}</button>
      <div class="rp-track"><input type="range" min="0" max="${max}" value="0" data-bar aria-label="播放位置"><i class="rp-marks">${miss.map(k => `<i class="${frames[k].j.grade}" style="left:${(k / max * 100).toFixed(2)}%"></i>`).join('')}</i><small class="num" data-pos></small></div><button class="icon-btn press" data-nextf aria-label="下一步">${icon('next')}</button></div>
      <div class="row"><button class="btn press" data-miss ${miss.length ? '' : 'disabled'}>${miss.length ? `下個失誤<i class="chip minor">${miss.length}</i>` : '沒有失誤'}</button><button class="btn main press" data-retry>${icon('replay')}從這裡重打</button></div></div>`);
    $('[data-bar]').oninput = e => { stop(); to(+e.target.value); };
    at = step == null ? 0 : frames.findIndex(f => f.i >= step); if (at < 0) at = max;
    paint();
  }).catch(e => { report(e); if (!dead) body.innerHTML = '<div class="empty stack"><p>這局牌譜讀不出來。</p><button class="btn press" data-back>回牌譜</button></div>'; });
  on(root, {
    '[data-prev]': () => { stop(); to(at - 1); }, '[data-nextf]': () => { stop(); to(at + 1); }, '[data-miss]': jump,
    '[data-open]': b => { open = !open; b.setAttribute('aria-pressed', open); b.classList.toggle('main', open); if (rec) paint(); },
    '[data-play]': b => { if (play) return stop(); if (at === frames.length - 1) at = 0; b.innerHTML = icon('pause'); b.setAttribute('aria-label', '暫停'); play = setInterval(() => { if (at >= frames.length - 1) return stop(); to(at + 1); if (frames[at].a?.t === 'discard') audio.sfx('discard', { gain: .5 }); }, 850); },
    '[data-retry]': () => { stop(); const k = nextMine(); if (k >= 0) startTable({ mode: 'retry', retry: { handId: rec.id, step: frames[k].i } }); },
  });
  const key = e => { if (!rec || e.target.matches?.('input')) return; if (e.key === 'ArrowRight') { stop(); to(at + 1); } else if (e.key === 'ArrowLeft') { stop(); to(at - 1); } };
  const vis = () => { if (document.hidden && play) stop(); };
  addEventListener('keydown', key); document.addEventListener('visibilitychange', vis);
  return { unmount: () => { dead = true; clearInterval(play); document.removeEventListener('visibilitychange', vis); removeEventListener('keydown', key); } };
}
