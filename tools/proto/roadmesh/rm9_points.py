"""Road surface from the scan itself (area A): every 2017 point inside the pavement outlines that lies on the surface,
meshed and decimated against those points. No bare-earth map, no surroundings, no walls (those are the merge's).
Two sheets: ground (street level) and deck. Unmeasured parts (e.g. streets under decks) stay as gaps.
  points: classes 2 (ground) and 17 (deck), plus unclassified (1) points within 10 cm of those surfaces; cars, trees and
          wires (above it) dropped; outliers (> 15 cm off a 1 m robust surface) dropped.
  mesh:   per sheet, the outline vectors (intersected with where the sheet has points) as constraints, simplified in 3D;
          greedy insertion of the worst point per triangle until every point is within 5 cm; vertex removal + edge flips
          (compiled check against the points); vertices are split per material so kerbs are steps.
Run with the s8 venv (see run.sh: build roadmesh_rs first).
Speed (2026-12-09): the meshing core (insertion, removal + flips, the error kernel, local heights, denoise) and the kerb
profiles, per-cell medians and held-point test are in Rust (roadmesh_rs/); levels of both sheets are meshed in parallel
while Python prepares the next one. ref/rm9_points.py is the all-Python original this was checked against (parity.py)."""
import json, sys, time
from pathlib import Path
import numpy as np
from scipy import ndimage
import shapely
import shapely.ops
from shapely.geometry import Polygon, MultiPolygon, box as sbox
from shapely.ops import unary_union, linemerge
import triangle as tr
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
from matplotlib.tri import Triangulation
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface'))
import common as C
from PIL import Image, ImageDraw
import roadmesh_rs as RS
import contourpy
def contour05(xs, ys, m):
    """the 0.5 contour lines of a mask, as plt.contour(...).allsegs[0] (same generator and settings, no figure)"""
    return contourpy.contour_generator(xs, ys, m.astype(float), name='mpl2014', corner_mask=True, line_type='SeparateCode').lines(0.5)[0]

D = Path(__import__('os').environ.get('RM_OUT', Path(__file__).parent / 'out')); D.mkdir(exist_ok=True); A = sys.argv[1] if len(sys.argv) > 1 else 'A'; t0 = time.time()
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
_PTS = {}
def pts_file():
    """the area's 2017 points (x, z, y as float, cls), read once"""
    if not _PTS:
        q = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz')
        _PTS.update(x=q['x'].astype(float), z=q['z'].astype(float), y=q['y'].astype(float), cls=q['cls'])
    return _PTS
def cellq(key, vals, n, fr=(0.5,)):
    """per-cell order statistics (rm9's lexsort idiom: the value at sorted index int(count * f)), NaN where empty; (n, len(fr))"""
    n2 = max(n, int(key.max()) + 1) if len(key) else n
    return RS.cell_quantiles(np.ascontiguousarray(key, np.int64), np.ascontiguousarray(vals, float), n2, list(fr))[:n]
_KS = {}
def _kerb_surface():
    """road-surface points for kerb finding (ground + unclassified within 10 cm of the 1 m ground surface band), cached"""
    if 'grid' in _KS: return _KS
    q = pts_file(); qx, qz, qy, qc = q['x'], q['z'], q['y'], q['cls']
    W = int(X1 - x0); g = qc == 2; I = (qx - x0).astype(int).clip(0, W - 1); J = (qz - z0).astype(int).clip(0, W - 1)
    key = J * W + I; S = cellq(key[g], qy[g], W * W)[:, 0].reshape(W, W)
    hi = ndimage.maximum_filter(np.nan_to_num(S, nan=-99), size=3)[J, I]; lo = -ndimage.maximum_filter(np.nan_to_num(-S, nan=-99), size=3)[J, I]
    surf = (g | (qc == 1)) & (qy < hi + 0.10) & (qy > lo - 0.10)
    _KS['grid'] = RS.PointGrid(qx[surf], qz[surf], qy[surf]); return _KS
