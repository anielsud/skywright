"""Finish the merged surface (after the span loop): roads follow their own smooth profile, edges are smoothed, islands go.
 1. islands: pieces of surface with no road line on them and no touching path (plan <= 0.25 m, height < 0.6 m: kerbs) to a
    piece that has one are removed; roadbed islands >= 100 m2 are kept and pinned for review (e.g. a deck whose road is
    off-level);
 2. profile: each road's level along its centre line (on the surface at its own level) gets a smooth profile (robust local
    quadratic, sigma 5 m, widened to 8-30 m only where a kink is left): steps and kinks are noise. The road's own vertices (across its measured width, at its level) move
    by the correction at their place along the line (at most 1 m), fading to 0 over 2 m outside the width and 3 m past the
    line's ends; where roads overlap at one level the corrections average. Nothing is cut and nothing at another level moves;
 3. edges (off unless RM32_EDGES=1: rm9 now meshes on clean kerb lines): the roadbed edge and the surface edge are measured and smoothed
    (15 m running median, then sigma 2 m); edge vertices move across to the smoothed edge (at most 2 m), not near junctions
    (another road's line within the road's width + 3 m), and the vertices around follow (harmonic, within 6 m) so no
    triangle folds. Heights travel with their vertices.
In: out/rm31_<A>.npz (or rm25), rm29_<A>_lines.pkl. Out: out/rm32_<A>.npz (same fields) + json."""
import json, os, pickle, sys, time
from pathlib import Path
import numpy as np, shapely
from scipy import sparse
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from scipy.ndimage import median_filter, gaussian_filter1d, maximum_filter1d
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]; t0 = time.time(); rep = {}
src_f = next(D / f'{p_}_{A}.npz' for p_ in ('rm34', 'rm31', 'rm25') if (D / f'{p_}_{A}.npz').exists())
z = np.load(src_f); V = z['V'].astype(float).copy(); T = z['T']; F = {k: z[k] for k in z.files}
LINES = pickle.loads((D / f'rm29_{A}_lines.pkl').read_bytes())
_m33 = D / f'rm33_{A}_model.pkl'; _ML = pickle.loads(_m33.read_bytes())['lines'] if _m33.exists() else None; MH = [m_['h'] for m_ in _ML] if _ML is not None else None   # (the road model's profile: the snap's target)
if MH is not None and (len(MH) != len(LINES) or any(len(h_) != len(l_[2]) for h_, l_ in zip(MH, LINES))): MH = None

def tri_area(TP):
    u = TP[:, 1, :2] - TP[:, 0, :2]; w = TP[:, 2, :2] - TP[:, 0, :2]; return (u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0]) / 2
def tree_of(V, T):
    TP = V[T]; return TP, shapely.STRtree(shapely.polygons(np.concatenate([TP[:, :, :2], TP[:, :1, :2]], 1)))
def heights(TP, tree, Q):
    ip, it = tree.query(shapely.points(Q), predicate='intersects'); a, b, c = TP[it, 0], TP[it, 1], TP[it, 2]; v0, v1, v2 = b[:, :2] - a[:, :2], c[:, :2] - a[:, :2], Q[ip] - a[:, :2]
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    return ip, it, a[:, 2] * (1 - l1 - l2) + b[:, 2] * l1 + c[:, 2] * l2

# ---- 1. islands
TP, TREE = tree_of(V, T); n = len(T)
M = sparse.coo_matrix((np.ones(3 * n), (np.repeat(np.arange(n), 3), T.ravel())), shape=(n, len(V))).tocsr()
nc, lab = connected_components(M @ M.T, directed=False); area = np.bincount(lab, np.abs(tri_area(TP)), nc)
road = np.zeros(nc, bool)
for name, cl, Q, own, st in LINES:
    ip, it, hh = heights(TP, TREE, Q); ok = np.isfinite(own[ip]) & (np.abs(hh - own[ip]) < 0.6); road[lab[it[ok]]] = True
