#!/usr/bin/env python3
"""Bake a real place's far forest canopy (#513): assets/real/<id>/canopy.bin.gz, drawn by src/farCanopy.js past the
reach of the tree impostors (flora.js), so forests stand to the edge of the place's data square on every tier.

Usage:  python3 tools/realworld/canopy.py nyc lauterbrunnen islands canyon
Needs:  numpy, Pillow (built locally and committed, never on deploy). Deterministic: the same inputs give the same bytes.

What: the forest (cover.png's density: the one the trees nearer than the hand-off are planted by, realworld.js forest,
Flora.forestAt) rasterised into cells, a quadtree of
BLOCK x BLOCK-cell blocks: level 0 cells of RES[0] m in blocks of BLOCK * RES[0], each level's cells twice the last's.
A block stores only what the game needs to mesh its 'canopy skin' (farCanopy.js): per cell whether it is drawn, per
corner the ground height and the canopy's height over it and the photo's colour there.
  - a corner is raised when one of its four cells is forest (density >= TH): canopy height HC * (0.55 .. 1) by the
    density, times a per-corner jitter (crowns); else it stays at the ground (the forest's edge slopes down to it)
  - a cell is drawn when any of its corners is raised (the edge cells are the slopes)

Format: 'SKN1', uint32 header length, JSON header { size, x0, z0, nb, res, block, hc, blocks: [[level, bi, bj, off], ...] },
then per block at off (bytes after the header): uint8 mask[B*B], int16 ground[(B+1)^2] (0.25 m), uint8 canopy[(B+1)^2]
(0.25 m), uint16 colour[(B+1)^2] (RGB 565, sRGB), each array 2-byte aligned.
"""
import gzip, io, json, math, os, struct, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
RES = (62.5, 125.0, 250.0)  # level cell sizes (m): farCanopy.js reads them from the header
BLOCK = 64                  # cells a block side
TH = 0.3                    # forest density a cell counts as forest from
HC = {'nyc': 14, 'lauterbrunnen': 24, 'islands': 14, 'canyon': 11}  # canopy height (m): broadleaf / spruce / palms / pinyon


def heights(d, n):
    u = np.frombuffer(gzip.decompress(open(d + 'hi.bin.gz', 'rb').read()), np.uint16, n * n).reshape(n, n)
    return (np.cumsum(u.astype(np.uint32), 1) & 0xffff).astype(np.float32) / 8 - 200


def bilinear(H, x0, z0, size, X, Z):
    n = H.shape[0]; s = (n - 1) / size  # (the grid's samples span the square edge to edge: realworld.js sample)
    fx = np.clip((X - x0) * s, 0, n - 1.001); fz = np.clip((Z - z0) * s, 0, n - 1.001)
    i = fx.astype(int); j = fz.astype(int); tx = fx - i; tz = fz - j
    return (H[j, i] * (1 - tx) + H[j, i + 1] * tx) * (1 - tz) + (H[j + 1, i] * (1 - tx) + H[j + 1, i + 1] * tx) * tz


def density(d):
    # (the trees' own density, nothing more: the canopy carries on past the hand-off what the trees show nearer it. #516
    # also raised the New York photo's dark green (street trees, yards, parks' lawns and their reservoir alike): past
    # 1.5 km at Low the whole of Central Park was one dark slab, nearer it the photo and its few mapped trees: a ring
    # round the camera wherever a park was in view: 1.352 report)
    cv = np.asarray(Image.open(d + 'cover.png')).astype(np.float32)
    return np.where(cv <= 1, 0, (cv - 1) / 254)


def ground_look(c):
    """the photo's colour (sRGB 0..1) as the ground under the canopy shows it (shaders.js realGround on flat ground:
    the darker, vegetated photo warmed; terrainMaterial's 1.12): the canopy's top the ground's own colour, so where it
    rises out of the ground at the hand-off no darker slab starts (#516 had the photo as it is, times 0.85: a third
    darker than the ground round it). Its slopes keep their shade (farCanopy.js SIDE)."""
    lin = np.power(np.clip(c, 0, 1), 2.2)
    lum = lin @ np.array([0.3, 0.59, 0.11], np.float32)
    t = np.clip((lum - 0.08) / 0.22, 0, 1); veg = 1 - t * t * (3 - 2 * t)
    lin = lin * np.stack([1 + 0.05 * veg, 1 + 0.02 * veg, 1 - 0.2 * veg], -1) * 1.12
    return np.power(np.clip(lin, 0, 1), 1 / 2.2)


