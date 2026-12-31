// Extra parts for the stock vehicles: a buggy tub and roll cage, knobby off-road and monster tyres on long-travel
// suspension, a light bar, a rear wing, a pickup body for monster trucks and a bubble-nosed helicopter cabin.
// They register into PARTS like parts.js's own (same fields, same build(color, { detail }) contract), so the hangar,
// physics and save codes treat them like any other part.
import * as THREE from 'three';
import { PARTS, def } from './parts.js';
import { M } from './materials.js';
import { V, pipe } from './partDetail.js';
import * as CK from './cabKit.js';
import { heliShellM } from './partMaterials.js';

export const hbox = (w, h, d, x, y, z) => { const q = new THREE.BoxGeometry(w, h, d); q.translate(x, y, z); return q; };
const roll = (r, L, m, along = 'y') => { const g = new THREE.CapsuleGeometry(r, Math.max(0.001, L - 2 * r), 2, 8); if (along === 'x') g.rotateZ(Math.PI / 2); if (along === 'z') g.rotateX(Math.PI / 2); return m ? g.applyMatrix4(m) : g; };
// The two-seat crew bay of a helicopter cabin: seats (on seatGeo's surfaces at (+-0.3, sy, sz)) on boxes down to the
// deck at fl, the collective's housing between them, and the crew's seats: the pilot on the right (cyclic from the
// deck between the knees, collective on the left between the seats, pedals on the deck), a rescue medic on the left,
// feet on the deck. The seats as a light helicopter's (Robinson R44, Bell 206, from photographs): grey leather,
// each cushion a channelled centre panel between stuffed side rolls with piping down the seams, a rolled front edge
// on the seat; the back cushion and a headrest in a moulded shell (CK.shellLoft: a solid back seen from behind, the
// headrest its narrower top), a tubular frame round the seat's base with struts to the shell, the shoulder harness
// through slots in the shell down to its inertia reel on the back, lap-belt anchors at the sides; the seat boxes
// panelled, the collective's housing with its slotted cover and friction knob.
export function heliCrewBay(b, fl, sy, sz) {
  const dk = M.paint(0x2b2d31, 'matte'), [w, bH, pL, tl] = [0.42, 0.6, 0.38, 0.22], pt = sy + 0.02 + 0.126 * w, lth = CK.leather(), lth2 = CK.leather(0x5d6066), belt = CK.webbing(0xd9dcdf);
  const shellM = heliShellM(), alu = CK.sheetAlu(0x7d828a), c = 0.06, t = 0.018, top = bH + 0.17, hr = bH + 0.075; // (back cushion depth, shell wall, the headrest's top and centre)
  const ease = (a, b2, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b2 - a))); return u * u * (3 - 2 * u); };
  const hwAt = (s) => 0.218 - 0.088 * ease(bH - 0.04, bH + 0.03, s); // the shell's half-width: the back, then the headrest
  for (const sx of [-0.3, 0.3]) {
    const m = CK.seatM([sx, sy, sz], tl), P = (x, s2, d) => V(x, s2, d).applyMatrix4(m); // (x across, s up the back's line, d behind its face)
    // the back's shell, from the seat up past the shoulders to the headrest's rounded top
    { const fr = [], N = V(0, Math.sin(tl), -Math.cos(tl)), at = (s2, hw) => fr.push({ o: P(0, s2, 0), N, hw, f: 0.012 });
      for (let s2 = 0.0; s2 < top - 0.05; s2 += s2 > bH - 0.08 && s2 < bH + 0.06 ? 0.025 : 0.09) at(s2, hwAt(s2));
      for (const a of [0, 0.6, 1.0, 1.3, Math.PI / 2]) { const s2 = top - 0.05 + 0.05 * Math.sin(a); at(s2, hwAt(s2) - 0.05 + 0.05 * Math.cos(a)); }
      CK.shellLoft(b, fr, { c, t, R: 0.03, Ri: 0.012, bulge: 0.004 }, shellM, shellM); }
    // the back cushion: a channelled centre panel between side rolls, piping down the seams; the headrest's pad
    { const s0 = 0.03, s1 = bH - 0.05, g = CK.cushion(0.25, s1 - s0, c - 0.004, 0.015, 0, 5, [4, 20, 1]); g.translate(0, (s0 + s1) / 2, (c - 0.004) / 2 + 0.002); g.applyMatrix4(m); b.add(g, lth);
      for (const x of [-0.16, 0.16]) { const rg = roll(0.034, s1 - s0, null); rg.scale(1, 1, 0.9); rg.translate(x, (s0 + s1) / 2, 0.025); b.add(rg.applyMatrix4(m), lth);
        b.add(pipe([P(Math.sign(x) * 0.126, s0 + 0.02, -0.001), P(Math.sign(x) * 0.126, s1 - 0.02, -0.001)], 0.0045, 5, 2), lth2); }
      const hd = c + 0.005, hp = CK.cushion(0.2, 0.12, hd, 0.02, 0, 0, [4, 4, 2]); hp.translate(0, hr, hd / 2 - 0.006); hp.applyMatrix4(m); b.add(hp, lth); }
    // the seat: a base cushion on the box, a channelled centre panel on it between side rolls, a rolled front edge
    { const zf = sz + 0.035 - pL, zb = sz + 0.035, zc = (zf + zb) / 2, base = CK.cushion(w, 0.06, pL, 0.022, 0, 0, [6, 2, 6]); base.translate(sx, pt - 0.042, zc); b.add(base, lth);
      const cen = CK.cushion(0.25, 0.02, pL - 0.08, 0.008, 0, 0, [4, 1, 4]); cen.translate(sx, pt - 0.01, zc + 0.03); b.add(cen, lth);
      for (const x of [-0.155, 0.155]) { b.add(roll(0.03, pL - 0.05, new THREE.Matrix4().makeTranslation(sx + x, pt - 0.026, zc + 0.02), 'z'), lth); b.add(pipe([V(sx + Math.sign(x) * 0.126, pt + 0.0005, zb - 0.02), V(sx + Math.sign(x) * 0.126, pt + 0.0005, zf + 0.06)], 0.0045, 5, 2), lth2); }
      b.add(roll(0.033, w - 0.03, new THREE.Matrix4().makeTranslation(sx, pt - 0.031, zf + 0.036), 'x'), lth);
      for (const x of [-0.045, 0.045]) b.add(pipe([V(sx + x, pt + 0.0005, zb - 0.03), V(sx + x, pt + 0.0005, zf + 0.08)], 0.002, 4, 2), lth2); // the centre panel's channels (sewn, piped)
      // the frame: a tube round the base, struts from its back corners to the shell
      const yb = pt - 0.08, xo = w / 2 + 0.012; b.add(pipe([V(sx - xo, yb, zb + 0.01), V(sx - xo, yb, zf - 0.005), V(sx + xo, yb, zf - 0.005), V(sx + xo, yb, zb + 0.01)], 0.01, 6, 12), alu);
      for (const s2 of [-1, 1]) b.add(pipe([V(sx + s2 * xo, yb, zb + 0.01), P(s2 * (hwAt(0.3) - 0.03), 0.3, c + t + 0.006)], 0.009, 6, 2), alu); }
    // the shoulder harness: down the cushion, through slots in the shell to the inertia reel on its back; the lap belts' anchors
    { const sl = bH - 0.035, rear = c + t + 0.004, reel = CK.box(b, m, [0, bH - 0.25, rear + 0.025], [0.17, 0.08, 0.05], CK.blackM()); void reel;
      for (const dx of [-0.075, 0.075]) { CK.strap(b, [P(dx, bH - 0.16, -0.004), P(dx, sl - 0.012, -0.004), P(dx, sl, 0.02), P(dx, sl - 0.012, rear + 0.006), P(dx * 0.7, bH - 0.21, rear + 0.006)], 0.045, 0.004, belt, V(0, Math.sin(tl), -Math.cos(tl)));
        const sg = new THREE.CapsuleGeometry(0.008, 0.04, 2, 6); sg.rotateZ(Math.PI / 2); sg.scale(1, 1, 1.6); sg.translate(dx, sl, rear - 0.004); sg.applyMatrix4(m); b.add(sg, CK.blackM()); } }
    b.add(hbox(0.34, pt - 0.075 - fl, 0.3, sx, (fl + pt - 0.075) / 2, sz - 0.16), dk); // each seat on a box down to the deck
    for (const dx of [-0.1, 0.1]) { const fr = new THREE.BoxGeometry(0.004, pt - 0.075 - fl - 0.04, 0.26); fr.translate(sx + dx * 1.72, (fl + pt - 0.075) / 2, sz - 0.16); b.add(fr, lth2); } // the box's side panels
    for (const s of [-1, 1]) { const an = new THREE.BoxGeometry(0.012, 0.05, 0.03); an.translate(sx + s * (w / 2 + 0.026), pt - 0.04, sz + 0.0); b.add(an, M.steel()); }
  }
  b.add(hbox(0.06, sy + 0.03 - fl, 0.14, 0.05, (fl + sy + 0.03) / 2, sz), dk); // the collective's housing (its pivot on top)
  b.add(hbox(0.05, 0.006, 0.12, 0.05, sy + 0.033, sz), CK.sheetAlu(0x6d7279)); // its slotted cover
  { const k = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12); k.rotateZ(Math.PI / 2); k.translate(0.09, sy - 0.03, sz - 0.03); b.add(k, CK.blackM()); } // the friction knob, outboard (towards the pilot)
  const py = sy + 0.02, pz = sz - 0.18, fit = { dims: [w, bH, pL, tl], floor: fl }, dy = fl - py; // (the seat point: the crew's rig origin)
  const housing = { name: 'collective housing', box: [0.05, (fl + sy + 0.03) / 2, sz], size: [0.06, sy + 0.03 - fl, 0.14] };
  return [
    { p: [0.3, py, pz], s: 0.8, obstacles: [housing], fit: { ...fit, at: [0.3, sy, sz], feet: 'pedals' },
      controls: { stickBase: [0, dy + 0.04, -0.23], stickLen: 0.48, collBase: [-0.25, 0.01, 0.18], collLen: 0.34, pedZ: -0.42, pedY: dy + 0.01 } },
    { p: [-0.3, py, pz], s: 0.8, role: 'crew', obstacles: [housing], fit: { ...fit, at: [-0.3, sy, sz] } },
  ];
}

