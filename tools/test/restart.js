// In-page part of restart.py: a restart keeps the World (main.js kept / World.reset) and must look and behave exactly
// like a fresh start. Needs a flight running (window.__sky.F).
//
//   damage(S):   knocks down / holes the buildings nearest the vehicle through the destruction API (destruction.js),
//                flattens trees, and records what it touched (entries, their heights, their vertex runs)
//   damaged(S):  how much damage there is right now (damage states, debris, fires, flattened entries)
//   whole(S, r): after a restart: every entry damage() touched back to its height, its dmg bytes 0, the damage slots and
//                the debris pools empty, nothing left flattened, the stunt sites idle
//   snap(S):     GPU memory (the core's vertex buffers and textures, Filament's own counts), shader programs, the scene's child count, the spawn pose, the World's id
// and, for the canyon-lauterbrunnen job (which drives the flights itself), restart.py's measuring steps (settled, upload)
// and verdicts as [[name, ok, detail]] lists (damageChecks, memoryChecks, freshChecks, startTypeCheck): see the end.

import { ribbonStats } from '../../src/gfx/layers/roads.js';
const ids = new WeakMap(); let nextId = 1;
const worldId = (w) => { if (!ids.has(w)) ids.set(w, nextId++); return ids.get(w); };

// the live meshes in the core by the code that made them (a count that grew says whose): counted from the first snapshot on
const MADE = new Map(); let watched = null;
export function watchMeshes(S) {
  const g = S.gfx.core.loop?.gfx; if (!g || watched === g) return; watched = g; const make = g.createMesh, end = g.destroyMesh;
  const from = () => { for (const l of new Error().stack.split('\n').slice(3)) { const m = l.match(/src\/([\w/]+\.js)[^:]*:(\d+)/); if (m && m[1] !== 'gfx/layers.js') return `${m[1]}:${m[2]}`; } return '?'; };
  g.createMesh = function (d) { const id = make.call(this, d); MADE.set(id, from()); return id; };
  g.destroyMesh = function (id) { MADE.delete(id); return end.call(this, id); };
}
const layerMeshes = () => { const n = {}; for (const w of MADE.values()) n[w] = (n[w] || 0) + 1; return n; };
const grew = (a, b) => Object.keys(b || {}).filter((k) => b[k] !== (a?.[k] || 0)).map((k) => `${k} ${a?.[k] || 0} -> ${b[k]}`).join(', ');
export function snap(S) {
  const F = S.F, i = S.gfx.core.stats?.filament || {}, w = S.gfx.core.loop?.gfx.warmInfo?.(), x = F.spawn.x, q = F.spawn.q;
  return { world: worldId(F.world), geometries: i.vertexBuffers - (ribbonStats(S.gfx.core.layers)?.meshes || 0), /* (less the road tiles' the layer holds: a tile the layout covered gets its last pieces when the camera leaves it, once each, on some runs only; one the core kept after the layer let it go still counts) */ meshes: layerMeshes(), textures: i.textures, programs: w?.pairs, subs: F.world.layout?.subs.length ?? 0,
    kids: F.scene.children.length, spawn: [x.x, x.y, x.z, q.x, q.y, q.z, q.w], start: F.cfgStart, alive: !!F.ac && !F.ac.dead,
    pos: [F.ac.x.x, F.ac.x.y, F.ac.x.z].map((v) => +v.toFixed(2)), finite: [F.ac.x.x, F.ac.x.y, F.ac.x.z, F.ac.v.x, F.ac.v.y, F.ac.v.z].every(Number.isFinite) };
}

// collision entries with a damage key, nearest (x, z) first
function buildingsNear(W, x, z) {
  const T = W.towns, out = [], seen = new Set();
  for (const g of [T.grid, T.city?.grid]) if (g) for (const a of g.values()) for (const e of a) if (e.dk && e[3] > 4 && !seen.has(e)) { seen.add(e); out.push(e); }
  out.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z));
  return out;
}

