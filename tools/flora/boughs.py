"""Whole branches with their leaves at true size, painted into the lower half of the vegetation atlas (#1013; needles.py: the other places', #1022).

    python3 tools/flora/boughs.py [--look OUT.png]

A bough lies along x: it leaves its limb at the left, its tip is at the right. SCALE is how many metres the picture is long, so a leaf comes out as large as it is
(tools/models/plants.mjs hangs them at that size). Everything else in the atlas is left as it is: build_atlas.py makes that. The rectangles are src/floraBiome.js REG's.
"""
import io, json, math, os, subprocess, sys
import turf, needles  # (beside this file)
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_atlas import dilate_rgb

OUT = 'assets/flora'
REG = {'locust': (0, 2048, 512, 448), 'lobed': (512, 2048, 512, 512), 'oval': (1024, 2048, 512, 512), 'oak': (1536, 2048, 512, 512),
       'spruce': (0, 3072, 512, 512), 'fir': (512, 3072, 512, 512), 'larch': (1024, 3072, 512, 512), 'pine': (1536, 3072, 512, 512), 'juniper': (0, 3584, 512, 512), 'birch': (512, 3584, 512, 512), 'tropic': (1024, 3584, 512, 512), 'sage': (1536, 3584, 512, 512)}
W, H = 2048, 4096
GONE = [(0, 0, 2048, 512), (1024, 512, 512, 512), (0, 1280, 1024, 256), (1024, 1024, 512, 512), (0, 1536, 1536, 512)]  # (the old trees' leaves and bark: nothing is made of them any more)
TWIGS = {'locust': (1024, 2560), 'lobed': (1280, 2560), 'oval': (1536, 2560), 'oak': (1792, 2560),
         **{k: (256 * n, 0) for n, k in enumerate(needles.SCALE)}}  # (two a kind, one above the other, each 256 px and TWIG m: what stands by the camera is made of these, tools/models/plants.mjs twigs)
TWIG, EACH = .5, 15  # (m a side; how many to a bough)
RIND = (1536, 1536)  # (448 px square: 1 m of bark)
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
    TUFTS['locust'] = (metres, s.H, [(p, a, float(t)) for (p, a, _), t in zip(twigs, np.linspace(.2, .9, len(twigs)) )], wood)
    return s.im.resize((w, h), Image.LANCZOS)


TUFTS = {}  # (a kind's picture: its length and height in m, its tufts: where, which way, how light; its wood)


def frond(s, p, a, l, light):
    """a leaf of many blades either side of its stalk, its end hanging a little"""
    R = s.R; n = 10; P, A = curve(R, p, a, l, n, R.normal(0, .5), .02); base = np.array([122, 148, 58]) * light * R.uniform(.9, 1.1) * np.array([R.uniform(.92, 1.14), 1, R.uniform(.8, 1.05)])
    for k in range(n): s.wood(P[k], P[k + 1], .0022, .0022, base * .7)
    for k in range(1, n + 1):
        for side in (-1, 1): s.leaf(P[k], A[k] + side * R.uniform(.95, 1.35), R.uniform(.028, .038) * (1 - .35 * abs(k / n - .45)), .0145, base * R.uniform(.85, 1.15))


