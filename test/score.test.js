import test from 'node:test';
import assert from 'node:assert/strict';
import { score, isWin, isWinCounts, waitsOf, payments, flowerWind, dealerItemsOf } from '../js/score.js';
import { counts, kindOf } from '../js/tiles.js';

// 記號：123m 萬、p 筒、s 條、z 字（1-7 東南西北中發白）
export function parse(str, used = new Set()) {
  const out = [];
  for (const [, ds, t] of str.matchAll(/(\d+)([mpsz])/g)) for (const d of ds) {
    const k = { m: 0, p: 9, s: 18, z: 27 }[t] + +d - 1;
    let id = k * 4; while (used.has(id)) id++;
    assert.ok(id < k * 4 + 4, '超過四張 ' + str);
    used.add(id); out.push(id);
  }
  return out;
}
// 名稱, 手牌(不含胡張), 胡張, 副露, 選項, 預期台數, 預期 id（排序）
function run(hand, win, melds, o = {}) {
  const used = new Set();
  const ms = (melds || []).map(x => {
    const [t, body] = x.split(':'); const tiles = parse(body, used);
    return { type: t, tiles };
  });
  const h = parse(hand, used), w = parse(win, used)[0];
  assert.equal(h.length, 16 - 3 * ms.length, '張數 ' + hand);
  return score({ hand: [...h, w], melds: ms, winId: w, flowers: (o.fl || []).map(k => k + 102), tsumo: !!o.tsumo,
    seatWind: o.sw ?? 1, roundWind: o.rw ?? 0, isDealer: o.dealer, streak: o.streak, flags: o.flags || {} });
}
const C = [
  // 門清／自摸／平胡
  ['門清平胡', '123m456m789p234s55p34s', '5s', [], {}, 3, 'menqing pinghu'],
  ['平胡聽三洞仍算', '123m456m789p55p23456s', '7s', [], {}, 3, 'menqing pinghu'],
  ['平胡可吃牌', '456m789p234s55p34s', '5s', ['chi:123m'], {}, 2, 'pinghu'],
  ['自摸無平胡', '456m789p234s55p34s', '5s', ['chi:123m'], { tsumo: 1 }, 1, 'tsumo'],
  ['門清自摸 3', '123m456m789p234s55p34s', '5s', [], { tsumo: 1 }, 3, 'menqingTsumo'],
  ['有花無平胡', '123m456m789p234s55p34s', '5s', [], { fl: [34] }, 1, 'menqing'],
  ['字眼無平胡', '123m456m789p234s33z34s', '5s', [], {}, 1, 'menqing'],
  ['嵌張', '123m456m789p234m55p35s', '4s', [], {}, 2, 'menqing single'],
  ['邊張 3', '123m456m789p234s55p12s', '3s', [], {}, 2, 'menqing single'],
  ['邊張 7', '123m456m789p234s55p89s', '7s', [], {}, 2, 'menqing single'],
  ['單吊', '123m456m789p234s678s5p', '5p', [], {}, 2, 'menqing single'],
  ['釣兩頭（2345）不是平胡也不是獨聽', '123m456m789p678s2345s', '5s', [], {}, 1, 'menqing'],
  ['暗槓仍門清', '456m789p55p23434s', '5s', ['ankong:1111m'], {}, 1, 'menqing'],
  ['暗槓門清自摸', '456m789p55p23434s', '5s', ['ankong:1111m'], { tsumo: 1 }, 3, 'menqingTsumo'],
  ['明槓破門清', '456m789p55p23434s', '5s', ['kong:1111m'], {}, 0, ''],
  ['加槓破門清', '456m789p55p23434s', '5s', ['addkong:1111m'], { tsumo: 1 }, 1, 'tsumo'],
  ['兩面但另一頭自己握四張＝獨聽', '456m789p55p34s', '5s', ['chi:123m', 'ankong:2222s'], {}, 1, 'single'],
  ['3-6 聽 3：345 的 3 端平胡', '123m456m789p234s55p45s', '3s', [], {}, 3, 'menqing pinghu'],
  ['看似嵌張其實兩洞（23345 聽 1、4）是平胡', '123m456m789p234s55p35s', '4s', [], {}, 3, 'menqing pinghu'],
  // 特殊時機
  ['搶槓', '456m789p234s55p34s', '5s', ['chi:123m'], { flags: { robKong: 1 } }, 3, 'pinghu robKong'],
  ['槓上開花', '789p55p234s34s', '5s', ['chi:123m', 'kong:4444m'], { tsumo: 1, flags: { afterKong: 1 } }, 2, 'afterKong tsumo'],
  ['海底撈月', '456m789p234s55p34s', '5s', ['chi:123m'], { tsumo: 1, flags: { lastTile: 1 } }, 2, 'haidi tsumo'],
  ['河底撈魚', '456m789p234s55p34s', '5s', ['chi:123m'], { flags: { lastTile: 1 } }, 3, 'hedi pinghu'],
  ['槓上開花＋海底', '789p55p234s34s', '5s', ['chi:123m', 'kong:4444m'], { tsumo: 1, flags: { afterKong: 1, lastTile: 1 } }, 3, 'afterKong haidi tsumo'],
  ['天胡不計門清自摸獨聽', '123m456m789p234s55p35s', '4s', [], { tsumo: 1, flags: { heaven: 1 } }, 24, 'heaven'],
  ['地胡', '123m456m789p234s55p34s', '5s', [], { tsumo: 1, flags: { earth: 1 } }, 16, 'earth'],
  ['天胡可疊牌型', '111m444m777p55p34s789s', '5s', [], { tsumo: 1, flags: { heaven: 1 } }, 26, 'heaven sananke'],
  // 字牌
  ['圈風', '456m789p234s55p11z', '1z', ['chi:123m'], {}, 1, 'roundWind'],
  ['門風', '456m789p234s55p22z', '2z', ['chi:123m'], {}, 1, 'seatWind'],
  ['圈風兼門風', '456m789p234s55p11z', '1z', ['chi:123m'], { sw: 0 }, 2, 'roundWind seatWind'],
  ['客風無台', '456m789p234s55p33z', '3z', ['chi:123m'], {}, 0, ''],
  ['紅中', '456m789p234s55p55z', '5z', ['chi:123m'], {}, 1, 'dragon'],
  ['兩組三元牌', '789p55p34s', '5s', ['chi:123m', 'pong:666z', 'pong:555z'], {}, 2, 'dragon dragon'],
  ['小三元不另計三元牌', '789p34s77z', '5s', ['chi:123m', 'pong:666z', 'pong:555z'], {}, 4, 'xiaosanyuan'],
  ['大三元不另計三元牌', '55p34s', '5s', ['chi:123m', 'pong:666z', 'pong:555z', 'pong:777z'], {}, 8, 'dasanyuan'],
  ['小四喜不另計圈門風', '34s44z', '5s', ['chi:123m', 'pong:111z', 'pong:222z', 'pong:333z'], {}, 8, 'xiaosixi'],
  ['大四喜不另計圈門風', '55p34s', '5s', ['pong:111z', 'pong:222z', 'pong:333z', 'pong:444z'], {}, 16, 'dasixi'],
  ['三風刻非小四喜', '34s55p', '5s', ['chi:123m', 'pong:111z', 'pong:222z', 'pong:333z'], {}, 2, 'roundWind seatWind'],
  // 花
  ['正花兩張', '456m789p234s55p34s', '5s', ['chi:123m'], { fl: [35, 39] }, 2, 'flower flower'],
  ['花非正花', '456m789p234s55p34s', '5s', ['chi:123m'], { fl: [34, 36] }, 0, ''],
  ['花槓不另計正花', '456m789p234s55p34s', '5s', ['chi:123m'], { fl: [34, 35, 36, 37] }, 2, 'flowerKong'],
  ['花槓＋另一組正花', '456m789p234s55p34s', '5s', ['chi:123m'], { fl: [34, 35, 36, 37, 39] }, 3, 'flower flowerKong'],
  ['西家正花＝秋菊', '456m789p234s55p34s', '5s', ['chi:123m'], { sw: 2, fl: [36, 41] }, 2, 'flower flower'],
  ['北家正花＝冬竹', '456m789p234s55p34s', '5s', ['chi:123m'], { sw: 3, fl: [37, 40] }, 2, 'flower flower'],
  ['八花（關閉花胡時）', '456m789p234s55p34s', '5s', ['chi:123m'], { fl: [34, 35, 36, 37, 38, 39, 40, 41] }, 8, 'eightFlowers'],
  // 求人
  ['全求人不計獨聽', '5p', '5p', ['chi:123m', 'chi:456m', 'pong:999s', 'chi:789p', 'chi:234s'], {}, 2, 'quanqiu'],
  ['半求人＋自摸', '5p', '5p', ['chi:123m', 'chi:456m', 'pong:999s', 'chi:789p', 'chi:234s'], { tsumo: 1 }, 2, 'banqiu tsumo'],
  ['有暗槓就不是全求人', '5p', '5p', ['chi:123m', 'chi:456m', 'ankong:9999s', 'chi:789p', 'chi:234s'], {}, 1, 'single'],
  ['全求人碰碰胡', '5p', '5p', ['pong:111m', 'pong:444m', 'kong:9999s', 'pong:777p', 'pong:222s'], {}, 6, 'pengpeng quanqiu'],
  // 暗刻
  ['三暗刻放槍靠兩面', '111m444m777p55p34s', '5s', ['chi:123s'], {}, 2, 'sananke'],
  ['放槍成刻只算二暗刻', '111m444m77p55p', '5p', ['chi:123s', 'chi:456s'], {}, 0, ''],
  ['自摸成刻算三暗刻', '111m444m77p55p', '5p', ['chi:123s', 'chi:456s'], { tsumo: 1 }, 3, 'sananke tsumo'],
  ['暗槓算暗刻', '444m777p55p34s', '5s', ['ankong:1111m', 'chi:123s'], {}, 2, 'sananke'],
  ['明槓不算暗刻', '444m777p55p34s', '5s', ['kong:1111m', 'chi:123s'], {}, 0, ''],
  ['四暗刻', '111m444m777p222s55p34s', '5s', [], {}, 6, 'menqing sianke'],
  ['四暗刻碰碰胡（放槍）', '111m444m777p222s99p88s', '8s', [], {}, 10, 'menqing pengpeng sianke'],
  ['五暗刻自摸', '111m444m777p222s99p88s', '8s', [], { tsumo: 1 }, 15, 'menqingTsumo pengpeng wuanke'],
  ['五暗刻單吊放槍', '111m444m777p222s888s9m', '9m', [], {}, 14, 'menqing pengpeng single wuanke'],
  ['碰碰胡', '444m77p88p', '8p', ['pong:111m', 'pong:222s', 'pong:333s'], {}, 4, 'pengpeng'],
  ['取高：111222333 解刻', '111222333m99p78s', '9s', ['chi:456p'], {}, 2, 'sananke'],
  ['取高：同分任取其一，不會相加', '111222333m99p789p78s', '9s', [], {}, 3, 'menqing sananke'],
  ['胡張放順子保暗刻', '444m777p222s55p46m', '5m', ['chi:123s'], {}, 3, 'sananke single'],
  ['胡張可放順子也可放刻：4445 型', '333m777p222s45m55p', '3m', ['chi:123s'], {}, 2, 'sananke'],
  // 一色
  ['混一色', '456m789m55m34m', '5m', ['chi:123m', 'pong:333z'], {}, 4, 'hunyise'],
  ['清一色平胡', '456m789m34m99m', '5m', ['chi:123m', 'chi:123m'], {}, 10, 'pinghu qingyise'],
  ['清一色不計混一色', '456p789p11p34p', '5p', ['chi:123p', 'pong:999p'], {}, 8, 'qingyise'],
  ['混一色紅中門風', '34m55m', '5m', ['chi:123m', 'pong:222z', 'pong:555z', 'chi:789m'], {}, 6, 'dragon hunyise seatWind'],
  ['字一色碰碰胡大三元', '33z44z', '4z', ['pong:111z', 'pong:555z', 'pong:666z', 'pong:777z'], {}, 29, 'dasanyuan pengpeng roundWind ziyise'],
  ['字一色大四喜', '5z', '5z', ['pong:111z', 'pong:222z', 'pong:333z', 'pong:444z', 'pong:666z'], {}, 39, 'dasixi dragon pengpeng quanqiu ziyise'],
  // 嚦咕
  ['嚦咕八面聽', '1133m5599m2277p44s66s', '6s', [], {}, 8, 'ligu'],
  ['嚦咕單吊計獨聽', '1133m5599m2277p444s6s', '6s', [], {}, 9, 'ligu single'],
  ['嚦咕自摸只加自摸', '1133m5599m2277p44s66s', '6s', [], { tsumo: 1 }, 9, 'ligu tsumo'],
  ['嚦咕四張算兩對', '1111m5599m2277p44s66s', '6s', [], {}, 8, 'ligu'],
  ['嚦咕字刻計台', '1133557799m1122z55z', '5z', [], {}, 13, 'dragon hunyise ligu'],
  ['嚦咕天胡', '1133m5599m2277p44s66s', '6s', [], { tsumo: 1, flags: { heaven: 1 } }, 32, 'heaven ligu'],
  ['莊家台另列', '456m789p234s55p34s', '5s', ['chi:123m'], { sw: 0, dealer: true, streak: 2 }, 2, 'pinghu'],
];
let n = 0;
for (const [name, h, w, m, o, tai, ids] of C) {
  n++;
  test('算台 ' + name, () => {
    const r = run(h, w, m, o); assert.ok(r, '應成胡');
    assert.equal(r.items.map(i => i.id).sort().join(' '), ids);
    assert.equal(r.tai, tai);
    assert.equal(r.tai, r.items.reduce((a, i) => a + i.tai, 0));
  });
}
test('手工案例至少 60 個', () => assert.ok(n >= 60, String(n)));

