"""Solve a work unit's hidden runs from what the scan measured plus the answers that touch it, TOGETHER WITH the units it
touches (its group): places that meet with no trusted reading between them are one system, so they agree where they meet.

    import data, solve_unit; D = data.Data()
    R = solve_unit.solve(D, 'R0040', answers)      # answers: the list from answers.json (any; only those touching apply)
    solve_unit.group_of(D, 'R0340', answers)       # ('R0340', 'R0501'): the places solved together with R0340

GROUPS (group_of)
  Two units TOUCH where one's run reaches the other's along a road, or at an OSM node inside one's run (the road there
  carries the other's run), passing only readings the solve sets aside (released readings; readings units.py flags as what
  is over the road, unless "use flagged readings" is on). A trusted reading between them keeps them apart. The group is the
  closure of that relation; it depends on the release answers and the toggle, never on pins. Most units are alone.
  A take-over (release / follow answers: frees) or a match also puts the places it involves in one group (tied_units).

TAKE-OVERS AND MATCHES
  free_map: every sample a take-over frees has one owner, the same on every page (a place's own sample stays its own; the
  rest go to the nearest place along the road, else at a node, else the HOME place whose window holds them), so any stretch
  of any road can be taken over and is solved between the trusted readings either side. match_map: each sample of a match's
  stretch (road A) pairs with the nearest point of road B within MATCH_NEAR m; the solve ties each pair (SIG_MATCH).

METHOD (per group; nothing outside the members' windows is read)
  The system: every line (road piece) with the members' samples (their unresolved samples plus the measured samples their
  answers claim). Roles per sample: the units' own ('free'; 'dem' / 'surface' / 'rule' targets; 'meas' for mixed samples the
  mixed default holds), and up to K_SOFT trusted readings either side ('meas', or 'handover': today's game height where a run
  leaves the rebuild).
  PIECES: a maximal stretch of the units' own samples on a line plus its own copies of the trusted readings either side. Two
  pieces meet only at an OSM node where both roads are the units' own there (one unknown for the node: same node = same
  surface). A node at a trusted reading is a data row to that reading; it never joins two pieces. So the system falls apart
  into independent parts bounded by trusted readings, each solved on its own (_solve_parts).
  Least squares per part with these rows:
    curvature  (grade after - grade before) / SIG_CURV at every interior node of a piece: minimum curvature, i.e. a discrete
               smoothing spline. Between fixed points it is the natural cubic spline (constant grade change); past the last
               fixed point it continues the grade it arrives with ("eases on from its measured end").
    data       (h - target) / sigma: trusted readings SIG_MEAS (3 cm; within the pipeline's 10 cm tolerance); "use the DEM
               here" and "the road's own surface is the deck / the ground" samples SIG_MEAS to that surface; pins SIG_PIN
               (hard); a node where another road is measured, SIG_MEAS to that height ("eased from its join").
  Measured samples keep their measured heights in the output; only the units' samples take solved heights.
  Clearance is never a target: it is measured afterwards and reported (GAP_MIN, and an answer's own min_gap_m).

LOCALITY: a change (a pin, a release, any answer) moves only the part it is in: the stretch of unresolved road it reaches
without crossing a trusted reading, across every place in it. Nothing in another part or another group moves, bit for bit.
Pins and accepted answers' heights are held (they do not move), but the curve through them is smooth, so a change on one side
of a pin still bends the other side up to the next trusted reading. test_locality.py checks both.
"""
import json, math
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve

K_SOFT = 4             # measured samples either side of a run held (softly) in the system
SIG_MEAS = 0.03        # m: measured samples (and DEM / surface targets) are held to about this
SIG_PIN = 0.0005       # m: pins are hard
SIG_CURV = 0.01        # grade change per node that costs as much as SIG_MEAS of misfit (tuned: measured ends kept within ~7 cm on plain units)
SIG_FLOAT = 1000.0     # m: a pull to the ground only so a run with nothing fixed is solvable (flagged)
GRADE_MAX = 0.08       # warning above
GAP_MIN = 4.3          # m, surface to surface: warning below (briefed value; the GWB answer asks 5.2)
OVER_MIN = 2.0         # m: a scan deck layer at least this far above the road counts as "over it"
OPEN_HOLD = 30.0       # m: an open-ended run holds its arriving grade this far, then is left unsolved (needs a pin)
HUMP = 0.3             # m: an unpinned run rising above / dipping below both its ends by more (net/check.py profile_humps_m)
JOIN_SUSPECT = 3.0     # m: a join whose height differs this much from the road's own nearest measurement is flagged
JOIN_PIN = 15.0        # m: a pin this close to a shared node overrides the other road's measured height there (owner decides)
NEAR = 6.0             # m: a road this close in plan counts as over / under (level answers)


def _stretch_hit(st, way, wd):
    return st['way'] == way and min(st['from_m'], st['to_m']) - 0.5 <= wd <= max(st['from_m'], st['to_m']) + 0.5


def station(ln, way, at_m):
    """road station on line ln of the point at_m along OSM way `way` (node order); None if the line does not carry it"""
    m = ln['wmap'].get(str(way)) or ln['wmap'].get(way)
    if m is None: return None
    off, fwd, L = m; s = off + (at_m if fwd else L - at_m)
    return s if ln['s'][0] - 0.5 <= s <= ln['s'][-1] + 0.5 else None


def _adjacent(ln):
    """unit samples plus the measured samples no other unit owns that join them (what this unit's answers may claim)"""
    n = ln['n']; m = list(ln['unit'])
    for rng in (range(n), range(n - 1, -1, -1)):
        prev = False
        for k in rng:
            if ln['unit'][k]: prev = True
            elif prev and ln['state'][k] in (1, 2, 3): m[k] = True
            else: prev = False
    return m


NODE_AT = 0.5          # m: a pin this close to an OSM node of its way is AT that node (shared-node rule)
NODE_NEAR = 3.0        # m: a released sample this close to a node is at it (samples are ~5 m apart)


def own_nodes(lines):
    """OSM nodes inside one of this unit's runs (on any of its lines): {node id: [(line index, station)]}. A node two units
    share is in both units' sets, so a pin or a release at it is seen by both."""
    out = {}
    for li, ln in enumerate(lines):
        if not ln['in_unit']: continue
        rs = runs_of(ln)
        for nid, sr, w, d in ln.get('nodes', ()):
            if any(r['s0'] - 0.5 <= sr <= r['s1'] + 0.5 for r in rs): out.setdefault(nid, []).append((li, sr))
    return out


def pin_node(lines, p):
    """the OSM node a pin sits at (within NODE_AT m along its way), or None"""
    for ln in lines:
        for nid, sr, w, d in ln.get('nodes', ()):
            if w == p['way'] and abs(d - p['at_m']) <= NODE_AT: return nid
    return None


def frees(a):
    """answers that TAKE OVER their stretches ("Set this stretch myself", "Follow the deck / the ground here"): every sample on
    them, whatever its state (a reading or none, ground, out of scope, closed by a default, deferred, another place's), is
    solved as the owner's: it is free like a hidden sample (the follow answers then give it their target), takes pins, and
    the fixed ends move out to the next readings still trusted"""
    return a['kind'] == 'release' or a['kind'] == 'use-dem' or (a['kind'] == 'level' and (a.get('level') or {}).get('surface') in ('deck', 'ground'))


def touches(E, a):
    """does answer a touch this unit's unresolved samples (or the measured samples joined to them that it may claim)? A pin
    or a release at an OSM node inside one of this unit's runs touches it too (units that share a node both see it). A
    take-over (frees) or a match touches the units its samples belong to (free_map / match_map: one owner per sample)."""
    if frees(a) or a['kind'] == 'match':
        D = E['_D']; ms = set(E['uids'])
        inv = free_map(D, [a])['involved'] if frees(a) else match_map(D, [a])['involved']
        if any(ms & s for s in inv): return True
        if a['kind'] in ('release', 'match'): return False     # (a follow answer also claims as before where it frees nothing)
    for ln in E['lines']:
        if not ln['in_unit']: continue
        adj = _adjacent(ln) if a['kind'] in CLAIM_KINDS else ln['unit']
        for k in range(ln['n']):
            if not adj[k]: continue
            for st in a.get('stretches', []):
                if _stretch_hit(st, ln['way'][k], ln['wd'][k]): return True
        for p in a.get('pins', []):
            s = station(ln, p['way'], p['at_m'])
            if s is None: continue
            for run in runs_of(ln):
                if run['s0'] - 0.5 <= s <= run['s1'] + 0.5: return True
    if a.get('pins'):
        on = own_nodes(E['lines'])
        if on and any(pin_node(E['lines'], p) in on for p in a['pins']): return True
    return False


def runs_of(ln):
    """this unit's runs on a line: maximal consecutive unit samples (of one owner, when several units are solved together),
    with the span to the samples either side"""
    out, k, n = [], 0, ln['n']; ow = ln.get('owner')
    while k < n:
        if not ln['unit'][k]: k += 1; continue
        a = k
        while k + 1 < n and ln['unit'][k + 1] and (ow is None or ow[k + 1] == ow[a]): k += 1
        s0 = ln['s'][a - 1] if a > 0 else ln['s'][a]; s1 = ln['s'][k + 1] if k + 1 < n else ln['s'][k]
        out.append(dict(a=a, b=k, s0=s0, s1=s1)); k += 1
    return out


ONE_DECK = 3.0         # m: two scan deck layers this close are one structure (deck surface and its girders): gap to the top


def cover_layers(ln, k, hk):
    """scan deck surfaces over the road at sample k (at least OVER_MIN above hk): the top layer, and the lower one only when
    it is a separate deck (more than ONE_DECK under the top); gaps are surface to surface"""
    t, l = ln['deck_top'][k], ln['deck_low'][k]
    out = [q for q in (t,) if q is not None and q - hk >= OVER_MIN]
    if l is not None and l - hk >= OVER_MIN and (t is None or t - l > ONE_DECK): out.append(l)
    return out


CFG = dict(use_over=False)   # set per solve (serve.py solves under one lock)


def _measured(ln, k):
    """a measurement this unit may lean on: seen by the scan, not post-scan, not another unit's mixed or closed sample, and
    (unless the readings toggle is on) not flagged by units.py as a reading of what is over the road (over: a deck over an
    under / tunnel way, the street over a bored tunnel, water under a bridge)"""
    st = ln['state'][k]
    if ln['verdict'][k] not in (1, 2) or ln['h'][k] is None or st == 7: return False
    if ln.get('rel') and ln['rel'][k]: return False          # (the owner released it: not this road's reading)
    if st in (6, 8) and not ln['unit'][k]: return False
    if not CFG['use_over'] and ln.get('over') and ln['over'][k]: return False
    return True


RULE_DEM = ('under_long', 'under_grade')       # closed by default 4 / 6: the DEM through the stretch
RULE_LINE = ('tunnel_portals', 'stacked')       # closed by default 5 / 8: straight between the measured ends (units.py's runs)


