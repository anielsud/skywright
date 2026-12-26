// What C++ knows of the places, for the page: the table of them (kern/places.h) and the airport's plan (kern/airportPlan.h), read once out of the ground's module
// (vendor/kern/field.js), and the module itself for a place's data (realworld.js).
import { WASM } from '../vendor/kern/field.js';
import { always } from './kernMod.js';
import { CLOCK } from './fieldK.js';

export const placeE = () => { const E = always('field', WASM, CLOCK); if (!E) throw new Error('no WebAssembly here'); return E; };
const TEXT = new TextDecoder();
// the text at p (it ends with a 0), or the n bytes there
export const textAt = (E, p, n = -1) => { const m = new Uint8Array(E.memory.buffer), a = p >>> 0; return TEXT.decode(m.subarray(a, n < 0 ? m.indexOf(0, a) : a + n)); };
const E = placeE();
// { id: its settings }: colours as numbers, flora's heights as a function of the real ones
export const TABLE = JSON.parse(textAt(E, E.pdTable()).replace(/\/\*[^]*?\*\//g, ''), (k, v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v) ? parseInt(v.slice(1), 16) : v));
// LEVEL's and KEEP's rectangles [x0, x1, z0, z1], and the numbers by name (airportGround.js, airportKit.js give them out)
export const PLAN = (() => {
  const d = Array.from(new Float64Array(E.memory.buffer, E.pdPlan() >>> 0, 56)), four = (at) => [0, 4, 8, 12].map((k) => d.slice(at + k, at + k + 4)), P = { LEVEL: four(0), KEEP: four(16) };
  ['INX0', 'INX1', 'INZ', 'CORNER_X', 'CORNER_Z', 'FENCE_OUT', 'KEEP_ROAD', 'KEEP_BUILDING', 'FX0', 'FX1', 'FZ', 'GATE_HALF', 'BOX', 'ROAD_X0', 'ROAD_W', 'GATE_X', 'GATE_Z', 'ALS_START', 'ALS_ROWS', 'ALS_STEP', 'ALS_HALF', 'ALS_WIDE', 'LOC_Z', 'TAXI_X0'].forEach((f, i) => (P[f] = d[32 + i])); return P;
})();
