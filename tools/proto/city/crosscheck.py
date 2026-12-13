"""Stage 2 cross-checks of the tag-based levels against the city vectors (needs VECTORS_READY):

1. CSCL node levels (from/to_level_code; 13 = ground, above 13 = raised, below = sunk) vs the OSM level class of each road sample
   (every 25 m of the five-borough samples): nearest CSCL centreline within 12 m whose direction agrees (|cos| > 0.9).
2. Crossings: for each OSM crossing, is the way tagged over also the one CSCL puts higher?
3. Planimetric transportation structures (feat_code 2300 = road structures, 2320 = elevated railroad, by their overlap with
   OSM bridges / railway bridges): OSM deck km inside them, OSM hidden km inside them, and structures with no OSM deck at all.

Output: OUTDIR/crosscheck.json. Run after levels.py.
"""
import json, pickle, sys, time, collections
from pathlib import Path
import numpy as np
import shapely, shapely.ops
from shapely.geometry import LineString

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import network, city  # noqa: E402

OUTDIR = network.OUTDIR
NYC = {'Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island'}
DRIVE_RW = {'1', '2', '3', '4', '9'}   # CSCL rw_type: street, highway, bridge, tunnel, ramp


def cscl_class(f, t):
    try: f, t = int(f), int(t)
    except (TypeError, ValueError): return 'unknown'
    if f == 99 or t == 99: return 'unknown'
    if f > 13 and t > 13: return 'raised'
    if f < 13 and t < 13: return 'sunk'
    if f == 13 and t == 13: return 'ground'
    return 'ramp'


