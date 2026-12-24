// A vehicle's meshes drawn from three's materials, for the layers that still have theirs so (airportArea.js, airWater.js, sites.js: the parked planes, the air and water
// traffic): their paint baked for the lean programs (leanOther), the rest on the whole one (makeInstance). A player's, and all that is built in the works, is drawn there
// (kern/build/show.h, vehicleShow.js), by the same rules; this goes when those layers do. Notes: src/gfx/layers/notes/vehicle.md.
import { drawnTexels } from '../../materialMerge.js';
import * as THREE from 'three';
import { ORDER } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { simplifyParts } from '../../simplified.js';
import { MeshoptSimplifier as MS } from '../../../vendor/addons/meshopt_simplifier.module.js';
import { LEAN, LEAN_ATTRS } from './vehicleLean.js';
import { leanBakeK, layoutK } from '../../vehicleK.js';
import { lookOf, lookU } from '../../matLook.js';
/* (#642 vertex cost: the chase view's level. From the chase camera (~20 m) a Kestrel's 60.5k triangles were 26k of its 32k
   on screen under a pixel's area (tools/gfx/vertcount.py, pose A, 1920 x 934): each such triangle shades whole 2 x 2 pixel
   quads of a 3,000-7,700-instruction fragment program. Each batch's mesh carries a second index after its own, every part's
   triangles simplified to within err m (meshoptimizer, across attribute seams (seams) with the normal and uv weighed in
   (nw, uw), the vertices kept: dents, the cabin bake and the livery's positions are the same vertices): the Kestrel 60.5k
   -> 33.8k triangles, 60 ms at build on the Mac. Chosen by pictures (New against New, poses A and B, zoomed): err 0.01 m
   with nw 0.01 (9.6k) smudged the tail stripe and lost the wing's panel lines, 0.01 with 0.03 (19k) moved the stripe's
   edge; 0.006 with 0.05 showed nothing past the strobes' noise. The drawable draws it while err stays under px of a
   pixel from the camera (the drawing buffer's height and fov), back with 10% hysteresis. on: false (the renderer diagnostics' 'A / B vehicle full detail', a row until #642 vehicle lean adopt put 'vehicle today's programs' in its place): always the full mesh. Not
   in the hangar, nor option a, nor an evicted or broken-off part (drawn by itself) */
export const VEH_LOD = { on: true, err: 0.006, px: 0.5, nw: 0.05, uw: 0.05, seams: true };
export const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const FLIPV = [1, 0, 0, 0, -1, 0, 0, 1, 1]; // (u, 1 - v), column-major mat3
const warned = new Set();
const warnOnce = (k, msg) => { if (!warned.has(k)) { warned.add(k); console.warn('vehicle layer: ' + msg); } };

// what a material's look (matLook.js) says: its live values and its traits. Kept per material while its look and version are
// the same (a vehicle shares a few materials over hundreds of meshes)
const LOOKS = new WeakMap();
export function harvest(m) {
  const k = LOOKS.get(m); if (k && k.look === m.look && k.version === m.version) return k.out;
  const L = lookOf(m), U = lookU(m); if (L.skin) U.uGrime = { value: m.userData.grime ?? 0.32 };
  const f = { heat: !!L.heat, cabin: !!L.cabin, lamp: !!L.lamp, grime: !!L.skin, skinUv: !!L.skin, livery: !!L.livery, relief: !!L.relief, boatK: L.boatK ?? -1, nav: !!L.nav, pv: !!L.pv, tint: !!L.tint, finish: !!L.finish, finK: L.finK ?? 0, canopy: !!L.canopy, decal: !!L.decal };
  const out = { U, f }; LOOKS.set(m, { look: m.look, version: m.version, out }); return out;
}

const MAPS = { map: 'mapT', aoMap: 'aoT', bumpMap: 'bumpT', roughnessMap: 'roughT', emissiveMap: 'emisT', alphaMap: 'alphaT', metalnessMap: 'metalT' };
const wrap = (w) => (w === THREE.RepeatWrapping ? 'repeat' : w === THREE.MirroredRepeatWrapping ? 'mirror' : 'clamp');
const MINF = { [THREE.NearestFilter]: 'nearest', [THREE.LinearFilter]: 'linear', [THREE.NearestMipmapNearestFilter]: 'nearestMipNearest', [THREE.LinearMipmapNearestFilter]: 'linearMipNearest',
  [THREE.NearestMipmapLinearFilter]: 'nearestMipLinear', [THREE.LinearMipmapLinearFilter]: 'linearMipLinear' };
const isData = (t) => t.isDataTexture || !!t.image?.data;
const mipped = (t) => t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter;
function samplerOf(t) {
  return SAMPLER.make({ min: mipped(t) || isData(t) ? MINF[t.minFilter] || 'linear' : t.minFilter === THREE.NearestFilter ? 'nearest' : 'linear', mag: t.magFilter === THREE.NearestFilter ? 'nearest' : 'linear',
    wrapS: wrap(t.wrapS), wrapT: wrap(t.wrapT), anisotropy: Math.min(2, t.anisotropy || 1) });
}
// a three texture's transform as the material reads it (mat3, column-major), v flipped where three flips the image
export function texMatrix(t) {
  if (t.matrixAutoUpdate) t.updateMatrix();
  const m = new THREE.Matrix3().fromArray(t.matrix.elements);
  if (t.flipY && !isData(t)) m.premultiply(new THREE.Matrix3().fromArray(FLIPV));
  return Array.from(m.elements);
}

