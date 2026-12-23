// Shared by the ground layers' draw sides (#642 P1: terrain.js, tiles.js, ...): what they hand the core besides vertex
// arrays. One kit per World (kitFor; the scene's off a flight), shared by the layers of every flight on it (#642 keep
// meshes: the World's layers outlive a flight, layers.js life 'world'; a kit per flight uploaded the World's maps again
// at each restart, ~100 MB of satellite imagery at New York). It lives while a layer holds it.
//   textures   the build side's maps (the bakes' RGBA arrays, the satellite imagery's bitmaps, the city's cover map) are
//              three Texture objects that game code fills and marks (needsUpdate): their data, never three's GPU copy.
//              tex(t) gives the core texture for one, uploaded once and again whenever its version moves (the terrain
//              shadow re-traced, the imagery repainted), with three's sampler settings (sampler(t))
//   tables     gTables (tubeA / tubeB from shaders.js TUBES, rockBand from the World's detail uniforms) and layBits (the
//              layout's window of drawn chunks, Layout.U), the data textures the terrain and street materials read:
//              written when their contents change, shared by every material instance
//   params     set(mi, list): the material parameters from the game's uniform values, sent only when they change
//              (per-frame records are absolute state; an unchanged value is not sent again)
// The uniform values are read from the same objects Classic's programs take theirs from (a material's userData.U,
// shaders.js TUBES, Layout.U), so both modes see the same values each frame. gfx/test/materials/bind.js is the same
// mapping for S1's test page.
import * as THREE from 'three';
import { SAMPLER } from '../gfx.js';
import { TUBES } from '../../shaders.js';
import { LOW_ANISO } from '../../aniso.js';
import { wbK } from './skyTone.js';

const KITS = new WeakMap(), NONE = {};
/* the samplers a layer asked a texture for that nobody has: a field gone from the build side (null: one still loading). Every
   drawable waiting for it is never drawn, without an error: the browser jobs fail on any (tools/test/jobs/harness.js coreChecks) */
export const MISSING = new Set();
export function kitFor(ctx) {
  const key = ctx.flight?.world || ctx.flight || ctx.scene, g = ctx.gfx.raw || ctx.gfx; let k = KITS.get(key);
  if (!k || k.gfx !== g || k.dead) { k = new Kit(g, ctx.flight?.world); KITS.set(key, k); }
  return k;
}

const MIN = { [THREE.NearestFilter]: 'nearest', [THREE.LinearFilter]: 'linear', [THREE.NearestMipmapNearestFilter]: 'nearestMipNearest', [THREE.LinearMipmapNearestFilter]: 'linearMipNearest',
  [THREE.NearestMipmapLinearFilter]: 'nearestMipLinear', [THREE.LinearMipmapLinearFilter]: 'linearMipLinear' };
const WRAP = { [THREE.ClampToEdgeWrapping]: 'clamp', [THREE.RepeatWrapping]: 'repeat', [THREE.MirroredRepeatWrapping]: 'mirror' };
const mipped = (t) => t.generateMipmaps !== false && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter;
// three's sampler of a texture as the core's sampler bits
export const samplerOf = (t, cap = 16) => SAMPLER.make({ min: mipped(t) ? MIN[t.minFilter] : (MIN[t.minFilter] === 'nearest' ? 'nearest' : 'linear'), mag: t.magFilter === THREE.NearestFilter ? 'nearest' : 'linear',
  wrapS: WRAP[t.wrapS] || 'clamp', wrapT: WRAP[t.wrapT] || 'clamp', anisotropy: Math.min(cap, t.anisotropy || 1) });
// a value of a three uniform as the floats of a parameter of n floats
export function vals(v, n) {
  if (typeof v === 'number' || typeof v === 'boolean') return n === 1 ? [+v] : [+v, 0, 0, 0].slice(0, n);
  if (v?.isColor) return [v.r, v.g, v.b, 0].slice(0, n);
  if (v?.isVector2) return [v.x, v.y, 0, 0].slice(0, n);
  if (v?.isVector3) return [v.x, v.y, v.z, 0].slice(0, n);
  if (v?.isVector4) return [v.x, v.y, v.z, v.w].slice(0, n);
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v).slice(0, n);
  return new Array(n).fill(0);
}
const TYPE = { 1: 'float', 2: 'float2', 3: 'float3', 4: 'float4' };

