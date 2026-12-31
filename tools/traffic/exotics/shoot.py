"""One supercar out of its free model, for tools/traffic/exotics.mjs (which says how to run the two): the skin of it that can be seen from outside, and pictures of it from the side, the top, the front and the back,
each straight on, which are what the thinned car wears. In the game's frame: metres, forward -z, up +y, standing on y = 0.
  Blender -b --factory-startup -P tools/traffic/exotics/shoot.py -- CAR MODEL.glb OUT_DIR
Writes OUT_DIR/CAR.json and CAR.bin: triangles (9 floats of corners, 9 of normals, a class, a wheel) and the pictures (float32 r g b, paint, depth a pixel)."""
import bpy, sys, json, struct, math, os, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
CAR, SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:3]; os.makedirs(OUT, exist_ok=True)
# front: which way (Blender's y) it faces. L: how long it really is. glass: its windows' materials (only over `sill` of its height: lower ones are the covers of its lamps, left out); drop: materials left out (cabins).
# wheels: what its wheels' objects are called or which materials they wear. paint: materials, or a hue (degrees, from .. to, and how saturated at least) that takes a car's own colour
SPEC = {
  'veyron': dict(front=-1, L=4.46, glass=['M_Glass_Hitam'], wheels=lambda o, m: int(o.split('_')[1]) >= 12, paint=['M_Metalic_Orange']),
  'aventador': dict(front=-1, L=4.84, glass=['Lamborginhi_glass_phong'], wheels=lambda o, m: o.startswith('Wheel'), hue=(25, 60, .45)),
  'countach': dict(front=1, L=4.3, glass=['GLASS'], drop=['Material.006'], wheels=lambda o, m: m in ('Material.012', 'Material.013', 'Material.014', 'Material.016', 'Material.017'), paint=['CARO']),
  'formula': dict(front=-1, L=4.84, glass=[], wheels=lambda o, m: int(o.split('_')[1]) >= 12),
  'koenig': dict(front=-1, L=4.75, glass=['lambert16SG'], drop=['lambert12SG', 'lambert13SG'], wheels=lambda o, m: o.startswith('its wheels'), loose=('lambert10SG', lambda lo, hi: min(abs(lo[0]), abs(hi[0])) > .85 and lo[0] * hi[0] > 0 and (-2.02 < lo[1] and hi[1] < -1.15 or 1.2 < lo[1] and hi[1] < 2.1)), hue=(-20, 14, .5)),
  'porsche': dict(front=-1, L=4.16, glass=['Porsche911_Windows'], wheels=lambda o, m: 'Wheel' in o, hue=(75, 180, .16)),
  'goblin': dict(front=1, L=4.6, glass=['car_glass'], drop=['car_shadow'], wheels=lambda o, m: 'wheel' in o, paint=['clearcoat'])}[CAR]
GLASS, OTHER, PAINT = 1, 0, 2; PXM = 260 # (pixels a metre here; the tile is made smaller)

# (paints of a kind Blender no longer reads: as plain ones)
b = open(SRC, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); old = False
for m in j['materials']:
    e = m.get('extensions', {}).pop('KHR_materials_pbrSpecularGlossiness', None)
    if e: old = True; m['pbrMetallicRoughness'] = {'baseColorFactor': e.get('diffuseFactor', [1, 1, 1, 1]), **({'baseColorTexture': e['diffuseTexture']} if 'diffuseTexture' in e else {})}
if old:
    for k in ('extensionsUsed', 'extensionsRequired'): j.pop(k, None)
    t = json.dumps(j).encode(); t += b' ' * (-len(t) % 4); r = b[20 + n:]; SRC = f'{OUT}/{CAR}_plain.glb'; open(SRC, 'wb').write(b'glTF' + struct.pack('<III', 2, 20 + len(t) + len(r), len(t)) + b'JSON' + t + r)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=SRC); S = bpy.context.scene

