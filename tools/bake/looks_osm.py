#!/usr/bin/env python3
"""The buildings New York's map has in pieces, each as a whole: its outline and what the map and the city's records say of it (tools/bake/looks.mjs chooses their looks by it).
     python3 tools/bake/looks_osm.py <folder of Overpass answers> tools/bake/looks_nyc.json.gz
The answers (*.json) are of `[out:json][bbox:S,W,N,E];(way["building"];relation["building"]["type"="multipolygon"];);out tags geom qt;`, a box of 0.015 degrees at a time over where city.bin has pieces;
the public servers take one such question at a time, a few seconds apart. Years: NYC Open Data's Building Footprints, by the building's number (nycdoitt:bin); a piece in no outline
of the map's (the Plaza Hotel's) has the city's outline there, and its year.
Written: JSON, gzipped: [[kind, material, colour, date, height in quarter metres (0: none said), x, z, x, z ... in decimetres], ...], kinds, materials, colours and dates as city.bin has them; -1: not said.
Map data (c) OpenStreetMap contributors, ODbL."""
import glob, gzip, json, math, re, struct, subprocess, sys, time, urllib.parse
KIND = {**dict.fromkeys(['house', 'detached', 'semidetached_house', 'terrace', 'bungalow'], 0), **dict.fromkeys(['residential', 'apartments', 'dormitory'], 1), **dict.fromkeys(['garage', 'garages', 'shed', 'hut', 'cabin', 'carport'], 2),
        **dict.fromkeys(['church', 'chapel', 'cathedral', 'synagogue', 'mosque', 'temple'], 3), **dict.fromkeys(['industrial', 'warehouse', 'manufacture', 'hangar', 'storage_tank', 'transportation', 'train_station', 'service'], 4),
        **dict.fromkeys(['commercial', 'office', 'retail', 'supermarket', 'hotel', 'mixed_use'], 5), **dict.fromkeys(['school', 'public', 'civic', 'hospital', 'university', 'college', 'government', 'museum', 'library'], 6)}
MAT = {'glass': 2, 'brick': 3, 'stone': 4, 'limestone': 4, 'sandstone': 4, 'granite': 4, 'marble': 4, 'concrete': 5, 'metal': 6, 'steel': 6, 'aluminium': 6}
NAMED = dict(white=0xffffff, black=0, grey=0x808080, gray=0x808080, silver=0xc0c0c0, brown=0xa52a2a, red=0xff0000, beige=0xf5f5dc, tan=0xd2b48c, blue=0x0000ff, green=0x008000, yellow=0xffff00, orange=0xffa500, maroon=0x800000,
             darkgray=0xa9a9a9, darkgrey=0xa9a9a9, lightgray=0xd3d3d3, lightgrey=0xd3d3d3, dimgray=0x696969, dimgrey=0x696969, gainsboro=0xdcdcdc, sandybrown=0xf4a460, wheat=0xf5deb3, ivory=0xfffff0, navy=0x000080, teal=0x008080, gold=0xffd700, lightblue=0xadd8e6, lightyellow=0xffffe0, sienna=0xa0522d)
R_EARTH, LAT0, LON0, NORTH = 6371008.8, 40.77730, -73.87740, math.radians(32)


def local(p):
    e = math.radians(p['lon'] - LON0) * R_EARTH * math.cos(math.radians(LAT0)); n = math.radians(p['lat'] - LAT0) * R_EARTH
    return e * math.cos(NORTH) - n * math.sin(NORTH), -(e * math.sin(NORTH) + n * math.cos(NORTH))


def colour(s):
    s = s.strip().lower(); m = re.fullmatch(r'#([0-9a-f]{3}|[0-9a-f]{6})', s)
    c = NAMED.get(s) if not m else int(m[1] if len(m[1]) == 6 else ''.join(q * 2 for q in m[1]), 16)
    return -1 if c is None else (c >> 19 << 11) | ((c >> 10 & 63) << 5) | (c >> 3 & 31)


def number(s):
    m = re.match(r'\s*([\d.]+)', s or ''); return float(m[1]) if m and m[1].count('.') < 2 and m[1] != '.' else 0


def rings(el):
    """its outer rings (a relation's ways, joined end to end)"""
    if 'geometry' in el: return [el['geometry']]
    ways = [list(m['geometry']) for m in el.get('members', []) if m.get('role') != 'inner' and m.get('geometry')]; out = []; key = lambda p: (p['lat'], p['lon'])
    while ways:
        r = ways.pop()
        while key(r[0]) != key(r[-1]):
            for i, w in enumerate(ways):
                if key(w[0]) == key(r[-1]): r += ways.pop(i)[1:]; break
                if key(w[-1]) == key(r[-1]): r += ways.pop(i)[::-1][1:]; break
            else: break
        if key(r[0]) == key(r[-1]): out.append(r)
    return out


def nyc(**q):
    q = {'$' + k: v for k, v in q.items()}; time.sleep(.3) # (curl: the system's certificates)
    return json.loads(subprocess.run(['curl', '-sf', '-m', '120', 'https://data.cityofnewyork.us/resource/5zhs-2jue.json?' + urllib.parse.urlencode(q)], capture_output=True, check=True).stdout)


