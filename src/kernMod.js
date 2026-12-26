// A compiled module (kern/*.cpp, built by kern/build.sh into vendor/kern/*.js: its bytes in a script) started here: at once,
// no fetch. Compiled once a thread, an instance (its own memory) each call
// (imports: what the module calls of the page's, none but netK.js's). null without WebAssembly or its SIMD: the callers
// run their JavaScript instead. KMOD.on = false: the same (tests).
export const KMOD = { on: true };
const MODS = new Map();
// its module, compiled; null: none here
export function compiled(name, WASM) {
  let M = MODS.get(name);
  if (M === undefined) { M = null; try { const s = atob(WASM), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); M = new WebAssembly.Module(b); } catch (e) { console.warn(`[kern] ${name}: its JavaScript instead:`, e?.message || e); } MODS.set(name, M); }
  return M;
}
// (left out: the workers' module alone, told of no ground, which never asks for a piece of it, kern/jobGround.h)
const ALONE = { env: { piece() {} } };
export function instance(name, WASM, imports = ALONE) { const M = KMOD.on ? compiled(name, WASM) : null; return M && new WebAssembly.Instance(M, imports).exports; }
// one with no JavaScript to fall back on: KMOD.on doesn't turn it off
export function always(name, WASM, imports) { const on = KMOD.on; KMOD.on = true; try { return instance(name, WASM, imports); } finally { KMOD.on = on; } }
// a module that works in bursts (a vehicle built, a figure dressed) and keeps nothing between calls: () -> its instance, made by make when there's
// none. Wasm memory never shrinks, so one found grown past keep bytes, `after` ms from its first use, is let go: the next call makes another, small
export function burst(make, keep = 4 << 20, after = 2000) {
  let E = null, t = 0; const look = () => { t = 0; if (E && E.memory.buffer.byteLength > keep) E = null; };
  return () => { if (!t) { t = setTimeout(look, after); t.unref?.(); } return (E ||= make()); };
}
// typed arrays into a module's heap (halloc) or its job arena (aalloc); views of its memory, made after the last call that can grow it
// (one that lies in that memory already is seen afresh: making room may have grown it, which drops every view)
export const putIn = (E, A, alloc = E.halloc) => { const { buffer, byteOffset, length } = A, here = buffer === E.memory.buffer, p = alloc(A.byteLength) >>> 0, b = E.memory.buffer; new A.constructor(b, p, length).set(here && b !== buffer ? new A.constructor(b, byteOffset, length) : A); return p; };
// a small table of a module's (doubles), copied into A (made when it isn't there): what goes through it may make the memory grow, which drops every
// view of it. The records it tells of are large and stay where they are: a view of those is made as each is sent
export const tableOf = (A, E, at, n) => { if (A?.length !== n) A = new Float64Array(n); A.set(new Float64Array(E.memory.buffer, at >>> 0, n)); return A; };
export const outOf = (E, T, p, n) => new T(E.memory.buffer, p >>> 0, n).slice();
// where n bytes at p of one module's memory lie for another: there, where they share it (the page's, in the renderer's: lentK.js); put in its job arena where they don't (Node)
export const across = (E, from, p, n) => (!p || !n ? 0 : E.memory === from.memory ? p : putIn(E, new Uint8Array(from.memory.buffer, p, n), E.aalloc));
// what a module says is one block of bytes (kern/roads.h PK), copied out of it, each array once
export function blockOut(E, at) {
  const mem = new Uint8Array(E.memory.buffer), [bytes, n] = new Int32Array(E.memory.buffer, (at >>>= 0), 2), L = new Uint32Array(E.memory.buffer, at + 8, n * 3), o = new Uint8Array(bytes); for (let k = 0; k < n * 3; k += 3) o.set(mem.subarray(L[k], L[k] + L[k + 1]), L[k + 2]); return o.buffer;
}
