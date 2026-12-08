#!/usr/bin/env python3
"""One measured ground (#603 step 2): a place's hi grid (assets/real/<id>/hi.bin.gz) from the 1 m bare-earth DEM
(USGS 3DEP; New York's is the city's 2017 LiDAR, New Jersey's the state's), behind the per-place switch in
tools/realworld/ground.json.

Everything that stands on the ground reads the hi grid: the World's terrain (realworld.js), the layout's natural ground
and its lattice (rules.js groundNode: World.rawHeight at the hi grid's points: the solve, the fine and coarse meshes, the
runtime's Layout.lattice), the network's grading (netBake), and so the buildings on the layout's surface (cityBuild.js
layoutY) and the setbacks' tapes. So putting the DEM into the hi grid makes the roads, the ground under the city and the
building bases one ground, with no runtime change: nothing is read from the DEM at runtime.

The hi grid in New York came from the AWS Terrain Tiles (Terrarium, ~7.6 m pixels of 3DEP 1/3", blurred): 2 m off at the
median and 10-12 m at p90 against the 1 m DEM in the test areas (Washington Heights, Lower Manhattan), 40-60 m at the
worst (Fort Washington). Each grid point takes the mean of the DEM over its cell (sp x sp about it, 7x7 samples of the
2 m fetch): at the 13.7 m spacing that holds the 1 m DEM to 0.2 m at the median, 1.0 m at p90 on Washington Heights'
slopes, 0.25 m p90 downtown (finer spacings: see the PR for #603 step 2).

Where it applies (ground.json, per place):
  "on": false              the switch: off, hi.bin.gz is the base (the git blob "base", byte for byte)
  "areas": [[ix0, ix1, iz0, iz1], ...] or null    layout chunks (500 m) the DEM covers, null: the whole hi grid;
                           blended into the base over BLEND m outside them (and inside the hi square's edge)
  "base": git blob id      the hi.bin.gz the DEM is put into (today's, from the Terrain Tiles): read with git, so the
                           tool is idempotent and switching off restores it exactly
Water stays the base's (the coastline's carving: a point under wl + 0.35 m in the base); on land the DEM is held at
least wl + 0.35 m (no new water from the DEM's low shore).

  python3 tools/realworld/demground.py nyc              apply the switch (fetching what's missing), report
  python3 tools/realworld/demground.py nyc --fetch      only fetch the tiles over the whole hi grid
  python3 tools/realworld/demground.py nyc --on [--areas ix0,ix1,iz0,iz1 ...]   force on (for scoped bakes; not saved)

Then the bakes that read the hi grid: tools/bake/all.mjs nyc (layout, network, setbacks; scoped: layout.mjs
nyc:ix,iz...). city.bin's g0/g1 (buildings off the layout) and canopy.py also read it: re-run them when the switch goes
on for the whole place.

Tiles: <repo>/.cache/dem/<id>/tiles/ (git ignores .cache; shared by worktrees: the main checkout's), 0.02 x 0.025 deg
each at 0.00002 deg (1000 x 1250 pixels: 2.2 m north-south, 1.7 m east-west), from the National Map's 3DEPElevation ImageServer; their sha256s go into the output's
summary (ground.json "inputs" after a run), so a changed tile changes the hi grid's bytes and every bake keyed on them.
Needs numpy, scipy, Pillow.
"""
import sys, os, io, json, math, gzip, hashlib, subprocess, time, urllib.request, concurrent.futures as cf
import numpy as np
from scipy import ndimage
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake

HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
CONF = os.path.join(HERE, 'ground.json')
DLAT, DLON, RES = 0.02, 0.025, 0.00002  # tile and pixel (deg): pixels square in degrees (2.2 m x 1.7 m), or the server
# widens the box it returns to make them square (the prototype's mosaics were stretched 1.32x north-south that way)
BLEND, CHUNK, SUB = 150.0, 500, 7  # m of blend outside the areas; the layout's chunk; samples per cell side
URL = ('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={b0},{a0},{b1},{a1}'
       '&bboxSR=4326&imageSR=4326&size={w},{h}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image')

def cache_dir(id_):
    try: common = subprocess.check_output(['git', '-C', REPO, 'rev-parse', '--git-common-dir'], text=True).strip()
    except Exception: common = os.path.join(REPO, '.git')
    root = os.path.dirname(os.path.abspath(os.path.join(REPO, common)))  # (the main checkout: worktrees share it)
    return os.path.join(root, '.cache', 'dem', id_, 'tiles')

def tile_shape(L):
    return int(round(DLAT / RES)), int(round(DLON / RES))  # h, w

def tiles_over(L, nodes_ll):
    lat, lon = nodes_ll; ks = set(zip(np.floor(lat / DLAT).astype(int).ravel().tolist(), np.floor(lon / DLON).astype(int).ravel().tolist()))
    return sorted(ks)

