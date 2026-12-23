// The parks kept as models (assets/models/parks.bin.gz, as partModels.js has it; made by tools/models/parks/): each stunt park,
// the canyon jump and each water park in its own frame (stuntKit.js Site). Header:
//   parks: { id: { mesh: { material: shape }, coll: array, boosts, arrays: { name: array }, and what drives the park says of it (tools/models/parks/) } }
import { geometry, openModels } from './partModels.js';

// Asked for at once, waited for only where a World is about to be made (main.js startFlight): the hangar needs none of it.
let FILE = null, coming = null;
export const parksReady = () => (coming ||= (async () => { const r = await fetch(new URL('../assets/models/parks.bin.gz', import.meta.url)); if (!r.ok) throw new Error(`the park models: ${r.status}`); FILE = await openModels(await r.arrayBuffer()); })().catch((e) => { coming = null; throw e; })); /* (failed: asked for again next time) */
parksReady().catch((e) => console.warn(e));
export const parkIds = () => Object.keys(FILE?.H.parks || {});
// park id's model: { coll(): the triangles you can drive on, meshes(): its shapes by material (or just the one asked for), and the rest as it was written }
export function parkModel(id) {
  const d = FILE?.H.parks[id]; if (!d) throw new Error(`no model of the park ${id} in assets/models/parks.bin.gz (tools/models/bake.mjs)`);
  const { mesh, coll, arrays, ...rest } = d;
  return { ...structuredClone(rest), ...Object.fromEntries(Object.entries(arrays).map(([k, a]) => [k, FILE.array(a)])), coll: () => FILE.array(coll),
    meshes: (one) => Object.fromEntries(Object.entries(mesh).filter(([k]) => (one ? k === one : k !== 'chute')).map(([k, g]) => { const s = geometry(FILE, g); s.computeBoundingSphere(); s.computeBoundingBox(); return [k, s]; })) };
}
