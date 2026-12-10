"""Road model: interpolation, stage 1. Fill the unmeasured parts of the pavement outlines from the measured mesh around them.
Every gap (outline area in no measured mesh) is classified by what borders it:
  - between two surfaces at different heights (a strip along a wall or barrier: > 0.6 m apart across it): NOT filled, it's a
    wall for the merge step;
  - enclosed by measured surface at one level (parked cars, trees, small dropouts): filled with a smooth (harmonic) surface
    that meets the measured edge exactly;
  - with too little measured edge (< 30% of its rim): left for stage 2 (fills along the street's centre line, NBI clearance);
Filled triangles carry a 'filled' flag. In: rm9_<A>.npz, rm9_<A>_outlines.pkl. Out: rm15_<A>.npz/json, picture.
Run with the s8 venv."""
import json, pickle, sys, time
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon, Point
from shapely.ops import unary_union
import triangle as tr
from scipy.sparse import lil_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
D = Path(__import__('os').environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1] if len(sys.argv) > 1 else 'A'; t0 = time.time()
m = np.load(D / f'rm9_{A}.npz'); O = pickle.loads((D / f'rm9_{A}_outlines.pkl').read_bytes())
CLS = {1: O['rb'], 2: O['sw'], 3: O['md']}
outl = unary_union(list(CLS.values()))
# the measured mesh, rasterised at 0.1 m (fast set operations), plus edge samples (x, z, h) every 0.25 m along every edge
from PIL import Image, ImageDraw
from scipy import ndimage
x0b, z0b, x1b, z1b = outl.bounds; RS = 0.1; W, H = int((x1b - x0b) / RS) + 2, int((z1b - z0b) / RS) + 2
im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im); tri_draw, samp = [], []
for sh in ('ground', 'deck'):
    if f'{sh}_X' not in m: continue
    X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']
    h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1); T, h = T[ok], h[ok]
    Pp = (X[T] - [x0b, z0b]) / RS
    for q in Pp: dr.polygon([tuple(q[0]), tuple(q[1]), tuple(q[2])], fill=1)
    tri_draw.append(X[T])
    for a, b in ((0, 1), (1, 2), (2, 0)):
        Pa, Pb, ha, hb = X[T[:, a]], X[T[:, b]], h[:, a], h[:, b]
        for t in np.linspace(0, 1, 9):
            samp.append(np.c_[Pa + (Pb - Pa) * t, ha + (hb - ha) * t])
S = np.vstack(samp); stree = cKDTree(S[:, :2])
meshm = ndimage.binary_dilation(np.asarray(im, bool), iterations=1)
oim = Image.new('L', (W, H), 0); od = ImageDraw.Draw(oim)
for p_ in getattr(outl, 'geoms', [outl]):
    for k_, rg in enumerate([p_.exterior, *p_.interiors]):
        q = (np.asarray(rg.coords) - [x0b, z0b]) / RS; od.polygon([tuple(v) for v in q], fill=1 if k_ == 0 else 0)
gapm = np.asarray(oim, bool) & ~meshm
gapm = ndimage.binary_opening(gapm, iterations=1)
fig_ = plt.figure(); cs = plt.contour(np.arange(W + 2) - 1, np.arange(H + 2) - 1, np.pad(gapm, 1).astype(float), levels=[0.5]); plt.close(fig_)
rings_ = [Polygon(np.c_[x0b + (sg[:, 0] + .5) * RS, z0b + (sg[:, 1] + .5) * RS]).buffer(0) for sg in cs.allsegs[0] if len(sg) >= 4]
gg = Polygon()
for r_ in sorted([r_ for r_ in rings_ if r_.area > 0.2], key=lambda r_: -r_.area): gg = gg.symmetric_difference(r_)
gaps = [g for g in getattr(gg, 'geoms', [gg]) if isinstance(g, Polygon) and g.area > 0.5]
tri_polys = None
print(f'gaps {len(gaps)}, {sum(g.area for g in gaps):.0f} m2 [{time.time()-t0:.1f}s]', flush=True)

def rim_heights(ring_pts):
    """for each rim point: the heights of measured mesh edges within 0.35 m (one or more levels), as (median, spread)"""
    med, spr = np.full(len(ring_pts), np.nan), np.zeros(len(ring_pts))
    for i, q in enumerate(stree.query_ball_point(ring_pts, 0.35)):
        if q: hh = S[q, 2]; med[i] = np.median(hh); spr[i] = hh.max() - hh.min()
    return med, spr

