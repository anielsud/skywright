#!/usr/bin/env python3
"""A place's aerial photograph in tiles, for the ground near the player (src/nearPhoto.js): assets/real/<id>/photo/<i>_<j>.avif, TILE m a side ((i, j) * TILE is its corner), and
photo.json: which there are. How sharp each is, is the place's own: FINE px across where the ground is worth it (steep, or named in ALSO), COARSE where the place's hi photo says as much.

  python3 tools/realworld/phototiles.py canyon choose            which are fine, as a map
  python3 tools/realworld/phototiles.py canyon fetch             the survey's photo under the fine ones, into ~/.cache/skywright-real/<id>/phototiles
  python3 tools/realworld/phototiles.py canyon whole             the place's whole photo (hi.jpg and its smaller ones) made again of the same survey (usgsfiles.py whole); then tools/bake/photos.py
  python3 tools/realworld/phototiles.py canyon make [i0 j0 i1 j1]
  python3 tools/realworld/phototiles.py lauterbrunnen rest [all|high]  the fine ones that aren't there, alone (all: the plain ones too; high: those with ground above ALP m, made again)

The colours are the place's own photo's: its shadows lifted, in the same tone (whole)."""
import os, sys, json, gzip, math, hashlib, threading, urllib.parse, urllib.request, urllib.error, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from scipy import ndimage
Image.MAX_IMAGE_PIXELS = None
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bake as B
TILES = {'lauterbrunnen': 600} # (a place's own tiles: half as wide, so twice as sharp: .59 m a pixel)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TILE, FINE, COARSE, STEEP, SHARE = 1200, 1024, 256, .3, .12; MID, ALP = 512, 1850 # (MID: of a Swiss place's tiles where nobody lives those with ground above ALP m: what one flies close by up there, rock and snow; packed harder: 6 KB each, 10 MB in all, where the rest's way would be 40)  (m; px; the slope that is steep, and how much of a tile has to be)
BLOCK, SRC = 1024, 1.17 # (what is asked of the survey at once, px; its metres a pixel)
ALSO = {'canyon': [[-1200, -2400, 1200, 2400]]} # (m: the airport)

def heights(L): return heightsOf(L, 'hi')
def heightsOf(L, q):
    x0, z0, S = L[q]; n = L[q + 'N']; d = np.frombuffer(gzip.open(f"{ROOT}/assets/real/{L['id']}/{q}.bin.gz").read(), np.uint16).reshape(-1, n)[:n]
    return np.cumsum(d.astype(np.uint32), 1).astype(np.uint16) / 8 - 200, S / (n - 1)
def tiles(L):
    x0, z0, S = L['hi']; return math.ceil(x0 / TILE), math.ceil(z0 / TILE), math.floor((x0 + S) / TILE), math.floor((z0 + S) / TILE) # (whole ones only: up to, not with, the last two)
