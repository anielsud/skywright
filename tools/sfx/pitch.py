#!/usr/bin/env python3
"""How fast an engine turns in a recording, moment by moment (dev tool; tools/sfx/engines.py uses it too).
  pitch.py FILE --lo 20 --hi 200 [--from S --to S] [--harm 8] [--png OUT.png]
Follows the pulse rate between lo and hi Hz: at each moment how well a comb of its harmonics fits, then the smoothest good path through time (Viterbi).
Prints it every half second with the level; the picture is the spectrum up to 8 x hi with the path drawn on it."""
import subprocess, argparse, numpy as np
SR = 24000
def load(f, s=0, e=None, sr=SR):
    a = ['ffmpeg', '-v', 'error', '-ss', str(s)] + (['-t', str(e - s)] if e else []) + ['-i', str(f), '-ac', '1', '-ar', str(sr), '-af', 'highpass=f=15', '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, np.float32).astype(np.float64)
def spectrum(x, sr, win, hop):
    n = 1 << int(np.ceil(np.log2(win * 2))); w = np.hanning(win); k = max(1, (len(x) - win) // hop)
    return np.stack([np.abs(np.fft.rfft(x[i * hop:i * hop + win] * w, n)) for i in range(k)]), sr / n
def follow(x, sr, lo, hi, harm=8, hop=0.02, win=None, smooth=60):
    """-> times, Hz. smooth: how dear a change of pitch is"""
    w = int(sr * (win or min(0.25, 8 / lo))); h = int(sr * hop); S, df = spectrum(x, sr, w, h); L = np.log(S + S.mean() * 0.02)
    k = int(60 / df) + 1; pad = np.pad(L, ((0, 0), (k, k)), mode='edge'); c = np.cumsum(pad, 1); L = L - (c[:, 2 * k:] - c[:, :-2 * k])[:, :L.shape[1]] / (2 * k)   # (against what is round it)
    f = np.exp(np.arange(np.log(lo), np.log(hi), 0.004)); score = np.zeros((len(L), len(f)))
    for m in range(1, harm + 1):
        i = f * m / df; a = np.clip(i.astype(int), 0, L.shape[1] - 2); u = np.clip(i - a, 0, 1); score += (L[:, a] * (1 - u) + L[:, a + 1] * u) / harm ** 0.5 * (1 if m > 1 else 0.7)
        j = f * (m - 0.5) / df; a = np.clip(j.astype(int), 0, L.shape[1] - 2); score -= 0.5 * L[:, a] / harm ** 0.5   # (nothing half way between, or it's an octave too high)
    R = 12; T = score[0].copy(); back = np.zeros(score.shape, int); cost = smooth * 0.004 * np.abs(np.arange(-R, R + 1))
    for t in range(1, len(score)):
        P = np.pad(T, R, constant_values=-1e9); W = np.lib.stride_tricks.sliding_window_view(P, 2 * R + 1) - cost; b = W.argmax(1); back[t] = b - R; T = W[np.arange(len(f)), b] + score[t]
    p = np.zeros(len(score), int); p[-1] = T.argmax()
    for t in range(len(score) - 1, 0, -1): p[t - 1] = np.clip(p[t] + back[t, p[t]], 0, len(f) - 1)
    return (np.arange(len(score)) * h + w / 2) / sr, f[p], score[np.arange(len(p)), p]
def picture(x, sr, top, out, path=None, width=1500, height=520):
    from PIL import Image
    S, df = spectrum(x, sr, int(sr * 0.12), max(1, len(x) // width)); M = 20 * np.log10(S[:, :int(top / df)] + 1e-6).T; M -= np.median(M, 1, keepdims=True) * 0.6; a, b = np.percentile(M, [20, 99.7]); G = (np.clip((M - a) / (b - a), 0, 1) * 255).astype(np.uint8)
    im = Image.fromarray(G[::-1]).resize((width, height)).convert('RGB'); q = im.load()
    if path is not None:
        t, f = path
        for i in range(0, width, 1):
            y = height - 1 - int(np.interp(i / width * len(x) / sr, t, f) / top * height)
            if 0 <= y < height: q[i, y] = (255, 60, 60)
    im.save(out)
if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('f'); p.add_argument('--lo', type=float, default=20); p.add_argument('--hi', type=float, default=200); p.add_argument('--from', dest='a', type=float, default=0); p.add_argument('--to', type=float); p.add_argument('--harm', type=int, default=8); p.add_argument('--png'); p.add_argument('--quiet', action='store_true'); o = p.parse_args()
    x = load(o.f, o.a, o.to); t, f, s = follow(x, SR, o.lo, o.hi, o.harm)
    if o.png: picture(x, SR, o.hi * 8, o.png, (t, f))
    if not o.quiet:
        for i in range(0, len(t), 25): q = x[int((t[i] - 0.05) * SR):int((t[i] + 0.05) * SR)]; print(f'{o.a + t[i]:6.1f}s {f[i]:6.1f} Hz  {10 * np.log10(np.mean(q ** 2) + 1e-12):6.1f} dB  fit {s[i]:.1f}')
