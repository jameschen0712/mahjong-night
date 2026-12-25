// 教練：給建議、評分、說理由。與最強電腦用同一顆腦（bot-eval），只吃 view。
//   advise(view, legal) → {best, options:[{action,value,label,why}], danger?}
//   judge(view, legal, action) → {grade, score, best, title, why, loss, tag, stake, trivial}（tag 供弱點統計；trivial＝選哪個都差不多，不計分也不必稱讚）
//   handScore(judges) → 整局 0..100 或 null；matchScore([judges…]) 多局平均
//   tenpai(view) → [{discard?, waits:[{k,left,tai}]}]；danger(view) → {kind:0..1 放槍機率}；weakness(records)
import { kindOf, nameOf } from './tiles.js';
import { score, dealerTaiOf } from './score.js';
import { waits as waitKinds, seenOf, handIds } from './hand.js';
import { evaluate, readTable } from './bot-eval.js';
import { paramsFor } from './bot.js';
import { handScore } from './coach-score.js';
export { handScore, matchScore } from './coach-score.js';

const SCORE = { good: 100, ok: 85, minor: 45, bad: 0 };
const PARAM = paramsFor('balanced', 'hard');
const WHO = ['你', '下家', '對家', '上家'];
const N = '一二三四五六七八九', SUIT = '萬筒條';
const cnt = ids => { const c = new Array(34).fill(0); for (const i of ids) if (i < 136) c[i >> 2]++; return c; };

/** 「三六筒、東風」這種唸法 */
export function kindsText(ks) {
  const out = [];
  for (let s = 0; s < 3; s++) { const a = ks.filter(k => k < 27 && (k / 9 | 0) === s); if (a.length) out.push(a.map(k => N[k % 9]).join('') + SUIT[s]); }
  return [...out, ...ks.filter(k => k >= 27).map(nameOf)].join('、');
}
export function label(a, view) {
  const last = view.last ? nameOf(kindOf(view.last.id)) : '';
  return { discard: () => '打' + nameOf(kindOf(a.id)), tsumo: () => '自摸', ron: () => '胡', pass: () => '過', ankong: () => '暗槓' + nameOf(a.kind),
    addkong: () => '加槓' + nameOf(kindOf(a.id)), kong: () => '槓' + last, pong: () => '碰' + last, chi: () => `用${kindsText(a.ids.map(kindOf))}吃${last}` }[a.t]();
}
const same = (a, b) => a.t === b.t && (a.t === 'discard' || a.t === 'addkong' ? kindOf(a.id) === kindOf(b.id) : a.t === 'ankong' ? a.kind === b.kind : a.t === 'chi' ? String(a.ids.map(kindOf).sort()) === String(b.ids.map(kindOf).sort()) : true);

// ---- 說明用的小句子 ----
const left = o => o.kinds.filter(x => x.left);
const waitText = o => { const l = left(o); return l.length ? `聽${kindsText(l.map(x => x.k))}，還有 ${o.total} 張` : '聽的牌外面已經沒了'; };
function shape(o) {
  if (o.shanten < 0) return '已經成胡';
  if (o.shanten === 0) return waitText(o);
  return `離聽牌差 ${o.shanten} 張，有用的牌 ${left(o).length} 種 ${o.total} 張`;
}
/** 最怕哪一家 → {o, p} */
function fear(tb, k) {
  let b = null, bp = -1;
  for (const o of tb.opp) { const p = o.safe.has(k) ? 0 : o.pT * (1 + (o.flush === (k / 9 | 0) ? 1 : 0)); if (p > bp) { bp = p; b = o; } }
  return { o: b, p: bp };
}
const who = (tb, o) => WHO[(o.seat - tb.me + 4) % 4];
function threat(tb, o) {
  const w = who(tb, o), n = o.melds.length;
  if (o.flush >= 0 && n >= 2) return `${w}一直收${SUIT[o.flush]}子`;
  if (n >= 3) return `${w}已經吃碰 ${n} 組，${o.pT > .5 ? '很可能聽了' : '可能快聽了'}`;
  if (o.streak >= 3) return `${w}連打好幾張剛摸的牌，像是聽了`;
  if (tb.view.left < 24) return '牌快摸完了，別家可能都在等';
  return `${w}可能快聽了`;
}
function safeText(tb, k) {
  if (tb.prob[k] === 0) return `${nameOf(k)}最近有人打過，沒人胡`;
  if (k >= 27 && tb.left[k] === 0) return `${nameOf(k)}四張都看得到了，沒人能靠它胡`;
  if (k >= 27 && tb.left[k] === 1) return `${nameOf(k)}外面只剩 1 張，很難中`;
  return `${nameOf(k)}比較不會中`;
}

