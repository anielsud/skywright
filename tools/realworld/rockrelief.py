#!/usr/bin/env python3
"""Bake the tiling rock relief texture (#565/#566 rock normals): tex/rock/relief.png, read by shaders.js rockRelief.

Usage:  python3 tools/realworld/rockrelief.py
Needs:  numpy, Pillow. Deterministic (fixed seed, no timestamps): the same bytes every run.

A wall's relief as the slope of a height field on the wall's plane (u along the wall, v up), 256 x 256 texels, tiling
both ways, three channels (8 bits, 128 = flat):
  R  dh/du shared by both rocks: vertical joints (V grooves a few texels wide, each its own depth down the tile) and
     fine roughness
  G  dh/dv of the canyon's ledges (#565 v3's cycles, traced from photos below the South Rim): three cycles per tile,
     each from its base a recessed undercut, a cliff face, a pale lip and a bench set back; plus roughness
  B  dh/dv of Lauterbrunnen's limestone: thin beds of uneven thickness, each proud or recessed of the one below, their
     edges rounded; plus roughness
The game projects it on steep rock with the tile's height per place (placeLook.js rock.relief) and tilts the normal by
the slope (so it is the same whichever way the wall faces), so ledges and cracks catch the sun.
"""
import os, numpy as np
from PIL import Image

N = 256
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
rng = np.random.default_rng(565566)
v = (np.arange(N) + 0.5) / N  # 0 at the tile's foot (the image's bottom row: the game loads it flipped, v up)
u = (np.arange(N) + 0.5) / N
U, V = np.meshgrid(u, v)

def noise(k0, k1, amp):  # periodic band-limited noise: random phases on integer frequencies between k0 and k1
    F = np.zeros((N, N), complex); kx = np.fft.fftfreq(N, 1 / N); KX, KY = np.meshgrid(kx, kx); K = np.hypot(KX, KY)
    band = (K >= k0) & (K <= k1); F[band] = rng.normal(size=band.sum()) + 1j * rng.normal(size=band.sum())
    F[band] /= K[band] ** 1.2; f = np.real(np.fft.ifft2(F)); return amp * f / (np.abs(f).max() + 1e-9)

def soft(x, w):  # a smooth 0..1 step over w (tile units) about x = 0
    return 0.5 + 0.5 * np.tanh(x / w)

# heights in metres on a tile TILE m square (placeLook.js rock.relief.tile scales it per place; the canyon's 27 m: three
# of #565 v3's 9 m ledge cycles)
TILE = 27.0
# joints: V grooves down the wall, ~0.3 m deep, depth varying down the tile (broken by the ledges)
joint = np.zeros((N, N))
for _ in range(7):
    c = rng.random(); w = (0.25 + 0.35 * rng.random()) / TILE; d = 0.15 + 0.25 * rng.random(); ph = rng.random() * 6.283
    du = (U - c + 0.5) % 1.0 - 0.5 + 0.006 * np.sin(V * 6.283 * 2 + ph)  # (wandering a little)
    depth = d * np.clip(np.sin(V * 6.283 * (1 + rng.integers(0, 3)) + ph) * 1.2 + 0.4, 0, 1)
    joint -= depth * np.clip(1 - np.abs(du) / w, 0, 1)
rough = noise(4, 30, 0.12)  # (~0.1 m knobs, 1-7 m across)

# canyon ledges: 3 cycles a tile (9 m each): a 0.8 m undercut at the base rising to the face over 0.4 m, the face leaning
# out 0.3 m, the lip rounding into a bench that slopes back 2 m over the cycle's top 3 m
# each cycle its own lip height and bench depth (as rockBands' cycles: no two alike), the benches broken along the wall
f = (V * 3) % 1.0; cyc = np.floor(V * 3).astype(int)
lt = np.array([0.52, 0.66, 0.58])[cyc]; dep = np.array([1.8, 2.4, 1.3])[cyc] * (1 + 0.45 * noise(1, 3, 1.0))
ledge = -0.8 + 0.8 * soft(f - 0.12, 0.025) + 0.3 * np.clip((f - 0.12) / 0.5, 0, 1)
ledge -= dep * np.clip((f - lt) / (0.95 - lt), 0, 1) ** 1.4
ledge += 0.15 * noise(2, 6, 1.0)
HA = ledge + joint + rough

# limestone beds: 9 beds of uneven thickness a tile, each up to ~0.5 m proud or recessed, rounded at their edges
cuts = np.sort(rng.random(8)); cuts = np.concatenate([[0.0], cuts * 0.9 + 0.05, [1.0]])
beds = np.zeros((N, N)); levels = rng.normal(size=len(cuts) - 1) * 0.25
for i in range(len(cuts) - 1):
    a, b = cuts[i], cuts[i + 1]; inside = soft(V - a, 0.025) * (1 - soft(V - b, 0.025))
    beds += inside * (levels[i] - 0.15 * (2 * (V - a) / max(b - a, 1e-3) - 1) ** 2)
HB = beds + 1.3 * joint + 1.5 * rough

def grad(H):  # periodic central differences, metres per metre
    sp = TILE / N
    return (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * sp), (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * sp)

gu_a, gv_a = grad(HA); gu_b, gv_b = grad(HB)
gu = (gu_a + gu_b) / 2
SLOPE = 2.0  # (the slope a channel's full range stands for: 255 = +2, 1 = -2)
def enc(g): return np.clip(np.round(128 + 127 * g / SLOPE), 1, 255).astype(np.uint8)
img = np.stack([enc(gu), enc(gv_a), enc(gv_b)], -1)[::-1]  # (row 0 the tile's top)
for k, g in (('du', gu), ('dv canyon', gv_a), ('dv limestone', gv_b)): print(k, 'clipped', round(float(np.mean(np.abs(g) > SLOPE)), 4), 'rms', round(float(np.sqrt(np.mean(g * g))), 3))
out = os.path.join(ROOT, 'tex', 'rock', 'relief.png'); os.makedirs(os.path.dirname(out), exist_ok=True)
Image.fromarray(img, 'RGB').save(out, optimize=True)
print(out, os.path.getsize(out), 'bytes')
