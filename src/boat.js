// A boat's hull, measured: vertical rays through each hull part's meshes when it's baked (tools/models/measure.mjs columnsOf) give columns of solid hull. What
// floats and planes on them is compiled code: kern/made.h, kern/flight.h (boatForces). Here for what is fitted to a hull (boatTrailer.js).
import { measuresOf } from './partModels.js';

// Columns of a hull part in its own frame, measured when it's baked (tools/models/measure.mjs columnsOf): [{ x, z, y0, y1 (one solid interval), dx, dz, n (which way the bottom faces: the lowest interval only) }]
const colCache = new Map();
export function hullColumns(id) { let L = colCache.get(id); if (!L) colCache.set(id, (L = (measuresOf(id).columns || []).map(([x, z, y0, y1, dx, dz, ...n]) => ({ x, z, y0, y1, dx, dz, n: n.length ? n : null })))); return L; }
