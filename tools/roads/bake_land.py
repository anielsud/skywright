#!/usr/bin/env python3
"""The grain of open land near by, tex/roads/land_d.jpg (gfx/materials/squares_low.mat, squares_land): three greys in one picture, 1024 px, tiling, of CC0 photographs from polyhaven.com:
  red    a pale cliff, 20 m across (marble_cliff_05)      green  grass from above (grass_ground)      blue   a cliff's joints and beds (marble_cliff_04)
Each is its photograph's light and dark alone, over its own mean round about, times .25: the shader multiplies by 4, so far off, where its smaller levels are all mean, it does nothing.

  python3 tools/roads/bake_land.py DIR      (DIR holds the three <name>_diff_1k.jpg as <name>.jpg)"""
import os, sys, numpy as np
from PIL import Image
from scipy import ndimage
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tex', 'roads', 'land_d.jpg'); ch = []
for name, blur, much in (('marble_cliff_05', 90, 1.25), ('grass_ground', 60, 1.0), ('marble_cliff_04', 200, 1.0)):
    c = np.asarray(Image.open(f'{sys.argv[1]}/{name}.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32) / 255; l = (np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)) @ [.2126, .7152, .0722]
    r = l / ndimage.gaussian_filter(l, blur, mode='wrap'); r = r ** much; r /= r.mean(); print(name, 'spread', r.std().round(3)); v = np.clip(r * .25, 0, 1); ch.append(np.where(v < .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055))
Image.fromarray((np.stack(ch, -1) * 255 + .5).astype(np.uint8)).save(OUT, quality=82, subsampling=0, optimize=True); print(os.path.getsize(OUT) // 1024, 'KB')
