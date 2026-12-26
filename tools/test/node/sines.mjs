// The sines of the whole degrees that a chunk's job carries (kern/laying.h trig): the game's are the ones the bake went by, on every machine. The JavaScript the suites compare it with takes
// this machine's own, which are a last bit off here and there, which ones by its chip: it is given the game's. -> { far: the first that is off by more (-1: none), why }
import { trig } from '../../../src/layout/layoutK.js';
import { noWorld } from '../../../src/worldK.js';
let done = null;
export function sinesAsBaked() {
  if (done) return done; const E = noWorld().E, its = new Float64Array(E.memory.buffer, E.lyTrig() >>> 0, 512).slice(), T = trig(), i64 = (A) => new BigInt64Array(A.buffer, A.byteOffset, A.length), a = i64(T), b = i64(its);
  const far = its.findIndex((v, i) => { const d = a[i] - b[i]; return d > 1n || d < -1n; }), why = far < 0 ? `${its.filter((v, i) => v !== T[i]).length} of 512 differ here` : `the ${far}th: ${its[far]}, here ${T[far]}`; T.set(its); return (done = { far, why });
}
