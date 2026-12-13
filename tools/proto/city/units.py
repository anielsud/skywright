"""Work units and the review queue for stages 1-3 (what a person must decide), inside the scope (five boroughs in today's baked
area, scope_baked.py).

Per road sample (in scope) a STATE, for the map:
  ground     no structure (ground tag, scan sees the ground): heights from the DEM / scan by rule
  seen       on or under a structure and measured by the scan
  eased      not seen, but a short run between measured ends that passes the stage 1 rules (observed_groups.py run_ok)
  hidden     not seen (under a deck, in a tunnel) and the rules cannot ease it
  no-data    no scan points (outside the fetched zones, a zone cut, water) and not eased
  mixed      measured, but two surfaces mixed on the road (a > 1 m jump between 5 m samples), or a deck tag the scan shows as
             ground that rule v2b did not clear
  post-scan  on a structure built after the 2017 scan: the scan shows the old state
A WORK UNIT is a connected stretch of unresolved samples (hidden / no-data / mixed / post-scan): pieces (maximal unresolved runs
along one road) within LINK m of each other and in the same census group are one unit (single linkage); every piece of a
post-scan group is one unit; seen, measured stretches are never units, so a viaduct splits wherever something actually fails.
Ground-disagreement clusters classed unknown (ground_diff.py) are units of their own kind.

Each unit gets a pattern, a plain-language what / why / answer, lengths, roads, OSM ways, bbox, centre, an effort class and the
proposed default for its pattern with whether that default would close it (the checks are measured facts; the default itself is
a proposal for the owner).

Inputs: observed/ (rules v2), network/, queue/sample_in_scope.npy + queue/scope.json (scope_baked.py), ground/clusters.json and
ground/view/clusters.json. Output: queue/queue.json, queue/queue.md, queue/units.json, queue/dispositions_before_after.txt,
queue/view/{state,units,scope}.json for the census map.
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

NET = city.ROOT / 'network'; OBS = city.ROOT / 'observed'; GND = city.ROOT / 'ground'; OUT = city.ROOT / 'queue'
LINK = 25.0              # m: unresolved pieces this close (same group) are one unit
SPLIT, SECTION = 1200.0, 800.0   # m: a chain with more unresolved road than SPLIT splits into sections of about SECTION
STATES = ['out', 'ground', 'seen', 'eased', 'hidden', 'no-data', 'mixed', 'post-scan']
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
    insc = np.load(OUT / 'sample_in_scope.npy')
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
    ps = insc & np.isin(sg, list(ps_groups)) & (structure | ns | O['jump'])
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
        grp = pieces[ks[0]][2]; cg = census.get(grp, {})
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
        U['lat'], U['lon'] = ll(x[k0], z[k0])
        U['_ii'] = ii; U['_pc'] = [(pieces[k][0], pieces[k][1]) for k in ks]
        classify(U, ii, O, state, stacked, stack_pairs, cls, v, h, dem, wl, runs, rstat, fm)
        units.append(U)
    print(f'units classified {time.time() - t0:.1f}s', flush=True)

    # ---- ground unknown clusters
    gun = ground_units(O, x, z, v, h, dem, O['src'], insc, fm)
    allu = units + gun
    # ids
    for k, U in enumerate(units): U['id'] = f'R{k + 1:04d}'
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
    write(allu, units, gun, state, O, x, z, road, wl, km, R1, R2, insc, sg, census, t0)


PAT = {  # id: (title, what an answer is, default (None = none proposed), effort hint)
    'post_scan': ('Structure built after the 2017 scan',
                  'The structure as built today: deck heights at each end and at the crest or low point of every road on it, from plans or a newer scan.',
                  'Keep today\'s game geometry for it (like the baked edge) until a newer survey is fetched; defers, does not solve.'),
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
                    'Which ground is right here: NOAA 2017, today\'s game ground, or neither (mask and fill).',
                    'NOAA, when the scan\'s own ground points at the road inside the cluster agree with NOAA within 0.3 m.'),
    'ground_away': ('Ground disagreement (unknown cause) away from roads',
                    'Which ground is right here: NOAA 2017, today\'s game ground, or neither (mask and fill).',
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
        why = f"{fm(L['post_scan'])} of road on {U['group_name'] or 'a structure'} built after the 2017 scan (census: NBI year built or OSM construction tags); the scan shows what stood before."
        closes, check = True, 'default defers every post-scan unit'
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
            check = f'{len(prs)} stacked sample pairs, {bad} without >= 4 m clearance in the tag order'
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
                stp = float(np.abs(np.diff(dem[seg])).max()) if len(seg) > 1 else 0.0
                worst = max(worst, de); stepmx = max(stepmx, stp)
            closes = ok and worst <= DEM_END_TOL and stepmx <= DEM_STEP
            check = (f'DEM vs measured ends up to {worst:.2f} m, largest DEM step {stepmx:.2f} m' if ok else 'a run on a deck, in a tunnel, open, or without DEM')
            if hasT: why += f' Includes {fm(tunL)} of tunnel.'
            if covL: why += f' {fm(covL)} of it is tagged covered (OSM covered=yes: under a deck or building, open at the sides).'
        n = len(rr)
        eff = ('S', 'one stretch, one or two pins') if n <= 2 and tot <= 150 else ('M', f'{n} stretches, a few pins') if n <= 6 and tot <= 600 else ('L', f'{n} stretches, {fm(tot)}')
    U['pattern'] = pat; U['why'] = why; U['answer'] = PAT[pat][1]
    U['effort'], U['effort_why'] = eff
    U['default'] = dict(proposed=PAT[pat][2], closes=bool(closes) and PAT[pat][2] is not None, check=check)


def ground_units(O, x, z, v, h, dem, src, insc, fm):
    """unknown ground-difference clusters in scope: large ones are units; small ones get a rule (counted)"""
    G = json.load(open(GND / 'clusters.json'))['recs']; V = {r['id']: r for r in json.load(open(GND / 'view' / 'clusters.json'))['recs']}
    scope = shapely.union_all([Polygon(np.asarray(r).reshape(-1, 2)) for r in json.load(open(OUT / 'scope.json'))['scope']])
    shapely.prepare(scope)
    pts = shapely.points(x[insc], z[insc]); idx = np.flatnonzero(insc); tree = shapely.STRtree(pts)
    out = []; small = collections.Counter()
    for c in G:
        if c['cls'] != 'unknown' or not shapely.contains_xy(scope, float(c['x']), float(c['z'])): continue
        o = V.get(c['id'], {}).get('o') or []
        polys = [Polygon(np.asarray(r).reshape(-1, 2)).buffer(0) for r in o if len(r) >= 6]
        poly = shapely.union_all(polys) if polys else shapely.Point(c['x'], c['z']).buffer(max(np.sqrt(c['area_m2'] / np.pi), 3))
        near = idx[tree.query(poly, predicate='dwithin', distance=NEAR_ROAD)]
        inside = idx[tree.query(poly, predicate='intersects')]
        # the scan's own ground at road samples inside (or, if none, within NEAR_ROAD): points, not the DEM
        q = inside if len(inside) else near
        sc = q[(v[q] == 1) & np.isin(src[q], (1, 2))]
        with np.errstate(invalid='ignore'): dd = np.abs(h[sc] - dem[sc])
        conf = len(sc) >= 3 and bool(np.isfinite(dd).all()) and float(np.median(dd)) <= GROUND_TOL
        # (alternative, looser: NOAA has no step > DEM_STEP between 5 m samples along every road through the cluster)
        smooth = False
        if len(inside):
            ext_ = np.unique(np.clip(np.r_[inside - 1, inside, inside + 1], 0, len(dem) - 1))
            dd2 = np.abs(np.diff(dem[ext_])); same = O['road'][ext_[1:]] == O['road'][ext_[:-1]]; cons = np.diff(ext_) == 1
            dd2 = dd2[same & cons]; smooth = bool(len(dd2)) and bool(np.isfinite(dd2).all()) and float(dd2.max()) <= DEM_STEP
        isnear = len(near) > 0
        if c['tier'] == 'small':
            small['n'] += 1; small['near' if isnear else 'away'] += 1
            if isnear and conf: small['near, scan confirms NOAA'] += 1
            if isnear and not conf: small['near, left'] += 1
            if isnear and not conf and smooth: small['near, left, NOAA smooth along the road (alternative default)'] += 1
            small['ha_left'] += (c['area_m2'] / 1e4) if (isnear and not conf) else 0
            continue
        lat, lon = ll(c['x'], c['z'])
        pat = 'ground_road' if isnear else 'ground_away'
        d = float(c['d_mean'])
        why = (f"{c['area_m2']:.0f} m2 where NOAA 2017 is {d:+.1f} m from today's game ground (extreme {float(c['d_ext']):+.1f} m) and the rules found no cause"
               + (f"; {len(near)} road samples within {NEAR_ROAD:.0f} m." if isnear else '; no road within 10 m.'))
        b = [float(q) for q in c['bbox']]
        out.append(dict(id=f"G{int(c['id']):05d}", group=None, group_kind='ground', group_name=None, borough=c['boro'], names=[], roads=sorted({int(q) for q in O['road'][near]}),
                        ways=[], n_pieces=1, len_m=dict(hidden=0, no_data=0, mixed=0, post_scan=0, total=0), area_m2=float(c['area_m2']), noaa_minus_game_m=d,
                        bbox=[round(q, 1) for q in b], centre=[float(c['x']), float(c['z'])], lat=lat, lon=lon, runs=[], cluster=int(c['id']),
                        pattern=pat, why=why, answer=PAT[pat][1], effort='S', effort_why='one pick for the patch',
                        default=dict(proposed=PAT[pat][2], closes=(not isnear) or conf,
                                     check='away from roads' if not isnear else (f'scan ground at {len(sc)} road samples vs NOAA: median {float(np.median(dd)):.2f} m' if len(sc) else 'no scan ground points at the road')),
                        alt_smooth=bool(smooth), _o=[[int(round(t)) for t in r] for r in o], _h=float(c.get('N_mean') or 30)))
    ground_units.small = dict(small)
    return out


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
    Ls = ['Dispositions of the census groups inside the scope (five boroughs in today\'s baked area), rules v1 (before) and v2 (after)',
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

    # ---- patterns and the queue
    pats = collections.defaultdict(list)
    for U in allu: pats[U['pattern']].append(U)
    prow = []
    for p, us in pats.items():
        n = len(us); nc = sum(1 for U in us if U['default']['closes'])
        eff = collections.Counter(U['effort'] for U in us)
        prow.append(dict(pattern=p, title=PAT[p][0], answer=PAT[p][1], default=PAT[p][2], units=n, default_closes=nc, individual=n - nc,
                         effort=dict(eff), hidden_m=round(sum(U['len_m']['hidden'] for U in us), 1), nodata_m=round(sum(U['len_m']['no_data'] for U in us), 1),
                         mixed_m=round(sum(U['len_m']['mixed'] for U in us), 1), post_scan_m=round(sum(U['len_m']['post_scan'] for U in us), 1)))
    # order: patterns whose default settles most come first (one approval teaches the most), then the rest by count
    prow.sort(key=lambda r: (r['default'] is None, -r['default_closes'], -r['units']))
    EO = {'S': 0, 'M': 1, 'L': 2}
    order = []
    for r in prow:
        us = pats[r['pattern']]
        tot = lambda U: U['len_m']['total'] or U.get('area_m2', 0)
        # the example: a typical unit (median size) among the ones the default closes (else among all)
        pool = [U for U in us if U['default']['closes']] or us
        pool = sorted(pool, key=tot); ex = pool[len(pool) // 2]
        ex['example'] = True
        indiv = sorted([U for U in us if not U['default']['closes'] and U is not ex], key=lambda U: (EO[U['effort']], -tot(U)))
        bulk = sorted([U for U in us if U['default']['closes'] and U is not ex], key=lambda U: -tot(U))
        r['example'] = ex['id']; seq = [ex] + indiv + bulk
        for U in seq: order.append(U)
    for k, U in enumerate(order): U['queue_pos'] = k + 1
    eff_all = collections.Counter(U['effort'] for U in allu)
    eff_ind = collections.Counter(U['effort'] for U in allu if not U['default']['closes'])
    road_units = [U for U in allu if U['pattern'] not in ('ground_road', 'ground_away')]
    head = dict(units=len(allu), road_units=len(road_units), ground_units=len(allu) - len(road_units),
                effort=dict(eff_all), individual=sum(1 for U in allu if not U['default']['closes']), individual_effort=dict(eff_ind),
                individual_road_units=sum(1 for U in road_units if not U['default']['closes']),
                if_all_defaults_approved_close=sum(1 for U in allu if U['default']['closes']),
                closed_by_deferring_post_scan=sum(1 for U in allu if U['pattern'] == 'post_scan'),
                data_step_first=sum(1 for U in allu if U['pattern'] == 'deck_nodata'),
                ground_road_left_but_noaa_smooth=sum(1 for U in allu if U['pattern'] == 'ground_road' and not U['default']['closes'] and U.get('alt_smooth')),
                state_km_in_scope=km, small_ground_rule=ground_units.small)
    clean = lambda U: {k: (vv if k != 'runs' else [{a: b for a, b in r.items() if not a.startswith('_')} for r in vv]) for k, vv in U.items() if not k.startswith('_')}
    Q = dict(note='Review queue: work units inside the scope, grouped by pattern; patterns whose proposed default would settle most come first. '
                  'Within a pattern: one example (approve or reject the default on it), then the units the default does not close (individual review), '
                  'then the ones it would close. Lengths are sums of 5 m sample weights. "closes" is measured (the check text says what was checked); '
                  'the default itself is a proposal for the owner.',
             scope='five boroughs inside today\'s baked area (queue/scope_report.txt)', headline=head, patterns=prow, dispositions=disp,
             units=[clean(U) for U in order])
    json.dump(Q, open(OUT / 'queue.json', 'w'), indent=1)
    # ---- markdown
    M = ['# Review queue: NYC roads rebuild, stages 1-3', '',
         'Scope: the five boroughs inside today\'s baked area (see `scope_report.txt`). Generated by `tools/proto/city/units.py`.', '',
         '## Headline', '',
         f"- Work units: **{head['units']}** ({head['road_units']} road units, {head['ground_units']} ground-disagreement units).",
         f"- By effort: S {eff_all.get('S', 0)}, M {eff_all.get('M', 0)}, L {eff_all.get('L', 0)}.",
         f"- If every proposed default is approved, **{head['if_all_defaults_approved_close']}** close by rule and **{head['individual']}** need individual attention "
         f"(S {eff_ind.get('S', 0)}, M {eff_ind.get('M', 0)}, L {eff_ind.get('L', 0)}; {head['individual_road_units']} of them road units).",
         f"- Unresolved road length in scope: hidden {km['hidden']} km, no data {km['no-data']} km, mixed {km['mixed']} km, post-scan {km['post-scan']} km "
         f"(eased by rule {km['eased']} km; seen on structures {km['seen']} km; plain ground {km['ground']} km).",
         f"- Small ground clusters (3-9 cells, unknown cause): {ground_units.small.get('n', 0)}; rule: NOAA unless within {NEAR_ROAD:.0f} m of a road; "
         f"{ground_units.small.get('near', 0)} are near a road, of which the scan confirms NOAA at {ground_units.small.get('near, scan confirms NOAA', 0)}; "
         f"**{ground_units.small.get('near, left', 0)} left** ({ground_units.small.get('ha_left', 0):.2f} ha).", '',
         '## Patterns (in queue order)', '', '| # | pattern | units | default closes | individual | S/M/L | proposed default |', '|---|---|---|---|---|---|---|']
    for k, r in enumerate(prow, 1):
        e = r['effort']
        M.append(f"| {k} | {r['title']} | {r['units']} | {r['default_closes']} | {r['individual']} | {e.get('S', 0)}/{e.get('M', 0)}/{e.get('L', 0)} | {r['default'] or 'none: each is reviewed'} |")
    M += ['']
    byp = collections.defaultdict(list)
    for U in order: byp[U['pattern']].append(U)
    for k, r in enumerate(prow, 1):
        M += [f"## {k}. {r['title']}", '', f"What an answer is: {r['answer']}", '', f"Proposed default: {r['default'] or 'none'}", '',
              f"{r['units']} units; the default would close {r['default_closes']}; {r['individual']} need individual review.", '']
        M += ['| queue | unit | where | effort | unresolved | why | default closes? |', '|---|---|---|---|---|---|---|']
        us = byp[r['pattern']]
        show = us[:25]
        for U in show:
            L = U['len_m']; what = (f"{U.get('area_m2', 0):.0f} m2" if U['pattern'].startswith('ground') else
                                    ', '.join(f'{nm.replace("_", "-")} {L[k2]:.0f} m' for nm, k2 in (('hidden', 'hidden'), ('no data', 'no_data'), ('mixed', 'mixed'), ('post-scan', 'post_scan')) if L[k2] > 0))
            nm = ' / '.join(U['names'][:2]) or (U['group_name'] or '')
            M.append(f"| {U['queue_pos']} | {U['id']}{' (example)' if U.get('example') else ''} | {U['borough']}: {nm} ([OSM]({U['osm']})) | {U['effort']} | {what} | {U['why']} | "
                     f"{'yes' if U['default']['closes'] else 'no'} ({U['default']['check']}) |")
        if len(us) > len(show): M.append(f"| | ... {len(us) - len(show)} more in queue.json | | | | | |")
        M.append('')
    (OUT / 'queue.md').write_text('\n'.join(M) + '\n')
    # ---- map files
    V = OUT / 'view'
    json.dump([dict(id=U['id'], p=U['pattern'], e=U['effort'], c=U['centre'], b=U['bbox'], o=U['_o'], q=U['queue_pos'], dc=U['default']['closes'], ex=bool(U.get('example')),
                    why=U['why'], ans=U['answer'], dflt=U['default'], L=U['len_m'], a=U.get('area_m2'), g=U['group'], gk=U['group_kind'], gn=U['group_name'], bo=U['borough'],
                    nm=U['names'], ways=U['ways'][:40], nw=len(U['ways']), roads=U['roads'][:40], lat=U['lat'], lon=U['lon'], osm=U['osm'], stage=U.get('stage_link'), ew=U['effort_why'],
                    runs=[{a: b for a, b in r.items() if not a.startswith('_')} for r in U['runs'][:8]], nr=len(U['runs']))
               for U in order], open(V / 'units.json', 'w'), separators=(',', ':'))
    json.dump(dict(patterns=prow, head=head, titles={p: PAT[p][0] for p in PAT}), open(V / 'queue.json', 'w'), separators=(',', ':'))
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
    print((OUT / 'dispositions_before_after.txt').read_text()); print(json.dumps(head, indent=1))
    for r in prow: print(f"{r['units']:5d} {r['default_closes']:5d} {r['individual']:5d} {r['effort']} {r['pattern']}")
    print(f'done {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
