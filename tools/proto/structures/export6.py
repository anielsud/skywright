"""Stage 6 into stage 8's export (tools/proto/stage8/tile_tin.py, when S6_DIR names structures.py's output): what the
whole-chunk ground sheet needs from the structures, and each chunk's deck sheet.

  Stage6(dir)            the built structures (footprints, top fields, tie and edge samples) and the wall pieces
  .under                 the decks' footprints: the ground there is the checked ground (hidden ground), not NOAA's deck
  .replaces(deck)        today's deck run (prep.mjs) lies on a built structure: it is replaced (not kept, not tied)
  .lo, .lo_cells(G)      the walls' low-side bands: a height class of its own (the lower ground: a rail bed, a cut floor)
  .slope_cells(G)        cells within SLOPE m of a wall (the DEM's blur of the wall): not data for either side's heights
  .wall_dist(G)          per cell, the distance to the nearest wall piece (the low band's blend into the ground past it)
  .deck_sheet(...)       a chunk's deck sheet: the footprint's piece in the chunk, its outline on the ground sheet's own
                         vertices (a tie takes the ground's height there: no step), refined to TOL against the top field;
                         kinds from the city's roadbed / median (else sidewalk); edges (a, b, 1 an edge face and parapet,
                         0 a tie or a chunk line); and the chunk's index mask `sh` (today's decks hidden there: roads.js)
"""
import json, math, base64
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Polygon, LineString, Point, box as sbox
from shapely.ops import unary_union
import triangle as tr
from matplotlib.tri import Triangulation
from scipy import ndimage

SLOPE, BAND, TOL, HIDE, TIE_MAX, KERB = 2.0, 5.0, 0.05, 0.25, 0.75, 0.12  # (KERB: tile_tin.py's, the walk over the roadbed)
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def polys(g): return [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon) and not p.is_empty]


class Top:
    """a structure's top field (global coords; NaN outside)"""
    def __init__(self, A, x0, z0):
        self.A = A.astype(float); self.x0, self.z0 = x0, z0
        bad = ~np.isfinite(self.A)
        if bad.any() and not bad.all(): _, (jj, ii) = ndimage.distance_transform_edt(bad, return_indices=True); self.F = self.A[jj, ii]
        else: self.F = np.nan_to_num(self.A)
    def at(self, x, z):
        F = self.F; nz, nx = F.shape; u = np.clip(np.asarray(x, float) - self.x0 - 0.5, 0, nx - 1.0001); v = np.clip(np.asarray(z, float) - self.z0 - 0.5, 0, nz - 1.0001)
        i = np.floor(u).astype(int); j = np.floor(v).astype(int); fu = u - i; fv = v - j
        return F[j, i] * (1 - fu) * (1 - fv) + F[j, i + 1] * fu * (1 - fv) + F[j + 1, i] * (1 - fu) * fv + F[j + 1, i + 1] * fu * fv


