#!/usr/bin/env python3
"""Stage 0 (sources) of the NYC roads rebuild: fetch the citywide inputs once, so later stages never touch the network.

    <venv python> tools/proto/city/fetch_city.py vectors         # NYC Open Data layers -> city/vec/  (then VECTORS_READY)
    <venv python> tools/proto/city/fetch_city.py dem             # NOAA 2017 bare-earth DEM, 4 ft overview -> city/dem/
    <venv python> tools/proto/city/fetch_city.py points-sample   # size projection for the points on ~20 tiles
    <venv python> tools/proto/city/fetch_city.py points          # EPT points near structures -> city/pts/
    <venv python> tools/proto/city/fetch_city.py status

Everything is resumable (what is on disk is skipped; every file is written to a temp name and renamed) and recorded in
city/manifest.json. Readers: city.py. Layout and sources: README.md. Network: curl, generic User-Agent, bounded pools.
"""
import gzip, io, json, math, os, subprocess, sys, time, concurrent.futures as cf
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'surface')); sys.path.insert(0, str(HERE))
import common as C  # noqa: E402  (game frame: ll2game / game2ll)
import city  # noqa: E402

ROOT = city.ROOT
UA = 'Mozilla/5.0 (compatible; geodata-fetch/1.0)'
SODA = 'https://data.cityofnewyork.us'
PLAN = ['source_id', 'feat_code', 'sub_code', 'status']
CSCL = ['physicalid', 'globalid', 'objectid', 'full_street_name', 'stname_label', 'rw_type', 'from_level_code', 'to_level_code',
        'number_travel_lanes', 'number_park_lanes', 'number_total_lanes', 'trafdir', 'segment_type', 'status', 'streetwidth',
        'streetwidth_irr', 'posted_speed', 'boroughcode', 'carto_display_level', 'bike_lane', 'bike_trafdir', 'truck_route_type',
        'nonped', 'fcc', 'rwjurisdiction', 'snow_priority', 'l_blockfaceid', 'r_blockfaceid', 'segmentlength', 'b5sc',
        'created_date', 'modified_date']
VEC = {  # name: (Socrata id, fields kept)  - order = fetch order
    'borough': ('gthc-hcne', ['borocode', 'boroname']),
    'borough_water': ('wh2p-dxnf', ['borocode', 'boroname']),
    'roadbed': ('i36f-5ih7', PLAN), 'median': ('ees7-4ufv', PLAN + ['street_nam']), 'sidewalk': ('52n9-sdep', PLAN),
    'transport_struct': ('r9cu-9r7b', PLAN + ['name']), 'cscl': ('inkn-q76z', CSCL),
    'curb': ('5xvt-8cbk', PLAN), 'retaining_wall': ('s2pi-ccum', PLAN), 'railroad_struct': ('dwer-xbgx', PLAN),
    'pavement_edge': ('vs44-rznx', PLAN + ['blockf_id', 'conflated']),
    'bike': ('mzxg-pwib', ['segmentid', 'bikeid', 'status', 'boro', 'street', 'onoffst', 'facilitycl', 'allclasses', 'bikedir',
                           'lanecount', 'ft_facilit', 'tf_facilit', 'ft2facilit', 'tf2facilit', 'instdate', 'ret_date']),
}
PAGE = 5000
WHOLE = {'borough', 'borough_water'}  # (stored as one all.npz, not tiled: a few huge polygons)

def log(*a): print(time.strftime('%H:%M:%S'), *a, flush=True)

def curl(url, rng=None, tries=6, max_time=600, short_ok=False):
    a = ['curl', '-sSf', '-A', UA, '--max-time', str(max_time), '--connect-timeout', '30']
    if rng: a += ['-r', f'{rng[0]}-{rng[1] - 1}']
    for k in range(tries):
        r = subprocess.run(a + [url], capture_output=True)
        if r.returncode == 0 and (rng is None or short_ok or len(r.stdout) == rng[1] - rng[0]): return r.stdout
        if k == tries - 1: raise RuntimeError(f'curl {r.returncode} {url} {rng} {r.stderr[:200]!r}')
        time.sleep(min(120, 3 * 2 ** k))

def atomic_write(p, data):
    p = Path(p); p.parent.mkdir(parents=True, exist_ok=True)
    t = p.with_name(p.name + f'.{os.getpid()}.tmp'); t.write_bytes(data); t.replace(p)

def save_npz(p, **arrs):
    b = io.BytesIO(); np.savez_compressed(b, **arrs); atomic_write(p, b.getvalue())

def du(p):
    p = Path(p)
    if p.is_file(): return p.stat().st_size
    return sum(q.stat().st_size for q in p.rglob('*') if q.is_file()) if p.exists() else 0

