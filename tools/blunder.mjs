// 電腦蠢棋偵測：讓五種風格混坐自我對局，抓出可疑的打法並分類。用法：
//   node tools/blunder.mjs [hard|mid] [局數=200] [seed=1] [show=每類印幾個例子]
//   node tools/blunder.mjs [hard|mid] [局數] [seed] ref=20     另外把每個「倒退」與「不倒退」各重洗看不見的牌打到底 20 次，比實得點數
// 倒退＝打完離聽牌比最好的打法遠。分四類：
//   守　換到的牌明顯比較安全，或剩下的摸牌已經來不及胡
//   大　換到的大牌路線（混一色、清一色、碰碰胡、大小三元）至少多 3 台、離得夠近、剩的牌夠摸
//   寬　只是放棄差很遠的嚦咕嚦咕（七對＋一刻），照一般 5 面子＋1 對算並沒有退，進張反而變多
//   無　以上都不是＝沒道理
import * as E from '../js/engine.js';
import { readTable } from '../js/bot-eval.js';
import { decide } from '../js/bot.js';
import { Hand, handIds, discards } from '../js/hand.js';
import { kindOf, nameOf, rng, isFlower } from '../js/tiles.js';
import { playHand, botOf, stat } from './arena.mjs';

const ST = ['rush', 'caller', 'safe', 'balanced', 'big'];
const cnt = ids => { const c = new Array(34).fill(0); for (const i of ids) c[kindOf(i)]++; return c; };
/** 各種大牌還差幾張（含最後胡的那張）→ [{name, tai, need}]；不看電腦自己的估法，避免球員兼裁判 */
export function routes(c, melds) {
  const out = [], mk = melds.map(m => kindOf(m.tiles[0])), n = melds.length;
  for (let s = 0; s < 3; s++) {
    if (mk.some(k => k < 27 && (k / 9 | 0) !== s)) continue;
    for (const honor of [true, false]) {
      if (!honor && mk.some(k => k >= 27)) continue;
      const d = c.map((x, k) => (k >= 27 ? honor : (k / 9 | 0) === s) ? x : 0);
      out.push({ name: honor ? '混一色' : '清一色', tai: honor ? 4 : 8, need: new Hand(d, n).shanten() + 1 });
    }
  }
  if (!melds.some(m => m.type === 'chi')) {
    let t = 0, p = 0; for (const x of c) x >= 3 ? t++ : x === 2 ? p++ : 0;
    const M = 5 - n, tt = Math.min(t, M), pp = Math.min(p + t - tt, M - tt + 1);
    out.push({ name: '碰碰胡', tai: 4, need: 2 * (M - tt) + 1 - pp + Math.max(0, M - tt - pp) });
  }
  return out;
}
/** 倒退分類。keep＝不倒退裡最好的，pick＝實際打的（都來自 discards(view)） */
export function classify(v, tb, keep, pick) {
  const c = cnt(handIds(v)), ms = v.melds[v.seat], T = v.left >> 2;
  if (keep.shanten >= T || tb.risk[keep.kind] - tb.risk[pick.kind] >= 5) return ['守', ''];
  if (keep.shanten === 0 && !keep.total) return ['守', '聽的牌沒了'];
  if (!ms.length && keep.shanten > 0 && pick.total > keep.total) {
    const std = k => { const d = c.slice(); d[k]--; return new Hand(d, 0).shanten(false); };
    let best = 99; for (let k = 0; k < 34; k++) if (c[k]) best = Math.min(best, std(k));
    if (std(pick.kind) <= best) return ['寬', ''];
  }
  const after = k => { const d = c.slice(); d[k]--; return routes(d, ms); }, a = after(pick.kind), b = after(keep.kind);
  for (let i = 0; i < a.length; i++) {
    const r = a[i], slack = keep.shanten === 0 ? 1 : 2;
    if (r.need < b[i].need && r.need - (keep.shanten + 1) <= slack && T >= r.need * 2) return ['大', r.name];     // 真的往大牌近了一步，且只多繞一兩張
  }
  return ['無', ''];
}
const show = v => { const s = handIds(v).slice().sort((a, b) => a - b).map(i => nameOf(kindOf(i))).join(' '); return `${s}｜副露 ${v.melds[v.seat].map(m => m.type + nameOf(kindOf(m.tiles[0]))).join(' ') || '無'}｜剩${v.left}`; };

