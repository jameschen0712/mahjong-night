#!/usr/bin/env python3
"""分析 WAV：峰值、近似 LUFS（K 加權＋閘門）、靜音、頻譜重心、高頻比例、調內音能量。用法：audio_check.py [資料夾] [--plot]"""
import glob, os, sys, wave
import numpy as np
from scipy import signal

d = next((a for a in sys.argv[1:] if not a.startswith('-')), '/tmp/audio')
SCALES = dict(title=[9,11,0,2,4,5,7,8], yard=[5,7,9,10,0,2,4,6,1,11], market=[7,9,11,0,2,4,6,8,1], temple=[2,4,7,9,11], train=[4,6,7,9,11,0,2], tower=[3,5,7,8,10,0,2,1,4,11,6,9], boss=[0,2,3,5,7,8,10,11,1], drill=[10,0,2,3,5,7,9])
NAMES = 'C Db D Eb E F Gb G Ab A Bb B'.split()

def load(f):
    with wave.open(f) as w: return np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, 2).astype(float) / 32767, w.getframerate()
def lufs(x, sr):
    # ITU-R BS.1770 K 加權係數（48k），先重取樣
    y = signal.resample_poly(x, 160, 147, axis=0) if sr == 44100 else x
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], y, axis=0)
    y = signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0)
    n, h = 19200, 4800
    if len(y) < n: return -99, 0
    p = np.array([np.sum(np.mean(y[i:i + n] ** 2, axis=0)) for i in range(0, len(y) - n + 1, h)])
    L = -0.691 + 10 * np.log10(p + 1e-12); g = p[L > -70]
    if not len(g): return -99, -99
    r = -0.691 + 10 * np.log10(g.mean()) - 10; g = p[(L > -70) & (L > r)]
    return -0.691 + 10 * np.log10(g.mean()), L.max()
print(f'{"name":16}{"peak dB":>8}{"LUFS":>7}{"maxM":>7}{"sil s":>6}{"centr":>7}{">6k %":>7}{"dur":>6}  extra')
for f in sorted(glob.glob(d + '/*.wav')):
    n = os.path.basename(f)[:-4]; x, sr = load(f); m = x.mean(1)
    pk = 20 * np.log10(np.abs(x).max() + 1e-9); I, M = lufs(x, sr)
    e = np.sqrt(np.convolve(m ** 2, np.ones(882) / 882, 'same')); on = np.where(e > 10 ** (-55 / 20))[0]
    dur = (on[-1] - on[0]) / sr if len(on) else 0
    q = e < 10 ** (-50 / 20); run = best = 0
    for v in q[::441]: run = run + 1 if v else 0; best = max(best, run)
    F, P = signal.welch(m, sr, nperseg=8192); cen = (F * P).sum() / P.sum(); hi = 100 * P[F > 6000].sum() / P.sum(); ex = ''
    if n.startswith('music_'):
        f2, _, Z = signal.stft(m, sr, nperseg=16384, noverlap=8192); A = np.abs(Z) ** 2; ch = np.zeros(12)
        for k, fr in enumerate(f2):
            if 110 < fr < 1600: t = 69 + 12 * np.log2(fr / 440); ch[round(t) % 12] += np.minimum(A[k], np.percentile(A[k], 95)).sum() if abs(t - round(t)) < .3 else 0
        ch /= ch.sum(); s = SCALES[n[6:]]; ex = 'in-scale %.0f%%  top %s' % (100 * ch[s].sum(), ' '.join(NAMES[i] for i in np.argsort(-ch)[:5]))
        seg = [20 * np.log10(np.sqrt(np.mean(m[i:i + sr * 5] ** 2)) + 1e-9) for i in range(0, len(m) - sr * 5 + 1, sr * 5)]; ex += '  5s range %.1f dB' % (max(seg) - min(seg))
    print(f'{n:16}{pk:8.1f}{I:7.1f}{M:7.1f}{best * .01 if n[0] in "mt" else 0:6.1f}{cen:7.0f}{hi:7.1f}{dur:6.2f}  {ex}')
    if '--plot' in sys.argv:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        os.makedirs(d + '/png', exist_ok=True); fig, a = plt.subplots(2, 1, figsize=(12, 6), height_ratios=[1, 3])
        T = min(len(m), sr * (20 if n[0] in 'mts' and not n.startswith('sfx') else 3)); a[0].plot(m[:T:8], lw=.4); a[0].set_ylim(-1, 1)
        a[1].specgram(m[:T] + 1e-7, NFFT=2048, Fs=sr, noverlap=1024, vmin=-130, vmax=-40); a[1].set_ylim(0, 12000); a[0].set_title(n); fig.savefig(f'{d}/png/{n}.png', dpi=60); plt.close(fig)
