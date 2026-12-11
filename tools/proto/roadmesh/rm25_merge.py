"""Merge: one surface per level, measured road + fills sharing vertices.
 1. smooth: each material's heights (roadbed, sidewalk, median, unmapped: kerbs stay sharp because each has its own heights)
    get a 4 m quadratic fit over same-level neighbours; where the fit is close (rms <= 6 cm) the vertex takes the fit,
    6-10 cm blends, rougher is kept (real features);
 2. walls: triangles rising > 0.8 m at a slope no road has (roadbed/median > 30%, sidewalk/unmapped > 100%) are removed;
 3. holes by shape: every earlier fill (stage 1, stage 2, underpass) is a seed at its own level; it grows on a 0.5 m grid
    through the outlines to the measured edges, at most 12 m, never where there is surface at its level (that's the edge),
    surface below it (it would be a deck over another road), or ground-supported surface above (only decks may be overhead);
    seeds that meet at one level merge;
 4. fill: the hole = grown area minus the measured triangles at that level, triangulated with the measured boundary
    vertices themselves (no new boundary points), heights from a smooth (biharmonic) solve with the measured vertices and one
    ring of measured triangles fixed: grade and cross-slope flow through the seam; stage-2 path fills (stairs, tracked from
    scan points) keep their heights as data.
In: out/rm9, rm15, rm18 (+detail), rm22. Out: out/rm25_<A>.npz (V xyz, T, src 0 measured / 1 fill, cls, removed walls), json."""
import json, os, pickle, sys, time
from collections import deque
from pathlib import Path
import numpy as np
import shapely
from shapely.ops import unary_union
import triangle as tr
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; t0 = time.time(); T_ = {}
def lap(k): T_[k] = round(time.time() - t0, 1)
m = np.load(D / f'rm9_{A}.npz'); O = pickle.loads((D / f'rm9_{A}_outlines.pkl').read_bytes())
CLSP = {1: O['rb'], 2: O['sw'], 3: O['md']}; OUTL = unary_union(list(CLSP.values()) + ([O['up']] if 'up' in O else []))   # (+ unmapped paved: decks/viaducts outside the city outlines)
SH = [sh for sh in ('ground', 'deck') if f'{sh}_X' in m]
X = {sh: m[f'{sh}_X'] for sh in SH}; Y = {sh: m[f'{sh}_Y'].copy() for sh in SH}; TT = {sh: m[f'{sh}_T'] for sh in SH}; TC = {sh: m[f'{sh}_tc'] for sh in SH}
ST = {sh: (m[f'{sh}_struct'] if f'{sh}_struct' in m else np.zeros(len(TT[sh]), bool)) | (sh == 'deck') for sh in SH}

# ---- 1. smoothing
rep = {'smooth': {}}
for sh in SH:
    Xs, Ys = X[sh], Y[sh]; Yn = Ys.copy()
    for c in range(Ys.shape[1]):
        used = np.unique(TT[sh][TC[sh] == c + 1]); used = used[np.isfinite(Ys[used, c])]
        if len(used) < 10: continue
        P, h = Xs[used], Ys[used, c]; tree = cKDTree(P); nb = tree.query_ball_point(P, 4.0); moved = []
        for i, q in enumerate(nb):
            q = np.asarray(q); q = q[np.abs(h[q] - h[i]) < 0.35]
            if len(q) < 8: continue
            d = P[q] - P[i]; M = np.c_[np.ones(len(q)), d, d[:, 0] ** 2, d[:, 0] * d[:, 1], d[:, 1] ** 2]
            w = 1 / (1 + (np.hypot(*d.T) / 2.5) ** 2)
            co, *_ = np.linalg.lstsq(M * w[:, None], h[q] * w, rcond=None); r = h[q] - M @ co
            rms = float(np.sqrt((w * r ** 2).sum() / w.sum())); a = np.clip((0.10 - rms) / 0.04, 0, 1)
            Yn[used[i], c] = h[i] + a * (co[0] - h[i]); moved.append(abs(Yn[used[i], c] - h[i]))
        if moved: rep['smooth'][f'{sh}/{c + 1}'] = {'verts': len(moved), 'moved_p50_cm': round(float(np.median(moved)) * 100, 1), 'moved_p99_cm': round(float(np.percentile(moved, 99)) * 100, 1)}
    Y[sh] = Yn
lap('smooth')

# ---- 2. walls
WALL = {}
for sh in SH:
    T, tc = TT[sh], TC[sh]; h = Y[sh][T, (tc - 1)[:, None]]; P = X[sh][T]
    a, b = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]; da, db = h[:, 1] - h[:, 0], h[:, 2] - h[:, 0]
    det = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]; det = np.where(np.abs(det) < 1e-9, 1e-9, det)
    gx = (da * b[:, 1] - db * a[:, 1]) / det; gz = (db * a[:, 0] - da * b[:, 0]) / det; slope = np.hypot(gx, gz)
    lim = np.where(np.isin(tc, [1, 3]), 0.30, 1.0)
    WALL[sh] = np.all(np.isfinite(h), 1) & (np.ptp(h, 1) > 0.8) & (slope > lim)
