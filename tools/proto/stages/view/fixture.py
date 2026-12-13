"""Synthetic stage dump for developing the stage browser: writes ../out/_fixture/ exercising every layer type in SCHEMA.md
(lines with per-line / per-vertex cats and val ramps, polys, points, whiskers, image, mesh with tricat) and roads.json.
Usage: python3 fixture.py"""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image

O = Path(__file__).resolve().parent.parent / 'out' / '_fixture'; O.mkdir(parents=True, exist_ok=True)
X0, Z0, S = 4200.0, -1800.0, 600.0; BOX = [X0, Z0, X0 + S, Z0 + S]
rng = np.random.default_rng(7)
SRC = {'measured': '#4e9be6', 'smoothed': '#62c4b8', 'eased': '#e2b84a', 'pinned': '#d46ad8', 'invented': '#e8743b', 'terrain': '#8a8f7a',
       'clearance': '#e0505a', 'gradecap': '#a58bf0', 'junction': '#f2f2f2'}
CLS = {'motorway': '#e8574f', 'primary': '#f0a13c', 'secondary': '#e8d25a', 'residential': '#cfd3d8', 'footway': '#5cc8d8'}

def ground(x, z):
    u, v = (x - X0) / S, (z - Z0) / S
    return 8 + 6 * u + 3 * math.sin(v * 5) + 2 * math.cos(u * 7 + v * 3)

def rnd(a): return np.round(np.asarray(a, float), 2).tolist()

# roads: a small grid plus a curving road that bridges over the middle street
roads = []
def add(rid, name, cls, pts, bridge=None):
    P = np.array(pts, float); seg = np.linalg.norm(np.diff(P, axis=0), axis=1); L = seg.sum()
    s = np.arange(0, L, 5.0); cum = np.r_[0, np.cumsum(seg)]
    xz = np.stack([np.interp(s, cum, P[:, 0]), np.interp(s, cum, P[:, 1])], 1)
    g = np.array([ground(*p) for p in xz]); deck = np.zeros(len(s), int); final = g.copy()
    if bridge:
        a, b = bridge; m = (s > a) & (s < b); deck[m] = 1
        final = g + np.where(m, 6 * np.sin(np.clip((s - a) / (b - a), 0, 1) * math.pi), 0)
    roads.append(dict(id=rid, name=name, cls=cls, P=P, s=s, xz=xz, g=g, final=final, deck=deck))
for i, zz in enumerate([60, 200, 340, 480]):
    add(10 + i, f'{["W 10th", "W 11th", "W 12th", "W 13th"][i]} St', 'secondary' if i != 1 else 'primary', [[X0 + 20, Z0 + zz], [X0 + 580, Z0 + zz + 8 * i]])
for i, xx in enumerate([80, 300, 520]):
    add(20 + i, f'{["Hudson", "Greenwich", "Washington"][i]} St', 'residential', [[X0 + xx, Z0 + 20], [X0 + xx + 15, Z0 + 580]])
add(30, 'Riverside Viaduct', 'motorway', [[X0 + 30, Z0 + 560], [X0 + 200, Z0 + 420], [X0 + 330, Z0 + 260], [X0 + 470, Z0 + 140], [X0 + 590, Z0 + 40]], bridge=(170, 330))
add(40, 'Park path', 'footway', [[X0 + 380, Z0 + 380], [X0 + 430, Z0 + 420], [X0 + 470, Z0 + 400], [X0 + 520, Z0 + 450]])

def write(name, obj): (O / name).write_text(json.dumps(obj, separators=(',', ':')))

# --- stage 0: raw sources
write('osm.json', {'items': [{'id': f'w{r["id"]}', 'name': r['name'], 'road': r['id'], 'xz': rnd(r['P']), 'cat': r['cls']} for r in roads], 'cats': CLS})
pts_xz, pts_y, pts_c = [], [], []
for _ in range(40000):
    x, z = X0 + rng.uniform(0, S), Z0 + rng.uniform(0, S); pts_xz.append([x, z]); pts_y.append(ground(x, z) + rng.normal(0, 0.08))
    pts_c.append('ground')
