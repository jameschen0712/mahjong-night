// 規則查核：依 docs/RULES.md 另寫一份暴力拆牌算台（刻意不共用 score.js 的程式），和正式版逐手比對；
// 另查特訓題的算台／聽牌答案與說明，以及詞彙台數是否和規則書的台數表一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { score, waitsOf } from '../js/score.js';
import { next } from '../js/drills.js';
import { GLOSSARY } from '../js/content.js';
import { rng, nameOf } from '../js/tiles.js';

// ---- 對照組 ----
const K=id=>id<136?Math.floor(id/4):id-102;
const cnt=ids=>{const c=Array(34).fill(0);ids.forEach(i=>{if(i<136)c[K(i)]++});return c};
// 全部拆法：回傳 [[{t:'p'|'s'|'k',k}...]]
function parts(c,need){const out=[];const cur=[];
 const rec=(pair)=>{let i=0;while(i<34&&!c[i])i++;if(i===34){if(pair&&cur.length===need+1)out.push(cur.map(x=>({...x})));return}
  if(c[i]>=3){c[i]-=3;cur.push({t:'k',k:i});rec(pair);cur.pop();c[i]+=3}
  if(!pair&&c[i]>=2){c[i]-=2;cur.push({t:'p',k:i});rec(true);cur.pop();c[i]+=2}
  if(i<27&&i%9<=6&&c[i+1]&&c[i+2]){c[i]--;c[i+1]--;c[i+2]--;cur.push({t:'s',k:i});rec(pair);cur.pop();c[i]++;c[i+1]++;c[i+2]++}};
 rec(false);return out}
const ligu=(c,nm)=>{if(nm)return -1;let t=0,trip=-1;for(let i=0;i<34;i++){t+=c[i];if(c[i]===3){if(trip>=0)return -1;trip=i}else if(c[i]===1)return -1}return t===17&&trip>=0?trip:-1};
const win=(c,nm)=>parts(c,5-nm).length>0||ligu(c,nm)>=0;
const memo=new Map();
function waitsO(hand,melds){const c=cnt(hand),own=cnt([...hand,...melds.flatMap(m=>m.tiles)]);const key=c.join('')+own.join('')+melds.length;let r=memo.get(key);if(r)return r;r=[];
 for(let k=0;k<34;k++){if(own[k]>=4)continue;c[k]++;if(win(c,melds.length))r.push(k);c[k]--}
 if(memo.size>2e5)memo.clear();memo.set(key,r);return r}
const FW={34:0,35:1,36:2,37:3,38:0,39:1,40:3,41:2}; // 竹=北 菊=西
function oracle({hand,melds,flowers,winId,tsumo,seatWind,roundWind,flags={}}){
 const c=cnt(hand),nm=melds.length,w=K(winId);const rest=hand.slice();rest.splice(rest.indexOf(winId),1);
 const ws=waitsO(rest,melds),only=ws.length<=1;const {robKong,afterKong,lastTile,heaven,earth}=flags;const he=heaven||earth;
 const all=cnt([...hand,...melds.flatMap(m=>m.tiles)]);
 const open=melds.some(m=>m.type!=='ankong');
 const base=[];const fk=flowers.map(K);
 for(const g of [[34,35,36,37],[38,39,40,41]]){if(g.every(x=>fk.includes(x)))base.push(['花槓',2]);else for(const x of g)if(fk.includes(x)&&FW[x]===seatWind)base.push(['正花',1])}
 if(robKong)base.push(['搶槓',1]);
 if(heaven)base.push(['天胡',24]);if(earth)base.push(['地胡',16]);
 if(tsumo&&afterKong&&!he)base.push(['槓上開花',1]);
 if(tsumo&&lastTile&&!he)base.push(['海底撈月',1]);
 if(!tsumo&&lastTile&&!robKong)base.push(['河底撈魚',1]);
 const suits=new Set(),hon=all.slice(27).some(x=>x);for(let i=0;i<27;i++)if(all[i])suits.add(Math.floor(i/9));
 if(!suits.size)base.push(['字一色',16]);else if(suits.size===1)base.push(hon?['混一色',4]:['清一色',8]);
 const cands=[];
 const honours=(trips,pair,it)=>{const d=trips.filter(k=>k>=31).length,ww=trips.filter(k=>k>=27&&k<31);
  if(d===3)it.push(['大三元',8]);else if(d===2&&pair>=31)it.push(['小三元',4]);else for(let i=0;i<d;i++)it.push(['三元牌',1]);
  if(ww.length===4)it.push(['大四喜',16]);else if(ww.length===3&&pair>=27&&pair<31)it.push(['小四喜',8]);
  else{if(ww.includes(27+roundWind))it.push(['圈風',1]);if(ww.includes(27+seatWind))it.push(['門風',1])}};
 const lt=ligu(c,nm);
 if(lt>=0){const it=[...base,['嚦咕嚦咕',8]];if(tsumo&&!he)it.push(['自摸',1]);if(only&&!he)it.push(['獨聽',1]);honours([lt],-1,it);cands.push(it)}
 for(const P of parts(c,5-nm)){const pair=P.find(x=>x.t==='p').k,sets=P.filter(x=>x.t!=='p');
  const trips=[...sets.filter(x=>x.t==='k').map(x=>x.k),...melds.filter(m=>m.type!=='chi').map(m=>K(m.tiles[0]))];
  // 胡牌落點
  P.forEach((e)=>{const has=e.t==='s'?w>=e.k&&w<=e.k+2:e.k===w;if(!has)return;
   const it=[...base];
   let an=melds.filter(m=>m.type==='ankong').length+sets.filter(x=>x.t==='k').length;
   if(!tsumo&&e.t==='k')an--;
   const qq=nm===5&&!melds.some(m=>m.type==='ankong');
   if(!he){if(!open&&tsumo)it.push(['門清自摸',3]);else if(tsumo)it.push(['自摸',1]);}
   if(!open&&!tsumo)it.push(['門清',1]);
   if(qq)it.push(tsumo?['半求人',1]:['全求人',2]);else if(only&&!he)it.push(['獨聽',1]);
   const pos=e.t==='s'?w-e.k:-1,two=(pos===0&&e.k%9<6)||(pos===2&&e.k%9>0);
   if(trips.length===0&&pair<27&&!flowers.length&&!tsumo&&two&&ws.length>=2)it.push(['平胡',2]);
   if(an===5)it.push(['五暗刻',8]);else if(an===4)it.push(['四暗刻',5]);else if(an===3)it.push(['三暗刻',2]);
   if(trips.length===5)it.push(['碰碰胡',4]);
   honours(trips,pair,it);cands.push(it)})}
 if(!cands.length)return null;
 const s=x=>x.reduce((a,b)=>a+b[1],0);let b=cands[0];for(const x of cands)if(s(x)>s(b))b=x;
 const m=s(b);return{tai:m,items:b,alts:cands.filter(x=>s(x)===m),waits:ws}}
