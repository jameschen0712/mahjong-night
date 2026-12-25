// 雲端同步核心：不碰畫面，也不直接依賴 Firebase（backend 從外面傳進來，測試用假的）。
//
// 雲端只有兩個地方（見 cloud-backend.js）：
//   進度   {gen, save, index, marks, trash}，後四個是 JSON 字串
//            save＝cloud-merge 的 portable；index＝{批次: [局數, 最新一局的時間, 最舊一局的時間]}
//            marks＝{裝置: 最後一次寫入的編號}；trash＝{已經不用、等著刪的批次: 時間}
//   牌譜批次 {gen, n, data}，每批 BATCH 位元組以內，只有建立它的裝置會寫
// 本機的同步狀態放在 data().cloud，和進度同一份存檔一起寫入，不會只存到一半：
//   {uid, name, dev, gen, base 上次同步的樣子, last 雲端已確認的寫入編號, sents 送出但還沒確認的, seen 已處理的批次, up 雲端已經有的牌譜 id, open 還沒滿的批次, seq, at}
// gen 是世代：在任何一台按「清除全部進度」就換新世代，其他裝置看到不同世代會跟著清空。
import { data, save, owns, wipe, settled, handIds, handsReady, getHand, putHands, clearHands, importAll, levelOf, MAX_HANDS } from './store.js';
import { portable, tidy, merge, absorb, blank, same } from './cloud-merge.js';

export const BATCH = 160e3;            // 一批最多幾個位元組（一局約 5–20KB，單一文件上限 1MB）
export const CLOUD_HANDS = MAX_HANDS;  // 雲端留最近幾局；整批清，所以會多留不到一批
const HUGE = 9e5, KEEP_SENT = 6e5, WAIT = 30000;
// after：新世代一定排在舊世代後面，就算這台的時鐘比較慢（sweep 靠先後判斷哪些是舊的）
const newId = after => Math.max(Date.now(), parseInt(String(after || '').slice(0, 8), 36) + 1 || 0).toString(36) + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
const parse = (s, d) => { try { const x = JSON.parse(s, (k, v) => k in {} ? undefined : v); return x && typeof x === 'object' ? x : d; } catch { return d; } };
// 雲端文件可能被清空或弄壞：沒有世代就當作不存在；批次代號與數字不對的項目不理它
const doc = R => typeof R?.gen === 'string' && R.gen ? R : null, okId = k => /^[\w-]{1,80}$/.test(k);
const indexOf = R => Object.fromEntries(Object.entries(parse(R?.index, {})).filter(([k, x]) => okId(k) && Array.isArray(x) && x.length > 2 && x.every(Number.isFinite)));
const trashOf = R => Object.fromEntries(Object.entries(parse(R?.trash, {})).filter(([k, t]) => okId(k) && Number.isFinite(t)));
const bytes = s => new TextEncoder().encode(s).length;
const okHand = h => !!h && typeof h === 'object' && typeof h.id === 'string' && /^[\w-]{1,60}$/.test(h.id) && !!h.params && typeof h.params === 'object' && Array.isArray(h.actions);
const AGAIN = () => new Error('again');
const fresh = (uid, name, more) => ({ uid, name, dev: newId(), base: blank(), sents: [], seen: {}, up: [], open: null, seq: 0, ...more });

