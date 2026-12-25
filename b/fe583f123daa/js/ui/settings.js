// 設定：改了馬上生效，不用按儲存。
import { go, header, sheet, confirmBox, toast, applyAudio, report } from './app.js';
import * as store from '../store.js';
import { data, update } from '../store.js';
import { on, icon, esc } from './pagekit.js';
import * as audio from '../audio.js';
import * as fx from '../fx.js';
import * as account from './account.js';
import { giveBackup, copyText } from './backup.js';

const seg = (key, opts, val) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button data-set="${key}" data-v="${v}" aria-pressed="${String(v) === String(val)}">${t}</button>`).join('')}</div>`;
const sw = (key, t, note, val) => `<label class="switch"><input type="checkbox" data-sw="${key}" ${val ? 'checked' : ''}><i></i><span>${t}${note ? `<br><small class="muted">${note}</small>` : ''}</span></label>`;
const range = (key, t, ic, v) => `<label class="se-range">${icon(ic)}<span>${t}</span><input type="range" min="0" max="100" value="${Math.round(v * 100)}" data-vol="${key}" aria-label="${t}音量"><b class="num">${Math.round(v * 100)}</b></label>`;
export function applyReduced() { const r = data().settings.reduced; fx.reduced(r ? true : undefined); document.documentElement.classList.toggle('reduced', !!r); }
const num = v => { try { return JSON.parse(v); } catch { return v; } };

