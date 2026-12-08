#!/usr/bin/env python3
"""A place's mapped structures (#603 step 4): what OpenStreetMap tags each road tunnel and bridge as, for the measured
roads (the place's roads.json "measured" switch: tools/realworld/demground.py names the file in meta.json when it's
on, so the network bake reads it then and only then, src/realworld.js). roads.bin keeps one tunnel flag per way, set
for tunnel=yes, building_passage, culvert and for any way on a negative layer (bake.py bake_osm); the measured roads
build a tube only where the data says tunnel (tunnel=yes / culvert): a building passage is a street at grade under a
building, and a way on a negative layer with no tunnel tag (a road in a trench, under an overpass) is at grade too.

  python3 tools/roads/structures.py nyc        writes assets/real/nyc/structures.json from the cached OSM ways
                                               (~/.cache/skywright-real/<id>/osm/ways.json and minor*.json,
                                               bake.py's cache)

assets/real/<id>/structures.json (committed, small): { "v": 1,
  "tunnels": { "<roads.bin way index>": [tag, layer, osm id, (y0, y1)] }  every way roads.bin flags tunnel; tag: the OSM
                   tunnel value ("yes", "building_passage", "culvert") or "" (none); y0, y1: at a mapped portal (a tunnel=yes or
                   culvert way's first / last point that no other one goes on from), the measured roadbed's height just out
                   of it (the 1 m DEM: PORTAL_OUT), else null
  "bridges": { "<way index>": [layer, osm id] }                  every way roads.bin flags bridge }
Each way is matched to its OSM way by its points (the same count, every point within 0.2 m: roads.bin keeps them to 0.1 m): the tool fails if any
flagged way has no match. DCP LION's level codes (NYC only) were not needed: OSM's tags agree with the tunnels and
viaducts the cases name, and NJ has no LION.
"""
import sys, os, json, gzip, struct, math
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'realworld'))
import bake

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

def roadnet(path):
    b = gzip.open(path).read(); hl = struct.unpack_from('<I', b, 0)[0]; H = json.loads(b[4:4 + hl]); o = 4 + hl; o += (4 - o % 4) % 4
    def take(dt, n):
        nonlocal o; a = np.frombuffer(b, dt, n, o); o += n * np.dtype(dt).itemsize; o += (4 - o % 4) % 4; return a
    P, W = H['points'], H['ways']
    R = dict(x=take('<f4', P), z=take('<f4', P)); take('<i4', P); take('<f4', P)
    R['start'] = take('<u4', W); R['count'] = take('<u2', W); take('u1', W); take('u1', W); R['flags'] = take('u1', W); take('u1', W); R['layer'] = take('i1', W)
    return R, W

def dem_at(L, xs, zs):
    """the 1 m bare-earth DEM (demground.py's 2 m tiles in the main checkout's .cache/dem/<id>/tiles/: fetched by it, never
    here) at points (x, z), bilinear; NaN where no tile is cached"""
    import demground as D
    d = D.cache_dir(L['id']); h, w = D.tile_shape(L); la, lo = bake.to_latlon(L, np.asarray(xs, float), np.asarray(zs, float))
    out = np.full(la.shape, np.nan); K0, K1 = np.floor(la / D.DLAT).astype(int), np.floor(lo / D.DLON).astype(int)
    from scipy import ndimage
    for k0, k1 in sorted(set(zip(K0.tolist(), K1.tolist()))):
        f = os.path.join(d, f'{k0}_{k1}.f32')
        if not os.path.exists(f): continue
        a = np.fromfile(f, np.float32).reshape(h, w); m = (K0 == k0) & (K1 == k1)
        py = (k0 * D.DLAT + D.DLAT - la[m]) / D.DLAT * h - 0.5; px = (lo[m] - k1 * D.DLON) / D.DLON * w - 0.5
        out[m] = ndimage.map_coordinates(a, [py, px], order=1, mode='nearest')
    return out

PORTAL_OUT = (3, 12)  # m out of a mapped portal along its approach: where its roadbed is measured