def years(bins):
    out = {}; bins = sorted(bins)
    for i in range(0, len(bins), 400):
        for r in nyc(select='bin,construction_year', limit=5000, where='bin in(' + ','.join(f"'{b}'" for b in bins[i:i + 400]) + ')'):
            if r.get('construction_year'): out[str(r['bin'])] = int(float(r['construction_year']))
    return out


def footprints(points):
    """the city's outlines round some points, as the map's: (tags, outline, name)"""
    out = {}
    for i in range(0, len(points), 40):
        at = ', '.join('(%.7f %.7f)' % (LON0 + math.degrees((x * math.cos(NORTH) - z * math.sin(NORTH)) / (R_EARTH * math.cos(math.radians(LAT0)))), LAT0 + math.degrees(-(x * math.sin(NORTH) + z * math.cos(NORTH)) / R_EARTH)) for x, z in points[i:i + 40])
        for r in nyc(select='the_geom,bin,construction_year,height_roof', limit=5000, where=f"intersects(the_geom, 'MULTIPOINT ({at})')"):
            P = [local(dict(lon=a, lat=b)) for a, b in max(r['the_geom']['coordinates'], key=lambda p: len(p[0]))[0][:-1]]; y = r.get('construction_year')
            out[str(r['bin'])] = ({'building': 'yes', **({'start_date': str(int(float(y)))} if y else {}), 'height': str(float(r.get('height_roof') or 0) * .3048)}, P, ('nyc', str(r['bin'])))
    return list(out.values())


def pieces(city):
    """the middle of each piece in city.bin (its corners' mean)"""
    b = gzip.open(city).read(); n = struct.unpack_from('<I', b, 4)[0]; H = json.loads(b[8:8 + n]); at = 8 + n; U = memoryview(b[at:at + (len(b) - at) // 2 * 2]).cast('H'); S = U.cast('B').cast('h'); out = []
    for i, j, p, tall, low in H['tiles']:
        for _ in range(tall + low):
            m, holes, q, x, z, sx, sz = U[p] & 4095, U[p] >> 12, p + 10, 0, 0, 0, 0
            if U[p + 1] & 1:
                for k in range(m): x += S[q + 2 * k]; z += S[q + 2 * k + 1]; sx += x; sz += z
                out.append((H['x0'] + (i + .5) * H['tile'] + sx / m / H['q'], H['z0'] + (j + .5) * H['tile'] + sz / m / H['q']))
            p = q + 2 * m
            for _ in range(holes): p += 1 + 2 * U[p]
    return out


def inside(P, x, z):
    c = False; a = P[-1]
    for b in P:
        if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        a = b
    return c


def main(src, dst, city='assets/real/nyc/city.bin.gz'):
    grid, seen, L, bare = {}, set(), [], set(pieces(city))
    for x, z in bare: grid.setdefault((int(x // 50), int(z // 50)), []).append((x, z))
    for f in sorted(glob.glob(src + '/*.json')):
        for el in json.load(open(f))['elements']:
            t = el.get('tags', {}); k = el['type'], el['id']
            if k in seen or 'building' not in t or t['building'] in ('no', 'roof'): continue
            seen.add(k)
            for r in rings(el):
                P = [local(p) for p in r[:-1]]
                if len(P) < 3: continue
                x0, x1, z0, z1 = min(p[0] for p in P), max(p[0] for p in P), min(p[1] for p in P), max(p[1] for p in P)
                hit = [q for gx in range(int(x0 // 50), int(x1 // 50) + 1) for gz in range(int(z0 // 50), int(z1 // 50) + 1) for q in grid.get((gx, gz), []) if inside(P, *q)]; bare.difference_update(hit)
                if hit: L.append((t, P, k))
    more = footprints(sorted(bare)); print(f'{len(bare)} pieces in no outline of the map: {len(more)} of the city\'s'); L += more; Y = years({b for t, _, _ in L for b in re.findall(r'\b\d{7}\b', t.get('nycdoitt:bin', ''))}); out = []
    for t, P, k in sorted(L, key=lambda q: (q[2][0], str(q[2][1]), q[1][0])):
        ys = [Y[b] for b in re.findall(r'\d{7}', t.get('nycdoitt:bin', '')) if b in Y] or [int(y) for y in re.findall(r'^\d{4}', t.get('start_date', ''))]
        h = number(t.get('height')) or number(t.get('building:levels')) * 3.3
        out.append([3 if t.get('amenity') == 'place_of_worship' else KIND.get(t['building'], 7), MAT.get(t.get('building:material', '').lower(), -1), colour(t.get('building:colour', '')), 1 + sum(max(ys) >= d for d in (1900, 1930, 1950, 1970, 1990, 2010)) if ys else -1, round(h * 4) if h <= 600 else 0, *[round(c * 10) for p in P for c in p]])
    open(dst, 'wb').write(gzip.compress(json.dumps(out, separators=(',', ':')).encode(), 9, mtime=0)); n = lambda i: sum(o[i] >= 0 for o in out)
    print(f'{len(out)} buildings in pieces: a use for {sum(o[0] < 7 for o in out)}, a material {n(1)}, a colour {n(2)}, a year {n(3)}')


if __name__ == '__main__': main(*sys.argv[1:])
