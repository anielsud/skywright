// (tools/test/structk.js: what the layers here share as it was in JavaScript: src/gfx/layers/threeKit.js of 8112df832)
// What the layers still drawn from JavaScript with the plain programs share: a three geometry's arrays and a three material's numbers as inst_std_low,
// building_low_ddn and lamp_pts_low take them (signs.js, hangar.js, tunnel.js, furniture.js, destruct.js, sites.js, landmarkBridges.js, roadStructures.js).
// The airport, the traffic and what flies and floats have theirs in C++ (src/thingsK.js, kern/things.h); this goes when those layers do.
import { canvasOf, pixelRatio } from '../../../../src/gfx/canvasSize.js';
import * as THREE from 'three';
import { ORDER } from '../../../../src/gfx/layers.js';
import { SAMPLER } from '../../../../src/gfx/gfx.js';
import { quats } from '../../../../src/gfx/quats.js';
import { facHalves } from '../../../../src/gfx/layers/wallPics.js';
import { makeInstance, layout as vehLayout, meshOf as vehMesh, frameParams, leanOther } from './vehicle.js';
import { BLD_U, FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../../../src/buildings.js';
import { NCELL, NFAC } from '../../../../src/facades.js';
import { PTS } from '../../../../src/gfx/quality.js';
import { floatsOf } from '../../../../src/threeFast.js';

const TEX = 4, REC = 4; // (texels a record: 3 matrix rows, colour; a part's)
const GROW = (n) => Math.max(16, 1 << Math.ceil(Math.log2(n + 1)));
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const NEAREST = () => SAMPLER.make({ min: 'nearest', mag: 'nearest' });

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
const LAMP = new Float64Array(10);
export function lampParams(kit, mi, m, extra = {}) {
  const c = canvasOf(), pr = pixelRatio(), col = m.color, q = LAMP, was = kit.sentOf(mi).get('lamp'); /* (asked every frame: nothing it reads has changed, nothing made) */
  q[0] = m.size * PTS.k; q[1] = m.sizeAttenuation === false ? 0 : 1; q[2] = m.opacity ?? 1; q[3] = m.fog === false ? 0 : 1; q[4] = (c?.height || 2) / 2; q[5] = pr; q[6] = extra.dim ? 1 : 0; q[7] = col.r; q[8] = col.g; q[9] = col.b;
  let same = !!was; for (let i = 0; same && i < 10; i++) same = was[i] === q[i]; if (same) return; kit.sentOf(mi).set('lamp', q.slice());
  kit.set(mi, [['pts', [m.size * PTS.k, m.sizeAttenuation === false ? 0 : 1, m.opacity ?? 1, m.fog === false ? 0 : 1]], ['pts2', [(c?.height || 2) / 2, pr, extra.dim ? 1 : 0, 0]], ['color', [col.r, col.g, col.b]]]);
}


// ---------- the town building material (lean, Low) for a Builder's geometry ----------
// POSITION f32x3 (metres), TANGENTS i16x4 n (the int8 normal as a quaternion), UV0 f32x2, CUSTOM0 u8x4 n (colour),
// CUSTOM1 u8x4 (atl), CUSTOM2 u8x4 (dmg in x): building_low.mat's slots, as buildings.js lays out a skyline block
export function bldMesh(ctx, g) {
  const A = g.attributes, n = A.position.count;
  const col = new Uint8Array(n * 4), dmg = new Uint8Array(n * 4), c = A.color.array, d = A.dmg.array;
  for (let v = 0; v < n; v++) { col[v * 4] = c[v * 3]; col[v * 4 + 1] = c[v * 3 + 1]; col[v * 4 + 2] = c[v * 3 + 2]; col[v * 4 + 3] = 255; dmg[v * 4] = d[v]; }
  const pos = A.position.array instanceof Float32Array ? A.position.array : Float32Array.from(A.position.array);
  const uv = A.uv.array instanceof Float32Array ? A.uv.array : Float32Array.from(A.uv.array);
  const ix = indexOf(g);
  const attributes = [
    { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
    { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }, { slot: 'custom0', type: 'u8x4', normalized: true, buffer: 3, offset: 0, stride: 4 },
    { slot: 'custom1', type: 'u8x4', buffer: 4, offset: 0, stride: 4 }, { slot: 'custom2', type: 'u8x4', buffer: 5, offset: 0, stride: 4 }];
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes,
    buffers: [pos, quats(A.normal.array, 0, n, new Int16Array(n * 4)), uv, col, A.atl.array.subarray(0, n * 4), dmg], indices: ix, aabb: boxOf(g) });
  return { mesh, tris: ix.length / 3 };
}
// the tables building_low reads besides the atlas (per layer: the facade words, per-code constants, damage slots)
export function bldTables(ctx) {
  if (ctx.bt) return ctx.bt;
  const g = ctx.gfx, tex = (w, h, format, data) => { const id = ctx.texture({ width: w, height: h, format }); g.textureData(id, data, { width: w, height: h }); return id; };
  return (ctx.bt = { fac: tex(2, NFAC, 'rgba32f', facHalves()), facVer: FAC_UTEX.version, codes: tex(NCELL, 2, 'rgba32f', codeTable()), dmg: tex(1 + DMG_HOLES, DMG_SLOTS, 'rgba32f', DMG.data), dmgVer: DMG.tex.version, one: tex(1, 1, 'rgba32f', new Float32Array(4)) });
}
// a material instance of building_low_ddn for a lean building material (the cut-out program: world.js never gives the
// airport's meshes the solid twin), its atlas through the flight's kit (uploaded once, again when repainted)
export function bldInstance(ctx, mat, m) {
  const g = ctx.gfx, T = bldTables(ctx), mi = ctx.instance(m), near = NEAREST();
  g.setTexture(mi, 'tFacU', T.fac, near); g.setTexture(mi, 'codes', T.codes, near); g.setTexture(mi, 'tDmg', T.dmg, near); g.setTexture(mi, 'inst', T.one, near);
  g.setParam(mi, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const I = { mi, mat }; bldParams(ctx, I); return I;
}
// per frame: what changes (the window values, the night factor, a repainted atlas, new facade programs, damage); each
// sent only when it changed (kit.set, kit.bind)
const BP = new Float64Array(24);
export function bldParams(ctx, I) {
  const kit = ctx.kit, m = I.mat, A = m._A, e = m.emissive, k = m.emissiveIntensity ?? 1, c = m.color, L = BLD_U.uLit.value, F = BLD_U.uProf.value, q = BP, was = I.was; let n = 0;
  q[n++] = c.r; q[n++] = c.g; q[n++] = c.b; q[n++] = e.r * k; q[n++] = e.g * k; q[n++] = e.b * k; q[n++] = BLD_U.uDay.value; q[n++] = BLD_U.uDark.value; q[n++] = m.alphaTest; q[n++] = m.opacity ?? 1;
  q[n++] = L.x; q[n++] = L.y; q[n++] = L.z; q[n++] = L.w; q[n++] = F.x; q[n++] = F.y; q[n++] = F.z; q[n++] = F.w; q[n++] = A.map.id; q[n++] = A.map.version; q[n++] = A.data.id; q[n++] = A.data.version; q[n++] = A.avg.id; q[n++] = A.avg.version;
  if (was) { let same = true; for (let i = 0; same && i < n; i++) same = was[i] === q[i] || (q[i] !== q[i] && was[i] !== was[i]); if (same) return; } /* (NaN: a number it hasn't got) */
  const now = q.slice(), all = [kit.bind(I.mi, 'map', A.map), kit.bind(I.mi, 'tData', A.data), kit.bind(I.mi, 'tAvg', A.avg)].every(Boolean); I.was = all ? now : null; /* (a picture still on its way: asked again) */
  kit.set(I.mi, [['diffuse', [c.r, c.g, c.b]], ['emissive', [e.r * k, e.g * k, e.b * k]], ['bld', [BLD_U.uDay.value, BLD_U.uDark.value, m.alphaTest, m.opacity ?? 1]], ['uLit', L.toArray()], ['uProf', F.toArray()]]);
}
export function bldFrame(ctx) {
  const T = ctx.bt; if (!T) return;
  if (FAC_UTEX.version !== T.facVer) { ctx.gfx.textureData(T.fac, facHalves(), { width: 2, height: NFAC }); T.facVer = FAC_UTEX.version; }
  if (DMG.tex.version !== T.dmgVer) { ctx.gfx.textureData(T.dmg, DMG.data, { width: 1 + DMG_HOLES, height: DMG_SLOTS }); T.dmgVer = DMG.tex.version; }
}

// a three mesh drawn with inst_std_low (one instance record: identity; the transform the mesh's matrixWorld, sent when
// it moved), its material's values each frame (kit.set: only changes go)
export function stdItem(ctx, o, m) {
  const L = stdLayout(o.geometry), ix = indexOf(o.geometry);
  const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(o.geometry) });
  const mi = ctx.instance(m); stdParams(ctx.kit, mi, o.material, ctx.white);
  const I = new Inst(ctx, mesh, mi, { tris: ix.length / 3 }); I.add(IDENT, 0); I.send(); ctx.gfx.instanceBounds(I.ins, boxOf(o.geometry));
  o.updateMatrixWorld(); ctx.gfx.xformList([I.d], new Float32Array(o.matrixWorld.elements));
  return { o, d: I.d, mi, I, tris: ix.length / 3, sent: null, m: o.matrixWorld.elements.slice(), std: true };
}
// a three mesh drawn with vehicle_low_a (vehicle.js's harvest: no part table, the transform its matrixWorld)
export function vehItem(ctx, o) {
  const g = o.geometry, n = g.attributes.position.count, r = [{ part: 0, vs: 0, vc: n, is: 0, ic: g.index ? g.index.count : n }];
  o.updateMatrixWorld();
  /* (#642 vehicles rest: on the lean family where it can be: one identity row for its part table, the transform its matrixWorld) */
  const R = leanOther(ctx, (ctx.own2 ||= new Set()), o.material, g, r, { dr: { transform: o.matrixWorld.elements }, aabb: boxOf(g), skinM: [o.matrixWorld.elements], mode: 'a' });
  if (R) { for (const x of R.L.Is) ctx.gfx.setTexture(x.mi, 'parts', identityRow(ctx), NEAREST()); if (R.fall) frameParams(ctx, R.fall.I); return { o, R, I: R.fall?.I || null, d: R.ps[0].d, ds: R.ps.map((p) => p.d), tris: R.tris, sent: null, m: o.matrixWorld.elements.slice() }; }
  const I = makeInstance(ctx, o.material, (ctx.own2 ||= new Set()), 'a'), aabb = boxOf(g), lay = vehLayout(g, r, { partK: I.partK, liv: I.f.livery }), tris = lay.indices.length / 3, mesh = vehMesh(ctx, lay, { aabb });
  o.updateMatrixWorld(); frameParams(ctx, I);
  return { o, d: ctx.drawable({ mesh, mi: I.mi, transform: o.matrixWorld.elements }), I, tris, sent: null, m: o.matrixWorld.elements.slice() };
}
function identityRow(ctx) { return (ctx.idRow ||= (() => { const t = ctx.texture({ width: REC, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(t, IDENT, { width: REC, height: 1 }); return t; })()); }
/* a three Points with a PointsMaterial drawn with lamp_pts_low (dim: the runway lights' distance dimming); also the
   bridges' lights (landmarkBridges.js). ctx.kit: the layer's. made: other points than its own: { pos, col, ix } */
export function pointsItem(ctx, mat, o, dim = false, made = null) {
  const A = o.geometry?.attributes, k = A?.position.count, pos = made?.pos || floatsOf(A.position, 3, k), col = made?.col || floatsOf(A.color, 3, k), n = pos.length / 3, ix = made?.ix || (n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i));
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: 'points', indices: ix,
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }], buffers: [pos, col] });
  const mi = ctx.instance(mat), d = ctx.drawable({ mesh, mi, culling: false, transform: o.matrixWorld.elements });
  ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 1, globalBlend: true });
  ctx.kit.bind(mi, 'map', o.material.map);
  return { o, mesh, mi, d, dim, sent: null };
}
/* per frame: the material's values; returns whether it shows */
export function pointsSync(ctx, it) { const o = it.o, m = o.material; lampParams(ctx.kit, it.mi, m, it); return o.visible && m.visible && (m.opacity ?? 1) > 0; }
