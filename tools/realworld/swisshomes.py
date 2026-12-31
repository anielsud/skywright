#!/usr/bin/env python3
"""A Swiss place's houses as they were surveyed: swisstopo's swissBUILDINGS3D 3.0 (open data, free use with its source named), every roof and wall of each, made small and put with the place's own
footprints (osm.json `buildings`): assets/real/<id>/homes.bin.gz, which kern/realHomes.h reads and kern/village.h builds.

  python3 tools/realworld/swisshomes.py lauterbrunnen HOMES.pkl      (HOMES.pkl: the survey's houses, swissgml.py)

A survey's face is many triangles: those in one plane are one outline here, corners less than FINE m off a straight line left out. What is smaller than LEAST (a chimney's sides) is left out.
A footprint's houses are those of the survey that lie mostly on it; it is built of them if they cover COVER of it. All others are built as before.

homes.bin: 'SKH1', u32 how many houses, u32 how many faces, u32 how many corners; a house: u32 its footprint's number, f32 x, z (its middle), f32 the ground's height there by the survey, u32 its first
face, u16 roofs, u16 walls, u8 x 3 its roof's colour (as swisstopo's photograph has it), u8 1 if a garden's edge comes after its walls, at y 0; a face: u8 how many corners, u8 what (0 roof, 1 wall, 2 garden), u16 0; a corner: i16 x, y, z, cm x 2, from the house's middle and ground. Roofs run anticlockwise from above, walls from outside."""
import gzip, json, math, os, pickle, struct, sys, numpy as np
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from multiprocessing import get_context
from shapely import STRtree, make_valid, contains_xy, points, distance
from shapely.geometry import Polygon, MultiPolygon, LineString
from shapely.ops import unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import phototiles as PT  # noqa: E402
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); FINE, LEAST, COVER, REACH, Q = .12, {0: .8, 1: .7}, .5, 4, .02
polys = lambda g: [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if isinstance(p, Polygon) and p.area > 0]
# the wall under a gable that the survey has a roof for and no wall (a cross gable that begins above the eaves): from its two eaves' ends to its peak, a little back from the roof's edge
def ends(roof, wall):
    def outer(k, a, b):
        m = (a + b) / 2
        for q, f in enumerate(roof):
            if q == k: continue
            for c, d in zip(f, np.roll(f, -1, 0)):
                e = d - c; t = np.clip((m - c) @ e / max(e @ e, 1e-9), 0, 1)
                if np.linalg.norm(c + e * t - m) < .25: return False
        return True
    E = []
    for k, f in enumerate(roof):
        for a, b in zip(f, np.roll(f, -1, 0)):
            l = np.hypot(*(b - a)[[0, 2]]); s = abs(b[1] - a[1]) / max(l, 1e-6)
            if l > 1 and .15 < s < 3 and outer(k, a, b): E.append((k, *((a, b) if a[1] > b[1] else (b, a))))
    P = [(np.cross(w[1] - w[0], w[2] - w[1]), w) for w in wall]; out = []
    for i, (k, p, a) in enumerate(E):
        for q, r, b in E[i + 1:]:
            if q == k or np.linalg.norm(p - r) > .4: continue
            u, v = (a - p)[[0, 2]], (b - p)[[0, 2]]; u, v = u / np.linalg.norm(u), v / np.linalg.norm(v)
            if u @ v > -.97 or abs(a[1] - b[1]) > 1.2: continue
            low = max(a[1], b[1]); a_, b_ = (p + (x - p) * (p[1] - low) / (p[1] - x[1]) for x in (a, b)); d = (b_ - a_)[[0, 2]]; d /= np.linalg.norm(d); n = np.array([-d[1], d[0]]); c = np.concatenate([roof[k], roof[q]])[:, [0, 2]].mean(0)
            if (p[[0, 2]] - c) @ n < 0: n = -n; a_, b_ = b_, a_
            has = False
            for w in wall:
                m = np.zeros(3)
                for x, y in zip(w, np.roll(w, -1, 0)): m += np.cross(x, y)
                m = m[[0, 2]] / max(np.hypot(*m[[0, 2]]), 1e-9); off = (w[0][[0, 2]] - p[[0, 2]]) @ n; t = (w[:, [0, 2]] - p[[0, 2]]) @ d
                if abs(m @ n) > .9 and -3.2 < off < .5 and t.min() < 0 < t.max() and w[:, 1].max() > p[1] - .35 * (p[1] - low): has = True; break
            if has: continue
            back = np.array([-n[0], 0, -n[1]]) * .55; down = np.array([0, -.12, 0]); g = np.array([a_, b_, p]) + back + down; m = np.cross(g[1] - g[0], g[2] - g[0])
            out.append(g if m[[0, 2]] @ n > 0 else g[[1, 0, 2]])
    return out
