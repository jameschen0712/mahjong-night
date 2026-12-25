import test from 'node:test';
import assert from 'node:assert/strict';
import { newHand, start, legal, act, pending, view, nextHand, stackWall, maskEvent } from '../js/engine.js';
import { kindOf, isFlower } from '../js/tiles.js';

const K = { m: 0, p: 9, s: 18, z: 27 };
// 依序配發實體牌；f1-f8 為花
function deck() {
  const used = new Set();
  return str => {
    const out = [];
    for (const [, ds, t] of str.matchAll(/(\d+)([mpszf])/g)) for (const d of ds) {
      let id = t === 'f' ? 135 + +d : (K[t] + +d - 1) * 4;
      while (used.has(id)) id++;
      used.add(id); out.push(id);
    }
    return out;
  };
}
// 垃圾牌：各家互不相吃碰的手牌由測試自己指定
function setup({ hands = [], draws = '', tail = '', dealer = 0, ...rest }) {
  const d = deck(), hs = [0, 1, 2, 3].map(i => d(hands[i] || ''));
  const s = newHand({ dealer, wall: stackWall({ dealer, hands: hs, draws: d(draws), tail: d(tail), seed: 5 }), ...rest });
  return { s, ev: start(s), d };
}
const k = str => deck()(str).map(kindOf)[0];
const dis = (s, seat, str) => act(s, seat, legal(s, seat).find(a => a.t === 'discard' && kindOf(a.id) === k(str)));
const doT = (s, seat, t, f = () => true) => { const a = legal(s, seat).find(x => x.t === t && f(x)); assert.ok(a, `座位 ${seat} 應可 ${t}：` + JSON.stringify(legal(s, seat).filter(x => x.t !== 'discard'))); return act(s, seat, a); };
const has = (s, seat, t) => legal(s, seat).some(a => a.t === t);
const passAll = s => { const ev = []; while (s.phase === 'claim') ev.push(...doT(s, pending(s)[0], 'pass')); return ev; };
const ids = r => r.items.map(i => i.id).sort().join(' ');

// 常用手牌：J 是難以吃碰的散牌；T14 聽 1、4 條（門清平胡型，眼 5 筒）
const J = '147m258p369s1234567z';           // 16
const T14 = '123m456m789p55p234s23s';        // 16，聽 1s 4s
const D0 = '147m258p369s1234567z';