test('不成胡與張數錯誤', () => {
  assert.equal(isWin(parse('123m456m789p234s55p35s6s'), 0), false);
  assert.equal(isWin(parse('123m456m789p55p'), 0), false);
  assert.equal(isWin(parse('123m55p'), 4), true);
  assert.equal(isWin(parse('891m55p'), 4), false);
  assert.equal(isWin(parse('123z55p'), 4), false);
  assert.equal(isWin(parse('1133m5599m2277p446s666s').slice(0, 14), 1), false);
  assert.equal(run('123m456m789p234s55p35s', '6s'), null);
});
test('waitsOf', () => {
  assert.deepEqual(waitsOf(parse('123m456m789p55p23456s')), [18, 21, 24]);
  assert.deepEqual(waitsOf(parse('1133m5599m2277p44s66s')), [0, 2, 4, 8, 10, 15, 21, 23]);
  assert.deepEqual(waitsOf(parse('1111m')), []);
});
test('花位', () => assert.deepEqual([34, 35, 36, 37, 38, 39, 40, 41].map(flowerWind), [0, 1, 2, 3, 0, 1, 3, 2]));
test('isWin 與暴力拆解一致', () => {
  const brute = (c, sets, pair) => {
    const k = c.findIndex(x => x); if (k < 0) return !sets && pair;
    const go = (ds, s, p) => { for (const d of ds) c[d]--; const r = ds.every(d => c[d] >= 0) && brute(c, s, p); for (const d of ds) c[d]++; return r; };
    return (sets && go([k, k, k], sets - 1, pair)) || (!pair && go([k, k], sets, true)) ||
      (sets && k < 27 && k % 9 < 7 && go([k, k + 1, k + 2], sets - 1, pair)) || false;
  };
  const ligu = c => c.filter(x => x & 1).length === 1 && c.includes(3) && c.reduce((a, b) => a + b) === 17;
  let x = 7, wins = 0; const R = m => (x = (x * 48271) % 2147483647) % m;
  for (let t = 0; t < 60000; t++) {
    const m = R(6), c = new Array(34).fill(0), span = [9, 12, 18, 34][R(4)], off = R(35 - span);
    let left = 17 - 3 * m;
    if (t % 2) { while (left) { const k = off + R(span); if (c[k] < 4) { c[k]++; left--; } } } else {
      const p = off + R(span); c[p] += 2; left -= 2;
      for (let guard = 0; left && guard < 500; guard++) { const k = off + R(span), ds = R(2) || k >= 27 || k % 9 > 6 ? [k, k, k] : [k, k + 1, k + 2]; if (ds[0] === ds[1] ? c[k] <= 1 : ds.every(d => c[d] < 4)) { for (const d of ds) c[d]++; left -= 3; } }
      if (left) continue;
      if (R(3) === 0) { const a = c.findIndex(v => v), b = R(34); if (c[b] < 4) { c[a]--; c[b]++; } }
    }
    const e = brute(c, 5 - m, false) || (!m && ligu(c));
    wins += e; assert.equal(isWinCounts(c, m), e, c.join(''));
  }
  assert.ok(wins > 10000);
});