def fetch(L, d, k):
    path = os.path.join(d, f'{k[0]}_{k[1]}.f32')
    if os.path.exists(path): return path
    h, w = tile_shape(L); a0, b0 = k[0] * DLAT, k[1] * DLON
    url = URL.format(b0=f'{b0:.6f}', a0=f'{a0:.6f}', b1=f'{b0 + DLON:.6f}', a1=f'{a0 + DLAT:.6f}', w=w, h=h)
    for t in range(6):
        try:
            b = urllib.request.urlopen(url, timeout=180).read(); a = np.array(Image.open(io.BytesIO(b)), dtype=np.float32)
            if a.shape != (h, w): raise ValueError(f'shape {a.shape}')
            a[a < -100] = np.nan; tmp = path + f'.{os.getpid()}.part'; a.tofile(tmp); os.replace(tmp, path); return path
        except Exception as e:
            print(f'  tile {k}: {e}; retry {t + 1}', flush=True); time.sleep(5 * (t + 1))
    raise RuntimeError(f'tile {k} failed')

def base_heights(L, cf_):
    raw = subprocess.check_output(['git', '-C', REPO, 'cat-file', 'blob', cf_['base']])
    n = L['hiN']; q = np.frombuffer(gzip.decompress(raw), '<u2').reshape(n, n).astype(np.int64)
    return raw, (np.cumsum(q, axis=1) % 65536 / 8 - 200).astype(np.float64)

def city_ground(L, C, H):
    """city.bin's ground per building (g0: its lowest corner, g1 - g0: the rise to its highest; city.py bake_city, from the hi
    grid; what the buildings off the layout and the far city stand on) from H, in the base city.bin (the git blob
    "cityBase") -> its bytes"""
    import struct
    raw = gzip.decompress(subprocess.check_output(['git', '-C', REPO, 'cat-file', 'blob', C['cityBase']])); hl = struct.unpack('<I', raw[4:8])[0]
    hdr = json.loads(raw[8:8 + hl]); W = np.frombuffer(raw, '<i2', offset=8 + hl).copy(); U = W.view('<u2'); q = hdr['q']; T = hdr['tile']
    recs, pts = [], []
    for i, j, o, nt, nl in hdr['tiles']:
        cx, cz = hdr['x0'] + (i + 0.5) * T, hdr['z0'] + (j + 0.5) * T
        for _ in range(nt + nl):
            n, nh = int(U[o]) & 4095, int(U[o]) >> 12; P = np.cumsum(W[o + 10:o + 10 + 2 * n].astype(np.int64).reshape(-1, 2), axis=0) / q + [cx, cz]
            recs.append((o, len(pts), n)); pts.append(P); k = o + 10 + 2 * n
            for _ in range(nh): k += 1 + 2 * int(U[k])
            o = k
    allp = np.concatenate(pts); g = bake.sample_grid(L, H, allp[:, 0], allp[:, 1]); a = 0
    for (o, _, n) in recs:
        gg = g[a:a + n]; a += n; g0 = int(round(float(gg.min()) * 4)); W[o + 4] = g0; U[o + 5] = int(min(65535, round((float(gg.max()) - float(gg.min())) * 4)))
    return gzip.compress(raw[:8 + hl] + W.tobytes(), 9, mtime=0), len(recs)

def weights(L, areas):
    """per hi point: 1 where the DEM applies, blended to 0 BLEND m outside the areas and over the hi square's last BLEND m"""
    x0, z0, S = L['hi']; n = L['hiN']; sp = S / (n - 1); c = x0 + np.arange(n) * sp; r = z0 + np.arange(n) * sp
    X, Z = np.meshgrid(c, r)  # (row j = z, column i = x, as the runtime's H[j * n + i])
    edge = np.minimum.reduce([X - x0, x0 + S - X, Z - z0, z0 + S - Z]); w = np.clip((edge - 50) / BLEND, 0, 1)
    if areas:
        d = np.full(X.shape, np.inf)
        for ix0, ix1, iz0, iz1 in areas:
            dx = np.maximum.reduce([ix0 * CHUNK - X, X - (ix1 + 1) * CHUNK, np.zeros_like(X)]); dz = np.maximum.reduce([iz0 * CHUNK - Z, Z - (iz1 + 1) * CHUNK, np.zeros_like(Z)])
            d = np.minimum(d, np.hypot(dx, dz))
        w = w * np.clip(1 - d / BLEND, 0, 1)
    w = w * w * (3 - 2 * w)  # smoothstep
    return X, Z, sp, w

