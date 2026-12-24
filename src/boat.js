// Boats: a hull measured, and what a boat is made of (detectBoat), for any vehicle with a boat hull (boatParts.js). Floating,
// planing and steering are compiled code (kern/flight.h boatFrame, boatForces); nothing of it runs for planes, cars, bikes or seaplanes.
//
// The hull floats by its real shape. Each hull part is measured when it's baked: vertical rays through its hull
// meshes give columns of solid hull (bottom, top, plan area, the bottom's normal). Every substep each column that dips
// into the water is pushed up by the weight of the water it displaces (Archimedes), at the middle of its wet part, so a
// heeled or trimmed hull rights itself the way its shape says, and a hull loaded at one end sits down at that end.
// Columns over land do nothing: on a beach or a trailer a boat just sits on its hull points (aircraft.contacts).
//
// Moving through the water:
//   - planing: the bottom presses on the water it moves into, ½ρ·cp·(v·n)·|v| on each wet panel. At speed that lifts
//     the hull until only its after part is wet: up on the plane. Below planing speed the hull drags its own bow wave
//     (a resistance hump, worst at a Froude number of ~0.5) and its stern sinks into the trough: the bow rises, then
//     levels out as it gets over the hump. Displacement hulls (planing 0) meet a wall at hull speed instead.
//   - drag: skin friction on the wet bottom, the wave hump, and a keel that stops it sliding sideways.
//   - waves: a gentle swell (wave) moves the water every column sees: the boat bobs and pitches over it.
//   - the motors (engine.type 'marine') push only while their propeller / jet intake is under water (it fades out as
//     it breaks the surface). Outboards and jets swivel their thrust to steer; a propeller and rudder steers with the
//     rudder in the flow (the propeller's wash keeps it working at low speed). Brake = reverse thrust.
//   - Arcade / Pilot help: the steering sets a turn rate, the boat leans into its turns (a little in Sim too, as a V
//     hull does), the bow can't rear past ~13°, and a boat stuck upside down is set upright after 2 s.
import * as THREE from 'three';
import { measuresOf } from './partModels.js';
import { hullsOf } from './bench.js';

const G = 9.81, RHO = 1000;
// Columns of a hull part in its own frame, measured when it's baked (tools/models/measure.mjs columnsOf): [{ x, z, y0, y1 (one solid interval), dx, dz, n (which way the bottom faces: the lowest interval only) }]
const colCache = new Map();
export function hullColumns(id) { let L = colCache.get(id); if (!L) colCache.set(id, (L = (measuresOf(id).columns || []).map(([x, z, y0, y1, dx, dz, ...n]) => ({ x, z, y0, y1, dx, dz, n: n.length ? n : null })))); return L; }

// ---------- the flight model's side ----------
// After the parts are built (aircraft.js constructor). What the boat is (its state: flightK.js Boat), or null for anything else.
export function detectBoat(ac) {
  if (ac.isHeli || !ac.parts.some((p) => p.d.boatHull)) return null;
  const cols = hullsOf(ac.parts.map((p) => p.p)).map(({ part, ...c }) => ({ ...c, ref: ac.parts[part], H: ac.parts[part].d.boatHull }));
  if (!cols.length) return null;
  let zMin = Infinity, zMax = -Infinity, Awp = 0, planing = 0, turn = 0, bank = 0;
  for (const c of cols) { zMin = Math.min(zMin, c.b.z); zMax = Math.max(zMax, c.b.z); if (c.n) { Awp += c.dA; planing += c.H.planing * c.dA; turn += c.H.turn * c.dA; bank += c.H.bank * c.dA; } }
  const motors = [];
  for (const p of ac.parts) {
    const e = p.d.engine, E = p.engine; if (e?.type !== 'marine') continue;
    const P = (v) => (v ? new THREE.Vector3(...v).applyMatrix4(p.m) : null);
    E.propAt_ = P(e.propAt); E.thrustAt_ = P(e.thrustAt); E.rudderAt_ = P(e.rudderAt); E.fwd_ = new THREE.Vector3(0, 0, -1).transformDirection(p.m); Object.defineProperty(E, 'bite', { get() { return this.grab; } }); // (bite: the engine sound: a propeller out of the water over-revs)
    motors.push({ part: p, e: E, def: e, thrustAt: E.thrustAt_, get steer() { return E.swing; }, get bite() { return E.grab; } });
  }
  const L = Math.max(1, zMax - zMin);
  return {
    cols, motors, L, Awp, planing: Awp ? planing / Awp : 1, turn: Awp ? turn / Awp : 0.6, bank: Awp ? bank / Awp : 0.3,
    cH: 2 * 0.45 * Math.sqrt(RHO * G * ac.mass / Math.max(0.5, Awp)), // heave damping per m² of wet bottom (ζ ≈ 0.45)
  };
}
