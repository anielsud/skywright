// The plants kept as models (assets/models/plants.bin.gz; made by tools/models/plants.mjs): each real place's trees, bushes, logs and stones, and the grass round the camera. Fetched here, as partModels.js
// fetches; opened, picked from and handed to the renderer by C++ (kern/placeTrees.h PlantFile, which says how the file is laid out).
import { loadModels } from './partModels.js';
import { noWorld } from './worldK.js';
import { textAt } from './placeK.js';

let coming = null;
const open = (b) => { const { E } = noWorld(), z = new Uint8Array(b), p = E.fileRoom(z.length) >>> 0; new Uint8Array(E.memory.buffer, p, z.length).set(z); if (!E.vgOpen(p, z.length)) throw new Error(textAt(E, E.vgWhy())); };
export const plantsReady = () => (coming ||= loadModels('plants', undefined, open).catch((e) => { coming = null; throw e; })); /* (failed: asked for again next time) */
plantsReady().catch((e) => console.warn(e));
