"""The trees New York's street-tree count leaves out: assets/real/nyc/yards.bin.gz. Those of the yards and lawns inside the city (#940), and every tree of the towns round it, streets too (#542).

  sh tools/bake/squares.sh assets/real/nyc/squares --looks W/looks.bin        (what lies on the ground; W: any folder. After the squares or the buildings have been baked anew, both again)
  <python> tools/bake/yardtrees.py --looks W/looks.bin [--at x,z,m]           (3 minutes. python: with numpy, scipy, shapely, rasterio, PIL. --at: only the squares within m of there, a picture W/yards.png, nothing written)

Where the trees are, inside the city: "Land Cover Raster Data (2017)" (NYC Open Data he6d-2qns; every crown from the city's laser scan, tools/realworld/landcover.py fetches it). Outside: "High Resolution Canopy Height Maps"
(Meta and World Resources Institute, 2024, CC BY 4.0; 1 m), its rows over the squares round the city in ~/.cache/skywright-real/nyc/chm (--fetch, 580 MB read, 1.7 GB kept).
A crown is a tree at its top, a wide stand several; its foot is off the roads, the walks and the buildings (the nearest ground beside them, 5 m at most, or there is none), and not where the game has a tree already: a counted
street tree, or the woods and parks that grow by cover.png. The same input gives the same bytes. Format: tools/realworld/streettrees.py's.
"""
import argparse, csv, gzip, json, math, os, struct, sys, time, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import numpy as np, shapely
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lots
REPO, CACHE, SIDE, CELL = lots.REPO, lots.CACHE, 400, 275; OUT = f'{REPO}/assets/real/nyc/yards.bin.gz'; CHM = CACHE + '/chm/'
C, S, K, D2R, ZW = lots.C, lots.S, lots.K, math.pi / 180, 512 * 65536
def lonlat(x, z): e = x * C - z * S; n = -x * S - z * C; return lots.LON0 + e / (D2R * lots.RE * K), lots.LAT0 + n / (D2R * lots.RE)
def merc(x, z): lo, la = lonlat(x, z); return (lo + 180) / 360 * ZW, (1 - np.arcsinh(np.tan(la * D2R)) / math.pi) / 2 * ZW     # (the height map's pixels, the whole world's)

