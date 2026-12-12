"""Road layout built from splines (#638, the constructed path): the scan is measurement only, never the mesh.

    RM_OUT=out_layout python rm40_layout.py A

 1. widths: each road's kerb lines from the road model (rm33) made deliberate - one width and centre offset per OSM way (the
    median of the measured edges; OSM lanes where unmeasured or built after the scan), blended over 20 m where one way meets the
    next. Two unjoined roads at about one height whose ribbons overlap split the overlap (each gives half);
 2. road sheets: each road in 5 m pieces; pieces of roads OSM joins, touching at about one height, are one sheet (one surface).
    A sheet's outline is the union of its pieces, closed by 2 m (rounded junction corners);
 3. sidewalks: per road side, where the city sidewalk lies along >= 30% of it, a band of one width (the city's, median, 1.5-6 m)
    from the kerb line outward along the whole road, rounded at corners, minus the road surfaces at its level;
 4. medians: the city medians minus roads and sidewalks; gaps narrower than 1.5 m between pieces filled as median;
 5. one planar layout per level group (sheets touching at about one height): every piece's boundary in one constrained
    triangulation, so neighbouring pieces share vertices (no holes, no overlaps);
 6. heights per piece: road = the road model's profile (each road meeting a higher-ranked road it joins takes that surface,
    blended over ~10 m) + a 2% crown (one-way motorway/links: 2% cross-fall), roads blended by width in junctions; sidewalk = the
    road edge + 0.15 m, rising 1.5% away from the kerb; median = the road around it + 0.15 m. Where two pieces meet at different
    heights (a kerb, a barrier step) the vertices are split and a vertical face added (walls).
In: out/rm33_<A>_model.pkl, rm29_<A>_meta.pkl, base_<A>/rm9_<A>_outlines.pkl (city outlines), OSM ways. Out: <RM_OUT>/rm32_<A>.npz
(the fields rm29/rm35/rm26 read) + rm40_<A>.json."""
import json, os, pickle, sys, time
from pathlib import Path
import numpy as np, shapely
from shapely.ops import unary_union
import triangle as tr
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d, uniform_filter1d
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
SRC = Path(__file__).parent / 'out'; D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out_layout')); A = sys.argv[1]; t0 = time.time(); D.mkdir(exist_ok=True)
MODEL = pickle.loads((SRC / f'rm33_{A}_model.pkl').read_bytes()); M = MODEL['lines']; META = pickle.loads((SRC / f'rm29_{A}_meta.pkl').read_bytes())
OUTL = pickle.loads((SRC / f'base_{A}' / f'rm9_{A}_outlines.pkl').read_bytes()); CITY_SW, CITY_MD = OUTL['sw'].buffer(0), OUTL['md'].buffer(0)
# city medians have no height: each gets one from the scan's ground points inside it (measurement only), so it goes to the level
# group at its own height (a median under a raised road is not the raised road's)
_pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); _g = np.isin(_pts['cls'], (1, 2))
_PX, _PZ, _PY = _pts['x'][_g].astype(float), _pts['z'][_g].astype(float), _pts['y'][_g].astype(float)
def median_level(poly):
    b = poly.bounds; k = (_PX >= b[0]) & (_PX <= b[2]) & (_PZ >= b[1]) & (_PZ <= b[3])
    if k.sum() < 3: return np.nan
    inn = shapely.contains_xy(poly, _PX[k], _PZ[k]); return float(np.percentile(_PY[k][inn], 20)) if inn.sum() >= 3 else np.nan
REP = {}; FADE = 6.0   # (m: a road's say fades to nothing this far beyond its kerb: where two roads meet, each eases onto the other over it)
NOKERB = {'motorway', 'motorway_link', 'trunk', 'trunk_link'}
RANK = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'motorway_link': 5, 'trunk_link': 5, 'primary_link': 5, 'secondary_link': 5, 'tertiary_link': 5, 'residential': 6, 'unclassified': 6, 'service': 7}

# ---- OSM connectivity (as rm33: shared node, a short junction piece, or both ending on one road within 40 m: a merge)
W_ = [w for w in CM.osm_ways(A) if 'highway' in w['tags']]; WT = {w['id']: w['tags'] for w in W_}; NODE = {}
for w in W_:
    for x_, z_ in zip(w['x'], w['z']): NODE.setdefault((round(x_, 4), round(z_, 4)), set()).add(w['id'])
NB = {w['id']: set() for w in W_}
for ids in NODE.values():
    for a_ in ids: NB[a_] |= ids
WL = {w['id']: float(np.hypot(np.diff(w['x']), np.diff(w['z'])).sum()) for w in W_}
WEND = {w['id']: {(round(w['x'][0], 4), round(w['z'][0], 4)), (round(w['x'][-1], 4), round(w['z'][-1], 4))} for w in W_}
WPOS = {w['id']: {(round(x_, 4), round(z_, 4)): float(c_) for x_, z_, c_ in zip(w['x'], w['z'], np.r_[0, np.cumsum(np.hypot(np.diff(w['x']), np.diff(w['z'])))])} for w in W_}
_MP = {}
def meet_pts(a_, b_):
    """where ways a and b meet: their shared nodes, or the nodes of the short piece / merge road joining them"""
    a_, b_ = int(a_), int(b_)
    if a_ == b_: return np.zeros((0, 2))
    k_ = (min(a_, b_), max(a_, b_))
    if k_ not in _MP:
        na, nb = set(WPOS.get(a_, {})), set(WPOS.get(b_, {})); pts = na & nb
        for c_ in (NB.get(a_, set()) & NB.get(b_, set())) - {a_, b_}:
            if WL.get(c_, 1e9) < 30 or connected(a_, b_): pts |= (na | nb) & set(WPOS.get(c_, {}))
        _MP[k_] = np.array(sorted(pts)) if pts else np.zeros((0, 2))
    return _MP[k_]
_NMC = {}
def near_meet(li, lj, xy, r):
    """roads li and lj meet (any of their ways, at a shared node / short piece / merge road) within r of xy"""
    k_ = (min(li, lj), max(li, lj))
    if k_ not in _NMC:
        pts = [meet_pts(a_, b_) for a_ in np.unique(M[li]['wid']) for b_ in np.unique(M[lj]['wid'])]; pts = [p_ for p_ in pts if len(p_)]
        _NMC[k_] = np.vstack(pts) if pts else np.zeros((0, 2))
    m_ = _NMC[k_]; return len(m_) > 0 and float(np.min(np.hypot(*(m_ - xy).T))) < r
_CC = {}
def connected(a_, b_):
    a_, b_ = int(a_), int(b_)
    if a_ == b_ or b_ in NB.get(a_, ()): return True
    k_ = (min(a_, b_), max(a_, b_))
    if k_ not in _CC:
        r = False
        for c_ in (NB.get(a_, set()) & NB.get(b_, set())) - {a_, b_}:
            if WL.get(c_, 1e9) < 30: r = True; break
            pa = [WPOS[c_][k] for k in WPOS[c_] if k in WEND.get(a_, ())]; pb = [WPOS[c_][k] for k in WPOS[c_] if k in WEND.get(b_, ())]
            if pa and pb and min(abs(x - y) for x in pa for y in pb) < 40: r = True; break
        _CC[k_] = r
    return _CC[k_]

# ---- per line geometry
for li, m in enumerate(M):
    Q = m['Q']; n = len(Q); t = np.gradient(Q, axis=0) if n > 1 else np.array([[1.0, 0.0]]); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    m['t'] = t; m['nr'] = np.c_[-t[:, 1], t[:, 0]]; m['wid'] = np.asarray(META[li]['wid'], int); m['pscan'] = np.asarray(m.get('pscan', np.zeros(n, bool)), bool)
    h = m['h']; g = np.isfinite(h); m['h'] = np.interp(np.arange(n), np.flatnonzero(g), h[g]) if g.any() else h
    m['ok'] = g.any() and n >= 3

