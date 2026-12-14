"""Stage 4 viewer server: http://localhost:8376/  (view/index.html + /api/area, /api/meta, /api/fail)."""
import json, sys, collections, math
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pcommon import OUT, city, STATE, SRC, load_json

PORT = 8376
VIEW = Path(__file__).resolve().parent / 'view'
PRESETS = [
    dict(name='Manhattan grid (Midtown, 5th Ave / 42nd St)', x=-6063, z=6949, w=420),
    dict(name='Grand Concourse at E 167th St (medians, service roads)', x=-6217, z=-3497, w=420),
    dict(name='Queens Blvd, Elmhurst (medians, service roads)', x=2386, z=3754, w=420),
    dict(name='Area B (Harlem cut, E 156th St)', x=-5718, z=-2364, w=600),
    dict(name='Herald Square (Broadway x 6th Ave x 34th St)', x=-6250, z=7524, w=300),
    dict(name='Columbus Circle', x=-6920, z=5530, w=320),
]


def load():
    D = dict(np.load(OUT / 'stations.npz'))
    L = dict(np.load(OUT / 'lines.npz'))
    n = L['i1'] - L['i0']; li = np.repeat(np.arange(len(n)), n)
    vrow = L['i0'][li] + (np.arange(len(li)) - L['off_start'][li])
    vx = D['x'][vrow] + D['tz'][vrow] * L['off']; vz = D['z'][vrow] - D['tx'][vrow] * L['off']
    J = load_json(OUT / 'junctions.json')
    jx = np.array([j['nodes'][0]['x'] for j in J]); jz = np.array([j['nodes'][0]['z'] for j in J])
    F = load_json(OUT / 'failures.json')
    fx = np.array([f['x'] for f in F]); fz = np.array([f['z'] for f in F])
    roads = load_json(OUT / 'roads.json')
    return dict(D=D, L=L, li=li, vrow=vrow, vx=vx, vz=vz, J=J, jx=jx, jz=jz, F=F, fx=fx, fz=fz, roads=roads,
                checks=load_json(OUT / 'checks.json'))


M = load()


def r1(a): return [None if not np.isfinite(v) else round(float(v), 2) for v in a]


def rings(layer, bb):
    out = []
    for f in city.layer(layer, bb):
        for k, rs in f['geom']:
            if k != 'poly': continue
            out.append(dict(sub=f['props'].get('sub_code'), r=[np.round(r, 1).ravel().tolist() for r in rs]))
    return out


def area(bb):
    x0, z0, x1, z1 = bb
    D = M['D']; pad = 30
    m = (D['x'] > x0 - pad) & (D['x'] < x1 + pad) & (D['z'] > z0 - pad) & (D['z'] < z1 + pad)
    idx = np.nonzero(m)[0]
    st = {k: r1(D[k][idx]) for k in ('x', 'z', 'tx', 'tz', 'eL', 'eR', 'cL', 'cR', 'mdL', 'mdR', 'lane_w', 'buffer')}
    st.update({k: D[k][idx].astype(int).tolist() for k in ('state', 'src', 'flags', 'road', 'level', 'share')})
    st['i'] = idx.tolist()
    vm = (M['vx'] > x0 - pad) & (M['vx'] < x1 + pad) & (M['vz'] > z0 - pad) & (M['vz'] < z1 + pad)
    lines = collections.defaultdict(list)
    for v in np.nonzero(vm)[0]:
        lines[int(M['li'][v])].append(v)
    lo = []
    for li, vs in lines.items():
        vs = np.array(vs)
        lo.append(dict(kind=str(M['L']['kind'][li]), pts=r1(np.stack([M['vx'][vs], M['vz'][vs]], 1).ravel()),
                       gap=np.r_[False, np.diff(vs) > 1].astype(int).tolist()))
    jm = (M['jx'] > x0 - 100) & (M['jx'] < x1 + 100) & (M['jz'] > z0 - 100) & (M['jz'] < z1 + 100)
    js = [M['J'][k] for k in np.nonzero(jm)[0]]
    fm = (M['fx'] > x0) & (M['fx'] < x1) & (M['fz'] > z0) & (M['fz'] < z1)
    fs = [M['F'][k] for k in np.nonzero(fm)[0]]
    rd = {str(r): dict(key=M['roads'][r]['key'], name=M['roads'][r]['name'], cls=M['roads'][r]['cls'],
                       stretches=[{k: s[k] for k in ('way', 'i0', 'i1', 'oneway', 'n_fwd', 'n_bwd', 'lanes_src', 'park_r', 'park_l', 'park_src',
                                                     'bike_r', 'bike_l', 'bike_src', 'width_med', 'adjust', 'n_fwd_tag', 'n_bwd_tag', 'park_r_tag', 'park_l_tag', 'pieces') if k in s}
                                  for s in M['roads'][r]['stretches']])
          for r in set(st['road'])}
    return dict(bbox=bb, polys={k: rings(k, bb) for k in ('roadbed', 'median', 'sidewalk')}, st=st, lines=lo, junctions=js,
                fails=fs, roads=rd)


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(VIEW), **k)

    def log_message(self, *a): pass

    def send_json(self, obj):
        b = json.dumps(obj, separators=(',', ':')).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if u.path == '/api/meta':
            pats = collections.Counter((f['check'], f['pattern']) for f in M['F'])
            return self.send_json(dict(presets=PRESETS, patterns=[dict(check=c, pattern=p, n=n) for (c, p), n in sorted(pats.items())],
                                       checks=M['checks']))
        if u.path == '/api/area':
            bb = [float(v) for v in q['b'][0].split(',')]
            if bb[2] - bb[0] > 2500 or bb[3] - bb[1] > 2500: return self.send_json(dict(error='zoom in (max 2.5 km)'))
            return self.send_json(area(bb))
        if u.path == '/api/fail':
            c, p, k = q['check'][0], q['pattern'][0], int(q.get('k', ['0'])[0])
            fs = [f for f in M['F'] if f['check'] == c and f['pattern'] == p]
            return self.send_json(dict(n=len(fs), f=fs[k % len(fs)] if fs else None))
        return super().do_GET()


if __name__ == '__main__':
    print(f'stage 4 viewer: http://localhost:{PORT}/', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