class Kit {
  constructor(gfx, world) {
    /* (the anisotropy cap: Low's aniso.js LOW_ANISO, as main.js caps three's (setAnisoCap); else the GPU's) */
    this.aniso = Math.min(world?.qName === 'low' ? LOW_ANISO : 16, gfx.caps?.maxAnisotropy || 16);
    this.gfx = gfx; this.w = world; this.texs = new Map(); /* three texture -> { id, version, w, h } */ this.users = 0; this.dead = false;
    this.sent = new Map(); /* mi -> Map(sampler / state name -> key of what was last sent) */
    this.vals = new Map(); /* mi -> Map(param -> the floats last sent: compared value by value, no string made) */
    this.uploads = { n: 0, bytes: 0 }; /* (mesh and texture uploads, for the flight's figures: tools read and reset it) */
    this.gT = new Map(); /* (rock bands -> { id, d, up, at }: one table per source of rock bands; the street materials have none) */
    this.lB = null; this.lBd = new Float32Array(8 * 4); this.lBkey = '';
  }
  acquire() { this.users++; return this; }
  /* a material instance destroyed by its layer: what was sent to it forgotten (its id is reused: the next instance under it gets every value; src/gfx/layers/signs.js) */
  forget(mi) { this.sent.delete(mi); this.vals.delete(mi); }
  // the last layer of the flight gone: its textures destroyed after the layers' material instances (users first,
  // INTERFACE.md section 3; Layers.release destroys an instance after the layer's dispose, so the destroys wait a task)
  release() {
    if (--this.users > 0) return; this.dead = true;
    const ids = [...this.texs.values()].map((r) => r.id).concat([...this.gT.values()].map((t) => t.id), [this.lB].filter(Boolean));
    this.texs.clear(); this.sent.clear(); this.vals.clear();
    Promise.resolve().then(() => { for (const id of ids) try { this.gfx.destroyTexture(id); } catch { /* (the core already gone) */ } });
  }
  note(bytes) { this.uploads.n++; this.uploads.bytes += bytes; }

