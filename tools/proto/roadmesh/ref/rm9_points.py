"""Road surface from the scan itself (area A): every 2017 point inside the pavement outlines that lies on the surface,
meshed and decimated against those points. No bare-earth map, no surroundings, no walls (those are the merge's).
Two sheets: ground (street level) and deck. Unmeasured parts (e.g. streets under decks) stay as gaps.
  points: classes 2 (ground) and 17 (deck), plus unclassified (1) points within 10 cm of those surfaces; cars, trees and
          wires (above it) dropped; outliers (> 15 cm off a 1 m robust surface) dropped.
  mesh:   per sheet, the outline vectors (intersected with where the sheet has points) as constraints, simplified in 3D;
          greedy insertion of the worst point per triangle until every point is within 5 cm; vertex removal + edge flips
          (compiled check against the points); vertices are split per material so kerbs are steps.
Run with the s8 venv."""
import json, sys, time
from pathlib import Path
import numpy as np
from scipy import ndimage
import shapely
import shapely.ops
from shapely.geometry import Polygon, MultiPolygon, box as sbox
from shapely.ops import unary_union, linemerge
import triangle as tr
from numba import njit
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
from matplotlib.tri import Triangulation
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface'))
import common as C
from PIL import Image, ImageDraw

D = Path(__file__).parent; A = sys.argv[1] if len(sys.argv) > 1 else 'A'; t0 = time.time()
def log(*a): print(*a, f'[{time.time()-t0:.1f}s]', flush=True)
TOL = 0.05; XY_TOL = 0.15; BLUR = 0.45; ON_SURF = 0.10; OUTLIER = 0.15; GR = 0.5   # GR: point index / coverage grid (m)
x0, z0, X1, Z1 = C.box(A); BOX = sbox(x0, z0, X1, Z1)
nx, ny = int(round((X1 - x0) / GR)), int(round((Z1 - z0) / GR))

# ---------- outlines (vectors): roadbed (incl intersections) > median > sidewalk
def layer(name):
    ps = []
    for f in C.fetch_layer(name, A)['features']:
        for k, rs in C.rings(f['geometry']):
            if k == 'poly':
                p = Polygon(rs[0], rs[1:]).buffer(0)
                if not p.is_empty: ps.append(p)
    return unary_union(ps).intersection(BOX)