def smooth_offsets(ss, offs, sigma=0.12, reach=3.0):
    """a smooth kerb: the offsets along the chain as a smoothing spline (kerbs are straight runs and gentle curves), after a
    robust pass that drops samples > 0.4 m off a 7 m running median; beyond `reach` m from any measured sample: 0 (the outline)"""
    from scipy.interpolate import UnivariateSpline
    ok = np.isfinite(offs)
    if ok.sum() < 4: return np.zeros(len(ss))
    with np.errstate(all='ignore'), __import__('warnings').catch_warnings():
        __import__('warnings').simplefilter('ignore')
        rm = np.nanmedian(np.lib.stride_tricks.sliding_window_view(np.pad(offs, 3, constant_values=np.nan), 7), axis=1)   # (7-sample running median)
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
def run_offsets(ss, offs, gm, pen=3.0, reach=3.0):
    """a manufactured kerb on the measured step: the offsets along the city line as few straight pieces as possible (segmented
    least squares, >= 15 measured samples per piece, each new piece costs 3 m2 of squared misfit: only a sustained change of
    kerb line starts one), blended over ~3 m between pieces; beyond `reach` m from any measured sample the city line itself.
    Errs on the side of oversmoothing: kerbs are built straight, roads are a defined width"""
    ok = np.isfinite(offs)
    if ok.sum() < 4: return np.zeros(len(ss))
    with np.errstate(all='ignore'), __import__('warnings').catch_warnings():
        __import__('warnings').simplefilter('ignore')
        rm = np.nanmedian(np.lib.stride_tricks.sliding_window_view(np.pad(offs, 3, constant_values=np.nan), 7), axis=1)
    ok &= np.abs(offs - rm) < 0.4
    xs, ys = ss[ok], offs[ok]; n = len(xs)
    if n < 4: return np.zeros(len(ss))
    c1 = np.r_[0, np.cumsum(np.ones(n))]; cx = np.r_[0, np.cumsum(xs)]; cy = np.r_[0, np.cumsum(ys)]; cxx = np.r_[0, np.cumsum(xs * xs)]; cxy = np.r_[0, np.cumsum(xs * ys)]; cyy = np.r_[0, np.cumsum(ys * ys)]
    def fitc(i, j):   # samples i..j-1: least-squares line, its SSE
        m = c1[j] - c1[i]; sx = cx[j] - cx[i]; sy = cy[j] - cy[i]; sxx = cxx[j] - cxx[i]; sxy = cxy[j] - cxy[i]; syy = cyy[j] - cyy[i]
        d = m * sxx - sx * sx
        if m < 2 or d < 1e-9: return (syy - sy * sy / max(m, 1)), 0.0, sy / max(m, 1)
        k = (m * sxy - sx * sy) / d; b0 = (sy - k * sx) / m; return max(syy - 2 * k * sxy - 2 * b0 * sy + k * k * sxx + 2 * k * b0 * sx + m * b0 * b0, 0.0), k, b0
    MINP = 15; best = np.full(n + 1, np.inf); best[0] = 0.0; arg = np.zeros(n + 1, int)
    for j in range(MINP, n + 1):
        for i in range(0, j - MINP + 1):
            if not np.isfinite(best[i]): continue
            v = best[i] + fitc(i, j)[0] + pen
            if v < best[j]: best[j] = v; arg[j] = i
    if not np.isfinite(best[n]): return np.zeros(len(ss))
    cuts = [n]
    while cuts[-1] > 0: cuts.append(arg[cuts[-1]])
    cuts = cuts[::-1]; out = np.zeros(len(ss)); edges_ = [xs[0] - reach] + [(xs[cuts[q] - 1] + xs[cuts[q]]) / 2 for q in range(1, len(cuts) - 1)] + [xs[-1] + reach]
    for q in range(len(cuts) - 1):
        _, k, b0 = fitc(cuts[q], cuts[q + 1]); m_ = (ss >= edges_[q]) & (ss <= edges_[q + 1]); out[m_] = k * ss[m_] + b0
    near = np.min(np.abs(ss[:, None] - xs[None, :]), axis=1) <= reach; out[~near] = 0.0
    from scipy.ndimage import gaussian_filter1d as _g1
    return np.clip(_g1(out, 3.0, mode='nearest'), -1.5, 1.5)
