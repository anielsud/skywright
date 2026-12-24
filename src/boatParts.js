import { def } from './parts.js';

// ---------- hull lofting ----------
// A station: { z, yk (keel), hc, yc (chine half-width, height), hg, ys (gunwale), yd (deck / cockpit floor), t (gunwale
// cap width) }. dense(): stations every `step` metres, linear between the given ones, then the shape lines (not the
// deck drops) eased with a light smoothing pass.
const KEYS = ['yk', 'hc', 'yc', 'hg', 'ys', 't'];
export function dense(S, step = 0.1) {
  const out = [];
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1], n = Math.max(1, Math.round((b.z - a.z) / step));
    for (let k = 0; k < n; k++) { const t = k / n, o = { z: a.z + (b.z - a.z) * t }; for (const key of [...KEYS, 'yd']) o[key] = a[key] + (b[key] - a[key]) * t; out.push(o); }
  }
  out.push({ ...S.at(-1) });
  for (let pass = 0; pass < 3; pass++) {
    const prev = out.map((s) => ({ ...s }));
    for (let i = 1; i < out.length - 1; i++) for (const key of KEYS) out[i][key] = (prev[i - 1][key] + 2 * prev[i][key] + prev[i + 1][key]) / 4;
  }
  return out;
}
// station lookup (interpolated) at z
export function stationAt(S, z) {
  if (z <= S[0].z) return S[0]; if (z >= S.at(-1).z) return S.at(-1);
  for (let i = 1; i < S.length; i++) if (S[i].z >= z) { const a = S[i - 1], b = S[i], t = (z - a.z) / (b.z - a.z || 1), o = { z }; for (const k of [...KEYS, 'yd']) o[k] = a[k] + (b[k] - a[k]) * t; return o; }
  return S.at(-1);
}
export const st = (z, yk, hc, yc, hg, ys, yd, t) => ({ z, yk, hc, yc, hg, ys, yd, t });

// ---------- the hulls ----------
export const SPEED_TRANSOM = { y: 0.86, z: 3.2 }; // where an outboard clamps on

export const SKI_TRANSOM = { y: -0.12, z: 1.6 };

export const PONTOON_TRANSOM = { y: 0.55, z: 3.25 };

// Workboat: a beamy, high-bowed hull with a working deck behind bulwarks, a fat rubber fender all round and a bow pudding.
export const WORK = dense([
  st(-5.0, 1.15, 0.0, 1.25, 0.0, 2.05, 2.05, 0.0), st(-4.6, 0.35, 0.8, 0.65, 1.0, 1.95, 1.6, 0.16), st(-3.8, -0.25, 1.45, 0.28, 1.6, 1.8, 1.42, 0.16),
  st(-2.5, -0.52, 1.7, 0.12, 1.78, 1.66, 1.3, 0.16), st(0.0, -0.6, 1.76, 0.06, 1.82, 1.55, 1.24, 0.16), st(3.5, -0.56, 1.72, 0.06, 1.78, 1.5, 1.2, 0.16),
  st(4.75, -0.44, 1.62, 0.1, 1.68, 1.5, 1.2, 0.16), st(4.85, -0.42, 1.61, 0.11, 1.67, 1.5, 1.5, 0.16), st(5.0, -0.38, 1.6, 0.13, 1.65, 1.5, 1.5, 0.16),
]);
export const WORK_DECK = (z) => stationAt(WORK, z).yd;
export const WORK_BOTTOM = (x, z) => { const s = stationAt(WORK, z); return s.yk + (s.yc - s.yk) * Math.min(1, Math.abs(x) / Math.max(0.01, s.hc)); };

// ---------- propulsion ----------
// Outboard motor. Origin: where its clamp bracket sits on the transom's top edge (the transom face at z = 0, the motor
// behind it at +z). The whole motor swivels about the steering axis to steer; the propeller is at the foot of the leg.
export const OB = { pivotZ: 0.32, prop: [0, -1.22, 0.66], legBot: -1.2 };
// Propeller and rudder under the hull (an inboard engine drives it through the shaft). Origin: the strut's foot on the
// hull bottom. The rudder blade (behind the propeller) turns to steer.
export const IB = { prop: [0, -0.42, 0.42], rudder: [0, -0.42, 0.85] };
// Water jet: an intake under the hull, a pump behind it and a nozzle out of the transom that swivels to steer.
// Origin: the bottom of the transom on the keel line (the transom face at z = 0).
export const WJ = { intake: [0, -0.02, -0.75], nozzle: [0, 0.1, 0.34], pivotZ: 0.12 };

// ---------- fittings ----------
// Water cannon (a fire monitor): a pedestal, a swivel body and a nozzle aimed forward and up. The smoke button turns
// the water on (main.js / effects.js shoot it from userData-free data: d.cannon).
export const CANNON = { tip: [0, 0.88, -0.86], dir: [0, 0.42, -0.91] };

