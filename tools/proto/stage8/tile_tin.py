#!/usr/bin/env python3
"""Stage 8b prototype (area B): one whole-chunk ground sheet per measured chunk, for tools/proto/stage8/pack.mjs and
src/layout/surface.js (applySurface, whole mode). It replaces the chunk's whole fine mesh.

  python -I tile_tin.py PREPDIR OUTDIR GCDIR -12,-5 -12,-6 -11,-5 -11,-6     (PREPDIR: prep.mjs's output; GCDIR: copied tiles)

Stage 5's ground, whole chunk, from sources only (no road model):
  kinds  city planimetric polygons: median, then roadbed, then sidewalk (as the spike's g5); rail bed = today's ground rail
         runs + 2.0 m (not over the streets); under today's decks (deck and tube runs, + hw + 0.3 m): fill (hidden ground);
         the rest fill (lots, terrain)
  heights the checked ground (ground_checked.py, 1.25 m) bilinear to 1 m cells; where the checked ground was filled under a
         structure (src 2) but the cell is not under one of today's decks: the raw NOAA (open ground there: a street on an
         abutment). Smoothed within each kind (sigma 1 m); sidewalk and median lifted to >= KERB over the nearest roadbed
         (within 8 m, where about level: the spike's rule); kerbs are the vertical faces between height classes
  deck ties (today's decks kept): at each deck end that a ground road meets, the street, sidewalk and median heights are
         moved by (deck end height - surface there) * weight, weight 1 at the end line falling to 0 over TIE m along the
         road and fading across past the deck's half width + 4 m (the simplest thing that meets today's end heights)
  hand-over: outer rim (against unmeasured chunks) = today's fine mesh's own edge vertices and heights (exact floats);
         heights blended from today's mesh to the measured surface over RIM m inside (smoothstep). Inner edges
         (measured to measured): the same edge points on both sides (every 2 m + where kind outlines cross), heights from the
         same functions: identical by construction; refinement never inserts a point within EDGE_IN of a chunk line
TIN: Triangle 'pQ' with every outline fixed, refined greedily until each class's 1 m cells are within TOL (fill FILL_TOL, smoothed FILL_SIGMA);
  a 5 m lattice of extra points inside the roadbed (triangles small enough for the markings' nearest-street lines).
"""
import sys, json, math, time, base64
from pathlib import Path
import numpy as np
import triangle as tr
import shapely
from shapely.geometry import Polygon, LineString, box as sbox, MultiPoint
from shapely.ops import unary_union
from scipy import ndimage
from matplotlib.tri import Triangulation
REPO = Path('/Users/anielsud/Development/sw-lidarproto')
sys.path.insert(0, str(REPO / 'tools/proto/city'))
import city  # noqa: E402
S6 = None  # (stage 6's structures, tools/proto/structures/export6.py: S6_DIR set -> decks, walls and the ground under them from it)
if __import__('os').environ.get('S6_DIR'):
    sys.path.insert(0, str(REPO / 'tools/proto/structures')); import export6; S6 = export6.Stage6(__import__('os').environ['S6_DIR'])

TOL, FILL_TOL, XY_TOL, SEG_MAX, STEP_MIN = 0.10, float(__import__('os').environ.get('S8_FILL_TOL', 0.20)), float(__import__('os').environ.get('S8_XY', 0.25)), float(__import__('os').environ.get('S8_SEG', 12.0)), 0.01
FILL_SIGMA = float(__import__('os').environ.get('S8_FILL_SIGMA', 2.0))  # m: the lots' and terrain's smoothing (the checked ground's 1.25 m pixels). SEG_MAX 12 m: at 4 m the outlines' points made 22-28k triangles a chunk, 190-270 KB
KERB, TIE, RIM, EDGE_IN, EDGE_STEP, RB_GRID = 0.12, 15.0, 40.0, 0.6, 2.0, 0.0  # (RB_GRID 0: no lattice in the roadbed; today's carriageway triangles are as big)
SET = tuple(float(v) for v in __import__('os').environ.get('S8_SET', '-6000,-3000,-5000,-2000').split(',')); PAD = 60.0; CH = 500  # (S8_SET: the measured set's box, whole chunks)
KINDS = ['roadbed', 'sidewalk', 'median', 'park', 'bike', 'buffer', 'shoulder', 'gore', 'deck', 'deckwalk', 'lower', 'fill', 'rail', 'wall']  # (wall: a face's kind only, stage 6)
K = {k: i for i, k in enumerate(KINDS)}
CLASS = {'roadbed': 'rb', 'sidewalk': 'sw', 'median': 'md', 'fill': 'fill', 'rail': 'fill', 'lower': 'fill'}  # (lower: today's portal lips, kept open)
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
P01 = lambda g: shapely.set_precision(g, 0.01)
def polys_of(g): return [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon) and not p.is_empty]
ss = lambda t: (lambda c: c * c * (3 - 2 * c))(np.clip(t, 0, 1))

