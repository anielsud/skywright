#!/usr/bin/env python3
"""Step 8 prototype (#638): one layout chunk's measured surface as a TIN in two sheets (ground, decks), for
tools/bake/surfaceTin.mjs. Run with the s8 venv (triangle, shapely, scipy, matplotlib).

  s8_tin.py mask A IX IZ OUT.json
      the chunk's hole mask: the area's 1 m cells inside the chunk with measured pavement (s2b M > 0) or a 2017 deck.
      A layout triangle whose middle is in a set cell is cut out of today's surface (src/layout/surface.js holeAt).
  s8_tin.py tin A IX IZ DROPPED.json OUT.json
      DROPPED: today's triangles the mask cuts out ({tris: [x, y, z] x 3 each}): their union is the hole, their corners
      the rim's heights. The ground sheet fills the hole exactly (rim at today's vertices and heights, so it meets today's
      mesh with no crack); inside, one constrained triangulation of the 2022 outlines, step 4's strips, gores, step 5's lower
      street and the rest (fill: the 2017 DEM), refined greedily until every measured 1 m cell (smoothed within its kind) is
      within TOL. A vertex where kinds of different height classes meet is split (one copy per class); the mesher makes the
      vertical faces between them (kerbs). The deck sheet: the 2017 deck mask, its free edges flagged for edge faces and
      parapets. Markings (step 4's lane, centre and edge lines) as thin strips draped on the sheets.
Heights in cm (int16), x and z in cm from the chunk's corner (uint16): today's layout points are whole cm, so the rim is exact.
"""
import sys, json, math, base64, time
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import common as C, s1_align
import triangle as tr
import shapely
from shapely.geometry import Polygon, LineString, box as sbox
from shapely.ops import unary_union
from scipy import ndimage
from matplotlib.tri import Triangulation

OUT = C.OUT
TOL = 0.05            # m: the TIN's tolerance against the smoothed measured cells (the owner's scope: 5 cm)
FILL_TOL = 0.15       # m: the fill's (DEM ground under decks, slivers of today's triangles past the pavement)
XY_TOL = 0.25         # m: the kind outlines' simplification
DECK_XY = 0.5         # m: the deck mask's outline (from 1 m cells)
SEG_MAX = 4.0         # m: an outline segment longer than this is split (heights bend along it)
STEP_MIN = 0.01       # m: a height jump between classes on a shared edge that gets a face
CHUNK = 500
KINDS = ['roadbed', 'sidewalk', 'median', 'park', 'bike', 'buffer', 'shoulder', 'gore', 'deck', 'deckwalk', 'lower', 'fill']
K = {k: i for i, k in enumerate(KINDS)}
CLASS = {'roadbed': 'rb', 'park': 'rb', 'bike': 'rb', 'buffer': 'rb', 'shoulder': 'rb', 'gore': 'rb', 'sidewalk': 'sw', 'median': 'md', 'lower': 'lo', 'fill': 'fill', 'deck': 'dk', 'deckwalk': 'dk'}

def b64(a): return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()

def load(a):
    s2 = np.load(OUT / f's2b_{a}.npz'); s5 = np.load(OUT / f's5_{a}.npz'); s4 = np.load(OUT / f's4_{a}.npz')
    return s2, s5, s4

def chunk_box(a, ix, iz, s2):
    x0, z0 = float(s2['x0']), float(s2['z0']); nz, nx = s2['M'].shape
    bx0, bz0 = max(x0, ix * CHUNK), max(z0, iz * CHUNK); bx1, bz1 = min(x0 + nx, (ix + 1) * CHUNK), min(z0 + nz, (iz + 1) * CHUNK)
    return x0, z0, nx, nz, (bx0, bz0, bx1, bz1)

def do_mask(a, ix, iz, out):
    s2, s5, s4 = load(a); x0, z0, nx, nz, (bx0, bz0, bx1, bz1) = chunk_box(a, ix, iz, s2)
    i0, i1, j0, j1 = int(bx0 - x0), int(bx1 - x0), int(bz0 - z0), int(bz1 - z0)
    m = ((s2['M'] > 0) | s2['deck'])[j0:j1, i0:i1].astype(np.uint8)
    Path(out).write_text(json.dumps({'x0': bx0, 'z0': bz0, 'nx': i1 - i0, 'nz': j1 - j0, 'bits': b64(m)}))
    print(f'mask {a} {ix},{iz}: {i1 - i0} x {j1 - j0} cells, {int(m.sum())} set')

