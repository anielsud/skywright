"""Per-unit data for the review tool, read from a SNAPSHOT of the citywide products (never the live files, which other runs
rewrite): ~/.cache/skywright-real/nyc/planimetric/city/review/snap/ (made by snapshot.py; override with REVIEW_SNAP).

    import data; D = data.Data()
    D.units()                 -> the queue's road units, in queue order
    D.extract('R0040')        -> the unit's window: lines (road pieces with their samples), shared nodes, crossings

A LINE is one road's consecutive samples inside the unit's window (a road that leaves and re-enters the window gives two).
Per sample: game x, z; station s along the road; OSM way id and distance along that way IN THE WAY'S OWN NODE ORDER (the
stable key answers use); what the scan measured (h, verdict, ground, deck layers); the census tag class and layer; the map
state from units.py; and whether it belongs to the unit (its unresolved samples).

Where the snapshot has units.py's review export (queue/review/: export_review), states, unit membership, run ends, flags for
readings of what is over the road, deck layer identities, road labels and today's game heights come from it; without it the
tool falls back to rebuilding states from queue/view/state.json and membership from bboxes (data.owner).
"""
import json, math, os, pickle, sys, functools
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
CITY = Path.home() / '.cache/skywright-real/nyc/planimetric/city'
SNAP = Path(os.environ.get('REVIEW_SNAP', CITY / 'review' / 'snap'))
sys.path.insert(0, str(HERE.parent / 'city')); sys.path.insert(0, str(HERE.parent / 'surface'))

STATES = ['out', 'ground', 'seen', 'eased', 'hidden', 'no-data', 'mixed', 'post-scan', 'resolved']   # (8: in a unit an approved default closed)
UNRES = (4, 5, 6, 7)
UNIT_STATES = (4, 5, 6, 7, 8)   # a unit's own samples (open or closed)
NEUTRAL = 1                      # an unknown state name in the map file: treated as plain ground (drawn quiet), with a warning
VERDICT = ['no-data', 'seen-ground', 'seen-deck', 'hidden']
TAGCLS = ['ground', 'deck', 'under', 'tunnel']
MARGIN = 60.0          # m around the unit's bbox
NODE_FIX = os.environ.get('REVIEW_NODE_FIX', '1') != '0'   # (Data._node_points: the road ends the network's sampling leaves out)
OBS_KEYS = ('verdict', 'h', 'src', 'jump', 'dem', 'g_c', 'g_b', 'd_top', 'd_low', 'dc_top', 'dc_low', 'over1', 'n_surf', 'hw', 'wi', 'L')


def _f(v, nd=2):
    v = float(v); return None if not math.isfinite(v) else round(v, nd)


