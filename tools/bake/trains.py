"""New York's trains (#232): where each runs, from the tracks the squares have.

     <a python with numpy, scipy> tools/bake/trains.py [--look DIR]       -> assets/real/nyc/trains.bin.gz

The track is placed parts (kern/parts.h: panels of ties with their rails, 4.95 or 19.8 m), so a train's path is read off those and lies on them. Here:
  tracks    the panels joined end to end; what line each is of, by OpenStreetMap's ways beside it (the caches of the squares' bake)
  switches  a track's end beside another track that goes the same way
  routes    trains keep right: a track with others on its left goes forwards. A route is the cheapest way over the tracks from where they come out of the ground (or into the map) to where
            they go into it (or out of it), through as much of each track as nothing runs on yet; at a bumper it turns round. One with a bumper at both ends goes round for ever
  stops     where a platform is beside the track
  when      every train of a route goes by one table, so many seconds after the one before; no two are ever in the same place
The file (little-endian), read by kern/trains.h: u32 'TRN1', legs, period s; a leg (a route's way from one turn to the next): u8 kind, u8 back (its last car leads), u16 stops, u32 points, u32 seconds,
u32 how often one comes s, u32 when the first does s, u32 where its front starts dm, i32 x, y, z cm of its first point; its stops (u32 dm along); its points, 5 m apart, each what it is more than the one
before (i16 cm: all x, all y, all z); its table (u16 dm a second); then to a multiple of 4 bytes."""
import argparse, collections, gzip, heapq, json, math, os, pickle, re, struct
import numpy as np
from scipy.spatial import cKDTree
A = argparse.ArgumentParser(); A.add_argument('--squares', default='assets/real/nyc/squares'); A.add_argument('--out', default='assets/real/nyc/trains.bin.gz'); A.add_argument('--look'); O = A.parse_args()
CACHE = os.path.expanduser('~/.cache/skywright-real/nyc/'); LAT0, LON0, NORTH, RE = 40.7773, -73.8774, math.radians(32), 6371000
KINDS = ['irt', 'bmt', 'sir', 'path', 'lirr', 'mnr', 'njt', 'amtrak', 'freight', 'tram', 'airtrain']; LONG = [156, 184, 92, 124, 208, 208, 200, 210, 420, 58, 36]  # (m from end to end: kern/trains.h has the same)


def placed():
    """every piece of track (x, y, z, turn, m long, slope), and the platforms' edges and bumpers (x, y, z)"""
    names = open(f'{O.squares}/p/names.txt').read().split('\n'); T, E, B = [], [], []
    for f in sorted(os.listdir(f'{O.squares}/p')):
        if not re.match(r'-?\d+_-?\d+\.gz$', f): continue
        b = gzip.open(f'{O.squares}/p/{f}').read(); _, a, c, base, sets, m, _ = struct.unpack_from('<IiifIII', b); S = [struct.unpack_from('<HBBI', b, 28 + k * 8) for k in range(sets)]; u = np.frombuffer(b, np.uint8); at = 28 + sets * 8; q = np.zeros((m, 8), np.int64)
        for k in range(8): w = u[at + k * 2 * m:at + k * 2 * m + m].astype(np.int64) | u[at + k * 2 * m + m:at + k * 2 * m + 2 * m].astype(np.int64) << 8; q[:, k] = np.cumsum((w >> 1) ^ -(w & 1)) & 65535
        P = np.c_[a * 400 + q[:, 0] / 160, base + q[:, 1] / 160, c * 400 + q[:, 2] / 160, q[:, 3] / 65536 * 2 * math.pi, q[:, 6] / 1000, (q[:, 7] - 32768) / 4000]; i = 0
        for p, run, _, n in S:
            if run != 2:
                k = names[p]; R = P[i:i + n].copy()
                if k == 'track' or re.match(r'panelc?4?$', k): R[:, 4] *= 19.8 if k[-1] == '4' else 4.95; T.append(R)
                elif k == 'platform_edge': E.append(R[:, :3])
                elif k == 'bumper': B.append(R[:, :3])
            i += n
    return np.concatenate(T), np.concatenate(E), np.concatenate(B)


