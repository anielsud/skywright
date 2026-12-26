// Node suite: the baked layout's chunks as they are drawn, in C++ (kern/chunks.h, src/layout/chunksK.js) beside the JavaScript they were (ref/layout/page.js), over real places. Two Layouts fly the
// same way over the same World, each asking for its meshes of workers that aren't there: the same jobs, answered here, once, and given to both in odd orders. Each frame, bit for bit:
//  what is drawn       the ground and streets of each fine chunk and each square of coarse ones, the skirts: their points, triangles, runs, squares and boxes; the water, a piece at a time
//  what is told        the ground covered (its mask, the shaders' window), the level each is drawn at, chunks in and out (onChunk, onActive), the jobs asked for, the numbers kept for tools
//  now and then        the walls and railways, everything joined (ref/lining.js)
// The way: loading behind its screen, the pictures not in at first; in flight, near and far of a chunk by turns, time to draw one thing a frame, or none to spare; a chunk turned coarse and fine
// again before its square has it; the drawing let go with things held, and a new one; kilometres off, and back.
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { STEP } from '../../src/stepClock.js';
import { landed } from '../../src/groundDoor.js';
import { FB } from '../../src/frameBudget.js';
import { lookU } from '../../src/matLook.js';
import { Place } from '../../src/place.js';
import { Layout } from '../../src/layout/runtime.js';
import { indexChunks } from '../../src/layout/format.js';
import { layoutK, chunkJob } from '../../src/layout/layoutK.js';
import { COARSE, FINE } from '../../src/streamK.js';
import { SoilK } from '../../src/soilK.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
import { layerDefs } from '../../src/gfx/layers.js';
import { idsFrom } from '../../src/penIds.js';
import { Layout as Was, Drawing } from './ref/layout/page.js';
import { partsOf } from './ref/layout/block.js';
import { WasLining } from './ref/lining.js';
import { joinPart, joinSurf } from './ref/land.js';
import { paving } from '../../src/soilK.js';
import { DEFS as WAS } from './ref/airlayers/defs.js';
import { cliffsAs } from './node/cliffs.mjs';
import { sinesAsBaked } from './node/sines.mjs';
import { pageCore } from './node/pagecore.mjs';
import { beside, drawn, PAGE } from './node/beside.mjs';
for (const f of ['layout', 'water', 'layoutStructures']) await import(`../../src/gfx/layers/${f}.js`); await import('./ref/airlayers/layoutStructures.js');

export const nodeSuite = { files: ['kern/stood.h', 'kern/chunks.h', 'kern/chunkBlock.h', 'kern/layoutPack.h', 'kern/streets.h', 'kern/land.h', 'kern/lining.h', 'kern/waters.h', 'kern/stream.h', 'kern/laying.h', 'kern/headJson.h', 'kern/door.h', 'kern/game.cpp', 'src/groundDoor.js', 'src/doors.js', 'tools/test/ref/ground/*.js', 'src/layout/chunksK.js', 'src/layout/runtime.js', 'src/layout/layoutK.js', 'src/soilK.js', 'kern/scene.h', 'src/streamK.js', 'src/worldK.js', 'src/frameBudget.js', ...['layout', 'water', 'layoutStructures'].map((f) => `src/gfx/layers/${f}.js`), 'tools/test/ref/layout/*.js', 'tools/test/ref/lining.js', 'tools/test/ref/land.js', 'tools/test/node/cliffs.mjs', 'tools/test/node/sines.mjs', 'tools/test/node/beside.mjs', 'tools/test/node/pagecore.mjs', 'tools/test/tapecore.js', 'tools/test/chunksk.js'], headless: true };
// (at: the chunk the flight starts over: the rim, cliffs; a rail bridge and cliffs; streets by the water)
const PLACES = { islands: null, canyon: '-10,-22', lauterbrunnen: '-3,4', nyc: '-18,14' }, REACH = 3; /* (New York's: in New Jersey, where its old roads are left) */
export const cases = () => Object.keys(PLACES).flatMap((loc) => ['low', 'high'].map((q) => ({ id: `${loc} ${q}`, loc, q, world: loc, cost: loc === 'nyc' ? 30 : 12 }))).concat({ id: 'the cliffs\' file', file: true, cost: 1 });