vl = np.full(len(V), -1); vl[T.ravel()] = np.repeat(lab, 3); used = np.unique(T)
pr = cKDTree(V[used, :2]).query_pairs(0.25, output_type='ndarray'); a_, b_ = used[pr[:, 0]], used[pr[:, 1]]
k_ = (vl[a_] != vl[b_]) & (np.abs(V[a_, 2] - V[b_, 2]) < 0.6)
ng, glab = connected_components(sparse.coo_matrix((np.ones(k_.sum()), (vl[a_[k_]], vl[b_[k_]])), shape=(nc, nc)), directed=False)
groad = np.zeros(ng, bool); groad[glab[road]] = True; isl = ~groad[glab]
cls = F['cls']; rbshare = np.bincount(lab, (cls == 1) * np.abs(tri_area(TP)), nc) / np.maximum(area, 1e-9)
keep_isl = isl & (rbshare > 0.5) & (area >= 100)
drop = isl[lab] & ~keep_isl[lab]
PINS = [{'kind': 'ISLAND?', 'm2': round(float(area[c])), 'x': round(float(TP[lab == c][:, :, 0].mean()), 1), 'z': round(float(TP[lab == c][:, :, 1].mean()), 1), 'h': round(float(TP[lab == c][:, :, 2].mean()), 1)} for c in np.flatnonzero(keep_isl)]
rep['islands'] = {'removed': int(len(np.unique(lab[drop]))), 'removed_m2': round(float(np.abs(tri_area(TP[drop])).sum())), 'kept_roadbed_for_review': PINS}
KEEP = ~drop; T = T[KEEP]; F = {k: (v[KEEP] if k not in ('V', 'walls') and len(v) == len(KEEP) else v) for k, v in F.items()}; cls = F['cls']
TP, TREE = tree_of(V, T)
# ---- refine: long edges split at their midpoints (on the surface: no change of shape) so the profile snap below has vertices
# to move everywhere; a big triangle (an interpolated deck end, a fill) otherwise can't follow its road's profile between corners
def refine(V, T, F, maxlen):
    V = np.asarray(V, float); nsplit = 0
    for _ in range(40):
        P = V[T]; el = np.stack([np.hypot(*(P[:, (i + 1) % 3, :2] - P[:, i, :2]).T) for i in range(3)], 1); lk = el.argmax(1); lm = el.max(1)
        cand = np.flatnonzero((lm > maxlen) & (F['cls'] == 1))   # (roadbed only: the snap moves road surfaces)
        if not len(cand): break
        ea = T[cand, lk[cand]]; eb = T[cand, (lk[cand] + 1) % 3]; key = np.minimum(ea, eb) * (len(V) + 1) + np.maximum(ea, eb)
        Ed = np.sort(np.stack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1), 2).reshape(-1, 2); allkey = Ed[:, 0] * (len(V) + 1) + Ed[:, 1]
        tri_of = np.repeat(np.arange(len(T)), 3); busy = np.zeros(len(T), bool); chosen = {}
        o = np.argsort(-lm[cand]); srt = np.argsort(allkey, kind='stable'); ks = allkey[srt]
        for q in o:
            k = key[q]; lo, hi = np.searchsorted(ks, k), np.searchsorted(ks, k, 'right'); ts = tri_of[srt[lo:hi]]
            if busy[ts].any(): continue
            busy[ts] = True; chosen[k] = (min(ea[q], eb[q]), max(ea[q], eb[q]))
        if not chosen: break
        mid = {}; newV = []
        for k, (u, v) in chosen.items(): mid[k] = len(V) + len(newV); newV.append((V[u] + V[v]) / 2)
        V = np.vstack([V, np.array(newV)]); keepT, addT, addI = [], [], []
        for t in range(len(T)):
            a_, b_, c_ = T[t]; done = False
            for (x, y, z_) in ((a_, b_, c_), (b_, c_, a_), (c_, a_, b_)):
                k = min(x, y) * (len(V) - len(newV) + 1) + max(x, y)
                if k in mid: m_ = mid[k]; addT += [[x, m_, z_], [m_, y, z_]]; addI += [t, t]; done = True; break
            if not done: keepT.append(t)
        nold = len(T); T = np.vstack([T[keepT], np.array(addT, int)]); idx = np.r_[np.array(keepT, int), np.array(addI, int)]
        F = {k_: (v_[idx] if k_ not in ('V', 'walls') and hasattr(v_, '__len__') and len(v_) == nold else v_) for k_, v_ in F.items()}
        nsplit += len(chosen)
    return V, T, F, nsplit
_nT0 = len(T); V, T, F, _ns = refine(V, T, F, 3.0); cls = F['cls']; TP, TREE = tree_of(V, T); rep['refine'] = {'edges_split': int(_ns), 'tris_before': int(_nT0), 'tris_after': int(len(T))}

# ---- per line: surface height at its own level, section (any surface / roadbed) at that level
OFF = np.arange(-15, 15.01, 0.25); C0 = len(OFF) // 2
def run_through(m):
    if not m[C0 - 4:C0 + 5].any(): return np.nan, np.nan
    c = C0 - 4 + int(np.argmax(m[C0 - 4:C0 + 5])); l = r = c
    while l > 0 and m[l - 1]: l -= 1
    while r < len(m) - 1 and m[r + 1]: r += 1
    return OFF[l], OFF[r]
