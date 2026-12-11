"""Road model: interpolation, stage 2 (v2). Fills the gaps stage 1 left, along the way they belong to.
 LINE mode (an OSM way runs through the gap): the profile along the way comes from the measured surface where the way runs
   in the open on either side. When two continuous surfaces run along the way (a road with a ramp stacked over it), the
   way's tags pick the level: tunnel or layer < 0 -> the lower, bridge or layer > 0 -> the higher, else the one that
   reaches the gap. The surface may stop up to 40 m short of the gap (the road can be hidden under something else first).
 PATH mode (no way): the gap's own centre-line network (its skeleton), a graph; heights solved on the graph by least
   squares: measured ends where branches leave the gap + ground points that get through (canopy), smoothed along it.
 Then: vertices take the profile (plus the measured cross-slope in line mode); rim vertices that touch measured surface
 are exact, blended in over 3 m. Never filled from sparse points alone (needs >= 1 measured end).
 NBI check: every inventory record with a clearance near the gap: implied road = the structure's deck top (scan) - 2.0 m
 - clearance; compared with the fill; > 1 m apart is flagged.
In: rm9_<A>.npz, rm15_<A>_stage2.pkl, points, OSM ways, NBI. Out: rm18_<A>.npz/json. s8 venv."""
import csv, json, pickle, sys, time
from pathlib import Path
import numpy as np
import shapely
import shapely.prepared
from shapely.geometry import LineString, Point, Polygon
import triangle as tr
from scipy.spatial import cKDTree
from scipy.sparse import lil_matrix, vstack as svstack, csr_matrix
from scipy.sparse.linalg import lsqr
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface'))
import common as C
D = Path(__import__('os').environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1] if len(sys.argv) > 1 else 'C'; t0 = time.time()
m = np.load(D / f'rm9_{A}.npz'); gaps = [g for g in pickle.loads((D / f'rm15_{A}_stage2.pkl').read_bytes()) if g.area >= 5]
samp = []
for sh in ('ground', 'deck'):
    if f'{sh}_X' not in m: continue
    X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1)
    T, h = T[ok], h[ok]
    for a, b in ((0, 1), (1, 2), (2, 0)):
        Pa, Pb = X[T[:, a]], X[T[:, b]]
        for t in np.linspace(0, 1, 7): samp.append(np.c_[Pa + (Pb - Pa) * t, h[:, a] + (h[:, b] - h[:, a]) * t])
S = np.vstack(samp); stree = cKDTree(S[:, :2])
pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz')
G = np.c_[pts['x'][pts['cls'] == 2], pts['z'][pts['cls'] == 2], pts['y'][pts['cls'] == 2]]; gtree = cKDTree(G[:, :2])
AP = np.c_[pts['x'], pts['z'], pts['y']]; atree = cKDTree(AP[:, :2])
_spm = np.isin(pts['cls'], [1, 2]); SP = AP[_spm]; SPG = (pts['cls'][_spm] == 2); SP1 = (pts['nret'][_spm] == 1); sptree = cKDTree(SP[:, :2])   # (SP1: single-return: hard surfaces; foliage returns several)   # (ground + unclassified: stairs come through unlabelled)
ways = {w['id']: w for w in C.osm_ways(A) if 'highway' in w['tags'] and len(w['x']) >= 2}
PATHY = ('footway', 'path', 'pedestrian', 'steps', 'cycleway')
def layer_of(t):
    try: return int(t.get('layer', '0'))
    except ValueError: return 0

# NBI with clearances (item 54B is metres with decimals in this file; 0 = not a road/rail below; 99.99 = no limit)
NBI = []
x0b, z0b, x1b, z1b = C.box(A)
with open(C.CACHE / 'nbi/NY2025.txt', newline='', encoding='latin-1') as fh:
    for r in csv.DictReader(fh, quotechar="'"):
        try:
            la, lo = r['LAT_016'].strip(), r['LONG_017'].strip()
            lat = int(la[:2]) + int(la[2:4]) / 60 + int(la[4:]) / 100 / 3600; lon = -(int(lo[:3]) + int(lo[3:5]) / 60 + int(lo[5:]) / 100 / 3600)
            clr = float(r['VERT_CLR_UND_054B'].strip())
        except (ValueError, KeyError): continue
        if r['VERT_CLR_UND_REF_054A'].strip() != 'H' or not (0.5 < clr < 30): continue
        x, z = C.ll2game(lon, lat)
        if x0b - 60 < x < x1b + 60 and z0b - 60 < z < z1b + 60:
            NBI.append({'carries': r['FACILITY_CARRIED_007'].strip(" '"), 'over': r['FEATURES_DESC_006A'].strip(" '"), 'clr': clr, 'x': float(x), 'z': float(z)})
