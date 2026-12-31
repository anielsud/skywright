"""The Jungfrau's trains and the Grand Canyon's (#232): a line at a time, up and down between its ends, passing each other where there are two tracks.

     <a python with numpy, scipy> tools/bake/mountain_trains.py PLACE [--look DIR]       -> assets/real/PLACE/trains.bin.gz (its form: trains.py)

Unlike New York's these are single lines, so it is the other way round: which lines there are is written down here (LINES), and the timetable is made to fit the track.
  tracks    the placed pieces (railways.py), and what each is by OpenStreetMap's way beside it (the caches of tools/realworld/bake.py: osm/ways.json, osm/stations.json)
  way       the cheapest there and the cheapest back, keeping left as the Swiss do (right in Arizona), so they part wherever there are two tracks
  passing   between two places where two trains can stand side by side only one train at a time: all leave such a place at once, one up, one down, so many seconds (EVERY) after the ones before;
            of those places as few as will do, and what is over is spent standing there
  others    lines that share track, or cross, come at different times"""
import argparse, collections, heapq, json, math, os, pickle
import numpy as np
from scipy.spatial import cKDTree
import railways
from railways import Line, smooth
A = argparse.ArgumentParser(); A.add_argument('place'); A.add_argument('--out'); A.add_argument('--look'); O = A.parse_args(); PLACE = O.place; HERE = f'assets/real/{PLACE}'; META = json.load(open(HERE + '/meta.json')); CACHE = os.path.expanduser(f'~/.cache/skywright-real/{PLACE}/osm/'); LEFT = 1 if PLACE == 'lauterbrunnen' else -1
KINDS = 'irt bmt sir path lirr mnr njt amtrak freight tram airtrain bls zb bob wab jb blm spb brb funi goods canyon'.split()  # (kern/trains.h Kind)
#            m from end to end (kern/trains.h longOf), m/s, m/s2, s at a stop
HOW = dict(bls=(100, 30, .7, 20), zb=(72, 21, .7, 18), bob=(72, 17, .6, 18), wab=(58, 7.8, .5, 18), jb=(60, 7.5, .5, 20), blm=(24, 11, .5, 15), spb=(24.6, 4.5, .4, 15), brb=(24, 4, .3, 20), funi=(10, 6, .4, 30), goods=(231, 19, .15, 0), canyon=(155.5, 14, .25, 60))
# kind, gauge (or a funicular's name), from, to (a station, or a place at the map's edge), the most often it is to go s, whether it is two tracks all the way (then there and back are each their own)
W, S, N = (-14577, 11513), (4743, 24306), (4079, -16491); LINES = dict(lauterbrunnen=[
    ('bls', '1435', W, S, 690, True), ('goods', '1435', W, S, 1380, True), ('bls', '1435', 'Spiez', 'Interlaken Ost', 460, False), ('bls', '1435', 'Spiez', (-14260, 19937), 690, False),
    ('zb', '1000', 'Interlaken Ost', N, 460, False), ('bob', '1000', 'Interlaken Ost', 'Grindelwald', 460, False), ('bob', '1000', 'Zweilütschinen', 'Lauterbrunnen', 460, False),
    ('wab', '800', 'Lauterbrunnen', 'Kleine Scheidegg', 460, False), ('wab', '800', 'Grindelwald Grund', 'Kleine Scheidegg', 460, False), ('jb', '1000', 'Kleine Scheidegg', 'Jungfraujoch', 460, False),
    ('blm', '1000', 'Grütschalp', 'Mürren', 460, False), ('spb', '800', 'Wilderswil', 'Schynige Platte', 460, False), ('brb', '800', 'Brienz BRB', (-1708, -16247), 460, False)],
    canyon=[('canyon', '1435', (-119, 14827), 'Grand Canyon', 1380, False)])[PLACE]
CLOCK, STEP, PERIOD = 4140, 10., 230; OFTEN = [230, 460, 690, 1380, 2070, 4140]  # (the streets' clock, kern/ways.h, starts again after CLOCK s)

