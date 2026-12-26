// What stands and goes about in the world, the page's side of kern/things.h: what the layers airport.js, airportArea.js, traffic.js, airWater.js, signs.js, landmarkBridges.js,
// roadStructures.js, layoutStructures.js, furniture.js, destruct.js and sites.js tell it. A layer
// hands over its meshes once (make), each with the material it wears, and asks for a frame. What is left here: the numbers behind the materials, read once a frame
// each however many things wear them; the pictures, given to the renderer; the light, the camera, and what of it all the page shows.
import * as THREE from 'three';
import { put, attr } from './worksK.js';
import { linear } from './vehicleK.js';
import { across } from './kernMod.js';
import { Paints } from './paints.js';
import { floatsOf } from './threeFast.js';
import { shown } from './place.js';
import { BLD_U } from './buildings.js';
import { samplerOf } from './gfx/layers/groundKit.js';
import { lookOf, lookU } from './matLook.js';
import { bldTables, bldFrame, boxOf } from './gfx/layers/threeKit.js';
import { flipped, howOf, layOf, mipped, there } from './gfx/wornPicture.js';
import { Pen } from './gfx/pen.js';
import { show, DRAWN } from './showK.js';
import { SAMPLER } from './gfx/gfx.js';
import { canvasOf, pixelRatio } from './gfx/canvasSize.js';
import { PTS } from './gfx/quality.js';

// (kern/things.h)
export const STD = 0, MASK = 1, BLEND = 2, LAMP = 3, BLD = 4, STRUCT = 5, VCOL = 6, GLOWING = 7, UNLIT = 8, TEX = 9, DET = 10, LINE = 11, CABLE = 12, POST = 13, GLOW = 14, HOLLOW = 15;
export const FIXED = 0, PAPI = 1, RABBIT = 2, RADAR = 3, SOCK = 4, BEACON = 5, AREA = 6, CARS = 7, SIGNALS = 8, BIRDS = 9, BOATS = 10, RIG = 11, SPANS = 12, SIGNS = 13, FURN = 14, DEBRIS = 15, LINED = 16;
export const NEAR = 1, PARKED = 2, MID = 4, FAR = 8; // (the airport's forms: kern/airfield.h; a rig's: moversK.js)
const WORDS = 48, STATE = 28, PICS = 36, NEAREST = 0, BANK = 34; // (BANK: a line's first word out: kern/show.h)
const DID = { LIVERY: 16, CABIN: 2, LAMP: 4 }; // (kern/build/coat.h)
const LISTS = ['position', 'normal', 'uv', 'uv1', 'color', 'pvRM', 'livMaskA', 'livPos', 'cabinLight', 'cabinSun', 'cabinLamp']; // (kern/vehicle.cpp)
const told = new WeakSet(), _m = new THREE.Matrix4(), HERE = _m.identity().elements.slice();
const f32 = (E, a) => put(E, Float32Array.from(a)), i32 = (E, ...a) => put(E, Int32Array.from(a)), box6 = (g) => { const b = boxOf(g); return [...b.center, ...b.half]; };
// the shapes' lists end to end, as numbers of type T (read after the room is taken: they may lie in the memory that grew)
const each = (E, G, f, T) => { const n = G.reduce((s, g) => s + f(g).length, 0), p = E.aalloc(n * T.BYTES_PER_ELEMENT) >>> 0, V = new T(E.memory.buffer, p, n); let o = 0; for (const g of G) { const A = f(g); V.set(A, o); o += A.length; } return p; };

