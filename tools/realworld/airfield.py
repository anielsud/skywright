#!/usr/bin/env python3
"""A real airport's plan from OpenStreetMap, for the places that have their own (kern/airportPlan.h Real): New York's LaGuardia and JFK.

  ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python tools/realworld/airfield.py lga      (or jfk; any Python with shapely 2.1; --off FILE: what `parts off` takes out of the squares for it)

Reads   ~/.cache/skywright-real/nyc/airfield/{lga.json (Overpass, geometry in full), level.json (the ground's outline as the squares have it), bld.json (NYC Open Data footprints in it)}; JFK's last two in jfk/, by level.py and bld.py there
Writes  kern/airfields.h                  what the ground, the trees and the city need before any model is in: the outline, the pavement (this airport's part of it; the others' stay)
        tools/models/airfields/lga.json   the rest, for tools/models/airfield.mjs: pavement, lines, lamps, stands, bridges, the fence, the buildings' outlines
Metres, x and z in the game's frame of the place. Run tools/models/bake.mjs places after it."""
import json, math, os, re, sys
import shapely, shapely.affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, nearest_points, polygonize, unary_union

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
SRC = open(os.path.join(HERE, 'bake.py')).read(); R = eval(re.search(r'^R_EARTH\s*=\s*([^#\n]+)', SRC, re.M).group(1))
# lat0, lon0, north: tools/realworld/bake.py's of the place. at: what its numbers in kern/airfields.h are from. strips: middle, length, width, the way of its first name (0: towards -z; -90: towards +x; 90: towards -x), its two names. wide: half a taxiway, half a taxilane
PLACES = {'lga': dict(place='nyc', lat0=40.77730, lon0=-73.87740, north=32, y=4.0, at=(0, 0), wide=(11.5, 13), level='level.json', bld='bld.json',
    strips=[(0, 0, 2134, 45.72, 0, '4', '22'), (690.5, -417, 2135, 46, -90, '13', '31')]),
  'jfk': dict(place='nyc', lat0=40.77730, lon0=-73.87740, north=32, y=4.0, at=(14000, 8700), wide=(15, 17), level='jfk/level.json', bld='jfk/bld.json',
    strips=[(14135.1, 9408.1, 4409, 61, 91.094, '31L', '13R'), (14786.7, 7353.1, 3039.5, 61, -88.912, '13L', '31R'), (15661, 8705, 3680, 61, 1.378, '4L', '22R'), (16562, 8264.6, 2559.3, 61, 1.381, '4R', '22L')],
    # by OpenStreetMap's number what is built as itself: its name here, how high where the map doesn't say; left: outlines that say the same twice
    names={284907685: ('Terminal 1', 0), 1359238780: ('New Terminal One', 27), 22764807: ('Terminal 4', 0), 284907689: ('Terminal 5', 0), 1556624971: ('Terminal 6', 19), 284907691: ('Terminal 8', 0), 284907690: ('Terminal 8 Concourse C', 0), 284907419: ('TWA', 0), 736809349: ('Hotel', 22), 736827874: ('Hotel', 22)}, left=(9077350, 9077394),
    more=[('Terminal 7', 21166)],
    # concrete the map doesn't have yet (round New Terminal One, off the photo from the air); track: a stray end of railway that would come up on the field
    fill=[(14215, 8840), (14252, 8825), (14553, 8825), (14553, 8692), (14600, 8695), (14740, 8790), (14905, 9045), (14840, 9120), (14235, 9065)], track=(13540, 8640, 14520, 8890), tower=(14804.4, 8422.2, 98.4))}

BANDS = 64; ID = sys.argv[1] if len(sys.argv) > 1 else 'lga'; P = PLACES[ID]; TH = math.radians(P['north'])
D = os.path.expanduser(f"~/.cache/skywright-real/{P['place']}/airfield/"); EL = json.load(open(D + ID + '.json'))['elements']


def loc(la, lo):
    e = math.radians(lo - P['lon0']) * R * math.cos(math.radians(P['lat0'])); n = math.radians(la - P['lat0']) * R
    return e * math.cos(TH) - n * math.sin(TH), -(e * math.sin(TH) + n * math.cos(TH))


line = lambda e: [loc(g['lat'], g['lon']) for g in e['geometry']]
W = lambda k, *v: [e for e in EL if e.get('tags', {}).get(k) in v and e['id'] not in P.get('left', ())]; SHAPED = lambda L: [e for e in L if e['type'] != 'node']
geoms = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if not q.is_empty]
r1 = lambda v, k=2: round(v, k) + 0.0


