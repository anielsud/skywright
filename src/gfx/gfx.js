/* Thin ES-module wrapper over the Skywright render core (vendor/gfx/skygfx.wasm; interface: gfx/INTERFACE.md,
   gfx/core/skygfx.h). Every call appends a record to one packet; frame() sends that packet with sg_frame,
   flush() sends it with sg_submit. The only JS state is handle bookkeeping (id allocation per type and each
   material's parameter-name -> param-id map). Browser-safe: no process.env, no bundler. */

import { lend } from '../lentK.js';
import { idsFrom } from '../penIds.js';

const MAGIC = 0x31504753, VERSION = 1;
/* the context's UNPACK_ROW_LENGTH, noted as it's set: asking the context waits for the GPU process to catch up (Chrome doesn't
   keep it: 4 ms a texture uploaded on a Mac, up to 64), asked once a context (TEXTURE_BINDING_2D is kept: no wait) */
const ROWS = new WeakMap();
function rowLength(gl) {
  let v = ROWS.get(gl); if (v !== undefined) return v; v = gl.getParameter(gl.UNPACK_ROW_LENGTH); ROWS.set(gl, v);
  const set = gl.pixelStorei; gl.pixelStorei = function (k, x) { if (k === 0x0CF2) ROWS.set(gl, x); return set.call(gl, k, x); };
  return v;
}
export const OP = {
  MESH_CREATE: 0x0101, MESH_DATA: 0x0102, MESH_DESTROY: 0x0103,
  TEXTURE_CREATE: 0x0110, TEXTURE_DATA: 0x0111, TEXTURE_DESTROY: 0x0112, TEXTURE_MIPMAPS: 0x0113,
  MATERIAL_CREATE: 0x0120, MATERIAL_PARAM: 0x0121, MATERIAL_COMPILE: 0x0122, MATERIAL_DESTROY: 0x0123, MATERIAL_WARM: 0x0124, LOAD_PHASE: 0x0125, /* #642 D1 */
  MI_CREATE: 0x0130, MI_PARAM: 0x0131, MI_TEXTURE: 0x0132, MI_STATE: 0x0133, MI_DESTROY: 0x0134,
  DRAWABLE_CREATE: 0x0140, DRAWABLE_DESTROY: 0x0141, DRAWABLE_SET_MI: 0x0142,
  INSTANCES_CREATE: 0x0150, INSTANCES_DATA: 0x0151, INSTANCES_COUNT: 0x0152, INSTANCES_DESTROY: 0x0153, INSTANCES_BOUNDS: 0x0154, INSTANCES_BLOCKS: 0x0155,
  SKIN_CREATE: 0x0160, SKIN_BONES: 0x0161, SKIN_DESTROY: 0x0162, SKIN_ATTACH: 0x0163, /* C2g */
  CAMERA: 0x0201, CLEAR: 0x0202, VIEW_LAYERS: 0x0203, VIEWPORT: 0x0204,
  XFORM_LIST: 0x0210, XFORM_RANGE: 0x0211, VISIBILITY: 0x0212, DRAW_RANGE: 0x0213, DRAW_ORDER: 0x0214, DRAW_LAYERS: 0x0215, DRAW_BOX: 0x0216,
  OCC_CONFIG: 0x0217, OCC_BOXES: 0x0218, OCC_DRAW: 0x0219, OCC_LIVE: 0x021a, OCC_DEAD: 0x021b, /* #642: occlusion culling (occlusion.inl) */
  DRAW_PARTS: 0x021c, /* #642 near split: a ranked drawable's parts (drawbox.inl) */
  DRAW_SHADOWS: 0x021d, SHADOW_CONFIG: 0x0250, /* #642 Medium: who casts; the sun's shadow map (shadows.inl) */
  POST_CONFIG: 0x0251, /* #642 Medium 2: view 1's post-processing (post.inl) */
  POST_SCREEN: 0x0252, /* #642 Ultra post: ambient occlusion, shafts, shock, shimmer (post.inl) */
  LOD_CONFIG: 0x0240, LOD_GROUP: 0x0241, LOD_CELL: 0x0242, LOD_FURN: 0x0243, LOD_DROP: 0x0244, /* #642: the city's distance levels (citylod.inl) */
  GLOBALS: 0x0220, STATS_CONFIG: 0x0230, FRAME_POLICY: 0x0231,
  /* C2: textures, targets, views, readback */
  SAMPLER_LIMITS: 0x0114, TARGET_CREATE: 0x0170, TARGET_DESTROY: 0x0171, READBACK: 0x0172,
  VIEW_CREATE: 0x0180, VIEW_DESTROY: 0x0181, VIEW_RENDER: 0x0182,
};
/* C2: global slots (skygfx.h SgGlobalId). PROVISIONAL names: S1 sets the final ones; rename here, in skygfx.h and in
   gfx/INTERFACE.md section 7 only. Slots 0-3 are also Filament's per-view material globals (getMaterialGlobal0..3). */
export const GLOBAL = { sunDir: 0, sunColor: 1, fogColor: 2, viewParams: 3, fogParams: 4, ambientSky: 5, ambientGround: 6,
  time: 7, weather: 8, cameraOrigin: 9 };
export const CAP = { floatLinear: 1, colorFloat: 2, webUpload: 4, anisotropy: 8 };
export const SLOT = { position: 0, tangents: 1, color: 2, uv0: 3, uv1: 4, boneIndices: 5, boneWeights: 6,
  custom0: 8, custom1: 9, custom2: 10, custom3: 11, custom4: 12, custom5: 13, custom6: 14, custom7: 15 };
const KIND = { f32: 0, f16: 1, i8: 2, u8: 3, i16: 4, u16: 5, i32: 6, u32: 7 };
/* 'f32x3' -> kind << 2 | (n - 1) */
const attribType = (s) => { const m = /^(f32|f16|i8|u8|i16|u16|i32|u32)x([1-4])$/.exec(s); if (!m) throw new Error(`gfx: attribute type ${s}`); return (KIND[m[1]] << 2) | (m[2] - 1); };
const PRIM = { points: 0, lines: 1, lineStrip: 3, triangles: 4, triangleStrip: 5 };
export const PARAM = { float: 1, float2: 2, float3: 3, float4: 4, int: 5, int2: 6, int3: 7, int4: 8,
  uint: 9, uint2: 10, uint3: 11, uint4: 12, bool: 13, mat3: 14, mat4: 15 };
export const PARAM_WORDS = [0, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4, 1, 9, 16];
export const TEXFMT = { rgba8: 1, srgba8: 2, rgba16f: 3, rgba32f: 4, r8: 5, rg8: 6, r32f: 7, rgba32ui: 8, depth24: 9, r16f: 10, rg16f: 11, depth32f: 12 };
const TEX_BPP = [0, 4, 4, 8, 16, 1, 2, 4, 16, 4, 2, 4, 4];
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
/* #642 D1: a program variant key (gfx/core/warm.inl): what makes a distinct GL program for one material here */
export const WARM = { plain: 1, skinned: 2, shadow: 4, caster: 8, casterSkinned: 16 }; /* (#642 Medium: shadow, caster: gfx/core/shadows.inl) */
export const VARIANT = { directionalLighting: 0x01, dynamicLighting: 0x02, shadowReceiver: 0x04, skinning: 0x08, fog: 0x10, vsm: 0x20, ssr: 0x40, stereo: 0x80, motionVectors: 0x100 };
/* Filament's limit on manual instancing (RenderableManager MAX_INSTANCE_COUNT; INTERFACE.md section 8): the core refuses an
   instance set of more, and that drawable then draws nothing. A layer that can pass it splits its set over several drawables
   (flora.js impNear); createInstances reports any set over it loudly (console.error + gfx.instanceLimit). */
export const MAX_INSTANCES = 32767;
/* records that may name their data's place in the core's memory (skygfx.h SG_FAR) */
const FAR = 0x8000, FAR_OPS = new Set([OP.MESH_DATA, OP.TEXTURE_DATA, OP.INSTANCES_DATA, OP.INSTANCES_BLOCKS, OP.XFORM_RANGE, OP.SKIN_BONES]);
export const EV = { ERROR: 0x0901, READBACK: 0x0902, COMPILED: 0x0903, FRAME_DONE: 0x0904, CONTEXT: 0x0905, CAPS: 0x0906 };
const OP_NAME = {}; for (const [k, v] of Object.entries(OP)) OP_NAME[v] = k;
const ERR = { '-1': 'PACKET', '-2': 'RECORD', '-3': 'UNKNOWN_OP', '-4': 'UNSUPPORTED', '-5': 'ID', '-6': 'LIVE', '-7': 'DEAD', '-8': 'IN_USE', '-9': 'VALUE', '-10': 'FILAMENT', '-11': 'STATE' };