def man_update(key, entry):
    m = city.manifest(); m.setdefault(key.split('/')[0], {})
    if '/' in key: m[key.split('/')[0]][key.split('/')[1]] = entry
    else: m[key] = entry
    atomic_write(ROOT / 'manifest.json', json.dumps(m, indent=1).encode())

# ======================= vectors =======================
def soda_meta(sid):
    v = json.loads(curl(f'{SODA}/api/views/{sid}.json'))
    n = int(json.loads(curl(f'{SODA}/resource/{sid}.json?$select=count(*)'))[0]['count'])
    return {'dataset_id': sid, 'dataset_name': v.get('name'), 'rows_updated_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(v.get('rowsUpdatedAt', 0))),
            'source_url': f'{SODA}/resource/{sid}.geojson', 'page_url': f'{SODA}/d/{sid}', 'rows_source': n}

def fetch_pages(name):
    import urllib.parse
    sid, fields = VEC[name]; meta = soda_meta(sid); d = ROOT / 'raw' / name
    offs = list(range(0, meta['rows_source'], PAGE)); nbytes = [0]
    def one(off):
        p = d / f'p{off:07d}.geojson.gz'
        if p.exists(): return
        q = urllib.parse.urlencode({'$select': ','.join(['the_geom'] + fields), '$limit': PAGE, '$offset': off, '$order': ':id'})
        b = curl(f'{SODA}/resource/{sid}.geojson?{q}'); j = json.loads(b); assert 'features' in j, b[:300]
        assert len(j['features']) == PAGE or off + PAGE >= meta['rows_source'], (name, off, len(j['features']))
        nbytes[0] += len(b); atomic_write(p, gzip.compress(b, 6))
    with cf.ThreadPoolExecutor(4) as ex: list(ex.map(one, offs))
    meta['bytes_downloaded_this_run'] = nbytes[0]; meta['pages'] = len(offs)
    return meta, [d / f'p{o:07d}.geojson.gz' for o in offs]

def parts_of(geom):
    t, c = geom['type'], geom['coordinates']
    if t == 'Polygon': return 0, [c]
    if t == 'MultiPolygon': return 0, list(c)
    if t == 'LineString': return 1, [[c]]
    if t == 'MultiLineString': return 1, [[l] for l in c]
    return None, []

