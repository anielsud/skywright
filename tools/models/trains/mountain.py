"""The mountains' trains (make.py mountain): the Jungfrau region's main lines, rack railways and cable railways, and the Grand Canyon's. Made as cars.py's are, from photographs of the real ones; no railway's sign or name is on
them. How long, wide and high each is: kern/trains.h LOOK."""
import numpy as np
from kit import Art, Art_of, Mesh, unit
from fit import Face
from coach import window, Body, Car, bogies, pantograph, pipe, lamps_at, lamp
from cars import shield, ladder, box_face

CREAM, WOOD, ASH = 0xe6d9b4, 0x6b4a2c, 0x5a5d5e

def under():
    """more plain stretches (fit.py swatches)"""
    for n, c, r, m in (('cream', 0xe0bd62, .45, .02), ('navy', 0x1d3f7a, .4, .03), ('soot', 0x1a1a1b, .5, .25), ('brass', 0xb08a3e, .3, .8), ('timber', 0x6b4a2c, .7, 0)): Art(n, 0, 0, 3, .1, c, r, m, 1.5)
    a = Art('black', 0, 0, 2, 1, 0x29292b, .42, .3, .9, 1.2); [a.rivets(.06, 1.95, y, .11, .012, .006) for y in (.06, .94)]
    b = Art('beam', 0, 0, 5, .8, 0x26282b, .8, .2, 1.4, .8); [b.rivets(.1, 4.9, y, .22) for y in (.3, .5)]
def cog(m, z, half=.3, c=.6):
    """the toothed wheel between the rails of a rack railway, and its brake drum"""
    m.wheel(-.06, .36, z, .36, .12, 'wheel', 1, 16, c); m.wheel(.06, .36, z, .36, .12, 'wheel', -1, 16, c); m.box(-half, half, .3, .42, z - .06, z + .06, 'dark', c=.4)
def trucks(m, at, half, wheel=.35, base=.65, near=True, c=.65):
    """a small railway's bogies (or, with one at 0 and base wide, its two axles): wheels, a low frame outside them, its springs"""
    l = base + wheel + .12
    for z in at:
        for s in (-1, 1):
            if near:
                for a in (-1, 1): m.wheel(s * (half - .1), wheel, z + a * base, wheel, .1, 'wheel', s, 16, c); m.box(*sorted((s * (half + .02), s * (half + .13))), wheel - .1, wheel + .13, z + a * base - .11, z + a * base + .11, 'iron', c=c * .8); m.box(*sorted((s * (half + .03), s * (half + .1))), wheel + .13, wheel + .32, z + a * base - .06, z + a * base + .06, 'box', c=c * .7)
                m.slab([(z - l, wheel + .02), (z - l, wheel + .2), (z + l, wheel + .2), (z + l, wheel + .02), (z + .25, wheel - .08), (z - .25, wheel - .08)][::-1], half, half + .06, 'beam', (2.5 - z, 0), s, c + .1, c * .7)
            else: m.quad([(s * half, .08, z - s * -l), (s * half, .08, z + s * -l), (s * half, wheel + .3, z + s * -l), (s * half, wheel + .3, z - s * -l)], 'bogie', [(-1.6, .12), (1.6, .12), (1.6, .85), (-1.6, .85)], (s, 0, 0), (c * .6, c * .6, c, c))
        if near: [m.box(-.6, .6, wheel - .05, wheel + .05, z + a * base - .05, z + a * base + .05, 'dark', c=.35) for a in (-1, 1)]; m.box(-half + .1, half - .1, wheel, wheel + .16, z - .2, z + .2, 'dark', c=.4)
def buffer(m, z, e, y=.72, r=.17):
    """the one buffer in the middle that small railways have, with its chains"""
    m.box(-.09, .09, y - .09, y + .09, *sorted((z, z + e * .2)), 'dark', c=.7); E = Face.end(m, 'wheel', z + e * .22, e > 0); E.pane(E.round_(0, y, r), 0, map=lambda u, v: (u / r * .3, (v - y) / r * .3)); E.ring(E.round_(0, y, r), .03, .02, 'iron', -.04)
    for s in (-1, 1): pipe(m, [(s * .3, y, z), (s * .32, y - .2, z + e * .12), (s * .3, y - .3, z + e * .1), (s * .28, y - .05, z)], .014)
def steps(m, x, z, y=(.36, .62), w=.5):
    """steps under a door, on both sides"""
    for s in (-1, 1): [m.box(*sorted((s * (x - .16), s * (x + .04))), h, h + .03, z - w / 2, z + w / 2, 'iron', c=.8) for h in y]; [m.box(*sorted((s * (x - .02), s * x)), y[0], .85, z + e * w / 2 - .02, z + e * w / 2 + .02, 'iron', c=.7) for e in (-1, 1)]

# ---- Schynige Platte: a box on wheels from 1914 behind two open coaches
def spb_loco():
    L = 5.72; m = L / 2; RED = 0x93302a; B = Body(L, [(1.06, .74), (1.09, .8), (1.09, 1.4), (1.09, 2.1), (1.09, 2.9)], [(1.13, 2.93), (1.05, 3.0), (.8, 3.08), (.45, 3.14), (0, 3.16)], .035, .03)
    c = Car('spb_loco', B, [(1.05, .84, 2.72, .32, (.2, 1.72, 2.45), .03, 1)], [(4.95, 1.95, 2.45, .2, .05, None), (2.35, 2.05, 2.45, .2, .2, None), (3.7, 2.05, 2.45, .2, .2, None)], k=1.6, side=(RED, .3, .05), roof=(0x4b4d4e, .7, .3), front=(RED, .3, .05), back=(RED, .3, .05), dirt=1.1, pad=.05); a, f, r = c.a, c.f, c.r
    c.fit(frame=0x7f2923, col=RED, rough=.32, metal=.05, rim=0xb9b7ae, gap=False); [a.seam((x, .78), (x, 2.9)) for x in (1.6, 3.0, 4.35, 5.35)]; a.rivets(.06, L - .06, 2.82, .11); [a.rivets(x + .035, x + .036, y, 1) for x in (1.6, 3., 4.35, 5.35) for y in np.arange(.9, 2.8, .1)]
    a.grille(2.5, .92, 3.5, 1.22, .05, col=0x2a1512, bar=0x7c2a24); a.grille(3.75, .92, 4.75, 1.22, .05, col=0x2a1512, bar=0x7c2a24); a.put(a.box(1.8, .82, 5.5, .86), 0x4e1a16, .5, .1, .01); r.beads(0, B.arc[-1], .32, .012); [a.seam((x, .8), (x, 1.5), w=.02, d=.01) for x in (4.7, 5.2)]
    WIN = [(-.99, -.45), (-.36, .36), (.45, .99)]
    for q in (f, c.b):
        for k, (x0, x1) in enumerate(WIN): q.put(q.box(x0 - .03, 1.99, x1 + .03, 2.65, .06), 0x7f2923, .4, .05, .012); q.glass(q.box(x0 + .02, 2.04, x1 - .02, 2.6, .1 if k != 1 else .03), light=.45)
        q.seam((-.4, .8), (-.4, 2.8)); q.seam((.4, .8), (.4, 2.8)); q.rivets(-1., 1., 1.32, .1); q.rivets(-1., 1., 2.8, .1); [lamp(q, x, y, .1) for x, y in ((-.7, 1.12), (.7, 1.12), (0, 1.8))]; q.put(q.box(-1.06, .74, 1.06, .84), 0x2a2522, .7, .3, .02)
    M = c.build([], rim='bright'); n = M[0]
    for e in (False, True):
        E = Face.end(n, 'spb_loco back' if e else 'spb_loco front', m if e else -m, e); [E.window((x0 + x1) / 2, 2.04, 2.6, (x1 - x0) / 2 - .02, .06, .035, art='red') for x0, x1 in WIN]; [(E.ring(E.round_(x, y, .15, 18), .035, .16, 'blackish', .1), E.pane(E.round_(x, y, .12, 18), .11)) for x, y in ((-.7, 1.12), (.7, 1.12), (0, 1.8))]; [E.tube([(s * 1.02, 1.0, 0), (s * 1.02, 1.0, .06), (s * 1.02, 2.0, .06), (s * 1.02, 2.0, 0)], .013) for s in (-1, 1)]; buffer(n, m if e else -m, 1 if e else -1, .62)
    for k, q in enumerate(M[:2]):
        trucks(q, [0.], .66, .46, 1.35, near=k == 0, c=.75); pantograph(q, .2, 3.16, k == 0, .5); q.box(-.9, .9, .3, .74, -m + .5, m - .5, 'box', faces='LRFBU', c=.6, low=.4)
    cog(n, -.5); cog(n, .5); steps(n, 1.1, -m + 1.05); [n.box(-.25, .25, 3.14, 3.3, z - .2, z + .2, 'hatch', c=.9) for z in (-1.9, 2.1)]; pipe(n, [(-.6, 3.2, -2.4), (-.6, 3.2, 2.4)], .02, 'red'); HEAD = [(x, y, -m - .14) for x, y in ((-.7, 1.12), (.7, 1.12), (0, 1.8))]; return c.forms(HEAD, HEAD[:2], .11)

def rows(a, L, y0, y1, n, end=.35, post=.09, col=0xe8cd78, sill=0xe8cd78, open_=True):
    """a small railway's row of tall windows, one pillar between: where they are"""
    w = (L - 2 * end) / n; return [(end + (k + .5) * w, y0, y1, w / 2 - post / 2 - .02, .04, None) for k in range(n)]
def spb():
    L = 9.05; m = L / 2; RED, YEL = 0xc3202a, 0xe9c566; B = Body(L, [(.98, .72), (1.06, .8), (1.09, 1.0), (1.1, 1.62), (1.1, 1.7), (1.09, 2.72)], [(1.13, 2.75), (1.04, 2.84), (.8, 2.93), (.45, 2.99), (0, 3.01)], .05, .04)
    c = Car('spb', B, [], rows(None, L, 1.72, 2.55, 13, .3), k=1.4, side=(RED, .3, .03), roof=(0x767978, .75, .1), front=(RED, .3, .03), back=(RED, .3, .03), dirt=.95, pad=.05); a, f, r = c.a, c.f, c.r
    a.put(a.box(0, 1.66, L, 2.75), YEL, .35, .02); a.put(a.box(0, 1.64, L, 1.675), 0xb9b4a4, .4, .5, .012); c.fit(rim=0xcaa650, gap=False)
    for k in range(6): x = .3 + (k + .5) * (L - .6) / 6; [a.seam((x + e, .82), (x + e, 1.64)) for e in (-.33, .33)]; a.lift(a.box(x + .2, 1.25, x + .28, 1.38, .02), .02); a.put(a.box(x + .2, 1.25, x + .28, 1.38, .02), 0xb9b4a4, .3, .8)
    a.rivets(.05, L - .05, .88, .15); a.put(a.box(0, .72, L, .79), 0x33302c, .7, .3, .01); r.beads(0, B.arc[-1], .5, .01)
    for q in (f, c.b):
        q.put(q.box(-1.2, 1.66, 1.2, 3.1), YEL, .35, .02); q.put(q.box(-1.2, 1.64, 1.2, 1.675), 0xb9b4a4, .4, .5, .012); [(q.put(q.box(x0 - .03, 1.86, x1 + .03, 2.56, .06), 0xcaa650, .4, .05, .012), q.glass(q.box(x0 + .02, 1.91, x1 - .02, 2.5, .08), light=.6)) for x0, x1 in ((-.95, -.42), (-.33, .33), (.42, .95))]; [lamp(q, s * .68, 1.12, .08) for s in (-1, 1)]; lamp(q, 0, 2.78, .08); q.rivets(-1., 1., .86, .12)
    M = c.build([], rim='cream'); n = M[0]
    for e in (False, True): E = Face.end(n, 'spb back' if e else 'spb front', m if e else -m, e); [E.window((x0 + x1) / 2, 1.91, 2.5, (x1 - x0) / 2 - .02, .08, .035, art='cream') for x0, x1 in ((-.95, -.42), (-.33, .33), (.42, .95))]; [E.lamp(x, y, .08, .05) for x, y in ((-.68, 1.12), (.68, 1.12), (0, 2.78))]; buffer(n, m if e else -m, 1 if e else -1, .58)
    for s in (-1, 1): F = Face.side(n, 'spb side', B, s); [F.tube([(x + .33 + e, 1.0, 0), (x + .33 + e, 1.0, .05), (x + .33 + e, 1.5, .05), (x + .33 + e, 1.5, 0)], .011) for x in (.3 + (k + .5) * (L - .6) / 6 for k in range(6)) for e in (.06,)]
    for k, q in enumerate(M[:2]): [q.box(*sorted((s * 1.06, s * 1.24)), .5, .54, -m + .3, m - .3, 'walk', c=.85) for s in (-1, 1)]; trucks(q, [-2.9, 2.9], .62, .33, .62, near=k == 0); q.box(-.8, .8, .5, .74, -m + .2, m - .2, 'dark', faces='LRFBU', c=.5)
    [n.box(*sorted((s * 1.0, s * 1.22)), .54, .7, z - .02, z + .02, 'iron', c=.6) for s in (-1, 1) for z in np.linspace(-m + .4, m - .4, 7)]; cog(n, -2.9); return c.forms([(s * .68, 1.12, -m - .06) for s in (-1, 1)] + [(0, 2.78, -m - .06)], [(s * .68, 1.12, -m - .06) for s in (-1, 1)], .08)

# ---- the Grand Canyon's: a steam locomotive of 1923 with its tender, and heavyweight coaches behind it
def barrel(m, z0, z1, y, r0, r1, art, u0=0., n=20, c=1., x=0., cut=1., caps=''):
    """a round body lying along z, r0 round at z0 and r1 at z1; its Art: along it, and round it from its lowest line; cut: how much of the way round (from the top)"""
    a_ = Art_of(art); K = min(1., (a_.y1 - a_.y0) * .98 / (2 * np.pi * max(r0, r1))); U = lambda u: min(max(u, a_.x0), a_.x1)   # (never past its Art's edge)
    T = np.linspace(-np.pi * cut, np.pi * cut, n + 1); L = lambda t: c * (.55 + .45 * min(1, max(0, (np.cos(t) + 1) * .8)))
    m.grid([[m.v((x + r * np.sin(t), y + r * np.cos(t), z), (np.sin(t), np.cos(t), (r0 - r1) / max(.01, z1 - z0) * -1), art, U(u0 + z - z0), a_.y0 + (t + np.pi) * max(r0, r1) * K, L(t)) for t in T] for z, r in ((z0, r0), (z1, r1))])
    for k, z, r in (('f', z0, r0), ('b', z1, r1)):
        if k in caps: disc(m, x, y, z, r, 'black', -1 if k == 'f' else 1, n, c)