LD = []
for li, (name, cl, Q, own, st) in enumerate(LINES):
    nq = len(Q); d = np.gradient(Q, axis=0) if nq > 1 else np.array([[1.0, 0]]); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]; nr = np.c_[-d[:, 1], d[:, 0]]
    hs = np.full(nq, np.nan); S = np.full((nq, 4), np.nan)   # surfL surfR rbL rbR
    ok = np.array([s in ('OK', 'JUMP', 'STEP') for s in st]) & np.isfinite(own)
    if ok.any():
        ip, it, hh = heights(TP, TREE, Q)
        for i in np.flatnonzero(ok):
            c_ = hh[ip == i]
            if len(c_): j = np.argmin(np.abs(c_ - own[i])); hs[i] = c_[j] if abs(c_[j] - own[i]) <= 1.5 else np.nan
        idx = np.flatnonzero(np.isfinite(hs))
        if len(idx):
            P = (Q[idx][:, None, :] + OFF[None, :, None] * nr[idx][:, None, :]).reshape(-1, 2); ip, it, hh = heights(TP, TREE, P)
            si, oi = ip // len(OFF), ip % len(OFF); lv = np.abs(hh - hs[idx][si]) < 0.3
            Ms = np.zeros((len(idx), len(OFF)), bool); Ms[si[lv], oi[lv]] = True; Mr = np.zeros_like(Ms); rb = lv & (cls[it] == 1); Mr[si[rb], oi[rb]] = True
            for q, i in enumerate(idx): S[i, :2] = run_through(Ms[q]); S[i, 2:] = run_through(Mr[q])
    LD.append({'Q': Q, 't': d, 'nr': nr, 'hs': hs, 'S': S})

# ---- 2. profile: smooth target, correction per sample, spread to the road's own vertices
RANK = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'motorway_link': 5, 'trunk_link': 5, 'primary_link': 5, 'secondary_link': 5, 'tertiary_link': 5, 'residential': 6, 'unclassified': 6}
def kinks(h):
    """samples where a profile still has a step (> 0.12 m beyond grade) or a kink (> 5% over 2 m): a bit inside rm29's limits"""
    b = np.zeros(len(h), bool)
    for i in range(2, len(h) - 3):
        g_in = (h[i] - h[i - 2]) / 2; g_out = (h[i + 3] - h[i + 1]) / 2
        if abs(h[i + 1] - h[i] - (g_in + g_out) / 2) > 0.12 or abs(g_out - g_in) > 0.05: b[i] = b[i + 1] = True
    return b
def whittaker(h, w, lam):
    n = len(h); Dm = sparse.diags([np.ones(n - 2), -2 * np.ones(n - 2), np.ones(n - 2)], [0, 1, 2], shape=(n - 2, n))
    return spsolve((sparse.diags(w) + Dm.T @ sparse.diags(lam[1:-1]) @ Dm).tocsc(), w * h)
def fit(h, anchor, robust=True, lam0=625.0):
    """penalised spline (second differences; ~5 m), robust (Tukey 0.25 m: bumps are noise), anchored samples held; where a kink
    is left the penalty grows there only (~10 .. 30 m)"""
    n = len(h); lam = np.full(n, lam0); wr = np.ones(n)
    for it_ in range(4):
        z = whittaker(h, np.where(anchor, 1e3, wr), lam)
        if robust: wr = np.maximum(np.clip(1 - ((h - z) / 0.25) ** 2, 0, 1) ** 2, 1e-3)   # (a smooth model target has no outliers: not robust there, or a stiffened stretch runs away from it)
    for lv in (1e4, 1e5, 8e5):
        b = kinks(z) & ~maximum_filter1d(anchor.astype(np.uint8), 3).astype(bool)
        if not b.any(): break
        lam = np.maximum(lam, lv * np.clip(gaussian_filter1d(maximum_filter1d(b.astype(float), 15), 3), 0, 1)); z = whittaker(h, np.where(anchor, 1e3, wr), lam)
    return z
SP = np.vstack([np.c_[L['Q'], np.full(len(L['Q']), li), np.arange(len(L['Q']))] for li, L in enumerate(LD)]); SPT = cKDTree(SP[:, :2])
def per_line_nearest(P, k=None, r=18.0):
    """for each point: (line, sample) pairs, the nearest sample of each line within r (each line queried on its own)"""
    PT = cKDTree(P); PI, LI, SI = [], [], []
    for li, L in enumerate(LD):
        near = PT.query_ball_point(L['Q'], r)
        cand = np.unique(np.concatenate([np.asarray(q, int) for q in near])) if len(near) else np.zeros(0, int)
        if not len(cand): continue
        d, sidx = cKDTree(L['Q']).query(P[cand]); k_ = d <= r; PI.append(cand[k_]); LI.append(np.full(k_.sum(), li)); SI.append(sidx[k_])
    return np.concatenate(PI), np.concatenate(LI), np.concatenate(SI)
# roads in rank order (class, then length): each settles its own surface; a lower road is held to what a higher one set where
# its line runs inside the higher road's width (a ramp meets the expressway's level, not the other way round); it may move any
# vertex except those inside a higher road's width that are nearer that road's line (a junction throat is split between them)
uv = np.unique(T); pos = -np.ones(len(V), int); pos[uv] = np.arange(len(uv)); pi, li_, si_ = per_line_nearest(V[uv, :2])
claim = np.zeros(len(uv)); locked = np.zeros(len(uv), bool); PROF = {'moved_verts': 0, 'anchored_samples': 0}; allc = []; moved = np.zeros(len(uv), bool)
# owner of each vertex: the nearest centre line among the roads at its level (a junction throat is split between the roads)
_own = np.array([LINES[l][3][q] for l, q in zip(li_, si_)]); _d = np.hypot(*(V[uv[pi], :2] - np.array([LINES[l][2][q] for l, q in zip(li_, si_)])).T)
_d = np.where(np.isfinite(_own) & (np.abs(V[uv[pi], 2] - np.nan_to_num(_own, nan=-1e9)) < 0.6), _d, np.inf); OWNER = -np.ones(len(uv), int); _best = np.full(len(uv), np.inf)
for q in np.argsort(-_d):
    if np.isfinite(_d[q]) and _d[q] <= _best[pi[q]]: _best[pi[q]] = _d[q]; OWNER[pi[q]] = li_[q]
