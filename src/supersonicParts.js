// Parts for very fast, very high flying (built for the SR-71 Blackbird, usable anywhere):
//   - Chined Body: a long blended fuselage with sharp chines running forward to the nose, widening into a shelf that
//     blends into a wing passing through it.
//   - Spike Ramjet: a turbo-ramjet nacelle with a pointed inlet spike at the front (it slides back as the Mach number
//     climbs) and a big ejector nozzle at the back. It pushes harder the faster it goes, all the way to about Mach 3,
//     and keeps burning much higher than a fighter engine (aircraft.js: engine.ram).
//   - All-Moving Fin: the whole fin turns on a spindle above a short fixed root (tilt it inwards on top of engines).
//   - Tandem Canopy: a small raked two-seat canopy: a pilot under glass, the second crew member under a hatch behind.
// They register into PARTS like parts.js's own (same fields, same build(color, { detail }) contract). Everything is
// procedural and built in part space, so any size, mirror or position works.
import * as THREE from 'three';
import { tubeOf } from './tubeFast.js';
import { def, smoothProfile } from './parts.js';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { V, Bag, pipe, shell, ringLoft, capHoles } from './partDetail.js';
import { tandemInterior } from './jetCockpit.js';

// a smooth function of z through control points [[z, v], ...] (catmull-rom, tabulated)
export function table(pts, n = 300) {
  const c = smoothProfile(pts, n), z0 = c[0][0], z1 = c.at(-1)[0];
  return (z) => {
    if (z <= z0) return c[0][1]; if (z >= z1) return c.at(-1)[1];
    let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m][0] <= z) lo = m; else hi = m; }
    const a = c[lo], b = c[hi]; return a[1] + (b[1] - a[1]) * ((z - a[0]) / (b[0] - a[0] || 1));
  };
}

// ---------- Chined Body ----------
def({ id: 'fus_chine', cat: 'fuselage', name: 'Chined Body', desc: 'Long blended speed body with sharp chines to the nose. Put a thin delta wing through it. Made for Mach 3.', mass: 24000, hp: 9000, color: 0x2b2f37, frontal: 0.4 });

// ---------- Spike Ramjet ----------
// Local: the inlet lip at z = 0, the nacelle back to the ejector at z = L. The spike (userData.spike) pokes out in front;
// planeDetail.updateDetail slides it aft with the Mach number (locked forward below Mach 1.6, fully back by 3.2).
const RJ = { L: 15.5, R: 1.2, spikeTravel: 0.66, fanZ: 2.0, nozZ: 13.6 };
export const RAMJET = RJ;
def({ id: 'e_ramjet', cat: 'engine', name: 'Spike Ramjet', desc: 'Turbo-ramjet with an inlet spike. Pushes harder the faster you go, up to about Mach 3, and breathes very high. Full throttle for the afterburner.', mass: 2800, hp: 4000, color: 0x3a3e46, frontal: 0.4, // (the inlet swallows most of the front)
  engine: { type: 'jet', thrust: 62000, ab: 106000, spool: 4.5, sound: 'jet', ram: true } });

// ---------- All-Moving Fin ----------
// Built span-up like parts.js's fins (span +Y, thickness along X, chord along +Z from the leading edge): a short fixed
// root and, above a hairline gap, the whole fin turning on a spindle. One control strip (the whole fin).
const FIN = { span: 2.8, root: 3.4, tip: 1.2, sweep: 2.3, thick: 0.05, stub: 0.1, hinge: 0.98, axis: 0.4 }; // axis: spindle at this chord fraction of the middle
def({ id: 't_allmove', cat: 'tail', name: 'All-Moving Fin', desc: 'The whole fin turns, not just a rudder. Tilt it inwards on top of your engines, like a Blackbird.', mass: 260, hp: 1300, color: 0x2b2f37,
  attach: 'fin', allMoving: true, wing: FIN });