def main():
    t0 = time.time()
    P = pickle.load(open(OUTDIR / 'levels.pkl', 'rb')); ways, crossings = P['ways'], P['crossings']
    cs = [(g, p) for g, p in city.shapes('cscl') if p.get('rw_type') in DRIVE_RW and g.geom_type == 'LineString']
    cg = [g for g, _ in cs]; ccls = np.array([cscl_class(p['from_level_code'], p['to_level_code']) for _, p in cs])
    clev = np.array([max(int(p['from_level_code'] or 13), int(p['to_level_code'] or 13)) if ccls[k] != 'unknown' else 13 for k, (_, p) in enumerate(cs)])
    cdir = np.array([(lambda c: (c[-1] - c[0]) / max(np.hypot(*(c[-1] - c[0])), 1e-6))(np.asarray(g.coords)) for g in cg])
    ctree = shapely.STRtree(cg)
    print(f'cscl {len(cs)} driveable segments {time.time() - t0:.1f}s', collections.Counter(ccls.tolist()))

    # 1. samples every 25 m of NYC ways, with their level class
    px, pz, pc, pd, pw = [], [], [], [], []
    for i, w in enumerate(ways):
        if w['boro'] not in NYC: continue
        g = LineString(np.c_[w['x'], w['z']]); L = g.length
        s = np.arange(12.5, L, 25.0) if L > 25 else np.array([L / 2])
        a = shapely.line_interpolate_point(g, np.maximum(s - 2, 0)); b = shapely.line_interpolate_point(g, np.minimum(s + 2, L))
        m = shapely.line_interpolate_point(g, s)
        d = np.c_[shapely.get_x(b) - shapely.get_x(a), shapely.get_y(b) - shapely.get_y(a)]; d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
        cl = np.array(['ground'] * len(s), dtype=object)
        for a0, b0, c, v, cv in w['levels']:
            cl[(s >= a0) & (s <= b0)] = c
        px.append(shapely.get_x(m)); pz.append(shapely.get_y(m)); pc.append(cl); pd.append(d); pw.append(np.full(len(s), i))
    px, pz, pc, pd, pw = map(np.concatenate, (px, pz, pc, pd, pw))
    pts = shapely.points(px, pz)
    qi, qc = ctree.query(pts, predicate='dwithin', distance=12.0)
    dist = shapely.distance(pts[qi], np.array(cg, dtype=object)[qc])
    al = np.abs((pd[qi] * cdir[qc]).sum(1))
    ok = al > 0.9
    qi, qc, dist = qi[ok], qc[ok], dist[ok]
    best = {}
    for a, c, d in zip(qi.tolist(), qc.tolist(), dist.tolist()):
        if a not in best or d < best[a][1]: best[a] = (c, d)
    conf = collections.Counter()
    for a in range(len(px)):
        conf[(pc[a], ccls[best[a][0]] if a in best else 'no match')] += 25
    osm_classes = ['ground', 'deck', 'under', 'tunnel']; c_classes = ['ground', 'raised', 'sunk', 'ramp', 'unknown', 'no match']
    table = {o: {c: round(conf[(o, c)] / 1000, 1) for c in c_classes} for o in osm_classes}
    agree = {'deck~raised': conf[('deck', 'raised')], 'tunnel~sunk': conf[('tunnel', 'sunk')], 'ground~ground': conf[('ground', 'ground')], 'under~ground': conf[('under', 'ground')]}
    print(f'samples {len(px)} matched {len(best)} {time.time() - t0:.1f}s')

    def share(o, cset):
        tot = sum(conf[(o, c)] for c in c_classes if c not in ('no match', 'unknown', 'ramp'))
        return round(100 * sum(conf[(o, c)] for c in cset) / tot, 1) if tot else None
    summary = {'deck samples that CSCL calls raised (of matched, excl. ramps)': share('deck', ['raised']),
               'tunnel samples that CSCL calls sunk': share('tunnel', ['sunk']),
               'under samples that CSCL calls ground': share('under', ['ground']),
               'ground samples that CSCL calls ground': share('ground', ['ground']),
               'ground samples that CSCL calls raised (untagged deck?)': share('ground', ['raised']),
               'ground samples that CSCL calls sunk (untagged cut / tunnel?)': share('ground', ['sunk'])}

    # 2. crossings: which is higher by CSCL
    wid2i = {w['id']: i for i, w in enumerate(ways)}
    cr_res = collections.Counter(); cr_examples = collections.defaultdict(list)
    for cr in crossings:
        if cr['over'] is None or ways[cr['ia']]['boro'] not in NYC: continue
        q = shapely.points(cr['x'], cr['z']); lv = {}
        for wi in (cr['ia'], cr['ib']):
            w = ways[wi]; g = LineString(np.c_[w['x'], w['z']]); s = g.project(q)
            a, b = g.interpolate(max(s - 3, 0)), g.interpolate(min(s + 3, g.length))
            d = np.array([b.x - a.x, b.y - a.y]); d /= max(np.hypot(*d), 1e-6)
            cand = ctree.query(q, predicate='dwithin', distance=15.0)
            cand = [c for c in cand if abs(float(cdir[c] @ d)) > 0.85]
            if cand: lv[wi] = clev[min(cand, key=lambda c: cg[c].distance(q))]
        if len(lv) < 2: cr_res['no CSCL match'] += 1; continue
        hi = wid2i[cr['over']]; lo = cr['ib'] if hi == cr['ia'] else cr['ia']
        if lv[hi] > lv[lo]: cr_res['agree'] += 1
        elif lv[hi] == lv[lo]: cr_res['CSCL same level'] += 1; cr_examples['same'].append((cr['a'], cr['b']))
        else: cr_res['CSCL says the other is over'] += 1; cr_examples['other'].append((cr['a'], cr['b']))
    print(f'crossings {time.time() - t0:.1f}s', cr_res)

    # 3. transportation structures
    ts = [(g.buffer(0), p) for g, p in city.shapes('transport_struct')]
    road_ts = [g for g, p in ts if p['feat_code'] == '2300']; rail_ts = [g for g, p in ts if p['feat_code'] == '2320']
    U_road = shapely.union_all(road_ts).buffer(3); U_rail = shapely.union_all(rail_ts).buffer(3)
    shapely.prepare(U_road); shapely.prepare(U_rail)
    km = collections.Counter()
    deck_lines = []
    for w in ways:
        if w['boro'] not in NYC: continue
        g = LineString(np.c_[w['x'], w['z']])
        for a, b, c, v, cv in w['levels']:
            seg = shapely.ops.substring(g, a, b)
            if c == 'deck': deck_lines.append(seg)
            km[c + ' total'] += seg.length
            if U_road.intersects(seg): km[c + ' in road structures'] += seg.intersection(U_road).length
            if U_rail.intersects(seg): km[c + ' in rail structures'] += seg.intersection(U_rail).length
    km = {k: round(v / 1000, 2) for k, v in sorted(km.items())}
    dtree = shapely.STRtree(deck_lines)
    no_deck = [g for g in road_ts if not len(dtree.query(g, predicate='intersects'))]
    rep = dict(cscl_segments=len(cs), samples=int(len(px)), samples_matched=len(best),
               osm_vs_cscl_km=table, summary_pct=summary, crossings_vs_cscl=dict(cr_res),
               crossing_disagreements=dict(other=cr_examples['other'][:20], same=cr_examples['same'][:20]),
               struct_km=km, road_structures=len(road_ts), road_structures_without_osm_deck=len(no_deck),
               road_structures_without_osm_deck_area_m2=round(sum(g.area for g in no_deck)),
               road_structures_without_osm_deck_examples=[[round(v) for v in g.centroid.coords[0]] for g in sorted(no_deck, key=lambda g: -g.area)[:15]],
               seconds=round(time.time() - t0, 1))
    json.dump(rep, open(OUTDIR / 'crosscheck.json', 'w'), indent=1)
    print(json.dumps(rep, indent=1))


if __name__ == '__main__':
    main()