let touched = null;
export function damage(S) {
  const F = S.F, W = F.world, D = W.destruct, T = S.THREE, ac = F.ac;
  if (!D.fx) D.fx = F.effects; // (set by the first destruct.update anyway)
  const list = buildingsNear(W, ac.x.x, ac.x.z).slice(0, 8);
  touched = { ents: list.map((e) => ({ e, h: e[3], rng: (e.rng || []).map((r) => r.slice()) })), trees: [] };
  list.forEach((e, k) => {
    const B = D.get(e), o = B.ob, p = new T.Vector3(o.x + o.ux * o.hl, e[1] + e[3] * 0.5, o.z + o.uz * o.hl), n = new T.Vector3(o.ux, 0, o.uz);
    // half of them brought right down, the rest hit hard enough for holes and a cut
    D.damage(B, D.state(B).hp * (k % 2 ? 0.25 : 3), p, n.clone().negate());
  });
  // trees: flattened the way main.js does when a part hits one
  let nt = 0;
  // (kern/hits.h keeps the felled ones)
  for (const c of W.flora.cells.values()) {
    if (!c.data || nt >= 25) continue;
    const d = c.data, p = { x: d[0], y: d[1] + 0.5, z: d[2] };
    if (W.kern.hits.fell(p)) { touched.trees.push({ p }); nt++; }
  }
  return { buildings: list.length, trees: nt };
}

export function damaged(S) {
  const D = S.F.world.destruct, i = D.info();
  return { ...i, flattened: S.F.world.kern.hits.felled, lowered: S.F.world.kern.hits.lowered,
    cut: touched ? touched.ents.filter((t) => t.e[3] < t.h - 0.01).length : 0, flagged: [...D.states.values()].filter((B) => B.flag).length };
}

export function whole(S) {
  const W = S.F.world, D = W.destruct, bad = [];
  if (!touched) return ['damage() was not run'];
  for (const { e, h, rng } of touched.ents) {
    if (Math.abs(e[3] - h) > 1e-6) bad.push(`${e.dk} height ${e[3].toFixed(1)} != ${h.toFixed(1)}`);
    for (const [g, s, n] of rng) {
      const a = g.geo?.attributes?.dmg; if (!a || !n) continue; // (none: a village chunk, its bytes only in the core; its building's flag below says)
      const arr = a.array; if (arr.length !== a.count) continue; // (a static mesh freed its array: its stand-in only carries the last run written)
      for (let k = s; k < s + n; k++) if (arr[k]) { bad.push(`${e.dk} dmg byte ${arr[k]}`); break; }
    }
  }
  // (each at its foot as it is now: the ground under one settles as its finer chunk comes in, the tree with it)
  const foot = new Map(), key = (x, z) => x + ',' + z; for (const c of W.flora.cells.values()) if (c.data) foot.set(key(c.data[0], c.data[2]), c.data[1]);
  let up = 0; for (const { p } of touched.trees) { const y = foot.get(key(p.x, p.z)); if (y === undefined) continue; if (W.treeHit({ x: p.x, y: y + 0.5, z: p.z }) === 1) up++; else bad.push(`tree at ${p.x}, ${p.z} still flat`); }
  if (up < touched.trees.length / 2) bad.push(`only ${up} of ${touched.trees.length} trees standing there`);
  const d = damaged(S);
  for (const k of ['buildings', 'slots', 'anims', 'proxies', 'fires', 'flattened', 'lowered', 'flagged']) if (d[k]) bad.push(`${k}: ${d[k]}`);
  for (const k of ['chunks', 'mounds', 'shards', 'scorch', 'cav']) if (d[k] && !S.F.ac.dead) bad.push(`${k} pool in use: ${d[k]}`);
  if (d.free !== 254) bad.push(`free damage slots ${d.free}`);
  if (d.later) bad.push(`pending dominoes ${d.later}`);
  const st = W.stunts; if (st?.evel && st.evel.phase !== 'idle') bad.push('evel jump not idle');
  if (W.space.active) bad.push('space view active');
  return bad;
}

// ---------- restart.py's driver and verdicts, in the page (the canyon-lauterbrunnen job, tools/test/jobs) ----------
// The job drives the flights (harness T.start / T.restart / T.end); these are the measuring steps between them and
// restart.py's verdicts as [[name, ok, detail]] lists for T.checks.

