#!/usr/bin/env python3
"""用 Chromium 的 OfflineAudioContext 渲染音效與配樂成 WAV。用法：audio_render.py [輸出資料夾] [名稱...]"""
import base64, functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/audio'
only = set(sys.argv[2:])
os.makedirs(out, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

JS = '''async ({kind, id, sec, opt}) => {
  globalThis.__AUDIO_DEBUG = true;
  const A = await import('/js/audio.js'), sr = 44100;
  const c = new OfflineAudioContext(2, sr * sec, sr), a = A.createAudio({context: c, offline: true, seed: opt.seed || 5});
  a.unlock(); a.setVolumes({music: 1, sfx: 1}); a.tension(opt.tension || 0);
  if (kind === 'music') { a.music(id); a._pump(sec); if (opt.over) for (let t = 1; t < sec - 3; t += .5) a.sfx(['discard','ron','tsumo','boss','kong'][(t * 2 | 0) % 5], {at: t}); }
  else (opt.pitches || [0]).forEach((p, i) => a.sfx(id, {at: .05 + i * (opt.gap || 0), pitch: p}));
  const b = await c.startRendering(), L = b.getChannelData(0), Rr = b.getChannelData(1), o = new Int16Array(L.length * 2);
  let nan = 0, pk = 0;
  for (let i = 0; i < L.length; i++) for (const [ch, x] of [[0, L[i]], [1, Rr[i]]]) { if (!Number.isFinite(x)) nan++; pk = Math.max(pk, Math.abs(x)); o[i * 2 + ch] = Math.round(Math.max(-1, Math.min(1, x)) * 32767); }
  const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return {nan, pk, b64: btoa(s)};
}'''
import wave
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); pg.goto(f'http://127.0.0.1:{srv.server_port}/docs/')
    ids = pg.evaluate("import('/js/audio.js').then(A => [A.MUSIC_IDS, A.SFX_IDS])")
    jobs = [('music', m, 60, {}, 'music_' + m) for m in ids[0]] + [('music', 'title', 30, {'tension': 1}, 'tension_title'), ('music', 'boss', 30, {'tension': 1}, 'tension_boss'), ('music', 'boss', 30, {'tension': 1, 'over': 1}, 'stress_boss')]
    jobs += [('sfx', s, 4, {}, 'sfx_' + s) for s in ids[1]] + [('sfx', 'combo', 6, {'pitches': list(range(12)), 'gap': .4}, 'run_combo'), ('sfx', 'discard', 6, {'pitches': [0] * 10, 'gap': .5}, 'run_discard')]
    for kind, i, sec, opt, name in jobs:
        if only and name not in only and i not in only: continue
        r = pg.evaluate(JS, dict(kind=kind, id=i, sec=sec, opt=opt))
        with wave.open(f'{out}/{name}.wav', 'wb') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes(base64.b64decode(r['b64']))
        print(name, 'nan', r['nan'], 'peak %.3f' % r['pk'], flush=True)
    b.close()
srv.shutdown()
