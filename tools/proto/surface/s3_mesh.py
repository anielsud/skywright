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

V2017 = '--2017' in sys.argv or '--s4' in sys.argv
VS4 = '--s4' in sys.argv  # (#638 step 4: coloured by road, lane lines, stale tint)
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
    if deck is not None and not VS4:
        dq = deck[jj, ii] & deck[jj + 1, ii + 1]; col[dq & (kind == 1)] = DECK; col[dq & (kind != 1)] = (np.array(DECK) * 0.75).astype(np.uint8)
        col[stacked[jj, ii] & dq] = STACK
    if VS4:
        s4 = np.load(C.OUT / f's4_{a}.npz'); own = s4['own']; rc = (np.clip(s4['cols'], 0, 1) * 255).astype(np.uint8)
        H = np.where(np.isfinite(s4['height']), s4['height'], H)  # (stale stretches: heights from their measured ends)
        s5p = C.OUT / f's5_{a}.npz'
        if s5p.exists(): H = np.where(np.isfinite(np.load(s5p)['height']), np.load(s5p)['height'], H)  # (step 5: ends + NBI)
        o = own[jj, ii]; m = o >= 0; col[m] = rc[o[m]]
        gq = s4['gore'][jj, ii] & (kind != 1); col[gq] = (200, 40, 40)
        sq = s4['stacked'][jj, ii]; col[sq] = (col[sq] * 0.45 + np.array([230, 0, 230]) * 0.55).astype(np.uint8)
        tq = s4['stale'][jj, ii]; col[tq] = (col[tq] * 0.45 + np.array([255, 240, 0]) * 0.55).astype(np.uint8)
        Y = H[cj, ci] + LIFT; pos = np.stack([X, Y, Z], 2).reshape(-1, 3).astype(np.float32)
    col[hq] = HOLE
    col = np.round(255 * (col / 255.0) ** 2.2).astype(np.uint8)  # (sRGB -> linear: three treats vertex colours as linear)
    rgba = np.concatenate([np.repeat(col, 4, 0), np.full((n * 4, 1), 255, np.uint8)], 1)
    base = (np.arange(n) * 4)[:, None]; idx = (base + np.array([0, 2, 1, 0, 3, 2])[None, :]).reshape(-1).astype(np.uint32)  # (wound to face up: +y)
    if VS4:  # lane lines: flat quads 0.15 m wide (centre 0.3 m yellow, parking edge 0.1 m), 0.05 m over the surface; lane lines dashed 3 m on / 6 m off
        LP, LC = [], []; s5p = C.OUT / f's5_{a}.npz'
        STRIPC = {'strip:park': (70, 95, 140), 'strip:bike': (40, 170, 70), 'strip:buffer': (215, 215, 215), 'strip:shoulder': (75, 75, 78)}
        for kind, wid, pts in json.loads((C.OUT / f's4_{a}_lines.json').read_text()):
            if kind.startswith('strip:'):  # (a filled strip between two offset lines, 0.03 m over the surface; buffer drawn as diagonal hatch bars)
                P = np.array(pts); cl = STRIPC[kind]
                for k_ in range(len(P) - 1):
                    quads = [(P[k_, :2], P[k_, 2:], P[k_ + 1, 2:], P[k_ + 1, :2])]
                    if kind == 'strip:buffer':
                        L_ = np.hypot(*(P[k_ + 1, :2] - P[k_, :2]))
                        if L_ < 1e-6: continue
                        quads = []
                        for f0 in np.arange(0, 1, 0.5):  # (two hatch bars per 2 m station)
                            a0 = P[k_, :2] + (P[k_ + 1, :2] - P[k_, :2]) * f0; b0 = P[k_, 2:] + (P[k_ + 1, 2:] - P[k_, 2:]) * min(1, f0 + 0.35)
                            t_ = (b0 - a0); t_ = t_ / max(1e-6, np.hypot(*t_)); nn = np.array([-t_[1], t_[0]]) * 0.08
                            quads.append((a0 - nn, b0 - nn, b0 + nn, a0 + nn))
                    for qd in quads:
                        cq = np.mean(qd, 0); i_, j_ = int((cq[0] - x0) / res), int((cq[1] - z0) / res); y_ = H[min(max(j_, 0), nz - 1), min(max(i_, 0), nx - 1)]
                        if not np.isfinite(y_): continue
                        for q in qd: LP.append((q[0], y_ + LIFT + 0.03, q[1])); LC.append(cl)  # (one height per quad, its centre's: no hanging triangles at deck edges)
                continue
            P = np.array(pts); seg = np.hypot(*np.diff(P, axis=0).T); s_ = np.r_[0, np.cumsum(seg)]
            wdt = {'lane': 0.15, 'centre': 0.15, 'park': 0.1, 'edge': 0.12}[kind]; cl = {'lane': (240, 240, 240), 'centre': (250, 200, 0), 'park': (200, 200, 200), 'edge': (235, 235, 235)}[kind]
            for k_ in range(len(P) - 1):
                if seg[k_] < 1e-6: continue
                t = (P[k_ + 1] - P[k_]) / seg[k_]; n_ = np.array([-t[1], t[0]]) * wdt / 2
                for u0 in np.arange(0, seg[k_], 0.5):
                    u1 = min(seg[k_], u0 + 0.5); sm = s_[k_] + (u0 + u1) / 2
                    if kind == 'lane' and (sm % 9.0) > 3.0: continue
                    a_ = P[k_] + t * u0; b_ = P[k_] + t * u1
                    cq = (a_ + b_) / 2; i_, j_ = int((cq[0] - x0) / res), int((cq[1] - z0) / res); y_ = H[min(max(j_, 0), nz - 1), min(max(i_, 0), nx - 1)]
                    if not np.isfinite(y_): continue
                    for q in (a_ - n_, a_ + n_, b_ + n_, b_ - n_): LP.append((q[0], y_ + LIFT + 0.05, q[1])); LC.append(cl)
        if s5p.exists():  # (step 5: the lower street under a deck, its own surface, teal)
            lw_ = np.load(s5p)['lower']; ok_ = np.isfinite(lw_)
            for j_, i_ in zip(*np.nonzero(ok_[:-1, :-1] & ok_[1:, :-1] & ok_[:-1, 1:] & ok_[1:, 1:])):
                for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    LP.append((x0 + (i_ + di + 0.5) * res, lw_[j_ + dj, i_ + di] + LIFT, z0 + (j_ + dj + 0.5) * res)); LC.append((40, 170, 170))
        if LP:
            LP = np.array(LP, np.float32); LC = np.array(LC, np.uint8); nq = len(LP) // 4; base0 = len(pos)
            pos = np.concatenate([pos, LP]); rgba = np.concatenate([rgba, np.concatenate([np.round(255 * (LC / 255.0) ** 2.2).astype(np.uint8), np.full((len(LC), 1), 255, np.uint8)], 1)])
            idx = np.concatenate([idx, (base0 + (np.arange(nq) * 4)[:, None] + np.array([0, 2, 1, 0, 3, 2])[None, :]).reshape(-1).astype(np.uint32)])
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
