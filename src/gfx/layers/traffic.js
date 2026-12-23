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
import { canvasOf, pixelRatio } from '../canvasSize.js';
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { kitFor } from './groundKit.js';
import { PTS } from '../quality.js';
import { floatsOf } from '../../threeFast.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.cars': ['inst_std_low_mask', 'inst_std_low_blend', 'lamp_pts_low'],
  'traffic.signals': ['inst_std_low'],
};

export const CARS = 'traffic.cars', SIGNALS = 'traffic.signals';
const TEX = 4; // (texels a record: 3 matrix rows, colour)
const GROW = (n) => Math.max(16, 1 << Math.ceil(Math.log2(n + 1)));

// ---------- build side to core: a three geometry's arrays in inst_std_low's layout ----------
// (positions, normals, uvs as they are; the colour attribute FLOAT3 where there is one, else a constant white UBYTE4)
export function stdLayout(g, nv = g.attributes.position.count) {
  const A = g.attributes, f32 = (a, k) => floatsOf(a, k, nv);
  const col = A.color ? f32(A.color, 3) : new Uint8Array(nv * 4).fill(255);
  const attributes = [
    { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 },
    { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 },
    { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 },
    A.color ? { slot: 'custom1', type: 'f32x3', buffer: 3, offset: 0, stride: 12 } : { slot: 'custom1', type: 'u8x4', normalized: true, buffer: 3, offset: 0, stride: 4 },
  ];
  return { attributes, buffers: [f32(A.position, 3), f32(A.normal, 3), f32(A.uv, 2), col], vertexCount: nv };
}
export function indexOf(g) {
  const n = g.attributes.position.count;
  if (g.index) { const a = g.index.array; return n > 65535 || a instanceof Uint32Array ? Uint32Array.from(a) : Uint16Array.from(a); }
  return n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i);
}
export function boxOf(g) { g.boundingBox || g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), h = b.getSize(new THREE.Vector3()).multiplyScalar(0.5); return { center: [c.x, c.y, c.z], half: [h.x + 1e-3, h.y + 1e-3, h.z + 1e-3] }; }

