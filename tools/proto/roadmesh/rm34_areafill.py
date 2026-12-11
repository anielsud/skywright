"""Sidewalks and medians made continuous (road model path, after rm31): the city outline is their drawn shape; wherever it has
no ground-level surface (a deck overhead doesn't count: a sidewalk under a bridge is still filled), the gap is meshed with the
surrounding vertices themselves on its boundary (shared vertices; points landing mid-edge split that triangle), heights from a
smooth (biharmonic) solve with the boundary fixed and a firm pull to the road beside it (nearest drawn road edge within 6 m,
at that road's level, + 0.15 m kerb); only surface near that height counts as already there; with no road near, a weak pull to
the plane through the boundary. Pieces with no measured boundary
(nothing to take a height from) are left out and counted.
In: out/rm31_<A>.npz (or rm25), rm9_<A>_outlines.pkl. Out: out/rm34_<A>.npz (same fields) + json."""
import json, os, pickle, sys, time
from pathlib import Path
import numpy as np, shapely
from shapely.ops import unary_union
import triangle as tr
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; t0 = time.time()
src_f = D / f'rm31_{A}.npz' if (D / f'rm31_{A}.npz').exists() else D / f'rm25_{A}.npz'
z = np.load(src_f); V = [tuple(v) for v in z['V']]; T = [list(t) for t in z['T']]; SRC = list(z['src']); CLS = list(z['cls']); STR = list(z['struct']); WALLS = z['walls']
O = pickle.loads((D / f'rm9_{A}_outlines.pkl').read_bytes())
def cotan_bilap(V2, Tm):
    n = len(V2); Tm = np.asarray(Tm); P = V2[Tm]; cr = lambda u, v: u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    ar = np.abs(cr(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])) / 2; ok = ar > 1e-9; Tm, P, ar = Tm[ok], P[ok], ar[ok]
    area = np.bincount(Tm.ravel(), np.repeat(ar / 3, 3), n); I, J, W = [], [], []
    for u, v, w in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
        e1, e2 = P[:, u] - P[:, w], P[:, v] - P[:, w]; ct = np.clip((e1 * e2).sum(1) / np.maximum(np.abs(cr(e1, e2)), 1e-9), -5, 5) / 2
        a_, b_ = Tm[:, u], Tm[:, v]; I += [a_, b_, a_, b_]; J += [b_, a_, a_, b_]; W += [-ct, -ct, ct, ct]
    L = sparse.csr_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), shape=(n, n)); return (L.T @ sparse.diags(1 / np.maximum(area, 1e-6)) @ L).tocsr()
Va = np.array(V); Ta = np.array(T); gnd = ~np.array(STR, bool); TP = Va[Ta]
GPOLY = shapely.polygons(np.concatenate([TP[:, :, :2], TP[:, :1, :2]], 1))
gidx = np.arange(len(Ta)); GT = shapely.STRtree(GPOLY)
# a sidewalk follows the road it runs along: its height is the nearest drawn road edge (within 6 m) at that road's level + a kerb
KERB = 0.15; EP, EH, EL = [], [], []
_mp = D / f'rm33_{A}_model.pkl'
if _mp.exists():
    _MOD = pickle.loads(_mp.read_bytes()); BANDS = _MOD.get('sidewalk_bands', [])
    for li_, m_ in enumerate(_MOD['lines']):
        Q_, h_ = m_['Q'], m_['h']
        if len(Q_) < 2: continue
        d_ = np.gradient(Q_, axis=0); d_ /= np.maximum(np.hypot(*d_.T), 1e-9)[:, None]; nr_ = np.c_[-d_[:, 1], d_[:, 0]]; g_ = np.isfinite(h_)
        for e_ in (m_['L'], m_['R']): EP.append((Q_ + nr_ * e_[:, None])[g_]); EH.append(h_[g_]); EL.append(np.full(g_.sum(), li_))
else: BANDS = []
EP = np.vstack(EP) if EP else np.zeros((0, 2)); EH = np.concatenate(EH) if EH else np.zeros(0); EL = np.concatenate(EL) if EL else np.zeros(0, int); ET = cKDTree(EP) if len(EP) else None
_LT = {}
def target(P, line=None):
    """road edge height + kerb at P: the given road's nearest edge (the road a sidewalk piece runs along), within 6 m"""
    out = np.full(len(P), np.nan)
    if ET is None: return out
    if line is None: d, i = ET.query(P, distance_upper_bound=6.0); ok = np.isfinite(d); out[ok] = EH[i[ok]] + KERB; return out
    if line not in _LT: k_ = np.flatnonzero(EL == line); _LT[line] = (cKDTree(EP[k_]), EH[k_])
    t_, hh_ = _LT[line]; d, i = t_.query(P); ok = np.isfinite(d); out[ok] = hh_[i[ok]] + KERB; return out   # (the piece's own road: wherever in the piece)