const narrow = (a, like) => (a.constructor === like.constructor ? a : new like.constructor(a)); // (corners in as many bytes as those they follow)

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
// a structure's (gfx/materials/struct_low.mat): its colour and metalness, its light and roughness; how far it is pushed back
function struct(F, o, m) {
  const st = !!m.isMeshStandardMaterial, c = m.color, e = m.emissive, k = m.emissiveIntensity ?? 1; F[o] = c ? c.r : 1; F[o + 1] = c ? c.g : 1; F[o + 2] = c ? c.b : 1; F[o + 3] = st ? m.metalness ?? 0 : 0; F[o + 4] = e ? e.r * k : 0; F[o + 5] = e ? e.g * k : 0; F[o + 6] = e ? e.b * k : 0; F[o + 7] = st ? m.roughness ?? 1 : 1; back(F, o, m);
}
const back = (F, o, m) => { if (m.polygonOffset) { F[o + STATE + 3] = m.polygonOffsetFactor; F[o + STATE + 4] = m.polygonOffsetUnits; } };
const seen = (F, o, m) => { const t = m.map; struct(F, o, m); F[o + 8] = t?.repeat.x ?? 1; F[o + 9] = t?.repeat.y ?? 1; F[o + 10] = t?.offset.x ?? 0; F[o + 11] = t?.offset.y ?? 0; }, ground = (F, o, m) => { struct(F, o, m); F[o + 8] = F[o + 9] = 1; };
// one that is all light: its colour, how much of it covers
const light = (F, o, m) => { const c = m.color; F[o] = F[o + 1] = F[o + 2] = 1; F[o + 3] = m.opacity ?? 1; F[o + 4] = c.r; F[o + 5] = c.g; F[o + 6] = c.b; F[o + 7] = 1; }, cable = (F, o, m) => { light(F, o, m); F[o + STATE + 2] = 1; };
const glow = (F, o, m) => { const c = m.color; F[o + 2] = m.opacity ?? 1; F[o + 3] = 1; F[o + 4] = c.r; F[o + 5] = c.g; F[o + 6] = c.b; back(F, o, m); }, plain = (F, o, m) => { const c = m.color; F[o] = c.r; F[o + 1] = c.g; F[o + 2] = c.b; F[o + 3] = 1; };
const MAP = [(m) => m.map], STDS = [(m) => m.map, (m) => m.roughnessMap || m.metalnessMap, (m) => m.emissiveMap], detail = (m) => lookU(m).tDet?.value || null; // (a road material's: layout/runtime.js)
const NUMBERS = [std, std, std, lamp, bld, struct, struct, struct, light, seen, ground, light, cable, struct, glow, plain], PICS_OF = [STDS, STDS, STDS, MAP, [(m) => m._A.map, (m) => m._A.data, (m) => m._A.avg], [], [], [], [], MAP, [detail], [], [], [], MAP, []];
const made = (aniso) => SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: Math.min(8, aniso) }); // (how a picture a layer gave the renderer itself is read: coreId)

// a layer's materials, by its list of OUTPUTS: { name: id }
export async function matsOf(ctx, L) { const N = L.map((o) => o.output || o), ids = await Promise.all(N.map((n) => ctx.material(n))); return Object.fromEntries(N.map((n, i) => [n, ids[i]])); }
// how far a shape reaches from its place, k times as big there as here
export const reachOf = (g, k = 1) => { g.boundingSphere || g.computeBoundingSphere(); return g.boundingSphere.radius * k + g.boundingSphere.center.length(); };
// a flight's layer: the things it has, made by f, again when what it is of is another one (at: its struct; K: E, the module that has it), as when the World's module was made again; none once either is gone
export function inFlight(ctx, world, K, at, f) {
  const T = ctx.T, gone = !at || world.disposed; if (T && (gone || !T.p || T.E !== K.E || ctx.of !== at || ctx.K !== K)) { T.end(); ctx.T = null; } if (!gone && !ctx.T) { ctx.T = f(); ctx.of = at; ctx.K = K; } return ctx.T;
}

// what a material's look (matLook.js) says: its live values and its traits. Kept per material while its look and version are
// the same (a vehicle shares a few materials over hundreds of meshes)
const LOOKS = new WeakMap();
function harvest(m) {
  const k = LOOKS.get(m); if (k && k.look === m.look && k.version === m.version) return k.out;
  const L = lookOf(m), U = lookU(m); if (L.skin) U.uGrime = { value: m.userData.grime ?? 0.32 };
  const f = { heat: !!L.heat, cabin: !!L.cabin, lamp: !!L.lamp, grime: !!L.skin, skinUv: !!L.skin, livery: !!L.livery, relief: !!L.relief, boatK: L.boatK ?? -1, nav: !!L.nav, pv: !!L.pv, tint: !!L.tint, finish: !!L.finish, finK: L.finK ?? 0, canopy: !!L.canopy, decal: !!L.decal };
  const out = { U, f }; LOOKS.set(m, { look: m.look, version: m.version, out }); return out;
}

