#!/usr/bin/env python3
"""What stands about in a mountain village of the Jungfrau: yellow signposts for walkers, a trough with running water, benches and picnic tables, tubs of geraniums, the green box for what dogs leave, firewood under its
roof, flags, a café's table under its parasol, a post box, a bus stop, a board with the paths on it, snow poles, wrapped hay, bicycles. Paints what is written or drawn on them, and their leaves and blossoms, fetches the
scans and photographs they are made of (Poly Haven, CC0), and has Blender build and bake them (village.py): tools/models/made/street/alp.glb, a node each, and the one picture they all wear, tex/alpstreet.webp.

  python3 tools/models/street/alp.py [--look FILE.png: also pictures of them all, to look at] [--size 2048]
  node --import ./tools/test/node/setup.mjs tools/models/bake.mjs places        then: puts the shapes into the game's file of models (furniture.mjs)

Where they are put: kern/people.h village. A shape can be changed in a 3D tool instead (made/README.md)."""
import json, math, subprocess, urllib.request
from concurrent.futures import ThreadPoolExecutor
import os, sys, time
import numpy as np
from PIL import Image
import make
from make import kit, Art, rgb, ROOT
RED, GREEN, YELLOW = 0xb3222a, 0x2f5a34, 0xf2c200

def arts():
    R = np.random.default_rng(5)
    # the walkers' signs: where to, and how long it takes on foot
    for k, (t, h, t2, h2) in enumerate((('Wengen', '1 h 30', 'Kleine Scheidegg', '3 h 45'), ('Trümmelbach', '45 min', 'Stechelberg', '1 h 30'), ('Mürren', '2 h 15', 'Grütschalp', '1 h 40'), ('Bahnhof', '10 min', 'Staubbach', '15 min'))):
        s = Art(f'way{k}', 0, 0, .72, .17, YELLOW, .5, dirt=.7, k=2.6)
        for y, a, b in ((.122, t, h), (.052, t2, h2)):
            for x, q, w in ((.05, a, 0), (.5, b, 0)): f = make.kit.ImageFont.truetype(kit.FONT, round(.032 * s.q / .72), index=1); c = s.px(x, y); s.put(s._m(lambda d, c=c, q=q, f=f: d.text(c, q, font=f, fill=255, anchor='lm')), 0x16150f)
        s.put(s.box(0, .083, .64, .086), 0x6a5600)
    s = Art('robi', 0, 0, .42, .95, GREEN, .5, dirt=1.1, k=2.); s.put(s.box(.05, .5, .37, .58, .01), 0x101512, h=-.02); s.put(s.box(.07, .64, .35, .86, .01), 0xeceae2, h=.001); d = [(.13, .7), (.15, .78), (.24, .785), (.28, .82), (.31, .79), (.285, .765), (.27, .7), (.25, .7), (.245, .735), (.17, .735), (.155, .7)]; s.put(s.poly(*d), 0x20261f); s.seam((.03, .45), (.39, .45)); s.seam((.03, .05), (.39, .05)); s.put(s.disc(.34, .25, .012), 0xb0b0a8)
    s = Art('post', 0, 0, .5, .62, YELLOW, .4, dirt=.9, k=2.2); s.put(s.box(.06, .46, .44, .5, .008), 0x17150c, h=-.02); s.put(s.text(.25, .39, .045, 'BRIEFE'), 0x17150c); s.put(s.box(.1, .1, .4, .3, .006), 0xf4f2ec, h=.001); [s.put(s.box(.13, y, .37, y + .006), 0x5a5a58) for y in (.14, .17, .2, .23)]; s.put(s.box(.13, .26, .3, .275), 0x17150c)
    s = Art('stop', 0, 0, .46, .46, 0x1d4f8c, .4, dirt=.6, k=2.2); s.put(s.box(.02, .02, .44, .44, .03), 0xf2f1ec); s.put(s.box(.04, .04, .42, .42, .02), 0x1d4f8c); s.put(s.box(.12, .12, .34, .34, .03), 0xf2f1ec); s.put(s.box(.145, .22, .315, .31, .01), 0x1d4f8c); s.put(s.disc(.165, .115, .022), 0xf2f1ec); s.put(s.disc(.295, .115, .022), 0xf2f1ec); s.put(s.box(.15, .15, .185, .17), 0x1d4f8c); s.put(s.box(.275, .15, .31, .17), 0x1d4f8c)
    s = Art('times', 0, 0, .4, .6, 0xf1efe8, .4, dirt=.6, k=2.2); s.put(s.box(.03, .5, .37, .57), YELLOW); s.put(s.text(.2, .535, .028, 'Lauterbrunnen'), 0x17150c); [s.put(s.box(.04 + .115 * c, y, .04 + .115 * c + R.uniform(.04, .09), y + .007), 0x4a4a48) for c in range(3) for y in np.arange(.04, .47, .021)]
    # the paths, on a board: green below, rock and snow above, the ways up in red and yellow
    s = Art('map', 0, 0, 1.6, 1., 0x7fa05a, .5, dirt=.6, k=1.7); X = s.x0 + (np.arange(s.W) + .5) / s.q; Y = (s.y1 - (np.arange(s.H) + .5) / s.q)[:, None]; n = s.noise(.12) * .09; r = .6 + .18 * np.abs(np.sin(X * 5.2 + .6)) + .06 * np.abs(np.sin(X * 17)); s.put(Y > r + n, 0xa7cbe4); s.put((Y > r - .22 + n * 2) & (Y <= r + n), 0x9a958c); s.put((Y > r - .09 + n) & (Y <= r + n), 0xf3f5f6); s.put((Y < .34 + n * 2) & (s.noise(.05) > .5), 0x4d7440)
    s.put(s.line(.012, (0, .1), (.4, .16), (.8, .13), (1.2, .2), (1.6, .18)), 0x3f86b8); s.put(s.line(.008, (.3, .14), (.42, .3), (.36, .4), (.5, .5)), 0xc82a22); s.put(s.line(.008, (.8, .14), (.95, .26), (.86, .36), (1.05, .44), (1.2, .4)), 0xe8b800); s.put(s.line(.008, (1.2, .2), (1.3, .36), (1.42, .42)), 0xc82a22); s.put(s.box(.5, .9, 1.1, .97, .01), 0xf5f3ea); s.put(s.text(.8, .935, .034, 'LAUTERBRUNNENTAL'), 0x2a2620)
    for x, y in ((.3, .14), (.8, .14), (1.2, .2), (.5, .5), (1.05, .44), (1.42, .42)): s.put(s.disc(x, y, .014), 0xffffff); s.put(s.disc(x, y, .009), 0x222222)
    s = Art('menu', 0, 0, .52, .74, 0x25282a, .9, dirt=.3, k=2.4); s.col *= (.85 + .3 * s.noise(.12) + .1 * s.noise(.02))[..., None]; [s.put(s.text(x, y, z, t), 0xe9e6dc, a=.86) for x, y, z, t in ((.26, .66, .034, 'Heute'), (.2, .56, .022, 'Rösti'), (.45, .56, .02, '18.-'), (.2, .49, .022, 'Älplermagronen'), (.45, .49, .02, '19.-'), (.2, .42, .022, 'Raclette'), (.45, .42, .02, '22.-'), (.2, .35, .022, 'Apfelkuchen'), (.45, .35, .02, '7.50'), (.26, .22, .026, 'Sonnenterrasse'))]; s.put(s.line(.005, (.12, .62), (.26, .615), (.4, .622)), 0xe9c24a); s.put(s.line(.005, (.14, .17), (.26, .175), (.38, .168)), 0xd98a7a)
    s = Art('swiss', 0, 0, 1.4, 1.4, 0xd01c1f, .8, dirt=.35, k=1.); s.put(s.box(.57, .26, .83, 1.14), 0xf4f3ef); s.put(s.box(.26, .57, 1.14, .83), 0xf4f3ef)
    s = Art('snowpole', 0, 0, .15, 2., 0xe8542a, .6, dirt=.9, k=1.); s.put(s.box(0, 1.5, .15, 1.72), 0xf3f2ee); s.put(s.box(0, .9, .15, 1.12), 0xf3f2ee)

