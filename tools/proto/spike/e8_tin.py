#!/usr/bin/env python3
"""Spike, stage 8 (game export), area B: one layout chunk's ground sheet from the spike's stage 5 and 7 products, in the
format tools/bake/surfaceTin.mjs packs and src/layout/surface.js draws (the #638 step 8 prototype's tin.json). Same CLI as
tools/proto/surface/s8_tin.py, so surfaceTin.mjs runs it with SKY_S8_SCRIPT=this file:

  e8_tin.py mask B IX IZ OUT.json            the hole: 1 m cells of the chunk in a city polygon (roadbed, sidewalk, median), not a bridge
  e8_tin.py tin B IX IZ DROPPED.json OUT.json the ground sheet filling today's cut triangles exactly (rim = today's points and heights),
                                              kinds from the polygons, heights the stage 5 fields, kerb faces, stage 7 paint draped
No deck sheet: bridges stay today's (stage 5 left them out of the hole). Reuses s8_tin.py's triangulation and refinement.
"""
import sys, json, math, time
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'surface'))
import common as C
import s8_tin as S8
import shapely
from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union
from matplotlib.tri import Triangulation

TOL, FILL_TOL = 0.10, 0.15   # m: the brief's ~10 cm
S8.XY_TOL = 0.25
CHUNK = 500
OUT = C.OUT

def g5(a): return np.load(OUT / f'spike_{a}_g5.npz')

_pslg = S8.pslg
def pslg_fixed(pieces, extra_lines=()):
    """s8_tin.py's PSLG made valid for Triangle: the kinds' separately simplified outlines run within cm of each other and of
    the hole's rim (today's triangles), and after the 1 cm snap they cross (77 pairs) or graze vertices (265) in -12,-5.
    A vertex within 3 mm of a segment splits it; of two crossing segments the later one (a kind's, not the rim's) is dropped."""
    V, S = _pslg(pieces, extra_lines)
    for _ in range(4):
        L = shapely.linestrings(np.stack([V[S[:, 0]], V[S[:, 1]]], 1)); tree = shapely.STRtree(L)
        a, b = tree.query(shapely.points(V), predicate='dwithin', distance=0.003)
        split = {}
        for v, s in zip(a, b):
            if v not in S[s]: split.setdefault(s, []).append(v)
        if split:
            out = [tuple(S[s]) for s in range(len(S)) if s not in split]
            for s, vs in split.items():
                p, q = V[S[s, 0]], V[S[s, 1]]; d = q - p; t = sorted(vs, key=lambda v: float((V[v] - p) @ d)); ch = [S[s, 0], *t, S[s, 1]]
                out += [(min(u, w), max(u, w)) for u, w in zip(ch[:-1], ch[1:]) if u != w]
            S = np.asarray(sorted(set(out)), int); continue
        a, b = tree.query(L, predicate='intersects'); drop = set()
        for i, j in zip(a, b):
            if i < j and len({*S[i], *S[j]}) == 4 and i not in drop: drop.add(j)
        if not drop: break
        S = np.asarray([S[s] for s in range(len(S)) if s not in drop], int)
    return V, S
S8.pslg = pslg_fixed

def box_of(G, ix, iz):
    x0, z0 = float(G['x0']), float(G['z0']); nz, nx = G['M'].shape
    return x0, z0, nx, nz, (max(x0, ix * CHUNK), max(z0, iz * CHUNK), min(x0 + nx, (ix + 1) * CHUNK), min(z0 + nz, (iz + 1) * CHUNK))

def do_mask(a, ix, iz, out):
    G = g5(a); x0, z0, nx, nz, (bx0, bz0, bx1, bz1) = box_of(G, ix, iz)
    i0, i1, j0, j1 = int(bx0 - x0), int(bx1 - x0), int(bz0 - z0), int(bz1 - z0)
    m = ((G['M'] > 0) & ~G['bridge'])[j0:j1, i0:i1].astype(np.uint8)
    Path(out).write_text(json.dumps({'x0': bx0, 'z0': bz0, 'nx': i1 - i0, 'nz': j1 - j0, 'bits': S8.b64(m)}))
    print(f'mask {a} {ix},{iz}: {i1 - i0} x {j1 - j0} cells, {int(m.sum())} set')

