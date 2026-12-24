// The airport's and the traffic's drawing, the page's side of kern/things.h: what the layers airport.js, airportArea.js, traffic.js and airWater.js tell it. A layer
// hands over its meshes once (make), each with the material it wears, and asks for a frame. What is left here: the numbers behind the materials, read once a frame
// each however many things wear them; the pictures, given to the renderer; the light, the camera, and what of it all the page shows.
import * as THREE from 'three';
import { put, attr } from './worksK.js';
import { linear } from './vehicleK.js';
import { Paints } from './paints.js';
import { floatsOf } from './threeFast.js';
import { shown } from './place.js';
import { CABIN } from './cabinLight.js';
import { PLANE_FX } from './planeMaterials.js';
import { BLD_U } from './buildings.js';
import { samplerOf } from './gfx/layers/groundKit.js';
import { bldTables, bldFrame, boxOf } from './gfx/layers/threeKit.js';
import { harvest } from './gfx/layers/vehicle.js';
import { Pictures } from './gfx/layers/vehicleShow.js';
import { Pen } from './gfx/pen.js';
import { canvasOf, pixelRatio, rendererStub } from './gfx/canvasSize.js';
import { PTS } from './gfx/quality.js';

// (kern/things.h)
export const STD = 0, MASK = 1, BLEND = 2, LAMP = 3, BLD = 4;
export const FIXED = 0, PAPI = 1, RABBIT = 2, RADAR = 3, SOCK = 4, BEACON = 5, AREA = 6, CARS = 7, SIGNALS = 8, BIRDS = 9, BOATS = 10, RIG = 11;
export const NEAR = 1, PARKED = 2, MID = 4, FAR = 8; // (the airport's forms: kern/airfield.h; a rig's: moversK.js)
const WORDS = 48, STATE = 28, PICS = 36, FRAME = 41, NEAREST = 0;
const DID = { LIVERY: 16, CABIN: 2, LAMP: 4 }; // (kern/build/coat.h)
const LISTS = ['position', 'normal', 'uv', 'uv1', 'color', 'pvRM', 'livMaskA', 'livPos', 'cabinLight', 'cabinSun', 'cabinLamp']; // (kern/vehicle.cpp)
const told = new WeakSet(), _pv = new THREE.Matrix4(), _m = new THREE.Matrix4(), HERE = _m.identity().elements.slice();
const f32 = (E, a) => put(E, Float32Array.from(a)), i32 = (E, ...a) => put(E, Int32Array.from(a)), box6 = (g) => { const b = boxOf(g); return [...b.center, ...b.half]; };
const zoomOf = (c) => (c.isPerspectiveCamera ? c.fov / 60 / (c.zoom || 1) : 1);
// the shapes' lists end to end, as numbers of type T (read after the room is taken: they may lie in the memory that grew)
const each = (E, G, f, T) => { const n = G.reduce((s, g) => s + f(g).length, 0), p = E.aalloc(n * T.BYTES_PER_ELEMENT) >>> 0, V = new T(E.memory.buffer, p, n); let o = 0; for (const g of G) { const A = f(g); V.set(A, o); o += A.length; } return p; };

