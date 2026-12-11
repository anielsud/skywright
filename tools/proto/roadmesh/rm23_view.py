"""Render each underpass fill (rm22): plan (measured mesh by height + fill outlined) and a section along the road with scan points.
Usage: rm23_view.py C -> out/rm23_<A>_<k>.png (4 per page)"""
import json, os, sys
from pathlib import Path
import numpy as np, shapely
from shapely.geometry import LineString
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]
R = json.loads((D / f'rm22_{A}.json').read_text())['fills']; U = np.load(D / f'rm22_{A}.npz')
m = np.load(D / f'rm9_{A}.npz'); f1 = np.load(D / f'rm15_{A}.npz'); f2 = np.load(D / f'rm18_{A}.npz')
pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); PX = np.c_[pts['x'], pts['z']]; PY, PC = pts['y'], pts['cls']
MT = []
for sh in ('ground', 'deck'):
    if f'{sh}_X' not in m: continue
    X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1); MT.append((X[T[ok]], h[ok]))
MP = np.vstack([P for P, _ in MT]); MH = np.vstack([h for _, h in MT]); MC = MP.mean(1)
FL = [(F['X'][F['T']][:, :, :2], F['X'][F['T']][:, :, 2]) for F in (f1, f2) if len(F['T'])]
UP, UH = U['X'][U['T']][:, :, :2], U['X'][U['T']][:, :, 2]; UC = UP.mean(1)
for pi in range(0, len(R), 4):
    page = R[pi:pi + 4]; fig, axs = plt.subplots(len(page), 2, figsize=(20, 4.8 * len(page)), gridspec_kw={'width_ratios': [1, 2.2]}, squeeze=False)
    for r, (axp, axs_) in zip(page, axs):
        L = LineString(r['line']); b = L.buffer(20).bounds; inb = lambda c: (c[:, 0] > b[0]) & (c[:, 0] < b[2]) & (c[:, 1] > b[1]) & (c[:, 1] < b[3])
        s = inb(MC); su = inb(UC); hh = np.r_[MH[s].ravel(), UH[su].ravel()]; vmin, vmax = np.percentile(hh, [2, 98]) if len(hh) else (0, 1)
        pc = PolyCollection(MP[s], array=MH[s].mean(1), cmap='turbo', edgecolors='face', linewidths=0); pc.set_clim(vmin, vmax); axp.add_collection(pc)
        pu = PolyCollection(UP[su], array=UH[su].mean(1), cmap='turbo', edgecolors='#ffffff', linewidths=0.3); pu.set_clim(vmin, vmax); axp.add_collection(pu)
        axp.plot(*L.xy, color='white', lw=0.8, ls=':'); axp.set_xlim(b[0], b[2]); axp.set_ylim(b[3], b[1]); axp.set_aspect('equal'); axp.set_facecolor('#1b1b1b')
        axp.set_title(f"{r['road'][:30]} ({r['class']}): underpass fill outlined white, coloured by height", fontsize=8)
        d = shapely.distance(shapely.points(PX), L); k = d < 2.0; sp = shapely.line_locate_point(L, shapely.points(PX[k]))
        for c_, col, lab, sz in ((1, '#9aa0a6', 'unclassified', 1.5), (17, '#ff9f1c', 'deck', 3), (2, '#2ecc71', 'ground', 3)):
            kk = PC[k] == c_; axs_.scatter(sp[kk], PY[k][kk], s=sz, c=col, label=lab)
        for (P3, H3), col, lab, mk in [((MP, MH), 'k', 'measured mesh', '_')] + [((P, H), '#1f6feb', 'stage-1/2 fills', 'o') for P, H in FL] + [((UP, UH), '#d600ff', 'underpass fill', 'o')]:
            c3 = P3.mean(1); kk = shapely.distance(shapely.points(c3), L) < 1.2
            axs_.scatter(shapely.line_locate_point(L, shapely.points(c3[kk])), H3[kk].mean(1), s=9, c=col, marker=mk, label=lab)
        a0 = r['fill_from_s']; axs_.axvspan(a0, a0 + r['length_m'], color='#d600ff', alpha=0.07)
        yk = np.r_[UH[su].ravel()]; lo = (yk.min() - 4) if len(yk) else np.percentile(PY[k], 1); axs_.set_ylim(lo, lo + 24); axs_.set_xlim(0, L.length)
        axs_.legend(fontsize=7, loc='upper left', markerscale=3); axs_.set_xlabel('m along the road')
        axs_.set_title(f"section along the road (points within 2 m). fill {r['length_m']} m, ends {r['ends_m']}, overhead clearance {r['overhead_clearance_m']}, NBI {[(x['nbi'][:28], x['clr']) for x in r['nbi_nearby']]}", fontsize=8)
    fig.tight_layout(); fig.savefig(D / f'rm23_{A}_{pi // 4}.png', dpi=75); plt.close(fig); print('page', pi // 4)
