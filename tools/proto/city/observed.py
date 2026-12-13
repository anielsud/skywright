"""Stage 1 (observed), part 1: what the 2017 scan saw at every road sample, citywide.

Input: the census's road samples (network/samples.npz, 5 m along every road; levels.pkl for each sample's way, tag level class
and cover), the bare-earth DEM (city.dem) and the scan points (city.points: classes 1, 2, 17, only inside the structure zones).
Nothing built or guessed is read back as a measurement: the tag class only says WHICH of the measured surfaces is the road's own.

Per sample, from 1 m cells (a cell's height = the median of its points of one class):
  dem            bare-earth DEM, bilinear (NaN = no data)
  zone           the sample's centre lies in a structure zone (points were fetched there); zone_b = share of its band in zones
  g_c, ng_c      ground-class (2) surface in the centre window (3 x 3 m) and its point count
  g_b, ng_b      ground-class surface in the band (along +-2 m, across +-min(half width, 8) m), cells within 1 m of the DEM only
                 (so a cut wall, an embankment or a kerb wall beside the road cannot pull it); cross-fall error ~ 2% x 5 m = 0.1 m
  d_top/d_low    deck-class (17) layers in the band: cell heights split where sorted heights jump > LAYER_GAP; a layer needs >= 2
                 cells; top and the one below it, with cell counts; n_dl = number of layers
  dc_top/dc_low  the same in the centre window only
  over1          class-1 points >= OVER1 m above the DEM in the centre window (structure or canopy; trucks are < 4.5 m)
  n_surf         distinct surfaces stacked at the sample: ground + deck cells of the band, split at LAYER_GAP, >= 2 cells each
Verdict (see verdict()): seen-ground / seen-deck / hidden / no-data, with h = the road's own measured height and src
(how it was measured: pts-centre, pts-band, dem). A deck reading that is what is over the road (over_road(): the road's own
profile cannot reach it, something else is over it) is hidden, its reading kept as h_over (flag over_road).

Output: observed/observed.npz (aligned with samples.npz), observed/observed_report.json.
Run: <venv python> -I observed.py [--blocks i,j;...] [--workers 3]
"""
import json, math, os, pickle, sys, time, collections
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import city  # noqa: E402

NET = city.ROOT / 'network'
OUT = city.ROOT / 'observed'
BLK = 2000.0          # processing block (= DEM tile), m
MARGIN = 12.0         # points read beyond the block edge (window reach 8 m + diagonal)
CELL = 1.0
ALONG = np.arange(-2, 3, dtype=np.float32)          # along-road offsets, m (samples are 5 m apart)
ACROSS = np.arange(-8, 9, dtype=np.float32)         # across-road offsets, m
LAYER_GAP = 2.0       # two surfaces closer than this are one (a deck is >= ~2 m from anything under it)
GROUND_TOL = 1.0      # band ground cells used only within this of the DEM
OVER1 = 4.5           # class-1 points this far above the DEM are "something on top" (buses / trucks are below 4.5 m)
OVER_DECK = 3.0       # a deck layer this far above the road's own surface is on top of it
DECK_MIN = 0.5        # a deck-class surface this far above the DEM is a deck that has left the ground (lower: flagged deck_low)
MIN_PTS = 3           # points needed for a surface
JUMP_Z = 1.0          # consecutive measured samples (5 m apart) further apart than this are two different surfaces
# the reading of what is over the road (over_road(); 2026-12-13): a short run of deck readings > OVER_DECK over the DEM that
# the road's own profile cannot reach from either side, under another structure, is that structure, not the road
OVR_MAX = 120.0       # m: longest such run (a road genuinely on a deck is on it along a longer run, with its ends tied in)
OVR_REACH = 40.0      # m: how far along the road the own-profile reference on each side may be
OVR_STEP = 2.5        # m: the run stands at least this far above the line between the two references ...
OVR_GRADE = 0.08      # ... and each reference is further from the run's nearest sample than JUMP_Z + this grade x distance
OVR_NEAR = 15.0       # m: a crossing this close to the run is a road over it
OVR_ISLAND = 15.0     # m: on a deck-tagged road with no own reading either side, only an island this short amid hidden road


