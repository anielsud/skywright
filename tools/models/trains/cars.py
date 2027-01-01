"""What each kind of car is: its measures (kern/trains.h LOOK has how long, wide and high) and its Arts, traced from photographs of the real ones. A function each: car() -> its forms."""
import numpy as np
from kit import Art, Mesh, SS
from coach import *

def bmt():
    """the subway's wide cars, 18.4 m (the R160 of 2005 to 2010): stainless steel, four doors a side, a black face with the door people walk through in its middle"""
    L, L2 = 17.9, 17.9 / 2; B = Body(L, [(1.35, .93), (1.40, 1.02), (1.42, 1.2), (1.42, 1.9), (1.40, 2.5), (1.35, 3.1)], [(1.31, 3.22), (1.22, 3.35), (1.05, 3.48), (.8, 3.58), (.45, 3.67), (0, 3.70)], .13, .1)
    a = Art('bmt side', 0, .93, L, 3.1, STEEL, .36, .5, low=True); D = [L2 - 6.75, L2 - 2.25, L2 + 2.25, L2 + 6.75]
    for x in D: leaves(a, x, 1.12, 2.98, .63, (.11, .37, 1.86, 2.8), r=.13)
    for x in D: a.touched(x, 1.9, .16, .7, .8); [a.touched(x + e * .75, 1.95, .12, .5, .7) for e in (-1, 1)]
    for k, x in enumerate((L2 - 4.5, L2, L2 + 4.5)): window(a, x, 1.95, 2.78, .74, bar=2.5); a.put(a.disc(x + .1, 1.5, .1), 0x55595b, .5, .6, .01); a.put(a.disc(x + .1, 1.5, .075), 0x2a2c2e, .7, .4, -.01)
    sign(a, L2 - 4.5, 2.64, 1.36, .22, 'BROADWAY LOCAL', size=.105); sign(a, L2 + 4.5, 2.64, 1.36, .22, 'BROADWAY LOCAL', size=.105)
    edges = [0] + [v for x in D for v in (x - .72, x + .72)] + [L]
    for x0, x1 in zip(edges[::2], edges[1::2]): a.seam((x0, 1.84), (x1, 1.84)); a.lift(a.box(x0, 1.855, x1, 1.875), .006); a.lift(a.box(x0, 2.97, x1, 2.99), .008); a.seam((x0, 1.06), (x1, 1.06)); a.rivets(x0 + .06, x1 - .04, 1.0, .15)
    a.lift(a.box(0, 3.04, L, 3.1), .02)
    for x, e in ((.95, 1), (L - .95, -1)): a.put(a.box(x - .1, 2.28, x + .1, 2.42), 0x7d8082, .4, .8, .01); a.put(a.box(x + e * .35 - .06, 2.78, x + e * .35 + .06, 2.86), 0x8f1d18, .3, 0, .02); a.put(a.box(x - .16, 1.62, x + .16, 1.7), 0x6f7274, .5, .6, .012)
    flag(a, D[0] + 1.08, 2.62, .23); flag(a, D[-1] - 1.08, 2.62, .23)
    r = Art('bmt roof', 0, 0, L, B.arc[-1], 0x9a9c9c, .5, .5, 1.2); r.beads(.3, B.arc[-1], .085, .009, .5, L - .5); [r.seam((x, 0), (x, 2)) for x in np.arange(2.2, L, 2.25)]; r.lift(r.box(0, 0, L, .05), .02); [r.put(r.box(x0, .1, x0 + .13, 2), 0x1a1c20, .3, .1) for x0 in (0, L - .13)]
    f = Art('bmt front', -1.35, .93, 1.35, 3.7, 0xe6e8e7, .42, .0, .9, 2., True)
    f.put(f.poly((-1.35, 1.72), (-1.3, 1.45), (-1.0, 1.3), (-.52, 1.24), (.52, 1.24), (1.0, 1.3), (1.3, 1.45), (1.35, 1.72), (1.35, 3.8), (-1.35, 3.8)), 0x14161a, .16, .05, .006); f.put(f.box(-1.35, .9, 1.35, 1.1), 0x2a2b2c, .8, .1, .05); [f.lift(f.box(-1.35, y, 1.35, y + .02), .02) for y in (.96, 1.01, 1.06)]; f.seam((-1.35, 1.12), (1.35, 1.12))
    f.put(f.box(-.51, 1.14, .51, 3.24, .06), 0xb9bcbd, .32, .7, .03); f.put(f.box(-.41, 1.17, .41, 3.14, .05), 0x8d9294, .4, .7, -.01); f.lift(f.box(-.33, 1.3, .33, 2.0, .03), -.012); f.put(f.box(-.30, 2.14, .30, 3.02, .13), RUBBER, .7, 0, .0); f.glass(f.box(-.26, 2.18, .26, 2.98, .1), light=.35); f.put(f.box(.3, 1.9, .34, 2.25, .01), 0xd8d8d8, .25, .9, .03)
    f.put(f.poly((-1.28, 2.03), (-.60, 2.03), (-.60, 3.2), (-1.12, 3.2), (-1.28, 2.9)), RUBBER, .7, 0, .004); f.glass(f.poly((-1.23, 2.08), (-.65, 2.08), (-.65, 3.14), (-1.08, 3.14), (-1.23, 2.86)), light=.12); f.put(f.line(.022, (-.95, 3.2), (-.78, 2.5), (-.74, 2.2)), 0x0c0c0c, .7, .1, .03)
    flag(f, .9, 3.02, .25); f.put(f.box(.6, 1.98, .63, 2.7), 0x33363a, .5, .3, .02)
    for x in (-1.08, -.72, .72, 1.08): lamp(f, x, 1.58, .095)
    f.put(f.box(-.27, 3.27, .27, 3.6, .05), 0x2b2e31, .4, .5, .012); f.put(f.box(-.23, 3.30, .23, 3.57, .03), 0x07080a, .15, 0, .0)
    k = Art('bmt back', -1.35, .93, 1.35, 3.7, 0x7f878c, .5, .3, 1.6); k.put(k.box(-.46, 1.12, .46, 3.2, .06), 0x9da2a5, .4, .6, .03); k.put(k.box(-.38, 1.15, .38, 3.1, .05), 0x82888b, .45, .6, -.01); k.glass(k.box(-.25, 2.15, .25, 2.98, .09), light=.55); [k.lift(k.box(s * .95 - .28, 1.3, s * .95 + .28, 2.9, .05), -.015) for s in (-1, 1)]; k.put(k.box(-1.35, .9, 1.35, 1.08), 0x2a2b2c, .8, .1, .04)
    M = [Mesh(), Mesh(), Mesh()]
    for d, m in zip((2, 1, 0), M): B.make(m, 'bmt side', 'bmt roof', 'bmt front', 'bmt back', d, holes=[(x - .63, x + .63, 1.12, 2.98) for x in D])
    for sgn in (1, -1):
        S = Face.side(M[0], 'bmt side', B, sgn); [door(S, x, 1.12, 2.98, .63, (.11, .37, 1.86, 2.8), .13) for x in D]; [S.window(x, 1.95, 2.78, .74, bar=2.5) for x in (L2 - 4.5, L2, L2 + 4.5)]
        for x in (.95, L - .95): S.number(x, 2.62, .15)
        for x in (L2 - 4.5, L2, L2 + 4.5): S.ring(S.round_(x + .1, 1.5, .1), .028, .012)
        S.bar(.13, 3.075, L - .13, 3.1, .02); X = sorted([.13, L - .13] + [v for x in D for v in (x - .72, x + .72)]); [S.bar(p, 1.857, q, 1.873, .006) for p, q in zip(X[::2], X[1::2])]
        for u in (.2, L - .2): S.tube([(u, 1.3, 0), (u, 1.3, .05), (u, 2.3, .05), (u, 2.3, 0)], .012)
    E = Face.end(M[0], 'bmt front', -L2); E.ring(E.rounded(-.51, 1.12, .51, 3.24, .07), .1, .045, 'white', .0); E.window(0, 2.18, 2.98, .26, .1, .04); E.ring(E.rounded(-.41, 1.17, .41, 3.14, .05), .02, .006, 'rubber')
    P = [(-1.23, 2.08), (-.65, 2.08), (-.65, 3.14), (-1.08, 3.14), (-1.23, 2.86)]; E.ring(E.shrunk(P, -.045), .05, .014, 'rubber'); E.pane(P, .004); E.tube([(-.95, 3.2, .02), (-.8, 2.6, .035), (-.74, 2.25, .02)], .011, 'rubber'); E.tube([(-.79, 2.7, .03), (-.71, 2.2, .03)], .008, 'rubber')
    for x in (-1.08, -.72, .72, 1.08): E.lamp(x, 1.58, .095)
    E.ring(E.rounded(-.27, 3.27, .27, 3.6, .05), .035, .02, 'blackish'); E.route(0, 3.435, .13, .006); [Face.end(q, 'bmt front', -L2).route(0, 3.435, .13, .01) for q in M[1:]]; E.number(-.9, 1.27, .085, plate=None)
    for s in (-1, 1): # (its chains, sagging; the rails to hold)
        for y in (1.62, 1.86): E.tube([(s * (.5 - .48 * t), y + .42 * (1 - t) ** 1.7, .055 + .03 * np.sin(np.pi * t)) for t in np.linspace(0, 1, 7)], .011)
        E.tube([(s * .46, 1.5, .045), (s * .46, 1.5, .1), (s * .46, 2.6, .1), (s * .46, 2.6, .045)], .013); E.tube([(s * 1.25, 1.95, 0), (s * 1.25, 1.95, .05), (s * 1.25, 2.7, .05), (s * 1.25, 2.7, 0)], .012, 'blackish')
    E.tube([(-.95, 1.86, 0), (-.95, 1.86, .06), (-.7, 1.86, .06), (-.7, 1.86, 0)], .011); [E.bar(-1.35, y, 1.35, y + .025, .11, 'blackish') for y in (.955, 1.005, 1.055)]
    n, m = M[0], M[1]; bogies(n, 6.8, 1.42); bogies(m, 6.8, 1.42, near=False)
    for z0, z1 in ((-7.6, -3.2), (3.2, 7.6)): B.hatch(n, 'hatch', z0, z1, .78); B.hatch(m, 'hatch', z0, z1, .78)
    for s in (-1, 1):
        for x0, x1 in ((-4.9, -1.75), (-.2, 2.9)): n.box(*sorted((s * .5, s * 1.3)), .32, .88, x0, x1, 'box', faces='LRFBU', c=.75, low=.45)
        n.box(*sorted((s * .5, s * 1.26)), .36, .88, -1.65, -.35, 'grid', faces='LRFBU', c=.75, low=.5); n.box(*sorted((s * .6, s * 1.22)), .4, .88, 3.05, 4.75, 'grid', faces='LRFBU', c=.75, low=.5); n.box(*sorted((s * 1.2, s * 1.36)), .55, .8, .9, 1.5, 'yellow', c=.85)
    m.box(-1.25, 1.25, .34, .88, -4.9, 4.7, 'box', faces='LRU', c=.65, low=.4)
    for m in M[:2]: m.box(-.16, .16, .55, .85, -L2 - .25, L2 + .25, 'dark', faces='LRUT', c=.4)
    n.box(-1.3, 1.3, .95, 1.09, -L2 - .07, -L2 + .1, 'dark', faces='LRFTU', c=.9); n.box(-.3, .3, .5, .85, -L2 - .32, -L2 - .02, 'coupler', faces='LRFTU', c=.8)
    for e in (1,): [n.box(s * .75 - .06, s * .75 + .06, 1.0, 3.0, L2, L2 + .24, 'gap', faces='LRB', c=.8) for s in (-1, 1)]
    return dict(near=n, mid=M[1], far=M[2], head=lamps_at([(x, 1.58, -L2 - .035) for x in (-.72, .72)]), tail=lamps_at([(x, 1.58, -L2 - .035) for x in (-1.08, 1.08)], r=.1))

def chains(E, half=.5, y=1.86, low=.42):
    """a frame door's: two a side, sagging to its middle; and the rails to hold beside it"""
    for s in (-1, 1):
        for y0 in (y - .24, y): E.tube([(s * (half - .02 - .48 * t), y0 + low * (1 - t) ** 1.7, .055 + .03 * np.sin(np.pi * t)) for t in np.linspace(0, 1, 7)], .011)
        E.tube([(s * (half - .04), y - .36, .045), (s * (half - .04), y - .36, .1), (s * (half - .04), y + .74, .1), (s * (half - .04), y + .74, .045)], .013)
def framed(f, half, y0, y1, col=0xb9bcbd, inner=0x8d9294, pane=(.26, 2.18, 2.98), rough=.32, metal=.7):
    """an end's door: the frame that stands out round it, the door itself, its pane"""
    f.put(f.box(-half, y0, half, y1, .06), col, rough, metal, .03); f.put(f.box(-half + .1, y0 + .03, half - .1, y1 - .1, .05), inner, .4, metal, -.01); f.lift(f.box(-half + .18, y0 + .16, half - .18, pane[1] - .18, .03), -.012); f.put(f.box(-pane[0] - .04, pane[1] - .04, pane[0] + .04, pane[2] + .04, .13), RUBBER, .7, 0, 0.); f.glass(f.box(-pane[0], pane[1], pane[0], pane[2], .1), light=.35); f.put(f.box(half - .21, y0 + .76, half - .17, y0 + 1.1, .01), 0xd8d8d8, .25, .9, .03)
def shield(f, E, P, wiper=((-.3, 1.), (.2, .3), (.3, .05)), s=None, light=.12, art='rubber'):
    """a windscreen: painted when f, fitted when E; P its outline, wiper: where on it, in shares of its box"""
    P = [(p[0] * (s or 1), p[1]) for p in P]; P = P[::-1] if (s or 1) < 0 else P; x, y = zip(*P); X, Y = lambda t: min(x) + (max(x) - min(x)) * t, lambda t: min(y) + (max(y) - min(y)) * t
    if f: f.put(f.poly(*Face.shrunk(P, -.05)), RUBBER, .7, 0, .004); f.glass(f.poly(*P), light=light)
    if E:
        E.ring(E.shrunk(P, -.045), .05, .014, art); E.pane(P, .004)
        if wiper: Q = [(X(.5 + .5 * a), Y(b)) for a, b in wiper]; E.tube([(*Q[0], .02), (*Q[1], .035), (*Q[2], .02)], .011, 'rubber'); E.tube([((Q[1][0] + Q[2][0]) / 2 - .04, Q[1][1] + .16, .03), (Q[2][0] + .05, Q[2][1] - .02, .03)], .008, 'rubber')

def irt():
    """the subway's narrow cars, 15.6 m (the R142 and R188 of 2000 to 2015): three doors a side, a black face over burgundy corners"""
    L = 15.1; m = L / 2; B = Body(L, [(1.25, .93), (1.30, 1.02), (1.32, 1.2), (1.32, 1.9), (1.30, 2.5), (1.25, 3.02)], [(1.21, 3.13), (1.12, 3.26), (.96, 3.39), (.74, 3.49), (.42, 3.57), (0, 3.60)], .13, .1); D = [m - 4.75, m, m + 4.75]
    c = Car('irt', B, [(x, 1.12, 2.92, .66, (.1, .4, 1.86, 2.74), .1, 2) for x in D], [(m + e * 2.375, 1.92, 2.7, .72, .08, 2.42) for e in (-1, 1)] + [(m + e * 6.5, 1.92, 2.62, .27, .08, None) for e in (-1, 1)]); a, f, r = c.a, c.f, c.r
    for x0, x1 in ((D[0] + .75, D[0] + 1.5), (D[1] - 1.5, D[1] - .75), (D[1] + .75, D[1] + 1.5), (D[2] - 1.5, D[2] - .75), (.13, D[0] - .75), (D[2] + .75, L - .13)): a.put(a.box(x0, 1.70, x1, 1.80), 0xa2503a, .5, .1, None, None, None, .75)
    c.fit(belt=(1.05, 1.66)); sign(a, m - 2.375, 2.57, 1.32, .2, 'LEXINGTON AV EXP', size=.095); sign(a, m + 2.375, 2.57, 1.32, .2, 'LEXINGTON AV EXP', size=.095); flag(a, D[2] - 1.0, 2.55, .2); flag(a, D[0] + 1.0, 2.55, .2)
    r.beads(.3, B.arc[-1], .085, .009, .5, L - .5); [r.seam((x, 0), (x, 2)) for x in np.arange(2.2, L, 2.25)]; [r.put(r.box(x0, .1, x0 + .13, 2), 0x1a1c20, .3, .1) for x0 in (0, L - .13)]
    f.put(f.box(-1.4, 1.9, 1.4, 3.7), 0x14161a, .18, .05, .006); [f.put(f.poly((s * .56, 1.9), (s * 1.4, 1.9), (s * 1.4, 1.36), (s * .74, 1.36), (s * .56, 1.44)), 0x86192a, .3, .05, .006) for s in (-1, 1)]; f.put(f.box(-1.4, .9, 1.4, 1.08), 0x2a2b2c, .8, .1, .05); f.seam((-1.4, 1.33), (1.4, 1.33))
    framed(f, .53, 1.12, 3.1, 0xe2e4e3, rough=.4, metal=.1, pane=(.26, 2.14, 2.86)); W = [(-1.22, 1.98), (-.66, 1.98), (-.66, 2.98), (-1.05, 2.98), (-1.22, 2.7)]; [shield(f, None, W, s=s) for s in (1, -1)]
    for s in (-1, 1): lamp(f, s * .9, 1.52, .085); lamp(f, s * .92, 1.76, .075, 0x7c1512)
    f.put(f.box(-.26, 3.2, .26, 3.5, .05), 0x07080a, .3, 0, .0); M = c.build([(.72, 2.8, .13), (L - .72, 2.8, .13)], rails=False); E = c.E; [shield(None, E, W, s=s) for s in (1, -1)]
    E.ring(E.rounded(-.53, 1.1, .53, 3.1, .07), .1, .045, 'white', 0.); E.window(0, 2.14, 2.86, .26, .1, .04); E.ring(E.rounded(-.43, 1.15, .43, 3.0, .05), .02, .006, 'rubber'); chains(E, .52)
    for s in (-1, 1): E.lamp(s * .9, 1.52, .085); E.lamp(s * .92, 1.76, .075); E.tube([(s * 1.2, 1.95, 0), (s * 1.2, 1.95, .05), (s * 1.2, 2.6, .05), (s * 1.2, 2.6, 0)], .012, 'blackish')
    E.ring(E.rounded(-.26, 3.2, .26, 3.5, .05), .035, .02, 'blackish'); E.route(0, 3.35, .125, .006); [Face.end(q, 'irt front', -m).route(0, 3.35, .125, .01) for q in M[1:]]; [E.bar(-1.25, y, 1.25, y + .025, .11, 'blackish') for y in (.955, 1.005, 1.055)]
    [B.hatch(q, 'hatch', z0, z1, .72) for q in M[:2] for z0, z1 in ((-6.4, -2.9), (2.9, 6.4))]; c.below(5.5, [(-3.6, 3.6)], 1.22, seed=3); c.ends(half=1.22); return c.forms([(s * .9, 1.52, -m - .035) for s in (-1, 1)], [(s * .92, 1.76, -m - .035) for s in (-1, 1)], .1)

def sir():
    """Staten Island's cars, 18.4 m (the R211S of 2024): wide doors, a blue face in a silver rim, lamps aslant at its lower corners"""
    L = 17.9; m = L / 2; B = Body(L, [(1.35, .93), (1.40, 1.02), (1.42, 1.2), (1.42, 1.9), (1.40, 2.5), (1.35, 3.1)], [(1.31, 3.22), (1.22, 3.35), (1.05, 3.48), (.8, 3.58), (.45, 3.67), (0, 3.70)], .2, .16, levels=(1.3, 1.6, 2., 2.4, 2.8)); D = [m - 6.75, m - 2.25, m + 2.25, m + 6.75]
    c = Car('sir', B, [(x, 1.12, 2.96, .74, (.11, .47, 1.7, 2.8), .1, 2) for x in D], [(x, 1.95, 2.78, .52, .08, None) for x in (m - 4.5, m, m + 4.5)], front=(0xc9cccd, .35, .4)); a, f, r = c.a, c.f, c.r
    a.put(a.box(0, 2.96, L, 3.1), 0x1c3f94, .4, .05); a.put(a.box(0, 2.925, L, 2.96), 0xe0a526, .4, .05); c.fit(belt=(1.05, 1.8)); flag(a, D[0] + 1.05, 2.62, .2); flag(a, D[3] - 1.05, 2.62, .2)
    r.beads(.35, B.arc[-1], .1, .009, .5, L - .5); [r.seam((x, 0), (x, 2)) for x in np.arange(2.2, L, 2.25)]; r.put(r.box(0, 0, L, .09), 0x1c3f94, .4, .05)
    F0 = [(-.9, 1.16), (.9, 1.16), (1.27, 1.6), (1.29, 2.6), (1.16, 3.14), (.85, 3.42), (.45, 3.54), (-.45, 3.54), (-.85, 3.42), (-1.16, 3.14), (-1.29, 2.6), (-1.27, 1.6)]; f.put(f.poly(*F0), 0x142a6e, .15, .05, .012); f.put(f.box(-1.45, .9, 1.45, 1.06), 0x23262b, .8, .1, .05)
    W = [(-1.18, 1.95), (-.56, 1.95), (-.56, 3.1), (-1.02, 3.1), (-1.18, 2.7)]; [shield(f, None, W, s=s) for s in (1, -1)]; f.put(f.box(-.47, 1.2, .47, 3.16, .08), 0x142a6e, .2, .05, .02); f.seam((-.47, 1.2), (-.47, 3.1), w=.02, d=.02); f.seam((.47, 1.2), (.47, 3.1), w=.02, d=.02); f.put(f.box(-.33, 1.9, .33, 3.04, .14), RUBBER, .7, 0, 0.); f.glass(f.box(-.29, 1.94, .29, 3.0, .11), light=.3)
    for s in (-1, 1): f.put(f.poly((s * .84, 1.24), (s * .95, 1.24), (s * 1.24, 1.6), (s * 1.24, 1.74)), 0xe8ecef, .1, .1, .0); f.put(f.line(.03, (s * .82, 1.33), (s * 1.18, 1.75)), 0x8e1a16, .3, 0, .0)
    f.put(f.box(-.36, 3.22, .36, 3.46, .02), 0x07080a, .2, 0, 0.); f.put(f.text(0, 3.34, .1, 'ST GEORGE'), 0x58b7ff, .5, 0, None, .95); f.put(f.disc(-.87, 2.86, .2), 0x1565c0, .4, 0, None, .8); f.put(f.text(-.87, 2.86, .17, 'SI'), 0xffffff, .4, 0, None, .95)
    M = c.build([(.75, 2.45, .14), (L - .75, 2.45, .14)], rails=False); E = c.E; [shield(None, E, W, s=s) for s in (1, -1)]; E.pane(E.round_(-.87, 2.86, .2), .01); E.window(0, 1.94, 3.0, .29, .11, .04, art='rubber'); E.ring(F0, .06, .02, 'bright'); E.ring(E.rounded(-.47, 1.2, .47, 3.16, .08), .025, .008, 'rubber')
    for s in (-1, 1): E.tube([(s * .42, 1.7, 0), (s * .42, 1.7, .05), (s * .42, 2.5, .05), (s * .42, 2.5, 0)], .012)
    [E.bar(-1.3, y, 1.3, y + .025, .1, 'blackish') for y in (.94, .99, 1.04)]; bow = lambda x, y, z: (x, y, z if z > -m + 1.2 else z + (1 - (z + m) / 1.2) * (.10 * (x / 1.4) ** 2 + .16 * max(0, (y - 1.9) / 1.8) ** 1.5)); [q.warp(bow, L) for q in M]
    [B.hatch(q, 'hatch', z0, z1, .78) for q in M[:2] for z0, z1 in ((-6.9, -2.9), (2.9, 6.9))]; c.below(6.8, [(-4.9, 4.9)], seed=5); c.ends(); return c.forms([(s * 1.05, 1.44, -m - .03) for s in (-1, 1)], [(s * 1.02, 1.6, -m - .03) for s in (-1, 1)], .1, bow)

def path():
    """the PATH's cars, 15.5 m (the PA5 of 2009): three doors a side, plain steel, a black band across the face"""
    L = 15.0; m = L / 2; B = Body(L, [(1.30, .93), (1.35, 1.02), (1.37, 1.2), (1.37, 1.9), (1.34, 2.5), (1.28, 3.0)], [(1.23, 3.14), (1.12, 3.27), (.95, 3.4), (.72, 3.5), (.4, 3.57), (0, 3.60)], .16, .12); D = [m - 4.7, m, m + 4.7]
    c = Car('path', B, [(x, 1.12, 2.9, .66, (.1, .4, 1.8, 2.72), .09, 2) for x in D], [(m + e * 2.35, 1.9, 2.68, .78, .1, None) for e in (-1, 1)] + [(m + e * 6.45, 1.95, 2.6, .28, .08, None) for e in (-1, 1)], front=(0xd3d6d6, .38, .4)); a, f, r = c.a, c.f, c.r
    a.put(a.box(0, 1.56, L, 1.62), 0x1f5fae, .4, .05); c.fit(belt=(1.05, 1.70)); [a.beads(1.1, 1.5, .1, .009, x0, x1) for x0, x1 in ((D[0] + .8, D[1] - .8), (D[1] + .8, D[2] - .8))]; [sign(a, m + e * 2.35, 2.84, .9, .17, 'JOURNAL SQUARE', size=.058) for e in (-1, 1)]
    r.beads(.3, B.arc[-1], .085, .009, .5, L - .5); [r.seam((x, 0), (x, 2)) for x in np.arange(2.2, L, 2.25)]
    f.put(f.poly((-1.4, 1.86), (1.4, 1.86), (1.4, 3.0), (1.1, 3.3), (-1.1, 3.3), (-1.4, 3.0)), 0x14161a, .16, .05, .006); f.put(f.box(-1.4, 1.62, 1.4, 1.7), 0x1f5fae, .4, .05); f.put(f.box(-1.4, .9, 1.4, 1.08), 0x2a2b2c, .8, .1, .05); framed(f, .5, 1.12, 3.14, 0xbfc3c4, 0xa4a9ab, pane=(.27, 2.0, 2.92)); W = [(-1.24, 1.94), (-.6, 1.94), (-.6, 3.0), (-1.06, 3.0), (-1.24, 2.7)]; [shield(f, None, W, s=s) for s in (1, -1)]
    for s in (-1, 1): lamp(f, s * .78, 1.42, .09); lamp(f, s * 1.03, 1.42, .08, 0x7c1512)
    f.put(f.box(-.42, 3.2, .42, 3.44, .03), 0x07080a, .3, 0, 0.); f.put(f.text(0, 3.32, .12, 'JSQ'), AMBER, .5, 0, None, .95); M = c.build([(.74, 2.76, .13), (L - .74, 2.76, .13)], rails=False); E = c.E; [shield(None, E, W, s=s) for s in (1, -1)]
    E.ring(E.rounded(-.5, 1.1, .5, 3.14, .07), .1, .045, 'bright', 0.); E.window(0, 2.0, 2.92, .27, .1, .04); chains(E, .5); [E.lamp(s * x, 1.42, r_) for s in (-1, 1) for x, r_ in ((.78, .09), (1.03, .08))]; E.ring(E.rounded(-.42, 3.2, .42, 3.44, .03), .03, .02, 'blackish'); [E.bar(-1.28, y, 1.28, y + .025, .1, 'blackish') for y in (.955, 1.005, 1.055)]
    [B.hatch(q, 'hatch', z0, z1, .74) for q in M[:2] for z0, z1 in ((-6.2, -2.6), (2.6, 6.2))]; c.below(5.3, [(-3.4, 3.4)], 1.26, seed=8); c.ends(half=1.27); return c.forms([(s * .78, 1.42, -m - .035) for s in (-1, 1)], [(s * 1.03, 1.42, -m - .035) for s in (-1, 1)], .1)

RAILROAD = [(1.37, 1.0), (1.42, 1.12), (1.44, 1.4), (1.44, 2.3), (1.42, 2.8), (1.37, 3.22)], [(1.32, 3.36), (1.2, 3.52), (1.0, 3.67), (.72, 3.79), (.38, 3.87), (0, 3.90)]
def commuter(name, seed, front, bands, words, rim=0x55595c):
    """a railroad's electric car, 26 m: two doors a side a quarter of the way in, a long row of windows between them"""
    L = 25.6; m = L / 2; B = Body(L, *RAILROAD, .14, .12); D = [m - 6.6, m + 6.6]
    c = Car(name, B, [(x, 1.28, 3.12, .64, (.12, .36, 2.0, 2.92), .1, 2) for x in D], [(m + (k - 3.5) * 1.42, 2.08, 2.74, .56, .1, None) for k in range(8)] + [(m + e * x, 2.08, 2.74, .56, .1, None) for e in (-1, 1) for x in (8.3, 9.75)] + [(m + e * 11.9, 2.05, 2.86, .3, .08, None) for e in (-1, 1)], k=.78, front=front); a, r = c.a, c.r
    bands(a); c.fit(belt=(1.16, 1.98), rim=rim); [sign(a, m + e * 5.4, 3.0, .7, .14, words, size=.06) for e in (-1, 1)]; [flag(a, m + e * 10.9, 2.6, .2) for e in (-1, 1)]
    for e in (-1, 1): a.put(a.box(m + e * 11.2 - .3, 1.3, m + e * 11.2 + .3, 1.62, .02), 0x9da0a1, .45, .5, -.008); [a.put(a.disc(m + e * 5.55, 2.2 + k * .13, .035), h, .3, 0, .012) for k, h in enumerate((0xa8221c, 0xd08a1c, 0x2858a0))]
    r.beads(.4, B.arc[-1], .12, .01, .5, L - .5); [r.seam((x, 0), (x, 2.4)) for x in np.arange(2.2, L, 2.25)]; r.put(r.box(0, 0, L, .05), 0x6f7375, .6, .4, .015); return c, L, m
def lirr():
    """the Long Island's (the M7 of 2002): a black brow with two lamps in it, yellow below"""
    def bands(a): pass
    c, L, m = commuter('lirr', 11, (0xd9dbdb, .38, .2), bands, 'RONKONKOMA'); f = c.f
    f.put(f.poly((-1.45, 2.02), (1.45, 2.02), (1.45, 3.0), (1.3, 3.55), (.9, 3.78), (.4, 3.86), (-.4, 3.86), (-.9, 3.78), (-1.3, 3.55), (-1.45, 3.0)), 0x15171a, .2, .05, .008); f.put(f.box(-1.32, 1.5, 1.32, 1.93, .03), 0xe8b90f, .4, 0, .006); f.put(f.box(-1.45, .98, 1.45, 1.16), 0x303234, .8, .1, .05); f.seam((-1.45, 1.36), (1.45, 1.36)); f.put(f.poly((-.95, 3.72), (-.78, 3.42), (.78, 3.42), (.95, 3.72)), 0x1c1f23, .3, .05, .016)
    f.put(f.box(-.36, 1.3, .36, 3.24, .05), 0x1b1e22, .3, .05, .012); f.put(f.box(-.36, 1.5, .36, 1.93), 0xe8b90f, .4, 0, .012); f.put(f.box(-.36, 1.3, .36, 1.5), 0xd9dbdb, .4, .2, .012); [f.seam((s * .37, 1.3), (s * .37, 3.24), w=.02, d=.02) for s in (-1, 1)]; f.put(f.box(-.26, 2.12, .26, 3.08, .14), RUBBER, .7, 0, .016); f.glass(f.box(-.21, 2.17, .21, 3.03, .12), light=.35)
    W = [(-1.27, 2.14), (-.52, 2.14), (-.52, 3.12), (-1.2, 3.12), (-1.27, 3.0)]; [shield(f, None, W, s=s) for s in (1, -1)]; [f.put(f.box(min(s * .5, s * 1.3), y, max(s * .5, s * 1.3), y + .05), 0x2b2e31, .6, .2, .03) for s in (-1, 1) for y in (1.95, 1.43)]
    for s in (-1, 1): lamp(f, s * .8, 1.71, .095); lamp(f, s * 1.08, 1.71, .08, 0x7c1512); lamp(f, s * .18, 3.57, .09)
    M = c.build([(1.35, 3.0, .15), (L - 1.35, 3.0, .15)], rails=False, rim='blackish'); E = c.E; [shield(None, E, W, s=s) for s in (1, -1)]; [E.lamp(s * x, y, q) for s in (-1, 1) for x, y, q in ((.8, 1.71, .095), (1.08, 1.71, .08), (.18, 3.57, .09))]; E.window(0, 2.17, 3.03, .21, .12, .05, art='rubber'); E.ring(E.rounded(-.37, 1.3, .37, 3.24, .05), .025, .014, 'blackish'); E.number(0, 3.33, .115, plate=None, out=.016)
    for s in (-1, 1): E.tube([(s * .43, 2.0, 0), (s * .43, 2.0, .05), (s * .43, 2.7, .05), (s * .43, 2.7, 0)], .012); [E.bar(*sorted((s * .46, s * 1.32))[:1], y, max(s * .46, s * 1.32), y + .055, .05, 'blackish') for y in (1.95, 1.43)]; E.tube([(s * 1.36, 1.3, 0), (s * 1.36, 1.3, .05), (s * 1.36, 2.1, .05), (s * 1.36, 2.1, 0)], .012)
    E.bar(-.62, 1.2, .62, 1.34, .1, 'blackish'); [B_.hatch(q, 'hatch', z0, z1, .8) for B_ in (c.B,) for q in M[:2] for z0, z1 in ((-9.4, -5.4), (5.4, 9.4))]; c.below(8.9, [(-7., 7.)], 1.33, seed=11); c.ends(half=1.36); return c.forms([(s * x, y, -m - .035) for s in (-1, 1) for x, y in ((.8, 1.71), (.18, 3.57))], [(s * 1.08, 1.71, -m - .035) for s in (-1, 1)], .1)
OTHER = {}   # cars that are another but for how far up their pantograph is: name: forms
def either(q, z, y, near, up, other, s=1):
    """a pantograph, up so far; and what its corners would be with it up as far as `other`"""
    a = len(q.P); pantograph(q, z, y, near, up, s); m = Mesh(); pantograph(m, z, y, near, other, s); assert len(m.P) == len(q.P) - a; return q, a, m
def also(name, forms, two):
    """the car once more, its pantograph the other way"""
    OTHER[name] = dict(forms)
    for k, (q, a, m) in zip(('near', 'mid'), two): n = Mesh(); n.P, n.N, n.U, n.C, n.K, n.I = (list(v) for v in (q.P, q.N, q.U, q.C, q.K, q.I)); n.P[a:a + len(m.P)] = m.P; n.N[a:a + len(m.N)] = m.N; OTHER[name][k] = n
    return forms
def mnr():
    """Metro-North's (the M8 of 2011): red below its windows, black towards its ends; a red face"""
    def bands(a):
        L = a.x1; a.put(a.box(0, 1.55, L, 1.92), 0xc4202b, .35, .05); [a.put(a.poly((x, 1.55), (x + e * 2.6, 1.55), (x + e * 2.3, 1.92), (x, 1.92)), 0x24272b, .35, .05) for x, e in ((0, 1), (L, -1))]
    c, L, m = commuter('mnr', 13, (0xc4202b, .3, .05), bands, 'NEW HAVEN'); f = c.f
    f.put(f.box(-1.45, .98, 1.45, 1.14), 0x303234, .8, .1, .05); f.put(f.box(-.5, 1.18, .5, 3.7, .2), 0xc4202b, .3, .05, .03); [f.put(f.poly((s * .56, 1.75), (s * 1.36, 1.75), (s * 1.36, 2.96), (s * 1.22, 3.3), (s * .56, 3.3)), 0x191b1f, .25, .05, .01) for s in (-1, 1)]; f.put(f.box(-.38, 1.22, .38, 3.2, .05), 0xb51d27, .35, .05, .012); f.put(f.box(-.28, 2.1, .28, 3.08, .16), RUBBER, .7, 0, .016); f.glass(f.box(-.23, 2.15, .23, 3.03, .14), light=.4); [f.put(f.box(s * .44 - .025, 1.3, s * .44 + .025, 3.2), 0xd6d8d8, .3, .8, .04) for s in (-1, 1)]
    W = [(-1.27, 2.0), (-.64, 2.0), (-.64, 2.98), (-1.16, 2.98), (-1.27, 2.8)]; [shield(f, None, W, s=s) for s in (1, -1)]
    for s in (-1, 1): lamp(f, s * .96, 1.5, .1); lamp(f, s * .96, 1.86, .07, 0x7c1512); f.put(f.box(s * .95 - .22, 3.08, s * .95 + .22, 3.2, .02), 0x7c1512, .2, 0, 0.)
    lamp(f, 0, 3.45, .1); c.r.put(c.r.box(0, 0, 3.4, 3), 0xb51d27, .5, .05); M = c.build([(1.2, 3.02, .15), (L - 1.2, 3.02, .15)], rails=False, rim='blackish'); E = c.E; [shield(None, E, W, s=s) for s in (1, -1)]; [E.lamp(s * .96, y, q) for s in (-1, 1) for y, q in ((1.5, .1), (1.86, .07))]; E.lamp(0, 3.45, .1); E.window(0, 2.15, 3.03, .23, .14, .05, art='rubber')
    for s in (-1, 1): E.tube([(s * .45, 1.3, 0), (s * .45, 1.3, .07), (s * .45, 3.1, .07), (s * .45, 3.1, 0)], .02)
    chains(E, .5, 1.7); [E.bar(-1.3, y, 1.3, y + .03, .1, 'blackish') for y in (1.01, 1.08)]; [c.B.hatch(q, 'hatch', z0, z1, .85, .16) for q in M[:2] for z0, z1 in ((-9.2, -4.8), (4.4, 8.8))]
    for k, q in enumerate(M[:2]): pantograph(q, 1.6, 3.9, k == 0, .2); k or [q.box(x - .06, x + .06, 3.85, 4.02, z - .06, z + .06, 'red', c=.8) for x in (-.4, .4) for z in (-1.4, -.4, 3.2)]
    pipe(M[0], [(-.4, 4.03, -3.6), (-.4, 4.03, 3.8)], .02, 'chain'); c.below(8.9, [(-7., 7.)], 1.33, seed=13); c.ends(half=1.36); return c.forms([(s * .96, 1.5, -m - .035) for s in (-1, 1)] + [(0, 3.45, -m - .035)], [(s * .96, 1.86, -m - .035) for s in (-1, 1)], .1)

def njt():
    """New Jersey's double-deckers, 25.7 m (2006): two rows of windows, a stripe from blue to orange between, a door at each end up over the wheels"""
    L = 25.2; m = L / 2; B = Body(L, [(1.38, .98), (1.42, 1.08), (1.44, 1.4), (1.44, 2.5), (1.44, 3.0), (1.42, 3.32)], [(1.36, 3.46), (1.2, 3.68), (1.0, 3.95), (.86, 4.13), (.7, 4.2), (0, 4.24)], .12, .2)
    c = Car('njt', B, [(x, 1.3, 3.15, .42, (.17, 1.95, 2.9), .08, 1) for x in (1.15, 5.3, L - 5.3, L - 1.15)], [(m + (k - 4) * 1.42, y0, y1, .53, .09, None) for k in range(9) for y0, y1 in ((1.18, 1.72), (2.62, 3.14))] + [(x, 2.05, 2.75, .4, .1, None) for x in (3.2, L - 3.2)], k=.79, front=(0xaeb1b2, .4, .45), kf=1.6); a, f, r = c.a, c.f, c.r
    X = a.x0 + (np.arange(a.W) + .5) / a.q; t = np.clip((X - 6.2) / (L - 12.4), 0, 1); k = np.array([[.12, .22, .62], [.30, .16, .62], [.78, .12, .50], [.90, .22, .24], [.93, .45, .12]], np.float32); row = np.stack([np.interp(t, np.linspace(0, 1, 5), k[:, i]) for i in range(3)], 1)
    M_ = a.poly((6.0, 1.98), (L - 6.4, 1.98), (L - 6.0, 2.36), (6.4, 2.36)); a.col[M_] = np.broadcast_to(row[None], a.col.shape)[M_]; a.rough[M_] = .35; a.metal[M_] = .05
    c.fit(belt=(1.08, 2.44), rim=0x3f4346); [a.put(a.box(x - .22, 1.42, x + .22, 1.62, .02), 0x8d9092, .5, .5, -.01) for x in (3.0, L - 3.0)]; [flag(a, x, 2.95, .2) for x in (4.2, L - 4.2)]; r.seam((0, .75), (L, .75), w=.03); [r.seam((x, 0), (x, 3)) for x in np.arange(1.4, L, 1.4)]; r.beads(1.3, B.arc[-1], .1, .01, 5, L - 5)
    f.put(f.box(-.6, 1.05, .6, 3.4, .2), 0x1b1d20, .75, .05, .06); f.put(f.box(-.44, 1.1, .44, 3.2, .08), 0x9da2a5, .4, .5, -.03); f.glass(f.box(-.24, 2.2, .24, 2.95, .1), light=.4); W = [(-1.24, 2.15), (-.76, 2.15), (-.76, 2.85), (-1.24, 2.85)]; [shield(f, None, W, s=s) for s in (1, -1)]; f.grille(-.5, 3.72, .5, 4.02, .07); f.put(f.box(-1.44, .98, 1.44, 1.1), 0x26282a, .8, .1, .05)
    for s in (-1, 1): lamp(f, s * 1.02, 1.5, .1); lamp(f, s * 1.02, 3.3, .085, 0x7c1512); lamp(f, s * .14, 3.56, .075); f.put(f.box(min(s * .7, s * 1.3), 1.72, max(s * .7, s * 1.3), 2.02), 0x23262a, .6, .1, .01); f.put(f.box(min(s * .76, s * 1.24), 1.8, max(s * .76, s * 1.24), 1.94), 0xd8492a if s > 0 else 0x2a3f9d, .4, 0)
    M = c.build([(1.95, 3.05, .15), (L - 1.95, 3.05, .15)], rim='blackish'); E = c.E; [shield(None, E, W, s=s) for s in (1, -1)]; [E.lamp(s * x, y, q) for s in (-1, 1) for x, y, q in ((1.02, 1.5, .1), (1.02, 3.3, .085), (.14, 3.56, .075))]; E.ring(E.rounded(-.62, 1.05, .62, 3.42, .22), .15, .2, 'blackish', 0.); E.window(0, 2.2, 2.95, .24, .1, .04); E.number(0, 1.55, .15, plate=None); chains(E, .46, 1.7)
    g = Art('skirt', 0, .36, 5, 1.0, STEEL, .4, .5, 1.5, .8, True); g.beads(.42, .94, .13, .01); [g.seam((x, .36), (x, 1)) for x in np.arange(0, 5, 1.25)]; g.rivets(.05, 4.95, .97, .12)
    for q in M[:2]: # (its lower deck: down between the wheels)
        for k in range(3): z = -6.6 + k * 4.4; q.box(-1.40, 1.40, .34, 1.02, z, z + 4.4, 'skirt', faces='LR' + 'F' * (k == 0) + 'B' * (k == 2) + 'U', c=.85, low=.6)
    c.M[0].box(-.7, .7, 4.18, 4.32, -9.4, -7.2, 'hatch', c=.9); c.M[0].box(-.7, .7, 4.18, 4.32, 7.2, 9.4, 'hatch', c=.9); bogies(M[0], 9.0, 1.42); bogies(M[1], 9.0, 1.42, near=False); c.ends(half=1.38, step=.99); return c.forms([(s * x, y, -m - .035) for s in (-1, 1) for x, y in ((1.02, 1.5), (.14, 3.56))], [(s * 1.02, 3.3, -m - .035) for s in (-1, 1)], .1)

def amtrak():
    """the long-distance trains' coaches, 26 m (the Amfleet of 1975): a fluted steel tube, small windows in a blue band"""
    L = 25.6; m = L / 2; B = Body(L, [(1.22, .95), (1.34, 1.1), (1.42, 1.5), (1.44, 1.95), (1.42, 2.45), (1.34, 2.9)], [(1.25, 3.12), (1.08, 3.36), (.85, 3.55), (.55, 3.69), (.28, 3.76), (0, 3.78)], .1, .1)
    c = Car('amtrak', B, [(x, 1.24, 3.0 - .14, .42, (.18, 1.95, 2.66), .08, 1) for x in (1.25, L - 1.25)], [(m + (k - 5) * 1.72, 2.02, 2.52, .62, .11, None) for k in range(11)], k=.78, front=(0x9ea2a4, .45, .5), kf=1.2); a, f, r = c.a, c.f, c.r; a.beads(1.05, 1.80, .075, .014, 2., L - 2.); a.beads(2.72, 2.9, .075, .014, 2., L - 2.)
    a.put(a.box(2.2, 1.86, L - 2.2, 2.68), 0x1d4480, .4, .05, .008); a.put(a.box(2.2, 1.805, L - 2.2, 1.825), 0xf0f0ee, .4, 0, .008); a.put(a.box(2.2, 1.835, L - 2.2, 1.86), 0xb8242a, .4, 0, .008); a.put(a.box(2.2, 2.68, L - 2.2, 2.70), 0xf0f0ee, .4, 0, .008); a.put(a.box(0, .98, L, 1.02), 0xb8242a, .5, 0); c.fit(rim=0x9ea2a4)
    r.beads(.05, B.arc[-1] - .3, .09, .012, .4, L - .4); f.put(f.box(-.62, 1.05, .62, 3.35, .15), 0x1b1d20, .8, .05, .05); f.put(f.box(-.44, 1.12, .44, 3.2, .06), 0x9da2a5, .4, .5, -.02); f.glass(f.box(-.24, 2.15, .24, 2.9, .1), light=.5); [lamp(f, s * 1.0, 2.9, .08, 0x7c1512) for s in (-1, 1)]; f.put(f.box(-1.45, .9, 1.45, 1.08), 0x2a2b2c, .8, .1, .04)
    M = c.build([(2.75, 1.68, .13), (L - 2.75, 1.68, .13)]); E = c.E; E.ring(E.rounded(-.64, 1.05, .64, 3.37, .17), .17, .2, 'blackish', 0.); E.window(0, 2.15, 2.9, .24, .1, .04); [E.lamp(s * 1.0, 2.9, .08) for s in (-1, 1)]; chains(E, .46, 1.7); M[0].box(-.45, .45, 3.7, 3.86, 8.6, 10.4, 'hatch', c=.9)
    c.below(9.1, [(-6.8, -2.2), (-.6, 3.2), (4.6, 6.9)], 1.2, .4, .9, seed=17, base=1.25); c.ends(half=1.24); return c.forms([(s * 1.0, 2.9, -m - .035) for s in (-1, 1)], [(s * 1.0, 2.9, -m - .035) for s in (-1, 1)], .09)

def tram():
    """Hudson and Bergen's trams, 29 m (2000): white, low, in three parts with bellows between; a big windscreen, three slanting stripes"""
    L = 28.4; m = L / 2; B = Body(L, [(1.22, .34), (1.29, .46), (1.32, .8), (1.32, 1.9), (1.30, 2.4), (1.25, 2.86)], [(1.2, 3.0), (1.08, 3.12), (.9, 3.18), (.6, 3.21), (.3, 3.22), (0, 3.22)], .2, .16, stations=(.5, 2.2), levels=(.8, 1.2, 1.5, 1.9, 2.3, 2.7, 3.0)); D = [m - 10.6 + 1.6, m - 5.9, m + 5.9, m + 10.6 - 1.6]; J = (m - 3.6, m + 3.6)
    c = Car('tram', B, [(x, .48, 2.5, .66, (.09, .47, .95, 2.36), .06, 2) for x in D], [(m + e * x, 1.32, 2.36, h, .1, None) for e in (-1, 1) for x, h in ((12.6, .5), (10.9, .62), (7.45, .72), (4.65, .42), (2.2, .62), (.72, .62))], k=.71, side=(0xe6e8e8, .35, 0), roof=(0xb9bcbd, .6, .05), front=(0xeceeee, .3, 0), back=(0xeceeee, .3, 0), kf=1.8, pad=.05, deep=.03); a, f, r = c.a, c.f, c.r
    a.put(a.box(0, .34, L, .5), 0x3a3e43, .7, .1); a.put(a.box(1.2, 1.24, L - 1.2, 2.44, .1), 0x1a1d21, .2, .05); [a.put(a.poly((x + q * .3, .5), (x + q * .3 + .26, .5), (x + q * .3 + .26 + e * .75, 1.24), (x + q * .3 + e * .75, 1.24)), h, .35, 0) for x, e in ((3.4, 1), (L - 3.4 - .9, -1), (m - .5, 1)) for q, h in enumerate((0x2a3f9d, 0xb0257c, 0xe8742a))]
    c.fit(frame=0x24272b, col=0xdfe1e1, rough=.35, metal=0, rim=0x24272b, gap=False); [a.put(a.box(x - .42, .4, x + .42, 2.86), 0x25272a, .85, 0, -.03) for x in J]; [a.lift(a.box(y, .4, y + .035, 2.86), .03) for x in J for y in np.arange(x - .4, x + .4, .085)]; [r.put(r.box(x - .42, 0, x + .42, 3), 0x25272a, .85, 0, -.03) for x in J]; [sign(a, m + e * 11.3, 2.62, .9, .16, 'HOBOKEN', size=.08) for e in (-1, 1)]
    W = [(-1.1, 1.5), (1.1, 1.5), (1.06, 2.78), (.98, 2.86), (-.98, 2.86), (-1.06, 2.78)]
    for q in (f, c.b):
        shield(q, None, W, light=.1); q.put(q.box(-.62, 2.62, .62, 2.82, .02), 0x07080a, .3, 0); q.put(q.text(0, 2.72, .11, 'TONNELLE AV'), AMBER, .5, 0, None, .9); q.put(q.box(-1.35, .3, 1.35, .74), 0x3a3e43, .7, .05, .05); [q.put(q.poly((.5 + k * .11, 1.38), (.61 + k * .11, 1.38), (.76 + k * .11, 1.12), (.65 + k * .11, 1.12)), h, .35, 0) for k, h in enumerate((0xe8742a, 0xb0257c, 0x2a3f9d))]
        for s in (-1, 1): q.put(q.box(s * .98 - .22, .86, s * .98 + .22, 1.08, .03), 0x2a2d30, .5, .2, .01); lamp(q, s * .9, .97, .075); lamp(q, s * 1.09, .97, .065, 0x7c1512)
    M = c.build([(1.35, 1.0, .13), (L - 1.35, 1.0, .13)], rails=False, floor=.24, rim='rubber'); d = lambda x, y, z: (lambda n: (x * (1 - .11 * n ** 2 * (1 - .3 * max(0, y - 1.4))), y, z - np.sign(z) * n * (.16 * (x / 1.3) ** 2 + .30 * max(0, (y - 1.35) / 1.85) ** 1.2)))(np.clip(1 - (m - abs(z)) / 2.2, 0, 1))
    for e in (False, True):
        E = Face.end(M[0], 'tram front' if not e else 'tram back', m if e else -m, e); shield(None, E, W, ((.75, .95), (.35, .5), (.05, .02))); [E.lamp(s * x, .97, q) for s in (-1, 1) for x, q in ((.9, .075), (1.09, .065))]; E.bar(-1.2, .42, 1.2, .62, .1, 'blackish')
    [q.warp(d, L) for q in M]
    for x in J: # (the bellows, standing in from its sides)
        z = m - x; M[0].box(-1.36, 1.36, .42, 2.9, z - .4, z - .36, 'dark', c=.8); M[0].box(-1.36, 1.36, .42, 2.9, z + .36, z + .4, 'dark', c=.8)
    for k, q in enumerate(M[:2]): [q.box(-.85, .85, 3.18, 3.42, *z, 'hatch', faces='LRFBT', c=.95) for z in ((-12., -9.4), (-7.6, -4.6), (4.6, 7.6), (9.4, 12.))]; pantograph(q, 0, 3.2, k == 0, 1.4); bogies(q, [-10.9, -3.6, 3.6, 10.9], 1.12, .33, .9, near=k == 0)
    M[0].box(-.2, .2, .4, .6, -m - .3, m + .3, 'dark', c=.5); return c.forms([(s * .9, .97, -m - .03) for s in (-1, 1)], [(s * 1.09, .97, -m - .03) for s in (-1, 1)], .09, d)

def airtrain():
    """the airport's own trains, 18 m: white, driverless, a round nose with one window in it"""
    L = 17.5; m = L / 2; B = Body(L, [(1.28, .72), (1.36, .86), (1.41, 1.2), (1.42, 1.9), (1.37, 2.5), (1.27, 2.95)], [(1.16, 3.14), (.98, 3.3), (.74, 3.42), (.5, 3.49), (.25, 3.53), (0, 3.55)], .32, .26, stations=(.5, 1.6), levels=(1., 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.1)); D = [m - 4.2, m + 4.2]
    c = Car('airtrain', B, [(x, .98, 2.78, .78, (.12, .5, 1.55, 2.6), .1, 2) for x in D], [(m + x, 1.62, 2.55, h, .12, None) for x, h in ((-6.55, .8), (6.55, .8), (-2.1, .8), (0, .8), (2.1, .8))], side=(0xe9ebec, .3, 0), roof=(0xd3d6d7, .5, 0), front=(0xeef0f0, .22, 0), back=(0xeef0f0, .22, 0), pad=.05, deep=.035); a, f, r = c.a, c.f, c.r
    a.put(a.box(0, .72, L, .84), 0x4a4f55, .7, .1); a.put(a.box(1.2, 1.17, L - 1.2, 1.21), 0x3b8fd0, .35, 0); a.put(a.box(1.2, 1.30, L - 1.2, 1.34), 0x3b8fd0, .35, 0); [a.put(a.box(x, 1.14, x + .06, 1.37), 0x2c4a63, .4, 0) for x in np.arange(1.3, L - 1.2, .24)]; c.fit(frame=0xc9cccd, col=0xe9ebec, rough=.3, metal=0, rim=0x24272b, gap=False); r.seam((0, .5), (L, .5)); [r.seam((x, 0), (x, 3)) for x in np.arange(1.7, L, 2.)]
    W = [(-.78, 1.72), (.78, 1.72), (1.0, 2.62), (.92, 2.82), (-.92, 2.82), (-1.0, 2.62)]
    for q in (f, c.b):
        q.put(q.poly((-.92, 1.6), (.92, 1.6), (1.13, 2.62), (1.0, 2.96), (-1.0, 2.96), (-1.13, 2.62)), 0xdfe2e3, .25, 0, -.012); shield(q, None, W, light=.3); q.put(q.box(-1.4, .72, 1.4, .8), 0x3a3e43, .8, .1); q.seam((-.85, .8), (-.85, 1.0), w=.02); q.seam((.85, .8), (.85, 1.0), w=.02); q.put(q.line(.035, (-.6, 1.1), (.6, 1.1)), 0x3b8fd0, .35, 0)
        for s in (-1, 1): lamp(q, s * .82, 1.36, .085); lamp(q, s * 1.02, 1.52, .075, 0x7c1512)
    M = c.build([(.95, 2.72, .13), (L - .95, 2.72, .13)], rails=False, floor=.6, rim='rubber'); d = lambda x, y, z: (lambda n: (x * (1 - .12 * n * n), y, z - np.sign(z) * n * (.34 * (x / 1.4) ** 2 + .42 * max(0, (y - 1.5) / 2.05) ** 1.3 + .1 * max(0, (1.1 - y) / .4))))(np.clip(1 - (m - abs(z)) / 1.6, 0, 1))
    for e in (False, True): E = Face.end(M[0], 'airtrain back' if e else 'airtrain front', m if e else -m, e); shield(None, E, W, ((.2, .05), (.45, .4), (.3, .62))); [E.lamp(s * x, y, q) for s in (-1, 1) for x, y, q in ((.82, 1.36, .085), (1.02, 1.52, .075))]; E.number(0, 3.12, .16, 3, plate=None)
    [q.warp(d, L) for q in M]; [B.hatch(q, 'hatch', *z, .7, .08) for q in M[:2] for z in ((-5.8, -2.4), (2.4, 5.8))]; c.below(5.7, [(-3.8, 3.8)], 1.2, .34, .7, seed=19, base=.95)
    for q in M[:2]: q.box(-.9, .9, .4, .8, -m + .35, m - .35, 'dark', faces='FB', c=.5)
    M[0].box(-.3, .3, .5, .85, -m - .2, -m + .3, 'coupler', faces='LRFTU', c=.8); return c.forms([(s * .82, 1.36, -m - .03) for s in (-1, 1)], [(s * 1.02, 1.52, -m - .03) for s in (-1, 1)], .1, d)

def electric():
    """what pulls New Jersey's and the long-distance trains, 20 m (the ACS-64 of 2013): silver, blue over its edge and down its nose, a red line round it, a windscreen that leans far back at either end"""
    L = 19.6; m = L / 2; B = Body(L, [(1.40, 1.08), (1.44, 1.2), (1.44, 2.0), (1.44, 2.7), (1.43, 3.1), (1.38, 3.36)], [(1.28, 3.52), (1.12, 3.66), (.95, 3.74), (.7, 3.78), (.35, 3.80), (0, 3.80)], .22, .2, stations=(.6, 1.6, 3.), levels=(1.3, 1.6, 1.85, 2.05, 2.3, 2.6, 2.9, 3.15, 3.3))
    c = Car('electric', B, [(x, 1.24, 3.1, .34, (.17, 2.1, 2.8), .08, 1) for x in (4.3, L - 4.3)], [(x, 2.15, 2.85, .24, .08, None) for x in (3.32, L - 3.32)], k=.95, side=(0xc3c7ca, .35, .15), roof=(0x6e757b, .6, .2), front=(0xc3c7ca, .35, .15), back=(0xc3c7ca, .35, .15)); a, f, r = c.a, c.f, c.r; BLUE, RED = 0x1f4f97, 0xc0252c
    a.put(a.box(0, 3.16, L, 3.36), BLUE, .3, .05); SWOOP = [(0, 1.9), (.2, 1.9), (.55, 2.0), (.9, 2.22), (1.25, 2.55), (1.65, 2.92), (2.05, 3.13), (2.5, 3.2)] # (from where the line round its nose meets the corner, up and back)
    for x, e in ((0, 1), (L, -1)): a.put(a.poly((x, 3.3), *[(x + e * u, v) for u, v in SWOOP], (x + e * 2.5, 3.3)), BLUE, .3, .05); a.put(a.line(.06, *[(x + e * u, v - .03) for u, v in SWOOP], (x + e * 4., 3.2)), RED, .3, .05)
    [a.put(a.box(x0, 3.14, x1, 3.17), RED, .3, .05) for x0, x1 in ((3.9, L - 3.9),)]; a.put(a.box(0, 1.08, L, 1.17), RED, .35, .05); c.fit(frame=0x8f9599, col=0xc3c7ca, rough=.35, metal=.15, belt=(1.24,), gap=False)
    [a.grille(m + e * 2.4 - .9, 2.5, m + e * 2.4 + .9, 3.05, .07) for e in (-1, 1)]; [a.seam((x, 1.2), (x, 3.16)) for x in np.arange(6.1, L - 6, 1.35)]; [a.lift(a.box(m + x - .45, 1.35, m + x + .45, 2.1, .03), -.006) for x in (-3, -1, 1, 3)]; [flag(a, x, 2.85, .24) for x in (5.35, L - 5.35)]; r.put(r.box(0, 0, L, .22), BLUE, .35, .05); [r.seam((x, 0), (x, 3)) for x in np.arange(3, L - 2, 1.7)]; r.beads(.6, B.arc[-1], .14, .012, 3.4, L - 3.4)
    POD = [(.62, 1.25), (.80, 1.25), (1.16, 1.40), (1.19, 1.80), (1.04, 1.78)]; W = [(-1.12, 2.1), (-.04, 2.02), (-.04, 3.04), (-.88, 3.04)]
    for q in (f, c.b):
        N = [(-1.5, 1.9), (-1.2, 1.9), (0, 1.6), (1.2, 1.9), (1.5, 1.9)]; q.put(q.poly(*N, (1.5, 3.9), (-1.5, 3.9)), BLUE, .3, .05); q.put(q.line(.06, *[(x, y - .03) for x, y in N]), RED, .3, .05); q.put(q.poly((-1.2, 2.02), (0, 1.92), (1.2, 2.02), (.94, 3.46), (-.94, 3.46)), 0x14161a, .16, .05, .006); [shield(q, None, W, s=s) for s in (1, -1)]; q.put(q.box(-1.45, 1.08, 1.45, 1.17), RED, .35, .05); q.seam((0, 1.17), (0, 1.5), w=.015)
        for s in (-1, 1): q.put(q.poly(*[(s * x, y) for x, y in POD]), 0x111315, .15, .05, -.01); lamp(q, s * .96, 1.47, .085); lamp(q, s * 1.08, 1.665, .055, 0x7c1512); lamp(q, s * .13, 3.27, .06)
    M = c.build([(5.35, 1.5, .2), (L - 5.35, 1.5, .2)], floor=.95); T = 1.05; d = lambda x, y, z: (lambda n: (x * (1 - .13 * n * n * min(1, max(0, (y - 1) / 1.))), y, z - np.sign(z) * n * (.26 * (x / 1.44) ** 2 + T * np.clip((y - 1.75) / 1.6, 0, 1.06) ** 1.15)))(np.clip(1 - (m - abs(z)) / 3., 0, 1))
    for e in (False, True):
        E = Face.end(M[0], 'electric back' if e else 'electric front', m if e else -m, e); [shield(None, E, W, s=s) for s in (1, -1)]; [E.lamp(s * x, y, q) for s in (-1, 1) for x, y, q in ((.96, 1.47, .085), (1.08, 1.665, .055), (.13, 3.27, .06))]; [E.ring([(s * x, y) for x, y in POD][::s], .025, .012, 'blackish') for s in (1, -1)]; [E.number(s * .53, 3.27, .13, plate=None) for s in (1, -1)]
    [q.warp(d, L, ('electric side', 'electric roof')) for q in M]; two = []
    for k, q in enumerate(M[:2]):
        q.box(-.8, .8, 3.76, 3.9, -2.4, 2.4, 'hatch', c=.95); two.append(either(q, -5.0, 3.78, k == 0, 1.45, .22, -1)); pantograph(q, 5.0, 3.78, k == 0, .22); q.box(-1.34, 1.34, .3, 1.02, -2.6, 2.6, 'box', faces='LRUFB', c=.75, low=.5); [q.box(-1.25, 1.25, .6, .98, *z, 'iron', c=.6) for z in ((-m + .3, -m + .6), (m - .6, m - .3))]; bogies(q, 5.6, 1.42, .55, 1.4, near=k == 0, c=.7)
        [q.box(-1.36, 1.36, .84, 1.1, *z, 'dark', faces='LRFB', c=.75) for z in ((-m + .1, -2.6), (2.6, m - .1))]
    for q in M[:2]: # (a plow at each end, its middle foremost)
        for e in (-1, 1):
            for s in (-1, 1): z = e * (m - .3); q.quad([(0, .9, z), (s * 1.3, .95, z - e * .15), (s * 1.38, .2, z - e * .05), (0, .16, z + e * .42)], 'iron', [(0, .09), (1.3, .09), (1.4, .01), (0, .01)], unit((s * .25, .35, e)), (.8, .8, .5, .5))
    for e in (-1, 1): z = e * (m - .12); [M[0].box(x - .05, x + .05, .98, 1.06, *sorted((z, z + e * .1)), h) for x, h in ((-.85, 'red'), (.85, 'red'), (-.7, 'bright'), (.7, 'bright'))]
    for e in (-1, 1): z = e * (m - .1); M[0].box(-.3, .3, .55, .9, *sorted((z, z + e * .28)), 'coupler', c=.8); [pipe(M[0], [(s * .5, .92, z), (s * .52, .7, z + e * .2), (s * .56, .45, z + e * .1), (s * .58, .7, z)], .025, 'rubber') for s in (-1, 1)]; [pipe(M[0], [(s * 1.2, .5, z), (s * 1.2, .5, z + e * .12), (s * 1.2, 1.2, z + e * .12), (s * 1.2, 1.2, z)], .02) for s in (-1, 1)]
    pipe(M[0], [(-.55, 4.0, -4.2), (-.55, 4.05, 0), (-.55, 4.0, 4.2)], .03, 'red'); [M[0].box(-.6, -.5, 3.8, 4.0, z - .05, z + .05, 'red', c=.8) for z in (-3.6, -1.8, 0, 1.8, 3.6)]; return also('electric_down', c.forms([(s * .96, 1.47, -m - .03) for s in (-1, 1)] + [(s * .13, 3.27, -m - .03) for s in (-1, 1)], [(s * 1.08, 1.665, -m - .03) for s in (-1, 1)], .09, d), two)

# ---- freight: a car's own paint (kern/trainsDraw.h PAINT) shows where its Art says so
def box_face(m, art, x, z, sgn): return Face(m, art, lambda u, v, o: (sgn * (x + o), v, z - sgn * u), lambda u, v: ((0, 0, -sgn), (0, 1, 0), (sgn, 0, 0)))   # a flat side x m off the middle; u from z, forward on the right side, back on the left
def ladder(F, u, y0, y1, w=.4, art='body'): [F.bar(u + e * w / 2 - .02, y0, u + e * w / 2 + .02, y1, .07, art, .03) for e in (-1, 1)]; [F.tube([(u - w / 2, y, .05), (u + w / 2, y, .05)], .012, art, 4) for y in np.arange(y0 + .15, y1, .3)]
def drum(m, x, y, z, r, h, art='body', n=16):
    a = Art_of(art); T = np.linspace(0, 2 * np.pi, n + 1); w = a.y1 - a.y0; c, k = (a.x0 + min(a.x1 - a.x0, 2 * r) / 2, (a.y0 + a.y1) / 2), min(r, w / 2); m.grid([[m.v((x + r * np.cos(t), y + q * h, z + r * np.sin(t)), (np.cos(t), 0, np.sin(t)), art, a.x0 + (a.x1 - a.x0) * .3 * i / n, a.y0 + w * (.05 + .9 * q), .75 + .25 * q) for i, t in enumerate(T)] for q in (0, 1)])
    o = m.v((x, y + h, z), (0, 1, 0), art, *c); R = [m.v((x + r * np.cos(t), y + h, z + r * np.sin(t)), (0, 1, 0), art, c[0] + k * np.cos(t), c[1] + k * np.sin(t)) for t in T]; [m.tri(o, R[i], R[i + 1]) for i in range(n)]
def stencil(a, x, y, col=0xf0f0ea, s=.09):
    """what a freight car has written on it: small print that says nothing of whose it is"""
    for k, t in enumerate(('LD LMT 221500', 'LT WT 64500', 'BLT 8-04')): a.put(a.text(x, y - k * s * 1.7, s, t), col, .7, 0, None, None, 0)
    a.put(a.box(x + .55, y - s * 4, x + 1.0, y - s * 1), 0x141516, .7, 0, None, None, 0); [a.put(a.text(x + .775, y - s * (1.8 + k * 1.3), s * .55, t), 0xe8e8e8, .7, 0) for k, t in enumerate(('COTS 3-19', 'RPKD 7-21'))]
