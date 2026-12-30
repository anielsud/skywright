#!/usr/bin/env python3
"""far_tone.py : New York's coarse photograph (assets/real/nyc/far.jpg) in the tones of the detailed one (hi.jpg) where the two meet. They are of different cameras: over the same land the detailed one is up to
1.8 times as light, and from high up it stood out as a pale square (#539). Here the coarse one's colours become what the detailed one has for the same land, as learnt where both show it: roofs as roofs, woods as
woods (one shift for all of them made the woods milky). What still differs along the border is taken up within NEAR metres of it, and the whole is itself again FADE metres out. The land only (by the game's own heights:
told by its blue, dark woods went for water): the water is drawn over the photographs. The detailed one is taken as the game shows it, from the stored file: the streets painted in it make it darker than hi.jpg.
Always from the photograph as edge_photo.py left it (the commit FROM), so it may be run again (after a new hi.jpg). Then tools/bake/photos.py nyc. Needs PIL, numpy, scipy, node."""
import gzip, io, subprocess
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as blur
FROM = 'bfe0207034'; FADE = 40000; NEAR = 4000; WIDE = 1500; D = 'assets/real/nyc/'; R = Path(__file__).resolve().parents[2]
HI, FAR = (-17000, -8500, 28000), (-60000, -60000, 120000)      # (x, z of a corner, m a side: meta.json)
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055)


def heights():      # the game's own, at the photograph's pixels
    q = np.frombuffer(gzip.decompress((R / D / 'far.bin.gz').read_bytes()), '<u2'); k = int(len(q) ** .5)
    return (np.cumsum(q.reshape(k, k).astype(np.int64), 1) & 0xffff) / 8 - 200


SHOWN = '''import fs from 'node:fs'; import { PHOTOS, filesOf } from './src/photos.js'; import { made } from './src/photoWorker.js'; import { TEXFMT } from './src/gfx/gfx.js';
const no = () => 0, { exports: E } = (await WebAssembly.instantiate(fs.readFileSync('vendor/gfx/photo.wasm'), { env: { emscripten_notify_memory_growth() {} }, wasi_snapshot_preview1: { fd_close: no, fd_write: no, fd_seek: no } })).instance, b = PHOTOS.nyc.block;
E._initialize(); fs.writeFileSync(1, made(E, fs.readFileSync(filesOf('nyc', 'hi', 'low').at(-1)), { [b]: TEXFMT['astc' + b] }, TEXFMT.srgba8).d);'''


def shown():      # the detailed photograph as the game shows it, 2048 across
    d = subprocess.run(['node', '--import', './tools/test/node/setup.mjs', '--input-type=module', '-e', SHOWN], cwd=R, capture_output=True, check=True).stdout; return Image.fromarray(np.frombuffer(d, 'u1').reshape(2048, 2048, 4)[..., :3])


