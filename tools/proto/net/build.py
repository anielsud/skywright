#!/usr/bin/env python3
"""Road network builder (#638): one area's roads from the measurements, as two kinds of surface that can't interfere.

    NET_OUT=dir python build.py A        (the s8 venv: shapely, triangle, scipy)

GROUND: one height field over the whole area - every point has one height - holding the at-grade roads, junctions, city
medians and sidewalks, and the terrain (2017 DEM) around them. Roads meet the terrain by construction; two levels can never
mix in it. DECKS: each raised stretch of road (the scan saw a deck there) is its own surface above the ground, joined to its
road's ground part at the exact cross-section where the deck starts. Nothing is ever cut out of anything else.

Roads: each road model line (rm33: OSM ways chained, with the scan's height along it - its own level - and the deck flag) gets
kerb lines: at grade from the city's roadbed outlines (2022), on decks from the scan's kerbs; one width per OSM way (blended
between ways), the centre line midway between the measured kerbs, smoothed. Heights: the road model's, made to agree where a
road joins a higher-ranked one (junctions). Junction corners rounded by road type; the city's roadbed fills small gaps
between ribbons (gores, wide junctions). Medians and sidewalks: the city's outlines, smoothed; a median beats a road (it is
measured), a road beats a sidewalk.

Out (NET_OUT, default ./out): rm32_<A>.npz (V, T, cls 1 road 2 sidewalk 3 median 4 terrain, layer 0 ground 1 deck, walls),
rm40_<A>_edges.pkl (kerb lines for the viewer), net_<A>.json (counts, timings).
"""
import json, os, pickle, sys, time
from pathlib import Path
import numpy as np, shapely
from shapely.ops import unary_union
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from scipy.ndimage import uniform_filter1d, distance_transform_edt, map_coordinates
HERE = Path(__file__).parent; RM = HERE.parent / 'roadmesh'
sys.path.insert(0, str(HERE.parent / 'surface')); import common as CM
A = sys.argv[1]; OUT = Path(os.environ.get('NET_OUT', HERE / 'out')); OUT.mkdir(parents=True, exist_ok=True); T0 = time.time(); REP = {}
X0, Z0, X1, Z1 = CM.box(A); BOX = shapely.box(X0, Z0, X1, Z1)
NOKERB = {'motorway', 'motorway_link', 'trunk', 'trunk_link'}
RANK = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'motorway_link': 5, 'trunk_link': 5, 'primary_link': 5, 'secondary_link': 5, 'tertiary_link': 5, 'residential': 6, 'unclassified': 6, 'service': 7}
def tick(k): REP.setdefault('seconds', {})[k] = round(time.time() - T0, 1); print(f'  {k}: {REP["seconds"][k]} s', flush=True)

# ---- inputs
M = pickle.loads((RM / 'out' / f'rm33_{A}_model.pkl').read_bytes())['lines']; META = pickle.loads((RM / 'out' / f'rm29_{A}_meta.pkl').read_bytes())
WAYS = [w for w in CM.osm_ways(A) if 'highway' in w['tags']]; WT = {w['id']: w['tags'] for w in WAYS}
def city(layer):
    gs = [shapely.Polygon(rs[0], [r for r in rs[1:] if len(r) >= 3]).buffer(0) for f in CM.fetch_layer(layer, A)['features'] for k, rs in CM.rings(f['geometry']) if k == 'poly' and len(rs[0]) >= 3]
    return unary_union(gs).buffer(0)
RB, MD, SW = city('roadbed'), city('median'), city('sidewalk')
_b = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_band.npz'); DEM, DX0, DZ0, DRES = _b['dem'].astype(float), float(_b['x0']), float(_b['z0']), float(_b['res'])
if np.isnan(DEM).any(): _i = distance_transform_edt(np.isnan(DEM), return_distances=False, return_indices=True); DEM = DEM[tuple(_i)]
def dem_at(P): return map_coordinates(DEM, [(P[:, 1] - DZ0) / DRES - 0.5, (P[:, 0] - DX0) / DRES - 0.5], order=1, mode='nearest')
tick('inputs')

# ---- OSM connectivity (as rm33/rm40: a shared node, a short piece between, or both ending on one road within 40 m)
NODE, NB = {}, {w['id']: set() for w in WAYS}
for w in WAYS:
    for x_, z_ in zip(w['x'], w['z']): NODE.setdefault((round(x_, 4), round(z_, 4)), set()).add(w['id'])
for ids in NODE.values():
    for a_ in ids: NB[a_] |= ids
WL = {w['id']: float(np.hypot(np.diff(w['x']), np.diff(w['z'])).sum()) for w in WAYS}
WEND = {w['id']: {(round(w['x'][0], 4), round(w['z'][0], 4)), (round(w['x'][-1], 4), round(w['z'][-1], 4))} for w in WAYS}
WPOS = {w['id']: {(round(x_, 4), round(z_, 4)): float(c_) for x_, z_, c_ in zip(w['x'], w['z'], np.r_[0, np.cumsum(np.hypot(np.diff(w['x']), np.diff(w['z'])))])} for w in WAYS}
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

# ---- 1. lines and levels: a sample is on a deck where the road model says so (not a road hidden under one); runs < 10 m flip
def runs(b):
    i = np.flatnonzero(np.diff(np.r_[0, b.astype(int), 0])); return list(zip(i[::2], i[1::2]))
