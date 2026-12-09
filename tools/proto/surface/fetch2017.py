#!/usr/bin/env python3
"""Fetch the 2017 NYC topobathy LiDAR products for an area's ROAD BAND only, counting every byte (#638 download filtering).

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/fetch2017.py [A B]

Sources (NOAA Digital Coast, public S3, range reads; the NYS image service elevation.its.ny.gov resets connections from here):
  DEM  dem/NYC_topobathy_BE_DEM_2017_9307/be_NYC_*.tif  Cloud-optimised GeoTIFFs, 1 ft, EPSG:6539 (ftUS), NAVD88 ftUS,
       float32, deflate + float predictor, 512 px internal tiles: we read only the internal tiles over the band.
  PTS  entwine/geoid18/9306 (EPT octree of the classified points, EPSG:6347 UTM 18N m, NAVD88 m; 22.8 G points): only the
       nodes over the band. Kept: classes 1 (unclassified), 2 (ground), 17 (bridge deck) and 6? (see stats) - x, z game m,
       y cm int16-able, class. (No DSM product exists on NOAA or NYC Open Data; the deck tops come from these points.)
The road band: the planimetric roadbed / sidewalk / median polygons dilated by BAND m, plus OSM rail lines dilated by
RAIL m. Raw downloads are cached under ~/.cache/skywright-real/nyc/planimetric/2017/ (blocks and nodes, by key).
"""
import json, math, os, sys, time, subprocess, concurrent.futures as cf
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C
from s1_align import load_polys

S3 = 'https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/'
DEM = S3 + 'dem/NYC_topobathy_BE_DEM_2017_9307/'
EPT = S3 + 'entwine/geoid18/9306/'
RAW = C.CACHE / '2017'
BAND, RAIL = 20.0, 10.0
FT = 0.3048006096012192

def curl(url, rng=None):
    a = ['curl', '-sf', '--retry', '4', '--max-time', '300']
    if rng: a += ['-r', f'{rng[0]}-{rng[1] - 1}']
    r = subprocess.run(a + [url], capture_output=True)
    if r.returncode: raise RuntimeError(f'curl {r.returncode} {url} {rng}')
    return r.stdout

def cached(key, fn):
    p = RAW / key
    if p.exists(): return p.read_bytes(), 0
    b = fn(); p.parent.mkdir(parents=True, exist_ok=True); t = p.with_suffix(p.suffix + f'.{os.getpid()}.tmp'); t.write_bytes(b); t.replace(p)
    return b, len(b)

def tf():
    from pyproj import Transformer
    g2s = Transformer.from_crs('EPSG:4326', 'EPSG:6539', always_xy=True)  # (NAD83(2011) lat/lon taken as the game's lat/lon: as the planimetrics and 3DEP did; stage 1 measured no shift)
    s2g = Transformer.from_crs('EPSG:6539', 'EPSG:4326', always_xy=True)
    g2u = Transformer.from_crs('EPSG:4326', 'EPSG:6347', always_xy=True)
    u2g = Transformer.from_crs('EPSG:6347', 'EPSG:4326', always_xy=True)
    return g2s, s2g, g2u, u2g

def band_mask(a, res=1.0):
    """the road band on a 1 m game grid over the area (+ margin)"""
    from scipy import ndimage
    g = C.Grid(a, res); im = np.zeros((g.nz, g.nx), bool)
    for layer in ('roadbed', 'sidewalk', 'median'):
        im |= np.asarray(C.raster_polys(g, [rs for rs, _ in load_polys(a, layer)], 1)) > 0
    rail = np.zeros_like(im)
    from PIL import Image, ImageDraw
    r = Image.new('L', (g.nx, g.nz), 0); dr = ImageDraw.Draw(r)
    for w in C.osm_ways(a):
        if w['tags'].get('railway') in ('rail', 'subway', 'light_rail') and w['tags'].get('tunnel') != 'yes':
            i, j = g.ij(np.array(w['x']), np.array(w['z'])); dr.line(list(zip(i.tolist(), j.tolist())), fill=1, width=1)
    rail = ndimage.binary_dilation(np.asarray(r) > 0, iterations=int(RAIL / res))
    pave = im.copy()
    band = ndimage.binary_dilation(im, iterations=int(BAND / res)) | rail
    return g, pave, band

