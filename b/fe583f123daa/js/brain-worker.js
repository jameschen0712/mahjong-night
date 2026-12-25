// 背景運算：電腦出牌與教練評分，避免卡住動畫。訊息 {id, fn:'decide'|'judge', args} → {id, ok, r|e}
import { decide } from './bot.js';
import { judge } from './coach.js';
import { rng } from './tiles.js';
const FN = { decide: (v, l, o) => decide(v, l, { ...o, random: rng(o.seed) }), judge };
onmessage = ({ data: { id, fn, args } }) => { try { postMessage({ id, ok: true, r: FN[fn](...args) }); } catch (e) { postMessage({ id, ok: false, e: String(e?.stack || e) }); } };
