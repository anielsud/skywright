#!/usr/bin/env python3
"""Stage 3 of the measured-surface prototype: the bare measured surface as a mesh for the dev viewer.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s3_mesh.py [A B]

From stage 2's 1 m grids (out/s2_<area>.npz): one quad between every 2x2 block of paved cells' centres, at their measured
heights (+ LIFT), flat-coloured by the planimetric kind of the block's first cell: roadbed grey, sidewalk beige, median
green. Holes (paved cells with no LiDAR within 1 m) are filled by simple interpolation (repeated neighbour averaging) and
drawn MAGENTA; cells measured only by the unclassified-points pass (decks the survey left unclassified) are tinted blue-grey
on roadbed. A quad whose corners differ by more than STEP m is left out (deck and wall edges: a gap, not a sloped sheet).
No markings, no traffic, no junction logic.

Writes <worktree>/.viewer/surface/nyc.json + nyc_<area>.bin (gitignored; src/viewerSurface.js fetches them when present).
.bin: float32 positions (nv*3) | uint8 colours (nv*4, RGBA) | uint32 indices (ni).
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C

LIFT, STEP = 0.06, 0.6
COL = {1: (64, 66, 72), 2: (196, 184, 150), 3: (70, 135, 50)}
HOLE, UNCL = (235, 30, 215), (70, 90, 135)

def fill_holes(Hs, M, it=400):
    H = Hs.copy(); hole = np.isnan(H) & (M > 0)
    if not hole.any(): return H, hole
    known = ~np.isnan(H); V = np.where(known, H, 0.0); W = known.astype(float)
    # seed: the mean of known paved cells round each hole, then Jacobi averaging over the hole cells only
    for _ in range(it):
        P = np.pad(V, 1); Q = np.pad(W, 1)
        s = P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]; w = Q[:-2, 1:-1] + Q[2:, 1:-1] + Q[1:-1, :-2] + Q[1:-1, 2:]
        upd = hole & (w > 0); V = np.where(upd, s / np.maximum(w, 1e-9), V); W = np.where(upd, 1.0, W)
    H[hole] = np.where(W[hole] > 0, V[hole], np.nan); return H, hole

V2017 = '--2017' in sys.argv
DECK, STACK = (235, 125, 20), (150, 60, 200)

def build(a):
    if V2017:  # (#638: step 2's ROAD (2017 DEM + deck tops) and step 3's levels)
        d = np.load(C.OUT / f's2b_{a}.npz'); M = d['M']; x0, z0, res = float(d['x0']), float(d['z0']), float(d['res'])
        H, hole = fill_holes(np.where(M > 0, d['road'], np.nan), M); U = np.zeros(M.shape, bool); deck = d['deck']; stacked = np.load(C.OUT / f's3b_{a}.npz')['stacked']
    else:
        d = np.load(C.OUT / f's2_{a}.npz'); M = d['M']; x0, z0, res = float(d['x0']), float(d['z0']), float(d['res'])
        H, hole = fill_holes(d["Hs"], M); U = d["U"]; deck = stacked = None
    nz, nx = M.shape
    pav = (M > 0) & ~np.isnan(H)
    q = pav[:-1, :-1] & pav[1:, :-1] & pav[:-1, 1:] & pav[1:, 1:]
    c4 = np.stack([H[:-1, :-1], H[:-1, 1:], H[1:, 1:], H[1:, :-1]])
    q &= (np.nanmax(c4, 0) - np.nanmin(c4, 0)) <= STEP
    jj, ii = np.nonzero(q); n = len(jj)
    # 4 own vertices per quad (flat colour)
    ci = np.stack([ii, ii + 1, ii + 1, ii], 1); cj = np.stack([jj, jj, jj + 1, jj + 1], 1)
    X = x0 + (ci + 0.5) * res; Z = z0 + (cj + 0.5) * res; Y = H[cj, ci] + LIFT
    pos = np.stack([X, Y, Z], 2).reshape(-1, 3).astype(np.float32)
    kind = M[jj, ii]; col = np.array([COL.get(int(k), (255, 0, 0)) for k in range(4)], np.uint8)[kind]
    hq = hole[jj, ii] | hole[jj, ii + 1] | hole[jj + 1, ii] | hole[jj + 1, ii + 1]
    uq = (U[jj, ii] & d["stacked"][jj, ii] & (kind == 1)) if not V2017 else np.zeros(n, bool)  # (decks the survey left unclassified; street-level unclassified cells untinted)
    col[uq] = UNCL
    if deck is not None:
        dq = deck[jj, ii] & deck[jj + 1, ii + 1]; col[dq & (kind == 1)] = DECK; col[dq & (kind != 1)] = (np.array(DECK) * 0.75).astype(np.uint8)
        col[stacked[jj, ii] & dq] = STACK
    col[hq] = HOLE
    col = np.round(255 * (col / 255.0) ** 2.2).astype(np.uint8)  # (sRGB -> linear: three treats vertex colours as linear)
    rgba = np.concatenate([np.repeat(col, 4, 0), np.full((n * 4, 1), 255, np.uint8)], 1)
    base = (np.arange(n) * 4)[:, None]; idx = (base + np.array([0, 2, 1, 0, 3, 2])[None, :]).reshape(-1).astype(np.uint32)  # (wound to face up: +y)
    out = C.REPO / '.viewer/surface'; out.mkdir(parents=True, exist_ok=True)
    f = out / f'nyc_{a}.bin'
    with open(f, 'wb') as fh: fh.write(pos.tobytes()); fh.write(rgba.tobytes()); fh.write(idx.tobytes())
    st = {'name': a, 'file': f.name, 'nv': int(len(pos)), 'ni': int(len(idx)), 'quads': n, 'hole_quads': int(hq.sum()), 'unclassified_quads': int(uq.sum()),
          'bbox': [float(X.min()), float(Z.min()), float(X.max()), float(Z.max())], 'bytes': f.stat().st_size,
          'quads_left_out_steep': int((pav[:-1, :-1] & pav[1:, :-1] & pav[:-1, 1:] & pav[1:, 1:]).sum() - n)}
    print(json.dumps(st)); return st

if __name__ == '__main__':
    areas = [build(a) for a in ([x for x in sys.argv[1:] if not x.startswith('--')] or ['A', 'B'])]
    (C.REPO / '.viewer/surface/nyc.json').write_text(json.dumps({'note': 'measured-surface prototype (tools/proto/surface): planimetric 2022 + USGS 3DEP NYC LiDAR', 'lift': LIFT,
        'source': '2017 DEM + 2017 points deck tops, levels (#638)' if V2017 else '2013-14 3DEP points', 'legend': {'deck (level 1)': DECK, 'deck over a ground street (2 levels)': STACK, 'roadbed': COL[1], 'sidewalk': COL[2], 'median': COL[3], 'hole (interpolated)': HOLE, 'roadbed from unclassified points (decks)': UNCL}, 'areas': areas}, indent=1))
