"""New York's railway stations in the open (#1024): the platforms of the commuter railroads, the light rail and the subway's lines on the ground and in cuts, as placed parts (kern/parts.h). (The elevated
lines' stations come with those lines: the road pipeline's design_els.py.)

     <a python with numpy, scipy, shapely> tools/bake/stations.py [--look]        (--look: only says what it finds)

Where a platform is, and how wide: OpenStreetMap's (tools/bake/rail/stations.json: what Overpass answers to rail/overpass.txt, ODbL). Where its edge runs: along the track the squares have, half a car and 9 cm from its middle, so a train
always fits. How high: what the line's cars have as a floor. What stands on it follows from how wide it is, and from how high it lies over the ground beside it.
What it writes: a set (parts.bin.gz and a file a square), put in by `parts add`, which takes an earlier run's out first. Then `trains.py` (trains stop where a platform's edge is) and SQUARES.md's last steps."""
import collections, gzip, json, math, os, subprocess, sys, tempfile, unicodedata
from pathlib import Path
import numpy as np, shapely
from scipy.ndimage import median_filter
from scipy.spatial import cKDTree
import railways, railset
from railset import Places, UP
ROOT = Path(__file__).resolve().parents[2]; SQ = ROOT / 'assets/real/nyc/squares'; M = dict(lat0=40.7773, lon0=-73.8774, north=32); RAIL = .15; PIECE = 6.
# what each railroad's stations are like: half a car (m, its own widest), platform over the rails, the posts' colour, the name's panel
LIKE = dict(lirr=(1.47, 1.22, 'blue', 'blue'), mnr=(1.47, 1.22, 'grey', 'blue'), njt=(1.51, .3, 'grey', 'blue'), sub=(1.48, 1.1, 'green', 'black'), sir=(1.45, 1.1, 'grey', 'black'), path=(1.42, 1.1, 'grey', 'black'), tram=(1.36, .36, 'grey', 'blue'), air=(1.43, .93, 'grey', 'blue'))


