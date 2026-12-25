// 牌桌畫面控制：把 game.js 的流程接到畫面、動畫、聲音與點擊。進入方式見 docs/INTEGRATION.md。
import { createMatch, createGame, createRetry, repair, ranks, matchAvg } from '../game.js';
import { handScore } from '../coach-score.js';
import { view as seatView } from '../engine.js';
import { decide } from '../bot.js';
import { kindOf, nameOf, WINDS } from '../tiles.js';
import { data, save, update, putHand, getHand } from '../store.js';
import { CHAR_BY_ID, VENUE_BY_ID, LINES, LINEUPS } from '../content.js';
import { tileBack } from '../art/tiles-art.js';
import * as fx from '../fx.js';
import * as sound from '../audio.js';
import { go, back, toast, report, sheet, esc } from './app.js';
import { View, t, tk, face } from './table-view.js';
import { model, apply, snapshot } from './table-model.js';
import { plan, dangerMarks, waitInfo, advise, actionText, plain } from './table-hints.js';
import { enter } from './career.js';
import { brain } from '../brain.js';
import { menuSheet, oppSheet, coachSheet, SPEEDS } from './table-sheets.js';
import { handResult, matchSummary, retryCompare, gradeName } from './result.js';

// 聲音、台詞、報讀都是裝飾：壞了記下來就好，不能讓牌局停住
const safe = f => (...a) => { try { return f(...a); } catch (e) { report(e); } };
const audio = { sfx: safe(sound.sfx), music: safe(sound.music), tension: safe(sound.tension) };
let progress = null;
const ready = import('../progress.js').then(p => { progress = p; }).catch(() => {});
const hook = () => window.__mj?.hook || {};
const PAN = [0, .6, 0, -.6];
const toPlayer = id => { const c = CHAR_BY_ID[id] || CHAR_BY_ID.ming; return { id: c.id, style: c.style, level: c.level }; };
const rand = n => Math.floor(Math.random() * n);

export function mount(root, params = {}) {
  const T = new Table(root, params);
  T.init().catch(e => { report(e); if (T.dead) return; toast('牌桌沒擺好，先回首頁'); if (params.resume) update(d => { d.match = null; }); go('title'); });
  return { unmount: () => T.unmount() };
}

class Table {
  constructor(root, params) { this.root = root; this.p = params; this.dead = false; this.timers = new Set(); this.ask = null; this.plan = null; this.lastSay = 0; this.turbo = 0; }
  get set() { return data().settings; }
  get rate() { return this.turbo || (this.hurry ? 4 : 1) * (this.set.speed || 1); }
  /** 自動測試用的極速：不播動畫 */
  get flash() { return this.turbo >= 10; }
  sleep(ms) { return new Promise(ok => { const x = setTimeout(() => { this.timers.delete(x); ok(); }, ms / this.rate); this.timers.add(x); }); }
  later(ms, fn) { const x = setTimeout(() => { this.timers.delete(x); if (!this.dead) fn(); }, ms); this.timers.add(x); return x; }

