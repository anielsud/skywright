"""The branches of the other places' plants (#1022), painted as boughs.py paints New York's: needles, scales, small hanging leaves, large tropical ones, sagebrush. boughs.py puts them in the picture; to look at them alone:

    python3 tools/flora/needles.py --look OUT.png

Each is drawn from above, its stem along x, at its true size (SCALE: m long), with air between its side branches: painted solid, a crown of them was a green fin from across a valley."""
import math, sys
import numpy as np
from PIL import Image, ImageDraw

SCALE = {'spruce': 2.2, 'fir': 2.2, 'larch': 2.2, 'pine': 2.4, 'juniper': 1.3, 'birch': 1.9, 'tropic': 2.5, 'sage': .95}
TWIG_M = {'spruce': .5, 'fir': .5, 'larch': .5, 'pine': .6, 'juniper': .3, 'birch': .45, 'tropic': .7, 'sage': .25}  # (m a side of a twig's own picture)
GREEN = {'spruce': (74, 104, 56), 'fir': (66, 100, 60), 'larch': (128, 158, 72), 'pine': (112, 134, 66), 'juniper': (116, 130, 72), 'birch': (118, 148, 62), 'tropic': (92, 130, 48), 'sage': (158, 166, 142)}
BARK = {'spruce': (96, 72, 50), 'fir': (104, 92, 74), 'larch': (128, 98, 64), 'pine': (126, 92, 62), 'juniper': (118, 96, 74), 'birch': (84, 64, 52), 'tropic': (104, 92, 72), 'sage': (122, 108, 90)}


def hue(R, c, k, far=.1): return np.asarray(c, float) * k * np.array([R.uniform(1 - far, 1 + far * 1.3), 1, R.uniform(1 - far * 1.5, 1 + far)])


def needle(s, p, a, l, w, col): q = (p[0] + math.cos(a) * l, p[1] + math.sin(a) * l); s.wood(p, q, w / 2, w * .22, np.clip(col, 0, 255))


def coat(s, kind, P, A, light, tip=True):
    """a twig's needles, along the points P of it"""
    R = s.R; G = GREEN[kind]
    if kind in ('spruce', 'fir'):
        l, w, step, open_ = (.026, .0046, .0055, .85) if kind == 'spruce' else (.03, .0052, .0068, 1.1)
        for p, q, a in zip(P, P[1:], A[1:]):
            n = max(1, int(np.hypot(*(q - p)) / step))
            for k in range(n):
                at = p + (q - p) * k / n
                for side in (-1, 1): needle(s, at, a + side * open_ * R.uniform(.65, 1.15), l * R.uniform(.75, 1.15), w, hue(R, G, light * R.uniform(.72, 1.25)))
                if kind == 'spruce' and k % 2: needle(s, at, a + R.normal(0, .3), l, w, hue(R, G, light * 1.25))
        if tip:
            for e in (-.5, 0, .5): needle(s, P[-1], A[-1] + e, l, w, hue(R, G, light * 1.35))
    elif kind == 'larch':
        for p, q, a in zip(P, P[1:], A[1:]):
            n = max(1, int(np.hypot(*(q - p)) / .024))
            for k in range(n):
                at = p + (q - p) * (k + R.random() * .5) / n; z = light * R.uniform(.7, 1.25)
                for _ in range(11): needle(s, at, R.uniform(0, 6.283), R.uniform(.022, .038), .0044, hue(R, G, z * R.uniform(.85, 1.2)))
    elif kind == 'pine':
        for k in range(56):  # (the last hand's length of the shoot: a brush of long needles pointing outward)
            t = R.random(); at = P[-1] + (P[-2] - P[-1]) * t * .8; side = R.choice([-1, 1]); needle(s, at, A[-1] + side * abs(R.normal(0, .62 + .35 * t)), R.uniform(.13, .21), .0058, hue(R, G, light * (.62 + .6 * k / 56) * R.uniform(.85, 1.15)))
    elif kind == 'juniper':
        for p, q, a in zip(P, P[1:], A[1:]):
            n = max(1, int(np.hypot(*(q - p)) / .0065))
            for k in range(n):
                at = p + (q - p) * k / n; z = light * R.uniform(.65, 1.25); b = a + R.choice([-1, 1]) * R.uniform(.25, .8); l = R.uniform(.02, .045); needle(s, at, b, l, .0066, hue(R, G, z))
                for e in (.35, .65): needle(s, (at[0] + math.cos(b) * l * e, at[1] + math.sin(b) * l * e), b + R.choice([-1, 1]) * .6, l * .5, .0058, hue(R, G, z * 1.1))
    elif kind == 'sage':
        for p, q, a in zip(P, P[1:], A[1:]):
            n = max(1, int(np.hypot(*(q - p)) / .0055))
            for k in range(n):
                at = p + (q - p) * k / n; c = hue(R, G, light * R.uniform(.72, 1.15), .05); b = a + R.choice([-1, 1]) * R.uniform(.25, 1.); l = R.uniform(.018, .036); m = (at[0] + math.cos(b) * l * .55, at[1] + math.sin(b) * l * .55); s.wood(at, m, .0014, .0036, np.clip(c, 0, 255)); s.wood(m, (at[0] + math.cos(b) * l, at[1] + math.sin(b) * l), .0036, .0018, np.clip(c * 1.06, 0, 255))


