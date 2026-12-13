"""Centre-line coverage: for every metre of every OSM road (not footways), is there road surface AT THE ROAD'S OWN LEVEL?
Own level = the line's continuous path through the surfaces (DP: stays on one surface, may cross holes at road grade);
where the path has no sample, the level is interpolated between its neighbours (or held at the ends).
Each metre is: OK (surface within 0.3 m of own level), STEP (surface within 0.3-1.5 m: a step / misfit), OFF-LEVEL (only
surfaces at other levels: e.g. a deck above a hole), NONE (no surface at all in plan). Compared over three meshes:
measured (rm9), measured + separate fills (rm15/18/22), merged (rm25). Breaks (runs of not-OK) listed with positions.
Usage: rm29_coverage.py A -> out/rm29_<A>.json"""
import json, os, sys
from pathlib import Path
import numpy as np, shapely
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]
_SD = None   # (stage browser dumps: STAGE_DUMP=<dir>, tools/proto/stages/dump.py; off by default, additive only)
if os.environ.get('STAGE_DUMP'): import importlib.util as _ilu; _sds = _ilu.spec_from_file_location('stage_dump', Path(__file__).resolve().parents[1] / 'stages' / 'dump.py'); _SD = _ilu.module_from_spec(_sds); _sds.loader.exec_module(_SD)
def meshes():
    m = np.load(D / f'rm9_{A}.npz'); P, H = [], []
    for sh in ('ground', 'deck'):
        if f'{sh}_X' not in m: continue
        X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; h = Y[T, (tc - 1)[:, None]]; ok = np.all(np.isfinite(h), 1); P.append(X[T[ok]]); H.append(h[ok])
    meas = (np.vstack(P), np.vstack(H)); fP, fH = list(P), list(H)
    for f in ('rm15', 'rm18', 'rm22'):
        F = np.load(D / f'{f}_{A}.npz')
        if len(F['T']): fP.append(F['X'][F['T']][:, :, :2]); fH.append(F['X'][F['T']][:, :, 2])
    z = np.load(next(D / f'{p}_{A}.npz' for p in ('rm32', 'rm34', 'rm31', 'rm25') if (D / f'{p}_{A}.npz').exists())); V, T = z['V'], z['T']   # (merged = after spans, once there are any)
    if 'cls' in z.files and 'layer' in z.files: T = T[z['cls'] == 1]   # (a classed mesh: its road only - earth held under a deck, kerb faces and sidewalks aren't a road's level)
    return {'measured': meas, 'separate_fills': (np.vstack(fP), np.vstack(fH)), 'merged': (V[T][:, :, :2], V[T][:, :, 2])}
SKIP = {'footway', 'path', 'steps', 'cycleway', 'pedestrian', 'corridor', 'track', 'bridleway', 'elevator', 'platform', 'proposed', 'construction'}
x0, z0, x1, z1 = CM.box(A); inner = shapely.box(x0 + 10, z0 + 10, x1 - 10, z1 - 10)
# lines: every road way, chained end to end where exactly two ways meet at a node (a ramp continuing as another way is one
# line, so its level carries through under a deck); named roads chain the same way
WAYS = [w for w in CM.osm_ways(A) if 'highway' in w['tags'] and w['tags']['highway'] not in SKIP and len(w['x']) >= 2]
WG = [shapely.LineString(np.c_[w['x'], w['z']]) for w in WAYS]; WT = shapely.STRtree(WG)
# OSM topology: ways that share a node (exact coordinates) are connected; roads that cross without a shared node are on
# different levels by definition
_node = {}
for w in WAYS:
    for x_, z_ in zip(w['x'], w['z']): _node.setdefault((round(x_, 4), round(z_, 4)), set()).add(w['id'])
NB = {w['id']: set() for w in WAYS}
for ids in _node.values():
    for a_ in ids: NB[a_] |= ids
CONN = {k: set().union(*[NB[j] for j in v]) | v for k, v in NB.items()}   # (two hops: through short junction pieces)
WNAME = {w['id']: (w['tags'].get('name') or w['tags'].get('ref') or '') for w in WAYS}
def connected(a_, b_): return a_ == b_ or b_ in CONN.get(a_, ()) or (WNAME.get(a_) and WNAME.get(a_) == WNAME.get(b_))
import pickle
LINES = []
_grp = {}
for w, g in zip(WAYS, WG):
    nm = w['tags'].get('name') or w['tags'].get('ref'); _grp.setdefault(nm or '(unnamed)', []).append(g)
