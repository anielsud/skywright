#!/usr/bin/env python3
"""LiDAR points over a place's decks, for the measured roads' deck heights (#603 step 4c).

USGS 3DEP's NYC LiDAR (NY_NewYorkCity, the 2014 survey: ~4.8 billion points, classified, incl. ASPRS class 17 'bridge
deck') is published as an Entwine Point Tile (EPT) octree on AWS (usgs-lidar-public). This fetches every octree node that
overlaps a game-frame box, keeps the points inside it, and writes them to the local cache as one .npz per box:
x, z (game frame, m), y (NAVD88 m, the DEM's and the game's datum on NYC), cls (ASPRS class), ret (return number),
nret (number of returns). Cached under the main checkout's .cache/dsm/<place>/ (never committed); nodes are cached too,
so a box next to one already fetched costs little.

    .cache/lidar-venv/bin/python tools/roads/dsm_fetch.py nyc box NAME x0 z0 x1 z1
    .cache/lidar-venv/bin/python tools/roads/dsm_fetch.py nyc boxes boxes.json      # [[name, x0, z0, x1, z1], ...]
    .cache/lidar-venv/bin/python tools/roads/dsm_fetch.py nyc bridges               # every mapped bridge (structures.json):
        CELL m cells holding one, each point kept only within BUF m of a bridge way's line (bridges/<ix>_<iz>.npz)

Needs laspy + lazrs (LAZ): python3 -m venv .cache/lidar-venv && .cache/lidar-venv/bin/pip install laspy lazrs numpy
"""
import json, math, os, sys, time, urllib.request, concurrent.futures as cf
from pathlib import Path
import numpy as np, laspy

