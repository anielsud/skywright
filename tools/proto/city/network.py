"""Stage 2 (network), part 1: chain the city's driveable OSM ways into roads, with a connectivity table.

Input: ~/.cache/skywright-real/nyc/osm/ways.json + city/osm_ext/ways_ext.json (the new area, osm_ext.py; merged by way id) (Overpass `out geom`: per-way geometry, no node ids; a node is identified by
its exact 1e-7 degree coordinate, which is how Overpass prints a shared node in every way that uses it).

Hard rules (asserted over the whole input, counts written to network_report.json):
  R1 a way belongs to exactly one road;
  R2 a road never revisits a node (a single closed or self-touching way, e.g. a roundabout, is a road of its own and is the only
     allowed exception: it is never chained to anything, and is counted).
Chaining is per node: way ends that meet are paired by name/ref and straightness (and oneway flow), greedily, best first; an end
pairs at most once. Paths of paired ways are roads; a path that would come back to a node it already visited is split there.

Outputs (OUTDIR): ways.pkl (parsed ways, game frame), roads.json, junctions.json, network_report.json.
Run: <venv python> network.py
"""
import json, math, pickle, sys, time, collections
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'surface')); sys.path.insert(0, str(HERE))
from common import ll2game  # noqa: E402

OSM = Path.home() / '.cache/skywright-real/nyc/osm/ways.json'
OUTDIR = Path.home() / '.cache/skywright-real/nyc/planimetric/city/network'
DRIVE = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
         'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street'}
LANES_DEFAULT = {'motorway': 3, 'trunk': 2, 'primary': 2, 'secondary': 2, 'tertiary': 2, 'unclassified': 2, 'residential': 2,
                 'living_street': 1, 'motorway_link': 1, 'trunk_link': 1, 'primary_link': 1, 'secondary_link': 1, 'tertiary_link': 1}
NYC_COUNTIES = {'Bronx': 'Bronx', 'Kings': 'Brooklyn', 'New York': 'Manhattan', 'Queens': 'Queens', 'Richmond': 'Staten Island'}


def nkey(p):
    return (int(round(p['lat'] * 1e7)), int(round(p['lon'] * 1e7)))


def parse_lanes(v, cls, oneway):
    try:
        n = float(str(v).split(';')[0])
        if n > 0: return n
    except (TypeError, ValueError):
        pass
    n = LANES_DEFAULT.get(cls.replace('_link', '_link'), 2)
    return n if oneway or cls.endswith('_link') else max(n, 2)


def load(path=OSM, rail=False):
    """parsed ways: list of dicts (id, tags, cls, name, refs, oneway, lanes, keys (node coord keys), x, z, county).
    path = OSM (the default): the game's cache merged with the new area's extension (osm_ext.py: de-duplicated by way id);
    path = 'sub': the subway bridges (network/osm_subway_bridges.json + the extension's); any other path: that file alone."""
    if path == OSM or path == 'sub':
        import osm_ext
        els = osm_ext.elements('ways' if path == OSM else 'sub')
    else: els = json.load(open(path))['elements']
    out = []
    for e in els:
        tg = e.get('tags', {}); g = e.get('geometry') or []
        cls = tg.get('highway')
        if rail:
            if 'railway' not in tg or cls: continue
            cls = 'rail:' + tg['railway']
        elif cls not in DRIVE: continue
        if len(g) < 2: continue
        keys = [nkey(p) for p in g]
        lon = np.array([p['lon'] for p in g]); lat = np.array([p['lat'] for p in g])
        ow = tg.get('oneway')
        oneway = ow in ('yes', '1', 'true', '-1') or (ow is None and (cls == 'motorway' or tg.get('junction') == 'roundabout'))
        if ow == '-1':
            keys = keys[::-1]; lon = lon[::-1]; lat = lat[::-1]
        x, z = ll2game(lon, lat)
        refs = frozenset(r.strip().upper().replace('-', ' ') for r in tg.get('ref', '').split(';') if r.strip())
        cty = (tg.get('tiger:county') or '').split(';')[0].split(':')[0].strip()
        cty = NYC_COUNTIES.get(cty.replace(', NY', ''), 'outside' if cty else None)
        out.append(dict(id=e['id'], tags=tg, cls=cls, name=(tg.get('name') or '').strip(), refs=refs, oneway=bool(oneway),
                        reversed=ow == '-1', lanes=parse_lanes(tg.get('lanes'), cls, oneway), keys=keys,
                        lon=lon, lat=lat, x=np.asarray(x), z=np.asarray(z), county=cty))
    return out


