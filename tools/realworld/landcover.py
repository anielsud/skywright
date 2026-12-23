#!/usr/bin/env python3
"""NYC's tree canopy from the city's own land cover (#574): where in the five boroughs' parks the trees really stand,
for parktrees.py (cover.png's density, which the trees are planted by and the far canopy is baked from). The photo
trace (NAIP) read lawns with big scattered trees as woods (two thirds of Central Park); the land cover maps every crown
from the 2017 LiDAR (vegetation over 8 ft = Tree Canopy, under = Grass/Shrub), so lawns, ballfields and glades are
open where they really are. Outside the city (New Jersey) the photo trace stays.

Source: NYC Open Data "Land Cover Raster Data (2017) - 6in Resolution" (he6d-2qns, NYC OTI), 8 classes: 1 Tree Canopy,
2 Grass/Shrub, 3 Bare Soil, 4 Water, 5 Buildings, 6 Roads, 7 Other Impervious, 8 Railroads; 0 outside the city.
The download is one 1.33 GB zip (an ERDAS IMAGINE .img). Only its header and its reduced-resolution file (.rrd: the
pyramid, nearest-neighbour, 73 MB of the zip) are fetched, by byte range: its 4 ft (1.22 m) level gives ~31 samples
a 6.84 m cover pixel, plenty for a canopy share. Kept in ~/.cache/skywright-real/nyc/landcover, never committed.

Needs: rasterio (its wheels carry GDAL: pip install rasterio). Built locally, never on deploy. Deterministic.
"""
import os, struct, subprocess, zlib, json
import numpy as np

VIEW = 'https://data.cityofnewyork.us/api/views/he6d-2qns'
STEM = 'NYC_2017_LiDAR_LandCover'
NEED = ('.img', '.img.aux.xml', '.rrd')  # (the .ige / .rde hold the full and 1-2 ft data: not needed)
LEVEL = 2        # the pyramid's level: 4 ft (1.22 m), the finest the .rrd holds itself
SUB = 6          # samples a cover pixel side (6.84 m / 6 = 1.14 m, ~ the level's pixel)
TREE = 1


def code(f, inside):
    """density 0..1 -> cover value, 17 levels as rgb_forest's (1 + k / 16 * 254); a land-cover pixel's one higher (254 for
    the full level), so the trees can tell the two sources apart (kern/woods.h trueShare: inside the city the canopy share is
    true, and the higher tiers' extra trees fill it without #579's noise glades). 1 / 254 of density: nothing to see."""
    k = np.round(np.clip(f, 0, 1) * 16).astype(np.int64)
    v = np.floor(1.5 + k / 16 * 254).astype(np.int64)
    return np.where(inside & (k > 0), np.where(k == 16, 254, v + 1), v).astype(np.uint8)


def _get(url, a=None, b=None):
    cmd = ['curl', '-sfL', '--retry', '5', url] + (['-r', f'{a}-{b}'] if a is not None else [])
    return subprocess.run(cmd, check=True, capture_output=True).stdout