def main():
    f = Image.open(io.BytesIO(subprocess.run(['git', 'show', f'{FROM}:{D}far.jpg'], cwd=R, capture_output=True, check=True).stdout)).convert('RGB'); far = lin(np.asarray(f, float) / 255).astype('f4'); n = len(far); m = FAR[2] / n
    i, j, k = (round(v / m) for v in (HI[0] - FAR[0], HI[1] - FAR[1], HI[2])); box = np.s_[j:j + k, i:i + k]
    hi = lin(np.asarray(shown().resize((k, k), Image.BOX), float) / 255).astype('f4')
    dry = np.asarray(Image.fromarray(heights().astype('f4')).resize((n, n), Image.BILINEAR)) > .7
    ok = dry[box]; s = WIDE / m
    # what a colour becomes: its light and its green's share of it, to the detailed one's light and colour; from means over 5 x 5 pixels (300 m), for the two don't lie to the pixel on each other
    def tint(c): t = c.sum(-1) + .01; return c[..., 1] / t - .35, c[..., 0] / t - .35
    def terms(c): y = np.maximum(c @ [.2126, .7152, .0722], low); g, r = (np.clip(v, *e) for v, e in zip(tint(c), ends)); return np.stack([np.ones_like(y), y, y * y, g, r, y * g, y * r], -1).astype('f4')
    q = k // 5 * 5; small = lambda v: v[:q, :q].reshape(q // 5, 5, q // 5, 5, -1).mean((1, 3)); whole = small(ok.astype('f4'))[..., 0] > .95; A, B = small(far[box])[whole], small(hi)[whole]
    low = np.percentile(A @ [.2126, .7152, .0722], 2); ends = [np.percentile(v, (3, 97)) for v in tint(A)]      # (no colour further out than what was learnt from: it made green blots of the darkest woods)
    T = terms(A); W = 1 / (B @ [.2126, .7152, .0722] + .02)[:, None] ** 2; W /= W.mean(); M = np.linalg.solve(T.T @ (T * W) + 1e-3 * np.eye(T.shape[1]), T.T @ (B * W))      # (as a share of its light: else the roofs decide and the woods come out pale)
    dark = np.argsort(A @ [.2126, .7152, .0722])[:len(A) // 10]; top = A.max(0); print(f'learnt from {len(A)} places: off by {np.abs(T @ M - B).mean():.3f} of light, before {np.abs(A - B).mean():.3f}; the darkest tenth', *(f'{v:.3f}' for v in (T @ M)[dark].mean(0)), 'should be', *(f'{v:.3f}' for v in B[dark].mean(0)), 'was', *(f'{v:.3f}' for v in A[dark].mean(0)))
    dryf = dry.astype('f4'); c = np.maximum(blur(dryf, 2), 1e-3)[..., None]; mean = np.where(dryf[..., None] > 0, np.stack([blur(far[..., e] * dryf, 2) for e in range(3)], -1) / c, far); y = mean @ np.array([.2126, .7152, .0722], 'f4')
    to = terms(np.minimum(mean, top)) @ M * np.minimum(y / low, 1)[..., None] + np.maximum(mean - top, 0) + (far - mean) * .85      # (the mapping for the colour round about, the photograph's own detail kept on it)
    def local(a, w): c = np.maximum(blur(w.astype('f4'), s), 1e-6)[..., None]; return np.stack([blur(a[..., e] * w, s) for e in range(a.shape[-1])], -1) / c
    light = lambda v: v @ np.array([[.2126], [.7152], [.0722]], 'f4'); rest = np.log(np.clip(local(light(hi), ok) / local(light(to[box]), ok), .6, 1.6)); sure = blur(ok.astype('f4'), s) > .15; ring = np.zeros((n, n), bool); inner = np.zeros((k, k), bool); inner[2:-2, 2:-2] = True; ring[box] = ~inner & sure; dist, (a, b) = edt(~ring, return_indices=True)
    S = np.zeros((n, n, 1), 'f4'); S[box] = rest; v = S[a[::4, ::4], b[::4, ::4]]; S = np.stack([np.asarray(Image.fromarray(blur(v[..., e], 1000 / m / 4, mode='nearest')).resize((n, n), Image.BILINEAR)) for e in range(1)], -1)      # (slow blurs: on every fourth pixel)
    x = (np.arange(n) + .5) * m; ex, ez = (np.maximum(np.maximum(HI[e] - FAR[e] - x, x - (HI[e] - FAR[e] + HI[2])), 0) for e in (0, 1)); d = np.hypot(*np.meshgrid(ex, ez)); fade = lambda r: 1 - (t := np.clip(d / r, 0, 1)) * t * (3 - 2 * t)
    wet = np.clip(blur(dryf, 1), 0, 1) * dryf
    new = (to * np.exp(S * fade(NEAR)[..., None]) - far)      # (the remainder: lighter or darker, never another colour)
    new = far + new * (fade(FADE) * wet)[..., None]
    o = (srgb(np.clip(new, 0, 1)) * 255 + .5).clip(0, 255).astype('u1'); Image.fromarray(o).save(R / D / 'far.jpg', quality=90, subsampling=0, optimize=True)
    o = lin(o / 255.); e = round(1500 / m)      # how the two compare in a strip either side of each border
    for name, A, B in (('north', np.s_[j - e:j, i:i + k], np.s_[:e, :]), ('south', np.s_[j + k:j + k + e, i:i + k], np.s_[-e:, :]), ('west', np.s_[j:j + k, i - e:i], np.s_[:, :e]), ('east', np.s_[j:j + k, i + k:i + k + e], np.s_[:, -e:])):
        long = name in ('north', 'south'); cut = lambda v: np.array_split(v, 8, 1 if long else 0); lit = lambda v, w: (v @ [.2126, .7152, .0722])[w].mean() if w.mean() > .2 else np.nan
        was, now = ([lit(a, p) / lit(b, q) for a, p, b, q in zip(cut(v[A]), cut(dry[A]), cut(hi[B]), cut(ok[B]))] for v in (far, o))
        print(f'{name:6} outside / inside, as light: was {lit(far[A], dry[A]) / lit(hi[B], ok[B]):.2f}, now {lit(o[A], dry[A]) / lit(hi[B], ok[B]):.2f}; by eighths, was', *(f'{v:.2f}' for v in was), ' now', *(f'{v:.2f}' for v in now))


if __name__ == '__main__': main()