class Stage6:
    def __init__(self, d):
        d = Path(d); self.rec = json.load(open(d / 'structures.json')); N = np.load(d / 'structures.npz')
        x0, z0 = float(N['x0']), float(N['z0']); self.S = []
        for sid in N['ids']:
            sid = str(sid); i0, j0 = N[f'{sid}.i0j0']; fp = shapely.from_wkb(N[f'{sid}.fp'].tobytes())
            self.S.append(dict(id=sid, fp=fp, top=Top(N[f'{sid}.top'], x0 + i0, z0 + j0), tie=N[f'{sid}.tie'][:, :2], edge=N[f'{sid}.edge'][:, :2], tie_n=N[f'{sid}.tie'], data=N[f'{sid}.data']))
        self.under = unary_union([s['fp'] for s in self.S]) if self.S else Polygon(); shapely.prepare(self.under)
        self.fix = N['ground_fix'] if 'ground_fix' in N.files else None
        W = N['walls']; self.walls = W[W[:, 4] != 0]
        bands = []
        for x0_, z0_, x1_, z1_, side, top, bot, srcc in self.walls:
            ln = LineString([(x0_, z0_), (x1_, z1_)])
            if ln.length < 0.3: continue
            bands.append(ln.buffer(BAND * side, single_sided=True, cap_style=2))
        self.lo = unary_union(bands).buffer(0.05).buffer(-0.05) if bands else Polygon()
        self.lo = shapely.set_precision(self.lo.simplify(0.25).buffer(0), 0.01); shapely.prepare(self.lo)
        self.replaced = []
        self.lines = unary_union([LineString([(a, b), (c, e)]) for a, b, c, e, *_ in self.walls]) if len(self.walls) else LineString()

    def replaces(self, d):
        """today's deck run d (prep.mjs) touches a built deck: replaced (its stretch off the footprint is the measured ground's
        road); remembered for the index mask (roads.js hides today's deck there)"""
        ln = LineString(d['pts']) if len(d['pts']) >= 2 else None
        r = ln is not None and d['off'] == 'deck' and ln.intersects(self.under.buffer(1.0))
        if r: self.replaced.append(ln)
        return r

    def top_at(self, x, z):
        """the deck top over (x, z), NaN where no built deck"""
        x = np.asarray(x, float); z = np.asarray(z, float); out = np.full(x.shape, np.nan)
        for s in self.S:
            m = shapely.contains_xy(s['fp'].buffer(0.05), x, z)
            if m.any(): out[m] = s['top'].at(x[m], z[m])
        return out

    def _raster_lines(self, G):
        x0, z0 = G['x0'], G['z0']; nz, nx = G['X'].shape; M = np.zeros((nz, nx), bool)
        for a, b, c, e, *_ in self.walls:
            l = math.hypot(c - a, e - b); n = max(2, int(l / 0.25) + 1); t = np.linspace(0, 1, n)
            i = np.floor(a + (c - a) * t - x0).astype(int); j = np.floor(b + (e - b) * t - z0).astype(int); ok = (i >= 0) & (j >= 0) & (i < nx) & (j < nz); M[j[ok], i[ok]] = True
        return M

    def wall_dist(self, G):
        if not hasattr(self, '_wd'): M = self._raster_lines(G); self._wd = ndimage.distance_transform_edt(~M) if M.any() else np.full(M.shape, 1e9)
        return self._wd

    def lo_cells(self, G): return shapely.contains_xy(self.lo, G['X'], G['Z']) if not self.lo.is_empty else np.zeros(G['X'].shape, bool)

    def slope_cells(self, G): return self.wall_dist(G) < SLOPE

    def outlines(self, dom, step=2.0):
        """the footprints' and the low bands' outlines in a chunk, densified (the ground sheet's PSLG lines: their vertices
        are where the deck sheet meets the ground)"""
        out = []
        for g in (self.under, self.lo):  # (their own corners; the decks' ties densified: there the deck sheet takes the ground's vertices)
            if g.is_empty: continue
            q = g.intersection(dom)
            for p in polys(q):
                for ring in [p.exterior] + list(p.interiors): out.append(LineString(ring.coords))
        tp = np.vstack([s['tie'] for s in self.S if len(s['tie'])]) if any(len(s['tie']) for s in self.S) else np.zeros((0, 2))
        if len(tp):
            near = unary_union(shapely.points(tp).tolist()).buffer(1.2); bd = self.under.boundary.intersection(dom).intersection(near)
            for ln in getattr(bd, 'geoms', [bd]):
                if ln.geom_type == 'LineString' and ln.length > 0.05: out.append(shapely.segmentize(ln, step))
        return out

    # ---------------- a chunk's deck sheet ----------------
    def deck_sheet(self, ix, iz, X, T, H, cls, kind, h_cls, rbkinds, CH=500):
        """X (nv, 2), T (nt, 3), H (nt, 3) per corner, cls/kind per triangle: the chunk's ground sheet as built; h_cls(cl, x, z)
        its class heights; rbkinds: {'roadbed': poly, 'median': poly} the city's (levels ignored) -> (d, sh, stats) or None"""
        X0, Z0 = ix * CH, iz * CH; dom = sbox(X0, Z0, X0 + CH, Z0 + CH); pieces = [p for p in polys(self.under.intersection(dom)) if p.area > 1.0]
        if not pieces: return None
        cx, cz = X[T].mean(1).T; inside = shapely.contains_xy(self.under, cx, cz)
        # the ground's height at each of its vertices on the outside of the footprint (the class of an outside triangle)
        gh = {}; ge = {}  # (the outside triangles' heights at a vertex: those along the outline's edges first)
        for t in np.nonzero(~inside)[0]:
            for r in range(3):
                gh.setdefault(int(T[t, r]), set()).add(round(float(H[t, r]), 4))
                a_, b_ = int(T[t, r]), int(T[t, (r + 1) % 3]); ge.setdefault((min(a_, b_), max(a_, b_)), []).append({a_: float(H[t, r]), b_: float(H[t, (r + 1) % 3])})
        gall = {}  # (every ground triangle along an edge, with its third corner: which side of the edge it lies)
        for t in range(len(T)):
            for r in range(3):
                a_, b_ = int(T[t, r]), int(T[t, (r + 1) % 3]); gall.setdefault((min(a_, b_), max(a_, b_)), []).append({a_: float(H[t, r]), b_: float(H[t, (r + 1) % 3]), 'o': X[int(T[t, (r + 2) % 3])], 'ho': float(H[t, (r + 2) % 3])})
        V, S, onb = [], [], []
        def vid(p):
            k = (round(p[0] * 100), round(p[1] * 100))
            if k not in vmap: vmap[k] = len(V); V.append((k[0] / 100, k[1] / 100))
            return vmap[k]
        vmap = {}
        bnd = unary_union([p.boundary for p in pieces]); shapely.prepare(bnd)
        onv = np.nonzero(shapely.dwithin(shapely.points(X), bnd, 0.012))[0]
        for p in pieces:
            for ring in [p.exterior] + list(p.interiors):
                rl = LineString(ring.coords); L = rl.length
                # the ground's vertices on this ring, in order along it (the ring's own corners, if the ground lacks one, too)
                cand = [(rl.project(Point(X[v])), tuple(X[v]), int(v)) for v in onv if rl.distance(Point(X[v])) < 0.012]
                cand.sort(); seq = []
                for s_, xy, v in cand:
                    if seq and abs(s_ - seq[-1][0]) < 0.02: continue
                    seq.append((s_, xy, v))
                if len(seq) < 3:
                    seq = [(rl.project(Point(c)), c, -1) for c in shapely.segmentize(rl, 2.0).coords[:-1]]
                ids = [vid(xy) for _, xy, _ in seq]; gv = {vid(xy): v for _, xy, v in seq}
                for a, b in zip(ids, ids[1:] + ids[:1]):
                    if a != b: S.append((min(a, b), max(a, b)))
                for i_ in ids: onb.append((i_, gv.get(i_, -1)))
        nb = len(V); gvert = dict(onb); gvert_inv = {g_: i_ for i_, g_ in onb if g_ >= 0}
        # inner kind outlines (inside the footprint, clear of its outline) and the refinement
        inner = []
        for g in rbkinds.values():
            q = g.intersection(unary_union(pieces).buffer(-0.4))
            for p in polys(q):
                for ring in [p.exterior] + list(p.interiors):
                    c = list(shapely.segmentize(LineString(ring.coords).simplify(0.2), 4.0).coords)
                    ids = [vid(xy) for xy in c[:-1]]
                    for a, b in zip(ids, ids[1:] + ids[:1]):
                        if a != b: S.append((min(a, b), max(a, b)))
        V = np.asarray(V, float); S = np.asarray(sorted(set(S)), np.int32)
        # (crossing segments: the later dropped, as tile_tin)
        for _ in range(4):
            Ls = shapely.linestrings(np.stack([V[S[:, 0]], V[S[:, 1]]], 1)); a, b = shapely.STRtree(Ls).query(Ls, predicate='crosses')
            bad = sorted({max(i, j) for i, j in zip(a, b) if i != j and max(i, j) >= 0 and not (S[max(i, j), 0] < nb and S[max(i, j), 1] < nb)})
            if not bad: break
            S = np.delete(S, bad, axis=0)
        fpu = unary_union(pieces); shapely.prepare(fpu)
        gx, gz = np.meshgrid(np.arange(X0 + 0.5, X0 + CH, 1.0), np.arange(Z0 + 0.5, Z0 + CH, 1.0)); cm = shapely.contains_xy(fpu.buffer(-0.3), gx, gz)
        qx, qz = gx[cm], gz[cm]; qh = self.top_at(qx, qz)
        tie_pts = np.vstack([s['tie'] for s in self.S if len(s['tie'])]) if any(len(s['tie']) for s in self.S) else np.zeros((0, 2))
        edge_pts = np.vstack([s['edge'] for s in self.S if len(s['edge'])]) if any(len(s['edge']) for s in self.S) else np.zeros((0, 2))
        def is_tie(x, z):
            dt = np.min(np.hypot(tie_pts[:, 0] - x, tie_pts[:, 1] - z)) if len(tie_pts) else 1e9; de = np.min(np.hypot(edge_pts[:, 0] - x, edge_pts[:, 1] - z)) if len(edge_pts) else 1e9
            return dt <= de and dt < 1.6
        on_line = lambda x, z: abs(x - X0) < 1e-3 or abs(x - X0 - CH) < 1e-3 or abs(z - Z0) < 1e-3 or abs(z - Z0 - CH) < 1e-3
        btie = np.zeros(nb, bool); bh = np.full(nb, np.nan)
        for i_ in range(nb):
            x, z = V[i_]
            if on_line(x, z): continue
            if is_tie(x, z):
                gvx = gvert.get(i_, -1)
                if gvx >= 0 and gvx in gh:  # (of the ground's heights there (a class each), the one the deck meets: nearest its top, within the tie tolerance)
                    tv = float(self.top_at([x], [z])[0]); along = [e_[gvx] for (u_, w_), L_ in ge.items() if gvx in (u_, w_) and (gvert_inv.get(w_ if u_ == gvx else u_) is not None) for e_ in L_]
                    hs = sorted(along or gh[gvx], key=lambda h: abs(h - tv))
                    if abs(hs[0] - tv) <= TIE_MAX: btie[i_] = True; bh[i_] = hs[0]
        extra = np.zeros((0, 2))
        for rnd in range(30):
            t = tr.triangulate({'vertices': np.vstack([V, extra]), 'segments': S}, 'pQ'); P, Tt = t['vertices'], t['triangles']
            c2 = P[Tt].mean(1); ok = shapely.contains_xy(fpu, c2[:, 0], c2[:, 1]); Tt = Tt[ok]
            Y = self.top_at(P[:, 0], P[:, 1]); Y[:nb][btie] = bh[btie]
            if not len(qx) or rnd == 29: break
            f = Triangulation(P[:, 0], P[:, 1], Tt).get_trifinder(); q = f(qx, qz); okq = q >= 0
            A_, B_, C_ = P[Tt[q[okq], 0]], P[Tt[q[okq], 1]], P[Tt[q[okq], 2]]; xq, zq, hq = qx[okq], qz[okq], qh[okq]
            d = (B_[:, 1] - C_[:, 1]) * (A_[:, 0] - C_[:, 0]) + (C_[:, 0] - B_[:, 0]) * (A_[:, 1] - C_[:, 1]); d = np.where(d == 0, 1e-12, d)
            l1 = ((B_[:, 1] - C_[:, 1]) * (xq - C_[:, 0]) + (C_[:, 0] - B_[:, 0]) * (zq - C_[:, 1])) / d; l2 = ((C_[:, 1] - A_[:, 1]) * (xq - C_[:, 0]) + (A_[:, 0] - C_[:, 0]) * (zq - C_[:, 1])) / d
            tq = q[okq]; e = np.abs(l1 * Y[Tt[tq, 0]] + l2 * Y[Tt[tq, 1]] + (1 - l1 - l2) * Y[Tt[tq, 2]] - hq); bad = e > TOL
            if not bad.any(): break
            o = np.lexsort((-e[bad], tq[bad])); first = np.r_[True, tq[bad][o][1:] != tq[bad][o][:-1]]
            extra = np.unique(np.vstack([extra, np.round(np.stack([xq[bad][o][first], zq[bad][o][first]], 1) * 100) / 100]), axis=0)
        # kinds: the city's roadbed (and median) on the deck, else a walk
        c2 = P[Tt].mean(1); KI = {'roadbed': 0, 'sidewalk': 1, 'median': 2}; kd = np.full(len(Tt), KI['sidewalk'], np.uint8)
        for k, g in rbkinds.items():
            if not g.is_empty: kd[shapely.contains_xy(g, c2[:, 0], c2[:, 1])] = KI[k]
        # outline edges: an edge face and parapet where not a tie and not a chunk line
        E = {}
        for t_ in range(len(Tt)):
            for r in range(3): a0, b0 = int(Tt[t_, r]), int(Tt[t_, (r + 1) % 3]); E.setdefault((min(a0, b0), max(a0, b0)), []).append((a0, b0, int(Tt[t_, (r + 2) % 3])))
        edges = []
        for (a0, b0), L in E.items():
            if len(L) != 1: continue
            a1, b1, o1 = L[0]; xa, za = P[a1]; xb, zb = P[b1]
            line = (on_line(xa, za) and on_line(xb, zb) and (abs(xa - xb) < 1e-3 or abs(za - zb) < 1e-3))
            tie = a1 < nb and b1 < nb and btie[a1] and btie[b1]
            if tie:  # (and the ground across this edge is the one the deck meets: else the edge is over a drop, an edge face)
                ga, gb = gvert.get(a1, -1), gvert.get(b1, -1); L2 = gall.get((min(ga, gb), max(ga, gb)), [])
                side = lambda q: (xb - xa) * (q[1] - za) - (zb - za) * (q[0] - xa); sd = side(P[o1])
                across = [e_ for e_ in L2 if side(e_['o']) * sd < 0]  # (the ground triangle on the far side of the edge from the deck)
                def flat(e_):  # (the ground 5 cm out from the edge's middle is the edge's own height: not a sliver falling away)
                    l_ = math.hypot(xb - xa, zb - za) or 1; ox, oz = (e_['o'][0] - (xa + xb) / 2), (e_['o'][1] - (za + zb) / 2); dist = abs(side(e_['o'])) / l_
                    return dist <= 0 or abs((e_['ho'] - (bh[a1] + bh[b1]) / 2) * min(1.0, 0.05 / dist)) < 0.05
                tie = bool(across) and all(abs(e_[ga] - bh[a1]) < 0.02 and abs(e_[gb] - bh[b1]) < 0.02 and flat(e_) for e_ in across)
            edges.append((a1, b1, 0 if (line or tie) else 1))
        # kerbs, as on the ground (tile_tin.py's height classes): a walk triangle's corners lifted to KERB over the deck's roadbed, a corner
        # where a tie meets the ground the ground's own height of the walk's class there (its sidewalk, already KERB up: no
        # step); the vertices split by height, and a kerb face (faces: a, b of the higher side, b, a of the lower, kind, a
        # corner of the lower side's triangle, as g.faces) where a walk triangle meets a roadbed one
        walk = kd != KI['roadbed']; Hc_ = Y[Tt].copy()
        tops = self.top_at(P[:, 0], P[:, 1])
        # (the walk's height: KERB over the deck's roadbed nearest it (within 8 m), and never under the deck's own top there:
        # the scan's top already carries what it saw of the kerb)
        rbg = rbkinds.get('roadbed', Polygon()).intersection(self.under) if 'roadbed' in rbkinds else Polygon();  # (the whole set's decks: a chunk line's corner the same either side)
        wv = np.unique(Tt[walk].ravel()); lift = np.zeros(len(P))
        if not rbg.is_empty and len(wv):
            sl = shapely.shortest_line(shapely.points(P[wv]), rbg); Q = np.asarray([np.asarray(l.coords)[-1] for l in sl]); dd = shapely.length(sl)
            ref = self.top_at(Q[:, 0], Q[:, 1]); lift[wv] = np.where(dd < 8, np.maximum(0.0, ref + KERB - tops[wv]), 0.0)
        for t_ in np.nonzero(walk)[0]:
            for r in range(3):
                v = int(Tt[t_, r])
                if v < nb and btie[v]:
                    gvx = gvert.get(v, -1); want = tops[v] + lift[v]
                    hs = min(gh[gvx], key=lambda h: abs(h - want)) if gvx in gh else None
                    if hs is not None and abs(hs - want) <= TIE_MAX: Hc_[t_, r] = hs
                else: Hc_[t_, r] = Y[v] + lift[v]
        key = np.stack([Tt.ravel(), np.round(Hc_.ravel() * 100).astype(np.int64)], 1); U_, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
        Tu = inv.reshape(-1, 3); Pu = P[U_[:, 0]]; Yu = U_[:, 1] / 100.0
        cid = {}  # (a triangle's copy of its corner v)
        for t_ in range(len(Tt)):
            for r in range(3): cid[(t_, int(Tt[t_, r]))] = int(Tu[t_, r])
        E2 = {}
        for t_ in range(len(Tt)):
            for r in range(3): a0, b0 = int(Tt[t_, r]), int(Tt[t_, (r + 1) % 3]); E2.setdefault((min(a0, b0), max(a0, b0)), []).append(t_)
        Eu = []
        for a1, b1, f in edges:
            t_ = E2[(min(a1, b1), max(a1, b1))][0]; Eu.append((cid[(t_, a1)], cid[(t_, b1)], f))
        Eu = np.asarray(Eu, np.int64).reshape(-1, 3); faces = []
        for (a0, b0), ts in E2.items():
            if len(ts) != 2 or walk[ts[0]] == walk[ts[1]]: continue
            tw, tr_ = (ts[0], ts[1]) if walk[ts[0]] else (ts[1], ts[0])
            ha, hb, la, lb = cid[(tw, a0)], cid[(tw, b0)], cid[(tr_, a0)], cid[(tr_, b0)]
            if max(Yu[ha] - Yu[la], Yu[hb] - Yu[lb]) < 0.01: continue
            o = [int(v) for v in Tt[tr_] if v not in (a0, b0)][0]
            faces.append((ha, hb, lb, la, KI['sidewalk'], cid[(tr_, o)]))
        faces = np.asarray(faces, np.int64).reshape(-1, 6)
        xc = np.round((Pu[:, 0] - X0) * 100).astype(np.int64); zc = np.round((Pu[:, 1] - Z0) * 100).astype(np.int64); yc = np.round(Yu * 100).astype(np.int64)
        d = {'x': b64(xc.astype('<u2')), 'z': b64(zc.astype('<u2')), 'y': b64(yc.astype('<i2')), 'idx': b64(Tu.ravel().astype('<u4')), 'kind': b64(kd), 'edges': b64(Eu.ravel().astype('<u4')), 'faces': b64(faces.ravel().astype('<u4'))}
        # the index mask: today's decks hidden over the footprints (+3 m), 1 m cells, packed low bit first
        mk = unary_union(pieces + [l.buffer(0.1) for l in self.replaced]).buffer(3.0).intersection(dom)
        if mk.is_empty: mk = unary_union(pieces).buffer(3.0).intersection(dom)
        bx0, bz0, bx1, bz1 = [int(math.floor(v)) for v in mk.bounds[:2]] + [int(math.ceil(v)) for v in mk.bounds[2:]]
        mx, mz = np.meshgrid(np.arange(bx0, bx1) + 0.5, np.arange(bz0, bz1) + 0.5); bits = shapely.contains_xy(mk, mx, mz).ravel()
        sh = {'x0': bx0, 'z0': bz0, 'nx': bx1 - bx0, 'nz': bz1 - bz0, 'bits': base64.b64encode(np.packbits(bits.astype(np.uint8), bitorder='little').tobytes()).decode()}
        hid = inside.copy()
        tops = self.top_at(cx[inside], cz[inside]); hid[inside] = H[inside].max(1) > tops - HIDE
        st = dict(deck_tris=int(len(Tu)), deck_verts=int(len(Pu)), kerb_faces=int(len(faces)), tie_vertices=int(btie.sum()), outline_vertices=nb, edges_parapet=int((Eu[:, 2] == 1).sum()), rounds=rnd + 1, ground_hidden_under=int(hid.sum()))
        return d, sh, hid, st
