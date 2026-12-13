"""Locality proof: changing one unit's answers changes that unit's result and never a neighbour's.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_locality.py

For each pair (A, B) of neighbouring units (B inside A's window, sharing roads with it): solve A with the saved answers; give B
new answers (a pin far off on each of B's runs, "use the DEM" and "defer" on its stretches, a level choice); solve A again and
require A's result to be identical, bit for bit; solve B both ways and require B's result to change (so the edit was live).
"""
import json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import data, solve_unit as S, answers as ANS

PAIRS = [('R0040', 'R0739'), ('R0040', 'R0720'), ('R0031', 'R0032'), ('R0031', 'R0030')]


def b_answers(D, uid):
    E = D.extract(uid); R = S.solve(D, uid, []); out = []
    for i, r in enumerate(R['runs']):
        ln = next(l for l in E['lines'] if l['id'] == r['line'])
        ks = [k for k in range(ln['n']) if ln['unit'][k] and r['s0'] - 0.1 <= ln['s'][k] <= r['s1'] + 0.1]
        k = ks[len(ks) // 2]
        st = [dict(way=ln['way'][q], from_m=ln['wd'][q] - 0.1, to_m=ln['wd'][q] + 0.1) for q in ks]
        out.append(dict(id=f'test-{uid}-pin-{i}', kind='pins', status='draft', stretches=st[:1], pins=[dict(way=ln['way'][k], at_m=ln['wd'][k], h=(ln['dem'][k] or 30) + 25.0)]))
        kind = ('use-dem', 'defer-to-game', 'level')[i % 3]
        a = dict(id=f'test-{uid}-{kind}-{i}', kind=kind, status='draft', stretches=st, pins=[])
        if kind == 'level': a['level'] = dict(surface='deck')
        out.append(a)
    return out


def key(R):
    return json.dumps({k: R[k] for k in ('lines', 'runs', 'crossings', 'level', 'warnings')}, sort_keys=True)


def main():
    D = data.Data(); base = ANS.load()['answers']; ok = True
    for A, B in PAIRS:
        EA, EB = D.extract(A), D.extract(B)
        shared = {w for l in EA['lines'] for w in l['way']} & {w for l in EB['lines'] if l['in_unit'] for w, u in zip(l['way'], l['unit']) if u}
        nb = b_answers(D, B)
        touchA = [a['id'] for a in nb if S.touches(EA, a)]
        ra0, ra1 = S.solve(D, A, base), S.solve(D, A, base + nb)
        rb0, rb1 = S.solve(D, B, base), S.solve(D, B, base + nb)
        same_a = key(ra0) == key(ra1); moved_b = key(rb0) != key(rb1)
        print(f'{A} vs {B}: {len(shared)} of B\'s unit ways in A\'s window; {len(nb)} new answers on B ({len(touchA)} touching A); '
              f'A unchanged: {same_a}; B changed: {moved_b} (B max grade {rb0["summary"]["max_grade_pct"]} -> {rb1["summary"]["max_grade_pct"]})')
        ok &= same_a and moved_b and not touchA and len(shared) > 0
    print('PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