# ---- 1. deliberate widths
for li, m in enumerate(M):
    if not m['ok']: continue
    n = len(m['Q']); Wd = np.full(n, np.nan); Cc = np.zeros(n)
    for w_ in np.unique(m['wid']):
        k = m['wid'] == w_; meas = k & ~m['pscan'] & np.isfinite(m['L']) & np.isfinite(m['R'])
        tg = WT.get(int(w_), {}); lanes = float(str(tg.get('lanes', '2' if tg.get('oneway') != 'yes' else '1')).split(';')[0] or 1)
        if meas.sum() >= 10 and not m['pscan'][k].mean() > 0.5:
            Wd[k] = float(np.median((m['R'] - m['L'])[meas])); Cc[k] = float(np.median(((m['R'] + m['L']) / 2)[meas]))
        else: Wd[k] = lanes * 3.5 + (1.5 if m['cls'] in NOKERB or 'link' in m['cls'] else 0.0); Cc[k] = 0.0
    m['W0'] = Wd.copy()   # (each way's own width, unblended: a trunk keeps it up to a split)
    Wd = uniform_filter1d(uniform_filter1d(Wd, 21, mode='nearest'), 21, mode='nearest'); Cc = uniform_filter1d(uniform_filter1d(Cc, 21, mode='nearest'), 21, mode='nearest')
    Wd = np.maximum(Wd, 3.0)
    # the centre line itself: midway between the scan-fitted kerbs (the OSM line where unmeasured, plus its way's offset), smoothed
    # as a curve (second differences, ~10 m): curves follow the real kerbs, straights stay straight; the edges a steady width
    # either side of it
    Q0, nr0 = m['Q'], m['nr']; meas = np.isfinite(m['L']) & np.isfinite(m['R']) & ~m['pscan']
    Cm = np.where(meas[:, None], Q0 + nr0 * ((np.nan_to_num(m['L']) + np.nan_to_num(m['R'])) / 2)[:, None], Q0 + nr0 * Cc[:, None])
    wgt = np.where(meas, 1.0, 0.3); wgt[[0, -1]] = 50.0   # (ends held: they meet other roads)
    if n >= 5:
        Dm_ = sparse.diags([np.ones(n - 2), -2 * np.ones(n - 2), np.ones(n - 2)], [0, 1, 2], shape=(n - 2, n)); A_ = (sparse.diags(wgt) + 3000.0 * (Dm_.T @ Dm_)).tocsc()
        Cs = np.c_[spsolve(A_, wgt * Cm[:, 0]), spsolve(A_, wgt * Cm[:, 1])]
    else: Cs = Cm
    t_ = np.gradient(Cs, axis=0); t_ /= np.maximum(np.hypot(*t_.T), 1e-9)[:, None]
    m['Q'], m['t'], m['nr'] = Cs, t_, np.c_[-t_[:, 1], t_[:, 0]]; m['Lw'], m['Rw'] = -Wd / 2, Wd / 2
LIVE = [li for li, m in enumerate(M) if m['ok']]
# splits and merges, OUTER kerbs only: where a road B leaves a through road A at < 30 deg (joined there), the trunk's kerbs carry
# on onto the two outer kerbs - B's kerb on the side away from A, and A's kerb on the side away from B. Each trunk kerb is extended
# past the node along its own bend (lateral = a s + b s^2, fitted to its last 25 m of kerb points); the outer kerb sits where its
# road's sideways line meets that extension at the node, blending to its own kerb over SPLIT_L m. Inner kerbs (the gore) untouched
SPLIT_L = 40.0; REP['splits'] = []
_ST = {li: cKDTree(M[li]['Q']) for li in LIVE}
def _ext_curve(A_, ka, adir, side):
    """the trunk's kerb on `side` (-1 L / +1 R), carried past node ka in direction adir along its own bend: a LineString"""
    kw = np.arange(ka - adir * 25, ka - adir * 2, adir); kw = kw[(kw >= 0) & (kw < len(A_['Q']))]
    off = A_['Lw'] if side < 0 else A_['Rw']; K = A_['Q'][kw] + A_['nr'][kw] * off[kw][:, None]; k0 = A_['Q'][ka] + A_['nr'][ka] * off[ka]
    t0 = A_['t'][kw].mean(0) * adir; t0 /= max(np.hypot(*t0), 1e-9); n0 = np.array([-t0[1], t0[0]])
    sv, lv = (K - k0) @ t0, (K - k0) @ n0; X_ = np.c_[sv, sv ** 2]; ab = np.linalg.lstsq(X_, lv, rcond=None)[0] if len(kw) >= 5 else np.zeros(2)
    ss = np.linspace(-5, 90, 191); return shapely.LineString(k0 + np.outer(ss, t0) + np.outer(ab[0] * ss + ab[1] * ss ** 2, n0))
def _ray_off(m_, idx, curve):
    out = np.full(len(idx), np.nan)
    for q_, i_ in enumerate(idx):
        x_ = shapely.LineString([m_['Q'][i_] - m_['nr'][i_] * 30, m_['Q'][i_] + m_['nr'][i_] * 30]).intersection(curve)
        if not x_.is_empty: o_ = (shapely.get_coordinates(x_) - m_['Q'][i_]) @ m_['nr'][i_]; out[q_] = o_[np.argmin(np.abs(o_))]
    return out
_SPL = []   # (lb, e, dirb, la, ka, sdir, adir)
for lb in LIVE:
    RB = M[lb]; nb = len(RB['Q'])
    for e in (0, nb - 1):
        dirb = 1 if e == 0 else -1; X = RB['Q'][e]
        for la in LIVE:
            if la == lb: continue
            RA = M[la]; na = len(RA['Q']); d_, ka = _ST[la].query(X)
            if d_ > 3.0 or ka < 8 or ka > na - 9 or not connected(RB['wid'][e], RA['wid'][ka]): continue
            jf = int(np.clip(e + dirb * 20, 0, nb - 1)); far = RB['Q'][jf] - RA['Q'][ka]
            if abs(float(far @ RA['nr'][ka])) < 1.0: continue
            if abs(float(RB['t'][int(np.clip(e + dirb * 10, 0, nb - 1))] @ RA['t'][ka])) < 0.87: continue   # (a T-junction is not a split)
            sdir = 1 if float(far @ RA['nr'][ka]) > 0 else -1; adir = 1 if float(far @ RA['t'][ka]) > 0 else -1
            _SPL.append((lb, e, dirb, la, ka, sdir, adir))
            REP['splits'].append((RB['name'][:20], RA['name'][:20], round(float(X[0])), round(float(X[1])), int(lb), int(la), int(e), int(ka), int(dirb), int(adir))); break
L_ = int(SPLIT_L)
for lb, e, dirb, la, ka, sdir, adir in _SPL:   # (1: the trunk keeps its own way's width right up to the node: no taper into the branch past it)
    RA = M[la]; na = len(RA['Q']); kb_ = int(np.clip(ka - adir * 3, 0, na - 1)); wt = RA['W0'][kb_]
    kk = np.arange(ka - adir * L_, ka + adir, adir); kk = kk[(kk >= 0) & (kk < na)]; u = np.clip(np.abs(kk - ka) / L_, 0, 1); w_ = 1 - u * u * (3 - 2 * u)
    RA['Lw'][kk] = w_ * (-wt / 2) + (1 - w_) * RA['Lw'][kk]; RA['Rw'][kk] = w_ * (wt / 2) + (1 - w_) * RA['Rw'][kk]
_edits = []
for lb, e, dirb, la, ka, sdir, adir in _SPL:   # (2: the outer kerbs past the node on the trunk's kerbs carried on)
    RB, RA = M[lb], M[la]; nb, na = len(RB['Q']), len(RA['Q'])
    jj = np.arange(e, e + dirb * L_, dirb); jj = jj[(jj >= 0) & (jj < nb)]; cvB = _ext_curve(RA, ka, adir, sdir)
    oB = _ray_off(RB, jj, cvB); sb = 1 if np.nanmedian(oB) > 0 else -1
    u = np.clip(np.abs(jj - e) / L_, 0, 1); w_ = (1 - u * u * (3 - 2 * u)) * np.isfinite(oB)
    _edits.append((lb, jj, 'R' if sb > 0 else 'L', np.nan_to_num(oB), w_))
    kk = np.arange(ka, ka + adir * L_, adir); kk = kk[(kk >= 0) & (kk < na)]; cvA = _ext_curve(RA, ka, adir, -sdir)
    oA = _ray_off(RA, kk, cvA); u = np.clip(np.abs(kk - ka) / L_, 0, 1); w_ = (1 - u * u * (3 - 2 * u)) * np.isfinite(oA)
    _edits.append((la, kk, 'L' if sdir > 0 else 'R', np.nan_to_num(oA), w_))
for li_, ix, side, off, w_ in _edits:   # (applied after all are measured: one split's change never feeds another's trunk)
    key = 'Lw' if side == 'L' else 'Rw'; M[li_][key][ix] = w_ * off + (1 - w_) * M[li_][key][ix]
# (3: the gore) each branch's inner kerb, from the node out GORE_L m, at one distance from its own centre line - its own, taken
# 50-70 m out (past the split): the two inner kerbs meet at a point where they cross, and the gore is the V between them
GORE_L = 60; _gedits = []
for lb, e, dirb, la, ka, sdir, adir in _SPL:
    RB, RA = M[lb], M[la]; nb, na = len(RB['Q']), len(RA['Q'])
    jj = np.arange(e, e + dirb * GORE_L, dirb); jj = jj[(jj >= 0) & (jj < nb)]
    oc = _ray_off(RB, jj[:5], _ext_curve(RA, ka, adir, sdir)); sb = 1 if np.nanmedian(oc) > 0 else -1 if np.isfinite(oc).any() else 1
    inB = 'Lw' if sb > 0 else 'Rw'   # (B's inner side: away from its outer kerb, towards A)
    jr = np.arange(e + dirb * 50, e + dirb * 71, dirb); jr = jr[(jr >= 0) & (jr < nb)]
    if len(jr): _gedits.append((lb, jj, inB, float(np.median(RB[inB][jr]))))
    kk = np.arange(ka, ka + adir * GORE_L, adir); kk = kk[(kk >= 0) & (kk < na)]
    inA = 'Rw' if sdir > 0 else 'Lw'   # (A's inner side past the node: towards B)
    kr = np.arange(ka + adir * 50, ka + adir * 71, adir); kr = kr[(kr >= 0) & (kr < na)]
    if len(kr): _gedits.append((la, kk, inA, float(np.median(RA[inA][kr]))))
