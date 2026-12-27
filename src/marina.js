// Marinas: where boats start. Every real location with suitable water has one (loc.marina in realworld.js: how big the waves are), at a pinned spot
// (sites.js). The docks are stored models (tools/models/marina.mjs), stood there in C++ (kern/placeBuilt.h marinaStep).
//
// On a sea or a lake: a stretch of shore with deep water in front of it (at least ~2.5 m under the docks,
// clear water 450 m out for a channel), low, gently sloping land behind it for the boathouse, and no buildings, bridges
// or airport in the way. It gets a main pier on pilings out from the shore with finger piers and boats moored in the
// slips, a T-head fuel dock with pumps and a kiosk, a boathouse with a slipway, lamp posts, red and green buoys marking
// the channel out, and mooring buoys with boats on them.
// On a river high above the world's water level (the Colorado): a flat, wide, deep enough reach with a low
// bank: a smaller landing, a dock along the bank with a boat ramp, a fuel pump, a boat shed, boats tied up alongside,
// buoys up and down the channel.
//
// Boats start afloat at the channel's mouth, facing open water (start). The docks, piers and ramps are solid for
// everything that drives or floats (collide.js: one CollisionMesh, like the stunt park's), so cars can drive out onto
// the piers. What stands there and its lamps are drawn from what the World's module keeps of it (site: kern/sited.h); the moored
// boats are stored too, and drawn in C++ (kern/standing.h).
import * as THREE from 'three';
import { Place } from './place.js';
import { marinaPatch, onPatch } from './sites.js';

// does a footprint (P: [[x, z]...]) stand on the marina's patch (pad m round it)? Its corners or its middle inside it
// (sites.js onPatch: the city worker asks it too, of the patch as plain data)
export function onMarina(world, P, pad = 3) { return onPatch(marinaPatch(world.marinaSite, !!world.loc.marina?.river), P, pad); }
export class Marina {
  // as it was built (kern/placeBuilt.h Built quay). p: its walls and lamps (sitesBuild.h Site); start: where a boat starts: { pos, heading } (heading as Aircraft.spawn takes it: 0 = -z); boats: where they lie ({ pick: 0..1 of the small ones, -1 the big; x, y: the water; z, yaw })
  constructor(world) {
    const { E } = world.building, d = new Float64Array(E.memory.buffer, E.btQuay() >>> 0), [x, z, wl, , cs, sn, sx, sz, heading, nMoor] = d; let q = 10 + nMoor * 3; this.world = world; this.p = E.btMarina() >>> 0;
    this.x = x; this.z = z; this.wl = wl; this.start = { pos: new THREE.Vector3(sx, 0, sz), heading }; this.boats = Array.from({ length: d[q++] }, (_, k) => { const [pick, x, y, z, yaw] = d.subarray(q + k * 5, q + k * 5 + 5); return { pick, x, y, z, yaw }; });
    this.group = new Place('marina'); world.group.add(this.group);
  }
}