# how a branch parts: n side branches, their angle and how long (shares of half the width by how far along), twigs on each, their length, how open
FORM = {
    'spruce': dict(n=15, ang=(.85, 1.1), twigs=8, tw=.21, tang=.7, shape=lambda t: min(1, .35 + 2.4 * t) * (1 - t) ** .55 * 1.12, bend=-.25),
    'fir': dict(n=14, ang=(.95, 1.15), twigs=7, tw=.2, tang=.8, shape=lambda t: min(1, .4 + 2.2 * t) * (1 - t) ** .5 * 1.1, bend=-.12),
    'larch': dict(n=13, ang=(.7, 1.1), twigs=6, tw=.22, tang=.6, shape=lambda t: min(1, .4 + 2 * t) * (1 - t) ** .5 * 1.1, bend=-.3),
    'pine': dict(n=9, ang=(.55, .95), twigs=3, tw=.3, tang=.65, shape=lambda t: min(1, .25 + 1.3 * t) * (1 - t * .45), bend=.3),
    'juniper': dict(n=13, ang=(.5, .95), twigs=8, tw=.2, tang=.6, shape=lambda t: min(1, .3 + 1.5 * t) * (1 - t * .4), bend=.25),
    'birch': dict(n=12, ang=(.45, .85), twigs=5, tw=.34, tang=.45, shape=lambda t: min(1, .35 + 1.5 * t) * (1 - t * .45), bend=-.5),
    'sage': dict(n=14, ang=(.4, .8), twigs=8, tw=.17, tang=.45, shape=lambda t: min(1, .3 + 1.3 * t) * (1 - t * .3), bend=.3),
}