// ranges of a three geometry in the material's vertex layout (attributes: vehicle_low.mat's header), in compiled code (vehicleK.js layoutK, and what
// comes back): opts: partK, liv, livM (a livery batch without livPos: range k's batch matrix), key and mats (the hangar's light: gfx/layers/hangar.js,
// and range k's world-from-geometry matrix), lod (lodIndicesOf's list), only and compact (the fallback triangles' lists alone)
export const layout = (g, ranges, opts) => ({ ...layoutK({ g, ranges, ...opts }), attributes: LAY_ATTRS });
// what the bake or the layout made, as a mesh: at once (it lies in the works' room till they're next asked for anything), copied nowhere
export const meshOf = (ctx, L, more) => ctx.mesh({ vertexCount: L.n, indexCount: L.indices.length, indexType: L.indices instanceof Uint32Array ? 'u32' : 'u16', attributes: L.attributes, buffers: L.buffers, indices: L.indices, ...more });
export const cornersOf = (g, ranges) => ranges.reduce((s, r) => s + (g.index ? r.ic : r.vc), 0);
const LAY_ATTRS = [
  { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 },
  { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
  { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 },
  { slot: 'uv1', type: 'f32x2', buffer: 3, offset: 0, stride: 8 },
  ...[0, 1, 2, 3, 4].map((k) => ({ slot: 'custom' + k, type: 'f32x4', buffer: 4, offset: 16 * k, stride: 80 })),
];
// the chase view's index for a batch (VEH_LOD): each part's triangles simplified to within err m in the vehicle's frame
// (err over the part's scale in its own), numbered as the bake and the layout number them (each range's vertices after the last's); counts: each
// range's triangles; null where there's no index, so nothing to simplify
export function lodIndicesOf(g, ranges, scales, err) {
  const ix = g.index, A = g.attributes, out = []; if (!ix) return null; let base = 0, total = 0;
  const plain = (a, w) => { if (!a || (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && a.itemSize === w)) return a; const F = new Float32Array(a.count * w); for (let i = 0; i < a.count; i++) for (let c = 0; c < w; c++) F[i * w + c] = a.getComponent(i, c); return F; };
  const wt = [VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.uw, VEH_LOD.uw], K = simplifyParts(plain(A.position, 3), [{ a: plain(A.normal, 3), n: 3 }, { a: plain(A.uv, 2), n: 2 }], wt, VEH_LOD.seams ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute']), I = K.list(ix);
  ranges.forEach((r, k) => { let S = r.ic < 48 ? null : K.part(I, r.is, r.ic, r.vs, r.vc, err / (scales[k] || 1)); /* (small: as it is; one simplified away: kept whole, never a hole) */
    if (!S?.length) { S = Uint32Array.from({ length: r.ic }, (_, j) => ix.getX(r.is + j)); if (S.reduce((a, v) => Math.min(a, v), Infinity) >= r.vs) S.forEach((v, j) => { S[j] = v - r.vs; }); }
    out.push([S, base]); total += S.length; base += r.vc; });
  const L = new Uint32Array(total); let o = 0; for (const [S, b] of out) for (let j = 0; j < S.length; j++) L[o++] = S[j] + b; L.counts = out.map(([S]) => S.length / 3); return L;
}
/* (#642 vehicles rest) the same test for another layer's vehicle: a level err m off, at p (or dist m away) */
export function lodOk(camera, p, err, was, dist) {
  if (!camera?.isPerspectiveCamera) return false;
  const H = globalThis.document?.getElementById('c')?.height || 0; if (!H) return false;
  const pix = 2 * Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1) / H, d = dist ?? camera.position.distanceTo(p);
  return err / Math.max(1e-3, d) < VEH_LOD.px * pix * (was ? 1.1 : 1 / 1.1);
}

// ---------------- the layer's state ----------------
function S0(ctx) { return ctx.veh; }

export async function setup(ctx, lean = false, heat = true, fine = false) {
  const g = ctx.gfx;
  const V = (ctx.veh = { mats: {}, tex: new Map(), built: null, ms: 0, frames: 0, uploads: 0, bytes: 0, builds: 0, live: { ms: 0, updates: 0, meshUploads: 0, bytes: 0, texMs: 0, texUpdates: 0, texUploads: 0, texBytes: 0 } });
  await MS.ready;
  V.mats.opaque = await ctx.material('vehicle_low');
  V.mats.blend = await ctx.material('vehicle_low_blend');
  V.mats.a = await ctx.material('vehicle_low_a');
  V.mats.clip = await ctx.material('vehicle_low_clip');
  V.mats.lamp = await ctx.material('vehicle_lamp_low');
  /* (the livery buckets, #642: a vehicle's opaque program holds only as many written-out livery layers as its livery uses. Each
     layer is ~590 SPIR-V instructions and 7 texture reads of program whether taken or not (vehicle_low.mat VEH_LIVN):
     per vehicle (makeInstance's livMax; blended and clipped parts per part): no livery -> the _l0 outputs (2,970 instructions, 8 reads, against 17,095 and 176), 1-8 layers (every stock livery)
     -> vehicle_low_l8 (7,703, 64), more -> vehicle_low (24 layers, liveries.js MAXL)) */
  V.mats.l0 = await ctx.material('vehicle_low_l0'); V.mats.l8 = await ctx.material('vehicle_low_l8');
  V.mats.blendL0 = await ctx.material('vehicle_low_blend_l0'); V.mats.clipL0 = await ctx.material('vehicle_low_clip_l0');
  V.fine = fine; if (fine) V.mats.fin = await ctx.material('vehicle_low_fin');
  V.mats.addL0 = await ctx.material('vehicle_low_add_l0'); /* (#642 P9: three's AdditiveBlending, the engines' flames and shock diamonds) */
  /* (#642 vehicle lean adopt: the lean family, for the player's vehicle in flight and the hangar's way of drawing one: the
     hangar, the tunnel, the pictures; #642 vehicles rest: the parked and traffic aircraft and the boats, airportArea.js and
     airWater.js, through leanOther) */
  if (lean) for (const [k, o] of Object.entries(LEAN_OUT)) if (heat || k !== 'lean_heat') V.mats[k] = await ctx.material(o); /* (heat: the player's; the other layers' vehicles never pass Mach 1) */
  // neutral textures: white (a map that changes nothing), and a 1x1 float table
  V.white = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(V.white, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 });
  V.zero = ctx.texture({ width: 1, height: 1, format: 'rgba32f' }); g.textureData(V.zero, new Float32Array(4), { width: 1, height: 1 });
}

