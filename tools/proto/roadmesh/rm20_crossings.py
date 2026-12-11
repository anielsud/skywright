"""Underpasses: every place in an area where two OSM roads cross at different levels (layer / bridge / tunnel differ).
For each: a section along the LOWER road through the crossing (+-45 m), and a plan. Shows every scan point near the line,
the measured road mesh (black), stage-1 fills (blue), stage-2 fills (red), and the upper road's line position.
Usage: rm20_crossings.py C [max] -> out/rm20_<A>_crossings_<k>.png (6 per page)"""
import json, os, pickle, sys
from pathlib import Path
import numpy as np
import shapely
import shapely.ops
from shapely.geometry import LineString, Point
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface'))
import common as C
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; MAXN = int(sys.argv[2]) if len(sys.argv) > 2 else 18
ways = [w for w in C.osm_ways(A) if 'highway' in w['tags'] and w['tags']['highway'] not in ('footway', 'path', 'steps', 'cycleway', 'pedestrian', 'service') and len(w['x']) >= 2]
def lvl(t):
    try: l = int(t.get('layer', '0'))
    except ValueError: l = 0
    if t.get('bridge') not in (None, 'no') and l == 0: l = 1
    if t.get('tunnel') not in (None, 'no') and l == 0: l = -1
    return l
x0, z0, x1, z1 = C.box(A); inner = shapely.box(x0 + 40, z0 + 40, x1 - 40, z1 - 40)
cross = []
for i, a in enumerate(ways):
    La = LineString(np.c_[a['x'], a['z']])
    for b in ways[i + 1:]:
        if lvl(a['tags']) == lvl(b['tags']): continue
        Lb = LineString(np.c_[b['x'], b['z']]); ip = La.intersection(Lb)
        for q in getattr(ip, 'geoms', [ip]):
            if q.geom_type == 'Point' and inner.contains(q):
                lo, hi = (a, b) if lvl(a['tags']) < lvl(b['tags']) else (b, a)
                cross.append((q, lo, hi))
# de-duplicate crossings within 15 m (carriageway pairs)
keep = []
for q, lo, hi in cross:
    if all(q.distance(k[0]) > 15 for k in keep): keep.append((q, lo, hi))
print(len(cross), 'crossings,', len(keep), 'after merging pairs')
m = np.load(D / f'rm9_{A}.npz'); f1 = np.load(D / f'rm15_{A}.npz'); f2 = np.load(D / f'rm18_{A}.npz')
pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); PX = np.c_[pts['x'], pts['z']]; PY, PC = pts['y'], pts['cls']
MT = []
for sh in ('ground', 'deck'):
    if f'{sh}_X' not in m: continue
    X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1)
    MT.append((X[T[ok]], h[ok]))
