#!/usr/bin/env python3
"""What years of feet and tyres leave on a street, painted once: tex/streetgrit.webp (gfx/materials/squares_low.mat GRIT).

12 m x 12 m that goes round and round, 1024 across. Each channel is how light the surface is there against its own colour, 128 as it is (0.5 a doubling):
  red    a sidewalk: slabs of 1.5 m (squares.h SLAB), their joints on the picture's edges, cracks, gum trodden black, stains, the stones in the concrete
  green  a road: patches where it was dug up, sealed cracks, oil, worn stones
  alpha  a wall: how clean it is, 255 clean (facade_lean.mat); not about 128
  blue   any other hard surface: its grain only
Drawn after photographs of New York's sidewalks (Wikimedia Commons, 'New York City sidewalk (20314932539)' most of all).
  python3 tools/bake/streetgrit.py       about 5 s; look at it, then commit it
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
M, Z = 12.0, 2  # metres; painted at twice the size, then halved
N = 1024 * Z
PX = N / M
R = np.random.default_rng(993)
X, Y = np.meshgrid((np.arange(N) + .5) / PX, (np.arange(N) + .5) / PX)


def wrap(d): return (d + M / 2) % M - M / 2


def noise(size):
    """Smooth noise, about `size` metres a blot, 0 mean, 1 spread"""
    s, k = size * PX / 2, 8 if size > .25 else 1; a = nd.gaussian_filter(R.standard_normal((N // k, N // k)).astype(np.float32), s / k, mode='wrap')
    if k > 1: a = nd.zoom(np.pad(a, 2, mode='wrap'), k, order=1, grid_mode=True, mode='nearest')[2 * k:-2 * k, 2 * k:-2 * k]  # (a broad one needs no fine work)
    return (a - a.mean()) / a.std()


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def path(x, y, heading, length, turn, step=.008):
    """A crack's way: points that wander"""
    p = [(x, y)]
    for _ in range(int(length / step)):
        heading += R.normal(0, turn) * (step / .03) ** .5; x += np.cos(heading) * step; y += np.sin(heading) * step; p.append((x, y))
    return np.array(p)


def draw(p, width):
    """How near the way p is, 1 on it, width in metres (or one a point)"""
    out = np.zeros((N, N), np.float32); w = np.broadcast_to(width, len(p))
    for (x, y), r in zip(p, w):
        k = int(np.ceil((r + .02) * PX)) + 1; i0, j0 = int(x * PX), int(y * PX); g = np.arange(-k, k + 1); gx, gy = np.meshgrid(g, g)
        d = np.hypot((i0 + gx + .5) / PX - x, (j0 + gy + .5) / PX - y); v = 1 - smooth(r * .6, r + 1.2 / PX, d)
        J, I = (j0 + gy) % N, (i0 + gx) % N; out[J, I] = np.maximum(out[J, I], v)
    return out


def spots(n, lo, hi, dark, squash=.35, rough=.12, where=None):
    """Round spots, lo to hi metres across, few of them large: how much light each keeps"""
    out = np.ones((N, N), np.float32)
    for _ in range(n):
        x, y = R.uniform(0, M, 2); r = lo * (hi / lo) ** (R.random() ** 1.8) / 2; a = R.uniform(0, np.pi); s = 1 + R.random() * squash; k = int(r * s * 1.4 * PX) + 3
        i0, j0 = int(x * PX), int(y * PX); g = np.arange(-k, k + 1); gx, gy = np.meshgrid(g, g); u = (i0 + gx + .5) / PX - x; v = (j0 + gy + .5) / PX - y
        p, q = u * np.cos(a) + v * np.sin(a), (-u * np.sin(a) + v * np.cos(a)) * s; t = np.arctan2(q, p); d = np.hypot(p, q) / r * (1 + rough * np.sin(t * 2 + a * 7) + rough * .6 * np.sin(t * 5 + a * 11))
        f = (1 - smooth(.75, 1.05, d)) * R.uniform(*dark); J, I = (j0 + gy) % N, (i0 + gx) % N; out[J, I] = np.minimum(out[J, I], 1 - f)
    return out


def stones(fine, light, dark, share):
    """The stones in a mix: light and dark specks"""
    a = nd.gaussian_filter(R.standard_normal((N, N)).astype(np.float32), fine * PX, mode='wrap'); a /= a.std()
    return 1 + light * smooth(share, share + .9, a) - dark * smooth(share, share + .9, -a)