// a three texture in the core (once per texture; ref-counted by the build that uses it)
function coreTexture(ctx, t, own) {
  const V = S0(ctx), g = ctx.gfx; let e = V.tex.get(t);
  if (e && e.version === t.version) { own.add(t); return e.id; }
  const im = t.image; if (!im || !(im.width > 0)) return t.isDataTexture || !im ? V.zero : V.white; /* (a picture on its way: dark till then, not a glaring white panel) */
  const srgb = t.colorSpace === THREE.SRGBColorSpace, data = im.data;
  const levels = mipped(t) ? Math.floor(Math.log2(Math.max(im.width, im.height))) + 1 : 1;
  let id;
  if (data) {
    const float = data instanceof Float32Array, fmt = float ? 'rgba32f' : srgb ? 'srgba8' : 'rgba8';
    if (t.format !== THREE.RGBAFormat || !(float || data instanceof Uint8Array || data instanceof Uint8ClampedArray)) { warnOnce('fmt' + t.format, `texture format ${t.format} not ported`); return V.white; }
    id = ctx.texture({ width: im.width, height: im.height, format: fmt, levels: float ? 1 : levels });
    g.textureData(id, float ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength), { width: im.width, height: im.height });
  } else {
    id = ctx.texture({ width: im.width, height: im.height, format: srgb ? 'srgba8' : 'rgba8', levels, webUpload: true });
    g.flush(); /* (the texture made in the core before its GL name is asked for: else the upload found no texture and was lost, the
                  liveries' decal art with it: the Kestrel's name and number, #642 H1) */
    g.uploadImage(id, im);
  }
  if (levels > 1) g.generateMipmaps(id);
  if (e) { /* (a changed texture: the old copy is released with the build that held it) */ }
  V.tex.set(t, (e = { id, version: t.version }));
  own.add(t); return id;
}

const liveryN = (U) => U.livN?.value ?? 24;
// the vehicle's livery bucket: the most layers any of its batches' liveries has (0: no livery)
export function liveryMax(materials) { let n = 0; for (const m of materials) { const { U, f } = harvest(m); if (f.livery && !m.transparent) n = Math.max(n, liveryN(U)); } return n; }
// the material instance for a three material (a batch's, or an evicted mesh's)
// livMax: the most livery layers of any batch of the vehicle (liveryMax): a liveried opaque batch draws with the bucket for
// that (setup); left out (the parked aircraft, the boats), the 24-layer program as before. An opaque batch with NO livery
// draws with vehicle_low_l0 whatever the vehicle's bucket (#642 vehicle lean: the same pixels, its program without the
// livery's 3,569 instructions and 56 reads that it never took). (It was one program per vehicle while Filament's
// tie-break by material decided the Dragonfly's coplanar body and lining: the lining's polygon offset decides it now.)
// which of setup's materials a three material is drawn with (V.mats' key), by mode and livMax as makeInstance
export function pickMat(m, mode, livMax, fine = false) {
  const { U, f } = harvest(m); if (fine && isFine(m) && mode !== 'a' && mode !== 'clip') return 'fin'; const blend = !!m.transparent || f.nav, livN = f.livery ? liveryN(U) : 0;
  const opaque = !livN && mode !== 'a' ? 'l0' : livMax === undefined ? 'opaque' : !livMax ? 'l0' : livMax <= 8 ? 'l8' : 'opaque';
  const add = blend && m.blending === THREE.AdditiveBlending && !livN;
  return add ? 'addL0' : blend ? (livN ? 'blend' : 'blendL0') : mode === 'clip' ? (livN ? 'clip' : 'clipL0') : mode === 'a' ? 'a' : livN > (livMax ?? 24) ? 'opaque' : opaque;
}
/* (a cabin's surfaces with their finish, and a deck's lamps at night: a program of their own, vehicle_low.mat VEH_FIN, in flight on High and Ultra (setup's fine); elsewhere a plain paint) */
export const FINE_TIERS = ['high', 'ultra'], isFine = (m) => { const { f } = harvest(m); return (f.finish || f.lamp) && !f.livery && !f.relief && !m.transparent; };
export const MAT_OUTPUT = { fin: 'vehicle_low_fin', opaque: 'vehicle_low', blend: 'vehicle_low_blend', a: 'vehicle_low_a', clip: 'vehicle_low_clip', lamp: 'vehicle_lamp_low', l0: 'vehicle_low_l0', l8: 'vehicle_low_l8',
  blendL0: 'vehicle_low_blend_l0', clipL0: 'vehicle_low_clip_l0', addL0: 'vehicle_low_add_l0' };