for li_, ix, key, val in _gedits:
    M[li_][key][ix] = val; M[li_].setdefault('gore', np.zeros(len(M[li_]['Q']), bool))[ix] = True   # (the gore stretch: later width steps leave it alone)
AP = np.vstack([np.c_[M[li]['Q'], M[li]['h'], np.full(len(M[li]['Q']), li), np.arange(len(M[li]['Q']))] for li in LIVE]); APT = cKDTree(AP[:, :2])
# unjoined roads at about one height whose ribbons overlap: each gives half the overlap (and 0.25 m of gap)
REP['width_split_samples'] = 0
for li in LIVE:
    m = M[li]; dL = np.zeros(len(m['Q'])); dR = np.zeros(len(m['Q'])); gz = m.get('gore', np.zeros(len(m['Q']), bool))
    for k in range(len(m['Q'])):
        if gz[k]: continue   # (a split's gore stretch keeps its kerbs)
        for q in APT.query_ball_point(m['Q'][k], 25.0):
            lj, kj = int(AP[q, 3]), int(AP[q, 4])
            if lj == li or abs(AP[q, 2] - m['h'][k]) > 1.0 or abs(float(m['t'][k] @ M[lj]['t'][kj])) < 0.7: continue
            if connected(m['wid'][k], M[lj]['wid'][kj]) or near_meet(li, lj, m['Q'][k], 80.0): continue   # (two roads at a split or merge overlap by design until the gore point)
            o = M[lj]; sL = float((o['Q'][kj] + o['nr'][kj] * o['Lw'][kj] - m['Q'][k]) @ m['nr'][k]); sR = float((o['Q'][kj] + o['nr'][kj] * o['Rw'][kj] - m['Q'][k]) @ m['nr'][k]); lo, hi = min(sL, sR), max(sL, sR)
            if hi <= 0 and hi + 0.25 > m['Lw'][k]: dL[k] = max(dL[k], (hi + 0.25 - m['Lw'][k]) / 2)
            elif lo >= 0 and lo - 0.25 < m['Rw'][k]: dR[k] = max(dR[k], (m['Rw'][k] - (lo - 0.25)) / 2)
    if dL.any() or dR.any():
        REP['width_split_samples'] += int((dL > 0).sum() + (dR > 0).sum())
        _nL = np.minimum(m['Lw'] + gaussian_filter1d(dL, 3, mode='nearest'), -1.5); _nR = np.maximum(m['Rw'] - gaussian_filter1d(dR, 3, mode='nearest'), 1.5)
        m['Lw'] = np.where(gz, m['Lw'], _nL); m['Rw'] = np.where(gz, m['Rw'], _nR)   # (nor is it pinned to the minimum width)

# ---- 2. road sheets
def ribbon(m, a, b, L=None, R=None):
    L = m['Lw'] if L is None else L; R = m['Rw'] if R is None else R; Q = m['Q'][a:b + 1]; nr = m['nr'][a:b + 1]
    if len(Q) < 2: return None
    p = shapely.Polygon(np.r_[Q + nr * L[a:b + 1, None], (Q + nr * R[a:b + 1, None])[::-1]]); return shapely.make_valid(p).buffer(0)
CH = []   # (poly, line, a, b, h)
for li in LIVE:
    m = M[li]; n = len(m['Q'])
    for a in range(0, n - 1, 5):
        b = min(a + 5, n - 1); p = ribbon(m, a, b)
        if p is not None and not p.is_empty: CH.append((p, li, a, b, float(m['h'][a:b + 1].mean())))
# levels between roads, not per piece: where a chunk lies under a higher road's chunk (overlapping in plan, > 1.5 m below), that
# part of it is cut out along the higher road's kerbs and goes to the layer under; the higher road is never cut. Open parts form
# layer 0; the parts under a bridge layer 1 (their own surfaces, triangulated apart)
_CT0 = shapely.STRtree([c[0] for c in CH]); CH2 = []
for i, (p, li, a, b, h) in enumerate(CH):
    hiC = [CH[j][0] for j in _CT0.query(p.buffer(0.1), predicate='intersects') if j != i and CH[j][4] > h + 1.5]
    ov = [p.intersection(q) for q in hiC]
    ov = [q for q in ov if not q.is_empty and q.area > 0.01]   # (every overlap, however small: a scrap left at the lower level inside the higher road's footprint would become its own surface there and be cut out of the higher road)
    if not hiC: CH2.append((p, li, a, b, h, 0)); continue
    U_ = unary_union(ov).buffer(0) if ov else shapely.Polygon(); op = p.difference(unary_union(hiC).buffer(0.05)).buffer(0); un = p.intersection(U_).buffer(0) if ov else U_   # (kept 5 cm off every higher road it overlaps or merely touches)   # (the open part kept 5 cm off the higher road: touching, the two would merge into one outline in a sheet that holds both, and be triangulated as one sloping surface between the levels)
    if not op.is_empty and op.area > 0.2: CH2.append((op, li, a, b, h, 0))
    if not un.is_empty and un.area > 0.2: CH2.append((un, li, a, b, h, 1))