order_ = np.argsort(li_, kind='stable'); li_s = li_[order_]; starts_ = np.searchsorted(li_s, np.arange(len(LD) + 1))
for l in sorted(range(len(LD)), key=lambda q: (RANK.get(LINES[q][1], 7), -len(LINES[q][2]))):
    L = LD[l]; name, cl, Q, own, st = LINES[l]; ok = np.array([x in ('OK', 'JUMP', 'STEP') for x in st]) & np.isfinite(own)
    if ok.sum() < 4: continue
    ip, it = TREE.query(shapely.points(Q), predicate='intersects'); hh = heights(V[T], TREE, Q)[2]   # (heights from the current vertices)
    hs = np.full(len(Q), np.nan); anchor = np.zeros(len(Q), bool)
    for i in np.flatnonzero(ok):
        k = np.flatnonzero(ip == i)
        if not len(k): continue
        j = k[np.argmin(np.abs(hh[k] - own[i]))]
        if abs(hh[j] - own[i]) > 1.5: continue
        hs[i] = hh[j]; anchor[i] = claim[pos[T[it[j]]]].min() > 0.95 and (MH is None or not np.isfinite(MH[l][i]) or abs(hh[j] - MH[l][i]) < 0.25)   # (inside a higher road's own width, not its fade; and on this road's own level: a surface metres away is another level)
    L['hs'] = hs; L['dz'] = np.full(len(Q), np.nan); idx = np.flatnonzero(np.isfinite(hs))
    for r_ in np.split(idx, np.flatnonzero(np.diff(idx) > 3) + 1):
        if len(r_) < 4 or anchor[r_].all(): continue
        tg = hs[r_] if MH is None else np.where(anchor[r_] | ~np.isfinite(MH[l][r_]), hs[r_], MH[l][r_])   # (to the road model's profile, built from the scan; inside a higher road's width, that road's surface)
        L['dz'][r_] = np.clip(fit(tg, anchor[r_], robust=MH is None) - hs[r_], -1.0, 1.0); PROF['anchored_samples'] += int(anchor[r_].sum())
    g_ = np.isfinite(L['dz']) & ~anchor; allc.append(L['dz'][g_])
    if os.environ.get('RM32_DEBUG') and l == int(os.environ['RM32_DEBUG'].split(',')[0]):
        _a, _b = map(int, os.environ['RM32_DEBUG'].split(',')[1:]); print('DBG hs', np.round(hs[_a:_b], 2).tolist(), 'dz', np.round(L['dz'][_a:_b], 2).tolist(), 'anchor', anchor[_a:_b].astype(int).tolist(), 'MH', None if MH is None else np.round(MH[l][_a:_b], 2).tolist())
    sel = order_[starts_[l]:starts_[l + 1]]; p, s = pi[sel], si_[sel]; dz = L['dz'][s]; g = np.isfinite(dz)
    if not g.any(): continue
    p, s, dz = p[g], s[g], dz[g]; rel = V[uv[p], :2] - Q[s]; off = (rel * L['nr'][s]).sum(1); along = (rel * L['t'][s]).sum(1)
    Ls, Rs = L['S'][s, 0], L['S'][s, 1]; Ls = np.where(np.isfinite(Ls), Ls, -3.0); Rs = np.where(np.isfinite(Rs), Rs, 3.0)
    w = np.clip(1 - np.maximum(0, np.maximum(Ls - off, off - Rs)) / 2.0, 0, 1)
    endish = (s == 0) | (s == len(Q) - 1); w *= np.where(endish, np.clip(1 - (np.abs(along) - 0.5) / 3.0, 0, 1), (np.abs(along) <= 0.75))
    w *= (np.abs(V[uv[p], 2] - hs[s]) < 0.6) * ~locked[p]
    V[uv[p], 2] += w * dz; claim[p] = np.maximum(claim[p], np.where(w > 0.99, 1.0, 0.0)); locked[p] |= (w > 0.99) & (OWNER[p] == l); moved[p] |= np.abs(w * dz) > 0.005   # (only its own width is claimed: in its fade margin a lower road still has its say)
PROF['moved_verts'] = int(moved.sum())
ac = np.abs(np.concatenate(allc)) if allc else np.zeros(1)
PROF |= {'correction_p50_cm': round(float(np.median(ac)) * 100, 1), 'p90_cm': round(float(np.percentile(ac, 90)) * 100, 1), 'p99_cm': round(float(np.percentile(ac, 99)) * 100, 1), 'over_0.5m': int((ac > 0.5).sum()), 'at_cap_1m': int((ac >= 0.999).sum())}
rep['profile'] = PROF

