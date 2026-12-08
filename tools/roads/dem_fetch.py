#!/usr/bin/env python3
"""Fetch the 1 m bare-earth DEM (USGS 3DEP ImageServer; NYC = its 2017 LiDAR, NJ = 3DEP) into a place's DEM cache, the
truth the road scorecard measures against (tools/roads/README.md; read by tools/bake/dem.mjs, which documents the
format). Kept out of the repo: <main checkout>/.cache/dem/<place>/truth/ (or SKY_DEM_CACHE/<place>/truth/). Fetched once: a
piece already there is not fetched again.

  python3 tools/roads/dem_fetch.py PLACE mosaic NAME X0 Z0 X1 Z1   a 1 m mosaic over a game-frame box (2000 px per request)
  python3 tools/roads/dem_fetch.py PLACE windows FILE.json          50 m windows (100 x 100, 0.5 m) round each [x, z] in
                                                                    FILE (a JSON list), added to the place's window pack
The scorecard (score.mjs) writes the windows it lacks to .cache/dem/<place>/missing.todo and runs this.
"""
import io, json, math, os, sys, urllib.request
import concurrent.futures as cf
import numpy as np
from PIL import Image

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
URL = ('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=%f,%f,%f,%f'
       '&bboxSR=4326&imageSR=4326&size=%d,%d&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image')
WIN, WPX, RES = 25.0, 100, 1e-5  # (a window: +-25 m east-west round its centre, as many degrees north-south (square pixels), 100 px a side; a mosaic's pixel, degrees)


def main_root():
    g = os.path.join(REPO, '.git')
    if os.path.isfile(g):
        line = open(g).read().strip()
        if line.startswith('gitdir:'):
            return line[7:].strip().split('/.git/worktrees/')[0]
    return REPO


def cache_dir(place):
    base = os.environ.get('SKY_DEM_CACHE') or os.path.join(main_root(), '.cache', 'dem')
    d = os.path.join(base, place, 'truth'); os.makedirs(d, exist_ok=True); return d  # (truth/: only this script writes it)


def frame(place):
    """game x, z -> lat, lon (realworld.js toLocal inverted), from the place's meta.json"""
    m = json.load(open(os.path.join(REPO, 'assets', 'real', place, 'meta.json')))
    lat0, lon0, th = m['lat0'], m['lon0'], math.radians(m.get('north', 0)); d = math.pi / 180; R = 6371008.8
    def ll(x, z):
        zp = -z; c, s = math.cos(th), math.sin(th); E = c * x + s * zp; N = -s * x + c * zp
        return lat0 + N / (R * d), lon0 + E / (R * d * math.cos(lat0 * d))
    return ll, lat0


def get(bb, w, h):
    err = None
    for _ in range(3):
        try:
            b = urllib.request.urlopen(URL % (*bb, w, h), timeout=120).read()
            a = np.array(Image.open(io.BytesIO(b)), dtype=np.float32); a[a < -100] = np.nan; return a
        except Exception as e:  # (the service drops a request now and then)
            err = e
    raise err


def mosaic(place, name, x0, z0, x1, z1):
    d = cache_dir(place)
    if os.path.exists(os.path.join(d, name + '.json')): print(name, 'already cached'); return
    ll, lat0 = frame(place); R = 6371008.8; dg = math.pi / 180
    cs = [ll(x, z) for x in (x0, x1) for z in (z0, z1)]
    la0, la1 = min(c[0] for c in cs), max(c[0] for c in cs); lo0, lo1 = min(c[1] for c in cs), max(c[1] for c in cs)
    # (pixels square in degrees, RES a side (~1.1 m north-south, 0.84 m east-west): asked for others, the server widens
    # the box it returns to make them square, about its centre, and the rows land stretched (the #599 prototype's
    # mosaics were, 1.32x north-south, metres off away from their centres)
    W = int(math.ceil((lo1 - lo0) / RES)); H = int(math.ceil((la1 - la0) / RES)); lo1 = lo0 + W * RES; la1 = la0 + H * RES; T = 2000
    img = np.full((H, W), np.nan, np.float32)
    for ty in range(0, H, T):
        for tx in range(0, W, T):
            h = min(T, H - ty); w = min(T, W - tx)
            a0 = la1 - (ty + h) / H * (la1 - la0); a1 = la1 - ty / H * (la1 - la0); b0 = lo0 + tx / W * (lo1 - lo0); b1 = lo0 + (tx + w) / W * (lo1 - lo0)
            img[ty:ty + h, tx:tx + w] = get((b0, a0, b1, a1), w, h)
    img.tofile(os.path.join(d, name + '.f32'))
    json.dump({'w': W, 'h': H, 'lat0': la0, 'lat1': la1, 'lon0': lo0, 'lon1': lo1, 'file': name + '.f32', 'box': [x0, z0, x1, z1]}, open(os.path.join(d, name + '.json'), 'w'))
    print(name, W, H, 'nan share', float(np.isnan(img).mean()))


def add_windows(place, centres, arrays=None):
    """centres: [[x, z], ...]; arrays: their 100 x 100 rows if already fetched (else fetched here, 8 at a time)"""
    d = cache_dir(place); ll, lat0 = frame(place); R = 6371008.8; dg = math.pi / 180
    jp, fp = os.path.join(d, 'windows.json'), os.path.join(d, 'windows.f32')
    meta = json.load(open(jp)) if os.path.exists(jp) else {'w': WPX, 'h': WPX, 'file': 'windows.f32', 'tiles': [], 'at': []}
    have = {(round(x), round(z)) for x, z in meta['at']}
    todo = [(i, c) for i, c in enumerate(centres) if (round(c[0]), round(c[1])) not in have]
    if not todo: print('windows: all', len(centres), 'cached'); return
    def bbox(c):
        lat, lon = ll(c[0], c[1]); dn = WIN / (R * dg * math.cos(lat0 * dg))
        return (lon - dn, lat - dn, lon + dn, lat + dn)  # (square in degrees: see mosaic)
    def one(ic):
        i, c = ic
        try: return i, (arrays[i] if arrays is not None else get(bbox(c), WPX, WPX))
        except Exception as e: print('window', c, 'failed:', e); return i, None
    with cf.ThreadPoolExecutor(8) as ex: got = list(ex.map(one, todo))
    with open(fp, 'ab') as f:
        for i, a in got:
            if a is None: continue
            c = centres[i]; b = bbox(c)
            f.write(np.asarray(a, np.float32).reshape(WPX, WPX).tobytes())
            meta['tiles'].append([b[1], b[3], b[0], b[2]]); meta['at'].append([round(c[0], 2), round(c[1], 2)])
    json.dump(meta, open(jp, 'w'))
    print('windows: added', sum(1 for _, a in got if a is not None), 'of', len(todo), '; pack now', len(meta['tiles']))


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 7 and a[1] == 'mosaic': mosaic(a[0], a[2], *map(float, a[3:7]))
    elif len(a) == 3 and a[1] == 'windows': add_windows(a[0], json.load(open(a[2])))
    else: print(__doc__); sys.exit(1)
