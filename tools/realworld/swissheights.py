#!/usr/bin/env python3
"""Lauterbrunnen's walls from swissALTI3D (#565 #566): swisstopo's open 2 m elevation model put into the place's 19.5 m hi grid
(assets/real/lauterbrunnen/hi.bin.gz), away from roads, rails, lakes, the airfield and the stunt park.

The hi grid came from the AWS Terrain Tiles (Terrarium), which in Switzerland are a smoothed ~25-30 m model: the valley's
limestone walls were 55-70 degree rounded slopes, up to 340 m off on the walls (rms 35 m over the valley), and no face
was over 75 degrees. swissALTI3D, box-filtered to the grid (3x3 samples over 10 m about each point), holds the real
cliffs. Weight per grid point: smoothstep 50-110 m from any road or rail (their grades, the network bake, stay as they
were), 40-100 m from a lake, 300 m in from the edge of the tiles fetched, 1.5-2 km from the airfield, 0.8-1.2 km from
the stunt park. Run it on the hi.bin.gz bake.py writes (it is not idempotent), then canopy.py lauterbrunnen and
its squares again (tools/bake/SQUARES.md, the tag old-roads).

  python3 tools/realworld/swissheights.py            (fetches E 2633-2640 x N 1152-1164 km, LV95: the valley, ~130 MB)
  Needs: numpy, scipy, matplotlib, tifffile + imagecodecs (the tiles are compressed GeoTIFFs). Tiles cached in
  ~/.cache/skywright-real/lauterbrunnen/swissalti3d. Licence: swisstopo open data (free use with attribution).
"""
import sys, os, struct, math, gzip, json, urllib.request, concurrent.futures as cf
import numpy as np
from scipy import ndimage
import gzip, json, math, os, numpy as np, tifffile, glob
R = 6371008.8
def lv95_to_wgs(E, N):
    y = (E - 2600000) / 1e6; x = (N - 1200000) / 1e6
    lon = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3
    lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x ** 3
    return lat * 100 / 36, lon * 100 / 36
def wgs_to_lv95(lat, lon):
    p = (lat * 3600 - 169028.66) / 10000; l = (lon * 3600 - 26782.5) / 10000
    E = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3
    N = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3
    return E, N
def to_local(M, lat, lon):
    th = math.radians(M.get('north', 0)); d = math.pi / 180
    E = (lon - M['lon0']) * d * R * np.cos(M['lat0'] * d); N = (lat - M['lat0']) * d * R
    return E * math.cos(th) - N * math.sin(th), -(E * math.sin(th) + N * math.cos(th))
def to_latlon(M, x, z):
    th = math.radians(M.get('north', 0)); d = math.pi / 180
    c, s = math.cos(th), math.sin(th); mz = -z
    E = x * c + mz * s; N = -x * s + mz * c
    return M['lat0'] + N / (d * R), M['lon0'] + E / (d * R * math.cos(M['lat0'] * d))
def load_hi(place, root):
    M = json.load(open(f'{root}/assets/real/{place}/meta.json')); n = M['hi']['n']
    u = np.frombuffer(gzip.open(f'{root}/assets/real/{place}/hi.bin.gz').read(), dtype=np.uint16).reshape(n, n)
    H = (np.cumsum(u.astype(np.uint32), axis=1) & 0xffff).astype(np.float32) / 8 - 200
    return M, H
