"""Road model: every road's centre line, level and left/right edge lines, drawn before meshing; meshes and fills follow it.
Per road line (rm29 lines, own level from the first pass):
 1. level profile: the own level smoothed (penalised spline, robust);
 2. sections from the scan points themselves at that level, every metre across the line (0.5 m cells: ground = median of
    class-2 points, else the low 10% of unclassified; deck = median of class-17 points). A cell is road if it is at the level
    (+-0.3 m) and, on the ground, inside the city roadbed outline when the line is (so city streets stop at the snapped
    kerbs) or inside any pavement outline otherwise; on a deck the deck points alone say where it is (the city outlines
    there are the roads below). The run through the line is the section; where it runs on into another road at the same
    level (a merge, a junction) it stops halfway to that road's line;
 3. edges: each side's offsets robustly filtered (> 1 m off a 25 m running median dropped: crossings, obstructions) and
    fitted as few straight pieces as possible (segmented least squares, >= 25 samples a piece, a new piece costs 6 m2),
    blended over ~3 m. Across gaps the pieces carry straight on (the drawn side of a fill); a line with too little
    measurement takes the median width of its measured part, or 2 lanes;
 4. sheet: a sample is on a deck if the deck points are at its level there (runs shorter than 5 m are absorbed).
Out: out/rm33_<A>_model.pkl {lines: [{name, cls, Q, h, L, R, deck}], deck_polys}, rm33_<A>_spans.json (whole-road
corridors in the rm29 span format, for rm31 to fill), and a plan render."""
import json, os, pickle, sys, time
from pathlib import Path
import numpy as np, shapely
from shapely.ops import unary_union
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from scipy.ndimage import median_filter, gaussian_filter1d
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
import roadmesh_rs as RS
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; t0 = time.time()
x0, z0, X1, Z1 = CM.box(A); GR = 0.5; nx, ny = int(round((X1 - x0) / GR)), int(round((Z1 - z0) / GR))
LINES = pickle.loads((D / f'rm29_{A}_lines.pkl').read_bytes())
O = pickle.loads((D / f'rm9_{A}_outlines.pkl').read_bytes())

# ---- point rasters
q = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); px, pz, py, pc = q['x'].astype(float), q['z'].astype(float), q['y'].astype(float), q['cls']
ci = ((px - x0) / GR).astype(int); cj = ((pz - z0) / GR).astype(int); inb = (ci >= 0) & (ci < nx) & (cj >= 0) & (cj < ny); key = cj * nx + ci
def cellq(m, fr):
    k = m & inb; return RS.cell_quantiles(np.ascontiguousarray(key[k], np.int64), np.ascontiguousarray(py[k], float), nx * ny, [fr])[:, 0].reshape(ny, nx)
