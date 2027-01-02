#!/usr/bin/env python3
"""What stands and lies about on New York's sidewalks: benches, hydrants, litter baskets, heaps of trash bags, flattened boxes, newspaper boxes, mailboxes, bicycles at a rack, cones, crates, manholes. Their shapes
(tools/models/made/street/street.glb, a node each) and the one picture they all wear (tex/street.webp), painted and built from measures and photographs with what the trains were made with (../trains/kit.py), so the dirt
follows the shape: under edges, in corners, down from whatever stands out. Nothing of a photograph is in them.

  python3 tools/models/street/make.py [--look FILE.png: also a picture of them all, to look at]
  node --import ./tools/test/node/setup.mjs tools/models/bake.mjs places        then: puts the shapes into the game's file of models (furniture.mjs)

Metres; x along the kerb, y up, +z to the houses (from the road); each stands on y = 0 about its middle. Where they are put: kern/people.h street."""
import os, sys, time
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'trains'))
import kit
from kit import Art, Mesh, rgb, unit
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..')); K = {}

# ---- shapes
def lathe(m, prof, art, n=10, c=1., low=None, at=(0, 0), squash=1., u=None):
    """prof: (r, y) from below; the Art once round it and up it"""
    a = kit.Art_of(art); p = np.asarray(prof, float); L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; L /= L[-1]; N = kit.round_normals(prof); rows = []
    for (r, y), l, nn in zip(prof, L, N):
        nn = np.asarray(nn, float); nn = nn if nn[0] >= 0 or r < .01 else -nn; lit = c if low is None else low + (c - low) * min(1, (y - prof[0][1]) / max(.01, prof[-1][1] - prof[0][1]) * 2); v = a.y0 + (a.y1 - a.y0) * l
        rows.append([m.v((at[0] + r * np.cos(t), y, at[1] + r * np.sin(t) * squash), unit((nn[0] * np.cos(t), nn[1], nn[0] * np.sin(t))), art, a.x0 + (a.x1 - a.x0) * k / n, v, lit) for k, t in enumerate(np.linspace(0, 2 * np.pi, n + 1))])
    m.grid(rows)
def tube(m, a, b, r, art, n=4, c=1.):
    a, b = np.asarray(a, float), np.asarray(b, float); d = unit(b - a); e = unit(np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))); f = np.cross(d, e); A = kit.Art_of(art); rows = []
    for p, y in ((a, A.y0), (b, min(A.y1, A.y0 + np.linalg.norm(b - a)))): rows.append([m.v(tuple(p + r * (e * np.cos(t) + f * np.sin(t))), tuple(e * np.cos(t) + f * np.sin(t)), art, A.x0 + (A.x1 - A.x0) * k / n, y, c) for k, t in enumerate(np.linspace(0, 2 * np.pi, n + 1))])
    m.grid(rows)
ROUND, UP = 2.07, .8  # (a bag's picture: once round it, from the ground up its side to the knot, m)
# a bag's outline from the ground to its knot and the loose end over it: how wide, how high (shares of its own), how far up the picture
SIDE = [(.80, 0, 0), (.98, .1, .1), (1., .28, .24), (.93, .5, .4), (.75, .68, .56), (.45, .81, .69), (.15, .88, .77), (.07, .92, .8), (.17, 1.07, .66)]
def bags(m, L):
    """full bags thrown on a heap. L: (x, z, y, its half width, how high, seed, picture, how far it has fallen over: 0 to 1.5). Each sags on what it lies on and is pressed flat where two touch, the light gone from between them"""
    n = 10; B = []
    for x, z, y, r, h, seed, art, tip in L:
        R = np.random.default_rng(seed); side = ([(0, -.02, .05), (.45, -.01, .02)] if tip > .4 else []) + SIDE; T = np.arange(n) * 2 * np.pi / n + R.uniform(0, .6); lump = [(R.uniform(0, 6.28), R.uniform(.1, .7), R.uniform(-.1, .2), R.uniform(.35, .6)) for _ in range(6)]; off = R.uniform(-.28, .28, 2); turn = R.uniform(0, 6.28); P = np.zeros((len(side), n, 3))
        for j, (w, v, _) in enumerate(side):
            b = 1 + sum(a * np.exp(-((np.cos(T - q) - 1) ** 2 * 2.2 + (v - e) ** 2 * 5) / g ** 2) for q, e, a, g in lump) * (v < .85); ww = w * b * (R.uniform(.6, 1.5, n) if v > 1 else 1)
            P[j] = np.c_[r * ww * np.cos(T) + off[0] * r * v ** 2, h * (v + (R.uniform(-.06, .05, n) if v > 1 else .02 * np.sin(T * 2 + turn) * v)), r * ww * np.sin(T) + off[1] * r * v ** 2]
        if tip:
            c, q = np.cos(tip), np.sin(tip); P = np.stack([P[..., 0] * c + P[..., 1] * q, P[..., 1] * c - P[..., 0] * q, P[..., 2]], -1); P[..., 1] -= P[..., 1].min() + .12 * r; low = P[..., 1] < 0; P[..., 1] = np.maximum(P[..., 1], 0); P[..., 2] *= 1 + .1 * low; P[..., 0] -= (P[..., 0].min() + P[..., 0].max()) / 2
        c, q = np.cos(turn), np.sin(turn); P = np.stack([x + P[..., 0] * c + P[..., 2] * q, y + P[..., 1], z - P[..., 0] * q + P[..., 2] * c], -1); body = P[:-2].reshape(-1, 3); B.append((P, (body.min(0) + body.max(0)) / 2, (body.max(0) - body.min(0)) / 2, np.ones(P.shape[:2]), side, art, seed))
    for i, (P, c, e, lit, *_) in enumerate(B):
        for k, (_, c2, e2, *_) in enumerate(B):
            if i == k: continue
            d = c2 - c; far = np.linalg.norm(d); u = d / far; a, b = (1 / np.linalg.norm(u / q) for q in (e, e2))
            if a + b < far - .1: continue
            at = far * a / (a + b); s = (P - c) @ u; over = np.clip(s - at + .004, 0, None); P -= over[..., None] * u; near = np.linalg.norm((P - c2) / (e2 * 1.05), axis=-1); lit *= 1 - .62 * np.exp(-np.clip(at - s, 0, None) / .07) * (near < 1.5)
    for P, c, e, lit, side, art, seed in B:
        a = kit.Art_of(art); u0 = np.random.default_rng(seed).integers(0, n); rows = []; k = len(side)
        for j in range(k):
            row = []
            for i in range(n + 1):
                q = P[j][i % n]; nn = np.cross(P[min(k - 1, j + 1)][i % n] - P[max(0, j - 1)][i % n], P[j][(i + 1) % n] - P[j][(i - 1) % n]); o = q - (P[j].mean(0) if j < k - 3 else P[j].mean(0) - (0, .1, 0)); nn = np.asarray(P[0][0] - P[j + 2].mean(0)) if side[j][0] == 0 else nn if np.dot(nn, o) > 0 else -nn
                row.append(m.v(tuple(q), unit(nn + 1e-6), art, a.x0 + (a.x1 - a.x0) * i / n, a.y0 + side[j][2], lit[j][i % n] * (.38 + .62 * min(1, max(0, q[1]) / .16))))
            rows.append(row)
        m.grid(rows)