LIVE = []
for li, m in enumerate(M):
    Q = np.asarray(m['Q'], float); n = len(Q); h = np.asarray(m['h'], float); g = np.isfinite(h)
    if n < 3 or not g.any() or len(META[li]['wid']) != n: m['ok'] = False; continue
    m['h'] = np.interp(np.arange(n), np.flatnonzero(g), h[g]); m['wid'] = np.asarray(META[li]['wid'], int); m['ok'] = True
    brg = np.array([WT.get(int(w_), {}).get('bridge') not in (None, 'no') for w_ in META[li]['wid']])   # (OSM says bridge: with the road > 2 m over the ground, a deck the 2017 scan may not have seen - built after it)
    up = m['h'] - dem_at(Q)   # (the road model's deck flag also covers roads it couldn't see: a street under a viaduct (at the ground) and bridges built after the scan (well above it) - height over the ground tells them apart)
    ps = np.asarray(m.get('pscan', np.zeros(n, bool)), bool)
    dk = ((np.asarray(m['deck'], bool) | brg) & (up > 1.0)) | ((up > 3.0) & ~(ps & ~brg)) | (up < -3.0)   # (or > 3 m under it: a covered stretch or a tunnel, its own surface below the ground's)   # (> 3 m over the bare earth is a structure whatever the flags (they flicker on approach spans) - unless built after the scan as an embankment: the DEM is the old ground there)
    for b_ in (True, False):   # (short deck runs at grade, short gaps in a deck on it)
        for a, e in runs(dk == b_):
            if e - a < 10 and a > 0 and e < n: dk[a:e] = not b_
    m['dk'] = dk; t = np.gradient(Q, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; m['Q0'], m['t0'], m['nr0'] = Q, t, np.c_[-t[:, 1], t[:, 0]]
    LIVE.append(li)
REP['lines'] = len(LIVE); REP['deck_m'] = int(sum(M[li]['dk'].sum() for li in LIVE))

# ---- 2. kerbs: measured per metre. At grade: the city roadbed along the road's sideways line, the inside run holding the
# centre line (or the nearest within 3 m); on a deck: the scan's kerbs (the city's roadbed doesn't separate levels). A
# measurement is kept where its width is 2.5-30 m and not > 4 m off the scan's (a cross street's roadbed, a road below)
OFFS = np.arange(-18, 18.01, 0.25)
def roadbed_kerbs(Q, nr):
    P = Q[:, None, :] + nr[:, None, :] * OFFS[None, :, None]; ins = shapely.contains_xy(RB, P[..., 0].ravel(), P[..., 1].ravel()).reshape(len(Q), len(OFFS))
    L, R = np.full(len(Q), np.nan), np.full(len(Q), np.nan); c0 = len(OFFS) // 2
    for k in range(len(Q)):
        row = ins[k]
        if not row.any(): continue
        c = c0 if row[c0] else None
        if c is None:
            on = np.flatnonzero(row); j = on[np.argmin(np.abs(on - c0))]
            if abs(j - c0) * 0.25 > 3.0: continue
            c = j
        lo = c
        while lo > 0 and row[lo - 1]: lo -= 1
        hi = c
        while hi < len(OFFS) - 1 and row[hi + 1]: hi += 1
        if lo > 0 and hi < len(OFFS) - 1: L[k], R[k] = OFFS[lo] - 0.125, OFFS[hi] + 0.125
    return L, R
for li in LIVE:
    m = M[li]; n = len(m['Q0']); Lr, Rr = roadbed_kerbs(m['Q0'], m['nr0'])
    Ls, Rs = np.asarray(m['L'], float), np.asarray(m['R'], float); ws = Rs - Ls
    wr = Rr - Lr; rb_ok = ~m['dk'] & np.isfinite(wr) & (wr >= 2.5) & (wr <= 30) & ~(np.isfinite(ws) & (np.abs(wr - ws) > 4.0))   # (the city's edge, where it ends within reach and agrees with the scan's)
    sc_ok = np.isfinite(ws) & (ws >= 2.5) & (ws <= 30)   # (else the scan's kerbs: on decks, and where the pavement runs on into the next road's)
    L_ = np.where(rb_ok, Lr, np.where(sc_ok, Ls, np.nan)); R_ = np.where(rb_ok, Rr, np.where(sc_ok, Rs, np.nan)); m['Lm'], m['Rm'] = L_, R_
REP['kerbs_measured_pct'] = round(100 * float(np.mean(np.concatenate([np.isfinite(M[li]['Lm']) for li in LIVE]))), 1); tick('kerbs')

# ---- 3. the road's lines: the centre line midway between the measured kerbs and the width between them, each smoothed as a
# curve (second differences, ~10 m), so edges are smooth but follow the real pavement (bays, parking lanes, tapers). A
# measurement is used away from junctions (> 15 m from a node where ways meet) and within 1.5 m of its neighbours' (31 m
# running median); unmeasured stretches take the way's measured median width, or OSM's lanes; the ends are held on the OSM
# line (they meet other roads)
JN = np.array([k for k, ids in NODE.items() if len(ids) >= 2] or [[1e9, 1e9]]); JT = cKDTree(JN)
def whit(y, w, lam):
    n = len(y); D = sparse.diags([np.ones(n - 2), -2 * np.ones(n - 2), np.ones(n - 2)], [0, 1, 2], shape=(n - 2, n))
    return spsolve((sparse.diags(w) + lam * (D.T @ D)).tocsc(), w * y)
def runmed(y, k=31):
    n = len(y); out = np.full(n, np.nan)
    for i in range(n):
        v = y[max(0, i - k // 2): i + k // 2 + 1]; v = v[np.isfinite(v)]
        if len(v) >= 5: out[i] = np.median(v)
    return out
for li in LIVE:
    m = M[li]; n = len(m['Q0']); far = JT.query(m['Q0'])[0] > 15
    Lm, Rm = m['Lm'].copy(), m['Rm'].copy(); ok = np.isfinite(Lm) & far
    for arr in (Lm, Rm):
        md = runmed(np.where(ok, arr, np.nan)); ok &= ~(np.abs(arr - md) > 1.5)
    W0 = np.full(n, np.nan)
    for w_ in np.unique(m['wid']):
        k = m['wid'] == w_; tg = WT.get(int(w_), {}); lanes = float(str(tg.get('lanes', '1' if tg.get('oneway') == 'yes' else '2')).split(';')[0] or 1)
        W0[k] = float(np.median((Rm - Lm)[k & ok])) if (k & ok).sum() >= 8 else lanes * 3.5 + (1.5 if m['cls'] in NOKERB or 'link' in m['cls'] else 0.5)
    W0 = uniform_filter1d(uniform_filter1d(W0, 21, mode='nearest'), 21, mode='nearest')
    wt = np.where(ok, 1.0, 0.02); C = np.where(ok, (Lm + Rm) / 2, 0.0); Wm = np.where(ok, Rm - Lm, W0)
    C[[0, -1]] = 0.0; wc = wt.copy(); wc[[0, -1]] = 50.0
    if n >= 5: Cs = whit(C, wc, 3000.0); W = np.maximum(whit(Wm, np.where(ok, 1.0, 0.05), 3000.0), 3.0)
    else: Cs = C * 0; W = np.maximum(W0, 3.0)
    Q = m['Q0'] + m['nr0'] * Cs[:, None]
    if n >= 5: Q = np.c_[whit(Q[:, 0], np.r_[50.0, np.ones(n - 2), 50.0], 30.0), whit(Q[:, 1], np.r_[50.0, np.ones(n - 2), 50.0], 30.0)]
    t = np.gradient(Q, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    m['Q'], m['t'], m['nr'], m['Lw'], m['Rw'] = Q, t, np.c_[-t[:, 1], t[:, 0]], -W / 2, W / 2
    if os.environ.get('NET_DBG') == str(li): np.savez(OUT / f'dbg_{li}.npz', Lr=m['Lm'], Lm=Lm, Rm=Rm, ok=ok, W=W, Cs=Cs, W0=W0, far=far, Ls=np.asarray(m['L'], float), Rs=np.asarray(m['R'], float), dk=m['dk'])
tick('lines')

# ---- 4. heights: the road model's, made to agree at junctions: in rank order, a road inside a higher-ranked road's width
# that it joins (and within 0.6 m of it) takes that surface there; the correction smoothed (~10 m) along it
FADE = 3.0
def crown(li, off):
    return -0.02 * off if (M[li]['cls'] in NOKERB or 'link' in M[li]['cls']) else -0.02 * np.abs(off)
LT = {li: cKDTree(M[li]['Q']) for li in LIVE}; PROF = {}
def surf(li, P, deck=None):
    """road li at points P: weight (1 inside its width, to 0 over FADE beyond, 0 past its ends; with deck=True/False only its
    samples on/off a deck count), height there (profile + crown), distance outside its kerbs"""
    m = M[li]; n = len(m['Q']); d_, s_ = LT[li].query(P); rel = P - m['Q'][s_]; off = (rel * m['nr'][s_]).sum(1); al = (rel * m['t'][s_]).sum(1)
    dout = np.maximum(0, np.maximum(m['Lw'][s_] - off, off - m['Rw'][s_])); u = np.clip(1 - dout / FADE, 0, 1); w = u * u * (3 - 2 * u)
    past = np.where(s_ == 0, -al, np.where(s_ == n - 1, al, 0.0)); w = w * (past < 0.5)
    if deck is not None: w = w * (m['dk'][s_] == deck)
    Pp = PROF.get(li, m['h']); al_ = np.where(s_ == 0, np.maximum(al, 0), np.where(s_ == n - 1, np.minimum(al, 0), al))
    z = Pp[s_] + np.gradient(Pp)[s_] * al_ + crown(li, np.clip(off, m['Lw'][s_], m['Rw'][s_])); return w, z, dout
done = []; REP['anchored'] = 0
for li in sorted(LIVE, key=lambda q: (RANK.get(M[q]['cls'], 7), -len(M[q]['Q']))):
    m = M[li]; tgt = m['h'].copy(); anc = np.zeros(len(tgt), bool)
    for h_ in done:
        wh, zh, _ = surf(h_, m['Q'])
        for k in np.flatnonzero((wh > 0) & (np.abs(zh - m['h']) < 0.6) & (M[h_]['dk'][LT[h_].query(m['Q'])[1]] == m['dk'])):
            if connected(m['wid'][k], M[h_]['wid'][LT[h_].query(m['Q'][k])[1]]): tgt[k] += wh[k] * (zh[k] - tgt[k]); anc[k] |= wh[k] > 0.999
    if anc.any() and not anc.all(): PROF[li] = m['h'] + whit(tgt - m['h'], np.where(anc, 1e3, 1.0), 1e4); REP['anchored'] += int(anc.sum())
    done.append(li)
_LC = {}
def lines_joined(a, b):
    k = (min(a, b), max(a, b))
    if k not in _LC: _LC[k] = a == b or any(connected(w1, w2) for w1 in np.unique(M[a]['wid']) for w2 in np.unique(M[b]['wid']))
    return _LC[k]
def blend_z(P, lines, deck, lead=None):
    """the surface at P from the given roads' parts on (deck=True) or off a deck: the road holding the point most leads; roads
    within 1 m of its height blend in by weight; outside every road (a corner, a gap) by distance over the roads within 15 m"""
    W_, Z_, D_ = [], [], []
    for li in lines: w, z, d = surf(li, P, deck); W_.append(w); Z_.append(z); D_.append(np.where(M[li]['dk'][LT[li].query(P)[1]] == deck, d, 1e9))
    W_, Z_, D_ = np.array(W_), np.array(Z_), np.array(D_); n = len(P); none = W_.max(0) <= 0
    if lead is None: lead = np.where(none, np.argmin(D_, 0), np.argmax(W_ - 1e-9 * D_, 0))
    zl = Z_[lead, np.arange(n)]
    J = np.array([[lines_joined(a, b) for b in lines] for a in lines]); jl = J[:, lead]   # (roads joined to the lead blend with it within 1 m; others only where they agree within 15 cm)
    ag = (np.abs(Z_ - zl) < 1.0) & (jl | (np.abs(Z_ - zl) < 0.15)); Wf = np.where(none[None], np.where((D_ < 15) & ag, 1.0 / (D_ + 0.5) ** 2, 0.0), W_ * ag); Wf[lead, np.arange(n)] = np.maximum(Wf[lead, np.arange(n)], 1e-6)
    return (Wf * Z_).sum(0) / Wf.sum(0)
def lead_of(P, lines, deck):
    """the road holding each point most (by weight; outside every road, the nearest): an index into lines"""
    W_, D_ = [], []
    for li in lines: w, z, d = surf(li, P, deck); W_.append(w); D_.append(np.where(M[li]['dk'][LT[li].query(P)[1]] == deck, d, 1e9))
    W_, D_ = np.array(W_), np.array(D_); return np.where(W_.max(0) <= 0, np.argmin(D_, 0), np.argmax(W_ - 1e-9 * D_, 0))
tick('heights')

# ---- 5. the ground's outlines: road ribbons (the at-grade parts), junction corners, gaps the city's roadbed fills; medians and
# sidewalks from the city's outlines (smoothed), at grade only
def ribbon(m, a, b):
    Q, nr = m['Q'][a:b + 1], m['nr'][a:b + 1]
    if len(Q) < 2: return None
    return shapely.make_valid(shapely.Polygon(np.r_[Q + nr * m['Lw'][a:b + 1, None], (Q + nr * m['Rw'][a:b + 1, None])[::-1]])).buffer(0)
GCH, DCH = [], []   # (poly, line, a, b) ground and deck pieces, 5 m each
for li in LIVE:
    m = M[li]; n = len(m['Q'])
    for a in range(0, n - 1, 5):
        b = min(a + 5, n - 1); p = ribbon(m, a, b)
        if p is None or p.is_empty: continue
        (DCH if m['dk'][a:b + 1].mean() > 0.5 else GCH).append((p, li, a, b))
for li in LIVE:   # (the deck flag follows the pieces: a ground part ends exactly where its deck begins, both at that cross-section's heights)
    m = M[li]; n = len(m['Q']); dk2 = m['dk'].copy()
    for a in range(0, n - 1, 5): b = min(a + 5, n - 1); dk2[a:b + 1] = m['dk'][a:b + 1].mean() > 0.5
    m['dk'] = dk2
ROAD = unary_union([c[0] for c in GCH]).buffer(0)
fil = []   # junction corners: at each node where at-grade streets meet (not motorways or slip roads: those merge), rounded by type
for key_, ids in NODE.items():
    ls = sorted({li for li in LIVE for w_ in ids if w_ in set(M[li]['wid'].tolist())})
    if len(ls) < 2: continue
    cl = [M[l]['cls'] for l in ls]
    if any(c_ in NOKERB or 'link' in c_ for c_ in cl): continue
    R_ = 8.0 if any(c_ in ('primary', 'secondary', 'trunk') for c_ in cl) else 6.0; disc = shapely.Point(*key_).buffer(4 * R_)
    loc = unary_union([c[0] for c in GCH if c[1] in ls]).intersection(disc.buffer(R_))
    if not loc.is_empty: fil.append(loc.buffer(R_, join_style='round').buffer(-R_, join_style='round').intersection(disc).difference(loc))
gaps = ROAD.buffer(2.0, join_style='mitre').buffer(-2.0, join_style='mitre').difference(ROAD).intersection(RB.buffer(0.3))   # (between ribbons where the city has pavement: gores, wide junctions)
ROAD = unary_union([ROAD] + fil + [gaps]).buffer(0).intersection(BOX)
def smooth(g, r): return g.buffer(-r, join_style='round').buffer(2 * r, join_style='round').buffer(-r, join_style='round') if not g.is_empty else g
_pt = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); _k = np.isin(_pt['cls'], (1, 2, 17))
GPX, GPZ, GPY = _pt['x'][_k].astype(float), _pt['z'][_k].astype(float), _pt['y'][_k].astype(float); del _pt
def at_grade(q):
    """a city outline at grade: the scan's surface inside it (most of its points: ground, unclassified or deck) at the DEM;
    on a deck most points are the deck's, well above it (a few ground points seen under an edge don't count)"""
    b = q.bounds; k = (GPX >= b[0]) & (GPX <= b[2]) & (GPZ >= b[1]) & (GPZ <= b[3])
    if k.sum() < 3: return True
    ins = shapely.contains_xy(q, GPX[k], GPZ[k])
    if ins.sum() < 3: return True
    up = GPY[k][ins] - dem_at(np.c_[GPX[k][ins], GPZ[k][ins]]); return float(np.mean(up < 1.5)) > 0.5
DECKFP = unary_union([c[0] for c in DCH]).buffer(0) if DCH else shapely.Polygon()
def on_deck(g, near):   # (a city outline's pieces next to a deck with no scan points at the ground: the deck's)
    if g.is_empty or near.is_empty: return shapely.Polygon()
    keep = [q for q in getattr(g.intersection(near), 'geoms', [g.intersection(near)]) if q.geom_type == 'Polygon' and q.area > 1.0 and not at_grade(q)]
    return unary_union(keep).buffer(0) if keep else shapely.Polygon()
def lane_core(li):   # (a one-way carriageway's lanes around its line - OSM's lane count, 0.75 m in from their edges): no median there
    m = M[li]; ow = np.array([WT.get(int(w_), {}).get('oneway') == 'yes' for w_ in m['wid']])
    ln = np.array([float(str(WT.get(int(w_), {}).get('lanes', '1')).split(';')[0] or 1) for w_ in m['wid']]); hw = np.clip(ln * 1.75 - 0.75, 0.75, None)
    hw = np.minimum(hw, np.minimum(-m['Lw'], m['Rw']) - 0.25); ps = []
    for a, e in runs(ow & (hw > 0.3)):
        if e - a >= 2: ps.append(shapely.Polygon(np.r_[m['Q'][a:e] - m['nr'][a:e] * hw[a:e, None], (m['Q'][a:e] + m['nr'][a:e] * hw[a:e, None])[::-1]]).buffer(0))
    return ps
CORES = unary_union([p_ for li in LIVE for p_ in lane_core(li)]).buffer(0)
GLs = [li for li in LIVE if (~M[li]['dk']).any()]; DLs = [li for li in LIVE if M[li]['dk'].any()]
def median_is_deck(q):
    """a city median's level (the city's outlines have none): the scan's points inside it near the ground road's height
    there, or near the deck's; neither seen (under a deck nothing is): the level of the road beside it"""
    c_ = np.array(q.representative_point().coords); zg = float(blend_z(c_, GLs, False)[0]) if GLs else -1e9; zk = float(blend_z(c_, DLs, True)[0]) if DLs else 1e9
    b = q.bounds; k = (GPX >= b[0]) & (GPX <= b[2]) & (GPZ >= b[1]) & (GPZ <= b[3]); y = GPY[k][shapely.contains_xy(q, GPX[k], GPZ[k])] if k.any() else np.zeros(0)
    ng, nk = int((np.abs(y - zg) < 1.0).sum()), int((np.abs(y - zk) < 1.0).sum())
    if nk >= 3 and nk >= ng: return True
    if ng >= 3: return False
    return q.buffer(1.5).intersection(ROAD).area < q.buffer(1.5).intersection(DECKFP).area
_MDc = smooth(MD, 0.4).intersection(MD.buffer(0.1)).difference(CORES).intersection(BOX).buffer(0)
_near = _MDc.intersection(unary_union([ROAD.buffer(1.5), DECKFP.buffer(1.5)])) if not _MDc.is_empty else _MDc
_pc = [q for q in getattr(_near, 'geoms', [_near]) if q.geom_type == 'Polygon' and q.area > 2.0 and q.area / max(q.length, 1e-6) > 0.25]
_isd = [median_is_deck(q) for q in _pc]; REP['medians_deck_ground'] = [int(sum(_isd)), int(len(_isd) - sum(_isd))]
DMED = unary_union([q for q, d_ in zip(_pc, _isd) if d_]).buffer(0) if any(_isd) else shapely.Polygon()
MED = unary_union([q.intersection(ROAD.buffer(1.5)) for q, d_ in zip(_pc, _isd) if not d_]).buffer(0) if _pc and not all(_isd) else shapely.Polygon()
DSIDE = on_deck(smooth(SW, 0.5), DECKFP.buffer(6.0)).difference(DECKFP).difference(DMED).buffer(0)
ROAD = ROAD.difference(MED).buffer(0)
SIDE = smooth(SW.intersection(ROAD.buffer(15.0)), 0.5).difference(ROAD).difference(MED).difference(DSIDE.buffer(0.05)).buffer(0).intersection(BOX)
SIDE = unary_union([q for q in getattr(SIDE, 'geoms', [SIDE]) if q.area > 2.0]) if not SIDE.is_empty else SIDE
REP['ground_m2'] = {'road': round(ROAD.area), 'median': round(MED.area), 'sidewalk': round(SIDE.area)}; tick('outlines')

# ---- 6. triangulation: one constrained triangulation (Triangle, in a child process; GEOS's as the fallback) of a region's
# noded outlines; triangles classed by where their middles are
def triangulate(region, lines_, area):
    lw = unary_union([shapely.segmentize(shapely.set_precision(region.boundary, 0.05), 2.0)] + [shapely.segmentize(shapely.set_precision(g, 0.05), 2.0) for g in lines_ if not g.is_empty])   # (snapped first, then noded: snapping after noding can make new crossings)
    segs = []
    for g in shapely.get_parts(lw):
        c = np.asarray(g.coords)
        if len(c) >= 2: segs += [(tuple(c[i]), tuple(c[i + 1])) for i in range(len(c) - 1) if tuple(c[i]) != tuple(c[i + 1])]
    pts = {}; S = []
    for a, b in segs:
        ia = pts.setdefault(a, len(pts)); ib = pts.setdefault(b, len(pts)); S.append((ia, ib))
    Pv = np.array(list(pts.keys())); S = np.array(S)
    if os.environ.get('NET_PSLG'): np.savez(os.environ['NET_PSLG'], Pv=Pv, S=S); print('  pslg', len(Pv), 'pts', len(S), 'segs', flush=True); sys.exit(0)
    def job(conn):
        import triangle as tr
        try: t = tr.triangulate({'vertices': Pv, 'segments': S}, f'pYa{area}Q'); conn.send((t['vertices'], t['triangles']))
        except Exception as e: conn.send(None)
        conn.close()
    import multiprocessing as mp
    ctx = mp.get_context('fork'); rd, wr = ctx.Pipe(False); pr = ctx.Process(target=job, args=(wr,)); pr.start(); wr.close()
    res = rd.recv() if rd.poll(900) else None; pr.join(5)
    if res is None or pr.exitcode != 0:
        REP['tri_fallback'] = REP.get('tri_fallback', 0) + 1
        cd = shapely.constrained_delaunay_triangles(region)
        tris = np.array([np.asarray(g.exterior.coords)[:3] for g in shapely.get_parts(cd)]); Xv, inv = np.unique(tris.reshape(-1, 2).round(3), axis=0, return_inverse=True)
        return Xv, inv.reshape(-1, 3)
    Xv, Tv = res; cen = Xv[Tv].mean(1); keep = shapely.contains_xy(region, cen[:, 0], cen[:, 1]); return Xv, Tv[keep]
VS, TS, CL, LY, WALL = [], [], [], [], []
def emit(X, Tt, grp_of, cls_of, z_of, layer, wall_ok):
    """vertices split per group where groups meet (kerbs; two unjoined roads at different heights), z per (vertex, group) from
    z_of(group) (an array over X); a vertical face where a split's two copies differ by > 2 cm and wall_ok(g1, g2)"""
    base = sum(len(v) for v in VS); key = {}; Vn = []; zc = {g: z_of(g) for g in np.unique(grp_of)}
    for tri, g in zip(Tt, grp_of):
        for v in tri:
            if (v, g) not in key: key[(v, g)] = len(Vn); Vn.append((X[v, 0], X[v, 1], zc[g][v]))
    Tn = np.array([[key[(v, g)] + base for v in tri] for tri, g in zip(Tt, grp_of)]); VS.append(np.array(Vn)); TS.append(Tn); CL.append(np.asarray(cls_of)); LY.append(np.full(len(Tt), layer))
    E = {}
    for tri, g in zip(Tt, grp_of):
        for a_, b_ in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])): E.setdefault((min(a_, b_), max(a_, b_)), set()).add(int(g))
    Va = np.array(Vn); REP['walls_by'] = REP.get('walls_by', {})
    for (a_, b_), gs in E.items():
        gs = sorted(gs)
        if len(gs) != 2 or not wall_ok(gs[0], gs[1]): continue
        pa, pb, qa, qb = key[(a_, gs[0])], key[(a_, gs[1])], key[(b_, gs[0])], key[(b_, gs[1])]
        if max(abs(Va[pa, 2] - Va[pb, 2]), abs(Va[qa, 2] - Va[qb, 2])) < 0.02: continue
        WALL.append([Va[pa], Va[qa], Va[qb]]); WALL.append([Va[pa], Va[qb], Va[pb]])

