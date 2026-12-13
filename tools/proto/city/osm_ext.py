#!/usr/bin/env python3
"""Stage 0 for the new area (owner 2026-12-13: scope = all five boroughs): the OSM ways outside the game's OSM cache.

The game's cache ~/.cache/skywright-real/nyc/osm/ways.json (Overpass 2026-11-15, tools/realworld/bake.py bake_osm) covers the
lat/lon box of the game's `hi` square + 500 m: lat >= 40.56445, lon >= -74.19239. It is NEVER modified here (the game's own
pipelines read it). The parts of the five boroughs outside that box (all of southern Staten Island, its west shore, the tip of
the Rockaways) are fetched from Overpass with the cache's own tag filter and output shape, into the city cache:

  osm_ext/ways_ext.json             way[highway ~ HWAYS] + way[railway ~ rail|narrow_gauge|light_rail|funicular]
                                    + way[aerialway ~ cable_car|gondola|chair_lift|mixed_lift]; `out tags geom qt`
                                    (HWAYS = bake.py's: motorway .. living_street and the *_links; NO highway=service, as in the
                                    cache, so the old and new areas are comparable)
  osm_ext/subway_bridges_ext.json   way[railway=subway][bridge] (as network/osm_subway_bridges.json, which the census added)
  raw/osm_ext/*.json.gz             the Overpass replies as served

Query boxes: the city's lat/lon extent outside the cache box, each overlapping the cache box by OVERLAP deg so that a way that
crosses the old edge comes whole. Way filter = the box (not a global [bbox:] setting), so `out geom` returns whole ways.
Kept: ways with a node outside the cache box and within KEEP_M of the city (water boundaries); a way entirely inside the
cache box is the cache's business (old area unchanged).

Readers: elements() merges the cache and the extension, de-duplicated by way id. A way in both whose cache geometry is a
strict sub-sequence of the new one's nodes (cut at the old edge) takes the new, whole geometry ("joined"); identical ways keep
the cache's; a way edited since that reaches outside the box takes the new one. Counts are in the manifest.

    <venv python> -I osm_ext.py fetch      # one request at a time, generic User-Agent, retries with backoff
    <venv python> -I osm_ext.py report
"""
import gzip, json, sys, time, subprocess, urllib.parse
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402

OSM = Path.home() / '.cache/skywright-real/nyc/osm/ways.json'
SUB = city.ROOT / 'network' / 'osm_subway_bridges.json'
EXT = city.ROOT / 'osm_ext'; RAW = city.ROOT / 'raw' / 'osm_ext'
OLD_BOX = dict(s=40.56445, w=-74.19239, n=40.97750, e=-73.69014)   # bake.py bbox(hi, 500), 5 decimals (the cache's own query box)
OVERLAP = 0.01
KEEP_M = 1500.0
UA = 'geodata-fetch/1.0'   # (generic; overpass-api.de answers 406 to a browser-like string)
SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']
HWAYS = r'^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$'


def boxes():
    """(s, w, n, e) query boxes over the city outside the cache box"""
    from common import game2ll
    sc = city.scope(True)
    xy = np.concatenate([np.asarray(p.exterior.coords) for p in getattr(sc, 'geoms', [sc])])
    lo, la = game2ll(xy[:, 0], xy[:, 1]); pad = 0.005
    S, W, N, E = la.min() - pad, lo.min() - pad, la.max() + pad, lo.max() + pad
    west_n = la[lo < OLD_BOX['w']].max() + pad
    return {'south': (round(S, 5), round(W, 5), round(OLD_BOX['s'] + OVERLAP, 5), round(E, 5)),
            'west': (round(OLD_BOX['s'] - OVERLAP, 5), round(W, 5), round(west_n, 5), round(OLD_BOX['w'] + OVERLAP, 5))}


def overpass(q, raw_path, rounds=6):
    if raw_path.exists(): return json.loads(gzip.decompress(raw_path.read_bytes()))
    for r in range(rounds):
        for url in SERVERS:
            try:
                p = subprocess.run(['curl', '-sSf', '-m', '900', '--connect-timeout', '30', '-A', UA, '--data-urlencode', 'data@-', url],
                                   input=q.encode(), capture_output=True)
                if p.returncode: raise RuntimeError(f'curl {p.returncode} {p.stderr[:200]!r}')
                js = json.loads(p.stdout)
                if 'error' in (js.get('remark') or '').lower(): raise RuntimeError('incomplete reply: ' + js['remark'][:200])
                raw_path.parent.mkdir(parents=True, exist_ok=True); t = raw_path.with_suffix('.tmp'); t.write_bytes(gzip.compress(p.stdout, 6)); t.replace(raw_path)
                print(f'  {url}: {len(p.stdout) / 1e6:.1f} MB, {len(js["elements"])} elements', flush=True)
                js['_server'] = url; js['_bytes'] = len(p.stdout); return js
            except Exception as e:  # noqa: BLE001
                print(f'  {url}: {e}', flush=True); time.sleep(10)
        time.sleep(min(300, 15 * 2 ** r))
    raise RuntimeError('overpass failed')


def in_old(lat, lon):
    return (lat >= OLD_BOX['s']) & (lat <= OLD_BOX['n']) & (lon >= OLD_BOX['w']) & (lon <= OLD_BOX['e'])


