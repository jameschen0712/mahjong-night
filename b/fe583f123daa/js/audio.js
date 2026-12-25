// 《聽牌夜》聲音引擎：音效＋配樂，全部即時合成。
// 用法：sfx(name,{pan,gain,pitch})、music(id|null)、tension(0..1)、setVolumes({music,sfx})。
// 解鎖、切出去再回來、失敗重試全部在這個檔案處理（見「前景與背景」），別的檔案不要再聽 visibilitychange 來管聲音。
// 沒有 AudioContext 或任何環節失敗時一律安靜略過，不丟錯。
import { bake, keyOf, zone, isDrum, PLAY, rng } from './audio-bank.js';
import { SONGS, compile } from './audio-songs.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(+x) ? +x : a));
const semi = s => 2 ** (s / 12);
const PENTA = [0, 2, 4, 7, 9];
const penta = n => 12 * Math.floor(n / 5) + PENTA[((n % 5) + 5) % 5];
const LOOKAHEAD = 0.6, TICK = 180, MAX_MUSIC = 56, MAX_SFX = 48;
export const MUSIC_IDS = Object.keys(SONGS);

/* 音效配方：回傳圖層 [音色, 音高(midi；打擊為半音位移), 音量, 時間, 長度?, 左右?]
   r 亂數、p 音高參數、k 目前配樂的主音（讓旋律性音效與配樂同調） */
