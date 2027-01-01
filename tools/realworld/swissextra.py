#!/usr/bin/env python3
"""Surveyed houses the map has no outline for, given one of their own (#1070): added at the end of a Swiss place's osm.json `buildings`, so that no other's number changes. Then swisshomes.py builds them.

  python3 tools/realworld/swissextra.py lauterbrunnen HOMES.pkl      (HOMES.pkl: as for swisshomes.py; once: a house with an outline isn't given another)

A house: LEAST m2 or more, TALL m or higher, clear of other outlines, of water, of rails and streams, and within NEAR m of a house the map has (the villages it has none of are another job: they have no streets either).

  python3 tools/realworld/swissextra.py lauterbrunnen HOMES.pkl whole      a house that is larger than its outline: the map has only one wing of it, or each wing as a house of its own. swisshomes.py cuts a house off at its
outline, so wings were missing and the one that stood was open at its ends. Its outline becomes the whole house's; others it alone stands on stay in the list, and nothing stands on them."""
import json, os, pickle, sys, numpy as np
from collections import Counter
from shapely import STRtree, make_valid
from shapely.geometry import LineString, Point, Polygon
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import swisshomes as SH  # noqa: E402
LEAST, TALL, NEAR, OTHERS = 20, 2.2, 300, .1; KINDS = {'Gebaeude Einzelhaus', 'Hochhaus'}
def whole(id_, src):
    path = f'{SH.ROOT}/assets/real/{id_}/osm.json'; text = open(path).read(); O = json.loads(text); B = O['buildings']; H = pickle.load(open(src, 'rb')); SH.W['H'] = H; F = SH.many(SH.floor, range(len(H))); line = lambda q: LineString(np.reshape(q, (-1, 2)))
    I = [i for i, b in enumerate(B) if len(b[6]) >= 6]; P = [make_valid(Polygon(np.reshape(B[i][6], (-1, 2)))) for i in I]; T = STRtree(P); of = {}; wet = [line(r[2]).buffer(3) for r in O['rails'] if len(r[2]) >= 4] + [line(r[1:]).buffer(r[0] / 2 + 1) for r in O['streams'] if len(r) >= 5]; WT = STRtree(wet)
    for k, (h, f) in enumerate(zip(H, F)):   # (as swisshomes.py shares them out)
        if not f.area or not len(h['roof']) or 'unsichtbar' in h['kind'] or 'Unter' in h['kind']: continue
        a, j = max(((P[j].intersection(f).area, j) for j in T.query(f)), default=(0, -1))
        if j >= 0 and (a >= .4 * f.area or a >= .4 * P[j].area): of.setdefault(j, []).append(k)
    G = {j: SH.unary_union([F[k] for k in ks]) for j, ks in of.items()}; own = {j for j, g in G.items() if g.intersection(P[j]).area >= SH.COVER * P[j].area}; new = {}; sizes = []
    for j in sorted(own):
        if B[I[j]][0] == 3: continue   # (a church: its tower is the outline's)
        q = [int(i) for i in T.query(G[j]) if i != j]; f = G[j].difference(SH.unary_union([P[i].buffer(.3, join_style='mitre') for i in q if i in own])); off = f.difference(P[j].buffer(SH.REACH, join_style='mitre')); off = [p for p in SH.polys(off) if p.area > 15 and not any(wet[i].intersects(p) for i in WT.query(p))]
        if not off: continue
        part = [p for p in SH.polys(f.intersection(SH.unary_union([P[j].buffer(SH.REACH + .1, join_style='mitre'), *[p.buffer(.1) for p in off]]))) if p.area > 1]; g = SH.unary_union([P[j], *part]).buffer(.4, join_style='mitre').buffer(-.4, join_style='mitre'); g = max(SH.polys(g), key=lambda p: p.intersection(P[j]).area); g = Polygon(g.exterior).simplify(.25)
        if g.area < P[j].area + 12 or g.intersection(P[j]).area < .9 * P[j].area: continue
        c = np.array((g if Polygon(np.reshape(B[I[j]][6], (-1, 2))).exterior.is_ccw == g.exterior.is_ccw else g.reverse()).exterior.coords)[:-1]; new[I[j]] = [round(float(v), 1) for v in c.ravel()]; sizes.append((round(g.area - P[j].area), I[j], round(g.centroid.x), round(g.centroid.y)))
    for i, v in new.items(): B[i][6] = v
    open(path, 'w').write(json.dumps(O, separators=(',', ':'), ensure_ascii=False) + ('\n' if text.endswith('\n') else '')); print(len(new), 'outlines made whole; m2 more', sum(a for a, *_ in sizes)); print(sorted(sizes, reverse=True)[:30])
