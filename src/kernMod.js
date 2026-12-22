// A compiled module (kern/*.cpp, built by kern/build.sh into vendor/kern/*.js: its bytes in a script) started here: at once,
// no fetch. Compiled once a thread, an instance (its own memory) each call. null without WebAssembly or its SIMD: the callers
// run their JavaScript instead. KMOD.on = false: the same (tests).
export const KMOD = { on: true };
const MODS = new Map();
export function instance(name, WASM) {
  if (!KMOD.on) return null;
  let M = MODS.get(name);
  if (M === undefined) { M = null; try { const s = atob(WASM), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); M = new WebAssembly.Module(b); } catch (e) { console.warn(`[kern] ${name}: its JavaScript instead:`, e?.message || e); } MODS.set(name, M); }
  return M && new WebAssembly.Instance(M).exports;
}
// typed arrays into a module's heap (halloc) or its job arena (aalloc); views of its memory, made after the last call that can grow it
export const putIn = (E, A, alloc = E.halloc) => { const p = alloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
export const outOf = (E, T, p, n) => new T(E.memory.buffer, p >>> 0, n).slice();
