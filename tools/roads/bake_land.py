#!/usr/bin/env python3
"""The grain of open land near by, tex/roads/land_d.jpg (gfx/materials/squares_low.mat): three greys in one picture, 1024 px, tiling; the cliffs of CC0 photographs from polyhaven.com:
  red    a pale cliff, 20 m across (marble_cliff_05)      green  grass from straight above, 2.6 m across, painted here: blade over blade, dark between      blue   a cliff's joints and beds (marble_cliff_04)
Each is its light and dark alone, over its own mean round about, times .25: the shader multiplies by 4, so far off, where its smaller levels are all mean, it does nothing.

  python3 tools/roads/bake_land.py [DIR]      (DIR holds the two <name>_diff_1k.jpg as <name>.jpg; without it the cliffs stay as they are in the picture)"""
import math, os, sys, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tex', 'roads', 'land_d.jpg'); N, K = 1024, 2
lin = lambda c: np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v < .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055)

def turf():
    R = np.random.default_rng(9); S = N * K; im = Image.new('L', (S, S), 40); d = ImageDraw.Draw(im); n = 24000
    def field(seed, sig): q = ndimage.gaussian_filter(np.random.default_rng(seed).normal(size=(128, 128)), sig, mode='wrap'); return (q - q.mean()) / q.std()
    lie, thick = field(1, 7), field(2, 5) # (which way it lies, and how well it grows, a hand's breadth at a time)
    for i in range(n):
        z = i / n; x, y = R.random(2) * S; g = (int(y / S * 128) % 128, int(x / S * 128) % 128); L = (26 + 26 * R.random()) * K; w = (2.2 + 1.8 * R.random()) * K; b = R.normal(0, .5); a = lie[g] * 1.1 + R.normal(0, 1.); c = (58 + 128 * z) * R.uniform(.8, 1.2) * (1 + .08 * thick[g]); P = [(x, y)]
        for k in range(4): a += b / 4; P.append((P[-1][0] + math.cos(a) * L / 4, P[-1][1] + math.sin(a) * L / 4))
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                if not (-L < x + ox < S + L and -L < y + oy < S + L): continue
                for k in range(4):
                    r0, r1 = w / 2 * (1 - (k / 4) ** 2), w / 2 * (1 - ((k + 1) / 4) ** 2); (ax, ay), (bx, by) = P[k], P[k + 1]; m = math.hypot(bx - ax, by - ay); nx, ny = -(by - ay) / m, (bx - ax) / m
                    for s, q in ((1, 1.12), (-1, .86)): d.polygon([(ax + ox, ay + oy), (bx + ox, by + oy), (bx + ox + s * nx * r1, by + oy + s * ny * r1), (ax + ox + s * nx * r0, ay + oy + s * ny * r0)], fill=int(max(0, min(255, c * q * (.7 + .14 * k)))))
    return lin(np.asarray(im.resize((N, N), Image.LANCZOS), np.float32) / 255)

def over(l, blur, much): r = l / ndimage.gaussian_filter(l, blur, mode='wrap'); r = r ** much; r /= r.mean(); print('spread', r.std().round(3)); return srgb(np.clip(r * .25, 0, 1)) * 255
def cliff(name, blur, much): return over(lin(np.asarray(Image.open(f'{sys.argv[1]}/{name}.jpg').convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255) @ [.2126, .7152, .0722], blur, much)
if __name__ == '__main__':
    was = np.asarray(Image.open(OUT)).astype(np.float32); red, blue = (cliff('marble_cliff_05', 90, 1.25), cliff('marble_cliff_04', 200, 1.)) if len(sys.argv) > 1 else (was[..., 0], was[..., 2])
    Image.fromarray((np.stack([red, over(turf(), 90, .85), blue], -1) + .5).clip(0, 255).astype(np.uint8)).save(OUT, quality=82, subsampling=0, optimize=True); print(os.path.getsize(OUT) // 1024, 'KB')
