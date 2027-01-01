#!/usr/bin/env python3
"""The Jungfrau's rivers put in beds of their own (#891): each was a flat ribbon laid half a metre over the ground, as wide as the map's tag says, and so ran over streets and bridges and up its own banks.
swisstopo's swissALTI3D (2 m, open data, free use with its source named) has the real beds, 10 to 14 m wide and 1.5 to 5 m below the land beside them; the squares' ground, made of coarser heights, has none.
Every few metres along a river of osm.json `streams` (half width 5 m or more): where the survey's lowest run is across it (its middle and width), and how far that lies below the land. The same is cut into the stored
squares' ground, near and far: a flat bed, banks up to the ground as it is, the water DEEP over the bed, falling all the way down. What is built stays: the bed narrows beside a road, a house or a railway, and where
one lies on the ground right across the river it becomes a slab with an underside. No square's border is a seam: both sides are cut by the same lines. Where a square isn't stored, or a lake begins, the bed ends.

  W: any folder; SQ: the squares as they were BEFORE any bed was cut (git show, or a new bake's): a second cut of the same ones is refused
  python3 tools/realworld/rivers.py lauterbrunnen W list SQ                                           W/list.bin: which squares; the survey's missing tiles are fetched
  sh tools/bake/squares.sh SQ --country --tell W/tell.bin --of W/list.bin
  (rivers that came later, beside those that have beds: ... W list SQ Kander Simme, by name, SQ the squares as they are now: their beds are added to the others')
  python3 tools/realworld/rivers.py lauterbrunnen W cut SQ                                            W/redo.bin; and osm.json: `beds`, [x, z, the water's height (-999: as the ground there lies), half its width] over and over, a river each; `streams`, the small ones off the roads
  sh tools/bake/squares.sh SQ --country --redo W/redo.bin --of W/list.bin --to W/s                    (then W/s/n and W/s/f over the place's, and tools/bake/squares_index.mjs as SQUARES.md says)
Needs numpy, scipy, tifffile, imagecodecs, shapely 2.1."""
import gzip, json, math, os, struct, sys, urllib.request
import numpy as np, shapely
from multiprocessing import Pool
from scipy import ndimage
from scipy.optimize import isotonic_regression
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import swissheights as SH
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); SIDE = 400; STEP = 4.; DEEP = .5; FINE = .2; CLEAR = .5
GROUND, ROAD, WALK, KERB, SIDEW, STONE, UNDER, SAND, GRAVEL, BALLAST = 0, 1, 2, 3, 4, 5, 7, 15, 16, 18; P_SOFT, P_HARD, P_BUILT, P_SEA = 0, 1, 2, 3
def polys(g): return [p for p in shapely.get_parts(shapely.get_parts([g])) if p.geom_type == 'Polygon' and p.area > .02]
def named(id_, names):
    """rivers by their names, of bake.py's cached map, where squares are stored"""
    M = json.load(open(f'{ROOT}/assets/real/{id_}/meta.json')); E = json.load(open(os.path.expanduser(f'~/.cache/skywright-real/{id_}/osm/waterways.json')))['elements']; have = stored(f'{ROOT}/assets/real/{id_}/squares'); ok = unary_union([box(a * SIDE, c * SIDE, (a + 1) * SIDE, (c + 1) * SIDE) for a, c in have]); out = []
    for e in E:
        t = e.get('tags', {}); g = e.get('geometry', [])
        if t.get('name') not in names or t.get('waterway') != 'river' or t.get('tunnel') in ('yes', 'culvert', 'flooded') or len(g) < 2: continue
        for l in shapely.get_parts(shapely.line_merge(LineString(np.c_[SH.to_local(M, np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))]).intersection(ok), directed=True)):
            if l.geom_type == 'LineString' and l.length > 20: out.append(np.asarray(shapely.segmentize(l, 8).coords))
    return out
def rivers(id_, names=None):
    """the map's rivers, those that follow on one another as one line -> [n x 2]"""
    S = named(id_, names) if names else [np.reshape(s[1:], (-1, 2)) for s in json.load(open(f'{ROOT}/assets/real/{id_}/osm.json'))['streams'] if s[0] >= 5]; L = [s for s in S if len(s) > 2]; i = 0
    while i < len(L):
        for j in range(len(L)):
            if j != i and np.hypot(*(L[i][-1] - L[j][0])) < 1.5: L[i] = np.r_[L[i], L[j][1:]]; del L[j]; i = 0; break
        else: i += 1
    out = []
    for p in L:
        p = p[np.r_[True, np.hypot(*np.diff(p, axis=0).T) > .05]]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, s[-1], max(3, int(s[-1] / STEP) + 1)); q = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]; out.append(ndimage.gaussian_filter1d(q, 1.5, axis=0, mode='nearest'))
    return out
