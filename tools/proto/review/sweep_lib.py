"""Sweep harness: solve a review place in-process on a scratch answers list and measure the result.

    import sweep_lib as S
    D = S.load()                       # data.Data() on the current snapshot
    A0 = S.owner_answers()             # answers.json (read-only)
    M = S.assess(D, 'R0869', A0)       # the place's solve, measured
    M = S.assess(D, 'R0869', A0 + [candidate answers])

assess() returns, for the place's own runs in its solve group: steepest grade, clearance, hump, warnings, the heights
either side of each run, and how far the solve sits from three references where they exist: today's game height line
(game_h within 8 m, units.py _game_match), the checked DEM where the road is open to the sky (no deck layer over it), and
the scan's deck readings (the road's own deck reading or a deck layer within 1.5 m of the solve).
Nothing here writes to the snapshot or to answers.json.
"""
import hashlib, json, math, os, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import data, solve_unit, answers as ANS

GRADE = 100 * solve_unit.GRADE_MAX       # 8 %
GAP = solve_unit.GAP_MIN                 # 4.3 m


def load():
    return data.Data()


def owner_answers():
    return [ANS.validate(dict(a)) for a in ANS.load(HERE / 'answers.json')['answers']]


def snapshot_identity(D=None):
    """what the proposals were computed on: the snapshot's time stamp, a hash over the files the solve reads (size + mtime of
    each), and a hash of the review code"""
    snap = Path(D.snap if D is not None else data.SNAP)
    ts = (snap / 'SNAPSHOT_TIME').read_text().strip() if (snap / 'SNAPSHOT_TIME').exists() else ''
    h = hashlib.sha1()
    for p in sorted(snap.rglob('*')):
        if p.is_file() and 'ground/checked' not in str(p):
            st = p.stat(); h.update(f'{p.relative_to(snap)}:{st.st_size}:{int(st.st_mtime)}\n'.encode())
    c = hashlib.sha1()
    for f in ('solve_unit.py', 'data.py', 'answers.py'):
        c.update((HERE / f).read_bytes())
    return dict(snapshot=str(snap), snapshot_time=ts, snapshot_hash=h.hexdigest()[:16], code_hash=c.hexdigest()[:16],
                answers_hash=hashlib.sha1((HERE / 'answers.json').read_bytes()).hexdigest()[:16])


def open_road_units(D):
    return [u for u in D.units() if u.get('status', 'open') == 'open']


# ---------------------------------------------------------------------------------------------------------------- solve
def solve(D, uid, A):
    members = solve_unit.group_of(D, uid, A)
    GR = solve_unit.solve_group(D, members, A)
    return members, GR


def _arr(D, key, g0, g1):
    return D.O[key][g0:g1]


def run_profile(D, GR, r, pad=6):
    """samples of a run plus up to 6 either side: global index, station, final, measured h, dem, game, deck layers, flags"""
    lid = r['line']; road, i0, n = GR['meta'][lid]; L = GR['lines'][lid]; f = L['final']
    a, b = r['gi'][0] - i0, r['gi'][1] - i0
    lo, hi = max(0, a - pad), min(n - 1, b + pad)
    ks = list(range(lo, hi + 1)); gs = [i0 + k for k in ks]
    O = D.O; X = D.X
    def col(key):
        v = O[key][gs].astype(float); return [None if not math.isfinite(q) else float(q) for q in v]
    dt = [None if not math.isfinite(q) else float(q) for q in np.where(np.isfinite(O['dc_top'][gs]), O['dc_top'][gs], O['d_top'][gs])]
    dl = [None if not math.isfinite(q) else float(q) for q in np.where(np.isfinite(O['dc_low'][gs]), O['dc_low'][gs], O['d_low'][gs])]
    gm = [float(X['game_h'][g]) if X['game_d'][g] <= 8 and math.isfinite(float(X['game_h'][g])) else None for g in gs]
    gg = [None if not math.isfinite(q) else float(q) for q in np.where(np.isfinite(O['g_c'][gs]), O['g_c'][gs], O['g_b'][gs])]
    return dict(g=gs, k=ks, a=a, b=b, s=[float(D.s[g]) for g in gs], final=[f[k] for k in ks], h=col('h'), verdict=[int(O['verdict'][g]) for g in gs],
                dem=col('dem'), game=gm, deck_top=dt, deck_low=dl, ground=gg, tag=[int(D.cls[g]) for g in gs], layer=[int(O['L'][g]) for g in gs],
                state=[int(X['state'][g]) for g in gs], over=[int(X['over'][g]) for g in gs],
                dropped=[float(X['h_over'][g]) if math.isfinite(float(X['h_over'][g])) else None for g in gs],
                own=[lo + j >= a and lo + j <= b for j in range(len(ks))], role=L.get('role')[lo:hi + 1] if L.get('role') else None)


