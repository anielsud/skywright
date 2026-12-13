"""Stage browser: the raw sources (s0-raw) and the scan mesh (s1-scan) of an area, per SCHEMA.md.

    STAGE_DUMP=tools/proto/stages/out/B python dump_raw.py B [rm9 dir]     (s8 venv)

Reads only: the cached OSM ways and city outlines (surface/common.py), the 2017 DEM band and points, and an existing rm9
output (rm9_<A>.npz, rm9_<A>_outlines.pkl; default ../roadmesh/out). Writes s0_*/s1_* files and two manifest parts.
"""
import os, pickle, sys
from pathlib import Path
import numpy as np, shapely
from shapely.ops import unary_union
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'surface')); import common as CM
sys.path.insert(0, str(HERE)); import dump as SD
A = sys.argv[1]; RM9 = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE.parent / 'roadmesh' / 'out'
assert SD.DIR is not None, 'set STAGE_DUMP=<dir>'; SD.DIR.mkdir(parents=True, exist_ok=True)
x0, z0, x1, z1 = CM.box(A); BOX = [x0, z0, x1, z1]
SKIP = {'footway', 'path', 'steps', 'cycleway', 'pedestrian', 'corridor', 'track', 'bridleway', 'elevator', 'platform', 'proposed', 'construction'}   # (as rm29: not roads)

# ---- OSM ways: by highway class; bridge / tunnel / layer tags as categories
ways = CM.osm_ways(A); it, tg_it = [], []
for w in ways:
    t = w['tags']; cl = t.get('highway') or ('railway: ' + t.get('railway', '?'))
    nm = f"#{w['id']} {t.get('name') or t.get('ref') or ''}".strip() + ('' if cl not in SKIP else '  (not a road for rm29)')
    xz = SD.R(np.c_[w['x'], w['z']]); it.append({'id': f"w{w['id']}", 'name': nm, 'wid': w['id'], 'xz': xz, 'cat': cl})
    f = []
    if t.get('bridge') not in (None, 'no'): f.append('bridge')
    if t.get('tunnel') not in (None, 'no'): f.append('tunnel')
    if t.get('covered') not in (None, 'no'): f.append('covered')
    if t.get('embankment') not in (None, 'no'): f.append('embankment')
    if t.get('layer') not in (None, '0'): f.append(f"layer {t.get('layer')}")
    if f and 'highway' in t: tg_it.append({'id': f"t{w['id']}", 'name': nm + ' [' + ', '.join(f"{k}={t[k]}" for k in ('bridge', 'tunnel', 'covered', 'embankment', 'layer') if k in t) + ']', 'wid': w['id'], 'xz': xz, 'cat': ', '.join(f)})
HWC = {'motorway': '#e8574f', 'motorway_link': '#f08a84', 'trunk': '#f0a13c', 'trunk_link': '#f5c07e', 'primary': '#e8d25a', 'primary_link': '#efe197', 'secondary': '#8bc34a', 'secondary_link': '#b5da8b',
       'tertiary': '#5cc8d8', 'tertiary_link': '#93dbe5', 'residential': '#cfd3d8', 'unclassified': '#b8bcc2', 'service': '#8a8f96', 'footway': '#6b5f8a', 'path': '#6b5f8a', 'steps': '#6b5f8a', 'cycleway': '#6b5f8a', 'pedestrian': '#6b5f8a'}
cats = sorted({x['cat'] for x in it}, key=lambda c: (c.startswith('railway'), c in SKIP, list(HWC).index(c) if c in HWC else 99, c))
SD.wjson('s0_osm.json', {'items': it, 'cats': SD.cat_colors(cats, {**HWC, **{c: '#555b63' for c in cats if c.startswith('railway')}})})
SD.wjson('s0_osm_tags.json', {'items': tg_it, 'cats': SD.cat_colors(sorted({x['cat'] for x in tg_it}), {'bridge': '#f0a13c', 'tunnel': '#a58bf0', 'bridge, layer 1': '#e8743b', 'tunnel, layer -1': '#7b61d0'})})