def parts():
    """the shapes. x: away from the track, 0 at the platform's edge (or where said); y: 0 at its top; z: along it"""
    P = {}; L = PIECE / 2
    def part(n):
        def f(g): P[n] = g; return g
        return f
    @part('st_edge')
    def _(s, near):
        s.box('tact', .05, .66, -.05, 0, -L, L, 'bl'); s.box('st_conc', 0, .66, -.3, -.05, -L, L); s.box('st_red', -.035, .05, -.3, -.004, -L, L)
    @part('st_slab')                        # [stretch x]
    def _(s, near): s.box('st_conc', 0, 1, -.3, -.006, -L, L)
    @part('st_legs')                        # [stretch x: how far apart the two rows are, y: how high] from y = 0 down to -1
    def _(s, near):
        for z in (-1.5, 1.5) if near else (0,): s.box('pier', -.03, 1.03, -.22, 0, z - .18, z + .18); [s.box('pier', x - .03, x + .03, -1, -.2, z - .16, z + .16, 'tb') for x in (.06, .94)]
    @part('st_girder')                      # under each side of a high platform: x = 0 its outer face
    def _(s, near):
        if near: s.box('pier', -.42, 0, -.22, 0, -L, L); s.box('pier', -.36, -.1, -1., -.2, -L, L, 't'); s.box('pier', -.44, -.02, -1.08, -.9, -L, L)
        else: s.box('pier', -.4, 0, -1.08, 0, -L, L)
    @part('st_cap')                         # [stretch x] across, over its columns
    def _(s, near): s.box('pier', -.03, 1.03, -.9, 0, -.5, .5)
    @part('st_column')                      # [stretch y] from y = 0 down to -1
    def _(s, near): s.round('pier', 0, 0, [(.42, -1), (.42, 0)], 12 if near else 6)
    @part('st_well')                        # an opening in a high platform, stairs going down in it (kern/boards.h well), a brick wall round it: 1.9 x 5 m, in at +z
    def _(s, near):
        s.box('dark', -.76, .76, -.1, .012, -2.3, 2.4, 'b')
        for x in (-1, 1): a, b = sorted((x * .77, x * .97)); s.box('st_brick', a, b, -.3, .95, -2.5, 2.5, 't'); s.box('st_pale', a - .03, b + .03, .95, 1.03, -2.53, 2.53)
        s.box('st_brick', -.97, .97, -.3, .95, -2.5, -2.3, 't'); s.box('st_pale', -1., 1., .95, 1.03, -2.53, -2.27)
    @part('st_bridge')                      # [stretch x: one metre] from a stair's top to the street beside a cut: a slab with a railing to either side
    def _(s, near):
        s.box('st_conc', -.5, .5, -.3, 0, -.85, .85)
        for z in (-.82, .82):
            for y in (.5, 1.06): s.box('st_grey', -.5, .5, y - .025, y + .025, z - .025, z + .025)
    @part('st_rail')                        # a railing along its back; x = 0: the back
    def _(s, near):
        for y in (.3, .68, 1.06): s.box('st_grey', -.11, -.06, y - .025, y + .025, -L, L, 'fk')
        for z in np.arange(-L + .75, L, 1.5) if near else (-1.5, 1.5): s.box('st_grey', -.12, -.05, -.02, 1.08, z - .035, z + .035, 'b')
    for c in ('blue', 'grey', 'green'):
        @part('st_post_' + c)               # a canopy's post, up to its beam
        def _(s, near, c='st_' + c):
            if near: s.box(c, -.13, .13, 0, .05, -.13, .13, 'b'); s.box(c, -.1, .1, .05, 3.1, -.1, -.075); s.box(c, -.1, .1, .05, 3.1, .075, .1); s.box(c, -.02, .02, .05, 3.1, -.075, .075, 'fktb')
            else: s.box(c, -.1, .1, 0, 3.1, -.1, .1, 'tb')
        @part('st_beam_' + c)               # [stretch x] across, under the roof, over a post (x = 0: its middle; one metre wide)
        def _(s, near, c='st_' + c):
            if near: s.box(c, -.5, .5, 3.2, 3.235, -.09, .09); s.box(c, -.5, .5, 3.0, 3.03, -.09, .09); s.box(c, -.5, .5, 3.03, 3.2, -.02, .02, 'tb')
            else: s.box(c, -.5, .5, 3.0, 3.235, -.05, .05)
    @part('st_roof')                        # [stretch x] x = 0: its middle, one metre wide: a flat roof with a pale rim, its boards tan from below, lamps under it
    def _(s, near):
        s.box('roof', -.5, .5, 3.3, 3.42, -L, L, 'b'); s.quad('st_tan', (-.5, 3.3, -L), (.5, 3.3, -L), (.5, 3.3, L), (-.5, 3.3, L))
        for x in (-1, 1): s.box('st_pale', x * .5 - .012, x * .5 + .012, 3.2, 3.46, -L, L)
        if near:
            for x in (-.3, .3): s.box('st_grey', x - .012, x + .012, 3.235, 3.3, -L, L, 'tfk')
            for z in (-1.5, 1.5): s.box('lampglass', -.05, .05, 3.2, 3.24, z - .6, z + .6)
        else: s.box('lampglass', -.05, .05, 3.25, 3.29, -1.6, 1.6, 't')
    @part('st_lamp')                        # where there is no roof: a post with a flat lamp to either side
    def _(s, near):
        s.round('st_grey', 0, 0, [(.13, 0), (.13, .12), (.065, .2), (.045, 4.6)], 8 if near else 4); s.box('st_grey', -.9, .9, 4.52, 4.58, -.03, .03)
        for x in (-.85, .85): s.box('st_grey', x - .2, x + .2, 4.5, 4.62, -.16, .16); s.box('lampglass', x - .16, x + .16, 4.485, 4.5, -.12, .12, 't')
    @part('st_bench')
    def _(s, near):
        for i in range(4 if near else 1): w = .11 if near else .46; s.box('wood', -.24 + i * .125, -.24 + i * .125 + w, .43, .47, -.9, .9)
        for i in range(2 if near else 1): s.box('wood', .25, .29, .58 + i * .16, .7 + i * .16, -.9, .9)
        for z in (-.8, 0, .8): s.box('st_dark', -.22, .26, .38, .43, z - .03, z + .03); s.box('st_dark', .2, .26, 0, .86, z - .03, z + .03); s.box('st_dark', -.2, -.14, 0, .4, z - .03, z + .03)
    @part('st_house')                       # a waiting room, 2.1 x 9 m: brick, with windows and a door to either side; under a roof or by itself
    def _(s, near):
        w, l = 1.05, 4.5; s.box('st_brick', -w, w, 0, 2.95, -l, l, 'bt' + ('' if near else '')); s.box('st_pale', -w - .1, w + .1, 2.95, 3.12, -l - .1, l + .1)
        for x in (-1, 1):
            for z0, z1, y0 in ((-3.9, -2.3, .95), (-1.9, -.3, .95), (.15, 1.15, .02), (1.6, 3.9, .95)):
                a, b = sorted((x * (w + .004), x * (w + .03))); s.box('glass', *sorted((x * w, x * (w + .012))), y0, 2.35, z0, z1)
                if near:
                    for y in (y0 - .04, 2.35): s.box('st_pale', a, b + (.02 if x > 0 else 0), y, y + .06, z0 - .05, z1 + .05)
                    for z in (z0, (z0 + z1) / 2, z1): s.box('st_dark', a, b, y0, 2.35, z - .025, z + .025)
        for z in (-l, l): q = np.sign(z); s.box('st_dark', -.55, .55, .9, 2.3, *sorted((z, z + q * .02)))
    @part('st_steps')                       # [stretch y: how high] the steps at its end, down towards +z: 7 steps, one metre high, 2.1 m long, 1.5 m wide; with handrails
    def _(s, near):
        n = 7 if near else 3
        for i in range(n): s.box('st_conc', -.75, .75, -1.15, -(i + 1) / n + 1e-3, i * 2.1 / n, (i + 1) * 2.1 / n, 'b')
        for x in (-.74, .74):
            s.beam('st_grey', (x, .95, 0), (x, -.05 + .0, 2.1), .025)
            for z, y in ((.05, 0), (2.05, -1)): s.box('st_grey', x - .025, x + .025, y, y + .97, z - .025, z + .025)
    @part('st_gate')                        # [stretch x: one metre] a railing across its end
    def _(s, near):
        for y in (.3, .68, 1.06): s.box('st_grey', -.5, .5, y - .025, y + .025, -.1, -.05)
        for x in (-.47, .47): s.box('st_grey', x - .03, x + .03, 0, 1.08, -.11, -.04)
    @part('st_hall')                        # [stretch x: one metre] the AirTrain's: a hall over its tracks and platform, x = 0 its middle: glass walls, a vault of pale metal. y: from the platform's top
    def _(s, near):
        L = PIECE / 2 + .06; n = 10 if near else 4; a = [(-.5 * math.cos(math.pi * i / n), 3.7 + 2.1 * math.sin(math.pi * i / n)) for i in range(n + 1)]
        for (x0, y0), (x1, y1) in zip(a, a[1:]): s.quad('st_pale', (x0, y0, L), (x1, y1, L), (x1, y1, -L), (x0, y0, -L)); s.quad('st_white', (x0, y0 - .14, -L), (x1, y1 - .14, -L), (x1, y1 - .14, L), (x0, y0 - .14, L))
        for x in (-1, 1):
            b = lambda i, o: sorted((x * i, x * o)); s.box('air_conc', *b(.485, .505), -3., .1, -L, L); s.box('glass', *b(.49, .496), .1, 3.5, -L, L, 'tb'); s.box('st_pale', *b(.483, .512), 3.45, 3.8, -L, L)
            if near: [s.box('st_grey', *b(.486, .502), .1, 3.5, z - .05, z + .05, 'tb') for z in np.arange(-L + .75, L, 1.5)]; s.box('st_grey', *b(.486, .502), 1.75, 1.85, -L, L)
        if near: [s.beam('st_grey', (a[i][0] * .98, a[i][1] - .2, z), (a[i + 2][0] * .98, a[i + 2][1] - .2, z), .07) for i in range(0, n - 1, 2) for z in (-1.5, 1.5)]
        for x in (-.16, .16): s.box('lampglass', x - .006, x + .006, 4.9, 4.95, -2.2, 2.2, 't')
    @part('st_hall_end')                    # [stretch x] and the glass over the trains' way in
    def _(s, near):
        n = 8 if near else 4; a = [(-.5 * math.cos(math.pi * i / n), 3.7 + 2.1 * math.sin(math.pi * i / n)) for i in range(n + 1)]
        for (x0, y0), (x1, y1) in zip(a, a[1:]): s.quad('glass', (x0, 3.7, .03), (x1, 3.7, .03), (x1, y1, .03), (x0, y0, .03)); s.quad('glass', (x1, 3.7, -.03), (x0, 3.7, -.03), (x0, y0, -.03), (x1, y1, -.03)); s.box('st_grey', x1 - .003, x1 + .003, 3.7, y1, -.06, .06)
        s.box('st_pale', -.51, .51, 3.5, 3.85, -.1, .1)
    @part('st_bin')
    def _(s, near): s.round('st_dark', 0, 0, [(.24, 0), (.27, .85), (.2, .95), (0, .97)], 10 if near else 5)
    for c in ('blue', 'black'):
        @part('panel_st_' + c)
        def _(s, near, c='sign_' + c): s.box(c, -.5, .5, -.5, .5, -.03, .03)
    return P