// ---------- Tandem Canopy ----------
// Origin at the middle of the base. The pilot sits under a raked glass canopy in front; the second crew member behind
// under a hatch with two small windows. Sits on top of a body (its base sinks a little into the skin).
const TC = { z0: -2.3, z1: 2.3, split: 0.05,
  w: table([[-2.3, 0.2], [-1.7, 0.4], [-0.9, 0.47], [0.6, 0.47], [1.6, 0.42], [2.3, 0.18]]),
  h: table([[-2.3, 0.02], [-1.55, 0.44], [-0.8, 0.56], [0.1, 0.55], [1.2, 0.49], [2.3, 0.04]]) };
const tcPt = (z, a, k = 1) => { const w = TC.w(z) * k, h = TC.h(z) * k, c = Math.cos(a); return V(Math.sin(a) * w, -0.06 + (h + 0.06) * Math.sign(c) * Math.abs(c) ** 0.75, z); }; // a = -pi/2 (left base) .. pi/2 (right base)
function tcSurface(za, zb, NZ, NA, k = 1) {
  const rings = []; for (let j = 0; j <= NZ; j++) { const z = za + (zb - za) * (j / NZ), ring = []; for (let i = 0; i <= NA; i++) ring.push(tcPt(z, -Math.PI / 2 + Math.PI * (i / NA), k)); rings.push(ring); }
  const pos = [], idx = [], uv1 = [], row = NA + 1;
  rings.forEach((r) => r.forEach((p, i) => { pos.push(p.x, p.y, p.z); uv1.push(p.z, (i / NA) * 1.6); }));
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NA; i++) { const a = j * row + i, b = (j + 1) * row + i, c = (j + 1) * row + i + 1, d = j * row + i + 1; idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function tandemCanopy(c, lv) {
  const g = new THREE.Group(), paint = PM.skin(c), { z0, z1, split } = TC, b = new Bag(), nb = new Bag();
  // pilot's glass and the second crew member's hatch (closed underneath, below the base)
  g.add(new THREE.Mesh(tcSurface(z0, split, lv ? 22 : 10, lv ? 24 : 12), PM.canopy(0x2a3440)));
  // (a shell, not capped at the base: a lid there cut through the second crew member at the chest)
  const hatch = lv ? shell(tcSurface(split, z1, 18, 24), 0.02) : capHoles(tcSurface(split, z1, 8, 12)); g.add(new THREE.Mesh(hatch, paint));
  // frames: windscreen bow, the arch between the two, a sill round the base
  const bow = (z, rad) => { const pts = []; for (let i = 0; i <= 18; i++) pts.push(tcPt(z, -Math.PI / 2 + Math.PI * (i / 18), 1.012)); return pipe(pts, rad, 6, 48); };
  b.add(bow(-1.62, 0.03), paint); b.add(bow(split, 0.04), paint);
  const sill = []; for (let i = 0; i < 40; i++) { const t = i / 40, z = t < 0.5 ? z0 + 0.04 + (z1 - z0 - 0.08) * (t * 2) : z1 - 0.04 - (z1 - z0 - 0.08) * ((t - 0.5) * 2), sgn = t < 0.5 ? 1 : -1; sill.push(tcPt(z, sgn * Math.PI / 2, 1.0).add(V(sgn * 0.02, 0.0, 0))); }
  b.add(tubeOf(new THREE.CatmullRomCurve3(sill, true), 120, 0.035, 6, true), paint);
  // the windscreen centre post (a V windscreen) and a frame line along the top of the pilot's hood
  { const pts = []; for (let i = 0; i <= 8; i++) pts.push(tcPt(-1.62 - 0.6 * (i / 8) ** 1.3, 0, 1.012)); b.add(pipe(pts, 0.022, 6, 24), paint); }
  if (lv) {
    // two small side windows in the hatch (glass panes standing just proud of it, framed)
    for (const sgn of [1, -1]) {
      const ctr = tcPt(0.85, sgn * 0.95, 1.0), n = tcPt(0.85, sgn * 0.95, 1.1).sub(ctr).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n), m = new THREE.Matrix4().compose(ctr.clone().addScaledVector(n, 0.006), q, V(1, 1, 1));
      const pane = new THREE.CircleGeometry(0.13, 20); pane.scale(1.4, 1, 1); pane.applyMatrix4(m); b.add(pane, PM.windscreen());
      const fr = new THREE.TorusGeometry(0.13, 0.014, 4, 24); fr.scale(1.4, 1, 1); fr.applyMatrix4(m); b.add(fr, paint);
    }
    // the cockpit tub under the glass and the hatch (it sinks into the body it sits on): the seats and panel stand on its floor
    { const rings = [-0.06, -0.72].map((y) => { const r = []; for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, z = -1.95 * Math.cos(a); r.push(V(Math.sin(a) * TC.w(z) * 0.9, y, z)); } return r; });
      const tub = new THREE.Mesh(ringLoft(rings, true, true), PM.seat()); tub.userData.ownTub = true; g.add(tub); } // (planeDetail swaps it for one from the skin's opening when seated on a body)
    // the seats' risers (the tub floor at -0.72 and both seats on risers: the seats sat on a floor 10 cm under the cushion, no room for legs)
    for (const [y, z] of [[-0.48, -0.78], [-0.53, 1.02]]) { const h = y - 0.03 + 0.72, rs = new THREE.BoxGeometry(0.3, h, 0.28); rs.translate(0, -0.72 + h / 2, z); b.add(rs, M.darkMetal()); }
    // the rudder pedals' mounts on the floor (crew.js draws the pedals at the pilot's controls.pedZ / pedY)
    for (const sx of [-1, 1]) { const pm = new THREE.BoxGeometry(0.07, 0.07, 0.1); pm.translate(sx * 0.112, -0.685, -1.2); b.add(pm, M.darkMetal()); }
    // the bulkhead between the two cockpits, under the arch
    { const sh = new THREE.Shape(); sh.moveTo(-TC.w(split) * 0.9, -0.72); for (let i = 0; i <= 16; i++) { const p = tcPt(split, -Math.PI / 2 + Math.PI * (i / 16), 0.985); sh.lineTo(p.x, p.y); } sh.lineTo(TC.w(split) * 0.9, -0.72); sh.closePath();
      const bh = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }); bh.translate(0, 0, split + 0.03); g.userData.bulkhead = bh; } // (painted with the stations: tandemInterior)
    // both stations (jetCockpit.js): ejection seats, consoles, the panels, glare shield, periscope; the crew's seats
    tandemInterior(g, b, nb, { T: TC, tcPt, split, paint });
  } else {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.14), PM.seat()); seat.position.set(0, -0.12, -0.48); g.add(seat);
  }
  b.to(g); nb.to(g, true);
  return g;
}
def({ id: 'ck_tandem', cat: 'cockpit', name: 'Tandem Canopy', desc: 'Small raked two-seat canopy: the pilot in front, a second crew member behind. Sits on top of a long body.', mass: 320, hp: 500, color: 0x2b2f37,
  eye: [0, 0.36, -0.95], build: tandemCanopy });
// for planeDetail's canopy seat (the skirt down to the body when it sits on a body): th runs round the base from the
// front, ph from the base (0) over the top (pi/2)
// Signed distance-like value of a point (part coordinates) to the glass and hatch volume (< 0 inside): planeDetail cuts
// the opening in the body skin the canopy sinks into with it
export const TANDEM_VOL = (x, y, z) => {
  if (z < TC.z0 || z > TC.z1) return Math.max(TC.z0 - z, z - TC.z1) + 0.01;
  const w = TC.w(z), H = TC.h(z) + 0.06, yy = y + 0.06; if (yy <= 0) return Math.abs(x) - w;
  return (Math.hypot(x / w, (yy / H) ** (4 / 3)) - 1) * Math.min(w, H); // (the section: x = w sin a, y + 0.06 = H cos^0.75 a)
};
export const TANDEM_SHAPE = (th, ph) => tcPt(-(TC.z1 - 0.04) * Math.cos(th), (Math.sin(th) >= 0 ? 1 : -1) * (Math.PI / 2 - ph));
