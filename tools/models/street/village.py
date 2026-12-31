"""The things of a mountain village (alp.py paints their signs and says what they are), built in Blender: scans and photographs of wood, stone, metal and cloth by Poly Haven (CC0), and what they have no scan of modelled with
rounded edges in the same photographs. All of it is lit by an even sky, dirtied near the ground, and baked onto one picture; leaves and blossoms are pieces of their own that share small pictures in its corner.

  Blender -b --factory-startup --python village.py -- SOURCES SIGNS OUT.glb OUT.png [SIZE] [LOOK.png]

Blender's axes: x along the road, +y to the road, z up (as glTF has it: +z away from the road)."""
import bpy, bmesh, sys, os, math, random
from mathutils import Vector, Matrix, noise
import numpy as np
A = sys.argv[sys.argv.index('--') + 1:]; SRC, SIGNS, GLB, PNG = A[:4]; SIZE = int(A[4]) if len(A) > 4 else 2048; LOOK = A[5] if len(A) > 5 else ''
bpy.ops.wm.read_factory_settings(use_empty=True); C = bpy.context; D = bpy.data; R = random.Random(4); THINGS = {}; FINE = {}
LEAF = .125  # the share of the picture's side that a tile of leaves or blossoms takes; five of them along its upper edge

# ---- what things are made of
def lin(h): return [((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in ((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255)]
MATS = {}; PLAIN = ('terry_cloth', 'granular_concrete', 'fine_grained_wood')  # (only their light and dark is used)
def photo(name, tint=None, wide=1., mix=1., contrast=1.):
    """a photograph, `wide` m across; tint: its mean becomes this colour, by mix"""
    key = f'{name}.{tint}.{mix}.{contrast}'
    if key in MATS: return MATS[key]
    f = f'{SRC}/t/{name}_Diffuse.jpg'; im = D.images.load(f if os.path.exists(f) else f'{SIGNS}/{name}.png'); m = D.materials.new(key); m.use_nodes = True; T = m.node_tree; T.nodes.clear(); t = T.nodes.new('ShaderNodeTexImage'); t.image = im; t['wide'] = wide; col = t.outputs[0]
    if tint is not None:
        s = D.images.load(f, check_existing=False); s.scale(32, 32); a = np.array(s.pixels[:]).reshape(-1, 4)[:, :3]; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).mean(0); D.images.remove(s); want = lin(tint)
        flat = name in PLAIN; lum = float(a @ np.array((.3, .59, .11)))
        if flat: b_ = T.nodes.new('ShaderNodeVectorMath'); b_.operation = 'DOT_PRODUCT'; T.links.new(col, b_.inputs[0]); b_.inputs[1].default_value = (.3, .59, .11); col = b_.outputs['Value']; a = np.array([lum] * 3)
        k = [w / max(1e-3, v) * mix + 1 - mix for w, v in zip(want, a)]; q = T.nodes.new('ShaderNodeVectorMath'); q.operation = 'MULTIPLY'; T.links.new(col, q.inputs[0]); q.inputs[1].default_value = k; col = q.outputs[0]
        if contrast != 1: g = T.nodes.new('ShaderNodeVectorMath'); g.operation = 'SUBTRACT'; T.links.new(col, g.inputs[0]); g.inputs[1].default_value = want; h = T.nodes.new('ShaderNodeVectorMath'); h.operation = 'MULTIPLY_ADD'; T.links.new(g.outputs[0], h.inputs[0]); h.inputs[1].default_value = [contrast] * 3; h.inputs[2].default_value = want; col = h.outputs[0]
    b = T.nodes.new('ShaderNodeBsdfPrincipled'); T.links.new(col, b.inputs['Base Color']); o = T.nodes.new('ShaderNodeOutputMaterial'); T.links.new(b.outputs[0], o.inputs[0]); m['wide'] = wide; MATS[key] = m; return m
OAK = lambda: photo('rough_wood', 0x9a7550, .8, .8)          # planks in the weather
GREYWOOD = lambda: photo('rough_wood', None, .9)
PINE = lambda: photo('weathered_brown_planks', 0xa0764c, 1.2, .7)
STONE = lambda: photo('granular_concrete', 0x8f8a80, .5, contrast=1.5)
CONC = lambda: photo('granular_concrete', 0xa8a39a, .6, contrast=1.2)
PAINT = lambda c: photo('granular_concrete', c, 1.6, contrast=.28)
STEEL = lambda c=0x8d9194: photo('fine_grained_wood', c, .9, contrast=.35)
CLOTH = lambda c: photo('terry_cloth', c, .35, contrast=.8)
def ends():
    """a split log's end: rings, cracks, each of its own brown"""
    if 'ends' in MATS: return MATS['ends']
    m = D.materials.new('ends'); m.use_nodes = True; T = m.node_tree; T.nodes.clear(); N = T.nodes.new; L = T.links.new; uv = N('ShaderNodeUVMap'); uv.uv_map = 'uv'; w = N('ShaderNodeTexWave'); w.wave_type = 'RINGS'; w.rings_direction = 'Z'; w.inputs['Scale'].default_value = 17; w.inputs['Distortion'].default_value = 2.2; w.inputs['Detail'].default_value = 3; w.inputs['Detail Scale'].default_value = 1.5; L(uv.outputs[0], w.inputs[0])
    n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 45; n.inputs['Detail'].default_value = 8; L(uv.outputs[0], n.inputs[0]); c = N('ShaderNodeVertexColor'); c.layer_name = 'own'; r = N('ShaderNodeMixRGB'); r.blend_type = 'MULTIPLY'; r.inputs[0].default_value = .6; L(c.outputs[0], r.inputs[1]); L(w.outputs[0], r.inputs[2]); q = N('ShaderNodeMixRGB'); q.blend_type = 'MULTIPLY'; q.inputs[0].default_value = .75; L(r.outputs[0], q.inputs[1]); L(n.outputs[0], q.inputs[2]); g = N('ShaderNodeGamma'); g.inputs[1].default_value = .8; L(q.outputs[0], g.inputs[0]); b = N('ShaderNodeBsdfPrincipled'); L(g.outputs[0], b.inputs['Base Color']); o = N('ShaderNodeOutputMaterial'); L(b.outputs[0], o.inputs[0]); m['wide'] = 1; MATS['ends'] = m; return m

# ---- pieces: each a mesh with its photograph's places on it ('uv', in m, the grain along its longest side)
def done(bm, mat, name='p', at=(0, 0, 0), turn=None, grain=None, smooth=40, mapped=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); uv = bm.loops.layers.uv.verify(); w = mat['wide']; off = Vector((R.random(), R.random()))
    if not mapped:
        P = [v.co for v in bm.verts]; span = [max(p[k] for p in P) - min(p[k] for p in P) for k in range(3)]; g = span.index(max(span)) if grain is None else grain; ROUGH_UP = 'rough_wood' in mat.name or 'weathered_planks' in mat.name
        for f in bm.faces:
            n = f.normal; k = max(range(3), key=lambda i: abs(n[i]) + (.0 if i != g else -.05)); ax = [i for i in range(3) if i != k]
            along = g if g in ax else ax[0]; cross = next(i for i in ax if i != along)
            for l in f.loops: a, b = l.vert.co[along] / w + off.x, l.vert.co[cross] / w + off.y; l[uv].uv = (b, a) if ROUGH_UP else (a, b)
    me = D.meshes.new(name); bm.to_mesh(me); bm.free(); me.uv_layers[0].name = 'uv'; me.materials.append(mat); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth)); o = D.objects.new(name, me); C.collection.objects.link(o)
    M = Matrix.Translation(at) @ (turn.to_4x4() if turn else Matrix()); me.transform(M); return o