/** 重洗 seat 看不見的牌，照 action 打下去到底 → seat 實得 */
export function rollout(s, seat, action, seed, level = 'mid', style = 'balanced') {
  const t = structuredClone(s), r = rng(seed), hid = [], slot = [];
  for (let j = 0; j < 4; j++) if (j !== seat) t.hands[j].forEach((id, i) => { hid.push(id); slot.push([t.hands[j], i]); });
  const hands = hid.length;
  for (let i = t.head; i < t.tail; i++) { hid.push(t.wall[i]); slot.push([t.wall, i]); }
  for (let i = hid.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [hid[i], hid[j]] = [hid[j], hid[i]]; }
  for (let i = 0, j = hands; i < hands; i++) while (isFlower(hid[i])) { [hid[i], hid[j]] = [hid[j], hid[i]]; j++; }   // 花不會留在手上
  hid.forEach((id, i) => { slot[i][0][slot[i][1]] = id; }); t.hands.forEach(h => h.sort((a, b) => a - b));
  if (t.phase === 'claim') t.opt = t.opt.map((o, j) => j === seat ? o : []);      // 別家的牌換過了，原本的吃碰胡選項不算數
  E.act(t, seat, action);
  while (t.phase !== 'end') { const p = E.pending(t)[0], l = E.legal(t, p); E.act(t, p, decide(E.view(t, p), l, { level, style: p === seat ? style : 'balanced', random: r })); }
  const w = t.result.winners.find(x => x.seat === seat); return { d: t.result.delta[seat], tai: w ? w.tai : null };
}

