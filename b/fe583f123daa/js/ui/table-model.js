// 畫面用的牌局模型：逐一套用引擎事件，讓動畫能一步一步演；演完必須等於 snapshot(s)。純函式，可在 node 測試。
import { kindOf } from '../tiles.js';
const cm = m => ({ ...m, tiles: m.tiles.slice() });
export const snapshot = s => ({
  hands: s.hands.map(h => h.slice()), drawn: s.phase === 'end' && s.result?.type !== 'tsumo' ? null : s.drawn,
  melds: s.melds.map(a => a.map(cm)), flowers: s.flowers.map(f => f.slice()), rivers: s.rivers.map(r => r.map(x => ({ ...x }))),
  left: s.left, turn: s.turn,
});
export const model = (s, empty) => empty ? { hands: [[], [], [], []], drawn: null, melds: [[], [], [], []], flowers: [[], [], [], []], rivers: [[], [], [], []], left: 63, turn: s.dealer } : snapshot(s);
const drop = (h, id) => { const i = h.indexOf(id); if (i >= 0) h.splice(i, 1); };
const add = (h, id) => { drop(h, id); let i = h.length; while (i && h[i - 1] > id) i--; h.splice(i, 0, id); };
export function apply(m, e) {
  const h = e.seat == null ? null : m.hands[e.seat];
  switch (e.e) {
    case 'deal': m.hands = e.hands.map(x => x.slice().sort((a, b) => a - b)); m.drawn = e.hands[e.seat][16]; m.turn = e.seat; m.left = 63; break;
    case 'draw': m.turn = e.seat; m.left = e.left; m.drawn = e.id; add(h, e.id); break;
    case 'flower':
      drop(h, e.id); m.flowers[e.seat].push(e.id); m.left = e.left;
      if (e.repl != null) { add(h, e.repl); if (m.drawn === e.id) m.drawn = e.repl; } else m.drawn = null;
      break;
    case 'discard': drop(h, e.id); m.drawn = null; m.rivers[e.seat].push({ id: e.id, tsumogiri: e.tsumogiri }); break;
    case 'chi': case 'pong': case 'kong': {
      const r = m.rivers[e.from]; if (r.length) r[r.length - 1].claimed = true;
      for (const i of e.ids) drop(h, i);
      m.melds[e.seat].push(cm(e.meld)); m.turn = e.seat; m.drawn = null; break;
    }
    case 'ankong': for (const i of e.meld.tiles) drop(h, i); m.melds[e.seat].push(cm(e.meld)); m.drawn = null; break;
    case 'addkong': {
      const i = m.melds[e.seat].findIndex(x => x.type === 'pong' && kindOf(x.tiles[0]) === kindOf(e.id));
      drop(h, e.id); if (i >= 0) m.melds[e.seat][i] = cm(e.meld); m.drawn = null; break;
    }
    case 'ron': {
      if (e.flowerWin) { m.drawn = null; break; }
      const r = m.rivers[e.from];
      if (e.robKong) {
        const k = m.melds[e.from].find(x => x.added === e.id);
        if (k) { k.type = 'pong'; k.tiles = k.tiles.filter(i => i !== e.id); delete k.added; r.push({ id: e.id, tsumogiri: false, claimed: true, robbed: true }); }
      } else if (r.length) r[r.length - 1].claimed = true;
      m.drawn = null; break;
    }
    case 'exhaust': m.drawn = null; break;
  }
  return m;
}