const seq = (inst, notes, g, step, t0 = 0, len = 0.5) => notes.map((m, i) => [inst, m, g, t0 + i * step, len]);
const any = (r, n, k) => n + Math.floor(r() * k);
const SFX = {
  shuffle: r => [['wash', r() * 2 - 1, 0.75, 0]],
  build: r => Array.from({ length: 9 }, (_, i) => [any(r, 'c', 6), -3 + r() * 1.5, 0.24 + (i === 8 ? 0.2 : r() * 0.06), i * 0.052 + r() * 0.004, 0, (i - 4) * 0.1]).concat([['h0', 7, 0.16, 0.42]]),
  deal: r => Array.from({ length: 12 }, (_, i) => [any(r, i % 3 ? 'c' : 'rub', i % 3 ? 6 : 3), -2 + r() * 2.5, i % 3 ? 0.22 + r() * 0.08 : 0.16, i * 0.055 + r() * 0.012, 0, ((i / 3 | 0) - 1.5) * 0.3]),
  dice: r => [['dice', r() * 2 - 1, 0.5, 0]],
  draw: r => [[any(r, 'rub', 3), r() * 2 - 1, 0.3, 0]],
  discard: r => [[any(r, 'd', 5), r() * 2.4 - 1.2, 1.15, 0]],
  sort: r => [0, 1, 2, 3].map(i => [any(r, 'c', 6), -2 + r() * 3, 0.24 + r() * 0.1, i * 0.045 + r() * 0.01, 0, (i - 1.5) * 0.15]),
  chi: (r, k) => [[any(r, 'c', 6), -2, 0.35, 0], [any(r, 'd', 5), 0, 0.72, 0.075], [any(r, 'c', 6), 0, 0.28, 0.12], ...seq('mar', [k + 67, k + 74], 0.26, 0.07, 0.08)],
  pong: (r, k) => [[any(r, 'd', 5), -1, 0.62, 0], [any(r, 'h', 2), 1, 0.72, 0.085], [any(r, 'c', 6), 0, 0.3, 0.13], ...seq('mar', [k + 60, k + 67, k + 72], 0.28, 0.05, 0.085), ['tom', 0, 0.3, 0.085]],
  kong: (r, k) => [[any(r, 'd', 5), -2, 0.55, 0], [any(r, 'd', 5), -1, 0.6, 0.075], ['h0', -1, 0.82, 0.16], ['taiko', 0, 0.5, 0.16], ['xluo', 0, 0.12, 0.17], ...seq('stac', [k + 48, k + 55, k + 60, k + 67], 0.17, 0, 0.165)],
  flower: (r, k) => [[any(r, 'c', 6), 2, 0.2, 0], ...seq('bell', [k + 79, k + 84, k + 86, k + 91], 0.25, 0.065, 0.02)],
  ron: (r, k) => [['h1', -1, 0.85, 0], ['taiko', -1, 0.5, 0], ['gong', 0, 0.3, 0.02], ...seq('stac', [48, 55, 60, 64, 67].map(x => x + k), 0.17, 0, 0.12), ...seq('zheng', [60, 62, 64, 67, 69, 72, 76, 79].map(x => x + k), 0.24, 0.05, 0.12), ...seq('strs', [60, 64, 67, 72].map(x => x + k), 0.1, 0, 0.5, 0.9), ['xluo', 0, 0.16, 0.5], ['bo', 0, 0.12, 0.5]],
  tsumo: (r, k) => [['rise', 0, 0.22, 0], ['h0', -2, 0.88, 0.5], ['taiko', -2, 0.6, 0.5], ['gong', -1, 0.36, 0.5], ['crash', 0, 0.16, 0.5], ...seq('stac', [36, 48, 55, 60, 64, 67].map(x => x + k), 0.17, 0, 0.5), ...seq('zheng', [55, 60, 62, 64, 67, 69, 72, 74, 76, 79, 84].map(x => x + k), 0.23, 0.045, 0.56), ...seq('strs', [55, 60, 64, 67, 72, 76].map(x => x + k), 0.1, 0, 1.05, 1.3), ...seq('bell', [84, 88, 91].map(x => x + k), 0.17, 0.09, 1.08), ['taiko', 0, 0.42, 0.85], ['taiko', 0, 0.5, 1.03], ['xluo', 1, 0.17, 1.05]],
  lose: (r, k) => [['h1', -4, 0.4, 0], ...seq('ep', [67, 63, 60].map(x => x + k), 0.26, 0.19, 0.06, 0.6), ...seq('ep', [48, 55].map(x => x + k), 0.22, 0, 0.63, 1)],
  exhaust: (r, k) => [['gong', -3, 0.2, 0], ...seq('ep', [67, 62, 60, 55].map(x => x + k), 0.2, 0.17, 0.05, 0.6)],
  turn: (r, k) => seq('mar', [k + 67, k + 72], 0.32, 0.085),
  good: (r, k) => seq('bell', [k + 72, k + 79], 0.24, 0.075),
  // pitch＝連擊數（0,1,2…），沿大調五聲音階往上爬
  combo: (r, k, p) => { const n = Math.min(14, Math.max(0, Math.round(p))); return [['mar', k + 67 + penta(n), 0.42, 0], ['bell', k + 67 + penta(n + 2), 0.27 + n * 0.006, 0.055], ...(n >= 4 ? [['bell', k + 67 + penta(n + 4), 0.13, 0.11]] : [])]; },
  bad: (r, k) => [['h1', -3, 0.16, 0], ...seq('ep', [k + 55, k + 54], 0.26, 0.12, 0, 0.3)],
  star: (r, k) => [...seq('bell', [79, 84, 88].map(x => x + k), 0.24, 0.055), ['xluo', 7, 0.04, 0.02]],
  level: (r, k) => [...seq('bell', [67, 72, 76, 79, 84].map(x => x + k), 0.23, 0.08), ...seq('ep', [60, 64, 67].map(x => x + k), 0.17, 0, 0.32, 0.9), ['taiko', 2, 0.25, 0.32]],
  unlock: (r, k) => [['c1', -4, 0.3, 0], ['c3', 0, 0.32, 0.09], ...seq('bell', [72, 79, 83, 86].map(x => x + k), 0.2, 0.07, 0.16), ...seq('vib', [60, 67].map(x => x + k), 0.2, 0, 0.2)],
  tap: r => [['ui', r() * 0.6 - 0.3, 0.3, 0]],
  open: () => [['swish', 0, 0.14, 0], ['ui', -3, 0.24, 0.03], ['ui', 2, 0.24, 0.085]],
  close: () => [['swish', -4, 0.12, 0], ['ui', 2, 0.22, 0.02], ['ui', -3, 0.22, 0.075]],
  tick: () => [['tick', 0, 0.32, 0]],
  timeup: (r, k) => [...seq('mar', [k + 72, k + 72, k + 65], 0.32, 0.13), ['taiko', 0, 0.35, 0.26]],
  heartbeat: () => [['hb', 0, 0.62, 0]],
  boss: (r, k) => [['taiko', -3, 0.7, 0], ['gong', -4, 0.42, 0], ['taiko', -3, 0.5, 0.42], ['taiko', -3, 0.72, 0.6], ['h0', -4, 0.5, 0.6], ...seq('stac', [36, 43, 48, 51, 55, 60].map(x => x + k), 0.24, 0, 0.6), ...seq('strs', [48, 51, 55, 60].map(x => x + k), 0.09, 0, 0.62, 1.1), ['bo', -3, 0.14, 0.6]],
  reveal: r => [...Array.from({ length: 7 }, (_, i) => [any(r, 'c', 6), -1 + r(), 0.22, i * 0.032, 0, (i - 3) * 0.14]), [any(r, 'd', 5), -1, 0.62, 0.24]],
  tenpai: (r, k) => [['fish', 0, 0.32, 0], ...seq('zheng', [k + 67, k + 74, k + 79], 0.28, 0.06, 0.03), ['strs', k + 67, 0.07, 0.15, 0.55], ['strs', k + 74, 0.07, 0.15, 0.55]],
  coin: r => [0, 1, 2].map(i => ['bell', 93 + [0, 4, 7][i] + r() * 0.3, 0.13 + i * 0.02, i * 0.05 + r() * 0.01]).concat([[any(r, 'c', 6), 4, 0.16, 0]]),
};
export const SFX_IDS = Object.keys(SFX);
const DUCK = { ron: [0.22, 1.7], tsumo: [0.15, 2.5], boss: [0.3, 1.6], lose: [0.45, 1.2], level: [0.5, 1], kong: [0.6, 0.5], tenpai: [0.6, 0.6], unlock: [0.55, 0.8] };
const WET = { ron: 0.35, tsumo: 0.4, boss: 0.4, flower: 0.35, star: 0.35, level: 0.35, unlock: 0.4, tenpai: 0.35, exhaust: 0.4, lose: 0.35, coin: 0.15, good: 0.25, combo: 0.25, kong: 0.2, pong: 0.12, chi: 0.1, discard: 0.05 };