for r in roads:
    for p, y, d in zip(r['xz'], r['final'], r['deck']):
        if rng.random() < 0.7:
            for _ in range(6):
                pts_xz.append([p[0] + rng.normal(0, 2), p[1] + rng.normal(0, 2)]); pts_y.append(y + rng.normal(0, 0.05)); pts_c.append('deck' if d else 'road')
write('scan.json', {'xz': rnd(pts_xz), 'y': rnd(pts_y), 'cat': pts_c, 'cats': {'ground': '#7d8794', 'road': '#4e9be6', 'deck': '#d46ad8'}})
N = 256; img = np.zeros((N, N, 3), np.uint8)
for j in range(N):
    for i in range(N):
        h = ground(X0 + (i + .5) / N * S, Z0 + (j + .5) / N * S); t = (h - 2) / 18
        img[j, i] = [int(40 + 150 * t), int(60 + 120 * t), int(90 + 60 * (1 - t))]
Image.fromarray(img).save(O / 'dem.png')
cov = np.zeros((N, N, 4), np.uint8)
for r in roads:
    for p in r['xz']:
        i, j = int((p[0] - X0) / S * N), int((p[1] - Z0) / S * N); cov[max(j - 2, 0):j + 3, max(i - 2, 0):i + 3] = [78, 155, 230, 200]
Image.fromarray(cov, 'RGBA').save(O / 'coverage.png')

# --- stage 1: levels from scan (per-vertex src cats, height whiskers)
lv, hw = [], []
for r in roads:
    src = np.where(rng.random(len(r['s'])) < 0.75, 'measured', 'eased'); r['src'] = src
    r['scan'] = np.where(src == 'measured', r['final'] + rng.normal(0, 0.15, len(r['s'])), np.nan)
    r['smooth'] = np.convolve(np.where(np.isnan(r['scan']), r['final'], r['scan']), np.ones(5) / 5, 'same'); r['smooth'][:2] = r['final'][:2]; r['smooth'][-2:] = r['final'][-2:]
    lv.append({'id': f'l{r["id"]}', 'name': r['name'], 'road': r['id'], 'xz': rnd(r['xz']), 'y': rnd(r['smooth'] + 0.1), 'cat': src.tolist()})
    for p, a, b in zip(r['xz'], r['scan'], r['smooth']):
        if not np.isnan(a) and abs(a - b) > 0.05:
            hw.append({'road': r['id'], 'from': rnd([p[0], a, p[1]]), 'to': rnd([p[0], b, p[1]]), 'd': round(abs(a - b), 2), 'rule': 'smooth'})
write('levels.json', {'items': lv, 'cats': {k: SRC[k] for k in ('measured', 'eased')}})
write('levels_moves.json', {'items': hw, 'rules': {'smooth': '#62c4b8'}})

# --- stage 2: solve (plan whiskers, grade ramp, fill polys)
pw, gr, polys = [], [], []
for r in roads:
    r['solved'] = r['smooth'] + np.where(r['deck'] == 1, 0.4, 0); r['junc'] = r['solved'].copy()
    ends = np.r_[0:3, len(r['s']) - 3:len(r['s'])]; r['junc'][ends] = r['final'][ends]
    r['src'] = np.where(r['deck'] == 1, 'clearance', r['src']).astype(object); r['src'][ends] = 'junction'
    grade = np.r_[np.diff(r['junc']) / np.maximum(np.diff(r['s']), .1), 0] * 100
    gr.append({'id': f'g{r["id"]}', 'name': r['name'], 'road': r['id'], 'xz': rnd(r['xz']), 'y': rnd(r['junc'] + 0.1), 'val': rnd(grade)})
    for k in range(0, len(r['s']), 3):
        d = abs(rng.normal(0, 0.4));
        if d < 0.05: continue
        ang = rng.uniform(0, 2 * math.pi); p = r['xz'][k]; y = r['junc'][k] + 0.2
        pw.append({'road': r['id'], 'from': rnd([p[0], y, p[1]]), 'to': rnd([p[0] + d * math.cos(ang), y, p[1] + d * math.sin(ang)]), 'd': round(d, 2),
                   'rule': 'snap-kerb' if d < 0.5 else ('centre-osm' if d < 1 else 'junction-merge')})
