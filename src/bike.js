// Motorbikes: what makes a vehicle one, and how its rider rides it in each mode. The riding itself is compiled code
// (kern/flight.h bikeAssist, every substep before the contacts); nothing of it runs for planes or cars.
//
// A bike is any car (it has a drive engine) whose wheels are exactly two, in line, on the centreline: the stock bikes
// and a kid's own build alike. On two wheels the rigid-body model would simply fall over, so a rider rides it:
//   - the steering sets a LEAN: full stick is ~35° (less at walking pace, none at a stop, less on a bike that would
//     scrape its pegs or fairing first). The front wheel is turned to the angle that holds the bike's ACTUAL lean in
//     balance (tan(lean) = v·yaw rate / g), plus a correction towards the wanted lean: to lean right from upright that
//     correction first steers left. Counter-steering, done for you.
//   - a balance torque helps the lean follow its target (strong in Arcade, softer in Pilot, a light assist in Sim, where
//     the steering does more of the work). Below walking pace the rider puts a foot down: it stays up at a stop in
//     every mode.
//   - the rider keeps it pointing along its steering (a light back wheel under hard braking would slide out and spin
//     it), steers into a sliding back wheel, eases the brakes before the back lifts on its own and the gas before the
//     front does (every mode).
//   - Arcade/Pilot: full gas from low speed lifts the front (a wheelie, ~25°, for up to 2.5 s per twist of the gas);
//     a full stop from speed lifts the back (a stoppie, ~16°). Both are held at their angle, can't go over, and come
//     back down gently.
//   - in the air the rider levels the bike and keeps its nose near the flight path, so a jump lands on its wheels.
//   - the rider (not a part) adds drag, less when tucked in; rolling backwards is only a shuffle.
// Physics only: the visuals read ac.bike (lean, steer, tuck) through planeDetail.updateDetail.
import { clamp } from './noise.js';


// bal: balance torque, lean: how far full stick leans, tricks: wheelies / stoppies, air: attitude hold in the air,
// yaw: how firmly the rider keeps the bike pointing along its steering (catches a sliding back wheel)
const MODE = {
  arcade: { bal: 1, lean: 1, tricks: 1, air: 1, yaw: 40 },
  pilot: { bal: 0.75, lean: 1, tricks: 1, air: 0.8, yaw: 34 },
  sim: { bal: 0.3, lean: 0.9, tricks: 0, air: 0.3, yaw: 26 },
};
const LEAN_MAX = 0.62; // rad (~35°): 0.7 g of cornering, inside the tyres' 0.9 g

// Two in-line wheels on the centreline? wheels: [{ x, z, ...}] in the vehicle frame. Returns { front, rear, L } or null.
export function bikeLayout(wheels) {
  if (wheels.length !== 2) return null;
  const [a, b] = wheels;
  if (Math.abs(a.x) > 0.2 || Math.abs(b.x) > 0.2 || Math.abs(a.x - b.x) > 0.15 || Math.abs(a.z - b.z) < 0.6) return null;
  const front = a.z < b.z ? a : b, rear = front === a ? b : a;
  return { front, rear, L: rear.z - front.z };
}

// aircraft.js: after the parts are built. Returns what the bike is (its state: flightK.js Bike), or null for anything else.
export function detectBike(ac) {
  const ws = [];
  for (const p of ac.parts) if (p.gear && !p.gear.float) for (const w of p.gear.wheels) ws.push({ x: w.top.x, z: w.top.z, w });
  const lay = bikeLayout(ws); if (!lay) return null;
  const cdA = ac.parts.reduce((a, p) => Math.max(a, p.d.riderDrag || 0), 0) || 0.45; // the rider (not a part) catches the wind too
  // how far it can lean before something other than a tyre touches the road (a kid's bike on small wheels, a wide
  // fairing): every hull point against the line between the two tyres' contact patches, sitting on its springs
  const f = lay.front.w, r = lay.rear.w, gy = (w) => w.top.y - w.len - w.r + 0.09, xc = (f.top.x + r.top.x) / 2;
  let clear = 1.2;
  for (const p of ac.parts) for (const h of p.hull) {
    const t = clamp((h.z - f.top.z) / (r.top.z - f.top.z), 0, 1), hh = h.y - (gy(f) + (gy(r) - gy(f)) * t), x = Math.abs(h.x - xc);
    if (x > 0.02) clear = Math.min(clear, Math.atan2(Math.max(0, hh), x));
  }
  return { front: lay.front.w, rear: lay.rear.w, L: lay.L, cdA, leanMax: clamp(clear - 0.12, 0.25, LEAN_MAX), mode: (R) => MODE[R.id] || MODE.pilot };
}
