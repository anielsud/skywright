#!/usr/bin/env python3
"""The Jungfrau's roads, drawn anew by the road pipeline (#891), put into the squares that are stored: what the old roads were is taken out with the ground close round them, the new ones are laid in that gap, and the ground beside
them goes over, within OUT m, to the ground as it was. All else of a square stays to the cm: its cliffs, its borders, its railways and river beds. Near and far alike.
  the gap     every old road with EDGE m round it, every new one with OUT m; not a railway's bed (but where a road crosses it on its level), not a river's, not a square that isn't stored. One outline for the whole map, so the two
              squares at a border cut alike
  heights     a road's own are the drawing's; the ground's are the drawing's at the road and the old ones at the gap's rim, between them by how near each is. Where a road comes right up to the rim: a wall from one to the other
  paths       footpaths and farm tracks are no streets, though the old files pave them alike: they stay, and lie on over the new ground up to the new road
  structures  the old roads' bridges, walls and tunnels go, a railway's stay (told by what they stand nearer to, piece by piece)
  W: any folder; W/lines.npz: the old lines (tools/realworld/newroads_lines.py); W/list.bin: the squares (a, c; i32), W/tell.bin: what squares.sh tells of them, W/new.bin: the new pieces (bake_ground's BAKE_TELL)
  python3 tools/realworld/newroads.py W gap [a_c ...]           W/gap.bin: its outline in each square, and which faces are whose
  python3 tools/realworld/newroads.py W cut [a_c ...]           W/redo.bin, W/marks.bin, W/list2.bin (with squares named: only those)
  sh tools/bake/squares.sh SQ --country --redo W/redo.bin --marks W/marks.bin --of W/list2.bin --to W/s
Needs numpy, scipy, shapely 2.1."""
import os, struct, sys, time
import numpy as np, shapely
from multiprocessing import Pool
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union
SQ = 40000; OUT, EDGE, CLEAR, MARGIN, THIN = 1000, 150, 80, 6000, 60      # (all in cm)
GROUND, ROAD, WALK, KERB, SIDE, STONE, DECK, UNDER, PIER, TUBE, FLOOR, LAMP, WHITE, YELLOW, WATER, SAND, GRAVEL, PAVERS, BALLAST = range(19); SOFT, HARD, BUILT = 0, 1, 2
NATURAL = (GROUND, SAND, GRAVEL); T0 = time.time(); say = lambda *a: print('%4.0fs' % (time.time() - T0), *a, flush=True)
def told(W):
    """the squares as they are: (a, c) -> [near, far], each n x 11: part, look, three corners in cm of the world"""
    d = np.fromfile(f'{W}/tell.bin', '<i4'); o = 0; out = {}
    for a, c in np.fromfile(f'{W}/list.bin', '<i4').reshape(-1, 2).tolist():
        L = []
        for k in range(2): n = d[o]; t = d[o + 1:o + 1 + n * 11].reshape(-1, 11).copy(); t[:, [2, 5, 8]] += a * SQ; t[:, [4, 7, 10]] += c * SQ; L.append(t); o += 1 + n * 11
        out[a, c] = L
    return out
LANES = None
def stray(t):
    """slivers of wall, under 40 cm long, that stand in a lane (in some tunnels' mouths, where two roads lie close) -> a mask. W/lanes.bin: the lanes, if they are there already"""
    v = corners(t); e = v.max(1) - v.min(1); out = np.isin(t[:, 1], (STONE, SIDE)) & (e[:, 0] < 40) & (e[:, 2] < 40); k = np.flatnonzero(out)
    if LANES is None or not len(k): return np.zeros(len(t), bool)
    d, i = LANES[0].query(v[k].mean(1)[:, [0, 2]], distance_upper_bound=90); y = LANES[1][np.minimum(i, len(LANES[1]) - 1)]; out[k] = np.isfinite(d) & (v[k][:, :, 1].min(1) < y + 190) & (v[k][:, :, 1].max(1) > y + 30); return out
def sealed(t):
    """a square's new triangles and, where a kerb leaves a small opening (the road's edge runs straight past a point its top turns at), the pieces that close it"""
    if not len(t) or not (t[:, 1] == KERB).any(): return t
    u, q = np.unique(corners(t).reshape(-1, 3), axis=0, return_inverse=True); q = q.reshape(-1, 3); e = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 0]]]); w = np.tile(np.arange(len(t)), 3); k = np.sort(e, 1); k = k[:, 0].astype(np.int64) * len(u) + k[:, 1]; _, i, c = np.unique(k, return_inverse=True, return_counts=True); one = (c[i.ravel()] == 1) & (e[:, 0] != e[:, 1]) & (t[w, 0] != BUILT); to = {}
    for (a, b), j in zip(e[one].tolist(), w[one].tolist()): to.setdefault(b, []).append((a, j))      # (the other way round: a piece that closes it looks the way its neighbours do)
    out = []; done = set()
    for s0 in to:
        for a0, j0 in to[s0]:      # (the shortest way round that comes back: where two openings touch each is closed by itself)
            if (s0, a0) in done: continue
            came = {a0: None}; row = [a0]; end = None
            for _ in range(14):
                nxt = []
                for p in row:
                    for a, j in to.get(p, ()):
                        if (p, a) in done or a in came: continue
                        if a == s0: end = (p, j); break
                        came[a] = (p, j); nxt.append(a)
                    if end: break
                if end or not nxt: break
                row = nxt
            if not end: continue
            L = [end[0]]; J = [end[1]]
            while came[L[-1]] is not None: J.append(came[L[-1]][1]); L.append(came[L[-1]][0])
            J.append(j0); L.append(s0); L = L[::-1]; done.update(zip(L, L[1:] + L[:1]))
            if len(L) < 3 or not (t[J, 1] == KERB).any(): continue
            out += filled(u, L)
    return np.r_[t, np.array(out, t.dtype)] if out else t
def filled(u, L):
        out = []
        v = u[L].astype(float)
        while len(L) > 2:      # (ear by ear, the smallest first)
            n_ = len(L); A = [np.linalg.norm(np.cross(v[i] - v[i - 1], v[(i + 1) % n_] - v[i - 1])) / 2 for i in range(n_)]; i = int(np.argmin(A))
            flat = abs(np.cross(v[i] - v[i - 1], v[(i + 1) % n_] - v[i - 1])[1]) / 2 > max(.7 * A[i], 1500)
            if A[i] > 20: out.append([SOFT if flat else BUILT if A[i] > 15000 else HARD, GROUND if flat else SIDE if A[i] > 15000 else KERB, *u[L[i - 1]], *u[L[i]], *u[L[(i + 1) % n_]]])      # (20 cm2; a wide flat one is lawn)
            L.pop(i); v = np.delete(v, i, 0)
        return out
