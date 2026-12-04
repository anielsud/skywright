// The city worker (realCity.js CityScenery.cw): cityWork.js's handler on a thread of its own.
import { cityWorker } from './cityWork.js';

const handle = cityWorker();
self.onmessage = (e) => { const r = handle(e.data); if (r) self.postMessage(r[0], r[1]); };
