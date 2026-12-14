"""Taking over a stretch ("Set this stretch myself", a release answer) works on any road in view, whatever its state.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_takeover.py

Three stretches the page could not edit before (neither pins nor "this reading is wrong here" changed anything there):
  (a) no reading: samples with no scan reading next to an orange stretch (out of scope: the scan zone ends there);
  (b) ground on its own: measured ground readings on a road with no unresolved stretch near (its HOME place solves it);
  (c) a default-closed neighbour's stretch: samples an approved default holds on its profile (role 'rule').
For each: before, the samples are not solved or held by something else; with the take-over they are the owner's (role
'free', a solved height), a pin in the middle is used and held to 1 cm, nothing outside the stretch's part moves (the
readings either side and every other group stay bit for bit); deleting the answers gives back the previous solve exactly.
Fixtures come from the snapshot; the owner's answers.json is read, never written.
"""
import json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import numpy as np
import data, solve_unit as S, answers as ANS


def key(GR):
    return json.dumps({k: GR[k] for k in ('lines', 'runs', 'crossings', 'level', 'warnings')}, sort_keys=True)


def own_finals(D, A, uid):
    GR = S.solve_group(D, S.group_of(D, uid, A), A); return GR, S.finals_by_index(GR)


def stretch(ln, ka, kb):
    by = {}
    for k in range(ka, kb + 1): by.setdefault(ln['way'][k], []).append(ln['wd'][k])
    return [dict(way=w, from_m=min(d), to_m=max(d)) for w, d in by.items()]


def check(D, base, name, uid, ln, ka, kb, before_ok):
    """take over samples ka..kb of line ln (in uid's window); pin the middle one 1.5 m off its solved height"""
    gs = list(range(ln['i0'] + ka, ln['i0'] + kb + 1)); ok = True
    take = dict(id='test-take', kind='release', status='draft', stretches=stretch(ln, ka, kb), pins=[])
    G0 = S.solve_group(D, S.group_of(D, uid, base), base); f0 = S.finals_by_index(G0)
    A1 = base + [take]
    owner = S.free_map(D, A1)['owner']; home = owner[gs[0]]; m1 = S.group_of(D, home, A1)
    G1 = S.solve_group(D, S.group_of(D, home, A1), A1); f1 = S.finals_by_index(G1)
    roles = set()
    for lid, (road, i0, n) in G1['meta'].items():
        o = G1['lines'][lid]
        for g in gs:
            if i0 <= g < i0 + n and o.get('role'): roles.add(o['role'][g - i0])
    km = (ka + kb) // 2; gm = ln['i0'] + km
    hp = round((f1[gm] if f1.get(gm) is not None else next(q for q in (ln['game'][km], ln['dem'][km], 0.0) if q is not None)) + 1.5, 2)
    pin = dict(id='test-take-pin', kind='pins', status='draft', stretches=[], pins=[dict(way=ln['way'][km], at_m=ln['wd'][km], h=hp)])
    A2 = A1 + [pin]; G2 = S.solve_group(D, S.group_of(D, home, A2), A2); f2 = S.finals_by_index(G2)
    used = any(p['answer'] == 'test-take-pin' for p in G2['pins_used']); solved = all(f2.get(g) is not None for g in gs)
    held = f2.get(gm) is not None and abs(f2[gm] - hp) <= 0.01
    # locality: with the pin, only samples of the part holding the taken stretch move; the trusted readings do not
    part_of = {}
    for lid, (road, i0, n) in G2['meta'].items():
        o = G2['lines'][lid]
        for k, p in enumerate(o.get('part') or ()):
            if p is not None: part_of[i0 + k] = p
    pp = {part_of.get(g) for g in gs} - {None}
    moved = [g for g in f2 if f1.get(g) is not None and f2[g] is not None and abs(f2[g] - f1[g]) > 1e-9]
    stray = [g for g in moved if part_of.get(g) not in pp]
    trusted_same = all(G2['lines'][l]['final'][k] == G1['lines'][l]['final'][k] for l in G1['lines'] for k in range(len(G1['lines'][l]['final']))
                       if not (G1['lines'][l].get('unit') or [False] * 99999)[k] and l in G2['lines'])
    # delete: the previous solve exactly
    G3 = S.solve_group(D, S.group_of(D, uid, base), base)
    same = key(G3) == key(G0) and S.group_of(D, uid, base) == tuple(G0['members'])
    print(f'({name}) {uid} {ln["name"] or ln["hwy"]} samples {ka}..{kb} (states {sorted({ln["state"][k] for k in range(ka, kb + 1)})}, '
          f'readings {sum(ln["h"][k] is not None and ln["verdict"][k] in (1, 2) for k in range(ka, kb + 1))}): before {before_ok}; '
          f'taken: owner {home}, group {"+".join(m1)}, roles {sorted(roles, key=str)}, solved before the pin {all(f1.get(g) is not None for g in gs)}, with it {solved}; '
          f'pin {hp} m used {used}, held {held} ({f2.get(gm)}); moved {len(moved)}, outside its part {len(stray)}, trusted readings unchanged {trusted_same}; '
          f'deleted: previous solve exactly {same}')
    return bool(before_ok) and solved and roles == {'free'} and used and held and not stray and trusted_same and same


