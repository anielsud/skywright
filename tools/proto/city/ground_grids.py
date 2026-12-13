#!/usr/bin/env python3
"""Checked ground, part 1: the three ground heights on the game's fine ground grid (4.56 m), citywide.

  G  today's game ground: the runtime's measured ground, hi.bin.gz bilinear + fine.bin.gz's kept residuals (src/fineGround.js,
     tools/realworld/demground.py), read as committed blobs of origin/main (git cat-file in the main checkout's repository,
     read-only: the main checkout's working tree is an older local main with the measured ground off and no fine.bin.gz,
     and the worktree's copies were changed by the area B test; origin/main's blobs = the worktree HEAD's). Built by demground.py from USGS 3DEP (1 m via the National Map
     ImageServer), cell means, a 3 x 3 median and a gaussian (sigma 1 cell); water carved from the base (held >= wl + 0.35 on land).
  N  NOAA 2017 bare-earth DEM (city.dem, 1.25 m): each fine cell's mean of 3 x 3 bilinear samples (demground.py dem_grid's
     pattern, sub = 3), NaN unless > 4.5 of the 9 have data - exactly the area B test's (ground8a.py) "D".
  T  the same cell mean of the raw 3DEP tiles demground.py read (main checkout .cache/dem/nyc/tiles; no median, no gaussian):
     tells the game's filter apart from a real 3DEP / NOAA disagreement.
Grid: node (I, J) at x = hi.x0 + I * sp, z = hi.z0 + J * sp, sp = hi.size / (hi.n - 1) / f (f = 3): the nodes the runtime's fine
residuals live on. Only the hi square has a fine ground (x -17000..11000, z -8500..19500); NYC land outside it is counted.

Output: ground/grids.npz  G, N, T int16 cm (-32768 = none), land uint8 (in the land scope), and the grid georef.
Run: <venv python> -I ground_grids.py     (about 10 min, one core)

`out` (scope = all five boroughs, 2026-12-13): the same N and T on the same node lattice (x = hi.x0 + I sp) extended over the
city's land OUTSIDE the hi square's core (hi shrunk by ground_diff.EDGE = 200 m: the band the hi pass leaves out, plus all land
beyond hi), where the game has no fine ground. G := T there: the comparison is NOAA vs RAW 3DEP (dem3dep.py fetched the tiles
the main cache lacks), not vs the game's smoothed 3DEP. Output ground/out/grids.npz (same keys; 'land' = land outside the core,
'nx'/'nz' the grid shape, 'G_is_T' = 1).
Run: <venv python> -I ground_grids.py out
"""
import gzip, json, math, struct, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import city  # noqa: E402

MAIN = Path.home() / 'Development/skywright'
REF = 'origin/main'
TILES3 = MAIN / '.cache/dem/nyc/tiles'
OUTD = city.ROOT / 'ground'

def blob(path):
    import subprocess
    return subprocess.check_output(['git', '-C', str(MAIN), 'show', f'{REF}:{path}'])

def blob_ids():
    import subprocess
    return {p: subprocess.check_output(['git', '-C', str(MAIN), 'rev-parse', f'{REF}:assets/real/nyc/{p}'], text=True).strip() for p in ('hi.bin.gz', 'fine.bin.gz', 'meta.json')}

META = json.loads(blob('assets/real/nyc/meta.json'))
CONF = json.loads(blob('tools/realworld/ground.json'))['nyc']['fine']
X0, Z0, SIZE, HN = META['hi']['x0'], META['hi']['z0'], META['hi']['size'], META['hi']['n']
F = CONF['f']; SPH = SIZE / (HN - 1); SP = SPH / F; NF = (HN - 1) * F + 1
R_EARTH = 6371008.8
DLAT, DLON = 0.02, 0.025; T_H, T_W = 1000, 1250   # demground.py tile layout
NODATA = -32768


