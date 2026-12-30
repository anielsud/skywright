// The materials the parts kept as models are painted with, besides materials.js's and planeMaterials.js's: each has a name the model file knows it by (named.js).
// Here, and not with whatever draws with them too, so that partModels.js has them all before it is asked for a part.
import * as THREE from 'three';
import { PM } from './planeMaterials.js';
import { named } from './named.js';
import { copyLook, setLook } from './matLook.js';
import { carData, carPicture } from './roadCar.js';
import { picture } from './pictures.js';

const kind = (k, m) => { m.userData.cabKind = k; return m; }; // (cabKit.js surfaceKind)
export const knobby = named('car.knobby', () => new THREE.MeshStandardMaterial({ color: 0x1c1c1e, metalness: 0, roughness: 0.93 }));
export const rimPaint = named('car.rimPaint', (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.75, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.1 }));
// a street car's windows: tinted from outside; whoever drives sees out through them clear
export const roadCarGlass = named('roadcar.glass', () => { const c = PM.canopy(0x1c2a36), m = c.clone(); copyLook(m, c); return Object.assign(m, { side: THREE.FrontSide, opacity: 0.5, envMapIntensity: 0.55, color: new THREE.Color(0x0f171e) }); });
// a street car's outside, in its own colour (roadCar.js)
export const roadCarBody = named('roadcar.body', (color, car) => { const how = picture(carData(car), { anisotropy: 4 }); return new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 1, map: picture(carPicture(car, color), { srgb: true, anisotropy: 4 }), roughnessMap: how, metalnessMap: how }); });
export const cabinLining = named('car.cabinLining', (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.BackSide })); // (a body's inside, seen through its windows)
export const tubePaint = named('car.tubePaint', (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.35, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
export const heliShellM = named('car.heliShell', () => kind('gel', new THREE.MeshStandardMaterial({ color: 0x6a6e76, metalness: 0.05, roughness: 0.45 }))); // the seat backs' moulded shells
export const gel = named('boat.gel', (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.08 }));
// Procedural surface relief from the object-space position (no UVs needed), drawn by vehicle_low.mat's kinds 4-6
function relief(m, key, boatK) {
  setLook(m, 'relief-' + key, [], { relief: true, boatK });
  return m;
}
export const nonSkid = named('boat.nonSkid', (c) => relief(new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.82 }), 'deck', 4));
// marine vinyl: a soft sheen, a little clearcoat and a fine leather grain
export const vinyl = named('boat.vinyl', (c) => relief(new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.42, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.4, 0.4, 0.4), clearcoat: 0.35, clearcoatRoughness: 0.35 }), 'vinyl', 5));
export const carpetM = named('boat.carpet', () => relief(new THREE.MeshStandardMaterial({ color: 0x3b3e43, metalness: 0, roughness: 0.96 }), 'carpet', 6));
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
export const landLensMat = named('detail.landLensMat', () => { const c = PM.canopy(0x8fa4b4), m = c.clone(); copyLook(m, c); m.side = THREE.FrontSide; return m; });
// coloured glass over the lamp: tinted, glossy, a little self-lit so it reads as a lit lens by day (cloned per light: the
// assembly pass sets each one's colour)
export const navLensMat = named('detail.navLensMat', () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.86, depthWrite: false }));
// ---------- a crew capsule's cabin (tools/models/parts/capsule.mjs) ----------
// Inside a closed cabin the sky's reflection light would light every wall evenly (it reads as more sky): the cabin
// materials take little of it, a faint glow of their own (no extra lights: the flight's light set is fixed) and
// the sun only through the windows (the wall casts shadows).
const cabin = (o) => Object.assign(new THREE.MeshStandardMaterial({ roughness: 0.85, envMapIntensity: 0.2, ...o }));
export const cabinPad = named('capsule.padMat', () => cabin({ color: 0xaeb3ba, map: picture('capsule-quilt', { srgb: true, repeat: [4, 4], anisotropy: 4 }), emissive: 0x15171a, side: THREE.BackSide })); // quilted cabin wall
export const cabinWall = named('capsule.wallMat', () => cabin({ color: 0x8c929a, emissive: 0x111215 }));
export const cabinRib = named('capsule.ribMat', () => cabin({ color: 0x4a4f57, roughness: 0.55, metalness: 0.4 }));
export const cabinDeck = named('capsule.floorMat', () => cabin({ color: 0x3a3e45, roughness: 0.9 }));
export const cabinPanel = named('capsule.panelMat', () => cabin({ color: 0x2b2f36, roughness: 0.6, metalness: 0.2, emissive: 0x0a0b0d, envMapIntensity: 0.4 }));
export const cabinScreen = named('capsule.screenMat', (k) => { const t = picture(`capsule-screen${k}`, { srgb: true }); return new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.25, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.1 }); });
export const cabinKnob = named('capsule.knobMat', (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: 0.35 }));
export const cabinSeat = named('capsule.seatMat', () => cabin({ color: 0x3b4450, roughness: 0.9, emissive: 0x0b0d10 }));
export const cabinGlass = named('capsule.glassIn', () => new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, roughness: 0.05, transparent: true, opacity: 0.12, depthWrite: false }));
// behind a capsule's windows
export const liner = named('capsule.liner', () => new THREE.MeshStandardMaterial({ color: 0x2c2f34, roughness: 0.9, side: THREE.BackSide }));
// flight-deck windows: the canopy glass, darker and less mirror-like (at the low angles you see them from, the bubble
// canopy glass turned the windscreen milky white)
export const flightDeckGlass = named('detail.flightDeckGlass', () => { const c = PM.canopy(0x1c2a36), m = c.clone(); Object.assign(m, { opacity: 0.45, envMapIntensity: 0.55, color: new THREE.Color(0x0f171e) });
  copyLook(m, c); return m; });
// a plain paint of a part made in a 3D tool (asked for by its name: tools/models/made.mjs)
named('made.paint', (color, metalness, roughness, opacity, both) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}), side: both ? THREE.DoubleSide : THREE.FrontSide }));
