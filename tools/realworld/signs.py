#!/usr/bin/env python3
"""A city's street and highway signs from OpenStreetMap (#564 signs): assets/real/<id>/signs.json.gz, read by src/signs.js.

  python3 tools/realworld/signs.py nyc [--cache DIR]

Reads the cached OSM ways (bake.py's osm/ways.json: no download) and writes, in the game's local frame:
  names     the street names as the signs show them ("West 72nd Street" -> "W 72 St"), and the gantries' texts
  posts     a street-name post per junction of two named streets: [x, z, bx, bz, a1, n1, o1, a2, n2, o2] (x, z the
            junction's middle (dm); bx, bz the corner's bisector (x100, unit): the post stands out along it past the
            kerb (signs.js); a1, a2 each street's heading (mrad), n1, n2 its name, o1, o2 one-way: 1 along a, -1 against, 0 two-way)
  stops     a stop sign where a side street ends at another (a T, no signals: src/signals.js lights 4 legs or more):
            [x, z, ux, uz, hw] (the junction's middle (dm), the side street's way out of it (x100), its half width (dm))
  gantries  an overhead sign over an expressway before an exit with a signed destination: [x, z, yaw, w, exit, ref, dest]
            (x, z (dm) on the carriageway's centre line, yaw (mrad) the way the traffic goes, w its width (dm); exit,
            ref, dest: names' indices, -1 none)
"""
import argparse, gzip, json, math, os, re, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake import LOCS, to_local, geom_keys, num, HCLASS, HWIDTH  # noqa: E402

ABBR = {'Street': 'St', 'Avenue': 'Av', 'Boulevard': 'Blvd', 'Place': 'Pl', 'Road': 'Rd', 'Drive': 'Dr', 'Parkway': 'Pkwy', 'Lane': 'Ln', 'Court': 'Ct',
        'Terrace': 'Ter', 'Square': 'Sq', 'Highway': 'Hwy', 'Expressway': 'Expwy', 'Turnpike': 'Tpke', 'Plaza': 'Plz', 'Avenue of the Americas': '6 Av',
        'West': 'W', 'East': 'E', 'North': 'N', 'South': 'S', 'Saint': 'St', 'Frederick Douglass': 'Frederick Douglass', 'Adam Clayton Powell Jr.': 'A C Powell'}
ORD = re.compile(r'\b(\d+)(st|nd|rd|th)\b')


def short(name):
    """A street's name as New York's blades print it: the directions and types abbreviated, ordinals as numbers."""
    if name in ABBR: return ABBR[name]
    w = name.split(' ')
    if len(w) > 1 and w[0] in ('West', 'East', 'North', 'South'): w[0] = w[0][0]
    if len(w) > 1 and w[-1] in ABBR: w[-1] = ABBR[w[-1]]
    s = ORD.sub(r'\1', ' '.join(w))
    return s[:22]