# ---------------- DEM: COG internal tiles over the band ----------------
def vrt_tiles():
    p = RAW / 'dem.vrt'
    if not p.exists(): p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(curl(DEM + 'NYC_topobathy_BE_DEM_2017_m9307_EPSG-6539.vrt'))
    import re
    t = p.read_text(); gt = [float(v) for v in re.search(r'<GeoTransform>([^<]*)', t).group(1).split(',')]
    out = []
    for m in re.finditer(r'<SourceFilename[^>]*>([^<]*)</SourceFilename>.*?<DstRect xOff="(\d+)" yOff="(\d+)" xSize="(\d+)" ySize="(\d+)"', t, re.S):
        f, xo, yo, xs, ys = m.group(1), *map(int, m.groups()[1:])
        out.append((f, gt[0] + xo, gt[3] - yo, xs, ys))  # file, x0 ft, y_top ft, w px, h px (1 ft px)
    return out

class COG:
    def __init__(self, name):
        import tifffile, io
        self.url = DEM + name; self.name = name; self.bytes = 0
        head, n = cached(f'dem/{name}.head', lambda: curl(self.url, (0, 1 << 20))); self.bytes += n
        t = tifffile.TiffFile(io.BytesIO(head + b'\0' * 16)); p = t.pages[0]
        self.W, self.H = p.imagewidth, p.imagelength; self.tw, self.th = p.tilewidth, p.tilelength
        self.off, self.cnt = p.dataoffsets, p.databytecounts; self.page = p; self.ntx = math.ceil(self.W / self.tw)
        tp = p.tags['ModelTiepointTag'].value; self.x0, self.y0 = tp[3], tp[4]
    def tile(self, tx, ty):
        k = ty * self.ntx + tx; o, c = self.off[k], self.cnt[k]
        if not c: return None
        raw, n = cached(f'dem/{self.name}.t{tx}_{ty}', lambda: curl(self.url, (o, o + c))); self.bytes += n
        data = self.page.decode(raw, k)[0]
        a = np.asarray(data, np.float32).reshape(self.th, self.tw)
        a[a < -1e30] = np.nan; return a

