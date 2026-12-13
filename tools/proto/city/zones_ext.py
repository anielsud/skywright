#!/usr/bin/env python3
"""Stage 1 coverage fix: extend the point structure zones over the road samples that need points but lie outside them
(observed_coverage.py part 2, observed/refetch_tiles.json), so that `fetch_city.py points` fetches the missing coverage.

The extension, the least invasive one fetch_city.py can run unchanged:
  ext   = the five-borough road samples that observed_coverage.py lists for a re-fetch (structure samples, i.e. tag class deck /
          under / tunnel, with no zone at the centre or band edges, and the zone cuts: DEM-only samples after a seen deck that
          land off the deck's height) joined into runs per road and buffered fetch_city.BUF (30 m, like the OSM ways), within
          the scope; the DEM-jump candidates are NOT included
  pts/zones_v1.json            the zones as first fetched (a copy, kept)
  pts/zones_ext.json           ext alone (game frame)
  pts/zones.json               zones_v1 | ext (what fetch_city.py and observed.py read)
  pts/plan.json                blocks meeting ext: tile list and zone area recomputed (new blocks added)
  pts/done.json                those blocks removed, so `fetch_city.py points` re-runs them whole (each block's tiles are
                               rewritten from the new zones: a superset of the old points, nothing else changes)
  manifest.json "points_zone_extension"   the record (fetch_city.py rewrites "points" at the end of a run; `record` copies it in)

    <venv python> -I zones_ext.py plan      # write the above, print the blocks
    <venv python> -I fetch_city.py points
    <venv python> -I zones_ext.py record    # after the run: copy the record into manifest "points"
"""
import json, sys, time, shutil
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402
import fetch_city as FC  # noqa: E402

ROOT = city.ROOT; PTS = ROOT / 'pts'; OUT = ROOT / 'observed'; NET = ROOT / 'network'
NYC = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']


def need_samples():
    """the samples observed_coverage.py part 2 lists (same expression)"""
    import pickle
    O = np.load(OUT / 'observed.npz'); S = np.load(NET / 'samples.npz')
    ways = pickle.load(open(NET / 'levels.pkl', 'rb'))['ways']
    boro = np.array([w['boro'] for w in ways], object)[O['wi']]; nyc = np.isin(boro, NYC); cls = S['cls']
    need = nyc & (((cls > 0) & ~O['zone'] & (O['zone_b'] == 0)) | O['zone_cut'])
    return S['x'].astype(np.float64), S['z'].astype(np.float64), O['road'], O['wlen'], need


def ext_geom():
    import shapely
    from shapely.geometry import LineString, Point
    x, z, road, wl, need = need_samples(); ii = np.flatnonzero(need); geoms = []
    # runs of consecutive needed samples of one road
    brk = np.r_[True, (np.diff(ii) != 1) | (road[ii][1:] != road[ii][:-1])]
    st = np.flatnonzero(brk); en = np.r_[st[1:], len(ii)]
    for a, b in zip(st, en):
        k = ii[a:b]
        geoms.append(LineString(np.c_[x[k], z[k]]) if len(k) > 1 else Point(x[k[0]], z[k[0]]))
    e = shapely.union_all(shapely.buffer(np.array(geoms, object), FC.BUF, quad_segs=4)).intersection(city.scope(True))
    return e, dict(samples=int(need.sum()), km=round(float(wl[need].sum()) / 1000, 2), runs=len(geoms))


def plan():
    import shapely
    from shapely.geometry import shape, mapping
    v1 = PTS / 'zones_v1.json'
    if not v1.exists(): shutil.copy2(PTS / 'zones.json', v1)
    z1 = shape(json.loads(v1.read_text())); ext, info = ext_geom()
    new = shapely.union_all([z1, ext]); add = new.difference(z1)
    FC.atomic_write(PTS / 'zones_ext.json', json.dumps(mapping(ext)).encode())
    FC.atomic_write(PTS / 'zones.json', json.dumps(mapping(new)).encode())
    shapely.prepare(add); shapely.prepare(new)
    # blocks whose tiles meet the added area
    P = json.loads((PTS / 'plan.json').read_text()); done = set(map(tuple, json.loads((PTS / 'done.json').read_text())))
    hit = {}
    for t in city._tiles(add.bounds, city.PT):
        if add.intersects(shapely.box(t[0] * city.PT, t[1] * city.PT, (t[0] + 1) * city.PT, (t[1] + 1) * city.PT)):
            hit.setdefault((t[0] // FC.BLOCK, t[1] // FC.BLOCK), set()).add(t)
    rerun = []
    for b in sorted(hit):
        tiles = [(2 * b[0] + di, 2 * b[1] + dj) for di in (0, 1) for dj in (0, 1)]
        tiles = [t for t in tiles if new.intersects(shapely.box(t[0] * city.PT, t[1] * city.PT, (t[0] + 1) * city.PT, (t[1] + 1) * city.PT))]
        bz = new.intersection(shapely.union_all([shapely.box(i * city.PT, j * city.PT, (i + 1) * city.PT, (j + 1) * city.PT) for i, j in tiles]))
        k = f'{b[0]},{b[1]}'; old = P['blocks'].get(k)
        P['blocks'][k] = dict(old or {}, tiles=[list(t) for t in tiles], zone_m2=bz.area, extended=True)
        done.discard(b); rerun.append(dict(block=list(b), new_block=old is None, tiles_added=sorted(map(list, hit[b]))))
    P['zones_km2'] = new.area / 1e6
    FC.atomic_write(PTS / 'plan.json', json.dumps(P).encode()); FC.atomic_write(PTS / 'done.json', json.dumps(sorted(done)).encode())
    rec = dict(made_at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), by='tools/proto/city/zones_ext.py',
               rule=f'five-borough road samples needing points outside the v1 zones (observed_coverage.py part 2: structure samples with no zone, and zone cuts; '
                    f'not the DEM-jump candidates), joined into runs per road, buffered {FC.BUF:g} m, within the scope; zones.json = zones_v1.json | zones_ext.json',
               source='observed/observed.npz of the pass before the extension', **info,
               ext_km2=round(ext.area / 1e6, 3), added_km2=round(add.area / 1e6, 3), zones_v1_km2=round(z1.area / 1e6, 3), zones_km2=round(new.area / 1e6, 3),
               blocks_rerun=len(rerun), new_blocks=sum(r['new_block'] for r in rerun), files=['pts/zones_v1.json', 'pts/zones_ext.json', 'pts/zones.json'])
    FC.man_update('points_zone_extension', rec)
    json.dump(dict(rec, blocks=rerun), open(PTS / 'zones_ext_info.json', 'w'), indent=1)
    print(json.dumps(rec, indent=1))


def record():
    m = city.manifest(); r = m.get('points_zone_extension')
    if not r: sys.exit('no extension recorded')
    p = dict(m.get('points', {})); p['zone_extension'] = r
    p['zones'] = p.get('zones', '') + ' | the zone extension (zones_ext.py: structure samples outside the v1 zones, buffered 30 m)'
    FC.man_update('points', p); print('manifest points: zone_extension recorded')


if __name__ == '__main__':
    {'plan': plan, 'record': record}[sys.argv[1]]()
