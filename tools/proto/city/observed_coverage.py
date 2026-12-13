"""Stage 1 (observed), part 3: coverage problems.

1. Structures the scan shows that neither OSM nor the city marks (only where points were fetched, i.e. inside the structure zones):
   a. deck-class (17) cells (>= 3 points, 1 m) farther than MARK_R m from every OSM bridge way (road or rail, ways.json + subway
      bridges) and from every planimetric transportation / railroad structure, joined into patches (8-connected) >= MIN_AREA m2;
   b. ground-tagged road stretches the scan puts on a deck or under something (verdict seen-deck / hidden on census class ground)
      >= 10 m long;
   c. outside the zones (DEM only): ground-tagged roads whose DEM jumps > 1 m between 5 m samples (a deck the bare-earth DEM has
      removed, or a wall) - candidates for a point fetch, not findings.
2. Road samples that need points but lie outside the fetched zones (census deck / under / tunnel samples with no zone, and the
   zone cuts of part 1), by 500 m point tile: the list for a re-fetch.
3. DEM no-data: road samples with no DEM (on land / over water); land no-data cells and how near roads they are.
4. The OSM cache's extent (~/.cache/skywright-real/nyc/osm/ways.json) vs the city's own centrelines (CSCL driveable segments):
   how much of the five boroughs' network lies outside it.
Output: observed/coverage.json, observed/refetch_tiles.json, observed/coverage.txt.
Run: <venv python> -I observed_coverage.py
"""
import json, math, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, shape

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402
from common import ll2game, game2ll  # noqa: E402

NET = city.ROOT / 'network'; OUT = city.ROOT / 'observed'
OSM = Path.home() / '.cache/skywright-real/nyc/osm/ways.json'
NYC = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']
MARK_R = 15.0; MIN_AREA = 50.0


def runs(mask, road):
    """(start, end) index pairs of runs of mask within one road"""
    m = mask.astype(np.int8); st = np.flatnonzero(mask & ~np.r_[False, mask[:-1] & (road[1:] == road[:-1])])
    out = []
    for a in st:
        b = a
        while b + 1 < len(mask) and mask[b + 1] and road[b + 1] == road[a]: b += 1
        out.append((int(a), int(b)))
    return out


def marked_geoms():
    """OSM bridge ways (any highway / railway, incl. subway bridges) and the city's structure polygons, game frame"""
    d = json.load(open(OSM)); lines = []
    els = d['elements']
    sub = NET / 'osm_subway_bridges.json'
    if sub.exists(): els = els + json.load(open(sub))['elements']
    for e in els:
        tg = e.get('tags', {})
        try: lay = float(str(tg.get('layer', '0')).split(';')[0])
        except ValueError: lay = 0
        if tg.get('bridge') in (None, 'no') and lay <= 0: continue
        g = e.get('geometry') or []
        if len(g) < 2: continue
        x, z = ll2game([q['lon'] for q in g], [q['lat'] for q in g]); lines.append(LineString(np.c_[x, z]))
    polys = [g.buffer(0) for g, _ in city.shapes('transport_struct')] + [g.buffer(0) for g, _ in city.shapes('railroad_struct') if g.geom_type in ('Polygon', 'MultiPolygon')]
    return lines, polys


