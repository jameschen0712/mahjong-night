// 劇情：場景＋立繪＋打字機。點一下先補完整句，再點換下一句；隨時可跳過。
import { go } from './app.js';
import { data } from '../store.js';
import { STORY, VENUE_BY_ID, CHAR_BY_ID } from '../content.js';
import { onStory } from '../progress.js';
import { portrait, fullArt } from '../art/characters.js';
import { icon, esc, sceneBg, charName, celebrate } from './pagekit.js';
import * as audio from '../audio.js';

const NAME = { prologue: '序章', before: '', boss: '魔王桌前', after: '', ending: '結局' };
export function mount(root, { part = 'prologue', venue = 'yard', next } = {}) {
  const v = VENUE_BY_ID[part === 'prologue' || part === 'ending' ? 'yard' : venue] || VENUE_BY_ID.yard;
  const lines = part === 'prologue' ? STORY.prologue : part === 'ending' ? STORY.ending : STORY.venues[v.id]?.[part] || [];
  const to = next || { name: 'career', params: {} };
  let i = -1, timer = 0, full = true, over = false; const cast = [null, null]; let side = 1;
  root.innerHTML = `${sceneBg(v.id, 'st-bg')}<div class="st-top"><span class="chip">${esc(NAME[part] || v.subtitle)}</span><button class="btn small ghost press" data-skip>跳過${icon('fast')}</button></div>
    <div class="st-stage" aria-hidden="true"><div class="st-act l"></div><div class="st-act r"></div></div>
    <button class="st-box" data-quiet="1" aria-label="下一句"><span class="st-name"></span><span class="st-text" aria-live="polite"></span><i class="st-next">${icon('next')}</i><span class="st-dots"><i></i></span></button>`;
  const $ = s => root.querySelector(s), box = $('.st-box'), text = $('.st-text'), name = $('.st-name'), acts = [$('.st-act.l'), $('.st-act.r')];
  audio.music(part === 'boss' ? 'boss' : v.music || v.id);
  function finish(skip = false) {
    if (over) return; over = true; clearTimeout(timer);
    let r = onStory(part, venue), t = to;
    // 序章按跳過，緊接著的第一夜開場也一起跳過，不用按兩次
    if (skip === true && part === 'prologue' && t.name === 'story') { r = onStory(t.params.part, t.params.venue); t = t.params.next || { name: 'career', params: {} }; }
    go(t.name, t.params, { replace: true }); celebrate(r);
  }
  function type(s) {
    const a = [...s]; let n = 0; full = false; box.classList.remove('full');
    if (data().settings.reduced) { text.textContent = s; full = true; box.classList.add('full'); return; }
    text.innerHTML = a.map(c => `<i>${esc(c)}</i>`).join('');
    const el = text.children;
    const step = () => {
      if (n >= a.length) { full = true; box.classList.add('full'); return; }
      el[n].className = 'on'; if (n % 3 === 0) audio.sfx('tick', { gain: .16, pitch: 1.5 });
      n++; timer = setTimeout(step, '，。！？、'.includes(a[n - 1]) ? 130 : 30);
    };
    step();
  }
  function fill() { clearTimeout(timer); for (const c of text.children) c.className = 'on'; full = true; box.classList.add('full'); }
  function show() {
    if (++i >= lines.length) return finish();
    const l = lines[i], ch = CHAR_BY_ID[l.who];
    if (ch) {
      let s = cast.indexOf(l.who); if (s < 0) { side = 1 - side; s = side; } else side = s;
      const big = part === 'boss' && l.who === v.boss, key = l.who + l.mood;
      const el = acts[s];
      if (el.dataset.k !== key) { const enter = cast[s] !== l.who; el.dataset.k = key; el.innerHTML = big ? fullArt(l.who) : portrait(l.who, l.mood, { flip: s === 0 }); el.classList.toggle('full', big); if (enter) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); } }
      cast[s] = l.who;
    }
    acts.forEach((el, s) => el.classList.toggle('talk', !!ch && cast[s] === l.who));
    box.className = 'st-box ' + (l.who === 'narrator' ? 'nar' : l.who === 'me' ? 'me' : ch && side === 0 ? 'left' : 'right');
    name.textContent = l.who === 'narrator' ? '' : charName(l.who === 'me' ? null : l.who); name.hidden = l.who === 'narrator';
    $('.st-dots i').style.transform = `scaleX(${(i + 1) / lines.length})`;
    type(l.text);
  }
  const tap = () => { if (over) return; if (!full) fill(); else show(); };
  root.addEventListener('click', e => { if (e.target.closest('[data-skip]')) finish(true); else tap(); });
  const key = e => { if (e.key === 'Enter' && e.target.closest?.('button')) return; if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); tap(); } };
  addEventListener('keydown', key);
  if (lines.length) show(); else queueMicrotask(finish);
  return { unmount: () => { clearTimeout(timer); over = true; removeEventListener('keydown', key); } };
}