# the ground: road 1, sidewalk 2, median 3, terrain 4. Heights: road from the at-grade roads; median +0.15 over it; sidewalk
# the nearest road edge +0.15, rising 1.5% away; terrain the DEM, but where it meets a road or a sidewalk it takes theirs (one
# surface: the terrain slopes from the road's edge to the DEM). Kerb faces between road, sidewalk and median
GL = [li for li in LIVE if (~M[li]['dk']).any()]
X, Tg = triangulate(BOX, [ROAD.boundary, MED.boundary, SIDE.boundary], 12)
cen = X[Tg].mean(1); cls_g = np.full(len(Tg), 4)
cls_g[shapely.contains_xy(SIDE, cen[:, 0], cen[:, 1])] = 2; cls_g[shapely.contains_xy(ROAD, cen[:, 0], cen[:, 1])] = 1; cls_g[shapely.contains_xy(MED, cen[:, 0], cen[:, 1])] = 3
tick('ground triangulated')
# road and median triangles take their heights from the road holding their middle (and the roads agreeing with it there):
# where two unjoined roads at different heights touch (a ramp on its embankment beside a street) their shared vertices split
# and a wall stands between them; joined roads at one level compute the same blend, so a junction stays one surface
lead_t = np.zeros(len(Tg), int); rm_ = np.isin(cls_g, (1, 3)); lead_t[rm_] = lead_of(cen[rm_], GL, False)
grp = np.where(rm_, cls_g * 1000 + lead_t, cls_g * 1000)
inc = {c: np.zeros(len(X), bool) for c in (1, 2, 3, 4)}
for c in (1, 2, 3, 4): inc[c][np.unique(Tg[cls_g == c])] = True
zr = np.full(len(X), np.nan); need = inc[1] | inc[3] | inc[2]; zr[need] = blend_z(X[need], GL, False)   # (each vertex's own lead: for sidewalks and terrain)
zs = np.full(len(X), np.nan)
if inc[2].any():
    # sidewalks are owned like roads: each sidewalk triangle belongs to one road - the nearest road edge at about its ground
    # (within 0.8 m of the DEM there), else the nearest - and takes that road's kerb (+0.15, rising 1.5% away); where two
    # owners at different heights meet (a street beside a road in a cut) a wall stands between them, never a slope
    BS = np.asarray(shapely.get_coordinates(shapely.segmentize(ROAD.boundary, 1.0)))[:, :2]; zb = blend_z(BS, GL, False); bl = lead_of(BS, GL, False)
    BT = cKDTree(BS); BTL = {o: (cKDTree(BS[bl == o]), np.flatnonzero(bl == o)) for o in np.unique(bl)}
    s2 = np.flatnonzero(cls_g == 2); c2 = cen[s2]; g2 = dem_at(c2); dq, iq = BT.query(c2, k=24, distance_upper_bound=15.0); own = np.full(len(s2), -1)
    for r in range(len(s2)):
        if not np.isfinite(dq[r, 0]): continue
        own[r] = bl[iq[r, 0]]
        for d_, i_ in zip(dq[r], iq[r]):
            if not np.isfinite(d_): break
            if abs(zb[i_] - g2[r]) < 0.8: own[r] = bl[i_]; break
    own[own < 0] = bl[BT.query(c2[own < 0])[1]] if (own < 0).any() else own[own < 0]
    grp[s2] = 2000 + own
    vs2 = np.flatnonzero(inc[2]); d_, i_ = BT.query(X[vs2]); zs[vs2] = zb[i_] + 0.15 + 0.015 * np.minimum(d_, 12.0)   # (for the terrain meeting a sidewalk: the nearest kerb)
