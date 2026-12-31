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
def bag(m, x, z, y, r, h, seed, art='bag', lean=(0, 0)):
    """a full bag: a slumped ball, folds running up into its knot"""
    R = np.random.default_rng(seed); a = kit.Art_of(art); n, k = 9, 5; ph = R.uniform(0, 6.28, 3); u0, v0 = R.uniform(0, .4), R.uniform(0, .25); P = []
    for j in range(k + 1):
        t = j / k; w = [.78, 1.0, .97, .74, .3, .09][j]; yy = [0, .22, .5, .78, .95, 1.12][j]; row = []
        for i in range(n):
            q = 2 * np.pi * i / n; b = 1 + .09 * np.sin(2 * q + ph[0]) + .08 * np.sin(3 * q + ph[1] + 2 * t) + .05 * np.sin(5 * q + ph[2]) * t; row.append((x + r * w * b * np.cos(q) + lean[0] * t * h, y + h * yy * (1 + .05 * np.sin(q + ph[1])), z + r * w * b * np.sin(q) + lean[1] * t * h))
        P.append(row)
    P = np.asarray(P); rows = []
    for j in range(k + 1):
        row = []
        for i in range(n + 1):
            q = P[j][i % n]; du = P[j][(i + 1) % n] - P[j][(i - 1) % n]; dv = P[min(k, j + 1)][i % n] - P[max(0, j - 1)][i % n]; nn = np.cross(dv, du); nn = nn if np.dot(nn, q - (x, y + h * .4, z)) > 0 else -nn
            row.append(m.v(tuple(q), unit(nn), art, a.x0 + (a.x1 - a.x0) * (u0 + .6 * i / n), a.y0 + (a.y1 - a.y0) * (v0 + .75 * j / k), .45 + .55 * min(1, .25 + j / 3)))
        rows.append(row)
    m.grid(rows)
def ring(m, x, y, z, r, w, art, n=14):
    """a tyre standing along x"""
    a = kit.Art_of(art); T = np.linspace(0, 2 * np.pi, n + 1)
    for e in (1, -1): m.grid([[m.v((x + (r + d) * np.cos(t), y + (r + d) * np.sin(t), z + e * (w if d else w * .6)), (np.cos(t) * (.2 if d else -.2), np.sin(t) * (.2 if d else -.2), e), art, a.x0 + .02 + (a.x1 - a.x0 - .04) * k / n, a.y0 + .01 + d, 1) for k, t in enumerate(T)] for d in (0, .035)])
    m.grid([[m.v((x + (r + .038) * np.cos(t), y + (r + .038) * np.sin(t), z + e * w), (np.cos(t), np.sin(t), 0), art, a.x0 + .02 + (a.x1 - a.x0 - .04) * k / n, a.y0 + .02 + .02 * e, 1) for k, t in enumerate(T)] for e in (-1, 1)])

