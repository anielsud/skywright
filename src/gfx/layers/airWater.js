// Air and water traffic: the birds, the boats, the plane in the circuit and the town helicopter (src/traffic.js makes what they look
// like; kern/traffic.h and kern/movers.h move them and write what is drawn of them). Notes: src/gfx/layers/notes/airport-area.md.
//   traffic.birds    one instanced drawable, its records and box written by the module each frame they are drawn
//   traffic.boats    one mesh of the boats' stretches of geometry, posed by a part table (a matrix a boat), sent when one moved; the
//                    sails one instanced drawable
//   traffic.pattern, a rig each (kern/movers.h): the near form's merged meshes and what spins on them, the far form's stand-in;
//   traffic.heli     every piece's matrix comes from the module. The lamps: one points mesh, vehicle_lamp_low
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Inst, Held } from './traffic.js';
import { setup as vehSetup, makeInstance, layout as vehLayout, indicesOf as vehIndices, frameParams, leanOther, setLod, leanShown, lodOk } from './vehicle.js';
import { HELI as SHUTTLE, PLANE, NEAR, FAR } from '../../moversK.js';
import { bldInstance, bldMesh, bldParams, bldFrame } from './airportArea.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.birds': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.boats': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.pattern': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.heli': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

export const BIRDS = 'traffic.birds', BOATS = 'traffic.boats', PATTERN = 'traffic.pattern', HELI = 'traffic.heli';
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const REC = 4;
const NEAREST = () => SAMPLER.make({ min: 'nearest', mag: 'nearest' });
const PROTO = THREE.Material.prototype.onBeforeCompile;
// (World.highHide: from high up the traffic's group is hidden inside three's scene.onBeforeRender, which New mode never runs)
const highHidden = (W, g) => !!W.high && (W.highHideExtra || []).includes(g);

