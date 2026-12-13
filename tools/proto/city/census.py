"""Stage 2 (network), part 3: the census. Cluster grade-separated things into places a person would name, classify them, count.

Elements (from levels.pkl): road deck ways, tunnel ways, under stretches (with their cover: a road deck or a railway bridge),
flagged crossings. Union-find over elements:
  - deck/tunnel ways joined at a shared node (one structure),
  - an under stretch joins its cover; a crossing joins the elements of both its ways,
  - ground ramps (*_link) whose connected run is shorter than LINK_RUN m join every element they touch (an interchange),
  - any two elements closer than D m (D chosen by looking at the four test areas, see report).
Kinds (first that applies): post_scan, stacked, tunnel_short / tunnel_long, water_bridge, viaduct, overpass, unresolved, and for
groups whose only cover is a railway bridge: rail_overpass / rail_viaduct (beyond the brief: elevated lines hide streets).
All levels and visibility are tag-based guesses; post_scan is a CANDIDATE from NBI year built (never the reconstruction year,
which marks a rehabilitation) or OSM construction / start_date tags: stage 1 (observed_groups.py, post_scan_check) confirms it
per deck run where the 2017 scan contradicts the deck, and clears it where the scan sees the deck along its length. Each
post_scan group also records kind_if_not_post_scan, the kind it has when cleared.

Outputs (OUTDIR): census.json, counts.txt, hardest.txt, census_report.json, view/*.json (for census_view/index.html).
Run: <venv python> census.py [D]
"""
import csv, json, math, os, pickle, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Point, box as sbox
from shapely.ops import unary_union, substring

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import network  # noqa: E402
from common import game2ll, ll2game, AREAS, box as area_box  # noqa: E402

OUTDIR = network.OUTDIR
NBI = Path.home() / '.cache/skywright-real/nyc/planimetric/nbi/NY2025.txt'
NYC = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']
D = float(sys.argv[1]) if len(sys.argv) > 1 else 80.0      # 'point' pieces closer than this join (an interchange)
D_RUN = float(sys.argv[2]) if len(sys.argv) > 2 else 30.0  # lengthwise / quiet pieces closer than this join (parallel carriageways)
LINK_RUN = 400.0
PIECE = 50.0             # deck / tunnel / under ways are cut into pieces this long
QUIET_MAX = float(os.environ.get('QUIET_MAX', 300))
VIADUCT = 150.0           # a deck run longer than this is a viaduct
PARALLEL = 150.0          # a hidden run under one cover longer than this is "one above the other" (stacked)
SHORT_TUNNEL = 250.0
SCAN_YEAR = 2017
VEC_COVERS = ('struct:', 'railstruct:', 'untagged:')


class UF:
    def __init__(self, n): self.p = list(range(n))
    def f(self, a):
        while self.p[a] != a: self.p[a] = self.p[self.p[a]]; a = self.p[a]
        return a
    def u(self, a, b):
        a, b = self.f(a), self.f(b)
        if a != b: self.p[max(a, b)] = min(a, b)


def nbi_records():
    out = []
    for r in csv.DictReader(open(NBI, encoding='latin-1')):
        if r['COUNTY_CODE_003'].strip() not in ('005', '047', '061', '081', '085'): continue
        try:
            la, lo = r['LAT_016'].strip(), r['LONG_017'].strip().zfill(9)
            lat = int(la[:2]) + int(la[2:4]) / 60 + int(la[4:]) / 360000
            lon = -(int(lo[:3]) + int(lo[3:5]) / 60 + int(lo[5:]) / 360000)
        except ValueError: continue
        x, z = ll2game(lon, lat)
        out.append(dict(id=r['STRUCTURE_NUMBER_008'].strip(), x=float(x), z=float(z), lat=lat, lon=lon,
                        built=int(r['YEAR_BUILT_027'] or 0), recon=int(r['YEAR_RECONSTRUCTED_106'] or 0),
                        on=r['SERVICE_ON_042A'], under=r['SERVICE_UND_042B'], carried=r['FACILITY_CARRIED_007'].strip("' "),
                        feature=r['FEATURES_DESC_006A'].strip("' "), length=float(r['STRUCTURE_LEN_MT_049'] or 0)))
    return out


