// The bubble canopy's cockpit: its materials and its panel's picture, by name for the model (partModels.js; what is built
// with them: tools/models/parts/bubble.mjs), and what waits for the body it is seated on: fitTub(), its consoles and side
// panels fitted to the tub (kern/build/joins.h).
import * as THREE from 'three';
import { M } from './materials.js';
import { RELIEF_K } from './materialMerge.js';
import { V, pipe } from './partDetail.js';
import { FOG } from './shaders.js';
import { named } from './named.js';
import { picture } from './pictures.js';
import { setLook } from './matLook.js';

// the glass (partDetail's dome: half-axes across, up, along)
export const A = 0.45, C = 0.425, BB = 1.0;
export const dk = (z) => Math.sqrt(Math.max(0, 1 - (z / BB) ** 2));

// ---------- materials ----------
// procedural relief from the object-space position (no uvs), drawn by the render core (vehicle_low.mat): kind K, 0 leather,
// 1 moulded interior, 2 coaming cloth, 3 carpet (materialMerge.js keeps it per vertex, so relief materials share a draw)
function relief(m, K) { RELIEF_K.set(m, K); return setLook(m, 'relief2-bub', [FOG, { uRelK: { value: K } }], { relief: true }); }
// saddle-tan leather: a fine grain, and horizontal channels sewn every 3.8 cm (tuck and roll: on the side panels and
// the seat back they read as pleats; on the flat cushion tops they don't show)
// stitched leather: grain, sewn channels with a row of light thread stitches either side of each seam, the hide's colour
// and sheen varying patch to patch, darker down in the seams
export const leather = named('bubble.leather', () => relief(new THREE.MeshStandardMaterial({ color: 0x7d5234, metalness: 0, roughness: 0.55 }), 0));
// moulded / powder-coated interior parts (consoles, the firewall, the seat shell, the panel's back): a fine grain, the
// colour and sheen drifting across the part, darker the deeper it is in the tub (baked occlusion)
export const interior = named('bubble.interior', () => relief(new THREE.MeshStandardMaterial({ color: 0x34373c, metalness: 0.05, roughness: 0.62 }), 1));
// the glareshield's anti-glare coaming fabric: a woven cloth, near black, dead matte
export const coaming = named('bubble.coaming', () => relief(new THREE.MeshStandardMaterial({ color: 0x18191b, metalness: 0, roughness: 0.95 }), 2));
// carpet (floor, kick panels, baggage floor): a dense pile, darker towards the walls and down in the footwell
export const carpet = named('bubble.carpet', () => relief(new THREE.MeshStandardMaterial({ color: 0x3a3c40, metalness: 0, roughness: 0.97 }), 3));

