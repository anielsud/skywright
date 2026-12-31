"""The race circuit's buildings (#1003), a bay each, stood side by side along the start's straight (kern/raceway.h). x along the building, y up from the ground beside the track, z away from the track: a front faces -z (one who looks at it has x
to their left). m; near, mid, far: tools/models/trains/make.py's forms."""
import numpy as np
from kit import Mesh, Art_of, unit
import paint
A = np.array

def sheet(m, art, bl, br, tr, tl, uv=None, c=1., k=0):
    """a flat piece, its corners as one who faces it sees them; c: how much light gets to it, or to each corner"""
    a = Art_of(art); u = uv or (a.x0, a.y0, a.x1, a.y1); n = unit(np.cross(np.subtract(br, bl), np.subtract(tl, bl))); q = [m.v(p, n, a, *w, (c[i] if np.ndim(c) else c), k) for i, (p, w) in enumerate(zip((bl, br, tr, tl), ((u[0], u[1]), (u[2], u[1]), (u[2], u[3]), (u[0], u[3]))))]; m.tri(q[0], q[1], q[2]); m.tri(q[0], q[2], q[3])
def front(m, art, x0, x1, y0, y1, z, uv=None, c=1., k=0): sheet(m, art, (x1, y0, z), (x0, y0, z), (x0, y1, z), (x1, y1, z), uv, c, k)
def behind(m, art, x0, x1, y0, y1, z, uv=None, c=1., k=0): sheet(m, art, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), uv, c, k)
def top(m, art, x0, x1, z0, z1, y0, y1=None, uv=None, c=1.): y1 = y0 if y1 is None else y1; sheet(m, art, (x1, y0, z0), (x0, y0, z0), (x0, y1, z1), (x1, y1, z1), uv, c)
def below(m, art, x0, x1, z0, z1, y0, y1=None, uv=None, c=1.):
    """an underside. What the bright ground throws up at it the game's light knows nothing of: its normals lean out to the open side, where there is as much light"""
    y1 = y0 if y1 is None else y1; k = len(m.N); sheet(m, art, (x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1), uv, c); m.N[k:] = [(0, -.35, -.94)] * (len(m.N) - k)
def side(m, art, x, z0, z1, y0, y1, way, uv=None, c=1.):   # (a wall across; way: 1, it faces +x)
    sheet(m, art, *(((x, y0, z1), (x, y0, z0), (x, y1, z0), (x, y1, z1)) if way > 0 else ((x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0))), uv, c)
def bar(m, a, b, w, art='steel', h=None, c=1., n=4):
    """a beam from a to b; n: 4 square, more: a tube"""
    a, b = A(a, float), A(b, float); d = unit(b - a); s = unit(np.cross(d, (0, 1, 0) if abs(d[1]) < .95 else (1, 0, 0))); u = np.cross(s, d); h = h or w; L = min(2.9, np.linalg.norm(b - a)); q = Art_of(art); T = np.arange(n + 1) / n * 2 * np.pi + (np.pi / 4 if n == 4 else 0); R = 1.41421 / 2 if n == 4 else .5
    for i in range(n):
        o = [s * np.cos(t) * w * R + u * np.sin(t) * h * R for t in (T[i], T[i + 1])]; nn = [unit(s * np.cos(t) + u * np.sin(t)) for t in ((T[i], T[i + 1]) if n > 4 else [(T[i] + T[i + 1]) / 2] * 2)]; k = [m.v(tuple(p + e), nn[j], q, x, y, c) for p, x in ((a, .05), (b, .05 + L)) for j, (e, y) in enumerate(zip(o, (.1, .4)))]; m.tri(k[0], k[1], k[3]); m.tri(k[0], k[3], k[2])
def block(m, x0, x1, y0, y1, z0, z1, art, c=1., faces='LRFBT', low=None, uv=None): m.box(x0, x1, y0, y1, z0, z1, art, uv, faces, c, low)
def drum(m, x, y, z, r, h, art, topart=None, n=14, c=1.):
    a = Art_of(art); T = np.linspace(0, 2 * np.pi, n + 1); g = [[m.v((x + r * np.cos(t), q, z + r * np.sin(t)), (np.cos(t), 0, np.sin(t)), a, a.x0 + (a.x1 - a.x0) * i / n, v, c) for i, t in enumerate(T)] for q, v in ((y, a.y0), (y + h, a.y1))]; m.grid(g)
    if topart: b = Art_of(topart); R = b.x1; o = m.v((x, y + h, z), (0, 1, 0), b, 0, 0, c); e = [m.v((x + r * np.cos(t), y + h, z + r * np.sin(t)), (0, 1, 0), b, R * np.cos(t), R * np.sin(t), c) for t in T]; [m.tri(o, e[i], e[i + 1]) for i in range(n)]
def rail(m, x0, x1, y, z, h=1., step=2., near=True):
    bar(m, (x0, y + h, z), (x1, y + h, z), .06, 'alu', n=6 if near else 4)
    if near: [bar(m, (x0, y + h * q, z), (x1, y + h * q, z), .025, 'alu') for q in (.25, .5, .75)]
    for x in np.arange(x0 + step / 2, x1, step): bar(m, (x, y, z), (x, y + h, z), .05, 'alu')
def seats(m, art, x0, n, y, z, pitch=.5, c=1.):
    """n seats side by side, folded: a back and a pan"""
    for k in range(n):
        a, b = x0 + k * pitch + .03, x0 + (k + 1) * pitch - .03; sheet(m, art, (b, y + .44, z + .30), (a, y + .44, z + .30), (a, y + .88, z + .42), (b, y + .88, z + .42), (0, .43, .46, .86), (c * .8, c * .8, c, c)); sheet(m, art, (b, y + .38, z - .02), (a, y + .38, z - .02), (a, y + .45, z + .32), (b, y + .45, z + .32), (0, 0, .46, .42), c)
        sheet(m, 'dark', (b, y + .16, z - .02), (a, y + .16, z - .02), (a, y + .38, z - .02), (b, y + .38, z - .02), None, c * .6)
