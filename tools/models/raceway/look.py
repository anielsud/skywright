"""Pictures of the circuit's buildings as make.py --look DIR wrote them, in Blender, to hold beside the photographs:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/models/raceway/look.py -- DIR [near|mid|far] [night] [view,view]     DIR/look_<view>.png"""
import bpy, sys, math, os, re
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; D = A[0]; form = next((a for a in A[1:] if a in ('near', 'mid', 'far')), 'near'); night = 'night' in A; some = next((a.split(',') for a in A[1:] if a not in ('near', 'mid', 'far', 'night')), None)
bpy.ops.wm.read_factory_settings(use_empty=True)
M = bpy.data.materials.new('t'); M.use_nodes = True; N, K = M.node_tree.nodes, M.node_tree.links; B = N['Principled BSDF']; T = {}
for n, c in (('raceway', 'sRGB'), ('raceway_data', 'Non-Color'), ('raceway_more', 'Non-Color')): t = T[n] = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{D}/{n}.webp'); t.image.colorspace_settings.name = c
d, m = N.new('ShaderNodeSeparateColor'), N.new('ShaderNodeSeparateColor'); K.new(T['raceway_data'].outputs[0], d.inputs[0]); K.new(T['raceway_more'].outputs[0], m.inputs[0])
ao, sp, cc, mul = N.new('ShaderNodeVertexColor'), N.new('ShaderNodeSeparateColor'), N.new('ShaderNodeCombineColor'), N.new('ShaderNodeMixRGB'); K.new(ao.outputs[0], sp.inputs[0]); [K.new(sp.outputs[0], cc.inputs[i]) for i in range(3)]; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1; K.new(T['raceway'].outputs[0], mul.inputs[1]); K.new(cc.outputs[0], mul.inputs[2])
info, tint = N.new('ShaderNodeObjectInfo'), N.new('ShaderNodeMixRGB'); tint.blend_type = 'MULTIPLY'; K.new(m.outputs[2], tint.inputs[0]); K.new(mul.outputs[0], tint.inputs[1]); K.new(info.outputs['Color'], tint.inputs[2]); K.new(tint.outputs[0], B.inputs['Base Color']); K.new(d.outputs[1], B.inputs['Roughness']); K.new(d.outputs[2], B.inputs['Metallic'])
c, nm = N.new('ShaderNodeCombineColor'), N.new('ShaderNodeNormalMap'); c.inputs[2].default_value = 1; K.new(m.outputs[1], c.inputs[0]); K.new(d.outputs[0], c.inputs[1]); K.new(c.outputs[0], nm.inputs['Color']); K.new(nm.outputs[0], B.inputs['Normal'])
if night: K.new(tint.outputs[0], B.inputs['Emission Color']); q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = 6; K.new(m.outputs[0], q.inputs[0]); K.new(q.outputs[0], B.inputs['Emission Strength'])
S_ = {}
def shape(k):
    if k not in S_:
        old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{D}/{k}.glb'); new = [o for o in bpy.data.objects if o not in old]; o = next(o for o in new if o.type == 'MESH' and o.name.split('.')[0] == form); o.data.materials.clear(); o.data.materials.append(M); S_[k] = o.data; [bpy.data.objects.remove(o) for o in new]
    return S_[k]
def put(k, x, z, turn=False, col=(1, 1, 1), y=0):   # (x along the straight, z across it: the game's own axes; Blender's are x, -z, y)
    o = bpy.data.objects.new(k, shape(k)); o.color = (*col, 1); o.matrix_world = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(math.pi if turn else 0, 4, 'Z') @ (Matrix.Identity(4)); bpy.context.collection.objects.link(o)
C = [(.55, .03, .02), (.02, .12, .5), (.9, .45, .02), (.03, .3, .12), (.35, .05, .4), (.02, .35, .4), (.7, .6, .03), (.12, .12, .14)]
for i in range(8): put(('pit_a', 'pit_b', 'pit_c', 'pit_d')[i * 3 % 4 if i % 5 else 0], i * 12, 33, col=C[i])
put('pit_end', -6, 33); put('tower', 97, 33); [put('stand', 5 + i * 10, -14, True, (.42, .03, .025) if i % 4 else (.05, .06, .07)) for i in range(9)]; put('stand_end', 90, -14, True); put('stand_end2', 0, -14, True)
for i in range(8): put('wall_ab'[:5]+'ab'[i%2],i*12,10.6); put('fence_'+'ab'[i%2],i*12,-10.6,True); i in (1,3,5,7) and put('perch',i*12,10.6,col=C[i])
put('gantry',18,0); put('mast',-14,-20,True); put('screen',112,24)
def slab(x0, x1, z0, z1, y, rgb, rough=.8):
    me = bpy.data.meshes.new('s'); me.from_pydata([(x0, -z0, y), (x1, -z0, y), (x1, -z1, y), (x0, -z1, y)], [], [(0, 3, 2, 1)]); o = bpy.data.objects.new('s', me); g = bpy.data.materials.new('g'); g.use_nodes = True; b = g.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; me.materials.append(g); bpy.context.collection.objects.link(o)
slab(-400, 500, -400, 400, -.05, (.05, .08, .025)); slab(-300, 400, -7, 7, 0, (.075, .075, .078)); slab(-300, 400, 7, 60, -.01, (.13, .13, .125)); slab(-300, 400, 10.4, 10.7, .02, (.6, .6, .58)); slab(-300, 400, -7.3, -7, .01, (.6, .6, .58))
W = bpy.data.worlds.new('w'); bpy.context.scene.world = W; W.use_nodes = True; bg = W.node_tree.nodes['Background']; bg.inputs[0].default_value = (.35, .5, .8, 1); bg.inputs[1].default_value = .012 if night else .8
if not night: s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.4; s.angle = .01; so = bpy.data.objects.new('s', s); so.rotation_euler = (math.radians(48), 0, math.radians(35)); bpy.context.collection.objects.link(so)
S = bpy.context.scene; S.render.engine = 'BLENDER_EEVEE_NEXT'; S.render.resolution_x, S.render.resolution_y = 1280, 720; S.view_settings.view_transform = 'Standard'
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); cam.clip_end = 2000; bpy.context.collection.objects.link(co); S.camera = co
for name, p, at, f in (('pits', (-22, 22, -30), (50, 5, 33), 32), ('grid', (-24, 1.6, 4), (60, 6, 4), 24), ('garage', (3, 2.0, 21), (-2.5, 3.0, 36), 24), ('stand', (-20, 2.2, 6), (45, 13, -34), 30), ('seats', (30, 13.5, -33), (52, 13, -36), 24), ('tower', (60, 3, 6), (97, 11, 36), 28), ('back', (-30, 12, 90), (50, 5, 45), 30), ('gantry', (-6, 2.0, -3), (22, 6, 1.5), 24), ('wall', (30, 2.4, 19), (46, 1.6, 10), 26), ('fence', (52, 1.5, -5), (30, 2, -11), 24), ('mast', (-26, 14, -8), (-14, 19, -20), 40), ('screen', (92, 5, 0), (112, 8, 24), 28)):
    if some and name not in some: continue
    P = lambda q: Vector((q[0], -q[2], q[1])); co.location = P(p); co.rotation_euler = (P(at) - P(p)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = f; S.render.filepath = f'{D}/look_{name}{"_night" if night else ""}{"" if form == "near" else "_" + form}.png'; bpy.ops.render.render(write_still=True)
