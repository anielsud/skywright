/* Thin ES-module wrapper over the Skywright render core (vendor/gfx/skygfx.wasm; interface: gfx/INTERFACE.md,
   gfx/core/skygfx.h). Every call appends a record to one packet; frame() sends that packet with sg_frame,
   flush() sends it with sg_submit. The only JS state is handle bookkeeping (id allocation per type and each
   material's parameter-name -> param-id map). Browser-safe: no process.env, no bundler. */

const MAGIC = 0x31504753, VERSION = 1;
export const OP = {
  MESH_CREATE: 0x0101, MESH_DATA: 0x0102, MESH_DESTROY: 0x0103,
  TEXTURE_CREATE: 0x0110, TEXTURE_DATA: 0x0111, TEXTURE_DESTROY: 0x0112, TEXTURE_MIPMAPS: 0x0113,
  MATERIAL_CREATE: 0x0120, MATERIAL_PARAM: 0x0121, MATERIAL_COMPILE: 0x0122, MATERIAL_DESTROY: 0x0123,
  MI_CREATE: 0x0130, MI_PARAM: 0x0131, MI_TEXTURE: 0x0132, MI_STATE: 0x0133, MI_DESTROY: 0x0134,
  DRAWABLE_CREATE: 0x0140, DRAWABLE_DESTROY: 0x0141, DRAWABLE_SET_MI: 0x0142,
  INSTANCES_CREATE: 0x0150, INSTANCES_DATA: 0x0151, INSTANCES_COUNT: 0x0152, INSTANCES_DESTROY: 0x0153, INSTANCES_BOUNDS: 0x0154,
  SKIN_CREATE: 0x0160, SKIN_BONES: 0x0161, SKIN_DESTROY: 0x0162, SKIN_ATTACH: 0x0163, /* C2g */
  CAMERA: 0x0201, CLEAR: 0x0202, VIEW_LAYERS: 0x0203, VIEWPORT: 0x0204,
  XFORM_LIST: 0x0210, XFORM_RANGE: 0x0211, VISIBILITY: 0x0212, DRAW_RANGE: 0x0213, DRAW_ORDER: 0x0214, DRAW_LAYERS: 0x0215,
  GLOBALS: 0x0220, STATS_CONFIG: 0x0230,
};
export const SLOT = { position: 0, tangents: 1, color: 2, uv0: 3, uv1: 4, boneIndices: 5, boneWeights: 6,
  custom0: 8, custom1: 9, custom2: 10, custom3: 11, custom4: 12, custom5: 13, custom6: 14, custom7: 15 };
const KIND = { f32: 0, f16: 1, i8: 2, u8: 3, i16: 4, u16: 5, i32: 6, u32: 7 };
/* 'f32x3' -> kind << 2 | (n - 1) */
const attribType = (s) => { const m = /^(f32|f16|i8|u8|i16|u16|i32|u32)x([1-4])$/.exec(s); if (!m) throw new Error(`gfx: attribute type ${s}`); return (KIND[m[1]] << 2) | (m[2] - 1); };
const PRIM = { points: 0, lines: 1, lineStrip: 3, triangles: 4, triangleStrip: 5 };
export const PARAM = { float: 1, float2: 2, float3: 3, float4: 4, int: 5, int2: 6, int3: 7, int4: 8,
  uint: 9, uint2: 10, uint3: 11, uint4: 12, bool: 13, mat3: 14, mat4: 15 };
