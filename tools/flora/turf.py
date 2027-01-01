"""The grass, the meadow's flowers and the ferns, painted into the leaf picture (assets/flora/foliage_*.webp; #1013's follow-on). boughs.py puts them in; to look at them alone:

  python3 tools/flora/turf.py --look OUT.png

grass   a strip of turf from the side, 1.2 m wide: hundreds of blades leaning every way out of a closed foot, thinning at both ends so that a card has no upright edge. Its blades differ in colour but on average it is a plain grey of MEAN light on
        average: kern/woods.h gives each patch the ground's colour over MEAN, so it can't stand out from what it grows in. The same strip drawn taller is long grass
flower  the same, looser and in its own greens: seed heads, daisies, buttercups, clover
fern    two fronds lying along u, their stalks at the left; tools/models/plants.mjs bends them"""
import math, sys, numpy as np
from PIL import Image, ImageDraw
K = 3; MEAN = 0.40
REG = {'fern': (1536, 512, 512, 512), 'grass': (0, 1024, 1024, 256), 'flower': (0, 1280, 512, 256), 'meadow': (0, 2560, 1024, 512)}
lin = lambda c: np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - .055)
ink = lambda c, k: tuple(int(max(0, min(255, v * k))) for v in c) + (255,)

def strip(w, h, metres, seed, n, tall, wide, lean, cols, odds, extra=None, foot=.03):
    R = np.random.default_rng(seed); im = Image.new('RGBA', (w * K, h * K)); d = ImageDraw.Draw(im); px = w * K / metres; H = h * K; tops = []
    for z in np.sort(R.random(n)): # back to front: those behind darker
        x = R.random(); end = min(1, min(x, 1 - x) / .16); L = tall * (.4 + .6 * R.random() ** .8) * (1.05 - .3 * z) * (.35 + .65 * end)
        if R.random() > .25 + .75 * end: continue
        x = (.03 + .94 * x) * metres; a = R.normal(0, lean); bend = R.normal(0, lean * 1.3) + a * .7; wd = wide * R.uniform(.55, 1.25); c = np.array(cols[R.choice(len(cols), p=odds)], float) * (.55 + .5 * z) * R.uniform(.85, 1.15); S = 7; p = np.array([x, foot * R.random() ** 1.5]); ang = a; P = []
        for k in range(S + 1): P.append((p[0] * px, H - p[1] * px)); ang += bend / S; p = p + np.array([math.sin(ang), math.cos(ang)]) * L / S
        for k in range(S):
            t, u = k / S, (k + 1) / S; r0, r1 = wd * px / 2 * (1 - t ** 2.4), wd * px / 2 * (1 - u ** 2.4); sh = .62 + .5 * min(1, t * L / (tall * .5)) # darker at the foot, where the others stand over it
            for side, m in ((-1, .88), (1, 1.1)): d.polygon([P[k], P[k + 1], (P[k + 1][0] + side * r1, P[k + 1][1]), (P[k][0] + side * r0, P[k][1])], fill=ink(c, sh * m))
        if L > tall * .62 and end > .7: tops.append((P[-1], P[-2], z))
    if extra: extra(R, d, px, tops)
    return im.resize((w, h), Image.LANCZOS)

