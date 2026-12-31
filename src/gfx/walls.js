// The building walls' pictures, the page's side (kern/facade.h has them, for every layer that draws a wall): the stored ones fetched (src/buildings.js), what the renderer wants baked of them by
// compiled code (kern/atlas.cpp). An instance of it a bake: its memory (some 20-90 MB) goes with what is given back here.
import { WASM } from '../../vendor/kern/atlas.js';
import { instance, putIn } from '../kernMod.js';
import { buildingAtlas, WALLS, COLS, ROWS } from '../buildings.js';
import { NCELL, LEAN_VAR } from '../facades.js';

// q: a quality. -> { px: texels a cell, map, data, nrm: colour, masks, relief (null: none), avg: the cells' averages }; plain walls if they can't be had
export async function wallsOf(q) { const px = WALLS.find((w) => w[1] === q)[0], A = buildingAtlas(px); await A.ready; return { px, map: A.map.image.data, data: A.data.image.data, nrm: A.nrm?.image.data || null, avg: A.avg.image.data }; }
// -> packed, lean, codes, table: numbers where they lie in it; n: a layer's side; layers; mips: the lean ones' smaller levels
export function bakeWalls({ px, map, data, nrm }) {
  const E = instance('atlas', WASM); if (!E) throw new Error('no walls: kern/atlas.cpp'); E.areset(); const [a, b, c] = [map, data, nrm].map((A) => (A ? putIn(E, A, E.aalloc) : 0)), p = E.walls(a, b, c, px) >>> 0, M = E.memory.buffer, [packed, lean, codes, table, n, levels, ...mip] = new Float64Array(M, p, 18), w = px * COLS, h = px * ROWS, layers = NCELL + LEAN_VAR.length;
  return { px, w, h, n, levels, layers, packed: new Uint8Array(M, packed, w * h * 4), lean: new Uint8Array(M, lean, n * n * layers * 4), codes: new Float32Array(M, codes, NCELL * 8), table: new Float32Array(M, table, NCELL * 8), mips: Array.from({ length: levels - 1 }, (_, k) => { const s = n >> (k + 1); return { size: s, data: new Uint8Array(M, mip[k], s * s * layers * 4) }; }) };
}
