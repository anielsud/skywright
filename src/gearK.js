// kern/fit.cpp started, its numbers in and its pieces out; and what's made there of a part by itself: a landing leg, a float's or a skid's posts, straight up
// to the part's origin. On a vehicle the assembly makes them again, on their way to the skin they really meet (fitK.js)
import * as THREE from 'three';
import { WASM } from '../vendor/kern/fit.js';
import { always } from './kernMod.js';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { named } from './named.js';

export const PSIZE = 808, MSIZE = 144; let E0;
export function mod() { if (E0) return E0; E0 = always('fit', WASM); if (E0 && (E0.sizes(0) !== PSIZE || E0.sizes(1) !== MSIZE)) throw new Error(`fit: records of ${E0.sizes(0)} and ${E0.sizes(1)} bytes, not ${PSIZE} and ${MSIZE}`); return E0; }
export const put = (E, A) => { if (!A?.length) return 0; const p = E.room(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; }, nums = (E, A) => put(E, A && Float64Array.from(A));
export const frame = (F, o, W) => { const e = W.elements; for (let k = 0; k < 12; k++) F[o + k] = e[Math.floor(k / 3) * 4 + (k % 3)]; };
export const flags = (T, on) => { let f = 0; for (const k in on) if (on[k]) f |= T[k]; return f; };
export const legOf = (o) => ({ g: [o.len, o.r, o.w || 0], f: flags(GEAR, { LEG: true, BOGIE: o.bogie, TAILWHEEL: o.tail, STEERS: o.steer, FAIRED: o.fairing }) }), strutsOf = (s) => [s.y, ...s.stations, s.w, s.c];
export const GEAR = { LEG: 1, BOGIE: 2, TAILWHEEL: 4, STEERS: 8, FAIRED: 16, RETRACTS: 32, FOURWHEEL: 64, NOSEFOLD: 128, FLOATS: 256, STRUTTED: 512, SKID: 1024 };
const NEAR = 1, SHADE = 2, JOINT = 4;
const linkPaint = named('corner.linkPaint', () => new THREE.MeshPhysicalMaterial({ color: 0x26272b, metalness: 0.35, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
const housing = named('corner.housing', () => new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.6, roughness: 0.42 }));
// materials by number: kern/fit.h's, in its order; from GIVEN on, what a part gave with its feet
export const MATS = [(c) => PM.skin(c), (c) => PM.carPaint(c), (c) => M.paint(c, 'gloss'), (c) => M.paint(c, 'matte'), M.steel, M.darkMetal, M.aluminum, M.chrome, M.rubber, M.black, M.propTip, () => PM.metal('brushed'), () => PM.metal('anodised'),
  PM.seat, (c) => PM.duct(c), PM.bay, PM.wear, PM.walkway, PM.soot, PM.exhaust, PM.windscreen, PM.formation, PM.light, PM.tyre, M.intake, () => housing(), () => linkPaint()], GIVEN = 64, LAMP = 22;

// ---- pieces out
const c = (b, T, p, n) => new T(b, p, n).slice(), F32 = (A, n) => new THREE.BufferAttribute(A, n), indexOf = (b, p, n, nv) => F32(nv > 65535 ? c(b, Uint32Array, p, n) : Uint16Array.from(new Uint32Array(b, p, n)), 1);
export function read(E, h) {
  const b = E.memory.buffer, [nr, nl, nc, , ra, la, ca] = new Uint32Array(b, h >>> 0, 7), runs = [];
  for (let k = 0; k < nr; k++) { const [part, group, mat, color, f, nv, ni, , P, N, ix, uv, uv1] = new Int32Array(b, ra + k * 52, 13), g = new THREE.BufferGeometry(); g.setAttribute('position', F32(c(b, Float32Array, P >>> 0, nv * 3), 3)); g.setAttribute('normal', F32(c(b, Float32Array, N >>> 0, nv * 3), 3)); [uv, uv1].forEach((a, i) => g.setAttribute(i ? 'uv1' : 'uv', F32(a ? c(b, Float32Array, a >>> 0, nv * 2) : new Float32Array(nv * 2), 2))); g.setIndex(indexOf(b, ix >>> 0, ni, nv)); runs.push({ part, group, mat, color, f, g }); }
  const cuts = Array.from({ length: nc }, (_, k) => { const [mesh, nv, ni, size, P, N, more, ix] = new Uint32Array(b, ca + k * 32, 8); return { mesh, geo: (names) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(c(b, Float32Array, P, nv * 3), 3)); g.setAttribute('normal', F32(c(b, Float32Array, N, nv * 3), 3)); let at = 0; const Q = new Float32Array(b, more, nv * size); for (const [k, z] of names) { const o = new Float32Array(nv * z); for (let i = 0; i < nv; i++) for (let j = 0; j < z; j++) o[i * z + j] = Q[i * size + at + j]; g.setAttribute(k, F32(o, z)); at += z; } g.setIndex(indexOf(b, ix, ni, nv)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; } }; });
  return { runs, cuts, log: c(b, Float64Array, la, nl) };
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
// axle, piston and spat: they follow the wheel without spinning, planeDetail.js updateDetail), .steer, .gearLeg { opts, into: the leg's own group, wheelsFixed, wheels }
export function gearLegDetailed(o) {
  const g = new THREE.Group(), strut = new THREE.Group(), wheels = new THREE.Group(), fixed = new THREE.Group(), leg = new THREE.Group(); wheels.position.y = fixed.position.y = -o.len;
  strut.add(leg); if (!o.bogie) strut.add(fixed); strut.add(wheels); g.add(strut); const u = g.userData; u.strut = strut; u.wheels = wheels; u.steer = !!o.steer; if (!o.bogie) u.wheelsFixed = fixed; u.gearLeg = { opts: o, into: [leg, fixed, wheels] };
  const G = legK(o); G.slice(0, 3).forEach((L, i) => { if (L.length) u.gearLeg.into[i].add(...L); });
  for (let i = 0; i < (o.bogie ? 4 : 1); i++) { const w = new THREE.Group(); w.add(...(i ? G[3].map((m) => { const c = m.clone(); c.geometry = m.geometry.clone(); return c; }) : G[3])); if (o.bogie) w.position.set((i & 1 ? 1 : -1) * (o.w || o.r * 0.6) * 0.75, 0, (i & 2 ? 1 : -1) * o.r * 1.2); wheels.add(w); }
  return g;
}
// g with its posts: s { stations: how far along each stands, y: the float's top, w, c: a post's width and chord, kind }
export function strutLegs(g, s, color) { const grp = new THREE.Group(); g.add(grp); g.userData.strutLegs = s; g.userData.strutGroup = grp; grp.add(...postsK(s, color)); return g; }
