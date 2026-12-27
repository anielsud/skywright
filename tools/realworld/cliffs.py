#!/usr/bin/env python3
"""A place's fine cliff heights (#565, #594's follow-up): assets/real/<id>/cliff.bin.gz, read by src/layout/cliff.js.

The hi grid (19.5 m) holds what 19.5 m can (#575, #594: 3DEP box-filtered to 20 m has the same steep shares), but the
Grand Canyon's sheer faces and ledges need vertices denser than that. This bakes, only where the ground is steep, the
difference between USGS 3DEP (best available, ~1-2 m lidar, fetched at ~2 m) and the game's own natural ground
(bilinear over the hi grid's points, rules.js groundNode: what the layout's chunks are meshed on), on a lattice of
sp / 8 (2.44 m) aligned to the hi grid. The layout's workers add it to their chunks' heights and put extra points
where it bends (src/layout/cliff.js), so physics and drawing read the same surface.

Weight (the difference is multiplied by it, then stored): 1 on ground steeper than STEEP degrees (3DEP's slope over
~5 m) and DILATE m round it, fading to 0 over FEATHER m; times smoothstep away from every road, track and rail
(ROAD_IN-ROAD_OUT m past its half width), the stunt sites' pads (PAD_IN-PAD_OUT m) and the region's own edge (EDGE m).
Stored per hi grid cell (8 x 8 lattice points, int16 at Q m) only where any is non-zero.

  A new place also goes in src/layout/cliff.js CLIFF_PLACES (the game fetches the file only for those).
  python3 tools/realworld/cliffs.py canyon          (fetches 3DEP into ~/.cache/skywright-real/<id>/3dep, ~40 tiles)
  python3 tools/realworld/cliffs.py lauterbrunnen   (swissALTI3D 2 m from swissheights.py's cache, #597)
  Needs: numpy, scipy, Pillow; node (tools/realworld/cliffbase.mjs: the game's ground, pads and roads); for
  Lauterbrunnen also tifffile + imagecodecs (swissheights.py).
  Licence: USGS 3DEP is public domain; swissALTI3D is swisstopo open data (free use with attribution).

Lauterbrunnen (#597): its region is a rectangle in Swiss LV95 (the valley from Lauterbrunnen to past Stechelberg, the
Staubbach wall, the Mürren and Wengen cliffs), faded over EDGE m inside it; its source is swissALTI3D (2 m), and the
village's and hamlets' buildings (osm.json, BLD_IN-BLD_OUT m) are kept out besides the roads, rails and pads.

cliff.bin: 'SKC1', uint32 header length, header JSON { v, sub, sp, x0, z0 (the hi grid's origin), q, n (cells),
regions }, padded to 4; then int32 [ci, cj] per cell (hi grid cell indices, sorted by cj then ci); then int16 [sub *
sub] per cell (row j then column i: the lattice point (ci * sub + i, cj * sub + j)), each row's first value then the
steps along it, all the low bytes then all the high bytes (it gzips to ~half).
"""
import sys, os, json, gzip, math, struct, subprocess, urllib.request, time, concurrent.futures as cf
import numpy as np
from scipy import ndimage
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
R = 6371008.8
SUB, Q = 8, 0.05
STEEP, DILATE, FEATHER = 45.0, 8.0, 16.0
ROAD_IN, ROAD_OUT, PAD_IN, PAD_OUT, EDGE = 25.0, 70.0, 60.0, 120.0, 150.0
# the regions baked (local metres x0, z0, x1, z1): the South Rim's walls from the Village to past Grandeur Point (the
# canyon jump, #582) and what's in view from it; the inner gorge below the Bright Angel Trail
REGIONS = {'canyon': [[-10000, -13800, -2500, -9300], [-9600, -17500, -5200, -13800]],
           # LV95 E0, N0, E1, N1 (m): the valley's walls from Lauterbrunnen to past Stechelberg, the Mürren and Wengen cliffs
           'lauterbrunnen': {'lv95': [2633900, 1153300, 2637600, 1161800]}}
