// Where a flight starts: the start choice (the flight setup's start, land start and boat start) turned into the start
// this vehicle really gets at this place, and how it is put there. chooseStart is pure: what it needs to know about the
// place comes in as `w` (main.js buildFlight passes the World's answers), so the rule can be tested over every vehicle
// and every choice without building a World (tools/test/startchoice.js).
import * as THREE from 'three';

export const BOAT_STARTS = ['marina', 'waterpark', 'water', 'runway']; // boats' start choices (flightCfg.boatStart): afloat at the marina (the default), at the water park's start arch (where there is one: waterPark.js), out on open water, or sat on the runway
export const LAND_STARTS = ['park', 'road', 'evel']; // cars' and bikes' start choices besides the runway (flightCfg.landStart; World.landStart)
// An amphibian (a car or bike with a boat hull) can also start afloat: at the marina or out on the water.
export const AFLOAT_STARTS = ['marina', 'water'];

// Open water to start on (the water start, a boat with no marina): a place's own seaplane spot, a real river, else the
// nearest open stretch, or null
export function findWater(world) {
  const ws = world.loc.waterStart; // a location's own seaplane spot (e.g. in a lagoon, not out in the surf)
  if (ws && world.heightAt(ws[0], ws[1]) < world.waterLevel - 2) return new THREE.Vector3(ws[0], 0, ws[1]);
  const rs = world.real?.waterStart?.(); if (rs) return rs; // a real river high above the water level (the Colorado)
  for (let r = 300; r < 6000; r += 150) for (let a = 0; a < Math.PI * 2; a += 0.25) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    let ok = true; for (let k = -6; k <= 6; k++) if (world.heightAt(x, z + k * 60) > world.waterLevel - 2) { ok = false; break; }
    if (ok) return new THREE.Vector3(x, 0, z + 200);
  }
  return null;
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
  // cars and bikes have their own start choices (LAND_STARTS), the stunt park by default; an amphibian (with a boat
  // hull) may pick a boat's start instead (AFLOAT_STARTS), and then starts as a boat does
  const afloatStart = st.car && st.boat && !st.heli && AFLOAT_STARTS.includes(cfg.landStart);
  const land = st.car && !st.heli && !afloatStart;
  let start = land ? (LAND_STARTS.includes(cfg.landStart) ? cfg.landStart : 'park') : afloatStart ? cfg.landStart : st.boat ? (BOAT_STARTS.includes(cfg.boatStart) ? cfg.boatStart : 'marina') : cfg.start; // (boats: BOAT_STARTS, the marina by default)
  if (cfg.mode === 'landing' && !st.boat) start = 'approach';
  else if (start === 'water' || (start === 'runway' && st.floats && !w.gearOK)) start = 'water';
  if (start === 'runway' && !w.hasEngine && !st.boat) start = 'air';
  if (st.boat && (start === 'water' || (start === 'marina' && !w.site(st))) && !w.water()) start = 'runway'; // no water here at all: it sits on the runway
  if (st.car && st.wingArea < 0.5 && (start === 'air' || start === 'approach')) start = 'runway'; // cars without wings start on the ground
  if (st.vertical && start !== 'water') start = w.padOK() ? 'pad' : 'runway'; // rockets launch standing on their tail
  const park = land && start !== 'runway' && cfg.mode !== 'landing' ? w.landStart(start) : null; // cars and bikes: the stunt park's arch, a street or the canyon jump (World.landStart)
  if (!park && LAND_STARTS.includes(start)) start = 'runway'; // (none here: the runway)
  // a place's own start for this kind of vehicle (world.sites: New York's helicopters on a rooftop helipad), if nobody is on it
  const site = !park && cfg.mode !== 'landing' && ((start === 'runway' && !st.boat) || start === 'marina') ? w.site(st) : null; // (boats: the marina, when they pick it)
  if (start === 'marina' && !site) start = 'water'; // (no marina here: any open water)
  const wpark = start === 'waterpark' ? w.waterPark() : null; // boats: the water park's start arch (waterPark.js)
  if (start === 'waterpark' && !wpark) start = w.site(st) ? 'marina' : 'water'; // (none here: the marina)
  let spawn = null, at = null;
  if (wpark) spawn = 'waterpark'; // afloat at the arch, facing the boost strip and the MEGA JUMP
  else if (start === 'marina' && !site) { const s2 = w.site(st); if (s2) { start = s2.kind; spawn = 'afloat'; at = s2; } else start = 'water'; } // (no water park here: the marina)
  else if (site?.afloat) { start = site.kind; spawn = 'afloat'; at = site; } // a boat floats at its waterline (Aircraft.spawn), side by side online
  else if (site && !w.siteBusy(site)) { start = site.kind; spawn = 'stand'; } // standing on it, engines off
  else if (park) spawn = 'park';
  else if (start === 'runway') spawn = 'runway';
  else if (start === 'pad') spawn = 'pad';
  else if (start === 'water') { const p = w.water(); if (p) { spawn = 'water'; at = p; } else start = 'air'; }
  return { start, spawn, site, park, wpark, at };
}

