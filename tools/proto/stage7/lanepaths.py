#!/usr/bin/env python3
"""Stage 7 prototype (area B): traffic on stage 4's placed travel lanes. Today's traffic lanes (lanesout.mjs: one per road
piece and direction, rd.width / 4 right of the network's line) that stage 4's lanes cover are replaced by corridors of
measured lanes; lanes7bake.mjs gives them heights from their surface and writes them for the game (src/laneGraph.js
useMeasured).

  python -I lanepaths.py OUTDIR -12,-5 -12,-6 ...   (OUTDIR/base_lanes.json from lanesout.mjs)
    -> OUTDIR/corridors.json   { lanes: [...], retired: [base lane, ...], nodes: { key: degree }, stats }
       per new lane: from, to (node keys; synthetic ones -(1e9 + k)), base0, base1 (the first and last of today's lanes
       it replaces: kind, speed, signal group), pts [[x, z], ...] (about 1 m apart), stop (ends at a painted stop bar),
       ref [[x, y, z]...] (today's path under it: heights for points on today's decks), nx [{ to: lane (>= 0 new,
       < 0: -(base lane + 1)), turn: [[x, z], ...] or null (the lanes meet) }]

How (all along a chain: today's lanes joined through plain joins, nodes where two road pieces meet):
  1 every station of every stage 4 lane path (paths.npz, travel lanes only: parking and margins are not lanes) in the
    set goes to today's lane nearest it heading the same way (within 45 degrees, 12 m): its distance along that lane
    and across it
  2 per chain, every metre: the stage 4 lanes there, right to left; a gap inside the chain (a junction area of a road with
    no traffic, a short stretch with no paths) is bridged; outside the cover, today's path (one lane, offset 0)
  3 runs of one lane count are sections; a step across (a piece boundary: lanes spread again) is eased over a taper;
    where the count changes the lanes are matched (least sideways movement), a lane that ends merges into its neighbour
    over a taper ending at a node of its own (a merge: cars give way there), a new one leaves its neighbour from one
  4 at a junction (3+ pieces) the lanes end at the arm's stop line (stage 4's, painted as the stop bar) and start at the
    junction area's exit; turns link the lanes by lane: right turns from the right lane, left turns from the left one,
    straight on lane to lane; each turn is a cubic between the two ends along their headings
  5 at the measured set's edge (where the cover stops) the lanes merge and ease onto today's path before it
"""
import sys, json, math, collections, time
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, Point, box as sbox
from shapely.ops import unary_union
from scipy.spatial import cKDTree
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from paint import load, world_lines, PLAN, load_json  # noqa: E402

STEP = 1.0           # m between a corridor's samples
ASSIGN_R, ASSIGN_COS = 12.0, 0.7
RUN_GAP = 6.0        # m: a stage 4 run's stations further apart than this along today's lane: two runs
DUP = 1.2            # m: two runs closer than this across, at one place: one lane (a piece boundary's shared station)
GAP_MAX = 60.0       # m: a gap in the cover inside a chain bridged (same lane count both sides)
JUNC_END = 30.0      # m: cover ending this close to a junction node: the lanes end there (stop line), else ease onto today's
TAPER_K, TAPER_MIN, TAPER_MAX = 12.0, 12.0, 45.0   # taper length per metre of sideways movement, and its bounds
JUMP = 0.12          # m between samples: a step to ease
SYN = 1_000_000_000
MIN_RUN = 8.0       # m: a lane count held for less is its neighbours'