def piece_road(poly, ref=None):
    """the road a sidewalk piece runs along: of the roads whose edge is within 6 m of a good part of the piece's outline, the one
    whose level (+ kerb) matches the scanned sidewalk around the piece (ref); with no scan around it, the one alongside most"""
    if ET is None: return None
    pts = shapely.get_coordinates(shapely.segmentize(poly.exterior, 2.0)); d, i = ET.query(pts, distance_upper_bound=6.0); ok = np.isfinite(d)
    if not ok.any(): return None
    cnt = np.bincount(EL[i[ok]]); cands = np.flatnonzero(cnt >= 0.2 * cnt.max())
    if ref is None or len(cands) == 1: return int(cnt.argmax())
    lv_ = {c: float(np.median(EH[i[ok]][EL[i[ok]] == c])) + KERB for c in cands}
    return int(min(cands, key=lambda c: abs(lv_[c] - ref)))
TC_ = TP.mean(1)
REP = {'pieces': 0, 'built_tris': 0, 'area_m2': 0, 'no_boundary': 0, 'no_boundary_m2': 0, 'failed': 0}
SPLITS = {}; DEAD = set()
# what to fill: the sidewalk bands (each with its street), then city sidewalk outline outside the bands, then medians
_BU = unary_union([g for g, _ in BANDS]) if BANDS else shapely.Polygon(); JOBS = [(g, li_, 2) for g, li_ in BANDS]
for cls_id, key in ((2, 'sw'), (3, 'md')):
    outl = O.get(key)
    if outl is None or outl.is_empty: continue
    if cls_id == 2 and not _BU.is_empty: outl = outl.difference(_BU)
    JOBS += [(g, None, cls_id) for g in getattr(outl, 'geoms', [outl]) if g.geom_type == 'Polygon']
