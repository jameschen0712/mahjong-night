// 牌桌尺寸計算：給定可用寬高，算出手牌、牌河、兩側欄位的大小（px）。純函式。
const CAP = 18;   // 每家牌河以 18 張估算；超過時該家牌河自動縮小
export function layout(W, H, { rows = 2, sat = 0, sab = 0, sal = 0, sar = 0 } = {}) {
  const iw = W - sal - sar, wide = iw > H * 1.02, small = H - sat - sab < 700;
  const two = !wide && rows === 2 && iw < 760;
  const per = two ? 9 : 17, gap = two ? 7 : wide ? 12 : 5, pad = wide ? 12 : 6;
  const maxHand = wide ? (H < 480 ? 50 : 64) : 64;
  const hw = Math.min(maxHand, (iw - pad * 2 - gap) / per), hh = hw * 4 / 3, lift = wide && H < 480 ? 9 : 12;
  const L = {
    W, H, sat, sab, sal, sar, wide, two, small, hw, hh, gap, lift,
    topH: wide ? 0 : 48, oppH: wide ? (H < 480 ? 42 : 66) : small ? 48 : 58,
    barH: wide ? (H < 480 ? 50 : 60) : 54, stripH: wide ? 0 : small ? 36 : 42,
    sideW: wide ? Math.max(118, Math.min(210, iw * .155)) : iw >= 384 ? 62 : 58,
  };
  L.handH = (two ? 2 : 1) * hh + (two ? 4 : 0) + lift + 6 + sab;
  L.bottomH = L.handH + L.barH + L.stripH;
  L.midY = sat + L.topH + L.oppH + (wide ? 2 : 6);
  L.midH = H - L.bottomH - L.midY - 4;
  L.midW = iw - 2 * L.sideW - (wide ? 24 : 6);
  // 由大到小試牌河尺寸
  const cMin = wide ? 98 : 78, g = 5;
  let best = null;
  for (let w = wide ? 42 : 34; w >= 13 && !best; w -= .5) {
    const h = w * 4 / 3;
    for (const sc of wide ? [6, 5, 4, 3] : [3, 4, 5]) {
      const tp = Math.min(Math.floor((L.midW + 1) / w), wide ? 10 : 10), tr = Math.ceil(CAP / tp), sr = Math.ceil(CAP / sc);
      if (2 * sc * w + cMin + 2 * g > L.midW || (2 * tr + sr) * h + 2 * g > L.midH || sr * h < 84) continue;
      best = { w, h, sc, tp, tr, sr }; break;
    }
  }
  best ||= { w: 13, h: 17.3, sc: 3, tp: 9, tr: 2, sr: 6 };
  const free = L.midW - 2 * best.sc * best.w - 2 * g;
  L.river = best; L.cap = CAP; L.ctr = Math.min(free, wide ? 150 : 132, best.sr * best.h);
  L.blockW = 2 * best.sc * best.w + L.ctr + 2 * g; L.g = g;
  L.meldW = wide ? (H < 480 ? 17 : 27) : (L.sideW - 4) / 3;
  return L;
}
/** 手牌每張的位置：回傳 [{id,x,y}]（相對手牌區左上，y 為上緣） */
export function handSlots(L, ids, drawn) {
  const rest = ids.filter(i => i !== drawn), n = rest.length + (drawn == null ? 0 : 1), out = [];
  const iw = L.W - L.sal - L.sar, oneRow = !L.two || n <= 9;
  const top = oneRow ? 0 : Math.floor(rest.length / 2), y2 = L.lift + (L.two ? L.hh + 4 : 0);
  // 以「這個階段最多幾張」置中，摸牌與打牌時其他牌不會左右晃
  const c = 16 - 3 * Math.floor((17 - n) / 3), full = oneRow ? c + 1 : Math.ceil(c / 2) + 1;
  const x0 = L.sal + (iw - (full * L.hw + L.gap)) / 2;
  rest.forEach((id, i) => out.push(i < top ? { id, x: x0 + i * L.hw, y: L.lift } : { id, x: x0 + (i - top) * L.hw, y: y2 }));
  if (drawn != null) out.push({ id: drawn, x: x0 + (rest.length - top) * L.hw + L.gap, y: y2, drawn: true });
  return { slots: out, oneRow: oneRow && L.two };
}
