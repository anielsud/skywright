#!/usr/bin/env python3
"""A Swiss place's houses as they were surveyed: swisstopo's swissBUILDINGS3D 3.0 (open data, free use with its source named), every roof and wall of each, made small and put with the place's own
footprints (osm.json `buildings`): assets/real/<id>/homes.bin.gz, which kern/realHomes.h reads and kern/village.h builds.

  python3 tools/realworld/swisshomes.py lauterbrunnen HOMES.pkl      (HOMES.pkl: the survey's houses, swissgml.py)

A survey's face is many triangles: those in one plane are one outline here, corners less than FINE m off a straight line left out. What is smaller than LEAST (a chimney's sides) is left out.
A footprint's houses are those of the survey that lie mostly on it; it is built of them if they cover COVER of it. One that the survey has nothing for (a hut, a house newer or older than the survey, one
beyond its sheets) is worked out from its outline (likely): as high and as steep as a surveyed one of its size near by, a ridge along it or down the slope, a cross gable over each wing. One that lies on ground
other surveyed houses take up is written with no roofs: nothing stands there. Churches without a survey are left out of the file: village.h builds them, with their steeples.

homes.bin: 'SKH1', u32 how many houses, u32 how many faces, u32 how many corners; a house: u32 its footprint's number, f32 x, z (its middle), f32 the ground's height there by the survey, u32 its first
face, u16 roofs, u16 walls, u8 x 3 its roof's colour (as swisstopo's photograph has it), u8: bit 0 a garden's edge comes after its walls, at y 0; bits 1-2, 3-7 what it is made of (1 timber, 2 plaster, 3 a barn) and the draw of its colours, if it is a part of one building with its neighbours (together), else 0; a face: u8 how many corners, u8 what (0 roof, 1 wall, 2 garden, 3 the open end of a covered bridge: SPANS), u16 (a part of a building: its first two faces have the low and the high half of the number of the house in this file whose ground all its parts go by, the lowest; else 0); a corner: i16 x, y, z, cm x 2, from the house's middle and ground. Roofs run anticlockwise from above, walls from outside."""
import gzip, json, math, os, pickle, struct, sys, numpy as np
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from multiprocessing import get_context
from shapely import STRtree, make_valid, contains_xy, points, distance, clip_by_rect, set_precision
from shapely.geometry import Polygon, MultiPolygon, LineString
from shapely.ops import unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import phototiles as PT  # noqa: E402
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); FINE, LEAST, COVER, REACH, Q = .12, {0: .8, 1: .7}, .2, 4, .02
SPANS = {'lauterbrunnen': [(513.15, 48.11)]}      # (the covered bridges: a survey has them as buildings; x, z of their middles)
def spans(b, where):
    """homes.bin with the two narrowest walls of each covered bridge marked as open"""
    b = bytearray(b); n, nf, nc = struct.unpack('<3I', b[4:16]); o = 16 + 28 * n; F = np.frombuffer(bytes(b[o:o + 4 * nf]), np.uint8).reshape(-1, 4); C = np.frombuffer(bytes(b[o + 4 * nf:]), '<i2').reshape(3, -1); at = np.r_[0, np.cumsum(F[:, 0].astype(int))]; done = 0
    for i in range(n):
        h = struct.unpack('<IfffIHH4B', b[16 + 28 * i:44 + 28 * i])
        if not any(math.hypot(h[1] - x, h[2] - z) < 1 for x, z in where): continue
        w = list(range(h[4] + h[5], h[4] + h[5] + h[6])); L = [np.hypot(np.ptp(C[0, at[k]:at[k + 1]].astype(int)), np.ptp(C[2, at[k]:at[k + 1]].astype(int))) for k in w]
        for k in np.argsort(L)[:2]: b[o + 4 * w[k] + 1] = 3
        done += 1
    assert done == len(where), (done, where); return bytes(b)
