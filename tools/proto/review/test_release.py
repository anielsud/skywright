"""A release ("this reading is wrong here") frees the samples, moves the fixed end, and deleting it restores the solve exactly.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_release.py

On the Lincoln Tunnel's north tube (the unit holding OSM way 60325668). Its Manhattan portal sample used to read the street
above (about 9.9 m) and the two ramps that start at the same OSM node started with the same reading; since 2026-12-13 the
stage 1 rule observed.py over_end() drops those readings upstream (units.py over bit 8, the reading kept in h_over). Checks:
  - upstream: the portal sample on the tube and the node samples of both ramps are hidden, flagged bit 8, their dropped
    reading about 9.9 m; with no answers the unit's steepest grade is under the warning limit (it was 101%);
  - a release of the ramp to West 40th Street from the node to its first reading (here a true reading, -0.7 m: the owner may
    still say a reading is wrong) frees that sample (a soft measured end becomes one of the unit's own solved samples although
    it was not one of the unit's samples before) and the fixed end moves out (the unit leans on the ramp's next readings);
  - the steepest grade stays under the limit;
  - the other unit at that node (the second ramp) sees the release and a pin put at the node;
  - a neighbouring unit that does not share the node is unchanged (locality);
  - deleting the release gives back the previous solve, bit for bit.
"""
import json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import numpy as np
import data, solve_unit as S, answers as ANS

TUNNEL_WAY = 60325668     # Lincoln Tunnel north tube, Manhattan end
RAMP_WAY = 5669218        # ramp from Lincoln Tunnel to West 40th Street (same unit)
OTHER_RAMP = 5669356      # the second ramp that starts at the portal node


def key(R):
    return json.dumps({k: R[k] for k in ('lines', 'runs', 'crossings', 'level', 'warnings')}, sort_keys=True)


def main():
    D = data.Data(); base = [a for a in ANS.load()['answers'] if a['kind'] != 'release']; ok = True
    uid = D.unit_for_way(TUNNEL_WAY)[0]; E = D.extract(uid)
    ln = next(l for l in E['lines'] if l['in_unit'] and TUNNEL_WAY in l['way'])
    # upstream: the portal (the tube's last sample on the line) and the ramps' node samples
    k = max(q for q in range(ln['n']) if ln['way'][q] == TUNNEL_WAY)
    rl = next(l for l in E['lines'] if RAMP_WAY in l['way']); r0 = rl['way'].index(RAMP_WAY)
    ol = next((l for l in E['lines'] if OTHER_RAMP in l['way']), None)
    ends = [(ln, k), (rl, r0)] + ([(ol, ol['way'].index(OTHER_RAMP))] if ol else [])
    for l_, q in ends:
        print(f'  {l_["name"][:40]}: node sample verdict {l_["verdict"][q]}, over bits {l_["over"][q]}, dropped reading {l_["dropped"][q]}')
        ok &= l_['verdict'][q] == 3 and bool(l_['over'][q] & 8) and l_['dropped'][q] is not None and abs(l_['dropped'][q] - 9.9) < 0.5
    R0 = S.solve(D, uid, base); g0 = R0['summary']['max_grade_pct']
    print(f'{uid}: steepest grade with no release {g0}% (limit {100 * S.GRADE_MAX:g}%)'); ok &= abs(g0) < 100 * S.GRADE_MAX
    # the release: the ramp from the node to its first reading
    m = next(q for q in range(r0 + 1, rl['n']) if rl['way'][q] == RAMP_WAY and rl['verdict'][q] in (1, 2))
    rel = dict(id='test-release', kind='release', status='draft', stretches=[dict(way=RAMP_WAY, from_m=min(rl['wd'][r0], rl['wd'][m]), to_m=max(rl['wd'][r0], rl['wd'][m]))], pins=[])
    R1 = S.solve(D, uid, base + [rel]); R2 = S.solve(D, uid, base)
    L0, L1 = R0['lines'][rl['id']], R1['lines'][rl['id']]
    print(f'  ramp reading {m} ({rl["h"][m]} m, state {rl["state"][m]}): role {L0["role"][m]} -> {L1["role"][m]}; final {L0["final"][m]} -> {L1["final"][m]}')
    ok &= L0['role'][m] == 'meas' and L1['role'][m] == 'free' and L1['unit'][m] and not rl['unit'][m] and L1['final'][m] is not None
    meas0 = [q for q, r in enumerate(L0['role'] or []) if r == 'meas']; meas1 = [q for q, r in enumerate(L1['role'] or []) if r == 'meas']
    print(f'  ramp samples held as measured: {meas0[:6]} -> {meas1[:6]}')
    ok &= bool(meas1) and min(meas1) > m >= min(meas0)
    g1 = R1['summary']['max_grade_pct']
    print(f'  steepest grade {g0}% -> {g1}%; released by: {R1["released"]}')
    ok &= abs(g1) < 100 * S.GRADE_MAX and R1['released'] == ['test-release']
    same = key(R0) == key(R2); print(f'  delete restores the previous solve exactly: {same}'); ok &= same
    # shared node: the other ramp's unit at the portal node sees the release and a pin at the node
    others = sorted({D.unit_ids[int(D.X['unit'][i])] for l in E['lines'] for i in range(l['i0'], l['i0'] + l['n'])
                     if D.X['unit'][i] >= 0 and D.unit_ids[int(D.X['unit'][i])] != uid})
    node_units = [u for u in others if S.touches(D.extract(u), rel)]
    pin = dict(id='test-node-pin', kind='pins', status='draft', stretches=[], pins=[dict(way=RAMP_WAY, at_m=0.0, h=-1.0)])
    for u in node_units:
        B0, B1 = S.solve(D, u, base), S.solve(D, u, base + [rel, pin])
        used = [p for p in B1['pins_used'] if p['answer'] == 'test-node-pin']
        print(f'  {u} (shares the node): sees the release {"test-release" in B1["released"]}, the node pin used {bool(used)}; '
              f'steepest {B0["summary"]["max_grade_pct"]}% -> {B1["summary"]["max_grade_pct"]}%')
        ok &= 'test-release' in B1['released'] and bool(used)
    ok &= bool(node_units)
    for u in [q for q in others if q not in node_units][:2]:
        same = key(S.solve(D, u, base)) == key(S.solve(D, u, base + [rel, pin]))
        print(f'  {u} (no shared node): unchanged {same}'); ok &= same
    print('PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