// Where a flight will start, about ([x, z]), before the place's data is in: the layout's chunks round it are fetched and
// meshed while the World is built (main.js startFlight). Wrong, that work is wasted and done again behind the loading
// screen: a start in the air was guessed at the airfield, 2 km from where it is, ~8 s of the tablet's settle (#642).
// st: the vehicle's stats; rwy: { x, len }. In the air: the side main.js planAirStart / planApproach try first.
const OTHER_END = { lauterbrunnen: { landing: true, heli: true } }; // the baked places where those planners choose the runway's other end (tools/test/startchoice.js checks)
export function guessStart(cfg, st, rwy) {
  const E = OTHER_END[cfg.location] || {};
  if (cfg.mode === 'landing' && !st.boat) return [rwy.x, (E.landing ? -1 : 1) * (rwy.len / 2 - 380 + 2600)];
  if (st.boat || st.car || st.vertical) return cfg.start === 'runway' ? [rwy.x, rwy.len / 2 - 60] : [0, 0];
  if (cfg.start === 'air') return [rwy.x, (E.heli && st.heli ? -1 : 1) * (rwy.len / 2 + 1200)];
  return cfg.start === 'runway' ? [rwy.x, rwy.len / 2 - 60] : [0, 0];
}
// which start it is, for the spot a last one like it really took (LS 'startSpots': the marina, a helipad, the stunt park, the other end of the runway)
export const startKey = (cfg, st) => [cfg.location, cfg.mode === 'landing' ? 'landing' : 'free', cfg.start, cfg.rwy || 0, st.heli ? 'heli' : st.car ? 'car ' + cfg.landStart : st.boat ? 'boat ' + cfg.boatStart : st.vertical ? 'rocket' : 'plane'].join('|');

// ---------- spawn planning ----------
// Starts in the air used to be fixed offsets from the runway, which put planes inside hillsides wherever there is high
// ground off a runway end (Jungfrau, Alpine). Sample the terrain and pick a runway end / glide angle / distance that clears it.
const SPAWN_MARGIN = 30;
function groundMax(world, x, z, r = 60) { let m = world.waterLevel; for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) m = Math.max(m, world.heightAt(x + dx, z + dz)); return m; }
// s = +1 approaches over +z flying towards -z (heading 0), s = -1 from -z (heading pi)
export function planApproach(world, rwy) {
  const L = rwy.len, h = rwy.h ?? world.loc.rwyH;
  let best = null;
  for (const dist of [2600, 2000, 1500, 1100]) for (const deg of [3, 4, 5, 6.5]) for (const s of [1, -1]) {
    const t = Math.tan(THREE.MathUtils.degToRad(deg)); let worst = Infinity;
    for (let d = 0; d <= dist; d += 40) { const need = h + d * t + 3, g = groundMax(world, rwy.x, s * (L / 2 - 380 + d)); worst = Math.min(worst, need - g - (d > 500 ? SPAWN_MARGIN : 0)); }
    const c = { s, dist, deg, worst, heading: s > 0 ? 0 : Math.PI, alt: h + dist * t + 3 };
    if (worst >= 0) return c;
    if (!best || worst > best.worst) best = c;
  }
  best.alt -= best.worst; // nothing clean: steepen the best one until it clears
  return best;
}
export function planAirStart(world, rwy, above) {
  const L = rwy.len, h = rwy.h ?? world.loc.rwyH;
  const plan = (s) => { // the start point and the 3 km run in towards the runway
    let need = h + above;
    for (let d = 0; d <= 3000; d += 100) { const z = s * (L / 2 + 1200 - d); need = Math.max(need, groundMax(world, rwy.x, z, 300) + 250); }
    return { s, heading: s > 0 ? 0 : Math.PI, alt: need };
  };
  const a = plan(1), b = plan(-1);
  return b.alt < a.alt - 50 ? b : a; // prefer the usual side unless the other one is clearly lower
}