def ledge(m, rows, x0, x1, y0, z0, deep, rise, art, lod, seat=None, c=1., far='rows'):
    """rows of steps going up and back: each its riser and its tread; seat(k, y, z): what stands on each"""
    a = Art_of(art); w = (x1 - x0)
    if lod == 2: sheet(m, far, (x1, y0, z0), (x0, y0, z0), (x0, y0 + rows * rise, z0 + rows * deep), (x1, y0 + rows * rise, z0 + rows * deep), None, c); return
    for k in range(rows):
        y, z = y0 + k * rise, z0 + k * deep; top(m, art, x0, x1, z, z + deep, y, None, (a.x0, 0, a.x0 + w, .85), (c, c, c * .72, c * .72)); front(m, art, x0, x1, y, y + rise, z + deep, (a.x0, .05, a.x0 + w, .05 + min(.8, rise)), (c * .55, c * .55, c * .9, c * .9))
        if seat: seat(k, y, z)

# ---- the pits: a bay 12 m long with two garages, its front at z = 0, the building 18 m deep
def pit(lod, open_=(1, 1), white=None, seed=0):
    m = Mesh(); near = lod == 0; R = np.random.default_rng(seed)
    if near:   # the garages
        for x in (-5.95, -.35, 5.25): block(m, x, x + .7, 0, 4.45, 0, .7, 'pier', .95, 'FLR', .7)
        for i, x0 in enumerate((-5.3, .35)):
            x1 = x0 + 4.95
            if not open_[i]: front(m, 'door', x0, x1, 0, 3.55, .3, None, (.6, .6, .5, .5)); continue
            block(m, x0, x1, 3.35, 3.62, .25, .6, 'grey', .5, 'FU')
        if any(open_):
            top(m, 'infloor', -6, 6, .3, 10, .02, None, None, (.7, .7, .55, .55)); below(m, 'inceil', -6, 6, .3, 10, 3.55, None, None, .7); front(m, 'inback', -6, 6, 0, 3.55, 10, None, .75); side(m, 'inwall', -5.9, .3, 10, 0, 3.55, 1, None, .75); side(m, 'inwall', 5.9, .3, 10, 0, 3.55, -1, None, .75)
            if not all(open_): s = 1 if open_[1] else -1; side(m, 'inwall', 0, .3, 10, 0, 3.55, s, None, .7)
            for i, x0 in enumerate((-5.3, .35)):   # (chests along the walls, tyres in stacks, a bench)
                if not open_[i]: continue
                w = -1 if i == 0 else 1; xw = w * 5.55
                for z in (3.2, 4.7, 6.2): side(m, 'chest', xw - w * .55, z, z + 1.4, .08, 1.08, -w, None, .85); block(m, min(xw, xw - w * .55), max(xw, xw - w * .55), .08, 1.1, z, z + 1.4, 'dark', .8, 'FT')
                for j in range(4):
                    for q in range(R.integers(2, 5)): drum(m, x0 + 1.1 + j * .8, .02 + q * .37, 9.2, .35, .355, 'tread', 'tyre', 12, .75)
                front(m, 'chest', x0 + 3.2, x0 + 4.6, .08, 1.08, 8.9, None, .8); block(m, x0 + 3.2, x0 + 4.6, .08, 1.1, 8.9, 9.6, 'dark', .8, 'LRT')
                bar(m, (x0 + 2.5, 3.0, 1.2), (x0 + 2.5, 3.0, 6.5), .09, 'alu', c=.8); [bar(m, (x0 + 1.2, 3.0, z), (x0 + 3.8, 3.0, z), .07, 'alu', c=.8) for z in (1.6, 4.4)]; [front(m, 'lamp', x0 + 1.3, x0 + 3.7, 2.93, 2.98, z, None, 1) for z in (1.55, 4.35)]
        for i, x0 in enumerate((-5.3, .35)):
            n = paint.NAME_W; cx = x0 + 2.47; block(m, cx - n / 2 - .04, cx + n / 2 + .04, 3.68, 4.32, -.16, .0, 'dark', .8, 'LRTU'); sheet(m, 'names', (cx + n / 2, 3.72, -.165), (cx - n / 2, 3.72, -.165), (cx - n / 2, 4.28, -.165), (cx + n / 2, 4.28, -.165), (0, 0, n, .55), .95, 7)
        for x in (-5.6, 0, 5.6): [front(m, 'digits', x + .0 + d * .15 - .15 + .0, x + d * .15, 2.12, 2.48, -.012, (.012, .01, .088, .19), 1, p) for d, p in ((0, 1), (1, 2))]
        front(m, 'lintel', -6, 6, 3.55, 4.45, -.02, None, (.85, .85, .6, .6))
    else:
        for i, (x0, x1) in enumerate(((-6, 0), (0, 6))): front(m, 'inback' if open_[i] else 'door', x0 + .4, x1 - .4, 0, 3.55, .3, (3, 0, 9, 3.55) if open_[i] else None, .5)
        for x in (-6, -.4, 5.6): front(m, 'pier', x, x + .4 + (x == -.4) * .4, 0, 3.6, 0, None, .9)
        front(m, 'lintel', -6, 6, 3.55, 4.45, -.02, None, .8); [front(m, 'names', cx - 1.45, cx + 1.45, 3.7, 4.3, -.1, (0, 0, paint.NAME_W, .55), .95, 7) for cx in (-2.83, 2.82)]
    # the first terrace: out over the pit lane, four rows
    below(m, 'soffit', -6, 6, -5.2, 0, 4.75, 4.45, None, (.62, .62, .45, .45)); front(m, 'fascia', -6, 6, 4.75, 5.55, -5.2); top(m, 'white', -6, 6, -5.2, -5.08, 5.55); behind(m, 'white', -6, 6, 4.95, 5.55, -5.08, None, .7)
    seat = (lambda k, y, z: seats(m, 'seat', -5.0 if k % 2 else -5.25, 21, y, z + .35)) if near else (lambda k, y, z: front(m, 'bluerows', -5.2, 5.2, y + .1, y + .85, z + .6, None, .8)) if lod == 1 else None
    ledge(m, 4, -6, 6, 4.95, -5.08, .85, .36, 'step', lod, seat, far='bluerows'); top(m, 'step', -6, 6, -1.68, 0, 6.39, None, None, (.85, .85, .6, .6))
    if lod < 2: rail(m, -6, 6, 5.55, -5.14, .5, 2, near)
    if near: rail(m, -6, 6, 6.39, -1.62, 1., 2, near)
    front(m, 'glass1', -6, 6, 6.39, 9.35, 0, None, (.95, .95, .75, .75))
    # the second: two rows, over the first's glass
    below(m, 'soffit', -6, 6, -3.4, 0, 9.75, 9.35, None, (.62, .62, .45, .45)); front(m, 'fascia2', -6, 6, 9.75, 10.45, -3.4); top(m, 'white', -6, 6, -3.4, -3.28, 10.45); behind(m, 'white', -6, 6, 9.95, 10.45, -3.28, None, .7); ledge(m, 2, -6, 6, 9.95, -3.28, .85, .36, 'step', lod, seat, far='bluerows'); top(m, 'step', -6, 6, -1.58, .8, 10.67, None, None, (.85, .85, .6, .6))
    if lod < 2: rail(m, -6, 6, 10.45, -3.34, .5, 2, near)
    front(m, 'glass2', -6, 6, 10.67, 13.6, .8, None, (.9, .9, .65, .65))
    if white:   # (a stretch without windows, a little out from the glass)
        x0, x1 = white
        for y0, y1, z in ((6.39, 9.4, -.35), (10.67, 13.8, .45)): front(m, 'wall', x0, x1, y0, y1, z, (0, 0, x1 - x0, 3.2), (.95, .95, .75, .75)); side(m, 'white', x0, z, z + .4, y0, y1, -1, None, .8); side(m, 'white', x1, z, z + .4, y0, y1, 1, None, .8)
    # the roof: a deep white edge that thins to its lip
    S = [(.8, 13.6), (-4.9, 14.55), (-5.75, 14.75), (-5.9, 14.86), (-5.75, 14.98), (-4.8, 15.1), (0, 15.3)]
    below(m, 'soffit', -6, 6, -4.9, .8, 14.55, 13.6, None, (.75, .75, .5, .5))
    for (z0, y0), (z1, y1) in zip(S[1:], S[2:]):
        n = unit((0, -(z1 - z0) if y1 > y0 else 1, (y1 - y0))); n = unit((0, (z1 - z0), -(y1 - y0))); q = [m.v(p, n, 'white', u, v, .8 if y1 < 14.8 else 1) for p, u, v in (((6, y0, z0), .05, .1), ((-6, y0, z0), 2.9, .1), ((-6, y1, z1), 2.9, .4), ((6, y1, z1), .05, .4))]; m.tri(q[0], q[1], q[2]); m.tri(q[0], q[2], q[3])
    top(m, 'roof', -6, 6, 0, 18, 15.3, 15.0); behind(m, 'back', -6, 6, 0, 15.0, 18)
    if lod < 2:   # what stands on it
        block(m, -6, 6, 15.0, 15.5, 17.8, 18.02, 'white', 1, 'FT')
        for _ in range(R.integers(1, 4)):
            x, z, w, h = R.uniform(-4.4, 2), R.uniform(5, 13), R.choice([2.2, 3]), R.uniform(1.2, 1.7); block(m, x, x + w, 15.35, 15.35 + h, z, z + 2, 'ac', 1, 'LRFB', .6); top(m, 'actop', x, x + w, z, z + 2, 15.35 + h); near and [bar(m, (x + q, 15.0, z + .1), (x + q, 15.4, z + 1.9), .12, 'grey') for q in (.2, w - .2)]
        if near and seed % 2: bar(m, (-6, 15.55, 14.2), (6, 15.55, 14.2), .45, 'alu', c=.9)
    return m