def sample_meta():
    """per sample: way index, tag class, cover kind, half width, unit tangent, length weight, borough"""
    S = np.load(NET / 'samples.npz'); P = pickle.load(open(NET / 'levels.pkl', 'rb')); ways, roads = P['ways'], P['roads']
    sys.path.insert(0, str(HERE)); from levels import cover_kind, halfwidth
    N = len(S['road']); wi = np.empty(N, np.int32); cov = np.zeros(N, np.int8); k = 0
    CK = {'': 0, '+rail': 1, '+struct': 2, '+untagged': 3}
    for r, seq in enumerate(roads):
        off = 0.0
        for i, fwd in seq:
            w = ways[i]; L = w['len']; n = max(2, int(L / 5) + 1); s = np.linspace(0, L, n)
            if off > 0: s = s[1:]
            c = np.zeros(len(s), np.int8)
            for a, b, cc, vv, cv in w['levels']:
                if vv == 'hidden': c[(s >= a) & (s <= b)] = CK[cover_kind(cv)] if cc != 'tunnel' else 0
            if not fwd: c = c[::-1]
            wi[k:k + len(s)] = i; cov[k:k + len(s)] = c; k += len(s); off += L
    assert k == N, (k, N)
    x, z, road = S['x'].astype(np.float64), S['z'].astype(np.float64), S['road']
    same_n = np.r_[road[1:] == road[:-1], False]; same_p = np.r_[False, road[1:] == road[:-1]]
    xn = np.where(same_n, np.r_[x[1:], 0], x); zn = np.where(same_n, np.r_[z[1:], 0], z)
    xp = np.where(same_p, np.r_[0, x[:-1]], x); zp = np.where(same_p, np.r_[0, z[:-1]], z)
    tx, tz = xn - xp, zn - zp; tl = np.hypot(tx, tz); tl[tl == 0] = 1; tx /= tl; tz /= tl
    s = S['s'].astype(np.float64)
    sn = np.where(same_n, np.r_[s[1:], 0], s); sp = np.where(same_p, np.r_[0, s[:-1]], s)
    wlen = (sn - sp) / 2
    hw = np.array([halfwidth(w) for w in ways], np.float32)[wi]
    boro = np.array([w['boro'] for w in ways], object)[wi]
    L = np.array([w['L'] for w in ways], np.int8)[wi]
    return dict(road=road, s=s, x=x, z=z, cls=S['cls'], hidden=S['hidden'], wi=wi, cover=cov, hw=hw, tx=tx, tz=tz, wlen=wlen,
                boro=boro, L=L), ways, roads


def cell_stats(px, pz, py, x0, z0, n, fr=0.5):
    """per 1 m cell (n x n from x0, z0): height quantile fr, count, min, max (NaN where empty)"""
    ci = np.floor((px - x0) / CELL).astype(np.int64); cj = np.floor((pz - z0) / CELL).astype(np.int64)
    ok = (ci >= 0) & (ci < n) & (cj >= 0) & (cj < n); key = cj[ok] * n + ci[ok]; y = py[ok]
    o = np.lexsort((y, key)); key, y = key[o], y[o]
    Q = np.full(n * n, np.nan, np.float32); C = np.zeros(n * n, np.int32); MN = Q.copy(); MX = Q.copy()
    if len(key):
        st = np.r_[0, np.flatnonzero(np.diff(key)) + 1]; en = np.r_[st[1:], len(key)]; cnt = en - st; k = key[st]
        Q[k] = y[st + ((cnt - 1) * fr).astype(np.int64)]; C[k] = cnt; MN[k] = y[st]; MX[k] = y[en - 1]
    return Q.reshape(n, n), C.reshape(n, n), MN.reshape(n, n), MX.reshape(n, n)


def layers(v, minc=2):
    """v [N, K] heights (NaN = none): per row the layers (sorted heights split at gaps > LAYER_GAP, >= minc cells each).
    Returns top height, top cells, the layer below the top (height, cells), number of layers, lowest layer height"""
    N = len(v); s = np.sort(v, 1); fin = np.isfinite(s)
    gap = np.zeros_like(fin); gap[:, 1:] = (s[:, 1:] - s[:, :-1]) > LAYER_GAP
    cid = np.cumsum(gap, 1); cid[~fin] = -1
    K = int(cid.max()) + 1 if N and fin.any() else 0
    hs = np.full((N, max(K, 1)), np.nan, np.float32); ns = np.zeros((N, max(K, 1)), np.int32)
    for k in range(K):
        m = cid == k; cnt = m.sum(1); ns[:, k] = cnt
        with np.errstate(all='ignore'):
            hs[:, k] = np.nanmedian(np.where(m, s, np.nan), 1) if cnt.any() else np.nan
    hs[ns < minc] = np.nan; ns[ns < minc] = 0
    ok = ns > 0; nl = ok.sum(1)
    # top = highest valid, second = next valid below
    idx = np.where(ok, np.arange(hs.shape[1])[None, :], -1)
    top_i = idx.max(1); idx2 = np.where(idx < top_i[:, None], idx, -1); sec_i = idx2.max(1)
    low_i = np.where(ok, np.arange(hs.shape[1])[None, :], 10 ** 6).min(1)
    r = np.arange(N)
    pick = lambda a, i, fill: np.where(i >= 0, a[r, np.clip(i, 0, hs.shape[1] - 1)], fill)
    return (pick(hs, top_i, np.nan), pick(ns, top_i, 0), pick(hs, sec_i, np.nan), pick(ns, sec_i, 0), nl,
            np.where(low_i < 10 ** 6, hs[r, np.clip(low_i, 0, hs.shape[1] - 1)], np.nan))


