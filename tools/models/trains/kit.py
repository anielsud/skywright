"""What the trains' cars are made with (make.py): Art, a surface painted in metres; Mesh, a shape whose corners say where on which Art they lie; pack, every Art into one set of pictures; glb, a shape written out.

An Art has layers, each a number a dot: its colour (sRGB, 0 to 1), how rough, how much of a metal, how high it stands (m), how much it shines at night, how much of the car's own paint shows there. What a
surface's relief does to the light, the dirt that gathers round what stands out and the soft shade in what lies deep are worked out from the height (finish), so nothing of that is painted by hand."""
import json, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, zoom
from scipy.signal import lfilter

S, SS = 100, 2   # dots a metre in the finished picture; how many times finer it is painted
FONT = '/System/Library/Fonts/Helvetica.ttc'
def rgb(h): return np.array([(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255], np.float32)


class Art:
    """w x h m, (x0, y0) its lower left corner; y goes up; dirt: how dirty; k: how much finer than the rest; low: its lower edge is near the wheels"""
    ALL = []
    def __init__(s, name, x0, y0, x1, y1, col=0x808080, rough=.6, metal=0, dirt=1., k=1., low=False):
        s.name, s.x0, s.y0, s.x1, s.y1, s.dirt, s.k = name, x0, y0, x1, y1, dirt, S * k
        s.q = s.k * SS; s.W, s.H = max(SS, round((x1 - x0) * s.k) * SS), max(SS, round((y1 - y0) * s.k) * SS); f = lambda v: np.full((s.H, s.W), v, np.float32)
        s.col = np.empty((s.H, s.W, 3), np.float32); s.low, s.hands = low, np.zeros((s.H, s.W), np.float32); s.col[:] = rgb(col); s.rough, s.metal, s.h, s.light, s.paint = f(rough), f(metal), f(0), f(0), f(0); s.rnd = np.random.default_rng(sum(map(ord, name))); Art.ALL.append(s)
    def px(s, x, y): return (x - s.x0) * s.q, (s.y1 - y) * s.q
    # ---- masks: how much of each dot (0 or 1; the finer painting smooths it)
    def _m(s, f): im = Image.new('L', (s.W, s.H)); f(ImageDraw.Draw(im)); return np.asarray(im) > 127
    def box(s, x0, y0, x1, y1, r=0):
        a, b = s.px(x0, y1), s.px(x1, y0); return s._m(lambda d: d.rounded_rectangle([a[0], a[1], b[0] - 1, b[1] - 1], r * s.q, fill=255))
    def disc(s, x, y, r): c = s.px(x, y); return s._m(lambda d: d.ellipse([c[0] - r * s.q, c[1] - r * s.q, c[0] + r * s.q, c[1] + r * s.q], fill=255))
    def poly(s, *p): return s._m(lambda d: d.polygon([s.px(*a) for a in p], fill=255))
    def line(s, w, *p): return s._m(lambda d: d.line([s.px(*a) for a in p], fill=255, width=max(1, round(w * s.q)), joint='curve'))
    def text(s, x, y, size, t, bold=True, wide=None):
        """its middle at x, y; size: how tall a capital is"""
        f = ImageFont.truetype(FONT, max(4, round(size * s.q / .72)), index=1 if bold else 0); c = s.px(x, y); return s._m(lambda d: d.text(c, t, font=f, fill=255, anchor='mm'))
    def put(s, m, col=None, rough=None, metal=None, h=None, light=None, paint=None, a=1.):
        if col is not None: s.col[m] = s.col[m] * (1 - a) + (rgb(col) if isinstance(col, int) else np.asarray(col, np.float32)) * a
        for v, L in ((rough, s.rough), (metal, s.metal), (light, s.light), (paint, s.paint)):
            if v is not None: L[m] = L[m] * (1 - a) + v * a
        if h is not None: s.h[m] = h
        return s
    def touched(s, u, v, w, h, a=1.): s.hands += a * gaussian_filter(s.box(u - w / 2, v - h / 2, u + w / 2, v + h / 2).astype(np.float32), min(w, h) * .4 * s.q); return s
    def lift(s, m, d): s.h[m] += d; return s
    # ---- what comes up again and again
    def seam(s, *p, w=.012, d=.006): return s.lift(s.line(w, *p), -d)
    def rivets(s, x0, x1, y, step, r=.009, d=.004):
        m = s._m(lambda D: [D.ellipse([c[0] - r * s.q, c[1] - r * s.q, c[0] + r * s.q, c[1] + r * s.q], fill=255) for c in (s.px(x, y) for x in np.arange(x0, x1 + 1e-6, step))]); return s.lift(m, d)
    def beads(s, y0, y1, pitch, d=.012, x0=None, x1=None):
        """ribs that run along it: rounded, so many m apart"""
        Y = s.y1 - (np.arange(s.H) + .5) / s.q; m = (Y >= y0) & (Y <= y1); X = s.x0 + (np.arange(s.W) + .5) / s.q; n = (X >= (s.x0 if x0 is None else x0)) & (X <= (s.x1 if x1 is None else x1))
        s.h += np.outer(np.where(m, d * np.abs(np.sin(np.pi * (Y - y0) / pitch)) ** .7, 0), n).astype(np.float32); return s
    def grille(s, x0, y0, x1, y1, pitch=.05, upright=False, col=0x1c1e20, bar=0x5a5e61):
        s.put(s.box(x0, y0, x1, y1), col, .8, .2, -.03); n = int(((x1 - x0) if upright else (y1 - y0)) / pitch)
        for k in range(n):
            c = (x0 if upright else y0) + (k + .5) * pitch; s.put(s.box(c - pitch * .22, y0, c + pitch * .22, y1) if upright else s.box(x0, c - pitch * .22, x1, c + pitch * .22), bar, .6, .4, -.005)
        return s
    def noise(s, size, grow=(1, 1)):
        """soft noise about size m across (grow: longer along x, y), 0 to 1"""
        n = (int(s.H / (s.q * size * grow[1])) + 3, int(s.W / (s.q * size * grow[0])) + 3); a = s.rnd.random(n).astype(np.float32); a = zoom(a, (s.H / (n[0] - 2) + .01, s.W / (n[1] - 2) + .01), order=1)[:s.H, :s.W]; return a
    def glass(s, m, inside=0x6b6458, light=.8, deep=.012):
        """a pane: dark by day with the sky in it, and what is behind it lit by night: brightest under the ceiling's lamps, dim where people sit; m: where"""
        ys, xs = np.nonzero(m); lo, hi_ = ys.min(), ys.max() + 1; t = ((ys - lo) / max(1, hi_ - lo)); s.put(m, 0x14181b, .07, .0, None); s.h[m] -= deep
        # who is in there: heads and shoulders against the light, seats' backs along the sill
        xs = np.nonzero(m.any(0))[0]; x0, x1 = s.x0 + xs.min() / s.q, s.x0 + (xs.max() + 1) / s.q; y0, y1 = s.y1 - hi_ / s.q, s.y1 - lo / s.q; dim = np.ones((s.H, s.W), np.float32); long_ = x1 - x0 > .6
        if light > .5:
            for x in np.arange(x0 + .22, x1 - .1, .46) if long_ else [x0 + .2]:
                x += s.rnd.uniform(-.06, .06); up = s.rnd.uniform(.2, .3) if long_ else (y1 - y0) * s.rnd.uniform(.45, .62)
                if s.rnd.random() < (.62 if long_ else .3): k = s.rnd.uniform(.16, .34); dim[s.box(x - .19, y0 - .3, x + .19, y0 + up - .1, .09)] = k; dim[s.disc(x, y0 + up, .1)] = k * 1.15
                if long_: q = s.box(x - .2, y0 - .1, x + .2, y0 + .1, .04); dim[q] = np.minimum(dim[q], .4)
            dim = gaussian_filter(dim, .006 * s.q); top = np.clip(1 - np.abs(t - .1) / .07, 0, 1) if long_ else 0
        else: top = 0
        n = s.noise(.4)[m]; l = light * (.62 - .2 * t + .38 * top) * (.92 + .16 * n) * dim[m]; s.light[m] = np.clip(l, 0, 1)
        warm = rgb(inside); s.col[m] = .34 * warm * (1.1 - .5 * t)[:, None] * (.8 + .4 * n)[:, None]; return s
    def finish(s):
        """the layers as they are stored: colour; tilt up, rough, metal; light, tilt along, paint"""
        q, h = s.q, s.h; near, far = gaussian_filter(h, .02 * q, mode='nearest'), gaussian_filter(h, .07 * q, mode='nearest'); deep = np.clip((near - h) * 22, 0, .5) + np.clip((far - h) * 9, 0, .35)
        # the dirt. Streaks: water carries it down from whatever stands out or lies deep, thinning as it goes, in some places and not in others; what the brakes throw up from below, in clouds; a film over all of it; what
        # gathers in corners; grease where hands go (s.hands). On a pane: a little, at its edges
        q1 = max(1, int(.012 * q)); edge = np.clip(np.abs(np.gradient(h, axis=0)) * q * .9 - .3, 0, 1); C = zoom(s.rnd.random(max(4, int(s.W / (q * .022)))).astype(np.float32), 1, order=0); C = np.interp(np.linspace(0, len(C) - 1, s.W), np.arange(len(C)), np.clip((C - .52) * 2.4, 0, 1) ** 1.4); many = s.noise(1.1)
        fall = lambda L: lfilter([1], [1, -np.exp(-1 / (L * q))], edge * C * many, axis=0) * .16; runs = np.clip(fall(.22), 0, 1) * .9 + np.clip(fall(.8) * .55, 0, .6); runs = gaussian_filter(runs, (0, .004 * q)).astype(np.float32); rust = np.clip(fall(.35) * (s.noise(.7) > .66), 0, 1) * getattr(s, 'rusts', 1)
        Y = (np.arange(s.H)[::-1] / q)[:, None]; cloud = s.noise(.8, (1.7, 1)) * .55 + s.noise(.22) * .3 + s.noise(.06) * .15; brakes = np.exp(-Y / (.16 + .5 * cloud)) * (.5 + .7 * cloud) if s.low else 0
        d = .78 * s.dirt * np.clip(.16 * cloud ** 1.5 * 1.6 + .62 * brakes + .8 * runs + 1.1 * deep * (.4 + cloud) + .55 * s.hands * (.4 + .9 * s.noise(.05, (1, 1.8))), 0, .82); pane = s.light > .02; d = np.where(pane, d * .28 + .10 * s.dirt * np.clip(gaussian_filter((~pane).astype(np.float32), .05 * q), 0, 1), d)[..., None]
        tone = rgb(0x322b24) * (1 - rust[..., None]) + rgb(0x6b3f22) * rust[..., None]; d = np.clip(d + .5 * s.dirt * rust[..., None] * ~pane[..., None], 0, .85)
        c = s.col * (1 - deep[..., None]); c = c * (1 - d) + tone * d; c *= (1 + (s.noise(.6, (3, 1)) - .5) * .09 * s.dirt)[..., None]
        rough = np.clip(s.rough + d[..., 0] * .55, .04, 1); metal = np.clip(s.metal * (1 - d[..., 0] * .9) * (1 - deep), 0, 1)
        gy, gx = np.gradient(h); up, along = np.clip(gy * q / 1.4, -1, 1), np.clip(-gx * q / 1.4, -1, 1)  # (which way it leans: up; to the right)
        B = lambda a: a.reshape(s.H // SS, SS, s.W // SS, SS, *a.shape[2:]).mean((1, 3)); L = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); G = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055)
        s.out = G(B(L(np.clip(c, 0, 1)))), np.dstack([B(up) * .5 + .5, B(rough), B(metal)]), np.dstack([B(s.light), B(along) * .5 + .5, B(s.paint)]); return s


def pack(arts, wide=4096, pad=8):
    """each Art's place in one picture, by rows, the tallest first, each in the first row with room for it (and there under a lower one, where that fits); at: [x, y, w, h] in dots"""
    holes, y = [], 0; at = {}
    for a in sorted(arts, key=lambda a: (-(a.H // SS), a.name)):
        w, h = a.W // SS + 2 * pad, a.H // SS + 2 * pad
        if w > wide: raise SystemExit(f'{a.name}: {w} dots wide')
        k = next((k for k, q in enumerate(holes) if w <= q[2] and h <= q[3]), None)
        if k is None: holes.append((0, y, wide, h)); y += h; k = len(holes) - 1
        X, Y, W_, H_ = holes.pop(k); at[a.name] = (X + pad, Y + pad, w - 2 * pad, h - 2 * pad); holes[k:k] = [q for q in ((X, Y + h, w, H_ - h), (X + w, Y, W_ - w, H_)) if q[2] > 20 and q[3] > 20]
    high = -(-y // 256) * 256; O = [np.full((high, wide, 3), v, np.float32) for v in ((.3, .3, .3), (.502, .8, 0), (0, .502, 0))]
    for a in arts:
        X, Y, w, h = at[a.name]
        for o, p in zip(O, a.out): o[Y - pad:Y + h + pad, X - pad:X + w + pad] = np.pad(p, ((pad, pad), (pad, pad), (0, 0)), 'edge')
    return O, at, (wide, high)


def unit(v): v = np.asarray(v, float); return v / max(1e-9, np.linalg.norm(v))

class Mesh:
    """x to its right, y up from the rails, z back; a corner: its place, its normal, its Art and where on it, how much light gets to it (stored as its colour's red), and which place of the car's number it shows (0: none; 1: the last digit; 7: its line. Its green, times 8)"""
    def __init__(s): s.P, s.N, s.U, s.C, s.K, s.I = [], [], [], [], [], []
    def v(s, p, n, art, x, y, c=1., k=0): s.P.append(p); s.N.append(n); s.U.append((art, x, y)); s.C.append(c); s.K.append(k); return len(s.P) - 1
    def tri(s, a, b, c):
        """whichever way round faces the way its corners' normals do"""
        A, B, C = (np.asarray(s.P[k], float) for k in (a, b, c)); f = np.cross(B - A, C - A)
        if np.linalg.norm(f) < 1e-9: return
        s.I += [a, b, c] if np.dot(f, np.asarray(s.N[a], float) + s.N[b] + s.N[c]) > 0 else [a, c, b]
    def quad(s, p, art, uv, n=None, c=1.):
        n = unit(np.cross(np.subtract(p[1], p[0]), np.subtract(p[2], p[0]))) if n is None else n; k = [s.v(p[i], n, art, *uv[i], (c[i] if np.ndim(c) else c)) for i in range(4)]; s.tri(k[0], k[1], k[2]); s.tri(k[0], k[2], k[3])
    def grid(s, rows):
        """rows of corners' numbers, joined"""
        for a, b in zip(rows, rows[1:]):
            for k in range(len(a) - 1): s.tri(a[k], a[k + 1], b[k + 1]); s.tri(a[k], b[k + 1], b[k])
    def box(s, x0, x1, y0, y1, z0, z1, art, uv=None, faces='LRFBTU', c=1., low=None):
        """uv: the part of the Art its long sides show (all of it: none said); low: how much light gets to its lower edge"""
        a = Art_of(art); u = uv or (a.x0, a.y0, a.x1, a.y1); low = c if low is None else low; U = [(u[0], u[1]), (u[2], u[1]), (u[2], u[3]), (u[0], u[3])]; e = [(u[0], u[1]), (u[0] + min(u[2] - u[0], x1 - x0), u[1]), (u[0] + min(u[2] - u[0], x1 - x0), u[3]), (u[0], u[3])]; C = (low, low, c, c)
        t = [(u[0], u[3]), (u[2], u[3]), (u[2], u[3] - .3 * (u[3] - u[1])), (u[0], u[3] - .3 * (u[3] - u[1]))]
        if 'R' in faces: s.quad([(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], art, U, (1, 0, 0), C)
        if 'L' in faces: s.quad([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], art, U, (-1, 0, 0), C)
        if 'F' in faces: s.quad([(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], art, e, (0, 0, -1), C)
        if 'B' in faces: s.quad([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], art, e, (0, 0, 1), C)
        if 'T' in faces: s.quad([(x1, y1, z1), (x1, y1, z0), (x0, y1, z0), (x0, y1, z1)], art, t, (0, 1, 0), c)
        if 'U' in faces: s.quad([(x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (x0, y0, z0)], art, t, (0, -1, 0), low)
    def wheel(s, x, y, z, r, wide, art, side, n=20, c=1.):
        """standing on a rail, its disc outward (side: 1, -1): the art, a square 2 r across"""
        a = Art_of(art); mx, my, R = (a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2, (a.x1 - a.x0) / 2; T = np.linspace(0, 2 * np.pi, n + 1); X = x + side * wide / 2
        m = s.v((X, y, z), (side, 0, 0), art, mx, my, c); ring = [s.v((X, y + r * np.sin(t), z + r * np.cos(t)), (side, 0, 0), art, mx + R * np.cos(t), my + R * np.sin(t), c) for t in T]
        for k in range(n): s.tri(m, ring[k], ring[k + 1])
        e = [[s.v((X - side * d, y + r * np.sin(t), z + r * np.cos(t)), (0, np.sin(t), np.cos(t)), art, mx + R * .95 * np.cos(t), my + R * .95 * np.sin(t), c * .8) for t in T] for d in (0, wide)]; s.grid(e)
    def slab(s, pts, x0, x1, art, uv=(0, 0), side=1, c=1., low=None):
        """a plate standing along the car, its outline (z, y) from above its middle: its face at x1 (side 1) or -x1, its edge back to x0; uv: added to z and y for where on the Art"""
        z, y = np.mean([p[0] for p in pts]), np.mean([p[1] for p in pts]); lo = min(p[1] for p in pts); hi_ = max(p[1] for p in pts); C = lambda q: c if low is None else low + (c - low) * (q - lo) / (hi_ - lo)
        m = s.v((side * x1, y, z), (side, 0, 0), art, z + uv[0], y + uv[1], C(y)); r = [s.v((side * x1, q[1], q[0]), (side, 0, 0), art, q[0] + uv[0], q[1] + uv[1], C(q[1])) for q in pts]; n = len(pts)
        for k in range(n):
            a, b = pts[k], pts[(k + 1) % n]; s.tri(m, r[k], r[(k + 1) % n]); o = unit((0, -(b[0] - a[0]), b[1] - a[1])); o = o if np.dot(o, (0, (a[1] + b[1]) / 2 - y, (a[0] + b[0]) / 2 - z)) > 0 else -o
            s.quad([(side * x1, a[1], a[0]), (side * x1, b[1], b[0]), (side * x0, b[1], b[0]), (side * x0, a[1], a[0])], art, [(a[0] + uv[0], a[1] + uv[1]), (b[0] + uv[0], b[1] + uv[1])] + [(b[0] + uv[0], b[1] + uv[1]), (a[0] + uv[0], a[1] + uv[1])], o, C((a[1] + b[1]) / 2) * .8)
    def add(s, m, turn=False, dz=0):
        k = len(s.P); f = -1 if turn else 1; s.P += [(f * p[0], p[1], f * p[2] + dz) for p in m.P]; s.N += [(f * n[0], n[1], f * n[2]) for n in m.N]; s.U += m.U; s.C += m.C; s.K += m.K; s.I += [i + k for i in m.I]
    def warp(s, f, L, along=(), first=0):
        """every corner from the first-th on moved by f(x, y, z), its normal with it; those of the Arts in `along` (a side, a roof: measured from the car's end) show what belongs where they come to stand"""
        e = 1e-3
        for i in range(first, len(s.P)):
            p = np.asarray(s.P[i], float); q = np.asarray(f(*p), float)
            if np.abs(q - p).max() < 1e-6: continue
            J = np.column_stack([(np.asarray(f(*(p + e * d)), float) - np.asarray(f(*(p - e * d)), float)) / (2 * e) for d in np.eye(3)]); s.N[i] = unit(np.linalg.inv(J).T @ np.asarray(s.N[i], float)); s.P[i] = tuple(q); a, u, v = s.U[i]
            if a in along: s.U[i] = (a, min(L, max(0, L / 2 - (L / 2 - u) * q[2] / p[2])), v)
        return s
    def arrays(s, at, size):
        def uv(u): a = Art_of(u[0]); X, Y, w, h = at[a.name]; return (X + (u[1] - a.x0) / (a.x1 - a.x0) * w) / size[0], (Y + (a.y1 - u[2]) / (a.y1 - a.y0) * h) / size[1]
        P = np.asarray(s.P, np.float32); N = np.asarray([unit(n) for n in s.N], np.float32); U = np.asarray([uv(u) for u in s.U], np.float32); C = np.asarray(s.C, np.float32); I = np.asarray(s.I, np.uint32); K = np.asarray(s.K, np.float32)
        # corners that are alike in everything: one
        key = np.round(np.column_stack([P * 2000, N * 500, U * 16384, C * 200, K])).astype(np.int64); _, first, to = np.unique(key, axis=0, return_index=True, return_inverse=True); o = np.argsort(first); back = np.empty_like(o); back[o] = np.arange(len(o)); first = first[o]
        return P[first], N[first], U[first], C[first], K[first], back[to.ravel()][I].astype(np.uint32)
def Art_of(a): return a if isinstance(a, Art) else next(b for b in Art.ALL if b.name == a)


def round_normals(p, hard=()):
    """a line of points (x, y): the way out at each, shared by the stretches either side but where it is a hard edge"""
    p = np.asarray(p, float); e = [unit((b - a)[::-1] * (1, -1)) for a, b in zip(p, p[1:])]; return [e[0] if k == 0 else e[-1] if k == len(p) - 1 else unit(e[k - 1] + e[k]) for k in range(len(p))]


def glb(path, forms, at, size, pictures=None):
    """forms: {name: Mesh}: a node each"""
    J = dict(asset=dict(version='2.0', generator='skywright tools/models/trains'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[dict(name='train', pbrMetallicRoughness=dict(metallicFactor=.6, roughnessFactor=.4))], accessors=[], bufferViews=[], buffers=[]); B = b''
    def put(a, kind, typ, target):
        nonlocal B; b = a.tobytes(); b += b'\0' * (-len(b) % 4); d = dict(bufferView=len(J['bufferViews']), componentType=kind, count=len(a), type=typ)
        if typ == 'VEC3' and target == 34962: d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        J['bufferViews'].append(dict(buffer=0, byteOffset=len(B), byteLength=a.nbytes, target=target)); B += b; J['accessors'].append(d); return len(J['accessors']) - 1
    for n, m in forms.items():
        P, N, U, C, K, I = m.arrays(at, size); col = np.repeat(np.round(np.clip(C, 0, 1) * 65535).astype(np.uint16)[:, None], 4, 1); col[:, 1] = np.where(K > 0, K * 8 * 257, 0); col[:, 3] = 65535; at_ = dict(POSITION=put(P, 5126, 'VEC3', 34962), NORMAL=put(N, 5126, 'VEC3', 34962), TEXCOORD_0=put(U, 5126, 'VEC2', 34962), COLOR_0=put(col, 5123, 'VEC4', 34962)); J['accessors'][-1]['normalized'] = True
        J['meshes'].append(dict(name=n, primitives=[dict(attributes=at_, indices=put(I, 5125, 'SCALAR', 34963), material=0)])); J['nodes'].append(dict(name=n, mesh=len(J['meshes']) - 1)); J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    J['buffers'] = [dict(byteLength=len(B))]; h = json.dumps(J, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); open(path, 'wb').write(b'glTF' + struct.pack('<II', 2, 28 + len(h) + len(B)) + struct.pack('<I', len(h)) + b'JSON' + h + struct.pack('<I', len(B)) + b'BIN\0' + B)
    return {n: (len(J['meshes']) and J['accessors'][J['meshes'][k]['primitives'][0]['indices']]['count'] // 3) for k, n in enumerate(forms)}