class Line:
    """a line of points: how far along each is, and where so many metres along it is"""
    def __init__(s, p): p = np.asarray(p, float); d = np.hypot(*np.diff(p[:, [0, 2]], axis=0).T); k = np.r_[True, d > .05]; s.p = p[k]; s.s = np.r_[0, np.cumsum(np.hypot(*np.diff(s.p[:, [0, 2]], axis=0).T))]; s.len = s.s[-1]
    def at(s, u): return np.column_stack([np.interp(u, s.s, s.p[:, k]) for k in range(3)])
    def way(s, u): a, b = s.at(np.maximum(np.atleast_1d(u) - 3, 0)), s.at(np.minimum(np.atleast_1d(u) + 3, s.len)); d = (b - a)[:, [0, 2]]; return d / np.maximum(np.hypot(*d.T), 1e-9)[:, None]


def tracks(T):
    n = len(T); d = np.c_[np.sin(T[:, 3]), np.zeros(n), np.cos(T[:, 3])]; h = d * (T[:, 4] / 2)[:, None]; E = np.r_[T[:, :3] - h, T[:, :3] + h]; D = np.r_[-d, d]
    i, j = cKDTree(E[:, [0, 2]]).query_pairs(1.2, output_type='ndarray').T; g = np.hypot(*(E[i] - E[j])[:, [0, 2]].T); c = -(D[i] * D[j]).sum(1); ok = (i % n != j % n) & (c > .985) & (abs(E[i, 1] - E[j, 1]) < .8); i, j, w = i[ok], j[ok], (g + (1 - c) * 20)[ok]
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


def lines():
    """OpenStreetMap's: points every 6 m, and whose way each is"""
    def xz(q): e = math.radians(q['lon'] - LON0) * RE * math.cos(math.radians(LAT0)); n = math.radians(q['lat'] - LAT0) * RE; return e * math.cos(NORTH) - n * math.sin(NORTH), -(e * math.sin(NORTH) + n * math.cos(NORTH))
    W, P, I = [], [], []
    for f in ('osm_subway/subway.json', 'osm/ways.json', 'planimetric/city/osm_ext/ways_ext.json'):
        for e in json.load(open(CACHE + f))['elements']:
            t = e.get('tags') or {}; g = [xz(q) for q in e.get('geometry') or [] if q]
            if t.get('railway') not in ('rail', 'light_rail', 'subway') or len(g) < 2: continue
            g = np.array(g); s = np.r_[0, np.cumsum(np.hypot(*np.diff(g, axis=0).T))]; u = np.arange(0, s[-1] + 3, 6.); P.append(np.c_[np.interp(u, s, g[:, 0]), np.interp(u, s, g[:, 1])]); I.append(np.full(len(u), len(W))); W.append(t)
    return W, cKDTree(np.concatenate(P)), np.concatenate(I)


def kind(t):
    o, n = t.get('operator', ''), t.get('name', '')
    if t['railway'] == 'subway': return 'sir' if 'Staten' in o else 'path' if 'Hudson' in o else 'irt' if n.startswith('IRT') else 'bmt'
    if t['railway'] == 'light_rail': return 'airtrain' if 'AirTrain' in n else 'tram'
    if t.get('railway:traffic_mode') == 'freight' or t.get('usage') == 'industrial': return 'freight'
    return 'lirr' if 'Long Island' in o or 'LIRR' in n else 'mnr' if 'Metro-North' in o else 'njt' if 'New Jersey Transit' in o else 'amtrak' if 'Amtrak' in o else 'freight'


SYSTEM = {'irt': 0, 'bmt': 0, 'sir': 1, 'path': 2, 'tram': 3, 'airtrain': 4}  # (what can go on whose track; the railways: 5)
T, EDGE, BUMP = placed(); C = tracks(T); W, wt, wi = lines(); STEP = 10.
print(len(T), 'pieces,', len(C), 'tracks,', round(sum(c.len for c in C) / 1000), 'km')
for k, c in enumerate(C):
    c.u = np.arange(0, c.len, STEP); c.q = c.at(c.u); c.d = c.way(c.u); near, i = wt.query(c.q[:, [0, 2]]); t = [W[a] for a in wi[i]]; c.main = np.array([a.get('service') is None and b < 5 for a, b in zip(t, near)])
    c.kind = np.array([KINDS.index(kind(a)) for a in t]); c.sys = SYSTEM.get(KINDS[collections.Counter(c.kind).most_common(1)[0][0]], 5); c.name = collections.Counter(a.get('name', '?') for a in t).most_common(1)[0][0]