const PARAM_WORDS = [0, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4, 1, 9, 16];
const TEXFMT = { rgba8: 1, srgba8: 2 };
export const SAMPLER = { /* min (bits 0-2), mag (3), wrap s (4-5), t (6-7), r (8-9), anisotropy log2 (10-12) */
  make({ min = 'linear', mag = 'linear', wrapS = 'clamp', wrapT = 'clamp', wrapR = 'clamp', anisotropy = 1 } = {}) {
    const MIN = { nearest: 0, linear: 1, nearestMipNearest: 2, linearMipNearest: 3, nearestMipLinear: 4, linearMipLinear: 5 }, W = { clamp: 0, repeat: 1, mirror: 2 };
    return MIN[min] | ((mag === 'linear' ? 1 : 0) << 3) | (W[wrapS] << 4) | (W[wrapT] << 6) | (W[wrapR] << 8) | (Math.min(7, Math.log2(anisotropy) | 0) << 10);
  },
};
/* MI_STATE (C2d): cull / depthFunc names; the mask is built from the fields given */
const CULL = { none: 0, back: 1, front: 2, both: 3 };
const DEPTH_FUNC = { lequal: 0, less: 1, gequal: 2, greater: 3, equal: 4, notequal: 5, always: 6, never: 7 };
const TRANSPARENCY = { default: 0, twoPassesTwoSides: 1, twoPassesOneSide: 2 };
/* C2h: Material::compile variant bits (Filament's UserVariantFilterBit); 0 = all */
export const VARIANT = { directionalLighting: 0x01, dynamicLighting: 0x02, shadowReceiver: 0x04, skinning: 0x08, fog: 0x10, vsm: 0x20, ssr: 0x40, stereo: 0x80, motionVectors: 0x100 };
export const EV = { ERROR: 0x0901, READBACK: 0x0902, COMPILED: 0x0903, FRAME_DONE: 0x0904, CONTEXT: 0x0905 };
const ERR = { '-1': 'PACKET', '-2': 'RECORD', '-3': 'UNKNOWN_OP', '-4': 'UNSUPPORTED', '-5': 'ID', '-6': 'LIVE', '-7': 'DEAD', '-8': 'IN_USE', '-9': 'VALUE', '-10': 'FILAMENT', '-11': 'STATE' };

/* ---------------- packet writer (portable bytes: what would cross a native bridge) ---------------- */
export class Packet {
  constructor(bytes = 1 << 16) { this.buf = new ArrayBuffer(bytes); this.dv = new DataView(this.buf); this.u8 = new Uint8Array(this.buf); this.reset(); }
  reset() { this.at = 16; this.records = 0; this.rec = -1; return this; }
  get empty() { return this.records === 0; }
  ensure(n) {
    if (this.at + n <= this.buf.byteLength) return;
    let cap = this.buf.byteLength * 2; while (cap < this.at + n) cap *= 2;
    const nb = new ArrayBuffer(cap); new Uint8Array(nb).set(this.u8.subarray(0, this.at));
    this.buf = nb; this.dv = new DataView(nb); this.u8 = new Uint8Array(nb);
  }
  begin(op, flags = 0, payloadHint = 64) { if (this.rec >= 0) throw new Error('gfx: record begun inside another'); this.ensure(8 + payloadHint); this.dv.setUint16(this.at, op, true); this.dv.setUint16(this.at + 2, flags, true); this.rec = this.at; this.at += 8; return this; }
  end() { const size = this.at - this.rec - 8; this.dv.setUint32(this.rec + 4, size, true); this.records++; this.rec = -1; return this; }
  u8v(v) { this.ensure(1); this.dv.setUint8(this.at, v); this.at += 1; return this; }
  u16(v) { this.ensure(2); this.dv.setUint16(this.at, v, true); this.at += 2; return this; }
  u32(v) { this.ensure(4); this.dv.setUint32(this.at, v >>> 0, true); this.at += 4; return this; }
  i32(v) { this.ensure(4); this.dv.setInt32(this.at, v, true); this.at += 4; return this; }
  f32(v) { this.ensure(4); this.dv.setFloat32(this.at, v, true); this.at += 4; return this; }
  f64(v) { this.ensure(8); this.dv.setFloat64(this.at, v, true); this.at += 8; return this; }
  f32s(a, n = a.length) { this.ensure(4 * n); for (let i = 0; i < n; i++) this.dv.setFloat32(this.at + 4 * i, a[i], true); this.at += 4 * n; return this; }
  f64s(a, n = a.length) { this.ensure(8 * n); for (let i = 0; i < n; i++) this.dv.setFloat64(this.at + 8 * i, a[i], true); this.at += 8 * n; return this; }
  /* raw bytes (any typed array / ArrayBuffer view), padded to 4; little-endian hosts only, as is the wasm heap */
  bytes(view) { const b = view instanceof Uint8Array ? view : new Uint8Array(view.buffer, view.byteOffset, view.byteLength); const n = b.byteLength, p = (n + 3) & ~3; this.ensure(p); this.u8.set(b, this.at); this.u8.fill(0, this.at + n, this.at + p); this.at += p; return this; }
  /* f32 matrices straight from a Float32Array (fast path for transforms) */
  f32block(fa, offset, count) { this.ensure(4 * count); new Float32Array(this.buf, this.at, count).set(fa.subarray(offset, offset + count)); this.at += 4 * count; return this; }
  finish() { this.dv.setUint32(0, MAGIC, true); this.dv.setUint16(4, VERSION, true); this.dv.setUint16(6, 0, true); this.dv.setUint32(8, this.at, true); this.dv.setUint32(12, this.records, true); return this.u8.subarray(0, this.at); }
}

