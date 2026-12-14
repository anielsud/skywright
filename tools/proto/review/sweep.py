"""First pass over the open road places of the review queue: propose answers where the answer is reasonable or obvious, so
the owner only has to confirm them. Read-only on the snapshot and on answers.json; solves in-process (sweep_lib).

    V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python
    $V -I tools/proto/review/sweep.py --all              # every open road place -> proposals.json, sweep_left.json
    $V -I tools/proto/review/sweep.py R0869 R0043 ...    # these places only: print what each recipe tried (nothing written)
    $V -I tools/proto/review/sweep.py --all --dry        # the whole sweep, written to sweep_cands.json only (for sheets)

RECIPES (each proposes candidate answers from the place's data; every candidate is solved and kept only if clean)
  fine as solved   no warnings, and the sanity checks below hold on the solve as it is: a note, no heights
  release reading  readings at a run's end >= 1 m off the road's own profile further out: released (eased across)
  follow deck      a hidden stretch along which the scan has a deck layer: `level {"surface": "deck"}`, taken over across
                   adjacent readings of the ground under that deck (> 0.5 m under it and within 4.3 m, so no road can run
                   there; or any depth when the solve under it already fails the clearance), up to 60 m
  follow ground    a street under a structure with checked ground along it meeting its ends within 0.8 m: `use-dem`
  surface path     the smoothest path (a small dynamic program: curvature, grades over 8%, a cost for leaving a trusted
                   reading) through what the scan offers per sample (the reading, the deck layers, the ground) from 8 or 14
                   trusted readings before the run to as many after; its choices become follow-deck / use-dem / release
                   answers. A block of >= 3 consistent trusted readings it leaves must be impossible as this road (it cannot
                   join the path within 15% either side, or a deck 0.5-4.3 m over it rules a road out)
  match            a merge / diverge (solve_unit.merges: side by side within 6 m for >= 15 m from a shared node)
  tunnel line      a tunnel with both portals measured whose eased profile sags (hump): pins on the straight line between
                   the portals, only where the street over it stays >= 4.3 m above 40 m or more inside; ESTIMATED profile
  steep as measured  the only warnings are grades no steeper than the road's own measured readings next to it (the third
                   steepest 10 m grade within 40 m either side, so one false reading cannot make a road steep): a note
  settled by a neighbour  a place the proposal of a place solved with it already settles: a note naming that proposal
CLEAN = no warning (a grade only where the measured approaches are as steep, and then the proposal is low), no new warning
on any place solved with it, no deck layer left 1-2 m over the solve (the road's own deck), no street under a structure left
> 1.5 m off the ground it runs on (when its ends or today's game sit on that ground), no step > 8% to the next height beyond
the solved stretch (across eased samples), the solve moved (>= 0.2 m: not a no-op), not steeper than before; least
intervention wins (high before medium, then the fewest samples taken over). Not proposed: places the owner has answered,
structures built after the scan (owner decides), decks with no scan points (re-fetch owed).
    $V -I tools/proto/review/sweep.py --report           # tables from the two files
"""
import collections, hashlib, json, math, os, random, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sweep_lib as S, solve_unit

OUT = HERE / 'proposals.json'; LEFT = HERE / 'sweep_left.json'; CANDS = HERE / 'sweep_cands.json'
BY = 'sweep (proposed by Claude, 2026-12-14)'
DECK_CLOSE = 1.0      # m: a deck layer more than this (and < 2 m) over the solve is the road's own deck, not a structure over it
EDGE = 60.0           # m: the edge check looks this far beyond a solved stretch for the next height (across eased samples,
                      # which carry no height here and are eased between whatever ends they get)
STRUCT = 1.0          # m: assumed structure (deck / tunnel roof) depth, for estimated pins
SKIP_PATTERNS = {'post_scan': 'structure built after the 2017 scan: the owner decides these individually (PIPELINE.md, 2026-12-13); the scan has no heights for it',
                 'deck_nodata': 'a deck with no scan points: the point re-fetch for it is owed first (PIPELINE.md, "Owed"), a data step, not a decision'}
GROUND_OFF = 1.5      # m: a street under a structure solved this far off the checked ground along it is not fine as solved


# ---------------------------------------------------------------------------------------------------------------- context
class Ctx:
    """per run: the samples from PAD before to PAD after, with what the scan says about each"""
    PAD = 18

    def __init__(self, D, GR, r):
        P = S.run_profile(D, GR, r, pad=self.PAD)
        self.D, self.r, self.P = D, r, P
        self.g = P['g']; self.n = len(self.g); self.s = P['s']
        self.ia = P['a'] - P['k'][0]; self.ib = P['b'] - P['k'][0]          # own run: ia..ib (indices into the context)
        self.wd = [D.wd_at(g) for g in self.g]
        self.chk = [None if not math.isfinite(q) else float(q) for q in D.ground_at([D.x[g] for g in self.g], [D.z[g] for g in self.g])]
        X = D.X
        self.trusted = [P['verdict'][j] in (1, 2) and P['h'][j] is not None and P['state'][j] in (1, 2, 3) and not P['over'][j]
                        and int(X['unit'][self.g[j]]) < 0 for j in range(self.n)]
        # another place's own sample (an unresolved stretch that continues past a reading or two): free in a surface path
        self.other = [not P['own'][j] and int(X['unit'][self.g[j]]) >= 0 and P['state'][j] in (4, 5, 6, 7) for j in range(self.n)]

    def decks(self, j):
        P = self.P; return [q for q in ((P['h'][j] if P['verdict'][j] == 2 else None), P['deck_top'][j], P['deck_low'][j]) if q is not None]

    def layers(self, j):
        P = self.P; return [q for q in (P['deck_top'][j], P['deck_low'][j]) if q is not None]

    def ground(self, j):
        return self.chk[j] if self.chk[j] is not None else self.P['dem'][j]

    def outward(self, j0, step, limit=40.0):
        """trusted readings walking outward from context index j0 (exclusive) while contiguous trusted, up to limit m"""
        out = []; j = j0 + step
        while 0 <= j < self.n and abs(self.s[j] - self.s[j0]) <= limit:
            if not self.trusted[j]: break
            out.append(j); j += step
        return out


def stretches(D, gs):
    """answer stretches covering global samples gs (by way, distance along the way in its own node order)"""
    by = collections.OrderedDict()
    for g in sorted(gs):
        w, d = D.wd_at(int(g)); by.setdefault(w, []).append(d)
    return [dict(way=int(w), from_m=round(min(v), 2), to_m=round(max(v), 2)) for w, v in by.items()]