def choose(L):
    i0, j0, i1, j1 = tiles(L)
    if L['id'] in SWISS: # (where houses stand, and what lies between them; the valley whole)
        N = np.zeros((j1 - j0, i1 - i0)); b = json.load(open(f"{ROOT}/assets/real/{L['id']}/osm.json"))['buildings']
        for q in b:
            i, j = int(q[6][0] // TILE) - i0, int(q[6][1] // TILE) - j0
            if 0 <= i < i1 - i0 and 0 <= j < j1 - j0: N[j, i] += 1
        v = np.zeros(N.shape, bool); a, c, e, g = VALLEY; v[c - j0:g - j0, a - i0:e - i0] = True; return ndimage.binary_closing(N >= HOUSES, np.ones((2, 2)), border_value=0) | v
    H, sp = heights(L); gz, gx = np.gradient(H, sp); steep = np.hypot(gx, gz) > STEEP; x0, z0, _ = L['hi']; i0, j0, i1, j1 = tiles(L); fine = np.zeros((j1 - j0, i1 - i0), bool)
    for j in range(j0, j1):
        for i in range(i0, i1):
            a, b = [int((v * TILE - o) / sp) for v, o in ((i, x0), (j, z0))]; k = int(TILE / sp) + 1; fine[j - j0, i - i0] = steep[b:b + k, a:a + k].mean() > SHARE or any(i * TILE < q[2] and (i + 1) * TILE > q[0] and j * TILE < q[3] and (j + 1) * TILE > q[1] for q in ALSO.get(L['id'], []))
    return fine

# the survey's photo as blocks of one lattice in Web Mercator, so that neighbours share what they both need
def lattice(L): return SRC / math.cos(math.radians(L['lat0']))
WHOLE = 4 # (how much coarser what is under all of the place is)
def under(L, x0, z0, S, pad, k=1):
    t = np.linspace(-pad, S + pad, 9); X, Z = np.meshgrid(x0 + t, z0 + t); mx, my = B.merc(*B.to_latlon(L, X, Z)); m = lattice(L) * BLOCK * k
    return math.floor(mx.min() / m), math.floor(my.min() / m), math.floor(mx.max() / m), math.floor(my.max() / m)
def where(L, i, j, k=1, year=''): return os.path.expanduser(f"~/.cache/skywright-real/{L['id']}/phototiles{'' if k == 1 else k}{year and '-' + year}/{i}_{j}.jpg")
def block(L, i, j):
    p = where(L, i, j)
    if os.path.exists(p): return p
    m = lattice(L) * BLOCK; bb = [i * m, j * m, (i + 1) * m, (j + 1) * m]
    q = dict(bbox=','.join(f'{v:.2f}' for v in bb), bboxSR=3857, imageSR=3857, size=f'{BLOCK},{BLOCK}', format='jpg', compressionQuality=92, renderingRule=json.dumps({'rasterFunction': 'NaturalColor'}), interpolation='RSP_BilinearInterpolation', f='image')
    return B.naip_block(B.NAIP + '?' + urllib.parse.urlencode(q), p)
# where the survey's year was photographed late in the day, its shadows too large to lift: another year's there, within an outline (km), over into the other within SEAM m, in its colours (matched)
PATCH = {'canyon': ('2023', [[11.5, -36], [14.4, -36], [14.4, -32.4], [15.6, -29.6], [16.6, -28.9], [17.6, -28.2], [17.6, -26.7], [16, -26.3], [15.4, -24.5], [15.1, -22.7], [11.5, -22.7]])}; SEAM = 400 # (the east wall below Desert View; its far side a way back from the rim)
def bounds(L): p = np.array(PATCH[L['id']][1]) * 1000; return *p.min(0), *p.max(0)
# how much of it there is at a point
def inside(L, X, Z):
    P_ = np.array(PATCH[L['id']][1], np.float32) * 1000; far = np.full(np.broadcast(X, Z).shape, 1e9, np.float32); in_ = np.zeros(far.shape, bool)
    for (a, b), (c, e) in zip(P_, np.roll(P_, -1, 0)):
        u, v = c - a, e - b; t = np.clip(((X - a) * u + (Z - b) * v) / (u * u + v * v), 0, 1); far = np.minimum(far, np.hypot(X - a - t * u, Z - b - t * v))
        if v: in_ ^= ((b > Z) != (e > Z)) & (X < a + (Z - b) * u / v)
    w = np.clip(np.where(in_, far, -far) / SEAM + .5, 0, 1).astype(np.float32); return w * w * (3 - 2 * w)
PAD = 180 # (m of its neighbours each tile is made with)
def wanted(L, k=1):
    if k > 1: a, b, c, d = under(L, *L['hi'], 300, k); return [(p, q) for p in range(a, c + 1) for q in range(b, d + 1)]
    i0, j0, _, _ = tiles(L); want = set()
    for j, i in np.argwhere(choose(L)):
        a, b, c, d = under(L, (i + i0) * TILE, (j + j0) * TILE, TILE, PAD); want |= {(p, q) for p in range(a, c + 1) for q in range(b, d + 1)}
    return sorted(want)
# those of PATCH's year
def patched(L, k=1):
    x0, z0, x1, z1 = bounds(L); hx, hz, S = L['hi']; m = lattice(L) * BLOCK * k; X, Z = np.meshgrid(np.linspace(max(x0, hx) - 400, x1 + 400, 9), np.linspace(max(z0, hz) - 400, z1 + 400, 9)); mx, my = B.merc(*B.to_latlon(L, X, Z)); all_ = set(wanted(L, k))
    return [w for w in ((p, q) for p in range(math.floor(mx.min() / m), math.floor(mx.max() / m) + 1) for q in range(math.floor(my.min() / m), math.floor(my.max() / m) + 1)) if w in all_]
def fetch(L):
    want = wanted(L)
    todo = [w for w in want if not os.path.exists(where(L, *w))]; print(f'{len(want)} blocks, {len(todo)} to fetch', flush=True); bad = 0
    def one(w):
        try: block(L, *w); return 0
        except RuntimeError as e: print(w, e, flush=True); return 1
    with ThreadPoolExecutor(8) as ex:
        for k, r in enumerate(ex.map(one, todo)):
            bad += r
            if k % 50 == 49: print(f'  {k + 1}/{len(todo)}, {bad} failed', flush=True)
    print('done,', bad, 'failed', flush=True); return bad

# Switzerland's own photograph (swisstopo SWISSIMAGE, open data: free use, its source named), as its map service has it: tiles of 256 px, level 18 is .4 m a pixel here
SWISS = {'lauterbrunnen': 18}; LUSH, HOUSES, VALLEY = 22, 14, (12, 4, 20, 14) # (how much greener than its red and blue a meadow may be; houses a tile, to be worth a sharp one; tiles of the valley of Lauterbrunnen)
def swissTile(L, z, i, j):
    p = cached(L, f'swissimage{z}/{i}_{j}.jpg')
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True); r = urllib.request.Request(f'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{i}/{j}.jpeg', headers={'User-Agent': 'Mozilla/5.0'})
        for t in range(4):
            try: b = urllib.request.urlopen(r, timeout=40).read(); break
            except urllib.error.HTTPError as e:
                if e.code in (400, 404): b = b''; break
                if t == 3: raise
            except OSError:
                if t == 3: raise
        q = f'{p}.{os.getpid()}.{threading.get_ident()}'; open(q, 'wb').write(b); os.replace(q, p)
    return np.asarray(Image.open(p).convert('RGB')) if os.path.getsize(p) else None