// a layer's pictures in the renderer, one each however many vehicles wear it: { id, ver, uses }
class Pictures {
  constructor(ctx) { this.ctx = ctx; this.of = new Map(); this.dark = ctx.texture({ width: 1, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(this.dark, new Float32Array(4), { width: 1, height: 1 }); } // (dark: one still on its way)
  take(t) {
    let e = this.of.get(t); if (!e) { const { ctx } = this, g = ctx.gfx, im = t.image, d = im.data, srgb = t.colorSpace === THREE.SRGBColorSpace, float = d instanceof Float32Array, levels = mipped(t) && !float ? Math.floor(Math.log2(Math.max(im.width, im.height))) + 1 : 1;
      if (d && (t.format !== THREE.RGBAFormat || !(float || d instanceof Uint8Array || d instanceof Uint8ClampedArray))) throw new Error(`vehicle: a picture of format ${t.format}`);
      const id = ctx.texture({ width: im.width, height: im.height, format: float ? 'rgba32f' : srgb ? 'srgba8' : 'rgba8', levels, ...(d ? {} : { webUpload: true }) });
      if (d) g.textureData(id, float ? d : new Uint8Array(d.buffer, d.byteOffset, d.byteLength), { width: im.width, height: im.height }); else { g.flush(); /* (the renderer has made it before its name there is asked for) */ g.uploadImage(id, im); } if (levels > 1) g.generateMipmaps(id);
      this.of.set(t, (e = { id, ver: t.version, uses: 0 })); if (t.userData.rects) t.userData.rects.length = 0; } e.uses++; return e.id;
  }
  // drawn on since (a panel's screens): those parts of it again (userData.rects), or all of it
  again(t) {
    const e = this.of.get(t); if (!e || e.ver === t.version) return; e.ver = t.version; const g = this.ctx.gfx, im = t.image, W = im.width, H = im.height, d = im.data; if (d) { const F = d instanceof Float32Array, B = F ? d : new Uint8Array(d.buffer, d.byteOffset, d.byteLength), Z = t.userData.rects; if (Z?.length && !F) for (const [, y, , h] of Z.splice(0)) g.textureData(e.id, B.subarray(y * W * 4, (y + h) * W * 4), { y, width: W, height: h }); /* (whole rows) */ else g.textureData(e.id, B, { width: W, height: H }); if (Z && mipped(t)) g.generateMipmaps(e.id); return; }
    g.uploadImage(e.id, im); if (mipped(t) && (W > 1 || H > 1)) g.generateMipmaps(e.id);
  }
  leave(t) { const e = this.of.get(t); if (e) e.uses--; }
  // how picture t is worn (kern/build/coats.h picture): its texture (a dark one till it has come), how it's read, whether its rows are the other way up, whether it changes nothing, where it lies
  worn(t) { const in_ = there(t); return [in_ ? this.take(t) : this.dark, in_ ? howOf(t) : NEAREST, t && flipped(t) ? 1 : 0, t?.userData.neutral ? 1 : 0, Float64Array.from(t ? layOf(t) : [1, 0, 0, 0, 1, 0, 0, 0, 1])]; }
  // those nothing wears now, gone
  sweep() { const own = this.ctx.own.texture; for (const [t, e] of this.of) if (e.uses <= 0) { this.of.delete(t); this.ctx.gfx.destroyTexture(e.id); const k = own.indexOf(e.id); if (k >= 0) own.splice(k, 1); } }
}
export class ThingsK {
  // what: which layer's; M: its materials ({ name: id }, loaded); which: a rig's number, the rabbit's rows, across: how many of its lamps a row; at: where its thing is, area: the terminal's two forms (farLod.js), blink: the
  // beacon's colours; world: the World's module it is in (worldK.js), or none: the session's
  constructor(ctx, E, what, M, { which = 0, across = 0, at = null, area = null, blink = null, world = null } = {}) {
    this.ctx = ctx; this.E = E; this.kit = ctx.kit; this.skins = []; this.sees = []; this.glows = []; this.coats = new Map(); this.schemes = new Map(); this.late = new Map(); this.wears = new Set(); this.room = -1; const v3 = (v) => (v ? [v.x, v.y, v.z] : [0, 0, 0]);
    E.areset(); this.p = E.thingsNew(what, which, across, put(E, Float64Array.from([...v3(at), ...v3(area?.centre), area?.dist || 0, ...(blink || [0, 0, 0, 0, 0, 0])]))) >>> 0; this.pen = new Pen(ctx, E, this.p, ctx.caster); this.pen.mats(M); this.line = show().line(DRAWN.things, E, this.p, this.pen, ctx.def);
    this.ends = world?.ends || null; this.over = () => this.end(); this.ends?.add(this.over);
  }

  // ---- what its things wear
  // a material's skin: its number (the same one is read once). o: a car's paint, colours of its own a record, lamps dimmed by distance
  skin(kind, m, o = undefined) {
    let k = this.skins.findIndex((s) => s.m === m && s.kind === kind && !s.o === !o); if (k >= 0) return k; k = this.E.thingsSkin(this.p, kind); this.skins.push({ kind, m, o }); if (kind === BLD) bldTables(this.ctx); this.feed(); return k;
  }
  // the numbers behind the skins, and what of its things the page shows; quick: the lamps' only
  feed(quick = false) {
    const { E, kit, skins, sees } = this, n = skins.length, T = this.ctx.bt, ids = (this.ids ||= new Uint32Array(64)); if (ids.length < n * 12) this.ids = new Uint32Array(n * 24);
    skins.forEach(({ kind, m }, k) => { if (quick && kind !== LAMP) return; const L = PICS_OF[kind]; for (let i = 0; i < L.length; i++) { const t = L[i](m), own = t?.coreId, id = own || (t ? kit.tex(t) || 0 : 0); this.ids[k * 12 + i * 2] = id; this.ids[k * 12 + i * 2 + 1] = own ? made(kit.aniso) : id ? samplerOf(t, kit.aniso) : 0; } if (kind === BLD) { const a = k * 12 + 6; this.ids[a] = T.fac; this.ids[a + 2] = T.codes; this.ids[a + 4] = T.dmg; this.ids[a + 1] = this.ids[a + 3] = this.ids[a + 5] = NEAREST; } });
    const want = n * WORDS + sees.length, { line } = this; if (want > this.room) { this.room = want; const b = E.thingsBank(this.p) >>> 0; line.f[BANK] = b; } /* (it stays where it is till there is more in it; a frame says so when it is moved) */ const q = line.f[BANK], F = new Float32Array(E.memory.buffer, q, want), U = new Uint32Array(E.memory.buffer, q, n * WORDS); const see = (i) => { F[n * WORDS + i] = !sees[i] || sees[i]() ? 1 : 0; }; if (!quick) F.fill(0);
    for (let k = 0; k < n; k++) { const s = skins[k]; if (quick && s.kind !== LAMP) continue; NUMBERS[s.kind](F, k * WORDS, s.m, s.o); for (let i = 0; i < 12; i++) U[k * WORDS + PICS + i] = this.ids[k * 12 + i]; } if (quick) this.glows.forEach(see); else for (let i = 0; i < sees.length; i++) see(i);
  }
  // vehicles' paints (before anything is made: reading a palette takes the room things are put in)
  paint(L) {
    const E = this.E; if (!told.has(E)) { told.add(E); E.areset(); E.linearGiven(linear(E)); } const P = (this.paints ||= new Paints(E, [])), pics = (this.ctx.pics ||= new Pictures(this.ctx));
    for (const m of L) { if (this.coats.has(m)) continue; const { U, f } = harvest(m), [d, w] = P.record(m), S = f.livery ? this.scheme(U, pics) : -1; P.pics.forEach((t, k) => { if (t && !this.wears.has(k)) this.give(k); });
      E.areset(); this.coats.set(m, E.thingsCoat(this.p, put(E, d), put(E, w), (f.livery ? DID.LIVERY : 0) | (f.cabin ? DID.CABIN : 0) | (f.lamp ? DID.LAMP : 0), f.livery ? U.livMask?.value ?? 0 : 0, f.finish ? f.finK : f.relief ? U.uRelK?.value ?? -1 : -1, S)); }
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
  // lamps: pos, col, ix: its points, or other ones than its geometry's (white: white ones); round: the box they are culled by in the world, and how far off, 7 numbers
  points(o, see, { dim = false, pos = null, col = null, ix = null, white = false, round = null } = {}) {
    const E = this.E, A = o.geometry?.attributes, s = this.skin(LAMP, o.material, dim ? { dim } : undefined); pos ||= floatsOf(A.position, 3); if (!white) col ||= floatsOf(A.color, 3); const i = this.saw(E.thingsPoints(this.p, s, pos.length / 3, put(E, pos), white ? 0 : put(E, col), ix ? put(E, ix) : 0, ix?.length || 0, f32(E, o.matrixWorld?.elements || HERE), round ? f32(E, round) : 0), see); this.glows.push(i); return i;
  }
  // a structure's mesh. more, how: what more than positions and normals a corner has (1: where in its picture, 2 numbers; 2: its colour and metalness; 3: those as bytes); nor: other ones than its normals; lines: 1-px ones; the rest: kern/things.h Ways;
  // parts, coarse: its triangles' pieces and their form from `beyond` m on, as they come (kern/roads.h)
  built(g, kind, m, { at = HERE, nor = null, more = null, how = 0, lines = false, order = -1, rank = -1, pad = 1e-3, round = -1, far = 0, square = 0, parts = null, coarse = null, beyond = 0, see = null } = {}) {
    const E = this.E, A = g.attributes, ix = g.index, s = this.skin(kind, m), N = nor || (A.normal ? floatsOf(A.normal, 3) : null), P = parts?.length ? E.aalloc(parts.length * 32) >>> 0 : 0;
    const n = i32(E, A.position.count, ix ? ix.count : 0, ix ? ix.array.BYTES_PER_ELEMENT : 0, how, lines ? 1 : 4), L = [put(E, floatsOf(A.position, 3)), N ? put(E, N) : 0, how ? put(E, more) : 0, ix ? put(E, ix) : 0, f32(E, at)], F = P && coarse ? put(E, narrow(coarse.index, ix.array)) : 0, R = F ? put(E, Int32Array.from(coarse.runs)) : 0;
    if (P) { const U = new Uint32Array(E.memory.buffer, P, parts.length * 8), V = new Float32Array(E.memory.buffer, P, parts.length * 8); parts.forEach((q, i) => { U[i * 8] = q.offset; U[i * 8 + 1] = q.count; V.set(q.box, i * 8 + 2); }); }
    return this.saw(E.thingsBuilt(this.p, s, n, ...L, put(E, Float64Array.of(order, rank, pad, round, far, P ? 0 : square, P ? parts.length : 0, P, F ? coarse.index.length : 0, F, R, beyond))), see);
  }
  // a shape many stand of, and where they stand (P: x, y, z, turn), drawn within near m by the block, none past far
  shape(g, pad = 1e-3) { const E = this.E, A = g.attributes, b = box6(g); for (let k = 3; k < 6; k++) b[k] += pad - 1e-3; return E.thingsShape(this.p, this.size(g), put(E, floatsOf(A.position, 3)), put(E, floatsOf(A.normal, 3)), g.index ? put(E, g.index) : 0, f32(E, b)) >>> 0; }
  // a road tile's structures (q: roadsK.js fresh, in the memory of `from`): bridges, tubes and their light, a [kind, material] each; far: how far off they're seen; beyond: a bridge's far form from there on; under: the tubes'
  // order; square: the pieces'. Then its lamps: posts of a shape in blocks of `block` m, seen from `near`, the tile's from `far`; m: their heads', see: whether those show, to `glow`. Their items' numbers
  hollows(g, m) { const s = this.skin(HOLLOW, m); return this.saw(this.E.thingsHollow(this.p, s, this.shape(g))); }
  // runs of one mesh, each a shape drawn many times: [[a material, from, count], ...]
  runs(g, L, o) { const E = this.E, S = L.map(([m]) => this.skin(STD, m, o)), [n, pos, nor, uv, col, ix, box] = this.lists(g); E.thingsRuns(this.p, i32(E, ...S), L.length, i32(E, ...L.flatMap((q) => q.slice(1))), n, pos, nor, uv, col, ix, box); return L.map(() => this.saw(this.sees.length)); }
  // a bridge (bridges.js mesh), at the level its distance asks for (reach: how near, which level; farthest first)
  span(B, m, see) {
    const E = this.E, s = this.skin(BLD, m), wide = B.box.map((v, i) => v + (i < 3 ? -1 : 1)), L = B.buffers.map((b) => put(E, b)), q = E.aalloc(88) >>> 0; new Int32Array(E.memory.buffer, q, 8).set([0, B.levels, 0, ...B.counts]); new Float64Array(E.memory.buffer, q + 32, 7).set(B.levels > 1 ? [...B.line[0], ...B.line[1], B.halfW] : [0, 0, 0, 0, 0, 0, 0]); const l = B.local;
    return this.saw(E.thingsSpan(this.p, s, B.vertices, put(E, Uint32Array.from(L)), f32(E, l), f32(E, B.transform), f32(E, wide), q), see);
  }
  reach(L) { this.E.areset(); this.E.thingsReach(this.p, L.length, put(this.E, Float64Array.from(L.flat()))); }
  rank(i, k) { this.E.thingsRank(this.p, i, k); }
  // a thing drawn while the camera is from near to far m off the box (0: however far)
  band(i, box, near = 0, far = 0) { this.E.thingsBand(this.p, i, f32(this.E, box), near, far); }
  drop(i) { this.E.thingsDrop(this.p, i); this.sees[i] = null; const k = this.glows.indexOf(i); if (k >= 0) this.glows.splice(k, 1); }
  // where things stand now: [[an item, its matrix], ...], before a frame
  move(L) { const E = this.E; E.areset(); E.thingsPut(this.p, L.length, i32(E, ...L.map((q) => q[0])), f32(E, L.flatMap((q) => [...q[1]]))); }
  count(i) { return this.p ? this.E.thingsCount(this.p, i) : 0; }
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

  // ---- a frame: on: whether the layer shows; of: what it is of there (trafficK.js StreetK.S, moversK.js); wind: x, y, z
  // quick: nothing but the lamps' numbers can have changed. What it asks for is drawn with everything else's (showK.js), by the camera that frame has
  frame(on, camera, { t = 0, wind = null, of = 0, quick = false, all = false } = {}) {
    if (!this.p) return; const { line } = this; on = on && !!camera;
    if (this.ctx.bt) bldFrame(this.ctx); this.feed(quick); if (this.paints) { this.come(); for (const k of this.wears) this.ctx.pics.again(this.paints.pics[k]); }
    const V = line.v; V[0] = t; V[1] = wind ? wind.x : 0; V[2] = wind ? wind.y : 0; V[3] = wind ? wind.z : 0; V[4] = of; V[5] = 0; V[11] = all ? 1 : 0; line.go(on);
  }
  // pictures that were late and have come
  come() { for (const [k, x] of this.late) if (x.image?.width > 0) this.make(() => this.give(k)); }
  // done with: all of it out of the renderer
  end() { if (!this.p) return; this.ends?.delete(this.over); this.line.end(); this.pen.drop(); if (this.ctx.pen === this.pen) this.ctx.pen = null; this.E.thingsFree(this.p); this.p = 0; const P = this.ctx.pics; if (P && this.paints) { for (const k of this.wears) P.leave(this.paints.pics[k]); for (const t of this.schemes.keys()) P.leave(t); } }
}
