#!/usr/bin/env python3
"""A real airport's plan from OpenStreetMap, for the places that have their own (kern/airportPlan.h Real): LaGuardia in New York.

  ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python tools/realworld/airfield.py lga      (any Python with shapely 2.1)

Reads   ~/.cache/skywright-real/nyc/airfield/{lga.json (Overpass, geometry in full), level.json (the ground's outline as the squares have it), bld.json (NYC Open Data footprints in it)}
Writes  kern/airfields.h                  what the ground, the trees and the city need before any model is in: the outline, its runways
        tools/models/airfields/lga.json   the rest, for tools/models/airfield.mjs: pavement, lines, lamps, stands, bridges, the fence, the buildings' outlines
Metres, x and z in the game's frame of the place. Run tools/models/bake.mjs places after it."""
import json, math, os, re, sys
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, nearest_points, polygonize, unary_union

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
SRC = open(os.path.join(HERE, 'bake.py')).read(); R = eval(re.search(r'^R_EARTH\s*=\s*([^#\n]+)', SRC, re.M).group(1))
# lat0, lon0, north: tools/realworld/bake.py's of the place. strips: middle, length, width, the way of its first name (0: towards -z; -90: towards +x), its two names, whether it has approach lights before each end's threshold
PLACES = {'lga': dict(place='nyc', lat0=40.77730, lon0=-73.87740, north=32, y=4.0,
    strips=[(0, 0, 2134, 45.72, 0, '4', '22'), (690.5, -417, 2135, 46, -90, '13', '31')])}

BANDS = 64; ID = sys.argv[1] if len(sys.argv) > 1 else 'lga'; P = PLACES[ID]; TH = math.radians(P['north'])
D = os.path.expanduser(f"~/.cache/skywright-real/{P['place']}/airfield/"); EL = json.load(open(D + ID + '.json'))['elements']


def loc(la, lo):
    e = math.radians(lo - P['lon0']) * R * math.cos(math.radians(P['lat0'])); n = math.radians(la - P['lat0']) * R
    return e * math.cos(TH) - n * math.sin(TH), -(e * math.sin(TH) + n * math.cos(TH))


