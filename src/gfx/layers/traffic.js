// Road traffic in New mode (#642 P8): the cars, the trucks, the airport's ground vehicles and the parked cars
// (src/vehicles.js's one BatchedMesh), their contact shadows (the blobs) and their head and tail lights, and the traffic
// signals (src/signals.js). Notes: src/gfx/layers/notes/traffic-airports.md.
//
//   build side   unchanged and shared: vehicles.js and signals.js deal their instances (which car in which slot, its
//                level of detail, its matrix and paint) into three's BatchedMesh / InstancedMesh / Points every frame,
//                as they always have; trafficModels.js loads the models (three's GLTFLoader) as plain geometry
//   Classic      unchanged: those three objects
//   New          this module, reading only the arrays those objects hold (no scene-graph mirror):
//     traffic.cars     the batch: ONE core mesh (the batch's own vertex and index buffers, every level of detail of
//                      every model), ONE instanced drawable per model geometry (its index range of the mesh), each
//                      with its instances' records (matrix rows + paint, 64 bytes) from the batch's own matrices and
//                      colours, regrouped by geometry every frame. A BatchedMesh draws any geometry in any slot, the core
//                      has no multi-draw, so this is the core's instancing for many copies of one shape: draws = the
//                      geometries in use this frame (no draw for a geometry with no instance). Culling box per drawable:
//                      the box round its instances this frame; the levels of detail are by distance (35 / 150 m at
//                      Low), so a near level's box is the few blocks round the camera, the far level's the draw distance
//                      (the grain the traffic streams by: vehicles.js draws the lanes within it).
//                      The blobs: one instanced drawable (the InstancedMesh's matrices). The lights: one points mesh,
//                      the first `drawn` slots rewritten each frame (vehicles.js packs them), its draw range.
//     traffic.signals  the four InstancedMeshes (poles, arms, heads, lamps): one instanced drawable each, records sent
//                      when signals.js marked them (needsUpdate: version), the lamps' colours from its instanceColor.
// Materials: gfx/materials/inst_std_low.mat (_mask: the cars, alpha test; _blend: the blobs; plain: the signals) and
//   lamp_pts_low.mat (the lights). Frame-wide values from the core's global slots; per instance only what the three
//   material holds, sent when it changes (groundKit.js set).
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { kitFor } from './groundKit.js';
import { PTS } from '../quality.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.cars': ['inst_std_low_mask', 'inst_std_low_blend', 'lamp_pts_low'],
  'traffic.signals': ['inst_std_low'],
};

export const CARS = 'traffic.cars', SIGNALS = 'traffic.signals';
const TEX = 4; // (texels a record: 3 matrix rows, colour)
const WHITE = new Float32Array([1, 1, 1, 1]);
const GROW = (n) => Math.max(16, 1 << Math.ceil(Math.log2(n + 1)));

