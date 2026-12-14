"""Stage 1 (observed), part 2: per census group and per crossing, what the scan settles, and a disposition for each group.

Reads: observed/observed.npz (part 1), the census (network/census.json, view/groups.json outlines, levels.pkl, crossings) and the
CSCL centrelines (for the census cross-check's "CSCL same level" crossings, recomputed here the same way as crosscheck.py).

A group's samples: samples of its ways (census `ways`) inside its outline. Along each road, a NOT-SEEN RUN is a maximal stretch of
samples whose verdict is hidden or no-data; its ends are the measured samples either side. A run that reaches a road's end
continues (one hop) into the other roads that end at that node, up to their first measured sample.

Disposition (first that applies; conservative):
  decide   post-scan structure (census post_scan is a candidate: NBI year built >= 2017 or OSM construction tags; it stands only
           where the 2017 scan contradicts a deck run of it along its length, see post_scan_check), any tunnel sample, stacked
           hidden levels (two hidden roads on different tag levels within STACK_R m, or a hidden deck under a deck), a not-seen run
           with an unmeasured end, a run longer than EASE_MAX, a run whose implied grade is implausible (> GRADE_MAX, or more than
           GRADE_BREAK off the measured grade either side), or a contradiction (two surfaces mixed on one road: a jump > 1 m
           between consecutive measured samples; a deck tag whose whole deck the scan shows as ground at the DEM)
  no-data  no-data length (outside the fetched point zones, zone cuts) > NODATA_SHARE of the group's structure length
  ease     every not-seen run passes the rules above
  settled  nothing not-seen at all
Rule sets (RULES env, default v2; RULES=v1 reproduces the first run, kept in observed/rules_v1/):
  v1  as above.
  v2  two over-cautious rules loosened, the rest unchanged:
      (a) junction hop through side joins: a run that reaches a road end where no other road ENDS with a measured sample (the
          one-hop rule) is also tied through the junction node itself: every other way that passes through that OSM node (a T or
          side join; same node = same surface), walking both ways along its road from the node to the first measured sample
          (<= 2 EASE_MAX). Only shared OSM nodes count, never roads that merely pass nearby (they may be on another level).
      (b) deck tag on a ground road: a deck-tag run the scan shows as ground (>= 80% seen-ground, >= 15 m) is a tag correction,
          not a decision, when the ground it sees is the bare earth: |h - DEM| median <= 0.3 m and max <= 1.0 m over its
          seen-ground samples, no 1 m jump on it, and no structure overhead (class-1 points > 4.5 m over the DEM on < 20% of its
          samples). It is recorded in tag_corrections; otherwise it stays a decide reason.
Post-scan check (2026-12-13; replaces "the whole census group is post-scan"): each deck-tagged run of a candidate group is
judged from the scan along its length (post_scan_check): 'seen' where the scan sees the deck along it (whatever NBI says: NBI
year built also marks replaced decks on old alignments), 'contradicted' where the road model (OSM bridge tags, the 2022 city
structure polygons) says deck and the 2017 points show none over >= PS_RUN m (or >= PS_SHARE of it): the old ground at the DEM,
points but no deck, or a different surface (a > 1 m jump); 'unclear' (stays post-scan, open) with points on < PS_DATA of it.
Only the samples of contradicted and unclear runs are post-scan (observed/post_scan.npy); a cleared group takes the kind it
would have without the candidate (census kind_if_not_post_scan). A contradicted run is never a v2b tag correction.
Output: observed/observed_groups.json, observed/observed_groups_report.json, observed/dispositions.txt, observed/view/obs.json,
observed/post_scan.npy.
Run: <venv python> -I observed_groups.py
"""
import json, math, os, pickle, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon, Point, LineString

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402

NET = city.ROOT / 'network'; OUT = city.ROOT / os.environ.get('OBS_DIR', 'observed')   # (OBS_DIR: a side run's directory)
NYC = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']
EASE_MAX = float(os.environ.get('EASE_MAX', 60))   # m between measured ends
GRADE_MAX = 0.08          # implied grade across a run
GRADE_BREAK = 0.04        # implied grade vs the measured grade just outside each end
STACK_R = 4.0             # m: hidden samples of two roads this close in plan, on different tag levels = stacked hidden levels
NODATA_SHARE = 0.25
DISP = ['settled', 'ease', 'decide', 'no-data']
RULES = os.environ.get('RULES', 'v2')
PS_RUN = 25.0             # m: a stretch of a candidate post-scan deck run this long where the scan shows no deck confirms it
PS_SHARE = 0.3            # ... or this share of its scanned samples (and >= PS_MIN m)
PS_MIN = 15.0
PS_END = 20.0             # m: no-deck samples at a deck run's ends up to this long are the tag end vs the abutment, not evidence
PS_DATA = 0.5             # a deck run with scan points on less than this share of it cannot be judged: it stays a candidate (open)