BLD_IN, BLD_OUT = 20.0, 60.0
# where all that is rugged has the survey's heights (slopes over RUGGED degrees, NEAR m round them, fading to nothing over FADE m), not only what is a cliff; by a river, its bank (BANK, RIV m from the water's
# edge) made to meet the water there. Worked out PART m at a time, with MORE m round it that aren't kept
WHOLE = {'canyon': [[-16200, -34200, 22200, 4200]]}
RUGGED, NEAR, FADE, PART, MORE = 14.0, 60.0, 120.0, 2400, 400
BANK, RIV = 24.0, 50.0
DEP = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage'
PX = 2e-5  # degrees a pixel (~2.2 m north-south, ~1.8 m east-west at 36 N)
TILE = 1000


def to_latlon(M, x, z):
    th = math.radians(M.get('north', 0)); d = math.pi / 180
    c, s = math.cos(th), math.sin(th); mz = -z
    E = x * c + mz * s; N = -x * s + mz * c
    return M['lat0'] + N / (d * R), M['lon0'] + E / (d * R * math.cos(M['lat0'] * d))


def fetch_tile(cache, la0, lo0):
    p = f'{cache}/{la0:.5f}_{lo0:.5f}.tif'
    if os.path.exists(p): return p
    la1, lo1 = la0 + PX * TILE, lo0 + PX * TILE
    url = (f'{DEP}?bbox={lo0:.6f},{la0:.6f},{lo1:.6f},{la1:.6f}&bboxSR=4326&imageSR=4326&size={TILE},{TILE}&format=tiff'
           f'&pixelType=F32&interpolation=RSP_BilinearInterpolation&noData=-9999&f=image')
    for k in range(6):
        try:
            b = urllib.request.urlopen(url, timeout=180).read()
            if b[:2] not in (b'II', b'MM'): raise IOError('not a tiff: ' + b[:120].decode('latin1'))
            open(p + '.tmp', 'wb').write(b); os.replace(p + '.tmp', p); return p
        except Exception as e:
            print('  retry', os.path.basename(p), e, flush=True); time.sleep(5 * (k + 1))
    raise IOError('3DEP fetch failed: ' + url)


