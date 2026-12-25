#!/usr/bin/env python3
"""One measured ground (#603 step 2): a place's ground from the 1 m bare-earth DEM (USGS 3DEP; New York's is the city's
2017 LiDAR, New Jersey's the state's), behind the place's switch: assets/real/<id>/roads.json "measured" (tools/roads/
place.mjs; off for every place today). Nothing reads the DEM at runtime: it is baked into
  hi.bin.gz    the hi grid (13.7 m in New York), every point the smoothed DEM there;
  fine.bin.gz  residuals on a grid 3 times finer (4.6 m), kept in 8 x 8 blocks only where they're over "tol" (the hi
               grid misses the DEM there: slopes, embankments, trench edges), zero at the hi grid's points
               (src/fineGround.js; read where meta.json names it);
  meta.json    "fine": "fine.bin.gz" (and "structures": "structures.json", the mapped tunnels: tools/roads/structures.py);
  city.bin.gz  each building's ground (g0, g1: the buildings off the layout, the far city) from the two.
Every consumer reads that one ground: the World's terrain and rawHeight (realworld.js height), the layout's natural
ground and lattice (rules.js groundGrid f, latticeHeights, latticeGround, naturalGround: the solve, the fine and coarse
meshes, which add the fine points where a residual is over mesh.js FINE_MIN), the network grade (netBake: fine.bin in
its key), the buildings on the layout's surface and so physics.

The prefilter (#603: the faceted ground between the Washington Heights ramps): the DEM's mean over each 4.6 m cell (3 x 3
samples of the 2 m fetch), a 3 x 3 median (pits and spikes the bare earth leaves: removed buildings, holes under
structures), then a gaussian low-pass of one fine cell ("sigma"), so walls and terraces become smooth slopes, not
sawtooth facets between the grid's points. Measured against the 1 m DEM and its curvature: see #603 step 2's second PR.

tools/realworld/ground.json, per place (no switch here):
  "base", "cityBase", "metaBase": git blob ids of the files the DEM replaces (today's, from the Terrain Tiles): read with
                  git, so the tool is idempotent and with the switch off it restores them exactly (and removes fine.bin.gz)
  "fine": { f, block, q (m a step), tol (m: a block kept if any residual is over it), median, sigma (fine cells) }
  "inputs": the tiles' sha256 (written by a whole-place run)
Water stays the base's (the coastline's carving: a point under wl + 0.35 m in the base); on land the DEM is held at least
wl + 0.35 m (no new water from the DEM's low shore).

  python3 tools/realworld/demground.py nyc              apply the switch (fetching what's missing), report
  python3 tools/realworld/demground.py nyc --fetch      only fetch the tiles over the whole hi grid
  python3 tools/realworld/demground.py nyc --on [--areas ix0,ix1,iz0,iz1 ...]   on whatever roads.json says (scoped
                                                        bakes: blended into the base 150 m outside the areas)

Then the bakes that read the ground: tools/bake/all.mjs nyc (layout, network, setbacks; scoped: layout.mjs
nyc:ix,iz...) and canopy.py, farcity.mjs when the switch goes on for the whole place.

Tiles: <repo>/.cache/dem/<id>/tiles/ (git ignores .cache; shared by worktrees: the main checkout's), 0.02 x 0.025 deg
each at 0.00002 deg (1000 x 1250 pixels: 2.2 m north-south, 1.7 m east-west), from the National Map's 3DEPElevation
ImageServer; pixels square in degrees, or the server widens the box it returns (the #599 prototype's mosaics were
stretched 1.32x north-south that way). Needs numpy, scipy, Pillow.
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

def city_ground(L, C, H, f=1):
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
    allp = np.concatenate(pts); x0, z0, S = L['hi']; k = (L['hiN'] - 1) * f / S; g = ndimage.map_coordinates(H, [(allp[:, 1] - z0) * k, (allp[:, 0] - x0) * k], order=1, mode='nearest'); a = 0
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

def dem_grid(L, f, keep, d, sub=3):
    """the DEM's mean over each cell of the fine grid (the hi grid's spacing / f: node (i, j) at x0 + i * sp / f), sub x sub
    samples a cell, at the points keep (bool, fine rows x columns) is true; NaN elsewhere or without data. In bands of rows,
    each band's samples grouped by tile (a tile read once a band)"""
    x0, z0, S = L['hi']; n = (L['hiN'] - 1) * f + 1; sp = S / (L['hiN'] - 1) / f; h, w = tile_shape(L)
    used = set(); out = np.full((n, n), np.nan, np.float32); off = (np.arange(sub) + 0.5) / sub * sp - sp / 2; band = 192; cache = {}
    for r0 in range(0, n, band):
        J, I = np.nonzero(keep[r0:r0 + band]); J = J + r0
        if not I.size: continue
        xs, zs = x0 + I * sp, z0 + J * sp; acc = np.zeros(I.size); cnt = np.zeros(I.size)
        for ox in off:
            for oz in off:
                la, lo = bake.to_latlon(L, xs + ox, zs + oz); key = np.floor(la / DLAT).astype(np.int64) * 100000 + np.floor(lo / DLON).astype(np.int64) + 50000000
                order = np.argsort(key, kind='stable'); ks, starts = np.unique(key[order], return_index=True); ends = np.append(starts[1:], order.size)
                for a0, a1 in zip(starts.tolist(), ends.tolist()):
                    k = (int(np.floor(la[order[a0]] / DLAT)), int(np.floor(lo[order[a0]] / DLON)))
                    used.add(k)
                    if k not in cache:
                        if len(cache) > 24: cache.pop(next(iter(cache)))
                        cache[k] = np.fromfile(fetch(L, d, k), np.float32).reshape(h, w)
                    a = cache[k]; q = order[a0:a1]
                    py = (k[0] * DLAT + DLAT - la[q]) / DLAT * h - 0.5; px = (lo[q] - k[1] * DLON) / DLON * w - 0.5
                    v = ndimage.map_coordinates(a, [py, px], order=1, mode='nearest'); ok = ~np.isnan(v); acc[q[ok]] += v[ok]; cnt[q[ok]] += 1
        out[J, I] = np.where(cnt > sub * sub / 2, acc / np.maximum(cnt, 1), np.nan)
    return out, sorted(used)