# ---- city outlines (2022 planimetrics)
CITY = {}
for layer, col in (('roadbed', '#5a6b7d'), ('median', '#5f9e55'), ('sidewalk', '#c8bfa4')):
    gs = [shapely.Polygon(rs[0], [r for r in rs[1:] if len(r) >= 3]).buffer(0) for f in CM.fetch_layer(layer, A)['features'] for k, rs in CM.rings(f['geometry']) if k == 'poly' and len(rs[0]) >= 3]
    CITY[layer] = unary_union(gs).buffer(0) if gs else shapely.Polygon()
    items = []
    for i, g in enumerate(gs): items += SD.poly_items(g, layer, f'{layer[0]}{i}_')
    SD.wjson(f's0_city_{layer}.json', {'items': items, 'cats': {layer: col}})

# ---- DEM: hillshade tinted by height
b = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_band.npz'); dem = b['dem'].astype(float); res = float(b['res']); bx0, bz0 = float(b['x0']), float(b['z0'])
dbox = [bx0, bz0, bx0 + dem.shape[1] * res, bz0 + dem.shape[0] * res]
gz_, gx_ = np.gradient(np.where(np.isfinite(dem), dem, np.nanmedian(dem)), res); az, alt = np.radians(315.0), np.radians(45.0)   # (light from the upper left of the image)
sl = np.arctan(np.hypot(gx_, gz_)); asp = np.arctan2(-gz_, gx_); shade = np.clip(np.sin(alt) * np.cos(sl) + np.cos(alt) * np.sin(sl) * np.cos(az - asp), 0, 1)
lo, hi = np.nanpercentile(dem, 1), np.nanpercentile(dem, 99); rgba = SD.ramp_rgba(dem, lo, hi, 'terrain').astype(float); rgba[..., :3] *= (0.35 + 0.65 * shade)[..., None]; rgba[..., 3] = np.where(np.isfinite(dem), 255, 0)
SD.write_png('s0_dem.png', rgba)

