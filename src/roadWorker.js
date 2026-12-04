// The road worker (roads.js buildRoadMeshes: rw): roadWork.js's handler on a thread of its own.
import { roadWorker } from './roadWork.js';

const handle = roadWorker();
self.onmessage = (e) => { const r = handle(e.data); if (r) self.postMessage(r[0], r[1]); };
