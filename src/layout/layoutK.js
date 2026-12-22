// A baked chunk's whole job in compiled code (kern/layout.cpp): its stored bytes in, everything the page draws and feels of it out, as
// finished typed arrays. What it makes is, to the last bit, what the JavaScript makes in steps (mesh.js, cliff.js, draw.js,
// roadRecords.js, gpuParts.js), which stays the bake's and the tools' (tools/test/layoutkern.js compares the two).
//   layoutK(job) -> { m, d } or null: no WebAssembly, or a chunk whose fine points weren't baked (its outlines worked out by mesh.js)
// job: layoutWork.js's. The arrays physics reads (m.pos, phys, idx, tk, the index) are made in shared memory where there is some.
import { instance, outOf } from '../kernMod.js';
import { shareable } from '../ground.js';
import { EDGE_STEP, latticeOf } from './mesh.js';
import { LAYOUT_V } from './format.js';
import { WASM } from '../../vendor/kern/layout.js';
import { SPLIT_LEN, SQ_FINE, SQ_BLOCK } from './gpuParts.js';

let K, KEEP = 48 << 20; // (the arena given back after a job that took it past this)
const dec = new TextDecoder(), MATS = ['steel', 'sleeper', 'deck', 'tube', 'ballast'], pad4 = (n) => (4 - (n % 4)) % 4;
function kern() {
  if (K !== undefined) return K; const E = instance('layout', WASM); if (!E) return (K = null);
  const T = new Float64Array(512); for (let k = 0; k < 256; k++) { const a = (k - 128) * Math.PI / 180; T[k * 2] = Math.cos(a); T[k * 2 + 1] = Math.sin(a); }
  const p = E.halloc(T.byteLength) >>> 0; new Float64Array(E.memory.buffer, p, 512).set(T); return (K = { E, trig: p });
}
export const layoutKern = () => kern()?.E ?? null;
const head = (u8, at, n) => JSON.parse(dec.decode(u8.subarray(at, at + n)));
export function layoutK({ buf, grid, G, level, edgeH, wl, baked, cliff }) {
  const k = kern(); if (!k) return null; const { E } = k, fine = level === 'fine', u8 = new Uint8Array(buf), hl = new DataView(buf).getUint32(0, true), H = head(u8, 4, hl);
  if (H.v !== LAYOUT_V) throw new Error(`layout v${H.v}, want ${LAYOUT_V}`); if (fine && !baked && (H.runs || H.na)) return null; if (!fine && !H.ne && (H.runs || H.na)) return null;
  E.areset(); const bytes = (a) => { const p = E.aalloc(a.byteLength + 16) >>> 0; new Uint8Array(E.memory.buffer, p, a.byteLength).set(a instanceof Uint8Array ? a : new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); return p; };
  const base = bytes(u8), J = new Float64Array(80), ne = H.ne || [0, 0, 0, 0], lat = latticeOf(H, grid); let o = 4 + hl; const at = {};
  for (const [n, b] of [['rk', H.runs * 8], ['rn', H.runs * 2], ['r0', H.runs * 12], ['rd', Math.max(0, H.sp - H.runs) * 4], ['rh', Math.max(0, H.st - H.runs) * 2], ['jx', H.jn * 16], ['jg', H.jn * 4], ['ac', H.na * 2], ['ak', H.na], ['a0', H.na * 8], ['ad', Math.max(0, H.ap - H.na) * 4], ['eg', 0]]) { at[n] = base + o; o += b + pad4(b); } // (format.js SPEC)
  let jp = 0; if (H.jp?.length) { const f = new Uint8Array(H.jn); for (const q of H.jp) f[q] = 1; jp = bytes(f); }
  let i = 0; const put = (...v) => { for (const x of v) J[i++] = x; };
  put(H.x0, H.z0, H.size, H.city ? 1 : 0, H.wj ? 1 : 0, grid.x0, grid.z0, grid.sp, grid.f || 0, grid.wl ?? -Infinity, wl ?? NaN, lat.i0, lat.j0, lat.ni, lat.nj, fine ? 1 : 0, H.runs, H.jn, at.rk, at.rn, at.r0, at.rd, at.rh, H.su ? bytes(Float64Array.from(H.su)) : 0, at.jx, at.jg, jp, bytes(G), at.eg, ...ne);
  let walls = null;
  if (fine && baked) { const b = baked instanceof Uint8Array ? baked : new Uint8Array(baked), n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), P = head(b, 4, n), q = bytes(b.subarray(4 + n)), a = (v) => q + v.o; // (meshPack.js packMesh)
    put(P.PX.n, a(P.PX), a(P.PZ), a(P.kinds), P.E.n / 3, a(P.E), P.nE0, P.kerbSet.n, a(P.kerbSet), P.kerbFrom.n / 2, a(P.kerbFrom), P.bis.n / 2, a(P.bis), P.walls?.n || 0, P.walls ? a(P.walls) : 0);
    if (P.walls?.n) walls = new Float32Array(b.slice(4 + n + P.walls.o, 4 + n + P.walls.o + P.walls.n * 4).buffer); else walls = new Float32Array(0); }
  else { for (let q = 0; q < 15; q++) put(0); if (fine) walls = new Float32Array(0); }
  const side = (s) => (edgeH?.[s] ? bytes(Float32Array.from(edgeH[s])) : 0), c = edgeH?.c;
  put(side('w'), side('e'), side('s'), side('n'), Math.round(H.size / EDGE_STEP) + 1, c ? 1 : 0, ...[0, 1, 2, 3].map((q) => c?.[q] ?? NaN));
  if (cliff) put(1, cliff.x0, cliff.z0, cliff.f, cliff.I0, cliff.J0, cliff.n, bytes(cliff.R), cliff.plan ? cliff.plan[0] : 0, cliff.plan ? cliff.plan[1] : 0); else for (let q = 0; q < 10; q++) put(0);
  put(k.trig, SPLIT_LEN, SQ_FINE, SQ_BLOCK); new Float64Array(E.memory.buffer, E.jobAt() >>> 0, i).set(J.subarray(0, i));
  if (!E.run()) return null;
  const mem = E.memory.buffer, O = new Uint32Array(mem, E.outAt() >>> 0, 320), get = (T, s) => outOf(E, T, O[s * 2], O[s * 2 + 1]), sh = (T, s) => { const n = O[s * 2 + 1], v = shareable(T, n); v.set(new T(mem, O[s * 2], n)); return v; }, C = new Int32Array(mem, O[20], 64), st = new Int32Array(mem, O[14], 8);
  const idx16 = (s, nv) => { const v = new Uint32Array(mem, O[s * 2], O[s * 2 + 1]); return nv > 65536 ? v.slice() : Uint16Array.from(v); }, box = (P) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let v = 0; v < P.length; v += 3) for (let q = 0; q < 3; q++) { const x = P[v + q]; if (x < b[q]) b[q] = x; if (x > b[q + 3]) b[q + 3] = x; } return b; };
  // (pieces: [{ offset, count, sq (its square of the ground), box }] a range)
  const pieces = (s, counts) => { const A = new Float64Array(mem, O[s * 2], O[s * 2 + 1]); let a = 0; return counts.map((n) => { const L = []; for (let q = 0; q < n; q++, a += 11) L.push({ offset: A[a], count: A[a + 1], sq: [A[a + 2], A[a + 3]], box: Array.from(A.subarray(a + 4, a + 10)) }); return L; }); };
  const m = { level, pos: sh(Float32Array, 0), phys: sh(Float32Array, 1), nrm: get(Float32Array, 2), idx: sh(Uint32Array, 3), tk: sh(Uint8Array, 4), walls, rib: null, stats: { points: O[1] / 3, tris: O[9], fixed: st[0], failed: st[1], softMissed: st[2], bendMissed: st[3], cliff: cliff ? { added: st[4] } : undefined } };
  if (fine) m.index = { nc: st[5], start: sh(Uint32Array, 8), list: sh(Uint32Array, 9) };
  const gr = Array.from(new Int32Array(mem, O[50], O[51])), groups = [], cnt = []; for (let q = 0; q < gr.length; q += 4) { groups.push(gr[q], gr[q + 1], gr[q + 2]); cnt.push(gr[q + 3]); }
  const surf = { pos: get(Float32Array, 20), nrm: get(Float32Array, 21), ang: get(Float32Array, 22), idx: get(Uint32Array, 23), groups, pc: pieces(24, cnt) }; surf.box = box(surf.pos);
  const part = (s, id, names) => { if (!O[(s + 6) * 2 + 1]) return null; const [n0, n1, n2, n3, vAt, nv] = C.subarray(id * 8, id * 8 + 6), cut = n2 + n3 > 0, P = { pos: get(Float32Array, s), nrm: get(Float32Array, s + 1), attrs: {}, idx: idx16(s + 6, nv), vAt, cut, pc: pieces(s + 7, [n0, n1, n2, n3]) }; names.forEach(([n, z], q) => { P.attrs[n] = [get(Float32Array, s + 2 + q), z]; }); P.box = box(P.pos); return P; };
  const WALK = [['uv', 2], ['rinfo', 3], ['rjunc', 4]], parts = { tarmac: part(40, 0, [['rid', 1]]), walk: part(48, 1, WALK), track: part(56, 2, WALK) };
  if (parts.tarmac) { const [w, h, n, t0, t1, rounds, vIn, vOut] = C.subarray(56, 64), R = new Float64Array(mem, O[22], 4); parts.tarmac.rec = { table: get(Float32Array, 38), w, h, n }; parts.tarmac.st = { tris: t0, trisOut: t1, rounds, vIn, vOut, records: n, area: { v: R[0], d: R[1], lines3: R[2], mouths2: R[3] }, ms: 0 }; }
  const water = O[53] ? { pos: get(Float32Array, 26), dep: get(Float32Array, 27), idx: idx16(28, O[55]) } : null; let rails = null;
  if (fine) { const r = { pos: {}, nrm: {}, idx: {}, box: {}, piers: Array.from(new Float64Array(mem, O[158], O[159])) }; let any = O[159] > 0; MATS.forEach((n, q) => { const s = 64 + q * 3; if (!O[s * 2 + 1]) return; any = true; r.pos[n] = get(Float32Array, s); r.nrm[n] = get(Float32Array, s + 1); r.idx[n] = idx16(s + 2, O[s * 2 + 1] / 3); r.box[n] = box(r.pos[n]); }); if (any) rails = r; }
  const wall = O[61] ? { pos: get(Float32Array, 30), nrm: get(Float32Array, 31), uv: get(Float32Array, 32), idx: idx16(33, O[61] / 3) } : null;
  if (water) water.box = box(water.pos); if (wall) wall.box = box(wall.pos);
  if (E.memory.buffer.byteLength > KEEP) { E.atrim(); if (E.memory.buffer.byteLength > KEEP * 2) K = undefined; } // (memory never shrinks: past twice that, a new instance next time)
  return { m, d: { surf, water, parts, rails, wall } };
}