ALL = np.concatenate([c.q for c in C]); WAY = np.concatenate([c.d for c in C]); OF = np.concatenate([np.full(len(c.u), k) for k, c in enumerate(C)]); AT = np.concatenate([c.u for c in C]); near = cKDTree(ALL[:, [0, 2]])
# which way each stretch goes: 1 along the track, -1 back, 0 either (in the middle of others, or by itself)
for k, c in enumerate(C):
    c.go = np.zeros(len(c.u), int); c.lone = np.zeros(len(c.u), bool)
    for i, l in enumerate(near.query_ball_point(c.q[:, [0, 2]], 19)):
        l = np.array(l); l = l[(OF[l] != k) & (abs(ALL[l, 1] - c.q[i, 1]) < 1.6)]; r = ALL[l][:, [0, 2]] - c.q[i, [0, 2]]; along, right = r @ c.d[i], r @ np.array([-c.d[i, 1], c.d[i, 0]]); ok = (abs(along) < STEP * .6) & (abs(WAY[l] @ c.d[i]) > .97) & (abs(right) > 2.5); right = right[ok]
        c.go[i] = np.sign((right < 0).sum() - (right > 0).sum()); c.lone[i] = not len(right)
    w = 41; g = np.convolve(np.pad(c.go, w // 2, mode='edge'), np.ones(w), 'valid') / w; c.go = np.where(g > .3, 1, np.where(g < -.3, -1, 0))

# ---- the way over the tracks: a node is (track, a place on it where something joins, 1 or -1 the way it is gone along)
bump = cKDTree(BUMP[:, [0, 2]]); NODES = [{0., c.len} for c in C]; JOIN = []; ENDS = {}
for k, c in enumerate(C):
    for side in (0, 1):
        e = c.p[-1 if side else 0]; d = c.way(c.len if side else 0.)[0] * (1 if side else -1); best = None
        for j in near.query_ball_point(e[[0, 2]], 14):
            if OF[j] == k: continue
            h = C[OF[j]]; r = ALL[j, [0, 2]] - e[[0, 2]]; f = WAY[j] @ d; off = abs(r @ np.array([-d[1], d[0]]))
            if h.sys == c.sys and abs(ALL[j, 1] - e[1]) < 1.6 and abs(f) > .955 and off < 7 and 0 <= r @ d < 12 and (best is None or off < best[0]): best = (off, OF[j], AT[j], int(np.sign(f)))
        if best:
            off, j, s, f = best; s = float(np.clip(s + f * (8 + off * 6), 0, C[j].len)); JOIN.append((k, side, int(j), s, f)); NODES[j].add(s); ENDS[k, side] = 'join'
        elif bump.query(e[[0, 2]])[0] < 9: ENDS[k, side] = 'bumper'
        else: ENDS[k, side] = 'mouth'
print(collections.Counter(ENDS.values()))
NODES = [sorted(n) for n in NODES]; G = collections.defaultdict(list); BACK = collections.defaultdict(list)
def edge(a, b, w): G[a].append((b, w)); BACK[b].append((a, w))
for k, c in enumerate(C):
    for a, b in zip(NODES[k], NODES[k][1:]):
        i, j = int(a / STEP), max(int(a / STEP) + 1, int(math.ceil(b / STEP))); go, main = c.go[i:j], c.main[i:j]; f = lambda w: (b - a) * float(np.mean(np.where(go == w, 1, np.where(go == 0, 1.6, 14)) * np.where(main, 1, 2.5)))
        edge((k, a, 1), (k, b, 1), f(1)); edge((k, b, -1), (k, a, -1), f(-1))
for k, side, j, s, f in JOIN: e = NODES[k][-1 if side else 0]; o = 1 if side else -1; edge((k, e, o), (j, s, f), 30); edge((j, s, -f), (k, e, -o), 30)
for (k, side), w in ENDS.items():
    if w == 'bumper': e = NODES[k][-1 if side else 0]; o = 1 if side else -1; edge((k, e, o), (k, e, -o), 250)
def ends(outward, what): return {(k, NODES[k][-1 if s else 0], (1 if s else -1) * outward) for (k, s), w in ENDS.items() if w == what}
def cheapest(start, graph, goals, dear=()):
    D, F, Q = {start: 0}, {}, [(0, start)]; done = set()
    while Q:
        d, a = heapq.heappop(Q)
        if a in done: continue
        done.add(a)
        if a in goals and a != start:
            p = [a]
            while p[-1] != start: p.append(F[p[-1]])
            return d, p[::-1]
        for b, w in graph[a]:
            e = d + w
            if e < D.get(b, 1e18) and e < 120000: D[b] = e; F[b] = a; heapq.heappush(Q, (e, b))
    return None
OUT, IN, STOPS_OUT, STOPS_IN = ends(1, 'mouth'), ends(-1, 'mouth'), ends(1, 'bumper'), ends(-1, 'bumper')
used = [{1: np.zeros(len(c.u), bool), -1: np.zeros(len(c.u), bool)} for c in C]; R = []
def pieces(p): return [(a[0], a[1], b[1], a[2]) for a, b in zip(p, p[1:]) if a[0] == b[0] and a[2] == b[2]]
def spread(p):
    n = new = 0
    for k, a, b, w in pieces(p): i = slice(int(min(a, b) / STEP), int(max(a, b) / STEP) + 1); n += used[k][w][i].size; new += (~used[k][w][i]).sum()
    return n * STEP, new * STEP
wants = []
for k, c in enumerate(C):
    for w in (1, -1):
        ok = c.main & (c.go == w) | (c.main & c.lone & (w == 1)); m = ok.sum() * STEP
        if m > 900: wants.append((m, k, w))
for m, k, w in sorted(wants, reverse=True):
    c = C[k]; ok = (c.main & ((c.go == w) | c.lone)) & ~used[k][w] & ~(used[k][-w] & c.lone)
    if ok.sum() * STEP < 700: continue
    run = max(np.split(np.arange(len(ok)), np.where(np.diff(ok.astype(int)) != 0)[0] + 1), key=lambda r: ok[r].sum()); mid = c.u[run[len(run) // 2]]; N = NODES[k]
    b = min((n for n in N if (n - mid) * w > 0), key=lambda n: abs(n - mid), default=None); a = min((n for n in N if (n - mid) * w <= 0), key=lambda n: abs(n - mid), default=None)
    if a is None or b is None: continue
    f = cheapest((k, b, w), G, OUT) if (k, b, w) not in OUT else (0, [(k, b, w)]); g = cheapest((k, a, w), BACK, IN) if (k, a, w) not in IN else (0, [(k, a, w)]); loop = 0
    if not f or not g:  # (nothing but bumpers at one end or both: round and round)
        h = cheapest((k, b, w), G, {(k, a, w)})
        if not h: continue
        p = [(k, a, w)] + h[1]; loop = 1
    else: p = g[1][::-1] + f[1]
    n, new = spread(p)
    if new < max(700, .25 * n): continue
    for q, x, y, o in pieces(p): used[q][o][int(min(x, y) / STEP):int(max(x, y) / STEP) + 1] = True
    R.append((loop, p))

# ---- a route as one line: along each track, then over to the next
edges = cKDTree(EDGE[:, [0, 2]]); X = []
for loop, p in R:
    P, turns = [], []
    for (ka, a, w), (kb, b, o) in zip(p, p[1:]):
        if ka == kb and w == o: c = C[ka]; u = np.unique(np.r_[a, np.arange(math.ceil(min(a, b) / 5) * 5, max(a, b), 5), b]); u = u[(u >= min(a, b)) & (u <= max(a, b))]; P.append(c.at(u if w > 0 else u[::-1]))
        elif ka == kb: turns.append(sum(map(len, P)))
    n = sum(map(len, P)); q = np.concatenate(P); K = collections.Counter(); share = collections.Counter()
    for k, a, b, w in pieces(p): i = slice(int(min(a, b) / STEP), int(max(a, b) / STEP) + 1); K.update(C[k].kind[i]); share.update({C[k].name: abs(b - a)})
    kd = K.most_common(1)[0][0]
    if KINDS[kd] == 'bmt' and K.get(0, 0) > .3 * sum(K.values()): kd = 0
    X.append(dict(loop=loop, kind=kd, q=q, turns=turns, name=share.most_common(2)))

# ---- when: every train of a route goes by the same table, PERIOD s after the one before it (some kinds only every few of those). Routes that share track, or cross, come at different times of the period
PERIOD = 230; GAP = 6  # (the streets' clock, kern/ways.h, starts again after 4140 s: 18 of these, so what comes every so many of them must go into 18)
#            irt    bmt    sir   path  lirr  mnr   njt  amtrak freight tram airtrain
FAST = dict(zip(KINDS, [15.5, 16, 17, 17, 26, 26, 26, 29, 12, 13, 15])); PULL = dict(zip(KINDS, [1, 1, .9, 1, .8, .8, .5, .5, .15, 1, 1])); EVERY = dict(zip(KINDS, [1, 1, 3, 1, 2, 2, 2, 3, 3, 2, 1])); WAIT = 18


def smooth(q):
    """the corners where it goes over to another track rounded off: a mean over 16 m either side, there only"""
    L = Line(q); u = np.arange(0, L.len, 5.); p = np.vstack([L.at(u), L.p[-1:]]); d = np.diff(p[:, [0, 2]], axis=0); h = np.unwrap(np.arctan2(d[:, 0], d[:, 1])); bend = np.r_[0, abs(np.diff(h)), 0] > .03; near_ = np.convolve(bend, np.ones(9), 'same') > 0; n = 3
    m = np.pad(p, ((n, n), (0, 0)), mode='edge'); m = sum(m[i:len(p) + i] for i in range(2 * n + 1)) / (2 * n + 1); t = np.convolve(near_, np.ones(5) / 5, 'same')[:, None]; t[0] = t[-1] = 0; return p * (1 - t) + m * t


def table(L, kd, s0, end, last):
    """a leg's stops and its table: how far along its front is, every second from s0 to end (last: it stands there before it turns)"""
    v0, a, m = FAST[kd], PULL[kd], LONG[KINDS.index(kd)]; u = np.arange(0, L.len + m + 5, 5.); d = np.diff(L.at(np.minimum(u, L.len))[:, [0, 2]], axis=0); h = np.unwrap(np.arctan2(d[:, 0], d[:, 1])); ok = np.hypot(*d.T) > 1; k = np.where(ok, 1, 0); b = np.zeros(len(u)); g = np.convolve(abs(np.diff(h)) * k[1:], np.ones(8), 'same') / 40; b[1:-1] = g
    v = np.minimum(v0, np.sqrt(.8 / np.maximum(b, 1e-5))); v = np.maximum(v, 4.5); v = np.array([v[max(0, i - int(m / 5)):i + 1].min() for i in range(len(v))])  # (slow till all of it is round)
    stops = []
    if kd not in ('freight', 'amtrak'):
        w = np.arange(0, L.len, 4.); p, way = L.at(w), L.way(w); by = np.zeros(len(w), bool)
        for i, l in enumerate(edges.query_ball_point(p[:, [0, 2]], 3.4)):
            if l: r = EDGE[l] - p[i]; by[i] = ((abs(r[:, 1]) < 2.2) & (abs(r[:, 0] * -way[i, 1] + r[:, 2] * way[i, 0]) > 1)).any()
        for r in np.split(np.arange(len(w)), np.where(np.diff(by.astype(int)) != 0)[0] + 1):
            if by[r[0]] and len(r) * 4 > 45: f = min((w[r[0]] + w[r[-1]] + m) / 2, w[r[-1]] + max(0, m - len(r) * 4) / 2 + 2, L.len); stops += [f] if f > s0 + 40 and f < end - 60 and (not stops or f > stops[-1] + 150) else []
    if last: stops.append(end)
    T_, at, t = [s0], s0, 0.; e = v ** 2
    for x in stops: i = min(int(round(x / 5)), len(e) - 1); e[i] = 0
    for i in range(1, len(e)): e[i] = min(e[i], e[i - 1] + 2 * a * 5)
    for i in range(len(e) - 2, -1, -1): e[i] = min(e[i], e[i + 1] + 2 * a * 5)
    out, clock, q = [s0], 0., s0; todo = list(stops); vel = 0. if s0 else math.sqrt(e[0])
    while q < end - .05 and len(out) < 20000:
        goal = todo[0] if todo else 1e9; f = math.sqrt(max(np.interp(q + vel * .5, u, e), 0)); vel = min(f, vel + a) if goal - q > 6 else min(f, max(goal - q, .3)); vel = max(vel, .35); q = min(q + vel, goal, end); out.append(q)
        if q >= goal - .05: todo.pop(0); vel = 0.; out += [q] * (WAIT if not (last and not todo) else 40)
    return stops, out


LEGS, ROUTES = [], []
for x in X:
    kd = KINDS[x['kind']]; m = LONG[x['kind']]; cut = [0] + x['turns'] + [len(x['q'])]; legs = []
    for n, (i, j) in enumerate(zip(cut, cut[1:])):
        if j - i < 3: continue
        L = Line(smooth(x['q'][i:j])); turned = n > 0 or x['loop'] and i == 0; last = n < len(cut) - 2 or x['loop']
        if L.len < m + 60 and (turned or last): legs = []; break
        s0, end = (m if turned else 0), (L.len if last else L.len + m); stops, t = table(L, kd, s0, end, last); legs.append(dict(L=L, t=np.array(t), stops=stops, kind=kd, back=n & 1, m=m, name=x['name'][0][0]))
    if legs: ROUTES.append(dict(legs=legs, kind=kd, loop=x['loop'], every=EVERY[kd]))
# where it is in anyone's way: at each 2.5 m of a leg (two tracks 2.5 m apart are then nowhere further than 2.8 from point to point), from when to when (s, from the route's start)
def beyond(L, u): p = L.at(u); o = np.where(u < 0, u, np.where(u > L.len, u - L.len, 0)); p[:, [0, 2]] += np.where(u < 0, 1, 1)[:, None] * o[:, None] * L.way(np.clip(u, 0, L.len)); return p  # (before its start and past its end: straight on, as the game has it)
def held(l):
    u = np.arange(-107.5, l["L"].len + 110, 2.5); t = l['t']; a = np.searchsorted(t, u); b = np.searchsorted(t, u + l['m'], side='right'); return u, a - GAP + l['from'], np.minimum(b, len(t)) + GAP + l['from']
def meets(r):
    """whether one of its trains runs into the next one, which comes so much later: where it turns, or one track both ways"""
    H = [(beyond(l['L'], u), a, b) for l in r['legs'] for u, a, b in [held(l)]]; p, a, b = (np.concatenate(k) for k in zip(*H)); q = cKDTree(p * [1, .8, 1]).query_pairs(2.9, output_type='ndarray'); q = np.r_[q, np.c_[np.arange(len(p))] * [1, 1]]; e = PERIOD * r['every']; i, j = q.T
    lo_, hi_ = a[i] - b[j] + 1, b[i] - a[j] - 1; k = np.floor(hi_ / e); far = np.where(i == j, 0, -np.inf); up = (k * e >= lo_) & (hi_ >= lo_); return bool((up & (k != 0)).any() or ((np.ceil(lo_ / e) * e <= hi_) & (np.ceil(lo_ / e) != 0)).any())
KEPT = []
for r in ROUTES:  # (one that goes round for ever takes a whole number of periods: the rest of its time it waits at its end)
    was = r['legs'][-1]['t']
    for e in [e for e in (1, 2, 3, 6, 9, 18) if e >= r['every']]:
        r['every'] = e; r['legs'][-1]['t'] = was
        if r['loop']: r['legs'][-1]['t'] = np.r_[was, [was[-1]] * (-sum(len(l['t']) for l in r['legs']) % (PERIOD * e))]
        o = 0
        for l in r['legs']: l['from'] = o; o += len(l['t'])
        if not meets(r): KEPT.append(r); break
    else: print('meets itself however seldom it goes:', r['kind'], r['legs'][0]['name'])
ROUTES = KEPT; print('how often:', collections.Counter((r['kind'], r['every']) for r in ROUTES))
P_, O_, S_, E_ = [], [], [], []
for n, r in enumerate(ROUTES):
    for l in r['legs']: u, a, b = held(l); P_.append(beyond(l['L'], u)); O_.append(np.full(len(u), n)); S_.append(a); E_.append(b)
P_, O_, S_, E_ = map(np.concatenate, (P_, O_, S_, E_)); pairs = cKDTree(P_ * [1, .8, 1]).query_pairs(2.9, output_type='ndarray'); pairs = pairs[O_[pairs[:, 0]] != O_[pairs[:, 1]]]; BAD = {}
for a, b in ((0, 1), (1, 0)):
    i, j = pairs[:, a], pairs[:, b]
    for p in np.unique(np.c_[O_[i], O_[j]], axis=0):
        if p[0] > p[1]: continue
        k = (O_[i] == p[0]) & (O_[j] == p[1]); s0, e0, s1, e1 = S_[i][k], E_[i][k], S_[j][k], E_[j][k]; bad = BAD.setdefault((p[0], p[1]), np.zeros(PERIOD, bool))  # bad[d]: the second d s after the first meets it
        for lo_, hi_ in set(zip((s0 - e1 + 1).tolist(), (e0 - s1 - 1).tolist())):
            if hi_ - lo_ >= PERIOD: bad[:] = True
            elif hi_ >= lo_: bad[np.arange(lo_, hi_ + 1) % PERIOD] = True
def clash(p, q, x, y): b = BAD.get((min(p, q), max(p, q))); return b is not None and b[((y - x) if p < q else (x - y)) % PERIOD]
best = None; rnd = np.random.RandomState(5); worth = np.array([sum(l['L'].len for l in r['legs']) * (2.5 if r['kind'] in ('irt', 'bmt') else .25 if r['kind'] == 'freight' else 1) for r in ROUTES]); busy = np.array([sum(b.mean() for p, b in BAD.items() if n in p) for n in range(len(ROUTES))])
for go in range(150):
    order = np.argsort(-(worth / 1000 / (1 + busy)) * rnd.uniform(.6, 1.4, len(worth))); on = {}
    for n in order:
        free = np.ones(PERIOD, bool)
        for q, y in on.items():
            b = BAD.get((min(n, q), max(n, q)))
            if b is not None: d = np.arange(PERIOD); free &= ~b[(y - d) % PERIOD if n < q else (d - y) % PERIOD]
        c = np.where(free)[0]
        if len(c): on[n] = int(c[rnd.randint(len(c))])
    w = sum(worth[n] for n in on)
    if best is None or w > best[0]: best = (w, on)
on = best[1]; print(len(ROUTES), 'routes,', len(on), 'run;', round(best[0] / worth.sum(), 3), 'of what they are worth; left out:', [(ROUTES[n]['kind'], ROUTES[n]['legs'][0]['name'], round(sum(l['L'].len for l in ROUTES[n]['legs']))) for n in range(len(ROUTES)) if n not in on])
assert not any(clash(p, q, on[p], on[q]) for p in on for q in on if p < q)
out, trains = [], 0
for n in sorted(on):
    r = ROUTES[n]; total = sum(len(l['t']) for l in r['legs']); p = PERIOD * r['every']; trains += total / p
    for l in r['legs']:
        L = l['L']; q = np.round(np.vstack([L.at(np.arange(0, L.len, 5.)), L.p[-1:]]) * 100).astype(np.int64); d = np.diff(q, axis=0, prepend=q[:1]); assert abs(d).max() < 32768; t = np.round(l['t'] * 10).astype(np.int64); dt = np.diff(t); assert dt.min() >= 0 and dt.max() < 65536
        out.append(struct.pack('<BBHIIIII', KINDS.index(r['kind']), l['back'], len(l['stops']), len(q), len(t), p, (on[n] + l['from']) % p, int(t[0])) + struct.pack('<3i', *map(int, q[0])) + struct.pack(f"<{len(l['stops'])}I", *[int(x * 10) for x in l['stops']]) + d.astype('<i2').tobytes(order='F') + dt.astype('<u2').tobytes())
b = struct.pack('<III', 0x314e5254, len(out), PERIOD) + b''.join(o + bytes(-len(o) % 4) for o in out); open(O.out, 'wb').write(gzip.compress(b, 9, mtime=0)); print(len(out), 'legs,', round(trains), 'trains at once,', os.path.getsize(O.out), 'bytes;', sum(len(l['stops']) for n in on for l in ROUTES[n]['legs']), 'stops')
if O.look: pickle.dump((ROUTES, on, X), open(O.look + '/routes.pkl', 'wb'))
