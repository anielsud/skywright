#!/usr/bin/env python3
"""The gate (#638): each area's checks against its committed baseline. A metric worse than its baseline by more than its
tolerance (check.METRICS), or a case that passed and now fails, fails the gate. --accept writes the current checks as the new
baselines (only after looking at what changed: the owner judges by eye).

    gate.py A B C D [--accept]        (reads out/<A>/check_<A>.json, baselines in baseline/<A>.json)
"""
import json, sys
from pathlib import Path
from check import METRICS
HERE = Path(__file__).parent; areas = [a for a in sys.argv[1:] if not a.startswith('--')]; bad = 0
for A in areas:
    cur = json.loads((HERE / 'out' / A / f'check_{A}.json').read_text()); bp = HERE / 'baseline' / f'{A}.json'
    if '--accept' in sys.argv:
        bp.parent.mkdir(exist_ok=True); bp.write_text(json.dumps({'metrics': cur['metrics'], 'cases': {c['id']: c['pass'] for c in cur['cases']}}, indent=1)); print(A, 'baseline written'); continue
    if not bp.exists(): print(A, 'no baseline (run with --accept)'); bad += 1; continue
    base = json.loads(bp.read_text()); rows = []
    for k, (d, tol) in METRICS.items():
        b, c = base['metrics'].get(k), cur['metrics'].get(k)
        if b is None or c is None: continue
        tol = abs(b) * float(tol[:-1]) / 100 + 1 if isinstance(tol, str) else tol   # (counts: a few percent - a re-triangulation moves them)
        delta = (c - b) * d; st = 'better' if delta > tol else ('WORSE' if delta < -tol else 'same')
        if st == 'WORSE': bad += 1
        if st != 'same': rows.append(f'   {k:22s} {b} -> {c}  {st}')
    for c in cur['cases']:
        if base['cases'].get(c['id']) and not c['pass']: bad += 1; rows.append(f"   case {c['id']} passed, now FAILS {c['counts']}")
        elif base['cases'].get(c['id']) is False and c['pass']: rows.append(f"   case {c['id']} now passes")
    print(A, 'no change' if not rows else ''); print('\n'.join(rows)) if rows else None
print('GATE', 'FAIL' if bad else 'PASS'); sys.exit(1 if bad else 0)