/* ---------------- packet writer (portable bytes: what would cross a native bridge) ---------------- */
/* the last TRAIL records begun, whatever packet they were in: their op and the tag (the layer) current when each was
   begun, for the report of a dead core (gfx.dead) */
const TRAIL = 32;
export class Packet {
  /* limit / onFull (readiness 3): a record begun once the packet holds more than `limit` bytes first hands what is
     there to onFull (createGfx: sg_submit, the same records in the same order, applied before the rest of the frame's),
     so this buffer (in the core's memory, which never shrinks) doesn't grow past
     about limit + the largest record. Before, a flight's first frames grew both to 64 MiB, kept for the page's life.
     peak: the largest packet finished */
  /* host: the core's memory ({ buffer, malloc(n), free(p), tape(at, bytes, count) }): the packet is written there, so sending it copies nothing.
     And data already there (made by a guest module, src/lentK.js) goes by its address: the record that says so is applied at its end, while the
     data is as it was given (FAR). Memory that grew: a new buffer, the views made again (view) */
  constructor(bytes = 1 << 16, host = null) { this.base = bytes; this.host = host; this.tag = ''; this.trailOp = new Uint16Array(TRAIL); this.trailTag = new Array(TRAIL).fill(''); this.nrec = 0; this.limit = Infinity; this.onFull = null; this.peak = 0; this.far = false; this.o = 0; this.room(bytes); this.reset(); }
  room(cap) { this.o = this.host ? this.host.malloc(cap) : 0; if (!this.o) this.own = new ArrayBuffer(cap); this.cap = cap; this.view(); }
  view() { this.buf = this.o ? this.host.buffer : this.own; this.dv = new DataView(this.buf, this.o, this.cap); this.u8 = new Uint8Array(this.buf, this.o, this.cap); }
  drop() { if (this.o) this.host.free(this.o); this.o = 0; this.own = null; }
  reset() { this.at = 16; this.records = 0; this.rec = -1; this.far = false; this.held = 0; return this; }
  get empty() { return this.records === 0; }
  ensure(n) {
    if (this.at + n <= this.cap && this.buf.byteLength) return; if (!this.buf.byteLength) this.view(); if (this.at + n <= this.cap) return;
    let cap = this.cap * 2; while (cap < this.at + n) cap *= 2;
    const o = this.o, own = this.own; this.room(cap); /* (the memory may have grown for it: the old one's bytes read through today's buffer) */
    this.u8.set(new Uint8Array(o ? this.host.buffer : own, o, this.at)); if (o) this.host.free(o);
  }
  /* bytes at `at` of the core's memory, n of them, in place of the open record's data */
  there(at, n) { this.dv.setUint16(this.rec + 2, this.dv.getUint16(this.rec + 2, true) | FAR, true); this.far = true; return this.u32(at).u32(n); }
  /* a big one from outside: into a block the core takes over and frees (its one copy); counted as the packet's, for its limit */
  given(b, n) {
    if (n < 4096 || !this.o || this.rec < 0 || !FAR_OPS.has(this.dv.getUint16(this.rec, true))) return false; const p = (n + 3) & ~3, own = b.buffer === this.host.buffer, at = b.byteOffset, q = this.host.malloc(p); if (!q) return false; if (own) b = new Uint8Array(this.host.buffer, at, n); /* (the core's memory may have grown for it) */
    this.ensure(8); new Uint8Array(this.host.buffer, q + n, p - n).fill(0); new Uint8Array(this.host.buffer, q, n).set(b); this.there(q, p | 1); this.far = false; this.held += p; return true;
  }
  isThere(view, n) { return n >= 1024 && this.o !== 0 && this.rec >= 0 && view.buffer === this.host.buffer && FAR_OPS.has(this.dv.getUint16(this.rec, true)); }
  /* data as it is to be read once its record is begun: a view of the core's memory is dropped if that grows (sending what is before it, or making
     room, may do that), so both are done first and the view made again. room: bytes its record copies */
  sure(v, room = v.byteLength >= 1024 ? 0 : v.byteLength) {
    if (!this.o || v?.buffer !== this.host.buffer) return v; const at = v.byteOffset, n = v.length, T = v.constructor;
    if (this.rec < 0 && this.at + this.held > this.limit && this.onFull) this.onFull(); this.ensure(room + 4096); return v.buffer === this.host.buffer ? v : new T(this.host.buffer, at, n);
  }
  /* arrays that go one after another: () -> each, looked up when its turn comes (sending the one before may have grown the memory) */
  later(L) { return L.map((v) => { if (!v || !this.o || v.buffer !== this.host.buffer) return () => v; const at = v.byteOffset, n = v.length, T = v.constructor; return () => new T(this.host.buffer, at, n); }); }
  /* a record left open by what threw while writing it: taken out, so what comes after it can be written */
  mend() { if (this.rec < 0) return; this.at = this.rec; this.rec = -1; this.far = false; }
  begin(op, flags = 0, payloadHint = 64) { if (this.rec >= 0) throw new Error('gfx: record begun inside another'); if (this.at + this.held > this.limit && this.onFull) this.onFull(); this.ensure(8 + (payloadHint < 4096 ? payloadHint : 64)); const k = this.nrec++ % TRAIL; this.trailOp[k] = op; this.trailTag[k] = this.tag; this.dv.setUint16(this.at, op, true); this.dv.setUint16(this.at + 2, flags, true); this.rec = this.at; this.at += 8; return this; }
  end() { const size = this.at - this.rec - 8; this.dv.setUint32(this.rec + 4, size, true); this.records++; this.rec = -1; if (this.far) { this.far = false; this.onFull(); } return this; }
  u8v(v) { this.ensure(1); this.dv.setUint8(this.at, v); this.at += 1; return this; }
  u16(v) { this.ensure(2); this.dv.setUint16(this.at, v, true); this.at += 2; return this; }
  u32(v) { this.ensure(4); this.dv.setUint32(this.at, v >>> 0, true); this.at += 4; return this; }
  i32(v) { this.ensure(4); this.dv.setInt32(this.at, v, true); this.at += 4; return this; }
  f32(v) { this.ensure(4); this.dv.setFloat32(this.at, v, true); this.at += 4; return this; }
  f64(v) { this.ensure(8); this.dv.setFloat64(this.at, v, true); this.at += 8; return this; }
  f32s(a, n = a.length) { this.ensure(4 * n); for (let i = 0; i < n; i++) this.dv.setFloat32(this.at + 4 * i, a[i], true); this.at += 4 * n; return this; }
  f64s(a, n = a.length) { this.ensure(8 * n); for (let i = 0; i < n; i++) this.dv.setFloat64(this.at + 8 * i, a[i], true); this.at += 8 * n; return this; }
  /* raw bytes (any typed array / ArrayBuffer view), padded to 4; little-endian hosts only, as is the wasm heap */
  bytes(view) { const b = view instanceof Uint8Array ? view : new Uint8Array(view.buffer, view.byteOffset, view.byteLength); const n = b.byteLength, p = (n + 3) & ~3; if (this.isThere(b, n) && !(b.byteOffset & 3)) return this.there(b.byteOffset, p); /* (up to a whole word: what lies after it isn't used) */ if (this.given(b, n)) return this; this.ensure(p); this.u8.set(b, this.at); this.u8.fill(0, this.at + n, this.at + p); this.at += p; return this; }
  /* f32 matrices straight from a Float32Array (fast path for transforms) */
  f32block(fa, offset, count) { if (this.isThere(fa, 4 * count)) return this.there(fa.byteOffset + 4 * offset, 4 * count); if (fa instanceof Float32Array && this.given(new Uint8Array(fa.buffer, fa.byteOffset + 4 * offset, 4 * count), 4 * count)) return this; this.ensure(4 * count); new Float32Array(this.buf, this.o + this.at, count).set(fa.subarray ? fa.subarray(offset, offset + count) : fa.slice(offset, offset + count)); this.at += 4 * count; return this; } /* (a plain array too: a throw here leaves the record open) */
  /* finished records as a compiled module wrote them (kern/record.h Tape): `words` words of its memory at `at`, `count` records */
  whole(mem, at, words, count) {
    const n = words * 4, there = this.o !== 0 && mem === this.host.buffer, d = new DataView(mem, at, n); for (let k = 0; k < n; k += 8 + d.getUint32(k + 4, true)) { const q = this.nrec++ % TRAIL; this.trailOp[q] = d.getUint16(k, true); this.trailTag[q] = this.tag; }
    if ((there && !this.empty) || this.at > this.limit) this.onFull?.(); if (there) { this.host.tape(at, n, count); return; } /* (applied where they lie) */
    this.ensure(n); this.u8.set(new Uint8Array(mem, at, n), this.at); this.at += n; this.records += count;
  }
  /* the trail, oldest first: [{ op: 'MESH_DATA', tag }] */
  trail() { const out = [], n = Math.min(this.nrec, TRAIL); for (let i = this.nrec - n; i < this.nrec; i++) { const k = i % TRAIL; out.push({ op: OP_NAME[this.trailOp[k]] || '0x' + this.trailOp[k].toString(16), tag: this.trailTag[k] }); } return out; }
  /* after a packet that needed more than twice the limit (one big record): back to the starting size */
  trim() { if (this.cap > 2 * this.limit && this.at <= 16) { this.drop(); this.room(this.base); } }
  /* its header written -> its length; it lies at `o` of the core's memory */
  finish() { this.ensure(0); if (this.at > this.peak) this.peak = this.at; this.dv.setUint32(0, MAGIC, true); this.dv.setUint16(4, VERSION, true); this.dv.setUint16(6, 0, true); this.dv.setUint32(8, this.at, true); this.dv.setUint32(12, this.records, true); return this.at; }
}

