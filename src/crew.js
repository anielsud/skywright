// Crew: seated pilots and drivers with their hands on the controls, and the controls move.
// One figure = two skinned meshes (matte + glossy) sharing one skeleton: two draw calls, whatever the pose. Every
// piece of the figure and of its controls (stick, throttle, yoke, steering wheel, collective, pedals) is rigidly bound
// to one bone, and the bones are posed every frame from the control inputs: the stick / yoke / wheel / pedals move,
// two-bone IK keeps the hands on the grips and the feet on the pedals, and the head looks a little into the turn.
//
// Rig space: origin at the hip point on the seat, forward -Z, up +Y, metres for an adult (the cockpit gives a scale).
// Cockpit builders only declare seats (obj.userData.seats); planeDetail.assemble() dresses them for the vehicle
// (fighter pilot, light-plane pilot with a headset, rescue crew, racing driver, airline crew, astronaut) through addCrew().
// Visual only: nothing here is seen by physics.
import * as THREE from 'three';
import { PARTS } from './parts.js';
import { dress, helmetModels } from './figureK.js';
import { bodyReady, poseBody } from './body.js';
import { Rig } from './crewK.js';
export { setRefit, solvedPostures } from './crewK.js';
import { FOG } from './shaders.js';
import { setLook } from './matLook.js';
const LIP_BONES = /^oris/; // the mouth's ring muscle in the body mesh's skeleton: its skin is the lips
// Helmet models (assets/people/helmets.*, made by tools/people/helmets.py from three Sketchfab models): unit width, facing
// -Z, centred on their eye point; parts by role (shell, accent, visor, liner, rubber, metal, baked colours). Without them
// those heads are bare.
const helmetsLoad = (async () => {
  try {
    const base = new URL('../assets/people/', import.meta.url);
    const [meta, bin] = await Promise.all([fetch(new URL('helmets.json', base)).then((r) => r.json()), fetch(new URL('helmets.bin', base)).then((r) => r.arrayBuffer())]);
    const q = new Int16Array(bin, 0, meta.verts * 3), pos = Float32Array.from(q, (v) => (v / 32767) * meta.posScale), co = meta.verts * 6, col = new Uint8Array(bin, co, meta.verts * 3), io = co + meta.verts * 3 + ((4 - ((meta.verts * 9) % 4)) % 4); // (positions stored as 16-bit fractions of posScale)
    return { meta: meta.helmets, pos, col, idx: new Uint16Array(bin, io, meta.indices) };
  } catch (e) { console.warn('helmet models unavailable', e); return null; }
})();
const HELMETS = await helmetsLoad; // (downloaded alongside the people's mesh)
await bodyReady; // (the people's mesh: loaded once, before any figure is built; without it a seat has only its controls)
if (HELMETS) helmetModels(HELMETS);

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- materials (shared by every figure) ----------
// Each figure is a few skinned meshes sharing one skeleton, one per material slot: fabric (suits, jerseys: a soft sheen
// and a knit grain), skin, paint (helmet shells: clearcoat), glass (visors, goggle lenses: mirror-like), rubber (gloves,
// boots, soles), metal (buckles, controls) and hair. Colours come from vertex colours, so outfits share the materials.
// Fine surface detail (cloth weave, skin pores, hair strands) is a procedural bump computed from the REST position of
// each vertex (before skinning), so it stays put on the body as the limbs move instead of swimming through the cloth.
let _mats = null;
const CREW_KINDS = ['fabric', 'skin', 'rubber', 'hair', 'paint']; // (uCrewK: whose bump the crew's program draws, crew_low.mat)
function crewPatch(m, kind) {
  const K = { value: CREW_KINDS.indexOf(kind) };
  setLook(m, 'crew2', [FOG, { uCrewK: K }]);
  return m;
}
// (#474: the kinds with a crewPatch all one program, not three: sheen and clearcoat each on in all of them, where a
// kind has none at a strength that adds nothing. A sheen colour of black adds no sheen at all; a clearcoat of 1e-4 a
// ten-thousandth of a coat, as aircraft.js damage() scorches. A program switch is the dearest part of a draw)
const NO_SHEEN = { sheen: 1e-4, sheenColor: new THREE.Color(0, 0, 0) }, NO_CC = { clearcoat: 1e-4, clearcoatRoughness: 1 };
export function crewMaterials() {
  if (_mats) return _mats;
  const P = (o, kind) => { const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, ...o }); m.name = 'crew_' + kind; return kind ? crewPatch(m, kind) : m; };
  _mats = {
    fabric: P({ roughness: 0.86, metalness: 0, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.35, 0.35, 0.35), ...NO_CC }, 'fabric'),
    skin: P({ roughness: 0.5, metalness: 0, specularIntensity: 0.45, sheen: 0.7, sheenRoughness: 0.35, sheenColor: new THREE.Color(0.62, 0.3, 0.22), clearcoat: 0.06, clearcoatRoughness: 0.45 }, 'skin'),
    paint: P({ roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.25, ...NO_SHEEN }, 'paint'),
    glass: (() => { const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.85, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 520], envMapIntensity: 2.2 }); m.name = 'crew_glass'; return m; })(),
    rubber: P({ roughness: 0.62, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.45, ...NO_SHEEN }, 'rubber'),
    metal: (() => { const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 1, envMapIntensity: 1.3 }); m.name = 'crew_metal'; return m; })(),
    hair: P({ roughness: 0.55, metalness: 0, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(0.5, 0.45, 0.4), ...NO_CC }, 'hair'),
  };
  _mats.matte = _mats.fabric; _mats.gloss = _mats.paint; // older names
  return _mats;
}