async function common(ctx) {
  const T = ctx.flight?.traffic; if (!T) throw new Error('no traffic');
  ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
  const [std, mask, blend, bld] = await Promise.all(['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn'].map((n) => ctx.material(n)));
  await vehSetup(ctx, true, false);
  ctx.M = { std, mask, blend, bld };
  ctx.A = { T, W: ctx.flight.world, items: [], lamps: [], ms: 0, frames: 0, n: 0, bytes: 0 };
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
  const g = o.geometry, m = o.material, path = pathOf(ctx, m), it = { o, path, sent: null, tris: 0 };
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
  return { o: pts, mesh, mi, d, col, ver: -1, sent: new Map() };
}
const rendererStub = () => { const c = globalThis.document?.getElementById('c'); return { getDrawingBufferSize: (v) => v.set(c?.width || 1, c?.height || 1), getPixelRatio: () => (c && c.clientWidth ? c.width / c.clientWidth : 1) }; };
function putP(ctx, Lp, name, v) { const p = Lp.sent.get(name); if (p && p.every((x, i) => x === v[i])) return; Lp.sent.set(name, v); ctx.gfx.setParam(Lp.mi, name, 'float4', v); }
const _c = new THREE.Vector3(), _m = new THREE.Matrix4();
// a rig: root's meshes a drawable or more each, each a piece of it, and its lamps
function rigOf(ctx, k, R) {
  const A = ctx.A, lod = R.obj, L = [], add = (o, when, ds) => { const at = L.length; for (const d of ds) { L.push({ o, when }); A.ids.push(d); } return at; }, under = (o, g) => { for (; o; o = o.parent) if (o === g) return true; return false; };
  A.ids = []; A.items = treeItems(ctx, lod); for (const it of A.items) { it.when = under(it.o, lod.near) ? NEAR : under(it.o, lod.far) ? FAR : NEAR | FAR; it.at = add(it.o, it.when, it.ds || [it.d]); }
  const Lp = lampsOf(ctx, R.nav); if (Lp) { A.lamps = [Lp]; add(Lp.o, NEAR | FAR, [Lp.d]); }
  A.T.movers.rig(k, L, R.spins, lod.dist); A.made = R;
}
// per frame: its pieces' matrices as the module wrote them, which form is drawn, the materials' values, the lamps
function rigUpdate(ctx, k, camera) {
  const A = ctx.A, g = ctx.gfx, ds = [], vs = [], on = ctx.on && !!camera && !highHidden(A.W, A.T.group), R = on ? A.T.movers.draw(k, camera) : null, form = R ? (R.far ? FAR : NEAR) : 0; A.far = form === FAR;
  for (const it of A.items) {
    const v = (it.when & form) !== 0 && it.o.material.visible !== false; it.sent = v;
    if (it.R) { if (v) setLod(ctx, it.R, lodOk(camera, _c.copy(it.c).applyMatrix4(_m.fromArray(R.M, it.at * 16)), TRAFFIC_LV.err, it.R.want)); const sh = leanShown(it.R, v); it.R.ps.forEach((p, k) => { ds.push(p.d); vs.push(sh[k]); }); }
    else { ds.push(it.d); vs.push(v); }
    if (!v) continue;
    if (it.std) stdParams(ctx.kit, it.mi, it.o.material, ctx.white); else if (it.bld) bldParams(ctx, it.bld); else if ((A.n & 15) === 0) { const I = it.I || it.R?.fall?.I; if (I) frameParams(ctx, I); }
  }
  if (A.bldI) bldFrame(ctx);
  const rs = A.lamps.length ? rendererStub() : null;
  for (const Lp of A.lamps) {
    const pts = Lp.o, U = pts.material.uniforms, at = pts.geometry.attributes, v = form !== 0;
    if (v && pts.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) pts.onBeforeRender(rs, ctx.scene, camera, pts.geometry, pts.material, null);
    if (at.on.version !== Lp.ver) { for (let i = 0; i < at.on.count; i++) Lp.col[i * 4 + 3] = at.on.getX(i); g.meshData(Lp.mesh, 1, Lp.col); Lp.ver = at.on.version; }
    putP(ctx, Lp, 'lampU', [U.time.value, U.night.value, U.vpH.value, U.pr.value]); putP(ctx, Lp, 'lampF', [U.fogK.value, 0, 0, 0]);
    ds.push(Lp.d); vs.push(v); Lp.on = v;
  }
  if (R) { g.xformList(A.ids, R.M); A.bytes += R.M.byteLength; }
  if (ds.length) g.visibility(ds, vs);
  A.n++;
}
const rigLayer = (id, k, of) => registerLayer({
  id, views: ['flight'], order: ORDER.world, bits: BITS.world,
  create: common,
  update(ctx, { camera }) { const A = ctx.A, t0 = performance.now(), R = of(A.T); if (R && !A.made) rigOf(ctx, k, R); if (A.made) rigUpdate(ctx, k, camera); A.ms += performance.now() - t0; A.frames++; },
  dispose(ctx) { ctx.kit?.release(); },
});
rigLayer(PATTERN, PLANE, (T) => T.pattern);
rigLayer(HELI, SHUTTLE, (T) => T.heli);