export function createCloud({ backend: raw, busy = () => false }) {
  const backend = { ...raw, getProgress: async uid => doc(await raw.getProgress(uid)), updateProgress: (uid, f) => raw.updateProgress(uid, R => f(doc(R))) };
  const temp = {};   // 牌譜存不進硬碟時，這次開啟看過的批次只記在這裡，下次開啟還會再拿
  // 手機網路斷在半路時請求可能永遠不回來；放棄等待後它仍可能晚一點才寫進去，由 sents 認出來
  const net = p => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'timeout' })), WAIT); })]).finally(() => clearTimeout(t)); };
  const link = () => data().cloud || null;
  const set = c => { data().cloud = c; save(true); return c; };   // save(true)：同步自己的存檔，不要再觸發同步

  async function run(uid) {
    let c = link(); if (!c || c.uid !== uid) return { type: 'other' };
    if (!owns()) return { type: 'away' };
    const alive = () => { if (!owns() || link() !== c) throw AGAIN(); };   // 等網路的時候可能換了帳號、清除了進度、或被別的分頁接手
    const swap = more => (c = set({ ...c, ...more }));

    if (c.purge) { await clearHands(); alive(); swap({ purge: undefined }); }   // 清到一半被關掉：先把上一份的牌譜清完
    // 這台按了「清除全部進度」：雲端換新世代，舊批次列入待刪
    if (c.reset) {
      const gen = c.reset, me = c; let late = false;   // late：別台在這台離線時已經清過了，不要把它清除後的新紀錄再清一次
      await net(backend.updateProgress(uid, R => { if (link() !== me) throw AGAIN(); alive(); late = !!(R && me.was && R.gen !== me.was && R.gen !== gen); return R?.gen === gen || late ? null : { gen, save: JSON.stringify(blank()), index: '{}', marks: '{}', trash: JSON.stringify({ ...trashOf(R), ...Object.fromEntries(Object.keys(indexOf(R)).map(k => [k, Date.now()])) }) }; }));
      alive(); c = set(fresh(uid, c.name, late ? {} : { gen, sweep: true }));
    }
    const R0 = await net(backend.getProgress(uid)); alive();
    // 別台清除過全部：跟著清空（正在牌桌上就等離開再說）
    if (R0 && c.gen && R0.gen !== c.gen) {
      if (busy()) return { type: 'later' };
      await clearHands(); alive(); wipe(true); c = set(fresh(uid, c.name, { gen: R0.gen }));
      return { ...await run(uid), type: 'erased' };
    }
    if (!R0 && c.gen) swap({ gen: undefined, want: c.gen, peak: true, last: undefined, seen: {}, up: [], open: null, sents: [], base: blank() });   // 雲端整份不見了：用同一個世代重新上傳，別台才不會以為是「清除全部」
    // 上次寫出去但沒等到回應：雲端其實收到了，就以當時送出的那份當基準，才不會重複加
    const hit = R0 && c.sents.find(s => s.id === parse(R0.marks, {})[c.dev]);
    if (hit) swap({ gen: R0.gen, base: hit.save, last: hit.id, up: [...new Set([...c.up, ...hit.up])], open: hit.open, seq: hit.seq, seen: { ...c.seen, ...hit.own }, sents: [], pre: undefined, twin: undefined, peak: undefined });
    // 雲端記的寫入編號和這台記的對不上＝這台的存檔被還原到更早的樣子，或整支手機複製過：換一個裝置代號，這次改取較大值
    if (R0 && !hit && c.gen && parse(R0.marks, {})[c.dev] !== c.last) swap({ dev: newId(), seq: 0, open: null, last: undefined, sents: [], peak: true, ...(!(c.dev in parse(R0.marks, {})) && { up: [], seen: {} }) });   // 完全沒有這台：雲端是別台重建的，牌譜也要重新對一次
    if (!R0 && !c.want) swap({ want: newId() });   // 還沒有雲端資料：世代先記下來，斷線重來也用同一個
    const first = !c.gen, gen = R0?.gen || c.want, index = indexOf(R0), trash = trashOf(R0);
    let local = await handIds(true); alive();
    if (first && !c.pre) swap({ pre: local });
    if (!local.length && c.up.length && handsReady()) swap({ up: [], seen: {}, open: null });   // 瀏覽器把這台的牌譜清掉了：從雲端整批拿回來

    // 1. 下載別台的牌譜：新的先拿，超過保留上限的不用下載。看過的批次記在 seen，本機修剪掉的不會再抓回來
    let got = 0, newer = 0;
    for (const [id, [n, t]] of Object.entries(index).sort((a, b) => b[1][1] - a[1][1])) {
      const enough = newer >= MAX_HANDS; newer += n; if ((handsReady() ? c.seen : temp)[id] === `${n}.${t}`) continue;
      if (!enough) {
        const d = await net(backend.getChunk(uid, id)); alive();
        const list = d?.gen === gen ? parse(d.data, []).filter(okHand) : [], ids = list.map(h => h.id);
        got += await putHands(list); alive();
        if (first && ids.some(i => c.pre.includes(i))) c.twin = true;   // 兩邊本來就有同一局：是同一份紀錄的分身，不能相加
        c.up = [...new Set([...c.up, ...ids])];
      }
      (handsReady() ? c.seen : temp)[id] = `${n}.${t}`; save(true);
    }

    // 2. 上傳這台新的牌譜：補滿還沒滿的那批，滿了再開新的。還沒寫進 index 之前別台看不到
    local = await handIds(true); alive();
    const here = new Set(local), up = new Set(handsReady() ? c.up.filter(i => here.has(i)) : c.up), sentUp = [], own = {}, put = [];
    let open = c.open, seq = c.seq;
    if (open && !(index[open.id] && !(open.id in trash) && open.ids.every(i => here.has(i)))) open = null;
    let batch = null;
    const flush = async () => {
      if (!batch?.dirty) return; const ts = batch.list.map(h => h.t || 0), n = batch.list.length;
      await net(backend.putChunk(uid, batch.id, { gen, n, data: JSON.stringify(batch.list) })); alive();
      put.push(batch.id); own[batch.id] = [n, Math.max(...ts), Math.min(...ts)]; open = { id: batch.id, ids: batch.list.map(h => h.id), size: batch.size }; batch.dirty = false;
    };
    for (const id of local) {
      if (up.has(id)) continue; const h = await getHand(id); alive(); if (!h) continue;
      const size = bytes(JSON.stringify(h)) + 1, after = Object.values(index).reduce((a, [n, , t0]) => a + (t0 > (h.t || 0) ? n : 0), 0);
      if (size > HUGE || !okHand(h) || after >= CLOUD_HANDS) { sentUp.push(id); continue; }   // 雲端已經有夠多更新的：這局留在本機就好
      if (!batch && open && open.size + size <= BATCH) { const list = []; for (const i of open.ids) list.push(await getHand(i)); alive(); if (list.every(Boolean)) batch = { id: open.id, list, size: open.size }; }
      if (!batch || batch.size + size > BATCH) { await flush(); batch = { id: `${c.dev}-${++seq}`, list: [], size: 2 }; }
      batch.list.push(h); batch.size += size; batch.dirty = true; sentUp.push(id);
    }
    await flush();

    // 3. 進度：在交易裡合併。f 可能重跑，也可能很晚才跑，所以每次都從當下的雲端內容重新判斷
    const snap = tidy(portable(data())), me = c;   // tidy：寫上去的一定要和讀回來的一樣，不然每次都會以為有變化
    const old = c.sents.find(s => same(s.save, snap) && same(s.up, sentUp)), sent = old || { id: newId(), t: Date.now(), save: snap, up: sentUp, own: Object.fromEntries(Object.entries(own).map(([k, [n, t]]) => [k, `${n}.${t}`])), open, seq };
    let out, lost = false;
    const f = R => {
      if (link() !== me) throw AGAIN(); alive(); lost = !!R && R.gen !== gen; if (lost || (!R && !first)) throw AGAIN();
      const idx = indexOf(R), dead = trashOf(R), marks = parse(R?.marks, {}), mark = marks[c.dev];
      if (Object.keys(own).some(k => k in dead) || (R && mark !== c.last)) throw AGAIN();
      const cloudSave = parse(R?.save, {}), theirs = R && tidy(cloudSave);
      let r;
      if (!R) r = { save: snap, gained: [] };
      else {
        const twin = c.twin || Object.entries(snap.achievements).some(([k, t]) => theirs.achievements[k] === t);
        r = merge(first ? null : c.base, snap, theirs, { peak: !!c.peak || !cloudSave.v || (first && twin) });
      }
      Object.assign(idx, own);
      const drop = []; let sum = 0;
      for (const [k, [n]] of Object.entries(idx).sort((a, b) => b[1][1] - a[1][1])) { if (sum >= CLOUD_HANDS) { drop.push(k); delete idx[k]; } sum += n; }
      const gone = new Set(c.gone), left = Object.fromEntries(Object.entries({ ...dead, ...Object.fromEntries(drop.map(k => [k, Date.now()])) }).filter(([k]) => !gone.has(k)));
      out = { ...r, theirs, trash: left, drop, wrote: !R || !same(theirs, r.save) || !same(indexOf(R), idx), mark };
      if (!out.wrote) return null;
      const list = Object.entries({ ...marks, [c.dev]: sent.id }).sort((a, b) => a[1] < b[1] ? 1 : -1).slice(0, 60);
      return { gen, save: JSON.stringify(r.save), index: JSON.stringify(idx), marks: JSON.stringify(Object.fromEntries(list)), trash: JSON.stringify(left) };
    };
    try {
      if (f(R0) !== null) {   // 沒有變化就不開交易，省額度
        c.sents = [...c.sents.filter(s => s !== sent && Date.now() - s.t < KEEP_SENT).slice(-3), sent]; save(true);
        await net(backend.updateProgress(uid, f)); alive();
      }
    } catch (e) { if (lost) { for (const id of put) Promise.resolve(backend.dropChunk(uid, id)).catch(() => {}); if (first && link() === c) swap({ dev: newId(), want: undefined }); } throw e; }   // 別台剛好先建立或清空了雲端：剛傳的批次作廢

    // 4. 寫回本機：等待期間又打的部分（現在 − snap）加上去
    const d = data(), now = portable(d), last = merge(snap, now, out.save), lv = x => levelOf(x.xp).level;
    const gained = [...new Set([...out.gained, ...last.gained])], a = absorb(d, last.save); settled();
    const grew = !first && out.theirs && a.up && a.level > Math.max(lv(snap), lv(out.theirs));
    swap({ gen, base: out.save, last: out.wrote ? sent.id : out.mark, sents: [], up: [...new Set([...up, ...sentUp])], open, seq, seen: { ...Object.fromEntries(Object.entries(c.seen).filter(([k]) => index[k])), ...sent.own }, pre: undefined, twin: undefined, peak: undefined, want: undefined, at: Date.now() });
    await tidyUp(uid, out.trash, out.drop).catch(() => {});   // 刪不掉就下次再刪，不影響同步結果
    return { type: 'ok', changed: a.changed || got > 0, got, gained: first ? [] : gained, level: grew ? a.level : 0 };
  }
  // 自己丟掉的馬上刪；別台丟掉的等一天還在才幫忙刪，免得每台都刪一次浪費額度
  async function tidyUp(uid, trash, drop) {
    const c = link(); if (!c || c.uid !== uid) return;
    const gone = new Set((c.gone || []).filter(k => k in trash));
    for (const id in trash) if (!gone.has(id) && (c.sweep || drop.includes(id) || Date.now() - trash[id] > 864e5)) { await net(backend.dropChunk(uid, id)); gone.add(id); }
    if (c.sweep) {   // 清除全部之後，把沒登記到的零星批次也找出來刪掉；只刪比現在世代更舊的
      if ((await net(backend.getProgress(uid)))?.gen === c.gen) await net(backend.sweep(uid, d => typeof d?.gen === 'string' && d.gen < c.gen));
    }
    if (link() === c) { c.gone = [...gone]; delete c.sweep; save(true); }
  }

  let job = null;
  // 進度與連結狀態先換好（同一次存檔），再清牌譜；正在跑的同步發現狀態換了會自己停下來
  async function empty(keepDevice, next) {
    wipe(keepDevice); if (next) set(next); else save(true);
    if (job) await Promise.race([job.p.catch(() => {}), new Promise(r => setTimeout(r, 5000))]);
    await clearHands(); const c = link(); if (c?.purge) { set({ ...c, purge: undefined }); }
  }
  return {
    link,
    /** 把這台現有的進度連到帳號（第一次同步時合併） */
    join(uid, name) { return set(fresh(uid, name)); },
    /** 換成另一個帳號：先清掉這台上一個人的紀錄 */
    switchTo(uid, name) { return empty(true, fresh(uid, name, { purge: true })); },
    /** 清除全部。cloudToo：雲端的麻將紀錄一起清（下次同步時）；否則只清這台，並且不再連著帳號 */
    erase(cloudToo) { const c = link(); return empty(false, cloudToo && c ? fresh(c.uid, c.name, { purge: true, reset: newId(c.gen || c.was), was: c.gen || c.was }) : null); },
    /** 讀了備份：分不清哪些已經在雲端，下次同步改取較大值 */
    mixed() { const c = link(); if (c) set({ ...c, peak: true, sents: [] }); },
    /** 連著帳號時讀備份：和現在的合在一起。合併與「改取較大值」要同一步完成，正在路上的同步才不會把備份當成新打的再加一次 */
    restore(text) { return importAll(text, (d, x) => { absorb(d, merge(null, tidy(portable(x)), portable(d), { peak: true }).save); settled(); this.mixed(); }); },
    /** 這台還有沒上傳的東西嗎 */
    async pending() { const c = link(); if (!c) return { any: false, hands: 0 }; const up = new Set(c.up), n = (await handIds()).filter(i => !up.has(i)).length, base = tidy(c.base); return { any: n > 0 || !same(merge(base, portable(data()), base).save, base), hands: n }; },
    async sync(uid) {
      while (job && job.uid !== uid) await job.p.catch(() => {});
      if (job) return job.p;
      const p = (async () => { for (let i = 0; ; i++) try { return await run(uid); } catch (e) { if (e?.message !== 'again' || i > 3) throw e; } })().finally(() => { job = null; });
      job = { uid, p }; return p;
    },
  };
}
