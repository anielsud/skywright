// A city's street trees, baked (tools/realworld/streettrees.py: assets/real/<id>/trees.bin.gz, New York's 2015 Street
// Tree Census, ~650k living trees). Flora plants them as fixed trees (flora.js: its cells' 'extra' trees, part of the
// sparse far layer too), so a cell's street trees are there at every distance its cell is made, and at Low past the
// tree candidates' reach as well (Flora STREET_R: cells with only these). The cover map (OSM) is paved everywhere but
// the parks and the photo can't see them, so without this Brooklyn, Queens and the Bronx had no trees at all.
// Format (streettrees.py): 'STR1', uint32 C; int16 ci[C], cj[C]; uint32 start[C + 1]; uint16 x[N], z[N] (cm from the
// 275 m cell's corner); uint8 dbh[N] (inches).
import { CELL } from './floraGen.js';

export const STREET_TREES = { nyc: true }; // (places with a trees.bin.gz)

export function decodeStreetTrees(bytes) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'STR1') throw new Error('trees.bin: bad header');
  const b = bytes.slice().buffer, C = new DataView(b).getUint32(4, true);
  const ci = new Int16Array(b, 8, C), cj = new Int16Array(b, 8 + 2 * C, C), start = new Uint32Array(b, 8 + 4 * C, C + 1), N = start[C];
  const o = 8 + 8 * C + 4, X = new Uint16Array(b, o, N), Z = new Uint16Array(b, o + 2 * N, N), D = new Uint8Array(b, o + 4 * N, N);
  const at = new Map(); for (let k = 0; k < C; k++) at.set(ci[k] + ',' + cj[k], k);
  return { C, N, ci, cj, start, X, Z, D, at };
}
export async function loadStreetTrees(id) {
  if (!STREET_TREES[id]) return null;
  try {
    const r = await fetch(`assets/real/${id}/trees.bin.gz`); if (!r.ok) return null;
    const s = new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip'));
    return decodeStreetTrees(new Uint8Array(await new Response(s).arrayBuffer()));
  } catch (e) { console.warn('[street trees]', e); return null; }
}
// a cell's street trees as Flora's extra trees: [x, z, scale, variant] per tree (flora.js addTrees' layout); vars: the
// broadleaf group's variants, or the street species' by age ({ y, m, o }, flora.js). Scale from the trunk: a young tree (3 in) about two thirds of the young model, an old plane tree full.
export function cellTrees(S, key, vars) {
  const k = S.at.get(key); if (k === undefined) return null;
  const x0 = S.ci[k] * CELL, z0 = S.cj[k] * CELL, a = [];
  for (let q = S.start[k]; q < S.start[k + 1]; q++) {
    const x = x0 + S.X[q] / 100, z = z0 + S.Z[q] / 100, h = ((Math.imul(S.X[q], 73856093) ^ Math.imul(S.Z[q], 19349663)) >>> 0);
    const D = S.D[q], j = 0.92 + (h % 17) / 100;
    if (Array.isArray(vars)) { a.push(x, z, Math.min(1, 0.45 + 0.03 * D) * j, vars[(h >>> 5) % vars.length].idx); continue; }
    // (vars by age, flora.js: a young model for a thin trunk, an old one for a thick one, each scaled within its class.
    // Heights (#600, models' tops fitted to H): a 3 in trunk 4-8 m, a 12 in one 11-18 m, an old 20-30 in plane 20-23 m)
    const [L, sc] = D < 6 && vars.y.length ? [vars.y, 0.45 + 0.07 * D] : D >= 18 && vars.o.length ? [vars.o, Math.min(1, 0.8 + 0.008 * D)] : [vars.m, Math.min(1, 0.6 + 0.03 * D)];
    a.push(x, z, sc * j, L[(h >>> 5) % L.length].idx);
  }
  return a;
}
