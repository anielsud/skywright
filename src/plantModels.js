// The plants kept as models (assets/models/plants.bin.gz; made by tools/models/plants.mjs): each real place's trees, bushes, logs and stones, and the grass round the camera. Fetched here, as partModels.js
// fetches; opened, picked from and handed to the renderer by C++ (kern/placeTrees.h PlantFile, which says how the file is laid out).
import { loadModels } from './partModels.js';
import { noWorld } from './worldK.js';
import { textAt } from './placeK.js';

// (the file is asked for at once, but put into the game's memory only once somebody waits for it: before the render core lends that there is none, lentK.js)
let coming = null, may; const wanted = new Promise((f) => { may = f; });
const open = async (b) => { await wanted; const { E } = noWorld(), z = new Uint8Array(b), p = E.fileRoom(z.length) >>> 0; new Uint8Array(E.memory.buffer, p, z.length).set(z); if (!E.vgOpen(p, z.length)) throw new Error(textAt(E, E.vgWhy())); };
const fetched = () => (coming ||= loadModels('plants', undefined, open).catch((e) => { coming = null; throw e; })); /* (failed: asked for again next time) */
export const plantsReady = () => { may(); return fetched(); };
fetched().catch((e) => console.warn(e));
