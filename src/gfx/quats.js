// the quaternion of the shortest arc from +Z to n (xyz, int8 or float): Filament's TANGENTS, i16x4 normalized (or i8x4: out
// an Int8Array, Q 127). On its own: the city worker encodes a tall group's with it (src/tallAssemble.js), the layers the rest
export function quats(N, first, n, out, Q = out.BYTES_PER_ELEMENT === 1 ? 127 : 32767) {
  for (let v = 0; v < n; v++) {
    const i = (first + v) * 3; let x = N[i], y = N[i + 1], z = N[i + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const o = v * 4;
    if (z < -0.99999) { out[o] = Q; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
    const s = Math.sqrt(2 + 2 * z); out[o] = Math.round((-y / s) * Q); out[o + 1] = Math.round((x / s) * Q); out[o + 2] = 0; out[o + 3] = Math.round(((1 + z) / s) * Q);
  }
  return out;
}
