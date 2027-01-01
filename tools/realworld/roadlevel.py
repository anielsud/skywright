#!/usr/bin/env python3
"""Junctions of the Jungfrau's stored squares where two roads met at different heights, metres of road nearly upright between them (#891, the old layout's fault): each road there is given heights of its own (SPOTS: along its middle,
x, z from the spot, and how high), and all that belongs to it goes along: what is driven on, its walls and undersides, the ground beside it less and less over FADE m; and its lanes, by the same rule (ways.json -> ways.mjs beside this).
A link that no slope could make drivable (GONE) is taken out, its lanes too.

  W: any folder; SQ: the place's squares as they were before (a second time over the same ones is refused)
  python3 tools/realworld/roadlevel.py W list SQ                                         W/list.bin: which squares
  sh tools/bake/squares.sh SQ --country --tell W/tell.bin --of W/list.bin
  node tools/realworld/roadlevel_ways.mjs W SQ tell                                      W/ways.json: the lanes there
  python3 tools/realworld/roadlevel.py W cut SQ                                          W/redo.bin, W/ways2.json, W/s/p (lamps)
  sh tools/bake/squares.sh SQ --country --redo W/redo.bin --of W/list.bin --to W/s
  node tools/realworld/roadlevel_ways.mjs W SQ make                                      W/s/t   (then W/s/n, f, t, p over the place's, and the index as SQUARES.md says)"""
import gzip, json, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from laneclear import KINDS, SIDE, told, split, area
K = {k: i for i, k in enumerate(KINDS)}; FLAT = [K[k] for k in ('ROAD', 'DECK', 'WHITE', 'YELLOW', 'PAVERS', 'GRAVEL')]; EDGE = [K[k] for k in ('WALK', 'KERB', 'SAND', 'LAMP')]; BUILT = [K[k] for k in ('SIDE', 'STONE', 'UNDER', 'PIER')]; STAY = [K[k] for k in ('BALLAST', 'WATER', 'TUBE', 'FLOOR')]
FADE, WIDE, INNER, FINE, REACH = 8., 4.6, 3.7, 5., 75.
# a spot: where; roads: [x, z, height] along the middle of each; low: lanes under the first within the second, m, are another road's, which goes on under it
SPOTS = [
    dict(at=(-4551, 8906), roads=[[(60, -19, 564.7), (32, -8, 564.7), (15, -4, 564.95), (0, -1, 565.), (-25, 2, 565.), (-60, 5, 565.1)], [(2, 0, 565.), (-9, 6, 565.), (-31, 12, 565.2), (-46, 15.5, 565.5), (-66, 17, 566.1)]]),
    dict(at=(-5114, 9024), roads=[[(-64, -19, 564.9), (-42, -17, 564.1), (-19, -17, 563.3), (-2, -19, 562.6), (16, -21.5, 562.4), (29, -25, 562.6)], [(-37, -5, 569.2), (-16, 0, 573.), (-3, 1, 575.9), (8, 2, 578.6), (19, 3, 580.1), (27, 3, 578.5)]]),
    dict(at=(-970, -5350), roads=[[(-22, -14, 588.6), (-20.5, -7.5, 586.8), (-13.5, -5, 584.8), (-7, -2.8, 583.6), (-3, -1.5, 582.7), (2, 0, 582.)], [(17, -62, 576.3), (13, -44, 576.7), (10, -28, 577.7), (7.5, -14, 579.7), (2, 0, 582.), (-1, 14, 579.9), (-8, 33, 579.6), (-13, 49, 580.)]]),
    dict(at=(-1162, -628), roads=[[(50, -10, 569.6), (30, -8, 569.8), (5, -2, 569.8), (-10, 0, 569.6), (-38, 1, 569.3), (-48, 4, 569.1)], [(30, -7.5, 569.8), (3, 3.5, 569.8), (-14, 7, 569.5), (-26, 9, 569.), (-38, 11, 568.3), (-46, 12, 567.9), (-64, 15, 567.1), (-76, 18, 567.3)]], low=(566.1, 48)),
    dict(at=(-1901, -806), low=(609.5, 18), roads=[[(-8, -28, 617.7), (-5.5, -16, 617.6), (0, 0, 616.6)], [(0, 0, 616.6), (-9, 6.5, 617.7), (-12, 13, 618.3), (-12.5, 17, 618.6), (-10, 30, 619.1)], [(0, 0, 616.6), (6, 4, 614.4), (10.5, 10, 612.1), (19, 17.5, 608.6), (25, 21, 606.4), (41, 29, 601.1), (51, 33, 597.8)]]),
    dict(at=(320, -1771), low=(602.9, 48), roads=[[(-57, -16, 602.4), (-49.5, -14, 603.8), (-37, -10, 605.), (-8, -1, 606.), (3, 0, 606.)], [(17, -54, 606.9), (10, -38, 605.), (8, -28, 604.6), (4.5, -10, 605.6), (3, 0, 606.), (-.5, 9, 605.3), (-2.5, 17, 604.6), (-7, 32, 603.9)]])]