// a three material's values as inst_std_low's parameters and render state (one material instance)
/* (asked every frame by many layers: when nothing it reads has changed since it last sent all of it (asSent), nothing is made or compared by name) */
const ST = new Float64Array(28);
function asSent(kit, mi, m, paint, instColor, vertexColors) {
  const c = m.color, e = m.emissive, t = m.map, q = ST; let k = 0;
  q[k++] = c ? c.r : 1; q[k++] = c ? c.g : 1; q[k++] = c ? c.b : 1; q[k++] = m.opacity ?? 1; q[k++] = e ? e.r : 0; q[k++] = e ? e.g : 0; q[k++] = e ? e.b : 0; q[k++] = m.emissiveIntensity ?? 1; q[k++] = m.roughness ?? 1; q[k++] = m.metalness ?? 0;
  q[k++] = m.side; q[k++] = m.alphaTest || 0; q[k++] = (paint ? 1 : 0) + (instColor ? 2 : 0) + (vertexColors ? 4 : 0) + (m.toneMapped === false ? 8 : 0) + (m.fog === false ? 16 : 0) + (m.depthWrite === false ? 32 : 0) + (m.depthTest === false ? 64 : 0) + (m.polygonOffset ? 128 : 0);
  q[k++] = m.polygonOffsetFactor || 0; q[k++] = m.polygonOffsetUnits || 0;
  if (t) { q[k++] = t.id; q[k++] = t.version; if (t.matrixAutoUpdate) { q[k++] = t.offset.x; q[k++] = t.offset.y; q[k++] = t.repeat.x; q[k++] = t.repeat.y; q[k++] = t.rotation; } else { const a = t.matrix.elements; q[k++] = a[0]; q[k++] = a[4]; q[k++] = a[6]; q[k++] = a[7]; q[k++] = 0; } } else { q[k++] = -1; q[k++] = 0; q[k++] = 0; q[k++] = 0; q[k++] = 0; q[k++] = 0; q[k++] = 0; }
  const r = m.roughnessMap || m.metalnessMap, i = m.emissiveMap; q[k++] = r ? r.id : -1; q[k++] = r ? r.version : 0; q[k++] = i ? i.id : -1; q[k++] = i ? i.version : 0;
  const S = kit.sentOf(mi), o = S.get('std'); if (!o) return false; for (let j = 0; j < k; j++) if (o[j] !== q[j]) return false; return true;
}
export function stdParams(kit, mi, m, white, { paint = false, instColor = false, vertexColors = !!m.vertexColors } = {}) {
  if (asSent(kit, mi, m, paint, instColor, vertexColors)) return; const now = ST.slice(); let all = true;
  const g = kit.gfx, lit = !!m.isMeshStandardMaterial, c = m.color || new THREE.Color(1, 1, 1), e = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1) : new THREE.Color(0, 0, 0);
  const map = m.map || null, rm = m.roughnessMap || m.metalnessMap || null, em = m.emissiveMap || null;
  const sent = kit.sentOf(mi);
  if ((!map || !(kit.bind(mi, 'map', map) || (all = false))) && sent.get('map') !== 'w') { g.setTexture(mi, 'map', white, SAMPLER.make()); sent.set('map', 'w'); }
  if ((!rm || !(kit.bind(mi, 'rmMap', rm) || (all = false))) && sent.get('rmMap') !== 'w') { g.setTexture(mi, 'rmMap', white, SAMPLER.make()); sent.set('rmMap', 'w'); }
  if ((!em || !(kit.bind(mi, 'emMap', em) || (all = false))) && sent.get('emMap') !== 'w') { g.setTexture(mi, 'emMap', white, SAMPLER.make()); sent.set('emMap', 'w'); }
  if (all) sent.set('std', now); else sent.delete('std'); /* (a picture still on its way: asked again) */
  let uvT = [1, 1, 0, 0]; if (map) { if (map.matrixAutoUpdate) map.updateMatrix(); const e = map.matrix.elements; uvT = [e[0], e[4], e[6], e[7]]; } /* (three's mapTransform; no rotation here) */
  kit.set(mi, [['diffuse', [c.r, c.g, c.b, m.opacity ?? 1]], ['emissive', [e.r, e.g, e.b]], ['pbr', [lit ? m.roughness ?? 1 : 1, lit ? m.metalness ?? 0 : 0, 0, 0]],
    ['uvT', uvT], ['fl3', [em ? 1 : 0, 0, 0, 0]], ['fl', [lit ? 1 : 0, map ? 1 : 0, rm && lit ? 1 : 0, paint ? 1 : 0]], ['fl2', [m.toneMapped === false ? 0 : 1, m.fog === false ? 0 : 1, vertexColors ? 1 : 0, instColor ? 1 : 0]]]);
  const dbl = m.side === THREE.DoubleSide;
  const st = [m.side, m.depthWrite, m.depthTest, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.alphaTest].join();
  if (sent.get('state') === st) return; sent.set('state', st);
  g.setState(mi, { cull: dbl ? 'none' : m.side === THREE.BackSide ? 'front' : 'back', doubleSided: dbl, depthWrite: m.depthWrite !== false, depthTest: m.depthTest !== false,
    polygonOffset: m.polygonOffset ? [m.polygonOffsetFactor, m.polygonOffsetUnits] : [0, 0], ...(m.alphaTest > 0 ? { maskThreshold: m.alphaTest } : {}) });
}
// a white 1x1 for samplers with nothing to read (the core binds no dummy: LAYERS.md); the layer's own
export function whiteOf(ctx) { const t = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); ctx.gfx.textureData(t, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 }); return t; }