def tag(a, x, y, size, word, fill, edge, lean=.12):
    """somebody was here"""
    from PIL import Image, ImageDraw, ImageFont
    f = ImageFont.truetype('/System/Library/Fonts/MarkerFelt.ttc', round(size * a.q * 1.3), index=1); R = a.rnd
    for wide, col, al in ((.055, edge, .92), (0., fill, .9)):
        im = Image.new('L', (a.W, a.H)); d = ImageDraw.Draw(im); R2 = np.random.default_rng(len(word) * 7); cx = x - size * .36 * len(word)
        for k, ch in enumerate(word): c = a.px(cx + size * .74 * k, y + R2.normal(0, .06) * size); d.text(c, ch, font=f, fill=255, anchor='mm', stroke_width=round(wide * a.q) if wide else round(.012 * a.q), stroke_fill=255)
        a.put(np.asarray(im) > 127, col, .55, 0, None, None, 0, al)
def wagon(name, B, side, **k): c = Car(name, B, [], [], side=side, front=k.pop('front', side), back=side, kf=1.2, **k); [q.paint.__setitem__(slice(None), 1.) for q in (c.a, c.f, c.b)]; return c
def frame(c, half, at, y=(.92, 1.08), art='dark'):
    """what a freight car rides on"""
    L2 = 8.3; n, m, f = c.M if hasattr(c, 'M') else c
    for k, q in enumerate((n, m)): bogies(q, at, 1.3, .42, .9, near=k == 0); q.box(-.3, .3, .55, y[1], -L2, L2, 'dark', faces='LRFBU', c=.5)
    f.box(-1.1, 1.1, .2, y[0], -at - 1.2, at + 1.2, 'dark', faces='LRFB', c=.5)
    for e in (-1, 1): z = e * L2; n.box(-.22, .22, .62, .92, *sorted((z, z + e * .25)), 'coupler', c=.8); pipe(n, [(.35, .9, z), (.37, .6, z + e * .15), (.33, .45, z + e * .2)], .022, 'rubber')
    n.box(-.75, .75, .5, .85, -1.3, -.3, 'box', c=.6); drum(n, .6, .42, 1.2, .2, .45, 'dark', 10)

def box():
    """a boxcar, 17.1 m: ribbed sides, two doors that slide, ribbed ends, a tin roof"""
    L = 16.5; m = L / 2; B = Body(L, [(1.40, 1.0), (1.42, 1.02), (1.42, 4.0)], [(1.42, 4.06), (1.1, 4.22), (.5, 4.31), (0, 4.33)], .02, .02); c = wagon('box', B, (0xe2e0dc, .62, 0), roof=(0xa7a9a8, .55, .4), dirt=1.35); a, f, r = c.a, c.f, c.r
    ribs = [x for x in np.arange(.55, L - .3, .98) if abs(x - m) > 1.75]; a.lift(a.box(0, 1.0, L, 1.2), .03); a.lift(a.box(0, 3.88, L, 4.0), .03); [a.lift(a.box(x - .05, 1.2, x + .05, 3.88), .035) for x in ribs]; a.put(a.box(m - 1.6, 1.14, m + 1.6, 3.9), None, None, None, .03); a.seam((m, 1.14), (m, 3.9), w=.03, d=.03)
    for e in (-1, 1): [a.lift(a.box(m + e * .82 - .7, y, m + e * .82 + .7, y + .62, .04), -.018) for y in (1.25, 1.92, 2.59, 3.22)]; [a.lift(a.box(m + e * x - .02, 1.16, m + e * x + .02, 3.88), .03) for x in (.3, 1.1)]
    [a.rivets(.1, L - .1, y, .11) for y in (1.1, 3.94)]; stencil(a, 2.05, 2.3); a.put(a.text(2.1, 3.15, .3, 'SWBX'), 0xf0f0ea, .7, 0, None, None, 0); a.put(a.text(L - 3.1, 3.2, .34, 'CUSHION'), 0xf0f0ea, .7, 0, None, None, 0); a.put(a.text(L - 3.1, 2.78, .2, 'SERVICE'), 0xf0f0ea, .7, 0, None, None, 0); [a.put(a.box(x, 1.25, x + .09, 1.65), 0xf2c21c, .5, 0, None, None, 0) for x in (.2, 3.3, 5.5, L - 5.6, L - 3.4, L - .3)]
    tag(a, 4.4, 1.62, .62, 'KREO', 0xc8d6d0, 0x20242a); tag(a, L - 3.6, 1.66, .7, 'NOVA', 0x8fc4b8, 0x5a2a6e); [r.lift(r.box(x, 0, x + .07, 2), .025) for x in np.arange(.4, L, .82)]
    for q in (f, c.b): [q.lift(q.box(-1.3, y, 1.3, y + .17, .08), .05) for y in np.arange(1.25, 3.9, .29)]; q.lift(q.box(-1.42, 1.0, 1.42, 1.15), .03)
    M = c.build([(1.95, 2.72, .2), (L - 5.2, 2.72, .2)], rails=False, rim='body')
    for sgn in (1, -1):
        S = Face.side(M[0], 'box side', B, sgn); [S.bar(x - .05, 1.2, x + .05, 3.88, .045, 'body') for x in ribs]; S.bar(.02, 1.0, L - .02, 1.16, .05, 'body'); S.bar(m - 3.2, 1.1, m + 3.2, 1.14, .1, 'blackish'); S.bar(m - 3.2, 3.9, m + 3.2, 3.95, .1, 'body')
        for x in (-1.64, 0, 1.6): S.bar(m + x - .04, 1.16, m + x + .04, 3.88, .06, 'body')
        for x in (-1.12, -.52, .52, 1.12): S.tube([(m + x, 1.2, .07), (m + x, 3.86, .07)], .018, 'body'); S.bar(m + x - .06, 1.9, m + x + .06, 2.0, .09, 'blackish')
        ladder(S, .3, 1.1, 2.6); ladder(S, L - .3, 1.1, 3.9)
    for e in (False, True): E = Face.end(M[0], 'box back' if e else 'box front', m if e else -m, e); [E.bar(-1.28, y + .02, 1.28, y + .15, .06, 'body') for y in np.arange(1.25, 3.9, .29)]; ladder(E, 1.15, 1.2, 2.6)
    frame(c, 1.4, 5.7); return dict(near=M[0], mid=M[1], far=M[2])

def hopper():
    """a covered hopper, 17.1 m: a bellied tub, cut away under its ends, four chutes below, hatches along its top"""
    L = 16.2; m = L / 2; B = Body(L, [(1.28, 1.12), (1.37, 1.4), (1.43, 2.0), (1.44, 2.8), (1.40, 3.35)], [(1.3, 3.6), (1.02, 3.82), (.6, 3.93), (0, 3.96)], .06, .06, stations=(.8, 3.6), levels=(1.6, 2.1, 2.7, 2.8, 3.1)); c = wagon('hopper', B, (0xd6d4cb, .6, 0), roof=(0xc6c5be, .6, .05), dirt=1.45); a, f, r = c.a, c.f, c.r
    for q in (a, f, c.b, r): q.paint[:] = .3
    [a.seam((x, 1.1), (x, 3.4), w=.02) for x in np.arange(2.7, L - 2, 1.8)]; a.lift(a.box(0, 1.12, L, 1.26), .025); a.put(a.text(3.7, 2.72, .26, 'SWHX'), 0x23262a, .7, 0, None, None, 0); stencil(a, 3.8, 1.95, 0x2a2c30); a.put(a.text(L - 4., 1.62, .13, 'COVERED HOPPER  4650 CU FT'), 0x23262a, .7, 0, None, None, 0); [a.put(a.box(x, 1.14, x + .4, 1.22), 0xf2c21c, .5, 0, None, None, 0) for x in (3, 5.4, 8, 10.4, 12.8)]; tag(a, L - 5.2, 2.2, .8, 'ZEKE', 0xd8a83a, 0x2a2140)
    M = c.build([(3.75, 2.38, .2), (L - 3.2, 2.3, .2)], rails=False, rim=None)
    d = lambda x, y, z: (x, y, z - np.sign(z) * 2.1 * np.clip(1 - (y - 1.1) / 1.65, 0, 1) * np.clip(1 - (m - abs(z)) / 3.6, 0, 1)); [q.warp(d, L, ('hopper side', 'hopper roof')) for q in M]
    for k, q in enumerate(M):
        q.box(-1.38, 1.38, .94, 1.12, -m, m, 'pale', c=.8)
        if k < 2: q.box(-.62, .62, 3.95, 4.02, -m + .4, m - .4, 'walk', c=.95)
        for z in (-4., -1.35, 1.35, 4.) if k < 2 else (): # (its chutes)
            for e in (-1, 1): q.quad([(-1.2, 1., z + e * 1.2), (1.2, 1., z + e * 1.2), (.45, .42, z + e * .25), (-.45, .42, z + e * .25)], 'pale', [(0, 0), (2.4, 0), (1.7, .5), (.7, .5)], unit((0, -.8, e)), (.6, .6, .45, .45)); q.quad([(e * 1.2, 1., z - 1.2), (e * 1.2, 1., z + 1.2), (e * .45, .42, z + .25), (e * .45, .42, z - .25)], 'pale', [(0, 0), (2.4, 0), (1.7, .5), (.7, .5)], unit((e, -.8, 0)), (.75, .75, .5, .5))
            if not k: q.box(-.5, .5, .36, .44, z - .3, z + .3, 'dark', c=.7)
    n = M[0]; [drum(n, 0, 4.0, z, .42, .05, 'pale') for z in np.arange(-6.2, 6.3, 2.5)]
    for e in (-1, 1):
        for x in (-1.3, 1.3): pipe(n, [(x, 1.1, e * (m - .1)), (x, 3.5, e * (m - .06))], .035, 'pale'); [pipe(n, [(x, y, e * (m - .1)), (x - np.sign(x) * .42, y, e * (m - .1))], .014, 'pale', 4) for y in np.arange(1.35, 3.5, .3)]; pipe(n, [(x - np.sign(x) * .42, 1.1, e * (m - .1)), (x - np.sign(x) * .42, 3.5, e * (m - .06))], .02, 'pale'); pipe(n, [(x, 2.1, e * (m - .1)), (x, 2.1, e * (m - 2.))], .02, 'pale', 4); pipe(n, [(x, 1.12, e * (m - .7)), (x, 2.1, e * (m - .7))], .018, 'pale', 4)
        n.box(-1.1, 1.1, 1.12, 1.16, *sorted((e * (m - .02), e * (m - 1.8))), 'walk', c=.7); drum(n, .35, 1.16, e * (m - .9), .18, .5, 'dark', 10)
    frame(c, 1.3, 6.3); return dict(near=M[0], mid=M[1], far=M[2])

def tank():
    """a tank car, 17.1 m: a long drum with domed ends on its sills, a platform with a rail round its dome"""
    L = 15.9; m = L / 2; R, Y = 1.38, 2.52; at = lambda d: (R * np.cos(np.radians(d)), Y + R * np.sin(np.radians(d))); B = Body(L, [at(d) for d in (-62, -48, -34, -20, -6, 8, 22, 36, 48)], [at(d) for d in (58, 68, 79)] + [(0, Y + R)], .62, .62); c = wagon('tank', B, (0xc6c5c1, .5, .05), roof=(0xc6c5c1, .55, .05), dirt=1.5); a, f, r = c.a, c.f, c.r
    for q in (a, f, c.b, r): q.paint[:] = .62
    for x in np.arange(2.6, L - 2, 2.65): a.lift(a.box(x - .02, 1.3, x + .02, 3.6), .006); r.lift(r.box(x - .02, 0, x + .02, 3), .006)
    a.put(a.text(3.1, 2.95, .28, 'NOVX'), 0xf2f2ec, .6, 0, None, None, 0); stencil(a, 3.2, 2.15); a.put(a.text(L - 3.6, 3.02, .14, 'NON-ODORIZED'), 0xf2f2ec, .6, 0, None, None, 0); a.put(a.box(L - 4.6, 2.2, L - 2.7, 2.8), 0x121314, .6, 0, None, None, 0); [a.put(a.box(L - 4.55, y, L - 2.75, y + .01), 0xdddddd, .6, 0) for y in np.arange(2.3, 2.8, .1)]; [a.put(a.text(L - 3.65, y, .055, 'TANK QUALIFICATION   2019   2029'), 0xdddddd, .6, 0) for y in np.arange(2.25, 2.8, .1)]
    [a.put(a.box(x, 2.0, x + .1, 2.5), 0xf2c21c, .5, 0, None, None, 0) for x in (.9, 5.2, L - 5.3, L - 1.)]; [a.put(a.poly((x - .22, 1.75), (x, 1.53), (x + .22, 1.75), (x, 1.97)), 0xe8e8e8, .6, 0, None, None, 0) for x in (1.5, L - 1.5)]; [a.put(a.text(x, 1.75, .09, '1987'), 0x141516, .6, 0) for x in (1.5, L - 1.5)]
    k = a.noise(.35, (.5, 1.)) * np.exp(-((np.linspace(0, L, a.W)[None, :] - m) / .8) ** 2); q = k > .42; a.put(q, 0x1d1a17, .7, 0, None, None, .3, .7) # (what was spilt in filling it)
    M = c.build([(3.15, 2.58, .2), (L - 5.8, 2.7, .2)], rails=False, rim=None, floor=1.02)
    for k, q in enumerate(M):
        [q.box(-1.3, 1.3, .94, 1.08, *z, 'dark', c=.85) for z in ((-8.2, -5.2), (5.2, 8.2))]; [q.box(-.72, .72, 1.0, 1.62, z - .5, z + .5, 'dark', c=.6) for z in (-6., 6.)]
        if k < 2: q.box(-.95, .95, 3.8, 3.86, -.95, .95, 'walk', c=.9); q.box(-.32, .32, 3.8, 4.05, -.32, .32, 'dark', c=.9)
    n = M[0]; drum(n, 0, 3.86, 0, .42, .2, 'dark')
    for x in (-.95, .95): pipe(n, [(x, 3.86, -.95), (x, 4.12, -.95), (x, 4.12, .95), (x, 3.86, .95)], .02, 'chain'); pipe(n, [(x, 3.8, .3), (np.sign(x) * 1.44, 2.9, .3), (np.sign(x) * 1.46, 1.1, .3)], .018, 'chain'); pipe(n, [(x, 3.8, -.1), (np.sign(x) * 1.44, 2.9, -.1), (np.sign(x) * 1.46, 1.1, -.1)], .018, 'chain'); [pipe(n, [(np.sign(x) * 1.46, y, .3), (np.sign(x) * 1.46, y, -.1)], .012, 'chain', 4) for y in np.arange(1.2, 2.95, .28)]
    for x in (-1, 1): pipe(n, [(x * 1.3, 1.1, -8.), (x * 1.3, 1.75, -8.), (x * 1.3, 1.75, -5.4), (x * 1.3, 1.1, -5.4)], .02, 'chain'); pipe(n, [(x * 1.3, 1.1, 8.), (x * 1.3, 1.75, 8.), (x * 1.3, 1.75, 5.4), (x * 1.3, 1.1, 5.4)], .02, 'chain'); pipe(n, [(x * 1.0, 1.0, -5.2), (x * 1.0, 1.0, 5.2)], .035, 'chain')
    frame(c, 1.2, 6.2); return dict(near=M[0], mid=M[1], far=M[2])

