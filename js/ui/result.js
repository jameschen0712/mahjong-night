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
import { actionText } from './table-hints.js';
import { data } from '../store.js';
import { esc } from './app.js';

const nameOfSeat = (m, s) => s ? CHAR_BY_ID[m.seats[s - 1]]?.name || '對手' : data().name || '你';
const avatar = (m, s, mood) => s ? `<span class="avatar">${pic(m.seats[s - 1], mood)}</span>` : `<span class="avatar me-av">${esc((data().name || '你').slice(0, 1))}</span>`;
const GRADE = { good: '好棋', ok: '可以', minor: '小失誤', bad: '失誤' };
export const gradeName = g => GRADE[g] || g;
const words = n => n >= 88 ? '判斷很準' : n >= 74 ? '打得不錯' : n >= 62 ? '有幾手可以更好' : '回頭看看這幾手';

function handRow(m, s, win, cls = '') {
  const S = m.s, real = win && !win.flowerWin, base = real ? win.hand.slice() : S.hands[s].slice(); let last = '';
  if (real) { base.splice(base.indexOf(win.winId), 1); last = t(win.winId, 'win-tile'); }
  return `<div class="rh ${cls}">${S.melds[s].map(meldHtml).join('')}<span class="hd">${base.map(i => t(i)).join('')}${last}</span></div>`;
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
const missTile = a => a && a.id != null ? t(a.id) : a?.kind != null ? tk(a.kind) : '<span></span>';
const missRow = (j, right) => `<div class="miss">${missTile(j.act)}<div><b>${esc(j.title || actionText(j.act))}</b> <span class="chip ${j.grade}">${gradeName(j.grade)}</span>${j.n > 1 ? ` <span class="chip">同類 ${j.n} 次</span>` : ''}<p>${esc(j.why || '')}</p></div>${right}</div>`;

export function handResult(over, m, { prog, animate = true, on }) {
  const r = m.last.result, S = m.s, mine = r.winners.find(w => w.seat === 0), lost = r.type === 'ron' && r.loser === 0;
  const nm = s => esc(nameOfSeat(m, s)), hs = handScore(m.last.judges), avg = hs == null ? null : Math.round(hs), lists = [];
  const wins = [...r.winners].sort((a, b) => (a.seat !== 0) - (b.seat !== 0)).map(w => {
    const top = Math.max(...w.pays.map(p => p.tai)), fromTxt = r.type === 'tsumo' ? '自摸，三家付' : `${nm(r.loser)}${r.robKong ? '加槓被搶' : w.flowerWin ? '亮出最後一張花' : '放槍'}`;
    const items = [...w.items, ...(w.seat === S.dealer ? r.dealerItems : [])], pd = w.seat !== S.dealer && w.pays.find(p => p.dealerTai);
    lists.push(items.map(i => ({ name: i.name, tai: i.tai })));
    return `<section class="rw"><div class="wr">${avatar(m, w.seat, 'win')}<div><h2>${w.seat ? nm(w.seat) + (r.type === 'tsumo' ? '自摸' : '胡牌') : r.type === 'tsumo' ? '你自摸了' : '你胡了'}</h2><p>${fromTxt}</p></div>${items.length ? '' : `<div class="big num">${top}<small>台</small></div>`}</div>
      ${handRow(m, w.seat, w, 'big')}${w.flowerWin ? `<div class="rh">${S.flowers[w.seat].map(i => t(i)).join('')}</div>` : ''}<div data-list></div>
      <p class="muted">${items.length ? '' : '沒有台數，只收底。'}底 ${S.opts.base}＋每台 ${S.opts.unit}。${w.pays.map(p => `${nm(p.from)}付 ${pts(p.amount)}`).join('、')}${pd ? `（莊家多付 ${pd.dealerTai} 台）` : ''}</p></section>`;
  }).join('');
  const head = r.winners.length ? '' : `<section class="rw"><div class="wr"><div><h2>流局</h2><p>牌摸完了，這局不算輸贏，${nm(S.dealer)}連莊。</p></div></div></section>`;
  const seats = [0, 1, 2, 3].map(s => {
    const w = r.winners.find(x => x.seat === s), d = r.delta[s], st = w ? '胡牌' : r.type === 'ron' && r.loser === s ? '放槍　' + waitText(m, s) : waitText(m, s);
    return `<div class="seatrow ${s ? '' : 'me'} ${w ? 'w' : ''}" data-row="${s}">${avatar(m, s, w ? 'win' : d < 0 ? 'shock' : 'idle')}<div class="n">${nm(s)}${s === S.dealer ? ' <span class="chip bad">莊</span>' : ''}<small>${esc(st)}</small></div><span class="d num ${d > 0 ? 'up' : d < 0 ? 'down' : 'muted'}">${d ? signed(d) : '0'}</span><span class="p num" data-p="${s}">${pts(m.points[s])}</span>${w ? '' : handRow(m, s)}</div>`;
  }).join('');
  const bad = worst(m.last.judges), retry = m.mode === 'retry';
  const review = `<section class="rw"><div class="hd2"><span>${avg == null ? '這局的決定' : words(avg)}</span>${avg == null ? '' : `<span class="chip ${avg >= 90 ? 'good' : avg >= 78 ? 'ok' : avg >= 62 ? 'minor' : 'bad'}">決策 ${avg} 分</span>`}</div>
    ${bad.length ? bad.map(j => missRow(j, retry ? '<span></span>' : `<button class="btn small ghost press" data-retry="${j.step}" aria-label="從這裡重打">重打</button>`)).join('') : `<p class="muted">${avg == null ? '這局沒有遇到有差別的選擇。' : '這局沒有明顯失誤。輸贏看運氣，判斷是你的。'}</p>`}</section>`;
  over.innerHTML = `<div class="over-in">${lost ? '<p class="chip bad" style="justify-self:start">你放槍了</p>' : ''}${wins}${head}${prog ? unlockHtml(prog) : ''}<section class="seats">${seats}</section>${review}</div>
    <div class="over-foot">${retry ? '' : `<button class="btn ghost press" data-a="leave">先離開</button>`}<button class="btn big main press" data-a="next">${retry ? '看比較' : isLast(m) ? '看整場成績' : '下一局'}${icon('next')}</button></div>`;
  over.hidden = false;
  over.onclick = e => { const b = e.target.closest('[data-retry]'), a = e.target.closest('[data-a]')?.dataset.a; if (b) on.retry(+b.dataset.retry); else if (a === 'next') on.next(); else if (a === 'leave') on.leave(); };
  [...over.querySelectorAll('[data-list]')].forEach((el, i) => { if (lists[i].length) fx.taiList(el, lists[i]); });
  if (!animate) { fx.skip(); return; }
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

export function matchSummary(over, m, { final = {}, on }) {
  const rk = ranks(m.points), me = rk[0], avg = Math.round(matchAvg(m) ?? 0), v = VENUE_BY_ID[m.venue], boss = m.mode === 'boss';
  const bs = boss ? m.seats.indexOf(v.boss) + 1 : 0, beat = bs > 0 && m.points[0] > m.points[bs];
  const order = [0, 1, 2, 3].sort((a, b) => rk[a] - rk[b]), mk = final.marks, un = final.unlockedVenue && VENUE_BY_ID[final.unlockedVenue];
  const stars = mk ? `<div class="stars">${[['done', '打完'], ['score', `決策 ${v.targetScore} 分`], ['rank', '前兩名']].map(([k, l]) => `<i class="${mk[k] ? 'on' : ''}">${icon(mk[k] ? 'star' : 'starEmpty')}<small>${l}</small></i>`).join('')}</div>` : '';
  const title = boss ? beat ? `贏過${esc(CHAR_BY_ID[v.boss].name)}了` : `${esc(CHAR_BY_ID[v.boss].name)}守住了位子` : `第 ${'一二三四'[me - 1]} 名`;
  const text = boss ? beat ? '這張桌子，今晚算你的。' : '輸了沒有懲罰，隨時可以再來一次。' : ['今晚手氣和判斷都站在你這邊。', '差一點點，守得很穩。', '還在桌上，就有下一把。', '點數會來來去去，學到的不會。'][me - 1];
  const fwd = final.story || m.mode !== 'free', again = !final.story && !(boss && !beat);
  over.innerHTML = `<div class="over-in"><section class="sum"><p class="muted">${esc(v?.name || '')}・共 ${m.history.length} 局</p><h2 class="rk" ${boss ? 'style="font-size:38px"' : ''}>${title}</h2>${stars}<p>${text}</p></section>
    <section class="seats">${order.map(s => `<div class="seatrow ${s ? '' : 'me'} ${rk[s] === 1 ? 'w' : ''}">${avatar(m, s, rk[s] === 1 ? 'win' : 'idle')}<div class="n">${esc(nameOfSeat(m, s))}<small>第 ${rk[s]} 名・胡 ${m.history.filter(h => h.winners.includes(s)).length} 次・放槍 ${m.history.filter(h => h.type === 'ron' && h.loser === s).length} 次</small></div><span></span><span class="p num">${pts(m.points[s])}</span></div>`).join('')}</section>
    <section class="rw"><div class="cmp2"><div><b class="num">${avg}</b><br><span>決策平均</span></div><div><b class="num">${m.scores.filter(x => x >= 100).length}</b><br><span>好棋</span></div><div><b class="num">+${final.xp || 0}</b><br><span>整場經驗</span></div></div></section>
    ${un ? `<section class="unl"><div>${icon('table')}<span>新的牌桌開了：${esc(un.name)}</span></div></section>` : ''}${unlockHtml(final)}<section class="paper"><b>打牌小抄</b><p>${esc(tip())}</p></section></div>
    <div class="over-foot"><button class="btn ghost press" data-a="home">${m.mode === 'free' ? '回首頁' : '回地圖'}</button>${again ? `<button class="btn press ${fwd ? '' : 'big main'}" data-a="again">再來一場</button>` : ''}${fwd ? `<button class="btn big main go press" data-a="go">${final.story ? '接下來' : boss && !beat ? '再挑戰' : '下一步'}${icon('next')}</button>` : ''}</div>`;
  over.hidden = false;
  over.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) on(a, { beat }); };
  const got = [...over.querySelectorAll('.stars .on .ico')]; if (got.length) { fx.starReveal(got); audio.sfx('star'); }
  if (me === 1 || beat) fx.confetti();
}
const tip = () => { const a = TIPS[Math.floor(Math.random() * TIPS.length)]; return typeof a === 'string' ? a : a?.text || a?.body || a?.title || ''; };

