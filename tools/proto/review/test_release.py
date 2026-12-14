"""A release ("this reading is wrong here") frees the samples, moves the fixed end, and deleting it restores the solve exactly.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_release.py

On the Lincoln Tunnel's north tube (the unit holding OSM way 60325668): its Manhattan portal sample reads the street above
(about 9.9 m, state ground) and the ramp it joins at the same OSM node starts with the same reading. Checks:
  - the release frees the portal sample (it was a soft measured end, it becomes one of the unit's own solved samples although
    it was not one of the unit's samples before) and the fixed end moves out (the unit leans on the ramp's next readings);
  - the steepest grade on the unit falls under the warning limit;
  - the other unit at that node (the second ramp) sees the release and a pin put at the node;
  - a neighbouring unit that does not share the node is unchanged (locality);
  - deleting the release gives back the previous solve, bit for bit.
"""
import json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import data, solve_unit as S, answers as ANS

TUNNEL_WAY = 60325668     # Lincoln Tunnel north tube, Manhattan end
RAMP_WAY = 5669218        # ramp from Lincoln Tunnel to West 40th Street (same unit)


def key(R):
    return json.dumps({k: R[k] for k in ('lines', 'runs', 'crossings', 'level', 'warnings')}, sort_keys=True)


def main():
    D = data.Data(); base = [a for a in ANS.load()['answers'] if a['kind'] != 'release']; ok = True
    uid = D.unit_for_way(TUNNEL_WAY)[0]; E = D.extract(uid)
    ln = next(l for l in E['lines'] if l['in_unit'] and TUNNEL_WAY in l['way'])
    # the portal: the first sample past the unit's run on the tunnel way, with a reading
    k = next(q for q in range(ln['n'] - 1, 0, -1) if ln['unit'][q - 1] and not ln['unit'][q] and ln['way'][q] == TUNNEL_WAY)
    rl = next(l for l in E['lines'] if RAMP_WAY in l['way'])
    rel = dict(id='test-release', kind='release', status='draft', stretches=[dict(way=TUNNEL_WAY, from_m=ln['wd'][k], to_m=ln['wd'][k]),
                                                                              dict(way=RAMP_WAY, from_m=0.0, to_m=0.0)], pins=[])
    R0 = S.solve(D, uid, base); R1 = S.solve(D, uid, base + [rel]); R2 = S.solve(D, uid, base)
    L0, L1 = R0['lines'][ln['id']], R1['lines'][ln['id']]
    print(f'{uid}: portal sample {k} reads {ln["h"][k]} m (state {ln["state"][k]}); role {L0["role"][k]} -> {L1["role"][k]}; '
          f'final {L0["final"][k]} -> {L1["final"][k]}')
    ok &= L0['role'][k] == 'meas' and L1['role'][k] == 'free' and L1['unit'][k] and not ln['unit'][k]
    ok &= L1['final'][k] is not None and abs(L1['final'][k] - ln['h'][k]) > 3
    # the fixed end moved out: the ramp's readings beyond its released start are now what holds the tunnel's end
    ramp_meas0 = [q for q, r in enumerate(R0['lines'][rl['id']]['role'] or []) if r == 'meas']
    ramp_meas1 = [q for q, r in enumerate(R1['lines'][rl['id']]['role'] or []) if r == 'meas']
    print(f'  ramp samples held as measured: {ramp_meas0} -> {ramp_meas1}')
    ok &= bool(ramp_meas1) and min(ramp_meas1) >= 2
    g0, g1 = R0['summary']['max_grade_pct'], R1['summary']['max_grade_pct']
    print(f'  steepest grade {g0}% -> {g1}%; released by: {R1["released"]}')
    ok &= g1 < 100 * S.GRADE_MAX < g0 and R1['released'] == ['test-release']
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