class Swiss:
    def __init__(self, d):
        self.t = {}
        for p in glob.glob(d + '/*.tif'):
            e, n = map(int, os.path.basename(p)[:-4].split('-')); self.t[(e, n)] = p
        self.cache = {}
    def tile(self, e, n):
        k = (e, n)
        if k not in self.cache: self.cache[k] = tifffile.imread(self.t[k]).astype(np.float32) if k in self.t else None
        return self.cache[k]
    def sample(self, E, N):  # bilinear, arrays; pixel centres at 1 m + 2 m*i from the tile's W edge, rows from N edge
        E = np.asarray(E, float); N = np.asarray(N, float); out = np.full(E.shape, np.nan, np.float32)
        ek = np.floor(E / 1000).astype(int); nk = np.floor(N / 1000).astype(int)
        for (e, n) in set(zip(ek.ravel().tolist(), nk.ravel().tolist())):
            T = self.tile(e, n)
            if T is None: continue
            m = (ek == e) & (nk == n); fx = (E[m] - e * 1000 - 1) / 2; fy = ((n + 1) * 1000 - N[m] - 1) / 2
            fx = np.clip(fx, 0, T.shape[1] - 1.001); fy = np.clip(fy, 0, T.shape[0] - 1.001)
            i = fx.astype(int); j = fy.astype(int); u = fx - i; v = fy - j
            out[m] = (T[j, i] * (1 - u) * (1 - v) + T[j, i + 1] * u * (1 - v) + T[j + 1, i] * (1 - u) * v + T[j + 1, i + 1] * u * v)
        return out