// The astronaut's bubble helmet: clear glass like a canopy's (faint where you look straight through, mirror-like at
// grazing angles; premultiplied, so reflections add on top instead of fading with the low opacity). Added to the shared
// materials as the 'clear' slot the first time a bubble is built.
function clearMaterial() {
  const mats = crewMaterials(); if (mats.clear) return mats.clear;
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.06, clearcoat: 1, clearcoatRoughness: 0.02,
    envMapIntensity: 1.5, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  setLook(m, 'crew-clear', [FOG]);
  m.name = 'crew_clear';
  return (mats.clear = m);
}
// The gold film's colour: a layer that multiplies whatever is behind it (the face, the sky) by its colour, drawn before
// the bubble's reflections. Not fogged (a multiply toward fog colour would darken it at range). The 'gold' slot.
function goldFilmMaterial() {
  const mats = crewMaterials(); if (mats.gold) return mats.gold;
  return (mats.gold = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, name: 'crew_gold' }));
}
// The astronaut's gold sun visor: the same premultiplied glass, but metallic gold (reflections come back gold); with
// the 'gold' film under it the face shows through dimmed and warm. Front faces only, so from inside (the astronaut's
// own view) it isn't drawn. The 'tint' slot.
function tintMaterial() {
  const mats = crewMaterials(); if (mats.tint) return mats.tint;
  const m = clearMaterial().clone(); Object.assign(m, { roughness: 0.04, metalness: 0.95, opacity: 0.25, envMapIntensity: 2.2 });
  setLook(m, 'crew-tint', [FOG]); m.name = 'crew_tint';
  return (mats.tint = m);
}

// ---------- outfits ----------
// colours: suit, suit2 (vest / trousers), trim (stripes, harness), glove, boot, skin, hair, helmet, helmet2, visor
const SKIN = [0xe0ac8a, 0xb07a55, 0x7a4b32, 0xf0c8a8];
const HAIR = [0x2b1d14, 0x4a3020, 0x111111, 0x8a6a3a];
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

