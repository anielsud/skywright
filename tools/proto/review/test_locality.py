"""Locality: what a change can move, and what it cannot.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_locality.py

Places that meet with no trusted reading between them are solved together (solve_unit.group_of), so the old guarantee "one
unit's answers never move another unit" no longer holds by design. Its right form, checked here:
  1. groups: wild answers on a neighbour B in A's window that is NOT in A's group (a pin 25 m up on every run, DEM, defer,
     surface) leave A's result identical, bit for bit, and move B (pairs found from OSM ways: the GWB approach, the Sheridan /
     Bruckner ramps, the Grand Concourse tunnel, the Verrazzano approach, the Lincoln Tunnel);
  2. trusted readings: inside a group the system falls apart into parts bounded by trusted readings; a wild pin in one part
     moves that part and leaves every sample of every other part identical, bit for bit;
  3. pins hold: the solved height at every saved pin is the pin's height (within 1 cm);
  4. meeting points agree: where two places' own roads meet at an OSM node, both get exactly one height there;
  5. the knock-on: a pin inside the Lincoln Tunnel tube, 15 m short of the portal node (not at it), moves the ramp of the
     other place at that node.
Also printed (not a pass condition): how far a change on one side of a pin still reaches past it (the curve is smooth through
pins, so it bends on to the next trusted reading).
Fixtures come from the snapshot (units found by OSM way, heights from the solve), so a new snapshot does not break them.
"""
import json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import data, solve_unit as S, answers as ANS

ANCHORS = [68325078,      # GWB approach (the TME), today's baked area
           1110318938,    # Sheridan / Bruckner post-scan ramps
           191951871,     # Grand Concourse short tunnel (closed by default 5)
           10670862,      # Verrazzano-Narrows Bridge approach, Staten Island (new area)
           60325668]      # Lincoln Tunnel north tube, Manhattan end (its portal node is shared with another place's ramp)
TUBE = 60325668


def key(R):
    return json.dumps({k: R[k] for k in ('lines', 'runs', 'crossings', 'level', 'warnings')}, sort_keys=True)


def pairs(D, base):
    out = []
    for w in ANCHORS:
        us = D.unit_for_way(w)
        if not us: continue
        A = us[0]; G = S.group_of(D, A, base); nb = [u for u in sorted(S.window_units(D, A)) if u not in G]
        out += [(A, B) for B in nb[:2]]
    return out


