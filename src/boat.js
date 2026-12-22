// Boats: a hull measured, and what a boat is made of (detectBoat), for any vehicle with a boat hull (boatParts.js). Floating,
// planing and steering are compiled code (kern/flight.h boatFrame, boatForces); nothing of it runs for planes, cars, bikes or seaplanes.
//
// The hull floats by its real shape. Each hull part is measured once (hullColumns): vertical rays through its hull
// meshes give columns of solid hull (bottom, top, plan area, the bottom's normal). Every substep each column that dips
// into the water is pushed up by the weight of the water it displaces (Archimedes), at the middle of its wet part, so a
// heeled or trimmed hull rights itself the way its shape says, and a hull loaded at one end sits down at that end.
// Columns over land do nothing: on a beach or a trailer a boat just sits on its hull points (aircraft.contacts).
//
// Moving through the water:
//   - planing: the bottom presses on the water it moves into, ½ρ·cp·(v·n)·|v| on each wet panel. At speed that lifts
//     the hull until only its after part is wet: up on the plane. Below planing speed the hull drags its own bow wave
//     (a resistance hump, worst at a Froude number of ~0.5) and its stern sinks into the trough: the bow rises, then
//     levels out as it gets over the hump. Displacement hulls (planing 0) meet a wall at hull speed instead.
//   - drag: skin friction on the wet bottom, the wave hump, and a keel that stops it sliding sideways.
//   - waves: a gentle swell (wave) moves the water every column sees: the boat bobs and pitches over it.
//   - the motors (engine.type 'marine') push only while their propeller / jet intake is under water (it fades out as
//     it breaks the surface). Outboards and jets swivel their thrust to steer; a propeller and rudder steers with the
//     rudder in the flow (the propeller's wash keeps it working at low speed). Brake = reverse thrust.
//   - Arcade / Pilot help: the steering sets a turn rate, the boat leans into its turns (a little in Sim too, as a V
//     hull does), the bow can't rear past ~13°, and a boat stuck upside down is set upright after 2 s.
import * as THREE from 'three';
import { PARTS } from './parts.js';
import { clamp } from './noise.js';

const G = 9.81, RHO = 1000;
const _m3 = new THREE.Matrix3();
const NX = 8, NZ = 15; // (an even number across: no column right on a V hull's keel line) // columns across and along each hull part

// ---------- measuring a hull ----------
const colCache = new Map();
// Columns of a hull part in its own frame: [{ x, z, y0, y1 (one solid interval), dx, dz, n (outward normal of the
// bottom, for the lowest interval only) }]
export function hullColumns(id) {
  if (colCache.has(id)) return colCache.get(id);
  const d = PARTS[id], obj = d.build(d.color, { detail: 0 }); obj.updateMatrixWorld(true);
  const meshes = []; obj.traverse((m) => { if (m.isMesh && m.userData.hull) meshes.push(m); });
  const box = new THREE.Box3(); for (const m of meshes) box.expandByObject(m);
  const out = [];
  if (!meshes.length || box.isEmpty()) { colCache.set(id, out); return out; }
  const sides = new Map(); for (const m of meshes) { sides.set(m, m.material.side); m.material = m.material.clone(); m.material.side = THREE.DoubleSide; }
  const rc = new THREE.Raycaster(), dir = new THREE.Vector3(0, -1, 0), size = box.getSize(new THREE.Vector3()), dx = size.x / NX, dz = size.z / NZ;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = box.min.x + (i + 0.5) * dx, z = box.min.z + (j + 0.5) * dz;
    rc.set(new THREE.Vector3(x, box.max.y + 1, z), dir); rc.far = size.y + 2;
    const hits = rc.intersectObjects(meshes, false).sort((a, b) => b.point.y - a.point.y), ys = [];
    let low = null;
    for (const h of hits) { if (!ys.length || ys.at(-1) - h.point.y > 2e-3) ys.push(h.point.y); low = h; }
    if (ys.length < 2) continue;
    const iv = []; if (ys.length % 2) iv.push([ys.at(-1), ys[0]]); else for (let k = 0; k < ys.length; k += 2) iv.push([ys[k + 1], ys[k]]);
    const n = low.face.normal.clone().transformDirection(low.object.matrixWorld); if (n.y > 0) n.negate();
    iv.sort((a, b) => a[0] - b[0]);
    iv.forEach(([y0, y1], k) => { if (y1 - y0 > 0.01) out.push({ x, z, y0, y1, dx, dz, n: k === 0 ? n.toArray() : null }); });
  }
  for (const m of meshes) { m.material.dispose(); }
  obj.traverse((m) => m.geometry?.dispose?.());
  colCache.set(id, out); return out;
}