rep['walls_removed'] = {sh: int(WALL[sh].sum()) for sh in SH}
# spans (rm29): measured triangles of a road's mismatched stretch (owned by that road or by none) are replaced by the span
SHID = {'ground': 0, 'deck': 1}; _spf = D / 'rm25_reads_no_spans'; _SPANS = json.loads(_spf.read_text()) if _spf.exists() else []
REMOVE = {(int(a), int(b)) for sp in _SPANS for a, b in sp.get('remove', [])}; rep['span_removed_measured_tris'] = len(REMOVE)
# measured triangles kept (finite, not wall): flat arrays across sheets
MT = []   # (sheet, tri index)
for sh in SH:
    h = Y[sh][TT[sh], (TC[sh] - 1)[:, None]]; ok = np.all(np.isfinite(h), 1) & ~WALL[sh]
    MT += [(sh, i) for i in np.flatnonzero(ok) if (SHID[sh], int(i)) not in REMOVE]
MP = np.array([X[sh][TT[sh][i]] for sh, i in MT]); MH = np.array([Y[sh][TT[sh][i], TC[sh][i] - 1] for sh, i in MT]); MS = np.array([ST[sh][i] for sh, i in MT])
MTREE = shapely.STRtree(shapely.polygons(np.concatenate([MP, MP[:, :1]], 1)))
def surf_at(Q):
    ip, it = MTREE.query(shapely.points(Q), predicate='intersects')
    a, b, c = MP[it, 0], MP[it, 1], MP[it, 2]; v0, v1, v2 = b - a, c - a, Q[ip] - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    return ip, it, MH[it, 0] * (1 - l1 - l2) + MH[it, 1] * l1 + MH[it, 2] * l2
lap('walls')