def b_answers(D, uid):
    E = D.extract(uid); R = S.solve(D, uid, []); out = []
    for i, r in enumerate(R['runs']):
        ln = next(l for l in E['lines'] if l['id'] == r['line'])
        ks = [k for k in range(ln['n']) if ln['unit'][k] and r['s0'] - 0.1 <= ln['s'][k] <= r['s1'] + 0.1]
        if not ks: continue
        k = ks[len(ks) // 2]
        st = [dict(way=ln['way'][q], from_m=ln['wd'][q] - 0.1, to_m=ln['wd'][q] + 0.1) for q in ks]
        out.append(dict(id=f'test-{uid}-pin-{i}', kind='pins', status='draft', stretches=st[:1], pins=[dict(way=ln['way'][k], at_m=ln['wd'][k], h=(ln['dem'][k] or 30) + 25.0)]))
        kind = ('use-dem', 'defer-to-game', 'level')[i % 3]
        a = dict(id=f'test-{uid}-{kind}-{i}', kind=kind, status='draft', stretches=st, pins=[])
        if kind == 'level': a['level'] = dict(surface='deck')
        out.append(a)
    return out


def own_samples(GR, D, members):
    """[(line, k, final, part, owner)] over the group's own samples"""
    E = D.extract_group(members); out = []
    for ln in E['lines']:
        o = GR['lines'][ln['id']]
        if not o.get('uid'): continue
        for k in range(ln['n']):
            if o['uid'][k] is not None: out.append((ln, k, o['final'][k], o['part'][k], o['uid'][k]))
    return out


def main():
    D = data.Data(); base = ANS.load()['answers']; ok = True
    # 1. other groups: untouched
    PAIRS = pairs(D, base); print('1. pairs (A, a neighbour in its window that is in another group):', PAIRS)
    if not PAIRS: print('FAIL: no neighbouring units found'); sys.exit(1)
    for A, B in PAIRS:
        G = S.group_of(D, A, base); EG = D.extract_group(G)
        nb = b_answers(D, B)
        touchA = [a['id'] for a in nb if S.touches(EG, a)]
        ra0, ra1 = S.solve(D, A, base), S.solve(D, A, base + nb)
        rb0, rb1 = S.solve(D, B, base), S.solve(D, B, base + nb)
        same_a = key(ra0) == key(ra1); moved_b = key(rb0) != key(rb1)
        print(f'   {A} (group {"+".join(G)}) vs {B} (group {"+".join(S.group_of(D, B, base))}): {len(nb)} wild answers on {B} '
              f'({len(touchA)} touching {A}\'s group); {A} unchanged: {same_a}; {B} changed: {moved_b}')
        ok &= same_a and moved_b and not touchA
    # 2. parts: a wild pin in one part moves nothing in another part of the same group
    print('2. parts bounded by trusted readings')
    for w in ANCHORS:
        us = D.unit_for_way(w)
        if not us: continue
        G = S.group_of(D, us[0], base); GR = S.solve_group(D, G, base); sm = own_samples(GR, D, G)
        parts = {}
        for q in sm:
            if q[3] is not None and q[2] is not None: parts.setdefault(q[3], []).append(q)
        if len(parts) < 2: print(f'   {"+".join(G)}: one part only, skipped'); continue
        P = max(parts, key=lambda p: len(parts[p])); ln, k, f, _, _ = parts[P][len(parts[P]) // 2]
        pin = dict(id='test-part-pin', kind='pins', status='draft', stretches=[], pins=[dict(way=ln['way'][k], at_m=ln['wd'][k], h=round(f + 5.0, 2))])
        GR2 = S.solve_group(D, G, base + [pin]); f2 = {(q[0]['id'], q[1]): q[2] for q in own_samples(GR2, D, G)}
        inside = sum(1 for q in parts[P] if f2[(q[0]['id'], q[1])] != q[2])
        outside = sum(1 for p, qs in parts.items() if p != P for q in qs if f2[(q[0]['id'], q[1])] != q[2])
        n_out = sum(len(qs) for p, qs in parts.items() if p != P)
        print(f'   {"+".join(G)}: {len(parts)} parts; pin +5 m in a part of {len(parts[P])} samples moved {inside} of them; '
              f'samples moved in the other parts: {outside} of {n_out}')
        ok &= inside > 0 and outside == 0
    # 3. pins hold
    held, bad, conf = 0, [], set()
    for a in base:
        for p in a.get('pins', []):
            for uid in D.unit_for_way(p['way'])[:1]:
                G = S.group_of(D, uid, base); GR = S.solve_group(D, G, base)
                if any(q['answer'] == a['id'] and q['way'] == p['way'] and q['at_m'] == p['at_m'] for q in GR['pins_ignored']): continue
                cf = [c for c in GR['pin_conflicts'] if any(q['answer'] == a['id'] and q['way'] == p['way'] and q['at_m'] == p['at_m'] for q in c['pins'])]
                if cf: conf.add(json.dumps(cf[0], sort_keys=True)); continue
                E = D.extract_group(G); hs = []
                for ln in E['lines']:
                    s = S.station(ln, p['way'], p['at_m']); o = GR['lines'][ln['id']]
                    if s is None or 'nodes' not in o: continue
                    hs += [h for q, h in o['nodes'] if abs(q - s) < 0.31]
                if not hs: continue
                held += 1
                if min(abs(h - p['h']) for h in hs) > 0.01: bad.append((a['id'], p['way'], p['at_m'], p['h'], hs[:2]))
    print(f'3. saved pins held at their height: {held} checked, {len(bad)} off by more than 1 cm {bad[:3]}'); ok &= held > 0 and not bad
    for c in sorted(conf):   # (not a failure: the owner's answer asks two heights of one point; the page warns)
        c = json.loads(c); print(f'   pins at one junction that disagree (it takes {c["h"]} m; the page warns): ' + ', '.join(f'{q["answer"]} #{q["way"]}@{q["at_m"]} {q["h"]} m' for q in c['pins']))
    # 4. meeting points agree
    agree, disagree = 0, []
    for w in ANCHORS:
        us = D.unit_for_way(w)
        if not us: continue
        G = S.group_of(D, us[0], base); GR = S.solve_group(D, G, base); E = D.extract_group(G)
        for j in E['joins']:
            vals = []
            for li, sr in j['at']:
                ln = E['lines'][li]; o = GR['lines'][ln['id']]
                if not o.get('uid'): continue
                ks = [k for k in range(ln['n']) if abs(ln['s'][k] - sr) < 0.3 and o['uid'][k] is not None and o['final'][k] is not None]
                vals += [(o['uid'][k], o['final'][k]) for k in ks]
            if len(vals) < 2: continue
            agree += 1
            if len({v for _, v in vals}) > 1: disagree.append((j['node'], vals))
    print(f'4. shared nodes of the units\' own roads: {agree}, with more than one height: {len(disagree)} {disagree[:2]}'); ok &= agree > 0 and not disagree
    # 5. the knock-on, Lincoln Tunnel portal
    A = D.unit_for_way(TUBE)[0]; G = S.group_of(D, A, base); others = [u for u in G if u != A]
    print(f'5. {A} is solved together with {others}')
    if not others: print('   FAIL: the tube\'s place is alone'); ok = False
    else:
        B = others[0]; E = D.extract_group(G); GR0 = S.solve_group(D, G, base)
        node = next(j for j in E['joins'] if {E['lines'][li]['owner'][min(range(E['lines'][li]['n']), key=lambda k: abs(E['lines'][li]['s'][k] - sr))] for li, sr in j['at']} >= {A, B})
        la, sa = next((E['lines'][li], sr) for li, sr in node['at'] if TUBE in E['lines'][li]['way'])
        kn = min(range(la['n']), key=lambda k: abs(la['s'][k] - sa)); step = -1 if kn > 0 and la['unit'][kn - 1] else 1
        k = kn + 3 * step; f0 = GR0['lines'][la['id']]['final'][k]
        pin = dict(id='test-knock-pin', kind='pins', status='draft', stretches=[], pins=[dict(way=la['way'][k], at_m=la['wd'][k], h=round(f0 + 2.0, 2))])
        rb0, rb1 = S.solve(D, B, base), S.solve(D, B, base + [pin]); ra1 = S.solve(D, A, base + [pin])
        EB = D.extract(B); mv = 0.0; atB = None
        for ln in EB['lines']:
            a0, a1 = rb0['lines'][ln['id']], rb1['lines'][ln['id']]
            for q in range(ln['n']):
                if ln['unit'][q] and a0['final'][q] is not None and a1['final'][q] is not None:
                    mv = max(mv, abs(a1['final'][q] - a0['final'][q]))
                    if ln['i0'] + q == la['i0'] + kn or any(abs(ln['s'][q] - sr) < 0.3 for nid, sr, w_, d_ in ln['nodes'] if nid == node['node']): atB = (a0['final'][q], a1['final'][q])
        ta = ra1['lines'][next(l['id'] for l in D.extract(A)['lines'] if l['road'] == la['road'] and l['i0'] <= la['i0'] + kn < l['i0'] + l['n'])]
        kA = la['i0'] + kn - next(l['i0'] for l in D.extract(A)['lines'] if l['road'] == la['road'] and l['i0'] <= la['i0'] + kn < l['i0'] + l['n'])
        print(f'   pin {abs(la["s"][k] - sa):.0f} m inside {A} (+2 m, not at the node): {B}\'s own road moves {mv:.2f} m (its node sample '
              f'{atB[0] if atB else "-"} -> {atB[1] if atB else "-"} m; {A} at the node {ta["final"][kA]} m)')
        ok &= mv > 0 and atB is not None and atB[1] == ta['final'][kA]
        # (informational) past a pin: a second pin on the tube, the change moves the far side of the first pin
        tl = next(l for l in E['lines'] if TUBE in l['way'] and l['in_unit']); ks = [q for q in range(tl['n']) if tl['unit'][q]]
        if len(ks) > 40:
            km, kq = ks[len(ks) // 2], ks[len(ks) // 4]; fm = GR0['lines'][tl['id']]['final']
            p1 = dict(id='t-p1', kind='pins', status='draft', stretches=[], pins=[dict(way=tl['way'][km], at_m=tl['wd'][km], h=fm[km])])
            p2 = dict(id='t-p2', kind='pins', status='draft', stretches=[], pins=[dict(way=tl['way'][kq], at_m=tl['wd'][kq], h=round(fm[kq] + 2.0, 2))])
            g1 = S.solve_group(D, G, base + [p1])['lines'][tl['id']]['final']; g2 = S.solve_group(D, G, base + [p1, p2])['lines'][tl['id']]['final']
            side = range(km + 1, ks[-1] + 1) if kq < km else range(ks[0], km)
            far = max(abs(g2[q] - g1[q]) for q in side if g1[q] is not None and g2[q] is not None)
            print(f'   (past a pin: with a pin held at the tube\'s middle, a +2 m pin on one side moves the far side by up to {far:.2f} m)')
    print('PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
