#!/usr/bin/env python3
"""Checked ground (stage 1): NOAA 2017 bare earth with the disagreement clusters' verdicts applied, citywide, readable by bbox.

    import sys; sys.path.insert(0, 'tools/proto/city'); import ground_checked as GC
    h, src, flags, g = GC.checked((x0, z0, x1, z1))   # h float32 m NAVD88 (NaN = none), src uint8 (SRC), flags uint8 (FLAGS)
                                                       # g = {'x0', 'z0', 'res'}: the city.dem grid (1.25 m), same snapping

Grid: city.dem's global 1.25 m grid in 2 km tiles (ground/checked/t_<i>_<j>.npz: h int16 cm, -32768 none; s uint8 = src | flags).
Inputs: city.dem (NOAA 2017, 4 ft overview, bilinear), ground/clusters.json + labels.npz (ground_diff.py), the city layers and
building footprints for the masks, the raw 3DEP tiles (ground_grids.sample3) for the fallback.

Source per cell (src):
  1 noaa                     the NOAA DEM as fetched
  2 filled-under-structure   a cluster classed "NOAA kept a deck/structure as ground": masked, then filled
  3 filled-building          a cluster classed "NOAA kept a building/podium as ground" or "NOAA pit inside a building
                             footprint": masked, then filled
  4 fallback-3dep            raw 3DEP + a harmonic correction that meets NOAA at the rim: NOAA no-data on land where 3DEP has
                             data, and clusters where only 3DEP sees an open rail cut
  5 filled-gap               NOAA no-data on land with no 3DEP (outside the hi square): harmonic fill from the rim (<= GAP_MAX)
  0 no-data                  outside the land scope with no NOAA value, or a land gap too large to fill
Flags (bits): 8 review (inside an 'unknown' cluster), 16 construction (a 'construction' cluster: NOAA shows the 2017 state),
  32 outside the game's hi square (compared with RAW 3DEP there, not with the game: the clusters of ground/out/, ground_diff.py
  GROUND_GRID=out; masks and flags come from both grids).

Masks (1.25 m pixels):
  deck      the cluster's 4.56 m cells (pixel -> nearest fine node), the mapped deck polygons (planimetric transportation and
            railroad structures, +1 m) that meet the cluster's cells + 10 m, dilated 2 px (2.5 m: the overview's blur)
  building  the footprints (+1.5 m) of the cluster's buildings (covering >= 5% of it), plus its cells within 5 m of them, + 1 px
  fallback  the cluster's cells, dilated 2 px
Fill (never from a deck's top): Laplace's equation on the mask's pixels (5-point, exact sparse solve), with the rim (the
  4-neighbours outside the mask) as boundary values:
  deck      Dirichlet only on the "low rim": rim pixels more than 2.5 m below the mask's deck level (its 75th percentile of
            NOAA), when they are >= 5% of the rim; else rim pixels within 1.5 m of the lowest rim pixel within 25 m. The
            others are zero-flux (Neumann). So a deck over a cut is filled from the cut floor beyond its ends (extruded under
            it, walls at the mask edge), not from the street on the abutments; a deck over level ground is filled from the
            ground all round. The result is capped at NOAA (min): the ground under a deck is never above it.
  building  Dirichlet on the whole rim (the grade round the footprint)
  fallback  T3 + L, L harmonic with L = N - T3 on the rim
  gap       harmonic from the rim (T3 fallback first where 3DEP has data)
Run: <venv python> -I ground_checked.py build    then: report / at x,z
"""
import functools, json, math, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import city  # noqa: E402

OUTD = city.ROOT / 'ground'; TD = OUTD / 'checked'
SRC = {0: 'no-data', 1: 'noaa', 2: 'filled-under-structure', 3: 'filled-building', 4: 'fallback-3dep', 5: 'filled-gap'}
FLAGS = {8: 'review', 16: 'construction', 32: 'outside-hi'}
RES = city.DRES; NT = int(city.DT / RES)
LOW_R, LOW_TOL, LOW_DROP = 25.0, 1.5, 2.5
GAP_MAX = 20000.0   # m2: larger land gaps without 3DEP stay no-data


