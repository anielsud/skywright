#!/usr/bin/env python3
"""Bake a real-world location for Skywright into static assets under assets/real/<id>/.

Usage:  python3 tools/realworld/bake.py lauterbrunnen [--cache DIR] [--only heights,imagery,osm,city]
Needs:  Python 3 with numpy, Pillow and scipy. Network access to the sources below (only while baking:
        the game itself loads nothing but the baked files, so it works offline and needs no API keys).

Sources (see README Credits):
  elevation  AWS Open Data Terrain Tiles, Terrarium PNG (https://registry.opendata.aws/terrain-tiles/)
  imagery    EOX Sentinel-2 cloudless 2016 (s2cloudless_3857), CC BY 4.0:
             "Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH
              (Contains modified Copernicus Sentinel data 2016)". Later years are CC BY-NC-SA: not used.
             In the US (imagery='naip'): USDA NAIP aerial imagery via the USGS National Map ImageServer, public domain.
             The forest mask comes from the photo's colours.
  map data   OpenStreetMap via the Overpass API, (c) OpenStreetMap contributors, ODbL.

Local frame (the game's world frame): metres, origin at the location's runway centre, y up, the runway along z.
The game's -z points to the compass bearing `north` (degrees; 0 means -z is true north, +x east), so a real runway
of any heading lines up with the game's airport. Equirectangular about the origin (error well under 0.1 %).

Outputs (all little-endian):
  hi.bin.gz / far.bin.gz  heights: uint16 per sample, (h + 200) * 8 (0.125 m steps), each row delta-coded
                          (first value absolute, then differences mod 65536), gzip'd. Row-major, rows go +z.
  hi.jpg / far.jpg        Sentinel-2 imagery over the same squares (top row = -z).
  cover.png               8-bit landcover over the hi square (vegetation mask, see bake_osm).
  osm.json                buildings, roads, rail, cable cars for the hi area (see bake_osm).
  meta.json               extents and grid sizes.
"""
import argparse, gzip, io, json, math, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

try:  # Mozilla's CA bundle when available (some Python builds can't verify every host with the system store)
    import certifi, ssl; SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError: SSL_CTX = None

R_EARTH = 6371008.8
UA = 'skywright-bake/1.0 (offline asset bake for a hobby flight game)'

LOCS = {
    'lauterbrunnen': dict(
        # runway centre: the old Interlaken military airfield (LSMI) on the Bödeli plain; its runway runs 050/230,
        # so the game's north (-z, along the runway) is turned to bearing 050 (north: the bearing of game -z)
        lat0=46.6768, lon0=7.8792, north=50, rwyH=568,
        # hi-detail square (x0, z0, size m), its grid, and the coarse far square around it
        hi=(-14000, -16000, 40000), hiN=2048, hiImg=4096, hiZoomH=13, hiZoomI=14,
        far=(-120000, -120000, 240000), farN=1024, farImg=2048, farZoomH=9, farZoomI=10,
        # one level for the game's water plane, between Thunersee (557.8 m) and Brienzersee (563.7 m)
        water=561,
        unsmear=True,
        rivers=(-6000, -6000, 16000, 12000),
        streams=(3000, -3000, 15000, 11000),  # (bake_streams: the valley's streams, Interlaken to Stechelberg, Muerren and Wengen)  # the photo's pale walls off the flat ground beside the sharper swissALTI3D walls (#566, unsmear)
    ),
    'islands': dict(
        # Bora Bora: runway centre on Motu Mute, the reef islet north of the main island. Runway 11/29 runs 124.6 deg
        # true, so game -z points there (take-off to the south-east with Otemanu ahead on the right); the terminal and
        # the boat dock sit on the lagoon side (game +x), as the real ones do. The id keeps the old Coral Islands' slot.
        lat0=-16.444372, lon0=-151.751256, north=124.6, rwyH=2.5,
        # detailed square: the whole lagoon and barrier reef with a ring of deep ocean; coarse square: Tupai, Taha'a,
        # Raiatea, Maupiti and Huahine on the horizon
        hi=(-8400, -16400, 24000), hiN=2048, hiImg=4096, hiZoomH=13, hiZoomI=14,
        far=(-70000, -110000, 180000), farN=2048, farImg=4096, farZoomH=11, farZoomI=12,
        padBlend=160,  # = loc.padBlend in src/realworld.js: the airport's apron meets the lagoon within 160 m
        water=0, sea=True,  # sea level; the lagoon and ocean floor come from bathymetry (tools/realworld/sea.py)
    ),
    # The Grand Canyon (replaces the old fictional "Red Canyon", so it keeps the id 'canyon'). Origin: Grand Canyon
    # National Park Airport (KGCN, Tusayan), runway 03/21, whose OSM way runs at true bearing 040.5.
    'canyon': dict(
        lat0=35.95235, lon0=-112.14698, north=40.5, rwyH=2002,
        # the detailed square reaches from the airport over the South Rim villages and the canyon (Hermit's Rest to
        # Desert View, Phantom Ranch, the river) to the North Rim
        hi=(-17000, -35000, 40000), hiN=2048, hiImg=8192, hiTiers=(4096, 2048), coverN=4096, hiZoomH=13,
        far=(-120000, -120000, 240000), farN=1024, farImg=2048, farZoomH=9, farZoomI=10,
        # nothing in the area is anywhere near this low: the river is local water (bake_river), not the game's water plane
        water=200,
        imagery='naip', naipM=3.5, naipFarM=110,  # USGS NAIP (public domain): source metres per pixel
        deshadow=True, forest='rgb', river='Colorado River',
        parkTrees='conifer',  # the rims' woodland traced crown by crown from the photo (parktrees.py apply_conifer, #565)
    ),
    'nyc': dict(
        # LaGuardia (LGA): the centre of runway 04/22, which runs 032/212 true, so game -z points to bearing 032
        # (Manhattan's street grid runs 029: the avenues are almost exactly along the game's z axis)
        lat0=40.77730, lon0=-73.87740, north=32, rwyH=4, centre=(40.758, -73.985),
        # 28 km square: Queens round LGA, all of Manhattan, the Bronx shore, Brooklyn, Jersey City and Liberty Island
        hi=(-17000, -8500, 28000), hiN=2048, hiImg=4096, hiZoomH=14, hiZoomI=15,
        far=(-60000, -60000, 120000), farN=1024, farImg=2048, farZoomH=11, farZoomI=11,
        water=0, seabed=-60, depth=(0.05, 25), clearDark=0.72,
        imagery='naiptiles',  # USGS The National Map NAIP tile cache (public domain, ~1 m) for the detailed square; Sentinel-2 farther out
        coast=True,      # the sea, the rivers and the harbour come from the OSM coastline (the heights are hydro-flattened)
        city=True,       # buildings packed into city.bin.gz (tools/realworld/city.py), not osm.json
        parkTrees=True,  # the parks' tree density traced from the photo (tools/realworld/parktrees.py), not one value a park
        landCover=True,  # inside the city the canopy share from NYC's 2017 LiDAR land cover instead (tools/realworld/landcover.py, #574)
        nyc_open_data=True, osm_west=-74.0, osm_west_min=-74.11, osm_west_tall=True,  # footprints: NYC Open Data in the five boroughs; New Jersey's towers from OSM
        landmarks={'Statue of Liberty': 1},
        bridges={        # deck height above water at mid-span (m), tower height (m), structure: by OSM name
            'Brooklyn Bridge': dict(deck=41, tower=84, kind='masonry', width=26),
            'Manhattan Bridge': dict(deck=41, tower=102, kind='suspension', width=37),
            'Williamsburg Bridge': dict(deck=41, tower=102, kind='suspension', width=36),
            'George Washington Bridge Upper Level': dict(deck=65, tower=184, kind='suspension', width=36),
            'George Washington Bridge Lower Level': dict(deck=57, kind='plain'),
            'Queensboro Bridge': dict(deck=40, tower=106, kind='cantilever', width=30),
            'Robert F. Kennedy Bridge': dict(deck=43, tower=96, kind='suspension', width=30),
            'Bronx–Whitestone Bridge': dict(deck=46, tower=115, kind='suspension', width=26),
            'Throgs Neck Bridge': dict(deck=43, tower=110, kind='suspension', width=30),
            'Pulaski Bridge': dict(deck=12, kind='plain'),
        },
    ),
}

# ---------------------------------------------------------------- geo helpers
def to_latlon(L, x, z):
    th = math.radians(L.get('north', 0))
    E = x * math.cos(th) - z * math.sin(th); N = -x * math.sin(th) - z * math.cos(th)
    lat = L['lat0'] + np.degrees(N / R_EARTH)
    lon = L['lon0'] + np.degrees(E / (R_EARTH * math.cos(math.radians(L['lat0']))))
    return lat, lon

def to_local(L, lat, lon):
    th = math.radians(L.get('north', 0))
    E = np.radians(np.asarray(lon, dtype=np.float64) - L['lon0']) * R_EARTH * math.cos(math.radians(L['lat0']))
    N = np.radians(np.asarray(lat, dtype=np.float64) - L['lat0']) * R_EARTH
    return E * math.cos(th) - N * math.sin(th), -(E * math.sin(th) + N * math.cos(th))

