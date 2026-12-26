// The stream workers' compiled module (kern/build.cpp) for what isn't a job (jobsK.js): the baked ground's stages one by one, a plain Ground's heights (groundK.js), the
// bakes' tools. An instance is its caller's, gone when it is. Nothing is told of a ground here by a job, so no chunk is ever asked for (kern/jobGround.h).
import { WASM } from '../vendor/kern/build.js';
import { KMOD, instance } from './kernMod.js';

const ASKS = { env: { piece() {} } }, BIG = 96 << 20; let E = null;
// this thread's, for what keeps nothing in it; null: no compiled code here (past BIG: a new one)
export const build = () => { if (!KMOD.on) return null; if (E && E.memory.buffer.byteLength > BIG) E = null; return (E ||= buildOnce()); };
// one to itself: a ground, or something big done once
export const buildOnce = () => instance('build', WASM, ASKS);