// ---- a skin's numbers, at F[o]: what three has them as
function std(F, o, m, { paint = false, instColor = false } = {}) {
  const lit = !!m.isMeshStandardMaterial, c = m.color, e = m.emissive, k = m.emissiveIntensity ?? 1, t = m.map, rm = m.roughnessMap || m.metalnessMap;
  F[o] = c ? c.r : 1; F[o + 1] = c ? c.g : 1; F[o + 2] = c ? c.b : 1; F[o + 3] = m.opacity ?? 1; F[o + 4] = e ? e.r * k : 0; F[o + 5] = e ? e.g * k : 0; F[o + 6] = e ? e.b * k : 0; F[o + 8] = lit ? m.roughness ?? 1 : 1; F[o + 9] = lit ? m.metalness ?? 0 : 0;
  if (t) { if (t.matrixAutoUpdate) t.updateMatrix(); const a = t.matrix.elements; F[o + 12] = a[0]; F[o + 13] = a[4]; F[o + 14] = a[6]; F[o + 15] = a[7]; } else { F[o + 12] = F[o + 13] = 1; F[o + 14] = F[o + 15] = 0; }
  F[o + 16] = m.emissiveMap ? 1 : 0; F[o + 20] = lit ? 1 : 0; F[o + 21] = t ? 1 : 0; F[o + 22] = rm && lit ? 1 : 0; F[o + 23] = paint ? 1 : 0; F[o + 24] = m.toneMapped === false ? 0 : 1; F[o + 25] = m.fog === false ? 0 : 1; F[o + 26] = m.vertexColors ? 1 : 0; F[o + 27] = instColor ? 1 : 0;
  const s = o + STATE, p = m.polygonOffset; F[s] = m.side; F[s + 1] = m.depthWrite !== false ? 1 : 0; F[s + 2] = m.depthTest !== false ? 1 : 0; F[s + 3] = p ? m.polygonOffsetFactor : 0; F[s + 4] = p ? m.polygonOffsetUnits : 0; F[s + 5] = m.alphaTest || 0;
}
function lamp(F, o, m, { dim = false } = {}) {
  const c = m.color; F[o] = m.size * PTS.k; F[o + 1] = m.sizeAttenuation === false ? 0 : 1; F[o + 2] = m.opacity ?? 1; F[o + 3] = m.fog === false ? 0 : 1; F[o + 4] = (canvasOf()?.height || 2) / 2; F[o + 5] = pixelRatio(); F[o + 6] = dim ? 1 : 0; F[o + 8] = c.r; F[o + 9] = c.g; F[o + 10] = c.b;
}
function bld(F, o, m) {
  const c = m.color, e = m.emissive, k = m.emissiveIntensity ?? 1, L = BLD_U.uLit.value, P = BLD_U.uProf.value; F[o] = c.r; F[o + 1] = c.g; F[o + 2] = c.b; F[o + 4] = e.r * k; F[o + 5] = e.g * k; F[o + 6] = e.b * k;
  F[o + 8] = BLD_U.uDay.value; F[o + 9] = BLD_U.uDark.value; F[o + 10] = m.alphaTest; F[o + 11] = m.opacity ?? 1; F[o + 12] = L.x; F[o + 13] = L.y; F[o + 14] = L.z; F[o + 15] = L.w; F[o + 16] = P.x; F[o + 17] = P.y; F[o + 18] = P.z; F[o + 19] = P.w;
}
const PICS_OF = [std, std, std, lamp, bld].map((f) => (f === std ? [(m) => m.map, (m) => m.roughnessMap || m.metalnessMap, (m) => m.emissiveMap] : f === lamp ? [(m) => m.map] : [(m) => m._A.map, (m) => m._A.data, (m) => m._A.avg]));
const NUMBERS = [std, std, std, lamp, bld];

// a layer's materials, by its list of OUTPUTS: { name: id }
export async function matsOf(ctx, L) { const N = L.map((o) => o.output || o), ids = await Promise.all(N.map((n) => ctx.material(n))); return Object.fromEntries(N.map((n, i) => [n, ids[i]])); }
// how far a shape reaches from its place, k times as big there as here
export const reachOf = (g, k = 1) => { g.boundingSphere || g.computeBoundingSphere(); return g.boundingSphere.radius * k + g.boundingSphere.center.length(); };
// a flight's layer: the things it has, made by f, again when what it is of is another one (at: its struct; K: E, the module that has it), as when the World's module was made again; none once either is gone
export function inFlight(ctx, world, K, at, f) {
  const T = ctx.T, gone = !at || world.disposed; if (T && (gone || !T.p || T.E !== K.E || ctx.of !== at || ctx.K !== K)) { T.end(); ctx.T = null; } if (!gone && !ctx.T) { ctx.T = f(); ctx.of = at; ctx.K = K; } return ctx.T;
}

export class ThingsK {
  // what: which layer's; M: its materials ({ name: id }, loaded); which: a rig's number, the rabbit's rows, across: how many of its lamps a row; at: where its thing is, area: the terminal's two forms (farLod.js), blink: the
  // beacon's colours; world: the World's module it is in (worldK.js), or none: the session's
  constructor(ctx, E, what, M, { which = 0, across = 0, at = null, area = null, blink = null, world = null } = {}) {
    this.ctx = ctx; this.E = E; this.kit = ctx.kit; this.skins = []; this.sees = []; this.coats = new Map(); this.schemes = new Map(); this.late = new Map(); this.wears = new Set(); this.ms = this.frames = 0; const v3 = (v) => (v ? [v.x, v.y, v.z] : [0, 0, 0]);
    E.areset(); this.p = E.thingsNew(what, which, across, put(E, Float64Array.from([...v3(at), ...v3(area?.centre), area?.dist || 0, ...(blink || [0, 0, 0, 0, 0, 0])]))) >>> 0; this.pen = new Pen(ctx, E, this.p, ctx.caster); this.pen.mats(M);
    this.ends = world?.ends || null; this.over = () => this.end(); this.ends?.add(this.over);
  }