class Dem:
    """3DEP over a lat/lon box, from cached tiles; bilinear sample(lat, lon) (pixel centres)."""
    def __init__(self, cache, la0, la1, lo0, lo1):
        os.makedirs(cache, exist_ok=True)
        self.la0 = math.floor(la0 / (PX * TILE)) * PX * TILE; self.lo0 = math.floor(lo0 / (PX * TILE)) * PX * TILE
        nr, nc = math.ceil((la1 - self.la0) / (PX * TILE)), math.ceil((lo1 - self.lo0) / (PX * TILE))
        jobs = [(r, c, self.la0 + r * PX * TILE, self.lo0 + c * PX * TILE) for r in range(nr) for c in range(nc)]
        with cf.ThreadPoolExecutor(4) as ex: paths = list(ex.map(lambda j: fetch_tile(cache, j[2], j[3]), jobs))
        self.A = np.full((nr * TILE, nc * TILE), np.nan, np.float32)  # row 0 = south
        for (r, c, _, _), p in zip(jobs, paths):
            a = np.array(Image.open(p), np.float32)[::-1]; a[a < -1000] = np.nan  # (the image's first row is north)
            self.A[r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = a

    @classmethod
    def under(cls, place, M, box): return cls(os.path.expanduser(f'~/.cache/skywright-real/{place}/3dep'), *survey(place, M, box))
    def sample(self, la, lo):
        y = (la - self.la0) / PX - 0.5; x = (lo - self.lo0) / PX - 0.5
        return ndimage.map_coordinates(self.A, [y.ravel(), x.ravel()], order=1, mode='nearest', cval=np.nan).reshape(la.shape)


class SwissDem:
    """swissALTI3D (swissheights.py's tiles, LV95 2 m) with Dem's sample(lat, lon)."""
    def __init__(self):
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import swissheights as SH
        self.SH = SH; self.S = SH.Swiss(os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/swissalti3d'))
        if not self.S.t: raise IOError('no swissALTI3D tiles: run tools/realworld/swissheights.py first')

    def sample(self, la, lo):
        E, N = self.SH.wgs_to_lv95(la, lo); return self.S.sample(E, N)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def bake_region(M, D, base, box, clip=None, blds=None, boxes=(), whole=(), rivers=(), keep=None):
    g = base['grid']; sp = g['sp']; f = sp / SUB
    # the lattice: whole hi cells over the box, inside the base's window
    ci0 = max(base['i0'], math.floor((box[0] - g['x0']) / sp)); cj0 = max(base['j0'], math.floor((box[1] - g['z0']) / sp))
    ci1 = min(base['i0'] + base['ni'] - 1, math.ceil((box[2] - g['x0']) / sp)); cj1 = min(base['j0'] + base['nj'] - 1, math.ceil((box[3] - g['z0']) / sp))
    nI, nJ = (ci1 - ci0) * SUB, (cj1 - cj0) * SUB
    I = ci0 * SUB + np.arange(nI); J = cj0 * SUB + np.arange(nJ)
    xs = g['x0'] + I * f; zs = g['z0'] + J * f; XX, ZZ = np.meshgrid(xs, zs)
    la, lo = to_latlon(M, XX, ZZ); F = D.sample(la, lo)
    # the game's ground: bilinear over the hi grid's points (rules.js latticeGround)
    G = np.asarray(base['G'], np.float32).reshape(base['nj'], base['ni'])
    gi = (I / SUB) - base['i0']; gj = (J / SUB) - base['j0']; GI, GJ = np.meshgrid(gi, gj)
    B = ndimage.map_coordinates(G, [GJ.ravel(), GI.ravel()], order=1, mode='nearest').reshape(GI.shape)
    valid = np.isfinite(F); F = np.where(valid, F, B); r = F - B
    # steep: 3DEP's slope over ~5 m (one lattice point either side, after a light blur)
    Fs = ndimage.gaussian_filter(F, 1.0); gz, gx = np.gradient(Fs, f); slope = np.degrees(np.arctan(np.hypot(gx, gz)))
    steep = ndimage.binary_opening(slope > STEEP, iterations=1)
    dS = ndimage.distance_transform_edt(~steep) * f
    w = 1 - smoothstep(DILATE, DILATE + FEATHER, dS)
    # away from roads, tracks and rails (their grades), the pads (what they level) and the region's edge
    road = np.full(XX.shape, np.inf, np.float32)
    mask = np.zeros(XX.shape, bool); hwm = np.zeros(XX.shape, np.float32)
    for rr in base['runs']:
        P = np.asarray(rr['pts'], float).reshape(-1, 2)
        for a, b in zip(P[:-1], P[1:]):
            if max(a[0], b[0]) < xs[0] or min(a[0], b[0]) > xs[-1] or max(a[1], b[1]) < zs[0] or min(a[1], b[1]) > zs[-1]: continue
            L = np.hypot(*(b - a)); k = max(1, int(L / (f / 2)))
            for t in np.linspace(0, 1, k + 1):
                x, z = a + (b - a) * t; ii = int(round((x - xs[0]) / f)); jj = int(round((z - zs[0]) / f))
                if 0 <= ii < nI and 0 <= jj < nJ: mask[jj, ii] = True; hwm[jj, ii] = max(hwm[jj, ii], rr['hw'])
    if mask.any():
        dR, (jI, iI) = ndimage.distance_transform_edt(~mask, return_indices=True); road = dR * f - hwm[jI, iI]
    pad = np.asarray(base['pad'], np.uint8).reshape(base['nj'], base['ni'])
    pf = ndimage.map_coordinates(pad.astype(np.float32), [GJ.ravel(), GI.ravel()], order=0, mode='constant').reshape(GI.shape) > 0.5
    dP = ndimage.distance_transform_edt(~pf) * f if pf.any() else np.full(XX.shape, np.inf)
    inside = lambda b: np.minimum.reduce([XX - b[0], b[2] - XX, ZZ - b[1], b[3] - ZZ])
    edge = np.maximum.reduce([inside(b) for b in (boxes or [box])])  # (boxes that overlap are one region)
    if clip is not None:  # (a rectangle in LV95: the edge's distance in it, ~metres)
        E, N = D.SH.wgs_to_lv95(la, lo); edge = np.minimum.reduce([E - clip[0], clip[2] - E, N - clip[1], clip[3] - N])
    if blds is not None:  # (the villages' buildings: their outlines' points, rasterised)
        bm = np.zeros(XX.shape, bool); ii = np.round((blds[:, 0] - xs[0]) / f).astype(int); jj = np.round((blds[:, 1] - zs[0]) / f).astype(int)
        k = (ii >= 0) & (jj >= 0) & (ii < nI) & (jj < nJ); bm[jj[k], ii[k]] = True
        dB = ndimage.distance_transform_edt(~bm) * f if bm.any() else np.full(XX.shape, np.inf)
        w = w * smoothstep(BLD_IN, BLD_OUT, dB)
    w = w * smoothstep(0, EDGE, edge)
    if whole:
        dW = np.full(XX.shape, np.inf); wl = np.zeros(XX.shape)  # (from the water's edge, m, < 0 in it; the water's height there)
        for P in rivers:
            for a, b in zip(P[:-1], P[1:]):
                m = max(a[3], b[3]) + RIV; i0, i1 = np.searchsorted(xs, [min(a[0], b[0]) - m, max(a[0], b[0]) + m]); j0, j1 = np.searchsorted(zs, [min(a[1], b[1]) - m, max(a[1], b[1]) + m])
                if i0 >= i1 or j0 >= j1: continue
                k = np.s_[j0:j1, i0:i1]; e = b - a; t = np.clip(((XX[k] - a[0]) * e[0] + (ZZ[k] - a[1]) * e[1]) / max(1e-9, e[0] ** 2 + e[1] ** 2), 0, 1)
                d = np.hypot(XX[k] - a[0] - e[0] * t, ZZ[k] - a[1] - e[1] * t) - (a[3] + e[3] * t); near = d < dW[k]; dW[k] = np.where(near, d, dW[k]); wl[k] = np.where(near, a[2] + e[2] * t, wl[k])
        # the bank: one even slope from BANK m inside the water's edge to as far outside it, about as steep as the survey's there: even across a whole cell of the hi grid, so that the shore is the
        # river's own line also where only that grid's points are drawn (Low, far off), not steps
        by = (dW > 10) & (dW < 35); v = np.where(by, np.clip((F - wl) / np.maximum(dW, 1), .25, .8), 0); blur = lambda a: ndimage.gaussian_filter(a.astype(np.float32), 24 / f)
        s = np.where(blur(by) > 1e-4, blur(v) / np.maximum(blur(by), 1e-4), .4); even = wl + s * np.maximum(dW, -BANK); up = smoothstep(BANK, RIV, dW)
        r = np.where(dW < -BANK, np.minimum(B, even), np.where(dW < RIV, even * (1 - up) + np.maximum(F, wl + 2) * up, F)) - B
        rug = ndimage.gaussian_filter((slope > RUGGED).astype(np.float32), 12 / f) > .35; rug = rug | (dW < RIV + 20); dG = ndimage.distance_transform_edt(~rug) * f if rug.any() else np.full(XX.shape, np.inf)
        w = np.maximum(w, np.maximum.reduce([smoothstep(0, EDGE, inside(b)) for b in whole]) * (1 - smoothstep(NEAR, NEAR + FADE, dG)))
    w = w * smoothstep(ROAD_IN, ROAD_OUT, road) * smoothstep(PAD_IN, PAD_OUT, dP) * (1 if valid.all() else smoothstep(4, FADE, ndimage.distance_transform_edt(valid) * f))
    rw = r * w
    if not (w > 0.5).any(): return {}
    print(f'  box {box}: {nI}x{nJ} points, steep {steep.mean():.3f}, weighted {np.mean(w > 0.01):.3f}, |dh| p50/p99/max over w>0.5: '
          f'{np.percentile(np.abs(r[w > 0.5]), 50):.2f} {np.percentile(np.abs(r[w > 0.5]), 99):.2f} {np.abs(r[w > 0.5]).max():.2f} m', flush=True)
    gy, gx = np.gradient(B, f); s0 = np.degrees(np.arctan(np.hypot(gx, gy))); gy, gx = np.gradient(B + rw, f); s1 = np.degrees(np.arctan(np.hypot(gx, gy)))
    for th in (60, 75): print(f'    >{th} deg where weighted: before {np.mean(s0[w > 0.5] > th):.3f}, after {np.mean(s1[w > 0.5] > th):.3f}')
    qv = np.clip(np.round(rw / Q), -32767, 32767).astype(np.int16)
    cells = {}; keep = keep or box
    for cj in range(cj1 - cj0):
        for ci in range(ci1 - ci0):
            blk = qv[cj * SUB:(cj + 1) * SUB, ci * SUB:(ci + 1) * SUB]
            if blk.any() and keep[0] <= xs[ci * SUB] < keep[2] and keep[1] <= zs[cj * SUB] < keep[3]: cells[(ci0 + ci, cj0 + cj)] = blk
    return cells


# a whole place's, a part at a time
def parts(place):
    out = []
    for b in WHOLE[place]:
        for z in np.arange(b[1], b[3], PART):
            for x in np.arange(b[0], b[2], PART): out.append([float(x), float(z), float(min(x + PART, b[2])), float(min(z + PART, b[3]))])
    return out
def survey(place, M, box):
    cs = [to_latlon(M, x, z) for x in np.linspace(box[0], box[2], 5) for z in np.linspace(box[1], box[3], 5)]
    return min(c[0] for c in cs) - 1e-4, max(c[0] for c in cs) + 1e-4, min(c[1] for c in cs) - 1e-4, max(c[1] for c in cs) + 1e-4
def rugged(place, M, box):  # (by the hi grid: is any of it steep enough to be worth the survey?)
    global HI
    if not HI: h = M['hi']; n = h['n']; d = np.frombuffer(gzip.open(f'{ROOT}/assets/real/{place}/hi.bin.gz').read(), np.uint16).reshape(-1, n)[:n]; H = np.cumsum(d.astype(np.uint32), 1).astype(np.uint16) / 8; sp = h['size'] / (n - 1); gz, gx = np.gradient(H, sp); HI.append((h, sp, np.hypot(gx, gz) > .2))
    h, sp, S = HI[0]; a, b, c, d = [int((v - o) / sp) for v, o in zip(box, (h['x0'], h['z0']) * 2)]; return S[b:d + 1, a:c + 1].mean() > .002
HI = []
def wanted(place):  # (the survey's tiles under it all)
    M = json.load(open(f'{ROOT}/assets/real/{place}/meta.json')); want = set(); S = PX * TILE
    for p in parts(place):
        if not rugged(place, M, p): continue
        a, b, c, d = survey(place, M, [p[0] - MORE, p[1] - MORE, p[2] + MORE, p[3] + MORE]); want |= {(r, q) for r in range(math.floor(a / S), math.ceil(b / S)) for q in range(math.floor(c / S), math.ceil(d / S))}
    return sorted(want)
def fetch(place):
    cache = os.path.expanduser(f'~/.cache/skywright-real/{place}/3dep'); os.makedirs(cache, exist_ok=True); want = wanted(place)
    todo = [w for w in want if not os.path.exists(f'{cache}/{w[0] * PX * TILE:.5f}_{w[1] * PX * TILE:.5f}.tif')]; print(f'{len(want)} tiles, {len(todo)} to fetch', flush=True); bad = []
    def one(w):
        try: fetch_tile(cache, w[0] * PX * TILE, w[1] * PX * TILE)
        except IOError as e: bad.append(w); print(e, flush=True)
    with cf.ThreadPoolExecutor(6) as ex:
        for k, _ in enumerate(ex.map(one, todo)):
            if k % 50 == 49: print(f'  {k + 1}/{len(todo)}, {len(bad)} failed', flush=True)
    print('done', len(bad), 'failed', flush=True)


# a place that has them all over: too many for the game to be sent. They go into the bake's own cache (tools/bake/layout_cut.mjs reads them there), which makes the squares that have such ground of them
def deep(place): return os.path.expanduser(f'~/.cache/skywright-real/{place}/heights.bin.gz')
def part(p):
    import contextlib, io; box, keep = p; D = Dem.under(CTX['place'], CTX['M'], box); return bake_region(CTX['M'], D, CTX['base'], box, None, None, REGIONS[CTX['place']] + WHOLE[CTX['place']], WHOLE[CTX['place']], CTX['rivers'], keep)
def whole(place, M, base):
    rivers = [np.asarray(r, float).reshape(-1, 4) for r in json.load(open(f'{ROOT}/assets/real/{place}/osm.json')).get('rivers', [])]; base['G'] = np.asarray(base['G'], np.float32); base['pad'] = np.asarray(base['pad'], np.uint8); CTX.update(place=place, M=M, base=base, rivers=rivers)
    P = [([p[0] - MORE, p[1] - MORE, p[2] + MORE, p[3] + MORE], p) for p in parts(place) if rugged(place, M, p)]; cells = {}; import multiprocessing as mp; print(len(P), 'parts', flush=True)
    with mp.get_context('fork').Pool(6) as pool:
        for c in pool.imap_unordered(part, P): cells.update(c)
    write(deep(place), cells, base['grid'], WHOLE[place], 1)
CTX = {}


def main():
    if sys.argv[2:3] == ['fetch']: return fetch(sys.argv[1])
    place = sys.argv[1] if len(sys.argv) > 1 else 'canyon'
    M = json.load(open(f'{ROOT}/assets/real/{place}/meta.json')); boxes = REGIONS[place]; boxes = boxes + WHOLE.get(place, []) if isinstance(boxes, list) else boxes; clip = blds = None
    if isinstance(boxes, dict):  # (an LV95 rectangle: its local box, the rectangle clipped in bake_region)
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import swissheights as SH
        clip = boxes['lv95']; E0, N0, E1, N1 = clip; la, lo = SH.lv95_to_wgs(np.array([E0, E0, E1, E1], float), np.array([N0, N1, N0, N1], float))
        x, z = SH.to_local(M, la, lo); boxes = [[math.floor(x.min()), math.floor(z.min()), math.ceil(x.max()), math.ceil(z.max())]]
        osm = json.load(open(f'{ROOT}/assets/real/{place}/osm.json'))
        P = [np.asarray(b[-1], float).reshape(-1, 2) for b in osm.get('buildings', []) if len(b[-1]) >= 2]
        P = [p for p in P if p[:, 0].max() > boxes[0][0] and p[:, 0].min() < boxes[0][2] and p[:, 1].max() > boxes[0][1] and p[:, 1].min() < boxes[0][3]]
        blds = np.concatenate(P) if P else np.zeros((0, 2)); print(f'{place}: region {boxes[0]}, {len(P)} buildings', flush=True)
    U = [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)]
    bp = os.path.expanduser(f'~/.cache/skywright-real/{place}/cliffbase.json')
    subprocess.run(['node', '--import', './tools/test/node/setup.mjs', 'tools/realworld/cliffbase.mjs', place, *map(str, U), bp], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    base = json.load(open(bp))
    if WHOLE.get(place): return whole(place, M, base)
    cs = [to_latlon(M, x, z) for x in (U[0], U[2]) for z in (U[1], U[3])]
    D = SwissDem() if clip else Dem(os.path.expanduser(f'~/.cache/skywright-real/{place}/3dep'), min(c[0] for c in cs) - 0.002, max(c[0] for c in cs) + 0.002, min(c[1] for c in cs) - 0.002, max(c[1] for c in cs) + 0.002)
    cells = {}
    rivers = [] if clip else [np.asarray(r, float).reshape(-1, 4) for r in json.load(open(f'{ROOT}/assets/real/{place}/osm.json')).get('rivers', [])]  # (x, z, its height, half as wide)
    for b in boxes: cells.update(bake_region(M, D, base, b, clip, blds, boxes if not clip else (), WHOLE.get(place, ()), rivers))  # (boxes share an edge: the later one's cells win, both weigh 0 there)
    write(f'{ROOT}/assets/real/{place}/cliff.bin.gz', cells, base['grid'], REGIONS[place], 9)
def write(p, cells, g, regions, level):
    keys = sorted(cells, key=lambda k: (k[1], k[0]))
    hdr = json.dumps({'v': 1, 'sub': SUB, 'sp': g['sp'], 'x0': g['x0'], 'z0': g['z0'], 'q': Q, 'n': len(keys), 'regions': regions}, separators=(',', ':')).encode()
    hl = len(hdr) + (-(8 + len(hdr)) % 4); hdr = hdr + b' ' * (hl - len(hdr))
    V = np.stack([cells[k] for k in keys]).astype(np.int32) if keys else np.zeros((0, SUB, SUB), np.int32)
    Dl = np.concatenate([V[:, :, :1], np.diff(V, axis=2)], axis=2).astype('<i2').view(np.uint8).reshape(-1, 2)  # (each row from its first point: steps)
    out = b'SKC1' + struct.pack('<I', hl) + hdr + np.asarray(keys, np.int32).tobytes() + Dl[:, 0].tobytes() + Dl[:, 1].tobytes()
    open(p, 'wb').write(gzip.compress(out, level, mtime=0))
    print(f'wrote {p}: {len(keys)} cells ({len(keys) * g["sp"] ** 2 / 1e6:.2f} km2), {len(out)} B raw, {os.path.getsize(p)} B gzipped')


if __name__ == '__main__':
    main()