# ---- 3. seeds: earlier fills, one per connected patch
def comps(Xf, Tf):
    n = len(Xf); par = np.arange(n)
    def f(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for t in Tf:
        r = [f(v) for v in t]
        for q in r[1:]: par[f(q)] = f(r[0])
    lab = np.array([f(t[0]) for t in Tf]); return [Tf[lab == u] for u in np.unique(lab)]
SEEDS = []   # dict(X3 vertices, T, data: bool)
NOFILL = bool(os.environ.get('RM25_NOFILL'))   # (road model: fills come from the model's road outlines in rm31, none here)
f1 = np.load(D / f'rm15_{A}.npz')
if len(f1['T']) and not NOFILL:
    for Tc in comps(f1['X'], f1['T']): SEEDS.append({'X': f1['X'], 'T': Tc, 'data': False, 'src': 'stage1'})
for gg, res in ([] if NOFILL else pickle.load(open(D / f'rm18_{A}_detail.pkl', 'rb'))):
    if res is None: continue
    XV, TV, hv, mode, _ = res
    if len(TV): SEEDS.append({'X': np.c_[XV, hv], 'T': TV, 'data': mode == 'path', 'src': f'stage2-{mode}'})
f3 = np.load(D / f'rm22_{A}.npz')
if len(f3['T']) and not NOFILL:
    for Tc in comps(f3['X'], f3['T']): SEEDS.append({'X': f3['X'], 'T': Tc, 'data': False, 'src': 'underpass'})
CORR = []
sp_ = D / 'rm25_reads_no_spans'
if sp_.exists():   # centre-line breaks (rm29): a corridor from one good end to the other, the measured road's width at each end
    for hl in json.loads(sp_.read_text()):
        P = np.array(hl['pts']); Lo = np.array(hl['left']); Ro = np.array(hl['right']); k_ = np.r_[True, np.hypot(*np.diff(P[:, :2], axis=0).T) > 1e-3]; P, Lo, Ro = P[k_], Lo[k_], Ro[k_]
        if len(P) < 2: continue
        d = np.gradient(P[:, :2], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]; nrm = np.c_[-d[:, 1], d[:, 0]]
        El, Er = P[:, :2] + nrm * Lo[:, None], P[:, :2] + nrm * Ro[:, None]; n_ = len(P)
        Xs = np.vstack([np.c_[El, P[:, 2]], np.c_[Er, P[:, 2]]]); Ts = np.vstack([[[i, i + 1, n_ + i], [i + 1, n_ + i + 1, n_ + i]] for i in range(n_ - 1)])
        ext = [shapely.Polygon(np.r_[X[sh_][TT[sh_][i_]], X[sh_][TT[sh_][i_]][:1]]) for a_, i_ in hl.get('remove', []) for sh_ in [('ground', 'deck')[a_]] if sh_ in X]
        SEEDS.append({'X': Xs, 'T': Ts, 'data': True, 'nogrow': True, 'src': 'span', 'extra': unary_union(ext) if ext else None})
        cp = shapely.make_valid(shapely.Polygon(np.r_[El, Er[::-1]])).buffer(0.3)
        if ext: cp = unary_union([cp] + ext)
        if not cp.is_empty: CORR.append(cp)
if CORR:   # the corridors are road even where no city outline says so
    OUTL = unary_union([OUTL] + CORR); CLSP[1] = unary_union([CLSP[1]] + CORR)
rep['seeds'] = len(SEEDS)

# grid
RS = 0.5; x0, z0, x1, z1 = OUTL.bounds; GW, GH = int((x1 - x0) / RS) + 2, int((z1 - z0) / RS) + 2
def rast(polys, scale=RS):
    im = Image.new('1', (GW, GH), 0); dr = ImageDraw.Draw(im)
    for g in polys:
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type != 'Polygon' or p.is_empty: continue
            dr.polygon([((x - x0) / scale - 0.5, (z - z0) / scale - 0.5) for x, z in p.exterior.coords], fill=1)
            for r in p.interiors: dr.polygon([((x - x0) / scale - 0.5, (z - z0) / scale - 0.5) for x, z in r.coords], fill=0)
    return np.array(im, bool)
OM = rast([OUTL])
cell_xy = lambda j, i: np.c_[x0 + i * RS, z0 + j * RS]
# seed cells and predicted height (nearest seed vertex + its local gradient)
CELL_SEED = -np.ones((GH, GW), int); PRED = np.full((GH, GW), np.nan)
SV = []
for k, s in enumerate(SEEDS):
    Xs = s['X']; used = np.unique(s['T']); P3 = Xs[used]
    tree = cKDTree(P3[:, :2]); nb = tree.query_ball_point(P3[:, :2], 5.0); G = np.zeros((len(P3), 2))
    for i, q in enumerate(nb):
        if len(q) >= 3:
            d = P3[q, :2] - P3[i, :2]
            if np.ptp(d[:, 0]) + np.ptp(d[:, 1]) > 1: G[i] = np.linalg.lstsq(np.c_[d, np.ones(len(q))], P3[q, 2], rcond=None)[0][:2]
    s['tree'], s['P3'], s['G'] = tree, P3, G
    poly = unary_union(shapely.polygons(np.concatenate([Xs[s['T']][:, :, :2], Xs[s['T']][:, :1, :2]], 1)))
    if s.get('extra') is not None: poly = unary_union([poly, s['extra']])
    s['poly'] = poly; msk = rast([poly]); jj, ii = np.nonzero(msk)
    q = cell_xy(jj, ii); d, n = tree.query(q); CELL_SEED[jj, ii] = k; s['cells'] = (jj, ii, P3[n, 2] + ((q - P3[n, :2]) * G[n]).sum(1))
lap('seeds')
# surface stack for cells near seeds
near = np.zeros((GH, GW), bool); from scipy import ndimage
near = ndimage.binary_dilation(CELL_SEED >= 0, iterations=int(13 / RS)) & OM
cj, ci = np.nonzero(near); cid = -np.ones((GH, GW), int); cid[cj, ci] = np.arange(len(cj))
ip, it, hh = surf_at(cell_xy(cj, ci)); order = np.argsort(ip); ip, it, hh = ip[order], it[order], hh[order]
starts = np.searchsorted(ip, np.arange(len(cj) + 1))
def stack(j, i):
    c = cid[j, i]
    if c < 0: return np.zeros(0), np.zeros(0, bool)
    return hh[starts[c]:starts[c + 1]], MS[it[starts[c]:starts[c + 1]]]
lap('stack')
# grow each seed (BFS), cells claimed by the first seed to reach them at the same level
# grow each seed on its own (stacked levels can share plan cells): BFS from its cells, at most 12 m
for k, s in enumerate(SEEDS):
    jj0, ii0, pp0 = s['cells']; own = {}; dq = deque()
    for j, i, p in zip(jj0, ii0, pp0): own[(int(j), int(i))] = (p, 0.0); dq.append((int(j), int(i)))
    if s.get('nogrow'): dq.clear()   # (spans keep exactly their corridor)
    while dq:
        j, i = dq.popleft(); p, dist = own[(j, i)]
        if dist + RS > 12: continue
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            J, I = j + dj, i + di
            if (J, I) in own or not (0 <= J < GH and 0 <= I < GW) or not OM[J, I]: continue
            q = np.array([x0 + I * RS, z0 + J * RS]); d, n = s['tree'].query(q); pn = s['P3'][n, 2] + ((q - s['P3'][n, :2]) * s['G'][n]).sum()
            H, S = stack(J, I)
            if np.any(np.abs(H - pn) < 0.6) or np.any(H < pn - 0.6) or np.any((H > pn + 0.6) & ~S): continue
            own[(J, I)] = (pn, dist + RS); dq.append((J, I))
    s['own'] = own
# seeds whose grown cells overlap at one level merge (median height difference over the shared cells < 0.4 m)
MERGE = {}; cellmap = {}
for k, s in enumerate(SEEDS):
    for c, (p, _) in s['own'].items(): cellmap.setdefault(c, []).append((k, p))
pairs = {}
for c, lst in cellmap.items():
    for a_ in range(len(lst)):
        for b_ in range(a_ + 1, len(lst)): pairs.setdefault((lst[a_][0], lst[b_][0]), []).append(abs(lst[a_][1] - lst[b_][1]))
for (ka, kb), dl in pairs.items():
    if np.median(dl) < 0.4: MERGE.setdefault(min(ka, kb), set()).add(max(ka, kb))
lap('grow')
# merge seeds that met at one level
par = list(range(len(SEEDS)))
def fr(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
for a, bs in MERGE.items():
    for b in bs: par[fr(b)] = fr(a)
grp = {}
for k in range(len(SEEDS)): grp.setdefault(fr(k), []).append(k)

# ---- 4. per region: hole polygon, triangulation on the measured boundary, biharmonic heights
# measured vertex identity: (sheet, vertex, column) -> output index; boundary edges at each level
OUTV, OUTI = [], {}
def vid(sh, v, c):
    key = (sh, int(v), int(c))
    if key not in OUTI: OUTI[key] = len(OUTV); OUTV.append((X[sh][v, 0], X[sh][v, 1], Y[sh][v, c]))
    return OUTI[key]
MV = {}   # xy rounded -> list of (sheet, v, col, h)  (measured vertices of kept triangles)
for sh, i in MT:
    for v in TT[sh][i]: MV.setdefault((round(X[sh][v, 0], 6), round(X[sh][v, 1], 6)), set()).add((sh, int(v), int(TC[sh][i] - 1)))
MVK = list(MV.keys()); MVT = cKDTree(np.array(MVK)); MVKA = np.array(MVK)
# measured boundary edges (one kept triangle per sheet): fill points landing mid-edge get pinned there and split the triangle
_E = {}
for k_, (sh, i) in enumerate(MT):
    t = TT[sh][i]
    for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): _E.setdefault((sh, min(a, b), max(a, b)), []).append(k_)
MBE = [(sh, a, b, ks[0]) for (sh, a, b), ks in _E.items() if len(ks) == 1]
MBT = shapely.STRtree(shapely.linestrings(np.array([[X[sh][a], X[sh][b]] for sh, a, b, _ in MBE])))
SPLITS = {}   # measured triangle index (into MT) -> output vertex ids on its edges
def cotan_bilap(V2, Tm):
    n = len(V2); Tm = np.asarray(Tm); P = V2[Tm]; cr = lambda u, v: u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    ar = np.abs(cr(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])) / 2; ok = ar > 1e-9; Tm, P, ar = Tm[ok], P[ok], ar[ok]
    area = np.bincount(Tm.ravel(), np.repeat(ar / 3, 3), n); I, J, W = [], [], []
    for u, v, w in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
        e1, e2 = P[:, u] - P[:, w], P[:, v] - P[:, w]; ct = np.clip((e1 * e2).sum(1) / np.maximum(np.abs(cr(e1, e2)), 1e-9), -5, 5) / 2
        a_, b_ = Tm[:, u], Tm[:, v]; I += [a_, b_, a_, b_]; J += [b_, a_, a_, b_]; W += [-ct, -ct, ct, ct]
    L = sparse.csr_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), shape=(n, n)); Mi = sparse.diags(1 / np.maximum(area, 1e-6)); return (L.T @ Mi @ L).tocsr()
