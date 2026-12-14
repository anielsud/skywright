"""Solve ONE work unit's hidden runs from what the scan measured plus the answers that touch the unit. Local by construction.

    import data, solve_unit; D = data.Data()
    R = solve_unit.solve(D, 'R0040', answers)      # answers: the list from answers.json (any; only those touching the unit apply)

METHOD (per unit; nothing outside the unit's window is read or changed)
  The system: every line (road piece) with unit samples. On it, the REGION is the unit's own unresolved samples plus up to
  K_SOFT measured samples either side (stopping at anything unmeasured that is not the unit's). Unknowns: a height at every
  region sample and at every pin and join station inserted into the line.
  Least squares with three kinds of rows:
    curvature  (grade after - grade before) / SIG_CURV at every interior node of a region chain: minimum curvature, i.e. a
               discrete smoothing spline. Between fixed points it is the natural cubic spline (constant grade change);
               past the last fixed point it continues the grade it arrives with ("eases on from its measured end").
    data       (h - target) / sigma: measured samples SIG_MEAS (3 cm; within the pipeline's 10 cm tolerance); "use the DEM here" and
               "the road's own surface is the deck / the ground" samples SIG_MEAS to that surface; pins SIG_PIN (hard).
    ties       (h_a - h_b) / SIG_TIE at an OSM node two unit lines share (same node = same surface). A shared node whose other
               road is measured there (and not in the system) is a data row to that measured height ("eased from its
               join"). A shared node whose other road is unresolved and not this unit's is NOT tied (reported "continues
               into ..."): that is what keeps units independent.
  Measured samples keep their measured heights in the output; only unit samples take solved heights.
  Clearance is never a target: it is measured afterwards and reported (GAP_MIN, and an answer's own min_gap_m).

LOCALITY: the system holds only (a) the snapshot's measured data in the unit's window and (b) answer effects on THIS unit's
unresolved samples (stretches clipped to them; pins only inside one of this unit's runs). Another unit's answers therefore
cannot reach it (test_locality.py proves it on neighbouring units).
"""
import math
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve

K_SOFT = 4             # measured samples either side of a run held (softly) in the system
SIG_MEAS = 0.03        # m: measured samples (and DEM / surface targets) are held to about this
SIG_PIN = 0.0005       # m: pins are hard
SIG_TIE = 0.01         # m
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


def _rel_flags(ln, rels):
    """per sample: inside a release stretch (the owner says this reading is not this road)"""
    if not rels: return [False] * ln['n']
    return [any(_stretch_hit(st, ln['way'][k], ln['wd'][k]) for a in rels for st in a.get('stretches', [])) for k in range(ln['n'])]


def touches(E, a):
    """does answer a touch this unit's unresolved samples (or the measured samples joined to them that it may claim)? A pin
    or a release at an OSM node inside one of this unit's runs touches it too (units that share a node both see it)."""
    if a['kind'] == 'release':
        L = _own(E['lines'], [a], E.get('joins', ()))
        for ln in L:
            if any(r and u for r, u in zip(ln.get('rel', ()), ln['unit'])): return True
        on = own_nodes(L)
        for ln in L:
            rel = ln.get('rel')
            if not rel or not any(rel): continue
            for nid, sr, w, d in ln.get('nodes', ()):
                if nid in on and any(rel[k] and abs(ln['s'][k] - sr) <= NODE_NEAR for k in range(ln['n'])): return True
        return False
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
    """this unit's runs on a line: maximal consecutive unit samples, with the span to the samples either side"""
    out, k, n = [], 0, ln['n']
    while k < n:
        if not ln['unit'][k]: k += 1; continue
        a = k
        while k + 1 < n and ln['unit'][k + 1]: k += 1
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


