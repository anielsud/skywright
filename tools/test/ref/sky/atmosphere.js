// What src/sky.js Atmosphere made of the sky table's rows, in JavaScript (kern/skies.h SkyTable.rows, down): the World's colours, the fog's ring, the haze from high up.
import * as THREE from 'three';
import { READ_ROWS } from '../../../../src/sky.js';
export class Fits {
  constructor() { this.sunDir = new THREE.Vector3(0, 1, 0); this.horizon = new THREE.Color(0.55, 0.67, 0.82); this.zenith = new THREE.Color(0.2, 0.35, 0.7); }
  // the CPU side's colours from the table's two rows (READ_ROWS: the horizon's and the zenith's, texel rows from the
  // bottom). px(i): texel channel i of the sky rows, i = (row * w + x) * 4 + channel, as a float.
  takeRows(px, w) {
    const avg = (row, out) => { let r = 0, g = 0, b = 0; for (let x = 0; x < w; x++) { const i = (row * w + x) * 4; r += px(i); g += px(i + 1); b += px(i + 2); } return out.setRGB(r / w, g / w, b / w); };
    const hz = avg(READ_ROWS.horizon, new THREE.Color()), zn = avg(READ_ROWS.zenith, new THREE.Color());
    if ([hz.r, hz.g, hz.b, zn.r, zn.g, zn.b].every(Number.isFinite)) { this.horizon.copy(hz); this.zenith.copy(zn); this.fitRing(px, w, READ_ROWS.horizon, READ_ROWS.zenith); }
  }
  // Low's fog (shaders.js fogLiteV) has no table: the sky's colour just above the horizon all round, as fogTarget sees it
  // (squashed out of bloom range), fitted by least squares to a + b c + k c^2 + p max(c, 0)^8 (c: the cosine of the angle
  // from the sun's azimuth, the sky being symmetric about it; p the low sun's glow), and the zenith row's average.
  // ring: { a, b, k, p, z } (Colors)
  fitRing(px, w, row, zrow) {
    const sd = this.sunDir, sa = Math.atan2(sd.z, sd.x), N = 4;
    const M = new Array(N * N).fill(0), V = [...Array(N)].map(() => [0, 0, 0]), z = [0, 0, 0];
    const sq = (r, g, b) => { const k = 1 / (1 + Math.max(r, g, b) * 0.25); return [r * k, g * k, b * k]; };
    for (let x = 0; x < w; x++) {
      const i = (row * w + x) * 4, c = Math.cos(((x + 0.5) / w - 0.5) * Math.PI * 2 - sa), p = [1, c, c * c, Math.max(c, 0) ** 8], col = sq(px(i), px(i + 1), px(i + 2));
      for (let a = 0; a < N; a++) { for (let b = 0; b < N; b++) M[a * N + b] += p[a] * p[b]; for (let ch = 0; ch < 3; ch++) V[a][ch] += p[a] * col[ch]; }
      const j = (zrow * w + x) * 4, zc = sq(px(j), px(j + 1), px(j + 2)); for (let ch = 0; ch < 3; ch++) z[ch] += zc[ch] / w;
    }
    const inv = new THREE.Matrix4().fromArray(M).invert().elements; // (symmetric: the layout doesn't matter)
    const co = [...Array(N)].map((_, a) => [0, 1, 2].map((ch) => V.reduce((t, v, b) => t + inv[b * N + a] * v[ch], 0)));
    if (![...co.flat(), ...z].every(Number.isFinite)) return;
    const C = (v) => new THREE.Color(v[0], v[1], v[2]);
    this.ring = { a: C(co[0]), b: C(co[1]), k: C(co[2]), p: C(co[3]), z: C(z) };
  }
  // Low from high up (kern/air.h, shaders.js LITE_SPACE): the haze over the ground as the table sees it from up there, one
  // row looking down (vd.y -0.4): the haze's colour L / (1 - T) by azimuth, fitted as fitRing does, and the column's
  // optical depth. Read after each change of light (from 20 km) and, from 4 km up, once a bake (gfx/layers/sky.js).
  fitGround({ buf, w, alt, sa }, out) {
    const f = buf instanceof Float32Array ? (v) => v : THREE.DataUtils.fromHalfFloat, N = 4, M = new Array(N * N).fill(0), V = [...Array(N)].map(() => [0, 0, 0]); let tau = 0;
    for (let x = 0; x < w; x++) {
      const a = Math.min(Math.max(f(buf[x * 4 + 3]), 1e-3), 0.999), T = [a ** 0.4279, a, a ** 2.4414], col = [0, 1, 2].map((ch) => f(buf[x * 4 + ch]) / Math.max(1 - T[ch], 1e-3));
      const c = Math.cos(((x + 0.5) / w - 0.5) * Math.PI * 2 - sa), p = [1, c, c * c, Math.max(c, 0) ** 8];
      for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) M[i * N + j] += p[i] * p[j]; for (let ch = 0; ch < 3; ch++) V[i][ch] += p[i] * col[ch]; }
      tau -= Math.log(a);
    }
    const inv = new THREE.Matrix4().fromArray(M).invert().elements;
    const co = [...Array(N)].map((_, i) => [0, 1, 2].map((ch) => V.reduce((t, v, j) => t + inv[j * N + i] * v[ch], 0)));
    tau = tau / w * 0.4 / Math.max(1 - Math.exp(-alt / 8), 1e-3); // (along vd.y -0.4, to the whole column's)
    if (![...co.flat(), tau].every(Number.isFinite)) return;
    out.a.setRGB(...co[0]); out.b.setRGB(...co[1]); out.k.setRGB(...co[2]); out.p.setRGB(...co[3]); out.tau = tau; out.alt = alt;
  }
}
