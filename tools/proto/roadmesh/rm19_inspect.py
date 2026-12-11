"""Inspect stage-2 gaps: for each (area, gap index) a plan and a section along the gap's long axis.
Usage: rm19_inspect.py D:0 C:6 C:8 -> rm19_<A>_<i>.png"""
import json, pickle, sys
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
D = Path(__import__('os').environ.get('RM_OUT', Path(__file__).parent / 'out'))
for spec in sys.argv[1:]:
    A, gi = spec.split(':'); gi = int(gi)
    det = pickle.load(open(D / f'rm18_{A}_detail.pkl', 'rb')); rep = json.loads((D / f'rm18_{A}.json').read_text())['per_gap'][gi]
    gaps = sorted([g for g in pickle.loads((D / f'rm15_{A}_stage2.pkl').read_bytes()) if g.area >= 5], key=lambda q: -q.area); g = gaps[gi]
    res = next((r for gg, r in det if gg.equals(g)), None)
    m = np.load(D / f'rm9_{A}.npz'); pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz')
    b = g.buffer(20).bounds; px, pz, py, pc = pts['x'], pts['z'], pts['y'], pts['cls']
    k = (px > b[0]) & (px < b[2]) & (pz > b[1]) & (pz < b[3])
    tris = []
    for sh in ('ground', 'deck'):
        if f'{sh}_X' not in m: continue
        X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1)
        P = X[T[ok]]; c = P.mean(1); s_ = (c[:, 0] > b[0]) & (c[:, 0] < b[2]) & (c[:, 1] > b[1]) & (c[:, 1] < b[3]); tris.append((P[s_], h[ok][s_]))
    allh = np.concatenate([h.ravel() for _, h in tris] + ([res[2]] if res else []))
    vmin, vmax = np.percentile(allh, 2), np.percentile(allh, 98)
    fig, ax = plt.subplots(1, 2, figsize=(20, 9))
    for P, h in tris:
        pcm = PolyCollection(P, array=h.mean(1), cmap='turbo', edgecolors='face', linewidths=0); pcm.set_clim(vmin, vmax); ax[0].add_collection(pcm)
    if res:
        XV, TT, hv, mode, extra = res
        pcf = PolyCollection(XV[TT], array=hv[TT].mean(1), cmap='turbo', edgecolors='#ffffffa0', linewidths=0.4); pcf.set_clim(vmin, vmax); ax[0].add_collection(pcf)
        if mode == 'path':
            for a_, b_ in extra['E']: ax[0].plot(extra['XY'][[a_, b_], 0], extra['XY'][[a_, b_], 1], color='white', lw=0.8)
        else:
            for p in extra: ax[0].plot(*p['L'].xy, color='white', lw=1)
    ax[0].plot(*g.exterior.xy, color='#ff2d55', lw=1.5)
    gp = k & (pc == 2); ax[0].scatter(px[gp], pz[gp], s=1, c='k', alpha=0.4)
    ax[0].set_xlim(b[0], b[2]); ax[0].set_ylim(b[3], b[1]); ax[0].set_aspect('equal'); ax[0].set_facecolor('#1b1b1b')
    fig.colorbar(pcm, ax=ax[0], fraction=0.03, label='height m')
    # section along the gap's long axis
    rr = g.minimum_rotated_rectangle; cc = np.asarray(rr.exterior.coords)[:4]; e = [np.hypot(*(cc[(i + 1) % 4] - cc[i])) for i in range(4)]; i = int(np.argmax(e))
    m0 = (cc[(i + 3) % 4] + cc[i]) / 2; m1 = (cc[(i + 1) % 4] + cc[(i + 2) % 4]) / 2; d = (m1 - m0) / np.hypot(*(m1 - m0)); L = LineString([m0 - d * 15, m1 + d * 15])
    ax[0].plot(*L.xy, color='#ffd60a', ls='--', lw=1.2)
    sel = k & (shapely.distance(shapely.points(np.c_[px, pz]), L) < 2.0); s_ = shapely.line_locate_point(L, shapely.points(np.c_[px[sel], pz[sel]]))
    for c_, col, lab, sz in ((1, '#9aa0a6', 'unclassified', 2), (17, '#ff9f1c', 'deck', 4), (2, '#2ecc71', 'ground', 4)):
        kk = pc[sel] == c_; ax[1].scatter(s_[kk], py[sel][kk], s=sz, c=col, label=lab)
    for P, h in tris:
        cen = P.mean(1); dm = shapely.distance(shapely.points(cen), L); kk = dm < 1.5
        ax[1].scatter(shapely.line_locate_point(L, shapely.points(cen[kk])), h[kk].mean(1), s=10, c='k', marker='_')
    if res:
        dm = shapely.distance(shapely.points(XV), L); kk = dm < 1.5
        ax[1].scatter(shapely.line_locate_point(L, shapely.points(XV[kk])), hv[kk], s=8, c='#ff2d55', label='stage-2 fill')
    ga = g.intersection(L)
    for part in getattr(ga, 'geoms', [ga]):
        if part.length > 0: a0, a1 = L.project(shapely.Point(part.coords[0])), L.project(shapely.Point(part.coords[-1])); ax[1].axvspan(min(a0, a1), max(a0, a1), color='#ff2d55', alpha=0.08)
    lo = np.percentile(py[sel], 1) - 1 if sel.any() else vmin - 1; hi = min(np.percentile(py[sel], 99) + 1, lo + 25) if sel.any() else vmax + 1
    ax[1].set_ylim(lo, hi); ax[1].legend(fontsize=8, markerscale=3); ax[1].set_xlabel('m along the yellow line'); ax[1].set_ylabel('m')
    ax[0].set_title(f"Area {A}, stage-2 gap {gi} ({g.area:.0f} m2, red outline): measured surface + fill coloured by height; white = the line(s)/network used; black dots = ground points; yellow = section", fontsize=9)
    ax[1].set_title(f"Section: scan points within 2 m of the yellow line; black dashes = measured mesh; red = fill.  {json.dumps({k_: rep.get(k_) for k_ in ('mode', 'anchors', 'seam_step_before_blend_m', 'ground_points_inside')})[:220]}", fontsize=8)
    fig.tight_layout(); fig.savefig(D / f'rm19_{A}_{gi}.png', dpi=90); plt.close(fig); print('saved', spec)
