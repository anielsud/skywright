// kern/fit.cpp started, its numbers in and its pieces out; and what's made there of a part by itself: a landing leg, a float's or a skid's posts, straight up
// to the part's origin. On a vehicle the assembly makes them again, on their way to the skin they really meet (kern/fit.h)
import * as THREE from 'three';
import { works, put, nums, lying, lyingIndex, room, shape, unweave } from './worksK.js';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { named } from './named.js';

export { put, nums } from './worksK.js';
export const PSIZE = 808, MSIZE = 144; let told = false;
export function mod() { const E = works(); if (!told && (E.fitSizes(0) !== PSIZE || E.fitSizes(1) !== MSIZE)) throw new Error(`fit: records of ${E.fitSizes(0)} and ${E.fitSizes(1)} bytes, not ${PSIZE} and ${MSIZE}`); told = true; return E; }
export const frame = (F, o, W) => { const e = W.elements; for (let k = 0; k < 12; k++) F[o + k] = e[Math.floor(k / 3) * 4 + (k % 3)]; };
export const flags = (T, on) => { let f = 0; for (const k in on) if (on[k]) f |= T[k]; return f; };
export const legOf = (o) => ({ g: [o.len, o.r, o.w || 0], f: flags(GEAR, { LEG: true, BOGIE: o.bogie, TAILWHEEL: o.tail, STEERS: o.steer, FAIRED: o.fairing }) }), strutsOf = (s) => [s.y, ...s.stations, s.w, s.c];
export const GEAR = { LEG: 1, BOGIE: 2, TAILWHEEL: 4, STEERS: 8, FAIRED: 16, RETRACTS: 32, FOURWHEEL: 64, NOSEFOLD: 128, FLOATS: 256, STRUTTED: 512, SKID: 1024 };
const NEAR = 1, SHADE = 2, JOINT = 4;
const linkPaint = named('corner.linkPaint', () => new THREE.MeshPhysicalMaterial({ color: 0x26272b, metalness: 0.35, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
const housing = named('corner.housing', () => new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.6, roughness: 0.42 }));
// materials by number: kern/fit.h's, in its order; from GIVEN on, what a part gave with its feet
export const MATS = [(c) => PM.skin(c), (c) => PM.carPaint(c), (c) => M.paint(c, 'gloss'), (c) => M.paint(c, 'matte'), ...['steel', 'darkMetal', 'aluminum', 'chrome', 'rubber', 'black', 'propTip'].map((k) => () => M[k]()), () => PM.metal('brushed'), () => PM.metal('anodised'),
  () => PM.seat(), (c) => PM.duct(c), ...['bay', 'wear', 'walkway', 'soot', 'exhaust', 'windscreen', 'formation', 'light', 'tyre'].map((k) => () => PM[k]()), () => M.intake(), () => housing(), () => linkPaint()], GIVEN = 64, LAMP = 22;

// ---- pieces out
// (what the works made, as geometries that lie there; the two sets of texture places a run may lack: noughts)
const c = (E, T, p, n) => new T(E.memory.buffer, p >>> 0, n).slice(), bare = (E, nv) => { const a = room(E, Float32Array, nv * 2, 2); a.array.fill(0); return a; };
export function read(E, h) {
  const [nr, nl, nc, , ra, la, ca] = c(E, Uint32Array, h, 7), runs = [];
  for (let k = 0; k < nr; k++) { const [part, group, mat, color, f, nv, ni, , P, N, ix, uv, uv1] = c(E, Int32Array, ra + k * 52, 13), g = shape(E, P >>> 0, N >>> 0, ix >>> 0, nv, ni); [uv, uv1].forEach((a, i) => g.setAttribute(i ? 'uv1' : 'uv', a ? lying(E, Float32Array, a >>> 0, nv * 2, 2) : bare(E, nv))); runs.push({ part, group, mat, color, f, g }); }
  const cuts = Array.from({ length: nc }, (_, k) => { const [mesh, nv, ni, , P, N, more, ix] = c(E, Uint32Array, ca + k * 32, 8); return { mesh, geo: (names) => { const g = unweave(E, shape(E, P, N, 0, nv, 0), names, more, nv); g.setIndex(lyingIndex(E, ix, ni, nv)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; } }; });
  return { runs, cuts, log: c(E, Float64Array, la, nl) };
}
export function meshOf(r, given = []) {
  const mat = r.mat >= GIVEN ? given[r.mat - GIVEN] : MATS[r.mat](r.color), m = new THREE.Mesh(r.g, mat), u = m.userData; m.castShadow = !!(r.f & SHADE) && !mat.transparent; m.receiveShadow = true;
  if (r.f & NEAR) u.near = true; if (r.f & JOINT) u.joint = u.cosmetic = true; if (r.mat === LAMP) { u.planeLight = u.cosmetic = true; m.receiveShadow = false; } return m;
}
// a landing leg by itself, to the part's origin: its meshes by what moves them, [leg, fixed to the wheel, wheels' (a bogie's beam), a wheel]
function legK(o) { const E = mod(); E.areset(); const l = legOf(o), p = nums(E, l.g), G = [[], [], [], []]; for (const r of read(E, E.leg(p, l.f, o.color ?? 0xdddddd)).runs) G[r.group - 1].push(meshOf(r)); return G; }
// a float's or a skid's posts straight up
function postsK(s, color) { const E = mod(); E.areset(); return read(E, E.posts(nums(E, strutsOf(s)), s.kind === 'skid' ? 1 : 0, color)).runs.map((r) => meshOf(r)); }


// A landing leg: a tree the flight moves. userData.strut (origin: its top), .wheels (at y = -len: aircraft.js moves it with the spring and spins its children), .wheelsFixed (fork,
// axle, piston and spat: they follow the wheel without spinning, kern/craft.h), .steer, .gearLeg { opts, into: the leg's own group, wheelsFixed, wheels }
export function gearLegDetailed(o) {
  const g = new THREE.Group(), strut = new THREE.Group(), wheels = new THREE.Group(), fixed = new THREE.Group(), leg = new THREE.Group(); wheels.position.y = fixed.position.y = -o.len;
  strut.add(leg); if (!o.bogie) strut.add(fixed); strut.add(wheels); g.add(strut); const u = g.userData; u.strut = strut; u.wheels = wheels; u.steer = !!o.steer; if (!o.bogie) u.wheelsFixed = fixed; const { color, lv, ...opts } = o; u.gearLeg = { opts, into: [leg, o.bogie ? null : fixed, wheels] };
  const G = legK(o); G.slice(0, 3).forEach((L, i) => { if (L.length) u.gearLeg.into[i]?.add(...L); });
  for (let i = 0; i < (o.bogie ? 4 : 1); i++) { const w = new THREE.Group(); w.add(...(i ? G[3].map((m) => { const c = m.clone(); c.geometry = m.geometry.clone(); return c; }) : G[3])); if (o.bogie) w.position.set((i & 1 ? 1 : -1) * (o.w || o.r * 0.6) * 0.75, 0, (i & 2 ? 1 : -1) * o.r * 1.2); wheels.add(w); }
  return g;
}
// g with its posts: s { stations: how far along each stands, y: the float's top, w, c: a post's width and chord, kind }
export function strutLegs(g, s, color) { const grp = new THREE.Group(); g.add(grp); g.userData.strutLegs = s; g.userData.strutGroup = grp; grp.add(...postsK(s, color)); return g; }