def seglen(w):
    return np.hypot(np.diff(w['x']), np.diff(w['z']))


def end_dir(w, at, look=15.0):
    """unit vector pointing from the way's end `at` ('s'/'e') into the way, from the point ~look m along it"""
    x, z = w['x'], w['z']
    if at == 'e': x, z = x[::-1], z[::-1]
    d = np.hypot(x - x[0], z - z[0]); k = int(np.argmax(d >= look)) if np.any(d >= look) else len(x) - 1
    v = np.array([x[k] - x[0], z[k] - z[0]]); n = np.hypot(*v)
    return v / n if n > 0 else np.array([1.0, 0.0])


def same_road(a, b):
    if a['name'] and a['name'].lower() == b['name'].lower(): return True
    return bool(a['refs'] & b['refs'])


def chain(ways):
    t0 = time.time()
    W = len(ways)
    selfrev = [len(set(w['keys'])) < len(w['keys']) for w in ways]     # closed / self-touching: a road of its own
    ends = collections.defaultdict(list)                                  # node -> [(wi, 's'|'e')]
    for i, w in enumerate(ways):
        if selfrev[i]: continue
        ends[w['keys'][0]].append((i, 's')); ends[w['keys'][-1]].append((i, 'e'))
    partner = {}                                                          # (wi, at) -> (wj, at2, dev)
    for n, es in ends.items():
        if len(es) < 2: continue
        dirs = {e: end_dir(ways[e[0]], e[1]) for e in es}
        cands = []
        for p in range(len(es)):
            for q in range(p + 1, len(es)):
                (i, ai), (j, aj) = es[p], es[q]
                if i == j: continue
                a, b = ways[i], ways[j]
                # oneway flow: a chain of oneways runs end -> start
                if a['oneway'] and b['oneway'] and ai == aj: continue
                dev = math.degrees(math.acos(float(np.clip(-np.dot(dirs[es[p]], dirs[es[q]]), -1, 1))))  # 0 = straight on
                link_a, link_b = a['cls'].endswith('_link'), b['cls'].endswith('_link')
                if same_road(a, b):
                    tier, lim = 0, 60
                elif not a['name'] and not b['name'] and not a['refs'] and not b['refs']:
                    tier, lim = 1, 45
                    if link_a != link_b and a['cls'] != b['cls']: lim = 30
                elif (not a['name'] and not a['refs']) or (not b['name'] and not b['refs']):
                    tier, lim = 2, 30
                    if a['cls'] != b['cls']: continue
                else:
                    continue
                if dev <= lim: cands.append((tier, dev, es[p], es[q]))
        cands.sort(key=lambda c: (c[0], c[1]))
        for tier, dev, ea, eb in cands:
            if ea in partner or eb in partner: continue
            partner[ea] = (eb, dev); partner[eb] = (ea, dev)

    # walk paths. Each way has two slots; a free slot (no partner) starts a path.
    used = [False] * W; roads = []

    def walk(i, enter):
        """from way i entered at slot `enter` ('s' = traverse forward), follow partners; returns [(wi, fwd)]"""
        seq = []
        while True:
            used[i] = True; fwd = enter == 's'; seq.append((i, fwd))
            out = (i, 'e' if fwd else 's')
            if out not in partner: break
            (j, aj), _ = partner[out]
            if used[j]: break                                             # cycle closed: stop (the cycle is broken here)
            i, enter = j, aj
        return seq

    order = list(range(W))
    for i in order:                                                       # paths with a free end
        if used[i] or selfrev[i]: continue
        if (i, 's') not in partner: roads.append(walk(i, 's'))
        elif (i, 'e') not in partner: roads.append(walk(i, 'e'))
    for i in order:                                                       # cycles: break at the most-deviating link
        if used[i] or selfrev[i]: continue
        cyc, j, enter = [], i, 's'; seen = set()
        while (j, enter) not in seen:
            seen.add((j, enter)); fwd = enter == 's'; out = (j, 'e' if fwd else 's')
            (k, ak), dev = partner[out]; cyc.append((j, enter, dev)); j, enter = k, ak
        worst = max(range(len(cyc)), key=lambda m: cyc[m][2])
        st = cyc[(worst + 1) % len(cyc)]
        roads.append(walk(st[0], st[1]))
    for i in range(W):
        if selfrev[i]: used[i] = True; roads.append([(i, True)])

    # R2: split where a path would revisit a node
    split_roads, n_splits = [], 0
    for seq in roads:
        if len(seq) == 1: split_roads.append(seq); continue
        cur, seen = [], set()
        for (i, fwd) in seq:
            ks = ways[i]['keys'] if fwd else ways[i]['keys'][::-1]
            new = ks[1:] if cur else ks
            if cur and any(k in seen for k in new):
                split_roads.append(cur); n_splits += 1; cur, seen = [], set(); new = ks
            cur.append((i, fwd)); seen.update(new)
        split_roads.append(cur)
    # orient: a road whose oneway ways run backwards is reversed (so oneway roads run with traffic)
    final = []
    for seq in split_roads:
        f = sum(seglen(ways[i]).sum() * (1 if fwd else -1) for i, fwd in seq if ways[i]['oneway'])
        if f < 0: seq = [(i, not fwd) for i, fwd in seq[::-1]]
        final.append(seq)
    print(f'chain: {W} ways -> {len(final)} roads, {n_splits} revisit splits, {time.time() - t0:.1f}s')
    return final, selfrev, n_splits


