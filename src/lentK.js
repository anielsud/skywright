// The game's module (kern/game.cpp) as a guest in the render core's memory: what it makes to be drawn, the core reads where it lies, with no
// copy through JavaScript. The core's module lends its memory once it has loaded (gfx/gfx.js lend); before that, and where there's no
// core (Node), a guest gets a memory of its own, and what is drawn of it is copied as anything else's (gfx.js records, bytes).
// A guest is put wherever the host has room: its fixed data, its stack, then its heap a piece at a time (kern/mem.h hMore). All of it goes
// back to the host once nothing holds the guest's exports any more: never while something might still call them.
import { KMOD, compiled } from './kernMod.js';

const STACK = 65536; let host = null, came; export const lent = new Promise((r) => { came = r; }); // (lent: once there's a host)
// h: { memory, malloc(n) -> address or 0, free(p) }; null: gone (a dead core)
export const lend = (h) => { host = h; if (h) came(); };
export const lentBuffer = () => host?.memory.buffer ?? null;
const own = () => { const memory = new WebAssembly.Memory({ initial: 1 }); let at = 16; /* (address 0: nowhere) */ return { memory, malloc(n) { const p = at; at += (n + 15) & ~15; const k = at - memory.buffer.byteLength; if (k > 0) memory.grow((k + 65535) >> 16); return p; }, free() {} }; };
const left = typeof FinalizationRegistry === 'undefined' ? null : new FinalizationRegistry(({ h, P }) => { if (h === host) for (const p of P) h.free(p); }), GIVEN = new WeakMap(); // (E -> what it was given)
// a guest that's finished with, its memory given back at once (else it is once nothing holds it). What still calls it after gets 0: a layer or a
// part of the World let go of later frees what is gone already
export function finish(E) { const g = GIVEN.get(E); if (!g) return; GIVEN.delete(E); left?.unregister(g); for (const k in E) if (typeof E[k] === 'function') E[k] = () => (globalThis.__late?.(k), 0); if (g.h === host) for (const p of g.P) g.h.free(p); }
const NEED = new WeakMap(); // a module's fixed data: its bytes, how many functions its table holds (its first section, dylink.0)
function needs(M) {
  let r = NEED.get(M); if (r) return r; const b = new Uint8Array(WebAssembly.Module.customSections(M, 'dylink.0')[0]); let i = 0; const leb = () => { let v = 0, s = 0, c; do { c = b[i++]; v |= (c & 127) << s; s += 7; } while (c & 128); return v >>> 0; };
  while (i < b.length) { const kind = b[i++], n = leb(), end = i + n; if (kind === 1) { const size = leb(); leb(); r = { size, table: leb() }; } i = end; } NEED.set(M, r); return r;
}
export function guest(name, WASM, env) {
  const M = compiled(name, WASM); if (!KMOD.on || !M) return null; const h = host || own(), P = [], { size, table } = needs(M), num = (v, mutable = false) => new WebAssembly.Global({ value: 'i32', mutable }, v);
  const more = (n) => { const p = h.malloc((n >>> 0) + 16) >>> 0; if (!p) return 0; P.push(p); const a = (p + 15) & ~15; new Uint8Array(h.memory.buffer, a, n >>> 0).fill(0); return a >>> 0; }, base = more(size + STACK + 32), stack = (base + size + 31) & ~15;
  const X = new WebAssembly.Instance(M, { env: { ...env, more, memory: h.memory, __indirect_function_table: new WebAssembly.Table({ element: 'anyfunc', initial: table }), __memory_base: num(base), __table_base: num(0), __stack_pointer: num(stack + STACK, true) } }).exports;
  X.__wasm_apply_data_relocs?.(); const E = { ...X, memory: h.memory }; const g = { h, P }; GIVEN.set(E, g); left?.register(E, { h, P }, g); return E;
}