def solve(D, uid, answers, use_over=False):
    """use_over: lean on readings units.py flags as what is over the road (off by default: they are excluded and the samples
    join the unit's own run)"""
    CFG['use_over'] = bool(use_over)
    E = D.extract(uid)
    U = D.U[uid]
    # releases first: the samples they free become this unit's, so a pin on a released stretch touches the unit
    rels = [a for a in answers if a['kind'] == 'release' and touches(E, a)]
    E2 = dict(E, lines=_own(E['lines'], rels, E['joins'])) if rels else E
    mine = [a for a in answers if a['kind'] == 'release' and a in rels or a['kind'] != 'release' and touches(E2, a)]
    reopened = [a['id'] for a in mine if a['kind'] == 'reopen']
    rule = U['pattern'] if U.get('status') == 'closed' and not reopened else None
    lines = _own(E['lines'], mine, E['joins'])
    warnings = []
    # ---------------------------------------------------------------- roles per sample
    # role: 'free' | 'meas' (soft, measured) | 'dem' | 'surface' | 'deferred' | None (not in the system)
    roles, targets = {}, {}; handover = []
    for li, ln in enumerate(lines):
        if not ln['in_unit']: continue
        n = ln['n']; role = [None] * n; tgt = [None] * n
        gdem = None
        for k in range(n):
            if not ln['unit'][k]: continue
            role[k] = 'free'
            for a in mine:
                for st in a.get('stretches', []):
                    if not _stretch_hit(st, ln['way'][k], ln['wd'][k]): continue
                    if a['kind'] == 'defer-to-game': role[k] = 'deferred'
                    elif a['kind'] == 'use-dem':
                        if gdem is None: gdem = D.ground_at(ln['x'], ln['z'])
                        v = gdem[k] if np.isfinite(gdem[k]) else (ln['dem'][k] if ln['dem'][k] is not None else None)
                        if v is not None: role[k], tgt[k] = 'dem', float(v)
                    elif a['kind'] == 'level' and (a.get('level') or {}).get('surface') in ('deck', 'ground'):
                        sf = a['level']['surface']
                        v = ln['g'][k] if sf == 'ground' else ln['deck_top'][k]
                        if sf == 'ground' and v is None and ln['verdict'][k] == 1: v = ln['h'][k]
                        if sf == 'deck' and v is None and ln['verdict'][k] == 2: v = ln['h'][k]
                        if v is not None: role[k], tgt[k] = 'surface', float(v)
        # a unit an approved default closed (and the owner has not reopened): the default's own profile, as soft targets
        if rule in RULE_DEM:
            for k in range(n):
                if role[k] == 'free' and ln['dem'][k] is not None: role[k], tgt[k] = 'rule', float(ln['dem'][k])
        elif rule in RULE_LINE:
            for R in E.get('xruns', []):
                if R['road'] != ln['road'] or R['sa'] is None or R['sb'] is None or R['ha'] is None or R['hb'] is None: continue
                for k in range(n):
                    if role[k] == 'free' and R['sa'] - 0.01 <= ln['s'][k] <= R['sb'] + 0.01:
                        role[k], tgt[k] = 'rule', R['ha'] + (ln['s'][k] - R['sa']) / max(R['sb'] - R['sa'], 1.0) * (R['hb'] - R['ha'])
        # the mixed default (default 2) where no answer picked a surface: samples within 1 m of the straight line between the
        # measured ends either side stay measured (also the profile of a mixed unit that default closed: state 8)
        rel = ln.get('rel') or [False] * n
        mixed_state = lambda q: not rel[q] and (ln['state'][q] == 6 or (ln['state'][q] == 8 and U['pattern'] == 'mixed' and not reopened))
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
            if role[k] not in ('free', 'dem', 'surface', 'rule'): continue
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
            if any(0 <= j < n and ln['unit'][j] and role[j] in ('free', 'dem', 'surface', 'rule') for j in (k - 1, k + 1)):
                role[k], tgt[k] = 'handover', float(game[k]); handover.append(dict(line=ln['id'], name=ln['name'] or ln['hwy'], s=ln['s'][k], h=round(float(game[k]), 2)))
        roles[li], targets[li] = role, tgt

    # ---------------------------------------------------------------- nodes (samples + inserted pins and joins), per line
    V = []                      # variable list: (li, station)
    chains = {}                 # li -> list of chains, each a list of (station, var) in station order
    node_of = {}                # (li, k) -> var for samples
    pins_used, pins_ignored = [], []
    rows = []                   # (coeffs dict var->c, rhs, kind)

    def newvar(li, s): V.append((li, s)); return len(V) - 1

    extra = {li: [] for li in roles}   # li -> [(station, kind, payload)]
    onodes = own_nodes(lines)
    for a in mine:
        for p in a.get('pins', []):
            placed = False
            for li in roles:
                ln = lines[li]; s = station(ln, p['way'], p['at_m'])
                if s is None: continue
                for run in runs_of(ln):
                    if run['s0'] - 0.5 <= s <= run['s1'] + 0.5:
                        extra[li].append((s, 'pin', dict(pin=p, answer=a['id']))); placed = True; break
                if placed: break
            if not placed and onodes:   # a pin on another road AT a node inside one of this unit's runs: seen here too
                nid = pin_node(lines, p)
                for li, s in onodes.get(nid, ())[:1]:
                    if li in roles: extra[li].append((s, 'pin', dict(pin=p, answer=a['id']))); placed = True
            (pins_used if placed else pins_ignored).append(dict(answer=a['id'], **p))
    # joins
    join_rows = []
    for j in E['joins']:
        ats = [(li, sr) for li, sr in j['at']]
        ours = [(li, sr) for li, sr in ats if li in roles and _in_region(lines[li], roles[li], sr)]
        if not ours: continue
        for li, sr in ours: extra[li].append((sr, 'join', dict(node=j['node'])))
        join_rows.append((j['node'], ours, [(li, sr) for li, sr in ats if (li, sr) not in ours]))

    for li, role in roles.items():
        ln = lines[li]; items = []
        for k in range(ln['n']):
            if role[k] is not None and role[k] != 'deferred': items.append((ln['s'][k], 'sample', k))
        for s, kind, pl in extra[li]:
            # snap onto a sample within 0.3 m
            ks = [k for k in range(ln['n']) if role[k] not in (None, 'deferred') and abs(ln['s'][k] - s) < 0.3]
            if ks: items.append((ln['s'][ks[0]], kind + '@sample', (ks[0], pl)))
            elif _in_region(ln, role, s): items.append((s, kind, pl))
        items.sort(key=lambda t: (t[0], t[1] != 'sample'))
        # chains: break where a sample outside the system (or deferred) lies between two consecutive items
        gaps = [ln['s'][k] for k in range(ln['n']) if role[k] in (None, 'deferred')]
        ch, cur, last_s = [], [], None
        for s, kind, pl in items:
            if kind.endswith('@sample'):
                k, p = pl; var = node_of[(li, k)]
                _attach(rows, var, kind, p, ln, s)
                continue
            if last_s is not None and any(last_s + 0.01 < q < s - 0.01 for q in gaps): ch.append(cur); cur = []
            if kind == 'sample':
                var = newvar(li, s); node_of[(li, pl)] = var
                r = role[pl]
                if r in ('meas', 'dem', 'surface', 'rule', 'handover'): rows.append(({var: 1.0 / SIG_MEAS}, targets[li][pl] / SIG_MEAS, r))
            else:
                var = newvar(li, s); _attach(rows, var, kind, pl, ln, s)
            cur.append((s, var)); last_s = s
        if cur: ch.append(cur)
        chains[li] = ch
    # node vars at join stations (on samples or inserted): find the var nearest the station on each line
    def var_at(li, s):
        best = None
        for c in chains.get(li, []):
            for ss, v in c:
                if abs(ss - s) < 0.31 and (best is None or abs(ss - s) < best[0]): best = (abs(ss - s), v)
        return None if best is None else best[1]
    open_into = []; join_log = []; overridden = []; suspect = []
    for node, ours, others in join_rows:
        vs = [var_at(li, sr) for li, sr in ours]; vs = list(dict.fromkeys(v for v in vs if v is not None))
        for v in vs[1:]: rows.append(({vs[0]: 1 / SIG_TIE, v: -1 / SIG_TIE}, 0.0, 'tie'))
        pinned = any(abs(sr - ps) <= JOIN_PIN for li, sr in ours for ps, kind, pl in extra[li] if kind == 'pin')
        for li2, sr2 in others:
            h2 = None if pinned else _measured_at(lines[li2], sr2)
            if pinned: overridden.append(dict(node=node, line=lines[li2]['id'], road=lines[li2]['name'] or lines[li2]['hwy']))
            if h2 is not None and vs:
                rows.append(({vs[0]: 1 / SIG_MEAS}, h2 / SIG_MEAS, 'join')); join_log.append(dict(node=node, line=lines[li2]['id'], h=round(h2, 2), vars=vs))
                # a join that pulls far from this road's own nearest measurement is suspect (the other road's reading may be a
                # deck over it): reported, not dropped; a pin within JOIN_PIN m overrides it
                li0, sr0 = ours[0]; ln0 = lines[li0]
                near = [(abs(ln0['s'][k] - sr0), ln0['h'][k]) for k in range(ln0['n']) if _measured(ln0, k) and not ln0['unit'][k] and abs(ln0['s'][k] - sr0) <= 40]
                if near and abs(min(near)[1] - h2) > JOIN_SUSPECT:
                    suspect.append(dict(node=node, road=lines[li2]['name'] or lines[li2]['hwy'], h=round(h2, 2), own=round(min(near)[1], 2), line=ln0['id'], s=sr0))
            elif vs and not pinned: open_into.append(dict(node=node, road=lines[li2]['name'] or lines[li2]['hwy'], line=lines[li2]['id']))
    # curvature
    for li, ch in chains.items():
        for c in ch:
            for t in range(1, len(c) - 1):
                (sa, va), (sb, vb), (sc, vc) = c[t - 1], c[t], c[t + 1]
                d1, d2 = max(sb - sa, 0.05), max(sc - sb, 0.05)
                w = 1.0 / SIG_CURV
                rows.append(({va: w / d1, vb: -w / d1 - w / d2, vc: w / d2}, 0.0, 'curv'))
    nV = len(V)
    if nV == 0:
        return _empty(uid, U, mine, pins_ignored)
    # float pull (only matters where nothing is fixed)
    for v, (li, s) in enumerate(V):
        ln = lines[li]; g = np.interp(s, ln['s'], [q if q is not None else np.nan for q in ln['dem']])
        if np.isfinite(g): rows.append(({v: 1 / SIG_FLOAT}, g / SIG_FLOAT, 'float'))
    I, J, X, B = [], [], [], []
    for r, (cs, rhs, _) in enumerate(rows):
        for v, c in cs.items(): I.append(r); J.append(v); X.append(c)
        B.append(rhs)
    A = sp.csr_matrix((X, (I, J)), shape=(len(rows), nV)); B = np.asarray(B)
    AtA = (A.T @ A).tocsc() + sp.identity(nV) * 1e-12
    h = spsolve(AtA, A.T @ B)
    fixed_any = np.zeros(nV, bool)
    for cs, rhs, kind in rows:
        if kind in ('meas', 'dem', 'surface', 'rule', 'handover', 'pin', 'join'):
            for v in cs: fixed_any[v] = True
    # a chain tied (same OSM node) to a chain with something fixed is held there too: the tie node counts as fixed for the
    # open-end guard (a released portal reading hands its end to the road it joins)
    chain_of = {v: (li, ci) for li, ch in chains.items() for ci, c in enumerate(ch) for _, v in c}
    ties = [tuple(cs) for cs, rhs, kind in rows if kind == 'tie']
    for _ in range(8):
        anch = {chain_of[v] for v in range(nV) if fixed_any[v] and v in chain_of}
        grew = False
        for va, vb in ties:
            for x, y in ((va, vb), (vb, va)):
                if not fixed_any[x] and chain_of.get(y) in anch: fixed_any[x] = True; grew = True
        if not grew: break
    R = _report(D, uid, U, dict(E, lines=lines), mine, roles, chains, V, h, rows, node_of, pins_used, pins_ignored, open_into, fixed_any, [dict(j, vars=None, at=V[j['vars'][0]]) for j in join_log], overridden, suspect, rule_on=bool(rule), reopened=reopened)
    R['handover'] = handover; R['released'] = [a['id'] for a in mine if a['kind'] == 'release']
    return R