def _dev(P, key, own_only=True, pred=None):
    """max |final - reference| over the run's own samples where the reference exists (and pred holds)"""
    best = None
    for j in range(len(P['g'])):
        if own_only and not P['own'][j]: continue
        f, r = P['final'][j], P[key][j]
        if f is None or r is None: continue
        if pred and not pred(P, j): continue
        d = abs(f - r)
        if best is None or d > best: best = d
    return None if best is None else round(best, 2)


def _open_sky(P, j):
    f = P['final'][j]
    for q in (P['deck_top'][j], P['deck_low'][j]):
        if q is not None and f is not None and q - f >= solve_unit.OVER_MIN: return False
    return P['tag'][j] in (0, 1)


def _deck_dev(P):
    """per own sample with deck evidence: distance to the nearest deck surface (own deck reading, deck layers); max"""
    best, n = None, 0
    for j in range(len(P['g'])):
        if not P['own'][j] or P['final'][j] is None: continue
        c = [q for q in ((P['h'][j] if P['verdict'][j] == 2 else None), P['deck_top'][j], P['deck_low'][j]) if q is not None]
        if not c: continue
        n += 1; d = min(abs(q - P['final'][j]) for q in c)
        if best is None or d > best: best = d
    return (None if best is None else round(best, 2)), n


def assess(D, uid, A, members=None):
    """the place's solve with answers A, measured (see the module doc)"""
    members, GR = solve(D, uid, A)
    runs = []
    for r in GR['runs']:
        if r['uid'] != uid: continue
        P = run_profile(D, GR, r)
        dd, nd = _deck_dev(P)
        ends = []
        for j in (P['a'] - (P['k'][0]) - 1, P['b'] - P['k'][0] + 1):
            ends.append(P['final'][j] if 0 <= j < len(P['final']) else None)
        runs.append(dict(name=r['name'], ways=r['ways'], gi=r['gi'], len_m=r['len_m'], grade=r['max_grade_pct'], gap=r['min_gap_m'], hump=r['hump_m'],
                         deferred=r['deferred'], fixed=r['fixed'], warn=list(r['warn']), ends=ends,
                         dev_game=_dev(P, 'game'), dev_dem_open=_dev(P, 'dem', pred=_open_sky), dev_deck=dd, n_deck=nd,
                         dev_dem=_dev(P, 'dem')))
    warns = [w['what'] for w in GR['warnings'] if w.get('uid') == uid]
    cr = [c for c in GR['crossings'] if uid in c['uids']]
    steep = max([abs(r['grade']) for r in runs if not r['deferred']] or [0.0])
    return dict(uid=uid, members=list(members), runs=runs, warnings=warns, steepest_pct=round(steep, 2),
                min_gap=min([r['gap'] for r in runs if r['gap'] is not None] + [c['gap_m'] for c in cr if c['gap_m'] > 0.5] or [None]),
                crossings=[dict(a=c['a'], b=c['b'], gap=c['gap_m'], over=c['over'], osm_over=c['osm_over'], warn=c['warn']) for c in cr],
                suspect=[j for j in GR['joins_suspect'] if j.get('uid') == uid], matches=GR.get('matches', []), level=GR.get('level', []),
                pin_conflicts=GR.get('pin_conflicts', []), GR=GR)


def warn_kind(w):
    if w.startswith('grade'): return 'grade'
    if 'under the deck' in w: return 'clearance'
    if 'between the two roads' in w: return 'crossing-gap'
    if 'same level' in w: return 'crossing-same'
    if 'contradicts OSM' in w: return 'osm-order'
    if w.startswith('hump'): return 'hump'
    if 'needs a height' in w: return 'no-height'
    if 'open end' in w: return 'open-end'
    if 'its join with' in w: return 'join-suspect'
    if 'differ by' in w: return 'match-diff'
    if 'junction ask' in w: return 'pin-conflict'
    return 'other'


def brief(M):
    """the before / after block of a proposal"""
    return dict(steepest_pct=M['steepest_pct'], warnings=M['warnings'], min_gap_m=M['min_gap'])