print(f'stage-2 gaps {len(gaps)} ({sum(g.area for g in gaps):.0f} m2); NBI records with a clearance nearby: {len(NBI)} [{time.time()-t0:.1f}s]', flush=True)

def chains_along(P, ss, idx):
    """continuous measured surfaces along the samples idx of a line: [(s array, h array)] (longest-chain DP, repeated)"""
    cand = []
    for i in idx:
        q = stree.query_ball_point(P[i], 1.0)
        if not q: continue
        hh = np.sort(S[q, 2]); cl = [hh[0]]
        for v in hh[1:]:
            if v - cl[-1] > 0.3: cl.append(v)
        for v in cl: cand.append((ss[i], float(np.median(hh[np.abs(hh - v) <= 0.3]))))
    if not cand: return []
    cand = np.array(sorted(cand)); used = np.zeros(len(cand), bool); out = []
    for _ in range(4):
        k = len(cand); dp = np.where(used, 0, 1); prv = -np.ones(k, int)
        for i in range(k):
            if used[i]: continue
            for j in range(i - 1, -1, -1):
                ds = cand[i, 0] - cand[j, 0]
                if ds > 6: break
                if used[j] or ds <= 0: continue
                if abs(cand[i, 1] - cand[j, 1]) <= max(0.3, 0.12 * ds) and dp[j] + 1 > dp[i]: dp[i] = dp[j] + 1; prv[i] = j
        e = int(np.argmax(dp))
        if dp[e] < 5: break
        ch = []
        while e >= 0: ch.append(e); used[e] = True; e = prv[e]
        out.append(cand[ch[::-1]])
    return out

def line_profile(L, g, tags, road_low=False, ceiling=None):
    n = max(2, int(L.length)); ss = np.linspace(0, L.length, n); P = shapely.get_coordinates(shapely.line_interpolate_point(L, ss))
    inside = shapely.contains_xy(g.buffer(0.3), P[:, 0], P[:, 1])
    if not inside.any(): return None
    first, last = np.nonzero(inside)[0][[0, -1]]; anchors = []
    want = 'low' if (road_low or tags.get('tunnel') not in (None, 'no') or layer_of(tags) < 0) else 'high' if (tags.get('bridge') not in (None, 'no') or layer_of(tags) > 0) else 'reach'
    for side in (0, 1):
        idx = range(0, first) if side == 0 else range(last + 1, n); edge_s = ss[first] if side == 0 else ss[last]
        chs = [c for c in chains_along(P, ss, idx) if np.min(np.abs(c[:, 0] - edge_s)) <= 40 and (ceiling is None or np.median(c[:, 1]) <= ceiling)]
        if not chs: continue
        if want == 'low': ch = min(chs, key=lambda c: np.median(c[:, 1]))
        elif want == 'high': ch = max(chs, key=lambda c: np.median(c[:, 1]))
        else: ch = min(chs, key=lambda c: np.min(np.abs(c[:, 0] - edge_s)))
        near_end = ch[np.argsort(np.abs(ch[:, 0] - edge_s))[:10]]
        anchors += [(s_, h_, 'edge') for s_, h_ in near_end]
    if not any(a[2] == 'edge' for a in anchors): return None
    ea = np.array([(a, b) for a, b, _ in anchors])
    for i in np.nonzero(inside)[0][::4]:
        q = gtree.query_ball_point(P[i], 3.0)
        if len(q) >= 2:
            hq = float(np.median(G[q, 2]))
            if np.ptp(ea[:, 0]) > 1 and abs(hq - np.interp(ss[i], *ea[np.argsort(ea[:, 0])].T)) <= 0.5: anchors.append((ss[i], hq, 'sparse'))
    an = np.array([(a, b) for a, b, _ in anchors]); src = np.array([c for _, _, c in anchors]); o = np.argsort(an[:, 0]); an, src = an[o], src[o]
    b = np.round(an[:, 0] / 4).astype(int); bs = np.array([(an[b == k, 0].mean(), np.median(an[b == k, 1])) for k in np.unique(b)])
    prof = np.interp(ss, bs[:, 0], bs[:, 1]); w = max(1, int(10 / max(ss[1] - ss[0], 1e-6))); ker = np.ones(2 * w + 1) / (2 * w + 1)
    prof = np.convolve(np.r_[np.full(w, prof[0]), prof, np.full(w, prof[-1])], ker, 'valid')
    return {'L': L, 'ss': ss, 'prof': prof, 'an': an, 'src': src, 'level': want, 'grade': float(np.max(np.abs(np.gradient(prof, ss))))}