CLSA = np.array(CLS)
for piece, band_road, cls_id in JOBS:
    if True:
        if piece.geom_type != 'Polygon' or piece.area < 1: continue
        near = gidx[GT.query(piece, predicate='intersects')]
        _ring = gidx[GT.query(piece.boundary.buffer(0.3), predicate='intersects')]; _ring = _ring[(CLSA[_ring] == cls_id) & gnd[_ring]] if len(_ring) else _ring
        ref0 = float(np.median(TC_[_ring, 2])) if len(_ring) else None   # (the scanned sidewalk around the piece: its level)
        road_ = band_road if band_road is not None else piece_road(piece, ref0); tgn = target(TC_[near, :2], road_)
        # surface that counts: near the sidewalk's own height (its road + kerb) where known; else ground-level surface (a deck overhead doesn't)
        near = near[np.where(np.isfinite(tgn), np.abs(TC_[near, 2] - tgn) < 1.0, gnd[near]) | (gnd[near] & (CLSA[near] == cls_id) & (np.abs(TC_[near, 2] - np.nan_to_num(tgn, nan=TC_[near, 2])) < 3.0))]   # (+ scanned sidewalk itself always counts)
        hole = piece.difference(unary_union(GPOLY[near])) if len(near) else piece
        _parts = []   # (snapped to 1 mm: a thin neck can split a piece; every part is filled)
        for poly in getattr(hole, 'geoms', [hole]):
            if poly.geom_type != 'Polygon' or poly.area < 1.0: continue
            pv_ = shapely.make_valid(shapely.set_precision(poly, 1e-3)); _parts += [g for g in getattr(pv_, 'geoms', [pv_]) if g.geom_type == 'Polygon' and g.area >= 1.0]
        for poly in _parts:
            lv = np.unique(Ta[near]) if len(near) else np.zeros(0, int); VT = cKDTree(Va[lv, :2]) if len(lv) else None
            E = {}
            for jj in near:
                t3 = Ta[jj]
                for a_, b_ in ((t3[0], t3[1]), (t3[1], t3[2]), (t3[2], t3[0])): E.setdefault((min(a_, b_), max(a_, b_)), []).append(jj)
            BE = [(a_, b_, ks[0]) for (a_, b_), ks in E.items() if len(ks) == 1]
            BT = shapely.STRtree(shapely.linestrings(np.array([[Va[a_, :2], Va[b_, :2]] for a_, b_, _ in BE]))) if BE else None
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
                    k_ = (round(p_[0], 4), round(p_[1], 4))
                    if k_ not in seen: seen[k_] = len(VV); VV.append(p_)
                    ids.append(seen[k_])
                SS += [(ids[q], ids[(q + 1) % len(ids)]) for q in range(len(ids)) if ids[q] != ids[(q + 1) % len(ids)]]
                if ri > 0: HL.append(shapely.Polygon(r).representative_point().coords[0])
            if len(VV) < 3: continue
            dd_ = {'vertices': np.array(VV), 'segments': np.array(SS)}
            if HL: dd_['holes'] = np.array(HL)
            try: t_ = tr.triangulate(dd_, 'pa4Y')
            except Exception: REP['failed'] += 1; continue
            if 'triangles' not in t_ or not len(t_['triangles']): REP['failed'] += 1; continue
            XV, TV = t_['vertices'], t_['triangles']; gid = -np.ones(len(XV), int); fixed = np.full(len(XV), np.nan); splits = []
            tg = target(XV, road_)
            if VT is not None and not np.isfinite(tg).all():   # (no road near: one reference level for the piece, the commonest height on its boundary, so it can't join two levels)
                dd0, nn0 = VT.query(XV); hb = Va[lv[nn0[dd0 < 1e-5]], 2]
                if len(hb):
                    bins = np.round(hb / 0.5); vals, cnt = np.unique(bins, return_counts=True); ref_lvl = float(np.median(hb[bins == vals[np.argmax(cnt)]]))
                    tg = np.where(np.isfinite(tg), tg, ref_lvl)
            if VT is not None:
                dd, nn = VT.query(XV)
                for q in np.flatnonzero(dd < 1e-5):
                    if not np.isfinite(tg[q]) or abs(Va[lv[nn[q]], 2] - tg[q]) < 0.6: gid[q] = lv[nn[q]]; fixed[q] = Va[lv[nn[q]], 2]
            if BT is not None:
                rest = np.flatnonzero(gid < 0)
                if len(rest):
                    ip_, ie_ = BT.query(shapely.points(XV[rest]), predicate='dwithin', distance=1e-3); bestE = {}
                    for p_, e_ in zip(ip_, ie_):
                        a_, b_, tk = BE[e_]; pa, pb = Va[a_], Va[b_]; q = XV[rest[p_]]
                        t1 = np.clip(np.dot(q - pa[:2], pb[:2] - pa[:2]) / max(np.dot(pb[:2] - pa[:2], pb[:2] - pa[:2]), 1e-12), 0, 1)
                        he_ = pa[2] + t1 * (pb[2] - pa[2])
                        if p_ not in bestE and (not np.isfinite(tg[rest[p_]]) or abs(he_ - tg[rest[p_]]) < 0.6): bestE[p_] = (he_, tk)
                    for p_, (he, tk) in bestE.items():
                        q = rest[p_]; gid[q] = len(V); V.append((XV[q, 0], XV[q, 1], he)); fixed[q] = he; splits.append((tk, gid[q]))
            fx = np.isfinite(fixed); tgok = np.isfinite(tg)
            if fx.sum() < 3 and not tgok.all(): REP['no_boundary'] += 1; REP['no_boundary_m2'] += round(poly.area); continue
            # pull: firmly to the road beside it + kerb where there is one; else weakly to the plane through the fixed boundary
            if fx.sum() >= 3:
                P3 = np.c_[XV[fx], fixed[fx]]; w_ = np.ones(fx.sum())
                for _ in range(2):
                    co = np.linalg.lstsq(np.c_[P3[:, :2] - P3[:, :2].mean(0), np.ones(len(P3))] * w_[:, None], P3[:, 2] * w_, rcond=None)[0]
                    w_ = (np.abs(np.c_[P3[:, :2] - P3[:, :2].mean(0), np.ones(len(P3))] @ co - P3[:, 2]) < 0.3) + 1e-3
                sl_ = np.hypot(co[0], co[1])
                if sl_ > 0.3: co[:2] *= 0.3 / sl_   # (a thin strip's boundary is nearly a line: its plane's cross tilt is unconstrained)
                plane = np.clip(np.c_[XV - P3[:, :2].mean(0), np.ones(len(XV))] @ co, fixed[fx].min() - 0.3, fixed[fx].max() + 0.3)
            else: plane = np.where(tgok, tg, np.nanmean(tg))
            goal = np.where(tgok, tg, plane); wp = np.where(tgok, 1.0, 1e-3); REP['road_follow_verts'] = REP.get('road_follow_verts', 0) + int((tgok & ~fx).sum())
            n = len(XV); Q = cotan_bilap(XV, TV); free = ~fx; h = fixed.copy()
            if free.any():
                Qff = Q[free][:, free] + sparse.diags(wp[free]); rhs = -Q[free][:, ~free] @ fixed[~free] + wp[free] * goal[free]
                h[free] = spsolve(Qff.tocsc(), rhs)
                ref_ = np.r_[fixed[fx], tg[tgok]]; ref_ = ref_[np.isfinite(ref_)]; lo_, hi_ = ref_.min() - 0.5, ref_.max() + 0.5   # (finite references only: a NaN range let explosions through)
                if not np.all(np.isfinite(h[free])) or h[free].min() < lo_ or h[free].max() > hi_:
                    # thin strips make the biharmonic unstable: a harmonic (uniform Laplacian) solve with the same pull, which can't overshoot
                    E_ = np.unique(np.sort(np.r_[TV[:, [0, 1]], TV[:, [1, 2]], TV[:, [2, 0]]], 1), axis=0)
                    Wm = sparse.csr_matrix((np.ones(2 * len(E_)), (np.r_[E_[:, 0], E_[:, 1]], np.r_[E_[:, 1], E_[:, 0]])), shape=(n, n)); Lu = sparse.diags(np.asarray(Wm.sum(1)).ravel()) - Wm
                    gf = np.where(np.isfinite(goal), goal, np.nanmean(ref_)); wpf = np.maximum(wp, 1e-2)
                    h[free] = spsolve((Lu[free][:, free] + sparse.diags(wpf[free])).tocsc(), -Lu[free][:, ~free] @ fixed[~free] + wpf[free] * gf[free]); REP['harmonic_fallback'] = REP.get('harmonic_fallback', 0) + 1
                h[free] = np.clip(np.where(np.isfinite(h[free]), h[free], np.nanmean(ref_)), lo_, hi_)
            g_all = gid.copy()
            for q in np.flatnonzero(gid < 0): g_all[q] = len(V); V.append((XV[q, 0], XV[q, 1], h[q]))
            for t3 in TV: T.append([int(g_all[t3[0]]), int(g_all[t3[1]]), int(g_all[t3[2]])]); SRC.append(1); CLS.append(cls_id); STR.append(False)
            for tk, g in splits: SPLITS.setdefault(int(tk), []).append(int(g))
            REP['pieces'] += 1; REP['built_tris'] += len(TV); REP['area_m2'] += round(poly.area)
