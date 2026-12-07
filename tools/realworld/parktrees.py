#!/usr/bin/env python3
"""A city's park trees traced from the aerial photo (#552): where in its parks, lawns, cemeteries, golf courses and woods
the trees really stand, written into cover.png's density (realworld.js forest), which the trees are planted by
(Flora.forestAt) and the far canopy is baked from (canopy.py). Dense woods where the photo shows woods (the Ramble, the
North Woods, Prospect Park's edges), lines of trees along paths and park edges, open lawns, ballfields and water open.

Usage:  python3 tools/realworld/parktrees.py nyc        (then: python3 tools/realworld/canopy.py nyc)
        python3 tools/realworld/parktrees.py canyon     (conifer woodland on the rims: apply_conifer, #565)
        bake.py's osm stage runs it too, for a place with parkTrees=True.
Needs:  numpy, scipy, Pillow; the cached OSM and buildings (bake.py, city.py), USGS The National Map's imagery tiles
        (NAIP, public domain) at zoom 16 (~1.8 m a pixel here) over the vegetated pixels only, kept in the cache.
Built locally and committed, never on deploy. Deterministic: the same inputs give the same bytes.

Why not the mapped classes: OSM gives a park one value (28 / 255, ~0.1: a handful of trees in Central Park) and maps
few of its woods. Inside New York City (a place with landCover=True) the city's LiDAR land cover replaces the photo
(landcover.py, #574): the photo reads a lawn with big scattered trees as woods (two thirds of Central Park). The photo
stays for New Jersey's parks (the Palisades, Liberty State Park), outside the land cover.

How: a photo pixel is a tree when it is green (excess green) and either rough (a crown's leaves and shadows: lawns are
smooth) or dark (the shade inside a stand). A cover pixel's (6.8 m) density is the share of its photo pixels that are
trees, 17 levels as rgb_forest's. Only pixels the cover already grows on change (0, paved, stays 0: the terrain
shader's paving, roads.js cityGround, read only 0 / not 0); mapped woods keep at least WOOD_MIN.
"""
import os, sys, math
import numpy as np
from PIL import Image
from scipy import ndimage
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake

ZOOM = 16        # the tile cache's finest here (17 is missing over NYC)
BLK = 16         # tiles a block side, classified at once (with a tile of margin round it)
SUB = 4          # photo samples a cover pixel side
WOOD_MIN = 0.5   # mapped woods (255) keep at least this density (a hillside's shade, a gap in the crowns)


