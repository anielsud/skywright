// a 32-bit hash over typed arrays' bytes (murmur3-style word mix; the tail bytes folded in)
export function hashArrays(arrays, h = 0x9747b28c) {
  for (const A of arrays) {
    if (!A) { h = Math.imul(h ^ 0xdead, 0x5bd1e995); continue; }
    const b = new Uint8Array(A.buffer, A.byteOffset, A.byteLength), nw = b.byteLength >> 2;
    const w = (A.byteOffset & 3) === 0 ? new Uint32Array(A.buffer, A.byteOffset, nw) : new Uint32Array(b.slice(0, nw * 4).buffer);
    for (let i = 0; i < nw; i++) { let k = Math.imul(w[i], 0xcc9e2d51); k = (k << 15) | (k >>> 17); h ^= Math.imul(k, 0x1b873593); h = (h << 13) | (h >>> 19); h = (Math.imul(h, 5) + 0xe6546b64) | 0; }
    for (let i = nw * 4; i < b.byteLength; i++) h = Math.imul(h ^ b[i], 0x5bd1e995);
    h ^= b.byteLength; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
