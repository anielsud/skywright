"""What the bakes of stations, the AirTrain and the wires (#1024) share: shapes, places, the ground's height, and putting a set of parts into New York's squares (tools/bake/parts.cpp add).

Each set's parts have names of their own (st_*, air_*, wire_*), by which an earlier run's are taken out. The library is the one before, with the set's parts in place of its earlier ones."""
import collections, gzip, json, math, os, struct, subprocess, sys, tempfile
from pathlib import Path
import numpy as np, shapely
from scipy.spatial import cKDTree
import railways
HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]; TMP = Path(tempfile.mkdtemp()); OSM = HERE / 'rail/stations.json'; UP = np.array([0, 1., 0])


class Shape:
    """flat faces by kind (tools/bake/parts.txt), m"""
    def __init__(s): s.q = []
    def quad(s, k, *p): p = np.array(p, float); n = np.cross(p[1] - p[0], p[2] - p[0]); s.q.append((k, p, [n / max(np.linalg.norm(n), 1e-9)] * 4))
    def box(s, k, x0, x1, y0, y1, z0, z1, skip=''):
        for f, p in dict(r=[(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], l=[(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], t=[(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], b=[(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], f=[(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], k=[(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)]).items():
            if f not in skip: s.quad(k, *p)
    def tube(s, k, F, z0, z1, caps=True):      # an outline (x, y), anticlockwise seen from +z, carried from z0 to z1 (an outline each, if F is two)
        A, B = (np.asarray(F[0], float), np.asarray(F[1], float)) if np.ndim(F) == 3 else (np.asarray(F, float),) * 2; n = len(A)
        for i in range(n): j = (i + 1) % n; s.quad(k, (*A[i], z0), (*A[j], z0), (*B[j], z1), (*B[i], z1))
        if caps:
            for O, z, w in ((A, z0, -1), (B, z1, 1)):
                for a, b, c in railset_ears(O): s.q.append((k, np.array([(*O[v], z) for v in ((a, b, c, c) if w > 0 else (c, b, a, a))]), [np.array([0, 0, w])] * 4))
    def beam(s, k, a, b, r):      # a square bar from a to b
        a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); x = np.cross(UP if abs(d[1]) < .9 else [1., 0, 0], d); x /= np.linalg.norm(x); y = np.cross(d, x); c = [(x * i + y * j) * r for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4): j = (i + 1) % 4; s.quad(k, a + c[i], a + c[j], b + c[j], b + c[i])
    def round(s, k, x, z, R, n):      # rings (radius, y) from the bottom up
        t = np.arange(n + 1) * 2 * math.pi / n
        for (r0, y0), (r1, y1) in zip(R, R[1:]):
            m = (r0 - r1) / max(abs(y1 - y0), 1e-6); v = [np.array([math.sin(a), np.clip(m, -3, 3), math.cos(a)]) for a in t]; v = [q / np.linalg.norm(q) for q in v]; p = lambda r, y, i: (x + max(r, 1e-3) * math.sin(t[i]), y, z + max(r, 1e-3) * math.cos(t[i]))
            for i in range(n): s.q.append((k, np.array([p(r0, y0, i), p(r0, y0, i + 1), p(r1, y1, i + 1), p(r1, y1, i)]), [v[i], v[i + 1], v[i + 1], v[i]]))


def railset_ears(O):
    """a flat outline in triangles"""
    I = list(range(len(O))); out = []; cr = lambda a, b, c: (O[b][0] - O[a][0]) * (O[c][1] - O[a][1]) - (O[b][1] - O[a][1]) * (O[c][0] - O[a][0])
    while len(I) > 3:
        for k in range(len(I)):
            a, b, c = I[k - 1], I[k], I[(k + 1) % len(I)]
            if cr(a, b, c) > 1e-12 and not any(cr(a, b, p) >= 0 and cr(b, c, p) >= 0 and cr(c, a, p) >= 0 for p in I if p not in (a, b, c)): out.append((a, b, c)); I.pop(k); break
        else: I.pop(1)
    return out + [tuple(I)]


class Places:
    def __init__(s): s.a = []
    def put(s, name, p, turn, sx=1., sy=1., sz=1., rise=0., face=None): s.a.append((name, float(p[0]), float(p[1]), float(p[2]), float(turn), float(sx), float(sy), float(sz), float(rise), face))
    def row(s, name, a, b, long, side, sx=1., sy=1.):
        """a piece `long` m long laid from a to b, its x away from the track on the side `side`"""
        d = (b - a) * (1 if side > 0 else -1); l = math.hypot(d[0], d[2]); s.put(name, (a + b) / 2, math.atan2(d[0], d[2]), sx, sy, l / long, d[1] / long)


def turn(L, side, u): d = L.way(u)[0] * (1 if side > 0 else -1); return math.atan2(d[0], d[1])
def beside(L, side, u, x, y):
    """points x m to a side of a track (1: the side a piece's x points to when it lies the track's way), y over its ties"""
    u = np.atleast_1d(u); p = L.at(np.clip(u, 0, L.len)); d = L.way(np.clip(u, .01, L.len - .01)); over = (u - np.clip(u, 0, L.len))[:, None]; p[:, [0, 2]] += d * over; p[:, [0, 2]] += np.column_stack([d[:, 1], -d[:, 0]]) * side * np.broadcast_to(x, len(u))[:, None]; p[:, 1] += y; return p


class ways:
    """the map's tracks: whose is the nearest"""
    def __init__(s, M):
        P, I, s.t = [], [], []
        for f in ('osm_subway/subway.json', 'osm/ways.json', 'planimetric/city/osm_ext/ways_ext.json'):
            for e in json.load(open(os.path.expanduser('~/.cache/skywright-real/nyc/') + f))['elements']:
                t = e.get('tags') or {}
                if t.get('railway') in ('rail', 'light_rail', 'subway') and len(e.get('geometry') or []) > 1: [P.append(railways.local(M, q['lat'], q['lon'])) or I.append(len(s.t)) for q in e['geometry'] if q]; s.t.append(t)
        s.k, s.i = cKDTree(P), I
    def near(s, x, z): t = s.t[s.i[s.k.query([x, z])[1]]]; return dict(t, network=t.get('network', '') + (' Light Rail' if t['railway'] == 'light_rail' else ' Subway' if t['railway'] == 'subway' and not t.get('operator') else ''))


def sampler():
    F = Path.home() / '.cache/skywright/filament-1.82.0/src/third_party/meshoptimizer/src'; exe = TMP / 'subway'
    if not exe.exists(): subprocess.run(['clang++', '-std=c++20', '-O2', '-ffp-contract=off', '-w', f'-I{F}', HERE / 'subway.cpp', *(F / f'{k}.cpp' for k in ('vertexcodec', 'indexcodec', 'allocator')), '-lz', '-o', exe], check=True)
    return exe


def over(SQ, P):
    """at points x, z and a height y: the lowest thing over y (inf: the sky), and the highest that is stood or driven on, bridges too (-inf: nothing)"""
    P = np.asarray(P); order = np.lexsort((P[:, 1] // 400, P[:, 0] // 400)); (TMP / 'in').write_text(''.join(f'{x:.2f} {z:.2f} {y:.2f}\n' for x, z, y in P[order])); subprocess.run([sampler(), SQ, TMP / 'in', TMP / 'out', 'over'], check=True); v = np.fromfile(TMP / 'out', '<i2').reshape(-1, 2); o = np.zeros((len(P), 2)); o[order] = v / 100
    return np.where(o[:, 0] > 327, np.inf, o[:, 0]), np.where(o[:, 1] < -327, -np.inf, o[:, 1])


def heights(SQ, P, kinds=False):
    """the ground's height at points x, z (nan: none); kinds: and what it is (kern/squares.h)"""
    exe = sampler()
    P = np.asarray(P); assert np.isfinite(P).all(); order = np.lexsort((P[:, 1] // 400, P[:, 0] // 400)); (TMP / 'in').write_text(''.join(f'{x:.2f} {z:.2f}\n' for x, z in P[order])); subprocess.run([exe, SQ, TMP / 'in', TMP / 'out', 'heights'], check=True); v = np.fromfile(TMP / 'out', '<i2'); h = v[::2]; o = np.full(len(P), np.nan); o[order] = np.where(h == -32768, np.nan, h / 100); k = np.zeros(len(P), int); k[order] = v[1::2] & 255; return (o, k) if kinds else o


ASKED = []
def sample(SQ, P): P = np.asarray(P); ASKED[:] = [cKDTree(P), *heights(SQ, P, kinds=True)]
def sampled(p):
    """how high the ground is, and what, at the nearest places asked for before (many at once: sample)"""
    i = ASKED[0].query(p)[1]; return ASKED[1][i], ASKED[2][i]


def houses():
    """every building's outline (tools/realworld/city.py's file), as a tree to ask"""
    z = gzip.open(ROOT / 'assets/real/nyc/city.bin.gz').read(); n, = struct.unpack('<I', z[4:8]); H = json.loads(z[8:8 + n]); U, I = np.frombuffer(z, '<u2', offset=8 + n), np.frombuffer(z, '<i2', offset=8 + n); T, q = H['tile'], H['q']; P, X = [], []
    for i, j, o, a, b in H['tiles']:
        c = [H['x0'] + (i + .5) * T, H['z0'] + (j + .5) * T]
        for _ in range(a + b):
            m = int(U[o]) & 4095; e = o + 10 + 2 * m; P.append(np.cumsum(I[o + 10:e].reshape(-1, 2).astype(float), 0) / q + c); X.append(m)
            for _ in range(int(U[o]) >> 12): e += 1 + 2 * int(U[e])
            o = e
    k = [p for p in P if len(p) > 2]; f = np.concatenate(k); return shapely.STRtree(shapely.polygons(shapely.linearrings(f, indices=np.repeat(np.arange(len(k)), [len(p) for p in k]))))


def library(parts):
    V, N, I, ix, kinds = [], [], [], {}, []; nv = ni = 0
    for n, f in parts.items():
        ix[n] = []
        for near in (True, False):
            s = Shape(); f(s, near); v, t = [], []
            for k, p, m in s.q:
                if k not in kinds: kinds.append(k)
                b = len(v); v += [(*np.round(c * 1000), kinds.index(k), *np.round(w * 127)) for c, w in zip(p, m)]; t += [b, b + 1, b + 2, b, b + 2, b + 3]
            v = np.array(v, int); V.append(v[:, :4].astype('<i2')); N.append(np.column_stack([v[:, 4:], np.zeros(len(v), int)]).astype('i1')); I.append(np.array(t, '<u2')); ix[n].append([nv, len(v), ni, len(t)]); nv += len(v); ni += len(t)
    h = json.dumps({'kinds': kinds, 'vertices': nv, 'indexes': ni, 'parts': ix, 'with': {}}, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4); return gzip.compress(len(h).to_bytes(4, 'little') + h + b''.join(v.tobytes() for v in V + N + I), 9, mtime=0)


def into(SQ, name, parts, A):
    """the set written, put into the squares, its parts into the library"""
    S = TMP / name; S.mkdir(); (S / 'parts.bin.gz').write_bytes(library(parts)); by = collections.defaultdict(list); [by[int(a[1] // 400), int(a[3] // 400)].append(a) for a in A.a]
    for (a, c), L in by.items():
        L.sort(key=lambda p: p[0]); base = float(math.floor(min(p[2] for p in L))); q = np.array([[(p[1] - a * 400) * 160, (p[2] - base) * 160, (p[3] - c * 400) * 160, round(p[4] / (2 * math.pi) * 65536) % 65536, p[5] * 1000, p[6] * 1000, p[7] * 1000, p[8] * 4000 + 32768] for p in L]).round(); assert q.min() >= 0 and q.max() < 65536, (a, c, q.min(0), q.max(0))
        T, F, tags = [], [], collections.defaultdict(list); say = lambda s: T.index(s) if s in T else (T.append(s), len(T) - 1)[1]
        for p in L:
            if p[9]: tags[p[0]].append(len(F)); F.append(p[9][:3] + [[m[0], *(int(round(v)) for v in m[1:5]), say(m[5]) if m[0] in 'tc' else -1, m[6]] for m in p[9][3:]])
        h = dict(base=base, sets=[[n, k] for n, k in sorted(collections.Counter(p[0] for p in L).items())])
        if F: h |= dict(tags=tags, faces=F, texts=T)
        h = json.dumps(h, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4); (S / f'{a}_{c}.bin.gz').write_bytes(gzip.compress(len(h).to_bytes(4, 'little') + h + q.astype('<u2').tobytes(), 9, mtime=0))
    print(f'{len(A.a)} places in {len(by)} squares:', ', '.join(f'{k} {n}' for n, k in collections.Counter(a[0] for a in A.a).most_common(12))); exe = TMP / 'parts'; subprocess.run(['clang++', '-std=c++17', '-O2', HERE / 'parts.cpp', '-lz', '-o', exe], check=True); run = lambda *a: subprocess.run([str(k) for k in (exe, *a)], check=True)
    # (the library without this set's parts: the newest in git without them)
    run('library', TMP / 'own.gz', HERE / 'parts.txt', S); was = SQ / 'parts.gz'; mark = (next(iter(parts)) + '\0').encode()
    if mark in gzip.decompress(was.read_bytes()): sys.exit(f'the library has {name} already: git checkout the squares\' parts.gz and p/ as they were before the sets, then run stations.py, airtrain.py and wires.py in turn')
    run('join', TMP / 'lib.gz', was, TMP / 'own.gz'); run('add', SQ, S); was.write_bytes((TMP / 'lib.gz').read_bytes()); print('then: trains.py, node tools/bake/squares_index.mjs, node tools/bake/stamps.mjs --write (SQUARES.md)')