def read_hi():
    q = np.frombuffer(gzip.decompress(blob('assets/real/nyc/hi.bin.gz')), '<u2').reshape(HN, HN).astype(np.int64)
    return (np.cumsum(q, axis=1) % 65536 / 8 - 200).astype(np.float32)   # (tools/realworld/bake.py read_heights)


def read_fine():
    """fine.bin's residuals as a full int16 grid (blocks not kept are 0), and q (m a step)"""
    raw = gzip.decompress(blob('assets/real/nyc/fine.bin.gz')); assert raw[:4] == b'SKF1'
    hl = struct.unpack('<I', raw[4:8])[0]; h = json.loads(raw[8:8 + hl]); o = 8 + hl; nb, B = h['nb'], h['B']
    W = np.frombuffer(raw, '<i2', count=2 * nb + nb * B * B, offset=o); bj, bi = W[:nb].astype(int), W[nb:2 * nb].astype(int)
    nbs = (h['n'] + B - 1) // B; P = np.zeros((nbs * B, nbs * B), np.int16)
    P.reshape(nbs, B, nbs, B).transpose(0, 2, 1, 3)[bj, bi] = W[2 * nb:].reshape(nb, B, B)
    assert h['n'] == NF and h['f'] == F, h
    return P[:NF, :NF], h['q']


def up(A, f):
    """bilinear from the hi grid to the fine one, exact at shared nodes (demground.py up)"""
    A = np.asarray(A, np.float32); m = A.shape[0]; o = np.empty(((m - 1) * f + 1, A.shape[1]), np.float32)
    for k in range(f): o[k::f][: m - 1 if k else m] = A[:m - 1 if k else m] * (1 - k / f) + (A[1:] * (k / f) if k else 0)
    p = np.empty((o.shape[0], (A.shape[1] - 1) * f + 1), np.float32)
    for k in range(f): p[:, k::f][:, : A.shape[1] - 1 if k else A.shape[1]] = o[:, :A.shape[1] - 1 if k else A.shape[1]] * (1 - k / f) + (o[:, 1:] * (k / f) if k else 0)
    return p


def game_ground():
    """G at every fine node (m), as the runtime reads it"""
    P, q = read_fine(); return up(read_hi(), F) + P.astype(np.float32) * np.float32(q)


def to_latlon(x, z):
    th = math.radians(META['north']); E = x * math.cos(th) - z * math.sin(th); Nn = -x * math.sin(th) - z * math.cos(th)
    return META['lat0'] + np.degrees(Nn / R_EARTH), META['lon0'] + np.degrees(E / (R_EARTH * math.cos(math.radians(META['lat0']))))


_t3 = {}
def tile3(k):
    if k not in _t3:
        if len(_t3) > 40: _t3.pop(next(iter(_t3)))
        p = TILES3 / f'{k[0]}_{k[1]}.f32'; q = city.ROOT / 'dem3dep' / f'{k[0]}_{k[1]}.npz'   # (main cache, else dem3dep.py's)
        if p.exists(): _t3[k] = np.fromfile(p, np.float32).reshape(T_H, T_W)
        elif q.exists(): h = np.load(q)['h']; _t3[k] = np.where(h == -32768, np.nan, h.astype(np.float32) / 100)
        else: _t3[k] = None
    return _t3[k]