def run_block(arg):
    """one 2 km block: the point-derived fields for the samples whose centre lies in it"""
    (bi, bj), idx, x, z, tx, tz, hw, dem = arg
    t0 = time.time()
    X0, Z0 = bi * BLK - MARGIN, bj * BLK - MARGIN; n = int((BLK + 2 * MARGIN) / CELL)
    P = city.points((X0, Z0, X0 + n * CELL, Z0 + n * CELL))
    out = {}
    N = len(idx)
    if not len(P['x']): return (bi, bj), idx, None, dict(pts=0, s=time.time() - t0)
    G, GN, _, _ = cell_stats(P['x'][P['cls'] == 2], P['z'][P['cls'] == 2], P['y'][P['cls'] == 2], X0, Z0, n)
    m17 = P['cls'] == 17
    D, DN, _, _ = cell_stats(P['x'][m17], P['z'][m17], P['y'][m17], X0, Z0, n)
    # DEM on the 1 m cell centres (nearest 1.25 m pixel) for the class-1 overhead test
    h, g = city.dem((X0, Z0, X0 + n * CELL, Z0 + n * CELL))
    m1 = P['cls'] == 1
    ux, uz, uy = P['x'][m1], P['z'][m1], P['y'][m1]
    ci = np.clip(((ux - g['x0']) / g['res']).astype(np.int64), 0, h.shape[1] - 1); cj = np.clip(((uz - g['z0']) / g['res']).astype(np.int64), 0, h.shape[0] - 1)
    hd = h[cj, ci]
    with np.errstate(invalid='ignore'): ov = uy > hd + OVER1
    U = np.zeros(n * n, np.int32); UN = np.zeros(n * n, np.int32)
    ki = np.floor((ux - X0) / CELL).astype(np.int64); kj = np.floor((uz - Z0) / CELL).astype(np.int64)
    okk = (ki >= 0) & (ki < n) & (kj >= 0) & (kj < n); key = kj * n + ki
    np.add.at(UN, key[okk], 1); np.add.at(U, key[okk & ov], 1)
    U = U.reshape(n, n); UN = UN.reshape(n, n)
    # windows
    A, O = np.meshgrid(ALONG, ACROSS, indexing='ij'); A = A.ravel(); O = O.ravel()   # K = 5 x 17
    nx_, nz_ = -tz, tx
    PX = x[:, None] + A[None] * tx[:, None] + O[None] * nx_[:, None]; PZ = z[:, None] + A[None] * tz[:, None] + O[None] * nz_[:, None]
    I = np.clip(np.floor((PX - X0) / CELL).astype(np.int64), 0, n - 1); J = np.clip(np.floor((PZ - Z0) / CELL).astype(np.int64), 0, n - 1)
    cen = (np.abs(A) <= 1) & (np.abs(O) <= 1)
    band = np.abs(O)[None] <= np.minimum(hw, 8.0)[:, None]
    Gw, GNw, Dw, DNw = G[J, I], GN[J, I], D[J, I], DN[J, I]
    with np.errstate(all='ignore'):
        gc = np.where(cen[None], Gw, np.nan); out['g_c'] = np.nanmedian(gc, 1).astype(np.float32); out['ng_c'] = np.where(cen[None], GNw, 0).sum(1).astype(np.int32)
        ref = np.where(np.isfinite(dem), dem, out['g_c'])
        gb = np.where(band & (np.abs(Gw - ref[:, None]) <= GROUND_TOL), Gw, np.nan)
        out['g_b'] = np.nanmedian(gb, 1).astype(np.float32); out['ng_b'] = np.where(np.isfinite(gb), GNw, 0).sum(1).astype(np.int32)
        out['g_lo'] = np.nanmin(np.where(band, Gw, np.nan), 1).astype(np.float32)   # lowest ground cell in the band (any height)
    db = np.where(band, Dw, np.nan)
    t, tn, sec, secn, nl, _ = layers(db)
    out.update(d_top=t.astype(np.float32), d_top_n=tn.astype(np.int16), d_low=sec.astype(np.float32), d_low_n=secn.astype(np.int16), n_dl=nl.astype(np.int8))
    out['nd_b'] = np.where(band, DNw, 0).sum(1).astype(np.int32)
    t, tn, sec, secn, nl, low = layers(np.where(cen[None], Dw, np.nan), minc=1)
    out.update(dc_top=t.astype(np.float32), dc_top_n=tn.astype(np.int16), dc_low=sec.astype(np.float32), n_dc=nl.astype(np.int8))
    out['nd_c'] = np.where(cen[None], DNw, 0).sum(1).astype(np.int32)
    out['over1'] = np.where(cen[None], U[J, I], 0).sum(1).astype(np.int32)
    out['n1_c'] = np.where(cen[None], UN[J, I], 0).sum(1).astype(np.int32)
    allv = np.concatenate([np.where(band & (GNw >= 1), Gw, np.nan), db], 1)
    _, _, _, _, ns, _ = layers(allv)
    out['n_surf'] = ns.astype(np.int8)
    return (bi, bj), idx, out, dict(pts=int(len(P['x'])), n=N, s=round(time.time() - t0, 2))


def dem_all(x, z):
    """bilinear DEM at every sample, per 2 km DEM tile"""
    out = np.full(len(x), np.nan, np.float32)
    bi = np.floor(x / BLK).astype(np.int64); bj = np.floor(z / BLK).astype(np.int64)
    key = bi * 100000 + bj; o = np.argsort(key, kind='stable'); ks = key[o]
    st = np.r_[0, np.flatnonzero(np.diff(ks)) + 1]; en = np.r_[st[1:], len(ks)]
    for a, b in zip(st, en):
        ii = o[a:b]; xx, zz = x[ii], z[ii]
        h, g = city.dem((xx.min() - 3, zz.min() - 3, xx.max() + 3, zz.max() + 3))
        c = (xx - g['x0']) / g['res'] - 0.5; r = (zz - g['z0']) / g['res'] - 0.5; c0 = np.floor(c).astype(int); r0 = np.floor(r).astype(int)
        fc, fr = c - c0, r - r0; c0 = np.clip(c0, 0, h.shape[1] - 2); r0 = np.clip(r0, 0, h.shape[0] - 2)
        out[ii] = (h[r0, c0] * (1 - fc) * (1 - fr) + h[r0, c0 + 1] * fc * (1 - fr) + h[r0 + 1, c0] * (1 - fc) * fr + h[r0 + 1, c0 + 1] * fc * fr)
    return out