def meadow(R, d, px, tops):
    for q, was, z in tops:
        k = R.random(); e = np.array(q) - np.array(was); e = e / (np.hypot(*e) or 1); s = .75 + .35 * z
        if k < .34: # a seed head: a spike of small grains
            for i in range(16):
                t = i / 16; c = np.array(q) - e * (1 - t) * px * .055; r = px * .0032 * math.sin(math.pi * (.12 + .8 * t)) + px * .0008; o = np.array([-e[1], e[0]]) * r * (1 if i % 2 else -1); d.ellipse([c[0] + o[0] - r, c[1] + o[1] - r * 1.7, c[0] + o[0] + r, c[1] + o[1] + r * 1.7], fill=ink((176, 158, 104), s * R.uniform(.8, 1.15)))
        elif k < .46: # a daisy, seen half from the side: petals foreshortened round its eye
            r, tip = px * R.uniform(.010, .014), R.uniform(.35, .8)
            for a in np.arange(0, 2 * math.pi, 2 * math.pi / 14): d.line([q[0], q[1], q[0] + r * math.cos(a), q[1] + r * tip * math.sin(a)], fill=ink((238, 238, 228), s * R.uniform(.86, 1.05)), width=int(r * .34))
            d.ellipse([q[0] - r * .36, q[1] - r * .36 * tip - 1, q[0] + r * .36, q[1] + r * .36 * tip], fill=ink((222, 176, 40), s))
        elif k < .56: # a buttercup: a small bowl
            r = px * R.uniform(.007, .010); d.pieslice([q[0] - r, q[1] - r, q[0] + r, q[1] + r], 0, 180, fill=ink((206, 172, 22), s)); d.ellipse([q[0] - r, q[1] - r * .45, q[0] + r, q[1] + r * .45], fill=ink((242, 212, 48), s))
        elif k < .64: # clover: a ball of many small flowers
            r = px * R.uniform(.008, .011)
            for _ in range(40): a, b = R.random() * 6.28, r * R.random() ** .5; d.ellipse([q[0] + b * math.cos(a) - r * .18, q[1] + b * math.sin(a) - r * .3, q[0] + b * math.cos(a) + r * .18, q[1] + b * math.sin(a) + r * .3], fill=ink((192, 122, 164), s * R.uniform(.7, 1.2)))

def seeds(R, d, px, tops): # (long grass gone to seed: stems over the blades, each with its head)
    H = d.im.size[1]
    for _ in range(150):
        x = .06 + .88 * R.random(); end = min(1, min(x, 1 - x) / .14); L = (.36 + .17 * R.random()) * (.6 + .4 * end); a = R.normal(0, .09); x *= 1.2; s = R.uniform(.8, 1.15); P = [np.array([(x + math.sin(a) * t * L + a * .25 * t * t * L) * px, H - math.cos(a) * t * L * px]) for t in np.linspace(0, 1, 9)]
        d.line([tuple(p) for p in P], fill=ink((190, 188, 158), s * .85), width=max(2, int(px * .0016)))
        e = P[-1] - P[-2]; e = e / (np.hypot(*e) or 1); o = np.array([-e[1], e[0]]); n = 26; long = R.uniform(.05, .085) * px; fat = R.uniform(.0035, .0075) * px
        for i in range(n):
            t = i / n; c = P[-1] - e * (1 - t) * long + o * fat * math.sin(math.pi * (.1 + .86 * t)) * R.uniform(-1, 1); r = px * .0019; d.ellipse([c[0] - r, c[1] - r * 2, c[0] + r, c[1] + r * 2], fill=ink((216, 210, 178), s * R.uniform(.7, 1.1)))

