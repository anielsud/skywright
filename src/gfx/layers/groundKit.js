// Shared by the layers whose textures and parameters the page still sends: what they hand the core besides vertex
// arrays. One kit per World (kitFor; the scene's off a flight), shared by the layers of every flight on it (#642 keep
// meshes: the World's layers outlive a flight, layers.js life 'world'; a kit per flight uploaded the World's maps again
// at each restart, ~100 MB of satellite imagery at New York). It lives while a layer holds it.
//   textures   the build side's maps (the bakes' RGBA arrays, the satellite imagery's bitmaps, the city's cover map) are
//              three Texture objects that game code fills and marks (needsUpdate): their data, never three's GPU copy.
//              tex(t) gives the core texture for one, uploaded once and again whenever its version moves (the terrain
//              shadow re-traced, the imagery repainted), with three's sampler settings (samplerOf(t)). The ground layers,
//              drawn in C++ (kern/land.h), take theirs from here too (src/landK.js feed)
//   params     set(mi, list): the material parameters from the game's uniform values, sent only when they change
//              (per-frame records are absolute state; an unchanged value is not sent again)
import * as THREE from 'three';
import { SAMPLER } from '../gfx.js';
import { LOW_ANISO } from '../../aniso.js';
import { storedTexture } from '../stored.js';

const KITS = new WeakMap();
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
    /* (the anisotropy cap: Low's aniso.js LOW_ANISO; else the GPU's) */
    this.aniso = Math.min(world?.qName === 'low' ? LOW_ANISO : 16, gfx.caps?.maxAnisotropy || 16);
    this.gfx = gfx; this.w = world; this.texs = new Map(); /* three texture -> { id, version, w, h } */ this.users = 0; this.dead = false;
    this.sent = new Map(); /* mi -> Map(sampler / state name -> key of what was last sent) */
    this.vals = new Map(); /* mi -> Map(param -> the floats last sent: compared value by value, no string made) */
    this.uploads = { n: 0, bytes: 0 }; /* (mesh and texture uploads, for the flight's figures: tools read and reset it) */
  }
  acquire() { this.users++; return this; }
  /* a material instance destroyed by its layer: what was sent to it forgotten (its id is reused: the next instance under it gets every value; src/gfx/layers/signs.js) */
  forget(mi) { this.sent.delete(mi); this.vals.delete(mi); }
  // the last layer of the flight gone: its textures destroyed after the layers' material instances (users first,
  // INTERFACE.md section 3; Layers.release destroys an instance after the layer's dispose, so the destroys wait a task)
  release() {
    if (--this.users > 0) return; this.dead = true;
    const ids = [...this.texs.values()].map((r) => r.id);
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
    if (img.stored) { /* (blocks, every level of them: photos.js) */
      if (r) { const old = r.id; Promise.resolve().then(() => this.gfx.destroyTexture(old)); }
      this.texs.set(t, (r = { id: storedTexture(this.gfx, img), w, h, fmt: img.format, version: t.version, levels: img.levels.length })); this.note(img.bytes); return r.id;
    }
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
}

// rows reversed (three's flipY for a data texture)
function flipRows(data, w, h, fmt) {
  const bpp = { r8: 1, r16f: 2, rgba8: 4, srgba8: 4 }[fmt] / (data.BYTES_PER_ELEMENT || 1), row = w * bpp, out = new data.constructor(data.length);
  for (let y = 0; y < h; y++) out.set(data.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return out;
}
function flipped(img) { const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.translate(0, img.height); x.scale(1, -1); x.drawImage(img, 0, 0); return c; }
