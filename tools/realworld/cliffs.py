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
  Needs: numpy, scipy, Pillow; node (tools/realworld/cliffbase.mjs: the game's ground, pads and roads).
  Licence: USGS 3DEP is public domain.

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
REGIONS = {'canyon': [[-10000, -13800, -2500, -9300], [-9600, -17500, -5200, -13800]]}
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
        print(f'3DEP: {len(jobs)} tiles of {TILE} px', flush=True)
        with cf.ThreadPoolExecutor(4) as ex: paths = list(ex.map(lambda j: fetch_tile(cache, j[2], j[3]), jobs))
        self.A = np.full((nr * TILE, nc * TILE), np.nan, np.float32)  # row 0 = south
        for (r, c, _, _), p in zip(jobs, paths):
            a = np.array(Image.open(p), np.float32)[::-1]; a[a < -1000] = np.nan  # (the image's first row is north)
            self.A[r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = a

    def sample(self, la, lo):
        y = (la - self.la0) / PX - 0.5; x = (lo - self.lo0) / PX - 0.5
        return ndimage.map_coordinates(self.A, [y.ravel(), x.ravel()], order=1, mode='nearest', cval=np.nan).reshape(la.shape)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def bake_region(M, D, base, box):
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
            L = np.hypot(*(b - a)); k = max(1, int(L / (f / 2)))
            for t in np.linspace(0, 1, k + 1):
                x, z = a + (b - a) * t; ii = int(round((x - xs[0]) / f)); jj = int(round((z - zs[0]) / f))
                if 0 <= ii < nI and 0 <= jj < nJ: mask[jj, ii] = True; hwm[jj, ii] = max(hwm[jj, ii], rr['hw'])
    if mask.any():
        dR, (jI, iI) = ndimage.distance_transform_edt(~mask, return_indices=True); road = dR * f - hwm[jI, iI]
    pad = np.asarray(base['pad'], np.uint8).reshape(base['nj'], base['ni'])
    pf = ndimage.map_coordinates(pad.astype(np.float32), [GJ.ravel(), GI.ravel()], order=0, mode='constant').reshape(GI.shape) > 0.5
    dP = ndimage.distance_transform_edt(~pf) * f if pf.any() else np.full(XX.shape, np.inf)
    edge = np.minimum.reduce([XX - xs[0], xs[-1] - XX, ZZ - zs[0], zs[-1] - ZZ])
    w = w * smoothstep(ROAD_IN, ROAD_OUT, road) * smoothstep(PAD_IN, PAD_OUT, dP) * smoothstep(0, EDGE, edge) * valid
    rw = r * w
    print(f'  box {box}: {nI}x{nJ} points, steep {steep.mean():.3f}, weighted {np.mean(w > 0.01):.3f}, |dh| p50/p99/max over w>0.5: '
          f'{np.percentile(np.abs(r[w > 0.5]), 50):.2f} {np.percentile(np.abs(r[w > 0.5]), 99):.2f} {np.abs(r[w > 0.5]).max():.2f} m', flush=True)
    gy, gx = np.gradient(B, f); s0 = np.degrees(np.arctan(np.hypot(gx, gy))); gy, gx = np.gradient(B + rw, f); s1 = np.degrees(np.arctan(np.hypot(gx, gy)))
    for th in (60, 75): print(f'    >{th} deg where weighted: before {np.mean(s0[w > 0.5] > th):.3f}, after {np.mean(s1[w > 0.5] > th):.3f}')
    qv = np.clip(np.round(rw / Q), -32767, 32767).astype(np.int16)
    cells = {}
    for cj in range(cj1 - cj0):
        for ci in range(ci1 - ci0):
            blk = qv[cj * SUB:(cj + 1) * SUB, ci * SUB:(ci + 1) * SUB]
            if blk.any(): cells[(ci0 + ci, cj0 + cj)] = blk
    return cells


def main():
    place = sys.argv[1] if len(sys.argv) > 1 else 'canyon'
    M = json.load(open(f'{ROOT}/assets/real/{place}/meta.json')); boxes = REGIONS[place]
    U = [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)]
    bp = os.path.expanduser(f'~/.cache/skywright-real/{place}/cliffbase.json')
    subprocess.run(['node', '--import', './tools/test/node/setup.mjs', 'tools/realworld/cliffbase.mjs', place, *map(str, U), bp], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    base = json.load(open(bp))
    cs = [to_latlon(M, x, z) for x in (U[0], U[2]) for z in (U[1], U[3])]
    D = Dem(os.path.expanduser(f'~/.cache/skywright-real/{place}/3dep'), min(c[0] for c in cs) - 0.002, max(c[0] for c in cs) + 0.002, min(c[1] for c in cs) - 0.002, max(c[1] for c in cs) + 0.002)
    cells = {}
    for b in boxes: cells.update(bake_region(M, D, base, b))  # (boxes share an edge: the later one's cells win, both weigh 0 there)
    keys = sorted(cells, key=lambda k: (k[1], k[0]))
    g = base['grid']
    hdr = json.dumps({'v': 1, 'sub': SUB, 'sp': g['sp'], 'x0': g['x0'], 'z0': g['z0'], 'q': Q, 'n': len(keys), 'regions': boxes}, separators=(',', ':')).encode()
    hl = len(hdr) + (-(8 + len(hdr)) % 4); hdr = hdr + b' ' * (hl - len(hdr))
    V = np.stack([cells[k] for k in keys]).astype(np.int32) if keys else np.zeros((0, SUB, SUB), np.int32)
    Dl = np.concatenate([V[:, :, :1], np.diff(V, axis=2)], axis=2).astype('<i2').view(np.uint8).reshape(-1, 2)  # (each row from its first point: steps)
    out = b'SKC1' + struct.pack('<I', hl) + hdr + np.asarray(keys, np.int32).tobytes() + Dl[:, 0].tobytes() + Dl[:, 1].tobytes()
    p = f'{ROOT}/assets/real/{place}/cliff.bin.gz'
    open(p, 'wb').write(gzip.compress(out, 9, mtime=0))
    print(f'wrote {p}: {len(keys)} cells ({len(keys) * g["sp"] ** 2 / 1e6:.2f} km2), {len(out)} B raw, {os.path.getsize(p)} B gzipped')


if __name__ == '__main__':
    main()