def area(e):
    if e['type'] != 'relation': return Polygon(line(e)).buffer(0) if len(e['geometry']) > 3 else Polygon()
    side = lambda inner: [LineString(line(m)) for m in e['members'] if (m.get('role') == 'inner') == inner and 'geometry' in m]
    fill = lambda L: unary_union(list(polygonize(unary_union(L)))) if L else Polygon()
    return fill(side(False)).difference(fill(side(True)))


def triangles(g, col, out):
    """a flat shape's triangles, onto out: [x, z, x, z, x, z ...] by colour"""
    n = 0
    for t in shapely.constrained_delaunay_triangles(g).geoms:
        q = list(t.exterior.coords)[:3]
        if t.area < 0.02: continue
        a, b, c = q
        if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0: q = [a, c, b]  # (the top side up: clockwise in x, z)
        out[col] += [r1(v) for p in q for v in p]; n += 1
    return n


def main():
    taxi = [(LineString(line(e)), e['tags'].get('ref', '')) for e in W('aeroway', 'taxiway')]; lane = [LineString(line(e)) for e in W('aeroway', 'taxilane')]
    along = lambda s: (-math.sin(math.radians(s[4])), -math.cos(math.radians(s[4])))
    def strip(s, w=0, l=0):  # a runway's rectangle, w wider each side and l longer at each end
        a, b = (s[3] / 2 + w, s[2] / 2 + l) if s[4] == 0 or s[4] % 90 else (s[2] / 2 + l, s[3] / 2 + w); q = box(s[0] - a, s[1] - b, s[0] + a, s[1] + b); return shapely.affinity.rotate(q, -s[4], origin=(s[0], s[1])) if s[4] % 90 else q
    LEVEL = json.load(open(D + P['level'])); S = P['strips']; runs = unary_union([strip(s) for s in S]); rings = LEVEL.get('rings') or [LEVEL['ring']]; outline = unary_union([Polygon(r) for r in rings])
    apron = unary_union([area(e) for e in W('aeroway', 'apron')] + ([Polygon(P['fill'])] if 'fill' in P else []))
    bld = [area(e) for e in SHAPED(W('aeroway', 'terminal', 'hangar') + W('building', 'parking')) if e.get('tags', {}).get('building') != 'bridge']; built = unary_union(bld)
    t = unary_union([l.buffer(P['wide'][0], 8) for l, _ in taxi] + [l.buffer(P['wide'][1]) for l in lane])
    full = unary_union([t, apron, runs]).buffer(14, 8).buffer(-14, 8).buffer(-4).buffer(4)
    over = unary_union([strip(s, 0, 60) for s in S]).intersection(outline)
    # where it goes over a road that dips under it: a bridge, its deck's outline
    low = [Point(p).buffer(9) for p, h in zip(LEVEL['st'], LEVEL['sth']) if h < 1]; dips = unary_union(low) if low and len(rings) > 1 else Polygon()
    spans = [q for q in geoms(full.difference(outline.buffer(0.3)).buffer(-1).buffer(1.4)) if q.area > 60 and q.intersects(dips)]; carried = unary_union(spans + [outline])
    pave = unary_union([full, unary_union([strip(s, 7.5, 0) for s in S])]).intersection(carried)
    if len(rings) > 1: pave = pave.difference(unary_union([Point(p).buffer(18) for p, h in zip(LEVEL['st'], LEVEL['sth']) if h > P['y'] + 0.5]).difference(unary_union(spans).buffer(10)))  # (not on the bank up to a street that lies higher)

    # the pavement by what it is made of: concrete stands by the terminals, asphalt else; the runways are drawn by themselves on top
    T = dict(asphalt=[], concrete=[], shoulder=[], blast=[]); edge = unary_union([strip(s, 7.5, 0) for s in S]).difference(runs)
    conc = apron.buffer(8, 4).buffer(-8, 4).intersection(pave).difference(unary_union([strip(s, 7.5, 0) for s in S]))
    asph = pave.difference(conc).difference(runs.buffer(-1)); n = 0
    for k, g in (('asphalt', asph.difference(edge)), ('concrete', conc), ('shoulder', edge.intersection(pave)), ('blast', over.difference(runs).difference(full))):
        for q in geoms(g.simplify(0.25)):
            if q.geom_type == 'Polygon' and q.area > 4: n += triangles(q, k, T)

    # lines on it, each a run of points: taxi centrelines (joined where they meet end to end), lead-in lines to the stands, hold lines across
    clear = runs.buffer(-9)
    merged = geoms(linemerge(unary_union([l for l, _ in taxi] + lane).difference(clear)))
    lines = [[[r1(x), r1(z)] for x, z in shapely.segmentize(l.simplify(0.15), 60).coords] for l in merged if l.geom_type == 'LineString' and l.length > 6 and l.intersection(pave).length > l.length * 0.7]
    stands = []
    for e in W('aeroway', 'parking_position'):
        if e['type'] == 'node': continue
        c = line(e); l = LineString(c)
        if l.length < 8 or not pave.buffer(3).contains(Point(c[len(c) // 2])): continue
        if Point(c[0]).distance(built) < Point(c[-1]).distance(built): c = c[::-1]
        k = LineString(c); a, b = k.interpolate(max(0, k.length - 12)), k.interpolate(k.length)
        stands.append(dict(line=[[r1(x), r1(z)] for x, z in k.simplify(0.15).coords], at=[r1(b.x), r1(b.y)], yaw=r1(math.atan2(-(b.x - a.x), -(b.y - a.y)), 4), ref=e['tags'].get('ref', ''), gate=b.distance(built) < 60))
    # holds: where a taxiway meets a runway (the map's points on taxiways, those before a runway): the point, the way towards the runway, which one, the taxiway's letter, how wide it is there
    holds = []
    for e in W('aeroway', 'holding_position'):
        if e['tags'].get('holding_position:type') != 'runway': continue
        p = Point(loc(e['lat'], e['lon'])) if e['type'] == 'node' else LineString(line(e)).interpolate(0.5, normalized=True)
        l, ref = min(taxi, key=lambda q: q[0].distance(p)); k = min(range(len(S)), key=lambda q: strip(S[q]).distance(p)); d = strip(S[k]).distance(p)
        if l.distance(p) > 6 or not 5 < d < 160 or any(math.hypot(h['at'][0] - p.x, h['at'][1] - p.y) < 25 for h in holds): continue
        s = l.project(p); a, b = l.interpolate(max(0, s - 4)), l.interpolate(min(l.length, s + 4)); ux, uz = b.x - a.x, b.y - a.y; m = math.hypot(ux, uz)
        q = nearest_points(p, strip(S[k]))[1]
        if m < 1: continue
        if ux * (q.x - p.x) + uz * (q.y - p.y) < 0: ux, uz = -ux, -uz
        ux, uz = ux / m, uz / m; across = LineString([(p.x - uz * 45, p.y + ux * 45), (p.x + uz * 45, p.y - ux * 45)]).intersection(full); own = min(geoms(across), key=lambda g: g.distance(p)); c = list(own.coords)
        holds.append(dict(at=[r1(p.x), r1(p.y)], way=[r1(ux, 4), r1(uz, 4)], run=k, ref=ref or min((q for q in taxi if q[1]), key=lambda q: q[0].distance(p))[1], a=[r1(v) for v in c[0]], b=[r1(v) for v in c[-1]]))

    # lamps: blue along the taxiways' edges (every 30 m, every 12 where they bend), none by the aprons or on the runways' own edges; green down the taxiways' middles
    blue, green = [], []
    keep = unary_union([l.buffer(26) for l, _ in taxi]).difference(apron.buffer(12)).difference(unary_union([strip(s, 9, 8) for s in S])); lanes = unary_union(lane).buffer(22) if lane else Polygon()
    for q in geoms(full.buffer(1.2)):
        for ring in [q.exterior, *q.interiors]:
            for part in geoms(LineString(ring.coords).intersection(keep.difference(lanes))):
                if part.geom_type not in ('LineString',) or part.length < 8: continue
                s = 4.0
                while s < part.length - 3:
                    p = part.interpolate(s); blue.append([r1(p.x), r1(p.y)]); a, b = part.interpolate(max(0, s - 10)), part.interpolate(min(part.length, s + 10)); bend = 20 - math.hypot(a.x - b.x, a.y - b.y); s += 12 if bend > 0.5 and 10 < s < part.length - 10 else 30
    for l in merged:
        if l.geom_type != 'LineString' or min(q[0].distance(l.interpolate(0.5, normalized=True)) for q in taxi) > 1: continue
        for k in range(int(l.length / 15) + 1):
            p = l.interpolate(k * 15)
            if pave.contains(p): green.append([r1(p.x), r1(p.y)])

    # the fence: round what the planes use, off the water (the game leaves out what stands in it), broken by the buildings and the roads
    st = LEVEL['st']; ring = pave.union(over).buffer(28).buffer(30).buffer(-30); ring = Polygon(max(geoms(ring), key=lambda q: q.area).exterior).intersection(outline.buffer(-3)).union(pave.buffer(5)); ring = max(geoms(ring), key=lambda q: q.area)
    near_ = shapely.prepared.prep(outline.buffer(40)); streets = unary_union([Point(p).buffer(7) for p in st if near_.contains(Point(p))]); edge_ = LineString(ring.exterior.coords) if len(rings) == 1 else unary_union([LineString(q.exterior.coords) for q in geoms(outline.buffer(-3).simplify(0.5))]).difference(unary_union(spans).buffer(4)); fence = [[[r1(x), r1(z)] for x, z in f.simplify(0.4).coords] for f in geoms(edge_.difference(built.buffer(1)).difference(streets)) if f.length > 12]

    # what stands: outlines by name, how high; the bridges from the terminals out to the planes
    B, foot = [], json.load(open(D + P['bld'])); shaped = [(b, Polygon(b['ring'])) for b in foot if b['ring']]; NAMES = P.get('names', {}); ring_ = lambda c: [[r1(x), r1(z)] for x, z in list(c.coords)[:-1]]
    tall = lambda g: max(((q.intersection(g).area, b['h']) for b, q in shaped if q.intersects(g)), default=(0, 0))[1]  # (how high the city has it)
    for e in SHAPED(W('aeroway', 'terminal', 'hangar', 'tower') + W('building', 'parking') + [e for e in EL if e['id'] in NAMES and 'aeroway' not in e['tags']]):
        g = area(e); g = max(geoms(g), key=lambda q: q.area).simplify(0.3); t_ = e['tags']; name, high = NAMES.get(e['id'], (None, 0))
        if NAMES and (t_.get('building') == 'parking' or (not name and not g.intersects(outline))): continue  # (the city's own stay as they are, off the field)
        if not NAMES and (not outline.buffer(120).contains(g.centroid) or (t_.get('building') == 'parking' and not outline.buffer(200).contains(g.centroid))): continue
        g = shapely.geometry.polygon.orient(g, 1); kind = 'bridge' if t_.get('building') == 'bridge' else 'parking' if t_.get('building') == 'parking' else t_.get('aeroway', 'terminal')
        B.append(dict(name=name or t_.get('name') or t_.get('ref') or t_.get('aeroway'), kind=kind, h=float(t_.get('height', 0)) or high or (tall(g) if NAMES else 0), low=float(t_.get('min_height', 0)), levels=int(t_.get('building:levels', 0)), inside=bool(outline.contains(g.centroid)), ring=ring_(g.exterior), holes=[ring_(i) for i in g.interiors]))
    for name, a in P.get('more', ()):  # (what the map has no more or not yet, the city's outline)
        b, q = min(shaped, key=lambda v: abs(v[0]['area'] - a)); B.append(dict(name=name, kind='terminal', h=b['h'], low=0, levels=0, inside=True, ring=ring_(shapely.geometry.polygon.orient(q, 1).simplify(0.3).exterior), holes=[]))
    if not NAMES:
        for b, q in shaped:  # (the small ones only the city's footprints have)
            if b['area'] < 700 and b['area'] > 25 and not any(Polygon(o['ring']).distance(q) < 1 for o in B): B.append(dict(name='', kind='shed', h=b['h'], low=0, levels=0, inside=True, ring=ring_(shapely.geometry.polygon.orient(q, 1).simplify(0.2).exterior), holes=[]))
    jets = []
    for e in W('aeroway', 'jet_bridge'):
        c = line(e)
        if Point(c[0]).distance(built) > Point(c[-1]).distance(built): c = c[::-1]
        if LineString(c).length > 6: jets.append([[r1(x), r1(z)] for x, z in LineString(c).simplify(0.4).coords])
    gates = [dict(ref=e['tags'].get('ref', ''), at=[r1(v) for v in loc(e['lat'], e['lon'])]) for e in W('aeroway', 'gate')]
    pad = [area(e) for e in W('aeroway', 'helipad')]
    out = dict(id=ID, place=P['place'], y=P['y'], strips=[dict(zip(('x', 'z', 'len', 'width', 'turn', 'name', 'back'), s)) for s in S], tris=T, lines=lines, stands=stands, holds=holds, blue=blue, green=green, fence=fence, buildings=B, jets=jets, gates=gates, pads=[[r1(q.centroid.x), r1(q.centroid.y)] for q in pad])
    if spans: out['spans'] = [ring_(shapely.geometry.polygon.orient(q, 1).simplify(0.2).exterior) for q in spans]
    if 'tower' in P: out['tower'] = P['tower']
    f = os.path.join(ROOT, 'tools/models/airfields', ID + '.json'); json.dump(out, open(f, 'w'), separators=(',', ':'))
    ox, oz = P['at']; flat = lambda L: [(p[0] - ox, p[1] - oz) for r in L for p in r]; starts = lambda L: [sum(len(r) for r in L[:k]) for k in range(len(L) + 1)]
    ol = outline.simplify(1.5); C = [[(round(x, 1), round(z, 1)) for x, z in q.exterior.coords[:-1]] for q in geoms(ol)]; x0, z0, x1, z1 = ol.bounds
    own = [ring_(shapely.geometry.polygon.orient(Polygon(b['ring']).buffer(4, join_style=2).simplify(3)).exterior) for b in B] if NAMES else []  # (the city's buildings that stand there are its own; without a list, all on the field are)
    # the pavement for the wheels: its edges by strips of z, so that a point meets only the few of its own
    q = pave.union(over).simplify(0.4); zs = math.floor(q.bounds[1] - oz); step = math.ceil((q.bounds[3] - oz - zs) / BANDS); at, E = [0], []
    segs = [(a[0] - ox, a[1] - oz, b[0] - ox, b[1] - oz) for g in geoms(q) for r in [g.exterior, *g.interiors] for a, b in zip(r.coords, r.coords[1:])]
    for k in range(BANDS):
        E += [s for s in segs if max(s[1], s[3]) >= zs + k * step and min(s[1], s[3]) <= zs + (k + 1) * step]; at.append(len(E))
    U = ID.upper(); row = lambda L: ', '.join('{' + ', '.join(str(round(v * 10)) for v in p) + '}' for p in L); nums = lambda L: ', '.join(map(str, L)); assert max(abs(v) for p in flat(C + own) + E for v in p) < 3276
    head = "// Written by tools/realworld/airfield.py: the real airports' outlines (from OpenStreetMap, © its contributors, ODbL), decimetres from their own middle (airportPlan.h Real at), as their ground is level in the squares, ring after ring (RINGS: where each starts); OWN: round the buildings that are theirs, the same way; and the edges of their pavement, x and z of both ends, by strips of z. Which is whose: airportPlan.h REAL.\n#pragma once\nnamespace plan {\n"
    mine = f"static constexpr i16 {U}_RING[{len(flat(C))}][2] = {{{row(flat(C))}}};\nstatic constexpr u16 {U}_RINGS[{len(C) + 1}] = {{{nums(starts(C))}}};\nstatic constexpr i16 {U}_OWN[{max(1, len(flat(own)))}][2] = {{{row(flat(own))}}};\nstatic constexpr u16 {U}_OWNS[{len(own) + 1}] = {{{nums(starts(own))}}};\nstatic constexpr double {U}_Z0 = {zs}, {U}_STEP = {step}; static constexpr u16 {U}_AT[{BANDS + 1}] = {{{nums(at)}}};\nstatic constexpr i16 {U}_EDGE[{len(E)}][4] = {{{row(E)}}};\n"
    path = os.path.join(ROOT, 'kern/airfields.h'); was = open(path).read(); kept = {u: re.findall(rf'^static constexpr .*\b{u}_.*\n', was, re.M) for u in (k.upper() for k in PLACES) if u != U}
    with open(path, 'w') as h: h.write(head + ''.join(mine if k.upper() == U else ''.join(kept[k.upper()]) for k in PLACES) + '}\n')
    if '--off' in sys.argv:  # what of the city's own placed parts is in the way (tools/bake/parts.cpp off): all on the pavement, posts in the buildings, the end of the railway
        rows = [('all', [r for g in geoms(q) for r in [g.exterior, *g.interiors]])] + [('posts', [Polygon(b['ring']).exterior]) for b in B] + ([('track', [box(*P['track']).exterior])] if 'track' in P else [])
        with open(sys.argv[sys.argv.index('--off') + 1], 'w') as h: h.write(''.join(f"{w} {len(R_)}\n" + ''.join(f"{len(r.coords) - 1} " + ' '.join(f'{x:.2f} {z:.2f}' for x, z in r.coords[:-1]) + '\n' for r in R_) for w, R_ in rows))
    C, own = flat(C), flat(own)
    print(f"{ID}: {n} triangles of pavement ({full.area / 1e4:.0f} ha), {len(lines)} lines, {len(stands)} stands ({sum(s['gate'] for s in stands)} at gates), {len(holds)} holds, {len(blue)} blue and {len(green)} green lamps, {len(fence)} pieces of fence, {len(B)} buildings, {len(jets)} bridges, {len(spans)} spans over roads; outline {len(C)} points, {len(E)} edges, x {x0:.0f}..{x1:.0f}, z {z0:.0f}..{z1:.0f}; {os.path.getsize(f) / 1e3:.0f} kB")


if __name__ == '__main__': main()
