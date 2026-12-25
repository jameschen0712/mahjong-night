// 整局決策分：只看「真的有差別」的決定。獨立成小檔，頁面不必載入整個教練。
// 每個 judge 帶 loss（比最好的選擇少賺幾點）與 stake（這一手選好選壞差多少；無關緊要＝0）。
// 效率＝1 − 損失總和 ÷ 差別總和：亂打約 0，每步都選最好＝1，再換成好懂的分數。
const TOL = 1.5, CAP = 24;                                   // 差距在誤差內不扣；單一失誤的扣分上限
const CURVE = [[0, 24], [.3, 67], [.8, 74], [1, 100]];
/** judges → 0..100；沒有任何值得計分的決定時回傳 null */
export function handScore(judges) {
  let L = 0, S = 0, old = [];
  for (const j of judges || []) {
    if (typeof j.stake !== 'number') { if (typeof j.score === 'number') old.push(j.score); continue; }   // 舊牌譜
    if (j.trivial) continue;
    S += j.stake; L += Math.min(CAP, Math.max(0, (j.loss || 0) - TOL));
  }
  if (!S) return old.length ? old.reduce((a, b) => a + b, 0) / old.length : null;
  const e = Math.max(0, Math.min(1, 1 - L / S)), i = CURVE.findIndex(c => e <= c[0]) || 1, [x0, y0] = CURVE[i - 1], [x1, y1] = CURVE[i];
  return y0 + (e - x0) / (x1 - x0) * (y1 - y0);
}
/** 多局平均：先算每局再平均 */
export function matchScore(hands) { const a = hands.map(handScore).filter(x => x != null); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }
