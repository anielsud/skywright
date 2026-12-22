// Air and water traffic in New mode (#642 P8b): the birds, the boats, the balloons, the circuit's pattern plane and
// the town helicopter (src/traffic.js Traffic), with the far forms three's renderer switched (farLod.js FarLOD) and the
// running lights (navLights.js). Notes: src/gfx/layers/notes/airport-area.md.
//
//   build side   unchanged and shared: traffic.js builds them and moves them every frame (their matrices, the birds'
//                instance matrices, the boats' batch matrices, the balloons' burner on and off, the props spinning)
//   Classic      unchanged: those three objects, and three's renderer switching the FarLODs and ticking the lamps
//   New          this module, reading only the arrays and fields those objects hold (no scene-graph mirror):
//     traffic.birds     one instanced drawable (inst_std_low), its records written by the traffic's module (kern/traffic.h fly)
//                       and its culling box (round them) each frame they are drawn
//     traffic.boats     the boats' BatchedMesh (M.paint, vertex colours: vehicle.js's harvest, vehicle_low) as ONE mesh of
//                       its instances' vertices and ONE drawable posed by a part table (a matrix a boat), written when a
//                       boat moved; the sails' InstancedMesh as one instanced drawable (inst_std_low)
//     traffic.balloons  each balloon's merged meshes (envelope, basket, ropes, burner): a drawable each, the transform
//                       when it moved, the burner's visibility
//     traffic.pattern   the pattern plane's FarLOD: near, its merged meshes (one a material) and props; far, its stand-in
//     traffic.heli      the helicopter's FarLOD: near, body, rotor, disc, tail rotor; far, its stand-in
//                       (both: FarLOD.update from the camera, as three's renderer did; the lamps as vehicle.js draws the
//                       player's: one points mesh, vehicle_lamp_low, the clock from navLights.js's draw-time tick)
// A mesh's material decides its program: the town building material (a far stand-in) building_low_ddn; a plain
// MeshStandard or MeshBasic material (only the shared fog hook) inst_std_low (_mask, _blend as three's alpha test and
// blending); anything else (MeshPhysical, bump or roughness maps, the game's shader hooks) vehicle.js's harvest:
// vehicle_low_a, vehicle_low_blend.
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Inst, Held } from './traffic.js';
import { setup as vehSetup, makeInstance, layout as vehLayout, indicesOf as vehIndices, frameParams, leanOther, setLod, leanShown, lodOk } from './vehicle.js';
import { bldInstance, bldMesh, bldParams, bldFrame } from './airportArea.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.birds': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.boats': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.balloons': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.pattern': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.heli': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

export const BIRDS = 'traffic.birds', BOATS = 'traffic.boats', BALLOONS = 'traffic.balloons', PATTERN = 'traffic.pattern', HELI = 'traffic.heli';
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const REC = 4, PER_ROW = 256;
const NEAREST = () => SAMPLER.make({ min: 'nearest', mag: 'nearest' });
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const PROTO = THREE.Material.prototype.onBeforeCompile;
// (World.highHide: from high up the traffic's group is hidden inside three's scene.onBeforeRender, which New mode never runs)
const highHidden = (W, g) => !!W.high && (W.highHideExtra || []).includes(g);

async function common(ctx) {
  const T = ctx.flight?.traffic; if (!T) throw new Error('no traffic');
  ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
  const [std, mask, blend, bld] = await Promise.all(['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn'].map((n) => ctx.material(n)));
  await vehSetup(ctx, true, false);
  ctx.M = { std, mask, blend, bld };
  ctx.A = { T, W: ctx.flight.world, items: [], insts: [], lamps: [], lods: [], ms: 0, frames: 0, n: 0, bytes: 0 };
}
/* #642 vehicles rest: the traffic's vehicle meshes on the lean family (vehicle.js leanOther: the paint baked once), with
   a second level, each part simplified to within err m, drawn while that is under half a pixel from the camera (the
   nearest boat, a mesh's own box centre); on: false, today's programs */
