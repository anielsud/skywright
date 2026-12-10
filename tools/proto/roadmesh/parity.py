"""Parity of the Rust-cored mesher (out/) against the reference Python run (ref/), per area.
  python parity.py A B C D      (after running rm9_points.py, rm11_kerbcheck.py and rm15_fill.py in both folders)
Gates: triangles total and per class within 3%; points over tolerance no more than the reference and none over 0.5 m;
unmeasured outline area within 2%; rm11 within_0.3m within 2 points (of samples); rm15 classification about the same."""
import json, sys
from pathlib import Path
import numpy as np
H = Path(__file__).parent
CL = ('roadbed', 'sidewalk', 'median', 'unmapped')

def load(d, A):
    j = json.loads((d / f'rm9_{A}.json').read_text()); m = np.load(d / f'rm9_{A}.npz'); b = np.load(d / f'rm9_{A}_badpts.npy')
    tc = np.concatenate([m[f'{s}_tc'] for s in ('ground', 'deck') if f'{s}_tc' in m])
    k = json.loads((d / f'rm11_{A}.json').read_text().strip().splitlines()[-1])
    f = json.loads((d / f'rm15_{A}.json').read_text())
    return dict(tris=j['total_triangles'], cls=[int((tc == c).sum()) for c in (1, 2, 3, 4)], bad=len(b), maxres=float(np.abs(b[:, 3]).max()) if len(b) else 0.0,
                gap=j['unmeasured_outline_area_m2'], kerb=k, fill=f, okall=[j[s]['all_held_points_within_5cm'] if 'all_held_points_within_5cm' in j[s] else None for s in ('ground', 'deck') if s in j])

def pct(a, b): return 100.0 * (b - a) / max(a, 1)
rows, allok = [], True
for A in (sys.argv[1:] or ['A', 'B', 'C', 'D']):
    r, n = load(H / 'ref', A), load(H / 'out', A)
    g = {'tris': abs(pct(r['tris'], n['tris'])) <= 3,
         'cls': all(abs(pct(a, b)) <= 3 or abs(b - a) <= 5 for a, b in zip(r['cls'], n['cls'])),
         'bad': n['bad'] <= r['bad'] and n['maxres'] <= 0.5,
         'gap': abs(pct(r['gap'], n['gap'])) <= 2,
         'kerb': abs(r['kerb']['within_0.3m'] * r['kerb']['with_step'] - n['kerb']['within_0.3m'] * n['kerb']['with_step']) <= 2 + 0.005 * r['kerb']['with_step']}
    allok &= all(g.values())
    print(f"== {A}  {'PASS' if all(g.values()) else 'CHECK ' + ','.join(k for k, v in g.items() if not v)}")
    print(f"  triangles        {r['tris']:>7} -> {n['tris']:>7}  ({pct(r['tris'], n['tris']):+.1f}%)")
    print('  by class         ' + '  '.join(f"{c} {a}->{b} ({pct(a, b):+.1f}%)" for c, a, b in zip(CL, r['cls'], n['cls'])))
    print(f"  over 5 cm        {r['bad']:>7} -> {n['bad']:>7}   max |res| {r['maxres']:.3f} -> {n['maxres']:.3f} m")
    print(f"  unmeasured m2    {r['gap']:>7} -> {n['gap']:>7}  ({pct(r['gap'], n['gap']):+.1f}%)")
    print(f"  rm11 within_0.3m {r['kerb']['within_0.3m']} of {r['kerb']['with_step']} -> {n['kerb']['within_0.3m']} of {n['kerb']['with_step']}  (abs_median {r['kerb']['abs_median_m']} -> {n['kerb']['abs_median_m']})")
    print(f"  rm15             {json.dumps({k: v for k, v in r['fill'].items()})}\n               ->  {json.dumps({k: v for k, v in n['fill'].items()})}")
print('ALL PASS' if allok else 'SOME CHECKS NEED A LOOK')
