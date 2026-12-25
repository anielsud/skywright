// What kind of vehicle a design is, for the words the game uses with it and what it says: FLY or DRIVE (SAIL for
// boats), "Flight time" or "Drive time", the start message, the driving modes, the voice callouts. The physics keeps its
// own flags (ac.isCar, ac.isBike, ac.isHeli...); this is the player-facing kind.
//   plane | heli | rocket | car | bike | boat
// A car with real wings (a flying car) is a plane here: it flies. A boat (st.boat / ac.isBoat: kern/made.h) sails.
import { DRIVE } from '../../../src/drive.js';

export function vehicleKind(st) { // st: analyze(design)
  if (st.boat && !st.car) return 'boat'; // (a car or bike with a hull is an amphibian: a car or bike that floats)
  if (st.bike) return 'bike';
  if (st.heli) return 'heli';
  if (st.car && st.wingArea < 0.5) return 'car';
  if (st.rocket && st.vertical) return 'rocket';
  return 'plane';
}
// the same from a built Aircraft (callouts.js has one, not the design's analysis)
export function acKind(ac, st) {
  if (st) return vehicleKind(st);
  if (ac.isBoat && !ac.isCar) return 'boat';
  if (ac.isBike) return 'bike';
  if (ac.isHeli) return 'heli';
  if (ac.isCar && !ac.parts.some((p) => p.d.cat === 'wing')) return 'car';
  if (ac.isRocket && ac.rocketPure) return 'rocket';
  return 'plane';
}
export const isLand = (k) => k === 'car' || k === 'bike';

// The words for each kind. go: the big button; again / restart: the end and pause menus; time: the stats' clock;
// ready: the setup's title; verb / ing: "you'll fly alone", "you're flying alone"; landings: what the stats count.
const FLY = { go: 'FLY', verb: 'fly', ing: 'flying', again: 'Fly again', restart: 'Restart flight', time: 'Flight time', ready: 'Ready for take-off', check: 'Flight check', landings: 'Landings' };
const DRIVE_W = { go: 'DRIVE', verb: 'drive', ing: 'driving', again: 'Drive again', restart: 'Restart drive', time: 'Drive time', ready: 'Ready to drive', check: 'Drive check', landings: 'Jumps landed' };
const SAIL = { go: 'SAIL', verb: 'sail', ing: 'sailing', again: 'Sail again', restart: 'Restart voyage', time: 'Sailing time', ready: 'Ready to sail', check: 'Sea check', landings: 'Landings' };
export const WORDS = { plane: FLY, heli: FLY, rocket: FLY, car: DRIVE_W, bike: DRIVE_W, boat: SAIL };
export const words = (k) => WORDS[k] || FLY;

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
  const D = DRIVE[R.id] || DRIVE.pilot;
  return { label: 'Driving mode', name: D.name, desc: k === 'bike' ? BIKE_DESC[R.id] : D.desc };
}

// What the game says as you start: keyed by the vehicle kind and the start id (main.js: 'runway', 'air', 'water',
// 'approach', 'pad', 'helipad'; cars' and bikes' 'park' (the stunt park), 'road' and 'evel' (the daredevil canyon
// jump); boats' 'marina', 'waterpark', 'water' and 'runway'), with the kind's own fallback named for where it starts, then the
// plane's. c: { loc, rwy, site (a helipad's or marina's name), stall (the take-off speed, in the player's units), touch }
export function startMessage(k, start, c) {
  const go = c.touch ? 'GAS to go' : 'W to go', steer = c.touch ? 'steer with the stick' : 'A D to steer', lean = c.touch ? 'lean into the turns with the stick' : 'A D to lean into the turns';
  const afloat = `Afloat! ${go}, ${steer}. Drive up onto land to ride!`; // (an amphibious car or bike)
  const at = { runway: `Runway ${c.rwy} · ${c.loc}.`, park: `Stunt park · ${c.loc}.`, road: `On the road · ${c.loc}.`, evel: 'Daredevil canyon jump.',
    helipad: `Rooftop helipad · ${c.site || c.loc}.`, marina: `At ${c.site || 'the marina'} · ${c.loc}.`, waterpark: `Water park · ${c.loc}.`, water: `On the water · ${c.loc}.` }[start] || `${c.loc}.`;
  const M = {
    car: { park: `${at} ${go}: hit the ramps, loop the loop!`, evel: `${at} Full gas, hit the ramp and fly the canyon!`, marina: `${at} ${afloat}`, water: `${at} ${afloat}`, '*': `${at} ${go}, ${steer}!` },
    bike: { park: `${at} ${go}, lean into the turns, full gas for a wheelie!`, evel: `${at} Full gas, hit the ramp and fly the canyon!`, marina: `${at} ${afloat}`, water: `${at} ${afloat}`, '*': `${at} ${go}, ${lean}!` },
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
