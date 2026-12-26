// (tools/test/thingsk.js: the layer as it was in JavaScript, before kern/things.h: src/gfx/layers/traffic.js of release 0abf6835b, but for what it asked of the compiled code: was.js)
// Road traffic in New mode (#642 P8): the cars, the trucks, the airport's ground vehicles and the parked cars
// (src/vehicles.js's one BatchedMesh), their contact shadows (the blobs) and their head and tail lights, and the traffic
// signals (src/signals.js). Notes: src/gfx/layers/notes/traffic-airports.md.
//
//     traffic.cars     ONE core mesh (every level of detail and wheel of every model, end to end), ONE instanced drawable a
//                      shape (its index range of the mesh); its records (matrix rows + paint, 64 bytes) are written by the
//                      traffic's own module (kern/traffic.h draw) once the camera is known: a car out of view is left out, a
//                      shape whose records are as they were is not sent again. Draws = the shapes in view this frame.
//                      Culling box per drawable: round its records. The contact shadows: one more shape. The lights: one
//                      points mesh, the first `n` slots rewritten each frame, its draw range.
//     traffic.signals  the poles, arms, heads and lamps: one instanced drawable each, their records the module's
//                      (kern/movers.h Lights), sent when it changed them.
// Materials: gfx/materials/inst_std_low.mat (_mask: the cars, alpha test; _blend: the blobs; plain: the signals) and
//   lamp_pts_low.mat (the lights). Frame-wide values from the core's global slots; per instance only what the three
//   material holds, sent when it changes (groundKit.js set).
import * as THREE from 'three';
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { def } from './defs.js';
import { kitFor } from '../../../../src/gfx/layers/groundKit.js';
import { shown } from '../../../../src/place.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Held, lampParams } from './threeKit.js';
import { carsDrawn, birdsDrawn, signalsDrawn, lampsLit } from './was.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */

export const CARS = 'traffic.cars', SIGNALS = 'traffic.signals';
const TEX = 4; // (texels a record: 3 matrix rows, colour)
const GROW = (n) => Math.max(16, 1 << Math.ceil(Math.log2(n + 1)));

// a layer's core objects destroyed before their owner is (users first: instance sets, drawables, material instances,
// meshes), the ctx's lists kept in step (the vehicles were made again: a new World, tools/test/parity_layers/traffic.py)
export function kill(ctx, insts, meshes) {
  const g = ctx.gfx, o = ctx.own, rm = (l, id) => { const k = l.indexOf(id); if (k >= 0) l.splice(k, 1); };
  for (const I of insts) if (I?.ins) { g.destroyInstances(I.ins); rm(o.instances, I.ins); }
  for (const I of insts) if (I) { g.destroyDrawable(I.d); rm(o.drawable, I.d); }
  for (const I of insts) if (I) { g.destroyInstance(I.mi); rm(o.mi, I.mi); ctx.kit.forget(I.mi); }
  for (const m of new Set(meshes)) { g.destroyMesh(m); rm(o.mesh, m); }
}

// ---------- traffic.cars ----------

async function carsCreate(ctx) {
  const F = ctx.flight; if (!F?.traffic?.vehicles) throw new Error('no traffic');
  ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
  ctx.T = { mask: await ctx.material('inst_std_low_mask'), blend: await ctx.material('inst_std_low_blend'), pts: await ctx.material('lamp_pts_low'),
    V: F.traffic.vehicles, shapes: null, geos: [], blob: null, lights: null, ms: 0, frames: 0, bytes: 0 };
}
function carsDrop(ctx) {
  const T = ctx.T, Lt = T.lights;
  kill(ctx, [...T.geos, T.blob, Lt && { d: Lt.d, mi: Lt.mi }], [T.shapes && T.mesh, T.blob?.mesh, Lt?.mesh].filter(Boolean));
  T.shapes = null; T.geos = []; T.blob = null; T.lights = null;
}
// the models in the core: their arrays end to end, one instanced drawable a shape (made when the models are in)
function carsBuild(ctx, V) {
  const T = ctx.T, kit = ctx.kit, G = V.shapes, nv = G.reduce((s, g) => s + g.attributes.position.count, 0), ni = G.reduce((s, g) => s + g.index.count, 0);
  const A = [new Float32Array(nv * 3), new Float32Array(nv * 3), new Float32Array(nv * 2)], I = new Uint32Array(ni), at = []; let v = 0, i = 0;
  for (const g of G) { const a = g.attributes, ix = g.index.array; A[0].set(a.position.array, v * 3); A[1].set(a.normal.array, v * 3); A[2].set(a.uv.array, v * 2); for (let k = 0; k < ix.length; k++) I[i + k] = ix[k] + v; at.push(i); i += ix.length; v += a.position.count; }
  const L = stdLayout({ attributes: { position: { array: A[0], count: nv, itemSize: 3 }, normal: { array: A[1], count: nv, itemSize: 3 }, uv: { array: A[2], count: nv, itemSize: 2 } } }, nv);
  const mesh = ctx.mesh({ vertexCount: nv, indexCount: ni, indexType: 'u32', attributes: L.attributes, buffers: L.buffers, indices: I, aabb: { center: [0, 1, 0], half: [10, 2, 10] } });
  T.geos = G.map((g, k) => { const mi = ctx.instance(T.mask), n = g.index.count; stdParams(kit, mi, V.paint, ctx.white, { paint: true, instColor: true }); return new Held(ctx, mesh, mi, { offset: at[k], count: n, r: g.boundingSphere.radius + g.boundingSphere.center.length(), tris: n / 3 }); });
  T.shapes = G; T.mesh = mesh;
  const b = V.blob, ix = indexOf(b.geometry), bm = ctx.mesh({ ...stdLayout(b.geometry), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(b.geometry) });
  const mi = ctx.instance(T.blend); stdParams(kit, mi, b.material, ctx.white);
  T.blob = new Held(ctx, bm, mi, { order: ORDER.transparent, blendOrder: 0, r: 4, tris: ix.length / 3 }); /* (the first of the blended draws: blend order 0) */
}
function lightsBuild(ctx, V) {
  const T = ctx.T, g = ctx.gfx, n = V.cars.length * 4, ix = Uint16Array.from({ length: n }, (_, i) => i);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: n, indexType: 'u16', primitive: 'points', indices: ix,
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }],
    buffers: [new Float32Array(n * 3), new Float32Array(n * 3)] });
  const mi = ctx.instance(T.pts), d = ctx.drawable({ mesh, mi, culling: false, order: ORDER.transparent });
  g.drawOrder(d, ORDER.transparent, { blendOrder: 1, globalBlend: true });
  ctx.kit.bind(mi, 'map', V.lamps.map);
  T.lights = { mesh, mi, d, n: -1 };
}
/* (each car culled against the camera, by a ball round it: before #642's budget count a shape's instances were all drawn
   wherever its box, round all of them, met the view: 35 m over Sixth Avenue it drew 296k car triangles for 47k) */