# ---------------- sources on a 1 m grid over the set + PAD ----------------
def grid_sources(GC):
    gx0, gz0 = SET[0] - PAD, SET[1] - PAD; n = int(SET[2] - SET[0] + 2 * PAD); nz = int(SET[3] - SET[1] + 2 * PAD)
    xs = gx0 + np.arange(n) + 0.5; X, Z = np.meshgrid(xs, gz0 + np.arange(nz) + 0.5)
    def tiles(sub):
        RES = 1.25; NT = 1600; bb = (gx0 - 3, gz0 - 3, gx0 + n + 3, gz0 + nz + 3)
        i0, j0 = math.floor(bb[0] / RES), math.floor(bb[1] / RES); i1, j1 = math.ceil(bb[2] / RES), math.ceil(bb[3] / RES)
        H = np.full((j1 - j0, i1 - i0), np.nan, np.float32); S = np.zeros(H.shape, np.uint8)
        for ti in range(math.floor(bb[0] / 2000), math.floor(bb[2] / 2000) + 1):
            for tj in range(math.floor(bb[1] / 2000), math.floor(bb[3] / 2000) + 1):
                d = np.load(f'{GC}/{sub}/t_{ti}_{tj}.npz'); h = d['h']; a = np.where(h == -32768, np.nan, h.astype(np.float32) / 100)
                gi0, gj0 = ti * NT, tj * NT; si0, sj0 = max(i0, gi0), max(j0, gj0); si1, sj1 = min(i1, gi0 + NT), min(j1, gj0 + NT)
                H[sj0 - j0:sj1 - j0, si0 - i0:si1 - i0] = a[sj0 - gj0:sj1 - gj0, si0 - gi0:si1 - gi0]
                if 's' in d.files: S[sj0 - j0:sj1 - j0, si0 - i0:si1 - i0] = d['s'][sj0 - gj0:sj1 - gj0, si0 - gi0:si1 - gi0]
        c = (X - i0 * RES) / RES - 0.5; r = (Z - j0 * RES) / RES - 0.5; c0 = np.floor(c).astype(int); r0 = np.floor(r).astype(int); fc, fr = c - c0, r - r0
        v = H[r0, c0] * (1 - fc) * (1 - fr) + H[r0, c0 + 1] * fc * (1 - fr) + H[r0 + 1, c0] * (1 - fc) * fr + H[r0 + 1, c0 + 1] * fc * fr
        return v, S[np.round(r).astype(int), np.round(c).astype(int)]
    Hc, Sc = tiles('checked'); Hn, _ = tiles('dem')
    return dict(x0=gx0, z0=gz0, n=n, nz=nz, X=X, Z=Z, Hc=Hc, src=Sc & 7, flags=Sc & ~np.uint8(7), Hn=Hn)

def raster(g, G):
    return shapely.contains_xy(g, G['X'], G['Z']) if not g.is_empty else np.zeros(G['X'].shape, bool)

class Field:
    """A on the 1 m cells (centres x0 + i + 0.5), NaN filled from the nearest, bilinear"""
    def __init__(self, A, x0, z0):
        bad = ~np.isfinite(A)
        if bad.all(): A = np.zeros_like(A)
        elif bad.any(): _, (jj, ii) = ndimage.distance_transform_edt(bad, return_indices=True); A = A[jj, ii]
        self.F, self.x0, self.z0 = A, x0, z0
    def at(self, x, z):
        F = self.F; nz, nx = F.shape
        u = np.clip(np.asarray(x, float) - self.x0 - 0.5, 0, nx - 1.0001); v = np.clip(np.asarray(z, float) - self.z0 - 0.5, 0, nz - 1.0001)
        i = np.floor(u).astype(int); j = np.floor(v).astype(int); fu = u - i; fv = v - j
        return F[j, i] * (1 - fu) * (1 - fv) + F[j, i + 1] * fu * (1 - fv) + F[j + 1, i] * (1 - fu) * fv + F[j + 1, i + 1] * fu * fv

def smooth_in(H, sel, sigma=1.0):
    A = np.where(sel & np.isfinite(H), H, np.nan); w = np.isfinite(A).astype(float); v = np.where(w > 0, A, 0.0)
    s = ndimage.gaussian_filter(v, sigma); ws = ndimage.gaussian_filter(w, sigma)
    return np.where(w > 0, s / np.maximum(ws, 1e-9), np.nan)

class Today:
    """today's fine mesh's physics height on the set's 1 m lattice (integer coords), from prep.mjs's grids"""
    def __init__(self, prep, chunks):
        n = int(SET[2] - SET[0]) + 1; nz = int(SET[3] - SET[1]) + 1; self.T = np.full((nz, n), np.nan, np.float32)
        for ix, iz in chunks:
            t = np.fromfile(f'{prep}/today_{ix}_{iz}.f32', np.float32).reshape(501, 501); i0 = int(ix * CH - SET[0]); j0 = int(iz * CH - SET[1])
            self.T[j0:j0 + 501, i0:i0 + 501] = t
        bad = ~np.isfinite(self.T)
        if bad.any(): _, (jj, ii) = ndimage.distance_transform_edt(bad, return_indices=True); self.T = self.T[jj, ii]  # (a portal's lip: no surface today)
    def at(self, x, z):
        T = self.T; nz, n = T.shape; u = np.clip(np.asarray(x, float) - SET[0], 0, n - 1.0001); v = np.clip(np.asarray(z, float) - SET[1], 0, nz - 1.0001)
        i = np.floor(u).astype(int); j = np.floor(v).astype(int); fu = u - i; fv = v - j
        return T[j, i] * (1 - fu) * (1 - fv) + T[j, i + 1] * fu * (1 - fv) + T[j + 1, i] * (1 - fu) * fv + T[j + 1, i + 1] * fu * fv