CH = CH2; CT = shapely.STRtree([c[0] for c in CH]); par = list(range(len(CH)))
REP['under_pieces'] = int(sum(c[5] for c in CH))
def find(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
for i, (p, li, a, b, h, lay) in enumerate(CH):
    for j in CT.query(p.buffer(0.3), predicate='intersects'):
        if j <= i: continue
        p2, lj, a2, b2, h2, lay2 = CH[j]
        if abs(h - h2) > 0.6 or lay != lay2: continue
        if li == lj:
            if abs(a - a2) <= 5: par[find(i)] = find(j)
            continue
        if any(connected(w1, w2) for w1 in np.unique(M[li]['wid'][a:b + 1]) for w2 in np.unique(M[lj]['wid'][a2:b2 + 1])): par[find(i)] = find(j)
SID = np.array([find(i) for i in range(len(CH))]); _u, SID = np.unique(SID, return_inverse=True); NS = len(_u)
SHEET = []
for s in range(NS):
    ps = [CH[i][0] for i in np.flatnonzero(SID == s)]; U = unary_union(ps).buffer(0)
    # kerb returns: at each junction node, the corners between the roads that meet THERE (their own ribbons only, so a gap to any
    # other road is never filled) rounded with a radius by road type: 6 m streets, 8 m where a primary/secondary road is involved;
    # none where a motorway or slip road is involved (those join as merges)
    _ls = sorted({CH[i][1] for i in np.flatnonzero(SID == s)}); fil = []
    for key_, ids in NODE.items():
        meet_l = sorted({l for l in _ls for w_ in ids if w_ in set(M[l]['wid'].tolist())})
        if len(meet_l) < 2: continue
        cls_ = [M[l]['cls'] for l in meet_l]
        if any(c_ in NOKERB or 'link' in c_ for c_ in cls_): continue
        R_ = 8.0 if any(c_ in ('primary', 'secondary', 'trunk') for c_ in cls_) else 6.0
        disc = shapely.Point(*key_).buffer(4 * R_)
        loc = unary_union([CH[i][0] for i in np.flatnonzero(SID == s) if CH[i][1] in meet_l]).intersection(disc.buffer(R_))
        if loc.is_empty: continue
        fil.append(loc.buffer(R_, join_style='round').buffer(-R_, join_style='round').intersection(disc).difference(loc))
    if fil: U = unary_union([U] + fil).buffer(0)
    lines = sorted({CH[i][1] for i in np.flatnonzero(SID == s)}); hs = [CH[i][4] for i in np.flatnonzero(SID == s)]
    deck = float(np.mean([M[CH[i][1]]['deck'][CH[i][2]:CH[i][3] + 1].mean() for i in np.flatnonzero(SID == s)])) > 0.5
    SHEET.append({'poly': U, 'lines': lines, 'h': (min(hs), max(hs)), 'deck': deck, 'chunks': np.flatnonzero(SID == s), 'layer': int(CH[np.flatnonzero(SID == s)[0]][5])})
# a sheet doesn't cover another sheet at about its height (two unjoined surfaces side by side): the later (lower-ranked) loses the overlap
order = sorted(range(NS), key=lambda s: min(RANK.get(M[l]['cls'], 7) for l in SHEET[s]['lines']))
for i_, s in enumerate(order):
    for s2 in order[:i_]:
        if SHEET[s]['layer'] != SHEET[s2]['layer']: continue   # (a surface under a bridge never cuts the one over it)
        if SHEET[s]['poly'].intersects(SHEET[s2]['poly']):
            ov = SHEET[s]['poly'].intersection(SHEET[s2]['poly'])
            if ov.area < 0.01: continue
            c = ov.representative_point(); hh = []
            for ss in (s, s2):   # (each sheet's height there: from the roads whose own pieces cover the point, not merely the nearest road of the sheet - a joined sheet can span levels)
                own_ = [CH[i][1] for i in SHEET[ss]['chunks'] if CH[i][0].distance(c) < 0.5] or SHEET[ss]['lines']
                for l in own_:
                    d_, k_ = cKDTree(M[l]['Q']).query([c.x, c.y]); hh.append((d_, ss, M[l]['h'][k_]))
            h1 = min((x for x in hh if x[1] == s), key=lambda x: x[0])[2]; h2 = min((x for x in hh if x[1] == s2), key=lambda x: x[0])[2]
            if abs(h1 - h2) < 1.5: SHEET[s]['poly'] = SHEET[s]['poly'].difference(SHEET[s2]['poly'].buffer(0.25)).buffer(0)
REP['sheets'] = NS

# ---- 3. sidewalks
WOFF = np.arange(0.25, 8.01, 0.25)
SWB = {s: [] for s in range(NS)}; line_sheet = {}
for s in range(NS):
    for i in SHEET[s]['chunks']: line_sheet.setdefault(CH[i][1], set()).add(s)
REP['sidewalk_sides'] = 0
for li in LIVE:
    m = M[li]
    if m['cls'] in NOKERB or m['pscan'].mean() > 0.5 or len(m['Q']) < 10: continue
    for e_, sg in ((m['Lw'], -1.0), (m['Rw'], 1.0)):
        P = m['Q'][:, None, :] + m['nr'][:, None, :] * (e_[:, None, None] + sg * WOFF[None, :, None]); n = len(m['Q'])
        ins = shapely.contains_xy(CITY_SW, P[..., 0].ravel(), P[..., 1].ravel()).reshape(n, len(WOFF))
        has = ins[:, :6].any(1)
        if has.mean() < 0.3: continue
        wd = []
        for k in np.flatnonzero(has):
            r = np.argmax(ins[k]);
            while r + 1 < len(WOFF) and ins[k, r + 1]: r += 1
            wd.append(WOFF[r] + 0.125)
        w = float(np.clip(np.median(wd), 1.5, 6.0)); REP['sidewalk_sides'] += 1
        for a in range(0, n - 1, 5):
            b = min(a + 5, n - 1); p = ribbon(m, a, b, L=e_ if sg > 0 else e_ - w, R=e_ + w if sg > 0 else e_)
            if p is None or p.is_empty: continue
            ss = sorted([s for s in line_sheet.get(li, ()) if any(CH[i][1] == li and CH[i][2] <= a <= CH[i][3] for i in SHEET[s]['chunks'])], key=lambda s: SHEET[s]['layer'])   # (the open layer first)
            if ss: SWB[ss[0]].append((p, li, sg))
SIDEW = {}
for s in range(NS):
    if not SWB[s]: continue
    U = unary_union([p for p, _, _ in SWB[s]]).buffer(1.0, join_style='round').buffer(-1.0, join_style='round')
    lo, hi = SHEET[s]['h']; cut = unary_union([SHEET[s2]['poly'] for s2 in range(NS) if SHEET[s2]['h'][1] > lo - 1.5 and SHEET[s2]['h'][0] < hi + 1.5])
    U = U.difference(cut).buffer(0); U = unary_union([g for g in getattr(U, 'geoms', [U]) if g.geom_type == 'Polygon' and g.area > 1.0]) if not U.is_empty else U
    SIDEW[s] = U

# ---- 4b. two carriageways of one road side by side on a deck (one-way, one ref/name, opposite directions, either on a deck
# there): the gap between their facing kerbs is deck surface, not a median - each half flush road at its own carriageway's
# height, with a 0.6 m barrier strip along the middle (where the two differ in height the barrier stands on the step). Only
# where nothing else lies between them and the scan has surface at road height in the gap (twin bridges with air between
# them stay apart). Off decks, such gaps keep their spline medians (below)
_sp = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); _sk = np.isin(_sp['cls'], (1, 2, 17))
_SCX = np.c_[_sp['x'][_sk], _sp['z'][_sk]].astype(float); _SCY = _sp['y'][_sk].astype(float); _SCT = cKDTree(_SCX); del _sp, _sk
def _rkey(w_):
    t_ = WT.get(int(w_), {}); return (t_.get('ref') or t_.get('name')) if t_.get('oneway') == 'yes' else None
SAMEFILL = []; SAMEPAIR = set(); REP['same_road_deck_fill_m2'] = 0.0
for li in LIVE:
    m = M[li]; n = len(m['Q']); kl = [_rkey(w_) for w_ in m['wid']]
    if not any(kl): continue
    for lj in LIVE:
        if lj <= li: continue
        o = M[lj]; no = len(o['Q']); dd, KJ = _ST[lj].query(m['Q']); ok = np.zeros(n, bool); side = np.zeros(n); sj = np.zeros(n)
        for k in np.flatnonzero(dd < 25):
            kj = KJ[k]
            if kl[k] is None or kl[k] != _rkey(o['wid'][kj]) or kj in (0, no - 1) or float(m['t'][k] @ o['t'][kj]) > -0.8: continue
            if abs(m['h'][k] - o['h'][kj]) > 1.5 or not (m['deck'][k] or o['deck'][kj]): continue
            sd = np.sign(float((o['Q'][kj] - m['Q'][k]) @ m['nr'][k])); sdj = np.sign(float((m['Q'][k] - o['Q'][kj]) @ o['nr'][kj]))
            if sd == 0 or sdj == 0: continue
            a1 = m['Q'][k] + m['nr'][k] * (m['Rw'][k] if sd > 0 else m['Lw'][k]); a2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj])
            g_ = float(np.hypot(*(a2 - a1)))
            if not (0.3 <= g_ <= 15.0) or float((a2 - a1) @ m['nr'][k]) * sd <= 0: continue
            u_ = (a2 - a1) / g_; seg = shapely.LineString([a1 + 0.2 * u_, a2 - 0.2 * u_])
            if any(CH[q][1] not in (li, lj) and abs(CH[q][4] - m['h'][k]) < 3.0 for q in CT.query(seg, predicate='intersects')): continue   # (another road between them)
            ii = _SCT.query_ball_point((a1 + a2) / 2, 1.0)
            if not ii or float(np.min(_SCY[ii])) < min(m['h'][k], o['h'][kj]) - 1.5: continue   # (air in the gap)
            ok[k] = True; side[k] = sd; sj[k] = sdj
        if not ok.any(): continue
        idx = np.flatnonzero(ok)
        for run in np.split(idx, np.flatnonzero(np.diff(idx) > 6) + 1):
            a, b = run[0], run[-1]
            if b - a < 10: continue
            ks = np.arange(a, b + 1); sd = np.sign(np.median(side[run])); sdj = np.sign(np.median(sj[run]))
            kj = np.round(np.interp(ks, run, KJ[run].astype(float))).astype(int); kj = np.maximum.accumulate(kj) if kj[-1] >= kj[0] else np.minimum.accumulate(kj)
            E1 = m['Q'][ks] + m['nr'][ks] * (m['Rw'][ks] if sd > 0 else m['Lw'][ks])[:, None]
            E2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj])[:, None]; Mi = (E1 + E2) / 2
            f1 = shapely.make_valid(shapely.Polygon(np.r_[E1, Mi[::-1]])).buffer(0); f2 = shapely.make_valid(shapely.Polygon(np.r_[Mi, E2[::-1]])).buffer(0)
            br = shapely.LineString(Mi).buffer(0.3, cap_style='flat').intersection(unary_union([f1, f2]).buffer(0.01)).buffer(0)
            hf_ = float(max(m['h'][ks].max(), o['h'][kj].max())); oth = [CH[q][0] for q in CT.query(unary_union([f1, f2]), predicate='intersects') if CH[q][1] not in (li, lj) and CH[q][4] > hf_ + 1.5]   # (a road over the gap - a bridge across both - keeps its surface: the fill stops at it; roads below don't matter)
            if oth: _o = unary_union(oth).buffer(0.25); f1, f2, br = f1.difference(_o).buffer(0), f2.difference(_o).buffer(0), br.difference(_o).buffer(0)
            SAMEFILL.append((li, lj, f1.buffer(0.05), f2.buffer(0.05), br)); SAMEPAIR.add((li, lj)); REP['same_road_deck_fill_m2'] += round(f1.area + f2.area, 1)
def _sheet_of(li_, geom):
    c_ = geom.representative_point(); cand = [s_ for s_ in range(NS) if li_ in SHEET[s_]['lines'] and SHEET[s_]['layer'] == 0] or [s_ for s_ in range(NS) if li_ in SHEET[s_]['lines']]
    return min(cand, key=lambda s_: SHEET[s_]['poly'].distance(c_)) if cand else None
