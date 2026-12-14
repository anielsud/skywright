"""A match answer ("Match heights with another road") holds two roads at one height where they run side by side.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_match.py

On a merge the page offers (solve_unit.merges: two unresolved roads within 6 m of each other for 15 m or more from a node
they share), the match over road A's side-by-side stretch with road B:
  - makes the two places one solve group;
  - holds every pair (a sample of A, the nearest point of B within 15 m) within 2 cm;
  - respects a pin on either road: a pin on A (and then one on B) at a paired point holds to 1 cm and the other road
    follows it there to 2 cm;
  - moves nothing beyond the next trusted reading: every sample it moves is in a part (bounded by trusted readings) that
    holds a pair, and no trusted reading moves;
  - deleting it gives back the previous solve exactly.
Fixtures come from the snapshot; the owner's answers.json is read, never written.
"""
import json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import data, solve_unit as S, answers as ANS


def key(GR):
    return json.dumps({k: GR[k] for k in ('lines', 'runs', 'crossings', 'level', 'warnings')}, sort_keys=True)


def finals(GR):
    """{global sample: final height} over every line of a group result (measured and solved), and {global sample: part}"""
    f, part = {}, {}
    for lid, (road, i0, n) in GR['meta'].items():
        o = GR['lines'][lid]
        for k in range(n):
            if o['final'][k] is not None: f.setdefault(i0 + k, o['final'][k])
            p = (o.get('part') or [None] * n)[k]
            if p is not None: part[i0 + k] = p
    return f, part


def solve(D, A, uid):
    return S.solve_group(D, S.group_of(D, uid, A), A)