def post_scan_check(seg, O, v, h, dem, s22):
    """one deck run (sample range on one road, tag class deck) of a census post_scan candidate, judged from the 2017 scan along
    its length. Returns a record with verdict 'seen' (the scan sees the deck along it: not post-scan, whatever NBI says),
    'contradicted' (the scan shows no deck where the road model says deck: the old ground or pavement at the DEM, points but no
    deck, or a different surface: a > 1 m jump) or 'unclear' (scan points on < PS_DATA of it; stays open)."""
    vv = v[seg]; data = vv != 0; jm = O['jump'][seg]
    with np.errstate(invalid='ignore'): at_dem = (vv == 1) & (np.abs(h[seg] - dem[seg]) <= 1.0)
    bad = data & ((vv != 2) | jm)
    q = np.flatnonzero(data); bq = bad[q]
    # (the tag's ends: no-deck samples at either end up to PS_END are the abutment, when the scan sees deck further in)
    lead = int(np.argmax(~bq)) if (~bq).any() else len(bq); trail = int(np.argmax(~bq[::-1])) if (~bq).any() else len(bq)
    if (~bq).any():
        if lead * 5 <= PS_END: bq[:lead] = False
        if trail * 5 <= PS_END: bq[len(bq) - trail:] = False
    best = cur = 0
    for b_ in bq: cur = cur + 1 if b_ else 0; best = max(best, cur)
    n_bad = int(bq.sum()); nd = int(data.sum())
    rec = dict(i0=int(seg[0]), i1=int(seg[-1]), len_m=5.0 * len(seg), scanned_share=round(float(data.mean()), 2), deck_seen_share=round(float(((vv == 2) & ~jm).sum() / max(nd, 1)), 2),
               no_deck_m=5.0 * n_bad, longest_no_deck_m=5.0 * best, old_ground_at_dem_m=5.0 * int((at_dem & bad).sum()), points_no_deck_m=5.0 * int(((vv == 3) & bad).sum()),
               jumps=int(jm.sum()), in_2022_structure=round(float(s22.mean()), 2) if s22 is not None else None)
    if data.mean() < PS_DATA: rec['verdict'] = 'unclear'; rec['why'] = f'scan points on {100 * data.mean():.0f}% of it'
    elif 5.0 * best >= PS_RUN or (n_bad / max(nd, 1) >= PS_SHARE and 5.0 * n_bad >= PS_MIN):
        rec['verdict'] = 'contradicted'
        kinds = [k for k, m_ in (('the old ground at the DEM', rec['old_ground_at_dem_m']), ('points but no deck', rec['points_no_deck_m']), ('a different surface (jumps)', 5 * rec['jumps'])) if m_ > 0]
        rec['why'] = f"no deck in the 2017 scan over {rec['no_deck_m']:.0f} m (longest {rec['longest_no_deck_m']:.0f} m): " + ', '.join(kinds)
    elif n_bad and 5.0 * len(seg) < PS_MIN and not ((vv == 2) & ~jm).any():
        rec['verdict'] = 'unclear'; rec['why'] = 'too short to judge, no deck seen'
    else: rec['verdict'] = 'seen'; rec['why'] = f"the scan sees the deck along it ({100 * rec['deck_seen_share']:.0f}% of its scanned samples)"
    return rec


def load():
    O = dict(np.load(OUT / 'observed.npz')); S = np.load(NET / 'samples.npz')
    for k in ('x', 'z', 'cls', 'hidden'): O[k] = S[k]
    O['s'] = S['s']
    P = pickle.load(open(NET / 'levels.pkl', 'rb'))
    C = json.load(open(NET / 'census.json')); G = {g['id']: g for g in json.load(open(NET / 'view' / 'groups.json'))}
    return O, P, C, G


def road_index(O):
    road = O['road']; st = np.r_[0, np.flatnonzero(np.diff(road)) + 1]; en = np.r_[st[1:], len(road)]
    return st, en


def runs_of(O, st, en, ways, roads):
    """every not-seen run on every road: dict with sample range, ends, lengths, grades. Junction hop for open ends."""
    v, h, s, road = O['verdict'], O['h'], O['s'].astype(np.float64), O['road']
    ns = (v == 0) | (v == 3); meas = (v == 1) | (v == 2)
    # road endpoints -> roads (node identity by the end sample's coordinates, 0.05 m)
    key = lambda i: (round(float(O['x'][i]) * 20), round(float(O['z'][i]) * 20))
    ends = collections.defaultdict(list)
    for r, (a, b) in enumerate(zip(st, en)): ends[key(a)].append((r, +1)); ends[key(b - 1)].append((r, -1))
    if RULES == 'v2':   # (rule v2a: OSM node -> the ways through it, and each road's end nodes)
        through = collections.defaultdict(list)
        for i, w in enumerate(ways):
            for k, n in enumerate(np.asarray(w['nidx']).tolist()): through[n].append((i, k))
        road_of_way = np.empty(len(ways), np.int64)
        for r, seq in enumerate(roads):
            for i, _ in seq: road_of_way[i] = r
        def end_node(r, d):
            i, fwd = roads[r][0] if d == 1 else roads[r][-1]
            nn = np.asarray(ways[i]['nidx']); return int(nn[0] if (fwd == (d == 1)) else nn[-1])
        wi_ = O['wi']; xs, zs = O['x'], O['z']
        def walk_from(r2, i_near, dist_cap):
            """from sample i_near of road r2 both ways to the first measured sample: (distance, height, index) or None"""
            a, b = st[r2], en[r2]; best = None
            for step in (1, -1):
                j = i_near
                while a <= j < b and abs(s[j] - s[i_near]) <= dist_cap:
                    if meas[j]:
                        dd = abs(s[j] - s[i_near])
                        if best is None or dd < best[0]: best = (dd, float(h[j]), int(j))
                        break
                    j += step
            return best
        def side_hop(r, d):
            """rule v2a: the other ways through road r's end node (d=+1 start, -1 end)"""
            n = end_node(r, d); best = None
            for i2, k in through.get(n, []):
                r2 = int(road_of_way[i2])
                if r2 == r: continue
                ii = np.flatnonzero(wi_[st[r2]:en[r2]] == i2) + st[r2]
                if not len(ii): continue
                w2 = ways[i2]; q = (float(w2['x'][k]), float(w2['z'][k]))
                dq = np.hypot(xs[ii] - q[0], zs[ii] - q[1]); j0 = int(ii[np.argmin(dq)])
                got = walk_from(r2, j0, EASE_MAX * 2)
                if got and (best is None or got[0] + dq.min() < best[0]): best = (got[0] + float(dq.min()), got[1], got[2])
            return best
    def walk(r, d):
        """from road r's start (d=+1) or end (d=-1) inward: (distance to first measured sample, its height, its index) or None"""
        a, b = st[r], en[r]; idx = range(a, b) if d == 1 else range(b - 1, a - 1, -1)
        s0 = s[a] if d == 1 else s[b - 1]
        for i in idx:
            if meas[i]: return abs(s[i] - s0), float(h[i]), i
            if abs(s[i] - s0) > EASE_MAX * 2: return None
        return None
    out = []
    edge = np.flatnonzero(ns & ~np.r_[False, ns[:-1] & (road[1:] == road[:-1])])
    for i0 in edge:
        i1 = i0
        while i1 + 1 < len(v) and ns[i1 + 1] and road[i1 + 1] == road[i0]: i1 += 1
        r = int(road[i0]); a, b = st[r], en[r]
        R = dict(i0=int(i0), i1=int(i1), road=r, open=[])
        # start end
        if i0 > a: R['ha'], R['sa'], R['ia'] = float(h[i0 - 1]), float(s[i0 - 1]), int(i0 - 1)
        else:
            best = None
            for r2, d in ends[key(a)]:
                if r2 == r: continue
                w_ = walk(r2, d)
                if w_ and (best is None or w_[0] < best[0]): best = w_
            if best is None and RULES == 'v2':
                best = side_hop(r, +1)
                if best: R['side_hop_a'] = True
            if best: R['ha'], R['sa'], R['ia'] = best[1], float(s[i0]) - best[0], int(best[2]); R['hop_a'] = True
            else: R['open'].append('start')
        if i1 < b - 1: R['hb'], R['sb'], R['ib'] = float(h[i1 + 1]), float(s[i1 + 1]), int(i1 + 1)
        else:
            best = None
            for r2, d in ends[key(b - 1)]:
                if r2 == r: continue
                w_ = walk(r2, d)
                if w_ and (best is None or w_[0] < best[0]): best = w_
            if best is None and RULES == 'v2':
                best = side_hop(r, -1)
                if best: R['side_hop_b'] = True
            if best: R['hb'], R['sb'], R['ib'] = best[1], float(s[i1]) + best[0], int(best[2]); R['hop_b'] = True
            else: R['open'].append('end')
        R['len_m'] = float(s[i1] - s[i0]) + 5.0
        if not R['open']:
            R['gap_m'] = R['sb'] - R['sa']; R['grade'] = (R['hb'] - R['ha']) / max(R['gap_m'], 1.0)
            # measured grade just outside each end (on this road, 3 samples)
            def gout(i, d):   # (over 15 m of measured, jump-free samples outside the end; else unknown)
                j = i + 3 * d
                if not (a <= j < b) or not (a <= i < b): return None
                seg = slice(min(i, j), max(i, j) + 1)
                if not all(meas[seg]) or O['jump'][seg].any(): return None
                return (h[j] - h[i]) / (s[j] - s[i]) if s[j] != s[i] else None
            ga = gout(R['ia'], -1) if not R.get('hop_a') else None; gb = gout(R['ib'], +1) if not R.get('hop_b') else None
            R['grade_a'], R['grade_b'] = ga, gb
        out.append(R)
    return out