// ---------- parts ----------
def({ id: 'fus_buggy', cat: 'fuselage', name: 'Buggy Tub', open: true, desc: 'Low, tough off-road racer body with a bumper and nerf bars. Add a cage, a motor and big wheels.', mass: 260, hp: 1100, color: 0x15161a });
def({ id: 'fus_truck', cat: 'fuselage', name: 'Monster Truck Body', desc: 'Pickup body on a ladder frame. Made for giant wheels.', mass: 620, hp: 2200, color: 0x1d4e89, eye: [-0.3, 1.0, -0.2], mudFlaps: true, axles: 'solid' });
def({ id: 'fus_heli', cat: 'fuselage', name: 'Heli Cabin', desc: 'Helicopter cabin with an engine hump. Bubble Nose in front, Tail Boom behind, rotor on top.', mass: 260, hp: 1100, color: 0xc8102e });
def({ id: 'ck_heli', cat: 'cockpit', name: 'Bubble Nose', desc: 'Wrap-around glass helicopter nose with two seats. Bolts to the front of a Heli Cabin.', mass: 70, hp: 300, color: 0xc8102e, eye: [0.3, 0.4, 0.02] });

// What an off-road corner is made with (tools/models/parts/cars.mjs); steers: PARTS[id].gear.steer.
export const CORNERS = {
  c_offroad: { r: 0.5, w: 0.42, len: 0.55, limit: 10, hp: 900, color: 0xd9a400 }, c_offroad_steer: { r: 0.5, w: 0.42, len: 0.55, limit: 10, hp: 900, color: 0xd9a400 },
  c_bigfoot: { r: 0.85, w: 0.72, len: 0.7, limit: 12, hp: 1600, color: 0xc8102e, arm: 0.35, blocks: 16, lugs: true },
};
const cornerDef = (id, name, desc, mass, steer) => { const o = CORNERS[id]; def({ id, cat: 'car', name, desc, mass, hp: o.hp, color: o.color, attach: 'gear', gear: { len: o.len, r: o.r, steer, brake: true, drive: true, limit: o.limit, k: 3 } }); };
cornerDef('c_offroad', 'Off-Road Wheel', 'Knobby tyre on long-travel suspension. Drives. Put them at the back.', 55, false);
cornerDef('c_offroad_steer', 'Off-Road Steering Wheel', 'Knobby tyre on long-travel suspension. Drives and steers. Put them at the front.', 57, true);
cornerDef('c_bigfoot', 'Monster Tyre', 'Gigantic knobby tyre that drives and steers. Climb over anything.', 140, true);
// Solid axles: monster tyres ride on one beam per pair (kern/fittings.h), like a real monster truck; so does anything on a
// truck body (PARTS.fus_truck.axles). Everything else gets independent wishbones and half shafts.
PARTS.c_bigfoot.axle = 'solid';
PARTS.c_monster.axle = 'solid';

