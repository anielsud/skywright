// A stand-in for the render core's API that takes finished records (src/gfx/gfx.js records, paramIds) and keeps what the core would
// have after them: each instance's parameters, the frame-wide slots, matrices, draw ranges, what is shown. sends: the records so far.
export function recorder() {
  const names = new Map(), g = {
    param: new Map(), slot: new Map(), xform: new Map(), range: new Map(), shown: new Map(), sends: 0,
    paramIds(mi, L) { let m = names.get(mi); if (!m) names.set(mi, (m = [])); return L.map((n) => { let k = m.indexOf(n); if (k < 0) k = m.push(n) - 1; return k; }); },
    of(mi, name) { return g.param.get(mi + '.' + name); },
    visibilityRaw(w) { g.sends++; for (const x of w) g.shown.set(x & 0x7fffffff, x >>> 31 === 1); },
    records(buf, at, words, count) {
      const U = new Uint32Array(buf, at, words), F = new Float32Array(buf, at, words), nums = (k, n) => Array.from(F.subarray(k, k + n)); let k = 0, seen = 0;
      while (k < words) {
        const op = U[k] & 0xffff, n = U[k + 1] / 4, p = k + 2; k = p + n; seen++; g.sends++;
        if (op === 0x0131) g.param.set(U[p] + '.' + names.get(U[p])[U[p + 1] & 0xffff], nums(p + 3, n - 3));
        else if (op === 0x0220) for (let i = 0; i < U[p]; i++) g.slot.set(U[p + 1 + i * 5], nums(p + 2 + i * 5, 4));
        else if (op === 0x0210) for (let i = 0; i < U[p]; i++) g.xform.set(U[p + 1 + i * 17], nums(p + 2 + i * 17, 16));
        else if (op === 0x0213) g.range.set(U[p], [U[p + 1], U[p + 2]]); else throw new Error('a record of kind ' + op);
      }
      if (k !== words || seen !== count) throw new Error(`${seen} records in ${k} words, told ${count} in ${words}`);
    },
  };
  return g;
}
// how far apart two runs of numbers are, for their size
export function apart(a, b) { if (!a || !b || a.length !== b.length) return Infinity; let w = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (!(d <= 0) ) w = Math.max(w, d === d ? d / Math.max(1, Math.abs(b[i])) : Infinity); } return w; }