// an instance matrix (16 floats, column-major, at o) and colour into a record at r
function rec(R, r, m, o, cr, cg, cb) {
  R[r] = m[o]; R[r + 1] = m[o + 4]; R[r + 2] = m[o + 8]; R[r + 3] = m[o + 12];
  R[r + 4] = m[o + 1]; R[r + 5] = m[o + 5]; R[r + 6] = m[o + 9]; R[r + 7] = m[o + 13];
  R[r + 8] = m[o + 2]; R[r + 9] = m[o + 6]; R[r + 10] = m[o + 10]; R[r + 11] = m[o + 14];
  R[r + 12] = cr; R[r + 13] = cg; R[r + 14] = cb; R[r + 15] = 1;
}
// one instanced drawable that grows: its records, count and box sent each frame it is given (absolute state)
export class Inst {
  constructor(ctx, mesh, mi, { offset = 0, count = 0xffffffff, order, blendOrder = null, r = 0, tris = 0 } = {}) {
    this.ctx = ctx; this.mesh = mesh; this.mi = mi; this.r = r; this.tris = tris; this.cap = 0; this.ins = 0; this.n = 0; this.sent = -1;
    this.d = ctx.drawable({ mesh, mi, offset, count, ...(order !== undefined ? { order } : {}) });
    if (blendOrder !== null) ctx.gfx.drawOrder(this.d, order, { blendOrder, globalBlend: true });
    this.R = new Float32Array(16 * TEX); this.b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    /* (#642 vertex cost: an instance set from the start, count 0. A drawable whose set came only with its first record
       was drawn once as a plain drawable until then, from the blank record: every car model never in view, its whole
       mesh as degenerate triangles, at street level 143 draws and 205k triangles a frame (tools/gfx/vertcount.py)) */
    this.cap = GROW(0); this.ins = ctx.instances({ drawable: this.d, mi, capacity: this.cap, texels: TEX, count: 0, sampler: 'inst' }); this.sent = 0; this.kept = -1;
  }
  begin() { this.n = 0; const b = this.b; b[0] = b[1] = b[2] = Infinity; b[3] = b[4] = b[5] = -Infinity; }
  rows() { return this.R; }
  room(n) { if (this.R.length < n * TEX * 4) { const R = new Float32Array(GROW(n) * TEX * 4); R.set(this.R); this.R = R; } }
  add(m, o, cr = 1, cg = 1, cb = 1) {
    this.room(this.n + 1); rec(this.R, this.n * TEX * 4, m, o, cr, cg, cb); this.n++;
    const b = this.b, x = m[o + 12], y = m[o + 13], z = m[o + 14]; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z; if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
  }
  // records to the core (only when `dirty`, else just the count), with a box round them (+ the shape's radius). Records
  // the same as the last ones sent are not sent again (G1, #642: about half of the street cars' tables were, every
  // frame: parked and waiting cars; the box is the records' own, so it is the same too)
  send(dirty = true) {
    const g = this.ctx.gfx, own = this.ctx.own;
    if (this.n > this.cap) { /* (a bigger table: the old set destroyed, a new one made, the ctx's list kept in step) */
      if (this.ins) { g.destroyInstances(this.ins); const k = own.instances.indexOf(this.ins); if (k >= 0) own.instances.splice(k, 1); }
      this.cap = GROW(this.n); this.ins = this.ctx.instances({ drawable: this.d, mi: this.mi, capacity: this.cap, texels: TEX, count: 0, sampler: 'inst' }); this.sent = -1; this.kept = -1; dirty = true;
    }
    if (!this.ins) return 0;
    let bytes = 0;
    if (this.n && dirty && !this.same(this.n * TEX * 4)) { g.instanceData(this.ins, 0, this.n, TEX, this.rows()); bytes += this.n * TEX * 16; this.keep(this.n * TEX * 4);
      const b = this.b, r = this.r; g.instanceBounds(this.ins, { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + r, (b[4] - b[1]) / 2 + r, (b[5] - b[2]) / 2 + r] }); }
    if (this.n !== this.sent) { g.instanceCount(this.ins, this.n); this.sent = this.n; }
    return bytes;
  }
  // the first k floats of the records as last sent (kept: how many; -1 none)
  same(k) { const L = this.L, R = this.R; if (this.kept !== k || !L) return false; for (let i = 0; i < k; i++) if (L[i] !== R[i]) return false; return true; }
  keep(k) { if (!this.L || this.L.length < k) this.L = new Float32Array(this.R.length); this.L.set(this.R.subarray(0, k)); this.kept = k; }
}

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
function shownGroup(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
// an instanced drawable whose records a module writes (R: where they are, n: how many, changed: not what it had last time, box: round
// their places): sent as they are, only when they changed (or this drawable has none of them yet). A module's table I has 9 numbers of each at o:
// where, n, changed, box (E: the module)
export class Held extends Inst {
  give(E, I, o = 0, changed = I[o + 2] !== 0) {
    const n = (this.n = I[o + 1]), fresh = this.fresh !== false, big = n > this.cap; this.E = E; this.at = I[o]; if (n) for (let k = 0; k < 6; k++) this.b[k] = I[o + 3 + k];
    this.kept = changed || fresh || big ? -1 : n * TEX * 4; const sent = this.send(this.kept < 0); if (n) this.fresh = false; return sent;
  }
  rows() { return new Float32Array(this.E.memory.buffer, this.at, this.n * TEX * 4); }
  same() { return false; } keep() {} none() { this.n = 0; this.fresh = true; this.send(false); }
}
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
  T.geos = G.map((g, k) => { const mi = ctx.instance(T.mask), n = g.index.count; stdParams(kit, mi, V.paint, ctx.white, { paint: true, instColor: true }); return new Held(ctx, mesh, mi, { offset: at[k], count: n, r: V.K.radii[k], tris: n / 3 }); });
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
const LAMP = new Float64Array(10);
export function lampParams(kit, mi, m, extra = {}) {
  const c = canvasOf(), pr = pixelRatio(), col = m.color, q = LAMP, was = kit.sentOf(mi).get('lamp'); /* (asked every frame: nothing it reads has changed, nothing made) */
  q[0] = m.size * PTS.k; q[1] = m.sizeAttenuation === false ? 0 : 1; q[2] = m.opacity ?? 1; q[3] = m.fog === false ? 0 : 1; q[4] = (c?.height || 2) / 2; q[5] = pr; q[6] = extra.dim ? 1 : 0; q[7] = col.r; q[8] = col.g; q[9] = col.b;
  let same = !!was; for (let i = 0; same && i < 10; i++) same = was[i] === q[i]; if (same) return; kit.sentOf(mi).set('lamp', q.slice());
  kit.set(mi, [['pts', [m.size * PTS.k, m.sizeAttenuation === false ? 0 : 1, m.opacity ?? 1, m.fog === false ? 0 : 1]], ['pts2', [(c?.height || 2) / 2, pr, extra.dim ? 1 : 0, 0]], ['color', [col.r, col.g, col.b]]]);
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
  const on = ctx.on && shownGroup(V.group) && !W.high; let bytes = 0;
  if (V.shapes && T.shapes !== V.shapes) carsBuild(ctx, V);
  if (T.shapes) {
    if (on) { const I = V.K.draw(planesOf(frame?.camera)), give = (q, k) => { bytes += q.give(V.K.E, I, k * 9); }; T.geos.forEach(give); give(T.blob, V.blob.shape); }
    else for (const q of [...T.geos, T.blob]) q.none();
    if (!T.lights) lightsBuild(ctx, V);
    const Lt = T.lights, l = on ? V.K.lamps : null, n = l?.n || 0;
    if (n) { g.meshData(Lt.mesh, 0, l.p); g.meshData(Lt.mesh, 1, l.c); bytes += n * 24; }
    if (n && n !== Lt.n) g.drawRange(Lt.d, 0, n);
    g.visibility([Lt.d], n > 0); Lt.n = n; /* (absolute every frame: Layers.show) */
    lampParams(ctx.kit, Lt.mi, V.lamps);
  }
  T.bytes += bytes; T.lastBytes = bytes; T.ms += performance.now() - t0; T.frames++;
}

registerLayer({
  id: CARS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  create: carsCreate, update: carsUpdate,
  dispose(ctx) { ctx.kit?.release(); },
});

// ---------- traffic.signals ----------
function signalsUpdate(ctx) {
  const S = ctx.S, sig = ctx.flight.traffic?.vehicles?.signals, t0 = performance.now(), W = ctx.flight.world;
  if (sig !== S.sig) { if (S.parts) kill(ctx, S.parts.map((P) => P.inst), S.parts.map((P) => P.inst.mesh)); S.parts = null; S.sig = sig; }
  if (!sig?.K) return;
  const on = ctx.on && shownGroup(ctx.flight.traffic.vehicles.group) && !W.high; let bytes = 0;
  if (!S.parts) S.parts = sig.parts.map(({ geometry: g, material, lit }) => {
    const ix = indexOf(g), mesh = ctx.mesh({ ...stdLayout(g), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) }), mi = ctx.instance(S.mat); g.boundingSphere || g.computeBoundingSphere();
    return { material, lit, inst: new Held(ctx, mesh, mi, { r: g.boundingSphere.radius + g.boundingSphere.center.length(), tris: ix.length / 3 }) };
  });
  const I = sig.K.info; S.parts.forEach((P, k) => {
    if (!on) { P.inst.none(); return; } stdParams(ctx.kit, P.inst.mi, P.material, ctx.white, { instColor: P.lit });
    bytes += P.inst.give(sig.K.E, I, k * 9); sig.K.sent(k);
  });
  S.bytes += bytes; S.lastBytes = bytes; S.ms += performance.now() - t0; S.frames++;
}
registerLayer({
  id: SIGNALS, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    if (!ctx.flight?.traffic?.vehicles) throw new Error('no traffic');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    ctx.S = { mat: await ctx.material('inst_std_low'), parts: null, ms: 0, frames: 0, bytes: 0 };
  },
  update: signalsUpdate,
  dispose(ctx) { ctx.kit?.release(); },
});

// what the layers draw and cost (tools; the figures in notes/traffic-airports.md)
export function trafficStats(layers) {
  const out = {};
  const C = layers?.live?.get(CARS)?.ctx.T;
  if (C) { const used = C.geos.filter((q) => q && q.n);
    out.cars = { msPerFrame: C.frames ? C.ms / C.frames : 0, bytesPerFrame: C.frames ? C.bytes / C.frames : 0, lastBytes: C.lastBytes, geometries: C.geos.filter(Boolean).length,
      draws: used.length + (C.blob?.n ? 1 : 0) + (C.lights?.n > 0 ? 1 : 0), instances: used.reduce((s, q) => s + q.n, 0), tris: used.reduce((s, q) => s + q.n * q.tris, 0),
      blobs: C.blob?.n || 0, lights: Math.max(0, C.lights?.n || 0) }; }
  const S = layers?.live?.get(SIGNALS)?.ctx.S;
  if (S?.parts) out.signals = { msPerFrame: S.frames ? S.ms / S.frames : 0, bytesPerFrame: S.frames ? S.bytes / S.frames : 0, draws: S.parts.filter((p) => p.inst.n).length, tris: S.parts.reduce((s, p) => s + p.inst.n * p.inst.tris, 0) };
  return out;
}