// What snap() measures must all be in the core: a few frames drawn (its layers send what the build sides made in them, and
// its stats are the last frame's)
export async function upload() { for (let k = 0; k < 6; k++) await new Promise((res) => requestAnimationFrame(res)); }
// The streaming round the camera finished: the baked layout's chunks (nothing queued, meshing in its workers, loading or
// waiting to be added), the outer terrain tiles and the land streamed for them, and the trees (no cells queued, no
// impostor chunks to rebuild: a cell waits for its terrain tile). A memory snapshot taken while any were still landing
// counted 1-4 more geometries one restart than the last, more often on a slower machine: the memory checks failed on
// some runs only (#377). So stepped (stepClock.js: the same streaming work a step on any machine; a short wait between
// steps lets the layout's workers answer) until three rounds running have nothing busy and no new geometry in the scene.
const busyNow = (W) => {
  const L = W.layout, F = W.flora, T = W.tiles, G = W.real?.stream;
  return !!(L && (L.queue.size || L.busy || L.loading || L.done.length)) // (the baked layout's chunks)
    || !!F?.busy // (the trees)
    || !!T?.busy // (the outer terrain tiles: queued, or one being built)
    || !!W.roadGroup?.userData.busy?.() // (the road tiles, built in a worker: one landing late was a geometry more than the restart before, 721 721 722)
    || !!G?.busy; // (streamed land: fetched, then the ground built from it rebuilt)
};
const sceneGeometries = (S) => { const g = new Set(); S.F.scene.traverse((o) => { if (o.geometry) g.add(o.geometry); }); return g.size; };
export async function streamingQuiet(S, rounds = 240) {
  let calm = 0, n = -1;
  for (let r = 0; r < rounds && calm < 3; r++) {
    if (!S.F?.world) return;
    S.advance(0.25); await new Promise((res) => setTimeout(res, 25));
    const m = sceneGeometries(S); calm = !busyNow(S.F.world) && m === n ? calm + 1 : 0; n = m;
  }
}

// after a start or a restart, as restart.py's running(): one game second stepped, (for a memory snapshot) the frame and
// the uploads, then the snapshot
export async function settled(S, { mem = false } = {}) {
  S.F?.world?.finishLater?.(); // (World.later and today's road tiles done: counts as a few seconds into a flight)
  S.advance(1);
  /* (what a site adds later, the marina's moored boats, its layer looks for every 120 drawn frames (gfx/layers/sites.js): asked for on
     the next one, or whether a snapshot had them hung on how many frames the streaming before it took) */
  if (mem) { await streamingQuiet(S); for (const L of S.gfx.core.layers?.live?.values() || []) { const s = L.ctx.S; if (s?.items && s.rootOf && Number.isFinite(s.n)) s.n = 119; } await upload(); await upload(); }
  return snap(S);
}
export const sameSpawn = (a, b, tol = 1e-3) => a.spawn.every((x, i) => Math.abs(x - b.spawn[i]) <= tol);