def zones_at(x, z, M):
    """structure-zone flags: centre, and the share of (centre, +-across edge) points of the band in a zone"""
    import shapely
    from shapely.geometry import shape
    Zg = shape(json.loads((city.ROOT / 'pts' / 'zones.json').read_text())); shapely.prepare(Zg)
    b = Zg.bounds; near = (x > b[0] - 10) & (x < b[2] + 10) & (z > b[1] - 10) & (z < b[3] + 10)
    zc = np.zeros(len(x), bool); zb = np.zeros(len(x), np.float32)
    ii = np.flatnonzero(near)
    zc[ii] = shapely.contains_xy(Zg, x[ii], z[ii])
    e = np.minimum(M['hw'][ii], 8.0); nx_, nz_ = -M['tz'][ii], M['tx'][ii]
    l = shapely.contains_xy(Zg, x[ii] + e * nx_, z[ii] + e * nz_); r = shapely.contains_xy(Zg, x[ii] - e * nx_, z[ii] - e * nz_)
    zb[ii] = (zc[ii].astype(np.float32) + l + r) / 3
    return zc, zb


OVER = None   # over_context(), set by main() before verdict()


def over_context(M, ways):
    """what can be over a road sample: crossings (two ways crossing with no shared node), OSM deck ways and railway bridges
    (footprints, levels.halfwidth), and the city's transportation-structure polygons (2300 road, 2320 elevated railroad)"""
    import shapely
    from shapely.geometry import LineString
    from levels import halfwidth
    P = pickle.load(open(NET / 'levels.pkl', 'rb')); rails = P['rails']
    road_of_way = np.full(len(ways), -1, np.int64)
    for r, seq in enumerate(P['roads']):
        for i, _ in seq: road_of_way[i] = r
    cr = collections.defaultdict(list)
    for c in P['crossings']:
        for a, b in ((c['ia'], c['ib']), (c['ib'], c['ia'])): cr[a].append((c['x'], c['z'], b))
    dk = [(i, w) for i, w in enumerate(ways) if w['deck']] + [(-1, w) for w in rails]
    fp = [LineString(np.c_[w['x'], w['z']]).buffer(halfwidth(w) if i >= 0 else 3.0, cap_style='flat') for i, w in dk]
    ts = shapely.union_all([g.buffer(0) for g, p in city.shapes('transport_struct') if p['feat_code'] in ('2300', '2320')]); shapely.prepare(ts)
    return dict(cross=cr, deck_ways=[i for i, _ in dk], deck_L=[(w['L'] if i >= 0 else 1) for i, w in dk], deck_tree=shapely.STRtree(fp), struct=ts,
                own_deck=np.array([bool(w['deck']) for w in ways]), way_id=np.array([w['id'] for w in ways]), L=np.array([w['L'] for w in ways]), road_of_way=road_of_way)


