// What stands at a place, kept as models: the parks, the airport, the launch complex, the marinas, the helipads, the street furniture (assets/models/places.bin.gz, made by tools/models/bake.mjs). Read in C++
// (kern/placeModels.h), where its bytes lie in the game's memory; here it is only fetched. One that fails, or isn't what the game reads, is asked for again straight from the network (partModels.js loadModels).
import { loadModels } from './partModels.js';
import { plantsReady } from './plantModels.js';
import { noWorld } from './worldK.js';
import { textAt } from './placeK.js';
import { lent } from './lentK.js';

let ask; const asked = new Promise((r) => { ask = r; });
async function opened(b) {
  await Promise.race([lent, asked]); /* (the game's module has the render core's memory to live in; or it's wanted now: there is no core) */
  const { E } = noWorld(), u = new Uint8Array(b), p = E.fileRoom(u.length) >>> 0; if (!p) throw new Error('no memory left for it'); new Uint8Array(E.memory.buffer, p, u.length).set(u);
  const why = E.pmOpen(p, u.length) >>> 0; if (why) throw new Error(textAt(E, why)); return true;
}
// (and what grows there: plantModels.js, a file of its own.)
// Asked for at once, waited for only where a World is about to be made (main.js startFlight): the hangar needs none of it.
let coming = null;
const fetched = () => (coming ||= (async () => { const plants = plantsReady(); plants.catch(() => {}); await loadModels('places', undefined, opened); await plants; })().catch((e) => { coming = null; throw e; })); /* (failed: asked for again next time) */
export const placesReady = () => { ask(); return fetched(); };
fetched().catch((e) => console.warn(e));