# road centre lines (chained at two-way nodes), for trimming fills to the road's own width
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
_SK = {'footway', 'path', 'steps', 'cycleway', 'pedestrian', 'corridor', 'track', 'bridleway', 'elevator', 'platform', 'proposed', 'construction'}
_W = [np.c_[w['x'], w['z']] for w in CM.osm_ways(A) if 'highway' in w['tags'] and w['tags']['highway'] not in _SK and len(w['x']) >= 2]
_LM = shapely.line_merge(shapely.MultiLineString(_W)); RLINES = [g for g in getattr(_LM, 'geoms', [_LM]) if g.geom_type == 'LineString']; RLT = shapely.STRtree(RLINES)
HALF_LANE = 1.8; DBG = []
_rp = [(shapely.get_coordinates(shapely.segmentize(g, 1.0)), k) for k, g in enumerate(RLINES)]; RLP = np.vstack([c for c, _ in _rp]); RLPI = np.concatenate([np.full(len(c), k) for c, k in _rp]); RLPT = cKDTree(RLP)   # (road line points, for the merge rule)
def msection(p, t, h):
    """measured road across direction t at p, at height h (+-0.3): (left, right) offsets of the run through the line"""
    nrm = np.array([-t[1], t[0]]); off = np.arange(-15, 15.01, 0.25); Qs = p + off[:, None] * nrm
    ip_, it_, hh_ = surf_at(Qs); ok = np.zeros(len(off), bool); ok[ip_[np.abs(hh_ - h) < 0.3]] = True; c = len(off) // 2
    if not ok[c - 6:c + 7].any(): return None
    c = c - 6 + int(np.argmax(ok[c - 6:c + 7])); l = r = c
    while l > 0 and ok[l - 1]: l -= 1
    while r < len(off) - 1 and ok[r + 1]: r += 1
    return off[l], off[r]
def end_level(p, t, h):
    """height of the measured surface just outside the fill along the line nearest the fill's level (None: nothing within 1.5 m)"""
    qq = np.array([p + t * d for d in (1.0, 2.0, 3.5, 5.0, 7.5, 10.0)]); ip_, it_, hh_ = surf_at(qq)
    if not len(hh_): return None
    k = int(np.argmin(np.abs(hh_ - h))); return float(hh_[k]) if abs(hh_[k] - h) <= 1.5 else None
def end_section(p, t, h):
    """the measured road's section just outside the fill: walk outward along the line up to 10 m, at the height found there"""
    for d in (1.0, 2.0, 3.5, 5.0, 7.5, 10.0):
        q = p + t * d; ip_, it_, hh_ = surf_at(q[None])
        if not len(hh_): continue
        hq = float(hh_[np.argmin(np.abs(hh_ - h))])
        if abs(hq - h) > 1.5: continue
        r = msection(q, t, hq)
        if r is not None: return r
    return None
def fit_edges(ds, Ls, Rs):
    """edges along a stretch of measured road (distance from the end ds >= 0): muddy sections (width or an edge > 1 m off the
    stretch's median) dropped, each edge a robust straight line nearly parallel to the street (slope within 5%), read at the
    end. None if fewer than 3 clean sections. (Same as rm29.)"""
    ds, Ls, Rs = map(np.asarray, (ds, Ls, Rs))
    if len(ds) < 3: return None
    W = Rs - Ls; ok = (np.abs(W - np.median(W)) < 1.0) & (np.abs(Ls - np.median(Ls)) < 1.0) & (np.abs(Rs - np.median(Rs)) < 1.0)
    if ok.sum() < 3: return None
    out = []
    for e in (Ls, Rs):
        x, y = ds[ok], e[ok]; w = np.ones(len(x))
        for _ in range(3):
            k_, b_ = np.polyfit(x, y, 1, w=w) if np.ptp(x) > 2 else (0.0, np.median(y)); k_ = float(np.clip(k_, -0.05, 0.05)); b_ = float(np.median(y - k_ * x)); w = (np.abs(y - (k_ * x + b_)) < 0.3) + 1e-3
        out.append(b_)
    return out[0], out[1]