def pit_end(lod, way):
    """the building's end: its wall and the terraces' sides; way: 1, it looks to +x"""
    m = Mesh(); w = lambda pts, art='clad', uv=(0, 0), c=1.: m.slab(pts, .0, .12, art, uv, way, c, c * .75)
    w([(0, 0), (18, 0), (18, 15.3), (0, 15.3)], uv=(-2, 0) if 0 else (0, 0)) if 0 else None
    for z0, z1 in ((0, 9), (9, 18)): side(m, 'clad', way * .1, z0, z1, 0, 15.2, way, (0, 0, 9, 15.2), (.8, .8, 1, 1))
    front(m, 'white', min(0, way * .1), max(0, way * .1), 0, 15.2, 0); behind(m, 'white', min(0, way * .1), max(0, way * .1), 0, 15.2, 18)
    for P in ([(-5.2, 4.75), (-5.2, 5.55), (-4.6, 5.75), (-1.7, 7.1), (0, 7.4), (0, 4.45)], [(-3.4, 9.75), (-3.4, 10.45), (-1.6, 11.5), (.8, 11.7), (.8, 9.35)], [(.8, 13.6), (-4.9, 14.55), (-5.9, 14.86), (-4.8, 15.1), (0, 15.3), (.8, 15.3)]): m.slab(P, .0, .1, 'wall', (6, 0), way, .95) if 0 else plate(m, P, way)
    return m
def plate(m, P, way):
    a = Art_of('wall'); z = np.mean([p[0] for p in P]); y = np.mean([p[1] for p in P]); y0 = min(p[1] for p in P); o = m.v((way * .1, y, z), (way, 0, 0), a, 6 + z, y - y0, .95); r = [m.v((way * .1, q, p), (way, 0, 0), a, 6 + p, min(3.5, q - y0), .95) for p, q in P]
    for k in range(len(P)): m.tri(o, r[k], r[(k + 1) % len(P)])