// ---------- the panel atlas ----------
// One 2048 x 1024 texture: the panel face in the top 923 rows (panel x -0.37..0.37, y -0.15..0.18 in its own frame),
// a strip of cells under it (solid colours for knobs and handles, the compass card, the fuel selector and trim
// placards, the throttle quadrant's plate). The screens and displays glow (the emissive map).
export const TW = 2048, TH = 1024, PX0 = -0.37, PX1 = 0.37, PY0 = -0.15, PY1 = 0.18, PH = 923;
export const pX = (x) => ((x - PX0) / (PX1 - PX0)) * TW, pY = (y) => ((PY1 - y) / (PY1 - PY0)) * PH, pS = TW / (PX1 - PX0);
export const CELLS = { red: 0, blue: 1, white: 2, yellow: 3, black: 4, green: 5, compass: 6, fuel: 7, trim: 8, quad: 9, chrome: 12, lamp: 13 }; // (quad is 3 cells wide; lamp: white, lit in the glow map too)
export const cellRect = (i, w = 1) => [i * 100 + 6, PH + 8, (i + w) * 100 - 6, TH - 6];
// the instruments (panel frame, metres): centre, face radius, kind
export const GAUGES = [
  ...[['asi', -0.285, 0.085], ['ai', -0.205, 0.085], ['alt', -0.125, 0.085], ['tc', -0.285, 0.005], ['dg', -0.205, 0.005], ['vsi', -0.125, 0.005]].map(([k, x, y]) => ({ k, x, y, r: 0.031 })),
  { k: 'tach', x: 0.145, y: 0.08, r: 0.027 }, { k: 'map', x: 0.215, y: 0.08, r: 0.027 }, { k: 'g', x: 0.283, y: 0.072, r: 0.022 },
  ...[['oilT', 0.14, 0.012], ['oilP', 0.19, 0.012], ['cht', 0.24, 0.012], ['fuelL', 0.14, -0.042], ['fuelR', 0.19, -0.042], ['amp', 0.24, -0.042]].map(([k, x, y]) => ({ k, x, y, r: 0.018 })),
  { k: 'xpdr', x: 0.288, y: -0.038, r: 0.02 },
];
export const SCREEN = { x0: -0.07, x1: 0.09, y0: -0.025, y1: 0.105 }, RADIO = { x0: -0.07, x1: 0.09, y0: -0.095, y1: -0.054 };
export const TOGGLES = [['MASTER', -0.215], ['ALT', -0.185], ['PUMP', -0.155], ['NAV', -0.125], ['STROBE', -0.095], ['LAND', -0.065], ['AVION', 0.105]].map(([t, x]) => ({ t, x, y: -0.11 }));
export const KNOBS = [['PROP', -0.025, 'blue'], ['MIX', 0.02, 'red'], ['CARB', 0.065, 'white']].map(([t, x, c]) => ({ t, x, y: -0.115, c }));
export const BREAKERS = [5, 10, 5, 5, 10, 15].map((a, i) => ({ a, x: 0.135 + i * 0.029, y: -0.1 }));
export const KEY = { x: -0.265, y: -0.11 }, ANN = [['VOLTS', -0.03, '#e0412b', 'off'], ['FUEL P', 0.01, '#f0a020', 'off'], ['STALL', 0.05, '#e0412b', 'stall']];
// the annunciators' lit faces, painted in the atlas's top left corner (outside the panel's arched top), and the gear's
// three greens under the vertical speed indicator (a retractable's down-and-locked lights: lit with fixed gear too)
export const ANN_LIT = (i) => [4, 4 + i * 36], GEAR = { x: -0.128, y: -0.056, r: 0.0042, at: [[0, 0.007], [-0.009, -0.005], [0.009, -0.005]] };
// the dials (as painted, and as their needles read them): v from v0 to v1 over the canvas angles a0..a1
export const T0 = -Math.PI / 2;
export const DIAL = {
  asi: { v0: 40, v1: 200, a0: T0 + 0.35, a1: T0 + 2 * Math.PI - 0.35, major: 20, minor: 5, bands: [[50, 100, '#f2f2ee', 0.74, 0.06], [60, 145, '#2fa84f'], [145, 180, '#f2c300'], [179, 182, '#e0412b', 0.86, 0.2]], title: 'AIRSPEED', sub: 'KNOTS' },
  vsi: { v0: -20, v1: 20, a0: Math.PI * 0.03 + 0.001, a1: Math.PI * 1.97, major: 5, minor: 1, label: (v) => Math.abs(v), title: 'VERT SPEED', sub: '100 FT/MIN' }, // (0 at 9 o'clock, climb up over the top)
  tach: { v0: 0, v1: 35, a0: T0 - 2.2, a1: T0 + 2.2, major: 5, minor: 1, bands: [[20, 27, '#2fa84f'], [26.8, 27.4, '#e0412b', 0.86, 0.2]], title: 'RPM', sub: 'X 100' },
  map: { v0: 10, v1: 35, a0: T0 - 2.2, a1: T0 + 2.2, major: 5, minor: 1, bands: [[15, 29, '#2fa84f'], [29, 29.6, '#e0412b', 0.86, 0.2]], title: 'MAN PRESS', sub: 'IN HG' },
  g: { v0: -5, v1: 10, a0: T0 - 2.6, a1: T0 + 2.6, major: 5, minor: 1, bands: [[-3, 6, '#2fa84f'], [6, 10, '#e0412b'], [-5, -3, '#e0412b']], title: 'G UNITS' },
};
export const SMALL = { a0: T0 - 1.0, a1: T0 + 1.0, src: { oilT: 'oilT', oilP: 'oilP', cht: 'cht', fuelL: 'fuelL', fuelR: 'fuelR', amp: 'amp' } };