  // ---- textures ----
  // the core texture of a three texture, uploaded now if it is new or its version moved (null: no image yet)
  tex(t) {
    if (!t) return null; let r = this.texs.get(t); const img = t.image;
    if (!img || (img.data === undefined && !(img.width > 0))) return r?.id ?? null; /* (an image still loading) */
    const w = img.width, h = img.height;
    if (r && r.version === t.version) return r.id;
    const g = this.gfx, data = img.data, levels = mipped(t) ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
    let fmt = 'rgba8';
    if (data !== undefined) {
      if (t.format === THREE.RedFormat && t.type === THREE.UnsignedByteType) fmt = 'r8';
      else if (t.format === THREE.RedFormat && t.type === THREE.HalfFloatType) fmt = 'r16f';
      else if (t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType) fmt = t.colorSpace === THREE.SRGBColorSpace ? 'srgba8' : 'rgba8';
      else throw new Error(`groundKit: texture format ${t.format}/${t.type} not mapped`);
    } else fmt = t.colorSpace === THREE.SRGBColorSpace ? 'srgba8' : 'rgba8';
    if (!r || r.w !== w || r.h !== h || r.fmt !== fmt) {
      if (r) { const old = r.id; Promise.resolve().then(() => g.destroyTexture(old)); } /* (a size change: a new texture; the old one once nothing binds it) */
      r = { id: g.createTexture({ width: w, height: h, format: fmt, levels, webUpload: data === undefined }), w, h, fmt, version: -1, levels };
      this.texs.set(t, r);
    }
    if (data !== undefined) { g.textureData(r.id, t.flipY && h > 1 ? flipRows(data, w, h, fmt) : data, { width: w, height: h }); this.note(data.byteLength); }
    else {
      g.flush(); /* (the texture exists in the core before its GL name is asked for: the upload goes straight into it) */
      g.uploadImage(r.id, t.flipY ? flipped(img) : img); this.note(w * h * 4);
    }
    if (r.levels > 1) g.generateMipmaps(r.id);
    r.version = t.version; return r.id;
  }
  // bind a three texture to a sampler of a material instance (again only if the core texture changed)
  bind(mi, name, t) {
    if (t?.coreId) { /* (a core texture a draw side made itself from the build side's arrays: World.dataTex's sampler) */
      const m = this.sentOf(mi), key = 't' + t.coreId; if (m.get(name) === key) return true;
      this.gfx.setTexture(mi, name, t.coreId, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: Math.min(8, this.aniso) })); m.set(name, key); return true;
    }
    if (t === undefined) MISSING.add(name); /* (never comes: the drawable stays undrawn for good) */
    const id = this.tex(t); if (!id) return false;
    const key = 't' + id, m = this.sentOf(mi); if (m.get(name) === key) return true;
    this.gfx.setTexture(mi, name, id, samplerOf(t, this.aniso)); m.set(name, key); return true;
  }
  sentOf(mi) { let m = this.sent.get(mi); if (!m) this.sent.set(mi, (m = new Map())); return m; }
  forget(mi) { this.sent.delete(mi); this.vals.delete(mi); }
  /* (the data tables are the same for every instance in a frame: worked out once per task (the frame's layer updates
     run in one), not once per tile and material instance with a string of all their values as before (#642 sweep: most
     of the tiles' and the layout's update time)) */
  fresh() { if (this.tick) return; this.tick = true; this.frame = (this.frame || 0) + 1; queueMicrotask(() => { this.tick = false; this.lBdone = false; }); }

  // ---- parameters ----
  // list: [[name, floats]] (1-4 floats: float .. float4); sent where they differ from what this instance has
  set(mi, list) {
    let m = this.vals.get(mi); if (!m) this.vals.set(mi, (m = new Map()));
    const g = this.gfx;
    for (const [name, v] of list) {
      const o = m.get(name); let same = !!o && o.length === v.length; if (same) for (let i = 0; i < v.length; i++) if (o[i] !== v[i] && (o[i] === o[i] || v[i] === v[i])) { same = false; break; } /* (NaN as itself: the string key did so) */
      if (same) continue; g.setParam(mi, name, TYPE[v.length], v); m.set(name, v.slice());
    }
  }

  // ---- data tables ----
  // gTables (24 x 3 RGBA32F): row 0 tubeA[0..23], row 1 tubeB[0..23], row 2 rockBand[0..9] (terrain_low.mat)
  gTables(U) {
    /* (one table per source of rock bands: the terrain's and the layout ground's share the place's; the street materials,
       which read no rock bands, have none. One shared table written from both flipped between them several times a
       frame, 1.2 KB each, the last writer's left for every instance: #642 sweep) */
    const rb = U?.rockBand?.value ?? NONE; this.fresh();
    let T = this.gT.get(rb); if (!T) this.gT.set(rb, (T = { id: this.gfx.createTexture({ width: 24, height: 3, format: 'rgba32f' }), d: new Float32Array(24 * 3 * 4), up: false, at: -1 }));
    if (T.at === this.frame) return T.id; /* (this frame's) */
    const d = T.d, rbv = rb === NONE ? null : rb; let ch = !T.up;
    const put = (row, arr) => { for (let i = 0; i < 24; i++) { const v = arr?.[i], o = (row * 24 + i) * 4, x = v ? v.x : 0, y = v ? v.y : 0, z = v ? v.z : 0, w = v ? v.w : 0;
      if (d[o] !== x || d[o + 1] !== y || d[o + 2] !== z || d[o + 3] !== w) { d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = w; ch = true; } } };
    put(0, TUBES.tubeA.value); put(1, TUBES.tubeB.value); put(2, rbv);
    if (ch) { this.gfx.textureData(T.id, d, { width: 24, height: 3 }); T.up = true; }
    T.at = this.frame; return T.id;
  }
  // layBits (8 x 1 RGBA32F): the layout window's 16 words as 16-bit halves (layout_cut.glsl); no layout: all clear
  layBits() {
    if (!this.lB) { this.lB = this.gfx.createTexture({ width: 8, height: 1, format: 'rgba32f' }); this.lBup = false; this.lBdone = false; }
    this.fresh(); if (this.lBdone) return this.lB; /* (this frame's) */
    const B = this.w?.layout?.U?.layBits?.value, d = this.lBd; let ch = !this.lBup;
    for (let w = 0; w < 16; w++) { const x = B ? B[w] >>> 0 : 0, lo = x & 0xffff, hi = x >>> 16; if (d[2 * w] !== lo || d[2 * w + 1] !== hi) { d[2 * w] = lo; d[2 * w + 1] = hi; ch = true; } }
    if (ch) { this.gfx.textureData(this.lB, d, { width: 8, height: 1 }); this.lBup = true; }
    this.lBdone = true; return this.lB;
  }
  // the tables bound to an instance that reads them
  bindTables(mi, U) {
    const m = this.sentOf(mi), g = this.gfx, near = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
    const gt = this.gTables(U), lb = this.layBits();
    if (m.get('gTables') !== 't' + gt) { g.setTexture(mi, 'gTables', gt, near); m.set('gTables', 't' + gt); }
    if (m.get('layBits') !== 't' + lb) { g.setTexture(mi, 'layBits', lb, near); m.set('layBits', 't' + lb); }
  }
  layWin() { const v = this.w?.layout?.U?.layWin?.value; return v ? [v.x, v.y, v.z, v.w] : [0, 0, 1, 0]; }
}