def walk():
    S = 1.5; i, j = (X // S).astype(int), (Y // S).astype(int); n = int(M / S)
    tone = 1 + R.normal(0, .045, (n, n)); old = R.random((n, n)) < .14; tone = np.where(old, tone * R.uniform(.82, .9, (n, n)), tone); new = R.random((n, n)) < .06; tone = np.where(new, 1.12, tone)
    f = tone[j, i].astype(np.float32); f *= 1 + .035 * noise(.5) + .03 * noise(.12); f *= stones(.004, .10, .13, 1.0); f *= 1 + .035 * noise(.02)
    # the joint: a groove its tool left, dark with dirt, and the smooth border the tool pressed beside it
    d = np.minimum(np.abs((X + S / 2) % S - S / 2), np.abs((Y + S / 2) % S - S / 2)) + .0015 * noise(.05); f *= 1 - (.50 + .10 * noise(.25)) * (1 - smooth(.004, .011, d)); f *= 1 - .09 * (1 - smooth(.012, .10, d)) * np.clip(.7 + .5 * noise(.4), 0, 1.4)
    for _ in range(11):  # cracks: across a slab, off its edges
        x, y = R.integers(0, n, 2) * S; side = R.random() < .5; at = R.uniform(.2, 1.3); p = path(x + (at if side else 0), y + (0 if side else at), (np.pi / 2 if side else 0) + R.normal(0, .35), R.uniform(.7, 1.7), .22); f *= 1 - .55 * draw(p, np.linspace(.0055, .003, len(p)))
    f *= spots(1100, .014, .055, (.42, .7)); f *= spots(420, .008, .02, (.3, .6)); f *= spots(40, .012, .03, (-.22, -.1))
    for n_, lo, hi, dk in ((22, .10, .5, (.06, .16)), (9, .4, 1.1, (.05, .11))): f *= nd.gaussian_filter(spots(n_, lo, hi, dk, 1.2, .3), .012 * PX, mode='wrap')
    for _ in range(4):  # something spilt, run off along the slope
        p = path(*R.uniform(0, M, 2), R.normal(0, .3), R.uniform(.5, 1.5), .12); f *= 1 - .16 * draw(p, np.linspace(.045, .008, len(p)) * R.uniform(.7, 1.3))
    return f


def road():
    f = 1 + .07 * noise(1.6) + .05 * noise(.4) + .04 * noise(.08); f *= stones(.0055, .34, .30, .55); f *= stones(.012, .12, .12, 1.0)
    edge = np.zeros((N, N), np.float32)
    for x, y, w, h, t in ((1.2, 2.0, 2.6, 1.1, .78), (6.8, 7.4, 1.2, 3.4, .84), (9.0, 1.4, 1.6, 1.3, 1.07), (3.4, 8.6, .9, 1.0, .74), (4.9, 4.6, 5.2, .55, .82)):  # where it was dug up: its own mix, a seam of tar round it
        u, v = np.abs(wrap(X - x - w / 2)) - w / 2, np.abs(wrap(Y - y - h / 2)) - h / 2; d = np.maximum(u, v) + .012 * noise(.12); f = np.where(d < 0, f * t, f); edge = np.maximum(edge, (1 - smooth(.012, .03, np.abs(d))) * np.clip(.75 + .4 * noise(.3), 0, 1))
    f *= 1 - .42 * edge
    for k in range(9):  # cracks, most of them poured full of tar
        p = path(*R.uniform(0, M, 2), R.uniform(0, 6.3), R.uniform(1.5, 4), .10); tar = k < 6; f *= 1 - (.48 if tar else .5) * draw(p, (.018 + .007 * np.sin(np.arange(len(p)) * .06)) if tar else .006)
        if R.random() < .5: q = path(*p[len(p) // 2], R.uniform(0, 6.3), R.uniform(.6, 1.6), .16); f *= 1 - .45 * draw(q, .014 if tar else .005)
    f *= nd.gaussian_filter(spots(26, .05, .4, (.12, .34), .8, .25), .015 * PX, mode='wrap'); f *= spots(150, .012, .04, (.2, .5)); f *= spots(60, .012, .03, (-.7, -.3))
    return f


def streaks(wide, tall):
    a = nd.gaussian_filter(R.standard_normal((N, N)).astype(np.float32), (tall * PX / 2, wide * PX / 2), mode='wrap'); return (a - a.mean()) / a.std()


def wall():
    """How clean a wall is, 1 where it is: soot in blotches, and what rain washed down from sills and cornices. Up is down the picture's rows"""
    d = .10 * smooth(-.2, 1.9, noise(2.2)) + .05 * smooth(0, 2, noise(.35)); d += .20 * smooth(.5, 2.4, streaks(.09, 2.6)) * smooth(-.6, 1, noise(1.7)) + .13 * smooth(.7, 2.4, streaks(.03, 1.3)) * smooth(-.3, 1.2, noise(1.1))
    for _ in range(46):  # a drip from the end of a sill: dark at its top, gone in a metre or three
        x, y, w, l, k = R.uniform(0, M), R.uniform(0, M), R.uniform(.03, .13), R.uniform(1, 3.5), R.uniform(.1, .28); u = wrap(X - x) + .015 * np.sin(Y * 5 + x); down = (y - Y) % M
        d += k * np.exp(-(u / (w * (.6 + .4 * down / l))) ** 2) * (1 - smooth(0, 1, down / l)) * smooth(0, min(.5, l * .3), down)
    return 1 - np.clip(d, 0, .62)


def main():
    grain = (1 + .06 * noise(.4) + .05 * noise(.05)) * stones(.006, .22, .22, .7); out = []
    for f in (walk(), road(), grain):
        f = f.reshape(N // Z, Z, N // Z, Z).mean((1, 3)); f /= f.mean(); out.append(np.clip(np.round(f * 64) * 2, 0, 255))  # (in steps of two: a third smaller)
    f = wall().reshape(N // Z, Z, N // Z, Z).mean((1, 3)); print('a wall is %.3f clean' % f.mean()); out.append(np.round(f * 63) * 4 + 3)
    p = os.path.normpath(os.path.join(ROOT, 'tex', 'streetgrit.webp')); Image.fromarray(np.stack(out, -1).astype(np.uint8)).save(p, lossless=True, quality=100, method=6); print(p, os.path.getsize(p) // 1024, 'KB')


if __name__ == '__main__': main()