# (wheels in one object with the rest: its loose pieces that lie where a wheel is, as an object of their own)
if 'loose' in SPEC:
    import bmesh; mat, isit = SPEC['loose']; like = None
    for o in [o for o in S.objects if o.type == 'MESH' and o.data.materials[0].name == mat]:
        pts = np.array([o.matrix_world @ v.co for v in o.data.vertices]); par = list(range(len(pts))); at = {}
        def find(a):
            while par[a] != a: par[a] = par[par[a]]; a = par[a]
            return a
        for i, q in enumerate(pts): par[find(i)] = find(at.setdefault(tuple((q * 5000).round().astype(int)), i))
        for e in o.data.edges: par[find(e.vertices[0])] = find(e.vertices[1])
        root = np.array([find(i) for i in range(len(pts))]); wheel = np.zeros(len(pts), bool)
        for q in np.unique(root): wheel[root == q] = isit(pts[root == q].min(0), pts[root == q].max(0))
        two = o.copy(); two.data = o.data.copy(); S.collection.objects.link(two); two.name = 'its wheels' if like is None else 'its wheels.001'; like = two
        for ob, drop in ((o, True), (two, False)): bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(wheel == drop)[0]], context='VERTS'); bm.to_mesh(ob.data); bm.free()
    bpy.context.view_layer.update()

# ---- its triangles, in the game's frame
objs = [o for o in S.objects if o.type == 'MESH' and len(o.data.polygons) and o.data.materials and o.data.materials[0].name not in SPEC.get('drop', [])]
for o in [o for o in S.objects if o.type == 'MESH' and o not in objs]: bpy.data.objects.remove(o)
f = SPEC['front']; TURN = Matrix(((f, 0, 0, 0), (0, 0, 1, 0), (0, -f, 0, 0), (0, 0, 0, 1)))
P, N, K, W, who = [], [], [], [], []
for q, o in enumerate(objs):
    me = o.data; me.calc_loop_triangles(); M = TURN @ o.matrix_world; R = M.to_3x3().inverted().transposed(); mat = me.materials[0].name; wheel = SPEC['wheels'](o.name, mat)
    v = np.array([M @ x.co for x in me.vertices]); cn = np.array([R @ x.vector for x in me.corner_normals]); cn /= np.maximum(1e-9, np.linalg.norm(cn, axis=1))[:, None]
    tv = np.array([t.vertices for t in me.loop_triangles]); tl = np.array([t.loops for t in me.loop_triangles]); p, m = v[tv], cn[tl]
    if M.determinant() < 0: p, m = p[:, ::-1], m[:, ::-1]
    P.append(p); N.append(m); K += [GLASS if mat in SPEC['glass'] else OTHER] * len(p); W += [1 if wheel else 0] * len(p); who += [q] * len(p)
P = np.concatenate(P); N = np.concatenate(N); K = np.array(K); W = np.array(W); who = np.array(who)
lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); k = SPEC['L'] / (hi[2] - lo[2]); mid = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]); P = (P - mid) * k; lo, hi = (lo - mid) * k, (hi - mid) * k
FIT = Matrix.Scale(k, 4) @ Matrix.Translation(Vector(-mid)) @ TURN
sill = .55 * hi[1]; low = (K == GLASS) & (P[:, :, 1].mean(1) < sill); keep = ~low; print(CAR, 'size', (hi - lo).round(2), 'triangles', len(P), 'glass over its lamps', int(low.sum()))
P, N, K, W, who = P[keep], N[keep], K[keep], W[keep], who[keep]
# wheels: which of the four each of their triangles belongs to
c = P.mean(1); wheels = []; W = np.where(W == 1, 1 + (c[:, 0] > 0) * 1 + (c[:, 2] > 0) * 2, 0)
for w in range(1, 5): q = P[W == w].reshape(-1, 3); a, z = q.min(0), q.max(0); wheels.append([*((a + z) / 2).tolist(), float((z[1] - a[1]) / 2), float(z[0] - a[0])]); print('  wheel', [round(x, 2) for x in wheels[-1]])

