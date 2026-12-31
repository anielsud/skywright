// Cockpit check (browser module, driven by cockpitcheck.py): builds every stock vehicle (as is; resized and mirrored
// too for the first stock vehicle with each body and cockpit, see designs()),
// seeded random player builds (planes, cars, fittings, motorbikes) and multi-station builds (bombers with a glass nose,
// top, tail and belly gunner bubbles, twin cockpits, cars, capsules) as flight Aircraft, and checks every cockpit view (Aircraft.stations, stations.js):
//   1. the eye is inside its cockpit: within the box of its seat's part (canopy, nose, cab, capsule) and its figure,
//   2. the eye is not inside solid geometry: nothing within 3 cm of it, and it doesn't look out through the backs of
//      one-sided surfaces (10 of 14 directions first meet a back face: the head is buried in a body skin, a seat or a
//      panel, and the view would see through the vehicle),
//   3. there is a clear line of sight forward: of five rays straight ahead and a few degrees off it, at least three
//      meet glass first (with no wall right behind it), or nothing solid within 1.2 m (scaled with the seat) - not the
//      panel, a frame or the skin.
// It reads the meshes the way they are drawn from that seat (first person on: own head and torso gone, window
// linings swapped). Its ray tests are its own, not stations.js's. Visual only: physics is never touched.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { newPart, mirroredOf } from '../../src/design.js';
import { PARTS } from '../../src/parts.js';
import { ROAD_CARS } from '../../src/vehicleParts.js';
import { randomBuilds, fittingBuilds, bikeBuilds } from './meshcheck.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- what is seen from a seat: triangles in body (root) space, the vehicle's own (shop.js soup) and its people's ----------
const GLASS = 1, BACK = 4, BOTH = 8, FLIPPED = 16; // (kern/build/solid.h)
function triangles(ac, st) { // (a capsule's seat looks out from its cabin, in place of its body: capsule.js)
  const skip = st.crew, cab = st.cabin, gone = new Set(cab ? [cab.part, ...cab.inside].map((q) => q.i) : []);
  const B = ac.built, inv = ac.root.matrixWorld.clone().invert(), out = [], v = V(), { n, p, how, node } = B.shop.soup(B.V), at = (i) => V(p[i], p[i + 1], p[i + 2]);
  for (let t = 0; t < n; t++) { if (gone.has(B.parts[node[t]])) continue; const h = how[t]; out.push({ a: at(t * 9), b: at(t * 9 + 3), c: at(t * 9 + 6), glass: !!(h & GLASS), lining: !!(h & BACK), one: !(h & (BACK | BOTH)), flip: !!(h & FLIPPED), who: ac.design.parts[B.parts[node[t]]]?.id || 'a link' }); }
  for (const c of B.crew) if (c.root !== skip && c.root.visible && !gone.has(c.part)) { const T = c.who.triangles(0, inv.clone().multiply(c.root.matrixWorld)); for (let k = 0; k < T.length; k += 9) out.push({ a: V(T[k], T[k + 1], T[k + 2]), b: V(T[k + 3], T[k + 4], T[k + 5]), c: V(T[k + 6], T[k + 7], T[k + 8]), skin: true, flip: false, who: 'someone' }); }
  if (cab) cab.root.traverse((o) => { // (its cabin's walls, windows and panel)
    if (!o.isMesh || o.material.blending === THREE.AdditiveBlending) return; const P = o.geometry.attributes.position, ix = o.geometry.index, M = o.material, n = ix ? ix.count : P.count, w = inv.clone().multiply(o.matrixWorld), g = (k) => v.fromBufferAttribute(P, ix ? ix.getX(k) : k).applyMatrix4(w).clone();
    for (let k = 0; k + 2 < n; k += 3) out.push({ a: g(k), b: g(k + 1), c: g(k + 2), glass: M.transparent && M.opacity < 0.75, lining: M.side === THREE.BackSide, one: M.side === THREE.FrontSide, flip: w.determinant() < 0, who: 'the cabin' });
  });
  return out;
}
const near = (tris, e, R) => tris.filter((t) => Math.min(t.a.x, t.b.x, t.c.x) < e.x + R && Math.max(t.a.x, t.b.x, t.c.x) > e.x - R && Math.min(t.a.y, t.b.y, t.c.y) < e.y + R && Math.max(t.a.y, t.b.y, t.c.y) > e.y - R && Math.min(t.a.z, t.b.z, t.c.z) < e.z + R && Math.max(t.a.z, t.b.z, t.c.z) > e.z - R);
const ray = new THREE.Ray(), hit = V();
// (each triangle's box, grown by a micrometre: a ray that misses the box can't meet the triangle, so the slab test only
// skips work. Same triangles, same order, same intersectTriangle: the same crossings as testing every triangle.)
const box = (t) => { if (t.lo) return; const E = 1e-6; t.lo = [Math.min(t.a.x, t.b.x, t.c.x) - E, Math.min(t.a.y, t.b.y, t.c.y) - E, Math.min(t.a.z, t.b.z, t.c.z) - E]; t.hi = [Math.max(t.a.x, t.b.x, t.c.x) + E, Math.max(t.a.y, t.b.y, t.c.y) + E, Math.max(t.a.z, t.b.z, t.c.z) + E]; };
function slab(t, o, inv) { // does the ray (from o, 1/direction inv) pass through t's box?
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const ok = k === 0 ? o.x : k === 1 ? o.y : o.z, ik = inv[k];
    if (!Number.isFinite(ik)) { if (ok < t.lo[k] || ok > t.hi[k]) return false; continue; }
    let a = (t.lo[k] - ok) * ik, b = (t.hi[k] - ok) * ik; if (a > b) { const x = a; a = b; b = x; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1 * (1 + 1e-9) + 1e-9) return false;
  }
  return true;
}
function hits(tris, o, d) { // every crossing along the ray: [{ t, tri }], nearest first
  ray.set(o, d); const out = [], inv = [1 / d.x, 1 / d.y, 1 / d.z];
  for (const t of tris) { box(t); if (slab(t, o, inv) && ray.intersectTriangle(t.a, t.b, t.c, false, hit)) out.push({ t: hit.distanceTo(o), tri: t }); }
  return out.sort((x, y) => x.t - y.t);
}
function clearance(tris, e) { let d = Infinity; const tr = new THREE.Triangle(), p = V(); for (const t of tris) { tr.set(t.a, t.b, t.c); tr.closestPointToPoint(e, p); const k = p.distanceTo(e); if (k < d) d = k; } return d; }

