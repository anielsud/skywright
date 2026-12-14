"""Work units and the review queue for stages 1-3 (what a person must decide), inside the scope: ALL FIVE BOROUGHS (owner,
2026-12-13; scope_city.py). Each unit is also tagged with the area it lies in: today's baked area or the new game map area.

Per road sample (in scope) a STATE, for the map:
  ground     no structure (ground tag, scan sees the ground): heights from the DEM / scan by rule
  seen       on or under a structure and measured by the scan
  eased      not seen, but a short run between measured ends that passes the stage 1 rules (observed_groups.py run_ok)
  hidden     not seen (under a deck, in a tunnel) and the rules cannot ease it
  no-data    no scan points (outside the fetched zones, a zone cut, water) and not eased
  mixed      measured, but two surfaces mixed on the road (a > 1 m jump between 5 m samples), or a deck tag the scan shows as
             ground that rule v2b did not clear
  post-scan  on a structure built after the 2017 scan: a deck run of a census post_scan candidate that the 2017 scan
             contradicts (observed/post_scan.npy, observed_groups.py post_scan_check); the rest of such a group is judged as any
             other place (a deck the scan sees along its length is seen, whatever NBI says)
A WORK UNIT is a connected stretch of unresolved samples (hidden / no-data / mixed / post-scan): pieces (maximal unresolved runs
along one road) within LINK m of each other and in the same census group are one unit (single linkage); every piece of a
post-scan group is one unit; seen, measured stretches are never units, so a viaduct splits wherever something actually fails.
Ground-disagreement clusters classed unknown (ground_diff.py) are units of their own kind.

Each unit gets a pattern, a plain-language what / why / answer, lengths, roads, OSM ways, bbox, centre and an effort class.

APPROVED DEFAULTS (owner, 2026-12-13; queue patterns 1, 2, 4, 5, 6, 7, 8 of the earlier queue, exactly as proposed there) are
applied as RESOLUTIONS: a unit whose measured check passes gets status 'closed', resolved_by = the rule, and resolution = the
values it sets (height source, eased line, slope), and stays listed so it can be audited. Structures built after the 2017 scan
have no default: they are open 'decide' units (the earlier "keep today's geometry" proposal is withdrawn). Open units form the
final queue, in an order of work (final_queue): by pattern, hardest to undo first, with the units of one structure together.

Inputs: observed/ (rules v2), network/, queue/sample_in_scope.npy + sample_area.npy + scope.json (scope_city.py),
ground/clusters.json + ground/view/clusters.json (inside hi: NOAA vs the game) and ground/out/ (outside: NOAA vs raw 3DEP).
Output: queue/queue.json, queue/queue.md (open units, in order of work; the earlier ones are kept as queue_prev.*),
queue/units_all.json (every unit, closed ones with their resolution), queue/audit.json (+ audit/*.npz for audit_draw.py),
queue/dispositions_before_after.txt, queue/view/{state,units,scope,queue}.json for the census map, and queue/review/ for the
review tool (tools/proto/review; export_review: per-sample state, unit membership and flags, runs, road labels, crossings).
Run: <venv python> -I units.py
"""
import json, os, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, MultiPolygon

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
os.environ.setdefault('RULES', 'v2')
import city  # noqa: E402
import observed_groups as og  # noqa: E402
from common import game2ll, AREAS  # noqa: E402

NET = city.ROOT / 'network'; OBS = city.ROOT / os.environ.get('OBS_DIR', 'observed'); GND = city.ROOT / 'ground'; OUT = city.ROOT / os.environ.get('QUEUE_DIR', 'queue')   # (side runs)
LINK = 25.0              # m: unresolved pieces this close (same group) are one unit
SPLIT, SECTION = 1200.0, 800.0   # m: a chain with more unresolved road than SPLIT splits into sections of about SECTION
STATES = ['out', 'ground', 'seen', 'eased', 'hidden', 'no-data', 'mixed', 'post-scan', 'resolved']   # (8 'resolved': in a unit an approved default closed; map and km only)
UNRES = (4, 5, 6, 7)
DEM_END_TOL = 0.3        # default D-dem: the DEM within this of the measured height at both ends of the run
DEM_STEP = 0.4           # ... and no DEM step above this between 5 m samples along it (8%)
TUN_SHORT = 150.0        # m: a short covered stretch
CLEAR = 4.0              # m: two stacked eased levels at least this far apart, in the tag order
NEAR_ROAD = 10.0         # m: a ground cluster this close to a road sample is "near a road"
GROUND_TOL = 0.3         # m: the scan's own ground at the road within this of NOAA confirms NOAA
STAGE_AREAS = ('B', 'C')  # stage-browser areas built (tools/proto/stages/out)


