#!/usr/bin/env python3
"""Shores that run as the real ones do (#1090). The heights of the map had a point in the water a fixed depth and one beside it a fixed height over it, and so the water's edge went round the grid's cells, 12 to 20 m a step: lakes, the
Aare and Bora Bora's coast had teeth. Here, of a place whose water lies at the map's own level, by the map's outlines (bake.py's cached ones):
  the stored squares' bare ground is cut along the outline and a few lines beside it, and at the outline it is as high as the water, from there down and up; what is built (roads, quays, houses' ground) stays, and what touches it
  the map's heights (hi.bin.gz): of a point in the water its depth is what puts the waterline, between it and the dry ones beside it, where the outline crosses. The squares the game makes itself are of these, and where a stored one
  lies beside such a one, its border is too. Among stored ones they only say what is water, and say so OUT m further out, or the edge of the water would be dry to stand in

  W: any folder; SQ: the place's squares
  <venv python> tools/realworld/shores.py ID W list SQ                    W/list.bin; the heights are put in
  node --import ./tools/test/node/setup.mjs tools/realworld/shore_sides.mjs ID W/sides.json
  sh tools/bake/squares.sh SQ --country --tell W/tell.bin --of W/list.bin
  <venv python> tools/realworld/shores.py ID W cut SQ                     W/redo.bin, W/list2.bin
  sh tools/bake/squares.sh SQ --country --redo W/redo.bin --of W/list2.bin --to W/s      (then W/s/n and W/s/f over the place's, and the index as SQUARES.md says)
Run again on its own squares it changes next to nothing. After rivers.py (its three cuts), where both are needed. Needs numpy, scipy, shapely 2.1."""
import gzip, json, os, struct, sys, warnings
import numpy as np, shapely
from multiprocessing import Pool
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import swissheights as SH, rivers as RV
ROOT, SIDE = RV.ROOT, RV.SIDE; SOFT = (RV.GROUND, RV.SAND, RV.GRAVEL); R = 45.; LINES = (-10., 0., 5., 12.); WIDE = 40.; VERGE = .8; UNDER = .5   # (VERGE: this near to what is built the ground stays; the game has nothing in the water nearer to its level than that: src/world.js shoreSnap)
#        the sea all round its land, or lakes in it; how steep the bed goes down, and the bank up at the water, over how many m it may have risen 20 more, and how deep it is at the least; how deep a point of the grid may be for the line's sake; how much further out the heights say water among stored squares
PLACE = {'lauterbrunnen': dict(sea=False, slope=.35, bank=.6, rise=15., least=2., most=60., out=6.), 'islands': dict(sea=True, slope=.1, bank=.35, rise=26., least=.4, most=4., out=4.)}

def outline(id_, M, q, h):
    """the water at the map's level, as the map has it"""
    d = os.path.expanduser(f'~/.cache/skywright-real/{id_}/osm'); read = lambda f: json.load(open(f'{d}/{f}.json'))['elements']; at = lambda g: np.c_[SH.to_local(M, np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))]
    B = box(q['x0'], q['z0'], q['x0'] + q['size'], q['z0'] + q['size']).buffer(900, join_style='mitre'); sp = q['size'] / (q['n'] - 1); G = []; ringed = lambda L: unary_union(list(shapely.get_parts(shapely.polygonize(shapely.get_parts([unary_union(L)])))) or [Polygon()])
    if PLACE[id_]['sea']: return B.difference(ringed([LineString(at(e['geometry'])) for e in read('coast_hi') if e['type'] == 'way' and len(e.get('geometry', [])) > 1]))
    from scipy import ndimage
    for e in read('land') + read('land_rel'):
        t = e.get('tags', {})
        if not (t.get('natural') == 'water' or t.get('landuse') in ('reservoir', 'basin') or t.get('waterway') == 'riverbank'): continue
        if e['type'] == 'way' and len(e.get('geometry', [])) > 3: g = shapely.make_valid(Polygon(at(e['geometry'])))
        elif 'members' in e: of = lambda inner: ringed([LineString(at(m['geometry'])) for m in e['members'] if len(m.get('geometry') or []) > 1 and (m['role'] == 'inner') == inner]); g = of(False).difference(of(True))
        else: continue
        g = g.intersection(B)
        if g.area < 300: continue
        x0, z0, x1, z1 = g.bounds; st = max(4, np.sqrt(g.area) / 25); X, Z = np.meshgrid(np.arange(x0, x1, st) + st / 2, np.arange(z0, z1, st) + st / 2); i = shapely.contains_xy(g, X, Z)
        if i.any() and (ndimage.map_coordinates(h, [(Z[i] - q['z0']) / sp, (X[i] - q['x0']) / sp], order=1, mode='nearest') < M['water']).mean() > .3: G.append(g)     # (water by the heights already: one higher up has a mesh of its own)
    W = unary_union(G); small = [Polygon(r) for p in RV.polys(W) for r in p.interiors if Polygon(r).area < 3000]     # (an islet the heights never had, deep down there, is too small for their grid: a grey shelf. It stays out)
    deep = [r for r in small if (ndimage.map_coordinates(h, [(np.asarray(r.exterior.coords)[:, 1] - q['z0']) / sp, (np.asarray(r.exterior.coords)[:, 0] - q['x0']) / sp], order=1, mode='nearest') < M['water'] - 5).all()]; print(len(deep), 'islets left out', [tuple(round(v) for v in r.centroid.coords[0]) for r in deep]); return unary_union([W, *[r.buffer(.1) for r in deep]])
