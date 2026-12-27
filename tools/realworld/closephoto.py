#!/usr/bin/env python3
"""A sharper aerial photograph of one square of a place (USGS NAIP, public domain), coloured as the place's own photo is:

  python3 tools/realworld/closephoto.py canyon X0 Z0 SIZE [N] [OUT]     SIZE m from (X0, Z0) (the game's metres), N px across (4096) -> OUT.png

What bake.py did to the place's photo (its shadows lifted, its rock warmed) is read back from it: hi.jpg over the same pixels as they were fetched (bake.py's cache), smoothed over a few of its
pixels, and put on the sharp one. So both have the same colours where they meet, and there is one place that says what a photo should look like."""
import os, sys, numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bake as B
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

LIT = .82 # (how bright a shadow becomes, of the sunlit ground about it)

def main():
    place, x0, z0, S = sys.argv[1], *map(float, sys.argv[2:5]); N = int(sys.argv[5]) if len(sys.argv) > 5 else 4096; out = sys.argv[6] if len(sys.argv) > 6 else 'close'
    L = B.LOCS[place]; cache = os.path.expanduser(f'~/.cache/skywright-real/{place}'); hx, hz, hs = L['hi']; n = L['hiImg']
    sharp = B.bake_image_naip(L, (x0, z0, S), N, S / N, cache, f'close_{int(x0)}_{int(z0)}').astype(np.float32)
    raw = np.load(os.path.join(cache, f"naip_hi_{L['naipM']}_{n}_{hx}_{hz}_{hs}.npy"), mmap_mode='r'); done = Image.open(f'{ROOT}/assets/real/{place}/hi.jpg'); f = n / hs; pad = 12
    i0, j0 = int((x0 - hx) * f) - pad, int((z0 - hz) * f) - pad; m = int(np.ceil(S * f)) + 2 * pad
    a = np.asarray(raw[j0:j0 + m, i0:i0 + m], np.float32); b = np.asarray(done.crop((i0, j0, i0 + m, j0 + m)), np.float32)
    # sunlit ground and shadow each have a correction of their own, smoothed over their own pixels alone: a shadow's edge is sharp here, and the one's must not spill over the other's
    lum = lambda p: p @ np.array([.3, .59, .11], np.float32)
    g = (lum(b) + 4) / (lum(a) + 4); usual = ndimage.uniform_filter(ndimage.percentile_filter(lum(a)[::4, ::4], 70, size=31), 9); usual = ndimage.zoom(usual, 4, order=1)[:m, :m]
    dark = (g > 1.3) & (lum(a) < usual * .75); lit = ~ndimage.binary_dilation(dark, iterations=2) & (lum(a) > usual * .5); core = ndimage.binary_erosion(dark) if dark.any() else dark
    def over(v, w, sg): return np.stack([ndimage.gaussian_filter(v[..., c] * w, sg) for c in range(v.shape[2])], -1) / (ndimage.gaussian_filter(w.astype(np.float32), sg)[..., None] + 1e-6)
    F = np.float32; W4 = np.clip(ndimage.gaussian_filter(lit.astype(F), 4) * 20, 0, 1)[..., None]; near = over((b + 4) / (a + 4), lit.astype(F), 4) * W4 + over((b + 4) / (a + 4), lit.astype(F), 40) * (1 - W4); near = np.minimum(near, 1.35); sunny, shade = over(b, lit.astype(F), 30), over(a, core.astype(F), 30); lift = np.clip((sunny * LIT + 4) / (shade + 4), 1, 6)
    has = ndimage.gaussian_filter(core.astype(F), 30) > 1e-4; la, ls = lum(over(a, lit.astype(F), 30)), lum(shade); cut = np.sqrt((la + 1) * (ls + 1)); cut = np.where(has, np.minimum(cut, la * .6), 0)
    t = (np.arange(N) + .5) / N * S; at = np.meshgrid((z0 + t - hz) * f - .5 - j0, (x0 + t - hx) * f - .5 - i0, indexing='ij'); up = lambda v: ndimage.map_coordinates(v.astype(F), at, order=1)
    C = up(cut); q = np.clip((C * 1.25 - ndimage.gaussian_filter(lum(sharp), .6)) / (C * .5 + 1), 0, 1) * (up(ndimage.binary_dilation(dark, iterations=3)) > .01); q = q * q * (3 - 2 * q)
    G = np.stack([up(near[..., c]) * (1 - q) + up(lift[..., c]) * q for c in range(3)], -1)
    o = np.maximum((sharp + 4) * G - 4, 0); e = np.clip(ndimage.gaussian_filter(4 * q * (1 - q), 1.2) * 2.5, 0, 1)[..., None]; sun = np.stack([up(sunny[..., c]) for c in range(3)], -1)
    o = o + (sun * (lum(o) / (lum(sun) + 1))[..., None] - o) * e; o = np.clip(o + .5, 0, 255).astype(np.uint8)  # (a shadow's soft edge: half the blue of the one, half the red of the other's correction: the ground's own colour)
    Image.fromarray(o).save(out + '.png'); print(out + '.png', o.shape, 'gain', G.mean((0, 1)).round(2), G.min().round(2), G.max().round(2)); print(f'  shadow {q.mean():.3f} of it')

if __name__ == '__main__': main()
