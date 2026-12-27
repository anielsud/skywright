// Real Worlds in Node (for Node-tier suites that drive through a place: the stunt parks, the water parks, the walls).
// A World is built the way main.js builds one (the real data loaded first, at Low), with a stand-in renderer: nothing
// is drawn, but the terrain, roads, buildings, flora, stunt sites, marina and water park are all there, and the
// flight model's env is main.js's. Kept per worker thread (a worker that runs several cases at a place builds it once).
//
// What matches the browser: everything found from heights, OpenStreetMap and the landcover map (the PNG decodes in
// Node: setup.mjs). What doesn't: anything read from the imagery colours (JPEGs don't decode in Node), which only New
// York's stunt site search uses (its tree-canopy rule): there the Node World's park is not where the game's is.
import * as THREE from 'three';
import { Stage } from '../../../src/place.js';
import { World, LOCATIONS } from '../../../src/world.js';
import { loadReal } from '../../../src/realworld.js';
import { placesReady } from '../../../src/placeModels.js';
import { picturesReady } from '../../../src/pictures.js';
import { Aircraft, REALISM } from '../../../src/aircraft.js';
import { analyze } from '../../../src/design.js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FACADE_CUT } from '../../../src/cityBuild.js';
import { fileURLToPath } from 'node:url';
import { groundBytes } from '../../../src/layout/format.js';
import { meshChunk } from '../../../src/layout/mesh.js';
import { Vehicles } from '../../../src/vehicles.js';
import { Villages } from '../../../src/villageK.js';
import { GeoStream } from '../../../src/geostream.js';
import { WorldK, noWorld } from '../../../src/worldK.js';
import { dropAll } from './geo.mjs';
import { mulberry32 } from '../../../src/noise.js';
import '../../bake/network.mjs'; // (how a World without the layout, or without its stored roads, has them worked out: src/netBake.js NET)
// the land streamed in past the baked squares never comes: World.update asks for it each frame, and what the network answered, whenever it did, changed the ground
// for whatever case came next in this worker (2026-12: the sea floor off Hawaii). A suite that wants some gives it, or has a stream of its own
GeoStream.prototype.here = () => new Promise(() => {});
Villages.raw = true; // (a village chunk's vertices as they were written, for what reads them back: bldcheck.js)

const worlds = new Map();
// a worker goes on to another place only when no case is left for the one it has (run.mjs pick): that one's World goes
export const only = (id) => { for (const [k, o] of [...worlds]) if (k !== id) { worlds.delete(k); o.world.kern?.end(); } }; // (its module's memory back at once: it lies in the session's, src/worldK.js make, for the next one's)
// before each case (run.mjs): the World as it was made, whatever the one before did to it: its sky and clock, the ground streamed in, the map drawn, who's about, and C++'s chance from its start
export function afresh() {
  for (const { world: w, was } of worlds.values()) {
    w.setWeather(was.weather); w.windBase.copy(was.wind); /* (each setWeather draws a new wind) */ w.rnd = mulberry32(w.loc.seed * 7 + 1); w.setTime(was.time); w.night = was.night; w.reset(); w.t = was.t; w.gust.set(0, 0, 0); w.gustT.set(0, 0, 0); if (w.crowd && 'on' in w.crowd && w.crowd.on !== was.crowd) w.crowd.on = was.crowd;
    const D = w.real; if (D) { dropAll(D.stream); D.stream.tint = [1, 1, 1]; D.stream.tintDone = false; D.zMax = 10; D.attach(w); } w.mapTiles?.dispose(); const K = WorldK.of(w), U = w.roadGroup?.userData; if (U?.p && U.K !== K) U.stop(); /* (a case made its module again, which the game does only as it builds a World: the roads, begun since, were still in the old, whose ground is told of nothing) */ K.E.rdChance(0x9e3779b9);
  }
  noWorld().E.rdChance(0x9e3779b9);
}
// after each case (run.mjs): what it did to a World the next ones share, by name ('' if nothing): its memory given back, or itself. What broke of it showed cases later, under another suite's name (2026-12: a copy of a World ended, and its roads with it)
export function harmed() { for (const [k, { world: w }] of worlds) { const of = w.net?.cols?.K?.E; if (w.disposed) return `${k}: disposed of`; if (w.kern && !w.kern.E.answer()) return `${k}: its place given back`; if (of && !of.answer()) return `${k}: its roads given back`; } return ''; }
const renderer = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => ({})) });