def tower(lod):
    """race control: 14 m square at the end of the pits, its glass room over the building's roof"""
    m = Mesh(); X, Z0, Z1 = 7, -2, 13
    for y0, y1, art in ((0, 4.4, 'wall'), (4.4, 8.4, 'wall'), (8.4, 12.4, 'wall'), (12.4, 16, 'wall')):
        for f, *a in ((front, -X, X, y0, y1, Z0), (behind, -X, X, y0, y1, Z1)): f(m, art, *a, (0, 0, 12, 3.6), (.8, .8, 1, 1) if y0 == 0 else 1.)
        side(m, art, X, Z0, Z1, y0, y1, 1, (0, 0, 12, 3.6)); side(m, art, -X, Z0, Z1, y0, y1, -1, (0, 0, 12, 3.6))
    for y in (1.0, 5.4, 9.4): front(m, 'glass1', -5.6, 5.6, y, y + 2.7, Z0 - .04, (0, 0, 10.5, 3), .9)
    for y in (5.4, 9.4): side(m, 'glass2', X + .04, 0, 11, y, y + 2.7, 1, (0, 0, 10, 3), .9); side(m, 'glass2', -X - .04, 0, 11, y, y + 2.7, -1, (0, 0, 10, 3), .9)
    # the room: leaning glass all round, wider at its top; a white brim over it, a gallery round its foot
    G, H = (X + .3, Z0 - .5, Z1 + .3), (X + 1.0, Z0 - 1.3, Z1 + 1.0); y0, y1 = 16.6, 19.7; cor = lambda g, y: ((g[0], y, g[1]), (-g[0], y, g[1]), (-g[0], y, g[2]), (g[0], y, g[2])); a, b = cor(G, y0), cor(H, y1)
    for i in range(4): j = (i + 1) % 4; sheet(m, 'control', a[i], a[j], b[j], b[i], None, (1, 1, .75, .75))
    block(m, -X - 1.2, X + 1.2, 16, 16.6, Z0 - 1.9, Z1 + 1.4, 'white', 1, 'LRFBTU', .8); block(m, -X - 2, X + 2, 19.7, 20.25, Z0 - 2.4, Z1 + 1.8, 'white', 1, 'LRFBU', .85); top(m, 'roof', -X - 2, X + 2, Z0 - 2.4, Z1 + 1.8, 20.25); front(m, 'controls', -6, 6, 13.6, 14.5, Z0 - .12, None, 1); block(m, -6, 6, 13.6, 14.5, Z0 - .12, Z0, 'dark', .8, 'LRTU')
    if lod < 2:
        for x0, x1, z0, z1 in ((-X - 1.1, X + 1.1, Z0 - 1.8, Z0 - 1.8), (-X - 1.1, -X - 1.1, Z0 - 1.8, Z1 + 1.3), (X + 1.1, X + 1.1, Z0 - 1.8, Z1 + 1.3)):
            n = 9
            for q in (1., .5) if lod == 0 else (1.,): bar(m, (x0, 16.6 + q, z0), (x1, 16.6 + q, z1), .05, 'alu')
            for t in np.linspace(0, 1, n): bar(m, (x0 + (x1 - x0) * t, 16.6, z0 + (z1 - z0) * t), (x0 + (x1 - x0) * t, 17.6, z0 + (z1 - z0) * t), .045, 'alu')
        block(m, -3, .2, 20.25, 21.8, 3, 5, 'ac', 1, 'LRFB', .6); top(m, 'actop', -3, .2, 3, 5, 21.8); [bar(m, (x, 20.2, 8), (x, 20.2 + h, 8), .08, 'grey', n=6) for x, h in ((3, 6), (4.2, 4.2), (5.4, 7.5))]; [bar(m, (5.4 - .6, 20.2 + q, 8), (5.4 + .6, 20.2 + q, 8), .04, 'grey') for q in (5.2, 6, 6.8)]; drum(m, 0, 20.3, 9, .9, .5, 'white', None, 16)
        bar(m, (-5, 20.2, 0), (-5, 27, 0), .1, 'alu', n=6); sheet(m, 'red', (-5, 25.4, 0), (-2.9, 25.3, .3), (-2.9, 26.6, .3), (-5, 26.8, 0)); sheet(m, 'red', (-2.9, 25.3, .29), (-5, 25.4, -.01), (-5, 26.8, -.01), (-2.9, 26.6, .29))
    return m

