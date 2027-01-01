"""newroads_lines.py PLACE ROADSIDE W : W/lines.npz for newroads.py: the lines of the roads the squares have now, by roadside.bin.gz as it is before (kern/roadside.h), a point a metre: x, z, half its width (cm), which line. street: streets; path: footpaths and tracks (not railways); bed: rivers' beds"""
import gzip, json, os, struct, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); id_, f, W = sys.argv[1:4]
b = gzip.open(f).read(); n = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4 + n]); o = 4 + n; pad = lambda v: (v + 3) & ~3
for t in h['tiers']: o += (t[2] + t[3]) * 8
for c in h['houses']: o += c * 20
R, P = h['roads'], h['points']
def part(t, c):
    global o; v = np.frombuffer(b, t, c, o); o += pad(v.nbytes); return v
def axis():
    p = part('u1', P * 3).astype(int); v = p[:P] | p[P:2 * P] << 8 | p[2 * P:] << 16; return np.cumsum(np.where(v >= 1 << 23, v - (1 << 24), v))
N, wide, how = part('<u2', R), part('<u2', R), part('u1', R); x, z = axis(), axis(); s = np.r_[0, np.cumsum(N)]; out = {'street': [], 'path': [], 'bed': []}
def put(k, p, hw):
    l = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    if l[-1] > 50: q = np.linspace(0, l[-1], max(2, int(l[-1] / 100) + 1)); out[k].append(np.c_[np.interp(q, l, p[:, 0]), np.interp(q, l, p[:, 1]), np.full(len(q), hw), np.full(len(q), len(out[k]))])
for k in range(R):
    p = np.c_[x[s[k]:s[k + 1]], z[s[k]:s[k + 1]]].astype(float)
    if how[k] & 1: p = np.r_[p, p[:1]]
    if not how[k] & 8: put('street', p, wide[k] / 2)
    elif wide[k] != 450: put('path', p, wide[k] / 2)
for r in json.load(open(f'{ROOT}/assets/real/{id_}/osm.json'))['beds']: q = np.reshape(r, (-1, 4)) * 100; put('bed', q[:, :2], float(np.median(q[:, 3])))
np.savez(f'{W}/lines.npz', **{k: np.concatenate(v) for k, v in out.items()}); print({k: (len(v), 'km %.0f' % (sum(len(q) for q in v) / 1000)) for k, v in out.items()})
