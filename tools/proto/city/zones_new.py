#!/usr/bin/env python3
"""Stage 0 for the new area: extend the point structure zones over the OSM ways fetched by osm_ext.py, by the same rule as
fetch_city.struct_mask (driveable ways tagged bridge / tunnel / covered or with a non-zero layer, buffered 30 m, plus the
city's transportation-structure polygons, within the scope), so that `fetch_city.py points` fetches the new area.

The transportation-structure polygons are citywide and were already in zones_v1, so the addition is the OSM part only.
  pts/zones_pre_new.json   the zones before this step (a copy, kept)
  pts/zones_new.json       the new area's OSM part alone
  pts/zones.json           zones_pre_new | zones_new
  pts/plan.json, done.json the blocks meeting the added area are (re)planned and marked not done (a block is re-run whole)
  manifest "points_zone_new_area"

    <venv python> -I zones_new.py plan       # prints the projected size; refuses when it would not fit DISK_CAP
    <venv python> -I fetch_city.py points
    <venv python> -I zones_new.py record
"""
import json, shutil, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402
import fetch_city as FC  # noqa: E402

PTS = city.ROOT / 'pts'
DISK_CAP = 15e9
DRIVE = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary',
         'tertiary_link', 'unclassified', 'residential', 'living_street', 'service', 'road', 'busway'}


def new_geom():
    import shapely
    from shapely.geometry import LineString
    from common import ll2game
    lines = []
    for e in json.load(open(city.ROOT / 'osm_ext' / 'ways_ext.json'))['elements']:
        tg = e.get('tags', {})
        if tg.get('highway') not in DRIVE: continue
        try: lay = float(str(tg.get('layer', '0')).split(';')[0])
        except ValueError: lay = 0
        if not (tg.get('bridge') not in (None, 'no') or tg.get('tunnel') not in (None, 'no') or tg.get('covered') not in (None, 'no') or lay != 0): continue
        g = e.get('geometry') or []
        if len(g) < 2: continue
        x, z = ll2game([q['lon'] for q in g], [q['lat'] for q in g]); lines.append(LineString(np.stack([x, z], 1)))
    z = shapely.union_all(shapely.buffer(np.array(lines, object), FC.BUF, quad_segs=4)).intersection(city.scope(True))
    return z, len(lines)


def plan():
    import shapely
    from shapely.geometry import shape, mapping
    pre = PTS / 'zones_pre_new.json'
    if not pre.exists(): shutil.copy2(PTS / 'zones.json', pre)
    z0 = shape(json.loads(pre.read_text())); ext, nl = new_geom()
    new = shapely.union_all([z0, ext]); add = new.difference(z0); shapely.prepare(add); shapely.prepare(new)
    # projection from what the first fetch measured: stored point bytes and LAZ downloaded per km2 of zone
    L = [json.loads(l) for l in open(PTS / 'blocks.jsonl')]
    zkm2 = sum(b['zone_m2'] for b in L) / 1e6; per_store = sum(b['bytes_tiles'] for b in L) / zkm2; per_laz = sum(b['laz_bytes'] for b in L) / zkm2
    P = json.loads((PTS / 'plan.json').read_text()); done = set(map(tuple, json.loads((PTS / 'done.json').read_text())))
    hit = {}
    for t in city._tiles(add.bounds, city.PT):
        if add.intersects(shapely.box(t[0] * city.PT, t[1] * city.PT, (t[0] + 1) * city.PT, (t[1] + 1) * city.PT)):
            hit.setdefault((t[0] // FC.BLOCK, t[1] // FC.BLOCK), set()).add(t)
    rerun = []; zb = 0.0
    for b in sorted(hit):
        tiles = [(2 * b[0] + di, 2 * b[1] + dj) for di in (0, 1) for dj in (0, 1)]
        tiles = [t for t in tiles if new.intersects(shapely.box(t[0] * city.PT, t[1] * city.PT, (t[0] + 1) * city.PT, (t[1] + 1) * city.PT))]
        bz = new.intersection(shapely.union_all([shapely.box(i * city.PT, j * city.PT, (i + 1) * city.PT, (j + 1) * city.PT) for i, j in tiles]))
        k = f'{b[0]},{b[1]}'; old = P['blocks'].get(k); zb += bz.area
        P['blocks'][k] = dict(old or {}, tiles=[list(t) for t in tiles], zone_m2=bz.area, new_area=True)
        done.discard(b); rerun.append(dict(block=list(b), new_block=old is None, zone_m2=round(bz.area)))
    cur = FC.du(city.ROOT)
    proj = dict(added_zone_km2=round(add.area / 1e6, 3), blocks_zone_km2=round(zb / 1e6, 3), stored_bytes_per_zone_km2=round(per_store), laz_bytes_per_zone_km2=round(per_laz),
                projected_stored_bytes=round(per_store * zb / 1e6), projected_download_bytes=round(per_laz * zb / 1e6), cache_bytes_now=cur, cap_bytes=DISK_CAP)
    print(json.dumps(proj, indent=1))
    if cur + proj['projected_stored_bytes'] * 1.5 > DISK_CAP: sys.exit('would not fit the disk cap: stopping')
    FC.atomic_write(PTS / 'zones_new.json', json.dumps(mapping(ext)).encode()); FC.atomic_write(PTS / 'zones.json', json.dumps(mapping(new)).encode())
    P['zones_km2'] = new.area / 1e6
    FC.atomic_write(PTS / 'plan.json', json.dumps(P).encode()); FC.atomic_write(PTS / 'done.json', json.dumps(sorted(done)).encode())
    rec = dict(made_at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), by='tools/proto/city/zones_new.py',
               rule=f'osm_ext ways_ext.json driveable ways tagged bridge/tunnel/covered or layer != 0, buffered {FC.BUF:g} m, within the scope (fetch_city.struct_mask rule; '
                    'the transportation-structure polygons were already citywide in zones_v1); zones.json = zones_pre_new.json | zones_new.json',
               osm_ways=nl, ext_km2=round(ext.area / 1e6, 3), zones_pre_km2=round(z0.area / 1e6, 3), zones_km2=round(new.area / 1e6, 3), blocks_rerun=len(rerun),
               new_blocks=sum(r['new_block'] for r in rerun), projection=proj, files=['pts/zones_pre_new.json', 'pts/zones_new.json', 'pts/zones.json'])
    FC.man_update('points_zone_new_area', rec); json.dump(dict(rec, blocks=rerun), open(PTS / 'zones_new_info.json', 'w'), indent=1)
    print(json.dumps({k: v for k, v in rec.items() if k != 'projection'}, indent=1))


def record():
    m = city.manifest(); r = m.get('points_zone_new_area')
    if not r: sys.exit('nothing recorded')
    p = dict(m.get('points', {})); p['zone_new_area'] = dict(r, cache_bytes_after=FC.du(city.ROOT))
    if 'zone_extension' not in p and m.get('points_zone_extension'): p['zone_extension'] = m['points_zone_extension']
    p['zones'] = p.get('zones', '') + ' | the new area (zones_new.py: OSM structure ways from osm_ext, buffered 30 m)'
    FC.man_update('points', p); print('manifest points: zone_new_area recorded', p['zone_new_area']['cache_bytes_after'])


if __name__ == '__main__':
    {'plan': plan, 'record': record}[sys.argv[1]]()
