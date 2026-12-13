"""Stage 2 (network), part 2: levels. Tag-based guesses only (the scan is read in stage 1).

1. Crossings: every place two driveable ways cross in plan without a shared node. Which is over is decided by the effective
   level L = layer if tagged, else +1 for bridge, -1 for tunnel/covered, else 0. Flags: 'equal' (tags can't decide),
   'contradict' (a tunnel over a non-tunnel, or a bridge under an untagged road), 'implied' (decided by bridge/tunnel defaults
   without an explicit layer on either way).
2. Under: a lower way's length (a) inside a deck's footprint (deck = bridge-tagged, or layer > 0; also railway bridges, which
   hide the street under an elevated line), or (b) inside the over way's footprint around a decided crossing.
   Footprint half width = lanes x 3.5 / 2 + 1.5 m (rail: 3 m per track way). Within 30 m of a node shared with the deck it is
   not counted (ramps leaving the deck).
3. Per way level intervals [s0, s1, cls, vis, cover]: cls ground / deck / under / tunnel; vis seen / hidden
   (hidden = under a deck, or tunnel). Per road 5 m samples in samples.npz.
4. Borough per way: tiger:county where tagged, else the nearest tagged way's (APPROXIMATE five-borough scope; replaced by the
   city's borough boundary when the city vectors land).

Outputs (OUTDIR): levels.pkl, crossings.json, samples.npz, levels_report.json.
"""
import json, os, pickle, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import network  # noqa: E402

OUTDIR = network.OUTDIR
BRIDGE = {'yes', 'movable', 'viaduct', 'partial', 'cantilever', 'trestle', 'aqueduct', 'boardwalk', 'covered'}
TUNNEL = {'yes', 'building_passage', 'passage', 'culvert', 'covered'}
NYC = {'Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island'}


def level_of(tg):
    """(L, explicit, deck, tunnel)"""
    lay = tg.get('layer'); explicit = False
    try: L = int(float(str(lay).split(';')[0])); explicit = True
    except (TypeError, ValueError): L = None
    deck = tg.get('bridge') in BRIDGE
    tun = tg.get('tunnel') in TUNNEL or tg.get('covered') in ('yes', 'partial', 'building_passage')
    if L is None: L = 1 if deck else -1 if tun else 0
    layer_only_deck = (not deck) and (not tun) and L > 0
    return L, explicit, deck or layer_only_deck, tun, layer_only_deck


def halfwidth(w):
    if w['cls'].startswith('rail:'): return 3.0
    return w['lanes'] * 3.5 / 2 + 1.5


def cover_kind(cv):
    """'' (OSM road deck / none), '+rail' (railway bridge or elevated-railroad structure only), '+struct' (vectors only)"""
    if not cv: return ''
    if cv == ['untagged:struct']: return '+untagged'
    if all(t.startswith(('rail:', 'railstruct:')) for t in cv): return '+rail'
    if all(t.startswith(('struct:', 'railstruct:')) for t in cv): return '+struct'
    return ''


def merge_iv(iv):
    iv = sorted(iv); out = []
    for a, b, c in iv:
        if out and a <= out[-1][1] + 0.5: out[-1][1] = max(out[-1][1], b); out[-1][2] |= c
        else: out.append([a, b, set(c)])
    return out


def boro_shapes():
    """[(name, polygon)] of the city's Borough Boundaries (water areas included) via city.py, or None if not fetched yet"""
    try:
        import city
        sh = city.shapes('borough_water')
        return [(p.get('boroname'), g) for g, p in sh] if sh else None
    except Exception as e:  # noqa: BLE001
        print('no city borough layer:', e); return None