CLAIM_KINDS = ('level', 'use-dem', 'defer-to-game')


def _own(lines, mine, joins=()):
    """copies of the lines whose `unit` flag also covers the samples this unit's answers claim: measured samples no other unit
    owns (state ground / seen / eased), inside an answer's stretch and joined to one of this unit's runs through unit or claimed
    samples. A level answer (under / over) claims only readings of something over the road (a deck reading, or > 2 m over the
    DEM), or a lone reading (one or two measured samples with unresolved samples on both sides: inside a hidden
    stretch it reads what is over the road, e.g. the street over a tunnel portal): the answer says the scan's reading there is
    what is over the road, not the road. `unit0` keeps the original flags."""
    out = []
    rels = [a for a in mine if a['kind'] == 'release']
    for ln in lines:
        rel = _rel_flags(ln, rels)
        if not ln['in_unit']:
            out.append(dict(ln, rel=rel, unit0=ln['unit']) if any(rel) else ln); continue
        own = list(ln['unit']); n = ln['n']
        ok = [False] * n
        for k in range(n):
            if own[k] or ln['state'][k] not in (1, 2, 3): continue
            if rel[k]: ok[k] = True; continue   # (released: the owner says this reading is not this road; it joins the run)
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
                if ln['unit'][k]: prev = True
                elif ok[k] and prev: own[k] = True
                else: prev = False
        out.append(dict(ln, unit=own, unit0=ln['unit'], rel=rel))
    if rels: _claim_through_joins(out, joins)
    return out