def main():
    D = data.Data(); base = ANS.load()['answers']; ok = True
    st, un, vd = D.X['state'], D.X['unit'], D.O['verdict']
    # (a) no reading: samples eased by rule (no reading) right after an open place's run, readings beyond
    found = None
    for U in D.units():
        if U.get('status') != 'open': continue
        for ln in D.extract(U['id'])['lines']:
            for k in range(1, ln['n'] - 6):
                g = ln['i0'] + k
                if un[g - 1] >= 0 and D.unit_ids[un[g - 1]] == U['id'] and all(un[g + j] < 0 and st[g + j] == 3 and vd[g + j] in (0, 3) for j in range(2)) \
                        and len(S.group_of(D, U['id'], base)) == 1 and any(vd[g + j] in (1, 2) for j in range(2, 6)):
                    found = (U['id'], ln, k, k + 1); break
            if found: break
        if found: break
    uid, ln, ka, kb = found
    R0 = S.solve(D, uid, base); r0 = R0['lines'][ln['id']]
    before = all(not (r0.get('unit') or [False] * ln['n'])[k] for k in range(ka, kb + 1))
    ok &= check(D, base, 'a', uid, ln, ka, kb, before)
    # (b) ground on its own: a road in an open place's window with no unresolved sample, 12+ ground readings in a row
    found = None
    for U in D.units():
        if U.get('status') != 'open' or found: continue
        for ln in D.extract(U['id'])['lines']:
            if ln['n'] < 30 or any(un[ln['i0'] + k] >= 0 for k in range(ln['n'])): continue
            k = 10
            if all(st[ln['i0'] + j] == 1 and vd[ln['i0'] + j] == 1 for j in range(k - 6, k + 9)) and not S._node_units(D, np.arange(ln['i0'] + k, ln['i0'] + k + 3)):
                found = (U['id'], ln, k, k + 2); break
    uid, ln, ka, kb = found
    ok &= check(D, base, 'b', uid, ln, ka, kb, 'not any place\'s; measured')
    # (c) a default-closed neighbour's stretch held on the default's profile (role rule), in an open place's view
    found = None
    for U in D.units():
        if U.get('status') != 'closed' or U['pattern'] not in S.RULE_DEM + S.RULE_LINE or found: continue
        R = S.solve(D, U['id'], base)
        for ln in D.extract(U['id'])['lines']:
            o = R['lines'].get(ln['id'], {}); rl = o.get('role') or []
            ks = [k for k, r in enumerate(rl) if r == 'rule' and o['uid'][k] == U['id']]
            if len(ks) >= 8 and ks[-1] - ks[0] == len(ks) - 1:
                found = (U['id'], ln, ks[2], ks[5]); break
    uid, ln, ka, kb = found
    ok &= check(D, base, 'c', uid, ln, ka, kb, f'closed by default ({D.U[uid]["pattern"]}), roles rule')
    print('PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