# ==================================================================== places solved together (groups)
# Two places TOUCH where one's unresolved road reaches the other's with no trusted reading between: along a road (its run
# ends where the other's starts, or only readings an answer or a rule sets aside lie between), or at an OSM node inside one's
# run where the other road carries the other's run (again through set-aside readings only). Touching places are solved as
# ONE system (solve_group), so they agree at the meeting point and an answer in one moves the other as far as the next
# trusted reading. The relation depends on the release answers (a release can free the readings between two places) and on
# the "use flagged readings" toggle, never on pins.

_NB = {}          # (uid, use_over, release key) -> units uid's runs reach
_GROUPS = {}      # (use_over, release key) -> {uid: members}


def _rels_key(rels):
    return json.dumps(sorted(json.dumps([a['kind'], a.get('stretches', []), a.get('match')], sort_keys=True) for a in rels))


def _walk_ok(D, g, rels, use_over):
    """sample g is a reading the solve sets aside (a take-over, whatever the sample's state, or a reading units.py flags as
    what is over the road: ground / seen / eased): an unresolved stretch passes through it"""
    if rels and g in free_set(D, rels): return True
    if int(D.X['state'][g]) not in (1, 2, 3): return False
    return not use_over and bool(D.X['over'][g])


# ==================================================================== take-overs and matches: one owner per sample, globally
# A take-over (frees) can lie anywhere on any road. Its samples are owned like this, the same on every page: a place's own
# sample stays that place's; the other samples of a taken segment (consecutive samples of one road) go to the nearest place
# sample in it or just beyond either end along the road; else to a place whose run is at an OSM node the segment touches;
# else (a stretch on its own) to its HOME: the place whose window holds the segment, nearest by centre. Every place a
# segment holds, adjoins or meets at a node is INVOLVED with it: they are solved as one group.
MATCH_NEAR = 15.0      # m: a sample of road A pairs with the nearest point of road B this close in plan (a match answer)
SIG_MATCH = 0.005      # m: a match ties the pair this hard (soft: pins 0.5 mm win, trusted readings 3 cm follow it)
_WAYS, _FREE, _MATCH = {}, {}, {}


def _unit_at(D, g):
    """the road place that owns sample g, or None"""
    q = int(D.X['unit'][g])
    if q < 0: return None
    u = D.unit_ids[q]
    return u if u in D.U and not D.U[u]['pattern'].startswith('ground') else None


def way_samples(D, wid):
    """global sample indices of OSM way wid (ascending) and their distance along the way (node order)"""
    wid = int(wid)
    if wid in _WAYS: return _WAYS[wid]
    if wid not in D.widx: r = (np.zeros(0, np.int64), np.zeros(0))
    else:
        if not hasattr(D, '_wi_order'): D._wi_order = np.argsort(D.O['wi'], kind='stable'); D._wi_sorted = D.O['wi'][D._wi_order]
        wi = D.widx[wid]; a, b = np.searchsorted(D._wi_sorted, [wi, wi + 1]); g = np.sort(D._wi_order[a:b])
        r = (g, np.array([D.wd_at(int(q))[1] for q in g]))
    _WAYS[wid] = r
    return r


def stretch_samples(D, a):
    """the global sample indices on answer a's stretches"""
    out = set()
    for st in a.get('stretches', []):
        g, wd = way_samples(D, st['way']); lo, hi = min(st['from_m'], st['to_m']) - 0.5, max(st['from_m'], st['to_m']) + 0.5
        out.update(int(q) for q in g[(wd >= lo) & (wd <= hi)])
    return out


def free_samples(D, a):
    """the global samples a take-over frees: all of a release's (or a use-dem's) stretch; a follow-the-surface answer frees
    only the samples where the scan has that surface (elsewhere it claims as before: CLAIM_KINDS, so a stretch with no deck
    reading keeps its readings and the page says so)"""
    gs = stretch_samples(D, a)
    if a['kind'] != 'level': return gs
    O = D.O; sf = a['level']['surface']
    if sf == 'deck': ok = lambda g: O['verdict'][g] == 2 and np.isfinite(O['h'][g]) or any(np.isfinite(O[q][g]) for q in ('dc_top', 'd_top', 'dc_low', 'd_low'))
    else: ok = lambda g: np.isfinite(O['g_c'][g]) or np.isfinite(O['g_b'][g]) or (O['verdict'][g] == 1 and np.isfinite(O['h'][g]))
    return {g for g in gs if ok(g)}


_FS = {}
def free_set(D, rels):
    """the union of free_samples over the take-overs among rels (cached)"""
    fr = [a for a in rels if frees(a)]; key = _rels_key(fr)
    if key not in _FS:
        _FS[key] = set().union(*[free_samples(D, a) for a in fr]) if fr else set()
        if len(_FS) > 64: _FS.pop(next(iter(_FS)))
    return _FS[key]


def _node_index(D):
    if not hasattr(D, '_nodes'):
        nd = {}
        for wi, w in enumerate(D.ways):
            for k, n in enumerate(np.asarray(w['nidx']).tolist()): nd.setdefault(n, []).append((wi, k))
        D._nodes = nd
    return D._nodes


def _node_units(D, seg):
    """the places with a sample within NODE_NEAR m of an OSM node that the segment (samples of one road) passes, on another
    road there"""
    r = int(D.road[seg[0]]); s0, s1 = D.s[seg[0]] - NODE_NEAR, D.s[seg[-1]] + NODE_NEAR; nd = _node_index(D); out = set()
    mine = {wj for wj, fwd, off in D.road_ways[r]}
    for wj, fwd, off in D.road_ways[r]:
        L = D.ways[wj]['len']
        if off > s1 or off + L < s0: continue
        c = D.way_cum(wj)
        for k, n in enumerate(np.asarray(D.ways[wj]['nidx']).tolist()):
            sr = off + (c[k] if fwd else L - c[k])
            if not (s0 <= sr <= s1): continue
            for wi2, k2 in nd.get(n, ()):
                if wi2 in mine: continue
                g2, wd2 = way_samples(D, int(D.wid[wi2])); d = D.way_cum(wi2)[k2]
                for q in g2[np.abs(wd2 - d) <= NODE_NEAR]:
                    u = _unit_at(D, int(q))
                    if u: out.add(u)
    return out


def _home(D, seg):
    """the place a take-over on its own belongs to: the one whose window (box + MARGIN) holds the segment, nearest by centre
    (else the nearest by centre)"""
    if not hasattr(D, '_ubox'):
        us = [u['id'] for u in D.units()]; D._ubox = (us, np.array([D.U[u]['bbox'] for u in us], float))
    import data
    us, B = D._ubox; xs, zs = D.x[seg], D.z[seg]; M = data.MARGIN
    inside = (B[:, 0] - M <= xs.min()) & (B[:, 2] + M >= xs.max()) & (B[:, 1] - M <= zs.min()) & (B[:, 3] + M >= zs.max())
    d = np.hypot((B[:, 0] + B[:, 2]) / 2 - xs.mean(), (B[:, 1] + B[:, 3]) / 2 - zs.mean()) + np.where(inside, 0, 1e9)
    return us[int(np.argmin(d))]


def free_map(D, answers):
    """the take-overs among answers, owned: {owner: {g: place}, involved: [set of places per segment], samples: set}"""
    fr = [a for a in answers if frees(a)]; key = _rels_key(fr)
    if key in _FREE: return _FREE[key]
    gs = sorted(free_set(D, fr))
    owner, involved = {}, []
    segs = np.split(np.asarray(gs, np.int64), np.flatnonzero((np.diff(gs) != 1) | (D.road[gs[1:]] != D.road[gs[:-1]])) + 1) if gs else []
    for seg in segs:
        r = int(D.road[seg[0]]); anchors = []
        for g in seg.tolist():
            u = _unit_at(D, g)
            if u: owner[g] = u; anchors.append((g, u))
        for g in (int(seg[0]) - 1, int(seg[-1]) + 1):
            if D.rst[r] <= g < D.ren[r] and _unit_at(D, g): anchors.append((g, _unit_at(D, g)))
        nu = _node_units(D, seg)
        rest = [g for g in seg.tolist() if g not in owner]
        if anchors:
            for g in rest: owner[g] = min(anchors, key=lambda t: (abs(t[0] - g), t[1]))[1]
        elif nu:
            for g in rest: owner[g] = sorted(nu)[0]
        else:
            h = _home(D, seg)
            for g in rest: owner[g] = h
        involved.append({owner[int(g)] for g in seg} | {u for _, u in anchors} | nu)
    out = dict(owner=owner, involved=involved, samples=set(gs))
    _FREE[key] = out
    if len(_FREE) > 64: _FREE.pop(next(iter(_FREE)))
    return out


def match_pairs(D, a):
    """a match answer's pairs: each sample gA of its stretch (road A) with the nearest point of road B (a['match']['ways'])
    within MATCH_NEAR m in plan: [(gA, gB0, gB1, t, distance)], the point gB0 + t (gB1 - gB0)"""
    from scipy.spatial import cKDTree
    A = sorted(stretch_samples(D, a)); ws = [int(w) for w in (a.get('match') or {}).get('ways', [])]
    B = sorted(set().union(*[set(way_samples(D, w)[0].tolist()) for w in ws]) - set(A)) if ws else []
    if not A or not B: return []
    B = np.asarray(B); T = cKDTree(np.c_[D.x[B], D.z[B]]); out = []
    for g in A:
        px, pz = D.x[g], D.z[g]; _, i = T.query([px, pz]); b = int(B[i]); r = int(D.road[b]); best = None
        for q0, q1 in ((b - 1, b), (b, b + 1)):
            if not (D.rst[r] <= q0 and q1 < D.ren[r]): continue
            ax, az, bx, bz = D.x[q0], D.z[q0], D.x[q1], D.z[q1]; dx, dz = bx - ax, bz - az
            t = float(np.clip(((px - ax) * dx + (pz - az) * dz) / max(dx * dx + dz * dz, 1e-9), 0, 1))
            d = math.hypot(ax + t * dx - px, az + t * dz - pz)
            if best is None or d < best[4]: best = (int(g), int(q0), int(q1), t, d)
        if best is None: best = (int(g), b, b, 0.0, math.hypot(D.x[b] - px, D.z[b] - pz))
        if best[4] <= MATCH_NEAR: out.append(best)
    return out


def match_map(D, answers, fm=None):
    """the matches among answers: {pairs: {answer id: pairs}, involved: [set of places per match], samples: set}. A pair's
    places are those owning its samples (a place's own, or a take-over's owner)."""
    ms = [a for a in answers if a['kind'] == 'match']; fm = fm or free_map(D, answers)
    key = (json.dumps([a['id'] for a in ms]), _rels_key(ms), _rels_key([a for a in answers if frees(a)]))   # (ids too: the result is by answer id)
    if key in _MATCH: return _MATCH[key]
    pairs, involved, samples, by = {}, [], set(), {}
    for a in ms:
        P = match_pairs(D, a); pairs[a['id']] = P; s = set(); sa = set()
        for gA, g0, g1, t, d in P:
            sa.update((gA, g0, g1))
            for g in (gA, g0, g1):
                u = _unit_at(D, g) or fm['owner'].get(g)
                if u: s.add(u)
        involved.append(s); samples |= sa; by[a['id']] = (s, sa)
    out = dict(pairs=pairs, involved=involved, samples=samples, by=by)
    _MATCH[key] = out
    if len(_MATCH) > 64: _MATCH.pop(next(iter(_MATCH)))
    return out


