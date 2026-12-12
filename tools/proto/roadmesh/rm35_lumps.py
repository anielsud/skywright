"""Lumps: the finished road surface checked everywhere across its width, not only along centre lines (rm29). Every roadbed vertex
is compared with a plane fitted to the roadbed around it (within 2.5 m, at its level); a vertex more than LUMP m off that plane is
lumpy. Lumpy vertices within 1.5 m of each other are one patch; a patch of >= 3 vertices is reported (a pin in the viewer).
In: out/rm32_<A>.npz. Out: out/rm35_<A>.json {lumps: [{x, z, h, verts, worst_cm}], roadbed_verts, lumpy_verts}."""
import json, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse.csgraph import connected_components
from scipy import sparse
import os; D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; LUMP = 0.06
z = np.load(D / f'rm32_{A}.npz'); V = z['V']; T = z['T']; cls = z['cls']
rv = np.unique(T[cls == 1]); P = V[rv]; tr = cKDTree(P[:, :2]); res = np.zeros(len(rv))
step = np.zeros(len(rv), bool)
for i, nb in enumerate(tr.query_ball_point(P[:, :2], 2.5)):
    nb = np.asarray(nb); nb = nb[np.abs(P[nb, 2] - P[i, 2]) < 0.5]
    if len(nb) < 6: continue
    X = np.c_[P[nb, :2] - P[i, :2], np.ones(len(nb))]; c, *_ = np.linalg.lstsq(X, P[nb, 2], rcond=None); res[i] = abs(P[i, 2] - c[2])
    if res[i] > LUMP:   # (two clean surfaces at different heights side by side (carriageways either side of a barrier, a kerb line) is a step, not a lump)
        zz = P[nb, 2]; thr = (zz.min() + zz.max()) / 2; lo, hi = zz < thr, zz >= thr
        if lo.sum() >= 3 and hi.sum() >= 3 and zz[hi].mean() - zz[lo].mean() > 0.05:
            rr = []
            for g_ in (lo, hi):
                c2, *_ = np.linalg.lstsq(X[g_], zz[g_], rcond=None); rr.append(np.abs(X[g_] @ c2 - zz[g_]).max())
            if max(rr) < 0.04: step[i] = True
bad = np.flatnonzero((res > LUMP) & ~step); out = []
if len(bad):
    pr = cKDTree(P[bad, :2]).query_pairs(1.5, output_type='ndarray')
    pr = pr[np.abs(P[bad[pr[:, 0]], 2] - P[bad[pr[:, 1]], 2]) < 0.5] if len(pr) else pr
    n, lab = connected_components(sparse.coo_matrix((np.ones(len(pr)), (pr[:, 0], pr[:, 1])), shape=(len(bad), len(bad))) if len(pr) else sparse.coo_matrix((len(bad), len(bad))), directed=False)
    for c in range(n):
        k = bad[lab == c]
        if len(k) < 3: continue
        out.append({'x': round(float(P[k, 0].mean()), 1), 'z': round(float(P[k, 1].mean()), 1), 'h': round(float(P[k, 2].mean()), 2), 'verts': int(len(k)), 'worst_cm': round(float(res[k].max()) * 100, 1)})
out.sort(key=lambda r: -r['verts'] * r['worst_cm'])
rep = {'lumps': out, 'roadbed_verts': int(len(rv)), 'lumpy_verts': int(((res > LUMP) & ~step).sum()), 'step_verts': int(step.sum()), 'patches': len(out)}
(D / f'rm35_{A}.json').write_text(json.dumps(rep)); print(A, json.dumps({k: v for k, v in rep.items() if k != 'lumps'}), out[:5])
