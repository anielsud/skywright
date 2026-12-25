// A baked chunk's whole job in compiled code (kern/layout.cpp): its stored bytes in; out, what is drawn of it as one block of bytes (kern/chunkBlock.h; the page puts it into the game's
// module, which draws from it: chunksK.js) and what physics reads of it as arrays. What it makes is, to the last bit, what the JavaScript makes in steps (mesh.js, cliff.js,
// draw.js, roadRecords.js, gpuParts.js), which stays the bake's and the tools' (tools/test/layoutkern.js compares the two).
//   layoutK(job) -> { m, B } or null: no WebAssembly, or a chunk whose fine points weren't baked (its outlines worked out by mesh.js)
//   blockOf(m, d, at) -> B, the same block of what the JavaScript made (layoutWork.js layoutJs); at: [x0, z0, size]
// job: layoutWork.js's. m: a fine chunk's, null for a coarse one (nothing feels it; all: the tests want it, and the normals). The arrays physics reads (m.pos, phys, idx, tk, the index)
// are made in shared memory where there is some.
import { shareable } from '../ground.js';
import { EDGE_STEP, latticeOf } from './mesh.js';
import { LAYOUT_V } from './format.js';
import { build } from '../buildK.js';
import { SPLIT_LEN, SQ_FINE, SQ_BLOCK } from './gpuParts.js';
import { blockOut } from '../roadWork.js';
import { putIn } from '../kernMod.js';

let K; // (this thread's module, with its table of angles in)
const dec = new TextDecoder(), MATS = ['steel', 'sleeper', 'deck', 'tube', 'ballast'], pad4 = (n) => (4 - (n % 4)) % 4;
function kern() {
  const E = build(); if (!E || K?.E === E) return E && K;
  const T = new Float64Array(512); for (let k = 0; k < 256; k++) { const a = (k - 128) * Math.PI / 180; T[k * 2] = Math.cos(a); T[k * 2 + 1] = Math.sin(a); }
  const p = E.halloc(T.byteLength) >>> 0; new Float64Array(E.memory.buffer, p, 512).set(T); return (K = { E, trig: p });
}
export const layoutKern = () => kern()?.E ?? null;
const head = (u8, at, n) => JSON.parse(dec.decode(u8.subarray(at, at + n)));
export function layoutK({ buf, grid, G, level, edgeH, wl, baked, cliff }, all = false) {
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
  put(k.trig, SPLIT_LEN, SQ_FINE, SQ_BLOCK); new Float64Array(E.memory.buffer, E.layoutJob() >>> 0, i).set(J.subarray(0, i));
  if (!E.layoutRun()) return null;
  const B = blockOut(E, E.layoutPack(H.x0, H.z0, H.size)); let m = null;
  if (fine || all) {
    const mem = E.memory.buffer, O = new Uint32Array(mem, E.layoutOut() >>> 0, 160), sh = (T, s) => { const n = O[s * 2 + 1], v = shareable(T, n); v.set(new T(mem, O[s * 2], n)); return v; }, st = new Int32Array(mem, O[14], 8);
    m = { level, pos: sh(Float32Array, 0), phys: sh(Float32Array, 1), idx: sh(Uint32Array, 3), tk: sh(Uint8Array, 4), walls, stats: { points: O[1] / 3, tris: O[9], fixed: st[0], failed: st[1], softMissed: st[2], bendMissed: st[3], cliff: cliff ? { added: st[4] } : undefined } };
    if (all) m.nrm = new Float32Array(mem, O[4], O[5]).slice(); if (fine) m.index = { nc: st[5], start: sh(Uint32Array, 8), list: sh(Uint32Array, 9) };
  }
  E.atrim(); // (its arena given back: the next job's, or the ground's or the city's)
  return { m, B };
}
export function blockOf(m, d, [x0, z0, size]) {
  const { E } = kern(), P = [], N = [], C = new Int32Array(64), box = new Float64Array(384); E.areset();
  const at = (s, A, n = A.length) => { P[s] = A.length ? putIn(E, A, E.aalloc) : 0; N[s] = n; }, index = (s, I, nv) => at(s, nv > 65536 ? Uint32Array.from(I) : Uint16Array.from(I)), boxAt = (s, b) => box.set(b, s * 6); // (as the kernel leaves them: kern/chunk.h putIx, putBox, layout.cpp OUT)
  const squares = (s, L) => at(s, Float64Array.from(L.flat().flatMap((q) => [q.offset, q.count, ...q.sq, ...q.box, 0])));
  at(0, m.pos); at(2, m.nrm); const S = d.surf, G = S.groups; at(20, S.pos); at(21, S.nrm); at(22, S.ang); at(23, S.idx); squares(24, S.pc); boxAt(20, S.box); at(25, Int32Array.from({ length: G.length / 3 * 4 }, (_, k) => (k % 4 < 3 ? G[(k >> 2) * 3 + k % 4] : S.pc[k >> 2].length)));
  ['tarmac', 'walk', 'track'].forEach((n, q) => { const p = d.parts[n], s = 40 + q * 8; if (!p) return; const nv = p.pos.length / 3; at(s, p.pos); at(s + 1, p.nrm); Object.values(p.attrs).forEach(([A], k) => at(s + 2 + k, A)); index(s + 6, p.idx, nv); squares(s + 7, p.pc); boxAt(s, p.box); C.set(p.pc.map((L) => L.length), q * 8); C[q * 8 + 5] = nv; if (p.rec) { at(38, p.rec.table); C[56] = p.rec.w; C[57] = p.rec.h; } });
  if (d.water) { at(26, d.water.pos); at(27, d.water.dep); index(28, d.water.idx, d.water.dep.length); } if (d.wall) { const w = d.wall; at(30, w.pos); at(31, w.nrm); at(32, w.uv); index(33, w.idx, w.pos.length / 3); }
  if (d.rails) { MATS.forEach((n, q) => { const s = 64 + q * 3, r = d.rails; if (!r.pos[n]?.length) return; at(s, r.pos[n]); at(s + 1, r.nrm[n]); index(s + 2, r.idx[n], r.pos[n].length / 3); }); at(79, Float64Array.from(d.rails.piers)); }
  at(10, C); at(12, box); const O = new Uint32Array(E.memory.buffer, E.layoutOut() >>> 0, 160); for (let s = 0; s < 80; s++) { O[s * 2] = P[s] || 0; O[s * 2 + 1] = N[s] || 0; }
  const B = blockOut(E, E.layoutPack(x0, z0, size)); E.atrim(); return B;
}