// 這張為什麼可以丟
function spareText(tb, k) {
  const c = cnt(handIds(tb.view)), n = k % 9, v = tb.view; if (c[k] > 1) return '';
  if (k >= 31) return `${nameOf(k)}只有一張，先丟。`;
  if (k >= 27) return k === 27 + v.seatWind || k === 27 + v.roundWind ? `${nameOf(k)}只有一張，先丟。` : `${nameOf(k)}對你沒有台，又只有一張，先丟。`;
  const near = d => n + d >= 0 && n + d < 9 && c[k + d]; if (near(-1) || near(1) || near(-2) || near(2)) return '';
  return n === 0 || n === 8 ? `${nameOf(k)}在邊邊又沒有伴，先丟。` : `${nameOf(k)}旁邊沒有伴，先丟。`;
}
// 剩下的摸牌次數已經不夠胡了
const tooLate = (tb, o) => o.shanten > 0 && Math.ceil(tb.view.left / 4) <= o.shanten;
function whyOption(o, tb, best) {
  const t = o.action.t;
  if (tooLate(tb, o) && (t === 'discard' || t === 'pass')) return t === 'pass' ? '牌快摸完，來不及胡了，不用叫。' : `牌快摸完，來不及胡了，先求不放槍。${o.prob > .03 ? '但這張有風險。' : safeText(tb, o.kind) + '。'}`;
  if (t === 'ron' || t === 'tsumo') return '胡了就收下。';
  if (t === 'pass') return o.shanten === 0 ? `維持${waitText(o)}。` : `不動，${shape(o)}。`;
  if (t === 'discard') { let s = (best && o.shanten ? spareText(tb, o.kind) : '') + (o.shanten === 0 ? '打完就' : '') + shape(o) + '。'; if (o.prob > .06) s += `但${threat(tb, fear(tb, o.kind).o)}，這張有風險。`; else if (o.prob === 0 && tb.opp.some(x => x.pT > .35)) s += '而且很安全。'; if (o.plan) s += '可以往大牌走。'; return s; }
  if (t === 'chi' || t === 'pong') return `接著打${nameOf(o.then)}，${o.shanten === 0 ? '就' : ''}${shape(o)}。`;
  return `多摸一張，之後${shape(o)}。`;
}

/** 完整分析（judge 與 advise 共用） */
function analyse(view, legal) {
  const { options, table } = evaluate(view, legal, PARAM), seen = [];
  for (const o of options) if (!seen.some(x => same(x.action, o.action))) seen.push(o);
  // 同一種牌優先建議打剛摸的那張
  for (const o of seen) if (o.action.t === 'discard' && view.drawn != null && kindOf(view.drawn) === o.kind) o.action = legal.find(a => a.t === 'discard' && a.id === view.drawn) || o.action;
  return { options: seen, tb: table };
}
export function advise(view, legal) {
  if (!legal.length) return { best: null, options: [] };
  const { options, tb } = analyse(view, legal);
  return {
    best: options[0].action, danger: Object.fromEntries([...tb.prob].map((p, k) => [k, p])),
    options: options.slice(0, 8).map((o, i) => ({ action: o.action, value: Math.round(o.value * 10) / 10, label: label(o.action, view), why: whyOption(o, tb, !i) })),
  };
}