// inside solid geometry: nearly every way (10 of 14 directions) the first surface met is the back of a one-sided
// (front-side) surface, which isn't drawn, so the view would see through the vehicle. Glass, figures and back-side
// linings (rooms seen from inside) are fine. Returns the part of the most-met back surface, or null.
const DIRS = [[1, 0.013, 0.007], [-1, 0.011, -0.009], [0.012, 1, 0.008], [-0.01, -1, 0.013], [0.009, 0.012, 1], [-0.011, 0.007, -1], [0.58, 0.57, 0.59], [-0.57, 0.58, 0.58], [0.59, -0.57, 0.57], [-0.58, -0.58, 0.57], [0.57, 0.58, -0.59], [-0.58, 0.57, -0.58], [0.58, -0.59, -0.57], [-0.57, -0.58, -0.59]].map((d) => V(...d).normalize()); // the six axes and eight diagonals
function shutIn(tris, e) {
  const solid = tris.filter((t) => !t.glass && !t.skin), n = V(), by = new Map(); let backs = 0;
  for (const d of DIRS) {
    const hs = hits(solid, e, d); if (!hs.length) continue;
    const isBack = (t) => t.one && (n.subVectors(t.b, t.a).cross(V().subVectors(t.c, t.a)).dot(d) > 0) !== t.flip;
    const first = hs.filter((h) => h.t < hs[0].t + 1e-3); // (coincident surfaces: a drawn one among them is what you see)
    if (first.every((h) => isBack(h.tri))) { backs++; by.set(first[0].tri.who, (by.get(first[0].tri.who) || 0) + 1); }
  }
  if (backs < 10) return null;
  return [...by].sort((a, b) => b[1] - a[1])[0][0];
}
// rays ahead (and 4 and 8 degrees off) that meet glass first, or nothing solid within 1.2 m (scaled)
function sight(tris, e, st, s) {
  const right = V().crossVectors(st.fwd, st.up).normalize(), reach = 1.2 * s; let clear = 0;
  for (const [yw, pt] of [[0, 0], [0, -0.07], [0.14, 0], [-0.14, 0], [0, 0.07]]) {
    const d = st.fwd.clone().applyAxisAngle(st.up, yw).applyAxisAngle(right, pt).normalize(), hs = hits(tris, e, d), h = hs[0];
    const wall = h?.tri.glass && hs.find((x) => !x.tri.glass && x.t < h.t + 0.1 * s); // glass with a wall right behind it is no window
    if (!h || (h.tri.glass && !wall) || h.t > reach) clear++;
  }
  return clear;
}

