#!/usr/bin/env python3
"""The surveys' own files, read by the piece, where their servers are too slow (phototiles.py fetch): fills the same cache with the same tiles.

  python3 tools/realworld/usgsfiles.py canyon photo       USDA NAIP of YEAR, from Microsoft's Planetary Computer (public domain)
  python3 tools/realworld/usgsfiles.py canyon whole       the same under all of the place, WHOLE times coarser
  python3 tools/realworld/usgsfiles.py canyon patch       both, of the other year, where that is used (phototiles.py PATCH)
  Needs: rasterio."""
import os, sys, json, time, threading, urllib.request, numpy as np, rasterio
from concurrent.futures import ThreadPoolExecutor
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.windows import Window
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import phototiles as P, bake as B
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='2', GDAL_HTTP_TIMEOUT='60', VSI_CACHE='TRUE', GDAL_HTTP_MULTIPLEX='YES', GDAL_CACHEMAX='256')
YEAR = {'canyon': '2019'} # (of 2010 to 2025 the one with the highest sun: next to no shadows, and all of one colour)

def every(todo, one, what, at_once=10):
    print(len(todo), 'to do', flush=True); bad = []; t = time.time(); some = 0
    def safe(w):
        for k in range(4):
            try: return one(w)
            except Exception as e:
                if k == 3: bad.append(w); print(w, e, flush=True); return 0
                time.sleep(3 * (k + 1))
    with ThreadPoolExecutor(at_once) as ex:
        for k, m in enumerate(ex.map(safe, todo)):
            some += m > .01
            if k % 50 == 49: print(f'  {k + 1}/{len(todo)} in {time.time() - t:.0f} s, {len(bad)} failed, {some} with some {what}', flush=True)
    print(f'done in {time.time() - t:.0f} s:', len(bad), 'failed,', some, 'with some', what, flush=True)

class Naip:
    def __init__(self, L, year):
        self.finer = int(year) >= 2023 # (0.3 m a pixel, not 0.6)
        x0, z0, S = L['hi']; t = np.linspace(-500, S + 500, 9); X, Z = np.meshgrid(x0 + t, z0 + t); la, lo = B.to_latlon(L, X, Z); body = {'collections': ['naip'], 'bbox': [lo.min(), la.min(), lo.max(), la.max()], 'datetime': f'{year}-01-01/{year}-12-31', 'limit': 250}; url = 'https://planetarycomputer.microsoft.com/api/stac/v1/search'; self.F = []
        while url:
            d = json.load(urllib.request.urlopen(urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'}), timeout=60)); self.F += [(f['bbox'], f['assets']['image']['href']) for f in d['features']]; n = [l for l in d['links'] if l['rel'] == 'next']; url = n[0]['href'] if n else None; body = n[0].get('body') if n else None
        self.t = 0; self.lock = threading.Lock(); self.m = P.lattice(L) * P.BLOCK
    def token(self):
        with self.lock:
            if time.time() - self.t > 1500: self.k = json.load(urllib.request.urlopen('https://planetarycomputer.microsoft.com/api/sas/v1/token/naip', timeout=60))['token']; self.t = time.time()
            return self.k
    def block(self, i, j, k=1):
        from rasterio.warp import transform_bounds; m = self.m * k; bb = (i * m, j * m, (i + 1) * m, (j + 1) * m); g = transform_bounds('EPSG:3857', 'EPSG:4326', *bb); out = np.zeros((P.BLOCK, P.BLOCK, 3), np.uint8); had = np.zeros((P.BLOCK, P.BLOCK), bool)
        for b, h in self.F:
            if b[0] > g[2] or b[2] < g[0] or b[1] > g[3] or b[3] < g[1]: continue
            with rasterio.open(f'/vsicurl/{h}?{self.token()}', overview_level=(0 if k == 1 else 2) + self.finer) as f, WarpedVRT(f, crs='EPSG:3857', transform=from_origin(bb[0], bb[3], m / P.BLOCK, m / P.BLOCK), width=P.BLOCK, height=P.BLOCK, resampling=Resampling.cubic, add_alpha=True) as v: a = v.read([1, 2, 3, v.count])
            new = (a[3] > 0) & ~had; out[new] = np.moveaxis(a[:3], 0, -1)[new]; had |= new
            if had.all(): break
        return out, 1 - had.mean()

if __name__ == '__main__':
    place, what = sys.argv[1:3]; L = {**B.LOCS[place], 'id': place}
    if what == 'patch':
        y = P.PATCH[place][0]; N = Naip(L, y); [os.makedirs(os.path.dirname(P.where(L, 0, 0, k, y)), exist_ok=True) for k in (1, P.WHOLE)]
        def one(t): k, w = t; a, miss = N.block(*w, k); p = P.where(L, *w, k, y); Image.fromarray(a).save(p + '.tmp', 'JPEG', quality=93, subsampling=0); os.replace(p + '.tmp', p); return miss
        every([(k, w) for k in (P.WHOLE, 1) for w in P.patched(L, k) if not os.path.exists(P.where(L, *w, k, y))], one, 'missing', 16)
    else:
        k = 1 if what == 'photo' else P.WHOLE; N = Naip(L, YEAR[place]); print(len(N.F), 'photos', flush=True)
        def one(w): a, miss = N.block(*w, k); p = P.where(L, *w, k); Image.fromarray(a).save(p + '.tmp', 'JPEG', quality=93, subsampling=0); os.replace(p + '.tmp', p); return miss
        every([w for w in P.wanted(L, k) if not os.path.exists(P.where(L, *w, k))], one, 'missing', 24)
