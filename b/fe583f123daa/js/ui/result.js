// 局後結算、整場總結、重打比較。都畫在牌桌上的 [data-over] 圖層，不換頁。
import { kindOf, nameOf } from '../tiles.js';
import { waitsOf } from '../score.js';
import { isLast, ranks, matchAvg } from '../game.js';
import { handScore } from '../coach-score.js';
import { CHAR_BY_ID, VENUE_BY_ID, TIPS } from '../content.js';
import { icon } from '../art/tiles-art.js';
import * as fx from '../fx.js';
import * as audio from '../audio.js';
import { t, tk, meldHtml, pic, signed, pts } from './table-view.js';
import { actionText, plain } from './table-hints.js';
import { data, levelOf } from '../store.js';
import { rewardsBetween, venueInfo, rankTitle } from '../progress.js';
import { esc } from './app.js';

const nameOfSeat = (m, s) => s ? CHAR_BY_ID[m.seats[s - 1]]?.name || '對手' : data().name || '你';
const avatar = (m, s, mood) => s ? `<span class="avatar">${pic(m.seats[s - 1], mood)}</span>` : `<span class="avatar me-av">${esc((data().name || '你').slice(0, 1))}</span>`;
const GRADE = { good: '好棋', ok: '可以', minor: '小失誤', bad: '失誤' };
export const gradeName = g => GRADE[g] || g;
const words = n => n >= 88 ? '判斷很準' : n >= 74 ? '打得不錯' : n >= 62 ? '有幾手可以更好' : '回頭看看這幾手';

function handRow(m, s, win, cls = '') {
  const S = m.s, real = win && !win.flowerWin, base = real ? win.hand.slice() : S.hands[s].slice(); let last = '';
  if (real) { base.splice(base.indexOf(win.winId), 1); last = t(win.winId, 'win-tile'); }
  const N = base.length + (last ? 1 : 0);   // 超過一排時上下兩排盡量一樣長
  return `<div class="rh ${cls}">${S.melds[s].map(meldHtml).join('')}<span class="hd"${cls ? ` style="--per:${N <= 9 ? N : Math.ceil(N / 2)}"` : ''}>${base.map(i => t(i)).join('')}${last}</span></div>`;
}
/** 大家聽什麼（局後攤牌才顯示） */
function waitText(m, s) {
  const S = m.s, h = S.hands[s]; if (h.length % 3 !== 1) return '';
  const w = waitsOf(h, S.melds[s]); return w.length ? '聽 ' + w.slice(0, 6).map(nameOf).join('、') + (w.length > 6 ? ' 等' : '') : '還沒聽牌';
}
/** 最值得看的 1–3 種失誤：同一類（tag）只留損失最大的那次，並記次數 */
export function worst(js) {
  const g = new Map(), cost = j => j.loss ?? 100 - j.score;
  for (const j of js) if (j.grade === 'bad' || j.grade === 'minor') { const k = j.tag || j.title || j.why, x = g.get(k); if (!x) g.set(k, { ...j, n: 1 }); else { const n = x.n + 1; g.set(k, cost(j) > cost(x) ? { ...j, n } : Object.assign(x, { n })); } }
  return [...g.values()].sort((a, b) => cost(b) - cost(a) || a.step - b.step).slice(0, 3);
}
/** 失誤配圖：出牌是那張牌；吃碰槓胡或「過」則是當時別人打出的那張 */
function missTile(j, rec) {
  const a = j.act, b = j.best; if (a?.id != null) return t(a.id); if (a?.kind != null) return tk(a.kind); if (b?.kind != null) return tk(b.kind);
  for (let i = Math.min(j.step ?? 0, rec.actions.length) - 1; i >= 0; i--) { const x = rec.actions[i].action; if (x.t === 'discard' || x.t === 'addkong') return t(x.id); }
  return '<i class="t bk"></i>';
}
const missRow = (j, right, rec) => `<div class="miss">${missTile(j, rec)}<div><b>${esc(plain(j.title) || actionText(j.act))}</b> <span class="chip ${j.grade}">${gradeName(j.grade)}</span>${j.n > 1 ? ` <span class="chip">同類 ${j.n} 次</span>` : ''}<p>${esc(plain(j.why))}</p></div>${right}</div>`;

