// Bakes the road layout's chunks (#294; src/layout/bake.js) on this machine and writes them under
// assets/real/<id>/layout/ (committed: nothing is baked on a runner). Deterministic: the same code and data give the
// same bytes (no times or randomness; gzip without a timestamp), so a re-bake with nothing changed changes no file.
//
// Every place, its checks and the setbacks overlay in one go, with a summary (and --verify: "no diff"): tools/bake/all.mjs.
//
//   node --import ./tools/test/node/setup.mjs tools/bake/layout.mjs nyc:all
//   node --import ./tools/test/node/setup.mjs tools/bake/layout.mjs lauterbrunnen:-4,-3 nyc:-7,25:-6,25
//     (place:all: every CHUNK-metre square of the layout's extent: the World's core and every one with roads, closed and
//     with no holes (extentOf); a chunk with nothing of the network in reach is only ground: no file, listed in the index's
//     `ground` (format.js groundBytes); or place:ix,iz[:ix,iz...]. A place:all bake is one height solve; a scoped one
//     (place:ix,iz...) solves locally, held to the committed full bake (holdOpts, below; tools/roads/README.md "Scoped
//     bakes"): its chunks come out byte for byte as a full bake's. Chunks more than 2 apart are baked as separate areas, each
//     its own local solve, on one World)
// A chunk that fails a check isn't baked: it keeps today's roads,
// listed in the index's fallback with why. Every baked chunk is checked the game's way (layout-check.mjs, on a worker
// per core): fixed edges, cover, holes, tarmac drawn - physics, kerbs not physics, the markings on their street's centre
// line (markcheck.mjs: within DRIFT_MAX), and each shared edge between two baked chunks, at every pair of levels. Writes each chunk as <ix>_<iz>.<hash>.bin.gz (hash: of its bytes) and the
// place's index.json; removes the files the new index no longer names.
import { writeFileSync, readdirSync, unlinkSync, mkdirSync, readFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { serialize, deserialize } from 'node:v8';
import { worldAt } from '../test/node/world.mjs';
import { loadReal } from '../../src/realworld.js';
import { LOCATIONS } from '../../src/world.js';
import { bakeLayout } from '../../src/layout/bake.js';
import { CHUNK, LAYOUT_V, decodeLayout, indexChunks, withEdge } from '../../src/layout/format.js';
import { latticeOf } from '../../src/layout/mesh.js';
import { MESH_CODE, meshKey } from '../../src/layout/meshPack.js';
import { groundGrid, latticeHeights } from '../../src/layout/rules.js';
import { DRIFT_MAX } from './markcheck.mjs';
import { groundOf, mergeGround } from './groundcheck.mjs';
import { onWorkers, workers } from './pool.mjs';
import { placeRoads, placeRoadsSync, matchCorrections } from '../roads/place.mjs';
import { loadSurface, surfaceHeights, surfaceChunks, hasEdge } from './surface.mjs';

globalThis.SKY_LAYOUT_BAKE = true; /* (the World as the game builds it with the layout on: realworld.js decksOverRails) */
globalThis.SKY_LAYOUT ??= false; globalThis.SKY_LAYOUT_LAZY = false; /* (the layout is baked from today's network and ground: the World without the layout's chunks or setbacks read, node/world.mjs lazyLayout; setbacks.mjs run as a script turns the layout on) */
const key = (ix, iz) => ix + ',' + iz, WARN = 0.02, LX_FAIL = 0.05, RAIL_FAIL = 0.1;
// (two chunks' points on their shared edge, "along@height" sorted: the same points at the same heights. Along to within
// EDGE_ALONG m: each chunk works out where a road's edge crosses the chunk's border from its own copy of the network, and
// a crossing at x.xx5 rounds to two different centimetres, #603 step 4c's -12,-15|-12,-14: 5 mm apart at one height)
const EDGE_ALONG = 0.011, sameEdge = (a, b) => a.length === b.length && a.every((p, i) => { if (p === b[i]) return true; const [u, h] = p.split('@'), [v, g] = b[i].split('@'); return h === g && Math.abs(+u - +v) <= EDGE_ALONG; });
/* (a scoped bake's holds, holdOpts below: here, before the script's bakes run) */
const REPO = fileURLToPath(new URL('../../', import.meta.url)), FREE = +(process.env.LAYOUT_FREE || 2500), HOLD = 150, REF_KEEP = 4;
export const refKey = (indexText) => { const ix = JSON.parse(indexText); delete ix.mk; return createHash('sha1').update(JSON.stringify(ix)).digest('hex'); }; /* (the layout's index without its mesh code key: a restamp, restamp.mjs, keeps it) */
if (import.meta.url === pathToFileURL(process.argv[1]).href) { // (run as a script; all.mjs calls bakePlace)
  const args = process.argv.slice(2);
  if (!args.length) { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); process.exit(1); }
  for (const a of args.flatMap(areasOf)) await bakePlace(a); /* (each area on its own, on one World) */
  process.exit(process.exitCode || 0);
}
// a scoped bake's chunks split into areas: chunks within 2 of each other (8-neighbour) one area, each baked on its own (its
// own local solve: three test areas across the city as one would solve most of it) -> ['place:ix,iz:...', ...]
export function areasOf(a) {
  const [id, ...cs] = a.split(':'); if (!cs.length || cs[0] === 'all' || cs[0] === 'rails') return [a];
  const left = new Set(cs.map((c) => c.split(',').map(Number).join(','))), out = [];
  while (left.size) { const [s0] = left, comp = [s0]; left.delete(s0);
    for (let q = 0; q < comp.length; q++) { const [i, j] = comp[q].split(',').map(Number); for (const k of [...left]) { const [p, r] = k.split(',').map(Number); if (Math.abs(p - i) <= 2 && Math.abs(r - j) <= 2) { left.delete(k); comp.push(k); } } }
    out.push(id + ':' + comp.join(':')); }
  return out;
}
// a scoped bake's World: with the network bake loaded when it's keyed to today's data and network code (as the game loads
// it: the same roads as working them out, src/netBake.js; ~9 s of New York's World instead of ~24). A full bake works it
// out (it writes net.bin.gz). SKY_NETBAKE=0: worked out here too
export async function scopedWorld(id) {
  /* (the place's data loaded first, offline as worldAt loads it (node/world.mjs), the network bake handed to it; worldAt
     then builds the World on that same data: loadReal keeps it) */
  if (process.env.SKY_NETBAKE !== '0') { const f0 = globalThis.fetch; globalThis.fetch = (u, o) => (/^https?:|geo\.bin$/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : f0(u, o));
    try { const D = await loadReal(LOCATIONS[id], 'low'), f = `assets/real/${id}/net.bin.gz`; if (D.net && !D.net.bytes && existsSync(f)) D.net.bytes = new Uint8Array(gunzipSync(readFileSync(f))); } finally { globalThis.fetch = f0; } }
  const { world } = await worldAt(id), prep = process.env.SKY_NETBAKE !== '0'; console.log(`${id}: network ${world.netBytes ? 'worked out' + (prep ? ' (net.bin.gz is keyed to other data or network code)' : '') : 'from net.bin.gz'}`); return world;
}
// one place's bake (a: 'place:all' or 'place:ix,iz[:...]'); world: its World if it's built already; asksOf(world) ->
// Map('ix,iz' -> Float64Array x, z, ...): points whose height on the chunk's fine mesh the checks give back (setbacks.mjs
// tallCorners); cache: cache.mjs openCache's, for a whole place (place:all): the solve and each chunk's checks given back
// when their inputs haven't changed (the World is then built only if a later step needs it: the summary's world()).
// -> a summary for all.mjs (heights: the asks' answers in the chunks that passed)
export async function bakePlace(a, world, asksOf, cache) {
  const [id, ...cs] = a.split(':'), t0 = performance.now(), C = cs[0] === 'all' ? cache : null;
  const W = async () => (world ||= cs[0] === 'all' ? (await worldAt(id)).world : await scopedWorld(id)); /* (a scoped bake's: the network bake loaded, scopedWorld) */
  // ---- the solve: the World, which chunks, the height solve, each chunk's ground lattice (or all that from the cache)
  const hit = C?.get(`${id}/solve`, a); let P = hit?.value, solveKey = hit?.key;
  if (!P) { await W(); P = await solvePlace(id, cs, world, asksOf, performance.now()); if (C) solveKey = C.put(`${id}/solve`, C.traced(), a, P); }
  const { seen, bt, extent, extra, fallback, r, grid, G: Gs, asks } = P, tb = hit ? t0 : P.tb;
  const tc = performance.now();
  // ---- the checks, the game's way, a worker per core (a chunk whose inputs haven't changed: its last result)
  const jobs = r.chunks.map(({ ix, iz, bytes }, q) => ({ ix, iz, buf: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), G: Gs[q], Q: asks?.get(key(ix, iz)) })); // (Q: points to give the fine mesh's height at, for setbacks.mjs)
  const code = C && C.stamp(C.importsOf(new URL('./layout-check.mjs', import.meta.url))), gridKey = C && C.hash(JSON.stringify(grid)), ckey = C ? jobs.map((j) => C.hash(key(j.ix, j.iz), new Uint8Array(j.buf), j.G, j.Q || '', gridKey, code, 'own-chunk')) : []; /* ('own-chunk': before it, results were kept under other chunks' keys, below: those entries never given back) */
  const old = C ? jobs.map((j, q) => C.getK(id + '/chunks', ckey[q])) : [], todo = jobs.filter((j, q) => !old[q]);
  const N = workers(todo.length), checking = todo.length ? onWorkers(new URL('./layout-check.mjs', import.meta.url), todo, { grid }, N) : Promise.resolve([]);
  // (meanwhile, here, if the World is built: each chunk's ground against today's terrain base, groundcheck.mjs; reported
  // for those that pass)
  const groundAt = (w, q) => { const b = r.chunks[q].bytes; return groundOf(w, decodeLayout(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), grid, Gs[q]); };
  const gbOf = world ? r.chunks.map((c, q) => groundAt(world, q)) : null, tg = performance.now(), fresh = await checking, byJob = new Map(fresh.map((c) => [key(c.ix, c.iz), c])); /* (by each answer's own chunk: the workers' answers come back worker by worker, not in todo's order, pool.mjs) */
  const results = jobs.map((j, q) => old[q] || byJob.get(key(j.ix, j.iz)));
  if (C) { jobs.forEach((j, q) => { if (!old[q]) C.putK(id + '/chunks', ckey[q], results[q]); }); C.prune(id + '/chunks'); }
  const td = performance.now(), byKey = new Map(results.map((c) => [key(c.ix, c.iz), c])), sum = (f) => results.reduce((n, c) => n + (f(c) || 0), 0);
  // a chunk failing a check keeps today's roads
  const failed = new Map();
  for (const c of results) { const f = c.fine, co = c.coarse, bad = [];
    if (f.failed || co.failed) bad.push('fixed edges'); if (Math.abs(f.covered - 1) > 1e-6 || Math.abs(co.covered - 1) > 1e-6) bad.push('cover'); if (f.holes) bad.push('holes'); if (f.tarmacOff > 1e-4) bad.push('tarmac off physics'); if (f.kerbSlope > 0.05 || (f.kerbTris && f.kerbMeasured < f.kerbTris / 2)) bad.push('kerb in physics'); /* (kerbMeasured: kerb edges whose top stands over physics; if kerbs were physics none would, and the rise alone would pass) */ if (f.drift > DRIFT_MAX) bad.push('markings off the centre line'); if (f.deckBad) bad.push('deck step'); if (f.portalBad) bad.push('portal step'); if (f.rimBad || f.noLip) bad.push('portal gap'); if (f.slabBad) bad.push('ground raised over a tube'); if (f.coverBad) bad.push('tube without cover'); if (f.rail.lxStep >= LX_FAIL) bad.push('level crossing step'); if (f.rail.railOff >= RAIL_FAIL) bad.push('rail off its bed'); /* (railcheck.mjs: a step of LX_FAIL or more across a crossing; a rail LX_FAIL or more off its bed: visibly broken. Less, and a deck's clearance: warnings, counted below) */
    if (bad.length) failed.set(key(c.ix, c.iz), bad.join('+')); }
  // shared edges between two baked chunks: the same points and heights from both sides, at every pair of levels
  let pairs = 0, seamBad = 0; const seamList = [];
  for (const c of results) for (const [dx, dz, mine, theirs] of [[1, 0, 'e', 'w'], [0, 1, 'n', 's']]) { const o = byKey.get(key(c.ix + dx, c.iz + dz)); if (!o || failed.has(key(c.ix, c.iz)) || failed.has(key(o.ix, o.iz))) continue; pairs++; // (between two that pass: one that fails keeps today's roads, a skirt between)
    const bad = [['fine', 'fine'], ['fine', 'coarse'], ['coarse', 'fine']].filter(([la, lb]) => !sameEdge(c.edges[la][mine], o.edges[lb][theirs])); if (bad.length) { seamBad++; seamList.push(`${key(c.ix, c.iz)}|${key(o.ix, o.iz)}`); } }
  const failedOnChecks = failed.size;
  if (failed.size || seamList.length) console.log(`  failed chunks: ${[...failed].map(([k, w]) => k + ' ' + w).join('; ')}${seamList.length ? '; seams ' + seamList.join(' ') : ''}`);
  for (const pr of seamList) for (const k of pr.split('|')) if (!failed.has(k)) failed.set(k, 'seam'); // (a shared edge that doesn't match: both keep today's roads, skirts between)
  for (const [k, w] of failed) fallback.set(k, 'failed: ' + w);
  // ---- files
  const dir = `assets/real/${id}/layout/`; mkdirSync(dir, { recursive: true });
  const prev = (() => { try { return JSON.parse(readFileSync(dir + 'index.json', 'utf8')); } catch { return { chunks: [] }; } })(), keep = new Map(cs[0] === 'all' ? [] : indexChunks(prev).map((c) => [key(c.ix, c.iz), c]));
  let bytesAll = 0, lenAll = 0, bytesExtra = 0, filesExtra = 0, groundN = 0;
  if (cs[0] !== 'all') { const mine = new Set(P.wanted); for (const f of prev.fallback || []) { const k = key(f.ix, f.iz); if (!mine.has(k) && !fallback.has(k)) fallback.set(k, f.why); } } /* (a scoped bake: the other chunks' fallbacks kept in the index, as their files are) */
  const toMesh = []; // (the chunks with files, their bytes as stored: their meshes baked below, #475)
  for (const [q, { ix, iz, bytes: raw0, stats: cst }] of r.chunks.entries()) { const k = key(ix, iz), raw = hasEdge(raw0) ? raw0 : withEdge(raw0, byKey.get(k).edge, byKey.get(k).outline); /* (hasEdge: a measured-surface chunk's, its outlines and edge points stored already, surface.mjs) */ if (failed.has(k)) { keep.delete(k); if (process.env.LAYOUT_DUMP) writeFileSync(`${process.env.LAYOUT_DUMP}/${ix}_${iz}.bin`, raw); continue; } // (LAYOUT_DUMP=dir: the failing chunks' bytes, to look at)
    // (raw: with its edge points, from its check: the coarse level's, format.js eg; the densest chunks' outlines too, op)
    if (!cst.runs && !cst.junctions && !cst.areas) { keep.set(k, { ix, iz, file: null }); groundN++; continue; } // (only ground: no file, format.js groundBytes)
    const bytes = gzipSync(raw, { level: 9 }), file = `${ix}_${iz}.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}.bin.gz`; writeFileSync(dir + file, bytes); keep.set(k, { ix, iz, file }); toMesh.push({ ix, iz, buf: raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), G: Gs[q] }); bytesAll += bytes.length; lenAll += seen.get(k) || 0; if (!seen.has(k)) { bytesExtra += bytes.length; filesExtra++; } }
  // ---- each chunk's fine points, stored (meshes.mjs, src/layout/meshPack.js: the game meshes from them, #475); a chunk
  // whose bytes, ground and the mesh code are the last bake's: from the cache
  const tm = performance.now(), mcode = MESH_CODE.map((f) => readFileSync(f, 'utf8')), mk = meshKey(mcode, grid);
  const mkey = C ? toMesh.map((j) => C.hash(new Uint8Array(j.buf), j.G, mk)) : [], mold = C ? toMesh.map((j, q) => C.getK(id + '/meshes', mkey[q])) : [];
  const mtodo = toMesh.filter((j, q) => !mold[q]), mfresh = mtodo.length ? await onWorkers(new URL('./meshes.mjs', import.meta.url), mtodo, { grid }, workers(mtodo.length)) : [], mby = new Map(mfresh.map((m) => [key(m.ix, m.iz), m]));
  let meshBytes = 0;
  toMesh.forEach((j, q) => { const m = mold[q] || mby.get(key(j.ix, j.iz)); if (C && !mold[q]) C.putK(id + '/meshes', mkey[q], m); const e = keep.get(key(j.ix, j.iz)), base = e.file.replace(/\.bin\.gz$/, '');
    const b = Buffer.from(m.pts), f = `${base}.p${createHash('sha256').update(b).digest('hex').slice(0, 8)}.bin.gz`; writeFileSync(dir + f, b); e.pm = f; e.mg = m.mg; meshBytes += b.length; });
  if (C) C.prune(id + '/meshes');
  console.log(`  fine points: ${toMesh.length} chunks, ${(meshBytes / 1e6).toFixed(1)} MB, ${mtodo.length} worked out and checked (${((performance.now() - tm) / 1000).toFixed(1)} s), the rest from the cache`);
  const all = [...keep.values()].sort((p, q) => p.iz - q.iz || p.ix - q.ix), ground = []; for (const c of all) { if (c.file) continue; const g = ground.at(-1); if (g && g[0] === c.iz && g[2] === c.ix - 1) g[2] = c.ix; else ground.push([c.iz, c.ix, c.ix]); }
  const chunksOut = all.filter((c) => c.file).sort((p, q) => p.ix - q.ix || p.iz - q.iz), fb = [...fallback].map(([k, w]) => { const [ix, iz] = k.split(',').map(Number); return { ix, iz, why: w }; }).sort((p, q) => p.ix - q.ix || p.iz - q.iz);
  // (the World's network the layout was baked from, for the game to load instead of working it out: src/netBake.js, #371)
  if (cs[0] === 'all') { if (!P.net) throw new Error(`${id}: the World has no network to bake (netBytes)`); writeFileSync(`assets/real/${id}/net.bin.gz`, gzipSync(P.net, { level: 9 })); }
  const ixText = JSON.stringify({ v: LAYOUT_V, size: CHUNK, mk, chunks: chunksOut, ...(ground.length ? { ground } : {}), fallback: fb, ...(placeRoadsSync(id).measured ? { lanes: 1 } : {}) }) + '\n'; writeFileSync(dir + 'index.json', ixText); if (cs[0] === 'all' && r.solved) saveRef(id, ixText, r); /* (lanes: the place's traffic lanes are baked (lanes.mjs, after this): the game fetches them, #603 step 5) */
  // the extent: its chunk pairs where one side is the layout's and the other today's (a chunk that failed a check), and
  // its outer edge against today's terrain there (World.sampleGrid: the skirt's other end), each fine edge point
  let visible = 0, outerN = 0; const outer = [];
  if (extent) { const isOut = (k) => keep.has(k);
    for (const k of extent) { const [i, j] = k.split(',').map(Number); for (const n of [key(i + 1, j), key(i, j + 1)]) if (extent.has(n) && isOut(k) !== isOut(n)) visible++; }
    const SIDE = { w: [-1, 0], e: [1, 0], s: [0, -1], n: [0, 1] };
    for (const c of results) { if (!keep.has(key(c.ix, c.iz))) continue;
      for (const [sd, [dx, dz]] of Object.entries(SIDE)) { if (extent.has(key(c.ix + dx, c.iz + dz))) continue; outerN++;
        for (const p of c.edges.fine[sd]) { const [a, y] = p.split('@').map(Number), x = dx ? (dx < 0 ? c.ix : c.ix + 1) * CHUNK : a, z = dx ? a : (dz < 0 ? c.iz : c.iz + 1) * CHUNK; outer.push([y, x, z]); } } }
    /* (today's terrain there, World.sampleGrid: from the cache if the solve and these points are the last bake's) */
    const ok = C && C.hash(solveKey, Float64Array.from(outer.flat())); let T = C && C.getK(id + '/outer', ok);
    if (!T) { const w = await W(); T = Float64Array.from(outer, ([, x, z]) => w.sampleGrid(x, z)); if (C) C.putK(id + '/outer', ok, T); }
    if (C) C.prune(id + '/outer'); outer.forEach((o, q) => { o[0] = Math.abs(o[0] - T[q]); }); outer.sort((p, q) => p[0] - q[0]); }
  { const live = new Set(chunksOut.flatMap((c) => [c.file, c.pm])); for (const f of readdirSync(dir)) if (f.endsWith('.bin.gz') && !live.has(f)) unlinkSync(dir + f); }
  // ---- the report
  const st = (f) => { const v = results.map(f).sort((p, q) => p - q); return `p50 ${v[v.length >> 1].toFixed(0)}, p90 ${v[Math.floor(v.length * 0.9)].toFixed(0)}, max ${v[v.length - 1].toFixed(0)}`; };
  console.log(`${id}: ${chunksOut.length} chunk files, ${(bytesAll / 1e6).toFixed(2)} MB (${(bytesAll / lenAll).toFixed(2)} bytes/m of road over ${(lenAll / 1000).toFixed(0)} km); fallback ${fallback.size}: ${count([...fallback.values()])}`);
  console.log(`  checks: ${results.length} chunks; failed ${failed.size} (${count([...failed.values()])}); holes ${results.reduce((s, c) => s + c.fine.holes, 0)} of ${results.reduce((s, c) => s + c.fine.samples, 0)} samples; tarmac drawn - physics max ${Math.max(...results.map((c) => c.fine.tarmacOff)).toFixed(4)} m; kerb physics rise max ${Math.max(...results.map((c) => c.fine.kerbSlope)).toFixed(3)} m (drawn 0.15); markings off the centre line max ${Math.max(...results.map((c) => c.fine.drift)).toFixed(4)} m (fails over ${DRIFT_MAX}) over ${sum((c) => c.fine.driftSamples)} samples, ${sum((c) => c.fine.lost)} lost to another street's triangle; crossings whole ${sum((c) => c.fine.whole)}/${sum((c) => c.fine.mouths)} mouths (${sum((c) => c.fine.tight)} too close to another junction); slabs' across off the kerb max ${Math.max(...results.map((c) => c.fine.kerbErr)).toFixed(3)} m; bends' bisectors left soft ${sum((c) => c.fine.bendMissed)}; seams ${pairs - seamBad}/${pairs} match${seamBad ? ' (' + seamList.slice(0, 10).join(' ') + ')' : ''}`);
  { const sn = results.reduce((t, c) => t + (c.fine.seamN || 0), 0); if (sn) console.log(`  markings' seams where a way runs on into the next (measured roads, #603 step 3b): max ${Math.max(...results.map((c) => c.fine.seam || 0)).toFixed(3)} m over ${sn} joins (dash period 9 m)`); }
  { const S = (k) => results.reduce((n, c) => n + c.fine.shore[k], 0); if (grid.wl > -Infinity) console.log(`  shore (water level ${grid.wl}): ground pushed below the water by banks ${S('under')}; ground raised in the water ${S('raised')}; paved points below the water ${S('pavedWet')}; bank points the shore rule changed ${S('limited')} in ${results.filter((c) => c.fine.shore.limited).length} chunks`);  const ex = results.flatMap((c) => c.fine.shore.ex); if (ex.length) console.log('    e.g.', JSON.stringify(ex.slice(0, 16))); }
  { const W = {}; for (const c of results) for (const [k, n] of Object.entries(c.fine.why || {})) W[k] = (W[k] || 0) + n; if (Object.keys(W).length) console.log('  fixed edges failed, by what and why:', JSON.stringify(W)); }
  { const btc = new Map(); for (const [k, v] of bt) btc.set([...v].sort().join('+'), (btc.get([...v].sort().join('+')) || 0) + 1); const sum = (f) => results.reduce((n, c) => n + (c.fine[f] || 0), 0), mx = (f) => Math.max(0, ...results.map((c) => c.fine[f] || 0));
    console.log(`  bridges and tunnels: chunks with one ${JSON.stringify(Object.fromEntries(btc))}, baked ${[...bt.keys()].filter((k) => keep.has(k) && !fallback.has(k)).length}; deck ends ${sum('deckEnds')} (step max ${mx('deckGap').toFixed(4)} m, ${sum('deckBad')} >= 2 cm); portals ${sum('portals')} (approach step max ${mx('portalGap').toFixed(4)} m over ${sum('portalEnds')}, ${sum('portalBad')} >= 2 cm; lip rim points ${sum('rimN')}, outside the tube or headwall ${sum('rimBad')}; portals with no opening ${sum('noLip')}); over tubes: ground raised over the ground, a street or the ground without the tube by more than 0.3 m ${sum('slabBad')} of ${sum('slabN')} (max ${mx('slabMax').toFixed(2)} m); tube stations with under 0.4 m of cover ${sum('coverBad')} of ${sum('coverN')} (least ${Math.min(...results.map((c) => c.fine.coverMin ?? Infinity)).toFixed(2)} m)`); }
  { const B = results.filter((c) => c.badAt).flatMap((c) => c.badAt); if (B.length) console.log('  steps at decks and portals (>= 2 cm):', JSON.stringify(B.slice(0, 12))); }
  { const R = results.map((c) => c.fine.rail), mx = (f) => Math.max(0, ...R.map(f)), sm = (f) => R.reduce((n, q) => n + (f(q) || 0), 0), U = {}; for (const q of R) for (const [k, n] of Object.entries(q.railUnder)) U[k] = (U[k] || 0) + n;
    const w = results.reduce((b, c) => (c.fine.rail.railOff > (b?.fine.rail.railOff ?? -1) ? c : b), null), ws = results.reduce((b, c) => (c.fine.rail.lxStep > (b?.fine.rail.lxStep ?? -1) ? c : b), null);
    console.log(`  railways: ${sm((q) => q.pieces)} stretches in ${R.filter((q) => q.pieces).length} chunks; rail foot off the bed max ${mx((q) => q.railOff).toFixed(4)} m over ${sm((q) => q.railN)} samples, ${sm((q) => q.railOver)} >= 2 cm (${JSON.stringify(w?.fine.rail.railWorst)}), under the rails ${JSON.stringify(U)}; rail ends at a deck over a road's carriageway ${results.reduce((n, c) => n + (c.fine.railOver || 0), 0)} (not a deck step); ballast drawn - physics max ${mx((q) => q.bedOff).toFixed(4)} m; level crossings ${sm((q) => q.lx)}, step max ${mx((q) => q.lxStep).toFixed(4)} m (${JSON.stringify(ws?.fine.rail.lxStepAt)}), ${R.filter((q) => q.lxStep >= 0.02).length} chunks >= 2 cm; grades ${JSON.stringify(r.stats.rail)}`);
    const by = (f, d) => results.filter((c) => f(c.fine.rail) > 0).sort((p, q) => f(q.fine.rail) - f(p.fine.rail)).map((c) => `${key(c.ix, c.iz)}:${d(c.fine.rail)}`).join(' ');
    { const C = results.filter((c) => c.fine.rail.clearN); console.log(`  rail decks' clearance over the paved surface under them: ${sm((q) => q.clearN)} samples in ${C.length} chunks, min ${C.length ? Math.min(...C.map((c) => c.fine.rail.clear)).toFixed(2) : '-'} m, ${sm((q) => q.clearBad)} under 0 (through the deck) in chunks [${C.filter((c) => c.fine.rail.clearBad).map((c) => `${key(c.ix, c.iz)}:${c.fine.rail.clearBad}/${c.fine.rail.clear.toFixed(2)}`).join(' ')}] (worst ${JSON.stringify(C.reduce((b, c) => (!b || c.fine.rail.clear < b.fine.rail.clear ? c : b), null)?.fine.rail.clearAt)})`); }
    { const cs = results.map((c) => c.fine.cross).filter(Boolean), sum = (k) => cs.reduce((a, q) => a + q[k], 0), mx = (k) => cs.reduce((a, q) => Math.max(a, q[k]), 0); console.log(`  cross-sections: ${sum('bad')} of ${sum('n')} road samples off (bow > 0.1 m, tilt > 8% or off its profile > 0.15 m) in ${cs.filter((q) => q.bad).length} chunks; max bow ${mx('bowMax').toFixed(2)} m, tilt ${(100 * mx('tiltMax')).toFixed(0)}%, off ${mx('offMax').toFixed(2)} m`); }
    { const os = results.map((c) => c.fine.over).filter(Boolean); console.log(`  overlaps: ${os.reduce((a, q) => a + q.pairs, 0)} pairs of ways overlapping at heights more than 0.3 m apart (no deck, no tube, away from junctions) in ${os.filter((q) => q.pairs).length} chunks; max ${os.reduce((a, q) => Math.max(a, q.maxDh), 0).toFixed(2)} m`); }
    { const xs = results.map((c) => c.fine.xing).filter(Boolean), sum = (k) => xs.reduce((a, q) => a + q[k], 0), mn = (k) => xs.reduce((a, q) => Math.min(a, q[k]), Infinity); console.log(`  crossings: ${sum('under')} under a deck, clearance short ${sum('clearBad')} (worst ${mn('clearMin') === Infinity ? '-' : mn('clearMin').toFixed(2)} m), span short ${sum('spanBad')} (worst ${mn('spanMin') === Infinity ? '-' : mn('spanMin').toFixed(1)} m); no bridge (2 m and more apart) ${sum('noBridge')}; under 2 m apart (for review) ${sum('low')}`); }
    { const W = (f) => results.filter((c) => !failed.has(key(c.ix, c.iz)) && f(c.fine.rail)).length; console.log(`  rail warnings (chunks that pass): level crossing step ${WARN}-${LX_FAIL} m ${W((q) => q.lxStep >= WARN && q.lxStep < LX_FAIL)}; rail off its bed ${WARN}-${RAIL_FAIL} m ${W((q) => q.railOff >= WARN && q.railOff < RAIL_FAIL)}, within a portal's mouth or at a rail deck's end (not failed here) ${W((q) => q.railOffPortal >= WARN)} (max ${Math.max(0, ...results.map((c) => c.fine.rail.railOffPortal || 0)).toFixed(2)} m); deck clearance under 0 ${W((q) => q.clearBad > 0)}`); }
    console.log(`    rail chunks: level crossing >= 2 cm [${by((q) => (q.lxStep >= 0.02 ? q.lxStep : 0), (q) => q.lxStep.toFixed(3))}]; rail off its bed >= 2 cm [${by((q) => q.railOver, (q) => q.railOver + '/' + q.railOff.toFixed(2))}]`); }
  console.log(`  kerb top lines left soft (would cross another line): ${results.reduce((n, c) => n + (c.fine.softMissed || 0), 0)} segments in ${results.filter((c) => c.fine.softMissed).length} chunks`);
  console.log(`  mesh ms fine ${st((c) => c.fine.ms)} (outlines ${st((c) => c.fine.outlineMs)}); coarse ${st((c) => c.coarse.ms)}; triangles fine ${st((c) => c.fine.tris)}`);
  if (extent) { const q = (f) => outer.length ? outer[Math.min(outer.length - 1, Math.floor(outer.length * f))][0].toFixed(2) : '-';
    console.log(`  extent: ${extent.size} chunks (${seen.size} with roads, ${extra.length} added: ${groundN} only ground with no file, ${filesExtra} with a road or plaza in reach, ${(bytesExtra / 1e6).toFixed(3)} MB); visible edges inside it (layout | today's) ${visible}; outer edge ${outerN} sides, step against today's terrain p50 ${q(0.5)} m, p99 ${q(0.99)} m, max ${q(1)} m (at ${JSON.stringify(outer.at(-1)?.slice(1).map((v) => +v.toFixed(0)))})`); }
  const tf = performance.now(); console.log(`  wall: World ${((tb - t0) / 1000).toFixed(1)} s, bake ${((tc - tb) / 1000).toFixed(1)} s, checks ${((td - tc) / 1000).toFixed(1)} s on ${N} workers, files ${((tf - td) / 1000).toFixed(1)} s`, JSON.stringify(r.stats.solve), JSON.stringify(r.stats.inChunk), JSON.stringify(r.stats.overGrade));
  console.log('  furthest from the ground, in the chunks:', JSON.stringify(r.stats.worstIn));
  { const gk = C && C.hash(solveKey, [...failed.keys()].sort().join(' ')); let gb = C && C.getK(id + '/ground', gk); /* (from the cache: the same solve, the same chunks passed) */
    if (!gb) { const w = gbOf ? null : await W(), pass = r.chunks.map((c, q) => q).filter((q) => !failed.has(key(r.chunks[q].ix, r.chunks[q].iz))); gb = mergeGround(pass.map((q) => (gbOf ? gbOf[q] : groundAt(w, q)))); if (C) C.putK(id + '/ground', gk, gb); }
    if (C) C.prune(id + '/ground');
    const f = (s) => `max ${s.max} m, p99 ${s.p99} m over ${s.n} (worst ${JSON.stringify(s.worst)})`; console.log(`  ground vs today's terrain base outside the banks: at the hi grid's points ${f(gb.nodes)}; every 10 m ${f(gb.pts)}`); }
  const te = performance.now(); console.log(`  ground vs base ${((tg - tc) / 1000 + (te - tf) / 1000).toFixed(1)} s (beside the checks); ${id} in all ${((te - t0) / 1000).toFixed(1)} s`);
  return { id, world: W, city: P.city, cache: C && { solve: !!hit, checked: todo.length, of: jobs.length, world: !!world }, chunks: chunksOut.length, ground: groundN, extent: extent?.size, added: extra.length, mbAdded: bytesExtra / 1e6, visible, outerMax: outer.at(-1)?.[0], outerP99: outer.length ? outer[Math.floor(outer.length * 0.99)][0] : undefined, fallback: fallback.size, failed: failed.size, failedOnChecks, seams: `${pairs - seamBad}/${pairs}`, holes: results.reduce((s, c) => s + c.fine.holes, 0), mb: bytesAll / 1e6,
    heights: new Map(results.filter((c) => c.H && !failed.has(key(c.ix, c.iz))).map((c) => [key(c.ix, c.iz), c.H])),
    s: { world: (tb - t0) / 1000, bake: (tc - tb) / 1000, checks: (td - tc) / 1000, files: (tf - td) / 1000, ground: (tg - tc) / 1000 + (te - tf) / 1000, all: (te - t0) / 1000 } };
}
// the solve (bakePlace's, all of it from the World): which chunks, their bake (one height solve for them all), each
// one's natural ground at its lattice, the asks -> what the checks and the files need (cache.mjs keeps it as it is)
async function solvePlace(id, cs, world, asksOf, tb) {
  // ---- which chunks: every one with roads (or those asked for); the airport's roads keep it today's
  // (and the railways: World.real.osm.rails, bake.py rail_entry; one on a bridge all deck, one in a tunnel all tube)
  const rails = (world.real?.osm?.rails || []).map(([, br, f, , tun]) => { const pts = []; for (let k = 0; k < f.length; k += 2) pts.push({ x: f[k], z: f[k + 1] }); const all = new Array(pts.length).fill(true); return { kind: 'rail', pts, bridge: br ? all : null, tube: tun ? all : null }; });
  const roads = [...world.net.roads.filter((rd) => rd.kind !== 'rail'), ...rails], seen = new Map(), why = new Map(), bt = new Map();
  for (const rd of roads) { const P = rd.pts; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[Math.min(i + 1, P.length - 1)], n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 10));
    for (let s = 0; s < n; s++) { const x = p.x + (q.x - p.x) * s / n, z = p.z + (q.z - p.z) * s / n, k = key(Math.floor(x / CHUNK), Math.floor(z / CHUNK)); seen.set(k, (seen.get(k) || 0) + Math.hypot(q.x - p.x, q.z - p.z) / n);
      const b = rd.baked ? 'bridge' : rd.bridge?.[i] || rd.bridge?.[i + 1] || rd.span?.[i] || rd.span?.[i + 1] ? 'bridge' : rd.tube?.[i] || rd.tube?.[i + 1] ? 'tunnel' : null; if (b) (bt.get(k) || bt.set(k, new Set()).get(k)).add(b); } } } // (bt: the chunks with a bridge or a tunnel: baked, their decks and tubes today's (roads.js) at the layout's heights)
  const railK = () => { const S = new Set(); for (const rd of rails) for (let i = 0; i + 1 < rd.pts.length; i++) { const p = rd.pts[i], q = rd.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 10)); for (let s = 0; s <= n; s++) S.add(key(Math.floor((p.x + (q.x - p.x) * s / n) / CHUNK), Math.floor((p.z + (q.z - p.z) * s / n) / CHUNK))); } return [...S].filter((k) => seen.has(k)); }; /* (place:rails: every chunk a railway passes through, for a probe of the rail checks) */
  const wanted = cs[0] === 'all' ? [...seen.keys()] : cs[0] === 'rails' ? railK() : cs.map((c) => c.split(',').map(Number).join(','));
  // (place:all: every chunk of the layout's extent (extentOf), those with no roads too: the layout covers it all, the only
  // edge left its outer one against today's far terrain)
  const extent = cs[0] === 'all' ? extentOf(world, seen) : null, extra = extent ? [...extent].filter((k) => !seen.has(k)) : [];
  // (every chunk with roads is baked: the airport's ground, the stunt sites' pads and the land past the World's core are
  // all in the natural ground (rules.js groundNode: World.rawHeight); the marina's and water park's docks are their own
  // solid meshes (World.surfs) over it)
  const fallback = new Map(), chunks = [];
  for (const k of wanted) { if (why.has(k)) fallback.set(k, [...why.get(k)].sort().join('+')); else if (seen.has(k)) chunks.push(k.split(',').map(Number)); }
  for (const k of extra) chunks.push(k.split(',').map(Number));
  console.log(`${id}: ${wanted.length} chunks with roads${extent ? ` and ${extra.length} more without, in the extent` : ''}; ${chunks.length} to bake, ${fallback.size} keep today's roads (${count([...fallback.values()])})`);
  // ---- the place's road settings (assets/real/<id>/roads.json, tools/roads/place.mjs, #603): the measured-data switch and
  // the corrections. Fetched, so it is in the solve's cache key. Off (every place now): read and checked, nothing applied
  let measured = false; { const rs = await placeRoads(id), m = matchCorrections(world.net.roads, rs.corrections), errs = [...rs.errors, ...m.errors]; measured = rs.measured;
    if (rs.measured || rs.corrections.length || errs.length) console.log(`${id}: roads.json: measured roads ${rs.measured ? 'ON' : 'off'}; ${rs.corrections.length} corrections, ${m.matched.length} matched${rs.measured ? '' : ' (not applied: switch off)'}${errs.length ? '; PROBLEMS: ' + errs.join('; ') : ''}`);
    if (errs.length && rs.measured) throw new Error(`${id}: roads.json: ${errs.join('; ')}`); }
  // ---- the bake (one height solve for them all)
  const held = cs[0] === 'all' ? null : holdOpts(id, chunks); /* (a scoped bake: held to the committed full bake, holdOpts) */
  const surf = measured ? loadSurface(id) : null; if (surf) console.log(`${id}: roads.json: measured surface (${surf.kind}) ON in ${surf.areas.map((a) => a.id + ' ' + JSON.stringify(a.box)).join(', ')} (product ${surf.dir})`); /* (#638 step 7, tools/bake/surface.mjs) */
  const r = bakeLayout(world, chunks, (...m) => { if (!/^\s+\[layout\]\s{3}/.test(m[0])) console.log(...m); }, { measured, ...held?.opts, ...(surf ? { surface: { heights: (a) => surfaceHeights(surf, a) } } : {}) }); /* (measured: the measured roads' profiles and junctions, #603 step 3) */
  if (held) console.log(`${id}: ${held.note()}`);
  // ---- each chunk's natural ground as the runtime's (Layout.lattice), and the asks
  const grid = groundGrid(world), G = r.chunks.map(({ ix, iz }) => latticeHeights(world, grid, latticeOf({ x0: ix * CHUNK, z0: iz * CHUNK, size: CHUNK }, grid)));
  if (surf) surfaceChunks(surf, r.chunks, grid, G, console.log); /* (#638 step 7: the measured outlines stored in the chunks the areas reach) */
  return { seen, bt, wanted, extent, extra, fallback, chunks, r, grid, G, asks: asksOf ? await asksOf(world) : null, city: !!world.real?.city, tb, net: world.netBytes };
}
// the layout's extent: the World's core and every chunk with roads (seen), closed (a notch or a gap one or two chunks wide
// between road chunks filled: 8-neighbour dilate, then erode) and with no holes -> Set('ix,iz')
export function extentOf(world, seen) {
  const half = world.size / 2, c0 = Math.floor(-half / CHUNK), c1 = Math.ceil(half / CHUNK) - 1, S = new Set(seen.keys());
  for (let i = c0; i <= c1; i++) for (let j = c0; j <= c1; j++) S.add(key(i, j));
  const ps = [...S].map((k) => k.split(',').map(Number)), i0 = Math.min(...ps.map((p) => p[0])) - 2, i1 = Math.max(...ps.map((p) => p[0])) + 2, j0 = Math.min(...ps.map((p) => p[1])) - 2, j1 = Math.max(...ps.map((p) => p[1])) + 2;
  const around = (set, i, j, all) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (set.has(key(i + a, j + b)) !== all) return !all; return all; };
  const D = new Set(); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (around(S, i, j, false)) D.add(key(i, j));
  const E = new Set(S); for (const k of D) { const [i, j] = k.split(',').map(Number); if (around(D, i, j, true)) E.add(k); }
  const outside = new Set([key(i0, j0)]), st = [[i0, j0]]; // (holes: what the outside can't reach)
  while (st.length) { const [i, j] = st.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = i + a, q = j + b, k = key(p, q); if (p < i0 || p > i1 || q < j0 || q > j1 || outside.has(k) || E.has(k)) continue; outside.add(k); st.push([p, q]); } }
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (!outside.has(key(i, j))) E.add(key(i, j));
  return E;
}
function count(list) { const m = new Map(); for (const v of list) m.set(v, (m.get(v) || 0) + 1); return [...m].map(([k, n]) => `${n} ${k}`).join(', '); }