// ---------- multi-station and odd builds ----------
function stationBuilds() {
  const out = [], mk = (name, f) => { const parts = [], add = (id, pos, o = {}) => { parts.push(newPart(id, pos, o)); return parts.length - 1; }; f(add, parts); out.push({ name, parts }); };
  mk('bomber: glass nose, pilot, top, tail and belly gunners', (add, parts) => {
    const b = add('fus_cargo', [0, 0, 0]); // (r 2.5 m, z -7 to 9.6)
    add('ck_glassnose', [0, -0.4, -7.1], { parent: b });
    add('ck_bubble', [0, 2.45, -4.6], { parent: b });
    add('ck_bubble', [0, 2.6, 1.5], { parent: b });
    add('ck_bubble', [0, 1.9, 8.6], { parent: b, rot: [0, 180, 0] });
    add('ck_bubble', [0, -2.45, 0.4], { parent: b, rot: [0, 0, 180] });
    const w = add('w_taper', [2.3, 1.2, -0.5], { parent: b }); parts.push(mirroredOf(parts[w]));
  });
  mk('twin cockpits side by side (mirrored pair)', (add, parts) => {
    const b = add('fus_sport', [0, 0, 0]); const w = add('w_taper', [0.4, -0.2, -0.3], { parent: b }); parts.push(mirroredOf(parts[w]));
    const c = add('ck_fighter', [0.6, 0.45, -1.0], { parent: b }); parts.push(mirroredOf(parts[c]));
  });
  mk('big and small canopies (resized 1.6 / 0.6)', (add, parts) => {
    const b = add('fus_light', [0, 0, 0]);
    const i = add('ck_bubble', [0, 0.55, -1.2], { parent: b }); parts[i].scale = [1.6, 1.6, 1.6];
    const j = add('ck_open', [0, 0.45, 1.2], { parent: b }); parts[j].scale = [0.6, 0.6, 0.6];
  });
  mk('canopy turned 30 degrees and tipped', (add) => { const b = add('fus_sport', [0, 0, 0]); add('ck_bubble', [0.1, 0.55, -0.6], { parent: b, rot: [8, 30, 6] }); });
  mk('airliner nose on a cargo body, resized 0.7', (add, parts) => { const b = add('fus_cargo', [0, 0, 0]); const i = add('ck_airliner', [0, 0, -4.2], { parent: b }); parts[i].scale = [0.7, 0.7, 0.7]; });
  mk('heli cabin with its own seats (no bubble nose)', (add) => { const b = add('fus_heli', [0, 0, 0]); add('fus_boom', [0, 0.38, 4.6], { parent: b }); add('r_main', [0, 1.3, 0.6], { parent: b }); });
  mk('rocket capsule, mirrored', (add, parts) => { const b = add('fus_rocket', [0, 0, 0]); add('e_rocket', [0, 0, 5.2], { parent: b }); parts.forEach((p) => { p.mirror = !p.mirror; }); });
  mk('no cockpit at all', (add) => { const b = add('fus_pod', [0, 0, 0]); add('e_piston', [0, 0, -2.2], { parent: b }); });
  for (const car of Object.keys(ROAD_CARS)) mk(`a parked ${car}`, (add) => { add(`car_${car}`, [0, 0, 0]); }); // (a low roof is easily in the driver's eyes)
  return out;
}
const resized = (d) => { const r = JSON.parse(JSON.stringify(d)); r.name = d.name + ' resized'; r.parts.forEach((q, i) => { q.scale = [[1.35, 1.35, 1.35], [0.8, 0.8, 0.8], [1.6, 1, 1.2]][i % 3]; }); return r; };
const mirrored = (d) => { const r = JSON.parse(JSON.stringify(d)); r.name = d.name + ' mirrored'; r.parts.forEach((q) => { q.pos[0] = -q.pos[0]; q.mirror = !q.mirror; q.quat = [q.quat[0], -q.quat[1], -q.quat[2], q.quat[3]]; }); return r; };