SAMEFILL = [(li_, lj_, f1, f2, br, _sheet_of(li_, f1), _sheet_of(lj_, f2)) for li_, lj_, f1, f2, br in SAMEFILL]
SAMEFILL = [x for x in SAMEFILL if x[5] is not None and x[6] is not None]

# ---- 5 (with 4). level groups: sheets touching at about one height; pieces: road (per sheet), sidewalk, median, gap-fill
gpar = list(range(NS))
def gfind(x):
    while gpar[x] != x: gpar[x] = gpar[gpar[x]]; x = gpar[x]
    return x
for s in range(NS):
    for s2 in range(s + 1, NS):
        a, b = SHEET[s]['poly'].buffer(0.75), SHEET[s2]['poly'].buffer(0.75)
        if not a.intersects(b): continue
        c = a.intersection(b).representative_point(); hs_ = []
        for ss in (s, s2):
            d_, l_ = min((cKDTree(M[l]['Q']).query([c.x, c.y])[0], l) for l in SHEET[ss]['lines']); hs_.append(M[l_]['h'][cKDTree(M[l_]['Q']).query([c.x, c.y])[1]])
        if abs(hs_[0] - hs_[1]) >= 1.0: continue
        ga, gb = gfind(s), gfind(s2)
        if ga == gb: continue
        if SHEET[s]['layer'] != SHEET[s2]['layer']: continue   # (a surface under a bridge is triangulated apart from the one over it)
        gpar[ga] = gb
for *_, s1_, s2_ in SAMEFILL:   # (two carriageways joined by their deck between them: one surface, one triangulation - the barrier's faces on both sides)
    if SHEET[s1_]['layer'] == SHEET[s2_]['layer'] and gfind(s1_) != gfind(s2_): gpar[gfind(s1_)] = gfind(s2_)
GID = np.array([gfind(s) for s in range(NS)])
LT = {li: cKDTree(M[li]['Q']) for li in LIVE}

# road profiles made consistent at junctions: in rank order, a road inside a higher road's width it joins (and at its height)
# takes that surface; the correction is smoothed (~10 m) and added to its own profile
def whit(h, w, lam):
    n = len(h); Dm = sparse.diags([np.ones(n - 2), -2 * np.ones(n - 2), np.ones(n - 2)], [0, 1, 2], shape=(n - 2, n))
    return spsolve((sparse.diags(w) + lam * (Dm.T @ Dm)).tocsc(), w * h)
def crown(li, off):
    if M[li]['cls'] in NOKERB or 'link' in M[li]['cls']: return -0.02 * off   # (one fall)
    return -0.02 * np.abs(off)
PROF = {}
def surf(li, P):
    """weight of road li at points P (1 inside its width, to 0 over 2 m beyond and 3 m past its ends) and its surface height there"""
    m = M[li]; n = len(m['Q']); d_, s_ = LT[li].query(P); rel = P - m['Q'][s_]; off = (rel * m['nr'][s_]).sum(1); al = (rel * m['t'][s_]).sum(1)
    dout = np.maximum(0, np.maximum(m['Lw'][s_] - off, off - m['Rw'][s_])); u = np.clip(1 - dout / FADE, 0, 1); w = u * u * (3 - 2 * u)
    past = np.where(s_ == 0, -al, np.where(s_ == n - 1, al, 0.0)); u2 = np.clip(1 - past / 3.0, 0, 1); w = w * u2 * u2 * (3 - 2 * u2)
    al_ = np.where(s_ == 0, np.maximum(al, 0), np.where(s_ == n - 1, np.minimum(al, 0), al)); Pp = PROF.get(li, m['h'])
    of_ = np.clip(off, m['Lw'][s_], m['Rw'][s_]); z = Pp[s_] + np.gradient(Pp)[s_] * al_ + crown(li, of_)
    return w, z, off, s_, dout
done = []; REP['anchored'] = 0
for li in sorted(LIVE, key=lambda q: (RANK.get(M[q]['cls'], 7), -len(M[q]['Q']))):
    m = M[li]; tgt = m['h'].copy(); anc = np.zeros(len(tgt), bool)
    for h_ in done:
        wh, zh, _, sh, _ = surf(h_, m['Q'])
        for k in np.flatnonzero((wh > 0) & (np.abs(zh - m['h']) < 0.6)):
            if connected(m['wid'][k], M[h_]['wid'][sh[k]]): tgt[k] = tgt[k] + wh[k] * (zh[k] - tgt[k]); anc[k] |= wh[k] > 0.999
    if anc.any() and not anc.all():
        corr = tgt - m['h']; PROF[li] = m['h'] + whit(corr, np.where(anc, 1e3, 1.0), 1e4); REP['anchored'] += int(anc.sum())
    done.append(li)

_SHT = {}
def road_z(s, P, ref=None):
    """the surface at P of sheet s's level: its own road there (the one of its roads it lies most within) leads; every road whose
    surface there is within 1.5 m of the lead's (its level, wherever that road's pieces ended up) has a say - roads OSM joins to the
    lead near where they meet always blend in, others only where their surfaces agree (within 0.25 m). Weights: 1 inside a road's
    width, fading over FADE m; outside every fade (a kerb return), by distance (1 / (d + 0.5)^2 over the roads within 15 m)"""
    own = SHEET[s]['lines']; n = len(P); allL = sorted(LIVE, key=lambda q: (RANK.get(M[q]['cls'], 7), -len(M[q]['Q'])))
    Wm, Zm, Dm, WIDm = [], [], [], []
    for li in allL:
        w, z, off, s_, dout = surf(li, P); Wm.append(w); Zm.append(z); Dm.append(dout); WIDm.append(M[li]['wid'][s_])
    Wm, Zm, Dm, WIDm = np.array(Wm), np.array(Zm), np.array(Dm), np.array(WIDm)
    # the lead: the road whose own piece of this sheet holds the point (pieces are cut to their level; a road's kerb outline is not)
    ci = SHEET[s]['chunks']; tr_ = _SHT.get(s)
    if tr_ is None: tr_ = _SHT[s] = shapely.STRtree([CH[i][0] for i in ci])
    pts_ = shapely.points(P); ip, it = tr_.query(pts_, predicate='intersects'); hold = np.full(n, -1); hold[ip] = np.array([CH[ci[t]][1] for t in it], int) if len(it) else hold[ip]
    miss = hold < 0
    if miss.any(): nn_ = tr_.nearest(pts_[miss]); hold[miss] = np.array([CH[ci[t]][1] for t in np.atleast_1d(nn_)], int)
    pos_ = {l: q for q, l in enumerate(allL)}; lead = np.array([pos_[l] for l in hold]); zl = Zm[lead, np.arange(n)]
    if ref is not None:   # (a piece with its own level (a median): the lead is the nearest road at that level)
        Dr = np.where(np.abs(Zm - ref) < 1.5, Dm, 1e9); okr = Dr.min(0) < 1e9
        lead = np.where(okr, np.argmin(Dr + 1e-6 * np.arange(len(allL))[:, None], 0), lead); zl = Zm[lead, np.arange(n)]
    lvl = np.abs(Zm - zl) < 1.5; Wm = Wm * lvl; Dm = np.where(lvl, Dm, 1e9)   # (its level only: a road over or under it has no say)
    none = Wm.max(0) <= 0
    Wf = np.where(none[None, :], np.where(Dm < 15, 1.0 / (Dm + 0.5) ** 2, 0.0), Wm)
    dom = np.argmax(Wf - 1e-6 * np.arange(len(allL))[:, None], 0); zd = Zm[dom, np.arange(n)]; wd_ = WIDm[dom, np.arange(n)]
    joined = np.zeros_like(Wm, bool)
    for k in np.flatnonzero((Wf > 0).any(1)):
        pairs = {(int(a), int(b)) for a, b in zip(wd_, WIDm[k])}; cj = {pr: meet_pts(*pr) for pr in pairs}
        joined[k] = np.array([len(cj[(int(a), int(b))]) > 0 and float(np.min(np.hypot(*(cj[(int(a), int(b))] - P[q]).T))) < 30.0 for q, (a, b) in enumerate(zip(wd_, WIDm[k]))])
    say = (joined | (np.abs(Zm - zd) < 0.25)) & (Wf > 0); say[dom, np.arange(n)] = True
    Wf = Wf * say; num = np.zeros(n); den = np.zeros(n); rem = np.ones(n)
    Wn = np.where(none[None, :], Wf / np.maximum(Wf.sum(0), 1e-12), Wf)
    for k in range(len(allL)):
        sh = np.where(none, Wn[k], Wn[k] * rem); num += sh * Zm[k]; den += sh; rem = np.where(none, rem, rem * (1 - Wn[k]))
    return np.where(den > 1e-12, num / np.maximum(den, 1e-12), zd)