# ---- what they are painted with
def arts():
    R = np.random.default_rng(3)
    def crinkled(name, col, hi_, amount):
        s = Art(name, 0, 0, 1.2, 1.0, col, .3, dirt=.55, k=2.2); f = lambda sx, sy: (lambda a: (a - a.mean()) / a.std())(gaussian_filter(R.standard_normal((s.H, s.W)).astype(np.float32), (sy * s.q, sx * s.q), mode='wrap'))
        fold = np.clip(f(.009, .07) * .5 - .25, 0, 1) * np.clip(.6 + .5 * f(.06, .1), 0, 1); wrinkle = np.exp(-np.abs(f(.03, .018)) * 6) * np.clip(f(.05, .05) * .6, 0, 1); crease = np.clip(fold + .7 * wrinkle + .16 * np.clip(f(.07, .1), 0, 1), 0, 1); s.col += (rgb(hi_) - s.col) * (amount * crease)[..., None]; s.h[:] = .004 * crease; return s
    crinkled('bag', 0x111214, 0xa9b0b8, .95); crinkled('clear', 0x6f7c86, 0xe4ebf0, .8)
    # what can be seen through a clear one: bottles and cans, blurred
    s = kit.Art_of('clear')
    for _ in range(70): x, y = R.uniform(0, 1.2), R.uniform(0, .85); s.put(s.box(x, y, x + R.uniform(.05, .1), y + R.uniform(.08, .16), .02), int(R.choice([0x3f7a4c, 0xb8c4cc, 0x9a3a34, 0x2f5c9a, 0xc9b98c, 0x5a6068])), a=.35)
    s = Art('card', 0, 0, 1.0, .5, 0xa07f56, .9, dirt=1.1, k=2)
    for y in np.arange(.012, .5, .02): s.put(s.box(0, y, 1, y + .006), 0x6f5537); s.lift(s.box(0, y, 1, y + .006), -.003)
    for x, y, w in ((.1, .2, .3), (.55, .33, .25), (.4, .06, .35)): s.put(s.box(x, y, x + w, y + .05), 0xc4a274)
    s = Art('cardtop', 0, 0, .9, .7, 0xab8a60, .9, dirt=1.2, k=2); s.seam((0, .35), (.9, .35), w=.008); s.put(s.box(0, .32, .9, .38), 0xbfa47c, a=.6); s.put(s.text(.22, .16, .06, 'FRAGILE'), 0x5a3322); s.put(s.text(.66, .54, .045, 'THIS SIDE UP'), 0x4a3a2a); s.put(s.box(.44, 0, .455, .7), 0xe0dccf); s.put(s.box(0, .2, .9, .212), 0xe0dccf)
    for name, col, title, ink in (('news0', 0x1c6e42, 'DAILY POST', 0x1c1c1c), ('news1', 0x1e2022, 'CITY WEEK', 0x1c6e42), ('news2', 0xc2532a, 'HOMES', 0x8c2a24)):
        s = Art(name, 0, 0, .5, .95, col, .45, dirt=1.7, k=3); s.put(s.box(.06, .42, .44, .84, .015), 0x15181b, .15, h=-.012); s.put(s.box(.09, .45, .41, .81), 0xd8d4c8, .8); s.put(s.text(.25, .765, .034, title), 0x222222)
        for y in np.arange(.48, .7, .022): s.put(s.box(.11, y, .24, y + .009), 0x8d8a82); s.put(s.box(.27, y, .39, y + .009), 0x8d8a82)
        s.put(s.box(.27, .6, .39, .71), 0x5d6a72); s.put(s.text(.25, .885, .045, 'FREE'), 0xf0eee6); s.put(s.box(.08, .11, .42, .36, .008), 0xe4e1d6 if name != 'news0' else 0xd8b62c, .7, h=.002); s.put(s.text(.25, .27, .042, title), ink); s.put(s.box(.13, .15, .37, .157), 0x55534e); s.put(s.box(.13, .18, .37, .187), 0x55534e); s.put(s.box(.16, .385, .34, .41, .01), 0x9a9c9e, .3, .8, .012); s.put(s.box(0, 0, .5, .05), 0x1c1c1e, h=.004)
        for _ in range(7): x, y, w = R.uniform(.02, .42), R.uniform(.08, .3), R.uniform(.03, .08); s.put(s.box(x, y, x + w, y + w * R.uniform(.5, 1), .006), int(R.choice([0xe9e6dc, 0x222222, 0xd23b2a, 0x3f7f5f, 0xe4c63a, 0xb7b7b2])), h=.001, a=.9)  # stickers
        L = [(R.uniform(.02, .48), R.uniform(.06, .4)) for _ in range(9)]; s.put(s.line(.012, *L), 0x111111 if k_(name) else 0xe8e8e8, a=.8)  # a tag
        t = Art(name + 's', 0, 0, .45, .95, col, .45, dirt=1.8, k=2.5); t.put(t.box(0, 0, .45, .05), 0x1c1c1e); t.put(t.line(.014, *[(R.uniform(.05, .4), R.uniform(.3, .8)) for _ in range(8)]), 0xe8e8e8 if k_(name) else 0x111111, a=.8)
        for _ in range(4): x, y = R.uniform(.03, .33), R.uniform(.1, .8); t.put(t.box(x, y, x + .08, y + .05, .006), int(R.choice([0xe9e6dc, 0x222222, 0xd23b2a])), h=.001, a=.9)
    s = Art('mesh', 0, 0, 1.8, .8, 0x141614, .7, dirt=1.4, k=1.8)  # the green wire basket: dark inside, a liner's edge folded over
    for x in np.arange(0, 1.8, .05): s.put(s.line(.012, (x, 0), (x, .8)), 0x2d5a3c, h=.006)
    for y in (.03, .2, .4, .6): s.put(s.box(0, y, 1.8, y + .03), 0x2d5a3c, h=.009)
    s.put(s.box(0, .7, 1.8, .8), 0x15171a, .3, h=.012); x = np.arange(s.W) / s.q; s.put(s.box(.62, .22, .98, .44, .02), 0x2a5438, h=.012); s.put(s.text(.8, .33, .045, 'LITTER'), 0xe6e8e4)
    s = Art('trash', 0, 0, .6, .6, 0x1a1b1c, .8, dirt=.6, k=2.5)
    for _ in range(60): x, y, w, h = R.uniform(0, .55), R.uniform(0, .55), R.uniform(.04, .12), R.uniform(.03, .09); q = R.uniform(0, 3.1); p = [(x + a * np.cos(q) - b * np.sin(q), y + a * np.sin(q) + b * np.cos(q)) for a, b in ((0, 0), (w, 0), (w, h), (0, h))]; s.put(s.poly(*p), int(R.choice([0xe8e4da, 0xc7b48a, 0x8c3a30, 0x3a6a4a, 0xd8d8d6, 0x5a5a58, 0xb89a68, 0x2f5c9a])), h=R.uniform(0, .02))
    s = Art('hyd', 0, 0, .8, .9, 0x1a1b1d, .5, .2, dirt=1.6, k=2.2); s.put(s.box(0, .62, .8, .9), 0xa9acad, .35, .7); s.put(s.box(0, 0, .8, .07), 0x26272a, h=.01); s.rivets(.03, .78, .1, .1, r=.012, d=.008); s.seam((0, .62), (.8, .62), d=.01)
    for _ in range(26): x, y, r = R.uniform(0, .8), R.uniform(.05, .85), R.exponential(.012) + .004; s.put(s.disc(x, y, r), 0x4a2c1c if y < .62 else 0x54565a, .9, 0)  # chips
    s = Art('iron', 0, 0, .3, 1.2, 0x1b1c1e, .55, .3, dirt=1.3, k=1.5)
    for _ in range(50): s.put(s.disc(R.uniform(0, .3), R.uniform(0, 1.2), R.exponential(.008) + .003), 0x46291a, .9, 0)
    s = Art('steel', 0, 0, .3, 1.2, 0x85898c, .4, .8, dirt=1.4, k=1.5)
    s = Art('wood', 0, 0, 1.8, .3, 0x6d4d32, .8, dirt=1.3, k=1.5); g = s.noise(.012, (30, 1)); s.col *= (.7 + .55 * g)[..., None]
    for x in (.12, .9, 1.68): s.put(s.disc(x, .07, .01), 0x8d8f90, h=.003); s.put(s.disc(x, .2, .01), 0x8d8f90, h=.003)
    s = Art('cone', 0, 0, .9, .75, 0xd2521b, .7, dirt=1.7, k=1.8); s.put(s.box(0, .33, .9, .45), 0xd9d8d2, .4); s.put(s.box(0, .52, .9, .6), 0xd9d8d2, .4)
    s = Art('mail', 0, 0, .62, 1.3, 0x1c3f78, .4, dirt=1.4, k=2.4); s.seam((.03, .95), (.59, .95)); s.seam((.03, .2), (.59, .2)); s.put(s.box(.08, .98, .54, 1.16, .01), 0x17345f, h=-.01); s.put(s.box(.12, 1.0, .5, 1.03, .01), 0x9a9c9e, .3, .8, .014); s.put(s.box(.06, .62, .56, .86, .01), 0xe9eaec, h=.001); s.put(s.text(.31, .77, .075, 'MAIL'), 0x1c3f78); s.put(s.box(.06, .64, .56, .675), 0xb5262c); s.put(s.box(.2, .3, .42, .5), 0xe4e2da, h=.001)
    for y in np.arange(.33, .48, .025): s.put(s.box(.22, y, .4, y + .01), 0x6b6b68)
    s.put(s.line(.013, *[(R.uniform(.05, .57), R.uniform(.22, .6)) for _ in range(9)]), 0xd9dbd8, a=.75)
    s = Art('mails', 0, 0, .55, 1.3, 0x1c3f78, .4, dirt=1.6, k=2.0); s.seam((.03, .95), (.52, .95)); s.put(s.line(.014, *[(R.uniform(.05, .5), R.uniform(.3, .9)) for _ in range(9)]), 0x111418, a=.8); s.put(s.box(.12, .5, .3, .62), 0xe4e2da, h=.001)
    s = Art('rubber', 0, 0, 2.2, .05, 0x1c1c1d, .9, dirt=1.2, k=1.5)
    for name, col in (('frame0', 0x8c2a24), ('frame1', 0x2c3f55)): s = Art(name, 0, 0, .1, .6, col, .4, .2, dirt=1., k=1.6)
    s = Art('crate', 0, 0, .33, .28, 0x2a5a94, .7, dirt=1.3, k=2.5)
    for x in np.arange(.03, .3, .055):
        for y in (.05, .12, .19): s.put(s.box(x, y, x + .035, y + .05), 0x101418, h=-.02)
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
    m = K['hydrant'] = Mesh(); lathe(m, [(.17, 0), (.17, .06), (.115, .08), (.105, .5), (.135, .52), (.135, .57), (.12, .6), (.1, .7), (.05, .76), (.035, .82), (0, .83)], 'hyd', 10, low=.5)
    tube(m, (-.2, .45, 0), (.2, .45, 0), .05, 'steel', 7); tube(m, (0, .43, 0), (0, .43, -.2), .065, 'steel', 7)
    for p, q in (((-.2, .45, 0), (-.23, .45, 0)), ((.2, .45, 0), (.23, .45, 0)), ((0, .43, -.2), (0, .43, -.235))): tube(m, p, q, .035, 'steel', 5)
    A = kit.Art_of('steel')
    for c, n, r in (((-.2, .45, 0), (-1, 0, 0), .05), ((.2, .45, 0), (1, 0, 0), .05), ((0, .43, -.2), (0, 0, -1), .065)):
        e = unit(np.cross(n, (0, 1, 0))); k = [m.v(tuple(np.add(c, r * (e * np.cos(t) + np.asarray((0, 1, 0)) * np.sin(t)))), n, 'steel', .15 + .1 * np.cos(t), .3 + .1 * np.sin(t), 1) for t in np.linspace(0, 2 * np.pi, 7, endpoint=False)]; [m.tri(k[0], k[i], k[i + 1]) for i in range(1, 6)]
    m = K['basket'] = Mesh(); lathe(m, [(.24, .02), (.3, .84)], 'mesh', 12, low=.55); T = np.linspace(0, 2 * np.pi, 13); mid = m.v((.02, .9, 0), (0, 1, 0), 'trash', .3, .3); e = [m.v((.29 * np.cos(t), .8 + .05 * np.sin(3 * t), .29 * np.sin(t)), unit((np.cos(t) * .3, 1, np.sin(t) * .3)), 'trash', .3 + .28 * np.cos(t), .3 + .28 * np.sin(t), .7) for t in T]; [m.tri(mid, e[k], e[k + 1]) for k in range(12)]
    m = K['basketful'] = Mesh(); m.add(K['basket']); bag(m, .42, .1, 0, .24, .42, 5); bag(m, -.1, .46, 0, .22, .36, 6, 'clear')
    # heaps: by the kerb on the evenings the trucks come
    m = K['heap'] = Mesh()
    for k, (x, z, y, r, h, a) in enumerate([(-1.0, 0, 0, .34, .55, 'bag'), (-.4, -.12, 0, .36, .62, 'bag'), (.22, .05, 0, .34, .56, 'bag'), (.8, -.06, 0, .33, .52, 'bag'), (-.12, .42, 0, .3, .46, 'bag'), (-.72, .02, .42, .31, .46, 'bag'), (.0, .06, .44, .32, .45, 'bag'), (1.32, .05, 0, .28, .42, 'bag')]): bag(m, x, z, y, r, h, 20 + k, a, (.1 * (-1) ** k, .05))
    m = K['recycling'] = Mesh()
    for k, (x, z, y, r, h) in enumerate([(-.6, 0, 0, .33, .52), (0, .05, 0, .35, .56), (.6, -.05, 0, .32, .5), (-.25, .02, .4, .29, .42)]): bag(m, x, z, y, r, h, 40 + k, 'clear', (.08 * (-1) ** k, 0))
    def bundle(m, x, z, w, d, h, turn):
        q = Mesh(); q.box(-w / 2, w / 2, 0, h, -d / 2, d / 2, 'card', (0, 0, min(1, w), min(.5, h)), 'LRFB', low=.6); A = kit.Art_of('cardtop'); q.quad([(w / 2, h, d / 2), (w / 2, h, -d / 2), (-w / 2, h, -d / 2), (-w / 2, h, d / 2)], 'cardtop', [(.9, 0), (.9, .7), (0, .7), (0, 0)], (0, 1, 0)); c, s = np.cos(turn), np.sin(turn); q.warp(lambda X, Y, Z: (x + c * X + s * Z, Y, z - s * X + c * Z), 1); m.add(q)
    m = K['boxes'] = Mesh(); bundle(m, -.3, 0, .9, .65, .24, .12); q = Mesh(); bundle(q, -.25, .02, .75, .55, .16, -.25); q.P = [(a, b + .24, c) for a, b, c in q.P]; m.add(q); bundle(m, .55, .06, .6, .5, .3, .5); bag(m, 1.05, -.05, 0, .3, .46, 60)
    def news(m, x, k):
        a = f'news{k}'; s = a + 's'; h = 1.02 + .05 * k; m.box(x - .24, x + .24, .02, h, -.2, .2, a, faces='FB', low=.75); m.box(x - .24, x + .24, .02, h, -.2, .2, s, faces='LR', low=.6); m.quad([(x + .24, h, .2), (x + .24, h, -.2), (x - .24, h, -.2), (x - .24, h, .2)], s, [(0, .6), (.45, .6), (.45, .94), (0, .94)], (0, 1, 0))
    m = K['news'] = Mesh(); [news(m, (k - 1) * .52, k) for k in range(3)]; m = K['news2'] = Mesh(); news(m, -.29, 2); news(m, .29, 0)
    m = K['mail'] = Mesh(); L, H, D = .31, 1.0, .27; m.box(-L, L, .12, H, -D, D, 'mail', (0, 0, .62, .95), 'FB', low=.7); m.box(-L, L, .12, H, -D, D, 'mails', (0, 0, .55, .95), 'LR', low=.7); n = 6; T = np.linspace(0, np.pi, n + 1)
    m.grid([[m.v((e * L, H + .27 * np.sin(t), -D * np.cos(t)), (0, np.sin(t), -np.cos(t)), 'mail', .31 + e * .31, .95 + .34 * min(1, 2 * min(k, n - k) / n), 1) for k, t in enumerate(T)] for e in (-1, 1)])
    for e in (-1, 1): c = m.v((e * L, H, 0), (e, 0, 0), 'mails', .27, .95); r = [m.v((e * L, H + .27 * np.sin(t), -D * np.cos(t)), (e, 0, 0), 'mails', .27 - .27 * np.cos(t), .95 + .27 * np.sin(t)) for t in T]; [m.tri(c, r[k], r[k + 1]) for k in range(n)]
    for x in (-.25, .25):
        for z in (-.2, .2): m.box(x - .025, x + .025, 0, .12, z - .025, z + .025, 'iron', (0, 0, .05, .12), 'LRFB', c=.6)
    def bike(m, z, f, lean, dx=0):
        q = Mesh(); W = .32; b, h, s, p, g, d = (-.5, W + .04, 0), (.38, .82, 0), (-.2, .8, 0), (-.08, .3, 0), (.55, W + .04, 0), .017
        for x in (-.5, .55): ring(q, x, W + .04, 0, W - .03, .018, 'rubber'); [q.quad([(x + (W - .02) * np.cos(t) - .004 * np.sin(t), W + .04 + (W - .02) * np.sin(t) + .004 * np.cos(t), 0), (x + (W - .02) * np.cos(t) + .004 * np.sin(t), W + .04 + (W - .02) * np.sin(t) - .004 * np.cos(t), 0), (x - (W - .02) * np.cos(t) + .004 * np.sin(t), W + .04 - (W - .02) * np.sin(t) - .004 * np.cos(t), 0), (x - (W - .02) * np.cos(t) - .004 * np.sin(t), W + .04 - (W - .02) * np.sin(t) + .004 * np.cos(t), 0)], 'steel', [(.1, .1), (.12, .1), (.12, .7), (.1, .7)], (0, 0, 1)) for t in (0, .8, 1.6, 2.4)]
        for a, c in ((p, h), (p, (-.22, .88, 0)), ((-.2, .78, 0), (h[0], .8, 0)), (b, p), (b, (-.2, .76, 0)), (h, g), (h, (.36, .95, 0))): tube(q, a, c, d, f, 4)
        q.box(-.36, -.1, .88, .93, -.06, .06, 'iron', (0, 0, .2, .2)); tube(q, (.38, .97, -.27), (.38, .97, .27), .014, 'iron', 4); ring(q, p[0], p[1], .05, .06, .006, 'iron', 8)
        c, s = np.cos(lean), np.sin(lean); q.warp(lambda X, Y, Z: (X + dx, Y * c - Z * s, z + Y * s + Z * c), 1); m.add(q)
    def rack(m):
        P = [(-.35, 0, 0), (-.35, .75, 0), (-.27, .86, 0), (.27, .86, 0), (.35, .75, 0), (.35, 0, 0)]; [tube(m, a, b, .024, 'steel', 6) for a, b in zip(P, P[1:])]
    m = K['rack'] = Mesh(); rack(m); bike(m, .13, 'frame0', -.06)
    m = K['rack2'] = Mesh(); rack(m); bike(m, .13, 'frame1', -.05, .1); bike(m, -.14, 'frame0', .07, -.12)
    m = K['cone'] = Mesh(); m.box(-.18, .18, 0, .04, -.18, .18, 'cone', (0, 0, .36, .04), 'LRFBT'); lathe(m, [(.13, .03), (.03, .7), (0, .705)], 'cone', 9, low=.7)
    m = K['crates'] = Mesh(); [m.box(x - .165, x + .165, y, y + .28, z - .165, z + .165, 'crate', low=.7) for x, y, z in ((-.2, 0, 0), (-.19, .285, .02), (.2, 0, .04))]
    m = K['hole'] = Mesh(); n = 14; c = m.v((0, .012, 0), (0, 1, 0), 'hole', 0, 0); r = [m.v((.41 * np.cos(t), .012, .41 * np.sin(t)), (0, 1, 0), 'hole', .41 * np.cos(t), .41 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, n + 1)]; [m.tri(c, r[k], r[k + 1]) for k in range(n)]