def merc_px(lat, lon, zoom):  # global pixel coords at zoom (256 px tiles)
    n = 256 * 2 ** zoom
    px = (lon + 180) / 360 * n
    s = np.sin(np.radians(lat))
    py = (0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return px, py

def fetch(url, path, tries=4):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for t in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            data = urllib.request.urlopen(req, timeout=120, context=SSL_CTX).read()
            with open(path + '.tmp', 'wb') as f: f.write(data)
            os.replace(path + '.tmp', path)
            return path
        except Exception as e:
            if t == tries - 1: raise RuntimeError(f'{url}: {e}')
            time.sleep(1.5 * (t + 1) ** 1.5)

def mosaic(L, sq, zoom, url_fn, cache, kind):
    """Fetch every tile covering the square, return (mosaic array, px0, py0) in global pixel coords."""
    x0, z0, S = sq
    lat_a, lon_a = to_latlon(L, np.array([x0, x0 + S, x0, x0 + S]), np.array([z0, z0, z0 + S, z0 + S]))
    pxa, pya = merc_px(lat_a, lon_a, zoom)
    tx0, tx1 = int(min(pxa) // 256) - 1, int(max(pxa) // 256) + 1
    ty0, ty1 = int(min(pya) // 256) - 1, int(max(pya) // 256) + 1
    jobs = [(tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    print(f'  {kind} z{zoom}: {len(jobs)} tiles', flush=True)
    def get(j):
        tx, ty = j
        return j, fetch(url_fn(zoom, tx, ty), os.path.join(cache, kind, str(zoom), f'{tx}_{ty}' + ('.png' if kind == 'terrarium' else '.jpg')), tries=10 if kind == 'naip' else 4)
    W, H = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
    out = np.zeros((H, W, 3), np.uint8)
    with ThreadPoolExecutor(6) as ex:
        for (tx, ty), p in ex.map(get, jobs):
            im = Image.open(p).convert('RGB')
            if im.size != (256, 256): im = im.resize((256, 256))
            out[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = np.asarray(im)
    return out, tx0 * 256, ty0 * 256

def bilinear(img, fx, fy):
    """Sample img (H,W[,C]) float at fractional pixel coords (pixel centres at +0.5)."""
    fx = np.clip(fx - 0.5, 0, img.shape[1] - 1.001); fy = np.clip(fy - 0.5, 0, img.shape[0] - 1.001)
    i, j = np.floor(fx).astype(np.int64), np.floor(fy).astype(np.int64)
    u, v = fx - i, fy - j
    if img.ndim == 3: u, v = u[..., None], v[..., None]
    a, b, c, d = img[j, i], img[j, i + 1], img[j + 1, i], img[j + 1, i + 1]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v

def grid_xy(sq, N, centers=False):
    """Sample positions of an N x N grid over the square. Heights: N samples edge to edge (spacing S/(N-1)).
    Images: pixel centres (spacing S/N)."""
    x0, z0, S = sq
    if centers: t = (np.arange(N) + 0.5) / N * S
    else: t = np.arange(N) / (N - 1) * S
    return np.meshgrid(x0 + t, z0 + t)

# ---------------------------------------------------------------- heights
def bake_heights(L, sq, N, zoom, cache):
    terr = lambda z, x, y: f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
    m, px0, py0 = mosaic(L, sq, zoom, terr, cache, 'terrarium')
    m = m.astype(np.float64)
    elev = m[..., 0] * 256 + m[..., 1] + m[..., 2] / 256 - 32768
    X, Z = grid_xy(sq, N)
    lat, lon = to_latlon(L, X, Z)
    px, py = merc_px(lat, lon, zoom)
    return bilinear(elev, px - px0, py - py0).astype(np.float32)

def naip_url(z, x, y):
    """USGS The National Map "Imagery Only" tile cache (public domain): NAIP aerial photos (0.6-1 m) over the US."""
    return f'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'

def bake_image(L, sq, N, zoom, cache, source='s2'):
    eox = lambda z, x, y: f'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'
    m, px0, py0 = mosaic(L, sq, zoom, naip_url if source == 'naip' else eox, cache, 'naip' if source == 'naip' else 's2cloudless')
    X, Z = grid_xy(sq, N, centers=True)
    lat, lon = to_latlon(L, X, Z)
    px, py = merc_px(lat, lon, zoom)
    # the source is finer than the output: pre-blur so the resample doesn't alias
    src_m = (40075016.7 * math.cos(math.radians(L['lat0']))) / (256 * 2 ** zoom)
    k = (sq[2] / N) / src_m
    img = Image.fromarray(m)
    if k > 1.3: img = img.filter(ImageFilter.GaussianBlur(radius=0.42 * k))
    out = bilinear(np.asarray(img).astype(np.float32), px - px0, py - py0)
    return np.clip(lift_shadows(out) + 0.5, 0, 255).astype(np.uint8)

# ---------------------------------------------------------------- NAIP (US): USGS National Map ImageServer
NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage'
RM = 6378137.0

def merc(lat, lon):
    return RM * np.radians(lon), RM * np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))

def naip_block(url, path, tries=8):
    """One exportImage request (slow, ~30-90 s, and the service often answers 502/504): retried with backoff,
    and only kept once it decodes as an image."""
    if os.path.exists(path):
        try: Image.open(path).size; return path
        except Exception: os.remove(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for t in range(tries):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=300).read()
            Image.open(io.BytesIO(data)).load()
            with open(path + '.tmp', 'wb') as f: f.write(data)
            os.replace(path + '.tmp', path)
            return path
        except Exception as e:
            if t == tries - 1: raise RuntimeError(f'{url[:120]}: {e}')
            time.sleep(min(60, 4 * 2 ** t))

def naip_mosaic(L, sq, src_m, cache, kind, bands=None, block=2000, pad=300):
    """Fetch NAIP over the (rotated) square in Web Mercator blocks at ~src_m true metres per pixel.
    bands=None: the natural-colour rendering (RGB); else raw bands (e.g. [0, 3] = red, near-infrared).
    Returns (mosaic uint8 HxWxC, mercator x of the left edge, y of the top edge, mercator metres per pixel)."""
    x0, z0, S = sq
    t = np.linspace(0, 1, 17)
    xs = np.concatenate([x0 - pad + t * (S + 2 * pad)] * 2 + [np.full(17, x0 - pad), np.full(17, x0 + S + pad)])
    zs = np.concatenate([np.full(17, z0 - pad), np.full(17, z0 + S + pad)] + [z0 - pad + t * (S + 2 * pad)] * 2)
    mx, my = merc(*to_latlon(L, xs, zs))
    px = src_m / math.cos(math.radians(L['lat0']))
    X0, Y1 = math.floor(mx.min() / px) * px, math.ceil(my.max() / px) * px
    W, H = int(math.ceil((mx.max() - X0) / px)), int(math.ceil((Y1 - my.min()) / px))
    nbx, nby = -(-W // block), -(-H // block)
    C = 3 if bands is None else len(bands)
    out = np.zeros((nby * block, nbx * block, C), np.uint8)
    rule = {'rasterFunction': 'NaturalColor' if bands is None else 'None'}
    ext = 'jpg' if bands is None else 'tif'
    jobs = [(i, j) for j in range(nby) for i in range(nbx)]
    print(f'  naip {kind}: {W}x{H} px at {src_m} m, {len(jobs)} blocks', flush=True)
    def req(bb, size, path, tries):
        q = dict(bbox=','.join(f'{v:.2f}' for v in bb), bboxSR=3857, imageSR=3857, size=f'{size},{size}', format='jpg' if bands is None else 'tiff',
                 compressionQuality=92, renderingRule=json.dumps(rule), interpolation='RSP_BilinearInterpolation', f='image')
        if bands is not None: q.update(bandIds=','.join(map(str, bands)), pixelType='U8', compression='LZ77')
        return naip_block(NAIP + '?' + urllib.parse.urlencode(q), path, tries)
    def get(job):
        i, j = job
        bb = (X0 + i * block * px, Y1 - (j + 1) * block * px, X0 + (i + 1) * block * px, Y1 - j * block * px)
        path = os.path.join(cache, f'naip_{kind}_{src_m}', f'{i}_{j}.{ext}')
        try: return job, np.asarray(Image.open(req(bb, block, path, 3)))
        except RuntimeError:
            # some blocks time out every time: ask for their quarters instead
            h = block // 2; parts = []
            for qj in range(2):
                for qi in range(2):
                    sb = (bb[0] + qi * h * px, bb[3] - (qj + 1) * h * px, bb[0] + (qi + 1) * h * px, bb[3] - qj * h * px)
                    parts.append(np.asarray(Image.open(req(sb, h, path[:-4] + f'_q{qj}{qi}.' + ext, 8))))
            rows = [np.concatenate(parts[k:k + 2], axis=1) for k in (0, 2)]
            return job, np.concatenate(rows, axis=0)
    done = 0
    with ThreadPoolExecutor(5) as ex:
        for (i, j), a in ex.map(get, jobs):
            if a.ndim == 2: a = a[..., None]
            a = a[..., :C]
            out[j * block:j * block + a.shape[0], i * block:i * block + a.shape[1]] = a[:block, :block]
            done += 1
            if done % 10 == 0: print(f'   {done}/{len(jobs)}', flush=True)
    return out[:H, :W], X0, Y1, px

def sample_merc(L, sq, N, M, X0, Y1, px, strip=512):
    """Resample a mercator mosaic onto the square's N x N pixel centres (game frame), a strip of rows at a time."""
    x0, z0, S = sq
    t = (np.arange(N) + 0.5) / N * S
    out = np.zeros((N, N, M.shape[2]), np.float32)
    for r0 in range(0, N, strip):
        X, Z = np.meshgrid(x0 + t, z0 + t[r0:r0 + strip])
        mx, my = merc(*to_latlon(L, X, Z))
        out[r0:r0 + strip] = bilinear(M, (mx - X0) / px, (Y1 - my) / px)
    return out

def bake_image_naip(L, sq, N, src_m, cache, kind):
    """NAIP resampled onto the square (uint8); kept in the cache, so re-tuning what follows is quick."""
    p = os.path.join(cache, f'naip_{kind}_{src_m}_{N}_{sq[0]}_{sq[1]}_{sq[2]}.npy')
    if os.path.exists(p): return np.load(p)
    M, X0, Y1, px = naip_mosaic(L, sq, src_m, cache, kind)
    k = (sq[2] / N) / src_m  # output pixel / source pixel
    if k > 1.3: M = np.asarray(Image.fromarray(M).filter(ImageFilter.GaussianBlur(radius=0.42 * k)))
    out = np.clip(sample_merc(L, sq, N, M, X0, Y1, px) + 0.5, 0, 255).astype(np.uint8)
    np.save(p, out)
    return out

def hillshade(H, sp, az, el):
    """Lambert shading of a height grid (rows +z, game frame) for a sun at compass azimuth az / elevation el (deg),
    already turned into the game frame by the caller."""
    gz, gx = np.gradient(H, sp)
    n = np.stack([-gx, np.ones_like(H), -gz], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    a, e = math.radians(az), math.radians(el)
    s = np.array([math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)])
    return np.clip(n @ s, 0, 1)

def cast_shadow(H, sp, az, el, steps=160):
    """Cast shadows on a height grid (1 = lit) for a sun direction in the game frame (az: bearing of the sun from
    game -z, clockwise)."""
    a, tanE = math.radians(az), math.tan(math.radians(el))
    dx, dz = math.sin(a), -math.cos(a)
    N = H.shape[0]
    jj, ii = np.mgrid[0:N, 0:N].astype(np.float32)
    lit = np.ones_like(H, bool)
    from scipy import ndimage
    for s in range(1, steps):
        d = s * 1.5  # grid cells
        hs = ndimage.map_coordinates(H, [jj + dz * d, ii + dx * d], order=1, mode='nearest')
        lit &= hs < H + d * sp * tanE
    return lit

def sun_from_image(L, img, H, sp):
    """Where was the sun when the photos were taken? Correlate the image brightness with the shading of the real
    terrain over bare, steep ground, for a grid of sun positions (game-frame azimuth)."""
    n = 512
    g = np.asarray(Image.fromarray(img).resize((n, n), Image.BILINEAR)).astype(np.float32)
    lum = g @ np.array([0.3, 0.59, 0.11], np.float32)
    Hs = np.asarray(Image.fromarray(H).resize((n, n), Image.BILINEAR)); s2 = sp * (H.shape[0] - 1) / (n - 1)
    gz, gx = np.gradient(Hs, s2); slope = np.hypot(gx, gz)
    sel = slope > 0.35
    best = None
    for el in range(25, 76, 5):
        for az in range(0, 360, 6):
            hsd = hillshade(Hs, s2, az, el)[sel]
            c = np.corrcoef(hsd, lum[sel])[0, 1]
            if best is None or c > best[0]: best = (c, az, el)
    c, az, el = best
    for el2 in np.arange(el - 4, el + 5, 2):
        for az2 in np.arange(az - 5, az + 6, 2):
            c2 = np.corrcoef(hillshade(Hs, s2, az2, el2)[sel], lum[sel])[0, 1]
            if c2 > best[0]: best = (c2, az2, el2)
    c, az, el = best
    print(f'  imagery sun: azimuth {(az + L.get("north", 0)) % 360:.0f} (game {az:.0f}), elevation {el:.0f}, r={c:.2f}', flush=True)
    return float(az), float(el)

def deshadow(L, img, H, sp, az, el):
    """The aerial photos have deep cast and self shadows (dark, blue). The game lights the ground itself, so lift
    them to the brightness and colour of the same kind of ground in sunlight nearby. Shadow pixels: dark next to
    the sunlit ground around them, and either where the real terrain is shadowed for the photos' sun or bluish (the
    mosaic mixes flights, so the sun differs a little from place to place). They get the per-channel ratio of sunlit
    / shadowed means in a ~1 km window, and their colour is pulled towards the sunlit ground's."""
    from scipy import ndimage
    N = img.shape[0]
    sh = (~cast_shadow(H, sp, az, el)) | (hillshade(H, sp, az, el) < 0.12)
    sh = ndimage.binary_dilation(sh, iterations=3)
    q = 4; n = N // q
    up = lambda a: np.asarray(Image.fromarray(np.ascontiguousarray(a, np.float32)).resize((N, N), Image.BILINEAR))
    small = lambda a: np.asarray(Image.fromarray(np.ascontiguousarray(a, np.float32)).resize((n, n), Image.BOX))
    f = img.astype(np.float32)
    lum = f @ np.array([0.3, 0.59, 0.11], np.float32)
    geo_s = small(np.asarray(Image.fromarray(sh.astype(np.uint8) * 255).resize((N, N), Image.BILINEAR)) / 255.0)
    s3 = f.sum(-1) + 1
    exg = (2 * f[..., 1] - f[..., 0] - f[..., 2]) / s3  # vegetation is dark too, but green
    open_ = (exg < 0.06).astype(np.float32)
    lum_s = small(lum); open_s = small(open_)
    win = 101  # ~1.2 km at 4096
    # the sunlit brightness around each place: the 75th percentile of the brightness over ~1.2 km (robust where a
    # flight with a lower sun left big shadows the terrain doesn't explain)
    r16 = np.asarray(Image.fromarray(lum_s).resize((n // 4, n // 4), Image.BOX))
    ref = ndimage.percentile_filter(r16, 75, size=25)
    ref = ndimage.uniform_filter(ref, 5)
    ref = np.asarray(Image.fromarray(ref.astype(np.float32)).resize((n, n), Image.BILINEAR))
    zone = np.maximum(geo_s, open_s * (lum_s < ref * 0.55))
    m = zone * np.clip((ref * 0.75 - lum_s) / (ref * 0.35 + 1), 0, 1)
    lit = (1 - zone) * (lum_s > 20)
    wl, ws = ndimage.uniform_filter(lit, win) + 1e-3, ndimage.uniform_filter(m, win) + 1e-3
    gain, litc = np.ones((n, n, 3), np.float32), np.ones((n, n, 3), np.float32)
    for ch in range(3):
        c = small(f[..., ch])
        ml, ms = ndimage.uniform_filter(c * lit, win) / wl, ndimage.uniform_filter(c * m, win) / ws
        gain[..., ch] = np.clip(ml / np.maximum(ms, 4), 1, 5)
        litc[..., ch] = ml
    gain = np.where((ws > 0.01)[..., None], gain, 1)
    litc /= litc.sum(-1, keepdims=True) + 1e-3
    # full resolution: how much each pixel is in shadow, from its own brightness (no blur onto the sunlit side)
    refF = up(ref)
    dark = np.clip((refF * 0.8 - lum) / (refF * 0.4 + 1), 0, 1)
    zoneF = (up(sh.astype(np.float32)) > 0.5) | ((exg < 0.06) & (lum < refF * 0.55)) | (lum < refF * 0.3)
    del exg
    mf = ndimage.gaussian_filter(dark * zoneF, 0.7) * np.clip((refF * 0.95 - lum) / (refF * 0.3 + 1), 0, 1)
    del dark, zoneF
    G = np.stack([up(gain[..., ch]) for ch in range(3)], -1)
    out = f * (1 + (G - 1) * mf[..., None])
    del G, f
    C = np.stack([up(litc[..., ch]) for ch in range(3)], -1)
    s_ = out.sum(-1, keepdims=True)
    out += (s_ * C - out) * (0.8 * mf)[..., None]  # shadowed ground takes the colour of the sunlit ground nearby
    print(f'  deshadowed {float((mf > 0.5).mean()) * 100:.1f}% of the image, mean gain {gain.reshape(-1, 3).mean(0).round(2)}', flush=True)
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)

def grade(img, warm=(1.05, 0.985, 0.94), sat=1.1):
    """NAIP's natural-colour rendering reads yellow-green and flat on bare rock (next to photos of the canyon's red
    and buff walls): warm and saturate the open ground a little, leave the vegetation alone."""
    f = img.astype(np.float32)
    exg = (2 * f[..., 1] - f[..., 0] - f[..., 2]) / (f.sum(-1) + 1)
    w = np.clip((0.07 - exg) / 0.05, 0, 1)[..., None]
    g = f * np.array(warm, np.float32)
    m = g.mean(-1, keepdims=True)
    g = m + (g - m) * sat
    return np.clip(f + (g - f) * w + 0.5, 0, 255).astype(np.uint8)

# ---------------------------------------------------------------- rivers (the Grand Canyon's Colorado)
def chain_lines(parts):
    """Join directed line pieces (OSM waterways point downstream) end to start; returns the chains."""
    parts = [p for p in parts if len(p) > 1]
    chains = []
    while parts:
        cur = parts.pop(0)
        grown = True
        while grown:
            grown = False
            for i, q in enumerate(parts):
                if np.hypot(*(cur[-1] - q[0])) < 1: cur = np.concatenate([cur, q[1:]]); parts.pop(i); grown = True; break
                if np.hypot(*(q[-1] - cur[0])) < 1: cur = np.concatenate([q, cur[1:]]); parts.pop(i); grown = True; break
        chains.append(cur)
    return chains

def resample_line(P, step):
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    t = np.arange(0, d[-1], step)
    return np.stack([np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1])], 1)

def bake_river(L, H, osm, js_r):
    """The river far below the rim can't be the game's (single-level) water. Follow its centre line downstream,
    take the water surface from the (hydro-flattened) elevation, keep it running downhill, carve a bed under it and
    keep the banks just above it. The runtime lays a water ribbon on that profile (src/realworld.js)."""
    from scipy import ndimage, spatial
    N = H.shape[0]; x0, z0, S = L['hi']; sp = S / (N - 1)
    parts = [pts for t, pts in lines(L, js_r) if t.get('name') == L['river'] and t.get('waterway') == 'river']
    chains = sorted(chain_lines(parts), key=lambda c: -np.hypot(*np.diff(c, axis=0).T).sum())
    if not chains: print('  no river found', flush=True); osm['out']['rivers'] = []; return H
    P = resample_line(chains[0], 20)
    inside = (P[:, 0] > x0 + 200) & (P[:, 0] < x0 + S - 200) & (P[:, 1] > z0 + 200) & (P[:, 1] < z0 + S - 200)
    idx = np.nonzero(inside)[0]; P = P[idx[0]:idx[-1] + 1]
    # width: from the mapped river area (natural=water + water=river), at the cover raster's resolution
    Nw = 4096; kw = Nw / S
    wm = Image.new('L', (Nw, Nw), 0); d = ImageDraw.Draw(wm)
    for t, rings in osm['land']:
        if t.get('water') == 'river' or t.get('waterway') == 'riverbank':
            for r in rings: d.polygon([((x - x0) * kw - 0.5, (z - z0) * kw - 0.5) for x, z in r], fill=255)
    edt = ndimage.distance_transform_edt(np.asarray(wm) > 0) / kw
    ii = np.clip(((P[:, 0] - x0) * kw).astype(int), 0, Nw - 1); jj = np.clip(((P[:, 1] - z0) * kw).astype(int), 0, Nw - 1)
    hw = edt[jj, ii]
    hw = np.where(hw > 8, hw, 40)  # (not mapped as an area here: the Colorado is ~60-100 m wide in the canyon)
    hw = np.clip(ndimage.median_filter(hw, 9), 18, 80); hw = ndimage.uniform_filter1d(hw, 7)
    # surface: the lowest ground across the channel, smoothed, then never rising downstream
    def at(x, z): return ndimage.map_coordinates(H, [(z - z0) / sp, (x - x0) / sp], order=1, mode='nearest')
    tang = np.gradient(P, axis=0); tang /= np.linalg.norm(tang, axis=1, keepdims=True); nrm = np.stack([-tang[:, 1], tang[:, 0]], 1)
    raw = np.min([at(P[:, 0] + nrm[:, 0] * o * hw, P[:, 1] + nrm[:, 1] * o * hw) for o in (-0.4, -0.2, 0, 0.2, 0.4)], axis=0)
    if np.median(raw[:len(raw) // 5]) < np.median(raw[-len(raw) // 5:]):  # drawn upstream: turn it round
        P, hw, raw = P[::-1].copy(), hw[::-1].copy(), raw[::-1].copy()
    s = ndimage.median_filter(raw, 15)
    s = np.minimum.accumulate(s)
    s = ndimage.uniform_filter1d(s, 9, mode='nearest')
    print(f'  river: {len(P) * 20 / 1000:.1f} km, surface {s[0]:.0f} -> {s[-1]:.0f} m, half width {hw.min():.0f}-{hw.max():.0f} m', flush=True)
    # carve: bed under the ribbon, banks just above it
    tree = spatial.cKDTree(P)
    gx, gz = np.meshgrid(x0 + np.arange(N) * sp, z0 + np.arange(N) * sp)
    dist, k = tree.query(np.stack([gx.ravel(), gz.ravel()], 1), distance_upper_bound=float(hw.max()) + 60)
    near = np.isfinite(dist)
    dd, kk = dist[near], k[near]
    Hf = H.ravel().copy()
    si, hi_ = s[kk], hw[kk]
    bed = dd < hi_
    Hf_n = Hf[near]
    Hf_n = np.where(bed, np.minimum(Hf_n, si - 0.8 - 2.6 * (1 - (dd / hi_) ** 2)), Hf_n)
    bank = (~bed) & (dd < hi_ + 50)
    Hf_n = np.where(bank, np.maximum(Hf_n, si + 0.4 + (dd - hi_) * 0.01), Hf_n)
    Hf[near] = Hf_n
    H = Hf.reshape(N, N).astype(np.float32)
    # a seaplane start: the longest straight reach (the ribbon stays within 0.4 of its half width of the chord)
    best = (0, 0, 1)
    for i in range(0, len(P) - 10, 3):
        j = i + 10
        while j < len(P):
            a, b = P[i], P[j]; ab = b - a; Lab = np.hypot(*ab)
            dev = np.abs((P[i:j + 1, 0] - a[0]) * ab[1] - (P[i:j + 1, 1] - a[1]) * ab[0]) / Lab
            if (dev > hw[i:j + 1] * 0.4).any(): break
            j += 1
        if (j - 1 - i) > best[1] - best[0]: best = (i, j - 1, 1)
    i, j, _ = best
    a, b = P[i], P[j]
    start = [round(float(a[0] + (b[0] - a[0]) * 0.1), 1), round(float(a[1] + (b[1] - a[1]) * 0.1), 1), round(float(math.atan2(-(b[0] - a[0]), -(b[1] - a[1]))), 4), round(float(np.hypot(*(b - a))), 0)]
    print(f'  river start: {start} (straight reach {start[3]:.0f} m)', flush=True)
    osm['out']['rivers'] = [[round(float(v), 1) for p, h, w in zip(P, s, hw) for v in (p[0], p[1], h, w)]]
    osm['out']['riverStart'] = start
    return H

def clear_roofs(L, img, osm):
    """The game draws every mapped building in 3D, so take the (10 m, blurry) roofs out of the photo: pixels under and
    right around buildings get the colour of the nearest ground that isn't a building (gardens, streets)."""
    from scipy import ndimage
    N = img.shape[0]; x0, z0, S = L['hi']; k = N / S
    m = Image.new('L', (N, N), 0); d = ImageDraw.Draw(m)
    for b in osm.get('clear', osm['blds']):
        P = np.array(b[6]).reshape(-1, 2)
        d.polygon([((x - x0) * k - 0.5, (z - z0) * k - 0.5) for x, z in P], fill=255)
    mask = ndimage.binary_dilation(np.asarray(m) > 0, iterations=1)
    _, (iy, ix) = ndimage.distance_transform_edt(mask, return_indices=True)
    out = img[iy, ix].astype(np.float32)
    soft = ndimage.uniform_filter(out, size=(5, 5, 1))
    out = np.where(mask[..., None], soft * L.get('clearDark', 1.0), out)  # (a city: what fills in for the roofs is mostly kerb and pavement, shade it like the streets)
    print(f'  cleared {int(mask.sum())} roof pixels', flush=True)
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)

def lift_shadows(c):
    """The satellite saw mountainsides in deep shade, lit only by blue skylight (dark teal). The game lights the
    ground itself, so lift those shadows towards the sunlit colour of what's there (mostly forest and pasture):
    brighter, and the skylight's blue cast taken out. Snow / ice in shade (bright, blue) is left alone."""
    L = c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11
    s = np.clip((60 - L) / 45, 0, 1)
    s = s * s * (3 - 2 * s)
    icy = np.clip((c[..., 2] - c[..., 1] * 1.1) / 20, 0, 1)  # bluer than green: snow / glacier ice
    s *= 1 - icy
    out = c * (1 + 0.9 * s)[..., None]
    out[..., 2] *= 1 - 0.42 * s
    out[..., 0] *= 1 + 0.12 * s
    return out

def unsmear(L, img, H):
    """#566: the heights are sharper than the photo (swissALTI3D, #594): its sheer walls take up almost no ground, so the
    pale limestone the satellite saw on them (10 m pixels, orthorectified on a smoother model) now lies on the flat
    ground at the walls' tops and feet, where it read as pale smears on the meadows. Pale, grey pixels within 120 m of
    a wall (over 55 deg) on ground that the rock ramp doesn't cover (under ~60 deg), below the alpine scree (1950 m),
    take the colour of the nearest ground that isn't pale or steep. Walls themselves are the shader's rock anyway."""
    from scipy import ndimage
    N = img.shape[0]; x0, z0, S = L['hi']
    Hn = np.asarray(Image.fromarray(np.ascontiguousarray(H, np.float32)).resize((N, N), Image.BILINEAR))
    gz, gx = np.gradient(Hn, S / N); sl = np.degrees(np.arctan(np.hypot(gx, gz)))
    f = img.astype(np.float32); lum = f @ np.array([0.3, 0.59, 0.11], np.float32); mx = f.max(-1); sat = (mx - f.min(-1)) / (mx + 1)
    pale = np.clip((lum - 75) / 30, 0, 1) * np.clip((0.32 - sat) / 0.1, 0, 1)
    steep = sl > 55
    near = ndimage.distance_transform_edt(~steep) * (S / N) < 120
    w = pale * near * np.clip((60 - sl) / 10, 0, 1) * np.clip((1950 - Hn) / 100, 0, 1)
    w = np.maximum(w, ndimage.grey_dilation(w, size=3) * 0.7)  # (the blurred rim of each smear too)
    bad = (w > 0.05) | steep
    _, (iy, ix) = ndimage.distance_transform_edt(bad, return_indices=True)
    fill = ndimage.uniform_filter(f[iy, ix], size=(5, 5, 1))
    out = f + (fill - f) * w[..., None]
    print(f'  unsmeared {int((w > 0.5).sum())} pixels by the walls', flush=True)
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)

def sample_grid(L, H, x, z):
    x0, z0, S = L['hi']; n = H.shape[0]; k = (n - 1) / S
    return bilinear(H, (np.asarray(x) - x0) * k + 0.5, (np.asarray(z) - z0) * k + 0.5)

def bake_roadnet(L, osm, path, cover=None):
    """roads.bin.gz: every road (all classes) and road tunnel with its real topology: for swissheights.py, and for making a place's squares (tools/bake/SQUARES.md, the tag old-roads).
    Little-endian: a uint32 header length, then a JSON header {v, ways, points, nodes}, padded to 4 bytes, then:
      x, z      float32[points]  the ways' points, metres (local frame), way after way
      node      int32[points]    the junction (graph node) at that point, -1 if none: shared by every way through it
      y         float32[points]  baked deck heights (bridge_profiles), NaN where none
      start     uint32[ways]     each way's first point
      count     uint16[ways]     its number of points
      cls       uint8[ways]      0 motorway/trunk, 1 primary/secondary, 2 tertiary, 3 residential/unclassified/living,
                                 off the street network (minor_way): 4 service (alleys, parking aisles), 5 pedestrian
                                 (pedestrian streets, paved footpaths), 6 track
      width     uint8[ways]      metres x 4
      flags     uint8[ways]      1 bridge, 2 tunnel, 4 one-way (along its points), 8 one-way against them, 16 roundabout
      lanes     uint8[ways]      OSM lanes (0: not tagged)
      layer     int8[ways]       OSM layer
    v2 adds (header: areas, apoints):
      surf      uint8[ways]      0 asphalt, 1 paving (stone or concrete pavers), 2 gravel
      ax, az    float32[apoints] the plazas' outlines (pedestrian areas, squares; counter-clockwise in x, z, not closed)
      astart    uint32[areas]    each plaza's first outline point
      acount    uint32[areas]    its number of points
      acls      uint8[areas]     5 (pedestrian)
      asurf     uint8[areas]     as surf
    A point is a node where two or more ways meet (or a way ends): the junctions; the ways' other points are shape.
    cover: a city's landcover (bake_cover): its paved footpaths are kept only off the parks (the park paths are not streets)."""
    import gzip, struct
    ways = [(r, m, False) for r, m in zip(osm['roads'], osm['road_meta'])] + [(t, m, True) for t, m in zip(osm['tunnels'], osm['tunnel_meta'])]
    if cover is not None:  # (a city: footpaths mostly over parks, lawns or woods are park paths)
        C = np.asarray(cover); n = C.shape[0]; x0, z0, S = L['hi']; k = n / S
        def parky(f):
            P = np.array(f).reshape(-1, 2); P = np.concatenate([P, (P[1:] + P[:-1]) / 2])
            i = np.clip(((P[:, 0] - x0) * k).astype(int), 0, n - 1); j = np.clip(((P[:, 1] - z0) * k).astype(int), 0, n - 1)
            return float(np.mean(C[j, i] > 0)) > 0.4
        keep = [i for i, (r, (keys, tags)) in enumerate(zip(osm['minor'], osm['minor_meta'])) if not (tags.get('highway') in ('footway', 'path') and parky(r[3]))]
        print(f'  footpaths in parks left out: {len(osm["minor"]) - len(keep)}', flush=True)
        osm['minor'] = [osm['minor'][i] for i in keep]; osm['minor_meta'] = [osm['minor_meta'][i] for i in keep]
        def plaza_ok(f):
            P = np.array(f).reshape(-1, 2); c = P.mean(0); i = int(np.clip((c[0] - x0) * k, 0, n - 1)); j = int(np.clip((c[1] - z0) * k, 0, n - 1))
            return C[j, i] == 0 or not parky(f)
        osm['plazas'] = [a for a in osm['plazas'] if plaza_ok(a[2])]
    ways += [(r, m, False) for r, m in zip(osm.get('minor', []), osm.get('minor_meta', []))]
    uses = {}
    for r, (keys, tags), tun in ways:
        for i, k in enumerate(keys): uses[k] = uses.get(k, 0) + (2 if i in (0, len(keys) - 1) else 1)
    node_id = {}
    X, Z, N, Y, start, count, cls, width, flags, lanes, layer, surf = [], [], [], [], [], [], [], [], [], [], [], []
    for k, (r, (keys, tags), tun) in enumerate(ways):
        f = r[3] if not tun else r[2]; P = np.array(f).reshape(-1, 2)
        if len(P) != len(keys) or len(P) < 2: continue
        ys = r[4] if (not tun and r[0] < 4 and len(r) > 4 and r[4]) else None  # (bridge_profiles' deck heights; a minor way's [4] is its surface)
        start.append(len(X)); count.append(len(P))
        for i, (x, z) in enumerate(P):
            X.append(x); Z.append(z); Y.append(ys[i] if ys else float('nan'))
            j = -1
            if uses[keys[i]] >= 2: j = node_id.setdefault(keys[i], len(node_id))
            N.append(j)
        ow = str(tags.get('oneway', '')).lower(); rb = tags.get('junction') in ('roundabout', 'circular')
        fl = (1 if (not tun and r[2]) else 0) | (2 if tun else 0) | (4 if ow in ('yes', 'true', '1') or (rb and ow != 'no') or tags.get('highway') in ('motorway',) and ow != 'no' else 0) | (8 if ow == '-1' else 0) | (16 if rb else 0)
        cls.append(r[0]); width.append(min(255, int(round((r[1]) * 4)))); flags.append(fl)
        lanes.append(min(255, int(num(tags.get('lanes'), 0) or 0))); layer.append(max(-127, min(127, int(num(tags.get('layer'), 0) or 0))))
        surf.append(r[4] if r[0] >= 4 else 2 if tags.get('surface') in ('gravel', 'unpaved', 'dirt', 'compacted', 'fine_gravel', 'ground') else 0)
    AX, AZ, astart, acount, acls, asurf = [], [], [], [], [], []
    for c, sf, f in osm.get('plazas', []):
        P = np.array(f).reshape(-1, 2); astart.append(len(AX)); acount.append(len(P)); acls.append(c); asurf.append(sf)
        AX += P[:, 0].tolist(); AZ += P[:, 1].tolist()
    hdr = json.dumps(dict(v=2, ways=len(start), points=len(X), nodes=len(node_id), areas=len(astart), apoints=len(AX))).encode()
    hdr += b' ' * (-(len(hdr) + 4) % 4)
    buf = struct.pack('<I', len(hdr)) + hdr
    for a, t in ((X, '<f4'), (Z, '<f4'), (N, '<i4'), (Y, '<f4'), (start, '<u4'), (count, '<u2'), (cls, 'u1'), (width, 'u1'), (flags, 'u1'), (lanes, 'u1'), (layer, 'i1'),
                 (surf, 'u1'), (AX, '<f4'), (AZ, '<f4'), (astart, '<u4'), (acount, '<u4'), (acls, 'u1'), (asurf, 'u1')):
        b = np.array(a, dtype=t).tobytes(); buf += b + b'\0' * (-len(b) % 4)
    with gzip.open(path, 'wb', compresslevel=9) as fo: fo.write(buf)
    nm = sum(c >= 4 for c in cls)
    print(f'  roads.bin.gz {os.path.getsize(path)} bytes: {len(start)} ways ({nm} off the street network: {sum(c == 4 for c in cls)} service, {sum(c == 5 for c in cls)} pedestrian, {sum(c == 6 for c in cls)} track), '
          f'{len(X)} points, {len(node_id)} junctions, {len(astart)} plazas', flush=True)

def bridge_profiles(L, H, osm):
    """Road bridges over water get real deck heights: OSM has no heights, and the ends of a bridge way are not where it
    meets the ground (long bridges are split into several ways). Bridge ways are chained end to end, the chain's free
    ends stand on the ground, and the deck climbs from them at most 4.5 % up to its clearance over the water (the
    location's table by bridge name, else from the width of the water). The heights go into each road as a 5th field.
    The big named bridges also get their structure (towers at the ends of the main span) in osm.json 'bridges'."""
    wl = L['water']; cfg = L.get('bridges', {})
    B = osm['bridges']; roads = osm['roads']
    key = lambda p: (round(p[0]), round(p[1]))
    ends = {}
    for k, b in enumerate(B):
        for e in (0, -1): ends.setdefault(key(b['pts'][e]), []).append((k, e))
    used, chains = set(), []
    for k in range(len(B)):
        if k in used: continue
        # walk back to the start of this chain, then forward
        cur, e = k, 0
        seen = {k}
        while True:
            nb = [(j, f) for j, f in ends.get(key(B[cur]['pts'][e]), []) if j != cur]
            if len(nb) != 1 or nb[0][0] in seen or B[nb[0][0]]['name'] != B[k]['name']: break
            cur, e = nb[0][0], (-1 if nb[0][1] == 0 else 0); seen.add(cur)
        start, rev = cur, e == -1  # chain starts at `cur`, at its end e
        chain, cur, fwd = [], start, not rev
        while True:
            chain.append((cur, fwd)); used.add(cur)
            tail = B[cur]['pts'][-1 if fwd else 0]
            nb = [(j, f) for j, f in ends.get(key(tail), []) if j != cur and j not in used]
            if len(nb) != 1 or B[nb[0][0]]['name'] != B[k]['name'] or len(ends.get(key(tail), [])) != 2: break
            cur, fwd = nb[0][0], nb[0][1] == 0
        chains.append(chain)
    out = []
    for chain in chains:
        P, seg = [], []
        for j, fwd in chain:
            p = B[j]['pts'] if fwd else B[j]['pts'][::-1]
            seg.append((j, fwd, len(P) - (1 if P else 0)))
            P.extend(p if not P else p[1:])
        P = np.array(P)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))]); S = s[-1]
        # fine samples to find the water under the deck
        fs = np.linspace(0, S, max(2, int(S / 4)))
        fx, fz = np.interp(fs, s, P[:, 0]), np.interp(fs, s, P[:, 1])
        g = sample_grid(L, H, fx, fz); wet = g < wl
        if not wet.any(): continue  # over roads, railways, streams: the runtime's straight line between the ends is fine
        runs, a = [], None
        for i, w in enumerate(np.append(wet, False)):
            if w and a is None: a = i
            elif not w and a is not None: runs.append((fs[a], fs[i - 1])); a = None
        main = max(runs, key=lambda r: r[1] - r[0]); wlen = main[1] - main[0]
        name = B[chain[0][0]]['name']; c = cfg.get(name)
        deck = c['deck'] if c else min(22, 6 + wlen / 40)
        gr = 0.045
        g0, g1 = max(g[0], wl + 0.6), max(g[-1], wl + 0.6)
        top = wl + deck + 3 * (1 - ((fs - (main[0] + main[1]) / 2) / max(1, (main[1] - main[0]) / 2 + 200)) ** 2).clip(0, 1)
        y = np.minimum(top, np.minimum(g0 + gr * fs, g1 + gr * (S - fs)))
        y = np.maximum(y, g + 0.6)
        ys = np.interp(s, fs, y)
        for j, fwd, o in seg:
            n = len(B[j]['pts']); yy = ys[o:o + n]
            roads[B[j]['i']].append([round(float(v), 1) for v in (yy if fwd else yy[::-1])])
        if c and c.get('tower') and wlen > 150:
            # towers stand a little inside the shores; the main span hangs between them
            sa, sb = main[0] + wlen * 0.04, main[1] - wlen * 0.04
            pa = [float(np.interp(sa, s, P[:, 0])), float(np.interp(sa, s, P[:, 1]))]; pb = [float(np.interp(sb, s, P[:, 0])), float(np.interp(sb, s, P[:, 1]))]
            prev = next((b for b in out if b['name'] == name), None)
            if prev is None or prev['span'] < sb - sa:
                if prev: out.remove(prev)
                out.append(dict(name=name, kind=c['kind'], tower=c['tower'], width=c.get('width', 28), deck=round(float(np.interp((sa + sb) / 2, fs, y)), 1), span=round(sb - sa, 1),
                                a=[round(v, 1) for v in pa], b=[round(v, 1) for v in pb], ya=round(float(np.interp(sa, fs, y)), 1), yb=round(float(np.interp(sb, fs, y)), 1),
                                ends=[[round(float(P[0][0]), 1), round(float(P[0][1]), 1), round(float(y[0]), 1)], [round(float(P[-1][0]), 1), round(float(P[-1][1]), 1), round(float(y[-1]), 1)]]))
    # the big named bridges: OSM splits them into many ways (carriageways, ramps, junctions), so a chain rarely spans
    # the whole bridge. Profile every way of the name together: up from the outermost ends of the whole group along
    # its axis (6 %, the steeper approaches of the old bridges) to the table's deck height
    for name, c in cfg.items():
        grp = [b for b in B if b['name'] == name and len(roads[b['i']]) > 4]
        if not grp: continue
        P = np.concatenate([b['pts'] for b in grp]); m = P.mean(0)
        u, sv, vt = np.linalg.svd(P - m, full_matrices=False); ax = vt[0]
        t = (P - m) @ ax; t0, t1 = t.min(), t.max()
        e0, e1 = m + ax * t0, m + ax * t1
        g0, g1 = max(float(sample_grid(L, H, [e0[0]], [e0[1]])[0]), wl + 0.6), max(float(sample_grid(L, H, [e1[0]], [e1[1]])[0]), wl + 0.6)
        for b in grp:
            tt = (b['pts'] - m) @ ax
            g = sample_grid(L, H, b['pts'][:, 0], b['pts'][:, 1])
            y = np.minimum(wl + c['deck'], np.minimum(g0 + 0.06 * (tt - t0), g1 + 0.06 * (t1 - tt)))
            y = np.maximum(y, g + 0.6)
            roads[b['i']][4] = [round(float(v), 1) for v in y]
        for o in out:
            if o['name'] != name: continue
            for k, key in (('ya', 'a'), ('yb', 'b')):
                tt = (np.array(o[key]) - m) @ ax
                o[k] = round(float(min(wl + c['deck'], g0 + 0.06 * (tt - t0), g1 + 0.06 * (t1 - tt))), 1)
            o['ends'] = [[round(float(e0[0]), 1), round(float(e0[1]), 1), round(g0, 1)], [round(float(e1[0]), 1), round(float(e1[1]), 1), round(g1, 1)]]
            o['deck'] = round(wl + c['deck'], 1)
    osm['out']['bridges'] = out
    print(f'  {len(chains)} bridge chains, {sum(1 for r in roads if len(r) > 4)} bridge ways over water with decks, structures: {[b["name"] for b in out]}', flush=True)

def write_heights(path, H):
    q = np.clip(np.round((H + 200) * 8), 0, 65535).astype(np.int64)
    d = q.copy(); d[:, 1:] = q[:, 1:] - q[:, :-1]
    raw = (d % 65536).astype('<u2').tobytes()
    with open(path, 'wb') as f: f.write(gzip.compress(raw, 9, mtime=0))
    return os.path.getsize(path)

# ---------------------------------------------------------------- OSM
def overpass(q, path, rounds=6):
    """Overpass query, cached. The public servers are often at capacity: retry across mirrors with exponential backoff.
    A reply with an error remark (a timeout part way) is incomplete: retried, never cached."""
    if os.path.exists(path): return json.load(open(path))
    for r in range(rounds):
        for url in ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.osm.jp/api/interpreter', 'https://overpass-api.de/api/interpreter',
                    'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']:
            try:
                try:
                    req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': UA})
                    d = urllib.request.urlopen(req, timeout=900, context=SSL_CTX).read()
                except urllib.error.URLError as e:
                    if 'CERTIFICATE' not in str(e): raise
                    # some mirrors' chains are only in the system store (which curl uses, Python's bundle may not)
                    import subprocess
                    d = subprocess.run(['curl', '-sf', '-m', '900', '-A', UA, '--data-urlencode', 'data@-', url], input=q.encode(), capture_output=True, check=True).stdout
                js = json.loads(d)
                if js.get('remark'):
                    print('   overpass remark:', js['remark'], flush=True)
                    if 'error' in js['remark'].lower(): raise RuntimeError('incomplete reply')
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, 'wb') as f: f.write(d)
                return js
            except Exception as e:
                print('   overpass', url, e, flush=True)
        time.sleep(min(300, 15 * 2 ** r))
    raise RuntimeError('overpass failed')