# ---- regular sections, smooth junctions (the road model's path only). A road is a defined shape: along it the profile, across
# it a straight fall on each side of the centre line (a crown, or a one-way cross-fall), each side's fall measured from the
# surface and smoothed along the road (gutters, ruts and bumps are not kept). Where two or more roads share surface (a junction,
# a merge) no road owns it: the junction is one smooth (biharmonic) surface between the regular approaches, so the crowns
# blend into one another with no fold, with a weak pull to the measured surface (a big junction keeps its shape)
SEC = {'regular_verts': 0, 'junction_verts': 0, 'unjoined_overlap_verts': 0, 'anchored_profile_samples': 0}
if _ML is not None and os.environ.get('RM32_SECTIONS', '1') == '1':
    from scipy.ndimage import uniform_filter1d
    # where roads really meet: OSM nodes their ways share (directly, or through a short junction piece < 30 m)
    sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
    _META = pickle.loads((D / f'rm29_{A}_meta.pkl').read_bytes()); _WN, _WLEN = {}, {}
    for w in CM.osm_ways(A):
        if 'highway' in w['tags']:
            _WN[w['id']] = {(round(x_, 4), round(z_, 4)) for x_, z_ in zip(w['x'], w['z'])}; _WLEN[w['id']] = float(np.hypot(np.diff(w['x']), np.diff(w['z'])).sum())
    LW = [set(int(w_) for w_ in mt['wid']) for mt in _META]; LN = [set().union(*[_WN.get(w_, set()) for w_ in ws]) if ws else set() for ws in LW]
    _short = [k_ for k_, v_ in _WLEN.items() if v_ < 30]; _MEET = {}
    def meet(a_, b_):
        key_ = (min(a_, b_), max(a_, b_))
        if key_ not in _MEET:
            m_ = LN[a_] & LN[b_]
            for c_ in _short:
                if LN[a_] & _WN[c_] and LN[b_] & _WN[c_]: m_ |= _WN[c_]
            _MEET[key_] = np.array(sorted(m_)) if m_ else np.zeros((0, 2))
        return _MEET[key_]
    def joined_at(a_, b_, xy, r=25.0):
        if a_ == b_: return True
        m_ = meet(a_, b_); return len(m_) > 0 and float(np.min(np.hypot(*(m_ - xy).T))) < r
    rbv = np.zeros(len(uv), bool); rbv[pos[np.unique(T[cls == 1])]] = True
    zc = V[uv, 2].copy(); LT = {}; PROF_ = {}; G = {}
    def weight_of(l, P):
        """weight of road l at points P (1 inside its width, to 0 over 2 m beyond, and over 3 m past its ends), its target there"""
        L = LD[l]; Q = L['Q']; n = len(Q); d_, s_ = LT[l].query(P); rel = P - Q[s_]; off = (rel * L['nr'][s_]).sum(1); along = (rel * L['t'][s_]).sum(1)
        d_out = np.maximum(0, np.maximum(_ML[l]['L'][s_] - off, off - _ML[l]['R'][s_])); u = np.clip(1 - d_out / 2.0, 0, 1); w = u * u * (3 - 2 * u)
        past = np.where(s_ == 0, -along, np.where(s_ == n - 1, along, 0.0)); u2 = np.clip(1 - past / 3.0, 0, 1); w = w * u2 * u2 * (3 - 2 * u2)
        al_ = np.where(s_ == 0, np.maximum(along, 0), np.where(s_ == n - 1, np.minimum(along, 0), along))   # (past its ends: the end height held, not its grade carried on)
        Pp = PROF_[l]; tg = Pp[s_] + np.gradient(Pp)[s_] * al_
        if l in G: of_ = np.clip(off, _ML[l]['L'][s_], _ML[l]['R'][s_]); tg = tg + np.where(of_ < 0, G[l]['L'][s_], G[l]['R'][s_]) * of_   # (past its edges: the edge height held, its fall not carried on)
        return w, tg, off, s_
    _m33l = pickle.loads(_m33.read_bytes())['lines']; _UNDER = [bool(np.asarray(m_.get('hidden_under', m_['hidden'] & ~m_.get('pscan', np.zeros(len(m_['hidden']), bool)))).any()) for m_ in _m33l]
    ranked = [l for l in sorted(range(len(LD)), key=lambda q: (RANK.get(LINES[q][1], 7), -len(LINES[q][2]))) if MH[l] is not None and len(MH[l]) >= 3 and np.isfinite(MH[l]).any() and not (os.environ.get('RM32_SEC_SCANNED_ONLY', '1') == '1' and _UNDER[l])]   # (roads with a stretch hidden UNDER a deck keep the snap only: their solved heights beside other decks aren't sure enough to regularise against; a new structure going over is solved whole and is regularised)
    done = []
    for l in ranked:   # in rank order: each road's profile meets the regular surface of every higher road it joins, inside that road's width
        L = LD[l]; LT[l] = cKDTree(L['Q']); P_ = MH[l]; P_ = np.where(np.isfinite(P_), P_, np.interp(np.arange(len(P_)), np.flatnonzero(np.isfinite(P_)), P_[np.isfinite(P_)]))
        tgt_, anc = P_.copy(), np.zeros(len(P_), bool)
        for h in done:
            wh, th, _, _ = weight_of(h, L['Q']); k = (wh > 0) & (np.abs(th - P_) < 0.6)
            for i_ in np.flatnonzero(k):   # (inside the higher road's width it is that surface; in its 2 m fade, pulled towards it as much as it weighs)
                if abs(th[i_] - P_[i_]) < 0.25: tgt_[i_] = tgt_[i_] + wh[i_] * (th[i_] - tgt_[i_]); anc[i_] |= wh[i_] > 0.999
        PROF_[l] = P_ + fit(tgt_ - P_, anc, robust=False, lam0=1e4) if anc.any() and not anc.all() else tgt_; SEC['anchored_profile_samples'] += int(anc.sum())   # (the correction onto the higher road smoothed over ~10 m, the road's own profile kept as it is)
        # its cross-fall, each side: from its surface where it alone has a say
        sel = order_[starts_[l]:starts_[l + 1]]; p = pi[sel]; p = p[rbv[p]]
        w, tg, off, s_ = weight_of(l, V[uv[p], :2]); n = len(L['Q']); m_ = (w > 0.999) & (np.abs(zc[p] - tg) < 0.6)
        for h in done:
            if m_.any(): wh, _, _, _ = weight_of(h, V[uv[p[m_]], :2]); m_[np.flatnonzero(m_)[wh > 0]] = False
        r = zc[p[m_]] - tg[m_]; off_, s2 = off[m_], s_[m_]; g = {}
        for side, mm in (('L', off_ < -0.3), ('R', off_ > 0.3)):
            num = uniform_filter1d(np.bincount(s2[mm], off_[mm] * r[mm], n), 7, mode='nearest'); den = uniform_filter1d(np.bincount(s2[mm], off_[mm] ** 2, n), 7, mode='nearest')
            gg = np.where(den > 1.0, num / np.maximum(den, 1e-9), np.nan)
            gg = np.interp(np.arange(n), np.flatnonzero(np.isfinite(gg)), gg[np.isfinite(gg)]) if np.isfinite(gg).any() else np.zeros(n)
            g[side] = np.clip(gaussian_filter1d(gg, 5.0, mode='nearest'), -0.08, 0.08)
        _ps = np.asarray(_m33l[l].get('pscan', np.zeros(n, bool)), float)
        if _ps.any():   # (a structure built after the scan has no measured section: flat across, blended into the measured fall over 10 m)
            _k = np.clip(gaussian_filter1d(_ps, 5.0, mode='nearest') * 1.5, 0, 1); g = {k_: v_ * (1 - _k) for k_, v_ in g.items()}
        G[l] = g; done.append(l)
    # every roadbed vertex: the roads with a say there, each higher road taking its share first (w' = w * prod(1 - w_higher)), normalised
    cand = {}
    for l in ranked:
        sel = order_[starts_[l]:starts_[l + 1]]; p = pi[sel]; p = p[rbv[p]]
        if not len(p): continue
        w, tg, _, _ = weight_of(l, V[uv[p], :2]); k = (w > 0) & (np.abs(zc[p] - tg) < 0.6)
        for v_, w_, t_ in zip(p[k], w[k], tg[k]): cand.setdefault(int(v_), []).append((ranked.index(l), l, float(w_), float(t_)))
    for v_, c_ in cand.items():
        c_.sort(); xy = V[uv[v_], :2]; ls = [c[1] for c in c_]
        tl = {c[1]: c[3] for c in c_}
        if len(set(ls)) > 1 and not all(abs(tl[a_] - tl[b_]) < 0.25 for i_, a_ in enumerate(ls) for b_ in ls[i_ + 1:]):   # (blend only where their surfaces agree: joined roads do after the anchoring; where they don't, one surface)

            SEC['unjoined_overlap_verts'] += 1; V[uv[v_], 2] = max(c_, key=lambda c: (abs(c[3] - zc[v_]) < 0.25, c[2], -abs(c[3] - zc[v_])))[3]; continue   # (roads at different heights: the one whose surface it is on (within 0.25 m), else the one it lies most within)
        rem, num, den = 1.0, 0.0, 0.0
        for _, l, w_, t_ in c_: share = w_ * rem; num += share * t_; den += share; rem *= (1 - w_)
        if den <= 1e-6: continue
        V[uv[v_], 2] = num / den; SEC['junction_verts' if len(set(ls)) > 1 else 'regular_verts'] += 1
    # roadbed no road covers (a strip between carriageways, a gore, a wide shoulder): smooth between the regular surfaces round it
    # (Laplacian, the set vertices fixed), with a weak pull to the measured surface; only within its own level
    done_v = np.zeros(len(uv), bool); done_v[np.array(list(cand.keys()), int)] = True
    left = np.flatnonzero(rbv & ~done_v)
    if len(left):
        Tr = pos[T[cls == 1]]; Ed = np.unique(np.sort(np.r_[Tr[:, [0, 1]], Tr[:, [1, 2]], Tr[:, [2, 0]]], 1), axis=0)
        Ed = Ed[np.abs(V[uv[Ed[:, 0]], 2] - V[uv[Ed[:, 1]], 2]) < 0.5]
        nv = len(uv); Wg = sparse.csr_matrix((np.ones(2 * len(Ed)), (np.r_[Ed[:, 0], Ed[:, 1]], np.r_[Ed[:, 1], Ed[:, 0]])), shape=(nv, nv)); deg = np.asarray(Wg.sum(1)).ravel()
        isl = np.zeros(nv, bool); isl[left] = True; fr = left[deg[left] > 0]
        Lap = (sparse.diags(deg) - Wg).tocsr(); zz = V[uv, 2].copy(); wpull = 0.2
        A_ = (Lap[fr][:, fr] + sparse.diags(np.full(len(fr), wpull))).tocsc(); b_ = -(Lap[fr][:, np.flatnonzero(~isl)] @ zz[~isl]) + wpull * zc[fr]
        zf = spsolve(A_, b_); ok_ = np.isfinite(zf) & (np.abs(zf - zc[fr]) < 0.6); V[uv[fr[ok_]], 2] = zf[ok_]; SEC['leftover_smoothed'] = int(ok_.sum())
    # sidewalks, medians and kerb faces beside the road move with it (the road's change nearby, fading to nothing over 3 m): a
    # kerb keeps its height over the road, a gore or median doesn't stand proud of a road that was lowered round it
    dzv = V[uv, 2] - zc; mv = rbv & (np.abs(dzv) > 1e-4); oth = np.flatnonzero(~rbv)
    if mv.any() and len(oth):
        tr_ = cKDTree(V[uv[mv], :2]); dd, ii = tr_.query(V[uv[oth], :2], k=8, distance_upper_bound=3.0); ok_ = np.isfinite(dd)
        wgt = np.where(ok_, 1.0 / (np.where(ok_, dd, 1.0) + 0.25), 0.0); dzm = dzv[mv]
        val = (wgt * dzm[np.minimum(ii, len(dzm) - 1)]).sum(1) / np.maximum(wgt.sum(1), 1e-9); fade = np.clip(1 - np.where(ok_, dd, 9.0).min(1) / 3.0, 0, 1)
        # (only alongside a surface at about its own level: a deck over a road, or the road under one, is not moved)
        near_z = np.where(ok_, np.abs(zc[mv][np.minimum(ii, len(dzm) - 1)] - zc[oth][:, None]), 9.0).min(1) < 0.6
        V[uv[oth], 2] += val * fade * near_z; SEC['followers_moved'] = int(((np.abs(val * fade) > 0.005) & near_z).sum())