def fern(w, h):
    im = Image.new('RGBA', (w * K, h * K)); d = ImageDraw.Draw(im)
    for f in range(2):
        R = np.random.default_rng(40 + f); y0, W, H = (f + .5) * h / 2 * K, w * K, h / 2 * K; base = np.array([(84, 118, 46), (98, 130, 52)][f], float); mid = lambda t: y0 + math.sin(t * 2.6 + f) * H * .03
        for t in np.linspace(.13, .985, 36): # leaflets in pairs, themselves cut into lobes, longest a third of the way up
            L = H * .47 * min(1, (t - .05) / .22) ** .8 * (1 - t) ** .62 * 1.18; x, y = t * W, mid(t)
            for side in (-1, 1):
                a = side * (1.18 - .25 * t + R.normal(0, .05)); ux, uy = math.cos(a), math.sin(a); c = base * R.uniform(.82, 1.16) * (1.04 if side < 0 else .9); wd = W / 36 * .56; n = max(3, int(L / (W * .008))); L_ = L * R.uniform(.9, 1.05)
                for i in range(n):
                    v = i / n; r = wd * (1 - v) ** .7 * .92 + 1.5; cx, cy = x + ux * L_ * v, y + uy * L_ * v
                    for s2 in (-1, 1): e = (cx - s2 * uy * r + ux * r * .55, cy + s2 * ux * r + uy * r * .55); d.polygon([(cx - ux * r * .4, cy - uy * r * .4), (cx + ux * r * .6, cy + uy * r * .6), e], fill=ink(c, (.88 if s2 < 0 else 1.08) * (.9 + .16 * v)))
                d.line([x, y, x + ux * L_ * .96, y + uy * L_ * .96], fill=ink(base, .74), width=2)
        for k in range(60): t, u = k / 60, (k + 1) / 60; d.line([t * W, mid(t), u * W, mid(u)], fill=ink((116, 112, 58), 1), width=int(2 + 7 * (1 - t)))
    return im.resize((w, h), Image.LANCZOS)

def bled(im): # what is beside a blade is the blade's colour too, so no smaller level fades to black
    a = np.asarray(im).astype(np.float32) / 255; c, m = a[..., :3] * a[..., 3:], a[..., 3:]; out = a[..., :3].copy(); hole = m[..., 0] < .02; C, M = c.copy(), m.copy()
    for _ in range(9):
        for ax in (0, 1): C = C + np.roll(C, 1, ax) + np.roll(C, -1, ax); M = M + np.roll(M, 1, ax) + np.roll(M, -1, ax)
        s = np.maximum(M.max(), 1e-6); C /= s; M /= s; fill = hole & (M[..., 0] > 1e-7); out[fill] = (C / np.maximum(M, 1e-9))[fill]; hole &= ~fill
    if hole.any(): out[hole] = (c.sum((0, 1)) / m.sum())
    return np.dstack([np.clip(out, 0, 1), a[..., 3]])

def pictures():
    T = [(150, 158, 128), (166, 168, 132), (132, 146, 126), (186, 176, 146)]; g = bled(strip(1024, 256, 1.2, 3, 1500, .235, .0085, .42, T, [.48, .32, .14, .06])); m = g[..., 3] > .5; l = lin(g[..., :3]); l *= MEAN / l[m].mean(0); g[..., :3] = srgb(np.clip(l, 0, 1))
    Y = [(176, 180, 140), (186, 184, 142), (160, 172, 136), (196, 188, 156)]; y = bled(strip(1024, 512, 1.2, 5, 900, .44, .0068, .13, Y, [.4, .3, .15, .15], seeds)); m = y[..., 3] > .5; l = lin(y[..., :3]); l *= MEAN / l[m].mean(0); y[..., :3] = srgb(np.clip(l, 0, 1))
    M = [(112, 134, 62), (140, 146, 78), (92, 120, 58), (178, 160, 104)]; f = bled(strip(512, 256, .95, 4, 330, .44, .0062, .2, M, [.45, .3, .15, .1], meadow)); return {'grass': g, 'meadow': y, 'flower': f, 'fern': bled(fern(512, 512))}

if __name__ == '__main__':
    P = pictures()
    if '--look' in sys.argv:
        s = Image.new('RGBA', (1040, 1620), (120, 140, 90, 255)); y = 0
        for k in ('grass', 'meadow', 'flower', 'fern'): im = Image.fromarray((P[k] * 255 + .5).astype(np.uint8)); s.alpha_composite(im, (0, y)); q = im.resize((im.width // 4, im.height // 4), Image.BOX); s.alpha_composite(q, (780, y + 10)) if k != 'grass' else None; y += im.height + 10
        s.convert('RGB').save(sys.argv[sys.argv.index('--look') + 1]); print({k: round(float((v[..., 3] > .5).mean()), 2) for k, v in P.items()}); sys.exit()
    sys.exit('boughs.py puts these in the picture: run that')