class Field:
    """a height field over the 1 m grid from the cells in sel (smoothed within them, sigma 1 m), filled outward (nearest), bilinear"""
    def __init__(self, H, sel, x0, z0, smooth=True):
        A = np.where(sel, H, np.nan)
        if smooth:
            w = np.isfinite(A).astype(float); v = np.where(w > 0, A, 0.0)
            s = ndimage.gaussian_filter(v, 1.0); ws = ndimage.gaussian_filter(w, 1.0)
            A = np.where(w > 0, s / np.maximum(ws, 1e-9), np.nan)
        self.A = A; self.x0, self.z0 = x0, z0
        bad = ~np.isfinite(A)
        if bad.all(): self.F = None; return
        _, (jj, ii) = ndimage.distance_transform_edt(bad, return_indices=True)
        self.F = A[jj, ii]
    def at(self, x, z):
        F = self.F; nz, nx = F.shape
        u = np.clip(np.asarray(x) - self.x0 - 0.5, 0, nx - 1.0001); v = np.clip(np.asarray(z) - self.z0 - 0.5, 0, nz - 1.0001)
        i = np.floor(u).astype(int); j = np.floor(v).astype(int); fu = u - i; fv = v - j
        return F[j, i] * (1 - fu) * (1 - fv) + F[j, i + 1] * fu * (1 - fv) + F[j + 1, i] * (1 - fu) * fv + F[j + 1, i + 1] * fu * fv

def mpoly(polys):
    out = []
    for rs, _ in polys:
        try:
            p = Polygon(rs[0], rs[1:]).buffer(0)
            if not p.is_empty: out.append(p)
        except Exception: pass
    return unary_union(out) if out else Polygon()

def raster_poly(mask, x0, z0, simp):
    js, is_ = np.nonzero(mask)
    if not len(js): return Polygon()
    return shapely.coverage_union_all(shapely.box(x0 + is_, z0 + js, x0 + is_ + 1, z0 + js + 1)).simplify(simp).buffer(0)

def strips(a, kind):
    L = json.loads((OUT / f's4_{a}_lines.json').read_text()); ps = []
    for k, _, st in L:
        if k != 'strip:' + kind or len(st) < 2: continue
        for p, q in zip(st[:-1], st[1:]):
            quad = Polygon([(p[0], p[1]), (p[2], p[3]), (q[2], q[3]), (q[0], q[1])]).buffer(0)
            if not quad.is_empty: ps.append(quad)
    return unary_union(ps).buffer(0.02).buffer(-0.02) if ps else Polygon()

P01 = lambda g: shapely.set_precision(g, 0.01)
def polys_of(g): return [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon) and not p.is_empty]