// a texture to look at again each frame: a canvas (it is redrawn), or a picture still on its way (pictures.js)
function watched(canv, mi, name, t, own) { if (t.isCanvasTexture || t.image?.getContext || !t.image) canv.push({ t, ver: t.version, late: t.image ? null : { mi, name, own } }); }
export function makeInstance(ctx, m, own, mode, livMax, fine = false) {
  const V = S0(ctx), g = ctx.gfx, { U, f } = harvest(m);
  const blend = !!m.transparent || f.nav;
  const livN = f.livery ? liveryN(U) : 0;
  const mi = ctx.instance(V.mats[pickMat(m, mode, livMax, fine)]);
  const canv = [];
  const tex = (name, t) => { if (t) { g.setTexture(mi, name, coreTexture(ctx, t, own), samplerOf(t)); g.setParam(mi, MAPS[name], 'mat3', texMatrix(t)); watched(canv, mi, name, t, own); } else { g.setTexture(mi, name, V.white, SAMPLER.make()); g.setParam(mi, MAPS[name], 'mat3', IDENT); } };
  const real = (t) => (t && !t.userData?.neutral ? t : null);
  for (const k of Object.keys(MAPS)) tex(k, m[k] || null);
  const chOf = (t) => (t && t.channel === 1 ? 1 : 0);
  g.setParam(mi, 'fA', 'float4', [+!!m.map, +!!m.aoMap, +!!m.bumpMap, +!!m.roughnessMap]);
  g.setParam(mi, 'fB', 'float4', [+!!m.emissiveMap, +!!m.alphaMap, +!!m.metalnessMap, f.livery ? 1 : 0]);
  g.setParam(mi, 'ch', 'float4', [chOf(m.map), chOf(m.aoMap), chOf(m.bumpMap), chOf(m.roughnessMap)]);
  g.setParam(mi, 'ch2', 'float4', [chOf(m.emissiveMap), chOf(m.alphaMap), chOf(m.metalnessMap), f.tint ? 1 : 0]); /* (w: liveDisplays.js tint) */
  const c = m.color || new THREE.Color(1, 1, 1);
  g.setParam(mi, 'diffuse', 'float4', [c.r, c.g, c.b, m.opacity ?? 1]);
  const e = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1) : new THREE.Color(0, 0, 0);
  g.setParam(mi, 'emissive', 'float3', [e.r, e.g, e.b]);
  g.setParam(mi, 'pbr', 'float4', [m.roughness ?? 1, m.metalness ?? 0, m.aoMapIntensity ?? 1, m.bumpScale ?? 1]);
  const phys = !!m.isMeshPhysicalMaterial, sc = phys && m.specularColor ? m.specularColor : new THREE.Color(1, 1, 1);
  g.setParam(mi, 'spec', 'float4', [sc.r, sc.g, sc.b, phys ? m.ior ?? 1.5 : 1.5]);
  g.setParam(mi, 'coat', 'float4', [phys ? m.clearcoat || 0 : 0, phys ? m.clearcoatRoughness || 0 : 0, phys ? m.specularIntensity ?? 1 : 1, 0]);
  const sh = phys ? m.sheen || 0 : 0, shc = m.sheenColor; /* (three: sheenColor x sheen; the roughness clamped 0.07..1) */
  g.setParam(mi, 'sheen', 'float4', sh > 0 && shc ? [shc.r * sh, shc.g * sh, shc.b * sh, Math.min(1, Math.max(0.07, m.sheenRoughness ?? 1))] : [0, 0, 0, 1]);
  g.setParam(mi, 'clipP', 'float4', [0, 0, 0, 1e6]);
  g.setParam(mi, 'fD', 'float4', [f.nav ? 1 : 0, f.skinUv ? 1 : 0, phys && m.clearcoat > 0 ? 1 : 0, f.canopy ? 1 : f.decal ? 2 : 0]);
  const pre = m.blending === THREE.CustomBlending && m.blendSrc === THREE.OneFactor ? 1 : 0;
  if (f.livery) {
    g.setTexture(mi, 'livData', coreTexture(ctx, U.livData.value, own), SAMPLER.make({ min: 'nearest', mag: 'nearest' }));
    const art = U.livArt?.value;
    if (art) g.setTexture(mi, 'livArt', coreTexture(ctx, art, own), samplerOf(art)); else g.setTexture(mi, 'livArt', V.white, SAMPLER.make());
    g.setParam(mi, 'liv', 'float4', [U.livN?.value ?? 0, art && art.flipY && !isData(art) ? 1 : 0, pre, 0]);
  } else { g.setTexture(mi, 'livData', V.zero, SAMPLER.make({ min: 'nearest', mag: 'nearest' })); g.setTexture(mi, 'livArt', V.white, SAMPLER.make()); g.setParam(mi, 'liv', 'float4', [0, 0, pre, m.isMeshBasicMaterial ? 1 : 0]); } /* (w: a basic material, unlit: vehicle_low.mat VEH_ADD, #642 High looks) */
  g.setTexture(mi, 'parts', V.table?.id || V.zero, SAMPLER.make({ min: 'nearest', mag: 'nearest' }));
  const side = m.side, dbl = side === THREE.DoubleSide;
  /* (a BackSide part is a cabin's lining, vehicleParts.js heliIn / cabIn2 / capsuleIn: where kern/build/cabins.h cut the skin open the
     skin holds its triangles again turned in, coincident with the lining, so either can win the depth tie. Classic's
     winner follows its materials' ids, which change with what was loaded before: the Dragonfly's body showed grey in
     one session and red in another. Here the lining is pushed back a little and always loses: the livery shows) */
  const lining = side === THREE.BackSide && !m.transparent;
  g.setState(mi, { cull: dbl ? 'none' : side === THREE.BackSide ? 'front' : 'back', doubleSided: dbl, depthWrite: m.depthWrite !== false, depthTest: m.depthTest !== false, ...(lining ? { polygonOffset: [1, 4] } : {}) });
  return { mi, m, U, f, blend, fine: fine && isFine(m), partK: f.finish ? f.finK : U.livMask?.value ?? U.uRelK?.value ?? (f.boatK >= 0 ? f.boatK : 0), sent: new Map(), canv: canv.length ? canv : null };
}

