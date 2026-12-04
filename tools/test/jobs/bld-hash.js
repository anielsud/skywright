// Job (a tool, not in jobs.py's default list): New York's generated buildings, hashed, to prove a change to how they
// are generated (realCity.js MeshW, the footprints, the collision boxes) leaves them byte for byte the same. Run it on
// the change and on main and compare the hashes it logs:
//   python3 tools/test/jobs.py bld-hash --quality low
//  - tall buildings: every tall mesh's arrays (positions, normals, uvs, colours, atlas, damage, indices) as written,
//    and its draw-range levels (lv, main, all), in build order;
//  - the other meshes MeshW writes (the landmarks: realLandmarks.js), in the order written;
//  - low buildings: streamed along a fixed straight line (the Battery to Harlem, 150 m up, 60 m/s, 30 Hz, the city
//    update driven as traffic drives it, under the test stepper: stepClock.js), every tile built hashed by its tile key (a tile built twice must hash the same);
//  - the collision boxes: every entry in the city's grid (tall and the low tiles standing at the end), its box and its
//    parts, after every lazy one is forced (setback.js lazyParts) and the Refiner flushed.
// Generation time (city.msTall at load, the low tiles' build time on the flight) is logged: info only.
import { toLocal } from '../../../src/realworld.js';
import { MeshW, CityScenery } from '../../../src/realCity.js';
import { farRun, farOut } from '../../../src/cityBuild.js';
import { FACADES, NCELL } from '../../../src/facades.js';
import { stepping, stepTick } from '../../../src/stepClock.js';
import { ROADS } from '../../../src/setback.js';