// ---------- one vehicle ----------
function check(design) {
  const ac = new Aircraft(design, REALISM.pilot || Object.values(REALISM)[0]);
  ac.root.updateMatrixWorld(true); const inv = ac.root.matrixWorld.clone().invert();
  const list = ac.stations;
  const res = [];
  for (const st of list) {
    ac.setCockpitView(st);
    const r = { name: st.name, part: st.part?.p.id || '-', at: [st.eye.x, st.eye.y, st.eye.z].map((v) => +v.toFixed(2)), issues: [] };
    if (![st.eye.x, st.eye.y, st.eye.z].every(Number.isFinite)) { r.issues.push('eye not finite'); res.push(r); continue; }
    const s = st.s || 1, all = triangles(ac, st), tris = near(all, st.eye, 3 * Math.max(1, s));
    // 1. inside the cockpit: the seat's part (with its figure). Only a cockpit buried in a body may put the eye above
    // it, and then this check confirms that there really was no seat in it that sees out: every point from the
    // figure's eyes up to the top of the cockpit is enclosed by a solid mesh or blind ahead.
    if (st.part) {
      const box = ac.built.shop.box(ac.built.V, st.part.i); for (const c of ac.built.crew) if (c.part === st.part.i) box.union(new THREE.Box3().setFromArray(c.who.triangles(4, inv.clone().multiply(c.root.matrixWorld)))); box.expandByScalar(0.05);
      if (!box.containsPoint(st.eye)) {
        let room = null; const inner = box.clone().expandByScalar(-0.08);
        if (st.eye0) for (let h = 0; h < 1.5 * s; h += 0.04 * s) {
          const p = st.eye0.clone().addScaledVector(st.up, h); if (!inner.containsPoint(p)) break; // (a seat needs head room under the top)
          if (clearance(tris, p) > 0.04 && !shutIn(near(all, p, 3 * Math.max(1, s)), p) && sight(tris, p, st, s) >= 3) { room = p; break; }
        }
        if (room) r.issues.push(`outside its cockpit (${st.part.p.id}), though ${room.toArray().map((v) => v.toFixed(2))} inside it sees out`);
        else r.note = 'cockpit buried in the body: eye above it';
      }
    }
    // 2. not in solid geometry
    const cl = clearance(tris, st.eye); r.clear = +cl.toFixed(3);
    if (cl < 0.03) r.issues.push(`${(cl * 100).toFixed(1)} cm from a surface`);
    const inside = shutIn(tris, st.eye);
    if (inside) r.issues.push(`inside a closed mesh (${inside})`);
    // 3. forward line of sight out of the glass
    const clear = sight(tris, st.eye, st, s);
    r.los = clear; if (clear < 3) r.issues.push(`forward view blocked (${clear}/5 rays clear)`);
    // 4. a car from the street: the traffic ahead and the sky over it, not the roof's edge (up to 10 degrees up, straight ahead)
    if (st.part?.d.street) { const right = V().crossVectors(st.fwd, st.up).normalize(), level = V(0, 0, -1); let up = -10; for (let k = -10; k <= 30; k += 2) { const h = hits(tris, st.eye, level.clone().applyAxisAngle(right, k * Math.PI / 180)).find((x) => !x.tri.glass); if (!h || h.t > 1.2 * s) up = k; else if (up > -10) break; } r.up = up; if (up < 10) r.issues.push(`the roof is in the way from ${up} degrees up`); }
    res.push(r);
  }
  ac.end();
  return res;
}