def fetch(cache, log=print):
    """the members NEED of the zip, by byte range, into cache/landcover (once) -> the .img's path"""
    d = os.path.join(cache, 'landcover'); os.makedirs(d, exist_ok=True)
    img = os.path.join(d, STEM + '.img')
    if all(os.path.exists(os.path.join(d, STEM + s)) for s in NEED): return img
    meta = json.loads(_get(VIEW + '.json')); size = int(meta['blobFileSize'])
    url = subprocess.run(['curl', '-s', '-o', '/dev/null', '-w', '%{redirect_url}', f"{VIEW}/files/{meta['blobId']}?filename={meta['blobFilename']}"], check=True, capture_output=True, text=True).stdout.strip()
    tail = _get(url, size - 65536, size - 1); e = tail.rfind(b'PK\x05\x06')
    n, cs, co = struct.unpack('<HII', tail[e + 10:e + 20]); p = co - (size - len(tail))
    for _ in range(n):  # (the central directory: name, method, compressed size, local header offset)
        meth, = struct.unpack('<H', tail[p + 10:p + 12]); csz, = struct.unpack('<I', tail[p + 20:p + 24]); fl, el, cl = struct.unpack('<HHH', tail[p + 28:p + 34]); off, = struct.unpack('<I', tail[p + 42:p + 46])
        name = tail[p + 46:p + 46 + fl].decode(); p += 46 + fl + el + cl
        if not any(name.endswith(STEM + s) for s in NEED): continue
        h = _get(url, off, off + 30 + 1024 + csz - 1); lf, le = struct.unpack('<HH', h[26:30]); raw = h[30 + lf + le:30 + lf + le + csz]
        data = zlib.decompress(raw, -15) if meth == 8 else raw
        open(os.path.join(d, os.path.basename(name)), 'wb').write(data); log(f'  land cover: {os.path.basename(name)} {len(raw) >> 20} MB fetched', flush=True)
    return img


def canopy(L, cache, i, j, N, log=print):
    """cover pixels (column i, row j of N over L['hi']) -> (share of Tree Canopy 0..1, in the city's land cover: bool)"""
    import rasterio
    from rasterio.warp import transform
    import bake
    src = rasterio.open(fetch(cache, log), overview_level=LEVEL); T = ~src.transform
    x0, z0, S = L['hi']
    # the pixels' corners to the land cover's frame (NY State Plane, ft), once; a pixel's samples bilinear between them
    # (6.84 m: the projection is affine to far under a sample there)
    g = np.arange(N + 1) * (S / N); X, Z = np.meshgrid(x0 + g, z0 + g)
    lat, lon = bake.to_latlon(L, X.ravel(), Z.ravel())
    E, Nn = transform('EPSG:4326', src.crs, lon.tolist(), lat.tolist())
    c, r = T * (np.asarray(E), np.asarray(Nn)); C = c.reshape(N + 1, N + 1); R = r.reshape(N + 1, N + 1); del X, Z, lat, lon, E, Nn, c, r
    t = (np.arange(SUB) + 0.5) / SUB; tv, tu = np.meshgrid(t, t, indexing='ij'); tu = tu.ravel()[None]; tv = tv.ravel()[None]
    frac = np.zeros(len(i), np.float32); ok = np.zeros(len(i), bool)
    order = np.argsort(j, kind='stable'); BAND = 256
    for b0 in range(0, N, BAND):
        sel = order[np.searchsorted(j[order], b0):np.searchsorted(j[order], b0 + BAND)]
        if not len(sel): continue
        ii, jj = i[sel, None], j[sel, None]
        bil = lambda A: (A[jj, ii] * (1 - tu) + A[jj, ii + 1] * tu) * (1 - tv) + (A[jj + 1, ii] * (1 - tu) + A[jj + 1, ii + 1] * tu) * tv
        qc, qr = np.floor(bil(C)).astype(np.int64), np.floor(bil(R)).astype(np.int64)
        c0, c1 = max(0, qc.min()), min(src.width, qc.max() + 1); r0, r1 = max(0, qr.min()), min(src.height, qr.max() + 1)
        if c1 <= c0 or r1 <= r0: continue
        a = src.read(1, window=((r0, r1), (c0, c1)))
        inn = (qc >= c0) & (qc < c1) & (qr >= r0) & (qr < r1)
        v = np.where(inn, a[np.clip(qr - r0, 0, r1 - r0 - 1), np.clip(qc - c0, 0, c1 - c0 - 1)], 0)
        nv = (v > 0).sum(1); ok[sel] = nv * 2 >= SUB * SUB  # (in the city: half its samples or more)
        frac[sel] = (v == TREE).sum(1) / np.maximum(nv, 1)
    log(f'  land cover: {ok.sum()} of {len(i)} pixels in the city, canopy share {frac[ok].mean():.3f}', flush=True)
    return frac, ok