# ---------------- reader ----------------
@functools.lru_cache(maxsize=16)
def _tile(i, j):
    p = TD / f't_{i}_{j}.npz'
    if not p.exists(): return None
    d = np.load(p); return d['h'], d['s']


def checked(bbox):
    """the checked ground over bbox: (h [nz, nx] float32 m, src uint8, flags uint8, georef) on city.dem's grid"""
    x0, z0, x1, z1 = bbox
    i0, j0 = math.floor(x0 / RES), math.floor(z0 / RES); i1, j1 = math.ceil(x1 / RES), math.ceil(z1 / RES)
    h = np.full((j1 - j0, i1 - i0), np.nan, np.float32); s = np.zeros((j1 - j0, i1 - i0), np.uint8)
    for ti, tj in city._tiles(bbox, city.DT):
        t = _tile(ti, tj)
        if t is None: continue
        gi0, gj0 = ti * NT, tj * NT
        si0, sj0 = max(i0, gi0), max(j0, gj0); si1, sj1 = min(i1, gi0 + NT), min(j1, gj0 + NT)
        if si0 >= si1 or sj0 >= sj1: continue
        a = t[0][sj0 - gj0:sj1 - gj0, si0 - gi0:si1 - gi0]
        h[sj0 - j0:sj1 - j0, si0 - i0:si1 - i0] = np.where(a == -32768, np.nan, a.astype(np.float32) / 100)
        s[sj0 - j0:sj1 - j0, si0 - i0:si1 - i0] = t[1][sj0 - gj0:sj1 - gj0, si0 - gi0:si1 - gi0]
    return h, s & 7, s & ~np.uint8(7), {'x0': i0 * RES, 'z0': j0 * RES, 'res': RES}


def checked_at(x, z):
    """bilinear h at game points, and the src of the nearest pixel"""
    x = np.asarray(x, float); z = np.asarray(z, float)
    h, s, f, g = checked((x.min() - 3, z.min() - 3, x.max() + 3, z.max() + 3))
    c = (x - g['x0']) / RES - 0.5; r = (z - g['z0']) / RES - 0.5; c0 = np.floor(c).astype(int); r0 = np.floor(r).astype(int)
    fc, fr = c - c0, r - r0
    v = h[r0, c0] * (1 - fc) * (1 - fr) + h[r0, c0 + 1] * fc * (1 - fr) + h[r0 + 1, c0] * (1 - fc) * fr + h[r0 + 1, c0 + 1] * fc * fr
    return v, s[np.round(r).astype(int), np.round(c).astype(int)]