if __name__ == '__main__':
    out = os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/swissalti3d'); os.makedirs(out, exist_ok=True)
    E0, E1, N0, N1 = 2633, 2641, 1152, 1165
    def item_url(e, n):
        for y in (2025, 2024, 2023, 2022, 2021, 2020, 2019):
            u = f'https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_{y}_{e}-{n}/swissalti3d_{y}_{e}-{n}_2_2056_5728.tif'
            try:
                r = urllib.request.urlopen(urllib.request.Request(u, method='HEAD'), timeout=30)
                if r.status == 200: return u
            except Exception: pass
        return None
    def get(en):
        e, n = en; p = f'{out}/{e}-{n}.tif'
        if os.path.exists(p): return p, 'cached'
        u = item_url(e, n)
        if not u: return p, 'none'
        d = urllib.request.urlopen(u, timeout=120).read(); open(p, 'wb').write(d); return p, len(d)
    with cf.ThreadPoolExecutor(8) as ex:
        for r in ex.map(get, [(e, n) for e in range(E0, E1) for n in range(N0, N1)]): print(*r)
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); dry = 'dry' in sys.argv[1:]
    M, H = load_hi('lauterbrunnen', root); G = M['hi']; n = G['n']; sp = G['size'] / (n - 1)
    S = Swiss(os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/swissalti3d'))
    E0, E1, N0, N1 = min(k[0] for k in S.t) * 1000, (max(k[0] for k in S.t) + 1) * 1000, min(k[1] for k in S.t) * 1000, (max(k[1] for k in S.t) + 1) * 1000
    X = G['x0'] + np.arange(n) * sp; Z = G['z0'] + np.arange(n) * sp; XX, ZZ = np.meshgrid(X, Z)
    la, lo = to_latlon(M, XX, ZZ); EE, NN = wgs_to_lv95(la, lo)
    inbox = (EE > E0) & (EE < E1) & (NN > N0) & (NN < N1)
    js, is_ = np.nonzero(inbox); j0, j1, i0, i1 = js.min(), js.max() + 1, is_.min(), is_.max() + 1
    print('grid window', i0, i1, j0, j1)
    sub = (slice(j0, j1), slice(i0, i1)); xs, zs = XX[sub], ZZ[sub]
    # fine heights: mean of 3x3 samples over a 10 m footprint about each grid point (anti-aliased, still sharp at 19.5 m)
    acc = np.zeros(xs.shape, np.float64); cnt = np.zeros(xs.shape)
    for dx in (-5, 0, 5):
        for dz in (-5, 0, 5):
            a, o = to_latlon(M, xs + dx, zs + dz); e, nn = wgs_to_lv95(a, o); v = S.sample(e, nn); ok = ~np.isnan(v) & (v > -100)
            acc[ok] += v[ok]; cnt[ok] += 1
    F = np.where(cnt == 9, acc / np.maximum(cnt, 1), np.nan)
    valid = ~np.isnan(F)
    # masks on the window, distances in metres
    def raster_pts(px, pz):
        m = np.zeros(xs.shape, bool); ii = np.round((px - X[i0]) / sp).astype(int); jj = np.round((pz - Z[j0]) / sp).astype(int)
        k = (ii >= 0) & (jj >= 0) & (ii < xs.shape[1]) & (jj < xs.shape[0]); m[jj[k], ii[k]] = True; return m
    def densify(coords, step=5.0):
        P = np.asarray(coords, float).reshape(-1, 2); out = [P[:1]]
        for a, b in zip(P[:-1], P[1:]):
            L = np.hypot(*(b - a)); k = max(1, int(L / step)); t = (np.arange(1, k + 1) / k)[:, None]; out.append(a + (b - a) * t)
        return np.concatenate(out)
    b = gzip.open(f'{root}/assets/real/lauterbrunnen/roads.bin.gz').read(); hl = struct.unpack('<I', b[:4])[0]; RH = json.loads(b[4:4 + hl]); P, W = RH['points'], RH['ways']
    o = 4 + hl; o += (4 - o % 4) % 4
    rx = np.frombuffer(b, np.float32, P, o); o += 4 * P; rz = np.frombuffer(b, np.float32, P, o); o += 4 * P; o += 4 * P; o += 4 * P  # x, z, node, y
    start = np.frombuffer(b, np.uint32, W, o); o += 4 * W; count = np.frombuffer(b, np.uint16, W, o)
    road = np.zeros(xs.shape, bool)
    for s, c in zip(start, count):
        pts = np.stack([rx[s:s + c], rz[s:s + c]], 1)
        if c > 1: d = densify(pts); road |= raster_pts(d[:, 0], d[:, 1])
    osm = json.load(open(f'{root}/assets/real/lauterbrunnen/osm.json'))
    for r in osm['rails']:
        f = r[2]
        if len(f) >= 4: d = densify(f); road |= raster_pts(d[:, 0], d[:, 1])
    dRoad = ndimage.distance_transform_edt(~road) * sp
    from matplotlib.path import Path as MPath
    lake = np.zeros(xs.shape, bool); pts2 = np.stack([xs.ravel(), zs.ravel()], 1)
    for L in osm['lakes']:
        ring = np.asarray(L[1], float).reshape(-1, 2)
        if ring[:, 0].max() < xs.min() or ring[:, 0].min() > xs.max() or ring[:, 1].max() < zs.min() or ring[:, 1].min() > zs.max(): continue
        lake |= MPath(ring).contains_points(pts2).reshape(xs.shape)
    dLake = ndimage.distance_transform_edt(~lake) * sp
    dEdge = ndimage.distance_transform_edt(valid) * sp
    ss = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
    w = ss(50, 110, dRoad) * ss(40, 100, dLake) * ss(0, 300, dEdge) * ss(1500, 2000, np.hypot(xs, zs)) * ss(800, 1200, np.hypot(xs + 1095, zs + 1243))
    w[~valid] = 0
    Hw = H[sub]; D = np.where(valid, F - Hw, 0)
    New = Hw + w * D
    print('changed pts', int((np.abs(New - Hw) > 0.125).sum()), 'of', Hw.size, '| |dH| mean', np.abs(w * D)[w > 0.5].mean(), 'p99', np.percentile(np.abs(w * D)[w > 0.5], 99), 'max', np.abs(w * D).max())
    gy, gx = np.gradient(Hw, sp); s0 = np.degrees(np.arctan(np.hypot(gx, gy))); gy, gx = np.gradient(New, sp); s1 = np.degrees(np.arctan(np.hypot(gx, gy)))
    for th in (55, 65, 75): print(f'>{th}: before {np.mean(s0[w > 0.5] > th):.4f} after {np.mean(s1[w > 0.5] > th):.4f}')
    if not dry:
        H2 = H.copy(); H2[sub] = New
        q = np.clip(np.round((H2 + 200) * 8), 0, 65535).astype(np.int64)
        u = np.diff(np.concatenate([np.zeros((n, 1), np.int64), q], 1), axis=1) & 0xffff
        raw = u.astype('<u2').tobytes(); p = f'{root}/assets/real/lauterbrunnen/hi.bin.gz'
        open(p, 'wb').write(gzip.compress(raw, 9, mtime=0))
        print('wrote', p, os.path.getsize(p))