def rim_w(x, z):
    d = np.minimum.reduce([np.asarray(x) - SET[0], SET[2] - np.asarray(x), np.asarray(z) - SET[1], SET[3] - np.asarray(z)])
    return ss(d / RIM)

# ---------------- the set's stage 5 ground ----------------
def build_set(prep, chunks, GC):
    t0 = time.time(); G = grid_sources(GC); bb = (G['x0'], G['z0'], G['x0'] + G['n'], G['z0'] + G['nz']); clipb = sbox(*bb)
    P = {f'{ix},{iz}': json.load(open(f'{prep}/prep_{ix}_{iz}.json')) for ix, iz in chunks}
    decks, rails = {}, {}
    for p in P.values():
        for d in p['decks']: decks[json.dumps(d['pts'][:2] + d['pts'][-1:])] = d
        for r in p['rails']: rails[json.dumps(r['pts'][:2] + r['pts'][-1:])] = r
    decks, rails = list(decks.values()), list(rails.values())
    if S6: decks = [d for d in decks if d['off'] == 'deck' and not S6.replaces(d)]  # (stage 6: its decks replace today's; a tube's ground is the seen ground over it)
    under = unary_union([LineString(d['pts']).buffer(d['hw'] + 0.3, cap_style=2) for d in decks if len(d['pts']) >= 2]) if decks else Polygon()
    if S6: under = unary_union([under, S6.under])
    def U(name): return unary_union([g.buffer(0) for g, _ in city.shapes(name, bb) if g.geom_type.endswith('Polygon')]).intersection(clipb)
    RB0, SW0, MD0 = U('roadbed'), U('sidewalk'), U('median')
    MD = MD0.difference(under); RB = RB0.difference(MD0).difference(under); SW = SW0.difference(RB0).difference(MD0).difference(under)
    RL = unary_union([LineString(r['pts']).buffer(2.0, cap_style=2) for r in rails if len(r['pts']) >= 2]).intersection(clipb).difference(unary_union([RB0, SW0, MD0])).difference(Polygon() if S6 else under) if rails else Polygon()  # (stage 6: the rail bed stays under a deck)
    LIP = unary_union([Polygon(t).buffer(0.01) for p in P.values() for t in p.get('lips', []) if Polygon(t).area > 1e-4]).buffer(0)
    RB, SW, MD, RL = (g.difference(LIP) for g in (RB, SW, MD, RL))
    # simplified once for the whole set (both sides of a chunk line see the same outlines)
    simp = {k: P01(g.simplify(XY_TOL).buffer(0)) for k, g in (('lower', LIP), ('median', MD), ('roadbed', RB), ('sidewalk', SW), ('rail', RL))}
    taken = Polygon(); kinds = {}
    for k in ('lower', 'median', 'roadbed', 'sidewalk', 'rail'):
        g = P01(simp[k].difference(taken)).buffer(0); kinds[k] = g; taken = unary_union([taken, g])
    M = np.full(G['X'].shape, K['fill'], np.uint8)
    for k in ('rail', 'sidewalk', 'roadbed', 'median', 'lower'): M[raster(kinds[k], G)] = K[k]
    UN = raster(under, G)
    # heights
    Hb = np.where((G['src'] == 2) & ~UN & np.isfinite(G['Hn']), G['Hn'], G['Hc'])
    if S6 is not None and S6.fix is not None and S6.fix.shape == Hb.shape: Hb = np.where(np.isfinite(S6.fix), S6.fix, Hb)  # (stage 6: under its decks, the cells the scan did not see, filled from the void's floor)
    st = dict(cells_src2_open=int(((G['src'] == 2) & ~UN).sum()), cells_under_today_decks=int(UN.sum()), cells_review=int((G['flags'] & 8).astype(bool).sum()), cells_nodata=int((~np.isfinite(G['Hc'])).sum()))
    A = {'rb': smooth_in(Hb, M == K['roadbed']), 'sw': smooth_in(Hb, M == K['sidewalk']), 'md': smooth_in(Hb, M == K['median']), 'fill': smooth_in(Hb, np.isfinite(Hb), FILL_SIGMA)}
    if S6:  # (stage 6 walls: the low side's band (the lower ground) and the rest each from their own cells, the wall's blur in neither; the band blends into the ground past it)
        LOc, SLc, WD = S6.lo_cells(G), S6.slope_cells(G), S6.wall_dist(G)
        A['fill'] = smooth_in(Hb, np.isfinite(Hb) & ~LOc & ~SLc, FILL_SIGMA); lo = smooth_in(Hb, np.isfinite(Hb) & LOc & ~SLc, 1.0)
        fl = Field(A['fill'].copy(), G['x0'], G['z0']).F; lo = Field(lo, G['x0'], G['z0']).F; t = ss((WD - (export6.BAND - 1.5)) / 1.5); A['lo'] = lo * (1 - t) + fl * t
        st['stage6'] = dict(lo_cells=int(LOc.sum()), wall_blur_cells=int(SLc.sum()), decks=len(S6.S), today_decks_kept=len(decks))
    # kerbs: sidewalk / median >= KERB over the nearest roadbed (within 8 m, about level)
    rbv = np.isfinite(A['rb'])
    dist, (jj, ii) = ndimage.distance_transform_edt(~rbv, return_indices=True); rbn = A['rb'][jj, ii]
    for k in ('sw', 'md'):
        dd = A[k] - rbn; lift = np.where(np.isfinite(A[k]) & (dd > -0.2) & (dist < 8), np.maximum(0.0, KERB - dd), 0.0); A[k] = A[k] + lift
        st[f'{k}_kerb_lift_p50_max'] = [round(float(np.median(lift[np.isfinite(A[k])])), 3), round(float(lift.max()), 3)]
    # deck ties
    Frb = Field(A['rb'].copy(), G['x0'], G['z0']); corr = np.zeros(G['X'].shape); ties = []
    for d in decks:
        for e in d['ends']:
            if d['off'] != 'deck' or not e['ground'] or not (SET[0] - 20 < e['x'] < SET[2] + 20 and SET[1] - 20 < e['z'] < SET[3] + 20): continue
            hs = float(Frb.at([e['x']], [e['z']])[0]); off = e['y'] - hs
            a = (G['X'] - e['x']) * e['dx'] + (G['Z'] - e['z']) * e['dz']; c = np.abs((G['Z'] - e['z']) * e['dx'] - (G['X'] - e['x']) * e['dz'])
            wa = np.where(a < -2, 0, np.where(a < 0, 1, ss(1 - a / TIE))); wc = ss((d['hw'] + 8 - c) / 4)
            corr += off * wa * wc; ties.append(dict(x=round(e['x'], 1), z=round(e['z'], 1), kind=d['kind'], deck_y=round(e['y'], 2), surface_y=round(hs, 2), moved=round(off, 2)))
    for k in ('rb', 'sw', 'md'): A[k] = A[k] + corr
    F = {k: Field(v, G['x0'], G['z0']) for k, v in A.items()}
    st['ties'] = ties; st['build_s'] = round(time.time() - t0, 1)
    return dict(G=G, M=M, kinds=kinds, F=F, P=P, st=st, under=under, rbk={'roadbed': RB0.difference(MD0), 'median': MD0})