test('付款：放槍一家付', () => {
  const p = payments({ winners: [{ seat: 1, tai: 5 }], loser: 2, dealer: 0 });
  assert.deepEqual(p.delta, [0, 200, -200, 0]);
});
test('付款：閒家自摸，只有莊家多付連莊台', () => {
  const p = payments({ winners: [{ seat: 1, tai: 1 }], loser: null, dealer: 0, streak: 2 });
  assert.deepEqual(p.delta, [-220, 460, -120, -120]);
  assert.deepEqual(p.pays[0].map(x => x.dealerTai), [5, 0, 0]);
});
test('付款：莊家自摸三家都加', () => assert.deepEqual(payments({ winners: [{ seat: 3, tai: 3 }], loser: null, dealer: 3, streak: 1 }).delta, [-220, -220, -220, 660]));
test('付款：放槍給莊家／莊家放槍', () => {
  assert.deepEqual(payments({ winners: [{ seat: 0, tai: 0 }], loser: 1, dealer: 0 }).delta, [120, -120, 0, 0]);
  assert.deepEqual(payments({ winners: [{ seat: 1, tai: 0 }], loser: 0, dealer: 0, streak: 1 }).delta, [-160, 160, 0, 0]);
});
test('付款：一炮三響分開算，只有莊家那筆加台', () =>
  assert.deepEqual(payments({ winners: [{ seat: 0, tai: 1 }, { seat: 1, tai: 1 }, { seat: 3, tai: 2 }], loser: 2, dealer: 0, streak: 1, base: 50, unit: 10 }).delta, [90, 60, -220, 70]));
test('莊家台標示', () => {
  const r = run('456m789p234s55p34s', '5s', ['chi:123m'], { dealer: true, streak: 2 });
  assert.equal(r.dealerTai, 5); assert.equal(r.tai, 2);
  assert.deepEqual(dealerItemsOf(2).map(i => i.name), ['莊家', '連2拉2']); assert.equal(dealerItemsOf(0).length, 1);
});
test('score 平均 < 1ms', () => {
  const t = performance.now(); for (let i = 0; i < 2000; i++) run('111222333m444555m1p', '1p');
  const ms = (performance.now() - t) / 2000; assert.ok(ms < 1, ms + 'ms');
});
