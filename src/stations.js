// Cockpit stations: one first-person view per seat. Visual and camera only; nothing here is seen by physics.
//
// Where each eye looks and what each seat is called are sums in compiled code (kern/seats.h). Every seat a builder declares (obj.userData.seats) gets a crew figure (crew.js), and the view of that seat is from
// that figure's eyes, looking along its own forward axis, so it follows the part wherever a builder put it, at any size,
// rotation or mirror. A cockpit without a seat (the greenhouse nose) uses its part's `eye`, and a build with no
// cockpit at all gets a camera on the top of its nose. Each eye is then checked against the meshes that were really
// built (kern/build/views.h): it is moved clear of anything closer than a few centimetres (canopy frame, panel, skin), and
// raised, like a seat adjusted up, until it is out of anything solid and can see forward over the glare shield; only a canopy
// sunk so deep into a body that no seat inside it sees out lets the head come up out of it. The clearance left sets the
// near plane. From a seat, its own figure loses its head and torso (the hands, legs and controls stay), and a dark
// cabin lining that covers the windows is swapped for the skin drawn from inside (windows open).
// tools/test/cockpitcheck.py checks every view of every stock vehicle and of random builds.
import * as THREE from 'three';
import { CapsuleView } from './capsule.js';
import { noWorld } from './worldK.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// ---------- what's round a seat that isn't the vehicle's own ----------
// (its people, a capsule's cabin: the page's meshes) as kern/build/views.h takes it: triangles in the vehicle's space and what each is (solid.h S_*)
const GLASS = 1, CLEAR = 2, BACK = 4, BOTH = 8, BODY = 64;
function trianglesOf(root, inv) {
  const p = [], how = [], v = V(), m = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || o.material.blending === THREE.AdditiveBlending) return; const g = o.geometry, P = g.attributes.position, ix = g.index, n = ix ? ix.count : P.count, at = new Map(), M = o.material; m.multiplyMatrices(inv, o.matrixWorld);
    const h = (M.transparent ? CLEAR | ((M.opacity ?? 1) < 0.75 ? GLASS : 0) : 0) | (M.side === THREE.BackSide ? BACK : M.side === THREE.DoubleSide ? BOTH : 0);
    for (let k = 0; k < n; k++) { const i = ix ? ix.getX(k) : k; let q = at.get(i); if (!q) { v.fromBufferAttribute(P, i).applyMatrix4(m); at.set(i, (q = [v.x, v.y, v.z])); } p.push(q[0], q[1], q[2]); if (k % 3 === 2) how.push(h); }
  });
  return { p, how };
}
const someone = (c, inv) => { const p = c.who.triangles(1, new THREE.Matrix4().multiplyMatrices(inv, c.root.matrixWorld)); return { p, how: new Uint8Array(p.length / 9).fill(BODY) }; }; // (one of its people)
const boxOf = (q) => { const b = new THREE.Box3(), v = V(); for (let i = 0; i < q.p.length; i += 3) b.expandByPoint(v.fromArray(q.p, i)); return b; };