export function run(level, n, seed, { ref = 0, budgetMs = 210000 } = {}) {
  const R = Object.fromEntries(ST.map(k => [k, { h: 0, turn: 0, 守: 0, 大: 0, 寬: 0, 無: 0, 拆聽: 0, 拆聽無: 0, 不胡: 0, 尾槓: 0, 尾大: 0, 莊退: 0, 冤槍: 0, 空聽: 0 }])), ex = [], t0 = Date.now(); let hands = 0;
  const note = (type, st, v, text, extra) => ex.push({ type, st, text: `${show(v)}｜${text}`, ...extra });
  for (let i = 0; i < n && Date.now() - t0 < budgetMs; i++, hands++) {
    const seats = [0, 1, 2, 3].map(j => ST[(i + j * (1 + (i / 5 | 0) % 4)) % 5]); let state; for (const x of seats) R[x].h++;
    playHand(seats.map(st => { const bot = botOf(level, st), q = R[st]; return (v, l, r) => {
      const a = bot(v, l, r), T = v.left >> 2;
      if (l.some(x => x.t === 'ron' || x.t === 'tsumo') && a.t !== 'ron' && a.t !== 'tsumo') { q.不胡++; note('不胡', st, v, a.t); }
      if (['ankong', 'addkong', 'kong'].includes(a.t)) {
        const tb = readTable(v), c = cnt(handIds(v)), h = new Hand(c, v.melds[v.seat].length), ms = v.melds[v.seat].length;
        const k = a.t === 'ankong' ? a.kind : kindOf(a.t === 'kong' ? v.last.id : a.id), d = c.slice(); d[k] = a.t === 'addkong' ? d[k] - 1 : 0;
        const s1 = new Hand(d, a.t === 'addkong' ? ms : ms + 1).shanten(), s0 = a.t === 'kong' ? h.shanten() : discards(v)[0].shanten;
        if (s1 > s0 || (T <= 4 && s1 > 0 && tb.opp.some(o => o.pT > .5) && a.t !== 'ankong')) { q.尾槓++; const e = {};
          if (ref) {      // 和「不槓」的最好打法比
            const l2 = l.filter(x => !['ankong', 'addkong', 'kong'].includes(x.t)), b = decide(v, l2, { level: 'hard', style: 'balanced' }), A = [], B = [];
            for (let z = 0; z < ref; z++) { A.push(rollout(state, v.seat, a, z * 77 + i, 'mid', st)); B.push(rollout(state, v.seat, b, z * 77 + i, 'mid', st)); }
            Object.assign(e, { cls: '槓', A, B, gain: (A.reduce((x, y) => x + y.d, 0) - B.reduce((x, y) => x + y.d, 0)) / ref });
          }
          note('亂槓', st, v, a.t + nameOf(k) + ` 向聽${s0}→${s1}${ref ? ' 重打差' + e.gain.toFixed(0) : ''}`, e); }
      }
      if (a.t !== 'discard') return a;
      q.turn++;
      const D = discards(v), pick = D.find(x => x.kind === kindOf(a.id)), tb = readTable(v);
      const keep = D.filter(x => x.shanten === D[0].shanten).sort((x, y) => (y.total - x.total) || tb.risk[x.kind] - tb.risk[y.kind])[0];
      if (pick.shanten === 0 && !pick.total && keep.total) { q.空聽++; note('空聽', st, v, '打' + nameOf(pick.kind)); }
      // 來不及胡了還打明顯比較危險的牌
      const safe = D.reduce((x, y) => tb.risk[y.kind] < tb.risk[x.kind] ? y : x);
      if (keep.shanten > T && tb.risk[pick.kind] - tb.risk[safe.kind] > 5) { q.冤槍++; note('冤槍', st, v, `打${nameOf(pick.kind)}險${tb.risk[pick.kind].toFixed(0)}，${nameOf(safe.kind)}險${tb.risk[safe.kind].toFixed(0)}`); }
      if (pick.shanten > keep.shanten) {
        const [cls, why] = classify(v, tb, keep, pick); q[cls]++;
        if (keep.shanten === 0) { q.拆聽++; if (cls === '無') q.拆聽無++; }
        if (cls !== '守' && cls !== '寬' && T < 9) q.尾大++;
        if (cls !== '守' && cls !== '寬' && v.dealer === v.seat) q.莊退++;
        const e = { cls }; if (ref) { const act = l.find(x => x.t === 'discard' && kindOf(x.id) === keep.kind), A = [], B = [];
          for (let z = 0; z < ref; z++) { A.push(rollout(state, v.seat, a, z * 77 + i, 'mid', st)); B.push(rollout(state, v.seat, act, z * 77 + i, 'mid', st)); }
          e.gain = A.reduce((x, y) => x + y.d, 0) / ref - B.reduce((x, y) => x + y.d, 0) / ref; e.A = A; e.B = B; }
        note('倒退' + cls, st, v, `打${nameOf(pick.kind)}(差${pick.shanten}/${pick.total}張/險${tb.risk[pick.kind].toFixed(0)}) 而非 ${nameOf(keep.kind)}(差${keep.shanten}/${keep.total}張/險${tb.risk[keep.kind].toFixed(0)}) ${why}${ref ? ' 重打差' + e.gain.toFixed(0) : ''}`, e);
      }
      return a;
    }; }), seed * 7001 + i, { dealer: i % 4, round: (i >> 2) % 4, hook: s => { state = s; } });
  }
  return { R, ex, hands };
}
if (process.argv[1]?.endsWith('blunder.mjs')) {
  const av = process.argv.slice(2), opt = Object.fromEntries(av.filter(x => x.includes('=')).map(x => x.split('='))), [level = 'hard', n = 200, seed = 1] = av.filter(x => !x.includes('='));
  const { R, ex, hands } = run(level, +n, +seed, { ref: +(opt.ref || 0) });
  console.log(`[${level}] ${hands} 局；每種風格坐的局數、出牌數、倒退（守／大／寬／沒道理）、拆聽牌（其中沒道理）、其他`);
  for (const x of ST) { const q = R[x]; console.log(x.padEnd(9), `局${q.h} 出牌${q.turn} 倒退 守${q.守} 大${q.大} 寬${q.寬} 無${q.無}｜拆聽${q.拆聽}(無${q.拆聽無})｜有胡不胡${q.不胡} 亂槓${q.尾槓} 空聽${q.空聽} 冤槍${q.冤槍}｜剩不到9巡還退${q.尾大} 莊家退${q.莊退}`); }
  if (opt.ref) for (const c of ['守', '大', '寬', '無', '槓']) for (const big of [true, false]) { const g = ex.filter(e => e.cls === c && (e.st === 'big') === big); if (g.length > 1) { const s = stat(g.map(e => e.gain)), avg = k => { const w = g.flatMap(e => e[k]).filter(x => x.tai != null), all = g.length * +opt.ref; return `胡${(100 * w.length / all).toFixed(0)}% 均台${(w.reduce((x, y) => x + y.tai, 0) / w.length).toFixed(1)}`; }; console.log(`重打 ${c} ${big ? 'big' : '其他'} n${g.length} ${c === '槓' ? '槓比不槓' : '倒退比不倒退'}每局 ${s.m.toFixed(1)}±${s.se.toFixed(1)}｜倒退 ${avg('A')}｜不退 ${avg('B')}`); } }
  if (opt.show) { const m = {}; for (const e of ex) { m[e.type] = (m[e.type] || 0) + 1; if (m[e.type] <= +opt.show) console.log(e.type, e.st, e.text); } }
}
