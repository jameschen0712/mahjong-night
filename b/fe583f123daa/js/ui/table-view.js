// 牌桌畫面：把 table-model 的資料畫成 DOM。只負責「長什麼樣」，不決定流程。
import { kindOf, nameOf, WINDS } from '../tiles.js';
import { tileFace, tileBack, tileSide, icon, BACKS } from '../art/tiles-art.js';
import { portrait } from '../art/characters.js';
import { thumb, scene, tableSkin } from '../art/scenes.js';
import { CHAR_BY_ID, VENUE_BY_ID } from '../content.js';
import { layout, handSlots } from './table-layout.js';
import { esc } from './app.js';

const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
export const face = k => once('f' + k, () => tileFace(k));
export const pic = (id, mood = 'idle') => once(`p${id}|${mood}`, () => portrait(id, mood));
// 背景圖很大但不會動：轉成圖片，避免每一格動畫都重畫整張向量圖
const still = (key, f, w, h) => once(key, () => `<img alt="" draggable="false" src="data:image/svg+xml,${encodeURIComponent(f().replace('<svg ', `<svg width="${w}" height="${h}" `))}">`);
const uri = svg => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
export const t = (id, cls = '', extra = '') => { const k = kindOf(id); return `<i class="t ${cls}" role="img" aria-label="${nameOf(k)}" data-k="${k}"${extra}>${face(k)}</i>`; };
export const tk = (k, cls = '') => `<i class="t ${cls}" role="img" aria-label="${nameOf(k)}" data-k="${k}">${face(k)}</i>`;
export const pts = n => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US');
export const signed = n => (n > 0 ? '+' : '') + pts(n);

/** 一組吃碰槓的牌。明槓第四張疊在上面；暗槓中間兩張蓋著（牌種公開） */
export function meldHtml(m, i) {
  const kong = m.tiles.length === 4;
  let ts = m.tiles.slice();
  if (m.type === 'chi' && m.claimed != null) ts = [...ts.filter(x => x !== m.claimed).slice(0, 1), m.claimed, ...ts.filter(x => x !== m.claimed).slice(1)];
  const show = kong ? ts.slice(0, 3) : ts, top = kong ? ts[3] : null;
  return `<span class="ml ${m.type}" role="group" aria-label="${{ chi: '吃', pong: '碰', ankong: '暗槓', addkong: '加槓' }[m.type] || '槓'}" data-i="${i}" data-n="${m.tiles.length}">${show.map((id, j) => m.type === 'ankong' && j !== 1 ? `<i class="t bk" data-k="${kindOf(id)}"></i>` : t(id, id === m.claimed ? 'claimed-in' : '')).join('')}${top != null ? t(top, 'k4') : ''}</span>`;
}

