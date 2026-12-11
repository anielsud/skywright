"""Underpass fill: roads whose own surface goes unmeasured where something passes over them (a deck, a ramp, a building).
Plan-view gap finding can't see these (the structure above covers the spot), so this works road by road, at the road's level:
 1. every OSM road (joined by name and class, as stage 2 does), sampled every metre;
 2. the continuous measured surfaces along it (longest-chain search, road grades), from the measured mesh + stage 1/2 fills;
 3. the road's own level: chains linked end to end at road grade (<= 8% across a gap); where several fit, the way's tags
    choose (below grade / tunnel -> the lower), else the one closest in height;
 4. a stretch of 3-200 m between two linked chains with nothing at the road's level = an underpass gap: filled by a smooth
    profile joining both ends (their heights and grades), across the road's measured width, with the measured cross-slope;
    only where no surface at that level already exists;
 5. checks: the clearance under whatever is overhead (scan points > 2.5 m above the fill), and NBI records nearby.
In: out/rm9_<A>.npz, rm15_<A>.npz, rm18_<A>.npz, points, OSM, NBI. Out: out/rm22_<A>.npz/json. s8 venv."""
import csv, json, os, sys, time
from pathlib import Path
import numpy as np
import shapely
import shapely.ops
from shapely.geometry import LineString, Point, Polygon
import triangle as tr
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface'))
import common as C
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; t0 = time.time()
m = np.load(D / f'rm9_{A}.npz'); f1 = np.load(D / f'rm15_{A}.npz'); f2 = np.load(D / f'rm18_{A}.npz')
import pickle
O = pickle.loads((D / f'rm9_{A}_outlines.pkl').read_bytes()); ROAD = shapely.union_all([O['rb'], O['md']]); ROADB = ROAD.buffer(1.0); shapely.prepare(ROADB)
# surface samples: measured mesh + stage-1/2 fills (x, z, h, source 0 measured / 1 fill)
samp = []
for sh in ('ground', 'deck'):
    if f'{sh}_X' not in m: continue
    X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        Pa, Pb = X[T[ok][:, a]], X[T[ok][:, b]]
        for t in np.linspace(0, 1, 5): samp.append(np.c_[Pa + (Pb - Pa) * t, h[ok][:, a] + (h[ok][:, b] - h[ok][:, a]) * t, np.zeros(len(Pa))])
    cen = X[T[ok]].mean(1); samp.append(np.c_[cen, h[ok].mean(1), np.zeros(len(cen))])
for F in (f1, f2):
    if len(F['T']):
        P = F['X'][F['T']]; samp.append(np.c_[P.mean(1)[:, :2], P.mean(1)[:, 2], np.ones(len(P))])
S = np.vstack(samp); stree = cKDTree(S[:, :2])
TRI_P, TRI_H = [], []
for sh in ('ground', 'deck'):
    if f'{sh}_X' not in m: continue
    X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1); TRI_P.append(X[T[ok]]); TRI_H.append(h[ok])
for F in (f1, f2):
    if len(F['T']): TRI_P.append(F['X'][F['T']][:, :, :2]); TRI_H.append(F['X'][F['T']][:, :, 2])
TRI_P = np.vstack(TRI_P); TRI_H = np.vstack(TRI_H); TREE = shapely.STRtree(shapely.polygons(np.concatenate([TRI_P, TRI_P[:, :1]], 1)))
def heights(P):
    """every surface height at each point: (point index, height) pairs"""
    ip, it = TREE.query(shapely.points(P), predicate='intersects')
    a, b, c = TRI_P[it, 0], TRI_P[it, 1], TRI_P[it, 2]; v0, v1, v2 = b - a, c - a, P[ip] - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-9, 1e-9, den)
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    return ip, TRI_H[it, 0] * (1 - l1 - l2) + TRI_H[it, 1] * l1 + TRI_H[it, 2] * l2
pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); AP = np.c_[pts['x'], pts['z'], pts['y']]; atree = cKDTree(AP[:, :2])
ways = [w for w in C.osm_ways(A) if 'highway' in w['tags'] and w['tags']['highway'] not in ('footway', 'path', 'steps', 'cycleway', 'pedestrian', 'track', 'bridleway', 'corridor', 'elevator') and len(w['x']) >= 2]
def layer_of(t):
    try: return int(t.get('layer', '0'))
    except ValueError: return 0