const hash = (...L) => { const h = createHash('md5'); for (const b of L) h.update(b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)); return h.digest('hex').slice(0, 16); };
const wide = (I) => Uint32Array.from(I), f32 = (L) => L.map(Math.fround), str = JSON.stringify, REPO = new URL('../../', import.meta.url).pathname, files = new Map();
const fileOf = (f) => { if (!files.has(f)) { const b = gunzipSync(readFileSync(REPO + f)); files.set(f, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } return files.get(f); };
const listed = (A, B) => { const n = new Map(); for (const a of A) n.set(a, (n.get(a) || 0) + 1); const more = []; for (const b of B) { const k = n.get(b) || 0; if (k) n.set(b, k - 1); else more.push(b); } const less = [...n].filter(([, k]) => k).map(([a]) => a); return less.length || more.length ? `${less.length} missing (${less.slice(0, 3).join(' & ')}), ${more.length} more (${more.slice(0, 3).join(' & ')})` : ''; };

// ---- what each shows, told alike: a mesh by its points and triangles, its runs with their squares
const told = new WeakMap(), once = (o, f) => { let s = told.get(o); if (s === undefined) told.set(o, (s = f())); return s; };
const runs = (L) => L.map(([from, count, pc]) => `${from}+${count}${pc && pc.length > 1 ? ' ' + hash(Float64Array.from(pc.flat())) : ''}`).sort().join(' ');
const partSays = (k, p) => { const A = k === 'tarmac' ? [p.A.rid] : [p.A.uv, p.A.rinfo, p.A.rjunc]; return `${k} ${hash(p.pos, p.nrm, ...A)} ${hash(wide(p.idx))} ${runs(p.pc.filter((L) => L.length).map((L) => [L[0].offset, L.at(-1).offset + L.at(-1).count - L[0].offset, L.map((q) => [q.offset, q.count, ...f32(q.box)])]))}`; };
const wereOf = (s) => once(s, () => { const out = [], sl = s.of.map((d) => d.surf).filter((q) => q.groups.length); if (sl.length) { const g = joinSurf(sl), G = []; for (let q = 0; q < g.groups.length; q += 3) G.push([g.groups[q], g.groups[q + 1], g.pc[q / 3].map((r) => [r.offset, r.count, ...f32(r.box)])]); out.push(`ground${s.cliff ? ' cliff' : ''} ${hash(g.pos, g.nrm, g.ang)} ${hash(wide(g.idx))} ${runs(G)}`); }
  for (const k of ['tarmac', 'walk', 'track']) { const l = s.of.map((d) => d.parts[k]).filter(Boolean); if (l.length) out.push(partSays(k, joinPart(l, k === 'tarmac'))); } return out; });
const flat = (P) => Float32Array.from(P, (v) => v + 0); /* (no -0) */
const hemOf = (S) => { let n = 0; const P = [], N = [], I = []; for (const s of S) { for (const v of s.pos) P.push(v); for (const v of s.nrm) N.push(v); for (const i of s.idx) I.push(i + n); n += s.pos.length / 3; } return `skirts ${hash(flat(P), flat(N))} ${hash(wide(I))} 0+${I.length}`; };
const wetOf = (e) => once(e, () => { let n = 0; const I = []; for (const w of e.parts) { for (const i of w.idx) I.push(i + n); n += w.dep.length; } return `water ${hash(...e.parts.map((w) => w.pos))} ${hash(...e.parts.map((w) => w.dep))} ${hash(wide(I))}`; });
const KIND = { street: 'walk', path_l: 'track' };
function areOf(C, cliff) {
  const M = new Map(), water = [], cl = cliff && f32(cliff); for (const d of C.shown()) { const I = C.mi.get(d.mi), m = C.mesh.get(d.mesh); if (I.name.startsWith('struct')) continue; if (I.name.startsWith('water')) { if (I.name.includes('vdepth')) water.push(once(m, () => `water ${hash(m.bufs[0])} ${hash(m.bufs[1])} ${hash(wide(m.ix))}`)); continue; }
    let e = M.get(m); if (!e) M.set(m, (e = { L: [], kind: '' })); const n = I.name, k = n.startsWith('terrain_low_rot') ? 'ground' : n.startsWith('terrain') ? 'skirts' : n.startsWith('road_low_marks') ? 'tarmac' : KIND[n.slice(0, 6)]; if (k) e.kind = k; /* (alleys and the rest are the ground's mesh) */ e.kind ||= 'ground'; if (cl && k === 'ground') { const r = C.par(d.mi, 'rockCliff'); if (r && f32(r).every((v, i) => v === cl[i])) e.cliff = ' cliff'; }
    e.L.push([d.from, d.count === 0xffffffff ? m.nix - d.from : d.count, d.parts?.list.map((q) => [q.from, q.count, ...q.box])]); }
  return { water, land: [...M].map(([m, e]) => `${e.kind}${e.cliff || ''} ${once(m, () => `${e.kind === 'skirts' ? hash(flat(new Float32Array(m.bufs[0])), flat(new Float32Array(m.bufs[1]))) : hash(...m.bufs)} ${hash(wide(m.ix))}`)} ${runs(e.L)}`) };
}

export async function runCase(c) {
  if (c.file) return cliffFile(c);
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), get = document.getElementById, now = performance.now, rest = FB.rest, was = [STEP.on, STEP.skew], undo = [];
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt(c.loc);
  try { document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); FB.rest = null; await fly(c, world, ok, undo); }
  finally { for (const f of undo) f(); performance.now = now; document.getElementById = get; FB.rest = rest; [STEP.on, STEP.skew] = was; idsFrom(null); }
  return out;
}

