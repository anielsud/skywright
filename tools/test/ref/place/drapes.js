// What lies on a World's ground out of the map (its streams, falls, lakes, river, cables: src/buildingK.js laid), all of it worked out in JavaScript as before kern/placeWaters.h did, for the World held against (suite loadk)
import { Place } from '../../../../src/place.js';
import { cliffSampler } from '../sky/world.js';
import { makeStreams } from '../sky/streams.js';
import { makeWaterfalls } from '../sky/waterfalls.js';
import { lakesJS } from '../lakes.js';
import { Was } from '../far/scenery.js';

const MURK = 3, STEP = 12, MOST = 1500;
export function lakesWas(w, list) {
  if (!list.length) return null; const A = lakesJS(list.map((l) => l[1]), STEP, MOST), n = A.P.length / 2, pos = new Float32Array(n * 3), dep = new Float32Array(n); if (!n) return null;
  list.forEach(([lvl], l) => { for (let k = A.at[l]; k < A.at[l + 1]; k++) { const x = A.P[k * 2], z = A.P[k * 2 + 1]; pos[k * 3] = x; pos[k * 3 + 1] = lvl + 0.05; pos[k * 3 + 2] = z; dep[k] = Math.max(0, lvl - w.heightAt(x, z)) * MURK; } }); return { pos, dep, index: A.index, pond: !!w.loc.city };
}
export function riverWas(w, list) { if (!list?.length) return null; const m = new Was(w, new Place('x')); m.buildRivers(list); const g = m.river.geometry, a = g.attributes; g.computeBoundingBox(); return { pos: a.position.array, uv: a.uv.array, nor: a.normal.array, index: Uint32Array.from(g.index.array), box: Float32Array.of(...g.boundingBox.min, ...g.boundingBox.max) }; }
export function cablesWas(w, list) { const g = new Place('x'); new Was(w, g).buildCables(list); const c = g.children[0]; return c ? c.geometry.attributes.position.array : null; }
// as BuildingK.laid has them, p each: the arrays themselves
export const drapesOf = (w) => ({ get laid() {
  const D = w.real, W = Object.assign(Object.create(w), { group: new Place('x'), cliffLift: w.layout?.clv ? cliffSampler(w.layout.cl) : null }), o = { streams: null, falls: null }, is = (p) => p && { p };
  { const s = makeStreams(W); if (s) { const g = s.mesh.geometry, a = g.attributes, index = Uint32Array.from(g.index.array); o.streams = { p: { pos: a.position.array, st: a.aSt.array, more: a.aDir.array, index, nRiver: s.nRiver, nAll: index.length }, nRiver: s.nRiver, nAll: index.length }; } }
  { const f = makeWaterfalls(W); if (f) { const g = f.ribbon.geometry, a = g.attributes, index = Uint32Array.from(g.index.array); o.falls = { p: { pos: a.position.array, st: a.aWf.array, more: f.mist.geometry.attributes.aPuff.array, index }, at: Float64Array.from(f.falls.flatMap((q) => [placeAt(w, q.name), ...q.top, ...q.foot, ...q.dir, q.drop])) }; } else if (placeLook(w.loc.id).falls?.length) o.falls = { p: { pos: [], st: [], more: [], index: [] }, at: new Float64Array(0) }; }
  const c = cablesWas(w, D.osm.cables || []); return { ...o, lakes: is(lakesWas(w, D.osm.lakes || [])), river: is(riverWas(w, D.rivers)), cables: c && { p: c, n: c.length / 3 } }; } });
const placeAt = (w, name) => placeLook(w.loc.id).falls.findIndex((f) => f.name === name);
import { placeLook } from '../../../../src/placeLook.js';