// the World at a location (cached per worker): { world, env, warns (console.warn while it was built), ms }
// composed: the walls as the builders compose them (one facade program a wall), not cut into the plain pieces the game
// draws (cityBuild.js FACADE_CUT): for what asks which facade a building was given; a World of its own
// own: a World of its own under that name, for a suite that damages what stands in it (solidsk.js)
export async function worldAt(id, { time = 11, composed = false, own = '' } = {}) {
  const key = id + (composed ? ' composed' : '') + (own ? ' ' + own : ''); if (worlds.has(key)) return worlds.get(key);
  const t0 = performance.now(), loc = LOCATIONS[id];
  if (!loc) throw new Error(`no location ${id}`);
  // (offline: the land streamed in past the baked squares (geostream.js) is left out. It only reaches beyond the
  // coarse square, kilometres from anything tested, and the network would make a run slower and less repeatable)
  // (the backdrop shipped with a place, geo.bin, is left out too: Node decodes its PNG heights but not its JPEG imagery)
  const net = globalThis.fetch; globalThis.fetch = (u, o) => (/^https?:|geo\.bin$/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : net(u, o));
  const warn = console.warn, warns = []; console.warn = (...a) => { warns.push(a.map(String).join(' ')); warn(...a); }; // (kept: e.g. '[stunts] no flat, clear site')
  let world; const cut = FACADE_CUT.on; if (composed) FACADE_CUT.on = false;
  try {
    await todays(loc, 'low'); await placesReady(); await picturesReady();
    world = new World(renderer, new Stage(), { location: id, quality: 'low', time, weather: 'clear' });
    while (world.later?.length) world.later.shift()(); // (what the game builds once the flight has started, World.later: here at once)
  } finally { globalThis.fetch = net; console.warn = warn; FACADE_CUT.on = cut; }
  world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0); // (the same wind every run: gusts are random)
  lazyLayout(world);
  const out = { world, env: envOf(world), warns, ms: Math.round(performance.now() - t0), was: { weather: world.weatherId, time: world.time, night: world.night, t: world.t, crowd: world.crowd?.on, wind: world.windBase.clone() } }; world.rnd = mulberry32(loc.seed * 7 + 1); WorldK.of(world).E.rdChance(0x9e3779b9); // (the draws from here on as after afresh)
  worlds.set(key, out);
  if (process.env.SKY_WORLD_LOG) console.log(`  [world] ${key} built in ${out.ms} ms`); // (how often, and how long: SKY_WORLD_LOG=1)
  return out;
}
// The baked road layout (#294) in a Node World: each chunk read and meshed (fine) the first time physics asks about a
// point in it (World.sampleGrid / groundAt: Layout.heightAt, ground) or a city tile waits for it (readyIn), so a test
// anywhere stands on the layout's surface as the game does once its chunks round the camera are in. Placing (lanes,
// lamps, trees, building lines: placeY, kindAt, pavedAt, edgeAt; the retaining walls' boxes) reads only the chunks already in, as in the game,
// where what was placed before a chunk arrived is placed again on it (onActive): a lane graph over the whole map
// doesn't mesh the whole map (layout/runtime.js streams them; here they're synchronous, so a
// result doesn't hang on when a chunk arrived). A chunk's mesh doesn't depend on its neighbours', so the order they're
// meshed in changes nothing. Off (?layout=0, SKY_LAYOUT=0): no layout, nothing to do. The bakes keep their World's
// ground today's (globalThis.SKY_LAYOUT_LAZY = false: tools/bake/setbacks.mjs, layout.mjs).
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
// placing that reads the layout's surface directly (Layout.heightAt), not through placeY: a traffic car's height on its
// lane (vehicles.js pathPoint), each frame, wherever it is in the city. Only the chunks in, as in the game
const quietly = { n: 0 }; { const pp = Vehicles.prototype.pathPoint; Vehicles.prototype.pathPoint = function (...a) { quietly.n++; try { return pp.apply(this, a); } finally { quietly.n--; } }; }
// the ground with nothing streamed in, whatever flew here before in this worker: the layout's chunks out till they are asked for again, and the land's tiles past the core (a height there is a
// tile's once it is in, metres from the plain one on a slope: tiles.js sample), dropped as those out of reach are
export function bare(world) {
  const L = world.layout, T = world.tiles; if (L) for (const c of [...L.chunks.values()]) L.unload(c);
  if (T?.K && T.tiles.size) for (const [i, j] of T.K.look(1e7, 1e7)) { const k = T.key(i, j), t = T.tiles.get(k); T.tiles.delete(k); if (t) T.tileNote(t, false); }
  if (T?.tiles.size) throw new Error(`${T.tiles.size} tiles would not go`);
}
export function lazyLayout(world) {
  const L = world.layout; if (!L || L.lazy || globalThis.SKY_LAYOUT_LAZY === false) return world;
  const mesh = (k) => { const e = L.index.get(k); if (!e) return undefined; let c = L.chunks.get(k);
    if (!c) { c = L.hold(k);
      if (!e.file) c.buf = groundBytes(e.ix, e.iz, !!world.loc.city).buffer; else { const b = gunzipSync(readFileSync(REPO + L.dir + e.file)); c.buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
      c.yes(); }
    if (!c.L) return undefined; /* (being fetched by the streaming: it meshes it) */
    if (!c.m.fine) { const { grid, G } = L.lattice(c.L); L.got(c, 'fine', meshChunk(c.L, grid, G, 'fine', L.edgeH(c)), null); }
    return Map.prototype.get.call(L.active, k); };
  class Active extends Map { off = 0; get(k) { return super.get(k) ?? (this.off || quietly.n ? undefined : mesh(k)); } has(k) { return super.has(k) || (!this.off && !quietly.n && !!mesh(k)); } }
  const A = new Active(L.active); L.active = A; L.lazy = true; L.on = true;
  /* (and the retaining walls' boxes, wallBoxes: what asks for them stands on the ground first, World.groundAt, which meshes
  its chunk; asking at every building in a city (walls.js registered) doesn't mesh the city) */
  for (const f of ['placeY', 'kindAt', 'pavedAt', 'edgeAt']) { const o = L[f].bind(L); L[f] = (...a) => { A.off++; try { return o(...a); } finally { A.off--; } }; }
  /* (today's road tiles, built about the camera (roads.js group.userData.update) on whatever ground is in: inside a
  layout chunk they don't draw, so building one doesn't mesh the chunks under it either) */
  const G = world.roadGroup?.userData; if (G?.update) { const up = G.update; G.update = (...a) => { A.off++; try { return up(...a); } finally { A.off--; } }; }
  /* (what's placed again on a chunk when it arrives (onActive: lamps, lanes, trees, buildings) reads only the chunks in:
  a lamp over the edge doesn't mesh the next chunk, and that one the next, across the city) */
  const quiet = (f) => (box) => { A.off++; try { return f(box); } finally { A.off--; } };
  L.subs = L.subs.map(quiet); const onActive = L.onActive.bind(L); L.onActive = (f) => onActive(quiet(f));
  const left = L.left.bind(L); L.left = (c) => { left(c); L.on = true; }; /* (a chunk dropped far from the camera (World.update): meshed again when asked about) */
  /* (what waits for a box's chunks, or asks for them, has them: the C++ knows only those that are in) */
  const over = (x0, z0, x1, z1) => { const S = L.size; if (L.place) for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) if (L.index.has(i + ',' + j)) A.has(i + ',' + j); };
  const ready = L.readyIn.bind(L); L.readyIn = (...b) => { if (L.sq && !L.sq.readyIn(...b)) return false; over(...b); return ready(...b); };
  return world;
}
// main.js's flight env for a World (the parts the flight model reads)
export function envOf(world) {
  return {
    world, groundAt: (x, z, y) => world.groundAt(x, z, y), maxGround: (x, z) => world.maxGround(x, z), windAt: (p) => world.windAt(p),
    get night() { return world.night || world.W.dark > 0.6; }, groundHeightAtSpawn: world.loc.rwyH,
    surfRay: (o, d, len) => world.surfRay(o, d, len), surfPoint: (p) => world.surfPoint(p),
    waveAmp: world.loc.marina?.waves ?? 0.06,
    walls: (x, z, r, out) => world.wallBoxes(x, z, r, out), tunnelWalls: (x, z, r, out) => WorldK.of(world).hits.walls(x, z, r, out, 2), wallPass: (e, p) => { const D = world.destruct, B = e.dk && D?.states.get(e.dk); return !!B && D.here().wrOpen(D.p, B.id, p.x, p.y, p.z) !== 0; }, /* (to look with: what is flown and walked asks kern/hits.h itself) */
    onDebrisHit: () => {},
  };
}
// walls for a stand-in with no World (the module of worldK.js noWorld): L: the boxes env.walls gives, { x, z, ux, uz, hl, hw, y0, y1, e }; none: taken away
export function standing(L = []) {
  const { E } = noWorld(), of = new Map(), id = (e) => { let k = of.get(e); if (k === undefined) of.set(e, (k = of.size)); return k; }, d = new Float64Array(L.length * 10 + 1);
  L.forEach((b, k) => d.set([b.x, b.z, b.ux, b.uz, b.hl, b.hw, b.y0, b.y1 - b.y0, id(b.e), b.e?.parts ? 1 : 0], k * 10)); const p = E.halloc(d.byteLength) >>> 0; new Float64Array(E.memory.buffer, p, d.length).set(d); E.hiMarks(p, L.length); E.hfree(p);
}
// what the browser tests reach through window.__sky, for a World: S.F.world, S.F.env, S.Aircraft, ...
export const skyOf = (w, presets) => ({ F: { world: w.world, env: w.env, paused: true }, THREE, Aircraft, REALISM, analyze, presets });