def path_network(g):
    """skeleton of the gap as a graph (nodes ~ every 0.5 m), its end nodes extended 6 m outward along their branch"""
    from skimage.morphology import skeletonize
    from PIL import Image, ImageDraw
    R = 0.25; bx = g.bounds; W, H = int((bx[2] - bx[0]) / R) + 4, int((bx[3] - bx[1]) / R) + 4
    im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im)
    for k_, rg in enumerate([g.exterior, *g.interiors]):
        q = (np.asarray(rg.coords) - [bx[0] - 2 * R, bx[1] - 2 * R]) / R; dr.polygon([tuple(v) for v in q], fill=1 if k_ == 0 else 0)
    sk = skeletonize(np.asarray(im, bool)); jj, ii = np.nonzero(sk)
    if len(jj) < 3: return None
    XY = np.c_[bx[0] - 2 * R + (ii + .5) * R, bx[1] - 2 * R + (jj + .5) * R]
    idx = -np.ones(sk.shape, int); idx[jj, ii] = np.arange(len(jj)); E = []
    for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):
        j2, i2 = jj + dj, ii + di; ok = (j2 < sk.shape[0]) & (i2 >= 0) & (i2 < sk.shape[1]); ok[ok] &= sk[j2[ok], i2[ok]]
        E += list(zip(idx[jj[ok], ii[ok]], idx[j2[ok], i2[ok]]))
    deg = np.bincount(np.array(E).ravel(), minlength=len(XY)) if E else np.zeros(len(XY), int)
    ends = np.nonzero(deg == 1)[0]
    # extensions: from each end, 6 m outward along the direction of its last 2 m of skeleton
    nbr = [[] for _ in range(len(XY))]
    for a, b in E: nbr[a].append(b); nbr[b].append(a)
    ext = []
    for e in ends:
        path = [e]; prev = -1
        while len(path) < 9:
            nx_ = [v for v in nbr[path[-1]] if v != prev]
            if len(nx_) != 1: break
            prev = path[-1]; path.append(nx_[0])
        d = XY[e] - XY[path[-1]]; nd = np.hypot(*d)
        if nd < 1e-6: continue
        d /= nd; ext.append((e, [XY[e] + d * t for t in (1, 2, 3, 4, 5, 6)]))
    return XY, E, ext

