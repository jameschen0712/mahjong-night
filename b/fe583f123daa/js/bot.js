// 電腦對手：decide(view, legalActions, {style, level, random}) → 其中一個合法 action。只吃 view，不偷看。
//   level  hard 看好幾步、會算台數與危險度；mid 只看進張、只防很明顯的聽牌；
//          easy 像剛學會的人：捨不得丟字牌、看到就吃碰、很少防守、常看走眼
//   style  rush 亂衝 / caller 愛吃碰 / safe 膽小 / big 做大牌 / balanced
import { kindOf } from './tiles.js';
import { evaluate, readTable, BASE_STYLE } from './bot-eval.js';
import { Hand, handIds } from './hand.js';

export const STYLES = {
  balanced: {},
  rush: { risk: .08, future: 0, meld: 7, plan: .3, tai: .6 },
  caller: { risk: .7, future: .6, meld: 26, plan: .75 },
  safe: { risk: 1.5, future: .9, meld: -7 },
  big: { tai: 3, plan: 1.5, meld: -12, future: .4, closed: .2 },
};
export const paramsFor = (style, level) => ({ ...BASE_STYLE, ...(STYLES[style] || {}), ...(level === 'mid' ? { depth: 0, wide: 1, look: 0 } : {}) });

export function decide(view, legal, { style = 'balanced', level = 'mid', random = Math.random } = {}) {
  if (!legal.length) return null;
  if (legal.length === 1) return legal[0];
  const win = legal.find(a => a.t === 'tsumo' || a.t === 'ron');
  if (win) return win;
  if (level === 'easy') return easy(view, legal, style, random);
  if (level === 'mid') return mid(view, legal, style, random);
  return pickTile(view, legal, evaluate(view, legal, paramsFor(style, 'hard')).options[0].action);
}
// 同一種牌有剛摸的就打剛摸的（不洩漏手牌有變動）
function pickTile(view, legal, a) {
  if (a.t !== 'discard' || view.drawn == null || kindOf(a.id) !== kindOf(view.drawn)) return a;
  return legal.find(x => x.t === 'discard' && x.id === view.drawn) || a;
}
const gauss = r => r() + r() + r() - 1.5;

// ---- 中等：同一套估法但只看眼前進張，危險度打折扣，偶爾算錯 ----
function mid(view, legal, style, random) {
  const st = paramsFor(style, 'mid'), { options, table } = evaluate(view, legal, st);
  const alarm = table.opp.some(o => o.pT > .5);
  const ready = options.some(o => o.action.t === 'discard' && o.shanten === 0 && o.total > 0);   // 已經能聽牌：不會看走眼去拆
  const T = view.left >> 2, late = options.every(o => !(o.shanten < T));       // 剩的牌已經不夠聽牌再胡：至少會挑安全的打
  let best = null, bv = -1e9;
  for (const o of options) {
    if (o.retreat) continue;                                                     // 會看走眼，但不會沒事把快湊好的牌拆掉
    const v = o.value + (alarm || late ? 0 : (o.risk || 0) * .8) + gauss(random) * (late ? 2 : ready ? 6 : 15);
    if (v > bv) { bv = v; best = o; }
  }
  return pickTile(view, legal, best.action);
}

// ---- 初級 ----
const EASY = {
  balanced: { call: .7, fear: .45, honor: 3 }, rush: { call: .8, fear: .05, honor: 3.4 }, caller: { call: .97, fear: .25, honor: 3.4 },
  safe: { call: .4, fear: 1.1, honor: .8 }, big: { call: .5, fear: .3, honor: 3.2 },
};
function easy(view, legal, style, random) {
  const E = EASY[style] || EASY.balanced, me = view.seat, n = view.melds[me].length;
  const c = new Array(34).fill(0); for (const id of handIds(view)) c[kindOf(id)]++;
  if (view.phase === 'claim') {
    const calls = legal.filter(a => a.t !== 'pass'), pass = legal.find(a => a.t === 'pass');
    const k = kindOf(view.last.id), s0 = new Hand(c, n).shanten();
    let pick = null, bs = 99;
    if (s0 === 0 && calls.every(a => a.t !== 'kong')) return pass;                   // 已經聽牌就不亂動
    if (style === 'safe' && view.left < 28 && s0 > 1) return pass;                    // 膽小的人後段不敢再把手牌攤開
    for (const a of calls) {
      const c2 = c.slice(); if (a.t === 'kong') c2[k] = 0; else for (const i of a.ids) c2[kindOf(i)]--;
      const h = new Hand(c2, n + 1), ds = []; const s = h.spare(ds);
      if (a.t !== 'kong' && s >= s0 && (ds.length < 2 && ds[0] === k || c[k] >= 3)) continue;   // 吃進來又打同一張、拆三張去碰，都是白忙
      const v = s - (a.t === 'pong' ? .3 : 0) - (a.t === 'kong' ? .4 : 0);
      if (v < bs) { bs = v; pick = a; }
    }
    // 看到就想吃碰：沒幫助也常常叫，倒退才會忍住
    const p = bs < s0 ? E.call : bs < s0 + .5 ? E.call * .8 : 0;
    return pick && random() < p ? pick : pass;
  }
  const kong = legal.find(a => a.t === 'ankong' || a.t === 'addkong');
  if (kong && random() < .85) return kong;
  const tb = readTable(view);
  const scary = Math.max(...tb.opp.map(o => o.melds.length >= 4 ? .9 : o.melds.length === 3 && o.n > 6 ? .6 : view.left < 20 ? .35 : 0), style === 'safe' ? (view.left < 40 || tb.opp.some(o => o.melds.length > 1 && o.n > 5) ? .65 : 0) : 0);   // 膽小的人早早就開始怕
  const afraid = random() < scary * E.fear, real = view.left < 20 || tb.opp.some(o => o.melds.length >= 3);
  // 大牌型的新手只想留同一門
  let fav = -1; if (style === 'big') { const t = [0, 1, 2].map(s => c.slice(s * 9, s * 9 + 9).reduce((a, b) => a + b, 0)); fav = t.indexOf(Math.max(...t)); }
  const h = new Hand(c, n); let best = null, bv = -1e9; const ks = [];
  for (const a of legal) {
    if (a.t !== 'discard') continue;
    const k = kindOf(a.id); h.sub(k); const s = h.improve(ks); h.add(k);
    let v;
    if (afraid) v = -tb.risk[k] * .6 + gauss(random) * (style === 'safe' ? 2 : 4) - s * (real ? 1 : 7);
    else {
      v = -s * 9 + Math.min(ks.length, 9) * .45 + gauss(random) * 2.6;
      if (k >= 27) v -= c[k] > 1 ? E.honor : E.honor * .8;         // 捨不得丟字牌
      if (fav >= 0 && k < 27 && (k / 9 | 0) !== fav) v += 3.2;
    }
    if (v > bv) { bv = v; best = a; }
  }
  return best;
}
