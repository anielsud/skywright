// The cabin light's bake (kern/cabin.cpp; cabinLight.js says what it is): its module, and the rays it sends out. shop.js light() asks it, beside the vehicle's own memory.
import { WASM } from '../vendor/kern/cabin.js';
import { KMOD } from './kernMod.js';
import { guest } from './lentK.js';

// the module, a new one each time (25-40 MB of voxels: given back at once, finish()); beside: in the same memory as that one
export function cabinE(beside = null) { const on = KMOD.on; KMOD.on = true; try { return guest('cabin', WASM, {}, beside); } finally { KMOD.on = on; } }
// the rays' directions: a Fibonacci sphere, even, the same for every point (no noise between neighbours)
export const K = 48, DIRS = new Float32Array(K * 3);
for (let i = 0; i < K; i++) { const y = 1 - (2 * (i + 0.5)) / K, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653; DIRS[i * 3] = Math.cos(a) * r; DIRS[i * 3 + 1] = y; DIRS[i * 3 + 2] = Math.sin(a) * r; }