def ring(m, x, y, z, r, w, art, n=14):
    """a tyre standing along x"""
    a = kit.Art_of(art); T = np.linspace(0, 2 * np.pi, n + 1)
    for e in (1, -1): m.grid([[m.v((x + (r + d) * np.cos(t), y + (r + d) * np.sin(t), z + e * (w if d else w * .6)), (np.cos(t) * (.2 if d else -.2), np.sin(t) * (.2 if d else -.2), e), art, a.x0 + .02 + (a.x1 - a.x0 - .04) * k / n, a.y0 + .01 + d, 1) for k, t in enumerate(T)] for d in (0, .035)])
    m.grid([[m.v((x + (r + .038) * np.cos(t), y + (r + .038) * np.sin(t), z + e * w), (np.cos(t), np.sin(t), 0), art, a.x0 + .02 + (a.x1 - a.x0 - .04) * k / n, a.y0 + .02 + .02 * e, 1) for k, t in enumerate(T)] for e in (-1, 1)])
def turned(q, x, y, z, turn):
    c, s = np.cos(turn), np.sin(turn); q.warp(lambda X, Y, Z: (x + c * X + s * Z, y + Y, z - s * X + c * Z), 1); return q

# ---- what they are painted with
def arts():
    R = np.random.default_rng(3)
    def film(name, seed, inside=None):
        """thin plastic round something: pleats fan out from the knot, between them it is crumpled into small flat faces, each with a bit of the sky in it or none. What the sky does on it is painted, as seen from a little above, whichever way one looks"""
        s = Art(name, 0, 0, ROUND, UP, 0x101113, .5, dirt=.25, k=2.3); R = np.random.default_rng(seed); q = s.q; X, Y = np.meshgrid((np.arange(s.W) + .5) / q, UP - (np.arange(s.H) + .5) / q); soft = lambda d: (lambda a: (a - a.mean()) / a.std())(gaussian_filter(R.standard_normal((s.H, s.W)).astype(np.float32), d * q, mode=('nearest', 'wrap')))
        wx, wy = .035 * soft(.07), .035 * soft(.07); gx, gy = np.zeros_like(X, np.float32), np.zeros_like(X, np.float32)
        for many, tilt, tall in ((210, .42, 1.9), (1300, .3, 1.5)):  # (faces, big and small, longer up than along)
            c = np.c_[R.uniform(0, ROUND, many), R.uniform(-.1, UP + .1, many)]; t = R.normal(0, tilt, (many, 2)); C = np.r_[c - (ROUND, 0), c, c + (ROUND, 0)]; _, k = cKDTree(C * (1, 1 / tall)).query(np.c_[(X + wx).ravel(), ((Y + wy) / tall).ravel()]); k = k.reshape(X.shape) % many; calm = np.clip(.75 + .4 * soft(.12), .15, 1.2); gx += t[k, 0] * calm; gy += t[k, 1] * .7 * calm
        a = X / ROUND * 2 * np.pi + .5 * wx / .035 * .12 * (UP - Y); near = np.exp(-(UP - Y) / .2); pleat = sum(np.sin(a * f + R.uniform(0, 6.28) + 1.3 * wy / .035 * .5) / (1 + g) for g, f in enumerate((13, 21, 34))); gx += np.sign(pleat) * np.abs(pleat) ** .6 * 1.15 * near; b = .1 * soft(.09); gx += np.gradient(b, axis=1) * q; gy += -np.gradient(b, axis=0) * q
        gx, gy = (gaussian_filter(g, .0022 * q, mode=('nearest', 'wrap')) for g in (gx, gy)); lean = np.interp(Y, [0, .1, .24, .4, .56, .69, .77, .8], [-.35, -.12, .05, .3, .62, .8, .55, .2]); N = np.stack([-gx, np.cos(lean) + gy * np.sin(lean), np.sin(lean) - gy * np.cos(lean)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True)  # (along, out, up)
        V = np.array([0, np.cos(.35), np.sin(.35)]); d = N @ V; up = 2 * d * N[..., 2] - V[2]; along = 2 * d * N[..., 0]; step = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1)); edge = np.clip(1 - np.abs(d), 0, 1) ** 4
        sky = step(.12, .55, up) * (.55 + .45 * step(-.5, .6, along)); hot = step(.62, .8, up) * step(.98, .86, up) * step(.0, .35, along); floor = .16 * step(-.15, -.6, up); L = .0045 + (.055 + .4 * edge) * sky + .30 * hot ** 1.5 * np.clip(.5 + .6 * soft(.05), 0, 1.4) + .05 * floor
        lin = L[..., None] * np.array([.93, .98, 1.08]); s.h[:] = -.0035 * near * (pleat < -.35)
        if inside is not None: G = inside(s, R); lin = G * (.62 + .25 * step(-.3, .6, up))[..., None] + .035 + 1.35 * lin
        s.col[:] = np.where(lin <= .0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-9) ** (1 / 2.4) - .055); return s
    film('bag', 5); film('bag2', 11)
    def bottles(s, R):
        """what is seen through a clear one: bottles, cans, jugs, on top of one another"""
        c = np.empty((s.H, s.W, 3), np.float32); c[:] = rgb(0x4a5258)
        for k in range(210):
            x, y, t = R.uniform(0, ROUND), R.uniform(0, .72), R.uniform(0, 3.14); l, w = ((.2, .032), (.2, .034), (.115, .032), (.24, .06))[k % 4]; col = rgb(int(R.choice([0x9fb0b6, 0xb9c6ca, 0x8fa3aa, 0xa9b8bb, 0x7f949b, 0x6f8576, 0xc7cbc8, 0xd6d8d4, 0x8d8068, 0x8a5650, 0x5c6f86, 0xaab4b4])))
            for o in (-ROUND, 0, ROUND):
                if not -.3 < x + o < ROUND + .3: continue
                e = np.array([np.cos(t), np.sin(t)]) * l / 2; a, b = (x + o - e[0], y - e[1]), (x + o + e[0], y + e[1]); M = s.line(w * 2, a, b); c[M] = col * .62; M = s.line(w * 1.25, a, b); c[M] = col; M = s.line(w * .3, (a[0] + w * .4 * np.sin(t), a[1] - w * .4 * np.cos(t)), (b[0] + w * .4 * np.sin(t), b[1] - w * .4 * np.cos(t))); c[M] = np.minimum(1, col * 1.35); cap = (b[0] + e[0] * .22, b[1] + e[1] * .22)
                if k % 4 != 2: c[s.line(w * .7, b, cap)] = col * .8; c[s.disc(*cap, w * .45)] = rgb(int(R.choice([0xe8e8e4, 0x2f5c9a, 0xb03228, 0x2a7a48])))
        c = gaussian_filter(c, (.004 * s.q, .004 * s.q, 0)); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    film('clear', 8, bottles)
    HAND = {  # letters as a fat marker writes them, each in a box one high
        'S': [[(.6, .85), (.3, 1.), (.05, .75), (.3, .52), (.55, .28), (.3, 0), (-.05, .15)]], 'K': [[(.08, 1.05), (.05, -.1)], [(.6, .95), (.1, .45), (.65, -.12)]], 'E': [[(.6, .95), (.15, .95), (.05, .55), (.45, .52), (.05, .48), (.1, .02), (.65, .05)]], 'R': [[(.05, -.1), (.1, .95), (.5, .95), (.5, .55), (.12, .48), (.7, -.15)]],
        'A': [[(-.05, -.1), (.35, 1.05), (.6, -.15)], [(.02, .32), (.7, .4)]], 'N': [[(.02, -.08), (.08, .95), (.5, .05), (.62, 1.1)]], 'O': [[(.4, 1.), (.02, .6), (.2, .02), (.58, .35), (.45, .95), (.25, 1.05)]], 'Z': [[(0, .95), (.6, .98), (.02, .05), (.72, -.02)]], 'T': [[(-.1, .95), (.75, 1.)], [(.32, .98), (.25, -.12)]], 'U': [[(.02, 1.), (.05, .15), (.4, 0), (.55, .5), (.58, 1.05)], [(.57, .4), (.7, -.08)]]}
    def tag(s, x, y, w, h, col, word, wide=.008, a=.88, lean=.25):
        """a name in marker, w x h at (x, y): letters run into each other, rise along the line, a stroke under them, now and then a drip"""
        Q = np.random.default_rng(sum(map(ord, word)) + int(x * 1000)); step = w / len(word)
        for k, c in enumerate(word):
            g = Q.uniform(.85, 1.2)
            for L in HAND[c]:
                L = np.asarray(L, float); L = np.vstack([2 * L[0] - L[1], L, 2 * L[-1] - L[-2]]); t = np.linspace(0, 1, 9)[:, None]; C = np.vstack([.5 * (2 * L[i] + (L[i + 1] - L[i - 1]) * t + (2 * L[i - 1] - 5 * L[i] + 4 * L[i + 1] - L[i + 2]) * t ** 2 + (3 * L[i] - L[i - 1] - 3 * L[i + 1] + L[i + 2]) * t ** 3) for i in range(1, len(L) - 2)])
                X = x + step * (k + C[:, 0] * 1.25 * g) + lean * h * C[:, 1]; Y = y + h * (C[:, 1] * g + .12 * k / len(word)); s.put(s.line(wide, *zip(X, Y)), col, a=a, h=None)
                if Q.random() < .12: s.put(s.line(wide * .4, (X[-1], Y[-1]), (X[-1], Y[-1] - h * Q.uniform(.3, .7))), col, a=a * .8)
        s.put(s.line(wide * .8, (x + w * 1.1, y - h * .1), (x + w * .1, y - h * .26), (x + w * .55, y - h * .24)), col, a=a)
    s = Art('card', 0, 0, 1.0, .5, 0xa07f56, .9, dirt=1.1, k=2)
    for y in np.arange(.012, .5, .02): s.put(s.box(0, y, 1, y + .006), 0x6f5537); s.lift(s.box(0, y, 1, y + .006), -.003)
    for x, y, w in ((.1, .2, .3), (.55, .33, .25), (.4, .06, .35)): s.put(s.box(x, y, x + w, y + .05), 0xc4a274)
    s = Art('cardtop', 0, 0, .9, .7, 0xab8a60, .9, dirt=1.2, k=2); s.seam((0, .35), (.9, .35), w=.008); s.put(s.box(0, .32, .9, .38), 0xbfa47c, a=.6); s.put(s.text(.22, .16, .06, 'FRAGILE'), 0x5a3322); s.put(s.text(.66, .54, .045, 'THIS SIDE UP'), 0x4a3a2a); s.put(s.box(.44, 0, .455, .7), 0xe0dccf); s.put(s.box(0, .2, .9, .212), 0xe0dccf)
    # newspaper boxes: a door with its window and pull, over a panel with the paper's name; stickers, and a tag on their backs
    for name, col, title, ink, board in (('news0', 0x215a3c, 'DAILY POST', 0x1c1c1c, 0xd0aa2a), ('news1', 0x191b1d, 'CITY WEEK', 0x1c6e42, 0xd9d6cc), ('news2', 0xa34a2c, 'HOMES', 0x8c2a24, 0xd9d6cc), ('news3', 0xb5942c, 'WRITERS', 0x1c1c1c, 0)):
        s = Art(name, 0, 0, .46, 1.1, col, .45, dirt=1.7, k=3); s.rusts = 0; low, high = (.42, .84) if name != 'news3' else (.68, .98); s.put(s.box(.035, low - .03, .425, high + .03, .02), h=.012); s.put(s.box(.07, low + .01, .39, high - .01, .015), 0x101315, .15, h=-.02); s.put(s.poly((.1, low + .02), (.35, low + .03), (.345, high - .05), (.09, high - .06)), 0xc6c2b5, .8)
        s.put(s.text(.22, high - .085, .032, title), 0x25241f)
        for y in np.arange(low + .05, high - .13, .021): s.put(s.box(.115, y, .215, y + .007), 0x8b887e); y < low + .13 and s.put(s.box(.235, y, .335, y + .007), 0x8b887e)
        s.put(s.box(.235, low + .15, .335, high - .125), 0x59636a); g = s.box(.07, low + .01, .39, high - .01, .015); Y, X = np.mgrid[0:s.H, 0:s.W]; sheen = np.clip(1 - np.abs(((X / s.q) - .12 - (Y / s.q - .2) * -.35) % .3 - .1) / .05, 0, 1) * .3; s.col = np.where(g[..., None], s.col * (1 - sheen[..., None]) + np.array([.75, .8, .85]) * sheen[..., None], s.col)
        s.put(s.text(.23, high + .055, .04, 'FREE'), 0xe6e3d8 if name != 'news3' else 0x1c1c1c); s.put(s.box(.15, low - .022, .31, low + .002, .008), 0x8d9092, .3, .8, .03)
        if board: s.put(s.box(.065, .1, .395, .35, .01), board, .7, h=.004); s.put(s.text(.23, .255, .038, title), ink); s.put(s.box(.11, .2, .35, .206), 0x55534e); s.put(s.text(.23, .155, .018, 'EVERY WEEK'), 0x55534e)
        else: [s.put(s.text(.23, .47 - .05 * k, .04, c), 0x1c1c1c) for k, c in enumerate('WRITERS')]
        for _ in range(4): x, y, w = R.uniform(.03, .36), R.uniform(.09, .4), R.uniform(.03, .07); s.put(s.box(x, y, x + w, y + w * R.uniform(.5, 1), .006), int(R.choice([0xe9e6dc, 0x222222, 0xb23b2e, 0x3f7f5f, 0xcfb54a, 0xb7b7b2])), h=.001, a=.9)
        t = Art(name + 's', 0, 0, .46, 1.1, col, .45, dirt=1.9, k=2.2); t.rusts = 0; t.seam((.03, .93), (.43, .93)); [tag(t, *g) for g in {'news0': [(.05, .62, .27, .13, 0xd6d6d0, 'SKER', .01)], 'news1': [(.08, .42, .24, .16, 0xc4c6c4, 'NOZ', .012), (.2, .74, .16, .06, 0x9c3a32, 'TAK', .006)], 'news2': [(.06, .3, .3, .11, 0x161616, 'ZETO', .009)], 'news3': [(.04, .78, .26, .11, 0x181818, 'RUNO', .009)]}[name]]
        for _ in range(4): x, y = R.uniform(.03, .34), R.uniform(.1, .8); t.put(t.box(x, y, x + .07, y + .045, .006), int(R.choice([0xe9e6dc, 0x222222, 0xb23b2e])), h=.001, a=.9)
    s = Art('mesh', 0, 0, 1.8, .8, 0x141614, .7, dirt=1.4, k=1.8)  # the green wire basket: dark inside, a liner's edge folded over
    for x in np.arange(0, 1.8, .05): s.put(s.line(.012, (x, 0), (x, .8)), 0x2d5a3c, h=.006)
    for y in (.03, .2, .4, .6): s.put(s.box(0, y, 1.8, y + .03), 0x2d5a3c, h=.009)
    s.put(s.box(0, .7, 1.8, .8), 0x15171a, .3, h=.012); x = np.arange(s.W) / s.q; s.put(s.box(.62, .22, .98, .44, .02), 0x2a5438, h=.012); s.put(s.text(.8, .33, .045, 'LITTER'), 0xe6e8e4)
    s = Art('cup', 0, 0, .3, .12, 0xdad6cb, .7, dirt=.8, k=2.2); s.put(s.box(0, .035, .3, .08), 0x6e4a2e); s.put(s.box(0, .108, .3, .12), 0xf0eee8); s = Art('paper', 0, 0, .35, .35, 0xbdb7a8, .9, dirt=.9, k=2); [s.put(s.box(.03 + .11 * c, y, .12 + .11 * c, y + .006), 0x77736a) for c in range(3) for y in np.arange(.03, .3, .017)]; s.put(s.box(.03, .305, .33, .335), 0x2c2b28)
    s = Art('trash', 0, 0, .6, .6, 0x1a1b1c, .8, dirt=.9, k=2.5)
    for _ in range(230): x, y, w, h = R.uniform(0, .57), R.uniform(0, .57), R.uniform(.02, .08), R.uniform(.015, .055); q = R.uniform(0, 3.1); p = [(x + a * np.cos(q) - b * np.sin(q), y + a * np.sin(q) + b * np.cos(q)) for a, b in ((0, 0), (w, 0), (w, h), (0, h))]; s.put(s.poly(*p), int(R.choice([0xb9b4a6, 0x9c8a66, 0x6c3a32, 0x46584a, 0xaeadaa, 0x4c4b49, 0x8d7650, 0x44566c, 0xc9c6bc, 0x6a5640])), h=R.uniform(0, .02))
    s = Art('hyd', 0, 0, .8, .9, 0x1a1b1d, .5, .2, dirt=1.6, k=2.2); s.put(s.box(0, .56, .8, .9), 0x9b9e9f, .4, .6); s.put(s.box(0, 0, .8, .07), 0x26272a, h=.01); s.rivets(.03, .78, .1, .1, r=.012, d=.008); s.seam((0, .56), (.8, .56), d=.01); s.rivets(.03, .78, .52, .1, r=.014, d=.012)
    Y = s.y1 - np.arange(s.H)[:, None] / s.q; chip = s.noise(.035) * .5 + s.noise(.012) * .3 + s.noise(.2) * .45; cut = np.quantile(chip, .965); s.put((chip > cut) & (Y < .55), 0x4a2c1c, .9, 0); s.put((chip > cut) & (Y > .57), 0x5d5e5f, .9, 0)  # paint gone in flakes, where it was knocked
    s = Art('iron', 0, 0, .3, 1.2, 0x1b1c1e, .55, .3, dirt=1.3, k=1.5)
    for _ in range(50): s.put(s.disc(R.uniform(0, .3), R.uniform(0, 1.2), R.exponential(.008) + .003), 0x46291a, .9, 0)
    s = Art('steel', 0, 0, .3, 1.2, 0x85898c, .4, .8, dirt=1.4, k=1.5)
    s = Art('wood', 0, 0, 1.8, .3, 0x6d4d32, .8, dirt=1.3, k=1.5); g = s.noise(.012, (30, 1)); s.col *= (.7 + .55 * g)[..., None]
    for x in (.12, .9, 1.68): s.put(s.disc(x, .07, .01), 0x8d8f90, h=.003); s.put(s.disc(x, .2, .01), 0x8d8f90, h=.003)
    s = Art('cone', 0, 0, .9, .75, 0xb84c22, .7, dirt=2.6, k=1.8); s.rusts = 0; s.put(s.box(0, .33, .9, .45), 0xd9d8d2, .4); s.put(s.box(0, .52, .9, .6), 0xd9d8d2, .4)
    s = Art('mail', 0, 0, .62, 1.3, 0x1c3f78, .4, dirt=1.4, k=2.4); s.seam((.03, .95), (.59, .95)); s.seam((.03, .2), (.59, .2)); s.put(s.box(.08, .98, .54, 1.16, .01), 0x17345f, h=-.01); s.put(s.box(.12, 1.0, .5, 1.03, .01), 0x9a9c9e, .3, .8, .014); s.put(s.box(.06, .62, .56, .86, .01), 0xe9eaec, h=.001); s.put(s.text(.31, .77, .075, 'MAIL'), 0x1c3f78); s.put(s.box(.06, .64, .56, .675), 0xb5262c); s.put(s.box(.2, .3, .42, .5), 0xe4e2da, h=.001)
    for y in np.arange(.33, .48, .025): s.put(s.box(.22, y, .4, y + .01), 0x6b6b68)
    tag(s, .1, .34, .3, .15, 0xc9cbc8, 'OKA', .01)
    s = Art('mails', 0, 0, .55, 1.3, 0x1c3f78, .4, dirt=1.6, k=2.0); s.seam((.03, .95), (.52, .95)); tag(s, .08, .7, .3, .15, 0x0f1216, 'SENT', .013); tag(s, .2, .3, .2, .09, 0xb9bcba, 'AZE', .007); s.put(s.box(.12, .5, .3, .62), 0xe4e2da, h=.001)
    s = Art('rubber', 0, 0, 2.2, .05, 0x1c1c1d, .9, dirt=1.2, k=1.5)
    for name, col in (('frame0', 0x8c2a24), ('frame1', 0x2c3f55)): s = Art(name, 0, 0, .1, .6, col, .4, .2, dirt=1., k=1.6)
    for name, col in (('crate', 0x2d4a68), ('crate1', 0x6c2a27)):
        s = Art(name, 0, 0, .33, .28, col, .7, dirt=1.7, k=2.6); s.rusts = 0; s.put(s.box(.02, .02, .31, .195), 0x0c0f12, h=-.03); s.put(s.box(.1, .215, .23, .245, .01), 0x0c0f12, h=-.03)
        for d in (-1, 1):
            for x in np.arange(-.2, .56, .042): m_ = s.line(.009, (x, .02), (x + d * .175, .195)) & s.box(.02, .02, .31, .195); s.put(m_, col, h=0)
        for x in (.02, .115, .215, .31): s.put(s.box(x - .008, .015, x + .008, .2), col, h=.004)
        s = Art(name + 'in', 0, 0, .33, .33, col, .8, dirt=1.5, k=1.5); s.col *= .45
        for x in np.arange(.03, .33, .045): s.put(s.box(x, .02, x + .028, .31), 0x08090a, h=-.01)
    s = Art('hole', -.42, -.42, .42, .42, 0x4b4a48, .6, .5, dirt=1.1, k=2.4); Y, X = np.mgrid[0:s.H, 0:s.W]; x, y = X / s.q - .42, .42 - Y / s.q; r = np.hypot(x, y)  # a cast cover: a ring in the tar, bosses in rows, its words
    s.put(r > .39, 0x2c2c2c, .95, 0); s.lift((r < .39) & (r > .355), .006); s.lift((np.hypot((x + 9) % .06 - .03, (y + 9) % .06 - .03) < .019) & (r < .25), .008); s.lift((r < .345) & (r > .335), -.008); s.lift(((r > .265) & (r < .325)) & (((np.degrees(np.arctan2(y, x)) + 360) % 15) < 9), .007); s.put(r < .02, 0x0c0c0c, h=-.03); s.put(np.abs(r - .352) < .004, 0x141414)
    s = Art('patch', 0, 0, .4, .4, 0x2c2c2c, .95, dirt=.6, k=1)
