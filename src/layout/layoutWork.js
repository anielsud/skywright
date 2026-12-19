// A baked layout chunk's meshing (worker.js's work, #404 step 4: hosted in the stream pool's workers, pool.js): mesh.js
// meshes it, draw.js works out what it's drawn with (the surface, the streets, the water, the railways).
// In: { gen, id, uid (echoed), buf (the decompressed file), grid, G, level, edgeH (mesh.js), wl (the water level, or null:
// no water drawn), baked (optional: the bake's fine points, packed, meshPack.js: meshed from them), cliff (optional: cliff.js cliffJob, the chunk's cliff detail), rec (New mode, #642 P3: the carriageway's markings as
// record ids and a record table, roadRecords.js, in place of aM0..aM9) }. Out: [{ gen, id, uid, level, m (the mesh, without its ribbons), d (draw.js drawBuffers), ms (meshing
// and drawing, ms), st (its stages' ms: pts, the points (outlines; 0-ish when baked); pre, the rest of the points, their heights and the
// Delaunay triangulation; con, the outlines fixed in it; post, the rest of mesh.js; draw, the file decoded, the points unpacked and draw.js), at0, at1 }, transfer list].
import { decodeLayout } from './format.js';
import { meshCliff } from './cliff.js';
import { drawBuffers, railBuffers, drawTransfer } from './draw.js';
import { roadRecords } from './roadRecords.js';

export function layoutJob(data) {
  const t0 = performance.now(), { gen, id, uid, buf, grid, G, level, edgeH, wl, baked, cliff, rec } = data, L = decodeLayout(buf), m = meshCliff(L, grid, G, level, edgeH, baked, cliff), d = drawBuffers(m, wl); // (baked: the bake's fine points of it, packed: meshPack.js, #475)
  d.rails = level === 'fine' ? railBuffers(L, m) : null; // (the railways: on the fine level's surface)
  m.rib = null; // (the street ribbons: only drawn, and d has them by material)
  let tr = 0; if (rec && d.parts.tarmac) { const r = roadRecords(d.parts.tarmac); d.parts.tarmac = r; tr = r.st.ms; } // (New mode: the records' stage, rec)
  const s = m.stats, tri = s.constrainMs || 0, pre = s.delaunayMs || 0, t1 = performance.now(); // (where its time went, #475: runtime.js onLay, flight_perf jobs)
  const st = { pts: s.outlineMs || 0, pre: Math.max(0, pre - (s.outlineMs || 0)), con: tri, post: Math.max(0, (s.totalMs || 0) - pre - tri), draw: Math.max(0, t1 - t0 - (s.totalMs || 0) - tr) }; if (rec) st.rec = tr;
  return [{ gen, id, uid, level, m, d, st, ms: t1 - t0, at0: performance.timeOrigin + t0, at1: performance.timeOrigin + performance.now() }, [m.pos.buffer, m.phys.buffer, m.ang.buffer, m.nrm.buffer, m.idx.buffer, m.tk.buffer, ...(m.walls ? [m.walls.buffer] : []), ...drawTransfer(d), ...(d.parts.tarmac?.rec ? [d.parts.tarmac.rec.table.buffer] : [])]];
}