def borough(ways, geoms):
    """way['boro'] = borough containing the way's midpoint (city Borough Boundaries incl. water), else 'outside';
    fallback (no city layer): tiger:county, else the nearest tagged way's (approximate). Returns the source used."""
    bs = boro_shapes() if VEC else None
    mids = [g.interpolate(0.5, normalized=True) for g in geoms]
    if bs:
        for w in ways: w['boro'] = 'outside'
        btree = shapely.STRtree([g for _, g in bs])
        qi, qb = btree.query(mids, predicate='within')
        for i, b in zip(qi.tolist(), qb.tolist()): ways[i]['boro'] = bs[b][0]
        return 'city Borough Boundaries (water areas included)'
    tagged = [i for i, w in enumerate(ways) if w['county']]
    ttree = shapely.STRtree([geoms[i] for i in tagged])
    un = [i for i, w in enumerate(ways) if not w['county']]
    for i, k in zip(un, ttree.nearest([geoms[i] for i in un])): ways[i]['boro'] = ways[tagged[k]]['county']
    for i in tagged: ways[i]['boro'] = ways[i]['county']
    return 'APPROXIMATE: tiger:county / nearest tagged way'


VEC = os.environ.get('LEVELS_VECTORS', '1' if (network.OUTDIR.parent / 'VECTORS_READY').exists() else '0') == '1'


def struct_pass(ways, tree, under, t0):
    """city vectors: ground OSM road inside a planimetric transportation structure (2300 road, 2320 elevated railroad;
    shrunk 2 m; not within 30 m of a node shared with an OSM deck) that the OSM tags did not already put under something.
    Road structure: CSCL raised there, or no OSM deck in that structure at all -> an untagged deck (seen); else under it
    (hidden, cover 'struct:<fid>'). Elevated-railroad structure -> under it (cover 'railstruct:<fid>').
    Adds to `under`; returns {wi: [(s0, s1)]} untagged deck stretches."""
    import city
    from crosscheck import cscl_class, DRIVE_RW
    ts = [(g.buffer(0), p) for g, p in city.shapes('transport_struct') if p['feat_code'] in ('2300', '2320')]
    cs = [(g, p) for g, p in city.shapes('cscl') if p.get('rw_type') in DRIVE_RW and g.geom_type == 'LineString']
    cg = [g for g, _ in cs]; ccls = [cscl_class(p['from_level_code'], p['to_level_code']) for _, p in cs]
    ctree = shapely.STRtree(cg)
    decks = [i for i, w in enumerate(ways) if w['deck']]
    dtree = shapely.STRtree([ways[i]['geom'] for i in decks])
    deck_nodes = set(k for i in decks for k in ways[i]['keys'])
    extra = collections.defaultdict(list); n_under = n_deck = 0; km_u = km_d = 0.0
    shrunk = [g.buffer(-2) for g, _ in ts]
    qa, qb = tree.query(shrunk, predicate='intersects')
    for k, ci in zip(qa.tolist(), qb.tolist()):
        c = ways[ci]
        if c['deck'] or c['tunnel'] or shrunk[k].is_empty: continue
        g, p = ts[k]; rail = p['feat_code'] == '2320'
        part = c['geom'].intersection(shrunk[k])
        near_deck = [Point(x, z) for x, z, key in zip(c['x'], c['z'], c['keys']) if key in deck_nodes]
        if near_deck: part = part.difference(unary_union([q.buffer(30) for q in near_deck]))
        has_deck = len(dtree.query(g, predicate='intersects')) > 0
        for seg in getattr(part, 'geoms', [part]):
            if seg.geom_type != 'LineString' or seg.length < 8: continue
            s0, s1 = sorted((c['geom'].project(Point(seg.coords[0])), c['geom'].project(Point(seg.coords[-1]))))
            if any(a <= (s0 + s1) / 2 <= b for a, b, _ in under.get(ci, [])): continue   # already under an OSM cover
            if rail:
                under[ci].append((s0, s1, {f'railstruct:{p["source_id"]}'})); n_under += 1; km_u += s1 - s0; continue
            mid = seg.interpolate(0.5, normalized=True); cand = ctree.query(mid, predicate='dwithin', distance=12.0)
            d = np.asarray(seg.coords[-1]) - np.asarray(seg.coords[0]); d = d / max(np.hypot(*d), 1e-6)
            def aligned(j):
                cc = np.asarray(cg[j].coords); v = cc[-1] - cc[0]; return abs(float(v @ d) / max(np.hypot(*v), 1e-6)) > 0.9
            cand = [j for j in cand if aligned(j)]
            raised = bool(cand) and ccls[min(cand, key=lambda j: cg[j].distance(mid))] == 'raised'
            if raised or not has_deck: extra[ci].append((s0, s1)); n_deck += 1; km_d += s1 - s0
            else: under[ci].append((s0, s1, {f'struct:{p["source_id"]}'})); n_under += 1; km_u += s1 - s0
    print(f'vectors pass: {n_under} stretches under structures ({km_u / 1000:.1f} km), {n_deck} untagged decks ({km_d / 1000:.1f} km) {time.time() - t0:.1f}s')
    return extra