  async init() {
    const p = this.p; let m;
    if (p.resume && p.mode === 'retry') {   // 重打到一半重新整理
      const x = data().retry; if (!x?.m?.s) { toast('重打的進度不見了'); go('title', {}, { replace: true }); return; }
      m = x.m; this.p = { ...x.p }; this.old = await getHand(m.retry.handId); if (this.dead) return;
      if (!this.old) { data().retry = null; save(); toast('找不到這局牌譜'); go('title', {}, { replace: true }); return; }
    } else if (p.resume) { m = data().match; if (!m || !m.s) { toast('沒有進行中的牌局'); go('title', {}, { replace: true }); return; } repair(m); }
    else if (p.mode === 'retry') {
      const rec = await getHand(p.retry.handId); if (this.dead) return;
      if (!rec) { toast('找不到這局牌譜'); back(); return; }
      this.old = rec; m = createRetry(rec, p.retry.step, [null, ...rec.seats.map(toPlayer)]);
    } else {
      const venue = p.venue || 'yard', seats = p.seats?.length === 3 ? p.seats : LINEUPS[venue]?.[p.mode === 'boss' ? 'boss' : 'normal'] || LINEUPS.free;
      const pl = seats.map(toPlayer).map((x, i) => p.levels?.[i] ? { ...x, level: p.levels[i] } : x);
      m = createMatch({ mode: p.mode || 'free', venue, seats, players: [null, ...pl], hands: p.hands || { type: 'hands', n: 4 }, opts: { ...data().rules, ...p.opts }, seed: p.seed });
      update(d => { d.match = m; });
    }
    this.m = m; this.retry = m.mode === 'retry'; this.keep(); try { sessionStorage.setItem('mj-table', this.retry ? 'retry' : 'match'); } catch { /* 無痕模式 */ }
    m.xpM ??= data().xp; m.xpH ??= data().xp;   // 整場與這局開始時的經驗，結算時畫經驗條用
    this.v = new View(this.root, m, { rows: this.set.rows, back: this.set.back, skin: this.set.skin });
    this.v.points(m.points); this.v.combo(data().combo);
    this.v.relayout(); this.md = m.s.phase === 'deal' ? model(m.s, true) : snapshot(m.s); this.v.all(this.md); this.showLast();
    this.bind(); this.applySpeed(); this.tools(); fx.avoid('[data-fx-avoid], .sp .av, .rv .t:not(.gone), .sp .ms .ml, .sp .nm');
    await ready; if (this.dead) return;
    const g = this.g = createGame(m, {
      events: (e, s, by) => this.events(e, s, by), think: seat => this.think(seat), ask: a => this.onAsk(a), answered: a => this.answered(a),
      judged: (j, ms) => this.judged(j, ms), handEnd: r => this.handEnd(r), save: () => this.keep(), error: report,
    }, brain);
    if (document.hidden) this.hold('bg', true);
    const h = hook();
    this.hook = h.table = {
      state: () => ({ status: m.status, mode: m.mode, handNo: m.handNo, points: m.points, ask: this.ask?.id ?? null, over: !this.v.$('[data-over]').hidden, s: m.s }),
      legal: () => g.asked?.legal || [], act: a => g.submit(this.ask?.id, a), autoplay: on => this.autoplay(on), speed: x => { this.turbo = !x || x === 1 ? 0 : x; this.applySpeed(); },
    };
    if (h.speed) h.table.speed(h.speed); this.auto = !!h.auto;
    audio.music(m.mode === 'boss' ? 'boss' : m.venue); audio.tension(0);
    if (!this.flash) fx.ambient(m.venue, this.v.$('.tb-amb'));
    if (m.status === 'over') return this.retry ? this.compare() : this.summary();
    if (m.status === 'handEnd') { if (!this.retry) { this.settle(m.last); putHand(m.last); } return this.showResult(false); }
    if (m.handNo === 1 && !m.s.log.length && !this.retry && !p.resume) await this.opening();
    if (this.dead) return;
    if (this.retry && !p.resume) toast('從這一手重新開始，這次想怎麼打？');
    this.calcWaits(); g.run();
  }
  /** 自動存檔：一般牌局與重打分開放，互不覆蓋 */
  keep() { if (this.dead) return; const d = data(); if (this.retry) d.retry = { m: this.m, p: { mode: 'retry', retry: this.p.retry, resumeAfter: this.p.resumeAfter } }; else d.match = this.m; save(); }
  showLast() { const l = this.m.s.last; this.v.last(l && this.m.s.phase !== 'end' ? l.id : null, l?.from); }
  async opening() {
    const m = this.m, v = VENUE_BY_ID[m.venue]; if (this.flash) return;
    if (m.mode === 'boss') { const b = m.seats.indexOf(v.boss) + 1; audio.sfx('boss'); await fx.banner(`${CHAR_BY_ID[v.boss].name}\n魔王桌・${m.hands.n} 局定勝負`, 'boss'); if (b) this.say(b, 'bossIntro'); }
    else this.say(1 + rand(3), 'greet');
  }
  unmount() {
    this.dead = true; this.g?.stop(); for (const x of this.timers) clearTimeout(x); this.timers.clear(); this.ro?.disconnect(); this.off?.();
    fx.ambient(null, this.v?.$('.tb-amb')); fx.skip(); fx.speed(1); fx.avoid('[data-fx-avoid]'); audio.tension(0);
    try { if (this.m) sessionStorage.removeItem('mj-table'); } catch { /* 無痕模式 */ }
    if (this.retry && data().retry?.m === this.m) { data().retry = null; save(); }
    if (this.m && !this.retry) { if (this.m.status === 'over' && data().match === this.m) data().match = null; save(); }
    if (this.hook && hook().table === this.hook) hook().table = null;
  }