class Shore:
    """how far from the outline a point is: below 0 in the water; no further than far m, else +-inf"""
    def __init__(s, P):
        s.P = P; c = [np.asarray(l.coords) for l in shapely.get_parts(shapely.get_parts([P.boundary]))]; s.L = shapely.linestrings(np.concatenate([np.stack([a[:-1], a[1:]], 1) for a in c])); s.tree = shapely.STRtree(s.L); shapely.prepare(P)
    def at(s, x, z, far=R + 30):
        x, z = np.ravel(x), np.ravel(z); d = np.full(len(x), np.inf); i, v = s.tree.query_nearest(shapely.points(x, z), max_distance=far, return_distance=True, all_matches=False); d[i[0]] = v; return np.where(shapely.contains_xy(s.P, x, z), -d, d)
def places(id_, SQ):
    have = RV.stored(SQ); I = json.load(open(f'{ROOT}/assets/real/{id_}/squares.json')); m = I['m']; made = {(a, m[k]) for k in range(0, len(m), 3) for a in range(m[k + 1], m[k + 2] + 1)} - have; return have, made
def heights(id_, have, made):
    """the grid with the waterline where the outline crosses it"""
    M, q, U = RV.heights(id_); C = PLACE[id_]; n = q['n']; sp = q['size'] / (n - 1); wl = M['water']; h = U / 8 - 200; P = outline(id_, M, q, h); k = np.arange(n); I, J = np.meshgrid(k, k); X, Z = q['x0'] + I * sp, q['z0'] + J * sp
    inner = np.zeros((n, n), bool); stored = np.zeros((n, n), bool); a0, c0 = np.floor(X / SIDE).astype(int), np.floor(Z / SIDE).astype(int); S = set(have)
    ok = np.zeros((n, n), bool); lo = lambda V, d: np.floor((V + d * sp * 1.5) / SIDE).astype(int); near = {(a, c) for a, c in S}; table = np.zeros((400, 400), bool)
    for a, c in near: table[a + 200, c + 200] = True
    ok[:] = True
    for d in (-1, 1):
        for e in (-1, 1): ok &= table[np.clip(lo(X, d) + 200, 0, 399), np.clip(lo(Z, e) + 200, 0, 399)]                        # (stored squares all round it)
    dist = Shore(P).at(X, Z).reshape(n, n); d = np.where(ok & ((dist < 0) | (h < wl + 6)), dist - C['out'], dist); g = h.copy(); close = np.abs(d) < R; keep = np.zeros((n, n), bool)
    if id_ in RV.LAKE: A = RV.outline(id_)[0].buffer(14); keep = shapely.contains_xy(A, X, Z) & ok & (h < wl)                       # (the Aare's, lowered by rivers.py lakecut)
    wet = (d < 0) & close; dry = (d >= 0) & close & ~keep; g[dry] = np.maximum(h[dry], wl + .6); b = np.where(d >= 0, g - wl, np.nan); need = []; np.seterr(all='ignore'); warnings.simplefilter('ignore')
    for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, -1), (-1, 1)):
        s = lambda V: np.roll(V, (-dj, -di), (0, 1)); D, Bb = s(d), s(b); t = -d / np.maximum(D - d, 1e-6); need.append(np.where(wet & (D >= 0) & np.isfinite(D), Bb * t / np.maximum(1 - t, .02), np.nan))
    a = np.nanmedian(np.array(need), 0)
    edge = wet & ~np.isnan(a); g[edge] = wl - np.clip(a[edge], UNDER, C['most']); rest = wet & ~edge; g[rest] = np.minimum(h[rest], wl - C['least']); g[keep] = h[keep]; V = np.rint((g + 200) * 8).astype(np.int64); near_ = close & ~keep; V[~near_] = U[~near_]
    return M, q, h, V, P
