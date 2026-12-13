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

Surfaces: every bit of road surface has one OWNER - a stretch of one road (never one that loops over itself) - decided by the
outlines (the higher-ranked road owns an overlap; fills between roads split halfway, strips < 0.6 m whole to one side). All
outlines are noded together on a 5 cm grid and each face of that partition is labelled once, so a triangle never straddles
an owner line. Each owner's surface is its own road's (from that stretch's samples at that level). Where two owners meet:
within 15 cm (50 cm for roads joined at a junction) they're welded into one surface, the change eased over 2 m; further
apart, a vertical face along the owner line. Decks: pieces touching at about one height join into a structure (joined roads
first), but never two stacked pieces; structures side by side split the gap between them, with a face where they differ.
A structure stays a deck across a short low stretch the road model calls deck.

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
_pt = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); _k = np.isin(_pt['cls'], (1, 2, 17))
GPX, GPZ, GPY = _pt['x'][_k].astype(float), _pt['z'][_k].astype(float), _pt['y'][_k].astype(float); del _pt
GPT = cKDTree(np.c_[GPX, GPZ])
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
    rmd = np.asarray(m['deck'], bool) | brg
    for a, e in runs(~dk):   # (a structure doesn't touch down for a short low stretch: < 60 m between deck runs, the road model's deck throughout, near the ground)
        if a > 0 and e < n and e - a < 60 and rmd[a:e].mean() > 0.8 and up[a:e].min() > -1.0: dk[a:e] = True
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
ALLQ = np.vstack([M[l]['Q0'] for l in LIVE]); ALLI = np.concatenate([np.full(len(M[l]['Q0']), l) for l in LIVE]); ALLH = np.concatenate([np.asarray(M[l]['h'], float) for l in LIVE]); ALLT = cKDTree(ALLQ)
for li in LIVE:
    m = M[li]; n = len(m['Q0']); Lr, Rr = roadbed_kerbs(m['Q0'], m['nr0'])
    Ls, Rs = np.asarray(m['L'], float), np.asarray(m['R'], float); ws = Rs - Ls
    wr = Rr - Lr; rb_ok = ~m['dk'] & np.isfinite(wr) & (wr >= 2.5) & (wr <= 30) & ~(np.isfinite(ws) & (np.abs(wr - ws) > 4.0))   # (the city's edge, where it ends within reach and agrees with the scan's)
    for k in np.flatnonzero(~m['dk'] & np.isfinite(wr) & (wr >= 2.5) & (wr <= 30) & ~rb_ok & shapely.contains_xy(RB, m['Q0'][:, 0], m['Q0'][:, 1])):   # (or disagrees with the 2017 scan but holds no other road at about its level - the 2022 outline is the newer survey; the scan's kerbs can be construction, parked trucks)
        P_ = m['Q0'][k] + m['nr0'][k] * np.arange(Lr[k], Rr[k] + 0.01, 1.0)[:, None]; hit = {j for ix in ALLT.query_ball_point(P_, 1.5) for j in ix if ALLI[j] != li and abs(ALLH[j] - m['h'][k]) < 3.0}
        if not hit: rb_ok[k] = True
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
    W0 = np.full(n, np.nan); wm_ = Rm - Lm; fin_ = np.isfinite(wm_) & (wm_ >= 2.5) & (wm_ <= 30)
    for w_ in np.unique(m['wid']):   # (a way's width: its measurements away from junctions; a short way between junctions (a bridge span): all its own, by median)
        k = m['wid'] == w_
        if (k & ok).sum() >= 8: W0[k] = float(np.median(wm_[k & ok]))
        elif (k & fin_).sum() >= 5: W0[k] = float(np.median(wm_[k & fin_]))
    for w_ in np.unique(m['wid']):   # (none: the nearest measured way along the line - a street keeps its width across a short piece; else OSM's lanes)
        k = m['wid'] == w_
        if np.isfinite(W0[k]).all(): continue
        meas = np.flatnonzero(np.isfinite(W0))
        if len(meas): kk = np.flatnonzero(k); W0[k] = W0[meas[np.argmin(np.abs(meas[:, None] - kk[None, :]).min(1))]]
        else:
            tg = WT.get(int(w_), {}); lanes = float(str(tg.get('lanes', '1' if tg.get('oneway') == 'yes' else '2')).split(';')[0] or 1); W0[k] = lanes * 3.5 + (1.5 if m['cls'] in NOKERB or 'link' in m['cls'] else 0.5)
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
# cross-fall measured: at each sample the scan's surface across the ribbon at the road's own level, fitted as a slope (after
# the crown a two-way road has), smoothed along the road (~10 m), within 8%; unmeasured (too few points, a structure built
# after the scan): none beyond the crown. A deck warped across - two roads parting on one structure - is then one surface
for li in LIVE:
    m = M[li]; n = len(m['Q']); xs = np.zeros(n); wt = np.full(n, 1e-3); hh = np.asarray(m['h'], float)
    for k, ix in enumerate(GPT.query_ball_point(m['Q'], np.maximum(-m['Lw'], m['Rw']) + 0.5)):
        if len(ix) < 8: continue
        ix = np.asarray(ix); r = np.c_[GPX[ix], GPZ[ix]] - m['Q'][k]; al = r @ m['t'][k]; off = r @ m['nr'][k]
        sel = (np.abs(al) < 1.0) & (off > m['Lw'][k] + 0.3) & (off < m['Rw'][k] - 0.3)
        if sel.sum() < 8 or np.ptp(off[sel]) < 3.0: continue
        o, y = off[sel], GPY[ix][sel] - hh[k] - crown(li, off[sel]); y = y - np.median(y); lv = np.abs(y) < 0.8
        if lv.sum() < 8: continue
        A_ = np.c_[o[lv], np.ones(lv.sum())]; c_, *_ = np.linalg.lstsq(A_, y[lv], rcond=None); rr = y[lv] - A_ @ c_; kk = np.abs(rr) < max(0.05, 2.5 * np.median(np.abs(rr)))
        if kk.sum() >= 8: c_, *_ = np.linalg.lstsq(A_[kk], y[lv][kk], rcond=None)
        xs[k] = c_[0]; wt[k] = 1.0
    m['xs'] = np.clip(whit(xs, wt, 300.0), -0.08, 0.08) if n >= 3 else xs