# ---- the main stand: a bay 10 m long, its front wall at z = 0
ROWS, DEEP, RISE = 17, .82, .5
def roof_at(x, z): t = (27.5 - z) / 20.5; return 21.2 + 4.6 * t ** .85 - 1.15 * (1 - (x / 5) ** 2) * min(1, t * 1.6) if t > 0 else 21.2
def stand(lod, seed=0):
    m = Mesh(); near = lod == 0
    front(m, 'front', -5, 5, 0, 1.5, 0, None, (.75, .75, 1, 1)); top(m, 'step', -5, 5, 0, .9, 1.3, None, (0, 0, 10, .9)); 
    if lod < 2: rail(m, -5, 5, 1.5, .06, .55, 2.5, near)
    def bench(k, y, z):
        top(m, 'bench', -4.0, 0.5, z + .42, z + .72, y + .44, None, (0, 0, 4.5, .32)); top(m, 'bench', .5, 5, z + .42, z + .72, y + .44, None, (0, 0, 4.5, .32)); front(m, 'bench', -4, 5, y + .39, y + .44, z + .42, (0, 0, 5, .05), .8)
        if near: [bar(m, (x, y, z + .57), (x, y + .42, z + .57), .05, 'alu', c=.6) for x in (-3.8, -1.6, .6, 2.8, 4.8)]
    ledge(m, 8, -5, 5, 1.3, .9, .8, .36, 'tier', lod, bench, c=.95); y = 1.3 + 8 * .36; z = .9 + 8 * .8; top(m, 'under', -5, 5, z, 27, y, None, None, (.5, .5, .2, .2))
    if near: steps(m, 8, 1.3, .9, .8, .36)
    # what is under the upper tier: dark, its columns, its sloping beams
    y0, z0 = 7.0, 11.4; y1, z1 = y0 + ROWS * RISE, z0 + ROWS * DEEP; below(m, 'under', -5, 5, z0 - .9, z1, y0 - 1.0, y1 - 1.1, None, (.5, .5, .3, .3)); front(m, 'under', -5, 5, y, y1 - 1, 26.5, (0, 0, 10, 10), .28)
    if lod < 2: bar(m, (-5, y, 12.6), (-5, y0 - .6, 12.6), .7, 'grey', c=.6); bar(m, (-5, y0 - 1.1, z0 - .8), (-5, y1 - 1.3, z1), .6, 'grey', .8, .45); bar(m, (-5, y, 19), (-5, 10.5, 19), .7, 'grey', c=.4)
    front(m, 'parapet', -5, 5, y0 - 1.05, y0 + .75, z0 - .9); top(m, 'white', -5, 5, z0 - .9, z0 - .75, y0 + .75); behind(m, 'white', -5, 5, y0, y0 + .75, z0 - .75, None, .6); top(m, 'step', -5, 5, z0 - .75, z0, y0, None, (0, 0, 10, .9), .8)
    if lod < 2: rail(m, -5, 5, y0 + .75, z0 - .82, .4, 2.5, near)
    s = (lambda k, y, z: seats(m, 'redseat', -4, 18, y, z + .32, c=1 - .35 * k / ROWS)) if near else (lambda k, y, z: front(m, 'rows', -4, 5, y + .1, y + .88, z + .6, None, .95 - .35 * k / ROWS))
    ledge(m, ROWS, -5, 5, y0, z0, DEEP, RISE, 'tier', lod, s, c=.85)
    if near: steps(m, ROWS, y0, z0, DEEP, RISE); [bar(m, (-4.02, y0 + k * RISE, z0 + k * DEEP), (-4.02, y0 + k * RISE + .95, z0 + k * DEEP), .05, 'alu', c=.8) for k in range(1, ROWS, 2)]; bar(m, (-4.02, y0 + RISE + .95, z0 + DEEP), (-4.02, y0 + (ROWS - 2) * RISE + .95, z0 + (ROWS - 2) * DEEP), .06, 'alu', c=.8, n=6)
    # boxes at its top, the wall behind
    front(m, 'suite', -5, 5, y1, y1 + 4.7, z1 + .4, None, (.7, .7, .55, .55)); top(m, 'step', -5, 5, z1, z1 + .4, y1, None, None, .5); below(m, 'soffit', -5, 5, z1 + .4, 33, y1 + 4.7, None, None, .5); top(m, 'roof', -5, 5, z1 + .4, 33, y1 + 4.9, None, (0, 0, 10, 8)); front(m, 'white', -5, 5, y1 + 4.7, y1 + 4.9, z1 + .4, None, .7); behind(m, 'standback', -5, 5, 0, y1 + 4.9, 33, None, (.8, .8, 1, 1))
    # the roof: a sail from arm to arm, hollow between them, seen from both sides
    nx, nz = (12, 10) if near else (6, 5) if lod == 1 else (2, 2); f = lambda x, t: (x, 7 + 2.6 * (1 - (x / 5) ** 2) + t * (20.5 - 2.6 * (1 - (x / 5) ** 2)))
    for up in (1, -1):
        g = []
        for t in np.linspace(0, 1, nz + 1):
            r = []
            for x in np.linspace(-5, 5, nx + 1): _, z = f(x, t); y = roof_at(x, z); e = .05; n = unit((roof_at(max(-5, x - e), z) - roof_at(min(5, x + e), z), 2 * e, roof_at(x, z - e) - roof_at(x, z + e))) * up; r.append(m.v((x, y - (.03 if up < 0 else 0), z), n * up, 'sail', x + 5, 21 * t, 1 if up > 0 else .8 - .2 * t))
            g.append(r)
        k = len(m.I); m.grid(g)
        if up < 0: m.I[k:] = [i for q in range(k, len(m.I), 3) for i in (m.I[q], m.I[q + 2], m.I[q + 1])]   # (the sun comes through the cloth: from below it is lit as its top is)
    # an arm at x = -5: three tubes to a tip, laced; its mast, its tie, lamps along it
    tip, foot = A((-5, 25.55, 7.3)), A((-5, 21.0, 27.2)); tube = 8 if near else 4; P = lambda t: tip + (foot - tip) * t - (0, 0, 0); T = lambda t: A((-5, roof_at(-5, tip[2] + (foot[2] - tip[2]) * t) - .12, tip[2] + (foot[2] - tip[2]) * t)); lowc = lambda t, s: T(t) + A((s * .55 * min(1, t * 3), -1.9 * np.sin(np.pi * min(1, .12 + t * .75)) * min(1, t * 4), 0))
    K = np.linspace(0, 1, 9 if near else 5)
    for a, b in zip(K, K[1:]):
        bar(m, T(a), T(b), .2, 'white', c=.85, n=tube)
        for s in (-1, 1) if lod < 2 else (0,):
            bar(m, lowc(a, s), lowc(b, s), .16, 'white', c=.75, n=tube)
            if near: bar(m, T(b), lowc(b, s), .08, 'white', c=.75); bar(m, T(a), lowc(b, s), .08, 'white', c=.75)
        if near: bar(m, lowc(b, -1), lowc(b, 1), .07, 'white', c=.7)
    if lod < 2:
        bar(m, (-5, y1, 26.9), (-5, 24.6, 27.4), .4, 'white', n=tube); bar(m, (-5, 24.5, 27.4), (-5, 20.6, 32.6), .1, 'white', n=tube); bar(m, (-5, 24.5, 27.4), T(.45), .08, 'white')
        for t in (.12, .4): p = lowc(t, 0); block(m, p[0] - .5, p[0] + .5, p[1] - .55, p[1] - .15, p[2] - .2, p[2] + .15, 'dark', .8, 'LRBT'); sheet(m, 'lamp', p + (.45, -.52, -.2), p + (-.45, -.52, -.2), p + (-.45, -.18, -.21), p + (.45, -.18, -.21))
    return m
def steps(m, rows, y0, z0, deep, rise):
    for k in range(rows): y, z = y0 + k * rise, z0 + k * deep; block(m, -4.95, -4.05, y, y + rise / 2, z + deep / 2, z + deep, 'stairs', .9, 'FT')
def stand_end(lod, way):
    """its end: a white wall at the back, the tiers' sides"""
    m = Mesh(); y1, z1 = 7 + ROWS * RISE, 11.4 + ROWS * DEEP; x = way * .1
    for z0, z2 in ((z1 - 1.5, 33.1),): side(m, 'clad', x, z0, z2, 0, 15.5, way, (0, 0, z2 - z0, 15.5), (.8, .8, 1, 1)); side(m, 'clad', x, z0, z2, 15.5, y1 + 7.5, way, (0, 0, z2 - z0, y1 - 8)); front(m, 'white', min(0, x), max(0, x), 0, y1 + 7.5, z0)
    for P in ([(0, 0), (0, 1.5), (.9, 1.75), (7.3, 4.6), (7.3, 0)], [(7.3, 0), (7.3, 4.18), (z1 - 1.5, 4.18), (z1 - 1.5, 0)], [(10.5, 5.95), (10.5, 7.75), (11.4, 7.9), (z1, y1 + .9), (z1, y1 - 1.1)]): plate2(m, P, x, way)
    if lod < 2: bar(m, (0, y1 + 7.4, 27.4), (0, 24.6, 27.4), .4, 'white')
    return m
