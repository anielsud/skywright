#!/usr/bin/env python3
"""Each mapped bridge's deck height from the LiDAR (#603 step 4c), into the place's structures.json ("decks").

The measured roads placed a deck by its OSM layer plus a clearance (#603 step 4): high enough, not at its real height. The
LiDAR's points over the deck (tools/roads/dsm_fetch.py: USGS 3DEP's NYC survey, cached) are its surface, plus whatever
stands on it. Along each bridge way, every STEP m, the points over the middle of its carriageway (ACROSS m either side of
the centre line, ALONG m along): the ASPRS 'bridge deck' class where the survey gives it there (its median), else every
point that isn't water, noise, vegetation or a building (the survey files a low viaduct's deck as ground at times, so
ground stays in): the deck's surface is the densest BAND m of their heights (its median), not the cars, trucks, lamps and
signs standing on it over 1-4 m, nor the odd point under it. A station under a deck on a
higher OSM layer (a stacked interchange's lower ramp: the survey sees the upper one there) or with fewer than MIN_PTS
points is left unmeasured. The profile is then smoothed: a median over 3 stations (a lone outlier: a bus), then a
moving average over SMOOTH stations (the vertical curve a deck is built to).

    .cache/lidar-venv/bin/python tools/roads/dsm_decks.py nyc

structures.json "decks": { "<way index>": [step, y0, y1, ...] }: the deck's height every `step` m along the way from its
first point, in cm (null: unmeasured). src/layout/tubes.js measuredDecks moves the network's decks onto it.
"""
import json, math, os, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'realworld'))
from structures import roadnet
import bake
from dsm_fetch import main_root, CELL

REPO = Path(__file__).resolve().parents[2]
STEP, ACROSS, ALONG, BAND, MIN_PTS, SMOOTH, STACK = 5.0, 2.5, 3.0, 0.6, 10, 5, 8.0
SKIP = {3, 4, 5, 6, 7, 9, 18}  # vegetation, building, noise, water, high noise

def main():
    place = sys.argv[1]; L = dict(bake.LOCS[place], id=place)
    R, W = roadnet(str(REPO / f'assets/real/{place}/roads.bin.gz')); sp = REPO / f'assets/real/{place}/structures.json'; S = json.loads(sp.read_text())
    root = main_root() / '.cache/dsm' / place / 'bridges'; cells = {}
    def cell(cx, cz):
        if (cx, cz) not in cells:
            p = root / f'{cx}_{cz}.npz'
            if p.exists():
                d = np.load(p); ok = ~np.isin(d['cls'], list(SKIP)); c17 = d['cls'] == 17
                cells[(cx, cz)] = (d['x'][ok], d['z'][ok], d['y'][ok], c17[ok])
            else: cells[(cx, cz)] = None
        return cells[(cx, cz)]
    way = lambda k: (R['x'][int(R['start'][k]):int(R['start'][k]) + int(R['count'][k])].astype(float), R['z'][int(R['start'][k]):int(R['start'][k]) + int(R['count'][k])].astype(float))
    # (stations: every STEP m along each bridge way)
    st = []  # (k, q, x, z, ux, uz)
    for ks in S['bridges']:
        k = int(ks); x, z = way(k); s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))])
        for q, t in enumerate(np.arange(0, s[-1] + 1e-6, STEP)):
            i = min(np.searchsorted(s, t, side='right') - 1, len(x) - 2); f = (t - s[i]) / max(s[i + 1] - s[i], 1e-9); dx, dz = x[i + 1] - x[i], z[i + 1] - z[i]; l = math.hypot(dx, dz) or 1
            st.append((k, q, x[i] + dx * f, z[i] + dz * f, dx / l, dz / l))
    # (the higher layers' bridge lines, for the stacking guard)
    lay = {int(k): v[0] for k, v in S['bridges'].items()}; seg = {}
    for k in lay:
        x, z = way(k)
        for i in range(len(x) - 1):
            for a in range(int(min(x[i], x[i + 1]) // 25), int(max(x[i], x[i + 1]) // 25) + 1):
                for b in range(int(min(z[i], z[i + 1]) // 25), int(max(z[i], z[i + 1]) // 25) + 1): seg.setdefault((a, b), []).append((k, x[i], z[i], x[i + 1], z[i + 1]))
    def stacked(k, x, z):
        for a in (int(x // 25) - 1, int(x // 25), int(x // 25) + 1):
            for b in (int(z // 25) - 1, int(z // 25), int(z // 25) + 1):
                for o, ax, az, bx, bz in seg.get((a, b), []):
                    if o == k or lay[o] <= lay[k]: continue
                    dx, dz = bx - ax, bz - az; t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz or 1e-9)))
                    if math.hypot(x - ax - dx * t, z - az - dz * t) < STACK: return True
        return False
    out = {}; n_meas = n_c17 = n_stack = 0
    for (k, q, x, z, ux, uz) in st:
        ys = out.setdefault(k, [])
        while len(ys) <= q: ys.append(np.nan)
        if stacked(k, x, z): n_stack += 1; continue
        P = cell(int(x // CELL), int(z // CELL))
        if P is None: continue
        px, pz, py, c17 = P; dx, dz = px - x, pz - z; u = dx * ux + dz * uz; v = -dx * uz + dz * ux
        m = (np.abs(u) <= ALONG) & (np.abs(v) <= ACROSS)
        if not m.any(): continue
        y, c = py[m], c17[m]
        if c.sum() >= MIN_PTS: ys[q] = float(np.median(y[c])); n_meas += 1; n_c17 += 1; continue
        y = np.sort(y)
        if y.size < MIN_PTS: continue
        j = np.searchsorted(y, y + BAND, side='right') - np.arange(y.size); i = int(np.argmax(j))
        if j[i] < MIN_PTS: continue
        ys[q] = float(np.median(y[i:i + j[i]])); n_meas += 1
    raw = [[round(float(x), 2), round(float(z), 2), round(float(out[k][q]), 2)] for (k, q, x, z, ux, uz) in st if q < len(out.get(k, [])) and np.isfinite(out[k][q])]
    (root.parent / 'deck_truth.json').write_text(json.dumps(raw, separators=(',', ':')))  # (the raw stations, unsmoothed: the cases' truth, cases.mjs deck_vs_lidar_max)
    dec = {}
    for k, ys in out.items():
        a = np.array(ys, float)
        if not np.isfinite(a).any(): continue
        b = a.copy()  # (median of 3 over measured neighbours)
        for i in range(len(a)):
            w = a[max(0, i - 1):i + 2]; w = w[np.isfinite(w)]
            if np.isfinite(a[i]) and w.size >= 2: b[i] = np.median(w)
        c = b.copy(); h = SMOOTH // 2
        for i in range(len(b)):
            if not np.isfinite(b[i]): continue
            w = b[max(0, i - h):i + h + 1]; w = w[np.isfinite(w)]; c[i] = w.mean()
        dec[str(k)] = [STEP] + [None if not np.isfinite(y) else int(round(y * 100)) for y in c]
    S['decks'] = dec; sp.write_text(json.dumps(S, separators=(',', ':')) + '\n')
    print(f'{place}: decks for {len(dec)} of {len(S["bridges"])} bridge ways; {n_meas} of {len(st)} stations measured ({n_c17} by the deck class), {n_stack} under a higher deck; structures.json {sp.stat().st_size} bytes')

if __name__ == '__main__': main()