// ---------- the parts ----------
// boatHull: { planing (0 = a displacement hull, 1 = gets up on the plane), cp (bottom pressure coefficient), lat (keel
// grip against sliding sideways), turn (how hard Arcade/Pilot let it turn, rad/s at speed), bank (lean into a turn) }
def({ id: 'h_speed', cat: 'boat', name: 'Speedboat Hull', desc: 'Deep-V speedboat with a windscreen, bucket seats and a helm. Add an Outboard at the back!', mass: 700, hp: 2400, color: 0xc8102e,
  boatHull: { planing: 1, cp: 0.42, lat: 2.6, turn: 0.75, bank: 0.42 } });
def({ id: 'h_pontoon', cat: 'boat', name: 'Pontoon Deck', desc: 'Two big tubes under a party deck with couches and a fence. Slow, steady and very hard to tip.', mass: 820, hp: 2600, color: 0x1d4e89,
  boatHull: { planing: 0.55, cp: 0.3, lat: 1.8, turn: 0.55, bank: 0.12 } });
def({ id: 'h_jetski', cat: 'boat', name: 'Jet Ski Hull', desc: 'A little hull you ride like a motorbike. Put a Water Jet at the back. Zoom!', mass: 260, hp: 1100, color: 0xf2b705,
  boatHull: { planing: 1, cp: 0.42, lat: 2.4, turn: 1.1, bank: 0.55 } });
def({ id: 'h_work', cat: 'boat', name: 'Workboat Hull', desc: 'Big tough hull for tugs and fireboats, with a rubber fender all round. Put a Wheelhouse on deck.', mass: 3800, hp: 9000, color: 0xc8102e,
  boatHull: { planing: 0.3, cp: 0.3, lat: 3.2, turn: 0.45, bank: 0.16 } });

// marine: { kind, thrust (N), vmax (m/s), propAt (what must be under water), thrustAt, steer (rad of swivel / rudder),
// pivotZ (the steering axis, part-local z) }
def({ id: 'm_outboard', cat: 'boat', name: 'Outboard Motor', desc: 'Clamps on the back of a boat and swivels to steer. Its propeller must be in the water.', mass: 220, hp: 900, color: 0x15161a,
  engine: { type: 'marine', kind: 'swivel', thrust: 7600, vmax: 25, propAt: OB.prop, thrustAt: OB.prop, steer: 0.5, pivotZ: OB.pivotZ, sound: 'outboard', idleRpm: 750, maxRpm: 3400, cyl: 6 } });
def({ id: 'm_inboard', cat: 'boat', name: 'Prop & Rudder', desc: 'An inboard engine turns a big propeller under the hull; the rudder behind it steers. Fit it underneath, at the back.', mass: 420, hp: 1400, color: 0x2b2d31,
  engine: { type: 'marine', kind: 'rudder', thrust: 12000, vmax: 17, propAt: IB.prop, thrustAt: IB.prop, rudderAt: IB.rudder, rudderArea: 0.18, steer: 0.6, pivotZ: IB.rudder[2], sound: 'inboard', idleRpm: 600, maxRpm: 2600, cyl: 8 } });
def({ id: 'm_jet', cat: 'boat', name: 'Water Jet', desc: 'Sucks water in underneath and squirts it out the back. The nozzle swivels to steer. Great for jet skis.', mass: 90, hp: 700, color: 0x8b9097,
  engine: { type: 'marine', kind: 'swivel', thrust: 4400, vmax: 27, propAt: WJ.intake, thrustAt: WJ.nozzle, steer: 0.42, pivotZ: WJ.pivotZ, sound: 'jetski', idleRpm: 1200, maxRpm: 4200, cyl: 3 } });
def({ id: 'b_wheelhouse', cat: 'boat', name: 'Wheelhouse', desc: 'A cabin with windows all round and the captain at the wheel. Put it on a big deck.', mass: 650, hp: 2000, color: 0xc8102e });
def({ id: 'b_cannon', cat: 'boat', name: 'Water Cannon', desc: 'A fire monitor. Press the smoke button (or Space) to squirt water!', mass: 60, hp: 500, color: 0xc8102e, smoke: true, cannon: CANNON });

// ---------- where things go on the stock boats (design.js presets) ----------
export const BOAT_AT = {
  speedOutboard: [0, SPEED_TRANSOM.y, SPEED_TRANSOM.z],
  skiJet: [0, SKI_TRANSOM.y, SKI_TRANSOM.z],
  pontoonOutboard: [0, PONTOON_TRANSOM.y, PONTOON_TRANSOM.z],
  workDeck: WORK_DECK, workBottom: WORK_BOTTOM,
};