def snap_kerbs(rb, sw, md):
    from shapely.geometry import Polygon as P_
    K = _kerb_surface(); kgrid = K['grid']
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
            # profile across the kerb per sample (points within 0.5 m along, 2.5 m across; >= 20 points within 2.6 m) and its
            # best step (Rust: the gather and rm9's _step_fit)
            offs = kgrid.kerb_offsets(np.ascontiguousarray(Aa), np.ascontiguousarray(t), np.ascontiguousarray(nn), good, -1.5, 1.5, 0.05)
            if not np.isfinite(offs).any(): continue
            report['step_found'] += int(np.isfinite(offs).sum())
            use = run_offsets(ss, offs, gm)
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
_q = pts_file(); _d = _q['cls'] == 17
_nx, _nz = int(round((X1 - x0) / 0.5)), int(round((Z1 - z0) / 0.5)); _cnt = np.zeros((_nz, _nx), int)
_i = ((_q['x'][_d] - x0) / 0.5).astype(int); _j = ((_q['z'][_d] - z0) / 0.5).astype(int); _ok = (_i >= 0) & (_i < _nx) & (_j >= 0) & (_j < _nz)
np.add.at(_cnt, (_j[_ok], _i[_ok]), 1); _m = ndimage.binary_opening(ndimage.binary_closing(_cnt >= 2, iterations=2), iterations=1)
_rings = [Polygon(np.c_[x0 + (sg[:, 0] + .5) * 0.5, z0 + (sg[:, 1] + .5) * 0.5]).buffer(0) for sg in contour05(np.arange(_nx + 2) - 1, np.arange(_nz + 2) - 1, np.pad(_m, 1)) if len(sg) >= 4]
_dk = Polygon()
for _r in sorted([r for r in _rings if r.area > 1], key=lambda r: -r.area): _dk = _dk.symmetric_difference(_r)
TS = layer('transport_struct')   # (city 'Transportation Structures': highway structures the roadbed layer leaves out)
up = unary_union([_dk.simplify(0.15).buffer(0), TS]).difference(unary_union([rb, sw, md]).buffer(0.05))
up = unary_union([q_ for q_ in getattr(up, 'geoms', [up]) if isinstance(q_, Polygon) and q_.area > 2.0 and q_.area / max(q_.length / 2, 1e-6) > 0.4]) if not up.is_empty else Polygon()
if __import__('os').environ.get('RM9_MODEL'):   # (road model: ground roads without kerbs are their drawn outline; city roadbed that is theirs but outside it is trimmed)
    import pickle as _pk; _MG = _pk.loads((D / f'rm33_{A}_model.pkl').read_bytes()); _G, _TR = _MG['ground_polys'], _MG['ground_trim']
    _PT = _MG.get('postscan_trim', Polygon()); rb = rb.difference(_PT); sw = sw.difference(_MG.get('postscan_trim_sw', Polygon()))   # (under a bridge built after the scan: the old roadbed is no road; sidewalks there are still real)
    rb = rb.difference(_TR).union(_G).buffer(0); sw = sw.difference(_G).buffer(0); md = md.difference(_G).buffer(0); up = up.difference(_G).buffer(0)   # (up keeps deck coverage: not trimmed)
OUTL = {1: rb, 2: sw, 3: md, 4: up}
import pickle; (D / f'rm9_{A}_outlines.pkl').write_bytes(pickle.dumps({'rb': rb, 'sw': sw, 'md': md, 'up': up}))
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
OUTL_GR = raster([(1, unary_union(list(OUTL.values())))], GR).astype(bool)   # (outline on the coverage grid)
# road model (rm33, RM9_MODEL=1): the deck sheet is meshed inside the decks' own road outlines (drawn from the deck points), not
# the city outlines, which on a bridge are the roads below it; everything on a deck is roadbed
MODEL_DECK = None
if __import__('os').environ.get('RM9_MODEL'):
    import pickle as _pk; _MD = _pk.loads((D / f'rm33_{A}_model.pkl').read_bytes()); MODEL_DECK = _MD['deck_polys']; DCH = _MD.get('deck_chunks', [])
    DECK_GR = raster([(1, MODEL_DECK)], GR).astype(bool)
clsF = raster([(4, up), (2, sw), (3, md), (1, rb)], FINE)            # 0.1 m class map: point labels, boundary distance
log('outlines', {c: round(g.area) for c, g in OUTL.items()})

# ---------- points
p = pts_file()
x, z, y, k = p['x'], p['z'], p['y'], p['cls']
fi, fj = ((x - x0) / FINE).astype(int), ((z - z0) / FINE).astype(int); inb = (fi >= 0) & (fi < clsF.shape[1]) & (fj >= 0) & (fj < clsF.shape[0])
pc = np.zeros(len(x), np.uint8); pc[inb] = clsF[fj[inb], fi[inb]]
INDECK = np.zeros(len(x), bool)
if MODEL_DECK is not None:   # (points inside the decks' own outlines are kept, whatever the city outlines below say)
    _DF = raster([(1, MODEL_DECK)], FINE).astype(bool); INDECK[inb] = _DF[fj[inb], fi[inb]]; pc[INDECK & (pc == 0)] = 4