def main():
    t0 = time.time()
    O = np.load(OUT / 'observed.npz'); S = np.load(NET / 'samples.npz')
    import pickle
    P = pickle.load(open(NET / 'levels.pkl', 'rb')); ways = P['ways']
    v, h, cls, road, wl, dem = O['verdict'], O['h'], S['cls'], O['road'], O['wlen'], O['dem']
    x, z = S['x'].astype(np.float64), S['z'].astype(np.float64)
    boro = np.array([w['boro'] for w in ways], object)[O['wi']]; nyc = np.isin(boro, NYC)
    rep = {}
    # ---- 1a. deck-class patches away from anything marked
    lines, polys = marked_geoms()
    mark = shapely.union_all(np.array(list(shapely.buffer(np.array(lines, object), MARK_R, quad_segs=2)) + [p.buffer(5) for p in polys], object))
    shapely.prepare(mark)
    print(f'marked structures {len(lines)} bridge ways, {len(polys)} polygons {time.time() - t0:.1f}s', flush=True)
    from scipy import ndimage
    patches = []
    for f in sorted((city.ROOT / 'pts').glob('t_*.npz')):
        i, j = map(int, f.stem.split('_')[1:]); d = np.load(f)
        m = d['cls'] == 17
        if m.sum() < 20: continue
        cx = (d['x'][m] // 100).astype(np.int64); cz = (d['z'][m] // 100).astype(np.int64)
        C = np.zeros((501, 501), np.int32); np.add.at(C, (cz, cx), 1)
        cells = C >= 3
        if not cells.any(): continue
        jj, ii = np.nonzero(cells)
        free = ~shapely.contains_xy(mark, i * city.PT + ii + 0.5, j * city.PT + jj + 0.5)
        F = np.zeros_like(cells); F[jj[free], ii[free]] = True
        lab, n = ndimage.label(F, structure=np.ones((3, 3)))
        if not n: continue
        area = ndimage.sum(F, lab, range(1, n + 1))
        Y = np.zeros((501, 501), np.float32); yy = d['y'][m].astype(np.float32) / 100; np.add.at(Y, (cz, cx), yy)
        for k in np.flatnonzero(area >= MIN_AREA):
            q = lab == k + 1; pj, pi = np.nonzero(q)
            gx, gz = i * city.PT + pi.mean(), j * city.PT + pj.mean()
            lon, lat = game2ll(gx, gz)
            patches.append(dict(x=round(float(gx), 1), z=round(float(gz), 1), area_m2=int(area[k]), deck_h=round(float(Y[q].sum() / C[q].sum()), 2),
                                lat=round(float(lat), 6), lon=round(float(lon), 6), tile=[i, j]))
    patches.sort(key=lambda p: -p['area_m2'])
    rep['unmarked_deck_patches'] = dict(n=len(patches), area_m2=int(sum(p['area_m2'] for p in patches)), rule=f'deck-class cells (>= 3 pts / m2) > {MARK_R:g} m from OSM bridge ways and > 5 m from city structure polygons, patches >= {MIN_AREA:g} m2; only inside the fetched zones',
                                        largest=patches[:25])
    print(f'1a patches {len(patches)} {time.time() - t0:.1f}s', flush=True)
    # ---- 1b. ground-tagged roads the scan puts on a deck / under something
    cand = nyc & (cls == 0) & ((v == 2) | (v == 3))
    rb = []
    for a, b in runs(cand, road):
        L = float(wl[a:b + 1].sum())
        if L < 10: continue
        k = (a + b) // 2; lon, lat = game2ll(x[k], z[k])
        rb.append(dict(way=ways[O['wi'][k]]['id'], name=ways[O['wi'][k]]['name'], verdict=['no-data', 'seen-ground', 'seen-deck', 'hidden'][v[k]], len_m=round(L, 1),
                       h=None if not np.isfinite(h[k]) else round(float(h[k]), 2), dem=round(float(dem[k]), 2) if np.isfinite(dem[k]) else None,
                       x=round(float(x[k]), 1), z=round(float(z[k]), 1), lat=round(float(lat), 6), lon=round(float(lon), 6), boro=boro[k]))
    rep['ground_tag_on_or_under_structure'] = dict(n=len(rb), km=round(sum(r['len_m'] for r in rb) / 1000, 2),
                                                   km_seen_deck=round(sum(r['len_m'] for r in rb if r['verdict'] == 'seen-deck') / 1000, 2),
                                                   km_hidden=round(sum(r['len_m'] for r in rb if r['verdict'] == 'hidden') / 1000, 2),
                                                   longest=sorted(rb, key=lambda r: -r['len_m'])[:25])
    # ---- 1c. DEM jumps on ground roads outside the zones
    dem_only = (v == 1) & (O['src'] == 3)
    with np.errstate(invalid='ignore'):
        jm = dem_only & np.r_[dem_only[1:], False] & np.r_[road[1:] == road[:-1], False] & (np.abs(np.r_[dem[1:], np.nan] - dem) > 1.0)
    jm = jm & nyc
    # cluster the jump spots within 60 m into places
    from scipy.spatial import cKDTree
    jj = np.flatnonzero(jm); places = []
    if len(jj):
        T = cKDTree(np.c_[x[jj], z[jj]]); pr = T.query_pairs(60.0, output_type='ndarray')
        par = np.arange(len(jj))
        def f(a):
            while par[a] != a: par[a] = par[par[a]]; a = par[a]
            return a
        for a, b in pr:
            ra, rb_ = f(a), f(b)
            if ra != rb_: par[max(ra, rb_)] = min(ra, rb_)
        cl = collections.defaultdict(list)
        for k in range(len(jj)): cl[f(k)].append(jj[k])
        for ks in cl.values():
            k = ks[0]; lon, lat = game2ll(x[k], z[k])
            dmax = float(max(abs(dem[q + 1] - dem[q]) for q in ks))
            places.append(dict(x=round(float(x[k]), 1), z=round(float(z[k]), 1), lat=round(float(lat), 6), lon=round(float(lon), 6), jumps=len(ks), max_jump_m=round(dmax, 2),
                               names=sorted({ways[O['wi'][q]]['name'] or '' for q in ks})[:4], tile=[int(x[k] // city.PT), int(z[k] // city.PT)], boro=boro[k]))
    places.sort(key=lambda p: -p['max_jump_m'])
    rep['dem_jump_places_outside_zones'] = dict(n=len(places), samples=int(len(jj)), rule='ground-tagged, DEM-only consecutive samples (5 m) whose DEM differs > 1 m', largest=places[:30])
    print(f'1b/1c {time.time() - t0:.1f}s', flush=True)
    # ---- 2. samples needing points outside the zones
    need = nyc & (((cls > 0) & ~O['zone'] & (O['zone_b'] == 0)) | O['zone_cut'])
    ti = np.floor(x / city.PT).astype(int); tj = np.floor(z / city.PT).astype(int)
    tl = collections.defaultdict(lambda: [0.0, collections.Counter()])
    for k in np.flatnonzero(need):
        t = tl[(int(ti[k]), int(tj[k]))]; t[0] += float(wl[k]); t[1]['zone_cut' if O['zone_cut'][k] else ['ground', 'deck', 'under', 'tunnel'][cls[k]]] += float(wl[k])
    tiles = sorted([dict(tile=[a, b], m=round(t[0], 1), by=dict((k, round(vv, 1)) for k, vv in t[1].items())) for (a, b), t in tl.items()], key=lambda r: -r['m'])
    # (the DEM-jump places' tiles too, separately)
    jt = sorted({tuple(p['tile']) for p in places})
    done = city.points_done()
    json.dump(dict(note='500 m point tiles (city.PT) with road samples that need points but lie outside the fetched structure zones; '
                        'tile (i, j) covers x in [i*500, (i+1)*500), z likewise. "fetched" = the tile was in a fetched block (only its zones were kept)',
                   tiles=[t | {'fetched_block': tuple(t['tile']) in done} for t in tiles], dem_jump_tiles=[list(t) for t in jt]),
              open(OUT / 'refetch_tiles.json', 'w'), indent=1)
    byc = collections.Counter()
    for k in np.flatnonzero(need): byc['zone_cut' if O['zone_cut'][k] else ['ground', 'deck', 'under', 'tunnel'][cls[k]]] += float(wl[k])
    rep['outside_zones'] = dict(km=round(float(wl[need].sum()) / 1000, 2), by={k: round(vv / 1000, 2) for k, vv in byc.items()}, tiles=len(tiles),
                                dem_jump_tiles=len(jt), top_tiles=tiles[:15])
    # ---- 3. DEM no-data
    land = city.scope(False); shapely.prepare(land)
    nd = nyc & ~np.isfinite(dem)
    onland = np.zeros(len(x), bool); ii = np.flatnonzero(nd); onland[ii] = shapely.contains_xy(land, x[ii], z[ii])
    rep['dem_nodata_samples'] = dict(km_on_land=round(float(wl[nd & onland].sum()) / 1000, 3), km_over_water=round(float(wl[nd & ~onland].sum()) / 1000, 3),
                                     km_on_land_by_tag={c: round(float(wl[nd & onland & (cls == k)].sum()) / 1000, 3) for k, c in enumerate(['ground', 'deck', 'under', 'tunnel'])},
                                     km_on_land_with_points=round(float(wl[nd & onland & (v != 0)].sum()) / 1000, 3),
                                     km_nyc_total=round(float(wl[nyc].sum()) / 1000, 1))
    # land no-data cells per DEM tile, distance to the nearest road sample
    T = cKDTree(np.c_[x[nyc], z[nyc]]); n_land = 0; n_nd = 0; dists = []
    for f in sorted((city.ROOT / 'dem').glob('t_*.npz')):
        i, j = map(int, f.stem.split('_')[1:]); hh = np.load(f)['h']
        box = shapely.box(i * 2000, j * 2000, (i + 1) * 2000, (j + 1) * 2000)
        if not land.intersects(box): continue
        rr, cc = np.nonzero(hh == -32768)
        # land cells: count the land area (exact) and test the no-data cells
        la = land.intersection(box).area; n_land += la / 1.5625
        if not len(rr): continue
        px = i * 2000 + (cc + 0.5) * 1.25; pz = j * 2000 + (rr + 0.5) * 1.25
        inl = shapely.contains_xy(land, px, pz)
        n_nd += int(inl.sum())
        if inl.any():
            dd, _ = T.query(np.c_[px[inl], pz[inl]], distance_upper_bound=200); dists.append(dd)
    dists = np.concatenate(dists) if dists else np.zeros(0)
    rep['dem_nodata_land'] = dict(cells=int(n_nd), share_of_land=round(100 * n_nd / max(n_land, 1), 3),
                                  share_within_m={str(r): round(float(np.mean(dists <= r)), 3) for r in (5, 10, 25, 50, 100)} if len(dists) else {},
                                  note='1.25 m cells inside the land scope with no DEM value; distance to the nearest five-borough road sample (5 m spacing)')
    print(f'3 dem {time.time() - t0:.1f}s', flush=True)
    # ---- 4. OSM cache extent vs CSCL
    d = json.load(open(OSM)); la_, lo_ = [], []
    for e in d['elements']:
        for q in (e.get('geometry') or [])[::3]: la_.append(q['lat']); lo_.append(q['lon'])
    ext = dict(lat_min=min(la_), lat_max=max(la_), lon_min=min(lo_), lon_max=max(lo_))
    from crosscheck import DRIVE_RW
    cs = [(g, p) for g, p in city.shapes('cscl') if p.get('rw_type') in DRIVE_RW]
    og = [LineString(np.c_[w['x'], w['z']]) for w in ways]; otree = shapely.STRtree(og)
    bs = [(p.get('boroname'), g) for g, p in city.shapes('borough_water')]
    pts, plen = [], []
    for g, p in cs:
        for part in getattr(g, 'geoms', [g]):
            L = part.length
            if L <= 0: continue
            n = max(1, int(L / 10)); s = (np.arange(n) + 0.5) * L / n
            q = shapely.line_interpolate_point(part, s); pts.append(q); plen.append(np.full(n, L / n))
    pts = np.concatenate(pts); plen = np.concatenate(plen)
    qi, _ = otree.query(pts, predicate='dwithin', distance=25.0); near = np.zeros(len(pts), bool); near[qi] = True
    bt = np.full(len(pts), '', object)
    for nm, g in bs:
        shapely.prepare(g); m = shapely.contains_xy(g, shapely.get_x(pts), shapely.get_y(pts)); bt[m] = nm
    lat = game2ll(shapely.get_x(pts), shapely.get_y(pts))[1]
    south = lat < ext['lat_min']
    per = {}
    for nm in NYC:
        m = bt == nm
        per[nm] = dict(cscl_km=round(float(plen[m].sum()) / 1000, 1), km_far_from_osm=round(float(plen[m & ~near].sum()) / 1000, 1),
                       pct_far=round(100 * float(plen[m & ~near].sum()) / max(float(plen[m].sum()), 1), 1),
                       km_south_of_osm_extent=round(float(plen[m & south].sum()) / 1000, 1))
    m = bt != ''
    rep['osm_extent'] = dict(ways_json=str(OSM), extent=ext, note='CSCL driveable centrelines (rw_type 1,2,3,4,9) sampled every <= 10 m; "far" = no OSM driveable way (the census network) within 25 m. '
                             'The OSM cache also has no highway=service ways.',
                             per_borough=per, total=dict(cscl_km=round(float(plen[m].sum()) / 1000, 1), km_far=round(float(plen[m & ~near].sum()) / 1000, 1),
                                                         km_south_of_extent=round(float(plen[m & south].sum()) / 1000, 1)))
    print(f'4 osm {time.time() - t0:.1f}s', flush=True)
    rep['seconds'] = round(time.time() - t0, 1)
    json.dump(rep, open(OUT / 'coverage.json', 'w'), indent=1)
    L = ['Stage 1 coverage problems (five boroughs)', '',
         f"1a unmarked deck-class patches (inside the zones only): {rep['unmarked_deck_patches']['n']}, {rep['unmarked_deck_patches']['area_m2']} m2",
         f"1b ground-tagged road on / under a structure the scan shows: {rep['ground_tag_on_or_under_structure']['n']} stretches >= 10 m, {rep['ground_tag_on_or_under_structure']['km']} km "
         f"(on a deck {rep['ground_tag_on_or_under_structure']['km_seen_deck']} km, hidden {rep['ground_tag_on_or_under_structure']['km_hidden']} km)",
         f"1c DEM-jump places on ground roads outside the zones: {rep['dem_jump_places_outside_zones']['n']} ({rep['dem_jump_places_outside_zones']['samples']} jumps)",
         f"2  structure samples outside the fetched zones: {rep['outside_zones']['km']} km {rep['outside_zones']['by']} in {rep['outside_zones']['tiles']} point tiles (refetch_tiles.json)",
         f"3  DEM no-data under roads: {rep['dem_nodata_samples']['km_on_land']} km on land, {rep['dem_nodata_samples']['km_over_water']} km over water; land no-data cells {rep['dem_nodata_land']['share_of_land']}% of land, within 10 m of a road {rep['dem_nodata_land']['share_within_m'].get('10')}",
         f"4  OSM cache extent {ext}; CSCL km far (> 25 m) from any OSM road: " + ', '.join(f"{k} {vv['km_far_from_osm']} of {vv['cscl_km']} km ({vv['pct_far']}%; south of extent {vv['km_south_of_osm_extent']})" for k, vv in per.items())]
    (OUT / 'coverage.txt').write_text('\n'.join(L) + '\n'); print('\n'.join(L)); print(f'done {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
