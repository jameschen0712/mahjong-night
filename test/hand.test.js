import test from 'node:test';
import assert from 'node:assert/strict';
import { shanten, waits, ukeire, discards, seenOf } from '../js/hand.js';
import { rng, counts, NAMES } from '../js/tiles.js';

// 獨立的暴力法：逐一嘗試所有「對子＋面子」組合，帶上限剪枝，算離胡牌最少缺幾張
const MELDS = [];
for (let k = 0; k < 34; k++) MELDS.push([k, k, k]);
for (let k = 0; k < 27; k++) if (k % 9 < 7) MELDS.push([k, k + 1, k + 2]);
function brute(c, meldCount) {
  const need = 5 - meldCount; let best = 99; const u = new Array(34).fill(0);
  const put = k => ++u[k] > c[k] ? 1 : 0;
  const go = (from, left, cost) => {
    if (cost >= best) return;
    if (!left) { best = cost; return; }
    for (let i = from; i < MELDS.length; i++) {
      const [a, b, d] = MELDS[i]; const x = put(a) + put(b) + put(d);
      if (x < 3 && u[a] <= 4 && u[b] <= 4 && u[d] <= 4) go(i, left - 1, cost + x);
      u[a]--; u[b]--; u[d]--;
    }
  };
  // 完全沒碰到手牌的面子成本 3，另外用上界處理：先給全補的上界
  best = need * 3 + 2;
  for (let p = 0; p < 34; p++) { const x = put(p) + put(p); if (x < 2) go(0, need, x); u[p] -= 2; }
  if (!meldCount) best = Math.min(best, bruteLigu(c));
  return best - 1;
}
// 七對一刻：枚舉刻子是哪一種，其餘 34 種各可出 0/1/2 對（2 對＝四張）
function bruteLigu(c) {
  let best = 99;
  for (let t = 0; t < 34; t++) {
    let dp = new Array(8).fill(99); dp[0] = Math.max(0, 3 - c[t]);
    for (let k = 0; k < 34; k++) if (k !== t) {
      const n = [...dp];
      for (let j = 0; j < 8; j++) for (const q of [1, 2]) if (j >= q) n[j] = Math.min(n[j], dp[j - q] + Math.max(0, q * 2 - c[k]));
      dp = n;
    }
    best = Math.min(best, dp[7]);
  }
  return best;
}
function randomHand(r, n, kinds) {
  const pool = []; for (const k of kinds) for (let i = 0; i < 4; i++) pool.push(k);
  const c = new Array(34).fill(0);
  for (let i = 0; i < n; i++) c[pool.splice(r() * pool.length | 0, 1)[0]]++;
  return c;
}
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const POOLS = [range(0, 34), range(0, 9), range(0, 18), range(9, 27), range(18, 34), range(27, 34).concat([0, 8, 9, 17, 18, 26])];

test('向聽與暴力法一致', () => {
  const r = rng(7);
  for (let i = 0; i < 4000; i++) {
    const m = r() * 6 | 0, n = 16 - 3 * m + (r() < .5 ? 1 : 0), ks = POOLS[r() * POOLS.length | 0];
    const c = randomHand(r, n, ks);
    assert.equal(shanten(c, m), brute(c, m), JSON.stringify([m, c]));
  }
});
test('嚦咕嚦咕向聽與暴力法一致', () => {
  const r = rng(8);
  for (let i = 0; i < 3000; i++) {
    const c = new Array(34).fill(0); let n = 16 + (i & 1);
    while (n > 0) { const k = r() * 34 | 0, q = Math.min(n, 4 - c[k], 1 + (r() * 4 | 0)); c[k] += q; n -= q; }
    assert.equal(shanten(c, 0), brute(c, 0), JSON.stringify(c));
  }
});
test('進張＝摸了向聽真的變少的牌；聽牌＝加上就胡', () => {
  const r = rng(9);
  for (let i = 0; i < 3000; i++) {
    const m = r() * 6 | 0, c = randomHand(r, 16 - 3 * m, POOLS[r() * POOLS.length | 0]);
    const s = shanten(c, m), exp = [];
    for (let k = 0; k < 34; k++) if (c[k] < 4) { c[k]++; if (shanten(c, m) < s) exp.push(k); c[k]--; }
    assert.deepEqual(ukeire(c, m).kinds.map(x => x.k), exp);
    assert.deepEqual(waits(c, m), s === 0 ? exp : []);
  }
});
const H = s => { const c = new Array(34).fill(0); for (const w of s.split(' ')) c[NAMES.indexOf(w)]++; return c; };
test('常見聽牌型', () => {
  const base = '一筒 一筒 一筒 五筒 六筒 七筒 東風 東風 東風';
  const w = s => waits(H(base + ' ' + s)).map(k => NAMES[k]).join('');
  assert.equal(w('二萬 三萬 四萬 五萬 六萬 九條 九條'), '一萬四萬七萬');
  assert.equal(w('二萬 二萬 二萬 三萬 七條 八條 九條'), '一萬三萬四萬');
  assert.equal(w('一條 二條 三條 五條 五條 白板 白板'), '五條白板');
  assert.equal(waits(H('一萬 一萬 三萬 三萬 五筒 五筒 八筒 八筒 二條 二條 東風 東風 白板 白板 九條 九條')).length, 8);
});
const VIEW = hand => ({ seat: 0, turn: 0, hand, drawn: hand.at(-1), melds: [[], [], [], []], rivers: [[], [], [], []] });
test('剩餘張數扣掉看得見的牌；discards 夠快', () => {
  const v = VIEW([4, 8, 36, 40, 44, 52, 56, 60, 72, 76, 80, 108, 109, 110, 120, 121, 132]);
  v.rivers[1] = [{ id: 0 }, { id: 1 }, { id: 12, claimed: true }]; v.melds[2] = [{ type: 'pong', tiles: [12, 13, 14] }];
  const seen = seenOf(v); assert.equal(seen[0], 2); assert.equal(seen[3], 3);
  const d = discards(v); assert.equal(d[0].kind, 33); assert.equal(d[0].shanten, 0);
  assert.deepEqual(d[0].kinds, [{ k: 0, left: 2 }, { k: 3, left: 1 }]);
  const r = rng(5), hs = Array.from({ length: 500 }, () => { const w = range(0, 136); return VIEW(Array.from({ length: 17 }, () => w.splice(r() * w.length | 0, 1)[0])); });
  hs.forEach(discards);
  const t = performance.now(); hs.forEach(discards); const ms = (performance.now() - t) / hs.length;
  assert.ok(ms < 6, `discards ${ms}ms`); console.log('discards 平均', ms.toFixed(3), 'ms');
});