P, NAMES = railways.placed(HERE + '/squares', lambda k: 'track' if k.startswith('rails_') else None); T = P['track']; T[:, 4] *= 5.2; T[:, 1] += .05  # (their rails' top is 20 cm over the bed, New York's 15)
C = railways.tracks(T, 1.6, .8, 5.2); STATIONS = {}
for e in json.load(open(CACHE + 'stations.json'))['elements']: STATIONS.setdefault(e['tags'].get('name', '?'), []).append(railways.local(META, e['lat'], e['lon']))
WAYS, Q, I = [], [], []
for e in json.load(open(CACHE + 'ways.json'))['elements'] if os.path.exists(CACHE + 'ways.json') else []:
    t = e.get('tags') or {}; g = [railways.local(META, q['lat'], q['lon']) for q in e.get('geometry') or [] if q]
    if t.get('railway') not in ('rail', 'light_rail', 'narrow_gauge', 'funicular') or len(g) < 2: continue
    g = np.array(g); s = np.r_[0, np.cumsum(np.hypot(*np.diff(g, axis=0).T))]; u = np.arange(0, s[-1] + 3, 6.); Q.append(np.c_[np.interp(u, s, g[:, 0]), np.interp(u, s, g[:, 1])]); I.append(np.full(len(u), len(WAYS))); WAYS.append(t)
tree = cKDTree(np.concatenate(Q)) if Q else None; I = np.concatenate(I) if Q else None
for c in C:
    c.u = np.arange(0, c.len, STEP); c.q = c.at(c.u); c.d = c.way(c.u); t = [WAYS[a] for a in I[tree.query(c.q[:, [0, 2]])[1]]] if tree else [dict(railway='rail', gauge='1435')] * len(c.u); c.main = np.array([a.get('service') is None for a in t])
    c.sys = collections.Counter('cable' if a['railway'] == 'funicular' else a.get('gauge', '1435') for a in t).most_common(1)[0][0]
print(len(T), 'pieces,', len(C), 'tracks,', {k: round(sum(c.len for c in C if c.sys == k) / 1000, 1) for k in {c.sys for c in C}})
ALL = np.concatenate([c.q for c in C]); WAY = np.concatenate([c.d for c in C]); OF = np.concatenate([np.full(len(c.u), k) for k, c in enumerate(C)]); AT = np.concatenate([c.u for c in C]); near = cKDTree(ALL[:, [0, 2]])
for k, c in enumerate(C):  # which way each stretch goes: 1 along the track, -1 back, 0 either
    g = np.zeros(len(c.u))
    for i, l in enumerate(near.query_ball_point(c.q[:, [0, 2]], 14)):
        l = np.array(l); l = l[(OF[l] != k) & (abs(ALL[l, 1] - c.q[i, 1]) < 1.6)]; r = ALL[l][:, [0, 2]] - c.q[i, [0, 2]]; along, right = r @ c.d[i], r @ np.array([-c.d[i, 1], c.d[i, 0]]); ok = (abs(along) < STEP * .6) & (abs(WAY[l] @ c.d[i]) > .97) & (abs(right) > 2.2) & np.array([C[o].sys == c.sys for o in OF[l]], bool); g[i] = LEFT * np.sign((right[ok] > 0).sum() - (right[ok] < 0).sum())
    g = np.convolve(np.pad(g, 5, mode='edge'), np.ones(11), 'valid') / 11; c.go = np.where(g > .3, 1, np.where(g < -.3, -1, 0))
