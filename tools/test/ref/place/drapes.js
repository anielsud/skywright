// What lies on a World's ground out of the map (its streams, falls, lakes, river, cables: src/buildingK.js drape), all of it worked out in JavaScript as before kern/placeWaters.h did, for the World held against (suite loadk)
import { Place } from '../../../../src/place.js';
import { cliffSampler } from '../sky/world.js';
import { makeStreams } from '../sky/streams.js';
import { makeWaterfalls } from '../sky/waterfalls.js';
import { lakesJS } from '../lakes.js';
import { Was } from '../far/scenery.js';

const MURK = 3, STEP = 12, MOST = 1500;
export function lakesWas(w, list) {
  if (!list.length) return null; const A = lakesJS(list.map((l) => l[1]), STEP, MOST), n = A.P.length / 2, pos = new Float32Array(n * 3), dep = new Float32Array(n); if (!n) return null;
  list.forEach(([lvl], l) => { for (let k = A.at[l]; k < A.at[l + 1]; k++) { const x = A.P[k * 2], z = A.P[k * 2 + 1]; pos[k * 3] = x; pos[k * 3 + 1] = lvl + 0.05; pos[k * 3 + 2] = z; dep[k] = Math.max(0, lvl - w.heightAt(x, z)) * MURK; } }); return { pos, lists: [dep, null], index: A.index };
}
export function riverWas(w, list) { if (!list?.length) return null; const m = new Was(w, new Place('x')); m.buildRivers(list); const g = m.river.geometry, a = g.attributes, s = g.boundingSphere; return { pos: a.position.array, lists: [a.uv.array, a.normal.array], index: Uint32Array.from(g.index.array), nums: Float64Array.of(...s.center.toArray(), s.radius) }; }
export function cablesWas(w, list) { const g = new Place('x'); new Was(w, g).buildCables(list); const c = g.children[0]; return c ? { pos: c.geometry.attributes.position.array, lists: [] } : null; }
export const drapesOf = (w) => ({ drape(k) {
  const D = w.real, W = Object.assign(Object.create(w), { group: new Place('x'), cliffLift: w.layout?.clv ? cliffSampler(w.layout.cl) : null });
  switch (k) {
    case 'streams': { const s = makeStreams(W); if (!s) return null; const g = s.mesh.geometry, a = g.attributes; return { pos: a.position.array, lists: [a.aSt.array, a.aDir.array], index: Uint32Array.from(g.index.array), first: s.nRiver }; }
    case 'falls': { const f = makeWaterfalls(W); if (!f) return null; const g = f.ribbon.geometry, a = g.attributes; return { pos: a.position.array, lists: [a.aWf.array, f.mist.geometry.attributes.aPuff.array], index: Uint32Array.from(g.index.array), nums: Float64Array.from(f.falls.flatMap((q) => [placeAt(w, q.name), ...q.top, ...q.foot, ...q.dir, q.drop])) }; }
    case 'lakes': return lakesWas(w, D.osm.lakes || []); case 'river': return riverWas(w, D.rivers); default: return cablesWas(w, D.osm.cables || []); } } });
const placeAt = (w, name) => placeLook(w.loc.id).falls.findIndex((f) => f.name === name);
import { placeLook } from '../../../../src/placeLook.js';
