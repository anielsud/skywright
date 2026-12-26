// The hangar's and the wind tunnel's shapes (assets/models/rooms.bin.gz, tools/models/rooms.mjs), fetched with the page and handed to the C++ that draws them (kern/rooms.h).
import { gunzip } from './gunzip.js';
import { loadModels } from './partModels.js';
import { putIn } from './kernMod.js';

let bytes = null, why = null, there = false;
try { bytes = await loadModels('rooms', undefined, (z) => gunzip(new Uint8Array(z))); } catch (e) { why = e; console.error('the hangar and the wind tunnel are unavailable', e); }
// in the module E, before a room is made there: an error if they never came
export function rooms(E) {
  if (there) return E; if (!bytes) throw why; E.areset(); if (!E.roomsNew(putIn(E, bytes, E.aalloc), bytes.length)) throw new Error('assets/models/rooms.bin.gz: not a file of rooms'); E.atrim(); bytes = null; there = true; return E;
}
// what darkens the hangar's floor ([x, z, w, d, turn, how dark] each), and where its lamps hang ([x, z])
export function hangarSays(E) {
  try { rooms(E); } catch { return { feet: [], lamps: [] }; }
  E.areset(); const [n, a, m, b] = new Int32Array(E.memory.buffer, E.roomsSay() >>> 0, 4), list = (at, k, w) => Array.from({ length: k }, (_, i) => [...new Float64Array(E.memory.buffer, (at >>> 0) + i * w * 8, w)]); return { feet: list(a, n, 6), lamps: list(b, m, 2) };
}