// a place's cliff file missing, or not one: the load is told, with its name; the next try asks again
async function cliffFile(c) {
  const { CLIFF_PLACES, loadCliff } = await import('../../src/layout/cliff.js'), id = 'canyon again', at = `assets/real/${id}/cliff.bin.gz`, net = globalThis.fetch, out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) });
  const tried = async (f) => { globalThis.fetch = f; try { return (await loadCliff(id)) ? 'came' : 'none'; } catch (e) { return e.message; } }; CLIFF_PLACES.add(id);
  try {
    const gone = await tried(async () => new Response('', { status: 404 })), bad = await tried(async () => new Response(new Uint8Array(64))), down = await tried(async () => { throw new Error('the network'); }), there = await tried((u) => net(String(u).replace(id, 'canyon')));
    ok('missing: an error with its name', gone.startsWith(at), gone); ok('another file: the same', bad.startsWith(at), bad); ok('no network: the same', down.startsWith(at), down); ok('asked for again after', there === 'came', there);
  } finally { globalThis.fetch = net; CLIFF_PLACES.delete(id); }
  return out;
}
async function fly(c, world, ok, undo) {
  { const { far, why } = sinesAsBaked(); ok('the sines and cosines are this machine\'s but for a last bit', far < 0, why); }
  const R = mulberry32(11), tick = () => new Promise((r) => setTimeout(r)), real = world.real.layout, S = real.index.size, all = indexChunks(real.index), start = world.runways?.[0] || { x: 0, z: 0 };
  const from = PLACES[c.loc]?.split(',').map(Number) || (() => { const e = all.filter((e) => e.file && e.pm).map((e) => [Math.hypot((e.ix + 0.5) * S - start.x, (e.iz + 0.5) * S - start.z), e]).sort((a, b) => a[0] - b[0])[0][1]; return [e.ix, e.iz]; })();
  const index = { ...real.index, ground: [], chunks: all.filter((e) => Math.abs(e.ix - from[0]) <= REACH && Math.abs(e.iz - from[1]) <= REACH) }, dir = real.dir;
  const { started, plain } = await import('./node/world.mjs'), { D: whole } = await started(c.loc, world.qName), fine = whole.cliffs; plain(whole); /* (the new one's cliffs: the place's own, as a start loads them; the old one's: by their name) */
  let clock = 1e6, T0 = clock; performance.now = () => (clock += 1e-4); const cost = { show: 0, arrive: 0 }, maps0 = world.terrainMaps, albedo = new THREE.DataTexture(new Uint8Array(16), 2, 2); let inPics = false;
  // ---- the two of them
  const cliffs = await cliffsAs(c.loc); let id = c.loc; const loc = Object.create(world.loc, { id: { get: () => id } });
  const side = (Of) => { id = cliffs; world.real.cliffs = fine; const s = { log: [], jobs: [], posts: 0 }, w = (s.w = Object.create(world, { loc: { value: loc }, qName: { value: c.q }, towns: { value: null }, layout: { value: null, writable: true } })), L = (s.L = w.layout = new Of(w, index, dir)); id = c.loc; world.real.cliffs = null;
    L.pre = { get: (e) => fileOf(dir + e), delete() {}, has: () => true }; /* (the bake's points in hand too: the same each time) */ if (Of === Layout) { const hand = L.hand.bind(L); L.hand = (n, kind) => { const e = L.index.get(L.sk.key(n)); if (kind === 2) return 1; if (!kind && !e.file) return hand(n, kind); const p = new Uint8Array(fileOf(dir + (kind ? e.pm : e.file))); if (!kind) L.byNum[n].yes(); L.E.lyHand(L.p, landed(L.E, p), p.length); return 1; }; } else L.meshesOf = (q, e) => { if (e.pm) q.baked = { pts: fileOf(dir + e.pm), mg: e.mg }; };
    const said = (d, b) => { s.posts++; s.log.push(`job ${d.id} ${d.level} ${d.edgeH ? hash(...Object.values(d.edgeH).map((v) => Float64Array.from(v, (h) => h ?? NaN))) : ''} ${b?.length ? hash(b) : 'js'}`); }, sent = (i) => (d) => { s.jobs.push({ d, i, key: d.id + ':' + d.level }); said(d, chunkJob(d)?.b); };
    if (Of === Layout) { const E = noWorld().E, q = E.jqNew(2) >>> 0; s.post = { q, g: 0, lanes: [0, 1], post(o) { const [id, level] = [L.sk.key(o.of), o.level], d = { id, level, edgeH: L.edgeH(L.byNum[o.of]) }; s.jobs.push({ d, o, i: o.worker, key: d.id + ':' + d.level }); said(d, o.b); }, close() { E.jqFree(q); } }; L.ensurePool(s.post); } else { L.workers = [0, 1].map((i) => ({ lay: [], w: { postMessage: sent(i) } })); L.pool = { load: (W) => W.lay.length }; /* (the old way) */ L.lanes = { send: sent(0), stop() {} };
      for (const k of ['show', 'arrive']) { const f = L[k].bind(L); L[k] = (...a) => { clock += cost[k]; return f(...a); }; } } L.onActive((b) => s.log.push(`in ${b.k}`)); L.onChunk((q, on) => s.log.push(`${on ? 'on' : 'off'} ${q.k} ${!!q.m.fine}`)); return s; };
  const O = side(Was), N = side(Layout), both = [O, N], wasPlace = new Place('was'); for (const s of both) s.L.start({ ...maps0, albedo }); for (const k of ['wall', 'ballast', 'deck', 'tube', 'sleeper', 'steel']) O.L.mats[k] = N.L.mats[k]; O.L.lining = new WasLining(wasPlace, O.L.mats); await tick(); await tick(); 
  // (the ground the C++ stands on is the World's own module's, whose layout is another: this one while it is N's turn; what is drawn goes by N's all along: kern/placeSoil.h)
  const K = WorldK.of(world), theirs = world.layout, out0 = () => { for (const [k, q] of [...K.at]) K.out(k, q); }, turn = (s, f) => { if (s === O) return f(); out0(); world.layout = N.L; try { return f(); } finally { out0(); world.layout = theirs; } }; K.E.lyHere(N.L.p); undo.push(() => K.E.lyHere(theirs?.p || 0));
  // the pictures of the ground and the streets: in, or not yet
  const slots = new Set(); for (const [k, m] of [...Object.entries(N.L.mats), ['cliff', N.L.matCliff]]) if (m && !['wall', 'deck', 'tube', 'sleeper', 'steel'].includes(k)) for (const u of [...Object.values(m.userData?.U || {}), ...(m.look?.U || []).flatMap((q) => Object.values(typeof q === 'function' ? q() : q))]) if (u?.value?.isTexture) slots.add(u);
  for (const u of paving()) slots.add(u); for (const u of slots) if (!u.value.image) { u.value.image = { data: new Uint8Array(4), width: 1, height: 1 }; u.value.needsUpdate = true; } const full = new Map([...slots].map((u) => [u, u.value])), stone = N.L.mats.wall.map, block = stone.image || { data: new Uint8Array(4), width: 1, height: 1 }, pictures = (on) => { inPics = on; for (const [u, v] of full) u.value = on ? v : null; stone.image = on ? block : { width: 0, height: 0 }; stone.needsUpdate = true; }; /* (the walls': the slabs', of its own in the JavaScript) */ undo.push(() => pictures(true));
  // an answer to a job, made once, the same to both (each its own arrays: they are put where they are shared, and written on)
  const answers = new Map(), answer = (d) => { const k = d.id + ':' + d.level; let a = answers.get(k); if (!a) { a = layoutK(d, true); if (!a) throw new Error(`${k}: no compiled answer`); answers.set(k, a); } return a; };
  const reply = (s, key) => { const i = s.jobs.findIndex((j) => j.key === key), { d, i: wk, o } = s.jobs.splice(i, 1)[0], L = s.L, a = answer(d, key), m = { ...a.m, index: a.m.index && { ...a.m.index } };
    if (o) { const { E } = L; E.jqBack(s.post.q, o.n, 0); if (E.jqNext(s.post.q, s.post.g) !== o.n) throw new Error('not the answer that came'); const n = (A) => A.buffer.byteLength === A.byteLength ? A.buffer : A.slice().buffer, st = a.m.stats; L.answer(o, { end: 0, ms: 0, bufs: d.level === 'fine' ? [a.B, ...[m.pos, m.phys, m.idx, m.tk].map(n), Int32Array.of(st.points * 3, st.tris, st.fixed, st.failed, st.softMissed, st.bendMissed, st.cliff?.added || 0, m.index.nc, 0, 0).buffer, n(m.index.start), n(m.index.list)] : [a.B] }); return; } const W = L.workers[wk].lay, q = W.findIndex((e) => e.k === key); W.splice(q, 1); L.busy--; L.stats.meshed++;
    const r = { id: d.id, uid: d.uid, level: d.level, m, B: partsOf(a.B) }; if (L.eager()) L.arrive(r); else { r.tr = performance.now(); L.done.push(r); } L.pump(); };
  // ---- their drawings
  const P = await pageCore(), PO = await pageCore(); idsFrom(P.gfx); const def = (id) => layerDefs().find((d) => d.id === id), flight = { world: Object.create(N.w, { loc: { value: Object.create(loc, { city: { value: false } }) } }), scene: world.scene, warm: true }, FW = { world: { layout: { group: wasPlace, mats: O.L.mats } } }, cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5);
  { const g = SoilK.of(flight.world, P.gfx); g.fill(flight.world, new Array(18).fill(0)); new Float64Array(g.E.memory.buffer, g.p, 394)[381] = 0; } /* (no paved lots: Soil's city (kern/scene.h), told once: their angles are snapped to those a session has seen, landk.js's, whichever suite was first) */
  let D = null, Y = null, water = await P.layer(def('world.water'), flight); const lin = await P.layer(def('world.layout.structures'), flight, { caster: true }), linO = await PO.layer(WAS.get('world.layout.structures'), FW, { caster: true });
  const attach = async () => { clock = T0 + 5; D = new Drawing(O.L, { inView: () => !flight.warm, ready: () => inPics }); clock = T0 + 5; Y = await P.layer(def('world.layout.group'), flight); }, detach = () => { clock = T0 + 5; D.release(); D = null; clock = T0 + 5; Y.end(); Y = null; };
  pictures(false);
  // ---- a frame of both, and what differs
  const bad = {}, no = (k, why) => { if (why) bad[k] ||= why; }, seen = { frames: 0, drawn: 0, held: 0, blocks: 0, skirts: 0, water: 0, wait: 0, cliff: 0, again: 0, dropped: 0, fade: 0, lining: 0, quiet: 0, late: 0, eager: 0, idle: 0, gone: 0, leaving: 0, wetFine: 0, wetFar: 0, orphans: 0 }; let f = 0; const x0 = (from[0] + 0.5) * S, z0 = (from[1] + 0.5) * S;
  const cliffOf = N.L.matCliff && lookU(N.L.matCliff), chunk = Drawing.prototype.chunk; undo.push(() => { Drawing.prototype.chunk = chunk; }); Drawing.prototype.chunk = function (q, lv) { const s = this.fineOf(q.n); if (lv === 'fine' && s?.leave) seen.again++; return chunk.call(this, q, lv); };
  const frame = async (n, { dt = 50, at = null, replies = 3, check = true } = {}) => {
    const when = `frame ${f++} (${n})`; T0 += dt; if (at) cam.position.set(x0 + at[0], 300, z0 + at[1]); for (const s of both) { clock = T0; if (s === N) s.L.E.lyCost(s.L.p, cost.show, cost.arrive); turn(s, () => s.L.update(cam)); }
    clock = T0 + 20; await tick(); /* (what was asked for is in: files are here at once) */
    for (let k = replies === Infinity ? 1e9 : Math.floor(R() * (replies + 1)); k > 0; k--) { const keys = O.jobs.map((j) => j.key).filter((q) => N.jobs.some((j) => j.key === q)); if (!keys.length) break; const key = keys[Math.floor(R() * keys.length)]; for (const s of both) { clock = T0 + 21; turn(s, () => reply(s, key)); } }
    clock = T0 + 30; D?.frame(); clock = T0 + 30; Y?.frame(); water.frame({ camera: cam, n: f }); lin.frame({ camera: cam }); clock = T0 + 40; if (!check) return; const A = O.L, B = N.L; seen.frames++;
    if (O.log.length !== N.log.length || O.log.some((e, i) => e !== N.log[i])) { const i = O.log.findIndex((e, i) => e !== N.log[i]); no('told', `${when}: ${N.log[i]}, not ${O.log[i]}, the ${i}th of ${O.log.length}`); } O.log.length = N.log.length = 0;
    const lv = (L) => [...L.chunks.values()].map((q) => `${q.k} ${q.shown} ${L.isDrawn(q.k)}`), mask = (L) => { const E = L.sk.E; return new Uint8Array(E.memory.buffer, E.stMask(L.sk.p) >>> 0, L.sk.n ** 2).slice(); };
    no('level', listed(lv(A), lv(B)) && `${when}: ${listed(lv(A), lv(B))}`); no('cover', (hash(mask(A)) !== hash(mask(B)) || hash(A.U.layBits.value) !== hash(B.U.layBits.value) || str(A.U.layWin.value) !== str(B.U.layWin.value) || A.sk.version !== B.sk.version || A.drawn.size !== B.drawn.size) && `${when}: ${B.drawn.size} drawn, not ${A.drawn.size}; version ${B.sk.version}, not ${A.sk.version}`);
    const st = (L) => { const { t0, loadMainMax, mainMax, long, workMs, lookedAt, firstRingMs, firstViewMs, earlyMs, baked = 0, meshedLive = 0, ...r } = L.stats, sorted = Object.entries({ ...r, baked, meshedLive }).sort(([p], [q]) => (p < q ? -1 : 1)); return str([sorted, Math.round(firstRingMs), Math.round(firstViewMs), L.firstView(), L.active.size, L.done.length, L.on, L.eager()]); }; no('kept', st(A) !== st(B) && `${when}: ${st(B)}, not ${st(A)}`);
    const got = areOf(P.C, cliffOf?.rockCliff?.value?.toArray()), land = D ? D.shown.flatMap(wereOf) : []; if (D?.edgeShown) { land.push(hemOf(D.edgeShown)); seen.skirts++; } const rock = got.land.some((s) => s.startsWith('ground cliff')); /* (told apart only in a program with the rock in it) */ no('drawn', listed(land.map((s) => (rock ? s : s.replace(' cliff', ''))), got.land) && `${when}: ${listed(land, got.land)}`);
    const wet = [...A.wet.values()].filter((e) => (e.cliff ? A.cliffGroup : A.group).visible).map(wetOf); no('water', listed(wet, got.water) && `${when}: ${listed(wet, got.water)}`);
    seen.drawn += land.length; seen.held += D ? D.held.length : 0; seen.blocks += D ? D.shown.filter((s) => s.kind === 'block' && s.of.length > 1).length : 0; seen.leaving += D ? D.sets.filter((s) => s.leave || s.old).length : 0; seen.cliff += rock; for (const k of A.wet.keys()) seen[k.startsWith('block') ? 'wetFar' : 'wetFine']++; seen.water += wet.length; if (A.mergeWait) seen.wait++; seen.eager += A.eager(); seen.dropped = A.stats.dropped; seen.late = A.stats.coarseNear; seen.fade += A.sk.E.stFades(A.sk.p) > 0;
    if (Y && !A.eager()) { Y.frame(); const r = P.C.records; Y.frame(); seen.quiet++; seen.idle += P.C.records - r; }
  };
  // the walls and railways once each square has been joined: long enough, one a frame, by their own clock
  const lining = (when) => { O.L.lining.settle(); clock = T0 + 41; for (let k = 0; k < 40; k++) { STEP.skew += 401; lin.frame({ camera: cam }); } linO.frame({ camera: cam }); const a = drawn(PO), b = drawn(P).filter((d) => d.mat.startsWith('struct')); no('lining', beside(a, b) && `${when}: ${beside(a, b)}`); seen.lining += a.length; };
  // ---- the way
  await attach(); for (let k = 0; k < 14; k++) { if (k === 9) pictures(true); await frame('loading', { at: [0, 0], replies: 4 }); }
  flight.warm = false; for (let k = 0; k < 10; k++) await frame('shown, still loading', { at: [k * 30, 0], replies: 3 });
  T0 += 9500; await frame('given up waiting', { replies: 1 }); ok('in flight from here', !O.L.eager() && !N.L.eager());
  Object.assign(cost, { show: 2.5, arrive: 1.5 }); for (let k = 0; k < 60; k++) await frame('out', { dt: 60 + R() * 90, at: [300 + k * 40, k * 10], replies: 3 }); lining('out');
  for (let k = 0; k < 25; k++) await frame('back, all in', { dt: 120, at: [2700 - k * 90, 600 - k * 20], replies: Infinity });
  Object.assign(cost, { show: 7, arrive: 7 }); for (let k = 0; k < 40; k++) await frame('no time to spare', { dt: 90, at: [450 - k * 50, 100 + Math.sin(k / 4) * 900], replies: 2 });
  Object.assign(cost, { show: 1, arrive: 1 }); for (const g of [N.L.cliffGroup, O.L.cliffGroup]) g.visible = false; await frame('cliffs away', {}); for (const g of [N.L.group, O.L.group]) g.visible = false; await frame('all its water away', {}); for (const L of [N.L, O.L]) L.group.visible = L.cliffGroup.visible = true;
  // turned coarse, and fine again before the square has it; and coarse while others come and go
  for (let k = 0; k < 24; k++) { const L = [...O.L.chunks.values()].filter((q) => q.shown && q.d?.fine && q.d?.coarse).map((q) => q.k); if (L.length) { const key = L[Math.floor(R() * L.length)], turn = O.L.chunks.get(key).shown === 'fine' ? ['coarse', 'fine'] : ['fine', 'coarse', 'fine']; for (const lv of k % 3 === 2 ? turn.slice(0, 1) : turn) for (const s of both) { clock = T0 + 45; const L = s.L, q = L.chunks.get(key); if (s === O) L.show(q, lv); else L.ck.show(q.n, lv === 'fine' ? FINE : COARSE, 0, !L.eager() || L.ck.inFlight(), L.fades && !L.eager() && !STEP.on); } } await frame('turned over', { dt: 70, replies: 1 }); }
  // the drawing goes with things held, and another comes; meanwhile the chunks go on
  const lose = async (how) => { detach(); pictures(false); await attach(); for (let k = 0; k < 6; k++) await frame(how + ', its pictures not in', { dt: 100, at: [-1500 - k * 60, -300], replies: 4 }); seen.gone += D.held.length; detach(); for (let k = 0; k < 6; k++) await frame(how + ', no drawing', { dt: 150, at: [-1800 + k * 200, -300], replies: 3 }); pictures(true); await attach(); await frame(how + ', another', { dt: 60, replies: 2 }); };
  // (a new sea too, while squares still have the water of chunks that have gone)
  const sea = async () => { water.end(); water = await P.layer(def('world.water'), flight); seen.orphans += [...O.L.wet].reduce((n, [k, e]) => n + (k.startsWith('block') ? e.parts.length - [...(O.L.blocks.get(k.slice(6))?.cs || [])].filter((q) => q.d?.coarse?.water && e.parts.includes(q.d.coarse.water)).length : 0), 0); };
  await frame('far off', { dt: 900, at: [60 * S, 0], replies: Infinity }); await sea(); await frame('nothing here', { at: [60 * S, 0] }); ok('far off, nothing is drawn, nothing kept', !O.L.chunks.size && !N.L.chunks.size && !N.L.ck.drawn, `${O.L.chunks.size}, ${N.L.chunks.size} chunks, ${N.L.ck.drawn} drawn`); for (let k = 0; k < 4; k++) await frame('nothing here', { dt: 450, at: [60 * S, 0] });
  await frame('back in reach', { at: [-1500, -300], replies: 6 }); await lose('back'); for (let k = 0; k < 40; k++) await frame('on', { dt: 120, at: [-600 + k * 45, -300 + k * 20], replies: 5 }); lining('on');
  STEP.on = true; for (let k = 0; k < 12; k++) await frame('stepped', { dt: 100, at: [1200 - k * 110, 500], replies: 3 }); STEP.on = false;
  // a part of them out of reach only: the neighbours get their skirts
  for (let k = 0; k < 22; k++) { await frame('leaving', { dt: 130, at: [k * 260, 0], replies: 4 }); if (k % 3 === 2) await sea(); } for (let k = 0; k < 14; k++) await frame('and coming back', { dt: 130, at: [5600 - k * 400, 100], replies: 6 }); for (let k = 0; k < 30; k++) await frame('in', { dt: 200, replies: Infinity }); lining('in');
  // ---- what came of it
  const say = (name, k, why = '') => ok(name, !bad[k], bad[k] || why); say('told the same, in the same order: jobs, chunks in and out', 'told', `${O.posts} jobs, ${answers.size} answers`); say('each at its level', 'level', `${seen.frames} frames`); say('the ground covered', 'cover'); say('the numbers kept', 'kept', `${seen.dropped} dropped`);
  say('the ground, the streets and the skirts, bit for bit', 'drawn', `${seen.drawn} meshes over the way`); say('the water, bit for bit', 'water', `${seen.water}: ${seen.wetFine} chunks\', ${seen.wetFar} squares\'`); say('the walls and railways, joined', 'lining', `${seen.lining} drawn`); ok('a frame nothing changed in sends nothing (what was replaced gone the one before)', seen.quiet > 100 && !seen.idle, `${seen.idle} records in ${seen.quiet}`);
  const lack = [['held', seen.held > 20], ['held when the drawing went', seen.gone > 0], ['squares of several', seen.blocks > 100], ['kept till another is there', seen.leaving > 10], ['fine again before it had gone', seen.again > 5], ['skirts', seen.skirts > 100], ['a join waiting for time', seen.wait > 10], ['fades', seen.fade > 10], ['loading', seen.eager > 10], ['dropped', seen.dropped > 40], ...(c.loc === 'islands' || c.loc === 'nyc' ? [['water near and far', seen.wetFine > 50 && seen.wetFar > 50], ['a new sea with water of chunks gone', seen.orphans > 0]] : []), ...(N.L.cl ? [['cliffs of their own', seen.cliff > 0]] : []), ...(c.loc === 'lauterbrunnen' || c.loc === 'nyc' ? [['walls or railways', seen.lining > (c.loc === 'nyc' ? 0 : 9)]] : [])].filter(([, y]) => !y).map(([n]) => n); ok('all of it happened', !lack.length, lack.length ? `not: ${lack}; ${str(seen)}` : str(seen));
  // ---- the end: the Layout goes first, or the drawing
  if (c.q === 'low') { N.L.dispose(); Y.frame(); Y.end(); } else { Y.end(); N.L.dispose(); } O.L.dispose(); D.release(); N.L.onLay?.({}); N.L.update(cam); water.end(); lin.end(); linO.end(); await tick(); await tick(); P.gfx.flush(); ok('nothing refused, nothing left', !P.C.bad.length && !P.C.left().length, P.C.bad[0] || P.C.left().join()); 
}
