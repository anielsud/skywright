// Physically based sky: a single-scattering atmosphere (Rayleigh + Mie + ozone) baked into a small
// sky-view lookup texture whenever the sun or weather changes. The sky dome, the reflection map,
// and the aerial-perspective fog all read that one texture, so they always agree.
import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { MOON_U } from './moon.js';
import { skyK } from './paintK.js';

// Planet / atmosphere in km. Coefficients from Bruneton & Hillaire's Earth presets.
const R0 = 6360, RT = 6460;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BME = 4.4e-3, OZ = [0.65e-3, 1.881e-3, 0.085e-3];
export const SKY_EXPOSURE = 13; // radiance -> scene units (noon horizon ~ the old fog colour)

// ---- the planet, for flights up to the edge of space (driven by space.js; space = 0 below a few km: nothing here runs) ----
// The Earth is a sphere of radius R0 under the world origin, so the flat local world is its tangent plane there.
// planetCam: the camera in km from the Earth's centre; planetC = |planetCam|² - R0² (computed in doubles on the CPU).
// toEcef turns world directions into Earth-centred axes (z: North Pole, x: lat 0 / lon 0), for the texture lookups.
const _px = new THREE.DataTexture(new Uint8Array([40, 60, 90, 255]), 1, 1); _px.needsUpdate = true;
export const PLANET = {
  space: { value: 0 }, earthDay: { value: _px }, earthLights: { value: _px }, planetCam: { value: new THREE.Vector3(0, R0, 0) }, planetC: { value: 0 },
  toEcef: { value: new THREE.Matrix3() }, cloudCov: { value: 0 }, cloudOff: { value: new THREE.Vector2() }, sunLight: { value: new THREE.Color(1, 1, 1) },
  planetAmb: { value: new THREE.Color(0.05, 0.07, 0.1) },
  gmap: { value: new THREE.Vector3(0, 0, 1) }, // the coarse ground map baked beside the sky: centre x, z and half-size (km)
};
export const PLANET_R = R0;
// The table's layout: direction -> sky radiance. Its first 192 rows covers the whole sphere, v = 0.5 ± 0.5 sqrt(|elevation|):
// below the horizon matters from high up: the glowing limb, and (alpha) how much light gets through to the ground.
// The rows above hold a coarse map of the planet's lit ground around the camera (groundMap, for flying high: space.js).
const LUT_W = 192, SKY_ROWS = 192, GMAP = 128, LUT_H = SKY_ROWS + GMAP;
export const SKY_LUT = { width: LUT_W, height: LUT_H, skyRows: SKY_ROWS, exposure: SKY_EXPOSURE }; // (gfx/layers/sky.js bakes it)
// the rows the CPU side reads (Atmosphere.takeRows): the sky at 2 degrees up (horizon) and at 74.5 (zenith), counted from the bottom
const rowFor = (el) => Math.min(SKY_ROWS - 1, SKY_ROWS / 2 + Math.round(Math.sqrt(Math.sin(el)) * SKY_ROWS / 2 - 0.5));
// (ground: fitGround's, looking down at vd.y -0.4)
export const READ_ROWS = { horizon: rowFor(0.035), zenith: rowFor(1.3), ground: SKY_ROWS / 2 - 1 - Math.round(Math.sqrt(0.4) * SKY_ROWS / 2 - 0.5) };


// The sky's light: what the sky-view table (gfx/layers/sky.js bakes it on the render core) is made from, and the colours the
// game takes from it. gen: a new sun or haze, so the table is baked again; bakes, at: how often it was asked for from
// another height, and the height (km) it is for (space.js raises it when flying high). The CPU side's colours (fog,
// hemisphere light) are always those of the sky seen from the ground.
export class Atmosphere {
  constructor() {
    this.sunDir = new THREE.Vector3(0, 1, 0); this.haze = 1; this.exposure = SKY_EXPOSURE; this.gen = 0; this.bakes = 0; this.at = 0.6;
    this.horizon = new THREE.Color(0.55, 0.67, 0.82); this.zenith = new THREE.Color(0.2, 0.35, 0.7); // (until the table is read back)
    this.alt = 0.6;
  }
  bake(altKm) { this.at = altKm; this.bakes++; }
  update(sunDir, haze) { this.sunDir.copy(sunDir); this.haze = haze; this.bake(0.6); this.gen++; if (this.alt !== 0.6) this.bake(this.alt); }
  setAlt(altKm) { this.alt = altKm; if (altKm !== this.at) this.bake(altKm); }
  rebake() { this.bake(this.alt); }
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
  // colour of direct sunlight after passing through the air (1,1,1 at noon)
  static sunTransmittance(sunDir, haze = 1, out = new THREE.Color(), altKm = 0.6) {
    const o = [0, R0 + altKm, 0], d = [sunDir.x, Math.max(sunDir.y, -0.5), sunDir.z];
    const b = o[1] * d[1], cG = o[1] ** 2 - R0 * R0, hG = b * b - cG;
    if (hG > 0 && -b - Math.sqrt(hG) > 0) return out.setRGB(0, 0, 0);
    const hT = b * b - (o[1] ** 2 - RT * RT); if (hT <= 0) return out.setRGB(1 / 0.94, 1 / 0.87, 1 / 0.77); // above the air, looking past it
    const t0 = Math.max(0, -b - Math.sqrt(hT)), L = -b + Math.sqrt(hT) - t0, n = 48, ds = L / n; let r = 0, m = 0, z = 0;
    for (let i = 0; i < n; i++) { const t = t0 + (i + 0.5) * ds, h = Math.hypot(d[0] * t, o[1] + d[1] * t, d[2] * t) - R0; r += Math.exp(-h / 8) * ds; m += Math.exp(-h / 1.2) * haze * ds; z += Math.max(0, 1 - Math.abs(h - 25) / 15) * ds; }
    const T = [0, 1, 2].map((c) => Math.exp(-(BR[c] * r + BME * m + OZ[c] * z)));
    return out.setRGB(T[0] / 0.94, T[1] / 0.87, T[2] / 0.77);
  }
}