def over_road(M, v, h, dem, C):
    """the samples whose deck reading is what is over the road, not the road (2026-12-13). A run of consecutive deck readings on
    one road, each > OVER_DECK over the DEM, at most OVR_MAX long, that the road's own profile cannot reach: the nearest own
    reading on EACH side (seen ground, the DEM where nothing else, or a deck reading that is not itself a candidate; within
    OVR_REACH) is more than JUMP_Z + OVR_GRADE x distance below the run's end, and the whole run stands > OVR_STEP over the
    line between them; and something else is over it there: a crossing within OVR_NEAR, another way's deck or a railway
    bridge (footprint), or a city structure polygon. A road whose own way is deck-tagged in OSM needs a way over it on a higher
    level. Where one side (or both) has no own reading within reach (hidden or no data there), the run's reading must instead
    BE the road over it: within JUMP_Z of another road's deck reading, 12 m away in plan, on a higher OSM level or crossing
    this road (half the run's samples; only the matching samples are taken); on a road whose own way is deck-tagged, only as
    an island (<= OVR_ISLAND, hidden road on both sides, every sample matching): a deck-tagged run seen along its length is
    the road's own deck even where a higher deck is close. A road genuinely on a deck is not touched: its deck run ties into its own profile at a
    plausible grade (approach spans, ramps), or is longer than OVR_MAX. Returns (sample indices, reasons Counter)."""
    import shapely
    road, s, wi, x, z = M['road'], M['s'], M['wi'], M['x'], M['z']; N = len(v)
    with np.errstate(invalid='ignore'): cand = (v == 2) & np.isfinite(dem) & (h - dem > OVER_DECK)
    st = np.flatnonzero(cand & ~np.r_[False, cand[:-1] & (road[1:] == road[:-1])])
    out = []; why = collections.Counter(); over_road.recs = []
    def ref(i, d):
        j = i + d
        while 0 <= j < N and road[j] == road[i] and abs(s[j] - s[i]) <= OVR_REACH:
            if (v[j] == 1 and np.isfinite(h[j])) or (v[j] == 2 and not cand[j]): return j
            j += d
        return None
    dk = np.flatnonzero(v == 2); DT = None
    def matched(seg, own, r, Lown):
        """the run's reading is another road's measured deck (within 1 m in height, 12 m in plan) that is on a higher level or
        crosses this road"""
        nonlocal DT
        if DT is None:
            from scipy.spatial import cKDTree
            DT = cKDTree(np.c_[x[dk], z[dk]])
        dd, jj = DT.query(np.c_[x[seg], z[seg]], k=16, distance_upper_bound=12.0)
        hit = np.zeros(len(seg), bool)
        for a in range(len(seg)):
            for d_, j_ in zip(dd[a], jj[a]):
                if not np.isfinite(d_): break
                o = dk[j_]; ow = wi[o]
                if road[o] == r or abs(h[o] - h[seg[a]]) > JUMP_Z: continue
                if C['L'][ow] > Lown or any(other == ow for k in own for _, _, other in C['cross'].get(k, [])): hit[a] = True; break
        return hit
    for i0 in st:
        i1 = i0
        while i1 + 1 < N and cand[i1 + 1] and road[i1 + 1] == road[i0]: i1 += 1
        why['runs'] += 1
        if s[i1] - s[i0] + 5 > OVR_MAX: why['longer than OVR_MAX'] += 1; continue
        ja, jb = ref(i0, -1), ref(i1, +1)
        ba = ja is not None and h[i0] - h[ja] > JUMP_Z + OVR_GRADE * (s[i0] - s[ja])
        bb = jb is not None and h[i1] - h[jb] > JUMP_Z + OVR_GRADE * (s[jb] - s[i1])
        if (ja is not None and not ba) or (jb is not None and not bb): why['reachable from its own profile'] += 1; continue
        seg = np.arange(i0, i1 + 1)
        if ja is not None and jb is not None:
            line = h[ja] + (s[seg] - s[ja]) / max(s[jb] - s[ja], 1.0) * (h[jb] - h[ja])
            if not (h[seg] - line > OVR_STEP).all(): why['not clear of the line between its references'] += 1; continue
        own = set(wi[seg].tolist()); r = road[i0]; Lown = max(C['L'][k] for k in own); osm_deck = any(C['own_deck'][k] for k in own)
        mh = matched(seg, own, r, Lown); mt = mh.mean() >= 0.5
        if ja is None or jb is None:   # (one side or both unjudgeable: only the samples that ARE the road over it)
            flank = all(0 <= q < N and road[q] == r and v[q] == 3 for q in (i0 - 1, i1 + 1))
            if not mt: why['no own reference on a side, and not matched to the road over it'] += 1; continue
            if osm_deck and not (s[i1] - s[i0] + 5 <= OVR_ISLAND and flank and mh.all()):
                why['deck-tagged, no own reference on a side, not an island of the deck over it amid hidden road'] += 1; continue
            seg = seg[mh]
        hit = 'its reading is the deck of a road over it' if mt else None
        for k in (own if not hit else ()):   # a crossing near the run
            for cx, cz, other in C['cross'].get(k, []):
                if C['road_of_way'][other] == r or (osm_deck and C['L'][other] <= Lown): continue
                if np.min(np.hypot(x[seg] - cx, z[seg] - cz)) <= OVR_NEAR: hit = 'crossing'; break
            if hit: break
        if not hit:
            qa, qb = C['deck_tree'].query(shapely.points(x[seg], z[seg]), predicate='intersects')
            for b in qb.tolist():
                wk = C['deck_ways'][b]
                if wk >= 0 and (wk in own or C['road_of_way'][wk] == r): continue
                if osm_deck and C['deck_L'][b] <= Lown: continue
                hit = 'deck footprint' if wk >= 0 else 'railway bridge'; break
        if not hit and not osm_deck and shapely.contains_xy(C['struct'], x[seg], z[seg]).any(): hit = 'city structure polygon'
        if not hit: why['nothing else over it'] += 1; continue
        why['flagged: ' + hit] += 1; why['flagged samples'] += len(seg); out.append(seg)
        f2 = lambda q: None if q is None or not np.isfinite(q) else round(float(q), 2)
        over_road.recs.append(dict(i0=int(i0), i1=int(i1), road=int(r), way=int(C['way_id'][wi[i0]]), cls=int(M['cls'][i0]), len_m=round(float(s[i1] - s[i0] + 5), 1),
                                   reading_m=f2(np.median(h[seg])), dem_m=f2(np.median(dem[seg])), ref_a=None if ja is None else [round(float(s[i0] - s[ja]), 1), f2(h[ja])],
                                   ref_b=None if jb is None else [round(float(s[jb] - s[i1]), 1), f2(h[jb])], evidence=hit, x=round(float(x[i0]), 1), z=round(float(z[i0]), 1)))
    return (np.concatenate(out) if out else np.zeros(0, np.int64)), why


