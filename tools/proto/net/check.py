#!/usr/bin/env python3
"""Road network checks (#638): one area's built surface against the measurements, never against the builder's own data.

    check.py A MESH.npz [--out metrics.json] [--cases cases.json]

MESH.npz: V (n,3 x z y), T (m,3), cls (m: 1 road, 2 sidewalk, 3 median, 4 fill/terrain), optional layer (m: 0 ground, 1 deck),
optional walls (k,3,3). Truth: the road model (rm33: each road's centre line, measured kerbs and its height along it - own
level), the city's roadbed and median outlines (2022), the 2017 DEM. Metrics (see METRICS for the better direction):
  own_level_pct    road centre-line metres with surface within 0.3 m of the road's own height
  flags_gt1m       runs > 1 m of centre line without it
  holes_m          road metres (5 points across its lanes) with no surface at its level at some point across
  steep_m2         surface triangles steeper than 30 deg rising > 0.2 m (any class; walls are not triangles)
  median_in_lanes_m2  deck median triangles inside a one-way road's lanes (OSM lane count around its centre) at its level
  median_on_roadbed_m2 / road_on_median_m2   at grade: built median on the city's roadbed / built road on the city's medians
  cracks           a sliver of nothing (< 0.3 m) between two surfaces at about one height
  tall_faces_m2    vertical faces taller than 1.5 m (retaining walls, or curtains between levels that should be apart)
  road_steps       road on both sides of a seam, 3-50 cm apart, no wall (a seam between surfaces that don't agree)
  lumps            road surface vertices off a local plane by > 6 cm (not a clean two-level step), in patches >= 3; neighbours across a face don't count
  roadbed_precision / roadbed_recall   ground road area inside the city roadbed / city roadbed covered by road or median
  ground_dz_p50 / ground_dz_p95        at-grade road surface (sampled by area) against the 2017 DEM (m)
  profile_humps_m  road metres the scan didn't measure where the model's profile rises and falls back (or dips) by > 0.3 m
Cases (cases.json): owner pins, each a box and the metrics that must be 0 inside it.
"""
import json, sys, argparse
from pathlib import Path
import numpy as np, shapely, pickle
from shapely.ops import unary_union
from scipy.spatial import cKDTree
from scipy.sparse.csgraph import connected_components
from scipy import sparse
HERE = Path(__file__).parent; ROADMESH = HERE.parent / 'roadmesh'
sys.path.insert(0, str(HERE.parent / 'surface')); import common as CM

METRICS = {   # name: (better: +1 higher, -1 lower; tolerance before a change counts as worse)
    'own_level_pct': (+1, 0.02), 'flags_gt1m': (-1, 0), 'holes_m': (-1, '3%'), 'steep_m2': (-1, 0.5), 'median_in_lanes_m2': (-1, 0.5), 'median_on_roadbed_m2': (-1, 0.5), 'road_on_median_m2': (-1, 0.5),
    'cracks': (-1, '3%'), 'tall_faces_m2': (-1, '5%'), 'road_steps': (-1, '3%'), 'lumps': (-1, 1), 'roadbed_precision': (+1, 0.005), 'roadbed_recall': (+1, 0.005),
    'ground_dz_p50': (-1, 0.01), 'ground_dz_p95': (-1, 0.02), 'profile_humps_m': (-1, 0)}

