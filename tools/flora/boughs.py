"""Whole branches with their leaves at true size, painted into the lower third of the vegetation atlas (#1013).

    python3 tools/flora/boughs.py [--look OUT.png]

A bough lies along x: it leaves its limb at the left, its tip is at the right. SCALE is how many metres the picture is long, so a leaf comes out as large as it is
(tools/models/plants.mjs hangs them at that size). Everything else in the atlas is left as it is: build_atlas.py makes that. The rectangles are src/floraBiome.js REG's.
"""
import io, math, os, subprocess, sys
import turf  # (beside this file)
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_atlas import dilate_rgb

OUT = 'assets/flora'
REG = {'locust': (0, 2048, 512, 448), 'lobed': (512, 2048, 512, 512), 'oval': (1024, 2048, 512, 512), 'oak': (1536, 2048, 512, 512)}
W, H = 2048, 3072
SS = 4  # (painted this much larger, then made small)


class Paint:
    def __init__(s, w, h, metres, seed):
        s.w, s.h, s.k = w, h, w * SS / metres; s.im = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0)); s.d = ImageDraw.Draw(s.im); s.R = np.random.default_rng(seed); s.H = h / w * metres
    def px(s, p): return (p[0] * s.k, (s.H / 2 - p[1]) * s.k)
    def wood(s, a, b, r0, r1, col):
        d = np.subtract(b, a); n = np.array([-d[1], d[0]]) / (np.hypot(*d) + 1e-9); s.d.polygon([s.px(np.add(a, n * r0)), s.px(np.add(b, n * r1)), s.px(np.subtract(b, n * r1)), s.px(np.subtract(a, n * r0))], fill=tuple(int(c) for c in col) + (255,))
    def leaf(s, p, a, l, w, col):
        """one blade, l long and w wide, from its stalk at p; the half towards the light a little lighter"""
        c, q = math.cos(a), math.sin(a); T = np.linspace(0, 1, 7); half = [w / 2 * math.sin(math.pi * t ** .8) for t in T]; at = lambda t, e: s.px((p[0] + c * t * l - q * e, p[1] + q * t * l + c * e))
        for side, k in ((1, 1.07), (-1, .9)): s.d.polygon([at(t, side * h) for t, h in zip(T, half)] + [at(1, 0), at(0, 0)], fill=tuple(int(min(255, v * k)) for v in col) + (255,))


def curve(R, p, a, l, n, bend, wob=.12):
    P = [np.array(p, float)]; A = [a]
    for _ in range(n): a += bend / n + R.normal(0, wob); P.append(P[-1] + np.array([math.cos(a), math.sin(a)]) * l / n); A.append(a)
    return P, A