# ---- triangulate each level group, heights per piece, kerb faces
VS, TS, CL, ST, WALL = [], [], [], [], []
GAPLOW = []   # (gap-fill outline beside a deck, the roads it lies between)
MEDPAIR = []   # (outline, li, lj): every median built between two roads, for its heights
ALLROAD = unary_union([c[0] for c in CH] + [SHEET[s_]['poly'] for s_ in range(NS)]).buffer(0)   # (every road piece, both layers)
REP['groups'] = int(len(np.unique(GID))); REP['pieces'] = {'road': 0, 'sidewalk': 0, 'median': 0}
for g in np.unique(GID):
    ss = np.flatnonzero(GID == g); pieces = []   # (poly, cls, sheet)
    roads = [(SHEET[s]['poly'], 1, s) for s in ss]; R_U = unary_union([p for p, _, _ in roads])
    cores = unary_union([shapely.LineString(M[l]['Q']).buffer(1.5) for s in ss for l in SHEET[s]['lines']])
    mdc = CITY_MD.intersection(R_U.buffer(1.0)).difference(cores).buffer(0)   # (a city median inside the roads cuts them: each carriageway ends at its median)
    mdc = unary_union([q for q in getattr(mdc, 'geoms', [mdc]) if q.geom_type == 'Polygon' and q.area > 2.0 and q.area / max(q.length, 1e-6) > 0.15]) if not mdc.is_empty else mdc
    def at_level(q):
        lv = median_level(q); c_ = q.representative_point(); s_ = min(ss, key=lambda t_: SHEET[t_]['poly'].distance(c_)); zr = road_z(s_, np.array([[c_.x, c_.y]]))[0]   # (against the road it lies in, not the group's first sheet - a group can span levels along its ramps)
        return np.isfinite(lv) and abs(lv - zr) < 1.5
    sws = [(SIDEW[s].difference(R_U).buffer(0), 2, s) for s in ss if s in SIDEW]; S_U = unary_union([p for p, _, _ in sws] + [R_U])
    md = CITY_MD.intersection(S_U.buffer(8.0)).difference(S_U).difference(ALLROAD).buffer(0)   # (never on any road surface, at any level)
    _RB = R_U.buffer(0.5)
    md = md.buffer(-0.4, join_style='round').buffer(0.4, join_style='round') if not md.is_empty else md   # (city medians: rounded noses, slivers gone)
    md = unary_union([q for q in getattr(md, 'geoms', [md]) if q.geom_type == 'Polygon' and q.area > 2.0 and q.area / max(q.length, 1e-6) > 0.4 and q.boundary.intersection(_RB).length >= 0.3 * q.boundary.length]) if not md.is_empty else md   # (a real island (>= ~0.8 m wide, no slivers) that borders this group's own roads for >= 30% of its outline: a median under a raised road isn't the raised road's)
    # medians from the splines: between two unjoined carriageways side by side (parallel, within 1 m of height, facing kerbs
    # 0.3-15 m apart; not two bridges unless <= 1.5 m apart; not within 60 m of where they merge or split), per pair of roads in
    # runs (dropouts <= 5 m bridged, runs < 10 m dropped). A run's kerb lines are the two facing road splines (the partner's
    # samples matched in order); a median >= 1 m wide gets rounded noses (radius up to 1 m), a narrower one is a barrier strip
    glines = sorted({l for s_ in ss for l in SHEET[s_]['lines']}); SMs = []
    for li in glines:
        m = M[li]; n = len(m['Q'])
        for lj in glines:
            if lj <= li: continue
            o = M[lj]; dd, KJ = LT[lj].query(m['Q']); ok = np.zeros(n, bool); side = np.zeros(n); sj = np.zeros(n); gap = np.full(n, np.nan)
            for k in np.flatnonzero(dd < 25):
                kj = KJ[k]
                if kj in (0, len(o['Q']) - 1): continue   # (the partner has ended: a run past it would make a wedge out to its last point)
                if abs(float(m['t'][k] @ o['t'][kj])) < 0.8 or abs(m['h'][k] - o['h'][kj]) > 1.0 or connected(m['wid'][k], o['wid'][kj]): continue
                sd = np.sign(float((o['Q'][kj] - m['Q'][k]) @ m['nr'][k])); sdj = np.sign(float((m['Q'][k] - o['Q'][kj]) @ o['nr'][kj]))
                if sd == 0 or sdj == 0: continue
                a1 = m['Q'][k] + m['nr'][k] * (m['Rw'][k] if sd > 0 else m['Lw'][k]); a2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj])
                g_ = float(np.hypot(*(a2 - a1)))
                if not (0.3 <= g_ <= 15.0) or float((a2 - a1) @ m['nr'][k]) * sd <= 0: continue
                if ((m['deck'][k] or m['hidden'][k] or m['pscan'][k]) or (o['deck'][kj] or o['hidden'][kj] or o['pscan'][kj])) and g_ > 1.5: continue
                if near_meet(li, lj, m['Q'][k], 60.0): continue
                ok[k] = True; side[k] = sd; sj[k] = sdj; gap[k] = g_
            if not ok.any(): continue
            idx = np.flatnonzero(ok)
            for run in np.split(idx, np.flatnonzero(np.diff(idx) > 6) + 1):   # (dropouts <= 5 m bridged)
                a, b = run[0], run[-1]
                if b - a < 10: continue
                ks = np.arange(a, b + 1); sd = np.sign(np.median(side[run])); sdj = np.sign(np.median(sj[run]))
                kj = np.round(np.interp(ks, run, KJ[run].astype(float))).astype(int); kj = np.maximum.accumulate(kj) if kj[-1] >= kj[0] else np.minimum.accumulate(kj)   # (partner samples in order)
                E1 = m['Q'][ks] + m['nr'][ks] * (m['Rw'][ks] if sd > 0 else m['Lw'][ks])[:, None]
                E2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj])[:, None]
                q_ = shapely.make_valid(shapely.Polygon(np.r_[E1, E2[::-1]])).buffer(0)
                if q_.is_empty: continue
                wmed = float(np.nanmedian(gap[run])); r_ = min(1.0, 0.4 * wmed)
                if wmed >= 1.0: q_ = q_.buffer(-r_, join_style='round').buffer(r_, join_style='round')   # (rounded noses; a thin taper is dropped)
                if not q_.is_empty: SMs.append(q_); MEDPAIR.append((q_, li, lj))
    SM = unary_union(SMs).difference(S_U).difference(ALLROAD).buffer(0) if SMs else shapely.Polygon()   # (nor under a bridge deck: medians there belong to the layer under, not built yet)
    SM = unary_union([q for q in getattr(SM, 'geoms', [SM]) if q.geom_type == 'Polygon' and q.area > 1.0]) if not SM.is_empty else SM
    md = unary_union([md, SM]) if not SM.is_empty else md; REP['spline_median_m2'] = REP.get('spline_median_m2', 0) + round(SM.area)
    # the same-road deck gaps (4b): where medians already cover most of one, the rest is median too (it carries on); where it is
    # mostly empty, flush road each side of a barrier, and a city median inside those two roads is dropped (the barrier replaces it)
    _sf = []; _sfd = shapely.Polygon(); _gm = []
    for x in SAMEFILL:
        if GID[x[5]] != g: continue
        gap_ = unary_union([x[2], x[3]]); had = unary_union([md, mdc]) if not mdc.is_empty else md
        nb_ = gap_.buffer(8.0).difference(R_U).buffer(0); cov_ = nb_.intersection(had).area / max(nb_.area, 1e-6)   # (the gap and its surroundings off the roads: a median either side of it carries on through it)
        if cov_ > 0.4:   # (its own piece: merged into the city medians it would fuse them into one outline, judged - and dropped - as one)
            _gm.append(gap_.difference(S_U).difference(ALLROAD.difference(gap_)).buffer(0)); MEDPAIR.append((gap_, x[0], x[1])); REP['same_road_gap_median'] = REP.get('same_road_gap_median', 0) + 1
        else: _sf.append(x); _sfd = unary_union([_sfd, gap_]); REP['same_road_gap_deck'] = REP.get('same_road_gap_deck', 0) + 1
    if _sf:
        _sz = unary_union([CH[i][0] for i in range(len(CH)) if CH[i][1] in {x[0] for x in _sf} | {x[1] for x in _sf}] + [_sfd]).intersection(_sfd.buffer(15.0))
        mdc = unary_union([q for q in getattr(mdc, 'geoms', [mdc]) if q.intersection(_sz).area < 0.5 * q.area]) if not mdc.is_empty else mdc
        md = md.difference(_sfd).buffer(0) if not md.is_empty else md
        pieces += [(x[4], 3, x[5]) for x in _sf if not x[4].is_empty]; MEDPAIR.extend((x[4], x[0], x[1]) for x in _sf if not x[4].is_empty)
    ALL = unary_union([S_U, md] + _gm); gaps = ALL.buffer(0.75, join_style='mitre').buffer(-0.75, join_style='mitre').difference(ALL).buffer(0)
    gaps = unary_union([q for q in getattr(gaps, 'geoms', [gaps]) if q.geom_type == 'Polygon' and q.area > 0.05]) if not gaps.is_empty else gaps
    def nearest_sheet(geom):
        c = geom.representative_point(); return min(ss, key=lambda s: SHEET[s]['poly'].distance(c))
    for q in getattr(mdc, 'geoms', [mdc]):
        if not q.is_empty and q.geom_type == 'Polygon' and at_level(q):   # (never through a road above its level: one group can hold a deck and the road under it, joined by ramps)
            lv = median_level(q); hi_ = [CH[i][0] for s_ in ss for i in SHEET[s_]['chunks'] if CH[i][4] > lv + 1.5 and CH[i][0].intersects(q)]
            q = q.difference(unary_union(hi_).buffer(0.25)).buffer(0) if hi_ else q
            for q_ in getattr(q, 'geoms', [q]):
                if not q_.is_empty and q_.geom_type == 'Polygon' and q_.area > 1.0: pieces.append((q_, 3, nearest_sheet(q_)))
    pieces += roads + sws + [(x[2], 1, x[5]) for x in _sf] + [(x[3], 1, x[6]) for x in _sf]
    for q in getattr(md, 'geoms', [md]):
        if not q.is_empty and q.geom_type == 'Polygon' and (q.difference(CITY_MD).area > 0.5 * q.area or at_level(q)): pieces.append((q, 3, nearest_sheet(q)))   # (city medians only at their own level; spline medians are between this group's roads)
    for q in _gm:
        for q_ in getattr(q, 'geoms', [q]):
            if not q_.is_empty and q_.geom_type == 'Polygon': pieces.append((q_, 3, nearest_sheet(q_)))
    for q in getattr(gaps, 'geoms', [gaps]):   # (a narrow gap between pieces (a merge gore tapering out) is flush road, not a raised median)
        if not q.is_empty and q.geom_type == 'Polygon':   # (flush with the lowest road it touches: between a raised road and one beside it below, the strip is the lower one's - never a slope or a floor between them)
            tc = [i for s_ in ss for i in SHEET[s_]['chunks'] if CH[i][0].distance(q) < 0.3]
            lo_ = min(tc, key=lambda i: CH[i][4]) if tc else None; hi_ = max(tc, key=lambda i: CH[i][4]) if tc else None
            if tc and CH[hi_][4] - CH[lo_][4] > 1.0 and not (M[CH[hi_][1]]['deck'][CH[hi_][2]:CH[hi_][3] + 1].mean() > 0.5 and not M[CH[lo_][1]]['deck'][CH[lo_][2]:CH[lo_][3] + 1].mean() > 0.5): continue   # (between two raised roads at different heights: air between two structures - left open)
            if tc and CH[hi_][4] - CH[lo_][4] > 1.0:   # (a deck beside a road on the ground)
                GAPLOW.append((q, tuple(sorted({CH[i][1] for i in tc})))); pieces.append((q, 1, next(s_ for s_ in ss if lo_ in SHEET[s_]['chunks'])))   # (only between roads at different heights; between roads at one height it blends as any road)
            else: pieces.append((q, 1, nearest_sheet(q)))
    pieces = [(shapely.set_precision(p, 0.01), c, s) for p, c, s in pieces]; pieces = [(p if p.geom_type in ('Polygon', 'MultiPolygon') else unary_union([g_ for g_ in shapely.get_parts(p) if g_.geom_type == 'Polygon']), c, s) for p, c, s in pieces]; pieces = [(p, c, s) for p, c, s in pieces if not p.is_empty and p.area > 0.05]
    # planar partition: earlier pieces win (roads, then sidewalks, medians, gaps)
    taken = shapely.Polygon(); part = []
    for p, c, s in pieces:
        q = p.difference(taken).buffer(0); q = unary_union([g_ for g_ in shapely.get_parts(q) if g_.geom_type == 'Polygon']) if q.geom_type not in ('Polygon', 'MultiPolygon') else q   # (polygons only: an overlay can leave stray lines)
        if q.is_empty or q.area < 0.05: continue
        part.append((q, c, s)); taken = unary_union([taken, q])
        REP['pieces'][{1: 'road', 2: 'sidewalk', 3: 'median'}[c]] += 1
    # faces: every piece boundary densified (2 m), noded together on a 1 cm grid, polygonized; each face lies in one piece and its
    # edges are the shared linework itself, so neighbouring faces share vertices exactly. Each face triangulated on its own with
    # no points added on its boundary (Triangle 'Y'); interior points every ~6 m2
    lw = shapely.set_precision(unary_union([shapely.segmentize(q.boundary, 2.0) for q, _, _ in part]), 0.01)
    # each piece triangulated on its own, its outline first snapped to every vertex of the shared linework (GEOS snapping inserts
    # them into its edges), so neighbouring pieces share their edge vertices
    LPT = shapely.multipoints(shapely.get_coordinates(lw)); KEYS = {}; XS = []; TTl = []; OWN = []
    def vix(xy):
        k_ = (int(round(xy[0] * 1000)), int(round(xy[1] * 1000)))
        if k_ not in KEYS: KEYS[k_] = len(XS); XS.append((xy[0], xy[1]))
        return KEYS[k_]
    jobs = []
    for pi_, (q, c, s_) in enumerate(part):
        qs0 = shapely.snap(shapely.segmentize(q, 2.0), LPT, 0.02)
        try: qs = shapely.make_valid(qs0)
        except shapely.errors.GEOSException: qs = qs0.buffer(0); REP['snap_repaired'] = REP.get('snap_repaired', 0) + 1; print('snap repaired: piece cls', c, q.geom_type, round(q.area, 1), q.representative_point(), file=sys.stderr)   # (snapping folded the outline: rebuilt by buffer)
        for poly in shapely.get_parts(shapely.get_parts(qs)):   # (flattened fully: a collection can hold a multipolygon)
            if poly.geom_type == 'Polygon' and poly.area >= 1e-4: jobs.append((pi_, poly))
    def tri_quality(jobs_, conn):
        out = []
        for pi_, poly in jobs_:
            P_, S_ = [], []
            for ring in [poly.exterior, *poly.interiors]:
                xy = np.asarray(ring.coords)[:-1]; k0 = len(P_); P_.extend(xy.tolist()); S_.extend([(k0 + i, k0 + (i + 1) % len(xy)) for i in range(len(xy))])
            d_ = {'vertices': np.asarray(P_), 'segments': np.asarray(S_)}
            if len(poly.interiors): d_['holes'] = np.asarray([shapely.Polygon(r).representative_point().coords[0] for r in poly.interiors])
            try: t2 = tr.triangulate(d_, 'pYq28a3Q'); out.append((pi_, t2['vertices'], t2['triangles']) if 'triangles' in t2 else (pi_, None, None))
            except Exception: out.append((pi_, None, None))
        conn.send(out); conn.close()
    def run_child(jobs_):
        import multiprocessing as mp
        ctx = mp.get_context('fork'); rd, wr = ctx.Pipe(False); pr = ctx.Process(target=tri_quality, args=(jobs_, wr)); pr.start(); wr.close()
        try: res = rd.recv() if rd.poll(600) else None
        except EOFError: res = None
        pr.join(5); return res if pr.exitcode == 0 else None
    res = run_child(jobs)
    if res is None:   # (Triangle aborted on some piece: each piece alone, the one that aborts falls back)
        res = []
        for jb in jobs: r_ = run_child([jb]); res += r_ if r_ else [(jb[0], None, None)]; REP['tri_piece_retries'] = REP.get('tri_piece_retries', 0) + 1
    fallback = []
    for (pi_, poly), (pj, Xv, Tv) in zip(jobs, res):
        if Xv is None: fallback.append((pi_, poly)); continue
        ids = [vix(c) for c in Xv]
        for t3 in Tv: TTl.append([ids[t3[0]], ids[t3[1]], ids[t3[2]]]); OWN.append(pi_)
    REP['tri_fallback_pieces'] = REP.get('tri_fallback_pieces', 0) + len(fallback)
    for pi_, poly in fallback:   # (GEOS constrained Delaunay: robust; refined below)
        cd = shapely.constrained_delaunay_triangles(poly)
        for g_ in getattr(cd, 'geoms', []):
            c3 = np.asarray(g_.exterior.coords)[:3]; TTl.append([vix(c) for c in c3]); OWN.append(pi_)
    if not TTl: continue
    X = np.asarray(XS); TT = np.asarray(TTl); own = np.asarray(OWN)
    _u = X[TT[:, 1]] - X[TT[:, 0]]; _w = X[TT[:, 2]] - X[TT[:, 0]]; keep = np.abs(_u[:, 0] * _w[:, 1] - _u[:, 1] * _w[:, 0]) > 1e-6; TT, own = TT[keep], own[keep]
    # refinement (only where a fallback left long edges): longest edges split in every triangle sharing them (stays conforming)
    for _ in range(30 if fallback else 0):
        P3 = X[TT]; el = np.stack([np.hypot(*(P3[:, (i + 1) % 3] - P3[:, i]).T) for i in range(3)], 1); lk = el.argmax(1); cand = np.flatnonzero(el.max(1) > 3.0)
        if not len(cand): break
        ekey = lambda a_, b_: (min(a_, b_), max(a_, b_)); E2T = {}
        for t_i, tri in enumerate(TT):
            for i in range(3): E2T.setdefault(ekey(tri[i], tri[(i + 1) % 3]), []).append(t_i)
        busy = np.zeros(len(TT), bool); chosen = {}
        for q in cand[np.argsort(-el.max(1)[cand])]:
            e_ = ekey(TT[q, lk[q]], TT[q, (lk[q] + 1) % 3]); ts = E2T[e_]
            if busy[ts].any(): continue
            busy[ts] = True; chosen[e_] = len(X) + len(chosen)
        if not chosen: break
        X = np.vstack([X, np.array([(X[a_] + X[b_]) / 2 for a_, b_ in chosen])]); newT, newO = [], []
        for tri, o in zip(TT, own):
            for i in range(3):
                e_ = ekey(tri[i], tri[(i + 1) % 3])
                if e_ in chosen:
                    m_ = chosen[e_]; a_, b_, c_ = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]; newT += [[a_, m_, c_], [m_, b_, c_]]; newO += [o, o]; break
            else: newT.append(list(tri)); newO.append(o)
        TT = np.asarray(newT); own = np.asarray(newO)
    # heights per (vertex, piece)
    base = len(VS) and sum(len(v) for v in VS) or 0; vid = {}; newV = []
    rz = {}
    for pi_ in np.unique(own):
        q, c, s = part[pi_]; vs = np.unique(TT[own == pi_]); P = X[vs]
        gl_ = [(q.intersection(gq).area, l_) for gq, l_ in GAPLOW if c == 1 and gq.intersects(q)] if c == 1 else []
        gl_ = [x_ for x_ in gl_ if x_[0] > 0.5 * q.area]
        if gl_: z = road_z(s, P, ref=np.min([surf(l_, P)[1] for l_ in max(gl_)[1]], 0))   # (a gap fill beside a deck: the surface at the level of the lowest road beside it, point by point, as blended there)
        elif c == 1: z = road_z(s, P)
        elif c == 2:   # sidewalk: the nearest road edge + 0.15, rising 1.5% away from it
            bd = SHEET[s]['poly'].boundary; d_ = shapely.distance(shapely.points(P), SHEET[s]['poly']); near = shapely.line_interpolate_point(bd, shapely.line_locate_point(bd, shapely.points(P)))
            NP = np.c_[shapely.get_x(near), shapely.get_y(near)]; bad_ = ~np.isfinite(NP).all(1); NP[bad_] = P[bad_]; d_ = np.where(np.isfinite(d_), d_, 0.0)
            z = road_z(s, NP) + 0.15 + 0.015 * d_
        else:   # (median: its own level (the scan inside it, else the nearest road's), then the roads around it at that level, + 0.15)
            if q.intersection(CITY_MD).area > 0.5 * q.area:   # (a city median: its level from the scan inside it)
                lv_ = median_level(q)
                if not np.isfinite(lv_): c_ = q.representative_point(); lv_ = float(road_z(s, np.array([[c_.x, c_.y]]))[0])
                z = road_z(s, P, ref=lv_) + 0.15
            else:   # (one built between two roads: from those two roads' surfaces, blended by distance to each one's kerb - never the scan inside it (it may be a deck overhead), nor whichever road is nearest)
                cand = [(q.intersection(mo).area, a_, b_) for mo, a_, b_ in MEDPAIR if mo.intersects(q)]
                if cand:
                    _, a_, b_ = max(cand, key=lambda t_: t_[0]); _, za, _, _, da = surf(a_, P); _, zb, _, _, db = surf(b_, P)
                    wa, wb = 1.0 / (da + 0.3), 1.0 / (db + 0.3); z = (wa * za + wb * zb) / (wa + wb) + 0.15
                else: z = road_z(s, P) + 0.15
        for v_, zz in zip(vs, z): vid[(int(v_), int(pi_))] = len(newV) + base; newV.append((X[v_, 0], X[v_, 1], float(zz)))
    T_ = np.array([[vid[(int(v), int(o))] for v in tri] for tri, o in zip(TT, own)])
    VS.append(np.array(newV)); TS.append(T_); CL.append(np.array([part[o][1] for o in own])); ST.append(np.array([SHEET[part[o][2]]['deck'] for o in own]))
    # vertical faces where two pieces meet at different heights
    Vn = np.array(newV); E = {}
    for tri, o in zip(TT, own):
        for a_, b_ in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])):
            E.setdefault((min(a_, b_), max(a_, b_)), []).append(int(o))
    for (a_, b_), os_ in E.items():
        if len(os_) != 2 or os_[0] == os_[1]: continue
        pa, pb = vid[(a_, os_[0])] - base, vid[(a_, os_[1])] - base; qa, qb = vid[(b_, os_[0])] - base, vid[(b_, os_[1])] - base
        dz_ = max(abs(Vn[pa, 2] - Vn[pb, 2]), abs(Vn[qa, 2] - Vn[qb, 2]))
        if dz_ < 0.02 or dz_ > 1.5: continue   # (a kerb or barrier step; not a bridge edge over a road below)
        WALL.append([Vn[pa], Vn[qa], Vn[qb]]); WALL.append([Vn[pa], Vn[qb], Vn[pb]])