/** 結算最上面那一塊：一句話說結果，四家各拿多少一眼看完 */
function topHtml(m, tag) {
  const r = m.last.result, S = m.s, nm = s => esc(nameOfSeat(m, s)), w = r.winners.map(x => x.seat), me = r.winners.find(x => x.seat === 0), my = r.delta[0], one = r.winners[0], who = s => s ? nm(s) : '你';
  let h, p, cls = '';
  if (!w.length) { h = '流局'; p = `牌摸完了，沒有輸贏，${who(S.dealer)}連莊。`; }
  else if (me) { cls = 'good'; h = r.type === 'tsumo' ? '你自摸了！' : w.length > 1 ? `你和${w.filter(Boolean).map(nm).join('、')}都胡了！` : '你胡了！'; p = r.type === 'tsumo' ? '三家都要付你點數。' : one.flowerWin ? `你湊到七張花，搶走${nm(r.loser)}亮出的那一張。` : `${nm(r.loser)}${r.robKong ? '加槓時被你搶到' : '打出你要的牌'}，付你 ${pts(my)} 點。`; }
  else if (r.type === 'tsumo') { h = `${nm(w[0])}自摸`; p = `三家都要付，你付 ${pts(-my)} 點。`; }
  else {
    const all = w.map(nm).join('、');
    if (r.loser === 0) { cls = 'bad'; h = one.flowerWin ? '你的花被搶了' : r.robKong ? '你的槓被搶了' : '你放槍了'; p = one.flowerWin ? `${all}湊到七張花，搶走你亮出的那一張。你付 ${pts(-my)} 點。` : `${all}胡你${r.robKong ? '加槓' : '打出'}的牌，你付 ${pts(-my)} 點。`; }
    else { h = `${all}胡了`; p = one.flowerWin ? `湊到七張花，搶走${nm(r.loser)}亮出的那一張。你沒有輸贏。` : `${nm(r.loser)}${r.robKong ? '加槓被搶' : '放槍'}，你沒有輸贏。`; }
  }
  return `<section class="rtop ${cls}"><h2>${h}</h2><p>${p}</p><div class="pay">${[0, 1, 2, 3].map(s => { const d = r.delta[s], win = w.includes(s); return `<div class="${win ? 'w' : d < 0 ? 'l' : ''}" data-cell="${s}">${avatar(m, s, win ? 'win' : d < 0 ? 'shock' : 'idle')}<b>${nm(s)}</b><span class="d num" data-d="${s}">${d ? signed(d) : '0'}</span><small>${tag(s) || '&nbsp;'}</small></div>`; }).join('')}</div></section>`;
}

/** 經驗條：從 from 長到現在，寫清楚下一個會拿到什麼 */
function xpHtml(from, label) {
  const now = data().xp, a = levelOf(Math.min(from ?? now, now)), b = levelOf(now), next = rewardsBetween(b.level, 30).find(r => r.type !== 'title');
  return `<section class="xpb" data-xp="${(b.into / b.need).toFixed(3)}"><div><b>${b.level} 級・${esc(rankTitle(b.level))}</b><span class="num">${label} <em>+${Math.max(0, now - (from ?? now))}</em> 經驗</span></div><div class="bar"><i style="--v:${a.level === b.level ? (a.into / a.need).toFixed(3) : 0}"></i></div><small>${b.level >= 30 ? '已經是最高等級' : `再 ${b.need - b.into} 經驗升級${next ? `・${next.level} 級拿到${next.type === 'back' ? '牌背' : '桌布'}「${esc(next.name)}」` : ''}`}</small></section>`;
}
const growXp = (over, ms) => { const e = over.querySelector('.xpb'); if (e) setTimeout(() => { if (e.isConnected) e.querySelector('i').style.setProperty('--v', e.dataset.xp); }, ms); };
const levelBanner = (over, p, ms) => { if (p?.levelUp) setTimeout(() => { if (!over.hidden && over.querySelector('.xpb')) { audio.sfx('level'); fx.banner(`升到${p.levelUp.to}級\n${p.levelUp.title}`, 'level'); } }, ms); };

