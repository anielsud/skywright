#!/usr/bin/env python3
"""A place's aerial photograph in tiles, for the ground near the player (src/nearPhoto.js): assets/real/<id>/photo/<i>_<j>.avif, TILE m a side ((i, j) * TILE is its corner), and
photo.json: which there are. How sharp each is, is the place's own: FINE px across where the ground is worth it (steep, or named in ALSO), COARSE where the place's hi photo says as much.

  python3 tools/realworld/phototiles.py canyon choose            which are fine, as a map
  python3 tools/realworld/phototiles.py canyon fetch             the survey's photo under the fine ones, into ~/.cache/skywright-real/<id>/phototiles
  python3 tools/realworld/phototiles.py canyon make [i0 j0 i1 j1]

The colours are the place's own photo's (closephoto.py: the one place that says what a photo should look like)."""
import os, sys, json, gzip, math, urllib.parse, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bake as B
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TILE, FINE, COARSE, STEEP, SHARE = 1200, 1024, 256, .3, .12 # (m; px; the slope that is steep, and how much of a tile has to be)
BLOCK, SRC = 1024, 1.17 # (what is asked of the survey at once, px; its metres a pixel)
ALSO = {'canyon': [[-1200, -2400, 1200, 2400]]} # (m: the airport)

def heights(L):
    x0, z0, S = L['hi']; n = L['hiN']; d = np.frombuffer(gzip.open(f"{ROOT}/assets/real/{L['id']}/hi.bin.gz").read(), np.uint16).reshape(-1, n)[:n]
    return np.cumsum(d.astype(np.uint32), 1).astype(np.uint16) / 8 - 200, S / (n - 1)
def tiles(L):
    x0, z0, S = L['hi']; return math.ceil(x0 / TILE), math.ceil(z0 / TILE), math.floor((x0 + S) / TILE), math.floor((z0 + S) / TILE) # (whole ones only: up to, not with, the last two)
def choose(L):
    H, sp = heights(L); gz, gx = np.gradient(H, sp); steep = np.hypot(gx, gz) > STEEP; x0, z0, _ = L['hi']; i0, j0, i1, j1 = tiles(L); fine = np.zeros((j1 - j0, i1 - i0), bool)
    for j in range(j0, j1):
        for i in range(i0, i1):
            a, b = [int((v * TILE - o) / sp) for v, o in ((i, x0), (j, z0))]; k = int(TILE / sp) + 1; fine[j - j0, i - i0] = steep[b:b + k, a:a + k].mean() > SHARE or any(i * TILE < q[2] and (i + 1) * TILE > q[0] and j * TILE < q[3] and (j + 1) * TILE > q[1] for q in ALSO.get(L['id'], []))
    return fine

# the survey's photo as blocks of one lattice in Web Mercator, so that neighbours share what they both need
def lattice(L): return SRC / math.cos(math.radians(L['lat0']))
def under(L, x0, z0, S, pad):
    t = np.linspace(-pad, S + pad, 9); X, Z = np.meshgrid(x0 + t, z0 + t); mx, my = B.merc(*B.to_latlon(L, X, Z)); m = lattice(L) * BLOCK
    return math.floor(mx.min() / m), math.floor(my.min() / m), math.floor(mx.max() / m), math.floor(my.max() / m)
def where(L, i, j): return os.path.expanduser(f"~/.cache/skywright-real/{L['id']}/phototiles/{i}_{j}.jpg")
def block(L, i, j):
    p = where(L, i, j)
    if os.path.exists(p): return p
    m = lattice(L) * BLOCK; bb = [i * m, j * m, (i + 1) * m, (j + 1) * m]
    q = dict(bbox=','.join(f'{v:.2f}' for v in bb), bboxSR=3857, imageSR=3857, size=f'{BLOCK},{BLOCK}', format='jpg', compressionQuality=92, renderingRule=json.dumps({'rasterFunction': 'NaturalColor'}), interpolation='RSP_BilinearInterpolation', f='image')
    return B.naip_block(B.NAIP + '?' + urllib.parse.urlencode(q), p)
PAD = 60 # (m of its neighbours each tile is made with)
def fetch(L):
    i0, j0, _, _ = tiles(L); want = set()
    for j, i in np.argwhere(choose(L)):
        a, b, c, d = under(L, (i + i0) * TILE, (j + j0) * TILE, TILE, PAD); want |= {(p, q) for p in range(a, c + 1) for q in range(b, d + 1)}
    todo = [w for w in sorted(want) if not os.path.exists(where(L, *w))]; print(f'{len(want)} blocks, {len(todo)} to fetch', flush=True); bad = 0
    def one(w):
        try: block(L, *w); return 0
        except RuntimeError as e: print(w, e, flush=True); return 1
    with ThreadPoolExecutor(8) as ex:
        for k, r in enumerate(ex.map(one, todo)):
            bad += r
            if k % 50 == 49: print(f'  {k + 1}/{len(todo)}, {bad} failed', flush=True)
    print('done,', bad, 'failed', flush=True); return bad

if __name__ == '__main__':
    L = {**B.LOCS[sys.argv[1]], 'id': sys.argv[1]}; what = sys.argv[2]
    if what == 'choose': f = choose(L); print('\n'.join(''.join('#' if v else '.' for v in r) for r in f), f.sum(), 'of', f.size)
    elif what == 'fetch': sys.exit(1 if fetch(L) else 0)
