// src/hangarFloor.js floorHour as it was before kern/hangar.h (tools/test/hangark.js).
import { HANGAR_LOOK } from '../../../src/hangarFloor.js';
export function floorHour(E) {
  const L = HANGAR_LOOK, key = E.key, hemi = E.hemi, sun = E.sun, sd = sun.position.clone().normalize(), up = sun.visible;
  const day = up ? Math.min(1, sun.intensity / 3.6) : 0, ff = L.floorFill * (1 - (1 - L.fillNight) * (1 - day)), ft = L.floorTint, kd = key.target.position.clone().sub(key.position).normalize();
  return { floorSun: L.floorSkySun, sun: [sd.x, sd.y, sd.z], up, keyAt: key.position.toArray(), keyDir: kd.toArray(), outer: Math.cos(key.angle), inner: Math.cos(key.angle * (1 - key.penumbra)), keyK: L.floorKey * key.intensity,
    amb: ['r', 'g', 'b'].map((c, i) => (hemi.color[c] * hemi.intensity + L.fill[i] * ff) * ft[i]), lamps: E.floorMat.lightMapIntensity ?? 1, sunC: ['r', 'g', 'b'].map((c) => sun.color[c] * sun.intensity * sd.y), keyC: key.color.toArray(), g: 1 / (Math.PI * L.floorGain) };
}
