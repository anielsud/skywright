#!/usr/bin/env python3
"""Build assets/sfx/*.ogg from tools/sfx/sounds.json (dev tool).
Sources are Freesound HQ previews, cached in ~/.cache/skywright/sfx (fetched with fs.py on demand).
Each clip: trim -> mono 48 kHz -> 30 Hz high-pass -> level-matched on speaker-weighted loudness -> (loops) last XF seconds
crossfaded into the start (equal power) -> Opus 80 kbps. Writes assets/sfx/index.json with each clip's
estimated fundamental (f0, used to pitch engine layers against each other) and assets/sfx/CREDITS.md."""
import json, subprocess, pathlib, sys, numpy as np
ROOT = pathlib.Path(__file__).resolve().parents[2]
CACHE = pathlib.Path.home() / '.cache/skywright/sfx'; OUT = ROOT / 'assets/sfx'; OUT.mkdir(parents=True, exist_ok=True)
SR, XF = 48000, 0.6
man = json.loads((ROOT / 'tools/sfx/sounds.json').read_text()); man.pop('_doc', None)
only = set(sys.argv[1:])
def load(f, s, e):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(s), '-t', str(e - s), '-i', str(f), '-ac', '1', '-ar', str(SR), '-af', 'highpass=f=30', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)
def f0(x):  # fundamental via harmonic product spectrum, 12-300 Hz
    n = 1 << 16; seg = x[:n] if len(x) >= n else np.pad(x, (0, n - len(x)))
    m = np.abs(np.fft.rfft(seg * np.hanning(n))); fr = np.fft.rfftfreq(n, 1 / SR)
    hps = np.log(m + 1e-9).copy()
    for h in (2, 3, 4): d = m[::h]; hps[:len(d)] += np.log(d + 1e-9)
    band = (fr > 12) & (fr < 300); return float(fr[band][np.argmax(hps[band])])
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent)); from level import ff, match_loudness
index = json.loads((OUT / 'index.json').read_text()) if (OUT / 'index.json').exists() else {}
credits = {}
PIPER = pathlib.Path.home() / '.cache/skywright/piper'  # venv with piper-tts + the en_US-joe-medium voice (CC0 data)
RADIO = 'highpass=f=320:p=2,lowpass=f=3600:p=2,acompressor=threshold=-20dB:ratio=4:attack=5:release=60,volume=2'
def tts(text, name):
    wav = CACHE / f'tts_{name}.wav'
    subprocess.run([str(PIPER / 'venv/bin/piper'), '-m', str(PIPER / 'en_US-joe-medium.onnx'), '-f', str(wav), '--length-scale', '0.9'], input=text.encode(), check=True, capture_output=True)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(wav), '-ac', '1', '-ar', str(SR), '-af', f'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,{RADIO}', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)
for name, c in man.items():
    if 'tts' in c:  # synthesized voice callout: cockpit-radio band-limited
        if only and name not in only: continue
        x = tts(c['tts'], name); a_ = int(0.004 * SR); x[:a_] *= np.linspace(0, 1, a_); x[-a_:] *= np.linspace(1, 0, a_)
        x = match_loudness(x)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '48k', str(OUT / f'{name}.ogg')], input=x.tobytes(), check=True)
        index[name] = {'dur': round(len(x) / SR, 3), 'tts': c['tts']}
        print(f"{name:20} {len(x)/SR:5.2f}s  “{c['tts']}”"); continue
    meta = json.loads((CACHE / f"{c['id']}.json").read_text()) if (CACHE / f"{c['id']}.json").exists() else None
    if meta is None:
        subprocess.run([sys.executable, str(ROOT / 'tools/sfx/fs.py'), 'get', str(c['id']), str(CACHE)], check=True)
        meta = json.loads((CACHE / f"{c['id']}.json").read_text())
    credits[c['id']] = meta
    if only and name not in only: continue
    if 'parts' in c:  # several stretches of one recording run together, each fading into the next (its pauses cut out)
        P, n = [load(CACHE / f"{c['id']}.ogg", s, e) for s, e in c['parts']], int(0.15 * SR); g = np.linspace(0, np.pi / 2, n); x = P[0]
        for y in P[1:]: y = y * np.sqrt((x ** 2).mean() / (y ** 2).mean()); x = np.concatenate([x[:-n], x[-n:] * np.cos(g) + y[:n] * np.sin(g), y[n:]])
    else: x = load(CACHE / f"{c['id']}.ogg", c['start'], c['end'] + (XF if c.get('loop') else 0))
    if 'low' in c:  # what is under this many Hz is something else (a boat's engine under its water): faded out below it
        X, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR); x = np.fft.irfft(X / np.sqrt(1 + (c['low'] / np.maximum(f, 1)) ** 8), len(x))
    if 'high' in c:  # only the thud of it: faded out above this many Hz
        X, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR); x = np.fft.irfft(X / np.sqrt(1 + (f / c['high']) ** 4), len(x))
    if 'cut' in c:  # a tone that is not the thing itself (a television's 15.6 kHz near the microphone): taken out
        X, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR)
        for hz in c['cut']: X *= 1 - np.exp(-(((f - hz) / 90) ** 4))
        x = np.fft.irfft(X, len(x))
    if c.get('loop'):
        n = int(XF * SR); L = len(x) - n
        t = np.linspace(0, np.pi / 2, n); fin, fout = np.sin(t), np.cos(t)
        y = x[:L].copy(); y[:n] = x[:n] * fin + x[L:L + n] * fout   # tail fades out over the head fading in
        x = y
    if not c.get('loop'):  # one-shots: 5 ms fade-in, 60 ms fade-out so cut points never click (`out`: longer, for what hands over to something else)
        a_, b_ = int(0.005 * SR), int(c.get('out', 0.06) * SR); x = x.copy(); x[:a_] *= np.linspace(0, 1, a_); x[-b_:] *= np.linspace(1, 0, b_) ** (2 if 'out' in c else 1)
    x = match_loudness(x)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '80k', '-vbr', 'on', str(OUT / f'{name}.ogg')], input=x.tobytes(), check=True)
    index[name] = {'f0': round(f0(x), 1), 'dur': round(len(x) / SR, 3), 'src': c['id']}
    print(f"{name:20} {len(x)/SR:5.1f}s f0≈{index[name]['f0']:6.1f}Hz  ({meta['name'][:50]} by {meta['username']})")
for v in json.loads((ROOT / 'tools/sfx/engines.json').read_text()).values(): # (made by engines.py)
    for q in v['pieces'] if isinstance(v, dict) else []: credits[q['id']] = json.loads((CACHE / f"{q['id']}.json").read_text())
(OUT / 'index.json').write_text(json.dumps(index, indent=1))
lic = lambda u: 'CC0' if 'zero' in u else 'CC BY 4.0' if '/by/4' in u else 'CC BY 3.0' if '/by/3' in u else u
lines = ['# Sound credits', '', 'Recordings from [Freesound](https://freesound.org), trimmed, looped and level-matched for the game.', '']
for i, m in sorted(credits.items()): lines.append(f"- \"{m['name']}\" by {m['username']} ({lic(m['license'])}): {m['url']}")
lines += ['', 'Voice callouts: synthesized with [Piper](https://github.com/rhasspy/piper) using the "joe" voice (trained on CC0 data, OHF-Voice/voice-datasets).']
(OUT / 'CREDITS.md').write_text('\n'.join(lines) + '\n')