def drawn(W):
    """the new pieces: (a, c) -> [near, far, kerbs' runs, lines (yellow, width, points)], the triangles n x 11 as `told`"""
    global LANES
    if os.path.exists(f'{W}/lanes.bin'): p = np.fromfile(f'{W}/lanes.bin', '<i4').reshape(-1, 3).astype(float); LANES = cKDTree(p[:, [0, 2]]), p[:, 1]
    d = np.fromfile(f'{W}/new.bin', '<i4'); o = 0; out = {}
    while o < len(d):
        at = (int(d[o]), int(d[o + 1])); o += 2; L = []
        for k in range(2): n = d[o]; t = d[o + 1:o + 1 + n * 10].reshape(-1, 10); part = np.where(t[:, 0] == GROUND, SOFT, np.where(np.isin(t[:, 0], (ROAD, WALK, KERB, SAND, GRAVEL, PAVERS, BALLAST)), HARD, BUILT)); L.append(np.c_[part, t].astype(np.int32)); o += 1 + n * 10
        R = []; n = d[o]; o += 1
        for _ in range(n): m = d[o]; R.append(d[o + 1:o + 1 + m * 3].reshape(-1, 3)); o += 1 + m * 3
        P = []; n = d[o]; o += 1
        for _ in range(n): m = d[o]; P.append((int(d[o + 1]), int(d[o + 2]), d[o + 3:o + 3 + m * 3].reshape(-1, 3))); o += 3 + m * 3
        L = [t[~stray(t)] for t in L]; out[at] = [sealed(L[0]), L[1]] + [R, P]
    return out
corners = lambda t: t[:, 2:].reshape(-1, 3, 3)
def area2(t): v = corners(t).astype(np.int64); return (v[:, 1, 0] - v[:, 0, 0]) * (v[:, 2, 2] - v[:, 0, 2]) - (v[:, 2, 0] - v[:, 0, 0]) * (v[:, 1, 2] - v[:, 0, 2])
def plan(t): return shapely.polygons(corners(t)[:, :, [0, 2]].astype(float)) if len(t) else np.array([], object)
def polys(g): return [p for p in shapely.get_parts(shapely.get_parts([g])) if p.geom_type == 'Polygon' and p.area > 2]
solid_ = lambda g: shapely.multipolygons(np.array(polys(g), object)) if polys(g) else shapely.MultiPolygon()
def joined(t): a = area2(t); return shapely.union_all(shapely.buffer(plan(t[a != 0]), .6, quad_segs=1, join_style='mitre')) if len(t) else Polygon()
def whose(near):
    """of a square's old built faces (walls, decks, tubes): which are the old roads' (true) -> a mask over its triangles"""
    look = near[:, 1]; b = np.flatnonzero(near[:, 0] == BUILT); own = np.zeros(len(near), bool)
    if not len(b): return own
    v = corners(near[b]).reshape(-1, 3); _, q = np.unique(v, axis=0, return_inverse=True); q = q.reshape(-1, 3); n = q.max() + 1; _, lab = connected_components(coo_matrix((np.ones(len(q) * 2), (np.r_[q[:, 0], q[:, 1]], np.r_[q[:, 1], q[:, 2]])), (n, n)), directed=False); lab = lab[q[:, 0]]
    def near_(kinds):
        s = near[np.isin(look, kinds)]
        if not len(s): return np.full(len(b), 1e9)
        w = corners(s).astype(float); w = np.concatenate([w.reshape(-1, 3), w.mean(1), (w[:, 0] + w[:, 1]) / 2, (w[:, 1] + w[:, 2]) / 2, (w[:, 2] + w[:, 0]) / 2]); return cKDTree(w).query(corners(near[b]).astype(float).mean(1))[0]
    r, t = near_((ROAD, DECK, FLOOR, KERB)), near_((BALLAST,)); sure = np.isin(look[b], (DECK, FLOOR, LAMP)); far = np.minimum(r, t) > 1200; w = np.where(far & ~sure, 0, 1) * np.where(sure | (r < t), 1, -1) * (1 + 3 * sure); s = np.bincount(lab, w); own[b] = s[lab] > 0; return own
def raised(near):
    """a railway's bed, or an old road, that lies over other ground (a bridge's) -> a mask"""
    k = np.flatnonzero(np.isin(near[:, 1], (BALLAST, ROAD, WALK, KERB)) & (area2(near) != 0)); out = np.zeros(len(near), bool); u = near[np.isin(near[:, 1], (GROUND, ROAD, SAND, GRAVEL, WALK))]
    if not len(k) or not len(u): return out
    m = corners(near[k]).mean(1); T = shapely.STRtree(plan(u)); q, j = T.query(shapely.points(m[:, [0, 2]]), predicate='within'); out[k[q[corners(u[j]).mean(1)[:, 1] < m[q, 1] - 150]]] = True; return out
def low(t, land):
    """of a square's new triangles the bridges' decks that the old ground comes up to or over: the ground has to give way there as under any road"""
    d = t[(t[:, 1] == DECK) & (area2(t) != 0)]
    if not len(d) or not len(land): return d[:0]
    m = corners(d).astype(float).mean(1); g = Sheet(land).at(m[:, 0], m[:, 2]); return d[np.isfinite(g) & (g > m[:, 1] - 120)]
OWN = (40000, 10000, 47500, 14000)      # (the airfield's own road to its gate, which the game lays itself: the street drawn to meet it is cut off here)
LINES = None
def lines(W):
    """the old streets', the footpaths' and tracks', and the river beds' lines as points, each with half its width (cm) -> trees to ask how far off a surface is; the paths' as lines too"""
    global LINES
    if LINES is None: z = np.load(f'{W}/lines.npz'); LINES = {k: (cKDTree(z[k][:, :2]), z[k][:, 2]) for k in ('street', 'path', 'bed')}; p = z['path']; e = np.flatnonzero(np.diff(p[:, 3]) != 0) + 1; L = [q for q in np.split(p, e) if len(q) > 1]; LINES['L'] = np.array([shapely.linestrings(q[:, :2]) for q in L]); LINES['hw'] = np.array([q[0, 2] for q in L]); LINES['T'] = shapely.STRtree(LINES['L'])
    return LINES
def past(k, m):
    t, w = LINES[k]; d, i = t.query(m, distance_upper_bound=4000); return np.where(np.isfinite(d), d - w[np.minimum(i, len(w) - 1)], 1e9)
CARRY = (ROAD, SAND, GRAVEL, PAVERS)
def spare(a):
    """a square's old paved ground that is no street's, over 2.5 m from any: its pieces; the new roads' land; its tracks"""
    k, old, new, W = a; lines(W); near = old[0]; look = near[:, 1]; flat = (near[:, 0] != BUILT) & ~raised(near); m = corners(near)[:, :, [0, 2]].mean(1); lot = flat & (look == ROAD); st = past('street', m[lot]); lot[lot] = (st > 250) & (past('path', m[lot]) >= np.minimum(st, 150)); t = new[0] if new is not None else near[:0]
    w = flat & np.isin(look, (SAND, GRAVEL)); w[w] = past('bed', m[w]) > 300; return k, polys(joined(near[lot]).buffer(-100).buffer(110)) if lot.any() else [], joined(t[(t[:, 0] == HARD) & (t[:, 1] != BALLAST)]), joined(near[w])