def({ id: 'c_rollcage', cat: 'car', name: 'Roll Cage', desc: 'Steel tube cage. Looks tough and keeps the driver safe when you flip.', mass: 45, hp: 1400, color: 0xe8601c });
def({ id: 'c_lightbar', cat: 'car', name: 'Light Bar', desc: 'Four big spotlights for racing through the night.', mass: 8, hp: 200, color: 0x1a1b1e });
def({ id: 'c_rearwing', cat: 'car', name: 'Rear Wing', desc: 'Big racing wing on two struts. Just for looks (and bragging).', mass: 16, hp: 400, color: 0x15161a });

def({ id: 'fus_rocket', cat: 'fuselage', name: 'Rocket Stage', desc: 'Tall fuel tank with a pointy nose. Rocket engines at the bottom, fins at the back: it launches standing up!', mass: 1600, hp: 3000, color: 0xf2f2ee });

// ---------- the street's cars (roadCar.js) ----------
// Got into where they are parked, never built with: `street` keeps them out of the hangar's parts. The body has its engine in it; its wheels are the parked one's, on short springs.
// top speeds (m/s) and pushes (N) about what such a car has
// (all: every wheel drives it, not only the back ones; r: its wheels'; eye: the driver's, from the body's middle; grip: of tyres better than a car's 0.8)
export const ROAD_CARS = {
  sedan: { name: 'Sedan', mass: 1240, thrust: 7000, vmax: 58, r: 0.304, eye: [-0.36, 0.62, 0.02] },
  hatch: { name: 'Hatchback', mass: 1090, thrust: 6500, vmax: 53, r: 0.3, eye: [-0.32, 0.6, -0.01] },
  compact: { name: 'Little Car', mass: 880, thrust: 5000, vmax: 45, r: 0.243, eye: [-0.26, 0.56, 0.03] },
  suv: { name: 'SUV', mass: 1950, thrust: 10500, vmax: 54, all: true, r: 0.376, eye: [-0.37, 0.89, -0.05] },
  wagon: { name: 'Station Wagon', mass: 1380, thrust: 7400, vmax: 56, r: 0.304, eye: [-0.36, 0.62, 0.02] },
  coupe: { name: 'Coupe', mass: 1350, thrust: 10500, vmax: 68, r: 0.3, eye: [-0.35, 0.57, 0.28] },
  sport: { name: 'Sports Car', mass: 1080, thrust: 11000, vmax: 78, all: true, r: 0.308, eye: [-0.3, 0.35, -0.14] },
  pickup: { name: 'Pickup Truck', mass: 2050, thrust: 11000, vmax: 52, r: 0.376, eye: [-0.37, 0.89, -0.33] },
  minivan: { name: 'Minivan', mass: 1850, thrust: 9500, vmax: 52, r: 0.318, eye: [-0.36, 0.87, -0.5] },
  offroad: { name: 'Offroader', mass: 1700, thrust: 10500, vmax: 46, all: true, r: 0.358, eye: [-0.35, 0.82, 0.33] },
  taxi: { name: 'Taxi', mass: 1750, thrust: 9000, vmax: 52, r: 0.342, eye: [-0.39, 0.68, -0.61] },
  police: { name: 'Police Car', mass: 1950, thrust: 14000, vmax: 66, all: true, r: 0.342, eye: [-0.38, 0.68, -0.03] },
  postvan: { name: 'Post Van', mass: 2100, thrust: 9500, vmax: 38, r: 0.374, eye: [-0.42, 1.04, -1.05] },
  utility: { name: 'Utility Truck', mass: 3000, thrust: 14000, vmax: 42, r: 0.404, eye: [-0.41, 1.01, -0.52] },
  towtruck: { name: 'Tow Truck', mass: 4500, thrust: 21000, vmax: 38, r: 0.381, eye: [-0.44, 1.2, -2.79] },
  garbage: { name: 'Garbage Truck', mass: 9000, thrust: 36000, vmax: 30, r: 0.464, eye: [-0.45, 1.24, -3.12] },
  ambulance: { name: 'Ambulance', mass: 4200, thrust: 22000, vmax: 44, r: 0.374, eye: [-0.44, 1.11, -1.63] },
  firetruck: { name: 'Fire Truck', mass: 11000, thrust: 48000, vmax: 36, r: 0.509, eye: [-0.51, 1.25, -2.98] },
  citybus: { name: 'City Bus', mass: 9500, thrust: 36000, vmax: 30, r: 0.434, eye: [-0.5, 1.19, -3.8] },
  schoolbus: { name: 'School Bus', mass: 8000, thrust: 32000, vmax: 30, r: 0.435, eye: [-0.49, 1.14, -1.84] },
  tanker: { name: 'Fuel Tanker', mass: 15000, thrust: 56000, vmax: 32, r: 0.538, eye: [-0.55, 1.62, -6.84] },
  tug: { name: 'Airport Tug', mass: 3500, thrust: 16000, vmax: 14, all: true, r: 0.44, eye: [-0.4, 1.58, 0.46] },
  /* (the supercars, #1001) */
  veyron: { name: 'Bugatti Veyron', mass: 1890, thrust: 21000, vmax: 112, all: true, r: 0.35, eye: [-0.38, 0.46, -0.21], grip: 1.05 },
  aventador: { name: 'Lamborghini Aventador', mass: 1575, thrust: 17500, vmax: 97, all: true, r: 0.35, eye: [-0.41, 0.49, -0.4], grip: 1.05 },
  countach: { name: 'Lamborghini Countach', mass: 1490, thrust: 13000, vmax: 82, r: 0.315, eye: [-0.41, 0.41, -0.3], grip: 1.3 },
  koenig: { name: 'Koenigsegg One:1', mass: 1360, thrust: 16000, vmax: 118, r: 0.35, eye: [-0.36, 0.42, -0.33], grip: 1.8 },
  porsche: { name: 'Classic Porsche 911', mass: 1080, thrust: 8800, vmax: 64, r: 0.32, eye: [-0.3, 0.56, 0.3], grip: 1.05 },
  goblin: { name: 'V12 Goblin', mass: 1450, thrust: 15000, vmax: 92, r: 0.36, eye: [-0.36, 0.46, -0.14], grip: 1.6 },
  formula: { name: 'Formula 1 Car', mass: 740, thrust: 9800, vmax: 96, r: 0.35, eye: [0, 0.4, 0.1], grip: 2.6, sound: 'sportbike' } };
for (const [car, o] of Object.entries(ROAD_CARS)) {
  /* (names of their own: a plane's body is called fus_sport, a player's wheel c_offroad) */
  def({ id: `car_${car}`, cat: 'fuselage', street: true, name: o.name, desc: 'A car from the street.', mass: o.mass, hp: 2600, color: 0x8a9099, eye: o.eye, engine: { type: 'drive', thrust: o.thrust, vmax: o.vmax, sound: o.sound || 'v8', idleRpm: 800, maxRpm: 2700, cyl: 8 } });
  for (const steer of [false, true]) def({ id: `carwheel_${car}${steer ? '_steer' : ''}`, cat: 'car', street: true, name: steer ? 'Front Wheel' : 'Back Wheel', desc: 'A wheel of a car from the street.', mass: Math.max(22, Math.round(o.mass / 55)), hp: 900, color: 0x8a9099, attach: 'gear', gear: { len: 0.3, r: o.r, steer, brake: true, drive: !!o.all || !steer, limit: 9, k: 3, ...(o.grip ? { grip: o.grip } : {}) } });
}