export const TRAFFIC_LV = { on: true, err: 0.02 };
// which program draws a mesh (see the header)
function pathOf(ctx, m) {
  if (m._A) return 'bld'; /* (a town building material at any tier: lean at Low, full above, drawn lean by the core either way, #642 Medium) */
  const plain = m.onBeforeCompile === PROTO && !m.isMeshPhysicalMaterial && !m.bumpMap && !m.roughnessMap && !m.metalnessMap && !m.aoMap && !m.alphaMap && !(m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass);
  return plain && (m.isMeshStandardMaterial || m.isMeshBasicMaterial) ? 'std' : 'veh';
}
// one three mesh as a drawable (its geometry once, the transform its matrixWorld)
function meshItem(ctx, o) {
  const g = o.geometry, m = o.material, path = pathOf(ctx, m), it = { o, path, m: new Float32Array(16).fill(NaN), sent: null, tris: 0 };
  o.updateMatrixWorld();
  if (path === 'bld') { const I = (ctx.A.bldI ||= bldInstance(ctx, m, ctx.M.bld)), r = bldMesh(ctx, g); it.bld = I; it.mesh = r.mesh; it.tris = r.tris; it.d = ctx.drawable({ mesh: r.mesh, mi: I.mi, transform: o.matrixWorld.elements }); }
  else if (path === 'std') {
    const L = stdLayout(g), ix = indexOf(g);
    if (m.vertexColors && !g.attributes.color) L.buffers[3] = new Uint8Array(L.vertexCount * 4); /* (three reads a missing colour attribute as GL's default, black: mergeByMaterial drops it from the balloons' envelopes, so Classic draws them black) */
    const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) });
    const blend = !!m.transparent, mi = ctx.instance(blend ? ctx.M.blend : m.alphaTest > 0 ? ctx.M.mask : ctx.M.std); stdParams(ctx.kit, mi, m, ctx.white);
    const I = new Inst(ctx, mesh, mi, blend ? { order: ORDER.transparent, blendOrder: 0, tris: ix.length / 3 } : { tris: ix.length / 3 }); I.add(IDENT, 0); I.send(); ctx.gfx.instanceBounds(I.ins, boxOf(g));
    it.mi = mi; it.d = I.d; it.tris = ix.length / 3; it.std = true;
  } else {
    const n = g.attributes.position.count, r = [{ part: 0, vs: 0, vc: n, is: 0, ic: g.index ? g.index.count : n }];
    const R = TRAFFIC_LV.on ? leanOther(ctx, (ctx.own2 ||= new Set()), m, g, r, { lodErr: TRAFFIC_LV.err, dr: { transform: o.matrixWorld.elements }, aabb: boxOf(g), skinM: [o.matrixWorld.elements], mode: 'a' }) : null;
    if (R) { for (const x of R.L.Is) ctx.gfx.setTexture(x.mi, 'parts', identityTable(ctx), NEAREST()); if (R.fall) frameParams(ctx, R.fall.I);
      g.boundingSphere || g.computeBoundingSphere(); it.R = R; it.d = R.ps[0].d; it.ds = R.ps.map((p) => p.d); it.tris = R.tris; it.c = g.boundingSphere.center.clone(); return it; }
    const I = makeInstance(ctx, m, (ctx.own2 ||= new Set()), 'a'), lay = vehLayout(g, r, { partK: I.partK, liv: I.f.livery }), ix = vehIndices(g, r, n);
    const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix, aabb: boxOf(g) });
    if (I.blend) ctx.gfx.setTexture(I.mi, 'parts', identityTable(ctx), NEAREST()); /* (vehicle_low_blend reads a part table: one identity row) */
    it.d = ctx.drawable({ mesh, mi: I.mi, transform: o.matrixWorld.elements, ...(I.blend ? { order: ORDER.transparent } : {}) });
    if (I.blend) ctx.gfx.drawOrder(it.d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    frameParams(ctx, I); it.I = I; it.tris = ix.length / 3;
  }
  return it;
}
function identityTable(ctx) { return (ctx.idT ||= (() => { const t = ctx.texture({ width: REC, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(t, IDENT, { width: REC, height: 1 }); return t; })()); }
// every mesh under root (not the lamps' Points, not ShaderMaterials: the landing-light beams, night only, not ported)
function treeItems(ctx, root) {
  const out = []; root.updateMatrixWorld(true);
  root.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh || Array.isArray(o.material) || o.material?.isShaderMaterial || !o.geometry?.attributes.position?.count) return; out.push(meshItem(ctx, o)); });
  return out;
}
// navLights.js's lamps (a Points under root) as vehicle.js draws the player's: one points mesh, vehicle_lamp_low
function lampsOf(ctx, nav) {
  const pts = nav?.points; if (!pts?.geometry.attributes.position.count) return null;
  const A = pts.geometry.attributes, n = A.position.count, lam = new Float32Array(n * 8), col = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) lam[i * 8 + k] = A.lamp.getComponent(i, k); for (let k = 0; k < 3; k++) { lam[i * 8 + 4 + k] = A.dir.getComponent(i, k); col[i * 4 + k] = A.color.getComponent(i, k); } col[i * 4 + 3] = A.on.getX(i); }
  const mesh = ctx.mesh({ vertexCount: n, indexCount: n, primitive: 'points', attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x4', buffer: 1, offset: 0, stride: 16 },
    { slot: 'custom1', type: 'f32x4', buffer: 2, offset: 0, stride: 32 }, { slot: 'custom2', type: 'f32x4', buffer: 2, offset: 16, stride: 32 }],
    buffers: [new Float32Array(A.position.array), col, lam], indices: Uint16Array.from({ length: n }, (_, i) => i) });
  const mi = ctx.instance(ctx.veh.mats.lamp), d = ctx.drawable({ mesh, mi, culling: false });
  ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: pts.renderOrder * 2, globalBlend: true });
  return { o: pts, mesh, mi, d, col, ver: -1, sent: new Map(), m: new Float32Array(16).fill(NaN) };
}
const rendererStub = () => { const c = globalThis.document?.getElementById('c'); return { getDrawingBufferSize: (v) => v.set(c?.width || 1, c?.height || 1), getPixelRatio: () => (c && c.clientWidth ? c.width / c.clientWidth : 1) }; };
function putP(ctx, Lp, name, v) { const p = Lp.sent.get(name); if (p && p.every((x, i) => x === v[i])) return; Lp.sent.set(name, v); ctx.gfx.setParam(Lp.mi, name, 'float4', v); }
// a matrixWorld into the frame's transform list when it moved
function moved(it, xs, M) { const e = it.o.matrixWorld.elements, m = it.m; for (let k = 0; k < 16; k++) if (e[k] !== m[k]) { m.set(e); for (const d of it.ds || [it.d]) { xs.push(d); M.push(...e); } return true; } return false; }
const _c = new THREE.Vector3();