export function handResult(over, m, { prog, animate = true, on }) {
  const r = m.last.result, S = m.s, mine = r.winners.find(w => w.seat === 0), lost = r.type === 'ron' && r.loser === 0;
  const nm = s => esc(nameOfSeat(m, s)), hs = handScore(m.last.judges), avg = hs == null ? null : Math.round(hs), lists = [], u = S.opts;
  const tag = s => r.winners.some(x => x.seat === s) ? (r.type === 'tsumo' ? '自摸' : '胡牌') : r.type === 'ron' && r.loser === s ? (r.winners[0].flowerWin ? '花被搶' : r.robKong ? '槓被搶' : '放槍') : '';
  const wins = [...r.winners].sort((a, b) => (a.seat !== 0) - (b.seat !== 0)).map(w => {
    const top = Math.max(...w.pays.map(p => p.tai)), items = [...w.items, ...(w.seat === S.dealer ? r.dealerItems : [])];
    lists.push(items.map(i => ({ name: i.name, tai: i.tai })));
    return `<section class="rw won"><div class="hd2"><span>${w.seat ? nm(w.seat) : '你'}胡的牌</span>${items.length ? '' : `<span class="muted">${top ? '牌型 0 台' : '沒有台數，只收底'}</span>`}</div>
      ${handRow(m, w.seat, w, 'big')}${w.flowerWin ? `<div class="rh">${S.flowers[w.seat].map(i => t(i)).join('')}<span class="muted">＋搶到</span>${t(w.winId, 'win-tile')}</div>` : ''}<div data-list></div>
      <div class="calc">${w.pays.map(p => `<p><span>${nm(p.from)}付</span><span class="num">底 ${u.base}${p.tai ? `＋${p.tai} 台×${u.unit}` : ''}</span><b class="num">${pts(p.amount)}</b></p>`).join('')}${w.seat !== S.dealer && w.pays.some(p => p.dealerTai) && top ? `<p class="muted">莊家輸要多付 ${w.pays.find(p => p.dealerTai).dealerTai} 台</p>` : ''}</div></section>`;
  }).join('');
  const seats = [0, 1, 2, 3].map(s => {
    const w = r.winners.find(x => x.seat === s), d = r.delta[s], st = w ? '' : waitText(m, s);
    return `<div class="seatrow ${s ? '' : 'me'} ${w ? 'w' : ''}" data-row="${s}">${avatar(m, s, w ? 'win' : d < 0 ? 'shock' : 'idle')}<div class="n">${nm(s)}${s === S.dealer ? ' <span class="chip bad">莊</span>' : ''}${st ? `<small>${esc(st)}</small>` : ''}</div><small class="muted">總點數</small><span class="p num" data-p="${s}">${pts(m.points[s])}</span>${w ? '' : handRow(m, s)}</div>`;
  }).join('');
  const bad = worst(m.last.judges), retry = m.mode === 'retry';
  const review = `<section class="rw"><div class="hd2"><span>${avg == null ? '這局的決定' : words(avg)}</span>${avg == null ? '' : `<span class="chip ${avg >= 90 ? 'good' : avg >= 78 ? 'ok' : avg >= 62 ? 'minor' : 'bad'}">決策 ${avg} 分</span>`}</div>
    ${bad.length ? bad.map(j => missRow(j, retry ? '<span></span>' : `<button class="btn small ghost press" data-retry="${j.step}" aria-label="從這裡重打">重打</button>`, m.last)).join('') : `<p class="muted">${avg == null ? '這局沒有遇到有差別的選擇。' : '這局沒有明顯失誤。輸贏看運氣，判斷是你的。'}</p>`}</section>`;
  over.innerHTML = `<div class="over-in"><div class="over-l">${topHtml(m, tag)}${prog ? xpHtml(m.xpH, '這局') + unlockHtml(prog) : ''}</div><div class="over-r">${wins}${review}<section class="seats"><div class="hd2">攤牌看看</div>${seats}</section></div></div>
    <div class="over-foot">${retry ? '' : `<button class="btn ghost press" data-a="leave">先離開</button>`}<button class="btn big main press" data-a="next">${retry ? '看比較' : isLast(m) ? '看整場成績' : '下一局'}${icon('next')}</button></div>`;
  over.hidden = false;
  over.onclick = e => { const b = e.target.closest('[data-retry]'), a = e.target.closest('[data-a]')?.dataset.a; if (b) on.retry(+b.dataset.retry); else if (a === 'next') on.next(); else if (a === 'leave') on.leave(); };
  [...over.querySelectorAll('[data-list]')].forEach((el, i) => { if (lists[i].length) fx.taiList(el, lists[i]); });
  growXp(over, animate ? 700 : 0);
  if (!animate) { fx.skip(); return; }
  levelBanner(over, prog, 2300);
  over.querySelectorAll('.pay > div').forEach((e, i) => { e.style.setProperty('--d', 80 + i * 60 + 'ms'); e.classList.add('pop-in'); });
  for (let s = 0; s < 4; s++) if (r.delta[s]) fx.countUp(over.querySelector(`[data-d="${s}"]`), 0, r.delta[s], signed);
  if (mine) { fx.winReveal([...over.querySelectorAll('.rh.big .t')]); fx.confetti(); audio.sfx('coin'); }
  else if (lost) audio.sfx('lose');
  for (let s = 0; s < 4; s++) if (r.delta[s]) fx.countUp(over.querySelector(`[data-p="${s}"]`), m.points[s] - r.delta[s], m.points[s], pts);
}
function unlockHtml(p) {
  const a = [];
  if (p.levelUp) a.push(['trophy', `升到 ${p.levelUp.to} 級・${p.levelUp.title}`], ...(p.levelUp.rewards || []).filter(r => r.type !== 'title').map(r => ['star', `解鎖${r.type === 'back' ? '牌背' : '桌布'}「${r.name}」`]));
  for (const u of p.unlocked || []) a.push(['trophy', `成就「${u.name}」${u.desc ? '：' + u.desc : ''}`]);
  return a.length ? `<section class="unl">${a.map(([i, x]) => `<div>${icon(i)}<span>${esc(x)}</span></div>`).join('')}</section>` : '';
}