def run(loc, cache, out):
    L = LOCS[loc]; x0, z0, S = L['hi']
    js = json.load(open(os.path.join(cache, loc, 'osm', 'ways.json')))
    W = []  # [tags, P (n,2), keys, cls]
    for e in js['elements']:
        t = e.get('tags', {}); h = t.get('highway')
        if e['type'] != 'way' or h not in HCLASS or len(e.get('geometry', [])) < 2: continue
        if t.get('tunnel') in ('yes', 'building_passage') or str(t.get('layer', '0')).startswith('-'): continue
        g = e['geometry']; X, Z = to_local(L, np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))
        P = np.stack([X, Z], 1)
        if not ((P[:, 0] > x0) & (P[:, 0] < x0 + S) & (P[:, 1] > z0) & (P[:, 1] < z0 + S)).any(): continue
        W.append((t, P, geom_keys(e), HCLASS[h]))
    at = {}
    for k, (t, P, keys, c) in enumerate(W):
        for i, key in enumerate(keys): at.setdefault(key, []).append((k, i))
    names, nidx = [], {}

    def nm(s):
        if s not in nidx: nidx[s] = len(names); names.append(s)
        return nidx[s]

    def width(t, c):
        w = num(t.get('width'))
        if w: return min(max(w, 4), 30)
        ln = num(t.get('lanes'))
        return min(max(ln * 3.3, 5), 30) if ln else HWIDTH[min(c, 3)] * (1.6 if c == 1 else 1.3)

    def leg(k, i, st):
        """the way k's leg out of its point i (st +1 along its points, -1 against): its unit heading, a point 8 m on"""
        t, P, keys, c = W[k]; j = i
        while 0 <= j + st < len(P):
            j += st
            if np.hypot(*(P[j] - P[i])) >= 8: break
        d = P[j] - P[i]; l = np.hypot(*d)
        if l < 1: return None
        ow = str(t.get('oneway', '')).lower(); f = 1 if ow in ('yes', 'true', '1') or t.get('highway') == 'motorway' else -1 if ow == '-1' else 0
        return dict(u=d / l, ang=math.atan2(d[1], d[0]), name=t.get('name'), cls=c, hw=width(t, c) / 2, ow=f * st, link=t.get('highway', '').endswith('_link'))

    posts, stops, seen = [], [], {}
    for key, occ in at.items():
        if len(occ) < 2: continue
        k0, i0 = occ[0]; c = W[k0][1][i0]
        legs = []
        for k, i in occ:
            for st in (1, -1):
                if 0 <= i + st < len(W[k][1]):
                    g = leg(k, i, st)
                    if g: legs.append(g)
        legs = [g for g in legs if g['cls'] >= 1 and not g['link']]
        named = {g['name'] for g in legs if g['name']}
        if len(named) >= 2:
            legs.sort(key=lambda g: g['ang']); best = None
            for a in range(len(legs)):
                A, B = legs[a], legs[(a + 1) % len(legs)]
                if not A['name'] or not B['name'] or A['name'] == B['name']: continue
                gap = (B['ang'] - A['ang']) % (2 * math.pi)
                if not 0.6 < gap < 2.9: continue
                s = abs(gap - math.pi / 2)
                if best is None or s < best[0]: best = (s, A, B, gap)
            if best:
                _, A, B, gap = best
                pair = tuple(sorted((A['name'], B['name']))); cell = (pair, int(c[0] // 45), int(c[1] // 45))
                if not any((pair, cell[1] + dx, cell[2] + dz) in seen for dx in (-1, 0, 1) for dz in (-1, 0, 1)):
                    seen[cell] = 1
                    bis = A['u'] + B['u']; bis = bis / (np.hypot(*bis) or 1)
                    # (one-way along a street: the flow on either leg of it at this junction, as a heading's sign)
                    def flow(G):
                        for g in legs:
                            if g['name'] == G['name'] and g['ow']: return int(np.sign(np.dot(g['u'], G['u']) * g['ow']))
                        return 0
                    posts.append([round(c[0] * 10), round(c[1] * 10), round(bis[0] * 100), round(bis[1] * 100),
                                  round(A['ang'] * 1000), nm(short(A['name'])), flow(A), round(B['ang'] * 1000), nm(short(B['name'])), flow(B)])
        # a T: two legs of one street, a third of another (no lights: signals.js lights only crossroads)
        if len(legs) == 3:
            for s in range(3):
                T, o = legs[s], [legs[j] for j in range(3) if j != s]
                if not T['name'] or o[0]['name'] != o[1]['name'] or T['name'] == o[0]['name'] or T['cls'] < o[0]['cls']: continue
                if T['ow'] == 1: continue  # (one-way away from the junction: no one comes up to it)
                stops.append([round(c[0] * 10), round(c[1] * 10), round(T['u'][0] * 100), round(T['u'][1] * 100), round(T['hw'] * 10)])
    # gantries: before each exit with a signed destination, over the expressway it leaves
    gant, gseen = [], []
    for k, (t, P, keys, c) in enumerate(W):
        if not t.get('highway', '').endswith('_link') or c != 0 or not (t.get('destination') or t.get('destination:ref')): continue
        main = [(m, i) for m, i in at.get(keys[0], []) if m != k and W[m][0].get('highway') in ('motorway', 'trunk')]
        if not main: continue
        m, i = main[0]; mt, MP = W[m][0], W[m][1]
        if str(mt.get('oneway', 'yes' if mt.get('highway') == 'motorway' else '')).lower() not in ('yes', 'true', '1'): continue
        j, run_ = i, 0.0  # (back up the expressway 180 m: the sign before the exit)
        while j > 0 and run_ < 180: run_ += float(np.hypot(*(MP[j] - MP[j - 1]))); j -= 1
        j = min(j, len(MP) - 2); p, q = MP[j], MP[j + 1]; d = q - p; l = np.hypot(*d)
        if l < 1: continue
        if any(np.hypot(*(p - g)) < 120 for g in gseen): continue
        gseen.append(p)
        ds = [d.strip() for d in t.get('destination', '').split(';') if d.strip()]
        dest = ' / '.join(ds[:2]) if len(' / '.join(ds[:2])) <= 30 else (ds[0][:30] if ds else '')
        ref = re.sub(r'^(I|US|NY|NJ) (\d+)', r'\1-\2', (t.get('destination:ref') or mt.get('ref') or '').split(';')[0])
        ex = t.get('junction:ref') or ''
        w = width(mt, 0) if mt.get('lanes') or mt.get('width') else 11.0
        gant.append([round(p[0] * 10), round(p[1] * 10), round(math.atan2(d[1], d[0]) * 1000), round(w * 10),
                     nm('EXIT ' + ex.upper()) if ex else -1, nm(ref) if ref else -1, nm(dest) if dest else -1])
    o = dict(v=1, names=names, posts=[v for p in posts for v in p], stops=[v for s in stops for v in s], gantries=[v for g in gant for v in g])
    path = os.path.join(out, loc, 'signs.json.gz')
    with gzip.GzipFile(path, 'wb', compresslevel=9, mtime=0) as f: f.write(json.dumps(o, separators=(',', ':')).encode())
    print(f'{path}: {os.path.getsize(path)} bytes: {len(posts)} posts, {len(stops)} stops, {len(gant)} gantries, {len(names)} names', flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('loc'); ap.add_argument('--cache', default=os.path.expanduser('~/.cache/skywright-real'))
    ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'real'))
    a = ap.parse_args(); run(a.loc, a.cache, a.out)
