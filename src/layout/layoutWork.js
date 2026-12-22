// A baked layout chunk's meshing (worker.js's work, #404 step 4: hosted in the stream pool's workers, pool.js): from its stored bytes
// to the arrays the page hands the GPU and physics reads, all here, so a chunk's arrival is no per-vertex work on the page. In compiled
// code (layoutK.js, kern/layout.cpp); in JavaScript, to the same arrays, where that leaves one: no WebAssembly, or a fine chunk whose
// points weren't baked (its outlines worked out by mesh.js, a tool's or an edited mesh code's case: every chunk's are baked).
// In: { gen, id, uid (echoed), buf (the decompressed file), grid, G, level, edgeH (mesh.js), wl (the water level, or null:
// no water drawn), baked (optional: the bake's fine points, packed, meshPack.js: meshed from them), cliff (optional: cliff.js cliffJob, the
// chunk's cliff detail) }. Out: [{ gen, id, uid, level, m (the mesh: pos, phys, nrm, idx, tk, walls; fine: index, physics' (mesh.js
// physIndex); what physics reads in shared memory where there is some), d (what it's drawn with: draw.js drawBuffers and its railways, the
// carriageway's markings as records (roadRecords.js), cut and ordered for the GPU (gpuParts.js)), ms (it all, ms), st (its stages' ms:
// kern, the compiled job; or pts, pre, con, post, draw, rec, the JavaScript's: the points, the rest of them with their heights and the
// triangulation, the outlines fixed in it, the rest of mesh.js, draw.js and gpuParts.js, the records), at0, at1 }, transfer list].
import { decodeLayout } from './format.js';
import { physIndex } from './mesh.js';
import { meshCliff } from './cliff.js';
import { drawBuffers, railBuffers } from './draw.js';
import { roadRecords } from './roadRecords.js';
import { gpuParts } from './gpuParts.js';
import { layoutK } from './layoutK.js';
import { shareable, isShared } from '../ground.js';

const sh = (a) => { if (isShared(a)) return a; const b = shareable(a.constructor, a.length); b.set(a); return b; };
// the same job in JavaScript
export function layoutJs({ buf, grid, G, level, edgeH, wl, baked, cliff }) {
  const t0 = performance.now(), L = decodeLayout(buf), M = meshCliff(L, grid, G, level, edgeH, baked, cliff), d = drawBuffers(M, wl), s = M.stats; let tr = 0;
  d.rails = level === 'fine' ? railBuffers(L, M) : null; if (d.parts.tarmac) { d.parts.tarmac = roadRecords(d.parts.tarmac); tr = d.parts.tarmac.st.ms; } // (the railways: on the fine level's surface)
  const m = { level, pos: sh(M.pos), phys: sh(M.phys), nrm: M.nrm, idx: sh(M.idx), tk: sh(M.tk), walls: M.walls, stats: s }; if (level === 'fine') { const p = physIndex(L, m); m.index = { nc: p.nc, start: sh(p.start), list: sh(p.list) }; }
  gpuParts(m, d, level); const tri = s.constrainMs || 0, pre = s.delaunayMs || 0;
  return { m, d, st: { pts: s.outlineMs || 0, pre: Math.max(0, pre - (s.outlineMs || 0)), con: tri, post: Math.max(0, (s.totalMs || 0) - pre - tri), draw: Math.max(0, performance.now() - t0 - (s.totalMs || 0) - tr), rec: tr } };
}
// every buffer of a result a message can hand over (the shared ones need no handing)
function buffers(o, out = new Set()) { if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else if (o && typeof o === 'object') for (const k in o) if (k !== 'pc' && k !== 'stats') buffers(o[k], out); return out; }
export function layoutJob(data) {
  const t0 = performance.now(), { gen, id, uid, level } = data, r = layoutK(data) || layoutJs(data), t1 = performance.now();
  return [{ gen, id, uid, level, m: r.m, d: r.d, st: r.st || { kern: t1 - t0 }, ms: t1 - t0, at0: performance.timeOrigin + t0, at1: performance.timeOrigin + performance.now() }, [...buffers([r.m, r.d])]];
}