# ---- scan points: ground height, point classes, density (0.5 m cells)
q = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); px, pz, py, pc = q['x'].astype(float), q['z'].astype(float), q['y'].astype(float), q['cls']
GR = 0.5; nx, nz = int(round((x1 - x0) / GR)), int(round((z1 - z0) / GR)); ci = ((px - x0) / GR).astype(int); cj = ((pz - z0) / GR).astype(int); inb = (ci >= 0) & (ci < nx) & (cj >= 0) & (cj < nz); key = cj * nx + ci
import roadmesh_rs as RS
k2 = inb & (pc == 2); HG = RS.cell_quantiles(np.ascontiguousarray(key[k2], np.int64), np.ascontiguousarray(py[k2], float), nx * nz, [0.5])[:, 0].reshape(nz, nx)
glo, ghi = np.nanpercentile(HG, 1), np.nanpercentile(HG, 99); SD.write_png('s0_scan_ground.png', SD.ramp_rgba(HG, glo, ghi, 'viridis'))
def has(c): return np.bincount(key[inb & (pc == c)], minlength=nx * nz).reshape(nz, nx) > 0
h17, h2, h1, h7 = has(17), has(2), has(1), has(7)
CLS = [('deck points (class 17)', '#f0a13c', h17), ('ground points (class 2)', '#4e9be6', h2 & ~h17), ('unclassified only (class 1: roofs, cars, trees...)', '#7d8794', h1 & ~h2 & ~h17), ('noise only (class 7)', '#e0505a', h7 & ~h1 & ~h2 & ~h17)]
img = np.zeros((nz, nx, 4), np.uint8)
for _, col, mk in CLS[::-1]: img[mk] = [int(col[1:3], 16), int(col[3:5], 16), int(col[5:7], 16), 255]
SD.write_png('s0_scan_classes.png', img)
cnt = np.bincount(key[inb], minlength=nx * nz).reshape(nz, nx) / (GR * GR); dens = np.where(cnt > 0, np.log10(np.maximum(cnt, 1e-9)), np.nan)
SD.write_png('s0_scan_density.png', SD.ramp_rgba(dens, 0.0, float(np.nanpercentile(dens, 99.5)), 'magma'))
SD.stage({'id': 's0-raw', 'title': 'Raw sources', 'script': 'surface/common.py (osm_ways, fetch_layer) + 2017 band / points',
          'what': "The inputs as they arrive, nothing changed: OpenStreetMap road centre lines with their bridge / tunnel / layer tags, the city's 2022 roadbed, median and sidewalk outlines, the 2017 terrain model (DEM, 1 m cells) and the 2017 lidar points, shown here as 0.5 m cells.",
          'layers': [{'id': 'osm', 'title': 'OSM ways by highway class', 'type': 'lines', 'file': 's0_osm.json', 'on': True},
                     {'id': 'osm_tags', 'title': 'OSM bridge / tunnel / layer tags', 'type': 'lines', 'file': 's0_osm_tags.json', 'on': False},
                     {'id': 'roadbed', 'title': 'City roadbed (2022)', 'type': 'polys', 'file': 's0_city_roadbed.json', 'on': True},
                     {'id': 'median', 'title': 'City medians (2022)', 'type': 'polys', 'file': 's0_city_median.json', 'on': True},
                     {'id': 'sidewalk', 'title': 'City sidewalks (2022)', 'type': 'polys', 'file': 's0_city_sidewalk.json', 'on': False},
                     {'id': 'dem', 'title': 'DEM 2017 (hillshade, tinted by height)', 'type': 'image', 'file': 's0_dem.png', 'box': SD.R(dbox), 'on': False, 'ramp': {'min': round(float(lo), 1), 'max': round(float(hi), 1), 'unit': 'm'}},
                     {'id': 'scan_ground', 'title': 'Scan: ground height (median of class-2 points per 0.5 m cell)', 'type': 'image', 'file': 's0_scan_ground.png', 'box': BOX, 'on': False, 'ramp': {'min': round(float(glo), 1), 'max': round(float(ghi), 1), 'unit': 'm'}},
                     {'id': 'scan_classes', 'title': 'Scan: point classes per cell (deck-class mask)', 'type': 'image', 'file': 's0_scan_classes.png', 'box': BOX, 'on': False, 'legend': [{'label': l, 'color': c} for l, c, _ in CLS]},
                     {'id': 'scan_density', 'title': 'Scan: point density (log10 points / m2)', 'type': 'image', 'file': 's0_scan_density.png', 'box': BOX, 'on': False, 'ramp': {'min': 0.0, 'max': round(float(np.nanpercentile(dens, 99.5)), 2), 'unit': 'log10 pts/m2'}}],
          'stats': {'osm_ways': len(ways), 'osm_tagged': len(tg_it), 'points': int(len(px)), 'points_by_class': {str(int(c)): int(n) for c, n in zip(*np.unique(pc, return_counts=True))}, 'city_m2': {k: round(v.area) for k, v in CITY.items()}}})

# ---- s1: the rm9 scan mesh (two sheets; vertices split per outline material so kerbs are steps)
z = np.load(RM9 / f'rm9_{A}.npz'); VS, TS, CS, off = [], [], [], 0
for sheet in ('ground', 'deck'):
    if f'{sheet}_X' not in z: continue
    X, Y, T, tc = z[f'{sheet}_X'], z[f'{sheet}_Y'], z[f'{sheet}_T'], z[f'{sheet}_tc']
    kv = T.astype(np.int64) * 8 + tc[:, None]; u, inv = np.unique(kv, return_inverse=True); inv = inv.reshape(T.shape)
    vv, vc = u // 8, u % 8; hh = Y[vv, vc - 1]; ok = np.all(np.isfinite(hh[inv]), 1)
    VS.append(np.c_[X[vv, 0], hh, X[vv, 1]]); TS.append(inv[ok] + off); CS.append((tc[ok] - 1) if sheet == 'ground' else np.full(int(ok.sum()), 4)); off += len(u)