// ---------- build side to core: a three geometry's arrays in inst_std_low's layout ----------
// (positions, normals, uvs as they are; the colour attribute FLOAT3 where there is one, else a constant white UBYTE4)
export function stdLayout(g, nv = g.attributes.position.count) {
  const A = g.attributes, f32 = (a, k) => (a ? (a.array instanceof Float32Array && a.itemSize === k && !a.isInterleavedBufferAttribute ? a.array.subarray(0, nv * k) : Float32Array.from({ length: nv * k }, (_, i) => a.getComponent((i / k) | 0, i % k))) : new Float32Array(nv * k));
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
export function stdParams(kit, mi, m, white, { paint = false, instColor = false, vertexColors = !!m.vertexColors } = {}) {
  const g = kit.gfx, lit = !!m.isMeshStandardMaterial, c = m.color || new THREE.Color(1, 1, 1), e = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1) : new THREE.Color(0, 0, 0);
  const map = m.map || null, rm = m.roughnessMap || m.metalnessMap || null, em = m.emissiveMap || null;
  const sent = kit.sentOf(mi);
  if ((!map || !kit.bind(mi, 'map', map)) && sent.get('map') !== 'w') { g.setTexture(mi, 'map', white, SAMPLER.make()); sent.set('map', 'w'); }
  if ((!rm || !kit.bind(mi, 'rmMap', rm)) && sent.get('rmMap') !== 'w') { g.setTexture(mi, 'rmMap', white, SAMPLER.make()); sent.set('rmMap', 'w'); }
  if ((!em || !kit.bind(mi, 'emMap', em)) && sent.get('emMap') !== 'w') { g.setTexture(mi, 'emMap', white, SAMPLER.make()); sent.set('emMap', 'w'); }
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
    if (this.n && dirty && !this.same(this.n * TEX * 4)) { g.instanceData(this.ins, 0, this.n, TEX, this.R); bytes += this.n * TEX * 16; this.keep(this.n * TEX * 4);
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
async function carsCreate(ctx) {
  const F = ctx.flight; if (!F?.traffic?.vehicles) throw new Error('no traffic');
  ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
  ctx.T = { mask: await ctx.material('inst_std_low_mask'), blend: await ctx.material('inst_std_low_blend'), pts: await ctx.material('lamp_pts_low'),
    V: F.traffic.vehicles, batch: null, geos: [], blobs: null, lights: null, ms: 0, frames: 0, bytes: 0 };
}
function carsDrop(ctx) {
  const T = ctx.T, Lt = T.lights;
  kill(ctx, [...T.geos, T.blobs?.inst, Lt && { d: Lt.d, mi: Lt.mi }], [T.batch && T.mesh, T.blobs?.inst.mesh, Lt?.mesh].filter(Boolean));
  T.batch = null; T.geos = []; T.blobs = null; T.lights = null;
}
// the batch's geometry in the core, one instanced drawable per geometry (made when the models are in)
function carsBuild(ctx, B) {
  const T = ctx.T, kit = ctx.kit, G = B.geometry, nv = G.attributes.position.count, L = stdLayout(G, nv);
  const gi = B._geometryInfo, src = G.index.array, I = new Uint32Array(src.length);
  for (let k = 0; k < gi.length; k++) { /* (each geometry's indices: three's own, absolute or from its vertexStart: made absolute here) */
    const q = gi[k]; if (!q || q.active === false) continue; let lo = Infinity; for (let i = 0; i < q.indexCount; i++) lo = Math.min(lo, src[q.indexStart + i]);
    const off = lo >= q.vertexStart ? 0 : q.vertexStart; for (let i = 0; i < q.indexCount; i++) I[q.indexStart + i] = src[q.indexStart + i] + off;
  }
  const mesh = ctx.mesh({ vertexCount: nv, indexCount: I.length, indexType: 'u32', attributes: L.attributes, buffers: L.buffers, indices: I, aabb: { center: [0, 1, 0], half: [10, 2, 10] } });
  const sph = new THREE.Sphere();
  T.geos = gi.map((q, k) => {
    if (!q || q.active === false || !q.indexCount) return null;
    const mi = ctx.instance(T.mask); stdParams(kit, mi, B.material, ctx.white, { paint: true, instColor: true });
    B.getBoundingSphereAt(k, sph);
    return new Inst(ctx, mesh, mi, { offset: q.indexStart, count: q.indexCount, r: sph.radius + Math.hypot(sph.center.x, sph.center.y, sph.center.z), tris: q.indexCount / 3 });
  });
  T.batch = B; T.mesh = mesh; ctx.letGo(G); /* (#642 keep meshes: this flight's batch, read once here: its arrays let go once its bounds are in, gpuFree.js coreSent) */
}
function blobsBuild(ctx, bl) {
  const T = ctx.T, L = stdLayout(bl.geometry), ix = indexOf(bl.geometry);
  const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(bl.geometry) });
  const mi = ctx.instance(T.blend); stdParams(ctx.kit, mi, bl.material, ctx.white);
  /* (renderOrder -1: the first of the blended draws, as three sorts them: blend order 0) */
  T.blobs = { o: bl, inst: new Inst(ctx, mesh, mi, { order: ORDER.transparent, blendOrder: 0, r: 4, tris: ix.length / 3 }) };
}
function lightsBuild(ctx, pts) {
  const T = ctx.T, g = ctx.gfx, A = pts.geometry.attributes, n = A.position.count;
  const ix = n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: n, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: 'points', indices: ix,
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }],
    buffers: [new Float32Array(n * 3), new Float32Array(n * 3)] });
  const mi = ctx.instance(T.pts), d = ctx.drawable({ mesh, mi, culling: false, order: ORDER.transparent });
  g.drawOrder(d, ORDER.transparent, { blendOrder: 1, globalBlend: true });
  ctx.kit.bind(mi, 'map', pts.material.map);
  T.lights = { o: pts, mesh, mi, d, n: -1 };
}
export function lampParams(kit, mi, m, extra = {}) {
  const c = globalThis.document?.getElementById('c'), pr = c && c.clientWidth ? c.width / c.clientWidth : 1, col = m.color;
  kit.set(mi, [['pts', [m.size * PTS.k, m.sizeAttenuation === false ? 0 : 1, m.opacity ?? 1, m.fog === false ? 0 : 1]], ['pts2', [(c?.height || 2) / 2, pr, extra.dim ? 1 : 0, 0]], ['color', [col.r, col.g, col.b]]]);
}

/* (each car culled against the camera's frustum, its sphere (the geometry's, about the car's origin: Inst r) through its
   matrix, as three's BatchedMesh culls per object in Classic (perObjectFrustumCulled). Before (#642's budget count) a
   geometry's instances were all drawn wherever its box, round all of them, met the frustum: 35 m over Sixth Avenue
   (pose B) New drew 296k car triangles, Classic 47k; at 150 m (pose A) 90k against 20k) */