def container():
    """a flat car, 17.1 m, with a long container on it"""
    a = Art('container side', 0, 0, 16.1, 2.85, 0xe2e0dc, .5, .05, 1.2); a.paint[:] = 1.; X = a.x0 + (np.arange(a.W) + .5) / a.q; a.h += (.018 * np.clip(np.sin(2 * np.pi * X / .28) * 2.2, -1, 1))[None].astype(np.float32); [a.put(a.box(*b), 0xe2e0dc, .5, .05, .03) for b in ((0, 0, 16.1, .16), (0, 2.73, 16.1, 2.85), (0, 0, .14, 2.85), (15.96, 0, 16.1, 2.85), (1.95, 0, 2.07, 2.85), (14.03, 0, 14.15, 2.85))]
    a.put(a.text(8.05, 1.62, .62, 'INTERMODAL'), 0xf4f4f0, .5, 0, None, None, 0); a.put(a.text(14.9, 2.35, .13, 'UMXU 264518'), 0xf4f4f0, .5, 0, None, None, 0); a.put(a.text(14.9, 2.12, .11, '53 FT  HIGH CUBE'), 0xf4f4f0, .5, 0, None, None, 0); tag(a, 4.4, .62, .7, 'RISK', 0xb9c6d8, 0x20242a); a.rivets(.05, 16.05, .1, .14); [a.put(a.box(x, y, x + .14, y + .12), 0x2b2d30, .6, .3, .04) for x in (0, 15.96) for y in (0, 2.73)]
    d = Art('container end', 0, 0, 2.6, 2.85, 0xe2e0dc, .5, .05, 1.3, 1.2); d.paint[:] = 1.; d.seam((1.3, .1), (1.3, 2.75), w=.03, d=.02); d.lift(d.box(0, 0, 2.6, .14), .03); d.lift(d.box(0, 2.72, 2.6, 2.85), .03); [d.lift(d.box(x - .03, .1, x + .03, 2.75), .03) for x in (.35, .85, 1.75, 2.25)]; [d.put(d.box(x - .12, 1.0, x + .12, 1.08), 0xb8babb, .4, .7, .05) for x in (.35, .85, 1.75, 2.25)]
    t = Art('container roof', 0, 0, 5, 1.3, 0xd2d0cc, .6, .05, 1.6, .5); t.paint[:] = .8; X = (np.arange(t.W) + .5) / t.q; t.h += (.02 * np.sin(2 * np.pi * X / .5))[None].astype(np.float32); e = Art('sill', 0, 0, 16.6, .42, 0x8a5a34, .75, .15, 1.8, .6); [e.lift(e.box(x, 0, x + .06, .42), .03) for x in np.arange(.3, 16.5, .9)]; e.lift(e.box(0, .36, 16.6, .42), .03); [e.put(e.box(x, .16, x + .3, .26), 0xf2c21c, .5, 0) for x in np.arange(1.2, 16, 2.4)]
    M = [Mesh(), Mesh(), Mesh()]
    for k, q in enumerate(M):
        q.box(-1.3, 1.3, 1.2, 4.05, -8.05, 8.05, 'container side', faces='LR'); q.box(-1.3, 1.3, 1.2, 4.05, -8.05, 8.05, 'container end', faces='FB'); [q.quad([(-1.3, 4.05, z), (1.3, 4.05, z), (1.3, 4.05, z + w), (-1.3, 4.05, z + w)], 'container roof', [(0, 0), (0, 1.3), (5, 1.3), (5, 0)], (0, 1, 0)) for w in ((16.1 / 3,) if k < 2 else (16.1,)) for z in np.arange(-8.05, 8., w)]; q.box(-1.34, 1.34, .78, 1.18, -8.3, 8.3, 'sill', faces='LRFBU' + 'T' * (k < 2), c=.9, low=.6)
    n = M[0]
    for s in (1, -1):
        F = box_face(n, 'container side', 1.3, s * 8.05, s); F = Face(n, 'container side', (lambda g: lambda u, v, o: g(u, v + 1.2, o))(F.at), F.frame); [F.bar(*b, .03, 'body') for b in ((0, 0, 16.1, .14), (0, 2.74, 16.1, 2.85), (0, .14, .13, 2.74), (15.97, .14, 16.1, 2.74), (1.96, .14, 2.06, 2.74), (14.04, .14, 14.14, 2.74))]; F.number(14.9, 1.75, .2)
    for e in (False, True): E = Face(n, 'container end', (lambda z, g: lambda u, v, o: (g * u, v + 1.2, z + g * o))(8.05 if e else -8.05, 1 if e else -1), lambda u, v, g=(1 if e else -1): ((g, 0, 0), (0, 1, 0), (0, 0, g))); [E.tube([(x, .1, .06), (x, 2.75, .06)], .022, 'body') for x in (-.95, -.45, .45, .95)]; [E.bar(x - .14, 1.0, x + .14, 1.06, .1, 'chain', .05) for x in (-.95, -.45, .45, .95)]
    frame(M, 1.3, 6.2, (.7, .8)); return dict(near=M[0], mid=M[1], far=M[2])