// a 32-bit hash over typed arrays' bytes (murmur3-style word mix; the tail bytes folded in)
export function hashArrays(arrays, h = 0x9747b28c) {
  for (const A of arrays) {
    if (!A) { h = Math.imul(h ^ 0xdead, 0x5bd1e995); continue; }
    const b = new Uint8Array(A.buffer, A.byteOffset, A.byteLength), nw = b.byteLength >> 2;
    const w = (A.byteOffset & 3) === 0 ? new Uint32Array(A.buffer, A.byteOffset, nw) : new Uint32Array(b.slice(0, nw * 4).buffer);
    for (let i = 0; i < nw; i++) { let k = Math.imul(w[i], 0xcc9e2d51); k = (k << 15) | (k >>> 17); h ^= Math.imul(k, 0x1b873593); h = (h << 13) | (h >>> 19); h = (Math.imul(h, 5) + 0xe6546b64) | 0; }
    for (let i = nw * 4; i < b.byteLength; i++) h = Math.imul(h ^ b[i], 0x5bd1e995);
    h ^= b.byteLength; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
const geoArrays = (g) => [...Object.keys(g.attributes).sort().map((k) => g.attributes[k].array), g.index?.array]; // (atl, color, dmg, normal, position, uv, index)
// (a low tile's: its walls' facade programs by what they are, not their ids: the page gives a program the city worker
// made its id when the tile comes back, so the same tile's ids depend on what else was built first, #402)
const FK = new Map(), facKey = (id) => { if (id < NCELL) return id; let h = FK.get(id); if (h == null) { const s = JSON.stringify(FACADES.optsOf(id)); h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); FK.set(id, (h >>>= 0)); } return h; };
const lowArrays = (A, g) => Object.keys(g.attributes).sort().map((k, i) => (k === 'atl' ? Uint32Array.from(A[i], (v, q) => (q % 4 ? v : facKey(v))) : A[i])).concat([A.at(-1)]);
const combine = (hs) => hashArrays([new TextEncoder().encode(hs.join(','))]);

// Hooks MeshW.mesh (the arrays as written, before the GPU upload empties them) and lowFinish (each low tile built,
// by key; its build time). Returns the recorder.
export function install() {
  const rec = { meshes: new WeakMap(), list: [], lows: new WeakSet(), low: new Map(), lowMs: 0, lowTiles: 0, lowBad: [], far: [] };
  const mesh = MeshW.prototype.mesh, step = CityScenery.prototype.buildLowStep, fin = CityScenery.prototype.lowFinish;
  MeshW.prototype.mesh = function (mat) { const m = mesh.call(this, mat); rec.meshes.set(m, geoArrays(m.geometry)); rec.list.push(new WeakRef(m)); return m; };
  // (each tile hashed as it's finished, whether built on the page (buildLowStep) or by the city worker (lowArrive): both
  // end in lowFinish, #402; lowMs: the page's build time only)
  CityScenery.prototype.buildLowStep = function (t, budget) { const t0 = performance.now(), done = step.call(this, t, budget); rec.lowMs += performance.now() - t0; return done; };
  CityScenery.prototype.lowFinish = function (t, ...a) {
    fin.call(this, t, ...a);
    const key = t.i + ',' + t.j, ms = t.meshes || (t.low && t.low !== true ? [t.low] : []); // (a tile's meshes: one per 500 m cell, realCity.js LOW_CELL)
    const h = ms.length ? combine(ms.map((m) => hashArrays(lowArrays(rec.meshes.get(m), m.geometry)))) : 'empty';
    for (const m of ms) { rec.lows.add(m); rec.meshes.delete(m); } rec.lowTiles++;
    const was = rec.low.get(key); if (was && was !== h) rec.lowBad.push(key); else rec.low.set(key, h);
  };
  // (each far job as it's finished, with what it needs to be made again and its hash: farOrder)
  const ff = CityScenery.prototype.farFinish;
  CityScenery.prototype.farFinish = function (j) {
    const gf = j.g.far, keep = { pk: gf.pk, I: gf.I, ci: j.ci, recs: j.recs, off: j.off, size: j.size, cx: gf.M.cx, cz: gf.M.cz, base: j.g.nearN }, h0 = this.farStats.hash;
    const r = ff.call(this, j); if (this.farQ?.[0] !== j) { keep.h = (this.farStats.hash - h0) >>> 0; rec.far.push(keep); } return r; // (not one sent back to be made again)
  };
  rec.uninstall = () => { MeshW.prototype.mesh = mesh; CityScenery.prototype.buildLowStep = step; CityScenery.prototype.lowFinish = fin; CityScenery.prototype.farFinish = ff; };
  return rec;
}
// (a group's near buildings: the first nearN vertices of its writer's arrays, the far copies' own vertices after them
// (realCity.js farBuilding), its index as it would be written for nearN vertices: the same bytes as before the far copies)
const nearArrays = (A, nearN) => {
  if (nearN == null) return A;
  const keys = ['atl', 'color', 'dmg', 'normal', 'position', 'uv'], N = A[keys.indexOf('position')].length / 3;
  return A.map((a, i) => (i < keys.length ? a.subarray(0, (a.length / N) * nearN) : nearN <= 65535 && !(a instanceof Uint16Array) ? Uint16Array.from(a) : a));
};
export function tallHash(city, rec) { // (each 2 km group's arrays as its writer wrote them, before its index went into the cells' meshes; the cell meshes share its vertices)
  const hs = (city.tallGroups || city.tallMeshes).map((g) => hashArrays(nearArrays(rec.meshes.get(g.m), g.nearN)) + ':' + g.lv.join('/') + '/' + g.main + '/' + g.all);
  return { n: hs.length, hash: combine(hs) };
}
// every other mesh MeshW wrote so far (the landmarks: realLandmarks.js), in the order written
// the far copies (realCity.js farBuilding, made after load: farStep), all made now: the same every run (each job in its
// own slot of its group's room: farOrder checks it)
export function farHash(city) {
  const t0 = performance.now(); city.farFlush?.(); const F = city.farStats;
  return F ? { hash: (F.hash >>> 0).toString(16).padStart(8, '0'), tris: F.tris, groupTris: F.groupTris, groupNear: F.groupNear, verts: F.verts, room: F.room, over: F.over, kept: F.kept, keptI: F.keptI, ms: performance.now() - t0 } : null;
}
// every far job finished (rec.far), made again on the page in the opposite order: each the same (its own slot of its
// group's room: realCity.js farSlots, #403; with the room first come, first served, what a job made depended on which
// jobs of its group ran before it)
export function farOrder(rec) {
  let same = 0; const bad = [];
  for (let k = rec.far.length - 1; k >= 0; k--) {
    const f = rec.far[k], p = { ci: f.ci, recs: f.recs, cx: f.cx, cz: f.cz, k: 0 }; farRun(f.pk, f.I, 0, f.size, p, () => true);
    const h = farOut(p, f.I, f.base + f.off).h >>> 0; if (h === f.h) same++; else bad.push(`${f.ci < 0 ? 'group' : 'cell ' + f.ci} (${f.recs.length} bld)`);
  }
  return { n: rec.far.length, same, bad };
}
export function otherHash(city, rec) {
  const tall = new Set([...(city.tallGroups || []), ...city.tallMeshes].map((g) => g.m)), hs = [];
  for (const r of rec.list) { const m = r.deref(); if (m && !tall.has(m) && !rec.lows.has(m) && rec.meshes.has(m)) hs.push(hashArrays(rec.meshes.get(m))); }
  return { n: hs.length, hash: combine(hs) };
}
export function lowHash(rec) {
  const keys = [...rec.low.keys()].sort();
  return { n: keys.length, built: rec.lowTiles, hash: combine(keys.map((k) => k + '=' + rec.low.get(k))), bad: rec.lowBad };
}
// every grid entry once (grid order), its box numbers and parts, the lazy ones forced, the Refiner flushed
export function boxHash(city) {
  const seen = new Set(), ents = [];
  for (const a of city.grid.values()) for (const e of a) if (!seen.has(e)) { seen.add(e); ents.push(e); }
  for (const e of ents) void e.parts;
  city.refiner.flush();
  const out = [];
  let parts = 0;
  for (const e of ents) {
    const P = e.parts, f = new Float64Array(9 + (P ? P.length * 6 : 0));
    for (let k = 0; k < 9; k++) f[k] = e[k];
    if (P) P.forEach((q, i) => { f.set([q.x, q.z, q.ux, q.uz, q.hl, q.hw], 9 + i * 6); parts++; });
    out.push(f, new Uint8Array([e.through ? 1 : 0, e.passage ? 1 : 0, e.below ? 1 : 0, e.fixed ? 1 : 0]));
  }
  return { n: ents.length, parts, hash: hashArrays(out) };
}
// the flight's ends (the Battery, Harlem; 150 m up)
export function line(W, THREE) {
  const at = ([lat, lon, h]) => { const [x, z] = toLocal(W.real.meta, lat, lon); return new THREE.Vector3(x, W.heightAt(x, z) + h, z); };
  return [at([40.7030, -74.0160, 150]), at([40.8000, -73.9500, 150])];
}
// On the baked layout (#294), what's built depends on when its chunks arrive: a low tile waits for the chunks
// under it (realCity.js update: Layout.readyIn) and for its building lines (TileLines), and the collision boxes' grid
// order follows the tiles'. So every chunk the flight would fetch (within LOAD_D of any point on it, a scan every 100 m)
// is meshed first, every tile's building lines are in, and the low tiles already built are dropped: then the flight
// builds the same tiles in the same order every run. -> what was primed, or null without the layout
export async function primeLayout(W, THREE) {
  const LY = W.layout; if (!LY) return null;
  const t0 = performance.now(), [a, b] = line(W, THREE), n = Math.ceil(a.distanceTo(b) / 100), p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) { p.lerpVectors(a, b, i / n); await LY.prime(p.x, p.z, 2500 + 150); } // (runtime.js LOAD_D, and a scan's 100 m)
  const C = W.towns.city, lines = C.lines ? await C.lines.prime() : 0;
  for (const t of C.tiles.values()) if (t.low || t.st) C.dropLow(t);
  C.queue = []; C.lastPlan = null;
  return { chunks: LY.active.size, lines, ms: performance.now() - t0 };
}
// streams the low buildings along the line (W: the World, cam: a camera, THREE)
export async function fly(W, cam, THREE, yieldEvery = 30) {
  const [a, b] = line(W, THREE), n = Math.ceil(a.distanceTo(b) / 60 * 30), v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    cam.position.lerpVectors(a, b, i / n); cam.lookAt(b); cam.updateMatrixWorld();
    stepping(() => { W.update(1 / 30, cam, v, []); W.towns.update(1 / 30, W.t, null, cam.position); stepTick(1 / 30); }); // (the test stepper: streaming budgets in work units, so what's built doesn't depend on the machine)
    if (yieldEvery && i % yieldEvery === 0) await new Promise((r) => setTimeout(r, 0));
  }
  // the tiles still queued at the end, finished (so the set built doesn't depend on the machine's speed)
  const C = W.towns.city; for (let k = 0; k < 10000 && C.queue.length; k++) stepping(() => { C.update(1 / 30, cam.position); stepTick(1 / 30); });
  return n;
}

