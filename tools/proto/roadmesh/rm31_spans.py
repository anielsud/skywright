"""Spans, on the merged surface (rm25): every discontinuity in a road's profile found by rm29 is bridged from good end to good end.
For each span (rm29_<A>_seeds.json: the road's centre line between its two good ends, a smooth profile, the measured width at
each end):
 1. the corridor = the line between the ends, widened to the road's width;
 2. triangles inside the corridor at this road's level (between its old level and the new profile, +-0.6 m) that belong to this
    road or to no road are cut out exactly along the corridor edge (a triangle crossing the edge keeps its outside part, on its
    own plane). Another road's surface (its centre line within 4 m at that height) is never touched: the span stacks with it;
 3. the corridor (minus other roads' surface at this level) is meshed with the surrounding vertices themselves on its boundary
    (shared vertices; points landing mid-edge split that triangle), and heights are solved smoothly (biharmonic) with the
    surface around it fixed and a pull to the profile: the road follows the profile and blends into both ends.
In: out/rm25_<A>.npz, rm29_<A>_seeds.json, rm29_<A>_lines.pkl. Out: out/rm31_<A>.npz (same fields as rm25) + json."""
import json, os, pickle, sys, time
from pathlib import Path
import numpy as np
import shapely
from shapely.ops import unary_union
import triangle as tr
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; t0 = time.time()
z = np.load(D / f'rm25_{A}.npz')
V = [tuple(v) for v in z['V']]; T = [list(t) for t in z['T']]; SRC = list(z['src']); CLS = list(z['cls']); STR = list(z['struct'])
WALLS = z['walls']
_spf = Path(os.environ['RM31_SPANS']) if os.environ.get('RM31_SPANS') else D / f'rm29_{A}_seeds.json'   # (road model: the whole-road outlines from rm33)
SP = json.loads(_spf.read_text()) if _spf.exists() else []
LINES = pickle.loads((D / f'rm29_{A}_lines.pkl').read_bytes()) if (D / f'rm29_{A}_lines.pkl').exists() else []
LSP = np.vstack([np.c_[Q, own, np.full(len(Q), li)] for li, (_, _, Q, own, _) in enumerate(LINES)]) if LINES else np.zeros((0, 4))
LSP = LSP[np.isfinite(LSP[:, 2])]; LST = cKDTree(LSP[:, :2]) if len(LSP) else None
NAMES = [l[0][:40] for l in LINES]
def owned_by_other(c, h, road):
    if LST is None: return False
    return any(NAMES[int(LSP[k, 3])] != road and abs(LSP[k, 2] - h) < 0.3 for k in LST.query_ball_point(c, 4.0))
def plane_h(P3, q):
    a, b, c = P3; v0, v1, v2 = b[:2] - a[:2], c[:2] - a[:2], q - a[:2]; den = v0[0] * v1[1] - v1[0] * v0[1]
    if abs(den) < 1e-12: return float(np.mean(P3[:, 2]))
    l1 = (v2[0] * v1[1] - v1[0] * v2[1]) / den; l2 = (v0[0] * v2[1] - v2[0] * v0[1]) / den; return float(a[2] * (1 - l1 - l2) + b[2] * l1 + c[2] * l2)
def cotan_bilap(V2, Tm):
    n = len(V2); Tm = np.asarray(Tm); P = V2[Tm]; cr = lambda u, v: u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    ar = np.abs(cr(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])) / 2; ok = ar > 1e-9; Tm, P, ar = Tm[ok], P[ok], ar[ok]
    area = np.bincount(Tm.ravel(), np.repeat(ar / 3, 3), n); I, J, W = [], [], []
    for u, v, w in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
        e1, e2 = P[:, u] - P[:, w], P[:, v] - P[:, w]; ct = np.clip((e1 * e2).sum(1) / np.maximum(np.abs(cr(e1, e2)), 1e-9), -5, 5) / 2
        a_, b_ = Tm[:, u], Tm[:, v]; I += [a_, b_, a_, b_]; J += [b_, a_, a_, b_]; W += [-ct, -ct, ct, ct]
    L = sparse.csr_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), shape=(n, n)); return (L.T @ sparse.diags(1 / np.maximum(area, 1e-6)) @ L).tocsr()