def plate2(m, P, x, way):
    a = Art_of('clad'); z = np.mean([p[0] for p in P]); y = np.mean([p[1] for p in P]); uv = lambda p, q: (min(13.9, max(.1, (p - P[0][0]) * .9)), min(15.9, max(.1, q))); o = m.v((x, y, z), (way, 0, 0), a, *uv(z, y), .9); r = [m.v((x, q, p), (way, 0, 0), a, *uv(p, q), .9) for p, q in P]
    for k in range(len(P)): m.tri(o, r[k], r[(k + 1) % len(P)])

# ---- beside the track: a bay 12 m long each. The pit wall: its painted face at z = 0, the team's walk behind it; the fence before the stands, its top bent in over its wall (kern/sited.h raceway hangs the nets on both)
NET_Y, NET_TOP, LIP = 1.1, 3.5, (4.05, -.55)   # (m: a net's foot and head; how high and how far out the fence's bent top ends)
def pitwall(lod, boards):
    m = Mesh(); near = lod == 0; X = 6
    front(m, boards, -X, X, 0, 1.1, 0, None, (.8, .8, 1, 1)); top(m, 'white', -X, X, 0, .35, 1.1); behind(m, 'wallback', -X, X, 0, 1.1, .35, None, (.7, .7, .95, .95))
    if lod == 2: return m
    for x in np.arange(-X + 1, X, 2.): bar(m, (x, 1.1, .2), (x, NET_TOP, .2), .07 if near else .09, 'steel', n=6 if near else 4)
    for y in (NET_TOP, 2.3, 1.2) if near else (NET_TOP,): bar(m, (-X, y, .2), (X, y, .2), .045 if near else .07, 'steel')
    block(m, -X, X, 0, .28, .35, 1.5, 'chequer', .9, 'BT'); front(m, 'yellow', -X, X, .24, .285, 1.44, None, .9) if 0 else None
    if near:
        for x in np.arange(-X + 1, X, 2.): block(m, x - .09, x + .09, 1.1, 1.13, .1, .3, 'dark', .8, 'LRFBT')
    return m
def perch(lod):
    """where a team sits at the pit wall: desks and screens to the track, stools, a roof in the team's colour"""
    m = Mesh(); near = lod == 0; X = 2.5; z0, z1 = .5, 2.0
    block(m, -X, X, .28, .42, z0, z1, 'chequer', .9, 'LRFBT')
    for x in (-X + .06, X - .06): bar(m, (x, .4, z1 - .1), (x, 2.75, z1 - .1), .1, 'dark'); bar(m, (x, .4, z0 + .1), (x, 2.75, z0 + .1), .1, 'dark')
    block(m, -X - .15, X + .15, 2.75, 3.15, z0 - .1, z1 + .35, 'chest', .95, 'LRFT', None, (0, .1, 1.4, .3)); below(m, 'dark', -X - .15, X + .15, z0 - .1, z1 + .35, 2.75, None, None, .6)
    n = paint.NAME_W * .62; h = .36; sheet(m, 'names', (-n / 2, 2.77, z1 + .36), (n / 2, 2.77, z1 + .36), (n / 2, 2.77 + h, z1 + .36), (-n / 2, 2.77 + h, z1 + .36), (0, 0, paint.NAME_W, .55), .95, 7); behind(m, 'chest', -X - .15, X + .15, 2.75, 3.15, z1 + .35, (0, .1, 1.4, .3), .95)
    if lod == 2: return m
    block(m, -X + .1, X - .1, 1.0, 1.08, z0 + .05, z0 + .55, 'dark', .9, 'LRFBTU'); behind(m, 'dark', -X + .1, X - .1, .42, 1.0, z0 + .12, None, .5); front(m, 'chest', -X + .1, X - .1, .42, 1.0, z0 + .05, (0, .1, 1.4, .3), .8)
    behind(m, 'screens', -X + .2, X - .2, 1.15, 1.95, z0 + .22, None, 1); block(m, -X + .2, X - .2, 1.13, 1.97, z0 + .12, z0 + .215, 'dark', .8, 'LRFTU')
    if near:
        for x in (-1.8, -.6, .6, 1.8): bar(m, (x, .42, z1 - .55), (x, .98, z1 - .55), .06, 'alu', n=6); drum(m, x, .98, z1 - .55, .19, .08, 'rubber', None, 10); top(m, 'rubber', x - .14, x + .14, z1 - .69, z1 - .41, 1.062); bar(m, (x, 1.35, z1 - .38), (x, 1.06, z1 - .4), .3, 'rubber', .04)
        for x in (-1.2, .1, 1.3): block(m, x, x + .3, 1.08, 1.12, z0 + .33, z0 + .5, 'grey', .9, 'LRBT')
        bar(m, (X - .3, 3.15, z0 + .3), (X - .3, 4.6, z0 + .3), .03, 'steel'); bar(m, (X - .7, 3.15, z0 + .5), (X - .7, 4.1, z0 + .5), .03, 'steel'); drum(m, -X + .8, 3.15, z0 + .7, .28, .22, 'white', None, 12)
        bar(m, (-X, .42 + .95, z1 - .03), (-X + 1.6, .42 + .95, z1 - .03), .04, 'alu') if 0 else None
    return m
def fence(lod, boards):
    m = Mesh(); near = lod == 0; X = 6
    front(m, boards, -X, X, 0, 1.0, 0, None, (.8, .8, 1, 1)); top(m, 'white', -X, X, 0, .3, 1.0); behind(m, 'wallback', -X, X, 0, 1.0, .3, None, (.7, .7, .95, .95))
    if lod == 2: return m
    n = 8 if near else 4
    for x in np.arange(-X + 1.5, X, 3.):
        bar(m, (x, 0, .42), (x, NET_TOP, .42), .12, 'steel', n=n); bar(m, (x, NET_TOP - .03, .43), (x, LIP[0], LIP[1] + .42), .1, 'steel', n=n)
        if near: block(m, x - .16, x + .16, 0, .03, .26, .58, 'steel', .7, 'LRFBT'); bar(m, (x, 1.6, .42), (x, .02, 1.25), .07, 'steel', n=6)
    for y, z in ((1.12, .42), (1.7, .42), (2.3, .42), (2.9, .42), (NET_TOP, .42), LIP) if near else ((NET_TOP, .42), LIP): z = z + .42 if z < 0 else z; bar(m, (-X, y, z - .07), (X, y, z - .07), .028 if near else .06, 'steel')
    return m
