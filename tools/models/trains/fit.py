"""What is fitted to a car's faces where one stands close to it: frames, panes, doors let into the wall, lamps, rails, chains. A Face is a flat or gently bent piece of a car: it says where (u, v) on its Art, `out` m
off it, is in the car's own space, so that a thing is made alike on a side and on an end. Their edges are real ones: a picture's dot is 1 to 2 cm, which shows from nearer than 10 m."""
import numpy as np
from kit import Art, Art_of, unit

def swatches():
    """plain stretches of what frames and rails are made of, 3 m long"""
    for n, c, r, m in (('bright', 0xadb0b1, .3, .6), ('rubber', 0x141516, .75, 0), ('chain', 0x8b8d8e, .4, .8), ('white', 0xd9dbda, .45, .02), ('blackish', 0x1b1d20, .5, .1), ('red', 0xa8322a, .55, .05), ('green', 0x17503a, .42, .02), ('iron', 0x4e5356, .65, .35), ('body', 0xffffff, .6, .0)): Art(n, 0, 0, 3, .1, c, r, m, 1.5)
    a = Art.ALL[-1]; a.paint[:] = 1.

class Face:
    turned = False
    def __init__(s, mesh, art, at, frame): s.m, s.art, s.at, s.frame = mesh, art, at, frame   # at(u, v, out) -> a place; frame(u, v) -> (along u, along v, outward)
    @staticmethod
    def side(mesh, art, body, sgn):
        ys, xs = [p[1] for p in body.wall], [p[0] for p in body.wall]
        q = -1 if body.same == 2 else sgn   # (2: u from its front on both sides, so that what is to be read has to be turned round on the right one)
        def at(u, v, out): return (sgn * (np.interp(v, ys, xs) + out), v, q * (body.L / 2 - u))
        def frame(u, v): d = (np.interp(v + .05, ys, xs) - np.interp(v - .05, ys, xs)) / .1; return (0, 0, -q), unit((sgn * d, 1, 0)), unit((sgn, -d, 0))
        F = Face(mesh, art, at, frame); F.turned = q != sgn; return F
    @staticmethod
    def end(mesh, art, z, back=False): e = 1 if back else -1; return Face(mesh, art, lambda u, v, out: (e * u, v, z + e * out), lambda u, v: ((e, 0, 0), (0, 1, 0), (0, 0, e)))
    def dir(s, u, v, a, b, c): U, V, N = (np.asarray(q, float) for q in s.frame(u, v)); return unit(U * a + V * b + N * c)
    # ---- outlines
    @staticmethod
    def rounded(u0, v0, u1, v1, r, n=4):
        r = min(r, (u1 - u0) / 2 - 1e-4, (v1 - v0) / 2 - 1e-4); P = []
        for cu, cv, a in ((u1 - r, v1 - r, 0), (u0 + r, v1 - r, 1), (u0 + r, v0 + r, 2), (u1 - r, v0 + r, 3)): P += [(cu + r * np.cos(t), cv + r * np.sin(t)) for t in (a + np.linspace(0, 1, n + 1)) * np.pi / 2]
        return P
    @staticmethod
    def round_(u, v, r, n=14): return [(u + r * np.cos(t), v + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, n, endpoint=False)]
    @staticmethod
    def shrunk(P, d):
        """the outline d m further in"""
        n = len(P); o = []
        for i in range(n):
            a, b, c = (np.asarray(P[k % n], float) for k in (i - 1, i, i + 1)); e = unit(unit(np.append(b - a, 0)) + unit(np.append(c - b, 0)))[:2]; o.append(tuple(b + np.array([-e[1], e[0]]) * d))
        return o
    # ---- things
    def ring(s, P, wide, high, art='bright', low=0., c=1., sharp=.3):
        """a frame: P its outer edge (anticlockwise), so wide, standing so high; its inner side goes down to `low`"""
        I = s.shrunk(P, wide); B0, B1 = s.shrunk(P, wide * sharp * .5), s.shrunk(P, wide * (1 - sharp * .5)); n = len(P); t = 0; strips = ((P, 0, B0, high, .0, .025), (B0, high, B1, high, .03, .07), (B1, high, I, low, .075, .1))
        for i in range(n):
            j = (i + 1) % n; L = np.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]); t = 0 if t + L > 2.9 else t; e = lambda k: (np.asarray(P[k]) - np.asarray(I[k])); q = [unit(np.append(e(i), 0)), unit(np.append(e(j), 0))]
            for k, (A, ha, B, hb, v0, v1) in enumerate(strips):
                w = ((1, .45), (0, 1), (-1, .45))[k]; N = [s.dir(*P[i], q[0][0] * w[0], q[0][1] * w[0], w[1]), s.dir(*P[j], q[1][0] * w[0], q[1][1] * w[0], w[1])]
                a = [s.m.v(s.at(*A[i], ha), N[0], art, t, v0, c), s.m.v(s.at(*A[j], ha), N[1], art, t + L, v0, c), s.m.v(s.at(*B[j], hb), N[1], art, t + L, v1, c * (.7 if k == 2 else 1)), s.m.v(s.at(*B[i], hb), N[0], art, t, v1, c * (.7 if k == 2 else 1))]; s.m.tri(a[0], a[1], a[2]); s.m.tri(a[0], a[2], a[3])
            t += L
    def pane(s, P, out, art=None, map=None, c=1.):
        """a flat piece in that outline, showing what the Face's own Art has there"""
        art = art or s.art; map = map or (lambda u, v: (u, v)); cu, cv = np.mean(P, 0); N = s.dir(cu, cv, 0, 0, 1); k = s.m.v(s.at(cu, cv, out), N, art, *map(cu, cv), c); r = [s.m.v(s.at(*p, out), N, art, *map(*p), c) for p in P]
        for i in range(len(P)): s.m.tri(k, r[i], r[(i + 1) % len(P)])
    def bar(s, u0, v0, u1, v1, h, art='bright', base=0., c=1.):
        """a raised strip, bevelled by its shading alone"""
        t = lambda k: (min(2.9, k), .05); F = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]; L = max(u1 - u0, v1 - v0); uv = lambda p: ((p[0] - u0 if u1 - u0 > v1 - v0 else p[1] - v0) % 2.95, .02 + .06 * ((p[1] - v0) / (v1 - v0) if u1 - u0 > v1 - v0 else (p[0] - u0) / (u1 - u0)))
        N = s.dir(*F[0], 0, 0, 1); s.m.quad([s.at(*p, h) for p in F], art, [uv(p) for p in F], N, c)
        for i, d in ((0, (0, -1)), (1, (1, 0)), (2, (0, 1)), (3, (-1, 0))): a, b = F[i], F[(i + 1) % 4]; s.m.quad([s.at(*a, base), s.at(*b, base), s.at(*b, h), s.at(*a, h)], art, [uv(a), uv(b), uv(b), uv(a)], s.dir(*a, *d, .0), c * .7)
    def tube(s, P, r, art='chain', n=5, c=1.):
        """a rail or a chain through points (u, v, out)"""
        A = [np.asarray(s.at(*p), float) for p in P]; t = 0; rows = []
        for i, a in enumerate(A):
            d = unit((A[min(i + 1, len(A) - 1)] - A[max(i - 1, 0)])); x = unit(np.cross(d, (0.13, .2, .97) if abs(d[2]) < .8 else (1, .1, 0))); y = np.cross(d, x); t += 0 if i == 0 else np.linalg.norm(a - A[i - 1]); rows.append([s.m.v(tuple(a + (x * np.cos(q) + y * np.sin(q)) * r), tuple(x * np.cos(q) + y * np.sin(q)), art, t % 2.9, .1 * k / n, c) for k, q in enumerate(np.linspace(0, 2 * np.pi, n + 1))])
        s.m.grid(rows)
    def number(s, u, v, size, places=4, out=.004, plate='blackish'):
        """the car's own number: a digit a place, each picked by the shader (Mesh K: which place; gfx/materials/inst_std_low.mat)"""
        w = size * .62; W = w * places
        if plate: s.bar(u - W / 2 - size * .2, v - size * .72, u + W / 2 + size * .2, v + size * .72, out, plate)
        for k in range(places):
            a = u - W / 2 + k * w; F = [(a, v - size * .62), (a + w, v - size * .62), (a + w, v + size * .62), (a, v + size * .62)]; F = [(2 * u - x, y) for x, y in F] if s.turned else F; i = [s.m.v(s.at(*p, out + .002), s.dir(*p, 0, 0, 1), 'digits', x, y, 1., 1 + places - 1 - k) for p, (x, y) in zip(F, ((.004, .004), (.096, .004), (.096, .196), (.004, .196)))]; s.m.tri(i[0], i[1], i[2]); s.m.tri(i[0], i[2], i[3])
    def route(s, u, v, r, out=.004):
        """the line it runs on, picked likewise"""
        F = [(u - r, v - r), (u + r, v - r), (u + r, v + r), (u - r, v + r)]; i = [s.m.v(s.at(*p, out), s.dir(*p, 0, 0, 1), 'routes', x, y, 1., 7) for p, (x, y) in zip(F, ((.01, .01), (.29, .01), (.29, .29), (.01, .29)))]; s.m.tri(i[0], i[1], i[2]); s.m.tri(i[0], i[2], i[3])
    # ---- made of them
    def window(s, u, v0, v1, half, r=.07, edge=.05, bar=None, art='bright'):
        P = s.rounded(u - half - edge, v0 - edge, u + half + edge, v1 + edge, r + edge); s.ring(P, edge * .75, .016, art); Q = s.shrunk(P, edge * .7); s.ring(Q, edge * .3 + .018, .009, 'rubber'); s.pane(s.shrunk(Q, .012), .002)
        if bar: s.bar(u - half, bar - .02, u + half, bar + .02, .012, art)
    def lamp(s, u, v, r, out=.02):
        P = s.round_(u, v, r + .028); s.ring(P, .032, out + .012, c=.9); s.pane(s.shrunk(P, .026), out - .01)
