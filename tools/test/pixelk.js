// Node suite: the pictures worked out texel by texel in compiled code (kern/pixel.cpp, src/pixelK.js) against the JavaScript they
// were (tools/test/ref/pixel.js): the hangar floor's light at several hours, with a vehicle's shadows from the sun and the lamp,
// its walls' relief, the aircraft skin's detail and noise by the point. A level in 255 apart at most (single precision); the
// skin two, a texel in a thousand (its grime is taken at every fourth texel).
import * as THREE from 'three';
import { FloorLight, embossK, grainK, noisesK, skinK } from '../../src/pixelK.js';
import { makeNoise } from '../../src/noise.js';
import { HW, HD, EAVE, RIDGE } from '../../src/hangarEnv.js';
import { HANGAR_LOOK, floorHour } from '../../src/gfx/layers/hangar.js';
import * as R from './ref/pixel.js';

export const nodeSuite = { files: ['kern/pixel.cpp', 'kern/mem.h', 'kern/noise.h', 'kern/common.h', 'vendor/kern/pixel.js', 'src/pixelK.js', 'src/kernMod.js', 'src/noise.js', 'src/hangarEnv.js', 'src/gfx/layers/hangar.js', 'tools/bake/pictures/skin.js', 'tools/test/ref/pixel.js', 'tools/test/pixelk.js'], headless: true };
export function cases() { return [{ id: 'pixels', cost: 3 }]; }

const far = (A, B, C = 1) => { if (A.length !== B.length) return { m: Infinity, n: 0 }; let m = 0, n = 0; for (let i = 0; i < A.length; i += C) { const d = Math.abs(A[i] - B[i]); if (d) n++; if (d > m) m = d; } return { m, n }; };
export async function runCase() {
  const out = [], t = (name, d, most = 1, extra = '') => out.push({ name, ok: d.m <= most, why: d.m <= most ? extra : `${d.m} apart at most, ${d.n} differ` });
  let q = 5; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, { LW, LH } = R, n = LW * LH;
  const bytes = (len, f) => { const a = new Uint8ClampedArray(len); for (let i = 0; i < len; i++) a[i] = f(i); return a; }, lamps = bytes(n * 4, (i) => 90 + 80 * Math.sin(i / 9000) + (i & 3) * 12), ao = bytes(n * 4, (i) => 255 - 120 * Math.max(0, Math.sin((i >> 2) / 5000)));
  const key = new THREE.SpotLight(0xffe2c0, 900, 0, 0.7, 0.6); key.position.set(4, 14, 6); key.target.position.set(0, 0, 0); const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x40382c, 0.8), sun = new THREE.DirectionalLight(0xfff0dd, 3);
  const E = { key, hemi, sun, floorMat: { lightMapIntensity: 1.2 } }, body = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16)), wing = new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 2).toNonIndexed()); body.position.set(1, 3, 2); wing.position.y = 3; wing.rotation.y = 0.4;
  const H = { designGroup: new THREE.Group().add(body, wing) }, L = new FloorLight({ HW, HD, EAVE, RIDGE, door: [R.DOOR.x0, R.DOOR.x1, R.DOOR.h], skylights: R.SKYLIGHTS.flat() }, LW, LH);
  for (const [name, p] of [['morning', [-3, 1.5, -6]], ['noon', [0.4, 9, 1.2]], ['a sun square to the hall', [5, 6, 0]], ['afternoon', [5, 4, -2]], ['night', null]]) {
    sun.visible = !!p; sun.position.set(...(p || [0, -1, 0])); const F = {}, s = p ? sun.position.clone().normalize() : null, A = new Uint8ClampedArray(n * 4);
    R.floorHour(E, lamps, F); L.hour(floorHour(E), lamps); L.begin(0); L.begin(1); R.floorLight(F, ao, A); t(`the floor, ${name}`, far(L.bytes(ao), A));
    F.vs = R.vehicleShadow(H, s, F); F.vk = R.vehicleShadow(H, null, F, key.position); H.designGroup.updateMatrixWorld(true);
    for (const k of p ? [0, 1] : [1]) { L.begin(k); for (const o of [body, wing]) L.cast(k, o.geometry.attributes.position.array, o.geometry.index?.array, o.matrixWorld.elements); L.end(k, k ? 2 : 1, k ? HANGAR_LOOK.keyShadow : HANGAR_LOOK.vehShadow); }
    const B = L.bytes(ao).slice(), plain = far(A, B).n; R.floorLight(F, ao, A); t(`its shadows, ${name}`, plain > 1000 ? far(B, A) : { m: Infinity, n: plain });
  }
  { const w = 256, nrm = bytes(w * w * 4, () => 60 + rnd() * 195), d = bytes(w * w * 4, () => rnd() * 255), e = d.slice(); embossK(d, nrm, 0.55); R.emboss(e, nrm, 0.55); t("the walls' relief", far(d, e)); }
  { const s = 1024, P = [0, 1, 2].map(() => bytes(s * s * 4, () => rnd() * 255)), A = skinK(s, ...P), B = R.skin(s, ...P); let two = 0; for (let i = 1; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) > 1) two++; t("the skin's detail", far(A, B), 2); t('its texels two levels off', { m: two, n: two }, s * s / 1000, `${two}`); }
  { const d = bytes(1 << 18, () => rnd() * 255), r = bytes(1 << 18, () => rnd() * 255), e = d.slice(), f = r.slice(); grainK(d, r, 77, 9, 14); R.grain(e, f, 77, 9, 14); t("the cockpit panel's grain", far(d, e), 0); t('its roughness', far(r, f), 0); }
  { const X = Float64Array.from({ length: 5000 }, () => rnd() * 90 - 45), Y = X.map(() => rnd() * 90 - 45), N = makeNoise(9); t('noise by the point', far(noisesK(9, 4, X, Y), X.map((x, i) => N.fbm(x, Y[i], 4))), 0); }
  return out;
}
