// What stands at a place, kept as models: the parks and the airport (assets/models/places.bin.gz, as partModels.js has it; made by tools/models/parks/): each stunt park,
// the canyon jump and each water park in its own frame (stuntKit.js Site). Header:
//   airport, launch: tools/models/airport.mjs airport() and launchPieces(), marinas: tools/models/marina.mjs marinas(), their arrays by number ({ $: array })
//   parks: { id: { mesh: { material: shape }, coll: array, boosts, arrays: { name: array }, and what drives the park says of it (tools/models/parks/) } }
import { geometry, loadModels } from './partModels.js';
import { plantsReady } from './plantModels.js';

// (and what grows there: plantModels.js, a file of its own.)
// Asked for at once, waited for only where a World is about to be made (main.js startFlight): the hangar needs none of it.
let FILE = null, coming = null;
export const placesReady = () => (coming ||= (async () => { const plants = plantsReady(); plants.catch(() => {}); FILE = await loadModels('places'); await plants; })().catch((e) => { coming = null; throw e; })); /* (failed: asked for again next time) */
placesReady().catch((e) => console.warn(e));
export const parkIds = () => Object.keys(FILE?.H.parks || {});
// park id's model: { coll(): the triangles you can drive on, meshes(): its shapes by material (or just the one asked for), and the rest as it was written }
export function parkModel(id) {
  const d = FILE?.H.parks[id]; if (!d) throw new Error(`no model of the park ${id} in assets/models/places.bin.gz (tools/models/bake.mjs)`);
  const { mesh, coll, arrays, ...rest } = d;
  return { ...structuredClone(rest), ...Object.fromEntries(Object.entries(arrays).map(([k, a]) => [k, FILE.array(a)])), coll: () => FILE.array(coll),
    meshes: (one) => Object.fromEntries(Object.entries(mesh).filter(([k]) => (one ? k === one : k !== 'chute')).map(([k, g]) => { const s = geometry(FILE, g); s.computeBoundingSphere(); s.computeBoundingBox(); return [k, s]; })) };
}
const whole = (v) => (v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(whole) : v.$ !== undefined ? FILE.array(v.$) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, whole(x)])));
const open = (what, one) => { if (!FILE) throw new Error('assets/models/places.bin.gz is not here yet (placesReady)'); return whole(one ? FILE.H[what][one] : FILE.H[what]); };
export const airportModel = () => open('airport'), launchPieces = () => open('launch'), marinaModel = (kind) => open('marinas', kind), helipadModels = () => open('helipads'), furnitureModels = () => open('furniture').map((g) => geometry(FILE, g));
