// 牌桌輔助：聽牌／進張計算、教練模組的安全包裝。只使用 view（看得到的資訊）。
import { counts, kindOf, nameOf } from '../tiles.js';
import { waitsOf, score, dealerTaiOf } from '../score.js';
import { discards, seenOf } from '../hand.js';

let coach = null;
export const loadCoach = () => import('../coach.js').then(m => { coach = m; }).catch(() => { coach = null; });
const guard = (fn, d) => { try { return fn(); } catch (e) { console.warn('[coach]', e); return d; } };

/** 手上 16−3m 張時聽什麼：[{k,left,tai}]（tai 以胡別人打的牌計算，莊家台另計入） */
export function waitInfo(v, ids = v.hand) {
  const melds = v.melds[v.seat], ks = waitsOf(ids, melds); if (!ks.length) return [];
  const seen = seenOf({ ...v, hand: ids.length < v.hand.length ? v.hand : ids });
  return ks.map(k => {
    const id = [0, 1, 2, 3].map(i => k * 4 + i).find(i => !ids.includes(i)) ?? k * 4;
    const tai = guard(() => score({ hand: [...ids, id].sort((a, b) => a - b), melds, flowers: v.flowers[v.seat], winId: id, tsumo: false, seatWind: v.seatWind, roundWind: v.roundWind, waits: ks }).tai, 0);
    return { k, left: Math.max(0, 4 - seen[k]), tai: tai + (v.seat === v.dealer ? dealerTaiOf(v.streak) : 0) };
  });
}
/** 輪到自己出牌時，每種牌打掉後的狀況：Map(kind → {shanten,total,kinds,waits?}) */
export function plan(v) {
  const m = new Map();
  for (const d of guard(() => discards(v), [])) {
    if (d.shanten === 0) { const id = v.hand.find(i => kindOf(i) === d.kind); d.waits = waitInfo(v, v.hand.filter(i => i !== id)); }
    m.set(d.kind, d);
  }
  return m;
}
export const judge = (v, l, a) => coach?.judge ? guard(() => coach.judge(v, l, a), null) : fallbackJudge(v, l, a);
export const danger = v => (coach?.danger ? guard(() => coach.danger(v), {}) : {}) || {};
export function advise(v, l) {
  const r = coach?.advise && guard(() => coach.advise(v, l), null); if (r?.best) return r;
  const win = l.find(a => a.t === 'ron' || a.t === 'tsumo'); if (win) return { best: win, options: [{ action: win, label: actionText(win, v), why: '已經成胡，直接收下。' }] };
  if (v.phase === 'claim') return { best: l.find(a => a.t === 'pass'), options: [] };
  const opts = guard(() => discards(v), []).slice(0, 5).map(d => { const action = l.find(a => a.t === 'discard' && kindOf(a.id) === d.kind); return { action, value: d.total, label: '打' + nameOf(d.kind), why: d.shanten ? `離聽牌還差 ${d.shanten} 張，進張 ${d.kinds.length} 種 ${d.total} 張` : `打出就聽牌，剩 ${d.total} 張可胡` }; }).filter(o => o.action);
  return { best: opts[0]?.action || l[0], options: opts };
}
// coach.js 還沒載入時的簡易評分：只比向聽與進張數
function fallbackJudge(v, l, a) {
  if (a.t !== 'discard') return null;
  const ds = guard(() => discards(v), []), me = ds.find(d => d.kind === kindOf(a.id)), b = ds[0]; if (!me || !b) return null;
  const r = me.shanten > b.shanten ? 0 : b.total ? me.total / b.total : 1, grade = me.shanten > b.shanten ? 'bad' : r > .92 ? 'good' : r > .7 ? 'ok' : 'minor';
  return { type: 'discard', grade, score: { good: 100, ok: 85, minor: 45, bad: 0 }[grade], best: l.find(x => x.t === 'discard' && kindOf(x.id) === b.kind), title: grade === 'bad' ? '退了一步' : grade === 'minor' ? '進張變少了' : '不錯', why: me.shanten > b.shanten ? `打${nameOf(b.kind)}還差 ${b.shanten} 張聽牌，你這樣打會變成差 ${me.shanten} 張。` : `打${nameOf(b.kind)}有 ${b.total} 張進張，你打的有 ${me.total} 張。` };
}
export function actionText(a, v) {
  if (!a) return ''; if (typeof a === 'string') return a;
  const last = v?.last ? nameOf(kindOf(v.last.id)) : '';
  switch (a.t) {
    case 'discard': return '打' + nameOf(kindOf(a.id)); case 'tsumo': return '自摸'; case 'ron': return '胡'; case 'pass': return '過';
    case 'ankong': return '暗槓' + nameOf(a.kind); case 'addkong': return '加槓' + nameOf(kindOf(a.id)); case 'kong': return '槓' + last; case 'pong': return '碰' + last;
    case 'chi': return '吃：用' + a.ids.map(i => nameOf(kindOf(i))).join('、');
  }
  return '';
}
export const kindCount = (ids, k) => counts(ids)[k];
