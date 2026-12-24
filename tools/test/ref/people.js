// People as they were built in JavaScript (src/crew.js buildCrew), before kern/folk.cpp: who wears what, and one standing: the rig of ref/crew.js and the figure of ref/figure.js,
// with bones to look at. For the references beside it (walker.js, ragdoll.js) and tools/test/folkk.js
import * as THREE from 'three';
import { Rig } from './crew.js';
import { figureGeometry } from './figure.js';
export const OUTFITS = {
  jet: { head: 'helmet', mask: true, visor: 0x8a6a1e, helmet: 0xdfe2e4, helmet2: 0x4d5560, suit: 0x56603f, suit2: 0x3e4531, trim: 0x2a2c2e, glove: 0x3b2e25, boot: 0x1a1a1a, harness: true },
  space: { head: 'bubble', visor: 0xb08a2a, helmet: 0xf2f2ee, helmet2: 0xc8102e, suit: 0xe9e9e4, suit2: 0xd4d4ce, trim: 0x8a9099, glove: 0xf0f0ea, boot: 0xe2e2dc, harness: false, ring: true, bulk: 0.024, gloveT: 0.004 }, // (bulk: the pressure suit's stand-off from the body; gloveT: the glove's thickness)
  light: { head: 'headset', glasses: true, suit: 0x2f5d8a, suit2: 0xb9a57d, trim: 0x2a2c2e, glove: null, boot: 0x3b2a1e, cups: 0x26282b },
  warbird: { head: 'leather', suit: 0x6b4a2e, suit2: 0x5a5f45, trim: 0xd8d2c2, glove: 0x4a3322, boot: 0x2a1d14, harness: true },
  racer: { head: 'helmet', mask: false, visor: 0x1b2127, helmet: 0xf2b705, helmet2: 0x15161a, suit: 0xf2f2ee, suit2: 0xc8102e, trim: 0x15161a, glove: 0x15161a, boot: 0x15161a, harness: true },
  heli: { head: 'helmet', mic: true, visor: 0x14191e, helmet: 0xf2f2ee, helmet2: 0xc8102e, suit: 0xd9531c, suit2: 0x3d3f44, trim: 0xd9dcdf, glove: 0x1d1e20, boot: 0x1a1a1a, stripes: true, harness: true },
  medic: { head: 'helmet', mic: true, visor: 0x14191e, helmet: 0xf2f2ee, helmet2: 0x2e7d32, suit: 0x2e7d32, suit2: 0x2b2d31, trim: 0xd9dcdf, glove: 0x1d1e20, boot: 0x1a1a1a, stripes: true, harness: true },
  driver: { head: 'fullface', visor: 0x101418, helmet: 0xe8601c, helmet2: 0x15161a, suit: 0xc8102e, suit2: 0x15161a, trim: 0xf2f2ee, glove: 0x15161a, boot: 0x15161a, harness: true, stripes: true },
  // motorbike riders: a motocross kit (jersey, goggles under a peaked helmet, big boots) and road-racing leathers
  mx: { head: 'fullface', peak: true, visor: 0xd9761c, helmet: 0xf2f2ee, helmet2: 0xe8601c, suit: 0xe8601c, suit2: 0x2b2d31, trim: 0xf2f2ee, glove: 0x15161a, boot: 0xf2f2ee, stripes: true, bigBoots: true },
  sport: { head: 'fullface', visor: 0x1b2127, helmet: 0xf2f2ee, helmet2: 0x1d4e89, suit: 0x1d4e89, suit2: 0xf2f2ee, trim: 0xc8102e, glove: 0x15161a, boot: 0x15161a, stripes: true, hump: true },
  // boats: a cap, sunglasses and an orange life jacket over a T-shirt and shorts-coloured trousers
  boat: { head: 'cap', glasses: true, vest: 0xf26a1b, suit: 0x2f5d8a, suit2: 0x6f7f8f, trim: 0x15161a, glove: null, boot: 0x7a4a2c, cap: 0xf2f2ee, tee: true, shorts: true }, // T-shirt and shorts under the life jacket
  airline: { head: 'headset', shirt: true, suit: 0xf2f2f0, suit2: 0x1b2433, trim: 0x15161a, glove: null, boot: 0x111111, cups: 0x26282b, epaulettes: 0xd4a82a },
};
export const B = { hips: 0, spine: 1, head: 2, uArmR: 3, fArmR: 4, uArmL: 5, fArmL: 6, thighR: 7, shinR: 8, thighL: 9, shinL: 10, ctlA: 11, ctlB: 12, pedR: 13, pedL: 14, ctlC: 15, handR: 16, handL: 17 }, BONES = B;
const made = new Map(); // (a figure's geometry, by who)
export function buildCrew(kind, _ = 'none', { seed = 0, colors = null, recolor = null } = {}) {
  const rig = new Rig(kind, 'none', { ...(OUTFITS[kind] || OUTFITS.light), ...(colors || {}) }, seed, { stand: true }), key = kind + seed % 4 + JSON.stringify(colors); if (!made.has(key)) made.set(key, figureGeometry(rig));
  const root = new THREE.Group(), bones = rig.p.map((p, i) => { const b = new THREE.Bone(); b.position.copy(p); b.quaternion.copy(rig.q[i]); root.add(b); return b; }), put = (P, Q) => bones.forEach((b, i) => { b.position.copy(P[i]); b.quaternion.copy(Q[i]); }), skel = new THREE.Skeleton(bones);
  for (const [k, g] of Object.entries(made.get(key))) if (g) { const m = new THREE.SkinnedMesh(recolor ? recolor(k, g) : g, new THREE.MeshBasicMaterial({ name: 'crew_' + k })); root.add(m); m.bind(skel, new THREE.Matrix4()); }
  root.userData.crewRig = { rig, root, floorY: rig.floorY, stride: (sp) => rig.strideAt(sp), setBones: put, walk(s) { rig.pose(s); put(rig.p, rig.q); } }; return root;
}
