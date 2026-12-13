"""The rebuild's scope: the five boroughs inside today's baked area (owner, 2026-12-13: no extension).

Today's baked area = the layout extent of the baked NYC map, read from git origin/main (local assets in this worktree were changed
by experiments): assets/real/nyc/layout/index.json. The layout bake (tools/bake/layout.mjs, extentOf) takes every 500 m chunk
the World's road and rail network passes through plus the World's 33 km core, closes notches and fills holes. The extent is the
union of three lists in index.json:
  chunks    chunks with a baked layout file (runs, junctions, areas: the detailed roads and ground)
  ground    chunks in the extent with no roads; rows are [iz, ix0, ix1] (layout.mjs, format.js), meshed at run time
  fallback  chunks that failed a bake check and keep today's live roads (roads.js) inside the extent
Chunk (ix, iz) covers x in [500 ix, 500 (ix + 1)), z likewise (src/layout/format.js CHUNK = 500).
For reference it also reports the `hi` square of meta.json (the fine height grid and the OSM query box) and the OSM cache extent.

Scope = city.scope() (Borough Boundaries with water) intersected with the extent.
Hand-over points: every census road (network roads, five boroughs and New Jersey / Nassau / Westchester) whose samples cross the
scope's edge; each stores its height, width and lane count at the edge, with the source of each value. The edge is either the
baked area's outer edge or the city line (where the five boroughs meet a neighbour inside the baked area).

Output: queue/scope.json (game-frame rings for the map), queue/scope_report.json + scope_report.txt, queue/handover.json.
Run: <venv python> -I scope_baked.py
"""
import json, pickle, subprocess, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import box, LineString, mapping

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402
from common import game2ll, ll2game  # noqa: E402

REPO = HERE.parents[2]
NET = city.ROOT / 'network'; OBS = city.ROOT / 'observed'; OUT = city.ROOT / 'queue'
NYC = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']
CH = 500.0
OSM = Path.home() / '.cache/skywright-real/nyc/osm/ways.json'


def git_json(path):
    return json.loads(subprocess.run(['git', '-C', str(REPO), 'show', f'origin/main:{path}'], capture_output=True, check=True).stdout)


def extent_chunks():
    idx = git_json('assets/real/nyc/layout/index.json')
    files = {(c['ix'], c['iz']) for c in idx['chunks']}
    ground = {(ix, iz) for iz, a, b in idx['ground'] for ix in range(a, b + 1)}
    fb = {(c['ix'], c['iz']) for c in idx['fallback']}
    return idx, files, ground, fb


def rings(g):
    """game-frame rings (flat lists, 1 m) of a (multi)polygon, for the map"""
    out = []
    for p in getattr(g, 'geoms', [g]):
        if p.is_empty or p.geom_type != 'Polygon': continue
        for r in [p.exterior, *p.interiors]:
            c = np.asarray(r.coords); out.append([int(round(v)) for v in c.ravel()])
    return out