def main():
    D = data.Data(); base = ANS.load()['answers']; ok = True
    cand = []
    for U in D.units():
        if U.get('status') != 'open': continue
        for m in S.merges(D, U['id']): cand.append((U['id'], m))
    # prefer a merge whose two roads are in different places solved apart (the match joins them), with some length
    def owners(uid, m):
        E = D.extract(uid); A = next(l for l in E['lines'] if l['id'] == m['a_line']); B = next(l for l in E['lines'] if l['id'] == m['b_line'])
        ua = {S._unit_at(D, A['i0'] + k) for k in range(m['ka'], m['kb'] + 1)} - {None}   # (places on A's stretch)
        ub = {S._unit_at(D, B['i0'] + k) for k in range(B['n'])} - {None}
        return E, A, B, ua, ub
    def answer(m, A):
        by = {}
        for k in range(m['ka'], m['kb'] + 1): by.setdefault(A['way'][k], []).append(A['wd'][k])
        return dict(id='test-match', kind='match', status='draft', stretches=[dict(way=w, from_m=min(d), to_m=max(d)) for w, d in by.items()], pins=[], match=dict(ways=m['b_ways']))
    # a merge worth matching: 5+ pairs, the two roads 0.1 to 2 m apart before (a merge, not a stack), preferably places solved
    # apart till now, the most pairs
    pick, seen = None, set()
    for uid, m in sorted(cand, key=lambda t: -t[1]['len_m']):
        kk = (m['node'], m['a_line'], m['b_line'])
        if m['len_m'] > 120 or kk in seen: continue
        seen.add(kk); E, A, B, ua, ub = owners(uid, m)
        if not ua or not ub: continue
        mt = answer(m, A); P = S.match_pairs(D, mt)
        if len(P) < 5: continue
        f0, _ = finals(solve(D, base, sorted(ua)[0]))
        d0 = max([abs(f0[p[0]] - ((1 - p[3]) * f0[p[1]] + p[3] * f0[p[2]])) for p in P if all(f0.get(q) is not None for q in p[:3])] or [0])
        apart = not (set(S.group_of(D, sorted(ua)[0], base)) & ub)
        if 0.1 <= d0 <= 2.0 and (pick is None or (apart, len(P)) > (pick[-1], pick[-3])): pick = (uid, m, E, A, B, ua, ub, mt, len(P), d0, apart)
        if pick and (pick[-1] and len(seen) > 25 or len(seen) > 40): break
    uid, m, E, A, B, ua, ub, mt, npairs, d0, apart = pick
    ua0 = sorted(ua)[0]; ub0 = sorted(ub)[0]
    nm = len({(q['node'], tuple(sorted((q['a_line'].split(':')[0], q['b_line'].split(':')[0])))) for _, q in cand})
    print(f'{nm} merges offered in open places\' views; the match: {m["a_name"]} ({"+".join(sorted(ua))}) with {m["b_name"]} ({"+".join(sorted(ub))}), {m["len_m"]} m, in {uid}\'s view; {d0:.2f} m apart before; {"two places solved apart till now" if apart else "one place"}')
    g0a, g0b = S.group_of(D, ua0, base), S.group_of(D, ub0, base)
    G0 = solve(D, base, ua0); f0, _ = finals(G0)
    A1 = base + [mt]; g1 = S.group_of(D, ua0, A1)
    print(f'  groups before: {"+".join(g0a)} and {"+".join(g0b)}; with the match: {"+".join(g1)}')
    ok &= ub0 in g1
    G1 = solve(D, A1, ua0); f1, part = finals(G1); M = next(q for q in G1['matches'] if q['answer'] == 'test-match')
    def hB(f, p):
        gA, g0, g1_, t = p[:4]; return None if f.get(g0) is None or f.get(g1_) is None else (1 - t) * f[g0] + t * f[g1_]
    diffs = [abs(f1[p[0]] - hB(f1, p)) for p in M['pairs'] if f1.get(p[0]) is not None and hB(f1, p) is not None]
    print(f'  {M["n"]} pairs; largest difference {max(diffs):.3f} m (report {M["max_diff_m"]}); before the match it was '
          f'{max([abs(f0[p[0]] - hB(f0, p)) for p in M["pairs"] if f0.get(p[0]) is not None and hB(f0, p) is not None] or [0]):.3f} m')
    ok &= bool(diffs) and max(diffs) <= 0.02 and len(diffs) == M['n']
    # locality: what moved is in a part holding a pair; trusted readings (not the places' own samples) do not move
    own1 = S.finals_by_index(G1); pp = {part.get(p[0]) for p in M['pairs']} | {part.get(p[1]) for p in M['pairs']}
    moved = [g for g in f1 if g in f0 and abs(f1[g] - f0[g]) > 1e-9]
    stray = [g for g in moved if part.get(g) not in pp]; tmoved = [g for g in moved if g not in own1]
    print(f'  moved {len(moved)} samples, outside the parts it ties {len(stray)}, trusted readings moved {len(tmoved)}')
    ok &= not stray and not tmoved
    # pins on either road, at the middle pair
    pm = M['pairs'][len(M['pairs']) // 2]; gA, gb0, gb1, t = pm[:4]
    def pin_at(g, h, pid):
        w, d = D.wd_at(g); return dict(id=pid, kind='pins', status='draft', stretches=[], pins=[dict(way=w, at_m=round(d, 2), h=round(h, 2))])
    hp = round(f1[gA] + 1.0, 2); A2 = A1 + [pin_at(gA, hp, 'test-match-pin-a')]; G2 = solve(D, A2, ua0); f2, _ = finals(G2)
    print(f'  pin on {m["a_name"]} at {hp} m: held {f2[gA]:.3f} m, {m["b_name"]} beside it {hB(f2, pm):.3f} m')
    ok &= abs(f2[gA] - hp) <= 0.01 and abs(hB(f2, pm) - hp) <= 0.02
    gB = gb0 if t < 0.5 else gb1
    if S._unit_at(D, gB):
        hq = round(f1[gB] - 1.0, 2); A3 = A1 + [pin_at(gB, hq, 'test-match-pin-b')]; G3 = solve(D, A3, ua0); f3, _ = finals(G3)
        pb = [p for p in M['pairs'] if gB in (p[1], p[2])]
        near = [abs(f3[p[0]] - hB(f3, p)) for p in pb]
        print(f'  pin on {m["b_name"]} at {hq} m: held {f3[gB]:.3f} m; {m["a_name"]} at the {len(pb)} pairs on it follows to {max(near):.3f} m')
        ok &= abs(f3[gB] - hq) <= 0.01 and bool(near) and max(near) <= 0.02
    # delete
    G4 = solve(D, base, ua0); same = key(G4) == key(G0) and S.group_of(D, ua0, base) == g0a
    print(f'  deleted: previous solve and groups exactly {same}'); ok &= same
    # two places solved apart till now: a match between their roads makes them one group (and only while it exists)
    for uid2, q in cand:
        E2, A2_, B2, qa, qb = owners(uid2, q)
        if not qa or not qb or set(S.group_of(D, sorted(qa)[0], base)) & qb: continue
        mq = answer(q, A2_); ga = sorted(qa)[0]; gb = sorted(qb)[0]
        g_with, g_after = S.group_of(D, ga, base + [mq]), S.group_of(D, ga, base)
        print(f'  {q["a_name"]} ({ga}) with {q["b_name"]} ({gb}): groups {"+".join(S.group_of(D, ga, base))} / {"+".join(S.group_of(D, gb, base))}; '
              f'with the match {"+".join(g_with)}; deleted again {"+".join(g_after)}')
        ok &= gb in g_with and gb not in g_after; break
    else: print('  (no merge between two places solved apart in the open places\' views)')
    print('PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