def main():
    if sys.argv[3:] == ['whole']: return whole(*sys.argv[1:3])
    id_, src = sys.argv[1:3]; path = f'{SH.ROOT}/assets/real/{id_}/osm.json'; text = open(path).read(); O = json.loads(text); B = O['buildings']; dump = lambda o: json.dumps(o, separators=(',', ':'), ensure_ascii=False)
    if dump(O) != text.rstrip('\n'): print('(the file is written another way than it was: the same numbers)')
    H = pickle.load(open(src, 'rb')); SH.W['H'] = H; F = SH.many(SH.floor, range(len(H))); line = lambda q: LineString(np.reshape(q, (-1, 2)))
    P = [make_valid(Polygon(np.reshape(b[6], (-1, 2)))) for b in B if len(b[6]) >= 6]; T = STRtree(P)
    wet = [line(r[2]).buffer(3) for r in O['rails'] if len(r[2]) >= 4] + [line(r[1:]).buffer(r[0] / 2 + 1) for r in O['streams'] if len(r) >= 5] + [make_valid(Polygon(np.reshape(r[1], (-1, 2)))) for r in O['lakes'] if len(r[1]) >= 6]; WT = STRtree(wet)
    why, new = Counter(), []
    for h, f in zip(H, F):
        if h['kind'] not in KINDS or not f.area or not len(h['roof']): continue
        q = T.query(f); on = [(P[j].intersection(f).area, P[j].area) for j in q]
        if any(a >= .4 * f.area or a >= .4 * b for a, b in on): continue
        y = np.concatenate(h['roof'])[:, 1].max() - (np.concatenate(h['wall'])[:, 1].min() if len(h['wall']) else np.concatenate(h['roof'])[:, 1].min())
        if f.area < LEAST or y < TALL: why['small'] += 1; continue
        if sum(a for a, _ in on) > OTHERS * f.area: why['on others'] += 1; continue
        if any(wet[j].intersects(f) for j in WT.query(f)): why['on rails or water'] += 1; continue
        if not len(T.query(f.centroid.buffer(NEAR))): why['in a place without houses'] += 1; continue
        g = f if f.geom_type == 'Polygon' else max(getattr(f, 'geoms', [f]), key=lambda p: p.area)
        if g.geom_type != 'Polygon': why['no outline'] += 1; continue
        new.append(Polygon(g.exterior).simplify(.25))
    # (two of them on one spot: the larger)
    new.sort(key=lambda p: -p.area); kept = []; NT = STRtree(new); gone = set()
    for i, p in enumerate(new):
        if i in gone: why['on one another'] += 1; continue
        gone |= {int(j) for j in NT.query(p) if j > i and new[j].intersection(p).area > OTHERS * new[j].area}; kept.append(p)
    for p in kept: B.append([0, -1.0, -1.0, -1, -1.0, 0.0, [round(float(v), 1) for q in list(p.exterior.coords)[:-1] for v in q]])
    open(path, 'w').write(dump(O) + ('\n' if text.endswith('\n') else '')); print(len(kept), 'houses given an outline;', dict(why))
if __name__ == '__main__': main()