def main():
    t0 = time.time()
    P = pickle.load(open(OUTDIR / 'levels.pkl', 'rb'))
    ways, roads, rails, crossings = P['ways'], P['roads'], P['rails'], P['crossings']
    for w in ways + rails: w['geom'] = LineString(np.c_[w['x'], w['z']])
    wid2i = {w['id']: i for i, w in enumerate(ways)}
    rid2i = {w['id']: i for i, w in enumerate(rails)}
    way_road = {}
    for r, seq in enumerate(roads):
        for i, _ in seq: way_road[i] = r

    # ---- pieces: deck / tunnel / under ways cut into <= PIECE m; railway bridges only where they cover a road.
    # Each piece gets a state: 'point' (something crosses here: a road under it at an angle, a crossing, ramps joining the deck,
    # another deck crossing at another level; tunnels), 'along' (a road runs under it lengthwise / decks stacked lengthwise),
    # or 'quiet' (nothing under, no junction). Continuity and proximity join pieces of the same state only, so a long viaduct
    # with a street along it is one place and the interchange at its end another.
    OFF = set(os.environ.get('CENSUS_OFF', '').split(','))
    RANK = {'quiet': 0, 'along': 1, 'point': 2}
    E = []
    by_way = collections.defaultdict(list); by_rail = collections.defaultdict(list)

    def cut(geom, a, b):
        n_ = max(1, int(math.ceil((b - a) / PIECE))); st = np.linspace(a, b, n_ + 1)
        return [(st[k], st[k + 1], substring(geom, st[k], st[k + 1])) for k in range(n_)]

    def direc(g):
        c = np.asarray(g.coords); v = c[-1] - c[0]; nv = np.hypot(*v)
        return v / nv if nv > 0 else np.array([1.0, 0.0])

    def bump(k, st):
        if RANK[st] > RANK[E[k]['state']]: E[k]['state'] = st
    for i, w in enumerate(ways):
        if w['tunnel'] or w['deck']:
            kind = 'tunnel' if w['tunnel'] else 'deck'
            for a, b, g in cut(w['geom'], 0, w['geom'].length):
                E.append(dict(kind=kind, wi=i, s=(a, b), geom=g, state='point' if kind == 'tunnel' else 'quiet')); by_way[i].append(len(E) - 1)
        for a, b, c, v, cov in w['levels']:
            if c == 'deck' and cov == ['untagged:struct']:   # vectors: a structure carries this ground-tagged road
                for a2, b2, g in cut(w['geom'], a, b):
                    E.append(dict(kind='deck', wi=i, s=(a2, b2), geom=g, state='point', untagged=True)); by_way[i].append(len(E) - 1)
                continue
            if c != 'under': continue
            for a2, b2, g in cut(w['geom'], a, b):
                E.append(dict(kind='under', wi=i, s=(a2, b2), geom=g, cover=cov, state='point')); by_way[i].append(len(E) - 1)
    for cr in crossings:
        if cr['flag'] in ('equal', 'contradict'):
            E.append(dict(kind='flag', wi=None, geom=Point(cr['x'], cr['z']), cr=cr, state='point'))
    need_rail = list(range(len(rails)))   # every railway bridge: an elevated line is one place along its length
    for ri in need_rail:
        for a, b, g in cut(rails[ri]['geom'], 0, rails[ri]['geom'].length):
            E.append(dict(kind='rail', wi=None, ri=ri, s=(a, b), geom=g, state=None)); by_rail[ri].append(len(E) - 1)
    n = len(E); uf = UF(n)
    print(f'{n} pieces {time.time() - t0:.1f}s', collections.Counter(e['kind'] for e in E))

    def near(ks, g, d):
        return [k for k in ks if E[k]['geom'].distance(g) <= d]
    # under piece -> its nearest cover piece (one): state from the angle between them
    for k, e in enumerate(E):
        if e['kind'] != 'under': continue
        best = None
        road_first = any(not t.startswith(('rail:',) + VEC_COVERS) for t in e['cover'])   # a road deck over it wins over a railway
        for t in e['cover']:
            if road_first and t.startswith('rail:'): continue
            if t.startswith(VEC_COVERS): continue
            if t.startswith('rail:'): cs = by_rail[rid2i[int(t[5:])]]
            else:
                ci = wid2i.get(int(t)); cs = by_way.get(ci, []) if ci is not None else []
            for c in cs:
                d = E[c]['geom'].distance(e['geom'])
                if best is None or d < best[0]: best = (d, c)
        if best is None: continue
        c = best[1]; par = abs(float(np.dot(direc(e['geom']), direc(E[c]['geom'])))) > 0.87   # < 30 deg: lengthwise
        e['state'] = 'along' if par else 'point'
        if E[c]['state'] is None: E[c]['state'] = e['state']
        else: bump(c, e['state'])
        e['cover_piece'] = c
    for e in E:
        if e['kind'] == 'rail' and e['state'] is None: e['state'] = 'along'   # the rest of an elevated line that covers a street
    RANK['unused'] = -1
    # crossings: the pieces of both ways at the point are 'point' and join
    for cr in crossings:
        q = Point(cr['x'], cr['z']); ks = []
        for wi in (cr['ia'], cr['ib']):
            c = near(by_way.get(wi, []), q, 1.0)
            if c: ks.append(c[0]); bump(c[0], 'point')
        for a in ks[1:]: uf.u(ks[0], a)
    for k, e in enumerate(E):
        if e['kind'] != 'flag': continue
        for wi in (e['cr']['ia'], e['cr']['ib']):
            for c in near(by_way.get(wi, []), e['geom'], 1.0): uf.u(k, c)
    # deck junctions: a node shared by deck ways of two or more roads (ramps leave / join a deck)
    node_deck = collections.defaultdict(set)
    for i, w in enumerate(ways):
        if w['deck']:
            for key in w['keys']: node_deck[key].add(i)
    nodexz = lambda key: Point(*[float(v) for v in ll2game(key[1] / 1e7, key[0] / 1e7)])
    for key, ws in node_deck.items():
        if len({way_road[i] for i in ws}) < 2: continue
        q = nodexz(key)
        for i in ws:
            for c in near(by_way[i], q, 15.0): bump(c, 'point')
    # decks on different levels close together: lengthwise = 'along' (stacked decks), at an angle = 'point'
    dk = [k for k, e in enumerate(E) if e['kind'] == 'deck']
    dtree = shapely.STRtree([E[k]['geom'] for k in dk])
    qa, qb = dtree.query([E[k]['geom'] for k in dk], predicate='dwithin', distance=12.0)
    for a, b in zip(qa.tolist(), qb.tolist()):
        ka, kb = dk[a], dk[b]
        if ways[E[ka]['wi']]['L'] == ways[E[kb]['wi']]['L']: continue
        par = abs(float(np.dot(direc(E[ka]['geom']), direc(E[kb]['geom'])))) > 0.87
        st = 'along' if par else 'point'; bump(ka, st); bump(kb, st)
    # under pieces join their cover piece (after the cover's state is final they may differ: join anyway, one piece only)
    for k, e in enumerate(E):
        if e['kind'] == 'under' and 'cover_piece' in e: uf.u(k, e['cover_piece']); e['state'] = E[e['cover_piece']]['state']
    # continuity: pieces meeting end to end (same way, or ways at a node) join when their states agree
    def ends_key(e):
        c = e['geom'].coords
        return (round(c[0][0], 2), round(c[0][1], 2)), (round(c[-1][0], 2), round(c[-1][1], 2))
    at = collections.defaultdict(list)
    for k, e in enumerate(E):
        if e['kind'] in ('flag', 'under') or e['geom'].is_empty or e['state'] == 'unused': continue
        for p in ends_key(e): at[(e['kind'] == 'rail', p)].append(k)
    for (is_rail, p), ks in at.items():   # (an elevated line is one place along its length, whatever is under it)
        for a in range(len(ks)):
            for b in range(a + 1, len(ks)):
                if is_rail or E[ks[a]]['state'] == E[ks[b]]['state']: uf.u(ks[a], ks[b])
    # proximity: same state only (road and rail kept apart); 'point' clusters use D, lengthwise / quiet runs D_RUN
    pk = [k for k, e in enumerate(E) if (e['kind'] != 'under' or 'cover_piece' not in e) and e['state'] != 'unused']
    tree = shapely.STRtree([E[k]['geom'] for k in pk])
    qa, qb = tree.query([E[k]['geom'] for k in pk], predicate='dwithin', distance=max(D, D_RUN))
    if 'prox' not in OFF:
        for a, b in zip(qa.tolist(), qb.tolist()):
            if a >= b: continue
            ea, eb = E[pk[a]], E[pk[b]]
            if (ea['kind'] == 'rail') != (eb['kind'] == 'rail'): continue
            if ea['kind'] == 'rail':
                if ea['geom'].distance(eb['geom']) <= D_RUN: uf.u(pk[a], pk[b])
                continue
            loose = (ea['kind'] == 'under' and 'cover_piece' not in ea) or (eb['kind'] == 'under' and 'cover_piece' not in eb)
            if ea['state'] != eb['state'] and not loose: continue   # a vectors-only stretch joins whatever it touches
            lim = D if ea['state'] == 'point' and 'under' not in (ea['kind'], eb['kind']) else D_RUN   # vectors-only stretches: D_RUN
            if lim < max(D, D_RUN) and ea['geom'].distance(eb['geom']) > lim: continue
            uf.u(pk[a], pk[b])
    # ground ramps: a connected run of ground *_link ways shorter than LINK_RUN joins the 'point' pieces it touches
    links = [i for i, w in enumerate(ways) if w['cls'].endswith('_link') and not w['deck'] and not w['tunnel']]
    luf = UF(len(links)); lnode = collections.defaultdict(list)
    for li, i in enumerate(links):
        for key in (ways[i]['keys'][0], ways[i]['keys'][-1]): lnode[key].append(li)
    for ls in lnode.values():
        for l2 in ls[1:]: luf.u(ls[0], l2)
    runs = collections.defaultdict(list)
    for li in range(len(links)): runs[luf.f(li)].append(links[li])
    link_member = {}
    for run in runs.values():
        if sum(ways[i]['geom'].length for i in run) > LINK_RUN or 'links' in OFF: continue
        touched = set()
        for i in run:
            for key in (ways[i]['keys'][0], ways[i]['keys'][-1]):
                if key not in node_deck: continue
                q = nodexz(key)
                for j in node_deck[key]:
                    touched |= {c for c in near(by_way[j], q, 1.0) if E[c]['state'] == 'point'}
            touched |= {c for c in by_way.get(i, []) if E[c]['kind'] == 'under' and E[c]['state'] == 'point'
                        and 'cover_piece' in E[c] and E[E[c]['cover_piece']]['kind'] != 'rail'}   # ramps never tie to a railway
        touched = list(touched)
        if touched:
            for k in touched[1:]: uf.u(touched[0], k)
            for i in run: link_member[i] = touched[0]
    # short quiet / lengthwise runs (< QUIET_MAX of deck) that touch a 'point' cluster belong to it (approach spans)
    comp = collections.defaultdict(list)
    for k in range(n): comp[uf.f(k)].append(k)
    for root, ks in list(comp.items()):
        if any(E[k]['state'] in ('point', 'unused') for k in ks): continue
        if sum(E[k]['s'][1] - E[k]['s'][0] for k in ks if E[k]['kind'] in ('deck', 'rail')) >= QUIET_MAX: continue
        for k in ks:
            if E[k]['kind'] in ('flag', 'under'): continue
            for p in ends_key(E[k]):
                for k2 in at.get((E[k]['kind'] == 'rail', p), []):
                    if E[k2]['state'] == 'point': uf.u(k, k2)
    print(f'union {time.time() - t0:.1f}s', collections.Counter(e['state'] for e in E))

    groups = collections.defaultdict(list)
    for k in range(n):
        if E[k]['state'] == 'unused': continue
        groups[uf.f(k)].append(k)
    gl_link = collections.defaultdict(list)
    for i, k in link_member.items(): gl_link[uf.f(k)].append(i)

    # water: scope with water areas minus land (city borough boundaries)
    water = None; VEC = os.environ.get('LEVELS_VECTORS', '1' if (OUTDIR.parent / 'VECTORS_READY').exists() else '0') == '1'
    try:
        if not VEC: raise RuntimeError('LEVELS_VECTORS=0 (OSM + NBI only)')
        import city
        water_all = city.scope(True).difference(city.scope(False))
        wx0, wz0, wx1, wz1 = water_all.bounds; tiles = []
        for tx in np.arange(wx0, wx1, 1000.0):
            for tz in np.arange(wz0, wz1, 1000.0):
                t = water_all.intersection(sbox(tx, tz, tx + 1000, tz + 1000))
                if not t.is_empty: tiles.append(t)
        water = shapely.STRtree(tiles); water_tiles = tiles
        water_src = 'city Borough Boundaries: with-water minus land'
    except Exception as ex:  # noqa: BLE001
        water_src = f'none ({ex})'
    land_boro = []
    try:
        if not VEC: raise RuntimeError('OSM only')
        import city
        land_boro = [(p.get('boroname'), g) for g, p in city.shapes('borough_water')]
    except Exception: pass  # noqa: BLE001
    nbi = nbi_records()

    out = []
    for gid, (root, ks) in enumerate(sorted(groups.items(), key=lambda kv: kv[0])):
        el = [E[k] for k in ks]
        if all(e['kind'] == 'rail' for e in el): continue
        plen = lambda e: e['s'][1] - e['s'][0]
        up = [e for e in el if e['kind'] == 'deck' and e.get('untagged')]
        dp = [e for e in el if e['kind'] == 'deck' and not e.get('untagged')]; tp = [e for e in el if e['kind'] == 'tunnel']
        und = [e for e in el if e['kind'] == 'under']
        deck_w = sorted({e['wi'] for e in dp}); tun_w = sorted({e['wi'] for e in tp})
        rail_r = sorted({e['ri'] for e in el if e['kind'] == 'rail'})
        flags = [e['cr'] for e in el if e['kind'] == 'flag']
        under_w = sorted({e['wi'] for e in und})
        n_road_hidden_w = len({e['wi'] for e in und if not all(t.startswith(('rail:', 'railstruct:')) for t in e['cover'])})
        road_cover = any(not t.startswith(('rail:', 'railstruct:')) for e in und for t in e['cover'])
        osm_road_cover = any(not t.startswith(('rail:',) + VEC_COVERS) for e in und for t in e['cover'])
        vec_m = sum(plen(e) for e in und if all(t.startswith(VEC_COVERS) for t in e['cover']))
        untagged_m = sum(plen(e) for e in up)
        deck_m = sum(plen(e) for e in dp); tunnel_m = sum(plen(e) for e in tp); under_m = sum(plen(e) for e in und)
        under_rail_only_m = sum(plen(e) for e in und if all(t.startswith(('rail:', 'railstruct:')) for t in e['cover']))
        per_road = collections.Counter(); per_road_t = collections.Counter()
        for e in dp: per_road[way_road[e['wi']]] += plen(e)
        for e in tp: per_road_t[way_road[e['wi']]] += plen(e)
        max_run = max(per_road.values(), default=0.0); tun_run = max(per_road_t.values(), default=0.0)
        # parallel hidden: longest hidden length of one way under one cover in this group
        pw = collections.Counter()
        for e in und: pw[(e['wi'], tuple(sorted(e['cover'])))] += plen(e)
        par = max(pw.values(), default=0.0)
        deck_under_deck = any(ways[e['wi']]['deck'] for e in und)
        geom = unary_union([e['geom'] for e in el])
        Ls = {ways[i]['L'] for i in set(deck_w) | set(tun_w) | set(under_w)}
        out.append(dict(_k=ks, deck_w=deck_w, tun_w=tun_w, under_w=under_w, rail=[rails[r]['id'] for r in rail_r],
                        flags=flags, deck_m=deck_m, tunnel_m=tunnel_m, under_m=under_m, under_rail_only_m=under_rail_only_m,
                        hidden_m=under_m + tunnel_m, max_run=max_run, tun_run=tun_run, par=par, deck_under_deck=deck_under_deck,
                        Ls=Ls, geom=geom, deck_geom=unary_union([e['geom'] for e in dp]) if dp else None,
                        n_road_hidden_w=n_road_hidden_w, road_cover=road_cover, osm_road_cover=osm_road_cover, vec_m=vec_m, untagged_m=untagged_m,
                        rail_struct=any(t.startswith('railstruct:') for e in und for t in e['cover']), links=gl_link.get(root, []), deck_len_w={i: 0 for i in deck_w}))
    print(f'{len(out)} raw groups {time.time() - t0:.1f}s')

    # crossings per group (spatial)
    cpts = [Point(c['x'], c['z']) for c in crossings]
    gtree = shapely.STRtree([g['geom'].simplify(2).buffer(D / 2 + 5, quad_segs=2) for g in out])
    ci, gi = gtree.query(cpts, predicate='intersects')
    gcross = collections.defaultdict(list)
    for c, g in zip(ci.tolist(), gi.tolist()): gcross[g].append(crossings[c])
    # NBI per group
    ni, gi2 = gtree.query([Point(r['x'], r['z']) for r in nbi], predicate='intersects')
    gnbi = collections.defaultdict(list)
    for a, g in zip(ni.tolist(), gi2.tolist()): gnbi[g].append(nbi[a])

    recs = []
    for g_i, g in enumerate(out):
        crs = gcross.get(g_i, [])
        Ls = set(g['Ls'])
        for c in crs: Ls |= {c['La'], c['Lb']}
        cw = {wid2i[c['a']] for c in crs} | {wid2i[c['b']] for c in crs}
        allw = sorted(set(g['deck_w']) | set(g['tun_w']) | set(g['under_w']) | cw | set(g['links']))
        # borough by length of member ways (deck/tunnel/under preferred)
        core = (set(g['deck_w']) | set(g['tun_w']) | set(g['under_w'])) or set(allw)
        bl = collections.Counter()
        for i in core: bl[ways[i]['boro']] += ways[i]['geom'].length
        if not core:   # rail-only / flag-only
            c = g['geom'].centroid
            bl['outside'] = 1
            for nm, poly in land_boro:
                if poly.contains(c): bl = collections.Counter({nm: 1}); break
        boro = bl.most_common(1)[0][0]
        # water
        over_water_m = 0.0
        if water is not None and g['deck_geom'] is not None:
            for t in water.query(g['deck_geom'], predicate='intersects'):
                over_water_m += g['deck_geom'].intersection(water_tiles[t]).length
        nb = gnbi.get(g_i, [])
        nbi_built_after = [r for r in nb if r['built'] >= SCAN_YEAR]
        nbi_water = any(r['under'] in ('5', '6', '7', '8', '9') for r in nb)   # NBI: waterway under the structure
        osm_post = [ways[i]['id'] for i in allw if ways[i]['tags'].get('construction') not in (None, 'minor')
                    or (ways[i]['tags'].get('start_date', '')[:4].isdigit() and int(ways[i]['tags']['start_date'][:4]) >= SCAN_YEAR)]
        hidden_real = g['under_m'] - g['under_rail_only_m'] + g['tunnel_m']   # hidden under road decks + tunnels
        nlev = len(Ls); road_hidden = g['under_m'] - g['under_rail_only_m']
        has_road = bool(g['deck_w'] or g['tun_w'] or g['road_cover'])
        why = []
        def kind_of(allow_post):
            if allow_post and (nbi_built_after or osm_post) and has_road:
                why.append('NBI year built ' + ','.join(sorted({str(r['built']) for r in nbi_built_after})) if nbi_built_after else 'OSM construction/start_date tag')
                return 'post_scan'
            if not g['deck_w'] and not g['tun_w'] and not g['osm_road_cover'] and (g['vec_m'] - (g['under_rail_only_m'] if g['rail_struct'] else 0) > 0 or g['untagged_m'] > 0) and not g['rail']:
                why.append('city vectors show a structure the OSM tags do not'); return 'unresolved'
            if (g['rail'] or g['rail_struct']) and g['under_rail_only_m'] > 2 * (road_hidden + g['tunnel_m']) and (g['deck_m'] < 300 or g['under_rail_only_m'] > 10 * (road_hidden + g['tunnel_m'])):
                why.append('mostly streets under an elevated railway')
                return 'rail_viaduct' if g['par'] > PARALLEL or g['under_rail_only_m'] > 300 else 'rail_overpass'
            if g['tun_w'] and g['tunnel_m'] > max(g['deck_m'], road_hidden):
                if g['deck_w']: why.append('tunnel with its portal ramps / decks')
                return 'tunnel_short' if g['tun_run'] < SHORT_TUNNEL else 'tunnel_long'
            if not has_road and (g['rail'] or g['rail_struct']):
                return 'rail_viaduct' if g['par'] > PARALLEL or g['under_rail_only_m'] > 300 else 'rail_overpass'
            if not has_road: return 'unresolved'
            if nlev >= 3 or g['deck_under_deck'] or (g['par'] > PARALLEL and g['deck_w']): return 'stacked'
            if g['tun_w'] and not g['deck_w']: return 'tunnel_short' if g['tun_run'] < SHORT_TUNNEL else 'tunnel_long'
            if g['deck_w'] and (over_water_m > 10 or nbi_water) and g['under_m'] - g['under_rail_only_m'] < 20: return 'water_bridge'
            if g['max_run'] > VIADUCT: return 'viaduct'
            if g['deck_w']: return 'overpass'
            return 'tunnel_short'
        kind = kind_of(True)
        # (post_scan is only a CANDIDATE: stage 1 (observed_groups.py) confirms it per deck run from the scan, or clears it; the
        # kind the group has when it is cleared)
        kind_else = kind_of(False) if kind == 'post_scan' else kind
        if kind == 'post_scan': why[:] = why[:1]
        # difficulty (a guess): hidden metres dominate; extra levels, lower decks, flagged tags, post-scan add
        parts = [('hidden under decks', (g['under_m'] - g['under_rail_only_m']) * 1.0),
                 ('hidden under rail', g['under_rail_only_m'] * 0.4),
                 ('tunnel', g['tunnel_m'] * 0.5),
                 ('deck', g['deck_m'] * 0.15),
                 ('levels', 250.0 * max(0, nlev - 2)),
                 ('deck under deck', 300.0 if g['deck_under_deck'] else 0.0),
                 ('tag conflicts', 100.0 * len(g['flags'])),
                 ('post-scan', 400.0 if kind == 'post_scan' else 0.0),
                 ('hidden ways', 15.0 * g['n_road_hidden_w'])]
        score = sum(v for _, v in parts)
        top = [f'{k} {v:.0f}' for k, v in sorted(parts, key=lambda p: -p[1]) if v > 0][:3]
        # name
        nm = collections.Counter()
        for i in set(g['deck_w']) | set(g['tun_w']):
            t = ways[i]['tags']; nmv = t.get('bridge:name') or t.get('tunnel:name') or ways[i]['name'] or t.get('ref')
            if nmv: nm[nmv] += ways[i]['geom'].length
        for i in g['under_w']:
            if ways[i]['name']: nm[ways[i]['name']] += 0.5 * ways[i]['geom'].length
        if not nm:
            for r in g['rail']: nm[rails[rid2i[r]]['name'] or 'rail'] += 1
        name = ' / '.join(k for k, _ in nm.most_common(2)) or '(unnamed)'
        b = g['geom'].bounds; cx, cz = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        lon, lat = game2ll(cx, cz)
        outline = g['geom'].simplify(2).buffer(12, quad_segs=2).simplify(4)
        recs.append(dict(id=g_i, kind=kind, name=name, borough=boro, in_scope=boro in NYC,
                         bbox=[round(v, 1) for v in b], centre=[round(cx, 1), round(cz, 1)], lat=round(float(lat), 6), lon=round(float(lon), 6),
                         levels=sorted(Ls), n_levels=nlev, deck_m=round(g['deck_m'], 1), deck_run_m=round(g['max_run'], 1),
                         hidden_m=round(g['hidden_m'], 1), hidden_under_road_m=round(g['under_m'] - g['under_rail_only_m'], 1),
                         hidden_under_rail_m=round(g['under_rail_only_m'], 1), tunnel_m=round(g['tunnel_m'], 1),
                         vectors_only_hidden_m=round(g['vec_m'], 1), untagged_deck_m=round(g['untagged_m'], 1),
                         nbi_waterway=nbi_water, longest_hidden_run_m=round(g['par'], 1), over_water_m=round(over_water_m, 1),
                         deck_under_deck=g['deck_under_deck'], crossings=len(crs), tag_flags=[f"{c['a']}x{c['b']}: {c['why']}" for c in g['flags']],
                         deck_ways=[ways[i]['id'] for i in g['deck_w']], tunnel_ways=[ways[i]['id'] for i in g['tun_w']],
                         hidden_ways=[ways[i]['id'] for i in g['under_w']], ways=[ways[i]['id'] for i in allw], rail_covers=g['rail'],
                         roads=sorted({way_road[i] for i in allw}),
                         nbi=[dict(id=r['id'], built=r['built'], recon=r['recon'], carried=r['carried'], under=r['under']) for r in nb][:30],
                         post_scan_evidence=why if kind == 'post_scan' else [], why_kind=why, kind_if_not_post_scan=kind_else,
                         difficulty=round(score), difficulty_why=', '.join(top),
                         _outline=outline))
    print(f'records {time.time() - t0:.1f}s')

    # ---- outputs
    scope_recs = [r for r in recs if r['in_scope']]
    kinds = ['overpass', 'viaduct', 'stacked', 'tunnel_short', 'tunnel_long', 'water_bridge', 'post_scan', 'unresolved', 'rail_overpass', 'rail_viaduct']
    tab = collections.defaultdict(lambda: [0, 0.0, 0.0])
    for r in scope_recs:
        for key in ((r['kind'], 'all'), (r['kind'], r['borough']), ('ALL', 'all'), ('ALL', r['borough'])):
            t = tab[key]; t[0] += 1; t[1] += r['deck_m'] / 1000; t[2] += r['hidden_m'] / 1000
    lines = ['Census of grade-separated places, five boroughs (tag-based guesses; D=%g m)' % D, '',
             f"{'kind':14s} " + ' '.join(f'{b:>24s}' for b in ['all'] + NYC), f"{'':14s} " + ' '.join(f"{'groups  deck km  hid km':>24s}" for _ in range(6))]
    for k in kinds + ['ALL']:
        row = f'{k:14s} '
        for b in ['all'] + NYC:
            t = tab.get((k, b), [0, 0, 0]); row += f'{t[0]:>8d} {t[1]:>7.1f} {t[2]:>7.1f}'
        lines.append(row)
    # totals from samples (road km by class, NYC)
    tot = collections.Counter()
    for w in ways:
        if w['boro'] not in NYC: continue
        for a, bb, c, v, cv in w['levels']: tot[(c, v)] += (bb - a) / 1000
    tot_km = sum(tot.values())
    lines += ['', 'Road km in the five boroughs by level class (per way interval):']
    for (c, v), km in sorted(tot.items()): lines.append(f'  {c:7s} {v:7s} {km:9.1f} km  {100 * km / tot_km:5.1f}%')
    lines.append(f'  total           {tot_km:9.1f} km')
    hid = np.array([r['hidden_m'] for r in scope_recs])
    edges = [0, 1, 20, 50, 100, 200, 500, 1000, 2000, 5000, 1e9]
    hist = np.histogram(hid, bins=edges)[0]
    lines += ['', 'Hidden road length per group (five boroughs):']
    for a, b2, c in zip(edges[:-1], edges[1:], hist):
        lines.append(f'  {a:>6g} - {b2 if b2 < 1e9 else "":>6} m : {c:5d} groups')
    lines.append(f'  median {np.median(hid):.0f} m, mean {hid.mean():.0f} m, p90 {np.percentile(hid, 90):.0f} m, max {hid.max():.0f} m')
    (OUTDIR / 'counts.txt').write_text('\n'.join(lines) + '\n')
    hard = sorted(scope_recs, key=lambda r: -r['difficulty'])[:40]
    hl = [f"{'#':>3} {'id':>6} {'kind':13s} {'borough':13s} {'score':>6} {'hid m':>7} {'deck m':>7} lev  name / why"]
    for k, r in enumerate(hard):
        hl.append(f"{k + 1:>3} {r['id']:>6} {r['kind']:13s} {r['borough']:13s} {r['difficulty']:>6} {r['hidden_m']:>7.0f} {r['deck_m']:>7.0f} {r['n_levels']:>3}  {r['name'][:60]}  [{r['difficulty_why']}]  osm.org/#map=17/{r['lat']}/{r['lon']}")
    (OUTDIR / 'hardest.txt').write_text('\n'.join(hl) + '\n')
    # test areas
    areas = {}
    for a, (cx, cz, h) in AREAS.items():
        bx = sbox(*area_box(a))
        inside = [r for r in recs if r['_outline'].intersects(bx)]
        areas[a] = [dict(id=r['id'], kind=r['kind'], name=r['name'], hidden_m=r['hidden_m'], deck_m=r['deck_m'],
                         frac_in=round(r['_outline'].intersection(bx).area / max(r['_outline'].area, 1), 2)) for r in inside]
    rep = dict(D=D, D_RUN=D_RUN, LINK_RUN=LINK_RUN, QUIET_MAX=QUIET_MAX, vectors=VEC, water_source=water_src + ' + NBI waterway-under', groups_all=len(recs), groups_in_scope=len(scope_recs),
               kinds={k: sum(1 for r in scope_recs if r['kind'] == k) for k in kinds},
               km_nyc={f'{c}+{v}': round(km, 2) for (c, v), km in sorted(tot.items())}, areas=areas, seconds=round(time.time() - t0, 1))
    json.dump(rep, open(OUTDIR / 'census_report.json', 'w'), indent=1)
    json.dump([{k: v for k, v in r.items() if not k.startswith('_')} for r in recs], open(OUTDIR / 'census.json', 'w'), separators=(',', ':'))

    # ---- view data
    V = OUTDIR / 'view'; V.mkdir(exist_ok=True)
    rw = []
    for i, w in enumerate(ways):
        g = w['geom'].simplify(3)
        c = np.round(np.asarray(g.coords)).astype(int).ravel().tolist()
        lv = [[round(a), round(bb), {'ground': 0, 'deck': 1, 'under': 2, 'tunnel': 3}[cc]] for a, bb, cc, v, cv in w['levels'] if cc != 'ground']
        rw.append([w['id'], c, lv, 1 if w['cls'] in ('motorway', 'trunk', 'motorway_link', 'trunk_link') else 0])
    json.dump(rw, open(V / 'ways.json', 'w'), separators=(',', ':'))
    rl = [[r['id'], np.round(np.asarray(r['geom'].simplify(3).coords)).astype(int).ravel().tolist()] for r in rails]
    json.dump(rl, open(V / 'rails.json', 'w'), separators=(',', ':'))
    gv = []
    for r in recs:
        o = r['_outline']; polys = getattr(o, 'geoms', [o])
        gv.append(dict({k: v for k, v in r.items() if not k.startswith('_') and k not in ('ways', 'roads')},
                       outline=[np.round(np.asarray(p.exterior.coords)).astype(int).ravel().tolist() for p in polys if p.geom_type == 'Polygon']))
    json.dump(gv, open(V / 'groups.json', 'w'), separators=(',', ':'))
    try:
        import city
        if not VEC: raise RuntimeError('OSM only')
        sc = city.scope(False).simplify(10)
        json.dump([np.round(np.asarray(p.exterior.coords)).astype(int).ravel().tolist() for p in getattr(sc, 'geoms', [sc])], open(V / 'scope.json', 'w'))
    except Exception as ex: print('no scope', ex)  # noqa: BLE001
    json.dump(dict(counts=(OUTDIR / 'counts.txt').read_text(), report=rep, areas={a: list(v) for a, v in AREAS.items()}), open(V / 'meta.json', 'w'))
    for r in sorted(scope_recs, key=lambda r: -r['deck_m'])[:12]:
        print('BIG', r['id'], r['kind'], r['name'][:50], r['deck_m'], r['hidden_m'], [round(v) for v in r['bbox']])
    print((OUTDIR / 'counts.txt').read_text())
    for a, gs in rep['areas'].items():
        for g in gs: print('AREA', a, g)
    print(f'done {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