def disc(m, x, y, z, r, art, e, n=20, c=1., R=None):
    """a round face across z, looking forward (e -1) or back"""
    R = R or .4; k = m.v((x, y, z), (0, 0, e), art, 0 if R != .4 else .5, 0 if R != .4 else .5, c); T = np.linspace(0, 2 * np.pi, n + 1); q = 0 if R != .4 else .5; o = [m.v((x + r * np.cos(t), y + r * np.sin(t), z), (0, 0, e), art, q + e * R * np.cos(t), q + R * np.sin(t), c) for t in T]; [m.tri(k, o[i], o[i + 1]) for i in range(n)]
def turned(m, x, z, prof, art, n=16, c=1.):
    """a body turned about an upright line: prof: (r, y) from below"""
    H = min(1., Art_of(art).y1); P = [(r, y) for r, y in prof]; N = [unit((P[min(i + 1, len(P) - 1)][1] - P[max(0, i - 1)][1], P[max(0, i - 1)][0] - P[min(i + 1, len(P) - 1)][0], 0)) for i in range(len(P))]; T = np.linspace(0, 2 * np.pi, n + 1)
    m.grid([[m.v((x + r * np.cos(t), y, z + r * np.sin(t)), (q[0] * np.cos(t), q[1], q[0] * np.sin(t)), art, (t * .3) % 1.9, H * (.1 + .8 * i / len(P)), c) for t in T] for i, ((r, y), q) in enumerate(zip(P, N))])
def rod(m, a, b, s, x, h=.1, w=.05, art='rods', c=1.):
    """a flat rod between two places (z, y) on side s, x m out"""
    d = unit((0, b[1] - a[1], b[0] - a[0])); n = np.array([0, d[2], -d[1]]) * h / 2; L = np.hypot(b[0] - a[0], b[1] - a[1]); f = lambda q, e, X: (s * X, q[1] + e * n[1], q[0] + e * n[2])
    m.quad([f(a, -1, x + w), f(b, -1, x + w), f(b, 1, x + w), f(a, 1, x + w)], art, [(0, 0), (min(L, 3), 0), (min(L, 3), .1), (0, .1)], (s, 0, 0), c)
    for e in (-1, 1): m.quad([f(a, e, x), f(b, e, x), f(b, e, x + w), f(a, e, x + w)], art, [(0, .02), (min(L, 3), .02), (min(L, 3), .06), (0, .06)], tuple(np.array(n) * e / (h / 2)), c * .8)
def steam():
    BL = 0x1c1d20; Art('rods', 0, 0, 3, .1, 0x9a9b9c, .3, .85, 1.1);
    a = Art('boiler', 0, 0, 11, 6.6, 0x303135, .34, .25, .8, .55); [a.put(a.box(x, 0, x + .07, 6.6), 0x3c3d42, .35, .4, .012) for x in (.05, 1.25, 2.4, 3.55, 4.7, 5.85, 7., 8.2, 9.4)]; [a.rivets(0, 11, y, .12, .012, .005) for y in (2.9, 3.7)]
    a = Art('smokebox', 0, 0, 2.6, 6.2, 0x47484d, .62, .35, 1., .7); [a.put(a._m(lambda D: [D.ellipse([p[0] - 3, p[1] - 3, p[0] + 3, p[1] + 3], fill=255) for p in (a.px(x, y) for y in np.arange(.05, 6.2, .13))]), 0x505156, .5, .5, .01) for x in (.06, 2.45)]
    f = Art('smokebox front', -1, -1, 1, 1, 0x55565b, .55, .4, .9, 2.); f.put(f.disc(0, 0, .985), 0x4d4e54, .55, .4, .02); f.put(f.disc(0, 0, .80), 0x595a60, .5, .4, -.004); f.put(f.disc(0, 0, .66), 0x515258, .5, .4, .03); f.put(f.disc(0, 0, .5), 0x57585e, .5, .4, .045)
    for t in np.linspace(0, 2 * np.pi, 24, endpoint=False): f.put(f.disc(.9 * np.cos(t), .9 * np.sin(t), .028), 0x5a5b60, .4, .6, .05)
    for t in np.linspace(.13, 2 * np.pi + .13, 16, endpoint=False): f.put(f.line(.05, (.62 * np.cos(t), .62 * np.sin(t)), (.78 * np.cos(t), .78 * np.sin(t))), 0x4c4d52, .45, .6, .06); f.put(f.disc(.73 * np.cos(t), .73 * np.sin(t), .032), 0x66676b, .4, .7, .075)
    w = Art('driver', -.85, -.85, .85, .85, 0x1a1b1d, .5, .3, 1.1, 1.2); w.put(w.disc(0, 0, .845), 0xb8b6ae, .35, .7, .03); w.put(w.disc(0, 0, .77), 0xe9e7df, .5, .05, .032); w.put(w.disc(0, 0, .74), 0x202124, .5, .3, .03); w.put(w.disc(0, 0, .66), 0x060607, .9, 0, -.08)
    for t in np.linspace(0, 2 * np.pi, 14, endpoint=False): w.put(w.line(.075, (0, 0), (.7 * np.cos(t), .7 * np.sin(t))), 0x3a3b3f, .5, .3, .02)
    w.put(w.poly((-.72, -.12), (.72, -.12), (.56, -.45), (.3, -.62), (-.3, -.62), (-.56, -.45)), 0x232427, .5, .3, .03); w.put(w.disc(0, 0, .2), 0x2b2c30, .45, .4, .05); w.put(w.disc(0, .33, .1), 0x8d8c88, .3, .8, .08)
    C = Art('steam cab', -1.25, 0, 1.25, 2.75, 0x292a2d, .35, .2, .9, 1.4); C.put(C.box(-1.0, 1.25, -.12, 2.15, .04), 0x0c0d0e, .5, .1, -.02); C.put(C.box(.02, 1.25, .95, 2.15, .04), 0x0c0d0e, .5, .1, -.02); C.glass(C.box(-.95, 1.3, -.17, 2.1, .03), light=.5); C.glass(C.box(.07, 1.3, .9, 2.1, .03), light=.35)
    for x0, y0, x1, y1 in ((-1.12, .12, 1.12, 1.08),): G = 0xc49a3c; [C.put(C.line(.022, *p), G, .35, .4, .003) for p in (((x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)),)]
    C.rivets(-1.2, 1.2, 2.3, .1); C.rivets(-1.2, 1.2, .05, .1); [C.rivets(x, x + .01, y, 1) for x in (-1.21, 1.21) for y in np.arange(.1, 2.7, .1)]
    t = Art('tender', 0, 0, 9.7, 2.25, 0x1a1e2b, .32, .2, 1.1, 1.); [t.put(t.line(.022, (.14, .14), (9.56, .14), (9.56, 2.08), (.14, 2.08), (.14, .14)), 0xc49a3c, .35, .4, .003)]; t.put(t.text(4.85, 1.12, .42, 'C A N Y O N', True), 0xd8c078, .4, .2, .003); [t.rivets(.05, 9.65, y, .1) for y in (.05, 2.19)]; [t.rivets(x, x + .01, y, 1) for x in (1.95, 3.9, 5.85, 7.8) for y in np.arange(.2, 2.05, .1)]
    e = Art('tender end', -1.5, 0, 1.5, 2.25, 0x1a1e2b, .4, .2, 1.2, 1.); e.rivets(-1.45, 1.45, 2.19, .1); e.rivets(-1.45, 1.45, .05, .1); q = Art('red roof', 0, 0, 2.6, 4, 0x8e2430, .5, .1, 1., 1.); [q.seam((x, 0), (x, 4)) for x in (.65, 1.3, 1.95)]
    near, mid, far = Mesh(), Mesh(), Mesh(); Y = 2.78
    for d, m in zip((2, 1, 0), (near, mid, far)):
        n = (28, 12, 8)[d == 1 or (2 if d == 0 else 0)] if False else {2: 28, 1: 12, 0: 8}[d]
        barrel(m, -11.25, -8.95, Y, .98, .98, 'smokebox', 0, n); disc(m, 0, Y, -11.25, .98, 'smokebox front', -1, n, 1., .98); barrel(m, -8.95, -5.2, Y, .92, .97, 'boiler', .1, n); barrel(m, -5.2, -3.4, Y, .97, 1.08, 'boiler', 4, n); barrel(m, -3.4, -.7, Y, 1.08, 1.08, 'boiler', 6, n, cut=.62)
        for s in (-1, 1): m.quad([(s * 1.0, 2.4, -.7), (s * 1.0, 2.4, -3.4), (s * .95, 1.35, -3.3), (s * .95, 1.35, -.7)], 'black', [(0, 1), (2, 1), (2, 0), (0, 0)], (s, 0, 0), (.9, .9, .5, .5))
        # its cab, and the roof over it
        for s in (-1, 1): m.quad([(s * 1.48, 1.55, -.75 if s > 0 else 1.55), (s * 1.48, 1.55, 1.55 if s > 0 else -.75), (s * 1.48, 4.05, 1.55 if s > 0 else -.75), (s * 1.48, 4.05, -.75 if s > 0 else 1.55)], 'steam cab', [(-1.25, 0), (1.25, 0), (1.25, 2.75), (-1.25, 2.75)] if s < 0 else [(1.25, 0), (-1.25, 0), (-1.25, 2.75), (1.25, 2.75)], (s, 0, 0), (.8, .8, 1, 1))
        m.box(-1.48, 1.48, 1.55, 4.05, -.75, -.7, 'black', faces='FB', c=.8); R = np.linspace(-1, 1, 9 if d == 2 else 5); m.grid([[m.v((x * 1.6, 4.0 + .42 * (1 - x * x), z), unit((x * .5, 1, 0)), 'red roof', z + 1., 2 + x * 1.8, 1.) for z in (-.95, 1.9)] for x in R]); m.grid([[m.v((x * 1.6, 3.99 + .42 * (1 - x * x), z), unit((-x * .5, -1, 0)), 'black', 1, .5, .3) for z in (-.95, 1.9)] for x in R]); [m.quad([(R[i] * 1.6, 4.0 + .42 * (1 - R[i] ** 2), z), (R[i + 1] * 1.6, 4.0 + .42 * (1 - R[i + 1] ** 2), z), (R[i + 1] * 1.48, 3.7, z), (R[i] * 1.48, 3.7, z)], 'black', [(0, 0), (.2, 0), (.2, .3), (0, .3)], (0, 0, e), .7) for z, e in ((-.75, -1),) for i in range(len(R) - 1)]
        # its tender
        for s in (-1, 1): z0, z1 = (2.5, 12.2) if s > 0 else (12.2, 2.5); m.quad([(s * 1.5, 1.12, z0), (s * 1.5, 1.12, z1), (s * 1.5, 3.37, z1), (s * 1.5, 3.37, z0)][::1], 'tender', [(9.7, 0), (0, 0), (0, 2.25), (9.7, 2.25)] if s > 0 else [(9.7, 0), (0, 0), (0, 2.25), (9.7, 2.25)], (s, 0, 0), (.75, .75, 1, 1))
        for z, e in ((2.5, -1), (12.2, 1)): m.quad([(-1.5, 1.12, z), (1.5, 1.12, z), (1.5, 3.37, z), (-1.5, 3.37, z)], 'tender end', [(-1.5, 0), (1.5, 0), (1.5, 2.25), (-1.5, 2.25)], (0, 0, e), (.7, .7, 1, 1))
        m.box(-1.5, 1.5, 3.1, 3.12, 2.5, 12.2, 'black', faces='T', c=.5); m.box(-1.35, 1.35, .85, 1.12, 2.3, 12.35, 'black', c=.5)
        turned(m, 0, -10.2, [(.42, 3.55), (.34, 3.75), (.31, 4.45), (.36, 4.62), (.36, 4.68), (.29, 4.68), (.27, 4.4)], 'smokebox', {2: 20, 1: 8, 0: 5}[d]); D = lambda z, r, h: turned(m, 0, z, [(r + .1, Y + .82), (r, Y + 1.), (r, Y + h - .14), (r * .86, Y + h - .03), (r * .5, Y + h + .01), (0, Y + h + .02)], 'black', {2: 20, 1: 8, 0: 5}[d]); D(-7.75, .5, 1.62); D(-5.7, .42, 1.5)
        m.box(-.55, .55, .75, 1.75, -11.2, -.6, 'black', faces='LRFU', c=.4)
        for s in (-1, 1):
            m.box(*sorted((s * .95, s * 1.45)), 1.92, 1.97, -9.0, -.75, 'walk', c=.85)
            for z in (-8.2, -6.5, -4.8, -3.1): (m.wheel(s * .76, .81, z, .81, .14, 'driver', s, 26, .85) if d == 2 else m.wheel(s * .76, .81, z, .81, .14, 'driver', s, 10, .8) if d else None)
            if d == 0: m.quad([(s * .85, .05, -9), (s * .85, .05, -2.3), (s * .85, 1.6, -2.3), (s * .85, 1.6, -9)], 'black', [(0, 0), (2, 0), (2, 1), (0, 1)], (s, 0, 0), .35)
            barrel(m, -10.35, -8.95, 1.0, .42, .42, 'black', 0, {2: 18, 1: 8, 0: 5}[d], .9, s * 1.12, caps='fb'); barrel(m, -10.45, -8.85, 1.62, .25, .25, 'black', 0, {2: 14, 1: 6, 0: 4}[d], .9, s * 1.18, caps='fb')
        for z in (-11.0, -1.35): [(m.wheel(s * .76, .42 if z < -5 else .52, z, .42 if z < -5 else .52, .13, 'wheel', s, 18 if d == 2 else 8, .8)) for s in (-1, 1)] if d else None
        if d: [bogies(m, [z], 1.32, .43, .85, near=d == 2, c=.7) for z in (4.7, 10.2)]
        else: m.box(-1.25, 1.25, .2, .85, 3, 11.8, 'black', faces='LR', c=.4)
        # its front: the beam, the pilot's bars
        m.box(-1.45, 1.45, .85, 1.18, -11.95, -11.7, 'black', c=.9); m.box(-1.4, 1.4, 1.18, 1.22, -11.95, -10.6, 'walk', c=.9)
        if d < 2: m.quad([(-1.1, .85, -11.9), (1.1, .85, -11.9), (1.2, .12, -12.35), (-1.2, .12, -12.35)], 'black', [(0, 1), (2, 1), (2, 0), (0, 0)], (0, .3, -1), .6)
    n = near
    for k in range(13): x = (k - 6) * .19; pipe(n, [(x * .92, .86, -11.95), (x * .98, .5, -12.12), (x, .13, -12.42)], .03, 'soot', 5, .9)
    n.box(-1.22, 1.22, .08, .16, -12.48, -12.36, 'soot', c=.9); [n.box(*sorted((s * 1.22, s * 1.5)), .55, 1.0, -12.0, -11.75, 'white', c=.95) for s in (-1, 1)]; n.box(-.16, .16, .72, .98, -12.5, -11.95, 'coupler', c=.8)
    E = Face.end(n, 'smokebox front', -11.25); E.ring(E.round_(0, Y, .985, 28), .1, .035, 'soot'); turned_ = Face.end(n, 'tail', -11.72); barrel(n, -11.72, -11.25, Y + .02, .24, .2, 'soot', 0, 18, 1.); turned_.ring(turned_.round_(0, Y + .02, .25, 20), .04, .03, 'bright', -.02); L = Face.end(n, 'glass lamp', -11.70); L.pane(L.round_(0, Y + .02, .215, 20), 0, art='smokebox front', map=lambda u, v: (u, v - Y), c=1.) if False else turned_.pane(turned_.round_(0, Y + .02, .215, 20), .004, art='white', map=lambda u, v: (.5 + u, .05), c=.95)
    P = Face.end(n, 'black', -11.5); P.bar(-.34, Y - .55, .34, Y - .33, .03, 'red'); P.number(0, Y - .44, .16, 4, .035, None); [n.box(x - .03, x + .03, Y - .4, Y - .3, -11.5, -11.25, 'soot') for x in (-.2, .2)]
    for s in (-1, 1):
        F = Face(n, 'black', lambda u, v, o, s=s: (s * (.98 + o), v, u), lambda u, v, s=s: ((0, 0, 1), (0, 1, 0), (s, 0, 0)))
        for z0, z1 in ((-8.2, -6.5), (-6.5, -4.8), (-4.8, -3.1)): rod(n, (z0, .55), (z1, .55), s, .99, .13, .05)
        rod(n, (-9.1, 1.0), (-7.95, 1.0), s, 1.08, .07, .06); n.box(*sorted((s * 1.0, s * 1.22)), .84, 1.16, -8.05, -7.72, 'iron', c=.9); rod(n, (-7.9, 1.0), (-4.8, .55), s, 1.06, .15, .06); [n.box(*sorted((s * 1.02, s * 1.2)), y, y + .06, -9., -6.7, 'rods', c=.8) for y in (.78, 1.2)]; rod(n, (-4.8, .55), (-5.6, 1.35), s, 1.12, .07, .04); rod(n, (-5.6, 1.35), (-8.9, 1.62), s, 1.12, .07, .04); n.box(*sorted((s * 1.05, s * 1.2)), 1.1, 1.7, -5.7, -5.5, 'iron', c=.7)
        for k in range(8): n.box(*sorted((s * 1.28, s * 1.42)), 2.05 + k * .06, 2.085 + k * .06, -8.6, -6.3, 'rods', c=.75)
        pipe(n, [(s * .99, 3.25, -11.1), (s * 1.01, 3.25, -8.9), (s * 1.06, 3.3, -5.), (s * 1.17, 3.35, -3.3), (s * 1.17, 3.35, -.8)], .02, 'bright', 6); pipe(n, [(s * .8, 1.2, -11.75), (s * .8, 1.75, -11.2), (s * 1.2, 1.97, -9.6)], .03, 'soot'); [n.box(*sorted((s * 1.0, s * 1.4)), y, y + .035, z - .13, z + .13, 'white', c=.9) for y, z in ((1.42, -11.0), (1.62, -10.75), (1.82, -10.5))]
        pipe(n, [(s * 1.42, 1.2, -11.0), (s * 1.42, 2.1, -10.45), (s * 1.42, 2.1, -9.)], .02, 'white'); pipe(n, [(s * 1.35, 1.2, -11.8), (s * 1.35, 1.95, -11.8), (s * .3, 1.95, -11.8)] if False else [(s * 1.35, 1.2, -11.85), (s * 1.35, 1.6, -11.85), (0, 1.6, -11.85)], .018, 'soot'); n.box(*sorted((s * 1.0, s * 1.3)), 1.45, 1.9, -4.4, -2.4, 'black', c=.7)
        G = Face(n, 'steam cab', lambda u, v, o, s=s: (s * (1.48 + o), 1.55 + v * 2.5 / 2.75, .4 + (u if s < 0 else -u) * -.92 * (-1 if s < 0 else -1)), lambda u, v, s=s: ((0, 0, 1), (0, 1, 0), (s, 0, 0))); n.box(*sorted((s * 1.48, s * 1.62)), 2.62, 2.67, -.6, 1.3, 'red', c=.9); pipe(n, [(s * 1.52, 1.3, 1.62), (s * 1.52, 3.4, 1.62)], .02, 'bright'); pipe(n, [(s * 1.52, 1.4, 2.42), (s * 1.52, 3.3, 2.42)], .02, 'bright'); [n.box(*sorted((s * 1.2, s * 1.52)), y, y + .03, 1.65, 2.25, 'iron', c=.7) for y in (.55, .9, 1.25)]
        [pipe(n, [(s * .55, Y + .82, z), (s * .95, Y + .42, z - .1), (s * 1.02, Y - .2, z - .1), (s * 1.02, 2.0, z)], .025, 'soot') for z in (-7.5, -5.4, -4.2)]
    turned(n, 0, -11.0, [(.03, 4.12), (.05, 4.1), (.12, 4.05), (.14, 3.92), (.2, 3.8), (.21, 3.78)], 'brass', 16); pipe(n, [(-.26, 3.68, -11.), (-.26, 4.05, -11.), (0, 4.15, -11.), (.26, 4.05, -11.), (.26, 3.68, -11.)], .025, 'soot'); turned(n, 0, -4.4, [(.1, Y + 1.), (.1, Y + 1.25), (.07, Y + 1.5), (0, Y + 1.52)], 'brass', 10); turned(n, .3, -4.2, [(.05, Y + 1.), (.05, Y + 1.5), (0, Y + 1.52)], 'brass', 8)
    n.box(-1.2, 1.2, 3.12, 3.55, 2.6, 4.6, 'black', c=.8); [n.box(x - .4, x + .4, 3.12, 3.3, 9.2, 10., 'hatch', c=.8) for x in (0,)]; [pipe(n, [(s * 1.45, 3.37, 5), (s * 1.45, 3.62, 5), (s * 1.45, 3.62, 12.1), (s * 1.45, 3.37, 12.1)], .018, 'soot') for s in (-1, 1)]; n.box(-.3, .3, .72, .95, 12.35, 12.6, 'coupler', c=.8); Q = Face.end(n, 'tender end', 12.2, True); ladder(Q, 1.1, .8, 3.3, .4, 'soot'); Q.lamp(0, 3.0, .1, .12)
    n.box(-.3, .3, 1.0, 1.1, 1.5, 2.6, 'walk', c=.6)
    return dict(near=near, mid=mid, far=far, head=lamps_at([(0, Y + .02, -11.78)], r=.24), tail=lamps_at([(0, 3.0, 12.36)], True, .1))

