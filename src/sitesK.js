// The small sites built into a place are made in C++ (kern/placeBuilt.h, sitesBuild.h, airport.h) and drawn there; from the page only the parked planes' far stand-ins, vehicles being the page's.
import { putIn } from './kernMod.js';

// given to the airport { E, p }: L [{ at, yaw, far: the faces, farLod.js standIn }]
export function parkedFar({ E, p }, L) { const d = putIn(E, Float64Array.from(L.flatMap(({ at, yaw, far }) => [at.x, at.y, at.z, yaw, far.length, ...far.flatMap(([f, col]) => [col, f.length, ...f.flat()])]))); E.apParked(p, L.length, d); E.hfree(d); }