def tied_units(D, answers):
    """{place: places it is solved with because of a take-over or a match}"""
    fm = free_map(D, answers); out = {}
    for s in fm['involved'] + match_map(D, answers, fm)['involved']:
        for u in s: out.setdefault(u, set()).update(s - {u})
    return out


def takeover_units_in(D, uid, answers):
    """places owning take-over or match samples inside uid's window (they are solved and drawn on uid's page too)"""
    fm = free_map(D, answers); mm = match_map(D, answers, fm); out = set()
    if not fm['samples'] and not mm['samples']: return out
    gs = set()
    for ln in D.extract(uid)['lines']: gs.update(range(ln['i0'], ln['i0'] + ln['n']))
    out.update(fm['owner'][g] for g in gs & set(fm['owner']))
    for s, sa in mm['by'].values():
        if sa & gs: out.update(s)
    out.discard(uid)
    return out


def _walk(D, g, step, uid, rels, use_over, limit=400):
    """from sample g along its road (step +-1) through set-aside readings: the first other unit reached, else None"""
    r = int(D.road[g]); lo, hi = int(D.rst[r]), int(D.ren[r]); un = D.X['unit']
    for _ in range(limit):
        if not (lo <= g < hi): return None
        u = int(un[g])
        if u >= 0:
            name = D.unit_ids[u]
            return None if name == uid or name not in D.U or D.U[name]['pattern'].startswith('ground') else name
        if not _walk_ok(D, g, rels, use_over): return None
        g += step
    return None


def _win_rels(D, uid, rels):
    ws = {w for ln in D.extract(uid)['lines'] for w in ln['wmap']}
    return [a for a in rels if any(st['way'] in ws for st in a.get('stretches', []))]


def reach(D, uid, rels=(), use_over=False):
    """the units uid's runs reach (along a road or at a node inside a run) with no trusted reading between"""
    rels = _win_rels(D, uid, rels); key = (uid, bool(use_over), _rels_key(rels))
    if key in _NB: return _NB[key]
    E = D.extract(uid); out = set(); L2 = []
    for ln in E['lines']:
        if not ln['in_unit']: L2.append(ln); continue
        n = ln['n']; u = list(ln['unit'])
        ok = [not ln['unit'][k] and _walk_ok(D, ln['i0'] + k, rels, use_over) for k in range(n)]
        for rng in (range(n), range(n - 1, -1, -1)):
            prev = False
            for k in rng:
                if ln['unit'][k]: prev = True
                elif ok[k] and prev: u[k] = True
                else: prev = False
        L2.append(dict(ln, unit=u, owner=None))
        for run in runs_of(ln):
            for g, step in ((ln['i0'] + run['a'] - 1, -1), (ln['i0'] + run['b'] + 1, 1)):
                if 0 <= g < len(D.road) and int(D.road[g]) == ln['road']:
                    v = _walk(D, g, step, uid, rels, use_over)
                    if v: out.add(v)
    on = own_nodes(L2)
    for j in E['joins']:
        if j['node'] not in on: continue
        for li, sr in j['at']:
            ln = E['lines'][li]; S = ln['s']; n = ln['n']
            k_hi = next((k for k in range(n) if S[k] >= sr - 0.3), None)
            k_lo = next((k for k in range(n - 1, -1, -1) if S[k] <= sr + 0.3), None)
            for k, step in ((k_lo, -1), (k_hi, 1)):
                if k is None: continue
                v = _walk(D, ln['i0'] + k, step, uid, rels, use_over)
                if v: out.add(v)
    _NB[key] = out
    return out


def window_units(D, uid):
    """the road units with samples in uid's window"""
    out = set()
    for ln in D.extract(uid)['lines']:
        us = D.X['unit'][ln['i0']:ln['i0'] + ln['n']]
        for q in np.unique(us[us >= 0]):
            u = D.unit_ids[int(q)]
            if u != uid and u in D.U and not D.U[u]['pattern'].startswith('ground'): out.add(u)
    return out


def touching(D, uid, rels=(), use_over=False):
    """the units uid touches (symmetric: uid reaches them or they reach uid)"""
    out = set(reach(D, uid, rels, use_over))
    for X in window_units(D, uid):
        if uid in reach(D, X, rels, use_over): out.add(X)
    return out


def group_of(D, uid, answers=(), use_over=False):
    """the places solved together with uid (uid included), sorted: the closure of `touching` (take-overs from the answers)
    and of the places a take-over or a match involves together (tied_units)"""
    if D.X is None: return (uid,)
    rels = [a for a in answers if frees(a)]; ms = [a for a in answers if a['kind'] == 'match']
    G = _GROUPS.setdefault((bool(use_over), _rels_key(rels), _rels_key(ms)), {})
    if uid in G: return G[uid]
    tied = tied_units(D, answers) if rels or ms else {}
    seen, todo = {uid}, [uid]
    while todo:
        X = todo.pop()
        for Y in touching(D, X, rels, use_over) | tied.get(X, set()):
            if Y not in seen: seen.add(Y); todo.append(Y)
    m = tuple(sorted(seen))
    for X in m: G[X] = m
    if len(_GROUPS) > 16: _GROUPS.pop(next(iter(_GROUPS)))
    return m


# ==================================================================== the solve
def solve(D, uid, answers, use_over=False):
    """uid's result: its group (group_of) solved as one system, laid onto uid's own window. use_over: lean on readings
    units.py flags as what is over the road (off by default: they are excluded and the samples join the unit's own run)"""
    members = group_of(D, uid, answers, use_over)
    return project(D, [solve_group(D, members, answers, use_over)], uid)


from collections import OrderedDict
_GCACHE = OrderedDict()   # solve_group results: (members, use_over, the answers that touch them) -> result (never mutated)
CORE = ('free', 'dem', 'surface', 'rule')      # roles of the samples the solve moves
SOFT = ('meas', 'handover')                     # roles of the trusted readings that hold them (walls between pieces)