def build_layer(name, pages, meta):
    import shapely
    from shapely.geometry import shape
    sid, fields = VEC[name]
    feats = []
    for p in pages: feats += json.loads(gzip.decompress(p.read_bytes()))['features']
    n_src = len(feats)
    scope = None if name.startswith('borough') else city.scope(True)
    if scope is not None: shapely.prepare(scope)
    recs = []  # (kind, [[ring arrays]], props, bbox)
    for f in feats:
        g = f.get('geometry')
        if not g: continue
        kind, ps = parts_of(g)
        if kind is None: continue
        rings_ll = [[np.asarray(r, float)[:, :2] for r in part if len(r)] for part in ps]
        rings_ll = [part for part in rings_ll if part]
        if not rings_ll: continue  # (empty geometry)
        allc = np.concatenate([r for part in rings_ll for r in part])
        x, z = C.ll2game(allc[:, 0], allc[:, 1]); xz = np.round(np.stack([x, z], 1), 2)
        out, k = [], 0
        for part in rings_ll:
            pr = []
            for r in part: pr.append(xz[k:k + len(r)]); k += len(r)
            out.append(pr)
        bb = (xz[:, 0].min(), xz[:, 1].min(), xz[:, 0].max(), xz[:, 1].max())
        pr = f.get('properties') or {}
        recs.append((kind, out, {k_: pr.get(k_) for k_ in fields}, bb, g))
    n_geom = len(recs)
    if scope is not None:
        boxes = shapely.box(*np.array([r[3] for r in recs]).T)
        inside = shapely.contains(scope, boxes); hit = shapely.intersects(scope, boxes)
        keep = inside.copy()
        for i in np.nonzero(hit & ~inside)[0]:
            g = recs[i][4]
            try: keep[i] = scope.intersects(shape_game(recs[i]))
            except Exception: keep[i] = True
        recs = [r for r, k in zip(recs, keep) if k]
    # tiles
    tiles = {}
    for fid, r in enumerate(recs):
        x0, z0, x1, z1 = r[3]
        if name in WHOLE: tiles.setdefault('all', []).append(fid); continue
        for t in city._tiles((x0, z0, x1, z1), city.VT): tiles.setdefault(t, []).append(fid)
    d = ROOT / 'vec' / name
    tmpd = ROOT / 'vec' / f'.{name}.{os.getpid()}.tmp'; tmpd.mkdir(parents=True, exist_ok=True)
    for key, fids in tiles.items():
        xy, ring, part_ring, feat_part, kinds, bbs, props = [], [0], [0], [0], [], [], []
        for fid in fids:
            kind, parts, pr, bb, _ = recs[fid]
            for part in parts:
                for rr in part: xy.append(rr); ring.append(ring[-1] + len(rr))
                part_ring.append(len(ring) - 1)
            feat_part.append(len(part_ring) - 1); kinds.append(kind); bbs.append(bb); props.append(pr)
        np.savez_compressed(tmpd / ('all.npz' if key == 'all' else f't_{key[0]}_{key[1]}.npz'), xy=np.concatenate(xy).astype(np.float32), ring=np.array(ring, np.int32),
                            part_ring=np.array(part_ring, np.int32), feat_part=np.array(feat_part, np.int32), fid=np.array(fids, np.int32),
                            kind=np.array(kinds, np.uint8), bbox=np.array(bbs, np.float32), props=np.frombuffer(json.dumps(props).encode(), np.uint8))
    if d.exists():
        old = ROOT / 'vec' / f'.{name}.old.{os.getpid()}'; d.rename(old); tmpd.rename(d)
        import shutil; shutil.rmtree(old)
    else: tmpd.rename(d)
    city._vtile.cache_clear()
    meta.update({'fields': fields, 'rows_fetched': n_src, 'with_geometry': n_geom, 'kept_in_scope': len(recs), 'tiles': len(tiles),
                 'bytes_stored': du(d), 'bytes_raw_pages': du(ROOT / 'raw' / name), 'fetched_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                 'kinds': {('poly', 'line')[k]: sum(1 for r in recs if r[0] == k) for k in (0, 1)}})
    return recs, meta

def shape_game(r):
    from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString
    kind, parts = r[0], r[1]
    if kind == 0: return MultiPolygon([Polygon(p[0], p[1:]) for p in parts if len(p[0]) >= 3])
    return MultiLineString([p[0] for p in parts if len(p[0]) >= 2])

def write_scope(name, recs):
    from shapely.geometry import mapping
    from shapely.ops import unary_union
    g = unary_union([shape_game(r).buffer(0) for r in recs])
    atomic_write(ROOT / ('scope_water.json' if name == 'borough_water' else 'scope_land.json'),
                 json.dumps({'type': 'Feature', 'properties': {'frame': 'game (x, z m)', 'source': VEC[name][0], 'boroughs': [r[2] for r in recs]},
                             'geometry': mapping(g)}).encode())
    city.scope.cache_clear()

def vectors(only=None):
    m = city.manifest().get('vectors', {})
    for name in VEC:
        if only and name not in only: continue
        if name in m and m[name].get('complete') and (ROOT / 'vec' / name).exists(): log('skip', name); continue
        t0 = time.time(); log('fetch', name)
        meta, pages = fetch_pages(name)
        recs, meta = build_layer(name, pages, meta)
        if name.startswith('borough'): write_scope(name, recs)
        meta['complete'] = True; meta['seconds'] = round(time.time() - t0, 1); man_update(f'vectors/{name}', meta)
        log('done', name, {k: meta[k] for k in ('rows_source', 'rows_fetched', 'kept_in_scope', 'tiles', 'bytes_stored')})
    nbi = C.CACHE / 'nbi' / 'NY2025.txt'
    if nbi.exists():
        lines = nbi.read_text(errors='replace').splitlines()
        man_update('vectors/nbi', {'path': str(nbi), 'bytes': nbi.stat().st_size, 'records': len(lines) - 1, 'source_url': 'https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/NY25.txt',
                                   'dataset': 'FHWA National Bridge Inventory 2025, New York (delimited)', 'file_mtime': time.strftime('%Y-%m-%d', time.localtime(nbi.stat().st_mtime)), 'complete': True,
                                   'note': 'not copied or reprojected; read it from path'})

# ======================= DEM =======================
S3 = 'https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/'
DEMURL = S3 + 'dem/NYC_topobathy_BE_DEM_2017_9307/'
FT = 0.3048006096012192
OVR = 2  # page index of the 4 ft overview (0: 1 ft, 1: 2 ft, 2: 4 ft)

def tf():
    from pyproj import Transformer
    return (Transformer.from_crs('EPSG:4326', 'EPSG:6539', always_xy=True), Transformer.from_crs('EPSG:6539', 'EPSG:4326', always_xy=True),
            Transformer.from_crs('EPSG:4326', 'EPSG:6347', always_xy=True), Transformer.from_crs('EPSG:6347', 'EPSG:4326', always_xy=True))

def vrt():
    import re
    p = ROOT / 'raw' / 'dem' / 'dem.vrt'
    if not p.exists(): atomic_write(p, curl(DEMURL + 'NYC_topobathy_BE_DEM_2017_m9307_EPSG-6539.vrt'))
    t = p.read_text(); gt = [float(v) for v in re.search(r'<GeoTransform>([^<]*)', t).group(1).split(',')]
    return [(m.group(1), gt[0] + int(m.group(2)), gt[3] - int(m.group(3)), int(m.group(4)), int(m.group(5)))
            for m in re.finditer(r'<SourceFilename[^>]*>([^<]*)</SourceFilename>.*?<DstRect xOff="(\d+)" yOff="(\d+)" xSize="(\d+)" ySize="(\d+)"', t, re.S)]

class COG:
    """one COG's 4 ft overview page: internal tiles fetched by range and cached raw (deflate as served)"""
    def __init__(self, name):
        import tifffile
        self.name, self.url = name, DEMURL + name
        hp = ROOT / 'raw' / 'dem' / f'{name}.head'
        if not hp.exists(): atomic_write(hp, curl(self.url, (0, 1 << 20), short_ok=True))
        t = tifffile.TiffFile(io.BytesIO(hp.read_bytes() + b'\0' * 16)); p0 = t.pages[0]; self.level = min(OVR, len(t.pages) - 1); p = t.pages[self.level]  # (a small file may have fewer overviews: its finest-available <= 4 ft level)
        self.W0, self.H0 = p0.imagewidth, p0.imagelength; tp = p0.tags['ModelTiepointTag'].value; self.X0, self.Y0 = tp[3], tp[4]
        self.W, self.H, self.tw, self.th = p.imagewidth, p.imagelength, p.tilewidth, p.tilelength
        self.sx, self.sy = self.W0 / self.W, self.H0 / self.H  # ft per overview pixel (GDAL: base size / overview size)
        self.off, self.cnt, self.page = p.dataoffsets, p.databytecounts, p; self.ntx = math.ceil(self.W / self.tw); self.nty = math.ceil(self.H / self.th)
        self.mem = {}
    def tile_bounds(self, tx, ty):  # ft: x0, y_top, x1, y_bottom
        return (self.X0 + tx * self.tw * self.sx, self.Y0 - ty * self.th * self.sy, self.X0 + (tx + 1) * self.tw * self.sx, self.Y0 - (ty + 1) * self.th * self.sy)
    def raw(self, tx, ty):
        k = ty * self.ntx + tx; o, c = self.off[k], self.cnt[k]
        if not c: return None
        p = ROOT / 'raw' / 'dem' / 'ovr' / f'{self.name}.t{tx}_{ty}'
        if not p.exists(): atomic_write(p, curl(self.url, (o, o + c)))
        return p
    def tile(self, tx, ty):
        if (tx, ty) in self.mem: return self.mem[(tx, ty)]
        a = None
        if 0 <= tx < self.ntx and 0 <= ty < self.nty:
            p = self.raw(tx, ty)
            if p is not None:
                a = np.asarray(self.page.decode(p.read_bytes(), ty * self.ntx + tx)[0], np.float32).reshape(self.th, self.tw).copy(); a[a < -1e30] = np.nan
        self.mem[(tx, ty)] = a; return a
    def sample(self, X, Y):
        """bilinear at ft coords (NaN outside / nodata); pixel centres at X0 + (c + 0.5) * sx"""
        c = (X - self.X0) / self.sx - 0.5; r = (self.Y0 - Y) / self.sy - 0.5; c0 = np.floor(c).astype(int); r0 = np.floor(r).astype(int)
        fc, fr = c - c0, r - r0; v = np.zeros(X.shape); wsum = np.zeros(X.shape)
        for dc, dr, w in ((0, 0, (1 - fc) * (1 - fr)), (1, 0, fc * (1 - fr)), (0, 1, (1 - fc) * fr), (1, 1, fc * fr)):
            cc, rr = c0 + dc, r0 + dr; vv = np.full(X.shape, np.nan)
            tx, ty = cc // self.tw, rr // self.th
            for k in set(zip(tx.tolist(), ty.tolist())):
                m = (tx == k[0]) & (ty == k[1]); t = self.tile(*k)
                if t is not None: vv[m] = t[rr[m] - k[1] * self.th, cc[m] - k[0] * self.tw]
            ok = ~np.isnan(vv); v[ok] += vv[ok] * w[ok]; wsum[ok] += w[ok]
        out = np.where(wsum > 0.5, v / np.maximum(wsum, 1e-9), np.nan)  # (renormalised at a nodata edge; > half the weight needed)
        return out

def dem_tiles_wanted():
    import shapely
    sc = city.scope(True).buffer(100); shapely.prepare(sc); b = sc.bounds
    out = [t for t in city._tiles(b, city.DT) if sc.intersects(shapely.box(t[0] * city.DT, t[1] * city.DT, (t[0] + 1) * city.DT, (t[1] + 1) * city.DT))]
    return out, sc

def dem_run(only=None):
    """only: a list of game tiles to build (a test; overview tiles are then fetched on demand and the manifest is not written)"""
    import shapely
    g2s, *_ = tf(); files = vrt(); tiles, sc = dem_tiles_wanted(); n = int(city.DT / city.DRES)
    cogs = {f: COG(f) for f, *_ in files}
    # 1) raw overview tiles needed: those meeting the scope (+100 m), in parallel (8 connections to S3)
    need = []
    from shapely.ops import transform as stf
    scf = stf(lambda x, z: g2s.transform(*C.game2ll(np.asarray(x), np.asarray(z))), sc.simplify(20)); shapely.prepare(scf)
    for f, cg in cogs.items():
        for ty in range(cg.nty):
            for tx in range(cg.ntx):
                x0, yt, x1, yb = cg.tile_bounds(tx, ty)
                if cg.cnt[ty * cg.ntx + tx] and scf.intersects(shapely.box(x0, yb, x1, yt)): need.append((f, tx, ty))
    total = sum(int(cogs[f].cnt[ty * cogs[f].ntx + tx]) for f, tx, ty in need)
    log(f'dem: {len(tiles)} game tiles; {len(need)} overview tiles over the scope, {total / 1e6:.0f} MB')
    done = [0]
    def get(k):
        cogs[k[0]].raw(k[1], k[2]); done[0] += 1
        if done[0] % 200 == 0: log(f'dem raw {done[0]}/{len(need)}')
    if only is None:
        with cf.ThreadPoolExecutor(8) as ex: list(ex.map(get, need))
    else: tiles = [t for t in tiles if t in only]
    log('dem raw complete')
    # 2) game tiles
    ext = {f: (x0, y0 - h, x0 + w, y0) for f, x0, y0, w, h in files}
    for k, (ti, tj) in enumerate(tiles):
        p = ROOT / 'dem' / f't_{ti}_{tj}.npz'
        if p.exists(): continue
        gx = ti * city.DT + (np.arange(n) + 0.5) * city.DRES; gz = tj * city.DT + (np.arange(n) + 0.5) * city.DRES
        X, Z = np.meshgrid(gx, gz); lon, lat = C.game2ll(X.ravel(), Z.ravel()); SX, SY = g2s.transform(lon, lat)
        h = np.full(SX.shape, np.nan)
        inside = shapely.contains_xy(sc, X.ravel(), Z.ravel())
        for f, (a, b_, c_, d_) in ext.items():
            m = inside & np.isnan(h) & (SX >= a) & (SX < c_) & (SY >= b_) & (SY < d_)
            if m.any(): h[m] = cogs[f].sample(SX[m], SY[m]) * FT
        for cg in cogs.values(): cg.mem.clear()
        hh = np.where(np.isnan(h), -32768, np.clip(np.round(h * 100), -32767, 32767)).astype(np.int16).reshape(n, n)
        if (hh != -32768).any(): save_npz(p, h=hh)
        else: atomic_write(p.with_suffix('.empty'), b'')
        if k % 20 == 0: log(f'dem tile {k + 1}/{len(tiles)}')
    if only is not None: return
    man_update('dem', {'source_url': DEMURL, 'dataset': 'NOAA NOS 2017 NYC topobathy LiDAR bare-earth DEM (Digital Coast id 9307), 1 ft COGs, EPSG:6539 ftUS, NAVD88 (GEOID12B per NOAA) ftUS',
                       'level_used': '4 ft overview (COG page 2), bilinear to a 1.25 m game grid', 'storage': 'dem/t_<i>_<j>.npz: h int16 cm NAVD88 m*100, -32768 nodata; 1600x1600 px per 2 km tile',
                       'cog_files': len(files), 'overview_tiles': len(need), 'overview_bytes': total, 'game_tiles': len(list((ROOT / 'dem').glob('t_*.npz'))),
                       'game_tiles_empty': len(list((ROOT / 'dem').glob('t_*.empty'))), 'bytes_stored': du(ROOT / 'dem'), 'bytes_raw': du(ROOT / 'raw' / 'dem'),
                       'fetched_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'complete': True})
    log('dem complete')

# ======================= points =======================
EPT = S3 + 'entwine/geoid18/9306/'
PCLS = (1, 2, 17)
BUF = 30.0
BLOCK = 2            # work unit: BLOCK x BLOCK point tiles (1 km): the EPT nodes over a block are fetched once
CACHE_DEPTH = 7      # nodes this shallow (>= 371 m wide) are shared by many blocks: kept on disk (class-filtered npz)
OLD_LAZ = C.CACHE / '2017' / 'ept' / 'n'  # (the per-area fetches' nodes: reused, not re-downloaded)

def struct_mask():
    """structure zones in the game frame: OSM driveable ways tagged bridge/tunnel/covered or layer != 0, buffered 30 m, plus the
    planimetric transportation-structure polygons; within the scope. Cached as pts/zones.json (shapely mapping, game frame)."""
    import shapely
    from shapely.geometry import LineString, shape, mapping
    p = ROOT / 'pts' / 'zones.json'
    if p.exists(): return shape(json.loads(p.read_text()))
    DRIVE = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary',
             'tertiary_link', 'unclassified', 'residential', 'living_street', 'service', 'road', 'busway'}
    d = json.load(open(Path.home() / '.cache/skywright-real/nyc/osm/ways.json')); lines = []
    for e in d['elements']:
        tg = e.get('tags', {})
        if tg.get('highway') not in DRIVE: continue
        try: lay = float(str(tg.get('layer', '0')).split(';')[0])
        except ValueError: lay = 0
        if not (tg.get('bridge') not in (None, 'no') or tg.get('tunnel') not in (None, 'no') or tg.get('covered') not in (None, 'no') or lay != 0): continue
        g = e.get('geometry') or []
        if len(g) < 2: continue
        x, z = C.ll2game([q['lon'] for q in g], [q['lat'] for q in g]); lines.append(LineString(np.stack([x, z], 1)))
    zo = shapely.buffer(np.array(lines, object), BUF, quad_segs=4)
    ts = [g.buffer(0) for g, _ in city.shapes('transport_struct')]
    z = shapely.union_all(np.array(list(zo) + ts, object)).intersection(city.scope(True))
    atomic_write(p, json.dumps(mapping(z)).encode())
    atomic_write(ROOT / 'pts' / 'zones_info.json', json.dumps({'osm_ways': len(lines), 'transport_struct': len(ts), 'km2': z.area / 1e6}).encode())
    return z

def cached_get(key, url):
    p = ROOT / 'raw' / key
    if p.exists(): return p.read_bytes()
    b = curl(url); atomic_write(p, b); return b

def node_box(B, k):
    D, X, Y, Z = map(int, k.split('-')); w = (B[3] - B[0]) / 2 ** D
    return B[0] + X * w, B[1] + Y * w, B[0] + (X + 1) * w, B[1] + (Y + 1) * w

class PointJob:
    def __init__(self, maxdepth=None):
        import shapely
        self.g2s, self.s2g, self.g2u, self.u2g = tf(); self.zones = struct_mask(); shapely.prepare(self.zones)
        self.B, self.hier, self.maxdepth = None, None, maxdepth
    def blocks(self):
        """{block (bi, bj): [point tiles meeting the zones]}"""
        import shapely
        out = {}
        for t in city._tiles(self.zones.bounds, city.PT):
            if self.zones.intersects(shapely.box(t[0] * city.PT, t[1] * city.PT, (t[0] + 1) * city.PT, (t[1] + 1) * city.PT)):
                out.setdefault((t[0] // BLOCK, t[1] // BLOCK), []).append(t)
        return out
    def hier_get(self, k):
        if self.B is None:
            self.B = json.loads(cached_get('ept/ept.json', EPT + 'ept.json'))['bounds']
            self.hier = json.loads(cached_get('ept/h-0-0-0-0.json', EPT + 'ept-hierarchy/0-0-0-0.json'))
        v = self.hier.get(k)
        if v == -1: self.hier.update(json.loads(cached_get(f'ept/h-{k}.json', EPT + f'ept-hierarchy/{k}.json'))); v = self.hier.get(k)
        return v
    def zone_utm(self, geom_game):
        from shapely.ops import transform as stf
        return stf(lambda x, z: self.g2u.transform(*C.game2ll(np.asarray(x), np.asarray(z))), geom_game.simplify(1.0))
    def nodes_for(self, poly_utm):
        """[(key, points)] of the EPT nodes whose xy box meets the UTM polygon"""
        import shapely
        shapely.prepare(poly_utm); want, stack = [], ['0-0-0-0']
        while stack:
            k = stack.pop(); c = self.hier_get(k)
            if c is None: continue
            if not poly_utm.intersects(shapely.box(*node_box(self.B, k))): continue
            D, X, Y, Z = map(int, k.split('-'))
            if self.maxdepth is not None and D > self.maxdepth: continue
            if c > 0: want.append((k, c))
            for dx in (0, 1):
                for dy in (0, 1):
                    for dz in (0, 1): stack.append(f'{D + 1}-{2 * X + dx}-{2 * Y + dy}-{2 * Z + dz}')
        return want
    def node(self, k):
        """a node's points kept to classes 1/2/17: (dict X, Y UTM m, Z m, cls, rn), bytes downloaded. Shallow nodes cached on disk."""
        D = int(k.split('-')[0]); p = ROOT / 'raw' / 'ept' / 'n' / f'{k}.npz'
        if p.exists():
            d = np.load(p); return {kk: d[kk] for kk in d.files}, 0
        import laspy
        old = OLD_LAZ / f'{k}.laz'
        if old.exists(): b, n = old.read_bytes(), 0
        else: b = curl(EPT + f'ept-data/{k}.laz'); n = len(b)
        las = laspy.read(io.BytesIO(b)); cl = np.asarray(las.classification); m = np.isin(cl, PCLS)
        d = {'X': np.asarray(las.x)[m], 'Y': np.asarray(las.y)[m], 'Z': np.asarray(las.z)[m].astype(np.float32), 'cls': cl[m].astype(np.uint8),
             'rn': (np.asarray(las.return_number)[m].astype(np.uint8) & 15) | (np.asarray(las.number_of_returns)[m].astype(np.uint8) << 4)}
        if D <= CACHE_DEPTH: save_npz(p, **d)
        return d, n
    def run_block(self, tiles, pool):
        """fetch the nodes over a block's zones once; write each of its point tiles. Returns per-tile stats + block stats."""
        import shapely
        bz = self.zones.intersection(shapely.union_all([shapely.box(i * city.PT, j * city.PT, (i + 1) * city.PT, (j + 1) * city.PT) for i, j in tiles]))
        keys = self.nodes_for(self.zone_utm(bz)) if not bz.is_empty else []
        bst = {'tiles': len(tiles), 'zone_m2': round(bz.area), 'nodes': len(keys), 'node_points': sum(c for _, c in keys), 'laz_bytes': 0}
        parts = []
        for d, nb in pool.map(self.node, [k for k, _ in keys]): bst['laz_bytes'] += nb; parts.append(d)
        cat = {kk: np.concatenate([d[kk] for d in parts]) for kk in ('X', 'Y', 'Z', 'cls', 'rn')} if parts else None
        if cat is not None:
            lon, lat = self.u2g.transform(cat['X'], cat['Y']); gx, gz = C.ll2game(lon, lat)
        out = []
        for i, j in tiles:
            zt = self.zones.intersection(shapely.box(i * city.PT, j * city.PT, (i + 1) * city.PT, (j + 1) * city.PT))
            st = {'tile': [i, j], 'zone_m2': round(zt.area), 'pts_kept': 0}
            p = ROOT / 'pts' / f't_{i}_{j}.npz'
            if cat is not None and not zt.is_empty:
                m = (gx >= i * city.PT) & (gx < (i + 1) * city.PT) & (gz >= j * city.PT) & (gz < (j + 1) * city.PT)
                m[m] = shapely.contains_xy(zt, gx[m], gz[m]); st['pts_kept'] = int(m.sum())
                if m.any():
                    save_npz(p, x=np.round((gx[m] - i * city.PT) * 100).clip(0, 50000).astype(np.uint16),
                             z=np.round((gz[m] - j * city.PT) * 100).clip(0, 50000).astype(np.uint16),
                             y=np.clip(np.round(cat['Z'][m] * 100), -32767, 32767).astype(np.int16), cls=cat['cls'][m], rn=cat['rn'][m])
            st['bytes_tile'] = p.stat().st_size if p.exists() else 0; out.append(st)
        return out, bst

def points_plan(job):
    """every block's node list from the hierarchy alone (no point downloads): total node points, unique and with block re-fetch"""
    p = ROOT / 'pts' / 'plan.json'
    if p.exists(): return json.loads(p.read_text())
    import shapely
    blocks = job.blocks(); plan = {'blocks': {}, 'zones_km2': job.zones.area / 1e6}; uniq = {}
    for k, (b, tiles) in enumerate(sorted(blocks.items())):
        bz = job.zones.intersection(shapely.union_all([shapely.box(i * city.PT, j * city.PT, (i + 1) * city.PT, (j + 1) * city.PT) for i, j in tiles]))
        keys = job.nodes_for(job.zone_utm(bz)); uniq.update(keys)
        plan['blocks'][f'{b[0]},{b[1]}'] = {'tiles': tiles, 'zone_m2': bz.area, 'node_points': sum(c for _, c in keys), 'nodes': len(keys),
                                            'shallow_points': sum(c for kk, c in keys if int(kk.split('-')[0]) <= CACHE_DEPTH)}
        if k % 50 == 0: log(f'plan {k + 1}/{len(blocks)}')
    plan['unique_nodes'] = len(uniq); plan['unique_points'] = sum(uniq.values())
    plan['unique_shallow_points'] = sum(c for kk, c in uniq.items() if int(kk.split('-')[0]) <= CACHE_DEPTH)
    plan['refetch_points'] = sum(b['node_points'] - b['shallow_points'] for b in plan['blocks'].values()) + plan['unique_shallow_points']
    by = {}
    for kk, c in uniq.items(): D = kk.split('-')[0]; by[D] = by.get(D, 0) + c
    plan['unique_points_by_depth'] = by
    atomic_write(p, json.dumps(plan).encode()); return plan

def points_run(sample=None, maxdepth=None):
    import random
    job = PointJob(maxdepth); plan = points_plan(job); blocks = {tuple(map(int, k.split(','))): [tuple(t) for t in v['tiles']] for k, v in plan['blocks'].items()}
    ntiles = sum(len(v) for v in blocks.values())
    done_p = ROOT / 'pts' / 'done.json'; done = set(map(tuple, json.loads(done_p.read_text()))) if done_p.exists() else set()
    if sample:
        random.seed(638); todo = random.sample(sorted(blocks), sample); log_p = ROOT / 'pts' / 'sample.jsonl'
    else: todo = [b for b in sorted(blocks) if b not in done]; log_p = ROOT / 'pts' / 'blocks.jsonl'
    log(f'points: zones {plan["zones_km2"]:.1f} km2; {len(blocks)} blocks / {ntiles} tiles; {len(done)} blocks done; {len(todo)} to do; '
        f'node points unique {plan["unique_points"] / 1e9:.2f} G, fetched with block re-fetch {plan["refetch_points"] / 1e9:.2f} G')
    t0 = time.time(); tot = {'laz_bytes': 0, 'bytes_tile': 0, 'pts_kept': 0, 'node_points': 0, 'zone_m2': 0}
    with cf.ThreadPoolExecutor(8) as pool:
        for k, b in enumerate(todo):
            tst, bst = job.run_block(blocks[b], pool); bst['block'] = list(b); bst['seconds'] = round(time.time() - t0, 1); bst['tile_stats'] = tst
            bst['bytes_tiles'] = sum(s['bytes_tile'] for s in tst); bst['pts_kept'] = sum(s['pts_kept'] for s in tst)
            with open(log_p, 'a') as f: f.write(json.dumps(bst) + '\n')
            for kk in ('laz_bytes', 'node_points', 'zone_m2', 'pts_kept'): tot[kk] += bst[kk]
            tot['bytes_tile'] += bst['bytes_tiles']
            if not sample: done.add(b); atomic_write(done_p, json.dumps(sorted(done)).encode())
            el = time.time() - t0
            log(f'PROGRESS points block {k + 1}/{len(todo)} {b} zone {bst["zone_m2"]} m2 nodes {bst["nodes"]} kept {bst["pts_kept"]} | '
                f'run: laz {tot["laz_bytes"] / 1e9:.2f} GB, stored {tot["bytes_tile"] / 1e9:.3f} GB, node cache {du(ROOT / "raw" / "ept") / 1e9:.2f} GB, '
                f'eta {el / (k + 1) * (len(todo) - k - 1) / 3600:.1f} h')
    if sample:
        return {'blocks': len(todo), 'totals': tot, 'seconds': round(time.time() - t0)}
    man_update('points', {'source_url': EPT, 'dataset': 'NOAA NOS 2017 NYC topobathy LiDAR, EPT (Digital Coast id 9306, entwine/geoid18: NAVD88 GEOID18 m), EPSG:6347',
                          'classes': list(PCLS), 'zones': f'OSM driveable ways tagged bridge/tunnel/covered or layer != 0, buffered {BUF} m, + planimetric transportation structures, within the scope',
                          'zones_km2': round(plan['zones_km2'], 2), 'maxdepth': maxdepth, 'blocks': len(blocks), 'tiles': ntiles, 'tiles_with_points': len(list((ROOT / 'pts').glob('t_*.npz'))),
                          'storage': 'pts/t_<i>_<j>.npz (500 m): x, z uint16 cm from the tile origin, y int16 cm NAVD88, cls uint8, rn uint8 (return | nret << 4)',
                          'bytes_stored': du(ROOT / 'pts'), 'fetched_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'complete': len(done) >= len(blocks)})
    log('points complete')
    return tot, len(blocks)

def status():
    m = city.manifest()
    for k, v in m.get('vectors', {}).items(): print('vec', k, v.get('kept_in_scope', v.get('records')), v.get('bytes_stored', v.get('bytes')), v.get('rows_updated_at', ''))
    for k in ('dem', 'points'):
        if k in m: print(k, {kk: m[k][kk] for kk in m[k] if kk not in ('dataset', 'storage', 'zones')})
    print('disk', {d: du(ROOT / d) for d in ('vec', 'raw', 'dem', 'pts')}, 'total', du(ROOT))

if __name__ == '__main__':
    import warnings; warnings.filterwarnings('ignore', category=DeprecationWarning)
    os.nice(5)
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'status'
    if cmd == 'vectors':
        vectors(sys.argv[2:] or None)
        log('vectors complete' if all((ROOT / 'vec' / n).exists() for n in VEC) else 'vectors incomplete')  # (VECTORS_READY: written by hand after the reader check)
    elif cmd == 'dem': dem_run([tuple(map(int, t.split(','))) for t in sys.argv[2:]] or None)
    elif cmd == 'points-sample': print(json.dumps(points_run(sample=int(sys.argv[2]) if len(sys.argv) > 2 else 20)))
    elif cmd == 'points': points_run(maxdepth=int(os.environ['MAXDEPTH']) if os.environ.get('MAXDEPTH') else None)
    else: status()
