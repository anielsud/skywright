#!/usr/bin/env python3
"""The street vehicles' two pictures at half their size, for Low and Medium (kern/stage.h PICT: at full size they are ~70 MB of a tablet's graphics memory): again whenever tools/traffic/build.mjs
has made them.
  python3 tools/traffic/halves.py      writes assets/traffic/atlas_half.webp, data_half.webp"""
from pathlib import Path
from PIL import Image
D = Path(__file__).resolve().parents[2] / 'assets/traffic'
for name, q in (('atlas', dict(quality=88, alpha_quality=90, method=6)), ('data', dict(quality=90, method=6))):
    im = Image.open(D / f'{name}.webp'); im.load(); half = im.resize((im.width // 2, im.height // 2), Image.BOX) # (each four texels' mean, as its own smaller level would have)
    half.save(D / f'{name}_half.webp', **q); print(name, half.size, (D / f'{name}_half.webp').stat().st_size, 'bytes')