def path_profile(g):
    net = path_network(g)
    if net is None: return None
    XY, E, ext = net; n0 = len(XY); nodes = [XY]; Ex = list(E); anchors = {}
    for e, pts_ in ext:
        prev = e
        for p in pts_:
            k = n0 + sum(len(v) for v in nodes[1:]); nodes.append(np.array([p])); Ex.append((prev, k)); prev = k
            q = stree.query_ball_point(p, 0.8)
            if q: anchors[k] = (float(np.median(S[q, 2])), 'edge', 3.0)
    XYa = np.vstack(nodes); N = len(XYa)
    # the path's surface by TRACKING from its measured ends along the network: at every node, the candidate surfaces are the
    # height clusters of the ground + unclassified points within 0.6 m inside the path outline (a stair tread, the path,
    # canopy, a roof, a road edge...). From each measured end, step node to node taking the candidate that continues from
    # the last height at a walkable grade (0.3 m + 0.7 m per m: a stair); short stretches with nothing (<= 3 m) carry the
    # height over. Canopy, roofs and other levels jump away from the track and are never taken. Where ends disagree, the end
    # whose track explains the most nodes wins; an end that only reaches a few nodes before losing the track is dropped.
    gprep = shapely.prepared.prep(g.buffer(0.15))
    cands = [[] for _ in range(N)]
    for i in range(n0):
        q = [j for j in sptree.query_ball_point(XY[i], 0.6) if gprep.contains(Point(SP[j, 0], SP[j, 1]))]
        if not q: continue
        qa = np.asarray(q)[np.argsort(SP[q, 2])]; hh = SP[qa, 2]; isg = SPG[qa]; grp = [[0]]
        for j in range(1, len(hh)):
            if hh[j] - hh[grp[-1][-1]] > 0.3: grp.append([j])
            else: grp[-1].append(j)
        # a surface candidate: >= 3 points, or any labelled ground point (under canopy the path's ground comes one at a time)
        cands[i] = [(float(np.median(hh[c])), bool(isg[c].any()), float(np.mean(SP1[qa[c]])), len(c)) for c in grp if len(c) >= 3 or isg[c].any()]
    owng = [None] * N
    for i in range(n0):
        q = [j for j in gtree.query_ball_point(XY[i], 2.0) if gprep.contains(Point(G[j, 0], G[j, 1]))]
        if q: owng[i] = (np.hypot(G[q, 0] - XY[i, 0], G[q, 1] - XY[i, 1]), G[q, 2])
    def agrees(i, h):   # consistent with every one of the path's own ground points within 2 m (at a stair's grade over the distance)
        if owng[i] is None: return True
        dd_, gh_ = owng[i]; return bool(np.all(np.abs(gh_ - h) <= 0.15 + 0.7 * dd_))
    nbr = [[] for _ in range(N)]
    for a, b in Ex:
        d = float(np.hypot(*(XYa[a] - XYa[b]))); nbr[a].append((b, d)); nbr[b].append((a, d))
    seeds = [k for k, v in anchors.items() if v[1] == 'edge']
    tracks = {}
    import heapq
    for sd in seeds:
        hsel = {sd: anchors[sd][0]}; real = 0; dist = {sd: 0.0}; gapd = {sd: 0.0}; slope = {sd: 0.0}; pq = [(0.0, sd)]
        while pq:
            du, u = heapq.heappop(pq)
            if du > dist.get(u, 1e9) + 1e-9: continue
            for v, ds in nbr[u]:
                if v in hsel: continue
                hu = hsel[u]; carried = gapd[u] > 1.0
                tol = 0.08 + 0.7 * ds + 0.7 * gapd[u]   # (step: a stair's grade, nodes are ~0.25 m apart; after a carry, a steep path's grade over it)
                # after a carry, only a hard surface picks the track up again: labelled ground, or a mostly single-return cluster
                # a hard surface (labelled ground or a mostly single-return cluster) may pick the track up anywhere; any other cluster
                # (e.g. stairs under an overhead structure return multi-return pulses) only continues an unbroken track, never after a carry
                onstairs = gapd[u] == 0.0 and abs(slope[u]) > 0.2; pred = hu + slope[u] * ds
                cc = [c for c in cands[v] if abs(c[0] - hu) <= tol and (v >= n0 or agrees(v, c[0]))
                      and (c[1] or c[2] >= 0.34 or (onstairs and abs(c[0] - pred) <= 0.15))]
                if cc:
                    hsel[v] = min(cc, key=lambda c: abs(c[0] - (pred if onstairs else hu)))[0]; gapd[v] = 0.0
                    sl_ = (hsel[v] - hu) / max(ds, 1e-6); slope[v] = 0.8 * slope[u] + 0.2 * sl_   # (~2 m running grade)
                    if v < n0: real += 1
                elif gapd[u] + ds <= 8.0:   # nothing at this level here (nothing at all, or only canopy/roof/other levels): carry over
                    hsel[v] = hu; gapd[v] = gapd[u] + ds; slope[v] = slope[u]
                else: continue
                dist[v] = du + ds; heapq.heappush(pq, (dist[v], v))
        tracks[sd] = (real, hsel)
    assigned = {}; kept = []
    for sd in sorted(seeds, key=lambda k: -tracks[k][0]):
        real, hsel = tracks[sd]
        conflict = sum(1 for v, h in hsel.items() if v < n0 and v in assigned and abs(assigned[v] - h) > 0.3)
        agree = sum(1 for v, h in hsel.items() if v < n0 and v in assigned and abs(assigned[v] - h) <= 0.3)
        if assigned and conflict > max(2, agree): del anchors[sd]; continue
        if real < 3 and assigned: del anchors[sd]; continue
        kept.append(sd)
        for v, h in hsel.items():
            if v < n0 and v not in assigned and cands[v]: assigned[v] = h
    for v, h in assigned.items(): anchors[v] = (h, 'surface', 1.0)
    if not anchors: return None
    # least squares: anchors (weighted) + smoothness along every edge
    rows = lil_matrix((len(anchors) + len(Ex), N)); rhs = np.zeros(len(anchors) + len(Ex)); r = 0
    for k, (h_, _, w_) in anchors.items(): rows[r, k] = w_; rhs[r] = w_ * h_; r += 1
    lam = 0.25
    for a, b in Ex:
        d = max(np.hypot(*(XYa[a] - XYa[b])), 0.1); rows[r, a] = lam / d; rows[r, b] = -lam / d; r += 1
    sol = lsqr(rows.tocsr(), rhs, atol=1e-8, btol=1e-8)[0]
    steps = []
    for a, b in Ex:
        if a < n0 and b < n0:
            d = np.hypot(*(XYa[a] - XYa[b])); g_ = abs(sol[a] - sol[b]) / max(d, 1e-6)
            if g_ > 0.20: steps.append((a, b))
    stair_m = sum(np.hypot(*(XYa[a] - XYa[b])) for a, b in steps)
    return {'XY': XYa, 'h': sol, 'n0': n0, 'anchors': anchors, 'E': Ex, 'steps': steps, 'stairs_m': round(float(stair_m), 1)}