def overpass_split(bb, q, path, depth=0):
    """An Overpass query (body q, without its header) over the box bb, cached at path; when the servers give up on
    the box (a dense corner of a city), its four quarters, merged (and cached together at path)."""
    if os.path.exists(path): return json.load(open(path))
    try: return overpass(f'[out:json][timeout:900][maxsize:1073741824][bbox:{bb}];' + q, path, rounds=2 if depth < 2 else 6)
    except RuntimeError:
        if depth >= 2: raise
    s_, w_, n_, e_ = map(float, bb.split(',')); out, seen = [], set()
    for i in range(2):
        for j in range(2):
            sub = f'{s_ + (n_ - s_) * i / 2:.5f},{w_ + (e_ - w_) * j / 2:.5f},{s_ + (n_ - s_) * (i + 1) / 2:.5f},{w_ + (e_ - w_) * (j + 1) / 2:.5f}'
            for el in overpass_split(sub, q, path[:-5] + f'_{i}{j}.json', depth + 1)['elements']:
                if (el['type'], el['id']) not in seen: seen.add((el['type'], el['id'])); out.append(el)
    js = {'elements': out}
    with open(path, 'w') as f: json.dump(js, f)
    return js

def bbox(L, sq, pad=0):
    x0, z0, S = sq
    lat, lon = to_latlon(L, np.array([x0 - pad, x0 + S + pad, x0 - pad, x0 + S + pad]), np.array([z0 - pad, z0 - pad, z0 + S + pad, z0 + S + pad]))
    return f'{lat.min():.5f},{lon.min():.5f},{lat.max():.5f},{lon.max():.5f}'