// per frame, for the tree layers: the FarLODs (from the camera), transforms that moved, visibility (every frame:
// Layers.show), the materials' values, the lamps
function treeUpdate(ctx, camera, group) {
  const A = ctx.A, g = ctx.gfx, ds = [], vs = [], xs = [], M = [], on = ctx.on && !highHidden(A.W, group);
  if (camera) for (const lod of A.lods) if (shown(lod)) lod.update(camera);
  for (const it of A.items) {
    moved(it, xs, M);
    const v = on && shown(it.o) && it.o.material.visible !== false; it.sent = v;
    if (it.R) { if (v && camera) setLod(ctx, it.R, lodOk(camera, _c.copy(it.c).applyMatrix4(it.o.matrixWorld), TRAFFIC_LV.err, it.R.want)); const sh = leanShown(it.R, v); it.R.ps.forEach((p, k) => { ds.push(p.d); vs.push(sh[k]); }); }
    else { ds.push(it.d); vs.push(v); }
    if (!v) continue;
    if (it.std) stdParams(ctx.kit, it.mi, it.o.material, ctx.white); else if (it.bld) bldParams(ctx, it.bld); else if ((A.n & 15) === 0) { const I = it.I || it.R?.fall?.I; if (I) frameParams(ctx, I); }
  }
  if (A.bldI) bldFrame(ctx);
  const rs = A.lamps.length ? rendererStub() : null;
  for (const Lp of A.lamps) {
    const pts = Lp.o, U = pts.material.uniforms, at = pts.geometry.attributes, v = on && shown(pts);
    if (v && pts.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) pts.onBeforeRender(rs, ctx.scene, camera, pts.geometry, pts.material, null);
    if (at.on.version !== Lp.ver) { for (let i = 0; i < at.on.count; i++) Lp.col[i * 4 + 3] = at.on.getX(i); g.meshData(Lp.mesh, 1, Lp.col); Lp.ver = at.on.version; }
    putP(ctx, Lp, 'lampU', [U.time.value, U.night.value, U.vpH.value, U.pr.value]); putP(ctx, Lp, 'lampF', [U.fogK.value, 0, 0, 0]);
    moved(Lp, xs, M); ds.push(Lp.d); vs.push(v); Lp.on = v;
  }
  if (xs.length) g.xformList(xs, new Float32Array(M));
  if (ds.length) g.visibility(ds, vs);
  A.n++;
}
const treeLayer = (id, roots) => registerLayer({
  id, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { await common(ctx); ctx.A.seen = new Set(); },
  update(ctx, { camera }) {
    const A = ctx.A, t0 = performance.now();
    /* (a root not seen yet built once: traffic.js makes them with the flight, a tool may add balloons later) */
    const R = roots(A.T) || []; if (R.length !== A.seen.size) for (const r of R) if (!A.seen.has(r.root)) { A.seen.add(r.root); if (r.lod) A.lods.push(r.lod); A.items.push(...treeItems(ctx, r.root)); const Lp = lampsOf(ctx, r.nav); if (Lp) A.lamps.push(Lp); }
    treeUpdate(ctx, camera, A.T.group); A.ms += performance.now() - t0; A.frames++;
  },
  dispose(ctx) { ctx.kit?.release(); },
});
treeLayer(BALLOONS, (T) => (T.balloons || []).map((b) => ({ root: b })));
treeLayer(PATTERN, (T) => (T.pattern ? [{ root: T.pattern.obj, lod: T.pattern.obj, nav: T.pattern.nav }] : []));
treeLayer(HELI, (T) => (T.heli ? [{ root: T.heli.g, lod: T.heli.g, nav: T.heli.nav }] : []));

