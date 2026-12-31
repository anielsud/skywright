// The airfield's furniture (#227 phase 1; kern/airport.h makes it: the light fixtures, the approach lights, the PAPI's housings, the signs, the instrument landing's masts): where it stands, for what
// keeps clear of it or lights it.
import { PLAN } from './placeK.js';

// where the airport's landside road leaves its no-go box (the squares' roads go on from there;
// the ground along the road is held at runway height out to here). Bora Bora's field is on a reef islet: no road.
// the place's own airport, 1 for the first of them (kern/airportPlan.h REAL), and what is known of it; 0: the plan every other place has
export const realOf = (loc) => (loc?.airport ? PLAN.REAL.findIndex((R) => R.id === loc.airport) + 1 : 0), ownOf = (loc) => PLAN.REAL[realOf(loc) - 1] || null, ownAll = (loc) => { const L = []; for (let k = realOf(loc); k; k = PLAN.REAL[k - 1].next) L.push(PLAN.REAL[k - 1]); return L; }; // (ownAll: all it has)
export function airportGate(loc) {
  if (!loc || loc.id === 'islands' || loc.airport) return null;
  return { x: PLAN.GATE_X, z: PLAN.GATE_Z, h: loc.rwyH, heading: Math.PI / 2 }; // (on the fence's east side)
}

// how far the approach lights and the localizers reach (other sites keep clear: launchpad.js): rows at the runway's end + start + k * step
export const ALS = { start: PLAN.ALS_START, rows: PLAN.ALS_ROWS, step: PLAN.ALS_STEP, half: PLAN.ALS_HALF, wide: PLAN.ALS_WIDE }, LOC_Z = PLAN.LOC_Z; // (LOC_Z: the localizer's array this far past the far end)
