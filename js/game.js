// 牌局流程控制（不碰 DOM，可在 node 直接跑）。
//
// createMatch({mode, venue, seats:[charId×3], players:[null,{id,style,level}×3], hands:{type:'round'|'hands',n}, opts, seed}) → m
//   m 是純 JSON（就是存檔 data().match）：{v, mode, venue, seats, players, hands, opts, seed, points:[4], handNo(1 起),
//     next:{dealer,round,streak,firstDealer}, status:'hand'|'handEnd'|'over', s 引擎狀態, params, hands0, judges, id,
//     history:[{delta,type,winners,loser,avg}], scores:[每個有差別的決定的分數], last 上一局牌譜, retry?}
// createRetry(record, step) → m（mode 'retry'，只有這一局，先重播到第 step 個動作之前）
// createGame(m, ui, brain) → g
//   ui（全部可省略；回傳 Promise 會被等待，但每一步都有上限時間，卡住就放行）：
//     events(evs, s, by) 播動畫   think(seat, s) 電腦思考的停頓   ask({id, legal, s}) 輪到玩家   answered(action) 玩家已決定
//     judged(judge, ms)   handEnd(record, m)   save(m)   error(e)
//   brain：{decide(view,legal,{style,level,random,seed}), judge(view,legal,action)}（可回傳 Promise；judge 可為 null）
//   g.run() 開始或繼續；g.submit(askId, action) → 是否接受；g.next() 下一局（回傳 false 表示整場結束）；g.stop()；g.pause(bool)
// 保險絲：電腦決策丟錯或不合法 → 用安全預設動作；askId 每次遞增，過期或重複的點擊一律無效。
import { handScore } from './coach-score.js';
import { newHand, start, legal, act, pending, view, nextHand } from './engine.js';
import { rng } from './tiles.js';

const mix = (a, b) => { let h = Math.imul((a ^ 0x9E3779B9) >>> 0, 0x85EBCA6B) ^ Math.imul((b + 0x7F4A7C15) >>> 0, 0xC2B2AE35); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); return (h ^ h >>> 13) >>> 0; };
const uid = seed => Date.now().toString(36) + '-' + (seed >>> 0).toString(36);
const CAP_EVENTS = 9000, CAP_THINK = 4000;

export function createMatch({ mode = 'free', venue = 'yard', seats, players, hands = { type: 'hands', n: 4 }, opts = {}, seed } = {}) {
  seed = (seed ?? (Math.random() * 4294967296)) >>> 0;
  const firstDealer = Math.floor(rng(seed)() * 4);
  const m = {
    v: 1, mode, venue, seats, players, hands: { ...hands }, opts: { ...opts }, seed, points: [0, 0, 0, 0], handNo: 0,
    next: { dealer: firstDealer, round: 0, streak: 0, firstDealer }, status: 'hand', history: [], scores: [], last: null,
  };
  deal(m);
  return m;
}
function deal(m) {
  m.handNo++;
  m.params = { ...m.next, seed: mix(m.seed, m.handNo), opts: { ...m.opts } };
  m.s = newHand(m.params); m.id = uid(m.params.seed); m.judges = []; m.auto = []; m.hands0 = null; m.status = 'hand';
}
/** 牌局狀態是否完好：144 張牌不多不少，而且一定有人能動作 */
export function sane(s) {
  try {
    if (s.phase === 'deal') return s.wall.length === 144;
    const ids = [...s.wall.slice(s.head, s.tail), ...s.hands.flat(), ...s.melds.flat().flatMap(x => x.tiles), ...s.flowers.flat(), ...s.rivers.flat().filter(x => !x.claimed).map(x => x.id)];
    if (ids.length !== 144 && s.phase !== 'end' || new Set(ids).size !== ids.length || !Array.isArray(s.log)) return false;
    if (s.phase === 'end') return Array.isArray(s.result?.delta) && Array.isArray(s.result.winners);
    const p = pending(s); for (let i = 0; i < 4; i++) view(s, i);
    return p.length > 0 && p.every(i => legal(s, i).length > 0);
  } catch { return false; }
}
/** 存檔壞掉的牌局：先用動作紀錄重播救回來，救不回來就保留點數、這一局重發 */
export function repair(m, force) {
  if (m.status !== 'hand' || (!force && sane(m.s))) return m;
  if (!force) try {
    const s = newHand(m.params); start(s); for (const x of m.s.log) act(s, x.seat, x.action);
    if (sane(s)) { m.s = s; return m; }
  } catch { /* 紀錄也壞了 */ }
  if (m.next) { m.seed = (m.seed + 1) >>> 0; m.handNo--; deal(m); }
  return m;
}
export function createRetry(rec, step, players) {
  const s = newHand(rec.params); start(s);
  const hands0 = s.hands.map(h => h.slice());
  for (let i = 0; i < step && i < rec.actions.length && s.phase !== 'end'; i++) act(s, rec.actions[i].seat, rec.actions[i].action);
  return {
    v: 1, mode: 'retry', venue: rec.venue, seats: rec.seats, players, hands: { type: 'hands', n: 1 }, opts: rec.params.opts, seed: rec.params.seed,
    points: (rec.points || [0, 0, 0, 0]).map((p, i) => p - (rec.delta?.[i] || 0)), handNo: 1, next: null, status: 'hand', history: [], scores: [], last: null,
    params: rec.params, s, id: 'retry-' + uid(rec.params.seed), judges: [], hands0, retry: { handId: rec.id, step },
  };
}
/** 打完這局之後，整場是否結束 */
export function isLast(m) {
  if (m.mode === 'retry') return true;
  if (m.hands.type === 'hands') return m.handNo >= m.hands.n;
  if (m.s.phase !== 'end') return false;
  const n = nextHand(m.s);
  return n.dealer === n.firstDealer && n.streak === 0 && n.round === m.hands.n % 4;
}
/** 名次（1 起）；同分以離起莊近者在前，玩家同分優先 */
export const ranks = points => points.map((p, i) => 1 + points.filter((q, j) => q > p || (q === p && j < i)).length);
/** 整場決策分：每局 handScore 的平均；還沒有可計分的決定時回傳 null */
export const matchAvg = m => { const a = m.history.map(h => h.avg).filter(x => x != null); return a.length ? average(a) : null; };
export const average = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