def listed(id_, W, SQ):
    os.makedirs(W, exist_ok=True); have, made = places(id_, SQ); M, q, h, V, P = heights(id_, have, made); g = V / 8 - 200; n = q['n']; sp = q['size'] / (n - 1); print(int((V != np.rint((h + 200) * 8)).sum()), 'heights changed; the most up, down', round(float((g - h).max()), 1), round(float((h - g).max()), 1))
    near = P.boundary.buffer(WIDE + 1, quad_segs=2).simplify(1); shapely.prepare(near); on = {k for k in have if near.intersects(box(k[0] * SIDE, k[1] * SIDE, (k[0] + 1) * SIDE, (k[1] + 1) * SIDE))}
    j, i = np.nonzero(V != np.rint((h + 200) * 8)); touched = {(int((q['x0'] + (a + e) * sp) // SIDE), int((q['z0'] + (b + f) * sp) // SIDE)) for a, b in zip(i, j) for e in (-1, 0, 1) for f in (-1, 0, 1)}; on |= {k for k in have & touched if any((k[0] + e, k[1] + f) in made for e, f in ((1, 0), (-1, 0), (0, 1), (0, -1)))}
    on = sorted(on); np.array(on, '<i4').tofile(f'{W}/list.bin'); D = np.diff(V, axis=1, prepend=0) % 65536; open(f'{ROOT}/assets/real/{id_}/hi.bin.gz', 'wb').write(gzip.compress(D.astype('<u2').tobytes(), 9, mtime=0)); open(f'{W}/water.wkb', 'wb').write(shapely.to_wkb(P)); np.savez(f'{W}/h.npz', was=h, now=g); print(len(on), 'squares;', round(P.length / 1000, 1), 'km of shore')
def ground(sd, y, C):
    """a bare point's height over the water, at sd m from the outline (below 0 in the water), which was y"""
    a = np.abs(sd); w = 1 - np.clip((a - 25) / 15, 0, 1); w = w * w * (3 - 2 * w); want = -np.minimum(a * C['slope'], C['least']); low = np.minimum(y, want); steep = np.clip(a / 18, 0, 1); steep = steep * steep * (3 - 2 * steep); wet = low + (want - low) * (1 - steep)
    dry = np.minimum(np.maximum(y, np.minimum(a * .2, .6)), a * C['bank'] + 20 * (a / C['rise']) ** 3); return y + (np.where(sd < 0, wet, dry) - y) * w
def cornered(f):
    try: return shapely.get_parts(shapely.constrained_delaunay_triangles(f))
    except shapely.errors.GEOSException:
        if f.area > .02: raise
        return []     # (a sliver narrower than the cm the points are rounded to)
def job(j):
    (A, c_), T, bands, lines, hard, C, wl, sides, P = j; O = np.array([A * SIDE, c_ * SIDE], float); out = []; S = Shore(P) if P is not None else None; n0 = [len(t) for t in T]
    fixed_ = shapely.STRtree(hard) if len(hard) else None
    for T_ in T:
        flat = RV.flat(T_); soft = flat & np.isin(T_[:, 1], SOFT); t = T_[soft]; L = [T_[~soft]]; even = 2 if len(T_) and (T_[:, [3, 6, 9]] % 2 == 0).all() else 1; tri = t[:, 2:].reshape(-1, 3, 3).astype(float); poly = shapely.polygons(tri[:, :, [0, 2]] / 100. + O)
        onside = np.zeros(len(t), bool)
        for e, m in enumerate(sides):
            if m: v = tri[:, :, 0 if e < 2 else 2] == (40000 if e & 1 else 0); onside |= v.sum(1) > 1
        hit = np.zeros(len(t), bool)
        if lines is not None: shapely.prepare(lines); hit = shapely.intersects(lines, poly)
        none = shapely.area(poly) < 1e-6; split = hit & ~onside & ~none; pieces = [[] for _ in t]; fresh = []
        for i in np.nonzero(split)[0]:
            for b in bands:
                if not b.intersects(poly[i]): continue
                for p in RV.polys(poly[i].intersection(b)): pieces[i].append(p); fresh.append(shapely.get_coordinates(p))
        new = np.unique(np.rint(np.concatenate(fresh) * 100).astype(int), axis=0) if fresh else np.zeros((0, 2), int); tree = shapely.STRtree(shapely.points(new / 100.)) if len(new) else None
        def fitted(p):    # its outline with the points of the others that lie on it: no neighbour has a corner that it hasn't
            c = np.asarray(p.exterior.coords); k = new[tree.query(p.exterior, predicate='dwithin', distance=.011)] / 100.; l = p.exterior; s = sorted([(l.project(shapely.Point(v)), tuple(np.rint(v * 100).astype(int))) for v in np.r_[c[:-1], k]]); r = []
            for _, v in s:
                if v not in r: r.append(v)
            if len(r) < 3: return None
            f = Polygon(np.array(r) / 100.); return f if f.is_valid and f.area > 0 else p
        tris, src, look = [], [], []
        for i in range(len(t)):
            todo = pieces[i] if split[i] else None
            if todo is None:
                if none[i] or tree is None or not len(tree.query(poly[i], predicate='dwithin', distance=.011)): tris.append(np.rint(tri[i][:, [0, 2]] + O * 100).astype(int)); src.append(i); continue
                todo = [poly[i]]
            for p in todo:
                f = fitted(p) if not len(p.interiors) else p
                if f is None: continue
                for u in cornered(f): tris.append(np.rint(shapely.get_coordinates(u)[:3] * 100).astype(int)); src.append(i)
        if not tris: out.append(T_); continue
        K = np.array(tris); src = np.array(src); ar = lambda k: (k[:, 1, 0] - k[:, 0, 0]) * (k[:, 2, 1] - k[:, 0, 1]) - (k[:, 1, 1] - k[:, 0, 1]) * (k[:, 2, 0] - k[:, 0, 0]); first = tri[:, :, [0, 2]].astype(np.int64); up = np.sign(ar(first)); a = ar(K); whole = np.array([split[i] for i in src]); ok = (a != 0) | ~whole; K, src, a = K[ok], src[ok], a[ok]; turn = (np.sign(a) != up[src]) & (a != 0)     # (one with no area of its own holds a border's point: it stays)
        K[turn] = K[turn][:, [0, 2, 1]]
        # each corner's height on the triangle it came of, one for all that meet there; then what the shore makes of it
        v = tri[src]; b, d = v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]; det = b[:, 0] * d[:, 2] - b[:, 2] * d[:, 0]; det[det == 0] = 1; X = K - (O * 100).astype(int); dx, dz = X[:, :, 0] - v[:, None, 0, 0], X[:, :, 1] - v[:, None, 0, 2]; y = v[:, None, 0, 1] + (dx * d[:, None, 2] - dz * d[:, None, 0]) / det[:, None] * b[:, None, 1] + (b[:, None, 0] * dz - b[:, None, 2] * dx) / det[:, None] * d[:, None, 1]; y = np.clip(y, v[:, :, 1].min(1)[:, None], v[:, :, 1].max(1)[:, None])
        pt, back = np.unique(K.reshape(-1, 2), axis=0, return_inverse=True); back = back.ravel(); first_ = np.full(len(pt), np.nan); own = {tuple(p): h for p, h in zip(np.rint(tri[:, :, [0, 2]].reshape(-1, 2) + O * 100).astype(int).tolist(), tri[:, :, 1].ravel())}; first_[back] = y.ravel()
        h0 = np.array([own.get(tuple(p), f) for p, f in zip(pt.tolist(), first_)]); p = pt * .01; h1 = h0.copy()
        if S is not None: s = S.at(p[:, 0], p[:, 1]); k = np.abs(s) < WIDE; h1[k] = (ground(s[k], h0[k] / 100. - wl, C) + wl) * 100
        if fixed_ is not None: k = np.unique(fixed_.query(shapely.points(p), predicate='dwithin', distance=VERGE)[0]); h1[k] = h0[k]
        loc = pt - (O * 100).astype(int)
        for e, m in enumerate(sides):     # beside a square the game makes: that one's heights
            if m: k = np.nonzero(loc[:, 0 if e < 2 else 1] == (40000 if e & 1 else 0))[0]; h1[k] = [m.get(v, h) for v, h in zip(loc[k, 1 if e < 2 else 0].tolist(), h1[k])]
        h1 = np.rint(h1 / even).astype(int) * even; Y = np.stack([X[:, :, 0], h1[back].reshape(-1, 3), X[:, :, 1]], 2); ok = ~((Y[:, 0] == Y[:, 1]).all(1) | (Y[:, 1] == Y[:, 2]).all(1) | (Y[:, 0] == Y[:, 2]).all(1)); L.append(np.c_[t[src][ok, :2], Y[ok].reshape(-1, 9)]); out.append(np.concatenate(L).astype('<i4'))
    return (A, c_), out, n0
def cut(id_, W, SQ):
    C = PLACE[id_]; wl = json.load(open(f'{ROOT}/assets/real/{id_}/meta.json'))['water']; P = shapely.from_wkb(open(f'{W}/water.wkb', 'rb').read()); B_ = json.load(open(f'{W}/sides.json')); Q = RV.told(W); P = shapely.make_valid(P.simplify(.6)); jobs = []
    for T in Q.values():     # (the walls rivers.py stood round the Aare's bed, with a spike at every corner they went round: bank like the rest)
        for t in T: t[(t[:, 0] == RV.P_BUILT) & (t[:, 1] == RV.STONE) & (t[:, [3, 6, 9]].min(1) < (wl - 1) * 100) & (id_ in RV.LAKE), :2] = RV.P_SOFT, RV.GROUND
    hard = {k: shapely.transform(RV.plan(np.concatenate([t[~(RV.flat(t) & np.isin(t[:, 1], SOFT)) & (t[:, 0] != RV.P_SEA)] for t in T])[:, 2:]), lambda c, k=k: c + np.array(k) * SIDE) for k, T in Q.items()}
    def near(g, b): return shapely.make_valid(shapely.clip_by_rect(g, *b.bounds))
    for (a, c), T in Q.items():
        b = box(a * SIDE - 110, c * SIDE - 110, a * SIDE + 510, c * SIDE + 510); w = near(P, b); inb = box(a * SIDE, c * SIDE, (a + 1) * SIDE, (c + 1) * SIDE).buffer(1); w0 = None; bands = []; lines = None
        frame = b.buffer(-60, join_style='mitre')
        if not w.is_empty and w.boundary.intersection(b.buffer(-1, join_style='mitre')).length > 0:
            w0 = w; g = [shapely.make_valid(near(w.buffer(l, quad_segs=2).simplify(1.5) if l else w, frame)) for l in LINES]; g = [unary_union(g[:k + 1]) for k in range(len(g))]; rim = frame.boundary.buffer(.05); last = None
            for k in range(len(g) + 1): cur = g[k] if k < len(g) else frame; bands.append(cur if last is None else cur.difference(last)); last = cur
            lines = unary_union([x.boundary for x in g]).difference(rim)
            if lines.is_empty: lines = None
        h = np.concatenate([hard[k] for k in ((a + i, c + j) for i in (-1, 0, 1) for j in (-1, 0, 1)) if k in hard]); h = h[shapely.intersects(h, inb)] if len(h) else h; e = B_.get(f'{a},{c}', {}); sides = [dict(zip(e[k][::2], e[k][1::2])) if k in e else None for k in '0123']; jobs.append(((a, c), T, bands, lines, h, C, wl, sides, None if w0 is None else w0.intersection(b.buffer(-1, join_style='mitre'))))
    with Pool(6) as X: res = X.map(job, jobs, chunksize=2)
    with open(f'{W}/redo.bin', 'wb') as f:
        for _, out, _ in res:
            for T in out: f.write(struct.pack('<i', len(T))); f.write(T.tobytes())
    np.array([r[0] for r in res], '<i4').tofile(f'{W}/list2.bin'); print(len(res), 'squares; triangles near', sum(r[2][0] for r in res), '->', sum(len(r[1][0]) for r in res), 'far', sum(r[2][1] for r in res), '->', sum(len(r[1][1]) for r in res))
if __name__ == '__main__': {'list': listed, 'cut': cut}[sys.argv[3]](sys.argv[1], sys.argv[2], sys.argv[4])
