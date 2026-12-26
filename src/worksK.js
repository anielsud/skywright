// The vehicle works (kern/works.cpp) started: one module, one memory, for all that makes a vehicle of its parts. What it makes stays there: an attribute
// that is Lying is where it was made, and its array a view of it, so that a step given what an earlier one made passes on its address and copies nothing.
//  - put(E, A): where the numbers A are in there; copied into the job's room only when they aren't there yet. A: an array, or an attribute, its array looked
//    up then: what's handed on to the works is the attribute, for a view of its memory is no use once that has grown
//  - lying(E, T, p, n, z, norm): what a job left at p, kept: an attribute of n numbers, z a vertex
//  - a shape's room is given back when the last geometry with it is disposed of, or else when nothing holds it any more
import * as THREE from 'three';
import { WASM } from '../vendor/kern/works.js';
import { KMOD } from './kernMod.js';
import { guest, finish } from './lentK.js';
import { IDS } from './penIds.js';

// it is in the memory of the game's own module, where there is one (worldK.js), and that one's vehicles ask things of the works they were made in by its number, `nth` (kern/vessel.h ask)
let home = () => null, made = 0; const ALL = new Map(); export const homeIs = (f) => { home = f; }, doIn = (k, ...a) => { const E = ALL.get(k); E.areset(); return E.vesselDo(...a); };
const BIG = 24 << 20, SPARE = 4 << 20; let E0 = null, last = null, look = 0, starts = 0; // (last: the one put by last)
function start() {
  for (const E of ALL.values()) if (E !== last && idle(E)) { ALL.delete(E.nth); finish(E); } /* (those put by before the last one was: no job is still in them. Else many vehicles made in one go, with no pause for the timers below, held 100 MB each to the end) */
  const on = KMOD.on; KMOD.on = true; let E; try { E = guest('works', WASM, { ids: IDS.take }, home()); } finally { KMOD.on = on; } if (!E) throw new Error('no WebAssembly'); HELD.set(E, 0); E.nth = ++made; ALL.set(E.nth, E);
  E.turn = 0; for (const k of ['areset', 'atrim', 'paintJob', 'penBegin', 'penPark', 'penDrop']) { const f = E[k]; E[k] = (...a) => { E.turn++; return f(...a); }; }
  if (works.shaken) E.paintsMixed((++starts * 0x9e3779b1) | 1);
  if (works.shaken) for (const k in E) if (typeof E[k] === 'function') { const f = E[k]; E[k] = (...a) => { const r = f(...a); E.memory.grow(0); return r; }; } return E; // (turn: whose job the room is in now: simplifyK.js keeps its own between calls)
}
// (works.shaken: every call, this one too, ends every view of its memory, as growing does, so that code that holds on to one fails each time and not once in a while: tools/test/node/run.mjs;
// and paints get their numbers in a scrambled order, another in each module started, so that code that reads an order into them does too: kern/build/paint.h paintNew)
// what lies in one, or is built in it, holds it; one no longer at work goes back to the host as the last of that does. (Not left to the browser: it
// collects by how much JavaScript there is, and sees nothing of the 100 MB behind a module's few objects.) In a task of its own, for a job may
// be in the middle of its work there
const HELD = new WeakMap(), idle = (E) => E !== E0 && HELD.get(E) === 0, leave = (E) => { if (idle(E)) setTimeout(() => { if (!idle(E) || !ALL.delete(E.nth)) return; finish(E); }, 500).unref?.(); }; // (a works and how many hold it; no other module is in here)
export const holdWorks = (E) => { if (HELD.has(E)) HELD.set(E, HELD.get(E) + 1); };
export const dropWorks = (E) => { if (HELD.has(E)) { HELD.set(E, HELD.get(E) - 1); leave(E); } };
function retire() { const E = (last = E0); E0 = null; leave(E); }
// the one at work; a new one once it holds a lot (what lies in the old keeps it: it goes with the last of that), or has gone quiet
export function works() {
  if (E0 && E0.given() > BIG) retire();
  if (!look) { look = setTimeout(() => { look = 0; if (E0 && E0.given() > SPARE) retire(); }, 2000); look.unref?.(); }
  E0 ||= start(); if (works.shaken) E0.memory.grow(0); return E0;
}
// (what has its JavaScript too: null when that's to run)
export const worksIf = () => (KMOD.on ? works() : null);

