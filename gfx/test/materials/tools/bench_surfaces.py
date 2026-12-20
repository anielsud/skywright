#!/usr/bin/env python3
"""The per-surface pixel-cost bench's data (#642): one real triangle per street-level surface, from an exported snapshot.

The bench (gfx/test/bench_globals.html, the default suite "pixels") draws each surface full screen with Classic's real
program (the game's final GLSL, its captured uniform values and textures) and with the owned materials on the render
core. Both draw the same thing: one real triangle of the game's vertex data, its plane extended to fill the screen (the
page intersects the view's corner rays with the triangle's plane and extrapolates every vertex attribute linearly from
the triangle's three corners: positions, uvs and the road lines' u, v, dj are straight-line functions over a triangle,
per-face values stay what they are). This tool picks the triangles and writes them out:

  python3 gfx/test/materials/export_slice.py --port 9250 --poses eye     (the street-level snapshot, about 30 s)
  python3 gfx/test/materials/tools/road_records.py                       (the road records, 2 s)
  python3 gfx/test/materials/tools/bench_surfaces.py                     (-> snapshot/bench_eye.json, 1 s)

A triangle is the largest on screen in the snapshot's own camera among the draw's front-facing ones (instanced pieces:
one whose vertex stage is affine without the piece rotation and height shift, so the converter's world corners are
exact); roads pick by their record (one-mouth lines: form d reads no texel; a line whose nearest mouth changes: the
reads). Each surface lists its owned outputs (the bench's variants) and its view (how the page places the camera).

The hangar (#642 hangar pixel cost): its own snapshot (export_slice.py --hangar), surfaces picked by mesh name:

  python3 gfx/test/materials/export_slice.py --hangar --port 9260        (snapshot/hangar.json, about 30 s)
  python3 gfx/test/materials/tools/bench_surfaces.py --pose hangar       (-> snapshot/bench_hangar.json)
"""
import argparse, gzip, json, math, os, struct
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, '..', 'snapshot')
NP = {5126: np.float32, 5122: np.int16, 5120: np.int8, 5121: np.uint8, 5123: np.uint16, 5131: np.float16, 5124: np.int32, 5125: np.uint32}
NORM = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}