// 分數差（以底 100、每台 20 為準的點數）→ 等第
const LIMIT = { good: 2, ok: 8, minor: 22 };
// 這一手選好選壞差多少（最好的 − 平均）；太小＝無關緊要（trivial）。只有一個合理選項、又選對了，降權
function stakeOf(options, unit, loss) {
  if (options[0].value > 5000) return { stake: 12, trivial: false };
  const v = options.map(o => o.value / unit), st = v[0] - v.reduce((a, b) => a + b, 0) / v.length;
  if (st < 2) return { stake: 0, trivial: loss < LIMIT.ok };
  const lone = v.filter(x => v[0] - x <= 6).length === 1;
  return { stake: Math.round(Math.min(12, st) * (lone && loss < LIMIT.good ? .3 : 1) * 10) / 10, trivial: false };
}
export function judge(view, legal, action) {
  if (!legal.length || !action) return null;
  const { options, tb } = analyse(view, legal), b = options[0], c = options.find(o => same(o.action, action));
  if (!c) return null;
  const unit = (tb.base + 3 * tb.unit) / 160, loss = c === b ? 0 : Math.min(200, (b.value - c.value) / unit), st = stakeOf(options, unit, loss);
  const mk = (grade, title, why, tag) => ({ grade, score: SCORE[grade], best: b.action, title: st.trivial && grade === 'good' ? '這手差別不大' : title, why, loss: Math.round(loss * 10) / 10, tag, stake: st.stake, trivial: st.trivial });
  if (c === b) {
    const t = b.action.t, title = t === 'ron' || t === 'tsumo' ? '漂亮，胡了' : t === 'pass' ? '忍得好' : b.shanten === 0 ? '聽牌了' : t === 'discard' && b.prob === 0 && tb.opp.some(o => o.pT > .5) ? '守得穩' : '好判斷';
    return mk('good', title, whyOption(b, tb, true), null);
  }
  if (b.action.t === 'ron' || b.action.t === 'tsumo') return mk('bad', '有胡沒胡', `這張已經成胡，${b.action.t === 'ron' ? '放掉的話，到你下次摸牌前都不能胡別人打的牌' : '不必再等'}。`, 'missedwin');
  let grade = loss <= LIMIT.good ? 'good' : loss <= LIMIT.ok ? 'ok' : loss <= LIMIT.minor ? 'minor' : 'bad';
  const x = explain(view, tb, b, c);
  // 只差在牌型細節、進張幾乎一樣的，不算錯
  if (x.tag === 'shape' && (grade === 'minor' || grade === 'bad')) grade = loss > LIMIT.minor * 1.5 ? 'minor' : 'ok';
  // 為了大牌多繞路、進張只少一點，都不算大錯
  if (x.tag === 'value' && b.plan && grade !== 'good') grade = 'ok';
  if (x.tag === 'value' && b.shanten === 0 && grade === 'bad') grade = 'minor';
  if (x.tag === 'narrow' && grade === 'bad' && c.total > b.total * .6) grade = 'minor';
  if (grade === 'good') return mk('good', '好判斷', `${label(c.action, view)}和${label(b.action, view)}差不多，都可以。`, null);
  if (grade === 'ok') return mk('ok', '可以，差一點點', x.why, null);
  return mk(grade, x.title, x.why, x.tag);
}