zd = dem_at(X)
if DCH:   # (terrain never above a deck it lies under or beside: within 2 m of a deck it stays 15 cm below it)
    nd = shapely.contains_xy(DECKFP.buffer(2.0), X[:, 0], X[:, 1]) & ~inc[1] & ~inc[2] & ~inc[3]
    if nd.any():
        DL = [li for li in LIVE if M[li]['dk'].any()]; zdk_ = blend_z(X[nd], DL, True); zd[nd] = np.minimum(zd[nd], zdk_ - 0.15); REP['terrain_lowered_under_decks'] = int((zd[nd] == zdk_ - 0.15).sum())
def z_ground(g):
    c, ld = g // 1000, g % 1000
    if c in (1, 3):
        z = np.full(len(X), np.nan); vs = np.unique(Tg[grp == g]); z[vs] = blend_z(X[vs], GL, False, lead=np.full(len(vs), ld)) + (0.15 if c == 3 else 0.0); return z
    if c == 2:
        z = np.full(len(X), np.nan); vs = np.unique(Tg[grp == g]); tr_, ix_ = BTL[ld]; d_, i_ = tr_.query(X[vs]); z[vs] = zb[ix_[i_]] + 0.15 + 0.015 * np.minimum(d_, 12.0); return z
    return np.where(inc[1], zr, np.where(inc[2], zs, np.where(inc[3], zr + 0.15, zd)))