export class View {
  constructor(root, m, opt) {
    this.root = root; this.m = m; this.opt = opt; this.sel = null; this.moods = {}; this.fresh = new Set();
    const v = VENUE_BY_ID[m.venue], skin = opt.skin && opt.skin !== 'auto' ? opt.skin : v?.skin || 'classic';
    root.innerHTML = `<div class="tb" data-fx-shake data-mode="${m.mode}">
      <div class="tb-scene">${still('s' + m.venue, () => scene(m.venue), 900, 1600)}</div><div class="tb-thumb">${still('t' + m.venue, () => thumb(m.venue), 400, 220)}</div>
      <div class="tb-cloth">${still('k' + skin, () => tableSkin(skin), 600, 820)}</div>
      <canvas class="tb-amb" aria-hidden="true"></canvas>
      <div class="tb-tap" data-tap></div>
      <div class="tb-menu" data-fx-avoid="60"><button class="icon-btn dark press" data-a="menu" aria-label="選單">${icon('gear')}</button><div class="tb-info" data-info></div></div>
      <div class="tb-tools" data-fx-avoid="60"><button class="tool press" data-a="nocall" aria-pressed="false" aria-label="不吃碰">不吃碰</button><button class="tool press" data-a="speed" aria-label="速度"></button><button class="tool hint press" data-a="coach" aria-label="教練提示">${icon('hint')}<span>教練</span></button></div>
      ${[1, 2, 3].map(s => `<section class="sp s${s}" data-seat="${s}" aria-label="${esc(CHAR_BY_ID[m.seats[s - 1]]?.name || '')}">
        <button class="who press" data-a="opp" data-seat="${s}" aria-label="${esc(CHAR_BY_ID[m.seats[s - 1]]?.name || '')}的資訊"><span class="av" data-av="${s}"></span><span class="wd" data-wind="${s}"></span></button>
        <div class="nm"><b>${esc(CHAR_BY_ID[m.seats[s - 1]]?.name || '')}</b><span class="pt num" data-pt="${s}"></span></div>
        <div class="fl" data-fl="${s}"></div><div class="ms" data-ms="${s}"></div><div class="bks" data-bk="${s}"></div></section>`).join('')}
      <div class="mid"><div class="rv r2" data-rv="2"></div><div class="mr"><div class="rv r3" data-rv="3"></div><div class="ctr" data-ctr><div class="cmp">${[0, 1, 2, 3].map(s => `<i class="w w${s}" data-w="${s}"></i>`).join('')}<b class="num" data-left></b></div><div class="rd" data-rd></div></div><div class="rv r1" data-rv="1"></div></div><div class="rv r0" data-rv="0"></div></div>
      <div class="strip" data-fx-avoid><div class="me" data-av="0"><span class="wd" data-wind="0"></span><span class="pt num" data-pt="0"></span><span class="cb num" data-combo></span></div><div class="clm" data-clm hidden></div><div class="fl" data-fl="0"></div></div>
      <div class="ms mine" data-ms="0" data-fx-avoid></div>
      <div class="hand" role="group" aria-label="你的手牌" data-fx-avoid></div>
      <div class="acts" data-fx-avoid><div class="msg" data-msg aria-live="polite"></div><div class="ab" data-ab></div></div>
      <div class="sr" data-sr role="status" aria-live="polite"></div>
      <div class="over" data-over role="region" aria-label="結算" hidden></div></div>`;
    this.tb = root.firstElementChild; this.$ = s => this.tb.querySelector(s);
    this.handEl = this.$('.hand'); this.rv = [0, 1, 2, 3].map(s => this.$(`[data-rv="${s}"]`));
    this.ht = new Map();
    this.rv.forEach((e, s) => { e.setAttribute('role', 'group'); e.setAttribute('aria-label', (s ? CHAR_BY_ID[m.seats[s - 1]]?.name || '對手' : '你') + '打出的牌'); });
    const back = opt.back || 'jade', st = this.tb.style;
    st.setProperty('--bk', uri(tileBack(back))); st.setProperty('--bs', uri(tileSide(back))); st.setProperty('--bf', uri(tileSide(back, { flip: true })));
    st.setProperty('--tb', BACKS.find(b => b.id === back)?.color || '#17795a'); st.setProperty('--acc', v?.accent || '#ffb84d');
    [1, 2, 3].forEach(s => this.mood(s, 'idle'));
  }
  seatEl(s) { return s ? this.$(`[data-av="${s}"]`) : this.$('.strip .me'); }
  mood(s, mood) { if (!s || this.moods[s] === mood) return; this.moods[s] = mood; this.seatEl(s).innerHTML = pic(this.m.seats[s - 1], mood); }
  relayout() {
    const r = this.root.getBoundingClientRect(); if (!r.width || !r.height) return false;
    const cs = getComputedStyle(document.documentElement), px = n => parseFloat(cs.getPropertyValue(n)) || 0;
    const probe = this.probe ||= this.tb.appendChild(Object.assign(document.createElement('i'), { className: 'probe' })), pc = getComputedStyle(probe);
    const L = this.L = layout(r.width, r.height, { rows: this.opt.rows, sat: parseFloat(pc.paddingTop) || px('--x'), sab: parseFloat(pc.paddingBottom) || 0, sal: parseFloat(pc.paddingLeft) || 0, sar: parseFloat(pc.paddingRight) || 0 });
    const S = { hw: L.hw, hh: L.hh, hh2: L.hh, rw: L.river.w, rwt: L.river.wt, toph: L.topH, opph: L.oppH, barh: L.barH, striph: L.stripH, handh: L.handH, both: L.bottomH, sidew: L.sideW, midy: L.midY, midh: L.midH, block: L.blockW, ctr: L.ctr, g: L.g, mw: L.meldW, toph3: L.river.tr * L.river.wt * 4 / 3, topw: L.river.tp * L.river.wt, sw: L.river.sc * L.river.w, sh: L.river.sr * L.river.h };
    for (const k in S) this.tb.style.setProperty('--' + k, S[k].toFixed(2) + 'px');
    document.documentElement.style.setProperty('--toastb', (L.wide ? L.handH + L.barH + 6 : L.bottomH + 4).toFixed(0) + 'px');   // 提示放在自己資訊列上方，不蓋手牌和按鈕
    this.tb.classList.toggle('wide', L.wide); this.tb.classList.toggle('small', L.small); for (const c of ['low', 'tall', 'big']) this.tb.classList.toggle(c, L[c]); this.tb.classList.toggle('two', L.two);
    return true;
  }
  all(md) { this.md = md; this.hand(true); for (const s of [0, 1, 2, 3]) { this.river(s); this.melds(s); this.flowers(s); this.backs(s); } this.center(); }
  // ── 手牌：用 id 對應元素，位置用 transform，整理時自然滑動 ──
  hand(jump) {
    const md = this.md, L = this.L; if (!L || !md) return;
    const mine = md.turn === 0 && md.drawn != null && md.hands[0].includes(md.drawn), { slots, oneRow, hw, hh } = handSlots(L, md.hands[0], mine ? md.drawn : null);
    this.handEl.style.setProperty('--hw', hw.toFixed(2) + 'px'); this.handEl.style.setProperty('--hh', hh.toFixed(2) + 'px'); this.tb.style.setProperty('--hh1', hh.toFixed(2) + 'px');
    this.tb.classList.toggle('onerow', oneRow);
    const keep = new Set(slots.map(s => s.id));
    for (const [id, el] of this.ht) if (!keep.has(id)) { el.remove(); this.ht.delete(id); }
    for (const s of slots) {
      let el = this.ht.get(s.id);
      if (!el) {
        el = document.createElement('button'); el.className = 'ht'; el.type = 'button'; el.dataset.id = s.id; el.dataset.k = kindOf(s.id); el.dataset.quiet = '1';
        el.setAttribute('aria-label', nameOf(kindOf(s.id))); el.innerHTML = `<span class="up">${t(s.id)}</span>`;
        this.ht.set(s.id, el); el.classList.add('new');
      } else if (!jump) el.classList.remove('new');
      const tr = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
      if (el.style.transform !== tr) el.style.transform = tr;
      el.classList.toggle('drawn', !!s.drawn); this.label(el);
      if (!el.isConnected) this.handEl.append(el);
    }
    // DOM 順序＝視覺順序（鍵盤與讀屏）
    slots.forEach((s, i) => { const el = this.ht.get(s.id); if (this.handEl.children[i] !== el) this.handEl.insertBefore(el, this.handEl.children[i] || null); });
    if (this.sel != null && !keep.has(this.sel)) this.select(null);
    if (jump) { this.handEl.classList.add('still'); void this.handEl.offsetWidth; this.handEl.classList.remove('still'); }
  }
  label(el) { const s = nameOf(+el.dataset.k) + (el.classList.contains('drawn') ? '，剛摸的' : '') + (el.classList.contains('ting') ? '，打這張就聽牌' : ''); if (el.getAttribute('aria-label') !== s) el.setAttribute('aria-label', s); }
  /** 給螢幕報讀的一句話 */
  hear(x) { this.$('[data-sr]').textContent = x; }
  select(id) {
    if (this.sel != null) { const o = this.ht.get(this.sel); o?.classList.remove('sel'); o?.setAttribute('aria-pressed', 'false'); }
    this.sel = id; const el = id == null ? null : this.ht.get(id);
    el?.classList.add('sel'); el?.setAttribute('aria-pressed', 'true');
    this.tb.querySelectorAll('.t.same').forEach(x => x.classList.remove('same'));
    if (el) this.tb.querySelectorAll(`.mid .t[data-k="${kindOf(id)}"], .ms .t[data-k="${kindOf(id)}"]`).forEach(x => x.classList.add('same'));
  }
  marks(plan, danger) {
    for (const [, el] of this.ht) {
      const k = +el.dataset.k, p = plan?.get(k); el.classList.toggle('ting', !!p?.waits?.length);
      el.dataset.dg = danger?.[k] || ''; this.label(el);
    }
  }
  river(s) {
    const el = this.rv[s], list = this.md.rivers[s], n = list.length, L = this.L;
    while (el.children.length > n) el.lastChild.remove();
    list.forEach((x, i) => {
      let c = el.children[i];
      if (!c || +c.dataset.id !== x.id) { const h = t(x.id, '', ` data-id="${x.id}"`); if (c) c.outerHTML = h; else el.insertAdjacentHTML('beforeend', h); c = el.children[i]; }
      c.classList.toggle('gone', !!x.claimed); c.classList.toggle('fresh', this.fresh.has(x.id)); c.classList.remove('last');
    });
    if (L) {   // 牌太多就把這家的牌河縮小一點，永遠不會蓋到別人
      const { sc, tp, sr, tr } = L.river, w = s % 2 ? L.river.w : L.river.wt, W = (s % 2 ? sc : tp) * w, R = s % 2 ? sr : tr; let rw = w;
      while (rw > 8 && Math.ceil(n / Math.floor((W + .5) / rw)) * rw * 4 / 3 > R * w * 4 / 3 + 1) rw -= .5;
      el.style.setProperty('--rw', rw + 'px');
    }
  }
  last(id, from) { this.tb.querySelectorAll('.t.last').forEach(x => x.classList.remove('last')); if (id == null) return null; const el = this.rv[from]?.querySelector(`[data-id="${id}"]`); el?.classList.add('last'); return el; }
  melds(s) {
    const el = this.$(`[data-ms="${s}"]`), a = this.md.melds[s], key = JSON.stringify(a); if (el.dataset.key === key) return;
    el.dataset.key = key; el.dataset.n = a.length; el.innerHTML = a.map(meldHtml).join('');
    this.tb.classList.toggle('m' + s, !!a.length);
  }
  flowers(s) {
    const el = this.$(`[data-fl="${s}"]`), a = this.md.flowers[s], key = a.join(); if (el.dataset.key === key) return;
    el.dataset.key = key; el.dataset.n = a.length; el.innerHTML = a.length ? a.map(i => t(i)).join('') + `<em class="num">${a.length}</em>` : '';
  }
  backs(s) {
    if (!s) return; const el = this.$(`[data-bk="${s}"]`), n = this.md.hands[s].length, dr = this.md.turn === s && this.md.drawn != null, key = n + (dr ? 'd' : '');
    if (el.dataset.key === key) return; el.dataset.key = key;
    el.innerHTML = `<span class="cnt num">${n}</span>` + `<i></i>`.repeat(Math.max(0, n - (dr ? 1 : 0))) + (dr ? '<i class="dr"></i>' : '');
  }
  center() {
    const { m, md } = this, s = m.s, left = md.left;
    this.$('[data-left]').textContent = left; this.$('.cmp').classList.toggle('few', left <= 12);
    for (const p of [0, 1, 2, 3]) {
      const w = WINDS[(p - s.dealer + 4) % 4], c = this.$(`[data-w="${p}"]`);
      c.textContent = w; c.classList.toggle('on', md.turn === p && s.phase !== 'end'); c.classList.toggle('deal', p === s.dealer);
      const b = this.$(`[data-wind="${p}"]`); b.textContent = p === s.dealer ? '莊' : w; b.classList.toggle('deal', p === s.dealer);
      this.tb.querySelector(p ? `.s${p}` : '.strip').classList.toggle('turn', md.turn === p && s.phase !== 'end');
    }
    const name = `${WINDS[s.round]}風${WINDS[(s.dealer - s.firstDealer + 4) % 4]}局`;
    this.$('[data-rd]').innerHTML = `<b>${name}</b>${s.streak ? `<span>連${s.streak}</span>` : ''}`;
    const goal = m.mode === 'retry' ? '重打練習' : m.hands.type === 'round' ? `第 ${m.handNo} 局・打${m.hands.n === 1 ? '一' : m.hands.n}圈` : `第 ${m.handNo}／${m.hands.n} 局`;
    this.$('[data-info]').innerHTML = `<b>${esc(m.mode === 'boss' ? '魔王桌' : VENUE_BY_ID[m.venue]?.name || '')}</b><span>${goal}</span>`;
  }
  /** 有牌可叫時，寫清楚是誰打了哪一張 */
  claim(from, id, kong) {
    const el = this.$('[data-clm]'), on = from != null; this.tb.classList.toggle('claiming', on); el.hidden = !on;
    if (on) el.innerHTML = `${t(id)}<span>${esc(CHAR_BY_ID[this.m.seats[from - 1]]?.name || '')}${kong ? '加槓' : '打的'}</span>`;
  }
  points(p) { p.forEach((x, s) => { const e = this.$(`[data-pt="${s}"]`); e.textContent = pts(x); e.classList.toggle('neg', x < 0); }); }
  combo(n) { const e = this.$('[data-combo]'); e.textContent = n >= 2 ? `手感 ${n}` : ''; }
}