/** 整場一句話：依實際胡牌與放槍次數說，不說和畫面矛盾的話 */
function verdict(m, me) {
  const win = m.history.filter(h => h.winners.includes(0)).length, gun = m.history.filter(h => h.type === 'ron' && h.loser === 0).length;
  if (me === 1) return !gun ? '一次槍都沒放，還拿下第一，漂亮。' : win > 1 ? `胡了 ${win} 次，今晚桌上你最旺。` : '點數最多的是你，收得漂亮。';
  if (gun >= 2) return `放了 ${gun} 次槍，點數多半從這裡流掉。下次有人快胡時，先打安全的牌。`;
  const gap = Math.max(...m.points) - m.points[0];
  if (me === 2) return (!gun ? '一次槍都沒放，守得很穩，' : '這場有攻有守，') + `離第一名差 ${pts(gap)} 點。`;
  return !gun && !win ? '沒放槍也沒胡到，今晚只是牌還沒來。' : gun ? '有一次放槍比較傷，其他都還在掌握中。' : '還在桌上，就有下一把。';
}
export function matchSummary(over, m, { final = {}, on }) {
  const rk = ranks(m.points), me = rk[0], avg = Math.round(matchAvg(m) ?? 0), v = VENUE_BY_ID[m.venue], boss = m.mode === 'boss';
  const bs = boss ? m.seats.indexOf(v.boss) + 1 : 0, beat = bs > 0 && m.points[0] > m.points[bs];
  const order = [0, 1, 2, 3].sort((a, b) => rk[a] - rk[b]), mk = final.marks, un = final.unlockedVenue && VENUE_BY_ID[final.unlockedVenue];
  const stars = mk ? `<div class="stars">${[['done', '打完整場', '有打完就有'], ['score', `決策 ${avg} 分`, `${v.targetScore} 分過關`], ['rank', `第 ${me} 名`, '前兩名過關']].map(([k, l, q]) => `<i class="${mk[k] ? 'on' : ''}">${icon(mk[k] ? 'star' : 'starEmpty')}<b>${l}</b><small>${q}</small></i>`).join('')}</div>` : '';
  const title = boss ? beat ? `贏過${esc(CHAR_BY_ID[v.boss].name)}了` : `${esc(CHAR_BY_ID[v.boss].name)}守住了位子` : `第 ${'一二三四'[me - 1]} 名`;
  const text = boss ? beat ? '這張桌子，今晚算你的。' : '輸了沒有懲罰，隨時可以再來一次。' : verdict(m, me);
  const duel = !boss && m.mode === 'career' && !final.story && (x => x.bossReady && !x.bossBeaten)(venueInfo(m.venue));   // 星星夠了：直接從這裡挑戰，不必繞回地圖
  const fwd = final.story || boss || duel, again = !final.story && !(boss && !beat);
  over.innerHTML = `<div class="over-in whole"><div class="over-l"><section class="sum"><p class="muted">${esc(v?.name || '')}・共 ${m.history.length} 局</p><h2 class="rk" ${boss ? 'style="font-size:38px"' : ''}>${title}</h2>${stars}<p>${text}</p></section>${xpHtml(m.xpM, '整場')}${un ? `<section class="unl"><div>${icon('table')}<span>新的牌桌開了：${esc(un.name)}</span></div></section>` : ''}${unlockHtml(final)}</div>
    <div class="over-r"><section class="seats">${order.map(s => `<div class="seatrow ${s ? '' : 'me'} ${rk[s] === 1 ? 'w' : ''}">${avatar(m, s, rk[s] === 1 ? 'win' : 'idle')}<div class="n">${esc(nameOfSeat(m, s))}<small>第 ${rk[s]} 名・胡 ${m.history.filter(h => h.winners.includes(s)).length} 次・放槍 ${m.history.filter(h => h.type === 'ron' && h.loser === s).length} 次</small></div><span></span><span class="p num">${pts(m.points[s])}</span></div>`).join('')}</section>
    <section class="rw"><div class="cmp2"><div><b class="num">${avg}</b><br><span>決策平均</span></div><div><b class="num">${m.scores.filter(x => x >= 100).length}</b><br><span>好棋</span></div><div><b class="num">${m.history.filter(h => h.winners.includes(0)).length}</b><br><span>胡牌</span></div></div></section>
    <section class="paper"><b>打牌小抄</b><p>${esc(tip())}</p></section></div></div>
    <div class="over-foot"><button class="btn ghost press" data-a="home">${m.mode === 'free' ? '回首頁' : '回地圖'}</button>${again ? `<button class="btn press ${fwd ? '' : 'big main'}" data-a="again">再來一場</button>` : ''}${fwd ? `<button class="btn big main go press" data-a="${duel ? 'duel' : 'go'}">${final.story ? '接下來' : duel ? `挑戰${esc(CHAR_BY_ID[v.boss].name)}` : boss && !beat ? '再挑戰' : '下一步'}${icon(duel ? 'crown' : 'next')}</button>` : ''}</div>`;
  over.hidden = false;
  over.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) on(a, { beat }); };
  const got = [...over.querySelectorAll('.stars .on .ico')]; if (got.length) { fx.starReveal(got); audio.sfx('star'); }
  growXp(over, beat ? 2300 : 900);
  if (beat) { audio.sfx('level'); fx.banner(`贏過${CHAR_BY_ID[v.boss].name}\n這張桌子，今晚算你的`, 'clear'); } else if (me === 1) fx.confetti();
  if (!beat) levelBanner(over, final, 1500);
}
const tip = () => { const a = TIPS[Math.floor(Math.random() * TIPS.length)]; return typeof a === 'string' ? a : a?.text || a?.body || a?.title || ''; };