def rot(x=0, y=0, z=0): return Matrix.Rotation(z, 3, 'Z') @ Matrix.Rotation(y, 3, 'Y') @ Matrix.Rotation(x, 3, 'X')
def box(sx, sy, sz, at, mat, r=.008, turn=None, seg=1, bend=0., grain=None):
    """a block, its edges rounded; bend: how crooked wood is, m"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))) for v in bm.verts]
    if r: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(r, .45 * min(sx, sy, sz)), segments=seg, affect='EDGES', profile=.5)
    if bend: s = Vector((R.random() * 9, R.random() * 9, 0)); [setattr(v, 'co', v.co + Vector([bend * noise.noise(v.co * 3 + s + Vector((k * 5, 0, 0))) for k in range(3)])) for v in bm.verts]
    return done(bm, mat, at=at, turn=turn, grain=grain)
def lathe(prof, mat, n=20, at=(0, 0, 0), wobble=0., smooth=40, turn=None):
    """prof: (r, z) from below"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.verify(); w = mat['wide']; rows = [[bm.verts.new((r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), z)) for k in range(n)] if r > 1e-4 else [bm.verts.new((0, 0, z))] for r, z in prof]; L = 0; u0 = R.random()
    for (a, b), (p, q) in zip(zip(rows, rows[1:]), zip(prof, prof[1:])):
        L1 = L + math.hypot(q[0] - p[0], q[1] - p[1]); rr = max(p[0], q[0], .02)
        for k in range(n):
            j = (k + 1) % n; vs = [(a[k % len(a)], k, L), (a[j % len(a)], k + 1, L), (b[j % len(b)], k + 1, L1), (b[k % len(b)], k, L1)]; seen, use = set(), []
            for v in vs:
                if v[0] not in seen: seen.add(v[0]); use.append(v)
            if len(use) < 3: continue
            f = bm.faces.new([v[0] for v in use]); [setattr(l[uv], 'uv', (u0 + v[1] / n * 2 * math.pi * rr / w, v[2] / w)) for l, v in zip(f.loops, use)]
        L = L1
    if wobble: s = Vector((R.random() * 9,) * 3); [setattr(v, 'co', v.co + v.normal * 0 + Vector([wobble * noise.noise(v.co * 4 + s + Vector((k * 5, 0, 0))) for k in range(3)])) for v in bm.verts]
    return done(bm, mat, at=at, turn=turn, smooth=smooth, mapped=True)
def rod(a, b, r, mat, n=8, r2=None):
    a, b = Vector(a), Vector(b); d = b - a; return lathe([(0, 0), (r, 0), (r if r2 is None else r2, d.length), (0, d.length)], mat, n, at=a, turn=d.to_track_quat('Z', 'Y').to_matrix())
