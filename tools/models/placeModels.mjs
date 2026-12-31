// assets/models/places.bin.gz read as JavaScript has it, for the tests and the references that look at a model themselves: the game reads the same bytes in C++ (kern/placeModels.h).
//   airport, launch: airport.mjs airport() and launchPieces(), marinas: marina.mjs marinas(), their arrays by number ({ $: array })
//   landmarks: { name: landmarks/index.mjs's }
//   parks: { id: { mesh: { material: shape }, coll: array, boosts, arrays: { name: array }, and what drives the park says of it (parks/) } }
import { geometry, loadModels } from '../../src/partModels.js';

const FILE = await loadModels('places');
export const parkIds = () => Object.keys(FILE.H.parks);
// park id's model: { coll(): the triangles you can drive on, meshes(): its shapes by material (or just the one asked for), and the rest as it was written }
export function parkModel(id) {
  const d = FILE.H.parks[id]; if (!d) throw new Error(`no model of the park ${id} in assets/models/places.bin.gz (tools/models/bake.mjs)`);
  const { mesh, coll, arrays, ...rest } = d;
  return { ...structuredClone(rest), ...Object.fromEntries(Object.entries(arrays).map(([k, a]) => [k, FILE.array(a)])), coll: () => FILE.array(coll),
    meshes: (one) => Object.fromEntries(Object.entries(mesh).filter(([k]) => (one ? k === one : k !== 'chute')).map(([k, g]) => { const s = geometry(FILE, g); s.computeBoundingSphere(); s.computeBoundingBox(); return [k, s]; })) };
}
const whole = (v) => (v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(whole) : v.$ !== undefined ? FILE.array(v.$) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, whole(x)])));
const open = (what, one) => whole(one ? FILE.H[what][one] : FILE.H[what]);
export const airportModel = () => open('airport'), launchPieces = () => open('launch'), marinaModel = (kind) => open('marinas', kind), helipadModels = () => open('helipads'), landmarkModels = () => open('landmarks'), fansModel = () => ({ ...FILE.H.fans, levels: FILE.H.fans.levels.map((L) => ({ ...L, ...Object.fromEntries(['index', 'mat', 'pos', 'nor'].map((k) => [k, FILE.array(L[k])])) })) }), furnitureModels = () => Object.fromEntries(Object.entries(open('furniture')).map(([k, g]) => [k, geometry(FILE, g)]));
