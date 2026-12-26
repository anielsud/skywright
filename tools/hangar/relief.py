#!/usr/bin/env python3
"""The hangar's wall pictures as they are drawn: each colour picture (<name>_<px>_c.webp) with the relief of its normal picture (_n) laid in, lit from above as the lamps light the walls
as <name>_<px>_w.webp. The floor's stays as it is: its mean, linear, is printed for kern/rooms.h MEAN.
  python3 tools/hangar/relief.py      (after bake.py, which leaves the _c and _n pictures in tools/hangar/pictures)"""
import os
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../assets/hangar'); SRC = os.path.join(HERE, 'pictures')
RELIEF = 0.55   # how deep
SIZES = {'cladding': (512, 1024), 'door': (512, 1024), 'plate': (256, 512), 'plywood': (256, 512), 'block': (512, 1024), 'apron': (512, 1024), 'rubber': (256, 512)}

def embossed(c, n):
    s = (1 + RELIEF * (n[..., 1] / 255 * 2 - 1)).astype(np.float32) + (0.25 * RELIEF * (n[..., 2] / 255 * 2 - 1.8)).astype(np.float32)
    return np.clip(np.rint(c * np.maximum(s, np.float32(0.2))[..., None]), 0, 255).astype(np.uint8)

if __name__ == '__main__':
    pic = lambda f: np.asarray(Image.open(os.path.join(SRC, f)).convert('RGB'))
    for name, sizes in SIZES.items():
        for px in sizes:
            c, n = pic(f'{name}_{px}_c.webp'), pic(f'{name}_{px}_n.webp')
            if n.shape != c.shape: n = np.asarray(Image.fromarray(n).resize((c.shape[1], c.shape[0]), Image.BILINEAR))
            want = embossed(c, n); f = os.path.join(OUT, f'{name}_{px}_w.webp'); Image.fromarray(want).save(f, quality=90, method=6)
            err = np.asarray(Image.open(f).convert('RGB')).astype(float) - want; print(name, px, os.path.getsize(f), 'bytes, off by', round(float(np.sqrt((err ** 2).mean())), 2), 'of 255 (rms), its mean by', round(float(np.abs(err.mean((0, 1))).max()), 2))
    for px in (1024, 2048):
        x = np.asarray(Image.open(os.path.join(OUT, f'floor_{px}_c.webp')).convert('RGB').resize((16, 16), Image.BOX)) / 255; print('floor', px, np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).mean((0, 1)).tolist())
