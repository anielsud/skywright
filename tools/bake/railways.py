"""What the bakes of trains (#232) share: the tracks read off the placed parts, a line of points, the file kern/trains.h reads. trains.py: New York's; mountain_trains.py: the Jungfrau's and the Canyon's."""
import gzip, math, os, re, struct
import numpy as np
from scipy.spatial import cKDTree
R_EARTH = 6371000


def local(M, lat, lon):
    """a place's own x, z (its meta.json: the middle, and which way up the map is)"""
    e, n, t = math.radians(lon - M['lon0']) * R_EARTH * math.cos(math.radians(M['lat0'])), math.radians(lat - M['lat0']) * R_EARTH, math.radians(M.get('north', 0)); return e * math.cos(t) - n * math.sin(t), -(e * math.sin(t) + n * math.cos(t))


def placed(squares, want):
    """the places of the parts want(name) says a list for: {that: rows of x, y, z, turn, how long it is of its own length, slope, the name's number}"""
    names = open(f'{squares}/p/names.txt').read().split('\n'); out = {}
    for f in sorted(os.listdir(f'{squares}/p')):
        if not re.match(r'-?\d+_-?\d+\.gz$', f): continue
        b = gzip.open(f'{squares}/p/{f}').read(); _, a, c, base, sets, m, _ = struct.unpack_from('<IiifIII', b); S = [struct.unpack_from('<HBBI', b, 28 + k * 8) for k in range(sets)]; u = np.frombuffer(b, np.uint8); at = 28 + sets * 8; q = np.zeros((m, 8), np.int64)
        for k in range(8): w = u[at + k * 2 * m:at + k * 2 * m + m].astype(np.int64) | u[at + k * 2 * m + m:at + k * 2 * m + 2 * m].astype(np.int64) << 8; q[:, k] = np.cumsum((w >> 1) ^ -(w & 1)) & 65535
        P = np.c_[a * 400 + q[:, 0] / 160, base + q[:, 1] / 160, c * 400 + q[:, 2] / 160, q[:, 3] / 65536 * 2 * math.pi, q[:, 6] / 1000, (q[:, 7] - 32768) / 4000]; i = 0
        for p, run, _, n in S:
            if run != 2 and want(names[p]): out.setdefault(want(names[p]), []).append(np.c_[P[i:i + n], np.full(n, p)])
            i += n
    return {k: np.concatenate(v) for k, v in out.items()}, names


class Line:
    """a line of points: how far along each is, and where so many metres along it is"""
    def __init__(s, p): p = np.asarray(p, float); d = np.hypot(*np.diff(p[:, [0, 2]], axis=0).T); k = np.r_[True, d > .05]; s.p = p[k]; s.s = np.r_[0, np.cumsum(np.hypot(*np.diff(s.p[:, [0, 2]], axis=0).T))]; s.len = s.s[-1]
    def at(s, u): return np.column_stack([np.interp(u, s.s, s.p[:, k]) for k in range(3)])
    def way(s, u): a, b = s.at(np.maximum(np.atleast_1d(u) - 3, 0)), s.at(np.minimum(np.atleast_1d(u) + 3, s.len)); d = (b - a)[:, [0, 2]]; return d / np.maximum(np.hypot(*d.T), 1e-9)[:, None]


def tracks(T, reach=1.2, step=.8, rise=0):
    """pieces (x, y, z, turn, m long, slope ...) joined end to end, the longest line first. rise: how far one climbs by its slope m"""
    n = len(T); d = np.c_[np.sin(T[:, 3]), np.zeros(n), np.cos(T[:, 3])]; h = d * (T[:, 4] / 2)[:, None]; h[:, 1] = T[:, 5] * rise / 2; E = np.r_[T[:, :3] - h, T[:, :3] + h]; D = np.r_[-d, d]
    i, j = cKDTree(E[:, [0, 2]]).query_pairs(reach, output_type='ndarray').T; g = np.hypot(*(E[i] - E[j])[:, [0, 2]].T); c = -(D[i] * D[j]).sum(1); ok = (i % n != j % n) & (c > .985) & (abs(E[i, 1] - E[j, 1]) < step); i, j, w = i[ok], j[ok], (g + (1 - c) * 20)[ok]
    mate = -np.ones(2 * n, int)
    for k in np.argsort(w, kind='stable'):
        if mate[i[k]] < 0 and mate[j[k]] < 0: mate[i[k]] = j[k]; mate[j[k]] = i[k]
    seen, out = np.zeros(n, bool), []
    for e0 in [e for e in range(2 * n) if mate[e] < 0] + list(range(n)):
        if seen[e0 % n]: continue
        e, p = e0, [E[e0]]
        while not seen[e % n]:
            k = e % n; seen[k] = True; p.append(T[k, :3]); f = (e + n) % (2 * n)
            if mate[f] < 0: p.append(E[f]); break
            e = mate[f]
        if len(p) > 2: out.append(Line(p))
    return sorted(out, key=lambda c: -c.len)


def smooth(q):
    """the corners where it goes over to another track rounded off: a mean over 16 m either side, there only"""
    L = Line(q); u = np.arange(0, L.len, 5.); p = np.vstack([L.at(u), L.p[-1:]]); d = np.diff(p[:, [0, 2]], axis=0); h = np.unwrap(np.arctan2(d[:, 0], d[:, 1])); bend = np.r_[0, abs(np.diff(h)), 0] > .03; near_ = np.convolve(bend, np.ones(9), 'same') > 0; n = 3
    m = np.pad(p, ((n, n), (0, 0)), mode='edge'); m = sum(m[i:len(p) + i] for i in range(2 * n + 1)) / (2 * n + 1); t = np.convolve(near_, np.ones(5) / 5, 'same')[:, None]; t[0] = t[-1] = 0; return p * (1 - t) + m * t


def leg(kind, back, L, t, stops, every, first):
    """a leg as the file has it (the form: trains.py)"""
    q = np.round(np.vstack([L.at(np.arange(0, L.len, 5.)), L.p[-1:]]) * 100).astype(np.int64); d = np.diff(q, axis=0, prepend=q[:1]); assert abs(d).max() < 32768; t = np.round(np.asarray(t) * 10).astype(np.int64); dt = np.diff(t); assert dt.min() >= 0 and dt.max() < 65536
    return struct.pack('<BBHIIIII', kind, back, len(stops), len(q), len(t), every, first % every, int(t[0])) + struct.pack('<3i', *map(int, q[0])) + struct.pack(f'<{len(stops)}I', *[int(x * 10) for x in stops]) + d.astype('<i2').tobytes(order='F') + dt.astype('<u2').tobytes()


def write(out, legs, period, wires=None):
    """wires: (from, to) for each leg, m: where there is one over it"""
    b = struct.pack('<III', 0x314e5254, len(legs), period) + b''.join(o + bytes(-len(o) % 4) for o in legs)
    if wires is not None: b += struct.pack('<I', 0x45524957) + np.round(np.asarray(wires) * 10).astype('<u4').tobytes()
    open(out, 'wb').write(gzip.compress(b, 9, mtime=0)); return os.path.getsize(out)
