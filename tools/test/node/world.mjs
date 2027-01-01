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
import { existsSync, readFileSync } from 'node:fs';
import { FACADE_CUT } from '../../../src/cityBuild.js';
import { fileURLToPath } from 'node:url';
import { Villages } from '../../../src/villageK.js';
import { GeoStream } from '../../../src/geostream.js';
import { WorldK, noWorld } from '../../../src/worldK.js';
import { dropAll } from './geo.mjs';
import { mulberry32 } from '../../../src/noise.js';
import { siteBytes } from '../../../src/packs.js';
// the land streamed in past the baked squares never comes: World.update asks for it each frame, and what the network answered, whenever it did, changed the ground
// for whatever case came next in this worker (2026-12: the sea floor off Hawaii). A suite that wants some gives it, or has a stream of its own
GeoStream.prototype.here = () => new Promise(() => {});
Villages.raw = true; // (a village chunk's vertices as they were written, for what reads them back: bldcheck.js)

const worlds = new Map();
// the table of squares (kern/squares.h Map s) the session has, and the one a World reads: the same, a World's from its making on
const table = (w) => [noWorld().E, WorldK.of(w).E].map((E) => { const m = new Uint32Array(E.memory.buffer, E.squareMap() >>> 0, 8); return [m[0], m[1], m[2], m[3], m[7]]; }).join(); // (which squares it has, and where: another may come to lie where it lay)
// a worker goes on to another place only when no case is left for the one it has (run.mjs pick): that one's World goes
export const only = (id) => { for (const [k, o] of [...worlds]) if (k !== id) { worlds.delete(k); if (!o.world.disposed) o.world.dispose(); } }; // (its module's memory back at once: it lies in the session's, src/worldK.js make, for the next one's; and its squares, the session's too: one World at a time has any)
// before each case (run.mjs): the World as it was made, whatever the one before did to it: its sky and clock, the ground streamed in, the map drawn, who's about, and C++'s chance from its start
export function afresh() {
  for (const [k, o] of [...worlds]) if (table(o.world) !== o.table) { worlds.delete(k); if (!o.world.disposed) o.world.dispose(); } /* (a case put squares of its own in the session's module, or forgot those there were: this World has none any more, no roads and no ground but the coarse; made anew when it is next asked for) */
  for (const { world: w, was } of worlds.values()) {
    w.setWeather(was.weather); w.windBase.copy(was.wind); /* (each setWeather draws a new wind) */ w.rnd = mulberry32(w.loc.seed * 7 + 1); w.setTime(was.time); w.night = was.night; w.reset(); w.t = was.t; w.gust.set(0, 0, 0); w.gustT.set(0, 0, 0); if (w.crowd && 'on' in w.crowd && w.crowd.on !== was.crowd) w.crowd.on = was.crowd;
    w.highHide({ position: { x: 0, y: -1e4, z: 0 } }); delete w.highHideExtra; /* (left from 20 km up, what stands on the ground was hidden for whoever came next: a wreck's debris, 2027-01) */ settle.clear(w); const D = w.real; if (D) { dropAll(D.stream); D.stream.tint = [1, 1, 1]; D.stream.tintDone = false; D.zMax = 10; D.attach(w); } w.mapTiles?.dispose(); WorldK.of(w).E.rdChance(0x9e3779b9);
  }
  noWorld().E.rdChance(0x9e3779b9);
}
// after each case (run.mjs): what it did to a World the next ones share, by name ('' if nothing): its memory given back, or itself. What broke of it showed cases later, under another suite's name (2026-12: a copy of a World ended, and its roads with it)
export function harmed() { for (const [k, { world: w }] of worlds) { if (w.disposed) return `${k}: disposed of`; if (w.kern && !w.kern.E.answer()) return `${k}: its place given back`; } return ''; }
const renderer = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => ({})) });

