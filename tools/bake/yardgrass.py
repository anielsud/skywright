"""Which of New York's paved ground is really grass (#940): written into assets/real/nyc/cover.png as 1, "green, no trees" (kern/woods.h coverAt), which the ground of a block is drawn by (gfx/materials/squares_low.mat bareAt).

  <python> tools/bake/yardgrass.py          (1 minute. python: with numpy, rasterio, PIL. After tools/realworld/parktrees.py, whose cover.png this adds to)

Inside the city: its land cover of 2017 (landcover.py's): grass, soil and crowns, of what is no building, road or water. Outside: how green the air photographs are that the ground is drawn with (the USDA's NAIP, public domain;
tools/realworld/bake.py's, ~/.cache/skywright-real/nyc/naip/16, what is missing fetched). In Queens, Astoria and Flatbush as much is green by one as by the other. Only what cover.png has as bare (0) is changed, and nothing grows there by it.
"""
import os, sys, time, urllib.request
from multiprocessing import Pool
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yardtrees as Y
COVER, KEPT = f'{Y.REPO}/assets/real/nyc/cover.png', Y.CACHE + '/naip/16/'; N, X0, Z0, SIZE, SUB, B = 4096, -17000, -8500, 28000, 6, 128
URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/16/%d/%d'
G = {}
def start():
    import rasterio
    Y.G['lc'] = rasterio.open(f'{Y.CACHE}/landcover/NYC_2017_LiDAR_LandCover.img', overview_level=2)
def tile(i, j):         # (one of the photographs)
    from PIL import Image
    to = f'{KEPT}{i}_{j}.jpg'
    for k in range(5):
        if os.path.exists(to): return np.asarray(Image.open(to).convert('RGB')).astype('f4')
        try: z = urllib.request.urlopen(URL % (j, i), timeout=60).read()
        except OSError: time.sleep(1 + k); continue
        open(f'{to}.{os.getpid()}', 'wb').write(z); os.replace(f'{to}.{os.getpid()}', to)
    sys.exit(f'{URL % (j, i)}: no answer')
def green(x, z):        # (how much of its light is green: over 0.347 something grows; water is as blue as it is green)
    X, W = Y.merc(x, z); s = 65536 * 256 / Y.ZW; i, j = np.floor(X * s).astype(int), np.floor(W * s).astype(int); i0, i1, j0, j1 = i.min() >> 8, i.max() >> 8, j.min() >> 8, j.max() >> 8
    A = np.concatenate([np.concatenate([tile(a, b) for a in range(i0, i1 + 1)], 1) for b in range(j0, j1 + 1)]); c = A[j - (j0 << 8), i - (i0 << 8)]; return (c[..., 1] > .347 * (c.sum(-1) + 3)) & (c[..., 1] > 1.08 * c[..., 2])
def block(q):
    i, j = q; g = (np.arange(B * SUB) + .5) * SIZE / N / SUB; x, z = np.meshgrid(X0 + i * B * SIZE / N + g, Z0 + j * B * SIZE / N + g); c = Y.classes(x, z); m = lambda a: a.reshape(B, SUB, B, SUB).mean((1, 3)); soft, hard, city = m((c > 0) & (c < 4)), m(c == 7), m(c > 0) > .5
    out = m(green(x, z)) >= .18 if not city.all() else city; return i, j, np.where(city, (soft >= .08) & (soft >= .35 * (soft + hard)), out)
if __name__ == '__main__':
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None; os.makedirs(KEPT, exist_ok=True); t = time.time(); four = [(i, j) for i in range(4) for j in range(4)]
    A = np.asarray(Image.open(COVER)).copy(); assert A.shape == (N, N); n = N // B; was = int((A == 1).sum()); M = np.zeros((N, N), 'f4')
    with Pool(6, start) as P:
        for i, j, on in P.imap_unordered(block, [(a * n // 4 + i, b * n // 4 + j) for a, b in four for i in range(n // 4) for j in range(n // 4)], chunksize=16): M[j * B:(j + 1) * B, i * B:(i + 1) * B] = on
    from scipy import ndimage
    M = ndimage.uniform_filter(M, 3) * 9 + M * 2 > 5.5; A[(A == 0) & M] = 1       # (no single cells: half the file, and a lawn has an edge)
    Image.fromarray(A).save(COVER, optimize=True); print(f'{int((A == 1).sum()) - was} cells more are green, of {N * N}; {os.path.getsize(COVER)} bytes; {time.time() - t:.0f} s')