filled_X, filled_T, filled_c, rep = [], [], [], {'filled': 0, 'filled_m2': 0.0, 'wall_strips': 0, 'wall_strip_m2': 0.0, 'too_little_edge': 0, 'too_little_edge_m2': 0.0}
skipped = []
for g in gaps:
    g = g.simplify(0.05)
    rings = [g.exterior, *g.interiors]; rp = [np.asarray(shapely.segmentize(r, 0.5).coords)[:-1] for r in rings]
    allp = np.vstack(rp); med, spr = rim_heights(allp); have = np.isfinite(med)
    if have.mean() < 0.3: rep['too_little_edge'] += 1; rep['too_little_edge_m2'] += g.area; skipped.append((g, 'edge')); continue
    # a strip between two levels: points on opposite sides of a thin gap at very different heights
    w = g.area / max(g.length / 2, 1e-6)
    hv = med[have]
    if (np.nanmax(spr) > 0.6) or (w < 2.5 and np.ptp(hv) > 0.6 and np.ptp(hv) > 3 * np.std(np.diff(hv)) if len(hv) > 3 else False):
        rep['wall_strips'] += 1; rep['wall_strip_m2'] += g.area; skipped.append((g, 'wall')); continue
    # rim heights: measured where the rim touches the mesh, interpolated along the rim (by arc length) elsewhere
    hrim = []
    for r in rp:
        mm, _ = rim_heights(r); ok = np.isfinite(mm)
        if ok.sum() == 0: mm = np.full(len(r), np.nanmedian(hv))
        elif ok.sum() < len(r):
            s_ = np.r_[0, np.cumsum(np.hypot(*np.diff(np.vstack([r, r[:1]]), axis=0).T))][:len(r)]; Lr = s_[-1] + np.hypot(*(r[0] - r[-1]))
            si = s_[ok]; hi = mm[ok]; mm = np.interp(s_, np.r_[si - Lr, si, si + Lr], np.r_[hi, hi, hi])
        hrim.append(mm)
    # triangulate the gap (quality, max 4 m2), then a harmonic fill: every interior vertex is the average of its neighbours
    V, Sg, off = [], [], 0
    for r in rp:
        n = len(r); V.append(r); Sg += [(off + i, off + (i + 1) % n) for i in range(n)]; off += n
    V = np.vstack(V); holes = [np.asarray(Polygon(ri).representative_point().coords[0]) for ri in g.interiors]
    tin = {'vertices': V, 'segments': np.asarray(Sg)}
    if holes: tin['holes'] = np.asarray(holes)
    try: t = tr.triangulate(tin, 'pq25a4Q')
    except Exception: rep['too_little_edge'] += 1; skipped.append((g, 'edge')); continue
    XV, TT = t['vertices'], t['triangles']; nb = len(V); hb = np.concatenate(hrim)
    n = len(XV); Lm = lil_matrix((n, n)); rhs = np.zeros(n)
    nbrs = [set() for _ in range(n)]
    for f in TT:
        for a in range(3): nbrs[f[a]].update((f[(a + 1) % 3], f[(a + 2) % 3]))
    for i in range(n):
        if i < nb: Lm[i, i] = 1; rhs[i] = hb[i]
        else:
            Lm[i, i] = len(nbrs[i])
            for j in nbrs[i]: Lm[i, j] = -1
    hv_ = spsolve(Lm.tocsr(), rhs)
    filled_X.append(np.c_[XV, hv_]); filled_T.append(TT); rep['filled'] += 1; rep['filled_m2'] += g.area
    cpt = g.representative_point(); filled_c.append(next((c for c, P in CLS.items() if P.buffer(0.05).contains(cpt)), 1))
rep = {k: (round(v) if isinstance(v, float) else v) for k, v in rep.items()}
print(json.dumps(rep), f'[{time.time()-t0:.1f}s]', flush=True)
# pack
off = 0; FX, FT, FC = [], [], []
for Xf, Tf, c in zip(filled_X, filled_T, filled_c):
    FX.append(Xf); FT.append(Tf + off); FC.append(np.full(len(Tf), c)); off += len(Xf)
(D / f'rm15_{A}_stage2.pkl').write_bytes(pickle.dumps([g for g, why in skipped if why == 'edge']))   # (gaps for stage 2)
np.savez_compressed(D / f'rm15_{A}.npz', X=np.vstack(FX) if FX else np.zeros((0, 3)), T=np.vstack(FT) if FT else np.zeros((0, 3), int), c=np.concatenate(FC) if FC else np.zeros(0, int))
(D / f'rm15_{A}.json').write_text(json.dumps({**rep, 'filled_triangles': int(sum(len(t) for t in filled_T)), 'gap_m2': round(sum(g.area for g in gaps))}, indent=1))
fig, ax = plt.subplots(figsize=(13, 13)); ax.set_facecolor('#1b1b1b')
[ax.add_collection(PolyCollection(Pm, facecolors='#5a5f66', edgecolors='face', linewidths=0)) for Pm in tri_draw]
for Xf, Tf in zip(filled_X, filled_T): ax.add_collection(PolyCollection(Xf[:, :2][Tf], facecolors='#e040fb', edgecolors='#00000060', linewidths=0.3))
for g, why in skipped:
    for q in getattr(g, 'geoms', [g]): ax.fill(*q.exterior.xy, color={'wall': '#ff9f1c', 'edge': '#00e5ff'}[why], lw=0)
x0, z0, x1, z1 = outl.bounds; ax.set_xlim(x0, x1); ax.set_ylim(z1, z0); ax.set_aspect('equal')
ax.set_title(f"Interpolation stage 1, area {A}: MAGENTA filled ({rep['filled']} gaps, {rep['filled_m2']} m2); ORANGE wall strips between levels, left for the merge "
             f"({rep['wall_strips']}, {rep['wall_strip_m2']} m2);\nCYAN too little measured edge, left for stage 2 ({rep['too_little_edge']}, {rep['too_little_edge_m2']} m2); grey: measured mesh", fontsize=9)
fig.tight_layout(); fig.savefig(D / f'rm15_{A}.png', dpi=110); print('done', f'[{time.time()-t0:.1f}s]')