def fill_gap(g, gi):
    rep = {'gap': gi, 'area_m2': round(g.area)}
    ln = []
    zone = g.buffer(80)
    # a road is followed past the ends of its OSM pieces: the ways that cross the gap, joined with every way of the same
    # name/ref (and highway class) that connects to them, then clipped to 80 m around the gap
    hit = [w for w in ways.values() if LineString(np.c_[w['x'], w['z']]).intersects(g) and LineString(np.c_[w['x'], w['z']]).intersection(g).length >= 2]
    done = set()
    for w in hit:
        key = (w['tags'].get('name') or w['tags'].get('ref') or f"#{w['id']}", w['tags'].get('highway'))
        if key in done: continue
        done.add(key)
        same = [v for v in ways.values() if (v['tags'].get('name') or v['tags'].get('ref') or f"#{v['id']}", v['tags'].get('highway')) == key]
        merged = shapely.line_merge(shapely.MultiLineString([np.c_[v['x'], v['z']] for v in same]))
        tg = dict(w['tags'])
        if any(v['tags'].get('tunnel') not in (None, 'no') or layer_of(v['tags']) < 0 for v in same if LineString(np.c_[v['x'], v['z']]).intersects(g)): tg['tunnel'] = 'yes'
        for Lm in getattr(merged, 'geoms', [merged]):
            if not Lm.intersects(g) or Lm.intersection(g).length < 2: continue
            cl = Lm.intersection(zone)
            for part in getattr(cl, 'geoms', [cl]):
                if isinstance(part, LineString) and part.length > 3 and part.intersection(g).length >= 2: ln.append((part, tg, w['id']))
    cover = (g.intersection(shapely.union_all([p.buffer(6) for p, _, _ in ln])).area / g.area) if ln else 0
    if cover >= 0.6:
        # pass 1: each line's own choice; pass 2 (a road below grade): ignore any end surface > 4 m above that road's
        # lowest measured end (the bus station, a deck or roof over the road), so every carriageway uses the road's own level
        keyf = lambda tg: (tg.get('name') or tg.get('ref'), tg.get('highway'))
        first_pass = [(L, tg, line_profile(L, g, tg)) for L, tg, _ in ln]
        floor = {}
        for L, tg, p in first_pass:
            if p and p['level'] == 'low':
                e = p['an'][p['src'] == 'edge', 1]
                if len(e): floor[keyf(tg)] = min(floor.get(keyf(tg), 1e9), float(np.min(e)))
        profs, pk = [], []
        for L, tg, p in first_pass:
            if keyf(tg) in floor: p = line_profile(L, g, tg, ceiling=floor[keyf(tg)] + 4.0)
            if p: profs.append(p); pk.append(keyf(tg))
        if len(profs) > 1:   # a crossing street at another level (a different road) is not this gap's road
            lens = np.array([p['L'].intersection(g).length for p in profs]); meds = np.array([np.median(p['prof']) for p in profs])
            byroad = {}
            for k_, l_, md in zip(pk, lens, meds): byroad.setdefault(k_, []).append((l_, md))
            mainroad = max(byroad, key=lambda k_: sum(l_ for l_, _ in byroad[k_]))
            mmed = np.average([md for _, md in byroad[mainroad]], weights=[l_ for l_, _ in byroad[mainroad]])
            sel = [k_ == mainroad or abs(md - mmed) < 2.0 for k_, md in zip(pk, meds)]
            profs = [p for p, k_ in zip(profs, sel) if k_]
        if not profs: rep.update(filled=False, why='no way with a measured end at its level'); return rep, None
        mode = 'line'
    else:
        pp = path_profile(g)
        if pp is None: rep.update(filled=False, why='no measured end'); return rep, None
        mode = 'path'
    rings = [g.exterior, *g.interiors]; V, Sg, o2 = [], [], 0
    for rg in rings:
        q = np.asarray(shapely.segmentize(rg, 1.0).coords)[:-1]; V.append(q); Sg += [(o2 + i, o2 + (i + 1) % len(q)) for i in range(len(q))]; o2 += len(q)
    tin = {'vertices': np.vstack(V), 'segments': np.asarray(Sg)}
    holes = [np.asarray(Polygon(r).representative_point().coords[0]) for r in g.interiors]
    if holes: tin['holes'] = np.asarray(holes)
    t = tr.triangulate(tin, 'pq25a4Q'); XV, TT = t['vertices'], t['triangles']; nrim = sum(len(v) for v in V)
    if mode == 'line':
        lines = [p['L'] for p in profs]; dist = np.stack([shapely.distance(shapely.points(XV), L) for L in lines], 1); near = np.argmin(dist, 1); hv = np.zeros(len(XV))
        for li, p in enumerate(profs):
            sel = near == li
            if sel.any(): hv[sel] = np.interp(shapely.line_locate_point(p['L'], shapely.points(XV[sel])), p['ss'], p['prof'])
        rep.update(mode='line', ways=sorted({(p['level'],) for p in profs}), max_grade=round(max(p['grade'] for p in profs), 3),
                   anchors={'edge': int(sum((p['src'] == 'edge').sum() for p in profs)), 'sparse': int(sum((p['src'] == 'sparse').sum() for p in profs))})
    else:
        # vertex heights from the path's own network only (not the extension nodes reaching outside it, which may sit on another level)
        n0_ = pp['n0']; nt = cKDTree(pp['XY'][:n0_]); d_, j_ = nt.query(XV, k=3); w_ = 1 / np.maximum(d_, 0.2) ** 2; hv = (pp['h'][:n0_][j_] * w_).sum(1) / w_.sum(1)
        rep.update(mode='path', anchors={'edge': sum(v[1] == 'edge' for v in pp['anchors'].values()), 'surface': sum(v[1] == 'surface' for v in pp['anchors'].values())}, stairs_m=pp['stairs_m'])
    rim_h = np.full(len(XV), np.nan)
    for i in range(nrim):
        q = stree.query_ball_point(XV[i], 0.4)
        if q:
            hh = S[q, 2]; rim_h[i] = hh[np.argmin(np.abs(hh - hv[i]))]   # (the measured level nearest the fill: a structure overhead is ignored)
    seam = rim_h[:nrim] - hv[:nrim]; ok = np.isfinite(seam) & (np.abs(seam) < 1.0)
    rep['seam_step_before_blend_m'] = {'median': round(float(np.median(np.abs(seam[ok]))), 3), 'p90': round(float(np.percentile(np.abs(seam[ok]), 90)), 3)} if ok.any() else None
    rep['rim_touching_other_levels_m'] = round(float(np.sum(np.isfinite(seam) & ~ok)), 1)
    if ok.any():
        rt = cKDTree(XV[:nrim][ok]); d_, j_ = rt.query(XV, k=1); hv = hv + np.clip(1 - d_ / 3.0, 0, 1) * seam[ok][j_]
    # sparse ground points inside vs the fill
    from matplotlib.tri import Triangulation, LinearTriInterpolator
    itp = LinearTriInterpolator(Triangulation(XV[:, 0], XV[:, 1], TT), hv)
    gi_ = [k for k in gtree.query_ball_point(np.asarray(g.centroid.coords[0]), np.sqrt(g.area) * 2) if g.contains(Point(G[k, 0], G[k, 1]))]
    if gi_:
        rr = np.asarray(G[gi_, 2] - itp(G[gi_, 0], G[gi_, 1])); rr = rr[np.isfinite(rr)]
        rep['ground_points_inside'] = {'n': len(rr), 'within_0.15m': round(float(np.mean(np.abs(rr) < 0.15)), 2), 'median_abs_m': round(float(np.median(np.abs(rr))), 3)} if len(rr) else None
    # NBI check: records within 15 m of the gap
    chk = []
    for b_ in NBI:
        if g.distance(Point(b_['x'], b_['z'])) > 15: continue
        fz = itp(b_['x'], b_['z']); fz = float(fz) if np.isfinite(fz) else float(hv[np.argmin(np.hypot(XV[:, 0] - b_['x'], XV[:, 1] - b_['z']))])
        q = atree.query_ball_point([b_['x'], b_['z']], 4.0); above = AP[q, 2][AP[q, 2] > fz + 3]
        if not len(above): chk.append({'nbi': f"{b_['carries']} over {b_['over']}", 'clr': b_['clr'], 'result': 'no structure above the fill in the scan'}); continue
        top = float(np.percentile(above, 10)); implied = top - 2.0 - b_['clr']
        chk.append({'nbi': f"{b_['carries']} over {b_['over']}", 'clr': b_['clr'], 'deck_top_scan_m': round(top, 2), 'implied_road_m': round(implied, 2), 'fill_m': round(fz, 2), 'diff_m': round(fz - implied, 2), 'flag': abs(fz - implied) > 1.0})
    rep['nbi_checks'] = chk
    rep['filled'] = True; rep['triangles'] = int(len(TT))
    return rep, (XV, TT, hv, mode, (profs if mode == 'line' else pp))