// ---------- the rig ----------
// Bones (flat, all children of the rig root; transforms in rig space)
const B = { hips: 0, spine: 1, head: 2, uArmR: 3, fArmR: 4, uArmL: 5, fArmL: 6, thighR: 7, shinR: 8, thighL: 9, shinL: 10, ctlA: 11, ctlB: 12, pedR: 13, pedL: 14, ctlC: 15, handR: 16, handL: 17 };
export const BONES = Object.freeze({ ...B }); // (the rig's bones, for tools/people/crowd.mjs)
const NB = 18;
// ---------- riders ('bars' seats): the vehicle's geometry round the rider (rig space; see rideGeometry) ----------
// Bodywork is given as superLoft sections { z, hw, top, bot, n, cx? } (z ascending, linear between sections), the way
// the vehicle lofts it. loftAt: the section at z (null outside the loft).
function loftAt(secs, z) {
  if (!secs?.length || z < secs[0].z || z > secs.at(-1).z) return null;
  let i = 0; while (i < secs.length - 2 && z > secs[i + 1].z) i++;
  const a = secs[i], b = secs[i + 1] || a, t = b.z > a.z ? (z - a.z) / (b.z - a.z) : 0, L = (k, d = 0) => (a[k] ?? d) + ((b[k] ?? d) - (a[k] ?? d)) * t;
  return { hw: L('hw'), top: L('top'), bot: L('bot'), n: L('n', 3), cx: L('cx') };
}
// A gloved hand grips as a hand whose palm and fingers are thicker by the glove: its fingers wrap a bar that much thicker (body.js
// curls them round rig.grips), so the glove's surface, not the skin under it, is what meets the bar.
const gloved = (rig) => { const { R, L } = rig.grips, t = rig.o.gloveT || 0; return { R: { r: R.r + t }, L: { r: L.r + t } }; };