GONE = {'lauterbrunnen': [(-2187.99, 1149.74)]}      # (houses the survey no longer has room for: a street runs through the middle of them; x, z as in the file)
def gone(b, where):
    """homes.bin with nothing standing at those places (a footprint with no roofs)"""
    n, nf, nc = struct.unpack('<3I', b[4:16]); o = 16 + 28 * n; F = np.frombuffer(b[o:o + 4 * nf], np.uint8).reshape(-1, 4); C = np.frombuffer(b[o + 4 * nf:], '<i2').reshape(3, -1); kf = np.ones(nf, bool); H = []; done = 0; less = 0
    for i in range(n):
        h = list(struct.unpack('<IfffIHH4B', b[16 + 28 * i:44 + 28 * i])); f, m = h[4], h[5] + h[6]; h[4] -= less
        if any(math.hypot(h[1] - x, h[2] - z) < 1 for x, z in where): kf[f:f + m] = False; h[5] = h[6] = 0; less += m; done += 1
        H.append(struct.pack('<IfffIHH4B', *h))
    assert done == len(where), (done, where); kc = np.repeat(kf, F[:, 0]); return b[:4] + struct.pack('<3I', n, int(kf.sum()), int(kc.sum())) + b''.join(H) + F[kf].tobytes() + C[:, kc].tobytes()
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
# the gardens, each kept off those laid out before it, so that no fence crosses another; one with too little left round its house is none. {footprint: outline} -> the same
def apart(G, P):
    js = sorted(G); A = [make_valid(Polygon(G[j])) for j in js]; tree = STRtree(A); out = {}
    for i, j in enumerate(js):
        g = A[i]; near = [out[js[k]] for k in tree.query(g) if k < i and js[k] in out]
        if near: g = max(polys(g.difference(unary_union(near).buffer(.5, join_style='mitre')).buffer(-.6, join_style='mitre').buffer(.6, join_style='mitre')), key=lambda a: a.area, default=Polygon()).simplify(.3)
        if g.area > 1.5 * P[j].area and len(g.exterior.coords) < 24 and g.contains(P[j].centroid): out[j] = g
    return {j: np.array(g.exterior.coords)[:-1] for j, g in out.items()}
# does a garden's edge run over water? The map lacks the Aare in places, or has it as a line far narrower than it is: the photograph knows, turquoise, as nothing else here is
def wetted(L, g):
    x0, z0 = g.min(0) - 1; d = .5; p, _ = PT.swiss(L, x0, z0, int((g.max(0) - g.min(0)).max() / d) + 5, d); e = np.concatenate([a + (b - a) * np.linspace(0, 1, 2 + int(np.hypot(*(b - a))))[:, None] for a, b in zip(g, np.roll(g, -1, 0))]); i = ((e - [x0, z0]) / d).astype(int); q = p[i[:, 1], i[:, 0]]
    return ((q[:, 2] > q[:, 0] + 18) & (q[:, 1] > q[:, 0] + 18) & (q.sum(1) > 210)).mean() > .06
# triangles side by side as one shape, the hairs between them closed. GEOS 3.14 gives back nothing, or a piece, for about one in 500 (a roof with one slope, a house open at the side): what comes out is held against what went in, and made another way if it isn't that
def joined(T):
    o = T[0][0]; P = [make_valid(Polygon(q - o)) for q in T]; want = unary_union(P).area; best = Polygon(); G = lambda g, d, how: g.buffer(d, join_style=how)
    for way in (lambda: G(unary_union([G(p, .03, 'mitre') for p in P]), -.03, 'mitre'), lambda: G(set_precision(unary_union([G(p, .03, 'mitre') for p in P]), .001), -.03, 'mitre'), lambda: G(unary_union([G(p, .03, 'bevel') for p in P]), -.03, 'bevel'), lambda: unary_union([set_precision(p, .01) for p in P])):
        g = way()
        if abs(g.area - want) < abs(best.area - want): best = g
        if abs(best.area - want) < .03 * want + .1: break
    return [Polygon(np.array(p.exterior.coords) + o) for p in polys(best)]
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
        for p in joined(to(g)):
            p = p.simplify(FINE)
            for p in polys(p):
                if p.area < LEAST[wall]: continue
                q = np.array(p.exterior.coords)[:-1]; q = q if p.exterior.is_ccw else q[::-1]
                if len(q) < 3 or len(q) > 250: continue
                out.append(back(q))
    return out
