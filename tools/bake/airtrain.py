"""JFK's AirTrain (#1024): its guideway as placed parts (kern/parts.h): down the middle of the Van Wyck from Jamaica, from Howard Beach, and round the terminals. Its stations: stations.py, after this.

     <a python with numpy, scipy, shapely> tools/bake/airtrain.py

Where it runs: OpenStreetMap's (tools/bake/rail/airtrain.json), the depot's yard as bare tracks on the ground. How high: 5.9 m clear over whatever lies under it where the map has a bridge, on the ground where it has none, under it where it
has a tunnel (taxiways); solved for all its tracks as one net, no steeper than 6%; 9.5% where it has to come up out of a tunnel between two roads. The ground is not cut, so a tunnel's ramp goes down in a box of concrete that sinks into it.
What is built: one trough for two tracks side by side (each track has its half), a flared pier every 30 m or so, none in a traffic lane: where the line runs along a road, a beam under it with a column on either side; where there is no room for that either, none, if the next ones are near enough."""
import collections, heapq, json, math, os
from pathlib import Path
import numpy as np, shapely
from scipy.ndimage import median_filter
from scipy.spatial import cKDTree
import railways, railset
from railset import Places, UP
SQ = Path(__file__).resolve().parents[2] / 'assets/real/nyc/squares'; M = dict(lat0=40.7773, lon0=-73.8774, north=32); STEP = 5.; STEEP = .058; CLEAR = 5.9 + 2.45; DECK = -.25; OUT = 2.3; L = STEP / 2


def parts():
    """y = 0: the rails' ties' height, as every other track's; the deck's top lies 25 cm under it. x = 0: the track's middle; the outer side is +x"""
    P = {}
    def part(n):
        def f(g): P[n] = g; return g
        return f
    @part('air_track')
    def _(s, near):
        for x in (-.7525, .7525): s.box('pier', x - .22, x + .22, DECK, .03, -L, L, 'bfk'); s.box('rail', x - .04, x + .04, .03, .15, -L, L, 'b')
        s.box('st_grey', -.16, .16, -.02, .1, -L, L, 'b')
        if near:
            for z in np.arange(-L + .6, L, 1.25): s.box('pier', -.2, .2, DECK, -.02, z - .12, z + .12, 'bt')
        s.box('rail', -1.36, -1.3, .1, .3, -L, L)
    @part('air_outer')                      # the half of the trough on its outer side, with its wall
    def _(s, near): s.tube('air_conc', [(0, -2.35), (.95, -2.35), (1.25, -2.2), (OUT + .02, -1.05), (OUT + .02, .75), (OUT - .18, .75), (OUT - .22, DECK), (0, DECK)], -L, L)
    @part('air_inner')                      # [stretch x: one metre] and on the side of the other track
    def _(s, near): s.box('air_conc', 0, 1, -2.35, DECK, -L, L)
    @part('air_pier')                       # the top of a pier, 4 m: it widens under the trough. y = 0: the trough's underside; x: across. [stretch x a little]
    def _(s, near):
        R = [(0, 1.95, 1.0), (-.5, 1.9, 1.0), (-1.3, 1.45, .95), (-2.4, 1.1, .88), (-4, 1.0, .85)] if near else [(0, 1.95, 1.0), (-2, 1.15, .9), (-4, 1.0, .85)]
        for (y1, a1, b1), (y0, a0, b0) in zip(R, R[1:]):
            o = lambda a, b, y: [(-a, y, -b + .25), (-a + .25, y, -b), (a - .25, y, -b), (a, y, -b + .25), (a, y, b - .25), (a - .25, y, b), (-a + .25, y, b), (-a, y, b - .25)]; A, B = o(a0, b0, y0), o(a1, b1, y1)
            for i in range(8): j = (i + 1) % 8; s.quad('air_conc', A[j], A[i], B[i], B[j])
    @part('air_shaft')                      # [stretch y] from y = 0 down to -1
    def _(s, near): s.box('air_conc', -1., 1., -1, 0, -.6, .6, 'tb'); s.box('air_conc', -.75, .75, -1, 0, -.85, .85, 'tb')
    @part('air_box')                        # over a ramp that goes under the ground: [stretch x: one metre] its roof and walls
    def _(s, near): s.box('air_conc', -.5, .5, 4.3, 4.8, -L, L); [s.box('air_conc', *sorted((x * .5, x * .46)), -2, 4.3, -L, L) for x in (-1, 1)]
    @part('air_mouth')                      # [stretch x] its front
    def _(s, near): s.box('air_conc', -.54, .54, 4.2, 5.3, -.3, .3); [s.box('air_conc', *sorted((x * .54, x * .44)), -2, 4.2, -.3, .3) for x in (-1, 1)]
    @part('air_beam')                       # [stretch x: one metre] a beam under the trough, to a column beside the road on either side. y = 0: the trough's underside
    def _(s, near): s.box('air_conc', -.5, .5, -1.5, 0, -.8, .8)
    @part('air_yard')                       # the depot's tracks, on the ground: no train goes there
    def _(s, near):
        for x in (-.7525, .7525): s.box('rail', x - .04, x + .04, .03, .15, -L, L, 'b')
        s.box('pier', -1.3, 1.3, -.3, .03, -L, L, 'b')
    @part('air_bumper')                     # z: the way the track came
    def _(s, near): s.box('steel', -1.1, 1.1, .6, 1.1, 0, .3); [s.box('steel', x - .1, x + .1, .05, .62, .02, .5) or s.beam('steel', (x, 1., .2), (x, .1, 1.3), .07) for x in (-.7, .7)]
    return P