// per frame: the patches' live uniforms, each sent only when its value changed (the frame-wide fog, sun, sky light,
// exposure and envLite are the core's global slots: layers/frameGlobals.js, vehicle_low.mat SG_GLOBALS 1)
function put(ctx, I, name, type, v) {
  const p = I.sent.get(name); if (p && p.length === v.length && p.every((x, i) => x === v[i])) return;
  I.sent.set(name, v); ctx.gfx.setParam(I.mi, name, type, v);
}
export function frameParams(ctx, I) {
  const U = I.U, f = I.f, m = I.m, c = m.color;
  if (c) put(ctx, I, 'diffuse', 'float4', [c.r, c.g, c.b, m.opacity ?? 1]); /* (animated: a rotor disc's opacity) */
  put(ctx, I, 'fC', 'float4', [f.grime ? U.uGrime.value : 0, f.cabin ? 1 : 0, f.relief || (I.fine && f.finish) ? 1 : 0, f.heat ? 1 : 0]);
  if (f.heat && (U.uHeatC.value > 150 || !I.cool)) { I.cool = U.uHeatC.value <= 150; /* (cool: nothing glows at or below it, vehicle_low.mat: its numbers sent once, not every frame) */
    const fw = U.uHeatFwd.value, ax = U.uHeatAxis.value, no = U.uHeatNose.value;
    put(ctx, I, 'heatA', 'float4', [fw.x, fw.y, fw.z, U.uHeatLen.value]); put(ctx, I, 'heatB', 'float4', [ax.x, ax.y, ax.z, U.uHeatC.value]); put(ctx, I, 'heatC', 'float4', [no.x, no.y, no.z, U.uHeatAmb.value]);
  }
  if (f.cabin) { const d = U.uCabinSunDir.value; put(ctx, I, 'cabin', 'float4', [d.x, d.y, d.z, U.uCabinSunBake.value]); }
  if (I.fine) put(ctx, I, 'nav', 'float4', [0, 0, f.lamp ? U.uCabinNight.value : 0, 0]); /* (how far the deck's lamps are up) */
  if (f.nav) put(ctx, I, 'nav', 'float4', [U.navTime.value, U.navNight.value, 0, 0]);
}


// ---------------- the lean family (#642 vehicle lean adopt) ----------------
/* What a three material draws with on the lean family (gfx/materials/vehicle_lean.mat), or null (today's programs): the
   rare features stay on today's (relief, cabin light, sheen, nav lights, maps other than the skin's panel map, a
   specular colour or IOR of its own, an unlit material, a live panel's tint); the heat glow is today's too, switched to
   per frame (drawVehicle: past Mach 1). glass: a canopy with no map; grime / skin: a panelled skin (its one panel map
   as ao, roughness and bump); cc / px: a plain part with / without clearcoat. A livery (skins only) adds the edge programs */
export const LEAN_OUT = { lean_px: 'vehicle_lean_px', lean_cc: 'vehicle_lean_cc', lean_skin: 'vehicle_lean_skin', lean_grime: 'vehicle_lean_grime',
  lean_e1: 'vehicle_lean_e1', lean_e2: 'vehicle_lean_e2', lean_e3: 'vehicle_lean_e3', lean_glass: 'vehicle_lean_glass', lean_rmap: 'vehicle_lean_rmap', lean_decal: 'vehicle_lean_decal', lean_heat: 'vehicle_lean_heat', lean_unlit: 'vehicle_lean_unlit',
  lean_skin_r: 'vehicle_lean_skin_r', lean_skin_w: 'vehicle_lean_skin_w', lean_grime_w: 'vehicle_lean_grime_w', lean_e1_w: 'vehicle_lean_e1_w', lean_e2_w: 'vehicle_lean_e2_w', lean_e3_w: 'vehicle_lean_e3_w' };
const white3 = (c) => !c || (c.r === 1 && c.g === 1 && c.b === 1);
export const real0 = (t) => (t && !t.userData?.neutral ? t : null);
/* (#642 vehicles rest: a sheen whose colour is black adds nothing in three (sheenColor x sheen: the bikes' satin car
   paint, planeMaterials.js carPaint), so it is no sheen here; a map's one read: the skin's panel map, a tyre's roughness
   and bump map (no skin hook: skinK 0), brushed metal's roughness map alone (lean_rmap), a decal's map or alpha map) */
const black3 = (c) => !c || (c.r === 0 && c.g === 0 && c.b === 0);
/* (#642 vehicles rest: a palette material, one whose colours are texels of a small map, as scenery's
   vehicles have: its map, roughness and metalness maps a few texels read nearest; baked here per
   vertex, each vertex its texel's colour, roughness (G) and metalness (B), as kern/build/paint.h does for a player's) */
