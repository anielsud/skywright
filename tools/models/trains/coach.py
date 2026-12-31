"""A car with people in it, whatever railroad's: its body from its outline, its ends, its wheels and what hangs under it, near, middling and far. cars.py says what each kind is made of."""
import numpy as np
import kit
from kit import Art, Mesh, Art_of, round_normals, unit
from fit import Face, swatches

STEEL, STEEL_DARK, BLACK, RUBBER = 0xc6c8c8, 0x9da0a1, 0x15171a, 0x1b1c1d
AMBER = 0xff9a2e

# ---- what every one of them wears
ROUTES = (('N', 0xf5b51e, 0x15110a), ('Q', 0xf5b51e, 0x15110a), ('R', 0xf5b51e, 0x15110a), ('F', 0xff6319, 0xffffff), ('D', 0xff6319, 0xffffff), ('J', 0x9c6532, 0xffffff), ('M', 0xff6319, 0xffffff), ('L', 0x9b9ea1, 0xffffff), ('A', 0x2450ad, 0xffffff), ('G', 0x6cbe45, 0xffffff), ('1', 0xee352e, 0xffffff), ('2', 0xee352e, 0xffffff), ('4', 0x00933c, 0xffffff), ('5', 0x00933c, 0xffffff), ('6', 0x00933c, 0xffffff), ('7', 0xb933ad, 0xffffff))
def under():
    """what every one of them wears: what hangs under a floor, the figures of their numbers, the lines' signs (kern/trainsDraw.h ROUTE counts on their order, gfx/materials/inst_std_low.mat on how big they are)"""
    swatches(); a = Art('digits', 0, 0, 1, .2, 0x121314, .45, 0, .6, 250 / kit.S); [a.put(a.text(.05 + .1 * k, .1, .155, str(k)), 0xf4f4f4, .45) for k in range(10)]
    a = Art('routes', 0, 0, 4.8, .3, 0x07080a, .15, 0, .3, 200 / kit.S); [(a.put(a.disc(.15 + .3 * k, .15, .125), c, .5, 0, None, .95), a.put(a.text(.15 + .3 * k, .147, .135, t), f, .5, 0, None, .95 if f == 0xffffff else .02)) for k, (t, c, f) in enumerate(ROUTES)]
    a = Art('box', 0, 0, 3.2, .62, 0x74828c, .62, .1, 1.1)
    for x0, x1 in ((.03, .78), (.84, 1.7), (1.76, 2.3), (2.36, 3.17)): a.put(a.box(x0, .05, x1, .58, .015), (0x7c8b95, 0x6d7a84, 0x7a838b, 0x68747d)[round(x0) % 4], .6, .25, .03); a.rivets(x0 + .06, x1 - .05, .53, .12); a.rivets(x0 + .06, x1 - .05, .10, .12); a.lift(a.box(x0 + .1, .2, x0 + .16, .42), .02)
    a.put(a.box(.95, .2, 1.35, .42, .01), 0xb9b9ae, .7, 0, .032); a.put(a.box(1.9, .28, 2.1, .44), 0xc9a227, .7, 0, .032); a.put(a.box(2.5, .15, 3.0, .45), 0x3b4247, .7, .2, .02)
    g = Art('grid', 0, 0, 1.7, .62, 0x8c7660, .75, .1, 1.3); g.grille(.05, .06, .82, .56, .075, False, 0x120f0d, 0x86705a); g.grille(.88, .06, 1.65, .56, .075, False, 0x120f0d, 0x7c6650)
    d = Art('dark', 0, 0, 1, .5, 0x25272a, .85, .15, 1.2); d.lift(d.box(.1, .1, .9, .4, .02), .02); d.rivets(.15, .85, .35, .1)
    w = Art('wheel', -.5, -.5, .5, .5, 0x3a332c, .7, .5, 1.2); w.put(w.disc(0, 0, .5), 0x8d8a86, .3, .9, .02); w.put(w.disc(0, 0, .45), 0x4a4038, .75, .4, .0); w.put(w.disc(0, 0, .33), 0x3e362f, .8, .4, -.03); w.put(w.disc(0, 0, .16), 0x54493f, .7, .5, .04); w.put(w.disc(0, 0, .09), 0x2a2622, .6, .5, .05)
    b = Art('bogie', -1.75, .1, 1.75, 1.0, 0x33322f, .8, .3, 1.8); b.lift(b.poly((-1.7, .5), (-1.3, .72), (-.6, .72), (-.4, .55), (.4, .55), (.6, .72), (1.3, .72), (1.7, .5), (1.7, .38), (-1.7, .38)), .05)
    for s in (-1, 1): b.put(b.disc(s * 1.04, .45, .17), 0x4d4a45, .6, .5, .08); b.put(b.disc(s * 1.04, .45, .08), 0x6a665e, .5, .6, .1); [b.lift(b.box(s * c - .07, .5, s * c + .07, .86, .02), .05) for c in (.62, 1.45)]
    for k in range(6): b.put(b.box(-.24, .36 + k * .07, .24, .40 + k * .07, .015), 0x57534c, .6, .5, .09)
    b.put(b.box(-1.1, .2, 1.1, .3), 0x7a5a30, .8, 0, .03); e = Art('gap', -.6, 0, .6, 2.4, 0x17181a, .9, 0, .5); [e.lift(e.box(-.6, y, .6, y + .05), .03) for y in np.arange(.05, 2.4, .1)]
    y = Art('yellow', 0, 0, .5, .3, 0xc58a1c, .7, 0, 1.4); y.lift(y.box(.05, .05, .45, .25, .02), .02); c = Art('coupler', -.35, -.25, .35, .25, 0x4c4b49, .6, .6, 1.3); c.put(c.box(-.3, -.2, .3, .2, .04), 0x66645f, .5, .7, .05); c.put(c.disc(-.13, 0, .09), BLACK, .8, .2, -.03); c.put(c.disc(.15, 0, .07), 0x7d7a73, .4, .8, .08); c.put(c.box(-.25, -.19, .25, -.12), 0x2b2b2b, .7, .3, .07)
    h = Art('hatch', 0, -.78, 4.4, .78, 0x8a8d8e, .55, .5, 1.7); [h.grille(.14 + k * 1.06, y0, 1.06 + k * 1.06, y0 + .62, .062, True, 0x191a1b, 0x6d7072) for k in range(4) for y0 in (-.7, .08)]; h.rivets(.07, 4.35, 0, .1); h.rivets(.07, 4.35, .74, .1); h.rivets(.07, 4.35, -.74, .1)
    q = Art('walk', 0, 0, 4, 1.2, 0x5c5f60, .7, .3, 1.6, .6); X, Y = (np.arange(q.W) / q.q)[None], (np.arange(q.H) / q.q)[:, None]; q.put((np.sin(2 * np.pi * X / .1) * np.sin(2 * np.pi * Y / .06)) > .1, 0x2a2c2d, .8, .1, -.02); q = Art('pale', 0, 0, 3, .6, 0xd0cec6, .65, .05, 1.7, .7); q.paint[:] = .3; q.rivets(.1, 2.9, .5, .15)
    z = Art('tail', 0, 0, .3, .3, 0x101010, .4, .2, 0)