def chains(W):
    """the map's ways put end to end where one goes straight on into the next: [(points x z, what: 2 or 1 bridge, 0 ground, -1 tunnel, each)], the crossovers apart"""
    V = [(np.asarray(g), -1 if t.get('tunnel') == 'yes' and t.get('layer') == '-1' else 1 if t.get('bridge') else 0, t.get('service')) for t, g in W]; at = collections.defaultdict(list); key = lambda p: tuple(np.round(p, 1))
    for i, (g, _, x) in enumerate(V):
        for e in (0, 1): at[key(g[-e])].append((i, e))
    way = lambda i, e: (lambda g: (g[1] - g[0] if e == 0 else g[-2] - g[-1]) / max(np.hypot(*(g[1] - g[0] if e == 0 else g[-2] - g[-1])), 1e-9))(V[i][0]); mate = {}
    for k, L_ in at.items():
        pairs = sorted((float(way(*a) @ way(*b)) + .5 * bool(V[a[0]][2] or V[b[0]][2]), a, b) for n, a in enumerate(L_) for b in L_[n + 1:] if a[0] != b[0])
        for c, a, b in pairs:
            if c < -.9 and a not in mate and b not in mate and V[a[0]][2] == V[b[0]][2]: mate[a] = b; mate[b] = a
    seen, out = set(), []
    for i0, e0 in [(i, e) for i in range(len(V)) for e in (0, 1) if (i, e) not in mate] + [(i, 0) for i in range(len(V))]:
        if i0 in seen: continue
        i, e, P, K = i0, e0, [], []
        while i not in seen:
            seen.add(i); g, k, x = V[i]; g = g if e == 0 else g[::-1]; P.append(g if not P else g[1:]); K.append(np.full(len(P[-1]), k)); n = mate.get((i, 1 - e))
            if not n: break
            i, e = n
        out.append((np.concatenate(P), np.concatenate(K), x))
    return out


def main():
    A = Places(); H = railset.houses(); W = [(e['tags'], [railways.local(M, p['lat'], p['lon']) for p in e['geometry']]) for e in json.load(open(Path(__file__).parent / 'rail/airtrain.json'))['elements']]
    line(A, H, W); railset.into(SQ, 'airtrain', parts(), A)