// ---------- traffic.birds ----------
// one shape drawn many times, its records a module's (Held)
function heldOf(ctx, g, m) {
  const ix = indexOf(g), mi = ctx.instance(ctx.M.std); stdParams(ctx.kit, mi, m, ctx.white); g.boundingSphere || g.computeBoundingSphere(); const s = g.boundingSphere;
  return new Held(ctx, ctx.mesh({ ...stdLayout(g), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) }), mi, { r: s.radius * 1.5 + s.center.length(), tris: ix.length / 3 });
}
registerLayer({
  id: BIRDS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { await common(ctx); const { geometry, material } = ctx.A.T.birds; ctx.A.birds = heldOf(ctx, geometry, material); },
  update(ctx) {
    const A = ctx.A, t0 = performance.now(), on = ctx.on && !highHidden(A.W, A.T.group);
    const K = A.T.vehicles.K, k = K.nShapes, I = K.info, o = k * 9; if (on) A.bytes += A.birds.give(K.records(k, I), I[o + 1], I[o + 2] !== 0, I, o + 3); else A.birds.none(); ctx.gfx.visibility([A.birds.d], on && I[o + 1] > 0); /* (written each frame: kern/traffic.h fly) */
    A.ms += performance.now() - t0; A.frames++;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// ---------- traffic.boats ----------
// all of them one drawing (vehicle.js's lean family where their paint allows), a part table row a boat
function boatsOf(ctx, B, T) {
  const g = ctx.gfx, n = B.parts.length, w = n * REC, table = ctx.texture({ width: w, height: 1, format: 'rgba32f' }), base = { table, w, sent: null, fresh: true }, skinM = B.parts.map((_, k) => Array.from(T.subarray(k * 16, k * 16 + 16)));
  const R = TRAFFIC_LV.on ? leanOther(ctx, (ctx.own2 ||= new Set()), B.material, B.geometry, B.parts, { lodErr: TRAFFIC_LV.err, skinM, mode: 'b' }) : null;
  if (R) { for (const x of R.Is) g.setTexture(x.mi, 'parts', table, NEAREST()); if (R.fall) frameParams(ctx, R.fall.I); return { ...base, R, I: R.fall?.I || null, d: R.ps[0].d, ds: R.ps.map((p) => p.d), tris: R.tris }; }
  const I = makeInstance(ctx, B.material, (ctx.own2 ||= new Set()), 'b'), lay = vehLayout(B.geometry, B.parts, { partK: I.partK, liv: I.f.livery }), ix = vehIndices(B.geometry, B.parts, lay.n);
  const mesh = ctx.mesh({ vertexCount: lay.n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix });
  const d = ctx.drawable({ mesh, mi: I.mi, culling: false }); /* (they are spread over the sea) */
  g.setTexture(I.mi, 'parts', table, NEAREST()); frameParams(ctx, I); return { ...base, I, d, ds: [d], tris: ix.length / 3 };
}
registerLayer({
  id: BOATS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  create: common,
  update(ctx, { camera }) {
    const A = ctx.A, t0 = performance.now(), B = A.T.boats, on = ctx.on && !!camera && !highHidden(A.W, A.T.group); if (!B) return;
    if (!on) { if (A.boats) { ctx.gfx.visibility(A.boats.ds, false); A.boats.sent = false; ctx.gfx.visibility([A.sails.d], false); } return; }
    const K = A.T.movers.boats(camera.position); if (!A.boats) { A.boats = boatsOf(ctx, B, K.T); A.items.push(A.boats); A.sails = heldOf(ctx, B.sail.geometry, B.sail.material); }
    const it = A.boats; if (K.moved || it.fresh) { ctx.gfx.textureData(it.table, K.T, { width: it.w, height: 1 }); A.bytes += K.T.byteLength; }
    A.bytes += A.sails.give(K.R, K.I[1], K.moved || it.fresh, K.I, 3); it.fresh = false; it.sent = true;
    /* (the lean drawing's level: the chase-view lists while the nearest boat is far enough for them, about 40 m) */
    if (it.R) { setLod(ctx, it.R, lodOk(camera, null, TRAFFIC_LV.err, it.R.want, Math.sqrt(K.d2))); ctx.gfx.visibility(it.ds, leanShown(it.R, true)); } else ctx.gfx.visibility(it.ds, true);
    ctx.gfx.visibility([A.sails.d], K.I[1] > 0); if ((A.n & 15) === 0 && it.I) frameParams(ctx, it.I); A.n++; A.ms += performance.now() - t0; A.frames++;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// what the layers draw and cost (tools; notes/airport-area.md)
export function airWaterStats(layers) {
  const out = {};
  for (const id of [BIRDS, BOATS, PATTERN, HELI]) {
    const A = layers?.live?.get(id)?.ctx.A; if (!A) continue;
    const its = [...A.items, ...[A.birds, A.sails].filter(Boolean).map((x) => ({ sent: x.n > 0, tris: x.tris * x.n })), ...A.lamps.map((x) => ({ sent: x.on, tris: 0 }))];
    const ln = A.items.filter((x) => x.R);
    out[id] = { msPerFrame: A.frames ? A.ms / A.frames : 0, bytesPerFrame: A.frames ? A.bytes / A.frames : 0, drawables: its.length, shown: its.filter((x) => x.sent).length, tris: its.reduce((s, x) => s + (x.sent ? x.tris : 0), 0), far: !!A.far,
      lean: ln.length, leanBytes: ln.reduce((s, x) => s + x.R.bytes, 0), lodOn: ln.filter((x) => x.R.want).length, kinds: ln.flatMap((x) => x.R.ps.map((p) => p.I.kind || 'fallback')) };
  }
  return out;
}
