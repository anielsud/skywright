// A triangle soup (three corners per triangle, every corner its own vertex) made indexed: corners with the same values
// shared, so the GPU runs the vertex shader once for each, not three times a triangle (#480: a tile GPU runs it again in
// every screen bin). Pure (no three.js): the layout's worker and the main thread use it.
//   weldSoup(n, attrs) -> { arrays, index }
//     n: the soup's corner count; attrs: [[Float32Array, itemSize, q], ...]: q 0 matches exactly (bit for bit), q > 0
//     rounds to 1/q first (a flat normal: the two triangles of a not quite flat quad shared at its corners)
//     arrays: each attribute's welded copy (the first corner's values); index: Uint16Array or Uint32Array, the corners
//     in their order (the same triangles, wound the same, in the same order)
export function weldSoup(n, attrs) {
  let st = 0; for (const [, s] of attrs) st += s;
  const K = new Int32Array(n * st); let o = 0; // (each corner's key: its values' bits, or rounded)
  for (const [A, s, q] of attrs) { const B = new Int32Array(A.buffer, A.byteOffset, A.length);
    for (let v = 0; v < n; v++) for (let c = 0; c < s; c++) K[v * st + o + c] = q ? Math.round(A[v * s + c] * q) : B[v * s + c];
    o += s; }
  let cap = 16; while (cap < n * 2) cap *= 2;
  const table = new Int32Array(cap).fill(-1), remap = new Uint32Array(n), first = new Int32Array(n); let nv = 0;
  for (let v = 0; v < n; v++) {
    const kv = v * st; let h = 0x811c9dc5; for (let c = 0; c < st; c++) h = Math.imul(h ^ K[kv + c], 0x01000193);
    h ^= h >>> 15; let slot = h & (cap - 1), hit = -1;
    for (;;) { const u = table[slot]; if (u < 0) break; const kw = first[u] * st; let c = 0; while (c < st && K[kv + c] === K[kw + c]) c++;
      if (c === st) { hit = u; break; } slot = (slot + 1) & (cap - 1); }
    if (hit < 0) { hit = nv++; first[hit] = v; table[slot] = hit; }
    remap[v] = hit;
  }
  const arrays = attrs.map(([A, s]) => { const B = new Float32Array(nv * s); for (let u = 0; u < nv; u++) for (let c = 0; c < s; c++) B[u * s + c] = A[first[u] * s + c]; return B; });
  const index = nv <= 65536 ? Uint16Array.from(remap) : remap;
  return { arrays, index };
}

// indexed parts laid end to end: [[index, vertexCount], ...] -> one Uint32Array (each part's indices past the vertices before it)
export function catIndex(parts) {
  let n = 0; for (const [I] of parts) n += I.length; const out = new Uint32Array(n); let o = 0, base = 0;
  for (const [I, nv] of parts) { for (let i = 0; i < I.length; i++) out[o + i] = I[i] + base; o += I.length; base += nv; }
  return out;
}
