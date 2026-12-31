#!/usr/bin/env python3
"""The race circuit's buildings (#1003): their shapes (tools/models/made/raceway/<piece>.glb: near, mid, far) and the pictures they all wear (assets/traffic/raceway*.webp), made as the trains' are (tools/models/trains/make.py, whose kit this is).

  python3 tools/models/raceway/make.py [--look DIR: write them there, for look.py]
  node --import ./tools/test/node/setup.mjs tools/models/bake.mjs places        then: puts the shapes into the game's file of models"""
import os, sys, time, multiprocessing as mp
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '..', 'trains')]
import kit; kit.S = 64
import paint, shapes
from kit import Art
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
def finished(k): return Art.ALL[k].finish().out
def main():
    t = time.time(); look = sys.argv[sys.argv.index('--look') + 1] if '--look' in sys.argv else None; glbs, pics = look or f'{ROOT}/tools/models/made/raceway', look or f'{ROOT}/assets/traffic'; os.makedirs(glbs, exist_ok=True); paint.all_(); made = shapes.all_(); print(f'shapes {time.time() - t:.0f} s')
    with mp.get_context('fork').Pool(6) as P:
        for a, o in zip(Art.ALL, P.map(finished, range(len(Art.ALL)), 1)): a.out = o
    assert len({a.name for a in Art.ALL}) == len(Art.ALL), 'two Arts of one name'; O, at, size = kit.pack(Art.ALL); print('pictures', size, f'{time.time() - t:.0f} s')
    for k, forms in made.items(): print(k, kit.glb(f'{glbs}/{k}.glb', forms, at, size))
    for name, a in (('raceway', O[0]), ('raceway_data', O[1]), ('raceway_more', O[2])):
        im = Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)); half = im.resize((im.width // 2, im.height // 2), Image.BOX)
        for n, i in ((name, im), (name + '_half', half)) if name == 'raceway' else ((name, half),): i.save(f'{pics}/{n}.webp', **(dict(quality=90, method=6) if name == 'raceway' else dict(lossless=True, quality=60, method=4))); print(n, i.size, os.path.getsize(f'{pics}/{n}.webp') // 1024, 'KB')
    print(f'{time.time() - t:.0f} s')
if __name__ == '__main__': main()