LEFT = [(1682, -9360), (1689, -9410)]      # (an old main road's slip road, a dead end now)
def lots(R):
    """which of them stay: a camp's lanes, a farm's, the first metres of its track. Not what an old road left beside the new one: that lies within 12 m of it and leads to no track. Judged piece by whole piece, over the squares' borders -> of each square, them"""
    P = [(r[0], q) for r in R for q in r[1]]; g = np.array([q for _, q in P], object); i, j = shapely.STRtree(g).query(g, predicate='dwithin', distance=30); _, lab = connected_components(coo_matrix((np.ones(len(i)), (i, j)), (len(g), len(g))), directed=False); near = lambda e, d: (lambda L: (L, shapely.STRtree(L)))(np.array([x for r in R for x in shapely.get_parts([r[e]]) if not x.is_empty], object)); (N, tn), (T, tt) = near(2, 0), near(3, 0); out = {}; said = [0, 0]
    for c in range(lab.max() + 1):
        k = np.flatnonzero(lab == c); q = unary_union(list(g[k])); b = q.buffer(1300, quad_segs=1); far = q.difference(unary_union([shapely.intersection(N[x], b) for x in tn.query(b)]).buffer(1200, quad_segs=2)).area; keep = q.area > 4e5 and not any(q.distance(shapely.Point(x * 100, z * 100)) < 300 for x, z in LEFT) and (far > max(5e5, .3 * q.area) or len(tt.query(q.buffer(150, quad_segs=1), predicate='intersects')) > 0); said[keep] += q.area / 1e4
        if keep:
            for x in k: out.setdefault(P[x][0], []).append(g[x])
    say('paved ground off the streets, m2: %.0f goes, %.0f stays' % tuple(said)); return {k: unary_union(v) for k, v in out.items()}
def about(a):
    """a square's share of what the gap is made of: old roads, new ones, beds to keep"""
    (A, C), old, new, W, z = a; lines(W); near = old[0]; look = near[:, 1]; flat = near[:, 0] != BUILT; up = raised(near); own = whose(near); m = corners(near)[:, :, [0, 2]].mean(1); foot = flat & (look == ROAD) & ~up; i = np.flatnonzero(foot); st = past('street', m[i]); foot[i] = past('path', m[i]) < np.minimum(st, 150); lot = np.zeros(len(near), bool); lot[i] = (st > 250) & ~foot[i]
    if lot.any(): j = np.flatnonzero(lot); lot[j] = shapely.contains_xy(z, m[j]) if z is not None else False; foot |= lot
    rd = flat & np.isin(look, (ROAD, KERB)) & ~foot; w = np.flatnonzero(flat & (look == WALK)); O = joined(near[rd & ~up])
    if len(w) and not O.is_empty: z = O.buffer(600, quad_segs=1); shapely.prepare(z); hit = shapely.intersects(z, plan(near[w])); rd[w[hit]] = True; O = joined(near[rd & ~up])
    bed = joined(near[flat & (look == BALLAST) & ~up]); wet = (near[:, 0] == HARD) & (look == GRAVEL); wet[wet] = past('bed', m[wet]) < 300; river = joined(near[wet]); carry = {}; N = Polygon(); walls = []
    if new is not None:
        t = new[0]; h = (t[:, 0] == HARD) & (t[:, 1] != BALLAST); N = joined(np.concatenate([t[h], low(t, near[flat & ~up & np.isin(look, (GROUND, ROAD, WALK, KERB))])])); s = t[np.isin(t[:, 1], (STONE, SIDE))]
        if len(s):      # (walls that stand by the ground: seen from above they are lines)
            v = corners(s)[:, :, [0, 2]]; e = np.stack([v, np.roll(v, -1, 1)], 2); l = np.hypot(*np.moveaxis(e[:, :, 1] - e[:, :, 0], -1, 0)).argmax(1); e = e[np.arange(len(e)), l]; e = np.where((e[:, 0] > e[:, 1]).any(1)[:, None, None] & (e[:, 0, 0] >= e[:, 1, 0])[:, None, None], e[:, ::-1], e); e = np.unique(e.reshape(-1, 4), axis=0); e = e[(e[:, :2] != e[:, 2:]).any(1)]; walls = shapely.multilinestrings(shapely.linestrings(e.reshape(-1, 2, 2).astype(float))) if len(e) else None
    b = box(A * SQ, C * SQ, (A + 1) * SQ, (C + 1) * SQ); near_ = N.buffer(OUT + 300, quad_segs=1)
    for k in CARRY:      # (and on along its line, if it stopped at the old road's edge)
        q = foot if k == ROAD else flat & ~up & ~wet & (look == k)
        if k in (SAND, GRAVEL) and q.any(): q = q.copy(); st = past('street', m[q]); q[q] = ~((st < 200) & (past('path', m[q]) >= np.minimum(st, 150)))      # (the sandy edge of an old road is no path)
        g = joined(near[q])
        if k == ROAD and lot.any(): g = unary_union([g, joined(near[lot]).buffer(450, quad_segs=1).intersection(O)])
        if g.is_empty or N.is_empty: continue
        if k != PAVERS: i = LINES['T'].query(g.envelope); g = unary_union([g, unary_union(list(shapely.buffer(LINES['L'][i], LINES['hw'][i], cap_style='flat'))).intersection(g.buffer(450, quad_segs=1))]) if len(i) else g
        g = g.intersection(near_).difference(unary_union([N, river])).intersection(b).buffer(-15, join_style='mitre').buffer(15, join_style='mitre').simplify(4)
        if not g.is_empty: carry[k] = shapely.to_wkb(shapely.set_precision(g, 1.))
    bank = own & np.isin(look, (STONE, SIDE)); i = np.flatnonzero(bank)      # (a river's embankment is the river's, though a road runs along it: it goes only where the gap takes its place)
    if len(i) and not river.is_empty: z = river.buffer(150, quad_segs=1); shapely.prepare(z); v = corners(near[i])[:, :, [0, 2]]; bank[i] = shapely.intersects(z, shapely.linestrings(v.astype(float))); w = corners(near[wet]).reshape(-1, 3).astype(float); j = cKDTree(w[:, [0, 2]]).query(corners(near[i]).astype(float).mean(1)[:, [0, 2]])[1]; bank[i] &= (look[i] == STONE) | (corners(near[i])[:, :, 1].min(1) < w[j, 1] + 100)      # (an old bridge's edge hangs over the bed: that goes with the bridge)
    else: bank[:] = False
    return (A, C), O, N, None if isinstance(walls, list) else walls, bed, river, np.r_[np.flatnonzero((rd | own) & ~bank), -1 - np.flatnonzero(bank)], np.flatnonzero(up), carry