def dem_means(L, X, Z, sp, mask, d):
    """the DEM's mean over each masked point's cell (SUB x SUB samples), NaN where no tile has data"""
    off = (np.arange(SUB) + 0.5) / SUB * sp - sp / 2
    xs, zs = X[mask], Z[mask]; acc = np.zeros(xs.size); cnt = np.zeros(xs.size)
    lat_c, lon_c = bake.to_latlon(L, xs, zs)
    pad = sp / 111000 * 1.5; ks = set()
    for a in (-pad, pad):
        for b in (-pad, pad): ks |= set(tiles_over(L, (lat_c + a, lon_c + b * 1.4)))
    ks = sorted(ks); print(f'  {len(ks)} tiles over {xs.size} points; fetching what is missing', flush=True)
    with cf.ThreadPoolExecutor(4) as ex: paths = dict(zip(ks, ex.map(lambda k: fetch(L, d, k), ks)))
    h, w = tile_shape(L)
    for k in ks:  # (a tile at a time: the points whose cell reaches it, every sample of theirs in it)
        near = np.nonzero((lat_c > k[0] * DLAT - pad) & (lat_c < (k[0] + 1) * DLAT + pad) & (lon_c > k[1] * DLON - pad * 1.4) & (lon_c < (k[1] + 1) * DLON + pad * 1.4))[0]
        if not near.size: continue
        a = np.fromfile(paths[k], np.float32).reshape(h, w)
        for ox in off:
            for oz in off:
                la, lo = bake.to_latlon(L, xs[near] + ox, zs[near] + oz); sel = (np.floor(la / DLAT) == k[0]) & (np.floor(lo / DLON) == k[1])
                if not sel.any(): continue
                py = (k[0] * DLAT + DLAT - la[sel]) / DLAT * h - 0.5; px = (lo[sel] - k[1] * DLON) / DLON * w - 0.5
                v = ndimage.map_coordinates(a, [py, px], order=1, mode='nearest'); ok = ~np.isnan(v); q = near[sel][ok]
                acc[q] += v[ok]; cnt[q] += 1
    m = np.where(cnt > SUB * SUB / 2, acc / np.maximum(cnt, 1), np.nan)
    sha = hashlib.sha256(); [sha.update(open(paths[k], 'rb').read()) for k in ks]
    return m, len(ks), sha.hexdigest()

def main():
    a = sys.argv[1:]; id_ = a[0]; L = dict(bake.LOCS[id_], id=id_); conf = json.load(open(CONF)); C = dict(conf[id_])
    if '--on' in a: C['on'] = True
    if '--areas' in a: C['areas'] = [list(map(int, s.split(','))) for s in a[a.index('--areas') + 1:] if not s.startswith('--')]
    out = os.path.join(REPO, 'assets', 'real', id_, 'hi.bin.gz'); raw, base = base_heights(L, C); d = cache_dir(id_); os.makedirs(d, exist_ok=True)
    if not C['on'] and '--fetch' not in a:
        open(out, 'wb').write(raw)
        if C.get('cityBase'): open(os.path.join(REPO, 'assets', 'real', id_, 'city.bin.gz'), 'wb').write(subprocess.check_output(['git', '-C', REPO, 'cat-file', 'blob', C['cityBase']]))
        print(f'{id_}: switch off: hi.bin.gz{" and city.bin.gz" if C.get("cityBase") else ""} the base ({C["base"][:10]})'); return
    t0 = time.time(); X, Z, sp, w = weights(L, None if '--fetch' in a else C.get('areas'))
    wl = L.get('water', -1e9); land = base >= wl + 0.35; mask = (w > 0) & land
    dem, nt, sha = dem_means(L, X, Z, sp, mask, d)
    if '--fetch' in a: print(f'{id_}: {nt} tiles in {d} ({time.time() - t0:.0f} s)'); return
    H = base.copy(); wm = w[mask]; ok = ~np.isnan(dem); v = np.maximum(dem, wl + 0.35)
    hm = H[mask]; hm[ok] = hm[ok] * (1 - wm[ok]) + v[ok] * wm[ok]; H[mask] = hm
    dz = (H - base)[mask][ok & (wm > 0.999)]
    size = bake.write_heights(out, H.astype(np.float32))
    if C.get('cityBase'):  # (the ground as the runtime reads it: hi.bin.gz's 0.125 m steps)
        cb, nb = city_ground(L, C, bake.read_heights(out, L['hiN'])); open(os.path.join(REPO, 'assets', 'real', id_, 'city.bin.gz'), 'wb').write(cb); print(f'  city.bin.gz: the ground under {nb} buildings from it')
    print(f'{id_}: DEM into the hi grid at {mask.sum()} points ({(wm > 0.999).sum()} full, {(~ok).sum()} without DEM kept), {nt} tiles (sha256 {sha[:12]}), {time.time() - t0:.0f} s')
    print(f'  new - base where full: median {np.median(dz):+.2f} m, |.| p50 {np.median(np.abs(dz)):.2f} p90 {np.percentile(np.abs(dz), 90):.2f} p99 {np.percentile(np.abs(dz), 99):.2f} max {np.abs(dz).max():.1f} m; hi.bin.gz {size} bytes (base {len(raw)})')
    if C['on'] and '--on' not in a and '--areas' not in a:  # (the committed switch: its inputs recorded)
        conf[id_]['inputs'] = {'tiles': nt, 'sha256': sha, 'res_deg': RES, 'sub': SUB, 'blend': BLEND}; json.dump(conf, open(CONF, 'w'), indent=1); open(CONF, 'a').write('\n')

if __name__ == '__main__': main()
