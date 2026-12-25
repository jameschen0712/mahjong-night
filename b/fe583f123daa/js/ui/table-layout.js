// 牌桌尺寸計算：給定可用寬高，算出手牌、牌河、兩側欄位的大小（px）。純函式。
const CAP = 18;   // 每家牌河以 18 張估算；超過時該家牌河自動縮小
export function layout(W, H, { rows = 2, sat = 0, sab = 0, sal = 0, sar = 0 } = {}) {
  const iw = W - sal - sar, wide = iw > H * 1.02, small = H - sat - sab < 700;
  const big = !wide && iw >= 700 && !small, tall = wide && H >= 760, low = wide && H < 480;   // big：直式平板；tall：桌機；low：橫式手機
  const two = !wide && rows === 2 && iw < (big ? 1100 : 760);
  const per = two ? 9 : 17, gap = two ? 7 : wide ? 12 : 5, pad = wide ? 12 : 6;
  const maxHand = low ? 50 : tall ? 76 : big ? 80 : 64;
  const hw = Math.min(maxHand, (iw - pad * 2 - gap) / per), hh = hw * 4 / 3, lift = wide && H < 480 ? 9 : 12;
  const L = {
    W, H, sat, sab, sal, sar, wide, two, small, big, tall, low, hw, hh, gap, lift,
    topH: wide ? 0 : big ? 60 : 48, oppH: low ? 42 : tall ? 78 : wide ? 66 : small ? 48 : big ? 92 : 58,
    barH: wide ? (H < 480 ? 50 : 60) : big ? 72 : 54, stripH: wide ? 0 : small ? 36 : big ? 60 : 42,
    sideW: low ? 132 : wide ? Math.max(118, Math.min(tall ? 226 : 210, iw * .155)) : big ? 124 : small ? 72 : 70,
  };
  L.handH = (two ? 2 : 1) * hh + (two ? 4 : 0) + lift + 6 + sab;
  L.bottomH = L.handH + L.barH + L.stripH;
  L.midY = sat + L.topH + L.oppH + (wide ? 2 : 6);
  L.midH = H - L.bottomH - L.midY - 4;
  L.midW = iw - 2 * L.sideW - (low ? 56 : wide ? 2 * Math.max(26, iw / 2 - 640) + 36 : 3);   // 扣掉兩側底板與它離螢幕邊的距離
  L.grow = 0;   // 吃碰後手牌變少時，手牌最多能放大多少高度
  // 由大到小試牌河尺寸
  const cMin = wide ? 98 : big ? 110 : iw < 384 ? 68 : 74, g = 5;
  let best = null;
  if (!wide) {   // 直式：上下兩家的牌河可以比左右兩家大，把高度用滿
    let top = 0;
    for (let w = big ? 54 : 40; w >= 13; w -= .5) for (const sc of [3, 4, 5]) for (let tp = 7; tp <= 10; tp++) for (const up of two ? [0, 14, 26] : [0]) {   // up：留給手牌放大的高度
      const h = w * 4 / 3, sr = Math.ceil(CAP / sc), tr = Math.ceil(CAP / tp);
      if (2 * sc * w + cMin + 2 * g > L.midW || sr * h < 84) continue;
      const wt = Math.floor(Math.min(L.midW / tp, (L.midH - up - 2 * g - sr * h) / (2 * tr) * .75, w * 1.3) * 2) / 2, v = w * 1.5 + wt + up * (small ? .17 : .13);
      if (wt >= w && v > top) { top = v; best = { w, h, wt, sc, tp, tr, sr }; }
    }
    if (best) L.grow = Math.max(0, Math.min(big ? 60 : 34, L.midH - 2 * g - best.sr * best.h - 2 * best.tr * best.wt * 4 / 3));
  }
  for (let w = tall ? 54 : wide ? 42 : 34; w >= 13 && !best; w -= .5) {
    const h = w * 4 / 3;
    for (const sc of wide ? [6, 5, 4, 3] : [3, 4, 5]) {
      const tp = Math.min(Math.floor((L.midW + 1) / w), low ? CAP : 10), tr = Math.ceil(CAP / tp), sr = Math.ceil(CAP / sc);
      if (2 * sc * w + cMin + 2 * g > L.midW || (2 * tr + sr) * h + 2 * g > L.midH || sr * h < 84) continue;
      best = { w, h, sc, tp, tr, sr }; break;
    }
  }
  best ||= { w: 13, h: 17.3, sc: 3, tp: 9, tr: 2, sr: 6 };
  best.wt ||= best.w;
  const free = L.midW - 2 * best.sc * best.w - 2 * g;
  if (L.two && L.grow) { L.handH += L.grow; L.bottomH += L.grow; L.midH -= L.grow; }
  L.river = best; L.cap = CAP; L.ctr = Math.min(free, wide || big ? 160 : 132, best.sr * best.h);
  L.blockW = 2 * best.sc * best.w + L.ctr + 2 * g; L.g = g;
  L.meldW = low ? 20 : tall ? 34 : wide ? 27 : (L.sideW - (big ? 6 : 4)) / 3;
  return L;
}
/** 手牌每張的位置：回傳 [{id,x,y}]（相對手牌區左上，y 為上緣） */
export function handSlots(L, ids, drawn) {
  const rest = ids.filter(i => i !== drawn), n = rest.length + (drawn == null ? 0 : 1), out = [];
  const iw = L.W - L.sal - L.sar, oneRow = !L.two || n <= 9;
  // 以「這個階段最多幾張」置中並固定上下排張數，摸牌與打牌時其他牌不會左右晃、也不會上下換排
  const c = 16 - 3 * Math.floor((17 - n) / 3), top = oneRow ? 0 : Math.min(rest.length, Math.floor(c / 2)), full = oneRow ? c + 1 : c - top + 1;
  // 吃碰之後手牌變少，有空間就把牌放大
  const hw = !L.two ? L.hw : Math.max(L.hw, Math.min((iw - 12 - L.gap) / full, L.hw + (L.grow || 0) * .375, L.big ? 92 : 56)), hh = hw * 4 / 3;
  const x0 = L.sal + (iw - (full * hw + L.gap)) / 2, bot = L.handH - 6 - L.sab, y2 = L.two ? bot - hh : L.lift, y1 = y2 - hh - 4;
  rest.forEach((id, i) => out.push(i < top ? { id, x: x0 + i * hw, y: y1 } : { id, x: x0 + (i - top) * hw, y: y2 }));
  if (drawn != null) out.push({ id: drawn, x: x0 + (rest.length - top) * hw + L.gap, y: y2, drawn: true });
  return { slots: out, hw, hh, oneRow: oneRow && L.two };
}