REL_CLAIM = (1, 2, 3)   # states a release may hand to a unit (another unit's mixed / hidden samples stay that unit's)


def _claim_through_joins(lines, joins):
    """a released stretch that starts at an OSM node inside one of this unit's runs, on a road with nothing of this unit,
    joins the unit (the fixed end moves out along that road) unless it also touches another unit's unresolved samples
    along its road (then it is that unit's to solve; here it only stops counting as a measurement)"""
    for _ in range(4):
        grew = False
        for j in joins:
            ats = [(li, sr) for li, sr in j['at']]
            if not any(_own_at(lines[li], sr) for li, sr in ats): continue
            for li, sr in ats:
                ln = lines[li]; rel = ln.get('rel')
                if not rel or not any(rel): continue
                ks = [k for k in range(ln['n']) if abs(ln['s'][k] - sr) <= NODE_NEAR and rel[k] and not ln['unit'][k] and ln['state'][k] in REL_CLAIM]
                if not ks: continue
                a = b = ks[0]
                while a - 1 >= 0 and rel[a - 1] and not ln['unit'][a - 1] and ln['state'][a - 1] in REL_CLAIM: a -= 1
                while b + 1 < ln['n'] and rel[b + 1] and not ln['unit'][b + 1] and ln['state'][b + 1] in REL_CLAIM: b += 1
                other = lambda q: 0 <= q < ln['n'] and not ln['unit'][q] and ln['state'][q] in UNIT_STATES_ANY
                if other(a - 1) or other(b + 1): continue
                own = list(ln['unit'])
                for k in range(a, b + 1): own[k] = True
                lines[li] = dict(ln, unit=own, unit0=ln.get('unit0', ln['unit']), in_unit=True); grew = True
        if not grew: break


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


