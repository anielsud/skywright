// The road traffic's and the airport ground vehicles' models (built by tools/traffic/build.mjs from CC BY models: credits in main.js and README): assets/traffic/vehicles.glb, every vehicle at three
// levels of detail, its wheels and measures, and far.bin.gz, the same bodies once more, thinner still, for the new roads' far cars (tools/traffic/far.mjs); and rigs.bin.gz, the helicopter and the plane in the circuit (tools/traffic/rigs.mjs, kern/rigs.h); and stands.bin.gz, the parked planes and moored boats (tools/traffic/stands.mjs, kern/standing.h). Fetched here, once a session, and handed
// over as they are: what is in them is read, and drawn, in C++ (kern/motors.h, roam.h), as are their two pictures (kern/stage.h PICT).
import { gunzipNow } from './gunzip.js';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';

const DIR = new URL('../assets/traffic/', import.meta.url).href;
let loading = null, loaded; // (loaded: the models once they're in, null if they failed: what trafficModelsNow returns)
export function trafficModels() {
  if (loading) return loading;
  if (typeof createImageBitmap === 'undefined' || typeof fetch === 'undefined') return (loading = Promise.resolve((loaded = null))); // (Node tests: no files)
  const get = async (f) => { const r = await fetch(DIR + f); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
  loading = Promise.all([get('vehicles.glb'), get('far.bin.gz'), get('rigs.bin.gz'), get('stands.bin.gz')]).then(([a, z, r, s]) => {
    const { E } = noWorld(), far = gunzipNow(z), rigs = gunzipNow(r), stands = gunzipNow(s); E.areset(); if (!E.standsNew(putIn(E, stands, E.aalloc), stands.length)) throw new Error('assets/traffic/stands.bin.gz: not a file of them'); E.areset(); if (!E.rigsNew(putIn(E, rigs, E.aalloc), rigs.length)) throw new Error('assets/traffic/rigs.bin.gz: not a file of them'); E.areset(); const p = E.motorsNew(putIn(E, a, E.aalloc), a.length, putIn(E, far, E.aalloc), far.length) >>> 0; E.atrim(); if (!p) throw new Error('assets/traffic: not files of vehicles'); return { p };
  }).catch((e) => { console.warn('[traffic] models did not load', e); return null; }).then((M) => { loaded = M; if (!M) loading = null; /* (asked for again by the next flight: there may be a network then) */ return M; });
  return loading;
}
// the models if they have arrived (null: they failed), else undefined. main.js starts loading them with the place's data, so a World built after that gets its cars at once, and their shader compiles
// in the loading screen's warm-up rather than mid-flight when they turn up later (a slow device: the tablet, a CI runner)
export const trafficModelsNow = () => loaded;