def outline(a):
    """the gap in one square, of what lies in it and 60 m round it: whoever works out a piece of border has the same to go by"""
    at, O, N, walls, bed, river, none = a; b = box(at[0] * SQ, at[1] * SQ, (at[0] + 1) * SQ, (at[1] + 1) * SQ); w = b.buffer(MARGIN, join_style='mitre'); u = lambda L: shapely.union_all([shapely.intersection(x, w) for x in L if x is not None]); O, N, bed, river = map(u, (O, N, bed, river)); q = [shapely.get_parts(x) for x in walls if x is not None]; q = np.concatenate(q) if q else np.array([], object); q = q[shapely.intersects(q, w)] if len(q) else q; walls = shapely.multilinestrings(q) if len(q) else shapely.MultiLineString(); J = dict(quad_segs=1, join_style='mitre')
    L = [N.buffer(OUT, quad_segs=2), O.buffer(EDGE, **J)] + ([shapely.union_all(shapely.buffer(q, 500, quad_segs=1)).intersection(N.buffer(2500, quad_segs=1))] if not walls.is_empty else []); g = unary_union(L); g = unary_union([Polygon(p.exterior, [i for i in p.interiors if Polygon(i).area > 30e4]) for p in polys(g)])
    g = g.difference(unary_union([bed.buffer(CLEAR, join_style='mitre'), river.buffer(CLEAR, join_style='mitre')])); g = unary_union([g, N.buffer(CLEAR, **J)]); off = 0.      # (a road goes over both)
    if none: z = unary_union([box(c * SQ - 30, d * SQ - 30, (c + 1) * SQ + 30, (d + 1) * SQ + 30) for c, d in none]); off = N.intersection(z).area / 1e4; g = g.difference(z)
    g = g.difference(box(*OWN)); g = g.buffer(-40, join_style='mitre').buffer(40, join_style='mitre'); g = unary_union([p for p in polys(g) if p.area > 6e4]); m = b.buffer(2500, join_style='mitre'); return at, [shapely.to_wkb(x) for x in (shapely.set_precision(shapely.intersection(g, m), 1.), N.intersection(m), shapely.multilinestrings(q[shapely.intersects(q, m)]) if len(q) else walls)], off
def gap(W, only):
    Q, D = told(W), drawn(W); on = sorted(k for k in set(D) & set(Q) if not only or any((k[0] + i, k[1] + j) in only for i in (-1, 0, 1) for j in (-1, 0, 1))); say(len(Q), 'squares,', len(D), 'with new pieces; not stored:', sorted(set(D) - set(Q)))
    with Pool(6) as X: stay = lots(X.map(spare, [(k, Q[k], D[k], W) for k in on], chunksize=8))
    with Pool(6) as X:
        R = X.map(about, [(k, Q[k], D[k], W, stay.get(k)) for k in on], chunksize=8); say('told apart'); by = {r[0]: r for r in R}; J = []
        for a, c in on: n = [(a + i, c + j) for i in (-1, 0, 1) for j in (-1, 0, 1)]; r = [by[k] for k in n if k in by]; J.append(((a, c), *[[x[e] for x in r] for e in range(1, 6)], [k for k in n if k not in Q]))
        G = X.map(outline, J, chunksize=8)
    own = [shapely.intersection(shapely.from_wkb(g[1][0]), box(g[0][0] * SQ, g[0][1] * SQ, (g[0][0] + 1) * SQ, (g[0][1] + 1) * SQ)).area for g in G]; say('the gap: %.2f km2' % (sum(own) / 1e10), 'new road on squares made in the game, m2:', [(g[0], round(g[2])) for g in G if g[2] > 1])
    import pickle; pickle.dump([(r[0], r[6], r[7], r[8], *g[1]) for r, g in zip(R, G)], open(f'{W}/gap.bin', 'wb'))
# ---- one square
def edges(g):
    out = []
    for p in shapely.get_parts(shapely.get_parts([g])):
        for c in ([p.exterior] + list(p.interiors) if p.geom_type == 'Polygon' else [p]): c = np.asarray(c.coords); out.append(np.c_[c[:-1], c[1:]])
    out = np.concatenate(out) if out else np.zeros((0, 4)); return shapely.STRtree(shapely.linestrings(out.reshape(-1, 2, 2))) if len(out) else None
def off(tree, p): return tree.query_nearest(p, return_distance=True, all_matches=False)[1] if tree is not None and len(p) else np.full(len(p), 1e9)
class Sheet:      # heights of a set of triangles seen from above
    def __init__(s, t): t = t[area2(t) != 0]; s.v = corners(t).astype(float); s.tree = shapely.STRtree(plan(t))
    def at(s, x, z, guess=None):
        x, z = np.asarray(x, float), np.asarray(z, float); o = np.full(len(x), np.nan)
        if not len(s.v) or not len(x): return o
        p = shapely.points(x, z); q, k = s.tree.query(p, predicate='intersects'); left = np.setdiff1d(np.arange(len(x)), q)
        if len(left): j, m = s.tree.query_nearest(p[left], max_distance=6, all_matches=False); q = np.r_[q, left[j]]; k = np.r_[k, m]
        A = s.v[k]; b, c = A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]; X, Z = x[q] - A[:, 0, 0], z[q] - A[:, 0, 2]; d = b[:, 0] * c[:, 2] - b[:, 2] * c[:, 0]; h = A[:, 0, 1] + (X * c[:, 2] - Z * c[:, 0]) / d * b[:, 1] + (b[:, 0] * Z - b[:, 2] * X) / d * c[:, 1]; h = np.clip(h, A[:, :, 1].min(1), A[:, :, 1].max(1)); o[q] = h; return o
def ringed(c, pts, tree, tol=1.01):
    """a ring with those of the points on it that lie there"""
    c = np.asarray(c); l = LineString(c); k = tree.query(l, predicate='dwithin', distance=tol) if len(pts) else []
    if not len(k): return [tuple(v) for v in c[:-1]]
    s = [(l.project(shapely.Point(v)), 0, tuple(v)) for v in c[1:-1]] + [(0., 0, tuple(c[0]))] + [(l.project(shapely.Point(v)), 1, tuple(v)) for v in pts[k]]; out = []; seen = set()
    for _, _, v in sorted(s):
        if v not in seen: seen.add(v); out.append(v)
    return out
def withpts(p, pts, tree, tol=1.01):
    like = lambda q, t: q.area > 0 and abs(q.area - p.area) < 50 + p.length * t and q.difference(p.buffer(t + 2, quad_segs=1, join_style='mitre')).area < 20 and p.difference(q.buffer(t + 2, quad_segs=1, join_style='mitre')).area < 20      # (a point put into the wrong side of a narrow place, and the patch lies over the road beside it)
    for t in [x for x in (8, 5, 3, 2) if x <= tol] + [1.01]:
        e = ringed(p.exterior.coords, pts, tree, t)
        if len(e) < 3: continue
        if len(e) == len(p.exterior.coords) - 1 and not p.interiors: return p
        q = Polygon(e, [x for x in (ringed(i.coords, pts, tree, t) for i in p.interiors) if len(x) > 2])
        if q.is_valid and like(q, t): return q
        v = polys(shapely.make_valid(q))      # (a ring that touches itself: the big part, if that is as good as all)
        if v: q = max(v, key=lambda x: x.area)
        if v and like(q, t): return q
    return p
