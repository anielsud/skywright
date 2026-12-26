// The airfield's furniture (#227 phase 1; kern/airport.h makes it: the light fixtures, the approach lights, the PAPI's housings, the signs, the instrument landing's masts): where it stands, for what
// keeps clear of it or lights it.
import { PLAN } from './placeK.js';

// where the airport's landside road leaves its no-go box (roads.js routes the rest of the way to the road network;
// the ground along the road is held at runway height out to here). Bora Bora's field is on a reef islet: no road.
export function airportGate(loc) {
  if (!loc || loc.id === 'islands') return null;
  return { x: PLAN.GATE_X, z: PLAN.GATE_Z, h: loc.rwyH, heading: Math.PI / 2 }; // (on the fence's east side)
}

// the taxiway connectors (World.buildRunway paves them): z of each, and its letter
export const CONNECTORS = [{ z: 880, name: 'B' }, { z: 0, name: 'C' }, { z: -880, name: 'D' }];
export const TAXI = { x0: PLAN.TAXI_X0, x1: 98 };
// how far the approach lights and the localizers reach (other sites keep clear: launchpad.js): rows at the runway's end + start + k * step
export const ALS = { start: PLAN.ALS_START, rows: PLAN.ALS_ROWS, step: PLAN.ALS_STEP, half: PLAN.ALS_HALF, wide: PLAN.ALS_WIDE }, LOC_Z = PLAN.LOC_Z; // (LOC_Z: the localizer's array this far past the far end)
