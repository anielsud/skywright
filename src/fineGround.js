// The measured ground's fine residuals (#603 step 2): assets/real/<id>/fine.bin.gz (tools/realworld/demground.py), read
// only where a place's meta.json names it (its roads.json "measured" switch on). The ground is the hi grid, bilinear,
// plus these residuals on a grid f times finer (4.6 m in New York), bilinear: kept in blocks of B x B points only
// where the hi grid misses the (smoothed) 1 m DEM by more than the bake's tolerance; zero elsewhere and at every hi grid
// point, so anything that reads the ground only at the hi grid's points (the layout's lattice, rules.js groundNode)
// reads the hi grid's heights unchanged.
//   'SKF1', uint32 header length, JSON header { f, B, n (fine points a side), q (m a step), nb } padded to 4 bytes,
//   int16 bj[nb], int16 bi[nb], then each block's B * B int16 residuals (rows of z, then x)

export function decodeFine(bytes, hi) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SKF1') throw new Error('fine.bin: bad header');
  const hl = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl))), o = 8 + hl, nb = h.nb, B = h.B;
  const W = new Int16Array(bytes.buffer.slice(bytes.byteOffset + o, bytes.byteOffset + o + (2 * nb + nb * B * B) * 2)), blocks = new Map();
  for (let k = 0; k < nb; k++) blocks.set(W[k] * 65536 + W[nb + k], W.subarray(2 * nb + k * B * B, 2 * nb + (k + 1) * B * B));
  return { f: h.f, B, n: h.n, q: h.q, x0: hi.x0, z0: hi.z0, sp: hi.sp / h.f, blocks };
}
// the residual at fine point (I, J) (m)
export function fineNode(F, I, J) {
  if (I < 0 || J < 0 || I >= F.n || J >= F.n) return 0;
  const B = F.B, bi = (I / B) | 0, bj = (J / B) | 0, a = F.blocks.get(bj * 65536 + bi);
  return a ? a[(J - bj * B) * B + (I - bi * B)] * F.q : 0;
}
// the residual anywhere, bilinear (a point on a fine grid line snapped onto it: exactly 0 at the hi grid's points)
export function fineAt(F, x, z) {
  let fx = (x - F.x0) / F.sp, fz = (z - F.z0) / F.sp; const rx = Math.round(fx), rz = Math.round(fz);
  if (Math.abs(fx - rx) < 1e-6) fx = rx; if (Math.abs(fz - rz) < 1e-6) fz = rz;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = fineNode(F, i, j), b = u ? fineNode(F, i + 1, j) : 0, c = v ? fineNode(F, i, j + 1) : 0, d = u && v ? fineNode(F, i + 1, j + 1) : 0;
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
