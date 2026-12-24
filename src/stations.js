// Cockpit stations: one first-person view per seat. Visual and camera only; nothing here is seen by physics.
//
// Every seat a builder declares (obj.userData.seats) gets a crew figure (crew.js), and the view of that seat is from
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
import { crewLodGeos } from './crewLod.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// ---------- what's round a seat that isn't the vehicle's own ----------
// (its people, a capsule's cabin: the page's meshes) as kern/build/views.h takes it: triangles in the vehicle's space and what each is (solid.h S_*)
const GLASS = 1, CLEAR = 2, BACK = 4, BOTH = 8, BODY = 64;
function trianglesOf(root, inv) {
  const p = [], how = [], v = V(), m = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || o.material.blending === THREE.AdditiveBlending) return; const g = o.isSkinnedMesh ? crewLodGeos(o)[1] || o.geometry : o.geometry, P = g.attributes.position, ix = g.index, n = ix ? ix.count : P.count, at = new Map(), M = o.material; if (o.isSkinnedMesh) o.skeleton.update(); m.multiplyMatrices(inv, o.matrixWorld);
    const h = o.isSkinnedMesh ? BODY : (M.transparent ? CLEAR | ((M.opacity ?? 1) < 0.75 ? GLASS : 0) : 0) | (M.side === THREE.BackSide ? BACK : M.side === THREE.DoubleSide ? BOTH : 0);
    for (let k = 0; k < n; k++) { const i = ix ? ix.getX(k) : k; let q = at.get(i); if (!q) { (o.isSkinnedMesh ? o.getVertexPosition(i, v) : v.fromBufferAttribute(P, i)).applyMatrix4(m); at.set(i, (q = [v.x, v.y, v.z])); } p.push(q[0], q[1], q[2]); if (k % 3 === 2) how.push(h); }
  });
  return { p, how };
}
const boxOf = (q) => { const b = new THREE.Box3(), v = V(); for (let i = 0; i < q.p.length; i += 3) b.expandByPoint(v.fromArray(q.p, i)); return b; };

// The station's frame (body space): eye, forward and up from a figure / part matrix (mirrors and scale taken out).
function frameOf(m, eyeLocal, inv, tilt = 0) {
  const mm = new THREE.Matrix4().multiplyMatrices(inv, m);
  const eye = eyeLocal.clone().applyMatrix4(mm), fwd = V(0, 0, -1).transformDirection(mm), up0 = V(0, 1, 0).transformDirection(mm);
  const right = V().crossVectors(fwd, up0).normalize(); if (tilt) fwd.applyAxisAngle(right, tilt);
  const up = V().crossVectors(right, fwd).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, fwd.clone().negate()));
  const s = Math.cbrt(Math.abs(mm.determinant()));
  return { eye, fwd, up, q, s };
}

// Names: the first flying seat is the Pilot (Captain on an airliner's left seat, Driver in a car, the astronaut in a
// capsule); the others by what they are and where they sit from the pilot.
function nameStations(list, ac) {
  if (!list.length) return;
  const fwdOK = (s) => s.fwd.z < -0.7 && s.up.y > 0.5;
  const flying = list.filter((s) => s.role === 'pilot' && !s.noSeat);
  let P = flying.find(fwdOK) || flying[0] || list[0];
  const sameCk = list.filter((s) => s.part === P.part && s.role === 'pilot');
  if (P.kind === 'airline' && sameCk.length > 1) P = sameCk.reduce((a, b) => (b.eye.x < a.eye.x ? b : a)); // the captain sits on the left
  const box = ac.built.box;
  const len = box.max.z - box.min.z;
  const first = { airline: 'Captain', driver: 'Driver', space: 'Astronaut', heli: 'Pilot', boat: 'Helm' }; // (a boat's skipper is at the helm)
  for (const s of list) {
    if (s === P) { s.name = s.bike ? 'Rider' : first[s.kind] || (s.noSeat && !s.part ? 'Nose camera' : 'Pilot'); continue; }
    const d = s.eye.clone().sub(P.eye), id = s.part ? s.part.p.id : '';
    if (s.part === P.part) s.name = s.role === 'crew' ? (s.kind === 'heli' ? 'Medic' : 'Passenger') : s.kind === 'airline' ? 'First officer' : 'Co-pilot';
    else if (id === 'ck_glassnose') s.name = 'Bomb aimer';
    else if (s.kind === 'driver') s.name = s.bike ? 'Rider' : 'Passenger';
    else if (s.fwd.z > 0.5) s.name = 'Tail gunner';
    else if (s.up.y < -0.3 || d.y < -0.8) s.name = 'Belly gunner';
    else if (Math.abs(d.z) < 1.5 && Math.abs(d.x) > 0.8 && Math.abs(d.y) < 0.6) s.name = s.role === 'crew' ? 'Passenger' : 'Co-pilot';
    else if (d.z < -1) s.name = 'Nose gunner';
    else if (s.eye.z > box.max.z - len * 0.2) s.name = 'Tail gunner';
    else if (d.z > 1) s.name = 'Top gunner';
    else s.name = 'Gunner';
  }
  const count = new Map(), k = new Map(); for (const s of list) count.set(s.name, (count.get(s.name) || 0) + 1);
  for (const s of list) if (count.get(s.name) > 1) { const n = (k.get(s.name) || 0) + 1; k.set(s.name, n); s.name += ' ' + n; } // Gunner 1, Gunner 2
  list.sort((a, b) => (a === P ? -1 : b === P ? 1 : 0));
}

