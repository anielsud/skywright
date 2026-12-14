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
profile cannot reach it, something else is over it) is hidden, its reading kept as h_over (flag over_road). So is a reading just
past a hidden stretch that is what is over the road there (over_end(): the street over a tunnel portal, the deck a road dives
under), its reading kept as h_end (flag over_end; records in observed/over_end.json). end_fixes() and over_node() drop the
other false readings at a hidden stretch's end and at a node where hidden roads meet (reading kept as h_fix, rule as end_fix;
records in observed/end_fix.json).

Output: observed/observed.npz (aligned with samples.npz), observed/observed_report.json, over_road.json, over_end.json.
Run: <venv python> -I observed.py [--blocks i,j;...] [--workers 3] [--verdict-only] [--no-over] [--no-end]
  [--no-fix] [--no-node]
  (OBS_DIR=<dir under the city cache, or absolute>: write there instead of observed/; with --verdict-only, OBS_IN=<dir> reads
  the measured fields from another run's directory)
"""
import json, math, os, pickle, sys, time, collections
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import city  # noqa: E402

NET = city.ROOT / 'network'
OUT = city.ROOT / os.environ.get('OBS_DIR', 'observed')   # (OBS_DIR: another output directory, e.g. a side run beside the live one)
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
# the reading of what is over the road at a hidden stretch's end (over_end(); 2026-12-13): at a tunnel portal or where a road
# dives under a deck or a street, the first samples past the hidden stretch often read the thing over it (the street over the
# portal, the headwall, the deck), not the road
END_REACH = 25.0      # m: such readings only this far past the stretch's last hidden sample (along the road and across road-end joins)
END_STEP = 2.0        # m: the reading stands at least this far above the road's own profile carried in from further out (40% in 5 m)
END_TOL = 1.0         # m: it matches a reading of what is over the hidden road within this; the road's own lower surface matches the profile within this
END_CONT = 1.0        # m: the road's own profile further out: two measured samples 2-15 m apart within this + END_GRADE x distance
END_GRADE = 0.10      # that profile's grade, carried back toward the stretch, is clamped to this
END_PTS_R = 3.0       # m: the road's own surface seen lower down: class 2 / 17 points this close to the sample ...
END_PTS_N = 3         # ... at least this many, within END_TOL of the profile
# the other readings at a hidden stretch's end that are not the road (end_fixes(); 2026-12-13, night): the ground UNDER a road
# on a deck (under_end), the rim of a cut BESIDE the road (beside_end), what is over the road where the road's own surface is
# seen on both sides but not under the reading (over_both); same walk, same END_* tolerances as over_end
UND_REACH = 40.0      # m: under_end(): the road's own deck profile may be this far from the stretch end (across hidden samples)
OB_REACH = 60.0       # m: over_both(): the road's own profile on each side of the stretch may be this far out
OB_GRADE = 0.08       # over_both(): the line between the two profiles is no steeper than this
END_FIX = ['', 'under_end', 'beside_end', 'over_both', 'zone_cut_gap', 'over_node']   # (observed.npz end_fix codes)
# the reading AT a network node that is what is over the road there (over_node(); 2026-12-14): where the roads meeting at a
# node all dive under something (a street over a tunnel, a deck), the node's own sample can read that surface while no road
# arriving there can reach it; over_end() and end_fixes() miss it when the roads end at the node (no profile beyond it)
NODE_R = 3.0          # m: a road's sample this close to the node (along the road) is the node's reading
NODE_ISL = 10.0       # m: readings continuing it (within END_TOL) this far out along an arm are dropped with it
NODE_REACH = 60.0     # m: each arm's own profile within this of the node (along the road and across road-end joins)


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
    bored = np.array([str(w['tags'].get('tunnel') or 'no') != 'no' for w in ways])[wi]   # (OSM tunnel=*: a bored tunnel, not only covered)
    return dict(road=road, s=s, x=x, z=z, cls=S['cls'], hidden=S['hidden'], wi=wi, cover=cov, hw=hw, tx=tx, tz=tz, wlen=wlen,
                boro=boro, L=L, bored=bored), ways, roads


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


def _end_graph(M):
    """per road its sample range (st, en), and paths(i, d, dist, cap, seen): the sample paths outward from sample i (exclusive),
    direction d along its road and across road-end joins (node identity by the end sample's coordinates, 0.05 m): [[(index, m)]]"""
    road, s, x, z = M['road'], M['s'], M['x'], M['z']; N = len(road)
    st = np.r_[0, np.flatnonzero(np.diff(road)) + 1]; en = np.r_[st[1:], N]
    key = lambda i: (round(float(x[i]) * 20), round(float(z[i]) * 20))
    ends = collections.defaultdict(list)
    for r, (a, b) in enumerate(zip(st, en)): ends[key(a)].append((r, a, +1)); ends[key(b - 1)].append((r, b - 1, -1))
    def paths(i, d, dist, cap, seen):
        r = road[i]; a, b = st[r], en[r]; cur = []; j = i + d; last = i
        while a <= j < b:
            dist += abs(s[j] - s[last]); last = j
            if dist > cap: return [cur]
            cur.append((j, dist)); j += d
        br = [(r2, k, d2) for r2, k, d2 in ends[key(last)] if r2 != r and (r2, k) not in seen]
        if not br: return [cur]
        return [cur + [(k, dist)] + p for r2, k, d2 in br for p in paths(k, d2, dist, cap, seen | {(r2, k), (r, last)})]
    return st, en, paths


def over_end(M, v, h, src, F, h_over, over_flag):
    """the measured samples just past a hidden stretch that read what is over the road there, not the road (2026-12-13): at a
    tunnel portal the street or headwall over it, where a road dives under a deck or a street that deck. From the stretch's last
    hidden sample, walk outward along the road (and across road-end joins into the roads that meet there: the ramps at a portal)
    up to END_REACH. The road's own profile there is the first measured scan sample >= 2 m out (DEM-only only on a ground-tagged
    road; not within END_TOL of the reading over the hidden road that the first reading out matches, see (b): a run of such
    readings is walked past) with a second one 2-15 m beyond it within END_CONT + END_GRADE x distance: a line fitted to it and
    the consistent measured samples within 15 m beyond it (grade clamped to END_GRADE), carried back toward the stretch. Walking outward from the stretch, each measured sample before that profile is dropped while ALL of:
      (a) it stands >= END_STEP above the profile;
      (b) it is within END_TOL of a reading of what is over the hidden road at the stretch's last two hidden samples (their
          ground: the street over a tunnel; their deck layers; the over_road() reading), those samples tagged ground, under or
          tunnel (a deck-tagged hidden sample only when over_road() flagged it: its deck reading may be its own deck);
      (c) the road's own surface is seen lower down at the sample, within END_TOL of the profile: the band's lowest ground cell,
          the deck layer under the top (band or centre), or >= END_PTS_N class 2 / 17 points within END_PTS_R m; or, for a
          ground-class reading only, the bare-earth DEM there is >= END_STEP below the reading (the reading is no bare earth);
    and the walk stops at the first sample that fails. A sample on several paths (before a junction) is dropped only when no
    path keeps it. Returns (sample indices, records, reasons Counter)."""
    road, s, x, z, cls = M['road'], M['s'], M['x'], M['z'], M['cls']; N = len(v)
    st, en, paths = _end_graph(M)
    meas = ((v == 1) | (v == 2)) & np.isfinite(h); ns = (v == 0) | (v == 3)
    def low_pts(c, prof):
        p = city.points((x[c] - END_PTS_R, z[c] - END_PTS_R, x[c] + END_PTS_R, z[c] + END_PTS_R))
        if not len(p['x']): return False
        m = np.isin(p['cls'], (2, 17)) & (np.hypot(p['x'] - x[c], p['z'] - z[c]) <= END_PTS_R) & (np.abs(p['y'] - prof) <= END_TOL)
        return int(m.sum()) >= END_PTS_N
    votes = collections.defaultdict(lambda: [0, 0]); recs = {}; why = collections.Counter()
    f2 = lambda q: round(float(q), 2)
    edge = np.flatnonzero(ns & ~np.r_[False, ns[:-1] & (road[1:] == road[:-1])])
    for i0 in edge:
        i1 = i0
        while i1 + 1 < N and ns[i1 + 1] and road[i1 + 1] == road[i0]: i1 += 1
        for nb, d in ((i0, -1), (i1, +1)):
            if v[nb] != 3: continue
            inner = [k for k in (nb, nb - d) if st[road[nb]] <= k < en[road[nb]] and v[k] == 3 and (cls[k] != 1 or over_flag[k])]
            tops = [float(q) for k in inner for q in (F['g_c'][k], F['g_b'][k], F['dc_top'][k], F['d_top'][k], h_over[k]) if np.isfinite(q)]
            why['stretch ends at a hidden sample'] += 1
            if not tops: why['no reading of what is over the hidden road'] += 1; continue
            for P in paths(nb, d, 0.0, END_REACH + 20.0, frozenset()):
                m0 = next((c for c, _ in P if meas[c]), None)
                if m0 is None: continue
                T0 = min(tops, key=lambda T: abs(T - h[m0]))   # (the surface over the road that the first reading out may be)
                if abs(h[m0] - T0) > END_TOL: continue
                t = tn = None
                for q in range(1, len(P)):
                    j, dj = P[q]
                    if dj > END_REACH: break
                    if not meas[j] or dj < 2.0 or (src[j] == 3 and cls[j] != 0): continue
                    if abs(h[j] - T0) <= END_TOL: continue   # (more readings of that surface are no profile: a run of them is walked past)
                    for q2 in range(q + 1, len(P)):
                        k, dk = P[q2]
                        if dk - dj > 15.0: break
                        if meas[k] and dk - dj >= 2.0:
                            if abs(h[k] - h[j]) <= END_CONT + END_GRADE * (dk - dj): t, tn = q, q2
                            break
                    if t is not None: break
                if t is None: continue
                j, dj = P[t]
                # (the profile: a line fitted to the consistent measured samples within 15 m beyond its first one, grade clamped)
                cs = [(dq, float(h[q])) for q, dq in P[t:] if meas[q] and dq - dj <= 15.0 and abs(h[q] - h[j]) <= END_CONT + END_GRADE * (dq - dj)]
                dd_, hh_ = np.array(cs).T; gf, b0 = np.polyfit(dd_, hh_, 1)
                g = float(np.clip(gf, -END_GRADE, END_GRADE)); hj = float(b0 + gf * dj)
                for q in range(t):
                    c, dc = P[q]
                    if not meas[c]: continue
                    prof = hj - g * (dj - dc)
                    lows = [float(L) for L in (F['g_lo'][c], F['dc_low'][c], F['d_low'][c]) if np.isfinite(L)]
                    a_ = h[c] - prof >= END_STEP
                    top = min(tops, key=lambda T: abs(T - h[c])); b_ = abs(h[c] - top) <= END_TOL
                    lower = None
                    if a_ and b_:
                        if any(abs(L - prof) <= END_TOL for L in lows): lower = 'a lower surface in the cells'
                        elif low_pts(c, prof): lower = "scan points at the road's own level"
                        elif src[c] in (1, 2) and np.isfinite(F['dem'][c]) and h[c] - F['dem'][c] >= END_STEP: lower = 'the bare-earth DEM well below this ground reading'
                    ok = lower is not None
                    votes[c][0 if ok else 1] += 1
                    if ok and c not in recs:
                        recs[c] = dict(i=int(c), road=int(road[c]), run_road=int(road[nb]), hidden_end=int(nb), dist_m=round(float(dc), 1), reading_m=f2(h[c]),
                                       own_profile_m=f2(prof), over_hidden_m=f2(top), dem_m=None if not np.isfinite(F['dem'][c]) else f2(F['dem'][c]),
                                       reading=('a deck reading' if src[c] >= 4 else 'a ground reading'), lower=lower,
                                       hidden=('bored tunnel' if M['bored'][nb] else 'covered' if cls[nb] == 3 else 'under a structure' if cls[nb] == 2 else 'ground road under something'),
                                       joined=bool(road[c] != road[nb]), x=round(float(x[c]), 1), z=round(float(z[c]), 1))
                    if not ok: break
    rel = np.array(sorted(c for c, (a, b) in votes.items() if a and not b), np.int64)
    why['kept: another path through a junction keeps it'] = sum(1 for c, (a, b) in votes.items() if a and b)
    why['dropped samples'] = len(rel); why['stretch ends with a dropped reading'] = len({recs[int(c)]['hidden_end'] for c in rel})
    return rel, [recs[int(c)] for c in rel], why


def _profile(P, meas, h, src, cls, reach, ok=lambda j: True, start=2.0):
    """the road's own profile along path P [(index, m)]: the first measured sample j at >= start m with ok(j) (DEM-only only on a
    ground-tagged road) and a second measured sample 2-15 m beyond it within END_CONT + END_GRADE x distance; a line fitted to it
    and the consistent measured samples within 15 m beyond (grade clamped to END_GRADE). Returns (position in P, m, height at
    j, grade) or None. (The same finder as over_end()'s, with the skip rule passed in.)"""
    for q in range(len(P)):
        j, dj = P[q]
        if dj > reach: return None
        if not meas[j] or dj < start or (src[j] == 3 and cls[j] != 0) or not ok(j): continue
        for q2 in range(q + 1, len(P)):
            k, dk = P[q2]
            if dk - dj > 15.0: break
            if meas[k] and dk - dj >= 2.0:
                if abs(h[k] - h[j]) <= END_CONT + END_GRADE * (dk - dj):
                    cs = [(dq, float(h[i])) for i, dq in P[q:] if meas[i] and dq - dj <= 15.0 and abs(h[i] - h[j]) <= END_CONT + END_GRADE * (dq - dj)]
                    dd_, hh_ = np.array(cs).T; gf, b0 = np.polyfit(dd_, hh_, 1)
                    return q, dj, float(b0 + gf * dj), float(np.clip(gf, -END_GRADE, END_GRADE))
                break
    return None


def end_fixes(M, v, h, src, F, over_end_):
    """the other readings at a hidden stretch's end that are not the road (2026-12-13, night), after over_end(); each rule walks
    outward from the stretch's last hidden sample like over_end() (along the road and across road-end joins), drops while its
    tests hold and stops at the first measured sample that fails; a sample on several paths is dropped only when no path keeps it.
    Applied in this order, each on the verdicts the previous ones left:
      over_both   what is over the road, where the road's own surface is seen on BOTH sides of the stretch but not under the
                  reading (a middle deck between two decks, an elevated train over a deck-tagged street, a longer run of readings
                  of the deck above): the road's own profile on the near side (the first consistent pair of readings within
                  OB_REACH that are not readings of what is over the hidden road) and on the far side of the stretch (the same,
                  walking out from its other end) meet on a line no steeper than OB_GRADE; every reading between the stretch and
                  the near profile that stands >= END_STEP above that line and within END_TOL of what is over the hidden road
                  (over_end()'s (b), any tag) is dropped; readings within END_TOL of the line are the road's own and are walked past.
      under_end   the ground under a road on a deck (or a ramp climbing onto one): a ground reading (centre or band) at the bare
                  earth (within GROUND_TOL of the DEM), within END_REACH of the stretch, >= END_STEP BELOW the road's own deck
                  profile (the first consistent pair of deck readings on a deck-tagged sample, within UND_REACH outward past the
                  reading, or across the hidden stretch on its far side, whichever is nearer), with a scan deck layer at the
                  reading itself (centre or band, top or the one below it) within END_TOL of that profile: the road's own deck
                  is seen over the ground reading.
      beside_end  the rim of a cut beside the road: a band-only ground reading (no ground at the centre; the band keeps only cells
                  within GROUND_TOL of the DEM, and here the DEM is the rim) within END_REACH of the stretch, >= END_STEP above
                  the road's own profile further out (over_end()'s finder), with the band's lowest ground cell within END_TOL of
                  that profile: the road's own surface is seen lower in the band.
    under_end skips a stretch whose end over_end() dropped (the two would disagree), and drops only an island: when the next
    reading past the dropped ones (within END_REACH), or the first reading on the far side of the hidden stretch (at <= OB_GRADE,
    and nearer their level than the deck profile carried out to it), carries them on at their level, they are a ground road of
    their own.
    over_both drops a reading only when it also stands >= END_STEP above each side's profile carried on at its own grade (a
    reading that continues either side, e.g. a ramp climbing onto the deck, is the road), and a path whose two profiles do not
    meet keeps its readings. Returns {rule: (sample indices, records)} and a reasons Counter."""
    road, s, x, z, cls = M['road'], M['s'], M['x'], M['z'], M['cls']; N = len(v)
    st, en, paths = _end_graph(M); dem = F['dem']; v = v.copy(); out = {}; why = collections.Counter()
    f2 = lambda q: None if q is None or not np.isfinite(q) else round(float(q), 2)
    def stretch_ends(v):
        ns = (v == 0) | (v == 3)
        for i0 in np.flatnonzero(ns & ~np.r_[False, ns[:-1] & (road[1:] == road[:-1])]):
            i1 = i0
            while i1 + 1 < N and ns[i1 + 1] and road[i1 + 1] == road[i0]: i1 += 1
            for nb, d, other in ((i0, -1, i1), (i1, +1, i0)):
                if v[nb] == 3: yield nb, d, other
    def tops_at(nb, d, v):
        inner = [k for k in (nb, nb - d) if st[road[nb]] <= k < en[road[nb]] and v[k] == 3]
        return [float(q) for k in inner for q in (F['g_c'][k], F['g_b'][k], F['dc_top'][k], F['d_top'][k]) if np.isfinite(q)]
    def finish(rule, votes, recs):
        rel = np.array(sorted(c for c, (a, b) in votes.items() if a and not b), np.int64)
        why[f'{rule}: kept, another path through a junction keeps it'] = sum(1 for c, (a, b) in votes.items() if a and b)
        why[f'{rule}: dropped samples'] = len(rel); why[f'{rule}: stretch ends with a dropped reading'] = len({recs[int(c)]['hidden_end'] for c in rel})
        out[rule] = (rel, [recs[int(c)] for c in rel]); v[rel] = 3
    def rec(rule, c, nb, dc, prof, evidence, **kw):
        return dict(i=int(c), rule=rule, road=int(road[c]), run_road=int(road[nb]), hidden_end=int(nb), dist_m=round(float(dc), 1), reading_m=f2(h[c]),
                    own_profile_m=f2(prof), dem_m=f2(dem[c]), reading=('a deck reading' if src[c] >= 4 else 'a DEM reading' if src[c] == 3 else 'a ground reading'),
                    evidence=evidence, hidden=('bored tunnel' if M['bored'][nb] else ['ground road under something', 'deck', 'under a structure', 'covered'][int(cls[nb])]),
                    joined=bool(road[c] != road[nb]), x=round(float(x[c]), 1), z=round(float(z[c]), 1), **kw)
    # ---- over_both
    meas = ((v == 1) | (v == 2)) & np.isfinite(h); votes = collections.defaultdict(lambda: [0, 0]); recs = {}
    for nb, d, nb2 in stretch_ends(v):
        tops = tops_at(nb, d, v)
        if not tops: continue
        why['over_both: stretch ends with a reading over the hidden road'] += 1
        off_top = lambda j: min(abs(h[j] - T) for T in tops) > END_TOL
        L = abs(float(s[nb2] - s[nb]))
        far = [p for P2 in paths(nb2, -d, 0.0, OB_REACH + 20.0, frozenset()) for p in [_profile(P2, meas, h, src, cls, OB_REACH, off_top)] if p is not None]
        if not far: continue
        for P in paths(nb, d, 0.0, OB_REACH + 20.0, frozenset()):
            m0 = next((q for q, (c, _) in enumerate(P) if meas[c]), None)
            if m0 is None or not (P[m0][1] <= END_REACH and not off_top(P[m0][0])): continue
            near = _profile(P, meas, h, src, cls, OB_REACH, off_top)
            if near is None: continue
            t, dj, hj, gj = near
            if any(abs(hj - hk) > OB_GRADE * (dj + L + dk) for _, dk, hk, _ in far):   # (every far path: past a junction they differ)
                why['over_both: the two profiles do not meet on a plausible line'] += 1
                for c, _ in P[:t]:
                    if meas[c]: votes[c][1] += 1   # (this path's own profile does not back a drop: it keeps the readings)
                continue
            _, dk, hk, gk = min(far, key=lambda p: p[1]); G = dj + L + dk
            for q in range(t):
                c, dc = P[q]
                if not meas[c]: continue
                line = hk + (hj - hk) * (dc + L + dk) / G
                if abs(h[c] - line) <= END_TOL: continue   # (the road's own reading: walked past)
                top = min(tops, key=lambda T: abs(T - h[c]))
                # (above the line AND above each profile carried on at its own grade: a reading that continues either side's
                # own profile, e.g. a ramp climbing onto the deck, is the road)
                ok = (h[c] - line >= END_STEP and h[c] - (hj - gj * (dj - dc)) >= END_STEP and h[c] - (hk - gk * (dk + L + dc)) >= END_STEP
                      and abs(h[c] - top) <= END_TOL)
                votes[c][0 if ok else 1] += 1
                if ok and c not in recs: recs[c] = rec('over_both', c, nb, dc, line, "the road's own profile on both sides of the stretch, the reading over it",
                                                       over_hidden_m=f2(top), near_m=[round(float(dj), 1), f2(hj)], far_m=[round(float(dk + L), 1), f2(hk)])
                if not ok: break
    finish('over_both', votes, recs)
    # ---- under_end
    meas = ((v == 1) | (v == 2)) & np.isfinite(h); votes = collections.defaultdict(lambda: [0, 0]); recs = {}
    own_deck = lambda j: v[j] == 2 and cls[j] == 1
    with np.errstate(invalid='ignore'): gnd = meas & np.isin(src, (1, 2)) & (~np.isfinite(dem) | (np.abs(h - dem) <= GROUND_TOL))
    for nb, d, nb2 in stretch_ends(v):
        if over_end_[nb]: why['under_end: the stretch end is a reading over_end() dropped (the two rules would disagree)'] += 1; continue
        for P in paths(nb, d, 0.0, UND_REACH + 20.0, frozenset()):
            m0 = next((q for q, (c, _) in enumerate(P) if meas[c]), None)
            if m0 is None or P[m0][1] > END_REACH or not gnd[P[m0][0]]: continue
            why['under_end: stretch ends with a ground reading'] += 1
            near = _profile(P, meas, h, src, cls, UND_REACH, own_deck, start=0.0)
            acr = [p + (P2,) for P2 in paths(nb, -d, 0.0, UND_REACH + 20.0, frozenset()) for p in [_profile(P2, meas, h, src, cls, UND_REACH, own_deck, start=0.0)] if p is not None]
            # (the nearer of the two; across the stretch the profile is carried back over it to the reading: distance dj + dc)
            cand = ([('out', near[1], near)] if near else []) + [('across', a[1], a) for a in acr]
            if not cand: why['under_end: no deck profile of its own near'] += 1; continue
            side, _, best = min(cand, key=lambda q: q[1]); t, dj, hj, g = best[:4]
            stop = t if side == 'out' else len(P); hit = []; qh = None
            for q in range(stop):
                c, dc = P[q]
                if dc > END_REACH: break
                if not meas[c]: continue
                prof = hj - g * (dj - dc) if side == 'out' else hj - g * (dj + dc)
                lays = [float(Q) for Q in (F['dc_top'][c], F['dc_low'][c], F['d_top'][c], F['d_low'][c]) if np.isfinite(Q)]
                ok = gnd[c] and prof - h[c] >= END_STEP and any(abs(Q - prof) <= END_TOL for Q in lays)
                if not ok: votes[c][1] += 1; break
                hit.append((c, dc, prof, lays)); qh = q
            # (an island only: the next reading past the dropped ones, within END_REACH of the last, must not carry them on; else
            # they are a ground road of their own that runs on beside / under the deck)
            if hit:
                cl, dl_ = hit[-1][0], hit[-1][1]
                nx = next(((c, dc) for c, dc in P[qh + 1:] if meas[c]), None)
                # (... nor the first reading on the far side of the hidden stretch, at a plausible grade: a ground road that runs
                # on under the deck at its own level, the deck beside or over it)
                fr = [next(((c, dc) for c, dc in P2 if meas[c]), None) for P2 in paths(nb, -d, 0.0, OB_REACH, frozenset())]
                c0, d0 = hit[0][0], hit[0][1]
                if nx is not None and nx[1] - dl_ <= END_REACH and abs(h[nx[0]] - h[cl]) <= END_CONT + END_GRADE * (nx[1] - dl_):
                    why['under_end: the readings run on at their own level (not an island)'] += 1
                    for c, *_ in hit: votes[c][1] += 1
                    hit = []
                elif any(f is not None and abs(h[f[0]] - h[c0]) <= END_CONT + OB_GRADE * (f[1] + d0)
                         and abs(h[f[0]] - h[c0]) < abs(h[f[0]] - ((hj - g * (dj + f[1])) if side == 'out' else (hj + g * (f[1] - dj)))) for f in fr):
                    # (the far reading is nearer the ground reading's level than the deck profile carried out to it)
                    why['under_end: the readings carry on across the hidden stretch at their own level'] += 1
                    for c, *_ in hit: votes[c][1] += 1
                    hit = []
            for c, dc, prof, lays in hit:
                votes[c][0] += 1
                if c not in recs: recs[c] = rec('under_end', c, nb, dc, prof, f"the road's own deck seen over it ({side} the stretch)", deck_layer_m=f2(min(lays, key=lambda Q: abs(Q - prof))))
    finish('under_end', votes, recs)
    # ---- beside_end
    meas = ((v == 1) | (v == 2)) & np.isfinite(h); votes = collections.defaultdict(lambda: [0, 0]); recs = {}
    for nb, d, nb2 in stretch_ends(v):
        for P in paths(nb, d, 0.0, END_REACH + 20.0, frozenset()):
            m0 = next((q for q, (c, _) in enumerate(P) if meas[c]), None)
            if m0 is None or P[m0][1] > END_REACH or src[P[m0][0]] != 2: continue
            why['beside_end: stretch ends with a band-only ground reading'] += 1
            pr = _profile(P, meas, h, src, cls, END_REACH)
            if pr is None: continue
            t, dj, hj, g = pr
            for q in range(t):
                c, dc = P[q]
                if not meas[c]: continue
                prof = hj - g * (dj - dc)
                ok = src[c] == 2 and h[c] - prof >= END_STEP and np.isfinite(F['g_lo'][c]) and abs(F['g_lo'][c] - prof) <= END_TOL
                votes[c][0 if ok else 1] += 1
                if ok and c not in recs: recs[c] = rec('beside_end', c, nb, dc, prof, "the band's lowest ground cell at the road's own level", g_lo_m=f2(F['g_lo'][c]))
                if not ok: break
    finish('beside_end', votes, recs)
    return out, why


NODES = None   # node_incidence(), set by main() before verdict()


def node_incidence(ways, roads):
    """{OSM node index: {road: station of the node along the road (m)}} for the nodes where ways meet or a way ends (junctions,
    plain joins, dead ends; not a way's inner nodes)"""
    nw = collections.Counter(); inc = collections.defaultdict(dict)
    for w in ways:
        nid = w['nidx'].tolist(); nw.update(set(nid)); nw[nid[0]] += 1; nw[nid[-1]] += 1   # (a way end counts as a meeting)
    for r, seq in enumerate(roads):
        off = 0.0
        for i, fwd in seq:
            w = ways[i]; d = np.r_[0, np.cumsum(np.hypot(np.diff(w['x']), np.diff(w['z'])))]
            if d[-1] > 0: d = d * (w['len'] / d[-1])
            if not fwd: d = w['len'] - d
            for n, dd in zip(w['nidx'].tolist(), d.tolist()):
                if nw[n] >= 2: inc[n].setdefault(r, off + dd)
            off += w['len']
    return inc


def over_node(M, v, h, src, F, h_over, over_flag, inc):
    """the reading AT a network node (a junction, a plain join or a dead end) that is what is over the road there (2026-12-14):
    e.g. Morris Avenue and East 175th Street both end at one node under the Grand Concourse, both arrive hidden from about 16 m,
    and the node's sample reads the Concourse (30.7 m). The node's reading is the nearest sample of a road through or ending at
    the node, within NODE_R of it, with the readings continuing it (within END_TOL) up to NODE_ISL out along the roads; every
    other road's sample at the node must be one of them or unmeasured. Arms: each road through the node gives two, each road
    ending there one, carried across road-end joins (a sample on several paths: every path must agree). Dropped when ALL hold:
      (a) at least one arm arrives hidden (its first sample past the readings is hidden), and the reading is within END_TOL of
          what the scan reads over a hidden arm's first two hidden samples (over_end()'s (b): their ground, their deck layers,
          the over_road() reading; tagged ground, under or tunnel, a deck-tagged one only when over_road() flagged it);
      (b) every arm's own profile (_profile(): the first consistent pair of measured readings past the node's readings, not
          readings of what is over that arm, within NODE_REACH) stands >= END_STEP + OB_GRADE x its distance below the reading:
          no road reaches the reading from any side at a plausible grade. An arm with no profile within reach counts only when
          it is hidden and the reading matches what is over it (a long tunnel); at least one arm has a profile.
    Returns (sample indices, records, reasons Counter)."""
    road, s, x, z, cls = M['road'], M['s'], M['x'], M['z'], M['cls']; N = len(v)
    st, en, paths = _end_graph(M)
    meas = ((v == 1) | (v == 2)) & np.isfinite(h); why = collections.Counter(); drop = {}
    f2 = lambda q: None if q is None or not np.isfinite(q) else round(float(q), 2)
    def tops_of(P, q):
        return [float(t) for k in {P[q][0], P[min(q + 1, len(P) - 1)][0]} if v[k] == 3 and (cls[k] != 1 or over_flag[k])
                for t in (F['g_c'][k], F['g_b'][k], F['dc_top'][k], F['d_top'][k], h_over[k]) if np.isfinite(t)]
    for n, rs in inc.items():
        near = []
        for r, sn in rs.items():
            a, b = st[r], en[r]; k = a + int(np.argmin(np.abs(s[a:b] - sn))); near.append((r, sn, k, abs(float(s[k] - sn))))
        at = [(k, dd) for r, sn, k, dd in near if dd <= NODE_R and meas[k]]
        if not at: continue
        if not any((v[max(st[r], k - 3):min(en[r], k + 4)] == 3).any() for r, sn, k, dd in near): continue
        why['nodes with a reading and hidden road near'] += 1
        c0 = min(at, key=lambda q: q[1])[0]; h0 = float(h[c0])
        if any(abs(h[k] - h0) > END_TOL for k, _ in at): why['kept: a road seen at the node at another height'] += 1; continue
        isl = {k for k, _ in at}; arms = []
        for r, sn, k, dd in near:
            a, b = st[r], en[r]
            for d in (-1, +1):
                j = (np.searchsorted(s[a:b], sn - 0.5, 'left') - 1 + a) if d < 0 else (np.searchsorted(s[a:b], sn + 0.5, 'right') + a)
                P0 = []
                while a <= j < b:
                    if j not in isl or abs(float(s[j] - sn)) > NODE_R: P0.append((int(j), abs(float(s[j] - sn))))
                    j += d
                if not P0: continue
                ext = paths(P0[-1][0], d, P0[-1][1], NODE_REACH + 20.0, frozenset({(int(r), P0[-1][0])})) if P0[-1][1] < NODE_REACH + 20.0 else []
                arms.append((int(r), d, [P0 + p for p in ext if p] or [P0]))
        bad = None; info = []; matched = []
        for r, d, Ps in arms:
            for P in Ps:
                q = 0
                while q < len(P) and P[q][1] <= NODE_ISL and meas[P[q][0]] and abs(h[P[q][0]] - h0) <= END_TOL: isl.add(P[q][0]); q += 1
                if q >= len(P): bad = 'kept: an arm ends within the node\'s readings'; break
                j, dj = P[q]; hid = v[j] == 3; tops = tops_of(P, q) if hid else []
                off_top = lambda jx, tops=tops: not tops or min(abs(h[jx] - t) for t in tops) > END_TOL
                pr = _profile(P, meas, h, src, cls, NODE_REACH, lambda jx, off_top=off_top: jx not in isl and off_top(jx), start=dj)
                over = hid and any(abs(h0 - t) <= END_TOL for t in tops)
                if over: matched += [t for t in tops if abs(h0 - t) <= END_TOL]
                if pr is None:
                    if not over: bad = 'kept: an arm with no profile of its own within reach'; break
                    info.append(dict(road=r, arm='hidden', first_m=round(dj, 1), profile=None)); continue
                t, dp, hp, gp = pr
                info.append(dict(road=r, arm='hidden' if hid else 'seen', first_m=round(dj, 1), profile=[round(dp, 1), f2(hp)]))
                if h0 - (hp + OB_GRADE * dp) < END_STEP: bad = 'kept: an arm\'s own profile reaches the reading'; break
            if bad: break
        if bad: why[bad] += 1; continue
        if not any(a_['arm'] == 'hidden' for a_ in info): why['kept: no arm arrives hidden'] += 1; continue
        if not matched: why['kept: the reading is not what is over a hidden arm'] += 1; continue
        if not any(a_['profile'] for a_ in info): why['kept: no arm has a profile of its own'] += 1; continue
        why['dropped: nodes'] += 1
        top = min(matched, key=lambda t: abs(t - h0))
        for c in sorted(isl):
            if c in drop: continue
            drop[c] = dict(i=int(c), rule='over_node', road=int(road[c]), node=int(n), node_reading=int(c0), reading_m=f2(h[c]), over_hidden_m=f2(top), dem_m=f2(F['dem'][c]),
                           reading=('a deck reading' if src[c] >= 4 else 'a DEM reading' if src[c] == 3 else 'a ground reading'),
                           evidence='the reading at a node is what is over the hidden roads there; no road arriving reaches it',
                           arms=info, x=round(float(x[c]), 1), z=round(float(z[c]), 1))
    rel = np.array(sorted(drop), np.int64); why['dropped samples'] = len(rel)
    return rel, [drop[int(c)] for c in rel], why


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
    # the reading of what is over the road at a hidden stretch's end (also before the zone-cut walk)
    h_end = np.full(N, np.nan, np.float32); over_end_ = np.zeros(N, bool); verdict.end_recs = []
    if '--no-end' not in sys.argv:
        ii, recs, why = over_end(M, v, h, src, F, h_over, over_road_)
        h_end[ii] = h[ii]; over_end_[ii] = True; v[ii] = 3; h[ii] = np.nan; src[ii] = 0
        verdict.end_why = why; verdict.end_recs = recs
    # the other readings at a stretch's end that are not the road: under_end, beside_end, over_both (end_fixes(); the
    # reading kept as h_fix, the rule as end_fix: END_FIX codes; records in observed/end_fix.json)
    h_fix = np.full(N, np.nan, np.float32); end_fix = np.zeros(N, np.int8); verdict.fix_recs = []; verdict.fix_why = {}
    if '--no-fix' not in sys.argv:
        fx, why = end_fixes(M, v, h, src, F, over_end_)
        for rule, (ii, recs) in fx.items():
            h_fix[ii] = h[ii]; end_fix[ii] = END_FIX.index(rule); v[ii] = 3; h[ii] = np.nan; src[ii] = 0; verdict.fix_recs += recs
        verdict.fix_why = why
    # the reading AT a node that is what is over the roads meeting there (over_node(), END_FIX code 5; after end_fixes(), on
    # the verdicts it left)
    if NODES is not None and '--no-node' not in sys.argv:
        ii, recs, why = over_node(M, v, h, src, F, h_over, over_road_, NODES)
        h_fix[ii] = h[ii]; end_fix[ii] = END_FIX.index('over_node'); v[ii] = 3; h[ii] = np.nan; src[ii] = 0; verdict.fix_recs += recs
        verdict.fix_why = dict(verdict.fix_why, **{'over_node: ' + k: c for k, c in why.items()})
    # a deck that runs on out of the fetched zone: the DEM-only samples after it are the ground under it, not the road.
    # Walk on (<= 100 m) from a seen-deck sample over DEM-only samples that sit > JUMP below / above the deck's last height
    # until one lands within JUMP of it; those become no-data (zone_cut: a point re-fetch is needed there). Since 2026-12-13
    # (night) the walk also starts across 1-2 hidden samples between the deck and the DEM-only ones (zone_cut_gap, end_fix 4)
    zone_cut = np.zeros(N, bool); road = M['road']
    with np.errstate(invalid='ignore'):
        same_n = np.r_[road[1:] == road[:-1], False]; dem_only = (v == 1) & (src == 3)
        starts = {1: np.flatnonzero((v == 2) & same_n & np.r_[dem_only[1:], False]),
                  -1: np.flatnonzero((v == 2) & np.r_[False, same_n[:-1]] & np.r_[False, dem_only[:-1]])}
        gap0 = {}   # (deck sample -> first DEM-only sample past 1-2 hidden ones)
        for step in (1, -1):
            for i in np.flatnonzero(v == 2):
                j = i + step; n_ = 0
                while 0 <= j < N and road[j] == road[i] and v[j] == 3 and n_ < 3: j += step; n_ += 1
                if 1 <= n_ <= 2 and 0 <= j < N and road[j] == road[i] and dem_only[j]: gap0[(int(i), step)] = int(j)
        for step, idx in starts.items():   # (a plain loop: the candidates are few)
            for i in list(idx) + [i for (i, st_), j in gap0.items() if st_ == step]:
                j = gap0.get((int(i), step), i + step); d = abs(float(M['s'][j] - M['s'][i])) if (int(i), step) in gap0 else 5.0
                while 0 <= j < N and road[j] == road[i] and dem_only[j] and d <= 100.0:
                    if abs(h[j] - h[i]) <= JUMP_Z + 0.06 * d: break   # (landed: within a 6% grade of the deck's last height)
                    if (int(i), step) in gap0: h_fix[j] = h[j]; end_fix[j] = END_FIX.index('zone_cut_gap')
                    zone_cut[j] = True; d += 5.0; j += step
    for j in np.flatnonzero(end_fix == END_FIX.index('zone_cut_gap')):
        verdict.fix_recs.append(dict(i=int(j), rule='zone_cut_gap', road=int(road[j]), reading_m=round(float(h[j]), 2), reading='a DEM reading',
                                     evidence='DEM-only past a seen deck and 1-2 hidden samples (outside the fetched zone)', x=round(float(M['x'][j]), 1), z=round(float(M['z'][j]), 1)))
    v[zone_cut] = 0; h[zone_cut] = np.nan; src[zone_cut] = 0
    cls3_unseen = (cls == 3) & ~(gC | gB | dC | dB | (F['n1_c'] > 0))
    # two surfaces mixed: consecutive measured samples of one road (5 m apart) more than JUMP apart (a 20% grade)
    JUMP = 1.0; road = M['road']; ms = (v == 1) | (v == 2)
    nxt = np.r_[road[1:] == road[:-1], False] & ms & np.r_[ms[1:], False]
    with np.errstate(invalid='ignore'): jmp = nxt & (np.abs(np.r_[h[1:], np.nan] - h) > JUMP)
    jump = jmp | np.r_[False, jmp[:-1]]
    flags = dict(over_road=over_road_, h_over=h_over, over_end=over_end_, h_end=h_end, end_fix=end_fix, h_fix=h_fix, zone_cut=zone_cut, cover_unseen=cls3_unseen, jump=jump, deck_low=(v == 2) & (h - dem < DECK_MIN), over=over_any & (v == 1), dem_only=src == 3,
                 gdiff=np.where(v == 1, h - dem, np.nan).astype(np.float32))
    return v, h, src, flags


def main():
    t0 = time.time(); OUT.mkdir(exist_ok=True)
    args = sys.argv[1:]; only = None; workers = 3
    if '--blocks' in args: only = {tuple(map(int, b.split(','))) for b in args[args.index('--blocks') + 1].split(';')}
    if '--workers' in args: workers = int(args[args.index('--workers') + 1])
    global OVER, NODES
    M, ways, roads = sample_meta(); N = len(M['x'])
    if '--no-over' not in args: OVER = over_context(M, ways)
    NODES = node_incidence(ways, roads)
    print(f'{N} samples, meta {time.time() - t0:.1f}s', flush=True)
    if '--verdict-only' in args:   # (re-judge from the stored measured fields; nothing re-read)
        IN = city.ROOT / os.environ.get('OBS_IN', str(OUT))   # (OBS_IN: read the measured fields from another run's directory)
        Z = np.load(IN / 'observed.npz'); F = {k: Z[k] for k in ['dem', 'zone', 'zone_b', 'g_c', 'ng_c', 'g_b', 'ng_b', 'g_lo', 'd_top', 'd_top_n', 'd_low', 'd_low_n', 'n_dl', 'nd_b', 'dc_top', 'dc_top_n', 'dc_low', 'n_dc', 'nd_c', 'over1', 'n1_c', 'n_surf']}
        need = np.flatnonzero(F['zone'] | (F['zone_b'] > 0)); order = []; stats = json.load(open(IN / 'blocks.json'))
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
                        deck_low=fl['deck_low'], over=fl['over'], over_road=fl['over_road'], h_over=fl['h_over'], over_end=fl['over_end'], h_end=fl['h_end'], end_fix=fl['end_fix'], h_fix=fl['h_fix'], end_fix_names=np.array(END_FIX), cover_unseen=fl['cover_unseen'], jump=fl['jump'], zone_cut=fl['zone_cut'], road=M['road'], s=M['s'].astype(np.float32), wi=M['wi'], cover=M['cover'], wlen=M['wlen'].astype(np.float32),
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
               over_end=dict(rule='over_end(): the readings just past a hidden stretch that match what is over the hidden road, stand >= 2 m above the road\'s own '
                                  'profile further out, with the road\'s own surface seen lower down -> hidden',
                             samples=int(fl['over_end'].sum()), samples_nyc=int((nyc & fl['over_end']).sum()), km_nyc=round(float(M['wlen'][nyc & fl['over_end']].sum()) / 1000, 3),
                             runs=dict(getattr(verdict, 'end_why', {})),
                             by_kind=dict(collections.Counter(f"{r['hidden']}, {r['reading']}" + (', on a road joined at the end' if r['joined'] else '') for r in verdict.end_recs)),
                             evidence_lower=dict(collections.Counter(r['lower'] for r in verdict.end_recs))),
               end_fix=dict(rule='end_fixes(): under_end (the ground under a deck road), beside_end (the rim of a cut beside the road), over_both (what is '
                                 'over the road, own profile seen on both sides); zone_cut_gap (DEM-only past a deck and a short hidden gap -> no-data); '
                                 'over_node() (the reading at a node that is what is over the hidden roads meeting there, no road arriving reaches it)',
                            samples={k: int((fl['end_fix'] == c).sum()) for c, k in enumerate(END_FIX) if c},
                            km_nyc={k: round(float(M['wlen'][nyc & (fl['end_fix'] == c)].sum()) / 1000, 3) for c, k in enumerate(END_FIX) if c},
                            runs=dict(getattr(verdict, 'fix_why', {})),
                            by_kind=dict(collections.Counter(f"{r['rule']}: {r.get('hidden', '-')}, {r['reading']}" + (', on a road joined at the end' if r.get('joined') else '') for r in verdict.fix_recs))),
               km_tunnel_cover_unseen=round(float(M['wlen'][nyc & fl['cover_unseen']].sum()) / 1000, 2),
               ground_minus_dem_centre_m=dict(n=int(len(gd)), median=round(float(np.median(gd)), 3) if len(gd) else None,
                                              p05=round(float(np.percentile(gd, 5)), 3) if len(gd) else None, p95=round(float(np.percentile(gd, 95)), 3) if len(gd) else None,
                                              within_0_1=round(float(np.mean(np.abs(gd) <= 0.1)), 3) if len(gd) else None),
               block_seconds_sum=round(sum(s['s'] for s in stats), 1), seconds=round(time.time() - t0, 1))
    json.dump(rep, open(OUT / 'observed_report.json', 'w'), indent=1); json.dump(stats, open(OUT / 'blocks.json', 'w'))
    json.dump(dict(note='over_road(): runs of deck readings that are what is over the road (now hidden; h_over in observed.npz keeps the reading)',
                   runs=getattr(over_road, 'recs', [])), open(OUT / 'over_road.json', 'w'), indent=0)
    json.dump(dict(note='over_end(): readings just past a hidden stretch that are what is over the road there (now hidden; h_end in observed.npz keeps the reading)',
                   samples=getattr(verdict, 'end_recs', [])), open(OUT / 'over_end.json', 'w'), indent=0)
    json.dump(dict(note='end_fixes(): other readings at a hidden stretch\'s end that are not the road (now hidden, zone_cut_gap no-data; h_fix in observed.npz keeps '
                        'the reading, end_fix the rule: end_fix_names)', samples=getattr(verdict, 'fix_recs', [])), open(OUT / 'end_fix.json', 'w'), indent=0)
    print(json.dumps(rep, indent=1)); print(f'done {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