const sig=it=>it.map(x=>x[0]+x[1]).sort().join(',');

// ---- 造牌：偏向大牌，含副露、花牌與各種 flags ----
const plain = n => ['紅中', '青發', '白板'].includes(n) ? '三元牌' : n.split(' ')[0];
function deal(r) {
  const R = n => Math.floor(r() * n), P = a => a[R(a.length)], theme = P(['any', 'flush', 'tight', 'honor', 'pong', 'seq', 'wind', 'dragon', 'ligu']);
  const free = Array.from({ length: 34 }, (_, k) => [0, 1, 2, 3].map(i => k * 4 + i)), suit = R(3), lo = R(4), hand = [], melds = [];
  const take = ks => { const out = []; for (const k of ks) { if (!free[k].length) return null; out.push(free[k].pop()); } return out; };
  const num = () => (theme === 'flush' || theme === 'tight' ? suit : R(3)) * 9 + (theme === 'tight' ? lo + R(6) : R(9));
  if (theme === 'ligu') {
    const base = P([0, 27]), pool = base ? [27, 28, 29, 30, 31, 32, 33] : Array.from({ length: 34 }, (_, i) => i), t = P(pool), ks = [t, t, t];
    while (ks.length < 17) { const k = P(pool); if (k !== t && ks.filter(x => x === k).length < 3) ks.push(k, k); }
    hand.push(...take(ks));
  } else {
    const nm = P([0, 0, 1, 2, 3, 4, 5]);
    for (let i = 0; i < 5; i++) {
      let k = num(), trip = r() < ({ pong: 1, honor: 1, seq: 0 }[theme] ?? .35);
      if (theme === 'honor') k = 27 + R(7); else if (theme === 'wind' && i < 3) { k = 27 + i; trip = true; } else if (theme === 'dragon' && i < 2) { k = 31 + i; trip = true; }
      if (!trip && k % 9 > 6) return null;
      const t = take(trip ? [k, k, k] : [k, k + 1, k + 2]); if (!t) return null;
      if (i < 5 - nm) { hand.push(...t); continue; }
      let type = trip ? 'pong' : 'chi'; if (trip && free[k].length && r() < .4) { t.push(free[k].pop()); type = P(['kong', 'ankong', 'addkong']); }
      melds.push({ type, tiles: t });
    }
    const pk = theme === 'honor' ? 27 + R(7) : theme === 'wind' ? P([30, num()]) : theme === 'dragon' ? P([33, num()]) : num(), p = take([pk, pk]); if (!p) return null; hand.push(...p);
  }
  const flowers = [136, 137, 138, 139, 140, 141, 142].filter(() => r() < P([0, 0, .5, .9])), tsumo = r() < .5, x = r(), flags = {};
  if (tsumo && !melds.length && x < .15) flags[x < .07 ? 'heaven' : 'earth'] = true;
  if (tsumo) { if (!flags.heaven && r() < .2) flags.afterKong = true; if (!flags.heaven && !flags.earth && r() < .2) flags.lastTile = true; }
  else if (x < .3) flags[x < .15 ? 'lastTile' : 'robKong'] = true;
  return { hand, melds, flowers, winId: P(hand), tsumo, seatWind: flags.heaven ? 0 : flags.earth ? 1 + R(3) : R(4), roundWind: R(4), flags };
}