def fillet(P, ang=15.0, r=5):
    """a lane's sharp corners (today's path turning at a plain join, offset across it) rounded: the points within r
    samples of a vertex turning more than ang degrees replaced by the quadratic between the window's ends through its
    corner (the two tangents' meeting point)"""
    P = np.asarray(P, float); n = len(P)
    if n < 5: return P
    d = np.diff(P, axis=0); h = np.arctan2(d[:, 1], d[:, 0]); turn = np.abs((np.diff(h) + np.pi) % (2 * np.pi) - np.pi)
    hit = np.nonzero(np.degrees(turn) > ang)[0] + 1
    if not len(hit): return P
    out = P.copy(); done = -1
    for i in hit:
        if i <= done: continue
        a, b = max(1, i - r), min(n - 2, i + r)
        while b + 1 < n - 1 and b + 1 in set(hit.tolist()): b = min(n - 2, b + r)
        if b - a < 2: continue
        ta = P[a] - P[a - 1]; tb = P[b + 1] - P[b]; ta /= max(np.hypot(*ta), 1e-9); tb /= max(np.hypot(*tb), 1e-9)
        den = ta[0] * -tb[1] - ta[1] * -tb[0]; c = (P[a] + P[b]) / 2
        if abs(den) > 1e-3:
            v = P[b] - P[a]; k = (v[0] * -tb[1] - v[1] * -tb[0]) / den
            if 0 < k < 3 * np.hypot(*v): c = P[a] + ta * k
        t = np.linspace(0, 1, b - a + 1)[:, None]; out[a:b + 1] = (1 - t) ** 2 * P[a] + 2 * (1 - t) * t * c + t * t * P[b]; done = b
    return out


def taper(move): return float(np.clip(TAPER_K * abs(move), TAPER_MIN, TAPER_MAX))
def ease(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)


class Ref:
    """today's path of a chain, resampled every STEP m: points, right normals"""
    def __init__(self, P):
        P = np.asarray(P, float); d = np.hypot(*np.diff(P, axis=0).T); keep = np.r_[True, d > 1e-6]; P = P[keep]
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; self.L = s[-1]
        n = max(2, int(math.ceil(self.L / STEP)) + 1); self.s = np.linspace(0, self.L, n)
        self.p = np.c_[np.interp(self.s, s, P[:, 0]), np.interp(self.s, s, P[:, 1])]
        t = np.gradient(self.p, axis=0); t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]; self.t = t
        self.rn = np.c_[-t[:, 1], t[:, 0]]           # (laneGraph.js: the driver's right is (-dz, dx))
    def at(self, d):                                  # points at sideways offsets d (per sample)
        return self.p + self.rn * np.asarray(d)[:, None]