def run_ok(R):
    if R['open']: return False, 'unmeasured end (' + '+'.join(R['open']) + ')'
    if R['gap_m'] > EASE_MAX: return False, f"run {R['gap_m']:.0f} m > {EASE_MAX:.0f} m"
    if abs(R['grade']) > GRADE_MAX: return False, f"implied grade {100 * R['grade']:.1f}%"
    for k in ('grade_a', 'grade_b'):
        g = R.get(k)
        if g is not None and abs(g - R['grade']) > GRADE_BREAK: return False, f"grade break {100 * g:.1f}% outside vs {100 * R['grade']:.1f}% across"
    return True, ''


def cscl_same_level(P):
    """the crossings that CSCL puts on the same level (as crosscheck.py section 2): set of crossing indices"""
    from crosscheck import cscl_class, DRIVE_RW
    ways, crossings = P['ways'], P['crossings']
    cs = [(g, p) for g, p in city.shapes('cscl') if p.get('rw_type') in DRIVE_RW and g.geom_type == 'LineString']
    cg = [g for g, _ in cs]; ccls = np.array([cscl_class(p['from_level_code'], p['to_level_code']) for _, p in cs])
    clev = np.array([max(int(p['from_level_code'] or 13), int(p['to_level_code'] or 13)) if ccls[k] != 'unknown' else 13 for k, (_, p) in enumerate(cs)])
    cdir = np.array([(lambda c: (c[-1] - c[0]) / max(np.hypot(*(c[-1] - c[0])), 1e-6))(np.asarray(g.coords)) for g in cg])
    ctree = shapely.STRtree(cg); wid2i = {w['id']: i for i, w in enumerate(ways)}; same = set()
    for ci, cr in enumerate(crossings):
        if cr['over'] is None or ways[cr['ia']]['boro'] not in NYC: continue
        q = shapely.points(cr['x'], cr['z']); lv = {}
        for wi in (cr['ia'], cr['ib']):
            w = ways[wi]; g = LineString(np.c_[w['x'], w['z']]); s = g.project(q)
            a, b = g.interpolate(max(s - 3, 0)), g.interpolate(min(s + 3, g.length))
            d = np.array([b.x - a.x, b.y - a.y]); d /= max(np.hypot(*d), 1e-6)
            cand = [c for c in ctree.query(q, predicate='dwithin', distance=15.0) if abs(float(cdir[c] @ d)) > 0.85]
            if cand: lv[wi] = clev[min(cand, key=lambda c: cg[c].distance(q))]
        if len(lv) < 2: continue
        hi = wid2i[cr['over']]; lo = cr['ib'] if hi == cr['ia'] else cr['ia']
        if lv[hi] == lv[lo]: same.add(ci)
    return same