def fetch():
    import shapely
    from common import ll2game
    sys.path.insert(0, str(HERE)); import fetch_city as FC
    t0 = time.time(); B = boxes(); near = city.scope(True).buffer(KEEP_M); shapely.prepare(near)
    out = {'ways': {}, 'sub': {}}; info = dict(boxes=B, queries={})
    for nm, (s, w, n, e) in B.items():
        bb = f'({s},{w},{n},{e})'
        qw = (f'[out:json][timeout:900][maxsize:1073741824];(way["highway"~"{HWAYS}"]{bb};way["railway"~"^(rail|narrow_gauge|light_rail|funicular)$"]{bb};'
              f'way["aerialway"~"^(cable_car|gondola|chair_lift|mixed_lift)$"]{bb};);out tags geom qt;')
        qs = f'[out:json][timeout:600];(way["railway"="subway"]["bridge"]{bb};);out tags geom qt;'
        for key, q in (('ways', qw), ('sub', qs)):
            print(f'{nm} {key} {bb}', flush=True)
            js = overpass(q, RAW / f'{nm}_{key}.json.gz')
            info['queries'][f'{nm}_{key}'] = dict(query=q, server=js.get('_server', 'cached reply'), bytes=js.get('_bytes'), elements=len(js['elements']),
                                                  osm_base=js.get('osm3s', {}).get('timestamp_osm_base'))
            for el in js['elements']:
                g = el.get('geometry') or []
                if len(g) < 2: continue
                la = np.array([p['lat'] for p in g]); lo = np.array([p['lon'] for p in g])
                if in_old(la, lo).all(): continue
                x, z = ll2game(lo, la)
                if not shapely.intersects(near, shapely.linestrings(np.c_[x, z])): continue
                out[key][el['id']] = el
    hdr = dict(version=0.6, generator='tools/proto/city/osm_ext.py (Overpass replies merged, filtered)')
    for key, fn in (('ways', 'ways_ext.json'), ('sub', 'subway_bridges_ext.json')):
        FC.atomic_write(EXT / fn, json.dumps(dict(hdr, elements=sorted(out[key].values(), key=lambda e: e['id']))).encode())
    rec = dict(made_at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), by='tools/proto/city/osm_ext.py', cache_box=OLD_BOX, **info,
               tag_filter=f'highway ~ {HWAYS} (no service), railway ~ rail|narrow_gauge|light_rail|funicular, aerialway ~ cable_car|gondola|chair_lift|mixed_lift; '
                          'subway bridges: railway=subway + bridge',
               keep=f'ways with a node outside the cache box and within {KEEP_M:g} m of the city (water boundaries)',
               files=['osm_ext/ways_ext.json', 'osm_ext/subway_bridges_ext.json'], client='curl, generic User-Agent, one request at a time, retries with backoff',
               kept=dict(ways=len(out['ways']), subway_bridges=len(out['sub'])), seconds=round(time.time() - t0))
    rec['merge'] = merge_stats()
    FC.man_update('osm_extension', rec); print(json.dumps({k: v for k, v in rec.items() if k != 'queries'}, indent=1))


def _keys(e):
    return [(int(round(p['lat'] * 1e7)), int(round(p['lon'] * 1e7))) for p in e['geometry']]


def _is_subseq(a, b):
    """a is a contiguous run of b (either direction)"""
    if len(a) >= len(b): return False
    for bb in (b, b[::-1]):
        try: i = bb.index(a[0])
        except ValueError: continue
        if bb[i:i + len(a)] == a: return True
    return False


_stats = {}


def elements(which='ways'):
    """the merged elements: 'ways' (the cache + ways_ext) or 'sub' (osm_subway_bridges + subway_bridges_ext)"""
    base, ext = (OSM, EXT / 'ways_ext.json') if which == 'ways' else (SUB, EXT / 'subway_bridges_ext.json')
    els = json.load(open(base))['elements'] if base.exists() else []
    if not ext.exists(): _stats[which] = dict(ext=0); return els
    new = {e['id']: e for e in json.load(open(ext))['elements']}
    st = dict(base=len(els), ext=len(new), joined=0, identical=0, edited_taken=0, added=0)
    out = []
    for e in els:
        n = new.pop(e['id'], None)
        if n is None or not e.get('geometry'): out.append(e); continue
        a, b = _keys(e), _keys(n)
        if a == b: st['identical'] += 1; out.append(e)
        elif _is_subseq(a, b): st['joined'] += 1; out.append(n)
        else: st['edited_taken'] += 1; out.append(n)
    st['added'] = len(new); out += sorted(new.values(), key=lambda e: e['id'])
    _stats[which] = st
    return out


def merge_stats():
    elements('ways'); elements('sub'); return dict(_stats)


def report():
    from common import ll2game
    els = elements('ways'); print(json.dumps(_stats, indent=1))
    ext_ids = {e['id'] for e in json.load(open(EXT / 'ways_ext.json'))['elements']}
    DRIVE = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link',
             'unclassified', 'residential', 'living_street'}
    km = 0.0; n = 0
    for e in els:
        if e['id'] not in ext_ids or e.get('tags', {}).get('highway') not in DRIVE: continue
        g = e['geometry']; x, z = ll2game([p['lon'] for p in g], [p['lat'] for p in g]); km += float(np.hypot(np.diff(x), np.diff(z)).sum()) / 1000; n += 1
    print(f'driveable ways from the extension: {n}, {km:.1f} km')


if __name__ == '__main__':
    {'fetch': fetch, 'report': report}[sys.argv[1] if len(sys.argv) > 1 else 'report']()