def k_(name): return int(name[4])

# ---- the things
def build():
    m = K['bench'] = Mesh(); a = 'wood'
    for k in range(3): z = -.12 + k * .13; m.box(-.9, .9, .43, .465, z - .055, z + .055, a, (0, 0, 1.8, .11))
    for k in range(3): m.box(-.9, .9, .56 + k * .12, .65 + k * .12, -.25 - k * .025, -.22 - k * .025, a, (0, .1, 1.8, .2))
    for x in (-.82, 0, .82):
        for z in (.13, -.24): m.box(x - .025, x + .025, 0, .43 if z > 0 else .9, z - .03, z + .03, 'iron', (0, 0, .06, .8), low=.6)
        m.box(x - .025, x + .025, .38, .43, -.24, .15, 'iron', (0, 0, .05, .4)); m.box(x - .02, x + .02, .6, .64, -.24, .15, 'iron', (0, 0, .05, .4))
    m = K['hydrant'] = Mesh(); lathe(m, [(.17, 0), (.17, .05), (.12, .075), (.112, .42), (.15, .435), (.15, .485), (.128, .5), (.124, .58), (.108, .655), (.072, .71), (.036, .73), (.036, .785), (0, .79)], 'hyd', 12, low=.5)
    for p, d, r in (((0, .33, 0), (-1, 0, 0), .05), ((0, .33, 0), (1, 0, 0), .05), ((0, .31, 0), (0, 0, -1), .068)):  # outlets: a short neck, a wider cap, the nut on it, its chain
        p, d = np.asarray(p), np.asarray(d, float); tube(m, p, p + d * .15, r * .85, 'hyd', 8); tube(m, p + d * .148, p + d * .185, r * 1.15, 'steel', 8); tube(m, p + d * .18, p + d * .215, r * .42, 'steel', 5); e = unit(np.cross(d, (0, 1, 0)))
        for c, q in ((.185, r * 1.15), (.215, r * .42)): k = [m.v(tuple(p + d * c + q * (e * np.cos(t) + np.asarray((0, 1, 0)) * np.sin(t))), tuple(d), 'steel', .15 + .1 * np.cos(t), .3 + .1 * np.sin(t), 1) for t in np.linspace(0, 2 * np.pi, 8, endpoint=False)]; [m.tri(k[0], k[i], k[i + 1]) for i in range(1, 7)]
        a = p + d * .165 + (0, -r * 1.1, 0); tube(m, tuple(a), tuple(a * (.72, 1, .72) + (0, -.045, 0)), .007, 'iron', 3); tube(m, tuple(a * (.72, 1, .72) + (0, -.045, 0)), tuple(p + d * .1 + (0, -.05, 0)), .007, 'iron', 3)
    # a litter basket, full: what was thrown in stands over its rim
    m = K['basket'] = Mesh(); lathe(m, [(.235, .02), (.3, .84)], 'mesh', 12, low=.55); R = np.random.default_rng(4); T = np.linspace(0, 2 * np.pi, 11); rows = []
    for r, y in ((.29, .79), (.23, .86), (.12, .915), (.0, .93)): e = np.r_[R.uniform(-.03, .035, 10), 0]; e[-1] = e[0]; rows.append([m.v((r * np.cos(t), y + (d if r else 0), r * np.sin(t)), unit((np.cos(t + d * 20) * .5, 1, np.sin(t - d * 20) * .5)), 'trash', .3 + r * np.cos(t), .3 + r * np.sin(t), .55 if r > .28 else .95) for t, d in zip(T, e)])
    m.grid(rows)
    for x, z, y, turn, tip in ((.1, .06, .9, .3, .5), (-.12, -.1, .89, 2., 1.2), (.02, .2, .85, 4., .9)): q = Mesh(); lathe(q, [(.028, 0), (.04, .11), (0, .112)], 'cup', 7); c, d = np.cos(tip), np.sin(tip); q.warp(lambda X, Y, Z: (X * c + Y * d, Y * c - X * d, Z), 1); m.add(turned(q, x, y, z, turn))
    q = Mesh(); q.box(-.17, .17, 0, .025, -.17, .17, 'paper', (0, 0, .34, .03)); q.quad([(.17, .026, .17), (.17, .026, -.17), (-.17, .026, -.17), (-.17, .026, .17)], 'paper', [(.35, 0), (.35, .35), (0, .35), (0, 0)], (0, 1, 0)); q.warp(lambda X, Y, Z: (X, Y + .35 * X - .2 * Z, Z), 1); m.add(turned(q, -.06, .9, .08, .7))
    m = K['basketful'] = Mesh(); m.add(K['basket']); bags(m, [(.5, .12, 0, .27, .44, 5, 'bag', 0), (-.04, .56, 0, .25, .38, 6, 'bag2', 1.3)])
    # heaps: by the kerb on the evenings the trucks come
    m = K['heap'] = Mesh(); bags(m, [(-1.02, .02, 0, .36, .56, 20, 'bag', 0), (-.42, -.1, 0, .38, .6, 21, 'bag2', 0), (.2, .04, 0, .36, .6, 22, 'bag', 0), (.82, -.05, 0, .37, .54, 23, 'bag2', 1.35), (-.14, .46, 0, .33, .5, 24, 'bag2', 1.2), (-.74, .02, .4, .34, .5, 25, 'bag2', 1.45), (-.06, .04, .43, .35, .52, 26, 'bag', .25), (1.42, .06, 0, .29, .46, 27, 'bag', 0)])
    m = K['recycling'] = Mesh(); bags(m, [(-.64, 0, 0, .35, .54, 40, 'clear', 0), (.02, .05, 0, .37, .58, 41, 'clear', 0), (.66, -.04, 0, .35, .5, 42, 'clear', 1.35), (-.3, .02, .4, .32, .46, 43, 'clear', 1.4)])
    def bundle(m, x, z, y, w, d, h, turn, seed, tied=True):
        """boxes, flat, in a pile, no two of a size"""
        R = np.random.default_rng(seed); q = Mesh(); at = 0.
        while at < h:
            t = R.uniform(.022, .05); a, b = w * R.uniform(.72, 1.08), d * R.uniform(.7, 1.08); p = Mesh(); u, v = R.uniform(0, max(.01, 1 - min(1, a))), R.uniform(0, .5 - t); p.box(-a / 2, a / 2, at, at + t, -b / 2, b / 2, 'card', (u, v, u + min(1, a), v + t), 'LRFB', low=.62, c=.9); last = at + t >= h; p.quad([(a / 2, at + t, b / 2), (a / 2, at + t, -b / 2), (-a / 2, at + t, -b / 2), (-a / 2, at + t, b / 2)], 'cardtop', [(.9, 0), (.9, .7), (0, .7), (0, 0)] if last and tied else [(.42, .36), (.42, .69), (.02, .69), (.02, .36)], (0, 1, 0), 1 if last else .55); e = R.uniform(-.05, .05); p.warp(lambda X, Y, Z: (X, Y + e * X * (at > 0) * .6, Z), 1); q.add(turned(p, R.uniform(-.04, .04), 0, R.uniform(-.04, .04), R.uniform(-.09, .09))); at += t
        m.add(turned(q, x, y, z, turn))
    m = K['boxes'] = Mesh(); bundle(m, -.32, 0, 0, .9, .66, .22, .12, 1); bundle(m, -.26, .02, .235, .7, .5, .12, -.3, 2); bundle(m, .52, .08, 0, .62, .52, .27, .5, 3); bags(m, [(1.12, -.04, 0, .31, .48, 60, 'bag', 0)])
    def plate(m, pts, z, art, s_, c=1., low=.7):
        """an upright face, its outline (x, y): s_: 1 to the houses, -1 to the road"""
        y = [p[1] for p in pts]; C = lambda v: low + (c - low) * min(1, (v - min(y)) / .4); o = m.v((0, np.mean(y), z), (0, 0, s_), art, .23, np.mean(y), C(np.mean(y))); k = [m.v((px, py, z), (0, 0, s_), art, .23 + px * s_, py, C(py)) for px, py in pts]; [m.tri(o, k[i], k[(i + 1) % len(k)]) for i in range(len(k))]
    def shell(m, pts, z, art):
        """the rest of a box with that outline: its sides and top, z deep either way"""
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            nn = unit((by - ay, -(bx - ax), 0)); flat = abs(nn[1]) > .7; U = [(.02, 1.0), (.44, 1.0), (.44, 1.08), (.02, 1.08)] if flat else [(.02, ay), (.44, ay), (.44, by), (.02, by)]; U = U if nn[0] >= 0 else [U[1], U[0], U[3], U[2]]; m.quad([(ax, ay, z), (ax, ay, -z), (bx, by, -z), (bx, by, z)], art, U, tuple(nn), (.7, .7, 1, 1) if ay < .2 else 1)
    def news(x, k):
        m = Mesh(); a = f'news{k}'; s = a + 's'; W, D = .2, .19
        if k == 3:  # a head on a post, the post on a skirt
            O = [(.21, .62), (.21, 1.05), (.17, 1.09), (-.17, 1.09), (-.21, 1.05), (-.21, .62)]; m.quad([(-.21, .62, D), (.21, .62, D), (.21, .62, -D), (-.21, .62, -D)], s, [(0, 0), (.4, 0), (.4, .1), (0, .1)], (0, -1, 0), .4); m.box(-.1, .1, .16, .62, -.1, .1, a, (.13, .12, .33, .58), 'FB', low=.7); m.box(-.1, .1, .16, .62, -.1, .1, s, (.1, .2, .3, .6), 'LR', low=.7)
            b, t = [(q * .23, .03, w * .23) for q, w in ((1, 1), (1, -1), (-1, -1), (-1, 1))], [(q * .1, .17, w * .1) for q, w in ((1, 1), (1, -1), (-1, -1), (-1, 1))]; [m.quad([b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]], s, [(0, 0), (.44, 0), (.33, .16), (.12, .16)], unit((b[i][0] + b[(i + 1) % 4][0], .25, b[i][2] + b[(i + 1) % 4][2])), .85) for i in range(4)]; m.box(-.23, .23, 0, .03, -.23, .23, s, (0, 0, .44, .03), 'LRFB', c=.6)
        elif k == 1: T = np.linspace(0, np.pi, 8); O = [(W, .03)] + [(W * np.cos(t), .92 + .15 * np.sin(t)) for t in T] + [(-W, .03)]
        else: O = [(W, .05), (W, .9), (.22, .915), (.22, .99), (.18, 1.03), (-.18, 1.03), (-.22, .99), (-.22, .915), (-W, .9), (-W, .05)]; m.box(-.225, .225, 0, .055, -.205, .205, s, (0, 0, .44, .05), 'LRFBT', c=.75)
        plate(m, O, D, a, 1); plate(m, O, -D, s, -1); shell(m, O, D, s); y0, y1 = (.39, .87) if k != 3 else (.65, 1.01); m.box(-.195, .195, y0, y1, D, D + .018, a, (.035, y0, .425, y1), 'B'); m.box(-.195, .195, y0, y1, D, D + .018, s, (.03, .3, .06, .7), 'LRTU', c=.8); m.box(-.08, .08, y0 + .008, y0 + .034, D + .018, D + .045, 'steel', (0, 0, .16, .05), 'LRBTU')
        return turned(m, x, 0, 0, .05 * (-1) ** k)
    m = K['news'] = Mesh(); [m.add(news((i - 1) * .5, k)) for i, k in enumerate((0, 1, 2))]; m = K['news2'] = Mesh(); m.add(news(-.28, 3)); m.add(news(.26, 0))
    m = K['mail'] = Mesh(); L, H, D = .31, 1.0, .27; m.box(-L, L, .12, H, -D, D, 'mail', (0, 0, .62, .95), 'FB', low=.7); m.box(-L, L, .12, H, -D, D, 'mails', (0, 0, .55, .95), 'LR', low=.7); n = 6; T = np.linspace(0, np.pi, n + 1)
    m.grid([[m.v((e * L, H + .27 * np.sin(t), -D * np.cos(t)), (0, np.sin(t), -np.cos(t)), 'mail', .31 + e * .31, .95 + .34 * min(1, 2 * min(k, n - k) / n), 1) for k, t in enumerate(T)] for e in (-1, 1)])
    for e in (-1, 1): c = m.v((e * L, H, 0), (e, 0, 0), 'mails', .27, .95); r = [m.v((e * L, H + .27 * np.sin(t), -D * np.cos(t)), (e, 0, 0), 'mails', .27 - .27 * np.cos(t), .95 + .27 * np.sin(t)) for t in T]; [m.tri(c, r[k], r[k + 1]) for k in range(n)]
    for x in (-.25, .25):
        for z in (-.2, .2): m.box(x - .025, x + .025, 0, .12, z - .025, z + .025, 'iron', (0, 0, .05, .12), 'LRFB', c=.6)
    def bike(m, z, f, lean, dx=0):
        q = Mesh(); W = .32; b, h, s, p, g, d = (-.5, W + .04, 0), (.38, .82, 0), (-.2, .8, 0), (-.08, .3, 0), (.55, W + .04, 0), .017
        for x in (-.5, .55): ring(q, x, W + .04, 0, W - .03, .018, 'rubber'); [q.quad([(x + (W - .02) * np.cos(t) - .0025 * np.sin(t), W + .04 + (W - .02) * np.sin(t) + .0025 * np.cos(t), 0), (x + (W - .02) * np.cos(t) + .0025 * np.sin(t), W + .04 + (W - .02) * np.sin(t) - .0025 * np.cos(t), 0), (x - (W - .02) * np.cos(t) + .0025 * np.sin(t), W + .04 - (W - .02) * np.sin(t) - .0025 * np.cos(t), 0), (x - (W - .02) * np.cos(t) - .0025 * np.sin(t), W + .04 - (W - .02) * np.sin(t) + .0025 * np.cos(t), 0)], 'steel', [(.1, .1), (.12, .1), (.12, .7), (.1, .7)], (0, 0, 1)) for t in (0, .52, 1.05, 1.57, 2.09, 2.62)]
        for a, c in ((p, h), (p, (-.22, .88, 0)), ((-.2, .78, 0), (h[0], .8, 0)), (b, p), (b, (-.2, .76, 0)), (h, g), (h, (.36, .95, 0))): tube(q, a, c, d, f, 4)
        S_ = [(-.36, .07), (-.27, .075), (-.16, .03), (-.07, .02)]  # the saddle: wide behind, a nose before
        for e, g_ in ((1, .925), (-1, .89)): q.grid([[q.v((x_, g_ + .012 * (x_ < -.3) * e, w_ * f_ * (1 if e > 0 else .6)), (0, e, .3 * f_), 'rubber', .3 + x_, .02 + .015 * f_, 1 if e > 0 else .5) for f_ in (-1, 1)] for x_, w_ in S_])
        for f_ in (-1, 1): q.grid([[q.v((x_, g_ + .012 * (x_ < -.3) * e, w_ * f_ * (1 if e > 0 else .6)), (0, .2, f_), 'rubber', .3 + x_, .02 + .01 * e, .9) for x_, w_ in S_] for e, g_ in ((1, .925), (-1, .89))])
        tube(q, (.36, .95, 0), (.44, .99, 0), .014, 'iron', 4)
        for f_ in (-1, 1): tube(q, (.44, .99, 0), (.45, 1.02, .1 * f_), .012, 'iron', 4); tube(q, (.45, 1.02, .1 * f_), (.4, 1.03, .29 * f_), .012, 'steel', 4); tube(q, (.41, 1.028, .19 * f_), (.4, 1.03, .3 * f_), .018, 'rubber', 5); tube(q, (.45, 1.0, .15 * f_), (.47, .93, .24 * f_), .005, 'steel', 3); tube(q, (p[0], p[1], .04 * f_), (p[0] + .13 * f_, p[1] - .1 * f_, .06 * f_), .01, 'steel', 4); q.box(p[0] + .13 * f_ - .045, p[0] + .13 * f_ + .045, p[1] - .1 * f_ - .012, p[1] - .1 * f_ + .012, *sorted((.065 * f_, .15 * f_)), 'iron', (0, 0, .09, .03))
        tube(q, (p[0], p[1] + .055, .05), (-.5, W + .075, .05), .006, 'iron', 3); tube(q, (p[0], p[1] - .055, .05), (-.5, W + .01, .05), .006, 'iron', 3); ring(q, p[0], p[1], .05, .06, .006, 'iron', 8)
        c, s = np.cos(lean), np.sin(lean); q.warp(lambda X, Y, Z: (X + dx, Y * c - Z * s, z + Y * s + Z * c), 1); m.add(q)
    def rack(m):
        P = [(-.35, 0, 0), (-.35, .75, 0), (-.27, .86, 0), (.27, .86, 0), (.35, .75, 0), (.35, 0, 0)]; [tube(m, a, b, .024, 'steel', 6) for a, b in zip(P, P[1:])]
    m = K['rack'] = Mesh(); rack(m); bike(m, .13, 'frame0', -.06)
    m = K['rack2'] = Mesh(); rack(m); bike(m, .13, 'frame1', -.05, .1); bike(m, -.14, 'frame0', .07, -.12)
    m = K['cone'] = Mesh(); m.box(-.18, .18, 0, .04, -.18, .18, 'cone', (0, 0, .36, .04), 'LRFBT'); lathe(m, [(.13, .03), (.03, .7), (0, .705)], 'cone', 9, low=.7)
    def crate(m, x, y, z, turn, art):
        q = Mesh(); w, h, t = .165, .28, .012; q.box(-w, w, 0, h, -w, w, art, faces='LRFB', low=.7); i = w - t; I = [(i, i), (i, -i), (-i, -i), (-i, i)]; U = [(0, 0), (.33, 0), (.33, .28), (0, .28)]
        for k in range(4): a, b = I[k], I[(k + 1) % 4]; q.quad([(a[0], .02, a[1]), (b[0], .02, b[1]), (b[0], h, b[1]), (a[0], h, a[1])], art + 'in', U, unit((-(a[0] + b[0]), 0, -(a[1] + b[1]))), (.35, .35, .9, .9)); c, d = (a[0] * w / i, a[1] * w / i), (b[0] * w / i, b[1] * w / i); q.quad([(c[0], h, c[1]), (d[0], h, d[1]), (b[0], h, b[1]), (a[0], h, a[1])], art, [(0, .25), (.33, .25), (.33, .27), (0, .27)], (0, 1, 0))
        q.quad([(i, .02, i), (i, .02, -i), (-i, .02, -i), (-i, .02, i)], art + 'in', [(.33, 0), (.33, .33), (0, .33), (0, 0)], (0, 1, 0), .4); m.add(turned(q, x, y, z, turn))
    m = K['crates'] = Mesh(); crate(m, -.2, 0, 0, .06, 'crate'); crate(m, -.19, .285, .015, -.12, 'crate1'); crate(m, .22, 0, .05, .5, 'crate')
    # one of each, for when a heap is driven into (kern/people.h SOLID_)
    m = K['sack'] = Mesh(); bags(m, [(0, 0, 0, .35, .54, 20, 'bag', 0)]); m = K['sack2'] = Mesh(); bags(m, [(0, 0, 0, .35, .54, 40, 'clear', 0)]); m = K['carton'] = Mesh(); bundle(m, 0, 0, 0, .78, .58, .2, 0, 4)
    m = K['hole'] = Mesh(); n = 14; c = m.v((0, .012, 0), (0, 1, 0), 'hole', 0, 0); r = [m.v((.41 * np.cos(t), .012, .41 * np.sin(t)), (0, 1, 0), 'hole', .41 * np.cos(t), .41 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, n + 1)]; [m.tri(c, r[k], r[k + 1]) for k in range(n)]