_ml = []
for nm, gs in _grp.items():   # named roads chain by name (through their splits); unnamed ways chain where two meet end to end
    Lg = shapely.line_merge(shapely.MultiLineString([np.asarray(g.coords) for g in gs])); _ml += [(nm, g) for g in getattr(Lg, 'geoms', [Lg]) if g.geom_type == 'LineString']
_cl = []   # (clip each line on its own: clipping them together splits every line at every crossing)
for nm_, g in _ml:
    c_ = g.intersection(inner); _cl += [(nm_, x) for x in getattr(c_, 'geoms', [c_]) if x.geom_type == 'LineString']
META = []   # per line: its own group (the name it was chained by) and, per sample, its own way and that way's OSM layer
def _layer_of(w):
    try: l = int(w['tags'].get('layer', '0'))
    except ValueError: l = 0
    if l == 0 and w['tags'].get('bridge') not in (None, 'no'): l = 1
    if l == 0 and w['tags'].get('tunnel') not in (None, 'no'): l = -1
    return l
for grp_, L in _cl:
    if L.geom_type != 'LineString' or L.length < 2: continue
    n = int(L.length) + 1; Q = shapely.get_coordinates(shapely.line_interpolate_point(L, np.linspace(0, L.length, n)))
    ws = [WAYS[j] for j in WT.query(L.buffer(0.5), predicate='intersects') if WG[j].intersection(L.buffer(0.5)).length > 0.5 * min(WG[j].length, L.length) or WG[j].intersection(L.buffer(0.5)).length > 10]
    if not ws: continue
    lw = sorted(ws, key=lambda w: -shapely.LineString(np.c_[w['x'], w['z']]).length)
    names = list(dict.fromkeys((w['tags'].get('name') or w['tags'].get('ref') or f"#{w['id']}") for w in lw)); name = names[0] if len(names) == 1 else ' + '.join(names[:3])
    cl = lw[0]['tags']['highway']
    def lay(w):
        try: return int(w['tags'].get('layer', '0'))
        except ValueError: return 0
    up = all(w['tags'].get('bridge') not in (None, 'no') or lay(w) > 0 for w in ws); down = any(w['tags'].get('tunnel') not in (None, 'no') or lay(w) < 0 for w in ws)
    wg_ = [shapely.LineString(np.c_[w['x'], w['z']]) for w in ws]; dmat = np.array([shapely.distance(shapely.points(Q), g) for g in wg_])
    wid = np.array([ws[k]['id'] for k in np.argmin(dmat, 0)])
    LINES.append((name, cl, up, down, Q, wid))
    own_ = [k for k, w in enumerate(ws) if (w['tags'].get('name') or w['tags'].get('ref') or '(unnamed)') == grp_] or list(range(len(ws)))   # (its own ways: a stacked deck's other level is not this road)
    kk = np.array(own_)[np.argmin(dmat[own_], 0)]; META.append({'group': grp_, 'wid': np.array([ws[k]['id'] for k in kk]), 'layer': np.array([_layer_of(ws[k]) for k in kk])})
if os.environ.get('RM29_CENTRES'):   # (check along another set of centre lines, same samples: a constructed layout's own, rm40)
    for e_ in pickle.loads(Path(os.environ['RM29_CENTRES']).read_bytes()):
        li_ = e_['li']
        if li_ < len(LINES) and len(e_['Q']) == len(LINES[li_][4]): LINES[li_] = LINES[li_][:4] + (np.asarray(e_['Q']),) + LINES[li_][5:]
if os.environ.get('RM29_META_ONLY'):
    import pickle as _pk; (D / f'rm29_{A}_meta.pkl').write_bytes(_pk.dumps(META)); print(A, 'meta', len(META)); sys.exit(0)
HIDDEN = None
if os.environ.get('RM29_MODEL') and (D / f'rm33_{A}_model.pkl').exists():
    import pickle as _pk2; _ml_ = _pk2.loads((D / f'rm33_{A}_model.pkl').read_bytes())['lines']
    if len(_ml_) == len(LINES): HIDDEN = [(m_.get('solved', m_.get('hidden', np.zeros(len(m_['Q']), bool))) | m_.get('hidden', np.zeros(len(m_['Q']), bool)), m_['h']) for m_ in _ml_]   # (every sample whose height the network solve set)