def main():
    t = time.time(); arts(); build(); [a.finish() for a in Art.ALL]; O, at, size = kit.pack(Art.ALL, 1024, 6); im = Image.fromarray(np.round(np.clip(O[0], 0, 1) * 255).astype(np.uint8)); im.save(f'{ROOT}/tex/street.webp', quality=92, method=6)
    os.makedirs(f'{ROOT}/tools/models/made/street', exist_ok=True); print(size, os.path.getsize(f'{ROOT}/tex/street.webp') // 1024, 'KB', kit.glb(f'{ROOT}/tools/models/made/street/street.glb', K, at, size), f'{time.time() - t:.0f} s')
    if '--look' in sys.argv: look(sys.argv[sys.argv.index('--look') + 1], im, at, size)
def look(path, im, at, size):
    """a plain picture of all of them, a sun and a sky over them: no 3D tool needed"""
    T = (np.asarray(im) / 255.) ** 2.2; W, H = 1500, 900; S = 3; n = len(K); Z = None; sheet = Image.new('RGB', (W, H)); cols = 5; rows = -(-n // cols); w, h = W // cols, H // rows; f = np.array([.45, .42, -.79]); f /= np.linalg.norm(f); rt = unit(np.cross(f, (0, 1, 0))); up = np.cross(rt, f); sun = unit((.5, .9, -.45))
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
