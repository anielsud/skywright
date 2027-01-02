"""What New York's placed parts are made of (#1026's texture review): tex/partgrit.webp, read by gfx/materials/parts_low.mat.

  <python with numpy, scipy, PIL> tools/bake/part_pictures.py

Each is what a part's own colour is multiplied by, as a quarter of it (so up to 4 times): its mean is 1, so that far off, where the picture is its mean, a part has the colour it always had.
512 x 512 each, one under the other, then a white one (kern/stage.h Pic layers); 3 m a side, up is up; they repeat. In kern/partsDraw.h's order (MADE):

  0  concrete: pores, the seams of its boards every 1.5 m, water run down it, patches
  1  painted steel: chalky, chipped to rust along streaks, rust run down from it
  2  wood: sleepers and benches, grain along, split and oily
  3  ballast: stones
  4  brick: courses of 7.5 cm
"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, maximum_filter
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tex', 'partgrit.webp'); N, M = 512, 3.; rng = np.random.default_rng(1082)
enc = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
at = (np.arange(N) + .5) / N * M; X, Y = np.meshgrid(at, M - at)
def noise(sy, sx): a = gaussian_filter(rng.standard_normal((N, N)), (sy / M * N, sx / M * N), mode='wrap'); return (a - a.mean()) / a.std()
def near(a, p): return np.abs((a + p / 2) % p - p / 2)
soft = lambda d, e: np.clip(.5 - d / e, 0, 1); rgb = lambda g, t=(1, 1, 1): g[..., None] * np.array(t)
# concrete
g = 1 + .07 * noise(.35, .35) + .05 * noise(.05, .05) + .05 * noise(.006, .006); g *= 1 - .22 * np.clip(noise(.9, .035) - .6, 0, 2) / 2 - .16 * np.clip(noise(.5, .2) - .5, 0, 2); pores = noise(.007, .007) > 2.5; g[pores] *= .55
g *= 1 - .30 * np.maximum(soft(near(X, 1.5) - .004, .010), soft(near(Y, .75) - .002, .010) * .6); stain = np.clip(noise(.7, .05) - 1.1, 0, 1.4)[..., None]; concrete = rgb(g) * (1 - stain * np.array([.10, .22, .36]))
# painted steel
g = 1 + .10 * noise(.4, .25) + .04 * noise(.02, .02); base = .62 * noise(.010, .008) + .55 * noise(.035, .02) + .75 * noise(.35, .16); rust = np.clip((base - 1.75) * 1.5, 0, 1) ** .8; run = np.zeros((N, N)); r = rust.copy()
for k in range(90): r = np.roll(r, 1, 0) * .965; run = np.maximum(run, r)
steel = rgb(g); steel = steel * (1 - run[..., None] * np.array([-.30, .06, .22]) * .8); steel = steel * (1 - rust[..., None]) + rust[..., None] * np.array([1.75, .80, .50]) * (1 + .18 * noise(.008, .008))[..., None]; edge = np.clip(maximum_filter(rust, 5) - rust, 0, 1)[..., None]; steel *= 1 - .25 * edge
# wood, its grain along x
g = 1 + .17 * noise(.008, .35) + .10 * noise(.03, .8) + .08 * noise(.2, .3); split = np.clip(noise(.005, .22) - 1.9, 0, 1); g *= 1 - .75 * split; g *= 1 - .30 * np.clip(noise(.25, .25) - .5, 0, 1.5); wood = rgb(g) * np.stack([1 + .05 * noise(.15, .4)] * 3, -1)
# stones: nearest of scattered points, each its own shade, dark between
P = rng.random((3200, 2)) * M; best = np.full((N, N), 9.); two = best.copy(); who = np.zeros((N, N), int)
for k, (px, py) in enumerate(P):
    d = np.hypot((X - px + M / 2) % M - M / 2, (Y - py + M / 2) % M - M / 2); m = d < best; two = np.where(m, best, np.minimum(two, d)); who[m] = k; best = np.where(m, d, best)
tone = rng.uniform(.55, 1.5, len(P)); tint = 1 + rng.normal(0, .05, (len(P), 3)); lean = rng.normal(0, 1, (len(P), 2)); gap = np.clip((two - best) / .020, 0, 1); side = np.clip(1 + .35 * (lean[who, 0] * ((X - P[who, 0] + M / 2) % M - M / 2) + lean[who, 1] * ((Y - P[who, 1] + M / 2) % M - M / 2)) / .05, .5, 1.5)
ballast = (tone[who] * side * (.25 + .75 * gap) * (1 + .12 * noise(.3, .3)))[..., None] * tint[who]
# bricks 20 x 7.5 cm
row = np.floor(Y / .075).astype(int); x = X + (row % 2) * .10; col = np.floor(x / .20).astype(int) % 15; own = rng.random((40, 15, 3)); b = own[row % 40, col]; g = .78 + .44 * b[..., 0]; joint = np.maximum(soft(near(Y, .075) - .004, .006), soft(near(x, .20) - .004, .006)); g *= 1 + .06 * noise(.01, .01); brick = rgb(g) * np.stack([1 + .10 * (b[..., 1] - .5), np.ones((N, N)), 1 + .10 * (b[..., 2] - .5)], -1); brick = brick * (1 - joint[..., None]) + joint[..., None] * np.array([1.15, 1.9, 2.6]) * .8; brick *= (1 - .25 * np.clip(noise(.6, .1) - .4, 0, 1.6))[..., None]
out = []
for name, c in (('concrete', concrete), ('steel', steel), ('wood', wood), ('ballast', ballast), ('brick', brick)):
    c = np.clip(c, 0, None); c = c / c.mean((0, 1)); print(name, 'least, most', c.min().round(2), c.max().round(2)); out.append(enc(np.clip(c / 4, 0, 1)))
Image.fromarray((np.concatenate(out + [np.ones((N, N, 3))]) * 255 + .5).astype(np.uint8)).save(OUT, quality=84, method=6); print(os.path.getsize(OUT), 'bytes')