def end_edges(lineg, p, t_out, h, flip, jline=-1, reach=30.0):
    """the measured road's (left, right) offsets where a fill ends at p, in the direction -t_out (the fill's direction): walk
    outward along the road's own line up to 30 m at its level (following its grade), a section every metre, edges fitted"""
    s0 = lineg.project(shapely.Point(*p)); L = lineg.length
    tl = np.asarray(lineg.interpolate(min(s0 + 0.5, L)).coords[0]) - np.asarray(lineg.interpolate(max(s0 - 0.5, 0)).coords[0])
    sgn = 1.0 if np.dot(tl, t_out) >= 0 else -1.0   # (walk the line the way t_out points)
    ds, Ls, Rs = [], [], []; hc = h; miss = 0
    for d in np.arange(1.0, reach + 0.01, 1.0):
        s_ = s0 + sgn * d
        if s_ < 0 or s_ > L: break
        q = np.asarray(lineg.interpolate(s_).coords[0]); ip_, it_, hh_ = surf_at(q[None])
        if not len(hh_): miss += 1; continue
        hq = float(hh_[np.argmin(np.abs(hh_ - hc))])
        if abs(hq - hc) > 0.3 + 0.1 * (miss + 1) and not (d <= 10 and abs(hq - h) <= 1.5): miss += 1; continue
        hc = hq; miss = 0
        r = msection(q, t_out, hq)   # (offsets in the frame of t_out, the outward direction)
        if r is None: continue
        # where the surface runs on into another road at this level (a merge) there is no edge: stop halfway to its line
        nr_ = np.array([-t_out[1], t_out[0]]); lo_, hi_ = r; nb = [k for k in RLPT.query_ball_point(q, 25.0) if RLPI[k] != jline]
        if nb:
            rel = RLP[nb] - q; o_ = rel @ nr_; a_ = rel @ t_out; c_ = (np.abs(a_) <= 2.0) & (np.abs(o_) >= 1.0)
            if c_.any():
                ip2, it2, hh2 = surf_at(RLP[np.array(nb)[c_]]); same = np.zeros(c_.sum(), bool); same[ip2[np.abs(hh2 - hq) < 0.6]] = True
                for o2 in o_[c_][same]:
                    if o2 > 0: hi_ = min(hi_, o2 / 2)
                    else: lo_ = max(lo_, o2 / 2)
        ds.append(d); Ls.append(lo_); Rs.append(hi_)
    f = fit_edges(ds, Ls, Rs)
    if f is None: return None
    return (-f[1], -f[0]) if flip else f   # (outward frame -> the fill's frame: at the start end outward is backwards, left/right swap)
def trim(poly, predf):
    """fills follow the road through them. Each centre line crossing the fill gets the part of the fill nearest to it; that part
    is cut to a corridor as wide as the measured road where the line enters and leaves (averaged), if the two ends are within
    half a lane of each other. Lines whose ends differ more, or have no measured end, keep their part as it is."""
    pcs, pcj = [], []
    for j in RLT.query(poly, predicate='intersects'):
        seg = RLINES[j].intersection(poly)
        for pc_ in getattr(seg, 'geoms', [seg]):
            if pc_.geom_type != 'LineString' or pc_.length < 1.0: continue
            P_ = np.asarray(pc_.coords); tA = P_[1] - P_[0]; tA /= max(np.hypot(*tA), 1e-9); tB = P_[-1] - P_[-2]; tB /= max(np.hypot(*tB), 1e-9)
            if end_level(P_[0], -tA, predf(P_[0])) is None and end_level(P_[-1], tB, predf(P_[-1])) is None: continue   # (a road at another level crossing over/under the fill)
            pcs.append(pc_); pcj.append(j)
    if not pcs: return poly, ['no road line through it']
    # nearest-line partition (Voronoi of points along the lines)
    pts_, lab = [], []
    for k_, pc_ in enumerate(pcs):
        q = shapely.get_coordinates(shapely.segmentize(pc_, 1.0)); pts_.append(q); lab += [k_] * len(q)
    pts_ = np.vstack(pts_); lab = np.array(lab)
    if len(pcs) == 1: parts = [poly]
    else:
        vor = shapely.voronoi_polygons(shapely.MultiPoint(pts_), extend_to=poly.buffer(5)); cells = list(vor.geoms)
        own_ = shapely.STRtree(cells); ci = np.full(len(cells), -1)
        for q_, l_ in zip(pts_, lab):
            for c_ in own_.query(shapely.Point(*q_), predicate='intersects'): ci[c_] = l_
        parts = [poly.intersection(unary_union([cells[c_] for c_ in np.flatnonzero(ci == k_)])) for k_ in range(len(pcs))]
    out, why = [], []
    for pc_, part, j_ in zip(pcs, parts, pcj):
        P_ = np.asarray(pc_.coords); pA, pB = P_[0], P_[-1]; tA = P_[1] - P_[0]; tA /= max(np.hypot(*tA), 1e-9); tB = P_[-1] - P_[-2]; tB /= max(np.hypot(*tB), 1e-9)
        sA, sB = end_edges(RLINES[j_], pA, -tA, predf(pA), True, j_), end_edges(RLINES[j_], pB, tB, predf(pB), False, j_)   # (in this piece's direction)
        if sA is None or sB is None:
            if os.environ.get('TRIM_DEBUG'):
                for nm_, pp_, tt_, ss_ in (('A', pA, -tA, sA), ('B', pB, tB, sB)):
                    if ss_ is None:
                        qq = np.array([pp_ + tt_ * d for d in (1, 2, 3.5, 5, 7.5, 10)]); ip_, it_, hh_ = surf_at(qq)
                        DBG.append({'end': nm_, 'pred': round(predf(pp_), 2), 'heights_1_to_10m': [sorted(set(np.round(hh_[ip_ == k], 1).tolist())) for k in range(len(qq))], 'in_outline_1m': bool(OUTL.contains(shapely.Point(*(pp_ + tt_))))})
            out.append(part); why.append('no measured end'); continue
        # the width it leaves -> the width it enters, each edge on its own, smoothstep along the line (no kink at either end)
        L_ = shapely.LineString(np.r_[[pA - tA * 1.0], P_, [pB + tB * 1.0]]); n_ = max(2, int(L_.length / 0.5) + 1); S_ = np.linspace(0, L_.length, n_)
        C_ = shapely.get_coordinates(shapely.line_interpolate_point(L_, S_)); d_ = np.gradient(C_, axis=0); d_ /= np.maximum(np.hypot(*d_.T), 1e-9)[:, None]; nr = np.c_[-d_[:, 1], d_[:, 0]]
        u_ = S_ / L_.length; u_ = u_ * u_ * (3 - 2 * u_); El, Er = C_ + nr * (sA[0] + (sB[0] - sA[0]) * u_)[:, None], C_ + nr * (sA[1] + (sB[1] - sA[1]) * u_)[:, None]
        cp = shapely.make_valid(shapely.Polygon(np.r_[El, Er[::-1]])); out.append(part.intersection(cp)); why.append('trimmed')
    return unary_union(out), why