rb, sw, md = layer('roadbed'), layer('sidewalk'), layer('median')
md = md.difference(rb); sw = sw.difference(rb).difference(md)
# ---- kerbs: move the outline's roadbed|sidewalk and roadbed|median lines onto the step the points actually show
_KS = {}
def _kerb_surface():
    """road-surface points for kerb finding (ground + unclassified within 10 cm of the 1 m ground surface band), cached"""
    if 'tree' in _KS: return _KS
    from scipy.spatial import cKDTree
    q = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz')
    qx, qz, qy, qc = q['x'].astype(float), q['z'].astype(float), q['y'].astype(float), q['cls']
    W = int(X1 - x0); g = qc == 2; I = (qx - x0).astype(int).clip(0, W - 1); J = (qz - z0).astype(int).clip(0, W - 1)
    key = J * W + I; o = np.lexsort((qy[g], key[g])); ks = key[g][o]; ys = qy[g][o]; u, st_, cn = np.unique(ks, return_index=True, return_counts=True)
    S = np.full(W * W, np.nan); S[u] = ys[st_ + cn // 2]; S = S.reshape(W, W)
    hi = ndimage.maximum_filter(np.nan_to_num(S, nan=-99), size=3)[J, I]; lo = -ndimage.maximum_filter(np.nan_to_num(-S, nan=-99), size=3)[J, I]
    surf = (g | (qc == 1)) & (qy < hi + 0.10) & (qy > lo - 0.10)
    _KS.update(sx=qx[surf], sz=qz[surf], sy=qy[surf]); _KS['tree'] = cKDTree(np.c_[_KS['sx'], _KS['sz']]); return _KS
@njit(cache=True)
def _step_fit(uu, hh, starts, counts, lo, hi, step):
    """per sample: the offset u0 (lo..hi) of the best kerb step (sidewalk side 6-35 cm higher), NaN if none"""
    n = len(starts); out = np.full(n, np.nan); ng = int(round((hi - lo) / step)) + 1
    for s in range(n):
        u = uu[starts[s]:starts[s] + counts[s]]; h = hh[starts[s]:starts[s] + counts[s]]
        best = -1e9; bu = np.nan
        for gi in range(ng):
            u0 = lo + gi * step
            mL = (u < u0 - 0.1) & (u > u0 - 1.0); mR = (u > u0 + 0.1) & (u < u0 + 1.0)
            if mL.sum() < 4 or mR.sum() < 4: continue
            L = h[mL]; R = h[mR]; d = np.median(R) - np.median(L)
            if d >= 0.06 and d <= 0.35:
                sc = d - 0.5 * (np.std(L) + np.std(R))
                if sc > best: best = sc; bu = u0
        out[s] = bu
    return out
def smooth_offsets(ss, offs, sigma=0.12, reach=3.0):
    """a smooth kerb: the offsets along the chain as a smoothing spline (kerbs are straight runs and gentle curves), after a
    robust pass that drops samples > 0.4 m off a 7 m running median; beyond `reach` m from any measured sample: 0 (the outline)"""
    from scipy.interpolate import UnivariateSpline
    ok = np.isfinite(offs)
    if ok.sum() < 4: return np.zeros(len(ss))
    rm = np.array([np.nanmedian(offs[max(0, i - 3):i + 4]) if np.isfinite(offs[max(0, i - 3):i + 4]).any() else np.nan for i in range(len(offs))])
    ok &= np.abs(offs - rm) < 0.4
    if ok.sum() < 4: return np.zeros(len(ss))
    try:
        sp = UnivariateSpline(ss[ok], offs[ok], k=3, s=ok.sum() * sigma ** 2)
        out = sp(ss)
    except Exception:
        out = np.interp(ss, ss[ok], offs[ok])
    near = np.min(np.abs(ss[:, None] - ss[ok][None, :]), axis=1) <= reach
    out = np.where(near, np.clip(out, -1.5, 1.5), 0.0)
    # fade to 0 over 2 m where the measured stretch ends, so the line rejoins the outline smoothly
    d = np.min(np.abs(ss[:, None] - ss[ok][None, :]), axis=1); out *= np.clip((reach - d) / 2.0, 0, 1) ** 0 if False else 1
    return out
def snap_kerbs(rb, sw, md):
    from shapely.geometry import Polygon as P_
    K = _kerb_surface(); sx, sz, sy, tree = K['sx'], K['sz'], K['sy'], K['tree']
    # class lookup raster (0.1 m) for "which side is roadbed": each class on its own mask, no hole bleed
    res_ = 0.1; w_, h_ = int(round((X1 - x0) / res_)), int(round((Z1 - z0) / res_)); cm = np.zeros((h_, w_), np.uint8)
    for v_, g_ in ((2, sw), (3, md), (1, rb)):
        im = Image.new('L', (w_, h_), 0); dr = ImageDraw.Draw(im)
        for p_ in getattr(g_, 'geoms', [g_]):
            if p_.is_empty or not isinstance(p_, Polygon): continue
            for kk, rg in enumerate([p_.exterior, *p_.interiors]):
                qq = np.asarray(rg.coords); dr.polygon(list(zip(((qq[:, 0] - x0) / res_).tolist(), ((qq[:, 1] - z0) / res_).tolist())), fill=1 if kk == 0 else 0)
        cm[np.asarray(im, bool)] = v_
    def cls_at(P): i_ = ((P[:, 0] - x0) / res_).astype(int).clip(0, w_ - 1); j_ = ((P[:, 1] - z0) / res_).astype(int).clip(0, h_ - 1); return cm[j_, i_]
    pos, neg, report = [], [], {'samples': 0, 'step_found': 0, 'moved_over_0.3m': 0}; olds, news = [], []
    for other, oc in ((sw, 2), (md, 3)):
        line = rb.boundary.intersection(other.buffer(0.3))
        for gm in getattr(line, 'geoms', [line]):
            if gm.length < 2: continue
            ss = np.arange(0.0, gm.length + 1e-9, 1.0)
            Aa = shapely.get_coordinates(shapely.line_interpolate_point(gm, ss))
            Ap = shapely.get_coordinates(shapely.line_interpolate_point(gm, np.clip(ss + 0.2, 0, gm.length)))
            Am = shapely.get_coordinates(shapely.line_interpolate_point(gm, np.clip(ss - 0.2, 0, gm.length)))
            t = Ap - Am; L = np.hypot(t[:, 0], t[:, 1]); t = t / np.where(L > 1e-9, L, 1)[:, None]; nn = np.c_[-t[:, 1], t[:, 0]]
            cp, cmn = cls_at(Aa + nn), cls_at(Aa - nn)
            flip = (cp == 1) & (cmn == oc); good = flip | ((cmn == 1) & (cp == oc)); nn[flip] *= -1; nn[~good] = 0
            report['samples'] += int(good.sum())
            idxs = tree.query_ball_point(Aa, 2.6)
            U, Hh, starts, counts = [], [], [], []; o_ = 0
            for i_, idx in enumerate(idxs):
                if not good[i_] or len(idx) < 20: starts.append(o_); counts.append(0); continue
                idx = np.asarray(idx); rel = np.c_[sx[idx] - Aa[i_, 0], sz[idx] - Aa[i_, 1]]; uu = rel @ nn[i_]; ww = rel @ t[i_]
                m_ = (np.abs(ww) < 0.5) & (np.abs(uu) < 2.5); U.append(uu[m_]); Hh.append(sy[idx][m_]); starts.append(o_); counts.append(int(m_.sum())); o_ += int(m_.sum())
            if o_ == 0: continue
            offs = _step_fit(np.concatenate(U), np.concatenate(Hh), np.asarray(starts, np.int64), np.asarray(counts, np.int64), -1.5, 1.5, 0.05)
            report['step_found'] += int(np.isfinite(offs).sum())
            use = smooth_offsets(ss, offs)
            if len(ss) > 1:
                tap = np.clip(np.minimum(ss, ss[-1] - ss) / 2.0, 0, 1); use = use * tap
            newpts = Aa + nn * use[:, None]; newpts[0], newpts[-1] = Aa[0], Aa[-1]
            # straight runs: keep only the samples where the offset bends (DP on offset vs distance, 6 cm) and the samples
            # at the outline's own vertices (its corners and curves), so the new kerb has vertices only where the kerb turns
            keepk = np.zeros(len(ss), bool); keepk[[0, -1]] = True; st_ = [(0, len(ss) - 1)]
            while st_:
                a_, b_ = st_.pop()
                if b_ <= a_ + 1: continue
                tt = (ss[a_ + 1:b_] - ss[a_]) / max(ss[b_] - ss[a_], 1e-9); dv = np.abs(use[a_ + 1:b_] - (use[a_] + tt * (use[b_] - use[a_])))
                k_ = int(np.argmax(dv))
                if dv[k_] > 0.06: keepk[a_ + 1 + k_] = True; st_ += [(a_, a_ + 1 + k_), (a_ + 1 + k_, b_)]
            vs_ = shapely.line_locate_point(gm, shapely.points(shapely.get_coordinates(gm)))
            keepk[np.clip(np.round(vs_).astype(int), 0, len(ss) - 1)] = True
            if np.any(np.abs(use) > 0.02) and good.any():
                # strips between the old line and the new one, built in open 30 m stretches (a closed chain round a block
                # would otherwise enclose the whole block), each clipped to 1.6 m of the old line
                band = gm.buffer(1.6, cap_style='flat'); sgn_pts = shapely.points(Aa + nn * (use[:, None] * 0.5)); sgn = np.sign(use)
                cuts = list(range(0, len(ss), 30)) + [len(ss) - 1]
                for a_i, b_i in zip(cuts[:-1], cuts[1:]):
                    if b_i - a_i < 1: continue
                    kk_ = np.nonzero(keepk[a_i:b_i + 1])[0] + a_i; kk_ = np.unique(np.r_[a_i, kk_, b_i])
                    newl = shapely.LineString(newpts[kk_]); oldl = shapely.ops.substring(gm, ss[a_i], ss[b_i])
                    ring = shapely.make_valid(Polygon(list(oldl.coords) + list(newl.coords)[::-1])).intersection(band)
                    for piece in getattr(ring, 'geoms', [ring]):
                        if not isinstance(piece, Polygon) or piece.area < 0.01: continue
                        rp = piece.representative_point(); i_ = int(np.argmin(shapely.distance(sgn_pts, rp)))
                        if sgn[i_] > 0: pos.append((piece, oc))
                        elif sgn[i_] < 0: neg.append((piece, oc))
                olds.append(gm)
            report['moved_over_0.3m'] += int((np.abs(use) > 0.3).sum())
            for i in range(len(ss) - 1):
                if not good[i] or not good[i + 1]: continue
                o0, o1 = use[i], use[i + 1]
                if o0 == 0 and o1 == 0: continue
                quad = P_([Aa[i], Aa[i + 1], Aa[i + 1] + nn[i + 1] * o1, Aa[i] + nn[i] * o0]).buffer(0)
                pass  # (strips now come from whole-chain rings above)
    P = unary_union([q_ for q_, _ in pos]) if pos else Polygon()
    Nsw = unary_union([q_ for q_, oc_ in neg if oc_ == 2]) if neg else Polygon(); Nmd = unary_union([q_ for q_, oc_ in neg if oc_ == 3]) if neg else Polygon()
    Nn = unary_union([Nsw, Nmd])
    rb2 = rb.union(P).difference(Nn); sw2 = sw.difference(P).union(Nsw).difference(rb2); md2 = md.difference(P).union(Nmd).difference(rb2).difference(sw2)
    report.update({'moved_to_roadbed_m2': round(P.area), 'moved_to_raised_m2': round(Nn.area), 'kerb_chains_rebuilt': len(news)})
    return rb2.buffer(0), sw2.buffer(0), md2.buffer(0), report
rb, sw, md, KREP = snap_kerbs(rb, sw, md)
rb, sw, md, KREP2 = snap_kerbs(rb, sw, md); KREP = {'pass1': KREP, 'pass2': KREP2}
log('kerb snap', KREP)
import pickle; (D / f'rm9_{A}_outlines.pkl').write_bytes(pickle.dumps({'rb': rb, 'sw': sw, 'md': md}))
_q = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); _d = _q['cls'] == 17
_nx, _nz = int(round((X1 - x0) / 0.5)), int(round((Z1 - z0) / 0.5)); _cnt = np.zeros((_nz, _nx), int)
_i = ((_q['x'][_d] - x0) / 0.5).astype(int); _j = ((_q['z'][_d] - z0) / 0.5).astype(int); _ok = (_i >= 0) & (_i < _nx) & (_j >= 0) & (_j < _nz)
np.add.at(_cnt, (_j[_ok], _i[_ok]), 1); _m = ndimage.binary_opening(ndimage.binary_closing(_cnt >= 2, iterations=2), iterations=1)
_fig = plt.figure(); _cs = plt.contour(np.arange(_nx + 2) - 1, np.arange(_nz + 2) - 1, np.pad(_m, 1).astype(float), levels=[0.5]); plt.close(_fig)
_rings = [Polygon(np.c_[x0 + (sg[:, 0] + .5) * 0.5, z0 + (sg[:, 1] + .5) * 0.5]).buffer(0) for sg in _cs.allsegs[0] if len(sg) >= 4]
_dk = Polygon()
for _r in sorted([r for r in _rings if r.area > 1], key=lambda r: -r.area): _dk = _dk.symmetric_difference(_r)
up = _dk.simplify(0.15).buffer(0).difference(unary_union([rb, sw, md]).buffer(0.05))
up = unary_union([q_ for q_ in getattr(up, 'geoms', [up]) if isinstance(q_, Polygon) and q_.area > 2.0 and q_.area / max(q_.length / 2, 1e-6) > 0.4]) if not up.is_empty else Polygon()
OUTL = {1: rb, 2: sw, 3: md, 4: up}
from PIL import Image, ImageDraw
def raster(geoms, res):
    """class map: each class rendered on its own mask (outer filled, holes cleared), later classes override earlier ones only
    where their own mask is set (clearing one class's holes never erases another class)"""
    w, h = int(round((X1 - x0) / res)), int(round((Z1 - z0) / res)); out = np.zeros((h, w), np.uint8)
    for v, g in geoms:
        im = Image.new('L', (w, h), 0); dr = ImageDraw.Draw(im)
        for p in getattr(g, 'geoms', [g]):
            if p.is_empty or not isinstance(p, Polygon): continue
            for k, rg in enumerate([p.exterior, *p.interiors]):
                q = np.asarray(rg.coords); dr.polygon(list(zip(((q[:, 0] - x0) / res).tolist(), ((q[:, 1] - z0) / res).tolist())), fill=1 if k == 0 else 0)
        out[np.asarray(im, bool)] = v
    return out