def local_pts(L, geom):
    lat = np.array([g['lat'] for g in geom]); lon = np.array([g['lon'] for g in geom])
    x, z = to_local(L, lat, lon)
    return np.stack([x, z], 1)

def join_rings(parts):
    """Chain open way geometries (arrays of points) into closed rings."""
    rings, open_ = [], [p for p in parts if len(p) > 1]
    while open_:
        cur = open_.pop(0)
        changed = True
        while changed and np.hypot(*(cur[0] - cur[-1])) > 0.5:
            changed = False
            for i, q in enumerate(open_):
                for qq in (q, q[::-1]):
                    if np.hypot(*(cur[-1] - qq[0])) < 0.5:
                        cur = np.concatenate([cur, qq[1:]]); open_.pop(i); changed = True; break
                if changed: break
        if len(cur) >= 4 and np.hypot(*(cur[0] - cur[-1])) < 1: rings.append(cur)  # open leftovers (cut at the query box) would fill wrong areas
    return rings

def areas(L, js):
    """(tags, outer rings) for closed ways and multipolygon relations."""
    out = []
    for e in js['elements']:
        if e['type'] == 'way' and 'geometry' in e:
            pts = local_pts(L, e['geometry'])
            if len(pts) >= 4 and np.hypot(*(pts[0] - pts[-1])) < 0.5: out.append((e.get('tags', {}), [pts]))
        elif e['type'] == 'relation':
            outer = [local_pts(L, m['geometry']) for m in e.get('members', []) if m.get('role') in ('outer', '') and m.get('geometry')]
            rings = join_rings(outer)
            inner = join_rings([local_pts(L, m['geometry']) for m in e.get('members', []) if m.get('role') == 'inner' and m.get('geometry')])
            if rings: out.append((dict(e.get('tags', {}), _inner=inner), rings))  # holes: clearings in a forest, islands
    return out

