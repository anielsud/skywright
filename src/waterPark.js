// Water parks: an aquatic stunt park for boats (and anything that floats) on open water at every real location with
// room for one (loc.waterPark): floating launch ramps you hit flat out and fly off, a MEGA JUMP over an island, a
// container barge or a log raft, a boost strip on the water, a hoop to jump through, a buoy slalom, a waterfall you
// drive through, grandstands, flags and a start arch on pontoons. Boats start at the arch ('At the water park').
//
// Made in C++ (kern/placeBuilt.h waterPark) at its pinned spot (kern/looks.h SITES, found by tools/sites/water.mjs): a stored model (tools/models/parks/water.mjs), drawn by kern/sited.h, what drives a boat
// through it in kern/parks.h. The ramps are 'slick' (collide.js): a wet plastic deck a hull slides up.
//
// How boats fly: the hull points ride up the ramp (aircraft.js contacts; a submerged ramp foot counts, kern/flight.h
// envPoint). Out of the water a boat's motor has nothing to push on, so the boost strip carries it to its speed
// and on up the ramp to the lip, the same for a jet ski or a fireboat. In the air, Arcade and Pilot hold a boat level
// with its flight, nose a touch up, so it lands flat on its hull (a nose-heavy hull would dive off the lip); Sim
// leaves it alone. A boat stranded high and dry on a ramp or the island is pushed back into the water.
import { ParksK, parkAt } from './parksK.js';

// A location's water park, as it was built (one: loc.waterPark). board: whose signs it shows
export class WaterParks {
  constructor(world) {
    const park = (this.park = parkAt(world, 2)); this.K = new ParksK(world, 1); this.board = `water-${park.signs}`;
    this.start = park.start = { id: 'waterpark', pos: park.at, heading: park.heading(1), at: park.line((slot) => [14 * Math.ceil(slot / 2), slot ? (slot % 2 ? -9 : 9) : 0]) };
  }
  inside(x, z, m = 0) { return this.park.inside(x, z, m); }
}
