"""Shared bits for the measured-surface prototype (planimetric roadbed + LiDAR heights; #603 direction change, 2026-12-09).

Game frame per assets/real/nyc/meta.json (same maths as tools/roads/dsm_fetch.py frame()). Cache: ~/.cache/skywright-real/nyc/planimetric/
(never committed). LiDAR points: the roads work's EPT cache (main checkout .cache/dsm/nyc), via tools/roads/dsm_fetch.py.
"""
import json, math, os, sys, urllib.parse, urllib.request
from pathlib import Path
import numpy as np

REPO = Path(__file__).resolve().parents[3]
CACHE = Path.home() / '.cache/skywright-real/nyc/planimetric'
OUT = CACHE / 'out'
META = json.loads((REPO / 'assets/real/nyc/meta.json').read_text())
R, D2R = 6371008.8, math.pi / 180
LAT0, LON0 = META['lat0'], META['lon0']
TH = math.radians(META['north']); CS, SN = math.cos(TH), math.sin(TH)
KE, KN = R * D2R * math.cos(LAT0 * D2R), R * D2R   # metres per degree lon / lat

AREAS = {  # name: (cx, cz, half)
    'A': (-3090.0, -4038.0, 300.0),   # Bruckner merge, chunk -7,-9
    'B': (-5718.0, -2364.0, 300.0),   # Harlem Line cut, Concourse Village East bridge, E 156th St, chunk -12,-5
    'C': (-8725.0, -3900.0, 375.0),     # GWB Manhattan approach: Trans-Manhattan Expwy trench, ramps, bus terminal (owner pins 14-21)
    'D': (-7250.0, -4330.0, 300.0),   # Cross Bronx Expwy / Major Deegan stacked interchange, chunk -15,-9
}

def box(a):
    cx, cz, h = AREAS[a]; return cx - h, cz - h, cx + h, cz + h

def ll2game(lon, lat):
    E = (np.asarray(lon, float) - LON0) * KE; N = (np.asarray(lat, float) - LAT0) * KN
    return E * CS - N * SN, -(E * SN + N * CS)

def game2ll(x, z):
    zp = -np.asarray(z, float); x = np.asarray(x, float)
    E = CS * x + SN * zp; N = -SN * x + CS * zp
    return LON0 + E / KE, LAT0 + N / KN

LAYERS = {  # NYC Open Data (Socrata) tabular ids of the 2022 planimetrics (imagery March 2022), served in EPSG:4326
    'roadbed': 'i36f-5ih7', 'sidewalk': '52n9-sdep', 'median': 'ees7-4ufv', 'curb': '5xvt-8cbk', 'pavement_edge': 'vs44-rznx',
    'transport_struct': 'r9cu-9r7b', 'parking': '7cgt-uhhz', 'retaining_wall': 's2pi-ccum', 'railroad_struct': 'dwer-xbgx', 'cscl': 'inkn-q76z', 'bike': 'mzxg-pwib',  # (cscl: the street centreline LION is built from: same node level codes)
}

def fetch_layer(layer, a):
    """GeoJSON of a layer's features intersecting area a's box (cached)."""
    p = CACHE / 'raw' / f'{a}_{layer}.geojson'
    if p.exists(): return json.loads(p.read_text())
    x0, z0, x1, z1 = box(a); pad = 20
    lo, la = game2ll([x0 - pad, x1 + pad, x1 + pad, x0 - pad], [z0 - pad, z0 - pad, z1 + pad, z1 + pad])
    ring = ', '.join(f'{o:.7f} {l:.7f}' for o, l in list(zip(lo, la)) + [(lo[0], la[0])])
    import subprocess, time  # (curl: the venv's Python lacks the system CA store); paged, retried (the API 503s under load)
    feats, off = [], 0
    while True:
        q = urllib.parse.urlencode({'$where': f"intersects(the_geom, 'POLYGON(({ring}))')", '$limit': 1000, '$offset': off, '$order': ':id'})
        url = f'https://data.cityofnewyork.us/resource/{LAYERS[layer]}.geojson?{q}'
        for k in range(6):
            r = subprocess.run(['curl', '-s', '--max-time', '300', url], capture_output=True)
            try: page = json.loads(r.stdout); assert 'features' in page; break
            except Exception:
                if k == 5: raise RuntimeError(f'{layer} {a}: {r.stdout[:300]}')
                time.sleep(3 * 2 ** k)
        feats += page['features']; off += 1000
        if len(page['features']) < 1000: break
    d = {'type': 'FeatureCollection', 'features': feats}
    p.parent.mkdir(parents=True, exist_ok=True); p.write_text(json.dumps(d)); return d