# a dwelling's garden: a yard round it, kept off its neighbours, the railway and the water (the streets are the game's to keep off: chalets.h), for some of them
def garden(j, at, P, tree, others, wet, wtree):
    p = P[j]; q = p.minimum_rotated_rectangle; h = (int(at[0] * 10) * 73856093 ^ int(at[1] * 10) * 19349663) & 0xffff
    if not 55 < p.area < 320 or h % 100 >= 46: return None
    g = q.buffer(3.2 + (h >> 7) % 5 * .7, join_style='mitre')
    for k in tree.query(g):
        if k != j: g = g.difference(P[k].buffer(1.6, join_style='mitre'))
    for k in wtree.query(g): g = g.difference(wet[k])
    g = max(polys(g.buffer(-.8, join_style='mitre').buffer(.8, join_style='mitre')) or [Polygon()], key=lambda a: a.area).simplify(.6); return np.array(g.exterior.coords)[:-1] if g.area > 1.7 * p.area and len(g.exterior.coords) < 24 and g.contains(p.centroid) else None
# the roof's colour: the middle of what the photograph shows of it, half a metre in from its edges
def colour(L, faces):
    g = unary_union([make_valid(Polygon(f[:, [0, 2]])) for f in faces]); g = g.buffer(-.7) if g.buffer(-.7).area > 4 else g; x0, z0, x1, z1 = g.bounds; d = .4; n = int(max(x1 - x0, z1 - z0) / d) + 2
    p, _ = PT.swiss(L, x0, z0, n, d); t = (np.arange(n) + .5) * d; X, Z = np.meshgrid(x0 + t, z0 + t); q = p[contains_xy(g, X, Z)]; return np.median(q, 0) if len(q) else np.array([110, 100, 92.])
# triangles that lie in one plane, as outlines. -> [corners x 3]
def planes(tris, wall):
    T = np.array([t[:3] for t in tris], float); n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); a = np.linalg.norm(n, axis=1); k = a > .02; T, n = T[k], n[k] / a[k, None]; a = a[k]; out = []; left = np.ones(len(T), bool); order = np.argsort(-a)
    if not wall: n[n[:, 1] < 0] *= -1
    for i in order:
        if not left[i]: continue
        c = n[i]; d = T[i].mean(0) @ c; near = left & (n @ c > (.985 if wall else .992)) & (np.abs(T @ c - d).max(1) < (.12 if wall else .15))
        if not near.any(): left[i] = False; continue
        left[near] = False; g = T[near]; w = a[near]; c = (n[near] * w[:, None]).sum(0); c /= np.linalg.norm(c); d = (g.mean(1) @ c * w).sum() / w.sum()
        if wall:
            u = np.array([c[2], 0, -c[0]]); l = np.linalg.norm(u)
            if l < .5: continue
            u /= l; e = c * d; to = lambda p: np.stack([p @ u, p[..., 1]], -1); back = lambda q: np.array([u * s + np.array([c[0], 0, c[2]]) / l / l * d + [0, h, 0] for s, h in q])
        else:
            if c[1] < .1: continue
            to = lambda p: np.stack([p[..., 0], -p[..., 2]], -1); back = lambda q: np.array([[x, (d - c[0] * x + c[2] * z) / c[1], -z] for x, z in q])
        for p in polys(unary_union([make_valid(Polygon(q)).buffer(.03, join_style='mitre') for q in to(g)]).buffer(-.03, join_style='mitre')):
            p = p.simplify(FINE)
            for p in polys(p):
                if p.area < LEAST[wall]: continue
                q = np.array(p.exterior.coords)[:-1]; q = q if p.exterior.is_ccw else q[::-1]
                if len(q) < 3 or len(q) > 250: continue
                out.append(back(q))
    return out
def trim(roof, wall, Z):
    """What of a house lies within Z, a few metres round its footprint on the map (its platform's canopy or its neighbour goes on past it): the roofs cut there, the walls beyond left out."""
    out, cut = [], 0
    for r in roof:
        if distance(points(r[:, 0], r[:, 2]), Z).max() < .05: out.append(r); continue
        cut = 1; A = np.c_[r[:, 0] - r[0, 0], r[:, 2] - r[0, 2], np.ones(len(r))]; k = np.linalg.lstsq(A, r[:, 1], rcond=None)[0]
        for p in polys(make_valid(Polygon(r[:, [0, 2]])).intersection(Z)):
            if p.area < LEAST[0]: continue
            q = np.array((p if p.exterior.is_ccw else p.reverse()).exterior.coords)[:-1]; out.append(np.c_[q[:, 0], (q[:, 0] - r[0, 0]) * k[0] + (q[:, 1] - r[0, 2]) * k[1] + k[2], q[:, 1]])
    in_ = [distance(points(w[:, 0].mean(), w[:, 2].mean()), Z) < .05 for w in wall]
    return out, [w for w, i in zip(wall, in_) if i], int(cut or not all(in_))