test('算台與暴力對照組逐手一致（2 萬手，涵蓋全部牌型台種）', () => {
  const r = rng(1625), seen = new Set();
  for (let n = 0; n < 20000;) {
    const a = deal(r); if (!a) continue; n++;
    const s = score(a), o = oracle(a), items = s.items.map(x => [plain(x.name), x.tai]); items.forEach(x => seen.add(x[0]));
    if (s.tai !== o.tai || !o.alts.some(x => sig(x) === sig(items))) assert.fail(`${JSON.stringify(a)}\n程式 ${sig(items)}\n對照 ${sig(o.items)}`);
    const before = a.hand.filter(i => i !== a.winId); assert.deepEqual(waitsOf(before, a.melds), waitsO(before, a.melds));
  }
  const all = '門清 自摸 門清自摸 獨聽 搶槓 槓上開花 海底撈月 河底撈魚 圈風 門風 三元牌 正花 花槓 平胡 全求人 半求人 三暗刻 四暗刻 五暗刻 碰碰胡 小三元 大三元 小四喜 大四喜 混一色 清一色 字一色 嚦咕嚦咕 天胡 地胡'.split(' ');
  assert.deepEqual(all.filter(x => !seen.has(x)), []);
});

test('特訓：算台與聽牌答案、說明都和對照組一致', () => {
  const r = rng(88); let full = 0;
  for (let i = 0; i < 1000; i++) {
    const w = next('wait', { level: i % 5 + 1, random: r }), ks = waitsO(w.hand, w.melds), own = cnt([...w.hand, ...w.melds.flatMap(m => m.tiles)]), c = cnt(w.hand);
    assert.deepEqual(w.answer.map(Number), ks); assert.ok(w.explain.includes(`共 ${ks.length} 種 ${ks.reduce((a, k) => a + 4 - own[k], 0)} 張`), w.explain);
    // 四張都在自己手上的牌不算聽，說明一定要講到
    const dead = own.flatMap((n, k) => { if (n < 4) return []; c[k]++; const y = win(c, w.melds.length); c[k]--; return y ? [k] : []; });
    assert.equal(w.explain.includes('不算聽'), dead.length > 0, w.explain); if (dead.length) { full++; if (dead.length === 1 && dead[0] >= 27) assert.ok(w.explain.includes(nameOf(dead[0]))); }
    const q = next('tai', { level: i % 5 + 1, random: r }), I = q.info, t = oracle({ ...I, hand: q.hand, melds: q.melds, flowers: q.flowers }).tai + (I.isDealer ? 1 + 2 * I.streak : 0);
    assert.deepEqual(q.answer, [String(t)]); assert.ok(q.explain.includes(`合計 ${t} 台`));
    assert.equal([...q.explain.matchAll(/ (\d+)(?=、|，)/g)].reduce((a, m) => a + +m[1], 0), t, q.explain);
  }
  assert.ok(full > 20);
});

test('詞彙台數和 RULES.md 台數表一致', () => {
  const doc = readFileSync(new URL('../docs/RULES.md', import.meta.url), 'utf8').split('## 7.')[1].split('## 8.')[0], want = {};
  for (const [, names, tai] of doc.matchAll(/^\| ([^|]+) \| (\S.*?) \|/gm)) {
    if (!/\d/.test(tai)) continue; const n = names.split(/／/), t = [...tai.matchAll(/\d+/g)].map(x => +x[0]);
    if (names.includes('暗刻')) ['三暗刻', '四暗刻', '五暗刻'].forEach((x, i) => { want[x] = t[i]; });
    else n.forEach((x, i) => { want[/^(圈風|門風)$/.test(x) ? x + '刻' : x] = t[i] ?? t[0]; });
  }
  const got = GLOSSARY.filter(g => g.cat === 'tai' && g.tai); assert.ok(got.length >= 30);
  for (const g of got) assert.equal(want[g.term], g.tai, g.term);
});