# ---------------- harmonic fill ----------------
def laplace_fill(h, mask, dirich):
    """solve Laplace on mask pixels; 4-neighbours outside the mask are Dirichlet where dirich (values from h) and zero-flux
    otherwise. A mask component with no Dirichlet neighbour falls back to all its finite rim. Returns the filled copy."""
    from scipy import sparse, ndimage
    from scipy.sparse.linalg import spsolve
    out = h.copy(); lab, n = ndimage.label(mask)
    for k, sl in enumerate(ndimage.find_objects(lab), 1):
        sl = tuple(slice(max(s.start - 1, 0), s.stop + 1) for s in sl)
        m = lab[sl] == k; hh = h[sl]; dd = dirich[sl] & ~m & np.isfinite(hh)
        rim = ndimage.binary_dilation(m) & ~m & np.isfinite(hh)
        if not (dd & rim).any(): dd = rim
        if not dd.any(): continue
        idx = -np.ones(m.shape, np.int64); jj, ii = np.nonzero(m); idx[jj, ii] = np.arange(len(jj)); N = len(jj)
        rows, cols, vals = [], [], []; b = np.zeros(N); diag = np.zeros(N)
        for dj, di in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            j2, i2 = jj + dj, ii + di; ok = (j2 >= 0) & (j2 < m.shape[0]) & (i2 >= 0) & (i2 < m.shape[1])
            j2c, i2c = np.clip(j2, 0, m.shape[0] - 1), np.clip(i2, 0, m.shape[1] - 1)
            inm = ok & m[j2c, i2c]; isd = ok & ~m[j2c, i2c] & dd[j2c, i2c]
            q = np.flatnonzero(inm); rows.append(q); cols.append(idx[j2c[q], i2c[q]]); vals.append(-np.ones(len(q)))
            diag[inm | isd] += 1; b[isd] += hh[j2c[isd], i2c[isd]]
        free = diag == 0; diag[free] = 1   # (an isolated pixel with only Neumann neighbours: pinned below)
        A = sparse.csr_matrix((np.concatenate(vals + [diag]), (np.concatenate(rows + [np.arange(N)]), np.concatenate(cols + [np.arange(N)]))), shape=(N, N))
        # zero-flux islands (no path to a Dirichlet pixel) make A singular: tie each such pixel weakly to the Dirichlet mean
        reach = ndimage.binary_propagation(ndimage.binary_dilation(dd) & m, mask=m)
        far = ~reach[jj, ii]
        if far.any():
            A = A + sparse.diags(far.astype(float) * 1e-3); b[far] += 1e-3 * float(hh[dd].mean())
        v = spsolve(A.tocsc(), b)
        o = out[sl]; o[jj, ii] = v
    return out


def low_rim(h, mask, res=RES):
    """Dirichlet pixels for a deck mask: rim pixels within LOW_TOL of the lowest rim pixel within LOW_R"""
    from scipy import ndimage
    rim = ndimage.binary_dilation(mask) & ~mask & np.isfinite(h)
    r = int(round(LOW_R / res)); big = np.where(rim, h, np.inf)
    lo = ndimage.minimum_filter(big, footprint=_disk(r), mode='nearest')
    return rim & (h <= lo + LOW_TOL)


def deck_rim(h, mask):
    """Dirichlet pixels for a deck mask: the low rim - rim pixels more than LOW_DROP below the mask's deck level (its 75th
    percentile of NOAA) - when it is >= 5% of the rim (a deck over a cut or road: the ground under continues from there);
    otherwise the local low rim (low_rim)"""
    from scipy import ndimage
    rim = ndimage.binary_dilation(mask) & ~mask & np.isfinite(h); hv = h[mask & np.isfinite(h)]
    if rim.sum() >= 4 and len(hv):
        lo = rim & (h < np.percentile(hv, 75) - LOW_DROP)
        if lo.sum() >= max(4, 0.05 * rim.sum()): return lo
    return low_rim(h, mask)


@functools.lru_cache(8)
def _disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]; return x * x + y * y <= r * r


# ---------------- build ----------------
GRIDS = [OUTD, OUTD / 'out']   # the hi pass (NOAA vs the game) and the outside pass (NOAA vs raw 3DEP; ground_diff GROUND_GRID=out)


def _labels(D=OUTD):
    d = np.load(D / 'labels.npz'); return d['j'].astype(np.int64), d['i'].astype(np.int64), d['lab']


def _fine_georef(D=OUTD):
    d = np.load(D / 'grids.npz'); return float(d['x0']), float(d['z0']), float(d['sp']), int(d['n'])


def _grids():
    return [D for D in GRIDS if (D / 'clusters.json').exists() and (D / 'labels.npz').exists()]


def cluster_masks():
    """per masked cluster, both grids: (kind, window bbox, pixel mask on the 1.25 m grid window, georef)"""
    out = []
    for D in _grids(): out += _cluster_masks(D)
    return out


