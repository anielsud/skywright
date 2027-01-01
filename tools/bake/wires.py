"""The wires over New York's electric railways (#1024), as placed parts (kern/parts.h): the Northeast Corridor, NJ Transit's, the New Haven line, Hudson-Bergen's and Newark's trams.

     <a python with numpy, scipy, shapely> tools/bake/wires.py        (after airtrain.py and stations.py)

Which tracks: those OpenStreetMap says have a contact line, in the open: nothing over them (the squares' own bridges), no house, no tunnel; under a bridge the contact wire alone, as low as it must be. Every so far (60 m, less in a curve) the tracks side by side get one
frame: a mast on either side, with an arm each over one track or two, or a beam across over more. A mast stands on the ground or on the bridge, off platforms, other tracks and traffic lanes. From frame to frame: the
contact wire, and what it hangs from. Only drawn close by: it is thin, and there is a lot of it. Heights: over the ties; the trains' pantographs (tools/models/trains/cars.py) reach as high."""
import collections, json, math, os
from pathlib import Path
import numpy as np, shapely
from scipy.spatial import cKDTree
import railways, railset
from railset import Places
NYC = Path(__file__).resolve().parents[2] / 'assets/real/nyc'; SQ = NYC / 'squares'; M = dict(lat0=40.7773, lon0=-73.8774, north=32); SPAN = 60.; HIGH = 5.55; TRAM = 4.9; HANG = 1.3; STEP = 4.; BAY = 5.; REACH = np.arange(2.7, 18, .3)


def parts():
    """y = 0: the contact wire's height, but for the mast's"""
    P = {}
    def part(n):
        def f(g): P[n] = g; return g
        return f
    def strip(s, k, a, b, r, flat=True):      # a wire: one band on edge, one lying
        a, b = np.array(a, float), np.array(b, float); u = np.array([0, r, 0]); x = np.array([r, 0, 0]); s.quad(k, a - u, b - u, b + u, a + u); flat and s.quad(k, a - x, a + x, b + x, b - x)
    @part('wire_span')                      # [stretch z] 60 m, from frame to frame
    def _(s, near):
        h = SPAN / 2; n = 8 if near else 4; y = lambda z: .38 + (HANG - .38) * (z / h) ** 2; strip(s, 'wire', (0, 0, -h), (0, 0, h), .018, near); z = np.linspace(-h, h, n + 1)
        for a, b in zip(z, z[1:]): strip(s, 'wire', (0, y(a), a), (0, y(b), b), .018, near)
        if near: [strip(s, 'wire', (0, 0, v), (0, y(v), v + .01), .008, False) or s.quad('wire', (0, 0, v - .012), (0, 0, v + .012), (0, y(v), v + .012), (0, y(v), v - .012)) for v in np.arange(-h + 6, h, 8.)]
    @part('wire_plain')                     # [stretch z] 20 m, under a bridge: the contact wire by itself
    def _(s, near): strip(s, 'wire', (0, 0, -10), (0, 0, 10), .018, near)
    @part('wire_mast')                      # [stretch y: one metre] an H of steel; y = 0 its top
    def _(s, near):
        if near: [s.box('wire_post', *sorted((x * .15, x * .125)), -1, 0, -.13, .13) for x in (-1, 1)]; s.box('wire_post', -.125, .125, -1, 0, -.012, .012, 'rl')
        else: s.box('wire_post', -.14, .14, -1, 0, -.12, .12, 'b')
    @part('wire_foot')                      # its footing
    def _(s, near): s.box('conc', -.4, .4, -1., .25, -.4, .4, 'b')
    @part('wire_arm')                       # [stretch x: how far the track is, of 3 m] x = 0: the mast, +x: to the track
    def _(s, near):
        r = .035; s.beam('wire_post', (.5, HANG + .55, 0), (3.15, HANG + .1, 0), r); s.beam('wire_post', (.5, .15, 0), (2.95, HANG + .1, 0), r); s.beam('wire_post', (1.4, .58, 0), (2.2, .2, 0), .02); s.beam('wire_post', (2.2, .2, 0), (3.0, .03, 0), .016)
        for y in (HANG + .55, .15): s.beam('wire_rib', (.14, y, 0), (.5, y, 0), .07 if near else .06)
        if near: [s.beam('wire_rib', (x, y, 0), (x + .035, y, 0), .11) for y in (HANG + .55, .15) for x in (.2, .29, .38)]
    @part('wire_beam')                      # [stretch x] a bay of the beam across, 5 m. y = 0: its underside
    def _(s, near):
        h = BAY / 2; s.box('wire_post', -h, h, 0, .1, -.16, .16, 'rl'); s.box('wire_post', -h, h, .72, .82, -.16, .16, 'rl')
        for i in range(4):
            a, b = -h + i * BAY / 4, -h + (i + 1) * BAY / 4; y = (.1, .72) if i % 2 else (.72, .1)
            for z in (-.13, .13) if near else (0,): s.beam('wire_post', (a, y[0], z), (b, y[1], z), .03 if near else .035)
    @part('wire_drop')                      # under it, over a track: y = 0 the contact wire
    def _(s, near):
        s.beam('wire_post', (0, HANG + .42, 0), (0, HANG + .75, 0), .04); s.beam('wire_rib', (0, HANG, 0), (0, HANG + .42, 0), .06); s.beam('wire_post', (1.05, .5, 0), (0, .03, 0), .016); s.beam('wire_post', (1.05, .5, 0), (1.05, HANG + .75, 0), .025)
        if near: [s.beam('wire_rib', (0, y, 0), (0, y + .035, 0), .11) for y in (HANG + .08, HANG + .18, HANG + .28)]
    return P