// the World at a location (cached per worker): { world, env, warns (console.warn while it was built), ms }
// composed: the walls as the builders compose them (one facade program a wall), not cut into the plain pieces the game
// draws (cityBuild.js FACADE_CUT): for what asks which facade a building was given; a World of its own
// own: a World of its own under that name, for a suite that damages what stands in it (solidsk.js)
export async function worldAt(id, { time = 11, composed = false, own = '' } = {}) {
  const key = id + (composed ? ' composed' : '') + (own ? ' ' + own : ''); { const had = worlds.get(key); if (had && (had.world.disposed || table(had.world) === had.table)) return had; } /* (asked here too: a case that doesn't say which World it needs has none made afresh for it) */
  only(null); const t0 = performance.now(), loc = LOCATIONS[id];
  if (!loc) throw new Error(`no location ${id}`);
  // (offline: the land streamed in past the baked squares (geostream.js) is left out. It only reaches beyond the
  // coarse square, kilometres from anything tested, and the network would make a run slower and less repeatable)
  // (the backdrop shipped with a place, geo.bin, is left out too: Node decodes its PNG heights but not its JPEG imagery)
  const net = globalThis.fetch; globalThis.fetch = (u, o) => (/^https?:|geo\.bin$/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : net(u, o));
  const warn = console.warn, warns = []; console.warn = (...a) => { warns.push(a.map(String).join(' ')); warn(...a); }; // (kept: e.g. '[stunts] no flat, clear site')
  let world; const cut = FACADE_CUT.on; if (composed) FACADE_CUT.on = false;
  try {
    await started(id); await placesReady(); await picturesReady();
    world = new World(renderer, new Stage(), { location: id, quality: 'low', time, weather: 'clear' });
    while (world.later?.length) world.later.shift()(); // (what the game builds once the flight has started, World.later: here at once)
  } finally { globalThis.fetch = net; console.warn = warn; FACADE_CUT.on = cut; }
  world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0); // (the same wind every run: gusts are random)
  const out = { world, env: envOf(world), warns, ms: Math.round(performance.now() - t0), was: { weather: world.weatherId, time: world.time, night: world.night, t: world.t, crowd: world.crowd?.on, wind: world.windBase.clone() } }; world.rnd = mulberry32(loc.seed * 7 + 1); WorldK.of(world).E.rdChance(0x9e3779b9); // (the draws from here on as after afresh)
  out.table = table(world); worlds.set(key, out);
  if (process.env.SKY_WORLD_LOG) console.log(`  [world] ${key} built in ${out.ms} ms`); // (how often, and how long: SKY_WORLD_LOG=1)
  return out;
}
// The squares (src/squares.js) in a Node World: none is in till a test says where it is (settle), as the game has those round the camera; everywhere else is the ground they are seen on from afar, the place's
// own grids. Their files are read when they are asked for, one after another, so that all of it can be had in one go, with no waiting: soon() is what Squares.read gives here, answered by hand() or, if nobody asks
// for that, a moment later.
const REPO = fileURLToPath(new URL('../../../', import.meta.url)), mail = [];
function hand() { let n = 0; for (; mail.length; n++) { const { u, yes, no } = mail.shift(); let b; try { b = readFileSync(REPO + u.split('?')[0]); } catch (e) { e.gone = true; no?.(e); continue; } yes(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); } return n; }
export const soon = (u) => ({ then(yes, no) { if (!existsSync(REPO + u.split('?')[0])) return siteBytes(u).then(yes, no); /* (in a pack, or not at all) */ mail.push({ u, yes, no }); setTimeout(hand); return Promise.resolve(); } });
// those round (x, z) in, near and far, with what drives and stands on them; whoever listens for them is told. -> the Squares
export function settle(world, x, z, y = 20) {
  const Q = world.squares; for (let k = 0, idle = 0; k < 20000 && idle < 3; k++) { Q.E.sqAgain(Q.p); Q.update(x, y, z); idle = hand() || Q.state(0) || Q.state(1) || Q.state(3) === 1 ? 0 : idle + 1; } if (Q.lost.length) throw new Error(`${Q.lost.length} squares lost: ${Q.lost[0].why}`); world.building.E.cvWindow(x, z); return Q;
}
// none of them in, as a World is made
settle.clear = (world) => { const Q = world.squares; if (Q && !Q.gone && Q.state(2)) { Q.update(1e7, 20, 1e7); hand(); Q.update(1e7, 20, 1e7); } };
// a build begun and taken no further than its towns' houses, the page having no part in any step (it needs none till then): for houses of a test's own
export function townsOf(B) { let k = 1; while (k > 0 && !B.E.vlTowns()) k = B.E.plStep(); if (!B.E.vlTowns()) throw new Error(`no towns in it: ${k}`); }
// the ground with nothing streamed in, whatever flew here before in this worker: the squares out, and the land's tiles past the core (a height there is a tile's once it is in, metres from the plain one on a slope:
// tiles.js sample), dropped as those out of reach are
export function bare(world) {
  settle.clear(world); const T = world.tiles;
  if (T?.K && T.tiles.size) for (const [i, j] of T.K.look(1e7, 1e7)) { const k = T.key(i, j), t = T.tiles.get(k); T.tiles.delete(k); if (t) T.tileNote(t, false); }
  if (T?.tiles.size) throw new Error(`${T.tiles.size} tiles would not go`);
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

// A place loaded as the game does for a start (kern/placeFiles.h START): with its squares, their buildings and the far city, its cliffs. at: where ([x, z], 'road')
export async function started(location, quality = 'low', at = [0, 0]) { const start = { at }, D = await loadReal(LOCATIONS[location], quality, null, start); if (D.squares) D.squares.read = soon; return { D, where: start.where }; }

// A World at a given quality, not cached (boatride: the Grand Canyon's river landing is also checked at High). Building
// one logs what it can't place and three.js's notes: kept in `said`, not printed (quiet), any other error prints.
//   const { world, env } = await nodeWorld('islands', 'low');  ...  world.dispose();
// Any other World this worker has goes: the squares are the session's, and one World's at a time
export async function nodeWorld(location, quality = 'low', { time = 10, weather = 'clear', quiet = true } = {}) {
  only(null);
  const loc = LOCATIONS[location]; if (!loc) throw new Error(`no location ${location}`);
  const said = [], { log, warn, error } = console, keep = (...a) => said.push(a.map((x) => (typeof x === 'string' ? x : x?.constructor?.name)).join(' '));
  if (quiet) { console.log = console.warn = keep; console.error = (...a) => (String(a[0]).startsWith('THREE.') ? keep(...a) : error(...a)); }
  const fetch0 = globalThis.fetch; globalThis.fetch = (u, o) => (/^https?:/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : fetch0(u, o));
  try {
    await started(location, quality); await placesReady(); await picturesReady(); const world = new World(renderer, new Stage(), { location, quality, time, weather, layoutAt: [0, 0] }); while (world.later?.length) world.later.shift()();
    return { world, env: envOf(world), said };
  } finally { console.log = log; console.warn = warn; console.error = error; globalThis.fetch = fetch0; }
}
export const squaresAt = async (world, x, z) => settle(world, x, z);