HG = cellq(pc == 2, 0.5); HG2 = HG.copy(); H1 = cellq(pc == 1, 0.1); HG = np.where(np.isfinite(HG), HG, H1); HD = cellq(pc == 17, 0.5)
def coarse(m, fr):   # (1 m cells, back on the 0.5 m grid: sparse deck points leave empty 0.5 m cells inside a deck)
    k = m & inb; k2 = (cj[k] // 2) * ((nx + 1) // 2) + ci[k] // 2; n2 = ((ny + 1) // 2) * ((nx + 1) // 2)
    H = RS.cell_quantiles(np.ascontiguousarray(k2, np.int64), np.ascontiguousarray(py[k], float), n2, [fr])[:, 0].reshape((ny + 1) // 2, (nx + 1) // 2)
    return np.repeat(np.repeat(H, 2, 0), 2, 1)[:ny, :nx]
HD = np.where(np.isfinite(HD), HD, coarse(pc == 17, 0.5)); HG = np.where(np.isfinite(HG), HG, coarse(pc == 2, 0.5))
def raster(g):
    im = Image.new('1', (nx, ny), 0); dr = ImageDraw.Draw(im)
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type != 'Polygon' or p.is_empty: continue
        dr.polygon([((x - x0) / GR, (z - z0) / GR) for x, z in p.exterior.coords], fill=1)
        for r in p.interiors: dr.polygon([((x - x0) / GR, (z - z0) / GR) for x, z in r.coords], fill=0)
    return np.array(im, bool)
RB = raster(O['rb']); PAVE = raster(unary_union([O[k] for k in ('rb', 'sw', 'md', 'up') if k in O]))
_z = np.load(D / f'rm9_{A}.npz')
if 'deck_X' in _z:
    _TP = _z['deck_X'][_z['deck_T']]
    with np.errstate(all='ignore'): DH = np.nanmean(_z['deck_Y'][_z['deck_T'], (_z['deck_tc'] - 1)[:, None]], 1)
    DTREE = shapely.STRtree(shapely.polygons(np.concatenate([_TP, _TP[:, :1]], 1)))
else: DH = np.zeros(0); DTREE = shapely.STRtree([])
def cells(P):
    i = ((P[..., 0] - x0) / GR).astype(int); j = ((P[..., 1] - z0) / GR).astype(int); ok = (i >= 0) & (i < nx) & (j >= 0) & (j < ny); return np.clip(i, 0, nx - 1), np.clip(j, 0, ny - 1), ok

# ---- 1. smoothed level per line
def whittaker(h, w, lam):
    n = len(h); Dm = sparse.diags([np.ones(n - 2), -2 * np.ones(n - 2), np.ones(n - 2)], [0, 1, 2], shape=(n - 2, n))
    return spsolve((sparse.diags(w) + lam * (Dm.T @ Dm)).tocsc(), w * h)
def smooth_level(own):
    g = np.isfinite(own)
    if g.sum() < 4: return own.copy()
    h = np.interp(np.arange(len(own)), np.flatnonzero(g), own[g]); w = g.astype(float) + 1e-3
    for _ in range(3):
        z_ = whittaker(h, w, 625.0); w = np.where(g, np.maximum(np.clip(1 - ((h - z_) / 0.25) ** 2, 0, 1) ** 2, 1e-3), 1e-3)
    return z_
M = []
for li, (name, cl, Q, own, st) in enumerate(LINES):
    n = len(Q); d = np.gradient(Q, axis=0) if n > 1 else np.array([[1.0, 0.0]]); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    M.append({'name': name, 'cls': cl, 'Q': Q, 'seen': np.array([x in ('OK', 'JUMP', 'STEP') for x in st]) & np.isfinite(own), 'h': smooth_level(own), 't': d, 'nr': np.c_[-d[:, 1], d[:, 0]], 'typ': (-3.5, 3.5), 'RAW': np.full((n, 2), np.nan), 'NB': {}})
# ---- 1b. hidden roads (a lower deck under an upper one, ramps under a deck): the scan only sees the top surface, so a road with
# a lower OSM layer than a road over it, sitting at that road's height, is draped on it: its own height there is unknown. Those
# heights are solved over the whole network at once: each road's profile smooth (second differences), roads that meet held to
# one height where they meet, visible stretches fixed, and every hidden stretch at least CLEAR below the road covering it;
# working back from wherever the hidden roads surface
CLEAR = 5.0; GRADE_MAX = 0.08; REP0 = {}
_mf = D / f'rm29_{A}_meta.pkl'; META = pickle.loads(_mf.read_bytes()) if _mf.exists() else None
for m in M: m['hidden'] = np.zeros(len(m['Q']), bool); m['cover_h'] = np.full(len(m['Q']), np.nan); m['cover_li'] = -np.ones(len(m['Q']), int); m['side'] = -np.ones(len(m['Q']), int)   # (side -1: under the cover, +1: over it)
def on_deck(p, h):
    """the scanned surface at p, height h, is on a deck (the rm9 deck sheet)"""
    it_ = DTREE.query(shapely.Point(*p), predicate='intersects'); return bool(len(it_) and np.any(np.abs(DH[it_] - h) < 1.0))
# OSM topology (as rm29): ways sharing a node (exact coordinates), two hops through short junction pieces
_W = [w for w in CM.osm_ways(A) if 'highway' in w['tags']]; _node = {}
for w in _W:
    for x_, z_ in zip(w['x'], w['z']): _node.setdefault((round(x_, 4), round(z_, 4)), set()).add(w['id'])
_NB = {w['id']: set() for w in _W}
for ids in _node.values():
    for a_ in ids: _NB[a_] |= ids
_WT = {w['id']: w['tags'] for w in _W}
_WL = {w['id']: float(np.hypot(*np.diff(np.c_[w['x'], w['z']], axis=0).T).sum()) for w in _W}
CONN = {k: set().union(*[_NB[j] for j in v if _WL.get(j, 0) < 30 or j == k]) | v for k, v in _NB.items()}   # (a second hop only through a short junction piece: two roads that both meet a long street aren't joined)
_WPOS = {}; _WEND = {w['id']: {(round(w['x'][0], 4), round(w['z'][0], 4)), (round(w['x'][-1], 4), round(w['z'][-1], 4))} for w in _W}
for w in _W:
    _cum = np.r_[0, np.cumsum(np.hypot(np.diff(w['x']), np.diff(w['z'])))]
    _WPOS[w['id']] = {(round(x_, 4), round(z_, 4)): float(c_) for x_, z_, c_ in zip(w['x'], w['z'], _cum)}
def _merge_via(a_, b_, c_, gap=40.0):
    """a and b both meet road c within `gap` m of each other along it: a merge or a split (two lanes feeding one road), not two
    roads meeting a long street at different places"""
    pa = [_WPOS[c_][k] for k in _WPOS.get(c_, {}) if k in _WEND.get(a_, ())]; pb = [_WPOS[c_][k] for k in _WPOS.get(c_, {}) if k in _WEND.get(b_, ())]   # (both END on c: a road passing through c's node is a crossing, not a merge)
    return bool(pa and pb and min(abs(x - y) for x in pa for y in pb) < gap)
_CC = {}
def connected(a_, b_):
    if a_ == b_ or b_ in CONN.get(a_, ()): return True
    k_ = (min(a_, b_), max(a_, b_))
    if k_ not in _CC: _CC[k_] = any(_merge_via(a_, b_, c_) for c_ in (_NB.get(a_, set()) & _NB.get(b_, set())) - {a_, b_})
    return _CC[k_]
_WN = {}
for k_, ids in _node.items():
    for a_ in ids: _WN.setdefault(a_, set()).add(k_)
def meet_nodes(a_, b_):
    """where ways a and b actually meet: their shared nodes, or the nodes of a short junction piece they both share"""
    if a_ == b_: return set()
    sh = _WN.get(a_, set()) & _WN.get(b_, set())
    for c_ in _NB.get(a_, ()):
        if c_ not in (a_, b_) and b_ in _NB.get(c_, ()) and (_WL.get(c_, 1e9) < 30 or _merge_via(a_, b_, c_)): sh |= (_WN.get(a_, set()) & _WN.get(c_, set())) | (_WN.get(c_, set()) & _WN.get(b_, set()))
    return sh
if META is not None and len(META) == len(M):
    for m, mt in zip(M, META): m['layer'] = mt['layer']; m['wid'] = mt['wid']
    AP = np.vstack([np.c_[m['Q'], m['h'], m['layer'], np.full(len(m['Q']), li), np.arange(len(m['Q']))] for li, m in enumerate(M)]); APT = cKDTree(AP[:, :2])
    # stacked decks: a road with a higher OSM layer running along this one (within 25 deg) for >= 30 m, at its height, not joined to it
    for li, m in enumerate(M):
        for k in np.flatnonzero(np.isfinite(m['h'])):
            q = APT.query_ball_point(m['Q'][k], 4.0)
            if not q: continue
            c = AP[q]; c = c[(c[:, 4] != li) & (c[:, 3] > m['layer'][k]) & np.isfinite(c[:, 2]) & (np.abs(c[:, 2] - m['h'][k]) < 1.0)]
            c = c[[not connected(int(m['wid'][k]), int(M[int(r[4])]['wid'][int(r[5])])) and abs(float(m['t'][k] @ M[int(r[4])]['t'][int(r[5])])) > 0.9 for r in c]] if len(c) else c
            if len(c) and on_deck(m['Q'][k], m['h'][k]): m['hidden'][k] = True; j = int(np.argmax(c[:, 2])); m['cover_h'][k] = c[j, 2]; m['cover_li'][k] = int(c[j, 4])   # (only when the shared surface is a deck: over ground it is the lower road's own)
        for rr in np.split(np.arange(len(m['hidden'])), np.flatnonzero(np.diff(m['hidden'].astype(int))) + 1):
            if m['hidden'][rr[0]] and len(rr) < 30: m['hidden'][rr] = False; m['cover_h'][rr] = np.nan; m['cover_li'][rr] = -1
    # bridges the scan has no deck for: an OSM bridge (layer >= 1) for >= 30 m with no deck at its scanned height anywhere along
    # it was built after the scan (or its deck wasn't captured): what the scan shows there is the ground under it. Its height is
    # unknown, solved from the roads it joins (no clearance: it lands where OSM drops it to layer 0)
    for m in M:
        m['pscan'] = np.zeros(len(m['Q']), bool); m['bury'] = np.zeros(len(m['Q']), bool); b_ = (np.asarray(m['layer'], float) >= 1) & ~m['hidden'] & np.isfinite(m['h'])
        for rr in np.split(np.arange(len(b_)), np.flatnonzero(np.diff(b_.astype(int))) + 1):
            if not b_[rr[0]] or len(rr) < 30: continue
            i_, j_, ok_ = cells(m['Q'][rr]); dk_ = ok_ & (np.abs(HD[j_, i_] - m['h'][rr]) < 0.5)
            dk_ |= np.array([on_deck(m['Q'][k], m['h'][k]) for k in rr])
            if dk_.mean() < 0.1: m['pscan'][rr] = True; m['seen'][rr] = False; m['hidden'][rr] = True; m['side'][rr] = 1
        # a short stretch (<= 80 m) between two such bridges of the same road is part of the same new structure: the scan there
        # is the old road
        nps = ~m['pscan']
        for rr in np.split(np.arange(len(nps)), np.flatnonzero(np.diff(nps.astype(int))) + 1):
            if nps[rr[0]] and len(rr) <= 80 and rr[0] > 0 and rr[-1] < len(nps) - 1 and m['pscan'][rr[0] - 1] and m['pscan'][rr[-1] + 1]:
                m['pscan'][rr] = True; m['seen'][rr] = False; m['hidden'][rr] = True; m['side'][rr] = 1; m['bury'][rr] = True
        # the same structure carried on in fill: an OSM embankment way continuing such a bridge is raised too, and the scan there
        # (from before it was built) is the old ground: unknown as well, down to where OSM drops the embankment tag
        emb = np.array([_WT.get(int(w_), {}).get('embankment') == 'yes' for w_ in m['wid']]) & ~m['hidden']
        for rr in np.split(np.arange(len(emb)), np.flatnonzero(np.diff(emb.astype(int))) + 1):
            if not emb[rr[0]]: continue
            if (rr[0] > 0 and m['pscan'][rr[0] - 1]) or (rr[-1] < len(emb) - 1 and m['pscan'][rr[-1] + 1]): m['pscan'][rr] = True; m['seen'][rr] = False; m['hidden'][rr] = True; m['side'][rr] = 1; m['bury'][rr] = True
    # every place two roads overlap in plan (within 6 m) without an OSM connection and sit on one surface (within 1 m): a crossing
    # or a stacked/side-by-side overlap that OSM says is not one road. Grouped into runs per road pair
    PAIRS = {}
    for li, m in enumerate(M):
        for k in np.flatnonzero(np.isfinite(m['h'])):
            for q in APT.query_ball_point(m['Q'][k], 6.0):
                lj, kj = int(AP[q, 4]), int(AP[q, 5])
                if lj <= li or not np.isfinite(AP[q, 2]) or abs(AP[q, 2] - m['h'][k]) >= 1.0: continue
                if connected(int(m['wid'][k]), int(M[lj]['wid'][kj])): continue
                PAIRS.setdefault((li, lj), (set(), set()))[0].add(k); PAIRS[(li, lj)][1].add(kj)
    INCONF = [np.zeros(len(m['Q']), bool) for m in M]
    for (li, lj), (ki, kj) in PAIRS.items(): INCONF[li][list(ki)] = True; INCONF[lj][list(kj)] = True
    def approach(li, ks):
        """the road's own level projected into a run, from its stretches just outside it (up to 40 m, both sides; one side extrapolated
        at most at road grade); None if it has no such stretch"""
        m = M[li]; n = len(m['Q']); ks = np.array(sorted(ks)); k0, k1 = ks.min(), ks.max(); est = []
        for side, rng in ((-1, np.arange(max(0, k0 - 40), max(0, k0 - 3))), (1, np.arange(min(n, k1 + 4), min(n, k1 + 41)))):
            rng = rng[np.isfinite(m['h'][rng]) & ~m['hidden'][rng] & ~INCONF[li][rng] & m['seen'][rng]] if len(rng) else rng   # (only scanned stretches in no conflict: a draped or interpolated stretch says nothing)
            if len(rng) >= 5:
                c = np.polyfit(rng, m['h'][rng], 1); c[0] = np.clip(c[0], -0.08, 0.08); kk = k0 if side < 0 else k1; est.append((side, float(np.polyval(c, kk))))
        if not est: return None
        return float(np.mean([e for _, e in est]))
    DECIS = []
    REPH = {'conflicts': len(PAIRS), 'decided_by_profile': 0, 'decided_by_layer': 0, 'at_grade': 0}
    for (li, lj), (ki, kj) in PAIRS.items():
        if len(ki) < 2 or len(kj) < 2: continue
        hs = float(np.nanmedian(M[li]['h'][sorted(ki)])); ei, ej = approach(li, ki), approach(lj, kj)
        loser = None
        if ei is not None and ej is not None:
            di, dj = ei - hs, ej - hs
            if abs(di) < 1.0 and dj <= -2.0: loser = (lj, kj, li)
            elif abs(dj) < 1.0 and di <= -2.0: loser = (li, ki, lj)
            elif abs(di) < 1.0 and abs(dj) < 1.0:
                # both arrive at the surface: no node in OSM still means grade separated when one road is covered nearby (long
                # unscanned stretches within 60 m: buildings or decks over it) or is tagged lower
                def unseen(l_, ks):
                    """covered nearby: the scan's cells along it (within 60 m, outside the conflict) are empty, ground and deck alike: buildings
                    or decks over it (building returns aren't in the scan); a road built after the scan has ground points where it now runs"""
                    ks = np.array(sorted(ks)); r = np.arange(max(0, ks.min() - 60), min(len(M[l_]['Q']), ks.max() + 61)); r = r[~INCONF[l_][r] & ~M[l_]['seen'][r]]
                    if not len(r): return 0.0
                    i_, j_, ok_ = cells(M[l_]['Q'][r]); emp = ok_ & ~np.isfinite(HG[j_, i_]) & ~np.isfinite(HD[j_, i_])
                    return float(emp.sum()) / max(len(np.arange(max(0, ks.min() - 60), min(len(M[l_]['Q']), ks.max() + 61))), 1)
                ui, uj = unseen(li, ki), unseen(lj, kj); la, lb = np.median(M[li]['layer'][sorted(ki)]), np.median(M[lj]['layer'][sorted(kj)])
                if la != lb:   # (the tags say which is above: the shared surface is on a deck -> it's the upper road's and the lower goes under; on the ground -> it's the lower road's and the upper goes over it, e.g. a flyover built after the scan)
                    pm = M[li]['Q'][sorted(ki)[len(ki) // 2]]; lo_l, hi_l = ((li, ki, lj), (lj, kj, li)) if la < lb else ((lj, kj, li), (li, ki, lj))
                    if on_deck(pm, hs) or min(la, lb) < 0: loser = lo_l   # (a deck is the upper road's; over a tunnel the ground is the upper road's)
                    else: loser = hi_l + (1,)   # (ground, and the upper one is a bridge: the ground is the lower road's, the bridge goes over)
                elif ui >= 0.3 and uj < 0.1: loser = (li, ki, lj)   # (one is covered nearby: buildings or decks over it)
                elif uj >= 0.3 and ui < 0.1: loser = (lj, kj, li)
                if loser is None: REPH['at_grade'] += 1
            else: REPH['at_grade'] += 1   # (neither, or one off the other way: no call)
            if loser: REPH['decided_by_profile'] += 1
        elif (ei is None) != (ej is None):   # (one road has no scanned approach: if the other's meets the surface, the unseen one goes under, unless tagged higher)
            la, lb = np.median(M[li]['layer'][sorted(ki)]), np.median(M[lj]['layer'][sorted(kj)])
            seen_, unseen_ = ((li, ki, ei, la), (lj, kj, ej, lb)) if ei is not None else ((lj, kj, ej, lb), (li, ki, ei, la))
            if abs(seen_[2] - hs) < 1.0 and unseen_[3] <= seen_[3]: loser = (unseen_[0], unseen_[1], seen_[0]); REPH['decided_by_profile'] += 1
            elif abs(seen_[2] - hs) < 1.0 and unseen_[3] > seen_[3] and M[unseen_[0]]['pscan'][sorted(unseen_[1])].mean() > 0.5: loser = (unseen_[0], unseen_[1], seen_[0], 1); REPH['decided_by_layer'] += 1   # (a bridge the scan has no deck for, over a scanned road: it goes over)
            else: REPH['at_grade'] += 1
        else:
            la, lb = np.median(M[li]['layer'][sorted(ki)]), np.median(M[lj]['layer'][sorted(kj)])
            if la != lb:
                lo_, up_ = ((li, ki), (lj, kj)) if la < lb else ((lj, kj), (li, ki))
                eu = approach(up_[0], up_[1])
                if eu is None or abs(eu - hs) < 1.5:
                    pm = M[li]['Q'][sorted(ki)[len(ki) // 2]]
                    loser = (lo_[0], lo_[1], up_[0]) if on_deck(pm, hs) or eu is not None else (up_[0], up_[1], lo_[0], 1); REPH['decided_by_layer'] += 1
        DECIS.append((M[li]['name'][:30], M[lj]['name'][:30], round(hs, 1), None if ei is None else round(ei, 1), None if ej is None else round(ej, 1), 'at grade' if loser is None else (('over: ' if len(loser) > 3 else 'under: ') + M[loser[0]]['name'][:30]), np.round(M[li]['Q'][sorted(ki)[len(ki) // 2]], 0).tolist()))
        if loser:
            l_, ks_, cov_ = loser[:3]; side_ = loser[3] if len(loser) > 3 else -1; ks_ = np.array(sorted(ks_)); ks_ = np.arange(max(0, ks_.min() - 3), min(len(M[l_]['Q']), ks_.max() + 4))
            # grow outward while the road is unscanned or on surface at the cover's height (the same structure: a deck, buildings
            # over it), until its own surface shows at another height
            mm_ = M[l_]; n_ = len(mm_['Q']); a_, b_ = ks_.min(), ks_.max(); ct_ = cKDTree(M[cov_]['Q'])
            def under_cover(k_):   # (unscanned, or on surface at the covering road's height right there)
                if not mm_['seen'][k_]: return True
                if abs(mm_['h'][k_] - hs) < 1.0: return True
                d_, j_ = ct_.query(mm_['Q'][k_]); return d_ < 8.0 and abs(mm_['h'][k_] - M[cov_]['h'][j_]) < 1.0
            while a_ > 0 and under_cover(a_ - 1): a_ -= 1   # (over or under: outward while it is unscanned or on the other road's surface)
            while b_ < n_ - 1 and under_cover(b_ + 1): b_ += 1
            ks_ = np.arange(a_, b_ + 1)
            M[l_]['hidden'][ks_] = True; M[l_]['cover_li'][ks_] = cov_; M[l_]['side'][ks_] = side_
            if side_ < 0: M[l_]['cover_h'][ks_] = np.fmax(M[l_]['cover_h'][ks_], np.where(mm_['seen'][ks_], mm_['h'][ks_], hs))
            else: M[l_]['cover_h'][ks_] = np.fmin(np.where(np.isfinite(M[l_]['cover_h'][ks_]), M[l_]['cover_h'][ks_], np.inf), hs)   # (for 'over': the surface it passes over)
    for m in M:
        if m['hidden'].any():   # (stubs <= 20 m between hidden runs or between one and the line's end: still under, e.g. where the cover was clipped at the area's edge)
            hv = m['hidden']; rr_ = np.split(np.arange(len(hv)), np.flatnonzero(np.diff(hv.astype(int))) + 1)
            for q_, rr in enumerate(rr_):
                if not hv[rr[0]] and len(rr) <= 20 and ((q_ > 0) + (q_ < len(rr_) - 1) >= 1) and (q_ in (0, len(rr_) - 1) or len(rr) <= 10): hv[rr] = True
            g = np.isfinite(m['cover_h']); m['cover_h'] = np.interp(np.arange(len(hv)), np.flatnonzero(g), m['cover_h'][g]) if g.any() else m['cover_h']
            m['cover_h'][m['pscan'] & (m['cover_li'] < 0)] = np.nan   # (a bridge with no scanned deck clears only the roads it was found crossing)
    if any(m['hidden'].any() for m in M):
        off = np.cumsum([0] + [len(m['Q']) for m in M]); N = off[-1]; hall = np.concatenate([m['h'] for m in M])
        # a scanned road that OSM joins (at a shared node) to a road built after the scan: what the scan shows near that node may be
        # the old road, rebuilt to meet the new one. It joins the solve, and within 60 m of that node its scan may give way
        for m in M: m['relink'] = np.zeros(len(m['Q']), bool)
        for li, m in enumerate(M):
            if m['hidden'].any() or len(m['Q']) < 2: continue
            for k in (0, len(m['Q']) - 1):
                for q in APT.query_ball_point(m['Q'][k], 2.0):
                    lj, kj = int(AP[q, 4]), int(AP[q, 5])
                    if lj == li or not M[lj].get('pscan', np.zeros(1, bool))[max(0, kj - 3):kj + 4].any(): continue
                    mn = meet_nodes(int(m['wid'][k]), int(M[lj]['wid'][kj]))
                    if mn and min(np.hypot(m['Q'][k][0] - x_, m['Q'][k][1] - z_) for x_, z_ in mn) <= 2.5:   # (its height there before the solve says nothing: the new road's is unknown until solved)
                        r_ = np.arange(len(m['Q'])); m['relink'] |= np.abs(r_ - k) <= 100
            if m['relink'].any():   # (as a structure built after the scan: solved, no scan guide; the old surface under it replaced)
                rl = m['relink']; m['seen'][rl] = False; m['hidden'][rl] = True; m['side'][rl] = 1; m['pscan'][rl] = True; m['bury'][rl] = True
        aff = np.concatenate([np.full(len(m['Q']), m['hidden'].any() or m['relink'].any()) for m in M])   # (roads with a hidden stretch: every sample is solved, its scan a soft anchor)
        seen_ = np.concatenate([m['seen'] & ~m['hidden'] for m in M]) & np.isfinite(hall)
        unk = np.concatenate([m['hidden'] | ~m['seen'] for m in M]) | ~np.isfinite(hall) | aff
        cov = np.concatenate([np.where(m['hidden'], m['cover_h'], np.nan) for m in M]); side = np.concatenate([m['side'] for m in M])   # (the clearance applies only where a road is hidden)
        rows, cols, vals, rhs_w = [], [], [], []
        def eq(idx, coef, w, b=0.0): r = len(rhs_w); rows.extend([r] * len(idx)); cols.extend(idx); vals.extend([c * w for c in coef]); rhs_w.append(b * w)
        for li, m in enumerate(M):
            n = len(m['Q'])
            for k in range(1, n - 1):
                g = off[li] + k
                if unk[g - 1] or unk[g] or unk[g + 1]: eq([g - 1, g, g + 1], [1, -2, 1], 1.0)
        # links where roads meet: at their shared OSM node
        for li, m in enumerate(M):
            for k in (0, len(m['Q']) - 1):
                if len(m['Q']) < 2: continue
                for q in APT.query_ball_point(m['Q'][k], 2.0):
                    lj, kj = int(AP[q, 4]), int(AP[q, 5])
                    if lj == li: continue
                    mn = meet_nodes(int(m['wid'][k]), int(M[lj]['wid'][kj]))   # (only where they really meet: at the shared OSM node, not anywhere near a road it joins elsewhere)
                    if not mn or min(np.hypot(m['Q'][k][0] - x_, m['Q'][k][1] - z_) for x_, z_ in mn) > 2.5: continue
                    a_, b_ = off[li] + k, off[lj] + kj
                    if unk[a_] or unk[b_]: eq([a_, b_], [1, -1], 5.0)
        # joined roads running side by side (a merge or split: centre lines within 4.5 m, one surface) are held to one height
        # along the whole overlap, not only at the node
        for li, m in enumerate(M):
            for k in range(len(m['Q'])):
                g_ = off[li] + k
                if not unk[g_]: continue
                for q in APT.query_ball_point(m['Q'][k], 4.5):
                    lj, kj = int(AP[q, 4]), int(AP[q, 5])
                    if lj <= li or abs(float(m['t'][k] @ M[lj]['t'][kj])) < 0.9: continue
                    if not connected(int(m['wid'][k]), int(M[lj]['wid'][kj])): continue
                    eq([g_, off[lj] + kj], [1, -1], 2.0)
        for g in np.flatnonzero(unk & np.isfinite(cov)): eq([g], [1], 1e-3, cov[g] + (8.0 if side[g] > 0 else -8.0))   # (weak: where nothing else says, ~8 m under the cover / over the road below)
        for g in np.flatnonzero(unk & ~np.isfinite(cov) & np.isfinite(hall) & ~seen_): eq([g], [1], 1e-3, hall[g])
        nbase = len(rhs_w); ui = np.flatnonzero(unk); ki = np.flatnonzero(~unk); pos_u = -np.ones(N, int); pos_u[ui] = np.arange(len(ui))
        anchors = np.flatnonzero(unk & seen_); RL = np.concatenate([m['relink'] for m in M]); W0 = np.where(RL[anchors], 0.3, 3.0); wd = W0.copy()   # (near a join with a road built after the scan, the scan is a weak guide: it may be the old road)
        near_h = np.concatenate([(np.convolve((m['hidden'] & (m['side'] < 0)).astype(float), np.ones(121), 'full')[60:60 + len(m['Q'])] > 0) | m['relink'] for m in M])   # ('full' cut to the line: 'same' returns the window's length on a line shorter than it)   # (within 60 m of a stretch under something: drapes happen there; a road going over keeps its approaches)
        hk = np.nan_to_num(hall[ki]); extra_r, extra_c, extra_v = [], [], []
        for irls in range(4):   # scanned samples on these roads anchor softly; one far off the solution is a drape and lets go
            R_ = list(rows); C_ = list(cols); V_ = list(vals); B_ = list(rhs_w)
            for a_, w_ in zip(anchors, wd): R_.append(len(B_)); C_.append(a_); V_.append(w_); B_.append(w_ * hall[a_])
            Am = sparse.csr_matrix((V_, (R_, C_)), shape=(len(B_), N)); bw = np.array(B_); Au, Ak = Am[:, ui], Am[:, ki]; base_r = bw - Ak @ hk
            extra_r, extra_c, extra_v = [], [], []; GROWS = []
            def ROWID():   # (row index per entry: one per clearance hold, two per grade hold)
                rid = []; gs = set(GROWS)
                for r in range(len(extra_r)): rid += [r, r] if r in gs else [r]
                return np.array(rid)
            for it_ in range(12):   # clearance: anything above (cover - CLEAR) / below (base + CLEAR) is held there and the rest re-solved
                if extra_r:
                    E = sparse.csr_matrix((extra_v, (ROWID(), extra_c)), shape=(len(extra_r), len(ui))); AA = sparse.vstack([Au, E]); bb = np.r_[base_r, extra_r]
                else: AA, bb = Au, base_r
                hu = spsolve((AA.T @ AA).tocsc(), AA.T @ bb)
                sd = side[ui]; viol = np.flatnonzero(np.isfinite(cov[ui]) & np.where(sd > 0, hu < cov[ui] + CLEAR - 1e-3, hu > cov[ui] - CLEAR + 1e-3))
                # road grade: no step steeper than 8% between neighbouring samples of one road (a step is cheap for the smoothness term)
                hfull = hall.copy(); hfull[ui] = hu; gviol = []
                for li, m in enumerate(M):
                    if not aff[off[li]]: continue
                    seg = hfull[off[li]:off[li + 1]]; dd = np.diff(seg); bad = np.flatnonzero(np.abs(dd) > GRADE_MAX + 1e-3)
                    gviol += [(off[li] + k, np.sign(dd[k])) for k in bad if unk[off[li] + k] and unk[off[li] + k + 1]]
                if not len(viol) and not gviol: break
                for v in viol: extra_r.append(10.0 * (cov[ui[v]] + (CLEAR if sd[v] > 0 else -CLEAR))); extra_c.append(v); extra_v.append(10.0)
                for g_, sg_ in gviol:   # (h[k+1] - h[k] = +-8%, firmly)
                    r0 = len(extra_r); extra_r.append(10.0 * sg_ * GRADE_MAX); extra_c.extend([pos_u[g_ + 1], pos_u[g_]]); extra_v.extend([10.0, -10.0]); GROWS.append(r0)
            res = np.abs(hu[pos_u[anchors]] - hall[anchors]); wd_new = np.where((res > 1.0) & near_h[anchors], 0.05, W0)   # (only near a hidden stretch, and still a little pull: no runaway)
            if np.array_equal(wd_new, wd): break
            wd = wd_new
        hall2 = hall.copy(); hall2[ui] = hu
        for li, m in enumerate(M):
            new_h = hall2[off[li]:off[li + 1]]; ch = unk[off[li]:off[li + 1]] & np.isfinite(new_h)
            m['h'] = np.where(ch, new_h, m['h']); m['solved'] = ch   # (heights from the network solve: rm29 holds the road to them)
        REPH['drapes_dropped'] = int((wd < 1).sum())
        if os.environ.get('RM33_DEBUG'):
            for li, m in enumerate(M):
                if os.environ['RM33_DEBUG'] in m['name']:
                    hv = m['hidden']; print('DBG', m['name'][:40], 'hidden runs', [(int(r[0]), len(r), int(m['side'][r[0]]), round(float(m['cover_h'][r[0]]), 1), M[m['cover_li'][r[0]]]['name'][:25] if m['cover_li'][r[0]] >= 0 else None) for r in np.split(np.arange(len(hv)), np.flatnonzero(np.diff(hv.astype(int))) + 1) if hv[r[0]]], 'seen', int(m['seen'].sum()), 'first-pass h/20', np.round(np.concatenate([x['h'] for x in [m]])[::20], 1).tolist())
        REP0 = {'hidden_m': int(sum(m['hidden'].sum() for m in M)), 'hidden_lines': int(sum(m['hidden'].any() for m in M)), 'clearance_holds': len(extra_r)} | REPH
SP = np.vstack([np.c_[m['Q'], m['h'], np.full(len(m['Q']), li)] for li, m in enumerate(M)]); SP = SP[np.isfinite(SP[:, 2])]; SPT = cKDTree(SP[:, :2])

# ---- 2. sections from points
OFF = np.arange(-15, 15.01, 0.5); C0 = len(OFF) // 2
def run_through(m, known):
    """the run of road cells through the line; a side counts only if the run ends at real data (a cell at another level, or
    outside the outline): ending at an empty cell (no scan: under a deck, a shadow) leaves that side unknown (NaN)"""
    if not m[C0 - 2:C0 + 3].any(): return np.nan, np.nan
    c = C0 - 2 + int(np.argmax(m[C0 - 2:C0 + 3])); l = r = c
    while l > 0 and m[l - 1]: l -= 1
    while r < len(m) - 1 and m[r + 1]: r += 1
    lo = OFF[l] - 0.25 if (l > 0 and known[l - 1]) else np.nan
    hi = OFF[r] + 0.25 if (r < len(m) - 1 and known[r + 1]) else np.nan
    return lo, hi
for li, m in enumerate(M):
    Q, h, nr, t = m['Q'], m['h'], m['nr'], m['t']; n = len(Q); S = np.full((n, 2), np.nan); deck = np.zeros(n, bool); RAW = np.full((n, 2), np.nan); NB = {}
    if np.isfinite(h).any():
        P = Q[:, None, :] + OFF[None, :, None] * nr[:, None, :]; i, j, ok = cells(P); hh = h[:, None]
        atg = ok & (np.abs(HG[j, i] - hh) < 0.3); atd = ok & (np.abs(HD[j, i] - hh) < 0.3)
        ic, jc, okc = cells(Q); deck = okc & (np.abs(HD[jc, ic] - h) < 0.4) & ~(np.abs(HG[jc, ic] - h) < 0.2)
        ip_, it_ = DTREE.query(shapely.points(Q), predicate='intersects'); onm = np.zeros(n, bool); onm[ip_[np.abs(DH[it_] - h[ip_]) < 0.5]] = True; deck |= onm   # (or the rm9 deck mesh at its level: decks carry unclassified points too)
        inrb = okc & RB[jc, ic]
        for k in range(n):
            if not np.isfinite(h[k]): continue
            if deck[k]: road = atd[k]; known = ok[k] & np.isfinite(HD[j[k], i[k]])
            else:
                inside = RB[j[k], i[k]] if inrb[k] else PAVE[j[k], i[k]]; known = ok[k] & (np.isfinite(HG[j[k], i[k]]) | ~inside)
                if inrb[k]:   # (a city street with kerbs: the snapped kerb line is its edge; only clearly lower surface or clearly higher ground stops it, not a parked car)
                    hg_, hg2_ = HG[j[k], i[k]], HG2[j[k], i[k]]
                    with np.errstate(invalid='ignore'): road = inside & ~(hg_ < h[k] - 0.5) & ~(hg2_ > h[k] + 0.5)
                    known = ok[k] & (inside | np.isfinite(HG[j[k], i[k]]))
                else: road = atg[k] & inside
            lo, hi = run_through(road, known)
            if not (np.isfinite(lo) or np.isfinite(hi)): continue
            RAW[k] = lo, hi
            NB[k] = []
            for qq in SPT.query_ball_point(Q[k], 25.0):   # (a merge: stop halfway to another road's line at this level)
                if int(SP[qq, 3]) == li or abs(SP[qq, 2] - h[k]) > 0.6: continue
                rel = SP[qq, :2] - Q[k]; o_ = float(rel @ nr[k]); a_ = float(rel @ t[k])
                if abs(a_) > 2.0 or abs(o_) < 1.0: continue
                NB[k].append((o_, int(SP[qq, 3])))
        gl, gr = np.isfinite(RAW[:, 0]), np.isfinite(RAW[:, 1]); m['typ'] = (np.median(RAW[gl, 0]) if gl.sum() >= 3 else -3.5, np.median(RAW[gr, 1]) if gr.sum() >= 3 else 3.5)
    m['RAW'], m['NB'] = RAW, NB
    # deck flag: majority over 9 m, then runs shorter than 5 m absorbed
    if n >= 9: deck = np.convolve(deck.astype(float), np.ones(9) / 9, 'same') > 0.5
    if n:
        r_ = np.split(np.arange(n), np.flatnonzero(np.diff(deck.astype(int))) + 1)
        for rr in r_:
            if len(rr) < 5 and 0 < rr[0] and rr[-1] < n - 1: deck[rr] = ~deck[rr]
    m['S'] = S; m['deck'] = deck | m['hidden']
# where the surface runs on into another road at this level (a merge, a one-way pair on one deck) there is no edge: the boundary
# splits the distance between the two lines in proportion to their typical widths (equal carriageways meet at the midline; a
# ramp beside an expressway doesn't cut the expressway's lanes)
for li, m in enumerate(M):
    RAW, NB, S = m['RAW'], m['NB'], m['S']; tl, tr_ = m['typ']
    for k in np.flatnonzero(np.isfinite(RAW[:, 0]) | np.isfinite(RAW[:, 1])):
        lo, hi = RAW[k]
        for o_, lo_id in NB.get(k, []):
            hw_o = (abs(M[lo_id]['typ'][0]) + abs(M[lo_id]['typ'][1])) / 2
            if o_ > 0 and np.isfinite(hi): hi = min(hi, o_ * tr_ / (tr_ + hw_o))
            elif o_ < 0 and np.isfinite(lo): lo = max(lo, o_ * (-tl) / (-tl + hw_o))
        if np.isfinite(lo) and lo > 0.5 * tl: lo = np.nan   # (a side inside half the road's typical side: the level drifted off, not an edge)
        if np.isfinite(hi) and hi < 0.5 * tr_: hi = np.nan
        S[k] = lo, hi

# ---- 3. edges: robust, few straight pieces, straight across gaps
def seg_fit(ss, ys, pen=6.0, MINP=25):
    n = len(ss)
    c1 = np.r_[0, np.cumsum(np.ones(n))]; cx = np.r_[0, np.cumsum(ss)]; cy = np.r_[0, np.cumsum(ys)]; cxx = np.r_[0, np.cumsum(ss * ss)]; cxy = np.r_[0, np.cumsum(ss * ys)]; cyy = np.r_[0, np.cumsum(ys * ys)]
    def fitc(i, j):
        mm = c1[j] - c1[i]; sx = cx[j] - cx[i]; sy = cy[j] - cy[i]; sxx = cxx[j] - cxx[i]; sxy = cxy[j] - cxy[i]; syy = cyy[j] - cyy[i]; dd = mm * sxx - sx * sx
        if mm < 2 or dd < 1e-9: return max(syy - sy * sy / max(mm, 1), 0.0), 0.0, sy / max(mm, 1)
        k = (mm * sxy - sx * sy) / dd; b0 = (sy - k * sx) / mm; return max(syy - 2 * k * sxy - 2 * b0 * sy + k * k * sxx + 2 * k * b0 * sx + mm * b0 * b0, 0.0), k, b0
    minp = min(MINP, n); best = np.full(n + 1, np.inf); best[0] = 0.0; arg = np.zeros(n + 1, int)
    for j in range(minp, n + 1):
        for i in range(0, j - minp + 1):
            if np.isfinite(best[i]):
                v = best[i] + fitc(i, j)[0] + pen
                if v < best[j]: best[j] = v; arg[j] = i
    cuts = [n]
    while cuts[-1] > 0: cuts.append(arg[cuts[-1]])
    cuts = cuts[::-1]; return [(ss[cuts[q]], ss[cuts[q + 1] - 1]) + fitc(cuts[q], cuts[q + 1])[1:] for q in range(len(cuts) - 1)]
def edge_line(e, n):
    s = np.arange(n, dtype=float); ok = np.isfinite(e)
    if ok.sum() >= 5:
        with np.errstate(all='ignore'):
            fill = np.interp(s, s[ok], e[ok]); rm = median_filter(fill, 25, mode='nearest')
        ok &= np.abs(e - rm) < 1.0
    if ok.sum() < 5: return None
    pcs = seg_fit(s[ok], e[ok]); out = np.full(n, np.nan)
    for a_, b_, k, b0 in pcs:   # each piece over its own measured extent (a piece may span a gap when both sides line up)
        mm = (s >= a_) & (s <= b_); out[mm] = k * s[mm] + b0
    for q in range(len(pcs) - 1):   # between pieces (a gap, or where one ends and the next starts): from one line to the other over the whole stretch
        a_, b_ = pcs[q][1], pcs[q + 1][0]
        if b_ - a_ <= 1: continue
        ya, yb = pcs[q][2] * a_ + pcs[q][3], pcs[q + 1][2] * b_ + pcs[q + 1][3]; mm = (s > a_) & (s < b_); u = (s[mm] - a_) / (b_ - a_); out[mm] = ya + (yb - ya) * u * u * (3 - 2 * u)
    g = np.isfinite(out); out = np.interp(s, s[g], out[g])   # (past the measured ends: the end value held)
    return gaussian_filter1d(out, 3.0, mode='nearest')
REP = {'lines': len(M), 'default_width': 0, 'deck_m': 0} | REP0
for m in M:
    n = len(m['Q']); Le, Re = edge_line(m['S'][:, 0], n), edge_line(m['S'][:, 1], n)
    if Le is None or Re is None:
        gl, gr = np.isfinite(m['S'][:, 0]), np.isfinite(m['S'][:, 1])
        lo = float(np.median(m['S'][gl, 0])) if gl.sum() >= 3 else -3.5; hi = float(np.median(m['S'][gr, 1])) if gr.sum() >= 3 else 3.5
        if m['hidden'].any() and (gl.sum() < 3 or gr.sum() < 3):   # (a hidden road with nothing measured: the width of the road over it)
            cv = np.bincount(m['cover_li'][m['cover_li'] >= 0]).argmax() if (m['cover_li'] >= 0).any() else -1
            if cv >= 0: lo, hi = M[cv]['typ']
        if gl.sum() < 3 or gr.sum() < 3: REP['default_width'] += 1
        Le = np.full(n, lo) if Le is None else Le; Re = np.full(n, hi) if Re is None else Re
    Le = np.minimum(Le, -1.5); Re = np.maximum(Re, 1.5)   # (at least 3 m wide)
    m['L'], m['R'] = Le, Re; REP['deck_m'] += int(m['deck'].sum())
# ---- roads built after the scan (bridge / embankment with nothing of it scanned): the widths measured there are the old
# pavement's. Their width comes from OSM lanes (3.6 m each + 1 m shoulders), blended over 20 m into the measured width where
# they join scanned road; a road running alongside one keeps clear of it (its edge on that side stops 0.5 m short)
from scipy.ndimage import distance_transform_edt
PS = [(li, k) for li, m in enumerate(M) for k in np.flatnonzero(m.get('pscan', np.zeros(0, bool)))]
for li, m in enumerate(M):
    ps = m.get('pscan')
    if ps is None or not ps.any(): continue
    ln = np.array([float(str(_WT.get(int(w_), {}).get('lanes', '1')).split(';')[0] or 1) for w_ in m['wid']]); W = ln * 3.6 + 2.0
    wgt = np.clip(1 - distance_transform_edt(~ps) / 20.0, 0, 1); wgt = wgt * wgt * (3 - 2 * wgt)
    m['L'] = wgt * (-W / 2) + (1 - wgt) * m['L']; m['R'] = wgt * (W / 2) + (1 - wgt) * m['R']
REP['postscan_capped_m'] = 0
if PS:
    PQ = np.array([M[li]['Q'][k] for li, k in PS]); PT = cKDTree(PQ)
    for li, m in enumerate(M):
        own_ps = m.get('pscan', np.zeros(len(m['Q']), bool)); Lc, Rc = m['L'].copy(), m['R'].copy(); hit = np.zeros(len(m['Q']), bool); capL = np.zeros(len(m['Q']), bool); capR = np.zeros(len(m['Q']), bool)
        for k in range(len(m['Q'])):
            if own_ps[k]: continue
            for q in PT.query_ball_point(m['Q'][k], 20.0):
                lj, kj = PS[q]
                if lj == li: continue
                r = M[lj]
                if abs(float(m['t'][k] @ r['t'][kj])) < 0.8: continue   # (alongside, not crossing)
                sL = float((r['Q'][kj] + r['nr'][kj] * r['L'][kj] - m['Q'][k]) @ m['nr'][k]); sR = float((r['Q'][kj] + r['nr'][kj] * r['R'][kj] - m['Q'][k]) @ m['nr'][k])
                lo, hi = min(sL, sR), max(sL, sR)
                if hi < 0: Lc[k] = max(Lc[k], hi + 0.5); hit[k] = True; capL[k] = True
                elif lo > 0: Rc[k] = min(Rc[k], lo - 0.5); hit[k] = True; capR[k] = True
                if hi < 0 or lo > 0: r.setdefault('alongside', np.zeros(len(r['Q']), bool))[kj] = True
        if hit.any():
            m['L'] = np.minimum(gaussian_filter1d(np.maximum(Lc, m['L']), 3.0, mode='nearest'), -1.5)
            m['R'] = np.maximum(gaussian_filter1d(np.minimum(Rc, m['R']), 3.0, mode='nearest'), 1.5); REP['postscan_capped_m'] += int(hit.sum()); m['capped_L'], m['capped_R'] = capL, capR

# ---- continuity: roads that meet end to end (ends within 1.5 m, pointing the same way) meet at the average of their edges,
# each blended to it over its last 25 m
ENDS = []
for li, m in enumerate(M):
    if len(m['Q']) < 3: continue
    for e_, k_, sgn in ((0, 0, -1), (1, len(m['Q']) - 1, 1)):
        ENDS.append((li, e_, k_, m['Q'][k_], m['t'][k_] * sgn))   # (outward direction)
TGT = {}
for a in range(len(ENDS)):
    for b in range(a + 1, len(ENDS)):
        la, ea, ka, pa, ta = ENDS[a]; lb, eb, kb, pb, tb = ENDS[b]
        if la == lb or np.hypot(*(pa - pb)) > 1.5 or float(ta @ tb) > -0.85: continue   # (outward directions opposite: one runs on into the other)
        ma, mb = M[la], M[lb]
        # b's edges in a's frame: the forward directions agree when a ends where b starts (or b ends where a starts); else they're reversed
        same = (ea == 1 and eb == 0) or (ea == 0 and eb == 1)
        bl, br = (mb['L'][kb], mb['R'][kb]) if same else (-mb['R'][kb], -mb['L'][kb])
        avg = ((ma['L'][ka] + bl) / 2, (ma['R'][ka] + br) / 2)
        TGT[(la, ea)] = avg; TGT[(lb, eb)] = avg if same else (-avg[1], -avg[0])
for (li, e_), (tl_, tr2) in TGT.items():
    m = M[li]; n = len(m['Q']); dist = np.arange(n, dtype=float) if e_ == 0 else (n - 1 - np.arange(n, dtype=float)); w = np.clip(1 - dist / 25.0, 0, 1); w = w * w * (3 - 2 * w)
    k_ = 0 if e_ == 0 else n - 1; m['L'] = m['L'] + w * (tl_ - m['L'][k_]); m['R'] = m['R'] + w * (tr2 - m['R'][k_])
REP['joined_ends'] = len(TGT)
# ---- outputs: deck polygons (road outlines on decks), whole-road corridors for the fill
def ribbon(m, k0, k1):
    Q, nr = m['Q'][k0:k1], m['nr'][k0:k1]
    if len(Q) < 2: return None
    p = shapely.make_valid(shapely.Polygon(np.r_[Q + nr * m['L'][k0:k1, None], (Q + nr * m['R'][k0:k1, None])[::-1]]))
    return p if not p.is_empty else None
dp = []
for m in M:
    dk = m['deck']; n = len(dk)
    for rr in np.split(np.arange(n), np.flatnonzero(np.diff(dk.astype(int))) + 1):
        if dk[rr[0]]:
            p = ribbon(m, max(rr[0] - 2, 0), min(rr[-1] + 3, n))
            if p is not None: dp.append(p)
DECK = unary_union(dp).buffer(1.0, join_style='mitre').buffer(-1.0, join_style='mitre') if dp else shapely.Polygon()   # (closed by 1 m: no slivers between a one-way pair's two outlines)
DCHUNKS = []   # (outline piece ~10 m long, its level): rm9 meshes each deck level inside the pieces at that level only
for m in M:
    dk = m['deck']; n = len(dk)
    for rr in np.split(np.arange(n), np.flatnonzero(np.diff(dk.astype(int))) + 1):
        if not dk[rr[0]]: continue
        a0, a1 = max(rr[0] - 2, 0), min(rr[-1] + 3, n)
        for c0 in range(a0, a1 - 1, 10):
            p = ribbon(m, c0, min(c0 + 11, a1))
            if p is not None and np.isfinite(m['h'][c0:min(c0 + 11, a1)]).any(): DCHUNKS.append((p, float(np.nanmean(m['h'][c0:min(c0 + 11, a1)]))))
# ground roads without kerbs (motorways, trunks and their ramps): their drawn outline is their surface. City roadbed nearer to
# such a road's centre line than to any other road's, and outside its outline, is trimmed (rm9 RM9_MODEL)
NOKERB = {'motorway', 'motorway_link', 'trunk', 'trunk_link'}
gp, cells_pts, cells_lab = [], [], []
for li, m in enumerate(M):
    n = len(m['Q']); gr_ = ~m['deck']
    cells_pts.append(m['Q']); cells_lab.append(np.full(n, li))
    if m['cls'] not in NOKERB: continue
    for rr in np.split(np.arange(n), np.flatnonzero(np.diff(gr_.astype(int))) + 1):
        if gr_[rr[0]] and len(rr) >= 2:
            p = ribbon(m, max(rr[0] - 1, 0), min(rr[-1] + 2, n))
            if p is not None: gp.append(p)
GROUND = unary_union(gp).buffer(1.0, join_style='mitre').buffer(-1.0, join_style='mitre') if gp else shapely.Polygon()
_P = np.vstack(cells_pts); _L = np.concatenate(cells_lab); _k = np.unique(np.round(_P, 2), axis=0, return_index=True)[1]; _P, _L = _P[_k], _L[_k]
_vor = shapely.voronoi_polygons(shapely.MultiPoint(_P), extend_to=shapely.box(x0 - 50, z0 - 50, X1 + 50, Z1 + 50)); _cells = list(_vor.geoms)
_ct = shapely.STRtree(_cells); _own = np.full(len(_cells), -1)
for q_, l_ in zip(range(len(_P)), _L):
    for c_ in _ct.query(shapely.Point(*_P[q_]), predicate='intersects'): _own[c_] = l_
TRIM = unary_union([_cells[c_] for c_ in range(len(_cells)) if _own[c_] >= 0 and M[_own[c_]]['cls'] in NOKERB]).difference(GROUND.buffer(0.01)) if gp else shapely.Polygon()
# under a bridge built after the scan, the old pavement the scan shows is no road any more (not the road beside it either):
# trimmed from the road outlines, apart from the roads' own drawn outlines
def _outline(m_, sel):
    Q_ = m_['Q']; qs = []
    for k in np.flatnonzero(sel[:-1] & sel[1:]):
        qs.append(shapely.Polygon([Q_[k] + m_['nr'][k] * m_['L'][k], Q_[k + 1] + m_['nr'][k + 1] * m_['L'][k + 1], Q_[k + 1] + m_['nr'][k + 1] * m_['R'][k + 1], Q_[k] + m_['nr'][k] * m_['R'][k]]))
    return unary_union([q_.buffer(0) for q_ in qs]) if qs else shapely.Polygon()
_fp = unary_union([_outline(m, m['pscan'] & ~m['bury']).buffer(1.0) for m in M if 'pscan' in m and (m['pscan'] & ~m['bury']).any()])
PSTRIM = _fp.difference(unary_union([_outline(m, np.isfinite(m['h']) & ~m.get('pscan', np.zeros(len(m['Q']), bool))) for m in M if len(m['Q']) > 1]).buffer(0.01)) if not _fp.is_empty else shapely.Polygon()
_fa = unary_union([_outline(m, m['pscan'] & ~m['bury'] & m['alongside']).buffer(1.0) for m in M if 'alongside' in m])
PSTRIM_SW = _fa   # (sidewalk under such a bridge only where it runs beside a road: a road it crosses keeps its sidewalks)
REP['postscan_trim_m2'] = round(PSTRIM.area)
REP['ground_nokerb_m2'] = round(GROUND.area)
spans = []
for m in M:
    if not np.isfinite(m['h']).any() or len(m['Q']) < 2: continue
    spans.append({'road': m['name'][:40], 'class': m['cls'], 'length_m': len(m['Q']), 'gap_m': 0, 'kinds': ['MODEL'], 'pts': np.c_[m['Q'], m['h']].round(3).tolist(),
                  'left': np.round(m['L'], 2).tolist(), 'right': np.round(m['R'], 2).tolist(), 'remove': [], 'bury': m.get('bury', np.zeros(len(m['Q']), bool)).astype(int).tolist()})   # (bury: an embankment built after the scan - the old ground under the road is gone)
# ---- sidewalk bands: city sidewalk outlines are drawn from above (under a deck they follow the deck, or stop). Per street with
# kerbs, each side: the sidewalk's width outward from the drawn kerb edge, measured from the city outline where it's there; if a
# side has sidewalk for >= 30% of the street, its width (few straight pieces, as the edges) runs the whole street, 1-8 m;
# minus road outlines at about its level (it stops at a cross street's kerb). Height: the street's edge + kerb (rm34)
SWR = raster(O['sw']); BANDS = []; REP['sidewalk_sides'] = 0
WOFF = np.arange(0.25, 8.01, 0.5)
for li, m in enumerate(M):
    if m['cls'] in NOKERB or len(m['Q']) < 10: continue
    Q, nr, n = m['Q'], m['nr'], len(m['Q'])
    for e_, sg in ((m['L'], -1.0), (m['R'], 1.0)):
        P = Q[:, None, :] + nr[:, None, :] * (e_[:, None, None] + sg * WOFF[None, :, None]); i, j, ok = cells(P); sw_ = ok & SWR[j, i]
        w = np.full(n, np.nan)
        for k in range(n):
            st_ = np.flatnonzero(sw_[k][:3])
            if not len(st_): continue
            r = st_[0]
            while r + 1 < len(WOFF) and sw_[k][r + 1]: r += 1
            w[k] = WOFF[r] + 0.25
        if np.isfinite(w).mean() < 0.3: continue
        wl = edge_line(w, n)
        if wl is None: continue
        wl = np.clip(wl, 1.0, 8.0); REP['sidewalk_sides'] += 1
        for c0 in range(0, n - 1, 10):
            c1 = min(c0 + 11, n); qq, nn_ = Q[c0:c1], nr[c0:c1]
            inner, outer = qq + nn_ * e_[c0:c1, None], qq + nn_ * (e_[c0:c1] + sg * wl[c0:c1])[:, None]
            p = shapely.make_valid(shapely.Polygon(np.r_[inner, outer[::-1]]))
            if m.get('pscan', np.zeros(n, bool))[c0:c1].any() or m.get('capped_' + ('L' if sg < 0 else 'R'), np.zeros(n, bool))[c0:c1].any(): continue   # (a road built after the scan: no known sidewalk; nor on the side of a road it now runs beside)
            if not p.is_empty and np.isfinite(m['h'][c0:c1]).any(): BANDS.append([p, li, float(np.nanmean(m['h'][c0:c1]))])
# road outlines in ~10 m pieces with their level: a band loses what any road at about its level covers
RCH = []
for li, m in enumerate(M):
    n = len(m['Q'])
    for c0 in range(0, n - 1, 10):
        p = ribbon(m, c0, min(c0 + 11, n))
        if p is not None and np.isfinite(m['h'][c0:min(c0 + 11, n)]).any(): RCH.append((p, float(np.nanmean(m['h'][c0:min(c0 + 11, n)]))))
_rt = shapely.STRtree([p for p, _ in RCH]); SWB = []
for p, li, hb in BANDS:
    cut = [RCH[q][0] for q in _rt.query(p, predicate='intersects') if abs(RCH[q][1] - hb) < 2.5]
    p2 = p.difference(unary_union(cut)) if cut else p
    for g in getattr(p2, 'geoms', [p2]):
        if g.geom_type == 'Polygon' and g.area > 0.5: SWB.append((g, li))
REP['sidewalk_band_m2'] = round(sum(g.area for g, _ in SWB))
(D / f'rm33_{A}_model.pkl').write_bytes(pickle.dumps({'lines': [{k: m.get(k, np.zeros(len(m['Q']), bool)) for k in ('name', 'cls', 'Q', 'h', 'L', 'R', 'deck', 'S', 'hidden', 'solved', 'pscan')} for m in M], 'deck_polys': DECK, 'deck_chunks': DCHUNKS, 'ground_polys': GROUND, 'ground_trim': TRIM, 'postscan_trim': PSTRIM, 'postscan_trim_sw': PSTRIM_SW, 'sidewalk_bands': SWB}))
(D / f'rm33_{A}_spans.json').write_text(json.dumps(spans))
REP['deck_area_m2'] = round(DECK.area); (D / f'rm33_{A}_levels.json').write_text(json.dumps(globals().get('DECIS', []), indent=0)); REP['seconds'] = round(time.time() - t0, 1)
# plan render: measured edges (dots) and the drawn edges (lines)
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
fig, ax = plt.subplots(figsize=(18, 18)); ax.set_facecolor('#111')
ax.imshow(np.where(np.isfinite(HD), 1.0, np.where(np.isfinite(HG) & PAVE, 0.4, 0.0)), origin='lower', extent=(x0, x0 + nx * GR, z0, z0 + ny * GR), cmap='gray', vmin=0, vmax=1.5, alpha=0.8)
for m in M:
    Q, nr = m['Q'], m['nr']; c = 'orange' if m['deck'].any() else 'cyan'
    for e, se in ((m['L'], m['S'][:, 0]), (m['R'], m['S'][:, 1])):
        ax.plot(*(Q + nr * e[:, None]).T, '-', c=c, lw=0.8); g = np.isfinite(se); ax.plot(*(Q[g] + nr[g] * se[g, None]).T, '.', c='r', ms=0.8)
    ax.plot(*Q.T, '-', c='w', lw=0.3)
ax.set_aspect('equal'); ax.set_title(f'{A}: drawn road edges (cyan ground, orange on a deck), measured section edges (red dots); background: deck points bright, ground pavement dim')
plt.tight_layout(); plt.savefig(D / f'rm33_{A}.png', dpi=60)
print(A, json.dumps(REP))