def pslg(pieces, extra_lines=()):
    """the pieces' boundaries noded into one planar graph: vertices (n, 2) and segments, long segments split"""
    lines = [p.boundary for p in pieces] + list(extra_lines)
    noded = P01(unary_union(lines))
    V = {}; S = set(); out = []
    def vid(x, y):
        k = (round(x * 100), round(y * 100))
        if k not in V: V[k] = len(out); out.append((k[0] / 100, k[1] / 100))
        return V[k]
    for ln in getattr(noded, 'geoms', [noded]):
        c = list(ln.coords)
        for p, q in zip(c[:-1], c[1:]):
            l = math.hypot(q[0] - p[0], q[1] - p[1]); n = max(1, int(math.ceil(l / SEG_MAX)))
            prev = vid(*p)
            for s in range(1, n + 1):
                t = s / n; cur = vid(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
                if cur != prev: S.add((min(prev, cur), max(prev, cur)))
                prev = cur
    return np.asarray(out, float), np.asarray(sorted(S), int)

def sheet(pieces_by_kind, domain, fields, cells_by_class, rimH=None, rounds=40):
    """one sheet: a constrained triangulation of the domain with every piece's outline fixed, refined until each class's cells
    are within its tolerance. -> X (n, 2), T (m, 3), kind (m,), H (m, 3) the triangles' corner heights by their class"""
    pieces = [p for ps in pieces_by_kind.values() for p in ps]
    V, S = pslg(pieces, [domain.boundary])
    extra = np.zeros((0, 2)); geoms = {k: unary_union(ps) for k, ps in pieces_by_kind.items() if ps}
    prepared = {}
    for k, g in geoms.items():
        if g.is_empty: continue
        shapely.prepare(g); prepared[k] = g
    for rnd in range(rounds):
        t = tr.triangulate({'vertices': np.vstack([V, extra]), 'segments': S}, 'pQ')
        X, T = t['vertices'], t['triangles']
        cx, cz = X[T].mean(1).T
        cx = np.ascontiguousarray(cx); cz = np.ascontiguousarray(cz); inside = shapely.contains_xy(domain, cx, cz); T = T[inside]; cx, cz = cx[inside], cz[inside]
        kind = np.full(len(T), K['fill'], np.uint8)
        for k, g in prepared.items(): kind[shapely.contains_xy(g, cx, cz)] = K[k]
        H = corner_heights(X, T, kind, fields, rimH)
        if rnd == rounds - 1: break
        # the worst cell past tolerance in each triangle, by its class
        tri = Triangulation(X[:, 0], X[:, 1], T); finder = tri.get_trifinder(); new = []
        for cl, (ccx, ccz, ch, tol) in cells_by_class.items():
            if not len(ccx): continue
            q = finder(ccx, ccz); ok = q >= 0; q2 = q[ok]
            same = np.array([CLASS[KINDS[k]] == cl for k in kind[q2]]) if len(q2) else np.zeros(0, bool)
            if not same.any(): continue
            q2 = q2[same]; px, pz, ph = ccx[ok][same], ccz[ok][same], ch[ok][same]
            A = X[T[q2, 0]]; B = X[T[q2, 1]]; Cc = X[T[q2, 2]]
            d = (B[:, 1] - Cc[:, 1]) * (A[:, 0] - Cc[:, 0]) + (Cc[:, 0] - B[:, 0]) * (A[:, 1] - Cc[:, 1]); d = np.where(d == 0, 1e-12, d)
            l1 = ((B[:, 1] - Cc[:, 1]) * (px - Cc[:, 0]) + (Cc[:, 0] - B[:, 0]) * (pz - Cc[:, 1])) / d
            l2 = ((Cc[:, 1] - A[:, 1]) * (px - Cc[:, 0]) + (A[:, 0] - Cc[:, 0]) * (pz - Cc[:, 1])) / d
            hh = l1 * H[q2, 0] + l2 * H[q2, 1] + (1 - l1 - l2) * H[q2, 2]; e = np.abs(hh - ph); bad = e > tol
            if not bad.any(): continue
            qb, eb = q2[bad], e[bad]; o = np.lexsort((-eb, qb)); first = np.r_[True, qb[o][1:] != qb[o][:-1]]
            new.append(np.stack([px[bad][o][first], pz[bad][o][first]], 1))
        if not new: break
        nw = np.round(np.vstack(new) * 100) / 100
        extra = np.unique(np.vstack([extra, nw]), axis=0)
    return X, T, kind, H, rnd + 1

def corner_heights(X, T, kind, fields, rimH):
    H = np.zeros(T.shape, float)
    cls = np.array([CLASS[KINDS[k]] for k in kind]) if len(kind) else np.zeros(0, str)
    for cl in set(cls.tolist()):
        sel = cls == cl; v = T[sel].ravel(); H[sel] = fields[cl].at(X[v, 0], X[v, 1]).reshape(-1, 3)
    if rimH is not None:
        on, h = rimH(X)
        if on.any():
            m = on[T]; H[m] = h[T][m]
    return H

def make_rim(tris):
    """today's rim: the hole's boundary vertices (whole cm) and their heights; a point on a rim edge, interpolated"""
    P = np.asarray(tris, float).reshape(-1, 3, 3)
    key = {}
    for x, y, z in P.reshape(-1, 3): key[(round(x * 100), round(z * 100))] = y
    return key

def do_tin(a, ix, iz, dropped, out):
    t0 = time.time()
    s2, s5, s4 = load(a); x0, z0, nx, nz, (bx0, bz0, bx1, bz1) = chunk_box(a, ix, iz, s2)
    M = s2['M']; deck = s2['deck'] & (M > 0); H = s5['height']; LO = s5['lower']; dem = s2['dem']
    box = sbox(bx0, bz0, bx1, bz1); area = sbox(x0, z0, x0 + nx, z0 + nz)
    D = json.loads(Path(dropped).read_text()); P = np.asarray(D['tris'], float).reshape(-1, 3, 3)
    tri_polys = [Polygon(p[:, [0, 2]]) for p in P]; tri_polys = [p for p in tri_polys if p.area > 1e-6]
    hole = P01(unary_union(tri_polys)).buffer(0)
    rimkey = make_rim(P)
    rim_lines = [r for p in polys_of(hole) for r in [p.exterior, *p.interiors]]
    segs = []
    for r in rim_lines:
        c = np.asarray(r.coords)
        for p, q in zip(c[:-1], c[1:]): segs.append((p[0], p[1], q[0], q[1]))
    segs = np.asarray(segs)
    def rim_y(x, z):
        k = (round(x * 100), round(z * 100))
        if k in rimkey: return rimkey[k]
        return None
    segY = np.array([[rim_y(s[0], s[1]), rim_y(s[2], s[3])] for s in segs], float)
    hb = hole.boundary; shapely.prepare(hb); cache = {}
    def rimH(X):
        on = np.zeros(len(X), bool); h = np.zeros(len(X))
        near = shapely.distance(hb, shapely.points(X)) < 0.02
        for i in np.nonzero(near)[0]:
            x, z = X[i]; ck = (round(x * 100), round(z * 100))
            if ck in cache:
                if cache[ck] is not None: on[i] = True; h[i] = cache[ck]
                continue
            cache[ck] = None
            dx = segs[:, 2] - segs[:, 0]; dz = segs[:, 3] - segs[:, 1]; L2 = np.maximum(dx * dx + dz * dz, 1e-12)
            t = np.clip(((x - segs[:, 0]) * dx + (z - segs[:, 1]) * dz) / L2, 0, 1); d = np.hypot(x - segs[:, 0] - dx * t, z - segs[:, 1] - dz * t)
            k = int(np.argmin(d))
            if d[k] < 0.02 and np.isfinite(segY[k]).all(): on[i] = True; h[i] = segY[k, 0] + (segY[k, 1] - segY[k, 0]) * t[k]; cache[ck] = h[i]
        return on, h
    # the regions, as tin.py
    rb = mpoly(s1_align.load_polys(a, 'roadbed')).intersection(area)
    sw = mpoly(s1_align.load_polys(a, 'sidewalk')).intersection(area).difference(rb)
    md = mpoly(s1_align.load_polys(a, 'median')).intersection(area).difference(rb).difference(sw)
    dk = raster_poly(deck, x0, z0, DECK_XY).intersection(box)
    lo = raster_poly(np.isfinite(LO), x0, z0, DECK_XY)
    gore = raster_poly(s4['gore'], x0, z0, DECK_XY).difference(rb).difference(sw).difference(md)
    st = {k: strips(a, k).intersection(rb) for k in ['park', 'bike', 'buffer', 'shoulder']}
    used = Polygon()
    for k in ['shoulder', 'bike', 'buffer', 'park']: st[k] = Polygon() if st[k].is_empty else st[k].difference(used) if not used.is_empty else st[k]; used = used.union(st[k]) if not st[k].is_empty else used
    cut = dk.difference(lo)
    def diff(a_, b_): return Polygon() if a_.is_empty else a_ if b_.is_empty else a_.buffer(0).difference(b_.buffer(0))
    R = {'lower': lo.intersection(rb), 'gore': diff(gore, cut), **{k: diff(v, cut) for k, v in st.items()},
         'roadbed': diff(rb, cut), 'sidewalk': diff(sw, cut), 'median': diff(md, cut)}
    # one coverage inside the hole: each kind simplified, then less what the kinds before it took
    taken = Polygon(); G = {}
    for k in ['lower', 'gore', 'shoulder', 'bike', 'buffer', 'park', 'roadbed', 'sidewalk', 'median']:
        g = P01(R[k].simplify(XY_TOL).buffer(0).intersection(hole).difference(taken)).buffer(0)
        ps = [p for p in polys_of(g) if p.area > 0.05]
        G[k] = ps; taken = unary_union([taken, *ps])
    Hg = np.where(np.isfinite(LO), LO, H)
    F = {'rb': Field(Hg, (M == 1) & ~deck, x0, z0), 'sw': Field(Hg, (M == 2) & ~deck, x0, z0), 'md': Field(Hg, (M == 3) & ~deck, x0, z0),
         'lo': Field(LO, np.isfinite(LO), x0, z0), 'dk': Field(H, deck & np.isfinite(H), x0, z0), 'fill': Field(dem, np.isfinite(dem), x0, z0, smooth=True)}
    if F['md'].F is None: F['md'] = F['sw']
    JJ, II = np.mgrid[0:nz, 0:nx]; CX = x0 + II + 0.5; CZ = z0 + JJ + 0.5
    def cells(cl, sel, tol, dom):
        A = F[cl].A; ok = sel & np.isfinite(A); ok &= shapely.contains_xy(dom, CX, CZ)
        return CX[ok], CZ[ok], A[ok], tol
    inner = hole.buffer(-0.5)
    cg = {'rb': cells('rb', (M == 1) & ~deck, TOL, inner), 'sw': cells('sw', (M == 2) & ~deck, TOL, inner), 'md': cells('md', (M == 3) & ~deck, TOL, inner),
          'lo': cells('lo', np.isfinite(LO), TOL, inner), 'fill': cells('fill', (M == 0) | (deck & ~np.isfinite(LO)), FILL_TOL, inner)}
    gX, gT, gK, gH, gR = sheet(G, hole, F, cg, rimH)
    print(f'ground sheet: {len(gT)} triangles, {len(gX)} points, {gR} rounds ({time.time() - t0:.1f} s)', flush=True)
    # the deck sheet
    dD = {'deckwalk': [p for p in polys_of(P01(dk.intersection(sw.union(md)).simplify(XY_TOL).buffer(0))) if p.area > 0.05]}
    dD['deck'] = [p for p in polys_of(P01(dk.difference(unary_union(dD['deckwalk']) if dD['deckwalk'] else Polygon()).buffer(0))) if p.area > 0.05]
    dkP = P01(dk).buffer(0)
    dX, dT, dK, dH, dR = sheet(dD, dkP, F, {'dk': cells('dk', deck, TOL, dkP.buffer(-0.5))}) if not dkP.is_empty else (np.zeros((0, 2)), np.zeros((0, 3), int), np.zeros(0, np.uint8), np.zeros((0, 3)), 0)
    print(f'deck sheet: {len(dT)} triangles ({time.time() - t0:.1f} s)', flush=True)
    X0, Z0 = ix * CHUNK, iz * CHUNK
    def pack(X, T, Kd, Hh):
        """split vertices by height (a corner's copies per class), -> x, z (uint16 cm), y (int16 cm), idx, kind"""
        xc = np.round((X[T] - [X0, Z0]) * 100).astype(np.int64); yc = np.round(Hh * 100).astype(np.int64)
        keys = np.stack([xc[..., 0].ravel(), xc[..., 1].ravel(), yc.ravel()], 1)
        uq, inv = np.unique(keys, axis=0, return_inverse=True); inv = inv.ravel().reshape(-1, 3)
        assert uq[:, 0].min() >= 0 and uq[:, 0].max() <= 50000 and uq[:, 1].min() >= 0 and uq[:, 1].max() <= 50000
        return uq, inv, Kd
    gU, gI, _ = pack(gX, gT, gK, gH)
    # faces between classes: each edge two triangles of different classes share, its corners' copies apart in height
    E = {}
    for t in range(len(gT)):
        for e in range(3):
            a0, b0 = gT[t, e], gT[t, (e + 1) % 3]; E.setdefault((min(a0, b0), max(a0, b0)), []).append((t, e))
    faces = []
    for (a0, b0), L in E.items():
        if len(L) != 2: continue
        (t1, e1), (t2, e2) = L
        if CLASS[KINDS[gK[t1]]] == CLASS[KINDS[gK[t2]]]: continue
        def cp(t, e, v): r = e if gT[t, e] == v else (e + 1) % 3; return gI[t, r], gH[t, r]
        (ua, ha), (va, hb) = cp(t1, e1, a0), cp(t1, e1, b0); (ub, ha2), (vb, hb2) = cp(t2, e2, a0), cp(t2, e2, b0)
        if max(abs(ha - ha2), abs(hb - hb2)) < STEP_MIN: continue
        hi1 = ha + hb > ha2 + hb2; tl = t2 if hi1 else t1; el = e2 if hi1 else e1
        o = [r for r in range(3) if gT[tl, r] not in (a0, b0)][0]
        if hi1: faces.append((ua, va, vb, ub, gK[t1], gI[tl, o]))
        else: faces.append((ub, vb, va, ua, gK[t2], gI[tl, o]))
    faces = np.asarray(faces, np.int64).reshape(-1, 6)  # (the high side's u, v, the low side's v, u, the high side's kind, a corner of the low side's triangle: the face looks that way)
    dU, dI, _ = pack(dX, dT, dK, dH) if len(dT) else (np.zeros((0, 3), np.int64), np.zeros((0, 3), np.int64), None)
    # the deck's free edges: flagged 1 (an edge face and a parapet) unless the ground just outside is at the deck's height (a joint)
    dE = {}
    for t in range(len(dT)):
        for e in range(3):
            a0, b0 = dI[t, e], dI[t, (e + 1) % 3]; dE.setdefault((min(a0, b0), max(a0, b0)), []).append((t, a0, b0))
    edges = []
    for (p0, q0), L in dE.items():
        if len(L) != 1: continue
        t, a0, b0 = L[0]; A = dU[a0, :2] / 100 + [X0, Z0]; B = dU[b0, :2] / 100 + [X0, Z0]; c = dU[dI[t]].mean(0)[:2] / 100 + [X0, Z0]
        m = (A + B) / 2; d = B - A; n = np.array([-d[1], d[0]]) / (np.hypot(*d) or 1)
        if np.dot(m - c, n) < 0: n = -n
        y = (dU[a0, 2] + dU[b0, 2]) / 200; flag = 1
        for s in (0.75, 1.5):
            px, pz = m + n * s; i, j = int(px - x0), int(pz - z0)
            if 0 <= i < nx and 0 <= j < nz and M[j, i] > 0 and not deck[j, i] and np.isfinite(Hg[j, i]) and abs(Hg[j, i] - y) < 0.6: flag = 0
        edges.append((a0, b0, flag))
    edges = np.asarray(edges, np.int64).reshape(-1, 3)
    # markings: step 4's lines, clipped to what this chunk's sheets cover, draped
    own, wayid = s4['own'], s4['wayid']
    gTri = Triangulation(gX[:, 0], gX[:, 1], gT) if len(gT) else None; gF = gTri.get_trifinder() if gTri else None
    dTri = Triangulation(dX[:, 0], dX[:, 1], dT) if len(dT) else None; dF = dTri.get_trifinder() if dTri else None
    def drape(Xs, T, Hh, finder, px, pz):
        q = finder(px, pz); out = np.full(len(px), np.nan); ok = q >= 0
        if ok.any():
            A = Xs[T[q[ok], 0]]; B = Xs[T[q[ok], 1]]; Cc = Xs[T[q[ok], 2]]; x, z = px[ok], pz[ok]
            d = (B[:, 1] - Cc[:, 1]) * (A[:, 0] - Cc[:, 0]) + (Cc[:, 0] - B[:, 0]) * (A[:, 1] - Cc[:, 1])
            l1 = ((B[:, 1] - Cc[:, 1]) * (x - Cc[:, 0]) + (Cc[:, 0] - B[:, 0]) * (z - Cc[:, 1])) / d
            l2 = ((Cc[:, 1] - A[:, 1]) * (x - Cc[:, 0]) + (A[:, 0] - Cc[:, 0]) * (z - Cc[:, 1])) / d
            Hq = Hh[q[ok]]; out[ok] = l1 * Hq[:, 0] + l2 * Hq[:, 1] + (1 - l1 - l2) * Hq[:, 2]
        return out
    cover = unary_union([hole, dkP]); pv = []; pc = []; pi = []
    LINES = json.loads((OUT / f's4_{a}_lines.json').read_text()); nstrip = 0
    for k, way, pts in LINES:
        if k not in ('lane', 'centre', 'edge') or len(pts) < 2: continue
        g = LineString(pts).intersection(cover)
        for ln in getattr(g, 'geoms', [g]):
            if ln.is_empty or ln.geom_type != 'LineString' or ln.length < 0.5: continue
            Ltot = ln.length; n = max(1, int(math.ceil(Ltot / 2.0))); ss = np.linspace(0, Ltot, n + 1)
            if k == 'lane':  # dashed: 3 m painted in every 12 m
                segsS = [(s, min(s + 3.0, Ltot)) for s in np.arange(0.0, Ltot, 12.0)]
            else: segsS = [(0.0, Ltot)]
            offs = [(-0.1, 0.1), (0.1, 0.1)] if k == 'centre' else [(0.0, 0.15 if k == 'edge' else 0.12)]
            col = 1 if k == 'centre' else 0
            for s0, s1 in segsS:
                if s1 - s0 < 0.3: continue
                sv = np.unique(np.r_[s0, ss[(ss > s0) & (ss < s1)], s1])
                P2 = np.array([ln.interpolate(s).coords[0] for s in sv]); dd = np.gradient(P2, axis=0); nn = np.stack([-dd[:, 1], dd[:, 0]], 1); nn /= np.maximum(np.hypot(*nn.T), 1e-9)[:, None]
                for off, wdt in offs:
                    Lp = P2 + nn * (off - wdt / 2); Rp = P2 + nn * (off + wdt / 2); both = np.vstack([Lp, Rp])
                    # its sheet: the deck where the deck is over it (the street under it where that's this way's level)
                    hg = drape(gX, gT, gH, gF, both[:, 0], both[:, 1]) if gF else np.full(len(both), np.nan)
                    hd = drape(dX, dT, dH, dF, both[:, 0], both[:, 1]) if dF else np.full(len(both), np.nan)
                    mx, mz = P2[len(P2) // 2]; i, j = int(mx - x0), int(mz - z0); onDeck = np.isfinite(hd).mean() > 0.5
                    if onDeck and 0 <= i < nx and 0 <= j < nz and np.isfinite(LO[j, i]) and own[j, i] >= 0 and wayid[own[j, i]] != way: onDeck = False
                    hy = np.where(np.isfinite(hd), hd, hg) if onDeck else hg
                    if not np.isfinite(hy).all(): continue
                    o = len(pv); m = len(P2)
                    for q in range(2 * m): pv.append((both[q, 0], both[q, 1], hy[q] + 0.03)); pc.append(col)
                    for q in range(m - 1): pi += [(o + q, o + m + q, o + m + q + 1), (o + q, o + m + q + 1, o + q + 1)]
                    nstrip += 1
    pv = np.asarray(pv, float).reshape(-1, 3); pi = np.asarray(pi, np.int64).reshape(-1, 3)
    pxz = np.round((pv[:, :2] - [X0, Z0]) * 100).astype(np.int64); py = np.round(pv[:, 2] * 100).astype(np.int64)
    res = {'v': 1, 'ix': ix, 'iz': iz, 'kinds': KINDS, 'tol': TOL,
           'g': {'x': b64(gU[:, 0].astype('<u2')), 'z': b64(gU[:, 1].astype('<u2')), 'y': b64(gU[:, 2].astype('<i2')), 'idx': b64(gI.ravel().astype('<u4')), 'kind': b64(gK.astype('u1')),
                 'faces': b64(faces.ravel().astype('<u4'))},
           'd': {'x': b64(dU[:, 0].astype('<u2')), 'z': b64(dU[:, 1].astype('<u2')), 'y': b64(dU[:, 2].astype('<i2')), 'idx': b64(dI.ravel().astype('<u4')), 'kind': b64(dK.astype('u1')),
                 'edges': b64(edges.ravel().astype('<u4'))},
           'p': {'x': b64(pxz[:, 0].astype('<u2')), 'z': b64(pxz[:, 1].astype('<u2')), 'y': b64(py.astype('<i2')), 'idx': b64(pi.ravel().astype('<u4')), 'col': b64(np.asarray(pc, 'u1'))},
           'stats': {'groundTris': int(len(gT)), 'groundVerts': int(len(gU)), 'faces': int(len(faces)), 'deckTris': int(len(dT)), 'deckVerts': int(len(dU)), 'deckEdges': int(len(edges)), 'deckFree': int(edges[:, 2].sum()) if len(edges) else 0,
                     'paintTris': int(len(pi)), 'strips': nstrip, 'byKind': {KINDS[k]: int((gK == k).sum() + (dK == k).sum()) for k in range(len(KINDS))}, 'holeM2': round(hole.area), 'rounds': [gR, dR], 'sec': round(time.time() - t0, 1)}}
    Path(out).write_text(json.dumps(res)); print(json.dumps(res['stats']))

if __name__ == '__main__':
    mode, a, ix, iz = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    if mode == 'mask': do_mask(a, ix, iz, sys.argv[5])
    else: do_tin(a, ix, iz, sys.argv[5], sys.argv[6])