def solve_group(D, members, answers, use_over=False):
    """solve the places `members` as one system (see the module doc). Cached on the answers that touch them."""
    CFG['use_over'] = bool(use_over)
    members = tuple(sorted(set(members)))
    # take-overs first (free_map: one owner per sample, globally): the samples they free that belong to these places become
    # their own, so a pin on a taken stretch touches them; matches (match_map) tie samples of two roads
    mset = set(members); fm = free_map(D, answers); mm = match_map(D, answers, fm)
    fown = {g: u for g, u in fm['owner'].items() if u in mset}
    frs = [a for a in answers if frees(a) and any(fm['owner'].get(g) in mset for g in free_samples(D, a))]
    mts = [a for a in answers if a['kind'] == 'match' and mm['by'][a['id']][0] & mset]
    E = D.extract_group(members)
    need = set(fown) | {g for a in mts for g in mm['by'][a['id']][1]}
    if need:   # (a take-over or a match reaching past the places' windows: the window grows to hold it)
        have = set()
        for ln in E['lines']: have.update(range(ln['i0'], ln['i0'] + ln['n']))
        miss = np.asarray(sorted(need - have), np.int64)
        if len(miss):
            import data as _data; M = _data.MARGIN
            E = D.extract_group(members, extra=((round(float(D.x[miss].min()) - M, 1), round(float(D.z[miss].min()) - M, 1), round(float(D.x[miss].max()) + M, 1), round(float(D.z[miss].max()) + M, 1)),))
    E2 = dict(E, lines=_own(E['lines'], frs, E['joins'], fown, free_set(D, frs))) if frs else E
    mine = [a for a in answers if any(a is q for q in frs) or any(a is q for q in mts) or (a['kind'] not in ('release', 'match') and touches(E2, a))]
    ck = (members, CFG['use_over'], json.dumps(mine, sort_keys=True, default=str))
    if ck in _GCACHE: _GCACHE.move_to_end(ck); return _GCACHE[ck]
    lines = _own(E['lines'], mine, E['joins'], fown, free_set(D, mine))
    reo = {u: [] for u in members}
    for a in mine:
        if a['kind'] != 'reopen': continue
        for ln in lines:
            for k in range(ln['n']):
                o = ln['owner'][k]
                if ln['unit'][k] and o in reo and a['id'] not in reo[o] and any(_stretch_hit(st, ln['way'][k], ln['wd'][k]) for st in a['stretches']): reo[o].append(a['id'])
    rule_of = {u: (D.U[u]['pattern'] if D.U[u].get('status') == 'closed' and not reo[u] else None) for u in members}
    # ---------------------------------------------------------------- roles per sample
    # role: 'free' | 'meas' (soft, measured) | 'dem' | 'surface' | 'rule' | 'handover' | 'deferred' | None (not in the system)
    roles, targets = {}, {}; handover = []; follow = {}
    for li, ln in enumerate(lines):
        if not ln['in_unit']: continue
        n = ln['n']; role = [None] * n; tgt = [None] * n; ow = ln['owner']
        gdem = None; rel = ln.get('rel') or [False] * n; base = None
        for k in range(n):
            if not ln['unit'][k]: continue
            role[k] = 'free'
            for a in mine:
                for st in a.get('stretches', []):
                    if not _stretch_hit(st, ln['way'][k], ln['wd'][k]): continue
                    if a['kind'] == 'defer-to-game':
                        if not rel[k]: role[k] = 'deferred'     # (a stretch the owner took over is solved, not deferred)
                    elif a['kind'] == 'use-dem':
                        if gdem is None: gdem = D.ground_at(ln['x'], ln['z'])
                        v = gdem[k] if np.isfinite(gdem[k]) else (ln['dem'][k] if ln['dem'][k] is not None else None)
                        follow.setdefault(a['id'], [0, 0, ow[k]])[1] += 1
                        if v is not None: role[k], tgt[k] = 'dem', float(v); follow[a['id']][0] += 1
                    elif a['kind'] == 'level' and (a.get('level') or {}).get('surface') in ('deck', 'ground'):
                        sf = a['level']['surface']
                        if sf == 'ground':
                            v = ln['g'][k]
                            if v is None and ln['verdict'][k] == 1: v = ln['h'][k]
                        else:   # the scan's deck surface: of the road's own deck reading and the deck layers there, the one
                                # nearest the straight line between the trusted readings either side (stacked decks)
                            if base is None: base = _base_line(ln)
                            cand = [q for q in ((ln['h'][k] if ln['verdict'][k] == 2 else None), ln['deck_top'][k], ln['deck_low'][k]) if q is not None]
                            v = min(cand, key=lambda q: abs(q - base[k])) if cand and base[k] is not None else (cand[0] if cand else None)
                        follow.setdefault(a['id'], [0, 0, ow[k]])[1] += 1
                        if v is not None: role[k], tgt[k] = 'surface', float(v); follow[a['id']][0] += 1
        # a unit an approved default closed (and the owner has not reopened): the default's own profile, as soft targets
        for k in range(n):
            if role[k] == 'free' and not rel[k] and rule_of.get(ow[k]) in RULE_DEM and ln['dem'][k] is not None: role[k], tgt[k] = 'rule', float(ln['dem'][k])
        for R in E.get('xruns', []):
            if rule_of.get(R.get('uid')) not in RULE_LINE: continue
            if R['road'] != ln['road'] or R['sa'] is None or R['sb'] is None or R['ha'] is None or R['hb'] is None: continue
            for k in range(n):
                if role[k] == 'free' and not rel[k] and ow[k] == R['uid'] and R['sa'] - 0.01 <= ln['s'][k] <= R['sb'] + 0.01:
                    role[k], tgt[k] = 'rule', R['ha'] + (ln['s'][k] - R['sa']) / max(R['sb'] - R['sa'], 1.0) * (R['hb'] - R['ha'])
        # the mixed default (default 2) where no answer picked a surface: samples within 1 m of the straight line between the
        # measured ends either side stay measured (also the profile of a mixed unit that default closed: state 8)
        rel = ln.get('rel') or [False] * n
        mixed_state = lambda q: not rel[q] and (ln['state'][q] == 6 or (ln['state'][q] == 8 and ow[q] in reo and D.U[ow[q]]['pattern'] == 'mixed' and not reo[ow[q]]))
        k = 0
        while k < n:
            if not (role[k] == 'free' and mixed_state(k) and ln['verdict'][k] in (1, 2)): k += 1; continue
            a = k
            while k + 1 < n and role[k + 1] == 'free' and mixed_state(k + 1): k += 1
            ia = next((j for j in range(a - 1, -1, -1) if _measured(ln, j) and not ln['unit'][j]), None)
            ib = next((j for j in range(k + 1, n) if _measured(ln, j) and not ln['unit'][j]), None)
            if ia is not None and ib is not None:
                g = (ln['h'][ib] - ln['h'][ia]) / max(ln['s'][ib] - ln['s'][ia], 1.0)
                for j in range(a, k + 1):
                    if ln['h'][j] is not None and abs(ln['h'][j] - (ln['h'][ia] + (ln['s'][j] - ln['s'][ia]) * g)) <= 1.0:
                        role[j], tgt[j] = 'meas', float(ln['h'][j])
            k += 1
        # soft measured neighbours
        for k in range(n):
            if role[k] not in CORE: continue
            for d in (-1, 1):
                j = k + d; c = 0
                while 0 <= j < n and c < K_SOFT:
                    if role[j] is not None: break
                    if not _measured(ln, j): break
                    role[j], tgt[j] = 'meas', float(ln['h'][j]); j += d; c += 1
        # the hand-over: a run that ends where the road leaves the scope (state out, e.g. a tunnel on into New Jersey) and has
        # no measurement there is tied to today's game height at the first sample beyond it (units.py's game match)
        game = ln.get('game') or [None] * n
        for k in range(n):
            if role[k] is not None or ln['state'][k] != 0 or _measured(ln, k) or game[k] is None: continue
            js = [j for j in (k - 1, k + 1) if 0 <= j < n and ln['unit'][j] and role[j] in CORE]
            if js:
                role[k], tgt[k] = 'handover', float(game[k])
                handover.append(dict(line=ln['id'], name=ln['name'] or ln['hwy'], s=ln['s'][k], h=round(float(game[k]), 2), uid=ow[js[0]]))
        roles[li], targets[li] = role, tgt

    # ---------------------------------------------------------------- pieces: the moved samples between trusted readings
    # A PIECE is a maximal stretch of the units' own samples on one line plus up to K_SOFT trusted readings either side
    # (its own copies). Pieces meet only through ties at shared OSM nodes where both roads are unresolved; at a trusted
    # reading they do not meet (a node at one is a data row to that reading). So the system falls apart into independent
    # parts bounded by trusted readings, and each part is solved on its own: a change cannot move anything past them.
    pieces = []
    for li, role in roles.items():
        ln = lines[li]; n = ln['n']; k = 0; U_ = ln['unit']
        inner = lambda q: U_[q] and role[q] not in (None, 'deferred')        # the units' own samples in the system
        wall = lambda q: role[q] in SOFT and not U_[q]                       # a trusted reading (not the units')
        while k < n:
            if not inner(k): k += 1; continue
            a = k
            while k + 1 < n and inner(k + 1): k += 1
            b = k; lo, hi = a, b
            while lo - 1 >= 0 and wall(lo - 1) and a - lo < K_SOFT: lo -= 1
            while hi + 1 < n and wall(hi + 1) and hi - b < K_SOFT: hi += 1
            S = ln['s']
            pieces.append(dict(li=li, a=a, b=b, lo=lo, hi=hi, s0=S[a - 1] if a > 0 else S[a], s1=S[b + 1] if b + 1 < n else S[b],
                               x0=S[lo - 1] if lo > 0 else -1e18, x1=S[hi + 1] if hi + 1 < n else 1e18))
            k += 1
    by_line = {}
    for pi, P in enumerate(pieces): by_line.setdefault(P['li'], []).append(pi)

    def piece_at(li, s):
        return [pi for pi in by_line.get(li, ()) if pieces[pi]['s0'] - 0.5 <= s <= pieces[pi]['s1'] + 0.5]

    def trusted_at(li, s):
        """the trusted height at station s of line li (a soft reading of the system, else a measurement), or None"""
        ln = lines[li]; S = ln['s']; role = roles.get(li)
        if s < S[0] - 0.5 or s > S[-1] + 0.5: return None
        def tv(q):
            if role is not None and role[q] in SOFT and not ln['unit'][q]: return targets[li][q]
            if role is not None and role[q] is not None: return None
            return float(ln['h'][q]) if _measured(ln, q) and not ln['unit'][q] else None
        if ln['n'] == 1: return tv(0) if abs(S[0] - s) < 0.3 else None
        k = int(np.clip(np.searchsorted(S, s), 1, ln['n'] - 1)); a, b = k - 1, k
        q = a if abs(S[a] - s) <= abs(S[b] - s) else b
        if abs(S[q] - s) < 0.3: return tv(q)
        va, vb = tv(a), tv(b)
        if va is None or vb is None: return None
        f = (s - S[a]) / max(S[b] - S[a], 1e-6); return float(va + f * (vb - va))

    V = []                      # variable list: (piece, station)
    chains = {}                 # piece -> [chain], a chain a list of (station, var) in station order
    node_of = {}                # (piece, k) -> var for samples
    pins_used, pins_ignored = [], []
    rows = []                   # (coeffs dict var->c, rhs, kind)

    def newvar(pi, s): V.append((pi, s)); return len(V) - 1

    extra = {pi: [] for pi in range(len(pieces))}   # pi -> [(station, kind, payload)]
    onodes = own_nodes(lines)
    for a in mine:
        for p in a.get('pins', []):
            placed = False
            for li in by_line:
                s = station(lines[li], p['way'], p['at_m'])
                if s is None: continue
                for pi in piece_at(li, s): extra[pi].append((s, 'pin', dict(pin=p, answer=a['id']))); placed = True
                if placed: break
            if not placed and onodes:   # a pin on another road AT a node inside one of these units' runs: seen here too
                nid = pin_node(lines, p)
                for li, s in onodes.get(nid, ()):
                    ps = piece_at(li, s)
                    for pi in ps: extra[pi].append((s, 'pin', dict(pin=p, answer=a['id'])))
                    if ps: placed = True; break
            (pins_used if placed else pins_ignored).append(dict(answer=a['id'], **p))
    def piece_soft_at(li, s):
        """the pieces whose trusted ends (their own copies) cover station s of line li"""
        out = []
        for pi in by_line.get(li, ()):
            P = pieces[pi]; S = lines[li]['s']
            if P['x0'] + 0.01 < s < P['x1'] - 0.01 and any(abs(S[k] - s) <= 5.5 for k in range(P['lo'], P['hi'] + 1)): out.append(pi)
        return out
    # joins: per shared node, the units' roads there (tied: one height), the trusted readings there (data rows), the rest.
    # A node at a trusted reading of a road in the system (its soft end) pulls that piece only, to the readings of roads
    # outside the system there (as before); it never ties two pieces, so pieces stay apart at trusted readings.
    join_rows = []
    for j in E['joins']:
        core, softs, trust, other = [], [], [], []
        for li, sr in j['at']:
            t = trusted_at(li, sr)
            ps = piece_at(li, sr) if t is None else []
            if ps: core.append((ps[0], li, sr)); continue
            sp_ = piece_soft_at(li, sr)
            for pi in sp_[:1]: softs.append((pi, li, sr))
            if t is not None: trust.append((li, sr, t, bool(sp_) or li in roles))
            elif not sp_: other.append((li, sr))
        if not core and not softs: continue
        for pi, li, sr in core + softs: extra[pi].append((sr, 'join', dict(node=j['node'])))
        join_rows.append((j['node'], core, softs, trust, other))

    pin_vars = []               # (var, pin payload, line) for every pin placed
    for pi, P in enumerate(pieces):
        li = P['li']; ln = lines[li]; role = roles[li]; S = ln['s']; items = []
        ks_all = range(P['lo'], P['hi'] + 1)
        for k in ks_all: items.append((S[k], 'sample', k))
        for s, kind, pl in extra[pi]:
            ks = [k for k in ks_all if abs(S[k] - s) < 0.3]
            if ks: items.append((S[ks[0]], kind + '@sample', (ks[0], pl)))
            elif P['x0'] + 0.01 < s < P['x1'] - 0.01 and any(abs(S[k] - s) <= 5.5 for k in ks_all): items.append((s, kind, pl))
        items.sort(key=lambda t: (t[0], t[1] != 'sample'))
        cur = []
        for s, kind, pl in items:
            if kind.endswith('@sample'):
                k, p = pl; _attach(rows, node_of[(pi, k)], kind, p, ln, s)
                if kind.startswith('pin'): pin_vars.append((node_of[(pi, k)], p, li))
                continue
            if kind == 'sample':
                var = newvar(pi, s); node_of[(pi, pl)] = var
                r = role[pl]
                if r in ('meas', 'dem', 'surface', 'rule', 'handover'): rows.append(({var: 1.0 / SIG_MEAS}, targets[li][pl] / SIG_MEAS, r))
            else:
                var = newvar(pi, s); _attach(rows, var, kind, pl, ln, s)
                if kind == 'pin': pin_vars.append((var, pl, li))
            cur.append((s, var))
        chains[pi] = [cur] if cur else []

    def var_at(pi, s):
        best = None
        for c in chains.get(pi, []):
            for ss, v in c:
                if abs(ss - s) < 0.31 and (best is None or abs(ss - s) < best[0]): best = (abs(ss - s), v)
        return None if best is None else best[1]
    open_into = []; join_log = []; overridden = []; suspect = []; ties = []
    for node, core, softs, trust, other in join_rows:
        if core:
            vs = list(dict.fromkeys(v for v in (var_at(pi, sr) for pi, li, sr in core) if v is not None))
            ties += [(vs[0], v) for v in vs[1:]]   # (same OSM node = same surface: one height, exactly)
            groups_ = [(vs, core, trust)]
        else:   # only trusted ends of pieces here: each pulled on its own by the readings of the roads outside the system
            groups_ = [([v for v in [var_at(pi, sr)] if v is not None], [(pi, li, sr)], [q for q in trust if not q[3]]) for pi, li, sr in softs]
        for vs, ours, tr in groups_:
            pinned = any(abs(sr - ps) <= JOIN_PIN for pi, li, sr in ours for ps, kind, pl in extra[pi] if kind == 'pin')
            for li2, sr2, h2, _ in tr:
                if pinned: overridden.append(dict(node=node, line=lines[li2]['id'], road=lines[li2]['name'] or lines[li2]['hwy'])); continue
                if not vs: continue
                rows.append(({vs[0]: 1 / SIG_MEAS}, h2 / SIG_MEAS, 'join')); join_log.append(dict(node=node, line=lines[li2]['id'], h=round(h2, 2), vars=vs))
                # a join that pulls far from this road's own nearest measurement is suspect (the other road's reading may be a
                # deck over it): reported, not dropped; a pin within JOIN_PIN m overrides it
                pi0, li0, sr0 = ours[0]; ln0 = lines[li0]
                near = [(abs(ln0['s'][k] - sr0), ln0['h'][k]) for k in range(ln0['n']) if _measured(ln0, k) and not ln0['unit'][k] and abs(ln0['s'][k] - sr0) <= 40]
                if near and abs(min(near)[1] - h2) > JOIN_SUSPECT:
                    ko = min(range(ln0['n']), key=lambda k: abs(ln0['s'][k] - sr0) if ln0['unit'][k] else 1e18)
                    suspect.append(dict(node=node, road=lines[li2]['name'] or lines[li2]['hwy'], h=round(h2, 2), own=round(min(near)[1], 2), line=ln0['id'], s=sr0, uid=ln0['owner'][ko]))
            if core:
                for li2, sr2 in other:
                    if pinned: overridden.append(dict(node=node, line=lines[li2]['id'], road=lines[li2]['name'] or lines[li2]['hwy']))
                    elif vs: open_into.append(dict(node=node, road=lines[li2]['name'] or lines[li2]['hwy'], line=lines[li2]['id']))
    # matches: each pair (a sample of road A, the nearest point of road B) is held to one height (SIG_MATCH, soft). A trusted
    # side is a constant, so the other road simply follows it; a free side is its variable (the pair moves together)
    inner_var, gl = {}, {}
    for pi, P in enumerate(pieces):
        i0 = lines[P['li']]['i0']
        for k in range(P['a'], P['b'] + 1):
            if (pi, k) in node_of: inner_var[i0 + k] = node_of[(pi, k)]
    for li, ln in enumerate(lines):
        for k in range(ln['n']): gl.setdefault(ln['i0'] + k, (li, k))
    def side(g):
        if g in inner_var: return ('v', inner_var[g])
        if g not in gl: return None
        li, k = gl[g]; ln = lines[li]; role = roles.get(li)
        if ln['unit'][k]: return None                    # (one of the places' samples left out of the system: deferred)
        if role is not None and role[k] in SOFT: return ('c', targets[li][k])
        return ('c', float(ln['h'][k])) if _measured(ln, k) else None
    match_used, mlinks = {}, []
    for a in mine:
        if a['kind'] != 'match': continue
        U = match_used.setdefault(a['id'], [])
        for gA, g0, g1, t, d in mm['pairs'].get(a['id'], ()):
            sides = [(1.0, side(gA)), (-(1 - t), side(g0)), (-t, side(g1))]; cs, rhs, ok = {}, 0.0, True
            for c, sd in sides:
                if abs(c) < 1e-9: continue
                if sd is None: ok = False; break
                if sd[0] == 'v': cs[sd[1]] = cs.get(sd[1], 0.0) + c / SIG_MATCH
                else: rhs -= c * sd[1] / SIG_MATCH
            if not ok or not cs: continue
            const = any(sd is not None and sd[0] == 'c' and abs(c) > 1e-9 for c, sd in sides)
            rows.append((cs, rhs, 'match_c' if const else 'match')); U.append((gA, g0, g1, t, sides))
            vs = list(cs)
            if not const: mlinks += [(vs[0], v) for v in vs[1:]]
    # curvature
    for pi, ch in chains.items():
        for c in ch:
            for t in range(1, len(c) - 1):
                (sa, va), (sb, vb), (sc, vc) = c[t - 1], c[t], c[t + 1]
                d1, d2 = max(sb - sa, 0.05), max(sc - sb, 0.05)
                w = 1.0 / SIG_CURV
                rows.append(({va: w / d1, vb: -w / d1 - w / d2, vc: w / d2}, 0.0, 'curv'))
    nV = len(V)
    meta = {ln['id']: (ln['road'], ln['i0'], ln['n']) for ln in lines}
    # float pull (only matters where nothing is fixed)
    for v, (pi, s) in enumerate(V):
        ln = lines[pieces[pi]['li']]; g = np.interp(s, ln['s'], [q if q is not None else np.nan for q in ln['dem']])
        if np.isfinite(g): rows.append(({v: 1 / SIG_FLOAT}, g / SIG_FLOAT, 'float'))
    # a shared node's heights are one unknown: every row on a tied variable is written on its representative
    rep = list(range(nV))
    def rp(v):
        while rep[v] != v: v = rep[v]
        return v
    for a_, b_ in ties:
        x, y = rp(a_), rp(b_)
        if x != y: rep[max(x, y)] = min(x, y)
    if ties:
        R2 = []
        for cs, rhs, kind in rows:
            c2 = {}
            for v, c in cs.items(): c2[rp(v)] = c2.get(rp(v), 0.0) + c
            R2.append((c2, rhs, kind))
        rows = R2
    h, root = _solve_parts(nV, rows)
    h = h[[rp(v) for v in range(nV)]]; part = [root[rp(v)] for v in range(nV)]
    fixed_any = np.zeros(nV, bool)
    for cs, rhs, kind in rows:
        if kind in ('meas', 'dem', 'surface', 'rule', 'handover', 'pin', 'join', 'match_c'):
            for v in cs: fixed_any[v] = True
    # a chain tied (same OSM node) to a chain with something fixed is held there too: the tie node counts as fixed for the
    # open-end guard (a released portal reading hands its end to the road it joins)
    chain_of = {v: (pi, ci) for pi, ch in chains.items() for ci, c in enumerate(ch) for _, v in c}
    for v in range(nV): fixed_any[v] = fixed_any[rp(v)]
    for _ in range(8):
        anch = {chain_of[v] for v in range(nV) if fixed_any[v] and v in chain_of}
        grew = False
        for va, vb in ties + [(rp(x), rp(y)) for x, y in mlinks]:
            for x, y in ((va, vb), (vb, va)):
                if not fixed_any[x] and chain_of.get(y) in anch: fixed_any[x] = True; grew = True
        if not grew: break
    GR = _report(D, members, dict(E, lines=lines), mine, roles, targets, pieces, chains, V, h, rows, node_of, pins_used, pins_ignored, open_into, fixed_any,
                 [dict(j, vars=None, at=(pieces[V[j['vars'][0]][0]]['li'], V[j['vars'][0]][1])) for j in join_log], overridden, suspect, rule_of=rule_of, reo=reo, part=part)
    GR['handover'] = handover; GR['released'] = [a['id'] for a in mine if a['kind'] == 'release']; GR['meta'] = meta
    GR['taken'] = sorted(int(g) for g in fown)
    # follow answers: how many of their samples found the surface they follow
    for a in mine:
        if a['id'] not in follow: continue
        f, n, fu = follow[a['id']]; what = 'the deck' if a['kind'] == 'level' and a['level']['surface'] == 'deck' else 'the ground'
        GR['level'].append(dict(answer=a['id'], kind='follow', found=f, of=n, uid=fu,
                                warn=[] if f else [f'the scan has no {what[4:]} surface along this stretch, so following {what} changes nothing here: press Set this stretch myself and pin it, or follow ' + ('the ground' if what == 'the deck' else 'the deck') + ' instead']))
        for w in GR['level'][-1]['warn']: GR['warnings'].append(dict(where=a['id'], what=w, uid=fu))
    # matches: the pairs as solved (global sample indices, so every page can draw them)
    GR['matches'] = []
    for aid, U in match_used.items():
        val = lambda sd: float(h[sd[1]]) if sd[0] == 'v' else float(sd[1])
        P = []
        for gA, g0, g1, t, sides in U:
            hA = val(sides[0][1]); hb = [val(sd) if sd is not None else None for _, sd in sides[1:]]
            hB = (hb[0] if hb[0] is not None else hb[1]) if t <= 1e-9 or t >= 1 - 1e-9 else (1 - t) * hb[0] + t * hb[1]
            if t >= 1 - 1e-9 and hb[1] is not None: hB = hb[1]
            P.append([gA, g0, g1, round(t, 3), round(hA, 3), round(hB, 3)])
        mx = max([abs(p[4] - p[5]) for p in P] or [0.0])
        own = next((lines[gl[p[0]][0]]['owner'][gl[p[0]][1]] for p in P if p[0] in gl and lines[gl[p[0]][0]]['unit'][gl[p[0]][1]]), None)
        R = dict(answer=aid, pairs=P, n=len(P), max_diff_m=round(mx, 3), uid=own, warn=[] if not P or mx <= 0.05 else [f'the two roads still differ by {mx:.2f} m somewhere along the match (a pin or a reading holds one of them)'])
        if not P: R['warn'] = ['no point of the other road is within 15 m of this stretch: nothing is matched']
        GR['matches'].append(R)
        for w in R['warn']: GR['warnings'].append(dict(where=aid, what=w, uid=own))
    # pins that land on one height (the same OSM node, on two roads) but ask for different heights: it takes between them
    by_rep = {}
    for v, pl, li in pin_vars: by_rep.setdefault(rp(v), []).append((pl, li))
    GR['pin_conflicts'] = []
    for r_, ps in by_rep.items():
        hs = sorted({float(pl['pin']['h']) for pl, li in ps})
        if len(hs) < 2 or hs[-1] - hs[0] <= 0.01: continue
        ln = lines[ps[0][1]]; kq = min(range(ln['n']), key=lambda k: abs(ln['s'][k] - V[r_][1]) if ln['unit'][k] else 1e18)
        c = dict(pins=[dict(answer=pl['answer'], way=pl['pin']['way'], at_m=pl['pin']['at_m'], h=pl['pin']['h']) for pl, li in ps], h=round(float(h[r_]), 2), uid=ln['owner'][kq])
        GR['pin_conflicts'].append(c)
        GR['warnings'].append(dict(where=ln['name'] or ln['hwy'], uid=c['uid'], what='pins at one junction ask for different heights (' + ', '.join(f"{q['h']:.2f} m on #{q['way']}" for q in c['pins'])
                                   + f'); a junction has one height, so it takes {c["h"]:.2f} m: move or delete one'))
    _GCACHE[ck] = GR
    if len(_GCACHE) > 256: _GCACHE.popitem(last=False)
    return GR