// ---------- the sums: kern/seats.h, one call for the frames and one for what each seat is ----------
const KINDS = ['', 'airline', 'driver', 'space', 'heli', 'boat'], ROLES = ['', 'pilot', 'crew']; // (kern/seats.h K_*, R_*; any other: 0)
const NAMES = ['Captain', 'Driver', 'Astronaut', 'Pilot', 'Helm', 'Rider', 'Nose camera', 'Medic', 'Passenger', 'First officer', 'Co-pilot', 'Bomb aimer', 'Tail gunner', 'Belly gunner', 'Nose gunner', 'Top gunner', 'Gunner']; // (kern/seats.h CAPTAIN ...)
const ASKED = 21, FRAME = 15, SEAT = 12; // (numbers each: seats::Asked, Frame, Seat)
const given = (E, A) => { const p = E.aalloc(A.length * 8 + 8) >>> 0; new Float64Array(E.memory.buffer, p, A.length).set(A); return p; };
const back = (E, p, n) => new Float64Array(E.memory.buffer, p >>> 0, n);
// each seat's frame (body space) from a figure's or a part's matrix and the eye in it: eye, forward and up, the turn, the seat's scale, the room to clear.
// ask: [{ m, eye, tilt }] or, with no cockpit at all, [{ box }]: a camera on top of the nose of that body
function framesOf(ask) {
  const E = noWorld().E; E.areset(); const A = new Float64Array(ask.length * ASKED);
  ask.forEach((q, i) => A.set(q.box ? [1, ...q.box.min.toArray(), ...q.box.max.toArray()] : [0, ...q.m.elements, ...q.eye.toArray(), q.tilt || 0], i * ASKED));
  const F = back(E, E.seatFrames(given(E, A), ask.length), ask.length * FRAME);
  return ask.map((_, i) => { const k = i * FRAME; return { eye: V().fromArray(F, k), fwd: V().fromArray(F, k + 3), up: V().fromArray(F, k + 6), q: new THREE.Quaternion().fromArray(F, k + 9), s: F[k + 13], clear0: F[k + 14] }; });
}
// Names and near planes, once every eye is settled: the first flying seat is the Pilot (Captain on an airliner's left seat,
// Driver in a car, the astronaut in a capsule); the others by what they are and where they sit from the pilot. The pilot goes first.
function nameStations(list, ac) {
  if (!list.length) return;
  const E = noWorld().E, box = ac.built.box; E.areset(); const A = new Float64Array(list.length * SEAT);
  list.forEach((s, i) => A.set([s.part ? ac.parts.indexOf(s.part) : -1, Math.max(0, ROLES.indexOf(s.role)), Math.max(0, KINDS.indexOf(s.kind)), +!!s.bike, +!!s.noSeat, +(s.part?.p.id === 'ck_glassnose'), s.eye.x, s.eye.y, s.eye.z, s.fwd.z, s.up.y, s.clear], i * SEAT));
  const out = back(E, E.seatNames(given(E, A), list.length, box.min.z, box.max.z), 1 + list.length * 3), P = list[out[0]];
  list.forEach((s, i) => { const [name, n, near] = out.subarray(1 + i * 3, 4 + i * 3); s.name = n ? `${NAMES[name]} ${n}` : NAMES[name]; s.near = near; }); // (Gunner 1, Gunner 2)
  list.sort((a, b) => (a === P ? -1 : b === P ? 1 : 0));
}

