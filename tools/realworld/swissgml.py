#!/usr/bin/env python3
"""A Swiss place's houses out of the survey's own files (swissBUILDINGS3D 3.0, CityGML, a zip a sheet, kept in ~/.cache/skywright-real/<id>/buildings3d/gml_*.zip): each one's roofs, walls and floors as
polygons in the place's metres, for swisshomes.py.

  python3 tools/realworld/swissgml.py lauterbrunnen fetch            every sheet under the place's near ground that isn't here yet, the newest of each
  python3 tools/realworld/swissgml.py lauterbrunnen HOMES.pkl"""
import glob, json, os, pickle, re, sys, urllib.request, zipfile, numpy as np
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from swissheights import lv95_to_wgs, to_local
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
def rings(M, b, kind):
    o = []
    for s in re.findall(rf'<bldg:{kind} .*?</bldg:{kind}>', b, re.S):
        for q in re.findall(r'<gml:exterior>.*?<gml:posList[^>]*>([^<]+)<', s, re.S): p = np.array(q.split(), float).reshape(-1, 3); x, z = to_local(M, *lv95_to_wgs(p[:, 0], p[:, 1])); o.append(np.stack([x, p[:, 2], z], 1)[:-1])
    return o
STAC = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissbuildings3d_3_0/items'
def get(u, to=None):
    for k in range(4):
        try: b = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=120).read(); break
        except OSError:
            if k == 3: raise
    if to is None: return json.loads(b)
    open(to + '.part', 'wb').write(b); os.replace(to + '.part', to); return len(b)
def fetch(id_, M):
    q = M['hi']; k = 111320.; c = np.cos(np.radians(M['lat0'])); x = np.array([q['x0'], q['x0'] + q['size']]); a = np.radians(M['north']); P = [(X, Z) for X in x for Z in (q['z0'], q['z0'] + q['size'])]
    e = [X * np.cos(a) - Z * np.sin(a) for X, Z in P]; n = [-(X * np.sin(a) + Z * np.cos(a)) for X, Z in P]; R = max(map(abs, e + n)); box = (M['lon0'] - R / k / c, M['lat0'] - R / k, M['lon0'] + R / k / c, M['lat0'] + R / k) # (more than it: what lies outside goes below)
    u, S = STAC + '?limit=100&bbox=' + ','.join(f'{v:.4f}' for v in box), {}
    while u:
        d = get(u); u = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
        for f in d['features']:
            g = next((v['href'] for n_, v in f['assets'].items() if n_.endswith('citygml.zip')), None); y, s = f['id'].split('_')[-2:]
            if not g or (s in S and S[s][0] >= y): continue
            W = np.array(f['geometry']['coordinates'][0]); X, Z = to_local(M, W[:, 1], W[:, 0]); lo, hi = (q['x0'], q['z0']), (q['x0'] + q['size'], q['z0'] + q['size'])
            if X.max() > lo[0] and X.min() < hi[0] and Z.max() > lo[1] and Z.min() < hi[1]: S[s] = (y, g)
    to = os.path.expanduser(f'~/.cache/skywright-real/{id_}/buildings3d'); os.makedirs(to, exist_ok=True); L = [(g, f'{to}/gml_{s}.zip') for s, (_, g) in sorted(S.items()) if not os.path.exists(f'{to}/gml_{s}.zip')]
    print(len(S), 'sheets,', len(L), 'to fetch', flush=True)
    with ThreadPoolExecutor(6) as ex: print(sum(ex.map(lambda q: get(*q), L)) / 1e6, 'MB')
def sheet(q):
    f, M = q; z = zipfile.ZipFile(f); t = z.read(z.namelist()[0]).decode(); O = []
    for b in re.split(r'<(?:\w+:)?cityObjectMember>', t)[1:]:
        a = lambda n: (re.search(rf'name="{n}">\s*<gen:value>([^<]*)', b) or [0, ''])[1]
        O.append(dict(kind=a('OBJEKTART'), egid=a('EGID'), ground=a('GELAENDEPUNKT'), roof=rings(M, b, 'RoofSurface'), wall=rings(M, b, 'WallSurface'), floor=rings(M, b, 'GroundSurface')))
    return O
def main():
    id_, to = sys.argv[1:3]; M = json.load(open(f'{ROOT}/assets/real/{id_}/meta.json'))
    if to == 'fetch': return fetch(id_, M)
    with ProcessPoolExecutor(6) as ex: O = sum(ex.map(sheet, [(f, M) for f in sorted(glob.glob(os.path.expanduser(f'~/.cache/skywright-real/{id_}/buildings3d/gml_*.zip')))]), [])
    pickle.dump(O, open(to, 'wb')); print(len(O), 'houses')
if __name__ == '__main__': main()