emit(X, Tg, grp, cls_g, z_ground, 0, lambda g1, g2: g1 // 1000 in (1, 2, 3) and g2 // 1000 in (1, 2, 3)); tick('ground')

# ---- 7. decks: the deck parts' 5 m pieces join where they touch at about one height (and are one road, or joined roads):
# each structure one surface, its heights from its own roads' deck parts
par = list(range(len(DCH)))
def find(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
if DCH:
    DT = shapely.STRtree([c[0] for c in DCH]); hmid = [float(M[c[1]]['h'][(c[2] + c[3]) // 2]) for c in DCH]
    for i, (p, li, a, b) in enumerate(DCH):
        for j in DT.query(p.buffer(0.3), predicate='intersects'):
            if j <= i or abs(hmid[i] - hmid[j]) > 0.6: continue
            lj = DCH[j][1]
            if (li == lj and abs(a - DCH[j][2]) <= 5) or (li != lj and any(connected(w1, w2) for w1 in np.unique(M[li]['wid'][a:b + 1]) for w2 in np.unique(M[lj]['wid'][DCH[j][2]:DCH[j][3] + 1]))): par[find(i)] = find(j)
    SID = np.array([find(i) for i in range(len(DCH))]); REP['deck_structures'] = int(len(np.unique(SID)))
    # one road's two carriageways side by side on decks (one-way, one ref/name, opposite directions), with deck in the scan between
    # them: each takes its half of the gap; a 0.6 m barrier, 0.8 m tall, along the middle on the higher one, a face down to the lower
    def rkey(w_):
        t_ = WT.get(int(w_), {}); return (t_.get('ref') or t_.get('name')) if t_.get('oneway') == 'yes' else None
    CT_ = cKDTree(np.array([c[0].centroid.coords[0] for c in DCH])); GAPF, GAPB = {}, []; REP['deck_gap_m2'] = 0.0
    def struct_of(li, xy):
        ids = [i for i in CT_.query(xy, k=min(12, len(DCH)))[1] if DCH[i][1] == li]; return SID[ids[0]] if ids else None
    for li in LIVE:
        m = M[li]
        if not m['dk'].any(): continue
        for lj in LIVE:
            o = M[lj]
            if lj <= li or not o['dk'].any(): continue
            dd, KJ = LT[lj].query(m['Q']); ok = np.zeros(len(m['Q']), bool); sd_ = np.zeros(len(m['Q'])); sj_ = np.zeros(len(m['Q']))
            for k in np.flatnonzero((dd < 25) & m['dk']):
                kj = KJ[k]
                if not o['dk'][kj] or kj in (0, len(o['Q']) - 1) or rkey(m['wid'][k]) is None or rkey(m['wid'][k]) != rkey(o['wid'][kj]) or float(m['t'][k] @ o['t'][kj]) > -0.8 or abs(m['h'][k] - o['h'][kj]) > 1.5: continue
                sd = np.sign(float((o['Q'][kj] - m['Q'][k]) @ m['nr'][k])); sdj = np.sign(float((m['Q'][k] - o['Q'][kj]) @ o['nr'][kj]))
                a1 = m['Q'][k] + m['nr'][k] * (m['Rw'][k] if sd > 0 else m['Lw'][k]); a2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj]); g_ = float(np.hypot(*(a2 - a1)))
                if not (0.3 <= g_ <= 15.0) or float((a2 - a1) @ m['nr'][k]) * sd <= 0: continue
                c_ = (a1 + a2) / 2; hm = (m['h'][k] + o['h'][kj]) / 2; kk = (np.abs(GPX - c_[0]) < 1.0) & (np.abs(GPZ - c_[1]) < 1.0)
                if int((np.abs(GPY[kk] - hm) < 1.5).sum()) < 3: continue   # (air between them: two bridges)
                ok[k] = True; sd_[k] = sd; sj_[k] = sdj
            idx = np.flatnonzero(ok)
            for run in (np.split(idx, np.flatnonzero(np.diff(idx) > 6) + 1) if len(idx) else []):
                a, b = run[0], run[-1]
                if b - a < 10: continue
                ks = np.arange(a, b + 1); sd = np.sign(np.median(sd_[run])); sdj = np.sign(np.median(sj_[run]))
                kj = np.round(np.interp(ks, run, KJ[run].astype(float))).astype(int); kj = np.maximum.accumulate(kj) if kj[-1] >= kj[0] else np.minimum.accumulate(kj)
                E1 = m['Q'][ks] + m['nr'][ks] * (m['Rw'][ks] if sd > 0 else m['Lw'][ks])[:, None]; E2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj])[:, None]
                u = E2 - E1; u /= np.maximum(np.hypot(*u.T), 1e-6)[:, None]; Mi = (E1 + E2) / 2; B1, B2 = Mi - u * 0.3, Mi + u * 0.3
                s1, s2 = struct_of(li, Mi[len(Mi) // 2]), struct_of(lj, Mi[len(Mi) // 2])
                if s1 is None or s2 is None: continue
                f1 = shapely.make_valid(shapely.Polygon(np.r_[E1, B1[::-1]])).buffer(0); f2 = shapely.make_valid(shapely.Polygon(np.r_[B2, E2[::-1]])).buffer(0); br = shapely.make_valid(shapely.Polygon(np.r_[B1, B2[::-1]])).buffer(0)
                GAPF.setdefault(s1, []).append(f1); GAPF.setdefault(s2, []).append(f2); REP['deck_gap_m2'] += round(f1.area + f2.area, 1)
                hi_ = s1 if m['h'][ks].mean() >= o['h'][kj].mean() else s2; far = B2 if hi_ == s1 else B1; GAPF.setdefault(hi_, []).append(br)
                GAPB.append((hi_, br, s2 if hi_ == s1 else s1, far))
    ST_LINES = {}
    for s in np.unique(SID):
        ids = np.flatnonzero(SID == s); P_ = unary_union([DCH[i][0] for i in ids] + GAPF.get(s, [])).buffer(0.3, join_style='mitre').buffer(-0.3, join_style='mitre').buffer(0)
        if P_.is_empty or P_.area < 1.0: continue
        ls = sorted({DCH[i][1] for i in ids})
        md_ = DMED.intersection(P_.buffer(0.5)).buffer(0) if not DMED.is_empty else shapely.Polygon()   # (its medians: city medians on it; its sidewalks: those beside it)
        walkable = any(not (M[l]['cls'] in NOKERB or 'link' in M[l]['cls']) for l in ls)   # (motorways and slip roads have no sidewalks: those beside them are the street's below)
        sw_ = [q for q in getattr(DSIDE, 'geoms', [DSIDE]) if not q.is_empty and q.distance(P_) < 1.0] if (walkable and not DSIDE.is_empty) else []
        sw_ = unary_union(sw_).difference(P_).buffer(0) if sw_ else shapely.Polygon(); reg = unary_union([P_, sw_]).buffer(0)
        bar_ = unary_union([b_ for h_, b_, _, _ in GAPB if h_ == s]).buffer(0) if any(h_ == s for h_, _, _, _ in GAPB) else shapely.Polygon()
        Xd, Td = triangulate(reg, [P_.boundary, md_.boundary, sw_.boundary, bar_.boundary], 8)
        if not len(Td): continue
        cd_ = Xd[Td].mean(1); cl_ = np.full(len(Td), 1); cl_[shapely.contains_xy(sw_, cd_[:, 0], cd_[:, 1])] = 2; cl_[shapely.contains_xy(md_, cd_[:, 0], cd_[:, 1])] = 3
        gr_ = cl_.copy(); inb = shapely.contains_xy(bar_, cd_[:, 0], cd_[:, 1]) if not bar_.is_empty else np.zeros(len(Td), bool); cl_[inb] = 3; gr_[inb] = 6
        rd_ = (cl_ == 1); gr_[rd_] = 1000 + lead_of(cd_[rd_], ls, True)   # (as on the ground: a road triangle follows the road holding it; a face where two disagree)
        zdk = blend_z(Xd, ls, True); zsw = zdk.copy()
        if (cl_ == 2).any():
            bd = P_.boundary; vs = np.unique(Td[cl_ == 2]); nearp = shapely.line_interpolate_point(bd, shapely.line_locate_point(bd, shapely.points(Xd[vs]))); NP = np.c_[shapely.get_x(nearp), shapely.get_y(nearp)]
            zsw[vs] = blend_z(NP, ls, True) + 0.15 + 0.015 * np.minimum(np.hypot(*(Xd[vs] - NP).T), 8)
        def zdeck(g):
            if g >= 1000:
                z = np.full(len(Xd), np.nan); vs = np.unique(Td[gr_ == g]); z[vs] = blend_z(Xd[vs], ls, True, lead=np.full(len(vs), g - 1000)); return z
            return zdk + 0.15 if g == 3 else (zdk + 0.8 if g == 6 else zsw)
        emit(Xd, Td, gr_, cl_, zdeck, 1, lambda g1, g2: True)
        ST_LINES[s] = ls
    for hi_, br, lo_, far in GAPB:   # (the barrier's face down to the lower carriageway)
        if lo_ not in ST_LINES or hi_ not in ST_LINES: continue
        top = blend_z(far, ST_LINES[hi_], True) + 0.8; bot = blend_z(far, ST_LINES[lo_], True)
        for i in range(len(far) - 1):
            a3, b3, c3, d3 = (*far[i], top[i]), (*far[i + 1], top[i + 1]), (*far[i + 1], bot[i + 1]), (*far[i], bot[i])
            WALL.append([a3, b3, c3]); WALL.append([a3, c3, d3])
tick('decks')

# ---- 8. out: the mesh, the kerb lines (viewer), the report
V = np.vstack(VS); T = np.vstack(TS); cls = np.concatenate(CL); layer = np.concatenate(LY)
WA = np.array(WALL).reshape(-1, 3, 3); VW = np.vstack([V, WA.reshape(-1, 3)]) if len(WA) else V; TW = np.vstack([T, len(V) + np.arange(3 * len(WA)).reshape(-1, 3)]) if len(WA) else T   # (kerb faces and walls as triangles too, class 5: drawn)
clsW = np.r_[cls, np.full(len(WA), 5)]; layW = np.r_[layer, np.zeros(len(WA), int)]
np.savez_compressed(OUT / f'rm32_{A}.npz', V=VW, T=TW, cls=clsW, layer=layW, src=np.zeros(len(TW), int), struct=layW.copy(), walls=WA, msrc=np.zeros((len(TW), 2), int))
EDG = []
for li in LIVE:
    m = M[li]; QL, QR = m['Q'] + m['nr'] * m['Lw'][:, None], m['Q'] + m['nr'] * m['Rw'][:, None]
    hL, hR = (blend_z(QL, [li], True), blend_z(QR, [li], True)); hLg, hRg = blend_z(QL, [li], False), blend_z(QR, [li], False)
    EDG.append({'li': li, 'Q': m['Q'], 'L': m['Lw'], 'R': m['Rw'], 'hL': np.where(m['dk'], hL, hLg), 'hR': np.where(m['dk'], hR, hRg), 'deck': m['dk'], 'showL': np.ones(len(m['Q']), bool), 'showR': np.ones(len(m['Q']), bool)})
(OUT / f'rm40_{A}_edges.pkl').write_bytes(pickle.dumps(EDG))
tarea = lambda P: np.abs((P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 1] - P[:, 0, 1]) - (P[:, 2, 0] - P[:, 0, 0]) * (P[:, 1, 1] - P[:, 0, 1])) / 2
REP |= {'verts': int(len(V)), 'tris': int(len(T)), 'walls': len(WALL), 'area_m2': {k: round(float(tarea(V[T[cls == c]]).sum())) for k, c in (('road', 1), ('sidewalk', 2), ('median', 3), ('terrain', 4))}}
if os.environ.get('NET_PROBE'):
    x_, z_, d_ = map(float, os.environ['NET_PROBE'].split(',')); P_ = np.array([[x_, z_]]); DK = d_ > 0
    for li in (LIVE):
        w, zz, dd = surf(li, P_, DK)
        if w[0] > 0 or dd[0] < 6: print('  probe line', li, M[li]['name'][:20], 'w', round(float(w[0]), 2), 'z', round(float(zz[0]), 2), 'dout', round(float(dd[0]), 2), 'joined to 4:', lines_joined(li, 4))
    print('  blend', blend_z(P_, GL if not DK else LIVE, DK))
tick('out'); (OUT / f'net_{A}.json').write_text(json.dumps(REP, indent=1)); print(A, json.dumps(REP))