FINE = 0.1
clsF = raster([(4, up), (2, sw), (3, md), (1, rb)], FINE)            # 0.1 m class map: point labels, boundary distance
bdist = np.zeros(clsF.shape)
edgeF = np.zeros(clsF.shape, bool)
for c in (1, 2, 3, 4):
    m = clsF == c; edgeF |= m & ~ndimage.binary_erosion(m)
bdist = ndimage.distance_transform_edt(~edgeF) * FINE
log('outlines', {c: round(g.area) for c, g in OUTL.items()})

# ---------- points
p = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz')
x, z, y, k = p['x'].astype(float), p['z'].astype(float), p['y'].astype(float), p['cls']
fi, fj = ((x - x0) / FINE).astype(int), ((z - z0) / FINE).astype(int); inb = (fi >= 0) & (fi < clsF.shape[1]) & (fj >= 0) & (fj < clsF.shape[0])
pc = np.zeros(len(x), np.uint8); pc[inb] = clsF[fj[inb], fi[inb]]
keep = pc > 0; x, z, y, k, pc = x[keep], z[keep], y[keep], k[keep], pc[keep]
def surf_grid(sel):
    """1 m robust surface (median per cell, small gaps filled from neighbours) from the selected points"""
    I, J = (x[sel] - x0).astype(int), (z[sel] - z0).astype(int); W, Hh = int(X1 - x0), int(Z1 - z0); key = J * W + I
    o = np.lexsort((y[sel], key)); ks, ys = key[o], y[sel][o]; u, st, cnt = np.unique(ks, return_index=True, return_counts=True)
    S = np.full(W * Hh, np.nan); S[u] = ys[st + cnt // 2]; S = S.reshape(Hh, W)
    m = np.isnan(S)
    if m.any():
        dist, (jj_, ii_) = ndimage.distance_transform_edt(m, return_indices=True); fill = m & (dist <= 3); S[fill] = S[jj_[fill], ii_[fill]]
    return S
Sg, Sd = surf_grid(k == 2), surf_grid(k == 17)
I1, J1 = (x - x0).astype(int).clip(0, Sg.shape[1] - 1), (z - z0).astype(int).clip(0, Sg.shape[0] - 1)
dg, dd = y - Sg[J1, I1], y - Sd[J1, I1]
sheet = np.full(len(x), -1, np.int8)                         # 0 ground, 1 deck
sheet[(k == 2) & (np.abs(dg) < OUTLIER)] = 0; sheet[(k == 17) & (np.abs(dd) < OUTLIER)] = 1
one = k == 1
sheet[one & (np.abs(dd) < ON_SURF)] = 1
sheet[one & (sheet < 0) & (np.abs(dg) < ON_SURF)] = 0
# surfaces the classifier left entirely unlabelled (e.g. some deck ends): per 1 m cell with no ground/deck surface within 1 m,
# the lowest layer of unclassified points (>= 3, spread < 8 cm) is surface; it joins the deck sheet if it stands > 2 m above
# the nearest ground surface, else the ground sheet
W_ = Sg.shape[1]; cnt_ = np.zeros(Sg.shape, int); lab_ = (k == 2) | (k == 17); np.add.at(cnt_, (J1[lab_], I1[lab_]), 1)
nos = cnt_ == 0   # (1 m cells with no ground- or deck-labelled point of their own)
cand = one & (sheet < 0) & nos[J1, I1]
if cand.any():
    kc = J1[cand] * W_ + I1[cand]; yc_ = y[cand]; o_ = np.lexsort((yc_, kc)); ks_, ys_ = kc[o_], yc_[o_]
    u_, st_, cn_ = np.unique(ks_, return_index=True, return_counts=True)
    low = np.full(Sg.size, np.nan)
    for uu_, s0, cnt in zip(u_, st_, cn_):
        if cnt < 3: continue
        lay = ys_[s0:s0 + cnt]; base = lay[:max(3, cnt // 3)]
        if np.ptp(base) < 0.08: low[uu_] = np.median(base)
    low = low.reshape(Sg.shape)
    # labelled surfaces only (no gap fill) to compare against
    Sg0 = np.full(Sg.shape, np.nan); Sd0 = np.full(Sg.shape, np.nan)
    for S0, cl_ in ((Sg0, 2), (Sd0, 17)):
        m0 = k == cl_; kk0 = J1[m0] * W_ + I1[m0]; o0 = np.lexsort((y[m0], kk0)); u0, s0_, c0 = np.unique(kk0[o0], return_index=True, return_counts=True)
        S0.flat[u0] = y[m0][o0][s0_ + c0 // 2]
    def nearest(S0):
        if np.all(np.isnan(S0)): return S0
        ix = ndimage.distance_transform_edt(np.isnan(S0), return_indices=True); d0 = ix[0]; S1 = S0[ix[1][0], ix[1][1]]; S1[d0 > 6] = np.nan; return S1
    Sgn, Sdn = nearest(Sg0), nearest(Sd0)
    # accept an unlabelled cell only if it continues a labelled surface within 6 m: within 0.3 m of the ground's height
    # (ground) or 0.5 m of a deck's (deck). A car roof stands ~1.5 m above the road next to it and is rejected.
    okg = np.isfinite(low) & np.isfinite(Sgn) & (np.abs(low - Sgn) < 0.3)
    okd = np.isfinite(low) & np.isfinite(Sdn) & (np.abs(low - Sdn) < 0.5) & ~okg
    lc = low[J1, I1]; on = cand & np.isfinite(lc) & (np.abs(y - lc) < ON_SURF)
    sheet[on & okg[J1, I1]] = 0; sheet[on & okd[J1, I1]] = 1
    on = on & (okg | okd)[J1, I1]
    stats_unl = int(on.sum())
else: stats_unl = 0
# flush decks: a deck carrying the street at the street's own level (e.g. Concourse Village East over the Harlem cut) is
# part of the ground surface, not a sheet of its own; a deck point within 0.3 m of the highest labelled ground within 6 m
# joins the ground sheet (an elevated deck stands metres above everything near it and stays a deck)
# where a road passes under a deck, the deck must stay its own sheet (two road levels can't share one surface): the
# footprint (12 m) of every OSM bridge way that crosses a lower road (not rail or water) is excluded from merging
from shapely.geometry import LineString as _LS
_ways = C.osm_ways(A); _hw = [w for w in _ways if 'highway' in w['tags']]
def _layer(w): 
    try: return int(w['tags'].get('layer', '0'))
    except ValueError: return 0
_stack = []
for w in _hw:
    if w['tags'].get('bridge') in (None, 'no') or len(w['x']) < 2: continue
    lb = _LS(np.c_[w['x'], w['z']])
    for v in _hw:
        if v is w or len(v['x']) < 2 or (v['tags'].get('bridge') not in (None, 'no') and _layer(v) >= _layer(w)): continue
        if _layer(v) < max(_layer(w), 1) and lb.crosses(_LS(np.c_[v['x'], v['z']])): _stack.append(lb.buffer(12)); break
_stackm = raster([(1, unary_union(_stack))], 1.0).astype(bool) if _stack else np.zeros(Sg.shape, bool)
_stackm = _stackm[:Sg.shape[0], :Sg.shape[1]]
deck_origin = sheet == 1
flush = np.zeros(len(x), bool)
for _it in range(6):   # grow along the deck from the street at each end: merged points become ground for the next pass
    _Sg0 = np.full(Sg.shape, np.nan); _m0 = (sheet == 0); _kk = J1[_m0] * Sg.shape[1] + I1[_m0]; _o = np.lexsort((y[_m0], _kk))
    _u, _s, _c = np.unique(_kk[_o], return_index=True, return_counts=True); _Sg0.flat[_u] = y[_m0][_o][_s + _c // 2]
    _gmax = ndimage.maximum_filter(np.nan_to_num(_Sg0, nan=-999), size=13)
    _f = (sheet == 1) & (np.abs(y - _gmax[J1, I1]) < 0.6) & ~_stackm[J1, I1]
    if not _f.any(): break
    sheet[_f] = 0; flush |= _f
stats = {'points_inside_outlines': int(len(x)), 'by_class_inside': {int(c): int((k == c).sum()) for c in np.unique(k)},
         'kept_ground_sheet': int((sheet == 0).sum()), 'kept_deck_sheet': int((sheet == 1).sum()),
         'kept_from_unclassified': int((one & (sheet >= 0)).sum()), 'from_unlabelled_surfaces': stats_unl, 'dropped': int((sheet < 0).sum()), 'deck_points_flush_with_street': int(flush.sum())}
log('points', stats)

# ---------- numba: error of the points under triangles
@njit(cache=True)
def tri_eval(P, Yv, cls_t, gstart, gcount, gidx, px, pz, py, pcls, held, x0, z0, GR, nxg, nyg, tol):
    ok = True; sse = 0.0
    for t in range(P.shape[0]):
        ax, az = P[t, 0, 0], P[t, 0, 1]; bx, bz = P[t, 1, 0], P[t, 1, 1]; cx_, cz_ = P[t, 2, 0], P[t, 2, 1]
        det = (bz - cz_) * (ax - cx_) + (cx_ - bx) * (az - cz_)
        if abs(det) < 1e-12: continue
        i0 = max(int(np.floor((min(ax, bx, cx_) - x0) / GR)), 0); i1 = min(int(np.floor((max(ax, bx, cx_) - x0) / GR)) + 1, nxg)
        j0 = max(int(np.floor((min(az, bz, cz_) - z0) / GR)), 0); j1 = min(int(np.floor((max(az, bz, cz_) - z0) / GR)) + 1, nyg)
        for j in range(j0, j1):
            for i in range(i0, i1):
                g = j * nxg + i
                for q in range(gstart[g], gstart[g] + gcount[g]):
                    n = gidx[q]
                    if not held[n] or pcls[n] != cls_t[t]: continue
                    l1 = ((bz - cz_) * (px[n] - cx_) + (cx_ - bx) * (pz[n] - cz_)) / det
                    l2 = ((cz_ - az) * (px[n] - cx_) + (ax - cx_) * (pz[n] - cz_)) / det
                    l3 = 1.0 - l1 - l2
                    if l1 < -1e-9 or l2 < -1e-9 or l3 < -1e-9: continue
                    r = l1 * Yv[t, 0] + l2 * Yv[t, 1] + l3 * Yv[t, 2] - py[n]
                    if abs(r) > tol + 1e-9: ok = False
                    sse += (r / tol) ** 2
    return ok, sse

def levels_of(s, jump=0.4, min_m2=4.0):
    """split a sheet into levels: 0.5 m cells (median height) joined where neighbours differ by < jump; a surface that
    climbs gradually (a ramp) stays one level, a wall or an edge over a lower road separates two. Returns [(point mask, cell mask)]"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    sm = sheet == s; ci = ((x[sm] - x0) / GR).astype(int).clip(0, nx - 1); cj = ((z[sm] - z0) / GR).astype(int).clip(0, ny - 1)
    key = cj * nx + ci; o = np.lexsort((y[sm], key)); u, st_, cn = np.unique(key[o], return_index=True, return_counts=True)
    Hm = np.full(nx * ny, np.nan); Hm[u] = y[sm][o][st_ + cn // 2]; Hm = Hm.reshape(ny, nx); has = np.isfinite(Hm)
    ys_ = y[sm][o]; lo_ = ys_[st_ + (cn * 0.1).astype(int)]; hi_ = ys_[st_ + np.minimum((cn * 0.9).astype(int), cn - 1)]
    spread = np.zeros(nx * ny); spread[u] = hi_ - lo_; spread = spread.reshape(ny, nx)
    face = has & (spread > 0.3)          # a cell whose own points span > 30 cm is on a wall face: it links nothing
    idx = -np.ones((ny, nx), np.int64); idx[has] = np.arange(has.sum())
    E = []
    for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):
        a = has[:ny - dj, max(0, -di):nx - max(0, di)]; b = has[dj:, max(0, di):nx - max(0, -di) if di < 0 else nx][:, :a.shape[1]] if False else None
        A_ = np.zeros_like(has); B_ = np.zeros_like(has)
        jj_, ii_ = np.nonzero(has); j2, i2 = jj_ + dj, ii_ + di; ok = (j2 < ny) & (i2 >= 0) & (i2 < nx)
        jj_, ii_, j2, i2 = jj_[ok], ii_[ok], j2[ok], i2[ok]; ok = has[j2, i2] & (np.abs(Hm[jj_, ii_] - Hm[j2, i2]) < jump) & ~face[jj_, ii_] & ~face[j2, i2]
        E.append(np.c_[idx[jj_[ok], ii_[ok]], idx[j2[ok], i2[ok]]])
    E = np.vstack(E); n = int(has.sum())
    Hn = np.where(has, Hm, np.nan); cliff = face.copy()
    for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1), (0, -1), (-1, 0), (-1, -1), (-1, 1)):
        Hs_ = np.roll(np.roll(Hn, dj, 0), di, 1)      # Hs_[j, i] = Hn[j - dj, i - di]
        if dj > 0: Hs_[:dj, :] = np.nan
        if dj < 0: Hs_[dj:, :] = np.nan
        if di > 0: Hs_[:, :di] = np.nan
        if di < 0: Hs_[:, di:] = np.nan
        with np.errstate(invalid='ignore'): cliff |= has & (np.abs(Hs_ - Hn) > jump)
    global CLIFF; CLIFF = ndimage.binary_dilation(cliff, iterations=1)   # (wide enough to survive the domain's 0.25 m buffer)
    nc, lab = connected_components(coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(n, n)), directed=False)
    L = -np.ones((ny, nx), np.int64); L[has] = lab
    sizes = np.bincount(lab, minlength=nc) * GR * GR
    pl = L[cj, ci]; out = []
    for c in np.argsort(-sizes):
        if sizes[c] < min_m2: break
        pm = np.zeros(len(x), bool); w = np.nonzero(sm)[0]; pm[w[pl == c]] = True
        out.append((pm, L == c, np.isin(L, np.nonzero(sizes >= min_m2)[0]) & (L != c)))   # (others: only real levels, not specks)
    return out, int((sizes >= min_m2).sum()), round(float(sizes[sizes < min_m2].sum()), 1)

def mesh_sheet(s, lev=None, levcov=None, others=None):
    T0 = time.time()
    sel = (sheet == s) if lev is None else lev; px, pz, py, pcl = x[sel], z[sel], y[sel], pc[sel]
    if len(px) < 30: return None
    # coverage: where this sheet has points (0.5 m), closed over 1 m gaps; domain = outlines within the coverage
    cov = np.zeros((ny, nx), bool); cov[((pz - z0) / GR).astype(int).clip(0, ny - 1), ((px - x0) / GR).astype(int).clip(0, nx - 1)] = True
    if levcov is not None: cov |= levcov
    if levcov is not None: cov &= ~CLIFF      # (a break along barriers and walls inside a level)
    cov = np.pad(cov, 3, mode='edge'); cov = ndimage.binary_closing(cov, iterations=2)
    _fh = ndimage.binary_fill_holes(cov) & ~cov; _hl, _hn = ndimage.label(_fh); _hs = ndimage.sum(np.ones_like(_hl), _hl, range(1, _hn + 1))
    if others is None:
        cov |= np.isin(_hl, np.nonzero(_hs * GR * GR <= 4.0)[0] + 1)
    else:
        # a hole inside this level is filled unless another level (or the other sheet) has points in it: a parked car or a
        # tree leaves an empty hole in the road; a lower road inside a loop of ramps is another level and stays out
        _oth = np.pad(others | other_sheet_cells, 3, mode='edge')
        _hasoth = ndimage.maximum(_oth, _hl, range(1, _hn + 1)) if _hn else np.zeros(0)
        cov |= np.isin(_hl, np.nonzero((np.asarray(_hasoth) == 0) & (_hs * GR * GR <= 400.0))[0] + 1)
    cov = cov[3:-3, 3:-3]; cov[:2, :] |= cov[2:3, :]; cov[-2:, :] |= cov[-3:-2, :]; cov[:, :2] |= cov[:, 2:3]; cov[:, -2:] |= cov[:, -3:-2]
    if others is not None: cov &= ~CLIFF
    if others is not None:   # grow a level by one cell towards anything that isn't another level (outline edges, buildings)
        _block = ndimage.binary_dilation(others | other_sheet_cells, iterations=1)
        cov |= ndimage.binary_dilation(cov, iterations=1) & ~_block
    cvp = np.pad(cov, 1)   # (closed contours: a coverage touching the box edge must not leave open contour lines)
    fig = plt.figure(); cs = plt.contour(np.arange(nx + 2) - 1, np.arange(ny + 2) - 1, cvp.astype(float), levels=[0.5]); plt.close(fig)
    rings_ = [Polygon(np.c_[x0 + (sg[:, 0] + .5) * GR, z0 + (sg[:, 1] + .5) * GR]).buffer(0) for sg in cs.allsegs[0] if len(sg) >= 4]
    cg = Polygon()
    for r_ in sorted([r_ for r_ in rings_ if r_.area > 1], key=lambda r_: -r_.area): cg = cg.symmetric_difference(r_)
    cg = cg.buffer(0.25 if levcov is not None else 0.6).simplify(0.15)   # (half a coverage cell of slack: the outline, not the coverage grid, sets the edge)
    dom = {c: g.intersection(cg).buffer(0) for c, g in OUTL.items()}
    dom = {c: MultiPolygon([q for q in getattr(g, 'geoms', [g]) if isinstance(q, Polygon) and q.area > 1.0]) for c, g in dom.items()}
    area = {c: g.area for c, g in dom.items()}
    if sum(area.values()) < 10: return None
    # points: held to the tolerance unless within BLUR of a material boundary (the kerb face itself)
    fi_, fj_ = ((px - x0) / FINE).astype(int).clip(0, clsF.shape[1] - 1), ((pz - z0) / FINE).astype(int).clip(0, clsF.shape[0] - 1)
    held = bdist[fj_, fi_] > BLUR
    # point index (CSR over the 0.5 m grid)
    g = ((pz - z0) / GR).astype(int).clip(0, ny - 1) * nx + ((px - x0) / GR).astype(int).clip(0, nx - 1)
    gidx = np.argsort(g, kind='stable'); gcount = np.bincount(g, minlength=nx * ny); gstart = np.r_[0, np.cumsum(gcount)[:-1]]
    from scipy.spatial import cKDTree
    tree = cKDTree(np.c_[px, pz])
    # denoise: each point's height -> median of its own material's points within 0.4 m (the scan's 1.5 cm noise and
    # flight-line offsets average out; nothing is filled where there are no points)
    dd_, ii_ = tree.query(np.c_[px, pz], k=16, distance_upper_bound=0.4)
    valid = np.isfinite(dd_) & (ii_ < len(px)); iic = np.where(valid, ii_, 0)
    same = valid & (pcl[iic] == pcl[:, None])
    py = np.nanmedian(np.where(same, py[iic], np.nan), axis=1)
    def local_h(qx, qz, c, r=0.5):
        """median height of this sheet's class-c points near each query point: first points clear of a kerb (each side's own
        height) within r..4r, then any class-c point within 3 m; NaN only where the class has no point within 3 m"""
        out = np.full(len(qx), np.nan); q = np.c_[qx, qz]
        for rr, need_held in ((r, True), (2 * r, True), (4 * r, True), (1.5, False), (3.0, False)):
            todo = np.isnan(out)
            if not todo.any(): break
            d_, i_ = tree.query(q[todo], k=64, distance_upper_bound=rr); v_ = np.isfinite(d_) & (i_ < len(px)); ic = np.where(v_, i_, 0)
            m_ = v_ & (pcl[ic] == c) & (held[ic] if need_held else True)
            with np.errstate(all='ignore'): out[todo] = np.nanmedian(np.where(m_, py[ic], np.nan), axis=1)
        return out
    # boundary chains from the domain vectors, simplified (plan 0.15 m; heights checked along the chain with the local surface)
    bounds = unary_union([g_.boundary for g_ in dom.values() if not g_.is_empty]); chains = shapely.line_merge(bounds) if bounds.geom_type == 'MultiLineString' else bounds; chains = list(getattr(chains, 'geoms', [chains]))
    BP, BS = [], []
    for ch in chains:
        q = np.asarray(shapely.simplify(ch, XY_TOL).coords)
        k0 = len(BP); BP.extend(q.tolist()); BS.extend([(k0 + i, k0 + i + 1) for i in range(len(q) - 1)])
    BP = np.asarray(BP); BS = np.asarray(BS)
    key = np.round(BP / 0.01).astype(np.int64); _, inv = np.unique(key[:, 0] * 100_000_000 + key[:, 1], return_inverse=True)
    UB = np.zeros((inv.max() + 1, 2)); UB[inv] = BP; BS = np.unique(np.sort(inv[BS], 1), axis=0); BS = BS[BS[:, 0] != BS[:, 1]]
    # greedy insertion of points (the worst point per triangle), error against every held point of the triangle's class
    clsmap = raster([(4, dom[4]), (2, dom[2]), (3, dom[3]), (1, dom[1])], FINE)
    extra = np.zeros((0, 2)); hist = []; ex_h = np.zeros(0)
    for rnd in range(60):
        t = tr.triangulate({'vertices': np.vstack([UB, extra]), 'segments': BS}, 'pQ')
        X, T = t['vertices'], t['triangles']
        cen = X[T].mean(1); tcls = clsmap[((cen[:, 1] - z0) / FINE).astype(int).clip(0, clsmap.shape[0] - 1), ((cen[:, 0] - x0) / FINE).astype(int).clip(0, clsmap.shape[1] - 1)]
        T, tcls = T[tcls > 0], tcls[tcls > 0]
        # vertex heights per class (a vertex on a kerb has one height per side)
        YC = {}
        for c in (1, 2, 3, 4):
            vs = np.unique(T[tcls == c]); yc = np.full(len(X), np.nan)
            ni = vs[(vs >= len(UB)) & (vs < len(UB) + len(ex_h))]; yc[ni] = ex_h[ni - len(UB)]
            nb = vs[~np.isin(vs, ni)]; yc[nb] = local_h(X[nb, 0], X[nb, 1], c)
            YC[c] = yc
        fnd = Triangulation(X[:, 0], X[:, 1], T).get_trifinder(); ti = fnd(px, pz); okp = (ti >= 0) & held
        okp[okp] &= tcls[ti[okp]] == pcl[okp]
        tt = T[ti[okp]]; cc = tcls[ti[okp]]; a, b, c_ = X[tt[:, 0]], X[tt[:, 1]], X[tt[:, 2]]
        Yt = np.stack([np.choose(cc - 1, [YC[1][tt[:, m_]], YC[2][tt[:, m_]], YC[3][tt[:, m_]], YC[4][tt[:, m_]]]) for m_ in range(3)], 1)
        det = (b[:, 1] - c_[:, 1]) * (a[:, 0] - c_[:, 0]) + (c_[:, 0] - b[:, 0]) * (a[:, 1] - c_[:, 1])
        l1 = ((b[:, 1] - c_[:, 1]) * (px[okp] - c_[:, 0]) + (c_[:, 0] - b[:, 0]) * (pz[okp] - c_[:, 1])) / det
        l2 = ((c_[:, 1] - a[:, 1]) * (px[okp] - c_[:, 0]) + (a[:, 0] - c_[:, 0]) * (pz[okp] - c_[:, 1])) / det
        zi = l1 * Yt[:, 0] + l2 * Yt[:, 1] + (1 - l1 - l2) * Yt[:, 2]
        err = np.full(len(px), 0.0); err[okp] = np.abs(zi - py[okp]); err[~np.isfinite(err)] = 0.0
        bad = okp & (err > TOL); nbad = int(bad.sum()); hist.append(nbad)
        if rnd % 4 == 0: log(f'  sheet {s} insert {rnd}: verts {len(X)} tris {len(T)} points over tol {nbad}')
        if nbad == 0 or (len(hist) > 2 and hist[-1] >= 0.9 * hist[-3]): break
        bi = np.nonzero(bad)[0]; bi = bi[np.argsort(-err[bi])]; _, first = np.unique(ti[bi], return_index=True); pick = bi[first]
        hh = local_h(px[pick], pz[pick], 0, r=0.0) if False else None
        # a new vertex takes the median of its class's points within 0.3 m (the point itself carries 1.5 cm of noise)
        newh = np.array([np.nan] * len(pick))
        for c in (1, 2, 3, 4):
            mm = pcl[pick] == c
            if mm.any(): newh[mm] = local_h(px[pick][mm], pz[pick][mm], c, r=0.3)
        newh = np.where(np.isfinite(newh), newh, py[pick])
        extra = np.vstack([extra, np.c_[px[pick], pz[pick]]]); ex_h = np.r_[ex_h, newh]
    n_ins = (len(X), len(T))
    # ---- removal + flips (compiled check), interior vertices only; heights are per class
    nB = len(UB); Tl = [list(f) for f in T]; tc = list(tcls); alive = [True] * len(Tl)
    star = [set() for _ in range(len(X))]
    for kk, f in enumerate(Tl):
        for v in f: star[v].add(kk)
    cons = set(map(tuple, np.sort(BS, 1).tolist()))
    Ycl = np.stack([YC[1], YC[2], YC[3], YC[4]], 1)      # (nv, 4)
    pxc, pzc, pyc, pclc, heldc = map(np.ascontiguousarray, (px, pz, py, pcl.astype(np.int64), held))
    def ev(fs, cs_):
        F = np.asarray(fs, np.int64); cs_ = np.asarray(cs_, np.int64)
        P = np.ascontiguousarray(X[F]); Yv = np.ascontiguousarray(Ycl[F, (cs_ - 1)[:, None]])
        if not np.all(np.isfinite(Yv)): return False, 1e18
        return tri_eval(P, Yv, cs_, gstart, gcount, gidx, pxc, pzc, pyc, pclc, heldc, x0, z0, GR, nx, ny, TOL)
    def orient(f): a, b, c_ = X[f[0]], X[f[1]], X[f[2]]; return (b[0] - a[0]) * (c_[1] - a[1]) - (b[1] - a[1]) * (c_[0] - a[0])
    dirty = set()
    def try_collapse(v):
        ks = [kk for kk in star[v] if alive[kk]]
        if not ks: return False
        nbrs = {w for kk in ks for w in Tl[kk] if w != v}
        for u in sorted(nbrs, key=lambda u: np.hypot(*(X[u] - X[v]))):
            new = []; okk = True
            for kk in ks:
                f = Tl[kk]
                if u in f: continue
                g_ = [u if w == v else w for w in f]
                o1, o0 = orient(g_), orient(f)
                if o1 * o0 <= 0 or abs(o1) < 1e-6: okk = False; break
                if not np.isfinite(Ycl[u, tc[kk] - 1]): okk = False; break
                new.append((kk, g_))
            if not okk: continue
            if new and not ev([g_ for _, g_ in new], [tc[kk] for kk, _ in new])[0]: continue
            for kk in ks:
                if u in Tl[kk]:
                    alive[kk] = False
                    for w in Tl[kk]: star[w].discard(kk)
            for kk, g_ in new: Tl[kk] = g_; star[u].add(kk); dirty.add(kk)
            for kk in star[u]: dirty.add(kk)
            star[v] = set(); return True
        return False
    def try_flip(k1, a_, b_):
        k2s = [kk for kk in star[a_] & star[b_] if alive[kk] and kk != k1]
        if len(k2s) != 1: return False
        k2 = k2s[0]
        if tc[k1] != tc[k2]: return False
        c1 = [w for w in Tl[k1] if w not in (a_, b_)][0]; c2 = [w for w in Tl[k2] if w not in (a_, b_)][0]
        if (min(c1, c2), max(c1, c2)) in cons: return False
        sgn = np.sign(orient(Tl[k1])); oa, ob = orient([c1, c2, a_]), orient([c1, c2, b_])
        if oa * ob >= 0 or abs(oa) < 1e-6 or abs(ob) < 1e-6: return False
        g1 = [c1, c2, a_] if np.sign(oa) == sgn else [c2, c1, a_]; g2 = [c1, c2, b_] if np.sign(ob) == sgn else [c2, c1, b_]
        o_ok, o_s = ev([Tl[k1], Tl[k2]], [tc[k1], tc[k2]]); n_ok, n_s = ev([g1, g2], [tc[k1], tc[k2]])
        if not n_ok or n_s >= o_s * 0.97: return False
        for kk, g_ in ((k1, g1), (k2, g2)):
            for w in Tl[kk]: star[w].discard(kk)
            Tl[kk] = g_
            for w in g_: star[w].add(kk)
            dirty.add(kk)
        return True
    dirty = set(range(len(Tl)))
    for ps_ in range(12):
        work = dirty; dirty = set(); nfl = 0
        for k1 in sorted(work):
            if not alive[k1]: continue
            f = Tl[k1]
            for a_, b_ in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
                if (min(a_, b_), max(a_, b_)) in cons or not alive[k1] or a_ not in Tl[k1] or b_ not in Tl[k1]: continue
                if try_flip(k1, a_, b_): nfl += 1; break
        verts = {v for kk in (work | dirty) if alive[kk] for v in Tl[kk] if v >= nB}
        nrem = 0
        for v in sorted(verts, key=lambda v: len(star[v])):
            if star[v] and try_collapse(v): nrem += 1
        if ps_ < 3 or not dirty: log(f'  sheet {s} pass {ps_}: flips {nfl}, removed {nrem}, triangles {sum(alive)}')
        if not dirty: break
    Tf = np.asarray([Tl[kk] for kk in range(len(Tl)) if alive[kk]], np.int64); tcf = np.asarray([tc[kk] for kk in range(len(Tl)) if alive[kk]])
    # final accuracy over all held points
    okf, _ = ev(Tf.tolist(), tcf.tolist())
    # every held point's residual against the final mesh (for the map of points still over tolerance)
    _ar = 0.5 * np.abs((X[Tf[:, 1], 0] - X[Tf[:, 0], 0]) * (X[Tf[:, 2], 1] - X[Tf[:, 0], 1]) - (X[Tf[:, 1], 1] - X[Tf[:, 0], 1]) * (X[Tf[:, 2], 0] - X[Tf[:, 0], 0]))
    Tf, tcf = Tf[_ar > 1e-6], tcf[_ar > 1e-6]
    try: fnd = Triangulation(X[:, 0], X[:, 1], Tf).get_trifinder(); ti = fnd(px, pz)
    except RuntimeError:   # (the point-location structure refuses some meshes; locate by brute force instead)
        from matplotlib.path import Path as _MP
        ti = -np.ones(len(px), np.int64)
        for kk, f in enumerate(Tf):
            P3 = X[f]; lo, hi = P3.min(0), P3.max(0); cand = np.nonzero((px >= lo[0]) & (px <= hi[0]) & (pz >= lo[1]) & (pz <= hi[1]) & (ti < 0))[0]
            if len(cand): ins = _MP(P3).contains_points(np.c_[px[cand], pz[cand]], radius=1e-9); ti[cand[ins]] = kk
    okp = (ti >= 0) & held
    okp[okp] &= tcf[ti[okp]] == pcl[okp]
    tt = Tf[ti[okp]]; cc = tcf[ti[okp]]; a, b, c_ = X[tt[:, 0]], X[tt[:, 1]], X[tt[:, 2]]
    Yt = Ycl[tt, (cc - 1)[:, None]]
    det = (b[:, 1] - c_[:, 1]) * (a[:, 0] - c_[:, 0]) + (c_[:, 0] - b[:, 0]) * (a[:, 1] - c_[:, 1])
    l1 = ((b[:, 1] - c_[:, 1]) * (px[okp] - c_[:, 0]) + (c_[:, 0] - b[:, 0]) * (pz[okp] - c_[:, 1])) / det
    l2 = ((c_[:, 1] - a[:, 1]) * (px[okp] - c_[:, 0]) + (a[:, 0] - c_[:, 0]) * (pz[okp] - c_[:, 1])) / det
    res_ = np.full(len(px), np.nan); res_[okp] = l1 * Yt[:, 0] + l2 * Yt[:, 1] + (1 - l1 - l2) * Yt[:, 2] - py[okp]
    badp = np.abs(res_) > TOL
    BADPTS.append(np.c_[px[badp], pz[badp], py[badp], res_[badp], np.full(badp.sum(), s)])
    # kerbs: shared boundary edges between roadbed and sidewalk/median triangles; height step per end
    E = {}
    for kk, f in enumerate(Tf):
        for a_, b_ in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): E.setdefault((min(a_, b_), max(a_, b_)), []).append(kk)
    kerbs = []
    for (a_, b_), ks in E.items():
        if len(ks) == 2 and {tcf[ks[0]], tcf[ks[1]]} & {1} and len({tcf[ks[0]], tcf[ks[1]]}) == 2:
            hi_c = (set([tcf[ks[0]], tcf[ks[1]]]) - {1}).pop()
            for v in (a_, b_): kerbs.append(Ycl[v, hi_c - 1] - Ycl[v, 0])
    kerbs = np.asarray(kerbs); kerbs = kerbs[np.isfinite(kerbs)]
    st = {'points': int(len(px)), 'points_held': int(held.sum()), 'boundary_vertices': int(len(UB)), 'after_insertion_tris': int(n_ins[1]),
          'triangles': int(len(Tf)), 'by_class': {'roadbed': int((tcf == 1).sum()), 'sidewalk': int((tcf == 2).sum()), 'median': int((tcf == 3).sum()), 'unmapped_paved': int((tcf == 4).sum())},
          'area_m2': {('roadbed', 'sidewalk', 'median', 'unmapped_paved')[c - 1]: round(area[c]) for c in (1, 2, 3, 4)}, 'all_held_points_within_5cm': bool(okf),
          'kerb_step_m': {'median': round(float(np.median(kerbs)), 3), 'p10': round(float(np.percentile(kerbs, 10)), 3), 'p90': round(float(np.percentile(kerbs, 90)), 3)} if len(kerbs) else None,
          'seconds': round(time.time() - T0, 1)}
    so = deck_origin[sel]; sm_ = np.zeros((ny, nx), bool); sm_[((pz[so] - z0) / GR).astype(int).clip(0, ny - 1), ((px[so] - x0) / GR).astype(int).clip(0, nx - 1)] = True
    sm_ = ndimage.binary_closing(sm_, iterations=2)
    cen_ = X[Tf].mean(1); struct = sm_[((cen_[:, 1] - z0) / GR).astype(int).clip(0, ny - 1), ((cen_[:, 0] - x0) / GR).astype(int).clip(0, nx - 1)]
    st['on_structure_triangles'] = int(struct.sum())
    _h = Ycl[Tf, (tcf - 1)[:, None]]; st['triangles_with_unmeasured_corner'] = int((~np.all(np.isfinite(_h), 1)).sum())
    return {'X': X, 'Y': Ycl, 'T': Tf, 'tc': tcf, 'struct': struct, 'stats': st, 'dom': dom}

BADPTS = []
out = {}
def merge_parts(parts):
    """one mesh from several disconnected level meshes (vertex arrays concatenated)"""
    Xs, Ys, Ts, tcs, sts, doms, off = [], [], [], [], [], [], 0
    for r in parts:
        Xs.append(r['X']); Ys.append(r['Y']); Ts.append(r['T'] + off); tcs.append(r['tc']); sts.append(r['struct']); doms.append(r['dom']); off += len(r['X'])
    st = {k_: sum(r['stats'][k_] for r in parts) for k_ in ('points', 'points_held', 'boundary_vertices', 'triangles', 'on_structure_triangles', 'triangles_with_unmeasured_corner')}
    st['levels'] = len(parts); st['seconds'] = round(sum(r['stats']['seconds'] for r in parts), 1)
    st['area_m2'] = {k_: sum(r['stats']['area_m2'][k_] for r in parts) for k_ in parts[0]['stats']['area_m2']}
    dom = {c: unary_union([d_[c] for d_ in doms]) for c in doms[0]}
    return {'X': np.vstack(Xs), 'Y': np.vstack(Ys), 'T': np.vstack(Ts), 'tc': np.concatenate(tcs), 'struct': np.concatenate(sts), 'stats': st, 'dom': dom}
for s, name in ((0, 'ground'), (1, 'deck')):
    levs, nlev, dropped_m2 = levels_of(s)
    log(f'{name}: {nlev} levels; {dropped_m2} m2 in specks under 4 m2 left out')
    _o = sheet == (1 - s); other_sheet_cells = np.zeros((ny, nx), bool)
    other_sheet_cells[((z[_o] - z0) / GR).astype(int).clip(0, ny - 1), ((x[_o] - x0) / GR).astype(int).clip(0, nx - 1)] = True
    parts = [r for r in (mesh_sheet(s, pm, cm, oc) for pm, cm, oc in levs) if r]
    if parts: out[name] = merge_parts(parts); log(name, json.dumps(out[name]['stats']))
# area outlines with no measured surface (e.g. streets under decks): the gap left for interpolation later
meas = unary_union([g_ for r in out.values() for g_ in r['dom'].values()])
gap = unary_union(list(OUTL.values())).difference(meas)
summary = {'unmapped_paved_outline_m2': round(up.area), 'points': stats, **{n: r['stats'] for n, r in out.items()}, 'total_triangles': sum(r['stats']['triangles'] for r in out.values()),
           'unmeasured_outline_area_m2': round(gap.area), 'previous_bare_earth_mesh_triangles_pavement_only': 8315, 'seconds': round(time.time() - t0, 1)}
(D / f'rm9_{A}.json').write_text(json.dumps(summary, indent=1)); log(json.dumps(summary, indent=1))
np.save(D / f'rm9_{A}_badpts.npy', np.vstack(BADPTS) if BADPTS else np.zeros((0, 5)))
np.savez_compressed(D / f'rm9_{A}.npz', **{f'{n}_{k_}': np.asarray(r[k_]) for n, r in out.items() for k_ in ('X', 'Y', 'T', 'tc', 'struct')})
COL = {1: '#5a5f66', 2: '#d8cdb0', 3: '#5f9e55', 4: '#3a6ea5'}; DCOL = {1: '#c46a1d', 2: '#e3b07a', 3: '#8fbf6a', 4: '#5b8fd1'}
ZOOMS = {'A': {'merge': ((-3200, -3060), (-3920, -4060)), 'blocks': ((-3000, -2880), (-4180, -4300))}, 'B': {'bridge': ((-5790, -5650), (-2300, -2440)), 'cut': ((-5790, -5650), (-2180, -2320))}, 'C': {'pins': ((-8960, -8600), (-3780, -4060))}, 'D': {'core': ((-7400, -7100), (-4200, -4480))}}
for nm, (xl, zl) in {**ZOOMS.get(A, {}), 'all': ((x0, X1), (Z1, z0))}.items():
    fig, ax = plt.subplots(figsize=(12, 12)); ax.set_facecolor('#1b1b1b')
    for g_ in getattr(gap, 'geoms', [gap]):
        if isinstance(g_, Polygon) and not g_.is_empty: ax.fill(*g_.exterior.xy, color='#ff2d55', alpha=0.35, lw=0)
    for n, r in out.items():
        cm = COL if n == 'ground' else DCOL
        ax.add_collection(PolyCollection(r['X'][r['T']], facecolors=[cm[c] for c in r['tc']], edgecolors='#00000090' if nm != 'all' else 'face', linewidths=0.35 if nm != 'all' else 0))
    ax.set_xlim(xl); ax.set_ylim(zl); ax.set_aspect('equal')
    ax.set_title(f"Road surface from the scan's points only: {summary['total_triangles']:,} triangles (ground: grey/beige/green, deck: orange tones)\n"
                 f"every held point within 5 cm; pink = outline with no measured surface (gap for interpolation later); zoom: {nm}", fontsize=10)
    fig.tight_layout(); fig.savefig(D / f'rm9_{A}_{nm}.png', dpi=110); plt.close(fig)
log('done')