# ---------------- one chunk's TIN ----------------
def pslg(lines):
    noded = P01(unary_union(lines)); V = {}; out = []; S = set()
    def vid(x, y):
        k = (round(x * 100), round(y * 100))
        if k not in V: V[k] = len(out); out.append((k[0] / 100, k[1] / 100))
        return V[k]
    for ln in getattr(noded, 'geoms', [noded]):
        c = list(ln.coords)
        for p, q in zip(c[:-1], c[1:]):
            l = math.hypot(q[0] - p[0], q[1] - p[1]); n = max(1, int(math.ceil(l / SEG_MAX))); prev = vid(*p)
            for s in range(1, n + 1):
                t = s / n; cur = vid(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
                if cur != prev: S.add((min(prev, cur), max(prev, cur)))
                prev = cur
    return np.asarray(out, float), np.asarray(sorted(S), int)

def edge_points(B, ix, iz, kinds, prep):
    """per side of the chunk: its edge points (x, z) in order, and for the outer sides today's heights there (float)"""
    X0, Z0 = ix * CH, iz * CH; sides = {}
    allb = unary_union([g.boundary for g in kinds.values() if not g.is_empty] + ([g.boundary for g in (S6.under, S6.lo) if not g.is_empty] if S6 else []))
    for s, (a, b) in {'s': ((X0, Z0), (X0 + CH, Z0)), 'n': ((X0, Z0 + CH), (X0 + CH, Z0 + CH)), 'w': ((X0, Z0), (X0, Z0 + CH)), 'e': ((X0 + CH, Z0), (X0 + CH, Z0 + CH))}.items():
        horiz = a[1] == b[1]; outer = (horiz and a[1] in (SET[1], SET[3])) or (not horiz and a[0] in (SET[0], SET[2]))
        ln = LineString([a, b]); cr = allb.intersection(ln); ts = []
        for g in getattr(cr, 'geoms', [cr]):
            if g.is_empty: continue
            for c in (g.coords if g.geom_type == 'Point' else [g.coords[0], g.coords[-1]] if g.geom_type == 'LineString' else []):
                ts.append(round((c[0] if horiz else c[1]) * 100) / 100)
        if outer:
            E = np.asarray(prep['edges'][s], float); tv = E[:, 0] if horiz else E[:, 1]; base = list(tv)
        else:
            base = list(np.arange((a[0] if horiz else a[1]), (b[0] if horiz else b[1]) + 1e-9, EDGE_STEP)); E = None
        T = np.unique(np.round(np.r_[base, [] if outer else ts, (a[0] if horiz else a[1]), (b[0] if horiz else b[1])], 2))  # (an outer side: today's points only, the neighbour's)
        lo, hi = (a[0], b[0]) if horiz else (a[1], b[1]); T = T[(T >= lo) & (T <= hi)]
        # drop crossing points within 3 cm of a base point (the base point stands for it)
        keep = []; bs = np.round(np.asarray(base, float), 2)  # (today's points are whole cm, read back from float32)
        for t in T:
            if t in (lo, hi) or np.min(np.abs(bs - t)) < 1e-4 or np.min(np.abs(bs - t)) > 0.03: keep.append(t)
        T = np.asarray(keep)
        pts = np.stack([T, np.full(len(T), a[1])], 1) if horiz else np.stack([np.full(len(T), a[0]), T], 1)
        sides[s] = dict(pts=pts, outer=outer, E=E, horiz=horiz)
    return sides

def chunk_tin(B, ix, iz, today):
    t0 = time.time(); G, F, kinds = B['G'], B['F'], B['kinds']; prep = B['P'][f'{ix},{iz}']
    X0, Z0 = ix * CH, iz * CH; dom = sbox(X0, Z0, X0 + CH, Z0 + CH)
    sides = edge_points(B, ix, iz, kinds, prep)
    ring = np.vstack([sides['s']['pts'], sides['e']['pts'][1:], sides['n']['pts'][::-1][1:], sides['w']['pts'][::-1][1:-1]])
    rimline = LineString(np.vstack([ring, ring[:1]]))
    Gk = {k: [p for p in polys_of(P01(g.intersection(dom)).buffer(0)) if p.area > 0.05] for k, g in kinds.items()}
    pieces = [p for ps in Gk.values() for p in ps]
    V0, S0 = pslg([p.boundary for p in pieces] + [rimline] + (S6.outlines(dom) if S6 else []))
    # the chunk's rim is exactly the canonical edge points (today's on an outer side, the shared ones on an inner): the
    # outlines' points within 5 cm of the chunk line snap to the nearest canonical point, their segments along the line
    # are dropped (the rim's own segments stand for them), and nothing else may sit on the line
    onb0 = (np.abs(V0[:, 0] - X0) < 0.02) | (np.abs(V0[:, 0] - X0 - CH) < 0.02) | (np.abs(V0[:, 1] - Z0) < 0.02) | (np.abs(V0[:, 1] - Z0 - CH) < 0.02)
    nr = len(ring); remap = np.arange(len(V0)) + nr; extra_on_edge = []
    for i in np.nonzero(onb0)[0]:
        d = np.hypot(ring[:, 0] - V0[i, 0], ring[:, 1] - V0[i, 1]); k = int(np.argmin(d))
        if d[k] <= 0.05: remap[i] = k
        else: extra_on_edge.append(tuple(V0[i])); remap[i] = -1
    keepv = ~onb0
    S1 = []
    for a, b in S0:
        ra, rb = remap[a], remap[b]
        if ra < 0 or rb < 0 or ra == rb: continue
        if ra < nr and rb < nr: continue   # (along the rim: the rim's segments)
        S1.append((ra, rb))
    V = np.vstack([ring, V0]); S = np.asarray(sorted({(min(a, b), max(a, b)) for a, b in S1 + [(k, (k + 1) % nr) for k in range(nr)]}), np.int32)
    used = np.zeros(len(V), bool); used[:nr] = True; used[S.ravel()] = True
    newi = -np.ones(len(V), int); newi[used] = np.arange(used.sum()); V = V[used]; S = newi[S]
    _, first, inv = np.unique(np.round(V * 100).astype(np.int64), axis=0, return_index=True, return_inverse=True)  # (a coordinate twice: one vertex)
    S = np.sort(first[inv.ravel()][S], 1).astype(np.int32); S = np.unique(S[S[:, 0] != S[:, 1]], axis=0); V = V.copy()
    # (outlines of two kinds simplified apart run within a cm of each other and cross after the cm snap (as the spike's
    # e8_tin.py found): of two crossing segments the one not on the rim, the later, is dropped; Triangle crashes on them)
    rimset = {(min(k, (k + 1) % nr), max(k, (k + 1) % nr)) for k in range(nr)}
    for _ in range(6):
        Ls = shapely.linestrings(np.stack([V[S[:, 0]], V[S[:, 1]]], 1)); a, b = shapely.STRtree(Ls).query(Ls, predicate='crosses')
        bad = sorted({max(i, j) if (int(S[max(i, j), 0]), int(S[max(i, j), 1])) not in rimset else min(i, j) for i, j in zip(a, b) if i != j})
        if not bad: break
        S = np.delete(S, bad, axis=0)
    # (a vertex within 3 mm of a segment not its own splits it: e8_tin.py's other fix), then only the vertices used
    for _ in range(4):
        Ls = shapely.linestrings(np.stack([V[S[:, 0]], V[S[:, 1]]], 1)); a, b = shapely.STRtree(Ls).query(shapely.points(V), predicate='dwithin', distance=0.003)
        split = {}
        for v, sg in zip(a, b):
            if v not in S[sg]: split.setdefault(int(sg), []).append(int(v))
        if not split: break
        out = [tuple(S[k]) for k in range(len(S)) if k not in split]
        for sg, vs in split.items():
            p0, q0 = V[S[sg, 0]], V[S[sg, 1]]; dd = q0 - p0; t = sorted(vs, key=lambda v: float((V[v] - p0) @ dd)); chn = [S[sg, 0], *t, S[sg, 1]]
            out += [(min(u, w2), max(u, w2)) for u, w2 in zip(chn[:-1], chn[1:]) if u != w2]
        S = np.asarray(sorted(set(out)), np.int32)
    used = np.zeros(len(V), bool); used[S.ravel()] = True; newi = -np.ones(len(V), int); newi[used] = np.arange(used.sum())
    rk = newi[:nr]; assert (rk >= 0).all(), 'a rim point lost'; V = V[used]; S = newi[S].astype(np.int32)
    # cells and the lattice
    def h_cls(cl, x, z):
        w = rim_w(x, z); return today.at(x, z) * (1 - w) + F[cl].at(x, z) * w
    sel = (G['X'] > X0 + EDGE_IN) & (G['X'] < X0 + CH - EDGE_IN) & (G['Z'] > Z0 + EDGE_IN) & (G['Z'] < Z0 + CH - EDGE_IN)
    M = B['M']; cells = {}
    LOm = S6.lo_cells(G) if S6 else np.zeros(M.shape, bool)
    for cl, ks, tol in (('rb', ['roadbed'], TOL), ('sw', ['sidewalk'], TOL), ('md', ['median'], TOL), ('fill', ['fill', 'rail'], FILL_TOL)) + ((('lo', ['fill', 'rail'], FILL_TOL),) if S6 else ()):
        m = sel & np.isin(M, [K[k] for k in ks]) & ((LOm if cl == 'lo' else ~LOm) if cl in ('fill', 'lo') else True); x, z = G['X'][m], G['Z'][m]
        if S6 and cl in ('fill', 'lo'):  # (stage 6: the ground under and by a deck (a cut's floor, its rail bed) to 0.15 m: the rails lie on it, the eased lots' tolerance stood them 0.3-0.5 m over it)
            rb_ = shapely.contains_xy(S6.under.buffer(3.0), x, z); cells[cl + '_rail'] = (cl, x[rb_], z[rb_], h_cls(cl, x[rb_], z[rb_]), min(tol, 0.15)); x, z = x[~rb_], z[~rb_]
        cells[cl] = (cl, x, z, h_cls(cl, x, z), tol)
    rbu = unary_union(Gk['roadbed']).buffer(-0.6) if Gk['roadbed'] else Polygon()
    gx, gz = np.meshgrid(np.arange(X0 + 2.5, X0 + CH, max(RB_GRID, 5)), np.arange(Z0 + 2.5, Z0 + CH, max(RB_GRID, 5)))
    lat = np.stack([gx.ravel(), gz.ravel()], 1); lat = lat[shapely.contains_xy(rbu, lat[:, 0], lat[:, 1])] if not rbu.is_empty and RB_GRID > 0 else np.zeros((0, 2))
    extra = lat.copy(); prepd = {k: unary_union(ps) for k, ps in Gk.items() if ps}
    for g in prepd.values(): shapely.prepare(g)
    # today's outer rim: a point on an outer side takes today's height there, interpolated along its edge vertices
    def rimH(X, want=None, pick=None):
        """today's height at points on an outer side (interpolated along its edge vertices). Where today's mesh has two
        vertices at one point (a kerb on the chunk line: two heights), the one nearest want (pick 'lo' / 'hi': the
        lower / higher, for a roadbed / pavement corner)"""
        on = np.zeros(len(X), bool); h = np.zeros(len(X))
        for s, d in sides.items():
            if not d['outer']: continue
            E = d['E']; c = 0 if d['horiz'] else 1; o = 1 - c; line = (E[0, o])
            m = np.abs(X[:, o] - line) < 1e-6
            if not m.any(): continue
            on[m] = True; h[m] = np.interp(X[m, c], E[:, c], E[:, 2])
            for i in np.nonzero(m)[0]:
                cand = E[np.abs(E[:, c] - X[i, c]) < 1e-3, 2]
                if len(cand) > 1:
                    pk = pick[i] if pick is not None else None
                    h[i] = cand.min() if pk == 'lo' else cand.max() if pk == 'hi' else cand[np.argmin(np.abs(cand - want[i]))] if want is not None else h[i]
        return on, h
    for rnd in range(40):
        t = tr.triangulate({'vertices': np.vstack([V, extra]), 'segments': S}, 'pQ')
        X, T = t['vertices'], t['triangles']; cx, cz = X[T].mean(1).T
        ins = shapely.contains_xy(dom, cx, cz); T = T[ins]; cx, cz = cx[ins], cz[ins]
        kind = np.full(len(T), K['fill'], np.uint8)
        for k in ('rail', 'sidewalk', 'roadbed', 'median', 'lower'):
            if k in prepd: kind[shapely.contains_xy(prepd[k], cx, cz)] = K[k]
        cls = np.array([CLASS[KINDS[k]] for k in kind], dtype='<U4')
        if S6 and not S6.lo.is_empty: cls[np.isin(kind, [K['fill'], K['rail']]) & shapely.contains_xy(S6.lo, cx, cz)] = 'lo'  # (stage 6: a wall's low side)
        H = np.zeros(T.shape)
        for cl in set(cls.tolist()):
            sm = cls == cl; v = T[sm].ravel(); H[sm] = h_cls(cl, X[v, 0], X[v, 1]).reshape(-1, 3)
        on0, _ = rimH(X); mm = on0[T]
        if mm.any():
            tq, rq = np.nonzero(mm); vq = T[tq, rq]; pk = np.where(cls[tq] == 'rb', 'lo', np.where(np.isin(cls[tq], ['sw', 'md']), 'hi', 'near'))
            _, hq = rimH(X[vq], want=H[tq, rq], pick=pk); H[tq, rq] = hq
        if rnd == 39: break
        finder = Triangulation(X[:, 0], X[:, 1], T).get_trifinder(); new = []
        for cl, px, pz, ph, tol in cells.values():
            if not len(px): continue
            q = finder(px, pz); ok = q >= 0; q2 = q[ok]; same = cls[q2] == cl
            if not same.any(): continue
            q2 = q2[same]; qx, qz, qh = px[ok][same], pz[ok][same], ph[ok][same]
            A_ = X[T[q2, 0]]; B_ = X[T[q2, 1]]; C_ = X[T[q2, 2]]
            d = (B_[:, 1] - C_[:, 1]) * (A_[:, 0] - C_[:, 0]) + (C_[:, 0] - B_[:, 0]) * (A_[:, 1] - C_[:, 1]); d = np.where(d == 0, 1e-12, d)
            l1 = ((B_[:, 1] - C_[:, 1]) * (qx - C_[:, 0]) + (C_[:, 0] - B_[:, 0]) * (qz - C_[:, 1])) / d; l2 = ((C_[:, 1] - A_[:, 1]) * (qx - C_[:, 0]) + (A_[:, 0] - C_[:, 0]) * (qz - C_[:, 1])) / d
            e = np.abs(l1 * H[q2, 0] + l2 * H[q2, 1] + (1 - l1 - l2) * H[q2, 2] - qh); bad = e > tol
            if not bad.any(): continue
            qb, eb = q2[bad], e[bad]; o = np.lexsort((-eb, qb)); first = np.r_[True, qb[o][1:] != qb[o][:-1]]
            new.append(np.stack([qx[bad][o][first], qz[bad][o][first]], 1))
        if not new: break
        extra = np.unique(np.vstack([extra, np.round(np.vstack(new) * 100) / 100]), axis=0)
    # vertices split by height (a corner's copy per class), cm
    xc = np.round((X[T] - [X0, Z0]) * 100).astype(np.int64); yc = np.round(H * 100).astype(np.int64)
    U, I = np.unique(np.stack([xc[..., 0].ravel(), xc[..., 1].ravel(), yc.ravel()], 1), axis=0, return_inverse=True); I = I.ravel().reshape(-1, 3)
    # exact rim heights (floats), per vertex on an outer side
    Ux, Uz = U[:, 0] / 100 + X0, U[:, 1] / 100 + Z0; ron, rh = rimH(np.stack([Ux, Uz], 1), want=U[:, 2] / 100); rim_i = np.nonzero(ron)[0]
    # kerb faces: an edge shared by triangles of two height classes, apart in height
    E = {}
    for t_ in range(len(T)):
        for e in range(3): a0, b0 = T[t_, e], T[t_, (e + 1) % 3]; E.setdefault((min(a0, b0), max(a0, b0)), []).append((t_, e))
    faces, steps = [], []
    for (a0, b0), Ls in E.items():
        if len(Ls) != 2: continue
        (t1, e1), (t2, e2) = Ls
        if cls[t1] == cls[t2]: continue
        def cp(t_, v): r = list(T[t_]).index(v); return I[t_, r], H[t_, r]
        (ua, ha), (va, hb) = cp(t1, a0), cp(t1, b0); (ub, ha2), (vb, hb2) = cp(t2, a0), cp(t2, b0)
        if max(abs(ha - ha2), abs(hb - hb2)) < STEP_MIN: continue
        steps.append(max(abs(ha - ha2), abs(hb - hb2))); hi1 = ha + hb > ha2 + hb2; tl = t2 if hi1 else t1
        o = [r for r in range(3) if T[tl, r] not in (a0, b0)][0]; kk = kind[t1] if cls[t1] != 'rb' else kind[t2]
        if 'lo' in (cls[t1], cls[t2]) and steps[-1] > 0.3: kk = K['wall']  # (stage 6: a wall's face)
        faces.append((ua, va, vb, ub, kk, I[tl, o]) if hi1 else (ub, vb, va, ua, kk, I[tl, o]))
    faces = np.asarray(faces, np.int64).reshape(-1, 6)
    # stage 6: the chunk's deck sheet (its outline on this sheet's vertices), the ground under it that it would touch hidden
    ds = S6.deck_sheet(ix, iz, X, T, H, cls, kind, h_cls, B['rbk']) if S6 else None
    if ds: kind = kind.copy(); kind[ds[2]] = K['lower']
    # edge vertices: on each side, the (x, z) set (for the identity check), and anything on a chunk line not canonical
    bx = []
    for s, d in sides.items():
        horiz = d['horiz']; line = d['pts'][0, 1] if horiz else d['pts'][0, 0]
        m = np.abs((Uz if horiz else Ux) - line) < 1e-6; along = (Ux if horiz else Uz)[m]
        bx.append((s, sorted(set(np.round(along, 2).tolist()))))
    st = dict(chunk=f'{ix},{iz}', tris=int(len(T)), verts=int(len(U)), rounds=rnd + 1, faces=int(len(faces)), byKind={KINDS[k]: int((kind == k).sum()) for k in np.unique(kind)},
              kerbStep_p10_p50_p90=[round(float(np.percentile(steps, q)), 3) for q in (10, 50, 90)] if steps else None, rim_vertices=int(len(rim_i)),
              pslg_extra_on_chunk_line=len(extra_on_edge), edge_points={s: len(d['pts']) for s, d in sides.items()}, sec=round(time.time() - t0, 1))
    res = {'v': 2, 'whole': 1, 'ix': ix, 'iz': iz, 'kinds': KINDS,
           'g': {'x': b64(U[:, 0].astype('<u2')), 'z': b64(U[:, 1].astype('<u2')), 'y': b64(U[:, 2].astype('<i2')), 'idx': b64(I.ravel().astype('<u4')), 'kind': b64(kind.astype('u1')), 'faces': b64(faces.ravel().astype('<u4'))},
           'rim': {'i': b64(rim_i.astype('<u4')), 'y': b64(rh[rim_i].astype('<f4'))}, 'stats': st, 'sides': {s: v for s, v in bx}}
    if ds: res['d'], res['sh'], st['deck'] = ds[0], ds[1], ds[3]; st['wall_faces'] = int((faces[:, 4] == K['wall']).sum()) if len(faces) else 0
    return res

if __name__ == '__main__':
    prep, out, gc = sys.argv[1:4]; chunks = [tuple(map(int, a.split(','))) for a in sys.argv[4:]]
    Path(out).mkdir(parents=True, exist_ok=True)
    B = build_set(prep, chunks, gc); today = Today(prep, chunks)
    print(json.dumps(B['st'])); json.dump(B['st'], open(f'{out}/set_stats.json', 'w'), indent=1)
    # the set's stage 5 product for the checks (1 m cells): kind, class heights (measured, before the rim blend), today
    G = B['G']; np.savez_compressed(f'{out}/stage5.npz', x0=G['x0'], z0=G['z0'], M=B['M'], rb=B['F']['rb'].F.astype(np.float32), sw=B['F']['sw'].F.astype(np.float32), md=B['F']['md'].F.astype(np.float32),
                                    fill=B['F']['fill'].F.astype(np.float32), Hc=G['Hc'].astype(np.float32), src=G['src'], flags=G['flags'])
    BUDGET = float(__import__('os').environ.get('S8_BUDGET', 0))  # (bytes, gzipped, a chunk's file: over it the lots' and terrain's tolerance is eased, 0.05 m a step, to 0.5 m, then the streets', 0.02 m a step, to 0.2 m)
    def est(r):  # (the packed file's gzipped size, near enough: its arrays concatenated as pack.mjs packs them, uint16 indices)
        import zlib; nv = len(base64.b64decode(r['g']['x'])) // 2; parts = []
        for blk, keys in (('g', ('x', 'z', 'y', 'idx', 'kind', 'faces')), ('rim', ('i', 'y')), ('d', ('x', 'z', 'y', 'idx', 'kind', 'edges', 'faces'))):
            if blk not in r: continue
            for k in keys:
                if k not in r[blk]: continue
                a_ = base64.b64decode(r[blk][k])
                if k in ('idx', 'faces', 'i', 'edges') and (nv if blk != 'd' else len(base64.b64decode(r['d']['x'])) // 2) < 65536: a_ = np.frombuffer(a_, '<u4').astype('<u2').tobytes()
                parts.append(a_)
        return len(zlib.compress(b''.join(parts), 9)) + 400
    for ix, iz in chunks:
        r = chunk_tin(B, ix, iz, today); tol0, tol1 = FILL_TOL, TOL
        while BUDGET and est(r) > BUDGET and FILL_TOL < 0.5 - 1e-9:
            FILL_TOL = round(FILL_TOL + 0.05, 2); r = chunk_tin(B, ix, iz, today)
        while BUDGET and est(r) > BUDGET and TOL < 0.2 - 1e-9:  # (then the streets' and pavements' own, 0.02 m a step, to 0.2 m)
            TOL = round(TOL + 0.02, 2); r = chunk_tin(B, ix, iz, today)
        r['stats']['fill_tol'] = FILL_TOL; r['stats']['tol'] = TOL; r['stats']['bytes_est'] = est(r); FILL_TOL, TOL = tol0, tol1
        json.dump(r, open(f'{out}/tin_{ix}_{iz}.json', 'w')); print(json.dumps(r['stats']), flush=True)