# ---- what can be seen from outside, and from which of its sides
tree = BVHTree.FromPolygons([tuple(x) for x in P.reshape(-1, 3)], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(P))])
D = []; g = math.pi * (3 - math.sqrt(5))
for i in range(90): y = 1 - (i + .5) / 90 * 1.3; r = math.sqrt(max(0, 1 - y * y)); D.append(Vector((r * math.cos(g * i), y, r * math.sin(g * i))))
fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); area = np.linalg.norm(fn, axis=1); fn /= np.maximum(area, 1e-12)[:, None]; seen = np.zeros(len(P), bool); flip = np.zeros(len(P), bool)
for i in range(len(P)):
    if area[i] < 1e-9: continue
    m = Vector(fn[i]); hits = [0, 0]
    for u in ((1/3, 1/3), (.7, .15), (.15, .7), (.15, .15)):
        at = Vector(P[i, 0] * (1 - u[0] - u[1]) + P[i, 1] * u[0] + P[i, 2] * u[1])
        for d in D:
            s = m.dot(d)
            if abs(s) < .08 or hits[s < 0] > 3: continue
            if tree.ray_cast(at + d * .0015, d)[0] is None: hits[s < 0] += 1
        if max(hits) > 3: break
    seen[i] = max(hits) > 0; flip[i] = hits[1] > hits[0]
P[flip] = P[flip][:, ::-1]; N[flip] = N[flip][:, ::-1]; fn[flip] *= -1; back = (N * fn[:, None]).sum(2) < 0; N[back] *= -1
print('  seen', int(seen.sum()), 'turned round', int((flip & seen).sum()))

# ---- its pictures: what each paint is, unlit, darker where little light gets in; how much of it is the car's own colour; how far off
S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.use_denoising = False; S.cycles.max_bounces = 0; S.view_settings.view_transform = 'Raw'; S.render.film_transparent = True; S.cycles.transparent_max_bounces = 4
S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_depth = '32'; S.render.image_settings.color_mode = 'RGBA'
for m in bpy.data.materials:
    if not m.use_nodes: continue
    T = m.node_tree; pr = next((x for x in T.nodes if x.type == 'BSDF_PRINCIPLED'), None); out = next(x for x in T.nodes if x.type == 'OUTPUT_MATERIAL')
    if not pr: continue
    base, em = pr.inputs['Base Color'], T.nodes.new('ShaderNodeEmission'); em.name = 'shot'; ao = T.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .35 / k; ao.samples = 8; ao.name = 'shade'; mx = T.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = .8; mx.name = 'mix'
    glow = pr.inputs['Emission Color']; lit = pr.inputs['Emission Strength'].default_value > 0 and (glow.is_linked or max(glow.default_value[:3]) > .05); own = glow if lit and not base.is_linked else base
    if m.name in SPEC.get('paint', []): mx.inputs[6].default_value = (.5, .5, .5, 1)
    elif own.is_linked: T.links.new(own.links[0].from_socket, mx.inputs[6])
    else: mx.inputs[6].default_value = own.default_value
    T.links.new(ao.outputs['Color'], mx.inputs[7]); T.links.new(mx.outputs[2], em.inputs['Color']); T.links.new(em.outputs[0], out.inputs['Surface']); m['own'] = 1. if m.name in SPEC.get('paint', []) else 0.
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co
for o in objs: o.matrix_world = FIT @ o.matrix_world
isw = {o.name: SPEC['wheels'](o.name, o.data.materials[0].name) for o in objs}
for o in objs: # (the covers of its lamps are not in the picture; the windows are)
    if o.data.materials[0].name in SPEC['glass']:
        import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[x for x in bm.faces if (o.matrix_world @ x.calc_center_median()).y < sill], context='FACES'); bm.to_mesh(o.data); bm.free()
S.view_layers[0].use_pass_z = True; S.use_nodes = True; nt = S.node_tree; nt.nodes.clear(); rl = nt.nodes.new('CompositorNodeRLayers'); fo = nt.nodes.new('CompositorNodeOutputFile'); fo.base_path = OUT; fo.format.file_format = 'OPEN_EXR'; fo.format.color_depth = '32'; fo.file_slots.clear(); fo.file_slots.new(f'{CAR}_rgb_'); fo.file_slots.new(f'{CAR}_z_'); nt.links.new(rl.outputs['Image'], fo.inputs[0]); nt.links.new(rl.outputs['Depth'], fo.inputs[1])
def read(name, w, h):
    f = next(f'{OUT}/{x}' for x in sorted(os.listdir(OUT)) if x.startswith(name)); im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color'; a = np.empty(w * h * im.channels, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, im.channels)[::-1]; bpy.data.images.remove(im); os.remove(f); return a