// Tileable noise texture (R: billowy fbm, G: fine fbm, B: cellular): drives the cirrus layer and the overcast deck.
let noiseTex = null;
export function cloudNoisePixels() {
  const S = 256, rnd = mulberry32(911);
  const grads = (P) => { const g = new Float32Array(P * P * 2); for (let i = 0; i < P * P; i++) { const a = rnd() * Math.PI * 2; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); } return g; };
  const oct = [4, 8, 16, 32, 64].map((P) => [P, grads(P)]), C = 8, pts = Array.from({ length: C * C }, () => [rnd(), rnd()]);
  const k = skyK(S, oct.map((o) => o[1]), pts, C); if (k) return k; // (compiled; the rest: the same without)
  /* periodic gradient noise, ~[-0.7, 0.7], of the whole picture for one octave: what a column shares (its cell, its place in it, the ease) worked out once */
  const perlin = ([P, g]) => {
    const N = new Float64Array(S * S), i0 = new Int32Array(S), i1 = new Int32Array(S), F = new Float64Array(S), E = new Float64Array(S); for (let x = 0; x < S; x++) { const X = (x / S) * P, i = Math.floor(X), f = X - i; i0[x] = i % P; i1[x] = (i + 1) % P; F[x] = f; E[x] = f * f * f * (f * (f * 6 - 15) + 10); }
    for (let y = 0, k = 0; y < S; y++) { const r0 = i0[y] * P, r1 = i1[y] * P, yf = F[y], v = E[y];
      for (let x = 0; x < S; x++, k++) { const xf = F[x], u = E[x], p = (r0 + i0[x]) * 2, q = (r0 + i1[x]) * 2, r = (r1 + i0[x]) * 2, s = (r1 + i1[x]) * 2;
        const a = g[p] * xf + g[p + 1] * yf, b = g[q] * (xf - 1) + g[q + 1] * yf, c = g[r] * xf + g[r + 1] * (yf - 1), d = g[s] * (xf - 1) + g[s + 1] * (yf - 1); N[k] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; } }
    return N;
  }, NO = oct.map(perlin), fbm = (k, from, n) => { let s = 0, a = 1, norm = 0; for (let o = from; o < from + n; o++) { s += a * NO[o][k]; norm += a; a *= 0.5; } return s / norm; };
  const cell = (x, y) => { // periodic worley F1
    const X = x * C, Y = y * C, xi = Math.floor(X), yi = Math.floor(Y); let best = 81;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = xi + i, cy = yi + j, p = pts[(((cy % C) + C) % C) * C + (((cx % C) + C) % C)]; const dx = cx + p[0] - X, dy = cy + p[1] - Y, d = dx * dx + dy * dy; if (d < best) best = d; }
    return Math.sqrt(best);
  };
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 4;
    data[i] = Math.max(0, Math.min(255, 128 + fbm(y * S + x, 0, 4) * 300));
    data[i + 1] = Math.max(0, Math.min(255, 128 + fbm(y * S + x, 2, 3) * 300));
    data[i + 2] = Math.max(0, Math.min(255, (1 - cell(u, v)) * 255));
    data[i + 3] = 255;
  }
  return data;
}
export function cloudNoiseTexture() {
  if (noiseTex) return noiseTex;
  noiseTex = new THREE.DataTexture(cloudNoisePixels(), 256, 256, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping; noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
  return noiseTex;
}

// Sky dome: atmosphere + sun disc + stars + a high cirrus/altocumulus layer (+ the planet below, from high up).
// fog: { uniforms, color } (the world's haze): below the horizon the dome shows exactly the colour the far terrain
// fades into, so the edge of the world melts into it.
export function skyMaterial({ fog = null } = {}) {
  const U = {
    noiseTex: { value: cloudNoiseTexture() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunDisc: { value: new THREE.Color(0, 0, 0) },
    stars: { value: 0 }, cirrus: { value: 0 }, cirrusOff: { value: new THREE.Vector2() }, cirrusLit: { value: new THREE.Color(1, 1, 1) }, cirrusAmb: { value: new THREE.Color(0.5, 0.6, 0.7) },
    grey: { value: 0 }, greyCol: { value: new THREE.Color(0.5, 0.5, 0.5) }, uTime: { value: 0 }, ...PLANET, ...MOON_U,
  };
  if (fog) { for (const k in fog.uniforms) if (k.startsWith('fog')) U[k] = fog.uniforms[k]; U.fogColor = { value: fog.color }; }
  return new THREE.ShaderMaterial({
    uniforms: U, depthWrite: false, depthTest: true, side: THREE.BackSide, fog: false, // (drawn after the opaque world on the far plane: only the pixels nothing covers are shaded, #463)
  });
}
