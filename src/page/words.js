import { DRIVE as MODE } from '../drive.js';

// The words for each kind of vehicle (vehicleKind.js: plane | heli | rocket | car | bike | boat). go: the big button; again / restart: the end and pause menus; time: the stats' clock;
// ready: the setup's title; verb / ing: "you'll fly alone", "you're flying alone"; landings: what the stats count.
const FLY = { go: 'FLY', verb: 'fly', ing: 'flying', again: 'Fly again', restart: 'Restart flight', time: 'Flight time', ready: 'Ready for take-off', check: 'Flight check', landings: 'Landings' };
const DRIVE = { go: 'DRIVE', verb: 'drive', ing: 'driving', again: 'Drive again', restart: 'Restart drive', time: 'Drive time', ready: 'Ready to drive', check: 'Drive check', landings: 'Jumps landed' };
const SAIL = { go: 'SAIL', verb: 'sail', ing: 'sailing', again: 'Sail again', restart: 'Restart voyage', time: 'Sailing time', ready: 'Ready to sail', check: 'Sea check', landings: 'Landings' };
export const WORDS = { plane: FLY, heli: FLY, rocket: FLY, car: DRIVE, bike: DRIVE, boat: SAIL };
export const words = (k) => WORDS[k] || FLY;
export const KINDS = ['plane', 'heli', 'rocket', 'car', 'bike', 'boat']; // (kern/bench.h Sort: the rule is there)
export const kindOf = (st) => KINDS[st?.sort] ?? 'plane'; // (st: what a design amounts to: ../yard.js stats)
export const isLand = (k) => k === 'car' || k === 'bike';
// what a design is, for the statistics
export const planeKind = (st) => (st.heli ? 'helicopter' : st.car && st.wingArea < 0.5 ? 'car' : st.floats ? 'seaplane' : 'plane');