def _cluster_masks(D):
    import shapely
    from scipy import ndimage
    sys.path.insert(0, str(HERE)); import ground_diff as GD
    C = json.load(open(D / 'clusters.json'))['recs']; x0, z0, sp, n = _fine_georef(D); J, I, LAB = _labels(D)
    order = np.argsort(LAB, kind='stable'); Ls = LAB[order]; st = np.searchsorted(Ls, np.arange(Ls.max() + 2))
    want = [r for r in C if r['cls'] in ('noaa_deck', 'noaa_bldg', 'noaa_pit') or (r['cls'] == 'cut' and r['right'] == 'fallback-3dep')]
    out = []
    for r in want:
        k = r['id']; sel = order[st[k]:st[k + 1]]; cx = x0 + I[sel] * sp; cz = z0 + J[sel] * sp
        pad = 30.0 if r['cls'] == 'noaa_deck' else 20.0
        bb = (cx.min() - pad, cz.min() - pad, cx.max() + pad, cz.max() + pad)
        i0, j0 = math.floor(bb[0] / RES), math.floor(bb[1] / RES); i1, j1 = math.ceil(bb[2] / RES), math.ceil(bb[3] / RES)
        px = (np.arange(i0, i1) + 0.5) * RES; pz = (np.arange(j0, j1) + 0.5) * RES; PX, PZ = np.meshgrid(px, pz)
        # pixel -> nearest fine node: in the cluster?
        ni = np.round((PX - x0) / sp).astype(np.int64); nj = np.round((PZ - z0) / sp).astype(np.int64)
        cell = np.zeros(PX.shape, bool); key = set((J[sel] * 100000 + I[sel]).tolist())
        kk = nj * 100000 + ni; cell = np.isin(kk, np.fromiter(key, np.int64))
        if r['cls'] == 'noaa_deck':
            cg = shapely.MultiPoint(np.c_[cx, cz]).buffer(10.0)
            polys = [g.buffer(1.0) for g, _ in city.shapes('transport_struct', bb) + city.shapes('railroad_struct', bb) if g.geom_type in ('Polygon', 'MultiPolygon')]
            polys = [p for p in polys if p.intersects(cg)]
            m = cell.copy()
            if polys:
                u = GD._union(polys).intersection(cg.buffer(20.0)); shapely.prepare(u); m |= shapely.contains_xy(u, PX, PZ)
            m = ndimage.binary_dilation(m, iterations=2); kind = 'deck'
        elif r['cls'] in ('noaa_bldg', 'noaa_pit'):
            ids = {b['objectid'] for b in r['buildings'] if (b['share_of_cluster'] or 0) >= 0.05}
            fps = [g.buffer(1.5) for g, p in GD.buildings(bb) if p['objectid'] in ids]
            m = np.zeros(PX.shape, bool)
            if fps:
                u = GD._union(fps); shapely.prepare(u); m = shapely.contains_xy(u, PX, PZ)
                near = shapely.contains_xy(u.buffer(5.0), PX, PZ); m |= cell & near
            else: m = cell.copy()
            m = ndimage.binary_dilation(m, iterations=1); kind = 'building'
        else:
            m = ndimage.binary_dilation(cell, iterations=2); kind = 'fallback'
        out.append(dict(id=k, grid=D.name, kind=kind, i0=i0, j0=j0, mask=m))
    return out


def sample3_px(PX, PZ):
    sys.path.insert(0, str(HERE)); import ground_grids as GG
    return GG.sample3(PX.ravel(), PZ.ravel()).reshape(PX.shape)


def solve_masks(masks):
    """-> list of (i0, j0, mask, values, src) on the global pixel grid"""
    out = []; t0 = time.time()
    for q, M in enumerate(masks):
        m = M['mask']; i0, j0 = M['i0'], M['j0']; mj, mi = m.shape
        h, g = city.dem((i0 * RES, j0 * RES, (i0 + mi) * RES - 1e-6, (j0 + mj) * RES - 1e-6))
        h = h[:mj, :mi]
        if M['kind'] == 'deck':
            v = np.fmin(laplace_fill(h, m, deck_rim(h, m)), h); src = 2   # (never above NOAA: the ground under a deck is lower)
        elif M['kind'] == 'building':
            v = laplace_fill(h, m, np.ones_like(m)); src = 3
        else:
            PX, PZ = np.meshgrid((np.arange(i0, i0 + mi) + 0.5) * RES, (np.arange(j0, j0 + mj) + 0.5) * RES); T3 = sample3_px(PX, PZ)
            Lr = np.where(np.isfinite(T3), h - T3, np.nan); Lf = laplace_fill(Lr, m & np.isfinite(T3), np.ones_like(m))
            v = np.where(m & np.isfinite(T3), T3 + Lf, h); src = 4
        out.append((i0, j0, m, v.astype(np.float32), src, M['id']))
        if (q + 1) % 200 == 0: print(f'  masks {q + 1}/{len(masks)} {time.time() - t0:.0f}s', flush=True)
    return out