def lines(L, js):
    return [(e.get('tags', {}), local_pts(L, e['geometry'])) for e in js['elements'] if e['type'] == 'way' and len(e.get('geometry', [])) > 1]

# (a way's points as OSM coordinate keys: ways that meet share a node, so the same key; roads.bin's topology)
def geom_keys(e):
    return [(round(g['lat'] * 1e7), round(g['lon'] * 1e7)) for g in e['geometry']]

def num(v, default=None):
    try: return float(str(v).split(';')[0].replace('m', '').replace(',', '.').strip())
    except Exception: return default

BKIND = {  # building tag -> kind code used by the runtime (src/realBuildings.js)
    'house': 0, 'detached': 0, 'residential': 0, 'semidetached_house': 0, 'terrace': 0, 'yes': 0, 'bungalow': 0, 'chalet': 0,
    'apartments': 1, 'dormitory': 1,
    'farm': 2, 'farm_auxiliary': 2, 'barn': 2, 'cowshed': 2, 'stable': 2, 'shed': 2, 'hut': 2, 'cabin': 2, 'sty': 2, 'garage': 2, 'garages': 2,
    'church': 3, 'chapel': 3, 'cathedral': 3,
    'industrial': 4, 'warehouse': 4, 'commercial': 4, 'retail': 4, 'supermarket': 4, 'service': 4, 'transportation': 4, 'train_station': 4, 'office': 4, 'hangar': 4,
    'hotel': 5,
    'stilt_house': 7,  # overwater bungalows (Bora Bora): on stilts above the lagoon
    'school': 6, 'public': 6, 'civic': 6, 'hospital': 6, 'university': 6, 'government': 6, 'kindergarten': 6,
}
ROOF = {'flat': 0, 'gabled': 1, 'hipped': 2, 'half-hipped': 2, 'pyramidal': 3, 'skillion': 4, 'onion': 3, 'dome': 3, 'round': 1, 'gambrel': 1, 'mansard': 2}
HCLASS = {'motorway': 0, 'trunk': 0, 'motorway_link': 0, 'trunk_link': 0, 'primary': 1, 'primary_link': 1, 'secondary': 1, 'secondary_link': 1,
          'tertiary': 2, 'tertiary_link': 2, 'unclassified': 3, 'residential': 3, 'living_street': 3}
HWIDTH = [10.5, 7.5, 6.5, 5]

def in_square(p, sq, m=0):
    x0, z0, S = sq
    return bool(((p[:, 0] >= x0 - m) & (p[:, 0] <= x0 + S + m) & (p[:, 1] >= z0 - m) & (p[:, 1] <= z0 + S + m)).any())

# the game's own airport (src/airportGround.js KEEP_PARTS, KEEP_BUILDING: inside its fence or on its lights' rows, and 5 m):
# no OSM buildings there. Kept in step with airportGround.js by hand (#358: the fence 25 m out from the airport's own things)
# (the plan every place without its own airport has; New York's is LaGuardia's real outline: tools/realworld/airfield.py, kern/airfields.h)
AIRPORT_KEEP = [(-310, 155, -955, 955), (-310, 475, -955, 325), (-230, 30, 930, 1235), (-230, 30, -1120, -930)]
def in_airport(p, m=5):
    return any(bool(((p[:, 0] > x0 - m) & (p[:, 0] < x1 + m) & (p[:, 1] > z0 - m) & (p[:, 1] < z1 + m)).any()) for x0, x1, z0, z1 in AIRPORT_KEEP)

# The ways off the street network (#228 follow-up): pedestrian streets and plazas, alleys and service roads, farm tracks,
# and paved footpaths that are streets in all but name. roads.bin keeps them as their own classes (MCLASS) with a
# surface (SURF): drawn as paving, narrow asphalt or gravel, driven on like any road, but no traffic, junction boxes,
# markings or kerbs (src/roads.js: rd.minor).
MINOR_Q = r'^(pedestrian|service|track)$'
PAVED = r'^(asphalt|paved|paving_stones|concrete|concrete:plates|concrete:lanes|sett|cobblestone|unhewn_cobblestone|bricks|granite|stone|metal|wood)$'
FOOT_SKIP = r'^(sidewalk|crossing|traffic_island|access_aisle|link)$'
MCLASS = {'service': 4, 'pedestrian': 5, 'footway': 5, 'path': 5, 'track': 6}
SERVICE_SKIP = ('driveway', 'drive-through', 'emergency_access')  # (driveways: short stubs into lots and garages, tens of thousands in Queens; the paved ground, cityGround, covers them)
SERVICE_W = {'alley': 3.5, 'parking_aisle': 5}
SURF = {'asphalt': 0, 'paved': 0, 'concrete': 1, 'concrete:plates': 1, 'concrete:lanes': 0, 'paving_stones': 1, 'sett': 1, 'cobblestone': 1, 'unhewn_cobblestone': 1,
        'bricks': 1, 'granite': 1, 'stone': 1, 'metal': 1, 'wood': 1, 'gravel': 2, 'fine_gravel': 2, 'compacted': 2, 'unpaved': 2, 'dirt': 2, 'ground': 2, 'earth': 2,
        'grass': 2, 'sand': 2, 'pebblestone': 2, 'mud': 2, 'rock': 2, 'grass_paver': 2}

def minor_way(tags, city):
    """(class, width, surface: 0 asphalt, 1 paving, 2 gravel) for a way off the street network, or None to leave it out."""
    hw = tags.get('highway'); c = MCLASS.get(hw)
    if c is None or tags.get('area') == 'yes' or tags.get('indoor') not in (None, 'no') or tags.get('level') not in (None, '0'): return None
    if tags.get('access') in ('private', 'no') and hw == 'service' and not city: return None  # (farmyards: the paved ground isn't there)
    if hw in ('footway', 'path'):
        if re.match(FOOT_SKIP, tags.get('footway', '')) or not re.match(PAVED, tags.get('surface', '')) or tags.get('covered') == 'yes': return None
    if hw == 'service' and (tags.get('service') in SERVICE_SKIP or (city and tags.get('service') == 'parking_aisle')): return None  # (a city's car parks: 23k aisles in New York, on ground cityGround paves anyway)
    surf = SURF.get(tags.get('surface', ''))
    if hw == 'track':
        if surf is None: surf = 0 if tags.get('tracktype') == 'grade1' else 2
        w = 3.0
    elif hw == 'service': surf = 0 if surf is None else surf; w = SERVICE_W.get(tags.get('service'), 4.5)
    elif hw == 'pedestrian': surf = 1 if surf is None or surf == 2 else surf; w = 6.0
    else: surf = 1 if surf is None or surf == 2 else surf; w = 3.0
    w = num(tags.get('width'), w) or w
    return c, min(max(w, 2.5), 12), surf

HWAYS = r'^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$'