def plain(n):
    """a name in the letters the signs have"""
    n = n.split(' (')[0].replace('\u2013', '-').replace('\u2014', '-').replace('\u2019', "'"); return ''.join(c for c in unicodedata.normalize('NFD', n) if 32 <= ord(c) < 127 and c not in '"\\')


def line(t):
    o = ' '.join(t.get(k, '') for k in ('operator', 'network', 'name', 'owner'))
    return 'air' if 'AirTrain' in o and 'Newark' not in o else 'lirr' if 'Long Island Rail' in o or 'LIRR' in o else 'mnr' if 'Metro-North' in o else 'sir' if 'Staten' in o else 'path' if 'Trans-Hudson' in o or 'PATH' in o else 'tram' if 'Light Rail' in o else 'njt' if 'New Jersey Transit' in o or 'NJ Transit' in o else 'sub' if 'New York City Transit' in o or 'Subway' in o else None


def here_(p): return [int(p[0]), int(p[2])]


def main():
    P, names = railways.placed(SQ, lambda k: 'track' if k == 'track' or k in ('panel', 'panelc', 'panel4', 'panelc4', 'air_track') else 'have' if k == 'platform_edge' else 'post' if k.startswith(('canopy_post',)) else None)
    T = P['track']; T[:, 4] *= [19.8 if names[int(k)][-1] == '4' else 5. if names[int(k)] == 'air_track' else 4.95 for k in T[:, 6]]; C = railways.tracks(T[:, :6]); W = railset.ways(M); have = cKDTree(P['have'][:, [0, 2]])
    U = [np.arange(0, c.len, 3.) for c in C]; Q = [c.at(u) for c, u in zip(C, U)]; D = [c.way(u) for c, u in zip(C, U)]; of = np.concatenate([np.full(len(u), k) for k, u in enumerate(U)]); at = np.concatenate([np.arange(len(u)) for u in U]); q, d = np.concatenate(Q), np.concatenate(D); tree = cKDTree(q[:, [0, 2]])
    ka = cKDTree(T[[names[int(k)] == 'air_track' for k in T[:, 6]]][:, [0, 2]]) if 'air_track' in names else None; AIR = np.array([ka is not None and float(np.median(ka.query(v[:, [0, 2]])[0])) < 3 for v in Q])
    E = json.load(open(railset.OSM))['elements']; nodes = [(e['tags'].get('name'), *railways.local(M, e['lat'], e['lon']), e['tags']) for e in E if e['type'] == 'node' and e['tags'].get('railway') in ('station', 'halt') and e['tags'].get('name')]; kn = cKDTree([n[1:3] for n in nodes])
    R, why = [], collections.Counter()
    short = {}
    for e in E:
        t = e.get('tags') or {}
        if e['type'] != 'way' or t.get('railway') != 'platform': continue
        g = np.array([railways.local(M, v['lat'], v['lon']) for v in e['geometry']]); closed = len(g) > 3 and np.allclose(g[0], g[-1]); G = shapely.Polygon(g).buffer(0) if closed else shapely.LineString(g).buffer(1.9, cap_style='flat')
        if G.is_empty: continue
        c = G.centroid; shapely.prepare(G)
        if have.query([c.x, c.y])[0] < 25 or have.query(g)[0].min() < 6: why['there already']  += 1; continue
        i = np.unique(np.concatenate([tree.query_ball_point(v, 14) for v in shapely.get_coordinates(shapely.segmentize(G.exterior if G.geom_type == 'Polygon' else G.geoms[0].exterior, 6))]).astype(int)); near = shapely.distance(shapely.points(q[i][:, [0, 2]]), G) if len(i) else np.array([]); i = i[near < 4.2] if len(i) else i
        if not len(i): why['no track beside it'] += 1; continue
        nm = kn.query([c.x, c.y]); who = 'air' if collections.Counter(AIR[of[i]].tolist()).most_common(1)[0][0] else line(t) or line(W.near(c.x, c.y)) or line(nodes[nm[1]][3]); name = t.get('name') if line(t) == 'sub' and t.get('name') else nodes[nm[1]][0] if nm[0] < 320 else None
        if not who: why['whose?'] += 1; continue
        half, high = LIKE[who][:2]; high = high if who not in ('njt',) else 1.22 if float((t.get('height') or '0').rstrip("m' ") or 0) > .8 else high; edge = half + .09; seen = []
        passes = [(k, v) for k in set(of[i].tolist()) for m in [np.sort(at[i][of[i] == k])] for v in np.split(m, np.flatnonzero(np.diff(m) > 12) + 1)]
        for k, v in sorted(passes, key=lambda p: -len(p[1])):      # (the same track may come by twice, there and back)
            a, b = v.min(), v.max(); I = np.arange(max(a - 2, 0), min(b + 3, len(U[k])))
            for s in (-1, 1):
                n = np.column_stack([D[k][I][:, 1], -D[k][I][:, 0]]) * s; p = Q[k][I][:, [0, 2]]; x = shapely.linestrings(np.stack([p, p + n * 16], 1)); cut = shapely.intersection(x, G); ok = ~shapely.is_empty(cut); lo, hi = np.full(len(I), 99.), np.zeros(len(I)); pt = shapely.points(p); lo[ok] = shapely.distance(pt[ok], cut[ok]); hi[ok] = [float(np.hypot(*(shapely.get_coordinates(v) - w).T).max()) for v, w in zip(cut[ok], p[ok])]; ok &= lo < 4.6
                if ok.sum() < 5: continue
                # the next track on that side, at its height
                gap = np.full(len(I), 99.); twin = np.full(len(I), -1)
                for e_, (w, m) in enumerate(zip(p, n)):
                    l = np.array(tree.query_ball_point(w, 17)); v = q[l][:, [0, 2]] - w; off, along = v @ m, v @ np.array([m[1], -m[0]]); l, off = l[(off > 2.4) & (abs(along) < 2) & (abs(q[l, 1] - Q[k][I[e_], 1]) < 1.5)], off[(off > 2.4) & (abs(along) < 2) & (abs(q[l, 1] - Q[k][I[e_], 1]) < 1.5)]
                    if len(l): j = off.argmin(); gap[e_], twin[e_] = off[j], of[l[j]]
                r = np.flatnonzero(ok); r0, r1 = r[0], r[-1] + 1; lo, hi, gap, twin = lo[r0:r1], hi[r0:r1], gap[r0:r1], twin[r0:r1]; J = I[r0:r1]; w = np.where(hi > 0, hi, np.median(hi[hi > 0]))
                isl = np.median(gap) < 90 and np.median(w) > np.median(gap) - edge - 1.6; wide = gap - 2 * edge if isl else np.minimum(w - edge, gap - 1.9 - edge); wide = np.where(wide > 40, np.median(wide), wide); wide = median_filter(wide, 9, mode='nearest')
                if not np.isfinite(wide).all(): print('   no width:', e['id'], who, name, len(J)); continue
                if np.median(wide) < 1.05: short.setdefault(e['id'], []).append((who, name, here_(Q[k][J[len(J) // 2]]), 'island' if isl else 'side', round(float(np.median(wide)), 2), round(float(np.median(gap)), 1), round(float(np.median(lo)), 1), round(float(np.median(w)), 1), len(J) * 3)); continue
                other = int(np.median(twin[twin >= 0])) if isl and (twin >= 0).any() else -1
                m2 = J[len(J) // 2]; here = Q[k][m2][[0, 2]]
                if isl and any(z[0] == other and np.hypot(*(z[2] - here)) < 60 and not (z[0] == k and np.hypot(*(z[2] - here)) < 2.5) for z in seen): continue
                seen.append((k, s, here)); R.append(dict(k=k, s=s, J=J, wide=np.clip(wide, 1.05, 11.), island=bool(isl), who=who, name=name, high=high, edge=edge, id=e['id'], under=t.get('tunnel', 'no') != 'no')); why['island' if isl else 'side'] += 1
    # (one platform from two outlines: the longer of them)
    R.sort(key=lambda r: -len(r['J'])); K = set(); out = []
    for r in R:
        m = {(r['k'], r['s'], int(j)) for j in r['J']}
        if len(m & K) > .2 * len(m): why['twice'] += 1; continue
        K |= m; out.append(r)
    R = out; built = {r['id'] for r in R}; short = {k: v for k, v in short.items() if k not in built}; print(len(short), 'platforms not built at all, no room:'); [print('  ', k, *v) for k, v in short.items()]; print(dict(why)); print(collections.Counter(r['who'] for r in R)); print(f"{len(R)} platforms, {sum(len(r['J']) for r in R) * 3 / 1000:.1f} km; width 10/50/90%:", np.percentile([np.median(r['wide']) for r in R], [10, 50, 90]).round(1))
    if '--look' in sys.argv: json.dump([dict(who=r['who'], name=r['name'], island=r['island'], m=len(r['J']) * 3, wide=round(float(np.median(r['wide'])), 1), at=[round(float(v), 1) for v in Q[r['k']][r['J'][len(r['J']) // 2]]]) for r in R], open(railset.TMP / 'stations.json', 'w')); print(railset.TMP / 'stations.json'); return
    # ---- the ground beside each: behind it, and past its two ends
    ask = []
    for r in R:
        L = C[r['k']]; u = U[r['k']][r['J']]; r['L'] = L; n = max(int(round((u[-1] - u[0]) / PIECE)), 1); r['u'] = np.linspace(u[0], u[-1], n + 1); r['w'] = np.interp((r['u'][1:] + r['u'][:-1]) / 2, u, r['wide'])
        r['pos'] = lambda v, x, y=0., r=r: railset.beside(r['L'], r['s'], v, x + r['edge'], y + RAIL + r['high']); mid = (r['u'][1:] + r['u'][:-1]) / 2; ask += [r['pos'](mid, r['w'] + (.4 if not r['island'] else -.5 * r['w'])), r['pos'](np.array([u[0] - 2.6, u[-1] + 2.6]), np.median(r['w']) / 2)]
    H = railset.heights(SQ, np.concatenate(ask)[:, [0, 2]]); o = 0
    for r in R: n = len(r['w']); r['g'] = H[o:o + n]; r['ge'] = H[o + n:o + n + 2]; o += n + 2
    A = Places(); stat = collections.Counter(); B = railset.houses()
    def FREE(r, v, x, dr):                  # room for a stair down: no house, no track, on the ground beside it
        p = railset.beside(r['L'], r['s'], v + (1 if r['s'] > 0 else -1) * np.linspace(-1.5, dr * 1.65 + 1.5, 9), x + r['edge'], 0.); return tree.query(p[:, [0, 2]])[0].min() > 2.6 and not shapely.intersects(shapely.LineString(p[:, [0, 2]]).buffer(1.3), B.geometries[B.query(shapely.LineString(p[:, [0, 2]]).buffer(1.3))]).any()
    # where along each a stair would have nothing over it all the way: a bridge, mostly
    def flight(r, i):
        """a stair by piece i of a platform: its steps (x, y, z, the way down, how high each), and the way on for its slab; down behind it, or up from it to the street beside a cut. None: neither"""
        u, w, s = r['u'], r['w'], r['s']; v = (u[i] + u[i + 1]) / 2; g = r['g'][i]; W_ = float(np.median(w))
        if not np.isfinite(g) or r['island']: return None
        dr = float(r['pos'](np.array([v]), 0.)[0, 1]) - g; ahead = railset.turn(r['L'], s, v); z = np.array([math.sin(ahead), 0, math.cos(ahead)])
        if dr > 2.4 and W_ > 2.: x, a = w[i] + 1., 0.
        elif -11 < dr < -1.3 and W_ > 2.6: x, a = w[i] - 1.05, -dr
        else: return None
        m = max(round(abs(dr) / .9), 1); p = r['pos'](np.array([v]), x)[0] + UP * a; return [(p + z * (j * 1.45) - UP * (abs(dr) * j / m), ahead, abs(dr) / m / .9) for j in range(m)], dr
    ask = []; r_ = []
    for r in R:
        r['fl'] = {}; n = len(r['w'])
        for i in range(n):
            e = flight(r, i)
            if e: r['fl'][i] = e; ask += [(p[0], p[2], p[1] + .5) for p, *_ in e[0]]; r_.append((r, i, len(e[0]), [p[1] for p, *_ in e[0]]))
    top_ = railset.over(SQ, np.array(ask))[0]; o = 0
    for r, i, m, y_ in r_: r.setdefault('clear', {})[i] = bool((top_[o:o + m] >= np.array(y_) + 2.5).all()); o += m
    for r in R:
        u, w, pos, s = r['u'], r['w'], r['pos'], r['s']; col, pan = LIKE[r['who']][2:]; n = len(w); half = PIECE
        def piece(name, i, x, y=0., sx=1., sy=1., flip=False):
            a, b = pos(u[i:i + 2], np.array([x, x]) if np.isscalar(x) else x, y); A.row(name, a, b, PIECE, s * (-1 if flip else 1), sx, sy)
        def one(name, v, x, y=0., turn=0., sx=1., sy=1., face=None): A.put(name, pos(np.array([v]), x, y)[0], railset.turn(r['L'], s, v) + turn, sx, sy, face=face)
        W_ = float(np.median(w)); long = u[-1] - u[0]; mid = (u[0] + u[-1]) / 2; low = r['high'] < .6
        for i in range(n):
            piece('st_edge', i, 0.); m = w[i] - (1.32 if r['island'] else .66)
            if r['island']: piece('st_edge', i, w[i], flip=True)
            piece('st_slab', i, .66, sx=max(m, .05)); top = float(pos(np.array([(u[i] + u[i + 1]) / 2]), 0.)[0, 1]); drop = top - .3 - (r['g'][i] if np.isfinite(r['g'][i]) else top - 1.4); drop = float(np.clip(max(drop, r['high'] + RAIL - .3 - .1), .25, 9.))
            r.setdefault('drop', []).append(drop)
            if drop > 2.6:                  # (high up: girders along it, a pair of columns every 12 m)
                piece('st_girder', i, w[i] - .45, -.3); piece('st_girder', i, .5, -.3, flip=True)
                if i % 2: v = (u[i] + u[i + 1]) / 2; one('st_cap', v, .5, -1.38, sx=max(w[i] - 1., .4)); [one('st_column', v, x, -2.2, sy=drop - 1.75) for x in ((.95, w[i] - .95) if w[i] > 3.4 else (w[i] / 2,))]
            elif drop > .5: piece('st_legs', i, .5, -.3, sx=max(w[i] - 1., .4), sy=drop + .15)
        # the way to the street, a third of the way from each end: down a covered stair behind it, or through the platform; or up to the street beside a cut
        skip = set(); wells = []; yt = lambda v: float(pos(np.array([v]), 0.)[0, 1])
        for f in (.3, .7) if long > 75 else (.35,):
            i = int(n * f); taken = r.setdefault('taken', []); half_ = range(0, n) if long <= 75 else range(0, n // 2) if f < .5 else range(n // 2, n)
            j = next((j for j in sorted(half_, key=lambda j: abs(j - i)) if r.get('clear', {}).get(j) and all(abs(j - q) * PIECE > 16 for q in taken) and (r['fl'][j][1] < 0 or FREE(r, (u[j] + u[j + 1]) / 2, w[j] + 1.1, r['fl'][j][1]))), None)
            if j is not None:
                stat['stairs further along'] += j != i; i = j; taken.append(i); v = (u[i] + u[i + 1]) / 2; S, dr = r['fl'][i]; [A.put('stair', p, t, 1., h) for p, t, h in S]; out_ = v + (-.85 if s > 0 else .85)
                if dr > 0: skip.add(i - (1 if s > 0 else 0)); skip.add(i); one('st_bridge', out_, w[i] + .95, sx=1.9); stat['stairs down'] += 1
                else: one('st_bridge', out_, w[i] + .1, y=-dr, sx=2.6); wells.append(v + (1 if s > 0 else -1) * len(S) * .72); stat['stairs up'] += 1
                continue
            v = (u[i] + u[i + 1]) / 2; g = r['g'][i]; dr = yt(v) - g if np.isfinite(g) else 0.
            if dr > 2.4 and W_ > 3.5: one('st_well', v, w[i] / 2 if r['island'] else w[i] - 1.15); wells.append(v); stat['stairs inside'] += 1
            elif r['fl'].get(i): stat['no room for a stair'] += 1; print('   no room for a stair:', r['name'], here_(pos(np.array([v]), 0.)[0]), round(dr, 1), 'under a bridge' if not any(r['clear'].values()) else 'a house or a track beside it')
        for i in range(n):
            if not r['island'] and not low and i not in skip: piece('st_rail', i, w[i])
        # roofs over its middle, posts under them, and the waiting room; lamps along the rest
        air = r['who'] == 'air'; roof = 0. if air else min(long * .55, 110.) if r['who'] in ('lirr', 'mnr', 'sub', 'sir', 'path') else min(long * .35, 40.) if not low or r['who'] == 'njt' else min(long * .5, 24.); nr = int(roof // PIECE) if W_ > 2.2 else 0; i0 = (n - nr) // 2; rows = (.5,) if W_ < 6.2 else (.27, .73)
        for i in range(i0, i0 + nr):
            v = (u[i] + u[i + 1]) / 2; over = w[i] - .5 if not r['island'] else w[i] - .9; cx = w[i] / 2 + (.1 if not r['island'] else 0); piece('st_roof', i, cx, sx=over); one('st_beam_' + col, v, cx, sx=over - .1)
            for f in rows: one('st_post_' + col, v, w[i] * f if r['island'] or W_ > 6.2 else w[i] - .75)
        if air:
            a, b = -r['edge'] - 2.6, W_ + (r['edge'] + 2.6 if r['island'] else .5)
            for i in range(n): piece('st_hall', i, (a + b) / 2, sx=b - a)
            for v in (u[0], u[-1]): one('st_hall_end', v, (a + b) / 2, sx=b - a)
        room = W_ > 4.1 and nr > 3 and not low and r['who'] != 'sub'
        if room and not any(abs(v - mid) < 11 for v in wells): one('st_house', mid if nr % 2 else (u[n // 2]), W_ / 2 if r['island'] else W_ - 1.35)
        for i in range(n):
            if i0 - 1 < i < i0 + nr: 
                v = u[i]
                if i % 2 == 0 and abs(v - mid) > 7 and not any(abs(v - q) < 6.5 for q in wells): one('st_bench', v, w[i] / 2 - .1 if r['island'] else w[i] - .55, turn=0)
                continue
            if i % 3 == 1 and not air: one('st_lamp', (u[i] + u[i + 1]) / 2, w[i] / 2 if r['island'] else w[i] - .28, turn=0)
        one('st_bin', mid + 9.1, W_ / 2 if r['island'] else W_ - .5)
        # the name, under the roof and along the rest: to the tracks
        if r['name']:
            N = plain(r['name']); wd = int(np.clip(len(N) * 15, 120, 260)); f = [wd, 46, 5 if pan == 'blue' else 3] + ([('r', 0, 17, 1.6, wd - 12, -1, 0)] if pan == 'black' else []) + [('t', 0, -2 if pan == 'black' else 0, 20, wd - 24, N, 0)]
            for i in range(1, n, 4):
                v = (u[i] + u[i + 1]) / 2 + (1.6 if i0 <= i < i0 + nr else 0); x = w[i] / 2 if r['island'] else w[i] - .2; y = 2.55 if i0 <= i < i0 + nr else 1.55
                if r['island'] or i0 <= i < i0 + nr: one('panel_st_' + pan, v, x + .035, y, math.pi / 2, wd / 100, .46, f)
                one('panel_st_' + pan, v, x - .035, y, -math.pi / 2, wd / 100, .46, f)
        # its two ends: steps down where the ground is near, else a railing
        for e, v, g in ((0, u[0], r['ge'][0]), (1, u[-1], r['ge'][1])):
            top = float(pos(np.array([v]), 0.)[0, 1]); dr = top - g if np.isfinite(g) else 99; away = railset.turn(r['L'], s, v) + (0 if (e == 1) == (s * 1 > 0) else math.pi); x = w[0 if e == 0 else -1]
            if .2 < dr < 2.4 and x > 2.: A.put('st_steps', pos(np.array([v]), x / 2)[0], away, 1., dr); stat['steps'] += 1; rest = (x - 1.5) / 2; [A.put('st_gate', pos(np.array([v]), c_)[0], away, rest - .05, 1.) for c_ in (rest / 2, x - rest / 2) if rest > .4]
            else: A.put('st_gate', pos(np.array([v]), x / 2)[0], away, x - .2, 1.); stat['railing'] += 1
    # what stands on a platform but has no room under a bridge over it goes (all its heights are from the platform)
    TALL = dict(st_roof=3.6, st_post_blue=3.6, st_post_grey=3.6, st_post_green=3.6, st_beam_blue=3.6, st_beam_grey=3.6, st_beam_green=3.6, st_lamp=4.7, st_house=3.3); I = [i for i, v in enumerate(A.a) if v[0] in TALL]; H = np.array([[x + math.cos(t) * e * sx + math.sin(t) * f, z - math.sin(t) * e * sx + math.cos(t) * f, y + .5] for i in I for _, x, y, z, t, sx, *_ in [A.a[i]] for e, f in ((0, 0), (-.5, -2), (.5, -2), (-.5, 2), (.5, 2))])
    low = railset.over(SQ, H)[0].reshape(-1, 5).min(1); gone = {i for i, r in zip(I, low) if r < A.a[i][2] + TALL[A.a[i][0]]}
    print('no room under a bridge:', dict(collections.Counter(A.a[i][0] for i in gone))); A.a = [v for i, v in enumerate(A.a) if i not in gone]
    print(dict(stat)); railset.into(SQ, 'stations', parts(), A)


if __name__ == '__main__': main()