def pullman():
    L = 25.6; m = L / 2; G = 0x2b3d31; B = Body(L, [(1.44, 1.0), (1.48, 1.08), (1.5, 1.3), (1.5, 2.1), (1.5, 2.95), (1.48, 3.12)], [(1.54, 3.16), (1.4, 3.42), (1.12, 3.68), (.82, 3.82), (.74, 3.86), (.72, 4.12), (.45, 4.24), (0, 4.3)], .04, .05); W = [(2.35 + .52 + (k // 2) * 1.88 + (k % 2) * .72, 1.98, 2.72, .27, .02, None) for k in range(22)]
    c = Car('pullman', B, [(x, 1.24, 3.02, .37, (.23, 2.0, 2.8), .04, 1) for x in (.85, L - .85)], [w for w in W if w[0] < L - 2.2], k=.95, side=(G, .4, .03), roof=(0x3b3c3b, .75, .1), front=(G, .45, .03), back=(G, .45, .03), dirt=1.05, pad=.05); a, f, r = c.a, c.f, c.r
    c.fit(frame=0x24332a, col=G, rough=.42, metal=.03, rim=0x24332a, gap=False); GOLD = 0xb99a4a; [a.put(a.box(1.5, y, L - 1.5, y + .018), GOLD, .4, .3, .002) for y in (1.36, 1.84, 2.86)]; a.lift(a.box(0, 1.86, L, 1.96), .02); [a.rivets(.05, L - .05, y, .09, .008, .004) for y in (1.88, 1.94, 1.12, 3.05)]; [a.seam((x, 1.05), (x, 1.86)) for x in np.arange(1.5, L - 1, 1.88)]; a.put(a.box(0, 2.9, L, 3.12), 0x263629, .45, .03)
    r.put(r.box(0, .95, L, 1.2), 0x202522, .5, .1); [r.glass(r.box(x, .99, x + .5, 1.13, .02), light=.35) for x in np.arange(1., L - 1.2, .72)]; [r.seam((x, 0), (x, 3)) for x in np.arange(.9, L, 1.88)]
    for q in (f, c.b): q.put(q.box(-.5, 1.1, .5, 3.25, .05), 0x1d211e, .8, .05, .05); q.put(q.box(-.4, 1.15, .4, 3.1, .04), 0x3d5145, .45, .05, -.02); q.glass(q.box(-.24, 2.0, .24, 2.85, .04), light=.5); q.rivets(-1.4, 1.4, 3.2, .1); [lamp(q, s * 1.15, 3.0, .07, 0x7c1512) for s in (-1, 1)]; q.put(q.box(-1.5, 1.0, 1.5, 1.14), 0x222522, .7, .1, .03)
    M = c.build([(m, 1.6, .15)], rim='soot'); n = M[0]
    for e in (False, True): E = Face.end(n, 'pullman back' if e else 'pullman front', m if e else -m, e); E.ring(E.rounded(-.52, 1.08, .52, 3.27, .06), .13, .2, 'soot', 0.); [E.tube([(s * 1.36, 1.2, 0), (s * 1.36, 1.2, .06), (s * 1.36, 2.6, .06), (s * 1.36, 2.6, 0)], .014, 'soot') for s in (-1, 1)]; [E.lamp(s * 1.15, 3.0, .07) for s in (-1, 1)]
    c.below(9.2, [(-6.6, -3.4), (-1.6, 1.2), (2.6, 6.4)], 1.3, .42, .95, seed=31, base=1.3, box='black', third='soot'); c.ends(half=1.3); steps(n, 1.42, -m + .85, (.42, .7), .72); steps(n, 1.42, m - .85, (.42, .7), .72); [n.box(x - .2, x + .2, 3.8, 3.98, z - .15, z + .15, 'soot', c=.8) for z in np.arange(-10, 11, 2.5) for x in (-1.02, 1.02)]
    return c.forms([(s * 1.15, 3.0, -m - .035) for s in (-1, 1)], [(s * 1.15, 3.0, -m - .035) for s in (-1, 1)], .08)

# ---- the main lines' electric trains: made of a nose, a glazed side and what stands on the roof
def nosed(m, long_, plan, lean, y0, y1, taper=.12, wide=1.4, both=False, chin=0.):
    """how a nose is bent (Mesh.warp) over its last long_ m: plan: how far its corners lie behind its middle; lean: how far its top does, from y0 up to y1; chin: how far its lowest edge tucks in"""
    def d(x, y, z):
        if z > 0 and not both: return x, y, z
        n = np.clip(1 - (m - abs(z)) / long_, 0, 1); return x * (1 - taper * n * n * min(1, max(.35, (y - .6) / 1.6))), y, z - np.sign(z) * n * (plan * (abs(x) / wide) ** 2.2 + lean * np.clip((y - y0) / (y1 - y0), 0, 1.05) ** 1.12 + chin * np.clip((.75 - y) / .4, 0, 1))
    return d
def on_nose(m, art, B, s, d):
    """the Face of a side whose nose is bent already: what is fitted there stands where the picture has it"""
    F = Face.side(m, art, B, s); flat = F.at
    def at(u, v, out):
        z = zt = -(B.L / 2 - u)
        for _ in range(12): z += zt - d(flat(u, v, 0)[0], v, z)[2]
        x, y, _ = d(flat(u, v, 0)[0], v, z); return x + s * out, y, zt - out * .15
    F.at = at; return F
def bellows(c, wide, y0, y1, back=True, front=False):
    """what joins two cars that people walk between: its folds, standing in from their sides"""
    for m, k in ((c.M[0], 6), (c.M[1], 1)):
        for on, e in ((back, 1), (front, -1)):
            if on: [m.box(-wide + (i % 2) * .05, wide - (i % 2) * .05, y0, y1 - (i % 2) * .05, *sorted((e * (c.L / 2 - .02 + i * .3 / k), e * (c.L / 2 - .02 + (i + 1) * .3 / k))), 'gap', faces='LRTFB', c=.7) for i in range(k)]
def skirts(a, L, y0, at, half, up):
    """where a skirt leaves the wheels free: dark in the picture, cut out near"""
    o = [(x - half, x + half, up) for x in at]; [a.put(a.box(x0, y0, x1, up), 0x101112, .95, 0, -.02) for x0, x1, _ in o]; return o

LIME, SILVER = 0xb4dc1e, 0xb9bcbe
def bls_body(L): return Body(L, [(1.28, .34), (1.37, .5), (1.41, .85), (1.41, 1.6), (1.41, 2.3), (1.39, 2.8), (1.34, 3.1)], [(1.27, 3.3), (1.14, 3.52), (.94, 3.7), (.65, 3.8), (.3, 3.84), (0, 3.85)], .05, .05, stations=(.5, 1.2, 2., 3.), levels=(.6, .9, 1.2, 1.45, 1.7, 1.95, 2.2, 2.5, 2.8, 3.05, 3.3, 3.55, 3.7), same=2)
def bls_side(c, band, doors, sm=None):
    """silver, a lime line along the edge of the roof, lime doors, the windows in one dark band"""
    a, r, L = c.a, c.r, c.L; [a.put(a.box(x0, 1.66, x1, 2.72, .05), 0x16181b, .16, .08, .004) for x0, x1 in band]; r.put(r.box(0, .7, L, 9), 0x9b9ea0, .5, .3)
    c.fit(frame=0x9fbf22, col=LIME, rough=.28, metal=.02, rim=0x101214, gap=False); [a.seam((0, y), (L, y), w=.01) for y in (.86,)]; [r.seam((x, 0), (x, 3)) for x in np.arange(2.9, L, 1.9)]; r.rivets(.4, L, .62, .32, .02, .01); r.seam((0, .52), (L, .52))
    for x in doors: a.put(a.box(x - .74, 2.92, x + .74, 2.95), 0x8a8d90, .4, .5, .02); a.put(a.disc(x + .92, 1.5, .05), 0x2c9a4c, .3, 0, .012); a.put(a.box(x - 1.3, .62, x - 1.18, .74), 0xb0302a, .4, 0)
    [a.put(a.box(x - .16, .55, x + .16, .75, .02), 0x8b8e90, .5, .3, -.006) for x in np.arange(6.6, L - 4, 2.3)]
def bls():
    L = 24.7; m = L / 2; B = bls_body(L); c = Car('bls', B, [(8.55, .62, 2.78, .66, (.11, .27, 1.1, 2.6), .08, 2)], [(x, 1.76, 2.62, .56, .07, None) for x in (5.3, 6.72)] + [(10.0 + k * 1.42, 1.76, 2.62, .6, .07, None) for k in range(10)], k=.9, side=(SILVER, .3, .22), roof=(0xb0b3b5, .4, .25), front=(SILVER, .3, .2), back=(0x6d7174, .5, .2), pad=.05, dirt=.7); a, f, r = c.a, c.f, c.r
    # the lime line: from beside its lamp up round the corner of its nose, then along the roof's edge
    SW = [(0, 1.62), (.22, 1.72), (.6, 1.98), (1.05, 2.32), (1.6, 2.68), (2.2, 2.9), (2.9, 2.985), (3.6, 3.0)]; a.put(a.line(.10, *SW, (L + 1, 3.0)), LIME, .28, .02); a.put(a.line(.02, *[(x, y - .06) for x, y in SW], (L + 1, 2.94)), 0xe9ebeb, .3, .1)
    bls_side(c, ((4.6, 7.8), (9.3, 23.6)), (8.55,)); o = skirts(a, L, .34, (4.1, L - 1.35), 1.5, .93); o = [(x0, min(x1, L - .1), y) for x0, x1, y in o]
    P = [(1.02, 2.02), (1.62, 1.96), (2.02, 2.72), (1.72, 2.72)]; a.put(a.poly(*Face.shrunk(P, -.05)), RUBB, .7, 0, .006); a.glass(a.poly(*P), light=.2); window(a, 3.05, 1.98, 2.86, .17, .05, None, 0x101214); a.put(a.box(3.6, .9, 3.75, 1.05, .02), 0x9b9ea0, .4, .4, .01)
    r.put(r.poly((0, .3), (.4, .34), (1.5, .75), (2.0, 1.2), (2.0, 9), (0, 9)), 0x121417, .2, .05, .004)
    K = [(-1.12, 1.95), (-1.02, 1.72), (0, 1.44), (1.02, 1.72), (1.12, 1.95), (1.0, 3.4), (.86, 3.95), (-.86, 3.95), (-1.0, 3.4)]; f.put(f.poly(*K), 0x121417, .15, .05, .006); V = [(-1.0, 1.70), (0, 1.42), (1.0, 1.70), (.74, 1.10), (-.74, 1.10)]; f.put(f.poly(*V), LIME, .28, .02, .004)
    W = [(-.98, 1.98), (-.5, 1.80), (.5, 1.80), (.98, 1.98), (.88, 3.3), (.78, 3.42), (-.78, 3.42), (-.88, 3.3)]; shield(f, None, W, light=.12); f.put(f.box(-.45, 3.2, .45, 3.36, .02), 0x07080a, .3, 0); f.put(f.text(0, 3.28, .1, 'R  BERN'), 0xffa030, .5, 0, None, .9); 
    POD = [(.80, 1.16), (1.12, 1.24), (1.36, 1.72), (1.05, 1.68)]
    for s in (-1, 1):
        f.put(f.poly(*[(s * x, y) for x, y in POD]), 0x101214, .12, .05, .004); [lamp(f, s * (.97 + k * .075), 1.28 + k * .125, .05, (0xe9ead9, 0xe9ead9, 0x7c1512)[k]) for k in range(3)]; [f.put(f.box(min(s * .5, s * .68), 1.36 + k * .06, max(s * .5, s * .68), 1.385 + k * .06), 0x101214, .5, .1) for k in range(3)]
    f.put(f.box(-.66, .5, .66, 1.06, .05), 0x0b0c0d, .9, .1, -.03); f.seam((-1.4, .98), (-.72, .98)); f.seam((.72, .98), (1.4, .98)); f.seam((-1.4, .46), (1.4, .46))
    M = c.build([(4.3, 1.3, .1)], rails=False, floor=.4, rim='soot', open_=o); n = M[0]; E = c.E; shield(None, E, W, ((.55, .72), (.3, .4), (-.25, .03))); [E.ring([(s * x, y) for x, y in POD][::s], .025, .012, 'blackish') for s in (1, -1)]; [E.lamp(s * (.97 + k * .075), 1.28 + k * .125, .05) for s in (-1, 1) for k in range(3)]; E.number(.62, 1.735, .075, 3, plate=None)
    d = nosed(m, 3.2, .62, 1.5, 1.55, 3.85, .16, chin=.12); [q.warp(d, L, ('bls side', 'bls roof')) for q in M]
    for s in (-1, 1): F = on_nose(n, 'bls side', B, s, d); F.ring(F.shrunk(P, -.05), .045, .012, 'rubber'); F.pane(P, .003); F.window(3.05, 1.98, 2.86, .17, .05, art='soot')
    n.box(-.62, .62, .52, 1.04, -m + .22, -m + .3, 'gap', faces='F', c=.5); n.box(-.17, .17, .62, .92, -m - .12, -m + .3, 'coupler', faces='LRFTU', c=.8); [pipe(n, [(s * .3, .95, -m + .2), (s * .33, .75, -m + .02), (s * .3, .6, -m + .2)], .02, 'rubber') for s in (-1, 1)]
    for k, q in enumerate(M[:2]): bogies(q, [-m + 4.1, m - 1.35], 1.18, .4, .95, near=k == 0, c=.75); [q.box(-.8, .8, 3.8, 3.98, *z, 'hatch', faces='LRFBT', c=.95) for z in ((-6.2, -2.6), (1.4, 6.4))]
    bellows(c, 1.1, .8, 3.2); return c.forms([(s * (.97 + k * .075), 1.28 + k * .125, -m - .03) for s in (-1, 1) for k in (0, 1)], [(s * 1.12, 1.53, -m - .03) for s in (-1, 1)], .06, d)
RUBB = 0x1b1c1d
def bls_mid():
    L = 24.7; m = L / 2; B = bls_body(L); B.stations = (); B.levels = None; c = Car('bls_mid', B, [(m, .62, 2.78, .66, (.11, .27, 1.1, 2.6), .08, 2)], [(m + e * (1.75 + k * 1.42), 1.76, 2.62, .6, .07, None) for e in (-1, 1) for k in range(7)], k=.9, side=(SILVER, .3, .22), roof=(0xb0b3b5, .4, .25), front=(0x6d7174, .5, .2), back=(0x6d7174, .5, .2), pad=.05, dirt=.7)
    c.a.put(c.a.line(.10, (-1, 3.0), (L + 1, 3.0)), LIME, .28, .02); c.a.put(c.a.line(.02, (-1, 2.94), (L + 1, 2.94)), 0xe9ebeb, .3, .1); bls_side(c, ((1.2, m - .75), (m + .75, L - 1.2)), (m,)); o = [(max(.1, x0), min(x1, L - .1), y) for x0, x1, y in skirts(c.a, L, .34, (1.35, L - 1.35), 1.5, .93)]
    M = c.build([(3.4, 1.2, .1)], rails=False, floor=.4, rim='soot', open_=o)
    for k, q in enumerate(M[:2]): bogies(q, [-m + 1.35, m - 1.35], 1.18, .4, .95, near=k == 0, c=.75); [q.box(-.8, .8, 3.8, 3.98, *z, 'hatch', faces='LRFBT', c=.95) for z in ((-9.6, -6.), (3.2, 8.4))]; pantograph(q, -.6, 3.84, k == 0, .34)
    [M[0].box(x - .05, x + .05, 3.8, 3.99, z - .05, z + .05, 'red', c=.8) for x in (-.6,) for z in (-3.6, -2.4, 1.4, 2.6)]; pipe(M[0], [(-.6, 4.0, -5.6), (-.6, 4.0, 3.2)], .02, 'red'); bellows(c, 1.1, .8, 3.2, True, True); return dict(near=c.M[0], mid=c.M[1], far=c.M[2])

# ---- the mountain railways' motor coaches: upright, angular, two colours meeting under their windows, their brakes' resistors in a long cage on the roof
def cage(m, z0, z1, half, y, h, near=True, slope=.45):
    """the resistors on a roof, their front end slanting"""
    m.box(-half, half, y, y + h, z0 + slope, z1, 'grid', faces='LRB', c=.95); m.box(-half - .04, half + .04, y + h, y + h + .04, z0 + slope - .1, z1 + .05, 'walk', faces='LRFBT', c=.95); m.quad([(half, y, z0), (-half, y, z0), (-half + .1, y + h, z0 + slope), (half - .1, y + h, z0 + slope)], 'grid', [(.05, .06), (.82, .06), (.82, .56), (.05, .56)], unit((0, slope, -h)), .9)
    for s in (-1, 1): m.tri(*[m.v(p, (s, 0, 0), 'dark', .2, .2, .8) for p in ((s * half, y, z0), (s * half, y, z0 + slope), (s * (half - .05), y + h, z0 + slope))])
def alp(name, L, half, y0, belt, glass, gut, top, up, low, doors, wins, panes, paint=None, faces=None, both=False, wheels=(.42, .9, 1.3, 1.5), roof=0x6f6a66, gear=(), pan=None, lamps=(.74, 1.12), seed=1, k=1.25, dirt=.85, plan=.16, lean=.1, chin=.16, tooth=True, door_col=None, box=False, rnd=.14, topl=True, steps_=True):
    """up, low: its colours over and under belt; glass: its windows' (y0, y1); doors (x, half), wins (x, half); panes: the windscreen's (u0, u1), a third thing in one: the door people get in by; gear: (z0, z1) of cages; pan: its pantographs' (z, which way); both: a driver's end at either end"""
    m = L / 2; B = Body(L, [(half - .06, y0), (half, y0 + .12), (half, belt), (half, (belt + gut) / 2), (half - .03, gut)], [(half - .05, gut + .06), (half * .86, gut + .16), (half * .6, top - .05), (half * .3, top - .01), (0, top)], rnd, rnd * .7, stations=(.35, .9), levels=(y0 + .2, y0 + .45, belt, belt + .5, gut - .1), same=False if both else 2)
    D = [(x, y0 + .1, gut - .2, h, (.09, h - .2, belt + .16, gut - .34), .06, 2) for x, h in doors]; c = Car(name, B, D, [(x, *glass, h, .06, None) for x, h in wins], k=k, side=(up, .32, .03), roof=(roof, .7, .2), front=(up, .32, .03), back=(up if both else low, .4, .05), pad=.04, dirt=dirt, kf=2. if k < 1.4 else 2.2); a, f, r = c.a, c.f, c.r
    a.put(a.box(0, 0, L, belt), low, .34, .03); c.fit(frame=0x54585b, col=door_col or up, rough=.34, metal=.03, rim=0x8f9294, gap=not both); [a.put(a.box(x - h, y0 + .1, x + h, belt), low, .34, .03) for x, h in doors if not door_col]; a.put(a.box(0, 0, L, y0 + .05), 0x2c2d2e, .7, .2, .008); a.rivets(.1, L - .1, gut - .04, .16, .008, .004)
    ends = (f, c.b) if both else (f,)
    for q in ends:
        q.put(q.box(-3, 0, 3, belt), low, .34, .03); q.put(q.box(-3, gut + .03, 3, 9), roof, .6, .1)
        for p in panes:
            if len(p) > 2: q.seam((p[0] - .07, y0 + .1), (p[0] - .07, gut - .04), (p[1] + .07, gut - .04), (p[1] + .07, y0 + .1), w=.018, d=.012)
            q.put(q.box(p[0] - .05, glass[0] - .11, p[1] + .05, glass[1] + .05, .1), RUBB, .7, 0, .004); q.glass(q.box(p[0], glass[0] - .06, p[1], glass[1], .07), light=.2)
        for s in (-1, 1):
            if box: q.put(q.box(s * lamps[0] - .15, lamps[1] - .09, s * lamps[0] + .15, lamps[1] + .09, .02), 0x15171a, .3, .1, .01); lamp(q, s * lamps[0] - .065, lamps[1], .05); lamp(q, s * lamps[0] + .065, lamps[1], .05, 0x7c1512)
            else: lamp(q, s * lamps[0], lamps[1], .085)
        if topl: lamp(q, 0, gut + .1, .06)
        q.put(q.box(-3, 0, 3, y0 + .06), 0x2c2d2e, .7, .2, .01)
    r.put(r.box(0, 0, L, .1), 0x3a3c3d, .6, .2); r.seam((0, .3), (L, .3)); [r.seam((x, 0), (x, 3)) for x in np.arange(1.2, L, 1.5)]
    if paint: paint(a, f, c.b, L, low, up)
    M = c.build([(1.25 if not both else 2.4, y0 + .5, .13)], rails=False, floor=y0 - .1, rim='iron'); n = M[0]; d = nosed(m, .9, plan, lean, belt, top, .04, half, both, chin)
    F = [Face.end(n, name + (' back' if e else ' front'), m if e else -m, e) for e in ((False, True) if both else (False,))]
    for E in F:
        for p in panes: E.window((p[0] + p[1]) / 2, glass[0] - .06, glass[1], (p[1] - p[0]) / 2, .07, .045, art='rubber'); E.tube([((p[0] * .3 + p[1] * .7), glass[1] + .1, .03), (p[0] * .55 + p[1] * .45, glass[0] + .32, .045), (p[0] * .75 + p[1] * .25, glass[0] + .02, .02)], .01, 'rubber') if len(p) < 3 else None
        for p in panes:
            if len(p) > 2: [E.tube([(x, belt - .42, 0), (x, belt - .42, .07), (x, belt + .3, .07), (x, belt + .3, 0)], .013, 'yellow' if box else 'bright') for x in (p[0] - .13, p[1] + .13)]
        for s in (-1, 1):
            if box: E.ring(E.rounded(s * lamps[0] - .16, lamps[1] - .1, s * lamps[0] + .16, lamps[1] + .1, .03), .025, .03, 'blackish'); [E.lamp(s * lamps[0] + e, lamps[1], .05, .025) for e in (-.065, .065)]
            else: E.lamp(s * lamps[0], lamps[1], .085, .06)
        if topl: E.lamp(0, gut + .1, .06, .05)
        E.number(0 if not any(len(p) > 2 and p[0] < 0 < p[1] for p in panes) else .8, lamps[1] + (.0 if not any(len(p) > 2 and p[0] < 0 < p[1] for p in panes) else .3), .13, 3)
    [q.warp(d, L) for q in M]; w, base, at, _ = wheels
    for z_, q in enumerate(M[:2]):
        trucks(q, [-m + at + .6, m - at - .6], half - .42, w, base, near=z_ == 0, c=.75); [cage(q, z0, z1, half * .72, top - .06, .3, z_ == 0) for z0, z1 in gear]; [pantograph(q, z, top - .02, z_ == 0, .5, s) for z, s in pan or ()]
        for e in (-1, 1) if both else (-1,): z = e * (m - .5); [q.quad([(0, y0 - .02, z), (s * (half - .2), y0 - .02, z - e * .12), (s * (half - .1), .16, z - e * .02), (0, .14, z + e * .26)], 'pale', [(0, .5), (1.2, .5), (1.3, .05), (0, .05)], unit((s * .25, .3, e)), (.85, .85, .6, .6)) for s in (-1, 1)]
    R = np.random.default_rng(seed); z = -m + at + 2.2
    while z < m - at - 2.6: l = R.uniform(.7, 1.6); [n.box(*sorted((s * (half - .55), s * (half - R.uniform(.12, .2)))), .36, y0, z, z + l, 'grid' if R.random() < .35 else 'box', c=.75, low=.5) for s in (-1, 1)]; z += l + R.uniform(.15, .5)
    if tooth: cog(n, -m + at + .6); cog(n, m - at - .6)
    if steps_: [steps(n, half - .02, -m + x, (.3, .5) if y0 < .75 else (.38, .6), h * 1.6) for x, h in doors]; [steps(n, half - .02, m - x, (.3, .5) if y0 < .75 else (.38, .6), h * 1.6) for x, h in doors] if both else None
    for e in (-1, 1) if both else (-1,): buffer(n, e * (m - .06), e, y0 - .06 if y0 > .7 else .62, .14); pipe(n, [(.5, y0 + .05, e * m), (.53, y0 - .2, e * (m + .12)), (.45, y0 - .3, e * (m + .05)), (.4, y0 - .1, e * (m - .1))], .02, 'rubber')
    n.box(-.5, .5, gut + .05, gut + .1, -m + .1, -m + .3, 'dark', c=.6) if False else None; [pipe(n, [(s * (half * .82), top + .02, -m + .8), (s * (half * .82), top + .02, m - .4)], .018, 'iron') for s in (-1, 1)] if gear else None
    if not both: bellows(c, half - .28, y0 + .1, gut - .1)
    if box: H, T = [(s * lamps[0] - .065, lamps[1], -m - .04) for s in (-1, 1)], [(s * lamps[0] + .065, lamps[1], -m - .04) for s in (-1, 1)]
    else: H = [(s * lamps[0], lamps[1], -m - .08) for s in (-1, 1)]; T = H
    return c.forms(H + ([(0, gut + .1, -m - .07)] if topl else []), T, .07, d)

YEL, GRN = 0xf0c21e, 0x2c6a3a
def wab():
    """yellow over green, the green coming up into the yellow in stripes"""
    def paint(a, f, b, L, low, up):
        for i, (x0, x1) in enumerate(((0, 3.6), (0, 5.2), (0, 6.6), (0, 8.2))): y = 1.02 + i * .11; a.put(a.box(x0, y, x1 + .8, y + .035), up, .34, .03)
        for i in range(4): y = 1.52 + i * .1; a.put(a.box(5.4 + i * .9, y, L, y + .045), low, .34, .03) if i < 2 else None
        f.put(f.box(-.5, 1.14, .5, 1.17), up, .34, .03); f.put(f.box(-3, 2.80, 3, 2.86), 0x4f4a46, .6, .1); a.put(a.box(1.25, 2.0, 1.5, 2.12), 0xf7dd72, .4, 0)
    return alp('wab', 14.2, 1.18, .62, 1.47, (1.78, 2.52), 2.84, 3.1, YEL, GRN, [(6.9, .5)], [(1.62, .3), (2.95, .42), (3.95, .42), (4.95, .42), (5.9, .3), (7.95, .32)] + [(8.95 + k_ * 1.0, .42) for k_ in range(5)], [(-1.0, .18), (.38, .95, 1)], paint, gear=((-6.4, 1.2), (3.6, 6.4)), pan=((2.5, 1),), box=True, seed=3)
NAVY, YOLK = 0x1c2f5e, 0xf2cf3f
def bob_paint(a, f, b, L, low, up):
    for i in range(5): a.put(a.box(1.4, 1.22 + i * .09, L - .3, 1.235 + i * .09), 0x8f8a4a, .34, .03)
    a.put(a.box(.0, 1.02, L, 1.14), 0x8d8fae, .34, .03); a.put(a.box(0, .96, L, .985), 0xb23a48, .34, .03); [a.put(a.poly((4.2 + i * .2, 1.0), (4.38 + i * .2, 1.0), (4.29 + i * .2, 1.16)), 0xd9dbe6, .34, 0) for i in range(3)]; a.put(a.box(0, 2.86, L, 3.1), low, .34, .03); f.put(f.box(-3, 2.86, 3, 3.04), low, .34, .03)
def bob():
    """blue under yellow, the driver's door in the middle of its face"""
    return alp('bob', 17.7, 1.31, .74, 1.7, (1.98, 2.7), 3.04, 3.36, YOLK, NAVY, [(8.2, .55)], [(1.55, .42), (4.2, .5), (5.45, .5), (7.0, .3), (9.5, .4)] + [(10.75 + k_ * 1.25, .5) for k_ in range(5)], [(-1.12, -.32), (-.2, .24, 1), (.42, 1.12)], lambda a, *r: (bob_paint(a, *r), a.grille(2.35, 1.86, 2.75, 2.92, .07, True, 0x55585a, 0xb9bcbd)), gear=((-8.3, -1.2), (3.2, 8.2)), pan=((1.2, 1),), lamps=(.9, 1.42), box=True, seed=4, wheels=(.42, .95, 2., 0), k=1.1)
def bob_mid():
    """a coach between them"""
    L, m = 17.7, 8.85; c = coachlike('bob_mid', L, 1.31, .74, 1.7, (1.98, 2.7), 3.04, 3.36, YOLK, NAVY, [(2.1, .55), (L - 2.1, .55)], [(3.55 + k_ * 1.32, .54) for k_ in range(9)] + [(.85, .32), (L - .85, .32)], lambda a, *r: bob_paint(a, *r), 1.1); return c
def coachlike(name, L, half, y0, belt, glass, gut, top, up, low, doors, wins, paint, k, dirt=.85, roof=0x6f6a66):
    m = L / 2; B = Body(L, [(half - .06, y0), (half, y0 + .12), (half, belt), (half, (belt + gut) / 2), (half - .03, gut)], [(half - .05, gut + .06), (half * .86, gut + .16), (half * .6, top - .05), (half * .3, top - .01), (0, top)], .06, .05)
    c = Car(name, B, [(x, y0 + .1, gut - .2, h, (.09, h - .2, belt + .16, gut - .34), .06, 2) for x, h in doors], [(x, *glass, h, .06, None) for x, h in wins], k=k, side=(up, .32, .03), roof=(roof, .7, .2), front=(low, .4, .03), back=(low, .4, .03), pad=.04, dirt=dirt); a, r = c.a, c.r
    a.put(a.box(0, 0, L, belt), low, .34, .03); c.fit(frame=0x54585b, col=up, rough=.34, metal=.03, rim=0x8f9294); [a.put(a.box(x - h, y0 + .1, x + h, belt), low, .34, .03) for x, h in doors]; a.put(a.box(0, 0, L, y0 + .05), 0x2c2d2e, .7, .2, .008); a.rivets(.1, L - .1, gut - .04, .16, .008, .004); paint(a, c.f, c.b, L, low, up); r.put(r.box(0, 0, L, .1), 0x3a3c3d, .6, .2); r.beads(.35, B.arc[-1], .16, .012, .3, L - .3); [r.seam((x, 0), (x, 3)) for x in np.arange(1.2, L, 1.5)]
    M = c.build([(L / 2, y0 + .45, .13)], rails=False, floor=y0 - .1, rim='iron'); n = M[0]; [trucks(q, [-m + 2.6, m - 2.6], half - .42, .4, .85, near=i == 0, c=.75) for i, q in enumerate(M[:2])]; [n.box(*sorted((s * .5, s * (half - .15))), .38, y0, z, z + 1.3, g, c=.75, low=.5) for s in (-1, 1) for z, g in ((-3.2, 'box'), (-1.4, 'grid'), (.6, 'box'), (2.3, 'box'))]
    [steps(n, half - .02, z, (.38, .6), .8) for x, h in doors for z in (x - m,)]; bellows(c, half - .28, y0 + .1, gut - .1, True, True); [n.box(-.3, .3, top - .03, top + .12, z - .3, z + .3, 'hatch', c=.9) for z in np.arange(-m + 2, m - 1, 3.4)]; return dict(near=M[0], mid=M[1], far=M[2])
BRICK, IVORY = 0xb2502a, 0xe8d08c
def blm():
    """the Muerren line's: brick red under cream, a driver's end at either end"""
    return alp('blm', 16.2, 1.17, .66, 1.52, (1.78, 2.5), 2.8, 3.08, IVORY, BRICK, [(2.55, .48), (13.65, .48)], [(1.15, .24), (15.05, .24)] + [(3.75 + k_ * 1.09, .46) for k_ in range(9)], [(-1.0, -.06), (.06, 1.0)], both=True, gear=((-3.4, 3.6),), pan=((-4.9, -1), (4.9, 1)), lamps=(.78, 1.2), roof=0x55585a, wheels=(.38, .9, 2., 0), tooth=False, seed=6, plan=.2, rnd=.2, k=1.15)

# ---- the Bruenig line's
def zb_side(c, L, doors, band, o0):
    a, r = c.a, c.r; RED = 0xc8202c; a.put(a.box(0, 0, L, .82), 0x3a3e41, .5, .15); a.put(a.box(0, 1.62, L, 2.84), RED, .28, .02); [a.put(a.box(x0, 1.72, x1, 2.78, .05), 0x14171b, .16, .08, .004) for x0, x1 in band]; [a.put(a.box(x0 + .05, 2.80, x1 - .05, 2.86), 0xe9c91c, .3, 0) for x0, x1 in band[:1]]; c.fit(frame=0x5d6a7a, col=0x7d8da0, rough=.35, metal=.2, rim=0x101214, gap=False); a.seam((0, .82), (L, .82)); [r.seam((x, 0), (x, 3)) for x in np.arange(1.9, L, 1.7)]; [a.put(a.box(x - .12, .5, x + .12, .66, .02), 0x54585b, .5, .3, -.006) for x in np.arange(5.6, L - 3, 1.7)]
    return RED
def zb_body(L, **k): return Body(L, [(1.2, .36), (1.29, .5), (1.32, .85), (1.32, 1.6), (1.32, 2.3), (1.29, 2.75), (1.24, 2.98)], [(1.17, 3.16), (1.03, 3.36), (.84, 3.5), (.58, 3.58), (.28, 3.62), (0, 3.63)], .05, .05, same=2, **k)
def zb_roof(c, z0, z1):
    """windows in the edge of the roof, over those in the sides"""
    r = c.r; n = int((z1 - z0) / 1.45); [(r.put(r.box(z0 + i * 1.45 + .06, .14, z0 + i * 1.45 + 1.36, .62, .06), 0x22262b, .5, .1, .006), r.glass(r.box(z0 + i * 1.45 + .1, .18, z0 + i * 1.45 + 1.32, .58, .05), light=.35)) for i in range(n)]
def zb():
    L = 17.7; m = L / 2; B = zb_body(L, stations=(.5, 1.2, 2.), levels=(.6, .85, 1.1, 1.35, 1.6, 1.9, 2.2, 2.5, 2.8, 3.05, 3.3, 3.5)); W0 = 0xe6e8e8
    c = Car('zb', B, [(6.9, .62, 2.7, .6, (.1, .26, 1.15, 2.55), .07, 2)], [(3.85 + i * 1.32, 1.82, 2.68, .56, .07, None) for i in range(2)] + [(8.45 + i * 1.4, 1.82, 2.68, .6, .07, None) for i in range(6)], k=1.1, side=(W0, .3, .02), roof=(0xc9cccd, .45, .1), front=(W0, .3, .02), back=(0x5d6165, .5, .2), pad=.05, dirt=.75); a, f, r = c.a, c.f, c.r
    RED = zb_side(c, L, (6.9,), ((3.1, 5.95), (7.7, 16.7)), None); a.put(a.box(1.42, .5, 2.62, 3.2), RED, .28, .02); a.put(a.box(0, .82, 1.42, 3.2), W0, .3, .02); a.put(a.box(0, 0, 1.42, .82), RED, .28, .02); a.put(a.box(2.7, 2.86, L, 3.0), W0, .3, .02); a.seam((1.55, .55), (1.55, 2.8), (2.25, 2.8), (2.25, .55), w=.02, d=.012); window(a, 1.9, 1.75, 2.6, .24, .05, None, 0x101214); o = skirts(a, L, .36, (4.1, L - 1.2), 1.4, .8); o = [(x0, min(x1, L - .1), y) for x0, x1, y in o]; zb_roof(c, 3.2, 16.4)
    P = [(.74, 1.76), (1.24, 1.76), (1.36, 2.56), (1.08, 2.56)]; a.put(a.poly(*Face.shrunk(P, -.05)), RUBB, .7, 0, .006); a.glass(a.poly(*P), light=.2); r.put(r.poly((0, .5), (.5, .55), (.9, .9), (.9, 9), (0, 9)), 0x15181b, .2, .05, .004)
    f.put(f.poly((-1.1, 1.5), (-.8, 1.34), (.8, 1.34), (1.1, 1.5), (1.02, 3.05), (.7, 3.8), (-.7, 3.8), (-1.02, 3.05)), 0x121417, .15, .05, .006); W = [(-1.0, 1.72), (1.0, 1.72), (.95, 2.95), (.78, 3.16), (-.78, 3.16), (-.95, 2.95)]; shield(f, None, W, light=.12); f.put(f.box(-.55, 3.0, .55, 3.12, .02), 0x07080a, .3, 0); f.put(f.text(0, 3.06, .085, 'INTERLAKEN OST'), 0xffa030, .5, 0, None, .9)
    f.put(f.poly((-2, .3), (2, .3), (2, .82), (1.0, 1.0), (.6, 1.2), (-.6, 1.2), (-1.0, 1.0), (-2, .82)), RED, .28, .02, .004); f.put(f.box(-.5, .42, .5, .8, .05), 0x0b0c0d, .9, .1, -.03)
    for s in (-1, 1): f.put(f.poly((s * .62, 1.3), (s * 1.16, 1.42), (s * 1.12, 1.62), (s * .72, 1.5)), 0x101214, .12, .05, .004); lamp(f, s * .82, 1.42, .06); lamp(f, s * .99, 1.47, .05, 0x7c1512)
    M = c.build([(3.6, 1.05, .1)], rails=False, floor=.42, rim='soot', open_=o); n = M[0]; E = c.E; shield(None, E, W, ((.5, .8), (.3, .4), (-.2, .03))); [E.lamp(s * x, y, q) for s in (-1, 1) for x, y, q in ((.82, 1.42, .06), (.99, 1.47, .05))]
    d = nosed(m, 2.2, .5, .72, 1.4, 3.63, .13, 1.32, chin=.1); [q.warp(d, L, ('zb side', 'zb roof')) for q in M]
    for s in (-1, 1): F = on_nose(n, 'zb side', B, s, d); F.ring(F.shrunk(P, -.05), .045, .012, 'rubber'); F.pane(P, .003); F.window(1.9, 1.75, 2.6, .24, .05, art='soot'); F.tube([(1.48, 1.1, 0), (1.48, 1.1, .05), (1.48, 2.1, .05), (1.48, 2.1, 0)], .012)
    n.box(-.15, .15, .55, .82, -m - .14, -m + .3, 'coupler', faces='LRFTU', c=.8)
    for i, q in enumerate(M[:2]): trucks(q, [-m + 4.1, m - 1.2], .88, .38, .85, near=i == 0, c=.75); [q.box(-.7, .7, 3.6, 3.78, *z, 'hatch', faces='LRFBT', c=.95) for z in ((-4.2, -1.2), (3., 6.2))]
    bellows(c, 1.02, .8, 3.0); return c.forms([(s * .82, 1.42, -m - .03) for s in (-1, 1)], [(s * .99, 1.47, -m - .03) for s in (-1, 1)], .065, d)
def zb_mid():
    L = 17.7; m = L / 2; B = zb_body(L); c = Car('zb_mid', B, [(m, .62, 2.7, .6, (.1, .26, 1.15, 2.55), .07, 2)], [(m + e * (1.55 + i * 1.4), 1.82, 2.68, .6, .07, None) for e in (-1, 1) for i in range(5)], k=1.1, side=(0xe6e8e8, .3, .02), roof=(0xc9cccd, .45, .1), front=(0x5d6165, .5, .2), back=(0x5d6165, .5, .2), pad=.05, dirt=.75)
    zb_side(c, L, (m,), ((.6, m - .75), (m + .75, L - .6)), None); c.a.put(c.a.box(0, 2.86, L, 3.), 0xe6e8e8, .3, .02); o = [(max(.1, x0), min(x1, L - .1), y) for x0, x1, y in skirts(c.a, L, .36, (1.2, L - 1.2), 1.4, .8)]; M = c.build([(3.2, 1.05, .1)], rails=False, floor=.42, rim='soot', open_=o); zb_roof(c, .8, m - 1.); zb_roof(c, m + 1., L - .6)
    for i, q in enumerate(M[:2]): trucks(q, [-m + 1.2, m - 1.2], .88, .38, .85, near=i == 0, c=.75); q.box(-.7, .7, 3.6, 3.78, -6.8, -3.4, 'hatch', faces='LRFBT', c=.95); pantograph(q, 1.2, 3.62, i == 0, .32); q.box(-.7, .7, 3.6, 3.74, 3.6, 7., 'hatch', faces='LRFBT', c=.95)
    bellows(c, 1.02, .8, 3.0, True, True); return dict(near=M[0], mid=M[1], far=M[2])

RAIL_RED = 0xa5181d
def jb():
    """the Jungfrau line's: all red, two thin yellow lines and a broad one"""
    def paint(a, f, b, L, low, up):
        Y = 0xe8bd2a
        for q, x0, x1 in ((a, 0, L), (f, -2, 2)): [q.put(q.box(x0, y, x1, y + h), Y, .34, .03) for y, h in ((1.34, .025), (1.46, .025), (.92, .12))]
        [a.seam((x, .8), (x, 2.8)) for x in (6.2, 8.3)]
    return alp('jb', 14.7, 1.28, .66, 1.52, (1.82, 2.6), 2.92, 3.2, RAIL_RED, RAIL_RED, [(7.25, .5), (13.4, .5)], [(1.65, .36)] + [(2.95 + k_ * 1.06, .46) for k_ in range(4)] + [(8.45 + k_ * 1.06, .46) for k_ in range(4)], [(-1.08, .3), (.5, 1.05, 1)], paint, gear=((-6.6, -1.2), (3.4, 6.8)), pan=((1., 1),), box=True, seed=8, roof=0x5c5e60, wheels=(.42, .95, 1.4, 0))

def blm_goods():
    """the little open wagon the Muerren line's cars push along: boards round it, what the village needs in it"""
    near, mid, far = Mesh(), Mesh(), Mesh(); a = Art('blm board', 0, 0, 7, .52, 0x7e2620, .6, .05, 1.4, 1.3); [a.seam((0, y), (7, y), w=.014, d=.01) for y in (.17, .34)]; [a.put(a.box(x - .04, 0, x + .04, .52), 0x3a3c3e, .5, .4, .02) for x in np.linspace(.06, 6.94, 7)]; [a.rivets(x, x + .01, y, 1) for x in np.linspace(.06, 6.94, 7) for y in (.08, .25, .42)]
    b = Art('crate', 0, 0, 1.2, 1., 0x9c7a4c, .8, 0, 1.3, 1.6); [b.seam((0, y), (1.2, y), w=.016, d=.012) for y in np.arange(.14, 1., .14)]; [b.put(b.box(x, 0, x + .1, 1), 0x8a6a40, .8, 0, .02) for x in (0, .55, 1.1)]; t = Art('tarp', 0, 0, 2.4, 1.2, 0x3f6a7c, .7, 0, 1.1, 1.); [t.lift(t.line(.05, (x, 0), (x + .1, 1.2)), .012) for x in np.arange(.2, 2.4, .37)]
    for d, m in zip((2, 1, 0), (near, mid, far)):
        m.box(-1.05, 1.05, .72, .9, -3.6, 3.6, 'dark', c=.8); m.box(-1.0, 1.0, .9, .93, -3.5, 3.5, 'timber', faces='T', c=.8)
        for s in (-1, 1): m.box(*sorted((s * 1.06, s * 1.11)), .9, 1.42, -3.55, 3.55, 'blm board', uv=(0, 0, 7, .52), faces='LRT')
        for e in (-1, 1): m.box(-1.06, 1.06, .9, 1.42, *sorted((e * 3.55, e * 3.6)), 'blm board', uv=(0, 0, 2.2, .52), faces='FBT')
        [m.box(x - .5, x + .5, .93, .93 + h, z - .6, z + .6, k_, c=.95) for x, z, h, k_ in ((-.45, -2.6, .95, 'crate'), (.55, -2.5, .7, 'crate'), (-.4, 1.0, .8, 'crate'), (.5, 2.3, 1.05, 'crate'), (-.45, 2.6, .6, 'crate'))]; m.box(-.85, .85, .93, 1.75, -1.6, .1, 'tarp', c=.95)
        if d: trucks(m, [0.], .72, .36, 1.75, near=d == 2)
        else: m.box(-.9, .9, .15, .72, -2.2, 2.2, 'dark', faces='LR', c=.4)
    [buffer(near, e * 3.6, e, .72, .13) for e in (-1, 1)]; [near.box(-1.0, 1.0, 1.42, 1.46, e * 3.58 - .02, e * 3.58 + .02, 'iron') for e in (-1, 1)]; H = []
    for s in (-1, 1): E = Face.end(near, 'tail', -3.6); near.box(s * .8 - .1, s * .8 + .1, 1.0, 1.2, -3.72, -3.6, 'blackish'); E.pane(E.round_(s * .8, 1.1, .08), .125, art='white', map=lambda u, v: (1.5, .05)); H.append((s * .8, 1.1, -3.74))
    return dict(near=near, mid=mid, far=far, head=lamps_at(H, r=.08), tail=lamps_at(H, r=.08))

# ---- the Brienz Rothorn's: a steam locomotive on a rack, its boiler leaning so that it stands level on the climb, below two red coaches
def brb_loco():
    """its cab and lamps face down the mountain (forward: -z), its chimney the coaches"""
    G = 0x17493a; Art('rods2', 0, 0, 3, .1, 0xa3a4a5, .3, .85, 1.1); a = Art('rothorn side', -2.95, .7, .5, 3.15, G, .28, .06, .9, 2.)
    a.put(a.box(-2.1, .78, -1.38, 2.85, .1), 0x0d0f10, .8, .1, -.03); a.put(a.box(-2.02, 1.7, -1.46, 2.6, .05), 0x2a2620, .9, 0); a.put(a.box(-1.1, 2.12, -.72, 2.78, .1), RUBB, .6, 0, .01); a.glass(a.box(-1.05, 2.17, -.77, 2.73, .08), light=.5); [a.put(a.line(.02, *q), 0xc7a443, .35, .3, .003) for q in (((-1.22, .92), (.38, .92), (.38, 1.88), (-1.22, 1.88), (-1.22, .92)),)]; a.rivets(-1.25, .45, .8, .09, .008); a.rivets(-1.25, .45, 1.98, .09, .008); a.rivets(-2.9, -.65, 3.06, .1, .008); [a.rivets(x, x + .01, y, 1, .008) for x in (.44, -2.2) for y in np.arange(.85, 1.95, .09)]; a.put(a.box(-.62, 1.3, -.1, 1.5, .02), 0x8e2430, .35, .1, .012); a.put(a.box(-.58, 1.33, -.14, 1.47, .01), 0xc7a443, .3, .6, .014)
    b = Art('rothorn rear', -1.1, .7, 1.1, 3.15, G, .28, .06, .9, 2.); [(b.put(b.box(s * .62 - .34, 2.1, s * .62 + .34, 2.8, .08), RUBB, .6, 0, .01), b.glass(b.box(s * .62 - .29, 2.15, s * .62 + .29, 2.75, .06), light=.5)) for s in (-1, 1)]; b.seam((-1.1, 2.0), (1.1, 2.0)); b.rivets(-1.05, 1.05, .78, .09, .008); b.rivets(-1.05, 1.05, 3.08, .09, .008); [b.rivets(x, x + .01, y, 1, .008) for x in (-1.06, 1.06) for y in np.arange(.85, 3.1, .09)]
    k = Art('brb boiler', 0, 0, 4, 3.4, 0x4a5157, .36, .45, .9, 1.); [k.put(k.box(x, 0, x + .05, 3.4), 0x596168, .35, .5, .01) for x in (.05, .9, 1.75, 2.55)]; k.put(k.box(2.62, 0, 4, 3.4), 0x26282a, .6, .3); k.rivets(2.7, 3.95, 1.0, .1); f = Art('brb smoke', -1, -1, 1, 1, 0x2a2c2e, .6, .35, .9, 1.4); f.put(f.disc(0, 0, .97), 0x2c2e31, .55, .4, .02); f.put(f.disc(0, 0, .72), 0x303236, .5, .4, .05); [f.put(f.disc(.86 * np.cos(t), .86 * np.sin(t), .04), 0x4a4c50, .4, .6, .06) for t in np.linspace(0, 2 * np.pi, 18, endpoint=False)]; f.put(f.box(-.7, -.05, .7, .05), 0x43454a, .4, .6, .07); f.put(f.disc(0, 0, .12), 0x8d8f90, .3, .8, .09)
    N = [Mesh(), Mesh(), Mesh()]
    for d, m in zip((2, 1, 0), N):
        n = (6, 10, 24)[d]; o = Mesh(); barrel(o, -.85, 2.65, 2.0, .52, .52, 'brb boiler', 0, n, cut=1.); disc(o, 0, 2.0, 2.65, .52, 'brb smoke', 1, n, 1., 1.); T = lambda z, P, q, u=(24, 9, 6)[2 - d]: turned(o, 0, z, P, q, u)
        T(2.15, [(.2, 2.45), (.15, 2.62), (.145, 3.05), (.21, 3.2), (.24, 3.34), (.24, 3.4), (.17, 3.4), (.15, 3.2)], 'soot'); T(1.0, [(.34, 2.42), (.29, 2.52), (.29, 2.86), (.2, 2.98), (0, 3.02)], 'brb boiler' if False else 'soot')
        if d == 2: T(1.0, [(.06, 3.0), (.06, 3.16), (.03, 3.22), (0, 3.23)], 'brass'); turned(o, .2, .35, [(.05, 2.45), (.05, 2.75), (.03, 2.85), (0, 2.86)], 'brass', 10); [pipe(o, [(s * .3, 2.9, 1.0), (s * .5, 2.6, 1.1), (s * .62, 2.0, 1.3), (s * .7, 1.2, 1.7)], .035, 'soot', 7) for s in (-1, 1)]; [pipe(o, [(s * .5, 2.25, -.8), (s * .56, 2.22, 1.), (s * .5, 2.15, 2.6)], .014, 'bright') for s in (-1, 1)]; turned(o, 0, .1, [(.1, 2.5), (.1, 2.62), (.0, 2.64)], 'iron', 10)
        o.warp(lambda x, y, z: (x, y - .075 * (z + .85), z), 6); m.add(o)
        for s in (-1, 1):
            m.slab([(-2.62, .75), (-2.95, 2.0), (-2.88, 3.1), (-.62, 3.1), (-.62, .75)], .9, 1.08, 'rothorn side', (0, 0), s); m.slab([(-.62, .85), (-.62, 2.0), (.45, 2.0), (.45, .85)], .5, 1.08, 'rothorn side', (0, 0), s)
        m.quad([(1.08, .75, -2.62), (-1.08, .75, -2.62), (-1.08, 2.0, -2.95), (1.08, 2.0, -2.95)], 'rothorn rear', [(-1.08, .75), (1.08, .75), (1.08, 2.0), (-1.08, 2.0)], unit((0, -.25, -1)), (.75, .75, 1, 1)); m.quad([(1.08, 2.0, -2.95), (-1.08, 2.0, -2.95), (-1.08, 3.1, -2.88), (1.08, 3.1, -2.88)], 'rothorn rear', [(-1.08, 2.0), (1.08, 2.0), (1.08, 3.1), (-1.08, 3.1)], (0, .06, -1))
        m.quad([(-1.08, 2.0, -.62), (1.08, 2.0, -.62), (1.08, 3.1, -.62), (-1.08, 3.1, -.62)], 'soot', [(0, 0), (2, 0), (2, .1), (0, .1)], (0, 0, 1), .8); R = np.linspace(-1, 1, (3, 5, 9)[d]); m.grid([[m.v((x * 1.14, 3.08 + .24 * (1 - x * x), z), unit((x * .45, 1, 0)), 'green', (z + 3) % 2.9, .05, 1.) for z in (-3.0, -.52)] for x in R]); m.grid([[m.v((x * 1.14, 3.07 + .24 * (1 - x * x), z), unit((-x * .4, -1, 0)), 'soot', 1, .05, .4) for z in (-3.0, -.52)] for x in R])
        for z, e in ((-2.9, -1), (-.62, 1)): [m.quad([(R[i] * 1.1, 3.08 + .24 * (1 - R[i] ** 2), z), (R[i + 1] * 1.1, 3.08 + .24 * (1 - R[i + 1] ** 2), z), (R[i + 1] * 1.1, 3.05, z), (R[i] * 1.1, 3.05, z)], 'green', [(0, 0), (.3, 0), (.3, .1), (0, .1)], (0, 0, e), .9) for i in range(len(R) - 1)]
        m.box(-.58, .58, .42, .86, -2.6, 2.75, 'dark', c=.6); m.box(-1.0, 1.0, .82, .9, .45, 2.7, 'walk', c=.9); m.box(-.42, .42, .86, 1.6, -.6, 2.4, 'soot', faces='LRFB', c=.45)
        for s in (-1, 1):
            if d: [m.wheel(s * .55, r, z, r, .1, 'wheel', s, (0, 9, 20)[d], .9) for z, r in ((-2.05, .29), (-.35, .4), (1.05, .4))]
            else: m.quad([(s * .6, .05, -2.3), (s * .6, .05, 1.5), (s * .6, .5, 1.5), (s * .6, .5, -2.3)], 'dark', [(0, 0), (1, 0), (1, .4), (0, .4)], (s, 0, 0), .4)
            barrel(m, 1.75, 2.45, .72, .2, .2, 'soot', 0, (4, 6, 16)[d], .95, s * .82, caps='fb')
    n = N[0]; cog(n, .35)
    for s in (-1, 1):
        rod(n, (-.35, .4), (1.05, .4), s, .68, .08, .04, 'rods2'); rod(n, (.35, .52), (1.78, .72), s, .76, .07, .04, 'rods2'); rod(n, (.7, .95), (1.6, .95), s, .8, .05, .04, 'rods2'); rod(n, (.7, .95), (.35, .5), s, .8, .06, .04, 'rods2'); n.box(*sorted((s * .66, s * .84)), .62, .82, 1.45, 1.62, 'iron', c=.9); [pipe(n, [(s * .82, .72, 2.45), (s * .82, .72, 2.62)], .05, 'brass', 8)]
        [n.box(*sorted((s * .86, s * 1.1)), y, y + .03, -2.02, -1.46, 'iron', c=.8) for y in (.2, .38, .56)]; [n.box(*sorted((s * 1.06, s * 1.1)), .2, .8, z - .02, z + .02, 'green', c=.8) for z in (-2.02, -1.46)]; [pipe(n, [(s * 1.09, 1.1, z), (s * 1.14, 1.15, z), (s * 1.14, 2.05, z), (s * 1.09, 2.1, z)], .016, 'soot') for z in (-2.16, -1.32)]
        E = Face.end(n, 'tail', -2.72); barrel(n, -2.86, -2.62, .98, .12, .1, 'brass', 0, 16, 1., s * .76); E = Face.end(n, 'tail', -2.86); E.ring(E.round_(s * .76, .98, .13, 18), .025, .02, 'brass'); E.pane(E.round_(s * .76, .98, .108, 18), .004, art='white', map=lambda u, v: (1.5, .05)); turned(n, s * .76, -2.74, [(.05, 1.08), (.05, 1.16), (0, 1.18)], 'brass', 8)
    E = Face.end(n, 'rothorn rear', -2.9); E.number(0, 1.5, .2, 2); n.quad([(.36, 3.1, -2.95), (-.36, 3.1, -2.95), (-.12, 2.0, -3.12), (.12, 2.0, -3.12)], 'green', [(0, 0), (.7, 0), (.5, .1), (.2, .1)], (0, .1, -1)); [n.quad([(s * .36, 3.1, -2.95), (s * .12, 2.0, -3.12), (s * .16, 2.0, -2.93), (s * .4, 3.1, -2.86)], 'green', [(0, 0), (1, 0), (1, .1), (0, .1)], (s, 0, -.3), .8) for s in (-1, 1)]; n.quad([(.36, 3.1, -2.95), (-.36, 3.1, -2.95), (-.36, 3.25, -2.8), (.36, 3.25, -2.8)], 'soot', [(0, 0), (.7, 0), (.7, .1), (0, .1)], (0, .5, -1)); buffer(n, -2.62, -1, .6, .14); buffer(n, 2.75, 1, .6, .14); pipe(n, [(-.9, .8, -2.7), (.9, .8, -2.7)], .03, 'soot')
    H = [(s * .76, .98, -2.9) for s in (-1, 1)]; return dict(near=N[0], mid=N[1], far=N[2], head=lamps_at(H, r=.1), tail=lamps_at(H, r=.1))
def brb():
    """red, its windows bending over into its roof"""
    L = 8.65; m = L / 2; RED = 0xc21f22; B = Body(L, [(1.0, .68), (1.09, .8), (1.11, 1.2), (1.1, 1.7), (1.06, 2.2), (1.02, 2.4)], [(.97, 2.53), (.84, 2.72), (.64, 2.86), (.4, 2.95), (0, 3.0)], .05, .05); c = Car('brb', B, [], rows(None, L, 1.6, 2.34, 7, .22, .07), k=1.4, side=(RED, .28, .03), roof=(RED, .3, .03), front=(RED, .28, .03), back=(RED, .28, .03), dirt=.8, rk=1., pad=.05); a, f, r = c.a, c.f, c.r
    c.fit(rim=0xd8d3c6, gap=False); w = (L - .44) / 7; [(r.put(r.box(.22 + i * w + .04, .03, .22 + (i + 1) * w - .04, .62, .05), 0xd8d3c6, .4, .1, .006), r.glass(r.box(.22 + i * w + .08, .06, .22 + (i + 1) * w - .08, .58, .04), light=.4)) for i in range(7)]; r.put(r.box(0, .72, L, 3), 0xd2d0c8, .5, .1); [r.seam((.22 + i * w, .7), (.22 + i * w, 3)) for i in range(8)]
    for i in range(7): x = .22 + (i + .5) * w; [a.seam((x + e, .8), (x + e, 1.54)) for e in (-.36, .36)]; a.put(a.box(x + .2, 1.3, x + .3, 1.35), 0xb9bcbd, .3, .8, .02)
    [a.lift(a.box(0, y, L, y + .03), .012) for y in (1.0, 1.22)]; a.put(a.box(0, .68, L, .74), 0x2c2d2e, .7, .2); a.put(a.box(0, 1.52, L, 1.56), 0xd8d3c6, .4, .1, .012)
    P = [(-.96, 1.66), (.96, 1.66), (.93, 2.36), (.72, 2.66), (.38, 2.82), (-.38, 2.82), (-.72, 2.66), (-.93, 2.36)]
    for q in (f, c.b): q.put(q.poly(*Face.shrunk(P, -.05)), 0xd8d3c6, .4, .1, .012); q.glass(q.poly(*P), light=.55); [q.put(q.box(x - .025, 1.66, x + .025, 2.85), 0xd8d3c6, .4, .1, .014, 0) for x in (-.36, .36)]; [q.lift(q.box(-1.1, y, 1.1, y + .03), .012) for y in (1.0, 1.22, 1.44)]; [lamp(q, s * .72, .9, .08) for s in (-1, 1)]; q.put(q.box(-1.2, .6, 1.2, .74), 0x2c2d2e, .7, .2)
    M = c.build([], rim='white', floor=.6); n = M[0]
    for e in (False, True): E = Face.end(n, 'brb back' if e else 'brb front', m if e else -m, e); E.ring(Face.shrunk(P, -.05), .05, .025, 'white'); [E.bar(x - .022, 1.66, x + .022, 2.8, .02, 'white') for x in (-.36, .36)]; [E.lamp(s * .72, .9, .08, .06) for s in (-1, 1)]; buffer(n, m if e else -m, 1 if e else -1, .58, .13)
    for i, q in enumerate(M[:2]): [q.box(*sorted((s * 1.0, s * 1.22)), .46, .5, -m + .3, m - .3, 'walk', c=.85) for s in (-1, 1)]; trucks(q, [-2.8, 2.8], .64, .33, .6, near=i == 0); q.box(-.75, .75, .44, .7, -m + .2, m - .2, 'dark', faces='LRFBU', c=.5)
    [n.box(*sorted((s * .95, s * 1.18)), .5, .68, z - .02, z + .02, 'iron', c=.6) for s in (-1, 1) for z in np.linspace(-m + .4, m - .4, 6)]; H = [(s * .72, .9, -m - .07) for s in (-1, 1)]; return c.forms(H, H, .08)

def funicular():
    """the one that climbs to the Harder on a cable: red round a great deal of glass"""
    L = 9.7; m = L / 2; RED = 0xc3201e; B = Body(L, [(1.0, .56), (1.12, .7), (1.18, 1.1), (1.18, 1.8), (1.14, 2.4), (1.08, 2.7)], [(1.0, 2.9), (.85, 3.05), (.62, 3.15), (.3, 3.2), (0, 3.2)], .2, .2, stations=(.5, 1.1), levels=(.8, 1.05, 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.0)); D = [m - 2.55, m, m + 2.55]
    c = Car('funicular', B, [(x, .72, 2.6, .5, (.05, .4, .95, 2.48), .06, 2) for x in D], [(m + e * 1.275, 1.28, 2.56, .62, .08, None) for e in (-1, 1)] + [(m + e * 3.72, 1.28, 2.56, .5, .08, None) for e in (-1, 1)], k=1.3, side=(RED, .26, .03), roof=(RED, .3, .03), front=(RED, .26, .03), back=(RED, .26, .03), pad=.05, dirt=.75, rk=1.); a, f, r = c.a, c.f, c.r
    c.fit(frame=0x24272a, col=0xa81a19, rough=.3, metal=.03, rim=0x15171a, gap=False); r.put(r.box(1., .3, L - 1., 9), 0xa9adaf, .4, .4, .006); [r.glass(r.box(1.2 + i * 1.5, .5, 1.2 + i * 1.5 + 1.32, 9, .04), light=.4) for i in range(5)]; a.put(a.box(0, 0, L, .66), 0x303335, .6, .2)
    W = [(-1.0, 1.36), (1.0, 1.36), (.98, 2.5), (.82, 2.84), (-.82, 2.84), (-.98, 2.5)]
    for q in (f, c.b): shield(q, None, W, light=.45); [(lamp(q, s * .78, 1.02, .075), lamp(q, s * .98, 1.06, .055, 0x7c1512)) for s in (-1, 1)]; q.put(q.box(-1.3, 0, 1.3, .66), 0x303335, .6, .2); q.seam((-1.2, 1.2), (1.2, 1.2))
    M = c.build([(m + 1.27, .95, .13)], rails=False, floor=.5, rim='soot'); n = M[0]; d = nosed(m, 1.4, .34, .55, 1.1, 3.2, .08, 1.18, True, .1)
    for e in (False, True): E = Face.end(n, 'funicular back' if e else 'funicular front', m if e else -m, e); shield(None, E, W, ((.5, .75), (.25, .4), (-.2, .04))); [(E.lamp(s * .78, 1.02, .075), E.lamp(s * .98, 1.06, .055)) for s in (-1, 1)]
    [q.warp(d, L) for q in M]
    for i, q in enumerate(M[:2]): trucks(q, [-m + 1.7, m - 1.7], .66, .36, .5, near=i == 0); q.box(-.8, .8, .34, .6, -m + .7, m - .7, 'dark', faces='LRFBU', c=.55)
    n.box(-.06, .06, .12, .4, -.4, .4, 'iron', c=.6); return c.forms([(s * .78, 1.02, -m - .03) for s in (-1, 1)], [(s * .98, 1.06, -m - .03) for s in (-1, 1)], .075, d)

# ---- the goods trains over the Loetschberg
def re():
    """what pulls them, two at a time (the Re 465 of 1994): lime over dark grey, ribbed sides, louvres along the slope of its roof, the same face at both ends"""
    L = 15.9; m = L / 2; LI, DK, RO = 0xa9d61c, 0x3a3c3f, 0x5c5f62; B = Body(L, [(1.30, .44), (1.41, .62), (1.44, 1.2), (1.44, 2.0), (1.42, 2.6), (1.36, 2.98)], [(1.22, 3.26), (1.06, 3.56), (.9, 3.74), (.5, 3.84), (0, 3.86)], .1, .08, stations=(.4, 1., 1.7, 2.4), levels=(.7, .95, 1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 2.95, 3.2, 3.5, 3.7))
    c = Car('re', B, [], [], k=1.15, side=(LI, .28, .03), roof=(RO, .6, .25), front=(LI, .28, .03), back=(LI, .28, .03), dirt=1.); a, f, r = c.a, c.f, c.r; a.put(a.box(0, 0, L, 1.2), DK, .5, .15); c.fit(gap=False); a.beads(1.3, 2.86, .12, .014, 3.3, L - 3.3); a.seam((0, 1.2), (L, 1.2), w=.02); a.seam((0, .8), (L, .8))
    CW = [(1.95, 1.98), (2.9, 1.98), (2.9, 2.74), (2.0, 2.74)]; CW = [(1.25, 1.98), (1.95, 1.98), (1.95, 2.74), (1.5, 2.74)]
    for x, e in ((0, 1), (L, -1)):
        a.put(a.poly(*[(x + e * u, v) for u, v in ((1.12, 1.9), (2.95, 1.9), (2.95, 2.82), (1.42, 2.82))]), 0x15171a, .18, .1, .003); a.glass(a.poly(*[(x + e * u, v) for u, v in CW]), light=.2); a.glass(a.box(min(x + e * 2.2, x + e * 2.62), 2.0, max(x + e * 2.2, x + e * 2.62), 2.7, .05), light=.2); a.seam(*[(x + e * u, v) for u, v in ((2.05, .72), (2.05, 2.86), (2.78, 2.86), (2.78, .72), (2.05, .72))], w=.022, d=.014)
        a.seam((x + e * 3.2, .5), (x + e * 3.2, 2.98)); [a.put(a.box(x + e * 1.8 - .08, y, x + e * 1.8 + .08, y + .06, .01), 0x101112, .8, .1, -.03) for y in (.62, .95)]; [a.put(a.box(x + e * u - .16, .66, x + e * u + .16, .8, .02), 0x222427, .7, .1, -.02) for u in (4.4, 5.2)]
    [a.put(a.box(m - 1.6 + i * .33, .92, m - 1.6 + i * .33 + .18, .955), 0xc9cbcc, .5, 0) for i in range(6)]
    for i in range(8): x0 = 3.4 + i * (L - 6.8) / 8; r.put(r.box(x0 + .03, .10, x0 + (L - 6.8) / 8 - .03, .66), (0x8d857b, 0x857d73, 0x968e84)[i % 3], .55, .3, .006); r.grille(x0 + .05, .12, x0 + (L - 6.8) / 8 - .05, .64, .055, True, 0x4b4640, (0x968d83, 0x8b8379, 0x9b9389)[i % 3])
    [r.seam((x, .7), (x, 3)) for x in (3.3, 5.6, m, L - 5.6, L - 3.3)]; r.seam((0, .7), (L, .7)); W = [(-1.14, 1.98), (1.14, 1.98), (1.04, 2.86), (-1.04, 2.86)]
    for q in (f, c.b):
        q.put(q.box(-3, 0, 3, 1.2), DK, .55, .15); q.put(q.box(-3, 3.05, 3, 9), RO, .6, .25); q.seam((-2, 3.05), (2, 3.05)); q.put(q.poly((-1.24, 1.88), (1.24, 1.88), (1.12, 2.96), (-1.12, 2.96)), 0x15171a, .18, .1, .004); shield(q, None, W, light=.15); q.seam((-1.5, 1.2), (1.5, 1.2), w=.02); q.put(q.box(-.2, 3.2, .2, 3.34, .02), 0xd9dbd8, .3, .2, .01); q.put(q.box(-.18, 3.4, .18, 3.55, .02), 0x0b0c0d, .8, .1, -.03)
        for s in (-1, 1): q.put(q.box(s * .98 - .22, 1.27, s * .98 + .22, 1.43, .02), 0x15171a, .3, .1, .004); lamp(q, s * .9, 1.35, .055); lamp(q, s * 1.08, 1.35, .05, 0x7c1512)
    M = c.build([(4.6, 1.0, .12), (L - 4.6, 1.0, .12)], rails=False, floor=.45, rim=None); n = M[0]; d = nosed(m, 2.7, .3, 1.35, 1.65, 3.86, .1, 1.44, True, .12)
    for e in (False, True): E = Face.end(n, 're back' if e else 're front', m if e else -m, e); shield(None, E, W, ((.8, .02), (.62, .35), (.5, .72))); E.tube([(-.95, 2.02, .02), (-.66, 2.3, .035), (-.55, 2.6, .02)], .011, 'rubber'); [(E.lamp(s * .9, 1.35, .055), E.lamp(s * 1.08, 1.35, .05)) for s in (-1, 1)]; E.number(.78, 1.68, .11, 3, plate=None)
    [q.warp(d, L, ('re side', 're roof')) for q in M]
    for s in (-1, 1):
        for z in (-m + 2.16, -m + 2.86, m - 2.16, m - 2.86): pipe(n, [(s * 1.44, .8, z), (s * 1.5, .84, z), (s * 1.5, 1.85, z), (s * 1.44, 1.89, z)], .014, 'iron')
    for i, q in enumerate(M[:2]):
        bogies(q, 3.9, 1.32, .55, 1.4, near=i == 0, c=.7); q.box(-1.2, 1.2, .3, .6, -2.1, 2.1, 'box', faces='LRUFB', c=.6, low=.4); pantograph(q, -4.2, 3.84, i == 0, .5, -1); pantograph(q, 4.2, 3.84, i == 0, .2)
        for e in (-1, 1): z = e * (m - .32); [q.quad([(0, .5, z), (s * 1.2, .5, z - e * .1), (s * 1.25, .15, z - e * .02), (0, .13, z + e * .2)], 'dark', [(0, .4), (1, .4), (1, .05), (0, .05)], unit((s * .2, .3, e)), (.9, .9, .6, .6)) for s in (-1, 1)]
    for e in (-1, 1):
        z = e * (m + .0)
        for s in (-1, 1): barrel(n, *sorted((z - e * .15, z + e * .24)), 1.03, .1, .1, 'soot', 0, 12, .8, s * .87); n.box(*sorted((s * .62, s * 1.12)), .86, 1.2, *sorted((z + e * .24, z + e * .29)), 'dark', c=.95); [pipe(n, [(s * x, .95, z - e * .05), (s * (x + .02), .72, z + e * .16), (s * (x + .05), .55, z + e * .1), (s * (x + .02), .75, z - e * .05)], .022, k_) for x, k_ in ((.3, 'rubber'), (.42, 'red'), (.52, 'rubber'))]
        n.box(-.1, .1, .9, 1.1, *sorted((z - e * .1, z + e * .22)), 'iron', c=.9); n.box(-.05, .05, .6, .95, *sorted((z + e * .12, z + e * .2)), 'iron', c=.7)
    pipe(n, [(-.5, 4.04, -3.2), (-.5, 4.06, 0), (-.5, 4.04, 3.2)], .025, 'red'); [n.box(-.55, -.45, 3.82, 4.04, z - .05, z + .05, 'red', c=.8) for z in (-2.8, -1.2, 1.2, 2.8)]; n.box(.2, .7, 3.82, 3.95, -2, 2, 'hatch', c=.9)
    return c.forms([(s * .9, 1.35, -m - .03) for s in (-1, 1)] + [(0, 3.27, -m - .02)], [(s * 1.08, 1.35, -m - .03) for s in (-1, 1)], .075, d)
def swap():
    """what they pull: a low wagon with two boxes that go on by lorry, in the owner's colour (kern/trainsDraw.h PAINT)"""
    near, mid, far = Mesh(), Mesh(), Mesh(); W, H = 7.75, 2.72; a = Art('swap side', 0, 0, W, H, 0xf2f2ee, .5, .1, 1.25, 1.05); X = a.x0 + (np.arange(a.W) + .5) / a.q; Y = a.y1 - (np.arange(a.H) + .5) / a.q; a.h += (np.clip(np.sin(X * 2 * np.pi / .27) * 2.2, -1, 1) * .014)[None] * ((Y > .16) & (Y < H - .14))[:, None]; a.paint[:] = 1.
    for q in (a.box(0, 0, W, .15), a.box(0, H - .13, W, H), a.box(0, 0, .13, H), a.box(W - .13, 0, W, H)): a.put(q, 0xe4e4e0, .5, .2, .02)
    for x, t, h_ in ((6.6, 'NVLU 418 0', .09), (6.6, '45 G1', .07)): a.put(a.text(x, 2.38 if h_ > .08 else 2.24, h_, t), 0x2a2c2e, .5, 0, None, None, 0)
    [a.put(a.box(x, .02, x + .3, .1), 0x3a3c3e, .8, .2, -.03) for x in (2.6, 4.85)]
    b = Art('swap end', -1.25, 0, 1.25, H, 0xf2f2ee, .5, .1, 1.3, 1.05); b.paint[:] = 1.; [b.put(b.box(x0, .12, x1, H - .1, .02), 0xeeeeea, .5, .1, -.01) for x0, x1 in ((-1.15, -.02), (.02, 1.15))]; [b.put(b.box(x - .02, .06, x + .02, H - .06), 0x9a9c9d, .35, .7, .03, None, 0) for x in (-.85, -.35, .35, .85)]; [b.put(b.box(x - .1, 1.0, x + .1, 1.06), 0x9a9c9d, .35, .7, .035, None, 0) for x in (-.6, .6)]
    t = Art('swap roof', 0, -1.25, W, 1.25, 0xe8e8e4, .6, .1, 1.7, .45); t.paint[:] = 1.; [t.lift(t.box(x, -1.2, x + .06, 1.2), .012) for x in np.arange(.2, W, .4)]
    fr = Art('swap frame', 0, 0, 16.8, .3, 0x4a4238, .75, .25, 1.6, 1.); [fr.lift(fr.box(0, y, 16.8, y + .04), .02) for y in (0, .26)]; [fr.put(fr.box(x, .05, x + .05, .25), 0x554b3f, .7, .3, .02) for x in np.arange(.3, 16.8, .9)]; fr.put(fr.text(3.4, .15, .1, '33 85 4576 218-4  Sgnss'), 0xd9d6cc, .6, 0)
    for d, m in zip((2, 1, 0), (near, mid, far)):
        for s in (-1, 1): m.box(*sorted((s * .95, s * 1.12)), .92, 1.2, -8.4, 8.4, 'swap frame', uv=(0, 0, 16.8, .3), faces='LRTU', c=.9)
        if d: [m.box(-1.1, 1.1, .95, 1.17, *z, 'dark', c=.7) for z in ((-8.4, -8.1), (8.1, 8.4), (-4.4, -4.1), (4.1, 4.4), (-.4, .4))]
        else: m.box(-1.05, 1.05, .95, 1.15, -8.4, 8.4, 'dark', faces='FBT', c=.6)
        for z in (-8.25, .5):
            for s in (-1, 1): y0, y1 = 1.24, 1.24 + H; z0, z1 = (z, z + W) if s < 0 else (z + W, z); m.quad([(s * 1.25, y0, z0), (s * 1.25, y0, z1), (s * 1.25, y1, z1), (s * 1.25, y1, z0)], 'swap side', [(0, 0), (W, 0), (W, H), (0, H)], (s, 0, 0), (.85, .85, 1, 1))
            for zz, e in ((z, -1), (z + W, 1)): m.quad([(e * -1.25, y0, zz), (e * 1.25, y0, zz), (e * 1.25, y1, zz), (e * -1.25, y1, zz)], 'swap end', [(-1.25, 0), (1.25, 0), (1.25, H), (-1.25, H)], (0, 0, e), (.6, .6, .9, .9))
            m.quad([(-1.25, y1, z), (1.25, y1, z), (1.25, y1, z + W), (-1.25, y1, z + W)], 'swap roof', [(0, -1.25), (0, 1.25), (W, 1.25), (W, -1.25)], (0, 1, 0)); m.quad([(-1.25, y0, z), (1.25, y0, z), (1.25, y0, z + W), (-1.25, y0, z + W)], 'dark', [(0, 0), (1, 0), (1, .5), (0, .5)], (0, -1, 0), .4)
        bogies(m, 6.1, 1.2, .46, .9, near=d == 2, c=.7) if d else m.box(-1.05, 1.05, .15, .92, -7.4, 7.4, 'dark', faces='LR', c=.45)
    for z in (-8.25, .5):
        for s in (-1, 1): F = Face(near, 'swap side', lambda u, v, o, s=s, z=z: (s * (1.25 + o), 1.24 + v, z + u), lambda u, v, s=s: ((0, 0, 1), (0, 1, 0), (s, 0, 0))); [F.bar(x, .0, x + .13, H, .025, 'body') for x in (0, W - .13)]; F.bar(.13, H - .12, W - .13, H, .025, 'body'); F.bar(.13, 0, W - .13, .12, .025, 'body'); [near.box(*sorted((s * 1.0, s * 1.22)), 1.2, 1.25, z + x - .1, z + x + .1, 'iron') for x in (.3, W - .3)]
        for zz, e in ((z, -1), (z + W, 1)): E = Face(near, 'swap end', lambda u, v, o, zz=zz, e=e: (e * u, 1.24 + v, zz + e * o), lambda u, v, e=e: ((e, 0, 0), (0, 1, 0), (0, 0, e))); [E.tube([(x, .06, .04), (x, H - .06, .04)], .018, 'iron') for x in (-.85, -.35, .35, .85)]
    near.box(-.35, .35, .55, .92, -1.2, 1.2, 'box', c=.6); [drum_(near, s, z) for s, z in ((.6, 2.4), (-.6, -2.4))]
    for e in (-1, 1): z = e * 8.4; [(barrel(near, *sorted((z, z + e * .3)), 1.03, .09, .09, 'soot', 0, 10, .8, s * .87), disc(near, s * .87, 1.03, z + e * .3, .21, 'black', e, 16, .9)) for s in (-1, 1)]; near.box(-.1, .1, .9, 1.1, *sorted((z, z + e * .25)), 'iron'); pipe(near, [(.35, .95, z), (.37, .65, z + e * .15), (.33, .5, z + e * .1)], .022, 'rubber')
    return dict(near=near, mid=mid, far=far)
def drum_(m, s, z): barrel(m, z - .5, z + .5, .7, .2, .2, 'soot', 0, 14, .6, s, caps='fb')