def classify(a):
    """trees in an RGB photo (uint8 HxWx3) -> bool HxW"""
    a = a.astype(np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    s = r + g + b + 1; lum = s / 3; exg = (2 * g - r - b) / s
    m = ndimage.uniform_filter(lum, 5); sd = np.sqrt(np.maximum(ndimage.uniform_filter(lum * lum, 5) - m * m, 0))
    veg = ndimage.uniform_filter(exg, 3) > 0.07
    return ndimage.binary_opening(veg & ((sd > 5.5) | (lum < 50)), iterations=1)


def classify_dark(a):
    """conifer woodland (the Grand Canyon's rims: pinyon-juniper, ponderosa pine) in an RGB photo (uint8 HxWx3) -> bool
    HxW. Its crowns are dark grey-green dots on brighter soil, hardly green at all (excess green ~0.03-0.07, under
    classify's 0.07 for a city's broadleaf parks): a pixel is a tree when it is well darker than the ground round it
    (~30 m) and not blue (the shade of a cliff), where that ground is lit (not inside a cliff's shadow)."""
    a = a.astype(np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    s = r + g + b + 1; lum = s / 3; exg = ndimage.uniform_filter((2 * g - r - b) / s, 3)
    m = ndimage.uniform_filter(lum, 15)
    return (lum < 0.8 * m) & (exg > -0.02) & (m > 45)


def apply(L, cover, cache, log=print, H=None):
    """cover: the mapped land cover (bake.bake_cover: uint8 N x N) -> the same with its vegetated pixels' density traced"""
    if L.get('parkTrees') == 'conifer': return apply_conifer(L, cover, cache, H, log)
    C = np.array(cover, np.uint8); N = C.shape[0]; x0, z0, S = L['hi']
    j, i = np.nonzero(C > 1)
    # each vegetated pixel's SUB x SUB photo samples, in the zoom's global pixels
    t = (np.arange(SUB) + 0.5) / SUB
    X = x0 + (i[:, None, None] + t[None, None, :]) / N * S + 0 * t[None, :, None]
    Z = z0 + (j[:, None, None] + t[None, :, None]) / N * S + 0 * t[None, None, :]
    px, py = bake.merc_px(*bake.to_latlon(L, X, Z), ZOOM)
    tx, ty = (px // 256).astype(np.int64), (py // 256).astype(np.int64)
    need = set(zip(tx.ravel().tolist(), ty.ravel().tolist()))
    log(f'  park trees: {len(i)} pixels, {len(need)} tiles at z{ZOOM}', flush=True)
    path = lambda x, y: os.path.join(cache, 'naip', str(ZOOM), f'{x}_{y}.jpg')
    with ThreadPoolExecutor(8) as ex: list(ex.map(lambda k: bake.fetch(bake.naip_url(ZOOM, *k), path(*k), tries=10), sorted(need)))
    tree = np.zeros(px.shape, bool)
    bx, by = tx[:, 0, 0] // BLK, ty[:, 0, 0] // BLK  # (a pixel's block by its first sample: the margin covers the rest)
    for bk in sorted(set(zip(bx.tolist(), by.tolist()))):
        sel = np.nonzero((bx == bk[0]) & (by == bk[1]))[0]
        ox, oy = bk[0] * BLK - 1, bk[1] * BLK - 1; n = BLK + 2
        img = np.zeros((n * 256, n * 256, 3), np.uint8)
        for a in range(n):
            for b in range(n):
                if (ox + a, oy + b) in need: img[b * 256:(b + 1) * 256, a * 256:(a + 1) * 256] = np.asarray(Image.open(path(ox + a, oy + b)).convert('RGB'))
        T = classify(img)
        qx = np.clip(np.floor(px[sel] - ox * 256).astype(np.int64), 0, n * 256 - 1); qy = np.clip(np.floor(py[sel] - oy * 256).astype(np.int64), 0, n * 256 - 1)
        tree[sel] = T[qy, qx]
    f = tree.reshape(len(i), -1).mean(1)
    f = np.where(C[j, i] == 255, np.maximum(f, WOOD_MIN), f)
    if L.get('landCover'):  # (inside the city: its LiDAR land cover's canopy share instead, landcover.py, #574)
        import landcover
        lc, inside = landcover.canopy(L, cache, i, j, N, log)
        if os.environ.get('SKY_LC_DUMP'): np.savez_compressed(os.environ['SKY_LC_DUMP'], i=i, j=j, naip=f, lc=lc, inside=inside)
        f = np.where(inside, lc, f)
        C[j, i] = landcover.code(f, inside)
    else: C[j, i] = np.clip(1 + np.round(f * 16) / 16 * 254 + 0.5, 1, 255).astype(np.uint8)  # (17 levels, as rgb_forest; 1: grows nothing, not paved)
    log(f'  park trees: mean density {f.mean():.3f} (was {(np.asarray(cover)[j, i].astype(np.float32) - 1).mean() / 254:.3f})', flush=True)
    return Image.fromarray(C)


CON_ABOVE = 1950   # m: the rim plateaus (the South Rim ~2,000-2,100 m, Tusayan, the North Rim ~2,400 m), not the canyon
CON_SLOPE = 0.45   # rise per metre: gentle ground only (a lit ledge in the walls is dark next to bright rock too)
CON_GAIN = 2.0     # crown pixels -> density: the rim forest near the canyon jump keeps about what the colour gave it (~0.4)


def apply_conifer(L, cover, cache, H, log=print):
    """A place of conifer woodland (bake.LOCS parkTrees='conifer', the Grand Canyon, #565): every vegetated pixel on the
    rim plateaus gets the density of the crowns classify_dark finds in it, kept at least what the colour-only forest
    (bake.rgb_forest) gave it. Done a block of tiles at a time (the whole square, not a city's parks)."""
    C = np.array(cover, np.uint8); N = C.shape[0]; x0, z0, S = L['hi']
    if H is None: H = bake.read_heights(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'real', L['id'], 'hi.bin.gz'), L['hiN'])  # (bake.py's imagery stage without its heights stage)
    n = H.shape[0]; sp = L['hi'][2] / (n - 1)
    gz, gx = np.gradient(H, sp); slope = np.hypot(gx, gz)
    jj, ii = np.mgrid[0:N, 0:N]; hj = np.clip(((jj + 0.5) / N * (n - 1)).round().astype(np.int64), 0, n - 1); hi_ = np.clip(((ii + 0.5) / N * (n - 1)).round().astype(np.int64), 0, n - 1)
    ok = (C > 0) & (H[hj, hi_] > CON_ABOVE)  # (1: grows, no forest mapped; 0: paved, stays) & (slope[hj, hi_] < CON_SLOPE)
    j, i = np.nonzero(ok); del jj, ii, hj, hi_
    cx, cy = bake.merc_px(*bake.to_latlon(L, x0 + (i + 0.5) / N * S, z0 + (j + 0.5) / N * S), ZOOM)
    bx, by = (cx // 256).astype(np.int64) // BLK, (cy // 256).astype(np.int64) // BLK
    blocks = sorted(set(zip(bx.tolist(), by.tolist())))
    log(f'  conifer trees: {len(i)} pixels, {len(blocks)} blocks of {BLK} x {BLK} tiles at z{ZOOM}', flush=True)
    path = lambda x, y: os.path.join(cache, 'naip', str(ZOOM), f'{x}_{y}.jpg')
    t = (np.arange(SUB) + 0.5) / SUB; f = np.zeros(len(i), np.float32)
    for k, bk in enumerate(blocks):
        sel = np.nonzero((bx == bk[0]) & (by == bk[1]))[0]
        X = x0 + (i[sel, None, None] + t[None, None, :]) / N * S + 0 * t[None, :, None]
        Z = z0 + (j[sel, None, None] + t[None, :, None]) / N * S + 0 * t[None, None, :]
        px, py = bake.merc_px(*bake.to_latlon(L, X, Z), ZOOM)
        ox, oy = bk[0] * BLK - 1, bk[1] * BLK - 1; m = BLK + 2
        need = sorted(set(zip((px // 256).astype(np.int64).ravel().tolist(), (py // 256).astype(np.int64).ravel().tolist())))
        with ThreadPoolExecutor(8) as ex: list(ex.map(lambda q: bake.fetch(bake.naip_url(ZOOM, *q), path(*q), tries=10), need))
        img = np.zeros((m * 256, m * 256, 3), np.uint8)
        for (a, b) in need:
            if 0 <= a - ox < m and 0 <= b - oy < m: img[(b - oy) * 256:(b - oy + 1) * 256, (a - ox) * 256:(a - ox + 1) * 256] = np.asarray(Image.open(path(a, b)).convert('RGB'))
        T = classify_dark(img)
        qx = np.clip(np.floor(px - ox * 256).astype(np.int64), 0, m * 256 - 1); qy = np.clip(np.floor(py - oy * 256).astype(np.int64), 0, m * 256 - 1)
        f[sel] = T[qy, qx].reshape(len(sel), -1).mean(1)
        if k % 20 == 0: log(f'    block {k + 1}/{len(blocks)}', flush=True)
    old = (C[j, i].astype(np.float32) - 1) / 254
    F = np.zeros((N, N), np.float32); F[j, i] = f; F = ndimage.gaussian_filter(F, 1.0)  # (~10 m: single crowns' noise out, a smaller PNG)
    d = np.maximum(old, np.clip(F[j, i] * CON_GAIN, 0, 1))
    C[j, i] = np.clip(1 + np.round(d * 16) / 16 * 254 + 0.5, 1, 255).astype(np.uint8)
    log(f'  conifer trees: mean density {d.mean():.3f} (was {old.mean():.3f})', flush=True)
    return Image.fromarray(C)


def main():
    import city
    loc = sys.argv[1] if len(sys.argv) > 1 else 'nyc'
    L = dict(bake.LOCS[loc], id=loc); cache = os.path.expanduser(f'~/.cache/skywright-real/{loc}')
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'real', loc)
    if L.get('parkTrees') == 'conifer':  # (on the committed cover, the colour-only forest bake.py wrote with the imagery: idempotent)
        H = bake.read_heights(os.path.join(out, 'hi.bin.gz'), L['hiN'])
        cover = apply(L, Image.open(os.path.join(out, 'cover.png')), cache, H=H)
        cover.save(os.path.join(out, 'cover.png'), optimize=True); print('  cover.png', os.path.getsize(os.path.join(out, 'cover.png'))); return
    L['_osm_json'] = os.path.join(out, 'osm.json')
    # (the mapped cover again, as bake.py's osm stage makes it: cached OSM and buildings, ~2 min)
    osm = bake.bake_osm(L, cache)
    cb = city.load_buildings(L, cache)
    osm['blds'] = [[0, 0, 0, 0, 0, 0, b['ring']] for b in cb['blds'] if not b['part']]
    cover = apply(L, bake.bake_cover(L, osm, L.get('coverN', L['hiImg'])), cache)
    cover.save(os.path.join(out, 'cover.png'), optimize=True)
    print('  cover.png', os.path.getsize(os.path.join(out, 'cover.png')))


if __name__ == '__main__':
    main()