def road_nodes(ways, seq):
    ks = []
    for i, fwd in seq:
        k = ways[i]['keys'] if fwd else ways[i]['keys'][::-1]
        ks.extend(k if not ks else k[1:])
    return ks


def main():
    t0 = time.time()
    ways = load()
    print(f'loaded {len(ways)} driveable ways, {sum(seglen(w).sum() for w in ways) / 1000:.0f} km, {time.time() - t0:.1f}s')
    roads, selfrev, n_splits = chain(ways)

    # node index
    nid = {}
    for w in ways:
        for k in w['keys']: nid.setdefault(k, len(nid))
    nx = np.zeros(len(nid)); nz = np.zeros(len(nid)); nlat = np.zeros(len(nid)); nlon = np.zeros(len(nid))
    for w in ways:
        idx = [nid[k] for k in w['keys']]; nx[idx] = w['x']; nz[idx] = w['z']; nlat[idx] = w['lat']; nlon[idx] = w['lon']
        w['nidx'] = np.array(idx)

    # assertions
    way_count = collections.Counter(i for seq in roads for i, _ in seq)
    r1_bad = [ways[i]['id'] for i in range(len(ways)) if way_count[i] != 1]
    r2_bad, r2_ring = [], 0
    recs = []
    for r, seq in enumerate(roads):
        ks = road_nodes(ways, seq)
        dup = len(set(ks)) < len(ks)
        if dup:
            if len(seq) == 1 and selfrev[seq[0][0]]: r2_ring += 1
            else: r2_bad.append(r)
        ws = [ways[i] for i, _ in seq]
        L = float(sum(seglen(w).sum() for w in ws))
        names = collections.Counter(w['name'] for w in ws if w['name'])
        refs = sorted(set().union(*[w['refs'] for w in ws]))
        cls = collections.Counter()
        for w in ws: cls[w['cls']] += seglen(w).sum()
        lanes = collections.Counter()
        for w in ws: lanes[w['lanes']] += seglen(w).sum()
        recs.append(dict(id=r, name=names.most_common(1)[0][0] if names else '', ref=';'.join(refs),
                         cls=cls.most_common(1)[0][0], ways=[ways[i]['id'] * (1 if fwd else -1) for i, fwd in seq],
                         nodes=[nid[k] for k in ks], length_m=round(L, 1),
                         oneway=all(w['oneway'] for w in ws), lanes=lanes.most_common(1)[0][0],
                         ring=bool(len(seq) == 1 and selfrev[seq[0][0]])))
    # connectivity: node -> roads touching it, with position
    touch = collections.defaultdict(list)
    for rec in recs:
        ns = rec['nodes']; last = len(ns) - 1
        for p, n in enumerate(ns):
            touch[n].append((rec['id'], 'start' if p == 0 else 'end' if p == last else 'mid'))
    junctions, n_ee, n_side, n_cross = [], 0, 0, 0
    for n, rs in touch.items():
        rids = {r for r, _ in rs}
        if len(rids) < 2: continue
        pos = {}
        for r, at in rs: pos.setdefault(r, at)
        pairs = []
        items = sorted(pos.items())
        for a in range(len(items)):
            for b in range(a + 1, len(items)):
                (ra, pa), (rb, pb) = items[a], items[b]
                if pa != 'mid' and pb != 'mid': kind = 'end-end'; n_ee += 1
                elif pa == 'mid' and pb == 'mid': kind = 'through'; n_cross += 1
                else: kind = 'side'; n_side += 1
                pairs.append([ra, rb, kind])
        junctions.append(dict(node=n, x=round(float(nx[n]), 2), z=round(float(nz[n]), 2),
                              roads=[[r, at] for r, at in items], pairs=pairs))
    import osm_ext
    rep = dict(input=str(OSM) + ' + ' + str(osm_ext.EXT / 'ways_ext.json'), osm_merge=osm_ext.merge_stats(), ways=len(ways), roads=len(recs), km=round(sum(r['length_m'] for r in recs) / 1000, 1),
               R1_way_in_exactly_one_road=dict(violations=len(r1_bad), examples=r1_bad[:10]),
               R2_road_never_revisits_node=dict(violations=len(r2_bad), examples=r2_bad[:10],
                                                allowed_single_closed_way_roads=r2_ring, revisit_splits=n_splits),
               junctions=len(junctions), pairs={'end-end': n_ee, 'side': n_side, 'through (both pass)': n_cross},
               roads_by_ways=dict(collections.Counter(min(len(r['ways']), 10) for r in recs)),
               named_roads=sum(1 for r in recs if r['name'] or r['ref']))
    OUTDIR.mkdir(parents=True, exist_ok=True)
    json.dump(recs, open(OUTDIR / 'roads.json', 'w'), separators=(',', ':'))
    json.dump(junctions, open(OUTDIR / 'junctions.json', 'w'), separators=(',', ':'))
    np.savez_compressed(OUTDIR / 'nodes.npz', x=nx, z=nz, lat=nlat, lon=nlon)
    for w in ways: w['refs'] = sorted(w['refs'])
    pickle.dump(dict(ways=ways, roads=[[(i, f) for i, f in seq] for seq in roads]), open(OUTDIR / 'ways.pkl', 'wb'))
    json.dump(rep, open(OUTDIR / 'network_report.json', 'w'), indent=1)
    print(json.dumps(rep, indent=1)); print(f'done {time.time() - t0:.1f}s')
    assert not r1_bad and not r2_bad, 'chaining rule violated'


if __name__ == '__main__':
    main()