# what is taken out: a link's middle line from one road's edge to the other's, half its width; sweep: where, how far round, the walls it had in common with the upper road go too (scraps of them hung there)
GONE = [dict(spot=1, line=[(-8.6, -14.), (-8., -7.), (-5.2, -3.4)], half=6.2, sweep=(-6., -3., 13.))]
def squares(R=REACH): return sorted({(int((s['at'][0] + a) // SIDE), int((s['at'][1] + b) // SIDE)) for s in SPOTS for a in (-R, 0, R) for b in (-R, 0, R)})
def along(P, r):
    """points P [n x 2] against a road [x, z, y]: -> how far off it, its height there"""
    r = np.asarray(r, float); d = np.full(len(P), 1e9); y = np.zeros(len(P)); past = np.zeros(len(P), bool)
    for k, (a, b) in enumerate(zip(r, r[1:])):
        u = b[:2] - a[:2]; t = (P - a[:2]) @ u / (u @ u); c = np.clip(t, 0, 1); e = np.hypot(*(P - a[:2] - c[:, None] * u).T); m = e < d; d[m] = e[m]; y[m] = (a[2] + (b[2] - a[2]) * c)[m]; past[m] = ((k == 0) & (t < -.02) | (k == len(r) - 2) & (t > 1.02))[m]
    return d, y, past
class Spot:
    def __init__(self, s, lanes):
        self.s = s; self.at = np.array(s['at'], float); L = []
        for p in lanes:
            q = np.array(p, float)[:, [0, 2, 1]] - [*self.at, 0]
            for a, b in zip(q, q[1:]): n = max(1, int(np.hypot(*(b - a)[:2]))); L += [a + (b - a) * i / n for i in range(n)]
            L.append(q[-1])
        L = np.array(L); L = L[np.hypot(L[:, 0], L[:, 1]) < REACH + 20]; low = s.get('low')
        if low: L = L[~((np.hypot(L[:, 0], L[:, 1]) < low[1]) & (L[:, 2] < low[0]))]
        self.L = L; self.roads = []
        for r in s['roads']:  # (as it was: the lanes' own heights round each point of its middle, every metre)
            r = np.array(r, float); q = [r[0]]
            for a, b in zip(r, r[1:]): n = max(1, int(np.hypot(*(b - a)[:2]))); q += [a + (b - a) * i / n for i in range(1, n + 1)]
            q = np.array(q); o = []
            for p in q:
                d = np.hypot(*(L[:, :2] - p[:2]).T); k = d < 3.2
                if not k.any(): k = d <= d.min() + .5
                h = L[k, 2]; o.append((np.median(h), h.min(), h.max()))
            self.roads.append((q, np.array(o)))
    def rise(self, P, soft):
        """points P [n x 3: x, height, z, in the world] -> (each one's height as it is to be were it on the road, how much it goes up with the road, how far it is off it, whether it is the road's at all, whether it is another's too)"""
        p = P[:, [0, 2]] - self.at; n = len(p); W = np.zeros(n); Y = np.zeros(n); D = np.zeros(n); off = np.full(n, 1e9); ours = np.zeros(n, bool); many = np.zeros(n, int)
        for q, o in self.roads:
            d, y, past = along(p, q); was = along(p, np.c_[q[:, :2], o[:, 0]])[1]; lo = along(p, np.c_[q[:, :2], o[:, 1]])[1]; hi = along(p, np.c_[q[:, :2], o[:, 2]])[1]
            on = ~past & (P[:, 1] > lo - soft) & (P[:, 1] < hi + soft) & (d < WIDE + FADE); w = np.where(on, 1 / (d * d + .3) ** 2, 0); W += w; Y += w * y; D += w * (y - was); ours |= on; off = np.where(on, np.minimum(off, d), off); many += on & (d < WIDE + 1)
        W = np.maximum(W, 1e-12); return Y / W, D / W, off, ours, many > 1
def finer(D, at, spots):
    """triangles (of a square, cm) near a spot's roads in pieces no longer than FINE m a side; each edge by itself alone, so that both its sides are cut alike; none on the square's border"""
    o = np.array([at[0] * SIDE, at[1] * SIDE], float); out = []; todo = D
    def near(m): return np.any([np.min([along(m + o - s.at, q)[0] for q, _ in s.roads], 0) < WIDE + FADE + 2 for s in spots], 0)
    for _ in range(12):
        V = todo[:, 2:].reshape(-1, 3, 3).astype(float); E = np.roll(V, -1, 1) - V; l = np.hypot(E[..., 0], E[..., 2]); m = (V + np.roll(V, -1, 1)) / 2; on = np.zeros(l.shape, bool)
        for e in range(3): on[:, e] = (l[:, e] > FINE * 100) & near(m[:, e][:, [0, 2]] / 100) & ~(((V[:, e, [0, 2]] == V[:, (e + 1) % 3][:, [0, 2]]) & np.isin(V[:, e, [0, 2]], (0, SIDE * 100))).any(1)) & ~np.isin(todo[:, 1], STAY)
        cut = np.where(on, l, -1); e = cut.argmax(1); k = cut.max(1) > 0; out.append(todo[~k])
        if not k.any(): break
        T, e = todo[k], e[k]; i = np.arange(len(T)); V = T[:, 2:].reshape(-1, 3, 3); a, b, c = V[i, e], V[i, (e + 1) % 3], V[i, (e + 2) % 3]; s = a + b; h = s // 2
        todo = np.concatenate([np.c_[T[:, :2], a, h, c], np.c_[T[:, :2], h, b, c]])
    else: out.append(todo)
    return np.concatenate(out)
def warp(V, kind, spots, tri=False):
    """corners V [n x 3, in the world], of what kind each is -> their heights"""
    y = V[:, 1].copy()
    for s in spots:
        k = np.flatnonzero((np.hypot(V[:, 0] - s.at[0], V[:, 2] - s.at[1]) < REACH + 25) & ~np.isin(kind, STAY))
        if not len(k): continue
        P, kd = V[k], kind[k]; to, up, off, ours, two = s.rise(P, 2.); f = np.isin(kd, FLAT) & ours & (off < WIDE); e = np.isin(kd, EDGE) & ours & (off < WIDE + 1.5); b = np.isin(kd, BUILT); deep = s.rise(P, 4.5); n = P[:, 1].copy()
        n[f] = to[f]; was = to - up; n[e] = to[e] + np.clip(P[e, 1] - was[e], 0, .14)
        j = b & deep[3] & (deep[2] < WIDE + 1.5); n[j] = np.minimum(P[j, 1] + deep[1][j], deep[0][j] + np.where((deep[2][j] < INNER) | deep[4][j], -.15, 1.1))  # (a bridge's body stays under what is driven on, its side walls stand at the edge)
        g = ~(f | e | j) & ours & ~b; w = np.clip(1 - (off - WIDE) / FADE, 0, 1); w = w * w * (3 - 2 * w); n[g] += (up * w)[g]
        v = (e | (kd == K['GROUND'])) & ours & ((off < 3) | (off < INNER) & two); n[v] = np.minimum(n[v], to[v] - .1)  # (the verge of one that runs into another ends at it)
        under = (kd == K['GROUND']) & ours & (off < WIDE) & (n > to - .06); n[under] = to[under] - .06
        for q, o in s.roads:  # (what lay under a road, or beside it no higher, doesn't come up through it)
            d, top, past = along(P[:, [0, 2]] - s.at, q); was = along(P[:, [0, 2]] - s.at, np.c_[q[:, :2], o[:, 2]])[1]; t = ~np.isin(kd, FLAT) & ~past & (P[:, 1] < was + .4) & (d < np.where(b, INNER, INNER + .3)); n[t] = np.minimum(n[t], top[t] - np.where(b[t], .15, .08))
        if len(V) % 3 == 0 and tri:  # (a wall's triangle with a corner under the road is under it whole: else a row of teeth)
            hid = np.zeros(len(V), bool); hid[k] = j & ((deep[2] < INNER) | deep[4]); hid = np.repeat(hid.reshape(-1, 3).any(1), 3)[k] & j; n[hid] = np.minimum(n[hid], deep[0][hid] - .15)
        y[k] = n
    return y
def lamps(W, SQ, S):
    """the street lamps beside those roads stand where the ground is now; one that stood in the carriageway goes (kern/parts.h: a square's places in eight columns, each number what it is more than the one before it)"""
    names = open(f'{SQ}/p/names.txt').read().split('\n'); me = names.index('road_lamp'); os.makedirs(f'{W}/s/p', exist_ok=True); moved = out = 0
    for a, c in told(W):
        f = f'{SQ}/p/{a}_{c}.gz'
        if not os.path.exists(f): continue
        b = gzip.decompress(open(f, 'rb').read()); mark, _, _, base, ns, n, nt = struct.unpack_from('<IiifIII', b); sets = [list(struct.unpack_from('<HBBI', b, 28 + 8 * k)) for k in range(ns)]; at = 28 + 8 * ns; w = np.frombuffer(b, np.uint8, 16 * n, at).reshape(8, 2, n).astype(np.uint16); w = w[:, 0] | w[:, 1] << 8
        q = np.cumsum((w >> 1) ^ (0 - (w & 1)).astype(np.uint16), 1, dtype=np.uint16); keep = np.ones(n, bool); o = 0; did = False
        for t in sets:
            m = t[3]; i = np.arange(o, o + m); o += m
            if t[0] != me or t[2] or not m: continue
            P = np.c_[a * SIDE + q[0, i] / 160, base + q[1, i] / 160, c * SIDE + q[2, i] / 160]; y = P[:, 1].copy()
            for s in S:
                k = np.hypot(P[:, 0] - s.at[0], P[:, 2] - s.at[1]) < REACH + 20
                if not k.any(): continue
                _, up, off, ours, _ = s.rise(P[k], 4.5); f_ = np.clip(1 - (off - WIDE - 1.5) / FADE, 0, 1); y[k] += np.where(ours, up * f_, 0); keep[i[k]] &= ~(ours & (off < 3.2))
            d = np.abs(y - P[:, 1]) > .03; moved += int((d & keep[i]).sum()); q[1, i] = np.round((y - base) * 160).astype(np.uint16); gone = int((~keep[i]).sum()); out += gone; t[3] -= gone; did |= bool(gone or d.any())
        if not did: continue
        q = q[:, keep]; d = np.diff(q, axis=1, prepend=np.zeros((8, 1), np.uint16)).astype(np.uint16); z = (d << 1).astype(np.uint16) ^ (d.astype(np.int16) >> 15).astype(np.uint16); sets = [t for t in sets if t[3]]
        b = struct.pack('<IiifIII', mark, a, c, base, len(sets), q.shape[1], nt) + b''.join(struct.pack('<HBBI', *t) for t in sets) + b''.join((v & 255).astype(np.uint8).tobytes() + (v >> 8).astype(np.uint8).tobytes() for v in z) + b[at + 16 * n:]
        open(f'{W}/s/p/{a}_{c}.gz', 'wb').write(gzip.compress(b, 9, mtime=0))
    print('lamps moved with their road', moved, 'taken out of it', out)
def cut(W, SQ):
    Q = told(W); J = json.load(open(f'{W}/ways.json')); S = [Spot(s, [p for L in J.values() for q in ('l', 't') for p in L[q] if min(np.hypot(a[0] - s['at'][0], a[2] - s['at'][1]) for a in p) < REACH + 60]) for s in SPOTS]
    for s in S:
        for q, o in s.roads: u = np.diff(q[:, 2]) / np.maximum(np.hypot(*np.diff(q[:, :2], axis=0).T), .1); v = np.diff(o[:, 0]); print(s.s['at'], 'steepest', f'{np.abs(u).max():.0%}', 'highest up', (q[:, 2] - o[:, 0]).max().round(1), 'down', (q[:, 2] - o[:, 0]).min().round(1))
    lamps(W, SQ, S); f = open(f'{W}/redo.bin', 'wb'); gone = [(np.array(SPOTS[g['spot']]['at'], float), np.c_[np.array(g['line'], float), np.zeros(len(g['line']))], g['half'], g['spot']) for g in GONE]
    for at, T in Q.items():
        o = np.array([at[0] * SIDE, 0, at[1] * SIDE], float)
        for D in T:
            n = len(D); D = finer(D, at, S); V = D[:, 2:].reshape(-1, 3) / 100. + o; M = V.reshape(-1, 3, 3).mean(1); keep = np.ones(len(D), bool)
            for w, line, half, g in gone:
                d, _, past = along(M[:, [0, 2]] - w, np.r_[line[:1] + (line[0] - line[1]) * .5, line, line[-1:] + (line[-1] - line[-2]) * .8]); own = np.max([np.where(along(M[:, [0, 2]] - w, q)[0] < WIDE + 1.5, along(M[:, [0, 2]] - w, q)[1], -1e9) for q, _ in S[g].roads], 0); keep &= ~((d < half + 1) & ~past & np.isin(D[:, 1], BUILT) & ((own < 0) | (V.reshape(-1, 3, 3)[..., 1].min(1) < own - 1.7)))  # (what carried it, under the roads' own slabs too)
                d, _, past = along(M[:, [0, 2]] - w, line); keep &= ~((d < half) & ~past & ~np.isin(D[:, 1], (K['GROUND'], *STAY)))
            for g in GONE: w = np.array(SPOTS[g['spot']]['at'], float); keep &= ~((np.hypot(*(M[:, [0, 2]] - w - g['sweep'][:2]).T) < g['sweep'][2]) & np.isin(D[:, 1], BUILT) & (M[:, 1] > SPOTS[g['spot']]['roads'][1][1][2] - 9))
            y = warp(V, np.repeat(D[:, 1], 3), S, True); D = D.copy(); D[:, [3, 6, 9]] = np.round(y.reshape(-1, 3) * 100).astype(int); 
            A = D[:, 2:].reshape(-1, 3, 3).astype(float); up = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]); up = np.abs(up[:, 1]) / np.maximum(np.linalg.norm(up, axis=1), 1e-9)
            for w, line, half, g in gone:  # (and what of it still hung on the roads' edges: carriageway on its side, a wall with a corner far down)
                d = along(M[:, [0, 2]] - w, line)[0]; keep &= ~((d < half + 1) & (np.isin(D[:, 1], FLAT) & (up < .8) | np.isin(D[:, 1], BUILT) & (np.ptp(A[..., 1], axis=1) > 220)))
            D = D[keep]; A = D[:, 2:].reshape(-1, 3, 3).astype(float); D = D[(np.linalg.norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), axis=1) > 1) | np.isin(A[..., [0, 2]], (0, SIDE * 100)).any((1, 2))]  # (a sliver on the square's border holds a point the one beside it has)
            f.write(struct.pack('<i', len(D))); f.write(D.astype('<i4').tobytes()); print(at, n, '->', len(D), 'triangles')
    f.close(); out = {}
    for name, L in J.items():
        out[name] = dict(gone=[])
        for q in 'ltw':
            out[name][q] = []
            for i, p in enumerate(L[q]):
                v = np.array(p, float)
                if len(v): v[:, 1] = warp(v, np.full(len(v), K['WALK' if q == 'w' else 'ROAD']), S)
                out[name][q].append(v.round(2).tolist())
                if q == 'l' and len(v):
                    for w, line, half, g in gone:
                        d, _, past = along(v[:, [0, 2]] - w, line)
                        if (d < 3.5).mean() > .6: out[name]['gone'].append(i)
    json.dump(out, open(f'{W}/ways2.json', 'w')); print('lanes taken out', {k: v['gone'] for k, v in out.items() if v['gone']})
if __name__ == '__main__':
    W, how = sys.argv[1:3]
    if how == 'list': have = {tuple(map(int, f[:-3].split('_'))) for f in os.listdir(f'{sys.argv[3]}/n') if f.endswith('.gz')}; np.array([s for s in squares() if s in have], '<i4').tofile(f'{W}/list.bin')
    else: cut(W, sys.argv[3])