  // ───── 流程回呼 ─────
  async think(seat) {
    this.v.center(); if (Math.random() < .025) this.say(seat, 'taunt');
    if (this.flash) return;
    const inst = this.set.speed >= 4 || this.turbo;
    await new Promise(ok => { this.skipThink = ok; this.sleep(inst ? 60 * this.rate : 350 + Math.random() * 350).then(ok); }); this.skipThink = null;
  }
  async events(evs, s, by) {
    for (const e of evs) {
      if (this.dead) return;
      if (this.flash) { if (e.e === 'deal') this.newHand(); apply(this.md, e); } else await this.play(e, s, by == null);
    }
    if (this.dead) return;
    const snap = snapshot(s);   // 演完一定要和引擎一致；不一致就直接以引擎為準重畫
    if (this.flash || JSON.stringify(snap) !== JSON.stringify(this.md)) { this.md = snap; this.v.all(this.md); this.showLast(); }
    this.v.center(); this.msg(); audio.tension(s.phase === 'end' ? 0 : Math.max(0, Math.min(1, (34 - s.left) / 34)));
  }
  newHand() {
    this.md = model(this.m.s, true); this.waits = this.fb = null; this.autoDrop = false; this.v.fresh.clear(); this.v.select(null); this.v.all(this.md); this.v.last(null); this.v.marks(null);
    [1, 2, 3].forEach(s => this.v.mood(s, 'idle'));
  }
  async intro(big, small) {
    const el = document.createElement('div'); el.className = 'intro'; el.innerHTML = `<b>${esc(big)}</b><span>${esc(small)}</span>`; this.v.tb.append(el);
    await new Promise(ok => { this.skipThink = ok; this.sleep(1000).then(ok); }); this.skipThink = null; el.classList.add('out'); this.later(200, () => el.remove());
  }
  handTile(id) { return this.v.ht.get(id)?.querySelector('.t'); }
  /** 把看得到的事件唸出來（螢幕報讀） */
  hear(e) {
    const who = e.seat ? CHAR_BY_ID[this.m.seats[e.seat - 1]]?.name : '你', n = e.id != null ? nameOf(kindOf(e.id)) : '';
    const x = { discard: () => `${who}打出${n}`, chi: () => `${who}吃${n}`, pong: () => `${who}碰${n}`, kong: () => `${who}槓${n}`, ankong: () => `${who}暗槓`, addkong: () => `${who}加槓${n}`, ron: () => `${who}胡了`, tsumo: () => `${who}自摸`, exhaust: () => '流局', draw: () => e.seat ? '' : `你摸到${n}` }[e.e]?.();
    if (x) safe(() => this.v.hear(x))();
  }
  async play(e, s, dealing) {
    safe(() => this.hear(e))();
    const v = this.v, seat = e.seat, c = v.$('.cmp'), pan = { pan: PAN[seat] || 0 }, inst = this.set.speed >= 4;
    switch (e.e) {
      case 'deal': {
        this.newHand();
        if (!inst) { audio.sfx('shuffle'); await this.intro(`${WINDS[s.round]}風${WINDS[(s.dealer - s.firstDealer + 4) % 4]}局`, `${seat ? CHAR_BY_ID[this.m.seats[seat - 1]].name : '你'}做莊${s.streak ? `・連 ${s.streak}` : ''}`); if (this.dead) return; }
        apply(this.md, e); v.all(this.md); audio.sfx('deal');
        if (!inst) await fx.dealTiles(c, [...v.handEl.querySelectorAll('.t')], tileBack(this.set.back));
        break;
      }
      case 'draw':
        apply(this.md, e); v.backs(seat); v.center();
        if (seat === 0) { v.hand(); audio.sfx('draw'); const el = this.handTile(e.id); if (el) await fx.draw(c, el, face(kindOf(e.id))); } else await this.sleep(50);
        break;
      case 'flower': {
        const at = seat ? null : { ...fx.rectOf(this.handTile(e.id)), el: null };
        apply(this.md, e); v.flowers(seat); v.backs(seat); v.center(); if (seat === 0) v.hand();
        audio.sfx('flower', pan);
        const el = seat === 0 && e.repl != null && this.handTile(e.repl), sit = at?.ok && v.$('[data-fl="0"]').querySelector('.t:last-of-type');
        if (el) el.style.visibility = 'hidden';   // 補的牌還沒摸進來，先別露面
        const fly = sit && fx.draw(at, sit, face(kindOf(e.id)));   // 花牌從手上飛到花牌區
        if (dealing) await Promise.all([fly, this.sleep(seat ? 90 : 170)]);
        else await fx.callout(v.seatEl(seat), '補花');
        if (el) { el.style.visibility = ''; await fx.draw(c, el, face(kindOf(e.repl))); }
        break;
      }
      case 'discard': {
        const src = fx.rectOf(seat ? v.seatEl(seat) : this.handTile(e.id) || v.handEl);
        v.last(null); apply(this.md, e); if (seat) v.fresh.add(e.id); else { v.fresh.clear(); for (const q of [1, 2, 3]) v.river(q); } if (seat === 0) { v.select(null); v.hand(); v.marks(null); } v.river(seat); v.backs(seat);
        const to = v.last(e.id, seat); audio.sfx('discard', pan);
        await fx.discard(src, to, face(kindOf(e.id))); break;
      }
      case 'chi': case 'pong': case 'kong': case 'ankong': case 'addkong': {
        const claimed = e.e !== 'ankong' && e.e !== 'addkong', at = x => ({ ...fx.rectOf(x), el: null }), els = [], ids = claimed ? e.ids : e.e === 'ankong' ? e.meld.tiles : [e.id];
        if (claimed) els.push({ from: at(v.rv[e.from].lastElementChild), html: face(kindOf(e.id)) });
        for (const id of ids) els.push({ from: at(seat ? v.seatEl(seat) : this.handTile(id) || v.handEl), html: face(kindOf(id)) });
        v.last(null); v.select(null); apply(this.md, e); if (claimed) v.river(e.from); v.melds(seat); v.backs(seat); if (seat === 0) { v.hand(); v.marks(null); } v.center();
        const w = e.e === 'chi' ? 'chi' : e.e === 'pong' ? 'pong' : 'kong', all = [...v.$(`[data-ms="${seat}"]`).children], to = e.e === 'addkong' ? all[this.md.melds[seat].findIndex(q => q.added === e.id)]?.lastElementChild : all.at(-1);
        audio.sfx(w, pan); if (seat) this.say(seat, w, .4, 500); if (claimed && e.from) { v.mood(e.from, 'shock'); this.later(1200, () => this.m.s.phase !== 'end' && v.mood(e.from, 'idle')); }
        await Promise.all([fx.claim(els, to, e.e), fx.callout(v.seatEl(seat), w === 'chi' ? '吃' : w === 'pong' ? '碰' : '槓')]);
        break;
      }
      case 'ron': case 'tsumo':
        apply(this.md, e); if (e.from != null) { v.river(e.from); v.melds(e.from); } v.center(); this.acts(null); this.msg();
        audio.sfx(e.e, pan); this.after = seat ? [seat, e.tai >= 8 ? 'bigwin' : e.e === 'tsumo' ? 'tsumo' : 'win'] : e.from ? [e.from, 'dealtIn'] : null;   // 大字收掉之後才說話，不疊在一起
        for (const x of [1, 2, 3]) v.mood(x, s.result.winners.some(w => w.seat === x) ? 'win' : x === e.from ? 'shock' : e.e === 'tsumo' ? 'angry' : 'think');
        await fx.callout(v.seatEl(seat), e.e === 'ron' ? '胡' : '自摸'); await this.sleep(250); break;
      case 'exhaust': apply(this.md, e); audio.sfx('exhaust'); this.say(1 + rand(3), 'exhaust', .7); await this.intro('流局', '牌都摸完了'); break;
    }
  }
  /** 台詞只看公開事件或純隨機，與手牌、聽牌無關 */
  say(...a) { safe(() => this.speak(...a))(); }
  speak(seat, ev, prob = 1, delay = 0, gap) {
    if (!seat || this.flash || Math.random() > prob || document.hidden) return; const now = Date.now(); if (now - this.lastSay < 5000 && ['taunt', 'idle', 'chi', 'pong'].includes(ev)) return;
    const l = LINES[this.m.seats[seat - 1]]?.[ev]; if (!l?.length) return; this.lastSay = now;
    this.later(delay, () => { if (this.v.$('[data-over]').hidden) fx.speech(this.v.seatEl(seat), l[rand(l.length)], { polite: this.m.s.phase !== 'end', gap }); });
  }