// Build the stations of an Aircraft (after its visuals are assembled). Returns [{ name, part, crew, eye, q, fwd, up,
// s (seat scale), near, clear, los, buried }] in body (root) space, the pilot first.
export function buildStations(ac) {
  const B = ac.built, list = []; if (!B) return list; const root = ac.root; root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), one = new THREE.Matrix4();
  for (const p of ac.parts) {
    const crews = B.crew.filter((c) => c.part === p.i && c.rig.eye);
    for (const c of crews) {
      const r = c.rig, live = c.root.matrix.clone(), f = frameOf(live, r.eye, one, r.ctl === 'bars' ? -0.36 : 0); // (a rider looks down the road over the bars)
      // the eye follows the figure's head: a motorbike rider moves on the bike (bends over the tank, tucks, leans into
      // turns); a seated pilot or driver only sways a little with the g (stationEye keeps that close to the seat's eye)
      list.push({ part: p, crew: c.root, rig: r, role: r.role || 'pilot', kind: r.kind || 'light', bike: r.ctl === 'bars', live, ...f });
    }
    if (!crews.length && p.d.cat === 'cockpit' && p.d.eye) { // a cockpit without a seat (a glazed nose): its part's eye, looking ahead and down
      const f = frameOf(p.m, V(...p.d.eye), one, -0.26);
      list.push({ part: p, crew: null, role: 'pilot', kind: 'light', noSeat: true, ...f });
    }
  }
  if (!list.length) { // no cockpit at all: a camera on top of the nose of the main body
    const body = ac.parts.find((p) => ['fuselage', 'cockpit'].includes(p.d.cat)) || ac.parts[0];
    if (body) {
      const b = B.shop.box(B.V, body.i);
      const e = V((b.min.x + b.max.x) / 2, b.max.y + 0.12, b.min.z + (b.max.z - b.min.z) * 0.22);
      list.push({ part: null, crew: null, role: 'pilot', kind: 'light', noSeat: true, eye: e, fwd: V(0, 0, -1), up: V(0, 1, 0), q: new THREE.Quaternion(), s: 1 });
    }
  }
  const people = new Map(B.crew.map((c) => { const q = trianglesOf(c.root, inv); q.box = boxOf(q); q.part = c.part; return [c.root, q]; })), vbox = B.box.clone(); for (const q of people.values()) vbox.union(q.box);
  // a crew riding inside a round body (the Rocket's capsule) looks out from capsule.js's cabin: padded walls, its
  // windows, a panel; the body is swapped for it while you sit there. Its seat looks up the body, out of the nose windows.
  const cab = CapsuleView.for(ac);
  for (const st of list) if (cab && st.part === cab.part && st.crew) Object.assign(st, frameOf(cab.part.m, cab.L.eye, one), { cabin: cab });
  for (const st of list) {
    st.eye0 = st.eye.clone();
    st.clear0 = THREE.MathUtils.clamp(0.07 * st.s, 0.035, 0.12);
    const box = st.part ? B.shop.box(B.V, st.part.i) : null; if (box) for (const q of people.values()) if (q.part === st.part.i) box.union(q.box);
    const gone = st.cabin ? [st.cabin.part, ...st.cabin.inside].map((q) => q.i) : []; let extra = [...people].filter(([r, q]) => r !== st.crew && !gone.includes(q.part)).map(([, q]) => q);
    if (st.cabin) { st.cabin.root.updateMatrixWorld(true); extra = [...extra, trianglesOf(st.cabin.root, inv)]; } // (settled against the cabin it will see)
    const r = B.shop.view(B.V, { eye: st.eye, fwd: st.fwd, up: st.up, s: st.s, clear: st.clear0, box, all: vbox, extra, gone });
    Object.assign(st, { los: r.los < 0 ? undefined : r.los, shut: r.shut, buried: r.buried, clear: r.clear, linings: r.linings }); st.eye.copy(r.eye); st.near = THREE.MathUtils.clamp(st.clear * 0.5, 0.02, 0.2);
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