def shoot(right, up, box, wheel=None):
    """box: middle, width, height (m), how far off the camera stands"""
    at, w, h, far = box; r, u = Vector(right), Vector(up); z = r.cross(u); co.matrix_world = Matrix(((r.x, u.x, z.x, 0), (r.y, u.y, z.y, 0), (r.z, u.z, z.z, 0), (0, 0, 0, 1))); co.location = Vector(at) + z * far; cam.ortho_scale = max(w, h); cam.clip_start = .001; cam.clip_end = far * 2 + 6
    S.render.resolution_x, S.render.resolution_y = X, Y = round(w * PXM), round(h * PXM); S.render.resolution_percentage = 100
    for o in objs: o.hide_render = isw[o.name] != (wheel is not None)
    out = []
    for what in ('rgb', 'own'):
        for m in bpy.data.materials:
            if 'own' not in m: continue
            T = m.node_tree; em = T.nodes['shot']
            if what == 'rgb': T.links.new(T.nodes['mix'].outputs[2], em.inputs['Color'])
            else: [T.links.remove(l) for l in list(em.inputs['Color'].links)]; em.inputs['Color'].default_value = (m['own'],) * 3 + (1,)
        S.cycles.samples = 24 if what == 'rgb' else 4; bpy.ops.render.render(); c = read(f'{CAR}_rgb_', X, Y); z = read(f'{CAR}_z_', X, Y); out.append((c, z))
    (c, z), (o, _) = out; a = c[:, :, 3:4]; return np.concatenate([c[:, :, :3] / np.maximum(a, 1e-3), np.clip(o[:, :, :1], 0, 1), np.where(a > .5, far - z[:, :, :1], -99)], 2).astype(np.float32)
H, HW, HL = hi[1], (hi[0] - lo[0]) / 2, (hi[2] - lo[2]) / 2; m = .02
# (a view's pixel is right, up of the middle of its box; its depth is along right x up, toward the camera, from that middle)
VIEWS = {'side': ((0, 0, -1), (0, 1, 0), ((0, H / 2, 0), 2 * HL + m, H + m, 9)), 'top': ((0, 0, -1), (-1, 0, 0), ((0, H / 2, 0), 2 * HL + m, 2 * HW + m, 9)),
         'front': ((-1, 0, 0), (0, 1, 0), ((0, H / 2, 0), 2 * HW + m, H + m, 9)), 'back': ((1, 0, 0), (0, 1, 0), ((0, H / 2, 0), 2 * HW + m, H + m, 9))}
shots, blobs, at = {}, [], 0
def put(a):
    global at
    a = np.ascontiguousarray(a); blobs.append(a.tobytes()); o = at; at += a.nbytes; return o
tri = np.concatenate([P.reshape(-1, 9), N.reshape(-1, 9), K[:, None], W[:, None]], 1).astype(np.float32)[seen]; head = dict(car=CAR, size=(hi - lo).tolist(), wheels=wheels, hue=SPEC.get('hue'), tris=len(tri), at=put(tri), shots={})
for name, (r, u, box) in VIEWS.items(): a = shoot(r, u, box); head['shots'][name] = dict(right=r, up=u, mid=box[0], w=box[1], h=box[2], X=a.shape[1], Y=a.shape[0], at=put(a))
if CAR == 'formula': a = shoot((0, 0, 1), (0, 1, 0), VIEWS['side'][2]); head['shots']['left'] = dict(right=(0, 0, 1), up=(0, 1, 0), mid=VIEWS['side'][2][0], w=VIEWS['side'][2][1], h=VIEWS['side'][2][2], X=a.shape[1], Y=a.shape[0], at=put(a)) # (it has writing on it)
for w in (2, 4): # (a wheel in front and one behind, as they are seen from the car's right, +x, like the side view)
    x, y, z, rad, _ = wheels[w - 1]
    a = shoot((0, 0, -1), (0, 1, 0), ((0, y, z), 2 * rad + m, 2 * rad + m, 9), w); head['shots'][f'wheel{w}'] = dict(mid=(0, y, z), w=2 * rad + m, h=2 * rad + m, X=a.shape[1], Y=a.shape[0], at=put(a))
open(f'{OUT}/{CAR}.json', 'w').write(json.dumps(head)); open(f'{OUT}/{CAR}.bin', 'wb').write(b''.join(blobs)); print(CAR, 'done')