MP = np.vstack([P for P, _ in MT]); MH = np.vstack([h for _, h in MT])
F1 = (f1['X'][f1['T']][:, :, :2], f1['X'][f1['T']][:, :, 2]) if len(f1['T']) else (np.zeros((0, 3, 2)), np.zeros((0, 3)))
F2 = (f2['X'][f2['T']][:, :, :2], f2['X'][f2['T']][:, :, 2]) if len(f2['T']) else (np.zeros((0, 3, 2)), np.zeros((0, 3)))
def name(w): return (w['tags'].get('name') or w['tags'].get('ref') or w['tags'].get('highway'))[:28] + f" (L{lvl(w['tags'])})"
pages = [keep[i:i + 3] for i in range(0, min(len(keep), MAXN), 3)]
for pi, page in enumerate(pages):
    fig, axs = plt.subplots(len(page), 2, figsize=(20, 5.2 * len(page)), gridspec_kw={'width_ratios': [1, 2.2]}, squeeze=False)
    for (q, lo, hi), (axp, axs_) in zip(page, axs):
        L = LineString(np.c_[lo['x'], lo['z']]); s0 = L.project(q); L = shapely.ops.substring(L, max(0, s0 - 45), min(L.length, s0 + 45)); sq = L.project(q)
        b = L.buffer(25).bounds
        cen = MP.mean(1); sel = (cen[:, 0] > b[0]) & (cen[:, 0] < b[2]) & (cen[:, 1] > b[1]) & (cen[:, 1] < b[3])
        hh = np.r_[MH[sel].ravel(), PY[(PX[:, 0] > b[0]) & (PX[:, 0] < b[2]) & (PX[:, 1] > b[1]) & (PX[:, 1] < b[3]) & (PC == 2)]]
        vmin, vmax = (np.percentile(hh, 2), np.percentile(hh, 98)) if len(hh) else (0, 1)
        pc_ = PolyCollection(MP[sel], array=MH[sel].mean(1), cmap='turbo', edgecolors='face', linewidths=0); pc_.set_clim(vmin, vmax); axp.add_collection(pc_)
        for (FP, FH), col in ((F1, '#1f6feb'), (F2, '#ff2d55')):
            if len(FP):
                c2 = FP.mean(1); s2 = (c2[:, 0] > b[0]) & (c2[:, 0] < b[2]) & (c2[:, 1] > b[1]) & (c2[:, 1] < b[3])
                axp.add_collection(PolyCollection(FP[s2], facecolors='none', edgecolors=col, linewidths=0.4))
        axp.plot(*L.xy, color='white', lw=1.5); axp.plot(lo['x'], lo['z'], color='white', lw=0.4, ls=':'); axp.plot(hi['x'], hi['z'], color='#ffd60a', lw=1.2)
        axp.plot(q.x, q.y, 'o', color='#ffd60a'); axp.set_xlim(b[0], b[2]); axp.set_ylim(b[3], b[1]); axp.set_aspect('equal'); axp.set_facecolor('#1b1b1b')
        axp.set_title(f'lower: {name(lo)} (white)  upper: {name(hi)} (yellow)\nmesh by height; blue/red outlines = stage-1/2 fills', fontsize=8)
        d = shapely.distance(shapely.points(PX), L); k = d < 2.5; s_ = shapely.line_locate_point(L, shapely.points(PX[k]))
        for c_, col, lab, sz in ((1, '#9aa0a6', 'unclassified', 1.5), (17, '#ff9f1c', 'deck', 3), (2, '#2ecc71', 'ground', 3)):
            kk = PC[k] == c_; axs_.scatter(s_[kk], PY[k][kk], s=sz, c=col, label=lab)
        for (P3, H3), col, lab in (((MP, MH), 'k', 'measured mesh'), ((F1[0], F1[1]), '#1f6feb', 'stage-1 fill'), ((F2[0], F2[1]), '#ff2d55', 'stage-2 fill')):
            if not len(P3): continue
            c3 = P3.mean(1); dm = shapely.distance(shapely.points(c3), L); kk = dm < 1.2
            axs_.scatter(shapely.line_locate_point(L, shapely.points(c3[kk])), H3[kk].mean(1), s=9, c=col, marker='_' if col == 'k' else 'o', label=lab)
        axs_.axvline(sq, color='#b58900', ls='--', lw=1); axs_.text(sq + 0.5, axs_.get_ylim()[1], 'upper road', fontsize=8, color='#7a5c00', va='top')
        yk = PY[k]; lo_ = np.percentile(yk, 1) - 1 if len(yk) else 0; axs_.set_ylim(lo_, lo_ + max(14, min(30, (np.percentile(yk, 97) - lo_ + 2) if len(yk) else 14)))
        axs_.set_xlim(0, L.length); axs_.legend(fontsize=7, loc='upper left', markerscale=3); axs_.set_xlabel('m along the lower road')
        axs_.set_title(f'section along the lower road, crossing at {sq:.0f} m', fontsize=8)
    fig.tight_layout(); fig.savefig(D / f'rm20_{A}_crossings_{pi}.png', dpi=80); plt.close(fig); print('page', pi)