def main():
    id_ = sys.argv[1]; L = dict(bake.LOCS[id_], id=id_)
    R, W = roadnet(os.path.join(REPO, 'assets', 'real', id_, 'roads.bin.gz'))
    d = os.path.expanduser(f'~/.cache/skywright-real/{id_}/osm/'); E = []
    for f in sorted(os.listdir(d)):
        if f == 'ways.json' or f.startswith('minor'): E += json.load(open(d + f))['elements']
    by = {}
    for e in E:
        if e['type'] != 'way' or 'highway' not in e.get('tags', {}) or len(e.get('geometry', [])) < 2: continue
        t = e['tags']
        if not (t.get('tunnel') not in (None, 'no') or t.get('bridge') not in (None, 'no') or str(t.get('layer', '0')).startswith('-')): continue
        p = bake.local_pts(L, e['geometry']).astype(np.float32)
        by.setdefault((len(p), int(p[0, 0] // 10), int(p[0, 1] // 10)), []).append((p, e))
    out = dict(v=1, tunnels={}, bridges={}); miss = []
    for k in range(W):
        f = int(R['flags'][k]);
        if not f & 3: continue
        s, n = int(R['start'][k]), int(R['count'][k]); p = np.stack([R['x'][s:s + n], R['z'][s:s + n]], 1)
        i0, j0 = int(p[0, 0] // 10), int(p[0, 1] // 10)
        m = [e for i in (i0 - 1, i0, i0 + 1) for j in (j0 - 1, j0, j0 + 1) for q, e in by.get((n, i, j), []) if np.abs(q - p).max() < 0.2]
        if not m: miss.append(k); continue
        e = m[0]; t = e['tags']
        if f & 2: out['tunnels'][str(k)] = [t.get('tunnel', '') if t.get('tunnel') in ('yes', 'building_passage', 'culvert') else '', int(R['layer'][k]), e['id']]
        if f & 1: out['bridges'][str(k)] = [int(R['layer'][k]), e['id']]
    # (each mapped tunnel's portals: a tunnel=yes / culvert way's end that no other such way goes on from; its height the DEM's
    # roadbed out along the approach (PORTAL_OUT m out, across the carriageway: the 25th percentile, the cut's floor, not its
    # banks), so the portal stands where it's mapped at the height the road there really has)
    real = {k: v for k, v in out['tunnels'].items() if v[0] in ('yes', 'culvert')}; ends = {}
    pt = lambda k, i: (float(R['x'][int(R['start'][int(k)]) + i]), float(R['z'][int(R['start'][int(k)]) + i]))
    for k in real:
        n = int(R['count'][int(k)])
        for i in (0, n - 1): q = pt(k, i); ends[(round(q[0] * 2), round(q[1] * 2))] = ends.get((round(q[0] * 2), round(q[1] * 2)), 0) + 1
    xs, zs, who = [], [], []
    for k in real:
        n = int(R['count'][int(k)])
        for e, (i, j) in enumerate(((0, 1), (n - 1, n - 2))):
            q = pt(k, i)
            if ends[(round(q[0] * 2), round(q[1] * 2))] > 1: continue
            r = pt(k, j); dx, dz = q[0] - r[0], q[1] - r[1]; l = math.hypot(dx, dz) or 1; dx, dz = dx / l, dz / l; hw = 3.0
            for t in np.arange(PORTAL_OUT[0], PORTAL_OUT[1] + 0.1, 1.0):
                for c in np.arange(-hw, hw + 0.1, 1.0): xs.append(q[0] + dx * t - dz * c); zs.append(q[1] + dz * t + dx * c); who.append((k, e))
    ys = dem_at(L, xs, zs); got = {}
    for (k, e), y in zip(who, ys): got.setdefault((k, e), []).append(y)
    for (k, e), v in got.items():
        v = np.array(v); v = v[np.isfinite(v)]
        if v.size < 10: continue
        out['tunnels'][k] += [None] * (5 - len(out['tunnels'][k])); out['tunnels'][k][3 + e] = round(float(np.percentile(v, 25)), 2)
    if miss: sys.exit(f'{id_}: {len(miss)} flagged ways with no OSM way: {miss[:10]}')
    path = os.path.join(REPO, 'assets', 'real', id_, 'structures.json')
    if os.path.exists(path) and 'decks' in json.load(open(path)): out['decks'] = json.load(open(path))['decks']  # (the decks' measured heights: dsm_decks.py, #603 step 4c)
    s = json.dumps(out, separators=(',', ':')); open(path, 'w').write(s + '\n')
    from collections import Counter
    print(f'{id_}: structures.json {len(s)} bytes: {len(out["tunnels"])} tunnel ways {dict(Counter(v[0] or "(layer only)" for v in out["tunnels"].values()))}, {len(out["bridges"])} bridge ways')

if __name__ == '__main__': main()
