"""Profiles at centre-line issues (rm27): +-25 m along the road; every surface height under the line (black measured, magenta
fill), scan ground (green) / deck (orange) points within 1.5 m. Usage: rm28_issue_profiles.py C 8 -> out/rm28_<A>.png"""
import json, os, sys
from pathlib import Path
import numpy as np, shapely, shapely.ops
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 8
z = np.load(D / f'rm25_{A}.npz'); V, T, src = z['V'], z['T'], z['src']; TP = V[T][:, :, :2]; TREE = shapely.STRtree(shapely.polygons(np.concatenate([TP, TP[:, :1]], 1)))
I = json.load(open(D / f'rm27_{A}.json'))['issues']; I = sorted([x for x in I if x['kind'] != 'GAP'], key=lambda x: -abs(x['size']))[:N]
pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); PX = np.c_[pts['x'], pts['z']]; PY, PC = pts['y'], pts['cls']
ways = {(w['tags'].get('name') or w['tags'].get('ref') or f"#{w['id']}")[:30]: [] for w in CM.osm_ways(A) if 'highway' in w['tags']}
for w in CM.osm_ways(A):
    if 'highway' in w['tags']: ways[(w['tags'].get('name') or w['tags'].get('ref') or f"#{w['id']}")[:30]].append(w)
fig, axs = plt.subplots((len(I) + 1) // 2, 2, figsize=(20, 4 * ((len(I) + 1) // 2)), squeeze=False)
for x, ax in zip(I, axs.ravel()):
    p = shapely.Point(x['x'], x['z']); w = min(ways[x['road']], key=lambda w: shapely.LineString(np.c_[w['x'], w['z']]).distance(p)); L = shapely.LineString(np.c_[w['x'], w['z']])
    s0 = L.project(p); L = shapely.ops.substring(L, max(0, s0 - 25), min(L.length, s0 + 25)); sq = L.project(p)
    ss = np.arange(0, L.length, 0.25); Q = shapely.get_coordinates(shapely.line_interpolate_point(L, ss))
    ip, it = TREE.query(shapely.points(Q), predicate='intersects'); a, b, c = TP[it, 0], TP[it, 1], TP[it, 2]; v0, v1, v2 = b - a, c - a, Q[ip] - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den; H3 = V[T[it], 2]; hh = H3[:, 0] * (1 - l1 - l2) + H3[:, 1] * l1 + H3[:, 2] * l2
    k = shapely.distance(shapely.points(PX), L) < 1.5; sp = shapely.line_locate_point(L, shapely.points(PX[k]))
    for c_, col, sz in ((2, '#2ecc71', 3), (17, '#ff9f1c', 3), (1, '#c0c4c8', 1)): kk = PC[k] == c_; ax.scatter(sp[kk], PY[k][kk], s=sz, c=col)
    fm = src[it] == 1; ax.scatter(ss[ip[~fm]], hh[~fm], s=4, c='k'); ax.scatter(ss[ip[fm]], hh[fm], s=4, c='#d600ff')
    ax.axvline(sq, color='r', lw=0.8, ls='--'); lo = np.percentile(hh, 2) - 1.5; ax.set_ylim(lo, max(lo + 6, np.percentile(hh, 98) + 1.5)); ax.set_xlim(0, L.length)
    ax.set_title(f"{x['kind']} {x['size']:+.2f} on {x['road']} ({x['class']}) at {x['x']},{x['z']} - {x['note']}", fontsize=9)
fig.text(0.01, 0.995, 'black = measured surface under the line, magenta = fill; green/orange/grey = scan ground/deck/other within 1.5 m; red = the flagged spot', fontsize=10, va='top')
fig.tight_layout(rect=(0, 0, 1, 0.985)); fig.savefig(D / f'rm28_{A}.png', dpi=70); print('ok')
