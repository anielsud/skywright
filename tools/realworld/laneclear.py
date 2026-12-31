#!/usr/bin/env python3
"""What stands across a lane taken out of the stored squares (#868): a bridge's side wall that runs on over a side road at a junction, the end of a pier, the edge of a deck. Where a lane goes, a clear way of WIDE m by
LOW to HIGH m over it is cut out of the walls, piers and undersides, and what is then left hanging loose, up to STUB m2 of it, goes too; road, pavement and ground are never cut. Only round the places given, so that no other wall changes.

  W: any folder; SQ: the place's squares; SPOTS.json: [[x, z], ...]; LANES.json: every piece of lane near them, [0 a lane or 1 a turn, x, y, z, x, y, z] each
  python3 tools/realworld/laneclear.py W list SQ SPOTS.json                                W/list.bin: which squares
  sh tools/bake/squares.sh SQ --country --tell W/tell.bin --of W/list.bin
  python3 tools/realworld/laneclear.py W cut SPOTS.json LANES.json                         W/redo.bin, and what was cut, by kind
  sh tools/bake/squares.sh SQ --country --redo W/redo.bin --of W/list.bin --to W/s        (then W/s/n and W/s/f over the place's, and tools/bake/squares_index.mjs as SQUARES.md says)"""
import json, os, struct, sys
import numpy as np
SIDE, NEAR, WIDE, LOW, HIGH, STUB = 400, 14., 3.4, .12, 3.4, 9.; KINDS = 'GROUND ROAD WALK KERB SIDE STONE DECK UNDER PIER TUBE FLOOR LAMP WHITE YELLOW WATER SAND GRAVEL PAVERS BALLAST'.split(); CUT = [KINDS.index(k) for k in ('SIDE', 'STONE', 'UNDER', 'PIER')]
def squares(spots): return sorted({(int((x + a) // SIDE), int((z + b) // SIDE)) for x, z in spots for a in (-25, 25) for b in (-25, 25)})
def told(W):
    d = np.fromfile(f'{W}/tell.bin', '<i4'); o = 0; out = {}
    for a, c in np.fromfile(f'{W}/list.bin', '<i4').reshape(-1, 2).tolist():
        L = []
        for k in range(2): n = d[o]; L.append(d[o + 1:o + 1 + n * 11].reshape(-1, 11).copy()); o += 1 + n * 11
        out[a, c] = L
    assert o == len(d); return out
def way(s):
    """a lane's clear way as planes, n . p <= d inside: its two sides, its ends (a little past them), its floor and its top"""
    a, b = np.array(s[1:4]), np.array(s[4:7]); u = b - a; flat = np.hypot(u[0], u[2]); u /= flat; f = np.array([u[0], 0, u[2]]); w = np.array([-u[2], 0, u[0]]); up = np.array([-u[1] * u[0], 1, -u[1] * u[2]])
    return [(w, w @ a + WIDE / 2), (-w, -w @ a + WIDE / 2), (f, f @ b + .1), (-f, -f @ a + .1), (up, up @ a + HIGH), (-up, -up @ a - LOW)]
def split(P, n, d):
    """a polygon by a plane -> (what is inside, what is outside)"""
    h = P @ n - d; I, O = [], []
    for i in range(len(P)):
        j = (i + 1) % len(P); (I if h[i] <= 0 else O).append(P[i])
        if (h[i] <= 0) != (h[j] <= 0): q = P[i] + (P[j] - P[i]) * (h[i] / (h[i] - h[j])); I.append(q); O.append(q)
    return (np.array(I) if len(I) > 2 else None), (np.array(O) if len(O) > 2 else None)
def area(P): return np.linalg.norm(np.cross(P[1:-1] - P[0], P[2:] - P[0]).sum(0)) / 2
def loose(D, keep, new):
    """the pieces a cut left (new) and the walls they hang on (of D, those kept), without the small ones that hang on nothing -> (which of D, which of new)"""
    old = np.flatnonzero(keep & np.isin(D[:, 1], CUT)); A = np.concatenate([D[old], new]); n = len(A); up = list(range(n)); at = {}
    if not len(new): return keep, np.ones(0, bool)
    def top(i):
        while up[i] != i: up[i] = up[up[i]]; i = up[i]
        return i
    for i, q in enumerate(A[:, 2:].reshape(-1, 3, 3).tolist()):
        for x, y, z in q:
            c = (x // 8, y // 8, z // 8)
            for d in np.ndindex(3, 3, 3):
                j = at.get((c[0] + d[0] - 1, c[1] + d[1] - 1, c[2] + d[2] - 1))
                if j is not None: up[top(i)] = top(j)
            at[c] = i
    g = np.array([top(i) for i in range(n)]); P = A[:, 2:].reshape(-1, 3, 3) / 100.; s = np.bincount(g, np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2, n); mine = np.zeros(n, bool); mine[g[len(old):]] = True
    gone = mine[g] & (s[g] < STUB); keep = keep.copy(); keep[old[gone[:len(old)]]] = False; return keep, ~gone[len(old):]
def cut(W, spots, lanes):
    Q = told(W); S = np.array(spots, float); mid = lambda s: ((s[1] + s[4]) / 2, (s[3] + s[6]) / 2); L = [s for s in lanes if np.hypot(*(S - mid(s)).T).min() < NEAR + np.hypot(s[4] - s[1], s[6] - s[3]) / 2]; f = open(f'{W}/redo.bin', 'wb'); took = {}
    for (a, c), T in Q.items():
        o = np.array([a * SIDE, 0, c * SIDE], float); ways = [[(n, d - n @ o) for n, d in way(s)] for s in L if (a - .1) * SIDE < mid(s)[0] < (a + 1.1) * SIDE and (c - .1) * SIDE < mid(s)[1] < (c + 1.1) * SIDE]
        for k in range(2):
            D = T[k]; V = D[:, 2:].reshape(-1, 3, 3) / 100.; keep = np.ones(len(D), bool); new = []
            for i in np.flatnonzero(np.isin(D[:, 1], CUT)):
                P = [V[i]]; hit = 0.; m = np.cross(V[i][1] - V[i][0], V[i][2] - V[i][0]); low = .4 if abs(m[1]) < .5 * np.linalg.norm(m) else 0.   # (an upright face is cut to under the road, or a strip of it stays; a deck's underside is not)
                for w in ways:
                    w = [*w[:5], (w[5][0], w[5][1] + low)]
                    if any((V[i] @ n > d).all() for n, d in w): continue
                    R = []
                    for p in P:
                        out, whole = [], p
                        for n, d in w:
                            p, q = split(p, n, d)
                            if q is not None: out.append(q)
                            if p is None: break
                        if p is not None and area(p) > .01: hit += area(p); R += out
                        else: R.append(whole)
                    P = R
                if hit > .02:
                    keep[i] = False; e = took.setdefault((a, c, 'near far'.split()[k], KINDS[D[i, 1]]), [0, 0.]); e[0] += 1; e[1] += hit
                    for p in P:
                        for j in range(1, len(p) - 1):
                            t = np.round(np.stack([p[0], p[j], p[j + 1]]) * 100).astype(int)
                            if np.linalg.norm(np.cross(t[1] - t[0], t[2] - t[0])) > 60: new.append([D[i, 0], D[i, 1], *t.ravel()])
            new = np.array(new, '<i4').reshape(-1, 11); keep, on = loose(D, keep, new); new = new[on]
            D = np.concatenate([D[keep], new]).astype('<i4'); f.write(struct.pack('<i', len(D))); f.write(D.tobytes())
    f.close()
    for k, v in sorted(took.items()): print(*k, v[0], 'triangles,', round(v[1], 1), 'm2')
if __name__ == '__main__':
    W, how = sys.argv[1:3]
    if how == 'list': have = {tuple(map(int, f[:-3].split('_'))) for f in os.listdir(f'{sys.argv[3]}/n') if f.endswith('.gz')}; np.array([s for s in squares(json.load(open(sys.argv[4]))) if s in have], '<i4').tofile(f'{W}/list.bin')
    else: cut(W, json.load(open(sys.argv[3])), json.load(open(sys.argv[4])))