def tracks(W):
    """the ways as tracks with a point every 5 m"""
    C = []
    for p, k, x in chains(W):
        l = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        if l[-1] < 12: continue
        n = max(int(round(l[-1] / STEP)), 2); u = np.linspace(0, l[-1], n + 1); q = np.c_[np.interp(u, l, p[:, 0]), np.interp(u, l, p[:, 1])]
        for _ in range(6): q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4      # (the map's corners rounded)
        C.append(dict(q=q, k=k[np.clip(np.searchsorted(l, u - 1e-6), 0, len(k) - 1)], cross=x == 'crossover', yard=x == 'yard', n=n))
    return C


def line(A, H, W):
    C = tracks(W)
    Q = np.concatenate([c['q'] for c in C]); K = np.concatenate([c['k'] for c in C]); at = np.r_[0, np.cumsum([c['n'] + 1 for c in C])]; of = np.repeat(np.arange(len(C)), np.diff(at)); g, kd = railset.heights(SQ, Q, kinds=True); kd = kd == 1; g = np.interp(np.arange(len(g)), np.flatnonzero(np.isfinite(g)), g[np.isfinite(g)]); tree = cKDTree(Q)
    print(len(C), 'tracks,', round(len(Q) * STEP / 1000, 1), 'km')
    # ---- how high: the lowest net over what it must clear, no steeper than STEEP
    roads = np.maximum(railset.over(SQ, np.column_stack([Q, g]))[1], g); print('over a bridge at', int((roads > g + 2)[K == 1].sum()), 'places')
    near = tree.query_ball_point(Q, 7.5); base = np.concatenate([median_filter(g[a:b], 31, mode='nearest') for a, b in zip(at, at[1:])]); lane = np.array([kd[l].any() for l in near]); clear = np.full(len(Q), CLEAR); steep = np.full(len(Q), STEEP * .9); under = K < 0
    E = [[] for _ in Q]; pairs = tree.query_pairs(5.6, output_type='ndarray')
    for i in range(len(Q) - 1):
        if of[i] == of[i + 1]: d = float(np.hypot(*(Q[i + 1] - Q[i]))); E[i].append((i + 1, d)); E[i + 1].append((i, d))
    for i, j in pairs:
        if of[i] != of[j] or abs(i - j) > 8: d = float(np.hypot(*(Q[i] - Q[j]))) * .3; E[i].append((j, d)); E[j].append((i, d))
    def cone(v, sg):      # the least that is over v everywhere and no steeper (sg 1); or the most that is under it (-1)
        o = sg * v.copy(); H = [(-x, i) for i, x in enumerate(o) if x > -1e8]; heapq.heapify(H)
        while H:
            x, i = heapq.heappop(H); x = -x
            if x < o[i] - 1e-9: continue
            for j, d in E[i]:
                e = x - (steep[i] + steep[j]) / 2 * d
                if e > o[j] + 1e-9: o[j] = e; heapq.heappush(H, (-o[j], j))
        return sg * o
    def solve():
        low = np.full(len(Q), -1e9); top = np.full(len(Q), 1e9)
        for i, l in enumerate(near): l = [j for j in l if K[j] == K[i]]; low[i] = base[i] - 5.6 if under[i] else max(roads[l]) + clear[i] if K[i] == 1 else base[i] + .3; top[i] = base[i] - 5.4 if under[i] else 1e9
        reach = cone(top, -1); y = np.minimum(cone(low, 1), reach)
        for k in range(160): m = np.array([np.mean([y[j] for j, _ in e]) for e in E]); y = np.where(np.isfinite(m), .5 * y + .5 * m, y); y = np.where(K == 1, np.maximum(y, low - .35), y); y = np.minimum(y, reach + .2)
        return y, low
    # a road that the line meets as it comes up out of a tunnel: it stays under it, or is over it already, and is as steep as that takes there (9.5%), and lower over it (4.5 m clear)
    conflict = lambda y: np.flatnonzero(lane & ~under & (y - base > -5.1) & (y - base < 4.3 + 2.35)); flat = np.array([c['yard'] for c in C])[of]
    for turn in range(4):
        y, low = solve(); bad = conflict(y); bad = bad[~flat[bad] & (K[bad] == 1) | ~flat[bad] & (y[bad] < base[bad] - .5)]; print('   meets a road at', len(bad), 'places', [(*Q[i].round().astype(int).tolist(), round(float(y[i] - base[i]), 1)) for i in bad[::max(1, len(bad) // 10)]])
        if not len(bad) or turn == 3: break
        down = bad[y[bad] - base[bad] < 1]; under[down] = True; zone = np.unique(np.concatenate(tree.query_ball_point(Q[bad], 150.)).astype(int)); steep[zone] = .095; clear[zone] = np.minimum(clear[zone], 4.5 + 2.45)
    for c, a, b in zip(C, at, at[1:]): c['y'] = y[a:b]; c['g'] = g[a:b]; c['b'] = base[a:b]; c['i'] = np.arange(a, b); d = np.gradient(c['q'], axis=0); c['d'] = d / np.hypot(*d.T)[:, None]; sl = np.diff(c['y']) / STEP; c['steep'] = abs(sl).max()
    print('steepest', round(max(c['steep'] for c in C), 3), '; over what it must clear, least:', round(float((y - low)[K == 1].min()), 2), 'm'); bad = (K == 1) & (y < low - .6); print('   lower than it should be at', int(bad.sum()), 'places:', [(*Q[i].round().astype(int).tolist(), round(float(y[i] - low[i]), 1)) for i in np.flatnonzero(bad)[::max(1, int(bad.sum()) // 12)]]); D = np.concatenate([c['d'] for c in C]); cross = np.concatenate([np.full(c['n'] + 1, c['cross']) for c in C])
    os.environ.get('SEE') and np.save(os.environ['SEE'], np.c_[Q, np.concatenate([c['d'] for c in C]), y - base, K])
    # ---- the other track beside each place, on either side
    side = np.full((len(Q), 2), 99.); pal = np.full((len(Q), 2), -1)
    for i, l in enumerate(tree.query_ball_point(Q, 9.6)):
        r = np.array([D[i][1], -D[i][0]])
        for j in l:
            if of[j] == of[i] and abs(i - j) < 9 or cross[j] or abs(y[j] - y[i]) > 1.2: continue
            v = Q[j] - Q[i]; x, a = float(v @ r), float(v @ D[i])
            if abs(a) < 3 and abs(x) > 1.2: k = 0 if x > 0 else 1; side[i, k], pal[i, k] = (abs(x), j) if abs(x) < side[i, k] else (side[i, k], pal[i, k])
    stat = collections.Counter(); feet = []
    for c in C:
        p = np.column_stack([c['q'][:, 0], c['y'], c['q'][:, 1]]); n = c['n']; i0 = c['i'][0]
        for i in range(n):
            plain = c['yard'] and K[i0 + i] < 1; A.row('air_yard' if plain else 'air_track', p[i], p[i + 1], STEP, 1); w = i0 + i; stat['yard'] += plain; deep = (c['y'][i] + c['y'][i + 1]) / 2 - (c['b'][i] + c['b'][i + 1]) / 2
            if deep < -5.2 or c['cross'] or plain: continue
            for k, sg in ((0, 1), (1, -1)):
                x = side[[w, w + 1], k]; x = x[x < 90]
                if len(x) and x.min() < 9.2: A.row('air_inner', p[i], p[i + 1], STEP, sg, sx=float(np.mean(x)) / 2 + .03)
                else: A.row('air_outer', p[i], p[i + 1], STEP, sg)
            if deep < -.7:                  # (a ramp under the ground: in its box; two tracks have one each, side by side)
                A.row('air_box', p[i], p[i + 1], STEP, 1, sx=min(4.6, side[w].min() + .1)); stat['ramp'] += 1
                if i and (c['y'][i] + c['y'][i - 1]) / 2 - c['b'][i] >= -.7 or i + 1 < n and (c['y'][i + 1] + c['y'][min(i + 2, n)]) / 2 - c['b'][i + 1] >= -.7: e = i if i and (c['y'][i] + c['y'][i - 1]) / 2 - c['b'][i] >= -.7 else i + 1; A.put('air_mouth', p[e], math.atan2(*(p[i + 1] - p[i])[[0, 2]]), min(4.6, side[w].min() + .1)); stat['mouths'] += 1
        # piers: one for a pair of tracks, under its middle
        if c['cross']: continue
        s, last = 15., -99.
        while s < n * STEP:
            best = None
            if c['yard'] and K[i0 + min(int(s / STEP), n)] < 1: s += 30.; continue
            for o in sorted(np.arange(-12.5, 12.6, 2.5), key=abs):
                e = (s + o) / STEP; i = int(np.clip(round(e), 1, n - 1)); w = i0 + i; k = int(side[w].argmin()); d = side[w, k] if side[w, k] < 9.2 else 0.
                r = np.array([c['d'][i][1], -c['d'][i][0]]) * (1 if k == 0 else -1); f = c['q'][i] + r * d / 2; best = [*(best or []), (f, i, d, r, abs(o))]
            feet.append((c, best, n)); s += 30.
    ask = np.array([b[0] + q for _, B, _ in feet for b in B for q in ((0, 0), (1.3, 0), (-1.3, 0), (0, 1.3), (0, -1.3))]); h = railset.heights(SQ, ask, kinds=True); h, kd = (v.reshape(-1, 5) for v in h); o = 0; done = []
    S_, bents, wait = [], {}, []
    def pier(e):
        c, B, sc, m, up, gr = e; f, i, d, r, off = B[m]; done.append(f); stat['piers'] += 1; y_ = c['y'][i] - 2.35; t = math.atan2(c['d'][i][0], c['d'][i][1]); wide = 1. if d < 5.6 else (d + 2) / 3.9 * .8; short = min(up / 4., 1.); A.put('air_pier', (f[0], y_ + .05, f[1]), t, wide, short + .02)
        if up > 4: A.put('air_shaft', (f[0], y_ - 3.95, f[1]), t, 1., up - 3.95 + .6)
    for c, B, n in feet:
        S = []
        for m, (f, i, d, r, off) in enumerate(B):
            gr = h[o + m]; up = c['y'][i] - 2.35 - np.nanmedian(gr); S.append((off * .3 + 40 * (kd[o + m] == 1).any() + 30 * (np.nanmax(gr) - np.nanmin(gr) > .8) + 60 * bool(len(H.query(shapely.Point(f), 'intersects'))) + (1e6 if up < 1.2 else 0), m, up, float(np.nanmedian(gr))))
        o += len(B); sc, m, up, gr = min(S); f, i, d, r, off = B[m]
        S_.append((c, B, sc, m, up, gr))
    # where every place for a pier is in a lane: a beam under the trough instead, on one column that stands off its middle, or to one on either side of the road
    lanes = [e for e in S_ if 40 <= e[2] < 1e5]; X = np.arange(-16.8, 17, .4); ask = np.array([f + r * x + np.array([r[1], -r[0]]) * v for c, B, *_ in lanes for f, i, d, r, off in B for x in X for v in (-.9, 0, .9)]); ok = np.zeros(0)
    if len(ask):
        h, k = (v.reshape(-1, 3) for v in railset.heights(SQ, ask, kinds=True)); q = ask[1::3]; pt = shapely.points(q).reshape(-1); inside = np.zeros(len(q), bool); inside[np.unique(H.query(pt, 'dwithin', distance=1.2)[0])] = True; near_ = tree.query(q, k=1)[0]; road = np.c_[k == 1].any(1); ok = (~road & ~inside & np.isfinite(h).all(1) & (near_ > 0)).reshape(-1, len(X)); hh = h[:, 1].reshape(-1, len(X)); o = 0
        for e in lanes:
            best = None
            for m, (f, i, d, r, off) in enumerate(e[1]):
                for x in np.flatnonzero(ok[o + m] & (abs(X) < d / 2 + 2.2)):
                    z = abs(X[x]) + off * .3
                    if e[0]['y'][i] - 3.85 - hh[o + m, x] > 2 and (best is None or z < best[0]): best = (z, f, i, d, r, X[x], X[x], hh[o + m, x], hh[o + m, x])
                least = d / 2 + 2.6; l = [x for x in np.flatnonzero(ok[o + m]) if X[x] < -least]; g_ = [x for x in np.flatnonzero(ok[o + m]) if X[x] > least]
                if l and g_ and e[0]['y'][i] - 2.35 - 1.5 - max(hh[o + m, l[-1]], hh[o + m, g_[0]]) > 2: z = 6 + X[g_[0]] - X[l[-1]] + off * .3; best = (z, f, i, d, r, X[l[-1]], X[g_[0]], hh[o + m, l[-1]], hh[o + m, g_[0]]) if best is None or z < best[0] else best
            o += len(e[1]); bents[id(e)] = best
    for e in S_:
        c, B, sc, m, up, gr = e; b = bents.get(id(e))
        if b:
            _, f, i, d, r, x0, x1, h0, h1 = b
            if done and min(np.hypot(*(f - q)) for q in done) < 17: continue
            y_ = c['y'][i] - 2.35; t = math.atan2(-r[1], r[0]); done.append(f); stat['bents' if x1 > x0 else 'off its middle'] += 1; a, b = (x0 - 1.1, x1 + 1.1) if x1 > x0 else (min(x0 - 1.1, -d / 2 - 1.5), max(x0 + 1.1, d / 2 + 1.5)); w = f + r * (a + b) / 2; A.put('air_beam', (w[0], y_ + .03, w[1]), t, b - a); [A.put('air_shaft', ((f + r * x)[0], y_ - 1.45, (f + r * x)[1]), t, .95, y_ - 1.45 - v + .6) for x, v in {(x0, h0), (x1, h1)}]; continue
        f, i, d, r, off = B[m]
        if sc > 1e5 or (done and min(np.hypot(*(f - q)) for q in done) < 17): continue
        if sc % 100 < 70 and sc >= 40 and not 60 <= sc < 70: wait.append((e, f)); continue
        pier(e)
    for e, f in wait:                       # no room at all: left out, if what stands on either side is near enough
        l = np.array(done) - f; w = e[0]['d'][e[1][e[3]][1]]; a = l @ w; n_ = abs(l @ np.array([w[1], -w[0]])) < 9; a = a[n_]; lo, hi = a[a < 0], a[a > 0]
        if len(lo) and len(hi) and hi.min() - lo.max() < 64: stat['left out'] += 1; continue
        print('   in a lane', f.round().astype(int).tolist(), 'house' if e[2] % 100 >= 60 else ''); stat['piers in a lane'] += 1; pier(e)
    for c in C:                             # its ends, where the map's track ends
        if c['cross']: continue
        for e, j in ((0, 1), (-1, -2)):
            l = [v for v in tree.query_ball_point(c['q'][e], 6) if of[v] != of[c['i'][0]] and abs(y[v] - c['y'][e]) < 1.5 and abs(D[v] @ c['d'][e]) > .95 and abs((Q[v] - c['q'][e]) @ np.array([c['d'][e][1], -c['d'][e][0]])) < 1.5]
            if not l: v = c['q'][j] - c['q'][e]; A.put('air_bumper', (c['q'][e][0], c['y'][e], c['q'][e][1]), math.atan2(*v)); stat['ends'] += 1; print('   ends at', c['q'][e].round(), 'y', round(float(c['y'][e]), 1))
    print(dict(stat)); print('over the ground (m), 10/50/90/100%:', np.percentile((y - base)[K == 1], [10, 50, 90, 100]).round(1))


if __name__ == '__main__': main()