// A place loaded as the game does for a start (kern/placeFiles.h START): with its squares, their buildings and the far city, its cliffs, the layout's chunks about `at` ([x, z], 'road'). It stays so for
// the Worlds made of it after, till plain(D): most suites' are on today's ground, without cliffs
export async function started(location, quality = 'low', at = null) { const start = { at }, D = await loadReal(LOCATIONS[location], quality, null, start); return { D, where: start.where }; }
async function ofOld(location, quality) { const { E } = noWorld(), had = await loadReal(LOCATIONS[location], quality); if (E.poSide(had.p) || !had.net) had.key = ''; E.ldOld(1); try { return await started(location, quality); } finally { E.ldOld(0); } }
export function plain(D) { D.squares = D.farCity = D.cliffs = null; D.E.poNearLet(D.p); if (!D.net) D.key = ''; return D; } // (one that has let go of its old roads, kern/roadside.h: not to be had again without them, loaded anew)
// (a place that a whole start of the game's, in the case before, left with its squares and cliffs: runk)
// (and one that has let go of its old roads, kern/roadside.h, without them: loaded again)
async function todays(loc, quality) { let D = await loadReal(loc, quality); if (!D.net && D.E.poSide(D.p)) { D.key = ''; D = await loadReal(loc, quality); } return D.squares || D.cliffs ? plain(D) : D; }

