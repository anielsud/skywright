"""Are two pipeline outputs the same (arrays and geometry, not file bytes)?  python same.py DIR_A DIR_B AREA
Compares rm29_<A>_lines.pkl, rm33_<A>_model.pkl (every line's arrays, deck/ground polygons, sidewalk bands), net/rm32_<A>.npz
(every array) and net/rm40_<A>_edges.pkl. Exit 1 on any difference."""
import pickle, sys
from pathlib import Path
import numpy as np
a, b, A = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]; bad = []; n = [0]
def eq(x, y, where):
    n[0] += 1
    if isinstance(x, np.ndarray) or isinstance(y, np.ndarray):
        x, y = np.asarray(x), np.asarray(y)
        if x.shape != y.shape or x.dtype != y.dtype or not np.array_equal(x, y, equal_nan=x.dtype.kind == 'f'): bad.append(where)
    elif isinstance(x, dict):
        if set(x) != set(y): bad.append(where + ' keys'); return
        for k in x: eq(x[k], y[k], f'{where}.{k}')
    elif isinstance(x, (list, tuple)):
        if len(x) != len(y): bad.append(where + ' len'); return
        for i, (p, q) in enumerate(zip(x, y)): eq(p, q, f'{where}[{i}]')
    elif hasattr(x, 'equals_exact'):
        if not (x.is_empty and y.is_empty) and not x.equals_exact(y, 0.0): bad.append(where)
    elif isinstance(x, float) and np.isnan(x):
        if not (isinstance(y, float) and np.isnan(y)): bad.append(where)
    elif x != y: bad.append(where)
for f in (f'rm29_{A}_lines.pkl', f'rm33_{A}_model.pkl', f'net/rm40_{A}_edges.pkl'):
    eq(pickle.loads((a / f).read_bytes()), pickle.loads((b / f).read_bytes()), f)
za, zb = np.load(a / f'net/rm32_{A}.npz'), np.load(b / f'net/rm32_{A}.npz')
eq({k: za[k] for k in za.files}, {k: zb[k] for k in zb.files}, f'rm32_{A}.npz')
print(f'{A}: {n[0]} values compared;', 'IDENTICAL' if not bad else f'{len(bad)} DIFFER: {bad[:20]}')
sys.exit(1 if bad else 0)