const FRU = new THREE.Frustum(), PV = new THREE.Matrix4(), SPH = new THREE.Sphere();
function frustumOf(cam) {
  if (!cam?.isCamera) return null;
  PV.copy(cam.matrixWorld).invert().premultiply(cam.projectionMatrix); return FRU.setFromProjectionMatrix(PV);
}
function inView(fr, m, o, r) {
  const sx = Math.hypot(m[o], m[o + 1], m[o + 2]), sy = Math.hypot(m[o + 4], m[o + 5], m[o + 6]), sz = Math.hypot(m[o + 8], m[o + 9], m[o + 10]);
  SPH.center.set(m[o + 12], m[o + 13], m[o + 14]); SPH.radius = r * Math.max(sx, sy, sz); return fr.intersectsSphere(SPH);
}
function carsUpdate(ctx, frame) {
  const T = ctx.T, g = ctx.gfx, t0 = performance.now(), W = ctx.flight.world, V = ctx.flight.traffic?.vehicles;
  if (V !== T.V) { carsDrop(ctx); T.V = V; }
  if (!V) return;
  const on = ctx.on && shownGroup(V.group) && !W.high; let bytes = 0;
  const B = V.batch;
  if (B && T.batch !== B) carsBuild(ctx, B);
  if (B) {
    for (const q of T.geos) q?.begin();
    if (on && B.visible) {
      const info = B._instanceInfo, md = B._matricesTexture.image.data, cd = B._colorsTexture?.image.data, fr = B.perObjectFrustumCulled === false ? null : frustumOf(frame?.camera);
      for (let i = 0; i < info.length; i++) {
        const ii = info[i]; if (!ii || !ii.active || !ii.visible) continue; const q = T.geos[ii.geometryIndex]; if (!q) continue;
        if (fr && !inView(fr, md, i * 16, q.r)) continue;
        if (cd) q.add(md, i * 16, cd[i * 4], cd[i * 4 + 1], cd[i * 4 + 2]); else q.add(md, i * 16);
      }
    }
    for (const q of T.geos) if (q) bytes += q.send();
  }
  const bl = V.blobs;
  if (bl && T.blobs?.o !== bl) blobsBuild(ctx, bl);
  if (bl) { const I = T.blobs.inst, m = bl.instanceMatrix.array; I.begin();
    if (on && bl.visible) for (let i = 0; i < bl.count; i++) I.add(m, i * 16);
    stdParams(ctx.kit, I.mi, bl.material, ctx.white); bytes += I.send(); }
  const pts = V.lights;
  if (pts && T.lights?.o !== pts) lightsBuild(ctx, pts);
  if (pts) { const Lt = T.lights, A = pts.geometry.attributes, n = on && pts.visible ? Math.min(pts.geometry.drawRange.count, A.position.count) : 0;
    if (n) { g.meshData(Lt.mesh, 0, A.position.array.subarray(0, n * 3)); g.meshData(Lt.mesh, 1, A.color.array.subarray(0, n * 3)); bytes += n * 24; }
    if (n && n !== Lt.n) g.drawRange(Lt.d, 0, n);
    g.visibility([Lt.d], n > 0 && ctx.on); Lt.n = n; /* (absolute every frame: Layers.show) */
    lampParams(ctx.kit, Lt.mi, pts.material); }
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
  if (!sig?.heads) return;
  const on = ctx.on && shownGroup(ctx.flight.traffic.vehicles.group) && !W.high; let bytes = 0;
  if (!S.parts) S.parts = [sig.poles, sig.arms, sig.heads, sig.lamps].map((o) => {
    const L = stdLayout(o.geometry), ix = indexOf(o.geometry);
    const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(o.geometry) });
    const mi = ctx.instance(S.mat); o.geometry.boundingSphere || o.geometry.computeBoundingSphere();
    return { o, inst: new Inst(ctx, mesh, mi, { r: o.geometry.boundingSphere.radius + o.geometry.boundingSphere.center.length(), tris: ix.length / 3 }), mv: -1, cv: -1, on: null };
  });
  for (const P of S.parts) {
    const o = P.o, I = P.inst, vis = on && o.visible, n = vis ? o.count : 0, mv = o.instanceMatrix.version, cv = o.instanceColor?.version ?? 0;
    const dirty = mv !== P.mv || cv !== P.cv || vis !== P.on;
    if (dirty) { I.begin(); const m = o.instanceMatrix.array, c = o.instanceColor?.array;
      for (let i = 0; i < n; i++) if (c) I.add(m, i * 16, c[i * 3], c[i * 3 + 1], c[i * 3 + 2]); else I.add(m, i * 16);
      P.mv = mv; P.cv = cv; P.on = vis; }
    stdParams(ctx.kit, I.mi, o.material, ctx.white, { instColor: !!o.instanceColor });
    bytes += I.send(dirty);
  }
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
      draws: used.length + (C.blobs?.inst.n ? 1 : 0) + (C.lights?.n > 0 ? 1 : 0), instances: used.reduce((s, q) => s + q.n, 0), tris: used.reduce((s, q) => s + q.n * q.tris, 0),
      blobs: C.blobs?.inst.n || 0, lights: Math.max(0, C.lights?.n || 0) }; }
  const S = layers?.live?.get(SIGNALS)?.ctx.S;
  if (S?.parts) out.signals = { msPerFrame: S.frames ? S.ms / S.frames : 0, bytesPerFrame: S.frames ? S.bytes / S.frames : 0, draws: S.parts.filter((p) => p.inst.n).length, tris: S.parts.reduce((s, p) => s + p.inst.n * p.inst.tris, 0) };
  return out;
}