// A World at a given quality, not cached (boatride: the Grand Canyon's river landing is also checked at High). Building
// one logs what it can't place and three.js's notes: kept in `said`, not printed (quiet), any other error prints.
//   const { world, env } = await nodeWorld('islands', 'low');  ...  world.dispose();
// old: made of its old roads as before, at a place that has let go of them (kern/roadside.h): to compare with, to bake from
// squares: on the new ground's squares, where the place has them (src/squares.js), as the game is: squaresAt has those round a point in
export async function nodeWorld(location, quality = 'low', { time = 10, weather = 'clear', quiet = true, squares = false, old = false } = {}) {
  const loc = LOCATIONS[location]; if (!loc) throw new Error(`no location ${location}`);
  const said = [], { log, warn, error } = console, keep = (...a) => said.push(a.map((x) => (typeof x === 'string' ? x : x?.constructor?.name)).join(' '));
  if (quiet) { console.log = console.warn = keep; console.error = (...a) => (String(a[0]).startsWith('THREE.') ? keep(...a) : error(...a)); }
  const fetch0 = globalThis.fetch; globalThis.fetch = (u, o) => (/^https?:/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : fetch0(u, o));
  try {
    const D = squares ? await (old ? ofOld : started)(location, quality).then((o) => o.D) : await todays(loc, quality); await placesReady(); await picturesReady();
    let world; try { world = new World(renderer, new Stage(), { location, quality, time, weather, ...(squares ? { layoutAt: [0, 0] } : {}) }); } finally { if (squares) plain(D); } while (world.later?.length) world.later.shift()(); lazyLayout(world);
    return { world, env: envOf(world), said };
  } finally { console.log = log; console.warn = warn; console.error = error; globalThis.fetch = fetch0; }
}
// (their files read one after another, as they are asked for: which came first is the same every run)
export async function squaresAt(world, x, z) {
  const Q = world.squares; Q.read = async (u) => { try { const b = readFileSync(REPO + u.split('?')[0]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } catch (e) { e.gone = true; throw e; } };
  for (let k = 0, idle = 0; k < 3000 && idle < 5; k++) { Q.update(x, 20, z); idle = Q.state(0) || Q.state(1) ? 0 : idle + 1; /* (asked for, or in and not yet put down) */ await new Promise((r) => setTimeout(r, 5)); } if (Q.lost.length) throw new Error(`${Q.lost.length} squares lost: ${Q.lost[0].why}`); return Q;
}