// ---- a scoped bake held to the committed full bake (#603 bake speed). Every full bake (place:all) keeps each station's solved
// height (bakeLayout's solved) in .cache/bake/<id>/ref/<key>.bin, named by the index.json it wrote (refKey). A scoped bake
// finds the one of HEAD's index.json (by refKey: its mesh code key left out) (here or in the main checkout's .cache), solves only the ways reaching its chunks plus
// FREE + HOLD m, each whole, and pins every station further than FREE m out at the full bake's height (and runs its relax
// rounds and enforce passes, which stop on the whole network's state, at its counts; its markings' chain lengths): the interior comes out as the full bake's (tools/roads/README.md: "Scoped bakes"). No reference: the old
// scoped bake (its own solve, not the full bake's: chunks near its edge differ), said in the log.
// LAYOUT_FREE=m sets FREE; LAYOUT_REF=<key>|work picks the reference (work: the working tree's index.json); LAYOUT_REF=none: unheld.
function refDirs(id) {
  const d = [`${REPO}.cache/bake/${id}/ref/`];
  try { const main = dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: REPO, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()) + '/'; if (main !== REPO) d.push(`${main}.cache/bake/${id}/ref/`); } catch { /* (not a git checkout) */ }
  return d;
}
// (a full bake's: its stations' heights, relax rounds, enforce passes and chain lengths, under its index's refKey, in this
// checkout's .cache and the main checkout's; the newest REF_KEEP kept in each)
export function saveRef(id, indexText, r) {
  const rounds = ((rl) => { const i = rl.findIndex((n) => !n); return i < 0 ? rl.length : i; })(r.stats.relax || []), buf = serialize({ x: r.solved.x, z: r.solved.z, h: r.solved.h, chains: r.solved.chains, rounds, passes: r.stats.passes });
  for (const d of refDirs(id)) { /* (here and in the main checkout's .cache: a PR's full bake, once merged, holds every worktree's scoped bakes on main) */
    mkdirSync(d, { recursive: true }); const f = d + refKey(indexText) + '.bin'; writeFileSync(f + '.tmp', buf); renameSync(f + '.tmp', f);
    const old = readdirSync(d).filter((n) => n.endsWith('.bin')).map((n) => [n, statSync(d + n).mtimeMs]).sort((p, q) => q[1] - p[1]).slice(REF_KEEP); for (const [n] of old) unlinkSync(d + n); }
}
function holdOpts(id, chunks) {
  const want = process.env.LAYOUT_REF || 'HEAD'; if (want === 'none') return { opts: {}, note: () => 'not held (LAYOUT_REF=none): its own solve' };
  let blob = want; try { if (want === 'work') blob = refKey(readFileSync(`${REPO}assets/real/${id}/layout/index.json`, 'utf8')); else if (want === 'HEAD') blob = refKey(execFileSync('git', ['show', `HEAD:assets/real/${id}/layout/index.json`], { cwd: REPO, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).toString()); } catch { blob = null; }
  const f = blob && refDirs(id).map((d) => d + blob + '.bin').find((p) => existsSync(p));
  if (!f) return { opts: {}, note: () => `NOT HELD: no full bake's heights for ${want}'s index (${blob?.slice(0, 10) ?? 'none'}) in .cache/bake/${id}/ref/: its own solve, chunks near its edge differ from a full bake's. A full bake of the base (all.mjs ${id}) keeps them` };
  const ref = deserialize(readFileSync(f)), ix0 = Math.min(...chunks.map((c) => c[0])), ix1 = Math.max(...chunks.map((c) => c[0])), iz0 = Math.min(...chunks.map((c) => c[1])), iz1 = Math.max(...chunks.map((c) => c[1]));
  const F = { x0: ix0 * CHUNK - FREE, x1: (ix1 + 1) * CHUNK + FREE, z0: iz0 * CHUNK - FREE, z1: (iz1 + 1) * CHUNK + FREE }, st = { held: 0, of: 0, unmatched: 0 };
  const hold = (V, JN) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const v of V) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
    const at = new Map(), mine = new Map(), y = new Float64Array(V.length).fill(NaN); /* (by exact coordinates; two stations at one point, here or there: not held) */
    for (let q = 0; q < ref.x.length; q++) { const x = ref.x[q], z = ref.z[q]; if (x < x0 || x > x1 || z < z0 || z > z1) continue; const k = x + ',' + z; at.set(k, at.has(k) ? NaN : ref.h[q]); }
    for (const v of V) { const k = v.x + ',' + v.z; mine.set(k, (mine.get(k) || 0) + 1); }
    V.forEach((v, k) => { if (v.x > F.x0 && v.x < F.x1 && v.z > F.z0 && v.z < F.z1) return; st.of++; const kk = v.x + ',' + v.z, t = at.get(kk); if (t === undefined || t !== t || mine.get(kk) > 1) { st.unmatched++; return; } y[k] = t; });
    for (const J of JN) if (J.m.some((k) => y[k] !== y[k])) for (const k of J.m) y[k] = NaN; /* (a junction held whole or not at all) */
    const out = []; y.forEach((t, k) => { if (t === t) out.push([k, t]); }); st.held = out.length; st.n = V.length; return out; };
  if (!ref.passes) return { opts: {}, note: () => `NOT HELD: the full bake's heights in ${f} are from an older bake (no enforce passes kept): a full bake of the base keeps new ones` };
  return { opts: { margin: FREE + HOLD, whole: true, hold, rounds: ref.rounds, passes: ref.passes, chains: ref.chains }, note: () => `held to the full bake ${blob.slice(0, 10)} (${want}): ${st.held} of ${st.n} stations pinned (${st.of} past ${FREE} m from its chunks, ${st.unmatched} of them not in the full bake), ${ref.rounds} relax rounds, ${ref.passes.length} enforces of ${ref.passes.join('/')} passes` };
}