def leaves(out):
    """a geranium's leaf, three of them: round, scalloped, a darker ring in it, its veins; and heads of blossom, red and pink. Each fills its square (no holes in it: the shape's edge is the leaf's)"""
    n = 512; Y, X = np.mgrid[0:n, 0:n] / n * 2 - 1.; r, t = np.hypot(X, Y), np.arctan2(Y, X); R = np.random.default_rng(6); soft = lambda q: make.gaussian_filter(R.standard_normal((n, n)), q, mode='wrap')
    for k, (dark, light) in enumerate(((0x35581f, 0x6d9440), (0x2f5220, 0x5d8a3a), (0x456524, 0x86a24e))):
        nz = soft(9); nz /= nz.std(); fine = soft(1.4); fine /= fine.std(); vein = np.zeros((n, n))
        for q in range(7): a = (q - 3) * .82 + .1 * k; d = np.abs(((t - a + np.pi) % (2 * np.pi)) - np.pi) * r; vein = np.maximum(vein, np.exp(-(d / .014) ** 2) * (1 - r * .75)); [vein.__setitem__(slice(None), np.maximum(vein, .6 * np.exp(-((np.abs(((t - a - e * .30 * (r - .3)) + np.pi) % (2 * np.pi) - np.pi) * r) / .011) ** 2) * (r > .34) * (1 - r * .8))) for e in (-1, 1)]
        m = np.clip(.42 + .2 * r + .1 * nz + .06 * fine + .1 * np.cos(t * 7) * r, 0, 1); ring = np.exp(-((r - .56 - .04 * np.cos(t * 7)) / .11) ** 2) * .34; c = rgb(dark) * (1 - m[..., None]) + rgb(light) * m[..., None]; c = c * (1 - ring[..., None] * .8) + rgb(0xa9be78) * (vein[..., None] * .5) * 1 - c * vein[..., None] * .25; c *= (1 - .22 * np.clip((r - .8) / .2, 0, 1))[..., None]; Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(f'{out}/leaf{k}.png')
    for k, cs in enumerate(((0xd3182a, 0xe83a3f, 0xb40d1e), (0xe05a98, 0xf3a0c4, 0xc23c7c))):
        im = np.ones((n, n, 3)) * rgb(cs[2]) * .42
        for q in range(120):  # florets, one over another, five petals each, a pale eye
            x, y, w = R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(.17, .24); t0 = R.uniform(0, 6.28); col = rgb(cs[R.integers(3)]) * R.uniform(.88, 1.1); dx, dy = X - x, Y - y; d, a = np.hypot(dx, dy) / w, np.arctan2(dy, dx) - t0; edge = .62 + .38 * np.abs(np.cos(a * 2.5)) ** .7; m = d < edge; sh = (d >= edge) & (d < edge + .22); im[sh] *= .78; s = (.72 + .36 * d + .07 * np.cos(a * 25))[m]; im[m] = col * s[:, None]; e = d < .1; im[e] = rgb(0xf6e2c0) * .85
        Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(f'{out}/bloom{k}.png')