V = np.vstack(VS); V[~np.isfinite(V[:, 1]), 1] = 0.0
SD.write_mesh('s1_rm9', V, np.vstack(TS), np.concatenate(CS), {0: {'label': 'ground sheet: roadbed', 'color': '#5a6b7d'}, 1: {'label': 'ground sheet: sidewalk', 'color': '#c8bfa4'}, 2: {'label': 'ground sheet: median', 'color': '#5f9e55'},
                                                                3: {'label': 'ground sheet: other paved (deck points / transport structures outline)', 'color': '#3a6ea5'}, 4: {'label': 'deck sheet', 'color': '#f0a13c'}})
O = pickle.loads((RM9 / f'rm9_{A}_outlines.pkl').read_bytes()); items = []
for k, nm in (('rb', 'roadbed'), ('md', 'median'), ('sw', 'sidewalk'), ('up', 'other paved')):
    if k in O: items += SD.poly_items(O[k], nm, f'{k}')
SD.wjson('s1_outlines.json', {'items': items, 'cats': {'roadbed': '#5a6b7d', 'median': '#5f9e55', 'sidewalk': '#c8bfa4', 'other paved': '#3a6ea5'}})
ch = []
if 'rb' in O:
    _bx = shapely.box(*BOX); RB9, RBC = O['rb'].intersection(_bx).buffer(0), CITY['roadbed'].intersection(_bx).buffer(0)   # (inside the area box: the city layer is fetched 20 m wider)
    ch += SD.poly_items(RB9.difference(RBC).buffer(0), 'roadbed added (kerb moved outward / model ground roads)', 'ca')
    ch += SD.poly_items(RBC.difference(RB9).buffer(0), 'roadbed removed (kerb moved inward / trimmed by the model)', 'cr')
SD.wjson('s1_outline_changes.json', {'items': ch, 'cats': {'roadbed added (kerb moved outward / model ground roads)': '#62c4b8', 'roadbed removed (kerb moved inward / trimmed by the model)': '#e0505a'}})
cc = np.concatenate(CS)
SD.stage({'id': 's1-scan', 'title': 'Scan mesh (rm9)', 'script': 'roadmesh/rm9_points.py (existing output, RM9_MODEL=1 pass)',
          'what': "Keeps the lidar points inside the pavement outlines that lie on the road surface - ground and deck points, plus unclassified points within 10 cm of those surfaces; anything more than 15 cm off a 1 m robust surface is dropped - and meshes them as two sheets, ground and deck, refining until every kept point is within 5 cm. The city outlines' kerb lines are first moved onto the kerb step the points show; on this pass (RM9_MODEL=1, as run_model.sh runs it) the deck sheet is also meshed inside the previous road model's deck outlines, so this 'measured' mesh already depends on an earlier rm33 run.",
          'layers': [{'id': 'mesh', 'title': 'Scan mesh: ground / deck sheets', 'type': 'mesh', 'file': 's1_rm9.json', 'on': True},
                     {'id': 'outlines', 'title': 'Outlines rm9 meshed in (kerb-snapped)', 'type': 'polys', 'file': 's1_outlines.json', 'on': False},
                     {'id': 'changes', 'title': 'Roadbed: rm9 outline vs city outline', 'type': 'polys', 'file': 's1_outline_changes.json', 'on': False}],
          'stats': {'triangles': {'ground': int((cc < 4).sum()), 'deck': int((cc == 4).sum())}, 'roadbed_added_m2': round(RB9.difference(RBC).area) if 'rb' in O else None, 'roadbed_removed_m2': round(RBC.difference(RB9).area) if 'rb' in O else None, 'city_roadbed_in_box_m2': round(RBC.area) if 'rb' in O else None}})
print(A, 'raw + rm9 dumped to', SD.DIR)
