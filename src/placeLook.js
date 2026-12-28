// The looks of a place's aerial-photo ground (kern/looks.h LOOKS), and the shaders' numbers of its rock.
import * as THREE from 'three';
import { ROCK_N } from './shaders.js';
import { LOOKS } from './placeK.js';

const NONE = {};
export function placeLook(id) { return LOOKS[id] || NONE; }

// shaders.js rockBands' uniforms for place loc (rockK.w 0: none)
export function rockUniforms(loc) {
  const r = placeLook(loc.id).rock, band = Array.from({ length: ROCK_N }, () => new THREE.Vector4(0, 0, 0, 1e5)), k = new THREE.Vector4(0, 0, 0, 0), rim = new THREE.Vector4(1, 1, 1, 0), cliff = new THREE.Vector4(10, 0, 0, 0), opt = new THREE.Vector4(0.4, 0.03, 0.3, 0);
  if (r) {
    r.bands.slice(0, ROCK_N).forEach(([h, hex], i) => { const c = new THREE.Color(hex); band[i].set(c.r, c.g, c.b, h); }); // (THREE.Color from hex: linear, as the photo's colour in the shader)
    const [nx, nz, c0] = fitPlane(r.tilt); k.set(nx, nz, c0, r.amount); // (the shader: y - dot(p.xz, k.xy) - k.z)
    if (r.cliff) cliff.set(r.cliff.cycle, r.cliff.ledge, r.cliff.joint, r.cliff.bed);
    if (r.steep) opt.set(r.bench ?? 0.4, r.steep[0], r.steep[1], 0);
    if (r.rim) { const c = new THREE.Color(r.rim.colour), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; const d = (r.rim.dim ?? 1) / l; rim.set(c.r * d, c.g * d, c.b * d, r.rim.mix); }
  }
  const F = r?.face || {}, shd = new THREE.Vector4(...(F.shade || [0.46, 0.4, 0.42]), F.shade ? 1 : 0), lit = new THREE.Vector4(...(F.lit || [1.08, 1.0, 0.94]), F.streak || 0);
  const veg = F.veg ? new THREE.Vector4(...new THREE.Color(F.veg[0]).toArray(), F.veg[1]) : new THREE.Vector4(0, 0, 0, 0), face = new THREE.Vector4(F.beds || 0, F.rust || 0, F.irregular || 0, 0);
  const rel = r?.relief ? new THREE.Vector4(1 / r.relief.tile, r.relief.strength, r.relief.far, r.relief.stone) : new THREE.Vector4(0, 0, 0, 0);
  opt.w = band[ROCK_N - 1].w; face.w = band[1].w; /* (from what height the last and the second are: kern/placeSoil.h rockOf) */
  return { rockRel: { value: rel }, rockBand: { value: band }, rockK: { value: k }, rockSun: { value: new THREE.Vector4(0, 1, 0, 0) }, rockRim: { value: rim }, rockCliff: { value: cliff }, rockOpt: { value: opt }, rockShd: { value: shd }, rockLit: { value: lit }, rockVeg: { value: veg }, rockFace: { value: face } }; // (rockSun: World.groundWB)
}

// dy = a x + b z + c through the points [x, z, dy] (least squares; one point: level, two: along the line between them)
export function fitPlane(pts) {
  const n = pts.length, mx = pts.reduce((s, q) => s + q[0], 0) / n, mz = pts.reduce((s, q) => s + q[1], 0) / n, my = pts.reduce((s, q) => s + q[2], 0) / n;
  let xx = 0, xz = 0, zz = 0, xy = 0, zy = 0;
  for (const [x, z, y] of pts) { const X = x - mx, Z = z - mz, Y = y - my; xx += X * X; xz += X * Z; zz += Z * Z; xy += X * Y; zy += Z * Y; }
  const det = xx * zz - xz * xz; let a = 0, b = 0;
  if (Math.abs(det) > 1e-6 * (xx * zz + 1)) { a = (xy * zz - zy * xz) / det; b = (zy * xx - xy * xz) / det; } else if (xx + zz > 0) { a = xy / (xx + zz); b = zy / (xx + zz); } // (in a line: the slope along it)
  return [a, b, my - a * mx - b * mz];
}