// a lap's time, of ms: 1:23.456, or with fewer decimals
export const lapTime = (ms, d = 3) => { const t = Math.round(ms / 10 ** (3 - d)), u = 10 ** d, s = Math.floor(t / u); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${String(t % u).padStart(d, '0')}`; };

// the start choices the flight setup offers besides the plain ones (kern/starts.h has the rule)
export const BOAT_STARTS = ['marina', 'waterpark', 'water', 'runway']; // boats' start choices (flightCfg.boatStart): afloat at the marina (the default), at the water park's start arch (where there is one: waterPark.js), out on open water, or sat on the runway
export const LAND_STARTS = ['park', 'road', 'evel', 'track']; // cars' and bikes' start choices besides the runway (flightCfg.landStart; World.landStart)
// An amphibian (a car or bike with a boat hull) can also start afloat: at the marina or out on the water.
export const AFLOAT_STARTS = ['marina', 'water'];

// The realism choice in the flight setup: planes, helicopters and rockets see the realism levels; land vehicles see
// the driving modes (drive.js), which fill the same three slots (arcade / pilot / sim), so saved settings, online
// sessions and the tests carry over.
const REAL_DESC = { arcade: 'Anything flies, even with one wing. Very hard to break.', pilot: 'Balance and drag matter a bit. Gentle stalls and some help.', sim: 'Real weight, balance, stalls, G-limits and hard landings.' };
const BOAT_MODE = { // (kern/flight.h: the help scales with how real it is, Arcade 1, Pilot 0.45, Sim 0)
  arcade: { name: 'Easy', desc: 'Turns where you steer, never slides and is very hard to tip over.' },
  pilot: { name: 'Skipper', desc: 'Some help steering. Flip it and it pops back up after two seconds.' },
  sim: { name: 'Pro', desc: 'No help: it slides through turns, the bow can rear up and you can capsize.' },
};
const BIKE_DESC = { arcade: 'The rider balances for you. Wheelies and stoppies, and very hard to fall off.', pilot: 'Less help with balance. Wheelies and stoppies.', sim: 'Only a little balance help and no tricks: ride it yourself.' };
export function modeChoice(k, R) { // -> { label, name, desc } for realism level R ({ id, name })
  if (k === 'boat') { const B = BOAT_MODE[R.id] || BOAT_MODE.pilot; return { label: 'Boat mode', name: B.name, desc: B.desc }; }
  if (!isLand(k)) return { label: 'Realism', name: R.name, desc: REAL_DESC[R.id] || '' };
  const D = MODE[R.id] || MODE.pilot;
  return { label: 'Driving mode', name: D.name, desc: k === 'bike' ? BIKE_DESC[R.id] : D.desc };
}

// What the game says as you start: keyed by the vehicle kind and the start id (main.js: 'runway', 'air', 'water',
// 'approach', 'pad', 'helipad'; cars' and bikes' 'park' (the stunt park), 'road' and 'evel' (the daredevil canyon
// jump); boats' 'marina', 'waterpark', 'water' and 'runway'), with the kind's own fallback named for where it starts, then the
// plane's. c: { loc, rwy, site (a helipad's or marina's name), stall (the take-off speed, in the player's units), touch, pad (the controller's gas button by name, if one is used) }
export function startMessage(k, start, c) {
  const go = c.touch ? 'GAS to go' : c.pad ? `${c.pad} to go` : 'W to go', stick = c.touch || c.pad, steer = stick ? 'steer with the stick' : 'A D to steer', lean = stick ? 'lean into the turns with the stick' : 'A D to lean into the turns';
  const afloat = `Afloat! ${go}, ${steer}. Drive up onto land to ride!`; // (an amphibious car or bike)
  const at = { runway: `Runway ${c.rwy} · ${c.loc}.`, park: `Stunt park · ${c.loc}.`, road: `On the road · ${c.loc}.`, evel: 'Daredevil canyon jump.', track: `Race track · ${c.loc}.`,
    helipad: `Rooftop helipad · ${c.site || c.loc}.`, marina: `At ${c.site || 'the marina'} · ${c.loc}.`, waterpark: `Water park · ${c.loc}.`, water: `On the water · ${c.loc}.` }[start] || `${c.loc}.`;
  const M = {
    car: { park: `${at} ${go}: hit the ramps, loop the loop!`, evel: `${at} Full gas, hit the ramp and fly the canyon!`, track: `${at} Wait for the red lights to go out, then race!`, marina: `${at} ${afloat}`, water: `${at} ${afloat}`, '*': `${at} ${go}, ${steer}!` },
    bike: { park: `${at} ${go}, lean into the turns, full gas for a wheelie!`, evel: `${at} Full gas, hit the ramp and fly the canyon!`, track: `${at} Wait for the red lights to go out, then race!`, marina: `${at} ${afloat}`, water: `${at} ${afloat}`, '*': `${at} ${go}, ${lean}!` },
    heli: {
      air: 'Hovering! Push the stick to fly forwards.',
      approach: 'On final approach. Slow down and hover over the runway, then let down gently.',
      helipad: `${at} Throttle to the middle to lift off!`,
      '*': `${at} Throttle up to the middle to lift off and hover!`,
    },
    rocket: { pad: `Launch pad · ${c.loc}. Full throttle to launch!`, '*': `${at} Full throttle and point the nose at the sky!` },
    boat: {
      marina: `${at} Full gas and it lifts up to skim across the water!`,
      waterpark: `${at} Full gas: hit the boost and fly the MEGA JUMP!`,
      runway: `${at} A boat on dry land! Its motor needs water, so bolt on a jet engine to get moving, or start at the marina.`,
      '*': `${at} ${go}, ${steer}. Full gas and it lifts up to skim across the water!`,
    },
    plane: {
      pad: `Launch pad · ${c.loc}. Full throttle to launch!`,
      runway: `Runway ${c.rwy} · ${c.loc}. Throttle up and pull back gently at ${c.stall}!`,
      air: 'Airborne! Fly safe.',
      water: 'On the water. Full throttle and lift off!',
      approach: 'On final approach. Follow the PAPI lights: two white, two red.',
    },
  };
  const m = M[k] || M.plane;
  return m[start] || m['*'] || M.plane[start] || M.plane.runway;
}
// the hour a place looks its best at, which a flight starts at until the player moves the slider: early golden hour, warm light with the streets not yet dark. The Alps' valley is in the mountains' shadow by then: earlier
export const BEST_HOUR = { islands: 17.25, canyon: 17.25, nyc: 17.25, lauterbrunnen: 16.5 };
// flightCfg's hour, by its place, unless the player has chosen one (hourSet). A flight saved before this knew only its hour: 10 was what nobody had chosen
export function bestHour(cfg) { cfg.hourSet ??= cfg.time !== 10; if (!cfg.hourSet) cfg.time = BEST_HOUR[cfg.location] ?? 17.25; return cfg.time; }
