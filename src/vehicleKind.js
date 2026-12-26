// What kind of vehicle a design is, for the words the game uses with it and what it says: FLY or DRIVE (SAIL for
// boats), "Flight time" or "Drive time", the start message, the driving modes, the voice callouts. The physics keeps its
// own flags (ac.isCar, ac.isBike, ac.isHeli...); this is the player-facing kind.
//   plane | heli | rocket | car | bike | boat
// A car with real wings (a flying car) is a plane here: it flies. A boat (st.boat / ac.isBoat: kern/made.h) sails.
import { noWorld } from './worldK.js';
import { KINDS } from './page/words.js';

const kindOf = (boat, car, bike, heli, rocket, vertical, wingArea) => KINDS[noWorld().E.stKind(+!!boat, +!!car, +!!bike, +!!heli, +!!rocket, +!!vertical, wingArea)];
export function vehicleKind(st) { return kindOf(st.boat, st.car, st.bike, st.heli, st.rocket, st.vertical, st.wingArea); } // st: analyze(design)
// the same from a built Aircraft (callouts.js has one, not the design's analysis)
export function acKind(ac, st) {
  if (st) return vehicleKind(st);
  return kindOf(ac.isBoat, ac.isCar, ac.isBike, ac.isHeli, ac.isRocket, ac.rocketPure, ac.parts.some((p) => p.d.cat === 'wing') ? 1 : 0);
}
export { WORDS, words, isLand, modeChoice, startMessage } from './page/words.js';