def bake(id):
    d = os.path.join(ROOT, 'assets', 'real', id) + '/'
    m = json.load(open(d + 'meta.json')); hi = m['hi']; S, x0, z0 = hi['size'], hi['x0'], hi['z0']
    H = heights(d, hi['n']); F = density(d)
    img = Image.open(d + 'hi.jpg').convert('RGB')
    top = BLOCK * RES[-1]; nb = int(math.ceil(S / top)); hc = HC.get(id, 14)
    blocks, body = [], io.BytesIO()
    for lv, res in enumerate(RES):
        n = int(round(S / res))  # cells over the square at this level
        Fd = np.asarray(Image.fromarray(F.astype(np.float32), 'F').resize((n, n), Image.BOX))
        C = np.asarray(img.resize((n, n), Image.BOX)).astype(np.float32) / 255
        per = int(nb * round(top / (BLOCK * res)))  # blocks a side at this level
        N = int(per * BLOCK)
        dens = np.zeros((N + 2, N + 2), np.float32); dens[1:n + 1, 1:n + 1] = Fd  # (padded: corners see their 4 cells)
        col = np.zeros((N + 2, N + 2, 3), np.float32); col[1:n + 1, 1:n + 1] = C
        # corners (N+1)^2: the densest of their four cells; the colour their mean (over the cells inside the square)
        q = np.stack([dens[:-1, :-1], dens[:-1, 1:], dens[1:, :-1], dens[1:, 1:]])
        cd = q.max(0)
        qc = np.stack([col[:-1, :-1], col[:-1, 1:], col[1:, :-1], col[1:, 1:]]); w = (np.stack([dens[:-1, :-1], dens[:-1, 1:], dens[1:, :-1], dens[1:, 1:]]) >= 0) & (qc.sum(-1) > 0)
        cc = (qc * w[..., None]).sum(0) / np.maximum(1, w.sum(0))[..., None]
        raised = cd >= TH
        jz, jx = np.mgrid[0:N + 1, 0:N + 1]
        jit = ((np.sin(jx * 12.9898 + jz * 78.233 + lv * 3.1) * 43758.5453) % 1 + 1) % 1
        can = np.where(raised, hc * (0.55 + 0.45 * np.clip((cd - TH) / 0.4, 0, 1)) * (0.8 + 0.4 * jit), 0)
        cell = raised[:-1, :-1] | raised[:-1, 1:] | raised[1:, :-1] | raised[1:, 1:]
        X = x0 + jx * res; Z = z0 + jz * res
        gr = bilinear(H, x0, z0, S, X, Z)
        cc = ground_look(cc)
        c565 = ((np.round(cc[..., 0] * 31).astype(np.uint16) << 11) | (np.round(cc[..., 1] * 63).astype(np.uint16) << 5) | np.round(cc[..., 2] * 31).astype(np.uint16))
        for bj in range(per):
            for bi in range(per):
                sl = (slice(bj * BLOCK, bj * BLOCK + BLOCK), slice(bi * BLOCK, bi * BLOCK + BLOCK))
                mk = cell[sl]
                if not mk.any(): continue
                vs = (slice(bj * BLOCK, bj * BLOCK + BLOCK + 1), slice(bi * BLOCK, bi * BLOCK + BLOCK + 1))
                blocks.append([lv, bi, bj, body.tell()])
                body.write(mk.astype(np.uint8).tobytes())
                if body.tell() % 2: body.write(b'\0')
                body.write(np.round(gr[vs] * 4).astype('<i2').tobytes())
                body.write(np.clip(np.round(can[vs] * 4), 0, 255).astype(np.uint8).tobytes())
                if body.tell() % 2: body.write(b'\0')
                body.write(c565[vs].astype('<u2').tobytes())
        print(f'  {id} L{lv} {res} m: {sum(1 for b in blocks if b[0] == lv)} blocks, {int(cell.sum())} cells', flush=True)
    hdr = json.dumps({'size': S, 'x0': x0, 'z0': z0, 'nb': nb, 'res': RES, 'block': BLOCK, 'hc': hc, 'blocks': blocks}, separators=(',', ':')).encode()
    hdr += b' ' * ((-len(hdr)) % 2)  # (the body starts 2-byte aligned)
    raw = b'SKN1' + struct.pack('<I', len(hdr)) + hdr + body.getvalue()
    out = d + 'canopy.bin.gz'
    with open(out, 'wb') as fo:
        with gzip.GzipFile(fileobj=fo, mode='wb', compresslevel=9, mtime=0, filename='') as g: g.write(raw)
    print(f'  {out}: {len(raw)} bytes raw, {os.path.getsize(out)} gzip', flush=True)


if __name__ == '__main__':
    for id in sys.argv[1:] or ['nyc', 'lauterbrunnen', 'islands', 'canyon']: bake(id)