// ---------- a figure's geometry ----------
// Everything it's made of, on its rig at rest: the people's mesh posed (body.js), then the figure built on it in one go (kern/cloth.h). -> { material: geometry }
const HEADS = { helmet: 1, bubble: 4, headset: 5, bare: 6, cap: 7, leather: 8 }, CTLS = { stick: 1, cyclic: 2, yoke: 3, wheel: 4 }; // (cloth.h H_, C_; a full-face helmet: 2, a motocross one: 3)
const lips = new WeakMap(); // (a body: how much of each point the mouth's muscle carries)
function lipsOf(S) { let A = lips.get(S); if (!A) { const is = S.bones.map((b) => LIP_BONES.test(b.name)); lips.set(S, (A = new Float32Array(S.n))); for (let i = 0; i < S.n * 4; i++) if (is[S.bi[i]]) A[i >> 2] += S.bw[i] / 255; } return A; }
function figureGeometry(rig) {
  const o = rig.o, D = rig.D, C = rig.C, S = rig.body, seat = rig.ctl !== 'bars' ? rig.opts.seat : null, sp = rig.spine, flat = (L) => L.flatMap((v) => v.toArray());
  const n = { p: flat(rig.p), q: flat(rig.q), upper: D.upper, fore: D.fore, thigh: D.thigh, shin: D.shin, spine: D.spine, shoulderUp: D.shoulderUp, bent: !!sp, standing: !!rig.standing, floor: rig.floorY != null || rig.ctl === 'bars',
    head: o.head === 'fullface' ? (o.peak ? 3 : 2) : HEADS[o.head] || 0, skin: SKIN[rig.seed % SKIN.length], hair: HAIR[(rig.seed * 7 + 1) % HAIR.length], mask: o.mask === true, bulk: o.bulk || 0, gloveT: o.gloveT || 0, ctl: CTLS[rig.ctl] || 0, f16: C?.grips === 'f16', nSpokes: 0 };
  for (const k of ['suit', 'suit2', 'trim', 'glove', 'boot', 'helmet', 'helmet2', 'visor', 'cups', 'cap', 'vest', 'epaulettes']) n[k] = o[k] ?? null;
  for (const k of ['harness', 'mic', 'glasses', 'stripes', 'tee', 'shorts', 'shirt', 'bigBoots', 'hump']) n[k] = !!o[k];
  if (sp) Object.assign(n, { shR: sp.sh.R, shL: sp.sh.L, neck: sp.neck });
  if (rig.seatY != null) n.seatY = rig.seatY; n.back = !!seat; if (seat) Object.assign(n, { panTop: seat.panTop, backZ: seat.backZ, tilt: seat.tilt, backTop: seat.backTop });
  if (n.ctl) { for (const k of ['stickLen', 'thrLen', 'collLen', 'colLen', 'yokeR', 'wheelR']) if (C[k] != null) n[k] = C[k]; if (C.thrBase) n.thrBase = C.thrBase; n.qr = !!C.qr; if (n.ctl === 4) Object.assign(n, { nSpokes: C.spokes.length, spokes: C.spokes, colTilt: C.tilt, colOut: rig.v.colZ }); }
  n.toeBrakes = !!C?.toeBrakes; let BP = null;
  if (S) {
    BP = poseBody({ p: rig.p, q: rig.q, B, DIM: D, grips: gloved(rig), spine: sp, body: S, footFlat: rig.floorY != null, feet: !!rig.standing }, { seat: rig.standing ? null : rig.ctl === 'bars' ? { y: rig.rideSeatY ?? -0.08, back: null, over: rig.opts.ride ? (x, z) => { const sc = loftAt(rig.opts.ride.saddle, z); return !!sc && Math.abs(x - (sc.cx || 0)) < sc.hw; } : null } : rig.seatY != null ? { y: rig.seatY - 0.012, back: null } : { y: -0.09, back: 0.125 } });
    const J = (k) => S.bones[S.byName[k]].h.clone().multiplyScalar(1.07); Object.assign(n, { hc: BP.head.centre, hr: BP.head.radii, jHipR: J('upperleg01.R'), jHipL: J('upperleg01.L'), jNeck: J('neck01'), jArm: J('upperarm01.R'), jFootR: J('foot.R'), jFootL: J('foot.L') });
  }
  const out = {}; for (const [k, m] of Object.entries(dress(n, BP, S && lipsOf(S)))) {
    const g = (out[k] = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(m.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.N, 3)); g.setAttribute('color', new THREE.BufferAttribute(m.C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(m.B, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(m.W, 4)); g.setIndex(new THREE.BufferAttribute(m.ix, 1));
  }
  if (out.tint) { tintMaterial(); goldFilmMaterial(); }
  return out;
}

// Where the figure looks from (rig space, rest pose, head straight): just behind the eyes on the head bone.
function eyePoint(rig) {
  const r = new Rig(rig.kind, rig.ctl, rig.o, rig.seed, { pegs: rig.pegs, groundY: rig.groundY, ride: rig.opts.ride, stand: rig.opts.stand, eye: true }); // (posed at rest)
  return V(0, 0.155, -0.075).applyQuaternion(r.q[B.head]).add(r.p[B.head]);
}

const geoCache = new Map();
// outfit: OUTFITS key or object; ctl: 'stick' | 'cyclic' | 'yoke' | 'wheel' | 'none'; seed picks skin/hair tones
// A seat (or helm) measured again from a vehicle that changed elsewhere comes out a hair different: moving an engine 1 cm
// in the hangar shifts a point of the cockpit tub's outline by 0.1 mm through the skin blend. Each is a new key for the
// posture solve and the figure's geometry (both cached by it), so every hangar step re-solved the pilot from scratch
// (~0.4 s of a ~0.7 s step). One within NEAR of a seat already seen (same shape, every number within NEAR: metres,
// radians) is taken as that seat, so it hits both caches. Compared with the seats as first seen, so steps can't drift.
const NEAR = 0.002, seen = new Map();
function nearSeat(v) {
  if (!v) return v;
  const nums = [], sig = JSON.stringify(v, (k, x) => (typeof x === 'number' ? (nums.push(x), 0) : x)), list = seen.get(sig);
  if (list) { const hit = list.find((e) => e.nums.every((x, i) => Math.abs(x - nums[i]) <= NEAR)); if (hit) return hit.v; }
  else seen.set(sig, []);
  const l = seen.get(sig); l.push({ nums, v }); if (l.length > 16) l.shift();
  if (seen.size > 64) seen.delete(seen.keys().next().value);
  return v;
}
// recolor (optional): (slot, geometry) -> geometry: the cached figure's geometry recoloured for this one (crowd.js: a
// knocked-over person in their own clothes, from one figure built ahead)
export function buildCrew(outfitKey, ctl = 'stick', { seed = 0, colors = null, pegs = null, groundY, seat = null, helm = null, ride = null, stand = false, recolor = null } = {}) {
  seat = nearSeat(seat); helm = nearSeat(helm);
  const outfit = { ...(OUTFITS[outfitKey] || OUTFITS.light), ...(colors || {}) };
  const rig = new Rig(outfitKey, stand ? 'none' : ctl, outfit, seed, stand ? { stand: true } : { pegs, groundY, seat, helm, ride });
  const key = outfitKey + '|' + ctl + '|' + (seed % 4) + '|' + JSON.stringify(colors || 0) + (pegs ? '|' + JSON.stringify(pegs.map((v) => v.toArray().map((x) => +x.toFixed(3)))) : '') + (seat ? '|' + JSON.stringify(seat) : '') + (helm ? '|' + JSON.stringify(helm) : '') + (ride ? '|' + JSON.stringify(ride) : '') + (stand ? '|stand' : '');
  if (!geoCache.has(key)) geoCache.set(key, figureGeometry(rig));
  const geos = recolor ? Object.fromEntries(Object.entries(geoCache.get(key)).map(([k, g]) => [k, g && recolor(k, g)])) : geoCache.get(key), mats = crewMaterials();
  const root = new THREE.Group(); root.name = 'crew';
  const bones = []; for (let i = 0; i < NB; i++) { const b = new THREE.Bone(); b.position.copy(rig.p[i]); b.quaternion.copy(rig.q[i]); root.add(b); bones.push(b); }
  root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);
  for (const [k, g] of Object.entries(geos)) {
    if (!g) continue;
    const m = new THREE.SkinnedMesh(g, mats[k] || mats.fabric); m.userData.near = true; m.userData.crew = true; m.userData.cosmetic = true; m.castShadow = k !== 'clear' && k !== 'tint' && k !== 'gold'; if (k === 'gold') m.renderOrder = 1; if (k === 'tint') m.renderOrder = 2; m.receiveShadow = true; // (clear glass casts no shadow)
    m.frustumCulled = false; // (skinned bounds would otherwise need a refresh as the pose changes; a figure is 50k-200k triangles up close, a few thousand at a distance: crewLod.js)
    root.add(m); m.bind(skel, new THREE.Matrix4());
  }
  root.userData.crewRig = {
    rig, root,
    eye: eyePoint(rig), // rig space: between the eyes, head straight (cockpit view, stations.js)
    // where the eyes are now (rig space): a motorbike rider bends over the tank and leans into turns (stations.js)
    // how far the g has swung the eyes (rig space, from the settled pose): the torso's swing about the hips only, not the
    // head turning to look; a seated crew's cockpit view moves by this (stations.js)
    gEye(out = V()) { const w = rig.swing; out.copy(this.eye).sub(w.at).applyQuaternion(w.q).add(w.at); return out.sub(this.eye); },
    eyeNow(out = V()) { return out.set(0, 0.155, -0.075).applyQuaternion(rig.q[B.head]).add(rig.p[B.head]); },
    // first person: the head and torso (with whatever they wear) shrink to nothing so the camera in the head sees out;
    // hands, arms, legs and the controls stay
    firstPerson(on) { const k = on ? 1e-4 : 1; for (const i of [B.head, B.spine]) bones[i].scale.setScalar(k); },
    // on foot (stand): the sole's height in rig space standing still, and a step of the gait (Rig.standFrame's s)
    floorY: rig.floorY,
    stride: (sp) => rig.strideAt(sp), // (rig units: a whole stride's length at this speed)
    // the bones straight from positions and rotations (rig space): ragdoll.js drives the figure this way
    setBones(P, Q) { for (let i = 0; i < NB; i++) { bones[i].position.copy(P[i]); bones[i].quaternion.copy(Q[i]); } },
    walk(g) { if (!rig.standing) return; rig.walk(g); for (let i = 0; i < NB; i++) { bones[i].position.copy(rig.p[i]); bones[i].quaternion.copy(rig.q[i]); } },
    // a frame of it (crewK.js Rig.step says what c holds); returns true while still moving
    update(c, dt) { const r = rig.step(c, dt); if (r & 2) for (let i = 0; i < NB; i++) { bones[i].position.copy(rig.p[i]); bones[i].quaternion.copy(rig.q[i]); } return !!(r & 1); },
  };
  return root;
}