def thinned(G):
    """the gap's rim in one square with fewer points (THIN cm off at most): what lies on the square's border stays, so that both sides of it agree"""
    def ring(c):
        c = np.asarray(c.coords)[:-1]; e = (c % SQ == 0).any(1); k = int(np.argmax(e)) if e.any() else 0; c, e = np.roll(c, -k, 0), np.roll(e, -k); c = np.r_[c, c[:1]]; w = np.r_[np.flatnonzero(e), len(c) - 1] if e.any() else np.array([0, len(c) // 2, len(c) - 1]); return np.concatenate([np.asarray(LineString(c[a:b + 1]).simplify(THIN).coords)[:-1] for a, b in zip(w, w[1:])])
    out = []
    for p in polys(G):
        L = [ring(c) for c in [p.exterior] + list(p.interiors)]; q = Polygon(L[0], [x for x in L[1:] if len(x) > 2]) if len(L[0]) > 2 else p; out.append(q if q.is_valid else p)
    g = shapely.multipolygons(np.array(out, object)) if out else shapely.MultiPolygon(); return g if g.is_valid else G
def closed(t, where):
    """steps of over 30 cm in the ground with nothing standing in them: a stone wall in each (not under the edge of a railway's bridge: a road may run there)"""
    flat = (t[:, 0] != BUILT) & (area2(t) != 0); g = t[flat]
    if not len(g) or where.is_empty: return t
    v, q = np.unique(corners(g).reshape(-1, 3), axis=0, return_inverse=True); q = q.reshape(-1, 3); e = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 0]]]); s = np.sort(e, 1); k = s[:, 0].astype(np.int64) * len(v) + s[:, 1]; u, n = np.unique(k, return_counts=True); e = e[np.isin(k, u[n == 1]) & ~np.tile(raised(t)[flat], 3)]; A, B = v[e[:, 0]].astype(float), v[e[:, 1]].astype(float); l = np.hypot(*(B - A)[:, [0, 2]].T); i = l > 20; A, B, l = A[i], B[i], l[i]; M = (A + B) / 2
    shapely.prepare(where); i = shapely.intersects(where, shapely.points(M[:, [0, 2]])) & ~((M[:, [0, 2]] % SQ < 8) | (M[:, [0, 2]] % SQ > SQ - 8)).any(1); A, B, M, l = A[i], B[i], M[i], l[i]
    if not len(M): return t
    N = np.c_[-(B - A)[:, 2], (B - A)[:, 0]] / l[:, None]; S = Sheet(g); h = np.stack([S.at(M[:, 0] + N[:, 0] * 3 * d, M[:, 2] + N[:, 1] * 3 * d) for d in (1, -1)], 1); d = np.abs(h - M[:, 1:2]); d[np.isnan(d)] = 0; z = d.argmax(1); bad = d.max(1) > 30; b = t[~flat]
    if len(b) and bad.any(): w = corners(b).astype(float); T = shapely.STRtree(shapely.linestrings(np.concatenate([w, w[:, :1]], 1)[:, :, [0, 2]])); j = np.flatnonzero(bad); bad[j[T.query(shapely.points(M[j][:, [0, 2]]), predicate='dwithin', distance=6)[0]]] = False
    if not bad.any(): return t
    A, B, N, l = A[bad], B[bad], N[bad] * np.where(z[bad] == 0, 3, -3)[:, None], l[bad]; C = []
    for p, q_ in ((A, B), (B, A)): x = p[:, [0, 2]] + (q_ - p)[:, [0, 2]] * .03 + N; y = S.at(x[:, 0], x[:, 1]); C.append(np.c_[p[:, 0], np.where(np.isfinite(y), np.round(y), p[:, 1]), p[:, 2]])
    r = [np.concatenate(x, 1) for x in ((A, B, C[1]), (A, C[1], C[0]), (B, A, C[1]), (C[1], A, C[0]))]; r = np.concatenate(r); w = r.reshape(-1, 3, 3); ok = (w[:, 0] != w[:, 1]).any(1) & (w[:, 1] != w[:, 2]).any(1) & (w[:, 0] != w[:, 2]).any(1); r = r[ok]; return np.concatenate([t, np.c_[np.full(len(r), BUILT), np.full(len(r), STONE), r].astype(np.int32)])