test('開局：莊家 17、閒家 16、莊家可打', () => {
  const s = newHand({ seed: 3, dealer: 2 }); assert.deepEqual(legal(s, 2), []); assert.deepEqual(pending(s), []);
  const ev = start(s);
  assert.equal(ev[0].e, 'deal'); assert.equal(ev[0].seat, 2);
  assert.deepEqual(s.hands.map(h => h.length), [16, 16, 17, 16]);
  assert.ok(s.hands.flat().every(i => !isFlower(i))); assert.deepEqual(pending(s), [2]);
  assert.throws(() => start(s));
});
test('開局補花：莊家先補、補到花等下一輪再補、從牌尾拿', () => {
  // 莊家 1 有春夏、2 有秋；牌尾依序補：冬（莊家）、9m、9p（座位 2），第二輪莊家補冬 → 5s
  const { s, ev } = setup({ dealer: 1, hands: ['', '12f147m258p369s12345z', '3f14m258p369s1234567z'], tail: '4f9m9p5s' });
  const f = ev.filter(e => e.e === 'flower'), w = n => s.wall[143 - n];
  assert.deepEqual(f.map(e => [e.seat, e.id - 135, e.repl]), [[1, 1, w(0)], [1, 2, w(1)], [2, 3, w(2)], [1, 4, w(3)]]);
  assert.equal(kindOf(w(3)), k('5s')); assert.equal(s.tail, 140); assert.equal(s.left, 144 - 65 - 16 - 4);
  assert.deepEqual(s.flowers[1], [136, 137, 139]);
});
test('中途連續補花並自摸＝槓上開花（flowerBloom 可關）', () => {
  for (const flowerBloom of [true, false]) {
    const { s } = setup({ hands: [D0 + '9p', T14], draws: '8s8s8s8s1f', tail: '2f4s', opts: { flowerBloom } });
    dis(s, 0, '1z'); passAll(s); const ev = [];
    while (!s.flowers[1].length) ev.splice(0, 9, ...act(s, s.turn, { t: 'discard', id: s.drawn }), ...passAll(s));
    const all = ev.filter(e => ['draw', 'flower'].includes(e.e));
    assert.deepEqual(all.map(e => e.e), ['draw', 'flower', 'flower']); assert.equal(all[2].repl, s.drawn);
    doT(s, 1, 'tsumo');
    assert.equal(ids(s.result.winners[0]).includes('afterKong'), flowerBloom);
  }
});
test('天胡 / 地胡', () => {
  let { s } = setup({ hands: [T14 + '4s'] });
  doT(s, 0, 'tsumo'); assert.equal(ids(s.result.winners[0]), 'heaven');
  assert.deepEqual(s.result.delta, [1800, -600, -600, -600]);
  ({ s } = setup({ hands: [J + '9p', T14], draws: '4s' }));
  dis(s, 0, '1z'); passAll(s); doT(s, 1, 'tsumo'); assert.equal(ids(s.result.winners[0]), 'earth');
});
test('先有人碰過就不是地胡', () => {
  const { s } = setup({ hands: [J + '9p', '', '11z369m147p28s2456z77z', T14], draws: '4s' });
  dis(s, 0, '1z'); if (pending(s).includes(1)) doT(s, 1, 'pass');
  doT(s, 2, 'pong'); dis(s, 2, '2z'); passAll(s);
  assert.equal(s.turn, 3); doT(s, 3, 'tsumo'); assert.equal(ids(s.result.winners[0]), 'menqingTsumo');
});
test('只能吃上家；吃的組合列全；吃後只能打牌不能自摸', () => {
  const H = '1245p' + '123m456m789m123s';                  // 吃 3p：12_、_45、2_4 三種
  const { s } = setup({ hands: ['3p' + J, H, H] });
  dis(s, 0, '3p');
  assert.equal(legal(s, 1).filter(a => a.t === 'chi').length, 3);
  assert.deepEqual(legal(s, 2), []); assert.deepEqual(legal(s, 0), []);
  const ev = doT(s, 1, 'chi');
  assert.equal(ev[0].e, 'chi'); assert.equal(s.turn, 1); assert.equal(s.drawn, null);
  assert.equal(s.hands[1].length, 14); assert.ok(legal(s, 1).every(a => a.t === 'discard'));
  assert.equal(s.rivers[0][0].claimed, true); assert.deepEqual(kindOf(s.melds[1][0].claimed), k('3p'));
});
test('碰優先於吃；要等所有人回應', () => {
  const { s } = setup({ hands: ['3p' + J, '12p123m456m789m1234z5z', '', '33p123s456s789s1234z6z'] });
  dis(s, 0, '3p');
  assert.deepEqual(pending(s).filter(x => x !== 2), [1, 3]);
  assert.deepEqual(doT(s, 1, 'chi'), []); assert.deepEqual(legal(s, 1), []); assert.throws(() => act(s, 1, { t: 'pass' }));
  if (pending(s).includes(2)) doT(s, 2, 'pass');
  assert.equal(doT(s, 3, 'pong')[0].e, 'pong'); assert.equal(s.turn, 3); assert.equal(s.melds[1].length, 0);
});
test('明槓從牌尾補牌、槓上開花', () => {
  const { s } = setup({ hands: ['9m' + J, '', '999m123p55p23s456s678s'], tail: '4s' });
  dis(s, 0, '9m'); while (pending(s)[0] !== 2 || pending(s).length > 1) doT(s, pending(s).find(x => x !== 2), 'pass');
  const t = s.tail, ev = doT(s, 2, 'kong');
  assert.deepEqual(ev.map(e => e.e), ['kong', 'draw']); assert.equal(ev[1].id, s.wall[t - 1]); assert.equal(ev[1].kong, true);
  doT(s, 2, 'tsumo'); assert.equal(ids(s.result.winners[0]), 'afterKong tsumo');
});
test('暗槓後補牌；碰過再摸到可加槓', () => {
  const { s } = setup({ hands: ['1111z' + '369m258p147s2345z'], tail: '9m' });
  const ev = doT(s, 0, 'ankong'); assert.deepEqual(ev.map(e => e.e), ['ankong', 'draw']); assert.equal(s.hands[0].length, 14);
  assert.throws(() => act(s, 0, { t: 'ankong', kind: 27 }));
});
test('放槍：一炮三響與截胡', () => {
  const A = '123m456m789m55m123p23s';
  for (const multiRon of [true, false]) {
    const { s } = setup({ dealer: 0, streak: 1, opts: { multiRon }, hands: ['4s' + J, A, '123p456p789p99p678s23s', '123m456m789m99m678p23s'] });
    dis(s, 0, '4s');
    assert.deepEqual(pending(s), [1, 2, 3]);
    for (const x of [3, 1]) assert.deepEqual(doT(s, x, 'ron'), []);
    const ev = doT(s, 2, 'ron');
    assert.deepEqual(ev.map(e => e.seat), multiRon ? [1, 2, 3] : [1]);
    assert.equal(s.result.loser, 0); assert.equal(s.result.delta.reduce((a, b) => a + b), 0);
    const w = s.result.winners[0]; assert.equal(ids(w), 'menqing pinghu'); assert.equal(w.pays[0].dealerTai, 3); assert.equal(w.pays[0].amount, 220);
    assert.deepEqual(nextHand(s), { dealer: 1, round: 0, streak: 0, firstDealer: 0 });
  }
});
test('搶槓：加槓等待回應、被搶還原為碰、過則繼續補牌', () => {
  for (const rob of [true, false]) {
    const { s } = setup({ hands: ['4s' + J, '44s147m28p1234567z99p', '123m456m789m55m123p23s'], draws: '9s9s9s4s' });
    // 1 碰 4s（2 放棄胡→過水）；一巡後 2 摸過牌解除過水，1 摸到第四張
    dis(s, 0, '4s'); doT(s, 2, 'pass'); doT(s, 1, 'pong'); passAll(s);
    assert.equal(s.passed[2], true); assert.equal(view(s, 2).passed, true); assert.equal(view(s, 1).passed, false);
    dis(s, 1, '1z'); passAll(s); assert.equal(s.passed[2], false, '摸牌後解除過水');
    while (s.turn !== 1) { act(s, s.turn, { t: 'discard', id: s.drawn }); passAll(s); }
    assert.equal(kindOf(s.drawn), k('4s'));
    const ev = doT(s, 1, 'addkong');
    assert.equal(ev[0].e, 'addkong'); assert.equal(s.phase, 'claim'); assert.deepEqual(pending(s), [2]);
    assert.deepEqual(legal(s, 2), [{ t: 'ron' }, { t: 'pass' }]); assert.equal(view(s, 2).last.kong, true);
    if (rob) {
      doT(s, 2, 'ron'); assert.equal(s.result.robKong, true); assert.equal(s.result.loser, 1);
      assert.equal(ids(s.result.winners[0]), 'menqing pinghu robKong');
      assert.equal(s.melds[1][0].type, 'pong'); assert.equal(s.melds[1][0].tiles.length, 3);
    } else {
      const e2 = doT(s, 2, 'pass'); assert.equal(e2[0].e, 'draw'); assert.equal(e2[0].kong, true); assert.equal(s.melds[1][0].type, 'addkong');
    }
  }
});
test('過水：放棄後同巡不能胡，摸牌後恢復', () => {
  const { s } = setup({ hands: ['4s' + J, '4s1s147m258p69s123456z', '', '123m456m789m55m123p23s'] });
  dis(s, 0, '4s'); assert.ok(has(s, 3, 'ron')); passAll(s);
  assert.equal(s.turn, 1); dis(s, 1, '4s'); assert.ok(!has(s, 3, 'ron')); passAll(s);
  assert.equal(s.turn, 2); act(s, 2, { t: 'discard', id: s.drawn }); passAll(s);
  assert.equal(s.turn, 3); assert.equal(s.passed[3], false);
});
test('可胡卻選擇碰也算過水', () => {
  const { s } = setup({ hands: ['5m' + J, '', '', '123m456m789m55m123p99p'] });
  dis(s, 0, '5m'); assert.ok(has(s, 3, 'ron') && has(s, 3, 'pong'));
  while (pending(s)[0] !== 3) doT(s, pending(s)[0], 'pass');
  doT(s, 3, 'pong'); assert.equal(s.passed[3], true);
});
// 一路摸打到剩 n 張可摸
function drain(s, n) { let g = 0; while (s.left > n) { const p = pending(s)[0]; if (s.phase === 'claim') doT(s, p, 'pass'); else act(s, p, { t: 'discard', id: s.drawn }); assert.ok(g++ < 900 && s.phase !== 'end'); } }
test('流局剩 16 張、莊家連莊；最後一張不能吃碰槓', () => {
  const { s } = setup({ hands: [J + '9p'], streak: 1 });
  drain(s, 0);
  assert.equal(s.tail - s.head, 16); assert.equal(s.phase, 'turn');
  assert.ok(legal(s, s.turn).every(a => a.t === 'discard' || a.t === 'tsumo'));
  const ev = act(s, s.turn, { t: 'discard', id: s.drawn });
  if (s.phase === 'claim') { assert.ok(s.opt.flat().every(a => ['ron', 'pass'].includes(a.t))); ev.push(...passAll(s)); }
  assert.equal(ev.at(-1).e, 'exhaust'); assert.deepEqual(s.result.delta, [0, 0, 0, 0]);
  assert.deepEqual(nextHand(s), { dealer: 0, round: 0, streak: 2, firstDealer: 0 });
});
test('海底撈月與河底撈魚', () => {
  for (const mode of ['haidi', 'hedi']) {
    const { s } = setup({ hands: [J + '9p', T14, T14.replace('123m', '789m')] });
    drain(s, 1);
    while (s.phase === 'claim') doT(s, pending(s)[0], 'pass');
    // 指定最後一張：1 或 2 要的 4s／1s
    const next = (s.turn + 1) % 4, need = [72, 73, 74, 75, 84, 85, 86, 87].find(i => s.wall.indexOf(i) >= s.head);
    assert.ok(need !== undefined && s.left === 1, '測試前提');
    const i = s.wall.indexOf(need); [s.wall[i], s.wall[s.head]] = [s.wall[s.head], s.wall[i]];
    if (mode === 'haidi') { s.hands[next] = s.hands[1].slice(); s.melds[next] = []; }
    act(s, s.turn, { t: 'discard', id: s.drawn }); passAll(s);
    assert.equal(s.left, 0);
    if (mode === 'haidi') { doT(s, next, 'tsumo'); assert.ok(ids(s.result.winners[0]).includes('haidi')); }
    else {
      if (s.turn === 1 || s.turn === 2) s.passed[3 - s.turn] = false; else s.passed[1] = s.passed[2] = false;
      act(s, s.turn, { t: 'discard', id: s.drawn });
      const p = pending(s)[0]; doT(s, p, 'ron'); passAll(s); assert.ok(ids(s.result.winners[0]).includes('hedi'));
    }
  }
});
test('最後一張摸到花且無牌可補＝流局', () => {
  const { s } = setup({ hands: [J + '9p'] });
  drain(s, 1); while (s.phase === 'claim') doT(s, pending(s)[0], 'pass');
  const i = s.wall.findIndex((x, n) => n >= s.head && isFlower(x)); [s.wall[i], s.wall[s.head]] = [s.wall[s.head], s.wall[i]];
  const ev = act(s, s.turn, { t: 'discard', id: s.drawn }); ev.push(...passAll(s));
  assert.deepEqual(ev.slice(-3).map(e => e.e), ['draw', 'flower', 'exhaust']);
});
test('七搶一：別人摸到第八張花，由他付', () => {
  const { s } = setup({ dealer: 0, streak: 1, hands: ['147m258p369s1234567z9p', '69m', '1234567f147m258p369s'], draws: '8f', tail: '1p1p4p4p7p7p1s' });
  assert.equal(s.flowers[2].length, 7);
  const ev = dis(s, 0, '1z'); ev.push(...passAll(s));
  assert.deepEqual(ev.at(-1).e, 'ron'); assert.equal(s.phase, 'end');
  assert.deepEqual([s.result.type, s.result.winners[0].seat, s.result.loser], ['ron', 2, 1]);
  assert.deepEqual(s.result.delta, [0, -260, 260, 0]); assert.equal(s.result.winners[0].flowerWin, true);
});
test('七搶一：對手早已亮出一張，湊到第七張即成立；莊家加台', () => {
  const { s } = setup({ hands: ['8f', '', '123456f147m258p369s1z'], draws: '1m7f', tail: '9m1p1p4p4p7p7p1s' });
  assert.equal(s.phase, 'turn');
  let g = 0; while (s.phase !== 'end' && g++ < 12) { const p = pending(s)[0]; s.phase === 'claim' ? doT(s, p, 'pass') : act(s, p, { t: 'discard', id: s.drawn }); }
  assert.deepEqual([s.result.type, s.result.winners[0].seat, s.result.loser], ['ron', 2, 0]); assert.equal(s.result.delta[2], 280);
});
test('八仙過海：自己湊滿八張，三家付', () => {
  const { s } = setup({ hands: [J + '9p', '', '1234567f147m258p369s'], draws: '1m8f', tail: '1p1p4p4p7p7p1s' });
  let g = 0; while (s.phase !== 'end' && g++ < 12) { const p = pending(s)[0]; s.phase === 'claim' ? doT(s, p, 'pass') : act(s, p, { t: 'discard', id: s.drawn }); }
  assert.equal(s.result.type, 'tsumo'); assert.deepEqual(s.result.delta, [-280, -260, 800, -260]);
});
test('配牌八花直接結束', () => {
  const { s, ev } = setup({ hands: ['12345678f147m258p39s'] });
  assert.equal(s.phase, 'end'); assert.equal(ev.at(-1).e, 'tsumo'); assert.deepEqual(s.result.delta, [840, -280, -280, -280]); assert.deepEqual(pending(s), []);
});
test('不合法動作丟錯且狀態不變', () => {
  const s = newHand({ seed: 9 }); start(s); const b = JSON.stringify(s);
  for (const [seat, a] of [[0, null], [0, undefined], [0, {}], [0, { t: 'discard' }], [0, { t: 'discard', id: 999 }], [0, { t: 'tsumo' }], [0, { t: 'pass' }], [1, { t: 'pass' }], [1, { t: 'discard', id: s.hands[1][0] }], [0, { t: 'ankong', kind: 5 }], [0, { t: 'chi', ids: [1, 2] }], [7, { t: 'pass' }], [0, { t: 'discard', id: s.hands[1][0] }]])
    assert.throws(() => act(s, seat, a), JSON.stringify(a));
  assert.equal(JSON.stringify(s), b);
  assert.throws(() => newHand({ wall: [1, 2, 3] })); assert.throws(() => nextHand(s));
});
test('改動 legal/view 回傳值不影響 s', () => {
  const s = newHand({ seed: 9 }); start(s); const b = JSON.stringify(s);
  const v = view(s, 0); v.hand.push(1); v.melds[0].push(1); v.rivers[1].push(1); v.flowers[2].push(3); v.opts.base = 0; legal(s, 0).pop();
  assert.equal(JSON.stringify(s), b);
});
test('view 不洩漏：把看不到的牌任意對調，view 完全相同', () => {
  let checked = 0;
  for (let seed = 1; seed < 40; seed++) {
    const s = newHand({ seed }); start(s); let x = seed;
    for (let i = 0; i < 60 && s.phase !== 'end'; i++) {
      const p = pending(s).at(-1), l = legal(s, p); x = (x * 48271) % 2147483647; act(s, p, l[x % l.length]);
      for (let seat = 0; seat < 4; seat++) {
        const v = JSON.stringify(view(s, seat)), t = JSON.parse(JSON.stringify(s));
        const pool = [...t.hands.flatMap((h, q) => q === seat ? [] : h), ...t.wall.slice(t.head, t.tail)].reverse();
        t.hands = t.hands.map((h, q) => q === seat ? h : h.map(() => pool.pop())); for (let q = t.head; q < t.tail; q++) t.wall[q] = pool.pop();
        t.seed = 0; if (t.turn !== seat) t.drawn = t.drawn === null ? null : -1;
        t.passed = t.passed.map((z, q) => q === seat ? z : !z);
        if (t.phase === 'claim') { t.opt = t.opt.map((o, q) => q === seat ? o : []); t.resp = t.resp.map((o, q) => q === seat ? o : null); t.log = t.log.filter(e => e.action.t !== 'pass'); }
        if (s.phase !== 'end') { assert.equal(JSON.stringify(view(t, seat)), v); checked++; }
      }
      const v = view(s, 0); for (const key of ['wall', 'seed', 'hands', 'opt', 'resp', 'head', 'tail']) assert.ok(!(key in v));
      assert.ok(v.log.every(e => e.action.t !== 'pass'));
    }
  }
  assert.ok(checked > 1000);
});
test('claim 收齊前，view 看不到別人的回應', () => {
  const { s } = setup({ hands: ['4s' + J, '123m456m789m55m123p23s', '123p456p789p99p678s23s'] });
  dis(s, 0, '4s'); const b = JSON.stringify(view(s, 2)); doT(s, 1, 'ron'); assert.equal(JSON.stringify(view(s, 2)), b);
});
test('maskEvent', () => {
  assert.deepEqual(maskEvent({ e: 'draw', seat: 1, id: 5, left: 3, kong: false }, 0).id, null);
  assert.deepEqual(maskEvent({ e: 'draw', seat: 0, id: 5 }, 0).id, 5);
  assert.deepEqual(maskEvent({ e: 'deal', seat: 0, hands: [[1], [2], [3], [4]] }, 2).hands, [[null], [null], [3], [null]]);
});
test('nextHand 換圈', () => {
  const mk = (dealer, round, winners, firstDealer = 0) => ({ phase: 'end', dealer, round, streak: 3, firstDealer, result: { type: winners.length ? 'ron' : 'exhaust', winners: winners.map(seat => ({ seat })) } });
  assert.deepEqual(nextHand(mk(3, 0, [1])), { dealer: 0, round: 1, streak: 0, firstDealer: 0 });
  assert.deepEqual(nextHand(mk(1, 0, [3], 2)), { dealer: 2, round: 1, streak: 0, firstDealer: 2 });
  assert.deepEqual(nextHand(mk(3, 0, [1, 3])), { dealer: 3, round: 0, streak: 4, firstDealer: 0 });
});

test('明槓上家可以關閉：上家的牌只剩碰，其他家不受影響', () => {
  const mk = (kongUpper, who) => { const X = '123s456s789s1478m147p', hands = ['9p' + J, X, X, X].map((h, i) => i && i !== who ? '' : h); hands[who] = '999p123m456m78m33s55z6p'; const { s } = setup({ dealer: 0, opts: { kongUpper }, hands }); dis(s, 0, '9p'); return s; };
  assert.ok(has(mk(true, 1), 1, 'kong'));
  const s = mk(false, 1); assert.ok(!has(s, 1, 'kong')); assert.ok(has(s, 1, 'pong'));
  assert.ok(has(mk(false, 2), 2, 'kong'));
  assert.ok(has(mk(undefined, 1), 1, 'kong'), '舊存檔沒有這個欄位時照原規則');
});