rep['sections'] = SEC

# ---- 3. edges
TP, TREE = tree_of(V, T)
# plan nodes: coincident vertices (kerb columns) move together
key = np.round(V[:, :2], 4); _, node = np.unique(key, axis=0, return_inverse=True); node = node.ravel(); NN = node.max() + 1
NP = np.zeros((NN, 2)); NP[node] = V[:, :2]
E = np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1)
def boundary_nodes(mask):
    e = E[np.tile(mask, 3)]; u, c = np.unique(e, axis=0, return_counts=True); b = u[c == 1]; return np.unique(node[b.ravel()])
rbN = boundary_nodes(cls == 1); allN = boundary_nodes(np.ones(len(T), bool))
EDGE = {'moved_nodes': 0}
# smoothed edges per line (junction samples masked: another line's sample within the road's width + 3 m)
for li, L in enumerate(LD):
    S = L['S']; L['Ssm'] = np.full_like(S, np.nan); L['junc'] = np.zeros(len(S), bool)
    for i in np.flatnonzero(np.isfinite(S[:, 0])):
        hw = max(abs(S[i, 0]), abs(S[i, 1])) + 3; q = SPT.query_ball_point(L['Q'][i], hw)
        L['junc'][i] = any(int(SP[k, 2]) != li and np.isfinite(LD[int(SP[k, 2])]['hs'][int(SP[k, 3])]) and abs(LD[int(SP[k, 2])]['hs'][int(SP[k, 3])] - L['hs'][i]) < 1.0 for k in q)
    for j in range(4):
        e = S[:, j]; g = np.flatnonzero(np.isfinite(e) & ~L['junc'])
        for r_ in np.split(g, np.flatnonzero(np.diff(g) > 2) + 1):
            if len(r_) < 8: continue
            L['Ssm'][r_, j] = gaussian_filter1d(median_filter(e[r_], 15, mode='nearest'), 2.0, mode='nearest')