def osm_api(L, bb, cache, step=0.08):
    """Fallback when every Overpass mirror is down: the main OSM API's map call (bbox <= 0.25 deg^2, 50k nodes), in
    tiles, parsed into Overpass-style elements (ways with geometry, relations with member geometry, tagged nodes).
    Fine for a modest area like a national park; relations reaching outside the box come back incomplete (their
    rings don't close and are dropped)."""
    import xml.etree.ElementTree as ET
    s_, w_, n_, e_ = map(float, bb.split(','))
    nodes, ways, rels, tagged = {}, {}, {}, []
    tiles = [(a, b) for a in np.arange(s_, n_, step) for b in np.arange(w_, e_, step)]
    print(f'  OSM API: {len(tiles)} tiles', flush=True)
    for k, (a, b) in enumerate(tiles):
        box = f'{b:.5f},{a:.5f},{min(b + step, e_):.5f},{min(a + step, n_):.5f}'
        p = fetch(f'https://api.openstreetmap.org/api/0.6/map?bbox={box}', os.path.join(cache, 'osm', 'api', f'{k}.xml'))
        for el in ET.parse(p).getroot():
            if el.tag not in ('node', 'way', 'relation'): continue
            tags = {t.get('k'): t.get('v') for t in el.findall('tag')}
            i = int(el.get('id'))
            if el.tag == 'node':
                nodes[i] = (float(el.get('lat')), float(el.get('lon')))
                if tags: tagged.append({'type': 'node', 'id': i, 'lat': nodes[i][0], 'lon': nodes[i][1], 'tags': tags})
            elif el.tag == 'way': ways[i] = (tags, [int(n.get('ref')) for n in el.findall('nd')])
            elif el.tag == 'relation': rels[i] = (tags, [(m.get('type'), int(m.get('ref')), m.get('role')) for m in el.findall('member')])
    geom = lambda refs: [{'lat': nodes[r][0], 'lon': nodes[r][1]} for r in refs if r in nodes]
    W = [{'type': 'way', 'id': i, 'tags': t, 'geometry': geom(r)} for i, (t, r) in ways.items()]
    R = [{'type': 'relation', 'id': i, 'tags': t, 'members': [{'type': 'way', 'ref': ref, 'role': role, 'geometry': geom(ways[ref][1])} for ty, ref, role in m if ty == 'way' and ref in ways]} for i, (t, m) in rels.items()]
    seen = set(); tagged = [n for n in tagged if not (n['id'] in seen or seen.add(n['id']))]
    print(f'  OSM API: {len(nodes)} nodes, {len(W)} ways, {len(R)} relations', flush=True)
    return W, R, tagged

# a railway way in osm.json: [kind (0 rail, 1 funicular), bridge, x,z..., class, tunnel]. class (the baked road layout's
# grade limit and bed, #294): 0 a main or branch line, 1 a yard's, siding's or spur's track (OSM service=*), 2 a narrow-gauge
# line, 3 a rack railway (rack=* but no), 4 a funicular
def rail_entry(tags, br, tun, flat_pts):
    rw = tags['railway']
    cls = 4 if rw == 'funicular' else 3 if tags.get('rack', 'no') != 'no' else 1 if tags.get('service') else 2 if rw == 'narrow_gauge' else 0
    return [1 if rw == 'funicular' else 0, br, flat_pts, cls, 1 if tun else 0]

def bake_rails(L, cache, out, api=False):
    """osm.json's railways alone, again from the cached OSM ways (bake.py LOC --only rails): every other key as it was."""
    bb = bbox(L, L['hi'], 500); hdr = f'[out:json][timeout:900][maxsize:1073741824][bbox:{bb}];'
    p = os.path.join(cache, 'osm', 'ways.json')
    if not api and os.path.exists(p): W = json.load(open(p))['elements']
    else:
        import re
        W = [w for w in osm_api(L, bb, cache)[0] if 'railway' in w['tags'] and re.match('^(rail|narrow_gauge|light_rail|funicular)$', w['tags']['railway'])]
    sq = L['hi']; q = lambda v: round(float(v), 1); flat = lambda pts: [q(c) for p in pts for c in p]; rails = []
    for e in [e for e in W if e['type'] == 'way' and len(e.get('geometry', [])) > 1]:
        tags = e.get('tags', {})
        if 'highway' in tags or 'railway' not in tags or tags['railway'] not in ('rail', 'narrow_gauge', 'light_rail', 'funicular'): continue
        pts = local_pts(L, e['geometry'])
        if not in_square(pts, sq, 200): continue
        tun = tags.get('tunnel') in ('yes', 'building_passage', 'culvert') or str(tags.get('layer', '0')).startswith('-')
        rails.append(rail_entry(tags, 1 if tags.get('bridge') not in (None, 'no') else 0, tun, flat(pts)))
    o = json.load(open(os.path.join(out, 'osm.json'))); o['rails'] = rails
    with open(os.path.join(out, 'osm.json'), 'w') as f: json.dump(o, f, separators=(',', ':'))
    print(f'  osm.json rails: {len(rails)} ({sum(r[4] for r in rails)} in tunnels)', flush=True)

def bake_streams(L, cache, out):
    """osm.json 'streams' (#566): the place's rivers and its valley's streams as water ribbons (src/waterways.js), from OSM
    waterways (cached): every river in the hi square, and the streams (over 400 m, not in a culvert) inside L['streams']'
    box (x0, z0, x1, z1), the rivers' stretches inside L['rivers'] box. Each: [half width m, x, z, x, z, ...] along the flow, every ~10 m (rivers 8 m). Width: the
    way's width tag, else 7 m half width for a river (the Weisse Luetschine's ~12-15 m bed), 1.5 m for a stream.
    bake.py LOC --only streams: every other key of osm.json as it was."""
    bb = bbox(L, L['hi'], 500); hdr = f'[out:json][timeout:900][bbox:{bb}];'
    js = overpass(hdr + '(way["waterway"~"^(river|stream|canal)$"];);out tags geom qt;', os.path.join(cache, 'osm', 'waterways.json'))
    sq = L['hi']; bx0, bz0, bx1, bz1 = L['streams']; res = []; n = {'river': 0, 'stream': 0}
    for t, P in sorted(lines(L, js), key=lambda e: (e[0].get('waterway', ''), float(e[1][0][0]), float(e[1][0][1]))):
        ww = t.get('waterway'); river = ww == 'river'
        if t.get('tunnel') in ('yes', 'culvert', 'flooded') or t.get('intermittent') == 'yes': continue
        if river:  # (the rivers' stretches in the wider box only: Interlaken's Aare to the valley's head)
            inb = (P[:, 0] > L['rivers'][0]) & (P[:, 0] < L['rivers'][2]) & (P[:, 1] > L['rivers'][1]) & (P[:, 1] < L['rivers'][3])
            if inb.sum() < 2: continue
            k = np.nonzero(inb)[0]; P = P[k[0]:k[-1] + 1]
        if not river:
            if ww != 'stream' or not ((P[:, 0] > bx0) & (P[:, 0] < bx1) & (P[:, 1] > bz0) & (P[:, 1] < bz1)).all(): continue
            if np.hypot(*np.diff(P, axis=0).T).sum() < 400: continue
        Q = resample_line(P, 8 if river else 10)
        Q = np.concatenate([Q, P[-1:]]) if len(Q) and np.hypot(*(Q[-1] - P[-1])) > 1 else Q
        if len(Q) < 2: continue
        w = num(t.get('width'), None); hw = min(30, w / 2) if w and w > 0.5 else (7 if river else 1.5)
        res.append([round(hw, 1)] + [round(float(c), 1) for p in Q for c in p]); n['river' if river else 'stream'] += 1
    o = json.load(open(os.path.join(out, 'osm.json'))); o['streams'] = res
    with open(os.path.join(out, 'osm.json'), 'w') as f: json.dump(o, f, separators=(',', ':'))
    print(f'  osm.json streams: {n["river"]} rivers, {n["stream"]} streams, {sum(len(r) // 2 for r in res)} points', flush=True)