def branch(boughs, kind, w, h, metres, seed):
    """One painted branch; its twigs and wood go into boughs.TUFTS for the close models (layout())"""
    s = boughs.Paint(w, h, metres, seed); R = s.R; F = FORM[kind]; n = F['n']; wood = []; runs = []; B = BARK[kind]; curve = boughs.curve; r = lambda t: (.014 * (1 - t) + .003) * metres / 2.2
    P, A = curve(R, (0, 0), 0, metres * (.84 if kind == 'pine' else .93), n + 1, .05, .04)
    for k in range(n + 1): wood.append((P[k], P[k + 1], r(k / (n + 1)), r((k + 1) / (n + 1))))
    runs.append((P[n - 1:], A[n - 1:], .8))
    if kind not in ('pine', 'birch'): runs.append((P[2:n], A[2:n], .55))
    for k in range(1, n + 1):
        for side in (-1, 1):
            t = (k + (.35 if side > 0 else 0)) / (n + 1.4); L = (s.H * .5 - (.17 if kind == 'pine' else .05)) * F['shape'](t) * R.uniform(.74, 1.02); a = A[k] + side * R.uniform(*F['ang']); m = 4; at = P[k] + (P[min(k + 1, n + 1)] - P[k]) * (.35 if side > 0 else 0)
            if R.random() < (.06 if kind in ('spruce', 'fir') else .13) or L < .05: continue
            Q, C = curve(R, at, a, L / max(.55, abs(math.sin(a))), m, side * F['bend'], .07); z = R.random()
            for j in range(m): wood.append((Q[j], Q[j + 1], r(t) * .5 * (1 - j / 5), r(t) * .5 * (1 - (j + 1) / 5)))
            runs.append((Q[(3 if kind == 'pine' else 1):], C[(3 if kind == 'pine' else 1):], z))
            for j in range(F['twigs']):
                u = (j + .6 + R.random() * .5) / (F['twigs'] + .6); i = min(m - 1, int(u * m)); p = Q[i] + (Q[i + 1] - Q[i]) * (u * m - i); e = (1 if j % 2 else -1); l = F['tw'] * metres / 2.2 * (1.15 - .6 * u) * R.uniform(.7, 1.1) * min(1, L / .35)
                T, D = curve(R, p, C[i + 1] + e * F['tang'] * R.uniform(.8, 1.2), l, 2, -e * .2, .08); wood.append((T[0], T[1], .003, .002)); wood.append((T[1], T[2], .002, .0015)); runs.append((T, D, min(1, max(0, z + R.normal(0, .15)))))
    runs.sort(key=lambda q: q[2]); half = len(runs) // 3; lit = lambda z: .5 + .62 * z
    def dress(run):
        Q, C, z = run
        if kind == 'birch':
            for p, q, a in zip(Q, Q[1:], C[1:]):
                for k in range(max(1, int(np.hypot(*(q - p)) / .032))): u = R.random(); side = R.choice([-1, 1]); boughs.blade(s, p + (q - p) * u + R.normal(0, .006, 2), a + side * R.uniform(.5, 1.3), R.uniform(.04, .06), 'oval', hue(R, GREEN[kind], lit(z) * R.uniform(.75, 1.2)), R.uniform(.5, 1))
        else: coat(s, kind, [np.asarray(p) for p in Q], C, lit(z))
    for q in runs[:half]: dress(q)
    for a, b, r0, r1 in wood: s.wood(a, b, r0, r1, B)
    for q in runs[half:]: dress(q)
    tips = [(q[0][-2] * .5 + q[0][-1] * .5, q[1][-1], float(q[2])) for q in runs if len(q[0]) > 1]; boughs.TUFTS[kind] = (metres, s.H, tips, [q for q in wood if q[2] > .0032])
    return s.im.resize((w, h), Image.LANCZOS)