EPT = {'nyc': 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/NY_NewYorkCity/'}
REPO = Path(__file__).resolve().parents[2]

def main_root():
    g = REPO / '.git'
    if g.is_file():
        t = g.read_text().split('gitdir:')[1].strip()
        return Path(t.split('/.git/worktrees/')[0])
    return REPO

def get(url, tries=5):
    for k in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return r.read()
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(1.5 * 2 ** k)

def frame(place):
    m = json.loads((REPO / f'assets/real/{place}/meta.json').read_text())
    th, d, R = math.radians(m.get('north', 0)), math.pi / 180, 6371008.8
    c, s, kE, kN = math.cos(th), math.sin(th), R * d * math.cos(m['lat0'] * d), R * d
    def to3857(x, z):  # game frame -> web mercator (as tools/bake/dem.mjs demGround)
        zp = -z; E = c * x + s * zp; N = -s * x + c * zp; lat = m['lat0'] + N / kN; lon = m['lon0'] + E / kE
        return 6378137 * math.radians(lon), 6378137 * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
    def toGame(X, Y):  # numpy arrays
        lon = np.degrees(X / 6378137); lat = np.degrees(2 * np.arctan(np.exp(Y / 6378137)) - math.pi / 2)
        E = (lon - m['lon0']) * kE; N = (lat - m['lat0']) * kN
        return c * E - s * N, -(s * E + c * N)
    return to3857, toGame

CELL, BUF = 500, 14

def fetch(place, boxes, keepf=None, sub=''):
    base = EPT[place]; root = main_root() / '.cache/dsm' / place; (root / 'nodes').mkdir(parents=True, exist_ok=True)
    info = json.loads(get(base + 'ept.json')); B = info['bounds']; to3857, toGame = frame(place)
    hier = {}
    def hfile(key):
        p = root / 'nodes' / f'h-{key}.json'
        if not p.exists(): t = p.with_suffix(f'.{os.getpid()}.tmp'); t.write_bytes(get(base + f'ept-hierarchy/{key}.json')); t.replace(p)
        return json.loads(p.read_text())
    hier.update(hfile('0-0-0-0'))
    def nb(key):
        D, X, Y, Z = map(int, key.split('-')); w = (B[3] - B[0]) / 2 ** D
        return B[0] + X * w, B[1] + Y * w, B[0] + (X + 1) * w, B[1] + (Y + 1) * w
    for name, x0, z0, x1, z1 in boxes:
        out = root / sub / f'{name}.npz'; out.parent.mkdir(parents=True, exist_ok=True)
        if out.exists(): continue
        cs = [to3857(x, z) for x, z in ((x0, z0), (x0, z1), (x1, z0), (x1, z1))]
        bx0, by0, bx1, by1 = min(p[0] for p in cs), min(p[1] for p in cs), max(p[0] for p in cs), max(p[1] for p in cs)
        want, stack = [], ['0-0-0-0']
        while stack:
            k = stack.pop(); c = hier.get(k)
            if c is None: continue
            if c == -1: hier.update(hfile(k)); c = hier.get(k)
            a = nb(k)
            if a[2] < bx0 or a[0] > bx1 or a[3] < by0 or a[1] > by1: continue
            if c > 0: want.append(k)
            D, X, Y, Z = map(int, k.split('-'))
            for dx in (0, 1):
                for dy in (0, 1):
                    for dz in (0, 1): stack.append(f'{D + 1}-{2 * X + dx}-{2 * Y + dy}-{2 * Z + dz}')
        def node(k):
            p = root / 'nodes' / f'{k}.laz'
            if not p.exists(): t = p.with_suffix(f'.{os.getpid()}.tmp'); t.write_bytes(get(base + f'ept-data/{k}.laz')); t.replace(p)
            las = laspy.read(p); X, Y = np.asarray(las.x), np.asarray(las.y)
            sel = (X >= bx0) & (X <= bx1) & (Y >= by0) & (Y <= by1)
            return (X[sel], Y[sel], np.asarray(las.z)[sel], np.asarray(las.classification)[sel], np.asarray(las.return_number)[sel], np.asarray(las.number_of_returns)[sel])
        t0 = time.time()
        with cf.ThreadPoolExecutor(8) as ex: parts = list(ex.map(node, want))
        X = np.concatenate([p[0] for p in parts]); Y = np.concatenate([p[1] for p in parts])
        gx, gz = toGame(X, Y); keep = (gx >= x0) & (gx <= x1) & (gz >= z0) & (gz <= z1)
        if keepf is not None: keep &= keepf(name, gx, gz)
        cols = {'x': gx[keep].astype(np.float32), 'z': gz[keep].astype(np.float32), 'y': np.concatenate([p[2] for p in parts])[keep].astype(np.float32),
                'cls': np.concatenate([p[3] for p in parts])[keep].astype(np.uint8), 'ret': np.concatenate([p[4] for p in parts])[keep].astype(np.uint8), 'nret': np.concatenate([p[5] for p in parts])[keep].astype(np.uint8)}
        t = out.with_suffix(f'.{os.getpid()}.tmp.npz'); np.savez_compressed(t, **cols); t.replace(out)
        print(name, f'{len(want)} nodes, {keep.sum()} points, {time.time() - t0:.1f} s; classes', dict(zip(*np.unique(cols['cls'], return_counts=True))))

def bridges(place):
    """every CELL m cell holding a mapped bridge way's point or segment, and a mask of BUF m about the bridge lines (2 m raster)"""
    sys.path.insert(0, str(REPO / 'tools/roads')); from structures import roadnet
    R, W = roadnet(str(REPO / f'assets/real/{place}/roads.bin.gz')); br = json.loads((REPO / f'assets/real/{place}/structures.json').read_text())['bridges']
    masks = {}; Rm = 2
    for k in br:
        k = int(k); s0, n = int(R['start'][k]), int(R['count'][k]); x, z = R['x'][s0:s0 + n].astype(float), R['z'][s0:s0 + n].astype(float)
        for i in range(n - 1):
            L = math.hypot(x[i + 1] - x[i], z[i + 1] - z[i]); m = max(1, int(L / Rm))
            for t in np.linspace(0, 1, m + 1):
                px, pz = x[i] + (x[i + 1] - x[i]) * t, z[i] + (z[i + 1] - z[i]) * t
                for cx in {int((px - BUF) // CELL), int((px + BUF) // CELL)}:
                    for cz in {int((pz - BUF) // CELL), int((pz + BUF) // CELL)}:
                        M = masks.setdefault((cx, cz), np.zeros((CELL // Rm, CELL // Rm), bool))
                        i0, i1 = int((px - BUF - cx * CELL) // Rm), int((px + BUF - cx * CELL) // Rm) + 1
                        j0, j1 = int((pz - BUF - cz * CELL) // Rm), int((pz + BUF - cz * CELL) // Rm) + 1
                        M[max(0, i0):max(0, i1), max(0, j0):max(0, j1)] = True
    boxes = [[f'{cx}_{cz}', cx * CELL, cz * CELL, (cx + 1) * CELL, (cz + 1) * CELL] for cx, cz in sorted(masks)]
    def keepf(name, gx, gz):
        cx, cz = map(int, name.split('_')); M = masks[(cx, cz)]
        i = np.clip(((gx - cx * CELL) // Rm).astype(int), 0, M.shape[0] - 1); j = np.clip(((gz - cz * CELL) // Rm).astype(int), 0, M.shape[1] - 1)
        return M[i, j]
    if os.environ.get('DSM_REVERSE'): boxes.reverse()  # (a second fetcher from the other end)
    if os.environ.get('DSM_MID'): boxes = boxes[len(boxes) // 2:] + boxes[:len(boxes) // 2]  # (a third from the middle)
    print(len(boxes), 'cells'); fetch(place, boxes, keepf, 'bridges')

if __name__ == '__main__':
    place, mode = sys.argv[1], sys.argv[2]
    if mode == 'box': fetch(place, [[sys.argv[3], *map(float, sys.argv[4:8])]])
    elif mode == 'boxes': fetch(place, json.loads(Path(sys.argv[3]).read_text()))
    elif mode == 'bridges': bridges(place)