NBI = []
x0b, z0b, x1b, z1b = C.box(A)
with open(C.CACHE / 'nbi/NY2025.txt', newline='', encoding='latin-1') as fh:
    for r in csv.DictReader(fh, quotechar="'"):
        try:
            la, lo = r['LAT_016'].strip(), r['LONG_017'].strip()
            lat = int(la[:2]) + int(la[2:4]) / 60 + int(la[4:]) / 100 / 3600; lon = -(int(lo[:3]) + int(lo[3:5]) / 60 + int(lo[5:]) / 100 / 3600); clr = float(r['VERT_CLR_UND_054B'].strip())
        except (ValueError, KeyError): continue
        if r['VERT_CLR_UND_REF_054A'].strip() != 'H' or not (0.5 < clr < 30): continue
        x, z = C.ll2game(lon, lat)
        if x0b - 60 < x < x1b + 60 and z0b - 60 < z < z1b + 60: NBI.append({'carries': r['FACILITY_CARRIED_007'].strip(" '"), 'over': r['FEATURES_DESC_006A'].strip(" '"), 'clr': clr, 'x': float(x), 'z': float(z)})

def chains(P, ss):
    """continuous surfaces along the samples (longest-chain search at road grade, repeated): list of (s, h) arrays"""
    ip, hh = heights(P); cand = []
    for i in np.unique(ip):
        v = np.sort(hh[ip == i]); cl = [[v[0]]]
        for x in v[1:]:
            if x - cl[-1][-1] > 0.4: cl.append([x])
            else: cl[-1].append(x)
        for c in cl: cand.append((ss[i], float(np.median(c))))
    if not cand: return []
    cand = np.array(sorted(cand)); used = np.zeros(len(cand), bool); out = []
    for _ in range(8):
        k = len(cand); dp = np.where(used, 0, 1); prv = -np.ones(k, int)
        for i in range(k):
            if used[i]: continue
            for j in range(i - 1, -1, -1):
                ds = cand[i, 0] - cand[j, 0]
                if ds > 3: break
                if used[j] or ds <= 0: continue
                if abs(cand[i, 1] - cand[j, 1]) <= 0.25 + 0.12 * ds and dp[j] + 1 > dp[i]: dp[i] = dp[j] + 1; prv[i] = j
        e = int(np.argmax(dp))
        if dp[e] < 6: break
        ch = []
        while e >= 0: ch.append(e); used[e] = True; e = prv[e]
        out.append(cand[ch[::-1]])
    return out

# roads: joined by (name or ref, class)
groups = {}
for w in ways: groups.setdefault((w['tags'].get('name') or w['tags'].get('ref') or f"#{w['id']}", w['tags'].get('highway')), []).append(w)
REP, FX, FT = [], [], []; off = 0; SEEN = []
GENERIC = {'AVENUE', 'AVE', 'EXPRESSWAY', 'EXPWY', 'DRIVE', 'DR', 'STREET', 'ST', 'PARKWAY', 'PKWY', 'HIGHWAY', 'HWY', 'ROAD', 'RD', 'BRIDGE', 'THE', 'OF', 'EAST', 'WEST', 'NORTH', 'SOUTH', 'ENTRANCE', 'EXIT', 'NORTHBOUND', 'SOUTHBOUND', 'RAMP'}
def tokens(ws):
    """what NBI's 'feature under' text would call this road: significant name words + route numbers"""
    out = set()
    for w in ws:
        for k in ('name', 'ref', 'old_ref'):
            for t in w['tags'].get(k, '').upper().replace(';', ' ').replace('-', ' ').split():
                if t.isdigit() or (len(t) > 3 and t not in GENERIC): out.add(t)
    return out
import re
def nbi_matches(b_, tok):
    over = set(re.findall(r'[A-Z]+|\d+', b_['over'].upper().replace('I95', 'I 95').replace('95I', '95 I')))
    return bool(tok & over)