/* ---------------- handle bookkeeping ---------------- */
class Ids {
  constructor() { this.next = 1; this.free = []; this.freed = new Set(); }
  alloc() { if (!this.free.length) return this.next++; const id = this.free.pop(); this.freed.delete(id); return id; }
  release(id) { if (id > 0 && id < this.next && !this.freed.has(id)) { this.free.push(id); this.freed.add(id); } }
  /* a destroy the core refused: the id is still live there, so it must not be handed out again */
  reclaim(id) { if (this.freed.delete(id)) this.free.splice(this.free.lastIndexOf(id), 1); }
}

/* onEvent(e): every non-error event ({ type: 'compiled' | 'frameDone' | 'context', ... }); the last 1000 are in gfx.events */
export async function createGfx(canvas, { antialias = true, alpha = false, preserveDrawingBuffer = false, moduleUrl = new URL('../../vendor/gfx/skygfx.js', import.meta.url).href, onError = null, onEvent = null } = {}) {
  const factory = (await import(moduleUrl)).default;
  const M = await factory({ locateFile: (f) => new URL(f, moduleUrl).href });
  if (!canvas.id) canvas.id = 'skygfx-' + Math.random().toString(36).slice(2, 10);
  const sel = '#' + canvas.id, selPtr = M._malloc(M.lengthBytesUTF8(sel) + 1); M.stringToUTF8(sel, selPtr, M.lengthBytesUTF8(sel) + 1);
  const rc = M._sg_web_create(selPtr, canvas.width, canvas.height, (antialias ? 1 : 0) | (alpha ? 2 : 0) | (preserveDrawingBuffer ? 4 : 0));
  M._free(selPtr);
  if (rc !== 0) throw new Error(`gfx: sg_web_create ${ERR[rc] || rc}: ${M.UTF8ToString(M._sg_last_error())}`);

  let stage = 0, stageCap = 0;
  const statsPtr = M._malloc(512), evCap = 1 << 16, evPtr = M._malloc(evCap);
  const ids = { mesh: new Ids(), texture: new Ids(), material: new Ids(), mi: new Ids(), drawable: new Ids(), instances: new Ids(), skin: new Ids() };
  const DESTROY_POOL = { [OP.MESH_DESTROY]: 'mesh', [OP.TEXTURE_DESTROY]: 'texture', [OP.MATERIAL_DESTROY]: 'material', [OP.MI_DESTROY]: 'mi', [OP.DRAWABLE_DESTROY]: 'drawable', [OP.SKIN_DESTROY]: 'skin', [OP.INSTANCES_DESTROY]: 'instances' };
  const params = new Map(); /* material id -> Map(name -> param id) */
  const miMaterial = new Map(); /* mi id -> material id (to resolve parameter names) */
  const P = new Packet(1 << 20);
  const errors = [], events = [];
  const pushEvent = (e) => { events.push(e); if (events.length > 1000) events.shift(); if (onEvent) onEvent(e); };
  let destroyed = false;

  const toHeap = (u8) => {
    if (u8.byteLength > stageCap) { if (stage) M._free(stage); stageCap = Math.max(u8.byteLength, stageCap * 2, 1 << 16); stage = M._malloc(stageCap); }
    M.HEAPU8.set(u8, stage); return stage;
  };
  const drain = () => {
    for (;;) {
      const n = M._sg_events(evPtr, evCap); if (!n) break;
      const dv = new DataView(M.HEAPU8.buffer, evPtr, n);
      for (let at = 0; at < n;) {
        const op = dv.getUint16(at, true), size = dv.getUint32(at + 4, true);
        if (op === 0x0901) {
          const code = dv.getInt32(at + 8, true), rop = dv.getUint32(at + 12, true), rec = dv.getUint32(at + 16, true), id = dv.getUint32(at + 20, true), len = dv.getUint32(at + 24, true);
          const msg = new TextDecoder().decode(M.HEAPU8.slice(evPtr + at + 28, evPtr + at + 28 + len));
          const e = { code: ERR[code] || code, op: rop, record: rec, id, message: msg };
          errors.push(e); if (errors.length > 1000) errors.shift();
          const pool = DESTROY_POOL[rop]; if (pool) ids[pool].reclaim(id); /* (refused destroy: keep the id allocated) */
          if (onError) onError(e); else console.warn(`gfx: ${e.code} op 0x${rop.toString(16)} #${rec}: ${msg}`);
        } else if (op === EV.COMPILED) {
          pushEvent({ type: 'compiled', material: dv.getUint32(at + 8, true), variants: dv.getUint32(at + 12, true), frame: dv.getUint32(at + 16, true), ms: dv.getFloat32(at + 20, true) });
        } else if (op === EV.FRAME_DONE) {
          pushEvent({ type: 'frameDone', frame: dv.getUint32(at + 8, true), latencyMs: dv.getFloat32(at + 12, true) });
        } else if (op === EV.CONTEXT) {
          pushEvent({ type: 'context', lost: dv.getUint32(at + 8, true) === 1, frame: dv.getUint32(at + 12, true) });
        }
        at += 8 + size;
      }
    }
  };
  const send = (fn) => {
    if (destroyed) throw new Error('gfx: destroyed');
    const bytes = P.empty ? null : P.finish();
    const r = bytes ? fn(toHeap(bytes), bytes.byteLength) : fn(0, 0);
    P.reset(); drain(); return r;
  };
  const paramId = (material, name) => {
    let m = params.get(material); if (!m) params.set(material, (m = new Map()));
    let id = m.get(name);
    if (id === undefined) {
      id = m.size; if (id >= 256) throw new Error('gfx: more than 256 parameters on one material');
      m.set(name, id);
      const nb = new TextEncoder().encode(name);
      P.begin(OP.MATERIAL_PARAM).u32(material).u32(id).u32(nb.length).bytes(nb).end();
    }
    return id;
  };

  const api = {
    module: M, packet: P, errors, events,
    /* ---- meshes ---- */
    createMesh({ vertexCount, indexCount, indexType = 'u16', primitive = 'triangles', attributes, buffers, indices, aabb = { center: [0, 0, 0], half: [1, 1, 1] } }) {
      const id = ids.mesh.alloc();
      const nbuf = buffers ? buffers.length : 1 + Math.max(...attributes.map((a) => a.buffer || 0));
      P.begin(OP.MESH_CREATE, 0, 40 + 12 * attributes.length).u32(id).u32(vertexCount).u32(indexCount)
        .u8v(indexType === 'u32' ? 2 : 1).u8v(PRIM[primitive]).u8v(nbuf).u8v(attributes.length).f32s(aabb.center, 3).f32s(aabb.half, 3);
      for (const a of attributes) P.u8v(SLOT[a.slot] ?? a.slot).u8v(a.buffer || 0).u8v(attribType(a.type)).u8v((a.normalized ? 1 : 0) | (a.integer ? 2 : 0)).u32(a.offset || 0).u32(a.stride || 0);
      P.end();
      if (buffers) buffers.forEach((b, i) => b && api.meshData(id, i, b));
      if (indices) api.meshData(id, 'index', indices);
      return id;
    },
    /* whole buffer or a byte range of it (in-place update) */
    meshData(mesh, buffer, data, byteOffset = 0) {
      P.begin(OP.MESH_DATA, 0, 16 + data.byteLength + 4).u32(mesh).u32(buffer === 'index' ? 0xff : buffer).u32(byteOffset).u32(data.byteLength).bytes(data).end();
    },
    destroyMesh(id) { P.begin(OP.MESH_DESTROY).u32(id).end(); ids.mesh.release(id); },
    /* ---- textures ---- */
    createTexture({ width, height, format = 'rgba8', levels = 1 }) {
      const id = ids.texture.alloc();
      P.begin(OP.TEXTURE_CREATE).u32(id).u32(width).u32(height).u32(1).u8v(TEXFMT[format]).u8v(0).u8v(levels).u8v(0).end();
      return id;
    },
    textureData(tex, data, { level = 0, x = 0, y = 0, width, height }) {
      P.begin(OP.TEXTURE_DATA, 0, 36 + data.byteLength + 4).u32(tex).u32(level).u32(x).u32(y).u32(0).u32(width).u32(height).u32(1).u32(data.byteLength).bytes(data).end();
    },
    destroyTexture(id) { P.begin(OP.TEXTURE_DESTROY).u32(id).end(); ids.texture.release(id); },
    /* ---- materials ---- */
    createMaterial(filamat) {
      const id = ids.material.alloc(), b = filamat instanceof Uint8Array ? filamat : new Uint8Array(filamat);
      P.begin(OP.MATERIAL_CREATE, (4 - (b.byteLength & 3)) & 3, 4 + b.byteLength + 4).u32(id).bytes(b).end();
      return id;
    },
    /* pre-warm (C2h): compile the material's programs ahead of its first draw; answered by a 'compiled' event.
       variants: VARIANT bits to include (0 = all); high: Filament's HIGH priority queue */
    compileMaterial(material, { variants = 0, high = false } = {}) { P.begin(OP.MATERIAL_COMPILE, high ? 1 : 0).u32(material).u32(variants).end(); },
    destroyMaterial(id) { P.begin(OP.MATERIAL_DESTROY).u32(id).end(); params.delete(id); ids.material.release(id); },
    createInstance(material) { const id = ids.mi.alloc(); P.begin(OP.MI_CREATE).u32(id).u32(material).end(); miMaterial.set(id, material); return id; },
    /* values: number | array | typed array; type: a PARAM name ('float4', 'mat4', ...) */
    setParam(mi, name, type, values) {
      const t = PARAM[type], w = PARAM_WORDS[t], v = typeof values === 'number' || typeof values === 'boolean' ? [+values] : values, count = Math.max(1, (v.length / w) | 0);
      const pid = paramId(miMaterial.get(mi), name); /* (before begin: it may write its own MATERIAL_PARAM record) */
      P.begin(OP.MI_PARAM, 0, 12 + 4 * w * count).u32(mi).u16(pid).u8v(t).u8v(0).u32(count);
      if (t >= 5 && t <= 13) { for (let i = 0; i < w * count; i++) P.i32(v[i] | 0); } else P.f32s(v, w * count);
      P.end();
    },
    setTexture(mi, name, texture, sampler = SAMPLER.make()) { const pid = paramId(miMaterial.get(mi), name); P.begin(OP.MI_TEXTURE).u32(mi).u32(pid).u32(texture).u32(sampler).end(); },
    destroyInstance(id) { P.begin(OP.MI_DESTROY).u32(id).end(); miMaterial.delete(id); ids.mi.release(id); },
    /* ---- drawables ---- */
    createDrawable({ mesh, mi, transform, layers = 1, order = 0, culling = true, hidden = false, offset = 0, count = 0xffffffff }) {
      const id = ids.drawable.alloc();
      P.begin(OP.DRAWABLE_CREATE).u32(id).u32(mesh).u32(mi).u32(1).u32(offset).u32(count).u8v(layers).u8v(order).u8v((culling ? 1 : 0) | (hidden ? 8 : 0)).u8v(0)
        .f32s(transform || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 16).end();
      return id;
    },
    destroyDrawable(id) { P.begin(OP.DRAWABLE_DESTROY).u32(id).end(); ids.drawable.release(id); },
    /* swap a drawable's material instance (damage swaps, LOD materials) */
    setMaterial(drawable, mi) { P.begin(OP.DRAWABLE_SET_MI).u32(drawable).u32(mi).end(); },
    /* render state of a material instance; only the fields given are applied. Blending belongs to the material.
       { cull: 'none'|'back'|'front'|'both', depthWrite, depthTest, depthFunc: 'lequal'|..., colorWrite,
         transparency: 'default'|'twoPassesTwoSides'|'twoPassesOneSide', doubleSided, polygonOffset: [slope, constant],
         maskThreshold } */
    setState(mi, st) {
      let mask = 0; const has = (k) => st[k] !== undefined;
      if (has('cull')) mask |= 1; if (has('depthWrite')) mask |= 2; if (has('depthTest')) mask |= 4; if (has('colorWrite')) mask |= 8;
      if (has('polygonOffset')) mask |= 16; if (has('transparency')) mask |= 32; if (has('depthFunc')) mask |= 64;
      if (has('doubleSided')) mask |= 128; if (has('maskThreshold')) mask |= 256;
      const po = st.polygonOffset || [0, 0];
      P.begin(OP.MI_STATE).u32(mi).u32(mask).u8v(CULL[st.cull] ?? 0).u8v(st.depthWrite ? 1 : 0).u8v(st.depthTest ? 1 : 0).u8v(st.colorWrite ? 1 : 0)
        .u8v(TRANSPARENCY[st.transparency] ?? 0).u8v(DEPTH_FUNC[st.depthFunc] ?? 0).u8v(st.doubleSided ? 1 : 0).u8v(0)
        .f32(po[0]).f32(po[1]).f32(st.maskThreshold ?? 0).end();
    },
    /* ---- instancing (C2a): a record of `texels` float4 per instance in a record table (recordsPerRow 0 = 256),
       read by the material (gfx/materials/include/sg_instances.glsl). mi is the drawable's own material instance
       (gfx.js keeps no drawable -> mi map); sampler names the material's table sampler. ---- */
    createInstances({ drawable, mi, capacity, texels, recordsPerRow = 0, count = capacity, aabb = { center: [0, 0, 0], half: [1, 1, 1] }, sampler = 'sgInstances' }) {
      const id = ids.instances.alloc();
      const pid = paramId(miMaterial.get(mi), sampler);
      P.begin(OP.INSTANCES_CREATE).u32(id).u32(drawable).u32(capacity).u32(texels).u32(recordsPerRow).u32(pid).u32(count).f32s(aabb.center, 3).f32s(aabb.half, 3).end();
      return id;
    },
    /* records first .. first+count-1: 4 * texels * count floats of a Float32Array from `offset` */
    instanceData(instances, first, count, texels, rows, offset = 0) {
      const n = 4 * texels * count;
      P.begin(OP.INSTANCES_DATA, 0, 12 + 4 * n).u32(instances).u32(first).u32(count).f32block(rows, offset, n).end();
    },
    instanceCount(instances, count) { P.begin(OP.INSTANCES_COUNT).u32(instances).u32(count).end(); },
    instanceBounds(instances, aabb) { P.begin(OP.INSTANCES_BOUNDS).u32(instances).f32s(aabb.center, 3).f32s(aabb.half, 3).end(); },
    destroyInstances(id) { P.begin(OP.INSTANCES_DESTROY).u32(id).end(); ids.instances.release(id); },
    /* ---- skinning (C2g): one skin per skeleton, shared by its drawables ---- */
    createSkin(boneCount) { const id = ids.skin.alloc(); P.begin(OP.SKIN_CREATE).u32(id).u32(boneCount).end(); return id; },
    /* matrices: Float32Array, 16 per bone, column-major object-from-bind, for bones first .. first + count - 1 */
    skinBones(skin, matrices, first = 0, count = (matrices.length / 16) | 0, offset = 0) { P.begin(OP.SKIN_BONES, 0, 12 + 64 * count).u32(skin).u32(first).u32(count).f32block(matrices, offset, 16 * count).end(); },
    attachSkin(drawable, skin) { P.begin(OP.SKIN_ATTACH).u32(drawable).u32(skin || 0).end(); },
    destroySkin(id) { P.begin(OP.SKIN_DESTROY).u32(id).end(); ids.skin.release(id); },
    /* ---- per-frame records ---- */
    camera(worldFromCamera, projection, near, far) { P.begin(OP.CAMERA, 0, 280).u32(1).u32(0).f64s(worldFromCamera, 16).f64s(projection, 16).f64(near).f64(far).end(); },
    clear(rgba) { P.begin(OP.CLEAR).u32(1).u32(1).f32s(rgba, 4).end(); },
    viewport(width, height, x = 0, y = 0) { P.begin(OP.VIEWPORT).u32(1).i32(x).i32(y).u32(width).u32(height).end(); },
    viewLayers(mask) { P.begin(OP.VIEW_LAYERS).u32(1).u32(mask).end(); },
    /* matrices: Float32Array of 16 * count, column-major, for drawables first .. first + count - 1 */
    xformRange(first, count, matrices, offset = 0) { P.begin(OP.XFORM_RANGE, 0, 8 + 64 * count).u32(first).u32(count).f32block(matrices, offset, 16 * count).end(); },
    xformList(drawables, matrices) {
      P.begin(OP.XFORM_LIST, 0, 4 + 68 * drawables.length).u32(drawables.length);
      for (let i = 0; i < drawables.length; i++) P.u32(drawables[i]).f32block(matrices, 16 * i, 16);
      P.end();
    },
    visibility(drawables, visible) { P.begin(OP.VISIBILITY, 0, 4 + 4 * drawables.length).u32(drawables.length); for (let i = 0; i < drawables.length; i++) P.u32((drawables[i] | ((Array.isArray(visible) ? visible[i] : visible) ? 0x80000000 : 0)) >>> 0); P.end(); },
    drawRange(drawable, offset, count) { P.begin(OP.DRAW_RANGE).u32(drawable).u32(offset).u32(count).end(); },
    /* order 0..63 = channel * 8 + priority; blendOrder 0..32767 for blended materials (globalBlend: ignore distance) */
    drawOrder(drawable, order, { blendOrder = 0, globalBlend = false } = {}) { P.begin(OP.DRAW_ORDER, globalBlend ? 1 : 0).u32(drawable).u32((order & 63) | ((blendOrder & 0x7fff) << 16)).end(); },
    drawLayers(drawable, layers) { P.begin(OP.DRAW_LAYERS).u32(drawable).u32(layers).end(); },
    /* ---- submission ---- */
    flush() { return send((p, n) => M._sg_submit(p, n)); },
    frame() { return send((p, n) => M._sg_frame(p, n)); },
    stats() {
      M._sg_stats(statsPtr);
      const u = new Uint32Array(M.HEAPU8.buffer, statsPtr, 67), f = new Float32Array(M.HEAPU8.buffer, statsPtr, 67);
      return { frame: u[0], rendered: u[1], drawables: u[2], draws: u[3], triangles: u[4], errors: u[5], cpuMs: f[6], gpuMs: f[7],
        layerDraws: Array.from(u.subarray(8, 16)), layerTriangles: Array.from(u.subarray(16, 24)),
        /* C2h */
        visible: u[32] === 0xffffffff ? -1 : u[32], visibleTriangles: u[33] === 0xffffffff ? -1 : u[33], layerVisible: u[34] === 0xffffffff ? null : Array.from(u.subarray(34, 42)),
        applyMs: f[42], renderMs: f[43], executeMs: f[44], statsMs: f[45],
        gpuDoneFrame: u[46], gpuLatencyMs: f[47], gpuPending: u[48],
        meshBytes: u[49], textureBytes: u[50], skinBytes: u[51], skins: u[52], skinnedDrawables: u[53], bonesUploaded: u[54],
        programs: u[55] === 0xffffffff ? -1 : u[55], compilesPending: u[56], contextLost: u[57] === 1,
        filament: { vertexBuffers: u[58], indexBuffers: u[59], textures: u[60], materials: u[61], skinningBuffers: u[62], bufferObjects: u[63], renderTargets: u[64], views: u[65] }, skipped: u[66] };
    },
    /* optional stats (C2h): { culled: true } turns on the after-culling counts (visible, visibleTriangles, layerVisible) */
    statsConfig({ culled = false } = {}) { P.begin(OP.STATS_CONFIG).u32(culled ? 1 : 0).end(); },
    lastError() { return M.UTF8ToString(M._sg_last_error()); },
    destroy() {
      if (destroyed) return 0;
      const r = M._sg_web_destroy(); destroyed = true;
      if (stage) M._free(stage); M._free(statsPtr); M._free(evPtr);
      return r;
    },
  };
  return api;
}
