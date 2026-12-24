// 電腦對戰場。用法：
//   node tools/arena.mjs duel hard:balanced mid:balanced [局數=400] [seed]   2 對 2，同牌牆換位各打一次
//        選手可加參數微調，例：hard:balanced:risk=1.5,wide=4；coach＝每步照教練 best 打
//   node tools/arena.mjs table hard [局數]        五種風格的吃碰率、放槍率、胡牌率、平均台數（每桌混坐）
//   node tools/arena.mjs fit [局數] [level]        蒐集自我對局資料，擬合聽牌／放槍機率
//   node tools/arena.mjs speed                     單次決策耗時
import * as E from '../js/engine.js';
import * as BE from '../js/bot-eval.js';
import { decide, paramsFor } from '../js/bot.js';
import { rng, kindOf, counts } from '../js/tiles.js';
import { waits } from '../js/hand.js';
import { advise } from '../js/coach.js';

export const botOf = (level, style) => (v, l, r) => decide(v, l, { level, style, random: r });
/** 打一局；seats＝4 個 (view, legal, random)→action。hook 可觀察真實狀態（只供統計） */
export function playHand(seats, seed, { dealer = 0, round = 0, streak = 0, opts, hook } = {}) {
  const s = E.newHand({ dealer, round, streak, seed, opts }), r = [0, 1, 2, 3].map(i => rng(seed * 31 + i * 7919 + 1));
  E.start(s);
  while (s.phase !== 'end') {
    const p = E.pending(s)[0], l = E.legal(s, p), v = E.view(s, p);
    if (hook) hook(s, p, v, l);
    E.act(s, p, seats[p](v, l, r[p]));
  }
  return s;
}
export const stat = xs => { const n = xs.length, m = xs.reduce((a, b) => a + b, 0) / n; return { m, se: Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1) / n) }; };

/** 2 對 2 同牌牆換位對戰 → A 每局平均贏多少（一人份）與標準誤 */
export function duel(A, B, n, seed = 1, budgetMs = 170000) {
  const d = [], t0 = Date.now(), w = { A: 0, B: 0, la: 0, lb: 0, hands: 0 };
  for (let i = 0; i < n && Date.now() - t0 < budgetMs; i++) {
    let x = 0; const at = i % 2 ? [0, 1] : [0, 2];
    for (const flip of [0, 1]) {
      const isA = [0, 1, 2, 3].map(j => at.includes(j) !== !!flip);
      const s = playHand(isA.map(a => a ? A : B), seed * 1000003 + i, { dealer: i % 4, round: (i >> 2) % 4 });
      s.result.delta.forEach((v, j) => { if (isA[j]) x += v / 4; });
      for (const y of s.result.winners) isA[y.seat] ? w.A++ : w.B++;
      if (s.result.loser != null) isA[s.result.loser] ? w.la++ : w.lb++;
      w.hands++;
    }
    d.push(x);
  }
  return { ...stat(d), ...w, sec: (Date.now() - t0) / 1000 };
}

function table(level, n, seed) {
  const ST = ['rush', 'caller', 'safe', 'balanced', 'big'], S = Object.fromEntries(ST.map(k => [k, { h: 0, win: 0, tsu: 0, deal: 0, tai: 0, meld: 0, open: 0, pts: [] }])), t0 = Date.now();
  for (let i = 0; i < n && Date.now() - t0 < 165000; i++) {
    const seats = [0, 1, 2, 3].map(j => ST[(i + j * (1 + (i / 5 | 0) % 4)) % 5]);
    const s = playHand(seats.map(x => botOf(level, x)), seed * 7001 + i, { dealer: i % 4, round: (i >> 2) % 4 });
    seats.forEach((x, j) => {
      const q = S[x], op = s.melds[j].filter(m => m.type !== 'ankong').length; q.h++; q.meld += op; if (op) q.open++; q.pts.push(s.result.delta[j]);
      if (s.result.loser === j) q.deal++;
      const w = s.result.winners.find(y => y.seat === j); if (w) { q.win++; q.tai += w.tai; if (s.result.type === 'tsumo') q.tsu++; }
    });
  }
  console.log(`[${level}] 混坐 ${Math.round((Date.now() - t0) / 1000)} 秒`);
  for (const x of ST) { const q = S[x], p = stat(q.pts), pc = v => (100 * v / q.h).toFixed(1) + '%'; console.log(x.padEnd(9), `局${q.h} 胡${pc(q.win)} 放槍${pc(q.deal)} 有吃碰${pc(q.open)} 副露${(q.meld / q.h).toFixed(2)} 均台${(q.tai / q.win).toFixed(2)} 每局${p.m.toFixed(1)}±${p.se.toFixed(1)}`); }
}