line = lambda e: [loc(g['lat'], g['lon']) for g in e['geometry']]
W = lambda k, *v: [e for e in EL if e.get('tags', {}).get(k) in v]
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
        a, b = (s[3] / 2 + w, s[2] / 2 + l) if s[4] == 0 else (s[2] / 2 + l, s[3] / 2 + w); return box(s[0] - a, s[1] - b, s[0] + a, s[1] + b)
    S = P['strips']; runs = unary_union([strip(s) for s in S]); outline = Polygon(json.load(open(D + 'level.json'))['ring'])
    apron = unary_union([area(e) for e in W('aeroway', 'apron')])
    bld = [area(e) for e in W('aeroway', 'terminal', 'hangar') + W('building', 'parking') if e.get('tags', {}).get('building') != 'bridge']; built = unary_union(bld)
    t = unary_union([l.buffer(11.5, 8) for l, _ in taxi] + [l.buffer(13) for l in lane])
    full = unary_union([t, apron, runs]).buffer(14, 8).buffer(-14, 8).buffer(-4).buffer(4)
    over = unary_union([strip(s, 0, 60) for s in S]).intersection(outline)
    pave = unary_union([full, unary_union([strip(s, 7.5, 0) for s in S])]).intersection(outline)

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
    st = json.load(open(D + 'level.json'))['st']; ring = pave.union(over).buffer(28).buffer(30).buffer(-30); ring = Polygon(max(geoms(ring), key=lambda q: q.area).exterior).intersection(outline.buffer(-3)).union(pave.buffer(5)); ring = max(geoms(ring), key=lambda q: q.area)
    streets = unary_union([Point(p).buffer(7) for p in st if abs(p[0]) < 2500]); fence = [[[r1(x), r1(z)] for x, z in f.simplify(0.4).coords] for f in geoms(LineString(ring.exterior.coords).difference(built.buffer(1)).difference(streets)) if f.length > 12]

    # what stands: outlines by name, how high; the bridges from the terminals out to the planes
    B = []
    for e in W('aeroway', 'terminal', 'hangar', 'tower') + W('building', 'parking'):
        g = area(e); g = max(geoms(g), key=lambda q: q.area).simplify(0.3); t_ = e['tags']
        if not outline.buffer(120).contains(g.centroid) or (t_.get('building') == 'parking' and not outline.buffer(200).contains(g.centroid)): continue
        ring_ = lambda c: [[r1(x), r1(z)] for x, z in list(c.coords)[:-1]]; g = shapely.geometry.polygon.orient(g, 1)
        B.append(dict(name=t_.get('name') or t_.get('ref') or t_.get('aeroway'), kind='bridge' if t_.get('building') == 'bridge' else 'parking' if t_.get('building') == 'parking' else t_['aeroway'], h=float(t_.get('height', 0)), low=float(t_.get('min_height', 0)), levels=int(t_.get('building:levels', 0)), inside=bool(outline.contains(g.centroid)), ring=ring_(g.exterior), holes=[ring_(i) for i in g.interiors]))
    for b in json.load(open(D + 'bld.json')):  # (the small ones only the city's footprints have)
        q = Polygon(b['ring'])
        if b['area'] < 700 and b['area'] > 25 and not any(Polygon(o['ring']).distance(q) < 1 for o in B): B.append(dict(name='', kind='shed', h=b['h'], low=0, levels=0, inside=True, ring=[[r1(x), r1(z)] for x, z in shapely.geometry.polygon.orient(q, 1).simplify(0.2).exterior.coords[:-1]], holes=[]))
    jets = []
    for e in W('aeroway', 'jet_bridge'):
        c = line(e)
        if Point(c[0]).distance(built) > Point(c[-1]).distance(built): c = c[::-1]
        if LineString(c).length > 6: jets.append([[r1(x), r1(z)] for x, z in LineString(c).simplify(0.4).coords])
    gates = [dict(ref=e['tags'].get('ref', ''), at=[r1(v) for v in loc(e['lat'], e['lon'])]) for e in W('aeroway', 'gate')]
    pad = [area(e) for e in W('aeroway', 'helipad')]
    out = dict(id=ID, place=P['place'], y=P['y'], strips=[dict(zip(('x', 'z', 'len', 'width', 'turn', 'name', 'back'), s)) for s in S], tris=T, lines=lines, stands=stands, holds=holds, blue=blue, green=green, fence=fence, buildings=B, jets=jets, gates=gates, pads=[[r1(q.centroid.x), r1(q.centroid.y)] for q in pad])
    f = os.path.join(ROOT, 'tools/models/airfields', ID + '.json'); json.dump(out, open(f, 'w'), separators=(',', ':'))
    ol = outline.simplify(1.5); C = [(round(x, 1), round(z, 1)) for x, z in ol.exterior.coords[:-1]]; x0, z0, x1, z1 = ol.bounds
    # the pavement for the wheels: its edges by strips of z, so that a point meets only the few of its own
    q = pave.union(over).simplify(0.4); zs = math.floor(q.bounds[1]); step = math.ceil((q.bounds[3] - zs) / BANDS); at, E = [0], []
    segs = [(a[0], a[1], b[0], b[1]) for g in geoms(q) for r in [g.exterior, *g.interiors] for a, b in zip(r.coords, r.coords[1:])]
    for k in range(BANDS):
        E += [s for s in segs if max(s[1], s[3]) >= zs + k * step and min(s[1], s[3]) <= zs + (k + 1) * step]; at.append(len(E))
    U = ID.upper(); row = lambda L: ', '.join('{' + ', '.join(str(round(v * 10)) for v in p) + '}' for p in L)
    with open(os.path.join(ROOT, 'kern/airfields.h'), 'w') as h:
        h.write("// Written by tools/realworld/airfield.py: the real airports' outlines (from OpenStreetMap, © its contributors, ODbL), decimetres, as their ground is level in the squares; and the edges of their pavement, x and z of both ends, by strips of z. Which is whose: airportPlan.h REAL.\n#pragma once\nnamespace plan {\n")
        h.write(f"static constexpr i16 {U}_RING[{len(C)}][2] = {{{row(C)}}};\nstatic constexpr double {U}_Z0 = {zs}, {U}_STEP = {step}; static constexpr u16 {U}_AT[{BANDS + 1}] = {{{', '.join(map(str, at))}}};\nstatic constexpr i16 {U}_EDGE[{len(E)}][4] = {{{row(E)}}};\n}}\n")
    print(f"{ID}: {n} triangles of pavement ({full.area / 1e4:.0f} ha), {len(lines)} lines, {len(stands)} stands ({sum(s['gate'] for s in stands)} at gates), {len(holds)} holds, {len(blue)} blue and {len(green)} green lamps, {len(fence)} pieces of fence, {len(B)} buildings, {len(jets)} bridges; outline {len(C)} points, {len(E)} edges, x {x0:.0f}..{x1:.0f}, z {z0:.0f}..{z1:.0f}; {os.path.getsize(f) / 1e3:.0f} kB")


if __name__ == '__main__': main()