// 1. damage, restart, whole again. d: damage(); dd: damaged() before the restart; s0/s1: snap() before / after; bad: whole()
export function damageChecks(loc, d, dd, s0, s1, bad) {
  return [
    [`${loc}: buildings damaged before the restart`, d.buildings > 0 && dd.buildings > 0 && dd.cut > 0 && dd.chunks > 1,
      `${d.buildings} hit, ${dd.cut} cut down, ${dd.chunks} debris, ${dd.fires} fires, ${d.trees} trees flattened`],
    [`${loc}: restart keeps the World`, s1.world === s0.world, `world ${s0.world} -> ${s1.world}`],
    [`${loc}: everything whole again after the restart`, !bad.length, bad.slice(0, 6).join('; ') || 'buildings, trees, debris, slots'],
    [`${loc}: same spawn as the first start`, sameSpawn(s0, s1) && s0.start === s1.start, `${s0.spawn.slice(0, 3).map((v) => v.toFixed(2))} / ${s1.spawn.slice(0, 3).map((v) => v.toFixed(2))} (${s0.start}/${s1.start})`],
  ];
}
// 2. memory over the restarts (snaps: one per restart, each taken with settled(S, { mem: true })); world: the World's id
export function memoryChecks(loc, snaps, world) {
  const tail = snaps.length > 1 ? snaps.slice(1) : snaps; // (the first restart may still compile a shader the first flight hadn't drawn)
  const out = [];
  // (subs: what listens to the kept World's layout, layout/runtime.js onActive: a flight's street traffic stops listening at its
  // end, or every restart's stayed alive, ~55 MB each at New York)
  for (const [key, tol] of [['geometries', 0], ['textures', 1], ['programs', 2], ['kids', 0], ['subs', 0]]) { // (geometries: 0 since the streaming is waited for, streamingQuiet; at 3 a leak of one a restart passed)
    const vals = tail.map((s) => s[key]);
    // (a leak grows restart after restart; a count may drop, e.g. a block of textures the streaming lets go: no leak)
    out.push([`${loc}: ${key} never grows over ${snaps.length} restarts`, vals.every(Number.isFinite) && Math.max(...vals) - vals[0] <= tol, snaps.map((s) => s[key]).join(' ') + (key === 'geometries' ? ' ' + (grew(tail[0].meshes, tail[tail.length - 1].meshes) || '') : '')]);
  }
  out.push([`${loc}: one World through every restart`, snaps.every((s) => s.world === world), snaps.map((s) => s.world).join(' ')]);
  return out;
}
// 3. back in the hangar (kept: __sky.kept then), a fresh start (s2) of what was restarted (s0 first start, s1 a restart),
// and r: that fresh World damaged and restarted. s2 and r are measured the same way (streaming quiet round the spawn
// with the flora held still, then settled with the uploads): a restart holds the GPU memory a fresh start holds (#291: measured against the
// first World's restarts instead, it compared a World swept and streamed for longer with one just started). r null: no
// memory comparison (CI skips it and the work behind it)
export function freshChecks(loc, kept, s0, s1, s2, r, holds = []) {
  const out = [
    [`${loc}: the hangar holds no World`, !kept && !holds.length, kept ? 'a World is still kept' : holds.length ? 'still held by ' + holds.join(', ') : ''],
    [`${loc}: fresh start builds a new World with the same spawn`, s2.world !== s0.world && sameSpawn(s2, s1), `world ${s0.world} -> ${s2.world}, spawn ${s2.spawn.slice(0, 3).map((v) => v.toFixed(2))}`],
    // (restart.py compared the first start's child count with the restart's in the same World; here the restart's with
    // this fresh start's: the same claim, a restart leaves the scene as a fresh start has it)
    [`${loc}: scene child count as a fresh start`, s1.kids === s2.kids, `restarted ${s1.kids}, fresh ${s2.kids}`],
  ];
  if (r) out.push([`${loc}: restarted GPU memory as a fresh start`, r.world === s2.world && Math.abs(r.geometries - s2.geometries) <= Math.max(8, s2.geometries * 0.05) && Math.abs(r.textures - s2.textures) <= 3,
      `geometries ${r.geometries} vs ${s2.geometries}, textures ${r.textures} vs ${s2.textures}, kids ${r.kids} vs ${s2.kids}${r.world === s2.world ? '' : ', NOT the same World'}`]);
  return out;
}
// what still holds a World that's gone (back in the hangar): the session's stream pool (its watched World, a worker's
// ground: pool.js forget) and flora's module (lastFlora: flora.js gone). Before, both kept the last World, all of it
// (~0.5 GB of heap and ~0.6 GB of arrays at New York, Low), alive in the hangar. Counts, not bytes: [] is right
export async function worldHolds() {
  const [{ poolHolds }, { floraHeld }] = await Promise.all([import('../../src/pool.js'), import('../../src/flora.js')]);
  return [...(poolHolds() ? ['the stream pool'] : []), ...(floraHeld() ? ['flora'] : [])];
}
// 4. a start type: f as it started (swapped in), r restarted, e after 4 game seconds on (with throttle if thr); world: the
// World's id it must all happen in
export function startTypeCheck(loc, label, f, r, e, thr, world) {
  const ok = r.world === f.world && f.world === world && r.start === f.start && sameSpawn(f, r);
  const moved = Math.hypot(...e.pos.map((v, i) => v - r.pos[i])), go = e.alive && e.finite && (!thr || moved > 3);
  return [`${loc}: ${label} (${f.start}): restart as swapped in, then on`, ok && go,
    `world ${r.world === f.world && f.world === world ? 'kept' : 'NEW'}, start ${f.start}/${r.start}, spawn ${sameSpawn(f, r) ? 'same' : 'MOVED'}, moved ${moved.toFixed(0)} m${e.alive ? '' : ', DEAD'}${e.finite ? '' : ', NOT FINITE'}`];
}