# a blade's outline from its stalk to its tip: (how far along, how far out to one side), shares of its length
BLADE = {
    'lobed': [(.0, .02), (.05, .2), (-.02, .42), (.2, .36), (.32, .56), (.42, .34), (.56, .4), (.62, .16), (.8, .14), (1., 0)],  # plane, maple: five points
    'tropic': [(.0, .02), (.12, .05), (.3, .14), (.55, .25), (.75, .28), (.9, .2), (.98, .08), (1., 0)],  # tropical almond: broadest towards its end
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
    TUFTS[shape, size] = (metres, s.H, [(p, a, z) for z, (p, a) in order], wood)
    return s.im.resize((w, h), Image.LANCZOS)


SCALE = {'locust': 2.7, 'lobed': 2.6, 'oval': 2.2, 'oak': 2.4, **needles.SCALE}
MADE = {'locust': locust, 'lobed': lambda w, h, m: broad(w, h, m, 11, 'lobed', .16, (104, 138, 52), 6), 'oval': lambda w, h, m: broad(w, h, m, 12, 'oval', .105, (100, 136, 54), 8), 'oak': lambda w, h, m: broad(w, h, m, 13, 'oak', .145, (96, 130, 50), 7),
        'tropic': lambda w, h, m: broad(w, h, m, 24, 'tropic', .25, needles.GREEN['tropic'], 6, 6), **{k: (lambda w, h, m, k=k, n=n: needles.branch(sys.modules[__name__], k, w, h, m, 20 + n)) for n, k in enumerate(needles.SCALE) if k != 'tropic'}}


def twig(kind, seed):
    """One leafy twig, leaves and all at true size, from the lower left corner to the upper right: its model is folded along it"""
    if kind in needles.SCALE: return needles.twig(sys.modules[__name__], kind, seed)
    s = Paint(256, 256, TWIG, seed); R = s.R; far = .6 if kind == 'locust' else .7; at = lambda t, e: (TWIG * (.05 + t * far) - e * .7071, TWIG * (t * far - .45) + e * .7071); up = math.pi / 4; L = []
    if kind == 'locust':
        for a, b in zip(np.linspace(0, .8, 9), np.linspace(.1, .9, 9)): s.wood(at(a, 0), at(b, 0), .0035, .003, (84, 76, 52))
        for t, side in [(.16, 1), (.24, -1), (.38, 1), (.47, -1), (.6, 1), (.68, -1), (.82, 1), (.84, -1), (.86, 0)]: frond(s, at(t, 0), up + side * R.uniform(.75, 1.15), R.uniform(.17, .215) * (1 - .15 * t), .45 + .5 * R.random())
    else:
        size, base, n = {'lobed': (.15, (104, 138, 52), 10), 'oval': (.1, (100, 136, 54), 15), 'oak': (.135, (96, 130, 50), 12)}[kind]
        for a, b in zip(np.linspace(0, .7, 8), np.linspace(.1, .8, 8)): s.wood(at(a, .008 * math.sin(a * 9)), at(b, .008 * math.sin(b * 9)), .004 * (1.2 - a), .004 * (1.2 - b), (92, 80, 60))
        for k in range(n):
            t = .12 + .68 * (k + .5) / n; side = 1 if k % 2 else -1; a = up + side * R.uniform(.55, 1.25) * (1 - .45 * t); stalk = size * R.uniform(.18, .42); p = at(t, 0); q = np.add(p, (math.cos(a) * stalk, math.sin(a) * stalk)); L.append((R.random(), p, q, a))
        L.append((.9, at(.78, 0), at(.84, 0), up)); L.sort(key=lambda q: q[0])
        for z, p, q, a in L: s.wood(p, q, .0017, .0014, (118, 128, 62)); blade(s, q, a + R.uniform(-.25, .25), size * R.uniform(.78, 1.1), kind, np.asarray(base) * (.5 + .36 * z) * np.array([R.uniform(.9, 1.16), 1, R.uniform(.78, 1.1)]), R.uniform(.6, 1))
    return s.im.resize((256, 256), Image.LANCZOS)


def pieces(wood):
    """the painted wood in fewer, longer pieces: the stem in three, each side twig in one"""
    runs = []
    for a, b, r0, r1 in wood:
        if runs and np.allclose(runs[-1][-1][1], a): runs[-1].append((a, b, r0, r1))
        else: runs.append([(a, b, r0, r1)])
    return [(c[0][0], c[-1][1], c[0][2], c[-1][3]) for n, run in enumerate(runs) for c in ([run[k:k + 3] for k in range(0, len(run), 3)] if n == 0 else [run])]


def layout():
    """where a bough's twigs are, for its model: [along, across (shares of its length and width), which way, how light], and its side twigs' wood -> tools/flora/twigs.json"""
    out = {}
    for k, (metres, H, tufts, wood) in TUFTS.items():
        k = k if isinstance(k, str) else k[0]; P = np.array([t[0] for t in tufts]); got = [int(np.argmax(P[:, 0]))]
        while len(got) < min(EACH, len(P)): got.append(int(np.argmax(np.min(np.hypot(*(P[:, None] - P[None, got]).transpose(2, 0, 1)), axis=1))))
        r4 = lambda *v: [round(float(x), 3) for x in v]; flat = lambda p: (p[0] / metres, -p[1] / H)
        out[k] = {'twigs': [r4(*flat(tufts[g][0]), -tufts[g][1], tufts[g][2]) for g in got], 'wood': [r4(*flat(a), *flat(b), r0, r1) for a, b, r0, r1 in pieces(wood)]}
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'twigs.json'), 'w'), separators=(',', ':'))