  // ---- what its things wear
  // a material's skin: its number (the same one is read once). o: a car's paint, colours of its own a record, lamps dimmed by distance
  skin(kind, m, o = undefined) {
    let k = this.skins.findIndex((s) => s.m === m && s.kind === kind && !s.o === !o); if (k >= 0) return k; k = this.E.thingsSkin(this.p, kind); this.skins.push({ kind, m, o }); if (kind === BLD) bldTables(this.ctx); this.feed(); return k;
  }
  // the numbers behind the skins, and what of its things the page shows
  feed() {
    const { E, kit, skins, sees } = this, n = skins.length, T = this.ctx.bt, ids = (this.ids ||= new Uint32Array(64)); if (ids.length < n * 12) this.ids = new Uint32Array(n * 24);
    skins.forEach(({ kind, m }, k) => { const L = PICS_OF[kind]; for (let i = 0; i < L.length; i++) { const t = L[i](m), id = t ? kit.tex(t) || 0 : 0; this.ids[k * 12 + i * 2] = id; this.ids[k * 12 + i * 2 + 1] = id ? samplerOf(t, kit.aniso) : 0; } if (kind === BLD) { const a = k * 12 + 6; this.ids[a] = T.fac; this.ids[a + 2] = T.codes; this.ids[a + 4] = T.dmg; this.ids[a + 1] = this.ids[a + 3] = this.ids[a + 5] = NEAREST; } });
    const q = E.thingsBank(this.p) >>> 0, F = new Float32Array(E.memory.buffer, q, n * WORDS + sees.length), U = new Uint32Array(E.memory.buffer, q, n * WORDS); F.fill(0);
    for (let k = 0; k < n; k++) { const s = skins[k]; NUMBERS[s.kind](F, k * WORDS, s.m, s.o); for (let i = 0; i < 12; i++) U[k * WORDS + PICS + i] = this.ids[k * 12 + i]; } for (let i = 0; i < sees.length; i++) F[n * WORDS + i] = !sees[i] || sees[i]() ? 1 : 0;
  }
  // vehicles' paints (before anything is made: reading a palette takes the room things are put in)
  paint(L) {
    const E = this.E; if (!told.has(E)) { told.add(E); E.areset(); E.linearGiven(linear(E)); } const P = (this.paints ||= new Paints(E, [])), pics = (this.ctx.pics ||= new Pictures(this.ctx));
    for (const m of L) { if (this.coats.has(m)) continue; const { U, f } = harvest(m), [d, w] = P.record(m), S = f.livery ? this.scheme(U, pics) : -1; P.pics.forEach((t, k) => { if (t && !this.wears.has(k)) this.give(k); });
      E.areset(); this.coats.set(m, E.thingsCoat(this.p, put(E, d), put(E, w), (f.livery ? DID.LIVERY : 0) | (f.cabin ? DID.CABIN : 0) | (f.lamp ? DID.LAMP : 0), f.livery ? U.livMask?.value ?? 0 : 0, f.finish ? f.finK : f.relief ? U.uRelK?.value ?? 0 : -1, S)); }
  }
  scheme(U, pics) {
    const t = U.livData.value; let k = this.schemes.get(t); if (k !== undefined) return k; const E = this.E, art = U.livArt?.value, a = art ? this.paints.picture(art) : 0, id = pics.take(t); E.areset(); k = E.thingsScheme(this.p, id, a, art && art.flipY && !art.isDataTexture && !art.image?.data ? 1 : 0, U.livN?.value ?? 24, put(E, t.image.data)); this.schemes.set(t, k); return k;
  }
  // picture k (paints.js), or a dark one till it has come
  give(k) { const E = this.E, t = this.paints.pics[k], [id, how, flip, plain, lay] = this.ctx.pics.worn(t); this.wears.add(k); if (t.image?.width > 0) this.late.delete(k); else this.late.set(k, t); E.thingsPicture(this.p, k, id, how, flip, plain, put(E, lay)); }