// 為什麼 b 比 c 好
function explain(view, tb, b, c) {
  const B = label(b.action, view), C = label(c.action, view), bt = b.action.t, ct = c.action.t;
  const riskGap = (c.risk || 0) - (b.risk || 0), winGap = (b.win || 0) - (c.win || 0);
  if (bt === 'discard' && ct === 'discard') {
    if (riskGap > winGap && riskGap > 3) {
      return { title: '這張太危險', tag: 'danger', why: `${threat(tb, fear(tb, c.kind).o)}。${safeText(tb, b.kind)}；${C}放槍的機會${c.prob > .12 ? '很高' : '比較高'}。` };
    }
    if (c.shanten > b.shanten) return b.shanten === 0
      ? { title: '錯過聽牌', tag: 'tenpai', why: `${B}就${shape(b)}；${C}還差 ${c.shanten} 張才聽。` }
      : { title: '退了一步', tag: 'backward', why: `${B}離聽牌差 ${b.shanten} 張；${C}會拆掉快湊好的牌，變成差 ${c.shanten} 張。` };
    if (b.shanten === 0 && c.shanten === 0) {
      const tb1 = taiAt(view, b.kind), tc = taiAt(view, c.kind), more = tb1 - tc > .4;
      if (b.total > c.total) return { title: '聽得太窄', tag: 'wait', why: `${B}聽${kindsText(left(b).map(x => x.k))}還有 ${b.total} 張；${C}只剩 ${c.total} 張。` };
      if (more) return { title: '台數變少了', tag: 'value', why: `${b.total < c.total ? `${B}能胡的牌少 ${c.total - b.total} 張，但` : `兩種聽的張數一樣，${B}`}胡的時候大約多 ${Math.max(1, Math.round(tb1 - tc))} 台，比較划算。` };
      if (riskGap > 1) return { title: '有更安全的牌', tag: 'danger', why: `兩種都聽牌，但${safeText(tb, b.kind)}，打${nameOf(c.kind)}比較容易放槍。` };
      return { title: '聽法可以更好', tag: 'shape', why: `兩種都聽牌，${B}之後等的牌，別人比較願意打出來，也比較好換成更寬的聽法。` };
    }
    if (c.shanten < b.shanten) {
      if (riskGap > 2) return { title: '該守的時候', tag: 'danger', why: `${threat(tb, fear(tb, c.kind).o)}，這手要追太勉強。${safeText(tb, b.kind)}，先守住。` };
      if (b.plan) return { title: '少了大牌機會', tag: 'value', why: `${B}雖然慢一點，但有機會做成大牌，胡一次賺比較多。` };
      return { title: '後面會卡住', tag: 'shape', why: `${C}看起來快一步，但有用的牌只有 ${c.total} 張，後面容易卡住；${B}有 ${b.total} 張，比較靈活。` };
    }
    if (b.total > c.total * 1.06 + .5) return { title: '有用的牌變少了', tag: 'narrow', why: `${B}有用的牌 ${left(b).length} 種 ${b.total} 張；${C}剩 ${left(c).length} 種 ${c.total} 張。` };
    if (riskGap > 1.5) return { title: '有更安全的牌', tag: 'danger', why: `有用的牌差不多，但${safeText(tb, b.kind)}，留著${nameOf(c.kind)}比較不會放槍。` };
    if (b.plan) return { title: '少了大牌機會', tag: 'value', why: `有用的牌差不多，${B}可以往大牌走，台數比較多。` };
    return { title: '留下的牌比較不靈活', tag: 'shape', why: `有用的牌差不多，但${B}之後聽的牌比較寬、台數也不會少。` };
  }
  if (bt === 'pass') {
    const kong = ct === 'kong';
    const open = view.melds[view.seat].some(m => m.type !== 'ankong');
    if (c.shanten > b.shanten && !kong) return { title: '這口不用叫', tag: 'overcall', why: `${C}之後反而退一步，變成差 ${c.shanten} 張才聽${open ? '' : '，門清（沒吃沒碰）的台也沒了'}。` };
    if (c.shanten >= b.shanten && !kong) return { title: '這口不用叫', tag: 'overcall', why: `${C}之後${c.shanten === 0 ? '還是一樣聽牌' : `一樣差 ${c.shanten} 張才聽`}，沒有變快${open ? '，手牌反而變少、不好守' : '，門清（沒吃沒碰）的台也沒了'}。` };
    if (kong) return { title: '這個槓不划算', tag: 'kong', why: `${C}之後${shape(c)}；不槓${shape(b)}，${open ? '手牌比較靈活' : '還留得住門清（沒吃沒碰）的台'}。` };
    if ((c.risk || 0) > winGap) return { title: '叫了不好收', tag: 'overcall', why: `${threat(tb, fear(tb, c.kind ?? 0).o)}，叫完要打${nameOf(c.then)}有風險，手牌也變少。` };
    return { title: '這口不用叫', tag: 'overcall', why: `${C}看起來快一步，但剩下的牌比較難湊，只有 ${c.total} 張有用；不叫還有 ${b.total} 張。` };
  }
  if (ct === 'pass') {
    if (bt === 'kong') return { title: '可以槓', tag: 'kong', why: b.shanten > c.shanten ? `${B}能多摸一張，又穩穩多一組，比留在手上划算。` : `${B}能多摸一張，手牌也沒有變慢。` };
    if (b.shanten < c.shanten) return { title: '該叫沒叫', tag: 'missedcall', why: b.shanten === 0 ? `${B}、打${nameOf(b.then)}就聽${kindsText(left(b).map(x => x.k))}，還有 ${b.total} 張；過的話還差 ${c.shanten} 張。` : `${B}離聽牌差 ${b.shanten} 張；過的話差 ${c.shanten} 張。` };
    return { title: '叫了比較好', tag: 'missedcall', why: `${B}之後有用的牌 ${b.total} 張，不叫只有 ${c.total} 張。` };
  }
  const claims = ['chi', 'pong', 'kong'];
  if (claims.includes(bt) && claims.includes(ct)) return { title: '吃碰選錯組合', tag: 'shape2', why: `${B}之後${shape(b)}；${C}之後${shape(c)}。` };
  if (bt === 'ankong' || bt === 'addkong') return { title: '可以槓', tag: 'kong', why: b.shanten > c.shanten ? `${B}可以多摸一張，又多一組現成的，比留著慢慢拆划算。` : `${B}可以多摸一張，手牌也沒有變慢。` };
  return { title: '這個槓太急', tag: 'kong', why: `${C}之後${shape(c)}；${B}${shape(b)}，先不槓比較好。` };
}