def main():
    t0 = time.time()
    O, P, C, G = load(); ways, roads = P['ways'], P['roads']
    st, en = road_index(O)
    v, h, wl, cls, dem = O['verdict'], O['h'], O['wlen'], O['cls'], O['dem']
    N = len(v)
    wid2i = {w['id']: i for i, w in enumerate(ways)}
    by_way = collections.defaultdict(list)
    o = np.argsort(O['wi'], kind='stable'); wsorted = O['wi'][o]
    wst = np.searchsorted(wsorted, np.arange(len(ways))); wen = np.searchsorted(wsorted, np.arange(len(ways)), 'right')
    samples_of_way = lambda i: o[wst[i]:wen[i]]
    runs = runs_of(O, st, en, ways, roads)
    run_at = np.full(N, -1, np.int64)
    for k, R in enumerate(runs): run_at[R['i0']:R['i1'] + 1] = k
    print(f'load + {len(runs)} runs {time.time() - t0:.1f}s', flush=True)

    # stacked hidden: hidden samples of two roads on different tag levels within STACK_R (or a hidden deck under a deck)
    from scipy.spatial import cKDTree
    hid = np.flatnonzero(v == 3); T = cKDTree(np.c_[O['x'][hid], O['z'][hid]])
    pr = T.query_pairs(STACK_R, output_type='ndarray')
    a_, b_ = hid[pr[:, 0]], hid[pr[:, 1]]
    m = (O['road'][a_] != O['road'][b_]) & (O['L'][a_] != O['L'][b_])
    stacked = np.zeros(N, bool); stacked[a_[m]] = True; stacked[b_[m]] = True
    stacked |= (v == 3) & (cls == 2) & (O['L'] > 0)
    print(f'stacked hidden samples {stacked.sum()} {time.time() - t0:.1f}s', flush=True)

    same_lvl = cscl_same_level(P)
    print(f'CSCL same-level crossings {len(same_lvl)} {time.time() - t0:.1f}s', flush=True)

    def interp_at(wi, q):
        """the way's own height at the point q: the nearest sample if measured, else eased across its not-seen run (from
        measured ends), else None. Returns (h, how, dist)"""
        ii = samples_of_way(wi)
        if not len(ii): return None, 'no samples', None
        d = np.hypot(O['x'][ii] - q[0], O['z'][ii] - q[1]); k = ii[int(np.argmin(d))]; dd = float(d.min())
        if dd > 8: return None, 'far', dd
        if v[k] in (1, 2): return float(h[k]), 'measured', dd
        R = runs[run_at[k]] if run_at[k] >= 0 else None
        if R is None or R['open']: return None, 'not seen, open run', dd
        t = (float(O['s'][k]) - R['sa']) / max(R['sb'] - R['sa'], 1.0)
        return R['ha'] + t * (R['hb'] - R['ha']), f"eased over {R['gap_m']:.0f} m", dd

    # crossings
    cross_rec = []
    for ci, cr in enumerate(P['crossings']):
        if ways[cr['ia']]['boro'] not in NYC: continue
        q = (cr['x'], cr['z'])
        ha, howa, _ = interp_at(cr['ia'], q); hb, howb, _ = interp_at(cr['ib'], q)
        rec = dict(a=cr['a'], b=cr['b'], x=cr['x'], z=cr['z'], over_tag=cr['over'], flag=cr['flag'], cscl_same=ci in same_lvl,
                   h_a=None if ha is None else round(ha, 2), how_a=howa, h_b=None if hb is None else round(hb, 2), how_b=howb,
                   dem=None)
        if ha is not None and hb is not None:
            gap = ha - hb; rec['gap_m'] = round(abs(gap), 2); rec['over_scan'] = cr['a'] if gap > 0 else cr['b']
            if abs(gap) < 1.0: rec['scan'] = 'same level'
            elif abs(gap) >= 3.0: rec['scan'] = 'separated, tag order confirmed' if cr['over'] == rec['over_scan'] else ('separated' if cr['over'] is None else 'separated, opposite to the tags')
            else: rec['scan'] = 'unclear (1-3 m)'
            rec['both_measured'] = howa == 'measured' and howb == 'measured'
        else: rec['scan'] = 'not measured'
        cross_rec.append(rec)
    cross_at = {(c['a'], c['b']): c for c in cross_rec}
    print(f'crossings {len(cross_rec)} {time.time() - t0:.1f}s', flush=True)

    # deck runs (tag) per road, and the scan's deck extent around each
    deck_runs = []
    isd = cls == 1
    edge = np.flatnonzero(isd & ~np.r_[False, isd[:-1] & (O['road'][1:] == O['road'][:-1])])
    for i0 in edge:
        i1 = i0
        while i1 + 1 < N and isd[i1 + 1] and O['road'][i1 + 1] == O['road'][i0]: i1 += 1
        r = int(O['road'][i0]); a, b = st[r], en[r]
        seen = np.flatnonzero(v[i0:i1 + 1] == 2)
        rec = dict(road=r, i0=int(i0), i1=int(i1), tag_len_m=float(O['s'][i1] - O['s'][i0]) + 5, seen_deck_share=round(len(seen) / (i1 - i0 + 1), 3),
                   seen_ground_share=round(float(np.mean(v[i0:i1 + 1] == 1)), 3))
        if len(seen):
            # grow the scan deck from the tag run outward over seen-deck samples, bridging gaps of <= 2 not-seen samples
            j0 = i0 + seen[0]; j1 = i0 + seen[-1]
            def grow(j, d):
                k = j; miss = 0
                while a <= k + d < b:
                    if v[k + d] == 2: k += d; miss = 0; continue
                    if v[k + d] in (0, 3) and miss < 2 and a <= k + 2 * d < b and v[k + 2 * d] == 2: k += 2 * d; continue
                    break
                return k
            j0 = grow(j0, -1); j1 = grow(j1, +1)
            for side, j, i, lim, d in (('start', j0, i0, a, -1), ('end', j1, i1, b - 1, +1)):
                off = float((O['s'][j] - O['s'][i]) * d)   # + = the scan's deck runs on past the tag
                nxt = j + d
                why = 'road end' if (j == lim) else ('zone edge' if not (a <= nxt < b) or O['zone_cut'][nxt] or not O['zone'][nxt] else
                                                     ('ground' if v[nxt] == 1 else 'not seen' if v[nxt] in (0, 3) else 'other'))
                rec[f'{side}_offset_m'] = round(off, 1); rec[f'{side}_ends_at'] = why
                rec[f'{side}_deck_over_dem_m'] = None if not np.isfinite(h[j] - dem[j]) else round(float(h[j] - dem[j]), 2)
        else:
            rec['scan'] = 'no deck seen'
        deck_runs.append(rec)
    deck_run_at = collections.defaultdict(list)
    for k, R in enumerate(deck_runs):
        for wi in set(O['wi'][R['i0']:R['i1'] + 1].tolist()): deck_run_at[wi].append(k)
    print(f'deck runs {len(deck_runs)} {time.time() - t0:.1f}s', flush=True)
    # post-scan candidates (census post_scan: NBI year built >= 2017 / OSM tags) judged per deck run from the scan
    ps_mask = np.zeros(N, bool); ps_rec = {}
    sgc = None
    cand_g = [g for g in C if g['kind'] == 'post_scan']
    if cand_g:
        ts = shapely.union_all([q.buffer(0) for q, p in city.shapes('transport_struct') if p['feat_code'] in ('2300', '2320')]); shapely.prepare(ts)
        dr_road = np.array([R['road'] for R in deck_runs]); dr_i0 = np.array([R['i0'] for R in deck_runs]); dr_i1 = np.array([R['i1'] for R in deck_runs])
    for g in cand_g:
        gv = G.get(g['id']); polys = [Polygon(np.asarray(r).reshape(-1, 2)) for r in (gv['outline'] if gv else []) if len(r) >= 6]
        outline = shapely.union_all([p.buffer(0) for p in polys]) if polys else None
        wis = [wid2i[w] for w in g['ways'] if w in wid2i]
        ii = np.concatenate([samples_of_way(i) for i in wis]) if wis else np.zeros(0, np.int64)
        if outline is not None and len(ii): ii = ii[shapely.contains_xy(outline, O['x'][ii], O['z'][ii])]
        ii = np.unique(ii); inn = np.zeros(N, bool); inn[ii] = True
        rr = []
        for k in np.flatnonzero(np.isin(dr_road, np.unique(O['road'][ii]))):
            seg = np.arange(dr_i0[k], dr_i1[k] + 1); seg = seg[inn[seg]]
            if not len(seg): continue
            for part in np.split(seg, np.flatnonzero(np.diff(seg) > 1) + 1):   # (the run's pieces inside the group)
                pr = post_scan_check(part, O, v, h, dem, shapely.contains_xy(ts, O['x'][part], O['z'][part]))
                pr['way'] = ways[O['wi'][part[0]]]['id']; pr['road'] = int(O['road'][part[0]]); pr['_run'] = (int(dr_i0[k]), int(dr_i1[k])); rr.append(pr)
        # (a piece too short to judge takes the verdict of the longest judged piece of its own OSM way in the group, else of the
        # group's judged deck by length: one structure is judged along its length, not at a fragment)
        for pr in rr:
            if pr['why'] != 'too short to judge, no deck seen': continue
            same = [q for q in rr if q['way'] == pr['way'] and q['verdict'] in ('seen', 'contradicted') and q is not pr]
            if same: vd = max(same, key=lambda q: q['len_m'])['verdict']; src_ = 'its way'
            else:
                ln = collections.Counter()
                for q in rr:
                    if q['verdict'] in ('seen', 'contradicted'): ln[q['verdict']] += q['len_m']
                vd = ln.most_common(1)[0][0] if ln else 'unclear'; src_ = 'the group'
            if vd != 'unclear': pr['verdict'] = vd; pr['why'] += f'; takes the verdict of {src_}: {vd}'
        for pr in rr:
            if pr['verdict'] != 'seen':   # (and the same deck run's samples outside the group: one structure, one verdict)
                ps_mask[pr['i0']:pr['i1'] + 1] = True
                a_, b_ = pr['_run']; out_ = np.arange(a_, b_ + 1); out_ = out_[~inn[out_] & (v[out_] != 2)]   # (its no-deck samples)
                if len(out_): ps_mask[out_[(out_ < pr['i0']) & (out_ >= pr['i0'] - 200) | (out_ > pr['i1']) & (out_ <= pr['i1'] + 200)]] = True
        for pr in rr: pr.pop('_run', None)
        m_ = lambda vd: round(sum(r['len_m'] for r in rr if r['verdict'] == vd), 1)
        ps_rec[g['id']] = dict(candidate='; '.join(g.get('post_scan_evidence') or ['census']), runs=sorted(rr, key=lambda r: -r['len_m'])[:60], n_runs=len(rr),
                               contradicted_m=m_('contradicted'), unclear_m=m_('unclear'), seen_m=m_('seen'),
                               verdict='confirmed' if m_('contradicted') else 'unclear' if m_('unclear') else 'cleared')
    np.save(OUT / 'post_scan.npy', ps_mask)
    print(f"post-scan candidates {len(ps_rec)}: " + str(collections.Counter(r['verdict'] for r in ps_rec.values())) + f', {int(ps_mask.sum())} samples stay post-scan {time.time() - t0:.1f}s', flush=True)

    # groups
    recs = {}; sample_group = np.full(N, -1, np.int32)
    for g in C:
        gid = g['id']; gv = G.get(gid)
        polys = [Polygon(np.asarray(r).reshape(-1, 2)) for r in (gv['outline'] if gv else []) if len(r) >= 6]
        outline = shapely.union_all([p.buffer(0) for p in polys]) if polys else None
        wis = [wid2i[w] for w in g['ways'] if w in wid2i]
        ii = np.concatenate([samples_of_way(i) for i in wis]) if wis else np.zeros(0, np.int64)
        if outline is not None and len(ii): ii = ii[shapely.contains_xy(outline, O['x'][ii], O['z'][ii])]
        if not wis and outline is not None and g.get('untagged_deck_m', 0) > 0:   # (census: an untagged-deck group lists no ways; take its tagged-deck samples in the outline)
            bx = outline.bounds; cand = np.flatnonzero((O['x'] >= bx[0]) & (O['x'] <= bx[2]) & (O['z'] >= bx[1]) & (O['z'] <= bx[3]) & (cls == 1))
            ii = cand[shapely.contains_xy(outline, O['x'][cand], O['z'][cand])]
            rec_note = 'census lists no ways (untagged deck): its deck samples inside the outline'
        ii = np.unique(ii)
        sample_group[ii[sample_group[ii] < 0]] = gid
        core = ii[(cls[ii] > 0) | (v[ii] >= 2) | (v[ii] == 0)]   # the structure part: tagged non-ground, or the scan saw deck / nothing
        L = lambda m: round(float(wl[ii][m].sum()), 1)
        psr = ps_rec.get(gid)
        kind = g['kind'] if psr is None or psr['verdict'] != 'cleared' else g.get('kind_if_not_post_scan', g['kind'])
        rec = dict(id=gid, kind=kind, census_kind=g['kind'], name=g['name'], borough=g['borough'], in_scope=g['in_scope'], n_samples=int(len(ii)),
                   census=dict(hidden_m=g['hidden_m'], under_road_m=g['hidden_under_road_m'], under_rail_m=g['hidden_under_rail_m'],
                               tunnel_m=g['tunnel_m'], deck_m=g['deck_m']))
        vv = v[ii]; cc = cls[ii]; cov = O['cover'][ii]
        rec['m'] = {f'{["ground", "deck", "under", "tunnel"][c]}->{["no-data", "seen-ground", "seen-deck", "hidden"][q]}': L((cc == c) & (vv == q))
                    for c in range(4) for q in range(4) if ((cc == c) & (vv == q)).any()}
        rec['structure_m'] = round(float(wl[core].sum()), 1)
        rec['hidden_m'] = L(vv == 3); rec['nodata_m'] = L(vv == 0)
        rec['hidden_split_m'] = dict(road_deck=L((vv == 3) & (cc == 2) & (cov != 1)), rail=L((vv == 3) & (cc == 2) & (cov == 1)),
                                     tunnel=L((vv == 3) & (cc == 3)), untagged=L((vv == 3) & (cc < 2)))
        und = (cc == 2)
        rec['under_seen_share'] = round(float(wl[ii][und & ((vv == 1) | (vv == 2))].sum() / max(wl[ii][und].sum(), 1e-9)), 3) if und.any() else None
        rail_u = und & (cov == 1)
        rec['under_rail_seen_share'] = round(float(wl[ii][rail_u & ((vv == 1) | (vv == 2))].sum() / max(wl[ii][rail_u].sum(), 1e-9)), 3) if rail_u.any() else None
        # deck facts
        dk = ii[(vv == 2)]
        if len(dk):
            hd = h[dk]; ug = np.where(np.isfinite(O['g_b'][dk]) & (O['ng_b'][dk] >= 3), O['g_b'][dk], dem[dk])
            gap = hd - ug
            rec['deck'] = dict(top_max=round(float(np.nanmax(hd)), 2), top_median=round(float(np.nanmedian(hd)), 2),
                               under_median=round(float(np.nanmedian(ug)), 2) if np.isfinite(ug).any() else None,
                               gap_median=round(float(np.nanmedian(gap)), 2) if np.isfinite(gap).any() else None,
                               gap_max=round(float(np.nanmax(gap)), 2) if np.isfinite(gap).any() else None,
                               under_src='ground points beside / under the deck where seen, else the DEM (interpolated under the deck)',
                               seen_deck_m=round(float(wl[dk].sum()), 1))
        # deck ends
        des = sorted({k for i in wis for k in deck_run_at.get(i, [])})
        rec['deck_ends'] = []
        for k in des:
            R = deck_runs[k]
            if not np.isin(np.arange(R['i0'], R['i1'] + 1), ii).any(): continue
            rec['deck_ends'].append(dict(R) | {'way': ways[O['wi'][R['i0']]]['id']})   # (i0, i1: sample range, kept for the queue)
        # runs
        rk = sorted(set(run_at[ii].tolist()) - {-1})
        rr = []; why = []
        for k in rk:
            R = runs[k]; ok, reason = run_ok(R)
            seg = np.arange(R['i0'], R['i1'] + 1)
            tun = bool((cls[seg] == 3).any()); stk = bool(stacked[seg].any()); nod = float(wl[seg][v[seg] == 0].sum())
            rr.append(dict(way=ways[O['wi'][R['i0']]]['id'], len_m=round(R['len_m'], 1), gap_m=round(R.get('gap_m', float('nan')), 1) if not R['open'] else None,
                           grade_pct=round(100 * R['grade'], 2) if not R['open'] else None, ends=[R.get('ha'), R.get('hb')], open=R['open'],
                           tunnel=tun, stacked=stk, nodata_m=round(nod, 1), ok=ok and not tun and not stk, why=reason or ('tunnel' if tun else 'stacked hidden levels' if stk else '')))
        rec['runs'] = sorted(rr, key=lambda r: -r['len_m'])[:40]; rec['n_runs'] = len(rr)
        # crossings of this group
        crs = []
        wset = set(g['ways'])
        if outline is not None:
            for c in cross_rec:
                if (c['a'] in wset or c['b'] in wset) and outline.contains(Point(c['x'], c['z'])): crs.append(c)
        rec['crossings'] = crs[:30]; rec['n_crossings'] = len(crs)
        rec['cscl_same_level'] = [dict(a=c['a'], b=c['b'], scan=c['scan'], gap_m=c.get('gap_m')) for c in crs if c['cscl_same']]
        # contradictions
        jumps = int(O['jump'][core].sum())
        deck_all_ground = [R for R in rec['deck_ends'] if R['seen_ground_share'] >= 0.8 and R['tag_len_m'] >= 15]
        rec['tag_corrections'] = []
        if psr is not None:   # (a post-scan deck run is not a tag correction: the bare earth there is what stood before the deck)
            rec['post_scan'] = psr
            deck_all_ground = [R for R in deck_all_ground if not ps_mask[R['i0']:R['i1'] + 1].any()]
        if RULES == 'v2':   # (rule v2b: the ground it sees is the bare earth, nothing overhead, no jump: a ground road, wrong tag)
            keep = []
            for R in deck_all_ground:
                seg = np.arange(R['i0'], R['i1'] + 1); gs = seg[v[seg] == 1]
                with np.errstate(invalid='ignore'): dd = np.abs(h[gs] - dem[gs])
                ok = (len(gs) > 0 and np.isfinite(dd).all() and float(np.median(dd)) <= 0.3 and float(dd.max()) <= 1.0
                      and not O['jump'][seg].any() and float(np.mean(O['over1'][seg] >= 5)) < 0.2)
                if ok: rec['tag_corrections'].append(dict(way=ways[O['wi'][R['i0']]]['id'], tag_len_m=round(R['tag_len_m'], 1), ground_vs_dem_median_m=round(float(np.median(dd)), 2),
                                                          ground_vs_dem_max_m=round(float(dd.max()), 2), rule='deck tag, the scan sees bare earth at the DEM: a ground road'))
                else: keep.append(R)
            deck_all_ground = keep
        # disposition
        reasons = []
        if psr is not None and psr['verdict'] != 'cleared':
            nr = [r for r in psr['runs'] if r['verdict'] != 'seen']
            reasons.append('post-scan structure (' + psr['candidate'] + f"; the 2017 scan contradicts {sum(r['verdict'] == 'contradicted' for r in nr)} deck runs, "
                           f"{psr['contradicted_m']:.0f} m" + (f", {psr['unclear_m']:.0f} m unclear" if psr['unclear_m'] else '') + ')')
        if (cc == 3).any() or any(r['tunnel'] for r in rr): reasons.append(f'tunnel {L(cc == 3):.0f} m')
        if any(r['stacked'] for r in rr): reasons.append('stacked hidden levels')
        bad = [r for r in rr if not r['ok'] and not r['tunnel'] and not r['stacked']]
        bad_nd = [r for r in bad if r['nodata_m'] >= 0.5 * r['len_m']]; bad = [r for r in bad if r['nodata_m'] < 0.5 * r['len_m']]
        if bad: reasons.append('not-seen run: ' + bad[0]['why'] + (f' (+{len(bad) - 1} more)' if len(bad) > 1 else ''))
        if jumps: reasons.append(f'two surfaces mixed on a road ({jumps} samples jump > 1 m)')
        if deck_all_ground: reasons.append(f'deck tag but the scan shows ground ({len(deck_all_ground)} deck runs)')
        nod_m = L(vv == 0); struct_m = max(rec['structure_m'], 1.0)
        if reasons: disp = 'decide'
        elif (nod_m > NODATA_SHARE * struct_m and nod_m > 20) or bad_nd:
            disp = 'no-data'; reasons = [f'no data on {nod_m:.0f} m of {struct_m:.0f} m (no class 1/2/17 points at the road: outside the fetched zones, a zone cut, or nothing classed there)']
        elif rr:
            disp = 'ease'; mx = max(r['gap_m'] for r in rr); gmax = max(abs(r['grade_pct']) for r in rr)
            reasons = [f'{len(rr)} short not-seen runs between measured ends, longest {mx:.0f} m, implied grade up to {gmax:.1f}%']
        elif len(ii) == 0:
            disp = 'no-data'; reasons = ['no road samples in the group (rail / flag only)']
        else:
            disp = 'settled'; reasons = ['every sample seen; heights measured']
        rec['disposition'] = disp; rec['why'] = reasons
        rec['ease_grade_pct'] = [r['grade_pct'] for r in rr if r['ok']] if disp == 'ease' else []
        recs[gid] = rec
    print(f'groups {len(recs)} {time.time() - t0:.1f}s', flush=True)
    json.dump({str(k): r for k, r in recs.items()}, open(OUT / 'observed_groups.json', 'w'), separators=(',', ':'))
    json.dump(cross_rec, open(OUT / 'observed_crossings.json', 'w'), separators=(',', ':'))
    np.save(OUT / 'sample_group.npy', sample_group)
    view(recs)
    report(recs, cross_rec, deck_runs, runs, O, t0)