# a floor's outline; and all of one footprint's house (W: what main has read, there in every process begun after it)
W = {}
def floor(k): t = [Polygon(np.array(f)[:, [0, 2]]) for f in W['H'][k]['floor']]; return unary_union([make_valid(p).buffer(.02) for p in t if p.area > .01]) if t else Polygon()
def made(j):
    H, F, P, ks = W['H'], W['F'], W['P'], W['of'][j]
    if unary_union([F[k] for k in ks]).intersection(P[j]).area < COVER * P[j].area: return 'footprint not covered'
    roof = planes(sum((list(H[k]['roof']) for k in ks), []), 0); wall = planes(sum((list(H[k]['wall']) for k in ks), []), 1)
    roof, wall, cut = trim(roof, wall, P[j].buffer(REACH, join_style='mitre'))
    if not roof or not wall: return 'nothing left'
    more = ends(roof, wall); wall += more; c = np.concatenate(roof + wall); x, z = (c[:, 0].min() + c[:, 0].max()) / 2, (c[:, 2].min() + c[:, 2].max()) / 2; y = min(np.concatenate([np.array(t) for k in ks for t in H[k]['floor']])[:, 1])
    return roof, wall, len(more), cut, x, y, z, garden(j, (x, z), P, W['tree'], P, W['wet'], W['wtree'])
def many(f, L):
    with ProcessPoolExecutor(6, mp_context=get_context('fork')) as ex: return list(ex.map(f, L, chunksize=64))
def main():
    id_, src = sys.argv[1:3]; PL = {**PT.B.LOCS[id_], 'id': id_}; B = json.load(open(f'{ROOT}/assets/real/{id_}/osm.json'))['buildings']; H = pickle.load(open(src, 'rb')); W['H'] = H; F = many(floor, range(len(H)))
    at = np.array([(np.mean(b[6][::2]), np.mean(b[6][1::2])) for b in B]); lo = np.min([f.bounds[:2] for f in F if f.area], 0) - 80; hi = np.max([f.bounds[2:] for f in F if f.area], 0) + 80
    I = [i for i in np.nonzero(((at > lo) & (at < hi)).all(1))[0] if len(B[i][6]) >= 6]; P = [make_valid(Polygon(np.reshape(B[i][6], (-1, 2)))) for i in I]; tree = STRtree(P); of = {}; none = Counter()
    for k, (h, f) in enumerate(zip(H, F)):
        if not f.area or not len(h['roof']) or 'unsichtbar' in h['kind'] or 'Unter' in h['kind']: none['no house: ' + h['kind']] += 1; continue
        best = max(((P[j].intersection(f).area, j) for j in tree.query(f)), default=(0, -1))
        if best[0] < .4 * f.area and best[0] < .4 * (P[best[1]].area if best[1] >= 0 else 1e9): none['on no footprint'] += 1; continue
        of.setdefault(best[1], []).append(k)
    O = json.load(open(f'{ROOT}/assets/real/{id_}/osm.json')); line = lambda q: LineString(np.reshape(q, (-1, 2))); wet = [line(r[2]).buffer(4.5) for r in O['rails'] if len(r[2]) >= 4] + [line(r[1:]).buffer(r[0] / 2 + 2.5) for r in O['streams'] if len(r) >= 5] + [make_valid(Polygon(np.reshape(r[1], (-1, 2)))).buffer(3) for r in O['lakes'] if len(r[1]) >= 6]; wtree = STRtree(wet)
    heads, faces, corners, tops, yards, sizes = [], [], [], [], [], Counter(); nf = filled = trimmed = 0
    W.update(F=F, P=P, of=of, tree=tree, wet=wet, wtree=wtree); js = sorted(of, key=lambda j: I[j])
    for j, q in zip(js, many(made, js)):
        if isinstance(q, str): none[q] += 1; continue
        roof, wall, more, cut, x, y, z, g = q; trimmed += cut; filled += more; heads.append((I[j], x, z, y, nf, len(roof), len(wall))); tops.append(roof); yards.append(g is not None)
        for w, L in ((0, roof), (1, wall), (2, [] if g is None else [np.stack([g[:, 0], np.full(len(g), y), g[:, 1]], 1)])):
            for f in L: faces.append((len(f), w)); corners.append(np.round((f - [x, y, z]) / Q)); nf += 1; sizes[(w, min(len(f), 9))] += 1
    with ThreadPoolExecutor(6) as ex: C = list(ex.map(lambda f: colour(PL, f), tops))
    C = np.clip(np.round(C), 0, 255).astype(int); print('roofs: middle colour', np.median(C, 0), 'tenths of their brightness', np.percentile(C.mean(1), [10, 50, 90]))
    V = np.concatenate(corners); assert np.abs(V).max() < 32767, V.max(0); out = b'SKH1' + struct.pack('<III', len(heads), len(faces), len(V)) + b''.join(struct.pack('<IfffIHH4B', *h, *map(int, c), int(g)) for h, c, g in zip(heads, C, yards)) + b''.join(struct.pack('<BBH', *f, 0) for f in faces) + V.astype('<i2').T.tobytes()
    p = f'{ROOT}/assets/real/{id_}/homes.bin.gz'; open(p, 'wb').write(gzip.compress(out, 9, mtime=0)); print(f'{len(heads)} footprints of {len(H)} surveyed houses, {len(faces)} faces, {len(V)} corners, {os.path.getsize(p) / 1e3:.0f} KB'); print(sum(yards), 'gardens,', filled, 'gable walls put in,', trimmed, 'trimmed to their footprints,', dict(none)); print(sorted(sizes.items()))
if __name__ == '__main__': main()