// ---- 擬合：邏輯迴歸（牛頓法） ----
function logit(X, Y, l2 = 1) {
  const d = X[0].length, w = new Array(d).fill(0);
  for (let it = 0; it < 12; it++) {
    const g = w.map(v => -l2 * v), H = w.map((_, i) => w.map((_, j) => i === j ? l2 : 0));
    for (let i = 0; i < X.length; i++) {
      const x = X[i]; let z = 0; for (let a = 0; a < d; a++) z += w[a] * x[a];
      const p = 1 / (1 + Math.exp(-z)), q = p * (1 - p);
      for (let a = 0; a < d; a++) if (x[a]) { g[a] += (Y[i] - p) * x[a]; for (let b = 0; b < d; b++) H[a][b] += q * x[a] * x[b]; }
    }
    for (let i = 0; i < d; i++) { const pv = H[i][i]; for (let j = i; j < d; j++) H[i][j] /= pv; g[i] /= pv; for (let r = 0; r < d; r++) if (r !== i) { const f = H[r][i]; for (let j = i; j < d; j++) H[r][j] -= f * H[i][j]; g[r] -= f * g[i]; } }
    for (let a = 0; a < d; a++) w[a] += g[a];
  }
  return w;
}
function fit(n, level) {
  const ST = ['balanced', 'balanced', 'rush', 'caller', 'safe', 'big'], XT = [], YT = [], XH = [], YH = [], haz = [], tais = [], t0 = Date.now();
  let hands = 0;
  for (let i = 0; i < n && Date.now() - t0 < 120000; i++, hands++) {
    const r = rng(i + 99), seats = [0, 1, 2, 3].map(() => botOf(level, ST[r() * 6 | 0])); const obs = [];
    const s = playHand(seats, 5e6 + i, { dealer: i % 4, hook(s, p, v) {
      if (s.phase !== 'turn' || r() > .5) return;
      const tb = BE.readTable(v), T = Math.ceil(v.left / 4); let sp = 0;
      for (const o of tb.opp) {
        const w = waits(counts(s.hands[o.seat]), s.melds[o.seat].length); XT.push(BE.tenFeatures(o)); YT.push(w.length ? 1 : 0); sp += o.pT; obs.push([o.seat, o.tai]);
        for (const id of v.hand) if (r() < .35) { const k = kindOf(id); if (o.safe.has(k)) continue; XH.push([...BE.tileFeatures(o, k, tb.left)]); YH.push(w.includes(k) ? 1 : 0); }
      }
      haz.push([sp, T, p, s.log.length, hands]);
    } });
    for (const w of s.result.winners) for (const [j, t] of obs) if (j === w.seat) tais.push([t, w.tai]);
    // 之後 4 個動作打牌內是否有別人胡
    const L = s.log.filter(x => x.action.t === 'discard').length; for (const h of haz) if (h[4] === hands) h.push(s.result.type !== 'exhaust' && s.result.winners.some(w => w.seat !== h[2]) ? 1 : 0, L);
  }
  console.log('hands', hands, 'ten', XT.length, 'hit', XH.length, 'hitrate', YH.reduce((a, b) => a + b, 0) / YH.length);
  const f = a => '[' + a.map(x => +x.toFixed(3)).join(', ') + ']';
  console.log('ten:', f(logit(XT, YT)), '\nhit:', f(logit(XH, YH, 3)));
  const by = {}; tais.forEach(([a, b]) => { const k = Math.round(a); (by[k] ||= []).push(b); }); console.log('估台→實際', Object.entries(by).map(([k, v]) => k + ':' + (v.reduce((a, b) => a + b) / v.length).toFixed(1) + '(' + v.length + ')').join(' '));
  const ps = XT.map(x => x.reduce((a, b, i) => a + b * BE.W.ten[i], 0)).map(z => 1 / (1 + Math.exp(-z)));
  const bk = {}; ps.forEach((p, i) => { const k = Math.floor(p * 10); (bk[k] ||= []).push(YT[i]); }); console.log('聽牌校準', Object.entries(bk).map(([k, v]) => k / 10 + ':' + (v.reduce((a, b) => a + b) / v.length).toFixed(2)).join(' '));
  const mv = {}; XT.forEach((x, i) => { const k = x[1] + '/' + Math.floor(x[3] / 4) * 4; (mv[k] ||= []).push(YT[i]); }); console.log('面子/張數 聽牌率', Object.keys(mv).sort().map(k => k + ':' + (mv[k].reduce((a, b) => a + b) / mv[k].length).toFixed(2)).join(' '));
}
// 預估期望值與實際所得的校準（向聽 × 剩餘摸牌數）
function calib(n, level) {
  const B = {}, HZ = {}, t0 = Date.now();
  for (let i = 0; i < n && Date.now() - t0 < 150000; i++) {
    const obs = [], hz = [];
    const push = (v, l) => l.find(a => a.t === 'tsumo' || a.t === 'ron') || BE.evaluate(v, l, { ...BE.BASE_STYLE, risk: 0 }).options[0].action;
    const seats = [0, 1, 2, 3].map(() => botOf(level, 'balanced')); seats[0] = push;      // 0 號永不收手，才量得到「一路打到底」的期望值
    const s = playHand(seats, 9e6 + i, { dealer: i % 4, hook(s, p, v, l) {
      if (s.phase !== 'turn' || p) return;
      const ev = d => BE.evaluate(v, l.filter(a => a.t === 'discard'), { ...BE.BASE_STYLE, depth: d, plan: 0 });
      const A = ev(2), a = A.options[0], b = ev(0).options.find(o => o.kind === a.kind), T = A.planner.T;
      obs.push([p, a.shanten, T >> 2 << 2, a.win, b.win, v.melds[p].length ? 1 : 0]);
      let sp = 0; for (const o of A.table.opp) sp += Math.min(.95, o.pT); hz.push([p, sp, T, s.log.length]);
    } });
    for (const [p, sh, T, x, y, m] of obs) for (const key of [`s${sh} T${String(T).padStart(2, '0')}`, `s${sh} 副露${m}`]) { const q = B[key] ||= [0, 0, 0, 0]; q[0]++; q[1] += x; q[2] += y; q[3] += Math.max(0, s.result.delta[p]); }
    // 危險率：自己下一次摸牌前別人胡
    for (let a = 0; a < hz.length; a++) { const [p, sp, T, at] = hz[a]; const again = s.log.slice(at + 1).some(x => x.seat === p && x.action.t !== 'pass' && (x.action.t === 'discard' || x.ok)); const lost = !again && s.result.type !== 'exhaust' && !s.result.winners.some(w => w.seat === p); const k = `hz pT${(sp * 5 | 0) / 5}`; const q = HZ[k] ||= [0, 0, 0]; q[0]++; q[1] += lost ? 1 : 0; q[2] += sp; const k2 = `hz T${T}`, q2 = HZ[k2] ||= [0, 0, 0]; q2[0]++; q2[1] += lost ? 1 : 0; q2[2] += sp; }
  }
  for (const k of Object.keys(B).sort()) { const q = B[k]; console.log(k.padEnd(9), 'n', q[0], '深算', (q[1] / q[0]).toFixed(0), '淺估', (q[2] / q[0]).toFixed(0), '實際', (q[3] / q[0]).toFixed(0)); }
  for (const k of Object.keys(HZ).sort()) { const q = HZ[k]; console.log(k, q[0], '實際', (q[1] / q[0]).toFixed(3), 'ΣpT', (q[2] / q[0]).toFixed(2)); }
}
function speed() {
  const T = { hard: [], mid: [], easy: [] };
  for (let i = 0; i < 60; i++) playHand([0, 1, 2, 3].map(() => (v, l, r) => { let a; for (const L of ['easy', 'mid', 'hard']) { const t = performance.now(); a = decide(v, l, { level: L, style: 'balanced', random: r }); T[L].push(performance.now() - t); } return a; }), 777 + i);
  for (const L in T) { const x = T[L].slice(200).sort((a, b) => a - b), q = p => x[Math.floor(x.length * p)].toFixed(2); console.log(L, 'n', x.length, '平均', (x.reduce((a, b) => a + b) / x.length).toFixed(2), 'p50', q(.5), 'p95', q(.95), 'p99', q(.99), '最大', q(.9999), 'ms'); }
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [cmd, a, b, c, d] = process.argv.slice(2);
  if (cmd === 'duel') { const p = x => { const [L, st, extra] = x.split(':'); if (L === 'coach') return (v, l) => l.length < 2 ? l[0] : advise(v, l).best; if (!extra) return botOf(L, st); const P = { ...paramsFor(st, L), ...Object.fromEntries(extra.split(',').map(y => { const [k, v] = y.split('='); return [k, +v]; })) }; return (v, l) => l.find(q => q.t === 'tsumo' || q.t === 'ron') || BE.evaluate(v, l, P).options[0].action; }; const r = duel(p(a), p(b), +(c || 400), +(d || 1)); console.log(`${a} 對 ${b}：每人每局 ${r.m.toFixed(1)} ± ${r.se.toFixed(1)}（${(r.m / r.se).toFixed(1)}σ）胡 ${r.A}/${r.B} 放槍 ${r.la}/${r.lb} 共 ${r.hands} 局 ${r.sec.toFixed(0)} 秒`); }
  else if (cmd === 'table') table(a || 'hard', +(b || 1000), +(c || 1));
  else if (cmd === 'fit') fit(+(a || 500), b || 'mid');
  else if (cmd === 'calib') calib(+(a || 500), b || 'hard');
  else speed();
}