def up(A, f):
    """bilinear from the hi grid to the fine one (f), exact at the shared nodes"""
    A = np.asarray(A, np.float32); m = A.shape[0]; o = np.empty(((m - 1) * f + 1, A.shape[1]), np.float32)
    for k in range(f): o[k::f][: m - 1 if k else m] = A[:m - 1 if k else m] * (1 - k / f) + (A[1:] * (k / f) if k else 0)
    p = np.empty((o.shape[0], (A.shape[1] - 1) * f + 1), np.float32)
    for k in range(f): p[:, k::f][:, : A.shape[1] - 1 if k else A.shape[1]] = o[:, :A.shape[1] - 1 if k else A.shape[1]] * (1 - k / f) + (o[:, 1:] * (k / f) if k else 0)
    return p

def measured(id_):
    """the per-place switch: assets/real/<id>/roads.json "measured" (tools/roads/place.mjs; a missing file is off)"""
    try: return json.load(open(os.path.join(REPO, 'assets', 'real', id_, 'roads.json'))).get('measured') is True
    except FileNotFoundError: return False

def blob(C, k): return subprocess.check_output(['git', '-C', REPO, 'cat-file', 'blob', C[k]])

def fine_bytes(Rq, Fc, n):
    """fine.bin (src/fineGround.js): 'SKF1', uint32 header length, JSON header {f, B, n, q, nb} padded to 4 bytes, then
    int16 bj[nb], bi[nb] (the kept blocks, row-major order) and each block's B x B residuals (rows of z, then x), in q m"""
    import struct
    B = Fc['block']; nb_ = (n + B - 1) // B; P = np.zeros((nb_ * B, nb_ * B), np.int16); P[:n, :n] = Rq
    blk = P.reshape(nb_, B, nb_, B).transpose(0, 2, 1, 3); sel = np.abs(blk).max(axis=(2, 3)) * Fc['q'] > Fc['tol']; bj, bi = np.nonzero(sel)
    kept = np.zeros_like(P); kept.reshape(nb_, B, nb_, B).transpose(0, 2, 1, 3)[bj, bi] = blk[bj, bi]
    hdr = json.dumps(dict(f=Fc['f'], B=B, n=n, q=Fc['q'], nb=int(bj.size)), separators=(',', ':')).encode(); hdr += b' ' * (-len(hdr) % 4)
    raw = b'SKF1' + struct.pack('<I', len(hdr)) + hdr + bj.astype('<i2').tobytes() + bi.astype('<i2').tobytes() + blk[bj, bi].astype('<i2').tobytes()
    return gzip.compress(raw, 9, mtime=0), kept[:n, :n], int(bj.size)