def twig(boughs, kind, seed):
    """One leafy twig from the lower left corner to the upper right, as boughs.twig"""
    M = TWIG_M[kind]; s = boughs.Paint(256, 256, M, seed); R = s.R; at = lambda t, e=0.: np.array((M * (.05 + t * .88) - e * .7071, M * (t * .88 - .45) + e * .7071)); up = math.pi / 4; B = BARK[kind]; G = GREEN[kind]
    if kind == 'tropic':
        for a, b in zip(np.linspace(0, .5, 6), np.linspace(.1, .6, 6)): s.wood(at(a), at(b), .007, .006, B)
        L = [(R.random(), .6 * R.uniform(.55, 1), up + e * 1.45 + R.normal(0, .12)) for e in np.linspace(-1, 1, 9)]; L.sort(key=lambda q: q[0])
        for z, t, a in L: boughs.blade(s, at(t), a, R.uniform(.2, .27), 'tropic', hue(R, G, .55 + .5 * z), R.uniform(.6, 1))
        return s.im.resize((256, 256), Image.LANCZOS)
    ends = []; n = {'spruce': 6, 'fir': 7, 'larch': 4, 'pine': 2, 'juniper': 7, 'birch': 3, 'sage': 5}[kind]; main = .78 if kind == 'pine' else .97
    P = [at(t, .01 * M * math.sin(t * 7)) for t in np.linspace(0, main, 9)]; A = [up] * 9; runs = []
    for k in range(n):
        for side in (-1, 1):
            t = .1 + .68 * (k + (.5 if side > 0 else 0)) / n; l = M * .36 * (1 - t) ** .6 * R.uniform(.8, 1.1) * (.9 if kind != 'pine' else .7); runs.append((*boughs.curve(R, at(t), up + side * R.uniform(.55, .85), l, 3, -side * .25, .06), R.random()))
    runs.sort(key=lambda q: q[2])
    def dress(Q, C, z):
        if kind == 'birch':
            for p, q, a in zip(Q, Q[1:], C[1:]):
                for k in range(max(1, int(np.hypot(*(np.asarray(q) - p)) / .028))): u = R.random(); side = R.choice([-1, 1]); boughs.blade(s, np.asarray(p) + (np.asarray(q) - p) * u, a + side * R.uniform(.5, 1.2), R.uniform(.045, .062), 'oval', hue(R, G, .55 + .5 * R.random()), R.uniform(.6, 1))
        else: coat(s, kind, [np.asarray(p) for p in Q], C, .6 + .5 * z)
    for k in range(8): s.wood(P[k], P[k + 1], .0045 * M / .5 * (1 - k / 11), .0045 * M / .5 * (1 - (k + 1) / 11), B)
    for Q, C, z in runs:
        for k in range(len(Q) - 1): s.wood(Q[k], Q[k + 1], .0022 * M / .5, .0016 * M / .5, B)
        dress(Q, C, z)
    dress(P[(6 if kind == 'pine' else 1):], A[(6 if kind == 'pine' else 1):], .9)
    return s.im.resize((256, 256), Image.LANCZOS)


def birch_bark(boughs, w=256, h=512):
    """White bark, 0.5 m round and 1 m up, goes on over its edges: fine dark lines across, grey patches, and now and then a black scar where a branch was"""
    R = np.random.default_rng(9); SS = 3; im = Image.new('RGB', (w * SS, h * SS), (226, 222, 212)); d = ImageDraw.Draw(im, 'RGBA'); W, H = w * SS, h * SS
    def over(f, x, y):
        for a in (-W, 0, W):
            for b in (-H, 0, H): f(x + a, y + b)
    for _ in range(70): r, k = R.uniform(.03, .16) * W, int(R.choice([150, 176, 240])); a, c = R.uniform(.15, .5), int(R.uniform(10, 34)); over(lambda x, y: d.ellipse([x - r, y - r * a, x + r, y + r * a], fill=(k, k - 3, k - 10, c)), R.random() * W, R.random() * H)
    for _ in range(420): l, t = R.uniform(.01, .11) * W, R.uniform(1.2, 3.6); c = int(R.uniform(60, 190)); over(lambda x, y: d.ellipse([x - l, y - t, x + l, y + t], fill=(74, 66, 58, c)), R.random() * W, R.random() * H)
    for _ in range(7):
        x0, y0, l = R.random() * W, R.random() * H, R.uniform(.05, .11) * W
        for _ in range(26): e, t, c = R.normal(0, .5) * l, R.normal(0, .22) * l, int(R.uniform(90, 200)); q = l * R.uniform(.12, .4); over(lambda x, y: d.polygon([(x - q, y + q * .2), (x, y - q * .5), (x + q, y + q * .25), (x, y + q * .45)], fill=(38, 34, 32, c)), x0 + e, y0 + t + abs(e) * .35)
    return im.resize((w, h), Image.LANCZOS).convert('RGBA')


def frond(boughs, w=1024, h=512):
    """A coconut palm's leaf from above, 5 m of it along x: some sixty narrow leaflets a side, each with a pale rib, drooping towards the tip"""
    s = boughs.Paint(w, h, 5., 8); R = s.R; G = np.array((104, 128, 50), float); L = []
    for k in range(66):
        for side in (-1, 1):
            t = .1 + .89 * (k + .5 * (side > 0)) / 66; l = (.25 + .86 * math.sin(math.pi * min(1, .16 + t * .82)) ** .8) * R.uniform(.9, 1.04); L.append((R.random(), t, side, l, side * (1.15 - .62 * t + R.normal(0, .07))))
    L.sort(key=lambda q: q[0])
    for z, t, side, l, a in L:
        P, A = boughs.curve(R, (t * 4.95, 0), a, l, 5, -side * .3, .02); c = hue(R, G, .5 + .55 * z, .07); W = [.01, .019, .019, .014, .007, .001]
        for k in range(5):
            s.wood(P[k], P[k + 1], W[k], W[k + 1], c)
            if k < 4: s.wood(P[k], P[k + 1], .0035, .003, np.minimum(255, c * 1.3))
    for k in range(40): a, b = k / 40, (k + 1) / 40; s.wood((a * 4.95, 0), (b * 4.95, 0), .03 * (1 - a) + .006, .03 * (1 - b) + .006, (150, 142, 74))
    return s.im.resize((w, h), Image.LANCZOS)