// rows reversed (three's flipY for a data texture)
function flipRows(data, w, h, fmt) {
  const bpp = { r8: 1, r16f: 2, rgba8: 4, srgba8: 4 }[fmt] / (data.BYTES_PER_ELEMENT || 1), row = w * bpp, out = new data.constructor(data.length);
  for (let y = 0; y < h; y++) out.set(data.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return out;
}
function flipped(img) { const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.translate(0, img.height); x.scale(1, -1); x.drawImage(img, 0, 0); return c; }

// ---- the lean ground programs (#642 ground adopt; gfx/materials/CONVENTIONS.md "Cheap ground programs") ----
// A ground drawable is drawn with the cheapest output that has every feature its tile, piece or place needs, picked from
// state the layers already have, again whenever it changes (Watch: the tubes follow the camera, the terrain shadow turns on
// where a hill shades something, the night): the features (NEED bits) a terrain drawable needs, the
// outputs of a family cheapest first with what each has (LADDER), the pick (groundPick). The street and road outputs
// are picked by layout.js (fade step, lamps). Which features a box needs is worked out in kern/land.h.
export const NEED = { T: 1, R: 2, S: 4, E: 8, C: 16 }; /* tunnel mouths, rock bands, terrain shadow, far-imagery edge, city paving */
const NT = NEED.T, NE = NEED.E, NC = NEED.C, NS = NEED.S, ALL = 31;
const LADDER = {
  terrain_low: [['terrain_low_lean_nc', 0], ['terrain_low_lean', NC], ['terrain_low_lean_m', NC | NE | NT], ['terrain_low_lean_s', NC | NE | NT | NS], ['terrain_low_lean_f', ALL]],
  terrain_low_rot: [['terrain_low_rot_lean', NC], ['terrain_low_rot_lean_m', NC | NE | NT], ['terrain_low_rot_lean_s', NC | NE | NT | NS], ['terrain_low_rot_lean_f', ALL]],
  /* (#642 ultra ground: the layout ground in a city with its lots' paving, quality.js GROUNDS; no `_f`: a place with rock bands takes terrain_low_rot's) */
  terrain_low_rot_pave: [['terrain_low_rot_pave', NC], ['terrain_low_rot_pave_m', NC | NE | NT], ['terrain_low_rot_pave_s', NC | NE | NT | NS]],
  terrain_low_detail: [['terrain_low_detail_lean', NC], ['terrain_low_detail_lean_m', NC | NE | NT], ['terrain_low_detail_lean_s', NC | NE | NT | NS], ['terrain_low_detail_lean_f', ALL]],
  terrain_low_layout: [['terrain_low_layout_lean_nc', 0], ['terrain_low_layout_lean', NC], ['terrain_low_layout_lean_m', NC | NE | NT], ['terrain_low_layout_lean_s', NC | NE | NT | NS], ['terrain_low_layout_lean_f', ALL]],
};
// every output a family's drawables can be drawn with (each layer's OUTPUTS lists them: warm-drawn at the loading screen)
export const groundOutputs = (fam) => LADDER[fam].map(([o]) => o);
export function groundPick(fam, need) { const L = LADDER[fam]; for (const [o, has] of L) if ((need & ~has) === 0) return o; return L[L.length - 1][0]; }
// a three geometry's box [x0, y0, z0, x1, y1, z1]
export function boxOfGeo(g) { if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox; return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; }

// ---- the terrain material family (gfx/materials/terrain_low.mat) ----
const GROUND_U = [['satSun', 3], ['satCliff', 4], ['satWB', 4], ['satHiR', 4], ['rockK', 4], ['rockSun', 4], ['rockRim', 4], ['rockCliff', 4], ['rockOpt', 4], ['rockShd', 4], ['rockLit', 4], ['rockVeg', 4], ['rockFace', 4]];
const v = (U, k, n) => vals(U[k]?.value, n);
// the ground_real parameters (params/ground_real.params) from a material's uniforms
const wb = (a) => (a[0] *= wbK[0], a[1] *= wbK[1], a[2] *= wbK[2], a); /* (#642 ultra ground: the white balance of the light as drawn, skyTone.js; 1 at Low) */
export const groundParams = (U) => [...GROUND_U.map(([k, n]) => [k, k === 'satWB' ? wb(v(U, k, n)) : v(U, k, n)]), ['sat', [U.satGain?.value ?? 1, U.satDeshade?.value ?? 0, U.satDetail?.value ?? 0, 0]]];
// every parameter and sampler of terrain_low for a three terrain material (shaders.js terrainMaterial: its userData.U;
// its emissive), the shared TUBES and the layout window. Samplers: ok false if an image is not in yet (draw nothing).
export function terrainParams(kit, mi, mat) {
  const U = mat.userData.U;
  kit.set(mi, [
    ['emissive', vals(mat.emissive || new THREE.Color(0, 0, 0), 3)],
    ['tTile', [...vals(U.tOrig.value, 2), U.tSpan.value, U.shadowOn.value]],
    ['sTile', [...vals(U.sOrig.value, 2), U.sSpan.value, TUBES.tubeN.value]],
    ['skipRect', vals(U.skipRect.value, 4)], ['tubeBox', vals(TUBES.tubeBox.value, 4)], ['tubeY', vals(TUBES.tubeY.value, 2)],
    ['satFarR', v(U, 'satFarR', 4)], ['coverR', vals(U.coverR.value, 3)], ['layWin', kit.layWin()],
    ...groundParams(U),
  ]);
  kit.bindTables(mi, U);
  let ok = true;
  for (const [s, k] of [['albedoTex', 'albedoTex'], ['normTex', 'normTex'], ['shadowTex', 'shadowTex'], ['satFar', 'satFar'], ['coverTex', 'coverTex'], ['satHi', 'satHi']]) ok = kit.bind(mi, s, U[k]?.value) && ok;
  return ok;
}

// ---- what the ground's parameters are read from, watched (#642) ----
// Every value the parameters above and the street layers' come from is one of these uniforms, or a colour or number of the
// material: each once for a layer, however many tiles and chunks read it. dirty(): any of them other than when last asked, in
// one pass over plain numbers; only then are the parameters worked out and compared again, and the programs picked again.
const READ = [...GROUND_U.map(([k]) => k), 'satGain', 'satDeshade', 'satDetail', 'tOrig', 'tSpan', 'sOrig', 'sSpan', 'shadowOn', 'skipRect', 'satFarR', 'coverR', 'albedoTex', 'normTex', 'shadowTex', 'satFar', 'coverTex', 'satHi',
  'rRegion', 'rWear', 'rLay', 'rLW', 'rYellow', 'rLit', 'rCity', 'rLamp', 'rDash', 'rTint', 'uGF', 'uYellow', 'pSize', 'pVary', 'pJoint', 'pTint', 'gTint', 'pD', 'gD', 'sD', 'rD', 'tDet'];
export class Watch {
  constructor(kit) { this.L = []; this.seen = new Set(); this.hold(TUBES.tubeN, TUBES.tubeBox, TUBES.tubeY, { value: wbK }, kit.w?.layout?.U?.layWin); }
  hold(...H) { for (const h of H) if (h && !this.seen.has(h)) { this.seen.add(h); const r = { h, v: undefined, k: -1, a: 0, b: 0, c: 0, d: 0 }; moved(r); this.L.push(r); } return this; } /* (as it is now: whoever asks for it has sent it) */
  // a material, by its uniforms U (own: and its colours and finish)
  of(mat, U = mat?.userData?.U, own = true) {
    if (!mat || this.seen.has(U || mat)) return this; this.seen.add(U || mat); if (U) for (const k of READ) this.hold(U[k]);
    if (own) for (const k of ['emissive', 'color']) if (mat[k]) this.hold({ value: mat[k] }); if (own) for (const k of ['emissiveIntensity', 'roughness', 'metalness']) if (mat[k] !== undefined) this.hold({ get value() { return mat[k]; } }); return this;
  }
  dirty() { let ch = false; for (const r of this.L) if (moved(r)) ch = true; return ch; }
}
function moved(r) {
  const v = r.h.value; let k = 0, a = 0, b = 0, c = 0, d = 0;
  if (typeof v === 'number' || typeof v === 'boolean') a = +v;
  else if (v) { if (v.isTexture) { k = v.version + 1; if (r.v !== v) { r.v = v; r.k = -1; } } else if (v.isColor) { a = v.r; b = v.g; c = v.b; } else if (v.x !== undefined) { a = v.x; b = v.y; c = v.z ?? 0; d = v.w ?? 0; } else { a = v[0]; b = v[1] ?? 0; c = v[2] ?? 0; d = v[3] ?? 0; } }
  else k = -2;
  if (k === r.k && a === r.a && b === r.b && c === r.c && d === r.d) return false;
  r.k = k; r.a = a; r.b = b; r.c = c; r.d = d; return true;
}
