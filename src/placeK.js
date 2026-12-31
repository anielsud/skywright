// What C++ knows of the places, for the page: the tables of them (kern/places.h, looks.h) and the airport's plan (kern/airportPlan.h), read once out of a small module with just those
// (kern/places.cpp: read as the page starts, before the game's has a memory to be in).
import { WASM } from '../vendor/kern/places.js';
import { always } from './kernMod.js';

const TEXT = new TextDecoder();
// the text at p (it ends with a 0), or the n bytes there
export const textAt = (E, p, n = -1) => { const m = new Uint8Array(E.memory.buffer), a = p >>> 0; return TEXT.decode(m.subarray(a, n < 0 ? m.indexOf(0, a) : a + n)); };
const E = always('places', WASM, { env: { clock: () => 0 } }); if (!E) throw new Error('no WebAssembly here');
const table = (k) => JSON.parse(textAt(E, E.pdTable(k)).replace(/\/\*[^]*?\*\//g, ''), (_, v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v) ? parseInt(v.slice(1), 16) : v));
// { id: its settings }: colours as numbers, flora's heights as a function of the real ones; the places' looks; what stands where at each; the kinds of weather
export const TABLE = table(0), LOOKS = table(1), SITES = table(2), WEATHERS = table(3);
// LEVEL's and KEEP's rectangles [x0, x1, z0, z1], and the numbers by name (airportGround.js, airportKit.js give them out)
export const PLAN = (() => {
  const d = Array.from(new Float64Array(E.memory.buffer, E.pdPlan() >>> 0, 56)), four = (at) => [0, 4, 8, 12].map((k) => d.slice(at + k, at + k + 4)), P = { LEVEL: four(0), KEEP: four(16) };
  P.REAL = []; for (let k = 0, p; (p = E.pdOwn(k)); k++) { const [y, x0, z0, x1, z1, next, n, ...r] = new Float64Array(E.memory.buffer, E.pdOwnIs(k) >>> 0, 27); P.REAL.push({ id: textAt(E, p), y, box: [x0, z0, x1, z1], next, runs: Array.from({ length: n }, (_, q) => r.slice(q * 5, q * 5 + 5)).map(([x, z, len, width, turn]) => ({ x, z, len, width, turn })) }); } /* (a place's own airport: its `airport`; next: which is its other one, from 1) */
  ['INX0', 'INX1', 'INZ', 'CORNER_X', 'CORNER_Z', 'FENCE_OUT', 'KEEP_ROAD', 'KEEP_BUILDING', 'FX0', 'FX1', 'FZ', 'GATE_HALF', 'BOX', 'ROAD_X0', 'ROAD_W', 'GATE_X', 'GATE_Z', 'ALS_START', 'ALS_ROWS', 'ALS_STEP', 'ALS_HALF', 'ALS_WIDE', 'LOC_Z', 'TAXI_X0'].forEach((f, i) => (P[f] = d[32 + i])); return P;
})();