def _base_line(ln):
    """per sample: the straight line between the trusted readings either side (None where there is none on either side)"""
    n = ln['n']; S = ln['s']; m = [_measured(ln, k) and not ln['unit'][k] for k in range(n)]; out = [None] * n
    prev = [None] * n; nxt = [None] * n; p = None
    for k in range(n): prev[k] = p; p = k if m[k] else p
    p = None
    for k in range(n - 1, -1, -1): nxt[k] = p; p = k if m[k] else p
    for k in range(n):
        a, b = prev[k], nxt[k]
        if a is not None and b is not None: out[k] = ln['h'][a] + (S[k] - S[a]) / max(S[b] - S[a], 1e-6) * (ln['h'][b] - ln['h'][a])
        elif a is not None or b is not None: out[k] = ln['h'][a if a is not None else b]
    return out


def _solve_parts(nV, rows):
    """least squares, each independent part (variables linked by a row) on its own: a part's result never depends on
    another's (exactly, not just in exact arithmetic)"""
    par = list(range(nV))
    def find(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for cs, rhs, kind in rows:
        vs = list(cs)
        for v in vs[1:]:
            a, b = find(vs[0]), find(v)
            if a != b: par[max(a, b)] = min(a, b)
    root = [find(v) for v in range(nV)]
    parts = {}
    for v in range(nV): parts.setdefault(root[v], []).append(v)
    prow = {}
    for r in rows: prow.setdefault(root[next(iter(r[0]))], []).append(r)
    h = np.zeros(nV)
    for rt, vs in parts.items():
        loc = {v: i for i, v in enumerate(vs)}; I, J, X, B = [], [], [], []
        for r, (cs, rhs, _) in enumerate(prow.get(rt, ())):
            for v, c in cs.items(): I.append(r); J.append(loc[v]); X.append(c)
            B.append(rhs)
        n = len(vs)
        if not B: continue
        A = sp.csr_matrix((X, (I, J)), shape=(len(B), n)); B = np.asarray(B)
        AtA = (A.T @ A).tocsc() + sp.identity(n) * 1e-12
        x = spsolve(AtA, A.T @ B) if n > 1 else np.atleast_1d((A.T @ B) / AtA.toarray()[0, 0])
        h[vs] = np.atleast_1d(x)
    return h, root


def project(D, GRs, uid, runs_for=None, offview=()):
    """lay group results onto uid's window lines, by sample index. GRs[0] is uid's group; the others (other groups in view)
    lay their own samples over it. runs_for: the units whose stretches, crossings, warnings ... are reported (default uid);
    offview: units whose stretches are kept although they are outside uid's window (line None)"""
    E = D.extract(uid); runs_for = {uid} if runs_for is None else set(runs_for); offview = set(offview)
    idx = {}
    for gi, GR in enumerate(GRs):
        for lid, (road, i0, n) in GR['meta'].items(): idx.setdefault(road, []).append((gi, i0, n, lid))
    out = {}
    for T in E['lines']:
        n, i0 = T['n'], T['i0']
        fin = [T['h'][k] if _measured(T, k) and not T['unit'][k] else None for k in range(n)]
        role = [None] * n; own = [None] * n; rel = [False] * n; sysl = False
        for gi, gi0, gn, lid in idx.get(T['road'], ()):
            a, b = max(i0, gi0), min(i0 + n, gi0 + gn)
            if a >= b: continue
            o = GRs[gi]['lines'][lid]; ro, uo, rl = o.get('role'), o.get('uid'), o.get('rel')
            for g in range(a, b):
                k, kg = g - i0, g - gi0
                if rl and rl[kg]: rel[k] = True
                if gi == 0:
                    fin[k] = o['final'][kg]
                    if ro is not None: role[k] = ro[kg]; sysl = True
                    if uo is not None: own[k] = uo[kg]
                elif uo is not None and uo[kg] is not None and own[k] is None:
                    fin[k] = o['final'][kg]; own[k] = uo[kg]; sysl = True
                    if ro is not None: role[k] = ro[kg]
        d = dict(final=fin)
        if sysl or any(own): d.update(role=role, unit=[q == uid for q in own], uid=own)
        if any(rel): d['rel'] = rel
        out[T['id']] = d
    def to_line(gi, glid, s0, s1):
        road = GRs[gi]['meta'][glid][0] if glid in GRs[gi]['meta'] else None
        for T in E['lines']:
            if T['road'] == road and T['s'][0] - 0.5 <= s1 and s0 <= T['s'][-1] + 0.5: return T['id']
        return None
    runs, cr, level, warns, ocut, hov, have, haveL = [], [], [], [], [], [], set(), set()
    bx = E['box']
    for gi, GR in enumerate(GRs):
        for r in GR['runs']:
            if r['uid'] not in runs_for: continue
            lid = to_line(gi, r['line'], r['s0'], r['s1'])
            if lid is None and r['uid'] not in offview: continue
            runs.append(dict(r, line=lid, gline=r['line']))
        for c in GR['crossings']:
            k = (c['a'], c['b'], c['x'], c['z'])
            if not (set(c['uids']) & runs_for) or k in have or not (bx[0] <= c['x'] <= bx[2] and bx[1] <= c['z'] <= bx[3]): continue
            have.add(k); cr.append(dict(c))
        for L in GR['level']:
            if L['answer'] in haveL: continue
            if gi and L.get('uid') not in runs_for: continue
            lid = to_line(gi, L['at_line'], L['at_s'], L['at_s']) if L.get('at_line') else None
            if L.get('at_line') and lid is None: continue
            haveL.add(L['answer']); level.append(dict(L, at_line=lid) if L.get('at_line') else dict(L))
        for w in GR['warnings']:
            if w.get('uid') in runs_for: warns.append(dict(w))
        for oc in GR['open_cut']:
            lid = to_line(gi, oc['line'], oc['s0'], oc['s1'])
            if oc.get('uid') in runs_for and lid: ocut.append(dict(oc, line=lid))
        for hh in GR.get('handover', []):
            lid = to_line(gi, hh['line'], hh['s'], hh['s'])
            if hh.get('uid') in runs_for and lid: hov.append(dict(hh, line=lid))
    mts, haveM = [], set()
    for GR in GRs:
        for M_ in GR.get('matches', []):
            if M_['answer'] not in haveM: haveM.add(M_['answer']); mts.append(M_)
    G0 = GRs[0]; U = D.U[uid]
    mr = [r for r in runs if r['uid'] == uid]; mc = [c for c in cr if uid in c['uids']]
    summ = dict(runs=len(mr), max_grade_pct=max([abs(r['max_grade_pct']) for r in mr if not r['deferred']] or [0]),
                min_gap_m=min([r['min_gap_m'] for r in mr if r['min_gap_m'] is not None and not r['deferred']] + [c['gap_m'] for c in mc if c['gap_m'] > 0.5] or [None]) if (mr or mc) else None,
                warnings=sum(1 for w in warns if w.get('uid') == uid), deferred_runs=sum(1 for r in mr if r['deferred']))
    return dict(uid=uid, status=U.get('status', 'open'), resolved_by=U.get('resolved_by'), rule_applied=bool(G0['rule_on'].get(uid)), reopened=list(G0['reopened_by'].get(uid, [])),
                use_over=G0['use_over'], group=list(G0['members']), open_cut=ocut, lines=out, runs=runs, joins_used=list(G0['joins_used']), joins_overridden=list(G0['joins_overridden']),
                joins_suspect=list(G0['joins_suspect']), crossings=cr, level=level, answers=list(G0['answers']), pins_used=list(G0['pins_used']), pins_ignored=list(G0['pins_ignored']),
                open_into=list(G0['open_into']), warnings=warns, summary=summ, handover=hov, released=list(G0['released']), matches=mts)


def finals_by_index(GR):
    """{global sample index: solved height} over a group result's own samples"""
    out = {}
    for lid, (road, i0, n) in GR['meta'].items():
        o = GR['lines'][lid]
        if not o.get('uid'): continue
        for k in range(n):
            if o['uid'][k] is not None: out[i0 + k] = o['final'][k]
    return out


def summary_of(R, uid):
    """a unit's summary from a projected result that reports several units"""
    mr = [r for r in R['runs'] if r['uid'] == uid]; mc = [c for c in R['crossings'] if uid in c.get('uids', ())]
    return dict(runs=len(mr), max_grade_pct=max([abs(r['max_grade_pct']) for r in mr if not r['deferred']] or [0]),
                min_gap_m=min([r['min_gap_m'] for r in mr if r['min_gap_m'] is not None and not r['deferred']] + [c['gap_m'] for c in mc if c['gap_m'] > 0.5] or [None]) if (mr or mc) else None,
                warnings=sum(1 for w in R['warnings'] if w.get('uid') == uid), deferred_runs=sum(1 for r in mr if r['deferred']))


CLAIM_KINDS = ('level', 'use-dem', 'defer-to-game')


def _own(lines, mine, joins=(), fown=None, fset=None):
    """copies of the lines whose `unit` flag also covers the samples this unit's answers claim. A take-over (frees) claims
    every sample free_map gives to these places (fown: {global sample: place}), whatever its state. The claim kinds
    (CLAIM_KINDS: defer, level under / over) claim measured samples no other unit owns (state ground / seen / eased), inside
    the answer's stretch and joined to one of this unit's runs through unit or claimed samples. A level answer (under / over)
    claims only readings of something over the road (a deck reading, or > 2 m over the DEM), or a lone reading (one or two
    measured samples with unresolved samples on both sides: inside a hidden stretch it reads what is over the road, e.g. the
    street over a tunnel portal): the answer says the scan's reading there is what is over the road, not the road. `unit0`
    keeps the original flags; `rel` marks the taken samples."""
    out = []; fown = fown or {}; fset = fset or set()
    for ln in lines:
        n = ln['n']; i0 = ln['i0']; rel = [(i0 + k) in fset for k in range(n)]
        took = [rel[k] and (i0 + k) in fown for k in range(n)]
        if not ln['in_unit'] and not any(took):
            out.append(dict(ln, rel=rel, unit0=ln['unit']) if any(rel) else ln); continue
        base = [u or t for u, t in zip(ln['unit'], took)]
        own = list(base)
        ok = [False] * n
        for k in range(n):
            if own[k] or ln['state'][k] not in (1, 2, 3): continue
            if not CFG['use_over'] and ln.get('over') and ln['over'][k]: ok[k] = True; continue   # (a reading of what is over the road)
            for a in mine:
                if a['kind'] not in CLAIM_KINDS: continue
                L = a.get('level') or {}
                if a['kind'] == 'level' and (L.get('under') or L.get('over')):
                    h, d = ln['h'][k], ln['dem'][k]
                    un = lambda j: ln['unit'][j] or ln['state'][j] in (4, 5, 6, 7)
                    lone = any(un(j) for j in range(max(0, k - 2), k)) and any(un(j) for j in range(k + 1, min(n, k + 3)))
                    if not (ln['verdict'][k] == 2 or (h is not None and d is not None and h - d > 2.0) or lone): continue
                if any(_stretch_hit(st, ln['way'][k], ln['wd'][k]) for st in a.get('stretches', [])): ok[k] = True
        # keep only claims joined to a unit run
        for rng in (range(n), range(n - 1, -1, -1)):
            prev = False
            for k in rng:
                if base[k]: prev = True
                elif ok[k] and prev: own[k] = True
                else: prev = False
        ow = [fown.get(i0 + k) if took[k] and not ln['unit'][k] else o for k, o in enumerate(ln['owner'])]
        d = dict(ln, unit=own, unit0=ln['unit'], rel=rel, owner=ow, in_unit=True); d['owner'] = _fill_owner(d); out.append(d)
    return out


def _fill_owner(ln, hint=None):
    """per sample, the unit that owns it: a claimed sample belongs to the unit whose run it joins along the line (else hint)"""
    n = ln['n']; ow = list(ln.get('owner') or [None] * n)
    for rng in (range(n), range(n - 1, -1, -1)):
        cur = None
        for k in rng:
            if not ln['unit'][k]: cur = None; continue
            if ow[k] is not None: cur = ow[k]
            elif cur is not None: ow[k] = cur
    return [hint if ln['unit'][k] and o is None else (o if ln['unit'][k] else None) for k, o in enumerate(ow)]


UNIT_STATES_ANY = (4, 5, 6, 7, 8)


def _own_at(ln, sr):
    """is there a sample of this unit's (own) at station sr of line ln?"""
    if not ln['in_unit']: return False
    return any(ln['unit'][k] and abs(ln['s'][k] - sr) <= NODE_NEAR for k in range(ln['n']))


def _in_region(ln, role, s):
    ks = [k for k in range(ln['n']) if role[k] not in (None, 'deferred')]
    if not ks: return False
    for k in ks:
        if abs(ln['s'][k] - s) <= 5.5: return True
    return False


def _attach(rows, var, kind, pl, ln, s):
    if kind.startswith('pin'):
        rows.append(({var: 1 / SIG_PIN}, float(pl['pin']['h']) / SIG_PIN, 'pin'))


def _measured_at(ln, s):
    S = ln['s']
    if s < S[0] - 0.5 or s > S[-1] + 0.5: return None
    k = int(np.clip(np.searchsorted(S, s), 1, ln['n'] - 1))
    a, b = k - 1, k
    if abs(S[a] - s) < 0.3 and _measured(ln, a): return float(ln['h'][a])
    if abs(S[b] - s) < 0.3 and _measured(ln, b): return float(ln['h'][b])
    if _measured(ln, a) and _measured(ln, b) and not ln['unit'][a] and not ln['unit'][b]:
        f = (s - S[a]) / max(S[b] - S[a], 1e-6); return float(ln['h'][a] + f * (ln['h'][b] - ln['h'][a]))
    return None


def _report(D, members, E, mine, roles, targets, pieces, chains, V, h, rows, node_of, pins_used, pins_ignored, open_into, fixed_any, JL=(), overridden=(), suspect=(),
            rule_of=None, reo=None, part=()):
    lines = E['lines']
    # the open-end guard: past the last fixed node of a chain (measured, pinned, joined, a target) a run carries on at the grade
    # it arrives with for at most OPEN_HOLD m; beyond that it is not solved ("needs a pin at the far end"). A chain with nothing
    # fixed is not solved at all.
    cut = set(); open_cut = []
    for pi, ch in chains.items():
        P = pieces[pi]; ln = lines[P['li']]
        for c in ch:
            fx = [q for q, v in c if fixed_any[v]]
            lo, hi = (min(fx) - OPEN_HOLD, max(fx) + OPEN_HOLD) if fx else (None, None)
            bad = [(q, v) for q, v in c if lo is None or q < lo - 0.01 or q > hi + 0.01]
            if bad:
                cut.update(v for _, v in bad)
                open_cut.append(dict(line=ln['id'], s0=round(min(q for q, _ in bad), 1), s1=round(max(q for q, _ in bad), 1), nothing_fixed=not fx, uid=ln['owner'][P['a']]))
    core_var, line_vars = {}, {}
    for (pi, k), v in node_of.items():
        li = pieces[pi]['li']
        if lines[li]['unit'][k]: core_var[(li, k)] = v
    for v, (pi, s) in enumerate(V): line_vars.setdefault(pieces[pi]['li'], []).append((s, v))
    # final profile per line: measured where measured (and not the units'), solved on the units' moved samples, their own
    # reading on the units' samples held as measured (the mixed default)
    out_lines = {}
    final = {}
    for li, ln in enumerate(lines):
        f = [ln['h'][k] if _measured(ln, k) and not ln['unit'][k] else None for k in range(ln['n'])]
        role = roles.get(li)
        if role:
            for k in range(ln['n']):
                if not ln['unit'][k]: continue
                v = core_var.get((li, k))
                if v is not None and v not in cut: f[k] = round(float(h[v]), 2)
                elif role[k] == 'meas': f[k] = round(float(targets[li][k]), 2)
        final[li] = f
        if role:
            nodes = sorted({(round(s, 2), round(float(h[v]), 3)) for s, v in line_vars.get(li, ()) if v not in cut})
            misfit = max([abs(float(h[v]) - targets[li][k]) for (pi, k), v in node_of.items() if pieces[pi]['li'] == li and role[k] == 'meas'] or [0.0])
            out_lines[ln['id']] = dict(final=f, role=role, nodes=nodes, meas_misfit_m=round(misfit, 3), unit=[bool(q) for q in ln['unit']],
                                       uid=[o if u else None for o, u in zip(ln['owner'], ln['unit'])],
                                       part=[part[core_var[(li, k)]] if (li, k) in core_var else None for k in range(ln['n'])])   # (which independent part)
        else:
            out_lines[ln['id']] = dict(final=f)       # (not in the system: what it leans on, for the scene view)
        if ln.get('rel') and any(ln['rel']): out_lines[ln['id']]['rel'] = [bool(q) for q in ln['rel']]
    # ---------------------------------------------------------------- per run: grade, cover gap, warnings
    runs = []; warnings = []
    for li, role in roles.items():
        ln = lines[li]; f = final[li]
        for run in runs_of(ln):
            a, b = run['a'], run['b']
            deferred = all(role[k] == 'deferred' for k in range(a, b + 1))
            # grade over the solved nodes plus the samples either side (>= 5 m baseline)
            # (the profile the owner sees: final heights at the samples, measured ones as measured, plus inserted pin nodes)
            nodes = [(ln['s'][k], f[k]) for k in range(max(0, a - 1), min(ln['n'], b + 2)) if f[k] is not None]
            ss = {q for q, _ in nodes}
            nodes += [(q, hh) for q, hh in out_lines[ln['id']]['nodes'] if ln['s'][a] < q < ln['s'][b] and all(abs(q - t) > 0.3 for t in ss)]
            nodes.sort()
            g, gat = 0.0, None
            for t in range(1, len(nodes)):
                ds = nodes[t][0] - nodes[t - 1][0]
                if ds < 2.0: continue
                gg = (nodes[t][1] - nodes[t - 1][1]) / ds
                if abs(gg) > abs(g): g, gat = gg, (nodes[t][0] + nodes[t - 1][0]) / 2
            # cover: the lowest scan deck layer at least OVER_MIN above the road at each unit sample
            gap, gap_at = None, None
            for k in range(a, b + 1):
                if f[k] is None: continue
                lay = cover_layers(ln, k, f[k])
                if ln['tag'][k] == 3 and ln['g'][k] is not None and ln['g'][k] - f[k] >= OVER_MIN: lay.append(ln['g'][k])
                if lay:
                    gg = min(lay) - f[k]
                    if gap is None or gg < gap: gap, gap_at = gg, ln['s'][k]
            fixed = any(fixed_any[v] for s, v in line_vars.get(li, ()) if run['s0'] - 0.5 <= s <= run['s1'] + 0.5)
            ws = sorted({ln['way'][k] for k in range(a, b + 1)})
            pins_here = [p for p in pins_used if station(ln, p['way'], p['at_m']) is not None and run['s0'] - 0.5 <= station(ln, p['way'], p['at_m']) <= run['s1'] + 0.5]
            vals = [q for q in f[a:b + 1] if q is not None]
            ends = [f[j] for j in (a - 1, b + 1) if 0 <= j < ln['n'] and f[j] is not None]
            hump = max(0.0, max(vals) - max(ends), min(ends) - min(vals)) if vals and len(ends) == 2 else None
            R = dict(line=ln['id'], uid=ln['owner'][a], gi=[ln['i0'] + a, ln['i0'] + b], name=ln['name'] or ln['hwy'], ways=ws, hump_m=None if hump is None else round(hump, 2), s0=ln['s'][a], s1=ln['s'][b], len_m=round(ln['s'][b] - ln['s'][a] + 5, 1),
                     max_grade_pct=round(100 * g, 2), grade_at=gat, min_gap_m=None if gap is None else round(gap, 2), gap_at=gap_at,
                     deferred=deferred, pins=len(pins_here), fixed=bool(fixed),
                     h_range=[min(vals) if vals else None, max(vals) if vals else None],
                     warn=[])
            # (a road whose only sample here is the one data.py adds at its end node, a copy of this place's sample there: the
            # junction point, solved with the place; listed as such, length 0)
            if ln.get('added') and all(ln['added'][k] for k in range(a, b + 1)): R.update(node_only=True, len_m=0.0)
            if not deferred:
                if abs(g) > GRADE_MAX: R['warn'].append(f'grade {100 * g:.1f}% (> {100 * GRADE_MAX:.0f}%)')
                if gap is not None and gap < GAP_MIN: R['warn'].append(f'{gap:.1f} m under the deck over it (< {GAP_MIN} m)')
                if not fixed: R['warn'].append('nothing measured or pinned: needs a height')
                elif any(f[k] is None for k in range(a, b + 1) if role[k] != 'deferred'):
                    R['warn'].append(f'open end: held its last grade for {OPEN_HOLD:.0f} m, then not solved: needs a pin at the far end'); R['open_cut'] = True
                if hump is not None and hump > HUMP and not pins_here: R['warn'].append(f'hump: {hump:.1f} m above or below both measured ends')
            runs.append(R)
    # ---------------------------------------------------------------- crossings (one road over another, no shared node)
    def h_of(way, x, z):
        best = None
        for li, ln in enumerate(lines):
            if way not in ln['wmap'] and str(way) not in ln['wmap']: continue
            ks = [k for k in range(ln['n']) if ln['way'][k] == way]
            if not ks: continue
            d = [math.hypot(ln['x'][k] - x, ln['z'][k] - z) for k in ks]; k = ks[int(np.argmin(d))]
            if min(d) > 12: continue
            X, Z = ln['x'], ln['z']; nb = [q for q in (k - 1, k + 1) if 0 <= q < ln['n']]
            q2 = min(nb, key=lambda q: math.hypot(X[q] - x, Z[q] - z)) if nb else k
            ff = final[li]
            cand = [(ff[q], math.hypot(X[q] - x, Z[q] - z)) for q in {k, q2} if ff[q] is not None]
            if not cand: continue
            wsum = sum(1 / (c[1] + 0.1) for c in cand); hh = sum(c[0] / (c[1] + 0.1) for c in cand) / wsum
            solved = bool(roles.get(li)) and any(ln['unit'][q] for q in {k, q2})
            own = next((ln['owner'][q] for q in (k, q2) if ln['unit'][q]), None) if solved else None
            if best is None or min(d) < best[2]: best = (hh, solved, min(d), ln['name'] or ln['hwy'], li, own)
        return best
    unit_ways = {w for li in roles for w in lines[li]['way']}
    cr = []
    for c in E['crossings']:
        if c['a'] not in unit_ways and c['b'] not in unit_ways: continue
        A_, B_ = h_of(c['a'], c['x'], c['z']), h_of(c['b'], c['x'], c['z'])
        if A_ is None or B_ is None: continue
        if not (A_[1] or B_[1]): continue          # neither side is this system's solve: not ours to report
        hi, lo = (A_, B_) if A_[0] >= B_[0] else (B_, A_)
        over = c['a'] if A_[0] >= B_[0] else c['b']
        R = dict(a=c['a'], b=c['b'], x=c['x'], z=c['z'], h_a=round(A_[0], 2), h_b=round(B_[0], 2), gap_m=round(hi[0] - lo[0], 2), over=over,
                 over_name=hi[3], under_name=lo[3], osm_over=c.get('over'), uids=list(dict.fromkeys(q[5] for q in (A_, B_) if q[5])), warn=[])
        if R['gap_m'] < GAP_MIN and R['gap_m'] > 0.5: R['warn'].append(f'{R["gap_m"]:.1f} m between the two roads (< {GAP_MIN} m)')
        elif R['gap_m'] <= 0.5: R['warn'].append(f'the two roads cross at {R["gap_m"]:.1f} m apart: same level (they share no node)')
        if c.get('over') is not None and c['over'] != over and R['gap_m'] > 0.5: R['warn'].append('order contradicts OSM (OSM has the other road on top)')
        cr.append(R)
    # ---------------------------------------------------------------- level answers: under / over named ways, min gap; one deck
    level = []
    for a in mine:
        L = a.get('level') or {}
        if a['kind'] != 'level': continue
        if L.get('under') or L.get('over'):
            mg = L.get('min_gap_m', GAP_MIN); worst = None
            for li, role in roles.items():
                ln = lines[li]; f = final[li]
                for k in range(ln['n']):
                    if not ln['unit'][k] or f[k] is None or not any(_stretch_hit(st, ln['way'][k], ln['wd'][k]) for st in a.get('stretches', [])): continue
                    for rel, ws in (('under', L.get('under') or []), ('over', L.get('over') or [])):
                        for w in ws:
                            if _near_join(D, ln['way'][k], w, ln['x'][k], ln['z'][k]): continue
                            o = _near_h(lines, final, w, ln['x'][k], ln['z'][k])
                            if o is None: continue
                            gp = (o - f[k]) if rel == 'under' else (f[k] - o)
                            if worst is None or gp < worst[0]: worst = (gp, ln['s'][k], ln['id'], w, rel, ln['x'][k], ln['z'][k], ln['owner'][k])
            R = dict(answer=a['id'], kind='order', min_gap_m=mg, worst_m=None if worst is None else round(worst[0], 2), warn=[], uid=None)
            if worst is not None:
                R.update(at_line=worst[2], at_s=worst[1], with_way=worst[3], rel=worst[4], x=worst[5], z=worst[6], uid=worst[7])
                if worst[0] < mg: R['warn'].append(f'{worst[0]:.1f} m {worst[4]} way {worst[3]} (answer asks >= {mg} m)')
            level.append(R)
        if L.get('one_deck'):
            ws = set(w for st in a.get('stretches', []) for w in [st['way']])
            pts = [(ln['x'][k], ln['z'][k], final[li][k], ln['way'][k], ln['owner'][k]) for li, ln in enumerate(lines) for k in range(ln['n'])
                   if ln['way'][k] in ws and final[li][k] is not None and ln['unit'][k]]
            dmax = 0.0; at_u = pts[0][4] if pts else None
            for x, z, hh, w, ou in pts:
                o = [(math.hypot(x - x2, z - z2), h2) for x2, z2, h2, w2, _ in pts if w2 != w]
                o = [q for q in o if q[0] < 30]
                if o and abs(hh - min(o)[1]) > dmax: dmax = abs(hh - min(o)[1]); at_u = ou
            R = dict(answer=a['id'], kind='one_deck', max_step_m=round(dmax, 2), uid=at_u, warn=[] if dmax <= 0.3 else [f'the two directions differ by {dmax:.2f} m (one deck)'])
            level.append(R)
    for R in runs: warnings += [dict(where=R['name'], what=w, uid=R['uid']) for w in R['warn']]
    for R in cr: warnings += [dict(where=R['over_name'], what=w, uid=(R['uids'] or [None])[0]) for w in R['warn']]
    for R in level: warnings += [dict(where=R['answer'], what=w, uid=R.get('uid')) for w in R['warn']]
    names = {ln['id']: ln['name'] or ln['hwy'] for ln in lines}
    for j in suspect:
        warnings.append(dict(where=names.get(j['line'], ''), uid=j.get('uid'), what=f"its join with {j['road']} pulls it to {j['h']:.1f} m, {abs(j['h'] - j['own']):.1f} m off its own measured {j['own']:.1f} m nearby (a deck reading?): a pin there overrides it"))
    return dict(members=list(members), lines=out_lines, runs=runs, crossings=cr, level=level, warnings=warnings, open_cut=open_cut,
                joins_used=list(JL), joins_overridden=list(overridden), joins_suspect=list(suspect), answers=[a['id'] for a in mine],
                pins_used=pins_used, pins_ignored=pins_ignored, open_into=open_into, reopened_by=reo, rule_on={u: rule_of.get(u) is not None for u in members},
                use_over=CFG['use_over'])


JOIN_SKIP = 40.0        # m: an over / under check skips samples this close to a node the two ways share (they meet there)


def _near_join(D, w1, w2, x, z):
    a, b = D.ways[D.widx[w1]], D.ways[D.widx[w2]]
    shared = set(np.asarray(a['nidx']).tolist()) & set(np.asarray(b['nidx']).tolist())
    if not shared: return False
    nb = np.asarray(b['nidx'])
    for n in shared:
        k = int(np.flatnonzero(nb == n)[0])
        if math.hypot(b['x'][k] - x, b['z'][k] - z) < JOIN_SKIP: return True
    return False


def _near_h(lines, final, way, x, z):
    best = None
    for li, ln in enumerate(lines):
        for k in range(ln['n']):
            if ln['way'][k] != way or final[li][k] is None: continue
            d = math.hypot(ln['x'][k] - x, ln['z'][k] - z)
            if d <= NEAR and (best is None or d < best[0]): best = (d, final[li][k])
    return None if best is None else best[1]


# ==================================================================== merges: where a match is worth offering
MERGE_NEAR = 6.0       # m: two roads this close in plan run side by side
MERGE_MIN = 15.0       # m: ... for at least this far from the node they share (a merge or a diverge, not a plain junction)


def merges(D, uid):
    """where two roads with open unresolved samples, at one OSM layer, run within MERGE_NEAR m of each other in plan for at
    least MERGE_MIN m from an OSM node they share (a merge or a diverge): [{node, a_line, b_line, ka, kb (road A's samples
    side by side, from the node), len_m, b_ways, a_name, b_name}], one per merge (A the road with more of them unresolved)"""
    E = D.extract(uid); L = E['lines']; out = {}
    def unres(ln, k):
        u = _unit_at(D, ln['i0'] + k); return u is not None and D.U[u].get('status', 'open') == 'open'
    P = {li: np.c_[ln['x'], ln['z']] for li, ln in enumerate(L)}
    def near(li_b, x, z):
        Q = P[li_b]; a, b = Q[:-1], Q[1:]; d = b - a; L2 = np.maximum((d * d).sum(1), 1e-9)
        t = np.clip(((x - a[:, 0]) * d[:, 0] + (z - a[:, 1]) * d[:, 1]) / L2, 0, 1); px, pz = a[:, 0] + t * d[:, 0], a[:, 1] + t * d[:, 1]
        e = np.hypot(px - x, pz - z); i = int(np.argmin(e)); return float(e[i]), i + (1 if t[i] > 0.5 else 0)
    for j in E['joins']:
        ats = [(li, sr) for li, sr in j['at']]
        for ia in range(len(ats)):
            for ib in range(len(ats)):
                la, sa = ats[ia]; lb, sb = ats[ib]
                if la == lb or L[la]['road'] == L[lb]['road'] or len(L[lb]['s']) < 2: continue
                A, B = L[la], L[lb]; S = A['s']; k0 = int(np.argmin([abs(q - sa) for q in S]))
                for step in (1, -1):
                    ks, k = [], k0
                    while 0 <= k < A['n']:
                        e, jb = near(lb, A['x'][k], A['z'][k])
                        if e > MERGE_NEAR: break
                        if abs(S[k] - sa) > 0.5 and A['L'][k] != B['L'][min(jb, B['n'] - 1)]: break
                        ks.append((k, jb)); k += step
                    if not ks: continue
                    ln_ = abs(S[ks[-1][0]] - sa)
                    if ln_ < MERGE_MIN: continue
                    ua = sum(unres(A, k) for k, _ in ks); ub = sum(unres(B, q) for _, q in ks if q < B['n'])
                    if not ua or not ub: continue
                    key = (j['node'], tuple(sorted((A['road'], B['road']))))
                    cand = dict(node=j['node'], a_line=A['id'], b_line=B['id'], ka=min(k for k, _ in ks), kb=max(k for k, _ in ks), len_m=round(ln_, 0),
                                b_ways=sorted({B['way'][q] for _, q in ks if q < B['n']} | set(B['way'])), a_name=A['name'] or A['hwy'], b_name=B['name'] or B['hwy'], ua=ua)
                    if key not in out or (ua, ln_) > (out[key]['ua'], out[key]['len_m']): out[key] = cand
    return list(out.values())