# the surfaces at street level: game family -> owned outputs (the first is today's default), view
SURFACES = [
    {'name': 'facade', 'label': 'building facade (merged walls)', 'family': 'bldg6qls2', 'owned': ['building_low'], 'view': {'kind': 'wall', 'dist': 12, 'yaw': 40, 'pitch': 12, 'eye': 2}},
    # (the merged walls' cut-out / damage twin, bldg6ql2, is not drawn at this pose: made from the snapshot's two programs, below)
    {'name': 'facade_dd', 'label': 'facade, cut-out / damage twin (bldg6ql2, rebuilt: see ql2())', 'family': 'bldg6qls2', 'owned': ['building_low_dd'], 'view': {'kind': 'wall', 'dist': 12, 'yaw': 40, 'pitch': 12, 'eye': 2}, 'twin': 'ql2'},
    {'name': 'road_d', 'label': 'street tarmac with markings (lines one-mouth: variables only, the game draws it with road_low_marks_vlp)', 'family': 'layoutRoad|true|groundFade', 'owned': ['road_low_marks', 'road_low_marks_vlp'], 'road': 'd0', 'view': {'kind': 'ground', 'eye': 2, 'far': 60, 'along': 'line'}},
    {'name': 'road_x', 'label': 'street tarmac with markings (a nearest mouth changes: reads)', 'family': 'layoutRoad|true|groundFade', 'owned': ['road_low_marks', 'road_low_marks_vlp'], 'road': 'reads', 'view': {'kind': 'ground', 'eye': 2, 'far': 60, 'along': 'line'}},
    {'name': 'road', 'label': 'street tarmac, no markings', 'family': 'layoutRoad|false', 'owned': ['road_low'], 'view': {'kind': 'ground', 'eye': 2, 'far': 60}},
    {'name': 'walk', 'label': 'pavement (layout sidewalk)', 'family': 'sidewalk3-lean|groundFade', 'owned': ['street_low_walkfade'], 'view': {'kind': 'ground', 'eye': 2, 'far': 60}},
    {'name': 'ground', 'label': 'layout ground (paving)', 'family': 'layoutGround', 'owned': ['terrain_low_rot'], 'view': {'kind': 'ground', 'eye': 2, 'far': 60}},
    {'name': 'terrain', 'label': 'terrain (near detail)', 'family': 'terrain3-detail-real-lean', 'owned': ['terrain_low'], 'view': {'kind': 'ground', 'eye': 2, 'far': 60}},
    {'name': 'tarmac', 'label': 'town street tarmac (tarmac4: lane loop)', 'family': 'tarmac4-us-lean|layout3', 'owned': ['street_low_tarmac'], 'view': {'kind': 'down', 'margin': 0.6},
     'set': {'layWin': [0, 0, 1, 0]}},  # (no layout cut: inside the layout window every tarmac4 cell is the layout's, so the town street itself)
]
# the hangar's screen-filling surfaces at Low (snapshot/hangar.json): by mesh (hangarEnv.js names), the label as the family
# (three's cache key names neither; the static counts' 'game:' key). The cladding: a wall triangle (normal within 20
# degrees of level) of the shell itself (inside: all corners within the shell's half extents + 1 m, hangarEnv.js HW, HD;
# not the buildings outside), the largest in world area (the shell's big triangles reach behind the snapshot's camera)
SURFACES_HANGAR = [
    {'name': 'hangar_floor', 'label': 'hangar floor (MeshStandardMaterial + patchFloor, SUN_BAKE)', 'mesh': 'env_floor', 'family': 'hangar floor (Low)', 'owned': ['hangar_low_floor'],
     'view': {'kind': 'ground', 'eye': 5, 'far': 40}},
    {'name': 'hangar_wall', 'label': 'hangar wall cladding (env_clad: MeshStandardMaterial, vertex colours, map + normalMap + roughnessMap)', 'mesh': 'env_clad', 'family': 'hangar cladding (Low)', 'owned': ['hangar_low'],
     'view': {'kind': 'wall', 'dist': 12, 'yaw': 40, 'pitch': 12, 'eye': 2}, 'vertical': True, 'inside': [49, 41]},
]


def load(pose):
    r = json.load(open(os.path.join(SNAP, pose + '.json')))
    b = gzip.decompress(open(os.path.join(SNAP, r['bin'] + '.gz'), 'rb').read())
    bufs = {e['id']: b[e['off']:e['off'] + e['bytes']] for e in r['buffers']}
    for t in r['textures']: pass
    return r, bufs


def elem(bufs, b, i):
    """element i of a binding as the shader sees it (floats)"""
    if 'constant' in b: return [float(x) for x in b['constant'][:4]]
    T = NP[b['type']]; n = np.dtype(T).itemsize; st = b['stride'] or b['size'] * n
    raw = bufs[b['buf']][b['offset'] + i * st: b['offset'] + i * st + b['size'] * n]
    v = np.frombuffer(raw, T).astype(np.float64)
    if b['normalized'] and b['type'] in NORM: v = np.maximum(-1.0, v / NORM[b['type']])
    return [float(x) for x in v]