def do_tin(a, ix, iz, dropped, out):
    t0 = time.time(); G = g5(a); x0, z0, nx, nz, _ = box_of(G, ix, iz); M = G['M']; dem = G['dem'].astype(float)
    PJ = json.loads((OUT / f'spike_{a}_g5_polys.json').read_text()); RB, SW, MD = (shapely.from_wkt(PJ[k]) for k in ('roadbed', 'sidewalk', 'median'))
    D = json.loads(Path(dropped).read_text()); P = np.asarray(D['tris'], float).reshape(-1, 3, 3)
    hole = S8.P01(unary_union([q for q in (Polygon(p[:, [0, 2]]) for p in P) if q.area > 1e-6])).buffer(0)
    rimkey = S8.make_rim(P)
    segs = np.asarray([(p[0], p[1], q[0], q[1]) for r in [r for pp in S8.polys_of(hole) for r in [pp.exterior, *pp.interiors]] for p, q in zip(np.asarray(r.coords)[:-1], np.asarray(r.coords)[1:])])
    segY = np.array([[rimkey.get((round(s[0] * 100), round(s[1] * 100)), np.nan), rimkey.get((round(s[2] * 100), round(s[3] * 100)), np.nan)] for s in segs], float)
    hb = hole.boundary; shapely.prepare(hb); cache = {}
    def rimH(X):  # (as s8_tin.py: a vertex on the hole's rim takes today's height there)
        on = np.zeros(len(X), bool); h = np.zeros(len(X)); near = shapely.distance(hb, shapely.points(X)) < 0.02
        dx = segs[:, 2] - segs[:, 0]; dz = segs[:, 3] - segs[:, 1]; L2 = np.maximum(dx * dx + dz * dz, 1e-12)
        for i in np.nonzero(near)[0]:
            x, z = X[i]; ck = (round(x * 100), round(z * 100))
            if ck not in cache:
                cache[ck] = None; t = np.clip(((x - segs[:, 0]) * dx + (z - segs[:, 1]) * dz) / L2, 0, 1); d = np.hypot(x - segs[:, 0] - dx * t, z - segs[:, 1] - dz * t); k = int(np.argmin(d))
                if d[k] < 0.02 and np.isfinite(segY[k]).all(): cache[ck] = segY[k, 0] + (segY[k, 1] - segY[k, 0]) * t[k]
            if cache[ck] is not None: on[i] = True; h[i] = cache[ck]
        return on, h
    taken = Polygon(); Gk = {}
    for k, R in (('median', MD), ('roadbed', RB), ('sidewalk', SW)):
        g = S8.P01(R.simplify(S8.XY_TOL).buffer(0).intersection(hole).difference(taken)).buffer(0) if not R.is_empty else Polygon()
        Gk[k] = [p for p in S8.polys_of(g) if p.area > 0.05]; taken = unary_union([taken, *Gk[k]])
    F = {'rb': S8.Field(G['rb'], M == 1, x0, z0, smooth=False), 'sw': S8.Field(G['sw'], M == 2, x0, z0, smooth=False), 'md': S8.Field(G['md'], M == 3, x0, z0, smooth=False),
         'fill': S8.Field(dem, np.isfinite(dem), x0, z0, smooth=True)}
    if F['md'].F is None: F['md'] = F['sw']
    JJ, II = np.mgrid[0:nz, 0:nx]; CX = x0 + II + 0.5; CZ = z0 + JJ + 0.5; inner = hole.buffer(-0.5)
    def cells(cl, sel, tol):
        A = F[cl].A; ok = sel & np.isfinite(A) & shapely.contains_xy(inner, CX, CZ); return CX[ok], CZ[ok], A[ok], tol
    cg = {'rb': cells('rb', M == 1, TOL), 'sw': cells('sw', M == 2, TOL), 'md': cells('md', M == 3, TOL), 'fill': cells('fill', M == 0, FILL_TOL)}
    gX, gT, gK, gH, gR = S8.sheet(Gk, hole, F, cg, rimH)
    # rim vs our field: how far today's heights at the hole's edge are from the DEM's (the seam the rim pins hide)
    on, hr = rimH(gX); fl = F['fill'].at(gX[on, 0], gX[on, 1]); rim_err = np.abs(hr[on] - fl)
    print(f'ground sheet: {len(gT)} triangles, {len(gX)} points, {gR} rounds ({time.time() - t0:.1f} s); rim today-vs-DEM p50 {np.median(rim_err):.3f} p95 {np.percentile(rim_err, 95):.3f} m', flush=True)
    X0, Z0 = ix * CHUNK, iz * CHUNK
    xc = np.round((gX[gT] - [X0, Z0]) * 100).astype(np.int64); yc = np.round(gH * 100).astype(np.int64)
    gU, gI = np.unique(np.stack([xc[..., 0].ravel(), xc[..., 1].ravel(), yc.ravel()], 1), axis=0, return_inverse=True); gI = gI.ravel().reshape(-1, 3)
    # kerb faces (s8_tin.py's): an edge two triangles of different height classes share, apart in height
    E = {}
    for t in range(len(gT)):
        for e in range(3): a0, b0 = gT[t, e], gT[t, (e + 1) % 3]; E.setdefault((min(a0, b0), max(a0, b0)), []).append((t, e))
    faces = []; steps = []
    for (a0, b0), L in E.items():
        if len(L) != 2: continue
        (t1, e1), (t2, e2) = L
        if S8.CLASS[S8.KINDS[gK[t1]]] == S8.CLASS[S8.KINDS[gK[t2]]]: continue
        def cp(t, e, v): r = e if gT[t, e] == v else (e + 1) % 3; return gI[t, r], gH[t, r]
        (ua, ha), (va, hb_) = cp(t1, e1, a0), cp(t1, e1, b0); (ub, ha2), (vb, hb2) = cp(t2, e2, a0), cp(t2, e2, b0)
        if max(abs(ha - ha2), abs(hb_ - hb2)) < S8.STEP_MIN: continue
        steps.append(max(abs(ha - ha2), abs(hb_ - hb2)))
        hi1 = ha + hb_ > ha2 + hb2; tl = t2 if hi1 else t1; o = [r for r in range(3) if gT[tl, r] not in (a0, b0)][0]
        faces.append((ua, va, vb, ub, gK[t1], gI[tl, o]) if hi1 else (ub, vb, va, ua, gK[t2], gI[tl, o]))
    faces = np.asarray(faces, np.int64).reshape(-1, 6)
    # paint: stage 7's lines clipped to the hole, draped on the ground sheet (+3 cm)
    finder = Triangulation(gX[:, 0], gX[:, 1], gT).get_trifinder()
    def drape(px, pz):
        q = finder(px, pz); outh = np.full(len(px), np.nan); ok = q >= 0
        if ok.any():
            A = gX[gT[q[ok], 0]]; B = gX[gT[q[ok], 1]]; Cc = gX[gT[q[ok], 2]]; x, z = px[ok], pz[ok]
            d = (B[:, 1] - Cc[:, 1]) * (A[:, 0] - Cc[:, 0]) + (Cc[:, 0] - B[:, 0]) * (A[:, 1] - Cc[:, 1])
            l1 = ((B[:, 1] - Cc[:, 1]) * (x - Cc[:, 0]) + (Cc[:, 0] - B[:, 0]) * (z - Cc[:, 1])) / d; l2 = ((Cc[:, 1] - A[:, 1]) * (x - Cc[:, 0]) + (A[:, 0] - Cc[:, 0]) * (z - Cc[:, 1])) / d
            Hq = gH[q[ok]]; outh[ok] = l1 * Hq[:, 0] + l2 * Hq[:, 1] + (1 - l1 - l2) * Hq[:, 2]
        return outh
    rbh = unary_union(Gk['roadbed']).buffer(-0.2) if Gk['roadbed'] else Polygon()
    pv, pc, pi = [], [], []; nstrip = 0
    for k, way, pts in json.loads((OUT / f'spike_{a}_l7_lines.json').read_text()):
        g = LineString(pts).intersection(rbh)
        for ln in getattr(g, 'geoms', [g]):
            if ln.is_empty or ln.geom_type != 'LineString' or ln.length < 0.5: continue
            Lt = ln.length; ss = np.linspace(0, Lt, max(1, int(math.ceil(Lt / 2.0))) + 1)
            segsS = [(s, min(s + 3.0, Lt)) for s in np.arange(0.0, Lt, 12.0)] if k == 'lane' else [(0.0, Lt)]
            offs = [(-0.1, 0.1), (0.1, 0.1)] if k == 'centre' else [(0.0, 0.12)]
            for s0, s1 in segsS:
                if s1 - s0 < 0.3: continue
                sv = np.unique(np.r_[s0, ss[(ss > s0) & (ss < s1)], s1]); P2 = np.array([ln.interpolate(s).coords[0] for s in sv])
                dd = np.gradient(P2, axis=0); nn = np.stack([-dd[:, 1], dd[:, 0]], 1); nn /= np.maximum(np.hypot(*nn.T), 1e-9)[:, None]
                for off, wdt in offs:
                    both = np.vstack([P2 + nn * (off - wdt / 2), P2 + nn * (off + wdt / 2)]); hy = drape(both[:, 0], both[:, 1])
                    if not np.isfinite(hy).all(): continue
                    o = len(pv); m = len(P2)
                    for q in range(2 * m): pv.append((both[q, 0], both[q, 1], hy[q] + 0.03)); pc.append(1 if k == 'centre' else 0)
                    for q in range(m - 1): pi += [(o + q, o + m + q, o + m + q + 1), (o + q, o + m + q + 1, o + q + 1)]
                    nstrip += 1
    pv = np.asarray(pv, float).reshape(-1, 3); pi = np.asarray(pi, np.int64).reshape(-1, 3)
    pxz = np.round((pv[:, :2] - [X0, Z0]) * 100).astype(np.int64); py = np.round(pv[:, 2] * 100).astype(np.int64)
    E0 = np.zeros(0, np.int64)
    res = {'v': 1, 'ix': ix, 'iz': iz, 'kinds': S8.KINDS, 'tol': TOL,
           'g': {'x': S8.b64(gU[:, 0].astype('<u2')), 'z': S8.b64(gU[:, 1].astype('<u2')), 'y': S8.b64(gU[:, 2].astype('<i2')), 'idx': S8.b64(gI.ravel().astype('<u4')), 'kind': S8.b64(gK.astype('u1')), 'faces': S8.b64(faces.ravel().astype('<u4'))},
           'd': {'x': S8.b64(E0.astype('<u2')), 'z': S8.b64(E0.astype('<u2')), 'y': S8.b64(E0.astype('<i2')), 'idx': S8.b64(E0.astype('<u4')), 'kind': S8.b64(E0.astype('u1')), 'edges': S8.b64(E0.astype('<u4'))},
           'p': {'x': S8.b64(pxz[:, 0].astype('<u2')), 'z': S8.b64(pxz[:, 1].astype('<u2')), 'y': S8.b64(py.astype('<i2')), 'idx': S8.b64(pi.ravel().astype('<u4')), 'col': S8.b64(np.asarray(pc, 'u1'))},
           'stats': {'groundTris': int(len(gT)), 'groundVerts': int(len(gU)), 'faces': int(len(faces)), 'kerbStep_p10_p50_p90_m': [round(float(np.percentile(steps, q)), 3) for q in (10, 50, 90)] if steps else None,
                     'deckTris': 0, 'paintTris': int(len(pi)), 'strips': nstrip, 'byKind': {S8.KINDS[k]: int((gK == k).sum()) for k in range(len(S8.KINDS)) if (gK == k).any()},
                     'holeM2': round(hole.area), 'rounds': gR, 'rim_today_vs_dem_p50_p95_m': [round(float(np.median(rim_err)), 3), round(float(np.percentile(rim_err, 95)), 3)] if len(rim_err) else None, 'sec': round(time.time() - t0, 1)}}
    Path(out).write_text(json.dumps(res)); print(json.dumps(res['stats']))

if __name__ == '__main__':
    mode, a, ix, iz = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    if mode == 'mask': do_mask(a, ix, iz, sys.argv[5])
    else: do_tin(a, ix, iz, sys.argv[5], sys.argv[6])
