// Cliff detail's settings and its stored file, as the page has them (the meshing: cliff.js, the bakes' and tests'; compiled: kern/laying.h, chunk.h).
import { gunzipped } from '../gunzip.js';

export const CLIFF = { level: 'auto' }; // (main.js: settings.cliffDetail)
// the level a World of this tier gets: 0 off, 1 low, 2 full
export const cliffLevel = (tier, set = CLIFF.level) => (set === 'auto' || set == null ? (tier === 'low' ? 1 : 2) : Math.max(0, Math.min(2, +set || 0)));

// ---- the asset
// cliff.bin: 'SKC1', uint32 header length, JSON header { v, sub, sp, x0, z0, q, n }, int32 [ci, cj] per cell, int16
// [sub * sub] per cell, rows as steps, in two byte planes (tools/realworld/cliffs.py)
export function decodeCliff(bytes, size = 500) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SKC1') throw new Error('cliff.bin: bad header');
  const hl = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true), hdr = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
  const body = bytes.slice(8 + hl), n = hdr.n, K = new Int32Array(body.buffer, 0, n * 2), sub = hdr.sub, nv = n * sub * sub, lo = new Uint8Array(body.buffer, n * 8, nv), hi = new Uint8Array(body.buffer, n * 8 + nv, nv), D = new Int16Array(nv);
  for (let r = 0; r < nv; r += sub) { let v = 0; for (let i = r; i < r + sub; i++) { const d = (lo[i] | (hi[i] << 8)) << 16 >> 16; v = i === r ? d : v + d; D[i] = v; } } // (each row: its first value, then steps; the low bytes, then the high: cliffs.py)
  const f = hdr.sp / hdr.sub, cl = { ...hdr, f, K, D, size, chunks: new Map() };
  // each chunk's cells (a cell's lattice points reach into the chunks it touches)
  for (let c = 0; c < n; c++) { const x0 = hdr.x0 + K[c * 2] * hdr.sp, z0 = hdr.z0 + K[c * 2 + 1] * hdr.sp;
    for (let ix = Math.floor((x0 - f) / size); ix <= Math.floor((x0 + hdr.sp + f) / size); ix++) for (let iz = Math.floor((z0 - f) / size); iz <= Math.floor((z0 + hdr.sp + f) / size); iz++) { const k = ix + ',' + iz; (cl.chunks.get(k) || cl.chunks.set(k, []).get(k)).push(c); } }
  return cl;
}
const CLIFFS = new Map(); // (place id -> decoded asset, or null: none)
// the places with a cliff.bin.gz (tools/realworld/cliffs.py REGIONS; not in meta.json: that's in the network bake's key)
export const CLIFF_PLACES = new Set(['canyon', 'lauterbrunnen']); // (#597: Lauterbrunnen's from swissALTI3D 2 m)
export async function loadCliff(id) {
  if (CLIFFS.has(id)) return CLIFFS.get(id); if (!CLIFF_PLACES.has(id)) { CLIFFS.set(id, null); return null; }
  const at = `assets/real/${id}/cliff.bin.gz`; let cl; /* (missing, or not one: the load stops with its name. Not kept: the next try asks again) */
  try { const r = await fetch(at); if (!r.ok) throw new Error(`HTTP ${r.status}`); cl = decodeCliff(new Uint8Array(await gunzipped(r))); } catch (e) { throw new Error(`${at}: ${e?.message || e}`); }
  CLIFFS.set(id, cl); return cl;
}
export const cliffFor = (id) => CLIFFS.get(id) ?? null;