def main():
    a = sys.argv[1:]; id_ = a[0]; L = dict(bake.LOCS[id_], id=id_); conf = json.load(open(CONF)); C = dict(conf[id_]); on = measured(id_) or '--on' in a
    areas = [list(map(int, s.split(','))) for s in a[a.index('--areas') + 1:] if not s.startswith('--')] if '--areas' in a else None
    dr = os.path.join(REPO, 'assets', 'real', id_); out = os.path.join(dr, 'hi.bin.gz'); raw, base = base_heights(L, C); d = cache_dir(id_); os.makedirs(d, exist_ok=True)
    if not on and '--fetch' not in a:  # (off: the base files, byte for byte, and no fine.bin)
        for f_, k in (('hi.bin.gz', 'base'), ('city.bin.gz', 'cityBase'), ('meta.json', 'metaBase')):
            if C.get(k): open(os.path.join(dr, f_), 'wb').write(blob(C, k))
        if os.path.exists(os.path.join(dr, 'fine.bin.gz')): os.unlink(os.path.join(dr, 'fine.bin.gz'))
        print(f'{id_}: measured off: hi.bin.gz, city.bin.gz and meta.json the base ({C["base"][:10]}), no fine.bin.gz'); return
    if '--fetch' in a:
        X, Z, sp, w = weights(L, None); dem, nt, sha = dem_means(L, X, Z, sp, (w > 0) & (base >= 0.35), d); print(f'{id_}: {nt} tiles in {d}'); return
    t0 = time.time(); Fc = C['fine']; f = Fc['f']; n = (L['hiN'] - 1) * f + 1; wl = L.get('water', -1e9)
    _, _, _, w = weights(L, areas); Bf = up(base, f); wf = up(w, f); keep = ndimage.binary_dilation((Bf >= wl + 0.35) & (wf > 0), iterations=2 * f)
    Df, used = dem_grid(L, f, keep, d)
    # the prefilter (#603: the faceted ground between the ramps): a median (pits and spikes of the bare earth: removed
    # buildings, holes under structures) then a gaussian low-pass at the fine spacing, so walls and terraces become
    # smooth slopes, not sawtooth facets between the grid's points
    D0 = np.where(np.isfinite(Df), Df, wl + 0.35).astype(np.float32)
    if Fc['median'] > 1: D0 = ndimage.median_filter(D0, size=Fc['median'])
    if Fc['sigma'] > 0: D0 = ndimage.gaussian_filter(D0, Fc['sigma'], truncate=3.0)
    land = (Bf >= wl + 0.35) & np.isfinite(Df); Hf = Bf.copy(); Hf[land] = Bf[land] * (1 - wf[land]) + np.maximum(D0[land], wl + 0.35) * wf[land]; del Df, D0
    H = Hf[::f, ::f].astype(np.float64); size = bake.write_heights(out, H.astype(np.float32)); hq = bake.read_heights(out, L['hiN']).astype(np.float64)
    R = Hf - up(hq, f); R[::f, ::f] = 0; Rq = np.round(R / Fc['q']).clip(-32767, 32767).astype(np.int16); del Hf, R
    fz, kept, nbk = fine_bytes(Rq, Fc, n); open(os.path.join(dr, 'fine.bin.gz'), 'wb').write(fz)
    meta = json.loads(blob(C, 'metaBase')); meta['fine'] = 'fine.bin.gz'
    if os.path.exists(os.path.join(dr, 'structures.json')): meta['structures'] = 'structures.json'  # (the mapped structures, #603 step 4: tools/roads/structures.py; the network reads them only when meta names them)
    open(os.path.join(dr, 'meta.json'), 'w').write(json.dumps(meta, indent=1) + '\n')
    if C.get('cityBase'):  # (the ground as the runtime reads it: hi.bin.gz's 0.125 m steps plus the fine residuals kept)
        F = up(hq, f) + kept.astype(np.float32) * Fc['q']; cb, nb = city_ground(L, C, F, f); open(os.path.join(dr, 'city.bin.gz'), 'wb').write(cb); print(f'  city.bin.gz: the ground under {nb} buildings from it (only the detailed square: now city_more.py for the rest of New York, or node --import ./tools/test/node/setup.mjs tools/bake/pieces.mjs {id_})')
    sha = hashlib.sha256(); [sha.update(open(os.path.join(d, f'{k[0]}_{k[1]}.f32'), 'rb').read()) for k in used]; sha = sha.hexdigest()
    dz = (hq - base)[(w > 0.999) & (base >= wl + 0.35)]
    print(f'{id_}: measured ground: hi.bin.gz {size} bytes (base {len(raw)}), fine.bin.gz {len(fz)} bytes ({nbk} blocks of {Fc["block"]}x{Fc["block"]} at {L["hi"][2] / (L["hiN"] - 1) / f:.2f} m), {len(used)} tiles (sha256 {sha[:12]}), {time.time() - t0:.0f} s')
    print(f'  hi - base where full: |.| p50 {np.median(np.abs(dz)):.2f} p90 {np.percentile(np.abs(dz), 90):.2f} p99 {np.percentile(np.abs(dz), 99):.2f} m')
    if not areas and '--on' not in a: conf[id_]['inputs'] = {'tiles': len(used), 'sha256': sha, 'res_deg': RES}; json.dump(conf, open(CONF, 'w'), indent=1); open(CONF, 'a').write('\n')

if __name__ == '__main__': main()