/* ---------------- handle bookkeeping ---------------- */
class Ids {
  constructor() { this.next = 1; this.free = []; this.freed = new Set(); }
  alloc() { if (!this.free.length) return this.next++; const id = this.free.pop(); this.freed.delete(id); return id; }
  release(id) { if (id > 0 && id < this.next && !this.freed.has(id)) { this.free.push(id); this.freed.add(id); } }
  /* a destroy the core refused: the id is still live there, so it must not be handed out again */
  reclaim(id) { if (this.freed.delete(id)) this.free.splice(this.free.lastIndexOf(id), 1); }
  /* a contiguous block [first, first + count) never handed out before (tile blobs, INTERFACE.md section 9). Ids of
     the block are given back one by one with release() as the objects are destroyed. */
  reserve(count) { const first = this.next; this.next += count; return first; }
}

/* A dead core (#642): the core is built without exceptions, so a fault inside it (a failed Filament precondition: abort();
   a WebAssembly trap: "memory access out of bounds", "unreachable") throws out of the call into JavaScript and leaves the
   module in no state to be called again. Every call into the module goes through call() below: the first throw marks the
   core dead (gfx.dead: { message, frame, records: the last records' ops and tags, tag: the tag of the last one }), calls
   onDead once, and from then on nothing calls into the module again (sends drop their packet, stats() keeps the last
   numbers with dead set). The game's reaction is mode.js's (core.onDead).
   onEvent(e): every non-error event ({ type: 'compiled' | 'frameDone' | 'context', ... }); the last 1000 are in gfx.events.
   wasm: the core's WebAssembly, supplied by the caller so it can fetch and cache the file itself: an ArrayBuffer or
   typed array of the bytes, or a URL string (default: skygfx.wasm next to moduleUrl). */
/* The core's module started, with hold of its memory (its glue keeps that to itself: found among the exports as they're made) and lent from here
   on to the game's module (src/lentK.js) */