const PAL = new WeakMap();
export function paletteOf(m) {
  if (PAL.has(m)) return PAL.get(m);
  let P = null;
  const ks = ['map', 'roughnessMap', 'metalnessMap'].filter((k) => real0(m[k]));
  if (ks.length && !m.transparent && !real0(m.alphaMap) && !real0(m.aoMap) && !real0(m.bumpMap) && !real0(m.emissiveMap)) {
    P = {};
    for (const k of ks) {
      const t = m[k], im = t.image;
      if (t.minFilter !== THREE.NearestFilter || t.magFilter !== THREE.NearestFilter || t.repeat.x !== 1 || t.repeat.y !== 1 || t.offset.x || t.offset.y || t.rotation || t.channel !== m[ks[0]].channel || !im || im.width * im.height > 64) { P = null; break; }
      let d = im.data && (im.data instanceof Uint8Array || im.data instanceof Uint8ClampedArray) && im.data.length === im.width * im.height * 4 ? im.data : null;
      if (!d && !im.data) d = drawnTexels(t);
      if (!d) { P = null; break; }
      P[k] = { t, d, W: im.width, H: im.height };
    }
  }
  PAL.set(m, P); return P;
}
export const leanMap = (m, kind) => (kind === 'lean_skin_r' ? real0(m.bumpMap) : null) || real0(m.aoMap) || real0(m.roughnessMap) || real0(m.bumpMap) || real0(m.map) || real0(m.alphaMap) || null;
export function leanKind(m) {
  if (!LEAN.on || !m) return null;
  /* (#642 vehicles rest: an unlit blended part with no map: the prop and rotor discs, parts.js M.propDisc) */
  if (m.isMeshBasicMaterial) { const { f } = harvest(m); return m.transparent && !real0(m.map) && !real0(m.alphaMap) && m.blending === THREE.NormalBlending && !f.nav && !f.livery && !m.vertexColors ? 'lean_unlit' : null; }
  if (!m.isMeshStandardMaterial) return null;
  const { U, f } = harvest(m);
  if (f.relief || f.nav || f.boatK >= 0) return null; /* (the cabin light: per triangle, leanSource's cab; a finish or a deck's night lamps: a plain paint here, vehicle_low_fin on High and Ultra, isFine) */
  if (real0(m.emissiveMap) || (real0(m.metalnessMap) && !paletteOf(m)) || m.normalMap || m.lightMap || m.envMap || m.displacementMap) return null;
  if (m.isMeshPhysicalMaterial && (((m.sheen || 0) > 0 && !black3(m.sheenColor)) || (m.specularIntensity ?? 1) !== 1 || (m.ior ?? 1.5) !== 1.5 || !white3(m.specularColor) || (m.transmission || 0) > 0 || (m.iridescence || 0) > 0 || (m.anisotropy || 0) > 0)) return null;
  if (f.tint || m.blending === THREE.AdditiveBlending || m.alphaTest > 0) return null;
  if (paletteOf(m)) return f.livery || f.grime ? null : m.isMeshPhysicalMaterial && m.clearcoat > 0 ? 'lean_cc' : 'lean_px'; /* (its maps baked per vertex) */
  const map = real0(m.map), alpha = real0(m.alphaMap);
  const ao = real0(m.aoMap), rmap = real0(m.roughnessMap), bump = real0(m.bumpMap); /* (a neutral 1x1 map changes nothing) */
  const win = !!map && !alpha && !m.transparent && f.grime && !!ao; /* (a skin's own map: the windows, the _w outputs) */
  if ((map || alpha) && !win) return m.transparent && !(map && alpha) && !ao && !rmap && !bump && !f.livery && !f.grime && !(m.isMeshPhysicalMaterial && m.clearcoat > 0) && m.blending === THREE.NormalBlending ? 'lean_decal' : null;
  const t = ao || rmap || bump, maps = !!t;
  if (m.transparent) return f.canopy && !maps && !f.livery ? 'lean_glass' : null;
  if (maps) {
    if (bump && rmap && rmap !== bump && !ao && !f.grime && !f.livery) return 'lean_skin_r'; /* (two maps: the bump's and the roughness's) */
    if ((ao && ao !== t) || (rmap && rmap !== t) || (bump && bump !== t)) return null;
    if (f.grime) return ao && rmap ? (U.uGrime.value > 0 ? 'lean_grime' : 'lean_skin') + (win ? '_w' : '') : null;
    if (f.livery || ao) return null;
    return bump ? 'lean_skin' : 'lean_rmap';
  }
  if (f.livery || f.grime) return null;
  return m.isMeshPhysicalMaterial && m.clearcoat > 0 ? 'lean_cc' : 'lean_px';
}
export function leanOutputsOf(m, heat = true) {
  const k = leanKind(m); if (!k) return [];
  const f = harvest(m).f, w = k.endsWith('_w') ? '_w' : '';
  return [LEAN_OUT[k], ...(f.livery ? [1, 2, 3].map((e) => LEAN_OUT['lean_e' + e + w]) : []), ...(heat && f.heat ? [LEAN_OUT.lean_heat] : [])];
}
/* a lean material instance (kind: LEAN_OUT's key) for a three material: its skin's panel map, its livery's tables, the
   emissive colour and the clearcoat roughness / bump / AO; the state as makeInstance's */
