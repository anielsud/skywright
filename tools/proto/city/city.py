"""Citywide source data (stage 0 of the NYC roads rebuild): read by bbox in the game frame. See README.md here.

    import sys; sys.path.insert(0, 'tools/proto/city'); import city
    city.layer('roadbed', (x0, z0, x1, z1))  -> [{'fid', 'geom': [(kind, [ring/line arrays (N,2) x,z])...], 'props'}]
    city.scope()                             -> shapely (Multi)Polygon of the five boroughs (water areas included), game frame
    city.dem((x0, z0, x1, z1))               -> (h float32 [nz, nx] m NAVD88, NaN = no data, {'x0','z0','res'})
    city.points((x0, z0, x1, z1))            -> {'x','z','y' float32 m, 'cls','ret','nret' uint8}

Written by fetch_city.py under ~/.cache/skywright-real/nyc/planimetric/city/ (never committed). The geom format is that of
tools/proto/surface/common.py rings(): polygons are ('poly', [outer, hole, ...]), lines ('line', [pts]).
"""
import functools, json, math
from pathlib import Path
import numpy as np

ROOT = Path.home() / '.cache/skywright-real/nyc/planimetric/city'
VT = 2000.0            # vector tile size, game m
DT, DRES = 2000.0, 1.25  # DEM tile size, pixel size (game m; pixel centres at x0 + (i + 0.5) * res)
PT = 500.0             # point tile size, game m

def _tiles(bbox, size):
    x0, z0, x1, z1 = bbox
    return [(i, j) for i in range(math.floor(x0 / size), math.floor(x1 / size) + 1) for j in range(math.floor(z0 / size), math.floor(z1 / size) + 1)]

def manifest():
    p = ROOT / 'manifest.json'
    return json.loads(p.read_text()) if p.exists() else {}

# ---------------- vectors ----------------
@functools.lru_cache(maxsize=256)
def _vtile(name, i, j):
    p = ROOT / 'vec' / name / ('all.npz' if i == 'all' else f't_{i}_{j}.npz')
    if not p.exists(): return None
    d = np.load(p); return {k: d[k] for k in d.files}

def _decode(t, k):
    """feature k of a loaded tile -> geom list"""
    fp = t['feat_part'][k], t['feat_part'][k + 1]; kind = 'poly' if t['kind'][k] == 0 else 'line'; out = []
    for pi in range(*fp):
        rr = t['part_ring'][pi], t['part_ring'][pi + 1]
        out.append((kind, [t['xy'][t['ring'][ri]:t['ring'][ri + 1]].astype(np.float64) for ri in range(*rr)]))
    return out

def layer(name, bbox=None):
    """features of a layer whose bbox meets bbox (x0, z0, x1, z1 game m; None = whole city), each once"""
    if (ROOT / 'vec' / name / 'all.npz').exists(): tiles = [('all', '')]  # (small layers stored whole)
    elif bbox is None:
        tiles = [tuple(map(int, p.stem.split('_')[1:])) for p in (ROOT / 'vec' / name).glob('t_*.npz')]
    else: tiles = _tiles(bbox, VT)
    out, seen = [], set()
    for i, j in tiles:
        t = _vtile(name, i, j)
        if t is None: continue
        b = t['bbox']
        sel = np.arange(len(b)) if bbox is None else np.nonzero((b[:, 0] <= bbox[2]) & (b[:, 2] >= bbox[0]) & (b[:, 1] <= bbox[3]) & (b[:, 3] >= bbox[1]))[0]
        if not len(sel): continue
        props = t.get('_props')
        if props is None: props = t['_props'] = json.loads(bytes(t['props']).decode())
        for k in sel:
            f = int(t['fid'][k])
            if f in seen: continue
            seen.add(f); out.append({'fid': f, 'geom': _decode(t, k), 'props': props[k]})
    out.sort(key=lambda f: f['fid']); return out

def shapes(name, bbox=None):
    """layer() as shapely geometries: [(geometry, props)]"""
    from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString
    out = []
    for f in layer(name, bbox):
        polys = [Polygon(rs[0], rs[1:]) for k, rs in f['geom'] if k == 'poly' and len(rs[0]) >= 3]
        lines = [LineString(rs[0]) for k, rs in f['geom'] if k == 'line' and len(rs[0]) >= 2]
        g = (polys[0] if len(polys) == 1 else MultiPolygon(polys)) if polys else (lines[0] if len(lines) == 1 else MultiLineString(lines))
        out.append((g, f['props']))
    return out