V_NAMES = ['no-data', 'seen-ground', 'seen-deck', 'hidden']
SRC_NAMES = ['none', 'pts-centre', 'pts-band', 'dem', 'pts-deck-centre', 'pts-deck-band']


def verdict(M, F):
    """the road's own surface at each sample, from the measured fields F; the tag class (M['cls']: 0 ground, 1 deck, 2 under,
    3 tunnel) only says which surface is its own. Returns verdict code, own height h, src code, flags dict."""
    N = len(M['cls']); cls = M['cls']; dem = F['dem']
    v = np.zeros(N, np.int8); h = np.full(N, np.nan, np.float32); src = np.zeros(N, np.int8)
    zc = F['zone']; has_pts = zc | (F['zone_b'] > 0)
    gC = (F['ng_c'] >= MIN_PTS) & np.isfinite(F['g_c']); gB = (F['ng_b'] >= MIN_PTS) & np.isfinite(F['g_b'])
    dC = np.isfinite(F['dc_top']) & (F['nd_c'] >= MIN_PTS); dB = np.isfinite(F['d_top']) & (F['nd_b'] >= MIN_PTS)
    gbest = np.where(gC, F['g_c'], F['g_b']); gsrc = np.where(gC, 1, 2); gany = gC | gB
    with np.errstate(invalid='ignore'):
        # something on top of the ground: a deck layer >= OVER_DECK over the ground (or DEM), or class-1 structure / canopy
        base = np.where(gany, gbest, dem)
        deck_over_g = (dB & (F['d_top'] > base + OVER_DECK)) | (dC & (F['dc_top'] > base + OVER_DECK))
        over_any = deck_over_g | (F['over1'] >= 5)
        # 0 ground / 2 under: own = ground; a deck under the cover (deck-tagged way that is under): own = the lower deck layer
        under_deck = (cls == 2) & (M['L'] > 0)
        for sel in [(cls == 0) | ((cls == 2) & ~under_deck)]:
            a = sel & gany; v[a] = 1; h[a] = gbest[a]; src[a] = gsrc[a]
            # (no ground in the scan but a deck at the centre: decided below, by continuity with a measured neighbour)
            b = np.zeros(N, bool)
            c = sel & ~gany & ~b & has_pts & (deck_over_g | over_any | dC | dB); v[c] = 3
            # outside the point zones (or none returned): open ground is the DEM
            d = sel & ~gany & ~b & ~c & np.isfinite(dem) & ((cls == 0) | ~has_pts) & (cls == 0); v[d] = 1; h[d] = dem[d]; src[d] = 3
        # 1 deck: own = the top deck layer (centre first); else ground; else hidden / no-data
        sel = cls == 1
        a = sel & dC; v[a] = 2; h[a] = F['dc_top'][a]; src[a] = 4
        b = sel & ~dC & dB; v[b] = 2; h[b] = F['d_top'][b]; src[b] = 5
        c = sel & ~dC & ~dB & gany; v[c] = 1; h[c] = gbest[c]; src[c] = gsrc[c]
        d = sel & ~dC & ~dB & ~gany & has_pts & (F['over1'] >= 5); v[d] = 3
        # deck under deck: own = the layer under the top
        sel = under_deck
        two = sel & np.isfinite(F['dc_low']) & (F['dc_top'] - F['dc_low'] > LAYER_GAP)   # (centre only: the band's second layer is often a road beside it)
        v[two] = 2; h[two] = F['dc_low'][two]; src[two] = 4
        a = sel & ~two & gany & ~deck_over_g; v[a] = 1; h[a] = gbest[a]; src[a] = gsrc[a]   # nothing over it after all
        c = sel & ~two & ~a & has_pts & (dC | dB | gany | (F['over1'] >= 5)); v[c] = 3
        # 3 tunnel: the ground the scan sees is the street over it; hidden wherever points exist, else no-data
        sel = cls == 3
        v[sel] = 3   # (with no points at all - under water, outside zones - covered by the tag's definition: flagged cover_unseen)
        # a deck runs on past its tag (or a ground-tagged road rides an untagged deck): a not-seen ground / deck sample whose
        # centre deck surface continues a neighbour's measured surface (deck or ground, within CONT m) is on that deck
        CONT = 1.0; road = M['road']
        same_n = np.r_[road[1:] == road[:-1], False]; same_p = np.r_[False, road[1:] == road[:-1]]
        cand = (((v == 0) | (v == 3)) | ((v == 1) & (src == 2))) & ((cls == 0) | (cls == 1)) & dC   # (band-only ground beside a deck end is the ground under / beside it)
        for _ in range(60):
            mv = (v == 2) | ((v == 1) & (src == 1))   # (a deck seen, or ground seen at the centre)
            hn = np.where(same_n & np.r_[mv[1:], False], np.r_[h[1:], np.nan], np.nan)
            hp = np.where(same_p & np.r_[False, mv[:-1]], np.r_[np.nan, h[:-1]], np.nan)
            ok = cand & ((np.abs(F['dc_top'] - hn) <= CONT) | (np.abs(F['dc_top'] - hp) <= CONT))
            if not ok.any(): break
            v[ok] = 2; h[ok] = F['dc_top'][ok]; src[ok] = 4; cand &= ~ok
    # the reading of what is over the road (before the zone-cut walk, which would otherwise start from it)
    h_over = np.full(N, np.nan, np.float32); over_road_ = np.zeros(N, bool)
    if OVER is not None:
        ii, why = over_road(M, v, h, dem, OVER)
        h_over[ii] = h[ii]; over_road_[ii] = True; v[ii] = 3; h[ii] = np.nan; src[ii] = 0
        verdict.over_why = why
    # a deck that runs on out of the fetched zone: the DEM-only samples after it are the ground under it, not the road.
    # Walk on (<= 100 m) from a seen-deck sample over DEM-only samples that sit > JUMP below / above the deck's last height
    # until one lands within JUMP of it; those become no-data (zone_cut: a point re-fetch is needed there)
    zone_cut = np.zeros(N, bool); road = M['road']
    with np.errstate(invalid='ignore'):
        same_n = np.r_[road[1:] == road[:-1], False]; dem_only = (v == 1) & (src == 3)
        starts = {1: np.flatnonzero((v == 2) & same_n & np.r_[dem_only[1:], False]),
                  -1: np.flatnonzero((v == 2) & np.r_[False, same_n[:-1]] & np.r_[False, dem_only[:-1]])}
        for step, idx in starts.items():   # (a plain loop: the candidates are few)
            for i in idx:
                j = i + step; d = 5.0
                while 0 <= j < N and road[j] == road[i] and dem_only[j] and d <= 100.0:
                    if abs(h[j] - h[i]) <= JUMP_Z + 0.06 * d: break   # (landed: within a 6% grade of the deck's last height)
                    zone_cut[j] = True; d += 5.0; j += step
    v[zone_cut] = 0; h[zone_cut] = np.nan; src[zone_cut] = 0
    cls3_unseen = (cls == 3) & ~(gC | gB | dC | dB | (F['n1_c'] > 0))
    # two surfaces mixed: consecutive measured samples of one road (5 m apart) more than JUMP apart (a 20% grade)
    JUMP = 1.0; road = M['road']; ms = (v == 1) | (v == 2)
    nxt = np.r_[road[1:] == road[:-1], False] & ms & np.r_[ms[1:], False]
    with np.errstate(invalid='ignore'): jmp = nxt & (np.abs(np.r_[h[1:], np.nan] - h) > JUMP)
    jump = jmp | np.r_[False, jmp[:-1]]
    flags = dict(over_road=over_road_, h_over=h_over, zone_cut=zone_cut, cover_unseen=cls3_unseen, jump=jump, deck_low=(v == 2) & (h - dem < DECK_MIN), over=over_any & (v == 1), dem_only=src == 3,
                 gdiff=np.where(v == 1, h - dem, np.nan).astype(np.float32))
    return v, h, src, flags


