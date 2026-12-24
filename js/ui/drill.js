// 特訓場：一頁連續作答。單選題點一下就算答；複選題（聽牌）選好再確認。
import { header, report, toast } from './app.js';
import { data, update } from '../store.js';
import { onDrill } from '../progress.js';
import { kindOf, nameOf, WINDS } from '../tiles.js';
import { icon, on, tiles, tileFace, meldsHtml, esc, celebrate, handFit } from './pagekit.js';
import * as audio from '../audio.js';
import * as fx from '../fx.js';

const KINDS = [['mix', '混合'], ['discard', '何切'], ['wait', '聽牌'], ['tai', '算台'], ['defense', '防守']];
const REAL = ['discard', 'wait', 'tai', 'defense'];
const TIP = { discard: '點一下你想打的牌', wait: '選出全部聽的牌', tai: '點一下台數', defense: '點一下最安全的牌' };
const POS = ['你', '下家', '對家', '上家'];
/** 依過去正確率給難度 1–3 */
const levelOf = k => { const t = data().drills?.[k]; return !t || t.n < 6 ? 1 : t.ok / t.n > .8 && t.n >= 15 ? 3 : t.ok / t.n > .55 ? 2 : 1; };

export function mount(root, { kind, leaks } = {}) {
  let D = null, cur = KINDS.some(k => k[0] === kind) ? kind : 'mix', q = null, done = false, picked = new Set(), dead = false, t0 = 0, tick = 0, spare = null, turn = 0, run = 0;
  const timed = () => data().settings.drillTimer !== false;
  root.innerHTML = `${header('特訓場', `<span class="chip dr-streak">${icon('flame')}<b class="num">0</b></span><button class="btn small press" data-timer></button>`)}
    <div class="dr-bar"><div class="seg">${KINDS.map(([k, t]) => `<button data-k="${k}">${t}</button>`).join('')}</div><div class="dr-time"><i></i></div></div><div class="dr-main"></div><div class="dr-foot"></div>`;
  const $ = s => root.querySelector(s), main = $('.dr-main'), foot = $('.dr-foot');
  const timerBtn = () => { const b = $('[data-timer]'); b.textContent = timed() ? '計時 開' : '計時 關'; b.setAttribute('aria-pressed', timed()); $('.dr-time').classList.toggle('off', !timed()); };
  const make = k => { const real = k === 'mix' ? REAL[(turn + (Math.random() < .5 ? 1 : 0)) % 4] : k; return D.next(real, { level: levelOf(real), leaks, random: Math.random }); };
  const tileOf = o => o.tile;
  const sameTile = (id, o) => { const t = tileOf(o); return t != null && (q.optKind ? kindOf(id) === t : id === t || kindOf(id) === kindOf(t)); };

  function ask() {
    clearInterval(tick); done = false; picked = new Set(); turn++;
    try { q = spare?.k === cur ? spare.q : make(cur); } catch (e) { report(e); main.innerHTML = '<div class="empty">這題出不來，換一題試試。</div>'; foot.innerHTML = `<button class="btn main big wide press" data-next>換一題</button>`; return; }
    spare = null;
    // options[].tile 可能是 kind 或實體牌 id：全部都對得上手牌實體 id 才當作 id
    const ts = q.options.map(tileOf).filter(t => t != null); q.optKind = ts.every(t => t < 42) && !ts.every(t => q.hand.includes(t));
    q.byHand = (q.kind === 'discard' || q.kind === 'defense') && !q.multi && ts.length === q.options.length && ts.every(t => q.hand.some(id => (q.optKind ? kindOf(id) === t : id === t)));
    paint(); root.scrollTop = 0; t0 = Date.now();
    if (timed()) { const sec = q.seconds || 30, bar = $('.dr-time i'); $('.dr-time').classList.remove('hurry'); bar.style.transform = 'scaleX(1)'; tick = setInterval(() => { const l = 1 - (Date.now() - t0) / sec / 1000; if (document.hidden) { t0 += 250; return; } bar.style.transform = `scaleX(${Math.max(0, l)})`; if (l < .25) $('.dr-time').classList.add('hurry'); if (l <= 0) { audio.sfx('timeup'); answer(null); } }, 250); }
  }
  function info() {
    const i = q.info; if (!i) return '';
    const list = Array.isArray(i) ? i : typeof i === 'string' ? [i] : [i.roundWind != null && `${WINDS[i.roundWind]}風圈`, i.seatWind != null && `你是${WINDS[i.seatWind]}風`, i.isDealer && '你當莊', i.streak ? `連 ${i.streak}` : '', i.tsumo === true ? '自摸' : i.tsumo === false ? '別人放槍' : '', i.left != null && `剩 ${i.left} 張`, ...(i.tags || [])].filter(Boolean);
    return list.length ? `<div class="line">${list.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : '';
  }
  const mine = () => Array.isArray(q.melds?.[0]) ? q.melds[0] : (q.melds || []).filter(m => m && m.tiles);
  function table() {
    const r = q.rivers; if (!r?.some(x => x?.length)) return '';
    const ms = Array.isArray(q.melds?.[0]) ? q.melds : null;
    return `<div class="dr-table">${[3, 2, 1, 0].map(s => { const a = r[s] || []; return a.length || ms?.[s]?.length ? `<div class="dr-r"><small>${POS[s]}</small>${tiles(a.map(x => x.id ?? x), { w: 24, cls: (_, i) => a[i].claimed ? 'gone' : '' })}${s && ms?.[s]?.length ? `<span class="rp-melds">${ms[s].map(m => tiles(m.tiles, { w: 22, wrap: 'tight' })).join('')}</span>` : ''}</div>` : ''; }).join('')}</div>`;
  }
  function paint(res) {
    const right = new Set(q.answer), optFor = id => q.options.find(o => sameTile(id, o));
    const winId = q.info?.winId;
    let hand = q.hand.slice(); if (winId != null && hand.includes(winId)) hand = [...hand.filter(x => x !== winId), winId];
    const hot = q.byHand && !done, seen = new Set();
    const cls = id => {
      const o = q.byHand && optFor(id), c = [id === winId && 'winner'];
      if (done && o && !seen.has(o.id)) { if (right.has(o.id)) { c.push('right'); seen.add(o.id); } if (picked.has(o.id)) { c.push('picked'); seen.add(o.id); } }
      if (q.byHand && !o) c.push('dimmed'); return c.filter(Boolean).join(' ');
    };
    const opts = q.byHand ? '' : `<div class="dr-opts">${q.options.map(o => { const t = tileOf(o), k = t == null ? null : q.optKind ? t : kindOf(t); return `<button class="dr-o ${k == null ? 'ow' : 'ot'} ${picked.has(o.id) && !done ? 'on' : ''} ${done && right.has(o.id) ? 'right' : ''} ${done && picked.has(o.id) ? 'picked' : ''}" data-o="${esc(o.id)}" ${done ? 'disabled' : ''} aria-pressed="${picked.has(o.id)}" aria-label="${esc(o.label || nameOf(k))}">${k == null ? esc(o.label) : tileFace(k)}</button>`; }).join('')}</div>`;
    main.innerHTML = `<div class="dr-q"><h2>${esc(q.prompt || q.title)}</h2>${info()}</div>${table()}
      <div class="dr-hand">${mine().length ? `<div class="melds">${meldsHtml(mine(), 30)}</div>` : ''}${tiles(hand, { ...handFit(hand.length), tag: 'button', cls, attr: id => `aria-label="${nameOf(kindOf(id))}" ${hot && optFor(id) ? '' : 'disabled'}` })}${q.flowers?.length ? tiles(q.flowers.flat(), { w: 28 }) : ''}</div>${opts}`;
    foot.innerHTML = done ? `<div class="dr-ans ${res.ok ? '' : 'no'}" role="status"><b>${res.ok ? ['答對了', '沒錯', '漂亮', '就是這樣'][turn % 4] : res.late ? '時間到' : '差一點'}</b><p>${esc(q.explain || '')}</p></div><button class="btn main big wide press" data-next>下一題${icon('next')}</button>`
      : q.multi ? `<button class="btn main big wide press" data-ok ${picked.size ? '' : 'disabled'}>${picked.size ? `就這 ${picked.size} 種` : TIP[q.kind] || '選好再確認'}</button>` : `<p class="dr-tip">${TIP[q.kind] || '選一個答案'}</p>`;
  }
  function answer(id) {
    if (done || !q) return;
    clearInterval(tick); done = true; if (id != null) picked = new Set([id]);
    const late = id === null, ok = !late && (q.multi ? picked.size === q.answer.length && q.answer.every(a => picked.has(a)) : q.answer.includes([...picked][0]));
    const r = onDrill({ kind: q.kind, correct: ok }); run = ok ? run + 1 : 0;
    audio.sfx(ok ? run >= 3 ? 'combo' : 'good' : 'bad', ok ? { pitch: 1 + Math.min(run, 10) * .05 } : {});
    const s = $('.dr-streak'); s.querySelector('b').textContent = run; s.classList.toggle('hot', run >= 3);
    paint({ ok, late }); if (ok && run % 5 === 0) fx.combo(run); celebrate(r);
    const a = foot.firstElementChild; requestAnimationFrame(() => a?.scrollIntoView({ block: 'end' }));
    const my = cur; setTimeout(() => { if (!dead && done && my === cur && !spare) try { spare = { k: cur, q: make(cur) }; } catch { /* 下一題再出 */ } }, 60);
  }
  const pick = k => { cur = k; spare = null; root.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k)); if (D) ask(); };
  on(root, {
    '[data-k]': b => pick(b.dataset.k), '[data-next]': ask,
    '[data-timer]': () => { update(d => { d.settings.drillTimer = !timed(); }); timerBtn(); if (!timed()) clearInterval(tick); else if (!done) { toast('從這題開始計時'); ask(); } },
    '[data-ok]': () => answer(undefined),
    '[data-o]': b => { const o = q.options.find(x => String(x.id) === b.dataset.o); if (!o || done) return; if (!q.multi) return answer(o.id); picked.has(o.id) ? picked.delete(o.id) : picked.add(o.id); audio.sfx('sort'); paint(); },
    '.dr-hand [data-id]': b => { const o = q?.byHand && q.options.find(x => sameTile(+b.dataset.id, x)); if (o) answer(o.id); },
  });
  const key = e => { if (e.key === 'Enter' && !e.target.closest?.('button')) root.querySelector('[data-next],[data-ok]:not(:disabled)')?.click(); };
  addEventListener('keydown', key);
  timerBtn(); pick(cur); audio.music('drill');
  main.innerHTML = '<div class="empty">正在排牌</div>';
  import('../drills.js').then(m => { if (dead) return; D = m; ask(); }).catch(e => { report(e); if (!dead) { main.innerHTML = '<div class="empty stack"><p>特訓場載入失敗。</p><button class="btn press" data-back>返回</button></div>'; } });
  return { unmount: () => { dead = true; clearInterval(tick); removeEventListener('keydown', key); } };
}