function leanInstance(ctx, m, own, kind) {
  const V = S0(ctx), g = ctx.gfx, { U, f } = harvest(m), mi = ctx.instance(V.mats[kind]), canv = [];
  const near = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
  g.setTexture(mi, 'parts', V.zero, near);
  const wm = kind.endsWith('_w') ? real0(m.map) : kind === 'lean_skin_r' ? real0(m.roughnessMap) : null; /* (the _w outputs: the skin's window map in 'paint'; _skin_r its roughness map) */
  if (wm) { g.setTexture(mi, 'paint', coreTexture(ctx, wm, own), samplerOf(wm)); watched(canv, mi, 'paint', wm, own); } else g.setTexture(mi, 'paint', V.white, SAMPLER.make());
  const t = paletteOf(m) ? null : leanMap(m, kind === 'lean_heat' ? leanKind(m) : kind); if (t) { g.setTexture(mi, 'skin', coreTexture(ctx, t, own), samplerOf(t)); watched(canv, mi, 'skin', t, own); } else g.setTexture(mi, 'skin', V.white, SAMPLER.make());
  g.setParam(mi, 'skinK', 'float4', [f.grime ? 0.4 : 0, f.grime ? 0.55 : 0, real0(m.map) ? 1 : 0, real0(m.alphaMap) ? 1 : 0]); /* (planeMaterials.js skinCompile's tint and bare patches; a decal's map or alpha map) */
  if (f.livery) {
    g.setTexture(mi, 'livData', coreTexture(ctx, U.livData.value, own), near);
    const art = U.livArt?.value;
    if (art) { g.setTexture(mi, 'livArt', coreTexture(ctx, art, own), samplerOf(art)); watched(canv, mi, 'livArt', art, own); } else g.setTexture(mi, 'livArt', V.white, SAMPLER.make());
    g.setParam(mi, 'liv', 'float4', [U.livN?.value ?? 0, art && art.flipY && !isData(art) ? 1 : 0, 0, 0]);
  } else { g.setTexture(mi, 'livData', V.zero, near); g.setTexture(mi, 'livArt', V.white, SAMPLER.make()); g.setParam(mi, 'liv', 'float4', [0, 0, 0, 0]); }
  const e = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1) : new THREE.Color(0, 0, 0);
  g.setParam(mi, 'emissive', 'float3', [e.r, e.g, e.b]);
  const phys = !!m.isMeshPhysicalMaterial;
  g.setParam(mi, 'coat', 'float4', [phys ? m.clearcoatRoughness || 0 : 0, real0(m.bumpMap) ? m.bumpScale ?? 1 : 0, real0(m.aoMap) ? m.aoMapIntensity ?? 1 : 0, kind === 'lean_unlit' ? m.opacity ?? 1 : 0]); /* (w: an unlit part's opacity, leanFrame) */
  const side = m.side, dbl = side === THREE.DoubleSide, lining = side === THREE.BackSide && !m.transparent;
  /* (the heat pass over the same triangles: drawn after them, pulled a little forward, never writing depth) */
  const po = kind === 'lean_heat' ? { polygonOffset: [-1, -4] } : lining ? { polygonOffset: [1, 4] } : m.polygonOffset && kind === 'lean_decal' ? { polygonOffset: [m.polygonOffsetFactor, m.polygonOffsetUnits] } : {};
  g.setState(mi, { cull: dbl ? 'none' : side === THREE.BackSide ? 'front' : 'back', doubleSided: dbl, depthWrite: kind !== 'lean_heat' && m.depthWrite !== false, depthTest: m.depthTest !== false, ...po });
  return { mi, m, U, f, kind, canv: canv.length ? canv : null, sent: new Map() };
}
/* one batch's (or one mesh's) paint baked (vehicleK.js leanBakeK, and what comes back). lod: the chase view's list, or null; opts: kind, key and
   mats, livM (as layout's), skinM (range k's world-from-geometry matrix: the skin's uv1 scaled by the part's size), runs, sub, many */
export function paintOf(m, g, ranges, lod, opts) {
  const { U, f } = harvest(m), kind = opts.kind, win = kind.endsWith('_w'), c = m.color || new THREE.Color(1, 1, 1), glass = kind === 'lean_glass' || kind === 'lean_decal' || kind === 'lean_unlit';
  const A = g.attributes, pal = paletteOf(m), t = pal ? null : leanMap(m, kind), wm = win ? real0(m.map) : kind === 'lean_skin_r' ? real0(m.roughnessMap) : null;
  const su = f.skinUv && opts.skinM ? Float64Array.from(ranges.flatMap((r, k) => { const s = opts.skinM[k]; return s ? [Math.hypot(s[8], s[9], s[10]), Math.hypot(s[0], s[1], s[2])] : [1, 1]; })) : null;
  return { ...leanBakeK({ g, ranges, lod, runs: opts.runs, diffuse: [c.r, c.g, c.b], cc: m.isMeshPhysicalMaterial ? m.clearcoat || 0 : 0, w: glass ? m.opacity ?? 1 : U.uGrime?.value ?? 0, sub: opts.sub ?? LEAN.sub, many: opts.many ?? LEAN.many, subMin: LEAN.subMin,
    rough: m.roughness ?? 1, metal: m.metalness ?? 0, T: t ? texMatrix(t) : IDENT, ch1: t?.channel === 1, T2: wm ? texMatrix(wm) : null, winCh1: wm?.channel === 1, su, livery: f.livery, livM: f.livery && !A.livPos ? opts.livM : null, key: opts.key, mats: opts.mats,
    pal, palCh1: pal?.[Object.keys(pal)[0]].t.channel === 1, lay: f.livery ? U.livData.value.image.data : null, nLay: f.livery ? U.livN?.value ?? 0 : 0, mask0: U.livMask?.value ?? 0, cab: f.cabin && !!(A.cabinLight || A.cabinSun), sun: !!U.uCabinSunBake?.value }), attributes: LEAN_ATTRS(!!wm) };
}
/* its lean drawing: the paint baked, ONE mesh, a drawable per program range (plain, _e1, _e2, _e3; each draws its full or its chase-view range), and
   the fallback triangles as source vertices (drawn in today's layout with today's instance by the caller) */
export const leanStats = { builds: 0, ms: 0, last: null };
function leanBuild(ctx, own, m, kind, g, ranges, lod, opts) {
  const t0 = performance.now(), { U, f } = harvest(m), V = S0(ctx), glass = kind === 'lean_glass' || kind === 'lean_decal' || kind === 'lean_unlit';
  const B = paintOf(m, g, ranges, lod, { ...opts, kind }), at = [...B.full.at, ...(B.lod ? B.lod.at : [])], total = at.reduce((s, a) => s + a[1], 0);
  /* (runs, with opts.runs: per list (the full slots 0-3, then the chase view's) each range's triangle count; the fallback's
     (slot 4) too: a break-up piece's ranges, a parked plane's cull pieces) */
  const out = { kind, mesh: null, ds: [], Is: [], at, fallFull: B.full.fall, fallLod: B.lod ? B.lod.fall : null, runs: opts.runs ? { full: B.full.runs, lod: B.lod?.runs || null } : null, stats: B.stats, heat: f.heat ? U.uHeatC : null, heatD: null, n: B.n, bytes: B.bytes };
  if (total) {
    out.mesh = meshOf(ctx, B, opts.aabb && { aabb: opts.aabb });
    for (let k = 0; k < 4; k++) {
      const fa = at[k], la = B.lod ? at[4 + k] : null; if (!fa[1] && !(la && la[1])) continue;
      const key = k === 0 ? kind : 'lean_e' + k + (kind.endsWith('_w') ? '_w' : '');
      let Ik = out.Is.find((x) => x.kind === key); if (!Ik) { Ik = leanInstance(ctx, m, own, key); out.Is.push(Ik); }
      const d = ctx.drawable({ mesh: out.mesh, mi: Ik.mi, culling: false, ...(opts.dr || {}), offset: fa[0], count: fa[1] || 3 });
      if (glass) ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
      out.ds.push({ d, I: Ik, full: fa, lod: la, n: fa[1], k });
    }
  }
  const ms = performance.now() - t0; leanStats.builds++; leanStats.ms += ms; V.leanMs = (V.leanMs || 0) + ms;
  leanStats.last = { ...B.stats, ms };
  return out;
}
/* #642 vehicles rest: another layer's vehicle mesh on the lean family (airportArea.js: the parked planes, the windsock's
   pole; airWater.js: the boats, the pattern plane, the helicopter, the balloons). Ranges of geometry g drawn with three
   material m, posed by the layer's part table (set on every instance in Is) or by a transform (opts.dr). The paint is
   baked once (they are never repainted); opts.lodErr: a second level, each range simplified to within lodErr m (scales:
   each range's scale), drawn by levelPieces (the core's distance levels by piece) or setLod (the layer's choice per
   frame). Returns null (today's programs) or { L, kind, ps: [{ d, I, full, lod, n }] (the lean slots' drawables, then the
   fallback's), Is, fall: { I, mesh } | null, bytes }; the fallback triangles (more than 3 layers, a non-grey vertex colour
   under an edge, the cabin light) from a mesh of only them, today's program (mode: makeInstance's) */