def build():
    import shapely
    from scipy import ndimage
    t0 = time.time(); TD.mkdir(parents=True, exist_ok=True)
    masks = cluster_masks(); print(f'{len(masks)} masks {time.time() - t0:.0f}s', flush=True)
    solved = solve_masks(masks); print(f'solved {time.time() - t0:.0f}s', flush=True)
    land = city.scope(False); shapely.prepare(land)
    x0f, z0f, sp, n = _fine_georef(); hi = (x0f, z0f, x0f + (n - 1) * sp, z0f + (n - 1) * sp)
    # flag rasters from the review / construction clusters (pixel -> nearest fine node -> label -> class), per grid
    FL = []
    for D in _grids():
        J, I, LAB = _labels(D); cls_of = {r['id']: r['cls'] for r in json.load(open(D / 'clusters.json'))['recs']}
        flagv = np.zeros(LAB.max() + 1, np.uint8)
        for k, c in cls_of.items(): flagv[k] = 8 if c == 'unknown' else 16 if c == 'construction' else 0
        sel = flagv[LAB] > 0; fk = J[sel] * 100000 + I[sel]; fvals = flagv[LAB[sel]]; fo = np.argsort(fk)
        FL.append((_fine_georef(D), fk[fo], fvals[fo]))
    stats = dict(tiles=0, px_land=0, src={v: 0 for v in SRC.values()}, nodata_land_px_noaa=0)
    tiles = sorted(tuple(map(int, p.stem.split('_')[1:])) for p in (city.ROOT / 'dem').glob('t_*.npz'))
    MG = 64
    for q, (ti, tj) in enumerate(tiles):
        gi0, gj0 = ti * NT - MG, tj * NT - MG; W = NT + 2 * MG
        bb = (gi0 * RES, gj0 * RES, (gi0 + W) * RES - 1e-6, (gj0 + W) * RES - 1e-6)
        h, g = city.dem(bb); h = h[:W, :W]
        src = np.where(np.isfinite(h), 1, 0).astype(np.uint8)
        PX, PZ = np.meshgrid((np.arange(gi0, gi0 + W) + 0.5) * RES, (np.arange(gj0, gj0 + W) + 0.5) * RES)
        tb = shapely.box(*bb)
        L = shapely.contains_xy(land, PX, PZ) if not land.contains(tb) else np.ones(PX.shape, bool)
        if not land.intersects(tb): L[:] = False
        # 1) the cluster masks
        for i0, j0, m, v, s_, _ in solved:
            a0, b0 = i0 - gi0, j0 - gj0; mj, mi = m.shape
            if a0 >= W or b0 >= W or a0 + mi <= 0 or b0 + mj <= 0: continue
            ca0, cb0 = max(a0, 0), max(b0, 0); ca1, cb1 = min(a0 + mi, W), min(b0 + mj, W)
            mm = m[cb0 - b0:cb1 - b0, ca0 - a0:ca1 - a0]; vv = v[cb0 - b0:cb1 - b0, ca0 - a0:ca1 - a0]
            ok = mm & np.isfinite(vv)
            h[cb0:cb1, ca0:ca1][ok] = vv[ok]; src[cb0:cb1, ca0:ca1][ok] = s_
        # 2) NOAA no-data on land: 3DEP + harmonic correction, else harmonic (<= GAP_MAX), else no-data
        gap = L & ~np.isfinite(h)
        if gap.any():
            stats['nodata_land_px_noaa'] += int(gap[MG:-MG, MG:-MG].sum())
            T3 = np.full(h.shape, np.nan, np.float32); gj, gi = np.nonzero(ndimage.binary_dilation(gap, iterations=3))
            T3[gj, gi] = sample3_px(PX[gj, gi], PZ[gj, gi])
            fb = gap & np.isfinite(T3)
            if fb.any():
                Lr = np.where(np.isfinite(h) & np.isfinite(T3), h - T3, np.nan)
                Lf = laplace_fill(Lr, fb, np.ones_like(fb)); vv = T3 + Lf
                okf = fb & np.isfinite(vv); h[okf] = vv[okf]; src[okf] = 4
            gap2 = L & ~np.isfinite(h)
            if gap2.any():
                lab, nl = ndimage.label(gap2); sz = np.bincount(lab.ravel())[1:] * RES * RES
                small = np.isin(lab, np.flatnonzero(sz <= GAP_MAX) + 1)
                if small.any():
                    hf = laplace_fill(h, small, np.ones_like(small)); okf = small & np.isfinite(hf); h[okf] = hf[okf]; src[okf] = 5
        # 3) flags
        fl = np.zeros(h.shape, np.uint8)
        for (gx0, gz0, gsp, _), fk, fvals in FL:
            if not len(fk): continue
            ni = np.round((PX - gx0) / gsp).astype(np.int64); nj = np.round((PZ - gz0) / gsp).astype(np.int64)
            kk = nj * 100000 + ni; pos = np.clip(np.searchsorted(fk, kk), 0, len(fk) - 1); hit = (fk[pos] == kk) & (ni >= 0) & (nj >= 0)
            fl[hit] |= fvals[pos[hit]]
        outside = (PX < hi[0]) | (PX > hi[2]) | (PZ < hi[1]) | (PZ > hi[3]); fl[outside & L] |= 32
        c = (slice(MG, MG + NT), slice(MG, MG + NT)); hc, sc = h[c], src[c] | fl[c]
        hq = np.where(np.isfinite(hc), np.clip(np.round(hc * 100), -32767, 32767), -32768).astype(np.int16)
        buf = __import__('io').BytesIO(); np.savez_compressed(buf, h=hq, s=sc); tmp = TD / f'.t_{ti}_{tj}.tmp'; tmp.write_bytes(buf.getvalue()); tmp.replace(TD / f't_{ti}_{tj}.npz')
        Lc = L[c]; stats['tiles'] += 1; stats['px_land'] += int(Lc.sum())
        for v_, nm in SRC.items(): stats['src'][nm] += int(((src[c] == v_) & Lc).sum())
        if (q + 1) % 25 == 0: print(f'  tiles {q + 1}/{len(tiles)} {time.time() - t0:.0f}s', flush=True)
    a = RES * RES / 1e6
    rep = dict(note=__doc__.split('\n\n')[2] if len(__doc__.split('\n\n')) > 2 else '', tiles=stats['tiles'], land_km2=round(stats['px_land'] * a, 2),
               src_km2_on_land={k: round(v * a, 4) for k, v in stats['src'].items()}, noaa_nodata_land_km2=round(stats['nodata_land_px_noaa'] * a, 4),
               masks=dict(n=len(masks), by_kind={k: sum(1 for m in masks if m['kind'] == k) for k in ('deck', 'building', 'fallback')},
                          by_grid={D.name: sum(1 for m in masks if m['grid'] == D.name) for D in _grids()}),
               fill=dict(deck=f'Laplace, Dirichlet on the low rim (> {LOW_DROP} m below the mask p75 NOAA, if >= 5% of the rim; else within {LOW_TOL} m of the lowest rim pixel within {LOW_R} m), Neumann elsewhere; capped at NOAA',
                         building='Laplace, Dirichlet on the whole rim', fallback='raw 3DEP + harmonic (NOAA - 3DEP) from the rim', gap=f'harmonic from the rim, components <= {GAP_MAX:g} m2'),
               seconds=round(time.time() - t0))
    json.dump(rep, open(OUTD / 'checked_report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))


AREAB = Path('/private/tmp/claude-501/-Users-anielsud-Development/33556a70-facc-4dc3-b82c-95da23d9efe8/scratchpad/8a/ground8a.npz')
NAMED = {'block (-6160, -3209)': (-6160, -3209), 'junction (-5439, -3229)': (-5439, -3229), 'nothing wrong (-5912, -2109)': (-5912, -2109),
         'CVE approach (-5745, -2369)': (-5745, -2369)}


def areab():
    """the area B test's >2 m clusters (ring box x -6500..-4500, z -3500..-1500: |D - F_old| > 2, w > 0, 8-connected, >= 10
    cells; D the raw NOAA cell mean) recounted with the checked ground's cell mean in place of D; plus the named places"""
    from scipy import ndimage
    sys.path.insert(0, str(HERE)); import ground_grids as GG
    d = np.load(AREAB); X, Z, F, D, w = d['X'], d['Z'], d['F_old'].astype(np.float64), d['D'].astype(np.float64), d['w']
    XX, ZZ = np.meshgrid(X, Z); h, s, f, g = checked((X[0] - 10, Z[0] - 10, X[-1] + 10, Z[-1] + 10))
    Cm = GG.cellmean(lambda x, z: GG.bilinear(h, g, x, z), XX, ZZ)
    def clusters(A):
        m = (np.abs(np.nan_to_num(A)) > 2) & (w > 0); lab, n = ndimage.label(m, np.ones((3, 3))); sz = np.bincount(lab.ravel())[1:]
        keep = np.flatnonzero(sz >= 10) + 1; return lab, keep
    la, ka = clusters(D - F); lb, kb = clusters(Cm - F)
    sp = X[1] - X[0]; res = []
    Cmask = np.isin(lb, kb)
    for k in ka:
        m = la == k; jj, ii = np.nonzero(m)
        still = float(Cmask[m].mean()); cx, cz = float(X[ii].mean()), float(Z[jj].mean())
        v, sc = checked_at([cx], [cz])
        res.append(dict(x=round(cx), z=round(cz), area_m2=round(m.sum() * sp * sp), d_noaa=round(float(np.nanmean((D - F)[m])), 2), d_checked=round(float(np.nanmean((Cm - F)[m])), 2),
                        share_still_over_2m=round(still, 2), remains=still >= 0.5))
    named = {}
    C = json.load(open(OUTD / 'clusters.json'))['recs']
    for nm, (x, z) in NAMED.items():
        v, sc = checked_at([x], [z]); _, s1, f1, _ = checked((x - 1, z - 1, x + 1, z + 1))
        best = min((r for r in C if r['tier'] == 'cluster'), key=lambda r: (r['x'] - x) ** 2 + (r['z'] - z) ** 2)
        ii = int(np.argmin(np.abs(X - x))); jj = int(np.argmin(np.abs(Z - z)))
        named[nm] = dict(cluster=best['id'], cls=best['cls'], sub=best['sub'], noaa=round(float(city.dem_at([x], [z])[0]), 2), game=round(float(F[jj, ii]), 2),
                         checked=round(float(v[0]), 2), src=SRC[int(sc[0])], flags=[FLAGS[b] for b in FLAGS if int(f1.ravel()[0]) & b])
    out = dict(note=areab.__doc__, test_clusters=len(ka), remain=sum(r['remains'] for r in res), checked_clusters_any=len(kb), clusters=res, named=named)
    json.dump(out, open(OUTD / 'areab_report.json', 'w'), indent=1)
    print(json.dumps({k: v for k, v in out.items() if k != 'clusters'}, indent=1))
    for r in sorted(res, key=lambda r: -r['area_m2']): print(r)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'build'
    if cmd == 'build': build()
    elif cmd == 'areab': areab()
    elif cmd == 'at':
        x, z = map(float, sys.argv[2].split(',')); v, s = checked_at([x], [z]); print(float(v[0]), SRC[int(s[0])])