export async function run(T) {
  const rec = install();
  try {
    let C;
    await T.step('nyc: build, hash the tall buildings', async () => {
      await T.start('Kestrel', 'nyc'); C = T.S.F.world.towns.city;
      const h = tallHash(C, rec), o = otherHash(C, rec); T.log(`BLDHASH tall ${h.hash} (${h.n} meshes, ${C.stats.tall} buildings) msTall ${C.msTall.toFixed(0)} ms`); T.log(`BLDHASH other ${o.hash} (${o.n} meshes: landmarks)`);

    });
    await T.step('nyc: stream Battery to Harlem, hash the low tiles', async () => {
      const S = T.S, F = S.F; F.paused = true;
      const pr = await primeLayout(F.world, T.THREE); if (pr) T.log(`layout primed: ${pr.chunks} chunks meshed, ${pr.lines} chunks' building lines, ${pr.ms.toFixed(0)} ms`);
      rec.low.clear(); rec.lowBad.length = 0; rec.lowTiles = 0; rec.lowMs = 0; const L0 = C.lines ? { ...C.lines.stats } : null;
      await fly(F.world, S.rig.cam, T.THREE);
      const h = lowHash(rec); T.check('every tile built twice hashed the same', !h.bad.length, h.bad.join(' '));
      const f = farHash(C), fo = farOrder(rec);
      T.check('far copies made in the opposite order: the same, job for job', fo.n > 0 && !fo.bad.length, `${fo.same} of ${fo.n} jobs${fo.bad.length ? '; differ: ' + fo.bad.slice(0, 4).join(', ') : ''}`);
      if (f) T.log(`BLDHASH far ${f.hash} (info: cells ${Math.round(f.tris)} triangles, groups ${Math.round(f.groupTris)} (near ${Math.round(f.groupNear)}), ${f.verts} own vertices in ${f.room} of room, ${f.over} buildings copied as they are for want of room; kept ${(f.kept / 1e6).toFixed(1)} MB + index ${(f.keptI / 1e6).toFixed(1)} MB till made; the rest made in ${f.ms.toFixed(0)} ms)`);
      T.log(`BLDHASH low ${h.hash} (${h.n} tiles, ${h.built} builds) lowMs ${rec.lowMs.toFixed(0)} ms (flight only)${L0 ? `; building lines ${C.lines.stats.tiles - L0.tiles} tiles, ${(C.lines.stats.ms - L0.ms).toFixed(0)} ms` : ''}`);
    }, { allowStalls: true });
    await T.step('nyc: hash the collision boxes', async () => {
      const h = boxHash(C); T.log(`BLDHASH boxes ${h.hash} (${h.n} entries, ${h.parts} parts)`);
      T.log(`BLDHASH road index built ${ROADS.built} times (${ROADS.ms.toFixed(0)} ms)${C.lines ? `; building lines: ${C.lines.stats.tiles} tiles, ${C.lines.stats.segs} pieces, ${C.lines.stats.ms.toFixed(0)} ms` : ''}`);
    });
  } finally { rec.uninstall(); }
}
