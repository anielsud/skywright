import * as THREE from 'three';
import { picture } from './pictures.js';

const cache = new Map();
function cached(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }

// Glass drawn in one pass at Low in flight (#501). three.js draws a transparent double-sided material twice (its back
// faces, then its front faces), each pass a program of its own (FLIP_SIDED, then front). The vehicles' glass (canopies,
// windows: userData.glassLow) is drawn in one pass instead while GLASS.onePass is on (main.js: a Low flight; off in the
// hangar), as our own plane's canopy already was (kern/build/paint.h): one program (DOUBLE_SIDED, whose only extra is
// the normal flipped on back faces) instead of two, and one draw instead of two. Where glass is seen through glass (the
// far side of a canopy behind its near side) the two may blend in the other order: faint either way.
// A getter, not a value, so every copy (built.js, scenery.js: clones keep userData) follows the switch.
export const GLASS = { onePass: false };
Object.defineProperty(THREE.Material.prototype, 'forceSinglePass', { configurable: true,
  get() { return this.userData?.glassLow ? GLASS.onePass || !!this._fsp : !!this._fsp; }, set(v) { this._fsp = v; } });

// (so surfaces don't look like plastic)
export const grimeTexture = () => cached('grime', () => picture('grime', { repeat: [1, 1] }));

// Panel seams and rivet lines (bump map) so bodies read as real aircraft skins.
export const panelTexture = () => cached('panels', () => picture('panels', { repeat: [1, 1], anisotropy: 8 }));

export const M = {
  paint(color, finish = 'gloss') {
    return cached('paint' + color + finish, () => new THREE.MeshPhysicalMaterial({
      color, metalness: finish === 'metal' ? 0.85 : 0.15, roughness: finish === 'matte' ? 0.7 : 0.38,
      clearcoat: finish === 'gloss' ? 0.8 : 0.1, clearcoatRoughness: 0.15, roughnessMap: grimeTexture(),
      bumpMap: panelTexture(), bumpScale: 1.2,
    }));
  },
  // nothing but a colour, how much a metal it is and how rough
  plain: (color, metalness, roughness) => cached(`plain${color} ${metalness} ${roughness}`, () => new THREE.MeshStandardMaterial({ color, metalness, roughness })),
  aluminum: () => cached('alu', () => new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.9, roughness: 0.32, roughnessMap: grimeTexture() })),
  darkMetal: () => cached('dm', () => new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.7, roughness: 0.45 })),
  steel: () => cached('steel', () => new THREE.MeshStandardMaterial({ color: 0x8b9097, metalness: 1, roughness: 0.25 })),
  chrome: () => cached('chrome', () => new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 })),
  rubber: () => cached('rub', () => new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0, roughness: 0.9 })),
  black: () => cached('blk', () => new THREE.MeshStandardMaterial({ color: 0x111215, metalness: 0.3, roughness: 0.6 })),
  intake: () => cached('intake', () => new THREE.MeshStandardMaterial({ color: 0x050506, metalness: 0.2, roughness: 0.9, side: THREE.DoubleSide })),
  prop: () => cached('prop', () => new THREE.MeshStandardMaterial({ color: 0x222326, metalness: 0.4, roughness: 0.5 })),
  propTip: () => cached('propTip', () => new THREE.MeshStandardMaterial({ color: 0xf2c300, metalness: 0.2, roughness: 0.5 })),
  glass: (tint = 0x9fc6e0) => cached('glass' + tint, () => new THREE.MeshPhysicalMaterial({
    color: tint, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.38, envMapIntensity: 1.6,
    clearcoat: 1, side: THREE.DoubleSide, depthWrite: false, userData: { glassLow: true }, // (GLASS above)
  })),
  propDisc: () => cached('pdisc', () => new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true })), // (a flat disc: its two sides never overlap, so one pass, not three.js's back-then-front two, #434)
  flame: () => cached('flame', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.5), transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
  flameCore: () => cached('flameCore', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 5), transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })),
  light: (color) => cached('light' + color, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(4) })),
  burnt: () => cached('burnt', () => new THREE.MeshStandardMaterial({ color: 0x1c1a18, metalness: 0.4, roughness: 0.85 })),
  pilot: () => cached('pilot', () => new THREE.MeshStandardMaterial({ color: 0xeaeaea, metalness: 0.1, roughness: 0.5 })),
  visor: () => cached('visor', () => new THREE.MeshStandardMaterial({ color: 0x332200, metalness: 0.9, roughness: 0.1 })),
};

// a soft round glow
export const glowTexture = () => cached('glow', () => picture('glow'));