def sample3(x, z):
    """raw 3DEP, bilinear (NaN where any corner is NaN or no tile), at game points"""
    from scipy import ndimage
    la, lo = to_latlon(x, z); out = np.full(x.shape, np.nan, np.float32)
    ka = np.floor(la / DLAT).astype(np.int64); kb = np.floor(lo / DLON).astype(np.int64); key = ka * 100000 + kb
    for kk in np.unique(key):
        m = key == kk; k = (int(kk // 100000), int(kk - (kk // 100000) * 100000))
        if k[1] >= 50000: k = (k[0] + 1, k[1] - 100000)
        a = tile3(k)
        if a is None: continue
        py = (k[0] * DLAT + DLAT - la[m]) / DLAT * T_H - 0.5; px = (lo[m] - k[1] * DLON) / DLON * T_W - 0.5
        out[m] = ndimage.map_coordinates(a, [py, px], order=1, mode='nearest', cval=np.nan)
    return out


def bilinear(h, g, x, z):
    c = (x - g['x0']) / g['res'] - 0.5; r = (z - g['z0']) / g['res'] - 0.5; c0 = np.floor(c).astype(int); r0 = np.floor(r).astype(int)
    fc, fr = c - c0, r - r0; c0 = np.clip(c0, 0, h.shape[1] - 2); r0 = np.clip(r0, 0, h.shape[0] - 2)
    return h[r0, c0] * (1 - fc) * (1 - fr) + h[r0, c0 + 1] * fc * (1 - fr) + h[r0 + 1, c0] * (1 - fc) * fr + h[r0 + 1, c0 + 1] * fc * fr


def cellmean(fn, X, Z):
    off = (np.arange(3) + 0.5) / 3 * SP - SP / 2; acc = np.zeros(X.shape); cnt = np.zeros(X.shape)
    for ox in off:
        for oz in off:
            v = fn(X + ox, Z + oz); ok = np.isfinite(v); acc[ok] += v[ok]; cnt[ok] += 1
    return np.where(cnt > 4.5, acc / np.maximum(cnt, 1), np.nan)


def q16(a):
    return np.where(np.isfinite(a), np.clip(np.round(a * 100), -32767, 32767), NODATA).astype(np.int16)


def main():
    import shapely
    t0 = time.time(); OUTD.mkdir(parents=True, exist_ok=True)
    land = city.scope(False); shapely.prepare(land); bb = land.bounds
    G = game_ground(); print(f'G {G.shape} {time.time() - t0:.0f}s', flush=True)
    N = np.full((NF, NF), NODATA, np.int16); T = np.full((NF, NF), NODATA, np.int16); LAND = np.zeros((NF, NF), np.uint8)
    BS = 400
    for J0 in range(0, NF, BS):
        for I0 in range(0, NF, BS):
            I1, J1 = min(I0 + BS, NF), min(J0 + BS, NF)
            xs = X0 + np.arange(I0, I1) * SP; zs = Z0 + np.arange(J0, J1) * SP
            if xs[-1] < bb[0] - 10 or xs[0] > bb[2] + 10 or zs[-1] < bb[1] - 10 or zs[0] > bb[3] + 10: continue
            box = shapely.box(xs[0] - SP, zs[0] - SP, xs[-1] + SP, zs[-1] + SP)
            if not land.intersects(box): continue
            X, Z = np.meshgrid(xs, zs)
            L = shapely.contains_xy(land, X, Z) if not land.contains(box) else np.ones(X.shape, bool)
            LAND[J0:J1, I0:I1] = L
            h, g = city.dem((xs[0] - 5, zs[0] - 5, xs[-1] + 5, zs[-1] + 5))
            N[J0:J1, I0:I1] = q16(cellmean(lambda x, z: bilinear(h, g, x, z), X, Z))
            T[J0:J1, I0:I1] = q16(cellmean(sample3, X, Z))
        print(f'  rows {J0}/{NF} {time.time() - t0:.0f}s', flush=True)
    np.savez_compressed(OUTD / 'grids.npz', G=q16(G), N=N, T=T, land=LAND, x0=X0, z0=Z0, sp=SP, n=NF)
    ar = SP * SP; inl = LAND > 0
    rep = dict(note='ground/grids.npz: G (game, origin/main blobs), N (NOAA cell mean), T (raw 3DEP cell mean) on the game fine grid; int16 cm',
               sp_m=SP, n=NF, game_ground=dict(ref=REF, blobs=blob_ids()), land_km2_in_hi=round(float(inl.sum()) * ar / 1e6, 2), land_km2_scope=round(land.area / 1e6, 2),
               N_nodata_land_km2=round(float((inl & (N == NODATA)).sum()) * ar / 1e6, 3), T_nodata_land_km2=round(float((inl & (T == NODATA)).sum()) * ar / 1e6, 3),
               seconds=round(time.time() - t0))
    json.dump(rep, open(OUTD / 'grids_report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))


def out():
    import shapely
    t0 = time.time(); D = OUTD / 'out'; D.mkdir(parents=True, exist_ok=True)
    EDGE = 200.0
    land = city.scope(False); core = shapely.box(X0 + EDGE, Z0 + EDGE, X0 + SIZE - EDGE, Z0 + SIZE - EDGE)
    reg = land.difference(core); shapely.prepare(reg); bb = land.bounds
    I0 = math.floor((bb[0] - X0) / SP) - 2; J0 = math.floor((bb[1] - Z0) / SP) - 2
    nx = math.ceil((bb[2] - X0) / SP) + 3 - I0; nz = math.ceil((bb[3] - Z0) / SP) + 3 - J0
    gx0, gz0 = X0 + I0 * SP, Z0 + J0 * SP
    N = np.full((nz, nx), NODATA, np.int16); T = np.full((nz, nx), NODATA, np.int16); LAND = np.zeros((nz, nx), np.uint8)
    BS = 400
    for j0 in range(0, nz, BS):
        for i0 in range(0, nx, BS):
            i1, j1 = min(i0 + BS, nx), min(j0 + BS, nz)
            xs = gx0 + np.arange(i0, i1) * SP; zs = gz0 + np.arange(j0, j1) * SP
            box = shapely.box(xs[0] - SP, zs[0] - SP, xs[-1] + SP, zs[-1] + SP)
            if not reg.intersects(box): continue
            X, Z = np.meshgrid(xs, zs)
            L = shapely.contains_xy(reg, X, Z)
            if not L.any(): continue
            LAND[j0:j1, i0:i1] = L
            h, g = city.dem((xs[0] - 5, zs[0] - 5, xs[-1] + 5, zs[-1] + 5))
            # (cell means where needed: the land cells and a 5-cell ring for the rims)
            from scipy import ndimage
            need = ndimage.binary_dilation(L, iterations=5); jj, ii = np.nonzero(need)
            n_ = np.full(X.shape, np.nan); t_ = np.full(X.shape, np.nan)
            n_[jj, ii] = cellmean(lambda x, z: bilinear(h, g, x, z), X[jj, ii], Z[jj, ii]); t_[jj, ii] = cellmean(sample3, X[jj, ii], Z[jj, ii])
            N[j0:j1, i0:i1] = q16(n_); T[j0:j1, i0:i1] = q16(t_)
        print(f'  rows {j0}/{nz} {time.time() - t0:.0f}s', flush=True)
    np.savez_compressed(D / 'grids.npz', G=T, N=N, T=T, land=LAND, x0=gx0, z0=gz0, sp=SP, n=max(nx, nz), nx=nx, nz=nz, G_is_T=1)
    ar = SP * SP; inl = LAND > 0
    rep = dict(note='ground/out/grids.npz: N (NOAA cell mean), T (raw 3DEP cell mean; also stored as G: no game ground is compared here) on the hi lattice, '
                    'land outside the hi core (hi - 200 m)', sp_m=SP, nx=nx, nz=nz, x0=gx0, z0=gz0, land_km2=round(float(inl.sum()) * ar / 1e6, 2),
               N_nodata_land_km2=round(float((inl & (N == NODATA)).sum()) * ar / 1e6, 3), T_nodata_land_km2=round(float((inl & (T == NODATA)).sum()) * ar / 1e6, 3),
               seconds=round(time.time() - t0))
    json.dump(rep, open(D / 'grids_report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))


if __name__ == '__main__':
    out() if sys.argv[1:] == ['out'] else main()