export const atlas = named('bubble.atlas', () => { const map = picture('bubble-colour', { srgb: true, anisotropy: 4 }), glow = picture('bubble-glow', { srgb: true, anisotropy: 4 }), rough = picture('bubble-rough', { anisotropy: 4 }); return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, roughnessMap: rough, emissive: 0xffffff, emissiveIntensity: 0.75, metalness: 0.1, roughness: 1 }); });

// ---------- small shapes ----------
// a grid of points (rows x cols) as a surface; flipped if its normal at the middle points away from `toward`
export function grid(P, toward) {
  const R = P.length, Cc = P[0].length, pos = [], idx = [];
  for (const r of P) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < Cc - 1; j++) { const a = i * Cc + j, b = a + 1, c = a + Cc + 1, d = a + Cc; idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const i0 = Math.floor((R - 1) / 2), j0 = Math.floor((Cc - 1) / 2), a = P[i0][j0], b = P[i0][j0 + 1], c = P[i0 + 1][j0 + 1];
  if (toward && b.clone().sub(a).cross(c.clone().sub(a)).dot(toward(a)) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

export const CON = { x0: 0.28, top: -0.385, z0: -0.3, z1: 0.46 }; // the side consoles
// ---------- the walls the canopy's tub ended up with ----------
// rings: the seam's tub rings (top first) in the cockpit's frame. x(s, y, z): the wall's distance from the centre line
// on side s at that height (the wall goes straight up above the top ring); top(s, z): the top ring's height there.
function tubWalls(rings) {
  const side = (s) => rings.map((r) => r.filter((p) => p.x * s > 0.02).map((p) => [p.z, Math.abs(p.x), p.y]).sort((a, b) => a[0] - b[0]));
  const S = { 1: side(1), [-1]: side(-1) };
  // the tub's floor: a fan from the bottom ring's centroid to its points (ringLoft's cap)
  const R2 = rings.at(-1), cF = R2.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / R2.length);
  const atZ = (L, z) => {
    if (!L.length) return null; if (z <= L[0][0]) return L[0]; if (z >= L.at(-1)[0]) return L.at(-1);
    let lo = 1, hi = L.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][0] >= z) hi = m; else lo = m + 1; }
    const a = L[lo - 1], b = L[lo], t = (z - a[0]) / (b[0] - a[0] || 1); return [z, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  const AT = { 1: new Map(), [-1]: new Map() }, at = (s, z) => { let P = AT[s].get(z); if (!P) AT[s].set(z, (P = S[s].map((L) => atZ(L, z)).filter(Boolean))); return P; }; // (each ring's point at z: asked for whole columns)
  return {
    top: (s, z) => atZ(S[s][0], z)?.[2] ?? 0,
    floor(x, z) { // its height under (x, z), or -Infinity outside it
      for (let i = 0; i < R2.length; i++) {
        const a = R2[i], b = R2[(i + 1) % R2.length], d = (b.z - cF.z) * (a.x - cF.x) - (b.x - cF.x) * (a.z - cF.z); if (Math.abs(d) < 1e-9) continue;
        const u = ((b.z - cF.z) * (x - cF.x) - (b.x - cF.x) * (z - cF.z)) / d, v = ((cF.z - a.z) * (x - cF.x) + (a.x - cF.x) * (z - cF.z)) / d;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return cF.y + u * (a.y - cF.y) + v * (b.y - cF.y);
      }
      return -Infinity;
    },
    x(s, y, z) {
      const P = at(s, z); if (!P.length) return A * dk(z);
      if (y >= P[0][2]) return P[0][1];
      for (let k = 1; k < P.length; k++) if (y >= P[k][2]) { const t = (y - P[k][2]) / (P[k - 1][2] - P[k][2] || 1); return P[k][1] + (P[k - 1][1] - P[k][1]) * t; }
      return P.at(-1)[1];
    },
  };
}