// 打掉 kind 之後聽牌的平均台數（照剩幾張加權）
function taiAt(view, kind) {
  const t = tenpai(view).find(x => x.discard === kind); if (!t) return 0;
  const n = t.waits.reduce((a, w) => a + w.left, 0); return n ? t.waits.reduce((a, w) => a + w.left * w.tai, 0) / n : 0;
}
// ---- 聽牌與危險度 ----
export function tenpai(view) {
  const ids = handIds(view), melds = view.melds[view.seat], seen = seenOf(view), out = [];
  const calc = h => {
    const ks = waitKinds(cnt(h), melds.length).filter(k => !melds.some(m => m.tiles.filter(i => kindOf(i) === k).length + h.filter(i => kindOf(i) === k).length >= 4));
    return ks.map(k => {
      const winId = [3, 2, 1, 0].map(i => k * 4 + i).find(i => !h.includes(i));
      const r = score({ hand: [...h, winId], melds, flowers: view.flowers[view.seat], winId, seatWind: view.seatWind, roundWind: view.roundWind, waits: ks });
      return { k, left: Math.max(0, 4 - seen[k]), tai: (r ? r.tai : 0) + (view.seat === view.dealer ? dealerTaiOf(view.streak) : 0) };
    });
  };
  if (ids.length % 3 === 1) { const w = calc(ids); return w.length ? [{ waits: w }] : []; }
  const done = new Set();
  for (const id of ids) {
    const k = kindOf(id); if (done.has(k)) continue; done.add(k);
    const w = calc(ids.filter(i => i !== id)); if (w.length) out.push({ discard: k, waits: w });
  }
  const sum = o => o.waits.reduce((a, x) => a + x.left, 0);
  return out.sort((a, b) => sum(b) - sum(a));
}
export function danger(view) { const { prob } = readTable(view); return Object.fromEntries([...prob].map((p, k) => [k, p])); }

