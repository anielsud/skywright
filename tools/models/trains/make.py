#!/usr/bin/env python3
"""The trains' cars: their shapes (tools/models/made/trains/<car>.glb, forms near, mid, far, head and tail) and the pictures they all wear (assets/traffic/trains*.webp), painted and built here from measures and
photographs of the real ones (cars.py, mountain.py). A shape can be swapped for one made in a 3D tool: change its .glb, take its car out of ALL below, and bake.

  python3 tools/models/trains/make.py [mountain: the Jungfrau's and the Grand Canyon's, mountain.py, whose pictures are trains2*.webp] [--look DIR: write them there, and look at them with look.py] [--only CAR,CAR: with --look]
  node --import ./tools/test/node/setup.mjs tools/models/bake.mjs places        then: puts the shapes into the game's file of models

The pictures: trains.webp, colour; trains_data.webp, how far a dot leans up, how rough, how much of a metal; trains_more.webp, how much it shines by night, how far it leans along, how much of the car's own paint shows.
trains_close.webp: the dust and scratches one sees from close by, over all of them. The first is half as big for Low and Medium (trains_half.webp), the others are so for all."""
import os, sys, time, multiprocessing as mp
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit, coach, cars, mountain
from kit import Art

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
ALL = ['irt', 'bmt', 'sir', 'path', 'lirr', 'mnr', 'njt', 'amtrak', 'tram', 'airtrain', 'electric', 'diesel', 'box', 'hopper', 'tank', 'container']
MOUNTAIN = ['bls', 'bls_mid', 'zb', 'zb_mid', 'bob', 'bob_mid', 'wab', 'jb', 'blm', 'blm_goods', 'spb_loco', 'spb', 'brb_loco', 'brb', 'funicular', 're', 'swap', 'steam', 'pullman']

def close():
    """what shows from nearer than ten metres (assets/traffic/trains_close.webp, 2 m a side, over and over): dust and drops; brushed grain; scratches. Its middle grey changes nothing, so from further off, where it blurs to that, it is gone"""
    n = 1024; R = np.random.default_rng(9); F = lambda sig: (lambda a: (a - a.mean()) / a.std())(gaussian_filter(R.standard_normal((n, n)).astype(np.float32), sig, mode='wrap')); clip = lambda a: np.clip(a, 0, 1)
    dust = .5 + .045 * F(40) + .075 * F((30, 3)) + .05 * F((9, 4)) + .05 * F(2) + .05 * F(.9); drops = F(2.2); dust += .22 * clip((drops - 2.1) * 1.5) + .16 * clip(F((40, 1.3)) - 1.4)
    grain = .5 + .085 * F((.6, 26)) + .06 * F((.5, 5)) + .05 * F(.7); L = Image.new('L', (n * 2, n * 2)); d = ImageDraw.Draw(L)
    for k in range(260):
        x, y, a, l = R.uniform(0, 2 * n), R.uniform(0, 2 * n), R.normal(0, .5) if k % 4 else R.uniform(0, 3.1), R.exponential(70) + 8; q = [x, y, x + l * np.cos(a), y + l * np.sin(a)]; v = int(R.uniform(50, 220)); [d.line([q[0] + i, q[1] + j, q[2] + i, q[3] + j], fill=v, width=1 + (k % 9 == 0)) for i in (-2 * n, 0, 2 * n) for j in (-2 * n, 0, 2 * n)]
    s = np.asarray(L.resize((n, n), Image.BOX)) / 255; return np.dstack([dust - dust.mean() + .5, grain - grain.mean() + .5, s])

def finished(k): return Art.ALL[k].finish().out
def main():
    t = time.time(); look = sys.argv[sys.argv.index('--look') + 1] if '--look' in sys.argv else None; glbs, pics = look or f'{ROOT}/tools/models/made/trains', look or f'{ROOT}/assets/traffic'; os.makedirs(glbs, exist_ok=True)
    far = 'mountain' in sys.argv[1:]; mod, pic = (mountain, 'trains2') if far else (cars, 'trains'); some = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv and look else MOUNTAIN if far else ALL; kit.S = 90 if far else kit.S; coach.under(); far and mountain.under(); made = {k: getattr(mod, k)() for k in some}; far or made.update(cars.OTHER)
    with mp.get_context('fork').Pool(6) as P:
        for a, o in zip(Art.ALL, P.map(finished, range(len(Art.ALL)), 1)): a.out = o
    assert len({a.name for a in Art.ALL}) == len(Art.ALL), 'two Arts of one name'; O, at, size = kit.pack(Art.ALL); print('pictures', size, f'{time.time() - t:.0f} s')
    for k, forms in made.items(): print(k, kit.glb(f'{glbs}/{k}.glb', forms, at, size))
    for name, a, q in ((pic, O[0], 90), (pic + '_data', O[1], 90), (pic + '_more', O[2], 90)):
        im = Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)); half = im.resize((im.width // 2, im.height // 2), Image.BOX)
        for n, i in ((name, im), (name + '_half', half)) if name == pic else ((name, half),): i.save(f'{pics}/{n}.webp', **(dict(quality=q, method=6) if name == pic else dict(lossless=True, quality=60, method=4))); print(n, i.size, os.path.getsize(f'{pics}/{n}.webp') // 1024, 'KB')
    if far: return print(f'{time.time() - t:.0f} s')
    Image.fromarray(np.round(np.clip(close(), 0, 1) * 255).astype(np.uint8)).save(f'{pics}/trains_close.webp', quality=88, method=6); print('trains_close', os.path.getsize(f'{pics}/trains_close.webp') // 1024, 'KB'); print(f'{time.time() - t:.0f} s')

if __name__ == '__main__': main()
