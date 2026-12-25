// The crew capsule of a round body (the Rocket Stage), made here and kept in assets/models/parts.bin.gz (bake.mjs): where
// its windows are, the launch couch, the glazing cars.mjs cuts into the outside, and the first-person cabin that
// src/capsule.js swaps the body for. One window layout, worked out from the body's profile and its seat, drives both
// halves, so the windows you look out of from inside are the ones on the outside.
import * as THREE from 'three';
import { M } from '../../../src/materials.js';
import { V, pipe, Bag, seatGeo, clipGeometry } from '../../../src/partDetail.js';
import { profileR } from '../../../src/capsule.js';
import { cabinPad, cabinWall, cabinRib, cabinDeck, cabinPanel, cabinScreen, cabinKnob, cabinSeat, cabinGlass } from '../../../src/partMaterials.js';

// Where the crew's eye and the windows go, in the body's own frame, from its profile and the (first) seat:
//   eye: on the axis just nose-wards of the seat (a capsule crew lies with the head towards the nose);
//   side portholes left and right, level with the eye, to look straight out of;
//   a ring of four windows on the nose's shoulder (where it has narrowed to ~88 % of the body), ahead and round the
//   middle of the forward view, like a capsule's forward windows.
// Windows: { az (rad from +x towards +y), z, r (m, along the skin) }.
export function capsuleLayout(prof, seat) {
  const R = Math.max(...prof.map((q) => q[1])), zs = seat[2], eye = V(0, 0.06 * R, zs - 0.45);
  let zf = prof[0][0]; for (let z = prof[0][0]; z < zs; z += 0.01) if (profileR(prof, z) >= 0.88 * R) { zf = z; break; }
  const wins = [];
  for (const az of [0, Math.PI]) wins.push({ az, z: zs - 0.65, r: 0.333 * R, side: true });
  for (let k = 0; k < 4; k++) wins.push({ az: Math.PI / 4 + (k * Math.PI) / 2, z: zf, r: 0.24 * R });
  const zAft = zs + 0.5, zNose = Math.min(zf - 0.6, prof.find((q) => q[1] > 0.3 * R)?.[0] ?? zf - 0.6); // the cabin's ends
  return { R, eye, wins, zAft, zNose };
}

// The crew's launch couch in that layout (body frame): a seatGeo seat under the eye, its back behind the head, on a
// deck. The crew lie in it on their backs, facing the nose (with the body standing on its tail for launch, that's
// facing the sky, pressed into the couch by the climb), and the first-person interior has the same couch.
// (Its back 18 cm behind the eye at the cushion, about 30 at the eye's height: a seated person's eye. It was 10 cm
// further back, which put the eye well ahead of where the head lies.)
export function capsuleCouch(L) {
  return { at: [0, -0.62 * L.R, L.eye.z + 0.18], dims: [0.56, 0.8, 0.5, 0.18], floor: -0.66 * L.R };
}

// signed distance (m, along the skin of radius rr) from a point (at angle az, along at z) to the edge of a window: < 0 inside it
export const winD = (w, az, z, rr) => { let da = az - w.az; da = Math.atan2(Math.sin(da), Math.cos(da)); return Math.hypot(da * rr, z - w.z) - w.r; };
// a point on the surface of revolution (radius from the profile, plus off) at arc length s round from the window centre
const onSkin = (prof, w, s, dz, off) => { const z = w.z + dz, rr = profileR(prof, z) + off, a = w.az + s / profileR(prof, w.z); return V(Math.cos(a) * rr, Math.sin(a) * rr, z); };
export const loop = (prof, w, rr, off, n = 40) => Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI * 2; return onSkin(prof, w, Math.sin(a) * rr, Math.cos(a) * rr, off); });
// a disc of glass laid on the curved skin
export function glassDisc(prof, w, rr, off) {
  const g = new THREE.CircleGeometry(rr, 28), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const p = onSkin(prof, w, P.getX(i), P.getY(i), off); P.setXYZ(i, p.x, p.y, p.z); }
  g.computeVertexNormals(); return g;
}