  // ---- what it draws: made within make() (what f gives back is called once it is sent: the room the lists lay in is free again). see: whether the page shows it (nothing: always)
  make(f) { this.E.penBegin(this.p); const after = f(this); this.pen.send(); this.E.atrim(); if (typeof after === 'function') after(); }
  saw(i, see) { this.sees[i] = see || null; return i; }
  // a geometry's lists as the plain programs take them; black: colours it hasn't got read as nought, not white
  lists(g, black = false) { const E = this.E, A = g.attributes; return [this.size(g, black), put(E, floatsOf(A.position, 3)), A.normal ? put(E, floatsOf(A.normal, 3)) : 0, A.uv ? put(E, floatsOf(A.uv, 2)) : 0, A.color ? put(E, floatsOf(A.color, 3)) : 0, g.index ? put(E, g.index) : 0, f32(E, box6(g))]; }
  size(g, more = 0) { const ix = g.index; return i32(this.E, g.attributes.position.count, ix ? ix.count : 0, ix ? ix.array.BYTES_PER_ELEMENT : 0, more ? 1 : 0); } // (vertices, corners, bytes a corner)
  // a mesh of three's, where it stands
  mesh(o, kind, see, black = false) { o.updateMatrixWorld(); const s = this.skin(kind, o.material), L = this.lists(o.geometry, black); return this.saw(this.E.thingsMesh(this.p, s, ...L, f32(this.E, o.matrixWorld.elements), -1), see); }
  // a shape drawn many times, reaching r from its place
  many(g, kind, m, r, o) { const s = this.skin(kind, m, o); return this.saw(this.E.thingsMesh(this.p, s, ...this.lists(g), 0, r)); }
  // one of three's instanced meshes, where they stand for good; among: its place among what's seen through
  still(o, among = 0) { const g = o.geometry, i = this.many(g, o.material.transparent ? BLEND : STD, o.material, g.boundingSphere?.radius ?? 2); this.E.thingsStand(this.p, i, o.count, put(this.E, o.instanceMatrix.array.subarray(0, o.count * 16)), among); return this.saw(i, () => shown(o)); }
  // several shapes that wear one: an item each
  shapes(G, kind, m, o) {
    const E = this.E, s = this.skin(kind, m, o), L = (k) => each(E, G, (g) => g.attributes[k].array, Float32Array), n = i32(E, ...G.flatMap((g) => [g.attributes.position.count, g.index.count])), P = [L('position'), L('normal'), L('uv')]; E.thingsShapes(this.p, s, G.length, n, ...P, each(E, G, (g) => g.index.array, Uint32Array)); for (let i = 0; i < G.length; i++) this.saw(this.sees.length);
  }
  building(o, form = 0, see = null) {
    o.updateMatrixWorld(); const E = this.E, g = o.geometry, A = g.attributes, s = this.skin(BLD, o.material), i = E.thingsBuilding(this.p, s, this.size(g), put(E, floatsOf(A.position, 3)), put(E, A.normal.array), put(E, floatsOf(A.uv, 2)), put(E, A.color.array), put(E, A.atl.array), put(E, A.dmg.array), g.index ? put(E, g.index) : 0, f32(E, box6(g)), f32(E, o.matrixWorld.elements));
    if (form) E.thingsForm(this.p, i, form); return this.saw(i, see);
  }
  // lamps: pos, col, ix: its points, or other ones than its geometry's
  points(o, see, { dim = false, pos = null, col = null, ix = null } = {}) {
    const E = this.E, A = o.geometry?.attributes, s = this.skin(LAMP, o.material, dim ? { dim } : undefined); pos ||= floatsOf(A.position, 3); col ||= floatsOf(A.color, 3); return this.saw(E.thingsPoints(this.p, s, pos.length / 3, put(E, pos), put(E, col), ix ? put(E, ix) : 0, ix?.length || 0, f32(E, o.matrixWorld?.elements || HERE)), see);
  }
  // the places a set of vehicles stands in: M, 16 numbers each
  rows(M) { this.E.thingsRows(this.p, M.length / 16, put(this.E, M)); }
  form(i, form) { this.E.thingsForm(this.p, i, form); }
  park(lod) { const c = lod.centre; this.E.thingsPark(this.p, c.x, c.y, c.z, lod.dist); }
  // a vehicle, its paint told of already (paint). R: ranges of its lists ({ part: its place's row, vs, vc, is, ic }), M: a place each (numbers); boxes: a box each in its place's frame ([low, high]: 6), or null; round: a box round it all; err: thinned that much for further off (m), 0: not; one: posed as a whole, at
  vehicle(g, m, R, M, { boxes = null, round = null, err = 0, one = false, at = HERE, form = 0, see = null } = {}) {
    const E = this.E, ix = g.index, A = put(E, Uint32Array.from(LISTS.flatMap((k) => attr(E, g.attributes[k])))), n = i32(E, ix ? ix.array.BYTES_PER_ELEMENT : 0, R.length, one ? 1 : 0), r = i32(E, ...R.flatMap((q) => [q.part, q.vs, q.vc, q.is, q.ic]));
    const i = E.thingsVehicle(this.p, this.coats.get(m), n, A, ix ? put(E, ix) : 0, r, put(E, Float64Array.from(M)), boxes ? f32(E, boxes) : 0, round ? f32(E, round) : 0, err, f32(E, at)); if (form) E.thingsForm(this.p, i, form); return this.saw(i, see);
  }
  // one of three's meshes as a vehicle by itself
  alone(o, o2) { o.updateMatrixWorld(); const g = o.geometry, n = g.attributes.position.count, M = o.matrixWorld.elements; return this.vehicle(g, o.material, [{ part: 0, vs: 0, vc: n, is: 0, ic: g.index ? g.index.count : n }], M, { one: true, at: M, round: box6(g), ...o2 }); }
  // navLights.js's lamps: a point each (gfx/materials/vehicle_lamp_low.mat)
  lamps(pts) {
    const E = this.E, A = pts.geometry.attributes, n = A.position.count, lam = new Float32Array(n * 8), col = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) lam[i * 8 + k] = A.lamp.getComponent(i, k); for (let k = 0; k < 3; k++) { lam[i * 8 + 4 + k] = A.dir.getComponent(i, k); col[i * 4 + k] = A.color.getComponent(i, k); } col[i * 4 + 3] = A.on.getX(i); }
    E.thingsLamps(this.p, n, put(E, floatsOf(A.position, 3)), put(E, col), put(E, lam)); this.pts = pts; this.lampVer = A.on.version;
  }

  // ---- a frame: on: whether the layer shows; of: what it is of there (trafficK.js StreetK.S, moversK.js); wind: x, y, z
  frame(on, camera, { t = 0, wind = null, of = 0 } = {}) {
    if (!this.p) return; const t0 = performance.now(), E = this.E, { pts } = this, C = CABIN, S = C.uCabinSunDir.value; on = on && !!camera; if (on && pts && pts.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) pts.onBeforeRender(rendererStub(), this.ctx.scene, camera, pts.geometry, pts.material, null);
    if (this.ctx.bt) bldFrame(this.ctx); this.feed(); E.penBegin(this.p); if (this.paints) { for (const [k, x] of this.late) if (x.image?.width > 0) this.give(k); for (const k of this.wears) this.ctx.pics.again(this.paints.pics[k]); }
    const lit = on && pts && pts.geometry.attributes.on.version !== this.lampVer ? put(E, floatsOf(pts.geometry.attributes.on, 1)) : 0, at = E.aalloc(FRAME * 8) >>> 0, D = new Float64Array(E.memory.buffer, at, FRAME); D.fill(0); D[0] = on ? 1 : 0; D[1] = t;
    if (camera) { const e = camera.position, h = canvasOf()?.height || 0; D[2] = e.x; D[3] = e.y; D[4] = e.z; D[5] = zoomOf(camera); D[6] = camera.isPerspectiveCamera && h ? (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom || 1) / h : 0; if (camera.isCamera) { D.set(_pv.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix).elements, 17); D[33] = 1; } }
    if (wind) { D[7] = wind.x; D[8] = wind.y; D[9] = wind.z; } D[10] = S.x; D[11] = S.y; D[12] = S.z; D[13] = C.uCabinSunBake.value; D[14] = C.uCabinNight.value; D[15] = PLANE_FX.navTime.value; D[16] = PLANE_FX.navNight.value; D[34] = of; D[35] = lit;
    if (pts) { const U = pts.material.uniforms; D[36] = U.time.value; D[37] = U.night.value; D[38] = U.vpH.value; D[39] = U.pr.value; D[40] = U.fogK.value; if (lit) this.lampVer = pts.geometry.attributes.on.version; }
    E.thingsFrame(this.p, at); this.pen.send(); this.ms += performance.now() - t0; this.frames++;
  }
  // done with: all of it out of the renderer
  end() { if (!this.p) return; this.ends?.delete(this.over); this.pen.drop(); if (this.ctx.pen === this.pen) this.ctx.pen = null; this.E.thingsFree(this.p); this.p = 0; const P = this.ctx.pics; if (P && this.paints) { for (const k of this.wears) P.leave(this.paints.pics[k]); for (const t of this.schemes.keys()) P.leave(t); } }
}
