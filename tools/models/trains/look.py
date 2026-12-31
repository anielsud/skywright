"""Pictures of a car as make.py --look DIR wrote it, in Blender, to hold beside a photograph:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/models/trains/look.py -- DIR car [form] [night]     DIR/car_<view>.png"""
import bpy, sys, math, os
from mathutils import Vector
A = sys.argv[sys.argv.index('--') + 1:]; D, car = A[:2]; form = next((a for a in A[2:] if a in ('near', 'mid', 'far')), 'near'); night = 'night' in A
PIC = 'trains2' if os.path.exists(f'{D}/trains2.webp') else 'trains'; CLOSE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../assets/traffic/trains_close.webp')
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{D}/{car}.glb')
M = bpy.data.materials.new('t'); M.use_nodes = True; N, K = M.node_tree.nodes, M.node_tree.links; B = N['Principled BSDF']; T = {}
for n, c in (('trains', 'sRGB'), ('trains_data', 'Non-Color'), ('trains_more', 'Non-Color')): t = T[n] = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f"{D}/{n.replace('trains', PIC)}.webp"); t.image.colorspace_settings.name = c
d, m = N.new('ShaderNodeSeparateColor'), N.new('ShaderNodeSeparateColor'); K.new(T['trains_data'].outputs[0], d.inputs[0]); K.new(T['trains_more'].outputs[0], m.inputs[0]); ao, mul = N.new('ShaderNodeVertexColor'), N.new('ShaderNodeMixRGB'); mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1
K.new(T['trains'].outputs[0], mul.inputs[1]); sp, cc = N.new('ShaderNodeSeparateColor'), N.new('ShaderNodeCombineColor'); K.new(ao.outputs[0], sp.inputs[0]); [K.new(sp.outputs[0], cc.inputs[i]) for i in range(3)]; K.new(cc.outputs[0], mul.inputs[2])
def V(op, a, b):
    n = N.new('ShaderNodeMath'); n.operation = op; [K.new(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v) for i, v in enumerate((a, b))]; return n.outputs[0]
e = N.new('ShaderNodeTexImage'); e.image = bpy.data.images.load(CLOSE); e.image.colorspace_settings.name = 'Non-Color'; uv, mp, es = N.new('ShaderNodeUVMap'), N.new('ShaderNodeMapping'), N.new('ShaderNodeSeparateColor'); w, h_ = T['trains'].image.size; mp.inputs['Scale'].default_value = (w / 200, h_ / 200, 1); K.new(uv.outputs[0], mp.inputs[0]); K.new(mp.outputs[0], e.inputs[0]); K.new(e.outputs[0], es.inputs[0])
dirty = V('MINIMUM', V('MAXIMUM', V('MULTIPLY', V('SUBTRACT', es.outputs[0], .44), V('MAXIMUM', V('MULTIPLY', V('SUBTRACT', d.outputs[1], .27), 1.9), .12)), 0), .6); keep = V('MULTIPLY', V('SUBTRACT', 1, dirty), V('ADD', V('MULTIPLY', es.outputs[1], .5), .75))
m2, c2_ = N.new('ShaderNodeMixRGB'), N.new('ShaderNodeCombineColor'); m2.blend_type = 'MULTIPLY'; m2.inputs[0].default_value = 1; [K.new(keep, c2_.inputs[i]) for i in range(3)]; K.new(mul.outputs[0], m2.inputs[1]); K.new(c2_.outputs[0], m2.inputs[2]); K.new(m2.outputs[0], B.inputs['Base Color']); K.new(d.outputs[1], B.inputs['Roughness']); K.new(d.outputs[2], B.inputs['Metallic'])
c, nm = N.new('ShaderNodeCombineColor'), N.new('ShaderNodeNormalMap'); c.inputs[2].default_value = 1; K.new(m.outputs[1], c.inputs[0]); K.new(d.outputs[0], c.inputs[1]); K.new(c.outputs[0], nm.inputs['Color']); K.new(nm.outputs[0], B.inputs['Normal'])
if night: K.new(T['trains'].outputs[0], B.inputs['Emission Color']); q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = 9; K.new(m.outputs[0], q.inputs[0]); K.new(q.outputs[0], B.inputs['Emission Strength'])
O = [o for o in bpy.data.objects if o.type == 'MESH']
for o in O: o.hide_render = o.name.split('.')[0] != form; o.data.materials.clear(); o.data.materials.append(M)
o = next(o for o in O if o.name.split('.')[0] == form); long_ = 2 * max(abs(v.co.y) for v in o.data.vertices)
for k in (1, 2): c2 = o.copy(); c2.location = (0, -long_ * k, 0); bpy.context.collection.objects.link(c2)
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0)); g = bpy.data.materials.new('g'); g.use_nodes = True; g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.16, .14, .12, 1); bpy.context.object.data.materials.append(g)
W = bpy.data.worlds.new('w'); bpy.context.scene.world = W; W.use_nodes = True; bg = W.node_tree.nodes['Background']; bg.inputs[0].default_value = (.35, .5, .8, 1); bg.inputs[1].default_value = .012 if night else .7
if not night: s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.2; s.angle = .01; so = bpy.data.objects.new('s', s); so.rotation_euler = (math.radians(50), 0, math.radians(-110)); bpy.context.collection.objects.link(so)
S = bpy.context.scene; S.render.engine = 'BLENDER_EEVEE_NEXT'; S.render.resolution_x, S.render.resolution_y = 1280, 720; S.view_settings.view_transform = 'Standard'
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); S.camera = co
h = long_ / 2
for name, p, at, f in (('front', (-3.4, h + 5.6, 2.3), (-.2, h - 1.5, 1.95), 32), ('side', (-9.5, h - 5, 2.4), (0, h - 6.2, 1.9), 30), ('near', (-5.6, h - 2.2, 2.2), (-1.4, h - 4.6, 2.0), 26), ('face', (-1.6, h + 4, 2.1), (0, h, 2.1), 30), ('top', (-7.5, h + 5, 7.5), (0, h - 5, 2.4), 32)):
    co.location = p; co.rotation_euler = (Vector(at) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = f; S.render.filepath = f'{D}/{car}_{name}{"_night" if night else ""}{"" if form == "near" else "_" + form}.png'; bpy.ops.render.render(write_still=True)