def across(p): d = np.gradient(p, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; return np.c_[-d[:, 1], d[:, 0]]
def survey(id_, lines):
    """of each point of each line: how far to its side the river's middle is, half its width, the bed's height by the survey (nan: no survey)"""
    M = json.load(open(f'{ROOT}/assets/real/{id_}/meta.json')); d = os.path.expanduser(f'~/.cache/skywright-real/{id_}/swissalti3d'); os.makedirs(d, exist_ok=True); O = np.arange(-14, 14.1, 1.); need = set(); at = []
    for p in lines: n = across(p); X = p[:, None, 0] + n[:, None, 0] * O; Z = p[:, None, 1] + n[:, None, 1] * O; E, N = SH.wgs_to_lv95(*SH.to_latlon(M, X, Z)); at.append((E, N)); need |= set(zip((E // 1000).astype(int).ravel().tolist(), (N // 1000).astype(int).ravel().tolist()))
    for e, n in sorted(need):
        if os.path.exists(f'{d}/{e}-{n}.tif'): continue
        for y in range(2025, 2018, -1):
            try: b = urllib.request.urlopen(f'https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_{y}_{e}-{n}/swissalti3d_{y}_{e}-{n}_2_2056_5728.tif', timeout=60).read()
            except Exception: continue
            open(f'{d}/{e}-{n}.part', 'wb').write(b); os.replace(f'{d}/{e}-{n}.part', f'{d}/{e}-{n}.tif'); break
    T = SH.Swiss(d); out = []
    for E, N in at:
        h = T.sample(E, N); r = np.full((len(h), 3), np.nan)
        for i, a in enumerate(h):
            if np.isnan(a).any(): continue
            j = 6 + int(np.argmin(a[6:23] + .02 * np.abs(O[6:23]))); lo = hi = j
            while lo > 0 and a[lo - 1] < a[j] + .5: lo -= 1
            while hi < len(O) - 1 and a[hi + 1] < a[j] + .5: hi += 1
            r[i] = (O[lo] + O[hi]) / 2, np.clip((O[hi] - O[lo]) / 2, 3.5, 7.5), a[j]
        ok = ~np.isnan(r[:, 0]); k = np.arange(len(r))
        if ok.any():
            for c in range(3): r[~ok, c] = np.interp(k[~ok], k[ok], r[ok, c])
            r[:, 0] = ndimage.gaussian_filter1d(ndimage.median_filter(r[:, 0], 9), 3); r[:, 1] = ndimage.gaussian_filter1d(ndimage.median_filter(r[:, 1], 9), 3)
        else: r[:, 0] = 0; r[:, 1] = 5.5
        r[~ok, 2] = np.nan; out.append(r)
    return out
def stored(SQ): return {tuple(map(int, f[:-3].split('_'))) for f in os.listdir(f'{SQ}/n') if f.endswith('.gz')}
def listed(id_, W, SQ, *names):
    os.makedirs(W, exist_ok=True); L = rivers(id_, names); open(f'{W}/more', 'w').write(' '.join(names)); S = survey(id_, L); have = stored(SQ); on = set()
    for i, (p, s) in enumerate(zip(L, S)):
        L[i] = p + across(p) * s[:, :1]
        for x, z in L[i]:
            for a in (-14, 14):
                for b in (-14, 14): on.add((int((x + a) // SIDE), int((z + b) // SIDE)))
    for s in json.load(open(f'{ROOT}/assets/real/{id_}/osm.json'))['streams']:
        if s[0] < 5: g = LineString(np.reshape(s[1:], (-1, 2))); on |= {(int(g.interpolate(d).x // SIDE), int(g.interpolate(d).y // SIDE)) for d in np.arange(0, g.length, 20)}
    on = sorted(on & have); np.array(on, '<i4').tofile(f'{W}/list.bin'); np.save(f'{W}/lines.npy', np.array([np.c_[p, s] for p, s in zip(L, S)], dtype=object), allow_pickle=True); print(len(L), 'rivers,', round(sum(len(p) for p in L) * STEP / 1000, 1), 'km,', len(on), 'squares')
def told(W):
    d = np.fromfile(f'{W}/tell.bin', '<i4'); o = 0; out = {}
    for a, c in np.fromfile(f'{W}/list.bin', '<i4').reshape(-1, 2).tolist():
        L = []
        for k in range(2): n = d[o]; L.append(d[o + 1:o + 1 + n * 11].reshape(-1, 11).copy()); o += 1 + n * 11
        out[a, c] = L
    assert o == len(d); return out
def plan(t): return shapely.polygons(t.reshape(-1, 3, 3)[:, :, [0, 2]] / 100.)
def flat(T): return (T[:, 0] == P_SOFT) | (T[:, 0] == P_HARD)
class Land:   # the ground's height as the squares have it
    def __init__(s, Q):
        t = np.concatenate([np.c_[N[flat(N)][:, 2:] + np.tile([a * 40000, 0, c * 40000], 3)] for (a, c), (N, F) in Q.items()]); s.t = t.reshape(-1, 3, 3) / 100.; s.tree = shapely.STRtree(shapely.polygons(s.t[:, :, [0, 2]]))
    def at(s, x, z):
        q, k = s.tree.query(shapely.points(x, z), predicate='intersects'); o = np.full(len(x), np.nan); A = s.t[k]; b, c = A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]; X, Z = x[q] - A[:, 0, 0], z[q] - A[:, 0, 2]; d = b[:, 0] * c[:, 2] - b[:, 2] * c[:, 0]; ok = np.abs(d) > 1e-6; d[~ok] = 1; h = A[:, 0, 1] + (X * c[:, 2] - Z * c[:, 0]) / d * b[:, 1] + (b[:, 0] * Z - b[:, 2] * X) / d * c[:, 1]
        o[q[ok]] = h[ok]; return o
class Near:
    def __init__(s, G): s.G = G; s.tree = shapely.STRtree(G)
    def distance(s, p): return shapely.distance(p, s.G[s.tree.nearest(p)])
def dried(O, built, top):
    """the small streams, which lie on the land: in pieces, none of it on a road or in a house, nor in a river's bed"""
    out = []; n = 0
    for s in O['streams']:
        if s[0] >= 5: out.append(s); continue
        g = LineString(np.reshape(s[1:], (-1, 2))); k = built.tree.query(g.buffer(2.5), predicate='intersects'); q = g.difference(unary_union([shapely.make_valid(built.G[i]) for i in k]).buffer(2.) if len(k) else Polygon()).difference(top); L = [l for l in shapely.get_parts([q] if q.geom_type == 'LineString' else shapely.get_parts(q)) if l.length > 12]; n += len(L) - 1
        for l in L: out.append([s[0]] + [round(float(v), 1) for v in np.asarray(l.coords).ravel()])
    print('the streams cut', n, 'times more than they were'); return out
def levels(L, land, have, lakes, built):
    """each river's water: x, z, height, half width, and how far it may bank out either side; -> with a flag: is a bed cut here"""
    out = []
    for r in L:
        r = np.asarray(r, float); p, w, low = r[:, :2], r[:, 3], r[:, 4]; n = across(p); side = [np.array([land.at(*(p + n * (k * (w + o))[:, None]).T) for o in (1, 2.5, 4)]) for k in (-1, 1)]; mid = land.at(*p.T)
        with np.errstate(all='ignore'): bank = np.nanmin(np.array([np.nanmedian(s, 0) for s in side]), 0); mean = np.nanmean(np.concatenate(side), 0)
        on = ~np.isnan(bank) & ~np.isnan(mid); k = np.arange(len(p)); lake = np.array([shapely.intersects_xy(lakes, *q) for q in p]) if lakes else np.zeros(len(p), bool); on &= ~lake
        if on.sum() < 5: continue
        for v in (bank, mean): v[~on] = np.interp(k[~on], k[on], v[on])
        off = mean - low; ok = ~np.isnan(off); depth = np.full(len(p), 2.); 
        if ok.sum() > 20: off[~ok] = np.interp(k[~ok], k[ok], off[ok]); e = ndimage.gaussian_filter1d(ndimage.median_filter(off, 21), 8); dig = np.clip(np.median(off[ok] - e[ok]), 0, 0); s = np.where(np.isnan(low), np.nan, low); s = np.interp(k, k[~np.isnan(s)], s[~np.isnan(s)]); depth = np.clip(bank - (s + e - 2.4), 1.3, 3.8) + dig
        y = ndimage.gaussian_filter1d(bank - depth, 4) + .0; y = isotonic_regression(y, increasing=False).x; y = np.minimum.accumulate(np.minimum(y, bank - .8)); y = np.maximum(ndimage.gaussian_filter1d(y, 3), ndimage.gaussian_filter1d(bank, 5) - 7); q = (bank - y)[on]; print('land over the water, m (tenths of its points):', np.percentile(q, [0, 10, 50, 90, 98, 100]).round(1))   # (always down: the squares' land goes up and down where the real one doesn't)
        gone = ~on | np.array([(int(a // SIDE), int(b // SIDE)) not in have for a, b in p]); far = ndimage.distance_transform_edt(~np.r_[True, gone, True])[1:-1] * STEP; t = np.clip(far / 40, 0, 1); lie = np.where(np.isnan(mid), bank, mid) + .4; y = lie * (1 - t) + y * t; y[np.isnan(mid)] = -999
        out.append((np.c_[p, y, w], n, (t > .15) & on, bank, ndimage.gaussian_filter1d((built.distance(shapely.points(p)) < w + 9).astype(float), 4) > .4))
    return out
def shapes(R):
    """the beds and what is cut of the land for them, over the whole map: polygons, and the stations they came of"""
    beds, tops = [], []
    for r, n, cut, bank, wall in R:
        run = ndimage.gaussian_filter1d(np.clip((bank - r[:, 2] + DEEP) * np.where(wall, .3, 1.4), .7, np.where(wall, 1.2, 5)), 3)
        for w, out in ((r[:, 3], beds), (r[:, 3] + run, tops)):
            a, b = r[:, :2] - n * w[:, None], r[:, :2] + n * w[:, None]; q = []
            for i in range(len(r) - 1):
                if cut[i] and cut[i + 1]: h = shapely.convex_hull(shapely.multipoints([a[i], b[i], a[i + 1], b[i + 1]])); q.append(h)
            if q: out.append(unary_union(q).buffer(.05).simplify(FINE))
    return shapely.segmentize(unary_union(beds), 9), unary_union(tops)   # (a bed falls between its bends too)
def job(a):
    (A, C), T, bed, top, S, tree, houses = a; O = np.array([A * SIDE, C * SIDE]); B = box(0, 0, SIDE, SIDE); move = lambda g: shapely.transform(g, lambda c: c - O); bed, top = move(bed), move(top); houses = [move(h) for h in houses]; P = (S[S[:, 5] > 0] if S.shape[1] > 5 else S)[:, :2] - O   # (a river's middle: what lies there crosses it)
    r = lambda v: np.rint(np.asarray(v) * 100).astype(int); out = []; note = []; N = T[0]; F = flat(N); hard = N[F & ~np.isin(N[:, 1], (GROUND, SAND, GRAVEL))]; g = plan(hard[:, 2:]); g = g[shapely.intersects(g, top)] if len(hard) else []; H = unary_union([shapely.make_valid(q).buffer(.01) for q in g]) if len(g) else Polygon()
    mid = unary_union([Point(p).buffer(2.2) for p in P[(np.abs(P - 200) < 215).all(1)]] or [Polygon()]); over = [q for q in polys(H.intersection(top)) if q.intersects(mid)]; cross = unary_union(over) if over else Polygon(); beside = H.difference(cross.buffer(.02)); keep = unary_union([beside.buffer(CLEAR, join_style='mitre')] + [h.buffer(1., join_style='mitre') for h in houses]) if (len(g) or houses) else Polygon()
    if cross.area: keep = keep.difference(cross.buffer(3))
    top = top.difference(keep); top = unary_union([q for q in polys(top.buffer(-.4, join_style='mitre').buffer(.4, join_style='mitre')) if q.area > 6 and q.intersects(bed)]).simplify(.05); bed = bed.intersection(top.buffer(-.6, join_style='mitre')); bed = unary_union([q for q in polys(bed) if q.area > 2])
    if not top.area or not bed.area: return (A, C), None, note
    def snap(g): return shapely.set_precision(g, .01)
    top, bed = snap(top.intersection(B)), snap(bed.intersection(B)); ring = snap(top.difference(bed))
    def water(xy): k = tree.nearest(shapely.points(xy + O)); return S[k, 2]
    for lv in (0, 1):
        T_ = T[lv]; q = plan(T_[:, 2:]); soft = flat(T_) & np.isin(T_[:, 1], (GROUND, SAND, GRAVEL)); hit = soft & shapely.intersects(q, top); L = [T_[~hit]]; h = {}; rim = []
        turn = lambda t: np.sign((t[:, 5] - t[:, 2]) * (t[:, 10] - t[:, 4]) - (t[:, 7] - t[:, 4]) * (t[:, 8] - t[:, 2])); up = np.sign(np.median(turn(T_[soft].astype(np.int64)))) if soft.any() else 1; even = 2 if len(T_) and (T_[:, [3, 6, 9]] % 2 == 0).all() else 1
        def put(tri, y, part, look, down=False):
            c = r(tri)[:3]; a = (c[1, 0] - c[0, 0]) * (c[2, 1] - c[0, 1]) - (c[1, 1] - c[0, 1]) * (c[2, 0] - c[0, 0])
            if not a: return
            k = [0, 1, 2] if (np.sign(a) == up) != down else [0, 2, 1]; L.append(np.array([[part, look] + sum(([c[i, 0], int(round(y[i] / even)) * even, c[i, 1]] for i in k), [])]))
        def plane(t):
            v = t[2:].reshape(3, 3).astype(float); b, c = v[1] - v[0], v[2] - v[0]; d = b[0] * c[2] - b[2] * c[0]
            def y(x, z):
                for p in v:
                    if abs(p[0] - x) < .5 and abs(p[2] - z) < .5: return p[1]
                if not d: return v[:, 1].mean()
                X, Z = x - v[0, 0], z - v[0, 2]; return float(np.clip(v[0, 1] + (X * c[2] - Z * c[0]) / d * b[1] + (b[0] * Z - b[2] * X) / d * c[1], v[:, 1].min(), v[:, 1].max()))
            return y
        edge = top.boundary
        for i in np.nonzero(hit)[0]:
            y = plane(T_[i])
            for p in polys(q[i].difference(top)):
                for t in shapely.get_parts(shapely.constrained_delaunay_triangles(snap(p))):
                    c = shapely.get_coordinates(t)[:3]; e = [h.setdefault(tuple(v), y(*v)) for v in r(c).tolist()]; put(c, e, T_[i, 0], T_[i, 1])
            for p in polys(shapely.make_valid(q[i]).intersection(top)): 
                for v in r(shapely.get_coordinates(p)).tolist(): h.setdefault(tuple(v), y(*v)); rim.append(v)
        for t in T_[flat(T_) & ~soft & shapely.intersects(q, top)]:
            y = plane(t); c = Polygon(t[2:].reshape(3, 3)[:, [0, 2]] / 100.)
            for p in polys(shapely.make_valid(c).intersection(top)):
                for v in r(shapely.get_coordinates(p)).tolist(): h.setdefault(tuple(v), y(*v)); rim.append(v)
                if cross.area and p.intersects(cross) and lv < 2:
                    for u in shapely.get_parts(shapely.constrained_delaunay_triangles(snap(p))): e = shapely.get_coordinates(u)[:3]; put(e, [y(*v) - 45 for v in r(e)], P_BUILT, UNDER, True)
        if cross.area:
            for p in polys(cross):
                e = np.array(p.exterior.coords); 
                for a, b in zip(e[:-1], e[1:]):
                    if np.hypot(*(b - a)) < .05: continue
                    w = [min(h.items(), key=lambda kv: (kv[0][0] - v[0]) ** 2 + (kv[0][1] - v[1]) ** 2)[1] for v in (r(a), r(b))] if h else [0, 0]; a_, b_ = r(np.clip(a, 0, SIDE)), r(np.clip(b, 0, SIDE)); s = lambda v, y: [int(v[0]), int(round(y / even)) * even, int(v[1])]
                    for tri in ([s(a_, w[0]), s(b_, w[1]), s(b_, w[1] - 45)], [s(a_, w[0]), s(b_, w[1] - 45), s(a_, w[0] - 45)]):
                        for t in (tri, tri[::-1]): L.append(np.array([[P_BUILT, SIDEW] + sum(t, [])]))
        def withpts(poly, pts):   # the outline with those points on it that lie there
            def ringed(c):
                c = np.asarray(c); l = LineString(c); s = [(l.project(Point(v)), 0, tuple(v)) for v in c[:-1]]; s[0] = (0., 0, tuple(c[0])); k = shapely.distance(shapely.points(pts), l) < .012 if len(pts) else []; s += [(l.project(Point(v)), 1, tuple(v)) for v in pts[k]]; out = []
                for _, _, v in sorted(s):
                    if v not in out[-1:]: out.append(v)
                d = []; seen = set()
                for v in out:
                    if v not in seen: seen.add(v); d.append(v)
                return d if len(d) > 2 else None
            e = ringed(poly.exterior.coords); return Polygon(e, [x for x in (ringed(i.coords) for i in poly.interiors) if x]) if e else poly
        pts = np.unique(np.array(rim).reshape(-1, 2), axis=0) / 100.; bs = {}
        def low(xy): y = water(xy) * 100 - DEEP * 100; return y
        for p in polys(bed):
            for t in shapely.get_parts(shapely.constrained_delaunay_triangles(p)): c = shapely.get_coordinates(t)[:3]; put(c, low(c), *((P_SOFT, GROUND) if S.shape[1] > 5 else (P_HARD, GRAVEL)))   # (what is hard has no lake over it)
        be = bed.boundary; keys = np.array(list(h)) if h else np.zeros((0, 2)); vals = np.array(list(h.values()))
        for p in polys(ring):
            p2 = withpts(p, pts); p = p2 if p2.is_valid else p
            for t in shapely.get_parts(shapely.constrained_delaunay_triangles(p)):
                c = shapely.get_coordinates(t)[:3]; at = shapely.distance(shapely.points(c), be) < .011; y = low(c)
                for i in range(3):
                    if not at[i]:
                        v = h.get(tuple(r(c[i]).tolist())); y[i] = vals[np.argmin(((keys - r(c[i])) ** 2).sum(1))] if v is None else v
                put(c, y, *((P_BUILT, STONE) if S[tree.nearest(Point(c.mean(0) + O)), 4] else (P_SOFT, GROUND)))
        out.append(np.concatenate(L).astype('<i4'))
    note.append((len(over), round(cross.area, 1), len(T[0]), len(out[0]), len(T[1]), len(out[1]))); return (A, C), out, note
def cut(id_, W, SQ):
    O = json.load(open(f'{ROOT}/assets/real/{id_}/osm.json')); lakes = [shapely.make_valid(Polygon(np.reshape(l[1], (-1, 2)))) for l in O['lakes'] if len(l[1]) >= 6]; lakes = unary_union(lakes); shapely.prepare(lakes); Q = told(W); hard = [plan(N[flat(N) & ~np.isin(N[:, 1], (GROUND, SAND, GRAVEL)), 2:]) for N, F in Q.values()]; hard = np.concatenate([shapely.transform(g, lambda c, o=o: c + np.array(o) * SIDE) for g, o in zip(hard, Q)]); have = stored(SQ); L = np.load(f'{W}/lines.npy', allow_pickle=True); land = Land(Q); every = [shapely.make_valid(Polygon(np.reshape(b[6], (-1, 2)))) for b in O['buildings'] if len(b[6]) >= 6]; built = Near(np.concatenate([hard, np.array(every)])); R = levels(L, land, have, lakes, built); bed, top = shapes(R); none = {(x, z) for a, c in Q for x in (a - 1, a, a + 1) for z in (c - 1, c, c + 1)} - have; top = top.difference(unary_union([lakes] + [box(a * SIDE, c * SIDE, (a + 1) * SIDE, (c + 1) * SIDE).buffer(1, join_style='mitre') for a, c in none]))   # (a square the game makes has its border as it was)
    H = every; tr = shapely.STRtree(H); k = tr.query(top, predicate='intersects'); print(len(k), 'houses in the way'); H = [H[i] for i in k]; S = np.concatenate([np.c_[r[0], r[4]] for r in R]); tree = shapely.STRtree(shapely.points(S[:, :2])); jobs = []
    for (a, c), T in Q.items():
        b = box(a * SIDE - 20, c * SIDE - 20, a * SIDE + 420, c * SIDE + 420); near = np.abs(S[:, :2] - [(a + .5) * SIDE, (c + .5) * SIDE]).max(1) < 260; s = S[near]
        jobs.append(((a, c), T, bed.intersection(b), top.intersection(b), s, None, [h for h in H if h.intersects(b)]))
    with Pool(5) as X: res = X.map(run, jobs, chunksize=1)
    f = open(f'{W}/redo.bin', 'wb'); on = []
    for (at, out, note), j in zip(res, jobs):
        if out is None: continue
        on.append(at)
        if note[0][0]: print(at, 'slabs, their m2, triangles near was, is, far was, is', note[0])
        for T in out: f.write(struct.pack('<i', len(T))); f.write(T.tobytes())
    f.close(); np.array(on, '<i4').tofile(f'{W}/list2.bin'); print(len(on), 'squares cut; triangles', sum(len(j[1][0]) for j in jobs), '->', sum(len(r[1][0]) for r in res if r[1]), 'near,', sum(len(j[1][1]) for j in jobs), '->', sum(len(r[1][1]) for r in res if r[1]), 'far')
    O['beds'] = (O['beds'] if open(f'{W}/more').read() else []) + [[round(float(v), 2) for v in np.c_[r[0][:, :3], r[0][:, 3]].ravel()] for r in R]; O['streams'] = dried(O, built, top)
    with open(f'{ROOT}/assets/real/{id_}/osm.json', 'w') as f: json.dump(O, f, separators=(',', ':'))
def run(j): j = list(j); j[5] = shapely.STRtree(shapely.points(j[4][:, :2])) if len(j[4]) else None; return ((j[0], None, []) if j[5] is None or not j[3].area else job(j))

# ---- a river between two lakes at the map's own water level (#1070: the Aare at Interlaken was the photograph's blue on ground that lay up to 15 m over the lakes): its bed is cut BELOW that level, in the squares and in the
# map's heights, and so the lakes' water is in it, to float in and with no trees.   python3 tools/realworld/rivers.py lauterbrunnen W lakelist SQ; squares.sh --tell; ... W lakecut SQ; squares.sh --redo, as above. The outlines: bake.py's cached map (osm/land*.json)
LAKE = {'lauterbrunnen': ('Aare', (-2500, -1750, -1100, 3900), 3.)}      # (its name, where, how deep)
def outline(id_):
    """the river's outlines that its named middle runs through, and that middle"""
    name, b, _ = LAKE[id_]; M = json.load(open(f'{ROOT}/assets/real/{id_}/meta.json')); d = os.path.expanduser(f'~/.cache/skywright-real/{id_}/osm'); read = lambda f: json.load(open(f'{d}/{f}.json'))['elements']; at = lambda g: np.c_[SH.to_local(M, np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))]; G = []
    for e in read('land') + read('land_rel'):
        t = e.get('tags', {})
        if not (t.get('natural') == 'water' or t.get('waterway') == 'riverbank'): continue
        if e['type'] == 'way' and len(e.get('geometry', [])) > 3: G.append(shapely.make_valid(Polygon(at(e['geometry']))))
        elif 'members' in e:
            ring = lambda inner: unary_union(list(shapely.get_parts(shapely.polygonize(shapely.get_parts([unary_union([LineString(at(m['geometry'])) for m in e['members'] if len(m.get('geometry') or []) > 1 and (m['role'] == 'inner') == inner])])))) or [Polygon()]); G.append(ring(False).difference(ring(True)))
    L = [LineString(at(e['geometry'])).intersection(box(*b)) for e in read('waterways') if e.get('tags', {}).get('name') == name and len(e.get('geometry', [])) > 1]; mid = unary_union([l for l in L if not l.is_empty])
    g = unary_union([q for q in polys(unary_union([shapely.make_valid(q).intersection(box(*b)) for q in G if q.intersects(mid)]).buffer(.5).buffer(-.5)) if q.area > 2000]); return g, mid
def heights(id_): M = json.load(open(f'{ROOT}/assets/real/{id_}/meta.json')); q = M['hi']; u = np.frombuffer(gzip.decompress(open(f'{ROOT}/assets/real/{id_}/hi.bin.gz', 'rb').read()), '<u2').reshape(q['n'], q['n']).astype(np.int64); return M, q, np.cumsum(u, axis=1) % 65536
def lakelist(id_, W, SQ):
    os.makedirs(W, exist_ok=True); g, mid = outline(id_); M, q, U = heights(id_); deep = LAKE[id_][2]; sp = q['size'] / (q['n'] - 1); x0, z0, x1, z1 = (int(v) for v in g.bounds); X, Z = np.meshgrid(np.arange(x0, x1, 4.) + 2, np.arange(z0, z1, 4.) + 2); h = ndimage.map_coordinates(U / 8 - 200, [(Z - q['z0']) / sp, (X - q['x0']) / sp], order=1)
    dry = shapely.contains_xy(g.buffer(4), X, Z) & (h > M['water'] - deep + .5); dry = unary_union([box(x - 2, z - 2, x + 2, z + 2) for x, z in zip(X[dry], Z[dry])]).buffer(6).buffer(-3); bed = unary_union([p for p in polys(g.intersection(dry)) if p.area > 300]).simplify(.4)      # (what is lake already stays)
    have = stored(SQ); near = bed.buffer(24); on = sorted(k for k in have if near.intersects(box(k[0] * SIDE, k[1] * SIDE, (k[0] + 1) * SIDE, (k[1] + 1) * SIDE))); np.array(on, '<i4').tofile(f'{W}/list.bin'); open(f'{W}/bed.wkb', 'wb').write(shapely.to_wkb(bed)); open(f'{W}/mid.wkb', 'wb').write(shapely.to_wkb(mid)); print(round(bed.area), 'm2 of', round(g.area), 'to be cut,', len(on), 'squares')
def lakecut(id_, W, SQ):
    bed, mid = (shapely.from_wkb(open(f'{W}/{f}.wkb', 'rb').read()) for f in ('bed', 'mid')); M, q, U = heights(id_); deep = LAKE[id_][2]; floor = M['water'] - deep; Q = told(W); land = Land(Q); O = json.load(open(f'{ROOT}/assets/real/{id_}/osm.json')); H = [shapely.make_valid(Polygon(np.reshape(b[6], (-1, 2)))) for b in O['buildings'] if len(b[6]) >= 6]; tr = shapely.STRtree(H)
    hard = np.concatenate([shapely.transform(plan(N[flat(N) & ~np.isin(N[:, 1], (GROUND, SAND, GRAVEL)), 2:]), lambda c, o=o: c + np.array(o) * SIDE) for o, (N, F) in Q.items()]); built = Near(np.concatenate([hard, np.array([H[i] for i in tr.query(bed.buffer(60), predicate='intersects')])]))
    # how far each bit of its edge has to go back to meet the land at a slope of 2 in 3, FAR m at the most
    FAR = 22.; E = []
    for p in polys(bed):
        for ring in [p.exterior, *p.interiors]:
            n = max(8, int(ring.length / 5)); c = np.array([ring.interpolate(i / n, normalized=True).coords[0] for i in range(n)]); d = np.roll(c, -1, 0) - np.roll(c, 1, 0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; o = np.c_[-d[:, 1], d[:, 0]]; o[shapely.contains_xy(p, *(c + o * .6).T)] *= -1
            R = np.arange(1, FAR + .1); hh = np.array([land.at(*(c + o * r).T) for r in R]); hh = np.where(np.isnan(hh), floor + .7 * R[:, None], hh); ok = hh - floor <= R[:, None] * .7; back = np.where(ok.any(0), R[ok.argmax(0)], FAR)
            back = np.maximum(ndimage.gaussian_filter1d(back, 2, mode='wrap'), 1.); wall = built.distance(shapely.points(c)) < np.minimum(back, 7) + 1; E.append(np.c_[c, np.full(n, floor + DEEP), back, wall, np.zeros(n)])
    E = np.concatenate(E); top = unary_union([bed, *shapely.buffer(shapely.points(E[:, :2]), E[:, 3], quad_segs=3)]).simplify(.3); m = [l.interpolate(t).coords[0] for l in shapely.get_parts(shapely.get_parts([mid])) for t in np.arange(0, l.length, 4)]; m = np.array([v for v in m if bed.contains(Point(v))]); S = np.r_[E, np.c_[m, np.full(len(m), floor + DEEP), np.zeros((len(m), 2)), np.ones(len(m))]]; bed = shapely.segmentize(bed, 20); jobs = []
    lost = {(x, z) for a, c in Q for x in (a - 1, a, a + 1) for z in (c - 1, c, c + 1)} - stored(SQ); top = top.difference(unary_union([box(a * SIDE, c * SIDE, (a + 1) * SIDE, (c + 1) * SIDE).buffer(1, join_style='mitre') for a, c in lost] or [Polygon()]))
    for (a, c), T in Q.items():
        b = box(a * SIDE - 20, c * SIDE - 20, a * SIDE + 420, c * SIDE + 420); near = np.abs(S[:, :2] - [(a + .5) * SIDE, (c + .5) * SIDE]).max(1) < 260; jobs.append(((a, c), T, bed.intersection(b), top.intersection(b), S[near], None, [H[i] for i in tr.query(b) if H[i].intersects(top)]))
    with Pool(5) as X: res = X.map(run, jobs, chunksize=1)
    on = []
    with open(f'{W}/redo.bin', 'wb') as f:
        for at, out, note in res:
            if out is None: continue
            on.append(at); print(at, 'slabs, their m2, triangles near was, is, far was, is', note[0])
            for T in out: f.write(struct.pack('<i', len(T))); f.write(T.tobytes())
    np.array(on, '<i4').tofile(f'{W}/list2.bin')
    # the map's own heights, which say what is water and how deep (19.5 m apart: those a little way out too, or its edge would be dry; none that a square the game makes is made of: its border is a stored one's)
    sp = q['size'] / (q['n'] - 1); g = bed.buffer(sp * .55); x0, z0, x1, z1 = g.bounds; i = np.arange(int((x0 - q['x0']) / sp), int((x1 - q['x0']) / sp) + 2); j = np.arange(int((z0 - q['z0']) / sp), int((z1 - q['z0']) / sp) + 2); I, J = np.meshgrid(i, j); k = shapely.contains_xy(g, q['x0'] + I * sp, q['z0'] + J * sp)
    made = unary_union([box(a * SIDE, c * SIDE, (a + 1) * SIDE, (c + 1) * SIDE) for a, c in lost]).buffer(sp, join_style='mitre'); k &= ~shapely.contains_xy(made, q['x0'] + I * sp, q['z0'] + J * sp); low = int(round((floor - .5 + 200) * 8)); V = U[J[k], I[k]]; U[J[k], I[k]] = np.minimum(V, low); print(int((V > low).sum()), 'heights lowered')
    D = np.diff(U, axis=1, prepend=0) % 65536; open(f'{ROOT}/assets/real/{id_}/hi.bin.gz', 'wb').write(gzip.compress(D.astype('<u2').tobytes(), 9, mtime=0)); print(len(on), 'squares cut')
if __name__ == '__main__': {'list': listed, 'cut': cut, 'lakelist': lakelist, 'lakecut': lakecut}[sys.argv[3]](sys.argv[1], sys.argv[2], *sys.argv[4:])