export function leanOther(ctx, own, m, g, ranges, opts = {}) {
  const V = S0(ctx); if (!V.mats.lean_px) return null;
  const kind = leanKind(m); if (!kind) return null;
  const nI = cornersOf(g, ranges); let lod = opts.lodErr ? lodIndicesOf(g, ranges, opts.scales || ranges.map(() => 1), opts.lodErr) : null; if (lod && lod.length >= nI * 0.9) lod = null;
  const L = leanBuild(ctx, own, m, kind, g, ranges, lod, { runs: true, dr: opts.dr, aabb: opts.aabb, skinM: opts.skinM, livM: opts.livM, many: 0, sub: 0 }); /* (no subdivision: seen from metres off at the least, a parked plane's merged skins grew ten-fold under it; their many-layer triangles stay fallback) */
  const ps = L.ds.slice(), Is = L.Is.slice(); let fall = null, bytes = L.bytes;
  if (L.fallFull.length) {
    const I = makeInstance(ctx, m, own, opts.mode || 'b'), lay = layout(g, ranges, { partK: I.partK, liv: I.f.livery, only: [L.fallFull, L.fallLod], compact: true }), [[, nF], [, nL]] = lay.at, mesh = meshOf(ctx, lay, opts.aabb && { aabb: opts.aabb });
    const d = ctx.drawable({ mesh, mi: I.mi, culling: false, ...(opts.dr || {}), offset: 0, count: nF });
    if (I.blend) ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    fall = { I, mesh }; ps.push({ d, I, full: [0, nF], lod: nL ? [nF, nL] : null, n: nF, k: 4 }); Is.push(I);
    bytes += lay.bytes;
  }
  return { L, kind, ps, Is, fall, bytes, lod: !!lod, tris: nI / 3, lodTris: (lod ? lod.length : nI) / 3 };
}
/* a leanOther record's levels by piece: each range a piece (boxes[k]: its world box), the full lists drawn within near m
   of it and the chase-view ones beyond (SG_PARTS_WITHIN / BEYOND: a second drawable per slot); without a second level,
   cull pieces only. The new drawables join R.ps (lod: true) */
export function levelPieces(ctx, R, boxes, near) {
  const g = ctx.gfx, L = R.L, runs = L.runs;
  const partsOf = (base, counts) => { const out = []; let o = base; counts.forEach((c, k) => { if (c) out.push({ offset: o, count: c * 3, box: boxes[k] }); o += c * 3; }); return out; };
  for (const p of R.ps.slice()) {
    const fallP = p.k === 4, full = partsOf(p.full[0], fallP ? runs.full[4] : runs.full[p.k]);
    if (!R.lod || !p.lod) { if (full.length) g.drawParts(p.d, full, 0, { cull: true }); continue; }
    if (full.length) g.drawParts(p.d, full, near, { cull: true, level: 'within' });
    if (!p.full[1]) p.n = 0;
    if (!p.lod[1]) continue; /* (no chase-view triangles in this slot: none drawn beyond near; a drawable of 0 indices would draw the whole mesh) */
    const lod = partsOf(p.lod[0], fallP ? runs.lod[4] : runs.lod[p.k]), mesh = fallP ? R.fall.mesh : L.mesh;
    const d = ctx.drawable({ mesh, mi: p.I.mi, culling: false, offset: p.lod[0], count: p.lod[1] });
    if (p.I.blend || p.I.kind === 'lean_glass' || p.I.kind === 'lean_decal' || p.I.kind === 'lean_unlit') g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    if (lod.length) g.drawParts(d, lod, near, { cull: true, level: 'beyond' });
    R.ps.push({ d, I: p.I, full: p.lod, lod: null, n: p.lod[1], k: p.k, level: true });
  }
}
/* a leanOther record's level chosen by its layer (a moving vehicle: the boats, the traffic): the chase-view lists or the full */
export function setLod(ctx, R, want) {
  if (!R.lod || R.want === want) return; R.want = want;
  for (const p of R.ps) { const r = want && p.lod ? p.lod : p.full; p.n = r[1]; if (r[1]) ctx.gfx.drawRange(p.d, r[0], r[1]); }
}
/* the drawables of a leanOther record and whether each may show (a slot with no triangles never does) */
export const leanShown = (R, v) => R.ps.map((p) => v && p.n > 0);
