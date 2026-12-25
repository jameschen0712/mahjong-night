// 特訓場：一頁連續作答。單選題點一下就算答；複選題（聽牌）選好再確認。
import { header, report, toast } from './app.js';
import { data, update } from '../store.js';
import { onDrill, drillLevel } from '../progress.js';
import { kindOf, nameOf, WINDS } from '../tiles.js';
import { icon, on, tiles, tileFace, meldsHtml, esc, celebrate, handFit } from './pagekit.js';
import * as audio from '../audio.js';
import * as fx from '../fx.js';

const KINDS = [['mix', '混合'], ['discard', '何切'], ['wait', '聽牌'], ['tai', '算台'], ['defense', '防守']];
const REAL = ['discard', 'wait', 'tai', 'defense'];
const TIP = { discard: '從亮著的牌裡，點一張打出去', wait: '選出全部聽的牌', tai: '點一下台數', defense: '從亮著的牌裡，點最安全的一張' };
const POS = ['你', '下家', '對家', '上家'];
export function mount(root, { kind, leaks } = {}) {
  let cur = KINDS.some(k => k[0] === kind) ? kind : 'mix', q = null, done = false, picked = new Set(), dead = false, t0 = 0, tick = 0, spare = null, turn = Math.random() * 4 | 0, run = 0, askNo = 0;
  const timed = () => data().settings.drillTimer !== false;
  root.innerHTML = `${header('特訓場', `<span class="chip dr-streak">${icon('flame')}<b class="num">0</b></span><button class="btn small press" data-timer></button>`)}
    <div class="dr-bar"><div class="seg">${KINDS.map(([k, t]) => `<button data-k="${k}">${t}</button>`).join('')}</div><div class="dr-time"><i></i></div></div><div class="dr-main"></div><div class="dr-foot"></div>`;
  const $ = s => root.querySelector(s), main = $('.dr-main'), foot = $('.dr-foot');
  const timerBtn = () => { const b = $('[data-timer]'); b.textContent = timed() ? '計時 開' : '計時 關'; b.setAttribute('aria-pressed', timed()); $('.dr-time').classList.toggle('off', !timed()); };
  // 出題：背景執行緒優先，不能用就在主執行緒出
  let W = null, seq = 0, hid = 0; const waiting = new Map();
  const plain = (leaks || []).map(l => (typeof l === 'string' ? l : l?.id)).filter(Boolean);
  try {
    W = new Worker(new URL('./drill-worker.js', import.meta.url), { type: 'module' });
    W.onmessage = ({ data: m }) => { const f = waiting.get(m.n); waiting.delete(m.n); f?.(m.q || null); };
    W.onerror = () => { W = null; for (const f of waiting.values()) f(null); waiting.clear(); };
  } catch { W = null; }
  async function make(k) {
    const real = k === 'mix' ? REAL[(turn + (Math.random() < .5 ? 1 : 0)) % 4] : k, level = drillLevel(real);
    let r = null;
    if (W) r = await new Promise(ok => { const n = ++seq; waiting.set(n, ok); W.postMessage({ n, kind: real, level, leaks: plain }); setTimeout(() => { if (waiting.delete(n)) ok(null); }, 12000); });
    if (!r && !dead) r = (await import('../drills.js')).next(real, { level, leaks: plain });
    return { ...r, level };
  }
  const tileOf = o => o.tile;
  const sameTile = (id, o) => { const t = tileOf(o); return t != null && (q.optKind ? kindOf(id) === t : id === t || kindOf(id) === kindOf(t)); };

  async function ask() {
    clearInterval(tick); done = false; picked = new Set(); turn++;
    const my = ++askNo, from = spare?.k === cur ? spare.p : make(cur); spare = null; q = null;
    const slow = setTimeout(() => { if (my === askNo && !dead) { main.innerHTML = '<div class="empty">正在排牌</div>'; foot.innerHTML = ''; } }, 120);
    let r; try { r = await from; } catch (e) { report(e); }
    clearTimeout(slow); if (dead || my !== askNo) return;
    if (!r?.options) { main.innerHTML = '<div class="empty">這題出不來，換一題試試。</div>'; foot.innerHTML = '<button class="btn main big wide press" data-next>換一題</button>'; return; }
    q = r;
    q.optKind = q.kind === 'wait';   // 聽牌題的 tile 是牌種，何切與防守是手上的實體牌 id
    const ts = q.options.map(tileOf).filter(t => t != null);
    q.byHand = (q.kind === 'discard' || q.kind === 'defense') && !q.multi && ts.length === q.options.length && ts.every(t => q.hand.some(id => (q.optKind ? kindOf(id) === t : id === t)));
    paint(); root.scrollTop = 0; t0 = Date.now();
    if (timed()) { $('.dr-time').classList.remove('hurry'); $('.dr-time i').style.transform = 'scaleX(1)'; if (document.hidden) hid = t0; else clock(); }
  }
  function clock() {
    clearInterval(tick); const sec = (q.seconds || 30) * (q.level <= 2 ? 2 : 1), bar = $('.dr-time i'); tick = setInterval(() => { const l = 1 - (Date.now() - t0) / sec / 1000; bar.style.transform = `scaleX(${Math.max(0, l)})`; if (l < .25) $('.dr-time').classList.add('hurry'); if (l <= 0) { audio.sfx('timeup'); answer(null); } }, 250);
  }
  function info() {
    const def = q.kind === 'defense', i = def ? { left: q.info?.left } : q.info || {}, list = [i.roundWind != null && `${WINDS[i.roundWind]}風圈`, i.seatWind != null && `你是${WINDS[i.seatWind]}風`, i.isDealer && '你當莊', i.streak ? `連莊 ${i.streak} 次` : '', i.tsumo === true ? '自摸' : i.tsumo === false ? '別人放槍' : '', i.left != null && `剩 ${i.left} 張`, ...(i.tags || [])].filter(Boolean);
    return `<div class="line"><span class="chip dr-lv">難度 ${q.level}</span>${list.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>`;
  }
  const mine = () => Array.isArray(q.melds?.[0]) ? q.melds[0] : (q.melds || []).filter(m => m && m.tiles);
  function table() {
    const r = q.rivers; if (!r?.some(x => x?.length)) return '';
    const ms = Array.isArray(q.melds?.[0]) ? q.melds : null;
    return `<div class="dr-table">${[3, 2, 1].map(s => { const a = r[s] || []; return a.length || ms?.[s]?.length ? `<div class="dr-r"><small>${POS[s]}</small><div class="dr-flow">${tiles(a.map(x => x.id ?? x), { w: 21, cls: (_, i) => a[i].claimed ? 'gone' : '' })}${ms?.[s]?.length ? `<span class="rp-melds">${ms[s].map(m => tiles(m.tiles, { w: 21, wrap: 'tight lift' })).join('')}</span>` : ''}</div></div>` : ''; }).join('')}</div>`;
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
      <div class="dr-hand">${mine().length ? `<div class="melds">${meldsHtml(mine(), 30)}</div>` : ''}${tiles(hand, { ...handFit(hand.length), tag: 'button', cls, attr: id => `aria-label="${nameOf(kindOf(id))}" ${hot ? '' : 'disabled'}` })}${q.flowers?.length ? tiles(q.flowers.flat(), { w: 28 }) : ''}</div>${opts}`;
    foot.innerHTML = done ? `<div class="dr-ans ${res.ok ? '' : 'no'}" role="status"><b>${res.ok ? ['答對了', '沒錯', '漂亮', '就是這樣'][turn % 4] : res.late ? '時間到' : q.multi && q.answer.some(a => picked.has(a)) ? '差一點' : '再看一次'}</b><p>${esc(why(res.ok))}</p></div><button class="btn main big wide press" data-next>下一題${icon('next')}</button>`
      : q.multi ? `<button class="btn main big wide press" data-ok ${picked.size ? '' : 'disabled'}>${picked.size ? `就這 ${picked.size} 種` : TIP[q.kind] || '選好再確認'}</button>` : `<p class="dr-tip">${TIP[q.kind] || '選一個答案'}</p>`;
  }
  /** 答錯時講「你選的那個」為什麼不對，不只講正解 */
  function why(ok) {
    const o = !ok && !q.multi && q.options.find(x => picked.has(x.id));
    if (o?.note) return q.lead + o.note;
    if (!q.multi || ok || !picked.size) return q.explain || '';
    const names = l => l.map(k => nameOf(+k)).join('、'), miss = q.answer.filter(a => !picked.has(a)), more = [...picked].filter(a => !q.answer.includes(a));
    return `${miss.length ? `漏了${names(miss)}。` : ''}${more.length ? `${names(more)}不能胡。` : ''}${q.explain || ''}`;
  }
  function answer(id) {
    if (done || !q) return;
    clearInterval(tick); done = true; if (id != null) picked = new Set([id]);
    const late = id === null, ok = !late && (q.multi ? picked.size === q.answer.length && q.answer.every(a => picked.has(a)) : q.answer.includes([...picked][0]));
    const r = onDrill({ kind: q.kind, correct: ok }); run = ok ? run + 1 : 0;
    audio.sfx(ok ? run >= 3 ? 'combo' : 'good' : 'bad', ok ? { pitch: 1 + Math.min(run, 10) * .05 } : {});
    const s = $('.dr-streak'); s.querySelector('b').textContent = run; s.classList.toggle('hot', run >= 3);
    paint({ ok, late }); if (ok && run % 5 === 0) fx.combo(run); celebrate(r);
    root.scrollTop = 1e5;
    if (!spare) { spare = { k: cur, p: make(cur) }; spare.p.catch(() => {}); }
  }
  const pick = k => { cur = k; spare = null; root.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k)); ask(); };
  on(root, {
    '[data-k]': b => pick(b.dataset.k), '[data-next]': () => ask(),
    '[data-timer]': () => { update(d => { d.settings.drillTimer = !timed(); }); timerBtn(); if (!timed()) clearInterval(tick); else if (q && !done) { toast('從下一題開始計時'); ask(); } },
    '[data-ok]': () => answer(undefined),
    '[data-o]': b => { const o = q.options.find(x => String(x.id) === b.dataset.o); if (!o || done) return; if (!q.multi) return answer(o.id); picked.has(o.id) ? picked.delete(o.id) : picked.add(o.id); audio.sfx('sort'); paint(); },
    '.dr-hand [data-id]': b => { const o = q?.byHand && q.options.find(x => sameTile(+b.dataset.id, x)); if (o) answer(o.id); else if (q?.byHand && !done) toast('這張不在選項裡，選亮著的牌'); },
  });
  // 切到背景時計時停住，回來接著算（背景的計時器會變慢或整個凍結，不能靠它補時間）
  const vis = () => { if (document.hidden) { hid = Date.now(); clearInterval(tick); tick = 0; } else if (hid) { t0 += Date.now() - hid; hid = 0; if (q && !done && timed()) clock(); } };
  document.addEventListener('visibilitychange', vis);
  const key = e => { if (e.key === 'Enter' && !e.target.closest?.('button')) root.querySelector('[data-next],[data-ok]:not(:disabled)')?.click(); };
  addEventListener('keydown', key);
  timerBtn(); pick(cur); audio.music('drill');
  return { unmount: () => { dead = true; clearInterval(tick); W?.terminate(); for (const f of waiting.values()) f(null); waiting.clear(); removeEventListener('keydown', key); document.removeEventListener('visibilitychange', vis); } };
}