def run(TP, TH, keep=None, owners=None):
    TREE = shapely.STRtree(shapely.polygons(np.concatenate([TP, TP[:, :1]], 1)))
    tot = {'OK': 0, 'STEP': 0, 'JUMP': 0, 'OFF-LEVEL': 0, 'NONE': 0}; breaks = []
    for li, (name, cl, up, down, Q, wid) in enumerate(LINES):
        n = len(Q); ip, it = TREE.query(shapely.points(Q), predicate='intersects'); a, b, c = TP[it, 0], TP[it, 1], TP[it, 2]; v0, v1, v2 = b - a, c - a, Q[ip] - a
        den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
        l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den; hh = TH[it, 0] * (1 - l1 - l2) + TH[it, 1] * l1 + TH[it, 2] * l2
        cands = [np.unique(np.round(hh[ip == i], 2)) for i in range(n)]
        if HIDDEN is not None and li < len(HIDDEN) and HIDDEN[li][0].any():   # (road model: a hidden road is only on surface at its solved height, never on the deck over it)
            hm_, hmask = HIDDEN[li][1], HIDDEN[li][0]
            for i in np.flatnonzero(hmask[:n]): cands[i] = cands[i][np.abs(cands[i] - hm_[i]) < 1.0]
        excl = np.zeros(n, bool)
        if owners is not None and li in owners:   # surface belonging to a road this one crosses (no shared node) is not this road's
            for i, bad in owners[li].items():
                if not len(cands[i]): continue
                keepm = np.array([not any(abs(h - b) < 0.6 for b in bad) for h in cands[i]])
                if not keepm.all(): excl[i] = True; cands[i] = cands[i][keepm]
        Fs, Fh, Fr = [], [], []
        for i in range(n):
            c_ = cands[i]
            if not len(c_): continue
            rk = np.argsort(np.argsort(c_)) * 0.5; base = -rk if up else (rk if down else np.zeros(len(c_)))
            for q, hq in enumerate(c_): Fs.append(i); Fh.append(hq); Fr.append(base[q])
        own = np.full(n, np.nan)
        if Fs:
            Fs = np.array(Fs, float); Fh = np.array(Fh); Fr = np.array(Fr); nf = len(Fs); best = np.zeros(nf); bk = -np.ones(nf, int); lo_ = 0
            for f in range(nf):
                start = 0.3 * Fs[f] + Fr[f] * 3
                while Fs[lo_] < Fs[f] - 150: lo_ += 1
                hi_ = np.searchsorted(Fs, Fs[f], 'left')
                if hi_ > lo_:
                    ds = Fs[f] - Fs[lo_:hi_]; dh = np.abs(Fh[f] - Fh[lo_:hi_]); ok = dh <= 0.3 + 0.10 * ds
                    c2 = best[lo_:hi_] + dh + 0.3 * np.maximum(0, ds - 1) + Fr[f] * 0.02 + np.where(ok, 0, np.where(ds <= 2, 20, np.inf)); j_ = int(np.argmin(c2))
                    if c2[j_] < start: best[f] = c2[j_]; bk[f] = lo_ + j_; continue
                best[f] = start
            f = int(np.argmin(best + 0.3 * (n - 1 - Fs))); path = []
            while f >= 0: path.append(f); f = bk[f]
            ps = np.array([Fs[f] for f in path[::-1]]); ph = np.array([Fh[f] for f in path[::-1]]); own = np.interp(np.arange(n), ps, ph)
        st = []
        for i in range(n):
            c_ = cands[i]
            if not len(c_): st.append('OFF-LEVEL' if excl[i] else 'NONE'); continue
            d = np.min(np.abs(c_ - own[i])) if np.isfinite(own[i]) else 9
            st.append('OK' if d <= 0.3 else ('STEP' if d <= 1.5 else 'OFF-LEVEL'))
        # discontinuities ON a surface: a step (> 0.15 m beyond the local grade over 1 m) or a kink (grade change > 6% over 2 m)
        okm = np.array([x == 'OK' for x in st])
        for i in range(2, n - 3):
            if not okm[i - 2:i + 4].all(): continue
            g_in = (own[i] - own[i - 2]) / 2; g_out = (own[i + 3] - own[i + 1]) / 2; dh = own[i + 1] - own[i]
            if abs(dh - (g_in + g_out) / 2) > 0.15 or abs(g_out - g_in) > 0.06: st[i] = st[i + 1] = 'JUMP'
        for k in st: tot[k] += 1
        if keep is not None: keep.append((name, cl, Q, own, st))
        if WIDS is not None: WIDS.append(wid)
        i = 0
        while i < n:
            if st[i] == 'OK': i += 1; continue
            e = i
            while e < n and st[e] != 'OK': e += 1
            kinds = {k: st[i:e].count(k) for k in ('STEP', 'JUMP', 'OFF-LEVEL', 'NONE') if st[i:e].count(k)}
            breaks.append({'road': name[:30], 'class': cl, 'm': e - i, 'kinds': kinds, 'x': round(float(Q[(i + e - 1) // 2, 0]), 1), 'z': round(float(Q[(i + e - 1) // 2, 1]), 1), 'level': round(float(own[(i + e - 1) // 2]), 2) if np.isfinite(own[(i + e - 1) // 2]) else None})
            i = e
    n_all = sum(tot.values()); return {k: round(100 * v / n_all, 2) for k, v in tot.items()} | {'road_m': n_all, 'breaks': len(breaks)}, breaks
out = {}
WBYID = {w['id']: w for w in WAYS}
def wlayer(wid_):
    t = WBYID[int(wid_)]['tags']
    try: l = int(t.get('layer', '0'))
    except ValueError: l = 0
    if l == 0 and t.get('bridge') not in (None, 'no'): l = 1
    if l == 0 and t.get('tunnel') not in (None, 'no'): l = -1
    return l
def crossing_exclusions(TP, TH, p1):
    """roads that cross without a shared node but both claim the same height at the crossing: the surface belongs to the one
    that runs on it longer (layer breaks ties); the other road loses that surface across the owner's measured width"""
    TREE_ = shapely.STRtree(shapely.polygons(np.concatenate([TP, TP[:, :1]], 1)))
    def hts(Qs):
        ip, it = TREE_.query(shapely.points(Qs), predicate='intersects'); a, b, c = TP[it, 0], TP[it, 1], TP[it, 2]; v0, v1, v2 = b - a, c - a, Qs[ip] - a
        den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
        l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den; return ip, TH[it, 0] * (1 - l1 - l2) + TH[it, 1] * l1 + TH[it, 2] * l2
    def halfwidth(Q, k, h):
        t = Q[min(k + 1, len(Q) - 1)] - Q[max(k - 1, 0)]; t = t / max(np.hypot(*t), 1e-9); nrm = np.array([-t[1], t[0]]); off = np.arange(-20, 20.01, 0.5)
        ip, hh = hts(Q[k] + off[:, None] * nrm); ok = np.zeros(len(off), bool); ok[ip[np.abs(hh - h) < 0.3]] = True; c = len(off) // 2
        if not ok[c - 2:c + 3].any(): return 4.0
        l = r = c
        while l > 0 and ok[l - 1]: l -= 1
        while r < len(off) - 1 and ok[r + 1]: r += 1
        return min(max(abs(off[l]), abs(off[r])), 10.0)   # (a wide paved junction is not one road's width)
    def okrun(st, k):
        l = r = k
        while l > 0 and st[l - 1] == 'OK': l -= 1
        while r < len(st) - 1 and st[r + 1] == 'OK': r += 1
        return r - l
    def approach_misfit(o, st, k, hw_other):
        """|height at the crossing - the road's own approach (outside the other road's width, both sides), extended straight|"""
        d1 = int(hw_other + 3); d2 = d1 + 20; xs, ys = [], []
        for j in list(range(k - d2, k - d1)) + list(range(k + d1, k + d2)):
            if 0 <= j < len(o) and np.isfinite(o[j]) and st[j] == 'OK': xs.append(j); ys.append(o[j])
        if len(xs) < 5: return None
        c = np.polyfit(xs, ys, 1 if (min(xs) < k < max(xs)) else 1); return float(abs(np.polyval(c, k) - o[k]))
    G = [shapely.LineString(Q_) for _, _, Q_, _, _ in p1]; GT = shapely.STRtree(G); EXC = {}
    for la, ga in enumerate(G):
        for lb in GT.query(ga, predicate='intersects'):
            if lb <= la: continue
            ip_ = ga.intersection(G[lb])
            for pt in getattr(ip_, 'geoms', [ip_]):
                if pt.geom_type != 'Point': continue
                Qa, oa, sa = p1[la][2], p1[la][3], p1[la][4]; Qb, ob, sb = p1[lb][2], p1[lb][3], p1[lb][4]
                ka = int(np.argmin(np.hypot(*(Qa - [pt.x, pt.y]).T))); kb = int(np.argmin(np.hypot(*(Qb - [pt.x, pt.y]).T)))
                wa, wb = int(LINES[la][5][ka]), int(LINES[lb][5][kb])
                if connected(wa, wb) or not (np.isfinite(oa[ka]) and np.isfinite(ob[kb])) or abs(oa[ka] - ob[kb]) >= 0.6: continue
                # who really passes at that height: each road's own profile outside the other's width, extended to the crossing
                hwa, hwb = halfwidth(Qa, ka, oa[ka]), halfwidth(Qb, kb, ob[kb])
                ra, rb = approach_misfit(oa, sa, ka, hwb), approach_misfit(ob, sb, kb, hwa)
                if ra is None or rb is None or not (min(ra, rb) < 0.35 and max(ra, rb) >= 0.8): continue   # (only a clear call: one passes at that height, the other is >= 0.8 m off; else take nothing)
                win = la if ra < rb else lb; lose = lb if win == la else la
                Qw, ow = p1[win][2], p1[win][3]; kw = ka if win == la else kb; hw = hwa if win == la else hwb
                Ql = p1[lose][2]; kl = kb if win == la else ka; Lw = shapely.LineString(Qw)
                for i in range(max(0, kl - 80), min(len(Ql), kl + 81)):
                    d = Lw.distance(shapely.Point(*Ql[i]))
                    if d <= hw + 1.0:
                        j = int(np.argmin(np.hypot(*(Qw - Ql[i]).T)))
                        if np.isfinite(ow[j]): EXC.setdefault(lose, {}).setdefault(i, []).append(float(ow[j]))
    return EXC
SAMP = []; WIDS = None
LEVELS = os.environ.get('RM29_LEVELS', 'merged')   # (whose levels go out as each line's own: 'measured' - the scan's surfaces only - for the road model, never a
                                                   #  built mesh, or a guess under a deck comes back as a measurement; 'merged' to check a build)
from scipy.spatial import cKDTree as _KD
for k, (TP, TH) in meshes().items():
    if os.environ.get('RM29_MERGED_ONLY') and k != 'merged': continue
    p1 = []; run(TP, TH, p1)   # pass 1: every road's own level, to know who runs on which surface
    EXC = crossing_exclusions(TP, TH, p1)
    if k == LEVELS: WIDS = []
    s, br = run(TP, TH, SAMP if k == LEVELS else None, owners=EXC); out[k] = {'summary': s, 'breaks': sorted(br, key=lambda b: -b['m'])}; print(A, f'{k:15s}', s)
jp = D / f'rm29_{A}.json'; prev = json.loads(jp.read_text()) if jp.exists() else {}
prev.update(out); jp.write_text(json.dumps(prev, indent=1))
import pickle; (D / f'rm29_{A}_lines.pkl').write_bytes(pickle.dumps(SAMP)); (D / f'rm29_{A}_lines.src').write_text(LEVELS)
# SPANS. Every discontinuity in a road's profile (no surface at its level, a surface at another level, a step, a kink) is
# bridged from the nearest good stretch before it to the nearest good stretch after it (>= 3 m of good surface each side),
# widened until the two ends are within road grade (8%). The road gets a new surface along that span: a smooth profile
# (Hermite: the ends' heights and grades), as wide as the measured road at the two ends. Measured surface inside the span at
# this road's level is removed when it belongs to this road or to no road; another road's surface is never touched (the new
# surface stacks with it). Ends at a junction borrow the joining road's level (at least one end must be on this road).
TP, TH = meshes()['merged']; TREE = shapely.STRtree(shapely.polygons(np.concatenate([TP, TP[:, :1]], 1)))
MSRC = -np.ones((len(TP), 2), int)   # (removal is decided in rm31)
TC_ = TP.mean(1); THm = TH.mean(1)
def heights_at(Q):
    ip, it = TREE.query(shapely.points(Q), predicate='intersects'); a, b, c = TP[it, 0], TP[it, 1], TP[it, 2]; v0, v1, v2 = b - a, c - a, Q[ip] - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    return ip, TH[it, 0] * (1 - l1 - l2) + TH[it, 1] * l1 + TH[it, 2] * l2
def section(p, t, h):
    nrm = np.array([-t[1], t[0]]); off = np.arange(-15, 15.01, 0.25); Qs = p + off[:, None] * nrm
    ip, hh = heights_at(Qs); ok = np.zeros(len(off), bool); ok[ip[np.abs(hh - h) < 0.3]] = True; c = len(off) // 2
    if not ok[c - 6:c + 7].any(): return None
    c = c - 6 + int(np.argmax(ok[c - 6:c + 7])); l = r = c
    while l > 0 and ok[l - 1]: l -= 1
    while r < len(off) - 1 and ok[r + 1]: r += 1
    return off[l], off[r]
from scipy.spatial import cKDTree
LS_P = np.vstack([np.c_[Q, own, np.full(len(Q), li), WIDS[li]] for li, (_, _, Q, own, _) in enumerate(SAMP)]); LS_P = LS_P[np.isfinite(LS_P[:, 2])]
LST = cKDTree(LS_P[:, :2]); bx0, bz0, bx1, bz1 = x0 + 12, z0 + 12, x1 - 12, z1 - 12
def junction_heights(p, li, wend=None):
    """levels of other roads at this line end; with wend (this end's way), only roads connected to it (a shared node)"""
    if not (bx0 < p[0] < bx1 and bz0 < p[1] < bz1): return []
    q = [k for k in LST.query_ball_point(p, 2.5) if int(LS_P[k, 3]) != li and (wend is None or connected(int(wend), int(LS_P[k, 4])))]; return list(LS_P[q, 2])
def owner_other(c, h, li):
    """another road's line passes within 4 m of this point at this height (its own level within 0.3 m)"""
    q = LST.query_ball_point(c, 4.0); return any(int(LS_P[k, 3]) != li and abs(LS_P[k, 2] - h) < 0.3 for k in q)
def fit_edges(ds, Ls, Rs):
    """edges along a stretch of measured road (distance from the end ds >= 0): muddy sections (width or an edge > 1 m off the
    stretch's median: an obstruction, a merging lane) dropped, then each edge a robust straight line nearly parallel to the
    street (slope within 5%), read at the end. None if fewer than 3 clean sections."""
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
TYP = {}
def typical_edges(Q, own, good):
    """the road's own width: median (left, right) of its clean sections along the whole line (every 3rd good sample)"""
    li = li_cur[0]
    if li not in TYP:
        n = len(Q); js = [j for j in range(0, n, 3) if good[j]]; e = [sec_capped(Q, own, j) for j in js]; e = np.array([x for x in e if x is not None])
        if len(e) >= 3:
            W = e[:, 1] - e[:, 0]; ok = np.abs(W - np.median(W)) < 1.0; e = e[ok] if ok.sum() >= 3 else e
            TYP[li] = (float(np.median(e[:, 0])), float(np.median(e[:, 1])))
        else: TYP[li] = None
    return TYP[li]
def edge_fit(Q, own, good, k, d, reach=30):
    """the road's (left, right) offsets at sample k, from its clean good stretch running away from the gap (direction d); an
    edge more than 1.2 m off the road's typical edge (a gore, an obstruction) takes the typical edge: roads are a defined width"""
    f = edge_fit_raw(Q, own, good, k, d, reach); ty = typical_edges(Q, own, good)
    if ty is None: return f
    if f is None: return ty if (0 <= k < len(Q)) and good[k] else None
    return (f[0] if abs(f[0] - ty[0]) <= 1.2 else ty[0], f[1] if abs(f[1] - ty[1]) <= 1.2 else ty[1])
def sec_capped(Q, own, j):
    n = len(Q); t = Q[min(j + 1, n - 1)] - Q[max(j - 1, 0)]; t = t / max(np.hypot(*t), 1e-9); sec = section(Q[j], t, own[j])
    if sec is None: return None
    nr_ = np.array([-t[1], t[0]]); lo_, hi_ = sec
    for q in LST.query_ball_point(Q[j], 25.0):
        if int(LS_P[q, 3]) == li_cur[0] or abs(LS_P[q, 2] - own[j]) > 0.6: continue
        rel = LS_P[q, :2] - Q[j]; o_ = float(rel @ nr_); a_ = float(rel @ t)
        if abs(a_) > 2.0 or abs(o_) < 1.0: continue
        if o_ > 0: hi_ = min(hi_, o_ / 2)
        else: lo_ = max(lo_, o_ / 2)
    return lo_, hi_
def edge_fit_raw(Q, own, good, k, d, reach=30):
    n = len(Q)
    if not (0 <= k < n) or not good[k]: return None
    ds, Ls, Rs = [], [], []
    for j in range(k, k + d * reach, d):
        if not (0 <= j < n) or not good[j]: break
        r_ = sec_capped(Q, own, j)
        if r_ is None: continue
        lo_, hi_ = r_
        ds.append(abs(j - k)); Ls.append(lo_); Rs.append(hi_)
    return fit_edges(ds, Ls, Rs)
GRADE = 0.08; SPANS = []; UNRESOLVED = []; li_cur = [-1]
for li, (name, cl, Q, own, st) in enumerate(SAMP):
    li_cur[0] = li; n = len(Q); good = np.array([x == 'OK' for x in st]); i = 0
    while i < n:
        if good[i]: i += 1; continue
        e = i
        while e < n and not good[e]: e += 1
        # ends: the last good sample before / first after, each with >= 3 good samples behind it (else keep walking outward)
        a_ = i - 1
        while a_ >= 0 and not (good[max(0, a_ - 2):a_ + 1].all() and a_ >= 2): a_ -= 1
        b_ = e
        while b_ < n and not (good[b_:min(n, b_ + 3)].all() and b_ <= n - 3): b_ += 1
        ha = own[a_] if a_ >= 0 else None; hb = own[b_] if b_ < n else None
        def ext_grade(k, d):   # the good stretch's grade behind an end (to carry the road on at its own grade)
            j = np.arange(k, k + 6 * d, d); j = j[(j >= 0) & (j < n)]; j = j[good[j]] if len(j) else j
            return float(np.clip(np.polyfit(j, own[j], 1)[0], -GRADE, GRADE)) if len(j) >= 3 else 0.0
        if ha is None and i == 0:
            js = junction_heights(Q[0], li); a_ = 0
            if hb is not None:   # the road it connects to (shared node) sets the level, if reachable at road grade; else carry on on its own level
                ext = hb - ext_grade(b_, 1) * b_; jc = [h for h in junction_heights(Q[0], li, WIDS[li][0]) if abs(h - hb) <= 0.3 + GRADE * (n - 1)]
                ha = min(jc, key=lambda h: abs(h - ext)) if jc else ext
        if hb is None and e == n:
            js = junction_heights(Q[-1], li); b_ = n - 1
            if ha is not None:
                ext = ha + ext_grade(a_, -1) * (b_ - a_); jc = [h for h in junction_heights(Q[-1], li, WIDS[li][-1]) if abs(h - ha) <= 0.3 + GRADE * (n - 1)]
                hb = min(jc, key=lambda h: abs(h - ext)) if jc else ext
        on_road = (a_ >= 0 and i > 0 and good[a_]) or (b_ < n and e < n and good[b_])
        if ha is None or hb is None or not on_road:
            UNRESOLVED.append({'road': name[:40], 'm': int(e - i), 'x': round(float(Q[(i + e - 1) // 2, 0]), 1), 'z': round(float(Q[(i + e - 1) // 2, 1]), 1), 'why': 'no good end on one side'}); i = e; continue
        # widen until within road grade (walk the end that is further from the gap's middle... both, alternately), stop at good samples
        tries = 0
        while abs(hb - ha) > 0.3 + GRADE * (b_ - a_) and tries < 120:
            tries += 1
            can_a = a_ > 0 and i > 0; can_b = b_ < n - 1 and e < n
            if tries % 2 and can_a: a_ -= 1; ha = own[a_]
            elif can_b: b_ += 1; hb = own[b_]
            elif can_a: a_ -= 1; ha = own[a_]
            else: break
        if abs(hb - ha) > 0.3 + GRADE * (b_ - a_) or not (np.isfinite(ha) and np.isfinite(hb)):
            UNRESOLVED.append({'road': name[:40], 'm': int(e - i), 'x': round(float(Q[(i + e - 1) // 2, 0]), 1), 'z': round(float(Q[(i + e - 1) // 2, 1]), 1), 'why': f'ends {ha:.1f} / {hb:.1f} m too far apart for road grade'}); i = e; continue
        # profile: Hermite between the ends with their grades (from the good stretch behind each end, limited to road grade)
        def grade_at(k, d):
            j = np.arange(k, k + 4 * d, d); j = j[(j >= 0) & (j < n)]; j = j[good[j]] if len(j) else j
            return float(np.clip(np.polyfit(j, own[j], 1)[0], -GRADE, GRADE)) if len(j) >= 3 else (hb - ha) / max(b_ - a_, 1)
        ga, gb = grade_at(a_, -1), grade_at(b_, 1); Lg = max(b_ - a_, 1); t = np.linspace(0, 1, b_ - a_ + 1)
        prof = (2 * t ** 3 - 3 * t ** 2 + 1) * ha + (t ** 3 - 2 * t ** 2 + t) * Lg * ga + (-2 * t ** 3 + 3 * t ** 2) * hb + (t ** 3 - t ** 2) * Lg * gb
        ta = Q[min(a_ + 1, n - 1)] - Q[max(a_ - 1, 0)]; ta /= max(np.hypot(*ta), 1e-9); tb = Q[min(b_ + 1, n - 1)] - Q[max(b_ - 1, 0)]; tb /= max(np.hypot(*tb), 1e-9)
        sa = edge_fit(Q, own, good, a_, -1); sb = edge_fit(Q, own, good, b_, 1)   # (the road's edges fitted over up to 30 m beyond each end, not one section)
        if sa is None and sb is None: sa = sb = (-3.75, 3.75)
        sa = sa or sb; sb = sb or sa
        u_ = t * t * (3 - 2 * t); Lo = sa[0] + (sb[0] - sa[0]) * u_; Ro = sa[1] + (sb[1] - sa[1]) * u_   # (width it leaves -> width it enters, smoothstep)
        P_ = Q[a_:b_ + 1]; d_ = np.gradient(P_, axis=0); d_ /= np.maximum(np.hypot(*d_.T), 1e-9)[:, None]; nr = np.c_[-d_[:, 1], d_[:, 0]]
        El, Er = P_ + nr * Lo[:, None], P_ + nr * Ro[:, None]; corr = shapely.make_valid(shapely.Polygon(np.r_[El, Er[::-1]]))
        # what this span replaces: measured triangles inside it at this road's level (between its old level and the new profile)
        old = own[a_:b_ + 1]; rem = []
        cand = TREE.query(corr, predicate='intersects')
        if len(cand):
            inside = shapely.contains_xy(corr, TC_[cand, 0], TC_[cand, 1]); cand = cand[inside & (MSRC[cand, 0] >= 0)]
            if len(cand):
                kq = cKDTree(P_).query(TC_[cand])[1]; lo_ = np.minimum(old[kq], prof[kq]) - 0.6; hi_ = np.maximum(old[kq], prof[kq]) + 0.6
                for c_, l_, h_ in zip(cand, lo_, hi_):
                    if l_ <= THm[c_] <= h_ and not owner_other(TC_[c_], THm[c_], li): rem.append([int(MSRC[c_, 0]), int(MSRC[c_, 1])])
        SPANS.append({'road': name[:40], 'class': cl, 'length_m': int(b_ - a_), 'gap_m': int(e - i), 'kinds': sorted(set(st[i:e])), 'pts': np.c_[P_, prof].round(3).tolist(), 'left': np.round(Lo, 2).tolist(), 'right': np.round(Ro, 2).tolist(), 'remove': rem})
        i = e
sp = D / f'rm29_{A}_seeds.json'; old_ = json.loads(sp.read_text()) if sp.exists() else []
def key_(h_):
    a, b = h_['pts'][0], h_['pts'][-1]; e = sorted([(round(a[0] / 2), round(a[1] / 2)), (round(b[0] / 2), round(b[1] / 2))]); return (h_['road'], tuple(e))
have = {key_(h_) for h_ in old_}; new = []
for h_ in SPANS:
    if key_(h_) not in have: have.add(key_(h_)); new.append(h_)
sp.write_text(json.dumps(old_ + new)); print(f'  spans: {len(old_)} before, {len(new)} new (removing {sum(len(h_["remove"]) for h_ in new)} measured triangles); unresolved: {len(UNRESOLVED)}')
_j = json.loads(jp.read_text()); _j['unresolved'] = UNRESOLVED; _j.pop('conflicts', None); jp.write_text(json.dumps(_j, indent=1))
# node continuity: where two roads connect (shared node) at a line end, their levels there must agree
NODE_BREAKS = []
for li, (name, cl, Q, own, st) in enumerate(SAMP):
    for end, k in ((0, 0), (1, len(Q) - 1)):
        if not np.isfinite(own[k]): continue
        for h_ in junction_heights(Q[k], li, WIDS[li][k]):
            if abs(h_ - own[k]) > 0.6: NODE_BREAKS.append({'road': name[:40], 'x': round(float(Q[k, 0]), 1), 'z': round(float(Q[k, 1]), 1), 'own': round(float(own[k]), 2), 'joins_at': round(float(h_), 2)}); break
_j = json.loads(jp.read_text()); _j['node_breaks'] = NODE_BREAKS; jp.write_text(json.dumps(_j, indent=1)); print(f'  node breaks (connected roads meeting at different levels): {len(NODE_BREAKS)}')
if _SD: _SD.write_rm29(globals())