def bake_osm(L, cache, api=False):
    bb = bbox(L, L['hi'], 500)
    hdr = f'[out:json][timeout:900][maxsize:1073741824][bbox:{bb}];'
    js_r = None; js_c = {'elements': []}
    city = L.get('city')
    try:
        if api: raise RuntimeError('--osm-api')
        # ways: tags + geometry; relations (multipolygons) also need their members ("body")
        if city: js_b = {'elements': []}  # a city's buildings are baked separately (city.py)
        else:
            js_b = overpass(hdr + 'way["building"];out tags geom qt;', os.path.join(cache, 'osm', 'buildings.json'))
            js_b['elements'] += overpass(hdr + 'relation["building"]["type"="multipolygon"];out body geom qt;', os.path.join(cache, 'osm', 'buildings_rel.json'))['elements']
        js_w = overpass(hdr + f'(way["highway"~"{HWAYS}"];'
                        'way["railway"~"^(rail|narrow_gauge|light_rail|funicular)$"];way["aerialway"~"^(cable_car|gondola|chair_lift|mixed_lift)$"];);out tags geom qt;', os.path.join(cache, 'osm', 'ways.json'))
        # (the ways off the street network: minor_way. Paved footpaths only; plazas as areas)
        q_x = (f'(way["highway"~"^(pedestrian|track)$"];way["highway"="service"]["service"!~"^({"|".join(SERVICE_SKIP)})$"];way["highway"~"^(footway|path)$"]["surface"~"{PAVED}"]["footway"!~"{FOOT_SKIP}"];'
               'way["place"="square"];way["area:highway"="pedestrian"];relation["highway"="pedestrian"];relation["place"="square"];);out tags geom qt;')
        if city:  # (a city's: in 3 x 3 boxes, one is too much for the public servers)
            s_, w_, n_, e_ = map(float, bb.split(',')); js_x = {'elements': []}; seen_x = set()
            for i in range(3):
                for j in range(3):
                    sub = f'{s_ + (n_ - s_) * i / 3:.5f},{w_ + (e_ - w_) * j / 3:.5f},{s_ + (n_ - s_) * (i + 1) / 3:.5f},{w_ + (e_ - w_) * (j + 1) / 3:.5f}'
                    for el in overpass_split(sub, q_x, os.path.join(cache, 'osm', f'minor_{i}_{j}.json'))['elements']:
                        if (el['type'], el['id']) not in seen_x: seen_x.add((el['type'], el['id'])); js_x['elements'].append(el)
        else: js_x = overpass(hdr + q_x, os.path.join(cache, 'osm', 'minor.json'))
        js_l = overpass(hdr + '(way["natural"~"^(water|wood|glacier|scrub)$"];way["landuse"~"^(forest|reservoir|basin)$"];way["waterway"="riverbank"];);out tags geom qt;', os.path.join(cache, 'osm', 'land.json'))
        js_l['elements'] += overpass(hdr + '(relation["natural"~"^(water|wood|glacier|scrub)$"];relation["landuse"~"^(forest|reservoir)$"];);out body geom qt;', os.path.join(cache, 'osm', 'land_rel.json'))['elements']
        if L.get('river'): js_r = overpass(hdr + 'way["waterway"="river"];out tags geom qt;', os.path.join(cache, 'osm', 'rivers.json'))
        if city:  # parks and lawns (trees, grass), piers (land), the coastline (where the sea is)
            # (both optional: the public Overpass servers are often at capacity. Without parks there are fewer park trees;
            # without the coastline the sea comes from the hydro-flattened heights, see carve_water)
            try: js_l['elements'] += overpass(hdr + '(way["leisure"~"^(park|garden|golf_course|nature_reserve)$"];way["landuse"~"^(grass|recreation_ground|cemetery)$"];relation["leisure"~"^(park|nature_reserve)$"];);out body geom qt;', os.path.join(cache, 'osm', 'parks.json'), rounds=2)['elements']
            except RuntimeError: print('   no parks (Overpass busy)', flush=True)
            try: js_c = overpass(hdr + '(way["natural"="coastline"];way["man_made"~"^(pier|breakwater)$"];);out tags geom qt;', os.path.join(cache, 'osm', 'coast.json'), rounds=2)
            except RuntimeError: print('   no coastline (Overpass busy): the sea from the heights', flush=True)
        try: js_p = overpass(f'[out:json][timeout:120][bbox:{bb}];(node["place"~"^(city|town|village)$"];);out body;', os.path.join(cache, 'osm', 'places.json'))
        except RuntimeError: js_p = {'elements': []}; print('   no place names (Overpass busy): towns left out', flush=True)
    except RuntimeError as e:
        print('  Overpass unavailable, using the OSM API:', e, flush=True)
        import re
        W, R, Nd = osm_api(L, bb, cache)
        has = lambda t, k, rx: k in t and re.match(rx, t[k])
        js_b = {'elements': [w for w in W if 'building' in w['tags']] + [r for r in R if 'building' in r['tags'] and r['tags'].get('type') == 'multipolygon']}
        js_x = {'elements': [w for w in W if has(w['tags'], 'highway', MINOR_Q) or has(w['tags'], 'highway', '^(footway|path)$') or w['tags'].get('place') == 'square' or w['tags'].get('area:highway') == 'pedestrian']
                + [r for r in R if r['tags'].get('highway') == 'pedestrian' or r['tags'].get('place') == 'square']}
        js_w = {'elements': [w for w in W if has(w['tags'], 'highway', HWAYS) or has(w['tags'], 'railway', '^(rail|narrow_gauge|light_rail|funicular)$') or has(w['tags'], 'aerialway', '^(cable_car|gondola|chair_lift|mixed_lift)$')]}
        land = lambda t: has(t, 'natural', '^(water|wood|glacier|scrub)$') or has(t, 'landuse', '^(forest|reservoir|basin)$')
        js_l = {'elements': [w for w in W if land(w['tags']) or w['tags'].get('waterway') == 'riverbank'] + [r for r in R if land(r['tags'])]}
        js_r = {'elements': [w for w in W if w['tags'].get('waterway') == 'river']}
        js_p = {'elements': [n for n in Nd if has(n['tags'], 'place', '^(city|town|village)$')]}
    sq = L['hi']
    q = lambda v: round(float(v), 1)
    flat = lambda pts: [q(c) for p in pts for c in p]
    # ---- buildings
    blds = []
    for tags, rings in areas(L, js_b):
        ring = max(rings, key=len)
        if not in_square(ring, sq) or in_airport(ring): continue
        bt = tags.get('building', 'yes')
        if bt in ('roof', 'no', 'construction', 'ruins', 'collapsed', 'carport', 'bridge'): continue
        kind = BKIND.get(bt, 0)
        if tags.get('amenity') == 'place_of_worship' and kind == 0: kind = 3
        if tags.get('tourism') in ('hotel', 'alpine_hut', 'guest_house') and kind in (0, 2): kind = 5
        lv = num(tags.get('building:levels')); h = num(tags.get('height')); rh = num(tags.get('roof:height'))
        rs = ROOF.get(tags.get('roof:shape', ''), -1)
        mh = num(tags.get('min_height'), 0) or 0
        r = ring[:-1]
        if len(r) < 3: continue
        a = 0.5 * np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])
        if abs(a) < 6: continue
        if a < 0: r = r[::-1]  # consistent winding: positive signed area in (x, z)
        blds.append([kind, q(h if h is not None else -1), q(lv if lv is not None else -1), rs, q(rh if rh is not None else -1), q(mh), flat(r)])
    # ---- roads / rail / cable cars
    roads, rails, cables, tunnels, bridges = [], [], [], [], []
    road_meta, tunnel_meta = [], []  # per road / tunnel: (its points' OSM keys, its tags): roads.bin (bake_roadnet)
    for e in [e for e in js_w['elements'] if e['type'] == 'way' and len(e.get('geometry', [])) > 1]:
        tags, pts = e.get('tags', {}), local_pts(L, e['geometry'])
        if not in_square(pts, sq, 200): continue
        tun = tags.get('tunnel') in ('yes', 'building_passage', 'culvert') or str(tags.get('layer', '0')).startswith('-')
        br = 1 if tags.get('bridge') not in (None, 'no') else 0
        if 'highway' in tags:
            c = HCLASS[tags['highway']]
            w = num(tags.get('width'), HWIDTH[c]); w = min(max(w, 3.5), 16)
            if tun: tunnels.append([c, q(w), flat(pts)]); tunnel_meta.append((geom_keys(e), tags)); continue  # [class, width, x,z...]: not drawn yet
            roads.append([c, q(w), br, flat(pts)]); road_meta.append((geom_keys(e), tags))
            if br and city: bridges.append(dict(i=len(roads) - 1, name=tags.get('name', ''), pts=pts, layer=num(tags.get('layer'), 1)))
        elif 'railway' in tags:
            rails.append(rail_entry(tags, br, tun, flat(pts)))  # (a tunnel's: only the baked road layout draws it, #294)
        elif 'aerialway' in tags:
            cables.append([{'cable_car': 0, 'gondola': 1}.get(tags['aerialway'], 2), flat(pts)])
    # ---- places
    places = []
    for e in js_p['elements']:
        t = e.get('tags', {})
        x, z = to_local(L, e['lat'], e['lon'])
        if in_square(np.array([[x, z]]), sq) and t.get('name'):
            places.append([t['name'], q(x), q(z), t['place']])
    # ---- ways off the street network (minor_way) and plazas: roads.bin (bake_roadnet)
    minor, minor_meta, plazas = [], [], []
    P0 = np.array([[p[1], p[2]] for p in places]) if places else np.zeros((0, 2))
    near_place = lambda pts: len(P0) and float(np.min(np.hypot(*(pts.mean(0)[:, None] - P0.T)))) < 700
    seen = set()
    for e in [e for e in js_x['elements'] if e['type'] == 'way' and len(e.get('geometry', [])) > 1]:
        if e['id'] in seen: continue
        seen.add(e['id'])
        tags, pts = e.get('tags', {}), local_pts(L, e['geometry'])
        if not in_square(pts, sq, 200): continue
        m = minor_way(tags, city)
        if m is None: continue
        c, w, sf = m
        if tags.get('tunnel') not in (None, 'no') or tags.get('highway') in ('footway', 'path') and not city and not near_place(pts): continue  # (no paths in tunnels; outside a city only the villages' paved lanes, not the hiking trails)
        br = 1 if tags.get('bridge') not in (None, 'no') else 0
        lay = num(tags.get('layer'), 0) or 0
        if br or lay != 0: continue  # (no footbridges, nothing on another level: a deck, a promenade over a bridge's roadway; a footbridge would be drawn as a road bridge, piers and parapets)
        minor.append([c, q(w), br, flat(pts), sf]); minor_meta.append((geom_keys(e), tags))
    for tags, rings in areas(L, js_x):
        if not (tags.get('place') == 'square' or tags.get('area:highway') == 'pedestrian' or (tags.get('highway') == 'pedestrian' and tags.get('area') == 'yes') or (tags.get('highway') == 'pedestrian' and tags.get('type') == 'multipolygon')): continue
        if tags.get('leisure') or tags.get('landuse') in ('grass', 'meadow', 'forest') or tags.get('natural') or tags.get('building') or tags.get('area') == 'no': continue  # (a park mapped as a square)
        for r in rings:
            r = r[:-1] if np.hypot(*(r[0] - r[-1])) < 0.5 else r
            if len(r) < 3 or not in_square(r, sq) or in_airport(r): continue
            a = 0.5 * np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])
            if abs(a) < 25 or abs(a) > 60000: continue
            if a < 0: r = r[::-1]
            plazas.append([5, SURF.get(tags.get('surface', ''), 1) if SURF.get(tags.get('surface', ''), 1) != 2 else 1, flat(r)])
    print(f'  off the street network: {len(minor)} ways, {len(plazas)} plazas', flush=True)
    land = areas(L, js_l)
    print(f'  {len(blds)} buildings, {len(roads)} roads, {len(rails)} rails, {len(cables)} cable cars, {len(land)} land areas, {len(places)} places', flush=True)
    res = dict(out=dict(buildings=blds, roads=roads, rails=rails, cables=cables, places=places, tunnels=tunnels), land=land, roads=roads, blds=blds, rails=rails, js_r=js_r, road_meta=road_meta, tunnels=tunnels, tunnel_meta=tunnel_meta, minor=minor, minor_meta=minor_meta, plazas=plazas)
    if city:
        res['coast'] = [pts for tags, pts in lines(L, js_c) if tags.get('natural') == 'coastline']
        res['piers'] = [rings[0] for tags, rings in areas(L, js_c) if tags.get('man_made')]
        res['bridges'] = bridges
    return res

def raster(L, N, polys, value, img=None, grid=False):
    """Draw polygons (arrays of x,z) into an N x N 8-bit image over the hi square.
    grid=False: pixel areas (image texels); grid=True: N samples edge to edge (height grid)."""
    x0, z0, S = L['hi']
    img = img if img is not None else Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(img)
    k = (N - 1) / S if grid else N / S
    o = 0 if grid else -0.5  # PIL draws pixel i at coordinate i; a texel centre sits half a texel in
    for p in polys:
        d.polygon([((x - x0) * k + o, (z - z0) * k + o) for x, z in p], fill=value)
    return img

def water_areas(osm):
    return [(t, rings) for t, rings in osm['land'] if t.get('natural') == 'water' or t.get('landuse') in ('reservoir', 'basin') or t.get('waterway') == 'riverbank']

def sea_mask(L, H, coast):
    """Where the sea is, from the OSM coastline (land on its left, water on its right): the coastline cuts the height
    grid into regions, and samples just either side of every coastline segment vote on whether a region is sea.
    Regions with no votes (inland) are land."""
    from scipy import ndimage
    N = H.shape[0]; x0, z0, S = L['hi']; k = (N - 1) / S
    wall = Image.new('L', (N, N), 0); d = ImageDraw.Draw(wall)
    votes = []
    for P in coast:
        G = np.stack([(P[:, 0] - x0) * k, (P[:, 1] - z0) * k], 1)
        d.line([tuple(p) for p in G], fill=255, width=1)
        a, b = G[:-1], G[1:]; m = (a + b) / 2; t = b - a; L_ = np.hypot(t[:, 0], t[:, 1]) + 1e-9
        rt = np.stack([-t[:, 1], t[:, 0]], 1) / L_[:, None]  # to the right of the way in the local frame: the water
        votes.append((m + rt * 1.6, 1)); votes.append((m - rt * 1.6, -1))
    w = np.asarray(wall) > 0
    lab, n = ndimage.label(~w)
    score = np.zeros(n + 1)
    for pts, v in votes:
        i, j = np.round(pts[:, 0]).astype(int), np.round(pts[:, 1]).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < N) & (j < N)
        np.add.at(score, lab[j[ok], i[ok]], v)
    sea = score > 0; sea[0] = False
    m = sea[lab]
    _, (iy, ix) = ndimage.distance_transform_edt(w, return_indices=True)  # the coastline pixels themselves: like their neighbours
    m = np.where(w, m[iy, ix], m)
    print(f'  coastline: {n} regions, {int(sea.sum())} sea, {int(m.sum())} sea samples', flush=True)
    return m

def carve_water(L, H, osm):
    """Lakes in the valley floor become real (game) water: carve them under the location's water level, and keep
    every other ground at least a little above it. Mountain lakes get carved at their own level and listed, so the
    runtime can lay flat water meshes on them."""
    from scipy import ndimage
    N = H.shape[0]; wl = L['water']; sp = L['hi'][2] / (N - 1)
    # (the lakes drawn SUB times finer, then every SUB-th point taken: PIL fills a polygon's outline too, so drawn at the grid's
    # own spacing every sample the shore line passed near counted as water, up to a sample (19.5 m) onto the land, #358 pins 7-9)
    SUB = 4; NS = SUB * (N - 1) + 1
    low, lakes = Image.new('L', (NS, NS), 0), []
    for t, rings in water_areas(osm):
        for r in rings:
            mk = np.asarray(raster(L, N, [r], 255, grid=True)) > 0
            if mk.sum() == 0: continue
            hs = H[mk]
            river = t.get('water') in ('river', 'stream', 'canal', 'stream_pool', 'rapids') or t.get('waterway') == 'riverbank'
            lo, hi_ = np.percentile(hs, 10), np.percentile(hs, 90)
            if np.median(hs) < wl + 8 and hi_ < wl + 12: raster(L, NS, [r], 255, low, grid=True)
            elif river or hi_ - lo > 12: continue  # rivers running downhill / water on slopes: the imagery shows them
            elif mk.sum() >= 4:
                lvl = float(np.percentile(hs, 25))
                lakes.append([round(lvl, 1), [round(float(c), 1) for p in r[:-1] for c in p]])
                er = ndimage.binary_dilation(mk, iterations=1)
                d = ndimage.distance_transform_edt(er) * sp
                H[er] = np.minimum(H[er], lvl - 0.8 - np.minimum(25, d[er] * 0.12))
    mk = np.asarray(low)[::SUB, ::SUB] > 0
    if osm.get('coast'): mk |= sea_mask(L, H, osm['coast'])
    elif L.get('coast'):  # no coastline data: the heights are hydro-flattened at sea level, so big low areas are the sea
        lab, n = ndimage.label(H < wl + 0.35); sz = np.bincount(lab.ravel())
        big = sz > 3000; big[0] = False
        mk |= ndimage.binary_closing(big[lab], iterations=1)
        print(f'  sea from the heights (no coastline): {int(big[lab].sum())} samples', flush=True)
    if osm.get('piers'):  # piers and breakwaters stand out of the water
        pier = np.asarray(raster(L, N, osm['piers'], 255, grid=True)) > 0
        mk &= ~pier; H[pier] = np.maximum(H[pier], wl + 1.8)
    d = ndimage.distance_transform_edt(mk) * sp
    k, dmax = L.get('depth', (0.14, 90))
    H = np.where(mk, wl - 1.2 - np.minimum(dmax, d * k), np.maximum(H, wl + 0.6)).astype(np.float32)
    osm['out']['lakes'] = lakes
    print(f'  carved {int(mk.sum())} lake samples, {len(lakes)} mountain lakes', flush=True)
    return H