@functools.lru_cache(maxsize=2)
def scope(water=True):
    """the five boroughs, game frame (water=True: Borough Boundaries with water areas, so bridges and piers are inside)"""
    from shapely.geometry import shape
    d = json.loads((ROOT / ('scope_water.json' if water else 'scope_land.json')).read_text())
    return shape(d['geometry'])

# ---------------- DEM ----------------
def dem(bbox):
    """bare-earth DEM 2017 (NOAA 9307, 4 ft overview, bilinear to the game frame) over bbox: (h [nz, nx] float32 m, georef).
    The grid is the global 1.25 m game grid snapped outward to cover bbox; NaN where there is no data / outside the city."""
    x0, z0, x1, z1 = bbox
    i0, j0 = math.floor(x0 / DRES), math.floor(z0 / DRES); i1, j1 = math.ceil(x1 / DRES), math.ceil(z1 / DRES)
    out = np.full((j1 - j0, i1 - i0), np.nan, np.float32); n = int(DT / DRES)
    for ti, tj in _tiles(bbox, DT):
        p = ROOT / 'dem' / f't_{ti}_{tj}.npz'
        if not p.exists(): continue
        d = np.load(p); h = d['h']; a = np.where(h == -32768, np.nan, h.astype(np.float32) / 100.0)
        gi0, gj0 = ti * n, tj * n  # tile origin in global pixels
        si0, sj0 = max(i0, gi0), max(j0, gj0); si1, sj1 = min(i1, gi0 + n), min(j1, gj0 + n)
        if si0 >= si1 or sj0 >= sj1: continue
        out[sj0 - j0:sj1 - j0, si0 - i0:si1 - i0] = a[sj0 - gj0:sj1 - gj0, si0 - gi0:si1 - gi0]
    return out, {'x0': i0 * DRES, 'z0': j0 * DRES, 'res': DRES}

def dem_at(x, z):
    """bilinear DEM sample at game points (NaN where missing)"""
    x = np.asarray(x, float); z = np.asarray(z, float)
    h, g = dem((x.min() - 2, z.min() - 2, x.max() + 2, z.max() + 2))
    c = (x - g['x0']) / g['res'] - 0.5; r = (z - g['z0']) / g['res'] - 0.5; c0 = np.floor(c).astype(int); r0 = np.floor(r).astype(int)
    fc, fr = c - c0, r - r0; c0 = np.clip(c0, 0, h.shape[1] - 2); r0 = np.clip(r0, 0, h.shape[0] - 2)
    return (h[r0, c0] * (1 - fc) * (1 - fr) + h[r0, c0 + 1] * fc * (1 - fr) + h[r0 + 1, c0] * (1 - fc) * fr + h[r0 + 1, c0 + 1] * fc * fr)

# ---------------- points ----------------
def points(bbox, classes=None):
    """2017 points (NOAA EPT 9306; classes 1, 2, 17; only near structures, see README) inside bbox"""
    x0, z0, x1, z1 = bbox; parts = []
    for i, j in _tiles(bbox, PT):
        p = ROOT / 'pts' / f't_{i}_{j}.npz'
        if not p.exists(): continue
        d = np.load(p)
        x = i * PT + d['x'].astype(np.float32) / 100.0; z = j * PT + d['z'].astype(np.float32) / 100.0
        m = (x >= x0) & (x < x1) & (z >= z0) & (z < z1)
        if classes is not None: m &= np.isin(d['cls'], classes)
        rn = d['rn']
        parts.append({'x': x[m], 'z': z[m], 'y': d['y'][m].astype(np.float32) / 100.0, 'cls': d['cls'][m], 'ret': rn[m] & 15, 'nret': rn[m] >> 4})
    keys = ('x', 'z', 'y', 'cls', 'ret', 'nret')
    if not parts: return {k: np.zeros(0, np.float32 if k in 'xzy' else np.uint8) for k in keys}
    return {k: np.concatenate([p[k] for p in parts]) for k in keys}

def points_done():
    """the set of point tiles already fetched (a fetched tile with no file had no structure points in it); fetching runs in
    1 km blocks of 2 x 2 tiles, recorded in pts/done.json"""
    p = ROOT / 'pts' / 'done.json'
    if not p.exists(): return set()
    blocks = set(map(tuple, json.loads(p.read_text())))
    return {(2 * bi + di, 2 * bj + dj) for bi, bj in blocks for di in (0, 1) for dj in (0, 1)}