const FRU = new THREE.Frustum(), PV = new THREE.Matrix4(), PL = new Float64Array(24);
function planesOf(cam) {
  if (!cam?.isCamera) return null;
  FRU.setFromProjectionMatrix(PV.copy(cam.matrixWorld).invert().premultiply(cam.projectionMatrix)); FRU.planes.forEach((p, k) => { PL[k * 4] = p.normal.x; PL[k * 4 + 1] = p.normal.y; PL[k * 4 + 2] = p.normal.z; PL[k * 4 + 3] = p.constant; }); return PL;
}
function carsUpdate(ctx, frame) {
  const T = ctx.T, g = ctx.gfx, t0 = performance.now(), W = ctx.flight.world, V = ctx.flight.traffic?.vehicles;
  if (V !== T.V) { carsDrop(ctx); T.V = V; }
  if (!V) return;
  const on = ctx.on && shown(V.group) && !W.high; let bytes = 0;
  if (V.shapes && T.shapes !== V.shapes) carsBuild(ctx, V);
  if (T.shapes) {
    if (on) { const I = carsDrawn(V.K, planesOf(frame?.camera)), give = (q, k) => { bytes += q.give(V.K.E, I, k * 9); }; T.geos.forEach(give); give(T.blob, V.blob.shape); }
    else for (const q of [...T.geos, T.blob]) q.none();
    if (!T.lights) lightsBuild(ctx, V);
    const Lt = T.lights, l = on ? lampsLit(V.K) : null, n = l?.n || 0;
    if (n) { g.meshData(Lt.mesh, 0, l.p); g.meshData(Lt.mesh, 1, l.c); bytes += n * 24; }
    if (n && n !== Lt.n) g.drawRange(Lt.d, 0, n);
    g.visibility([Lt.d], n > 0); Lt.n = n; /* (absolute every frame: Layers.show) */
    lampParams(ctx.kit, Lt.mi, V.lamps);
  }
  T.bytes += bytes; T.lastBytes = bytes; T.ms += performance.now() - t0; T.frames++;
}

def({
  id: CARS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  create: carsCreate, update: carsUpdate,
  dispose(ctx) { ctx.kit?.release(); },
});

// ---------- traffic.signals ----------
function signalsUpdate(ctx) {
  const S = ctx.S, sig = ctx.flight.traffic?.vehicles?.signals, t0 = performance.now(), W = ctx.flight.world;
  if (sig !== S.sig) { if (S.parts) kill(ctx, S.parts.map((P) => P.inst), S.parts.map((P) => P.inst.mesh)); S.parts = null; S.sig = sig; }
  if (!sig?.K) return;
  const on = ctx.on && shown(ctx.flight.traffic.vehicles.group) && !W.high; let bytes = 0;
  if (!S.parts) S.parts = sig.parts.map(({ geometry: g, material, lit }) => {
    const ix = indexOf(g), mesh = ctx.mesh({ ...stdLayout(g), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) }), mi = ctx.instance(S.mat); g.boundingSphere || g.computeBoundingSphere();
    return { material, lit, inst: new Held(ctx, mesh, mi, { r: g.boundingSphere.radius + g.boundingSphere.center.length(), tris: ix.length / 3 }) };
  });
  const I = signalsDrawn(sig.K); S.parts.forEach((P, k) => {
    if (!on) { P.inst.none(); return; } stdParams(ctx.kit, P.inst.mi, P.material, ctx.white, { instColor: P.lit });
    bytes += P.inst.give(sig.K.E, I, k * 9);
  });
  S.bytes += bytes; S.lastBytes = bytes; S.ms += performance.now() - t0; S.frames++;
}
def({
  id: SIGNALS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    if (!ctx.flight?.traffic?.vehicles) throw new Error('no traffic');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    ctx.S = { mat: await ctx.material('inst_std_low'), parts: null, ms: 0, frames: 0, bytes: 0 };
  },
  update: signalsUpdate,
  dispose(ctx) { ctx.kit?.release(); },
});

