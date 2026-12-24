// Bodies turned from a profile: cabins, tubes, pods and booms. (index.mjs: how these become models.)
import * as THREE from 'three';
import { revolve, riseOf, smoothProfile } from '../../../src/parts.js';
import { M } from '../../../src/materials.js';
import { PM } from '../../../src/planeMaterials.js';
import { cosmetic } from './kit.mjs';

export const MODELS = {};

// A patch of a body of revolution (same profile/squash/droop), floating a few mm above the skin, with 0..1 UVs:
// u from nose to tail, v from bottom to top. Used for registration letters on each side.
function bodyDecal(prof, { sx = 1, sy = 1, yOff = null, side = 1, at = 0.6, lift = 0.15, size = 0.4 }) {
  const rAt = (z) => { for (let i = 1; i < prof.length; i++) if (prof[i][0] >= z) { const a = prof[i - 1], b = prof[i]; return a[1] + (b[1] - a[1]) * ((z - a[0]) / (b[0] - a[0] || 1)); } return prof.at(-1)[1]; };
  const z0 = prof[0][0], zc = z0 + (prof.at(-1)[0] - z0) * at, rc = rAt(zc);
  const h = THREE.MathUtils.clamp(rc * size, 0.1, 0.9), len = h * 4, dTh = h / (rc * sy), thc = Math.PI / 2 - lift;
  const NZ = 16, NA = 4, pos = [], uv = [], idx = [];
  for (let k = 0; k <= NA; k++) for (let j = 0; j <= NZ; j++) {
    const z = zc + (j / NZ - 0.5) * len, r = rAt(z) * 1.006 + 0.004, th = side * (thc + dTh * (0.5 - k / NA));
    pos.push(Math.sin(th) * r * sx, Math.cos(th) * r * sy + (yOff ? yOff(z) : 0), z); uv.push(j / NZ, k / NA);
  }
  for (let k = 0; k < NA; k++) for (let j = 0; j < NZ; j++) {
    const a = k * (NZ + 1) + j, b = a + 1, c = a + NZ + 1, d = c + 1;
    if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function fuselage(profile, { color, sy = 1, sx = 1, windows = 0, yOff, segs = 36, reg = null }) {
  const g = new THREE.Group();
  const prof = smoothProfile(profile, 40);
  const skin = new THREE.Mesh(revolve(prof, { sy, sx, yOff, segs, cap: true }), PM.skin(color, windows)); g.add(skin);
  g.userData.body = { prof, sx, sy, rise: yOff ? riseOf(prof, yOff) : null, segs, skin }; // for kern/build/fitting.h: antennas, ports and lights placed on the skin; kern/build/joins.h reshapes the skin
  if (reg) for (const side of [1, -1]) { const m = cosmetic(new THREE.Mesh(bodyDecal(prof, { sx, sy, yOff, side, ...reg }), PM.reg(reg.text, color))); m.userData.decal = true; g.add(m); }
  return g;
}

MODELS.fus_light = (c) => fuselage([[-3.0, 0.0], [-3.0, 0.5], [-2.6, 0.62], [-1.2, 0.7], [0.4, 0.66], [2.2, 0.4], [3.8, 0.18], [4.4, 0.05]], { color: c, sy: 1.18, reg: { text: 'N172SW', at: 0.66, lift: 0.1, size: 0.42 } });
MODELS.fus_sport = (c) => fuselage([[-2.4, 0.0], [-2.4, 0.42], [-1.6, 0.48], [0, 0.46], [1.6, 0.28], [3.2, 0.1], [3.5, 0.03]], { color: c, sy: 1.15, reg: { text: 'N360SW', at: 0.62, lift: 0.1, size: 0.42 } });
MODELS.fus_fighter = (c) => {
    const g = fuselage([[-6.5, 0.0], [-5.6, 0.32], [-3.5, 0.7], [-1, 0.9], [2.5, 0.85], [5.2, 0.7], [6.0, 0.6]], { color: c, sy: 0.85, sx: 1.1, reg: { text: '04-217', at: 0.88, lift: 0.45, size: 0.3 } });
    for (const sx of [-1, 1]) { // intakes
      const it = new THREE.Mesh(revolve([[-2.6, 0.3], [-2.4, 0.42], [1.5, 0.42], [3, 0.2]], { segs: 16, sy: 1.2, cap: true }), PM.skin(c));
      it.position.set(sx * 0.85, -0.15, 0); g.add(it);
      const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), M.intake()); mouth.position.set(sx * 0.85, -0.15, -2.62); mouth.rotation.y = Math.PI; mouth.scale.y = 1.2; g.add(mouth);
    }
    return g;
  };

MODELS.fus_airliner = (c) => fuselage([[-11, 1.9], [-6, 1.95], [0, 1.95], [6, 1.9], [9, 1.55], [11.5, 0.75], [12.6, 0.25]], { color: c, windows: 46, segs: 40, yOff: (z) => (z > 6 ? (z - 6) ** 2 * 0.025 : 0), reg: { text: 'N747SW', at: 0.865, lift: 0.12, size: 0.3 } });
MODELS.fus_cargo = (c, lv) => lv // detail: a rounded, slightly drooped nose (the plain part ends in a flat disc), a smoothly upswept tail
    ? fuselage([[-7, 0], [-6.94, 0.8], [-6.72, 1.5], [-6.25, 2.0], [-5.4, 2.32], [-3.6, 2.45], [3, 2.45], [6, 2.0], [8.3, 1.08], [9.3, 0.52], [9.6, 0.0]], { color: c, sy: 1.0, segs: 48, reg: { text: 'N130SW', at: 0.42, lift: 0.3, size: 0.25 },
      yOff: (z) => (z < -4.6 ? -(((-4.6 - z) / 2.4) ** 2) * 0.42 : z > 3.4 ? (z - 3.4) ** 1.25 * 0.205 : 0) }) // (the ramp seams are drawn by kern/build/fitting.h)
    : fuselage([[-7, 2.3], [-3, 2.45], [3, 2.45], [6, 2.0], [9, 0.8], [9.6, 0.4]], { color: c, sy: 1.0, yOff: (z) => (z > 4 ? (z - 4) * 0.32 : 0), segs: 36, reg: { text: 'N130SW', at: 0.42, lift: 0.3, size: 0.25 } });

MODELS.fus_pod = (c) => fuselage([[-1.6, 0], [-1.4, 0.35], [-0.6, 0.5], [0.6, 0.48], [1.5, 0.25], [1.8, 0.05]], { color: c, sy: 1.1, reg: { text: 'N10SW', at: 0.5, lift: 0.15, size: 0.4 } });
MODELS.fus_boom = (c) => fuselage([[-3, 0.0], [-2.95, 0.17], [2.9, 0.12], [3, 0.0]], { color: c, segs: 16 });
MODELS.fus_glider = (c) => fuselage([[-2.0, 0], [-1.7, 0.33], [-0.8, 0.42], [0.4, 0.36], [2.2, 0.16], [5.4, 0.1], [6.0, 0.06]], { color: c, sy: 1.25, reg: { text: 'D-KITE', at: 0.42, lift: 0.1, size: 0.45 } });