def cut1(a):
    at, old, new, gone, over, carry, g, N, walls = a; carry = {k: solid_(shapely.from_wkb(x)) for k, x in carry.items()}; any_ = shapely.union_all(list(carry.values())); shapely.prepare(any_); B = box(at[0] * SQ, at[1] * SQ, (at[0] + 1) * SQ, (at[1] + 1) * SQ); G = thinned(shapely.set_precision(g.intersection(B), 1.)); gone = np.asarray(gone, int); bank = -1 - gone[gone < 0]; gone = gone[gone >= 0]; dead = np.zeros(len(old[0]), bool); dead[gone] = True; dead[bank] = shapely.intersects(G.buffer(-40), shapely.points(corners(old[0][bank]).astype(float).mean(1)[:, [0, 2]])) if len(bank) else False; out = []; rep = lambda t: t
    solid = shapely.get_parts(N); solid = shapely.STRtree(solid) if len(solid) else None; nearT, rimT, GT = edges(N), edges(g), edges(G); wallT = edges(walls);
    def to_new(p):
        d = np.minimum(off(nearT, p), off(wallT, p))
        if solid is not None and len(p): d[solid.query(p, predicate='intersects')[0]] = 0
        return d
    shapely.prepare(G); tall = len(old[0]) and (old[0][:, [3, 6, 9]] % 2 == 0).all() and (corners(old[0])[:, :, 1].max() - corners(old[0])[:, :, 1].min()) > 60000; gone3 = None; note = [0, 0]
    for lv in (0, 1):
        o, n = old[lv], new[lv]; look = o[:, 1]; flat = o[:, 0] != BUILT
        # the old roads' structures: in the far file the same faces by where they are
        if lv == 0: up = np.zeros(len(o), bool); up[over] = True; bye = dead & (~flat | up); gone3 = cKDTree(corners(o[bye & ~flat]).astype(float).mean(1)) if (bye & ~flat).any() else None; keep3 = cKDTree(corners(o[~bye & ~flat]).astype(float).mean(1)) if (~bye & ~flat).any() else None
        else:
            bye = np.zeros(len(o), bool); b = np.flatnonzero(~flat); m = corners(o[b]).astype(float).mean(1); d = gone3.query(m)[0] if gone3 is not None and len(b) else np.full(len(b), 1e9); e = keep3.query(m)[0] if keep3 is not None and len(b) else np.full(len(b), 1e9); bye[b] = d < e; up = raised(o); bye |= up & (look != BALLAST)
        sheet = flat & ~up; was = Sheet(o[sheet]); q = plan(o); hit = sheet & shapely.intersects(G, q); inside = hit & shapely.contains_properly(G, q); hit &= ~inside; L = [o[~bye & ~hit & ~inside]]; turn = -1      # (which way round a triangle is that looks up)
        nf = n[:, 0] != BUILT; nb = n[~nf]; L.append(nb); nq = plan(n); a2 = area2(n); stand = nf & (a2 == 0); L.append(n[stand & shapely.intersects(G.buffer(2), shapely.linestrings(corners(n)[:, :, [0, 2]].astype(float))) & ~shapely.within(shapely.points(corners(n).astype(float).mean(1)[:, [0, 2]]), box(*OWN))]); nf &= ~stand; wf = nf & walled(n, nf); gr = nf & ~wf & (n[:, 1] == GROUND) & shapely.intersects(G, nq); nf0 = nf; nf = nf & ((n[:, 1] != GROUND) | wf); nh = nf & shapely.intersects(G, nq); ni = nh & shapely.contains_properly(G, nq); nh &= ~ni; now = Sheet(n[nf0])
        beds = o[sheet & (look == GRAVEL)]; beds = Sheet(beds) if len(beds) else None; over_bed = lambda p, t: beds is not None and t[1] in (ROAD, KERB, WALK) and beds.at(*[[v] for v in p.representative_point().coords[0]])[0] < t[[3, 6, 9]].mean() - 150      # (what is left of an old bridge's road over the river)
        pieces = []; rim = []; on = lambda c: off(GT, shapely.points(c)) < 1.01
        for t, side in ((np.flatnonzero(hit), 0), (np.flatnonzero(nh), 1)):
            s = o if not side else n; f = q if not side else nq; r = shapely.set_precision(shapely.difference(f[t], G) if not side else shapely.intersection(f[t], G), 1.)
            for i, x in zip(t, r):
                for p in polys(x):
                    if not side and over_bed(p, s[i]): continue
                    pieces.append((side, s[i], p, s[i, 1])); rim.append(np.asarray(p.exterior.coords)[:-1])
        pts = np.unique(np.concatenate(rim).round(), axis=0) if rim else np.zeros((0, 2)); pts = pts[on(pts)] if len(pts) else pts; tree = shapely.STRtree(shapely.points(pts)) if len(pts) else None
        yO = was.at(*pts.T) if len(pts) else np.zeros(0); hard = to_new(shapely.points(pts)) < 1.5 if len(pts) else np.zeros(0, bool); yN = now.at(*pts.T) if len(pts) else yO; none = ~np.isfinite(yO); yO[none] = yN[none]; yN = np.where(hard & np.isfinite(yN), yN, yO); brd = ((pts % SQ) == 0).any(1) if len(pts) else hard; even = lambda y, b: np.where(b | bool(tall), np.round(y / 2) * 2, np.round(y)); yO, yN = even(yO, brd), even(yN, brd); byO = {tuple(p): v for p, v in zip(pts.tolist(), yO)}; byN = {tuple(p): v for p, v in zip(pts.tolist(), yN)}
        dk = n[(n[:, 1] == DECK) & (area2(n) != 0)]; dks = Sheet(dk) if len(dk) else None; dkv = corners(dk).astype(float).reshape(-1, 3) if len(dk) else None; dkt = cKDTree(dkv[:, [0, 2]]) if len(dk) else None; firm = n[(n[:, 0] == HARD) & (n[:, 1] != BALLAST) & (area2(n) != 0)] if len(dk) else n[:0]; firm = shapely.STRtree(plan(firm)) if len(firm) else None
        def under_deck(x, z, y):      # (ground never comes up through a bridge, nor beside its edge)
            if dks is None or not len(x): return y
            h = dks.at(x, z); d, i = dkt.query(np.c_[x, z], distance_upper_bound=250); d = np.where((np.asarray(x) % SQ == 0) | (np.asarray(z) % SQ == 0), np.inf, d); h = np.where(np.isfinite(h), h, np.where(np.isfinite(d), dkv[np.minimum(i, len(dkv) - 1), 1], 1e9)); y_ = np.where((h < 1e8) & (y > h - 90) & (y < h + 1500), h - 90, y); k = np.flatnonzero(y_ != y)
            if len(k) and firm is not None: j = k[np.unique(firm.query(shapely.points(np.asarray(x)[k], np.asarray(z)[k]), predicate='dwithin', distance=30)[0])]; y_[j] = np.asarray(y, float)[j]      # (at the kerb of the road that leads onto it the ground stays: there is no wall under a kerb)
            return y_
        def blend(x, z, y):
            p = shapely.points(x, z); dr, dc = to_new(p), off(rimT, p); h = was.at(x, z); h = np.where(np.isfinite(h), h, y); t = np.where(dr < 2, 0, dr / np.maximum(dr + dc, 1)); return under_deck(x, z, y + (h - y) * t)
        k = n[ni].copy(); soft = np.isin(k[:, 1], (GROUND,))      # (whole triangles of the new within the gap)
        if len(k):
            v = k[:, 2:].reshape(-1, 3); s = np.repeat(soft, 3); u, back = np.unique(v[s], axis=0, return_inverse=True)
            if len(u): y = blend(u[:, 0], u[:, 2], u[:, 1].astype(float)); w = v[s]; w[:, 1] = even(y, (u[:, [0, 2]] % SQ == 0).any(1))[back.ravel()]; v[s] = w
            if tall: v[:, 1] = np.round(v[:, 1] / 2) * 2
            k[:, 2:] = v.reshape(-1, 9); L.append(k)
        done = []
        if gr.any():      # (the ground: each patch of it laid anew over what of it lies in the gap, held by the rim's points and the road's edge alone)
            t = n[gr]; lab, el, ev = patches(t); tq = nq[gr]
            for k in range(lab.max() + 1):
                m = lab == k; U = shapely.intersection(shapely.union_all(tq[m], grid_size=1.), G, grid_size=1.); E_ = ev[el == k].reshape(-1, 3); own_ = {(float(x), float(z)): float(y) for x, y, z in E_}; L_ = [(GROUND, U)]
                if carry and shapely.intersects(any_, U):
                    left = solid_(U); L_ = []
                    for c_, y in carry.items(): L_.append((c_, shapely.intersection(left, y, grid_size=1.))); left = solid_(shapely.difference(left, y, grid_size=1.))
                    L_.append((GROUND, left))
                P_ = [(c_, p) for c_, x in L_ for p in polys(x)]
                if not P_: continue
                hold = np.unique(np.concatenate([E_[:, [0, 2]].astype(float), pts] + [shapely.get_coordinates(p) for c_, p in P_ if len(P_) > 1]), axis=0); ht = shapely.STRtree(shapely.points(hold)); sh = Sheet(t[m]); X = []
                for c_, p in P_: X += [(c_, np.asarray(x.exterior.coords)[:3]) for x in shapely.get_parts(shapely.constrained_delaunay_triangles(withpts(withpts(p, pts, tree, 8) if tree is not None else p, hold, ht, 3)))]
                if not X: continue
                c = np.round(np.array([x[1] for x in X])); u, back = np.unique(c.reshape(-1, 2), axis=0, return_inverse=True); y = np.array([own_.get(tuple(x), np.nan) for x in u]); miss = np.isnan(y); y[miss] = sh.at(*u[miss].T); y = np.where(np.isfinite(y), y, now.at(*u.T)); y = even(blend(u[:, 0], u[:, 1], y), (u % SQ == 0).any(1)); hd = to_new(shapely.points(u)) < 1.5
                for i, x in enumerate(u.tolist()):
                    h = None if hd[i] else byO.get(tuple(x))
                    if h is not None: y[i] = h
                y = y[back.ravel()].reshape(-1, 3); r = np.zeros((len(c), 11), np.int32); r[:, 1] = [x[0] for x in X]; r[:, 0] = np.where(r[:, 1] == GROUND, SOFT, HARD); r[:, [2, 5, 8]] = c[:, :, 0]; r[:, [4, 7, 10]] = c[:, :, 1]; r[:, [3, 6, 9]] = np.round(y); a2 = area2(r); fl = np.sign(a2) != turn; r[fl] = r[fl][:, [0, 1, 2, 3, 4, 8, 9, 10, 5, 6, 7]]; L.append(r[a2 != 0])
        if nf0.any() and not G.is_empty:      # (where the drawing has nothing at all, behind a bridge's end, and ground was before: ground between what lies round it)
            bare = shapely.difference(G, shapely.union_all(nq[nf0 & shapely.intersects(G, nq)], grid_size=1.), grid_size=1.); bare = [p for p in polys(bare) if p.area > 5e3 and p.buffer(-12).area > 0]; X = [np.asarray(x.exterior.coords)[:3] for p in bare for x in shapely.get_parts(shapely.constrained_delaunay_triangles(p))]
            if X:
                c = np.round(np.array(X)); z = was.at(*c.mean(1).T); c = c[np.isfinite(z)]
            if X and len(c):
                f_ = c.reshape(-1, 2); w = was.at(*f_.T); y = now.at(*f_.T); y = np.where(np.isfinite(y), y, w); rimmed = off(GT, shapely.points(f_)) < 1.01; y = np.where(rimmed & np.isfinite(w), w, y); ok_ = np.isfinite(y.reshape(-1, 3)).all(1); c, y = c[ok_], even(y, (f_ % SQ == 0).any(1)).reshape(-1, 3)[ok_]
                if len(c): r = np.zeros((len(c), 11), np.int32); r[:, 1] = GROUND; r[:, [2, 5, 8]] = c[:, :, 0]; r[:, [4, 7, 10]] = c[:, :, 1]; r[:, [3, 6, 9]] = np.round(y); a2 = area2(r); fl = np.sign(a2) != turn; r[fl] = r[fl][:, [0, 1, 2, 3, 4, 8, 9, 10, 5, 6, 7]]; L.append(r[a2 != 0])
        for side, t, p, k in pieces:
            p = withpts(p, pts, tree) if tree is not None else p; tri = shapely.get_parts(shapely.constrained_delaunay_triangles(p)); done += [(side, t, np.asarray(x.exterior.coords)[:3], k) for x in tri]
        if done:
            S = np.array([d[0] for d in done]); T = np.array([d[1] for d in done]); c = np.round(np.array([d[2] for d in done])); y = np.zeros(c.shape[:2]); f = c.reshape(-1, 2); A = corners(T).astype(float); b, e = A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]; d = b[:, 0] * e[:, 2] - b[:, 2] * e[:, 0]; X, Z = c[:, :, 0] - A[:, None, 0, 0], c[:, :, 1] - A[:, None, 0, 2]; y = A[:, None, 0, 1] + (X * e[:, None, 2] - Z * e[:, None, 0]) / d[:, None] * b[:, None, 1] + (b[:, None, 0] * Z - b[:, None, 2] * X) / d[:, None] * e[:, None, 1]; y = np.clip(y, A[:, :, 1].min(1)[:, None], A[:, :, 1].max(1)[:, None]); same = (c[:, :, None, :] == A[:, None, :, [0, 2]].transpose(0, 1, 3, 2) if False else (c[:, :, None, 0] == A[:, None, :, 0]) & (c[:, :, None, 1] == A[:, None, :, 2])); has = same.any(2); y = np.where(has, np.take_along_axis(A[:, :, 1], same.argmax(2), 1), y)
            w = (S == 1) & (T[:, 1] == GROUND)
            if w.any(): z = c[w].reshape(-1, 2); y[w] = blend(z[:, 0], z[:, 1], y[w].ravel()).reshape(-1, 3)
            brd_ = (c % SQ == 0).any(2); y = np.where((S == 1)[:, None] | ~has, even(y, brd_), y)
            for i in range(len(c)):
                D = byN if S[i] else byO
                for j in range(3):
                    h = D.get((c[i, j, 0], c[i, j, 1]))
                    if h is not None and not (S[i] == 0 and has[i, j]): y[i, j] = h
            r = np.zeros((len(c), 11), np.int32); r[:, :2] = T[:, :2]; lk = np.array([d[3] for d in done]); r[lk != T[:, 1], 0] = HARD; r[:, 1] = lk; r[:, [2, 5, 8]] = c[:, :, 0]; r[:, [4, 7, 10]] = c[:, :, 1]; r[:, [3, 6, 9]] = np.round(y); a2 = area2(r); fl = np.sign(a2) != turn; r[fl] = r[fl][:, [0, 1, 2, 3, 4, 8, 9, 10, 5, 6, 7]]; L.append(r[a2 != 0])
        # walls where the two do not meet
        if (np.abs(yO - yN) > 1).any():
            W_ = []
            for p in polys(G):
                for c in [p.exterior] + list(p.interiors):
                    v = [tuple(x) for x in ringed(c.coords, pts, tree)]; v = [x for x in v if x in byO]
                    for a_, b_ in zip(v, v[1:] + v[:1]):
                        o0, o1, n0, n1 = byO[a_], byO[b_], byN[a_], byN[b_]
                        if abs(o0 - n0) <= 1 and abs(o1 - n1) <= 1 or (a_[0] == b_[0] and a_[0] % SQ == 0) or (a_[1] == b_[1] and a_[1] % SQ == 0) or np.hypot(a_[0] - b_[0], a_[1] - b_[1]) > 3000: continue
                        w = [(a_[0], o0, a_[1]), (b_[0], o1, b_[1]), (b_[0], n1, b_[1]), (a_[0], n0, a_[1])]; note[0] += lv == 0; note[1] = max(note[1], abs(o0 - n0), abs(o1 - n1))
                        for x in ((0, 1, 2), (0, 2, 3)):
                            x = [w[i] for i in x]
                            if len(set(x)) == 3: W_ += [[BUILT, STONE] + sum(map(list, x), []), [BUILT, STONE] + sum(map(list, x[::-1]), [])]
            if W_: L.append(np.array(W_, np.int32))
        gone_ = bye & flat & (area2(o) != 0); under = []
        if gone_.any():      # (and under a bridge that went, where nothing else was: the bed or the bank goes on from side to side)
            r = np.concatenate(L).astype(np.int32); fl = r[(r[:, 0] != BUILT) & (area2(r) != 0)]; fq = plan(fl); z = shapely.union_all(shapely.buffer(q[gone_], 1, join_style='mitre')); bare = shapely.difference(z.intersection(B), shapely.union_all(fq[shapely.intersects(z, fq)], grid_size=1.), grid_size=1.); under = [p for p in polys(bare) if p.area > 5e3 and p.buffer(-12).area > 0]
            if under:
                V = corners(fl).reshape(-1, 3); T_ = cKDTree(V[:, [0, 2]].astype(float)); S_ = Sheet(fl)
                for p in under:
                    c = np.round(np.array([np.asarray(x.exterior.coords)[:3] for x in shapely.get_parts(shapely.constrained_delaunay_triangles(p))])); f_ = c.reshape(-1, 2); y = S_.at(*f_.T); y = np.array([V[q, 1].min() if len(q) else h for q, h in zip(T_.query_ball_point(f_, 8), y)]); m_ = np.isnan(y);      # (the bed's height where a bank stands over it)
                    i_ = T_.query(f_)[1]; y[m_] = V[i_[m_], 1]; lk = np.bincount(fl[i_ // 3, 1]).argmax(); lk = lk if lk in NATURAL else GROUND
                    x = np.zeros((len(c), 11), np.int32); x[:, 1] = lk; x[:, 0] = SOFT if lk == GROUND else HARD; x[:, [2, 5, 8]] = c[:, :, 0]; x[:, [4, 7, 10]] = c[:, :, 1]; x[:, [3, 6, 9]] = even(y, (f_ % SQ == 0).any(1)).reshape(-1, 3); a2 = area2(x); w = np.sign(a2) != turn; x[w] = x[w][:, [0, 1, 2, 3, 4, 8, 9, 10, 5, 6, 7]]; L.append(x[a2 != 0])
        r = closed(np.concatenate(L).astype(np.int32), shapely.union_all([G.buffer(100)] + [shapely.union_all(q[gone_]).buffer(500)])); down = (r[:, 0] != BUILT) & (area2(r) > 0); r[down] = r[down][:, [0, 1, 2, 3, 4, 8, 9, 10, 5, 6, 7]]; out.append(r)
        if tall: r[:, [3, 6, 9]] = np.round(r[:, [3, 6, 9]] / 2) * 2
    return at, out, tall, note
def streets(W):
    """the new roads' middle lines (W/streets.npy: road, x, z, half its width, cm), thinned: what a pavement's slabs follow"""
    a = np.load(f'{W}/streets.npy'); L = []
    for p in np.split(a, np.flatnonzero(np.diff(a[:, 0]) != 0) + 1):
        for q in np.split(p, np.flatnonzero(np.diff(p[:, 3]) != 0) + 1):
            if len(q) > 1: L.append((shapely.simplify(shapely.linestrings(q[:, 1:3].astype(float)), 30), int(round(q[0, 3] / 5))))
    return L
def walled(n, nf):
    """the ground beside a wall within the ground (its foot and its top are corners at one place and two heights): these triangles stay as drawn, or ground laid anew would stretch across the wall"""
    i = np.flatnonzero(nf & (n[:, 1] == GROUND)); out = np.zeros(len(n), bool)
    if not len(i): return out
    v = corners(n[i]).reshape(-1, 3); _, q = np.unique(v[:, [0, 2]], axis=0, return_inverse=True); q = q.ravel(); lo = np.full(q.max() + 1, 1 << 30); hi = -lo; np.minimum.at(lo, q, v[:, 1]); np.maximum.at(hi, q, v[:, 1]); out[i] = (hi[q] - lo[q] > 5).reshape(-1, 3).any(1); return out
def patches(t):
    """ground pieces that hang together (by whole edges, so that one below a wall and one on it are two) -> a number each, and the corners on each one's outline"""
    v, q = np.unique(corners(t).reshape(-1, 3), axis=0, return_inverse=True); q = q.reshape(-1, 3); e = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 0]]]); e.sort(1); w = np.tile(np.arange(len(q)), 3); k = e[:, 0].astype(np.int64) * len(v) + e[:, 1]; o = np.argsort(k, kind='stable'); k, w, e = k[o], w[o], e[o]
    same = np.flatnonzero(k[1:] == k[:-1]); _, lab = connected_components(coo_matrix((np.ones(len(same)), (w[same], w[same + 1])), (len(q), len(q))), directed=False); lone = np.r_[True, k[1:] != k[:-1]] & np.r_[k[1:] != k[:-1], True]; return lab, lab[w[lone]], v[e[lone]]
