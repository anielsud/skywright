// The JavaScript kern/pixel.cpp was made from (src/gfx/layers/hangar.js, tools/bake/pictures/skin.js), for tools/test/pixelk.js.
import * as THREE from 'three';
import { HW, HD, EAVE, RIDGE } from '../../../src/hangarEnv.js';
import { HANGAR_LOOK } from '../../../src/gfx/layers/hangar.js';
import { makeNoise } from '../../../src/noise.js';

export const LW = 768, LH = 640;
export const DOOR = { x0: -20, x1: 28, h: 15 }, SKYLIGHTS = [[-34, -30], [-14, -10], [10, 14], [30, 34]];
const roofY = (x) => EAVE + (RIDGE - EAVE) * (1 - Math.abs(x) / HW);
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function sunThrough(x, z, s) { /* (the sun's share at the floor's (x, z): 1 through the door opening, floorSkySun through a skylight) */
  if (s.y <= 0.02) return 0;
  if (s.z < -1e-3) { const t = (-HD - z) / s.z, y = t * s.y, xx = x + t * s.x; if (y < DOOR.h && xx > DOOR.x0 && xx < DOOR.x1) return 1; }
  for (const [a, b] of SKYLIGHTS) {
    /* (the roof slope over the strip: y = EAVE + (RIDGE - EAVE) (1 - |x| / HW), the side of the ridge the strip is on) */
    const sg = Math.sign(a + b), kk = (RIDGE - EAVE) / HW, t = (EAVE + (RIDGE - EAVE) - kk * sg * x) / (s.y + kk * sg * s.x), xx = x + t * s.x, zz = z + t * s.z;
    if (t > 0 && xx > a && xx < b && Math.abs(zz) < HD) return roofShade(x, z, s, t) ? 0 : HANGAR_LOOK.floorSkySun;
  }
  return 0;
}
// what of the roof's steel a sun ray from the floor's (x, z) passes through on its way up to the skylight it leaves by (t: its
// length there): the portal frames' trusses (hangarEnv.js buildShell: every 10 m, a top and a bottom chord and a vertical every
// 4 m), the purlins (every 3.2 m along the slope), the sprinkler mains and the heating ducts. Classic's sun shadow map has
// them; the bands they break the skylights' patches into are most of what the patches look like
const FRAMES_Z = Array.from({ length: Math.round((2 * HD) / 10) + 1 }, (_, k) => -HD + 10 * k), TRUSS_DX = (2 * HW) / 24, CHORD = EAVE - 0.4;
const PURLINS = []; for (let x = -HW + 2; x < HW - 1; x += 3.2) PURLINS.push(x);
function roofShade(x, z, s, tEnd) {
  const ky = s.x / s.y; /* (x along the ray per metre up) */
  /* trusses: the ray inside a frame's plane (|z - zf| < 0.14) between heights y0 and y1 */
  for (const zf of FRAMES_Z) {
    let t0, t1;
    if (Math.abs(s.z) < 1e-4) { if (Math.abs(z - zf) > 0.14) continue; t0 = 0; t1 = tEnd; }
    else { const ta = (zf - 0.14 - z) / s.z, tb = (zf + 0.14 - z) / s.z; t0 = Math.max(0, Math.min(ta, tb)); t1 = Math.min(tEnd, Math.max(ta, tb)); if (t1 <= t0) continue; }
    const y0 = t0 * s.y, y1 = t1 * s.y, xm = x + ((t0 + t1) / 2) * s.x, top = roofY(xm) - 0.3;
    if (y1 > CHORD - 0.12 && y0 < CHORD + 0.12) return true; /* (the bottom chord) */
    if (y1 > top - 0.15 && y0 < top + 0.15) return true; /* (the top chord) */
    if (y1 > CHORD && y0 < top) { const xa = x + t0 * s.x, xb = x + t1 * s.x, lo = Math.min(xa, xb) - 0.05, hi = Math.max(xa, xb) + 0.05; /* (the verticals) */
      if (Math.floor((hi + HW) / TRUSS_DX) > Math.floor((lo + HW) / TRUSS_DX)) return true; }
  }
  /* along the hall (z): purlins under the cladding, sprinkler mains, heating ducts: where the ray is at their height */
  for (const xp of PURLINS) { const y = roofY(xp) - 0.12; if (y < tEnd * s.y && Math.abs(x + y * ky - xp) < 0.04 + 0.1 * Math.abs(ky)) return true; }
  for (const xp of [-26, -6, 6, 26]) { const y = roofY(xp) - 0.9; if (y < tEnd * s.y && Math.abs(x + y * ky - xp) < 0.07 * Math.hypot(1, ky)) return true; }
  for (const xp of [-18, 18]) { const y = roofY(xp) - 2.2, zz = z + (y / s.y) * s.z; if (zz > -HD + 6 && zz < HD - 2 && Math.abs(x + y * ky - xp) < 0.45 * Math.hypot(1, ky)) return true; }
  return false;
}
const ENC = new Uint8Array(4096); for (let i = 0; i < 4096; i++) ENC[i] = Math.round(255 * enc(i / 4095));
const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) LIN[i] = lin(i / 255);
export function floorHour(E, lm, F) {
  const L = HANGAR_LOOK, key = E.key, hemi = E.hemi, sun = E.sun, sd = sun.visible ? sun.position.clone().normalize() : null;
  const day = sun.visible ? Math.min(1, sun.intensity / 3.6) : 0, fk = 1 - (1 - L.fillNight) * (1 - day), lmk = E.floorMat.lightMapIntensity ?? 1;
  const ff = L.floorFill * fk, ft = L.floorTint, amb = [(hemi.color.r * hemi.intensity + L.fill[0] * ff) * ft[0], (hemi.color.g * hemi.intensity + L.fill[1] * ff) * ft[1], (hemi.color.b * hemi.intensity + L.fill[2] * ff) * ft[2]];
  const kp = key.position, kd = key.target.position.clone().sub(kp).normalize(), outer = Math.cos(key.angle), inner = Math.cos(key.angle * (1 - key.penumbra)), ki = key.intensity;
  const sc = sd ? [sun.color.r * sun.intensity * sd.y, sun.color.g * sun.intensity * sd.y, sun.color.b * sun.intensity * sd.y] : [0, 0, 0];
  const g = 1 / (Math.PI * L.floorGain), A = (F.A ||= new Float32Array(LW * LH * 3)), B = (F.B ||= new Float32Array(LW * LH * 3)), Bs = (F.Bs ||= new Float32Array(LW * LH * 3));
  for (let j = 0; j < LH; j++) {
    const z = ((j + 0.5) / LH) * 2 * HD - HD;
    for (let i = 0; i < LW; i++) {
      const x = ((i + 0.5) / LW) * 2 * HW - HW, o = (j * LW + i) * 4, q = (j * LW + i) * 3;
      A[q] = (amb[0] + LIN[lm[o]] * lmk) * g; A[q + 1] = (amb[1] + LIN[lm[o + 1]] * lmk) * g; A[q + 2] = (amb[2] + LIN[lm[o + 2]] * lmk) * g;
      const Lx = kp.x - x, Ly = kp.y, Lz = kp.z - z, d2 = Lx * Lx + Ly * Ly + Lz * Lz, id = 1 / Math.sqrt(d2);
      const cs = -(Lx * kd.x + Ly * kd.y + Lz * kd.z) * id, t = Math.min(1, Math.max(0, (cs - outer) / Math.max(1e-6, inner - outer)));
      const kE = (L.floorKey * ki * t * t * (3 - 2 * t) * Ly * id) / Math.max(d2, 0.01);
      let sv = 0; if (sd) { const s1 = sunThrough(x + 0.06, z + 0.05, sd), s2 = sunThrough(x - 0.06, z - 0.05, sd); sv = (sunThrough(x, z, sd) + s1 + s2) / 3; } /* (a softer edge, as the PCF's) */
      B[q] = kE * key.color.r * g; B[q + 1] = kE * key.color.g * g; B[q + 2] = kE * key.color.b * g; /* (the key's pool, B; the sun's patches, Bs: the vehicle's shadow takes from these) */
      Bs[q] = sv * sc[0] * g; Bs[q + 1] = sv * sc[1] * g; Bs[q + 2] = sv * sc[2] * g;
    }
  }
}
export function floorLight(F, ao, out) {
  const A = F.A, B = F.B, Bs = F.Bs, vs = F.vs, vk = F.vk, n = LW * LH;
  for (let p = 0, o = 0, q = 0; p < n; p++, o += 4, q += 3) {
    const a = ao[o] * (1 / 255), sh = vs ? 1 - vs[p] : 1, kh = vk ? 1 - vk[p] : 1;
    out[o] = ENC[Math.min(4095, ((a * A[q] + kh * B[q] + sh * Bs[q]) * 4095) | 0)]; out[o + 1] = ENC[Math.min(4095, ((a * A[q + 1] + kh * B[q + 1] + sh * Bs[q + 1]) * 4095) | 0)]; out[o + 2] = ENC[Math.min(4095, ((a * A[q + 2] + kh * B[q + 2] + sh * Bs[q + 2]) * 4095) | 0)]; out[o + 3] = 255;
  }
}
export function vehicleShadow(H, s, F, kp = null) {
  const roots = [H.designGroup, H.stand].filter(Boolean); if (!roots.length || (kp ? !(kp.y > 1) : (!s || s.y <= 0.02))) return null;
  const m = kp ? (F.km ||= new Float32Array(LW * LH)) : (F.vm ||= new Float32Array(LW * LH)); m.fill(0);
  const sx = LW / (2 * HW), sz = LH / (2 * HD), X = [0, 0, 0], Y = [0, 0, 0], p = new THREE.Vector3(); let tris = 0, any = false;
  const meshes = []; for (const r of roots) { r.updateMatrixWorld(true); r.traverse((o) => { if (o.isMesh && !o.isBatchedMesh && !o.isInstancedMesh && o.geometry?.attributes.position && shown(o) && !o.material?.userData?.noShadow) { meshes.push(o); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); }
  const stride = Math.max(1, Math.ceil(tris / 120000));
  for (const o of meshes) {
    const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, mw = o.matrixWorld;
    for (let k = 0; k + 2 < n; k += 3 * stride) {
      for (let v = 0; v < 3; v++) {
        p.fromBufferAttribute(P, I ? I.getX(k + v) : k + v).applyMatrix4(mw);
        if (kp) { const t = kp.y / Math.max(0.05, kp.y - Math.max(0, p.y)); X[v] = (kp.x + (p.x - kp.x) * t + HW) * sx; Y[v] = (kp.z + (p.z - kp.z) * t + HD) * sz; } /* (from the key's position through the vertex to the floor) */
        else { const t = Math.max(0, p.y) / s.y; X[v] = (p.x - s.x * t + HW) * sx; Y[v] = (p.z - s.z * t + HD) * sz; }
      }
      const x0 = Math.max(0, Math.floor(Math.min(X[0], X[1], X[2]))), x1 = Math.min(LW - 1, Math.ceil(Math.max(X[0], X[1], X[2]))), y0 = Math.max(0, Math.floor(Math.min(Y[0], Y[1], Y[2]))), y1 = Math.min(LH - 1, Math.ceil(Math.max(Y[0], Y[1], Y[2])));
      if (x1 < x0 || y1 < y0) continue;
      const A2 = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (!(Math.abs(A2) > 1e-9)) continue;
      for (let y = y0; y <= y1; y++) { const py = y + 0.5; for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, e0 = ((X[1] - X[0]) * (py - Y[0]) - (Y[1] - Y[0]) * (px - X[0])) * A2, e1 = ((X[2] - X[1]) * (py - Y[1]) - (Y[2] - Y[1]) * (px - X[1])) * A2, e2 = ((X[0] - X[2]) * (py - Y[2]) - (Y[0] - Y[2]) * (px - X[2])) * A2;
        if (e0 >= 0 && e1 >= 0 && e2 >= 0) { m[y * LW + x] = 1; any = true; } } }
    }
  }
  if (!any) return null;
  const R = kp ? 2 : 1, out = kp ? (F.vk2 ||= new Float32Array(LW * LH)) : (F.vs2 ||= new Float32Array(LW * LH)), k = (kp ? HANGAR_LOOK.keyShadow : HANGAR_LOOK.vehShadow) / ((2 * R + 1) * (2 * R + 1));
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
    let sum = 0; for (let dy = -R; dy <= R; dy++) { const yy = Math.min(LH - 1, Math.max(0, y + dy)) * LW; for (let dx = -R; dx <= R; dx++) sum += m[yy + Math.min(LW - 1, Math.max(0, x + dx))]; }
    out[y * LW + x] = sum * k;
  }
  return out;
}
export function emboss(d, nd, k) {
  for (let i = 0; i < d.length; i += 4) { const s = Math.max(0.2, 1 + k * ((nd[i + 1] / 255) * 2 - 1) + 0.25 * k * ((nd[i + 2] / 255) * 2 - 1.8)); d[i] = Math.min(255, d[i] * s); d[i + 1] = Math.min(255, d[i + 1] * s); d[i + 2] = Math.min(255, d[i + 2] * s); }
}
export function skin(S, H, R, W) {
  const o = new Uint8ClampedArray(S * S * 4), n = makeNoise(5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, a = (x / S) * Math.PI * 2, b = (y / S) * Math.PI * 2;
    const g = n.fbm(Math.cos(a) * 1.3 + 7, Math.sin(a) * 1.3 + Math.cos(b) * 1.1, 4) * 0.5 + n.fbm(Math.sin(b) * 2.2 + 3, Math.cos(b) * 2.2 + Math.sin(a) * 0.8, 3) * 0.5;
    o[i] = H[i]; o[i + 1] = Math.min(255, Math.max(0, R[i] * (0.92 + g * 0.25))); o[i + 2] = W[i + 2]; o[i + 3] = 255;
  }
  return o;
}
const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export function grain(d, dr, seed, a, b) { const R3 = rnd(seed); for (let i = 0; i < d.length; i += 4) { const n = (R3() - 0.5) * a; d[i] += n; d[i + 1] += n; d[i + 2] += n; dr[i + 1] += (R3() - 0.5) * b; } }
