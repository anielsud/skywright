"""Roads reach their end nodes (data.Data._node_points): the R0869 case, Morris Avenue and East 175th Street ending at one
OSM node whose only scan sample was East 175th Street's.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_nodes.py

  (a) without the fix (REVIEW_NODE_FIX=0's loader): the road stops one step short of the node and the node is no join;
  (b) with it: the road's line ends AT the node (drawing and chart), the node is a join of the place, and the solve gives
      both roads one height there;
  (c) citywide: every road starts and ends with a sample at its end nodes (so a line that reaches the road's end lists
      the end node, and a node two roads of a place share is a join whichever road the scan sample there belongs to).
Fixture: Morris Avenue's last way 359243368 at node 368460 if the snapshot still has it so, else the first place with such
an end (so it survives a snapshot change).
"""
import os, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import numpy as np
import data, solve_unit as S, answers as ANS
OK = True


def check(cond, what):
    global OK
    print(('  ok   ' if cond else '  FAIL ') + what); OK &= bool(cond)


def node_xz(D, nid):
    for w in D.ways:
        nn = list(np.asarray(w['nidx']))
        if nid in nn: k = nn.index(nid); return float(w['x'][k]), float(w['z'][k])


def end_line(E, road):
    return next((l for l in E['lines'] if l['road'] == road), None)


def main():
    D = data.Data(); base = ANS.load()['answers']
    rep = D.node_fix; print(f'node points added: {rep}')
    # the fixture: an added end sample copied from another road's sample at the node, on a road of a place
    cand = []
    for g in np.flatnonzero(D.added == 1):
        r = int(D.road[g])
        if g != D.ren[r] - 1: continue
        u = D.X['unit'][g]; uq = int(u) if u >= 0 else int(D.X['unit'][g - 1])
        if uq < 0: continue
        cand.append((D.unit_ids[uq], int(g), r))
    want = [c for c in cand if 359243368 == int(D.wid[D.O['wi'][c[1]]])]
    uid, g, r = (want or cand)[0]
    E = D.extract(uid); ln = end_line(E, r)
    nid = next(n for n, sr, w, d in ln['nodes'] if abs(sr - D.s[g]) < 0.01)
    nx, nz = node_xz(D, nid); other = [l for l in E['lines'] if l['road'] != r and any(n == nid for n, *_ in l['nodes'])]
    print(f'fixture: {uid}, {ln["name"]} (road {r}) ends at node {nid}; also there: {[l["name"] for l in other]}')
    print('(a) without the fix')
    data.NODE_FIX = False; D0 = data.Data(); data.NODE_FIX = True
    E0 = D0.extract(uid); l0 = end_line(E0, r)
    gap = float(np.hypot(l0['x'][-1] - nx, l0['z'][-1] - nz))
    check(gap > 1.0, f'{l0["name"]} stopped {gap:.1f} m short of the node')
    check(nid not in [j['node'] for j in E0['joins']], f'node {nid} was no join')
    del D0
    print('(b) with the fix')
    check(abs(ln['x'][-1] - nx) < 0.05 and abs(ln['z'][-1] - nz) < 0.05, f'{ln["name"]} ends at the node ({ln["x"][-1]}, {ln["z"][-1]})')
    check(nid in [j['node'] for j in E['joins']], f'node {nid} is a join of {uid}')
    R = S.solve(D, uid, base); hs = []
    for l in [ln] + other:
        f = R['lines'][l['id']]['final']; k = min(range(l['n']), key=lambda k: abs(l['x'][k] - nx) + abs(l['z'][k] - nz)); hs.append((l['name'], f[k]))
    check(all(h is not None for _, h in hs) and max(h for _, h in hs) - min(h for _, h in hs) < 0.01, f'one height at the node: {hs}')
    print('(c) citywide')
    short = 0
    for r2, seq in enumerate(D.road_ways):
        Lr = sum(D.ways[wj]['len'] for wj, _, _ in seq)
        if abs(D.s[D.ren[r2] - 1] - Lr) > 0.3 or D.s[D.rst[r2]] > 0.3: short += 1
    check(short == 0, f'roads whose samples stop short of an end: {short}')
    nb = sum(1 for g in np.flatnonzero(D.added > 0) if D.added[g] and g not in (D.rst[D.road[g]], D.ren[D.road[g]] - 1))
    print(f'  ({rep["road_ends"]} road ends and {nb} way ends inside roads had no sample of their road; each has one now)')
    print('PASS' if OK else 'FAIL'); sys.exit(0 if OK else 1)


if __name__ == '__main__':
    main()