disp = np.zeros((NN, 2)); dn = np.zeros(NN); fixedN = np.zeros(NN, bool); fixedN[allN] = True; fixedN[rbN] = True
for nodes, cols in ((rbN, (2, 3)), (np.setdiff1d(allN, rbN), (0, 1))):
    if not len(nodes): continue
    pi, li_, si_ = per_line_nearest(NP[nodes], k=12, r=16.0); best = {}
    hN = np.full(NN, np.nan); hN[node] = V[:, 2]
    for p, l, s in zip(pi, li_, si_):
        L = LD[l]; sm = L['Ssm'][s]; hs = L['hs'][s]
        if not np.isfinite(hs) or L['junc'][s] or abs(hN[nodes[p]] - hs) > 0.6: continue
        rel = NP[nodes[p]] - L['Q'][s]; off = float(rel @ L['nr'][s]); along = float(rel @ L['t'][s])
        if abs(along) > 0.75: continue
        for side, j in enumerate(cols):
            raw = L['S'][s, j]
            if not (np.isfinite(sm[j]) and np.isfinite(raw)) or abs(off - raw) > 0.6: continue   # (this node is that edge)
            mv = float(np.clip(sm[j] - off, -2.0, 2.0)); dist = abs(off - raw)
            if p not in best or dist < best[p][0]: best[p] = (dist, mv * L['nr'][s])
    for p, (_, dv) in best.items():
        if np.hypot(*dv) > 0.05: disp[nodes[p]] = dv; dn[nodes[p]] = 1