def tried(a):
    try: return cut1(a)
    except Exception as e: import traceback; return a[0], None, traceback.format_exc()[-700:], None
def cut(W, only):
    import pickle; Q, D = told(W), drawn(W); jobs = [(r[0], Q[r[0]], D[r[0]], *r[1:4], *map(shapely.from_wkb, r[4:])) for r in pickle.load(open(f'{W}/gap.bin', 'rb')) if not only or r[0] in only]; jobs = [j for j in jobs if not j[6].is_empty or len(j[3]) or (j[2][0][:, 0] == BUILT).any()]      # (a road wholly under the ground has no gap, only its tunnel)
    say(len(jobs), 'squares')
    with Pool(6) as X: R = sorted(X.imap_unordered(tried, jobs, chunksize=4), key=lambda r: r[0])
    for r in R:
        if r[1] is None: print(r[0], r[2])
    if any(r[1] is None for r in R): sys.exit(1)
    Y = streets(W); Yt = shapely.STRtree([y[0] for y in Y])
    f, m = open(f'{W}/redo.bin', 'wb'), open(f'{W}/marks.bin', 'wb'); i4 = lambda *v: struct.pack('<%di' % len(v), *v)
    for at, out, tall, note in R:
        o = np.array([at[0] * SQ, 0, at[1] * SQ])
        for t in out: t = t.copy(); t[:, 2:] -= np.tile(o, 3); f.write(i4(len(t))); f.write(t.tobytes())
        ev = lambda p: np.where([[False, bool(tall), False]], np.round(p / 2) * 2, p).astype('<i4'); K, L = D[at][2:]; m.write(i4(len(K)))
        for p in K: m.write(i4(len(p))); m.write(ev(p - o).tobytes())
        m.write(i4(len(L)))
        for y, w, p in L: m.write(i4(len(p), y, w)); m.write(ev(p - o).tobytes())
        b = box(o[0] - 1000, o[2] - 1000, o[0] + SQ + 1000, o[2] + SQ + 1000); Z = [(np.round(np.asarray(l.coords) - o[[0, 2]]).astype('<i4'), Y[k][1]) for k in Yt.query(b, predicate='intersects') for l in shapely.get_parts(shapely.intersection(Y[k][0], b)) if l.geom_type == 'LineString' and l.length > 50]; m.write(i4(len(Z)))
        for p, w in Z: m.write(i4(len(p), w)); m.write(p.tobytes())
    f.close(); m.close(); np.array([r[0] for r in R], '<i4').tofile(f'{W}/list2.bin'); say(len(R), 'squares cut; triangles near %d -> %d, far %d -> %d' % tuple(sum(len(x) for x in y) for y in ([Q[r[0]][0] for r in R], [r[1][0] for r in R], [Q[r[0]][1] for r in R], [r[1][1] for r in R]))); w = sorted(((r[3][1] / 100, r[3][0], r[0]) for r in R if r[3][0]), reverse=True); say('pieces of wall at the rim', sum(x[1] for x in w), 'highest, m', w[:12])
if __name__ == '__main__': {'gap': gap, 'cut': cut}[sys.argv[2]](sys.argv[1], {tuple(map(int, s.split('_'))) for s in sys.argv[3:]})