export function mount(root) {
  const s = data().settings, r = data().rules;
  const stake = [[50, 10], [100, 20], [300, 100]].map(([b, u]) => [`${b}-${u}`, `${b} / ${u}`]);
  root.innerHTML = `${header('設定')}<div class="page se">
    <section class="card stack"><h2 class="sub">帳號與同步</h2><div class="ac stack"></div></section>
    <section class="card stack"><h2 class="sub">聲音</h2>${range('music', '音樂', 'music', s.music)}${range('sfx', '音效', 'sound', s.sfx)}</section>
    <section class="card stack"><h2 class="sub">打牌手感</h2>
      <div class="se-f"><span>電腦出牌速度</span>${seg('speed', [[1, '一般'], [2, '快'], [4, '瞬間']], s.speed)}</div>
      <div class="se-f"><span>怎麼打出一張牌</span>${seg('tap', [['double', '點兩下'], ['single', '點一下']], s.tap)}<small class="muted" data-note></small></div>
      <div class="se-f"><span>自己的手牌</span>${seg('rows', [[2, '兩排，牌比較大'], [1, '一排']], s.rows)}</div>
      ${sw('reduced', '減少動畫', '', s.reduced)}</section>
    <section class="card stack"><h2 class="sub">牌桌輔助</h2>
      ${sw('hints', '聽牌提示', '聽什麼、剩幾張、有幾台', s.hints)}${sw('danger', '安全牌標示', '有人快胡時，標出比較安全的牌', s.danger)}${sw('coach', '即時評語', '打完每一手，馬上說好不好', s.coach)}</section>
    <section class="card stack"><h2 class="sub">規則</h2>
      <div class="se-f"><span>底 / 每台</span>${seg('stake', stake, `${r.base}-${r.unit}`)}</div>
      ${sw('multiRon', '一炮多響', '關掉就是截胡，只有最近的一家能胡', r.multiRon)}
      ${sw('kongUpper', '可以明槓上家', '關掉後，上家打的牌只能吃或碰，不能槓', r.kongUpper)}
      <small class="muted">從下一桌開始算，進行中的那桌不變。</small></section>
    <section class="card stack"><h2 class="sub">你的資料</h2>
      <label class="se-f"><span>牌桌上怎麼叫你</span><input class="se-name" maxlength="8" value="${esc(data().name)}" autocomplete="off" enterkeyhint="done"></label>
      <p class="muted" data-where></p>
      <div class="row"><button class="btn press" data-export>存備份</button><button class="btn press" data-import>讀備份</button></div>
      <input type="file" accept=".json,.txt,application/json,text/plain" data-file hidden>
      <button class="btn ghost press se-clear" data-clear>清除全部進度</button></section>
  </div>`;
  const note = () => { root.querySelector('[data-note]').textContent = data().settings.tap === 'double' ? '第一下抬起，可以先看聽什麼；第二下打出。' : '點到就打出去，比較快，也比較容易手滑。'; };
  note();
  const stop = account.panel(root.querySelector('.ac')), where = () => { root.querySelector('[data-where]').textContent = account.mode() === 'on' ? '進度存在這台，雲端也有一份。想自己留一份，可以存備份。' : '進度只存在這台裝置。換手機前，先登入帳號或存一份備份。'; }, off = account.watch(where); where();
  on(root, {
    '[data-set]': b => {
      const k = b.dataset.set, v = num(b.dataset.v);
      update(d => { if (k === 'stake') [d.rules.base, d.rules.unit] = b.dataset.v.split('-').map(Number); else d.settings[k] = v; });
      b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); note();
    },
    '[data-export]': exportFile, '[data-import]': () => root.querySelector('[data-file]').click(),
    '[data-clear]': async () => {
      if (!await confirmBox('清除全部進度？', account.eraseText(), '清除', '先不要', true)) return;
      try { await account.erase(); } catch (e) { report(e); toast('沒有清乾淨，請再按一次'); return; }
      applyAudio(); applyReduced(); toast('都清乾淨了'); go('title');
    },
  });
  root.addEventListener('input', e => { const k = e.target.dataset.vol; if (!k) return; update(d => { d.settings[k] = e.target.value / 100; }); e.target.nextElementSibling.textContent = e.target.value; applyAudio(); });
  root.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.sw) { const k = t.dataset.sw; update(d => { (k === 'multiRon' || k === 'kongUpper' ? d.rules : d.settings)[k] = t.checked; }); audio.sfx('tap'); if (k === 'reduced') applyReduced(); }
    else if (t.dataset.vol === 'sfx') audio.sfx('discard');
    else if (t.classList.contains('se-name')) { update(d => { d.name = t.value.trim().slice(0, 8) || '你'; }); t.value = data().name; toast(`好，${data().name === '你' ? '就叫你「你」' : data().name}`); }
    else if (t.matches('[data-file]') && t.files[0]) {
      const text = await t.files[0].text(); t.value = '';
      if (!await confirmBox('讀進這份備份？', account.importText(), '讀進來')) return;
      try { await account.importAll(text); applyAudio(); applyReduced(); toast('備份讀好了'); go('settings', {}, { replace: true }); } catch { toast('讀不了，這不是《聽牌夜》的備份檔'); }
    }
  });
  // 先把內容準備好再開抽屜：分享選單一定要在點擊當下打開，中間不能等
  async function exportFile() {
    try {
      const text = await store.exportAll(), d = new Date(), name = `聽牌夜備份-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
      const s = sheet({ title: '備份準備好了', html: `<p>存到「檔案」、傳給自己，或複製成文字貼到備忘錄，都可以。</p><button class="btn main big wide press" data-give>存成檔案</button><button class="btn wide press" data-copy>複製備份文字</button>` });
      on(s.el, {
        '[data-give]': () => giveBackup(text, name).then(r => { if (r === 'cancelled') return; toast(r === 'failed' ? '這裡不能存檔案，請改用複製文字' : r === 'shared' ? '備份存好了' : '檔案下載了；沒看到的話，改用複製文字', 3500); if (r !== 'failed') s.close(); }).catch(e => { report(e); toast('沒存成功，請改用複製文字'); }),
        '[data-copy]': () => copyText(text).then(ok => { toast(ok ? '複製好了' : '這個瀏覽器不讓複製，請存成檔案'); if (ok) s.close(); }),
      });
    } catch (e) { report(e); toast('備份沒成功，再試一次'); }
  }
  return { unmount: () => { stop(); off(); } };
}