def rgb_forest(img, N):
    """Forest density 0..1 from the aerial photo itself: the rims' ponderosa pine and pinyon-juniper canopy is
    dark olive green against tan soil, red rock and (blue-grey) shadow. (NAIP's near-infrared band would be better,
    but the ImageServer only hands out one band at a time and is very slow.) Smoothed over ~25 m."""
    from scipy import ndimage
    f = np.asarray(Image.fromarray(img).resize((N, N), Image.BOX)).astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    s = r + g + b + 1
    exg = (2 * g - r - b) / s  # excess green
    lum = s / 3
    p = np.percentile(exg, [5, 25, 50, 75, 95])
    print('  excess-green percentiles 5/25/50/75/95:', p.round(3), flush=True)
    v = np.clip((exg - 0.095) / 0.07, 0, 1) * np.clip((150 - lum) / 50, 0, 1) * np.clip((lum - 18) / 15, 0, 1)
    return ndimage.gaussian_filter(v, 2.5 * N / 4096)

def bake_cover(L, osm, N, base=None, forest=None):
    """Vegetation mask over the hi square: 0 = nothing grows (buildings, roads, water, glacier), else 1 + forest * 254.
    base: a starting mask (sea locations: the sea and the imagery's green canopy, tools/realworld/sea.py).
    forest: a density map (rgb_forest) instead of the mapped OSM forests."""
    land = osm['land']
    if forest is not None:
        f = np.clip(1 + np.round(forest * 16) / 16 * 254 + 0.5, 1, 255).astype(np.uint8)  # 17 levels: plenty, and a much smaller PNG
        img = Image.fromarray(np.minimum(f, base) if base is not None else f)
    else:
        city = L.get('city')
        img = Image.fromarray(base) if base is not None else Image.new('L', (N, N), 0 if city else 1)  # a city is paved unless mapped as green
        green = []
        if city:  # parks: scattered trees on lawns; golf courses and cemeteries: fewer
            green = [(lambda t: t.get('leisure') in ('park', 'garden', 'nature_reserve') or t.get('landuse') == 'recreation_ground', 28),
                     (lambda t: t.get('landuse') in ('grass', 'cemetery') or t.get('leisure') == 'golf_course', 22)]
        for test, v in green + [(lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood', 255), (lambda t: t.get('natural') == 'scrub', 110), (lambda t: t.get('natural') == 'glacier', 0)]:
            raster(L, N, [r for t, rings in land if test(t) for r in rings], v, img)
            raster(L, N, [r for t, rings in land if test(t) for r in t.get('_inner', [])], 1, img)  # clearings
    raster(L, N, [r for t, rings in water_areas(osm) for r in rings], 0, img)
    rivers = osm['out'].get('rivers')
    if rivers is None and os.path.exists(L.get('_osm_json', '')): rivers = json.load(open(L['_osm_json'])).get('rivers', [])
    for flat in rivers or []:  # the baked river ribbons (bake_river)
        R = np.array(flat).reshape(-1, 4); x0, z0, S = L['hi']; k = N / S
        for a, b in zip(R[:-1], R[1:]):
            ImageDraw.Draw(img).line([((a[0] - x0) * k - 0.5, (a[1] - z0) * k - 0.5), ((b[0] - x0) * k - 0.5, (b[1] - z0) * k - 0.5)], fill=0, width=max(1, int(round(2 * a[3] * k))))
    x0, z0, S = L['hi']; k = N / S
    d = ImageDraw.Draw(img)
    for c, w, br, pts, *_ in osm['roads']:
        P = np.array(pts).reshape(-1, 2)
        d.line([((x - x0) * k - 0.5, (z - z0) * k - 0.5) for x, z in P], fill=0, width=max(1, int(round((w + 4) * k))))
    for kind, br, pts, *more in osm['rails']:
        if more and more[1]: continue  # (in a tunnel)
        P = np.array(pts).reshape(-1, 2)
        d.line([((x - x0) * k - 0.5, (z - z0) * k - 0.5) for x, z in P], fill=0, width=max(1, int(round(8 * k))))
    for b in osm['blds']:
        P = np.array(b[6]).reshape(-1, 2)
        c = P.mean(0); ext = np.abs(P - c).max(0)
        P = c + (P - c) * (1 + 4 / max(3, ext.min()))  # ~4 m clearance round the house
        d.polygon([((x - x0) * k - 0.5, (z - z0) * k - 0.5) for x, z in P], fill=0)
    return img

# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('loc', choices=sorted(LOCS))
    ap.add_argument('--cache', default=os.path.expanduser('~/.cache/skywright-real'))
    ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'real'))
    ap.add_argument('--only', default='heights,imagery,osm,city')
    ap.add_argument('--osm-api', action='store_true', help='skip Overpass, read the main OSM API (small areas only)')
    a = ap.parse_args()
    L = dict(LOCS[a.loc], id=a.loc); only = set(a.only.split(','))
    cache = os.path.join(a.cache, a.loc); out = os.path.join(a.out, a.loc)
    L['_osm_json'] = os.path.join(out, 'osm.json')
    os.makedirs(out, exist_ok=True)
    if only == {'rails'}: return bake_rails(L, cache, out, a.osm_api)
    if only == {'streams'}: return bake_streams(L, cache, out)
    print('osm', flush=True)
    osm = bake_osm(L, cache, a.osm_api)  # heights need the lakes
    hi = None
    sea = None
    if L.get('sea'):  # coasts, lagoons and reefs (bathymetry from the imagery) instead of lakes
        import sea
        osm['out']['piers'] = sea.piers(L, L['hi'], cache)
    if L.get('city'):  # a city: every building footprint (vegetation mask, roofs cleared from the photo), baked as meshes below
        import city
        cb = city.load_buildings(L, cache)
        osm['blds'] = [[0, 0, 0, 0, 0, 0, b['ring']] for b in cb['blds'] if not b['part']]
        osm['clear'] = [[0, 0, 0, 0, 0, 0, b['ring']] for b in cb['blds'] if not b['part'] and b['tall']]
    hi = None
    if 'heights' in only:
        print('heights', flush=True)
        far = bake_heights(L, L['far'], L['farN'], L['farZoomH'], cache)
        if L.get('seabed'): far = np.maximum(far, L['seabed'])  # (bathymetry spikes)
        hi = bake_heights(L, L['hi'], L['hiN'], L['hiZoomH'], cache)
        if sea: hi, far = sea.bake_sea(L, hi, far, cache); osm['out']['lakes'] = []
        else: hi = carve_water(L, hi, osm)
        if L.get('river'): hi = bake_river(L, hi, osm, osm['js_r'])
        print('  hi range', float(hi.min()), float(hi.max()), ' far', float(far.min()), float(far.max()))
        print('  runway centre height', float(hi[int(round(-L['hi'][1] / L['hi'][2] * (L['hiN'] - 1))), int(round(-L['hi'][0] / L['hi'][2] * (L['hiN'] - 1)))]))
        print('  hi.bin.gz', write_heights(os.path.join(out, 'hi.bin.gz'), hi))
        print('  far.bin.gz', write_heights(os.path.join(out, 'far.bin.gz'), far))
    elif L.get('city') or L.get('bridges'):
        hi = read_heights(os.path.join(out, 'hi.bin.gz'), L['hiN'])
    if L.get('bridges') and osm.get('bridges'): bridge_profiles(L, hi, osm)
    if L.get('city') and 'city' in only:
        print('city', flush=True)
        city.bake_city(L, hi, cb, out, cache, osm)
    def write_cover(forest=None):
        cover = bake_cover(L, osm, L.get('coverN', L['hiImg']), sea.cover_base(L, cache, out) if sea else None, forest)
        if sea: cover = sea.bare_cliffs(L, cover, out)
        if L.get('parkTrees'): import parktrees; cover = parktrees.apply(L, cover, cache, H=hi)  # (where the parks' trees really stand, from the photo: #552)
        cover.save(os.path.join(out, 'cover.png'), optimize=True)
        print('  cover.png', os.path.getsize(os.path.join(out, 'cover.png')), flush=True)
    if 'osm' in only:
        if L.get('forest') != 'rgb': write_cover()  # (forest from the photo: written with the imagery)
        old = json.load(open(os.path.join(out, 'osm.json'))) if os.path.exists(os.path.join(out, 'osm.json')) else {}
        for k in ('lakes', 'rivers', 'riverStart'):  # made with the heights
            if k not in osm['out'] and k in old: osm['out'][k] = old[k]
        bake_roadnet(L, osm, os.path.join(out, 'roads.bin.gz'), Image.open(os.path.join(out, 'cover.png')) if L.get('city') else None)  # (every road and tunnel, with its topology)
        osm['out'].pop('roads', None); osm['out'].pop('tunnels', None)  # (now in roads.bin.gz)
        with open(os.path.join(out, 'osm.json'), 'w') as f: json.dump(osm['out'], f, separators=(',', ':'))
        print('  osm.json', os.path.getsize(os.path.join(out, 'osm.json')), flush=True)
    meta_p = os.path.join(out, 'meta.json')
    meta = json.load(open(meta_p)) if os.path.exists(meta_p) else {}
    if 'imagery' in only:
        print('imagery', flush=True)
        for key, N in (('far', L['farImg']), ('hi', L['hiImg'])):
            if L.get('imagery') == 'naip':
                try: img = bake_image_naip(L, L[key], N, L['naipM'] if key == 'hi' else L['naipFarM'], cache, key)
                except RuntimeError as e:
                    if key == 'hi': raise
                    print('  NAIP far imagery failed, Sentinel-2 instead:', e, flush=True); img = bake_image(L, L[key], N, L['farZoomI'], cache)
            elif L.get('imagery') == 'naiptiles' and key == 'hi': img = bake_image(L, L[key], N, L[key + 'ZoomI'], cache, 'naip')  # (the tile cache: a city's 28 km at zoom 15)
            else: img = bake_image(L, L[key], N, L[key + 'ZoomI'], cache)
            if key == 'hi':
                if L.get('deshadow'):
                    H = hi if hi is not None else read_heights(os.path.join(out, 'hi.bin.gz'), L['hiN'])
                    sp = L['hi'][2] / (L['hiN'] - 1)
                    az, el = sun_from_image(L, img, H, sp)
                    meta['sun'] = [round((az + L.get('north', 0)) % 360, 1), round(el, 1)]  # true azimuth, elevation
                    img = deshadow(L, img, H, sp, az, el)
                if L.get('unsmear'): img = unsmear(L, img, hi if hi is not None else read_heights(os.path.join(out, 'hi.bin.gz'), L['hiN']))
                if L.get('imagery') == 'naip': img = grade(img)
                if L.get('forest') == 'rgb': write_cover(rgb_forest(img, L.get('coverN', L['hiImg'])))
                img = clear_roofs(L, img, osm)
            if key == 'hi' and sea: img = sea.fix_summit_cloud(L, sea.fill_pad(L, img, out), out)
            p = os.path.join(out, key + '.jpg')
            Image.fromarray(img).save(p, quality=86 if key == 'hi' else 88, optimize=True, progressive=True)
            print(' ', key + '.jpg', os.path.getsize(p), flush=True)
            if key == 'hi':
                for n in L.get('hiTiers', ()):  # smaller files for the lower quality tiers
                    p = os.path.join(out, f'hi-{n // 1024}k.jpg')
                    Image.fromarray(img).resize((n, n), Image.LANCZOS).save(p, quality=86, optimize=True, progressive=True)
                    print(' ', os.path.basename(p), os.path.getsize(p), flush=True)
    meta.update(id=a.loc, lat0=L['lat0'], lon0=L['lon0'], north=L.get('north', 0), rwyH=L['rwyH'], water=L['water'],
                hi=dict(x0=L['hi'][0], z0=L['hi'][1], size=L['hi'][2], n=L['hiN']),
                far=dict(x0=L['far'][0], z0=L['far'][1], size=L['far'][2], n=L['farN']))
    if L.get('hiTiers'): meta['img'] = {str(L['hiImg']): 'hi.jpg', **{str(n): f'hi-{n // 1024}k.jpg' for n in L['hiTiers']}}
    with open(meta_p, 'w') as f: json.dump(meta, f, indent=1)

def read_heights(path, n):
    q = np.frombuffer(gzip.decompress(open(path, 'rb').read()), '<u2').reshape(n, n).astype(np.int64)
    return (np.cumsum(q, axis=1) % 65536 / 8 - 200).astype(np.float32)

if __name__ == '__main__':
    main()