def electric():
    """the map's tracks every 8 m, and which have a contact line and aren't under ground: 0 none, 1 a railway's, 2 a tram's"""
    P, I, seen = [], [], set()
    for f in ('osm_subway/subway.json', 'osm/ways.json', 'planimetric/city/osm_ext/ways_ext.json'):
        for e in json.load(open(os.path.expanduser('~/.cache/skywright-real/nyc/') + f))['elements']:
            t = e.get('tags') or {}; g = [railways.local(M, q['lat'], q['lon']) for q in e.get('geometry') or [] if q]
            if t.get('railway') not in ('rail', 'light_rail', 'subway') or len(g) < 2 or e['id'] in seen: continue
            seen.add(e['id']); g = np.array(g); s = np.r_[0, np.cumsum(np.hypot(*np.diff(g, axis=0).T))]; u = np.linspace(0, s[-1], int(s[-1] / 8) + 2); P.append(np.column_stack([np.interp(u, s, g[:, k]) for k in (0, 1)]))
            on = 'contact_line' in (t.get('electrified') or '') and t.get('tunnel') != 'yes'; I.append(np.full(len(u), (2 if t['railway'] == 'light_rail' else 1) if on else 0))
    return cKDTree(np.concatenate(P)), np.concatenate(I)


def main():
    P, names = railways.placed(str(SQ), lambda k: 'track' if k in ('track', 'panel', 'panelc', 'panel4', 'panelc4', 'air_track') else 'edge' if k in ('platform_edge', 'st_edge') else 'slab' if k == 'st_slab' else None)
    T = P['track']; T[:, 4] *= [19.8 if names[int(k)][-1] == '4' else 5. if names[int(k)] == 'air_track' else 4.95 for k in T[:, 6]]; C = railways.tracks(T[:, :6]); near, kind = electric()
    U = [np.arange(0, c.len, STEP) for c in C]; Q = [c.at(u) for c, u in zip(C, U)]; D = [c.way(u) for c, u in zip(C, U)]; n = [len(u) for u in U]; of = np.repeat(np.arange(len(C)), n); o = np.r_[0, np.cumsum(n)]; q, d = np.concatenate(Q), np.concatenate(D); tree = cKDTree(q[:, [0, 2]])
    far, i = near.query(q[:, [0, 2]]); E = np.where(far < 4, kind[i], 0); g, gk = railset.heights(SQ, q[:, [0, 2]], kinds=True); H = railset.houses(); pt = shapely.points(q[:, [0, 2]]); house = np.zeros(len(q), bool); house[np.unique(H.query(pt, 'intersects')[0])] = True
    E[np.isnan(g) | (g - q[:, 1] > 1.2)] = 0; side = np.column_stack([d[:, 1], -d[:, 0]]); room = np.min([railset.over(SQ, np.column_stack([q[:, [0, 2]] + side * x, q[:, 1] + 3]))[0] for x in (-3, 0, 3)], 0) - q[:, 1]; need = np.where(E == 2, TRAM, HIGH)      # (how far up it is free)
    wired = (E > 0) & (room > need + HANG + 1.8) & ~house; bridge = (E > 0) & ~house & ~wired & (room > 4.9); print(round((E > 0).sum() * STEP / 1000), 'km of track with a wire,', round(wired.sum() * STEP / 1000), 'in the open,', round(bridge.sum() * STEP / 1000, 1), 'under a bridge high enough,', round(((E > 0) & (room <= 4.9)).sum() * STEP / 1000, 1), 'under one too low')
    # (a hole of a point or two in what the map says; then what is too short to bother with)
    edge = cKDTree(np.concatenate([P['edge'][:, [0, 2]], P['slab'][:, [0, 2]]])); A = Places(); stat = collections.Counter(); at = [[] for _ in C]; masts = []; lanes = []
    def runs(m, least):
        r = np.split(np.arange(len(m)), np.flatnonzero(np.diff(m.astype(int))) + 1); return [(x[0], x[-1]) for x in r if m[x[0]] and len(x) >= least]
    def group(j):
        """the wired tracks beside place j of them all, across: (how far to the left or right, its place), and every track's"""
        p, w = q[j, [0, 2]], d[j]; s = np.array([w[1], -w[0]]); l = np.array(tree.query_ball_point(p, 34)); v = q[l][:, [0, 2]] - p; al, ac = v @ w, v @ s; k = (abs(al) <= STEP * .6) & (abs(q[l, 1] - q[j, 1]) < 1.3) & (abs(d[l] @ w) > .96); l, ac, al = l[k], ac[k], al[k]; best = {}
        for a, x, y in zip(l, ac, al):
            if of[a] not in best or abs(y) < best[of[a]][2]: best[of[a]] = (x, a, abs(y))
        L = sorted((float(x), int(a)) for x, a, _ in best.values()); m = [x for x, _ in L]; c = min(range(len(L)), key=lambda e: abs(m[e])); lo = hi = c
        while lo and m[lo] - m[lo - 1] < 11.5 and wired[L[lo - 1][1]] and m[hi] - m[lo - 1] < 31: lo -= 1
        while hi + 1 < len(L) and m[hi + 1] - m[hi] < 11.5 and wired[L[hi + 1][1]] and m[hi + 1] - m[lo] < 31: hi += 1
        return L[lo:hi + 1], m, s
    def foot(j, x, sg, m, s):
        """where a mast can stand, from x outwards: how far, and how high its foot is"""
        X = REACH * sg + x; p = q[j, [0, 2]] + X[:, None] * s; h, k = railset.sampled(p); e = edge.query(p)[0]; best = None
        for x_, p_, h_, k_, e_ in zip(X, p, h, k, e):
            clear = min((abs(x_ - v) for v in m), default=9)
            if clear < 2.35 or e_ < 2.2 or not np.isfinite(h_): continue
            deck = h_ < q[j, 1] - 2.5; bad = (abs(x_ - x) - 2.7) * .5 + 7 * any(abs(p_[0] - v[0]) + abs(p_[1] - v[1]) < 5 for v in masts) + 8 * (k_ == 1 and not deck) + 9 * (h_ > q[j, 1] + 2.5) + (6 if len(H.query(shapely.Point(p_), 'intersects')) else 0)
            if best is None or bad < best[0]: best = (bad, x_, (q[j, 1] - .9 if deck else h_), deck)
        return best
    # every point a mast might stand on, asked for at once
    want = np.flatnonzero(wired); s = np.column_stack([d[want][:, 1], -d[want][:, 0]]); railset.sample(SQ, (q[want][:, None, :][:, :, [0, 2]] + s[:, None] * np.r_[-REACH, REACH][None, :, None]).reshape(-1, 2))
    for c in np.argsort([-x.len for x in C]):
        W = wired[o[c]:o[c + 1]]; h = np.unwrap(np.arctan2(D[c][:, 0], D[c][:, 1])) if len(W) > 2 else np.zeros(len(W)); e = np.arange(len(h)); bend = np.abs(h[np.minimum(e + 4, len(h) - 1)] - h[np.maximum(e - 4, 0)]) / (8 * STEP)      # (over 32 m: the pieces of track have small kinks)
        for a, b in runs(W, 4):
            have = sorted(x for x in at[c] if a <= x <= b); marks = [a + 1] + have + [b - 1]; new = []; short = 30 / STEP      # (an end close to a frame needs none of its own)
            for x0, x1 in zip(marks, marks[1:]):
                R = np.percentile(bend[x0:x1 + 1], 90) if x1 > x0 else 0; most = float(np.clip(math.sqrt(8 * .32 / max(R, 1e-5)), 24, SPAN)); k = math.ceil((x1 - x0) * STEP / min(most * 1.12, 64))
                e0, e1 = x0 not in have, x1 not in have
                if e0 and e1 or x1 - x0 > short: new += [x0 + (x1 - x0) * v / max(k, 1) for v in range(0 if e0 else 1, max(k, 1) + (1 if e1 else 0))]
            for x in sorted({int(round(v)) for v in new}):
                if any(abs(x - y) * STEP < 22 for y in at[c]): continue
                j = o[c] + x; L, m, s = group(j); had = lambda e: of[L[e][1]] != c and any(abs(L[e][1] - o[of[L[e][1]]] - y) * STEP < 22 for y in at[of[L[e][1]]])
                while had(0): L.pop(0)
                while had(-1): L.pop()
                f = [foot(j, L[0][0], -1, m, s), foot(j, L[-1][0], 1, m, s)]; t = math.atan2(*d[j]); y = TRAM if E[j] == 2 else HIGH; top = q[j, 1] + y; stat[f'{len(L)} tracks'] += 1
                for v, k in L:
                    at[of[k]].append(k - o[of[k]])
                def mast(e, up): b_, x_, h_, deck = e; w = q[j, [0, 2]] + s * x_; A.put('wire_mast', (w[0], top + up, w[1]), t, 1, top + up - h_ + .3); deck or A.put('wire_foot', (w[0], h_, w[1]), t); stat['masts'] += 1; stat['in a lane'] += b_ >= 8; masts.append((*w, q[j, 1])); return x_
                near_ = [(abs(v @ s), v, w_) for w_ in masts for v in [np.array(w_[:2]) - q[j, [0, 2]]] if abs(v @ d[j][:2]) < 3.2 and 2.3 < abs(v @ s) < 7.5 and abs(w_[2] - q[j, 1]) < .5] if len(L) == 1 else []
                if near_:                       # (the next track's mast carries this one's arm too)
                    r, v, w_ = min(near_, key=lambda z: z[0]); A.put('wire_arm', (w_[0], top, w_[1]), t + (math.pi if v @ s > 0 else 0), r / 3); at[c][-1] += int(round(float(v @ d[j][:2]) / STEP)); stat['two arms on a mast'] += 1
                elif len(L) <= 2 and (f[0] or f[1]) and (len(L) == 1 or f[0] and f[1]):
                    for (v, k), e, sg in ([(L[0], min((z for z in f if z), key=lambda z: z[0]), 0)] if len(L) == 1 else [(L[0], f[0], -1), (L[1], f[1], 1)]):
                        x_ = mast(e, HANG + .8); r = abs(x_ - v); w = q[j, [0, 2]] + s * x_; A.put('wire_arm', (w[0], top + q[k, 1] - q[j, 1], w[1]), t + (math.pi if x_ > v else 0), r / 3)
                elif f[0] or f[1]:              # (a mast on one side only: the beam ends just past the last track, and hangs from it)
                    x0, x1 = (mast(e, HANG + 1.5) if e else L[z][0] + 1.3 * (1 if z else -1) for z, e in ((0, f[0]), (-1, f[1]))); stat['on one leg'] += not (f[0] and f[1]); k = max(1, round((x1 - x0) / BAY)); l = (x1 - x0) / k
                    for z in range(k): w = q[j, [0, 2]] + s * (x0 + (z + .5) * l); A.put('wire_beam', (w[0], top + HANG + .7, w[1]), t, l / BAY)
                    for v, k in L: w = q[k, [0, 2]]; A.put('wire_drop', (w[0], top + q[k, 1] - q[j, 1], w[1]), t)
                else: stat['no room for a mast'] += 1; print('   no mast:', q[j].round().astype(int).tolist(), len(L), 'tracks', [round(v, 1) for v, _ in L], 'all across', [round(v, 1) for v in m], [bool(z) for z in f])
    for c in range(len(C)):                 # from frame to frame, and out past the last
        for a, b in runs(wired[o[c]:o[c + 1]], 4):
            x = np.unique([v for v in at[c] if a <= v <= b]); y = np.array([0, TRAM if np.median(E[o[c] + a:o[c] + b + 1]) == 2 else HIGH, 0])
            for u, v in zip(x, x[1:]): A.row('wire_span', Q[c][u] + y, Q[c][v] + y, SPAN, 1); stat['spans'] += 1
            for u, v in ((a - 1, x[0]), (x[-1], b + 1)) if len(x) else ():
                u, v = max(u, 0), min(v, len(Q[c]) - 1)
                if v > u: A.row('wire_plain', Q[c][u] + y, Q[c][v] + y, 20., 1)
        for a, b in runs(bridge[o[c]:o[c + 1]], 1):
            I = np.arange(max(a - 3, 0), min(b + 4, len(Q[c]))); y = np.minimum(need[o[c] + I], np.where(bridge[o[c] + I], room[o[c] + I] - .3, 99)); y = np.array([y[max(k - 2, 0):k + 3].min() for k in range(len(y))]); I, y = I[1:-1], y[1:-1]      # (the same height two points on, so that it comes down before the bridge)
            for u, v, yu, yv in zip(I, I[1:], y, y[1:]): A.row('wire_plain', Q[c][u] + [0, yu, 0], Q[c][v] + [0, yv, 0], 20., 1)
    L_ = [p[7] * SPAN for p in A.a if p[0] == 'wire_span']; print(dict(stat)); print('spans, m, 5/50/95/100%:', np.percentile(L_, [5, 50, 95, 100]).round()); railset.into(SQ, 'wires', parts(), A)


if __name__ == '__main__': main()