def fetch(keys):
    os.makedirs(CHM, exist_ok=True); W = 65536; q = np.array([[merc(np.float64(a * SIDE + i * SIDE), np.float64(c * SIDE + j * SIDE)) for i in (0, 1) for j in (0, 1)] for a, c in keys]); lo, hi = q.min(1), q.max(1); info = {}
    for ty in range(int(lo[:, 1].min() // W), int(hi[:, 1].max() // W) + 1):
        for tx in range(int(lo[:, 0].min() // W), int(hi[:, 0].max() // W) + 1):
            name = ''.join(str((tx >> i & 1) | ((ty >> i & 1) << 1)) for i in range(8, -1, -1)); t = np.array([tx, ty]) * W; l, h = lo - t, hi - t; o = (h > 0).all(1) & (l < W).all(1)
            if not o.any(): continue
            need = np.zeros(W, bool)
            for y0, y1 in zip(l[o, 1], h[o, 1]): need[max(0, int(y0) - 2):min(W, int(y1) + 3)] = 1
            c0, c1 = max(0, int(l[o, 0].min()) - 2), min(W, int(h[o, 0].max()) + 3); rows = np.flatnonzero(need); r0, r1 = int(rows[0]), int(rows[-1]) + 1; u = f'https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{name}.tif'
            def rd(a, n):
                for k in range(6):
                    try: return urllib.request.urlopen(urllib.request.Request(u, headers={'Range': f'bytes={a}-{a + n - 1}'}), timeout=60).read()
                    except OSError: time.sleep(1 + k * 2)
                sys.exit(f'{u}: no answer')
            b = rd(0, 4096); at, = struct.unpack('<Q', b[8:16]); n, = struct.unpack('<Q', b[at:at + 8]); T = {e[0]: e[3] for e in struct.iter_unpack('<HHQQ', b[at + 8:at + 8 + n * 20])}
            off, ln = np.frombuffer(rd(T[273], W * 8), '<u8'), np.frombuffer(rd(T[279], W * 8), '<u8'); A = np.lib.format.open_memmap(f'{CHM}h_{name}.npy', 'w+', 'u1', (r1 - r0, c1 - c0)); G = [g[i:i + 256] for g in np.split(rows, np.flatnonzero(np.diff(rows) > 1) + 1) for i in range(0, len(g), 256)]
            def job(g):
                a = int(off[g[0]]); z = rd(a, int(off[g[-1]] + ln[g[-1]]) - a)
                for r in g: s = int(off[r]) - a; A[r - r0] = np.cumsum(np.frombuffer(zlib.decompress(z[s:s + int(ln[r])]), 'u1'), dtype='u1')[c0:c1]
            with ThreadPoolExecutor(12) as P: list(P.map(job, G))
            A.flush(); info[name] = dict(tx=tx, ty=ty, r0=r0, c0=c0); print(name, A.shape, flush=True)
    json.dump(info, open(CHM + 'chm.json', 'w'))

G = {}
def start(looks):       # (in each process: the maps, opened)
    import rasterio; from PIL import Image; Image.MAX_IMAGE_PIXELS = None
    G['cover'] = np.asarray(Image.open(f'{REPO}/assets/real/nyc/cover.png')); G['lc'] = rasterio.open(f'{CACHE}/landcover/NYC_2017_LiDAR_LandCover.img', overview_level=2)
    G['chm'] = [(v, np.load(f'{CHM}h_{k}.npy', mmap_mode='r')) for k, v in json.load(open(CHM + 'chm.json')).items()]; G['look'] = lots.ground(looks)[0]
def heights(x, z):      # (m, 0: no tree)
    X, Y = merc(x, z); H = np.zeros(x.shape, 'u1')
    for v, A in G['chm']:
        i, j = np.floor(X).astype(int) - v['tx'] * 65536 - v['c0'], np.floor(Y).astype(int) - v['ty'] * 65536 - v['r0']; o = (i >= 0) & (j >= 0) & (j < A.shape[0]) & (i < A.shape[1])
        if o.any(): j0, j1, i0, i1 = j[o].min(), j[o].max() + 1, i[o].min(), i[o].max() + 1; H[o] = np.asarray(A[j0:j1, i0:i1])[j[o] - j0, i[o] - i0]
    return H
def classes(x, z):      # (the city's land cover there: 1 a crown; 0: not in the city)
    from rasterio.warp import transform
    lo, la = lonlat(x[::x.shape[0] - 1, ::x.shape[0] - 1], z[::x.shape[0] - 1, ::x.shape[0] - 1]); E, N = transform('EPSG:4326', G['lc'].crs, lo.ravel().tolist(), la.ravel().tolist()); i, j = ~G['lc'].transform * (np.array(E), np.array(N)); t = np.linspace(0, 1, x.shape[0]); u, v = np.meshgrid(t, t)
    f = lambda q: np.floor((q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[2] * (1 - u) + q[3] * u) * v).astype(int); i, j = f(i), f(j); a, b, c, d = i.min(), i.max() + 1, j.min(), j.max() + 1; w, h = G['lc'].width, G['lc'].height
    if b <= 0 or d <= 0 or a >= w or c >= h: return np.zeros(x.shape, 'u1')
    a, b, c, d = max(a, 0), min(b, w), max(c, 0), min(d, h); q = G['lc'].read(1, window=((c, d), (a, b))); o = (i >= a) & (i < b) & (j >= c) & (j < d); return np.where(o, q[np.clip(j, c, d - 1) - c, np.clip(i, a, b - 1) - a], 0)
DISC = {r: np.hypot(*np.mgrid[-r:r + 1, -r:r + 1]) <= r for r in range(1, 14)}
def square(job):
    a, c, B, T = job; M = 12; n = SIDE + 2 * M; g = np.arange(n) - M + .5; x, z = np.meshgrid(a * SIDE + g, c * SIDE + g); look = G['look'](x.ravel(), z.ravel()).reshape(x.shape); rng = np.random.default_rng((a + 500) * 1000 + c + 500)
    lc = classes(x, z); city = lc > 0; H = ndimage.uniform_filter(heights(x, z).astype('f4'), 3) if not city.all() else np.zeros(x.shape, 'f4'); crown = np.where(city, lc == 1, H >= 1)      # (from 1 m: it reads low; so its crowns cover what the laser scan's do where there are both, 0.19 of Queens, 0.10 of the Bronx)
    cn = len(G['cover']); ci, cj = ((x + 17000) / 28000 * cn).astype(int), ((z + 8500) / 28000 * cn).astype(int); o = (ci >= 0) & (cj >= 0) & (ci < cn) & (cj < cn); crown &= ~(o & (G['cover'][np.clip(cj, 0, cn - 1), np.clip(ci, 0, cn - 1)] > 24))      # (woods and parks grow by themselves)
    for tx, tz in T: i, j = int(tx - x[0, 0]), int(tz - z[0, 0]); crown[max(j - 4, 0):j + 5, max(i - 4, 0):i + 5] = 0
    if not crown.any(): return a, c, np.zeros((0, 3))
    built = np.zeros(n * n, bool)
    for p in B:
        q = (slice(max(int(p.bounds[1] - z[0, 0]), 0), int(p.bounds[3] - z[0, 0]) + 2), slice(max(int(p.bounds[0] - x[0, 0]), 0), int(p.bounds[2] - x[0, 0]) + 2)); shapely.prepare(p); built.reshape(n, n)[q] |= shapely.contains_xy(p, x[q], z[q])
    soft = ((look == 1) | (look == 2)) & ~ndimage.binary_dilation(built.reshape(n, n), iterations=1); far, (fj, fi) = ndimage.distance_transform_edt(~soft, return_indices=True); wide = ndimage.distance_transform_edt(crown); r = np.minimum(wide, 4.5)
    s = np.where(city, r, np.minimum(H * .25, 4.5) + H * .05) + rng.random(x.shape) * .4; s[~crown | (far > 5) | (wide < 1.2)] = 0; k = np.flatnonzero((s >= ndimage.maximum_filter(s, 3)) & (s > 0)); k = k[np.argsort(-s.ravel()[k], kind='stable')]; free = np.ones((n + 26, n + 26), bool); out = []
    for q in k:
        j, i = divmod(int(q), n)
        if not free[j + 13, i + 13]: continue
        h = float(H[j, i]); w = float(r[j, i]) if city[j, i] else min(max(h * .28, float(r[j, i]), 2), 5); d = min(13, max(2, round(w * 1.55))); free[j + 13 - d:j + 14 + d, i + 13 - d:i + 14 + d] &= ~DISC[d]; J, I = (int(fj[j, i]), int(fi[j, i])) if far[j, i] else (j, i)
        if M <= I < n - M and M <= J < n - M: out.append((x[J, I] + rng.random() * .8 - .4, z[J, I] + rng.random() * .8 - .4, min(max((h - 3) * 1.1, w * 3 + rng.normal() * 2, 3), 28) if not city[j, i] else min(max(w * 3 + rng.normal() * 2, 2), 24)))
    return a, c, np.array(out).reshape(-1, 3)
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--looks', required=True); ap.add_argument('--at'); ap.add_argument('--fetch', action='store_true'); q = ap.parse_args(); t = time.time(); at = lots.ground(q.looks)[1]
    if q.fetch: l = json.load(open(f'{REPO}/assets/real/nyc/squares.json'))['land']; fetch(list(zip(l[::2], l[1::2]))); return
    if q.at: X, Z, R = map(float, q.at.split(',')); at = at[(abs(at[:, 0] * SIDE + 200 - X) <= R) & (abs(at[:, 1] * SIDE + 200 - Z) <= R)]
    B = lots.buildings(); tree = shapely.STRtree(B); raw = [(float(r['longitude']), float(r['latitude'])) for r in csv.DictReader(open(CACHE + '/streettrees.csv')) if r['status'] == 'Alive' and r['latitude']]; T = np.stack(lots.game(*np.array(raw).T), 1); o = np.argsort(T[:, 0]); T = T[o]
    def jobs():
        for a, c in at.tolist():
            x0, z0 = a * SIDE - 12, c * SIDE - 12; w = T[np.searchsorted(T[:, 0], x0):np.searchsorted(T[:, 0], x0 + 424)]; yield a, c, list(B[tree.query(shapely.box(x0, z0, x0 + 424, z0 + 424))]), w[(w[:, 1] > z0) & (w[:, 1] < z0 + 424)]
    with Pool(6, start, (q.looks,)) as P: R = [r for r in P.imap_unordered(square, jobs(), chunksize=16)]
    R.sort(key=lambda r: r[:2]); V = np.concatenate([r[2] for r in R]); land = {tuple(k) for k in np.array(json.load(open(f'{REPO}/assets/real/nyc/squares.json'))['land']).reshape(-1, 2).tolist()}; out = sum(len(r[2]) for r in R if r[:2] in land); print(f'{len(V)} trees in {len(R)} squares, {out} of them round the city; {time.time() - t:.0f} s')
    if q.at: np.save(os.path.dirname(q.looks) + '/yards.npy', V); return
    x, z, d = V.T; ci, cj = np.floor(x / CELL).astype(int), np.floor(z / CELL).astype(int); fx, fz = (np.clip(np.round((v - i * CELL) * 2) * 50, 0, CELL * 100).astype('<u2') for v, i in ((x, ci), (z, cj)))
    h = (fx.astype('u8') * 73856093 ^ fz.astype('u8') * 19349663) & 0xffffffff; o = np.lexsort((fz, fx, h, ci, cj)); ci, cj, fx, fz, d = ci[o], cj[o], fx[o], fz[o], np.round(d[o]).astype('u1')
    new = np.flatnonzero(np.r_[True, (np.diff(ci) != 0) | (np.diff(cj) != 0)]); z = b'STR1' + struct.pack('<I', len(new)) + ci[new].astype('<i2').tobytes() + cj[new].astype('<i2').tobytes() + np.r_[new, len(ci)].astype('<u4').tobytes() + fx.tobytes() + fz.tobytes() + d.tobytes()
    z = gzip.compress(z, 9, mtime=0); open(OUT, 'wb').write(z); print(len(z), 'bytes')
if __name__ == '__main__': main()