TIPS = np.array([c.p[i] for c in C for i in (0, -1)]); tips = cKDTree(TIPS)
# ---- the tracks as places to go over: (track, a place on it, 1 or -1 the way it is gone along)
SPOTS = [{0., c.len} for c in C]; JOIN, LEAPS, ON = [], [], set()  # (ON: the ends another track goes on from)
def meeting(k, side, e, d): return [(int(j // 2), int(j % 2)) for j in tips.query_ball_point(e, 3.2) if j // 2 != k and C[j // 2].sys == C[k].sys and (C[j // 2].way(C[j // 2].len if j % 2 else 0.)[0] * (-1 if j % 2 else 1)) @ d > .85]
for k, c in enumerate(C):
    for side in (0, 1):
        if meeting(k, side, c.p[-1 if side else 0], c.way(c.len if side else 0.)[0] * (1 if side else -1)): ON.add((k, side))
for k, c in enumerate(C):
    for side in (0, 1):
        e = c.p[-1 if side else 0]; d = c.way(c.len if side else 0.)[0] * (1 if side else -1); best = None; ends = False
        for o, q in meeting(k, side, e, d): JOIN.append((k, side, o, float(C[o].len if q else 0), -1 if q else 1)); ends = True  # (end to end, on a bend too)
        if ends: continue
        for j in near.query_ball_point(e[[0, 2]], 16):
            if OF[j] == k: continue
            h = C[OF[j]]; r = ALL[j, [0, 2]] - e[[0, 2]]; f = WAY[j] @ d; off = abs(r @ np.array([-d[1], d[0]]))
            if h.sys == c.sys and abs(ALL[j, 1] - e[1]) < 2.5 and abs(f) > .93 and off < 5 and -1 <= r @ d < 13 and ((h.len - AT[j] if f > 0 else AT[j]) > 15 or (OF[j], int(f > 0)) in ON) and (best is None or off < best[0]): best = (off, OF[j], AT[j], int(np.sign(f)))
        if not best:  # (a gap, at a bridge's end or a tunnel's mouth: the next track the same way that goes on from there)
            for o, h in enumerate(C):
                for w, q in ((1, h.p[0]), (-1, h.p[-1])):
                    r = q - e; a = r[[0, 2]] @ d
                    if o == k or h.sys != c.sys or not -3 < a < 90 or abs(r[1]) > 2 + .3 * abs(a): continue
                    v = h.way(0. if w > 0 else h.len)[0] * w; off = abs(r[0] * d[1] - r[2] * d[0])
                    if v @ d > .9 and off < 2.5 + .12 * abs(a) and (best is None or a + off * 4 < best[0]): best = (a + off * 4, o, 0. if w > 0 else h.len, w)
            if best: _, j, s, f = best; JOIN.append((k, side, int(j), float(s), f)); LEAPS.append((float(np.hypot(*(C[j].p[0 if f > 0 else -1] - e)[[0, 2]])), tuple(np.round(e).astype(int)), c.sys)); continue
        if best: off, j, s, f = best; s = float(np.clip(s + f * (6 + off * 5), 0, C[j].len)); JOIN.append((k, side, int(j), s, f)); SPOTS[j].add(s)
# longer ones: a square's railways that are not among the pieces (the Lötschberg's spiral, 1500 to 2000, 22000 to 22500): a curve from the one end to the other
HOLES = dict(lauterbrunnen=[((2000, 22188), (1523, 21999)), ((2000, 22193), (1517, 21999)), ((2000, 22380), (1500, 22097)), ((2000, 22385), (1500, 22101)), ((2000, 22319), (1499, 22031)), ((2000, 22324), (1499, 22036))]).get(PLACE, [])
for x, y in HOLES:
    (k, side), (o, q) = (divmod(int(np.argmin(np.hypot(*(TIPS[:, [0, 2]] - e).T))), 2) for e in (x, y)); a = float(np.hypot(*(TIPS[k * 2 + side] - TIPS[o * 2 + q])[[0, 2]])); JOIN = [j for j in JOIN if j[:2] not in ((k, side), (o, q))]
    A_, B_ = C[k].p[-1 if side else 0], C[o].p[-1 if q else 0]; u = np.linspace(0, 1, int(a / 5) + 2)[1:-1, None]; f3 = lambda c, s, w: np.array([c.way(c.len if s else 0.)[0][0], 0, c.way(c.len if s else 0.)[0][1]]) * w * a; d0, d1 = f3(C[k], side, 1 if side else -1), f3(C[o], q, -1 if q else 1)
    p = (2 * u ** 3 - 3 * u ** 2 + 1) * A_ + (u ** 3 - 2 * u ** 2 + u) * d0 + (3 * u ** 2 - 2 * u ** 3) * B_ + (u ** 3 - u ** 2) * d1; c = Line(np.vstack([A_, p, B_])); c.u = np.arange(0, c.len, STEP); c.q, c.d, c.main, c.go, c.sys = c.at(c.u), c.way(c.u), np.ones(len(c.u), bool), np.zeros(len(c.u), int), '1435'
    n = len(C); C.append(c); SPOTS.append({0., c.len}); JOIN += [(k, side, n, 0., 1), (o, q, n, float(c.len), -1)]; LEAPS.append((a, tuple(np.round(A_).astype(int)), 'a curve'))
print('gaps gone over:', sorted((round(a), *b) for a, *b in LEAPS if a > 6))
if O.look: pickle.dump([(c.sys, c.p, c.go, c.main) for c in C], open(f'{O.look}/tracks_{PLACE}.pkl', 'wb'))
def spots(end, sys):
    """where a line may start or end: the nearest place of each track of its gauge there"""
    out = []
    for p in STATIONS[end] if isinstance(end, str) else [end]:
        for k in {OF[j] for j in near.query_ball_point(p, 90)}:
            if C[k].sys == sys: i = int(np.argmin(np.hypot(*(C[k].q[:, [0, 2]] - p).T))); s = float(C[k].u[i]); SPOTS[k].add(s); out.append((k, s))
    return out
ENDS = [(spots(l[2], l[1]), spots(l[3], l[1])) for l in LINES]; SPOTS = [sorted(n) for n in SPOTS]
def graph(used=()):
    G = collections.defaultdict(list)
    for k, c in enumerate(C):
        for a, b in zip(SPOTS[k], SPOTS[k][1:]):
            i, j = int(a / STEP), max(int(a / STEP) + 1, int(math.ceil(b / STEP))); go, main = c.go[i:j], c.main[i:j]; f = lambda w: (b - a) * float(np.mean(np.where(go == w, 1, np.where(go == 0, 1.2, 4)) * np.where(main, 1, 1.15))); G[k, a, 1].append(((k, b, 1), f(1))); G[k, b, -1].append(((k, a, -1), f(-1)))
    for k, side, j, s, f in JOIN: e = SPOTS[k][-1 if side else 0]; o = 1 if side else -1; G[k, e, o].append(((j, s, f), 15)); G[j, s, -f].append(((k, e, -o), 15))
    return G
G = graph()
def cheapest(start, goals):
    D, F, H, done = {s: 0 for s in start}, {}, [(0, s) for s in start], set(); heapq.heapify(H)
    while H:
        d, a = heapq.heappop(H)
        if a in done: continue
        done.add(a)
        if a in goals:
            p = [a]
            while p[-1] in F: p.append(F[p[-1]])
            return p[::-1]
        for b, w in G[a]:
            if d + w < D.get(b, 1e18): D[b] = d + w; F[b] = a; heapq.heappush(H, (d + w, b))
def gone(p, more):
    """the way as points, and on past its end along the same track as far as `more` m if there is any"""
    P = []
    for (ka, a, w), (kb, b, o) in zip(p, p[1:]):
        if ka == kb and w == o: c = C[ka]; u = np.unique(np.r_[a, np.arange(math.ceil(min(a, b) / 5) * 5, max(a, b), 5), b]); u = u[(u >= min(a, b)) & (u <= max(a, b))]; P.append(c.at(u if w > 0 else u[::-1]))
    k, a, w = p[0]; b = float(np.clip(a - w * more, 0, C[k].len)); u = np.linspace(b, a, max(2, int(abs(a - b) / 5))); P.insert(0, C[k].at(u)[:-1]); k, a, w = p[-1]; b = float(np.clip(a + w * more, 0, C[k].len)); u = np.linspace(a, b, max(2, int(abs(a - b) / 5))); P.append(C[k].at(u)[1:]); return np.concatenate(P)


def table(L, kd, s0, end, stops):
    """how far along its front is, every second from s0 to end; stops: (where, how long)"""
    m, v0, a, _ = HOW[kd]; u = np.arange(0, L.len + m + 5, 5.); q = L.at(np.minimum(u, L.len)); d = np.diff(q[:, [0, 2]], axis=0); h = np.unwrap(np.arctan2(d[:, 0], d[:, 1])); ok = np.hypot(*d.T) > 1; b = np.zeros(len(u)); b[1:-1] = np.convolve(abs(np.diff(h)) * ok[1:], np.ones(8), 'same') / 40
    v = np.maximum(np.minimum(v0, np.sqrt(.8 / np.maximum(b, 1e-5))), min(v0, 4.5)); v = np.array([v[max(0, i - int(m / 5)):i + 1].min() for i in range(len(v))]); e = v ** 2
    for x, _ in stops: e[min(int(round(x / 5)), len(e) - 1)] = 0
    for i in range(1, len(e)): e[i] = min(e[i], e[i - 1] + 2 * a * 5)
    for i in range(len(e) - 2, -1, -1): e[i] = min(e[i], e[i + 1] + 2 * a * 5)
    out, q, vel, todo = [s0], s0, 0. if s0 else math.sqrt(e[0]), list(stops)
    while q < end - .05 and len(out) < 30000:
        goal = todo[0][0] if todo else 1e9; f = math.sqrt(max(np.interp(q + vel * .5, u, e), 0)); vel = min(f, vel + a) if goal - q > 6 else min(f, max(goal - q, .3)); vel = max(vel, .35); q = min(q + vel, goal, end); out.append(q)
        if q >= goal - .05: out += [q] * int(todo.pop(0)[1]); vel = 0.
    return np.array(out)


ROUTES = []
def route(kd, legs, every, name): o = 0; [l.update(kind=kd, m=HOW[kd][0], **{'from': (o := o + (0 if l is legs[0] else len(legs[n - 1]['t'])))}) for n, l in enumerate(legs)]; ROUTES.append(dict(kind=kd, legs=legs, every=every, name=name))
def halts(L, kd, m, among=None):
    """the stations beside a line, as where a front stops for its train to stand with its middle there"""
    out = []
    for name, ps in STATIONS.items():
        for p in ps:
            d = np.hypot(*(L.p[:, [0, 2]] - p).T); i = int(np.argmin(d))
            if d[i] < 45: out.append((float(L.s[i]), name))
    return sorted(out)
TAKEN = set()
for (kd, sys, a, b, least, double), (A_, B_) in zip(LINES, ENDS):
    m, _, _, wait = HOW[kd]; name = f'{kd} {a}-{b}'; two = lambda S: {(k, s, w) for k, s in S for w in (1, -1)}; free = lambda S: {n for n in two(S) if n[0] not in TAKEN}
    for x, y in ((free(A_), free(B_)), (two(A_), free(B_)), (free(A_), two(B_)), (two(A_), two(B_))):  # (at tracks no other line ends at, if it can)
        up, down = cheapest(x, y), cheapest(y, x)
        if up and down: TAKEN |= {p[i][0] for p in (up, down) for i in (0, -1)} if not double else set(); break
    if not up or not down:
        print('no way:', name, 'up' if not up else 'down')
        for w, st, to in (('up', A_, b), ('down', B_, a)):  # (how near it gets)
            R, todo = set(two(st)), list(two(st)); goal = STATIONS[to] if isinstance(to, str) else [to]
            while todo:
                for x, _ in G[todo.pop()]:
                    if x not in R: R.add(x); todo.append(x)
            q = min(((min(math.hypot(*(C[k].at(s)[0, [0, 2]] - g)) for g in goal), k, s, w_) for k, s, w_ in R)); print('  ', w, 'gets to', np.round(C[q[1]].at(q[2])[0]), 'going', q[3] * C[q[1]].way(q[2])[0].round(2), round(q[0]), 'm from there')
        continue
    edge = [not isinstance(e, str) for e in (a, b)]; U, V = (Line(smooth(gone(p, m / 2 + 4))) for p in (up, down)); print(f'{name}: {U.len / 1000:.1f} km there, {V.len / 1000:.1f} back, {U.p[0, 1]:.0f} to {U.p[-1, 1]:.0f} m')
    if double:
        def own(L, M):  # (less what the two share at its ends, where one of them is laid no further)
            g = np.arange(0, L.len, 5.); w = np.where(cKDTree(M.at(np.arange(0, M.len, 2.))).query(L.at(g))[0] > 3)[0]; a, b = g[w[0]], g[w[-1]]; return Line(np.vstack([L.at([a]), L.p[(L.s > a) & (L.s < b)], L.at([b])])) if a + L.len - b < 900 else L
        for L in (own(U, V), own(V, U)): t = table(L, kd, 0., L.len + m, [(s + m / 2, wait) for s, _ in halts(L, kd, m) if wait and m < s < L.len - m]); route(kd, [dict(L=L, t=t, stops=[s + m / 2 for s, _ in halts(L, kd, m) if wait and m < s < L.len - m], back=0)], least, name)
        continue
    # ---- one track with places to pass. Where along the way there each place of the way back is; which stretches are two tracks, a train and more long
    g = np.arange(0, U.len, 5.); pu = U.at(g); vt = cKDTree(V.p[:, [0, 2]]); vv = V.at(np.arange(0, V.len, 2.)); d, j = cKDTree(vv[:, [0, 2]]).query(pu[:, [0, 2]]); apart, mate = d > 2.6, np.minimum.accumulate(j * 2.)
    runs = [r for r in np.split(np.arange(len(g)), np.where(np.diff(apart.astype(int)) != 0)[0] + 1) if apart[r[0]] and len(r) * 5 > m + 12]; H = halts(U, kd, m); end0, end1 = m, U.len
    places = []
    for r in runs:
        x0, x1 = g[r[0]] + m / 2 + 3, g[r[-1]] - m / 2 - 3; at = [s for s, _ in H if x0 - 40 < s < x1 + 40] or ([(x0 + x1) / 2] if x1 - x0 < 500 else list(np.linspace(x0, x1, 2 + int((x1 - x0) / 1500))))
        for s in at: s = float(np.clip(s, x0, x1)); places += [s] if m * 1.5 < s < U.len - m * 1.5 else []
    places = sorted(places); fixed = [s for s, _ in H if m * 1.5 < s < U.len - m * 1.5 and all(abs(s - p) > 60 for p in places)]; back_ = lambda s: float(np.interp(s, g, mate))
    # how long from one place to the next, up and down, with every halt between: from the tables of the whole ways with every place a stop
    allp = sorted(places + fixed); tu = table(U, kd, m if not edge[0] else 0., U.len + (m if edge[1] else 0), [(s + m / 2, wait) for s in allp]); tv = table(V, kd, m if not edge[1] else 0., V.len + (m if edge[0] else 0), [(back_(s) + m / 2, wait) for s in allp[::-1]])
    when = lambda t, x: int(np.searchsorted(t, x - .1)); mid = [None] + places + [None]; n = len(mid)
    def run(i, j): lo, hi = (0 if i == 0 else when(tu, mid[i] + m / 2) + wait), (len(tu) if j == n - 1 else when(tu, mid[j] + m / 2)); lo2, hi2 = (0 if j == n - 1 else when(tv, back_(mid[j]) + m / 2) + wait), (len(tv) if i == 0 else when(tv, back_(mid[i]) + m / 2)); return max(hi - lo, 1), max(hi2 - lo2, 1)
    need = {}; pads = lambda i, j: (60 if i == 0 else 24) + (60 if j == n - 1 else 24)
    best = None
    for every in [e for e in OFTEN if e >= least]:
        ways = {0: [0]}; todo = [0]
        while todo:
            i = todo.pop(0)
            for j in range(n - 1, i, -1):
                if j not in ways and sum(need.setdefault((i, j), run(i, j))) + pads(i, j) <= every: ways[j] = ways[i] + [j]; todo.append(j)
        if n - 1 in ways: best = (every, ways[n - 1]); break
    if not best: print('   cannot be run even every', OFTEN[-1], 's; the longest between places to pass:', max(sum(run(i, i + 1)) for i in range(n - 1))); continue
    every, picked = best; tau = [0]
    for i, j in zip(picked, picked[1:]): u, d = run(i, j); spare = every - u - d - pads(i, j); tau.append(tau[-1] + u + pads(i, j) // 2 + spare // 2)
    stay = {}
    def build(L, s0, end, turn, waits):  # a table with those waits, then what it lacks of when it was to leave put right
        return table(L, kd, s0, end, waits)
    su = [(mid[p] + m / 2, wait) for p in picked[1:-1]]; W_ = {p: [wait, wait] for p in picked}
    def tables():
        U_ = sorted([(s + m / 2, wait) for s in allp if s not in [mid[p] for p in picked[1:-1]] and (s in fixed or any(abs(s - h) < 60 for h, _ in H))] + [(mid[p] + m / 2, W_[p][0]) for p in picked[1:-1]]); V_ = sorted([(back_(s) + m / 2, wait) for s in allp if s not in [mid[p] for p in picked[1:-1]] and (s in fixed or any(abs(s - h) < 60 for h, _ in H))] + [(back_(mid[p]) + m / 2, W_[p][1]) for p in picked[1:-1]])
        return U_, V_, table(U, kd, m if not edge[0] else 0., U.len + (m if edge[1] else 0), U_), table(V, kd, m if not edge[1] else 0., V.len + (m if edge[0] else 0), V_)
    for i, p in enumerate(picked[1:-1], 1): U_, V_, t, _ = tables(); W_[p][0] += tau[i] - (when(t, mid[p] + m / 2) + W_[p][0])
    U_, V_, t, _ = tables(); top = tau[-1]; assert top >= len(t), (name, top, len(t))
    for i in range(len(picked) - 2, 0, -1): p = picked[i]; U_, V_, _, q = tables(); W_[p][1] += (tau[i] + (len(picked) - 1 - i) * every - top) - (when(q, back_(mid[p]) + m / 2) + W_[p][1])
    U_, V_, t, q = tables(); whole = (len(picked) - 1) * every; assert min(min(w) for w in W_.values()) >= wait and whole - top >= len(q), (name, W_, whole, top, len(q))
    t = np.r_[t, [t[-1]] * (top - len(t))]; q = np.r_[q, [q[-1]] * (whole - top - len(q))]
    print(f'   every {every} s, {len(picked) - 1} trains, passing at', [min(H, key=lambda h: abs(h[0] - mid[p]))[1] if H and min(abs(h[0] - mid[p]) for h in H) < 60 else round(mid[p]) for p in picked[1:-1]], 'of', len(places), 'places; there', len(t), 's')
    # (a rack railway's engine stays below its coaches; the Canyon's is turned round at each end)
    route(kd, [dict(L=U, t=t, stops=[s for s, _ in U_], back=int(kd in ('spb', 'brb'))), dict(L=V, t=q, stops=[s for s, _ in V_], back=int(kd not in ('spb', 'brb', 'canyon')))], every, name)
seen = set()
for k0, c in enumerate(C):  # ---- a cable railway: two cars on one cable, which pass in the middle, where its track is two
    if c.sys != 'cable' or k0 in seen: continue
    all_, todo = {k0}, [k0]
    while todo: k = todo.pop(); new = ({j for a, _, j, *_ in JOIN if a == k} | {a for a, _, j, *_ in JOIN if j == k}) - all_; all_ |= new; todo += new
    seen |= all_; es = [(C[k].p[-1 if q else 0, 1], k, float(C[k].len if q else 0)) for k in all_ for q in (0, 1)]; lo, hi = min(es), max(es); w = cheapest({(*lo[1:], 1), (*lo[1:], -1)}, {(*hi[1:], 1), (*hi[1:], -1)}); m = HOW['funi'][0]
    if not w: print('no way up a cable railway', lo, hi); continue
    c = Line(gone(w, 0)); name = 'cable railway from ' + str(tuple(np.round(c.p[0]).astype(int)))
    if c.len < 250: continue
    v = cheapest({(*hi[1:], 1), (*hi[1:], -1)}, {(*lo[1:], 1), (*lo[1:], -1)}); U, V = c, Line(gone(v, 0)); q = U.at(np.arange(0, U.len, 5.)); apart = cKDTree(V.at(np.arange(0, V.len, 2.))).query(q)[0] > 2; r = np.where(apart)[0]
    if len(r) * 5 < 40 or not .3 < r.mean() * 5 / U.len < .7: r = []  # (one track all the way: one car)
    t = table(U, 'funi', m, U.len, []); q = table(V, 'funi', m, V.len, []); n = max(len(t), len(q)) + 40; every = next(e for e in OFTEN if e >= (n if len(r) else 2 * n)); half = every if len(r) else every // 2; t = np.r_[t, [t[-1]] * (half - len(t))]; q = np.r_[q, [q[-1]] * (half - len(q))]; print(f'{name}: {U.len:.0f} m, {len(r) * 5} m of it two tracks, middle at {np.mean(r) * 5 / U.len if len(r) else 0:.2f}; {U.p[0, 1]:.0f} to {U.p[-1, 1]:.0f} m, every {every} s'); route('funi', [dict(L=U, t=t, stops=[], back=0), dict(L=V, t=q, stops=[], back=1)], every, name)

# ---- none in another's way: at each 2.5 m, from when to when
GAP = 6
def held(l): u = np.arange(-7.5 if l['t'][0] else 0, l['L'].len + 10, 2.5); t = l['t']; return u, np.searchsorted(t, u) - GAP + l['from'], np.minimum(np.searchsorted(t, u + l['m'], side='right'), len(t)) + GAP + l['from']
def beyond(L, u): p = L.at(u); o = np.where(u < 0, u, np.where(u > L.len, u - L.len, 0)); p[:, [0, 2]] += o[:, None] * L.way(np.clip(u, 0, L.len)); return p
def cover(r): H = [(beyond(l['L'], u), a, b) for l in r['legs'] for u, a, b in [held(l)]]; return [np.concatenate(k) for k in zip(*H)]
CV = [cover(r) for r in ROUTES]
def when_bad(x, y):
    """the offsets (s, over the time after which both are as they were) at which one of y's meets one of x's"""
    e = math.gcd(ROUTES[x]['every'], ROUTES[y]['every']); bad = np.zeros(e, bool); (p, a, b), (q, c, d) = CV[x], CV[y]; n = cKDTree(p * [1, .5, 1]).sparse_distance_matrix(cKDTree(q * [1, .5, 1]), 2.4, output_type='coo_matrix'); i, j = n.row, n.col
    for lo, hi in set(zip((a[i] - d[j] + 1).tolist(), (b[i] - c[j] - 1).tolist())):
        if hi - lo >= e: bad[:] = True; break
        if hi >= lo: bad[np.arange(lo, hi + 1) % e] = True
    return bad
def itself(r, cv):
    p, a, b = cv; a, b = np.maximum(a, 0), np.minimum(b, sum(len(l['t']) for l in r['legs'])); e = r['every']; q = cKDTree(p * [1, .5, 1]).query_pairs(2.4, output_type='ndarray'); i, j = q.T; out = set(); lo, hi = a[i] - b[j] + 1, b[i] - a[j] - 1; k = np.floor(hi / e); bad = ((k * e >= lo) & (hi >= lo) & (k != 0)) | ((np.ceil(lo / e) * e <= hi) & (np.ceil(lo / e) != 0)); return [tuple(np.round(p[x]).astype(int)) for x in i[bad][:3]], int(bad.sum())
for r, cv in zip(ROUTES, CV):
    w, n = itself(r, cv)
    if n: print('MEETS ITSELF', r['name'], n, w)
on = {}; rnd = np.random.RandomState(3); BAD = {(x, y): when_bad(x, y) for x in range(len(ROUTES)) for y in range(x + 1, len(ROUTES)) if (CV[x][0].min(0) < CV[y][0].max(0) + 3).all() and (CV[y][0].min(0) < CV[x][0].max(0) + 3).all()}; BAD = {k: v for k, v in BAD.items() if v.any()}
for (x, y), b in BAD.items(): print('share track:', ROUTES[x]['name'], '|', ROUTES[y]['name'], round(b.mean(), 2))
def clash(x, y, ox, oy): b = BAD.get((x, y) if x < y else (y, x)); return b is not None and b[((oy - ox) if x < y else (ox - oy)) % len(b)]
best = None
for go in range(300):
    now = {}
    for n in sorted(range(len(ROUTES)), key=lambda n: (-sum(BAD[k].mean() for k in BAD if n in k) + rnd.uniform(-.5, .5))):
        e = ROUTES[n]['every']; free = [o for o in rnd.permutation(e) if not any(clash(n, q, o, y) for q, y in now.items())]
        if free: now[n] = int(free[0])
    if best is None or len(now) > len(best): best = now
    if len(best) == len(ROUTES): break
print(len(best), 'of', len(ROUTES), 'run; left out:', [r['name'] for n, r in enumerate(ROUTES) if n not in best]); legs = [railways.leg(KINDS.index(r['kind']), l['back'], l['L'], l['t'], l['stops'], r['every'], best[n] + l['from']) for n, r in enumerate(ROUTES) if n in best for l in r['legs']]
print(len(legs), 'legs,', round(sum(sum(len(l['t']) for l in r['legs']) / r['every'] for n, r in enumerate(ROUTES) if n in best)), 'trains at once,', railways.write(O.out or HERE + '/trains.bin.gz', legs, PERIOD), 'bytes')
if O.look: pickle.dump((ROUTES, best), open(f'{O.look}/routes_{PLACE}.pkl', 'wb'))