def uf(n):
    p = np.arange(n)
    def f(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    def u(a, b):
        a, b = f(a), f(b)
        if a != b: p[max(a, b)] = min(a, b)
    return f, u


def ll(x, z):
    lon, lat = game2ll(x, z); return round(float(lat), 6), round(float(lon), 6)


def outline(xs, zs, pcs, r=12.0):
    """union of the pieces' polylines buffered r m, simplified: game-frame rings"""
    lines = []
    for a, b in pcs:
        c = np.c_[xs[a:b + 1], zs[a:b + 1]]
        lines.append(LineString(c) if len(c) > 1 else shapely.Point(c[0]))
    g = shapely.union_all([q.buffer(r, quad_segs=3) for q in lines]).simplify(3)
    out = []
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type == 'Polygon': out.append([int(round(v)) for v in np.asarray(p.exterior.coords).ravel()])
    return out


def main():
    t0 = time.time(); (OUT / 'view').mkdir(parents=True, exist_ok=True)
    O, P, C, _ = og.load(); ways, roads = P['ways'], P['roads']
    st, en = og.road_index(O)
    v, h, wl, cls, dem, road = O['verdict'], O['h'], O['wlen'], O['cls'], O['dem'], O['road']
    x, z, s = O['x'].astype(np.float64), O['z'].astype(np.float64), O['s'].astype(np.float64)
    N = len(v)
    insc = np.load(OUT / 'sample_in_scope.npy'); area = np.load(OUT / 'sample_area.npy')
    R2 = json.load(open(OBS / 'observed_groups.json')); R1 = json.load(open(OBS / 'rules_v1' / 'observed_groups.json'))
    sg = np.load(OBS / 'sample_group.npy')
    census = {g['id']: g for g in C}
    runs = og.runs_of(O, st, en, ways, roads)
    run_at = np.full(N, -1, np.int64)
    for k, R in enumerate(runs): run_at[R['i0']:R['i1'] + 1] = k
    from scipy.spatial import cKDTree
    hid = np.flatnonzero(v == 3); T = cKDTree(np.c_[x[hid], z[hid]])
    pr = T.query_pairs(og.STACK_R, output_type='ndarray'); a_, b_ = hid[pr[:, 0]], hid[pr[:, 1]]
    m = (road[a_] != road[b_]) & (O['L'][a_] != O['L'][b_])
    stacked = np.zeros(N, bool); stacked[a_[m]] = True; stacked[b_[m]] = True
    stacked |= (v == 3) & (cls == 2) & (O['L'] > 0)
    stack_pairs = np.c_[a_[m], b_[m]]
    # a bored tunnel (OSM tunnel=*) vs a road that is only covered (covered=yes: under a viaduct, a deck or a building, open at
    # the sides): both are census class tunnel; for the patterns and defaults only bored tunnels count as tunnels
    wb = np.array([str(w['tags'].get('tunnel') or 'no') not in ('no',) for w in ways])
    bored = (cls == 3) & wb[O['wi']]
    O = dict(O); O['bored'] = bored
    print(f'load, {len(runs)} runs {time.time() - t0:.1f}s', flush=True)

    # ---- run status
    rstat = []
    for k, R in enumerate(runs):
        ok, why = og.run_ok(R); seg = slice(R['i0'], R['i1'] + 1)
        tun = bool((cls[seg] == 3).any()); stk = bool(stacked[seg].any())
        rstat.append(dict(ok=ok and not tun and not stk, why=why or ('tunnel' if tun else 'stacked hidden levels' if stk else ''), tunnel=tun, stacked=stk, rule_ok=ok))
    # ---- contradictions left after rule v2b, post-scan groups
    contra = np.zeros(N, bool); tagfix = np.zeros(N, bool)
    ps_groups = {int(g) for g, r in R2.items() if r['kind'] == 'post_scan'}
    ps_samples = np.load(OBS / 'post_scan.npy')   # (observed_groups.py post_scan_check: the deck runs the 2017 scan contradicts)
    for g, r in R2.items():
        fixed = {t['way'] for t in r.get('tag_corrections', [])}
        for d in r['deck_ends']:
            if d['seen_ground_share'] >= 0.8 and d['tag_len_m'] >= 15:
                seg = np.arange(d['i0'], d['i1'] + 1)
                if d['way'] in fixed: tagfix[seg] = True
                else: contra[seg[v[seg] == 1]] = True
    # ---- per-sample state
    state = np.zeros(N, np.int8)
    structure = (cls > 0) | (v == 2)
    state[insc] = 1
    state[insc & structure & ((v == 1) | (v == 2))] = 2
    state[insc & tagfix & (v == 1)] = 1
    eased = np.zeros(N, bool)
    for k, R in enumerate(runs):
        if rstat[k]['ok']: eased[R['i0']:R['i1'] + 1] = True
    ns = (v == 0) | (v == 3)
    state[insc & ns & eased] = 3
    state[insc & ns & ~eased & (v == 3)] = 4
    state[insc & ns & ~eased & (v == 0)] = 5
    state[insc & (O['jump'] | contra) & ((v == 1) | (v == 2))] = 6
    ps = insc & ps_samples   # (no longer the whole census group: only the deck runs of it the scan contradicts, or cannot see)
    state[ps] = 7
    km = {STATES[k]: round(float(wl[state == k].sum()) / 1000, 2) for k in range(1, 8)}
    print('state km in scope', km, f'{time.time() - t0:.1f}s', flush=True)

    # ---- pieces: maximal unresolved runs along a road
    un = np.isin(state, UNRES)
    starts = np.flatnonzero(un & ~np.r_[False, un[:-1] & (road[1:] == road[:-1])])
    pieces = []
    for i0 in starts:
        i1 = i0
        while i1 + 1 < N and un[i1 + 1] and road[i1 + 1] == road[i0]: i1 += 1
        gg = sg[i0:i1 + 1]; gg = gg[gg >= 0]
        grp = int(np.bincount(gg).argmax()) if len(gg) else -1
        pieces.append((int(i0), int(i1), grp))
    piece_at = np.full(N, -1, np.int64)
    for k, (a, b, _) in enumerate(pieces): piece_at[a:b + 1] = k
    f, u = uf(len(pieces))
    ui = np.flatnonzero(un); TT = cKDTree(np.c_[x[ui], z[ui]])
    pp = TT.query_pairs(LINK, output_type='ndarray')
    pa, pb = piece_at[ui[pp[:, 0]]], piece_at[ui[pp[:, 1]]]
    for a, b in zip(pa, pb):
        if a != b and pieces[a][2] == pieces[b][2]: u(a, b)
    clus = collections.defaultdict(list)
    for k in range(len(pieces)): clus[f(k)].append(k)
    # a long chain (not a tunnel: a tunnel is one profile) splits into consecutive sections of about SECTION m of unresolved road,
    # ordered along its main axis, so that a unit stays a sitting's work
    plen = np.array([float(wl[a:b + 1].sum()) for a, b, _ in pieces]); ptun = np.array([float(wl[a:b + 1][bored[a:b + 1]].sum()) for a, b, _ in pieces])
    out = []
    for ks in clus.values():
        tot = plen[ks].sum()
        if tot <= SPLIT: out.append(ks); continue
        if ptun[ks].sum() >= 0.5 * tot:   # (a tunnel complex: one unit per named road family, e.g. the tubes apart from the FDR Drive)
            fam = collections.defaultdict(list)
            for k in ks: fam[ways[O['wi'][(pieces[k][0] + pieces[k][1]) // 2]]['name'] or ''].append(k)
            big = max(fam, key=lambda q: plen[fam[q]].sum())
            if '' in fam and '' != big: fam[big] += fam.pop('')
            out.extend(fam.values()); continue
        mx = np.array([x[pieces[k][0]:pieces[k][1] + 1].mean() for k in ks]); mz = np.array([z[pieces[k][0]:pieces[k][1] + 1].mean() for k in ks])
        c = np.c_[mx - mx.mean(), mz - mz.mean()]; ax = np.linalg.svd(c, full_matrices=False)[2][0]
        o = np.argsort(c @ ax); cur, acc = [], 0.0
        for j in o:
            k = ks[j]
            if cur and acc + plen[k] > SECTION: out.append(cur); cur, acc = [], 0.0
            cur.append(k); acc += plen[k]
        if cur: out.append(cur)
    clus = {k: ks for k, ks in enumerate(out)}
    print(f'{len(pieces)} pieces -> {len(clus)} units {time.time() - t0:.1f}s', flush=True)

    # ---- unit records
    def fm(v_): return f'{v_:.0f} m' if v_ < 1000 else f'{v_ / 1000:.2f} km'
    units = []
    for ks in sorted(clus.values(), key=lambda q: min(pieces[k][0] for k in q)):
        ii = np.concatenate([np.arange(pieces[k][0], pieces[k][1] + 1) for k in ks])
        grp = pieces[ks[0]][2]; cg = dict(census.get(grp, {})); r2 = R2.get(str(grp)) or {}
        if r2: cg['kind'] = r2['kind']   # (the kind after stage 1: a post-scan candidate the scan clears takes its other kind)
        L = {nm: float(wl[ii][state[ii] == k].sum()) for k, nm in ((4, 'hidden'), (5, 'nodata'), (6, 'mixed'), (7, 'post_scan'))}
        tot = sum(L.values())
        rk = sorted({int(q) for q in run_at[ii] if q >= 0 and not rstat[q]['ok']})
        rr = []
        for q in rk:
            R = runs[q]; seg = np.arange(R['i0'], R['i1'] + 1)
            rr.append(dict(road=int(R['road']), way=ways[O['wi'][R['i0']]]['id'], name=ways[O['wi'][R['i0']]]['name'], len_m=round(R['len_m'], 1),
                           ends_m=[None if R.get('ha') is None else round(R['ha'], 2), None if R.get('hb') is None else round(R['hb'], 2)], open=R['open'],
                           gap_m=None if R['open'] else round(R['gap_m'], 1), grade_pct=None if R['open'] else round(100 * R['grade'], 2),
                           why=rstat[q]['why'], tunnel=bool(bored[seg].any()), covered=bool(((cls[seg] == 3) & ~bored[seg]).any()), stacked=rstat[q]['stacked'], level=['ground', 'deck', 'under', 'tunnel'][int(np.bincount(cls[seg]).argmax())],
                           nodata_m=round(float(wl[seg][v[seg] == 0].sum()), 1), _q=q))
        wset = sorted({ways[w]['id'] for w in np.unique(O['wi'][ii])}); rset = sorted({int(q) for q in np.unique(road[ii])})
        names = [n for n, _ in collections.Counter(ways[w]['name'] for w in O['wi'][ii] if ways[w]['name']).most_common(4)]
        k0 = ii[np.argmin(np.hypot(x[ii] - x[ii].mean(), z[ii] - z[ii].mean()))]
        U = dict(id=None, group=grp if grp >= 0 else None, group_kind=cg.get('kind'), group_name=cg.get('name'), borough=cg.get('borough') or ways[O['wi'][k0]]['boro'],
                 names=names, roads=rset, ways=wset, n_pieces=len(ks),
                 len_m=dict(hidden=round(L['hidden'], 1), no_data=round(L['nodata'], 1), mixed=round(L['mixed'], 1), post_scan=round(L['post_scan'], 1), total=round(tot, 1)),
                 bbox=[round(float(x[ii].min()), 1), round(float(z[ii].min()), 1), round(float(x[ii].max()), 1), round(float(z[ii].max()), 1)],
                 centre=[round(float(x[k0]), 1), round(float(z[k0]), 1)], runs=rr)
        U['lat'], U['lon'] = ll(x[k0], z[k0]); U['area'] = 'new' if (area[ii] == 2).mean() >= 0.5 else 'baked'
        U['_ii'] = ii; U['_pc'] = [(pieces[k][0], pieces[k][1]) for k in ks]
        U['_ps'] = r2.get('post_scan')
        classify(U, ii, O, state, stacked, stack_pairs, cls, v, h, dem, wl, runs, rstat, fm)
        units.append(U)
    print(f'units classified {time.time() - t0:.1f}s', flush=True)

    # ---- ground unknown clusters
    gun = ground_units(O, x, z, v, h, dem, O['src'], insc, fm, area)
    allu = units + gun
    # ids: kept from the previous run where a unit holds the same unresolved samples (answers key on OSM ways, but links and the
    # owner's notes name units)
    assign_ids(units, N)
    # stage browser links
    for U in allu:
        for a in STAGE_AREAS:
            cx, cz, hf = AREAS[a]
            if abs(U['centre'][0] - cx) <= hf and abs(U['centre'][1] - cz) <= hf:
                hh = U.get('_h', 30.0)
                U['stage_link'] = f"http://localhost:8371/tools/proto/stages/view/#area={a}&cam={U['centre'][0] - 120:.0f},{hh + 140:.0f},{U['centre'][1] + 160:.0f},{U['centre'][0]:.0f},{hh:.0f},{U['centre'][1]:.0f}"
        U['osm'] = f"https://www.openstreetmap.org/?mlat={U['lat']}&mlon={U['lon']}#map=18/{U['lat']}/{U['lon']}"
    # ---- outlines for the map
    for U in units:
        U['_o'] = outline(x, z, U['_pc'])
    resolve(allu)
    audit(allu, O, x, z, state, road, h, dem, area)
    st2 = state.copy()   # (the samples of the units an approved default closed: 'resolved')
    for U in units:
        if U['status'] == 'closed': st2[U['_ii'][np.isin(state[U['_ii']], UNRES)]] = 8
    km_area = {nm: {STATES[k]: round(float(wl[(st2 == k) & (area == ai)].sum()) / 1000, 2) for k in range(1, 9)} for ai, nm in ((1, 'baked'), (2, 'new'))}
    km = {STATES[k]: round(float(wl[(st2 == k) & insc].sum()) / 1000, 2) for k in range(1, 9)}
    km['by_area'] = km_area; km['before_defaults'] = {STATES[k]: round(float(wl[(state == k) & insc].sum()) / 1000, 2) for k in range(1, 8)}
    km['before_defaults_by_area'] = {nm: {STATES[k]: round(float(wl[(state == k) & (area == ai)].sum()) / 1000, 2) for k in range(1, 8)} for ai, nm in ((1, 'baked'), (2, 'new'))}
    state0 = state; state = st2
    write(allu, units, gun, state, O, x, z, road, wl, km, R1, R2, insc, sg, census, t0)
    export_review(allu, units, state0, state, O, x, z, road, ways, roads, runs, rstat, P, area, t0)


ID_KEEP = 0.25   # a new unit keeps an old unit's id when they share at least this share of either one's unresolved samples


def assign_ids(units, N):
    """R ids, stable across runs: each new unit takes the id of the previous run's unit (queue/review/units.json, or the file in
    UNITS_PREV) it shares the most unresolved samples with (>= ID_KEEP of either), each old id once, largest overlaps first; the
    rest get new numbers after the highest old one. Without a previous run: R0001.. in order along the roads."""
    f = Path(os.environ.get('UNITS_PREV') or (OUT / 'review' / 'units.json'))
    old = json.load(open(f))['units'] if f.exists() else {}
    oids = sorted(k for k in old if k.startswith('R'))
    if not oids:
        for k, U in enumerate(units): U['id'] = f'R{k + 1:04d}'
        assign_ids.stats = dict(previous=None); return
    at = np.full(N, -1, np.int32); osz = np.zeros(len(oids))
    for j, k in enumerate(oids):
        for a, b in old[k]['pieces']: at[a:b + 1] = j; osz[j] += b - a + 1
    pairs = []
    for k, U in enumerate(units):
        q = at[U['_ii']]; q = q[q >= 0]
        if not len(q): continue
        c = np.bincount(q, minlength=len(oids)); js = np.flatnonzero(c)
        for j in js:
            if c[j] >= ID_KEEP * len(U['_ii']) or c[j] >= ID_KEEP * osz[j]: pairs.append((int(c[j]), k, int(j)))
    used_u, used_o = set(), set()
    for c, k, j in sorted(pairs, reverse=True):
        if k in used_u or j in used_o: continue
        units[k]['id'] = oids[j]; used_u.add(k); used_o.add(j)
    nxt = max(int(k[1:]) for k in oids) + 1
    for U in units:
        if U.get('id') is None: U['id'] = f'R{nxt:04d}'; nxt += 1
    assign_ids.stats = dict(previous=str(f), previous_units=len(oids), kept=len(used_u), new=len(units) - len(used_u), retired=len(oids) - len(used_o))
    print('unit ids', assign_ids.stats, flush=True)


PAT = {  # id: (title, what an answer is, default (None = none proposed), effort hint)
    'post_scan': ('Structure built after the 2017 scan',
                  'The structure as built today: deck heights at each end and at the crest or low point of every road on it, from plans or site '
                  'photos (no newer scan is fetched; owner 2026-12-13).', None),
    'tunnel_portals': ('Short tunnel or covered stretch, both portals measured',
                       'Confirm a straight slope between the two measured portal heights (or give the low point).',
                       'Straight slope between the measured portals when the covered stretch is <= 150 m and the slope <= 6%.'),
    'tunnel_long': ('Long or river tunnel',
                    'Height pins at both portals and at the low point, plus one at any junction inside.', None),
    'tunnel_open': ('Tunnel with a portal the scan did not measure',
                    'A height at the unmeasured portal (where it daylights), then the slope between portals.', None),
    'stacked': ('Stacked hidden levels (interchange or road under a road under a deck)',
                'Which of the stacked levels each road is on, plus one height per level end that is not measured.',
                'Trust the OSM layer order and ease each level between its own measured ends, when every run has both ends, '
                'a slope <= 8%, and the eased levels clear each other by >= 4 m in the tag order.'),
    'under_grade': ('Street under a structure, slope across the hidden stretch implausible',
                    'One height pin at the low or high point of the hidden stretch (its ends are measured).',
                    'Use the bare-earth DEM through the stretch when the DEM meets both measured ends within 0.3 m and is smooth '
                    '(no 5 m step > 0.4 m).'),
    'under_long': ('Street under a long structure, hidden stretch longer than 60 m',
                   'Confirm the straight slope between the measured ends, or one pin where it bends.',
                   'Use the bare-earth DEM through the stretch when the DEM meets both measured ends within 0.3 m and is smooth '
                   '(no 5 m step > 0.4 m).'),
    'open_end': ('Hidden stretch with an unmeasured end (dead end, scope edge or a run of hidden roads)',
                 'A height at the unmeasured end, then the slope to the measured one.', None),
    'deck_nodata': ('No scan points on a deck (zone cut, outside the fetched zones, over water)',
                    'Re-fetch the points for the tile (refetch_tiles.json) and re-run; else pins at the deck ends and mid-span.',
                    'Re-fetch the missing point tiles and re-run stage 1 (a data step, not a decision).'),
    'mixed': ('Two surfaces mixed on one road (a deck and the ground under it)',
              'Which surface is the road\'s own over this stretch: the deck above or the ground below (one pick per stretch).',
              'Take the samples on the straight line between the measured ends (within 1 m) as the road\'s own and ease over '
              'the others, when that line\'s slope is <= 8%.'),
    'tag_contra': ('Deck tag, but the scan sees ground that is not the bare earth',
                   'Is the road on a deck the scan missed, or on the ground? If ground, no numbers are needed.', None),
    'ground_road': ('Ground disagreement (unknown cause) at a road',
                    'Which ground is right here: NOAA 2017, the other survey (today\'s game ground inside the hi square, raw 3DEP outside it), or neither (mask and fill).',
                    'NOAA, when the scan\'s own ground points at the road inside the cluster agree with NOAA within 0.3 m.'),
    'ground_away': ('Ground disagreement (unknown cause) away from roads',
                    'Which ground is right here: NOAA 2017, the other survey (today\'s game ground inside the hi square, raw 3DEP outside it), or neither (mask and fill).',
                    'NOAA (the rebuild\'s one DEM product): more than 10 m from any road, it moves lots and terrain only.'),
}


def classify(U, ii, O, state, stacked, stack_pairs, cls, v, h, dem, wl, runs, rstat, fm):
    st_ = state[ii]; L = U['len_m']; rr = U['runs']; tot = L['total']
    bo = O['bored']
    hasT = bool(bo[ii].any()); hasS = bool(stacked[ii].any()); tunL = float(wl[ii][bo[ii]].sum()); covL = float(wl[ii][(cls[ii] == 3) & ~bo[ii]].sum())
    nm = ' / '.join(U['names'][:2]) or 'unnamed road'
    under = {'overpass': 'an overpass', 'viaduct': 'a viaduct', 'stacked': 'an interchange', 'rail_overpass': 'a rail bridge',
             'rail_viaduct': 'an elevated railway', 'water_bridge': 'a bridge', 'unresolved': 'a structure', 'post_scan': 'a new structure',
             'tunnel_short': 'a short tunnel', 'tunnel_long': 'a tunnel'}.get(U['group_kind'], 'something overhead (no census structure: canopy or an unmapped deck)')
    closes, check = False, ''
    eh = [e for r in rr for e in r['ends_m'] if e is not None]
    U['_h'] = float(np.median(eh)) if eh else float(np.nanmedian(np.where(np.isfinite(h[ii]), h[ii], dem[ii]))) if np.isfinite(dem[ii]).any() else 30.0
    if L['post_scan'] > 0:
        pat = 'post_scan'
        ps_ = U.get('_ps') or {}
        pr = [q for q in ps_.get('runs', []) if q['verdict'] != 'seen' and bool(np.any((ii >= q['i0']) & (ii <= q['i1'])))]
        ev = '; '.join(f"way {q['way']}: {q['why']}" for q in sorted(pr, key=lambda q: -q['len_m'])[:2]) or 'the scan does not see the deck'
        why = (f"{fm(L['post_scan'])} of road on {U['group_name'] or 'a structure'} built after the 2017 scan ({ps_.get('candidate') or 'census'}; "
               f"the 2017 scan contradicts the deck: {ev}).")
        closes, check = False, 'no default (owner: decide individually)'
        eff = ('L', 'a whole structure to author') if L['post_scan'] > 500 else ('M', 'a short structure: a few heights')
    elif tunL >= 0.5 * tot:
        tr = [r for r in rr if r['tunnel']]; tl = sum(r['len_m'] for r in tr)
        opn = any(r['open'] for r in tr)
        if opn:
            pat = 'tunnel_open'; why = f"{fm(tl)} in a tunnel ({nm}); at least one portal has no measured height to tie to."
            eff = ('L', 'long tunnel, a portal to find') if tl > 500 else ('M', 'a portal height and a slope')
        elif tl <= TUN_SHORT and len(tr) <= 4:
            pat = 'tunnel_portals'
            g = max([abs(r['grade_pct']) for r in tr] or [0.0])
            why = f"{fm(tl)} covered ({nm}); both portals measured" + (f", slope between them up to {g:.1f}%." if tr else '.')
            closes = g <= 6.0 and len(tr) == len(rr)
            check = f'max slope between portals {g:.1f}% ({"<=" if g <= 6 else ">"} 6%)'
            ri, rh, rv = [], [], []
            for r in tr:
                R = runs[r['_q']]; seg = np.arange(R['i0'], R['i1'] + 1); t = (O['s'][seg] - R['sa']) / max(R['sb'] - R['sa'], 1.0)
                ri.append(seg); rh.append(R['ha'] + t * (R['hb'] - R['ha']))
                rv.append(dict(road=r['road'], way=r['way'], portal_a=dict(s=round(R['sa'], 1), h=round(R['ha'], 2)), portal_b=dict(s=round(R['sb'], 1), h=round(R['hb'], 2)), slope_pct=r['grade_pct'], length_m=r['gap_m']))
            if ri: U['_rh'] = (np.concatenate(ri), np.concatenate(rh))
            U['_res'] = dict(profile='straight slope between the measured portal heights', tubes=rv)
            if len(tr) < len(rr): check += f'; also {len(rr) - len(tr)} hidden stretches outside the tunnel'
            eff = ('S', 'confirm one straight slope per tube')
        else:
            pat = 'tunnel_long'; why = f"{fm(tl)} in a tunnel ({nm}), portals measured; a long tunnel's profile (low point) cannot be eased."
            eff = ('L', 'long tunnel: portal + low-point pins per tube') if tl > 600 or len(tr) > 2 else ('M', 'portal + low-point pins')
    elif hasS:
        pat = 'stacked'
        nroads = len({r['road'] for r in rr if r['stacked']})
        why = f"{fm(L['hidden'])} hidden on {nroads} roads stacked within 4 m of each other under {under} ({nm}); the scan cannot say which is on which level."
        ok = rr and all((not r['open']) and abs(r['grade_pct']) <= 100 * og.GRADE_MAX for r in rr)
        if ok:   # clearance between the eased levels at every stacked pair in the unit, in the tag order
            ez = {}
            for r in rr:
                R = runs[r['_q']]
                for j in range(R['i0'], R['i1'] + 1): ez[j] = R['ha'] + (O['s'][j] - R['sa']) / max(R['sb'] - R['sa'], 1.0) * (R['hb'] - R['ha'])
            iis = set(ii.tolist()); prs = [(a, b) for a, b in stack_pairs if a in iis and b in iis]
            bad = 0
            for a, b in prs:
                if a not in ez or b not in ez: bad += 1; continue
                hi_, lo_ = (a, b) if O['L'][a] > O['L'][b] else (b, a)
                if ez[hi_] - ez[lo_] < CLEAR: bad += 1
            ok = bool(prs) and bad == 0
            cl_ = [float(ez[hi_] - ez[lo_]) for a, b in prs if a in ez and b in ez for hi_, lo_ in [((a, b) if O['L'][a] > O['L'][b] else (b, a))]]
            check = f'{len(prs)} stacked sample pairs, {bad} without >= 4 m clearance in the tag order' + (f'; least clearance {min(cl_):.1f} m' if cl_ else '')
            if ez:
                kk = np.array(sorted(ez)); U['_rh'] = (kk, np.array([ez[k_] for k_ in kk]))
            U['_res'] = dict(level_order='OSM layer tags', least_clearance_m=round(min(cl_), 2) if cl_ else None,
                             levels=[dict(road=r['road'], way=r['way'], layer=int(O['L'][runs[r['_q']]['i0']]), end_a=r['ends_m'][0], end_b=r['ends_m'][1], slope_pct=r['grade_pct'],
                                          length_m=r['gap_m']) for r in rr])
        else: check = 'a run with an open end or a slope > 8%'
        closes = bool(ok)
        eff = ('L', f'{nroads} roads on stacked levels') if nroads > 3 or tot > 600 else ('M', f'{nroads} roads on two levels')
    elif L['mixed'] >= 0.5 * tot:
        cn = int(np.sum(O['jump'][ii]))
        if not O['jump'][ii].any():
            pat = 'tag_contra'; why = f"{fm(L['mixed'])} of {nm} is tagged as a bridge, but the scan sees ground there that is not at the bare-earth height (or has something overhead)."
            eff = ('S', 'one yes/no')
        else:
            pat = 'mixed'; why = f"{fm(L['mixed'])} of {nm}: the measured height jumps by more than 1 m between neighbouring samples ({cn} samples), so the scan is reading the deck in some places and the ground under it in others."
            # default: samples within 1 m of the straight line between the measured samples just outside the stretch
            a, b = ii.min(), ii.max(); rdx = O['road'][a]
            a0 = a - 1 if a - 1 >= 0 and O['road'][a - 1] == rdx and v[a - 1] in (1, 2) else None
            b0 = b + 1 if b + 1 < len(v) and O['road'][b + 1] == rdx and v[b + 1] in (1, 2) else None
            if a0 is not None and b0 is not None and len(np.unique(O['road'][ii])) == 1:
                gr = (h[b0] - h[a0]) / max(O['s'][b0] - O['s'][a0], 1.0)
                line = h[a0] + (O['s'][ii] - O['s'][a0]) * gr
                on = np.abs(h[ii] - line) <= 1.0
                closes = abs(gr) <= og.GRADE_MAX and on.mean() >= 0.5
                check = f'line slope {100 * gr:.1f}%, {int(on.sum())} of {len(ii)} samples on it'
                own = np.where(on, h[ii], np.nan)   # the road's own: the samples on the line; the others eased between their own neighbours
                sx_ = O['s'][ii]; kk = np.flatnonzero(np.isfinite(own)); kk = kk[np.argsort(sx_[kk])]
                eh = np.interp(sx_, np.r_[O['s'][a0], sx_[kk], O['s'][b0]], np.r_[h[a0], own[kk], h[b0]])
                U['_rh'] = (ii, eh); U['_own'] = on
                U['_res'] = dict(line=dict(s0=round(float(O['s'][a0]), 1), h0=round(float(h[a0]), 2), s1=round(float(O['s'][b0]), 1), h1=round(float(h[b0]), 2), slope_pct=round(100 * float(gr), 2)),
                                 own_samples=int(on.sum()), eased_samples=int((~on).sum()), rule='samples within 1 m of the line are the road\'s own; the rest eased between them')
            else: check = 'not a single stretch with measured samples at both ends'
            eff = ('S', 'one pick per stretch') if U['n_pieces'] <= 2 and tot <= 100 else ('M', f"{U['n_pieces']} stretches to pick")
    elif L['no_data'] >= 0.5 * tot and (cls[ii] == 1).mean() >= 0.5:
        pat = 'deck_nodata'; why = f"{fm(L['no_data'])} of deck on {nm} has no scan points (zone cut, outside the fetched zones, or nothing classed there)."
        closes, check = False, 'a data step first: re-fetch the point tile (not run here: no network); review only if that fails'
        eff = ('M', 'pins along a deck if the re-fetch fails')
    else:
        opn = [r for r in rr if r['open']]
        grade = [r for r in rr if not r['open'] and ('grade' in r['why'])]
        if opn and not (grade or [r for r in rr if not r['open']]):
            pat = 'open_end'; why = f"{fm(tot)} of {nm} unseen under {under}; it runs into a dead end, the scope edge or more hidden road, so one end has no measured height."
        elif grade:
            pat = 'under_grade'; g = max(grade, key=lambda r: abs(r['grade_pct']))
            why = f"{fm(tot)} of {nm} unseen under {under}; its measured ends ({g['ends_m'][0]:.1f} m and {g['ends_m'][1]:.1f} m, {g['gap_m']:.0f} m apart) imply {g['why']}, too steep or too sharp a change to trust."
        elif opn:
            pat = 'open_end'; why = f"{fm(tot)} of {nm} unseen under {under}; {len(opn)} of its hidden stretches have no measured height at one end."
        else:
            pat = 'under_long'; g = max(rr, key=lambda r: r['len_m']) if rr else None
            why = f"{fm(tot)} of {nm} unseen under {under}" + (f"; longest hidden stretch {fm(g['len_m'])} between measured ends ({g['ends_m'][0]:.1f} m and {g['ends_m'][1]:.1f} m, slope {g['grade_pct']:.1f}%), longer than the 60 m the rules will ease." if g else '.')
        if pat in ('under_grade', 'under_long'):
            ok = bool(rr); worst = 0.0; stepmx = 0.0
            for r in rr:
                R = runs[r['_q']]; seg = np.arange(R['i0'], R['i1'] + 1)
                if r['open'] or (cls[seg] == 1).any() or bo[seg].any() or stacked[seg].any() or (O['L'][seg] > 0).any() or not np.isfinite(dem[seg]).all(): ok = False; break
                ia, ib = R['ia'], R['ib']
                de = max(abs(dem[ia] - h[ia]) if np.isfinite(dem[ia]) else 9, abs(dem[ib] - h[ib]) if np.isfinite(dem[ib]) else 9)
                sq = np.r_[ia, seg, ib]   # (the steps into the stretch from its measured ends count too: audit 2026-12-13, a one-sample DEM pit passed)
                stp = float(np.nanmax(np.abs(np.diff(dem[sq])))) if np.isfinite(dem[sq]).all() else 9.0
                worst = max(worst, de); stepmx = max(stepmx, stp)
            closes = ok and worst <= DEM_END_TOL and stepmx <= DEM_STEP
            check = (f'DEM vs measured ends up to {worst:.2f} m, largest DEM step {stepmx:.2f} m' if ok else 'a run on a deck, in a tunnel, open, or without DEM')
            if ok:
                segs = [np.arange(runs[r['_q']]['i0'], runs[r['_q']]['i1'] + 1) for r in rr]; kk = np.concatenate(segs)
                U['_rh'] = (kk, dem[kk].astype(np.float64))
                U['_res'] = dict(height_source='the bare-earth DEM (NOAA 2017) through the hidden stretch', ends_vs_dem_max_m=round(worst, 2), largest_dem_step_m=round(stepmx, 2),
                                 stretches=[dict(road=r['road'], way=r['way'], length_m=r['len_m'], ends_m=r['ends_m']) for r in rr])
            if hasT: why += f' Includes {fm(tunL)} of tunnel.'
            if covL: why += f' {fm(covL)} of it is tagged covered (OSM covered=yes: under a deck or building, open at the sides).'
        n = len(rr)
        eff = ('S', 'one stretch, one or two pins') if n <= 2 and tot <= 150 else ('M', f'{n} stretches, a few pins') if n <= 6 and tot <= 600 else ('L', f'{n} stretches, {fm(tot)}')
    U['pattern'] = pat; U['why'] = why; U['answer'] = PAT[pat][1]
    U['effort'], U['effort_why'] = eff
    U['default'] = dict(proposed=PAT[pat][2], closes=bool(closes) and PAT[pat][2] is not None, check=check)


def ground_units(O, x, z, v, h, dem, src, insc, fm, area):
    """unknown ground-difference clusters in scope, from both grids (inside hi: NOAA vs the game ground; outside: NOAA vs raw
    3DEP): large ones are units; small ones get a rule (counted)"""
    scope = shapely.union_all([Polygon(np.asarray(r).reshape(-1, 2)) for r in json.load(open(OUT / 'scope.json'))['scope']])
    shapely.prepare(scope)
    pts = shapely.points(x[insc], z[insc]); idx = np.flatnonzero(insc); tree = shapely.STRtree(pts)
    out = []; small = collections.Counter(); ground_units.by_grid = {}
    for D, pre, other in ((GND, 'G', "today's game ground"), (GND / 'out', 'GO', 'raw 3DEP')):
        if not (D / 'clusters.json').exists(): continue
        G = json.load(open(D / 'clusters.json'))['recs']; V = {r['id']: r for r in json.load(open(D / 'view' / 'clusters.json'))['recs']}
        bg = collections.Counter()
        for c in G:
            if c['tier'] == 'cluster': bg[c['cls']] += 1
            if c['cls'] != 'unknown' or not shapely.contains_xy(scope, float(c['x']), float(c['z'])): continue
            o = V.get(c['id'], {}).get('o') or []
            polys = [Polygon(np.asarray(r).reshape(-1, 2)).buffer(0) for r in o if len(r) >= 6]
            poly = shapely.union_all(polys) if polys else shapely.Point(c['x'], c['z']).buffer(max(np.sqrt(c['area_m2'] / np.pi), 3))
            near = idx[tree.query(poly, predicate='dwithin', distance=NEAR_ROAD)]
            inside = idx[tree.query(poly, predicate='intersects')]
            q = inside if len(inside) else near
            sc = q[(v[q] == 1) & np.isin(src[q], (1, 2))]
            with np.errstate(invalid='ignore'): dd = np.abs(h[sc] - dem[sc])
            conf = len(sc) >= 3 and bool(np.isfinite(dd).all()) and float(np.median(dd)) <= GROUND_TOL
            smooth = False
            if len(inside):
                ext_ = np.unique(np.clip(np.r_[inside - 1, inside, inside + 1], 0, len(dem) - 1))
                dd2 = np.abs(np.diff(dem[ext_])); same = O['road'][ext_[1:]] == O['road'][ext_[:-1]]; cons = np.diff(ext_) == 1
                dd2 = dd2[same & cons]; smooth = bool(len(dd2)) and bool(np.isfinite(dd2).all()) and float(dd2.max()) <= DEM_STEP
            isnear = len(near) > 0
            if c['tier'] == 'small':
                small['n'] += 1; small['near' if isnear else 'away'] += 1; small[pre + ' n'] += 1
                if isnear and conf: small['near, scan confirms NOAA'] += 1
                if isnear and not conf: small['near, left'] += 1
                if isnear and not conf and smooth: small['near, left, NOAA smooth along the road (alternative default)'] += 1
                small['ha_left'] += (c['area_m2'] / 1e4) if (isnear and not conf) else 0
                continue
            lat, lon = ll(c['x'], c['z'])
            pat = 'ground_road' if isnear else 'ground_away'
            d = float(c['d_mean'])
            why = (f"{c['area_m2']:.0f} m2 where NOAA 2017 is {d:+.1f} m from {other} (extreme {float(c['d_ext']):+.1f} m) and the rules found no cause"
                   + (f"; {len(near)} road samples within {NEAR_ROAD:.0f} m." if isnear else '; no road within 10 m.'))
            b = [float(q_) for q_ in c['bbox']]
            ar = 'new' if area[near].size and (area[near] == 2).mean() >= 0.5 else ('new' if not len(near) and _in_new(c['x'], c['z']) else 'baked')
            out.append(dict(id=f"{pre}{int(c['id']):05d}", group=None, group_kind='ground', group_name=None, borough=c['boro'], names=[], roads=sorted({int(q_) for q_ in O['road'][near]}),
                            ways=[], n_pieces=1, len_m=dict(hidden=0, no_data=0, mixed=0, post_scan=0, total=0), area_m2=float(c['area_m2']), noaa_minus_other_m=d, compared_with=other,
                            bbox=[round(q_, 1) for q_ in b], centre=[float(c['x']), float(c['z'])], lat=lat, lon=lon, runs=[], cluster=int(c['id']), grid=D.name,
                            pattern=pat, why=why, answer=PAT[pat][1], effort='S', effort_why='one pick for the patch', area=ar,
                            default=dict(proposed=PAT[pat][2], closes=(not isnear) or conf,
                                         check='away from roads' if not isnear else (f'scan ground at {len(sc)} road samples vs NOAA: median {float(np.median(dd)):.2f} m' if len(sc) else 'no scan ground points at the road')),
                            scan_vs_noaa_m=round(float(np.median(dd)), 2) if len(sc) else None, scan_n=int(len(sc)), u_N=c.get('u_N'), u_other=c.get('u_G'), pos=c.get('pos'),
                            alt_smooth=bool(smooth), _o=[[int(round(t)) for t in r] for r in o], _h=float(c.get('N_mean') or 30), _near=near))
        ground_units.by_grid[pre] = dict(compared_with=other, clusters_by_cause=dict(bg))
    ground_units.small = dict(small)
    return out


_NEWP = []
def _in_new(px, pz):
    if not _NEWP:
        g = shapely.union_all([Polygon(np.asarray(r).reshape(-1, 2)).buffer(0) for r in json.load(open(OUT / 'scope.json'))['new_area'] if len(r) >= 6]); shapely.prepare(g); _NEWP.append(g)
    return bool(shapely.contains_xy(_NEWP[0], float(px), float(pz)))


def table(recs, insc_g):
    T = collections.defaultdict(lambda: [0, 0.0, 0.0, 0.0])
    for g, r in recs.items():
        if not insc_g.get(int(g)): continue
        for k in (r['kind'], 'ALL'):
            t = T[(k, r['disposition'])]; t[0] += 1; t[1] += r['structure_m'] / 1000; t[2] += r['hidden_m'] / 1000; t[3] += r['nodata_m'] / 1000
    return T


def write(allu, units, gun, state, O, x, z, road, wl, km, R1, R2, insc, sg, census, t0):
    # ---- dispositions before / after, in scope (a group is in scope when >= half its samples are; else by its centre)
    scope = shapely.union_all([Polygon(np.asarray(r).reshape(-1, 2)) for r in json.load(open(OUT / 'scope.json'))['scope']])
    cnt = np.bincount(sg[sg >= 0], minlength=max(census) + 1); cin = np.bincount(sg[(sg >= 0) & insc], minlength=max(census) + 1)
    insc_g = {g: (cin[g] >= 0.5 * cnt[g]) if cnt[g] else bool(shapely.contains_xy(scope, *census[g]['centre'])) for g in census}
    kinds = ['overpass', 'viaduct', 'stacked', 'tunnel_short', 'tunnel_long', 'water_bridge', 'post_scan', 'unresolved', 'rail_overpass', 'rail_viaduct', 'ALL']
    T1, T2 = table(R1, insc_g), table(R2, insc_g)
    Ls = ['Dispositions of the census groups inside the scope (all five boroughs), rules v1 (before) and v2 (after)',
          'cells: groups / structure km / measured hidden km / no-data km', '']
    for nm, T in (('BEFORE (v1)', T1), ('AFTER (v2: side-join hop, deck tag on bare earth)', T2)):
        Ls += [nm, f"{'kind':14s}" + ''.join(f'{d:>27s}' for d in og.DISP)]
        for k in kinds:
            Ls.append(f'{k:14s}' + ''.join(f'{T[(k, d)][0]:>6d} {T[(k, d)][1]:>6.1f} {T[(k, d)][2]:>6.1f} {T[(k, d)][3]:>6.1f}' for d in og.DISP))
        Ls.append('')
    moves = collections.Counter((R1[g]['disposition'], R2[g]['disposition']) for g in R2 if insc_g.get(int(g)))
    Ls += ['moves (before -> after): ' + ', '.join(f'{a} -> {b} {n}' for (a, b), n in sorted(moves.items()) if a != b)]
    rs1 = collections.Counter(); rs2 = collections.Counter()
    for RR, rs in ((R1, rs1), (R2, rs2)):
        for g, r in RR.items():
            if insc_g.get(int(g)) and r['disposition'] == 'decide':
                for w in r['why']:
                    k = w.split(' (')[0].split(':')[0].strip()
                    if k.startswith('tunnel'): k = 'tunnel'
                    if k.startswith('not-seen run'): k = 'not-seen run: ' + w.split(': ')[1].split(' ')[0]
                    rs[k] += 1
    Ls += ['decide reasons (groups; a group can have several): ' + '; '.join(f'{k} {rs1[k]} -> {rs2[k]}' for k in sorted(set(rs1) | set(rs2), key=lambda q: -rs1[q]))]
    tc = [t for g, r in R2.items() if insc_g.get(int(g)) for t in r.get('tag_corrections', [])]
    Ls += [f'rule v2b tag corrections in scope: {len(tc)} deck-tag runs, {sum(t["tag_len_m"] for t in tc):.0f} m']
    (OUT / 'dispositions_before_after.txt').write_text('\n'.join(Ls) + '\n')
    disp = {'before': {f'{k}|{d}': T1[(k, d)] for k in kinds for d in og.DISP}, 'after': {f'{k}|{d}': T2[(k, d)] for k in kinds for d in og.DISP}}

    final_queue(allu, state, wl, km, disp, t0)
    V = OUT / 'view'
    # state polylines (states 2..7): per road, consecutive samples of one state, 1 m coordinates; the sample before and after
    # join on so that lines meet
    lines = collections.defaultdict(list)
    ss = state; ch = np.flatnonzero((ss[1:] != ss[:-1]) | (road[1:] != road[:-1])) + 1
    bnd = np.r_[0, ch, len(ss)]
    for a, b in zip(bnd[:-1], bnd[1:]):
        k = int(ss[a])
        if k < 2: continue
        a2 = a - 1 if a > 0 and road[a - 1] == road[a] else a; b2 = b + 1 if b < len(ss) and road[b] == road[a] else b
        c = np.c_[x[a2:b2], z[a2:b2]]
        lines[k].append([int(round(q)) for q in c.ravel()])
    json.dump({STATES[k]: lines[k] for k in sorted(lines)}, open(V / 'state.json', 'w'), separators=(',', ':'))
    import shutil; shutil.copy(OUT / 'scope.json', V / 'scope.json')
    print(f'done {time.time() - t0:.1f}s')


# ======================= approved defaults, applied =======================
APPROVED = {  # pattern: (rule id, rule as approved by the owner, 2026-12-13; numbers = the earlier queue's pattern numbers)
    'ground_away': ('default 1', 'ground patch away from roads -> NOAA'),
    'mixed': ('default 2', 'mixed surfaces -> keep the samples on the line between the measured ends, ease the rest (line slope <= 8%, half the samples on it)'),
    'under_long': ('default 4', 'street under a structure, long hidden stretch -> the DEM, when it meets both measured ends within 0.3 m (no 5 m DEM step > 0.4 m)'),
    'tunnel_portals': ('default 5', 'short tunnel with both portals measured -> straight slope, when <= 150 m and <= 6%'),
    'under_grade': ('default 6', 'street under a structure, implausible slope -> the DEM, when it meets both measured ends within 0.3 m (no 5 m DEM step > 0.4 m)'),
    'ground_road': ('default 7', 'ground patch at a road -> NOAA, when the scan\'s own ground at the road agrees within 0.3 m'),
    'stacked': ('default 8', 'stacked levels -> the OSM level order, when every level has both ends measured, slopes <= 8% and the levels clear by >= 4 m'),
}
# {pattern: extra rule} a default must also meet, set after the audit (2026-12-13). Default 1 closed NOAA patches that are bumps
# NOAA alone has (flat-topped plateaus with steep sides, narrow spikes: a building or structure NOAA kept as ground). First audit:
# 6 of 10 overturned; (a) NOAA bump >= 1.5 m over its rim reopened: 4 of 10; (b) also NOAA-higher with u_N >= 0.5: 4 of 10 (NOAA
# pits with flat floors and steep walls, i.e. 2017 excavations, and plateaus). Final rule (c): a patch away from roads closes on
# NOAA only where NOAA is continuous with its own rim (|u_N| < 1.0 m): the bump or pit is in the other ground, not in NOAA
TIGHTEN = json.loads(os.environ.get('TIGHTEN', '{"ground_away": "noaa_continuous"}'))


def tightened(U):
    """an extra condition a default must also meet after the audit (None = passes); returns the reason it fails"""
    t = TIGHTEN.get(U['pattern'])
    if not t: return None
    r = U.get('_res') or {}
    if t == 'dem_ends_0.15' and (r.get('ends_vs_dem_max_m') or 0) > 0.15: return 'tightened: DEM vs measured ends > 0.15 m'
    if t == 'mixed_own_0.7' and r.get('own_samples', 0) < 0.7 * max(1, r.get('own_samples', 0) + r.get('eased_samples', 0)): return 'tightened: < 70% of the samples on the line'
    if t == 'scan_n_5' and (U.get('scan_n') or 0) < 5: return 'tightened: fewer than 5 scan ground samples at the road'
    if t == 'noaa_continuous' and (U.get('u_N') is None or abs(U['u_N']) >= 1.0):
        return f"tightened (audit): NOAA has its own bump or pit here (u_N {U.get('u_N')} m over its rim)"
    if t == 'noaa_lower_or_continuous' and (U.get('pos') or 0) > 0.4 and (U.get('u_N') is None or U['u_N'] >= 0.5):
        return f"tightened (audit): NOAA is the higher surface ({100 * (U.get('pos') or 0):.0f}% of cells) and stands {U.get('u_N')} m over its own rim"
    if t == 'no_noaa_bump' and (U.get('u_N') or 0) >= 1.5 and (U.get('u_other') is None or U['u_other'] < 1.0):
        return f"tightened (audit): NOAA stands {U['u_N']:+.1f} m over its rim where the other ground does not ({U.get('u_other')}): a structure NOAA may have kept"
    return None


def resolve(allu):
    for U in allu:
        p = U['pattern']; d = U['default']
        if p in APPROVED and d['closes']:
            why = tightened(U)
            if why: d['check'] += '; ' + why; d['closes'] = False
        if p in APPROVED and d['closes']:
            U['status'] = 'closed'; U['resolved_by'] = f'{APPROVED[p][0]}: {APPROVED[p][1]}'
            if p.startswith('ground'):
                U['_res'] = dict(height_source='NOAA 2017 bare earth (the checked ground, as fetched)', compared_with=U.get('compared_with'),
                                 scan_vs_noaa_median_m=U.get('scan_vs_noaa_m'), scan_samples=U.get('scan_n'))
            U['resolution'] = U.get('_res') or {}
        else:
            U['status'] = 'open'; U['resolved_by'] = None; U['resolution'] = None
            U['decide'] = 'decide' if p == 'post_scan' else None


def audit(allu, O, x, z, state, road, h, dem, area, n=10, seed=638):
    """10 closed units at random per default (fewer if fewer): the data for audit_draw.py (profile of the road's samples with
    the resolution drawn against the measurements, and the map), queue/audit/<id>.npz; the list in queue/audit.json, with the
    verdicts from queue/audit_verdicts.json when present ({id: [keep|overturn, reason]})."""
    import random
    D = OUT / 'audit'; D.mkdir(exist_ok=True)
    rnd = random.Random(seed); pick = {}
    # AUDIT_FRESH=pattern,...: for a default whose inputs changed since the run in UNITS_PREV, a fresh draw: every closure that is
    # new since then, then closures not drawn before (AUDIT_PREV's audit.json) at random, n in all (seed + 1); the other defaults
    # keep AUDIT_PREV's draw while every unit in it is still closed by them
    fresh = [q for q in os.environ.get('AUDIT_FRESH', '').split(',') if q]
    fu = Path(os.environ.get('UNITS_PREV') or '')
    prev_closed = {k for k, r in json.load(open(fu))['units'].items() if r['status'] == 'closed'} if fresh and fu.is_file() else set()
    fa = Path(os.environ.get('AUDIT_PREV') or '')
    prev_aud = json.load(open(fa)) if fa.is_file() else {}
    drawn = {q for r in prev_aud.values() for q in r['sampled']} if fresh else set()
    rnd2 = random.Random(seed + 1); audit.fresh = {}
    for p in APPROVED:
        cl = sorted([U for U in allu if U['pattern'] == p and U['status'] == 'closed'], key=lambda U: U['id'])
        pick[p] = rnd.sample(cl, min(n, len(cl)))
        byid = {U['id']: U for U in cl}
        if p not in fresh and p in prev_aud and prev_aud[p]['sampled'] and all(q in byid for q in prev_aud[p]['sampled']):
            pick[p] = [byid[q] for q in prev_aud[p]['sampled']]   # (inputs unchanged: the earlier draw and its verdicts stand)
        if p in fresh:
            new = [U for U in cl if U['id'] not in prev_closed]
            rest = [U for U in cl if U['id'] in prev_closed and U['id'] not in drawn]
            pick[p] = (new + rnd2.sample(rest, max(0, min(n - len(new), len(rest)))))[:max(n, len(new))]
            audit.fresh[p] = dict(new_closures=[U['id'] for U in new], drawn=[U['id'] for U in pick[p]])
    gr = {}
    for nm in ('', 'out'):
        f = GND / nm / 'grids.npz' if nm else GND / 'grids.npz'
        if f.exists():
            g = np.load(f); gr[nm] = dict(N=g['N'], G=g['G'], T=g['T'], x0=float(g['x0']), z0=float(g['z0']), sp=float(g['sp']))
    S2 = np.load(NET / 'samples.npz'); sx, sz = S2['x'], S2['z']
    for p, us in pick.items():
        for U in us:
            out = dict(id=U['id'], pattern=p, title=PAT[p][0], rule=U['resolved_by'], why=U['why'], check=U['default']['check'], boro=U['borough'], area=U['area'],
                       names=U['names'][:2], res=U['resolution'])
            b = U['bbox']; pad = 120.0
            mk = (sx >= b[0] - pad) & (sx <= b[2] + pad) & (sz >= b[1] - pad) & (sz <= b[3] + pad)
            arr = dict(mx=sx[mk], mz=sz[mk], mst=state[mk], mroad=road[mk], o=np.array([v_ for r in U['_o'] for v_ in r] + [-1e9], np.float32) if U['_o'] else np.zeros(0, np.float32),
                       olen=np.array([len(r) for r in U['_o']], np.int32))
            if not p.startswith('ground'):
                ii = U['_ii']; rh = U.get('_rh')
                rs = collections.Counter(road[ii].tolist()).most_common(3); prof = []
                for k_, (r_, _) in enumerate(rs):
                    jj = ii[road[ii] == r_]; a_, b_ = jj.min(), jj.max()
                    lo_, hi_ = a_, b_
                    while lo_ > 0 and road[lo_ - 1] == r_ and O['s'][a_] - O['s'][lo_ - 1] <= 80: lo_ -= 1
                    while hi_ + 1 < len(road) and road[hi_ + 1] == r_ and O['s'][hi_ + 1] - O['s'][b_] <= 80: hi_ += 1
                    seg = np.arange(lo_, hi_ + 1)
                    arr[f's{k_}'] = O['s'][seg]; arr[f'h{k_}'] = h[seg]; arr[f'd{k_}'] = dem[seg]; arr[f'st{k_}'] = state[seg]; arr[f'u{k_}'] = np.isin(seg, ii)
                    arr[f'v{k_}'] = O['verdict'][seg]
                    if rh is not None:
                        m_ = np.isin(rh[0], seg); idx_ = rh[0][m_]; o_ = np.argsort(O['s'][idx_])
                        arr[f'rs{k_}'] = O['s'][idx_][o_]; arr[f'rh{k_}'] = rh[1][m_][o_]
                    if U.get('_own') is not None and k_ == 0: arr['own_s'] = O['s'][ii][U['_own']]; arr['own_h'] = h[ii][U['_own']]
                    prof.append(dict(road=int(r_), name=next((nm_ for nm_ in U['names']), '')))
                out['profiles'] = prof
            else:
                g = gr.get(U.get('grid') if U.get('grid') == 'out' else '')
                if g is not None:   # a section through the patch along its long side, 3x its size
                    bx = U['bbox']; cx_, cz_ = U['centre']; L_ = max(bx[2] - bx[0], bx[3] - bx[1]) * 1.5 + 40
                    dx, dz = (1.0, 0.0) if bx[2] - bx[0] >= bx[3] - bx[1] else (0.0, 1.0)
                    t_ = np.arange(-L_, L_ + 0.1, g['sp'] / 2); px, pz = cx_ + t_ * dx, cz_ + t_ * dz
                    I_ = np.round((px - g['x0']) / g['sp']).astype(int); J_ = np.round((pz - g['z0']) / g['sp']).astype(int)
                    okk = (I_ >= 0) & (J_ >= 0) & (I_ < g['N'].shape[1]) & (J_ < g['N'].shape[0])
                    for key in 'NGT':
                        vv = np.full(len(t_), np.nan); A = g[key]; q_ = A[J_[okk], I_[okk]]; vv[okk] = np.where(q_ == -32768, np.nan, q_ / 100.0); arr['x_' + key] = vv
                    arr['x_t'] = t_
                near = U.get('_near')
                if near is not None and len(near):
                    r_ = collections.Counter(road[near].tolist()).most_common(1)[0][0]; jj = near[road[near] == r_]
                    lo_, hi_ = jj.min(), jj.max()
                    while lo_ > 0 and road[lo_ - 1] == r_ and O['s'][jj.min()] - O['s'][lo_ - 1] <= 60: lo_ -= 1
                    while hi_ + 1 < len(road) and road[hi_ + 1] == r_ and O['s'][hi_ + 1] - O['s'][jj.max()] <= 60: hi_ += 1
                    seg = np.arange(lo_, hi_ + 1)
                    arr['s0'] = O['s'][seg]; arr['h0'] = h[seg]; arr['d0'] = dem[seg]; arr['st0'] = state[seg]; arr['u0'] = np.isin(seg, near); arr['v0'] = O['verdict'][seg]
                    arr['src0'] = O['src'][seg]
            np.savez_compressed(D / f"{U['id']}.npz", meta=np.frombuffer(json.dumps(out, default=float).encode(), np.uint8), **arr)
            U['audited'] = True
    ver = json.load(open(OUT / 'audit_verdicts.json')) if (OUT / 'audit_verdicts.json').exists() else {}
    rec = {}
    for p, us in pick.items():
        vs = {U['id']: ver.get(U['id']) for U in us}
        nv = [v_ for v_ in vs.values() if v_]; no = sum(1 for v_ in nv if v_[0] == 'overturn')
        rec[p] = dict(rule=APPROVED[p], closed=sum(1 for U in allu if U['pattern'] == p and U['status'] == 'closed'), sampled=[U['id'] for U in us],
                      verdicts=vs, looked=len(nv), overturn=no, overturn_rate=round(no / len(nv), 2) if nv else None, tightened=TIGHTEN.get(p),
                      fresh=getattr(audit, 'fresh', {}).get(p))
    json.dump(rec, open(OUT / 'audit.json', 'w'), indent=1)
    audit.rec = rec


# ======================= the final queue (open units, in an order of work) =======================
WORK_ORDER = [  # hardest to undo first: what other answers rest on comes first
    ('post_scan', 'a structure as built after the scan fixes the heights of everything on it and next to it'),
    ('stacked', 'which road is on which level decides the clearances and the heights of every road around it'),
    ('tunnel_long', 'a long tunnel\'s low point and portals tie the roads at both ends'),
    ('tunnel_open', 'an unmeasured portal fixes the slope through the tunnel'),
    ('deck_nodata', 'a deck with no points: fetch the data first, then pins'),
    ('tunnel_portals', 'short tunnel profiles'),
    ('open_end', 'a hidden stretch with one free end'),
    ('under_grade', 'a street under a structure, one pin'),
    ('under_long', 'a street under a structure, confirm a slope'),
    ('mixed', 'which surface is the road\'s own, per stretch'),
    ('tag_contra', 'yes / no on a deck tag'),
    ('ground_road', 'which ground is right at a road'),
    ('ground_away', 'which ground is right away from roads'),
]
WRANK = {p: k for k, (p, _) in enumerate(WORK_ORDER)}
EO = {'S': 0, 'M': 1, 'L': 2}


def final_queue(allu, state, wl, km, disp, t0):
    import shutil
    for f in ('queue.json', 'queue.md'):   # (the queue before this one, kept once)
        if (OUT / f).exists() and not (OUT / f.replace('queue', 'queue_prev')).exists(): shutil.copy2(OUT / f, OUT / f.replace('queue', 'queue_prev'))
    tot = lambda U: U['len_m']['total'] or U.get('area_m2', 0)
    opn = [U for U in allu if U['status'] == 'open']; cls_ = [U for U in allu if U['status'] == 'closed']
    # work items: the open units of one census group (one structure) go together, at the place of the group's hardest pattern
    items = collections.defaultdict(list)
    for U in opn: items[('g', U['group']) if U['group'] is not None else ('u', U['id'])].append(U)
    its = []
    for k, us in items.items():
        r = min(WRANK[U['pattern']] for U in us); its.append(dict(key=k, units=sorted(us, key=lambda U: (WRANK[U['pattern']], -EO[U['effort']], -tot(U))), rank=r,
                                                                 size=sum(tot(U) for U in us), eff=max(EO[U['effort']] for U in us)))
    its.sort(key=lambda it: (it['rank'], -it['eff'], -it['size']))
    order = []
    for n_, it in enumerate(its, 1):
        for U in it['units']: U['work_item'] = n_; U['work_pattern'] = WORK_ORDER[it['rank']][0]; order.append(U)
    for k, U in enumerate(order): U['queue_pos'] = k + 1
    for U in cls_: U['queue_pos'] = None
    def counts(us):
        c = collections.defaultdict(lambda: collections.Counter())
        for U in us: c[U['pattern']][U['effort']] += 1
        return {p: dict(units=sum(c[p].values()), **{e: c[p].get(e, 0) for e in 'SML'}) for p in sorted(c, key=lambda p: WRANK[p])}
    head = dict(units_all=len(allu), closed_by_default=len(cls_), open=len(opn), work_items=len(its),
                closed_by_rule={APPROVED[p][0] + ' ' + p: sum(1 for U in cls_ if U['pattern'] == p) for p in APPROVED},
                open_by_area={a: sum(1 for U in opn if U['area'] == a) for a in ('baked', 'new')},
                open_effort={a: dict(collections.Counter(U['effort'] for U in opn if U['area'] == a)) for a in ('baked', 'new')},
                open_by_pattern={a: counts([U for U in opn if U['area'] == a]) for a in ('baked', 'new')},
                open_road_units={a: sum(1 for U in opn if U['area'] == a and not U['pattern'].startswith('ground')) for a in ('baked', 'new')},
                all_by_area={a: sum(1 for U in allu if U['area'] == a) for a in ('baked', 'new')},
                state_km_in_scope={k: v for k, v in km.items() if not k.startswith(('by_area', 'before'))}, state_km_by_area=km['by_area'],
                state_km_before_defaults=km['before_defaults'], state_km_before_defaults_by_area=km['before_defaults_by_area'], small_ground_rule=ground_units.small,
                ground_clusters=ground_units.by_grid, audit={p: dict(sampled=len(r['sampled']), looked=r['looked'], overturn=r['overturn'], rate=r['overturn_rate'], tightened=r['tightened'])
                                                             for p, r in audit.rec.items()},
                post_scan_open=sum(1 for U in opn if U['pattern'] == 'post_scan'), unit_ids=getattr(assign_ids, 'stats', None))
    clean = lambda U: {k: (vv if k != 'runs' else [{a: b for a, b in r.items() if not a.startswith('_')} for r in vv]) for k, vv in U.items() if not k.startswith('_')}
    prow = [dict(pattern=p, title=PAT[p][0], answer=PAT[p][1], why_here=w, open=sum(1 for U in opn if U['pattern'] == p),
                 open_baked=sum(1 for U in opn if U['pattern'] == p and U['area'] == 'baked'), open_new=sum(1 for U in opn if U['pattern'] == p and U['area'] == 'new'),
                 closed=sum(1 for U in cls_ if U['pattern'] == p), rule=APPROVED.get(p), effort=dict(collections.Counter(U['effort'] for U in opn if U['pattern'] == p)))
            for p, w in WORK_ORDER if any(U['pattern'] == p for U in allu)]
    Q = dict(note='The final queue: OPEN work units only, in an order of work: by pattern, hardest to undo first; the open units of one structure '
                  '(census group) form one work item at the place of its hardest pattern. Closed units (approved defaults) are in units_all.json with '
                  'resolved_by and the resolution. Lengths are sums of 5 m sample weights.',
             scope='all five boroughs (queue/scope_report.txt); area = "baked" (today\'s baked game area) or "new" (the new game map area)',
             headline=head, patterns=prow, dispositions=disp, units=[clean(U) for U in order])
    json.dump(Q, open(OUT / 'queue.json', 'w'), indent=1, default=float)
    json.dump(dict(note='every unit, open and closed', units=[clean(U) for U in order + sorted(cls_, key=lambda U: U['id'])]), open(OUT / 'units_all.json', 'w'), indent=0, default=float)
    # ---- markdown
    k1 = lambda v_: f'{v_:,.1f}'
    M = ['# Final queue: NYC roads rebuild, stages 0-2, all five boroughs', '',
         'Generated by `tools/proto/city/units.py`. Scope: all five boroughs (`scope_report.txt`). The earlier queue (today\'s baked area only, defaults as proposals) is kept as `queue_prev.md`.', '',
         '## Headline', '',
         f"- Units found: **{len(allu)}**. Closed by the approved defaults: **{len(cls_)}** (they stay listed in `units_all.json`, each with the rule that closed it and the values it set). "
         f"**Open: {len(opn)}**, in {len(its)} work items.",
         f"- Open in today's baked area: **{head['open_by_area']['baked']}** (S {head['open_effort']['baked'].get('S', 0)}, M {head['open_effort']['baked'].get('M', 0)}, L {head['open_effort']['baked'].get('L', 0)}; "
         f"{head['open_road_units']['baked']} road units).",
         f"- Open in the new game map area: **{head['open_by_area']['new']}** (S {head['open_effort']['new'].get('S', 0)}, M {head['open_effort']['new'].get('M', 0)}, L {head['open_effort']['new'].get('L', 0)}; "
         f"{head['open_road_units']['new']} road units).",
         f"- Structures built after the 2017 scan: **{head['post_scan_open']}** open `decide` units (no default)."]
    for nm, lab in (('baked', "today's baked area"), ('new', 'the new area')):
        kk = km['by_area'][nm]
        kb = km['before_defaults_by_area'][nm]
        M.append(f"- Road km by state, {lab} (before the defaults): plain ground {k1(kb['ground'])}, seen {k1(kb['seen'])}, eased {k1(kb['eased'])}, hidden {k1(kb['hidden'])}, "
                 f"no data {k1(kb['no-data'])}, mixed {k1(kb['mixed'])}, post-scan {k1(kb['post-scan'])}; after them, {k1(kk['resolved'])} km are closed by a default and "
                 f"{k1(kk['hidden'] + kk['no-data'] + kk['mixed'] + kk['post-scan'])} km stay open.")
    M += ['', '## Defaults applied', '', '| rule | pattern | closed | audited | overturned |', '|---|---|---|---|---|']
    for p, (rid, txt) in APPROVED.items():
        r = audit.rec[p]
        M.append(f"| {rid}: {txt} | {PAT[p][0]} | {r['closed']} | {r['looked']} of {len(r['sampled'])} | {r['overturn']}{' (rule tightened: ' + r['tightened'] + ')' if r['tightened'] else ''} |")
    M += ['', '## Open units by pattern, in order of work', '', '| order | pattern | why it comes here | open (baked / new) | S / M / L | what an answer is |', '|---|---|---|---|---|---|']
    for k, r in enumerate([r for r in prow if r['open']], 1):
        e = r['effort']
        M.append(f"| {k} | {r['title']} | {r['why_here']} | {r['open']} ({r['open_baked']} / {r['open_new']}) | {e.get('S', 0)} / {e.get('M', 0)} / {e.get('L', 0)} | {r['answer']} |")
    M += ['', 'Effort: S = one pick or one or two pins; M = a few pins or stretches; L = a whole structure or many stretches.', '']
    for nm, lab in (('baked', "Today's baked area"), ('new', 'The new game map area')):
        us = [U for U in order if U['area'] == nm]
        M += [f'## {lab}: {len(us)} open units', '']
        for p, _ in WORK_ORDER:
            pu = [U for U in us if U['pattern'] == p]
            if not pu: continue
            M += [f'### {PAT[p][0]} ({len(pu)})', '', f'An answer: {PAT[p][1]}', '', '| queue | unit | work item | where | effort | unresolved | why |', '|---|---|---|---|---|---|---|']
            for U in pu[:40]:
                L = U['len_m']; what = (f"{U.get('area_m2', 0):.0f} m2" if U['pattern'].startswith('ground') else
                                        ', '.join(f'{nm2.replace("_", "-")} {L[k2]:.0f} m' for nm2, k2 in (('hidden', 'hidden'), ('no data', 'no_data'), ('mixed', 'mixed'), ('post-scan', 'post_scan')) if L[k2] > 0))
                nmx = ' / '.join(U['names'][:2]) or (U['group_name'] or '')
                M.append(f"| {U['queue_pos']} | {U['id']} | {U['work_item']} | {U['borough']}: {nmx} ([OSM]({U['osm']})) | {U['effort']} | {what} | {U['why']} |")
            if len(pu) > 40: M.append(f"| | ... {len(pu) - 40} more in queue.json | | | | | |")
            M.append('')
    (OUT / 'queue.md').write_text('\n'.join(M) + '\n')
    # ---- map files
    V = OUT / 'view'; (V / 'audit').mkdir(parents=True, exist_ok=True)
    json.dump([dict(id=U['id'], p=U['pattern'], e=U['effort'], c=U['centre'], b=U['bbox'], o=U['_o'], q=U['queue_pos'], st=U['status'], rb=U['resolved_by'], res=U['resolution'],
                    ar=U['area'], wi=U.get('work_item'), aud=bool(U.get('audited')),
                    why=U['why'], ans=U['answer'], dflt=U['default'], L=U['len_m'], a=U.get('area_m2'), g=U['group'], gk=U['group_kind'], gn=U['group_name'], bo=U['borough'],
                    nm=U['names'], ways=U['ways'][:40], nw=len(U['ways']), roads=U['roads'][:40], lat=U['lat'], lon=U['lon'], osm=U['osm'], stage=U.get('stage_link'), ew=U['effort_why'],
                    cw=U.get('compared_with'), runs=[{a: b for a, b in r.items() if not a.startswith('_')} for r in U['runs'][:8]], nr=len(U['runs']))
               for U in order + cls_], open(V / 'units.json', 'w'), separators=(',', ':'), default=float)
    json.dump(dict(patterns=prow, head=head, titles={p: PAT[p][0] for p in PAT}, rules={p: list(v_) for p, v_ in APPROVED.items()}), open(V / 'queue.json', 'w'), separators=(',', ':'), default=float)
    print(json.dumps(head, indent=1, default=float))


# ======================= exports for the review tool (tools/proto/review), queue/review/ =======================
GAME_REF = 'origin/main'   # today's game data: the committed net.bin.gz (git show; never the worktree's assets/, which may be mid-rebake)


def _game_net():
    """today's game road network (assets/real/nyc/net.bin.gz on GAME_REF, src/netBake.js format): per point x, y, z (game
    frame, m), its road index and flags (1 bridge, 2 span, 4 tube)"""
    import gzip, struct, subprocess
    raw = gzip.decompress(subprocess.run(['git', 'show', f'{GAME_REF}:assets/real/nyc/net.bin.gz'], cwd=HERE, capture_output=True, check=True).stdout)
    hl = struct.unpack('<I', raw[:4])[0]; H = json.loads(raw[4:4 + hl].decode().rstrip()); R, P_, J = H['R'], H['P'], H['J']
    o = 4 + hl; pad = lambda n: (4 - n % 4) % 4
    def at(dt, n):
        nonlocal o
        a = np.frombuffer(raw, dt, n, o); o += n * np.dtype(dt).itemsize; o += pad(o); return a
    rs = at('<u4', R * 3).reshape(R, 3); at('u1', R); planes = at('u1', P_ * 16); pf = at('u1', P_)
    cols = []
    for c in range(4):
        b = c * 4 * P_
        zz = planes[b:b + P_].astype(np.uint32) | (planes[b + P_:b + 2 * P_].astype(np.uint32) << 8) | (planes[b + 2 * P_:b + 3 * P_].astype(np.uint32) << 16) | (planes[b + 3 * P_:b + 4 * P_].astype(np.uint32) << 24)
        v_ = ((zz >> 1).astype(np.int64)) ^ -((zz & 1).astype(np.int64)); cols.append(v_)
    n = rs[:, 0].astype(np.int64); rid = np.repeat(np.arange(R), n); st_ = np.r_[0, np.cumsum(n)[:-1]]
    # (decodeNet sums the second differences back twice per road: from index 1, then from index 0)
    idx = np.arange(P_) - st_[rid]
    def csum_from(C, r_):
        """per road, C[i] += C[i - 1] for i > r_ (netBake.js decodeNet), as one cumulative sum: point r_ is the base"""
        C = C.copy(); m = idx >= r_
        cs = np.cumsum(np.where(m, C, 0.0)); first = st_ + r_; okk = first < st_ + n
        base = np.zeros(R); base[okk] = cs[first[okk]] - C[first[okk]]
        C[m] = cs[m] - base[rid[m]]
        return C
    res = []
    for c in range(4):
        C = cols[c].astype(np.float64)
        C = csum_from(C, 1); C = csum_from(C, 0)
        res.append(C)
    Q = (100.0, 1000.0, 100.0, 100.0)
    return dict(x=res[0] / Q[0], y=res[1] / Q[1], z=res[2] / Q[2], road=rid, flags=pf.copy(), props=[H['props'][k] for k in rs[:, 2]], key=H['key'])


GM_R = 8.0        # m: game road points this close in plan are candidates
GM_H = 2.0        # weight of |game height - the sample's own height| (m per m)
GM_LAYER = 2.0    # cost per OSM layer of difference between the game road and the sample's way
GM_SWITCH = 4.0   # cost of changing game road between consecutive samples (+ GM_STEP x the height step)
GM_STEP = 1.0
GM_LEVEL = 2.0    # m: two candidates further apart than this in height are different levels
GM_AMBIG = 3.0    # a different-level candidate whose best whole-road path costs less than this more: no confident match


def _game_match(G, x, z, road, s, ref, Lown):
    """today's game road height per sample, by road identity: the game net keeps no OSM way ids, so per sample the candidates are
    the game roads within GM_R m (projected onto their segments), scored by plan distance, the height against the sample's own
    (measured, else eased between its measured neighbours: ref; NaN = unknown) and the OSM layer; along each road a min-sum
    path (Viterbi) keeps one game road unless switching pays (continuity: no hopping between stacked levels). Confidence from
    the path min-marginals: where a candidate on another level (> GM_LEVEL m away in height) has a best path within GM_AMBIG of
    the chosen one, the match is not confident and no height is given. Returns game_h, game_d (NaN: none), game_conf (0 no game
    road within GM_R, 1 confident, 2 not confident), stats."""
    from scipy.spatial import cKDTree
    N = len(x); K = 12; C6 = 6
    gl = np.array([float(p.get('layer', 0) or 0) for p in G['props']]); GT = cKDTree(np.c_[G['x'], G['z']]); gr = G['road']; n = len(gr)
    g_id = np.full((N, C6), -1, np.int64); dv = np.full((N, C6), np.inf, np.float32); hv = np.full((N, C6), np.nan, np.float32)
    for c0 in range(0, N, 400000):   # (in chunks: memory)
        c1 = min(N, c0 + 400000)
        dd, jj = GT.query(np.c_[x[c0:c1], z[c0:c1]], k=K, distance_upper_bound=GM_R)
        ok = np.isfinite(dd); j = np.where(ok, jj, 0)
        h_ = G['y'][j].copy(); d_ = np.where(ok, dd, np.inf)
        px, pz = x[c0:c1, None], z[c0:c1, None]
        for nb in (-1, 1):   # project onto the segment to the neighbour on the same game road
            k2 = np.clip(j + nb, 0, n - 1); same = (gr[k2] == gr[j]) & (k2 != j) & ok
            ax, az, bx, bz = G['x'][j], G['z'][j], G['x'][k2], G['z'][k2]
            L2 = np.maximum((bx - ax) ** 2 + (bz - az) ** 2, 1e-9); tt = np.clip(((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / L2, 0, 1)
            dq = np.hypot(ax + tt * (bx - ax) - px, az + tt * (bz - az) - pz); bet = same & (dq < d_)
            h_ = np.where(bet, G['y'][j] + tt * (G['y'][k2] - G['y'][j]), h_); d_ = np.where(bet, dq, d_)
        gi = np.where(ok, gr[j], -1)
        # one candidate per game road per sample (its nearest projection), the C6 nearest roads kept
        o = np.lexsort((d_, gi), axis=1); gi = np.take_along_axis(gi, o, 1); d_ = np.take_along_axis(d_, o, 1); h_ = np.take_along_axis(h_, o, 1)
        dup = np.zeros_like(ok); dup[:, 1:] = gi[:, 1:] == gi[:, :-1]
        d_ = np.where(dup | (gi < 0), np.inf, d_)
        o = np.argsort(d_, 1)[:, :C6]
        g_id[c0:c1] = np.take_along_axis(gi, o, 1); dv[c0:c1] = np.take_along_axis(d_, o, 1); hv[c0:c1] = np.take_along_axis(h_, o, 1)
    valid = np.isfinite(dv)
    lay = np.where(valid, gl[np.maximum(g_id, 0)], 0.0)
    em = dv + GM_LAYER * np.abs(lay - Lown[:, None]) + np.where(np.isfinite(ref)[:, None], GM_H * np.abs(hv - ref[:, None]), 0.0)
    em = np.where(valid, em, np.inf)
    pick = np.argmin(em, 1); conf = np.where(valid[:, 0], 1, 0).astype(np.int8)
    with np.errstate(invalid='ignore'):
        spread = np.nanmax(np.where(valid, hv, np.nan), 1) - np.nanmin(np.where(valid, hv, np.nan), 1)
    multi = np.nan_to_num(spread) > GM_LEVEL
    st = {'samples': int(N), 'with a game road within %g m' % GM_R: int(valid[:, 0].sum()), 'more than one game level near': int(multi.sum())}
    # min-sum path along each road that has a multi-level sample
    rst = np.r_[0, np.flatnonzero(np.diff(road)) + 1]; ren = np.r_[rst[1:], N]
    todo = np.unique(road[multi]); rs_of = {int(r_): (a, b) for r_, a, b in zip(road[rst], rst, ren)}
    INF = 1e9; switched = 0
    for r_ in todo.tolist():
        a, b = rs_of[r_]; E = np.where(np.isfinite(em[a:b]), em[a:b], INF); Hh = hv[a:b]; Gi = g_id[a:b]; m_ = b - a
        Fw = np.empty_like(E); Bw = np.empty_like(E); Fw[0] = E[0]
        def trans(i):   # cost from sample i-1's candidates (rows) to sample i's (columns)
            same = Gi[i - 1][:, None] == Gi[i][None, :]
            dh = np.abs(np.nan_to_num(Hh[i - 1][:, None], nan=0.0) - np.nan_to_num(Hh[i][None, :], nan=0.0))
            return np.where(same, GM_STEP * np.maximum(dh - 0.5, 0.0), GM_SWITCH + GM_STEP * dh)
        Tr = [None] + [trans(i) for i in range(1, m_)]
        for i in range(1, m_): Fw[i] = E[i] + np.min(Fw[i - 1][:, None] + Tr[i], 0)
        Bw[m_ - 1] = 0.0
        for i in range(m_ - 2, -1, -1): Bw[i] = np.min(Tr[i + 1] + (E[i + 1] + Bw[i + 1])[None, :], 1)
        Mg = Fw + Bw   # min-marginal: the best whole-road path through each candidate
        pk = np.argmin(Mg, 1); switched += int((pk != pick[a:b]).sum()); pick[a:b] = pk
        hc = Hh[np.arange(m_), pk]; other = np.abs(Hh - hc[:, None]) > GM_LEVEL
        gap = np.min(np.where(other & (Mg < INF / 2), Mg - Mg[np.arange(m_), pk][:, None], np.inf), 1)
        amb = (gap < GM_AMBIG) & valid[a:b, 0]
        conf[a:b][amb] = 2
    st['roads with a path solve'] = int(len(todo)); st['samples whose pick the path changed'] = switched
    st['not confident (another level as likely)'] = int((conf == 2).sum())
    r = np.arange(N); game_h = np.where(conf == 1, hv[r, pick], np.nan).astype(np.float32); game_d = np.where(conf == 1, dv[r, pick], np.nan).astype(np.float32)
    return game_h, game_d, conf, st


LABEL_REACH = 400.0   # m: a ramp's end names the nearest named road within this path distance (through unnamed roads only)


def _road_labels(ways, roads):
    """a usable name for every road: its name, else its refs, else "ramp from X to Y": X and Y the nearest named roads at each
    end by path distance, walking only along unnamed roads, within LABEL_REACH m (the same interchange; a long chain of unnamed
    ramps no longer reaches a far road's name). With a name at one end only: "ramp off X"."""
    import heapq
    nodes, cums, pw = [], [], []
    for r, seq in enumerate(roads):
        nn, cc, off, ww = [], [], 0.0, []
        for i, fwd in seq:
            w = ways[i]; ni = np.asarray(w['nidx']); xs, zs = np.asarray(w['x'], float), np.asarray(w['z'], float)
            sw = np.r_[0.0, np.cumsum(np.hypot(np.diff(xs), np.diff(zs)))]
            if not fwd: ni, sw = ni[::-1], sw[-1] - sw[::-1]
            if nn: ni, sw = ni[1:], sw[1:]
            nn.extend(ni.tolist()); cc.extend((sw + off).tolist()); ww.extend([i] * len(ni))
            if cc: off = cc[-1]
        nodes.append(np.array(nn, np.int64)); cums.append(np.array(cc)); pw.append(ww)
    at = collections.defaultdict(list)
    for r, nn in enumerate(nodes):
        for k, nd in enumerate(nn.tolist()): at[nd].append((r, k))
    def own(r):
        nm = collections.Counter(ways[i]['name'] for i, _ in roads[r] if ways[i]['name']).most_common(1)
        if nm: return nm[0][0]
        rf = collections.Counter(' / '.join(ways[i]['refs']) for i, _ in roads[r] if ways[i]['refs']).most_common(1)
        return rf[0][0] if rf else ''
    names = [own(r) for r in range(len(roads))]
    wname = lambda i: ways[i]['name'] or ' / '.join(sorted(ways[i]['refs'] or []))   # (the way's own name where it meets: a long
    # chained road's majority name can be a far road's, e.g. the New Jersey Turnpike's on the George Washington Bridge road)
    ow = [all(ways[i]['oneway'] for i, _ in seq) for seq in roads]   # (network.py orients a one-way road with its traffic)
    def nearest(r, nd, d_=0, reach=LABEL_REACH):
        """(distance, name) of the nearest named road from node nd, leaving road r, through unnamed roads only; d_ = -1 walks
        against the traffic of one-way roads (where the ramp comes from), +1 with it (where it goes), 0 either way"""
        hp = [(0.0, nd)]; seen = {}
        while hp:
            d, q = heapq.heappop(hp)
            if q in seen: continue
            seen[q] = d
            for r2, k in at[q]:
                if r2 == r: continue
                if wname(pw[r2][k]): return d, wname(pw[r2][k])
                c = cums[r2]
                for k2 in range(len(c)):
                    if d_ and ow[r2] and (k2 - k) * d_ < 0: continue
                    d2 = d + abs(c[k2] - c[k])
                    if d2 <= reach and nodes[r2][k2] not in seen: heapq.heappush(hp, (d2, int(nodes[r2][k2])))
        return None, ''
    out = []
    for r in range(len(roads)):
        cls_ = ways[roads[r][0][0]]['cls']; refs = sorted({q for i, _ in roads[r] for q in (ways[i]['refs'] or [])})
        if names[r]: lab = names[r]
        else:
            dA, dB = (-1, 1) if ow[r] else (0, 0)
            def end_name(nd, dd):   # (with the traffic first, then either way; then, failing both, up to 3x as far)
                for rc in (LABEL_REACH, 3 * LABEL_REACH):
                    nm = nearest(r, nd, dd, rc)[1] or nearest(r, nd, 0, rc)[1]
                    if nm: return nm
                return ''
            A = end_name(int(nodes[r][0]), dA); B = end_name(int(nodes[r][-1]), dB)
            kind = 'ramp' if cls_.endswith('_link') else (cls_ or 'road').replace('_', ' ')
            lab = f'{kind} from {A} to {B}' if A and B and A != B else f'{kind} off {A or B}' if (A or B) else f'unnamed {kind}'
        out.append(dict(name=names[r], refs=refs, label=lab, cls=cls_))
    return out


def export_review(allu, units, state0, state, O, x, z, road, ways, roads, runs, rstat, P, area, t0):
    """queue/review/ for the review tool (README there). Adds files only; nothing above reads them.
      samples.npz  aligned with network/samples.npz: state (STATES, with 8 = closed by a default), state0 (before the defaults),
                   unit (index into unit_ids, -1 none: the unit whose pieces hold the sample), over (bit flags: 1 the reading of
                   what is over the road (observed.py over_road(): already hidden upstream; h_over = the reading), 2 the street
                   over a bored tunnel read as the road, 4 water read as the road under a bridge, 8 the reading of what is over
                   the road just past a hidden stretch (observed.py over_end(): already hidden upstream; h_over = the reading);
                   observed.py end_fixes(), also hidden upstream with the reading in h_over: 16 the ground under a road on a deck
                   (under_end), 32 the rim of a cut beside the road (beside_end), 64 what is over the road with the road's own
                   profile seen on both sides (over_both), 128 a DEM-only reading past a deck and a short hidden gap (zone_cut_gap,
                   no-data), 256 the reading at a node that is what is over the hidden roads meeting there (over_node)), top_way / low_way (the OSM way whose measured surface the deck layer d_top / d_low is, 0 = none
                   found: a structure without a road, e.g. a railway or girders), top_kind / low_kind (0 no layer, 1 a road's
                   deck, 2 a structure without a road), game_h / game_d (today's game road height at the sample and the plan
                   distance to that game road, NaN where none; GAME_REF's net.bin.gz, matched by _game_match), game_conf (0 no
                   game road within 8 m, 1 confident, 2 not confident: another game level as likely, no height given), unit_ids
      units.json   per unit: status, area, pieces [[first, last sample]], runs (sample range, measured end samples, their
                   stations and heights, open ends), resolved_by
      roads.json   per road (index = road id): name, refs, label (a usable name: "ramp from X to Y"), cls
      crossings.json  every crossing (network levels: two ways, no shared node) with the units it belongs to"""
    D = OUT / 'review'; D.mkdir(exist_ok=True)
    N = len(road); v, h, dem, cls = O['verdict'], O['h'], O['dem'], O['cls']
    ids = [U['id'] for U in units]; uidx = np.full(N, -1, np.int32)
    for k, U in enumerate(units):
        for a, b in U['_pc']: uidx[a:b + 1] = k
    # over-the-road readings
    with np.errstate(invalid='ignore'):
        over = np.zeros(N, np.uint16)   # (bit 256: uint16 since over_node(), 2026-12-14)
        # (1: the reading of what is over the road, found from the evidence in observed.py over_road() for any tag class and
        # already applied there: the sample is hidden, its reading kept as h_over; it replaces the tag-based flag that covered
        # under / tunnel ways only and struck lower-deck readings that tie into their own road)
        over[O['over_road']] |= 1
        # (8: the reading of what is over the road just past a hidden stretch, observed.py over_end(): the street over a tunnel
        # portal, the deck a road dives under; also already hidden upstream, its reading kept as h_end, exported in h_over)
        if 'over_end' in O: over[O['over_end']] |= 8
        # (16 / 32 / 64 / 128 / 256: observed.py end_fixes(), END_FIX codes 1-4: under_end, beside_end, over_both, zone_cut_gap,
        # and over_node(), code 5; also already applied upstream, the reading kept as h_fix, exported in h_over)
        if 'end_fix' in O:
            for c in (1, 2, 3, 4, 5): over[O['end_fix'] == c] |= 8 << c
        over[O['bored'] & (v == 1)] |= 2
        brg = np.array([str(w['tags'].get('bridge') or 'no') != 'no' for w in ways])[O['wi']]
        over[(brg | (cls == 1)) & (v == 1) & (h < 1.5)] |= 4
    # what each deck layer is: the measured road surface it matches (another road within 12 m in plan, within 1 m in height)
    from scipy.spatial import cKDTree
    meas = np.flatnonzero(((v == 1) | (v == 2)) & np.isfinite(h)); T = cKDTree(np.c_[x[meas], z[meas]])
    wid = np.array([w['id'] for w in ways], np.int64)
    lay = {}
    for nm in ('top', 'low'):
        L_ = np.where(np.isfinite(O['dc_' + nm]), O['dc_' + nm], O['d_' + nm])
        q = np.flatnonzero(np.isfinite(L_)); way_ = np.zeros(N, np.int64); kind = np.zeros(N, np.int8); kind[q] = 2
        if len(q):
            dd, jj = T.query(np.c_[x[q], z[q]], k=12, distance_upper_bound=12.0)
            for c in range(jj.shape[1]):
                okk = np.isfinite(dd[:, c]) & (kind[q] == 2)
                j2 = np.where(okk, jj[:, c], 0); cand = meas[np.minimum(j2, len(meas) - 1)]
                hit = okk & (road[cand] != road[q]) & (np.abs(h[cand] - L_[q]) <= 1.0)
                way_[q[hit]] = wid[O['wi'][cand[hit]]]; kind[q[hit]] = 1
        lay[nm] = (way_, kind)
    # today's game heights, matched by road identity: _game_match (continuity along the road, OSM layer, the sample's own
    # measured or eased height); samples with no confident match get none (game_conf 2) instead of a guess
    try:
        G = _game_net()
        ref = h.astype(np.float64).copy(); meas_ = ((v == 1) | (v == 2)) & np.isfinite(h) & (over == 0); ref[~meas_] = np.nan
        rst = np.r_[0, np.flatnonzero(np.diff(road)) + 1]; ren = np.r_[rst[1:], N]
        for a, b in zip(rst, ren):
            mm = meas_[a:b]
            if mm.all(): continue
            if mm.any(): ref[a:b] = np.where(mm, h[a:b], np.interp(O['s'][a:b], O['s'][a:b][mm], h[a:b][mm]))
            elif not np.isin(cls[a:b], (1, 3)).any(): ref[a:b] = dem[a:b]   # (no measurement at all: the DEM for ground / under roads only)
        game_h, game_d, game_conf, gstat = _game_match(G, x, z, road, O['s'].astype(np.float64), ref, O['L'].astype(np.int64))
        game_src = f"{GAME_REF}:assets/real/nyc/net.bin.gz key {G['key']}"
    except Exception as e:   # (no git, no file: the tool shows no reference line)
        game_h = np.full(N, np.nan, np.float32); game_d = game_h.copy(); game_conf = np.zeros(N, np.int8); game_src = f'unavailable: {e}'; gstat = {}
    h_over = np.where(O['over_end'], O['h_end'], O['h_over']).astype(np.float32) if 'over_end' in O else O['h_over']   # (the dropped reading, bits 1 and 8)
    if 'end_fix' in O: h_over = np.where(O['end_fix'] > 0, O['h_fix'], h_over).astype(np.float32)   # (... and bits 16-256)
    np.savez_compressed(D / 'samples.npz', state=state.astype(np.int8), state0=state0.astype(np.int8), unit=uidx, over=over, h_over=h_over,
                        top_way=lay['top'][0], top_kind=lay['top'][1], low_way=lay['low'][0], low_kind=lay['low'][1],
                        game_h=game_h, game_d=game_d, game_conf=game_conf, unit_ids=np.array(ids), state_names=np.array(STATES))
    rec = {}
    for k, U in enumerate(units):
        rr = []
        for r in U['runs']:
            R = runs[r['_q']]
            rr.append(dict(road=int(R['road']), way=r['way'], i0=int(R['i0']), i1=int(R['i1']), ia=R.get('ia'), ib=R.get('ib'),
                           sa=None if R.get('sa') is None else round(float(R['sa']), 2), sb=None if R.get('sb') is None else round(float(R['sb']), 2),
                           ha=None if R.get('ha') is None else round(float(R['ha']), 3), hb=None if R.get('hb') is None else round(float(R['hb']), 3),
                           open=R['open'], hop=bool(R.get('hop_a') or R.get('hop_b')), why=rstat[r['_q']]['why']))
        rec[U['id']] = dict(status=U['status'], area=U['area'], pattern=U['pattern'], resolved_by=U.get('resolved_by'),
                            pieces=[[int(a), int(b)] for a, b in U['_pc']], runs=rr, ways=U['ways'])
    json.dump(dict(note='export_review (units.py): unit membership and runs by sample index (network/samples.npz order)', game=game_src, game_match=gstat, units=rec),
              open(D / 'units.json', 'w'), separators=(',', ':'), default=float)
    json.dump(_road_labels(ways, roads), open(D / 'roads.json', 'w'), separators=(',', ':'))
    # crossings: the units each belongs to (a unit sample of either way within 10 m of the crossing)
    us = np.flatnonzero(uidx >= 0); UT = cKDTree(np.c_[x[us], z[us]]) if len(us) else None; cr = []
    for c in P['crossings']:
        u_ = set()
        if UT is not None:
            for j_ in UT.query_ball_point([c['x'], c['z']], 10.0):
                i_ = us[j_]
                if wid[O['wi'][i_]] in (c['a'], c['b']): u_.add(ids[uidx[i_]])
        cr.append(dict(a=int(c['a']), b=int(c['b']), x=round(float(c['x']), 2), z=round(float(c['z']), 2), over=c.get('over'), flag=c.get('flag'), units=sorted(u_)))
    json.dump(cr, open(D / 'crossings.json', 'w'), separators=(',', ':'), default=float)
    print(f'review export: {int((uidx >= 0).sum())} unit samples, {int((over > 0).sum())} over-the-road readings, '
          f'{int(np.isfinite(game_h).sum())} samples with a game height ({game_src}), {sum(1 for c in cr if c["units"])} crossings in units, {time.time() - t0:.1f}s', flush=True)


if __name__ == '__main__':
    main()