// ---------- traffic.birds ----------
// an InstancedMesh as one instanced drawable (inst_std_low): its first `count` matrices each frame it is drawn
function instItem(ctx, o) {
  const L = stdLayout(o.geometry), ix = indexOf(o.geometry), m = o.material;
  const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(o.geometry) });
  const mi = ctx.instance(m.alphaTest > 0 ? ctx.M.mask : ctx.M.std); stdParams(ctx.kit, mi, m, ctx.white);
  o.geometry.boundingSphere || o.geometry.computeBoundingSphere(); const s = o.geometry.boundingSphere;
  return { o, I: new Inst(ctx, mesh, mi, { r: s.radius * 1.5 + s.center.length(), tris: ix.length / 3 }), mv: -1, sent: null };
}
// (the records are the instance matrices in the group's frame: traffic.js's group is the scene's, at the origin, so the
// instanced drawable's transform is the InstancedMesh's matrixWorld, sent when it moved)
function instUpdate(ctx, it, on) {
  const o = it.o, I = it.I, v = on && shown(o) && o.count > 0, mv = o.instanceMatrix.version, dirty = mv !== it.mv || v !== it.sent;
  if (dirty) { I.begin(); if (v) { const a = o.instanceMatrix.array, c = o.instanceColor?.array; for (let i = 0; i < o.count; i++) if (c) I.add(a, i * 16, c[i * 3], c[i * 3 + 1], c[i * 3 + 2]); else I.add(a, i * 16); } it.mv = mv; }
  stdParams(ctx.kit, I.mi, o.material, ctx.white, { instColor: !!o.instanceColor });
  const e = o.matrixWorld.elements; if (!it.m || e.some((x, k) => x !== it.m[k])) { it.m = e.slice(); ctx.gfx.xformList([I.d], new Float32Array(e)); }
  it.sent = v; return I.send(dirty);
}
registerLayer({
  id: BIRDS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { await common(ctx); const { geometry: g, material: m } = ctx.A.T.birds, ix = indexOf(g), mi = ctx.instance(ctx.M.std); stdParams(ctx.kit, mi, m, ctx.white); g.boundingSphere || g.computeBoundingSphere();
    const mesh = ctx.mesh({ ...stdLayout(g), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) }); ctx.A.birds = new Held(ctx, mesh, mi, { r: g.boundingSphere.radius * 1.5 + g.boundingSphere.center.length(), tris: ix.length / 3 }); },
  update(ctx) {
    const A = ctx.A, t0 = performance.now(), on = ctx.on && !highHidden(A.W, A.T.group);
    const K = A.T.vehicles.K, k = K.nShapes, I = K.info, o = k * 9; if (on) A.bytes += A.birds.give(K.records(k, I), I[o + 1], I[o + 2] !== 0, I, o + 3); else A.birds.none(); ctx.gfx.visibility([A.birds.d], on && I[o + 1] > 0); /* (written each frame: kern/traffic.h fly) */
    A.ms += performance.now() - t0; A.frames++;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// ---------- traffic.boats ----------
// the boats' BatchedMesh as vehicle_low with a part table (a boat a row: its batch matrix), the table sent when one moved
function batchItem(ctx, B) {
  const g = ctx.gfx, info = B._instanceInfo, gi = B._geometryInfo, ranges = [], ids = [];
  for (let id = 0; id < info.length; id++) { const ii = info[id]; if (!ii?.active) continue; const q = gi[ii.geometryIndex]; ranges.push({ part: ids.length, vs: q.vertexStart, vc: q.vertexCount, is: q.indexStart, ic: q.indexCount }); ids.push(id); }
  const n = ids.length, w = Math.max(1, Math.min(n, PER_ROW)) * REC, h = Math.max(1, Math.ceil(n / PER_ROW));
  const table = ctx.texture({ width: w, height: h, format: 'rgba32f' });
  const base = { o: B, ids, table, w, h, T: new Float32Array(w * h * 4), last: new Float32Array(w * h * 4).fill(NaN), m: new Float32Array(16).fill(NaN), sent: null };
  /* (#642 vehicles rest: the lean family where the boats' material allows; the skin's scale from each boat's matrix now) */
  const md = B._matricesTexture.image.data, skinM = ids.map((id) => Array.from(md.subarray(id * 16, id * 16 + 16)));
  const R = TRAFFIC_LV.on ? leanOther(ctx, (ctx.own2 ||= new Set()), B.material, B.geometry, ranges, { lodErr: TRAFFIC_LV.err, skinM, mode: 'b' }) : null;
  if (R) { for (const x of R.Is) g.setTexture(x.mi, 'parts', table, NEAREST()); if (R.fall) frameParams(ctx, R.fall.I); return { ...base, R, I: R.fall?.I || null, d: R.ps[0].d, ds: R.ps.map((p) => p.d), tris: R.tris }; }
  const I = makeInstance(ctx, B.material, (ctx.own2 ||= new Set()), 'b'), lay = vehLayout(B.geometry, ranges, { partK: I.partK, liv: I.f.livery }), ix = vehIndices(B.geometry, ranges, lay.n);
  const mesh = ctx.mesh({ vertexCount: lay.n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix });
  const d = ctx.drawable({ mesh, mi: I.mi, culling: false }); /* (the boats are spread over the sea: as Classic's batch, frustumCulled false) */
  g.setTexture(I.mi, 'parts', table, NEAREST()); frameParams(ctx, I);
  return { ...base, I, mesh, d, tris: ix.length / 3 };
}
function batchUpdate(ctx, it, on, camera) {
  const B = it.o, md = B._matricesTexture.image.data, info = B._instanceInfo, T = it.T; let changed = false, d2 = Infinity;
  const cp = camera?.position;
  it.ids.forEach((id, p) => { const o = ((p % PER_ROW) * REC + Math.floor(p / PER_ROW) * it.w) * 4, v = info[id]?.visible && info[id]?.active; for (let k = 0; k < 16; k++) { const x = v ? md[id * 16 + k] : 0; T[o + k] = x; if (!(it.last[o + k] === x)) changed = true; }
    if (v && cp) d2 = Math.min(d2, (T[o + 12] - cp.x) ** 2 + (T[o + 13] - cp.y) ** 2 + (T[o + 14] - cp.z) ** 2); });
  if (changed) { ctx.gfx.textureData(it.table, T, { width: it.w, height: it.h }); it.last.set(T); }
  const xs = [], M = []; moved(it, xs, M); if (xs.length) ctx.gfx.xformList(xs, new Float32Array(M));
  it.sent = on && shown(B);
  /* (the lean drawing's level: the chase-view lists while the nearest boat is far enough for them, about 40 m; the boats'
     group is the scene's, at the origin, so a row's translation is the boat's place) */
  if (it.R) { if (cp && d2 < Infinity) setLod(ctx, it.R, lodOk(camera, null, TRAFFIC_LV.err, it.R.want, Math.sqrt(d2))); ctx.gfx.visibility(it.ds, leanShown(it.R, it.sent)); }
  else ctx.gfx.visibility([it.d], it.sent);
  if ((ctx.A.n & 15) === 0 && it.I) frameParams(ctx, it.I);
  return changed ? T.byteLength : 0;
}
registerLayer({
  id: BOATS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { await common(ctx); const T = ctx.A.T; if (T.boatBatch) ctx.A.items.push(batchItem(ctx, T.boatBatch)); if (T.boatSails) ctx.A.insts.push(instItem(ctx, T.boatSails)); },
  update(ctx, { camera }) {
    const A = ctx.A, t0 = performance.now(), on = ctx.on && !highHidden(A.W, A.T.group);
    for (const it of A.items) A.bytes += batchUpdate(ctx, it, on, camera);
    for (const it of A.insts) { A.bytes += instUpdate(ctx, it, on); ctx.gfx.visibility([it.I.d], on && it.sent); }
    A.n++; A.ms += performance.now() - t0; A.frames++;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// what the layers draw and cost (tools; notes/airport-area.md)
export function airWaterStats(layers) {
  const out = {};
  for (const id of [BIRDS, BOATS, BALLOONS, PATTERN, HELI]) {
    const A = layers?.live?.get(id)?.ctx.A; if (!A) continue;
    const its = [...A.items, ...A.insts.map((x) => ({ sent: x.sent, tris: x.I.tris * x.I.n })), ...A.lamps.map((x) => ({ sent: x.on, tris: 0 }))];
    const ln = A.items.filter((x) => x.R);
    out[id] = { msPerFrame: A.frames ? A.ms / A.frames : 0, bytesPerFrame: A.frames ? A.bytes / A.frames : 0, drawables: its.length, shown: its.filter((x) => x.sent).length, tris: its.reduce((s, x) => s + (x.sent ? x.tris : 0), 0), far: A.lods.map((l) => l.isFar),
      lean: ln.length, leanBytes: ln.reduce((s, x) => s + x.R.bytes, 0), lodOn: ln.filter((x) => x.R.want).length, kinds: ln.flatMap((x) => x.R.ps.map((p) => p.I.kind || 'fallback')) };
  }
  return out;
}
