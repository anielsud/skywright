// The game's module (kern/game.cpp) as a guest in the render core's memory: what it makes to be drawn, the core reads where it lies, with no
// copy through JavaScript. The core's module lends its memory once it has loaded (gfx/gfx.js lend); before that, and where there's no
// core (Node), a guest gets a memory of its own, and what is drawn of it is copied as anything else's (gfx.js records, bytes).
// A guest is put wherever the host has room: its fixed data, its stack, then its heap a piece at a time (kern/mem.h hMore). All of it goes
// back to the host once nothing holds the guest's exports any more: never while something might still call them.
import { KMOD, compiled } from './kernMod.js';

const STACK = 65536; let host = null, came; export const lent = new Promise((r) => { came = r; }); // (lent: once there's a host)
// h: { memory, malloc(n) -> address or 0, free(p) }; null: gone (a dead core)
export const lend = (h) => { host = h; if (!h) return; came(); if (EARLY.length) console.error(`compiled modules begun before there was a memory to share: ${EARLY.join(', ')}`); };
const EARLY = []; // (those given a memory of their own on a page with a core still to come: what one of them keeps is nowhere in the rest's)
export const lentBuffer = () => host?.memory.buffer ?? null;
// (one of its own: what a finished guest gives back goes to the next, whole or in part, put together again with what is free beside it)
const own = () => {
  const memory = new WebAssembly.Memory({ initial: 1 }), size = new Map(), spare = []; let at = 16; /* (address 0: nowhere; spare: [where, how much], in order) */
  return { memory, own: true,
    free(p) { let n = size.get(p); if (!n) return; size.delete(p); let i = 0; while (i < spare.length && spare[i][0] < p) i++; if (spare[i]?.[0] === p + n) n += spare.splice(i, 1)[0][1]; if (i && spare[i - 1][0] + spare[i - 1][1] === p) spare[i - 1][1] += n; else spare.splice(i, 0, [p, n]); },
    malloc(n) {
      n = Math.ceil(n / 16) * 16; let b = null; for (const s of spare) if (s[1] >= n && !(b && b[1] <= s[1])) b = s; if (b) { const p = b[0]; b[0] += n; b[1] -= n; if (!b[1]) spare.splice(spare.indexOf(b), 1); size.set(p, n); return p; }
      const p = at; at += n; const k = at - memory.buffer.byteLength; if (k > 0) memory.grow(Math.ceil(k / 65536)); size.set(p, n); return p;
    } };
};
const left = typeof FinalizationRegistry === 'undefined' ? null : new FinalizationRegistry(({ h, P, give }) => { if (h === host || h.own) { give?.(); for (const p of P) h.free(p); } }), GIVEN = new WeakMap(); // (E -> what it was given)
// a guest that's finished with, its memory given back at once (else it is once nothing holds it). What still calls it after gets 0: a layer or a
// part of the World let go of later frees what is gone already
const KEPT = new Map(); // (E -> how many still need it, though it may be finished with: what C++ draws, till its layer is gone (lastingK.js); done: it is)
export const keep = (E) => { const k = KEPT.get(E); if (k) k.n++; else KEPT.set(E, { n: 1, done: false }); };
export const letGo = (E) => { const k = KEPT.get(E); if (!k || --k.n) return; KEPT.delete(E); if (k.done) finish(E); };
export function finish(E) { const g = GIVEN.get(E), k = KEPT.get(E); if (!g) return; if (k) { k.done = true; return; } GIVEN.delete(E); left?.unregister(g); for (const k in E) if (typeof E[k] === 'function') E[k] = () => (globalThis.__late?.(k), 0); if (g.h === host || g.h.own) { g.give?.(); for (const p of g.P) g.h.free(p); } }
const NEED = new WeakMap(); // a module's fixed data: its bytes, how many functions its table holds (its first section, dylink.0)
function needs(M) {
  let r = NEED.get(M); if (r) return r; const b = new Uint8Array(WebAssembly.Module.customSections(M, 'dylink.0')[0]); let i = 0; const leb = () => { let v = 0, s = 0, c; do { c = b[i++]; v |= (c & 127) << s; s += 7; } while (c & 128); return v >>> 0; };
  while (i < b.length) { const kind = b[i++], n = leb(), end = i + n; if (kind === 1) { const size = leb(); leb(); r = { size, table: leb() }; } i = end; } NEED.set(M, r); return r;
}
// beside: another guest's exports, to be in the memory that one is in
export function guest(name, WASM, env, beside = null) {
  const M = compiled(name, WASM); if (!KMOD.on || !M) return null; if (!host && !beside && !EARLY.includes(name)) EARLY.push(name); const h = GIVEN.get(beside)?.h || host || own(), P = [], { size, table } = needs(M), num = (v, mutable = false) => new WebAssembly.Global({ value: 'i32', mutable }, v);
  const more = (n) => { const p = h.malloc((n >>> 0) + 16) >>> 0; if (!p) return 0; P.push(p); const a = ((p + 15) & ~15) >>> 0; new Uint8Array(h.memory.buffer, a, n >>> 0).fill(0); return a; }, less = (a) => { const k = P.findIndex((p) => ((p + 15) & ~15) >>> 0 === a >>> 0); if (k < 0) throw new Error(`${name}: a piece given back that it hasn't`); h.free(P.splice(k, 1)[0]); }, T = new WebAssembly.Table({ element: 'anyfunc', initial: table }), base = more(size + STACK + 32), stack = ((base + size + 31) & ~15) >>> 0; /* (>>> 0: past 2 GB too) */
  const X = new WebAssembly.Instance(M, { env: { ...env, more, less, memory: h.memory, __indirect_function_table: T, __memory_base: num(base), __table_base: num(0), __stack_pointer: num(stack + STACK, true) } }).exports;
  X.__wasm_apply_data_relocs?.(); const E = { ...X, memory: h.memory }; const g = { h, P, T, fixed: [base, size] }; GIVEN.set(E, g); left?.register(E, { h, P }, g); return E;
}
// E2: a guest E's exports under another name; with `give` they are a part of it that can be finished with by itself (a place: worldK.js), which that gives back. It mustn't hold E2
export function share(E, E2, give = null) { const was = GIVEN.get(E); if (!give) { GIVEN.set(E2, was); return E2; } const g = { h: was.h, P: [], give }; GIVEN.set(E2, g); left?.register(E2, { h: g.h, P: g.P, give }, g); return E2; }
// functions of other modules a guest's C++ is to call straight: where they are in its table from now on (it takes that for their address). at: an earlier lot's places, as many; no F: emptied
export function calls(E, F, at = -1, n = F.length) { const T = GIVEN.get(E).T; if (at < 0) at = T.grow(n); for (let k = 0; k < n; k++) T.set(at + k, F ? F[k] : null); return at; }
// where a guest's variables are, how many bytes, and how many pieces of memory it has been given, those among them (tests: tools/test/places.js)
export const fixedOf = (E) => { const g = GIVEN.get(E); return [...g.fixed, g.P.length]; };
