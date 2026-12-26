// A baked layout chunk's meshing (#404 step 4), on the page, and what a stream worker does in JavaScript: from its stored bytes
// to the block of bytes it is drawn from and the arrays physics reads, all here, so a chunk's arrival is no per-vertex work on the page. In compiled
// code (layoutK.js, kern/layout.cpp); in JavaScript, to the same arrays, where that leaves one: no WebAssembly, or a fine chunk whose
// points weren't baked (its outlines worked out by mesh.js, a tool's or an edited mesh code's case: every chunk's are baked).
// In: { gen, id, uid (echoed), buf (the decompressed file), grid, G, level, edgeH (mesh.js), wl (the water level, or null:
// no water drawn), baked (optional: the bake's fine points, packed, meshPack.js: meshed from them), cliff (optional: cliff.js cliffJob, the
// chunk's cliff detail) }. Out: { gen, id, uid, level, m (a fine chunk's mesh, what physics reads: pos, phys, idx, tk, walls, index (mesh.js
// physIndex), in shared memory where there is some; null: a coarse one's, which only shows), B (what is drawn of it, one block: kern/chunkBlock.h), ms (it all, ms), st (its stages' ms:
// kern, the compiled job; or pts, pre, con, post, draw, rec, the JavaScript's: the points, the rest of them with their heights and the
// triangulation, the outlines fixed in it, the rest of mesh.js, draw.js and gpuParts.js, the records) }. In a worker: layoutBare alone, for a
// chunk the compiled job leaves (kern/jobs.cpp CHUNK is what makes the rest).
import { decodeLayout } from './format.js';
import { physIndex } from './mesh.js';
import { meshCliff } from './cliff.js';
import { drawBuffers, railBuffers } from './draw.js';
import { roadRecords } from './roadRecords.js';
import { gpuParts } from './gpuParts.js';
import { layoutK, blockOf } from './layoutK.js';
import { shareable, isShared } from '../ground.js';

const sh = (a) => { if (isShared(a)) return a; const b = shareable(a.constructor, a.length); b.set(a); return b; };
// the same job in JavaScript
export function layoutJs({ buf, grid, G, level, edgeH, wl, baked, cliff }) {
  const t0 = performance.now(), L = decodeLayout(buf), M = meshCliff(L, grid, G, level, edgeH, baked, cliff), d = drawBuffers(M, wl), s = M.stats; let tr = 0;
  d.rails = level === 'fine' ? railBuffers(L, M) : null; if (d.parts.tarmac) { d.parts.tarmac = roadRecords(d.parts.tarmac); tr = d.parts.tarmac.st.ms; } // (the railways: on the fine level's surface)
  const m = { level, pos: sh(M.pos), phys: sh(M.phys), nrm: M.nrm, idx: sh(M.idx), tk: sh(M.tk), walls: M.walls, stats: s }; if (level === 'fine') { const p = physIndex(L, m); m.index = { nc: p.nc, start: sh(p.start), list: sh(p.list) }; }
  gpuParts(m, d, level); const tri = s.constrainMs || 0, pre = s.delaunayMs || 0;
  return { m, d, at: [L.x0, L.z0, L.size], st: { pts: s.outlineMs || 0, pre: Math.max(0, pre - (s.outlineMs || 0)), con: tri, post: Math.max(0, (s.totalMs || 0) - pre - tri), draw: Math.max(0, performance.now() - t0 - (s.totalMs || 0) - tr), rec: tr } };
}
// (and packed as the compiled one's: what a stream worker, or this thread, does for one the compiled code leaves)
export function layoutBare(data) { const { m, d, at, st } = layoutJs(data), B = blockOf(m, d, at); delete m.nrm; return { m: data.level === 'fine' ? m : null, B, st }; }
// all of it here
export function layoutJob(data) { const t0 = performance.now(), { gen, id, uid, level } = data, r = layoutK(data) || layoutBare(data), ms = performance.now() - t0; return { gen, id, uid, level, ms, st: { kern: ms }, ...r }; }