async function coreModule(factory, opts) {
  let memory = null; const url = opts.locateFile('skygfx.wasm');
  opts.instantiateWasm = (imports, done) => {
    const made = ({ instance, module }) => { for (const v of Object.values(instance.exports)) if (v instanceof WebAssembly.Memory) memory = v; done(instance, module); }, whole = async () => made(await WebAssembly.instantiate(opts.wasmBinary || (await (await fetch(url)).arrayBuffer()), imports));
    (opts.wasmBinary || !WebAssembly.instantiateStreaming ? whole() : WebAssembly.instantiateStreaming(fetch(url), imports).then(made, whole)).catch((e) => opts.failed(e)); return {};
  };
  const M = await Promise.race([new Promise((_, no) => { opts.failed = no; }), factory(opts)]); if (memory) lend({ memory, malloc: (n) => M._malloc(n) >>> 0, free: (p) => M._free(p) }); return M;
}
export async function createGfx(canvas, { antialias = true, alpha = false, preserveDrawingBuffer = false, moduleUrl = new URL('../../vendor/gfx/skygfx.js', import.meta.url).href, wasm = null, onError = null, onEvent = null, onDead = null } = {}) {
  const factory = (await import(moduleUrl)).default;
  const opts = { locateFile: (f) => (typeof wasm === 'string' && f.endsWith('.wasm') ? new URL(wasm, location.href).href : new URL(f, moduleUrl).href) };
  if (wasm && typeof wasm !== 'string') opts.wasmBinary = wasm instanceof ArrayBuffer ? wasm : wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength);
  const M = await coreModule(factory, opts);
  if (!canvas.id) canvas.id = 'skygfx-' + Math.random().toString(36).slice(2, 10);
  const sel = '#' + canvas.id, selPtr = M._malloc(M.lengthBytesUTF8(sel) + 1); M.stringToUTF8(sel, selPtr, M.lengthBytesUTF8(sel) + 1);
  const rc = M._sg_web_create(selPtr, canvas.width, canvas.height, (antialias ? 1 : 0) | (alpha ? 2 : 0) | (preserveDrawingBuffer ? 4 : 0));
  M._free(selPtr);
  if (rc !== 0) throw new Error(`gfx: sg_web_create ${ERR[rc] || rc}: ${M.UTF8ToString(M._sg_last_error())}`);

  const statsPtr = M._malloc(512); let evCap = 1 << 16, evPtr = M._malloc(evCap);
  const ids = { mesh: new Ids(), texture: new Ids(), material: new Ids(), mi: new Ids(), drawable: new Ids(), instances: new Ids(), skin: new Ids(), target: new Ids(), view: new Ids() };
  ids.view.next = 2; /* view 1 is the screen */
  const DESTROY_POOL = { [OP.MESH_DESTROY]: 'mesh', [OP.TEXTURE_DESTROY]: 'texture', [OP.MATERIAL_DESTROY]: 'material', [OP.MI_DESTROY]: 'mi', [OP.DRAWABLE_DESTROY]: 'drawable', [OP.SKIN_DESTROY]: 'skin', [OP.INSTANCES_DESTROY]: 'instances', [OP.TARGET_DESTROY]: 'target', [OP.VIEW_DESTROY]: 'view' };
  /* C2: readbacks in flight (request id -> resolver), and the device caps from SG_EV_CAPS */
  const reads = new Map(); let nextRead = 1; const caps = {};
  const params = new Map(); /* material id -> Map(name -> param id) */
  const miMaterial = new Map(); /* mi id -> material id (to resolve parameter names) */
  const instSet = new Map(), instanceLimit = { over: [] }; /* instance set id -> its drawable; sets refused for their size */
  const host = { get buffer() { return M.HEAPU8.buffer; }, malloc: (n) => (dead || destroyed ? 0 : M._malloc(n) >>> 0), free: (p) => { if (!dead && !destroyed) M._free(p); }, tape: (at, n, count) => { if (dead || destroyed) return; sent++; call(() => M._sg_tape(at, n, count)); } };
  let destroyed = false, dead = null;
  const P = new Packet(1 << 20, host);
  /* (readiness 3, Packet limit: the packet so far applied with sg_submit, with no event drain: the frame's send drains) */
  P.limit = 4 << 20;
  P.onFull = () => { if (P.empty) return; if (!dead && !destroyed) { const n = P.finish(); placed(); sent++; call(() => M._sg_submit(P.o, n)); } P.reset(); };
  /* (a packet with no place in the core's memory: a failed malloc) */
  const placed = () => { if (!P.o) { P.host = null; throw new Error('gfx: no memory for a packet'); } };
  const errors = [], events = [];
  const pushEvent = (e) => { events.push(e); if (events.length > 1000) events.shift(); if (onEvent) onEvent(e); };
  let lastStats = null, sent = 0;
  /* every call into the module: the first throw out of it is a dead core (above) */
  const call = (fn) => {
    if (dead) return -1;
    try { return fn(); } catch (e) {
      const records = P.trail();
      dead = { message: String(e?.message || e).split('\n')[0].slice(0, 300), frame: lastStats?.frame ?? null, sends: sent, records, tag: records.length ? records[records.length - 1].tag : '', at: Date.now() };
      console.error(`render core dead: ${dead.message} (after ${records.map((r) => r.op + (r.tag ? ' [' + r.tag + ']' : '')).slice(-6).join(', ')})`);
      lend(null); try { onDead?.(dead); } catch (e2) { console.error('render core onDead', e2); }
      return -1;
    }
  };
  const drain = () => {
    for (;;) {
      const n = call(() => M._sg_events(evPtr, evCap)) >>> 0; if (!n || dead) break;
      if (n & 0x80000000) { M._free(evPtr); evCap = Math.max(n & 0x7fffffff, evCap * 2); evPtr = M._malloc(evCap) >>> 0; if (!evPtr) throw new Error('gfx: no memory for the event queue'); continue; } /* C2: a big readback */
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
        } else if (op === EV.READBACK) { /* C2 */
          const b = evPtr + at + 8, u = (k) => dv.getUint32(at + 8 + 4 * k, true);
          const r = { requestId: u(0), width: u(1), height: u(2), format: u(3) === 4 ? 'rgba32f' : 'rgba8', frameRequested: u(4), frameDelivered: u(5) };
          const bytes = M.HEAPU8.slice(b + 28, b + 28 + u(6));
          r.data = r.format === 'rgba32f' ? new Float32Array(bytes.buffer) : bytes;
          const res = reads.get(r.requestId); reads.delete(r.requestId); if (res) res(r);
        } else if (op === EV.CAPS) { /* C2 */
          const u = (k) => dv.getUint32(at + 8 + 4 * k, true), fl = u(0);
          Object.assign(caps, { flags: fl, floatLinear: !!(fl & 1), colorFloat: !!(fl & 2), webUpload: !!(fl & 4), anisotropy: !!(fl & 8),
            maxTextureSize: u(1), maxArrayLayers: u(2), maxSamples: u(3), maxDrawBuffers: u(4), maxAnisotropy: dv.getFloat32(at + 28, true) });
        }
        at += 8 + size;
      }
    }
  };
  const send = (fn) => {
    if (destroyed) throw new Error('gfx: destroyed');
    if (dead) { P.reset(); return -1; } /* (the packet dropped: nothing reaches a dead module) */
    try {
      const n = P.empty ? 0 : P.finish(); if (n) placed();
      sent++;
      return call(() => (n ? fn(P.o, n) : fn(0, 0)));
    } finally { P.reset(); P.trim(); if (!dead) drain(); }
  };
  const bind = (material, name, id) => { params.get(material).set(name, id); const nb = new TextEncoder().encode(name); P.begin(OP.MATERIAL_PARAM).u32(material).u32(id).u32(nb.length).bytes(nb).end(); };
  const paramId = (material, name) => {
    let m = params.get(material); if (!m) params.set(material, (m = new Map()));
    let id = m.get(name);
    if (id === undefined) {
      id = m.size ? Math.max(...m.values()) + 1 : 0; if (id >= 256) throw new Error('gfx: more than 256 parameters on one material');
      bind(material, name, id);
    }
    return id;
  };

  const api = {
    module: M, packet: P, errors, events,
    /* null while the core runs; { message, frame, records, tag, ... } once it died (above) */
    get dead() { return dead; },
    /* ---- meshes ---- */
    createMesh({ vertexCount, indexCount, indexType = 'u16', primitive = 'triangles', attributes, buffers, indices, aabb = { center: [0, 0, 0], half: [1, 1, 1] } }) {
      const id = ids.mesh.alloc(), sent = P.later([...(buffers || []), indices]), ix = sent.pop();
      const nbuf = buffers ? buffers.length : 1 + Math.max(...attributes.map((a) => a.buffer || 0));
      P.begin(OP.MESH_CREATE, 0, 40 + 12 * attributes.length).u32(id).u32(vertexCount).u32(indexCount)
        .u8v(indexType === 'u32' ? 2 : 1).u8v(PRIM[primitive]).u8v(nbuf).u8v(attributes.length).f32s(aabb.center, 3).f32s(aabb.half, 3);
      for (const a of attributes) P.u8v(SLOT[a.slot] ?? a.slot).u8v(a.buffer || 0).u8v(attribType(a.type)).u8v((a.normalized ? 1 : 0) | (a.integer ? 2 : 0)).u32(a.offset || 0).u32(a.stride || 0);
      P.end();
      sent.forEach((b, i) => { const v = b(); if (v) api.meshData(id, i, v); });
      if (indices) api.meshData(id, 'index', ix());
      return id;
    },
    /* whole buffer or a byte range of it (in-place update) */
    meshData(mesh, buffer, data, byteOffset = 0) {
      data = P.sure(data);
      P.begin(OP.MESH_DATA, 0, 16 + data.byteLength + 4).u32(mesh).u32(buffer === 'index' ? 0xff : buffer).u32(byteOffset).u32(data.byteLength).bytes(data).end();
    },
    /* all of a mesh's buffers written again, one after another */
    meshBuffers(mesh, buffers) { P.later(buffers).forEach((b, i) => api.meshData(mesh, i, b())); },
    destroyMesh(id) { P.begin(OP.MESH_DESTROY).u32(id).end(); ids.mesh.release(id); },
    /* ---- textures ---- */
    /* C2: format: a TEXFMT name; layers > 1 or array: true makes a 2D array; target: render-target attachment;
       webUpload: web only, fillable from canvases / ImageBitmaps with uploadImage (RGBA8 / sRGB 2D, see caps.webUpload) */
    createTexture({ width, height, format = 'rgba8', levels = 1, layers = 1, array = layers > 1, target = false, webUpload = false }) {
      const id = ids.texture.alloc();
      if (TEXFMT[format] === undefined) throw new Error(`gfx: texture format ${format}`);
      P.begin(OP.TEXTURE_CREATE).u32(id).u32(width).u32(height).u32(layers).u8v(TEXFMT[format]).u8v(array ? 1 : 0).u8v(levels).u8v((target ? 1 : 0) | (webUpload ? 2 : 0)).end();
      return id;
    },
    /* a region of one level (sub-rectangle = partial update); data: typed array of the format's texels, rows top first */
    textureData(tex, data, { level = 0, x = 0, y = 0, z = 0, width, height, depth = 1 }) {
      data = P.sure(data); P.begin(OP.TEXTURE_DATA, 0, 36 + data.byteLength + 4).u32(tex).u32(level).u32(x).u32(y).u32(z).u32(width).u32(height).u32(depth).u32(data.byteLength).bytes(data).end();
    },
    generateMipmaps(tex) { P.begin(OP.TEXTURE_MIPMAPS).u32(tex).end(); },
    /* quality setting: every sampler's anisotropy capped (the game's Low uses 2) */
    samplerLimits(maxAnisotropy) { P.begin(OP.SAMPLER_LIMITS).u32(maxAnisotropy).end(); },
    /* C2 web only: fill a texture from a canvas / OffscreenCanvas / ImageBitmap / image. Rectangle (sx, sy, width, height)
       of the source goes to (x, y) of the level. path 'auto': straight into the GL texture with texSubImage2D when the
       texture was made with webUpload (no copy through wasm memory; immediate, ordered before the next frame), else
       the portable bytes path (getImageData -> TEXTURE_DATA, applied with the next packet). Returns 'gl' or 'bytes'.
       A native bridge build has no GL texture here: the same call takes the bytes path. */
    uploadImage(tex, src, { x = 0, y = 0, sx = 0, sy = 0, width = src.width, height = src.height, level = 0, path = 'auto' } = {}) {
      if (dead) return 'dead';
      const name = path === 'bytes' ? 0 : call(() => M._sg_web_texture_gl(tex)) >>> 0;
      if (name && M.sgGL) {
        const GL = M.sgGL, gl = GL.currentContext.GLctx;
        if (gl.isContextLost()) return 'lost'; /* (nothing to upload into; the game replays after recovery) */
        /* Filament caches GL state: the texture bound on the active unit and the pixel-store values it sets
           (UNPACK_ROW_LENGTH, UNPACK_ALIGNMENT). Those are saved and restored exactly. Filament 1.82 never sets
           UNPACK_SKIP_* (it offsets the pointer instead) and never binds PIXEL_UNPACK_BUFFER (OpenGLDriver.cpp
           setTextureData / readPixels), so those are left at 0 / null afterwards. */
        const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D), rl = rowLength(gl);
        gl.bindTexture(gl.TEXTURE_2D, GL.textures[name]);
        if (rl) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        if (sx) gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, sx);
        if (sy) gl.pixelStorei(gl.UNPACK_SKIP_ROWS, sy);
        gl.texSubImage2D(gl.TEXTURE_2D, level, x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, src);
        if (rl) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, rl);
        if (sx) gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
        if (sy) gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
        gl.bindTexture(gl.TEXTURE_2D, prevTex);
        return 'gl';
      }
      let ctx = typeof src.getContext === 'function' ? src.getContext('2d') : null;
      if (!ctx) { /* ImageBitmap / image: one draw into a scratch canvas */
        const c = new OffscreenCanvas(width, height); ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(src, sx, sy, width, height, 0, 0, width, height); sx = 0; sy = 0;
      }
      const img = ctx.getImageData(sx, sy, width, height);
      api.textureData(tex, new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength), { level, x, y, width, height });
      return 'bytes';
    },
    /* ---- C2: offscreen targets, views, readback, globals ---- */
    createTarget({ color, depth = 0, samples = 1, level = 0, layer = 0 }) {
      const id = ids.target.alloc(); P.begin(OP.TARGET_CREATE).u32(id).u32(color).u32(depth).u32(samples).u32(level).u32(layer).end(); return id;
    },
    destroyTarget(id) { P.begin(OP.TARGET_DESTROY).u32(id).end(); ids.target.release(id); },
    /* target 0 = an overlay on the screen; continuous: render every frame, else on renderView(id); mipmaps: regenerate
       the target texture's mip chain after each render. Choose what it draws with viewLayers(mask, id). */
    createView({ target = 0, continuous = false, mipmaps = false } = {}) {
      const id = ids.view.alloc(); P.begin(OP.VIEW_CREATE).u32(id).u32(1).u32(target).u32((continuous ? 1 : 0) | (mipmaps ? 2 : 0)).end(); return id;
    },
    destroyView(id) { P.begin(OP.VIEW_DESTROY).u32(id).end(); ids.view.release(id); },
    renderView(id, mode = 'once') { P.begin(OP.VIEW_RENDER).u32(id).u32({ once: 0, every: 1, stop: 2 }[mode]).end(); },
    /* asynchronous: resolves with { width, height, format: 'rgba8' | 'rgba32f', data (rows top first), frameRequested,
       frameDelivered } some frames later. target 0 = the screen; x, y from the bottom-left. */
    readback(target, x, y, width, height) {
      const req = nextRead++; P.begin(OP.READBACK).u32(req).u32(target).u32(x).u32(y).u32(width).u32(height).end();
      return new Promise((res) => reads.set(req, res));
    },
    /* globals: { slot (number or GLOBAL name): [x, y, z, w] }; view: 0 = all views (slots 0-31), or one view (slots 0-3) */
    globals(values, view = 0) {
      const ent = Object.entries(values);
      P.begin(OP.GLOBALS, view, 4 + 20 * ent.length).u32(ent.length);
      for (const [k, v] of ent) P.u32(GLOBAL[k] ?? +k).f32s(v, 4);
      P.end();
    },
    /* canvas size: CSS size x device pixel ratio x resolution scale, then view 1's viewport. Returns the pixel size. */
    resize(cssWidth, cssHeight, { dpr = globalThis.devicePixelRatio || 1, scale = 1 } = {}) {
      const w = Math.max(1, Math.round(cssWidth * dpr * scale)), h = Math.max(1, Math.round(cssHeight * dpr * scale));
      canvas.width = w; canvas.height = h; api.viewport(w, h); return { width: w, height: h };
    },
    caps,
    /* C2: a contiguous block of `count` ids of one type ('mesh', 'texture', 'mi', 'drawable', 'instances', ...), for tile blobs */
    reserveIds(type, count) { if (!ids[type]) throw new Error(`gfx: id type ${type}`); return ids[type].reserve(count); },
    destroyTexture(id) { P.begin(OP.TEXTURE_DESTROY).u32(id).end(); ids.texture.release(id); },
    /* ---- materials ---- */
    /* names: its parameters' numbers ([name, number] each: matNames.js paramsOf), given as it's made; any other gets the next as it's first used */
    createMaterial(filamat, names = []) {
      const id = ids.material.alloc(), b = filamat instanceof Uint8Array ? filamat : new Uint8Array(filamat);
      P.begin(OP.MATERIAL_CREATE, (4 - (b.byteLength & 3)) & 3, 4 + b.byteLength + 4).u32(id).bytes(b).end();
      params.set(id, new Map()); for (const [n, k] of names) bind(id, n, k);
      return id;
    },
    /* pre-warm (C2h): compile the material's programs ahead of its first draw; answered by a 'compiled' event.
       variants: VARIANT bits to include (0 = all); high: Filament's HIGH priority queue */
    compileMaterial(material, { variants = 0, high = false } = {}) { P.begin(OP.MATERIAL_COMPILE, high ? 1 : 0).u32(material).u32(variants).end(); },
    /* #642 D1 warm-up (gfx/core/warm.inl): one warm draw per (material, variant) on the next drawn frames, perFrame a
       frame (0: the core's 4). items: [{ material, variants: WARM bits }] */
    warmMaterials(items, perFrame = 0) {
      P.begin(OP.MATERIAL_WARM, 0, 8 + 8 * items.length).u32(items.length).u32(perFrame);
      for (const it of items) P.u32(it.material).u32(it.variants);
      P.end();
    },
    /* the loading phase (on from create): a (material, variant) first drawn while it is on counts as warmed */
    loadPhase(on) { P.begin(OP.LOAD_PHASE).u32(on ? 1 : 0).end(); },
    /* the warm-up's state and the first-draw ledger: { loading, queued, drawn, pairs, inLoading, unwarmed, skipped,
       list: [{ material, variant, frame }] } (unwarmed: first draws after loading with no warm draw: must stay 0) */
    warmInfo(cap = 1024) {
      if (dead) return null;
      const ptr = M._malloc(4 * (8 + 3 * cap));
      try {
        const n = call(() => M._sg_warm_info(ptr, 8 + 3 * cap)) >>> 0, u = new Uint32Array(M.HEAPU8.buffer, ptr, 8 + 3 * n), list = [];
        for (let i = 0; i < n; i++) list.push({ material: u[8 + 3 * i], variant: { 1: 'plain', 2: 'skinned', 4: 'shadow', 8: 'caster', 16: 'casterSkinned' }[u[9 + 3 * i]] ?? 'plain', frame: u[10 + 3 * i] });
        return { loading: !!u[0], queued: u[1], drawn: u[2], pairs: u[3], inLoading: u[4], unwarmed: u[5], skipped: u[7], list };
      } finally { M._free(ptr); }
    },
    /* the ledger's marks by material id (bits 0-1 warmed plain / skinned, 4-5 drawn plain / skinned): what was warmed and never drawn */
    warmMarks(cap = 4096) {
      if (dead) return null;
      const ptr = M._malloc(cap); try { const n = call(() => M._sg_warm_marks(ptr, cap)) >>> 0; return M.HEAPU8.slice(ptr, ptr + n); } finally { M._free(ptr); }
    },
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
    /* a material's parameters by number, for a module that writes its own MI_PARAM records; and its finished records (never VISIBILITY: that goes by visibilityRaw, which a layer's counted view reads) */
    paramIds(mi, names) { const m = miMaterial.get(mi); return names.map((n) => paramId(m, n)); },
    records(mem, at, words, count) { P.whole(mem, at, words, count); },
    setTexture(mi, name, texture, sampler = SAMPLER.make()) { const pid = paramId(miMaterial.get(mi), name); P.begin(OP.MI_TEXTURE).u32(mi).u32(pid).u32(texture).u32(sampler).end(); },
    destroyInstance(id) { P.begin(OP.MI_DESTROY).u32(id).end(); miMaterial.delete(id); ids.mi.release(id); },
    /* ---- drawables ---- */
    createDrawable({ mesh, mi, transform, layers = 1, order = 0, culling = true, hidden = false, offset = 0, count = 0xffffffff, cast = false }) {
      const id = ids.drawable.alloc();
      P.begin(OP.DRAWABLE_CREATE).u32(id).u32(mesh).u32(mi).u32(1).u32(offset).u32(count).u8v(layers).u8v(order).u8v((culling ? 1 : 0) | (cast ? 2 : 0) | (hidden ? 8 : 0)).u8v(0)
        .f32s(transform || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 16).end();
      return id;
    },
    destroyDrawable(id) { P.begin(OP.DRAWABLE_DESTROY).u32(id).end(); ids.drawable.release(id); },
    /* #642 Medium: which drawables cast into the sun's shadow map, at run time (an id or a list, cast true / false; a
       drawable made with cast: true casts from the start). Receiving is the material's (a `_sh` output always receives) */
    castShadows(ids_, cast = true) {
      const L = Array.isArray(ids_) ? ids_ : [ids_]; if (!L.length) return;
      P.begin(OP.DRAW_SHADOWS, 0, 4 + 8 * L.length).u32(L.length); for (const d of L) P.u32(d).u32(cast ? 2 : 0); P.end();
    },
    /* #642 Medium: the sun's shadow map, at run time: on with { mapSize, cascades, far (m, 0: the camera's far plane),
       nearHint, farHint, constantBias, normalBias, splits: [3] (0: Filament's), stable, lispsm }, or off. The sun's
       direction is global slot 0's (frameGlobals.js). INTERFACE.md SHADOW_CONFIG */
    shadows(on, { mapSize = 1024, cascades = 1, far = 0, nearHint = 0, farHint = 0, constantBias = 0, normalBias = 0, splits = [0, 0, 0], stable = false, lispsm = true } = {}) {
      P.begin(OP.SHADOW_CONFIG).u32((on ? 1 : 0) | (stable ? 2 : 0) | (lispsm ? 0 : 4)).u32(mapSize).u32(cascades).u32(0)
        .f32(far).f32(nearHint).f32(farHint).f32(constantBias).f32(normalBias).f32s(splits, 3).end();
    },
    /* #642 Medium 2: view 1's post-processing, at run time: on with { fxaa, bloom: { strength, threshold, add, resolution,
       levels } | null, grade: { saturation, contrast, warmth } (display space, Classic's post.js grade; 1, 1, 0 = none),
       vignette: { midPoint, roundness, feather } | null, lutSize }, or off. The owned materials do not change: the chain
       takes their display colour as it is (gfx/core/post.inl). INTERFACE.md POST_CONFIG */
    post(on, { fxaa = false, bloom = null, grade = null, vignette = null, lutSize = 0 } = {}) {
      const b = bloom || {}, G = grade || {}, V = vignette || {};
      P.begin(OP.POST_CONFIG).u32((on ? 1 : 0) | (fxaa ? 2 : 0) | (bloom ? 4 : 0) | (b.threshold ? 8 : 0) | (b.add ? 16 : 0)).u32(b.resolution || 0).u32(b.levels || 0).u32(lutSize)
        .f32(b.strength ?? 0.1).f32(G.saturation ?? 1).f32(G.contrast ?? 1).f32(G.warmth ?? 0).f32(vignette ? V.midPoint ?? 0.5 : 0).f32(V.roundness ?? 0.5).f32(V.feather ?? 0.5).f32(0).end();
    },
    /* #642 Ultra post: the screen effects over view 1, absolute state (sent again when anything in it changes): mats
       { screen, ao, aoBlur, shafts, shafts2 } material ids (none: everything let go of), each effect an object while it is
       wanted, else null: ao { radiusK, rMin, rMax, maxDist, strength }, shafts { u, v, k, tint: [3] }, shock (a number, 0
       off), shimmer { time, seg: 16 floats, par: 8 }. No effect: view 1 is drawn as without it. INTERFACE.md POST_SCREEN */
    postScreen(mats, { ao = null, shafts = null, shock = 0, shimmer = null } = {}) {
      const m = mats || {}, A = ao || {}, S = shafts || {}, Z = shimmer || {};
      P.begin(OP.POST_SCREEN).u32(mats ? (ao ? 1 : 0) | (shafts ? 2 : 0) | (shock > 0 ? 4 : 0) | (shimmer ? 8 : 0) : 0).u32(m.screen || 0).u32(m.ao || 0).u32(m.aoBlur || 0).u32(m.shafts || 0).u32(m.shafts2 || 0)
        .f32(A.radiusK ?? 0).f32(A.rMin ?? 0).f32(A.rMax ?? 0).f32(A.maxDist ?? 1).f32(A.strength ?? 0)
        .f32(S.u ?? 0).f32(S.v ?? 0).f32(S.k ?? 0).f32s(S.tint || [0, 0, 0], 3).f32(shock).f32(Z.time ?? 0).f32s(Z.seg || new Float32Array(16), 16).f32s(Z.par || new Float32Array(8), 8).end();
    },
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
      instSet.set(id, drawable); api.onInstances?.(drawable, capacity, count);
      if (!(capacity >= 1 && capacity <= MAX_INSTANCES)) { /* (the core refuses it: that drawable would draw nothing, silently) */
        instanceLimit.over.push({ drawable, capacity }); if (instanceLimit.over.length > 100) instanceLimit.over.shift();
        console.error(`render core: an instance set of ${capacity} (drawable ${drawable}) is outside the core's 1..${MAX_INSTANCES}: the core refuses it and the drawable draws nothing. Split the set over several drawables (src/gfx/layers/flora.js impNear)`);
      }
      const pid = paramId(miMaterial.get(mi), sampler);
      P.begin(OP.INSTANCES_CREATE).u32(id).u32(drawable).u32(capacity).u32(texels).u32(recordsPerRow).u32(pid).u32(count).f32s(aabb.center, 3).f32s(aabb.half, 3).end();
      return id;
    },
    /* records first .. first+count-1: 4 * texels * count floats of a Float32Array from `offset` */
    instanceData(instances, first, count, texels, rows, offset = 0) {
      const n = 4 * texels * count; rows = P.sure(rows);
      P.begin(OP.INSTANCES_DATA, 0, 12 + 4 * n).u32(instances).u32(first).u32(count).f32block(rows, offset, n).end();
    },
    /* #642 cull2: blocks of a set's records (each { first, count, box: [x0, y0, z0, x1, y1, z1] world }), culled by the
       core (frustum, and past far m horizontally): only the blocks in view drawn, packed (INTERFACE.md INSTANCES_BLOCKS).
       Send before instanceData: the core keeps the records from here on. [] : none */
    instanceBlocks(instances, blocks, far = 0) {
      P.begin(OP.INSTANCES_BLOCKS, 0, 16 + 32 * blocks.length).u32(instances).u32(blocks.length).f32(far).u32(0);
      for (const q of blocks) { const b = q.box; P.u32(q.first).u32(q.count).f32(b[0]).f32(b[1]).f32(b[2]).f32(b[3]).f32(b[4]).f32(b[5]); }
      P.end();
    },
    /* (nb blocks as the core reads them: 8 words each, u32 first, count, f32 low corner, high corner; kern/grove.h writes them) */
    instanceBlocksRaw(instances, words, nb, far = 0) { words = P.sure(words); P.begin(OP.INSTANCES_BLOCKS, 0, 16 + 32 * nb).u32(instances).u32(nb).f32(far).u32(0).f32block(words, 0, 8 * nb).end(); },
    instanceCount(instances, count) { api.onInstances?.(instSet.get(instances), 0, count); P.begin(OP.INSTANCES_COUNT).u32(instances).u32(count).end(); },
    instanceBounds(instances, aabb) { P.begin(OP.INSTANCES_BOUNDS).u32(instances).f32s(aabb.center, 3).f32s(aabb.half, 3).end(); },
    destroyInstances(id) { instSet.delete(id); P.begin(OP.INSTANCES_DESTROY).u32(id).end(); ids.instances.release(id); },
    /* (sets refused for their size: { over: [{ drawable, capacity }] }; onInstances(drawable, capacity, count), if set, sees
       every set made (capacity) and count sent (capacity 0): Layers' per-layer high-water marks, Layers.instanceReport) */
    instanceLimit, onInstances: null,
    /* ---- skinning (C2g): one skin per skeleton, shared by its drawables ---- */
    createSkin(boneCount) { const id = ids.skin.alloc(); P.begin(OP.SKIN_CREATE).u32(id).u32(boneCount).end(); return id; },
    /* matrices: Float32Array, 16 per bone, column-major object-from-bind, for bones first .. first + count - 1 */
    skinBones(skin, matrices, first = 0, count = (matrices.length / 16) | 0, offset = 0) { matrices = P.sure(matrices); P.begin(OP.SKIN_BONES, 0, 12 + 64 * count).u32(skin).u32(first).u32(count).f32block(matrices, offset, 16 * count).end(); },
    attachSkin(drawable, skin) { P.begin(OP.SKIN_ATTACH).u32(drawable).u32(skin || 0).end(); },
    destroySkin(id) { P.begin(OP.SKIN_DESTROY).u32(id).end(); ids.skin.release(id); },
    /* ---- per-frame records ---- */
    /* (view: C2, default 1 = the screen) */
    camera(worldFromCamera, projection, near, far, view = 1) { P.begin(OP.CAMERA, 0, 280).u32(view).u32(0).f64s(worldFromCamera, 16).f64s(projection, 16).f64(near).f64(far).end(); },
    clear(rgba, view = 1, enabled = true) { P.begin(OP.CLEAR).u32(view).u32(enabled ? 1 : 0).f32s(rgba, 4).end(); },
    viewport(width, height, x = 0, y = 0, view = 1) { P.begin(OP.VIEWPORT).u32(view).i32(x).i32(y).u32(width).u32(height).end(); },
    viewLayers(mask, view = 1) { P.begin(OP.VIEW_LAYERS).u32(view).u32(mask).end(); },
    /* matrices: Float32Array of 16 * count, column-major, for drawables first .. first + count - 1 */
    xformRange(first, count, matrices, offset = 0) { matrices = P.sure(matrices); P.begin(OP.XFORM_RANGE, 0, 8 + 64 * count).u32(first).u32(count).f32block(matrices, offset, 16 * count).end(); },
    xformList(drawables, matrices) {
      matrices = P.sure(matrices, 68 * drawables.length);
      P.begin(OP.XFORM_LIST, 0, 4 + 68 * drawables.length).u32(drawables.length);
      for (let i = 0; i < drawables.length; i++) P.u32(drawables[i]).f32block(matrices, 16 * i, 16);
      P.end();
    },
    visibility(drawables, visible) { P.begin(OP.VISIBILITY, 0, 4 + 4 * drawables.length).u32(drawables.length); for (let i = 0; i < drawables.length; i++) P.u32((drawables[i] | ((Array.isArray(visible) ? visible[i] : visible) ? 0x80000000 : 0)) >>> 0); P.end(); },
    /* (the record's words as a compiled module wrote them: a drawable each, its top bit shown) */
    visibilityRaw(words) { words = P.sure(words, 4 * words.length); P.begin(OP.VISIBILITY, 0, 4 + 4 * words.length).u32(words.length); for (let i = 0; i < words.length; i++) P.u32(words[i]); P.end(); },
    drawRange(drawable, offset, count) { P.begin(OP.DRAW_RANGE).u32(drawable).u32(offset).u32(count).end(); },
    /* order 0..63 = channel * 8 + priority; blendOrder 0..32767 for blended materials (globalBlend: ignore distance) */
    drawOrder(drawable, order, { blendOrder = 0, globalBlend = false } = {}) { P.begin(OP.DRAW_ORDER, globalBlend ? 1 : 0).u32(drawable).u32((order & 63) | ((blendOrder & 0x7fff) << 16)).end(); },
    drawLayers(drawable, layers) { P.begin(OP.DRAW_LAYERS).u32(drawable).u32(layers).end(); },
    /* #642: a world box [x0, y0, z0, x1, y1, z1] the core culls the drawable by (cull) and sets its priority from the
       camera's distance to (nearFirst), every frame; neither: the box taken away. INTERFACE.md DRAW_BOX */
    drawBox(drawable, box, { cull = true, nearFirst = false, far = 0, near = 0 } = {}) { /* (far > 0, with cull: also culled past far m of the box horizontally, SG_BOX_FAR; near > 0: also within near m, SG_BOX_NEAR) */
      const F = cull && far > 0, N = cull && near > 0;
      P.begin(OP.DRAW_BOX).u32(drawable).u32((cull ? 1 : 0) | (nearFirst ? 2 : 0) | (F ? 4 : 0) | (N ? 8 : 0)).f32(box[0]).f32(box[1]).f32(box[2]).f32(box[3]).f32(box[4]).f32(box[5]);
      if (N) P.f32(F ? far : 0).f32(near); else if (F) P.f32(far);
      P.end();
    },
    /* #642 near split: a ranked drawable's parts (each { offset, count, box: [x0, y0, z0, x1, y1, z1] }: an index range
       of its mesh and a world box), drawn on their own instead of it while the camera is within near m of its box
       (INTERFACE.md DRAW_PARTS); none ([]): drawn whole always */
    /* #642 cull2: { cull: true } makes them cull pieces (any drawable not instanced, not ranked; near unused): drawn as
       the pieces in view every frame, neighbours in the index (and runs at most gap triangles apart) joined in one draw */
    /* { far: true } on a ranked drawable: the near split's parts within near m, cull pieces past it (SG_PARTS_FAR) */
    /* #642 lod-far: { level: 'within' | 'beyond' } with cull (not far): each piece drawn only while the camera is within near m
       of its box / at near m or more (SG_PARTS_WITHIN / SG_PARTS_BEYOND): two levels of the same triangles as two drawables,
       their pieces with the same boxes, draw each piece once */
    /* #642 vehicles rest: { levels: lv } with cull or far: each part's own level (q.level 0 always, 1 within lv m of its box,
       2 at lv or more, SG_PARTS_LEVELS): one drawable holds the triangles two levels share and each level's own */
    drawParts(drawable, parts, near, { cull = false, far = false, gap = 0, level = null, levels = 0 } = {}) {
      const lv = level === 'within' ? 4 : level === 'beyond' ? 8 : 0, L = levels > 0;
      P.begin(OP.DRAW_PARTS, 0, 16 + (L ? 4 : 0) + 32 * parts.length).u32(drawable).u32(parts.length).f32(near).u32(((cull ? 1 : 0) | (far ? 2 : 0) | lv | (L ? 16 : 0) | (Math.min(0xffffff, Math.max(0, gap | 0)) << 8)) >>> 0);
      if (L) P.f32(levels);
      for (const q of parts) { const b = q.box; P.u32(q.offset).u32(L ? ((q.count | ((q.level || 0) << 30)) >>> 0) : q.count).f32(b[0]).f32(b[1]).f32(b[2]).f32(b[3]).f32(b[4]).f32(b[5]); }
      P.end();
    },
    /* #642: the city's occlusion culling in the core (gfx/core/occlusion.inl, INTERFACE.md OCC_*): its switch and
       settings; a drawable's occluders (each { x, y, z, ux, uz, hl, hw, hh, r, a, b: 7 numbers, ti, tj, ord, dk });
       the world boxes a drawable is tested by (flat x0 y0 z0 x1 y1 z1, ...); which drawables' occluders count; damaged
       buildings' keys (reset: none damaged first) */
    occConfig({ on, r, max, corners, tile, x0, z0 }) { P.begin(OP.OCC_CONFIG, 0, 48).u32(on ? 1 : 0).u32(max).u32(corners).u32(0).f64(r).f64(tile).f64(x0).f64(z0).end(); },
    occBoxes(drawable, L, key = null) { /* (key: a box's damage key, dk, as a number) */
      P.begin(OP.OCC_BOXES, 0, 8 + 152 * L.length).u32(drawable).u32(L.length);
      for (const o of L) { P.f64(o.x).f64(o.y).f64(o.z).f64(o.ux).f64(o.uz).f64(o.hl).f64(o.hw).f64(o.hh).f64(o.r).f64(o.a); for (let k = 0; k < 7; k++) P.f64(o.b[k]); P.i32(o.ti).i32(o.tj).u32(o.ord).u32(key ? key(o.dk) : o.dk || 0); }
      P.end();
    },
    occDraw(drawable, boxes) { const n = Math.floor(boxes.length / 6); P.begin(OP.OCC_DRAW, 0, 8 + 48 * n).u32(drawable).u32(n); for (let k = 0; k < n * 6; k++) P.f64(boxes[k]); P.end(); },
    occLive(drawables, live) { P.begin(OP.OCC_LIVE, 0, 4 + 4 * drawables.length).u32(drawables.length); for (let i = 0; i < drawables.length; i++) P.u32((drawables[i] | (live[i] ? 0x80000000 : 0)) >>> 0); P.end(); },
    occDead(keys, dead, reset = false) { P.begin(OP.OCC_DEAD, reset ? 1 : 0, 4 + 4 * keys.length).u32(keys.length); for (let i = 0; i < keys.length; i++) P.u32((keys[i] | (dead[i] ? 0x80000000 : 0)) >>> 0); P.end(); },
    /* the last drawn frame's occlusion pass (checks, diagnostics; not per frame): its counts and each tested drawable */
    occInfo(cap = 8192) {
      if (dead) return null;
      const ptr = M._malloc(4 * (cap + 8)); try { const n = call(() => M._sg_occ_info(ptr, cap + 8)) >>> 0, u = new Uint32Array(M.HEAPU8.buffer, ptr, 8 + n);
        const ids = [], hid = []; for (let i = 0; i < n; i++) { ids.push(u[8 + i] & 0x7fffffff); hid.push(u[8 + i] >>> 31 === 1); }
        return { on: !!u[0], cands: u[1], occluders: u[2], corners: u[3], pixels: u[4], tested: u[5], hidden: u[6], ids, hid };
      } finally { M._free(ptr); }
    },
    /* the last drawn frame's ranked near-first order (DRAW_BOX cull + near first; checks, diagnostics; not per frame):
       { ranked, slots, overflow, ids, slot } nearest first */
    /* the last drawn frame's near split (DRAW_PARTS; checks, diagnostics): drawables split, parts drawn, their
       triangles, part renderables made */
    /* #642 cull2: the last drawn frame's cull pieces and instance blocks (checks, diagnostics) */
    cullInfo() {
      if (dead) return null;
      const ptr = M._malloc(44); try { call(() => M._sg_cull_info(ptr)); const u = new Uint32Array(M.HEAPU8.buffer, ptr, 11);
        return { drawables: u[0], pieces: u[1], runs: u[2], tris: u[3], culledTris: u[4], sets: u[5], blocks: u[6], drawn: u[7], culled: u[8], packs: u[9], levelTris: u[10] }; } finally { M._free(ptr); }
    },
    splitInfo() {
      if (dead) return null;
      const ptr = M._malloc(16); try { call(() => M._sg_split_info(ptr)); const u = new Uint32Array(M.HEAPU8.buffer, ptr, 4); return { split: u[0], parts: u[1], tris: u[2], made: u[3] }; } finally { M._free(ptr); }
    },
    rankInfo(cap = 8192) {
      if (dead) return null;
      const ptr = M._malloc(4 * (2 * cap + 4)); try { const n = call(() => M._sg_rank_info(ptr, 2 * cap + 4)) >>> 0, u = new Uint32Array(M.HEAPU8.buffer, ptr, 4 + 2 * n);
        const ids = [], slot = []; for (let i = 0; i < n; i++) { ids.push(u[4 + 2 * i]); slot.push(u[5 + 2 * i]); }
        return { ranked: u[0], slots: u[1], overflow: u[2], ids, slot };
      } finally { M._free(ptr); }
    },
    /* #642: the city's distance levels in the core (gfx/core/citylod.inl, INTERFACE.md LOD_*): settings (reset: every
       group forgotten), a group (its cells' and furniture's ids in its order), a cell, a furniture kind (group -1: a low
       tile's), furniture gone; cityLod: the decision for the camera at (x, y, z), now (the packet so far flushed first),
       as an Int32Array view valid until the next call into the core (sg_city_lod's answer) */
    lodConfig({ levelD, furnD, farD, groupR, furnFar, visMove, farSet, reset = false }) {
      P.begin(OP.LOD_CONFIG, 0, 88).u32(levelD.length).u32((farSet ? 1 : 0) | (reset ? 2 : 0)).u32(0).u32(0); for (let k = 0; k < 4; k++) P.f64(levelD[k] ?? 0); P.f64(furnD).f64(farD).f64(groupR).f64(furnFar).f64(visMove).end();
    },
    lodGroup(group, x, z, lv, cells, furn) {
      P.begin(OP.LOD_GROUP, 0, 48 + 4 * (cells.length + furn.length)).u32(group).u32(cells.length).u32(furn.length).u32(0); for (let k = 0; k < 4; k++) P.i32(lv[k] | 0); P.f64(x).f64(z);
      for (const c of cells) P.u32(c); for (const f of furn) P.u32(f); P.end();
    },
    lodCell(cell, { box, main, all, far = null }) {
      P.begin(OP.LOD_CELL, 0, 168).u32(cell).u32(far ? 1 : 0).i32(main).i32(all).i32(far ? far.oE : 0).u32(0).f64s(box, 6).f64(far ? far.cx : 0).f64(far ? far.cz : 0).f64(far ? far.r : 0);
      for (let k = 0; k < 17; k++) P.i32(far ? far.off[k] : 0); P.u32(0).end();
    },
    lodFurn(furn, group, bb, cx, cz) { P.begin(OP.LOD_FURN, 0, 72).u32(furn).i32(group).f64s(bb, 6).f64(cx).f64(cz).end(); },
    lodDrop(furn) { P.begin(OP.LOD_DROP, 0, 4 + 4 * furn.length).u32(furn.length); for (const f of furn) P.u32(f); P.end(); },
    cityLod(x, y, z, groups, shadows, force) {
      if (dead) return null;
      if (!P.empty) send((p, n) => M._sg_submit(p, n));
      const n = call(() => M._sg_city_lod(x, y, z, groups >>> 0, shadows ? 1 : 0, force ? 1 : 0));
      if (!(n > 0)) return null;
      return new Int32Array(M.HEAPU8.buffer, call(() => M._sg_city_lod_out()), n);
    },
    /* ---- submission ---- */
    flush() { return send((p, n) => M._sg_submit(p, n)); },
    frame() { return send((p, n) => M._sg_frame(p, n)); },
    /* G1: whether the next frame() will draw (FRAME_POLICY), decided now and kept for it: a caller may ask before
       preparing the frame and leave out what only feeds the drawing when the answer is false (coreLoop.js). false
       for a dead core or a lost context. INTERFACE.md FRAME_POLICY */
    ready() { return !dead && call(() => M._sg_frame_ready()) === 1; },
    stats() {
      if (dead || call(() => M._sg_stats(statsPtr)) === -1) return { ...(lastStats || {}), dead: true };
      const u = new Uint32Array(M.HEAPU8.buffer, statsPtr, 81), f = new Float32Array(M.HEAPU8.buffer, statsPtr, 81);
      const s = { frame: u[0], rendered: u[1], drawables: u[2], draws: u[3], triangles: u[4], errors: u[5], cpuMs: f[6], gpuMs: f[7],
        layerDraws: Array.from(u.subarray(8, 16)), layerTriangles: Array.from(u.subarray(16, 24)),
        /* C2h */
        visible: u[32] === 0xffffffff ? -1 : u[32], visibleTriangles: u[33] === 0xffffffff ? -1 : u[33], layerVisible: u[34] === 0xffffffff ? null : Array.from(u.subarray(34, 42)),
        applyMs: f[42], renderMs: f[43], executeMs: f[44], statsMs: f[45],
        gpuDoneFrame: u[46], gpuLatencyMs: f[47], gpuPending: u[48],
        meshBytes: u[49], textureBytes: u[50], skinBytes: u[51], skins: u[52], skinnedDrawables: u[53], bonesUploaded: u[54],
        programs: u[55] === 0xffffffff ? -1 : u[55], compilesPending: u[56], contextLost: u[57] === 1,
        filament: { vertexBuffers: u[58], indexBuffers: u[59], textures: u[60], materials: u[61], skinningBuffers: u[62], bufferObjects: u[63], renderTargets: u[64], views: u[65] }, skipped: u[66],
        /* the global slots' uniform route: instances given new values last frame, the core's CPU ms for it */
        globalsFanout: u[67], globalsMs: f[68],
        /* G1: frames Filament's beginFrame declined since create (drawn or not, framePolicy), the policy in force */
        declined: u[69], framePolicy: u[70],
        /* frames drawn by the policy's time escape (a fence that did not signal for escapeMs or more) */
        escaped: u[71],
        /* #642 Medium: the sun's shadow map: on, its bytes (an estimate: DEPTH16 x cascades), casters shown and their triangles */
        shadowOn: u[72] === 1, shadowMapBytes: u[73], shadowCasters: u[74], shadowCasterTriangles: u[75],
        /* #642 Medium 2: post-processing: on, its colour buffer and bloom pyramid (an estimate), grading LUTs built */
        postOn: u[76] === 1, postTargetBytes: u[77], postLutBuilds: u[78],
        /* #642 Ultra post: the screen effects' own passes last frame, their targets' bytes */
        screenPasses: u[79], screenBytes: u[80], dead: false,
        heapBytes: M.HEAPU8.buffer.byteLength /* (#642 cull2: the core's wasm heap, its CPU-side copies (instance blocks' records) included) */ };
      return (lastStats = s);
    },
    /* optional stats (C2h): { culled: true } turns on the after-culling counts (visible, visibleTriangles, layerVisible) */
    statsConfig({ culled = false } = {}) { P.begin(OP.STATS_CONFIG).u32(culled ? 1 : 0).end(); },
    /* G1: whether a frame is drawn: 'pending' (the core's default: drawn while fewer than maxPending of the core's frame
       fences are unsignalled, or Filament says yes, with a time escape after escapeMs, 0 = 250), 'filament'
       (Filament's skipper alone) or 'always'; deadFences: tests only (no fence is seen to signal). framePolicy() puts
       the default back. INTERFACE.md FRAME_POLICY */
    framePolicy(mode = 'pending', maxPending = 2, { escapeMs = 0, deadFences = false } = {}) { P.begin(OP.FRAME_POLICY).u32({ filament: 0, always: 1, pending: 2 }[mode] ?? 2).u32(maxPending).u32(escapeMs).u32(deadFences ? 1 : 0).end(); },
    lastError() { const p = call(() => M._sg_last_error()); return p === -1 ? (dead?.message ?? '') : M.UTF8ToString(p); },
    destroy() {
      if (destroyed) return 0;
      const r = dead ? -1 : call(() => M._sg_web_destroy()); destroyed = true; lend(null);
      if (dead) return r; /* (a dead module's heap is not touched again) */
      P.host = null; M._free(P.o); P.o = 0; P.own = new ArrayBuffer(P.cap); P.view(); M._free(statsPtr); M._free(evPtr);
      return r;
    },
  };
  drain(); /* C2: SG_EV_CAPS from sg_create */
  idsFrom(api); return api;
}
