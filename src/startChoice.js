// Where a flight starts: the start choice (the flight setup's start, land start and boat start) turned into the start
// this vehicle really gets at this place, open water found, the starts in the air planned over the ground, and the spot
// guessed before the World is in. The rules and the sums are compiled code (kern/starts.h); here is what the page knows of
// the place, asked and handed over. What chooseStart needs comes in as `w` (main.js buildFlight passes the World's
// answers), so the rule can be tested over every vehicle and every choice without building a World (tools/test/startsk.js,
// startchoice.js).
import * as THREE from 'three';
import { noWorld, WorldK } from './worldK.js';
import { seat } from './flightK.js';

export const BOAT_STARTS = ['marina', 'waterpark', 'water', 'runway']; // boats' start choices (flightCfg.boatStart): afloat at the marina (the default), at the water park's start arch (where there is one: waterPark.js), out on open water, or sat on the runway
export const LAND_STARTS = ['park', 'road', 'evel']; // cars' and bikes' start choices besides the runway (flightCfg.landStart; World.landStart)
// An amphibian (a car or bike with a boat hull) can also start afloat: at the marina or out on the water.
export const AFLOAT_STARTS = ['marina', 'water'];
const IDS = ['runway', 'air', 'water', 'approach', 'pad', 'park', 'road', 'evel', 'marina', 'waterpark']; // (kern/starts.h: RUNWAY ...; after them, a site's own kind)
const SPAWNS = [null, 'waterpark', 'afloat', 'stand', 'park', 'runway', 'pad', 'water'];
const num = (s) => IDS.indexOf(s);
const answer = (E, p, n) => new Float64Array(E.memory.buffer, p >>> 0, n);
const stBits = (st, landing) => (st.car ? 1 : 0) | (st.boat ? 2 : 0) | (st.heli ? 4 : 0) | (st.vertical ? 8 : 0) | (st.floats ? 16 : 0) | (landing ? 128 : 0);

// Open water to start on (the water start, a boat with no marina): a place's own seaplane spot, a real river, else the
// nearest open stretch, or null
export function findWater(world) {
  const E = WorldK.of(world).E, ws = world.loc.waterStart, rs = world.real?.waterStart?.(); // (a location's own seaplane spot, e.g. in a lagoon; a real river high above the water level, the Colorado)
  const [how, x, z] = answer(E, E.stWater(ws ? 1 : 0, ws?.[0] || 0, ws?.[1] || 0, rs ? 1 : 0), 3);
  return how === 1 ? new THREE.Vector3(x, 0, z) : how === 2 ? rs : null;
}

// st: analyze(design). cfg: the flight config (start, landStart, boatStart, mode). w: the place and the vehicle:
//   gearOK         it has wheels or skids that can stand on a runway (not only floats)
//   hasEngine      it has an engine (a glider starts in the air)
//   water()        open water to start on (findWater), or null
//   site(st)       the place's own start for this kind of vehicle (World.startSite: a rooftop helipad, the marina), or null
//   siteBusy(site) online: someone is already on that site
//   padOK()        the launch pad's stand fits this vehicle and nobody is on the pad
//   landStart(s)   a car's or bike's start ('park', 'road', 'evel': World.landStart), or null
//   waterPark()    the water park's start arch, or null
// Returns { start, spawn, site, park, wpark, at }: start is the start id (F.cfgStart); spawn says how to put it there:
//   'waterpark' (afloat at wpark), 'afloat' (at the site `at`, floating), 'stand' (standing on `site`), 'park' (at
//   park), 'runway', 'pad', 'water' (at `at`, the water spot) or null (start 'air' / 'approach': placed after this).
export function chooseStart(st, cfg, w) {
  // (what the rule may ask of the place, asked: cheap answers, and the water only where it can matter)
  const site = w.site(st), park = st.car && !st.heli ? w.landStart(LAND_STARTS.includes(cfg.landStart) ? cfg.landStart : 'park') : null;
  const water = st.boat || st.floats || cfg.start === 'water' ? w.water() : null, wpark = w.waterPark();
  const E = noWorld().E, bits = stBits(st, cfg.mode === 'landing') | (w.gearOK ? 32 : 0) | (w.hasEngine ? 64 : 0);
  const has = (site ? 1 : 0) | (site?.afloat ? 2 : 0) | (site && !site.afloat && w.siteBusy(site) ? 4 : 0) | (st.vertical && w.padOK() ? 8 : 0) | (park ? 16 : 0) | (wpark ? 32 : 0) | (water ? 64 : 0);
  const [s, spawn, atSite, atPark, atArch, at] = answer(E, E.stChoose(bits, st.wingArea, num(cfg.start), num(cfg.landStart), num(cfg.boatStart), has), 6);
  return { start: s === IDS.length ? site.kind : IDS[s] ?? cfg.start, spawn: SPAWNS[spawn], site: atSite ? site : null, park: atPark ? park : null, wpark: atArch ? wpark : null, at: at === 1 ? site : at === 2 ? water : null };
}

