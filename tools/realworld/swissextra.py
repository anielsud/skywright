#!/usr/bin/env python3
"""Surveyed houses the map has no outline for, given one of their own (#1070): added at the end of a Swiss place's osm.json `buildings`, so that no other's number changes. Then swisshomes.py builds them.

  python3 tools/realworld/swissextra.py lauterbrunnen HOMES.pkl      (HOMES.pkl: as for swisshomes.py; once: a house with an outline isn't given another)

A house: LEAST m2 or more, TALL m or higher, clear of other outlines, of water, of rails and streams, and within NEAR m of a house the map has (the villages it has none of are another job: they have no streets either)."""
import json, os, pickle, sys, numpy as np
from collections import Counter
from shapely import STRtree, make_valid
from shapely.geometry import LineString, Point, Polygon
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import swisshomes as SH  # noqa: E402
LEAST, TALL, NEAR, OTHERS = 20, 2.2, 300, .1; KINDS = {'Gebaeude Einzelhaus', 'Hochhaus'}
def main():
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