REP, FX, FT, KEEP = [], [], [], []; off = 0
for gi, g in enumerate(sorted(gaps, key=lambda q: -q.area)):
    rep, res = fill_gap(g, gi); REP.append(rep); print(json.dumps(rep)[:900], flush=True)
    if res: XV, TT, hv, mode, extra = res; FX.append(np.c_[XV, hv]); FT.append(TT + off); off += len(XV); KEEP.append((g, res))
np.savez_compressed(D / f'rm18_{A}.npz', X=np.vstack(FX) if FX else np.zeros((0, 3)), T=np.vstack(FT) if FT else np.zeros((0, 3), int))
pickle.dump(KEEP, open(D / f'rm18_{A}_detail.pkl', 'wb'))
summ = {'gaps': len(gaps), 'gap_m2': round(sum(g.area for g in gaps)), 'filled': sum(r['filled'] for r in REP), 'filled_m2': sum(r['area_m2'] for r in REP if r['filled']),
        'nbi_flags': sum(c.get('flag', False) for r in REP for c in r.get('nbi_checks', [])), 'seconds': round(time.time() - t0, 1), 'per_gap': REP}
(D / f'rm18_{A}.json').write_text(json.dumps(summ, indent=1)); print({k: v for k, v in summ.items() if k != 'per_gap'})