# triangles that got a point mid-edge: fan from their centroid
for tk, gs in SPLITS.items():
    g3 = T[tk]; ring_ = list(dict.fromkeys(list(g3) + gs)); Pr = np.array([V[g] for g in ring_]); c = np.array([V[g] for g in g3]).mean(0)
    ang = np.arctan2(Pr[:, 1] - c[1], Pr[:, 0] - c[0]); ring_ = [ring_[q] for q in np.argsort(ang)]; gc = len(V); V.append(tuple(c)); DEAD.add(tk)
    for q in range(len(ring_)): T.append([ring_[q], ring_[(q + 1) % len(ring_)], gc]); SRC.append(SRC[tk]); CLS.append(CLS[tk]); STR.append(STR[tk])
alive = np.array([k for k in range(len(T)) if k not in DEAD]); Vn = np.array(V); Tn = np.array(T)[alive]; used = np.unique(Tn); remap = -np.ones(len(Vn), int); remap[used] = np.arange(len(used))
np.savez_compressed(D / f'rm34_{A}.npz', V=Vn[used], T=remap[Tn], src=np.array(SRC)[alive], cls=np.array(CLS)[alive], struct=np.array(STR, bool)[alive], walls=WALLS, msrc=-np.ones((len(alive), 2), int))
REP['split_tris'] = len(SPLITS); REP['from'] = src_f.name; REP['seconds'] = round(time.time() - t0, 1)
(D / f'rm34_{A}.json').write_text(json.dumps(REP, indent=1)); print(A, json.dumps(REP))