def scrub(boughs, w=512, h=256, metres=1.6):
    """The Canyon's low bushes from the side (blackbrush, sagebrush), their feet on the lower edge: grey stems fanning out from the ground, each parting twice, small leaves thickest at the ends"""
    s = boughs.Paint(h, w, metres * h / w, 77); R = s.R; top = metres * h / w; runs = []; wood = []; B = (112, 98, 80)
    for k in range(25):
        u = (k + .5) / 25 * 2 - 1; a = u * 1.24 + R.normal(0, .05); l = top * (.9 - .1 * abs(u)) * R.uniform(.74, 1.); P, A = boughs.curve(R, (-.01, u * .05), a, l, 6, -u * .35, .07); z = R.random()
        for j in range(6): wood.append((P[j], P[j + 1], .0065 * (1 - j / 8), .0065 * (1 - (j + 1) / 8)))
        runs.append((P[4:], A[4:], z))
        for j in range(2, 6):
            for e in (-1, 1):
                Q, C = boughs.curve(R, P[j], A[j] + e * R.uniform(.4, .8), l * R.uniform(.2, .34) * (1.3 - j * .1), 3, -e * .4, .1); wood.append((Q[0], Q[1], .0035, .0028)); wood.append((Q[1], Q[2], .0028, .002)); runs.append((Q[1:], C[1:], min(1, max(0, z + R.normal(0, .2)))))
                T, D = boughs.curve(R, Q[1], C[1] - e * .7, l * R.uniform(.1, .18), 2, e * .2, .1); wood.append((T[0], T[1], .0025, .002)); runs.append((T, D, min(1, max(0, z + R.normal(0, .2)))))
    runs.sort(key=lambda q: q[2]); cut = len(runs) // 3; was = GREEN['sage']; GREEN['sage'] = (140, 142, 100)
    dress = lambda q: coat(s, 'sage', [np.asarray(p) for p in q[0]], q[1], (.5 + .5 * q[2]) * (.62 + .5 * min(1, max(0, q[0][-1][0]) / top)))
    for q in runs[:cut]: dress(q)
    for a, b, r0, r1 in wood: s.wood(a, b, r0, r1, B)
    for q in runs[cut:]: dress(q)
    GREEN['sage'] = was; return s.im.resize((h, w), Image.LANCZOS).transpose(Image.ROTATE_90)


if __name__ == '__main__':
    import boughs
    S = Image.new('RGBA', (2048, 1536), (150, 165, 190, 255))
    for n, k in enumerate(SCALE):
        im = boughs.MADE[k](512, 512, SCALE[k]); print(k, 'covers', round(float((np.asarray(im)[..., 3] > 127).mean()), 2)); S.alpha_composite(im, (n % 4 * 512, n // 4 * 512)); S.alpha_composite(boughs.twig(k, 31), (n * 256, 1024)); q = im.resize((64, 64), Image.BOX); S.alpha_composite(q, (n * 256, 1300)); q = im.resize((24, 24), Image.BOX); S.alpha_composite(q.resize((96, 96), 0), (n * 256 + 90, 1300))
    S.alpha_composite(frond(boughs), (1024, 1024 - 0)) if '--frond' in sys.argv else None; S.alpha_composite(birch_bark(boughs), (700, 1024)) if '--frond' in sys.argv else None
    S.convert('RGB').save(sys.argv[sys.argv.index('--look') + 1])
