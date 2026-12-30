#!/usr/bin/env python3
"""Engine loops that can be played in step (dev tool): tools/sfx/engines.json -> assets/sfx/eng_*.ogg and their pulse rates in index.json.
  engines.py [VOICE ...] [--wav DIR]     (--wav: only write WAV files there, to look at or listen to)
A voice is a few pieces of a recording (or of several) of one engine at different revs. Of each piece:
  its pulse rate is followed (pitch.py) and the piece is stretched moment by moment till that is steady: a slow run-up gives loops at any revs
  its loudness is evened out
  it is cut to a whole number of engine cycles (`pulses` of what is followed make one cycle), its end faded into its beginning where the two fit best
  it is turned round till its cycle starts where the voice's piece before it starts its own
So the speaker (kern/speaker.cpp) can run them all from the same moment, each at (revs wanted / its own), and fade from one to the next with the pulses of both on top of each other.
Lengths are multiples of 160 samples: whole at 44.1 kHz too, or they would drift apart there."""
import sys, json, argparse, pathlib, subprocess, numpy as np
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent)); import pitch; from level import match_loudness, ff, WEIGHT
ROOT = pathlib.Path(__file__).resolve().parents[2]; CACHE = pathlib.Path.home() / '.cache/skywright/sfx'; SR = 48000
def ease(v, n): k = np.hanning(n | 1); k /= k.sum(); return np.convolve(np.pad(v, n // 2 if n % 2 else (n | 1) // 2, mode='edge'), k, 'valid')[:len(v)]
def refine(x, sr, t, f, harm=6):
    """the path again, finer: the phase of the strongest harmonics from one moment to the next"""
    h = t[1] - t[0]; out = f.copy(); w = int(sr * min(0.2, 10 / f.min())); win = np.hanning(w); half = int(h * sr / 2)
    for i in range(len(t)):
        c = int(t[i] * sr); a, b = c - half - w // 2, c + half - w // 2
        if a < 0 or b + w > len(x): continue
        n = np.arange(w) / sr; s = wt = 0
        for m in range(1, harm + 1):
            e = np.exp(-2j * np.pi * f[i] * m * n) * win; A, B = (x[a:a + w] * e).sum(), (x[b:b + w] * e).sum(); d = np.angle(B * np.conj(A) * np.exp(-2j * np.pi * f[i] * m * (b - a) / sr)); g = np.abs(A) * np.abs(B); s += g * d / (2 * np.pi * m * (b - a) / sr); wt += g
        out[i] = f[i] + np.clip(s / (wt + 1e-12), -0.02 * f[i], 0.02 * f[i])
    return out
def warp(x, F, i0, i1, hz):
    """x played so that a cycle rate of F(t) becomes hz, from sample i0 to i1"""
    ph = np.cumsum(F) / SR; p = np.arange(ph[i0], ph[i1], hz / SR); at = np.interp(p, ph, np.arange(len(x))); k = np.clip(at.astype(int), 1, len(x) - 3); u = at - k; a, b, d, g = x[k - 1], x[k], x[k + 1], x[k + 2]
    return ((((0.5 * (g - a) + 1.5 * (b - d)) * u + a - 2.5 * b + 2 * d - 0.5 * g) * u + 0.5 * (d - a)) * u + b)
PATH = {}
def path(c):
    """how fast it turns all through the stretch of the recording that is looked at (`look`): a short piece alone would lose its place"""
    k = (c['id'], *c['look'], c['lo'], c['hi'], c.get('harm', 8))
    if k not in PATH: y = pitch.load(CACHE / f"{c['id']}.ogg", *c['look'], pitch.SR); t, f, _ = pitch.follow(y, pitch.SR, c['lo'], c['hi'], c.get('harm', 8), win=c.get('win'), smooth=c.get('smooth', 60)); PATH[k] = (t + c['look'][0], ease(refine(y, pitch.SR, t, ease(f, 7), c.get('harm', 8)), 9))
    return PATH[k]
def straight(c):
    """-> samples at a steady rate, that rate (Hz of the engine's cycle), and what it was"""
    pad = 0.5; s = max(c['look'][0], c['from'] - pad); x = pitch.load(CACHE / f"{c['id']}.ogg", s, min(c['look'][1], c['to'] + pad), SR); t, f = path(c); F = np.interp(np.arange(len(x)) / SR + s, t, f) / c['pulses']
    i0, i1 = int((c['from'] - s) * SR), min(len(x) - 1, int((c['to'] - s) * SR)); hz = float(np.median(F[i0:i1])); x = x / np.sqrt(ease(x ** 2, int((1.5 if c.get('live') else 0.35) * SR)) + 1e-12); y = warp(x, F, 0, len(x) - 1, hz); lead = float(np.cumsum(F[:i0 + 1])[-1] / hz); long = float(F[i0:i1].sum() / hz)
    for _ in range(0 if c.get('live') else 3): # (live: its own small unevenness left in, in pitch and loudness)
        # what still wavers, now that a longer look at it is sharp
        t2 = np.arange(0.15, len(y) / SR - 0.15, 0.02); f2 = refine(y, SR, t2, np.full(len(t2), hz * c['pulses']), c.get('harm', 8)); G = np.interp(np.arange(len(y)) / SR, t2, ease(f2, 7)) / c['pulses']; y = warp(y, G, 0, len(y) - 1, hz)
    a = int(lead); return y[a:a + int(long)], hz, (float(F[i0:i1].min()), float(F[i0:i1].max()))
def closed(y, hz, fade=0.35):
    """a loop of whole cycles out of it, its end faded into its start"""
    per = SR / hz; xf = int(min(fade * SR, len(y) * 0.25)); xf = int(max(1, round(xf / per)) * per); n = int((len(y) - xf) / per - 0.5)
    best = (-9, 0, 0); q = (y[:xf] - y[:xf].mean())[::4]
    for m in range(n, max(0, n - max(4, n // 4)), -1):
        c0 = int(m * per); r = int(per * 0.12)
        for o in range(max(0, c0 - r), min(len(y) - xf, c0 + r), max(1, r // 60)):
            z = y[o:o + xf:4]; v = float((q * z).sum() / np.sqrt((q ** 2).sum() * (z ** 2).sum() + 1e-9))
            if v > best[0] + 0.01: best = (v, o, m)
    v, L, m = best; u = np.linspace(0, 1, xf); a, b = u, 1 - u; g = 1 / np.sqrt(a * a + b * b + 2 * a * b * max(0, v)); out = y[:L].copy(); out[:xf] = (y[:xf] * a + y[L:L + xf] * b) * g
    N = int(round(L / 160)) * 160; at = np.arange(N) * L / N; w = np.append(out, out[:4]); k = at.astype(int); u = at - k; return w[k] * (1 - u) + w[k + 1] * u if N != L else out, m, v
def cycle(y, m, n=512):
    """the mean cycle, its bass first"""
    at = np.arange(m * n) * len(y) / (m * n); z = np.interp(at, np.arange(len(y)), y).reshape(m, n).mean(0); Z = np.fft.rfft(z); Z[0] = 0; Z[1:] /= np.arange(1, len(Z)) ** 0.5; Z[40:] = 0; return Z
def lighter(y, dB):
    # a recording that is nearly all one low hum: its bass (under about 130 Hz) turned by dB. Done round the loop, with no shift in time: it still closes and is still in step
    if not dB: return y
    Y = np.fft.rfft(y); h = np.fft.rfftfreq(len(y), 1 / SR); return np.fft.irfft(Y * 10 ** (dB / 20 / (1 + (h / 130) ** 4)), len(y))
def balanced(y, m, most, lines, steady):
    """no one harmonic more than `most` of all that's heard, nor all of them together more than `lines`: a tone that sticks out sounds made up, and drowns the rest of the engine. (m whole cycles long, a harmonic is
    one frequency of the loop's and the little around it: turned down there, round the loop, all is still in step.) steady: what beats within a harmonic (two engines, an echo) made one even tone"""
    Y = np.fft.rfft(y); w = np.abs(np.fft.rfft(np.asarray(ff(y, WEIGHT))[:len(y)])) ** 2; r = max(1, min(int(3 * len(y) / SR), (m - 1) // 2 - 1)); B = [slice(max(1, k * m - r), k * m + r + 1) for k in range(1, 80) if k * m + r < len(Y) and 2 * r < m]
    if steady:
        for b in B: c = b.start + (b.stop - b.start) // 2; p = np.sqrt((np.abs(Y[b]) ** 2).sum()); q = np.sqrt(w[b].sum()); a = np.angle(Y[c]); Y[b] = 0; Y[c] = p * np.exp(1j * a); w[b] = 0; w[c] = q ** 2
    rest = w.sum() - sum(w[b].sum() for b in B); e = np.array([w[b].sum() for b in B]); g = np.ones(len(B))
    for _ in range(60):
        T = rest + (e * g).sum(); g = np.minimum(g, most * T / (e + 1e-12)); L = (e * g).sum(); T = rest + L
        if L > lines * T: g *= lines * rest / (1 - lines) / L
    for b, k in zip(B, g): Y[b] *= np.sqrt(k)
    if steady: # (and what is heard of it as loud all through)
        z = np.fft.irfft(Y, len(y)); h = np.fft.rfftfreq(len(y), 1 / SR); v = np.asarray(ff(np.tile(z, 2), WEIGHT))[len(y):2 * len(y)]; env = np.sqrt(np.maximum(1e-12, np.fft.irfft(np.fft.rfft(v * v) * np.exp(-(h / 3.5) ** 2), len(y)))); Y = np.fft.rfft(z * env.mean() / np.maximum(env, env.mean() * 0.3))
    return np.fft.irfft(Y, len(y)), float((e * g).max() / (rest + (e * g).sum()))
def make(v):
    name, spec = v; out = []; ref = None
    for c in spec['pieces']:
        c = {**{k: x for k, x in spec.items() if k != 'pieces'}, **c}; 
        if c.get('loose'):
            x = pitch.load(CACHE / f"{c['id']}.ogg", c['from'], c['to'] + 0.6, SR); n = int(0.6 * SR); L = (len(x) - n) // 160 * 160; t = np.linspace(0, np.pi / 2, n); y = x[:L].copy(); y[:n] = x[:n] * np.sin(t) + x[L:L + n] * np.cos(t); out.append(dict(name=c['name'], y=y, hz=0, cycles=0, fit=0, same=0, rng=(0, 0), id=c['id'])); continue
        y, hz, rng = straight(c); y, m, fit = closed(y, hz, c.get('fade', 0.35)); Z = cycle(y, m); turn = 0
        if ref is not None: r = np.fft.irfft(ref * np.conj(Z), 512); turn = int(r.argmax()); y = np.roll(y, int(round(turn / 512 * len(y) / m))); Z = cycle(y, m); same = float((ref * np.conj(Z)).real[1:].sum() / np.sqrt((abs(ref) ** 2).sum() * (abs(Z) ** 2).sum()))
        else: same = 1.0
        ref = Z; out.append(dict(name=c['name'], y=y, hz=m * SR / len(y), cycles=m, fit=fit, same=same, rng=rng, id=c['id'], air=c.get('air')))
    for c, q in zip(spec['pieces'], out):
        o = {**spec, **c}
        q['y'] = lighter(q['y'], c.get('bass', spec.get('bass', 0)))
        if q['cycles'] and not o.get('loose'): q['y'], q['top'] = balanced(q['y'], q['cycles'], o.get('most', 0.08), o.get('lines', 0.35), o.get('steady'))
    return name, out
if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('voice', nargs='*'); p.add_argument('--wav'); p.add_argument('--spec', default=str(ROOT / 'tools/sfx/engines.json')); o = p.parse_args()
    man = {k: v for k, v in json.loads(pathlib.Path(o.spec).read_text()).items() if k[0] != '_' and (not o.voice or k in o.voice)}
    out = ROOT / 'assets/sfx'; index = json.loads((out / 'index.json').read_text())
    with ProcessPoolExecutor(8) as pool:
        for name, pieces in pool.map(make, man.items()):
            for q in pieces:
                print(f"{q['name']:20} {len(q['y'])/SR:5.2f}s  {q['hz']:7.3f} cycles/s ({q['rng'][0]:.1f}..{q['rng'][1]:.1f}) x{q['cycles']:<4} its ends fit {q['fit']:.2f}  the piece before {q['same']:.2f}")
                if o.wav: pathlib.Path(o.wav).mkdir(exist_ok=True, parents=True); y = q['y'] / np.abs(q['y']).max() * 0.9; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', f"{o.wav}/{q['name']}.wav"], input=y.astype(np.float32).tobytes(), check=True)
                else:
                    y = match_loudness(q['y'] / np.abs(q['y']).max() * 0.5); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '80k', '-vbr', 'on', str(out / f"{q['name']}.ogg")], input=np.asarray(y, np.float32).tobytes(), check=True)
                    index[q['name']] = {**({'hz': round(q['hz'], 4)} if q['hz'] else {}), 'dur': round(len(y) / SR, 4), 'src': q['id']}
    if not o.wav: (out / 'index.json').write_text(json.dumps(index, indent=1)) # (then process.py with a name that is none: the credits)