def sign(name, w, h, at, turn=None, thick=.012, pts=None, r=.02, back=None, both=False, frame=0x8d9194):
    """a painted plate facing the road (+y); its outline pts, or a rounded rectangle; both: painted behind too"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.verify()
    if pts is None: pts = [(sx * (w / 2 - r) + r * math.cos(t) * 1., sz * (h / 2 - r) + r * math.sin(t)) for sx, sz, t0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for t in (math.radians(t0 + q) for q in (0, 45, 90))]
    M = [photo(name, wide=1), photo(back, wide=1) if back else STEEL(frame)]; F = [bm.verts.new((x, thick / 2, z)) for x, z in pts]; B = [bm.verts.new((x, -thick / 2, z)) for x, z in pts]; f = bm.faces.new(F); f.normal_update()
    U = lambda x, z, s=-1: (.5 + s * x / w, .5 + z / h); [setattr(l[uv], 'uv', U(l.vert.co.x, l.vert.co.z)) for l in f.loops]; g = bm.faces.new(B[::-1]); [setattr(l[uv], 'uv', U(l.vert.co.x, l.vert.co.z, 1)) for l in g.loops]; g.material_index = 0 if both else 1
    for k in range(len(pts)): j = (k + 1) % len(pts); e = bm.faces.new((F[k], B[k], B[j], F[j])); e.material_index = 1; [setattr(l[uv], 'uv', (.02 * i, .3)) for i, l in enumerate(e.loops)]
    o = done(bm, M[0], at=at, turn=turn, mapped=True, smooth=30); o.data.materials.append(M[1]); return o
def scan(name, want=None, ratio=.2, only=None, at=(0, 0, 0), turn=None, scale=1., cut=None):
    """a scan, made light"""
    had = set(D.objects); bpy.ops.import_scene.gltf(filepath=f'{SRC}/m/{name}/{name}.gltf'); O = [o for o in D.objects if o not in had]; out = []
    for o in O:
        if o.type != 'MESH' or (only and not any(q in o.name for q in only)): continue
        me = o.data.copy(); me.transform(o.matrix_world); q = D.objects.new(name, me); C.collection.objects.link(q); d = q.modifiers.new('d', 'DECIMATE'); d.ratio = ratio if not isinstance(ratio, dict) else next((v for k, v in ratio.items() if k in o.name), .2); w = q.modifiers.new('w', 'WELD'); w.merge_threshold = .0004; q.modifiers.move(1, 0); C.view_layer.update()
        n = D.meshes.new_from_object(q.evaluated_get(C.evaluated_depsgraph_get())); D.objects.remove(q); [n.uv_layers.remove(u) for u in list(n.uv_layers)[1:]]; n.uv_layers[0].name = 'uv'; [n.color_attributes.remove(c) for c in list(n.color_attributes)]; n.transform(Matrix.Translation(at) @ (turn.to_4x4() if turn else Matrix()) @ Matrix.Scale(scale, 4)); n.shade_smooth(); n.set_sharp_from_angle(angle=math.radians(42)); p = D.objects.new(name, n); C.collection.objects.link(p); out.append(p)
    for o in O: D.objects.remove(o)
    return out

# ---- leaves and blossoms: pieces with small pictures of their own (alp.py's 'leaf0' to 'leaf2', 'bloom0', 'bloom1'), how dark each is in its corners' colour
class Leaves:
    def __init__(s): s.P, s.F, s.U, s.K, s.N = [], [], [], [], []
    def fan(s, at, nrm, r, tile, lit, n=6, cup=.2, spin=None, flat=1.):
        """a round leaf, or a head of blossoms seen from without, its middle in or out by cup"""
        nrm = Vector(nrm).normalized(); a = nrm.orthogonal().normalized(); b = nrm.cross(a); t0 = R.random() * 6.28 if spin is None else spin; c = len(s.P); at = Vector(at); s.P.append(at - nrm * r * cup); s.N.append(nrm); s.K.append(lit * .8); uv = [(.5, .5)]
        for k in range(n): t = t0 + 2 * math.pi * k / n; q = r * R.uniform(.9, 1.08); d = a * math.cos(t) + b * math.sin(t) * flat; s.P.append(at + d * q); s.N.append((nrm + d * .35).normalized()); s.K.append(lit); uv.append((.5 + .47 * math.cos(t - t0), .5 + .47 * math.sin(t - t0)))
        for k in range(n): s.F.append((c, c + 1 + k, c + 1 + (k + 1) % n)); s.U.append([((tile + uv[i][0]) * LEAF, 1 - LEAF + uv[i][1] * LEAF) for i in (0, 1 + k, 1 + (k + 1) % n)])
    def head(s, at, up, r, tile, lit):
        """an umbel: a lumpy dome of blossoms"""
        up = Vector(up).normalized(); a = up.orthogonal().normalized(); b = up.cross(a); at = Vector(at); c = len(s.P); s.P.append(at + up * r * .75); s.N.append(up); s.K.append(lit); uv = [(.5, .5)]
        for row, (h, w, n) in enumerate(((.42, .72, 5), (-.25, 1., 7))):
            for k in range(n): t = 2 * math.pi * (k + row * .5) / n; q = R.uniform(.82, 1.15); d = a * math.cos(t) + b * math.sin(t); s.P.append(at + (d * w * q + up * h * R.uniform(.7, 1.3)) * r); s.N.append((up * (.8 - row * .7) + d).normalized()); s.K.append(lit * (.95 - row * .3)); uv.append((.5 + (.27 + row * .2) * math.cos(t), .5 + (.27 + row * .2) * math.sin(t)))
        T = [(0, 1 + k, 1 + (k + 1) % 5) for k in range(5)]
        i = j = 0
        while i < 5 or j < 7:
            p, q = 1 + i % 5, 6 + j % 7
            if j >= 7 or (i < 5 and (i + 1) / 5 < (j + 1) / 7 + .01): T.append((p, q, 1 + (i + 1) % 5)); i += 1
            else: T.append((p, q, 6 + (j + 1) % 7)); j += 1
        for f in T: s.F.append(tuple(c + v for v in f)); s.U.append([((tile + uv[v][0]) * LEAF, 1 - LEAF + uv[v][1] * LEAF) for v in f])
    def bush(s, x, y, z, rx, ry, rz, leaves, heads, bloom=(3, 3, 3, 4), droop=.35, size=.052):
        """a clump of geraniums: leaves all over a cushion, the deeper the darker, heads of blossom standing out of it"""
        c = len(s.P); rows = [(.0, .8)] + [(math.cos(a), math.sin(a)) for a in (.9, .35, -.35)]  # (its heart, dark: nobody looks through it)
        for j, (w, h) in enumerate(rows):
            for k in range(7): t = 2 * math.pi * k / 7; s.P.append(Vector((x + rx * .8 * w * math.cos(t), y + ry * .8 * w * math.sin(t), z + rz * .8 * h))); s.N.append(Vector((math.cos(t) * w, math.sin(t) * w, .6)).normalized()); s.K.append(.34)
        for j in range(3):
            for k in range(7): a_, b_ = c + j * 7 + k, c + j * 7 + (k + 1) % 7; e_, f_ = a_ + 7, b_ + 7; [(s.F.append(q), s.U.append([((.3 + .1 * i) * LEAF, 1 - LEAF * .5 + .1 * LEAF * (i == 1)) for i in range(3)])) for q in ((a_, e_, f_), (a_, f_, b_))]
        for k in range(leaves):
            a, h = R.uniform(0, 6.283), R.uniform(-droop, 1) if k % 5 else R.uniform(.75, 1); h = math.asin(max(-1, min(1, h))); deep = R.random() ** 2.2 * .4; d = Vector((math.cos(h) * math.cos(a), math.cos(h) * math.sin(a), math.sin(h))); p = Vector((x + rx * d.x * (1 - deep), y + ry * d.y * (1 - deep), z + rz * d.z * (1 - deep))); n = d + Vector((R.uniform(-.5, .5), R.uniform(-.5, .5), R.uniform(.1, .9))); s.fan(p, n, size * R.uniform(.7, 1.25), R.randrange(3), (1 - 1.5 * deep) * (.62 + .38 * max(0, d.z)) * R.uniform(.85, 1.05), 6, R.uniform(.12, .35))
        for k in range(heads):
            for _ in range(20):
                a, h = R.uniform(0, 6.283), math.asin(R.uniform(-.1, 1)); d = Vector((math.cos(h) * math.cos(a), math.cos(h) * math.sin(a), math.sin(h))); p = Vector((x + rx * d.x * 1.08, y + ry * d.y * 1.08, z + rz * d.z * 1.02 + .02))
                if all((p - q).length > .075 for q in s.heads): break
            s.heads.append(p); s.head(p, d + Vector((0, 0, .8)), R.uniform(.04, .06), bloom[R.randrange(len(bloom))], R.uniform(.88, 1.05))
    heads = []
    def object(s):
        me = D.meshes.new('leaves'); me.from_pydata(s.P, [], s.F); u = me.uv_layers.new(name='bake'); c = me.color_attributes.new('lit', 'FLOAT_COLOR', 'POINT')
        for f, q in zip(me.polygons, s.U):
            f.use_smooth = True
            for l, t in zip(f.loop_indices, q): u.data[l].uv = t
        for v, k in zip(c.data, s.K): k = max(.2, min(1, k)); v.color = (k, k, k, 1)
        me.normals_split_custom_set_from_vertices(s.N)
        o = D.objects.new('leaves', me); C.collection.objects.link(o); return o

def thing(name, parts, leaves=None, fine=1.):
    """fine: how many dots a metre of it gets, of what the rest do"""
    parts = [p for q in parts for p in (q if isinstance(q, list) else [q])]; bpy.ops.object.select_all(action='DESELECT'); [p.select_set(True) for p in parts]; C.view_layer.objects.active = parts[0]; bpy.ops.object.join(); o = C.view_layer.objects.active; o.name = o.data.name = name; THINGS[name] = (o, leaves); FINE[name] = fine

def build():
    WAY = [(-.4, -.085), (.32, -.085), (.42, 0), (.32, .085), (-.4, .085)]
    # a signpost: arms to both sides, pointed, on a galvanised pole
    p = [rod((0, 0, 0), (0, 0, 2.78), .03, STEEL(), 12), lathe([(.036, 0), (.03, .03), (0, .04)], STEEL(), 12, at=(0, 0, 2.77)), lathe([(.16, 0), (.15, .05), (.05, .09)], CONC(), 12)]
    for k, (z, t) in enumerate(((2.56, .15), (2.36, 3.3), (2.16, -.75), (1.96, 2.2))):
        M = rot(z=t); left = math.cos(t) < 0; w = [(-x, z_) for x, z_ in WAY][::-1]; pts = WAY
        o = sign(f'way{k}', .84, .17, M @ Vector((.42, .04, 0)) + Vector((0, 0, z)), M, .006, pts, both=True); p.append(o); p += [box(.05, .02, .05, M @ Vector((0, .032, 0)) + Vector((0, 0, z + e)), STEEL(), .004, M) for e in (-.05, .05)]
    thing('waysign', p, fine=1.8)
    # a trough hewn of stone, water running into it out of a post, flowers on that
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * 2.3 * (.965 if v.co.z < 0 else 1), v.co.y * .74 * (.94 if v.co.z < 0 else 1), (v.co.z + .5) * .62))) for v in bm.verts]; top = max(bm.faces, key=lambda f: f.calc_center_median().z); q = bmesh.ops.inset_region(bm, faces=[top], thickness=.1); [setattr(v, 'co', v.co + Vector((0, 0, 0))) for v in top.verts]; e = bmesh.ops.extrude_face_region(bm, geom=[top]); vs = [v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)]; bmesh.ops.translate(bm, verts=vs, vec=(0, 0, -.3)); bmesh.ops.delete(bm, geom=[top], context='FACES_ONLY'); bmesh.ops.bevel(bm, geom=[x for x in bm.edges if x.calc_face_angle(0) > .5], offset=.022, segments=2, affect='EDGES')
    bmesh.ops.subdivide_edges(bm, edges=[x for x in bm.edges if x.calc_length() > .9], cuts=5, use_grid_fill=True); [setattr(v, 'co', v.co + Vector([.014 * noise.noise(v.co * 5 + Vector((k * 7, 0, 0))) for k in range(3)])) for v in bm.verts]; p = [done(bm, STONE(), smooth=50)]
    W = D.materials.new('water'); W.use_nodes = True; W.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*lin(0x3a5558), 1); W['wide'] = 1; bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=.5); [setattr(v, 'co', Vector((v.co.x * 2.12, v.co.y * .56, .555))) for v in bm.verts]; p.append(done(bm, W))
    p += [box(.24, .24, 1.5, (0, -.52, .75), OAK(), .025, seg=2, bend=.02), box(.32, .32, .05, (0, -.52, 1.52), OAK(), .015), rod((0, -.4, 1.05), (0, -.13, 1.0), .024, STEEL(0x5a5852), 10), rod((0, -.14, .995), (0, -.09, .555), .009, PAINT(0xd8e6ea), 6, .013)]; L = Leaves(); L.bush(0, -.52, 1.56, .2, .2, .17, 60, 9); L.bush(-.78, -.36, .63, .3, .11, .14, 60, 8, (3, 3, 4)); L.bush(.78, -.36, .63, .3, .11, .14, 60, 8, (3, 4, 4)); thing('trough', p, L)
    # benches: planks on concrete; a picnic table
    p = [box(1.9, .135, .05, (0, .17 - k * .15, .445), OAK(), .012, seg=2, bend=.006) for k in range(3)] + [box(1.9, .035, .14, (0, -.235 - k * .035, .62 + k * .175), OAK(), .01, rot(x=.16), 2, .006) for k in range(2)]
    for x in (-.64, .64): p += [box(.13, .42, .42, (x, .01, .21), CONC(), .02, seg=2), box(.05, .02, .62, (x, -.23, .64), STEEL(0x3a3c3e), .004, rot(x=.16)), box(.05, .42, .012, (x, 0, .417), STEEL(0x3a3c3e), 0)] + [lathe([(.014, 0), (.012, .006), (0, .008)], STEEL(), 6, at=(x, .17 - k * .15, .47)) for k in range(3)]
    thing('plank', p); thing('picnic', scan('wooden_picnic_table', ratio=.14, turn=rot(z=math.pi / 2), scale=.82))
    # flowers in a tub, and in a box
    p = scan('wooden_bucket_02', ratio=.16, scale=1.12); L = Leaves(); L.bush(0, 0, .4, .35, .35, .27, 190, 26); thing('tub', p, L); p = scan('planter_box_01', ratio=.11, scale=1.25); L = Leaves(); [L.bush(x, 0, .53, .24, .23, .22, 80, 11, b) for x, b in ((-.36, (3, 3, 4)), (0, (3,)), (.36, (4, 4, 3)))]; thing('planter', p, L)
    # what dogs leave goes in the green box; a bin of steel
    G = 0x2f5e38; p = [rod((0, -.12, 0), (0, -.12, 1.38), .028, STEEL(), 10), box(.42, .24, .92, (0, .02, .76), PAINT(G), .022, seg=2), sign('robi', .37, .86, (0, .144, .76), thick=.005, r=.012, frame=G), box(.45, .3, .03, (0, .03, 1.245), PAINT(0x274e2f), .012, rot(x=-.14)), lathe([(.13, 0), (.12, .04), (.03, .06)], CONC(), 12, at=(0, -.12, 0))]; thing('robi', p, fine=1.5)
    p = [lathe([(.19, 0), (.19, .05), (.232, .07), (.232, .74), (.24, .755), (.232, .775), (.205, .775), (.2, .6), (0, .6)], STEEL(0x8a8e90), 24), lathe([(.25, .93), (.258, .945), (.245, .965), (.14, 1.03), (0, 1.05)], STEEL(0x7b7f82), 24), lathe([(.25, .93), (0, .95)], STEEL(0x55585a), 24)] + [rod((.2 * math.cos(a), .2 * math.sin(a), .75), (.2 * math.cos(a), .2 * math.sin(a), .95), .011, STEEL(), 6) for a in (.5, 2.6, 4.7)]; thing('abin', p)
    # firewood: split logs, each its own, stacked between posts, a sheet of tin over them
    p = []; z, row = .2, 0; bark, wood = photo('bark_brown_02', 0x5d4c3c, .5, .7), ends(); bm = bmesh.new(); uv = bm.loops.layers.uv.new('uv'); own = bm.loops.layers.float_color.new('own')
    while z < 1.18:
        x = -1.06 + (row % 2) * .055
        while x < 1.06:
            r = R.uniform(.056, .078); wedge = R.choice([2.1, 3.14, 3.14, 6.283]); t0 = R.uniform(0, 6.283); n = 6 if wedge < 6 else 10; pts = [(r * math.cos(t0 + wedge * i / n), r * math.sin(t0 + wedge * i / n)) for i in range(n + (wedge < 6))]; pts = pts if wedge > 3.5 else pts + [(-r * .25 * math.cos(t0 + wedge / 2), -r * .25 * math.sin(t0 + wedge / 2))]; d = R.uniform(-.03, .03); g_ = R.uniform(.75, 1.15); c = [v * g_ for v in lin(R.choice([0xd2ab78, 0xc4966a, 0xb58d63, 0xdab888, 0xa9835e]))]; cx, cz = x + r * .5, z + R.uniform(-.008, .008)
            F, B = [bm.verts.new((cx + a, .2 + d, cz + b)) for a, b in pts], [bm.verts.new((cx + a * .95, -.2 + d, cz + b * .95)) for a, b in pts]
            for V, s in ((F, 1), (B, -1)):
                f = bm.faces.new(V[::-1] if s > 0 else V); f.material_index = 1; sx, sy = R.uniform(-.012, .012), R.uniform(-.012, .012)
                for l in f.loops: l[uv].uv = (l.vert.co.x - cx + sx, l.vert.co.z - cz + sy); l[own] = (*c, 1)
            for i in range(len(pts)): j = (i + 1) % len(pts); f = bm.faces.new((F[i], F[j], B[j], B[i])); [setattr(l[uv], 'uv', q) for l, q in zip(f.loops, ((i * .1, 0), (i * .1 + .1, 0), (i * .1 + .1, .8), (i * .1, .8)))]
            x += r * (1.62 if wedge > 6 else 1.5)
        z += .098; row += 1
    o = done(bm, bark, mapped=True, smooth=35); o.data.materials.append(wood); p = [o, box(2.2, .3, 1.0, (0, 0, .7), PAINT(0x1c140e), 0)] + [box(.09, .09, 1.36 - .12 * (y < 0), (x, y, .68 - .06 * (y < 0)), GREYWOOD(), .012, bend=.012) for x in (-1.16, 1.16) for y in (-.17, .17)] + [box(2.3, .08, .08, (0, y, .11), GREYWOOD(), .01) for y in (-.13, .13)]
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('uv'); n = 44; T = [[bm.verts.new((-1.32 + 2.64 * i / n, s * .44, 1.365 + s * .075 + (.011 if i % 2 else -.011))) for i in range(n + 1)] for s in (-1, 1)]
    for i in range(n): f = bm.faces.new((T[0][i], T[0][i + 1], T[1][i + 1], T[1][i])); [setattr(l[uv], 'uv', (l.vert.co.x / 2, l.vert.co.y / 2)) for l in f.loops]
    me_ = bmesh.ops.duplicate(bm, geom=bm.faces[:]); bmesh.ops.translate(bm, verts=[v for v in me_['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, -.006)); bmesh.ops.reverse_faces(bm, faces=[f for f in me_['geom'] if isinstance(f, bmesh.types.BMFace)]); m = photo('rough_concrete', 0x85898a, 1.4, contrast=1.2); me = D.meshes.new('tin'); bm.to_mesh(me); bm.free(); me.materials.append(m); me.shade_smooth(); o = D.objects.new('tin', me); C.collection.objects.link(o); thing('logs', p + [o], fine=1.25)
    # a flag on its pole in a light wind: folds deepen to its free end
    def sheet(n, m, at, mat, uvs, thick=.03):
        bm = bmesh.new(); uv = bm.loops.layers.uv.new('uv')
        for s in (1, -1):
            V = [[bm.verts.new(Vector(at(i / n, j / m)) + Vector((0, s * thick / 2, 0))) for i in range(n + 1)] for j in range(m + 1)]
            for j in range(m):
                for i in range(n): q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; q = q if s < 0 else q[::-1]; f = bm.faces.new([V[b][a] for a, b in q]); [setattr(l[uv], 'uv', uvs(a / n, b / m)) for l, (a, b) in zip(f.loops, q)]
        me = D.meshes.new('sheet'); bm.to_mesh(me); bm.free(); me.materials.append(mat); me.shade_smooth(); o = D.objects.new('sheet', me); C.collection.objects.link(o); return o
    fold = lambda u, v: (.06 + 1.18 * u - .05 * math.sin(u * 9), .13 * u ** .6 * math.sin(u * 9.5 + v * 1.7) + .04 * u * math.sin(u * 21 + v * 4), 5.36 + 1.4 * v - .34 * u ** 1.5 + .05 * u * math.sin(u * 8 + v * 3)); thing('swissflag', [lathe([(.12, 0), (.12, .06), (.055, .1), (.05, .3), (.032, 6.86), (0, 6.87)], PAINT(0xe6e4dc), 14), lathe([(0, 0), (.045, .02), (.062, .06), (.045, .1), (0, .12)], PAINT(0xc9a227), 12, at=(0, 0, 6.86)), rod((.036, -.03, 1.1), (.036, -.03, 6.8), .006, PAINT(0xdedcd4), 5), sheet(18, 6, fold, photo('swiss', wide=1), lambda u, v: (u, v))], fine=.8)
    # a café's table: the scan's, its chairs pulled out, a parasol of cloth, ribs under it
    p = scan('outdoor_table_chair_set_01', ratio=.13, only=['table'][:0] or None, at=(0, 0, 0)); p.append(rod((-.08, -.08, 0), (-.08, -.08, 2.5), .02, OAK(), 10)); p.append(lathe([(.23, 0), (.23, .05), (.04, .08), (.035, .3)], CONC(), 16, at=(-.08, -.08, 0))); n = 32; RED = 0xa8242a
    for under in (0, 1):
        bm = bmesh.new(); uv = bm.loops.layers.uv.new('uv'); rows = []
        for j, (r, z) in enumerate(((.02, 2.62), (.5, 2.5), (1., 2.33), (1.42, 2.15), (1.46, 1.99))):
            row = []
            for k in range(n): t = 2 * math.pi * k / n; sag = abs(math.sin(4 * t)) if j else 0; q = r * (1 - .035 * sag * (j > 1)) - (.012 if under else 0); row.append(bm.verts.new((q * math.cos(t), q * math.sin(t), z - .045 * sag * min(1, r) - (.012 if under and j < 4 else 0) + (.012 * math.sin(16 * t) if j == 4 else 0))))
            rows.append(row)
        for j in range(4):
            for k in range(n): q = (rows[j][k], rows[j][(k + 1) % n], rows[j + 1][(k + 1) % n], rows[j + 1][k]); f = bm.faces.new(q[::-1] if not under else q); f.material_index = 1 if (k // 4) % 2 and j < 3 else 0; [setattr(l[uv], 'uv', (l.vert.co.x * 2, l.vert.co.y * 2 + l.vert.co.z)) for l in f.loops]
        me = D.meshes.new('parasol'); bm.to_mesh(me); bm.free(); me.materials.append(CLOTH(RED)); me.materials.append(CLOTH(0xe8dfcc)); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50)); me.transform(Matrix.Translation((-.08, -.08, 0))); o = D.objects.new('parasol', me); C.collection.objects.link(o); p.append(o)
    p += [rod((-.08, -.08, 2.52), (-.08 + 1.38 * math.cos(a), -.08 + 1.38 * math.sin(a), 2.12), .009, OAK(), 4) for a in (k * math.pi / 4 for k in range(8))]; thing('cafe', p, fine=.8); p = scan('standing_chalkboard_01', ratio=.25, scale=.78); board = p[0]; C.view_layer.update(); hit = lambda z: board.ray_cast(Vector((0, 3, z)), Vector((0, -1, 0)))[1]; a, b = hit(.5), hit(.95); tilt = math.atan2(a.y - b.y, b.z - a.z); m = (a + b) / 2; p.append(sign('menu', .52, .74, m + Vector((0, .004, 0)), rot(x=tilt), .004, r=.004, frame=0x202224)); thing('chalk', p, fine=1.5)
    # the yellow box for letters; where the bus stops
    Y = 0xe9b800; p = [rod((0, -.02, 0), (0, -.02, .8), .038, STEEL(0x3a3c3e), 12), box(.5, .3, .62, (0, 0, 1.06), PAINT(Y), .03, seg=3), sign('post', .44, .56, (0, .153, 1.05), thick=.004, r=.012, frame=Y), box(.53, .36, .03, (0, .015, 1.395), PAINT(0xd8a800), .013, rot(x=-.1), 2)]; thing('letters', p, fine=1.5)
    p = [rod((0, 0, 0), (0, 0, 2.78), .032, STEEL(), 12), lathe([(.036, 0), (0, .015)], STEEL(), 12, at=(0, 0, 2.78)), sign('stop', .46, .46, (0, .042, 2.48), thick=.01, r=.03, both=True), sign('times', .4, .6, (0, .05, 1.42), thick=.02, r=.012)] + [box(.06, .05, .03, (0, .015, z), STEEL(0x6a6d70), .004) for z in (2.35, 2.6, 1.25, 1.6)]; thing('busstop', p, fine=1.6)
    # a board with the paths on it under a roof of boards
    p = [box(.12, .12, 2.2, (x, 0, 1.1), OAK(), .015, seg=2, bend=.01) for x in (-.92, .92)] + [box(1.76, .03, .17, (0, 0, .9 + k * .175), PINE(), .005) for k in range(6)] + [sign('map', 1.56, .96, (0, .025, 1.36), thick=.012, r=.01)] + [box(1.68, .035, .05, (0, .025, z), OAK(), .006) for z in (.855, 1.865)] + [box(.05, .035, 1.06, (x, .025, 1.36), OAK(), .006) for x in (-.815, .815)]
    for e in (1, -1): p += [box(2.4, .16, .022, (0, e * (.065 + .13 * k), 2.43 - .085 * k), GREYWOOD(), .004, rot(x=-e * .56), bend=.008) for k in range(3)] + [box(.06, .44, .07, (x, e * .19, 2.3), OAK(), .008, rot(x=-e * .56)) for x in (-.92, .92)]
    thing('pathmap', p + [box(2.4, .1, .05, (0, 0, 2.49), GREYWOOD(), .012)], fine=1.2)
    # poles that show the plough where the road is; hay for the winter, wrapped
    thing('snowpole', [lathe([(.032, 0), (.03, 1.93), (.018, 1.96), (0, 1.965)], photo('snowpole', wide=1), 10)]); o = THINGS['snowpole'][0]; u = o.data.uv_layers['uv']; [setattr(u.data[l], 'uv', (.5, o.data.vertices[o.data.loops[l].vertex_index].co.z / 2)) for f in o.data.polygons for l in f.loop_indices]
    p = []
    for x, y, z in ((-.68, 0, 0), (.68, .06, 0), (.0, .03, 1.12)):
        o = lathe([(0, -.62), (.3, -.625), (.52, -.6), (.61, -.52), (.635, -.3), (.64, 0), (.635, .3), (.61, .52), (.52, .6), (.3, .625), (0, .62)], photo('fine_grained_wood', 0xc3ccb4, 1.6, contrast=.5), 32, wobble=.02, smooth=60, at=(x, y, z + .62), turn=rot(x=math.pi / 2)); [setattr(v.co, 'z', max(v.co.z, .0)) for v in o.data.vertices]; p.append(o)
    thing('bales', p, fine=.6)
    # bicycles: New York's two at a rack, in their own picture
    had = set(D.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), '../made/street/street.glb')); O = [o for o in D.objects if o not in had]; o = next(o for o in O if o.name.startswith('rack2')); me = o.data.copy(); me.transform(o.matrix_world); [me.color_attributes.remove(c) for c in list(me.color_attributes)]; me.uv_layers[0].name = 'uv'; me.materials.clear(); T = D.materials.new('street'); T.use_nodes = True; i = T.node_tree.nodes.new('ShaderNodeTexImage'); i.image = D.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../tex/street.webp')); T.node_tree.links.new(i.outputs[0], T.node_tree.nodes['Principled BSDF'].inputs['Base Color']); T['wide'] = 1; me.materials.append(T); q = D.objects.new('abikes', me); C.collection.objects.link(q); [D.objects.remove(o) for o in O]; rings = []
    for z0, lean, dx in ((.13, -.05, .1), (-.14, .07, -.12)):   # (their tyres, round: New York's have fourteen corners. make.py's own numbers)
        for x in (-.5, .55): bpy.ops.mesh.primitive_torus_add(major_segments=30, minor_segments=6, major_radius=.323, minor_radius=.023, location=(x + dx, -(z0 + .36 * math.sin(lean)), .36 * math.cos(lean)), rotation=(math.pi / 2 + lean, 0, 0)); o = C.active_object; o.data.uv_layers[0].name = 'uv'; o.data.materials.append(PAINT(0x1c1c1d)); o.data.shade_smooth(); rings.append(o)
    thing('abikes', [q] + rings)

def bake():
    S = C.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 64; S.cycles.use_denoising = False
    try: P = C.preferences.addons['cycles'].preferences; P.compute_device_type = 'METAL'; P.get_devices(); [setattr(d, 'use', True) for d in P.devices]; S.cycles.device = 'GPU'
    except Exception as e: print('on the processor:', e)
    names = list(THINGS); bpy.ops.object.select_all(action='DESELECT')
    for k, n in enumerate(names):  # each apart from the rest, on ground of its own, its new places in the picture
        o = THINGS[n][0]; o.location = (k * 8, 0, 0); u = o.data.uv_layers.new(name='bake'); o.data.uv_layers.active = u; o.select_set(True); C.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for n in names:
        if FINE[n] != 1: d = THINGS[n][0].data.uv_layers['bake'].data; a = np.empty(len(d) * 2, np.float32); d.foreach_get('uv', a); a *= FINE[n]; d.foreach_set('uv', a)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=2.5 / SIZE, shape_method='CONCAVE' if False else 'AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    for n in names: d = THINGS[n][0].data.uv_layers['bake'].data; a = np.empty(len(d) * 2, np.float32); d.foreach_get('uv', a); a = a.reshape(-1, 2) * (1 - LEAF); d.foreach_set('uv', a.ravel())  # (below the leaves' row, and beside nothing)
    bpy.ops.mesh.primitive_plane_add(size=1000, location=(0, 0, -.002)); g = C.active_object; M = D.materials.new('ground'); M.use_nodes = True; M.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.25, .24, .2, 1); g.data.materials.append(M)
    W = D.worlds.new('sky'); S.world = W; W.use_nodes = True; T = W.node_tree; c = T.nodes.new('ShaderNodeTexCoord'); x = T.nodes.new('ShaderNodeSeparateXYZ'); T.links.new(c.outputs['Generated'], x.inputs[0]); r = T.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value = -.1; r.inputs[2].default_value = 1; r.inputs[3].default_value = .75; r.inputs[4].default_value = 1.2; T.links.new(x.outputs[2], r.inputs[0]); T.links.new(r.outputs[0], T.nodes['Background'].inputs[1]); T.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    out = {}
    mats = {m for n in names for m in THINGS[n][0].data.materials}
    for m in mats:
        T = m.node_tree; b = next((q for q in T.nodes if q.type == 'BSDF_PRINCIPLED'), None); [T.links.remove(l) for l in list(b.inputs['Metallic'].links)]; b.inputs['Metallic'].default_value = 0
        for q in T.nodes:
            if q.type == 'TEX_IMAGE' and not q.inputs[0].links: v = T.nodes.new('ShaderNodeUVMap'); v.uv_map = 'uv'; T.links.new(v.outputs[0], q.inputs[0])
    def one(kind, name, colour):
        im = D.images.new(name, SIZE, SIZE, float_buffer=True)
        for m in mats: T = m.node_tree; t = T.nodes.new('ShaderNodeTexImage'); t.image = im; T.nodes.active = t; [setattr(q, 'select', q == t) for q in T.nodes]
        bpy.ops.object.select_all(action='DESELECT'); [THINGS[n][0].select_set(True) for n in names]; C.view_layer.objects.active = THINGS[names[0]][0]; S.render.bake.margin = 4; S.cycles.samples = 8 if colour else 64; bpy.ops.object.bake(type=kind, pass_filter={'COLOR'} if colour else {'DIRECT', 'INDIRECT'}); return np.array(im.pixels[:], np.float32).reshape(SIZE, SIZE, 4)[..., :3]
    col, lit = one('DIFFUSE', 'col', True), one('DIFFUSE', 'lit', False); k = lit.mean(-1, keepdims=True); hue = lit / np.maximum(k, 1e-4); print('light', np.percentile(k[k > 0], [5, 50, 95])); k = k / np.percentile(k[k > 0], 90); out = col * np.clip(k, 0, 1.1) ** .9 * (.6 + .4 * hue)
    # near the ground: what splashes up; and leaves' and blossoms' own pictures along the upper edge
    im = D.images.new('out', SIZE, SIZE); a = np.ones((SIZE, SIZE, 4), np.float32); a[..., :3] = np.where(out <= .0031308, out * 12.92, 1.055 * np.maximum(out, 1e-9) ** (1 / 2.4) - .055); q = int(SIZE * LEAF)
    for i, n in enumerate(('leaf0', 'leaf1', 'leaf2', 'bloom0', 'bloom1')): t = D.images.load(f'{SIGNS}/{n}.png'); t.scale(q, q); a[-q:, i * q:(i + 1) * q] = np.array(t.pixels[:]).reshape(q, q, 4); a[..., 3] = 1
    im.pixels.foreach_set(np.clip(a, 0, 1).ravel()); im.filepath_raw = PNG; im.file_format = 'PNG'; im.save(); return im, g

def finish(im, g):
    M = D.materials.new('baked'); M.use_nodes = True; T = M.node_tree; t = T.nodes.new('ShaderNodeTexImage'); t.image = im; b = T.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .8; c = T.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'lit'; x = T.nodes.new('ShaderNodeMixRGB'); x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; T.links.new(t.outputs[0], x.inputs[1]); T.links.new(c.outputs[0], x.inputs[2]); T.links.new(x.outputs[0], b.inputs['Base Color']); keep = []
    for n, (o, L) in THINGS.items():
        me = o.data; [me.uv_layers.remove(u) for u in [u for u in me.uv_layers if u.name != 'bake']]; [me.color_attributes.remove(c) for c in list(me.color_attributes)]; c = me.color_attributes.new('lit', 'FLOAT_COLOR', 'POINT'); [setattr(v, 'color', (1, 1, 1, 1)) for v in c.data]; me.materials.clear(); me.materials.append(M)
        if L: q = L.object(); q.data.materials.append(M); q.location = o.location; bpy.ops.object.select_all(action='DESELECT'); q.select_set(True); o.select_set(True); C.view_layer.objects.active = o; bpy.ops.object.join()
        me = o.data; me.name = o.name = n; me.color_attributes.active_color_index = 0; me.color_attributes.render_color_index = 0; me.calc_loop_triangles(); P = [v.co for v in me.vertices]; print('THING', n, len(me.loop_triangles), 'triangles; middle', *(round((max(p[k] for p in P) + min(p[k] for p in P)) / 2 * (1 if k == 0 else -1), 2) for k in (0, 1)), 'wide', *(round(max(p[k] for p in P) - min(p[k] for p in P), 2) for k in range(3))); keep.append(o)
    at = [o.location.copy() for o in keep]; [setattr(o, 'location', (0, 0, 0)) for o in keep]; bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in keep]; bpy.ops.export_scene.gltf(filepath=GLB, use_selection=True, export_format='GLB', export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_yup=True, export_apply=False)
    if LOOK:
        S = C.scene
        for k, (o, _) in enumerate(zip(keep, at)): o.location = ((k % 6) * 3.4 - 8.5, -(k // 6) * 4.4, 0); o.rotation_euler = (0, 0, math.pi)
        s = D.lights.new('sun', 'SUN'); s.energy = 3.6; s.angle = .01; s.color = (1, .93, .82); q = D.objects.new('sun', s); C.collection.objects.link(q); q.rotation_euler = (math.radians(48), 0, math.radians(-35)); S.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .62, .85, 1); c = D.cameras.new('c'); c.lens = 50; q = D.objects.new('c', c); C.collection.objects.link(q); q.location = (0, -27, 9.5); q.rotation_euler = (Vector((0, -4.6, .7)) - q.location).to_track_quat('-Z', 'Y').to_euler(); S.camera = q; S.render.resolution_x, S.render.resolution_y = 2000, 1100; S.cycles.samples = 48; S.cycles.use_denoising = True; S.view_settings.view_transform = 'Standard'; S.render.filepath = LOOK; 
        names = list(THINGS); S.render.resolution_x, S.render.resolution_y = 640, 520; S.cycles.samples = 24
        for n in names: o = THINGS[n][0]; bb = [Vector(v) for v in o.bound_box]; h = max(v.z for v in bb); w = max(v.x for v in bb) - min(v.x for v in bb); d = max(1.1, h * 1.15, w * 1.05); m = Vector((-(max(v.x for v in bb) + min(v.x for v in bb)) / 2, 0, h * .5)); [setattr(THINGS[k][0], 'hide_render', k != n) for k in names]; q.location = o.location + m + Vector((.45, -1.25, .42)) * d; q.rotation_euler = (o.location + m - q.location).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = f'{LOOK[:-4]}/{n}.png'; bpy.ops.render.render(write_still=True)

build(); finish(*bake())