def locust(w, h, metres, seed=3):
    """Honey locust: feathery leaves some 20 cm long, a dozen pairs of blades 3 cm long on each, in sprays along every twig; light, and full of holes"""
    s = Paint(w, h, metres, seed); R = s.R; leaves = []; wood = []
    P, A = curve(R, (0, 0), 0, metres * .82, 9, .1, .07); r = lambda t: .016 * (1 - t) + .003
    for k in range(9): wood.append((P[k], P[k + 1], r(k / 9), r((k + 1) / 9)))
    twigs = [(P[k], A[k], 1.) for k in range(9, 10)]
    for k in range(1, 9):
        for side in ((1,) if k % 2 else (-1,)) if k < 7 else (1, -1):
            t = k / 9; L = (s.H * .5 - .16) * math.sin(math.pi * min(1, .2 + t * .72)) ** .6 * R.uniform(.72, 1.); a = A[k] + side * R.uniform(.7, 1.05); Q, B = curve(R, P[k], a, L / max(.6, abs(math.sin(a))), 5, -side * .35, .1)
            for j in range(5): wood.append((Q[j], Q[j + 1], .006 * (1 - j / 6), .006 * (1 - (j + 1) / 6)))
            twigs += [(Q[j], B[j], .75 + .3 * j / 5) for j in range(1, 6) if j != 2 or R.random() < .7]
    for p, a, big in twigs:  # a tuft: its leaves close together, light or dark as one, and air before the next
        tuft = R.random()
        for side in (-1, 1, -1, 1, R.choice([-1, 1])): leaves.append((np.asarray(p) + R.normal(0, .012, 2), a + side * R.uniform(.15, .95), R.uniform(.14, .23) * big, .7 * tuft + .3 * R.random()))
    leaves += [(p + R.normal(0, .02, 2), a + R.uniform(-1.4, 1.4), R.uniform(.15, .22), R.random()) for p, a in zip(P[2:], A[2:]) for _ in range(2)]
    leaves.sort(key=lambda q: q[3])
    for (p, a, l, z) in leaves[:len(leaves) // 3]: frond(s, p, a, l, .34 + .5 * z)
    for a, b, r0, r1 in wood: s.wood(a, b, r0, r1, (74, 62, 48))
    for (p, a, l, z) in leaves[len(leaves) // 3:]: frond(s, p, a, l, .42 + .85 * z)
    return s.im.resize((w, h), Image.LANCZOS)


def frond(s, p, a, l, light):
    """a leaf of many blades either side of its stalk, its end hanging a little"""
    R = s.R; n = 10; P, A = curve(R, p, a, l, n, R.normal(0, .5), .02); base = np.array([122, 148, 58]) * light * R.uniform(.9, 1.1) * np.array([R.uniform(.92, 1.14), 1, R.uniform(.8, 1.05)])
    for k in range(n): s.wood(P[k], P[k + 1], .0022, .0022, base * .7)
    for k in range(1, n + 1):
        for side in (-1, 1): s.leaf(P[k], A[k] + side * R.uniform(.95, 1.35), R.uniform(.028, .038) * (1 - .35 * abs(k / n - .45)), .0145, base * R.uniform(.85, 1.15))


# a blade's outline from its stalk to its tip: (how far along, how far out to one side), shares of its length
BLADE = {
    'lobed': [(.0, .02), (.05, .2), (-.02, .42), (.2, .36), (.32, .56), (.42, .34), (.56, .4), (.62, .16), (.8, .14), (1., 0)],  # plane, maple: five points
    'oval': [(.0, .04), (.05, .26), (.2, .39), (.42, .4), (.65, .29), (.85, .13), (1., 0)],  # linden, pear: a heart with a drawn out tip
    'oak': [(.0, .02), (.15, .1), (.2, .3), (.3, .32), (.34, .1), (.48, .1), (.52, .36), (.64, .34), (.66, .1), (.78, .09), (.84, .2), (.9, .08), (1., 0)],  # pin oak: narrow lobes, deep bays
}


def blade(s, p, a, l, shape, col, fold):
    """one leaf from its stalk at p along a; fold: how much of its far half is seen; the two halves catch the light differently, a pale rib between"""
    c, q = math.cos(a), math.sin(a); B = BLADE[shape]; at = lambda t, e: s.px((p[0] + c * t * l - q * e * l, p[1] + q * t * l + c * e * l))
    for side, k, f in ((1, 1.12, 1), (-1, .84, fold)): s.d.polygon([at(t, side * e * f) for t, e in B] + [at(0, 0)], fill=tuple(int(max(0, min(255, v * k))) for v in col) + (255,))
    s.wood(np.add(p, 0), np.add(p, (c * l * .9, q * l * .9)), l * .012, l * .004, np.minimum(255, np.asarray(col) * 1.25))


def broad(w, h, metres, seed, shape, size, base, many, twigs_=8):
    """A branch of broad leaves: tufts of them along its twigs, each tuft light or dark as one, and air between the tufts that is still there when the picture is small"""
    s = Paint(w, h, metres, seed); R = s.R; wood = []; tufts = []; P, A = curve(R, (0, 0), 0, metres * .8, twigs_ + 1, .12, .1); r = lambda t: .018 * (1 - t) + .004; n = twigs_ + 1
    for k in range(n): wood.append((P[k], P[k + 1], r(k / n), r((k + 1) / n)))
    for k in range(1, n):
        for side in ((1,) if k % 2 else (-1,)) if k < n - 2 else (1, -1):
            t = k / n; L = (s.H * .5 - size * 1.3) * math.sin(math.pi * min(1, .22 + t * .7)) ** .6 * R.uniform(.78, 1.); a = A[k] + side * R.uniform(.7, 1.05); Q, B = curve(R, P[k], a, L / max(.6, abs(math.sin(a))), 4, -side * .35, .12)
            for j in range(4): wood.append((Q[j], Q[j + 1], .008 * (1 - j / 5), .008 * (1 - (j + 1) / 5)))
            tufts += [(Q[j], B[j]) for j in range(1, 5)]
            if R.random() < .7: e = B[2] + side * R.uniform(.5, .9); u = Q[2] + np.array([math.cos(e), math.sin(e)]) * L * .33; wood.append((Q[2], u, .005, .003)); tufts.append((u, e))
    tufts += [(P[k], A[k] + R.uniform(-.8, .8)) for k in range(3, n + 1)]; order = [(R.random(), t) for t in tufts]; order.sort(key=lambda q: q[0]); half = len(order) // 2
    def tuft(z, p, a):
        L = sorted(((R.uniform(-1.5, 1.5), R.random()) for _ in range(many)), key=lambda q: q[1])
        for turn, x in L:
            k = (.38 + .55 * z) * (.72 + .5 * x); col = np.asarray(base) * k * np.array([R.uniform(.88, 1.18), 1, R.uniform(.75, 1.1)]); d = a + turn; q = np.asarray(p) + np.array([math.cos(d), math.sin(d)]) * size * R.uniform(.05, .35) + R.normal(0, size * .1, 2); blade(s, q, d + R.uniform(-.5, .5), size * R.uniform(.72, 1.12), shape, col, R.uniform(.45, 1))
    for z, (p, a) in order[:half]: tuft(z, p, a)
    for a, b, r0, r1 in wood: s.wood(a, b, r0, r1, (82, 70, 56))
    for z, (p, a) in order[half:]: tuft(z, p, a)
    return s.im.resize((w, h), Image.LANCZOS)


SCALE = {'locust': 2.7, 'lobed': 2.6, 'oval': 2.2, 'oak': 2.4}
MADE = {'locust': locust, 'lobed': lambda w, h, m: broad(w, h, m, 11, 'lobed', .16, (104, 138, 52), 6), 'oval': lambda w, h, m: broad(w, h, m, 12, 'oval', .105, (100, 136, 54), 8), 'oak': lambda w, h, m: broad(w, h, m, 13, 'oak', .145, (96, 130, 50), 7)}


def tall(im, k): t = Image.new('RGBA', (W // k, H // k), (0, 0, 0, 0)); t.paste(im, (0, 0)); return t


def main():
    BASE = 'edbbc61cc'; at, small = (Image.open(io.BytesIO(subprocess.run(['git', 'show', f'{BASE}:{OUT}/foliage_{n}.webp'], capture_output=True, check=True).stdout)).convert('RGBA') for n in (2048, 1024))  # (always from the atlas as it was before these: packed again and again it would wear out)
    at, small = tall(at, 1), tall(small, 2); sheet = Image.new('RGBA', (2048, 1024), (150, 165, 190, 255))
    for n, (k, (x, y, w, h)) in enumerate(REG.items()):
        im = MADE[k](w, h, SCALE[k]); a = np.asarray(im).copy(); print(k, 'covers', round(float((a[..., 3] > 127).mean()), 2)); at.paste(dilate_rgb(im), (x, y)); q = im.resize((w // 2, h // 2), Image.LANCZOS); small.paste(dilate_rgb(q), (x // 2, y // 2))
        sheet.alpha_composite(im.resize((w, h)), (x, y - 2048))
    for k, im in turf.pictures().items(): x, y, w, h = turf.REG[k]; im = Image.fromarray((im * 255 + .5).astype(np.uint8)); at.paste(im, (x, y)); small.paste(dilate_rgb(im.resize((w // 2, h // 2), Image.LANCZOS)), (x // 2, y // 2))  # (grass, flowers, ferns)
    if '--look' in sys.argv: sheet.convert('RGB').save(sys.argv[sys.argv.index('--look') + 1])
    for size, im in ((2048, at), (1024, small)):
        png = f'{OUT}/.f{size}.png'; im.save(png); subprocess.run(['cwebp', '-quiet', '-q', '92', '-alpha_q', '100', '-exact', png, '-o', f'{OUT}/foliage_{size}.webp'], check=True); os.remove(png); print(size, os.path.getsize(f'{OUT}/foliage_{size}.webp'))


if __name__ == '__main__': main()