FT, FCLS, REG = [], [], []; TRIMLOG = {}; GUARD = [0]
for root, ks in grp.items():
    gc = {}
    for k in ks:
        for c, (p, _) in SEEDS[k]['own'].items(): gc.setdefault(c, []).append(p)
    if len(gc) * RS * RS < 2: continue
    jj = np.array([c[0] for c in gc]); ii = np.array([c[1] for c in gc]); GP = np.array([np.mean(v) for v in gc.values()])
    boxes = shapely.box(x0 + ii * RS - RS / 2, z0 + jj * RS - RS / 2, x0 + ii * RS + RS / 2, z0 + jj * RS + RS / 2)
    reg = shapely.coverage_union_all(boxes).simplify(0.6).buffer(0.4, join_style='mitre').simplify(0.25).intersection(OUTL)
    regb = reg.buffer(2.0)
    # measured triangles at this level near the region
    cand = MTREE.query(regb, predicate='intersects'); cen = MP[cand].mean(1)
    pj = np.clip(np.round((cen[:, 1] - z0) / RS).astype(int), 0, GH - 1); pi_ = np.clip(np.round((cen[:, 0] - x0) / RS).astype(int), 0, GW - 1)
    # predicted height at the triangle: nearest owned cell
    oc = cKDTree(np.c_[x0 + ii * RS, z0 + jj * RS]); _, n_ = oc.query(cen); pr = GP[n_]
    lvl = cand[np.abs(MH[cand].mean(1) - pr) < 1.0]
    hole = reg.difference(unary_union(shapely.polygons(np.concatenate([MP[lvl], MP[lvl][:, :1]], 1)))) if len(lvl) else reg
    _pieces = []
    for poly in getattr(hole, 'geoms', [hole]):
        if poly.geom_type != 'Polygon' or poly.area < 1.0: continue
        tp, why = trim(poly, lambda p: float(GP[oc.query(p)[1]]))
        for w_ in why: TRIMLOG[w_] = TRIMLOG.get(w_, 0) + 1
        TRIMLOG['area_before'] = TRIMLOG.get('area_before', 0) + 0; TRIMLOG['area_before'] = TRIMLOG.get('area_before', 0) + poly.area; TRIMLOG['area_after'] = TRIMLOG.get('area_after', 0) + tp.area
        _pieces += [g for g in getattr(tp, 'geoms', [tp]) if g.geom_type == 'Polygon' and g.area >= 1.0]
    for poly in _pieces:
        poly = shapely.make_valid(shapely.set_precision(poly, 1e-3))
        if poly.geom_type != 'Polygon':
            ps = [g for g in getattr(poly, 'geoms', []) if g.geom_type == 'Polygon']
            if not ps: continue
            poly = max(ps, key=lambda g: g.area)
        def exact(r):   # measured vertices back to their exact coordinates (the snap moved them < 1 mm)
            d, n = MVT.query(r); r = r.copy(); k = d < 2e-3; r[k] = MVKA[n[k]] if k.any() else r[k]; return r
        rings = [exact(np.asarray(poly.exterior.coords)[:-1])] + [exact(np.asarray(r.coords)[:-1]) for r in poly.interiors]
        V, S, hl = [], [], []; seen = {}
        for r in rings:
            keep = [p_ for q, p_ in enumerate(r) if np.hypot(*(p_ - r[q - 1])) > 1e-4]
            if len(keep) < 3: continue
            ism = MVT.query(np.array(keep))[0] < 1e-5; dens = []
            for q in range(len(keep)):   # split long free (outline-side) segments; measured-side segments keep the measured vertices only
                a_, b_ = keep[q], keep[(q + 1) % len(keep)]; dens.append(a_); L_ = np.hypot(*(b_ - a_))
                if not (ism[q] and ism[(q + 1) % len(keep)]) and L_ > 1.5:
                    for t in np.linspace(0, 1, int(np.ceil(L_ / 1.5)) + 1)[1:-1]: dens.append(a_ + (b_ - a_) * t)
            keep = dens
            ids = []
            for p_ in keep:
                key = (round(p_[0], 4), round(p_[1], 4))
                if key not in seen: seen[key] = len(V); V.append(p_)
                ids.append(seen[key])
            S += [(ids[q], ids[(q + 1) % len(ids)]) for q in range(len(ids)) if ids[q] != ids[(q + 1) % len(ids)]]
            if r is not rings[0]: hl.append(shapely.Polygon(r).representative_point().coords[0])
        if len(V) < 3: continue
        d_ = {'vertices': np.array(V), 'segments': np.array(S)}
        if hl: d_['holes'] = np.array(hl)
        try: t_ = tr.triangulate(d_, 'pa2Y')
        except Exception: continue
        XV, TV = t_['vertices'], t_['triangles']
        if not len(TV): continue
        # fixed: vertices that are measured vertices at this level (match by position, pick the column whose height fits)
        prv = GP[oc.query(XV)[1]]
        fixed = np.full(len(XV), np.nan); gid = -np.ones(len(XV), int)
        dd, nn = MVT.query(XV)
        for q in np.flatnonzero(dd < 1e-5):
            opts = [(abs(Y[sh][v, c] - prv[q]), sh, v, c) for sh, v, c in MV[MVK[nn[q]]]]
            e, sh, v, c = min(opts)
            if e < 0.5: fixed[q] = Y[sh][v, c]; gid[q] = vid(sh, v, c)
        rest = np.flatnonzero(gid < 0)
        if len(rest):
            ip_, ie_ = MBT.query(shapely.points(XV[rest]), predicate='dwithin', distance=1e-3); best = {}
            for p_, e_ in zip(ip_, ie_):
                sh, a, b, k_ = MBE[e_]; col = TC[sh][MT[k_][1]] - 1; pa, pb = X[sh][a], X[sh][b]; q = XV[rest[p_]]
                t = np.clip(np.dot(q - pa, pb - pa) / max(np.dot(pb - pa, pb - pa), 1e-12), 0, 1); he = Y[sh][a, col] + t * (Y[sh][b, col] - Y[sh][a, col]); err = abs(he - prv[rest[p_]])
                if err < 0.5 and (p_ not in best or err < best[p_][0]): best[p_] = (err, he, k_)
            for p_, (err, he, k_) in best.items():
                q = rest[p_]; fixed[q] = he; gid[q] = len(OUTV); OUTV.append((XV[q, 0], XV[q, 1], he)); SPLITS.setdefault(k_, []).append(gid[q])
        if np.isfinite(fixed).sum() < 2: continue
        # one ring of measured triangles at this level around fixed vertices (C1 through the seam)
        fx = set(gid[gid >= 0].tolist()); ringT = []
        Vall = [tuple(p) for p in XV]; loc = {}
        for q in np.flatnonzero(gid >= 0): loc[gid[q]] = q
        for c_ in lvl:
            sh, ti = MT[c_]; vs = TT[sh][ti]; col = TC[sh][ti] - 1; g3 = [OUTI.get((sh, int(v), int(col))) for v in vs]
            if not any(g in fx for g in g3 if g is not None): continue
            idx = []
            for v, g in zip(vs, g3):
                g = vid(sh, v, col) if g is None else g
                if g not in loc: loc[g] = len(Vall); Vall.append((X[sh][v, 0], X[sh][v, 1]))
                idx.append(loc[g])
            ringT.append(idx)
        V2 = np.array(Vall); n = len(V2); hfix = np.full(n, np.nan); hfix[:len(XV)] = fixed
        inv = {q: g for g, q in loc.items()}
        for q in range(len(XV), n): hfix[q] = OUTV[inv[q]][2]
        Tall = np.vstack([TV] + ([np.array(ringT)] if ringT else []))
        Q = cotan_bilap(V2, Tall); free = ~np.isfinite(hfix)
        # data: stage-2 path seeds keep their heights softly; everything else only a weak pull to the seed (fallback)
        w = np.zeros(n); dval = np.zeros(n)
        for k in ks:
            s = SEEDS[k]; inside = shapely.contains_xy(s['poly'], V2[:, 0], V2[:, 1]) & free
            if inside.any():
                d, nq = s['tree'].query(V2[inside]); w[inside] = 1.0 if s['data'] else 1e-3; dval[inside] = s['P3'][nq, 2]
        out_ = free & (w == 0); w[out_] = 1e-4; dval[out_] = prv[np.minimum(np.flatnonzero(out_), len(XV) - 1)] if out_.any() else 0
        Qff = Q[free][:, free] + sparse.diags(w[free]); rhs = -Q[free][:, ~free] @ hfix[~free] + w[free] * dval[free]
        h = hfix.copy(); h[free] = spsolve(Qff.tocsc(), rhs)
        ref = np.r_[hfix[np.isfinite(hfix)], dval[w >= 1.0]]; lo_, hi_ = ref.min() - 1.0, ref.max() + 1.0
        if free.any() and (not np.all(np.isfinite(h)) or h[free].min() < lo_ or h[free].max() > hi_):
            E_ = np.sort(np.r_[Tall[:, [0, 1]], Tall[:, [1, 2]], Tall[:, [2, 0]]], 1); E_ = np.unique(E_, axis=0)
            Wm = sparse.csr_matrix((np.ones(2 * len(E_)), (np.r_[E_[:, 0], E_[:, 1]], np.r_[E_[:, 1], E_[:, 0]])), shape=(n, n)); Lu = sparse.diags(np.asarray(Wm.sum(1)).ravel()) - Wm
            Luf = Lu[free][:, free] + sparse.diags(np.maximum(w[free], 1e-4)); rh = -Lu[free][:, ~free] @ hfix[~free] + np.maximum(w[free], 1e-4) * dval[free]
            h = hfix.copy(); h[free] = spsolve(Luf.tocsc(), rh); h = np.clip(h, lo_, hi_); GUARD[0] += 1
        fxv = hfix[np.isfinite(hfix)]
        diag = {'fixed_spread_m': round(float(np.ptp(fxv)), 2), 'overshoot_m': round(float(max(0, h[:len(XV)].max() - fxv.max(), fxv.min() - h[:len(XV)].min())), 2),
                'dev_from_pred_max_m': round(float(np.abs(h[:len(XV)] - prv).max()), 2), 'mid': [round(float(XV[:, 0].mean()), 1), round(float(XV[:, 1].mean()), 1)]}
        # output: fill vertices (new unless fixed), triangles
        g_all = gid.copy()
        for q in np.flatnonzero(gid < 0): g_all[q] = len(OUTV); OUTV.append((XV[q, 0], XV[q, 1], h[q]))
        cen = XV[TV].mean(1); cls = np.ones(len(TV), int) * 4
        for c_, pp in CLSP.items(): cls[shapely.contains_xy(pp, cen[:, 0], cen[:, 1]) & (cls == 4)] = c_
        FT.append(g_all[TV]); FCLS.append(cls)
        REG.append({'seeds': [SEEDS[k]['src'] for k in ks], 'area_m2': round(poly.area, 1), 'fixed_boundary_verts': int(np.isfinite(fixed).sum()), 'free_verts': int(free[:len(XV)].sum())} | diag)
