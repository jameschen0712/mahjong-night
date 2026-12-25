// 弱點報告：最近在哪裡虧最多，一鍵去練。
import { go, header, report } from './app.js';
import { hands } from '../store.js';
import { handScore, matchScore } from '../coach-score.js';
import { icon, on, avatar, esc } from './pagekit.js';
import { isMiss } from './log.js';
import * as audio from '../audio.js';

const NEED = 3, DRILL = { discard: '何切', wait: '聽牌', tai: '算台', defense: '防守' };
/** 每局決策平均的折線（舊→新） */
function trendSvg(v) {
  if (v.length < 3) return '';
  const W = 600, H = 110, lo = Math.min(40, ...v), x = i => 8 + i * (W - 16) / (v.length - 1), y = s => 10 + (1 - (s - lo) / (100 - lo)) * (H - 24);
  const p = v.map((s, i) => `${x(i).toFixed(1)} ${y(s).toFixed(1)}`), e = v.length - 1;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="決策平均走勢，最近一局 ${Math.round(v[e])} 分"><path d="M8 ${y(76)}H${W - 8}" stroke="rgba(255,243,220,.25)" stroke-width="2" stroke-dasharray="5 7"/><path d="M${p.join('L')}L${x(e)} ${H - 6}L8 ${H - 6}Z" fill="#35c9b8" opacity=".16"/><path d="M${p.join('L')}" fill="none" stroke="#35c9b8" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(e)}" cy="${y(v[e])}" r="8" fill="#ffb84d" stroke="#1a1420" stroke-width="3"/></svg>`;
}
export function mount(root) {
  let dead = false, w = null;
  root.innerHTML = `${header('弱點報告')}<div class="page re"><div class="empty">正在翻牌譜</div></div>`;
  const box = root.querySelector('.page');
  const few = n => { box.innerHTML = `<section class="re-need card">${avatar('grandma', 110, 'think')}<h2 class="title">再打 ${NEED - n} 局，就看得準</h2><p class="muted">局數太少，運氣會騙人。打滿 ${NEED} 局，就告訴你哪裡最常虧。</p><div class="bar"><i style="--v:${n / NEED}"></i></div><small class="num">${n} / ${NEED} 局</small><button class="btn main big wide press" data-play>${icon('play')}去打一局</button><button class="btn wide press" data-drill="mix">先做特訓也行</button></section>`; };
  (async () => {
    const all = (await hands()).filter(h => h.mode !== 'retry' && h.judges?.length), recs = all.slice(0, 40);
    if (dead) return;
    if (recs.length < NEED) return few(recs.length);
    const { weakness } = await import('../coach.js'); if (dead) return;
    w = weakness(recs) || {};
    const js = recs.flatMap(h => h.judges), leaks = w.leaks || [], miss = js.filter(isMiss).length;
    const types = (w.byType || []).filter(t => t.n).map(t => ({ ...t, r: t.err <= 1 && !Number.isInteger(t.err) ? t.err : t.err / t.n }));
    box.innerHTML = `<section class="card re-top"><div class="stat"><b>${Math.round(matchScore(recs.map(h => h.judges)) ?? 0)}</b><span>決策平均</span></div><div class="stat"><b>${(miss / recs.length).toFixed(1)}</b><span>每局失誤</span></div><div class="stat"><b>${recs.length}</b><span>最近局數</span></div></section>
      <h2 class="sub">${leaks.length ? '先補這幾個洞' : '沒有明顯的洞'}</h2>
      ${leaks.length ? leaks.slice(0, 4).map((l, i) => `<section class="card re-leak"><div class="between"><h3 class="sub">${esc(l.title)}</h3><span class="chip bad">${l.count} 次</span></div><p>${esc(l.detail)}</p>${l.drill ? `<button class="btn ${i ? '' : 'main'} wide press" data-drill="${l.drill}" data-l="${esc(l.id)}">${icon('drill')}練${DRILL[l.drill] || '這個'}</button>` : ''}</section>`).join('') : `<section class="card stack"><p>最近打得很穩。想更上一層，去特訓場挑戰混合題。</p><button class="btn main wide press" data-drill="mix">${icon('drill')}做混合題</button></section>`}
      ${types.length ? `<section class="card stack"><h2 class="sub">各種決定的失誤率</h2><ul class="re-types">${types.map(t => `<li><span>${esc(t.label)}</span><div class="bar"><i class="${t.r > .3 ? 'hi' : ''}" style="--v:${t.r.toFixed(3)}"></i></div><b class="num">${Math.round(t.r * 100)}%</b></li>`).join('')}</ul></section>` : ''}
      ${recs.length >= 3 ? `<section class="card stack re-trend"><div class="between"><h2 class="sub">每局決策平均</h2><small class="${w.trend?.dir === 'up' ? 'up' : 'muted'}">${w.trend?.dir === 'up' ? `最近進步 ${w.trend.diff} 分` : w.trend?.dir === 'down' ? `最近少了 ${Math.abs(w.trend.diff)} 分` : '虛線是 76 分'}</small></div>${trendSvg(recs.slice(0, 20).map(h => handScore(h.judges)).filter(x => x != null).reverse())}</section>` : ''}
      ${styleHtml(w.style)}<button class="btn ghost wide press" data-log>看有失誤的牌譜</button>`;
  })().catch(e => { report(e); if (!dead) box.innerHTML = '<div class="empty">報告算不出來，再打幾局試試。</div>'; });
  const styleHtml = s => { const t = typeof s === 'string' ? s : s?.detail || s?.text || s?.why || '', n = s?.title || s?.label || ''; return t || n ? `<section class="card stack"><h2 class="sub">你的牌風${n ? `：${esc(n)}` : ''}</h2>${t ? `<p>${esc(t)}</p>` : ''}</section>` : ''; };
  on(root, {
    '[data-play]': () => go('career', { open: 'yard' }), '[data-log]': () => go('log', { filter: 'miss' }),
    '[data-drill]': b => go('drill', { kind: b.dataset.drill, leaks: b.dataset.l ? w.leaks.filter(l => String(l.id) === b.dataset.l) : w?.leaks }),
  });
  audio.music('title');
  return { unmount: () => { dead = true; } };
}
