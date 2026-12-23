// The materials the parts kept as models are painted with, besides materials.js's and planeMaterials.js's: each has a name the model file knows it by (named.js).
// Here, and not with whatever draws with them too, so that partModels.js has them all before it is asked for a part.
import * as THREE from 'three';
import { PM } from './planeMaterials.js';
import { FOG } from './shaders.js';
import { named } from './named.js';

const kind = (k, m) => { m.userData.cabKind = k; return m; }; // (cabKit.js surfaceKind)
export const knobby = named('car.knobby', () => new THREE.MeshStandardMaterial({ color: 0x1c1c1e, metalness: 0, roughness: 0.93 }));
export const rimPaint = named('car.rimPaint', (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.75, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.1 }));
export const cabinLining = named('car.cabinLining', (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.BackSide })); // (a body's inside, seen through its windows)
export const tubePaint = named('car.tubePaint', (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.35, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
export const heliShellM = named('car.heliShell', () => kind('gel', new THREE.MeshStandardMaterial({ color: 0x6a6e76, metalness: 0.05, roughness: 0.45 }))); // the seat backs' moulded shells
export const gel = named('boat.gel', (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.08 }));
// Procedural surface relief from the object-space position (no UVs needed): marine vinyl grain, non-skid diamonds
const RELIEF = /* glsl */`
  varying vec3 vRelP;
  float rH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float rN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(rH(i), rH(i + vec3(1,0,0)), f.x), mix(rH(i + vec3(0,1,0)), rH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(rH(i + vec3(0,0,1)), rH(i + vec3(1,0,1)), f.x), mix(rH(i + vec3(0,1,1)), rH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 rBump(vec3 n, vec3 vp, float h, float k) { vec3 dpx = dFdx(vp), dpy = dFdy(vp); float dhx = dFdx(h), dhy = dFdy(h);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1); return normalize(abs(det) * n - k * sign(det) * (dhx * r1 + dhy * r2)); }`;
function relief(m, field, key) {
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, FOG); // (the shared height fog's uniforms, shaders.js: without them a material is drawn unhazed)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRelP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRelP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + RELIEF).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ ${field} normal = rBump(normal, -vViewPosition, h, k); }`);
  };
  m.customProgramCacheKey = () => 'relief-' + key; return m;
}
export const nonSkid = named('boat.nonSkid', (c) => relief(new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.82 }),
  'vec2 q = vRelP.xz * 55.0; vec2 dq = abs(fract(vec2(q.x + q.y, q.x - q.y) * 0.5) - 0.5); float fw = clamp(length(fwidth(vRelP)) * 60.0, 0.0, 1.0); float h = mix(smoothstep(0.32, 0.18, max(dq.x, dq.y)), 0.0, fw) * 0.8 + (rN(vRelP * 140.0) - 0.5) * 0.3; float k = 0.0009;', 'deck'));
// marine vinyl: a soft sheen, a little clearcoat and a fine leather grain
export const vinyl = named('boat.vinyl', (c) => relief(new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.42, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.4, 0.4, 0.4), clearcoat: 0.35, clearcoatRoughness: 0.35 }),
  'float h = (rN(vRelP * 320.0) - 0.5) * 0.6 + (rN(vRelP * 900.0) - 0.5) * 0.25; float k = 0.00035;', 'vinyl'));
export const carpetM = named('boat.carpet', () => relief(new THREE.MeshStandardMaterial({ color: 0x3b3e43, metalness: 0, roughness: 0.96 }), 'float h = (rN(vRelP * 700.0) - 0.5) * 0.8 + (rN(vRelP * 90.0) - 0.5) * 0.3; float k = 0.0007;', 'carpet'));
export const bronzeM = named('boat.bronze', () => new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 1, roughness: 0.3 }));
export const brassM = named('boat.brass', () => new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.25 }));
export const floorMat = named('boat.floorMat', () => kind('rubber', new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.9 })));
export const rubber = named('bike.rubber', () => new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0, roughness: 0.92 }));
export const plastic = named('bike.plastic', (c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.55 }));
export const framePaint = named('bike.framePaint', (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.35, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
export const anod = named('bike.anod', (c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.28 }));
export const gold = named('bike.gold', () => new THREE.MeshStandardMaterial({ color: 0xc8962a, metalness: 1, roughness: 0.22 }));
export const seatMat = named('bike.seatMat', () => new THREE.MeshStandardMaterial({ color: 0x17181a, metalness: 0, roughness: 0.78 }));
export const glass = named('bike.glass', () => new THREE.MeshPhysicalMaterial({ color: 0x3a4652, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.35, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
// polished reflector (seen from inside a lamp bowl): mirror metal on both faces
export const mirrorMat = named('detail.mirrorMat', () => new THREE.MeshStandardMaterial({ color: 0xf4f6f8, metalness: 1, roughness: 0.06, side: THREE.DoubleSide }));
// padded leather (cockpit coamings, cushions)
export const leatherMat = named('detail.leatherMat', (c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.62 }), 0x4a2e1c);
// the cover glass: the canopy's, front faces only (a dome seen from outside; the canopy's two-sided glass is drawn twice,
// back faces then front, #434)
export const landLensMat = named('detail.landLensMat', () => { const c = PM.canopy(0x8fa4b4), m = c.clone(); m.onBeforeCompile = c.onBeforeCompile; m.customProgramCacheKey = c.customProgramCacheKey; m.side = THREE.FrontSide; return m; });
// coloured glass over the lamp: tinted, glossy, a little self-lit so it reads as a lit lens by day (cloned per light: the
// assembly pass sets each one's colour)
export const navLensMat = named('detail.navLensMat', () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.86, depthWrite: false }));
// behind a capsule's windows
export const liner = named('capsule.liner', () => new THREE.MeshStandardMaterial({ color: 0x2c2f34, roughness: 0.9, side: THREE.BackSide }));
// flight-deck windows: the canopy glass, darker and less mirror-like (at the low angles you see them from, the bubble
// canopy glass turned the windscreen milky white)
export const flightDeckGlass = named('detail.flightDeckGlass', () => { const c = PM.canopy(0x1c2a36), m = c.clone(); Object.assign(m, { opacity: 0.45, envMapIntensity: 0.55, color: new THREE.Color(0x0f171e) });
  m.onBeforeCompile = c.onBeforeCompile; m.customProgramCacheKey = c.customProgramCacheKey; return m; });
// a plain paint of a part made in a 3D tool (tools/models/made.mjs)
export const madePaint = named('made.paint', (color, metalness, roughness, opacity, both) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}), side: both ? THREE.DoubleSide : THREE.FrontSide }));