def rind(size=448):
    """Bark with its grain, from a photograph of 1 m of it (Poly Haven bark_brown_02, CC0: its colour by its hollows' shade), made grey and mid-bright: a tree's own colour is its model's. Goes on over its edges"""
    at = os.path.expanduser('~/.cache/skywright-real/polyhaven/t/bark_brown_02_'); d, ao = (np.asarray(Image.open(at + n + '.jpg').convert('RGB').resize((size, size), Image.LANCZOS), float) / 255 for n in ('Diffuse', 'AO')); c = d ** 2.2 * ao.mean(2, keepdims=True) ** 1.5
    g = c.mean(2, keepdims=True); c = g * .6 + c * .4; c *= .2 / c.mean((0, 1)).mean(); c = .2 * (np.maximum(c, 1e-4) / .2) ** 1.15; c *= .2 / c.mean(); return Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)).convert('RGBA')


def tall(im, k): t = Image.new('RGBA', (W // k, H // k), (0, 0, 0, 0)); t.paste(im, (0, 0)); return t


def main():
    BASE = 'edbbc61cc'; at, small = (Image.open(io.BytesIO(subprocess.run(['git', 'show', f'{BASE}:{OUT}/foliage_{n}.webp'], capture_output=True, check=True).stdout)).convert('RGBA') for n in (2048, 1024))  # (always from the atlas as it was before these: packed again and again it would wear out)
    at, small = tall(at, 1), tall(small, 2); sheet = Image.new('RGBA', (2048, 2048), (150, 165, 190, 255))
    for x, y, w, h in GONE: at.paste((0, 0, 0, 0), (x, y, x + w, y + h)); small.paste((0, 0, 0, 0), (x // 2, y // 2, (x + w) // 2, (y + h) // 2))
    for n, (k, (x, y, w, h)) in enumerate(REG.items()):
        im = MADE[k](w, h, SCALE[k]); a = np.asarray(im).copy(); print(k, 'covers', round(float((a[..., 3] > 127).mean()), 2)); at.paste(dilate_rgb(im), (x, y)); q = im.resize((w // 2, h // 2), Image.LANCZOS); small.paste(dilate_rgb(q), (x // 2, y // 2))
        sheet.alpha_composite(im.resize((w, h)), (x, y - 2048))
    layout(); im = rind(); at.paste(im, RIND); small.paste(im.resize((224, 224), Image.LANCZOS), (RIND[0] // 2, RIND[1] // 2)); sheet.alpha_composite(im, (0, 512))
    for k, (x, y) in TWIGS.items():
        for n in (0, 1): im = twig(k, 31 + n); at.paste(dilate_rgb(im), (x, y + 256 * n)); small.paste(dilate_rgb(im.resize((128, 128), Image.LANCZOS)), (x // 2, (y + 256 * n) // 2)); y < 2048 or sheet.alpha_composite(im, (x, y - 2048 + 256 * n))
    for im, x, y in ((needles.birch_bark(None), 1536, 1024), (needles.frond(sys.modules[__name__]), 0, 512), (needles.scrub(sys.modules[__name__]), 512, 1280)): at.paste(dilate_rgb(im), (x, y)); small.paste(dilate_rgb(im.resize((im.width // 2, im.height // 2), Image.LANCZOS)), (x // 2, y // 2))
    for k, im in turf.pictures().items():
        if k == 'flower': continue
        x, y, w, h = turf.REG[k]; im = Image.fromarray((im * 255 + .5).astype(np.uint8)); at.paste(im, (x, y)); small.paste(dilate_rgb(im.resize((w // 2, h // 2), Image.LANCZOS)), (x // 2, y // 2))  # (grass, flowers, ferns)
    if '--look' in sys.argv: sheet.convert('RGB').save(sys.argv[sys.argv.index('--look') + 1])
    for size, im in ((2048, at), (1024, small)):
        png = f'{OUT}/.f{size}.png'; im.save(png); subprocess.run(['cwebp', '-quiet', '-q', '92', '-alpha_q', '100', '-exact', png, '-o', f'{OUT}/foliage_{size}.webp'], check=True); os.remove(png); print(size, os.path.getsize(f'{OUT}/foliage_{size}.webp'))


if __name__ == '__main__': main()