if not os.environ.get('RM32_EDGES'): disp[:] = 0; dn[:] = 0   # (off: rm9 now meshes on clean kerb lines and the outline; this nudging pulled edges off them)
moved = np.flatnonzero(dn > 0); EDGE['wanted_nodes'] = int(len(moved)); EDGE['wanted_p90_m'] = round(float(np.percentile(np.hypot(*disp[moved].T), 90)), 2) if len(moved) else 0
if len(moved):
    # harmonic spread to the nodes within 6 m of a moved node; other boundary nodes and everything further stay put
    En = np.unique(np.sort(node[E], 1), axis=0); En = En[En[:, 0] != En[:, 1]]
    Wm = sparse.csr_matrix((np.ones(2 * len(En)), (np.r_[En[:, 0], En[:, 1]], np.r_[En[:, 1], En[:, 0]])), shape=(NN, NN)); Lu = (sparse.diags(np.asarray(Wm.sum(1)).ravel()) - Wm).tocsr()
    nearM = np.zeros(NN, bool); nearM[np.unique(np.concatenate(cKDTree(NP).query_ball_point(NP[moved], 6.0)))] = True
    scale = np.ones(NN); pinned = np.zeros(NN, bool)
    A0 = tri_area(np.c_[NP[node], V[:, 2:]][T]); live = np.abs(A0) > 1e-6   # (triangles already degenerate don't count)
    def folded(NPx):
        A1 = tri_area(np.c_[NPx[node], V[:, 2:]][T]); return ((np.sign(A1) != np.sign(A0)) | (np.abs(A1) < 0.02 * np.abs(A0))) & live
    for it_ in range(10):
        free = nearM & ~fixedN & (dn == 0) & ~pinned; known = ~free
        dfix = disp * scale[:, None]; full = dfix.copy()
        if free.any():
            Aff = (Lu[free][:, free] + sparse.identity(int(free.sum())) * 1e-6).tocsc()   # (tiny pull to 0: pieces with no fixed neighbour)
            Afk = Lu[free][:, known]
            for c in range(2): full[free, c] = spsolve(Aff, -Afk @ dfix[known, c])
        bad = folded(NP + full); EDGE.setdefault('folded_per_round', []).append(int(bad.sum()))
        if not bad.any(): break
        bn = np.unique(node[T[bad]]); nb = np.unique(np.concatenate(cKDTree(NP).query_ball_point(NP[bn], 3.0)))
        if it_ < 5: scale[nb] *= 0.5
        else: scale[nb] = 0.0; pinned[nb] = True   # (later rounds: nothing moves there at all)
    if bad.any(): full[:] = 0; EDGE['gave_up'] = True
    V[:, :2] = (NP + full)[node]; mvn = np.hypot(*full[moved].T)
    EDGE |= {'moved_nodes': int((mvn > 0.05).sum()), 'move_p50_m': round(float(np.median(mvn)), 2), 'move_p90_m': round(float(np.percentile(mvn, 90)), 2), 'folded_after': int(folded(NP + full).sum())}
rep['edges'] = EDGE
F['V'] = V; F['T'] = T
np.savez_compressed(D / f'rm32_{A}.npz', **F)
rep['from'] = src_f.name; rep['seconds'] = round(time.time() - t0, 1)
(D / f'rm32_{A}.json').write_text(json.dumps(rep, indent=1)); print(A, json.dumps({k: (v if k != 'islands' else {kk: (vv if kk != 'kept_roadbed_for_review' else len(vv)) for kk, vv in v.items()}) for k, v in rep.items()}))