// Where a flight will start, about ([x, z]), before the place's data is in: the layout's chunks round it are fetched and
// meshed while the World is built (main.js startFlight). Wrong, that work is wasted and done again behind the loading
// screen: a start in the air was guessed at the airfield, 2 km from where it is, ~8 s of the tablet's settle (#642).
// st: the vehicle's stats; rwy: { x, len }. In the air: the side main.js planAirStart / planApproach try first.
const OTHER_END = { lauterbrunnen: 1 | 2 }; // the baked places where those planners choose the runway's other end: 1 for a landing, 2 for a helicopter (tools/test/startchoice.js checks)
export function guessStart(cfg, st, rwy) {
  const E = noWorld().E; return Array.from(answer(E, E.stGuess(stBits(st, cfg.mode === 'landing'), num(cfg.start), OTHER_END[cfg.location] || 0, rwy.x, rwy.len), 2));
}
// which start it is, for the spot a last one like it really took (LS 'startSpots': the marina, a helipad, the stunt park, the other end of the runway)
export const startKey = (cfg, st) => [cfg.location, cfg.mode === 'landing' ? 'landing' : 'free', cfg.start, cfg.rwy || 0, st.heli ? 'heli' : st.car ? 'car ' + cfg.landStart : st.boat ? 'boat ' + cfg.boatStart : st.vertical ? 'rocket' : 'plane'].join('|');

// ---------- spawn planning ----------
// Starts in the air used to be fixed offsets from the runway, which put planes inside hillsides wherever there is high
// ground off a runway end (Jungfrau, Alpine). The terrain is sampled and a runway end / glide angle / distance picked that
// clears it (kern/starts.h).
const height = (world, rwy) => rwy.h ?? world.loc.rwyH;
// the vehicle put at the runway ('runway'), in the air ('air') or on its way in ('approach') -> { s: which end of the runway, throttle }
export function putAt(ac, env, world, start, rwy, st, slot) { const [s, throttle] = seat(ac, env, num(start), rwy, height(world, rwy), (st.heli ? 1 : 0) | (st.vertical ? 2 : 0), Number.isFinite(st.stall) ? st.stall : NaN, slot); ac.syncVisual(); return { s, throttle }; }
export function planApproach(world, rwy) {
  const E = WorldK.of(world).E, [s, dist, deg, worst, heading, alt] = answer(E, E.stApproach(rwy.x, rwy.len, height(world, rwy)), 6);
  return { s, dist, deg, worst, heading, alt };
}
export function planAirStart(world, rwy, above) {
  const E = WorldK.of(world).E, [s, heading, alt] = answer(E, E.stAirStart(rwy.x, rwy.len, height(world, rwy), above), 3);
  return { s, heading, alt };
}