REP['crossfall_measured_pct'] = round(100 * float(np.mean(np.concatenate([np.abs(M[li]['xs']) > 1e-4 for li in LIVE]))), 1)
LT = {li: cKDTree(M[li]['Q']) for li in LIVE}; PROF = {}; _ST = {}
def surf(li, P, deck=None, rng=None):
    """road li at points P: weight (1 inside its width, to 0 over FADE beyond, 0 past its ends; with deck=True/False only its
    samples on/off a deck count), height there (profile + crown), distance outside its kerbs"""
    m = M[li]; n = len(m['Q']); d_, s_ = LT[li].query(P); rel = P - m['Q'][s_]; off = (rel * m['nr'][s_]).sum(1); al = (rel * m['t'][s_]).sum(1)
    dout = np.maximum(0, np.maximum(m['Lw'][s_] - off, off - m['Rw'][s_])); u = np.clip(1 - dout / FADE, 0, 1); w = u * u * (3 - 2 * u)
    past = np.where(s_ == 0, -al, np.where(s_ == n - 1, al, 0.0)); w = w * (past < 0.5)
    if deck is not None: w = w * (m['dk'][s_] == deck)
    Pp = PROF.get(li, m['h'])
    if rng is not None or (deck is not None and (m['dk'] == deck).any() and not (m['dk'] == deck).all()):   # (its height from its own samples - at that level, in that stretch - only: a line chaining two levels, or looping over itself, mustn't take the other's)
        k_ = (li, None if deck is None else bool(deck), rng)
        if k_ not in _ST:
            ok_ = np.ones(n, bool) if deck is None else (m['dk'] == deck)
            if deck is not None: ok_ = ok_ | np.r_[ok_[1:], False] | np.r_[False, ok_[:-1]]   # (and the one sample across the hand-over: deck and ground meet at one height)
            if rng is not None: r_ = np.zeros(n, bool); r_[rng[0]:rng[1] + 1] = True; ok_ = ok_ & r_ if (ok_ & r_).any() else r_
            ix = np.flatnonzero(ok_); _ST[k_] = (cKDTree(m['Q'][ix]), ix)
        tr_, ix = _ST[k_]; s_ = ix[tr_.query(P)[1]]; rel = P - m['Q'][s_]; off = (rel * m['nr'][s_]).sum(1); al = (rel * m['t'][s_]).sum(1)
    al_ = np.where(s_ == 0, np.maximum(al, 0), np.where(s_ == n - 1, np.minimum(al, 0), al))
    oc = np.clip(off, m['Lw'][s_], m['Rw'][s_]); z = Pp[s_] + np.gradient(Pp)[s_] * al_ + crown(li, oc) + m['xs'][s_] * oc; return w, z, dout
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
def stretches(chunks):
    """(line, first sample, last sample) for each run of one line's touching pieces, and its outline"""
    out = {}
    for li in sorted({c[1] for c in chunks}):
        cs = sorted([c for c in chunks if c[1] == li], key=lambda c: c[2]); run = [cs[0]]
        for c in cs[1:] + [None]:
            if c is not None and c[2] <= run[-1][3] and not any(abs(M[li]['h'][(c[2] + c[3]) // 2] - M[li]['h'][(q[2] + q[3]) // 2]) > 1.0 and c[0].intersection(q[0]).area > 0.5 for q in run[:-2]): run.append(c); continue   # (a loop over itself: a new stretch)
            out[(li, run[0][2], run[-1][3])] = unary_union([q[0] for q in run]).buffer(0); run = [c]
    return out
def owners(lines, ribs, region):
    """who owns the road surface where ribbons overlap: the higher-ranked road (then the longer), its whole ribbon; the rest
    to the next. Returns [(index into lines, polygon)]: their outlines go into the triangulation, so where two roads at
    different heights touch, the face between them runs along a kerb line"""
    order = sorted(range(len(lines)), key=lambda i: (RANK.get(M[lines[i][0]]['cls'], 7), -len(M[lines[i][0]]['Q']), lines[i])); taken = shapely.Polygon(); out = []
    for i in order:
        r = ribs.get(lines[i])
        if r is None or r.is_empty: continue
        own = r.intersection(region).difference(taken).buffer(0); taken = unary_union([taken, r]).buffer(0)
        own = own.buffer(-0.25, join_style='mitre').buffer(0.25, join_style='mitre').intersection(own).buffer(0)   # (no strip < 0.5 m wide: an overlap's remnant, not a road's surface - the split below gives it to the roads around it)
        if not own.is_empty and own.area > 0.05: out.append((i, own))
    fill = region.difference(unary_union([p_ for _, p_ in out])).buffer(0) if out else shapely.Polygon()   # (the rest - junction corners, gaps the city's roadbed fills - split halfway between the roads around it)
    if len(out) > 1 and not fill.is_empty:   # (a strip < 0.6 m wide isn't split - halving it zigzags - but goes whole to the road it shares the most edge with)
        thick, gift = [], {}; ob = [p_.buffer(0.02) for _, p_ in out]; otr = shapely.STRtree(ob)
        for pc in shapely.get_parts(fill):
            if not pc.buffer(-0.3).is_empty: thick.append(pc); continue
            near = otr.query(pc, predicate='intersects')
            if not len(near): continue
            sh = [pc.boundary.intersection(ob[j]).length for j in near]; gift.setdefault(int(near[int(np.argmax(sh))]), []).append(pc)
        for j, v in gift.items(): out[j] = (out[j][0], unary_union([out[j][1]] + v).buffer(0))
        fill = unary_union(thick).buffer(0) if thick else shapely.Polygon()
    if len(out) > 1 and not fill.is_empty and fill.area > 0.05:
        pts, who = [], []
        for j, (i, p_) in enumerate(out):
            q = np.asarray(shapely.get_coordinates(shapely.segmentize(p_.boundary.intersection(fill.buffer(0.5)), 0.5)))
            if len(q): pts.append(q); who.append(np.full(len(q), j))
        if pts:
            Pp, Wh = np.vstack(pts), np.concatenate(who); Pp, ui = np.unique(Pp.round(3), axis=0, return_index=True); Wh = Wh[ui]
            if len(Pp) >= 3:
                cells = shapely.get_parts(shapely.voronoi_polygons(shapely.multipoints(Pp), extend_to=region.buffer(5), ordered=True))
                for j in range(len(out)):
                    add = unary_union(cells[Wh == j]).intersection(fill).buffer(0)
                    if not add.is_empty: out[j] = (out[j][0], unary_union([out[j][1], add]).buffer(0))
    out = [(i, G5(p_)) for i, p_ in out]   # (on the triangulation's 5 cm grid: a triangle's owner is tested against the very line it was built along)
    return [(i, p_) for i, p_ in out if not p_.is_empty]
def owner_lead(cen_, own):
    """each point's owner (by the polygon holding it; outside all: the nearest)"""
    ld = np.full(len(cen_), -1)
    for i, p_ in own: ld[(ld < 0) & shapely.contains_xy(p_, cen_[:, 0], cen_[:, 1])] = i
    if (ld < 0).any() and own:
        tr_ = shapely.STRtree([p_ for _, p_ in own]); ix = tr_.query_nearest(shapely.points(cen_[ld < 0]), all_matches=False)[1]; ld[ld < 0] = np.array([own[j][0] for j in ix])
    return ld
tick('heights')

# ---- 5. the ground's outlines: road ribbons (the at-grade parts), junction corners, gaps the city's roadbed fills; medians and
# sidewalks from the city's outlines (smoothed), at grade only
def ribbon(m, a, b, out=0.0):
    Q, nr = m['Q'][a:b + 1], m['nr'][a:b + 1]
    if len(Q) < 2: return None
    return shapely.make_valid(shapely.Polygon(np.r_[Q + nr * (m['Lw'][a:b + 1, None] - out), (Q + nr * (m['Rw'][a:b + 1, None] + out))[::-1]])).buffer(0)
GCH, DCH = [], []   # (poly, line, a, b) ground and deck pieces, 5 m each
for li in LIVE:
    m = M[li]; n = len(m['Q'])
    for a in range(0, n - 1, 5):
        b = min(a + 5, n - 1); p = ribbon(m, a, b)
        if p is None or p.is_empty: continue
        (DCH if m['dk'][a:b + 1].mean() > 0.5 else GCH).append((p, li, a, b))
if GCH:   # (the ground is one height field: where two ground pieces overlap more than 2.5 m apart - a helical ramp over its own start, built after the scan - the higher is a deck)
    _gt = shapely.STRtree([c[0] for c in GCH]); _hm = [float(M[c[1]]['h'][(c[2] + c[3]) // 2]) for c in GCH]; up_ = set()
    for i, c in enumerate(GCH):
        for j in _gt.query(c[0], predicate='intersects'):
            if j > i and abs(_hm[i] - _hm[j]) > 2.5 and c[0].intersection(GCH[j][0]).area > 1.0: up_.add(i if _hm[i] > _hm[j] else int(j))
    for i in sorted(up_): p_, li_, a_, b_ = GCH[i]; M[li_]['dk'][a_:b_ + 1] = True; DCH.append(GCH[i])
    GCH = [c for i, c in enumerate(GCH) if i not in up_]; REP['ground_overlaps_raised'] = len(up_)
for li in LIVE:   # (the deck flag follows the pieces: a ground part ends exactly where its deck begins, both at that cross-section's heights)
    m = M[li]; n = len(m['Q']); dk2 = m['dk'].copy()
    for a in range(0, n - 1, 5): b = min(a + 5, n - 1); dk2[a:b + 1] = m['dk'][a:b + 1].mean() > 0.5
    m['dk'] = dk2
_ST.clear()
ROAD = shapely.unary_union([c[0] for c in GCH], grid_size=0.01).buffer(0)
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
_dfp = unary_union([c[0] for c in DCH]).buffer(1.0) if DCH else shapely.Polygon()
corners = RB.intersection(ROAD.buffer(6.0, join_style='mitre')).difference(ROAD).difference(_dfp)
corners = corners.buffer(0)   # (the city's roadbed within 6 m past the ribbons - the outside of a bend, a corner the ribbons cut, the surveyed kerb where a ribbon falls short - is road: added below, where it's at ground level)
ROAD = shapely.unary_union([ROAD] + fil + [gaps], grid_size=0.01).buffer(0)   # (on a 1 cm grid: GEOS's plain union of many pieces can drop a hole - a whole block enclosed by roads came out road)
ROAD = ROAD.buffer(0.3, join_style='mitre').buffer(-0.3, join_style='mitre').intersection(BOX).buffer(0)   # (a slot < 0.6 m between road pieces is a crack, never a feature)
def smooth(g, r): return g.buffer(-r, join_style='round').buffer(2 * r, join_style='round').buffer(-r, join_style='round') if not g.is_empty else g
def at_grade(q):
    """a city outline at grade: the scan's surface inside it (most of its points: ground, unclassified or deck) at the DEM;
    on a deck most points are the deck's, well above it (a few ground points seen under an edge don't count)"""
    b = q.bounds; k = (GPX >= b[0]) & (GPX <= b[2]) & (GPZ >= b[1]) & (GPZ <= b[3])
    if k.sum() < 3: return True
    ins = shapely.contains_xy(q, GPX[k], GPZ[k])
    if ins.sum() < 3: return True
    up = GPY[k][ins] - dem_at(np.c_[GPX[k][ins], GPZ[k][ins]]); return float(np.mean(up < 1.5)) > 0.5
if not corners.is_empty:   # (the city's roadbed has no levels: a piece of it is the ground road's only where the scan's surface there is at the ground and the road beside it is too - tested in 10 m cells)
    _gl = [li for li in LIVE if (~M[li]['dk']).any()]; _cx0, _cz0, _cx1, _cz1 = corners.bounds; _add = []
    for gx in np.arange(_cx0, _cx1, 10.0):
        for gz in np.arange(_cz0, _cz1, 10.0):
            for q in shapely.get_parts(corners.intersection(shapely.box(gx, gz, gx + 10, gz + 10))):
                if q.geom_type != 'Polygon' or q.area < 0.05: continue
                c_ = np.array(q.representative_point().coords)
                if at_grade(q) and abs(float(blend_z(c_, _gl, False)[0]) - float(dem_at(c_)[0])) < 1.0: _add.append(q)
    if _add: ROAD = shapely.unary_union([ROAD] + _add, grid_size=0.01).buffer(0.3, join_style='mitre').buffer(-0.3, join_style='mitre').intersection(BOX).buffer(0); REP['roadbed_corners_m2'] = round(sum(q.area for q in _add))
DECKFP = unary_union([c[0] for c in DCH]).buffer(0) if DCH else shapely.Polygon()
if DCH:   # (no earth between a deck and a ground road beside it at about its level (< 2 m apart, < 1.5 m between them): the ground road runs to the deck's edge - a barrier stands there, the deck's face down to the road)
    _gl2 = [li for li in LIVE if (~M[li]['dk']).any()]; _dl2 = [li for li in LIVE if M[li]['dk'].any()]
    _dg = shapely.unary_union([ROAD, DECKFP], grid_size=0.01).buffer(1.0, join_style='mitre').buffer(-1.0, join_style='mitre').difference(ROAD).difference(DECKFP).difference(MD.buffer(0.1)).difference(SW).intersection(RB.buffer(0.5)).buffer(0); _dga = []   # (on the city's roadbed: not over its medians or sidewalks)
    _dgp = [q for q in shapely.get_parts(_dg) if q.area >= 0.05 and q.distance(ROAD) < 0.05 and q.distance(DECKFP) < 0.05]
    for q0 in _dgp:   # (judged in 10 m cells: a long strip runs past different roads)
        if q0.is_empty: continue
        bx0, bz0, bx1, bz1 = q0.bounds
        for gx in np.arange(bx0, bx1, 10.0):
            for gz in np.arange(bz0, bz1, 10.0):
                for q in shapely.get_parts(q0.intersection(shapely.box(gx, gz, gx + 10, gz + 10))):
                    if q.geom_type != 'Polygon' or q.area < 0.02: continue
                    c_ = np.array(q.representative_point().coords); zg_ = float(blend_z(c_, _gl2, False)[0])
                    near_ = [l for l in _dl2 if surf(l, c_, True)[2][0] < 2.0]
                    if near_ and min(abs(zg_ - surf(l, c_, True)[1][0]) for l in near_) < 1.5: _dga.append(q)
    if _dga: ROAD = shapely.unary_union([ROAD] + _dga, grid_size=0.01).buffer(0); REP['deck_ground_gap_m2'] = round(sum(q.area for q in _dga))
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
def median_along(q, lines):
    """does a road among these run along this median piece (a kerb within 1.5 m, its direction within ~45 deg of the piece's long axis)?
    a piece with no clear long axis passes"""
    r = np.asarray(q.minimum_rotated_rectangle.exterior.coords)[:4]; e = np.diff(np.r_[r, r[:1]], axis=0); ln = np.hypot(*e.T); i = int(np.argmax(ln))
    if ln[i] < 1.5 * np.min(ln) or ln[i] < 4.0: return True
    ax = e[i] / ln[i]; zone = q.buffer(1.5)
    for li in lines:   # (its kerbs border the median: a kerb line within 1.5 m of it, running along it; or its centre line runs in it - a two-way road drawn as one line down its median)
        m = M[li]
        for sd in ('Lw', 'Rw', None):
            if sd is None:   # (or the median lies within the road's width, +1.5 m: a median between two of its lanes, its kerbs measured beyond it)
                P_ = np.array([q.representative_point().coords[0], q.centroid.coords[0]]); d_, s_ = LT[li].query(P_)
                off = ((P_ - m['Q'][s_]) * m['nr'][s_]).sum(1); al = ((P_ - m['Q'][s_]) * m['t'][s_]).sum(1)
                if ((off > m['Lw'][s_] - 1.5) & (off < m['Rw'][s_] + 1.5) & (np.abs(al) < 2.0) & (np.abs(m['t'][s_] @ ax) > 0.7)).any(): return True
                continue
            K = m['Q'] + m['nr'] * m[sd][:, None]; k = shapely.contains_xy(zone, K[:, 0], K[:, 1])
            if k.any() and (np.abs(m['t'][k] @ ax) > 0.7).any(): return True
    return False
_keep = []   # (a median belongs to the roads running along it: one crossing a street - the expressway's median drawn across the streets bridging its trench - is the level below's, or nobody's)
for q, d_ in zip(_pc, _isd):
    if median_along(q, DLs if d_ else GLs): _keep.append((q, d_))
    elif median_along(q, GLs if d_ else DLs): _keep.append((q, not d_))
REP['medians_dropped_crossing'] = len(_pc) - len(_keep); _pc, _isd = [q for q, _ in _keep], [d_ for _, d_ in _keep]
_CT = {lv: (shapely.STRtree([c[0] for c in ch]), ch) for lv, ch in ((False, GCH), (True, DCH)) if ch}; _pc2, _isd2 = [], []
for q, d_ in zip(_pc, _isd):   # (a median never lies across a road on its own level: where one crosses it - a street over the expressway's median drawn through it - it's cut out; a bridge passing over leaves it)
    r = np.asarray(q.minimum_rotated_rectangle.exterior.coords)[:4]; e = np.diff(np.r_[r, r[:1]], axis=0); ln = np.hypot(*e.T); ax = e[int(np.argmax(ln))] / max(ln.max(), 1e-9)
    tr_, ch = _CT.get(d_, (None, []))
    cut = [ch[j][0] for j in (tr_.query(q, predicate='intersects') if tr_ is not None else []) if abs(float(M[ch[j][1]]['t'][(ch[j][2] + ch[j][3]) // 2] @ ax)) < 0.5]
    q2 = q.difference(unary_union(cut)).buffer(0) if cut else q
    for p_ in shapely.get_parts(q2):
        if p_.geom_type == 'Polygon' and p_.area > 2.0 and p_.area / max(p_.length, 1e-6) > 0.25: _pc2.append(p_); _isd2.append(d_)
    if cut:   # (the part cut out: the other level's, if a road there runs along it - the expressway's median through the covered stretch under the avenue)
        for p_ in shapely.get_parts(q.intersection(unary_union(cut)).buffer(0)):
            if p_.geom_type == 'Polygon' and p_.area > 2.0 and median_along(p_, GLs if d_ else DLs): _pc2.append(p_); _isd2.append(not d_)
_pc, _isd = _pc2, _isd2
DMED = unary_union([q for q, d_ in zip(_pc, _isd) if d_]).buffer(0) if any(_isd) else shapely.Polygon()
MED = unary_union([q.intersection(ROAD.buffer(1.5)) for q, d_ in zip(_pc, _isd) if not d_]).buffer(0) if _pc and not all(_isd) else shapely.Polygon()
DBAND = unary_union([ribbon(M[li], a, b, 6.0) for _, li, a, b in DCH]).buffer(0) if DCH else shapely.Polygon()   # (beside a deck: sideways from it, never past its ends)
DSIDE = on_deck(smooth(SW, 0.5), DBAND).difference(DECKFP).difference(DMED).buffer(0)
DEXT = shapely.Polygon()   # (a deck wider than its roads - a bridge carrying a junction: the city's roadbed and sidewalks beside it, where the scan's surface is at the deck's height over real clearance (> 2.5 m above the DEM), are the deck's - its outline the city's)
if DCH:
    _cd = unary_union([RB, SW]).intersection(DECKFP.buffer(20.0)).difference(DECKFP).difference(ROAD).intersection(BOX).buffer(0); _ok = []   # (never over a ground road)
    if not _cd.is_empty:   # (beside each 5 m deck piece - sideways, never past its ends - the city's roadbed and sidewalk there, kept where most of it passes: edges are the city's lines and the deck pieces' cross-sections)
        for p_, li_, a_, b_ in DCH:
            bd = ribbon(M[li_], a_, b_, 15.0)
            if bd is None: continue
            for q in shapely.get_parts(bd.difference(p_).intersection(_cd)):
                if q.geom_type != 'Polygon' or q.area < 0.5: continue
                x0_, z0_, x1_, z1_ = q.bounds; gx, gz = np.meshgrid(np.arange(x0_ + 0.5, x1_, 1.0), np.arange(z0_ + 0.5, z1_, 1.0)); G_ = np.c_[gx.ravel(), gz.ravel()]; G_ = G_[shapely.contains_xy(q, G_[:, 0], G_[:, 1])]
                if not len(G_): G_ = np.array(q.representative_point().coords)
                sm = np.array([np.median(GPY[ix]) if len(ix) >= 3 else np.nan for ix in GPT.query_ball_point(G_, 1.0)]); zk = surf(li_, G_, True, rng=(a_, b_))[1]
                ps_ = np.isfinite(sm) & (np.abs(sm - zk) < 0.6) & (zk - dem_at(G_) > 2.5); fr_ = float(np.mean(ps_))
                if fr_ >= 0.6: _ok.append(q)
                elif fr_ >= 0.1 and len(G_) > 1:   # (a piece straddling the trench's edge: its part over the trench, to the wall)
                    _ok.append(shapely.MultiPoint(G_[ps_]).convex_hull.buffer(0.5, join_style='mitre').intersection(q).buffer(0))   # (straight: the passing cells' hull - a trench wall is straight)
    if _ok:
        _u = unary_union(_ok).buffer(0.05).buffer(-0.05); _u = unary_union([q for q in shapely.get_parts(_u) if q.distance(DECKFP) < 0.1]) if not _u.is_empty else _u
        if not _u.is_empty:
            DEXT = _u.intersection(RB).difference(SW).buffer(0); DSIDE = unary_union([DSIDE, _u.intersection(SW)]).buffer(0); REP['deck_extended_m2'] = round(_u.area)
ROAD = ROAD.difference(MED).buffer(0)
def _clear(c):   # (a deck piece's clearance: over the bare earth, or over the ground road beside it where there is one within 15 m - whichever is higher)
    q = np.array(c[0].representative_point().coords); hm = float(M[c[1]]['h'][(c[2] + c[3]) // 2]); zg = float(dem_at(q)[0])
    if not ROAD.is_empty and ROAD.distance(c[0]) < 15.0: zg = max(zg, float(blend_z(q, GLs, False)[0]))
    return hm - zg
DLOW = unary_union([c[0] for c in DCH if _clear(c) < 2.5]).buffer(0) if DCH else shapely.Polygon()   # (a deck < 2.5 m over the ground: nothing of the ground's under it - no clearance)
DLOWS = unary_union([ribbon(M[c[1]], c[2], c[3], 0.6) for c in DCH if _clear(c) < 2.5]).buffer(0) if DCH else shapely.Polygon()   # (for sidewalks: 0.6 m wider sideways - the deck's outline is closed over small gaps)
SIDE = smooth(SW.intersection(ROAD.buffer(15.0)), 0.5).difference(ROAD).difference(MED).difference(DSIDE.buffer(0.05)).difference(DLOWS).buffer(0).intersection(BOX)
SIDE = unary_union([q for q in getattr(SIDE, 'geoms', [SIDE]) if q.area > 2.0]) if not SIDE.is_empty else SIDE
if DCH and not SIDE.is_empty:   # (a sidewalk under a deck at about its own height - the road beside it is the deck's own ground part - clashes with it: gone; one at a street far below stays)
    _cand = SIDE.intersection(DECKFP.buffer(0.6)); _rm = []; _rb = ROAD.boundary
    for q0 in shapely.get_parts(_cand):
        if q0.is_empty: continue
        bx0, bz0, bx1, bz1 = q0.bounds
        for gx in np.arange(bx0, bx1, 5.0):
            for gz in np.arange(bz0, bz1, 5.0):
                for q in shapely.get_parts(q0.intersection(shapely.box(gx, gz, gx + 5, gz + 5))):
                    if q.geom_type != 'Polygon' or q.area < 0.02: continue
                    c_ = np.array(q.representative_point().coords); kp = np.array(shapely.line_interpolate_point(_rb, shapely.line_locate_point(_rb, shapely.Point(*c_[0]))).coords)
                    if float(blend_z(c_, DLs, True)[0]) - float(blend_z(kp, GLs, False)[0]) < 2.5: _rm.append(q)
    if _rm: SIDE = SIDE.difference(unary_union(_rm).buffer(0.01)).buffer(0); REP['sidewalk_under_deck_m2'] = round(sum(q.area for q in _rm), 1)
if not SIDE.is_empty:   # (no earth between a road and its sidewalk: a gap under 2 m between them is sidewalk, the kerb at the road's edge)
    _rs = unary_union([ROAD, SIDE, DECKFP, DSIDE]).buffer(1.0, join_style='mitre').buffer(-1.0, join_style='mitre').difference(ROAD).difference(SIDE).difference(DECKFP).difference(MED).difference(DLOW).difference(DSIDE.buffer(0.05)).buffer(0)
    _rs = unary_union([q for q in shapely.get_parts(_rs) if q.distance(SIDE) < 0.05 and min(q.distance(ROAD), q.distance(DECKFP), q.distance(DSIDE) if not DSIDE.is_empty else 1e9) < 0.05 and abs(float(blend_z(np.array(q.representative_point().coords), GLs, False)[0]) - float(dem_at(np.array(q.representative_point().coords))[0])) < 1.0]) if not _rs.is_empty else _rs   # (only where the road there is at the ground: not between a street's sidewalk and a road on its embankment above)
    SIDE = unary_union([SIDE, _rs]).intersection(BOX).buffer(0) if not _rs.is_empty else SIDE
REP['ground_m2'] = {'road': round(ROAD.area), 'median': round(MED.area), 'sidewalk': round(SIDE.area)}; tick('outlines')

# ---- 6. triangulation: one constrained triangulation (Triangle, in a child process; GEOS's as the fallback) of a region's
# noded outlines; triangles classed by where their middles are
def G5(g): return shapely.set_precision(g, 0.05) if not g.is_empty else g   # (outlines on the triangulation's 5 cm grid: what a triangle is tested against is what it was built along)
def face_points(lw, cen):
    """one point per triangle to classify it by: the representative point of the face (of the noded outlines) holding it -
    every triangle of a face gets the same answer, so a strip between two near lines is one thing, never a zigzag"""
    F = shapely.get_parts(shapely.polygonize(shapely.get_parts(lw)))
    if not len(F): return cen
    R = np.array([q.representative_point().coords[0] for q in F]); pi, fi = shapely.STRtree(F).query(shapely.points(cen), predicate='within'); out = cen.copy(); out[pi] = R[fi]; return out
def triangulate(region, lines_, area):
    lw = shapely.unary_union([shapely.segmentize(region.boundary, 2.0)] + [shapely.segmentize(g, 2.0) for g in lines_ if not g.is_empty], grid_size=0.05)   # (noded on a 5 cm grid - snap-rounding: no near-coincident crossings for Triangle to choke on)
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
        return Xv, inv.reshape(-1, 3), lw
    Xv, Tv = res
    if not np.isfinite(Xv).all(): print('  NONFINITE', (~np.isfinite(Xv)).any(1).sum(), len(Pv), flush=True)
    cen = Xv[Tv].mean(1); keep = shapely.contains_xy(G5(region), cen[:, 0], cen[:, 1]); return Xv, Tv[keep], lw
VS, TS, CL, LY, WALL, PWALL = [], [], [], [], [], []
def emit(X, Tt, grp_of, cls_of, z_of, layer, wall_ok, follow=None, weld=lambda g1, g2: 0.15, follow_cap=None, max_wall=None, follow_drop=None):
    """vertices split per group where groups meet (kerbs; two unjoined roads at different heights), z per (vertex, group) from
    z_of(group) (an array over X); a vertical face where a split's two copies differ by > 2 cm and wall_ok(g1, g2)"""
    FG = () if follow is None else (tuple(follow) if isinstance(follow, (tuple, list)) else (follow,)); fcap = follow_cap if isinstance(follow_cap, dict) else {g: follow_cap for g in FG}
    base = sum(len(v) for v in VS); key = {}; Vn = []; zc = {g: z_of(g) for g in np.unique(grp_of)}
    for tri, g in zip(Tt, grp_of):
        for v in tri:
            if (v, g) not in key: key[(v, g)] = len(Vn); Vn.append((X[v, 0], X[v, 1], zc[g][v]))
    cp, dlt = {}, {}   # (one owner's copy and another's of a vertex within 15 cm - 50 cm for roads joined at a junction - welded: one surface, a crease at most; further apart: a face between them)
    gi_ = {}
    for (v, g), i in key.items():
        gi_[i] = g
        if g not in FG: cp.setdefault((v, g // 100000), []).append(i)
    for ids in cp.values():
        if len(ids) < 2: continue
        ids = sorted(ids, key=lambda i: Vn[i][2]); run = [ids[0]]
        for i in ids[1:] + [None]:
            if i is not None and Vn[i][2] - Vn[run[0]][2] < min(weld(gi_[r], gi_[i]) for r in run): run.append(i); continue
            if len(run) > 1:
                zm = float(np.mean([Vn[r][2] for r in run]))
                for r in run: dlt[r] = zm - Vn[r][2]; Vn[r] = (Vn[r][0], Vn[r][1], zm)
            run = [i]
    gv_ = {}   # (and eased: each owner's surface takes the weld's change, fading over 2 m from the seam - no sliver carrying it)
    for (v, g), i in key.items():
        if g not in FG: gv_.setdefault(g, []).append((v, i))
    for g, vi in gv_.items():
        wi = [(v, i) for v, i in vi if i in dlt]
        if not wi: continue
        tr_ = cKDTree(X[[v for v, _ in wi]]); dw = np.array([dlt[i] for _, i in wi]); rest = [(v, i) for v, i in vi if i not in dlt]
        if not rest: continue
        d_, j_ = tr_.query(X[[v for v, _ in rest]], k=min(3, len(wi)), distance_upper_bound=2.0)
        d_, j_ = d_.reshape(len(rest), -1), j_.reshape(len(rest), -1)
        for (v, i), dd, jj in zip(rest, d_, j_):
            ok = np.isfinite(dd)
            if not ok.any(): continue
            w_ = 1.0 / (dd[ok] + 0.05); u = 1.0 - dd[ok].min() / 2.0; Vn[i] = (Vn[i][0], Vn[i][1], Vn[i][2] + float((w_ * dw[jj[ok]]).sum() / w_.sum()) * u * u * (3 - 2 * u))
    if FG:   # (the terrain meets a road, sidewalk or median edge at its height - the highest where several meet - never its own)
        oth = {}
        for (v, g), i in key.items():
            if g not in FG: oth[v] = max(oth.get(v, -1e9), Vn[i][2])
        for v, zz in oth.items():
            for fg in FG:
                if (v, fg) in key:
                    i = key[(v, fg)]; z_ = zz if fcap[fg] is None else min(zz, fcap[fg][v])   # (never above a deck over it)
                    if follow_drop is not None and z_ > follow_drop[v] + 1.0: z_ = follow_drop[v]   # (nor up a road crossing over a gap between decks - the road's side drops to it)
                    Vn[i] = (Vn[i][0], Vn[i][1], z_)
    Tn = np.array([[key[(v, g)] + base for v in tri] for tri, g in zip(Tt, grp_of)]); VS.append(np.array(Vn)); TS.append(Tn); CL.append(np.asarray(cls_of)); LY.append(np.full(len(Tt), layer))
    E = {}
    for tri, g in zip(Tt, grp_of):
        for a_, b_ in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])): E.setdefault((min(a_, b_), max(a_, b_)), set()).add(int(g))
    Va = np.array(Vn); REP['walls_by'] = REP.get('walls_by', {})
    for (a_, b_), gs in E.items():
        gs = sorted(gs)
        if len(gs) != 2: continue
        ft = (gs[0] in FG) != (gs[1] in FG)   # (terrain held below a road over it - a deck's footprint, a gap between decks: the road's side down to it)
        if not ft and not wall_ok(gs[0], gs[1]): continue
        pa, pb, qa, qb = key[(a_, gs[0])], key[(a_, gs[1])], key[(b_, gs[0])], key[(b_, gs[1])]
        if ft:
            if min(abs(Va[pa, 2] - Va[pb, 2]), abs(Va[qa, 2] - Va[qb, 2])) > 1.0: PWALL.append([Va[pa], Va[qa], Va[qb]]); PWALL.append([Va[pa], Va[qb], Va[pb]])
            continue
        if max(abs(Va[pa, 2] - Va[pb, 2]), abs(Va[qa, 2] - Va[qb, 2])) < 0.02: continue
        if max_wall is not None and max(abs(Va[pa, 2] - Va[pb, 2]), abs(Va[qa, 2] - Va[qb, 2])) > max_wall: continue   # (no curtain: an edge in the air)
        WALL.append([Va[pa], Va[qa], Va[qb]]); WALL.append([Va[pa], Va[qb], Va[pb]])

# the ground: road 1, sidewalk 2, median 3, terrain 4. Heights: road from the at-grade roads; median +0.15 over it; sidewalk
# the nearest road edge +0.15, rising 1.5% away; terrain the DEM, but where it meets a road or a sidewalk it takes theirs (one
# surface: the terrain slopes from the road's edge to the DEM). Kerb faces between road, sidewalk and median
GL = [li for li in LIVE if (~M[li]['dk']).any()]
tick('ground owners start'); RIB_G = stretches(GCH); KG = sorted(RIB_G); OWN_G = owners(KG, RIB_G, ROAD)
tick('ground owners'); ROAD, MED, SIDE = G5(ROAD), G5(MED), G5(SIDE)
BS = np.asarray(shapely.get_coordinates(shapely.segmentize(ROAD.boundary, 1.0)))[:, :2]; zb = blend_z(BS, GL, False); bl = lead_of(BS, GL, False)
X, Tg, LWg = triangulate(BOX, [ROAD.boundary, MED.boundary, SIDE.boundary] + [p_.boundary for _, p_ in OWN_G], 12)
cen0 = X[Tg].mean(1); cen = face_points(LWg, cen0); cls_g = np.full(len(Tg), 4)
cls_g[shapely.contains_xy(SIDE, cen[:, 0], cen[:, 1])] = 2; cls_g[shapely.contains_xy(ROAD, cen[:, 0], cen[:, 1])] = 1; cls_g[shapely.contains_xy(MED, cen[:, 0], cen[:, 1])] = 3
tick('ground triangulated')
# road and median triangles take their heights from the road holding their middle (and the roads agreeing with it there):
# where two unjoined roads at different heights touch (a ramp on its embankment beside a street) their shared vertices split
# and a wall stands between them; joined roads at one level compute the same blend, so a junction stays one surface
lead_t = np.zeros(len(Tg), int); rm_ = np.isin(cls_g, (1, 3)); lead_t[rm_] = owner_lead(cen[rm_], OWN_G)
grp = np.where(rm_, cls_g * 100000 + lead_t, cls_g * 100000)
inc = {c: np.zeros(len(X), bool) for c in (1, 2, 3, 4)}
for c in (1, 2, 3, 4): inc[c][np.unique(Tg[cls_g == c])] = True
zr = np.full(len(X), np.nan); need = inc[1] | inc[3] | inc[2]; zr[need] = blend_z(X[need], GL, False)   # (each vertex's own lead: for sidewalks and terrain)
zs = np.full(len(X), np.nan)
if inc[2].any():
    # sidewalks are owned like roads: each sidewalk triangle belongs to one road - the nearest road edge at about its ground
    # (within 0.8 m of the DEM there), else the nearest - and takes that road's kerb (+0.15, rising 1.5% away); where two
    # owners at different heights meet (a street beside a road in a cut) a wall stands between them, never a slope
    BT = cKDTree(BS); BTL = {o: (cKDTree(BS[bl == o]), zb[bl == o]) for o in np.unique(bl)}
    s2 = np.flatnonzero(cls_g == 2); c2 = cen0[s2]; g2 = dem_at(c2)
    _ud = shapely.contains_xy(DECKFP.buffer(0.5), c2[:, 0], c2[:, 1]) if DCH else np.zeros(len(c2), bool); g3 = np.full(len(c2), np.nan)
    for r_, ix in enumerate(GPT.query_ball_point(c2, 1.0)):   # (the sidewalk's own level: first a kerb at the scan's surface there - the DEM is the street below at an abutment - except under a deck, where the scan sees the deck; then one at the DEM)
        if len(ix) >= 3 and not _ud[r_]: g3[r_] = float(np.median(GPY[ix]))
    dq, iq = BT.query(c2, k=24, distance_upper_bound=15.0); own = np.full(len(s2), -1)
    for r in range(len(s2)):
        if not np.isfinite(dq[r, 0]): continue
        own[r] = bl[iq[r, 0]]; hit_ = False
        for gl_ in ((g3[r], g2[r]) if np.isfinite(g3[r]) else (g2[r],)):
            for d_, i_ in zip(dq[r], iq[r]):
                if not np.isfinite(d_): break
                if abs(zb[i_] - gl_) < 0.8: own[r] = bl[i_]; hit_ = True; break
            if hit_: break
    own[own < 0] = bl[BT.query(c2[own < 0])[1]] if (own < 0).any() else own[own < 0]
    grp[s2] = 200000 + own
    vs2 = np.flatnonzero(inc[2]); d_, i_ = BT.query(X[vs2]); zs[vs2] = zb[i_] + 0.15 + 0.015 * np.minimum(d_, 12.0)   # (for the terrain meeting a sidewalk: the nearest kerb)
zd = dem_at(X)
if DCH:   # (terrain never above a deck it lies under or beside: within 2 m of a deck it stays 15 cm below it)
    nd = shapely.contains_xy(DECKFP.buffer(2.0), X[:, 0], X[:, 1]) & ~inc[1] & ~inc[2] & ~inc[3]
    if nd.any():
        DL = [li for li in LIVE if M[li]['dk'].any()]; zdk_ = blend_z(X[nd], DL, True)
        gap = shapely.contains_xy(DECKFP.buffer(6.0).buffer(-6.0), X[nd, 0], X[nd, 1])   # (a gap under 12 m between decks - carriageways in a cut, a gore: the decks' level, as under them)
        low = gap | (zd[nd] - zdk_ < 1.0)   # (beside a deck: only terrain poking just above it is lowered; ground standing higher meets it with a wall - a cut, a portal - never a fin)
        zd[nd] = np.where(low, np.minimum(zd[nd], zdk_ - 0.15), zd[nd]); REP['terrain_lowered_under_decks'] = int((low & (zd[nd] == zdk_ - 0.15)).sum())
    GP_ = shapely.contains_xy(DECKFP.buffer(6.0).buffer(-6.0).difference(DECKFP), X[:, 0], X[:, 1]); ZGAP = np.full(len(X), np.inf)   # (every vertex in a gap between decks, a road's edge too)
    if GP_.any(): ZGAP[GP_] = blend_z(X[GP_], [li for li in LIVE if M[li]['dk'].any()], True) - 0.15
    ge_ = GP_ & ~inc[1] & ~inc[2] & ~inc[3]; zd[ge_] = np.minimum(zd[ge_], ZGAP[ge_])   # (the terrain across the whole gap, not only its edges)
    UND = shapely.contains_xy(G5(DECKFP).buffer(-0.05), X[:, 0], X[:, 1]); ZUND = np.full(len(X), np.inf)   # (and under a deck, even where it meets a road or sidewalk hidden there)
    if UND.any(): ZUND[UND] = blend_z(X[UND], [li for li in LIVE if M[li]['dk'].any()], True) - 0.15
    UNDE = shapely.contains_xy(G5(DECKFP).buffer(0.05), X[:, 0], X[:, 1]); ZUNDE = np.full(len(X), np.inf)   # (earth over a deck's footprint: below the deck at every vertex, its edge too - its own copy there; the
    if UNDE.any(): ZUNDE[UNDE] = blend_z(X[UNDE], [li for li in LIVE if M[li]['dk'].any()], True) - 0.15   #  terrain outside keeps its height, and a portal wall joins them - never a fin leaning over the deck)
    UT = (cls_g == 4) & shapely.contains_xy(G5(DECKFP), cen[:, 0], cen[:, 1]); grp[UT] = 400001
else: ZUND = ZUNDE = ZGAP = np.full(len(X), np.inf)
def z_ground(g):
    c, ld = g // 100000, g % 100000
    if c in (1, 3):
        z = np.full(len(X), np.nan); vs = np.unique(Tg[grp == g]); z[vs] = surf(KG[ld][0], X[vs], False, rng=KG[ld][1:])[1] + (0.15 if c == 3 else 0.0); return z
    if c == 2:
        z = np.full(len(X), np.nan); vs = np.unique(Tg[grp == g]); tr_, zk_ = BTL[ld]; kq = min(8, len(zk_)); d_, i_ = tr_.query(X[vs], k=kq); d_, i_ = d_.reshape(len(vs), kq), i_.reshape(len(vs), kq)
        w_ = np.exp(-((d_ - d_[:, :1]) / 0.75) ** 2); z[vs] = (w_ * zk_[i_]).sum(1) / w_.sum(1) + 0.15 + 0.015 * np.minimum(d_[:, 0], 12.0); return z   # (the kerb heights near it blended - the nearest kerb point jumps between edges)
    return np.minimum(np.where(inc[1], zr, np.where(inc[2], zs, np.where(inc[3], zr + 0.15, zd))), ZUNDE if g == 400001 else ZUND)
if os.environ.get('NET_DBGT'):
    _p = np.array([list(map(float, os.environ['NET_DBGT'].split(',')))])
    for t in np.flatnonzero(shapely.contains_xy(shapely.polygons(X[Tg]), _p[0, 0], _p[0, 1])):
        g = grp[t]; zz = z_ground(g)[Tg[t]]; print('  DBGT tri', t, 'cls', cls_g[t], 'group', g, 'owner', KG[g % 100000] if g // 100000 in (1, 3) else None, 'z', np.round(zz, 2), 'xy', np.round(X[Tg[t]], 2).tolist(), flush=True)
GRP0 = grp.copy(); emit(X, Tg, grp, cls_g, z_ground, 0, lambda g1, g2: g1 // 100000 in (1, 2, 3) and g2 // 100000 in (1, 2, 3), follow=(400000, 400001), follow_cap={400000: ZUND, 400001: ZUNDE}, follow_drop=ZGAP, weld=lambda g1, g2: 0.5 if (g1 // 100000 in (1, 3) and g2 // 100000 in (1, 3) and lines_joined(KG[g1 % 100000][0], KG[g2 % 100000][0])) or (g1 // 100000 == 2 and g2 // 100000 == 2 and lines_joined(GL[g1 % 100000], GL[g2 % 100000])) else 0.15); tick('ground')

# ---- 7. decks: the deck parts' 5 m pieces join where they touch at about one height (and are one road, or joined roads):
# each structure one surface, its heights from its own roads' deck parts
par = list(range(len(DCH)))
def find(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
if DCH:
    DT = shapely.STRtree([c[0] for c in DCH]); hmid = [float(M[c[1]]['h'][(c[2] + c[3]) // 2]) for c in DCH]
    cand, BAN = [], {i: set() for i in range(len(DCH))}
    for i, (p, li, a, b) in enumerate(DCH):
        for j in DT.query(p.buffer(1.0), predicate='intersects'):   # (within 1 m: a gap that narrow between two decks at one height is never a real one)
            if j <= i: continue
            lj = DCH[j][1]
            if (abs(hmid[i] - hmid[j]) > 1.0 and p.intersection(DCH[j][0]).area > 0.5): BAN[i].add(j); BAN[j].add(i); continue   # (stacked: never one surface)
            if abs(hmid[i] - hmid[j]) > 0.6: continue
            if li == lj and abs(a - DCH[j][2]) <= 5: cand.append((0, i, j))   # (one road's next piece)
            elif li != lj: cand.append((1 if any(connected(w1, w2) for w1 in np.unique(M[li]['wid'][a:b + 1]) for w2 in np.unique(M[lj]['wid'][DCH[j][2]:DCH[j][3] + 1])) else 2, i, j))   # (joined roads; then any other road's piece touching it at about its height - side by side they're one deck)
    MEM = {i: {i} for i in range(len(DCH))}; BR = {i: set(BAN[i]) for i in range(len(DCH))}
    for _, i, j in sorted(cand):   # (a structure is one height field: a join that would put two stacked pieces in one is refused)
        ri, rj = find(i), find(j)
        if ri == rj or BR[ri] & MEM[rj]: continue
        par[ri] = rj; MEM[rj] |= MEM.pop(ri); BR[rj] |= BR.pop(ri)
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
                if not o['dk'][kj] or kj in (0, len(o['Q']) - 1) or abs(float(m['t'][k] @ o['t'][kj])) < 0.8 or abs(m['h'][k] - o['h'][kj]) > 1.5: continue   # (any two decks side by side, about level)
                sd = np.sign(float((o['Q'][kj] - m['Q'][k]) @ m['nr'][k])); sdj = np.sign(float((m['Q'][k] - o['Q'][kj]) @ o['nr'][kj]))
                a1 = m['Q'][k] + m['nr'][k] * (m['Rw'][k] if sd > 0 else m['Lw'][k]); a2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj]); g_ = float(np.hypot(*(a2 - a1)))
                if not (0.05 <= g_ <= 15.0) or float((a2 - a1) @ m['nr'][k]) * sd <= 0: continue
                c_ = (a1 + a2) / 2; hm = (m['h'][k] + o['h'][kj]) / 2; kk = GPT.query_ball_point(c_, 1.0)
                if int((np.abs(GPY[kk] - hm) < 1.5).sum()) < 3: continue   # (air between them: two bridges)
                ok[k] = True; sd_[k] = sd; sj_[k] = sdj
            idx = np.flatnonzero(ok)
            for run in (np.split(idx, np.flatnonzero(np.diff(idx) > 6) + 1) if len(idx) else []):
                a, b = run[0], run[-1]
                if b - a < 10: continue
                ks = np.arange(a, b + 1); sd = np.sign(np.median(sd_[run])); sdj = np.sign(np.median(sj_[run]))
                kj = np.round(np.interp(ks, run, KJ[run].astype(float))).astype(int); kj = np.maximum.accumulate(kj) if kj[-1] >= kj[0] else np.minimum.accumulate(kj)
                E1 = m['Q'][ks] + m['nr'][ks] * (m['Rw'][ks] if sd > 0 else m['Lw'][ks])[:, None]; E2 = o['Q'][kj] + o['nr'][kj] * (o['Rw'][kj] if sdj > 0 else o['Lw'][kj])[:, None]
                u = E2 - E1; gw = np.hypot(*u.T); u /= np.maximum(gw, 1e-6)[:, None]; Mi = (E1 + E2) / 2
                same = rkey(m['wid'][a]) is not None and rkey(m['wid'][a]) == rkey(o['wid'][kj[0]]) and float(m['t'][a] @ o['t'][kj[0]]) < -0.8 and np.median(gw) >= 1.0   # (one road's two carriageways: a barrier between them; other neighbours just meet halfway)
                B1, B2 = (Mi - u * 0.3, Mi + u * 0.3) if same else (Mi, Mi)
                s1, s2 = struct_of(li, Mi[len(Mi) // 2]), struct_of(lj, Mi[len(Mi) // 2])
                if s1 is None or s2 is None: continue
                f1 = shapely.make_valid(shapely.Polygon(np.r_[E1, B1[::-1]])).buffer(0); f2 = shapely.make_valid(shapely.Polygon(np.r_[B2, E2[::-1]])).buffer(0); br = shapely.make_valid(shapely.Polygon(np.r_[B1, B2[::-1]])).buffer(0) if same else shapely.Polygon()
                GAPF.setdefault(s1, []).append(f1); GAPF.setdefault(s2, []).append(f2); REP['deck_gap_m2'] += round(f1.area + f2.area, 1)
                hi_ = s1 if m['h'][ks].mean() >= o['h'][kj].mean() else s2; far = B2 if hi_ == s1 else B1
                if same: GAPF.setdefault(hi_, []).append(br)
                if s1 != s2: GAPB.append((hi_, br, s2 if hi_ == s1 else s1, far, 0.8 if same else 0.0))
    ST_LINES = {}; _DU = []; PREG, SLS = {}, {}; _MCL = set(); _DFB = DECKFP.buffer(0.5)
    for s in np.unique(SID):
        ids = np.flatnonzero(SID == s); P_ = unary_union([DCH[i][0] for i in ids] + GAPF.get(s, [])).buffer(0.5, join_style='mitre').buffer(-0.5, join_style='mitre').buffer(0)
        if not P_.is_empty and P_.area >= 1.0:
            if not DMED.is_empty:   # (a median beside it at its level - between its carriageways - is part of it)
                md0 = [q for q in shapely.get_parts(DMED) if q.distance(P_) < 0.5 and q.wkb not in _MCL and q.boundary.intersection(_DFB).length > 0.5 * q.boundary.length]   # (flanked by decks: half its outline along them); _MCL.update(q.wkb for q in md0)   # (to one structure only)
                if md0: P_ = unary_union([P_] + md0).buffer(0.3, join_style='mitre').buffer(-0.3, join_style='mitre').buffer(0)
            PREG[s], SLS[s] = P_, sorted({DCH[i][1] for i in ids})
    # two structures side by side at about one height (kept apart because elsewhere one passes over the other): the gap
    # under 1 m between them split halfway, each takes its half; a face along the split where their heights differ
    SK = list(PREG); STR_ = shapely.STRtree([PREG[k] for k in SK]); ADD, SFACE = {}, []; REP['struct_gap_m2'] = 0.0
    for a_i, sa in enumerate(SK):
        for b_i in STR_.query(PREG[sa].buffer(1.0), predicate='intersects'):
            if b_i <= a_i: continue
            sb = SK[b_i]; U = unary_union([PREG[sa], PREG[sb]]).buffer(0.5, join_style='mitre').buffer(-0.5, join_style='mitre').difference(PREG[sa]).difference(PREG[sb]).buffer(0)
            for pc in shapely.get_parts(U):
                if pc.area < 0.05 or pc.distance(PREG[sa]) > 0.05 or pc.distance(PREG[sb]) > 0.05: continue
                c_ = np.array(pc.representative_point().coords)
                if abs(float(blend_z(c_, SLS[sa], True)[0]) - float(blend_z(c_, SLS[sb], True)[0])) > 1.0: continue
                if pc.buffer(-0.3).is_empty:   # (a strip < 0.6 m: whole to the one it shares the most edge with)
                    k_ = sa if pc.boundary.intersection(PREG[sa].buffer(0.02)).length >= pc.boundary.intersection(PREG[sb].buffer(0.02)).length else sb
                    ADD.setdefault(k_, []).append(pc); REP['struct_gap_m2'] += round(pc.area, 1); continue
                qa = np.asarray(shapely.get_coordinates(shapely.segmentize(PREG[sa].boundary.intersection(pc.buffer(0.3)), 0.3))); qb = np.asarray(shapely.get_coordinates(shapely.segmentize(PREG[sb].boundary.intersection(pc.buffer(0.3)), 0.3)))
                if len(qa) < 2 or len(qb) < 2: continue
                Pq = np.r_[qa, qb]; Wq = np.r_[np.zeros(len(qa)), np.ones(len(qb))]; Pq, ui = np.unique(Pq.round(3), axis=0, return_index=True); Wq = Wq[ui]
                cells = shapely.get_parts(shapely.voronoi_polygons(shapely.multipoints(Pq), extend_to=pc.buffer(2), ordered=True))
                ha, hb = unary_union(cells[Wq == 0]).intersection(pc).buffer(0), unary_union(cells[Wq == 1]).intersection(pc).buffer(0)
                ADD.setdefault(sa, []).append(ha); ADD.setdefault(sb, []).append(hb); REP['struct_gap_m2'] += round(pc.area, 1)
    for k, v in ADD.items(): PREG[k] = unary_union([PREG[k]] + v).buffer(0)
    if not DEXT.is_empty:   # (the city's roadbed a deck carries beyond its roads: to the structure it touches most)
        for q in shapely.get_parts(DEXT):
            sh = [(PREG[k].buffer(0.5).intersection(q).area, k) for k in SK]; a_, k_ = max(sh)
            if a_ > 0: PREG[k_] = unary_union([PREG[k_], q]).buffer(0.3, join_style='mitre').buffer(-0.3, join_style='mitre').buffer(0)
    STR_ = shapely.STRtree([PREG[k] for k in SK])
    for a_i, sa in enumerate(SK):   # (where two structures meet: the edge of one along the other)
        for b_i in STR_.query(PREG[sa].buffer(0.1), predicate='intersects'):
            if b_i > a_i: SFACE.append((sa, SK[b_i], PREG[sa].boundary.intersection(PREG[SK[b_i]].buffer(0.1))))
    SMESH = {}
    for s in PREG:
        ids = np.flatnonzero(SID == s); P_ = PREG[s]; ls = SLS[s]
        md_ = DMED.intersection(P_.buffer(0.5)).buffer(0) if not DMED.is_empty else shapely.Polygon()   # (its medians: city medians on it; its sidewalks: those beside it)
        walkable = any(not (M[l]['cls'] in NOKERB or 'link' in M[l]['cls']) for l in ls)   # (motorways and slip roads have no sidewalks: those beside them are the street's below)
        sw_ = [q for q in getattr(DSIDE, 'geoms', [DSIDE]) if not q.is_empty and q.distance(P_) < 1.0] if (walkable and not DSIDE.is_empty) else []
        sw_ = unary_union(sw_).difference(P_).intersection(unary_union([ribbon(M[DCH[i][1]], DCH[i][2], DCH[i][3], 6.0) for i in ids])).buffer(0) if sw_ else shapely.Polygon()
        sw_ = sw_.buffer(-0.3, join_style='mitre').buffer(0.3, join_style='mitre').intersection(sw_).buffer(0) if not sw_.is_empty else sw_; reg = unary_union([P_, sw_]).buffer(0)   # (only beside its own pieces; no sliver < 0.6 m wide - a spike past its end)
        bar_ = unary_union([b_ for h_, b_, _, _, lf in GAPB if h_ == s and lf > 0]).buffer(0) if any(h_ == s and lf > 0 for h_, _, _, _, lf in GAPB) else shapely.Polygon()
        RIB_ = stretches([DCH[i] for i in ids]); KS = sorted(RIB_); own_ = owners(KS, RIB_, P_) if len(KS) > 1 else [(0, P_)]
        P_, md_, sw_, bar_, reg = G5(P_), G5(md_), G5(sw_), G5(bar_), G5(reg)
        if os.environ.get('NET_DUMPS') and P_.buffer(1).contains(shapely.Point(*map(float, os.environ['NET_DUMPS'].split(',')))): _DU.append(({'P': P_, 'reg': reg, 'own': own_, 'ls': ls, 'chunks': [DCH[i][0] for i in ids], 'gapf': GAPF.get(s, [])})); (OUT / 'dumps.pkl').write_bytes(pickle.dumps(_DU))
        Xd, Td, LWd = triangulate(reg, [P_.boundary, md_.boundary, sw_.boundary, bar_.boundary] + ([p_.boundary for _, p_ in own_] if len(own_) > 1 else []), 8)
        if not len(Td): continue
        cd_ = face_points(LWd, Xd[Td].mean(1)); cl_ = np.full(len(Td), 1); cl_[shapely.contains_xy(sw_, cd_[:, 0], cd_[:, 1])] = 2; cl_[shapely.contains_xy(md_, cd_[:, 0], cd_[:, 1])] = 3
        gr_ = cl_.copy(); inb = shapely.contains_xy(bar_, cd_[:, 0], cd_[:, 1]) if not bar_.is_empty else np.zeros(len(Td), bool); cl_[inb] = 3; gr_[inb] = 6
        rd_ = np.isin(cl_, (1, 3)) & ~inb; gr_[rd_] = cl_[rd_] * 100000 + owner_lead(cd_[rd_], own_)   # (as on the ground: a road triangle follows the road holding it; a face where two disagree)
        zdk = blend_z(Xd, ls, True); zsw = zdk.copy()
        if (cl_ == 2).any():
            vs = np.unique(Td[cl_ == 2]); zsw[vs] = blend_z(Xd[vs], ls, True) + 0.15   # (the deck's surface carried under it: continuous - the nearest point of the outline jumps between parts of a wide deck)
        def zdeck(g):
            if g >= 100000:
                z = np.full(len(Xd), np.nan); vs = np.unique(Td[gr_ == g]); z[vs] = surf(KS[g % 100000][0], Xd[vs], True, rng=KS[g % 100000][1:])[1] + (0.15 if g // 100000 == 3 else 0.0); return z
            return zdk + 0.15 if g == 3 else (zdk + 0.8 if g == 6 else zsw)
        emit(Xd, Td, gr_, cl_, zdeck, 1, lambda g1, g2: True, max_wall=1.5, weld=lambda g1, g2: 0.5 if g1 >= 100000 and g2 >= 100000 and g1 // 100000 in (1, 3) and g2 // 100000 in (1, 3) and lines_joined(KS[g1 % 100000][0], KS[g2 % 100000][0]) else 0.15)
        ST_LINES[s] = ls; SMESH[s] = (VS[-1], TS[-1] - sum(len(v) for v in VS[:-1]))
    _MZ = {}
    def mesh_z(s, P):   # (a structure's built surface height at points: its triangles holding them, the highest; nan off it)
        Vs, Ts = SMESH[s]
        if s not in _MZ: _MZ[s] = shapely.STRtree(shapely.polygons(Vs[Ts][:, :, :2]))
        tr_ = _MZ[s]; pi, ti = tr_.query_nearest(shapely.points(P), max_distance=0.3, all_matches=True); z = np.full(len(P), np.nan)   # (within 10 cm: the split runs on the 5 cm grid's neighbours)
        for p_, t_ in zip(pi, ti):
            A_ = Vs[Ts[t_]]; d_ = np.linalg.det(np.c_[A_[:, :2], np.ones(3)])
            if abs(d_) < 1e-12: continue
            l_ = np.linalg.solve(np.c_[A_[:, :2], np.ones(3)].T, np.r_[P[p_], 1.0]); zz = float(l_ @ A_[:, 2]); z[p_] = zz if np.isnan(z[p_]) else max(z[p_], zz)
        return z
    REP['struct_faces'] = [0, 0, 0]
    for sa, sb, ln in SFACE:   # (the face between two structures side by side, from the higher's edge to the lower's)
        REP['struct_faces'][0] += 1
        if sa not in SMESH or sb not in SMESH: continue
        REP['struct_faces'][1] += 1
        for g in shapely.get_parts(shapely.line_merge(ln) if ln.geom_type == 'MultiLineString' else ln):
            if g.geom_type != 'LineString': continue
            q = np.asarray(shapely.segmentize(g, 0.5).coords)[:, :2]
            if len(q) < 2: continue
            za, zb = mesh_z(sa, q), mesh_z(sb, q)
            for i in range(len(q) - 1):
                dz_ = max(abs(za[i] - zb[i]), abs(za[i + 1] - zb[i + 1])) if np.isfinite([za[i], za[i + 1], zb[i], zb[i + 1]]).all() else 0.0
                if dz_ < 0.02 or dz_ > 1.0: continue   # (> 1 m: one passes over the other there - no face)
                a3, b3, c3, d3 = (*q[i], za[i]), (*q[i + 1], za[i + 1]), (*q[i + 1], zb[i + 1]), (*q[i], zb[i])
                WALL.append([a3, b3, c3]); WALL.append([a3, c3, d3]); REP['struct_faces'][2] += 1
    SMESH['G'] = (VS[0], TS[0][CL[0] == 1]); SMESH['GA'] = (VS[0], TS[0][GRP0 != 400001])   # (the ground beside a deck - not the earth under it)
    for s, P_ in PREG.items():   # (a deck below the ground at its edge - a covered stretch, a tunnel's portal: the wall from its edge up to the ground there, never a hole into the dark)
        if s not in SMESH: continue
        q = np.asarray(shapely.get_coordinates(shapely.segmentize(P_.boundary, 0.5)))[:, :2]
        if len(q) < 2: continue
        zd, zg = mesh_z(s, q), mesh_z('GA', q); REP['portal_faces'] = REP.get('portal_faces', 0)
        for i in range(len(q) - 1):
            if np.hypot(*(q[i + 1] - q[i])) > 0.8 or not np.isfinite([zd[i], zd[i + 1], zg[i], zg[i + 1]]).all(): continue
            if min(zg[i] - zd[i], zg[i + 1] - zd[i + 1]) < 1.0: continue
            a3, b3, c3, d3 = (*q[i], zd[i]), (*q[i + 1], zd[i + 1]), (*q[i + 1], zg[i + 1]), (*q[i], zg[i])
            PWALL.append([a3, b3, c3]); PWALL.append([a3, c3, d3]); REP['portal_faces'] += 1   # (the ground's road only: the face goes down to the road, never into the earth)
    for s, P_ in PREG.items():   # (a deck's edge beside a ground road below it (< 1.5 m): a face down to the road - the barrier, never a see-through slot)
        if s not in SMESH: continue
        for g in shapely.get_parts(P_.boundary.intersection(ROAD.buffer(0.3))):
            if g.geom_type != 'LineString' or g.length < 0.5: continue
            q = np.asarray(shapely.segmentize(g, 0.5).coords)[:, :2]; zd, zg = mesh_z(s, q), mesh_z('G', q)
            for i in range(len(q) - 1):
                if not np.isfinite([zd[i], zd[i + 1], zg[i], zg[i + 1]]).all(): continue
                dz_ = (zd[i] - zg[i], zd[i + 1] - zg[i + 1])
                if max(abs(dz_[0]), abs(dz_[1])) < 0.02 or max(abs(dz_[0]), abs(dz_[1])) > 1.5: continue
                a3, b3, c3, d3 = (*q[i], zd[i]), (*q[i + 1], zd[i + 1]), (*q[i + 1], zg[i + 1]), (*q[i], zg[i])
                WALL.append([a3, b3, c3]); WALL.append([a3, c3, d3])
    for hi_, br, lo_, far, lf in GAPB:   # (the barrier's face down to the lower carriageway; between other neighbours, the higher's edge down to the lower)
        if lo_ not in ST_LINES or hi_ not in ST_LINES: continue
        top = mesh_z(hi_, far) + lf; bot = mesh_z(lo_, far)   # (from the built surfaces: a structure's blend can pick up another of its levels)
        top, bot = np.where(np.isfinite(top), top, blend_z(far, ST_LINES[hi_], True) + lf), np.where(np.isfinite(bot), bot, blend_z(far, ST_LINES[lo_], True))
        for i in range(len(far) - 1):
            if max(top[i] - bot[i], top[i + 1] - bot[i + 1]) > 1.5 + lf: continue   # (no curtain: the two parted too far there)
            a3, b3, c3, d3 = (*far[i], top[i]), (*far[i + 1], top[i + 1]), (*far[i + 1], bot[i + 1]), (*far[i], bot[i])
            WALL.append([a3, b3, c3]); WALL.append([a3, c3, d3])
    RS_ = ['G'] + [k for k in PREG if k in SMESH]; REP['portal_openings'] = 0
    def road_at(Q, z0):   # (some road surface - the ground's, a deck's - within 0.6 m of z0 at each point)
        ok = np.zeros(len(Q), bool)
        for k in RS_: zz = mesh_z(k, Q); ok |= np.isfinite(zz) & (np.abs(zz - z0) < 0.6)
        return ok
    for L_ in (WALL, PWALL):   # (a face standing across a road - road at its foot on both sides, the road running on under what's above: a portal;
        if not L_: continue    #  the road stays open to 4.9 m and only the headwall above stands, or nothing where the ground over it is lower)
        A_ = np.array(L_, float).reshape(-1, 3, 3); tall = np.flatnonzero(A_[:, :, 2].max(1) - A_[:, :, 2].min(1) > 1.0)
        if not len(tall): continue
        mid, nrm, bot = [], [], []
        for t in tall:
            xy = A_[t, :, :2]; d_ = xy[np.argmax(np.hypot(*(xy - xy[0]).T))] - xy[0]; L2 = np.hypot(*d_)
            nrm.append(np.array([-d_[1], d_[0]]) / max(L2, 1e-9) if L2 > 1e-3 else np.zeros(2)); mid.append(xy.mean(0)); bot.append(A_[t, :, 2].min())
        mid, nrm, bot = np.array(mid), np.array(nrm), np.array(bot)
        op = road_at(mid + 0.5 * nrm, bot) & road_at(mid - 0.5 * nrm, bot) & (np.abs(nrm).sum(1) > 0)
        col = {}   # (each point's column over the whole face - a quad's two triangles each hold only one of a corner's copies)
        for t in tall[op]:
            for j in range(3): k_ = tuple(np.round(A_[t, j, :2] / 0.01).astype(int)); lo_, hi_ = col.get(k_, (np.inf, -np.inf)); col[k_] = (min(lo_, A_[t, j, 2]), max(hi_, A_[t, j, 2]))
        for t in tall[op]:
            for j in range(3):
                lo_, hi_ = col[tuple(np.round(A_[t, j, :2] / 0.01).astype(int))]
                if hi_ - lo_ > 0.02 and A_[t, j, 2] < lo_ + 1e-6: A_[t, j, 2] = min(lo_ + 4.9, hi_)
            REP['portal_openings'] += 1
        L_[:] = [list(map(tuple, tri)) for tri in A_]
tick('decks')

# ---- 8. out: the mesh, the kerb lines (viewer), the report
V = np.vstack(VS); T = np.vstack(TS); cls = np.concatenate(CL); layer = np.concatenate(LY)
WP = np.array(PWALL).reshape(-1, 3, 3); WA = np.array(WALL + PWALL).reshape(-1, 3, 3);   # (all faces drawn; tunnel and portal walls also kept apart - they're meant to be tall)
WA = np.array(WALL + PWALL).reshape(-1, 3, 3); VW = np.vstack([V, WA.reshape(-1, 3)]) if len(WA) else V; TW = np.vstack([T, len(V) + np.arange(3 * len(WA)).reshape(-1, 3)]) if len(WA) else T   # (kerb faces and walls as triangles too, class 5: drawn)
clsW = np.r_[cls, np.full(len(WA), 5)]; layW = np.r_[layer, np.zeros(len(WA), int)]
np.savez_compressed(OUT / f'rm32_{A}.npz', V=VW, T=TW, cls=clsW, layer=layW, src=np.zeros(len(TW), int), struct=layW.copy(), walls=WA, walls_portal=WP, msrc=np.zeros((len(TW), 2), int))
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