// A stock vehicle's seats: its main body and its cockpits. Its resized and mirrored builds prove that those seats'
// views hold when the parts are scaled and mirrored; a second stock vehicle with the same body and cockpits (Twin Pod,
// Albatross and Hornet after Kestrel and Tempest, Centipede after Jumbo, Firecracker and Stardust after Viper) adds the
// same seats in the same bodies, so only the first has them. Every stock vehicle is still checked as is. (The random
// builds resize and mirror bubble, fighter and open canopies on every body too, and the station builds odd sizes.)
const seatsOf = (p) => [p.parts[0]?.id, ...new Set(p.parts.filter((q) => PARTS[q.id]?.cat === 'cockpit').map((q) => q.id))].join(' ');
export function variedPresets(presets) { const seen = new Set(); return new Set(presets.filter((p) => !seen.has(seatsOf(p)) && seen.add(seatsOf(p)))); }
// every design the check builds (also handy to fly one: hangar.load(designs(__sky.presets).find(...)))
export function designs(presets, random = 20, seed = 7) {
  const out = [], varied = variedPresets(presets);
  for (const p of presets) out.push(p, ...(varied.has(p) ? [resized(p), mirrored(p)] : []));
  out.push(...stationBuilds(), ...randomBuilds(random, seed), ...fittingBuilds(12, seed + 24), ...bikeBuilds(8, seed + 64));
  return out;
}
export function run({ presets, random = 20, seed = 7 } = {}) {
  const out = [];
  for (const d of designs(presets, random, seed)) {
    try { out.push({ name: d.name, stations: check(d) }); } catch (e) { out.push({ name: d.name, error: String(e.stack || e) }); }
  }
  return out;
}

// ---------- Node tier (tools/test/node/run.mjs) ----------
// Building a vehicle (crew postures, cockpit views, the assembly pass, the cabin light) is ~90% of the work; the eye
// checks the rest (their ray casts only test triangles within 3 m of the eye, and skip any whose box the ray misses).
// A stock vehicle's builds (as is, then resized and mirrored where designs() has them) are one case, in that order, as
// before: what the game keeps from one build (crew postures, figures, the cabin light bake: its own caches) serves the
// next where it applies. Every other build is a case of its own. Keys: a stock vehicle's case shares 'crew:<name>'
// with meshcheck, riders and gvision, and a random, fitting or bike build its design with meshcheck's case of the same
// name ('design:<name>'), so the crew postures that worker solved for the first are kept for the second.
// SKY_COCKPIT_RANDOM / SKY_COCKPIT_SEED: cockpitcheck.py's --random / --seed.
export const nodeSuite = { files: ['src/stations.js', 'src/capsule.js', 'src/crew.js', 'kern/folk/*', 'vendor/kern/folk.js', 'kern/folk.cpp', 'src/partDetail.js', 'src/parts.js', 'src/shop.js', 'src/built.js', 'src/aircraft.js', 'src/cabinLight.js', 'src/cabKit.js', 'kern/build/*', 'kern/works.cpp', 'vendor/kern/works.js', 'src/design.js', 'assets/models/*', 'tools/test/cockpitcheck.js', 'tools/test/meshcheck.js', 'tools/test/objects.js'], headless: false };
const opts = () => ({ random: +(process.env.SKY_COCKPIT_RANDOM ?? 20), seed: +(process.env.SKY_COCKPIT_SEED ?? 7) });
let list = null;
const designList = (presets) => (list ??= designs(presets, opts().random, opts().seed));
export function cases({ presets }) {
  const all = designList(presets), out = [], varied = variedPresets(presets); let i = 0;
  for (const p of presets) { const n = varied.has(p) ? 3 : 1, is = Array.from({ length: n }, (_, k) => i + k); out.push({ id: n === 3 ? `${p.name} (as is, resized, mirrored)` : p.name, is, names: is.map((k) => all[k].name), key: 'crew:' + p.name }); i += n; }
  for (; i < all.length; i++) out.push({ id: all[i].name, is: [i], names: [all[i].name], ...(/^(random|fittings|bike) \d/.test(all[i].name) ? { key: 'design:' + all[i].name } : {}) });
  return out;
}
function checkOne(d) {
  let sts;
  try { sts = check(d); } catch (e) { return [{ name: `${d.name}: builds`, ok: false, why: String(e?.stack || e).split('\n').slice(0, 4).join(' | '), vehicle: d.name, error: true }]; }
  if (!sts.length) return [{ name: `${d.name}: no cockpit views`, ok: true, vehicle: d.name, station: null }]; // (as before: nothing to check)
  return sts.map((s) => ({ name: `${d.name}: ${s.name}`, ok: !s.issues.length, why: s.issues.join('; ') || undefined, vehicle: d.name, station: s }));
}
export function runCase(c, { presets }) {
  return c.is.flatMap((i, k) => {
    const d = designList(presets)[i];
    if (d.name !== c.names[k]) throw new Error(`design ${i} is ${d.name}, not ${c.names[k]}`);
    return checkOne(d);
  });
}