export function createAudio({ context = null, seed = 20240, offline = false } = {}) {
  let ctx = context, G = null, dead = false, timer = null, baking = null;
  let paused = false, away = false, stale = '', sleeping = null, probe = 0, tell = null, told = false, carry = null, room = null;
  let resumedAt = -1e9, builtAt = -1e9, hardAt = -1e9, checkedAt = -1e9, restAt = 0, fails = 0;
  const vol = { music: 0.75, sfx: 1 }, bank = new Map(), R = rng(seed), voices = { m: new Set(), s: new Set() };
  let lastSfx = {};
  let song = null, want = null, tens = 0;
  const wall = () => (globalThis.performance ? performance.now() : Date.now());
  const safe = f => (...a) => { try { return f(...a); } catch (e) { if (globalThis.__AUDIO_DEBUG) throw e; } };
  const curve = v => v ** 1.5;
  const hidden = () => !!globalThis.document?.hidden, silent = () => vol.music <= 0 && vol.sfx <= 0;
  const awake = () => offline || (!paused && !hidden() && !silent());   // 該不該有聲音；不該的時候 AudioContext 與計時器都停
  const live = () => !!G && (offline || (ctx.state === 'running' && !stale));

  /* ---------- 訊號鏈：音樂／音效 → 壓縮 → 軟削波（保證 < -1 dBFS）→ 輸出 ---------- */
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const panner = (p, to) => { if (!ctx.createStereoPanner) return gain(1, to); const n = ctx.createStereoPanner(); n.pan.value = clamp(p, -1, 1); n.connect(to); return n; };
  function init() {
    if (G || dead) return !!G;
    try {
      if (!ctx) { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) { dead = true; return false; } ctx = new C({ latencyHint: 'interactive' }); }
      const shaper = ctx.createWaveShaper(), N = 2049, c = new Float32Array(N);
      for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.26 * Math.tanh((a - 0.6) / 0.26)); }
      shaper.curve = c; shaper.connect(ctx.destination);
      const post = gain(0.8, shaper), comp = ctx.createDynamicsCompressor(); // 抵銷壓縮器內建補償增益
      comp.threshold.value = -4; comp.knee.value = 3; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.14; comp.connect(post);
      const master = gain(1, comp), duck = gain(1, master), mus = gain(curve(vol.music), duck), sfxG = gain(curve(vol.sfx), master);
      const reverb = to => { // 1.4 秒小房間（重建時沿用算好的殘響）
        const v = ctx.createConvolver(); if (room?.sampleRate === ctx.sampleRate) { v.buffer = room; v.connect(to); return v; }
        const n = ctx.sampleRate * 1.4 | 0, b = ctx.createBuffer(2, n, ctx.sampleRate), r = rng(77);
        for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; y += (0.55 * Math.exp(-t * 2.2) + 0.06) * ((r() * 2 - 1) - y); d[i] = t < 0.012 ? 0 : y * Math.exp(-4.6 * t); } }
        v.buffer = room = b; v.connect(to); return v;
      };
      // 配樂與音效各走自己的殘響回送，但共用同一個迴旋器以省 CPU
      const ret = gain(0.9, master), wet = reverb(ret);
      G = { master, duck, mus, sfxG, wetS: gain(1, wet), wetM: gain(1, wet) };
      G.wetS.gain.value = curve(vol.sfx); G.wetM.gain.value = curve(vol.music);
      if (!offline) { const c = ctx; c.onstatechange = safe(() => { if (c === ctx) changed(); }); }
      return true;
    } catch { if (offline) dead = true; else try { ctx?.close()?.catch?.(() => {}); } catch { /* 沒開成 */ } G = ctx = null; return false; }
  }

  /* ---------- 取樣庫：需要時才算，換歌時清掉不用的 ---------- */
  function sample(key) {
    let b = bank.get(key);
    if (!b) { const s = bake(key), ab = ctx.createBuffer(1, s.data.length, s.sr); ab.getChannelData(0).set(s.data); bank.set(key, b = { ab, ls: s.ls, le: s.le }); }
    return b;
  }
  // 分段計算，每段不超過約 7ms，避免卡畫面
  function prepare(keys, done) {
    const q = keys.filter(k => !bank.has(k));
    if (offline) { q.forEach(sample); return done(); }
    const job = baking = {};
    const run = job.run = safe(() => { if (baking !== job) return; if (job.idle = !awake()) return; const t0 = wall(); while (q.length && wall() - t0 < 5) sample(q.pop()); if (q.length) setTimeout(run, 8); else { baking = null; done(); } });
    run();
  }
  const SFX_KEYS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'd0', 'd1', 'd2', 'd3', 'd4', 'h0', 'h1', 'rub0', 'rub1', 'rub2', 'ui', 'tick', 'swish', 'dice', 'wash', 'hb', 'taiko', 'gong', 'xluo', 'bo', 'rise', 'tom', 'fish', 'crash'];

  /* ---------- 單一發聲 ---------- */
  function voice(set, cap, out, inst, m, v, t, dur, cents = 0) {
    if (set.size >= cap) for (const h of set) if (h.end <= t) set.delete(h);
    if (set.size >= cap) { const old = set.values().next().value; old.kill(t); }
    const dr = isDrum(inst), s = sample(keyOf(inst, m)), P = PLAY[inst] || {}, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = s.ab; src.playbackRate.value = semi((dr ? m : m - zone(m)) + cents / 100);
    const c = ctx, full = s.ab.duration / src.playbackRate.value; let end = t + full;
    if (s.le) {
      src.loop = true; src.loopStart = s.ls; src.loopEnd = s.le;
      const a = Math.min(P.a, dur * 0.4);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0, t + dur + P.r); end = t + dur + P.r;
    } else {
      g.gain.setValueAtTime(v, t);
      if (!dr && !P.ring && dur + P.r < full) { g.gain.setValueAtTime(v, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + P.r); end = t + dur + P.r; }
    }
    src.connect(g); g.connect(out); src.start(t); src.stop(end + 0.01);
    const h = { end, kill(at) { set.delete(h); try { const x = Math.max(at, c.currentTime); g.gain.cancelScheduledValues(x); g.gain.setTargetAtTime(0, x, 0.008); src.stop(x + 0.05); } catch { /* 已結束 */ } } };
    set.add(h);
    src.onended = () => { set.delete(h); try { src.disconnect(); g.disconnect(); } catch { /* 已斷開 */ } };
    return end;
  }

  /* ---------- 音效 ---------- */
  const keyShift = () => { const t = song ? song.c.tonic : 0; return t > 6 ? t - 12 : t; };
  // 目前調性下所有音效會用到的取樣（連擊最高到 14 級），先算好才不會在胡牌瞬間卡頓
  function sfxKeys() {
    const S = new Set(SFX_KEYS), r = rng(1), k = keyShift();
    for (const n in SFX) for (let p = 0; p < (n === 'combo' ? 15 : 1); p++) for (const x of SFX[n](r, k, p)) S.add(keyOf(x[0], x[1]));
    return S;
  }
  function sfx(name, o = {}) {
    const f = SFX[name]; if (!f || vol.sfx <= 0 || !awake() || !(offline ? init() : G)) return;
    if (!live() && (stale || wall() - resumedAt > 400)) return; // 未啟動時丟棄，不要累積到之後一起爆出來
    const now = o.at ?? ctx.currentTime + 0.004;
    if (now - (lastSfx[name] ?? -1) < 0.022) return; lastSfx[name] = now;
    const k = keyShift(), p = clamp(o.pitch ?? 0, -24, 24), sh = name === 'combo' ? 0 : p;
    const g = gain(clamp(o.gain ?? 1, 0, 2), null), pn = panner(o.pan ?? 0, G.sfxG); g.connect(pn);
    const w = gain(WET[name] || 0.03, G.wetS); pn.connect(w);
    let end = now; const subs = {};
    for (const [inst, m, v, dt, len, lp] of f(R, k, p)) {
      let out = g; if (lp) out = subs[lp] ||= panner(lp, g);
      end = Math.max(end, voice(voices.s, MAX_SFX, out, inst, m + sh, v * (0.94 + R() * 0.12), now + dt, len || 0.5));
    }
    if (!offline) setTimeout(() => { try { for (const n of [g, pn, w, ...Object.values(subs)]) n.disconnect(); } catch { /* 無妨 */ } }, (end - ctx.currentTime + 0.3) * 1000);
    const D = DUCK[name];
    if (D) { const a = G.duck.gain; a.cancelScheduledValues(now); a.setTargetAtTime(D[0], now, 0.03); a.setTargetAtTime(1, now + D[1], 0.45); }
  }

  /* ---------- 配樂 ---------- */
  function makeSong(id) {
    const c = compile(id), bus = gain(c.gain * TRIM[id], G.mus), wetBus = gain(c.gain * TRIM[id], G.wetM), strips = {}, extra = [];
    let into = bus;
    if (c.radio) { // 老收音機：窄頻
      const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 150; lp.type = 'lowpass'; lp.frequency.value = 3600; hp.connect(lp); lp.connect(bus); into = hp; extra.push(hp, lp);
    }
    const strip = (ch, L) => { if (strips[ch]) return strips[ch]; const p = panner(L.pan || 0, into), g = gain(1, p); if (L.rv) { const s = gain(L.rv, wetBus); p.connect(s); extra.push(s); } extra.push(g, p); return strips[ch] = g; };
    return { id, c, bus, wetBus, strip, extra, step: 0, beatT: 0, R: rng(id.length * 131 + 7), started: false };
  }
  const warp = (x, s) => x < 0.5 ? x * 2 * s : s + (x - 0.5) * 2 * (1 - s);
  function pump(until) {
    const S = song; if (!S || !S.started) return;
    const { c } = S, now = offline ? 0 : ctx.currentTime;
    if (!offline && S.beatT < now - 1) { S.beatT = now + 0.06; S.step -= S.step % 4; } // 落後太多就重新對齊，不補播
    for (let guard = 0; guard < 4000; guard++) {
      const q = S.step % 4, bd = 60 / (c.bpm * (1 + 0.045 * tens)), t = S.beatT + warp(q / 4, c.swing) * bd;
      if (t > until) break;
      if (t >= now - 0.02) {
        for (const e of c.steps[S.step % c.steps.length]) {
          const L = c.lay[e.ch], h = L.k === 'dr' ? 0.35 : L.k === 'hit' ? 0 : 1;
          const at = Math.max(now, t + e.off + (S.R() - 0.5) * 2 * h * c.human / 1000);
          voice(voices.m, MAX_MUSIC, S.strip(e.ch, L), e.i, e.m, e.v * (0.95 + S.R() * 0.1), at, e.d * bd / 4, (S.R() - 0.5) * 2 * (isDrum(e.i) ? 0 : c.cents));
        }
        if (tens > 0.04) tensionLayer(S, S.step, t, bd);
      }
      S.step++; if (q === 3) S.beatT += bd;
    }
  }
  // 緊張層：主音低脈衝 → 細密滴答 → 主音與五音的弦樂顫音，全在調內
  function tensionLayer(S, step, t, bd) {
    const spb = S.c.beats * 4, x = step % spb, lo = 33 + ((S.c.tonic - 9 + 12) % 12), L = { pan: 0, rv: 0.2 }, put = (i, m, v, d) => voice(voices.m, MAX_MUSIC, S.strip('t_' + i, L), i, m, v, t, d);
    if (x % 4 === 0) put('hb', 0, 0.3 * tens, 0);
    if (x % 2 === 0) put('sbass', lo, 0.2 * tens * (x % 4 ? 0.7 : 1), bd * 0.35);
    if (tens > 0.35) put('tick', 3, 0.05 * tens * (x % 4 ? 0.55 : 1), 0);
    if (tens > 0.6) put('stac', lo + 36 + (Math.floor(step / spb) % 2 ? 7 : 0), 0.075 * tens * (x % 2 ? 0.7 : 1), 0);
  }
  const loop = safe(() => { if (!live() || !awake() || vol.music <= 0) return; pump(ctx.currentTime + LOOKAHEAD); });
  function kick() {
    if (offline) return;
    const need = song && song.started && live() && awake() && vol.music > 0;
    if (need && !timer) timer = setInterval(loop, TICK);
    if (!need && timer) { clearInterval(timer); timer = null; }
    if (need) loop();
  }
  function dropSong(S, fade) {
    const c = ctx, t = c.currentTime;
    for (const b of [S.bus, S.wetBus]) { b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(0, t, fade / 4); }
    const vs = [...voices.m]; voices.m.clear();
    setTimeout(() => { for (const v of vs) v.kill(c.currentTime); setTimeout(() => { try { for (const n of [S.bus, S.wetBus, ...S.extra]) n.disconnect(); } catch { /* 無妨 */ } }, 200); }, fade * 1000);
  }
  function startWanted() {
    if (!G || !(live() || offline)) return;
    if (song && song.id === want) return;
    if (song) { dropSong(song, 0.9); song = null; }
    baking = null; const id = want; if (!id || vol.music <= 0) return kick();
    const S = song = makeSong(id); if (carry?.id === id) S.step = carry.step; carry = null;   // 重建後從原本那一小節接著放
    const keep = new Set([...S.c.keys, ...sfxKeys()]);
    for (const k of [...bank.keys()]) if (!keep.has(k)) bank.delete(k);
    prepare(S.c.keys, () => { if (song !== S) return; S.started = true; S.beatT = offline ? 0.05 : ctx.currentTime + 0.12; if (offline) return; kick(); warm(); });
  }
  function warm() { if (!offline && live() && !(song && !song.started)) prepare([...sfxKeys()], () => {}); }

  /* ---------- 對外介面 ---------- */
  // ───── 前景與背景（整個遊戲只有這裡管聲音的停與開） ─────
  // 1. iPhone 回前景常常「狀態是 running、其實沒聲音」，叫醒沒用，要關掉整個重建。
  // 2. 建立與重建只能在 touchend／click 裡做；pointerdown 不算解鎖手勢，在那裡建的會是靜音的。
  // 3. suspend 是非同步的，切走又馬上回來時可能比 resume 晚生效，要等它做完。
  // 4. 新的 AudioContext 時鐘從 0 開始，跟舊時鐘有關的紀錄全部跟著清掉。
  const IOS = !offline && typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && !!globalThis.document && 'ontouchend' in document;
  // stale：'back' 切出去過（iPhone，一定要重建）、'dead' 時鐘不走或被關掉。提示在確定有聲音之後才收
  const note = () => { const on = !!stale && !silent() && fails < 3; if (on !== told) { told = on; try { tell?.(on); } catch { /* 畫面的事不影響聲音 */ } } };
  const mark = why => { stale = why; kick(); note(); };
  const begin = safe(() => { if (!awake()) return rest(); if (stale) return; startWanted(); kick(); if (baking?.idle) baking.run(); else if (!baking) warm(); });
  function blip() { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } // iOS 需要手勢內真的播過一次
  function rest() {
    if (timer) { clearInterval(timer); timer = null; } clearTimeout(probe); probe = 0;
    if (!ctx || offline || ctx.state === 'closed') return;
    // 就算現在不是 running 也要送：前一個 resume 可能還在路上
    const p = Promise.race([Promise.resolve(ctx.suspend()).catch(() => {}), new Promise(ok => setTimeout(ok, 1500))]); sleeping = p; p.then(() => { if (sleeping === p) sleeping = null; });
  }
  function wake() {
    if (!ctx || offline || !awake() || stale) return;
    const c = ctx, up = safe(() => { if (c !== ctx || !awake() || stale || c.state === 'closed') return; if (c.state === 'running') return begin(); resumedAt = wall(); c.resume()?.then?.(() => { if (c === ctx) begin(); }, () => {}); });
    if (sleeping) sleeping.then(up); else up();   // 手勢裡要當場呼叫，不能繞一圈
  }
  function failed() { fails++; stale = 'dead'; if (fails >= 3) restAt = wall() + Math.min(120000, 8000 * 2 ** (fails - 3)); kick(); note(); } // 永遠起不來的環境：越隔越久才再試
  // 看時鐘有沒有真的在走；沒有就標記，下一次點擊重建
  function check() {
    const c = ctx, t = c.currentTime; clearTimeout(probe); checkedAt = wall();
    probe = setTimeout(safe(() => {
      probe = 0; if (c !== ctx || !awake() || stale === 'back') return;
      if (c.state !== 'running' || c.currentTime === t) return failed();
      fails = restAt = 0; stale = ''; note(); begin();
    }), 900);
  }
  function changed() {
    const st = ctx.state;
    if (st === 'running') { if (!awake()) rest(); else if (stale === 'dead') check(); else begin(); }
    else if (st === 'interrupted') { if (IOS) { if (hidden()) away = true; else mark('back'); } }   // 來電、Siri 視同切出去過
    else if (st === 'closed') mark('dead');
    else if (awake() && !stale) check();
  }
  function rebuild() {
    const old = ctx; if (song) carry = { id: song.id, step: song.step - song.step % (song.c.beats * 4) };
    if (timer) { clearInterval(timer); timer = null; }
    ctx = G = song = baking = sleeping = null; stale = ''; voices.m.clear(); voices.s.clear(); lastSfx = {};
    if (old) { old.onstatechange = null; try { if (old.state !== 'closed') old.close()?.catch?.(() => {}); } catch { /* 已經關了 */ } }
    if (!init()) { if (!dead) failed(); return; }
    builtAt = wall(); blip(); wake(); check();
  }
  // 只接 touchend／click／keydown（非 iPhone 再加 mousedown）
  function gesture() {
    if (dead) return; hardAt = wall();
    if (!awake()) return;
    if (!ctx || stale || ctx.state === 'closed') { if (wall() >= restAt) rebuild(); return; }
    if (ctx.state === 'running') { if (!probe && wall() - checkedAt > 5000) check(); return; }
    if (IOS && ctx.state === 'interrupted') return rebuild();
    blip(); wake(); if (!probe && wall() - builtAt > 600) check();   // 同一下的 touchend 與 click 不重複計算
  }
  function unlock(e) {
    if (offline) { init(); return; }
    if (e?.type === 'pointerdown' && e.pointerType !== 'mouse') return;
    try { if (!ctx && navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* 僅 iOS 17+ */ }
    gesture();
  }
  function back() {
    if (!ctx || hidden()) return;
    if (away) { away = false; fails = restAt = 0; if (IOS) mark('back'); }
    if (!stale && awake()) { wake(); check(); }
  }
  function suspend() { paused = true; rest(); }
  function resume() { paused = false; wake(); }
  function music(id) { want = id && SONGS[id] ? id : null; if (G) startWanted(); }
  function setVolumes(v = {}) {
    for (const k of ['music', 'sfx']) if (v[k] !== undefined && v[k] !== null) vol[k] = clamp(v[k], 0, 1);
    if (!G) return; const t = ctx.currentTime;
    for (const [n, k] of [[G.mus, 'music'], [G.wetM, 'music'], [G.sfxG, 'sfx'], [G.wetS, 'sfx']]) n.gain.setTargetAtTime(curve(vol[k]), t, 0.03);
    if (offline) { if (vol.music > 0 && !song) startWanted(); }
  }
  // 全部靜音就讓引擎睡著；重新打開時若需要重建，只有正在點擊的當下可以做，否則顯示提示等下一次點擊
  function volumes(v) {
    setVolumes(v); if (offline) return;
    if (silent()) rest(); else if (ctx && !stale) wake(); else if (wall() - hardAt < 100 && wall() >= restAt) rebuild();
    note();
  }
  const api = { unlock, sfx, music, tension: x => { tens = clamp(x, 0, 1); }, setVolumes: volumes, suspend, resume, onNeedTap: f => { tell = f; if (told) f(true); } };
  for (const k in api) api[k] = safe(api[k]);
  if (!offline && globalThis.document?.addEventListener) {
    for (const e of ['touchend', 'click', 'keydown', ...(IOS ? [] : ['mousedown'])]) document.addEventListener(e, api.unlock, { capture: true, passive: true });
    const hide = safe(() => { if (ctx) { away = true; rest(); } }), show = safe(back);
    document.addEventListener('visibilitychange', () => (document.hidden ? hide() : show()));
    globalThis.addEventListener?.('pagehide', hide); globalThis.addEventListener?.('pageshow', show);
  }
  // 測試與離線渲染用
  api._pump = until => pump(until);
  api._ctx = () => ctx;
  api._stats = () => ({ stale, tip: told, fails, t: ctx && ctx.currentTime, ios: IOS, baking: !!baking, state: ctx && ctx.state, music: voices.m.size, sfx: voices.s.size, bank: bank.size, mb: +([...bank.values()].reduce((n, b) => n + b.ab.length * 4, 0) / 1048576).toFixed(1), song: song && song.id, step: song && song.step, timer: !!timer, dead });
  return api;
}
// 各曲響度校正（由 tools/audio_check.py 量測後填入）
const TRIM = { title: 0.75, yard: 0.91, market: 1.08, temple: 1.15, train: 0.98, tower: 0.84, boss: 0.94, drill: 1.05 };

const main = createAudio();
export const { unlock, sfx, music, tension, setVolumes, suspend, resume, onNeedTap, _stats, _ctx } = main;
