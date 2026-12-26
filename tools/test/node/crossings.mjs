// How often the page and C++ call each other (FRAMEK_COUNT=1: framek.js): every function out of a module (`out`), every one it calls in the page (`back`), by name. To be imported before any module is made.
export const calls = { out: 0, back: 0, by: new Map(), on: !!process.env.FRAMEK_COUNT };
if (calls.on && !WebAssembly.counted) {
  const I = WebAssembly.Instance, note = (k) => calls.by.set(k, (calls.by.get(k) || 0) + 1), out = (k, f) => Object.defineProperty((...a) => { calls.out++; note(k); return f(...a); }, 'length', { value: f.length }), back = (k, f) => (...a) => { calls.back++; note(`(${k})`); return f(...a); };
  WebAssembly.Instance = function (M, imports) {
    const env = {}; for (const [k, f] of Object.entries(imports?.env || {})) env[k] = typeof f === 'function' ? back(k, f) : f; const X = new I(M, imports?.env ? { ...imports, env } : imports), exports = {};
    for (const [k, f] of Object.entries(X.exports)) exports[k] = typeof f === 'function' ? out(k, f) : f; return { exports };
  }; WebAssembly.counted = true;
}