def trim(roof, wall, Z):
    """What of a house lies within Z, a few metres round its footprint on the map (its platform's canopy or its neighbour goes on past it): the roofs and the walls cut there. (A wall was kept whole or left out whole, by its middle: houses stood open at their ends, #1070.)"""
    out, cut = [], 0
    for r in roof:
        if distance(points(r[:, 0], r[:, 2]), Z).max() < .05: out.append(r); continue
        cut = 1; A = np.c_[r[:, 0] - r[0, 0], r[:, 2] - r[0, 2], np.ones(len(r))]; k = np.linalg.lstsq(A, r[:, 1], rcond=None)[0]
        for p in polys(make_valid(Polygon(r[:, [0, 2]])).intersection(Z)):
            if p.area < LEAST[0]: continue
            q = np.array((p if p.exterior.is_ccw else p.reverse()).exterior.coords)[:-1]; out.append(np.c_[q[:, 0], (q[:, 0] - r[0, 0]) * k[0] + (q[:, 1] - r[0, 2]) * k[1] + k[2], q[:, 1]])
    kept = []; near = Z.buffer(.05)
    for w in wall:
        if distance(points(w[:, 0], w[:, 2]), Z).max() < .05: kept.append(w); continue
        cut = 1; d = w[:, [0, 2]] - w[0, [0, 2]]; u = d[np.argmax(np.hypot(*d.T))]; l = np.hypot(*u)
        if l < .3: continue
        u = u / l; t = d @ u; a, b = w[0, [0, 2]] + u * t.min(), w[0, [0, 2]] + u * t.max(); g = make_valid(Polygon(np.c_[t, w[:, 1]])); way = np.sign(Polygon(np.c_[t, w[:, 1]]).exterior.is_ccw - .5)
        for q in getattr(LineString([a, b]).intersection(near), 'geoms', [LineString([a, b]).intersection(near)]):
            if q.is_empty or q.length < .3: continue
            s = (np.array(q.coords)[:, :2] - w[0, [0, 2]]) @ u
            for p in polys(clip_by_rect(g, s.min(), -1e5, s.max(), 1e5)):
                if p.area < LEAST[1]: continue
                c = np.array(p.exterior.coords)[:-1]; c = c if p.exterior.is_ccw == (way > 0) else c[::-1]; kept.append(np.c_[w[0, 0] + c[:, 0] * u[0], c[:, 1], w[0, 2] + c[:, 0] * u[1]])
    return out, kept, int(cut)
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
# ---- a house nobody surveyed, from its outline
def frame(p):
    """Its rectangle: the middle, the way along, half its length and half its width."""
    q = np.array(p.minimum_rotated_rectangle.exterior.coords)[:4]; a, b = q[1] - q[0], q[2] - q[1]; l, w = np.hypot(*a), np.hypot(*b); u = a / l if l >= w else b / w; return q.mean(0), u, max(l, w) / 2, min(l, w) / 2
def boxes(p, c, u):
    """The rectangles it is made of, the largest first, along and across its own way: [x0, y0, x1, y1]; and how much of it they are."""
    R = np.array([[u[0], u[1]], [-u[1], u[0]]]); r = Polygon((np.array(p.exterior.coords) - c) @ R.T).buffer(0); left, out, whole = r, [], r.area
    while len(out) < 4:
        big = max(polys(left), key=lambda a: a.area, default=None)
        if big is None or big.area < max(6, .07 * whole): break
        v = np.array(big.simplify(.25).exterior.coords)
        def line(t):
            t = np.sort(t); k = [t[0]]
            for a in t[1:]:
                if a - k[-1] > .6: k.append(a)
            return k
        X, Y = line(v[:, 0]), line(v[:, 1]); best = (0, None)
        if len(X) > 14 or len(Y) > 14: break
        for i, x0 in enumerate(X):
            for x1 in X[i + 1:]:
                for k, y0 in enumerate(Y):
                    for y1 in Y[k + 1:]:
                        a = (x1 - x0) * (y1 - y0)
                        if a > best[0] and min(x1 - x0, y1 - y0) > 1.8 and Polygon([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]).intersection(big).area > .95 * a: best = (a, (x0, y0, x1, y1))
        if best[1] is None or best[0] < max(6, .07 * whole): break
        x0, y0, x1, y1 = best[1]; out.append(best[1]); left = left.difference(Polygon([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]).buffer(.05, join_style='mitre'))
    return out, sum((b[2] - b[0]) * (b[3] - b[1]) for b in out) / whole