  // ───── 輪到玩家 ─────
  onAsk({ id, legal: l, s }) {
    if (this.dead) return;
    this.ask = { id, legal: l, s, t: performance.now() }; this.hurry = false; this.applySpeed();
    const has = x => l.some(a => a.t === x), win = has('ron') || has('tsumo'), turn = s.phase === 'turn';
    if (this.auto) return void this.later(0, () => { if (this.ask?.id !== id) return; try { if (this.g.submit(id, decide(seatView(s, 0), l, { style: 'balanced', level: this.flash ? 'mid' : 'hard' }))) return; } catch (e) { report(e); } this.g.submit(id, l.find(a => a.t === 'pass') || l.at(-1)); });
    if (!turn && this.nocall && !win) return void this.later(0, () => this.g.submit(id, { t: 'pass' }));
    if (turn && this.autoDrop && !win && !has('ankong') && !has('addkong') && s.drawn != null) return void this.later(260 / this.rate, () => { if (this.autoDrop) this.g.submit(id, { t: 'discard', id: s.drawn }); else this.present(id, l, turn, win); });
    this.present(id, l, turn, win);
  }
  present(id, l, turn, win) {
    if (this.ask?.id !== id) return; this.ask.t = performance.now();
    if (turn) this.later(10, () => this.think0(id));
    this.v.handEl.classList.toggle('live', turn);
    audio.sfx(win ? 'reveal' : 'turn', { gain: win ? 1 : .6 });
    this.acts(l.filter(a => a.t !== 'discard')); this.msg();
    if (this.kb) (turn ? [...this.v.handEl.children].at(-1) : this.v.$('.acts .btn'))?.focus({ preventScroll: true });   // 用鍵盤玩的人：焦點直接跳到該按的地方
    clearTimeout(this.idle); this.idle = this.later(14000, () => { if (this.ask?.id === id) this.say(1 + rand(3), 'idle', .7); });
  }
  think0(id) {   // 輪到自己：算好每張牌打出後的狀況（只用看得到的資訊）
    if (this.ask?.id !== id) return; const v = seatView(this.m.s, 0);
    this.plan = this.set.hints ? plan(v) : null; this.v.marks(this.plan, this.set.danger ? dangerMarks(v) : null); this.msg();
  }
  answered(a) {
    this.ask = null; clearTimeout(this.idle); this.acts(null); this.fb = null; this.plan = null;
    this.v.handEl.classList.remove('live'); this.v.marks(null);
    if (!this.flash) this.later(0, () => this.calcWaits());
  }
  calcWaits() {
    const s = this.m.s; if (s.phase === 'end' || s.phase === 'deal') { this.waits = null; return; }
    const v = seatView(s, 0), was = !!this.waits?.length;
    if (v.hand.length % 3 === 1) { this.waits = this.set.hints ? waitInfo(v) : null; if (this.waits?.length && !was) { audio.sfx('tenpai'); if (!this.flash) { this.tingAt = Date.now(); { const r = this.v.$('.strip').getBoundingClientRect(), w = this.v.tb.getBoundingClientRect(); fx.callout({ left: w.left + w.width / 2 - 20, top: r.top - 36, width: 40, height: 40 }, '聽'); } navigator.vibrate?.([12, 40, 18]); } } if (!this.waits?.length) this.autoDrop = false; }
    this.msg();
  }
  acts(l) {
    const v = this.v, box = v.$('.acts'), ab = v.$('[data-ab]'); this.sure = false;
    this.v.claim(null);
    if (!l?.length) { box.classList.remove('has'); if (ab.firstChild) ab.innerHTML = ''; return; }
    const s = this.m.s, id = s.last?.id, turn = s.phase === 'turn', btn = (i, cls, lab, ts = '') => `<button class="btn ${cls} press" data-act="${i}">${lab}${ts ? `<span class="ts">${ts}</span>` : ''}</button>`;
    if (!turn && s.last) this.v.claim(s.last.from, id, s.last.kong);
    this.actList = l; const order = ['ron', 'tsumo', 'kong', 'ankong', 'addkong', 'pong', 'chi'];
    const html = l.map((a, i) => ({ a, i })).filter(x => x.a.t !== 'pass').sort((x, y) => order.indexOf(x.a.t) - order.indexOf(y.a.t)).map(({ a, i }) => {
      if (a.t === 'ron') return btn(i, 'win', '胡'); if (a.t === 'tsumo') return btn(i, 'win', '自摸');
      if (a.t === 'kong') return btn(i, 'kong', '槓', t(id)); if (a.t === 'ankong') return btn(i, 'kong', '暗槓', tk(a.kind)); if (a.t === 'addkong') return btn(i, 'kong', '加槓', t(a.id));
      if (a.t === 'pong') return btn(i, 'pong', '碰', t(id));
      return btn(i, 'chi', '吃', [...a.ids, id].sort((x, y) => x - y).map(x => t(x, x === id ? 'got' : '')).join(''));
    }).join('');
    ab.innerHTML = `<div class="opts">${html}</div><button class="btn no press" data-act="${turn ? 'hide' : 'pass'}">過</button>`; box.classList.add('has'); ab.classList.toggle('tight', l.filter(a => a.t !== 'pass').length >= 3);
  }
  msg() {
    if (!this.v || this.dead) return; const el = this.v.$('[data-msg]'), s = this.m.s; let h = '';
    const wt = (ws, tai) => ws.slice(0, 7).map(w => `<span class="wt ${w.left ? '' : 'zero'}">${tk(w.k)}剩<b class="num">${w.left}</b>${tai ? `・${w.tai}台` : ''}</span>`).join('') + (ws.length > 7 ? `<span class="wt">等 ${ws.length} 種</span>` : '');
    const my = this.ask && s.phase === 'turn', sel = this.v.sel;
    if (s.phase === 'end') h = '';
    else if (my && sel != null) {
      const p = this.plan?.get(kindOf(sel)), name = nameOf(kindOf(sel));
      const more = p?.waits?.length ? `<span class="why2">打完就聽 ${wt(p.waits, p.waits.length < 3)}</span>`
        : p ? `<span class="why2">${p.shanten <= 0 ? '聽的牌都在自己手上，胡不到' : `打完還差 <b>${p.shanten}</b> 張聽牌，有 <b>${p.total}</b> 張能用`}</span>` : '';
      h = `<div class="pill pick ${p?.waits?.length ? 'turn' : ''}"><b>再點一次，打出${name}</b>${more}</div>`;
    } else if (this.fb) h = `<button class="pill ${this.fb.grade}" data-fb><span class="chip ${this.fb.grade}">${gradeName(this.fb.grade)}</span>${esc(this.fb.short)}<span class="muted">看原因</span></button>`;
    else if (my) { const can = this.plan && [...this.plan.values()].some(p => p.waits?.length); h = `<div class="pill turn">${can ? '可以聽牌了，看標「聽」的牌' : this.m.handNo === 1 && s.rivers[0].length < 2 && this.set.tap !== 'single' ? '輪到你：點一張牌，再點一次打出' : '輪到你，選一張打出'}</div>`; }
    else if (this.waits?.length) h = `<div class="pill">聽 ${wt(this.waits, this.waits.length < 4)}<button class="chip ${this.autoDrop ? 'lamp' : ''}" data-drop aria-pressed="${!!this.autoDrop}">自動摸打</button></div>`;
    if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
  }
  judged(j, ms) {
    if (this.dead) return; const r = this.retry ? { combo: 0 } : progress?.onDecision?.(j, ms) || { combo: 0 }; this.v.combo(r.combo); save();
    if (!this.set.coach || this.flash || this.m.s.phase === 'end') return;
    if (j.grade === 'good') { if (!j.trivial && r.combo >= 5 && r.combo % 5 === 0 && Date.now() - (this.tingAt || 0) > 1200) {   // 剛好同時聽牌：讓「聽」先，兩個大字不疊
        fx.combo(r.combo, this.v.$('.strip .me')); audio.sfx('combo', { pitch: Math.min(8, r.combo / 5) }); } else if (!j.trivial) audio.sfx('good', { gain: .45 }); }
    else if (j.grade !== 'ok') { const b = actionText(j.best, null), f = this.fb = { ...j, short: plain(j.title) || (b ? `${b}會更好` : '還有更好的選擇') }; if (j.grade === 'bad') audio.sfx('bad', { gain: .5 }); this.msg(); this.later(5000, () => { if (this.fb === f) { this.fb = null; this.msg(); } }); }
  }