# the layout's own kerb lines (for the viewer): each road's deliberate edges at the surface's height there
_ed = []
_GBND = {g_: unary_union([SHEET[s_]['poly'] for s_ in np.flatnonzero(GID == g_)]).boundary for g_ in np.unique(GID)}   # (an edge is drawn only where it is the road outline: inside a junction or a split it is a construction line)
for li in LIVE:
    m = M[li]; EL = m['Q'] + m['nr'] * m['Lw'][:, None]; ER = m['Q'] + m['nr'] * m['Rw'][:, None]
    _gb = _GBND.get(GID[SID[next(i for i, c in enumerate(CH) if c[1] == li)]]) if any(c[1] == li for c in CH) else None
    showL = shapely.distance(_gb, shapely.points(EL)) < 0.4 if _gb is not None else np.ones(len(EL), bool)
    showR = shapely.distance(_gb, shapely.points(ER)) < 0.4 if _gb is not None else np.ones(len(ER), bool)
    _ed.append({'showL': showL, 'showR': showR, 'li': li, 'Q': m['Q'], 'L': m['Lw'], 'R': m['Rw'], 'hL': surf(li, EL)[1], 'hR': surf(li, ER)[1], 'deck': m['deck']})
(D / f'rm40_{A}_edges.pkl').write_bytes(pickle.dumps(_ed))
def tarea(P): u = P[:, 1, :2] - P[:, 0, :2]; w = P[:, 2, :2] - P[:, 0, :2]; return (u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0]) / 2
V = np.vstack(VS); T = np.vstack(TS); cls = np.concatenate(CL); struct = np.concatenate(ST)
# steep pieces trimmed: no surface triangle steeper than 30 deg rising more than 0.2 m (a slope left between two levels, a
# blend stretched over a step - kerbs and barriers are vertical faces (walls), never sloped triangles)
_P = V[T]; _n = np.cross(_P[:, 1] - _P[:, 0], _P[:, 2] - _P[:, 0]); _sl = np.degrees(np.arccos(np.abs(_n[:, 2]) / (np.linalg.norm(_n, axis=1) + 1e-12)))
_cut = (_sl > 30) & (np.ptp(_P[:, :, 2], 1) > 0.2)
REP['steep_trimmed'] = {k: [int((_cut & (cls == c)).sum()), round(float((np.linalg.norm(_n, axis=1)[_cut & (cls == c)] / 2).sum()), 1)] for k, c in (('road', 1), ('sidewalk', 2), ('median', 3))}
T, cls, struct = T[~_cut], cls[~_cut], struct[~_cut]
np.savez_compressed(D / f'rm32_{A}.npz', V=V, T=T, cls=cls, src=np.ones(len(T), int), struct=struct, walls=np.array(WALL).reshape(-1, 3, 3), msrc=np.zeros((len(T), 2), int))
REP |= {'verts': int(len(V)), 'tris': int(len(T)), 'walls': len(WALL), 'area_m2': {k: round(float(np.abs(tarea(V[T[cls == c]])).sum())) for k, c in (('road', 1), ('sidewalk', 2), ('median', 3))}, 'seconds': round(time.time() - t0, 1)}
(D / f'rm32_{A}.json').write_text(json.dumps({'islands': {'kept_roadbed_for_review': []}, 'layout': REP})); (D / f'rm40_{A}.json').write_text(json.dumps(REP)); print(A, json.dumps(REP))