def _empty(uid, U, mine, pins_ignored):
    return dict(uid=uid, lines={}, runs=[], crossings=[], answers=[a['id'] for a in mine], pins_ignored=pins_ignored, warnings=[], summary={}, handover=[], released=[])


def _report(D, uid, U, E, mine, roles, chains, V, h, rows, node_of, pins_used, pins_ignored, open_into, fixed_any, JL=(), overridden=(), suspect=(),
            rule_on=False, reopened=()):
    lines = E['lines']
    # the open-end guard: past the last fixed node of a chain (measured, pinned, joined, a target) a run carries on at the grade
    # it arrives with for at most OPEN_HOLD m; beyond that it is not solved ("needs a pin at the far end"). A chain with nothing
    # fixed is not solved at all.
    cut = set(); open_cut = []
    for li, ch in chains.items():
        for c in ch:
            fx = [q for q, v in c if fixed_any[v]]
            lo, hi = (min(fx) - OPEN_HOLD, max(fx) + OPEN_HOLD) if fx else (None, None)
            bad = [(q, v) for q, v in c if lo is None or q < lo - 0.01 or q > hi + 0.01]
            if bad:
                cut.update(v for _, v in bad)
                open_cut.append(dict(line=lines[li]['id'], s0=round(min(q for q, _ in bad), 1), s1=round(max(q for q, _ in bad), 1), nothing_fixed=not fx))
    # final profile per line: measured where measured (and not the unit's), solved on unit samples
    out_lines = {}
    final = {}
    for li, ln in enumerate(lines):
        f = [ln['h'][k] if _measured(ln, k) and not ln['unit'][k] else None for k in range(ln['n'])]
        role = roles.get(li)
        if role:
            for k in range(ln['n']):
                if (li, k) in node_of and ln['unit'][k] and role[k] != 'deferred' and node_of[(li, k)] not in cut: f[k] = round(float(h[node_of[(li, k)]]), 2)
        final[li] = f
        if role:
            nodes = sorted([(s, round(float(h[v]), 3)) for v, (l2, s) in enumerate(V) if l2 == li and v not in cut])
            misfit = max([abs(float(h[node_of[(li, k)]]) - ln['h'][k]) for k in range(ln['n']) if role[k] == 'meas' and (li, k) in node_of] or [0.0])
            out_lines[ln['id']] = dict(final=f, role=role, nodes=nodes, meas_misfit_m=round(misfit, 3), unit=[bool(q) for q in ln['unit']])
        else:
            out_lines[ln['id']] = dict(final=f)       # (not in this unit's system: what it leans on, for the scene view)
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
            fixed = any(fixed_any[node_of[(li, k)]] for k in range(a, b + 1) if (li, k) in node_of) or any(
                fixed_any[v] for v, (l2, s) in enumerate(V) if l2 == li and run['s0'] - 0.5 <= s <= run['s1'] + 0.5)
            ws = sorted({ln['way'][k] for k in range(a, b + 1)})
            pins_here = [p for p in pins_used if station(ln, p['way'], p['at_m']) is not None and run['s0'] - 0.5 <= station(ln, p['way'], p['at_m']) <= run['s1'] + 0.5]
            vals = [q for q in f[a:b + 1] if q is not None]
            ends = [f[j] for j in (a - 1, b + 1) if 0 <= j < ln['n'] and f[j] is not None]
            hump = max(0.0, max(vals) - max(ends), min(ends) - min(vals)) if vals and len(ends) == 2 else None
            R = dict(line=ln['id'], name=ln['name'] or ln['hwy'], ways=ws, hump_m=None if hump is None else round(hump, 2), s0=ln['s'][a], s1=ln['s'][b], len_m=round(ln['s'][b] - ln['s'][a] + 5, 1),
                     max_grade_pct=round(100 * g, 2), grade_at=gat, min_gap_m=None if gap is None else round(gap, 2), gap_at=gap_at,
                     deferred=deferred, pins=len(pins_here), fixed=bool(fixed),
                     h_range=[min([q for q in f[a:b + 1] if q is not None] or [None] if f[a:b + 1] else [None]) if any(q is not None for q in f[a:b + 1]) else None,
                              max([q for q in f[a:b + 1] if q is not None]) if any(q is not None for q in f[a:b + 1]) else None],
                     warn=[])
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
            j = min(k, q2); ff = final[li]
            cand = [(ff[q], math.hypot(X[q] - x, Z[q] - z)) for q in {k, q2} if ff[q] is not None]
            if not cand: continue
            wsum = sum(1 / (c[1] + 0.1) for c in cand); hh = sum(c[0] / (c[1] + 0.1) for c in cand) / wsum
            solved = bool(roles.get(li)) and any(ln['unit'][q] for q in {k, q2})
            if best is None or min(d) < best[2]: best = (hh, solved, min(d), ln['name'] or ln['hwy'], li)
        return best
    unit_ways = {w for li in roles for w in lines[li]['way']}
    cr = []
    for c in E['crossings']:
        if c['a'] not in unit_ways and c['b'] not in unit_ways: continue
        A_, B_ = h_of(c['a'], c['x'], c['z']), h_of(c['b'], c['x'], c['z'])
        if A_ is None or B_ is None: continue
        if not (A_[1] or B_[1]): continue          # neither side is this unit's solve: not ours to report
        hi, lo = (A_, B_) if A_[0] >= B_[0] else (B_, A_)
        over = c['a'] if A_[0] >= B_[0] else c['b']
        R = dict(a=c['a'], b=c['b'], x=c['x'], z=c['z'], h_a=round(A_[0], 2), h_b=round(B_[0], 2), gap_m=round(hi[0] - lo[0], 2), over=over,
                 over_name=hi[3], under_name=lo[3], osm_over=c.get('over'), warn=[])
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
                            if worst is None or gp < worst[0]: worst = (gp, ln['s'][k], ln['id'], w, rel, ln['x'][k], ln['z'][k])
            R = dict(answer=a['id'], kind='order', min_gap_m=mg, worst_m=None if worst is None else round(worst[0], 2), warn=[])
            if worst is not None:
                R.update(at_line=worst[2], at_s=worst[1], with_way=worst[3], rel=worst[4], x=worst[5], z=worst[6])
                if worst[0] < mg: R['warn'].append(f'{worst[0]:.1f} m {worst[4]} way {worst[3]} (answer asks >= {mg} m)')
            level.append(R)
        if L.get('one_deck'):
            ws = set(w for st in a.get('stretches', []) for w in [st['way']])
            pts = [(ln['x'][k], ln['z'][k], final[li][k], ln['way'][k]) for li, ln in enumerate(lines) for k in range(ln['n'])
                   if ln['way'][k] in ws and final[li][k] is not None and ln['unit'][k]]
            dmax = 0.0
            for x, z, hh, w in pts:
                o = [(math.hypot(x - x2, z - z2), h2) for x2, z2, h2, w2 in pts if w2 != w]
                o = [q for q in o if q[0] < 30]
                if o: dmax = max(dmax, abs(hh - min(o)[1]))
            R = dict(answer=a['id'], kind='one_deck', max_step_m=round(dmax, 2), warn=[] if dmax <= 0.3 else [f'the two directions differ by {dmax:.2f} m (one deck)'])
            level.append(R)
    for R in runs + cr + level:
        for w in R['warn']: warnings.append(dict(where=R.get('name') or R.get('over_name') or R.get('answer'), what=w))
    names = {ln['id']: ln['name'] or ln['hwy'] for ln in lines}
    for j in suspect:
        warnings.append(dict(where=names.get(j['line'], ''), what=f"its join with {j['road']} pulls it to {j['h']:.1f} m, {abs(j['h'] - j['own']):.1f} m off its own measured {j['own']:.1f} m nearby (a deck reading?): a pin there overrides it"))
    summ = dict(runs=len(runs), max_grade_pct=max([abs(r['max_grade_pct']) for r in runs if not r['deferred']] or [0]),
                min_gap_m=min([r['min_gap_m'] for r in runs if r['min_gap_m'] is not None and not r['deferred']] + [c['gap_m'] for c in cr if c['gap_m'] > 0.5] or [None]) if (runs or cr) else None,
                warnings=len(warnings), deferred_runs=sum(1 for r in runs if r['deferred']))
    return dict(uid=uid, status=U.get('status', 'open'), resolved_by=U.get('resolved_by'), rule_applied=bool(rule_on), reopened=list(reopened),
                use_over=CFG['use_over'], open_cut=open_cut, lines=out_lines, runs=runs, joins_used=JL, joins_overridden=list(overridden), joins_suspect=list(suspect), crossings=cr, level=level, answers=[a['id'] for a in mine],
                pins_used=pins_used, pins_ignored=pins_ignored, open_into=open_into, warnings=warnings, summary=summ)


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
