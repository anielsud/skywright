// What the running game needs of files that only the bakes and the tests load now. Their text is in a stored file's stamp (tools/bake/network.mjs NET_CODE, layout/meshPack.js MESH_CODE,
// layout/setbacks.js SETBACK_CODE), so what is here of them is a copy, not a move: suite `pagefiles` fails where a copy and its original part. (SPLIT_LEN and SQ_*: gpuParts.js has them from here.)
import { KIND } from './format.js';

// layout/mesh.js
const EDGE_STEP = 4, LAT_PAD = 56, CELL = 4; /* (CELL: m, the physics index's; LAT_PAD: m past the chunk the rules read the ground at) */
export { EDGE_STEP };
export const latticeOf = (L, grid) => { const m = Math.ceil(LAT_PAD / grid.sp) + 1, i0 = Math.floor((L.x0 - grid.x0) / grid.sp) - m, j0 = Math.floor((L.z0 - grid.z0) / grid.sp) - m, n = Math.ceil(L.size / grid.sp) + 2 * m + 1; return { i0, j0, ni: n, nj: n }; };
export function physIndex(L, m) {
  const nc = Math.ceil(L.size / CELL), cnt = new Uint32Array(nc * nc + 1), P = m.pos, I = m.idx, nt = I.length / 3, box = (q) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let r = 0; r < 3; r++) { const v = I[q * 3 + r]; x0 = Math.min(x0, P[v * 3]); x1 = Math.max(x1, P[v * 3]); z0 = Math.min(z0, P[v * 3 + 2]); z1 = Math.max(z1, P[v * 3 + 2]); }
    const c = (v, o) => Math.max(0, Math.min(nc - 1, Math.floor((v - o) / CELL))); return [c(x0, L.x0), c(x1, L.x0), c(z0, L.z0), c(z1, L.z0)]; };
  for (let q = 0; q < nt; q++) { if (m.tk[q] === KIND.lip) continue; const [a, b, c, d] = box(q); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) cnt[j * nc + i + 1]++; } // (a portal's lip: no surface)
  for (let k = 1; k < cnt.length; k++) cnt[k] += cnt[k - 1];
  const list = new Uint32Array(cnt[nc * nc]), fill = cnt.slice(0, nc * nc);
  for (let q = 0; q < nt; q++) { if (m.tk[q] === KIND.lip) continue; const [a, b, c, d] = box(q); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) list[fill[j * nc + i]++] = q; }
  return { nc, start: cnt, list };
}
export function physAt(L, m, ix, x, z, out, memo = ix) {
  const fx = (x - L.x0) / CELL, fz = (z - L.z0) / CELL; if (!(fx >= 0 && fz >= 0 && fx < ix.nc && fz < ix.nc)) return NaN;
  const k = Math.floor(fz) * ix.nc + Math.floor(fx);
  /* (the triangle found last, first: a wheel, a hull point or a car asks about the same few square metres frame after frame,
     and a fine cell lists tens of triangles) */
  if (memo.lm === m && memo.lk === k) { const h = physTri(m, memo.lq, x, z, out); if (h === h) return h; } /* (memo: the caller's own, a traffic car's, else the chunk's) */
  for (let s = ix.start[k]; s < ix.start[k + 1]; s++) { const q = ix.list[s], h = physTri(m, q, x, z, out); if (h === h) { memo.lq = q; memo.lk = k; memo.lm = m; return h; } }
  return NaN;
}
function physTri(m, q, x, z, out) {
  const P = m.pos, I = m.idx, Y = m.phys;
  {
    const a = I[q * 3], b = I[q * 3 + 1], c = I[q * 3 + 2], ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (d === 0) return NaN;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2, E = -1e-7;
    if (l1 < E || l2 < E || l3 < E) return NaN;
    if (out) { const ux = bx - ax, uy = Y[b] - Y[a], uz = bz - az, vx = cx - ax, vy = Y[c] - Y[a], vz = cz - az; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } const l = Math.hypot(nx, ny, nz) || 1; out[0] = q; out[1] = nx / l; out[2] = ny / l; out[3] = nz / l; }
    return l1 * Y[a] + l2 * Y[b] + l3 * Y[c];
  }
  return NaN;
}

// layout/rules.js: the hi grid the natural ground is sampled on (latticeHeights: fieldK.js latticeK, compiled)
export const groundGrid = (w) => { const H = w.real.hi, F = w.real.fine; return { x0: H.x0, z0: H.z0, sp: H.sp, wl: w.loc.shore ? w.waterLevel : -Infinity, ...(F ? { f: F.f } : {}) }; };

// layout/setbacks.js
export function setbacksHeader(u8) { const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true); return { ...JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)).trim()), at: 4 + hl }; }
export function hashBytes(u8, h = 0x811c9dc5) {
  const nw = u8.byteLength >> 2, w = (u8.byteOffset & 3) === 0 ? new Uint32Array(u8.buffer, u8.byteOffset, nw) : new Uint32Array(u8.slice(0, nw * 4).buffer);
  for (let i = 0; i < nw; i++) { h = Math.imul(h ^ w[i], 0x01000193); h ^= h >>> 15; }
  for (let i = nw * 4; i < u8.byteLength; i++) h = Math.imul(h ^ u8[i], 0x01000193);
  return ((h ^ u8.byteLength) >>> 0).toString(16).padStart(8, '0');
}

// layout/walls.js, junctions.js
export const SEG_N = 13;
export const TARMAC_LIFT = { highway: 0.08, main: 0.06, street: 0.04 }; // (metres the tarmac lies over the ground it is on)

// layout/gpuParts.js
export const SPLIT_LEN = 6; // (m: a fine chunk's pavements and carriageway, lit per vertex, in edges of at most this near the camera)
export const SQ_FINE = 125, SQ_BLOCK = 250; // (m: the squares of the ground a chunk's triangles are sent in: a fine one's, a coarse one's)
