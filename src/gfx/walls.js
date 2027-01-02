// The building walls' pictures, the page's side (kern/facade.h has them, for every layer that draws a wall): the stored ones fetched (src/buildings.js), what the renderer wants baked of them by
// compiled code (kern/atlas.cpp). An instance of it a bake: its memory (some 20-90 MB) goes with what is given back here.
import { WASM } from '../../vendor/kern/atlas.js';
import { instance, putIn } from '../kernMod.js';
import { buildingAtlas, WALLS, COLS, ROWS } from '../buildings.js';
import { NCELL, LEAN_VAR } from '../facades.js';
import { TEXFMT } from './gfx.js';

// The near walls' layers, stored finished and compressed (tools/bake/walls.py): a set's texels a layer across; which one a quality has. Twice as fine as the walls were at each quality: on the tablet
// that took no time, and less than half the memory (#1098). A texel is some 9 mm of a wall at Medium, 7 at High: the photographs they are of have 6
export const SETS = ['low', 'medium', 'high'], LEAN = { low: { n: 224 }, medium: { n: 336 }, high: { n: 448 } }, setOf = (q) => (q === 'ultra' ? 'high' : q), BLOCK = 6;
const LAYERS = NCELL + LEAN_VAR.length, NAMES = Object.fromEntries(Object.entries(TEXFMT).map(([k, v]) => [v, k])), at = (f) => new URL(f, document.baseURI).href;
// how this device holds them: compressed, or (none of its formats has an alpha) plain and without the finest level: as fine as they were
export function formatFor(gfx) { const f = gfx?.pictureFormat?.(BLOCK, BLOCK); return f && f !== 'etc2' ? { format: f, from: 0 } : { format: 'srgba8', from: 1 }; }
// what the worker made of a set's file, and the file of codes -> { n, format, levels: [all its layers, ...], codes }
export function leanFrom(set, { width, layers, format, levels }, all, from) {
  const n = LEAN[set].n >> from, z = NCELL * 8, c = new Float32Array(all); if (width !== n || layers !== LAYERS || levels.length !== Math.floor(Math.log2(n)) + 1 || c.length !== z * SETS.length) throw new Error(`lean-${set}: ${width} across, ${layers} layers, ${levels.length} levels, ${c.length} codes`);
  const k = SETS.indexOf(set) * z; return { n, format: NAMES[format], levels, codes: c.slice(k, k + z) };
}
export async function leanWalls(q, gfx) {
  const set = setOf(q), { format, from } = formatFor(gfx), codes = fetch('assets/walls/lean-codes.bin').then((r) => { if (!r.ok) throw new Error(`lean-codes.bin: ${r.status}`); return r.arrayBuffer(); }); codes.catch(() => {});
  const D = await new Promise((yes, no) => {
    const W = new Worker(new URL('../photoWorker.js', import.meta.url), { type: 'module' }), end = (f, v) => { W.terminate(); f(v); }; W.onerror = (e) => { e.preventDefault?.(); end(no, new Error(e.message || 'no worker')); }; W.onmessage = ({ data: d }) => (d.why ? end(no, new Error(d.why)) : end(yes, d));
    W.postMessage({ wasm: new URL('../../vendor/gfx/photo.wasm', import.meta.url).href, files: [at(`assets/walls/lean-${set}.ktx2`)], as: { [BLOCK]: TEXFMT[format] }, from });
  }); return leanFrom(set, D, await codes, from);
}

// q: a quality. -> { px: texels a cell, map, data: colour, masks, avg: the cells' averages, lean: leanWalls (null: not to be had, they are baked of the pictures here) }; plain walls if the pictures can't be had
export async function wallsOf(q, gfx) {
  const px = WALLS.find((w) => w[1] === q)[0], A = buildingAtlas(px), lean = leanWalls(q, gfx).catch((e) => { console.warn(`walls: ${e.message}: coarser ones`); return null; }); await A.ready; return { px, map: A.map.image.data, data: A.data.image.data, nrm: null, avg: A.avg.image.data, lean: await lean };
}
// what is made here with the stored ones: the cells' table; pack: the packed picture too
export function flatWalls({ px, map, data }, pack) {
  const E = instance('atlas', WASM); if (!E) throw new Error('no walls: kern/atlas.cpp'); E.areset(); const [a, b] = pack ? [map, data].map((A) => putIn(E, A, E.aalloc)) : [0, 0], p = E.flat(a, b, px, pack ? 1 : 0) >>> 0, M = E.memory.buffer, [packed, , , table] = new Float64Array(M, p, 4), w = px * COLS, h = px * ROWS;
  return { w, h, packed: pack ? new Uint8Array(M, packed, w * h * 4) : null, table: new Float32Array(M, table, NCELL * 8) };
}
// -> packed, lean, codes, table: numbers where they lie in it; n: a layer's side; layers; mips: the lean ones' smaller levels
export function bakeWalls({ px, map, data, nrm }) {
  const E = instance('atlas', WASM); if (!E) throw new Error('no walls: kern/atlas.cpp'); E.areset(); const [a, b, c] = [map, data, nrm].map((A) => (A ? putIn(E, A, E.aalloc) : 0)), p = E.walls(a, b, c, px) >>> 0, M = E.memory.buffer, [packed, lean, codes, table, n, levels, ...mip] = new Float64Array(M, p, 18), w = px * COLS, h = px * ROWS, layers = NCELL + LEAN_VAR.length;
  return { px, w, h, n, levels, layers, packed: new Uint8Array(M, packed, w * h * 4), lean: new Uint8Array(M, lean, n * n * layers * 4), codes: new Float32Array(M, codes, NCELL * 8), table: new Float32Array(M, table, NCELL * 8), mips: Array.from({ length: levels - 1 }, (_, k) => { const s = n >> (k + 1); return { size: s, data: new Uint8Array(M, mip[k], s * s * layers * 4) }; }) };
}