for k, (cx, cz) in enumerate([(300, 200), (80, 340), (520, 480)]):
    c = [X0 + cx, Z0 + cz]; R = 14
    ring = [[c[0] + R * math.cos(a), c[1] + R * math.sin(a)] for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
    polys.append({'id': f'j{k}', 'cat': 'invented', 'rings': [rnd(ring)]})
polys.append({'id': 'pin0', 'cat': 'pinned', 'rings': [rnd([[X0 + 400, Z0 + 100], [X0 + 460, Z0 + 100], [X0 + 460, Z0 + 160], [X0 + 400, Z0 + 160]]),
                                                     rnd([[X0 + 420, Z0 + 120], [X0 + 440, Z0 + 120], [X0 + 440, Z0 + 140], [X0 + 420, Z0 + 140]])]})
write('plan_moves.json', {'items': pw, 'rules': {'snap-kerb': '#4e9be6', 'centre-osm': '#e2b84a', 'junction-merge': '#e0505a'}})
write('grade.json', {'items': gr, 'unit': '%'})
write('fills.json', {'items': polys, 'cats': {'invented': SRC['invented'], 'pinned': SRC['pinned']}})

# --- stage 3: final mesh, heightfield with road corridors raised to the road levels
G = 220; xs = np.linspace(X0, X0 + S, G + 1); zs = np.linspace(Z0, Z0 + S, G + 1)
H = np.array([[ground(x, z) for x in xs] for z in zs]); CAT = np.full((G, G), 5, np.uint8)  # 5 terrain
for r in roads:
    for p, y, sc in zip(r['xz'], r['final'], r['src']):
        i, j = int((p[0] - X0) / S * G), int((p[1] - Z0) / S * G)
        H[max(j - 2, 0):j + 3, max(i - 2, 0):i + 3] = np.maximum(H[max(j - 2, 0):j + 3, max(i - 2, 0):i + 3], y)
        CAT[max(j - 2, 0):j + 2, max(i - 2, 0):i + 2] = {'measured': 0, 'eased': 2, 'clearance': 4, 'junction': 4}.get(sc, 1)
V = np.stack(np.meshgrid(xs, zs), -1).reshape(-1, 2); V = np.c_[V[:, 0], H.reshape(-1), V[:, 1]].astype(np.float32)
T, TC = [], []
for j in range(G):
    for i in range(G):
        a = j * (G + 1) + i; b, c, d = a + 1, a + G + 1, a + G + 2
        T += [[a, c, b], [b, c, d]]; TC += [CAT[j, i]] * 2
T = np.array(T, np.uint32); TC = np.array(TC, np.uint8)
V.tofile(O / 'mesh.f32'); T.tofile(O / 'mesh.u32'); TC.tofile(O / 'mesh.u8')
mc = {'0': ('measured', SRC['measured']), '1': ('smoothed', SRC['smoothed']), '2': ('eased', SRC['eased']), '3': ('pinned', SRC['pinned']),
      '4': ('invented', SRC['invented']), '5': ('terrain', SRC['terrain'])}
write('mesh.json', {'nv': len(V), 'nt': len(T), 'v': 'mesh.f32', 't': 'mesh.u32', 'tricat': 'mesh.u8', 'cats': {k: {'label': a, 'color': b} for k, (a, b) in mc.items()}})
write('centre.json', {'items': [{'id': f'c{r["id"]}', 'name': r['name'], 'road': r['id'], 'xz': rnd(r['xz'])} for r in roads], 'cats': {'centre': '#f2f2f2'}})

# --- roads.json
def nn(a): return [None if (x is None or (isinstance(x, float) and math.isnan(x))) else round(float(x), 2) for x in a]
RJ = []
for r in roads:
    n = len(r['s']); wl = np.full(n, 3.5 if r['cls'] != 'motorway' else 7.0); wr = wl.copy()
    RJ.append({'id': r['id'], 'name': r['name'], 'cls': r['cls'], 'wids': [1000 + r['id']], 's': rnd(r['s']), 'xz': rnd(r['xz']),
               'y': {'scan': nn(r['scan']), 'smoothed': nn(r['smooth']), 'solved': nn(r['solved']), 'junctions': nn(r['junc']), 'mesh': nn(r['final'] + rng.normal(0, .02, n))},
               'w': {'osm': {'L': rnd(wl), 'R': rnd(wr)}, 'mesh': {'L': rnd(wl + rng.normal(0, .3, n)), 'R': rnd(wr + rng.normal(0, .3, n))}},
               'src': [str(x) for x in r['src']], 'deck': r['deck'].tolist(), 'bounds': {'clear_max': rnd(r['g'] + 9) if r['deck'].any() else [None] * n}})
write('roads.json', {'roads': RJ,
    'series': {'scan': {'title': 'Scan samples', 'stage': 's1-levels', 'color': '#9aa4b0'}, 'smoothed': {'title': 'Smoothed', 'stage': 's1-levels', 'color': '#62c4b8'},
               'solved': {'title': 'Solved', 'stage': 's2-solve', 'color': '#e2b84a'}, 'junctions': {'title': 'After junctions', 'stage': 's2-solve', 'color': '#e8743b'},
               'mesh': {'title': 'Final mesh', 'stage': 's3-mesh', 'color': '#f2f2f2'}},
    'src': {k: {'label': k, 'color': SRC[k]} for k in ('measured', 'eased', 'pinned', 'clearance', 'gradecap', 'junction')}})

write('manifest.json', {'area': '_fixture', 'box': BOX, 'roads': 'roads.json', 'stages': [
    {'id': 's0-raw', 'title': 'Raw sources', 'script': 'rm9_points.py', 'what': 'Loads OpenStreetMap centre lines, the lidar scan points and the terrain model; nothing is changed yet.',
     'layers': [{'id': 'osm', 'title': 'OSM centre lines', 'type': 'lines', 'file': 'osm.json', 'on': True},
                {'id': 'scan', 'title': 'Lidar scan points', 'type': 'points', 'file': 'scan.json', 'on': True},
                {'id': 'dem', 'title': 'Terrain model (DEM)', 'type': 'image', 'file': 'dem.png', 'box': BOX, 'on': True, 'ramp': {'min': 2, 'max': 20, 'unit': 'm'}},
                {'id': 'cov', 'title': 'Scan coverage', 'type': 'image', 'file': 'coverage.png', 'box': BOX, 'on': False, 'legend': [{'label': 'scan hits a road', 'color': '#4e9be6'}]}]},
    {'id': 's1-levels', 'title': 'Levels from the scan', 'script': 'rm29_coverage.py', 'what': 'Reads the scan height under each road sample, smooths it, and eases across gaps where the scan saw nothing.',
     'layers': [{'id': 'levels', 'title': 'Road levels by source', 'type': 'lines', 'file': 'levels.json', 'on': True},
                {'id': 'hmoves', 'title': 'Height moves (smoothing)', 'type': 'whiskers', 'file': 'levels_moves.json', 'min': 0.05, 'on': True}]},
    {'id': 's2-solve', 'title': 'Solve and junctions', 'script': 'rm33_model.py', 'what': 'Fits each road to kerbs and the OSM line, caps grades, and merges levels where roads meet; fills junction pads.',
     'layers': [{'id': 'pmoves', 'title': 'Plan moves', 'type': 'whiskers', 'file': 'plan_moves.json', 'min': 0.05, 'on': True},
                {'id': 'grade', 'title': 'Grade', 'type': 'lines', 'file': 'grade.json', 'on': False},
                {'id': 'fills', 'title': 'Fills applied', 'type': 'polys', 'file': 'fills.json', 'on': True}]},
    {'id': 's3-mesh', 'title': 'Final mesh', 'script': 'net/build.py', 'what': 'Builds one surface from the solved roads and the terrain, coloured by where each triangle\'s height came from.',
     'layers': [{'id': 'mesh', 'title': 'Surface by source', 'type': 'mesh', 'file': 'mesh.json', 'on': True},
                {'id': 'centre', 'title': 'Centre lines', 'type': 'lines', 'file': 'centre.json', 'on': False}]}]})
print('wrote', O)