def likely(j):
    p = W['P'][j]; kind, hTag, lv = W['B'][j][:3]; near = [W['used'][k] for k in W['utree'].query(p)]; whole = p.area
    if near: p = make_valid(p).difference(unary_union(near).buffer(.1))
    p = max(polys(p.buffer(-.4, join_style='mitre').buffer(.4, join_style='mitre')), key=lambda a: a.area, default=None)
    if p is None or p.area < max(6, .4 * whole): return 'on ground others take up' if near else 'too small'
    p = Polygon(p.exterior).simplify(.15); A = p.area; c, u, hl, hw = frame(p); q = W['like']; h = abs(int(c[0] * 10) * 73856093 ^ int(c[1] * 10) * 19349663) & 0xffff
    d = np.hypot(*(q[:, :2] - c).T) * .5 + 400 * np.abs(np.log(q[:, 2] / A)) + 250 * (q[:, 3] != kind); five = q[np.argsort(d)[:5]]; eave, pitch = five[np.argsort(five[:, 4])[1 + h % 3], 4:]; eave = min(eave, .9 * A ** .5 + 1.2)  # (not the highest or the lowest of the five nearest it: one may be a tower)
    n = W['hi'].shape[0]; x0, z0, S = W['box']; g = [W['hi'][int(np.clip((z - z0) / S * (n - 1) + .5, 0, n - 1)), int(np.clip((x - x0) / S * (n - 1) + .5, 0, n - 1))] for x, z in (c + u * 20, c - u * 20, c + [-u[1] * 20, u[0] * 20], c - [-u[1] * 20, u[0] * 20])]; su, sn = (g[0] - g[1]) / 40, (g[2] - g[3]) / 40
    fall = min(6, abs(su) * 2 * hl + abs(sn) * 2 * hw); big = A > 45; side, end = (.9, 1.2) if big and A < 600 else (.35, .4)
    if hw > 12: pitch = min(pitch, .3)
    if lv > 0: eave = lv * 2.8 + .6
    if hTag > 0: eave = max(2.4, hTag - hw * pitch)
    eave = max(eave, fall + 1.9); roof, wall = [], []; X = lambda a, b, y: [c[0] + u[0] * a - u[1] * b, y, c[1] + u[1] * a + u[0] * b]
    def face(L, v, up):  # (turned the way the file has it: a roof seen from above, a wall from outside, v the way it looks)
        v = np.array(v, float); m = sum(np.cross(a - v[0], b - v[0]) for a, b in zip(v, np.roll(v, -1, 0))); L.append(v if m @ np.array(up, float) > 0 else v[::-1])
    way = lambda a, b: [u[0] * a - u[1] * b, 0, u[1] * a + u[0] * b]; B, cover = boxes(p, c, u)
    if pitch < .1 or cover < .86 or not B:
        # its own outline: a flat roof, or one ridge over all of it, cut to the eaves
        flat = pitch < .1; out = p if flat else p.buffer(side, join_style='mitre', mitre_limit=1.5); M = np.array([[u[0], u[1]], [-u[1], u[0]]]); loc = lambda g: Polygon(np.round((np.array(g.exterior.coords) - c) @ M.T, 3) + 0.)  # (rounded: a corner a hair off the ridge's line breaks the cut)
        o, r = loc(out), loc(p); y = (lambda b: eave) if flat else (lambda b: eave + (hw - abs(b)) * pitch)
        for a in ([None] if flat else [-1, 1]):
            for f in polys(o if a is None else clip_by_rect(o, -99, min(0, 99 * a), 99, max(0, 99 * a))): face(roof, [X(s, b, y(b)) for s, b in np.array(f.exterior.coords)[:-1]], (0, 1, 0))
        v = np.array(r.exterior.coords); v = v if r.exterior.is_ccw else v[::-1]
        for a, b in zip(v, v[1:]):
            if np.hypot(*(b - a)) < .3: continue
            t = [b, a] if flat or a[1] * b[1] >= 0 or min(abs(a[1]), abs(b[1])) < .1 else [b, a + (b - a) * a[1] / (a[1] - b[1]), a]; e = b - a; face(wall, [X(*a, 0), X(*b, 0)] + [X(*s, y(s[1])) for s in t], way(e[1], -e[0]))
        return roof, wall, 0, 0, c[0], 0., c[1], garden(j, tuple(c), W['P'], W['tree'], W['P'], W['wet'], W['wtree'])
    # a ridge over each rectangle: along the main one, or down the slope if it is a house nearly as wide as long; over a wing away from the one it stands at, into whose roof it runs
    done = []; W_ = W['P']; M = np.array([[u[0], u[1]], [-u[1], u[0]]])
    def clear(x0, y0, x1, y1):  # (a neighbour's wall on that side: no eaves there)
        f = Polygon([X(a, b, 0)[::2] for a, b in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]); return not any(k != j and W_[k].intersection(f).area > .15 * f.area for k in W['tree'].query(f))
    for i, (x0, y0, x1, y1) in enumerate(B):
        lx, ly = x1 - x0, y1 - y0; along, host, at = lx >= ly, None, 0
        if not i and len(B) == 1 and max(lx, ly) < 1.7 * min(lx, ly) and max(abs(su), abs(sn)) > .05: along = abs(su) > abs(sn)
        for k, b in enumerate(done):
            o = [(min(y1, b[3]) - max(y0, b[1]), 1, abs(x0 - b[2]) < .7), (min(y1, b[3]) - max(y0, b[1]), -1, abs(x1 - b[0]) < .7), (min(x1, b[2]) - max(x0, b[0]), 2, abs(y0 - b[3]) < .7), (min(x1, b[2]) - max(x0, b[0]), -2, abs(y1 - b[1]) < .7)]; s = max((t for t in o if t[2] and t[0] > 1), default=None)
            if s: host, at = b, s[1]; break
        if host: along = abs(at) == 1
        # (from here on a runs along its ridge, b across it; to: back into the house's own frame)
        a0, a1, b0, b1 = (x0, x1, y0, y1) if along else (y0, y1, x0, x1); to = (lambda a, b, y: X(a, b, y)) if along else (lambda a, b, y: X(b, a, y)); turn = (lambda a, b: way(a, b)) if along else (lambda a, b: way(b, a)); m, w = (b0 + b1) / 2, (b1 - b0) / 2
        cross = host and host[4] != along; E = eave if not host or cross else eave - .5; k = pitch
        if cross: hw_ = (host[3] - host[1]) / 2 if host[4] else (host[2] - host[0]) / 2; k = pitch * min(1, .97 * hw_ / w)
        elif host: k = pitch * min(1, .9)
        strip = lambda a, b, c_, d: clear(a, b, c_, d) if along else clear(b, a, d, c_); sb = [side if strip(a0 + .3, b0 - 1, a1 - .3, b0 - .1) else 0, side if strip(a0 + .3, b1 + .1, a1 - .3, b1 + 1) else 0]; ea = [end if strip(a0 - 1, b0 + .3, a0 - .1, b1 - .3) else 0, end if strip(a1 + .1, b0 + .3, a1 + 1, b1 - .3) else 0]
        top = E + w * k; near_ = 0 if at > 0 else 1  # (the end that stands at its host)
        for s, o in ((-1, sb[0]), (1, sb[1])):
            e, r = [a0 - ea[0], a1 + ea[1]], [a0 - ea[0], a1 + ea[1]]; sg = -1 if near_ == 0 else 1
            if host: wall_at = (host[2] if at == 1 else host[0] if at == -1 else host[3] if at == 2 else host[1]); e[near_] = wall_at - sg * o * k / pitch if cross else wall_at; r[near_] = wall_at + sg * w * k / pitch if cross else wall_at
            face(roof, [to(e[0], m + s * (w + o), E - o * k), to(e[1], m + s * (w + o), E - o * k), to(r[1], m, top), to(r[0], m, top)], (0, 1, 0))
            # the wall under that eave, but for where a wing stands at it
            gaps = sorted((max(a0, g[0] if along else g[1]), min(a1, g[2] if along else g[3])) for g in B[i + 1:] if abs((g[1] if along else g[0]) - b1 if s > 0 else (g[3] if along else g[2]) - b0) < .7); t = a0
            for g0, g1 in gaps + [(a1, a1)]:
                if g0 - t > .3: b = m + s * w; face(wall, [to(t, b, 0), to(g0, b, 0), to(g0, b, E), to(t, b, E)], turn(0, s))
                t = max(t, g1)
        for s, a in ((-1, a0), (1, a1)):
            if host and (s < 0) == (near_ == 0): continue
            face(wall, [to(a, b0, 0), to(a, b1, 0), to(a, b1, E), to(a, m, top), to(a, b0, E)], turn(s, 0))
        done.append((x0, y0, x1, y1, along))
    return roof, wall, 0, 0, c[0], 0., c[1], garden(j, tuple(c), W['P'], W['tree'], W['P'], W['wet'], W['wtree'])