def tris(bufs, d):
    if d['kind'] == 'arrays': return np.arange(d['offset'], d['offset'] + d['count'], dtype=np.int64).reshape(-1, 3)  # (non-indexed: the hangar's merged batches)
    it = {5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[d['indexType']]
    return np.frombuffer(bufs[d['elem']], it)[d['offset'] // np.dtype(it).itemsize:][:d['count']].astype(np.int64).reshape(-1, 3)


def mat(a): return np.array(a, np.float64).reshape(4, 4).T


def pick(r, bufs, d, ok=lambda t, vs, k: True, onscreen=True):
    """the draw's front-facing triangle with the largest area on screen in the snapshot camera (all corners in front);
    onscreen False: the largest in world area (a draw the snapshot's camera does not see)"""
    M = mat(r['meshes'][d['mesh']]['matrixWorld']); V = mat(r['camera']['matrixWorldInverse']); P = mat(r['camera']['projection'])
    inst = r['meshes'][d['mesh']]['instanced']
    best = None
    I = tris(bufs, d)
    nv = int(I.max()) + 1
    pos = np.array([elem(bufs, d['vao']['position'], i)[:3] for i in range(nv)])
    ninst = max(1, d['inst']) if inst else 1
    for k in range(ninst):
        IM = mat([elem(bufs, d['vao'][f'instanceMatrix#{c}'], k) for c in range(4)]) if inst else np.eye(4)  # (columns)
        p2 = pos
        if inst:
            IM = np.array([elem(bufs, d['vao'][f'instanceMatrix#{c}'], k) for c in range(4)]).T
            if 'fv' in d['vao']:  # (building_low.mat's FACADE_INSTANCED vertex stage: the piece rotation and the height shift)
                fS = np.linalg.norm(IM[:3, :3], axis=0); fl = elem(bufs, d['vao']['fl'], k)[0]; p2 = pos.copy()
                for v in range(nv):
                    fv = elem(bufs, d['vao']['fv'], v); fe = elem(bufs, d['vao']['fe'], v)
                    p2[v, 1] += (fe[0] + fe[1] * fl) / fS[1]
                    if fv[3] > 0.5:
                        a0 = IM[[0, 2], 0] / np.linalg.norm(IM[[0, 2], 0]); a2 = IM[[0, 2], 2] / np.linalg.norm(IM[[0, 2], 2]); w = p2[v, [0, 2]].copy()
                        p2[v, 0] = w @ a0; p2[v, 2] = w @ a2
        W = (np.c_[p2, np.ones(nv)] @ (M @ IM).T)[:, :3]
        C = np.c_[W, np.ones(nv)] @ (P @ V).T
        cam = np.array(r['camera']['position'])
        for t, vs in enumerate(I):
            c = C[vs]; w = W[vs]; n = np.cross(w[1] - w[0], w[2] - w[0])
            if np.linalg.norm(n) < 1e-6: continue
            if onscreen:
                if (c[:, 3] < 0.3).any(): continue
                ndc = c[:, :2] / c[:, 3:4]
                cen = ndc.mean(0)
                if abs(cen[0]) > 1 or abs(cen[1]) > 1: continue
                a = 0.5 * ((ndc[1, 0] - ndc[0, 0]) * (ndc[2, 1] - ndc[0, 1]) - (ndc[2, 0] - ndc[0, 0]) * (ndc[1, 1] - ndc[0, 1]))
                if d['material']['side'] == 0 and a <= 0: continue
            else: a = 0.5 * np.linalg.norm(n)
            if not ok(t, vs, k): continue
            area = abs(a)
            if best is None or area > best[0]: best = (area, t, [int(x) for x in vs], k, W[vs].tolist())
    return best


def surface(r, bufs, roads, S):
    fam = S['family']
    draws = [(i, d) for i, d in enumerate(r['draws']) if (r['meshes'][d['mesh']]['name'] == S['mesh'] if S.get('mesh') else d['family'] == fam)]
    if not draws: return None
    rd = None
    best = None
    for di, d in draws:
        ok = lambda t, vs, k: True
        if S.get('vertical'):
            P = np.array([elem(bufs, d['vao']['position'], v)[:3] for v in range(int(tris(bufs, d).max()) + 1)]); M3 = mat(r['meshes'][d['mesh']]['matrixWorld'])[:3, :3]
            def ok(t, vs, k, P=P, M3=M3, inside=S.get('inside')):
                n = np.cross(M3 @ (P[vs[1]] - P[vs[0]]), M3 @ (P[vs[2]] - P[vs[0]]))
                if inside and not all(abs(P[v][0]) <= inside[0] and abs(P[v][2]) <= inside[1] for v in vs): return False
                return abs(n[1]) < math.sin(math.radians(20)) * np.linalg.norm(n)
        if S.get('road'):
            e = roads['draws'].get(str(di))
            if not e: continue
            red = e['reduced']; rid = roads['_bin_rid'](red); ix = roads['_bin_ix'](red); T = roads['_bin_tab'](red)
            def ok(t, vs, k, rid=rid, ix=ix, T=T, red=red):
                q = int(rid[ix[t][0]]); rec = T[q // 102, (q % 102) * 20:(q % 102) * 20 + 20]
                live = [i for i in range(4) if rec[i][0] > 0]
                if not live: return False
                one = all(rec[i][1] >= 512 for i in live)
                return (one and len(live) <= 2) if S['road'] == 'd0' else (not one)
        if fam.startswith('bldg6') and r['meshes'][d['mesh']]['instanced']:
            def ok(t, vs, k, d=d):  # (fv, fe the same at the 3 corners: the piece's vertex stage is affine over the triangle)
                return all(elem(bufs, d['vao']['fv'], v) == elem(bufs, d['vao']['fv'], vs[0]) and elem(bufs, d['vao']['fe'], v) == elem(bufs, d['vao']['fe'], vs[0]) for v in vs)
        b = pick(r, bufs, d, ok, onscreen=not S.get('inside'))
        if b and (best is None or b[0] > best[0][0]): best = (b, di, d)
    if not best and not S.get('road'):
        for di, d in draws:
            aff = lambda t, vs, k, d=d: all(elem(bufs, d['vao']['fv'], v) == elem(bufs, d['vao']['fv'], vs[0]) and elem(bufs, d['vao']['fe'], v) == elem(bufs, d['vao']['fe'], vs[0]) for v in vs)
            b = pick(r, bufs, d, aff if 'fv' in d['vao'] else (lambda t, vs, k: True), onscreen=False)
            if b and (best is None or b[0] > best[0][0]): best = (b, di, d)
        if best: S = {**S, 'offscreen': True}
    if not best: return None
    (area, t, vs, k, world), di, d = best
    inst = r['meshes'][d['mesh']]['instanced']
    attrs = {}
    for name, b in d['vao'].items():
        if '#' in name: continue
        if inst and b.get('divisor'): continue
        attrs[name] = {'size': len(elem(bufs, b, 0)) if 'constant' not in b else 4, 'constant': 'constant' in b, 'values': [elem(bufs, b, v) for v in vs], 'integer': bool(b.get('integer'))}
    out = {k2: v for k2, v in S.items() if k2 != 'set'}
    out.update(draw=di, prog=d['prog'], tri=t, screenArea=round(area, 4), side=d['material']['side'], polygonOffset=d['material']['polygonOffset'],
               uniforms={**d['uniforms'], **S.get('set', {})}, textures=d['textures'], attrs=attrs, world=world, instanced=bool(inst),
               matrixWorld=r['meshes'][d['mesh']]['matrixWorld'])
    if inst:
        out['instance'] = {name: elem(bufs, b, k) for name, b in d['vao'].items() if b.get('divisor') or '#' in name}
    if S.get('road'):
        e = roads['draws'][str(di)]
        for form in ('reduced', 'full'):
            red = e[form]; rid = roads['_bin_rid'](red); ix = roads['_bin_ix'](red); T = roads['_bin_tab'](red)
            q = int(rid[ix[t][0]]); out['rec_' + form] = T[q // 102, (q % 102) * 20:(q % 102) * 20 + 20].astype(float).round(7).tolist()
    # bytes per vertex, Classic: the game's bindings (per-vertex only)
    out['classicBytesPerVertex'] = sum((0 if 'constant' in b else b['size'] * np.dtype(NP[b['type']]).itemsize) for nm, b in d['vao'].items() if not b.get('divisor'))
    return out


def ql2(r, s, progs):
    """Classic's bldg6ql2 (the merged walls' cut-out / damage twin, buildings.js useSolid) from the snapshot's programs: the
    game makes the twins from one shader, ql2 = the solid program's (bldg6qls2) vertex stage without BLD_PACK (the packed
    atlas) and the cut piece program's (bldg6ql2f) fragment stage (USE_ALPHATEST, the damage carving; its fragment stage
    has no instancing code), with the cut material's atlas, tData, tDmg and alpha test on the solid draw's other values"""
    solid = next(d for d in r['draws'] if d['family'] == 'bldg6qls2'); cut = next(d for d in r['draws'] if d['family'] == 'bldg6ql2f')
    vs = r['programs'][solid['prog']]['vs'].replace('#define BLD_PACK \n', '').replace('#define BLD_PACK\n', '')
    assert '#define BLD_PACK' not in vs
    progs['ql2'] = {'vs': vs, 'fs': r['programs'][cut['prog']]['fs'], 'attributes': r['programs'][solid['prog']]['attributes'], 'uniforms': [], 'rebuilt': 'bldg6qls2 vertex stage without BLD_PACK + bldg6ql2f fragment stage'}
    s['prog'] = 'ql2'; s['family'] = 'bldg6ql2 (rebuilt)'
    s['uniforms'] = {**s['uniforms'], 'alphaTest': cut['uniforms'].get('alphaTest', 0.5)}
    s['textures'] = {**s['textures'], 'map': cut['textures']['map'], 'tData': cut['textures']['tData'], 'tDmg': cut['textures']['tDmg']}


def main(a):
    r, bufs = load(a.pose)
    roads = None
    p = os.path.join(SNAP, f'roads_{a.pose}.json')
    if os.path.exists(p):
        roads = json.load(open(p)); rb = gzip.decompress(open(os.path.join(SNAP, f'roads_{a.pose}.bin.gz'), 'rb').read())
        roads['_bin_rid'] = lambda e: np.frombuffer(rb, np.float32, e['verts'], e['rid'])
        roads['_bin_ix'] = lambda e: np.frombuffer(rb, np.uint32, e['indexCount'], e['index']).reshape(-1, 3)
        roads['_bin_tab'] = lambda e: np.frombuffer(rb, np.float32, e['tex'][0] * e['tex'][1] * 4, e['table']).reshape(e['tex'][1], e['tex'][0], 4)
    out = []
    for S in (SURFACES_HANGAR if a.pose == 'hangar' else SURFACES):
        if S.get('road') and not roads: print(f"{S['name']}: no road records (run tools/road_records.py)"); continue
        s = surface(r, bufs, roads, S)
        if not s: print(f"{S['name']}: {S.get('mesh') or S['family']} not in the snapshot"); continue
        if S.get('mesh'): s['gameFamily'] = r['draws'][s['draw']]['family']
        print(f"{S['name']}: draw {s['draw']} prog {s['prog']} tri {s['tri']} screen area {s['screenArea']} (NDC units), Classic {s['classicBytesPerVertex']} B/vertex")
        out.append(s)
    extra_progs = {}
    for s in out:
        if s.get('twin') == 'ql2': ql2(r, s, extra_progs)
    used = sorted({t for s in out for t in s['textures'].values() if t is not None})
    progs = sorted({s['prog'] for s in out if isinstance(s['prog'], int)})
    P = {str(p): {k: r['programs'][p][k] for k in ('vs', 'fs', 'attributes', 'uniforms')} for p in progs}; P.update(extra_progs)
    res = {'pose': a.pose, 'camera': {k: r['camera'][k] for k in ('fov', 'near', 'far', 'position', 'matrixWorldInverse')}, 'gameCanvas': r['canvas'],
           'clear': r['clear'], 'programs': P,
           'textures': [t for t in r['textures'] if t['id'] in used], 'surfaces': out}
    json.dump(res, open(os.path.join(SNAP, f'bench_{a.pose}.json'), 'w'), separators=(',', ':'))
    print(f"wrote snapshot/bench_{a.pose}.json: {len(out)} surfaces, {len(progs)} programs, {len(used)} textures")


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--pose', default='eye')
    main(ap.parse_args())