def bogies(m, at, half, wheel=.43, base=1.04, near=True, c=.62):
    for z in at if isinstance(at, (list, tuple)) else (-at, at):
        for s in (-1, 1):
            if near:
                for a in (-1, 1): m.wheel(s * .76, wheel, z + a * base, wheel, .13, 'wheel', s, 18, c)
                m.slab([(z - 1.7, .5), (z - 1.3, .72), (z - .6, .74), (z - .4, .84), (z + .4, .84), (z + .6, .74), (z + 1.3, .72), (z + 1.7, .5), (z + 1.45, .3), (z + .6, .36), (z + .3, .22), (z - .3, .22), (z - .6, .36), (z - 1.45, .3)][::-1], .86, 1.12, 'bogie', (-z, 0), s, c + .1, c * .7)
            else: m.quad([(s * 1.1, .12, z - s * -1.6), (s * 1.1, .12, z + s * -1.6), (s * 1.1, .85, z + s * -1.6), (s * 1.1, .85, z - s * -1.6)], 'bogie', [(-1.6, .12), (1.6, .12), (1.6, .85), (-1.6, .85)], (s, 0, 0), (c * .6, c * .6, c, c))
        if near: m.box(-.86, .86, .38, .62, z - .3, z + .3, 'dark', c=.4); [m.box(-.7, .7, wheel - .08, wheel + .08, z + a * base - .08, z + a * base + .08, 'dark', c=.35) for a in (-1, 1)]