def swiss(L, x0, z0, n, d, k=1):
    z = SWISS[L['id']] - round(math.log2(k)); N = 256 * 2 ** z; half = math.pi * B.RM; t = (np.arange(n) + .5) * d
    def px(X, Z): mx, my = B.merc(*B.to_latlon(L, X, Z)); return (mx / half + 1) / 2 * N, (1 - my / half) / 2 * N
    u, v = px(*np.meshgrid(x0 + t[::max(1, n // 64)], z0 + t[::max(1, n // 64)])); a, c = int(u.min() // 256), int(u.max() // 256) + 1; b, e = int(v.min() // 256), int(v.max() // 256) + 1
    W = np.zeros(((e - b + 1) * 256, (c - a + 1) * 256, 3), np.uint8); ks = [(i, j) for i in range(a, c + 1) for j in range(b, e + 1)]
    with ThreadPoolExecutor(8) as ex:
        for (i, j), q in zip(ks, ex.map(lambda q: swissTile(L, z, *q), ks)):
            if q is not None: W[(j - b) * 256:(j - b + 1) * 256, (i - a) * 256:(i - a + 1) * 256] = q
    out = np.zeros((n, n, 3), np.float32)
    for r in range(0, n, 512): u, v = px(*np.meshgrid(x0 + t, z0 + t[r:r + 512])); out[r:r + 512] = np.stack([ndimage.map_coordinates(W[..., q], [v - b * 256 - .5, u - a * 256 - .5], order=1, output=np.float32, mode='nearest') for q in range(3)], -1)
    return out, ~ndimage.binary_dilation((out.max(-1) < 3) | (out.min(-1) > 253) & (ndimage.uniform_filter(out.min(-1), 9) > 253.9), iterations=2)

# its colours: old snow and ice as fresh snow is (white, not the grey of August); and what is dark over some 200 m together, a slope in the shade or a wood on one, lighter (lightened: how much, a point
# every 80 m of the place, tone.npy). Near, whole and far photograph are all made so: they go over into each other with nothing to be matched
def snowy(L, p, x0, z0, d, raw=None): # (raw: as the survey has it, by which snow is told: in the sun white, in the shade a light blue; pale scree and limestone are neither)
    raw = np.asarray(p if raw is None else raw, np.float32)
    g = p[..., 1] - (p[..., 0] + p[..., 2]) / 2; p = p.copy(); p[..., 1] -= np.maximum(g - LUSH, 0) * .6 # (a well-fed meadow in June: the game's own sun makes neon of it)
    n = len(p); f = max(1, n // 128); t = (np.arange(0, n, f) + .5) * d; high = np.clip((heightAt(L, x0 + t, z0 + t) - 1900) / 350, 0, 1); high = high.repeat(f, 0).repeat(f, 1)[:n, :n]
    c = (high * np.clip((raw[..., 2] - raw[..., 0] - 4) / 14, 0, 1))[..., None]; pl = np.maximum(p @ LUM, raw @ LUM)[..., None]; p = p * (1 - c) + pl * (.5 + .5 * raw / np.maximum(raw @ LUM, 1)[..., None]) * c # (the shade up there is blue: calm had made it brown)
    l = p @ LUM; rl = raw @ LUM; sun = np.clip((rl - 178) / 34, 0, 1) * np.clip(1 - (raw.max(-1) - raw.min(-1) - 18) / 26, 0, 1); shade = np.clip((rl - 104) / 26, 0, 1) * np.clip((raw[..., 2] - raw[..., 0] - 5) / 8, 0, 1) * (1 - sun); w = (high * np.maximum(sun, shade))[..., None]; snow = np.maximum(rl, p.mean(-1))[..., None]; blue = (shade / np.maximum(sun + shade, 1e-3))[..., None] * np.array([-.05, 0, .05], np.float32); k = np.where(l > 105, (105 + (l - 105) * .55) / np.maximum(l, 1), 1)[..., None] # (what is pale and no snow, a road, a roof: not so bright that the game's sun burns it out)
    return p * k * (1 - w) + (255 - (255 - snow) * .55 * np.array([1.02, 1, .97], np.float32)) * (1 + blue) * w
# what stood on the ground that day taken back out of it, as far as it goes: the shadows of trees and houses (the game casts its own), glaring cars and awnings, and any colour no ground has (red, blue, pink)
def calm(p, d):
    p = np.asarray(p, np.float32); m = G(p, max(9 / d, .8)); l, ml = np.maximum(p @ LUM, 6), np.maximum(m @ LUM, 6); k = np.clip(.8 * ml / l, 1, 2.4) ** .8 * np.clip(1.4 * ml / l, .55, 1); w = np.clip((k - 1) / .8, 0, .7)[..., None]
    q = p * k[..., None] * (1 - w) + m * (l * k / ml)[..., None] * w; r, g, b = q[..., 0], q[..., 1], q[..., 2]; odd = np.clip(np.maximum(b - g + 1, r - g - 20) / 22, 0, 1)[..., None]
    return q * (1 - odd) + (q @ LUM)[..., None] * np.array([1.04, 1, .9], np.float32) * odd
def heightAt(L, x, z):
    global HTS
    if HTS is None: HTS = [heightsOf(L, q) for q in ('hi', 'far')]
    o = None
    for (H, sp), q in zip(HTS[::-1], ('far', 'hi')): x0, z0, S = L[q]; v = H[np.clip(((z - z0) / sp).astype(int), 0, len(H) - 1)][:, np.clip(((x - x0) / sp).astype(int), 0, len(H) - 1)]; o = v if o is None else np.where(((z > z0) & (z < z0 + S))[:, None] & ((x > x0) & (x < x0 + S)), v, o)
    return o
HTS = None
def lightened(b): return np.clip((80 / np.maximum(b @ LUM, 12)) ** .5, 1, 1.7)[..., None].repeat(3, -1)
def swissWhole(L):
    at = f"{ROOT}/assets/real/{L['id']}/"; x0, z0, S = L['hi']; n = L['hiImg']; o, h = swiss(L, x0, z0, n, S / n, 16); k = n // 512; g = lightened(G(o.reshape(512, k, 512, k, 3).mean((1, 3)), 2.)); np.save(cached(L, 'tone.npy'), g.astype(np.float32))
    Image.fromarray(np.clip(snowy(L, calm(o, S / n), x0, z0, S / n, o) * toned(L, x0, z0, n, S / n, g) + .5, 0, 252).astype(np.uint8)).save(at + 'hi.jpg', quality=88, subsampling=0, optimize=True)
    x0, z0, S = L['far']; n = L['farImg']; o, h = swiss(L, x0, z0, n, S / n, 256); Image.fromarray(np.clip(snowy(L, o, x0, z0, S / n) * lightened(G(o, 160 / (S / n))) + .5, 0, 252).astype(np.uint8)).save(at + 'far.jpg', quality=88, subsampling=0, optimize=True)

# ---- the tiles
fine_ = lambda a, s: ndimage.gaussian_filter(a, (s, s) + (0,) * (a.ndim - 2), truncate=3)
def G(a, s): # (a wide one on a smaller copy: the same to a thousandth, twenty times as fast)
    f = int(s / 4)
    if f < 2: return fine_(a, s)
    h, w = a.shape[:2]; H, W = -(-h // f), -(-w // f); b = np.pad(a, ((0, H * f - h), (0, W * f - w)) + ((0, 0),) * (a.ndim - 2), mode='edge').reshape(H, f, W, f, *a.shape[2:]).mean((1, 3)); b = fine_(b, s / f)
    y, x = [np.clip((np.arange(n) + .5) / f - .5, 0, m - 1) for n, m in ((h, H), (w, W))]; j, i = [np.minimum(v.astype(int), m - 2) if m > 1 else v.astype(int) for v, m in ((y, H), (x, W))]; t, u = [(v - k).astype(np.float32).reshape(sh + (1,) * (a.ndim - 2)) for v, k, sh in ((y, j, (-1, 1)), (x, i, (1, -1)))]
    j1, i1 = np.minimum(j + 1, H - 1), np.minimum(i + 1, W - 1); p = b[j] * (1 - t) + b[j1] * t; return p[:, i] * (1 - u) + p[:, i1] * u
def over(p, w, s): return G(p * w[..., None], s) / (G(w, s)[..., None] + 1e-5) # (the mean of p round each point, over where w is)
LUM = np.array([.3, .59, .11], np.float32)
# shadows lifted to KEEP of the sunlit ground round them. Not by a factor: a pixel half in shadow would come out far too red. Each is part sun, part shade: what it lacks is added
KEEP = .78
def lifted(p, k=1): # (k: how much coarser its pixels are than SRC)
    l = G(p @ LUM, .7); usual = over(l[..., None], (l > 65).astype(np.float32), 40 / k)[..., 0]; usual = np.where(usual > 20, usual, 110); core = (l < np.minimum(.52 * usual, 70)) & (p[..., 2] > .8 * p[..., 0]); core = ndimage.binary_opening(core, iterations=2 if k == 1 else 1)
    if not core.any(): return p
    c = core.astype(np.float32); near = np.clip(G(ndimage.binary_dilation(core, iterations=3).astype(np.float32), 1.2) * 1.3, 0, 1)[..., None]; lit = (~ndimage.binary_dilation(core, iterations=5) & (l > .6 * usual)).astype(np.float32)
    L, S = over(p, lit, 45 / k), over(p, c, 18 / k); hasL = np.clip(G(lit, 45 / k) * 40, 0, 1)[..., None]; L = L * hasL + np.array([140, 118, 92], np.float32) * (1 - hasL); lL, lS = L @ LUM, S @ LUM
    r = p @ LUM; a = np.clip((r - lS * 1.15) / np.maximum(lL * .85 - lS * 1.15, 8), 0, 1)[..., None]; d = ((G(p, .8) - S) @ LUM)[..., None] * L / np.maximum(lL, 1)[..., None]; in_ = np.clip(G(c, 1.2) * 2 - 1, 0, 1)[..., None]; o = p + (1 - a) * (KEEP * L - p + (d * 2 + (p - S) * .4) * in_ + (p - S) * (1 - in_))
    # (its edge: no brighter than either side, of the ground's own colour)
    e = 1 - in_; lo = o @ LUM; top = np.maximum(r, KEEP * lL * 1.02); o = o * (1 - e) + e * L * (np.minimum(lo, top) / np.maximum(lL, 1))[..., None] * (1 - a) + e * a * o; return p + (o - p) * near
# n x n points of the survey's photo d m apart from (x0, z0), and where there is any
def survey(L, x0, z0, n, d, k=1):
    o, h = sheet(L, x0, z0, n, d, k); P_ = PATCH.get(L['id'])
    if not P_: return o, h
    w = inside(L, (x0 + (np.arange(n, dtype=np.float32) + .5) * d)[None], (z0 + (np.arange(n, dtype=np.float32) + .5) * d)[:, None])
    if not w.any(): return o, h
    q, r = sheet(L, x0, z0, n, d, k, P_[0]); w = (w * r)[..., None]; return o * (1 - w) + q * matched(L, x0, z0, n, d) * w, h | (w[..., 0] > .99)
# what the other year's colours are to be multiplied by: the two compared, blurred, where both are in the sun
def matched(L, x0, z0, n, d):
    y = PATCH[L['id']][0]; a, b, c, e = bounds(L); f = cached(L, f'match-{y}.npy'); D = 20; a, b, N = a - 600, max(b, L['hi'][1]), int(max(c - a, e - b) + 1200) // D
    if not os.path.exists(f):
        p, h = sheet(L, a, b, N, D, WHOLE); q, r = sheet(L, a, b, N, D, WHOLE, y); lit = (h & r & (p @ LUM > 75) & (q @ LUM > 75)).astype(np.float32); g = [over(v, lit, 40) for v in (p, q)]; g = g[0] / np.maximum(g[1], 1); g = np.where(G(lit, 40)[..., None] > .02, g, np.median(g[lit > 0], 0)); print('matched', y, g.mean((0, 1)).round(3), g.min().round(2), g.max().round(2), flush=True); np.save(f, g.astype(np.float32))
    g = np.load(f); at = np.meshgrid((z0 + (np.arange(n) + .5) * d - b) / D - .5, (x0 + (np.arange(n) + .5) * d - a) / D - .5, indexing='ij'); return np.stack([ndimage.map_coordinates(g[..., k], at, order=1, mode='nearest', output=np.float32) for k in range(3)], -1)
def sheet(L, x0, z0, n, d, k=1, year=''):
    if L['id'] in SWISS: return swiss(L, x0, z0, n, d, k)
    m = lattice(L) * k; a, b, c, e = under(L, x0, z0, n * d, 0, k); W = np.zeros(((e - b + 1) * BLOCK, (c - a + 1) * BLOCK, 3), np.uint8)
    for p in range(a, c + 1):
        for q in range(b, e + 1):
            if os.path.exists(where(L, p, q, k, year)): y, x = (e - q) * BLOCK, (p - a) * BLOCK; W[y:y + BLOCK, x:x + BLOCK] = np.asarray(Image.open(where(L, p, q, k, year)).convert('RGB'))
    out = np.zeros((n, n, 3), np.float32); t = (np.arange(n) + .5) * d
    for r in range(0, n, 512): X, Z = np.meshgrid(x0 + t, z0 + t[r:r + 512]); mx, my = B.merc(*B.to_latlon(L, X, Z)); at = [(e + 1) * BLOCK - my / m - .5, mx / m - a * BLOCK - .5]; out[r:r + 512] = np.stack([ndimage.map_coordinates(W[..., c_], at, order=1, output=np.float32, mode='nearest') for c_ in range(3)], -1)
    return out, ~ndimage.binary_dilation(out.max(-1) < 3, iterations=2)
# the place's whole photograph made of the same: hi.jpg. In the broad tone of the one it had (kept in the cache), which its far one goes with
def cached(L, f): return os.path.expanduser(f"~/.cache/skywright-real/{L['id']}/{f}")
def whole(L):
    if L['id'] in SWISS: return swissWhole(L)
    import shutil; x0, z0, S = L['hi']; n = L['hiImg']; at = f"{ROOT}/assets/real/{L['id']}/"; was = cached(L, 'hi-before.jpg')
    if not os.path.exists(was): shutil.copy(at + 'hi.jpg', was)
    o, h = survey(L, x0, z0, n, S / n, WHOLE); print('there:', h.mean().round(4), flush=True); own = np.asarray(Image.open(was)).astype(np.float32); o = np.where(h[..., None], lifted(o, WHOLE), own); k = n // 512; small = lambda a: a.reshape(512, k, 512, k, 3).mean((1, 3)); g = G(small(own), 18) / np.maximum(G(small(o), 18), 1); print('tone', g.mean((0, 1)).round(3), g.min().round(2), g.max().round(2), flush=True)
    np.save(cached(L, 'tone.npy'), g.astype(np.float32)); o = o * np.where(h[..., None], toned(L, x0, z0, n, S / n, g), 1); im = Image.fromarray(np.clip(o + .5, 0, 255).astype(np.uint8)); im.save(at + 'hi.jpg', quality=88, subsampling=0, optimize=True)
    for q in L.get('hiTiers', ()): im.resize((q, q), Image.LANCZOS).save(f'{at}hi-{q // 1024}k.jpg', quality=88, optimize=True)
def toned(L, x0, z0, n, d, g=None):
    g = np.load(cached(L, 'tone.npy')) if g is None else g; hx, hz, S = L['hi']; f = 512 / S; t = (np.arange(n) + .5) * d; at = np.meshgrid((z0 + t - hz) * f - .5, (x0 + t - hx) * f - .5, indexing='ij'); return np.stack([ndimage.map_coordinates(g[..., c], at, order=1, mode='nearest', output=np.float32) for c in range(3)], -1)
class Photo:
    def __init__(self, L):
        self.L = L; self.hi = np.load(cached(L, 'hi.npy'), mmap_mode='r') # (one copy, whoever reads it: make)
        self.f = self.hi.shape[0] / L['hi'][2]
    # the place's own over n x n points d m apart from (x0, z0)
    def own(self, x0, z0, n, d):
        hx, hz, _ = self.L['hi']; f = self.f; i0, j0 = int((x0 - hx) * f) - 2, int((z0 - hz) * f) - 2; m = int(n * d * f) + 6; N = self.hi.shape[0]; J, I = np.clip(np.arange(j0, j0 + m), 0, N - 1), np.clip(np.arange(i0, i0 + m), 0, N - 1); A = self.hi[J][:, I].astype(np.float32)
        t = (np.arange(n) + .5) * d; at = np.meshgrid((z0 + t - hz) * f - .5 - j0, (x0 + t - hx) * f - .5 - i0, indexing='ij'); return np.stack([ndimage.map_coordinates(A[..., c], at, order=1, mode='nearest') for c in range(3)], -1)
    def tile(self, i, j, n, fine):
        L = self.L; d = TILE / n
        if not fine: a = self.own(i * TILE, j * TILE, n, d); return a
        k = 150; N = n + 2 * k; x0, z0 = i * TILE - k * d, j * TILE - k * d
        if L['id'] in SWISS: q = 48 * n // FINE; o, h = swiss(L, i * TILE - q * d, j * TILE - q * d, n + 2 * q, d, FINE // n); raw = o[q:-q, q:-q]; o = calm(o, d)[q:-q, q:-q]; return np.clip(snowy(L, o, i * TILE, j * TILE, d, raw) * toned(L, i * TILE, j * TILE, n, d), 0, 252)
        o, h = survey(L, x0, z0, N, d); own = self.own(x0, z0, N, d); g = toned(L, x0, z0, N, d); return np.where(h[..., None], lifted(o) * g, own)[k:-k, k:-k]
def make(L, box, rest=False):
    from concurrent.futures import ProcessPoolExecutor
    np.save(cached(L, 'hi.npy'), np.asarray(Image.open(f"{ROOT}/assets/real/{L['id']}/hi.jpg")))
    fine = choose(L); i0, j0, i1, j1 = tiles(L); out = f"{ROOT}/assets/real/{L['id']}/photo"; os.makedirs(out, exist_ok=True); T = [(i, j, bool(fine[j - j0, i - i0])) for j in range(j0, j1) for i in range(i0, i1) if (not box or (box[0] <= i < box[2] and box[1] <= j < box[3])) and not (rest == 'high' and heightAt(L, np.arange(i, i + 1.01, .1) * TILE, np.arange(j, j + 1.01, .1) * TILE).max() < ALP) and not (rest and rest != 'high' and (rest != 'all' and not fine[j - j0, i - i0] or os.path.exists(f'{out}/{i}_{j}.avif')))]; n = [0, 0]
    with ProcessPoolExecutor(6, initializer=begin, initargs=(L, TILE)) as ex:
        for k, (f, b) in enumerate(ex.map(one, T, chunksize=4)):
            n[f] += b
            if k % 100 == 99: print(f'  {k + 1}/{len(T)}', flush=True)
    is_, h = [], hashlib.sha256(); there = sorted((int(q), int(p)) for p, q in (f[:-5].split('_') for f in os.listdir(out) if f.endswith('.avif')))
    for j, i in there:
        h.update(open(f'{out}/{i}_{j}.avif', 'rb').read())
        if is_ and is_[-3] == j and is_[-1] == i - 1: is_[-1] = i
        else: is_ += [j, i, i]
    json.dump({'v': 1, 'id': h.hexdigest()[:12], 'tile': TILE, 'is': is_}, open(f"{ROOT}/assets/real/{L['id']}/photo.json", 'w'), separators=(',', ':')); print(f'{len(T)} tiles: {n[1] / 1e6:.1f} MB sharp, {n[0] / 1e6:.1f} MB plain; {len(there)} there')
def begin(L, tile): global PH, TILE; TILE = tile; PH = Photo(L); PH.out = f"{ROOT}/assets/real/{L['id']}/photo"
def one(t):
    i, j, fine = t; mid = not fine and PH.L['id'] in SWISS and heightAt(PH.L, np.arange(i, i + 1.01, .1) * TILE, np.arange(j, j + 1.01, .1) * TILE).max() >= ALP; a = PH.tile(i, j, FINE if fine else MID if mid else COARSE, fine or mid); p = f'{PH.out}/{i}_{j}.avif'; Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8)).save(p + '.tmp', 'AVIF', quality=25 if mid else 45, speed=4 if mid else 6, max_threads=1); os.replace(p + '.tmp', p); return fine, os.path.getsize(p)

if __name__ == '__main__':
    L = {**B.LOCS[sys.argv[1]], 'id': sys.argv[1]}; TILE = TILES.get(sys.argv[1], TILE); what = sys.argv[2]
    if what == 'choose': f = choose(L); print('\n'.join(''.join('#' if v else '.' for v in r) for r in f), f.sum(), 'of', f.size)
    elif what == 'fetch': sys.exit(1 if fetch(L) else 0)
    elif what == 'whole': whole(L)
    elif what == 'make': make(L, [int(v) for v in sys.argv[3:7]])
    elif what == 'rest': make(L, None, sys.argv[3] if len(sys.argv) > 3 else True)