REP = []; DEAD = set(); WHY = {}
for sp in SP:
    P = np.array(sp['pts']); Lo = np.array(sp['left']); Ro = np.array(sp['right']); k_ = np.r_[True, np.hypot(*np.diff(P[:, :2], axis=0).T) > 1e-3]; P, Lo, Ro = P[k_], Lo[k_], Ro[k_]
    if len(P) < 2: continue
    d = np.gradient(P[:, :2], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]; nr = np.c_[-d[:, 1], d[:, 0]]
    El, Er = P[:, :2] + nr * Lo[:, None], P[:, :2] + nr * Ro[:, None]
    # the corridor as the union of one quad per step (a long curving outline drawn as one ring can cross itself, and keeping
    # only its largest piece dropped whole stretches of road)
    qd = shapely.make_valid(shapely.polygons(np.stack([El[:-1], El[1:], Er[1:], Er[:-1], El[:-1]], 1)))
    corr = shapely.union_all(qd).buffer(0)
    corr = unary_union([g for g in getattr(corr, 'geoms', [corr]) if g.geom_type == 'Polygon' and g.area > 0.01]) if corr.geom_type != 'Polygon' else corr
    if corr.is_empty or corr.area < 2: WHY['corridor empty'] = WHY.get('corridor empty', 0) + 1; continue
    line = shapely.LineString(P[:, :2]); sl = np.r_[0, np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T))]
    prof = lambda q: np.interp(shapely.line_locate_point(line, shapely.points(np.atleast_2d(q))), sl, P[:, 2])
    road = sp['road']
    bury = np.asarray(sp['bury'], bool) if any(sp.get('bury', [])) else None
    Va = np.array(V); Ta = np.array([t for k, t in enumerate(T) if k not in DEAD]); alive = np.array([k for k in range(len(T)) if k not in DEAD])
    TP = Va[Ta]; tree = shapely.STRtree(shapely.polygons(np.concatenate([TP[:, :, :2], TP[:, :1, :2]], 1)))
    cand = tree.query(corr, predicate='intersects'); cen = TP[cand].mean(1)
    pc = prof(cen[:, :2]) if len(cand) else np.zeros(0)
    # this road's old level along the span: the line's own level before (the span's ends are on it; between, the measured line)
    removed, kept_level = [], []
    for j, c_, pv in zip(cand, cen, pc):
        hm = c_[2]; tri = shapely.Polygon(TP[j][:, :2])
        inside_part = tri.intersection(corr).area / max(tri.area, 1e-9)
        if inside_part < 1e-3: continue
        band = abs(hm - pv) < 0.6 or (SRC[alive[j]] == 0 and min(abs(hm - P[0, 2]), abs(hm - P[-1, 2])) < 0.6 and abs(hm - pv) < 2.5)
        if not band and not (bury is not None and hm < pv): continue
        if owned_by_other(c_[:2], hm, road): kept_level.append(j); continue
        if abs(hm - pv) > 0.15 and np.max(np.hypot(*np.diff(np.r_[TP[j][:, :2], TP[j][:1, :2]], axis=0).T)) > 6.0: removed.append(j); continue   # (a long sliver off the profile: no scan point in it, only interpolation between far vertices (a deck sheet's tongue past the scanned deck): the road's own surface replaces it)
        if bury is not None and bury[min(int(np.searchsorted(sl, shapely.line_locate_point(line, shapely.Point(*c_[:2])))), len(bury) - 1)] and hm < pv + 0.3: removed.append(j); continue   # (under an embankment built after the scan: the old ground is buried, the road replaces it)
        pass   # (no cutting: existing surface is never removed; the span only adds where this road has no surface at its level)
    # cut the removed triangles along the corridor: keep their outside parts on their own plane
    newT = []
    for j in removed:
        k = alive[j]; DEAD.add(k); tri = shapely.Polygon(TP[j][:, :2]); rest = tri.difference(corr)
        for g in getattr(rest, 'geoms', [rest]):
            if g.geom_type != 'Polygon' or g.area < 0.02: continue
            ring = np.asarray(g.exterior.coords)[:-1]
            if len(ring) < 3: continue
            try: t_ = tr.triangulate({'vertices': ring, 'segments': np.c_[np.arange(len(ring)), (np.arange(len(ring)) + 1) % len(ring)]}, 'p')
            except Exception: continue
            if 'triangles' not in t_: continue
            ids = []
            for q in t_['vertices']:
                m = np.flatnonzero(np.hypot(*(TP[j][:, :2] - q).T) < 1e-6)
                if len(m): ids.append(int(T[k][m[0]]))
                else: ids.append(len(V)); V.append((q[0], q[1], plane_h(TP[j], q)))
            for t3 in t_['triangles']: T.append([ids[t3[0]], ids[t3[1]], ids[t3[2]]]); SRC.append(SRC[k]); CLS.append(CLS[k]); STR.append(STR[k])
    # the corridor to mesh: minus other roads' surface at this level
    Va = np.array(V); alive = np.array([k for k in range(len(T)) if k not in DEAD]); Ta = np.array(T)[alive]; TP = Va[Ta]
    tree = shapely.STRtree(shapely.polygons(np.concatenate([TP[:, :, :2], TP[:, :1, :2]], 1)))
    near = tree.query(corr.buffer(0.5), predicate='intersects'); cn = TP[near].mean(1)
    lvl = near[np.abs(cn[:, 2] - prof(cn[:, :2])) < 0.6] if len(near) else near
    hole = corr.difference(unary_union(shapely.polygons(np.concatenate([TP[lvl][:, :, :2], TP[lvl][:, :1, :2]], 1)))) if len(lvl) else corr
    # boundary candidates: vertices of level triangles around the corridor, and their edges (for mid-edge points)
    lv = np.unique(Ta[lvl]) if len(lvl) else np.zeros(0, int); VT = cKDTree(Va[lv, :2]) if len(lv) else None
    E = {}
    for jj in lvl:
        t3 = Ta[jj]
        for a_, b_ in ((t3[0], t3[1]), (t3[1], t3[2]), (t3[2], t3[0])): E.setdefault((min(a_, b_), max(a_, b_)), []).append(alive[jj])
    BE = [(a_, b_, ks[0]) for (a_, b_), ks in E.items() if len(ks) == 1]
    BT = shapely.STRtree(shapely.linestrings(np.array([[Va[a_, :2], Va[b_, :2]] for a_, b_, _ in BE]))) if BE else None
    built = 0
    WHY['span corridor m2'] = WHY.get('span corridor m2', 0) + round(corr.area); WHY['span hole m2'] = WHY.get('span hole m2', 0) + round(hole.area)
    _parts = []   # (snapped to 1 mm: a thin neck can split a piece; every part is filled)
    for poly in getattr(hole, 'geoms', [hole]):
        if poly.geom_type != 'Polygon' or poly.area < 0.5: WHY['tiny/non-polygon piece'] = WHY.get('tiny/non-polygon piece', 0) + 1; continue
        pv_ = shapely.make_valid(shapely.set_precision(poly, 1e-3)); _parts += [g for g in getattr(pv_, 'geoms', [pv_]) if g.geom_type == 'Polygon' and g.area >= 0.5]
    for poly in _parts:
        rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in poly.interiors]
        VV, SS, HL, seen = [], [], [], {}
        for ri, r in enumerate(rings):
            if VT is not None:
                dd, nn = VT.query(r); r = r.copy(); kk = dd < 2e-3; r[kk] = Va[lv[nn[kk]], :2]
            keep = [p_ for q, p_ in enumerate(r) if np.hypot(*(p_ - r[q - 1])) > 1e-4]
            if len(keep) < 3: continue
            ism = (VT.query(np.array(keep))[0] < 1e-6) if VT is not None else np.zeros(len(keep), bool); dens = []
            for q in range(len(keep)):
                a_, b_ = keep[q], keep[(q + 1) % len(keep)]; dens.append(a_); L_ = np.hypot(*(b_ - a_))
                if not (ism[q] and ism[(q + 1) % len(keep)]) and L_ > 1.5:
                    for t_ in np.linspace(0, 1, int(np.ceil(L_ / 1.5)) + 1)[1:-1]: dens.append(a_ + (b_ - a_) * t_)
            ids = []
            for p_ in dens:
                key = (round(p_[0], 4), round(p_[1], 4))
                if key not in seen: seen[key] = len(VV); VV.append(p_)
                ids.append(seen[key])
            SS += [(ids[q], ids[(q + 1) % len(ids)]) for q in range(len(ids)) if ids[q] != ids[(q + 1) % len(ids)]]
            if ri > 0: HL.append(shapely.Polygon(r).representative_point().coords[0])
        if len(VV) < 3: WHY['ring < 3'] = WHY.get('ring < 3', 0) + 1; continue
        dd_ = {'vertices': np.array(VV), 'segments': np.array(SS)}
        if HL: dd_['holes'] = np.array(HL)
        try: t_ = tr.triangulate(dd_, 'pa2Y')
        except Exception: WHY['triangulate failed'] = WHY.get('triangulate failed', 0) + 1; continue
        if 'triangles' not in t_ or not len(t_['triangles']): WHY['no triangles'] = WHY.get('no triangles', 0) + 1; continue
        XV, TV = t_['vertices'], t_['triangles']
        pv = prof(XV); gid = -np.ones(len(XV), int); fixed = np.full(len(XV), np.nan); splits = []
        if VT is not None:
            dd, nn = VT.query(XV)
            for q in np.flatnonzero(dd < 1e-5):
                cands = [lv[nn[q]]] + [int(x) for x in lv[VT.query_ball_point(XV[q], 1e-5)]]
                best = min(cands, key=lambda c: abs(Va[c, 2] - pv[q]))
                if abs(Va[best, 2] - pv[q]) < 0.6: gid[q] = best; fixed[q] = Va[best, 2]   # (only a vertex at the road's level holds the fill: a stray low one used to drag a side down)
        if BT is not None:
            rest = np.flatnonzero(gid < 0)
            if len(rest):
                ip_, ie_ = BT.query(shapely.points(XV[rest]), predicate='dwithin', distance=1e-3); bestE = {}
                for p_, e_ in zip(ip_, ie_):
                    a_, b_, tk = BE[e_]; pa, pb = Va[a_], Va[b_]; q = XV[rest[p_]]
                    t1 = np.clip(np.dot(q - pa[:2], pb[:2] - pa[:2]) / max(np.dot(pb[:2] - pa[:2], pb[:2] - pa[:2]), 1e-12), 0, 1); he = pa[2] + t1 * (pb[2] - pa[2])
                    if abs(he - pv[rest[p_]]) < 0.6 and (p_ not in bestE or abs(he - pv[rest[p_]]) < bestE[p_][0]): bestE[p_] = (abs(he - pv[rest[p_]]), he, tk)
                for p_, (_, he, tk) in bestE.items():
                    q = rest[p_]; gid[q] = len(V); V.append((XV[q, 0], XV[q, 1], he)); fixed[q] = he; splits.append((tk, gid[q]))
        if np.isfinite(fixed).sum() < 2: WHY['no shared vertices: profile only'] = WHY.get('no shared vertices: profile only', 0) + 1; fixed = np.where(np.isfinite(fixed), fixed, np.nan); fixed[np.argmin(np.abs(pv - pv.mean()))] = pv[np.argmin(np.abs(pv - pv.mean()))] if not np.isfinite(fixed).any() else fixed[np.isfinite(fixed)][0]
        # ring of level triangles around the fixed vertices: fixed too (grade flows through the seam)
        Va2 = np.array(V); loc = {int(g): q for q, g in enumerate(gid) if g >= 0}; Vall = [tuple(p) for p in XV]; ringT = []
        fx = set(loc)
        for jj in lvl:
            t3 = [int(x) for x in Ta[jj]]
            if not any(g in fx for g in t3): continue
            idx = []
            for g in t3:
                if g not in loc: loc[g] = len(Vall); Vall.append(tuple(Va2[g, :2]))
                idx.append(loc[g])
            ringT.append(idx)
        V2 = np.array(Vall); n = len(V2); hfix = np.full(n, np.nan); hfix[:len(XV)] = fixed
        for g, q in loc.items():
            if q >= len(XV): hfix[q] = Va2[g, 2]
        Tall = np.vstack([TV] + ([np.array(ringT)] if ringT else [])); Q = cotan_bilap(V2, Tall); free = ~np.isfinite(hfix)
        w = np.where(free, float(os.environ.get('RM31_PULL', '0.3')), 0.0); dval = np.zeros(n); dval[:len(XV)] = pv   # (road model: pulled firmly onto the road's profile)
        h = hfix.copy()
        if free.any():
            Qff = Q[free][:, free] + sparse.diags(w[free]); rhs = -Q[free][:, ~free] @ hfix[~free] + w[free] * dval[free]
            h[free] = spsolve(Qff.tocsc(), rhs)
            lo_, hi_ = min(np.nanmin(hfix), pv.min()) - 0.5, max(np.nanmax(hfix), pv.max()) + 0.5
            if not np.all(np.isfinite(h)) or h[free].min() < lo_ or h[free].max() > hi_: h[free] = np.clip(np.where(np.isfinite(h[free]), h[free], dval[free]), lo_, hi_)
        g_all = gid.copy()
        for q in np.flatnonzero(gid < 0): g_all[q] = len(V); V.append((XV[q, 0], XV[q, 1], h[q]))
        for t3 in TV: T.append([int(g_all[t3[0]]), int(g_all[t3[1]]), int(g_all[t3[2]])]); SRC.append(1); CLS.append(1); STR.append(False)
        # split triangles that got a point mid-edge (fan from their centroid)
        bytri = {}
        for tk, g in splits: bytri.setdefault(tk, []).append(g)
        for tk, gs in bytri.items():
            if tk in DEAD: continue
            g3 = T[tk]; ring_ = list(dict.fromkeys(list(g3) + gs)); Pr = np.array([V[g] for g in ring_]); c = np.array([V[g] for g in g3]).mean(0)
            ang = np.arctan2(Pr[:, 1] - c[1], Pr[:, 0] - c[0]); ring_ = [ring_[q] for q in np.argsort(ang)]; gc = len(V); V.append(tuple(c)); DEAD.add(tk)
            for q in range(len(ring_)): T.append([ring_[q], ring_[(q + 1) % len(ring_)], gc]); SRC.append(SRC[tk]); CLS.append(CLS[tk]); STR.append(STR[tk])
        built += len(TV)
    REP.append({'road': road, 'length_m': sp['length_m'], 'removed_tris': len(removed), 'kept_other_roads_tris': len(kept_level), 'built_tris': built})
alive = np.array([k for k in range(len(T)) if k not in DEAD])
Vn = np.array(V); Tn = np.array(T)[alive]; used = np.unique(Tn); remap = -np.ones(len(Vn), int); remap[used] = np.arange(len(used))
np.savez_compressed(D / f'rm31_{A}.npz', V=Vn[used], T=remap[Tn], src=np.array(SRC)[alive], cls=np.array(CLS)[alive], struct=np.array(STR, bool)[alive], walls=WALLS,
                    msrc=-np.ones((len(alive), 2), int))
summ = {'why_not_built': WHY, 'spans': len(REP), 'removed_tris': sum(r['removed_tris'] for r in REP), 'kept_other_roads_tris': sum(r['kept_other_roads_tris'] for r in REP), 'built_tris': sum(r['built_tris'] for r in REP), 'seconds': round(time.time() - t0, 1)}
(D / f'rm31_{A}.json').write_text(json.dumps({'summary': summ, 'spans': REP}, indent=1)); print(A, json.dumps(summ))