lap('fill')
# measured triangles (smoothed, walls out) into the same vertex list
MTo, MCLS, MST, MSRC = [], [], [], []
for k_, (sh, i) in enumerate(MT):
    g3 = [vid(sh, v, TC[sh][i] - 1) for v in TT[sh][i]]
    if k_ not in SPLITS: MTo.append(g3); MCLS.append(TC[sh][i]); MST.append(ST[sh][i]); MSRC.append((SHID[sh], int(i))); continue
    ring = list(dict.fromkeys(g3 + SPLITS[k_])); P_ = np.array([OUTV[g] for g in ring]); c = P_.mean(0) if False else np.array([OUTV[g] for g in g3]).mean(0)
    ang = np.arctan2(P_[:, 1] - c[1], P_[:, 0] - c[0]); ring = [ring[j] for j in np.argsort(ang)]
    gc = len(OUTV); OUTV.append(tuple(c))
    for j in range(len(ring)): MTo.append([ring[j], ring[(j + 1) % len(ring)], gc]); MCLS.append(TC[sh][i]); MST.append(ST[sh][i]); MSRC.append((SHID[sh], int(i)))
MTo = np.array(MTo); MCLS = np.array(MCLS); rep['split_measured_tris'] = len(SPLITS)
V = np.array(OUTV); Tall = np.vstack([MTo] + FT); src = np.r_[np.zeros(len(MTo), int), np.ones(sum(len(f) for f in FT), int)]; cls = np.r_[MCLS] if not FCLS else np.r_[MCLS, np.concatenate(FCLS)]
WT = np.vstack([np.c_[X[sh][TT[sh][WALL[sh]]].reshape(-1, 2), Y[sh][TT[sh][WALL[sh]], (TC[sh][WALL[sh]] - 1)[:, None]].reshape(-1)].reshape(-1, 3, 3) for sh in SH if WALL[sh].any()]) if any(WALL[sh].any() for sh in SH) else np.zeros((0, 3, 3))
struct = np.r_[np.array(MST, bool), np.zeros(int(src.sum()), bool)]   # (measured triangles on a structure: deck sheet or flagged; fills not)
msrc = np.vstack([np.array(MSRC, int).reshape(-1, 2), -np.ones((int(src.sum()), 2), int)]); rep['solve_guard_used'] = GUARD[0]
np.savez_compressed(D / f'rm25_{A}.npz', V=V, T=Tall, src=src, cls=cls, walls=WT, struct=struct, msrc=msrc)
# seam check: fill edges that are also measured edges must share vertex ids (by construction); report fill vertices within 1 mm of a measured vertex but not merged
mv = set(MTo.ravel().tolist()); fv = set(np.concatenate(FT).ravel().tolist()) if FT else set(); shared = len(mv & fv)
near_unmerged = 0
if FT:
    fo = np.array(sorted(fv - mv)); mo = np.array(sorted(mv)); d, _ = cKDTree(V[mo, :2]).query(V[fo, :2]); near_unmerged = int((d < 1e-3).sum())
rep['trim_debug'] = DBG[:40]
rep['trim'] = {k: (round(v) if isinstance(v, float) else v) for k, v in TRIMLOG.items()}
rep.update({'measured_tris': int(len(MTo)), 'fill_tris': int(src.sum()), 'fill_regions': len(REG), 'fill_area_m2': round(sum(r['area_m2'] for r in REG)), 'shared_seam_verts': shared, 'unmerged_seam_verts': near_unmerged, 'seconds': T_ | {'total': round(time.time() - t0, 1)}, 'regions': REG})
(D / f'rm25_{A}.json').write_text(json.dumps(rep, indent=1)); print(json.dumps({k: v for k, v in rep.items() if k != 'regions'}))