def tri_z(V, T, tri_idx, pts):
    """heights of triangles tri_idx at pts (barycentric), arrays aligned"""
    a, b, c = V[T[tri_idx, 0]], V[T[tri_idx, 1]], V[T[tri_idx, 2]]
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]); det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    u = ((pts[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (pts[:, 1] - a[:, 1])) / det
    v = ((b[:, 0] - a[:, 0]) * (pts[:, 1] - a[:, 1]) - (pts[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])) / det
    return a[:, 2] + u * (b[:, 2] - a[:, 2]) + v * (c[:, 2] - a[:, 2])

class Surface:
    def __init__(self, V, T, keep):
        self.V, self.T = V, T[keep]; self.idx = np.flatnonzero(keep); self.tree = shapely.STRtree(shapely.polygons(V[self.T][:, :, :2]))
    def heights(self, pts):
        """per point: list of surface heights there (all triangles containing it)"""
        pi, ti = self.tree.query(shapely.points(pts), predicate='intersects')
        z = tri_z(self.V, self.T, ti, pts[pi]); out = [[] for _ in range(len(pts))]
        for p, zz in zip(pi, z): out[p].append(float(zz))
        return out
    def near(self, pts, h, tol):
        """per point: is there surface within tol of h[point]"""
        pi, ti = self.tree.query(shapely.points(pts), predicate='intersects'); ok = np.zeros(len(pts), bool)
        if len(pi): z = tri_z(self.V, self.T, ti, pts[pi]); ok[pi[np.abs(z - h[pi]) < tol]] = True
        return ok

def lines(A):
    M = pickle.loads((ROADMESH / 'out' / f'rm33_{A}_model.pkl').read_bytes())['lines']; x0, z0, x1, z1 = CM.box(A); out = []
    META = pickle.loads((ROADMESH / 'out' / f'rm29_{A}_meta.pkl').read_bytes()); WT = {w['id']: w['tags'] for w in CM.osm_ways(A)}
    for li, m in enumerate(M):
        Q, h = np.asarray(m['Q'], float), np.asarray(m['h'], float)
        if len(Q) < 3 or not np.isfinite(h).any(): continue
        g = np.isfinite(h); h = np.interp(np.arange(len(h)), np.flatnonzero(g), h[g])
        ins = (Q[:, 0] > x0 + 12) & (Q[:, 0] < x1 - 12) & (Q[:, 1] > z0 + 12) & (Q[:, 1] < z1 - 12)   # (the build's domain: 10 m in from the box)
        t = np.gradient(Q, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; nr = np.c_[-t[:, 1], t[:, 0]]
        L = np.where(np.isfinite(m['L']), m['L'], -3.0); R = np.where(np.isfinite(m['R']), m['R'], 3.0)
        wid = META[li]['wid'] if len(META[li]['wid']) == len(Q) else [0] * len(Q)
        ow = np.array([WT.get(int(w_), {}).get('oneway') == 'yes' for w_ in wid])
        ln = np.array([float(str(WT.get(int(w_), {}).get('lanes', '1' if WT.get(int(w_), {}).get('oneway') == 'yes' else '2')).split(';')[0] or 1) for w_ in wid])
        out.append({'li': li, 'name': m['name'], 'Q': Q, 'h': h, 'nr': nr, 'L': L, 'R': R, 'ins': ins, 'deck': np.asarray(m['deck'], bool), 'oneway': ow, 'lanes': ln})
    return out

def run(A, mesh, cases=None):
    z = np.load(mesh); V, T, cls = z['V'].astype(float), z['T'], z['cls']; R = {}
    road = Surface(V, T, np.isin(cls, (1, 2, 3)))   # (any built surface: road, sidewalk, median)
    LN = lines(A)
    # own level + flags
    okm, allm, runs = 0, 0, []
    for l in LN:
        k = np.flatnonzero(l['ins'])
        if not len(k): continue
        ok = road.near(l['Q'][k], l['h'][k], 0.3); okm += int(ok.sum()); allm += len(k)
        bad = np.flatnonzero(~ok)
        if len(bad):
            for r in np.split(bad, np.flatnonzero(np.diff(bad) > 1) + 1):
                if len(r) > 1: runs.append({'line': l['li'], 'name': l['name'], 'm': int(len(r)), 'x': round(float(l['Q'][k[r[0]], 0]), 1), 'z': round(float(l['Q'][k[r[0]], 1]), 1)})
    R['own_level_pct'] = round(100 * okm / max(allm, 1), 2); R['flags_gt1m'] = len(runs)
    # humps: a road's height where the scan didn't measure it (under a deck, under buildings) is the model's to choose, from the
    # measured ends: it may ease or keep a grade, never rise and fall back (or dip and come back up) by > 0.3 m in between
    LV = pickle.loads((ROADMESH / 'out' / f'rm29_{A}_lines.pkl').read_bytes()); hump = []
    for l in LN:
        st = LV[l['li']][4]; meas = np.array([x_ in ('OK', 'JUMP', 'STEP') for x_ in st]); h = l['h']
        for r in np.split(np.arange(len(h)), np.flatnonzero(np.diff(meas.astype(int))) + 1):
            if meas[r[0]] or len(r) < 10: continue
            a_, b_ = max(r[0] - 1, 0), min(r[-1] + 1, len(h) - 1); hr = h[a_:b_ + 1]; e0, e1 = hr[0], hr[-1]
            over = hr.max() - max(e0, e1); under = min(e0, e1) - hr.min()
            if max(over, under) > 0.3:
                k_ = a_ + int(np.argmax(hr) if over >= under else np.argmin(hr)); hump.append({'line': l['li'], 'name': l['name'], 'm': int(len(r)), 'dz': round(float(max(over, under)), 2), 'x': round(float(l['Q'][k_, 0]), 1), 'z': round(float(l['Q'][k_, 1]), 1)})
    R['profile_humps_m'] = int(sum(h_['m'] for h_ in hump))
    x0, z0, x1, z1 = CM.box(A); dom = shapely.box(x0 + 12, z0 + 12, x1 - 12, z1 - 12)
    def polys(layer):
        gs = []
        for f in CM.fetch_layer(layer, A)['features']:
            for kind, rs in CM.rings(f['geometry']):
                if kind == 'poly' and len(rs[0]) >= 3: gs.append(shapely.Polygon(rs[0], [r for r in rs[1:] if len(r) >= 3]).buffer(0))
        return unary_union(gs).intersection(dom)
    RB, MD = polys('roadbed'), polys('median')
    # holes: 5 points across each road's lanes (0.5 m in from its measured kerbs, within 6 m of the centre)
    holes = []
    for l in LN:
        k = np.flatnonzero(l['ins'])
        if not len(k): continue
        lo = np.maximum(l['L'][k] + 0.5, -6.0); hi = np.minimum(l['R'][k] - 0.5, 6.0); fr = np.linspace(0, 1, 5)
        off = lo[:, None] + fr[None] * (hi - lo)[:, None]; P = (l['Q'][k][:, None, :] + l['nr'][k][:, None, :] * off[..., None]).reshape(-1, 2)
        paved = shapely.contains_xy(RB, P[:, 0], P[:, 1]).reshape(len(k), 5)   # (only where the city has pavement: the road model's kerbs can be wide)
        ok = road.near(P, np.repeat(l['h'][k], 5), 0.5).reshape(len(k), 5) | ~paved; miss = ~ok.all(1) & (hi > lo)
        for i in np.flatnonzero(miss): holes.append((float(l['Q'][k[i], 0]), float(l['Q'][k[i], 1]), l['li']))
    R['holes_m'] = len(holes)
    # steep triangles (any class)
    P3 = V[T]; n = np.cross(P3[:, 1] - P3[:, 0], P3[:, 2] - P3[:, 0]); ar = np.linalg.norm(n, axis=1) / 2
    sl = np.degrees(np.arccos(np.clip(np.abs(n[:, 2]) / (2 * ar + 1e-12), 0, 1))); st = np.isin(cls, (1, 2, 3)) & (sl > 30) & (np.ptp(P3[:, :, 2], 1) > 0.2)
    R['steep_m2'] = round(float(ar[st].sum()), 1)
    # roadbed fit (ground roads): precision and recall against the city roadbed, inside the build's domain
    lay = z['layer'] if 'layer' in z.files else np.zeros(len(T), int)
    if 'layer' in z.files: gsel = (lay == 0)
    else:   # (no layers: a road triangle is at grade where the DEM is within 1.5 m of it)
        band = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_band.npz'); dem, bx0, bz0, res_ = band['dem'], float(band['x0']), float(band['z0']), float(band['res'])
        cc = P3[:, :, :2].mean(1); i_ = np.clip(((cc[:, 0] - bx0) / res_).astype(int), 0, dem.shape[1] - 1); j_ = np.clip(((cc[:, 1] - bz0) / res_).astype(int), 0, dem.shape[0] - 1)
        gsel = np.abs(P3[:, :, 2].mean(1) - dem[j_, i_]) < 1.5
    # against the city's map at grade: built median on its roadbed (0.75 m in from its edges), built road on its medians (0.5 m in)
    cc_ = P3[:, :, :2].mean(1); RBi, MDi = RB.buffer(-0.75), MD.buffer(-0.5)
    mg = np.flatnonzero((cls == 3) & gsel); rg = np.flatnonzero((cls == 1) & gsel)
    mon = mg[shapely.contains_xy(RBi, cc_[mg, 0], cc_[mg, 1]) & ~shapely.contains_xy(MD.buffer(0.3), cc_[mg, 0], cc_[mg, 1])]; ron = rg[shapely.contains_xy(MDi, cc_[rg, 0], cc_[rg, 1])]; _bm = unary_union(shapely.polygons(P3[cls == 3][:, :, :2]).tolist()).buffer(0.3) if (cls == 3).any() else shapely.Polygon(); ron = ron[~shapely.contains_xy(_bm, cc_[ron, 0], cc_[ron, 1])]   # (mon: the city's roadbed outlines include its medians)
    # (by exact overlap, not by triangle middles: a different triangulation of the same surface mustn't move them)
    _mg = unary_union(shapely.polygons(P3[mg][:, :, :2]).tolist()).buffer(0) if len(mg) else shapely.Polygon(); _rg = unary_union(shapely.polygons(P3[rg][:, :, :2]).tolist()).buffer(0) if len(rg) else shapely.Polygon()
    _mo = _mg.intersection(RBi).difference(MD.buffer(0.3)); _ro = _rg.intersection(MDi).difference(_bm)
    R['median_on_roadbed_m2'] = round(float(_mo.area), 1); R['road_on_median_m2'] = round(float(_ro.area), 1)
    RON_PTS = np.array([list(q.representative_point().coords[0]) + [q.area] for q in shapely.get_parts(_ro) if q.area > 0.05]).reshape(-1, 3)
    # medians inside a deck road's lanes (no city map up there), at the road's level
    km = np.flatnonzero((cls == 3) & ~gsel); cen = P3[km][:, :, :2].mean(1); hz = P3[km][:, :, 2].mean(1); inl = np.zeros(len(km), bool)
    for l in LN:
        core = np.clip(l['lanes'] * 1.75 - 0.75, 0.75, None); lo = np.maximum(l['L'] + 1.0, -core); hi = np.minimum(l['R'] - 1.0, core); ok = (hi > lo) & l['oneway']   # (the lanes' core: OSM's lane count around the centre line, within the measured kerbs; a one-way carriageway has no median in it - a two-way road drawn as one line may)
        if ok.sum() < 2: continue
        for seg in np.split(np.flatnonzero(ok), np.flatnonzero(np.diff(np.flatnonzero(ok)) > 1) + 1):
            if len(seg) < 2: continue
            poly = shapely.Polygon(np.r_[l['Q'][seg] + l['nr'][seg] * lo[seg, None], (l['Q'][seg] + l['nr'][seg] * hi[seg, None])[::-1]]).buffer(0)
            ins = shapely.contains_xy(poly, cen[:, 0], cen[:, 1])
            if not ins.any(): continue
            kk = cKDTree(l['Q'][seg]).query(cen[ins])[1]; inl[np.flatnonzero(ins)[np.abs(hz[ins] - l['h'][seg][kk]) < 1.5]] = True
    R['median_in_lanes_m2'] = round(float(ar[km][inl].sum()), 1); med_pts = cen[inl]
    # seams: at each free edge of the built surface, what is just across it. A crack: nothing within 5 cm across, but surface at
    # about the edge's height within 0.3 m (a sliver of nothing between two surfaces). A road step: road on both sides, 3-50 cm
    # apart in height, with no wall there (a seam between two surfaces that don't agree: kerbs and barriers have walls)
    Tb = T[np.isin(cls, (1, 2, 3, 4))]; cb = cls[np.isin(cls, (1, 2, 3, 4))]; E = np.r_[Tb[:, [0, 1]], Tb[:, [1, 2]], Tb[:, [2, 0]]]; Ec = np.r_[cb, cb, cb]
    Es = np.sort(E, 1); u, inv, cnt = np.unique(Es, axis=0, return_inverse=True, return_counts=True); free = cnt[inv] == 1; fe, fc = E[free], Ec[free]
    allS = Surface(V, T, np.isin(cls, (1, 2, 3, 4))); roadS = Surface(V, T, cls == 1); seam, steps = [], []
    W = z['walls'] if 'walls' in z.files else np.zeros((0, 3, 3)); WC = cKDTree(W.mean(1)[:, :2]) if len(W) else None
    if len(fe):
        a, b = V[fe[:, 0]], V[fe[:, 1]]; mid = (a + b) / 2; d = b[:, :2] - a[:, :2]; L_ = np.hypot(*d.T); nrm = np.c_[-d[:, 1], d[:, 0]] / np.maximum(L_, 1e-9)[:, None]
        for sg in (1, -1):
            h5 = allS.heights(mid[:, :2] + sg * nrm * 0.05); h30 = allS.heights(mid[:, :2] + sg * nrm * 0.3); r5 = roadS.heights(mid[:, :2] + sg * nrm * 0.05)
            for i in np.flatnonzero(L_ > 0.05):
                if not any(abs(z_ - mid[i, 2]) < 0.3 for z_ in h5[i]) and any(abs(z_ - mid[i, 2]) < 0.15 for z_ in h30[i]): seam.append(mid[i])
                if fc[i] == 1 and r5[i] and not any(abs(z_ - mid[i, 2]) < 0.03 for z_ in r5[i]) and any(0.03 <= abs(z_ - mid[i, 2]) < 0.5 for z_ in r5[i]):
                    if WC is None or WC.query(mid[i, :2])[0] > 0.5: steps.append(mid[i])
    R['cracks'] = len(seam); R['road_steps'] = len(steps)
    Wf = z['walls'] if 'walls' in z.files else np.zeros((0, 3, 3)); hf = np.ptp(Wf[:, :, 2], 1) if len(Wf) else np.zeros(0)   # (faces taller than 1.5 m: a retaining wall, or a curtain between two levels that should be apart)
    R['tall_faces_m2'] = round(float((np.linalg.norm(np.cross(Wf[:, 1] - Wf[:, 0], Wf[:, 2] - Wf[:, 0]), axis=1) / 2)[hf > 1.5].sum()), 1) if len(Wf) else 0.0
    # lumps (rm35's test on road vertices)
    rv = np.unique(T[cls == 1]); P = V[rv]; tr = cKDTree(P[:, :2]); res = np.zeros(len(rv)); step = np.zeros(len(rv), bool)
    # (a lump is a bump in one connected surface: a vertex's neighbours across a face - a kerb, a wall between two roads - are
    # another surface. Each vertex stands for the middle of its own triangles, so one on a face line is on its own side)
    Tr = T[cls == 1]; ix = np.searchsorted(rv, Tr); cc = V[Tr][:, :, :2].mean(1); PI = np.zeros((len(rv), 2)); nI = np.zeros(len(rv))
    for k in range(3): np.add.at(PI, ix[:, k], cc); np.add.at(nI, ix[:, k], 1)
    PI /= np.maximum(nI, 1)[:, None]; Wl = z['walls'] if 'walls' in z.files else np.zeros((0, 3, 3))
    WS = shapely.linestrings(np.stack([Wl[:, 0, :2], Wl[:, 1, :2]], 1)) if len(Wl) else None; WT_ = shapely.STRtree(WS) if WS is not None else None
    nearw = np.zeros(len(rv), bool)
    if WT_ is not None: nearw[np.unique(WT_.query(shapely.points(P[:, :2]), predicate='dwithin', distance=2.5)[0])] = True
    for i, nb in enumerate(tr.query_ball_point(P[:, :2], 2.5)):
        nb = np.asarray(nb); nb = nb[np.abs(P[nb, 2] - P[i, 2]) < 0.5]
        if nearw[i] and len(nb):
            hit = WT_.query(shapely.linestrings(np.stack([np.repeat(PI[i][None], len(nb), 0), PI[nb]], 1)), predicate='intersects')[0]
            nb = np.delete(nb, np.unique(hit))
        if len(nb) < 6: continue
        X = np.c_[P[nb, :2] - P[i, :2], np.ones(len(nb))]; c, *_ = np.linalg.lstsq(X, P[nb, 2], rcond=None); res[i] = abs(P[i, 2] - c[2])
        if res[i] > 0.06:
            zz = P[nb, 2]; thr = (zz.min() + zz.max()) / 2; lo_, hi_ = zz < thr, zz >= thr
            if lo_.sum() >= 3 and hi_.sum() >= 3 and zz[hi_].mean() - zz[lo_].mean() > 0.05:   # (two flat levels: a step - walled, or counted in road_steps - not a lump)
                rr = [np.abs(X[g_] @ np.linalg.lstsq(X[g_], zz[g_], rcond=None)[0] - zz[g_]).max() for g_ in (lo_, hi_)]
                if max(rr) < 0.04: step[i] = True
    bad = np.flatnonzero((res > 0.06) & ~step); lumps = []
    if len(bad):
        pr = cKDTree(P[bad, :2]).query_pairs(1.5, output_type='ndarray')
        pr = pr[np.abs(P[bad[pr[:, 0]], 2] - P[bad[pr[:, 1]], 2]) < 0.5] if len(pr) else pr
        nlab, lab = connected_components(sparse.coo_matrix((np.ones(len(pr)), (pr[:, 0], pr[:, 1])), shape=(len(bad), len(bad))) if len(pr) else sparse.coo_matrix((len(bad), len(bad))), directed=False)
        for c_ in range(nlab):
            kk = bad[lab == c_]
            if len(kk) >= 3: lumps.append((float(P[kk, 0].mean()), float(P[kk, 1].mean()), len(kk), round(float(res[kk].max()) * 100, 1), round(float(P[kk, 2].mean()), 2)))
    R['lumps'] = len(lumps)
    GR = unary_union(shapely.polygons(P3[(cls == 1) & gsel][:, :, :2]).tolist()).intersection(dom); GRM = unary_union(shapely.polygons(P3[np.isin(cls, (1, 3))][:, :, :2]).tolist()).intersection(dom)   # (recall: road or median at any level - the city's roadbed covers decks too)
    R['roadbed_precision'] = round(GR.intersection(RB.buffer(0.5)).area / max(GR.area, 1), 3); R['roadbed_recall'] = round(RB.intersection(GRM.buffer(0.5)).area / max(RB.area, 1), 3)
    # ground road heights against the DEM
    band = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_band.npz'); dem, bx0, bz0, res_ = band['dem'], float(band['x0']), float(band['z0']), float(band['res'])
    Pr = V[T[(cls == 1) & gsel]]; e1, e2 = Pr[:, 1, :2] - Pr[:, 0, :2], Pr[:, 2, :2] - Pr[:, 0, :2]; ar_ = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2   # (sampled by area, 4 per m2 - not per vertex: a finer triangulation mustn't move it)
    rg_ = np.random.default_rng(0); ti = np.repeat(np.arange(len(Pr)), rg_.poisson(ar_ * 4)); u_, v_ = rg_.random(len(ti)), rg_.random(len(ti)); f_ = u_ + v_ > 1; u_[f_], v_[f_] = 1 - u_[f_], 1 - v_[f_]
    GV = Pr[ti, 0] + u_[:, None] * (Pr[ti, 1] - Pr[ti, 0]) + v_[:, None] * (Pr[ti, 2] - Pr[ti, 0]); gv = np.flatnonzero(shapely.contains_xy(dom, GV[:, 0], GV[:, 1]))
    MM = pickle.loads((ROADMESH / 'out' / f'rm33_{A}_model.pkl').read_bytes())['lines']   # (only beside roads the scan measured at grade: not decks, not built after the scan - the 2017 DEM can't know them)
    SQ = np.vstack([np.asarray(m['Q']) for m in MM]); SB = np.concatenate([np.asarray(m['deck'], bool) | np.asarray(m.get('pscan', np.zeros(len(m['Q']), bool)), bool) for m in MM])
    gv = gv[~SB[cKDTree(SQ).query(GV[gv, :2])[1]]]
    i_ = np.clip(((GV[gv, 0] - bx0) / res_).astype(int), 0, dem.shape[1] - 1); j_ = np.clip(((GV[gv, 1] - bz0) / res_).astype(int), 0, dem.shape[0] - 1); dd = np.abs(GV[gv, 2] - dem[j_, i_]); dd = dd[np.isfinite(dd)]
    R['ground_dz_p50'] = round(float(np.median(dd)), 3) if len(dd) else None; R['ground_dz_p95'] = round(float(np.percentile(dd, 95)), 3) if len(dd) else None
    # where things are (for the viewer and the cases)
    loc = {'humps': hump, 'flags': runs, 'holes': [list(map(lambda v: round(v, 1), h[:2])) + [h[2]] for h in holes], 'seams': [[round(float(s[0]), 1), round(float(s[1]), 1)] for s in seam] + [[round(float(s[0]), 1), round(float(s[1]), 1)] for s in steps],
           'lumps': [list(map(lambda v: round(v, 1), q[:2])) + list(q[2:]) for q in lumps], 'median_in_lanes': np.round(med_pts, 1).tolist() + np.round(cc_[mon], 1).tolist() + np.round(cc_[ron], 1).tolist(), 'road_on_median': np.round(RON_PTS, 1).tolist(),
           'steep': np.round(P3[st][:, :, :2].mean(1), 1).tolist()}
    # cases: each a box where the listed counts must be 0
    CR = []
    for c in (json.loads(Path(cases).read_text()) if cases else []):
        if c['area'] != A: continue
        bx = c['box']; inb = lambda pts: [p for p in pts if bx[0] <= p[0] <= bx[2] and bx[1] <= p[1] <= bx[3]]
        got = {k: len(inb(loc[k] if k not in ('flags', 'humps') else [[f['x'], f['z']] for f in loc[k]])) for k in c['zero']}
        CR.append({'id': c['id'], 'what': c['what'], 'counts': got, 'pass': all(v == 0 for v in got.values())})
    R['cases_failed'] = sum(not c['pass'] for c in CR)
    return R, loc, CR

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('area'); ap.add_argument('mesh'); ap.add_argument('--out'); ap.add_argument('--cases', default=str(HERE / 'cases.json'))
    a = ap.parse_args(); R, loc, CR = run(a.area, a.mesh, a.cases)
    if a.out: Path(a.out).write_text(json.dumps({'metrics': R, 'cases': CR, 'where': loc}, indent=1))
    print(json.dumps(R)); [print(('PASS ' if c['pass'] else 'FAIL ') + c['id'], c['counts']) for c in CR]