# ---- over the start line, z from the middle of the track: two posts, a box of trusses, the start's lights hung under it (which of them shine: kern/sited.h)
G0, G1, GY0, GY1, LAMP_Z, LAMP_Y = -12.2, 12.75, 6.7, 8.5, (-3., -1.5, 0., 1.5, 3.), (5.62, 6.02, 6.42)
# ---- what closes a road: plastic barriers filled with water, 2 m long, linked end to end; a board with arrows on its feet
def barrier(lod):
    """moulded: a broad foot with two slots for a fork, sides that lean in, a rib along the top. The same from both sides"""
    m = Mesh(); near = lod == 0; X = .985; P = [(.3, 0), (.3, .2), (.24, .27), (.13, .82), (.13, .93), (.1, .98)]; a = Art_of('moulded'); d = np.r_[0, np.cumsum([np.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(P, P[1:])])]; d *= a.y1 / d[-1]
    if lod == 2: P, d = [P[0], P[2], P[5]], d[[0, 2, 5]]
    for b in (-1, 1):
        for (p, u), (q, v) in zip(zip(P, d), zip(P[1:], d[1:])): sheet(m, a, (-X * b, p[1], p[0] * b), (X * b, p[1], p[0] * b), (X * b, q[1], q[0] * b), (-X * b, q[1], q[0] * b), (0, u, 2, v), (.6 if u == 0 else .95, .6 if u == 0 else .95, 1, 1))
    top(m, 'moulded', -X, X, -P[-1][0], P[-1][0], P[-1][1], None, (0, 1.0, 2, 1.08))
    if lod == 2: return m
    for x, w in ((-X, -1), (X, 1)):
        for (z0, y0), (z1, y1) in zip(P, P[1:]): k = [(x, y0, z0), (x, y0, -z0), (x, y1, -z1), (x, y1, z1)]; sheet(m, 'moulded', *(k if w > 0 else [k[1], k[0], k[3], k[2]]), (.05, .3, .5, .45), .6)
    if near:
        for x in (-.55, .55): block(m, x - .13, x + .13, .03, .13, -.304, .304, 'dark', .35, 'FB')
        for x in (-.6, .6): drum(m, x, .97, 0, .045, .035, 'dark', None, 8); bar(m, (x, 1.0, 0), (x, 1.012, 0), .07, 'dark', n=6)
        for y in (.33, .7): bar(m, (X - .04, y, 0), (X + .05, y, 0), .13, 'dark', h=.05)
    return m
def arrows(lod, way):
    """three arrows on a board 3.6 m wide, over the barriers' tops: read by one who comes to it, pointing to his left (way 1) or right"""
    m = Mesh(); near = lod == 0; X, y0, y1 = 1.8, 1.05, 1.95; u = (0, 0, 3.6, .9) if way < 0 else (3.6, 0, 0, .9)
    front(m, 'arrows', -X, X, y0, y1, 0, u); behind(m, 'grey', -X, X, y0, y1, .04, None, .8)
    if lod == 2: return m
    top(m, 'grey', -X, X, 0, .04, y1); [side(m, 'grey', x, 0, .04, y0, y1, w) for x, w in ((-X, -1), (X, 1))]
    for x in (-1.2, 1.2):
        bar(m, (x, 0, .08), (x, y1 - .08, .08), .06, 'steel'); bar(m, (x, .04, -.1), (x, .04, .75), .07, 'steel'); bar(m, (x, 1.2, .1), (x, .06, .7), .04, 'steel')
        if near: block(m, x - .2, x + .2, .07, .2, .42, .72, 'rubber', .8, 'LRFBT')
    return m

def gantry(lod):
    m = Mesh(); near = lod == 0; w = .55; art = lambda x, way: side(m, 'title', x, -11, 11, GY0 + .05, GY1 - .05, way)
    for z in (G0, G1):
        for a, b in ((-w, -w), (w, -w), (-w, w), (w, w)) if lod < 2 else ((0, 0),): bar(m, (a * .8, 0, z + b * .55), (a * .8, GY1, z + b * .55), .16 if lod < 2 else .7, 'steel', n=8 if near else 4)
        if near:
            for y in np.arange(.3, GY1 - .9, .95): s = 1 if round(y / .95) % 2 else -1; [bar(m, (-w * .8 * s, y, z + q * w * .55), (w * .8 * s, y + .95, z + q * w * .55), .06, 'steel') for q in (-1, 1)]; [bar(m, (q * w * .8, y, z - w * .55 * s), (q * w * .8, y + .95, z + w * .55 * s), .06, 'steel') for q in (-1, 1)]
        block(m, -.8, .8, 0, .35, z - .6, z + .6, 'pier', .9, 'LRFBT', None, (0, 3, .8, 3.4))
    if lod < 2:
        for x in (-w, w):
            for y in (GY0, GY1): bar(m, (x, y, G0), (x, y, G1), .13, 'steel', n=8 if near else 4)
        Z = np.linspace(G0, G1, 20)
        if near: [(bar(m, (-w, GY1 if i % 2 else GY0, a), (w, GY1 if i % 2 else GY0, b), .05, 'steel'), bar(m, (-w, GY0 if i % 2 else GY1, a), (-w, GY1 if i % 2 else GY0, b), .06, 'steel'), bar(m, (w, GY0 if i % 2 else GY1, a), (w, GY1 if i % 2 else GY0, b), .06, 'steel')) for i, (a, b) in enumerate(zip(Z, Z[1:]))]
    art(-w - .1, -1); art(w + .1, 1); top(m, 'dark', -w - .1, w + .1, -11, 11, GY1 - .05); below(m, 'dark', -w - .1, w + .1, -11, 11, GY0 + .05, None, None, .5)
    for z in LAMP_Z:
        x0, x1 = -w - .12, -w + .12; block(m, x0, x1, 5.38, 6.68, z - .62, z + .62, 'dark', .8, 'RFBTU'); side(m, 'startlamps', x0, z - .62, z + .62, 5.38, 6.68, -1)
        if near: [bar(m, (x0, y + .16, z + q), (x0 - .2, y + .15, z + q), .3, 'dark', .015) for y in LAMP_Y for q in (-.3, .3)]; [bar(m, (-w, 6.6, z + q), (-w, GY0 + .1, z + q), .06, 'steel') for q in (-.4, .4)]
    return m