class Data:
    def __init__(self, snap=SNAP):
        self.snap = Path(snap)
        S = np.load(self.snap / 'network/samples.npz')
        self.x, self.z, self.s, self.road, self.cls = (S['x'].astype(np.float64), S['z'].astype(np.float64), S['s'].astype(np.float64),
                                                      S['road'], S['cls'])
        O = np.load(self.snap / 'observed/observed.npz')
        self.O = {k: O[k] for k in OBS_KEYS}
        P = pickle.load(open(self.snap / 'network/levels.pkl', 'rb'))
        self.ways, self.roads = P['ways'], P['roads']
        self.crossings = P['crossings']
        self.wid = np.array([w['id'] for w in self.ways], np.int64)
        self.widx = {int(w): i for i, w in enumerate(self.wid)}
        # road -> [(way index, forward, start station on the road)]
        self.road_ways = []
        for seq in self.roads:
            off, out = 0.0, []
            for i, fwd in seq: out.append((i, bool(fwd), off)); off += self.ways[i]['len']
            self.road_ways.append(out)
        st = np.r_[0, np.flatnonzero(np.diff(self.road)) + 1]; self.rst = st; self.ren = np.r_[st[1:], len(self.road)]
        Q = json.load(open(self.snap / 'queue/queue.json'))
        self.Q = Q
        A = self.snap / 'queue/units_all.json'
        allu = json.load(open(A))['units'] if A.exists() else Q['units']   # (every unit: open ones in queue order, then closed)
        for u in allu: u.setdefault('status', 'open'); u.setdefault('area', 'baked')
        self.all = allu; self.U = {u['id']: u for u in allu}
        self.titles = {p['pattern']: p['title'] for p in Q['patterns']}
        V = self.snap / 'queue/view/queue.json'
        if V.exists():
            vq = json.load(open(V)); self.titles = {**vq.get('titles', {}), **self.titles}; self.rules = vq.get('rules', {})
        else: self.rules = {}
        self.sg = np.load(self.snap / 'observed/sample_group.npy')
        self.warnings = []
        self._export()
        self.added = np.zeros(len(self.x), np.int8); self.src_index = np.arange(len(self.x)); self.node_fix = dict(on=False)
        if NODE_FIX: self._node_points()
        if self.X is None: self._state_tree()
        self.cache = {}

    # ---------------------------------------------------------------- the road ends the network's sampling leaves out
    def _node_points(self):
        """Add a sample at every way end (an OSM node where a road ends, or where one of its ways meets the next) that has no
        sample of that road, so every road reaches its nodes in the drawing, the chart and the solve, and a node where two
        roads meet is a join on both, whichever road the scan sample there belongs to.

        Why (2026-12-14): city/levels.py samples each way at linspace(0, L) and drops the way's first sample in NODE order
        after the road's first way (it is the previous way's last). For a way the road runs against its node order that is
        the road-order END of the way, so its end node gets no sample: the road stops one step (up to ~10 m) short, e.g.
        R0869 Morris Avenue 5.8 m short of node 368460, where East 175th Street's last sample is (and the way's start gets a
        duplicate of the previous way's last sample). Fixed here in the loader, without touching the network products.

        Each added sample takes, in this order: a copy of the scan sample another road has at that node when that sample is
        a reading or a place's own (same node = same surface: its reading, state and place; code 1 in `added`); else, mid-road, the reading interpolated between the
        road's own two neighbours when both are readings (code 3) or a copy of the unmeasured neighbour (code 2); else, at a
        road end, a copy of the road's own last sample, without its reading if it had one (code 4: no reading is made up).
        Its own road's attributes (road, way, tag class, width, OSM layer) are its own. Sample indices then differ from
        network/samples.npz: src_index maps back (-1 for added samples). REVIEW_NODE_FIX=0 turns this off."""
        from scipy.spatial import cKDTree
        N = len(self.x); ins = {}
        for r, seq in enumerate(self.road_ways):
            a, b = int(self.rst[r]), int(self.ren[r]); S = self.s[a:b]
            for wj, fwd, off in seq:
                w = self.ways[wj]; L = w['len']; last = len(w['nidx']) - 1
                for sb, kk in ((off, 0 if fwd else last), (off + L, last if fwd else 0)):
                    j = int(np.searchsorted(S, sb))
                    if any(0 <= q < len(S) and abs(S[q] - sb) <= 0.3 for q in (j - 1, j)): continue
                    key = (r, round(sb, 1))
                    if key not in ins: ins[key] = (a + j, r, float(sb), wj, int(w['nidx'][kk]), float(w['x'][kk]), float(w['z'][kk]))
        ins = sorted(ins.values(), key=lambda t: (t[0], t[1]))
        if not ins: self.node_fix = dict(on=True, added=0); return
        n_end = sum(1 for t in ins if t[0] in (int(self.rst[t[1]]), int(self.ren[t[1]])))
        T = cKDTree(np.c_[self.x, self.z]); O = self.O; X = self.X
        meas = lambda g: O['verdict'][g] in (1, 2) and np.isfinite(O['h'][g])
        unit = (lambda g: int(X['unit'][g])) if X is not None else (lambda g: -1)
        spec, codes = [], []
        for pos, r, sb, wj, nid, nx, nz in ins:
            a, b = int(self.rst[r]), int(self.ren[r])
            own = pos - 1 if pos - 1 >= a else pos
            # (only a sample that says something about the surface there: a reading, or a place's own sample; another road's
            # eased or plain unmeasured sample would cut this road's hidden run in two, e.g. R0603 Laurel Hill Boulevard)
            cand = [g for g in T.query_ball_point([nx, nz], 0.5) if int(self.road[g]) != r and (meas(g) or unit(g) >= 0)]
            if cand:
                g = min(cand, key=lambda q: (math.hypot(self.x[q] - nx, self.z[q] - nz), q)); spec.append(('copy', g, own)); codes.append(1); continue
            if a <= pos - 1 and pos < b:      # mid-road: both neighbours on this road
                p, q = pos - 1, pos; t = (sb - self.s[p]) / max(self.s[q] - self.s[p], 1e-6)
                if meas(p) and meas(q): spec.append(('interp', p, q, t, own)); codes.append(3); continue
                um = [g for g in (p, q) if not meas(g)]
                g = max(um, key=lambda g: (unit(g) >= 0, -abs(self.s[g] - sb))); spec.append(('copy', g, own)); codes.append(2); continue
            g = own
            if meas(g): spec.append(('noread', g, own)); codes.append(4)
            else: spec.append(('copy', g, own)); codes.append(2)

        def val(arr, sp):
            if sp[0] == 'interp':
                _, p, q, t, _o = sp; v0, v1 = arr[p], arr[q]
                if arr.dtype.kind == 'f' and np.isfinite(v0) and np.isfinite(v1): return v0 + t * (v1 - v0)
                return v0 if t < 0.5 else v1
            return arr[sp[1]]
        pos = np.array([t[0] for t in ins]); m = len(ins)
        def grow(arr, vals): return np.insert(arr, pos, np.asarray(vals, dtype=arr.dtype))
        OWN = ('hw', 'L')                                   # (the road's own attributes, from its own neighbour)
        NOREAD = dict(verdict=0, h=np.nan, src=0, jump=False)
        for k in list(O):
            if k == 'wi': vals = [t[3] for t in ins]
            elif k in OWN: vals = [O[k][sp[-1]] for sp in spec]
            else: vals = [NOREAD[k] if sp[0] == 'noread' and k in NOREAD else val(O[k], sp) for sp in spec]
            O[k] = grow(O[k], vals)
        if X is not None:
            for k in list(X):
                vals = [(0 if k == 'over' else np.nan) if sp[0] == 'noread' and k in ('over', 'h_over') else val(X[k], sp) for sp in spec]
                X[k] = grow(X[k], vals)
        self.sg = grow(self.sg, [val(self.sg, sp) for sp in spec])
        self.cls = grow(self.cls, [self.cls[sp[-1]] for sp in spec])
        self.x = grow(self.x, [t[5] for t in ins]); self.z = grow(self.z, [t[6] for t in ins]); self.s = grow(self.s, [t[2] for t in ins])
        self.road = grow(self.road, [t[1] for t in ins])
        self.added = np.insert(np.zeros(N, np.int8), pos, np.asarray(codes, np.int8))
        self.src_index = np.insert(np.arange(N), pos, np.full(m, -1))
        new_of = np.arange(N) + np.searchsorted(pos, np.arange(N), side='right')     # old sample index -> new
        st = np.r_[0, np.flatnonzero(np.diff(self.road)) + 1]; self.rst = st; self.ren = np.r_[st[1:], len(self.road)]
        if X is not None:
            # units.py's membership, rebuilt from the per-sample place array (it equals the pieces exactly: checked
            # 2026-12-14), so an added sample belongs to the place of the sample it copies; run ends follow the new indices
            un = X['unit']; brk = np.flatnonzero((np.diff(un) != 0) | (np.diff(self.road) != 0)) + 1
            pcs = {}
            for a_, e_ in zip(np.r_[0, brk], np.r_[brk, len(un)] - 1):
                if un[a_] >= 0: pcs.setdefault(self.unit_ids[int(un[a_])], []).append([int(a_), int(e_)])
            for u, U in self.XU.items():
                U['pieces'] = pcs.get(u, [])
                for R in U.get('runs', []):
                    for k in ('i0', 'i1', 'ia', 'ib'):
                        if R.get(k) is not None: R[k] = int(new_of[R[k]])
        c = np.asarray(codes)
        self.node_fix = dict(on=True, added=m, road_ends=n_end, copied_from_node=int((c == 1).sum()), copied_neighbour=int((c == 2).sum()), interpolated=int((c == 3).sum()),
                             end_no_reading=int((c == 4).sum()))
        print(f'node points: {m} way ends without a sample of their road added ({self.node_fix})', flush=True)

    # ---------------------------------------------------------------- units.py's review export (queue/review/)
    def _export(self):
        R = self.snap / 'queue/review'; self.X = None
        if not (R / 'samples.npz').exists(): return
        S = np.load(R / 'samples.npz')
        names = [str(q) for q in S['state_names']]
        st = S['state'].astype(np.int16); lut = np.array([STATES.index(n) if n in STATES else -1 for n in names], np.int16)
        bad = sorted({names[k] for k in range(len(names)) if lut[k] < 0})
        if bad: self.warnings.append(f'unknown states in the export, drawn as ground: {bad}'); print('WARNING', self.warnings[-1], flush=True)
        mapped = lut[np.clip(st, 0, len(lut) - 1)]; mapped[(st < 0) | (st >= len(lut)) | (mapped < 0)] = NEUTRAL
        self.X = dict(state=mapped.astype(np.int8), unit=S['unit'], over=S['over'], top_way=S['top_way'], top_kind=S['top_kind'],
                      low_way=S['low_way'], low_kind=S['low_kind'], game_h=S['game_h'], game_d=S['game_d'],
                      h_over=S['h_over'] if 'h_over' in S.files else np.full(len(st), np.nan, np.float32))
        self.unit_ids = [str(q) for q in S['unit_ids']]; self.unit_ix = {u: k for k, u in enumerate(self.unit_ids)}
        J = json.load(open(R / 'units.json')); self.XU = J['units']; self.game_src = J.get('game')
        self.labels = json.load(open(R / 'roads.json'))
        self.xcross = json.load(open(R / 'crossings.json'))

    # ---------------------------------------------------------------- map state per sample (units.py's, from its map file)
    def _state_tree(self):
        from scipy.spatial import cKDTree
        S = json.load(open(self.snap / 'queue/view/state.json'))
        xy, lab = [], []
        for name, lines in S.items():
            if name not in STATES:   # (never crash on a state this tool does not know: drawn as ground, warned once)
                self.warnings.append(f'unknown state {name!r} in queue/view/state.json: drawn as ground'); print('WARNING', self.warnings[-1], flush=True)
            k = STATES.index(name) if name in STATES else NEUTRAL
            for l in lines:
                a = np.asarray(l, np.float64).reshape(-1, 2); xy.append(a); lab.append(np.full(len(a), k, np.int8))
        self.st_xy = np.concatenate(xy); self.st_lab = np.concatenate(lab); self.st_tree = cKDTree(self.st_xy)

    def states(self, ii):
        """units.py's state for samples ii. The map file stores each state's polylines at 1 m with one sample of the
        neighbouring state joined on at each end, so a sample can match two labels; the one consistent with its verdict wins
        (measured: ground/seen/mixed/post-scan; not measured: eased/hidden/no-data/post-scan). No match: ground (1).
        With the review export: its per-sample state array."""
        if self.X is not None: return self.X['state'][ii].copy()
        v = self.O['verdict'][ii]; out = np.ones(len(ii), np.int8)
        hits = self.st_tree.query_ball_point(np.c_[self.x[ii], self.z[ii]], 1.0)
        meas_ok = {1, 2, 6, 7}; un_ok = {3, 4, 5, 7}
        for k, hs in enumerate(hits):
            if not hs: continue
            labs = set(self.st_lab[hs].tolist()); ok = meas_ok if v[k] in (1, 2) else un_ok
            good = [q for q in labs if q in ok]
            if 8 in labs: out[k] = 8
            elif 7 in labs: out[k] = 7
            elif good: out[k] = max(good)          # (mixed over seen; hidden over eased: the stricter label)
            else: out[k] = (2 if self.cls[ii[k]] > 0 else 1) if v[k] in (1, 2) else max(labs)
        return out

    # ---------------------------------------------------------------- unit membership (units.py keeps it in memory only)
    @functools.lru_cache(maxsize=8192)
    def pieces(self, r):
        """maximal runs of unresolved samples along road r: [(first, last sample index)]"""
        a, b = int(self.rst[r]), int(self.ren[r]); st = self.states(np.arange(a, b)); un = np.isin(st, UNIT_STATES)
        out, k = [], 0
        while k < len(un):
            if not un[k]: k += 1; continue
            j = k
            while j + 1 < len(un) and un[j + 1]: j += 1
            out.append((a + k, a + j)); k = j + 1
        return tuple(out)

    def owner(self, r, a, e):
        """the one unit that owns piece a..e of road r: among the units listing the road, the one whose bbox (+3 m) holds most
        of the piece's samples, ties to the smallest bbox. Every piece has one owner, so no sample is in two units."""
        if not hasattr(self, '_by_road'):
            self._by_road = {}
            for u in self.all:
                for q in u.get('roads', []): self._by_road.setdefault(q, []).append(u)
        best = None
        for u in self._by_road.get(r, []):
            b = u['bbox']; xs, zs = self.x[a:e + 1], self.z[a:e + 1]
            inside = float(np.mean((xs >= b[0] - 3) & (xs <= b[2] + 3) & (zs >= b[1] - 3) & (zs <= b[3] + 3)))
            if inside == 0: continue
            area = (b[2] - b[0] + 6) * (b[3] - b[1] + 6)
            if best is None or (inside, -area) > best[0]: best = ((inside, -area), u['id'])
        return best[1] if best else None

    # ---------------------------------------------------------------- queue
    def units(self, pattern=None, road_only=True):
        out = []
        for u in self.all:
            if road_only and u['pattern'].startswith('ground'): continue
            if pattern and u['pattern'] != pattern: continue
            out.append(u)
        return out

    def unit_for_way(self, wid):
        """the units holding samples of OSM way wid (open first, then closed), for #w= deep links that survive id churn"""
        wid = int(wid)
        if not hasattr(self, '_ufw'): self._ufw = {}
        if wid not in self._ufw: self._ufw[wid] = self._unit_for_way(wid)
        return self._ufw[wid]

    def _unit_for_way(self, wid):
        if self.X is not None and wid in self.widx:
            k = self.widx[wid]; ii = np.flatnonzero(self.O['wi'] == k); us = self.X['unit'][ii]; us = us[us >= 0]
            ids = [self.unit_ids[q] for q in np.unique(us)]
        else: ids = [u['id'] for u in self.all if wid in (u.get('ways') or [])]
        return sorted(ids, key=lambda u: (self.U[u]['status'] != 'open', self.U[u].get('queue_pos') or 1e9, u))

    # ---------------------------------------------------------------- per-way geometry
    @functools.lru_cache(maxsize=4096)
    def way_cum(self, wi):
        w = self.ways[wi]; x, z = np.asarray(w['x'], float), np.asarray(w['z'], float)
        c = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(z)))]
        if c[-1] > 0: c *= w['len'] / c[-1]
        return c

    def way_point(self, wid, d):
        """game x, z of the point d m along OSM way wid (node order)"""
        wi = self.widx[int(wid)]; w = self.ways[wi]; c = self.way_cum(wi)
        return float(np.interp(d, c, w['x'])), float(np.interp(d, c, w['z']))

    def way_dist(self, wid, x, z):
        """distance along way wid (node order) of the point on it nearest (x, z), and that distance off it"""
        wi = self.widx[int(wid)]; w = self.ways[wi]; c = self.way_cum(wi)
        X, Z = np.asarray(w['x'], float), np.asarray(w['z'], float)
        ax, az, bx, bz = X[:-1], Z[:-1], X[1:], Z[1:]; dx, dz = bx - ax, bz - az; L2 = np.maximum(dx * dx + dz * dz, 1e-9)
        t = np.clip(((x - ax) * dx + (z - az) * dz) / L2, 0, 1); px, pz = ax + t * dx, az + t * dz
        d2 = (px - x) ** 2 + (pz - z) ** 2; k = int(np.argmin(d2))
        return float(c[k] + t[k] * (c[k + 1] - c[k])), float(math.sqrt(d2[k]))

    def ll(self, x, z):
        from common import game2ll
        lon, lat = game2ll(x, z); return round(float(lat), 6), round(float(lon), 6)

    # ---------------------------------------------------------------- the unit's window
    def extract(self, uid):
        """the unit's window (its box + MARGIN)"""
        return self.extract_group((uid,))

    def extract_group(self, uids, extra=()):
        """the window of several units solved as one system (solve_unit.group_of): the union of their windows; `unit` marks
        every member's own samples and `owner` names the member that owns each (None elsewhere). One unit: its own window.
        extra: more boxes (x0, z0, x1, z1) the window must hold (a take-over or a match reaching past the windows)"""
        uids = tuple(sorted(set(uids))); extra = tuple(tuple(b) for b in extra)
        key = (uids[0] if len(uids) == 1 else uids) if not extra else (uids, extra)
        if key in self.cache: return self.cache[key]
        M = MARGIN; boxes = []
        x, z = self.x, self.z; m = np.zeros(len(x), bool)
        for u in uids:
            b = self.U[u]['bbox']; bx = (b[0] - M, b[1] - M, b[2] + M, b[3] + M); boxes.append(bx)
            m |= (x >= bx[0]) & (x <= bx[2]) & (z >= bx[1]) & (z <= bx[3])
        for bx in extra:
            boxes.append(bx); m |= (x >= bx[0]) & (x <= bx[2]) & (z >= bx[1]) & (z <= bx[3])
        box = (min(q[0] for q in boxes), min(q[1] for q in boxes), max(q[2] for q in boxes), max(q[3] for q in boxes))
        uid = uids[0]
        ii = np.flatnonzero(m)
        if not len(ii): raise KeyError(f'{uids}: no samples in the window')
        st = self.states(ii)
        state = np.zeros(len(x), np.int8); state[ii] = st
        # the units' own samples: units.py's membership (export), else the unresolved pieces on its roads this unit owns (owner())
        inu = np.zeros(len(x), bool); own = {}
        for uid in uids:
            U = self.U[uid]
            if self.X is not None and uid in self.XU:
                for a, e in self.XU[uid]['pieces']: inu[a:e + 1] = True; own.update((g, uid) for g in range(a, e + 1))
            else:
                for r in U['roads']:
                    for a, e in self.pieces(r):
                        if self.owner(r, a, e) == uid: inu[a:e + 1] = True; own.update((g, uid) for g in range(a, e + 1))
        uid = uids[0]
        # lines: consecutive window samples of one road
        brk = np.flatnonzero((np.diff(ii) != 1) | (self.road[ii[1:]] != self.road[ii[:-1]])) + 1
        lines = []
        O = self.O
        for seg in np.split(ii, brk):
            if len(seg) < 2: continue
            r = int(self.road[seg[0]])
            # extend one sample either side (so a line reaches the window edge), same road
            a, e = seg[0], seg[-1]
            if a - 1 >= self.rst[r]: a -= 1
            if e + 1 < self.ren[r]: e += 1
            seg = np.arange(a, e + 1)
            wi = O['wi'][seg]
            wd = np.empty(len(seg))
            for k, i in enumerate(seg):
                for (wj, fwd, off) in self.road_ways[r]:
                    if wj == wi[k]:
                        L = self.ways[wj]['len']; d = self.s[i] - off; wd[k] = d if fwd else L - d; break
            names = [self.ways[w]['name'] or ' / '.join(self.ways[w]['refs'] or []) for w in wi]
            hwy = self.ways[wi[len(wi) // 2]]['cls']
            lab = self.labels[r]['label'] if self.X is not None else None
            Xs = self.X
            def col(a_, nd=2): return [_f(q, nd) for q in a_]
            ln = dict(id=f'{r}:{int(seg[0])}', road=r, name=max(set(names), key=names.count) or (lab or ''), hwy=hwy,
                      i0=int(seg[0]), n=len(seg),
                      x=col(x[seg], 2), z=col(z[seg], 2), s=col(self.s[seg], 2),
                      way=[int(self.wid[w]) for w in wi], wd=col(wd, 2),
                      h=col(O['h'][seg]), verdict=[int(q) for q in O['verdict'][seg]], src=[int(q) for q in O['src'][seg]],
                      jump=[bool(q) for q in O['jump'][seg]],
                      dem=col(O['dem'][seg]), g=col(np.where(np.isfinite(O['g_c'][seg]), O['g_c'][seg], O['g_b'][seg])),
                      deck_top=col(np.where(np.isfinite(O['dc_top'][seg]), O['dc_top'][seg], O['d_top'][seg])),
                      deck_low=col(np.where(np.isfinite(O['dc_low'][seg]), O['dc_low'][seg], O['d_low'][seg])),
                      over1=[int(q) for q in O['over1'][seg]],
                      hw=col(O['hw'][seg], 1), tag=[int(q) for q in self.cls[seg]], L=[int(q) for q in O['L'][seg]],
                      state=[int(q) for q in state[seg]], unit=[bool(q) for q in inu[seg]],
                      over=[int(q) for q in Xs['over'][seg]] if Xs is not None else [0] * len(seg),
                      # (the reading a rule upstream dropped as what is over the road: over bit 1 observed.py over_road(), bit 8
                      # over_end() at a hidden stretch's end; the sample is hidden, the reading is drawn struck through)
                      dropped=col(np.where((Xs['over'][seg].astype(np.int32) & 505) > 0, Xs['h_over'][seg], np.nan)) if Xs is not None else [None] * len(seg),   # (bits 1, 8, end_fixes() 16-128 and over_node() 256)
                      game=col(np.where(Xs['game_d'][seg] <= 8, Xs['game_h'][seg], np.nan)) if Xs is not None else [None] * len(seg),
                      top_way=[int(q) for q in Xs['top_way'][seg]] if Xs is not None else [0] * len(seg),
                      top_kind=[int(q) for q in Xs['top_kind'][seg]] if Xs is not None else [0] * len(seg),
                      low_way=[int(q) for q in Xs['low_way'][seg]] if Xs is not None else [0] * len(seg),
                      low_kind=[int(q) for q in Xs['low_kind'][seg]] if Xs is not None else [0] * len(seg),
                      label=lab or '',
                      added=[int(q) for q in self.added[seg]])   # (Data._node_points: 0 a scan sample, else a sample added at a way end)
            ln['owner'] = [own.get(int(g)) for g in seg]
            ln['in_unit'] = any(ln['unit'])
            # OSM nodes this line passes: (global node id, station on the road)
            nodes = []
            s0, s1 = self.s[seg[0]], self.s[seg[-1]]
            for (wj, fwd, off) in self.road_ways[r]:
                L = self.ways[wj]['len']
                if off > s1 + 1 or off + L < s0 - 1: continue
                c = self.way_cum(wj); nid = np.asarray(self.ways[wj]['nidx'])
                for k in range(len(nid)):
                    sr = off + (c[k] if fwd else L - c[k])
                    if s0 - 0.01 <= sr <= s1 + 0.01: nodes.append((int(nid[k]), round(float(sr), 2), int(self.wid[wj]), round(float(c[k]), 2)))
            ln['nodes'] = nodes
            ln['wmap'] = {int(self.wid[wj]): [round(off, 3), fwd, round(self.ways[wj]['len'], 3)] for (wj, fwd, off) in self.road_ways[r]
                          if not (off > s1 + 1 or off + self.ways[wj]['len'] < s0 - 1)}
            lines.append(ln)
        # shared OSM nodes between lines (junctions and side joins: same node = same surface)
        at = {}
        for li, ln in enumerate(lines):
            seen = set()
            for nid, sr, w, d in ln['nodes']:
                if nid in seen: continue       # (a node between two ways of one road is listed by both)
                seen.add(nid); at.setdefault(nid, []).append((li, sr))
        joins = [dict(node=n, at=[[li, sr] for li, sr in v]) for n, v in at.items() if len({li for li, _ in v}) > 1]
        # crossings (no shared node: one road over the other) inside the window
        wins = {w for ln in lines for w in ln['way']}
        cr = []
        for c in self.crossings:
            if not any(bx[0] <= c['x'] <= bx[2] and bx[1] <= c['z'] <= bx[3] for bx in boxes): continue
            if c['a'] in wins and c['b'] in wins:
                cr.append(dict(a=int(c['a']), b=int(c['b']), x=round(float(c['x']), 2), z=round(float(c['z']), 2), over=int(c['over']) if c.get('over') is not None else None, flag=c.get('flag')))
        xr = [dict(q, uid=u) for u in uids for q in ((self.XU.get(u) or {}).get('runs', []) if self.X is not None else [])]
        out = dict(_D=self, uid=uid, uids=list(uids), box=[round(q, 1) for q in box], boxes=[[round(q, 1) for q in bx] for bx in boxes], lines=lines, joins=joins, crossings=cr,
                   xruns=xr)
        self.cache[key] = out
        if len(self.cache) > 400: self.cache.pop(next(iter(self.cache)))
        return out

    def wd_at(self, g):
        """OSM way id and distance along it (node order) of sample g"""
        r = int(self.road[g]); wi = int(self.O['wi'][g])
        for (wj, fwd, off) in self.road_ways[r]:
            if wj == wi:
                L = self.ways[wj]['len']; d = self.s[g] - off; return int(self.wid[wj]), float(d if fwd else L - d)
        return int(self.wid[wi]), 0.0

    # ---------------------------------------------------------------- evidence for the page
    def points(self, uid, cap=180000):
        """the scan's points in the window, thinned for display: float32 x, y, z then uint8 class (1 unclassified, 2 ground,
        17 deck)"""
        import city
        b = self.extract(uid)['box']; P = city.points(tuple(b))
        n = len(P['x'])
        if n > cap:
            rng = np.random.default_rng(7); keep = np.sort(rng.choice(n, cap, replace=False))
            P = {k: v[keep] for k, v in P.items()}
        return P

    def ground(self, uid, maxn=240):
        """checked ground (ground/checked in the snapshot) over the window, block-averaged to at most maxn cells a side"""
        b = self.extract(uid)['box']; RES, NT = 1.25, 1600
        i0, j0 = math.floor(b[0] / RES), math.floor(b[1] / RES); i1, j1 = math.ceil(b[2] / RES), math.ceil(b[3] / RES)
        h = np.full((j1 - j0, i1 - i0), np.nan, np.float32)
        for ti in range(math.floor(b[0] / 2000), math.floor(b[2] / 2000) + 1):
            for tj in range(math.floor(b[1] / 2000), math.floor(b[3] / 2000) + 1):
                p = self.snap / 'ground/checked' / f't_{ti}_{tj}.npz'
                if not p.exists(): continue
                a = np.load(p)['h']; gi0, gj0 = ti * NT, tj * NT
                si0, sj0 = max(i0, gi0), max(j0, gj0); si1, sj1 = min(i1, gi0 + NT), min(j1, gj0 + NT)
                if si0 >= si1 or sj0 >= sj1: continue
                t = a[sj0 - gj0:sj1 - gj0, si0 - gi0:si1 - gi0]
                h[sj0 - j0:sj1 - j0, si0 - i0:si1 - i0] = np.where(t == -32768, np.nan, t.astype(np.float32) / 100)
        f = max(1, math.ceil(max(h.shape) / maxn)); nz, nx = h.shape[0] // f, h.shape[1] // f
        hb = h[:nz * f, :nx * f].reshape(nz, f, nx, f)
        with np.errstate(all='ignore'): g = np.nanmean(hb, axis=(1, 3))
        return dict(x0=i0 * RES, z0=j0 * RES, cell=RES * f, nx=nx, nz=nz, h=[None if not np.isfinite(v) else round(float(v), 2) for v in g.ravel()])

    def ground_at(self, xs, zs):
        """checked ground at points (bilinear on the 1.25 m grid; NaN where none)"""
        xs = np.asarray(xs, float); zs = np.asarray(zs, float); out = np.full(len(xs), np.nan)
        if not len(xs): return out
        RES, NT = 1.25, 1600
        for k in range(len(xs)):
            c, r = xs[k] / RES - 0.5, zs[k] / RES - 0.5; c0, r0 = math.floor(c), math.floor(r); fc, fr = c - c0, r - r0
            vals = []
            for dj in (0, 1):
                for di in (0, 1):
                    gi, gj = c0 + di, r0 + dj; t = self._gtile(gi // NT, gj // NT)
                    vals.append(np.nan if t is None or t[gj % NT, gi % NT] == -32768 else t[gj % NT, gi % NT] / 100.0)
            out[k] = vals[0] * (1 - fc) * (1 - fr) + vals[1] * fc * (1 - fr) + vals[2] * (1 - fc) * fr + vals[3] * fc * fr
        return out

    @functools.lru_cache(maxsize=16)
    def _gtile(self, ti, tj):
        p = self.snap / 'ground/checked' / f't_{ti}_{tj}.npz'
        return np.load(p)['h'] if p.exists() else None

    def outlines(self, uid):
        """city outlines in the window (planimetric roadbed, medians, transportation structures): game-frame rings, 0.1 m"""
        import city
        b = tuple(self.extract(uid)['box']); out = {}
        for name in ('roadbed', 'median', 'transport_struct'):
            rings = []
            for f in city.layer(name, b):
                for kind, rs in f['geom']:
                    for r in rs[:1] if kind == 'poly' else rs:
                        a = np.asarray(r)
                        if len(a) < 2: continue
                        if a[:, 0].max() < b[0] or a[:, 0].min() > b[2] or a[:, 1].max() < b[1] or a[:, 1].min() > b[3]: continue
                        rings.append([round(float(q), 1) for q in a.ravel()])
            out[name] = rings
        return out