def rings(geom):
    """game-frame rings/lines of a GeoJSON geometry: list of (kind, [ (N,2) arrays ]) per part; polygons: [outer, holes...]"""
    t, c = geom['type'], geom['coordinates']
    def conv(pts):
        a = np.asarray([p[:2] for p in pts], float); x, z = ll2game(a[:, 0], a[:, 1]); return np.stack([x, z], 1)
    if t == 'Polygon': return [('poly', [conv(r) for r in c])]
    if t == 'MultiPolygon': return [('poly', [conv(r) for r in poly]) for poly in c]
    if t == 'LineString': return [('line', [conv(c)])]
    if t == 'MultiLineString': return [('line', [conv(l)]) for l in c]
    return []

def osm_ways(a, pad=60):
    """OSM highway ways (from the cached ways.json) with any point inside area a's box (+pad), in game coords. Cached per area."""
    p = CACHE / 'raw' / f'{a}_osm.json'
    if p.exists(): return json.loads(p.read_text())
    x0, z0, x1, z1 = box(a)
    d = json.load(open(Path.home() / '.cache/skywright-real/nyc/osm/ways.json'))
    out = []
    for e in d['elements']:
        tg = e.get('tags', {})
        if 'highway' not in tg and 'railway' not in tg: continue
        g = e.get('geometry') or []
        if not g: continue
        x, z = ll2game([q['lon'] for q in g], [q['lat'] for q in g])
        if not np.any((x > x0 - pad) & (x < x1 + pad) & (z > z0 - pad) & (z < z1 + pad)): continue
        out.append({'id': e['id'], 'tags': tg, 'x': np.round(x, 2).tolist(), 'z': np.round(z, 2).tolist()})
    p.parent.mkdir(parents=True, exist_ok=True); p.write_text(json.dumps(out)); return out

def lidar(a):
    """LiDAR points of area a (x, z game m; y NAVD88 m; cls ASPRS), via tools/roads/dsm_fetch.py's EPT cache."""
    sys.path.insert(0, str(REPO / 'tools/roads')); import dsm_fetch
    name = f'proto_surface_{a}'; x0, z0, x1, z1 = box(a)
    p = dsm_fetch.main_root() / '.cache/dsm/nyc' / f'{name}.npz'
    if not p.exists(): dsm_fetch.fetch('nyc', [[name, x0, z0, x1, z1]])
    return dict(np.load(p))

class Grid:
    """a raster over area a at res m; pixel (i=col along x, j=row along z)"""
    def __init__(self, a, res):
        self.x0, self.z0, x1, z1 = box(a); self.res = res
        self.nx = int(round((x1 - self.x0) / res)); self.nz = int(round((z1 - self.z0) / res))
    def ij(self, x, z): return (np.asarray(x) - self.x0) / self.res, (np.asarray(z) - self.z0) / self.res
    def xz(self, i, j): return self.x0 + (np.asarray(i) + 0.5) * self.res, self.z0 + (np.asarray(j) + 0.5) * self.res

def raster_polys(grid, polys, value=1, img=None, mode='L'):
    """rasterise [(outer, holes...)] game-frame polygons into a uint8 array (PIL; holes cleared)"""
    from PIL import Image, ImageDraw
    im = img or Image.new(mode, (grid.nx, grid.nz), 0); dr = ImageDraw.Draw(im)
    for rs in polys:
        for k, r in enumerate(rs):
            i, j = grid.ij(r[:, 0], r[:, 1])
            if len(r) >= 3: dr.polygon(list(zip(i.tolist(), j.tolist())), fill=value if k == 0 else 0)
    return im