/** 重打比較：old 為原牌譜 */
export function retryCompare(over, m, old, { on, better, resumable }) {
  const st = m.retry.step, av = x => { const h = handScore(x); return h == null ? null : Math.round(h); }, b = m.last.judges, A = av(old.judges.filter(j => j.step >= st)), B = av(b);
  const what = r => { const w = r.result.winners.find(x => x.seat === 0); return w ? (r.result.type === 'tsumo' ? '自摸 ' : '胡牌 ') + w.tai + ' 台' : r.result.type === 'exhaust' ? '流局' : r.result.loser === 0 ? '放槍' : '別人胡'; };
  over.innerHTML = `<div class="over-in"><section class="sum"><h2 class="rk" style="font-size:34px">${better ? '這次想得更清楚' : B != null && B === A ? '判斷一樣穩' : '換個打法試過了'}</h2><p class="muted">從同一手開始，只有你的選擇不同，後面的發展也會跟著改變。</p></section>
    <section class="rw"><div class="cmp2"><span>原本</span><span></span><span>這次</span><b class="num">${A ?? '－'}</b><span>決策分</span><b class="num ${better ? 'up' : ''}">${B ?? '－'}</b><b class="num">${signed(old.delta[0])}</b><span>點數</span><b class="num ${m.last.delta[0] > old.delta[0] ? 'up' : ''}">${signed(m.last.delta[0])}</b><strong>${what(old)}</strong><span>結果</span><strong>${what(m.last)}</strong></div></section>
    ${worst(b).length ? `<section class="rw"><div class="hd2">這次還能更好的地方</div>${worst(b).map(j => missRow(j, '<span></span>')).join('')}</section>` : ''}<p class="muted center">重打不計經驗與戰績。</p></div>
    <div class="over-foot"><button class="btn ghost press" data-a="again">再試一次</button><button class="btn big main press" data-a="done">${resumable ? '回到牌局' : '完成'}${icon('next')}</button></div>`;
  over.hidden = false; over.onclick = e => { const x = e.target.closest('[data-a]')?.dataset.a; if (x) on(x); };
  if (better) fx.confetti();
}
