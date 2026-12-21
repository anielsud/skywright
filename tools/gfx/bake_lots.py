#!/usr/bin/env python3
"""The city lots' paving, baked (#642 ultra ground): tex/lots_d.webp, five square tiles one under the other (1024 px, 12 m
of ground each, sRGB, seamless), read by src/gfx/layers/lotPaving.js into the array the terrain_low_rot_pave outputs read:

  0 concrete slabs   1.5 m, as the pavement's (street_low.mat): a joint, a tone a slab, stains
  1 cast concrete    3 m panels, older: more stain, a few replaced panels
  2 asphalt yard     asphalt with patches and tar seams
  3 stone paving     0.75 x 0.375 m, half bond, a tone a stone
  4 growth           grey, mean 0.5 (linear): the light and dark of grass and dirt, laid over the ground photo (x 2)

Made only from the game's own photo textures (tex/roads/asphalt_d, sidewalk_d: ambientCG, CC0;
tex/aerial_grass_rock_d: Poly Haven, CC0; README "credits").
Albedos (linear) are near the pavement's 0.2 and the road's 0.1, so a lot sits between them. Deterministic (fixed seed).

  python3 tools/gfx/bake_lots.py
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); N, M = 1024, 12.0
rng = np.random.default_rng(642)
lin = lambda s: np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)
enc = lambda l: np.where(l <= 0.0031308, l * 12.92, 1.055 * np.clip(l, 1e-6, 1) ** (1 / 2.4) - 0.055)
yy, xx = np.mgrid[0:N, 0:N]; X, Y = (xx + 0.5) * M / N, (yy + 0.5) * M / N


def photo(name, metres):
    """a seamless photo over the tile (a whole number of repeats of about `metres`), linear, over its own mean"""
    k = max(1, round(M / metres)); s = N // k
    im = Image.open(os.path.join(ROOT, 'tex', name)).convert('RGB').resize((s, s), Image.LANCZOS)
    a = np.tile(np.asarray(im), (k + 1, k + 1, 1))[:N, :N]; a = lin(a / 255.0); return a / a.mean((0, 1))


def noise(cells, soft=True):
    """periodic value noise, 0..1"""
    g = rng.random((cells, cells)); u, v = xx * cells / N, yy * cells / N; i, j = u.astype(int), v.astype(int); f, h = u - i, v - j
    if soft: f, h = f * f * (3 - 2 * f), h * h * (3 - 2 * h)
    a, b = i % cells, (i + 1) % cells; c, d = j % cells, (j + 1) % cells
    return (g[c, a] * (1 - f) + g[c, b] * f) * (1 - h) + (g[d, a] * (1 - f) + g[d, b] * f) * h


def fbm(c, o=4): return sum(noise(c * 2 ** k) * 0.5 ** k for k in range(o)) / sum(0.5 ** k for k in range(o))


def slabs(w, d, joint, bond=False):
    """a tone 0..1 a slab, and the joint's mask"""
    nx, ny = round(M / w), round(M / d); r = np.floor(Y / d).astype(int); u = X / w + (0.5 * (r % 2) if bond else 0); c = np.floor(u).astype(int) % nx
    t = rng.random((ny, nx))[r % ny, c]; e = np.minimum(np.abs(u - np.round(u)) * w, np.abs(Y / d - np.round(Y / d)) * d)
    return t, np.clip((joint - e) / (M / N) + 0.5, 0, 1)


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
c3 = lambda *c: np.array(c)
conc, asph = photo('roads/sidewalk_d.jpg', 4), photo('roads/asphalt_d.jpg', 3)
out = []
t, j = slabs(1.5, 1.5, 0.011); st = step(0.52, 0.72, fbm(5))
out.append(c3(0.215, 0.208, 0.196) * conc ** 0.9 * ((0.86 + 0.28 * t) * (1 - 0.22 * st) * (1 - 0.5 * j))[..., None])
t, j = slabs(3.0, 3.0, 0.014); st = step(0.45, 0.7, fbm(4)); new = (t > 0.86)
out.append(c3(0.185, 0.178, 0.166) * conc ** 1.2 * ((0.88 + 0.2 * t + 0.16 * new) * (1 - 0.34 * st * (1 - 0.6 * new)) * (1 - 0.55 * j))[..., None])
pt = np.zeros((N, N)); seam = np.zeros((N, N))
for _ in range(5):
    cx, cy, w, h = rng.uniform(0, M), rng.uniform(0, M), rng.uniform(0.6, 2.2), rng.uniform(0.5, 1.6)
    dx, dy = np.abs((X - cx + M / 2) % M - M / 2) - w, np.abs((Y - cy + M / 2) % M - M / 2) - h; e = np.maximum(dx, dy)
    pt = np.where(e < 0, rng.uniform(-1, 1), pt); seam = np.maximum(seam, np.clip(1 - np.abs(e) / 0.03, 0, 1))
out.append(c3(0.098, 0.097, 0.095) * asph ** 0.8 * ((0.8 + 0.42 * fbm(4)) * (1 + 0.18 * pt) * (1 - 0.5 * seam))[..., None])
t, j = slabs(0.75, 0.375, 0.006, True); st = step(0.5, 0.75, fbm(6)); warm = rng.random((32, 16))[np.floor(Y / 0.375).astype(int) % 32, np.floor(X / 0.75 + 0.5 * (np.floor(Y / 0.375).astype(int) % 2)).astype(int) % 16]
out.append((c3(0.2, 0.193, 0.183) * (1 - warm[..., None]) + c3(0.205, 0.182, 0.158) * warm[..., None]) * conc ** 0.7 * ((0.8 + 0.4 * t) * (1 - 0.18 * st) * (1 - 0.5 * j))[..., None])
g = photo('aerial_grass_rock_d.jpg', 4) @ c3(0.2126, 0.7152, 0.0722); g = np.clip(0.5 * (g / g.mean()) ** 0.8 * (0.8 + 0.4 * fbm(4)), 0, 1); g *= 0.5 / g.mean()
out.append(np.repeat(g[..., None], 3, 2))
im = np.concatenate(out); print('mean albedo', [np.round(o.mean((0, 1)), 3).tolist() for o in out])
p = os.path.join(ROOT, 'tex', 'lots_d.webp'); Image.fromarray((enc(np.clip(im, 0, 1)) * 255 + 0.5).astype(np.uint8)).save(p, quality=84, method=6); print(p, os.path.getsize(p))