def view(recs):
    """observed/view/obs.json for the census map page: per group the disposition, reasons and measured facts"""
    V = OUT / 'view'; V.mkdir(exist_ok=True); out = {}
    for gid, r in recs.items():
        de = [d for d in r['deck_ends'] if 'start_offset_m' in d]
        out[gid] = dict(d=r['disposition'], why=r['why'], hid=r['hidden_m'], nod=r['nodata_m'], st=r['structure_m'], hs=r['hidden_split_m'],
                        us=r['under_seen_share'], urs=r['under_rail_seen_share'], deck=r.get('deck'), runs=r['n_runs'],
                        lr=max([q['len_m'] for q in r['runs']], default=0), grades=r['ease_grade_pct'][:8],
                        ends=[[d['way'], d['start_offset_m'], d['start_ends_at'], d['end_offset_m'], d['end_ends_at']] for d in de][:6],
                        nodeck=sum(1 for d in r['deck_ends'] if d.get('scan') == 'no deck seen'),
                        cx=[[c['a'], c['b'], c['scan'], c.get('gap_m'), c['cscl_same']] for c in r['crossings'][:8]], ncx=r['n_crossings'])
    json.dump(out, open(V / 'obs.json', 'w'), separators=(',', ':'))


def report(recs, cross_rec, deck_runs, runs, O, t0):
    sc = [r for r in recs.values() if r['in_scope']]
    kinds = ['overpass', 'viaduct', 'stacked', 'tunnel_short', 'tunnel_long', 'water_bridge', 'post_scan', 'unresolved', 'rail_overpass', 'rail_viaduct']
    T = collections.defaultdict(lambda: [0, 0.0, 0.0, 0.0])
    for r in sc:
        for k in (r['kind'], 'ALL'):
            t = T[(k, r['disposition'])]; t[0] += 1; t[1] += r['structure_m'] / 1000; t[2] += r['hidden_m'] / 1000; t[3] += r['nodata_m'] / 1000
    L = [f'Stage 1 observed: disposition of the census groups, five boroughs (EASE_MAX {EASE_MAX:g} m, grade <= {100 * GRADE_MAX:g}%, break <= {100 * GRADE_BREAK:g}%)',
         'cells: groups / structure km / measured hidden km / no-data km', '',
         f"{'kind':14s}" + ''.join(f'{d:>30s}' for d in DISP) + f"{'all':>30s}"]
    for k in kinds + ['ALL']:
        row = f'{k:14s}'
        for d in DISP + ['all']:
            t = [sum(T[(k, d2)][q] for d2 in DISP) for q in range(4)] if d == 'all' else T[(k, d)]
            row += f'{t[0]:>9d} {t[1]:>6.1f} {t[2]:>6.1f} {t[3]:>6.1f} '
        L.append(row)
    # hidden km measured vs census
    S = collections.defaultdict(float)
    for r in sc:
        for kk, vv in r['hidden_split_m'].items(): S['measured ' + kk] += vv / 1000
        S['census under road'] += r['census']['under_road_m'] / 1000; S['census under rail'] += r['census']['under_rail_m'] / 1000; S['census tunnel'] += r['census']['tunnel_m'] / 1000
    # citywide from the samples (not only grouped)
    reasons = collections.Counter()
    for r in sc:
        if r['disposition'] == 'decide':
            for w in r['why']:
                k = w.split(' (')[0].split(':')[0].strip()
                if k.startswith('tunnel'): k = 'tunnel'
                if k.startswith('not-seen run'): k = 'not-seen run: ' + w.split(': ')[1].split(' ')[0].replace('implied', 'implied grade').replace('run', 'long run').replace('unmeasured', 'unmeasured end')
                reasons[k] += 1
            if len(r['why']) == 1: reasons['ONLY ' + r['why'][0].split(' (')[0].split(':')[0]] += 1
    L += ['', 'decide reasons (a group can have several):'] + [f'  {n:5d}  {k}' for k, n in reasons.most_common(20)]
    # deck ends
    offs = []
    for R in deck_runs:
        for side in ('start', 'end'):
            if f'{side}_offset_m' in R and R[f'{side}_ends_at'] in ('ground', 'not seen'): offs.append(R[f'{side}_offset_m'])
    offs = np.array(offs)
    edges = [-1e9, -50, -20, -10, -5, -2.5, 2.5, 5, 10, 20, 50, 1e9]
    hist = np.histogram(offs, bins=edges)[0] if len(offs) else []
    L += ['', f'Bridge ends, scan vs OSM tag (+ = the scan deck runs on past the tag end; 5 m samples): {len(offs)} ends where the scan deck ends on ground or unseen road']
    for a, b, c in zip(edges[:-1], edges[1:], hist): L.append(f'  {a if a > -1e9 else "":>6} .. {b if b < 1e9 else "":>6} m : {c:5d}')
    if len(offs): L.append(f'  median {np.median(offs):.1f} m, |offset| median {np.median(np.abs(offs)):.1f} m, p90 {np.percentile(np.abs(offs), 90):.1f} m')
    nos = sum(1 for R in deck_runs if R.get('scan') == 'no deck seen')
    L.append(f'  deck tag runs with no deck seen at all: {nos} of {len(deck_runs)}')
    # crossings
    cc = collections.Counter(c['scan'] for c in cross_rec); cs = collections.Counter(c['scan'] for c in cross_rec if c['cscl_same'])
    L += ['', f'Crossings (five boroughs, {len(cross_rec)}): ' + ', '.join(f'{k} {n}' for k, n in cc.most_common()),
          f"CSCL-same-level crossings ({sum(cs.values())}): " + ', '.join(f'{k} {n}' for k, n in cs.most_common())]
    rep = dict(ease_max_m=EASE_MAX, grade_max=GRADE_MAX, grade_break=GRADE_BREAK, stack_r_m=STACK_R, nodata_share=NODATA_SHARE,
               table={f'{k}|{d}': dict(groups=T[(k, d)][0], structure_km=round(T[(k, d)][1], 2), hidden_km=round(T[(k, d)][2], 2), nodata_km=round(T[(k, d)][3], 2))
                      for k in kinds + ['ALL'] for d in DISP},
               hidden_km_grouped={k: round(v, 2) for k, v in S.items()}, decide_reasons=dict(reasons),
               deck_end_offsets=dict(n=int(len(offs)), median=float(np.median(offs)) if len(offs) else None, abs_median=float(np.median(np.abs(offs))) if len(offs) else None,
                                     hist={f'{a}..{b}': int(c) for a, b, c in zip(edges[:-1], edges[1:], hist)}),
               crossings=dict(cc), crossings_cscl_same=dict(cs), seconds=round(time.time() - t0, 1))
    json.dump(rep, open(OUT / 'observed_groups_report.json', 'w'), indent=1)
    (OUT / 'dispositions.txt').write_text('\n'.join(L) + '\n'); print('\n'.join(L))


if __name__ == '__main__':
    main()