def aid(*parts):
    return 'a-sweep-' + hashlib.sha1(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()[:8]


def answer(D, kind, gs, reason, **kw):
    st = stretches(D, gs); a = dict(kind=kind, stretches=st, pins=kw.pop('pins', []), reason=reason, by=BY)
    a.update(kw); a['id'] = aid(kind, st, a['pins'], kw); return a


def pin(D, way, at_m, h, **kw):
    x, z = D.way_point(way, at_m); lat, lon = D.ll(x, z)
    return dict(way=int(way), at_m=round(float(at_m), 2), h=round(float(h), 2), x=round(x, 2), z=round(z, 2), lat=lat, lon=lon, **kw)


# ---------------------------------------------------------------------------------------------------------------- recipes
def profile_line(C, side):
    """the road's own profile beyond the run's end on one side: the first trusted reading at >= 2 m with a second consistent
    one (within 0.5 m + 10% x distance), a line through up to 4 consistent readings (grade clamped to 10%). Returns
    (first index of the profile, slope, intercept at s=0) or None"""
    j0 = C.ia if side < 0 else C.ib
    outs = C.outward(j0, side)
    h = C.P['h']; s = C.s
    for t in range(len(outs) - 1):
        p, q = outs[t], outs[t + 1]
        if abs(h[q] - h[p]) > 0.5 + 0.1 * abs(s[q] - s[p]): continue
        pts = [outs[t]]
        for u in outs[t + 1:t + 5]:
            if abs(h[u] - h[pts[-1]]) <= 0.5 + 0.1 * abs(s[u] - s[pts[-1]]): pts.append(u)
            else: break
        if len(pts) < 2: continue
        xs = np.array([s[u] for u in pts]); ys = np.array([h[u] for u in pts])
        k = float(np.clip(np.polyfit(xs, ys, 1)[0], -0.10, 0.10)) if len(pts) >= 2 else 0.0
        b = float(np.mean(ys - k * xs))
        return outs.index(pts[0]), k, b, outs
    return None


def rec_release(D, C, uid):
    """readings at a run's end that sit off the road's own profile further out"""
    out = []
    for side in (-1, 1):
        pl = profile_line(C, side)
        if pl is None: continue
        t0, k, b, outs = pl
        if t0 == 0: continue
        cand = outs[:t0]
        if abs(C.s[cand[-1]] - C.s[C.ia if side < 0 else C.ib]) > 25.5: continue
        offs = [C.P['h'][j] - (k * C.s[j] + b) for j in cand]
        if min(abs(o) for o in offs) < 1.0: continue
        match = []
        for j, o in zip(cand, offs):
            hj = C.P['h'][j]; above = [q for q in C.layers(j) if abs(q - hj) <= 1.0]; gr = C.ground(j)
            match.append('surface over' if (o > 0 and above) else 'ground under' if (o < 0 and gr is not None and abs(gr - hj) <= 1.0) else
                         'surface over' if (o > 0 and C.P['dropped'][j] is not None) else None)
        strong = all(m is not None for m in match) and min(abs(o) for o in offs) >= 2.0
        gs = [C.g[j] for j in cand]
        what = ', '.join(f'{C.P["h"][j]:.1f} m' for j in cand)
        ev = (f"{len(cand)} reading(s) ({what}) at the {'start' if side < 0 else 'end'} of the stretch sit {min(abs(o) for o in offs):.1f}-{max(abs(o) for o in offs):.1f} m "
              f"{'above' if offs[0] > 0 else 'below'} the road's own profile just beyond them" + (f", matching {'the ' + match[0]}" if strong else ''))
        out.append(dict(recipe='release reading', conf='high' if strong else 'medium' if min(abs(o) for o in offs) >= 1.5 else 'low', cost=len(cand),
                        answers=[answer(D, 'release', gs, f'Sweep: {ev}; released so the road eases across them from its own readings.')], evidence=ev))
    return out


def deck_walk(C, side, limit=60.0, clear_fail=False):
    """adjacent trusted readings beyond the run's end that sit > 0.5 m off a deck layer present there (the ground under the
    road's deck): their context indices, or None when the walk does not end on a reading on the deck within limit"""
    j0 = C.ia if side < 0 else C.ib; j = j0 + side; took = []
    while 0 <= j < C.n and abs(C.s[j] - C.s[j0]) <= limit:
        if not C.trusted[j]:
            return took if took else []
        L = C.decks(j); hj = C.P['h'][j]
        if not L: return None if took else []
        if min(abs(q - hj) for q in L) <= 0.5: return took
        # (the reading cannot be a road under that deck: the deck is within 4.3 m over it, or the place's solve under it already
        # fails the clearance, so the ground hypothesis is out)
        if not C.layers(j) or not any(0.5 <= q - hj <= (99 if clear_fail else S.GAP) for q in C.layers(j)): return None if took else []
        took.append(j); j += side
    return None


def rec_follow_deck(D, C, uid):
    own = list(range(C.ia, C.ib + 1))
    cov = sum(1 for j in own if C.decks(j)) / max(1, len(own))
    if cov < 0.5: return []
    out = []
    cf = any('under the deck' in w for w in C.r['warn'])
    ext = {side: deck_walk(C, side, clear_fail=cf) for side in (-1, 1)}
    variants = [((), 0)]
    for side in (-1, 1):
        if ext[side]: variants.append(((side,), len(ext[side])))
    if ext[-1] and ext[1]: variants.append(((-1, 1), len(ext[-1]) + len(ext[1])))
    for sides, nx in variants:
        js = sorted(set(own) | {j for sd in sides for j in ext[sd]})
        gs = [C.g[j] for j in js]
        c2 = sum(1 for j in js if C.decks(j)) / len(js)
        # continuity: the deck at the taken stretch's ends against the trusted readings just outside
        cont = []
        for j_in, j_out in ((js[0], js[0] - 1), (js[-1], js[-1] + 1)):
            if 0 <= j_out < C.n and C.trusted[j_out] and C.decks(j_in):
                cont.append(min(abs(q - C.P['h'][j_out]) for q in C.decks(j_in)))
        ev = (f"the scan has a deck surface along {100 * c2:.0f}% of the stretch" + (f", meeting the road's readings at its ends within {max(cont):.1f} m" if cont else '')
              + (f"; {nx} reading(s) beside it are the ground under that deck (> 0.5 m below it)" if nx else ''))
        strong = c2 >= 0.7 and len(cont) == 2 and max(cont) <= 0.6
        out.append(dict(recipe='follow deck', conf='high' if strong else 'medium', cost=len(js) * 0.2 + 2 * nx,
                        answers=[answer(D, 'level', gs, f'Sweep: {ev}; the road follows that deck.', level={'surface': 'deck'})], evidence=ev))
    return out


def rec_follow_ground(D, C, uid):
    own = list(range(C.ia, C.ib + 1)); P = C.P
    if sum(1 for j in own if P['tag'][j] == 3) > 0.3 * len(own): return []     # (a tunnel: the DEM over it is the street)
    if sum(1 for j in own if C.ground(j) is not None) < 0.8 * len(own): return []
    if any(P['tag'][j] == 1 for j in own) and any(C.decks(j) for j in own if P['tag'][j] == 1): return []   # (a deck road)
    out = []
    ext = {}
    for side in (-1, 1):   # readings of the deck over the street beside the stretch (> 1.5 m over the ground)
        j0 = C.ia if side < 0 else C.ib; j = j0 + side; took = []
        while 0 <= j < C.n and abs(C.s[j] - C.s[j0]) <= 25 and C.trusted[j]:
            gr = C.ground(j)
            if gr is None or P['h'][j] - gr <= 1.5: break
            took.append(j); j += side
        ext[side] = took if took and 0 <= j < C.n and C.trusted[j] else []
    variants = [((), 0)] + [((sd,), len(ext[sd])) for sd in (-1, 1) if ext[sd]]
    if ext[-1] and ext[1]: variants.append(((-1, 1), len(ext[-1]) + len(ext[1])))
    for sides, nx in variants:
        js = sorted(set(own) | {j for sd in sides for j in ext[sd]})
        ends = []
        for j_in, j_out in ((js[0], js[0] - 1), (js[-1], js[-1] + 1)):
            if 0 <= j_out < C.n and C.trusted[j_out] and C.ground(j_in) is not None: ends.append(abs(C.ground(j_in) - P['h'][j_out]))
        steps = [abs(C.ground(js[t + 1]) - C.ground(js[t])) for t in range(len(js) - 1) if C.ground(js[t]) is not None and C.ground(js[t + 1]) is not None]
        ev = (f"the checked ground runs along the stretch" + (f" and meets the road's readings at its ends within {max(ends):.2f} m" if ends else '')
              + (f", largest 5 m step {max(steps):.2f} m" if steps else '') + (f"; {nx} reading(s) beside it read the deck over the street" if nx else ''))
        strong = len(ends) == 2 and max(ends) <= 0.3 and (not steps or max(steps) <= 0.4)
        ok = len(ends) == 2 and max(ends) <= 0.8
        if not ok: continue
        out.append(dict(recipe='follow ground', conf='high' if strong else 'medium', cost=len(js) * 0.2 + 2 * nx,
                        answers=[answer(D, 'use-dem', [C.g[j] for j in js], f'Sweep: {ev}; the street follows the ground under the structure.')], evidence=ev))
    return out


def surface_path(C, G=4, m=8):
    """the smoothest path through what the scan offers, per sample: its reading (trusted or the place's own mixed reading),
    the deck layers, the ground (checked, else the DEM; not in a tunnel), or nothing (skipped: eased). The window runs from m
    trusted readings before the run to m after; its two outermost samples each side are held to their readings. Returns
    [(context index, choice, height)] for the window (choice 'r', 'd', 'g' or None), or None"""
    P = C.P
    lo = C.ia; c = 0
    while lo - 1 >= 0 and (C.trusted[lo - 1] or C.other[lo - 1]) and c < m: lo -= 1; c += C.trusted[lo]
    while lo < C.ia and not (C.trusted[lo] and C.trusted[lo + 1]): lo += 1
    if c < 3 or lo >= C.ia: return None
    hi = C.ib; c = 0
    while hi + 1 < C.n and (C.trusted[hi + 1] or C.other[hi + 1]) and c < m: hi += 1; c += C.trusted[hi]
    while hi > C.ib and not (C.trusted[hi] and C.trusted[hi - 1]): hi -= 1
    if c < 3 or hi <= C.ib: return None
    if C.ib - C.ia + 1 > 60: return None
    J = list(range(lo, hi + 1)); n = len(J)
    cand = []
    for t, j in enumerate(J):
        cs = []
        hj = P['h'][j]
        if hj is not None and P['verdict'][j] in (1, 2) and (C.trusted[j] or P['own'][j] or C.other[j]): cs.append(('r', hj))
        if t >= 2 and t < n - 2:
            for q in C.layers(j):
                if not any(abs(q - h) < 0.15 for _, h in cs): cs.append(('d', q))
            gq = C.ground(j)
            if gq is not None and P['tag'][j] != 3 and not any(abs(gq - h) < 0.15 for _, h in cs): cs.append(('g', gq))
        cand.append(cs)
    if not cand[0] or not cand[1] or not cand[-1] or not cand[-2]: return None
    cand[0] = [x for x in cand[0] if x[0] == 'r'][:1]; cand[1] = [x for x in cand[1] if x[0] == 'r'][:1]
    cand[-1] = [x for x in cand[-1] if x[0] == 'r'][:1]; cand[-2] = [x for x in cand[-2] if x[0] == 'r'][:1]
    if not all((cand[0], cand[1], cand[-1], cand[-2])): return None
    s = [C.s[j] for j in J]
    def node_cost(t, x):
        j = J[t]
        if x[0] == 'r': return 0.0
        return 4.0 if C.trusted[j] else 0.3          # (the reading is preferred where it is trusted)
    def skip_cost(t):
        return 6.0 if C.trusted[J[t]] else 0.5
    def tri(a, b, c_):
        (ta, ha), (tb, hb), (tc, hc) = a, b, c_
        g1 = (hb - ha) / max(s[tb] - s[ta], 0.5); g2 = (hc - hb) / max(s[tc] - s[tb], 0.5)
        k = ((g2 - g1) / 0.02) ** 2
        for g_ in (g2,):
            if abs(g_) > 0.08: k += ((abs(g_) - 0.08) / 0.01) ** 2 * 4
        return k
    INF = float('inf')
    # state: (t, i, tp, ip) -> cost, back
    best = {}
    a0 = (0, 0); a1 = (1, 0)
    best[(1, 0, 0, 0)] = (0.0, None)
    order = sorted(best)
    for t in range(1, n - 1):
        layer = [(k, v) for k, v in best.items() if k[0] == t]
        for (tt, i, tp, ip), (cst, _) in layer:
            hb = cand[t][i][1]; ha = cand[tp][ip][1]
            for tn in range(t + 1, min(n, t + G + 1)):
                sk = sum(skip_cost(q) for q in range(t + 1, tn))
                for i2, x in enumerate(cand[tn]):
                    c2 = cst + sk + node_cost(tn, x) + tri((tp, ha), (t, hb), (tn, x[1]))
                    key = (tn, i2, t, i)
                    if key not in best or c2 < best[key][0]: best[key] = (c2, (tt, i, tp, ip))
    ends = [(v[0], k) for k, v in best.items() if k[0] == n - 1]
    if not ends: return None
    cost, k = min(ends)
    path = {}
    while k is not None:
        t, i, tp, ip = k; path[t] = i; path[tp] = ip; k = best[k][1]
    out = []
    for t, j in enumerate(J):
        if t in path: x = cand[t][path[t]]; out.append((j, x[0], x[1]))
        else: out.append((j, None, None))
    return out, cost


def rec_surface_path(D, C, uid):
    out = []; seen = set()
    for m in (8, 14):
        for c in _surface_path_cand(D, C, uid, m):
            k = json.dumps([a['stretches'] for a in c['answers']], sort_keys=True)
            if k not in seen: seen.add(k); out.append(c)
    return out


def _surface_path_cand(D, C, uid, m):
    r = surface_path(C, m=m)
    if r is None: return []
    path, cost = r; P = C.P
    deck, grd, rel = [], [], []
    for j, ch, h in path:
        if ch == 'd': deck.append(j)
        elif ch == 'g': grd.append(j)
        elif ch is None and C.trusted[j]: rel.append(j)
        elif ch == 'r' and P['own'][j]: pass
    if not deck and not grd and not rel: return []
    # guard: a block of 3 or more consistent trusted readings the path leaves is the road's own profile unless it cannot be:
    # it cannot join the path on either side within 15%, or a deck layer 0.5-4.3 m over it says no road runs there
    hp = {j: h for j, ch, h in path if ch is not None}
    blk, cur = [], []
    for j, ch, h in path:
        if C.trusted[j] and ch != 'r': cur.append(j)
        elif cur: blk.append(cur); cur = []
    if cur: blk.append(cur)
    for b in blk:
        if len(b) < 3: continue
        hb = [P['h'][j] for j in b]
        if any(abs(hb[t + 1] - hb[t]) > 0.5 + 0.1 * abs(C.s[b[t + 1]] - C.s[b[t]]) for t in range(len(b) - 1)): continue
        under = sum(1 for j in b if any(0.5 <= q - P['h'][j] <= S.GAP for q in C.layers(j))) >= 0.7 * len(b)
        if under: continue
        L = [j for j in hp if j < b[0]]; R = [j for j in hp if j > b[-1]]
        gl = abs(hb[0] - hp[max(L)]) / max(abs(C.s[b[0]] - C.s[max(L)]), 1) if L else 9
        gr_ = abs(hb[-1] - hp[min(R)]) / max(abs(C.s[min(R)] - C.s[b[-1]]), 1) if R else 9
        if min(gl, gr_) <= 0.15: return []
    # follow answers cover the place's own samples next to the chosen surface too (a run of own samples between them)
    own = [j for j in range(C.ia, C.ib + 1)]
    ans, ev = [], []
    def runs_of(js):
        js = sorted(js); out = []
        for j in js:
            if out and j == out[-1][-1] + 1: out[-1].append(j)
            else: out.append([j])
        return out
    def grow(js):   # own samples between / beside chosen ones join the stretch (they are free anyway)
        S_ = set(js)
        for j in own:
            if any(abs(j - q) <= 2 for q in js): S_.add(j)
        return sorted(S_)
    nd = len([j for j in deck if C.trusted[j]]); ng = len([j for j in grd if C.trusted[j]])
    if deck:
        for seg in runs_of(grow(deck)):
            ans.append(answer(D, 'level', [C.g[j] for j in seg], 'Sweep: the scan\'s deck surface is the smoothest continuation of the road\'s own readings here; the road follows that deck.', level={'surface': 'deck'}))
        ev.append(f"the smoothest path through the scan's surfaces follows a deck layer over {len(deck)} sample(s)" + (f", {nd} of them where the reading is a lower or higher surface (> {min(abs(P['h'][j] - [h for jj, ch, h in path if jj == j][0]) for j in deck if C.trusted[j]):.1f} m off the deck)" if nd else ''))
    if grd:
        for seg in runs_of(grow(grd)):
            ans.append(answer(D, 'use-dem', [C.g[j] for j in seg], 'Sweep: the checked ground is the smoothest continuation of the road\'s own readings here; the road follows the ground.'))
        ev.append(f"it follows the ground over {len(grd)} sample(s)" + (f", {ng} of them where the reading is a surface over the road" if ng else ''))
    if rel:
        for seg in runs_of(rel):
            ans.append(answer(D, 'release', [C.g[j] for j in seg], 'Sweep: these readings break the smooth continuation of the road\'s own readings either side; released so the road eases across them.'))
        ev.append(f"it leaves out {len(rel)} reading(s) ({', '.join(f'{P[chr(104)][j]:.1f}' for j in rel[:4])} m) that break the road's own profile")
    # evidence strength: how far the replaced readings are off the chosen path, and whether a surface matches them
    off = []
    for j, ch, h in path:
        if C.trusted[j] and ch != 'r':
            near = [h2 for jj, c2, h2 in path if c2 is not None and abs(jj - j) <= 2 and jj != j]
            hp = h if h is not None else (np.mean(near) if near else None)
            if hp is not None: off.append(abs(P['h'][j] - hp))
    strong = bool(off) and min(off) >= 2.0 and (nd + ng) >= len(off)
    conf = 'high' if strong else 'medium'
    return [dict(recipe='surface path', conf=conf, cost=1.5 + 1.0 * len(ans) + 0.5 * len(off), answers=ans, evidence='; '.join(ev))]


def rec_match(D, uid, E_lines):
    out = []
    for m in solve_unit.merges(D, uid):
        A = next((ln for ln in E_lines if ln['id'] == m['a_line']), None)
        if A is None: continue
        gs = [A['i0'] + k for k in range(m['ka'], m['kb'] + 1)]
        ev = f"{m['a_name']} and {m['b_name']} run side by side within 6 m for {m['len_m']:.0f} m from the OSM node they share (a merge or diverge)"
        out.append(dict(recipe='match', conf='high', cost=1.0,
                        answers=[answer(D, 'match', gs, f'Sweep: {ev}; held at one height there.', match={'ways': [int(w) for w in m['b_ways']]})], evidence=ev))
    return out


def rec_tunnel_line(D, C, uid, before_run):
    P = C.P; own = list(range(C.ia, C.ib + 1))
    if sum(1 for j in own if P['tag'][j] == 3) < 0.5 * len(own): return []
    ja, jb = C.ia - 1, C.ib + 1
    if ja < 0 or jb >= C.n or not C.trusted[ja] or not C.trusted[jb]: return []
    if not (before_run.get('hump_m') or 0) > 0.3: return []
    sa, sb, ha, hb = C.s[ja], C.s[jb], P['h'][ja], P['h'][jb]
    gr = (hb - ha) / max(sb - sa, 1)
    if abs(gr) > 0.06: return []
    cover = [P['ground'][j] for j in own]
    if sum(1 for q in cover if q is not None) < 0.7 * len(own): return []     # (a river tunnel or no street over it: leave)
    line = lambda s: ha + (s - sa) * gr
    inner = [(j, q) for j, q in zip(own, cover) if q is not None and min(C.s[j] - sa, sb - C.s[j]) >= 40]   # (by the portals the street drops to the road)
    if not inner: return []
    tight = min(q - line(C.s[j]) for j, q in inner)
    if tight < S.GAP: return []
    L = sb - sa; n = max(1, int(math.ceil((L - 60) / 150.0)))
    at = [sa + 30] + [sa + 30 + (L - 60) * t / n for t in range(1, n)] + [sb - 30] if L > 90 else [sa + L / 2]
    pins = []
    for s_ in at:
        j = min(own, key=lambda q: abs(C.s[q] - s_)); w, d = C.wd[j]
        pins.append(pin(D, w, d, line(C.s[j])))
    ev = (f"both portals measured ({ha:.1f} m and {hb:.1f} m, {L:.0f} m apart, {100 * gr:.1f}%); the eased profile sags {before_run['hump_m']:.1f} m below them; "
          f"the straight line between the portals stays >= {tight:.1f} m under the street over the tunnel (40 m or more inside the portals)")
    gm = [P['game'][j] for j in own if P['game'][j] is not None]
    gd = max([abs(P['game'][j] - line(C.s[j])) for j in own if P['game'][j] is not None] or [None]) if gm else None
    if gd is not None: ev += f"; today's game is within {gd:.1f} m of that line"
    return [dict(recipe='tunnel line', conf='medium' if gd is None or gd <= 1.5 else 'low', cost=2 + len(pins),
                 answers=[answer(D, 'pins', [C.g[j] for j in own], f'Sweep: {ev}. Pins on that line (ESTIMATED profile: the tunnel\'s real low point is not measured).', pins=pins)], evidence=ev)]


def rec_crossing(D, uid, M, GR):
    """a crossing short of clearance where one road is measured there: pin the solved one at measured -/+ (4.3 + 1.0) m"""
    out = []
    for c in GR['crossings']:
        if uid not in c['uids'] or not (0.5 < c['gap_m'] < S.GAP): continue
        if c.get('osm_over') is None: continue
        # which side is solved (ours)?
        ours = None
        for w in (c['a'], c['b']):
            g, wd = solve_unit.way_samples(D, w)
            if not len(g): continue
            k = int(np.argmin(np.hypot(D.x[g] - c['x'], D.z[g] - c['z'])))
            gk = int(g[k]); u = solve_unit._unit_at(D, gk)
            if u == uid: ours = (w, gk, float(wd[k]))
        if ours is None: continue
        w, gk, d = ours; other = c['b'] if w == c['a'] else c['a']
        h_other = c['h_b'] if w == c['a'] else c['h_a']
        under = c['osm_over'] == other
        h = h_other - (S.GAP + STRUCT) if under else h_other + S.GAP + STRUCT
        ev = (f"OSM puts {'the other road' if under else 'this road'} on top at the crossing with way {other}; {c['gap_m']:.1f} m apart as solved; "
              f"pinned {'under' if under else 'over'} it at {S.GAP + STRUCT:.1f} m (4.3 m clearance + an ASSUMED 1.0 m structure depth)")
        out.append(dict(recipe='crossing pin', conf='medium', cost=3,
                        answers=[answer(D, 'pins', [gk], f'Sweep: {ev}.', pins=[pin(D, w, d, h, **({'under': int(other)} if under else {'over': int(other)}))])], evidence=ev))
    return out


# ---------------------------------------------------------------------------------------------------------------- checks
def deck_close(D, GR, uid):
    """own samples with a deck layer 0.3-2 m over the solve (impossible as a structure over the road: it is the road's own
    deck), and how many of them per run"""
    n = 0
    for r in GR['runs']:
        if r['uid'] != uid or r['deferred']: continue
        P = S.run_profile(D, GR, r, pad=0)
        k = 0
        for j in range(len(P['g'])):
            f = P['final'][j]
            if not P['own'][j] or f is None: continue
            if any(DECK_CLOSE < q - f < solve_unit.OVER_MIN for q in (P['deck_top'][j], P['deck_low'][j]) if q is not None): k += 1
        if k >= 2: n += k
    return n


def steep_measured(D, GR, uid):
    """the steepest grade of the trusted readings within 40 m either side of the place's runs (10 m baseline), %"""
    best = 0.0
    for r in GR['runs']:
        if r['uid'] != uid: continue
        C = Ctx(D, GR, r)
        for side in (-1, 1):
            o = C.outward(C.ia if side < 0 else C.ib, side); gs_ = []
            for t in range(len(o) - 2):
                a, b = o[t], o[t + 2]; ds = abs(C.s[b] - C.s[a])
                if ds >= 8: gs_.append(abs(C.P['h'][b] - C.P['h'][a]) / ds * 100)
            gs_.sort(reverse=True)
            if len(gs_) >= 3: best = max(best, gs_[2])     # (the third steepest: one false reading cannot make a road steep)
    return round(best, 1)


def edge_grade(D, GR, uid):
    """the steepest grade from a solved stretch's end to the next height beyond it within EDGE m (that line's final height in
    the solve, else the raw reading of whatever owns it), %: the step a take-over can leave to a neighbour the run report
    does not see"""
    fin = solve_unit.finals_by_index(GR); best = 0.0
    for r in GR['runs']:
        if r['uid'] != uid or r['deferred']: continue
        road, i0, n = GR['meta'][r['line']]; L = GR['lines'][r['line']]['final']
        for g_end, step in ((r['gi'][0], -1), (r['gi'][1], 1)):
            h0 = fin.get(g_end)
            if h0 is None: continue
            g = g_end + step
            while D.rst[road] <= g < D.ren[road] and abs(D.s[g] - D.s[g_end]) <= EDGE:
                h = fin.get(g)
                if h is None and i0 <= g < i0 + n: h = L[g - i0]
                # (the raw reading of a sample no open place owns: a closed place's, a flagged one; an open place's sample is
                # judged when that place is solved: it is in this group if nothing trusted lies between)
                if h is None and int(D.X['state'][g]) not in (4, 5, 6, 7) and D.O['verdict'][g] in (1, 2) and math.isfinite(float(D.O['h'][g])): h = float(D.O['h'][g])
                if h is not None:
                    ds = abs(D.s[g] - D.s[g_end])
                    if ds >= 3: best = max(best, abs(h - h0) / ds * 100)
                    break
                g += step
    return round(best, 1)


def moved(GRb, GRa, uid):
    """the largest change of the place's solved heights"""
    fb, fa = solve_unit.finals_by_index(GRb), solve_unit.finals_by_index(GRa); d = 0.0
    for g, h in fa.items():
        if g in fb and h is not None and fb[g] is not None: d = max(d, abs(h - fb[g]))
        elif (g in fb) != (h is not None): d = max(d, 99.0)
    for g in fb:
        if g not in fa: d = max(d, 99.0)
    return d


def judge(D, uid, A0, cand, before):
    """solve the place with the candidate answers; returns (clean, measures)"""
    Ma = S.assess(D, uid, A0 + cand)
    mem = set(before['members']) | set(Ma['members'])
    worse = []
    for m in mem:
        if m == uid: continue
        b = S.assess(D, m, A0)['warnings']; a = S.assess(D, m, A0 + cand)['warnings']
        cb = collections.Counter(S.warn_kind(w) for w in b); ca = collections.Counter(S.warn_kind(w) for w in a)
        if any(ca[k] > cb[k] for k in ca): worse.append(m)
    dc = deck_close(D, Ma['GR'], uid)
    kinds = [S.warn_kind(w) for w in Ma['warnings']]
    steep = steep_measured(D, Ma['GR'], uid) if 'grade' in kinds else 0
    grade_ok = all(k == 'grade' for k in kinds) and kinds and Ma['steepest_pct'] <= steep + 1.0
    eg = edge_grade(D, Ma['GR'], uid); st2 = steep if steep else steep_measured(D, Ma['GR'], uid)
    edge_ok = eg <= max(100 * solve_unit.GRADE_MAX, st2 + 1.0)
    mv = moved(before['GR'], Ma['GR'], uid)
    noop = mv < 0.2
    b_steep = before['steepest_pct']
    steeper = Ma['steepest_pct'] > max(b_steep + 0.3, 100 * solve_unit.GRADE_MAX)
    weak = bool(kinds) and Ma['steepest_pct'] > b_steep - 2.0        # (a grade still over 8% that is not much better)
    goff = max([ground_off_run(D, Ma['GR'], r) or 0 for r in Ma['GR']['runs'] if r['uid'] == uid] or [0])
    goff0 = max([ground_off_run(D, before['GR'], r) or 0 for r in before['GR']['runs'] if r['uid'] == uid] or [0])
    g_ok = goff <= GROUND_OFF
    clean = (not kinds or grade_ok) and not worse and dc == 0 and edge_ok and not noop and not steeper and not weak and g_ok
    return clean, dict(M=Ma, worse=worse, deck_close=dc, steep_measured=steep, grade_ok=bool(grade_ok), kinds=kinds, edge=eg, moved=round(mv, 2), noop=noop, steeper=steeper, weak=weak)


# ---------------------------------------------------------------------------------------------------------------- per place
def candidates(D, uid, A0, M0):
    GR = M0['GR']; out = []
    E = D.extract_group(tuple(M0['members']))
    for r in GR['runs']:
        if r['uid'] != uid or r['deferred']: continue
        if not r['warn'] and not deck_close_run(D, GR, r) and not (ground_off_run(D, GR, r) or 0) > GROUND_OFF: continue
        C = Ctx(D, GR, r)
        for f in (rec_release, rec_follow_deck, rec_follow_ground):
            for c in f(D, C, uid): c['run'] = tuple(r['gi']); out.append(c)
        for c in rec_tunnel_line(D, C, uid, r): c['run'] = tuple(r['gi']); out.append(c)
        for c in rec_surface_path(D, C, uid): c['run'] = tuple(r['gi']); out.append(c)
    for c in rec_match(D, uid, E['lines']): c['run'] = 'merge'; out.append(c)
    return out


def ground_off_run(D, GR, r):
    """for a run on the ground or under a structure (not a deck, not a tunnel) with checked ground along >= 80% of it: the
    largest distance of the solve from that ground, else None"""
    P = S.run_profile(D, GR, r, pad=1); own = [j for j in range(len(P['g'])) if P['own'][j] and P['final'][j] is not None]
    if not own or any(P['tag'][j] in (1, 3) for j in own): return None
    # (only where the road is on the ground at both ends: its measured neighbours read the checked ground within 1 m)
    ends = [j for j in (min(own) - 1, max(own) + 1) if 0 <= j < len(P['g']) and not P['own'][j] and P['final'][j] is not None]
    if len(own) < 12: return None          # (a short stretch over a pit or a bump in the ground is bridged, rightly)
    ge = [ground_at(D, P['g'][j]) for j in ends]
    gc = [ground_at(D, P['g'][j]) for j in own]
    on_ends = len(ends) == 2 and all(q is not None and abs(q - P['final'][j]) <= 1.0 for j, q in zip(ends, ge))
    gm = [(P['game'][j], q) for j, q in zip(own, gc) if P['game'][j] is not None and q is not None]
    game_on = len(gm) >= 0.5 * len(own) and sum(1 for a, b in gm if abs(a - b) <= 1.0) >= 0.7 * len(gm)   # (today's game runs on that ground)
    if not (on_ends or game_on): return None
    ok = [(P['final'][j], q) for j, q in zip(own, gc) if q is not None]
    if len(ok) < 0.8 * len(own): return None
    off = [abs(f - q) for f, q in ok]
    if sum(1 for d in off if d > GROUND_OFF) < 0.3 * len(off): return None
    return max(off)


_GA = {}
def ground_at(D, g):
    """the checked ground at sample g (cached), or None"""
    if g not in _GA:
        v = float(D.ground_at([D.x[g]], [D.z[g]])[0]); _GA[g] = v if math.isfinite(v) else None
    return _GA[g]


def deck_close_run(D, GR, r):
    P = S.run_profile(D, GR, r, pad=0); k = 0
    for j in range(len(P['g'])):
        f = P['final'][j]
        if P['own'][j] and f is not None and any(DECK_CLOSE < q - f < solve_unit.OVER_MIN for q in (P['deck_top'][j], P['deck_low'][j]) if q is not None): k += 1
    return k >= 2


RANK = {'high': 0, 'medium': 1, 'low': 2}


def place(D, uid, A0, verbose=False, prior=None):
    """the proposal for one place, or a left record. prior: {place: answers} of the proposals made so far: a place that the
    proposals of the places next to it already settle gets those same answers (same ids), not a second set"""
    U = D.U[uid]
    M0 = S.assess(D, uid, A0)
    if prior and U['pattern'] not in SKIP_PATTERNS and (M0['warnings'] or deck_close(D, M0['GR'], uid)):
        near = set(solve_unit.window_units(D, uid)) | set(M0['members'])
        ext = [a for u2 in sorted(near) if u2 in prior for a in prior[u2]]
        if ext:
            ok, J = judge(D, uid, A0, ext, M0)
            if verbose: print(f"  with neighbours' proposals ok={ok} {J['kinds']}")
            if ok:
                Ma = J['M']; frm = sorted({u2 for u2 in near if u2 in prior})
                return dict(unit=uid, pattern=U['pattern'], names=U['names'][:3], group=M0['members'], before=dict(steepest_pct=M0['steepest_pct'], warnings=M0['warnings']),
                            proposal=dict(recipe='settled by a neighbour', conf=prior['_conf'].get(frm[0], 'medium'), answers=ext, **{'from': frm},
                                          note_stretches=note(D, uid, M0, '')['stretches'],
                                          evidence=f"the proposal for {', '.join(frm)} (solved together with this place) settles it too: the same answers", after=dict(steepest_pct=Ma['steepest_pct'], warnings=Ma['warnings']),
                                          left_open=f"accept together with {', '.join(frm)}"))
    before = dict(steepest_pct=M0['steepest_pct'], warnings=M0['warnings'])
    base = dict(unit=uid, pattern=U['pattern'], names=U['names'][:3], group=M0['members'], before=before)
    if U['pattern'] in SKIP_PATTERNS:
        return dict(base, left=SKIP_PATTERNS[U['pattern']], needs='the structure as built: deck heights at its ends and crest (plans or photos)')
    mine = [i for i in M0['GR']['answers'] if not str(i).startswith('a-sweep-')]
    if mine:
        return dict(base, owner_answered=mine, left='the owner has answers on this place already (' + ', '.join(mine[:4]) + '): not proposed over', needs=None)
    dc0 = deck_close(D, M0['GR'], uid)
    goff = max([ground_off_run(D, M0['GR'], r) or 0 for r in M0['GR']['runs'] if r['uid'] == uid] or [0])
    eg0 = edge_grade(D, M0['GR'], uid)
    sane = dc0 == 0 and goff <= GROUND_OFF and eg0 <= max(100 * solve_unit.GRADE_MAX, steep_measured(D, M0['GR'], uid) + 1.0)
    if not M0['warnings'] and sane:
        return dict(base, proposal=fine(D, uid, M0, U))
    cands = candidates(D, uid, A0, M0)
    tried = []
    for c in cands:
        ok, J = judge(D, uid, A0, c['answers'], M0)
        c['ok'] = ok; c['J'] = J; tried.append(c)
        if verbose: print(f"  {c['recipe']:15s} {c['conf']:6s} cost {c['cost']:.1f} ok={ok} after {J['M']['steepest_pct']}% {J['kinds']} dc={J['deck_close']} edge={J['edge']} mv={J['moved']} worse={J['worse']} | {c['evidence'][:120]}")
    good = [c for c in tried if c['ok']]
    pick = None
    if good:
        pick = min(good, key=lambda c: (RANK[c['conf']], c['cost']))
        chosen = [pick]
    else:
        # combine: the best candidate per run (fewest warnings), then all of them together
        per = {}
        for c in tried:
            k = len(c['J']['kinds']) + c['J']['deck_close'] + 5 * len(c['J']['worse'])
            if k >= len(M0['warnings']) + dc0: continue
            if c['run'] not in per or (k, RANK[c['conf']], c['cost']) < per[c['run']][0]: per[c['run']] = ((k, RANK[c['conf']], c['cost']), c)
        chosen = [v[1] for v in per.values()]
        if len(chosen) >= 2:
            ans = [a for c in chosen for a in c['answers']]
            ok, J = judge(D, uid, A0, ans, M0)
            if verbose: print(f"  combined {[c['recipe'] for c in chosen]} ok={ok} after {J['M']['steepest_pct']}% {J['kinds']}")
            if ok: pick = dict(recipe=' + '.join(sorted({c['recipe'] for c in chosen})), conf=max((c['conf'] for c in chosen), key=lambda q: RANK[q]),
                               answers=ans, evidence='; '.join(c['evidence'] for c in chosen), J=J, cost=sum(c['cost'] for c in chosen))
    if pick is None:
        # steep as measured: the only warnings are grades the measured approaches share
        kinds = [S.warn_kind(w) for w in M0['warnings']]
        if kinds and all(k == 'grade' for k in kinds) and dc0 == 0 and goff <= GROUND_OFF:
            st = steep_measured(D, M0['GR'], uid)
            if M0['steepest_pct'] <= st + 1.0:
                return dict(base, proposal=dict(recipe='steep as measured', conf='medium', answers=[note(D, uid, M0, f'Sweep: fine as solved: the solved grade {M0["steepest_pct"]:.1f}% is no steeper than the road\'s own measured readings next to it ({st:.1f}% over 10 m), so the steepness is in the scan, not the solve.')],
                                                evidence=f'measured approaches up to {st:.1f}%', after=before, left_open='a grade over 8% the scan itself shows: confirm the road really is that steep here'))
        reasons = sorted({S.warn_kind(w) for w in M0['warnings']} | ({'deck just over the solve'} if dc0 else set()) | ({f'{goff:.0f} m off the ground under a structure'} if goff > GROUND_OFF else set())
                         | ({f'a {eg0:.0f}% step to the next height beyond'} if eg0 > max(100 * solve_unit.GRADE_MAX, 9) else set()))
        best = min(tried, key=lambda c: (len(c['J']['kinds']), RANK[c['conf']]), default=None)
        return dict(base, left=why_left(U, M0, dc0, tried), warn_kinds=reasons,
                    tried=[dict(recipe=c['recipe'], conf=c['conf'], after_kinds=c['J']['kinds'], worse=c['J']['worse']) for c in tried][:8],
                    needs=needs(U, reasons))
    J = pick['J']; Ma = J['M']
    after = dict(steepest_pct=Ma['steepest_pct'], warnings=Ma['warnings'])
    if Ma['warnings']: pick = dict(pick, conf='low')        # (a grade warning left, however justified: the owner looks closely)
    lo = None
    if J['grade_ok']: lo = f"a grade of {Ma['steepest_pct']:.1f}% remains, no steeper than the measured readings beside it ({J['steep_measured']:.1f}%)"
    if pick['conf'] != 'high' and 'ESTIMATED' in ' '.join(a['reason'] for a in pick['answers']): lo = (lo + '; ' if lo else '') + 'the pinned heights are estimates: check them'
    return dict(base, proposal=dict(recipe=pick['recipe'], conf=pick['conf'], answers=pick['answers'], evidence=pick['evidence'], after=after, left_open=lo,
                                    alternatives=[dict(recipe=c['recipe'], conf=c['conf']) for c in good if c is not pick][:4]))


def note(D, uid, M, text):
    gs = [g for r in M['GR']['runs'] if r['uid'] == uid for g in range(r['gi'][0], r['gi'][1] + 1)]
    a = answer(D, 'note', gs[:1] if gs else [], text)
    return a


def fine(D, uid, M0, U):
    """a place with no warnings: fine as solved. High when the solve stays near the evidence there is (deck readings, the
    open ground's DEM) or the stretch is short; medium for long hidden stretches whose profile nothing measures"""
    runs = M0['runs']; L = max([r['len_m'] for r in runs] or [0])
    dg = max([r['dev_game'] for r in runs if r['dev_game'] is not None] or [0])
    hid = [r for r in runs if r['n_deck'] == 0 and r['dev_dem_open'] is None]
    tun = U['pattern'] in ('tunnel_long', 'tunnel_open', 'tunnel_portals')
    conf = 'high'; why = []
    if tun and L > 150: conf = 'medium'; why.append(f'the tunnel profile between the portals ({L:.0f} m) is eased, not measured')
    elif L > 100 and hid: conf = 'medium'; why.append(f'a {L:.0f} m hidden stretch is eased between its ends')
    if dg > 3.0: conf = 'medium' if conf == 'high' else 'low'; why.append(f"it differs from today's game by up to {dg:.1f} m")
    txt = (f"Sweep: fine as solved: no warnings (steepest {M0['steepest_pct']:.1f}%" + (f", least gap {M0['min_gap']:.1f} m" if M0['min_gap'] is not None else '')
           + f"); the stretch eases between its measured ends" + ('' if not why else '; but ' + '; '.join(why)) + '.')
    return dict(recipe='fine as solved', conf=conf, answers=[note(D, uid, M0, txt)], evidence=txt[7:], after=dict(steepest_pct=M0['steepest_pct'], warnings=[]),
                left_open=('; '.join(why) if why else None))


def why_left(U, M0, dc0, tried):
    ks = collections.Counter(S.warn_kind(w) for w in M0['warnings'])
    if not tried: return 'no recipe applies: ' + ', '.join(f'{k} x{v}' for k, v in ks.items())
    return 'no candidate gave a clean result (' + ', '.join(sorted({c['recipe'] for c in tried})) + '): ' + ', '.join(f'{k} x{v}' for k, v in ks.items())


def needs(U, reasons):
    p = U['pattern']; r = set(reasons)
    if p == 'stacked': return 'which level each road is on where they stack, and one height per unmeasured level end'
    if p in ('tunnel_long', 'tunnel_open'): return 'the tunnel low point (and any unmeasured portal height)'
    if 'open-end' in r or 'no-height' in r: return 'a height at the unmeasured end'
    if 'clearance' in r or 'crossing-gap' in r: return 'which surface is the road and which is over it, or a pin keeping clearance'
    if 'grade' in r: return 'which reading is the road at the steep step (deck or ground), or a pin'
    return 'a look at the profile'


# ---------------------------------------------------------------------------------------------------------------- the sweep
def run_all(D, ids=None, verbose=False):
    A0 = S.owner_answers(); us = S.open_road_units(D)
    if ids: us = [u for u in us if u['id'] in ids]
    out = []; t0 = time.time(); prior = {'_conf': {}}
    for k, U in enumerate(us):
        if verbose: print(U['id'], U['pattern'], U['names'][:2])
        try: R = place(D, U['id'], A0, verbose, prior)
        except Exception as e:
            import traceback; traceback.print_exc(); R = dict(unit=U['id'], pattern=U['pattern'], left=f'sweep error: {e}', needs='a look')
        out.append(R)
        P = R.get('proposal')
        if P and P['recipe'] not in ('fine as solved', 'steep as measured'):
            prior[U['id']] = [a for a in P['answers'] if a['kind'] != 'note']; prior['_conf'][U['id']] = P['conf']
        if not verbose and k % 50 == 0: print(f'{k}/{len(us)} {time.time() - t0:.0f}s', flush=True)
    return out


def _atomic(path, obj):
    tmp = path.with_name(path.name + '.tmp'); tmp.write_text(json.dumps(obj, indent=1, ensure_ascii=False) + '\n'); os.replace(tmp, path)


def slug(t):
    return ''.join(c if c.isalnum() else '-' for c in t.lower()).strip('-')


def write(D, res, path_p=OUT, path_l=LEFT):
    """proposals.json in the format README.md documents (answers without status or id; stable ids p-<unit>-<recipe>),
    sweep_left.json: the places with no proposal and why. Both atomic. `meta` records what they were computed on."""
    ident = S.snapshot_identity(D)
    props, left = [], []
    pid = {R['unit']: f"p-{R['unit']}-{slug(R['proposal']['recipe'])}" for R in res if 'proposal' in R}
    for R in res:
        if 'proposal' in R:
            P = R['proposal']; ans = []
            for a in P['answers']:
                a = {k: v for k, v in a.items() if k not in ('status', 'id')}
                ans.append(a)
            ev = P['evidence']
            if P['recipe'] == 'settled by a neighbour':
                frm = P.get('from', [])
                ev = f"The proposal{'s' if len(frm) > 1 else ''} for {', '.join(frm)} ({', '.join(pid.get(u, '?') for u in frm)}) settle{'' if len(frm) > 1 else 's'} this place too: it is solved together with {'them' if len(frm) > 1 else 'it'}"
                ans = [note_only(D, R, ev)]
            props.append(dict(id=pid[R['unit']], unit=R['unit'], confidence=P['conf'], recipe=P['recipe'],
                              reason=ev[:1].upper() + ev[1:] + ('' if ev.endswith('.') else '.'),
                              answers=ans,
                              before=dict(steepest_pct=R['before']['steepest_pct'], warnings=R['before']['warnings']),
                              after=dict(steepest_pct=P['after']['steepest_pct'], warnings=P['after']['warnings']),
                              left_open=P.get('left_open')))
        else:
            left.append({k: v for k, v in R.items() if k in ('unit', 'pattern', 'names', 'group', 'before', 'left', 'needs', 'warn_kinds', 'tried', 'owner_answered')})
    meta = dict(made=time.strftime('%Y-%m-%dT%H:%M:%S%z'), by=BY, **ident, open_road_places=len(res),
                counts=dict(collections.Counter(p['confidence'] if p['recipe'] != 'fine as solved' else 'fine as solved' for p in props)), left=len(left),
                owner_answered=sum(1 for l in left if l.get('owner_answered')))
    _atomic(path_p, dict(meta=meta, proposals=props))
    _atomic(path_l, dict(meta=meta, left=left))
    return meta


def note_only(D, R, text):
    a = dict(kind='note', stretches=R['proposal'].get('note_stretches', []), pins=[], reason='Sweep: ' + text + '.', by=BY)
    return a


def report():
    """tables from proposals.json and sweep_left.json: by recipe and confidence, the left places' reasons, before / after"""
    P = json.loads(OUT.read_text()); L = json.loads(LEFT.read_text()); meta = P['meta']
    print(f"snapshot {meta['snapshot_time']} ({meta['snapshot_hash']}), code {meta['code_hash']}, answers {meta['answers_hash']}, {meta['open_road_places']} open road places")
    c = collections.Counter((p['recipe'], p['confidence']) for p in P['proposals'])
    for (r, k), n in sorted(c.items()): print(f'  {r:24s} {k:7s} {n}')
    print(f"left {len(L['left'])} (owner answered {sum(1 for l in L['left'] if l.get('owner_answered'))})")
    lc = collections.Counter(); kc = collections.Counter()
    for l in L['left']:
        if l.get('owner_answered'): continue
        lc[l['pattern']] += 1
        for k in l.get('warn_kinds') or [l['left'].split(':')[0][:40]]: kc[k.split(' m off')[0] + (' m off the ground' if ' m off' in k else '') if 'step' not in k else 'step beyond']+= 1
    print('  left by pattern', dict(lc.most_common())); print('  left by problem', dict(kc.most_common(12)))
    def warned(b): return bool(b['warnings'])
    bw = sum(1 for p in P['proposals'] if warned(p['before'])) + sum(1 for l in L['left'] if warned(l['before']))
    aw = sum(1 for p in P['proposals'] if warned(p['after'])) + sum(1 for l in L['left'] if warned(l['before']))
    bs = sum(1 for p in P['proposals'] if p['before']['steepest_pct'] > 8) + sum(1 for l in L['left'] if l['before']['steepest_pct'] > 8)
    as_ = sum(1 for p in P['proposals'] if p['after']['steepest_pct'] > 8) + sum(1 for l in L['left'] if l['before']['steepest_pct'] > 8)
    print(f'  open places with any warning: {bw} -> {aw}; steeper than 8%: {bs} -> {as_} (if every proposal is accepted)')


def main():
    args = sys.argv[1:]
    if '--report' in args: return report()
    D = S.load()
    if '--all' in args:
        res = run_all(D)
        if '--dry' in args: meta = write(D, res, CANDS, CANDS.with_name('sweep_cands_left.json'))
        else: meta = write(D, res)
        print(json.dumps(meta, indent=1))
    else:
        res = run_all(D, set(args), verbose=True)
        for R in res:
            P = R.get('proposal')
            print(R['unit'], '->', (P['recipe'], P['conf'], P['after']['steepest_pct'], P['after']['warnings'], P.get('left_open')) if P else ('LEFT', R['left'], R.get('needs')))


if __name__ == '__main__':
    main()