def main():
    t0 = time.time(); OUT.mkdir(exist_ok=True)
    args = sys.argv[1:]; only = None; workers = 3
    if '--blocks' in args: only = {tuple(map(int, b.split(','))) for b in args[args.index('--blocks') + 1].split(';')}
    if '--workers' in args: workers = int(args[args.index('--workers') + 1])
    global OVER
    M, ways, roads = sample_meta(); N = len(M['x'])
    if '--no-over' not in args: OVER = over_context(M, ways)
    print(f'{N} samples, meta {time.time() - t0:.1f}s', flush=True)
    if '--verdict-only' in args:   # (re-judge from the stored measured fields; nothing re-read)
        Z = np.load(OUT / 'observed.npz'); F = {k: Z[k] for k in ['dem', 'zone', 'zone_b', 'g_c', 'ng_c', 'g_b', 'ng_b', 'g_lo', 'd_top', 'd_top_n', 'd_low', 'd_low_n', 'n_dl', 'nd_b', 'dc_top', 'dc_top_n', 'dc_low', 'n_dc', 'nd_c', 'over1', 'n1_c', 'n_surf']}
        need = np.flatnonzero(F['zone'] | (F['zone_b'] > 0)); order = []; stats = json.load(open(OUT / 'blocks.json'))
        return finish(M, F, need, order, stats, t0)
    F = {'dem': dem_all(M['x'], M['z'])}
    print(f'dem {time.time() - t0:.1f}s', flush=True)
    F['zone'], F['zone_b'] = zones_at(M['x'], M['z'], M)
    print(f'zones {time.time() - t0:.1f}s, {F["zone"].sum()} samples in a zone, {(F["zone_b"] > 0).sum()} touching', flush=True)
    FIELDS = dict(g_c=np.float32, ng_c=np.int32, g_b=np.float32, ng_b=np.int32, g_lo=np.float32, d_top=np.float32, d_top_n=np.int16,
                  d_low=np.float32, d_low_n=np.int16, n_dl=np.int8, nd_b=np.int32, dc_top=np.float32, dc_top_n=np.int16,
                  dc_low=np.float32, n_dc=np.int8, nd_c=np.int32, over1=np.int32, n1_c=np.int32, n_surf=np.int8)
    for k, t in FIELDS.items(): F[k] = np.full(N, np.nan, t) if t == np.float32 else np.zeros(N, t)
    # blocks: samples touching a zone, grouped by the 2 km block of their centre
    need = np.flatnonzero(F['zone'] | (F['zone_b'] > 0))
    bi = np.floor(M['x'][need] / BLK).astype(np.int64); bj = np.floor(M['z'][need] / BLK).astype(np.int64)
    jobs = collections.defaultdict(list)
    for k, a, b in zip(need.tolist(), bi.tolist(), bj.tolist()): jobs[(a, b)].append(k)
    if only: jobs = {k: v for k, v in jobs.items() if k in only}
    def job(k):
        ii = np.array(jobs[k]); return (k, ii, M['x'][ii], M['z'][ii], M['tx'][ii], M['tz'][ii], M['hw'][ii], F['dem'][ii])
    order = sorted(jobs, key=lambda k: -len(jobs[k]))
    stats = []
    import multiprocessing as mp
    with mp.get_context('spawn').Pool(workers) as pool:
        for n_done, (key, ii, o, st) in enumerate(pool.imap_unordered(run_block, (job(k) for k in order)), 1):
            if o is not None:
                for k2, a in o.items(): F[k2][ii] = a
            stats.append(dict(block=list(key), **st))
            if n_done % 10 == 0 or n_done == len(order): print(f'  block {n_done}/{len(order)} {key} {st} {time.time() - t0:.0f}s', flush=True)
    return finish(M, F, need, order, stats, t0)