def main():
    t0 = time.time()
    P = pickle.load(open(OUTDIR / 'ways.pkl', 'rb')); ways = P['ways']; roads = P['roads']
    rails = [r for r in network.load(rail=True) if r['tags'].get('bridge') in BRIDGE]
    # railway=subway + bridge (elevated lines), Overpass 2026-12-13: not in ways.json; + the new area's (osm_ext.py), by way id
    have = {r['id'] for r in rails}
    rails += [r for r in network.load('sub', rail=True) if r['tags'].get('bridge') in BRIDGE and r['id'] not in have]
    W = len(ways)
    for w in ways + rails:
        w['L'], w['Lx'], w['deck'], w['tunnel'], w['layer_only'] = level_of(w['tags'])
        w['geom'] = LineString(np.c_[w['x'], w['z']]); w['len'] = w['geom'].length
    for w in rails: w['L'] = w['L'] if w['Lx'] else 1; w['deck'] = True
    geoms = [w['geom'] for w in ways]
    tree = shapely.STRtree(geoms)
    print(f'load {time.time() - t0:.1f}s, {len(rails)} railway bridge ways')

    boro_src = borough(ways, geoms)
    print(f'borough ({boro_src}) {time.time() - t0:.1f}s')

    # 1. crossings
    pa, pb = tree.query(geoms, predicate='intersects')
    m = pa < pb; pa, pb = pa[m], pb[m]
    crossings = []
    for i, j in zip(pa.tolist(), pb.tolist()):
        a, b = ways[i], ways[j]
        g = a['geom'].intersection(b['geom'])
        pts = [g] if g.geom_type == 'Point' else [q for q in getattr(g, 'geoms', []) if q.geom_type == 'Point']
        if g.geom_type in ('LineString', 'MultiLineString', 'GeometryCollection') and not pts: pts = []
        if not pts: continue
        shared = set(map(tuple, np.round(np.c_[a['x'], a['z']], 3))) & set(map(tuple, np.round(np.c_[b['x'], b['z']], 3)))
        for q in pts:
            if (round(q.x, 3), round(q.y, 3)) in shared: continue
            # near a shared node (rounding): skip
            if shared and min(abs(q.x - s[0]) + abs(q.y - s[1]) for s in shared) < 0.05: continue
            La, Lb = a['L'], b['L']
            if La == Lb:
                over = None
                if a['deck'] and b['deck']: why = 'equal: both deck, same level'
                elif a['tunnel'] and b['tunnel']: why = 'equal: both tunnel, same level'
                elif La == 0 and not (a['deck'] or b['deck'] or a['tunnel'] or b['tunnel']): why = 'equal: both ground (unmapped junction or untagged separation)'
                else: why = 'equal: tags contradict (e.g. bridge vs layer)'
                flag = 'equal'
            else:
                hi, lo = (i, j) if La > Lb else (j, i)
                over = ways[hi]['id']; H, Lw = ways[hi], ways[lo]
                if H['tunnel'] and not Lw['tunnel']: flag, why = 'contradict', 'tunnel-tagged way is over a non-tunnel'
                elif Lw['deck'] and not H['deck'] and not Lw['layer_only']: flag, why = 'contradict', 'bridge-tagged way is under an untagged road'
                elif not a['Lx'] and not b['Lx']: flag, why = 'implied', 'decided by bridge/tunnel tag defaults'
                else: flag, why = 'ok', 'layer'
            crossings.append(dict(a=a['id'], b=b['id'], ia=i, ib=j, x=round(q.x, 2), z=round(q.y, 2), over=over,
                                  La=La, Lb=Lb, flag=flag, why=why))
    print(f'crossings {len(crossings)} {time.time() - t0:.1f}s', collections.Counter(c['flag'] for c in crossings))

    # 2. under intervals per way: {wi: [(s0, s1, {cover ids})]}
    under = collections.defaultdict(list); pair_len = collections.defaultdict(float)
    key = lambda w: set(map(tuple, np.round(np.c_[w['x'], w['z']], 3)))

    def add_under(ci, cover, poly, rail=False):
        c = ways[ci]; part = c['geom'].intersection(poly)
        if part.is_empty: return
        sh = key(c) & key(cover)
        if sh: part = part.difference(unary_union([Point(s).buffer(30) for s in sh]))
        for seg in getattr(part, 'geoms', [part]):
            if seg.geom_type != 'LineString' or seg.length < 0.5: continue
            s0, s1 = sorted((c['geom'].project(Point(seg.coords[0])), c['geom'].project(Point(seg.coords[-1]))))
            if s1 - s0 < 0.5: continue
            tag = ('rail:' if rail else '') + str(cover['id'])
            under[ci].append((s0, s1, {tag})); pair_len[(ci, tag)] += s1 - s0

    decks = [(w, False) for w in ways if w['deck']] + [(w, True) for w in rails]
    polys = [w['geom'].buffer(halfwidth(w), cap_style='flat') for w, _ in decks]
    qa, qb = tree.query(polys, predicate='intersects')
    for k, ci in zip(qa.tolist(), qb.tolist()):
        d, rail = decks[k]; c = ways[ci]
        if c is d or c['L'] >= d['L']: continue
        add_under(ci, d, polys[k], rail)
    # crossings decided where the over way is not a deck (e.g. a street over a layer=-1 cut): local footprint
    for cr in crossings:
        if cr['over'] is None: continue
        hi, lo = (cr['ia'], cr['ib']) if cr['over'] == cr['a'] else (cr['ib'], cr['ia'])
        H = ways[hi]
        if H['deck'] or ways[lo]['tunnel']: continue
        s = H['geom'].project(Point(cr['x'], cr['z']))
        loc = shapely.ops.substring(H['geom'], max(0, s - 40), min(H['len'], s + 40))
        add_under(lo, H, loc.buffer(halfwidth(H), cap_style='flat'))
    print(f'under {time.time() - t0:.1f}s')
    deck_extra = struct_pass(ways, tree, under, t0) if VEC else {}

    # 3. level intervals per way
    tot = collections.defaultdict(float); tot_b = collections.defaultdict(float)
    for i, w in enumerate(ways):
        L = w['len']; base = 'tunnel' if w['tunnel'] else 'deck' if w['deck'] else 'ground'
        ivs = []
        if base == 'tunnel': ivs = [[0, L, 'tunnel', 'hidden', []]]
        else:
            # paint: base, then untagged decks found by the vectors (ground ways only), then under on top
            cuts = sorted({0.0, L} | {max(0, min(L, v)) for a, b, _ in under.get(i, []) for v in (a, b)}
                          | {max(0, min(L, v)) for a, b in deck_extra.get(i, []) for v in (a, b)})
            for a, b in zip(cuts[:-1], cuts[1:]):
                if b - a < 0.05: continue
                m = (a + b) / 2
                cov = set().union(*[c for a2, b2, c in under.get(i, []) if a2 <= m <= b2]) if under.get(i) else set()
                if cov: iv = [a, b, 'under', 'hidden', sorted(cov)]
                elif base == 'ground' and any(a2 <= m <= b2 for a2, b2 in deck_extra.get(i, [])): iv = [a, b, 'deck', 'seen', ['untagged:struct']]
                else: iv = [a, b, base, 'seen', []]
                if ivs and ivs[-1][2:] == iv[2:]: ivs[-1][1] = b
                else: ivs.append(iv)
        w['levels'] = [[round(a, 1), round(b, 1), c, v, cv] for a, b, c, v, cv in ivs if b - a > 0.05]
        for a, b, c, v, cv in w['levels']:
            k = c + '+' + v + cover_kind(cv)
            tot[k] += b - a; tot_b[(w['boro'], k)] += b - a

    # road samples (5 m)
    rid, ss, xs, zs, cl, vi = [], [], [], [], [], []
    CL = {'ground': 0, 'deck': 1, 'under': 2, 'tunnel': 3}
    for r, seq in enumerate(roads):
        off = 0.0
        for i, fwd in seq:
            w = ways[i]; L = w['len']; n = max(2, int(L / 5) + 1); s = np.linspace(0, L, n)
            if (r, i) and off > 0: s = s[1:]
            c = np.zeros(len(s), int); v = np.zeros(len(s), int)
            for a, b, cc, vv, _ in w['levels']:
                mk = (s >= a) & (s <= b); c[mk] = CL[cc]; v[mk] = int(vv == 'hidden')
            pts = shapely.line_interpolate_point(w['geom'], s)
            px, pz = shapely.get_x(pts), shapely.get_y(pts)
            if not fwd: s, c, v, px, pz = L - s[::-1], c[::-1], v[::-1], px[::-1], pz[::-1]
            rid.append(np.full(len(s), r)); ss.append(s + off); xs.append(px); zs.append(pz); cl.append(c); vi.append(v)
            off += L
    np.savez_compressed(OUTDIR / 'samples.npz', road=np.concatenate(rid).astype(np.int32), s=np.concatenate(ss).astype(np.float32),
                        x=np.concatenate(xs).astype(np.float32), z=np.concatenate(zs).astype(np.float32),
                        cls=np.concatenate(cl).astype(np.int8), hidden=np.concatenate(vi).astype(np.int8),
                        cls_names=np.array(list(CL)))
    for w in ways: del w['geom']
    for w in rails: del w['geom']
    pickle.dump(dict(ways=ways, roads=roads, rails=rails, crossings=crossings, pair_len=dict(pair_len)), open(OUTDIR / 'levels.pkl', 'wb'))
    json.dump([{k: v for k, v in c.items() if k not in ('ia', 'ib')} for c in crossings], open(OUTDIR / 'crossings.json', 'w'), separators=(',', ':'))
    nyc = lambda b: b in NYC
    rep = dict(note='tag-based guesses (levels, visibility)', borough_source=boro_src,
               km_all={k: round(v / 1000, 2) for k, v in sorted(tot.items())},
               km_nyc={k: round(sum(v for (b, kk), v in tot_b.items() if nyc(b) and kk == k) / 1000, 2) for k in sorted(tot)},
               km_by_boro={b: {k: round(v / 1000, 2) for (bb, k), v in sorted(tot_b.items()) if bb == b} for b in sorted({b for b, _ in tot_b}, key=str)},
               crossings=dict(collections.Counter(c['flag'] for c in crossings)),
               crossings_nyc=dict(collections.Counter(c['flag'] for c in crossings if nyc(ways[c['ia']]['boro']))),
               crossings_why=dict(collections.Counter(c['why'] for c in crossings)),
               layer_only_decks=sum(w['layer_only'] for w in ways), rail_bridge_ways=len(rails))
    json.dump(rep, open(OUTDIR / 'levels_report.json', 'w'), indent=1)
    print(json.dumps(rep, indent=1)); print(f'done {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