# ---- a floodlight, its lamps to -z; the big screen, its face at z = 0 (kern/sited.h draws what is on it)
MAST_H = 21.
def mast(lod):
    m = Mesh(); near = lod == 0; H = MAST_H; n = 10 if near else 6 if lod == 1 else 3
    for a, b, w in ((0, 7, .52), (7, 14, .42), (14, H, .32)) if lod < 2 else ((0, H, .4),): bar(m, (0, a, 0), (0, b, 0), w, 'steel', n=n)
    if lod < 2: block(m, -.6, .6, 0, .75, -.6, .6, 'pier', .9, 'LRFBT', None, (0, 3, .8, 3.4))
    if near: drum(m, 0, .75, 0, .34, .1, 'dark', None, 10); block(m, -.13, .13, 1.4, 2.2, -.33, -.2, 'dark', .8, 'LRFTU')
    t = np.array((0, -.5, -.866)); u = np.array((0, .866, -.5))
    for j, y in enumerate((H - .3, H - 1.5)):
        bar(m, (-2.3, y, -.25), (2.3, y, -.25), .14, 'steel', n=6 if near else 4)
        for i in range(4):
            c = np.array((-1.8 + i * 1.2, y - .1, -.42)); r = lambda a, b, d: tuple(c + np.array((a, 0, 0)) + u * b + t * d)
            sheet(m, 'floodlamp', r(.47, -.42, .12), r(-.47, -.42, .12), r(-.47, .42, .12), r(.47, .42, .12))
            if lod < 2:
                sheet(m, 'dark', r(-.47, -.42, -.12), r(.47, -.42, -.12), r(.47, .42, -.12), r(-.47, .42, -.12), None, .8)
                for q in (-1, 1): sheet(m, 'dark', *([r(.47, .42 * q, .12), r(-.47, .42 * q, .12), r(-.47, .42 * q, -.12), r(.47, .42 * q, -.12)][::q]), None, .8); sheet(m, 'dark', *([r(.47 * q, -.42, -.12), r(.47 * q, -.42, .12), r(.47 * q, .42, .12), r(.47 * q, .42, -.12)][::q]), None, .7)
    if lod < 2: bar(m, (0, H - 1.6, -.1), (0, H + .1, -.1), .3, 'steel', n=n)
    if near: block(m, -2.2, 2.2, H - 2.5, H - 2.44, -.3, .6, 'chequer', .9, 'LRFBTU'); [bar(m, (-2.2, H - 2.44 + q, .6), (2.2, H - 2.44 + q, .6), .04, 'alu') for q in (.5, 1.)]; [bar(m, (x, H - 2.44, .6), (x, H - 1.44, .6), .04, 'alu') for x in (-2.2, -.7, .7, 2.2)]; [bar(m, (q, .8, .3), (q, H - 2.4, .24), .035, 'alu') for q in (-.18, .18)]; [bar(m, (-.18, y, .3), (.18, y, .3), .03, 'alu') for y in np.arange(2.5, H - 2.4, .6)]
    return m
SCREEN = (12.8, 7.2, 4.6)   # (m: wide, high, its foot)
def screen(lod):
    m = Mesh(); near = lod == 0; W, H, Y = SCREEN; X = W / 2
    block(m, -X - .3, X + .3, Y - .3, Y + H + .3, .06, 1.0, 'dark', .9, 'LRTU'); front(m, 'dark', -X - .3, X + .3, Y - .3, Y + H + .3, .06, None, .9); behind(m, 'screenback', -X - .3, X + .3, Y - .3, Y + H + .3, 1.0)
    block(m, -X - .3, X + .3, Y + H + .3, Y + H + 1.5, .1, .4, 'dark', .9, 'LRBT'); front(m, 'screentop', -X - .3, X + .3, Y + H + .3, Y + H + 1.5, .1)
    for x in (-4.2, 4.2):
        for z in (.75, 2.6) if lod < 2 else (.75,): bar(m, (x, 0, z), (x, Y + H * (.9 if z < 1 else .5), z), .3 if z < 1 else .22, 'steel', n=8 if near else 4)
        if lod < 2: bar(m, (x, Y + H * .5, 2.6), (x, Y + H * .85, 1.0), .18, 'steel'); block(m, x - .7, x + .7, 0, .5, .1, 3.2, 'pier', .9, 'LRFBT', None, (0, 3, .8, 3.4))
        if near: [bar(m, (x, y, .75), (x, y + 1.6 * q, 2.6), .1, 'steel') for y, q in ((.6, 1), (3.8, -1), (3.8, 1), (7, -1))]
    if near: block(m, -X, X, Y - .5, Y - .44, 1.0, 1.9, 'chequer', .9, 'LRFBTU'); rail(m, -X, X, Y - .44, 1.88, 1., 1.6); bar(m, (-4.2, 3.9, 2.6), (4.2, 3.9, 2.6), .16, 'steel'); bar(m, (-4.2, 3.9, .75), (4.2, 3.9, .75), .16, 'steel'); bar(m, (-4.2, .6, 2.6), (4.2, 3.9, 2.6), .1, 'steel'); bar(m, (4.2, .6, 2.6), (-4.2, 3.9, 2.6), .1, 'steel')
    return m

F = ('near', 'mid', 'far'); three = lambda f, *a, **k: {n: f(i, *a, **k) for i, n in enumerate(F)}
def all_():
    return {'pit_a': three(pit, (1, 1), None, 1), 'pit_b': three(pit, (1, 0), (1.5, 6), 2), 'pit_c': three(pit, (0, 1), (-6, -1.5), 3), 'pit_d': three(pit, (0, 0), None, 5), 'pit_end': three(pit_end, -1), 'pit_end2': three(pit_end, 1), 'tower': three(tower), 'stand': three(stand), 'stand_end': three(stand_end, -1), 'stand_end2': three(stand_end, 1),
            'wall_a': three(pitwall, 'boards_a'), 'wall_b': three(pitwall, 'boards_b'), 'perch': three(perch), 'fence_a': three(fence, 'boards_a'), 'fence_b': three(fence, 'boards_b'), 'gantry': three(gantry), 'mast': three(mast), 'screen': three(screen), 'block': three(barrier), 'arrow_l': three(arrows, 1), 'arrow_r': three(arrows, -1)}