// The columns of a whole design (or of an Aircraft's parts) in the design frame. parts: [{ id, m: Matrix4, ref }]
function designColumns(parts) {
  const cols = [], p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), ex = new THREE.Vector3(), ez = new THREE.Vector3();
  for (const { id, m, ref } of parts) {
    const H = PARTS[id]?.boatHull; if (!H) continue;
    _m3.getNormalMatrix(m); const L3 = new THREE.Matrix3().setFromMatrix4(m);
    let across = 1; { const cs = hullColumns(id); across = Math.max(1, new Set(cs.map((c) => c.x.toFixed(4))).size); }
    for (const c of hullColumns(id)) {
      p0.set(c.x, c.y0, c.z).applyMatrix4(m); p1.set(c.x, c.y1, c.z).applyMatrix4(m);
      ex.set(c.dx, 0, 0).applyMatrix3(L3); ez.set(0, 0, c.dz).applyMatrix3(L3);
      const dA = ex.clone().cross(ez).length(), axis = p1.clone().sub(p0), h = axis.length();
      if (h < 1e-3 || dA < 1e-5) continue;
      cols.push({ b: p0.clone(), a: axis, h, dA, n: c.n ? new THREE.Vector3(...c.n).applyMatrix3(_m3).normalize() : null, side: ez.length() / across, ref, H });
    }
  }
  return cols;
}

// Level, at rest: the height of the hull's lowest point above the water when it floats (negative: how deep the keel
// sits), the waterline's plan, and whether it floats at all. design-frame columns, mass (kg).
function floatLevel(cols, mass) {
  if (!cols.length) return null;
  let lo = Infinity, hi = -Infinity, cap = 0; for (const c of cols) { lo = Math.min(lo, c.b.y, c.b.y + c.a.y); hi = Math.max(hi, c.b.y, c.b.y + c.a.y); cap += c.dA * c.h; }
  const disp = (wl) => { let v = 0; for (const c of cols) { const y0 = Math.min(c.b.y, c.b.y + c.a.y), y1 = Math.max(c.b.y, c.b.y + c.a.y); v += c.dA * c.h * clamp((wl - y0) / Math.max(1e-4, y1 - y0), 0, 1); } return v; };
  const need = mass / RHO; if (need >= cap) return { wl: hi, sinks: true, cap, lo, hi };
  let a = lo, b = hi; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (disp(m) < need) a = m; else b = m; }
  return { wl: (a + b) / 2, sinks: false, cap, lo, hi };
}

// ---------- design analysis (design.js analyze) ----------
// For a design with a boat hull: { cols, level (design-frame waterline height, at rest), sinks, motors: [{ id, wet: is
// the propeller / intake under water at rest }] }, or null.
export function boatLayout(design, mass, partMatrix) {
  const parts = [], m = new THREE.Matrix4();
  for (const p of design.parts) if (PARTS[p.id]) parts.push({ id: p.id, m: partMatrix(p, m).clone(), ref: p });
  const cols = designColumns(parts); if (!cols.length) return null;
  const fl = floatLevel(cols, mass), motors = [];
  for (const { id, m: mm } of parts) { const e = PARTS[id].engine; if (e?.type !== 'marine') continue; const at = new THREE.Vector3(...e.propAt).applyMatrix4(mm); motors.push({ id, wet: !!fl && at.y < fl.wl - 0.05 }); }
  return { cols: cols.length, level: fl?.wl ?? 0, sinks: !!fl?.sinks, motors };
}

// ---------- the flight model's side ----------
// After the parts are built (aircraft.js constructor). What the boat is (its state: flightK.js Boat), or null for anything else.
export function detectBoat(ac) {
  if (ac.isHeli || !ac.parts.some((p) => p.d.boatHull)) return null;
  const cols = designColumns(ac.parts.filter((p) => p.d.boatHull).map((p) => ({ id: p.p.id, m: p.m, ref: p })));
  if (!cols.length) return null;
  let zMin = Infinity, zMax = -Infinity, Awp = 0, planing = 0, turn = 0, bank = 0;
  for (const c of cols) { zMin = Math.min(zMin, c.b.z); zMax = Math.max(zMax, c.b.z); if (c.n) { Awp += c.dA; planing += c.H.planing * c.dA; turn += c.H.turn * c.dA; bank += c.H.bank * c.dA; } }
  const motors = [];
  for (const p of ac.parts) {
    const e = p.d.engine, E = p.engine; if (e?.type !== 'marine') continue;
    const P = (v) => (v ? new THREE.Vector3(...v).applyMatrix4(p.m) : null);
    E.propAt_ = P(e.propAt); E.thrustAt_ = P(e.thrustAt); E.rudderAt_ = P(e.rudderAt); E.fwd_ = new THREE.Vector3(0, 0, -1).transformDirection(p.m); Object.defineProperty(E, 'bite', { get() { return this.grab; } }); // (bite: the engine sound: a propeller out of the water over-revs)
    motors.push({ part: p, e: E, def: e, thrustAt: E.thrustAt_, get steer() { return E.swing; }, get bite() { return E.grab; } });
  }
  const L = Math.max(1, zMax - zMin);
  return {
    cols, motors, L, Awp, planing: Awp ? planing / Awp : 1, turn: Awp ? turn / Awp : 0.6, bank: Awp ? bank / Awp : 0.3,
    cH: 2 * 0.45 * Math.sqrt(RHO * G * ac.mass / Math.max(0.5, Awp)), // heave damping per m² of wet bottom (ζ ≈ 0.45)
  };
}

// Visual: outboards, nozzles and rudders swing with the steering (aircraft.updateVisuals).
export function boatVisuals(ac) {
  for (const mo of ac.boat.motors) { const s = mo.part.obj.userData.strut; if (s) s.rotation.y += (mo.steer * (mo.part.p.mirror ? -1 : 1) - s.rotation.y) * 0.3; }
}