  // ───── 玩家輸入 ─────
  bind() {
    const tb = this.v.tb, H = this.v.handEl; let d = null;
    const discard = id => { const a = this.ask; if (!a || a.s.phase !== 'turn' || !this.g?.submit(a.id, { t: 'discard', id })) return false; navigator.vibrate?.(8); return true; };
    const tap = (id, was) => {
      const my = this.ask && this.ask.s.phase === 'turn', win = my && this.ask.legal.some(a => a.t === 'tsumo');
      if (my && (was || (this.set.tap === 'single' && !win)) && performance.now() - this.ask.t > 90 && discard(id)) return;
      if (was && !my) this.v.select(null); this.msg();
    };
    const lift = b => b.querySelector('.up').style;
    H.addEventListener('pointerdown', e => {
      this.kb = false;
      const b = e.target.closest('.ht'); if (!b || e.button || d) return; const id = +b.dataset.id;
      d = { id, b, x: e.clientX, y: e.clientY, was: this.v.sel === id, pid: e.pointerId }; if (!d.was) { this.v.select(id); audio.sfx('tick', { gain: .5 }); this.msg(); }
      try { H.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
    });
    H.addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.pid) return; const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.drag && dy < -14 && -dy > Math.abs(dx) * .8) { d.drag = d.moved = true; d.b.classList.add('drag'); }
      if (d.drag) { lift(d.b).transform = `translate(${dx}px,${Math.min(0, dy)}px) scale(1.08)`; return; }
      if (dy > 14) d.moved = true;   // 往下拖＝反悔，放開時不算點
      if (Math.abs(dx) > 12) {   // 橫向滑過去：換選別張
        const o = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.ht'); if (o && o !== d.b && H.contains(o)) { Object.assign(d, { b: o, id: +o.dataset.id, was: false, moved: true, x: e.clientX, y: e.clientY }); this.v.select(d.id); audio.sfx('tick', { gain: .3 }); this.msg(); }
      }
    });
    const up = (e, cancel) => {
      if (!d || e.pointerId !== d.pid) return; const x = d, dy = e.clientY - x.y; d = null; x.b.classList.remove('drag');
      if (!cancel && x.drag && dy < -46 && this.v.ht.has(x.id) && discard(x.id)) return;
      lift(x.b).transform = ''; if (cancel || x.drag) { this.msg(); return; }
      if (this.v.ht.has(x.id) && !x.moved) tap(x.id, x.was);
    };
    H.addEventListener('pointerup', e => up(e)); H.addEventListener('pointercancel', e => up(e, true)); H.addEventListener('lostpointercapture', e => up(e, true));
    H.addEventListener('click', e => { if (e.detail === 0) { const b = e.target.closest('.ht'); if (b) { const id = +b.dataset.id, was = this.v.sel === id; this.v.select(id); tap(id, was); } } });
    tb.addEventListener('click', e => {
      const x = e.target.closest('[data-act],[data-a],[data-fb],[data-drop],[data-tap]'); if (!x || !this.g || x.closest('[data-over]')) return;
      if (x.dataset.act != null) return this.press(x);
      if (x.dataset.fb != null) return this.why();
      if (x.dataset.drop != null) { this.autoDrop = !this.autoDrop; this.msg(); toast(this.autoDrop ? '摸到不能胡的牌會自動打出，再點一次取消' : '已取消自動摸打'); return; }
      if (x.dataset.tap != null) { if (this.v.sel != null) { this.v.select(null); this.msg(); } else if (!this.ask) { this.hurry = true; this.applySpeed(); this.skipThink?.(); } return; }
      const a = x.dataset.a;
      if (a === 'menu') this.menu(); else if (a === 'opp') oppSheet(this.m, +x.dataset.seat); else if (a === 'coach') this.coach();
      else if (a === 'speed') { const i = SPEEDS.findIndex(q => q[0] === this.set.speed); this.set.speed = SPEEDS[(i + 1) % SPEEDS.length][0]; save(); this.applySpeed(); this.tools(); }
      else if (a === 'nocall') { this.nocall = !this.nocall; this.tools(); toast(this.nocall ? '可以吃碰時會自動過，能胡一樣會問你' : '可以吃碰時會問你'); if (this.nocall && this.ask?.s.phase === 'claim' && !this.ask.legal.some(q => q.t === 'ron')) this.g.submit(this.ask.id, { t: 'pass' }); }
    });
    const key = e => {
      if (['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) this.kb = true;
      if (document.querySelector('#sheets .sheet-wrap') || e.ctrlKey || e.metaKey || !this.ask) return;
      if (/^[0-9]$/.test(e.key) || e.key === 'Escape') { const b = e.key === '0' || e.key === 'Escape' ? this.v.$('.acts .no') : this.v.tb.querySelectorAll('.acts .opts .btn')[e.key - 1]; if (b) { this.press(b); e.preventDefault(); } return; }   // 1、2、3 選吃碰槓胡，0 或 Esc 是過
      const ids = [...H.children].map(b => +b.dataset.id), i = ids.indexOf(this.v.sel), n = ids.length;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { this.v.select(ids[i < 0 ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n]); this.v.ht.get(this.v.sel)?.focus({ preventScroll: true }); this.msg(); e.preventDefault(); }
      else if ((e.key === 'Enter' || e.key === 'ArrowUp') && i >= 0 && !e.target.closest?.('button')) { discard(ids[i]); e.preventDefault(); }
    };
    const redraw = () => { if (this.dead || !this.v.relayout()) return; this.v.hand(true); [0, 1, 2, 3].forEach(s => this.v.river(s)); this.showLast(); };
    // 切到背景：牌局停在原地，回來再繼續，不會錯過別人打了什麼；計時器也不在背景跑
    const vis = () => { this.hold('bg', document.hidden); if (document.hidden) clearTimeout(this.idle); else redraw(); };
    addEventListener('keydown', key); document.addEventListener('visibilitychange', vis);
    this.off = () => { removeEventListener('keydown', key); document.removeEventListener('visibilitychange', vis); };
    let W = 0, HH = 0; this.ro = new ResizeObserver(() => { const r = this.root.getBoundingClientRect(); if (Math.abs(r.width - W) < 1 && Math.abs(r.height - HH) < 1) return; W = r.width; HH = r.height; redraw(); }); this.ro.observe(this.root);
  }
  press(x) {
    const a = this.ask; if (!a || performance.now() - a.t < 160) return;   // 按鈕剛冒出來時的誤觸不算
    const k = x.dataset.act;
    if (k === 'hide') { this.acts(null); this.msg(); return; }
    if (k === 'pass') {
      if (a.legal.some(q => q.t === 'ron') && !this.sure) { this.sure = true; x.innerHTML = '真的<br>不胡？'; x.classList.add('sure'); return; }
      this.g.submit(a.id, { t: 'pass' }); return;
    }
    this.g.submit(a.id, this.actList[+k]);
  }
  why() {
    const f = this.fb; if (!f) return; const row = (a, txt, cls) => a && typeof a === 'object' ? `<div class="ad ${cls}"><span class="ts">${a.id != null ? t(a.id) : a.kind != null ? tk(a.kind) : ''}</span><b>${esc(txt)}</b><span></span></div>` : '';
    sheet({ title: plain(f.title) || gradeName(f.grade), html: `<p>${esc(plain(f.why))}</p>${row(f.act, '你選了' + actionText(f.act), '')}${row(f.best, actionText(f.best) + '更好', 'best')}` });
  }
  tools() { const v = this.v; v.$('[data-a="speed"]').textContent = SPEEDS.find(x => x[0] === this.set.speed)?.[1] || '1x'; v.$('[data-a="nocall"]').setAttribute('aria-pressed', !!this.nocall); }
  /** 暫停牌局的理由可以疊加（選單、切到背景），全部解除才繼續 */
  hold(why, on) { const h = this.holds ||= new Set(); if (on) h.add(why); else h.delete(why); this.g?.pause(!this.flash && h.size > 0); }
  applySpeed() { if (!this.dead) fx.speed(this.rate); }
  autoplay(on) { this.auto = on; if (!on) return; if (this.ask) { const a = this.ask; this.onAsk(a); } if (this.m.status === 'handEnd') this.next(); }
  menu() {
    this.hold('menu', true);
    menuSheet({ retry: this.retry, onClose: () => this.hold('menu', false), onLeave: () => this.leave(), onChange: k => {
      if (k === 'speed') { this.applySpeed(); this.tools(); } if (k === 'rows') { this.v.opt.rows = this.set.rows; this.v.relayout(); this.v.all(this.md); this.showLast(); }
      if (k === 'hints') this.calcWaits(); if ((k === 'hints' || k === 'danger') && this.ask?.s.phase === 'turn') this.think0(this.ask.id); if (k === 'coach' && !this.set.coach) { this.fb = null; this.msg(); }
    } });
  }
  coach() {
    const a = this.ask, v = seatView(this.m.s, 0), waits = v.hand.length % 3 === 1 ? waitInfo(v) : null;
    coachSheet({ view: v, waits, live: !!a, advice: a ? advise(v, a.legal) : null, act: x => { if (!a || !this.g.submit(a.id, x)) toast('牌局已經往下走了'); } });
  }

  // ───── 局後與整場 ─────
  /** 結算經驗與成就：每局只算一次（關掉重開也會補算） */
  settle(rec) {
    const m = this.m; if (!rec || m.progId === rec.id) return; m.progId = rec.id;
    try { m.prog = progress?.onHand?.(rec, m.s) || null; } catch (e) { report(e); m.prog = null; }
    save();
  }
  async handEnd(rec) {
    if (!this.retry) { this.settle(rec); await Promise.race([putHand(rec), new Promise(r => setTimeout(r, 1500))]); }
    if (this.dead) return;
    if (!this.flash) { fx.skip(); if (this.after) this.say(...this.after, .85, 120, 46); this.after = null; await this.payUp(rec.result); await this.sleep(350); } if (this.dead) return;
    this.showResult(true);
  }
  /** 銅錢從付的人飛到胡的人，先在牌桌上看懂誰付誰 */
  async payUp(r) {
    const v = this.v, all = r.winners.flatMap(w => w.pays.map(p => ({ ...p, to: w.seat }))); if (!all.length) return;
    const first = (i, k) => all.findIndex(q => q[k] === all[i][k]) < i ? 0 : all.reduce((a, q) => a + (q[k] === all[i][k] ? q.amount : 0), 0);   // 同一人收付多筆時只顯示一次合計
    audio.sfx('coin', { gain: .7 }); await Promise.all(all.map((p, i) => fx.pointsTo(v.seatEl(p.from), v.seatEl(p.to), p.amount, { minus: first(i, 'from'), plus: first(i, 'to') })));
  }
  showResult(animate) {
    const m = this.m; fx.skip(); this.ask = this.waits = this.fb = null; this.acts(null); this.msg(); this.v.center(); this.v.points(m.points);
    const o = this.v.$('[data-over]');
    try { handResult(o, m, { prog: m.prog, animate: animate && !this.flash, on: { next: () => this.next(), leave: () => this.leave(), retry: step => go('table', { mode: 'retry', retry: { handId: m.last.id, step }, resumeAfter: true }) } }); } catch (e) {   // 結算頁畫不出來也要能繼續打
      report(e); o.innerHTML = '<div class="over-in"><section class="sum"><h2 class="rk" style="font-size:34px">這局打完了</h2><p>結算畫面沒畫出來，點數已經算好、牌譜也存了。</p></section></div><div class="over-foot"><button class="btn ghost press" data-a="leave">先離開</button><button class="btn big main press" data-a="next">繼續</button></div>';
      o.hidden = false; o.onclick = e2 => { const a = e2.target.closest('[data-a]')?.dataset.a; if (a === 'next') this.next(); else if (a === 'leave') this.leave(); };
    }
    if (this.auto) this.later(this.flash ? 0 : 600, () => this.next());
  }
  next() {
    const m = this.m, o = this.v.$('[data-over]'); if (this.dead || m.status !== 'handEnd') return;
    if (this.retry) { m.status = 'over'; this.keep(); this.compare(); return; }
    fx.skip(); m.xpH = data().xp;
    if (this.g.next()) { o.hidden = true; o.innerHTML = ''; o.onclick = null; return; }   // 整場結束時不關圖層，直接換成總成績，牌桌不會閃一下
    const v = VENUE_BY_ID[m.venue], b = m.mode === 'boss' ? m.seats.indexOf(v?.boss) + 1 : 0;
    try { m.final = progress?.onMatch?.({ mode: m.mode, venue: m.venue, points: m.points[0], rank: ranks(m.points)[0], avgScore: matchAvg(m) ?? 0, bossBeaten: b > 0 && m.points[0] > m.points[b] }) || {}; } catch (e) { report(e); m.final = {}; }
    save(); this.summary();
  }
  summary() {
    const m = this.m; this.v.points(m.points);
    matchSummary(this.v.$('[data-over]'), m, { final: m.final || {}, on: (a, { beat }) => {
      const again = { mode: m.mode, venue: m.venue, seats: m.seats, hands: m.hands, opts: m.opts, levels: m.players.slice(1).map(p => p.level) }, home = m.mode === 'free' ? 'title' : 'career'; data().match = null; save();
      if (a === 'duel') enter(m.venue, true, { type: 'hands', n: VENUE_BY_ID[m.venue].bossHands });
      else if (a === 'again' || (a === 'go' && m.mode === 'boss' && !beat)) go('table', again, { replace: true });
      else if (a === 'go' && m.final?.story) go('story', { venue: m.venue, part: m.final.story, next: { name: home, params: { venue: m.venue } } }, { replace: true });
      else go(home, { venue: m.venue }, { replace: true });
    } });
  }
  compare() {
    const m = this.m, avg = a => handScore(a) ?? undefined;
    if (!m.cmp) { try { m.cmp = progress?.onRetry?.({ before: avg(this.old.judges.filter(j => j.step >= m.retry.step)), after: avg(m.last.judges) }) || {}; } catch (e) { report(e); m.cmp = {}; } this.keep(); }
    const r = m.cmp;
    fx.skip(); const resumable = !!(this.p.resumeAfter && data().match);
    retryCompare(this.v.$('[data-over]'), m, this.old, { better: r.better, resumable, on: a => a === 'again' ? go('table', this.p, { replace: true }) : this.leave() });
  }
  leave() { if (!this.retry) go('title'); else if (this.p.resumeAfter && data().match) go('table', { resume: true }, { replace: true }); else back(); }
}