// a surface of revolution about z (outward normals), angle from +x towards +y like the layout, open ends
// (uv in metres: round the wall, along z)
export function revolveXY(pts, segs) {
  const pos = [], uv = [], idx = [], row = segs + 1;
  for (const [z, r] of pts) for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI * 2; pos.push(Math.cos(a) * r, Math.sin(a) * r, z); uv.push(a * r, z); }
  for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < segs; i++) { const a = j * row + i, b = a + row; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------- first-person ----------
// the cabin, in the body's own frame
export function capsuleCabin(prof, L) {
  const g = new THREE.Group(), b = new Bag(), eye = L.eye, R = L.R;
  // padded wall: the skin less 5 cm from the nose to the aft bulkhead, the windows cut out of it
  const pts = []; for (let z = L.zNose; z <= L.zAft + 1e-6; z += 0.04) pts.push([z, profileR(prof, z) - 0.05]);
  let wall = revolveXY(pts, 72);
  const P = wall.attributes.position, d = new Float32Array(P.count), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); d[i] = Math.min(...L.wins.map((w) => winD(w, Math.atan2(v.y, v.x), v.z, Math.hypot(v.x, v.y)))); }
  wall = clipGeometry(wall, d) || wall;
  const wm = new THREE.Mesh(wall, cabinPad()); wm.castShadow = true; wm.receiveShadow = true; g.add(wm); // (casts: the sun only gets in through the windows)
  // end caps: aft bulkhead (faces the crew) and the little dome cap at the nose end
  const rA = profileR(prof, L.zAft) - 0.05, aft = new THREE.CircleGeometry(rA, 48); aft.rotateY(Math.PI); aft.translate(0, 0, L.zAft); b.add(aft, cabinWall());
  const rN = profileR(prof, L.zNose) - 0.05, nose = new THREE.CircleGeometry(rN, 32); nose.translate(0, 0, L.zNose); b.add(nose, cabinWall());
  // windows: frame rings on the inside wall and a faint pane where the skin is
  for (const w of L.wins) {
    b.add(pipe(loop(prof, w, w.r + 0.01, -0.06), 0.035, 8, 80), M.darkMetal());
    b.add(pipe(loop(prof, w, w.r - 0.005, -0.03), 0.012, 6, 60), M.steel());
    b.add(glassDisc(prof, w, w.r + 0.01, -0.025), cabinGlass());
  }
  // ribs round the wall between the windows, and a floor deck under the seat and the panel
  for (let z = L.zAft - 0.15; z > L.zNose + 0.25; z -= 0.45) {
    if (L.wins.some((w) => Math.abs(z - w.z) < w.r + 0.08)) continue;
    const rr = profileR(prof, z) - 0.065, ring = new THREE.TorusGeometry(rr, 0.025, 6, 48); ring.translate(0, 0, z); b.add(ring, cabinRib());
  }
  const couch = capsuleCouch(L);
  { const fy = couch.floor, z0 = eye.z - 0.85, z1 = L.zAft, rows = [];
    for (let z = z0; z <= z1 + 1e-6; z += 0.05) { const r = profileR(prof, z) - 0.055, hw = Math.sqrt(Math.max(0, r * r - fy * fy)); rows.push([z, hw]); }
    const pos = [], idx = []; rows.forEach(([z, hw], k) => { pos.push(-hw, fy, z, hw, fy, z); if (k) { const a = (k - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
    const deck = new THREE.BufferGeometry(); deck.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); deck.setIndex(idx); deck.computeVertexNormals();
    deck.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, n) => n % 3 !== 1), 2)); b.add(deck, cabinDeck()); }
  // seat under the eye, its back behind the head
  const st = seatGeo(...couch.dims); st.translate(...couch.at); b.add(st, cabinSeat());
  // instrument panel ahead and below the line of sight, tilted up to face the crew, standing on the floor of the cabin
  const pz = eye.z - 0.58, py = eye.y - 0.44 * R, tilt = -0.6, pw = Math.min(0.85, 0.95 * R), ph = 0.3;
  const face = new THREE.Matrix4().makeRotationX(tilt).setPosition(0, py, pz);
  const slab = new THREE.BoxGeometry(pw, ph, 0.06); slab.applyMatrix4(face); b.add(slab, cabinPanel());
  const fy = -0.66 * R, foot = new THREE.BoxGeometry(pw * 0.5, Math.max(0.05, py - fy), 0.05); foot.translate(0, (py + fy) / 2, pz + 0.05); b.add(foot, cabinPanel()); // the panel's pedestal, down to the deck
  const onFace = (geo, x, y) => { geo.applyMatrix4(new THREE.Matrix4().makeTranslation(x, y, 0.035)); geo.applyMatrix4(face); return geo; };
  // three screens: a green trajectory, an amber gauge, a blue map
  [-0.3, 0, 0.3].forEach((x, k) => { b.add(onFace(new THREE.PlaneGeometry(0.21, 0.145), x * pw, 0.045), cabinScreen(k)); });
  for (const [k, x] of [-0.36, -0.22, -0.08, 0.08, 0.22, 0.36].entries()) { const btn = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12); btn.rotateX(Math.PI / 2); b.add(onFace(btn, x * pw, -0.1), cabinKnob([0xffd400, 0xffffff, 0x4cd486][k % 3])); }
  const big = new THREE.CylinderGeometry(0.04, 0.045, 0.03, 20); big.rotateX(Math.PI / 2); b.add(onFace(big, 0.42 * pw, 0.08), cabinKnob(0xe53935)); // the big red button
  // a hand controller on the right of the seat
  const stick = new THREE.CylinderGeometry(0.018, 0.022, 0.2, 10); stick.rotateX(-0.3); stick.translate(0.26, -0.5 * R, eye.z - 0.1); b.add(stick, cabinPanel());
  const grip = new THREE.SphereGeometry(0.035, 12, 8); grip.translate(0.26, -0.4 * R, eye.z - 0.13); b.add(grip, cabinKnob(0x222222));
  b.to(g);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } }); // (casters are also drawn by the warm-up frame: no shader compiles mid-flight)
  return g;
}
