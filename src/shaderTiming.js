// How long each shader program held the main thread on first use, for flight_ready (main.js). Three links a program
// lazily: its first getUniforms / getAttributes waits for the driver's compile and link. Without
// KHR_parallel_shader_compile (the tablet's Adreno) that wait is the program's whole cost to the start; with it,
// compileAsync has waited first and this is ~0. By family: the material's custom program key (its last field: 'bldg6i',
// 'layoutRoad|false', ...) or, for a plain material, three's shader id ('physical*', 'depth*', ...).
// watch(renderer) once at boot; reset() as a start begins; take() its numbers for the event.
const by = new Map(); let sum = 0, max = 0, maxFam = '';
// every first-use wait since boot, never reset: { n, ms } (diag.js: the compiles inside a slow frame, flight_perf hitches)
export const LIVE = { n: 0, ms: 0, fam: [] }; // (fam: the last 8 first uses' families, newest last: diag.js's flight hitches name them)
const family = (p) => {
  const k = p.cacheKey || '', id = k.slice(0, k.indexOf(',')) || p.name || '?', f = k.indexOf('function (shader)');
  if (f >= 0) return (id + '*' + k.slice(k.lastIndexOf('}') + 1)).slice(0, 28); // (the default hook, shaders.js: its source has commas; a suffix after it, '|live', kept)
  return k.slice(k.lastIndexOf(',') + 1).replace(/\s+/g, ' ').slice(0, 28);
};
function wrap(p) {
  let first = true;
  for (const f of ['getUniforms', 'getAttributes']) {
    const g = p[f]; if (typeof g !== 'function') continue;
    p[f] = function () {
      if (!first) return g.call(this);
      first = false; const t0 = performance.now(), r = g.call(this), ms = performance.now() - t0, k = family(p), e = by.get(k) || { n: 0, ms: 0 };
      e.n++; e.ms += ms; by.set(k, e); sum += ms; LIVE.n++; LIVE.ms += ms; LIVE.fam.push(k); if (LIVE.fam.length > 8) LIVE.fam.shift(); if (ms > max) { max = ms; maxFam = k; }
      return r;
    };
  }
}
export function watch(renderer) {
  const P = renderer.info.programs; if (P.__timed) return; P.__timed = true;
  const push = P.push.bind(P); P.push = (...a) => { for (const p of a) wrap(p); return push(...a); };
}
export function reset() { by.clear(); sum = 0; max = 0; maxFam = ''; }
// compile_wait_ms (all programs first used since reset), compile_max_ms / compile_max (the slowest), compile_top: the 8
// most costly families as 'family:programs:ms', ';'-joined
export function take() {
  const top = [...by.entries()].sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([k, e]) => `${k}:${e.n}:${Math.round(e.ms)}`).join(';');
  return { compile_wait_ms: Math.round(sum), compile_max_ms: Math.round(max), compile_max: maxFam || null, compile_top: top || null };
}