/** 重打比較：old 為原牌譜 */
export function retryCompare(over, m, old, { on, better, resumable }) {
  const st = m.retry.step, av = x => { const h = handScore(x); return h == null ? null : Math.round(h); }, b = m.last.judges, A = av(old.judges.filter(j => j.step >= st)), B = av(b);
  const what = r => { const w = r.result.winners.find(x => x.seat === 0); return w ? (r.result.type === 'tsumo' ? '自摸 ' : '胡牌 ') + w.tai + ' 台' : r.result.type === 'exhaust' ? '流局' : r.result.loser === 0 ? '放槍' : r.result.type === 'tsumo' ? '別人自摸' : '別人胡'; };
  over.innerHTML = `<div class="over-in whole"><div class="over-l"><section class="sum"><h2 class="rk" style="font-size:34px">${better ? '這次想得更清楚' : B != null && B === A ? '判斷一樣穩' : '換個打法試過了'}</h2><p class="muted">從同一手開始，只有你的選擇不同，後面的發展也會跟著改變。</p></section></div>
    <div class="over-r"><section class="rw"><div class="cmp2"><span>原本</span><span></span><span>這次</span><b class="num">${A ?? '－'}</b><span>決策分</span><b class="num ${better ? 'up' : ''}">${B ?? '－'}</b><b class="num">${signed(old.delta[0])}</b><span>點數</span><b class="num ${m.last.delta[0] > old.delta[0] ? 'up' : ''}">${signed(m.last.delta[0])}</b><strong>${what(old)}</strong><span>結果</span><strong>${what(m.last)}</strong></div></section>
    ${worst(b).length ? `<section class="rw"><div class="hd2">這次還能更好的地方</div>${worst(b).map(j => missRow(j, '<span></span>', m.last)).join('')}</section>` : ''}<p class="muted center">重打不計經驗與戰績。</p></div></div>
    <div class="over-foot"><button class="btn ghost press" data-a="again">再試一次</button><button class="btn big main press" data-a="done">${resumable ? '回到牌局' : '完成'}${icon('next')}</button></div>`;
  over.hidden = false; over.onclick = e => { const x = e.target.closest('[data-a]')?.dataset.a; if (x) on(x); };
  if (better) fx.confetti();
}