/** 永遠合法的預設動作：能過就過，否則打剛摸的牌 */
export function safeAction(s, seat) {
  const l = legal(s, seat);
  return l.find(a => a.t === 'pass') || l.find(a => a.t === 'discard' && a.id === s.drawn) || l.filter(a => a.t === 'discard').pop() || l[0];
}
const RANK = { ron: 3, pong: 2, kong: 2, chi: 1, pass: 0 };

export function createGame(m, ui = {}, brain = {}) {
  let dead = false, running = false, askId = 0, asked = null, held = null, judging = Promise.resolve();
  const oops = e => { try { ui.error?.(e); } catch { /* 回報失敗也不能停 */ } };
  // 有上限時間的等待：ui 丟錯或永遠不 resolve 都會放行
  const wait = (fn, cap) => {
    let p; try { p = fn(); } catch (e) { oops(e); return null; }
    if (!p || typeof p.then !== 'function') return null;
    return new Promise(ok => { const t = setTimeout(ok, cap); p.then(() => { clearTimeout(t); ok(); }, e => { clearTimeout(t); oops(e); ok(); }); });
  };
  const capped = (p, ms) => !p || typeof p.then !== 'function' ? p : new Promise((ok, no) => { const t = setTimeout(() => ok(null), ms); p.then(x => { clearTimeout(t); ok(x); }, e => { clearTimeout(t); no(e); }); });
  const save = () => { try { ui.save?.(m); } catch (e) { oops(e); } };
  const gate = async () => { while (held && !dead) await held.p; };

  function perform(seat, a) {
    const s = m.s; let ev;
    try { ev = act(s, seat, a); } catch (e) { oops(e); ev = act(s, seat, safeAction(s, seat)); }
    save();
    return ev;
  }
  async function botAction(seat) {
    const s = m.s, l = legal(s, seat);
    if (l.length === 1) return l[0];
    // 亂數由（種子、步數、座位）決定，重新載入後電腦的選擇不會改變
    const seed = mix(mix(m.params.seed, s.log.length), seat + 11), p = m.players?.[seat] || {};
    try { return await capped(brain.decide?.(view(s, seat), l, { style: p.style, level: p.level, random: rng(seed), seed }), CAP_THINK) || safeAction(s, seat); } catch (e) { oops(e); return safeAction(s, seat); }
  }
  const typeOf = (v, a) => a.t === 'discard' ? 'discard' : v.phase === 'claim' || a.t === 'tsumo' ? 'claim' : 'kong';
  // 評分：吃碰槓胡過與出牌都評。在背景算，算完再寫進牌譜
  function judge(v, l, a, step, ms) {
    if (!brain.judge || l.length < 2) return;
    judging = judging.then(async () => {
      if (m.status !== 'hand') return;
      const r = await capped(brain.judge(v, l, a), CAP_THINK); if (!r?.grade || m.status !== 'hand' || m.judges.some(j => j.step === step)) return;
      const j = { ...r, type: typeOf(v, a), step, act: a };
      m.judges.push(j); m.judges.sort((x, y) => x.step - y.step); save();
      if (!dead) ui.judged?.(j, ms);
    }).catch(oops);
  }
  // 中途關掉重開時可能漏評的決定，局末補上
  async function fillJudges() {
    if (!brain.judge) return;
    const from = m.retry?.step || 0, have = new Set(m.judges.map(j => j.step)), skip = new Set(m.auto), log = m.s.log;
    if (!log.some((x, i) => x.seat === 0 && i >= from && !have.has(i) && !skip.has(i))) return;
    const s = newHand(m.params); start(s);
    for (let i = 0; i < log.length; i++) {
      if (log[i].seat === 0 && i >= from && !have.has(i) && !skip.has(i)) judge(view(s, 0), legal(s, 0), log[i].action, i, 0);
      act(s, log[i].seat, log[i].action);
    }
    await capped(judging, CAP_THINK);
  }
  async function askHuman() {
    const s = m.s, l = legal(s, 0);
    // 別家已經要做優先權更高的動作時，不必再問
    if (s.phase === 'claim') {
      const top = Math.max(...s.resp.map((r, i) => i && r ? RANK[r.t] : 0)), mine = Math.max(...l.map(a => RANK[a.t]));
      if (mine < 3 && top >= mine && top > 0) { (m.auto ||= []).push(s.log.length); return perform(0, { t: 'pass' }); }
    }
    const id = ++askId, t0 = Date.now(), v = view(s, 0), step = s.log.length;
    const a = await new Promise(ok => {
      asked = { id, legal: l, ok };
      try { ui.ask?.({ id, legal: l, s }); } catch (e) { oops(e); }
    });
    asked = null;
    if (dead) return null;
    const ev = perform(0, a);
    judge(v, l, a, step, Date.now() - t0);
    return ev;
  }
  async function endHand() {
    await capped(judging, CAP_THINK); try { await fillJudges(); } catch (e) { oops(e); }
    if (dead || m.status !== 'hand') return;
    const s = m.s, r = s.result;
    m.points = m.points.map((p, i) => p + r.delta[i]);
    const scores = m.judges.filter(j => !j.trivial).map(j => j.score), hs = handScore(m.judges);
    m.scores.push(...scores);
    m.history.push({ delta: r.delta.slice(), type: r.type, winners: r.winners.map(w => w.seat), loser: r.loser, avg: hs == null ? null : Math.round(hs) });
    m.last = {
      id: m.id, t: Date.now(), mode: m.mode, venue: m.venue, seats: m.seats, params: m.params, actions: s.log.map(x => ({ seat: x.seat, action: x.action, ...(x.ok && { ok: true }) })),
      judges: m.judges, result: r, points: m.points.slice(), delta: r.delta.slice(), hands0: m.hands0, handNo: m.handNo,
    };
    m.status = 'handEnd'; save();
    await wait(() => ui.handEnd?.(m.last, m), 60000);
  }
  async function loop() {
    for (;;) {
      await gate();
      if (dead || m.status !== 'hand') return;
      const s = m.s;
      if (s.phase === 'deal') {
        const ev = start(s); m.hands0 = s.hands.map(h => h.slice()); save();
        await wait(() => ui.events?.(ev, s, null), CAP_EVENTS);
        continue;
      }
      if (s.phase === 'end') { await endHand(); return; }
      const p = pending(s), seat = p.find(x => x !== 0) ?? 0;   // 電腦先在心裡決定，再問玩家，畫面上不透露誰在考慮
      let ev;
      if (seat) {
        const thinking = botAction(seat);   // 與停頓同時進行，不多花時間
        // 只有輪到出牌、或真的要叫牌時才停頓；「過」不停頓，避免洩漏誰有牌可叫
        if (s.phase === 'turn' && ui.think) { await wait(() => ui.think(seat, s), CAP_THINK); await gate(); if (dead) return; }
        const a = await thinking; if (dead) return;
        ev = perform(seat, a);
      } else {
        ev = await askHuman();
        if (dead || !ev) return;
      }
      if (ev.length && ui.events) await wait(() => ui.events(ev, s, seat), CAP_EVENTS);
      if (!ui.ask && !ui.events) await null;
    }
  }
  const g = {
    m, get asked() { return asked && { id: asked.id, legal: asked.legal }; },
    async run() { if (running || dead) return; running = true;
      for (let n = 0; n < 3; n++) try { await loop(); break; } catch (e) { oops(e); if (dead || m.status !== 'hand' || !m.next) break; repair(m, true); save(); }   // 流程出錯也不能停在半路：重發這一局
      running = false; },
    submit(id, a) {
      if (dead || !asked || asked.id !== id) return false;
      const key = x => `${x.t}|${x.id}|${x.kind}|${x.ids}`, hit = asked.legal.find(x => key(x) === key(a));
      if (!hit) return false;
      const { ok } = asked; asked = null;
      try { ui.answered?.(hit); } catch (e) { oops(e); }
      ok(hit); return true;
    },
    /** 下一局；整場結束時把 status 設成 'over' 並回傳 false */
    next() {
      if (m.status !== 'handEnd') return m.status === 'hand';
      if (isLast(m)) { m.status = 'over'; save(); return false; }
      m.next = nextHand(m.s); deal(m); save(); g.run(); return true;
    },
    pause(on) {
      if (on && !held) { let go; const p = new Promise(r => { go = r; }); held = { p, go }; } else if (!on && held) { const h = held; held = null; h.go(); }
    },
    stop() { dead = true; g.pause(false); if (asked) { const { ok } = asked; asked = null; ok(null); } },
  };
  return g;
}
