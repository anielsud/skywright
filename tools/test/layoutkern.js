// Node suite: a layout chunk's whole job in compiled code (kern/layout.cpp, src/layout/layoutK.js), for a few real chunks of each place, from the bake's points (fine) and from the
// file (coarse), with cliff detail and edge heights where they have them: done, finite, and the same block when done again in memory the last job left dirty. Also the chunks and
// jobs other suites make theirs from (chunksOf, jobOf), and the module's exp, atan2 and pow.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeLayout, groundBytes, indexChunks } from '../../src/layout/format.js';
import { latticeOf, EDGE_STEP } from '../../src/layout/mesh.js';
import { latticeHeights } from '../../src/layout/rules.js';
import { cliffFor, cliffJob } from '../../src/layout/cliff.js';
import { layoutK, layoutKern } from '../../src/layout/layoutK.js';
import { partsOf } from './node/layoutblock.mjs';
import { hiGrid } from './layoutcheck.js';
import { cliffsAs } from './node/cliffs.mjs';

export const nodeSuite = { files: ['src/layout/layoutK.js', 'src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'kern/layoutPack.h', 'kern/chunkBlock.h', 'kern/roads.h', 'kern/layout.cpp', 'kern/chunk.h', 'kern/rules.h', 'kern/ribs.h', 'kern/draw.h', 'tools/test/node/layoutblock.mjs', 'tools/test/layoutkern.js'], headless: true };
const PLACES = ['nyc', 'lauterbrunnen', 'canyon', 'islands'], N = 4;
export function cases() { return [{ id: 'the maths', cost: 1 }, ...PLACES.map((place) => ({ id: `${place} chunks`, place, cost: 2 }))]; }
// (chunks that once went wrong, or have what few do: a rail bridge, a tunnel's portals, walls)
const ALSO = { nyc: ['-7,25', '-4,-3', '16,8', '-1,-14'], lauterbrunnen: ['-3,4', '17,5', '16,6'], canyon: ['-10,-22', '-17,-20'], islands: [] }, NAMED = new Map(); // (NAMED: the name a place's cliffs are under)

export function chunksOf(place, n = N) { const dir = `assets/real/${place}/layout/`, ix = JSON.parse(readFileSync(dir + 'index.json', 'utf8')), all = indexChunks(ix), roads = all.filter((c) => c.file), also = roads.filter((c) => ALSO[place].includes(c.ix + ',' + c.iz)), step = Math.max(1, Math.floor(roads.length / n)); return { dir, ix, list: [...new Set([...also, ...roads.filter((c, i) => i % step === 0), ...all.filter((c) => !c.file).slice(0, 2)])] }; }
export function jobOf(place, dir, ix, c, level, H) {
  const gz = (f) => { const b = gunzipSync(readFileSync(dir + f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, buf = c.file ? gz(c.file) : groundBytes(c.ix, c.iz, place === 'nyc').buffer, L = decodeLayout(buf), wet = place === 'islands' || place === 'nyc', grid = { x0: H.x0, z0: H.z0, sp: H.sp, f: 0, wl: wet ? H.water : -Infinity }, G = latticeHeights(H.w, grid, latticeOf(L, grid)); delete grid.f;
  // (every third chunk as if on the layout's edge: made-up heights along two sides, near the ground's)
  let edgeH = null; if ((c.ix * 7 + c.iz) % 3 === 0) { const S = L.size, n = Math.round(S / EDGE_STEP) + 1, h = (u, v) => H.w.rawHeight(L.x0 + u, L.z0 + v) + Math.sin(u * 0.05 + v * 0.03) * 0.8; edgeH = { w: Float32Array.from({ length: n }, (_, i) => h(0, i * EDGE_STEP)), n: Float32Array.from({ length: n }, (_, i) => h(i * EDGE_STEP, S)), c: [h(0, 0), null, h(0, S), h(S, S)] }; }
  const cl = cliffFor(NAMED.get(place) ?? place), cliff = cl ? cliffJob(cl, c.ix, c.iz, level, 1 + (c.ix & 1)) /* (Low's or the full detail) */ : null; return { buf, grid, G, level, edgeH, wl: wet ? H.water : null, baked: level === 'fine' && c.pm ? gz(c.pm) : null, cliff };
}
export async function runCase(c) {
  if (!c.place) { const E = layoutKern(); let r = 1; const rnd = () => ((r = Math.imul(r ^ (r >>> 15), 2654435761) + 0x6d2b79f5 >>> 0) / 4294967296), bad = []; let near = 0; for (let k = 0; k < 400000; k++) { const x = (rnd() - 0.5) * 40, y = (rnd() - 0.5) * 2000, z = (rnd() - 0.5) * 2000, p = rnd() * rnd() * 60 + 0.05; { const a = E.jsExp(x), b = Math.exp(x); if (a !== b) { near++; if (Math.abs(a - b) > b * 2.3e-16) bad.push(['exp', x]); } } { const a = E.jsAtan2(y, z), b = Math.atan2(y, z); if (a !== b) { near++; if (Math.abs(a - b) > Math.abs(b) * 2.3e-16) bad.push(['atan2', y, z]); } } const a = E.jsPowM8(p), b = Math.pow(p, -8); if (a !== b) { near++; if (Math.abs(a - b) > b * 2.3e-16) bad.push(['x ** -8', p]); } }
    return [{ name: 'exp, atan2 and x ** -8 are the browser\'s to its last bit (which differs from one machine to another)', ok: !!E && !bad.length, why: bad.length ? `${bad.length} differ, first ${bad[0]}` : `400,000 values each; ${near} of theirs a last bit off` }]; }
  const { dir, ix, list } = chunksOf(c.place), H = hiGrid(c.place), bad = []; NAMED.set(c.place, await cliffsAs(c.place)); let n = 0, tris = 0;
  // (memory a job leaves dirty for the next: nothing may be read before it's written)
  const dirty = (v) => { const E = layoutKern(); E.areset(); const p = E.aalloc(8 << 20) >>> 0; new Uint8Array(E.memory.buffer, p, 8 << 20).fill(v); };
  const done = (j, v) => { dirty(v); const K = layoutK(j, true); return K && new Uint8Array(K.B).slice(); };
  const finite = (o) => (ArrayBuffer.isView(o) ? o instanceof Float32Array || o instanceof Float64Array ? o.every(Number.isFinite) : true : o && typeof o === 'object' ? Object.values(o).every(finite) : true);
  for (const level of ['fine', 'coarse']) for (const e of list) { if (level === 'fine' && e.file && !e.pm) continue; const at = `${e.ix},${e.iz} ${level}`, A = done(jobOf(c.place, dir, ix, e, level, H), n * 37), B = done(jobOf(c.place, dir, ix, e, level, H), n * 91 + 5); n++;
    if (!A || !B) { bad.push(`${at}: not done`); continue; } if (Buffer.compare(Buffer.from(A), Buffer.from(B))) bad.push(`${at}: not the same twice`); const d = partsOf(A.buffer); tris += d.surf.idx.length / 3; if (!finite([d.surf.pos, d.surf.nrm, d.surf.box, d.parts, d.water, d.wall])) bad.push(`${at}: not finite`); }
  return [{ name: `${c.place}: chunks done, finite, the same twice`, ok: n > 0 && tris > 500 && !bad.length, why: bad.slice(0, 5).join(' | ') || `${n} chunks and levels, ${tris | 0} triangles of surface` }];
}