// ---- 弱點報告 ----
const LEAKS = {
  danger: ['該守的時候沒守', '別家快聽了，你還打出容易放槍的牌。先找剛有人打過、沒人胡的牌。', 'defense'],
  narrow: ['有用的牌留太少', '打牌前先數一下：打掉這張之後，摸到哪些牌會更接近聽牌？挑張數最多的打法。', 'discard'],
  backward: ['拆掉快湊好的牌', '像四五萬這種只差一張的牌先留著，先丟旁邊沒有伴的單張。', 'discard'],
  tenpai: ['錯過聽牌', '其實打對一張就聽牌了，卻沒看出來。多練看聽牌。', 'wait'],
  wait: ['聽得太窄', '同樣是聽牌，先比外面還剩幾張，挑比較多張的那邊。', 'wait'],
  overcall: ['吃碰太急', '叫了沒有更接近聽牌，手牌還變少、不好防守。', 'discard'],
  missedcall: ['該叫沒叫', '有些牌吃了、碰了就直接前進一步，放掉太可惜。', 'discard'],
  value: ['忽略台數', '快慢差不多時，挑胡了台數比較多的打法。', 'tai'],
  missedwin: ['有胡沒胡', '已經可以胡的牌沒有收下。多練看聽牌。', 'wait'],
  kong: ['槓的時機', '槓能多摸一張，但那四張如果還能拆去組順子，就先別槓。', 'discard'],
  shape2: ['吃碰選錯組合', '同一張牌有好幾種吃法、碰法時，挑叫完有用的牌最多的那種。', 'discard'],
};
const TYPES = { discard: '出牌', claim: '吃碰胡', kong: '槓' };
/** records 由新到舊 */
export function weakness(records) {
  const recs = (records || []).filter(r => r?.judges?.length), all = recs.flatMap(r => r.judges), miss = j => j.grade === 'minor' || j.grade === 'bad';
  const byType = Object.keys(TYPES).map(key => { const a = all.filter(j => (j.type || 'discard') === key); return { key, label: TYPES[key], n: a.length, err: a.filter(miss).length }; }).filter(t => t.n);
  const tally = {};
  for (const j of all) if (miss(j) && LEAKS[j.tag]) { const t = tally[j.tag] ||= { count: 0, cost: 0 }; t.count++; t.cost += Math.min(60, j.loss || 15); }
  const leaks = Object.entries(tally).filter(([id, t]) => t.count >= 2 || id === 'missedwin' || recs.length < 4).sort((a, b) => b[1].cost - a[1].cost)
    .map(([id, t]) => ({ id, title: LEAKS[id][0], detail: LEAKS[id][1], count: t.count, rate: Math.round(t.count / Math.max(1, recs.length) * 100) / 100, drill: LEAKS[id][2], cost: Math.round(t.cost) }));
  const per = recs.map(r => handScore(r.judges)).filter(x => x != null).map(Math.round), h = Math.floor(per.length / 2), mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const diff = h >= 2 ? Math.round(mean(per.slice(0, h)) - mean(per.slice(h))) : 0;
  return { n: recs.length, avg: Math.round(mean(per)), byType, leaks, trend: { values: per.slice().reverse(), diff, dir: diff >= 3 ? 'up' : diff <= -3 ? 'down' : 'flat' }, style: styleOf(recs, tally) };
}
function styleOf(recs, tally) {
  const done = recs.filter(r => r.result); if (!done.length) return null;
  let win = 0, deal = 0, open = 0, tai = 0;
  for (const r of done) {
    const me = r.seat ?? 0, w = r.result.winners?.find(x => x.seat === me);
    if (w) { win++; tai += w.tai; } if (r.result.loser === me) deal++;
    if (r.judges.some(j => ['chi', 'pong', 'kong'].includes(j.act?.t))) open++;
  }
  const n = done.length, p = x => Math.round(100 * x / n), c = id => tally[id]?.count || 0;
  const [title, text] = n < 5 ? ['還在摸索', '局數還少，再打幾局會更準。'] : p(deal) >= 24 ? ['衝鋒型', '敢拚，但放槍偏多，看到別家吃碰三組就該改打安全牌。'] : p(open) >= 75 && c('overcall') >= 2 ? ['愛吃碰', '手很快，不過有些吃碰沒有更接近聽牌，叫之前先想剩下的牌好不好湊。']
    : c('missedcall') >= 3 ? ['慢工型', '很能忍，但有些該吃該碰的放掉了，會慢半拍。'] : p(deal) <= 10 && p(win) < 20 ? ['保守型', '守得很穩，胡得比較少，牌好的時候可以再衝一點。'] : win && tai / win >= 5 ? ['大牌型', '胡牌台數高，記得也要顧速度。'] : ['均衡型', '攻守都有顧到，繼續把小失誤補起來。'];
  return { title, detail: `${text}最近 ${n} 局胡 ${p(win)}%、放槍 ${p(deal)}%。`, win: win / n, dealIn: deal / n, open: open / n, tai: win ? tai / win : 0 };
}