# which of the houses stand in another (the map's outlines and the survey's lie over one another in places): a third or more of one under the other's roofs, its own eaves left out, and no higher than it (a tower stays)
def within(Q):
    G = [unary_union([make_valid(Polygon(f[:, [0, 2]])) for f in q[0]]) for q in Q]; G = [g.buffer(-min(1.1, .15 * math.sqrt(g.area))) for g in G]; top = [max(f[:, 1].max() for f in q[0]) for q in Q]; out = set()
    for a, b in zip(*STRtree(G).query(G, predicate='intersects')):
        if a == b or a in out or b in out or not G[a].area or (G[a].area, a) > (G[b].area, b): continue
        if G[a].intersection(G[b]).area > max(1.5, G[a].area / 3) and top[a] < top[b] + .5: out.add(int(a))
    return out
# ---- one building that the map has as several footprints, wall to wall: a roof that runs on from one into the next, or goes on in step down a slope (LEVEL). All its parts are made of one thing, by its largest, in one draw of colours, under one colour of roof
LEVEL, STOREY = 1.5, 2.65  # (STOREY: chalets.h)
def together(P, tops, ground, kinds):
    """[outline], [roofs or None], [the ground each stands at], [what the map calls each] -> [[its parts' numbers]], [the byte's bits for each part]"""
    R = []
    for t in tops:
        L = []
        for v in t or []:
            m = np.cross(v - v[0], np.roll(v, -1, 0) - v[0]).sum(0); l = np.linalg.norm(m)
            if l > 8: m = m / l * (1 if m[1] > 0 else -1); L.append((m, m @ v.mean(0), make_valid(Polygon(v[:, [0, 2]])).buffer(.6)))
        R.append(L)
    lead = list(range(len(P))); wide = [p.buffer(.3) for p in P]
    def top(i):
        while lead[i] != i: lead[i] = lead[lead[i]]; i = lead[i]
        return i
    def on(a, b):
        if a[0] @ b[0] < .99: return False
        g = a[2].intersection(b[2])
        if g.area < 1.8: return False
        c = g.centroid; y = [(f[1] - f[0][0] * c.x - f[0][2] * c.y) / f[0][1] for f in (a, b)]; return abs(y[0] - y[1]) < (LEVEL if a[0][1] < .985 else .3)
    for i, j in zip(*STRtree(wide).query(wide)):
        if i < j and R[i] and R[j] and kinds[i] != 3 and kinds[j] != 3 and top(i) != top(j) and wide[i].intersection(wide[j]).area > 1.5 and any(on(a, b) for a in R[i] for b in R[j]): lead[top(i)] = top(j)
    G = {}
    for i in range(len(P)): G.setdefault(top(i), []).append(i)
    G = [g for g in G.values() if len(g) > 1]; bits = [0] * len(P)
    for g in G:
        k = max(g, key=lambda i: P[i].area); eave, peak = (f([v[:, 1].min() if f is min else v[:, 1].max() for v in tops[k]]) - ground[k] + .6 for f in (min, max)); c = P[k].centroid; h = (abs(int(c.x * 10)) * 73856093 ^ abs(int(c.y * 10)) * 19349663) >> 3; A = P[k].area  # (the rules of chalets.h, for the largest)
        made_ = 3 if kinds[k] == 2 or A < 38 or peak < 4.4 else 2 if eave > 10.5 or A > 520 else 1 if h % 1000 < {1: 450, 4: 250, 6: 250}.get(kinds[k], 720) else 2
        for i in g: bits[i] = made_ << 1 | (h // 1000 & 31) << 3
    return G, bits
# how high a surveyed house's eaves are and how steep its broadest roof
def manner(roof):
    a = [np.cross(f - f[0], np.roll(f, -1, 0) - f[0]).sum(0) for f in roof]; k = int(np.argmax([np.linalg.norm(v) for v in a])); v = a[k]; return roof[k][:, 1].min(), np.hypot(v[0], v[2]) / max(abs(v[1]), 1e-6)
def shade(i): return W['had'].get(W['key'][i], np.zeros(3)) if W['tops'][i] is None or W['key'][i] in W['had'] else colour(W['PL'], W['tops'][i])
def before(p):
    """The colours in the file that is there, by footprint, place and how many roofs: a house that stays as it was keeps its own."""
    if not os.path.exists(p): return {}
    b = gzip.decompress(open(p, 'rb').read()); n = struct.unpack('<I', b[4:8])[0]; return {(h[0], round(h[1], 2), round(h[2], 2), h[5]): np.array(h[7:10], float) for h in struct.iter_unpack('<IfffIHH4B', b[16:16 + 28 * n]) if h[5]}
def many(f, L):
    with ProcessPoolExecutor(6, mp_context=get_context('fork')) as ex: return list(ex.map(f, L, chunksize=64))
def main():
    id_, src = sys.argv[1:3]; PL = {**PT.B.LOCS[id_], 'id': id_}; B = json.load(open(f'{ROOT}/assets/real/{id_}/osm.json'))['buildings']; H = pickle.load(open(src, 'rb')); W['H'] = H; F = many(floor, range(len(H)))
    I = [i for i in range(len(B)) if len(B[i][6]) >= 6]; P = [make_valid(Polygon(np.reshape(B[i][6], (-1, 2)))) for i in I]; tree = STRtree(P); of = {}; none = Counter()
    for k, (h, f) in enumerate(zip(H, F)):
        if not f.area or not len(h['roof']) or 'unsichtbar' in h['kind'] or 'Unter' in h['kind']: none['no house: ' + h['kind']] += 1; continue
        best = max(((P[j].intersection(f).area, j) for j in tree.query(f)), default=(0, -1))
        if best[0] < .4 * f.area and best[0] < .4 * (P[best[1]].area if best[1] >= 0 else 1e9): none['on no footprint'] += 1; continue
        of.setdefault(best[1], []).append(k)
    O = json.load(open(f'{ROOT}/assets/real/{id_}/osm.json')); line = lambda q: LineString(np.reshape(q, (-1, 2))); wet = [line(r[2]).buffer(4.5) for r in O['rails'] if len(r[2]) >= 4] + [line(r[1:]).buffer(r[0] / 2 + 2.5) for r in O['streams'] if len(r) >= 5] + [make_valid(Polygon(np.reshape(r[1], (-1, 2)))).buffer(3) for r in O['lakes'] if len(r[1]) >= 6]; wtree = STRtree(wet)
    heads, faces, corners, tops, yards, sizes = [], [], [], [], [], Counter(); nf = filled = trimmed = 0
    W.update(F=F, P=P, of=of, tree=tree, wet=wet, wtree=wtree); js = sorted(of); got = dict(zip(js, many(made, js))); none.update(q for q in got.values() if isinstance(q, str)); got = {j: q for j, q in got.items() if not isinstance(q, str)}
    used = [F[k] for j in got for k in of[j]]; like = [(q[4], q[5], P[j].area, B[I[j]][0], e - q[6], k) for j, q in got.items() for e, k in [manner(q[0])] if k < 1.6 and 1.8 < e - q[6] < 16]; box = PL['hi']
    W.update(B=[B[i] for i in I], used=used, utree=STRtree(used), like=np.array(like), hi=PT.B.read_heights(f'{ROOT}/assets/real/{id_}/hi.bin.gz', PL['hiN']), box=box); rest = [j for j in range(len(P)) if j not in got and B[I[j]][0] != 3 and P[j].area >= 6]; surveyed, under = len(got), 0
    for j, q in zip(rest, many(likely, rest)):
        if q == 'on ground others take up': under += 1; got[j] = None
        elif isinstance(q, str): none[q] += 1
        else: got[j] = q
    js = sorted(j for j in got if got[j]); inner = within([got[j] for j in js]); got.update({js[i]: None for i in inner}); print(len(inner), 'houses in another: left out'); under += len(inner)
    print(surveyed, 'as surveyed,', len(got) - surveyed - under, 'worked out from their outlines,', under, 'on ground others take up')
    yard = [j for j, q in got.items() if q and q[7] is not None]
    with ThreadPoolExecutor(8) as ex: off = {j for j, a in zip(yard, ex.map(lambda j: wetted(PL, got[j][7]), yard)) if a}
    lawn = apart({j: got[j][7] for j in yard if j not in off}, P); print(len(yard) - len(off) - len(lawn), 'gardens had no room beside their neighbours\''); print(len(off), 'gardens of', len(yard), 'would stand in water: none there')
    for j in sorted(got):
        q = got[j]
        if q and q[7] is not None: q = (*q[:7], lawn.get(j))
        if q is None: c = P[j].centroid; heads.append((I[j], c.x, c.y, 0., nf, 0, 0)); tops.append(None); yards.append(False); continue
        roof, wall, more, cut, x, y, z, g = q; trimmed += cut; filled += more; heads.append((I[j], x, z, y, nf, len(roof), len(wall))); tops.append(roof); yards.append(g is not None)
        for w, L in ((0, roof), (1, wall), (2, [] if g is None else [np.stack([g[:, 0], np.full(len(g), y), g[:, 1]], 1)])):
            for f in L: faces.append((len(f), w)); corners.append(np.round((f - [x, y, z]) / Q)); nf += 1; sizes[(w, min(len(f), 9))] += 1
    p = f'{ROOT}/assets/real/{id_}/homes.bin.gz'; f32 = lambda v: round(float(np.float32(v)), 2); W.update(PL=PL, tops=tops, had=before(p), key=[(h[0], f32(h[1]), f32(h[2]), h[5]) for h in heads]); 
    with ThreadPoolExecutor(8) as ex: C = list(ex.map(shade, range(len(tops))))  # (threads: a process begun by fork can't fetch the photograph's tiles on a Mac)
    C = np.clip(np.round(C), 0, 255).astype(int); print('roofs: middle colour', np.median(C, 0), 'tenths of their brightness', np.percentile(C.mean(1), [10, 50, 90]))
    at = {i: n for n, i in enumerate(I)}; G, bits = together([P[at[h[0]]] for h in heads], tops, [h[3] for h in heads], [B[h[0]][0] for h in heads]); print(len(G), 'buildings are', sum(map(len, G)), 'footprints; the largest', max(map(len, G)))
    for g in G: a = np.array([P[at[heads[i][0]]].area for i in g]); C[g] = np.round((C[g] * a[:, None]).sum(0) / a.sum()).astype(int)
    mark = [0] * nf; ends_ = [h[4] for h in heads[1:]] + [nf]
    for g in G:
        # (one level for all of it: a part stands whole storeys over its lowest, so that their floors are in line and a roof runs on as it does)
        low = min(g, key=lambda i: heads[i][3])
        for i in g:
            h = heads[i]; y = heads[low][3] + STOREY * math.floor((h[3] - heads[low][3]) / STOREY + 1e-6); up = round((h[3] - y) / Q); mark[h[4]], mark[h[4] + 1] = low & 65535, low >> 16
            for f in range(h[4], ends_[i]): corners[f] = corners[f] + [0, up, 0]
            heads[i] = (*h[:3], y, *h[4:])
    V = np.concatenate(corners); assert np.abs(V).max() < 32767, V.max(0); out = b'SKH1' + struct.pack('<III', len(heads), len(faces), len(V)) + b''.join(struct.pack('<IfffIHH4B', *h, *map(int, c), int(g) | o) for h, c, g, o in zip(heads, C, yards, bits)) + b''.join(struct.pack('<BBH', *f, m) for f, m in zip(faces, mark)) + V.astype('<i2').T.tobytes()
    out = gone(spans(out, SPANS.get(id_, [])), GONE.get(id_, [])); open(p, 'wb').write(gzip.compress(out, 9, mtime=0)); print(f'{len(heads)} footprints of {len(H)} surveyed houses, {len(faces)} faces, {len(V)} corners, {os.path.getsize(p) / 1e3:.0f} KB'); print(sum(yards), 'gardens,', filled, 'gable walls put in,', trimmed, 'trimmed to their footprints,', dict(none)); print(sorted(sizes.items()))
if __name__ == '__main__': main()