def main():
    t0 = time.time(); OUT.mkdir(exist_ok=True)
    idx, files, ground, fb = extent_chunks()
    allc = files | ground | fb
    assert not (files & ground) and not (files & fb) and not (ground & fb)
    ext = shapely.union_all([box(ix * CH, iz * CH, (ix + 1) * CH, (iz + 1) * CH) for ix, iz in allc]).buffer(0)
    roads_area = shapely.union_all([box(ix * CH, iz * CH, (ix + 1) * CH, (iz + 1) * CH) for ix, iz in files | fb]).buffer(0)
    meta = git_json('assets/real/nyc/meta.json'); H = meta['hi']
    hi = box(H['x0'], H['z0'], H['x0'] + H['size'], H['z0'] + H['size'])
    # OSM cache extent (lat/lon box) in the game frame
    d = json.load(open(OSM)); la, lo = [], []
    for e in d['elements']:
        for q in (e.get('geometry') or [])[::3]: la.append(q['lat']); lo.append(q['lon'])
    ob = dict(lat_min=min(la), lat_max=max(la), lon_min=min(lo), lon_max=max(lo))
    bx, bz = ll2game([ob['lon_min'], ob['lon_max'], ob['lon_max'], ob['lon_min']], [ob['lat_min'], ob['lat_min'], ob['lat_max'], ob['lat_max']])
    osm_box = shapely.Polygon(np.c_[bx, bz])
    city_w = city.scope(True); city_l = city.scope(False)
    scope = city_w.intersection(ext).buffer(0)
    boros = {p['boroname']: g for g, p in city.shapes('borough_water')}
    boros_l = {p['boroname']: g for g, p in city.shapes('borough')}
    print(f'extent {len(allc)} chunks ({len(files)} files, {len(ground)} ground, {len(fb)} fallback) {time.time() - t0:.1f}s', flush=True)

    # ---- what falls outside, by borough
    from crosscheck import DRIVE_RW
    cs = [(g, p) for g, p in city.shapes('cscl') if p.get('rw_type') in DRIVE_RW]
    S = np.load(NET / 'samples.npz'); O = np.load(OBS / 'observed.npz')
    P = pickle.load(open(NET / 'levels.pkl', 'rb')); ways, roads = P['ways'], P['roads']
    sx, sz = S['x'].astype(np.float64), S['z'].astype(np.float64); wl = O['wlen']; wi = O['wi']
    boro_s = np.array([w['boro'] for w in ways], object)[wi]
    in_ext = shapely.contains_xy(ext, sx, sz); in_hi = shapely.contains_xy(hi, sx, sz)
    in_city = shapely.contains_xy(city_w, sx, sz)
    bpoly = np.full(len(sx), '', object)   # borough by position (a way's own borough label is its majority)
    for nm, g in boros.items():
        shapely.prepare(g); m = in_city & (bpoly == ''); ii = np.flatnonzero(m); bpoly[ii[shapely.contains_xy(g, sx[ii], sz[ii])]] = nm
    insc = in_ext & in_city
    np.save(OUT / 'sample_in_scope.npy', insc)
    per = {}
    for nm in NYC:
        gw, gl = boros[nm], boros_l[nm]
        la_in = gl.intersection(ext).area / 1e6; la_all = gl.area / 1e6
        la_hi = gl.intersection(ext).intersection(hi).area / 1e6
        m = boro_s == nm
        per[nm] = dict(land_km2=round(la_all, 1), land_in_baked_km2=round(la_in, 1), land_outside_km2=round(la_all - la_in, 1),
                       land_in_baked_and_hi_km2=round(la_hi, 1),
                       census_road_km=round(float(wl[m].sum()) / 1000, 1), census_road_km_outside=round(float(wl[m & ~in_ext].sum()) / 1000, 1),
                       census_road_km_in_baked_outside_hi=round(float(wl[m & in_ext & ~in_hi].sum()) / 1000, 1))
    # CSCL km outside the extent by borough (CSCL boroughcode 1 Manhattan 2 Bronx 3 Brooklyn 4 Queens 5 Staten Island)
    BC = {'1': 'Manhattan', '2': 'Bronx', '3': 'Brooklyn', '4': 'Queens', '5': 'Staten Island'}
    ck = collections.defaultdict(lambda: [0.0, 0.0])
    for g, p in cs:
        nm = BC.get(str(p.get('boroughcode')));
        if not nm: continue
        ck[nm][0] += g.length; ck[nm][1] += g.difference(ext).length
    for nm in NYC: per[nm]['cscl_km'] = round(ck[nm][0] / 1000, 1); per[nm]['cscl_km_outside'] = round(ck[nm][1] / 1000, 1)
    print(f'per borough {time.time() - t0:.1f}s', flush=True)

    # ---- hand-over crossings: consecutive samples of one road, one in scope and one out
    road = S['road']; same = road[1:] == road[:-1]
    flip = np.flatnonzero(same & (insc[1:] != insc[:-1]))
    ext_edge = ext.boundary; city_edge = city_w.boundary
    hgt, src, v = O['h'], O['src'], O['verdict']; dem = O['dem']
    SRC = ['none', 'scan ground (centre)', 'scan ground (band)', 'DEM', 'scan deck (centre)', 'scan deck (band)']
    cg = [g for g, _ in cs if g.geom_type == 'LineString']; cp = [p for g, p in cs if g.geom_type == 'LineString']
    ctree = shapely.STRtree(cg)
    H = []
    for i in flip:
        j = i if insc[i] else i + 1     # the in-scope sample at the edge
        k = i + 1 if j == i else i
        seg = LineString([(sx[i], sz[i]), (sx[i + 1], sz[i + 1])])
        pe = seg.intersection(ext_edge); pc = seg.intersection(city_edge)
        de = ext_edge.distance(shapely.Point(sx[j], sz[j])); dc = city_edge.distance(shapely.Point(sx[j], sz[j]))
        edge = 'baked-area edge' if (not pe.is_empty and (pc.is_empty or de <= dc)) else 'city line'
        w = ways[wi[j]]
        hh = float(hgt[j]) if np.isfinite(hgt[j]) else (float(dem[j]) if np.isfinite(dem[j]) else None)
        hs = SRC[src[j]] if np.isfinite(hgt[j]) else ('DEM' if np.isfinite(dem[j]) else 'none (not seen, no DEM)')
        lanes = w['lanes']; ls = 'OSM lanes tag' if w['tags'].get('lanes') else 'rule (OSM class default)'
        width = round(2 * (lanes * 3.5 / 2 + 1.5), 1); ws = 'rule (lanes x 3.5 m + 3 m)'
        # CSCL: nearest near-parallel driveable segment within 15 m (NYC side only)
        q = shapely.Point(sx[j], sz[j]); dv = np.array([sx[i + 1] - sx[i], sz[i + 1] - sz[i]]); dv /= max(np.hypot(*dv), 1e-6)
        best = None
        for c in ctree.query(q, predicate='dwithin', distance=15.0):
            cc = np.asarray(cg[c].coords); t = cc[-1] - cc[0]; t /= max(np.hypot(*t), 1e-6)
            if abs(float(t @ dv)) < 0.8: continue
            dd = cg[c].distance(q)
            if best is None or dd < best[0]: best = (dd, c)
        cscl = None
        if best:
            p = cp[best[1]]
            try: sw = float(p.get('streetwidth') or 0) * 0.3048
            except ValueError: sw = 0
            try: tl = int(float(p.get('number_travel_lanes') or 0))
            except ValueError: tl = 0
            cscl = dict(physicalid=p.get('physicalid'), streetwidth_m=round(sw, 1) if sw else None, travel_lanes=tl or None, dist_m=round(best[0], 1))
            if sw: width, ws = round(sw, 1), 'CSCL streetwidth'
            if tl and not w['tags'].get('lanes'): lanes, ls = tl, 'CSCL number_travel_lanes'
        lon, lat = game2ll(sx[j], sz[j])
        H.append(dict(id=len(H), edge=edge, road=int(road[j]), way=w['id'], name=w['name'], cls=w['cls'], boro_in=bpoly[j], boro_out=bpoly[k] or 'outside NYC',
                      x=round(float(sx[j]), 1), z=round(float(sz[j]), 1), lat=round(float(lat), 6), lon=round(float(lon), 6),
                      level=['ground', 'deck', 'under', 'tunnel'][S['cls'][j]], verdict=['no-data', 'seen-ground', 'seen-deck', 'hidden'][v[j]],
                      height_m=None if hh is None else round(hh, 2), height_src=hs, width_m=width, width_src=ws, lanes=lanes, lanes_src=ls,
                      oneway=bool(w['oneway']), dir=[round(float(dv[0]), 3), round(float(dv[1]), 3)], cscl=cscl, in_hi=bool(in_hi[j])))
    print(f'hand-over {len(H)} {time.time() - t0:.1f}s', flush=True)
    json.dump(H, open(OUT / 'handover.json', 'w'), indent=0)
    hc = collections.Counter((h['edge'], h['boro_in']) for h in H)
    hs_c = collections.Counter(h['height_src'] for h in H)
    # ---- map file
    outside_city = city_w.difference(ext)
    json.dump(dict(scope=rings(scope), extent=rings(ext), hi=rings(hi), osm_box=rings(osm_box), outside=rings(outside_city.simplify(5)),
                   handover=[[h['x'], h['z'], h['id'], 0 if h['edge'] == 'baked-area edge' else 1] for h in H]),
              open(OUT / 'scope.json', 'w'), separators=(',', ':'))
    rep = dict(definition='five boroughs (NYC Borough Boundaries, water included) intersected with the layout extent of the baked NYC map (origin/main assets/real/nyc/layout/index.json: chunks + ground + fallback, 500 m chunks)',
               extent=dict(chunks=len(allc), file_chunks=len(files), ground_chunks=len(ground), fallback_chunks=len(fb), km2=round(ext.area / 1e6, 1),
                           chunk_ix=[min(c[0] for c in allc), max(c[0] for c in allc)], chunk_iz=[min(c[1] for c in allc), max(c[1] for c in allc)]),
               hi_square=dict(meta['hi'], km2=round(hi.area / 1e6, 1)), osm_cache_box=ob,
               city_land_km2=round(city_l.area / 1e6, 1), city_land_in_scope_km2=round(city_l.intersection(ext).area / 1e6, 1),
               city_land_in_scope_and_hi_km2=round(city_l.intersection(ext).intersection(hi).area / 1e6, 1),
               scope_km2_with_water=round(scope.area / 1e6, 1), per_borough=per,
               census_road_km_in_scope=round(float(wl[insc].sum()) / 1000, 1),
               census_road_km_in_scope_outside_hi=round(float(wl[insc & ~in_hi].sum()) / 1000, 1),
               handover=dict(n=len(H), by_edge_borough={f'{a} | {b}': n for (a, b), n in sorted(hc.items())}, height_src=dict(hs_c),
                             with_cscl=sum(1 for h in H if h['cscl']), lanes_from_tag=sum(1 for h in H if h['lanes_src'] == 'OSM lanes tag')),
               seconds=round(time.time() - t0, 1))
    json.dump(rep, open(OUT / 'scope_report.json', 'w'), indent=1)
    L = ['Scope: ' + rep['definition'], '',
         f"baked extent: {rep['extent']['chunks']} chunks ({len(files)} with a layout file, {len(ground)} ground-only, {len(fb)} fallback), {rep['extent']['km2']} km2",
         f"hi square (fine ground, OSM query box): {rep['hi_square']['km2']} km2; OSM cache: lat {ob['lat_min']:.4f}..{ob['lat_max']:.4f}",
         f"city land {rep['city_land_km2']} km2, in scope {rep['city_land_in_scope_km2']} km2 (of which inside hi {rep['city_land_in_scope_and_hi_km2']})",
         f"census road km in scope {rep['census_road_km_in_scope']} (outside hi {rep['census_road_km_in_scope_outside_hi']})", '',
         f"{'borough':15s} {'land km2':>9s} {'in':>7s} {'out':>7s} {'in&hi':>7s} | {'CSCL km':>8s} {'out':>7s} | {'census km':>9s} {'out':>7s} {'in,!hi':>7s}"]
    for nm, r in per.items():
        L.append(f"{nm:15s} {r['land_km2']:9.1f} {r['land_in_baked_km2']:7.1f} {r['land_outside_km2']:7.1f} {r['land_in_baked_and_hi_km2']:7.1f} | {r['cscl_km']:8.1f} {r['cscl_km_outside']:7.1f} | "
                 f"{r['census_road_km']:9.1f} {r['census_road_km_outside']:7.1f} {r['census_road_km_in_baked_outside_hi']:7.1f}")
    L += ['', f"hand-over crossings: {len(H)}"] + [f'  {k}: {n}' for k, n in rep['handover']['by_edge_borough'].items()] + \
         [f"  height source: {dict(hs_c)}", f"  width/lanes from CSCL: {rep['handover']['with_cscl']}; lanes from an OSM tag: {rep['handover']['lanes_from_tag']}"]
    (OUT / 'scope_report.txt').write_text('\n'.join(L) + '\n'); print('\n'.join(L))


if __name__ == '__main__':
    main()