def main():
    t = time.time(); arts(); build(); [a.finish() for a in Art.ALL]; O, at, size = kit.pack(Art.ALL, 1024, 6); im = Image.fromarray(np.round(np.clip(O[0], 0, 1) * 255).astype(np.uint8)); im.save(f'{ROOT}/tex/street.webp', quality=92, method=6)
    os.makedirs(f'{ROOT}/tools/models/made/street', exist_ok=True); print(size, os.path.getsize(f'{ROOT}/tex/street.webp') // 1024, 'KB', kit.glb(f'{ROOT}/tools/models/made/street/street.glb', K, at, size), f'{time.time() - t:.0f} s')
    if '--look' in sys.argv: p = sys.argv[sys.argv.index('--look') + 1]; look(p, im, at, size); look(p.replace('.png', '2.png'), im, at, size, -1)
def look(path, im, at, size, side=1):
    """a plain picture of all of them, a sun and a sky over them: no 3D tool needed"""
    T = (np.asarray(im) / 255.) ** 2.2; W, H = 1500, 900; S = 3; n = len(K); Z = None; sheet = Image.new('RGB', (W, H)); cols = 5; rows = -(-n // cols); w, h = W // cols, H // rows; f = np.array([.45, .42, -.79 * side]); f /= np.linalg.norm(f); rt = unit(np.cross(f, (0, 1, 0))); up = np.cross(rt, f); sun = unit((.5, .9, -.45 * side))
    for q, (name, m) in enumerate(K.items()):
        P, N, U, C, _, I = m.arrays(at, size); mid = (P.min(0) + P.max(0)) / 2; r = max(.45, np.abs((P - mid) @ rt).max(), np.abs((P - mid) @ up).max() * w / h) * 1.08; k = w / 2 / r * 2; ww, hh = w * 2, h * 2; X, Y, D = (P - mid) @ rt * -k + ww / 2, hh / 2 - (P - mid) @ up * k, (P - mid) @ f; img = np.full((hh, ww, 3), .22); zb = np.full((hh, ww), -1e9); lit = C * (.38 + .25 * N[:, 1] + 1.1 * np.clip(N @ sun, 0, 1))
        for a, b, c in I.reshape(-1, 3):
            x0, x1, y0, y1 = int(max(0, min(X[a], X[b], X[c]))), int(min(ww - 1, max(X[a], X[b], X[c]) + 1)), int(max(0, min(Y[a], Y[b], Y[c]))), int(min(hh - 1, max(Y[a], Y[b], Y[c]) + 1)); d = (Y[b] - Y[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Y[a] - Y[c])
            if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
            gy, gx = np.mgrid[y0:y1 + 1, x0:x1 + 1]; u = ((Y[b] - Y[c]) * (gx - X[c]) + (X[c] - X[b]) * (gy - Y[c])) / d; v = ((Y[c] - Y[a]) * (gx - X[c]) + (X[a] - X[c]) * (gy - Y[c])) / d; e = 1 - u - v; dd = u * D[a] + v * D[b] + e * D[c]; o = (u >= -1e-6) & (v >= -1e-6) & (e >= -1e-6) & (dd > zb[y0:y1 + 1, x0:x1 + 1])
            if not o.any(): continue
            tu, tv = [np.clip((u * U[a, j] + v * U[b, j] + e * U[c, j])[o] * size[j], 0, size[j] - 1).astype(int) for j in (0, 1)]; img[y0:y1 + 1, x0:x1 + 1][o] = T[tv, tu] * (u * lit[a] + v * lit[b] + e * lit[c])[o][:, None]; zb[y0:y1 + 1, x0:x1 + 1][o] = dd[o]
        sheet.paste(Image.fromarray((np.clip(img, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize((w, h), Image.BOX), (q % cols * w, q // cols * h))
    sheet.save(path)

if __name__ == '__main__': main()