class Body:
    """L: how long; wall: half its outline (x, y) from its lowest edge to the gutter; roof: on to the middle; rw, rr: how round its ends are, at its walls and over its roof"""
    def __init__(s, L, wall, roof, rw=.12, rr=.3, stations=(), levels=None, same=False):
        """stations: how far from its ends it has corners more, levels: at which heights its ends have: where a nose is bent (Mesh.warp); same: both its sides show the same from its front to its back (so nothing to read on them; 2: and what is fitted to them is so too)"""
        s.stations, s.levels, s.same = stations, levels, same; s.L, s.wall, s.roof, s.rw, s.rr = L, wall, [wall[-1]] + roof, rw, rr; s.arc = np.concatenate([[0], np.cumsum([np.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(s.roof, s.roof[1:])])])
    def ring(s, p, n, f, front, sharp): a = f * np.pi / 2; r = front; return (p[0] - n[0] * r * (1 - np.cos(a)), p[1] - n[1] * r * (1 - np.cos(a))), r * (1 - np.sin(a)), (n[0] * np.cos(a), n[1] * np.cos(a), np.sin(a))
    def make(s, m, side, roof, front, back, detail, floor=.86, holes=()):
        """detail: 2 near, 1 middling, 0 far; holes: (from, to) along its sides, up to its lowest edge from (y): cut out of its walls when near"""
        L = s.L; allp = [(p, n, side, p[1]) for p, n in zip(s.wall, round_normals(s.wall))] + [(p, n, roof, a) for p, n, a in zip(s.roof, round_normals(s.roof), s.arc)]; nw = len(s.wall)
        if detail == 1: allp = [q for k, q in enumerate(allp) if k in (0, 1, nw - 1, nw) or (k > nw and ((len(allp) - 1 - k) % 2 == 0))]
        if detail == 0: allp = [allp[1], allp[nw - 1], allp[nw], allp[nw + (len(allp) - nw) // 2], allp[-1]]; allp[0] = (s.wall[0], allp[0][1], side, s.wall[0][1])
        steps = {2: 5, 1: 2, 0: 1}[detail]; cut = next(k for k, q in enumerate(allp) if q[2] == roof); rad = lambda q: s.rw + (s.rr - s.rw) * min(1, max(0, (q[0][1] - s.wall[-1][1]) / .3)) if detail else 0
        for sgn in (1, -1):
            for lo, hi_ in ((0, cut), (cut, len(allp))):
                rows = []
                for q in allp[lo:hi_]:
                    row = []; r = rad(q)
                    for e in (-1, 1):
                        F = [k / (steps - 1) for k in range(steps)][::-1] if steps > 1 else [0]
                        if e > 0: F = F[::-1]
                        for f in F:
                            p, dz, n = s.ring(q[0], q[1], f, r, 0); z = e * (L / 2 - dz); along = L / 2 + (z if q[2] == roof or s.same else -z * sgn); row.append(m.v((sgn * p[0], p[1], z), (sgn * n[0], n[1], e * n[2]), q[2], along, q[3], .72 if q[0][1] < 1.05 else 1.))
                    if s.stations: k = len(row) // 2; row[k:k] = [m.v((sgn * q[0][0], q[0][1], z), (sgn * q[1][0], q[1][1], 0), q[2], L / 2 + (z if q[2] == roof or s.same else -z * sgn), q[3], .72 if q[0][1] < 1.05 else 1.) for z in [-L / 2 + d for d in s.stations] + [L / 2 - d for d in s.stations[::-1]]]
                    rows.append(row)
                if detail == 2 and lo == 0 and holes: s.cut(m, allp[lo:hi_], side, sgn, holes, rows)
                else: m.grid(rows)
        for e, art in ((-1, front), (1, back)):
            o = [s.ring(q[0], q[1], 1, rad(q), 0)[0] for k, q in enumerate(allp) if k != cut]; o = [(x, y) for x, y in o] + [(-x, y) for x, y in o[::-1][1 if o[-1][0] == 0 else 0:]]; cx, cy = 0, np.mean([p[1] for p in o]); z = e * L / 2
            if s.levels: # (a net, for a nose to be bent from)
                h = [(x, y) for x, y in o[:len(o) // 2 + 1]]; xs, ys = [q[0] for q in h], [q[1] for q in h]; Y = sorted(set([round(v, 4) for v in ys] + [v for v in s.levels if ys[0] < v < ys[-1]])); X = np.linspace(-1, 1, (3, 5, 9)[detail]); m.grid([[m.v((t * np.interp(y, ys, xs), y, z), (0, 0, e), art, t * np.interp(y, ys, xs) * e, y, .8 if y < 1.05 else 1.) for t in X] for y in Y]); continue
            k0 = m.v((cx, cy, z), (0, 0, e), art, cx * e, cy); k = [m.v((x, y, z), (0, 0, e), art, x * e, y, .8 if y < 1.05 else 1.) for x, y in o]
            for a in range(len(k)): m.tri(k0, k[a], k[(a + 1) % len(k)])
        if detail: m.box(-s.wall[0][0] + .02, s.wall[0][0] - .02, floor, s.wall[0][1] + .02, -L / 2 + .1, L / 2 - .1, 'dark', faces='LRFBU', c=.5)
        else: m.box(-1.2, 1.2, .25, s.wall[0][1], -L / 2 + .6, L / 2 - .6, 'dark', faces='LRFB', c=.6)
    def cut(s, m, prof, art, sgn, holes, rows):
        """a wall with holes (u0, u1, v0, v1): its round ends as they are, the rest in pieces round them"""
        n = len(rows[0]); k = n // 2 - len(s.stations); m.grid([r[:k] for r in rows]); m.grid([r[n - k:] for r in rows]); L = s.L; ys = sorted({q[0][1] for q in prof} | {h[2] for h in holes} | {h[3] for h in holes}); q_ = -1 if s.same else sgn; us = [s.rw] + sorted([v for h in holes for v in h[:2]] + [v for d in s.stations for v in (d, L - d)]) + [L - s.rw]; Y, X = [q[0][1] for q in prof], [q[0][0] for q in prof]; NX, NY = [q[1][0] for q in prof], [q[1][1] for q in prof]
        for a, b in zip(us, us[1:]):
            for y0, y1 in zip(ys, ys[1:]):
                if any(h[0] - 1e-6 <= a and b <= h[1] + 1e-6 and h[2] - 1e-6 <= y0 and y1 <= h[3] + 1e-6 for h in holes) or b - a < 1e-6: continue
                i = [m.v((sgn * np.interp(y, Y, X), y, q_ * (L / 2 - u)), (sgn * np.interp(y, Y, NX), np.interp(y, Y, NY), 0), art, u, y, .72 if y < 1.05 else 1.) for u, y in ((a, y0), (b, y0), (b, y1), (a, y1))]; m.tri(i[0], i[1], i[2]); m.tri(i[0], i[2], i[3])
    def hatch(s, m, art, z0, z1, wide, up=.05):
        """a raised piece of its roof, wide m to each side of its middle"""
        p = [(-x, y) for x, y in s.roof if x < wide][:-1] + [(x, y) for x, y in s.roof[::-1] if x < wide]; X = [-wide] + [q[0] for q in p] + [wide]; xs, ys = zip(*sorted((x, y) for x, y in s.roof)); Y = [np.interp(abs(x), xs, ys) + up for x in X]; N = round_normals(list(zip(X, Y))); N = [n if n[1] > 0 else -n for n in N]
        a = Art_of(art); rows = [[m.v((x, y, z), (n[0], n[1], 0), art, a.x0 + (a.x1 - a.x0) * t, x) for t, z in ((0, z0), (1, z1))] for x, y, n in zip(X, Y, N)]; m.grid(rows)
        for z, e in ((z0, -1), (z1, 1)):
            for i in range(len(X) - 1): m.quad([(X[i], Y[i] - up - .02, z), (X[i + 1], Y[i + 1] - up - .02, z), (X[i + 1], Y[i + 1], z), (X[i], Y[i], z)], 'dark', [(0, 0), (.1, 0), (.1, .1), (0, .1)], (0, 0, e))
        for k, e in ((0, -1), (-1, 1)): m.quad([(X[k], Y[k] - up - .03, z0), (X[k], Y[k] - up - .03, z1), (X[k], Y[k], z1), (X[k], Y[k], z0)], 'dark', [(0, 0), (1, 0), (1, .1), (0, .1)], (e, 0, 0))

# ---- a whole one
class Car:
    """what most of them share: doors (x, y0, y1, half, its panes, how round, leaves: 2 or 1), windows (x, y0, y1, half, r, bar), on both sides alike. Its livery is painted on .a (side), .r (roof), .f and .b (ends) between making it and .fit()"""
    def __init__(s, name, B, doors, wins, k=1., side=(STEEL, .36, .5), roof=(0x9a9c9c, .5, .5), front=(0xe6e8e7, .42, 0.), back=(0x7f878c, .5, .3), dirt=1., kf=2., rk=.6, pad=.09, deep=.05):
        s.n, s.B, s.L, s.doors, s.wins, s.pad, s.deep = name, B, B.L, doors, wins, pad, deep; w, r = B.wall, B.roof; W = max(p[0] for p in w)
        s.a = Art(name + ' side', 0, w[0][1], B.L, w[-1][1], *side, dirt, k, True); s.r = Art(name + ' roof', 0, 0, B.L, B.arc[-1], *roof, 1.2 * dirt, rk); s.f = Art(name + ' front', -W, w[0][1], W, r[-1][1], *front, .9 * dirt, kf, True); s.b = Art(name + ' back', -W, w[0][1], W, r[-1][1], *back, 1.5 * dirt, 1., True)
        s.f.k_ = kf; s.M = [Mesh(), Mesh(), Mesh()]
    def fit(s, frame=STEEL_DARK, col=STEEL, rough=.36, metal=.5, rim=0x8f9294, belt=(), gap=True):
        """its doors and windows, painted; belt: heights of the seams between the doors; its back's door"""
        a = s.a
        for x, y0, y1, half, g, r, n in s.doors:
            if n == 2: leaves(a, x, y0, y1, half, g, r=r, frame=frame, col=col, rough=rough, metal=metal, pad=s.pad)
            else: a.put(a.box(x - half - s.pad, y0 - .02, x + half + s.pad, y1 + s.pad, .07), frame, .3, metal, .016); a.put(a.box(x - half, y0, x + half, y1, .05), col, rough, metal, -.022); a.put(a.box(x - g[0] - .03, g[1] - .03, x + g[0] + .03, g[2] + .03, r + .03), RUBBER, .7, 0, -.014); a.glass(a.box(x - g[0], g[1], x + g[0], g[2], r))
            [a.touched(x + e, (y0 + y1) / 2 - .1, .14, .6, .7) for e in (-half - .1, 0, half + .1)]
        for x, y0, y1, half, r, bar in s.wins: window(a, x, y0, y1, half, r, bar, rim)
        e = sorted([0, s.L] + [v for d in s.doors for v in (d[0] - d[3] - s.pad, d[0] + d[3] + s.pad)])
        for x0, x1 in zip(e[::2], e[1::2]):
            for y in belt: a.seam((x0, y), (x1, y)); a.lift(a.box(x0, y + .015, x1, y + .035), .006)
            a.rivets(x0 + .06, x1 - .04, a.y0 + .07, .15)
        a.lift(a.box(0, a.y1 - .06, s.L, a.y1), .02); b, h = s.b, s.B.roof[-1][1]
        if gap: b.put(b.box(-.46, 1.12, .46, 3.2, .06), 0x9da2a5, .4, .6, .03); b.put(b.box(-.38, 1.15, .38, 3.1, .05), 0x82888b, .45, .6, -.01); b.glass(b.box(-.25, 2.15, .25, 2.98, .09), light=.55); [b.lift(b.box(q * .95 - .28, 1.3, q * .95 + .28, 2.9, .05), -.015) for q in (-1, 1)]; b.put(b.box(-1.45, b.y0, 1.45, b.y0 + .15), 0x2a2b2c, .8, .1, .04)
        return s
    def build(s, numbers=(), rails=True, sides=(1, -1), floor=.86, rim='bright', open_=()):
        """its three shapes, with what is fitted to its sides on the near one; numbers: (x, y, how tall); open_: where its skirt leaves its wheels free (x0, x1, up to y)"""
        n = s.n
        for d, m in zip((2, 1, 0), s.M): s.B.make(m, n + ' side', n + ' roof', n + ' front', n + ' back', d, floor=floor, holes=[(x - h, x + h, y0, y1) for x, y0, y1, h, *_ in s.doors] + [(x0, x1, s.B.wall[0][1], y) for x0, x1, y in open_])
        for sgn in sides:
            S = Face.side(s.M[0], n + ' side', s.B, sgn)
            for x, y0, y1, half, g, r, k in s.doors:
                if k == 2: door(S, x, y0, y1, half, g, r, s.deep, s.pad)
                else: door1(S, x, y0, y1, half, g, r, s.deep, s.pad)
                if rails and k == 1: [S.tube([(x + e, y0 + .25, 0), (x + e, y0 + .25, .06), (x + e, y0 + 1.25, .06), (x + e, y0 + 1.25, 0)], .013) for e in (-half - .17, half + .17)]
            for x, y0, y1, half, r, bar in s.wins: S.window(x, y0, y1, half, r, bar=bar, art=rim)
            for x, y, h in numbers: S.number(x, y, h)
            if rim: S.bar(s.B.rw, s.a.y1 - .025, s.L - s.B.rw, s.a.y1, .02, rim if rim == 'body' else 'bright')
        s.E = Face.end(s.M[0], n + ' front', -s.L / 2); return s.M
    def below(s, at, spans, half=1.3, low=.32, high=.88, seed=1, base=1.04, box='box', third='yellow'):
        """wheels, and between them what a floor carries: spans (from, to)"""
        n, m, f = s.M; bogies(n, at, half + .1, base=base); bogies(m, at, half + .1, near=False); R = np.random.default_rng(seed)
        for a, b in spans:
            m.box(-half + .05, half - .05, low + .02, high, a, b, box, faces='LRU', c=.65, low=.4)
            for q in (-1, 1):
                z = a
                while z < b - .5:
                    w = min(b - z, R.choice([1.3, 1.7, 2.4, 3.1])); g = R.random() < .4 and w < 2; d = R.uniform(0, .12); n.box(*sorted((q * .5, q * (half - d * .6))), low + d, high, z, z + w - .1, 'grid' if g else box, faces='LRFBU', c=.75, low=.47); z += w
                n.box(*sorted((q * (half - .1), q * (half + .06))), .55, .8, (a + b) / 2 - .3, (a + b) / 2 + .3, third, c=.85)
    def ends(s, step=.95, gap=True, couple=True, half=1.3):
        L2 = s.L / 2; n = s.M[0]
        for m in s.M[:2]: m.box(-.16, .16, .55, .85, -L2 - .25, L2 + .25, 'dark', faces='LRUT', c=.4)
        n.box(-half, half, step, step + .13, -L2 - .07, -L2 + .1, 'dark', faces='LRFTU', c=.9)
        if couple: n.box(-.3, .3, .5, .85, -L2 - .32, -L2 - .02, 'coupler', faces='LRFTU', c=.8)
        if gap: [n.box(q * .75 - .06, q * .75 + .06, 1.0, 3.0, L2, L2 + .24, 'gap', faces='LRB', c=.8) for q in (-1, 1)]
    def forms(s, head, tail, r=.12, bent=None): return dict(near=s.M[0], mid=s.M[1], far=s.M[2], **{k: (lambda q: q.warp(bent, s.L) if bent else q)(lamps_at(p, r=w)) for k, p, w in (('head', head, r), ('tail', tail, r * .85))})
def lamps_at(points, back=False, r=.12):
    """its lamps as they shine: a round each, a little out from its end"""
    m = Mesh(); [(lambda F: F.pane(F.round_(x if back else x, y, r * .85, 12), 0, map=lambda u, v: (.15, .15)))(Face.end(m, 'tail', z, back)) for x, y, z in points]; return m
def pipe(m, pts, r, art='chain', n=5, c=1.): Face(m, art, lambda u, v, o: (u, v, o), None).tube(pts, r, art, n, c)
def pantograph(m, z, y, near=True, up=.55, s=1):
    """what takes a train's current from the wire, folded half down, on four insulators"""
    if not near: m.box(-.75, .75, y + up * .5, y + up * .5 + .05, z - .5, z + .6, 'red', c=1); return
    for x in (-.5, .5): pipe(m, [(x, y + .12, z - .6), (x, y + .12, z + .6)], .03, 'red'); [m.box(x - .05, x + .05, y, y + .12, z + e - .05, z + e + .05, 'red', c=.7) for e in (-.55, .55)]
    for q in (-.55, .55): pipe(m, [(-.5, y + .12, z + q), (.5, y + .12, z + q)], .03, 'red')
    for x in (-1, 1): pipe(m, [(x * .3, y + .14, z + s * .5), (x * .12, y + .14 + up * .45, z - s * .75)], .032, 'red'); pipe(m, [(x * .12, y + .14 + up * .45, z - s * .75), (x * .42, y + .14 + up, z + s * .3)], .025, 'red')
    for q in (-.14, .14): pipe(m, [(-.95, y + .04 + up, z + s * .3 + q), (-.72, y + .16 + up, z + s * .3 + q), (.72, y + .16 + up, z + s * .3 + q), (.95, y + .04 + up, z + s * .3 + q)], .025, 'rubber')

# ---- on its sides
def leaves(a, x, y0, y1, half, glass, gap=.0, col=STEEL, frame=STEEL_DARK, r=.09, pad=.09, rough=.36, metal=.5):
    """a door of two leaves, its middle at x, in a frame let into the wall; glass: (from its middle line, how wide, y0, y1), how round"""
    a.put(a.box(x - half - pad, y0 - .02, x + half + pad, y1 + pad, .07), frame, .3, .65, .016); a.put(a.box(x - half, y0, x + half, y1, .05), col, rough, metal, -.022)
    for s in (-1, 1): a.put(a.box(*sorted((x + s * (glass[0] - .035), x + s * (glass[0] + glass[1] + .035)))[:1], glass[2] - .035, max(x + s * (glass[0] - .035), x + s * (glass[0] + glass[1] + .035)), glass[3] + .035, r + .035), 0x3a3d3f, .5, .3, -.014); g = sorted((x + s * glass[0], x + s * (glass[0] + glass[1]))); a.glass(a.box(g[0], glass[2], g[1], glass[3], r))
    a.put(a.box(x - .016, y0, x + .016, y1), RUBBER, .8, 0, -.03); a.put(a.box(x - half - pad, y0 - .05, x + half + pad, y0 - .01), 0x77797a, .4, .8, .03)
def door(F, x, y0, y1, half, glass, r=.09, deep=.05, pad=.09):
    """near: its two leaves deep in the wall, the frame round them, their panes; as leaves() paints it"""
    m = F.m
    for s in (-1, 1):
        a, b = sorted((x + s * .012, x + s * half)); Q = [(a, y0), (b, y0), (b, y1), (a, y1)]; m.quad([F.at(*p, -deep) for p in Q], F.art, Q, F.dir(*Q[0], 0, 0, 1), .92); u0, u1 = sorted((x + s * glass[0], x + s * (glass[0] + glass[1])))
        E = F.rounded(u0 - .03, glass[2] - .03, u1 + .03, glass[3] + .03, r + .03, 5); I = [(p[0], p[1]) for p in E]; G = Face(m, F.art, lambda u, v, o: F.at(u, v, o - deep), F.frame); G.ring(I, .04, .012, 'rubber'); G.pane(G.shrunk(I, .03), .003)
        w = x + s * half; m.quad([F.at(w, y0, -deep), F.at(w, y0, 0), F.at(w, y1, 0), F.at(w, y1, -deep)], 'bright', [(0, 0), (0, .1), (1.9, .1), (1.9, 0)], F.dir(w, y0, -s, 0, 0), .6)
        m.quad([F.at(x + s * .0125, y0, -deep), F.at(x + s * .0125, y0, -deep + .012), F.at(x + s * .0125, y1, -deep + .012), F.at(x + s * .0125, y1, -deep)], 'rubber', [(0, 0), (0, .1), (1.9, .1), (1.9, 0)], F.dir(x, y0, -s, 0, 0), .6)
    G = Face(m, F.art, lambda u, v, o: F.at(u, v, o - deep), F.frame); G.bar(x - .02, y0, x + .02, y1, .014, 'rubber', c=.8)
    m.quad([F.at(x - half, y1, -deep), F.at(x + half, y1, -deep), F.at(x + half, y1, 0), F.at(x - half, y1, 0)], 'bright', [(0, 0), (1.2, 0), (1.2, .1), (0, .1)], (0, -1, 0), .5); m.quad([F.at(x - half, y0, -deep), F.at(x + half, y0, -deep), F.at(x + half, y0, .03), F.at(x - half, y0, .03)], 'bright', [(0, 0), (1.2, 0), (1.2, .1), (0, .1)], (0, 1, 0), .9)
    F.bar(x - half - pad, y0, x - half, y1 + pad, .014); F.bar(x + half, y0, x + half + pad, y1 + pad, .014); F.bar(x - half, y1, x + half, y1 + pad, .014); F.bar(x - half - pad, y0 - .05, x + half + pad, y0, .035, c=.85); F.bar(x - half - pad - .04, y1 + pad, x + half + pad + .04, y1 + pad + .025, .035)
def door1(F, x, y0, y1, half, g, r=.09, deep=.05, pad=.09):
    """near: a door of one leaf; g: its pane (half as wide, y0, y1)"""
    m = F.m; Q = [(x - half, y0), (x + half, y0), (x + half, y1), (x - half, y1)]; m.quad([F.at(*p, -deep) for p in Q], F.art, Q, F.dir(*Q[0], 0, 0, 1), .92); G = Face(m, F.art, lambda u, v, o: F.at(u, v, o - deep), F.frame); I = F.rounded(x - g[0] - .035, g[1] - .035, x + g[0] + .035, g[2] + .035, r + .03, 5); G.ring(I, .045, .012, 'rubber'); G.pane(G.shrunk(I, .035), .003)
    for w, q in ((x - half, 1), (x + half, -1)): m.quad([F.at(w, y0, -deep), F.at(w, y0, 0), F.at(w, y1, 0), F.at(w, y1, -deep)], 'bright', [(0, 0), (0, .1), (1.9, .1), (1.9, 0)], F.dir(w, y0, q, 0, 0), .6)
    m.quad([F.at(x - half, y1, -deep), F.at(x + half, y1, -deep), F.at(x + half, y1, 0), F.at(x - half, y1, 0)], 'bright', [(0, 0), (1.2, 0), (1.2, .1), (0, .1)], (0, -1, 0), .5); m.quad([F.at(x - half, y0, -deep), F.at(x + half, y0, -deep), F.at(x + half, y0, .03), F.at(x - half, y0, .03)], 'bright', [(0, 0), (1.2, 0), (1.2, .1), (0, .1)], (0, 1, 0), .9)
    F.bar(x - half - pad, y0, x - half, y1 + pad, .014); F.bar(x + half, y0, x + half + pad, y1 + pad, .014); F.bar(x - half, y1, x + half, y1 + pad, .014); F.bar(x - half - pad, y0 - .05, x + half + pad, y0, .035, c=.85); G.tube([(x + half * .72, y0 + .85, 0), (x + half * .72, y0 + .85, .05), (x + half * .72, y0 + 1.1, .05), (x + half * .72, y0 + 1.1, 0)], .011)
def window(a, x, y0, y1, half, r=.07, bar=None, rim=0x8f9294, edge=.045):
    a.put(a.box(x - half - edge, y0 - edge, x + half + edge, y1 + edge, r + edge * .8), rim, .3, .85, .014); a.put(a.box(x - half - .012, y0 - .012, x + half + .012, y1 + .012, r + .01), RUBBER, .8, 0, .004); a.glass(a.box(x - half, y0, x + half, y1, r))
    if bar: a.put(a.box(x - half, bar - .022, x + half, bar + .022), rim, .35, .8, .006, 0)
def sign(a, x, y, w, h, words, col=AMBER, size=None):
    a.put(a.box(x - w / 2, y - h / 2, x + w / 2, y + h / 2, .01), 0x0b0b0c, .25, 0, None, 0); a.put(a.text(x, y, size or h * .52, words), col, .6, 0, None, .95)
def flag(a, x, y, h):
    w = h * 1.75; a.put(a.box(x - w / 2, y - h / 2, x + w / 2, y + h / 2), 0xf2f2f2, .4, 0); [a.put(a.box(x - w / 2, y + h / 2 - (k + 1) * h / 13, x + w / 2, y + h / 2 - k * h / 13), 0xb22234) for k in range(0, 13, 2)]
    a.put(a.box(x - w / 2, y + h / 2 - 7 * h / 13, x - w * .1, y + h / 2), 0x2f3a75); [a.put(a.disc(x - w / 2 + w * .4 * (i + .5) / 5, y + h / 2 - 7 * h / 13 * (j + .5) / 4, h * .016), 0xffffff) for i in range(5) for j in range(4)]
def plate(a, x, y, size, words, col=0xf4f4f4, back=0x121314):
    w = size * .82 * len(words); a.put(a.box(x - w / 2, y - size * .75, x + w / 2, y + size * .75, .01), back, .45, 0, .004); a.put(a.text(x, y, size, words), col, .45, 0, .005)
def lamp(a, x, y, r, col=0xe9ead9, rim=0x9a9da0): a.put(a.disc(x, y, r + .025), rim, .25, .9, .02); a.put(a.disc(x, y, r), col, .08, .1, -.01)
