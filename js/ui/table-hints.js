// 牌桌輔助：聽牌／進張計算、教練模組的安全包裝。只使用 view（看得到的資訊）。
import { counts, kindOf, nameOf } from '../tiles.js';
import { waitsOf, score, dealerTaiOf } from '../score.js';
import { discards, seenOf } from '../hand.js';
import * as coach from '../coach.js';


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
/** 危險牌標示：Map 以外回傳 {kind:'safe'|'mid'|'hot'}；沒人像要胡時不標，免得滿手都是點 */
export function dangerMarks(v) {
  const d = guard(() => coach.danger(v), null); if (!d) return null;
  if (Math.max(...v.hand.map(i => d[kindOf(i)] || 0)) < .045) return null;
  return Object.fromEntries(Object.entries(d).map(([k, p]) => [k, p < .02 ? 'safe' : p < .09 ? 'mid' : 'hot']));
}
export function advise(v, l) {
  const r = guard(() => coach.advise(v, l), null); if (r?.best) return r;
  // 只有教練丟錯時才會走到這裡
  return { best: l.find(a => a.t === 'ron' || a.t === 'tsumo') || l.find(a => a.t === 'pass') || l.at(-1), options: [] };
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
/** 教練的說明改成白話：不讓新手看到「進張」 */
export const plain = s => String(s || '').replace(/進張差不多/g, '有用的牌差不多').replace(/([一二三四五六七八九\d]+)種進張/g, '$1種有用的牌').replace(/進張/g, '有用的牌');
export const kindCount = (ids, k) => counts(ids)[k];