SCANS = 'wooden_bucket_02 planter_box_01 outdoor_table_chair_set_01 wooden_picnic_table standing_chalkboard_01'.split(); PHOTOS = 'weathered_brown_planks rough_wood granular_concrete rough_concrete bark_brown_02 terry_cloth fine_grained_wood'.split()
def fetch(src):
    def get(u, to=None):
        b = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read()
        if to: os.makedirs(os.path.dirname(to), exist_ok=True); open(to, 'wb').write(b)
        return b
    def one(k, n):
        if os.path.exists(f'{src}/m/{n}/{n}.gltf' if k == 'm' else f'{src}/t/{n}_Diffuse.jpg'): return
        f = json.loads(get('https://api.polyhaven.com/files/' + n))
        if k == 't': get(f['Diffuse']['1k']['jpg']['url'], f'{src}/t/{n}_Diffuse.jpg'); return
        g = f['gltf']['1k']['gltf']; [get(v['url'], f'{src}/m/{n}/{p}') for p, v in g['include'].items() if '..' not in p and not p.startswith('/')]; get(g['url'], f'{src}/m/{n}/{n}.gltf')
    with ThreadPoolExecutor(8) as X: list(X.map(lambda a: one(*a), [('m', n) for n in SCANS] + [('t', n) for n in PHOTOS]))

def main():
    t = time.time(); arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d; src = os.path.expanduser('~/.cache/skywright-real/polyhaven'); signs = src + '/signs'; os.makedirs(signs, exist_ok=True); fetch(src); arts()
    for a in Art.ALL: a.finish(); im = Image.fromarray(np.round(np.clip(a.out[0], 0, 1) * 255).astype(np.uint8)); im.resize((im.width * 2, im.height * 2), Image.LANCZOS).save(f'{signs}/{a.name}.png')
    leaves(signs); glb = f'{ROOT}/tools/models/made/street/alp.glb'; png = src + '/alpstreet.png'; blender = arg('--blender', '/Applications/Blender.app/Contents/MacOS/Blender'); size = arg('--size', '2048')
    r = subprocess.run([blender, '-b', '--factory-startup', '--python-exit-code', '1', '--python', os.path.join(make.HERE, 'village.py'), '--', src, signs, glb, png, size, arg('--look', '')], capture_output=True, text=True); print('\n'.join(l for l in r.stdout.splitlines() if l.startswith(('THING', 'light', 'on the'))))
    if r.returncode: raise SystemExit(r.stdout[-1500:] + r.stderr[-3000:])
    out = f'{ROOT}/tex/alpstreet.webp'; Image.open(png).convert('RGB').save(out, quality=86, method=6); print(size, os.path.getsize(out) // 1024, 'KB of picture,', os.path.getsize(glb) // 1024, f'KB of shapes, {time.time() - t:.0f} s')

if __name__ == '__main__': main()