def diesel():
    """what pulls the freight, 22 m (New York and Atlantic's kind): green over dark grey with white lines, a wide cab behind a tall tapered nose, a long hood with its fans on top and radiators that stand out at its back, steps let into its corners, a plow"""
    G, W, D = 0x17503a, 0xe6e8e4, 0x1b1d1f; GREY = 0x474d4e; m = 10.6; HB = Body(12.6, [(.95, 1.66), (.95, 2.6), (.95, 3.84)], [(.92, 3.96), (.82, 4.06), (.6, 4.11), (.3, 4.13), (0, 4.13)], .07, .1, same=True)
    h = Art('hood side', 0, 1.66, 12.6, 3.84, G, .42, .02, 1.6, 1.); LINE = [(0, 1.78), (.9, 2.78), (12.6, 2.78)]; h.put(h.poly((0, 1.6), *LINE, (12.6, 1.6)), GREY, .5, .05)
    for k in range(9): x = .3 + k * .82; h.lift(h.box(x, 1.8, x + .74, 3.06, .03), -.012); h.put(h.box(x + .63, 2.35, x + .68, 2.5), 0x8d9092, .4, .6, .02); h.grille(x + .1, 2.15 if k > 1 else 2.86, x + .6, 2.55 if k > 1 else 3.02, .055, False, 0x0c0e0e, 0x4a5152 if k > 1 else 0x1d4a38); [h.put(h.disc(x + .02, y, .018), 0x8d9092, .4, .6, .015) for y in (1.95, 2.9)]
    h.grille(8.2, 2.0, 12.2, 3.2, .1, True, 0x101211, 0x454c4c); [h.lift(h.box(x, 1.95, x + .06, 3.25), .03) for x in (8.15, 9.5, 10.85, 12.2)]; h.grille(.6, 3.3, 4.0, 3.72, .07, False, 0x0c1512, 0x1d4a38); h.put(h.line(.06, *LINE), W, .5, 0); h.seam((0, 3.2), (8.1, 3.2)); h.rivets(.1, 12.5, 3.78, .14); h.rivets(.1, 12.5, 1.72, .14)
    t = Art('hood top', 0, 0, 12.6, HB.arc[-1], 0x1a4836, .55, .05, 1.8, .6); [t.seam((x, 0), (x, 1.9)) for x in np.arange(1.05, 12.5, 1.05)]; t.rivets(.1, 12.5, .1, .15); fan = Art('fan', 0, 0, 1.3, 1.3, D, .7, .2, 1.4); fan.put(fan.disc(.65, .65, .62), 0x33383a, .6, .3, .02); [fan.put(fan.line(.05, (.65, .65), (.65 + .56 * np.cos(q), .65 + .56 * np.sin(q))), 0x0c0d0e, .7, .2, -.03) for q in np.arange(0, 6.2, .524)]; [fan.put(fan.disc(.65, .65, q) & ~fan.disc(.65, .65, q - .02), 0x5a6062, .5, .5, .03) for q in (.6, .45, .3)]; fan.put(fan.disc(.65, .65, .14), 0x24282a, .5, .3, .04)
    b = Art('hood back', -.95, 1.66, .95, 4.13, G, .42, .02, 1.5, 1.2); b.put(b.box(-1, 1.6, 1, 2.75), GREY, .5, .05); b.put(b.box(-1, 2.75, 1, 2.81), W, .5, 0); lamp(b, 0, 3.7, .1); [lamp(b, s * .6, 3.75, .07, 0x7c1512) for s in (-1, 1)]; b.lift(b.box(-.32, 1.7, .32, 3.2, .04), .01); [b.lift(b.box(-.3, y, .3, y + .03), .02) for y in (2.0, 2.3, 2.6, 2.9)]
    # the cab: its corners cut round, its screen leaning back; the nose before it, narrower to the front
    CB = Body(3.1, [(1.42, 1.66), (1.42, 2.7), (1.42, 3.62)], [(1.38, 3.76), (1.24, 3.95), (1.05, 4.12), (.8, 4.22), (.4, 4.27), (0, 4.28)], .3, .26, stations=(.6,), levels=(2.8, 3.0, 3.3, 3.6)); NB = Body(2.5, [(1.16, 1.66), (1.16, 2.2), (1.15, 2.68)], [(1.1, 2.82), (.98, 2.92), (.8, 2.97), (.4, 2.99), (0, 3.0)], .24, .22, stations=(.5, 1.4), levels=(1.9, 2.1, 2.3, 2.5, 2.7, 2.85), same=True)
    c = Art('cab side', 0, 1.66, 3.1, 3.62, G, .38, .02, 1.2, 1.2); WIN = ((.72, .25), (1.55, .38), (2.38, .25)); [window(c, x, 2.86, 3.5, w, .07, None, 0x1a1c1e) for x, w in WIN]; [c.lift(c.box(x - .34, 1.72, x + .34, 3.58, .05), .008) for x in (.72, 2.38)]; flag(c, 2.42, 2.45, .2); c.rivets(.06, 3.05, 1.72, .12); c.put(c.box(0, 1.66, 3.1, 1.72), W, .5, 0)
    ct = Art('cab top', 0, 0, 3.1, CB.arc[-1], 0xd9dcd8, .55, .02, 1.4, .8); ct.put(ct.box(0, 0, 3.1, .3), G, .4, .02); ct.seam((0, .32), (3.1, .32)); [ct.seam((x, .3), (x, 2)) for x in (1.0, 2.1)]
    f = Art('cab front', -1.42, 1.66, 1.42, 4.28, G, .38, .02, 1., 1.6); SCREEN = [(-1.02, 3.04), (-.09, 3.04), (-.09, 3.58), (-.98, 3.58)]; [shield(f, None, SCREEN, s=s) for s in (1, -1)]; [f.put(f.box(s * .56 - .37, 3.70, s * .56 + .37, 3.96, .08), 0xf0f0ea, .4, 0, .01, .5) for s in (-1, 1)]; [lamp(f, 0, y, .075) for y in (3.92, 3.74)]; f.rivets(-1.35, 1.35, 3.0, .12)
    ns = Art('nose side', 0, 1.66, 2.5, 2.68, G, .36, .02, 1.1, 1.4, True); ns.put(ns.box(0, 2.27, 2.5, 2.33), W, .5, 0); ns.lift(ns.box(.7, 1.72, 1.5, 2.6, .04), .008); ns.put(ns.box(1.36, 2.1, 1.42, 2.2), 0x9a9da0, .4, .7, .02); ns.rivets(.1, 2.4, 1.72, .1)
    nt = Art('nose top', 0, 0, 2.5, NB.arc[-1], G, .4, .02, 1.3, .8); nf = Art('nose', -1.16, 1.66, 1.16, 3.0, G, .36, .02, 1.1, 1.6, True); nf.put(nf.line(.06, (-1.2, 2.30), (-.92, 2.30), (0, 2.0), (.92, 2.30), (1.2, 2.30)), W, .5, 0); nf.lift(nf.box(-.3, 1.72, .3, 2.72, .04), .01); nf.put(nf.box(.18, 2.3, .24, 2.45), 0x9a9da0, .4, .7, .02); nf.rivets(-.9, .9, 1.74, .1)
    w = Art('deck', 0, 1.2, 19.4, 1.66, 0x2e3234, .7, .1, 2., .6); w.put(w.box(0, 1.59, 19.4, 1.66), W, .6, 0, .02); [w.lift(w.box(x, 1.2, x + .05, 1.59), .02) for x in np.arange(.5, 19, 1.3)]; p = Art('pilot', -1.42, .62, 1.42, 1.66, 0x2e3234, .7, .1, 1.5, 1.); p.put(p.box(-1.42, 1.58, 1.42, 1.66), W, .5, 0); p.lift(p.box(-.5, .66, .5, 1.1, .03), -.03); p.rivets(-1.3, 1.3, 1.5, .13)
    pl = Art('plow', 0, 0, 1.5, .62, 0x464c4f, .7, .25, 1.0, 1.2); pl.put(pl.box(0, 0, 1.5, .07), 0xe0ae1a, .6, 0); pl.put(pl.box(1.43, 0, 1.5, .62), 0xe0ae1a, .6, 0); [pl.lift(pl.box(x, .1, x + .04, .6), .02) for x in (.5, 1.0)]
    ft = Art('fuel', 0, .3, 5.8, 1.05, 0x3f4547, .55, .2, 1.8, .8, True); [ft.lift(ft.box(x, .3, x + .1, 1.05), .02) for x in (.7, 2.2, 3.5, 5.0)]; ft.put(ft.disc(1.5, .85, .07), 0xb8242a, .5, .1, .03); ft.put(ft.box(4.1, .7, 4.6, .92), 0xe3e3dc, .6, 0); ft.rivets(.05, 5.75, .98, .12); fe = Art('fuel end', -1.34, .3, 1.34, 1.2, 0x3f4547, .55, .2, 1.8, .8, True); fe.lift(fe.box(-1., .5, 1., 1.0, .08), .02); fe.rivets(-1.2, 1.2, 1.1, .12); FB = Body(5.8, [(.85, .3), (1.16, .42), (1.32, .66), (1.34, .9), (1.32, 1.05)], [(1.2, 1.18), (0, 1.2)], .1, .1)
    tr = Art('truck', -2.5, .1, 2.5, 1.06, 0x4a4842, .75, .3, 1.7, 1.1); TR = [(-2.42, .5), (-2.2, .74), (-1.2, .74), (-.9, .94), (.9, .94), (1.2, .74), (2.2, .74), (2.42, .5), (2.2, .36), (1.95, .36), (1.4, .3), (.5, .3), (0, .24), (-.5, .3), (-1.4, .3), (-1.95, .36), (-2.2, .36)]; tr.lift(tr.poly(*TR), .04)
    for x in (-1.85, 0, 1.85): tr.put(tr.disc(x, .5, .19), 0x5e5a52, .6, .5, .09); tr.put(tr.disc(x, .5, .09), 0x7a766c, .5, .6, .11)
    for x in (-1.3, -.55, .55, 1.3): [tr.put(tr.box(x - .13, .38 + k * .07, x + .13, .42 + k * .07, .015), 0x6b665c, .6, .5, .09) for k in range(5)]
    for x in (-.9, .9): tr.put(tr.box(x - .28, .78, x + .28, .9, .04), 0x5b5850, .6, .4, .1)
    M = [Mesh(), Mesh(), Mesh()]; NZ, CZ, HZ = -7.85, -5.35, 2.5   # the middles of its nose, its cab, its hood
    lean = lambda x, y, z: (x * (1 - .17 * np.clip(.5 - z / 2.5, 0, 1) ** 1.3), y - .16 * np.clip(.5 - z / 2.5, 0, 1) * max(0, (y - 2.3) / .7), z + np.clip(.5 - z / 2.5, 0, 1) * (.16 * max(0, y - 2.0) + .07 * x * x)); back = lambda x, y, z: (x, y, z + np.clip(-z / 1.55, 0, 1) * (.17 * max(0, y - 2.98) + .05 * x * x))
    for k, q in enumerate(M):
        v = 2 - k; u = Mesh(); HB.make(u, 'hood side', 'hood top', 'hood back', 'hood back', v, floor=1.64); q.add(u, dz=HZ); u = Mesh(); CB.make(u, 'cab side', 'cab top', 'cab front', 'hood back', v, floor=1.64)
        if not k:
            for s in (1, -1): F = Face.side(u, 'cab side', CB, s); [F.window(x, 2.86, 3.5, a, .07, art='blackish') for x, a in WIN]; F.number(1.55, 2.25, .26, plate=None); F.bar(.35, 3.56, 2.75, 3.6, .14, 'blackish'); [F.tube([(x, 1.9, 0), (x, 1.9, .06), (x, 2.75, .06), (x, 2.75, 0)], .013, 'white', 4) for x in (.3, 1.13, 1.97, 2.8)]
            E = Face.end(u, 'cab front', -1.55); [shield(None, E, SCREEN, s=s) for s in (1, -1)]; [E.lamp(0, y, .075) for y in (3.92, 3.74)]; [E.ring(E.rounded(s * .56 - .39, 3.68, s * .56 + .39, 3.98, .09), .03, .02, 'blackish') for s in (-1, 1)]; [E.number(s * .56, 3.83, .15, plate=None, out=.006) for s in (-1, 1)]
        u.warp(back, 3.1); q.add(u, dz=CZ); u = Mesh(); NB.make(u, 'nose side', 'nose top', 'nose', 'nose', v, floor=1.64)
        if not k: E = Face.end(u, 'nose', -1.25); E.tube([(.36, 1.95, 0), (.36, 1.95, .05), (.36, 2.6, .05), (.36, 2.6, 0)], .013, 'white', 4); E.bar(-.32, 1.72, -.29, 2.7, .015, 'green'); E.bar(.29, 1.72, .32, 2.7, .015, 'green')
        u.warp(lean, 2.5); q.add(u, dz=NZ); FB.make(q, 'fuel', 'fuel', 'fuel end', 'fuel end', v, floor=.28)
        q.box(-1.42, 1.42, 1.2, 1.66, -9.7, 9.7, 'deck', faces='LR', c=.9); q.box(-1.42, 1.42, 1.2, 1.66, -9.7, 9.7, 'walk', faces='TU', c=.8, low=.35); q.box(-.3, .3, .6, 1.2, -m + .1, m - .1, 'dark', faces='LRU', c=.5)
        for e in (-1, 1): # its ends: a platform between the steps, a plate, a plow
            z = sorted((e * 9.7, e * m)); q.box(-.86, .86, 1.2, 1.66, *z, 'walk', faces='LRTU', c=.8, low=.5); Face.end(q, 'pilot', e * m, e > 0).pane([(1.42, .62), (1.42, 1.0), (.88, 1.05), (.88, 1.66), (-.88, 1.66), (-.88, 1.05), (-1.42, 1.0), (-1.42, .62)], 0)
            for s in (-1, 1):
                q.quad([(0, .62, e * (m + .02)), (s * 1.42, .62, e * (m - .02)), (s * 1.48, .14, e * (m - .02)), (0, .12, e * (m + .42))], 'plow', [(0, .62), (1.42, .62), (1.5, 0), (0, 0)], unit((s * .3, .3, e)), (.85, .85, .7, .7))
                if k < 2: [q.box(*sorted((s * .86, s * 1.42)), y, y + .05, *sorted((e * (9.75 + .1 * i), e * (10.12 + .1 * i))), 'walk', c=.8) for i, y in enumerate((1.36, 1.02, .68))]; q.quad([(s * .86, .62, e * 9.7), (s * 1.42, .62, e * 9.7), (s * 1.42, 1.3, e * 9.7), (s * .86, 1.3, e * 9.7)], 'dark', [(0, 0), (.5, 0), (.5, .5), (0, .5)], (0, 0, e), .6)
        for s in (-1, 1): # its radiators, standing out over the walkway
            z0, z1 = 4.9, 8.6; q.quad([(s * .95, 3.35, z1), (s * .95, 3.35, z0), (s * 1.3, 3.72, z0), (s * 1.3, 3.72, z1)], 'hatch', [(0, -.7), (4.2, -.7), (4.2, .0), (0, .0)], unit((s, -.9, 0)), .7); q.quad([(s * 1.3, 3.72, z1), (s * 1.3, 3.72, z0), (s * 1.27, 4.02, z0), (s * 1.27, 4.02, z1)], 'green', [(0, 0), (2.9, 0), (2.9, .1), (0, .1)], (s, .1, 0)); q.quad([(s * 1.27, 4.02, z0), (s * 1.27, 4.02, z1), (s * .7, 4.16, z1), (s * .7, 4.16, z0)], 'hood top', [(5, .1), (8.7, .1), (8.7, .7), (5, .7)], unit((s * .2, 1, 0)))
            [q.quad([(s * .9, 3.35, z), (s * 1.3, 3.72, z), (s * 1.27, 4.02, z), (s * .7, 4.14, z)], 'green', [(0, 0), (.5, 0), (.5, .1), (0, .1)], (0, 0, e)) for z, e in ((z0, -1), (z1, 1))]
        for z in (-6.75, 6.75):
            if k: q.box(-1.2, 1.2, .16, .95, z - 2.3, z + 2.3, 'dark', faces='LRFB', c=.6); continue
            [q.wheel(s * .76, .52, z + a, .52, .14, 'wheel', s, 20, .65) for s in (-1, 1) for a in (-1.85, 0, 1.85)]; [q.slab([(z + x, y) for x, y in TR][::-1], .92, 1.18, 'truck', (-z, 0), s, .75, .5) for s in (-1, 1)]; q.box(-.86, .86, .4, .66, z - .3, z + .3, 'dark', c=.4); [q.box(-.7, .7, .44, .6, z + a - .08, z + a + .08, 'dark', c=.35) for a in (-1.85, 0, 1.85)]
            for s in (-1, 1): [pipe(q, [(s * 1.24, .84, z + a - .3), (s * 1.24, .84, z + a + .3)], .09, 'iron', 8, .8) for a in (-.9, .9)]
    n = M[0]
    for z in (7.75, 6.55, 5.35): drum(n, 0, 4.13, z, .54, .16, 'fan', 20)
    for z in (1.6, .4): drum(n, 0, 4.13, z, .5, .14, 'fan', 20)
    n.box(-.3, .3, 4.1, 4.34, -1.9, -.9, 'iron', c=.9); n.box(-.22, .22, 4.34, 4.35, -1.8, -1.0, 'blackish', c=.5); [pipe(n, [(x, 4.36 + .04 * i, -5.7 + .1 * i), (x, 4.36 + .04 * i, -5.0)], .045, 'iron', 7) for i, x in enumerate((-.24, -.08, .08))]; drum(n, .55, 4.2, -5.3, .05, .3, 'blackish', 8)
    for s in (1, -1): # rails: green along its walks, white where one climbs up; reservoirs, sand pipes
        z = np.arange(-3.4, 9.6, 1.6); y = 2.66; pipe(n, [(s * 1.38, y, q) for q in (-3.65, 0, 5, 9.55)], .019, 'green'); pipe(n, [(s * 1.38, 2.2, q) for q in (-3.65, 0, 5, 9.55)], .012, 'green', 4); [pipe(n, [(s * 1.38, 1.6, q), (s * 1.38, y, q)], .017, 'green', 4) for q in z]
        pipe(n, [(s * 1.38, 1.6, -9.6), (s * 1.38, y, -9.6), (s * 1.38, y, -7.1), (s * 1.38, 1.6, -7.1)], .017, 'green')
        for e in (-1, 1):
            zz = e * 9.72; pipe(n, [(s * 1.44, .75, zz), (s * 1.44, 1.7, zz), (s * 1.40, 2.3, zz - e * .02), (s * 1.38, y, zz - e * .17)], .022, 'white'); pipe(n, [(s * 1.44, .7, e * (m + .02)), (s * 1.44, 1.25, e * (m + .02)), (s * .92, 1.9, e * (m - .05)), (s * .86, y, e * (m - .08)), (s * .32, y, e * (m - .08))], .022, 'white'); [pipe(n, [(s * x, 1.66, e * (m - .08)), (s * x, y, e * (m - .08))], .017, 'green', 4) for x in (.32, .84)]; pipe(n, [(s * .32, y - .06, e * (m - .08)), (s * .12, y - .2, e * (m - .08)), (0, y - .22, e * (m - .08))], .012)
            n.box(*sorted((s * .58, s * .82)), 1.66, 1.95, *sorted((e * (m - .28), e * (m - .1))), 'green', c=.9); Face.end(n, 'pilot', e * (m - .1), e > 0).lamp(s * .7, 1.81, .085)
            [pipe(n, [(s * x, 1.25, e * m), (s * x, .85, e * (m + .16)), (s * (x + .04), .55, e * (m + .1))], .024, 'rubber') for x in (.42, .52, .62)]; pipe(n, [(s * .3, .98, e * (m + .02)), (s * 1.3, .98, e * (m + .08)), (s * 1.38, .8, e * (m + .1))], .014, 'white', 4)
        pipe(n, [(s * 1.18, 1.02, q) for q in (3.1, 4.2)], .16, 'iron', 10, .8); pipe(n, [(s * 1.18, 1.02, q) for q in (-4.2, -3.1)], .16, 'iron', 10, .8); [n.box(*sorted((s * 1.43, s * 1.6)), 2.95, 3.35, z - .02, z + .02, 'blackish') for z in (-6.35,)]
    for e in (-1, 1): n.box(-.24, .24, .62, .98, *sorted((e * m, e * (m + .38))), 'coupler', c=.85)
    lit = lamps_at([(0, y, -1.55 - .035) for y in (3.92, 3.74)], r=.09).warp(back, 3.1); H = lamps_at([(s * .7, 1.81, -m + .06) for s in (-1, 1)], r=.1); H.add(lit, dz=CZ)
    return dict(near=M[0], mid=M[1], far=M[2], head=H, tail=lamps_at([(s * .7, 1.81, -m + .06) for s in (-1, 1)], r=.09))
