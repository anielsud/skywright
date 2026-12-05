// A layout chunk's fine points baked (#475): the first stage of mesh.js meshChunk at the fine level (the outlines, the
// seams, the kerbs, the walls' and lattice's and bends' and profiles' points: ~70% of fine meshing, which was ~95% of the
// stream workers' time), worked out by the bake (tools/bake/meshes.mjs, which checks every chunk meshes byte for byte
// the same from them) and stored, so the game's workers start meshing from the heights on. (The whole mesh stored was
// ~270 kB a chunk, ~1 GB for all places: past what the site can serve.)
//  - packMesh(o) -> Uint8Array (any object of numbers, strings, arrays and typed arrays): [u32 header length][header JSON, padded to 8][each typed array's bytes, 8-aligned]. The
//    header is m's shape, every typed array in it a { $t: type, o: offset, n: length } and every non-finite number a
//    { $n: 'NaN' | 'Infinity' | '-Infinity' } (JSON's own numbers round-trip doubles exactly). m.stats isn't stored.
//  - unpackMesh(buf) -> o: each typed array copied out (its own buffer: the worker transfers them one by one).
//  - pointsFrom(o): an unpacked points record as meshChunk takes it (opt.pts: its own arrays, Set and Map).
//  - Used only when it is today's: the index's mk is meshKey(MESH_CODE's texts, the place's ground grid), the chunk's mg
//    is gHash(G) of the natural ground the game works out for it, and the chunk has no edge heights of today's terrain
//    (runtime.js edgeH: those, on the layout's outer edge, are meshed as before). Otherwise the game works them out.
// (FNV-style, 32-bit, as setbacks.js hashBytes; its own copy: that module's imports stay out of the workers)
function hashBytes(u8, h = 0x811c9dc5) {
  const nw = u8.byteLength >> 2, w = (u8.byteOffset & 3) === 0 ? new Uint32Array(u8.buffer, u8.byteOffset, nw) : new Uint32Array(u8.slice(0, nw * 4).buffer);
  for (let i = 0; i < nw; i++) { h = Math.imul(h ^ w[i], 0x01000193); h ^= h >>> 15; }
  for (let i = nw * 4; i < u8.byteLength; i++) h = Math.imul(h ^ u8[i], 0x01000193);
  return h >>> 0;
}

export const MESH_V = 1;
// mesh.js and everything it imports (tools/test/bakekeys.js checks the list against mesh.js's imports)
export const MESH_CODE = ['src/layout/mesh.js', 'src/layout/format.js', 'src/layout/rules.js', 'src/layout/outline.js', 'src/layout/walls.js', 'src/layout/meshPack.js',
  'vendor/layout/delaunator.js', 'vendor/layout/robust-predicates.js', 'vendor/layout/constrainautor.mjs', 'vendor/layout/clipper1.mjs'];
const enc = new TextEncoder();
// (the code's part, then the ground grid's: tools/test/bakekeys.js checks the code's without a World)
export const meshCodeKey = (texts) => hashBytes(enc.encode(texts.join('\u0000') + '|' + MESH_V)).toString(16);
export const meshKey = (texts, grid) => meshCodeKey(texts) + '-' + hashBytes(enc.encode(JSON.stringify(grid))).toString(16);
export const gHash = (G) => hashBytes(new Uint8Array(G.buffer, G.byteOffset, G.byteLength)).toString(16);

const TYPES = { Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array };
const pad8 = (n) => (n + 7) & ~7;

export function packMesh(m) {
  const parts = []; let at = 0;
  const walk = (v) => {
    if (ArrayBuffer.isView(v)) { const t = v.constructor.name; if (!TYPES[t]) throw new Error('packMesh: ' + t); const o = at; parts.push([o, new Uint8Array(v.buffer, v.byteOffset, v.byteLength)]); at = pad8(at + v.byteLength); return { $t: t, o, n: v.length }; }
    if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) if (v[k] !== undefined && k !== 'stats') o[k] = walk(v[k]); return o; }
    return v;
  };
  const hdr = enc.encode(JSON.stringify(walk(m))), hl = pad8(hdr.length + 4) - 4, out = new Uint8Array(4 + hl + at);
  new DataView(out.buffer).setUint32(0, hl, true); out.set(hdr, 4); out.fill(32, 4 + hdr.length, 4 + hl);
  for (const [o, b] of parts) out.set(b, 4 + hl + o);
  return out;
}

export function unpackMesh(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true), base = u8.byteOffset + 4 + hl;
  if ((base & 7) !== 0) throw new Error('unpackMesh: misaligned');
  const back = (v) => {
    if (Array.isArray(v)) return v.map(back);
    if (v && typeof v === 'object') { if (v.$t) return new TYPES[v.$t](u8.buffer, base + v.o, v.n).slice(); /* (its own buffer: the worker transfers each array) */ if (v.$n) return Number(v.$n); const o = {}; for (const k in v) o[k] = back(v[k]); return o; }
    return v;
  };
  return back(JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl))));
}

export function pointsFrom(o) {
  const pairs = (a) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push([a[i], a[i + 1]]); return r; }, E = [];
  for (let i = 0; i < o.E.length; i += 3) E.push([o.E[i], o.E[i + 1], o.E[i + 2]]);
  return { PX: Array.from(o.PX), PZ: Array.from(o.PZ), kinds: Array.from(o.kinds), E, nE0: o.nE0, kerbSet: new Set(o.kerbSet), kerbFrom: new Map(pairs(o.kerbFrom)), bis: pairs(o.bis), walls: o.walls };
}