for key, ws in groups.items():
    TOK = tokens(ws)
    low = any(w['tags'].get('tunnel') not in (None, 'no') or layer_of(w['tags']) < 0 for w in ws)
    merged = shapely.line_merge(shapely.MultiLineString([np.c_[w['x'], w['z']] for w in ws]))
    for L in getattr(merged, 'geoms', [merged]):
        if L.length < 20: continue
        n = int(L.length); ss = np.linspace(0, L.length, n + 1); P = shapely.get_coordinates(shapely.line_interpolate_point(L, ss))
        chs = chains(P, ss)
        if len(chs) < 2: continue
        # link chains along s at road grade: start from the longest, extend both ways
        chs = sorted(chs, key=lambda c: -(c[-1, 0] - c[0, 0]))
        sel = [chs[0]]
        def link(fwd):
            while True:
                cur = max(sel, key=lambda c: c[-1, 0]) if fwd else min(sel, key=lambda c: c[0, 0])
                e_s, e_h = (cur[-1, 0], cur[-1, 1]) if fwd else (cur[0, 0], cur[0, 1])
                opts = []
                for c in chs:
                    if any(c is x for x in sel): continue
                    s_, h_ = (c[0, 0], c[0, 1]) if fwd else (c[-1, 0], c[-1, 1])
                    gap = (s_ - e_s) if fwd else (e_s - s_)
                    if gap < -1 or gap > 200: continue
                    if abs(h_ - e_h) <= 0.5 + 0.08 * max(gap, 0): opts.append((c, gap, h_))
                if not opts: return
                if low: c = min(opts, key=lambda o: (o[1] > 0, o[2]))[0]
                else: c = min(opts, key=lambda o: (o[1], abs(o[2] - e_h)))[0]
                sel.append(c)
        link(True); link(False)
        sel = sorted(sel, key=lambda c: c[0, 0])
        for a, b in zip(sel[:-1], sel[1:]):
            gs, ge = a[-1, 0], b[0, 0]
            if ge - gs < 3: continue
            mid = L.interpolate((gs + ge) / 2)
            if any(mid.distance(q) < 8 for q in SEEN): continue   # (the other carriageway of the same road: done once per side below)
            # profile: cubic Hermite between the chain ends (heights and grades over their last 6 m)
            def grade(c, end):
                k = c[-6:] if end else c[:6]
                return float(np.polyfit(k[:, 0], k[:, 1], 1)[0]) if len(k) >= 3 and np.ptp(k[:, 0]) > 0.5 else 0.0
            h0, h1, g0, g1 = a[-1, 1], b[0, 1], grade(a, True), grade(b, False); Lg = ge - gs
            def prof(s):
                t = np.clip((s - gs) / Lg, 0, 1); h00 = 2 * t ** 3 - 3 * t ** 2 + 1; h10 = t ** 3 - 2 * t ** 2 + t; h01 = -2 * t ** 3 + 3 * t ** 2; h11 = t ** 3 - t ** 2
                return h00 * h0 + h10 * Lg * g0 + h01 * h1 + h11 * Lg * g1
            # width: the road's roadbed across the line at both chain ends
            def width_at(s):
                p = np.asarray(L.interpolate(s).coords[0]); p2 = np.asarray(L.interpolate(min(L.length, s + 0.5)).coords[0]); t = (p2 - p) / max(np.hypot(*(p2 - p)), 1e-6); nrm = np.array([-t[1], t[0]])
                cut = LineString([p - nrm * 15, p + nrm * 15]).intersection(ROAD)
                parts = [q for q in getattr(cut, 'geoms', [cut]) if q.length > 0 and q.distance(Point(*p)) < 0.5]
                return parts[0].length if parts else None
            ws_ = [w_ for w_ in (width_at(max(0, gs - 2)), width_at(min(L.length, ge + 2))) if w_]
            wid = float(np.clip(np.median(ws_), 3.0, 14.0)) if ws_ else 7.0
            seg = shapely.ops.substring(L, gs - 0.5, ge + 0.5)
            corr = seg.buffer(wid / 2, cap_style='flat')
            # skip where a surface at this level already exists (only fill what's missing)
            corr = corr.intersection(ROADB)
            corr = max(getattr(corr, 'geoms', [corr]), key=lambda g_: g_.intersection(seg).length) if not corr.is_empty else corr
            if corr.is_empty or corr.area < 6 or corr.geom_type != 'Polygon': continue
            Pc = shapely.get_coordinates(shapely.segmentize(corr.exterior, 1.0))[:-1]
            t_ = tr.triangulate({'vertices': Pc, 'segments': np.c_[np.arange(len(Pc)), (np.arange(len(Pc)) + 1) % len(Pc)]}, 'pq25a6Q')
            XV, TT = t_['vertices'], t_['triangles']; sv = shapely.line_locate_point(L, shapely.points(XV)); hv = prof(sv)
            cen = XV[TT].mean(1); hc = prof(shapely.line_locate_point(L, shapely.points(cen))); ip_, hh_ = heights(cen)
            covered = np.zeros(len(TT), bool); covered[ip_[np.abs(hh_ - hc[ip_]) < 0.6]] = True
            if covered.mean() > 0.5: continue          # (the road is there already at this level)
            TT = TT[~covered]; used_v = np.unique(TT); remap = -np.ones(len(XV), int); remap[used_v] = np.arange(len(used_v)); XV, hv, TT = XV[used_v], hv[used_v], remap[TT]
            # checks: what's overhead (scan points 2.5-30 m above the fill within the corridor) -> clearance
            qa = atree.query_ball_point(np.asarray(corr.centroid.coords[0]), corr.length / 2 + 2)
            ov = [k_ for k_ in qa if corr.contains(Point(AP[k_, 0], AP[k_, 1]))]
            clr = None; clr_min = None; cover = 0.0
            if ov:
                so = shapely.line_locate_point(L, shapely.points(AP[ov, :2])); hov = AP[ov, 2] - prof(so); bins = np.arange(gs, ge + 2, 2.0); lows = []
                for b0 in bins:
                    k_ = (so >= b0) & (so < b0 + 2) & (hov > 2.0) & (hov < 40)
                    if k_.sum() < 8: continue
                    v = np.sort(hov[k_]); dense = [v[i_] for i_ in range(len(v) - 7) if v[i_ + 7] - v[i_] < 0.5]
                    if dense: lows.append(dense[0])
                cover = len(lows) / max(len(bins), 1); clr = round(float(np.median(lows)), 2) if lows else None; clr_min = round(float(np.min(lows)), 2) if lows else None
            if cover < 0.3: continue                   # (open sky: plan-view gap filling (stages 1-2) owns these; here only what's under something)
            nb = [{'nbi': f"{b_['carries']} over {b_['over']}", 'clr': b_['clr'], 'dist_m': round(corr.distance(Point(b_['x'], b_['z'])), 1)} for b_ in NBI if corr.distance(Point(b_['x'], b_['z'])) < 60 and nbi_matches(b_, TOK)]   # (NBI positions are rough: match by the road it spans)
            rep = {'road': key[0], 'class': key[1], 'below_grade': low, 'from_m': round(gs, 1), 'to_m': round(ge, 1), 'length_m': round(Lg, 1), 'width_m': round(wid, 1),
                   'ends_m': [round(h0, 2), round(h1, 2)], 'end_grades': [round(g0, 3), round(g1, 3)], 'max_grade': round(float(np.max(np.abs(np.gradient(prof(np.linspace(gs, ge, 50)), np.linspace(gs, ge, 50))))), 3),
                   'overhead_clearance_m': clr, 'overhead_share': round(cover, 2), 'kind': 'underpass' if cover >= 0.3 else 'open gap', 'nbi_nearby': nb, 'triangles': int(len(TT)), 'mid': [round(mid.x, 1), round(mid.y, 1)], 'line': np.round(shapely.get_coordinates(shapely.ops.substring(L, max(0, gs - 30), min(L.length, ge + 30))), 2).tolist(), 'fill_from_s': round(min(30, gs), 1)}
            if clr is not None and nb:
                rep['nbi_vs_scan'] = [{'nbi': x['nbi'], 'nbi_clr': x['clr'], 'scan_lowest_overhead': clr_min, 'implied_deck_depth_m': round(clr_min - x['clr'], 2), 'flag': not (0.3 <= clr_min - x['clr'] <= 3.5)} for x in nb]   # (aerial scan sees deck tops: top - NBI underside clearance = structure depth, expect ~0.3-3.5 m)
            REP.append(rep); SEEN.append(mid); FX.append(np.c_[XV, hv]); FT.append(TT + off); off += len(XV)
np.savez_compressed(D / f'rm22_{A}.npz', X=np.vstack(FX) if FX else np.zeros((0, 3)), T=np.vstack(FT) if FT else np.zeros((0, 3), int))
summ = {'underpass_fills': len(REP), 'area_m2': round(sum(r['length_m'] * r['width_m'] for r in REP)), 'seconds': round(time.time() - t0, 1), 'fills': REP}
(D / f'rm22_{A}.json').write_text(json.dumps(summ, indent=1)); print(json.dumps({k: v for k, v in summ.items() if k != 'fills'}))
for r in REP: print(f"  {r['kind']:9s} {r['overhead_share']:.2f} {r['road'][:30]:30s} {r['class']:12s} {r['length_m']:6.1f} m  ends {r['ends_m']}  clr {r['overhead_clearance_m']}  nbi {[(x['nbi'][:30], x['clr']) for x in r['nbi_nearby']][:2]}")