def main():
    t0 = time.time(); outdir = Path(sys.argv[1]); chunks = [tuple(map(int, a.split(','))) for a in sys.argv[2:]]
    B = json.load(open(outdir / 'base_lanes.json')); SET = B['set']; setbox = sbox(*SET); st = collections.Counter()
    base = {L['i']: L for L in B['lanes']}; out = {int(k): v for k, v in B['out'].items()}
    _, D, near = load(chunks)
    lane_w = np.load(PLAN / 'stations.npz')['lane_w']
    # ---- junction areas and stop lines near the set
    J = [j for j in load_json(PLAN / 'junctions.json') if j['polygon'] and any(SET[0] - 60 < n['x'] < SET[2] + 60 and SET[1] - 60 < n['z'] < SET[3] + 60 for n in j['nodes'])]
    stops = []
    for j in J:
        if 'shallow-angle merge or diverge (gore)' in j['flags']: continue          # (paint.py paints no stop bar there)
        for a in j['arms']:
            if a.get('stop') and a.get('cls') not in ('motorway', 'motorway_link'): (x0, z0), (x1, z1) = a['stop']; stops.append((np.array([x0, z0]), np.array([x1, z1]), -np.array(a['heading'])))
    # ---- 1: stage 4 lane stations onto today's lanes
    dens = {}; KP, KL, KJ = [], [], []
    for i, L in base.items():
        P = np.array([[x, z] for x, _, z in L['pts']]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        n = max(2, int(math.ceil(s[-1] / STEP)) + 1); ss = np.linspace(0, s[-1], n); Q = np.c_[np.interp(ss, s, P[:, 0]), np.interp(ss, s, P[:, 1])]
        dens[i] = (ss, Q); KP.append(Q); KL += [i] * n; KJ += list(range(n))
    KP = np.vstack(KP); KL = np.array(KL); KJ = np.array(KJ); tree = cKDTree(KP)
    runs = []   # per stage 4 run: [(lane, s, d, w)]
    for l in world_lines(D, near, 'paths.npz'):
        dr, kk = l['kind']; rows = l['rows']; P = l['pts']; ins = shapely.contains_xy(setbox, P[:, 0], P[:, 1])
        if not ins.any(): continue
        H = np.c_[D['tx'][rows], D['tz'][rows]] * dr; W = lane_w[rows]
        if dr < 0: P, H, W, ins = P[::-1], H[::-1], W[::-1], ins[::-1]
        smp = []
        for q, h, w, ok in zip(P, H, W, ins):
            if not ok: smp.append(None); continue
            best = None
            for c in tree.query_ball_point(q, ASSIGN_R):
                li, j = int(KL[c]), int(KJ[c]); ss, Q = dens[li]; j1 = min(j + 1, len(Q) - 1); j0 = j1 - 1
                t = Q[j1] - Q[j0]; tl = math.hypot(*t)
                if tl < 1e-9 or (t @ h) / tl < ASSIGN_COS: continue
                u = t / tl; v = q - Q[j0]; a = v @ u; d = v @ np.array([-u[1], u[0]])      # (right of the lane: (-uz, ux))
                if best is None or abs(d) < abs(best[2]) - 1e-9: best = (li, ss[j0] + a, d, float(w) if np.isfinite(w) else 3.3)
            smp.append(best)
        # (split where a station isn't assigned, changes lane, or jumps along it)
        cur = []
        for b in smp:
            if b is None or (cur and (b[0] != cur[-1][0] or abs(b[1] - cur[-1][1]) > RUN_GAP)):
                if len(cur) >= 2: runs.append(cur)
                cur = [] if b is None else [b]; continue
            cur.append(b)
        if len(cur) >= 2: runs.append(cur)
    st['stage 4 lane runs on today\'s lanes'] = len(runs)
    by_lane = collections.defaultdict(list)
    for r in runs: by_lane[r[0][0]].append(r)
    covered = set(by_lane)
    # ---- chains through plain joins (two pieces meeting)
    def cont(L):           # the lane after L through a plain join, or None
        if L['dTo'] != 2: return None
        c = [m for m in out.get(L['to'], []) if m != L['rev'] and m in base]
        return c[0] if len(c) == 1 and c[0] in covered else None
    def prev(L):
        if L['dFrom'] != 2: return None
        c = [m for m in base if base[m]['to'] == L['from'] and m != L['rev'] and base[m]['rev'] != L['i'] and m in covered]
        return c[0] if len(c) == 1 and cont(base[c[0]]) == L['i'] else None
    seen = set(); chains = []
    for i in sorted(covered):
        if i in seen: continue
        a = i; g = 0
        while (p := prev(base[a])) is not None and p not in seen and p != i and g < 200: a = p; g += 1
        ch = [a]; seen.add(a)
        while (n := cont(base[ch[-1]])) is not None and n not in seen: ch.append(n); seen.add(n)
        chains.append(ch)
    st['chains'] = len(chains); st['today\'s lanes replaced'] = sum(len(c) for c in chains)
    new = []; nodes = {}; syn = [0]
    def node_new(deg): k = -(SYN + syn[0]); syn[0] += 1; nodes[k] = deg; return k
    ends_at = collections.defaultdict(list); starts_at = collections.defaultdict(list)   # real node -> [new lane] (chain ends)
    for chi, ch in enumerate(chains):
        Ls = [base[i] for i in ch]
        P = np.vstack([np.array([[x, z] for x, _, z in L['pts']]) for L in Ls]); R = Ref(P)
        Yref = np.vstack([np.array([[x, y, z] for x, y, z in L['pts']]) for L in Ls])
        off = np.r_[0, np.cumsum([dens[i][0][-1] for i in ch])]
        # (2: the stage 4 lanes at every metre)
        N = len(R.s); lanes_at = [[] for _ in range(N)]
        for ci, i in enumerate(ch):
            for r in by_lane.get(i, []):
                s = np.array([b[1] for b in r]) + off[ci]; d = np.array([b[2] for b in r]); o = np.argsort(s); s, d = s[o], d[o]
                k0, k1 = int(math.ceil(s[0] / STEP)), int(math.floor(s[-1] / STEP))
                for k in range(max(k0, 0), min(k1, N - 1) + 1): lanes_at[k].append(float(np.interp(R.s[k], s, d)))
        prof = []
        for k in range(N):
            ds = sorted(lanes_at[k], reverse=True); m = []
            for d in ds:
                if m and abs(m[-1][-1] - d) < DUP: m[-1].append(d)
                else: m.append([d])
            prof.append([float(np.mean(g)) for g in m])
        cov = [k for k in range(N) if prof[k]]
        if not cov: continue
        k_first, k_last = cov[0], cov[-1]
        # (bridge gaps inside the cover: the same count both sides, interpolated; else the nearer side's)
        k = k_first
        while k < k_last:
            if prof[k + 1]: k += 1; continue
            e = k + 1
            while not prof[e]: e += 1
            a, b = prof[k], prof[e]
            if (e - k) * STEP > GAP_MAX: st['long gaps inside a chain bridged'] += 1
            for q in range(k + 1, e):
                t = (q - k) / (e - k)
                if len(a) == len(b): prof[q] = [x + (y - x) * t for x, y in zip(a, b)]
                else: prof[q] = list(a if t < 0.5 else b)
            st['gaps bridged'] += 1; k = e
        # (ends: at a junction node near the cover's end, the lanes end (start) there; else today's path, one lane)
        L0, L1 = Ls[0], Ls[-1]
        inset = lambda p: SET[0] < p[0] < SET[2] and SET[1] < p[1] < SET[3]      # (a junction outside the set: eased onto today's)
        j_start = L0['dFrom'] >= 3 and R.s[k_first] <= JUNC_END and inset(R.p[0])
        j_end = L1['dTo'] >= 3 and R.L - R.s[k_last] <= JUNC_END and inset(R.p[-1])
        lo, hi = (k_first if j_start else 0), (k_last if j_end else N - 1)
        for q in range(lo, k_first): prof[q] = [0.0]
        for q in range(k_last + 1, hi + 1): prof[q] = [0.0]
        if not j_start and k_first > 0: st['chain starts eased from today\'s path'] += 1
        if not j_end and k_last < N - 1: st['chain ends eased onto today\'s path'] += 1
        # (a lane count held for under MIN_RUN m: its neighbours' (a station or two where two runs overlap or miss))
        for _ in range(6):
            runs_ = []; q = lo
            while q <= hi:
                e = q
                while e + 1 <= hi and len(prof[e + 1]) == len(prof[q]): e += 1
                runs_.append((q, e)); q = e + 1
            short = [(a, e) for a, e in runs_ if (e - a + 1) * STEP < MIN_RUN and len(runs_) > 1]
            if not short: break
            for a, e in short:
                nb = prof[a - 1] if a > lo else prof[e + 1]
                for q in range(a, e + 1): prof[q] = list(nb)
            st['short lane-count runs absorbed'] += len(short)
        # ---- 3: sections and their lanes' sideways offsets
        secs = []; q = lo
        while q <= hi:
            e = q
            while e + 1 <= hi and len(prof[e + 1]) == len(prof[q]): e += 1
            secs.append([q, e, np.array([prof[x] for x in range(q, e + 1)])]); q = e + 1
        # (steps across within a section: eased)
        for sc in secs:
            Dm = sc[2]
            for r in range(Dm.shape[1]):
                d = Dm[:, r]; jumps = np.nonzero(np.abs(np.diff(d)) > JUMP)[0]
                for j in jumps:
                    a, b = d[j], d[j + 1]; T = taper(b - a); h = int(T / 2 / STEP)
                    i0, i1 = max(0, j - h), min(len(d) - 1, j + 1 + h)
                    if i1 <= i0: continue
                    va, vb = d[i0], d[i1]
                    d[i0:i1 + 1] = va + (vb - va) * ease((np.arange(i0, i1 + 1) - i0) / max(i1 - i0, 1))
                if len(d) >= 5:                                  # (a light smoothing: stage 4's offsets are per 2.5 m station)
                    e0, e1 = d[0], d[-1]; pad = np.r_[d[:1].repeat(2), d, d[-1:].repeat(2)]; d[:] = np.convolve(pad, np.ones(5) / 5, 'valid'); d[0], d[-1] = e0, e1
                Dm[:, r] = d
        # (lane count changes: match, taper, node)
        links = []   # (section index, its lane r) -> next section lanes
        for si in range(len(secs) - 1):
            A, Bs = secs[si], secs[si + 1]; da, db = A[2][-1], Bs[2][0]; na, nb = len(da), len(db)
            few, many, fromA = (db, da, True) if nb < na else (da, db, False)
            # (which of the many lanes continue the few: in order, least sideways movement)
            best = None
            import itertools
            for comb in itertools.combinations(range(len(many)), len(few)):
                c = sum(abs(many[m] - few[f]) for f, m in enumerate(comb))
                if best is None or c < best[0]: best = (c, comb)
            comb = best[1]; tgt = {}
            for m in range(len(many)):
                if m in comb: tgt[m] = comb.index(m)
                else:   # (the nearest continuing lane: merge into it / leave from it)
                    tgt[m] = min(range(len(few)), key=lambda f: abs(many[m] - few[f]))
            move = max(abs(many[m] - few[tgt[m]]) for m in range(len(many)))
            T = taper(move); nT = max(2, int(T / STEP))
            if fromA:   # (fewer after: the many (A's) ease onto their targets over A's last T m, the node at its end)
                Dm = A[2]; i0 = max(0, len(Dm) - 1 - nT); w = ease((np.arange(i0, len(Dm)) - i0) / max(len(Dm) - 1 - i0, 1))
                for m in range(na):
                    f = tgt[m]; target = db[f]
                    Dm[i0:, m] = Dm[i0:, m] * (1 - w) + target * w
                links.append((si, {m: [tgt[m]] for m in range(na)}, 3 if na > nb else 2))
            else:       # (more after: B's lanes leave their sources over B's first T m, from the node at its start)
                Dm = Bs[2]; i1 = min(len(Dm) - 1, nT); w = ease(np.arange(0, i1 + 1) / max(i1, 1))
                for m in range(nb):
                    f = tgt[m]; src = da[f]
                    Dm[:i1 + 1, m] = src * (1 - w) + Dm[:i1 + 1, m] * w
                lk = collections.defaultdict(list)
                for m in range(nb): lk[tgt[m]].append(m)
                links.append((si, dict(lk), 2))
            st['lane count changes'] += 1
        # (the ends of the chain: today's path at a non-junction end exactly)
        # ---- the lanes as points; sections joined at their shared sample
        ids = []
        for si, (q0, q1, Dm) in enumerate(secs):
            k0 = q0 if si == 0 else q0 - 1                        # (each section from the last sample of the one before)
            row = []
            for r in range(Dm.shape[1]):
                d = Dm[:, r]
                if si > 0:
                    # the shared sample: where the lane comes from (its source/target in the section before)
                    lk = links[si - 1]; prev_d = None
                    for m, tl in lk[1].items():
                        if r in tl: prev_d = secs[si - 1][2][-1, m]; break
                    d = np.r_[prev_d if prev_d is not None else d[0], d]
                kk = np.arange(k0, q1 + 1); pts = fillet(R.p[kk] + R.rn[kk] * d[:, None])
                row.append(len(new))
                new.append(dict(from_=None, to=None, base0=ch[0], base1=ch[-1], pts=pts, k=kk, sec=si, r=r, nx=[], stop=False, chain=chi))
            ids.append(row)
        # nodes: synthetic between sections, real at the chain's ends
        for si in range(len(secs)):
            for idx in ids[si]:
                if si == 0: new[idx]['from_'] = L0['from']
                if si == len(secs) - 1: new[idx]['to'] = L1['to']
        for si, lk, deg in links:
            nk = node_new(deg)
            for m, tl in lk.items():
                a = ids[si][m]; new[a]['to'] = nk
                for t_ in tl: b = ids[si + 1][t_]; new[b]['from_'] = nk; new[a]['nx'].append(dict(to=b, turn=None))
        for idx in ids[0]: new[idx]['jstart'] = j_start; starts_at[L0['from']].append(idx)
        for idx in ids[-1]: new[idx]['jend'] = j_end; ends_at[L1['to']].append(idx)
        for sec in ids:
            for idx in sec: new[idx]['ref'] = Yref; new[idx]['rk'] = len(ids[-1])
    retired = set(i for ch in chains for i in ch)
    # ---- 4: stop lines: a chain's last lanes at a junction end at the arm's stop line
    nostop = []
    for idx in [i for v in ends_at.values() for i in v]:
        n = new[idx]
        if not n.get('jend'): continue
        P = n['pts']; h = P[-1] - P[-2]; h = h / max(np.hypot(*h), 1e-9)
        best = None
        for a, b, _ in stops:
            u = (b - a) / max(np.hypot(*(b - a)), 1e-9)
            if abs(u @ h) > 0.5: continue                                   # (a stop line across the lane, not along it)
            m = (a + b) / 2
            if np.hypot(*(m - P[-1])) > 25: continue
            # (the lane's line, extended 10 m on, against the stop line extended 1.5 m each side)
            ext = np.vstack([P, P[-1] + h * 10])
            g = LineString(ext).intersection(LineString([a - u * 0.8, b + u * 0.8]))
            if g.is_empty: continue
            c = shapely.get_coordinates(g)[0]; s_line = LineString(ext).project(Point(c))
            L_ = LineString(P).length
            if best is None or abs(s_line - L_) < abs(best[0] - L_): best = (s_line, c)
        if best is None: st['lanes into a junction with no stop line to end at'] += 1; nostop.append([round(float(v), 1) for v in P[-1]]); continue
        s_line, c = best; G = LineString(np.vstack([P, P[-1] + h * 10])); L_ = LineString(P).length
        if s_line < 1: continue
        ss = np.r_[np.arange(0, s_line, STEP), s_line]; Q = shapely.get_coordinates(shapely.line_interpolate_point(G, ss))
        n['pts'] = Q; n['stop'] = True; st['lanes ending at a stop line'] += 1
        st['stop line: lane cut (m), sum'] += max(0.0, L_ - s_line); st['stop line: lane extended (m), sum'] += max(0.0, s_line - L_)
    # ---- links at real nodes: the chain ends' lanes to what leaves the node
    first_of = collections.defaultdict(list)
    for idx, n in enumerate(new):
        if n['sec'] == 0 and n['from_'] == base[n['base0']]['from']: first_of[n['base0']].append(idx)
    def heading_in(n): P = n['pts']; h = P[-1] - P[-2]; return h / max(np.hypot(*h), 1e-9)
    def heading_out(P): h = P[1] - P[0]; return h / max(np.hypot(*h), 1e-9)
    def angle(h0, h1): return math.degrees(math.atan2(h0[0] * h1[1] - h0[1] * h1[0], h0 @ h1))   # (+: to the right? see below)
    approaches = []
    for X, allinc in ends_at.items():
        byc = collections.defaultdict(list)
        for i in allinc: byc[new[i]['chain']].append(i)
        approaches += [(X, v) for v in byc.values()]
    for X, inc in approaches:
        # the lanes leaving X: per leaving lane of today's: its new lanes (right to left) or itself
        groups = []
        rev_of = set(base[new[i]['base1']]['rev'] for i in inc)
        for m in out.get(X, []):
            if m in rev_of: continue
            if m in retired:
                if m in first_of: groups.append(('new', first_of[m]))
            else: groups.append(('base', [m]))
        inc_r = sorted(inc, key=lambda i: new[i]['r'])            # (r: 0 the rightmost)
        nI = len(inc_r)
        for gi, (kind, mem) in enumerate(groups):
            if kind == 'new': P0 = new[mem[0]]['pts']
            else: P0 = np.array([[x, z] for x, _, z in base[mem[0]]['pts']])
            ho = heading_out(P0); hi = heading_in(new[inc_r[0]])
            # (the turn: + left, - right; x east, z south: the cross product of the headings is + for a right turn)
            cr = hi[0] * ho[1] - hi[1] * ho[0]; ang = -math.degrees(math.atan2(cr, hi @ ho))
            nO = len(mem)
            if abs(ang) > 150: continue                                    # (no U-turns)
            pairs = []
            if new[inc_r[0]]['to'] != X: continue
            if not new[inc_r[0]].get('jend'):                              # (not a junction: lane to lane, nearest)
                for r, i in enumerate(inc_r):
                    e = new[i]['pts'][-1]
                    o = min(range(nO), key=lambda k: np.hypot(*((new[mem[k]]['pts'][0] if kind == 'new' else P0[0]) - e)))
                    pairs.append((i, mem[o]))
            elif ang < -30: pairs.append((inc_r[0], mem[0]))                # (right: rightmost to rightmost)
            elif ang > 30: pairs.append((inc_r[-1], mem[-1]))               # (left: leftmost to leftmost)
            else:
                for r, i in enumerate(inc_r): pairs.append((i, mem[min(r, nO - 1)]))
                for k in range(nI, nO): pairs.append((inc_r[-1], mem[k]))
            for i, m in pairs: new[i]['nx'].append(dict(to=m if kind == 'new' else -(m + 1), ang=ang))
        for i in inc_r:
            if not new[i]['nx'] and groups:                                  # (a lane with no way on: the nearest way)
                st['lanes given the nearest way on (no lane rule fits)'] += 1
                kind, mem = groups[0]; new[i]['nx'].append(dict(to=mem[0] if kind == 'new' else -(mem[0] + 1)))
    # (the turns: a cubic from the lane's end along its heading to the next lane's start along its)
    nt = 0
    for n in new:
        for lk in n['nx']:
            if lk.get('turn', 0) is None: continue
            P = n['pts']; to = lk['to']
            Q = new[to]['pts'] if to >= 0 else np.array([[x, z] for x, _, z in base[-to - 1]['pts']])
            p0, p3 = P[-1], Q[0]; d = math.hypot(*(p3 - p0))
            if d < 0.3: lk['turn'] = None; continue
            h0 = heading_in(n); h1 = heading_out(Q)
            # (the two headings' lines meeting ahead of both ends: the quadratic through that corner, as a cubic; else
            # (nearly parallel: straight on, or a lane change) a cubic with handles a third of the way)
            den = h0[0] * -h1[1] - h0[1] * -h1[0]; corner = None
            if abs(den) > 0.17:
                v = p3 - p0; a_ = (v[0] * -h1[1] - v[1] * -h1[0]) / den; b_ = (h0[0] * v[1] - h0[1] * v[0]) / den
                if 0 < a_ < 1.5 * d and 0 < b_ < 1.5 * d: corner = p0 + h0 * a_
            if corner is not None: p1, p2 = p0 + (corner - p0) * 2 / 3, p3 + (corner - p3) * 2 / 3
            else: k = d / 3; p1, p2 = p0 + h0 * k, p3 - h1 * k
            m = max(4, int(math.ceil(d / 1.5)))
            t = np.linspace(0, 1, m + 1)[:, None]; C = (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3
            lk['turn'] = C; nt += 1
    st['turns baked'] = nt
    st['new lanes'] = len(new); st['synthetic nodes'] = len(nodes)
    st['lanes with no way on'] = sum(1 for n in new if not n['nx'])
    r2 = lambda A: np.round(np.asarray(A, float), 3).tolist()
    res = dict(set=SET, netKey=B['netKey'], retired=sorted(retired), chains=chains, starts={str(k): v for k, v in first_of.items()}, nodes={str(k): v for k, v in nodes.items()},
               lanes=[dict(from_=n['from_'], to=n['to'], base0=n['base0'], base1=n['base1'], stop=n['stop'], r=n['r'], sec=n['sec'], chain=n['chain'],
                           jstart=bool(n.get('jstart')), jend=bool(n.get('jend')), pts=r2(n['pts']),
                           nx=[dict(to=lk['to'], turn=None if lk.get('turn') is None else r2(lk['turn'])) for lk in n['nx']]) for n in new],
               stats=dict(st, s=round(time.time() - t0, 1)), nostop=nostop)
    json.dump(res, open(outdir / 'corridors.json', 'w'))
    print(json.dumps({k: (round(v, 1) if isinstance(v, float) else v) for k, v in res['stats'].items()}, indent=1))


if __name__ == '__main__':
    main()