export const view = (A) => (A && !ArrayBuffer.isView(A) ? A.array : A);
export const put = (E, A) => { A = view(A); if (A?.buffer.detached) throw new Error('works: a view from before its memory grew'); if (!A?.length) return 0; if (A.buffer === E.memory.buffer) return A.byteOffset; const p = E.aalloc(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
export const nums = (E, A) => put(E, A && Float64Array.from(A));

const left = new FinalizationRegistry(({ E, p }) => { E.hfree(p); dropWorks(E); });
export class Lying extends THREE.BufferAttribute {
  constructor(E, T, p, n, z, norm = false) { super(new T(E.memory.buffer, p, n), z, norm); this.at = { E, T, p, n }; this.uses = 0; holdWorks(E); left.register(this, { E, p }, this.at); }
  get array() { const a = this.at; if (this.gone) throw new Error('works: a shape used after it was let go'); if (a && this.v.buffer !== a.E.memory.buffer) this.v = new a.T(a.E.memory.buffer, a.p, a.n); return this.v; } // (its memory grew: the same numbers, a new view)
  set array(A) { if (this.at) this.free(); this.gone = false; this.v = A; }
  free() { const a = this.at; if (!a) return; this.at = null; this.v = new a.T(0); this.count = 0; this.gone = true; left.unregister(a); a.E.hfree(a.p); dropWorks(a.E); }
  clone() { const a = this.at; return a ? lying(a.E, a.T, a.p, a.n, this.itemSize, this.normalized) : new THREE.BufferAttribute(this.array.slice(), this.itemSize, this.normalized); } // (its own, there too)
}
Lying.prototype.constructor = THREE.BufferAttribute; // (three's way to make another like it, new a.constructor(array, itemSize): a plain one)
export function lying(E, T, p, n, z = 1, norm = false) { return new Lying(E, T, E.stay(p, n * T.BYTES_PER_ELEMENT) >>> 0, n, z, norm); }
// an index of n corners (whole numbers of 32 bits at p) into nv points: 16 bits each where they fit
export const lyingIndex = (E, p, n, nv) => (nv > 65535 ? lying(E, Uint32Array, p, n) : new Lying(E, Uint16Array, E.narrow(p, n) >>> 0, n, 1));
// numbers that are something else's in there (a vehicle's: of holds it, and it them): never given back from here
export class Lent extends THREE.BufferAttribute {
  constructor(E, T, p, n, z, norm = false, of = null) { super(new T(E.memory.buffer, p, n), z, norm); this.on = { E, T, p, n }; this.of = of; }
  get array() { const a = this.on; if (a && this.v.buffer !== a.E.memory.buffer) this.v = new a.T(a.E.memory.buffer, a.p, a.n); return this.v; }
  set array(A) { this.v = A; }
  clone() { return new THREE.BufferAttribute(this.array.slice(), this.itemSize, this.normalized); }
}
Lent.prototype.constructor = THREE.BufferAttribute;
// room for n numbers, to be filled at once
export const room = (E, T, n, z = 1, norm = false) => new Lying(E, T, E.halloc(n * T.BYTES_PER_ELEMENT) >>> 0, n, z, norm);

const G = THREE.BufferGeometry.prototype, was = { set: G.setAttribute, index: G.setIndex, dispose: G.dispose };
const more = (a) => { if (a instanceof Lying) a.uses++; }, less = (a) => { if (a instanceof Lying) a.uses--; };
G.setAttribute = function (k, a) { const b = this.attributes[k]; if (b !== a) { more(a); less(b); } return was.set.call(this, k, a); };
G.setIndex = function (a) { const b = this.index; was.index.call(this, a); if (b !== this.index) { more(this.index); less(b); } return this; };
G.dispose = function () { was.dispose.call(this); if (this.letGo) return; this.letGo = true; /* (two meshes with one geometry each dispose of it) */ for (const a of [this.index, ...Object.values(this.attributes)]) if (a instanceof Lying && a.at && --a.uses <= 0) a.free(); };

// a BufferAttribute's record for the compiled code (kern/vehicle.cpp Attr): [where, numbers a vertex, kind, normalized] (an interleaved or odd one: copied out as floats)
export const KIND = new Map([[Float32Array, 0], [Uint8Array, 1], [Uint8ClampedArray, 1], [Int8Array, 2], [Uint16Array, 3], [Int16Array, 4]]);
export function attr(E, a) {
  if (!a) return [0, 0, 0, 0]; const t = a.isInterleavedBufferAttribute ? undefined : KIND.get(a.array.constructor);
  if (t !== undefined) return [put(E, a), a.itemSize, t, a.normalized ? 1 : 0];
  const w = a.itemSize, F = new Float32Array(a.count * w); for (let i = 0; i < a.count; i++) for (let c = 0; c < w; c++) F[i * w + c] = a.getComponent(i, c); return [put(E, F), w, 0, 0];
}
// attributes side by side as floats, `size` numbers a vertex: where; and back out of there, each an attribute of its own (names: [name, numbers] each)
export function weave(E, A, nv, size) { if (!size) return 0; const r = put(E, Int32Array.from(A.flatMap((a) => attr(E, a)))); return E.weave(r, A.length, nv, size) >>> 0; }
export function unweave(E, g, names, p, nv) { const size = names.reduce((s, q) => s + q[1], 0); let at = 0; for (const [k, z] of names) { g.setAttribute(k, new Lying(E, Float32Array, E.unweave(p, nv, size, at, z) >>> 0, nv * z, z)); at += z; } return g; }
// a mesh a job left: its points, normals, corners
export function shape(E, P, N, ix, nv, ni) { const g = new THREE.BufferGeometry(); g.setAttribute('position', lying(E, Float32Array, P, nv * 3, 3)); if (N) g.setAttribute('normal', lying(E, Float32Array, N, nv * 3, 3)); if (ix) g.setIndex(lyingIndex(E, ix, ni, nv)); return g; }
