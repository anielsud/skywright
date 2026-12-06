#!/usr/bin/env python3
"""A city's park trees traced from the aerial photo (#552): where in its parks, lawns, cemeteries, golf courses and woods
the trees really stand, written into cover.png's density (realworld.js forest), which the trees are planted by
(Flora.forestAt) and the far canopy is baked from (canopy.py). Dense woods where the photo shows woods (the Ramble, the
North Woods, Prospect Park's edges), lines of trees along paths and park edges, open lawns, ballfields and water open.

Usage:  python3 tools/realworld/parktrees.py nyc        (then: python3 tools/realworld/canopy.py nyc)
        bake.py's osm stage runs it too, for a place with parkTrees=True.
Needs:  numpy, scipy, Pillow; the cached OSM and buildings (bake.py, city.py), USGS The National Map's imagery tiles
        (NAIP, public domain) at zoom 16 (~1.8 m a pixel here) over the vegetated pixels only, kept in the cache.
Built locally and committed, never on deploy. Deterministic: the same inputs give the same bytes.

Why not the mapped classes: OSM gives a park one value (28 / 255, ~0.1: a handful of trees in Central Park) and maps
few of its woods. Why the photo and not NYC's land cover: one rule for the whole square, New Jersey's parks (the
Palisades, Liberty State Park) included, and the cover stays the photo the ground is painted with.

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


def apply(L, cover, cache, log=print):
    """cover: the mapped land cover (bake.bake_cover: uint8 N x N) -> the same with its vegetated pixels' density traced"""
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
    C[j, i] = np.clip(1 + np.round(f * 16) / 16 * 254 + 0.5, 1, 255).astype(np.uint8)  # (17 levels, as rgb_forest; 1: grows nothing, not paved)
    log(f'  park trees: mean density {f.mean():.3f} (was {(np.asarray(cover)[j, i].astype(np.float32) - 1).mean() / 254:.3f})', flush=True)
    return Image.fromarray(C)


def main():
    import city
    loc = sys.argv[1] if len(sys.argv) > 1 else 'nyc'
    L = dict(bake.LOCS[loc], id=loc); cache = os.path.expanduser(f'~/.cache/skywright-real/{loc}')
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'real', loc)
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
