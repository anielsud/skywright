import { def, smoothProfile } from './parts.js';
import { V } from './partDetail.js';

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
export const TC = { z0: -2.3, z1: 2.3, split: 0.05,
  w: table([[-2.3, 0.2], [-1.7, 0.4], [-0.9, 0.47], [0.6, 0.47], [1.6, 0.42], [2.3, 0.18]]),
  h: table([[-2.3, 0.02], [-1.55, 0.44], [-0.8, 0.56], [0.1, 0.55], [1.2, 0.49], [2.3, 0.04]]) };
export const tcPt = (z, a, k = 1) => { const w = TC.w(z) * k, h = TC.h(z) * k, c = Math.cos(a); return V(Math.sin(a) * w, -0.06 + (h + 0.06) * Math.sign(c) * Math.abs(c) ** 0.75, z); }; // a = -pi/2 (left base) .. pi/2 (right base)
def({ id: 'ck_tandem', cat: 'cockpit', name: 'Tandem Canopy', desc: 'Small raked two-seat canopy: the pilot in front, a second crew member behind. Sits on top of a long body.', mass: 320, hp: 500, color: 0x2b2f37,
  eye: [0, 0.36, -0.95] });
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