// ---------- the cockpit ----------
// Once the canopy is seated (kern/build/joins.h: the tub's rings, in the cockpit's frame): the consoles pressed onto the walls, the
// leather side panels under an aluminium canopy rail, the ribbed floor mat. Returns [geometry, material] to add.
export function fitTub(g, rings) {
  const { hi } = g.userData.tubFit, LT = leather();
  const W = tubWalls(rings), out = [];
  for (const m of g.userData.hug || []) { // consoles: outer vertices onto the wall (2 mm off it), never past their inner face
    const p = m.geometry.attributes.position;
    const lo = m.userData.hugMin ?? CON.x0 + 0.012;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), s = x < 0 ? -1 : 1, ax = Math.abs(x); if (ax < lo) continue; const w = Math.max(lo, W.x(s, p.getY(i), p.getZ(i)) - 0.002); if (ax > w) p.setX(i, s * w); }
    p.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
  }
  const ZS = 26, z0 = -0.47, z1 = 0.76, yb = CON.top - 0.01, yF = -0.668, flo = (x, z) => Math.max(yF, W.floor(x, z) + 0.012);
  for (const s of [-1, 1]) {
    const rows = [], rail = [];
    for (let j = 0; j <= ZS; j++) {
      const z = z0 + (z1 - z0) * (j / ZS), yt = W.top(s, z) - 0.014, r = [];
      for (let i = 0; i <= 6; i++) { const y = yt + (yb - yt) * (i / 6); r.push(V(s * (W.x(s, y, z) - 0.005), y, z)); }
      rows.push(r); rail.push(V(s * (W.x(s, yt + 0.004, z) - 0.012), yt + 0.002, z));
    }
    out.push([grid(rows, (p) => V(-p.x, 0, 0)), LT]);
    const low = []; // carpeted kick panels below it, down to the floor (behind the consoles where they are)
    for (let j = 0; j <= ZS; j++) { const z = -0.56 + (z1 + 0.56) * (j / ZS), r = []; for (let i = 0; i <= 3; i++) { const y0 = flo(s * (W.x(s, yb, z) - 0.03), z), y = yb + 0.004 + (y0 - yb - 0.004) * (i / 3); r.push(V(s * (W.x(s, y, z) - 0.006), y, z)); } low.push(r); }
    out.push([grid(low, (p) => V(-p.x, 0, 0)), carpet()]);
    out.push([pipe(rail, 0.0075, 6, hi ? 60 : 30), M.aluminum()]);
  }
  { const z = 0.76, yt = Math.min(W.top(1, z), W.top(-1, z)) - 0.014, rows = []; // the rear bulkhead behind the seat, upholstered
    for (let i = 0; i <= 6; i++) { const y = yt + (-0.7 - yt) * (i / 6), w = Math.min(W.x(1, y, z), W.x(-1, y, z)) - 0.005, r = []; for (let k = 0; k <= 8; k++) r.push(V(w * (k / 4 - 1), y, z)); rows.push(r); }
    if (yt > -0.5) out.push([grid(rows, () => V(0, 0, -1)), LT]); }
  { const rows = []; // the carpeted floor, wall to wall, from the firewall back under the seat to the bulkhead
    for (let j = 0; j <= 14; j++) { const z = -0.56 + 1.32 * (j / 14), yc = flo(0, z), w = Math.min(W.x(1, yc, z), W.x(-1, yc, z)) - 0.007, r = []; for (let i = 0; i <= 8; i++) { const x = w * (i / 4 - 1); r.push(V(x, flo(x, z), z)); } rows.push(r); }
    out.push([grid(rows, () => V(0, 1, 0)), carpet()]);
  }
  return out;
}
