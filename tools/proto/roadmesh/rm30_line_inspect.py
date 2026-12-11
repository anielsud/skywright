"""Inspect one road around a point: plan (merged surface by height, all scan points, the line) + profile along the line with
ALL scan points within 2 m (ground green, deck orange, unclassified grey), merged surface heights (black measured / magenta
fill) and the line's own level (blue). Usage: rm30_line_inspect.py D '#46620618' x z [half_len] -> out/rm30_<A>_<tag>.png"""
import json, os, pickle, sys
from pathlib import Path
import numpy as np, shapely, shapely.ops
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A, road, x, z = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]); HL = float(sys.argv[5]) if len(sys.argv) > 5 else 60
SAMP = pickle.load(open(D / f'rm29_{A}_lines.pkl', 'rb'))
best = None
for name, cl, Q, own, st in SAMP:
    if not name.startswith(road): continue
    d = np.hypot(Q[:, 0] - x, Q[:, 1] - z); i = int(np.argmin(d))
    if best is None or d[i] < best[0]: best = (d[i], i, Q, own, st)
_, i0, Q, own, st = best; a, b = max(0, i0 - int(HL)), min(len(Q), i0 + int(HL) + 1); Q, own, st = Q[a:b], own[a:b], np.array(st[a:b]); s = np.arange(len(Q), dtype=float)
L = shapely.LineString(Q)
zz = np.load(D / f'rm25_{A}.npz'); V, T, src = zz['V'], zz['T'], zz['src']; TP = V[T][:, :, :2]; TREE = shapely.STRtree(shapely.polygons(np.concatenate([TP, TP[:, :1]], 1)))
pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); PX = np.c_[pts['x'], pts['z']]; PY, PC = pts['y'], pts['cls']
bb = L.buffer(25).bounds; k = (PX[:, 0] > bb[0]) & (PX[:, 0] < bb[2]) & (PX[:, 1] > bb[1]) & (PX[:, 1] < bb[3])
fig, ax = plt.subplots(1, 2, figsize=(22, 9), gridspec_kw={'width_ratios': [1, 1.6]})
sel = TREE.query(shapely.box(*bb)); H = V[T[sel]][:, :, 2]; vmin, vmax = np.percentile(H, [2, 98])
pc = PolyCollection(TP[sel], array=H.mean(1), cmap='turbo', edgecolors=['#ff00ff' if v_ else 'none' for v_ in src[sel]], linewidths=0.3); pc.set_clim(vmin, vmax); ax[0].add_collection(pc)
ax[0].plot(Q[:, 0], Q[:, 1], color='white', lw=2); bad = st != 'OK'; ax[0].scatter(Q[bad, 0], Q[bad, 1], s=8, c='red', zorder=5)
O = pickle.loads((D / f'rm9_{A}_outlines.pkl').read_bytes())
for key, col in (('rb', '#ffffff'), ('up', '#3b6ea6')):
    G = O.get(key)
    if G is None: continue
    G = G.intersection(shapely.box(*bb))
    for p in getattr(G, 'geoms', [G]):
        if p.geom_type == 'Polygon': ax[0].plot(*p.exterior.xy, color=col, lw=0.6, ls='--')
ax[0].set_xlim(bb[0], bb[2]); ax[0].set_ylim(bb[3], bb[1]); ax[0].set_aspect('equal'); ax[0].set_facecolor('#111'); fig.colorbar(pc, ax=ax[0], fraction=0.03)
ax[0].set_title(f'{A} {road}: merged surface by height (fills outlined magenta); line white, red = no surface at its level; dashed = roadbed / unmapped-paved outlines', fontsize=8)
kk = k & (shapely.distance(shapely.points(PX), L) < 2.0); sp = shapely.line_locate_point(L, shapely.points(PX[kk]))
for c_, col, sz in ((1, '#a0a4a8', 2), (17, '#ff9f1c', 4), (2, '#2ecc71', 4)): m_ = PC[kk] == c_; ax[1].scatter(sp[m_], PY[kk][m_], s=sz, c=col, label={1: 'unclassified', 17: 'deck', 2: 'ground'}[c_])
ip, it = TREE.query(shapely.points(Q), predicate='intersects'); P3 = V[T[it]]
for j_ in range(len(ip)):
    q = Q[ip[j_]]; a3, b3, c3 = P3[j_]; v0, v1, v2 = b3[:2] - a3[:2], c3[:2] - a3[:2], q - a3[:2]; den = v0[0] * v1[1] - v1[0] * v0[1]
    if abs(den) < 1e-12: continue
    l1 = (v2[0] * v1[1] - v1[0] * v2[1]) / den; l2 = (v0[0] * v2[1] - v2[0] * v0[1]) / den; h = a3[2] * (1 - l1 - l2) + b3[2] * l1 + c3[2] * l2
    ax[1].scatter(s[ip[j_]], h, s=10, c='#ff00ff' if src[it[j_]] else 'k', marker='_')
ax[1].plot(s, own, color='#1f6feb', lw=1.5, label="line's own level"); ax[1].scatter(s[bad], own[bad], s=10, c='red', zorder=5, label='break')
ax[1].legend(fontsize=8, markerscale=2); ax[1].set_xlabel('m along the line'); lo = np.nanmin(own) - 6; ax[1].set_ylim(lo, max(lo + 15, np.nanmax(own) + 6))
ax[1].set_title('profile: scan points within 2 m of the line; black/magenta dashes = merged surface (measured/fill) under the line', fontsize=8)
fig.tight_layout(); out = D / f"rm30_{A}_{road.strip('#').replace(' ', '_')[:20]}.png"; fig.savefig(out, dpi=70); print(out)