def fetch_dem(a, g, band):
    """the DEM (m, NAVD88) on the 1 m game grid's band cells: every COG tile whose footprint holds a band cell, bilinear"""
    g2s, s2g, *_ = tf()
    jj, ii = np.nonzero(band); x, z = g.xz(ii, jj); lon, lat = C.game2ll(x, z); X, Y = g2s.transform(lon, lat)
    out = np.full(band.shape, np.nan, np.float32); tiles = vrt_tiles(); used, nbytes, ntile = set(), 0, 0
    for f, tx0, ty0, w, h in tiles:
        inn = (X >= tx0) & (X < tx0 + w) & (Y <= ty0) & (Y > ty0 - h)
        if not inn.any(): continue
        cog = COG(f); col = X[inn] - cog.x0 - 0.5; row = cog.y0 - Y[inn] - 0.5
        need = {}
        for c_, r_ in zip(col, row):
            for tx in {int(c_ // cog.tw), int((c_ + 1) // cog.tw)}:
                for ty in {int(r_ // cog.th), int((r_ + 1) // cog.th)}: need[(tx, ty)] = 1
        with cf.ThreadPoolExecutor(8) as ex: T = dict(zip(need, ex.map(lambda k: cog.tile(*k), need)))
        def at(cc, rr):
            tx, ty = (cc // cog.tw).astype(int), (rr // cog.th).astype(int); v = np.full(cc.shape, np.nan, np.float32)
            for k in set(zip(tx.tolist(), ty.tolist())):
                m = (tx == k[0]) & (ty == k[1]); t = T.get(k)
                if t is not None: v[m] = t[(rr[m] - k[1] * cog.th).astype(int), (cc[m] - k[0] * cog.tw).astype(int)]
            return v
        c0 = np.floor(col); r0 = np.floor(row); fc = col - c0; fr = row - r0
        v = (at(c0, r0) * (1 - fc) * (1 - fr) + at(c0 + 1, r0) * fc * (1 - fr) + at(c0, r0 + 1) * (1 - fc) * fr + at(c0 + 1, r0 + 1) * fc * fr)
        idx = np.nonzero(inn)[0]; out[jj[idx], ii[idx]] = v * FT
        nbytes += cog.bytes; ntile += len(need); used.add(f)
    return out, {'dem_tiles_read': ntile, 'dem_bytes_fetched': nbytes, 'dem_files': sorted(used)}

def dem_profile_fn(a):
    """a function (x, z) -> DEM m at full 1 ft resolution (bilinear), from the cached COG tiles (for kerb fits at 0.1 m)"""
    g2s, *_ = tf(); tiles = vrt_tiles(); cogs = {}
    def f(x, z):
        lon, lat = C.game2ll(x, z); X, Y = g2s.transform(lon, lat); out = np.full(np.shape(X), np.nan)
        for fn, tx0, ty0, w, h in tiles:
            inn = (X >= tx0) & (X < tx0 + w) & (Y <= ty0) & (Y > ty0 - h)
            if not inn.any(): continue
            cog = cogs.get(fn) or cogs.setdefault(fn, COG(fn)); col = X[inn] - cog.x0 - 0.5; row = cog.y0 - Y[inn] - 0.5
            c0 = np.floor(col).astype(int); r0 = np.floor(row).astype(int); fc = col - c0; fr = row - r0; v = 0
            for dc, dr, wgt in ((0, 0, (1 - fc) * (1 - fr)), (1, 0, fc * (1 - fr)), (0, 1, (1 - fc) * fr), (1, 1, fc * fr)):
                cc, rr = c0 + dc, r0 + dr; vv = np.full(cc.shape, np.nan)
                for k in set(zip((cc // cog.tw).tolist(), (rr // cog.th).tolist())):
                    m = (cc // cog.tw == k[0]) & (rr // cog.th == k[1]); t = cog.tile(*k)
                    if t is not None: vv[m] = t[rr[m] - k[1] * cog.th, cc[m] - k[0] * cog.tw]
                v = v + vv * wgt
            out[inn] = v * FT
        return out
    return f

# ---------------- points: EPT nodes over the band ----------------
def fetch_points(a, g, band, maxdepth=None):
    import laspy, io
    *_, g2u, u2g = tf()
    info = json.loads(cached('ept/ept.json', lambda: curl(EPT + 'ept.json'))[0]); B = info['bounds']
    hier = {}
    def hfile(key):
        b, n = cached(f'ept/h-{key}.json', lambda: curl(EPT + f'ept-hierarchy/{key}.json')); stats['ept_hier_bytes'] += n; return json.loads(b)
    stats = {'ept_hier_bytes': 0, 'ept_bytes_fetched': 0, 'ept_nodes': 0, 'ept_bytes_by_depth': {}, 'ept_points_by_depth': {}}
    hier.update(hfile('0-0-0-0'))
    # the band's cells in UTM, as a coarse 25 m occupancy set for node tests
    jj, ii = np.nonzero(band[::5, ::5]); x, z = g.xz(ii * 5, jj * 5); lon, lat = C.game2ll(x, z); UX, UY = g2u.transform(lon, lat)
    occ = set(zip((UX // 25).astype(int).tolist(), (UY // 25).astype(int).tolist()))
    def nb(key):
        D, X, Y, Z = map(int, key.split('-')); w = (B[3] - B[0]) / 2 ** D
        return B[0] + X * w, B[1] + Y * w, B[0] + (X + 1) * w, B[1] + (Y + 1) * w
    def hits(bx):
        for cx in range(int(bx[0] // 25) - 1, int(bx[2] // 25) + 1):
            for cy in range(int(bx[1] // 25) - 1, int(bx[3] // 25) + 1):
                if (cx, cy) in occ: return True
        return False
    want, stack = [], ['0-0-0-0']
    while stack:
        k = stack.pop(); c = hier.get(k)
        if c is None: continue
        if c == -1: hier.update(hfile(k)); c = hier.get(k)
        bx = nb(k)
        if not hits(bx): continue
        D = int(k.split('-')[0])
        if maxdepth is not None and D > maxdepth: continue
        if c > 0: want.append(k)
        D, X, Y, Z = map(int, k.split('-'))
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1): stack.append(f'{D + 1}-{2 * X + dx}-{2 * Y + dy}-{2 * Z + dz}')
    def node(k):
        b, n = cached(f'ept/n/{k}.laz', lambda: curl(EPT + f'ept-data/{k}.laz'))
        las = laspy.read(io.BytesIO(b)); return k, n, len(b), np.asarray(las.x), np.asarray(las.y), np.asarray(las.z), np.asarray(las.classification), np.asarray(las.return_number), np.asarray(las.number_of_returns)
    parts = []
    with cf.ThreadPoolExecutor(8) as ex:
        for k, n, nb_, X, Y, Z, cl, rn, nr in ex.map(node, want):
            D = k.split('-')[0]; stats['ept_bytes_fetched'] += n; stats['ept_nodes'] += 1
            stats['ept_bytes_by_depth'][D] = stats['ept_bytes_by_depth'].get(D, 0) + nb_; stats['ept_points_by_depth'][D] = stats['ept_points_by_depth'].get(D, 0) + len(X)
            parts.append((X, Y, Z, cl, rn, nr))
    X = np.concatenate([p[0] for p in parts]); Y = np.concatenate([p[1] for p in parts])
    lon, lat = u2g.transform(X, Y); gx, gz = C.ll2game(lon, lat)
    i, j = g.ij(gx, gz); i = i.astype(int); j = j.astype(int); ok = (i >= 0) & (i < g.nx) & (j >= 0) & (j < g.nz)
    ok[ok] &= band[j[ok], i[ok]]
    cols = {'x': gx[ok].astype(np.float32), 'z': gz[ok].astype(np.float32), 'y': np.concatenate([p[2] for p in parts])[ok].astype(np.float32),
            'cls': np.concatenate([p[3] for p in parts])[ok].astype(np.uint8), 'ret': np.concatenate([p[4] for p in parts])[ok].astype(np.uint8), 'nret': np.concatenate([p[5] for p in parts])[ok].astype(np.uint8)}
    stats['points_kept_in_band'] = int(ok.sum()); stats['points_fetched'] = int(len(ok)); stats['classes'] = {int(c): int(n) for c, n in zip(*np.unique(cols['cls'], return_counts=True))}
    return cols, stats

def run(a):
    t0 = time.time(); g, pave, band = band_mask(a)
    st = {'area': a, 'band_m2': int(band.sum()), 'pavement_m2': int(pave.sum()), 'area_m2': int(band.size)}
    dem, s = fetch_dem(a, g, band); st.update(s)
    pts, s = fetch_points(a, g, band); st.update(s)
    st['seconds'] = round(time.time() - t0, 1)
    np.savez_compressed(RAW / f'{a}_band.npz', dem=dem, band=band, pave=pave, x0=g.x0, z0=g.z0, res=g.res)
    np.savez_compressed(RAW / f'{a}_pts.npz', **pts)
    (RAW / f'{a}_fetch.json').write_text(json.dumps(st, indent=1)); print(json.dumps(st))

if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): run(a)