// Build the stations of an Aircraft (after its visuals are assembled). Returns [{ name, part, crew, eye, q, fwd, up,
// s (seat scale), near, clear, los, buried }] in body (root) space, the pilot first.
export function buildStations(ac) {
  const B = ac.built, list = []; if (!B) return list; const root = ac.root; root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), ask = [];
  for (const p of ac.parts) {
    const crews = B.crew.filter((c) => c.part === p.i);
    for (const c of crews) {
      const live = c.root.matrix.clone(), bike = c.ctl === 'bars';
      // the eye follows the figure's head: a motorbike rider moves on the bike (bends over the tank, tucks, leans into
      // turns); a seated pilot or driver only sways a little with the g (stationEye keeps that close to the seat's eye)
      list.push({ part: p, crew: c.root, rig: c.who, role: c.role || 'pilot', kind: c.kind || 'light', bike, live }); ask.push({ m: live, eye: c.who.eye, tilt: bike ? -0.36 : 0 }); // (a rider looks down the road over the bars)
    }
    if (!crews.length && p.d.cat === 'cockpit' && p.d.eye) { // a cockpit without a seat (a glazed nose): its part's eye, looking ahead and down
      list.push({ part: p, crew: null, role: 'pilot', kind: 'light', noSeat: true }); ask.push({ m: p.m, eye: V(...p.d.eye), tilt: -0.26 });
    }
  }
  if (!list.length) { // no cockpit at all: a camera on top of the nose of the main body
    const body = ac.parts.find((p) => ['fuselage', 'cockpit'].includes(p.d.cat)) || ac.parts[0];
    if (body) { list.push({ part: null, crew: null, role: 'pilot', kind: 'light', noSeat: true }); ask.push({ box: B.shop.box(B.V, body.i) }); }
  }
  // a crew riding inside a round body (the Rocket's capsule) looks out from capsule.js's cabin: padded walls, its
  // windows, a panel; the body is swapped for it while you sit there. Its seat looks up the body, out of the nose windows.
  const cab = CapsuleView.for(ac);
  list.forEach((st, i) => { if (cab && st.part === cab.part && st.crew) { ask[i] = { m: cab.part.m, eye: cab.L.eye }; st.cabin = cab; } });
  framesOf(ask).forEach((f, i) => Object.assign(list[i], f));
  const people = new Map(B.crew.map((c) => { const q = someone(c, inv); q.box = boxOf(q); q.part = c.part; return [c.root, q]; })), vbox = B.box.clone(); for (const q of people.values()) vbox.union(q.box);
  for (const st of list) {
    st.eye0 = st.eye.clone();
    const box = st.part ? B.shop.box(B.V, st.part.i) : null; if (box) for (const q of people.values()) if (q.part === st.part.i) box.union(q.box);
    const gone = st.cabin ? [st.cabin.part, ...st.cabin.inside].map((q) => q.i) : []; let extra = [...people].filter(([r, q]) => r !== st.crew && !gone.includes(q.part)).map(([, q]) => q);
    if (st.cabin) { st.cabin.root.updateMatrixWorld(true); extra = [...extra, trianglesOf(st.cabin.root, inv)]; } // (settled against the cabin it will see)
    const r = B.shop.view(B.V, { eye: st.eye, fwd: st.fwd, up: st.up, s: st.s, clear: st.clear0, box, all: vbox, extra, gone });
    Object.assign(st, { los: r.los < 0 ? undefined : r.los, shut: r.shut, buried: r.buried, clear: r.clear, linings: r.linings }); st.eye.copy(r.eye);
    if (st.live) st.eyeRest = st.rig.eyeNow(V()).applyMatrix4(st.live); // (the rider's pose when it was settled)
  }
  nameStations(list, ac);
  return list;
}

// The station's eye now (body space): it follows the crew figure's head (keeping the seat's settling offset).
const _e = V(), _sc = V();
// A seated crew's eye moves only with the g (their torso swayed by a pull, a turn, a push of the throttle; not by the
// head turning to look round, which the stick drives): no further
// from where the seat was settled than 40% of the clearance it was settled with (the near plane is at 50%), so the
// canopy and panel never clip.
export function stationEye(st, out = V()) {
  if (!st.live) return out.copy(st.eye);
  if (st.bike) return out.copy(st.rig.eyeNow(_e).applyMatrix4(st.live)).add(st.eye).sub(st.eyeRest);
  const d = st.rig.gEye(_e); // (rig space)
  const k = d.length(); if (k < 1e-6) return out.copy(st.eye);
  d.transformDirection(st.live).multiplyScalar(k * _sc.setFromMatrixScale(st.live).x); // (into body space)
  d.clampLength(0, Math.min(0.05 * (st.s || 1), 0.4 * (st.clear ?? st.clear0 ?? 0.05)));
  return out.copy(st.eye).add(d);
}

// First person at station `st` (or none): its own figure's head and torso go, everyone else stays.
export function showStation(list, st, built) {
  if (st === list.cur) return;
  for (const s of list) s.rig?.firstPerson(s === st);
  const was = list.cur; if (was?.linings?.n) built.open(was.part.i, was.linings, false); if (st?.linings?.n) built.open(st.part.i, st.linings, true); // see out of the windows a lining covers
  for (const s of list) if (s.cabin && s.cabin !== st?.cabin) s.cabin.set(false);
  st?.cabin?.set(true);
  list.cur = st;
}