def finish(M, F, need, order, stats, t0):
    N = len(M['x'])
    v, h, src, fl = verdict(M, F)
    np.savez_compressed(OUT / 'observed.npz', verdict=v, h=h, src=src, verdict_names=np.array(V_NAMES), src_names=np.array(SRC_NAMES),
                        deck_low=fl['deck_low'], over=fl['over'], over_road=fl['over_road'], h_over=fl['h_over'], cover_unseen=fl['cover_unseen'], jump=fl['jump'], zone_cut=fl['zone_cut'], road=M['road'], s=M['s'].astype(np.float32), wi=M['wi'], cover=M['cover'], wlen=M['wlen'].astype(np.float32),
                        hw=M['hw'], L=M['L'], **{k: F[k] for k in F})
    nyc = np.isin(M['boro'], ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island'])
    CLS = ['ground', 'deck', 'under', 'tunnel']
    tab = collections.defaultdict(float)
    for c in range(4):
        for vv in range(4):
            m = nyc & (M['cls'] == c) & (v == vv); tab[f'{CLS[c]} -> {V_NAMES[vv]}'] = round(float(M['wlen'][m].sum()) / 1000, 2)
    srct = {SRC_NAMES[k]: round(float(M['wlen'][nyc & (src == k)].sum()) / 1000, 2) for k in range(len(SRC_NAMES))}
    gd = fl['gdiff'][nyc & (src == 1) & (M['cls'] == 0)]; gd = gd[np.isfinite(gd)]
    rep = dict(note='stage 1 observed: per road sample, what the 2017 scan saw; km = sum of sample length weights, five boroughs',
               tolerances=dict(cell_m=CELL, centre_window_m='3 x 3', band='along +-2 m, across +-min(half width, 8) m', layer_gap_m=LAYER_GAP,
                               ground_tol_m=GROUND_TOL, over1_m=OVER1, over_deck_m=OVER_DECK, deck_min_m=DECK_MIN, min_pts=MIN_PTS),
               samples=int(N), samples_nyc=int(nyc.sum()), samples_with_points_job=int(len(need)), blocks=len(stats),
               km_tag_class_to_verdict=dict(tab), km_by_src=srct,
               km_jump_flag=round(float(M['wlen'][nyc & fl['jump']].sum()) / 1000, 2), km_deck_low=round(float(M['wlen'][nyc & fl['deck_low']].sum()) / 1000, 2),
               km_zone_cut=round(float(M['wlen'][nyc & fl['zone_cut']].sum()) / 1000, 2),
               over_road=dict(rule='over_road(): a short deck-reading run the road\'s own profile cannot reach, under another structure -> hidden',
                              samples=int(fl['over_road'].sum()), samples_nyc=int((nyc & fl['over_road']).sum()), km_nyc=round(float(M['wlen'][nyc & fl['over_road']].sum()) / 1000, 2),
                              runs=dict(getattr(verdict, 'over_why', {}))),
               km_tunnel_cover_unseen=round(float(M['wlen'][nyc & fl['cover_unseen']].sum()) / 1000, 2),
               ground_minus_dem_centre_m=dict(n=int(len(gd)), median=round(float(np.median(gd)), 3) if len(gd) else None,
                                              p05=round(float(np.percentile(gd, 5)), 3) if len(gd) else None, p95=round(float(np.percentile(gd, 95)), 3) if len(gd) else None,
                                              within_0_1=round(float(np.mean(np.abs(gd) <= 0.1)), 3) if len(gd) else None),
               block_seconds_sum=round(sum(s['s'] for s in stats), 1), seconds=round(time.time() - t0, 1))
    json.dump(rep, open(OUT / 'observed_report.json', 'w'), indent=1); json.dump(stats, open(OUT / 'blocks.json', 'w'))
    json.dump(dict(note='over_road(): runs of deck readings that are what is over the road (now hidden; h_over in observed.npz keeps the reading)',
                   runs=getattr(over_road, 'recs', [])), open(OUT / 'over_road.json', 'w'), indent=0)
    print(json.dumps(rep, indent=1)); print(f'done {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