keep = pc > 0; x, z, y, k, pc, INDECK = x[keep], z[keep], y[keep], k[keep], pc[keep], INDECK[keep]; _PTS.clear()
# held: points more than BLUR from a material boundary (the kerb face itself is not held to the tolerance); rm9 took
# distance_transform_edt of the 0.1 m edge cells > BLUR, i.e. no edge cell within 4.5 cells (d^2 <= 20)
HELD = RS.held_mask(clsF, ((x - x0) / FINE).astype(np.int64).clip(0, clsF.shape[1] - 1), ((z - z0) / FINE).astype(np.int64).clip(0, clsF.shape[0] - 1), int(np.floor((BLUR / FINE) ** 2 + 1e-9)))
def surf_grid(sel):
    """1 m robust surface (median per cell, small gaps filled from neighbours) from the selected points"""
    I, J = (x[sel] - x0).astype(int), (z[sel] - z0).astype(int); W, Hh = int(X1 - x0), int(Z1 - z0); key = J * W + I
    S = cellq(key, y[sel], W * Hh)[:, 0].reshape(Hh, W)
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
    # per cell (>= 3 points): the lowest max(3, n // 3) points; their median if they span < 8 cm
    b3 = cn_ >= 3; u_, st_, cn_ = u_[b3], st_[b3], cn_[b3]; nb_ = np.maximum(3, cn_ // 3)
    flat_ = ys_[st_ + nb_ - 1] - ys_[st_] < 0.08
    low[u_[flat_]] = 0.5 * (ys_[(st_ + (nb_ - 1) // 2)[flat_]] + ys_[(st_ + nb_ // 2)[flat_]])
    low = low.reshape(Sg.shape)
    # labelled surfaces only (no gap fill) to compare against
    Sg0 = np.full(Sg.shape, np.nan); Sd0 = np.full(Sg.shape, np.nan)
    for S0, cl_ in ((Sg0, 2), (Sd0, 17)):
        m0 = k == cl_; S0[:] = cellq(J1[m0] * W_ + I1[m0], y[m0], S0.size)[:, 0].reshape(S0.shape)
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
    _m0 = (sheet == 0); _Sg0 = cellq(J1[_m0] * Sg.shape[1] + I1[_m0], y[_m0], Sg.size)[:, 0].reshape(Sg.shape)
    _gmax = ndimage.maximum_filter(np.nan_to_num(_Sg0, nan=-999), size=13)
    _f = (sheet == 1) & (np.abs(y - _gmax[J1, I1]) < 0.6) & ~_stackm[J1, I1]
    if not _f.any(): break
    sheet[_f] = 0; flush |= _f
stats = {'points_inside_outlines': int(len(x)), 'by_class_inside': {int(c): int((k == c).sum()) for c in np.unique(k)},
         'kept_ground_sheet': int((sheet == 0).sum()), 'kept_deck_sheet': int((sheet == 1).sum()),
         'kept_from_unclassified': int((one & (sheet >= 0)).sum()), 'from_unlabelled_surfaces': stats_unl, 'dropped': int((sheet < 0).sum()), 'deck_points_flush_with_street': int(flush.sum())}
log('points', stats)

# ---------- meshing: per level, Python prepares the domain and the boundary CDT, Rust (roadmesh_rs) meshes it
def levels_of(s, jump=0.4, min_m2=4.0):
    """split a sheet into levels: 0.5 m cells (median height) joined where neighbours differ by < jump; a surface that
    climbs gradually (a ramp) stays one level, a wall or an edge over a lower road separates two.
    Returns ([(point indices, label)] largest first, cell label grid L, mask of cells in real levels, count, speck m2)"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    sm = sheet == s; ci = ((x[sm] - x0) / GR).astype(int).clip(0, nx - 1); cj = ((z[sm] - z0) / GR).astype(int).clip(0, ny - 1)
    key = cj * nx + ci; Q = cellq(key, y[sm], nx * ny, (0.5, 0.1, 0.9))
    Hm = Q[:, 0].reshape(ny, nx); has = np.isfinite(Hm)
    spread = np.nan_to_num(Q[:, 2] - Q[:, 1]).reshape(ny, nx)
    face = has & (spread > 0.3)          # a cell whose own points span > 30 cm is on a wall face: it links nothing
    idx = -np.ones((ny, nx), np.int64); idx[has] = np.arange(has.sum())
    E = []
    for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):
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
    cliffd = ndimage.binary_dilation(cliff, iterations=1)   # (wide enough to survive the domain's 0.25 m buffer)
    nc, lab = connected_components(coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(n, n)), directed=False)
    L = -np.ones((ny, nx), np.int64); L[has] = lab
    sizes = np.bincount(lab, minlength=nc) * GR * GR
    w = np.nonzero(sm)[0]; pl = L[cj, ci]; o2 = np.argsort(pl, kind='stable'); pls = pl[o2]
    out = []
    for c in np.argsort(-sizes, kind='stable'):
        if sizes[c] < min_m2: break
        a_, b_ = np.searchsorted(pls, c), np.searchsorted(pls, c, side='right'); out.append((w[o2[a_:b_]], int(c)))
    real = np.isin(L, np.nonzero(sizes >= min_m2)[0])
    return out, L, real, cliffd, int((sizes >= min_m2).sum()), round(float(sizes[sizes < min_m2].sum()), 1)

def raster_crop(geoms, res, ci0, cj0, w, h):
    """`raster` on a window (ci0, cj0, w, h) of the area's res-grid (same pixel alignment as the full raster)"""
    out = np.zeros((h, w), np.uint8)
    for v, g in geoms:
        im = Image.new('L', (w, h), 0); dr = ImageDraw.Draw(im)
        for p in getattr(g, 'geoms', [g]):
            if p.is_empty or not isinstance(p, Polygon): continue
            for k, rg in enumerate([p.exterior, *p.interiors]):
                q = np.asarray(rg.coords); dr.polygon(list(zip(((q[:, 0] - x0) / res - ci0).tolist(), ((q[:, 1] - z0) / res - cj0).tolist())), fill=1 if k == 0 else 0)
        out[np.asarray(im, bool)] = v
    return out

def prep_level(s, pidx, lab, L, real, cliff, osc):
    """coverage -> domain polygons -> boundary chains -> CDT of the boundary (triangle), on a window around the level"""
    T0 = time.time()
    px, pz, py, pcl = x[pidx], z[pidx], y[pidx], pc[pidx]
    if len(px) < 30: return None
    jj, ii = np.nonzero(L == lab); M = 8
    j0, j1, i0, i1 = max(jj.min() - M, 0), min(jj.max() + M + 1, ny), max(ii.min() - M, 0), min(ii.max() + M + 1, nx)
    levcov = (L[j0:j1, i0:i1] == lab); others = real[j0:j1, i0:i1] & ~levcov; CL = cliff[j0:j1, i0:i1]; OS = osc[j0:j1, i0:i1]
    h_, w_ = levcov.shape
    cov = np.zeros((h_, w_), bool); cov[((pz - z0) / GR).astype(int).clip(0, ny - 1) - j0, ((px - x0) / GR).astype(int).clip(0, nx - 1) - i0] = True
    cov |= levcov; cov &= ~CL      # (a break along barriers and walls inside a level)
    cov = np.pad(cov, 3, mode='edge'); cov = ndimage.binary_closing(cov, iterations=2)
    _fh = ndimage.binary_fill_holes(cov) & ~cov; _hl, _hn = ndimage.label(_fh); _hs = ndimage.sum(np.ones_like(_hl), _hl, range(1, _hn + 1))
    # a hole inside this level is filled unless another level (or the other sheet) has points in it: a parked car or a
    # tree leaves an empty hole in the road; a lower road inside a loop of ramps is another level and stays out
    _oth = np.pad(others | OS, 3, mode='edge')
    _hasoth = ndimage.maximum(_oth, _hl, range(1, _hn + 1)) if _hn else np.zeros(0)
    cov |= np.isin(_hl, np.nonzero((np.asarray(_hasoth) == 0) & (_hs * GR * GR <= 400.0))[0] + 1)
    cov = cov[3:-3, 3:-3]
    if j0 == 0: cov[:2, :] |= cov[2:3, :]
    if j1 == ny: cov[-2:, :] |= cov[-3:-2, :]
    if i0 == 0: cov[:, :2] |= cov[:, 2:3]
    if i1 == nx: cov[:, -2:] |= cov[:, -3:-2]
    cov &= ~CL
    # thin unscanned strips inside the outline (<= ~2 m wide: a building's shadow, a parked truck along the kerb) are surface:
    # the outline, not the scan's coverage, sets the edge there. Wider unscanned areas stay out (filled later), as do strips
    # over another level or across a barrier
    _in = (DECK_GR if (MODEL_DECK is not None and s == 1) else OUTL_GR)[j0:j1, i0:i1]; _miss = _in & ~cov; _big = ndimage.binary_opening(_miss, iterations=2)
    cov |= _miss & ~_big & ~ndimage.binary_dilation(others | OS | CL, iterations=1)
    _block = ndimage.binary_dilation(others | OS, iterations=1)   # grow a level by one cell towards anything that isn't another level
    cov |= ndimage.binary_dilation(cov, iterations=1) & ~_block
    cvp = np.pad(cov, 1)   # (closed contours: a coverage touching the box edge must not leave open contour lines)
    rings_ = [Polygon(np.c_[x0 + (sg[:, 0] + .5) * GR, z0 + (sg[:, 1] + .5) * GR]).buffer(0) for sg in contour05(np.arange(w_ + 2) - 1 + i0, np.arange(h_ + 2) - 1 + j0, cvp) if len(sg) >= 4]
    cg = Polygon()
    for r_ in sorted([r_ for r_ in rings_ if r_.area > 1], key=lambda r_: -r_.area): cg = cg.symmetric_difference(r_)
    cg = cg.buffer(0.25).buffer(0.75, join_style='round').buffer(-0.75, join_style='round').simplify(0.15)   # (half a cell of slack; closed by 0.75 m: notches in the edge of a real unscanned area filled; no opening, which deletes thin real coverage beside walls)
    if MODEL_DECK is not None and s == 1:   # (this deck level: only the outline pieces at its level, judged by its own points)
        _sel = []
        for _pp, _hc in DCH:
            _b = _pp.bounds; _m = (px >= _b[0]) & (px <= _b[2]) & (pz >= _b[1]) & (pz <= _b[3])
            if _m.sum() < 3: continue
            _inn = shapely.contains_xy(_pp, px[_m], pz[_m])
            if _inn.sum() >= 3 and abs(float(np.median(py[_m][_inn])) - _hc) < 1.0: _sel.append(_pp)
        _lvd = unary_union(_sel).buffer(1.0, join_style='mitre').buffer(-1.0, join_style='mitre') if _sel else Polygon()
        _src = {1: _lvd, 2: Polygon(), 3: Polygon(), 4: Polygon()}
    else: _src = OUTL
    _cgd = cg.buffer(3.0) if (MODEL_DECK is not None and s == 1) else cg   # (a deck's sides are its drawn outline wherever the scan comes within 3 m of it)
    dom = {c: g.intersection(_cgd).buffer(0) for c, g in _src.items()}   # (whole layers: a clipped layer starts rings elsewhere, and the simplified chains differ)
    dom = {c: MultiPolygon([q for q in getattr(g, 'geoms', [g]) if isinstance(q, Polygon) and q.area > 1.0]) for c, g in dom.items()}
    area = {c: g.area for c, g in dom.items()}
    if sum(area.values()) < 10: return None
    # points: held to the tolerance unless within BLUR of a material boundary (the kerb face itself)
    held = HELD[pidx]
    # boundary chains from the domain vectors, simplified (plan 0.15 m)
    bounds = unary_union([g_.boundary for g_ in dom.values() if not g_.is_empty]); chains = shapely.line_merge(bounds) if bounds.geom_type == 'MultiLineString' else bounds; chains = list(getattr(chains, 'geoms', [chains]))
    def boundary_cdt(seg_len, tol=XY_TOL, chs=None):
        BP, BS = [], []
        for ch in (chains if chs is None else chs):
            q = shapely.simplify(ch, tol); q = np.asarray((shapely.segmentize(q, seg_len) if seg_len else q).coords)   # (vertices every <= 3 m: long straight kerbs make sliver triangles otherwise)
            k0 = len(BP); BP.extend(q.tolist()); BS.extend([(k0 + i, k0 + i + 1) for i in range(len(q) - 1)])
        BP = np.asarray(BP); BS = np.asarray(BS)
        key = np.round(BP / 0.01).astype(np.int64); _, inv = np.unique(key[:, 0] * 100_000_000 + key[:, 1], return_inverse=True)
        UB = np.zeros((inv.max() + 1, 2)); UB[inv] = BP; BS = np.unique(np.sort(inv[BS], 1), axis=0); BS = BS[BS[:, 0] != BS[:, 1]]
        return UB, BS, tr.triangulate({'vertices': UB, 'segments': BS}, 'pQ')
    # (Triangle refuses near-touching input: retry without the added points, then on a 1 cm grid, then simplified more)
    _snap = None
    for _try in range(4):
        try:
            if _try == 0: UB, BS, t = boundary_cdt(3.0)
            elif _try == 1: UB, BS, t = boundary_cdt(None)
            else:
                if _snap is None:
                    _b = shapely.set_precision(unary_union([g_.boundary for g_ in dom.values() if not g_.is_empty]), 0.01); _m = shapely.line_merge(_b) if _b.geom_type == 'MultiLineString' else _b; _snap = list(getattr(_m, 'geoms', [_m]))
                UB, BS, t = boundary_cdt(None, XY_TOL * (1 if _try == 2 else 2), _snap)
            break
        except RuntimeError:
            DENSIFY_FAILED.append((s, _try))
            if _try == 3: raise
    X0, Tt, S0 = t['vertices'], t['triangles'], t.get('segments', BS)
    # material classes on the 0.1 m grid, on a window around the boundary vertices
    ci0, cj0 = int(np.floor((X0[:, 0].min() - x0) / FINE)) - 2, int(np.floor((X0[:, 1].min() - z0) / FINE)) - 2
    cw, chh = int(np.ceil((X0[:, 0].max() - x0) / FINE)) + 3 - ci0, int(np.ceil((X0[:, 1].max() - z0) / FINE)) + 3 - cj0
    clsmap = raster_crop([(4, dom[4]), (2, dom[2]), (3, dom[3]), (1, dom[1])], FINE, ci0, cj0, cw, chh)
    return dict(s=s, pidx=pidx, px=px, pz=pz, py=py, pcl=pcl, held=held, dom=dom, area=area, nB=len(UB),
                X0=np.ascontiguousarray(X0, float), T0=np.ascontiguousarray(Tt, np.int64), S0=np.ascontiguousarray(S0, np.int64),
                clsmap=clsmap, cm0=(x0 + ci0 * FINE, z0 + cj0 * FINE), prep_s=time.time() - T0)

def run_level(P):
    T0 = time.time()
    r = RS.mesh_level(P['px'], P['pz'], P['py'], P['pcl'].astype(np.uint8), P['held'], P['X0'], P['T0'], P['S0'], P['nB'],
                      P['clsmap'], P['cm0'][0], P['cm0'][1], FINE, TOL, GR, 60)
    r['rust_s'] = time.time() - T0
    return r

def fill_heights(X, Ycl, Tf, tcf):
    """vertices of a class's triangles with no height of that class (no point within 3 m: an unscanned strip) get one from a
    smooth (harmonic) fill over that class's triangles, the measured vertices fixed"""
    from scipy import sparse as _sp
    from scipy.sparse.linalg import spsolve as _ss
    Ycl = Ycl.copy()
    for c in range(1, 5):
        Tc = Tf[tcf == c]
        if not len(Tc): continue
        vs = np.unique(Tc); h = Ycl[vs, c - 1]; miss = ~np.isfinite(h)
        if not miss.any() or miss.all(): continue
        loc = -np.ones(len(X), int); loc[vs] = np.arange(len(vs)); E_ = np.unique(np.sort(loc[np.r_[Tc[:, [0, 1]], Tc[:, [1, 2]], Tc[:, [2, 0]]]], 1), axis=0)
        W_ = _sp.csr_matrix((np.ones(2 * len(E_)), (np.r_[E_[:, 0], E_[:, 1]], np.r_[E_[:, 1], E_[:, 0]])), shape=(len(vs), len(vs))); L_ = (_sp.diags(np.asarray(W_.sum(1)).ravel()) - W_).tocsr()
        A_ = (L_[miss][:, miss] + _sp.identity(int(miss.sum())) * 1e-9).tocsc(); hn = h.copy(); hn[miss] = _ss(A_, -L_[miss][:, ~miss] @ h[~miss])
        lone = np.abs(hn[miss]) < 1e-6; hn[np.flatnonzero(miss)[lone]] = np.nan
        Ycl[vs, c - 1] = hn
    return Ycl
def post_level(P, r):
    s, px, pz, pcl, held = P['s'], P['px'], P['pz'], P['pcl'], P['held']
    X, Ycl, Tf, tcf, res_, py = r['X'], r['Y'], r['T'], r['tc'], r['res'], r['py']
    badp = np.abs(np.nan_to_num(res_, nan=0.0)) > TOL
    Ycl = fill_heights(X, Ycl, Tf, tcf)
    BADPTS.append(np.c_[px[badp], pz[badp], py[badp], res_[badp], np.full(badp.sum(), s)])
    # kerbs: shared boundary edges between roadbed and sidewalk/median triangles; height step per end
    Ed = np.sort(Tf[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), 1); kt = np.repeat(np.arange(len(Tf)), 3)
    ky = Ed[:, 0] * (len(X) + 1) + Ed[:, 1]; o = np.argsort(ky, kind='stable'); ky, Ed, kt = ky[o], Ed[o], kt[o]
    u_, st_, cn_ = np.unique(ky, return_index=True, return_counts=True); two = st_[cn_ == 2]
    c1, c2 = tcf[kt[two]], tcf[kt[two + 1]]; m_ = ((c1 == 1) | (c2 == 1)) & (c1 != c2); hi_c = np.where(c1 == 1, c2, c1)[m_]
    ee = Ed[two][m_]
    kerbs = np.r_[Ycl[ee[:, 0], hi_c - 1] - Ycl[ee[:, 0], 0], Ycl[ee[:, 1], hi_c - 1] - Ycl[ee[:, 1], 0]]
    kerbs = kerbs[np.isfinite(kerbs)]
    area = P['area']; hist = r['hist']
    st = {'points': int(len(px)), 'points_held': int(held.sum()), 'boundary_vertices': int(P['nB']), 'after_insertion_tris': int(r['n_ins'][1]),
          'triangles': int(len(Tf)), 'by_class': {'roadbed': int((tcf == 1).sum()), 'sidewalk': int((tcf == 2).sum()), 'median': int((tcf == 3).sum()), 'unmapped_paved': int((tcf == 4).sum())},
          'area_m2': {('roadbed', 'sidewalk', 'median', 'unmapped_paved')[c - 1]: round(area[c]) for c in (1, 2, 3, 4)}, 'all_held_points_within_5cm': bool(r['ok']),
          'kerb_step_m': {'median': round(float(np.median(kerbs)), 3), 'p10': round(float(np.percentile(kerbs, 10)), 3), 'p90': round(float(np.percentile(kerbs, 90)), 3)} if len(kerbs) else None,
          'seconds': round(P['prep_s'] + r['rust_s'], 1)}
    pidx = P['pidx']; so = deck_origin[pidx]
    cen_ = X[Tf].mean(1)
    if so.any():
        cjs, cis = ((pz[so] - z0) / GR).astype(int).clip(0, ny - 1), ((px[so] - x0) / GR).astype(int).clip(0, nx - 1)
        M = 4; j0, j1, i0, i1 = max(cjs.min() - M, 0), min(cjs.max() + M + 1, ny), max(cis.min() - M, 0), min(cis.max() + M + 1, nx)
        sm_ = np.zeros((j1 - j0, i1 - i0), bool); sm_[cjs - j0, cis - i0] = True
        sm_ = ndimage.binary_closing(sm_, iterations=2)
        tj, ti_ = ((cen_[:, 1] - z0) / GR).astype(int).clip(0, ny - 1) - j0, ((cen_[:, 0] - x0) / GR).astype(int).clip(0, nx - 1) - i0
        inn = (tj >= 0) & (tj < j1 - j0) & (ti_ >= 0) & (ti_ < i1 - i0)
        struct = np.zeros(len(Tf), bool); struct[inn] = sm_[tj[inn], ti_[inn]]
    else: struct = np.zeros(len(Tf), bool)
    st['on_structure_triangles'] = int(struct.sum())
    _h = Ycl[Tf, (tcf - 1)[:, None]]; st['triangles_with_unmeasured_corner'] = int((~np.all(np.isfinite(_h), 1)).sum())
    log(f'  sheet {s} level: {len(px)} pts, insert rounds {len(hist)} (over tol {hist[0]} -> {hist[-1]}{" " + str(hist) if len(px) > 300000 else ""}), {r["n_ins"][1]} -> {len(Tf)} tris, '
        f'prep {P["prep_s"]:.2f}s rust {r["rust_s"]:.2f}s ({"/".join(f"{v:.2f}" for v in r["secs"])})')
    return {'X': X, 'Y': Ycl, 'T': Tf, 'tc': tcf, 'struct': struct, 'stats': st, 'dom': P['dom']}

from concurrent.futures import ThreadPoolExecutor
BADPTS = []; DENSIFY_FAILED = []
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
# all levels of both sheets: Python prepares each level in turn while the pool meshes the ones already prepared (largest first)
if MODEL_DECK is not None: pc[(sheet == 1) & INDECK] = 1   # (everything on a deck is roadbed: its points are class 1 for the deck mesh's heights)
POOL = ThreadPoolExecutor(max_workers=int(__import__('os').environ.get('RM_THREADS', '8')))
jobs = {0: [], 1: []}
for s, name in ((0, 'ground'), (1, 'deck')):
    levs, L_, real_, cliff_, nlev, dropped_m2 = levels_of(s)
    log(f'{name}: {nlev} levels; {dropped_m2} m2 in specks under 4 m2 left out')
    _o = sheet == (1 - s); osc_ = np.zeros((ny, nx), bool)
    osc_[((z[_o] - z0) / GR).astype(int).clip(0, ny - 1), ((x[_o] - x0) / GR).astype(int).clip(0, nx - 1)] = True
    for pidx, lab in levs:
        P = prep_level(s, pidx, lab, L_, real_, cliff_, osc_)
        if P is not None and __import__('os').environ.get('RM_DUMP') in ('1', str(len(P['px']))):   # (debug: the largest level's inputs, then stop)
            import pickle; (D / f'level_{A}.pkl').write_bytes(pickle.dumps(P)); sys.exit(0)
        if P is not None: jobs[s].append((P, POOL.submit(run_level, P)))
log('levels prepared')
for s, name in ((0, 'ground'), (1, 'deck')):
    parts = [post_level(P, f.result()) for P, f in jobs[s]]
    if parts: out[name] = merge_parts(parts); log(name, json.dumps(out[name]['stats']))
POOL.shutdown()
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
