// The parks' side of what drives a vehicle through them (kern/parks.h, in the World's place, put in as they are built: kern/placeBuilt.h): what is said of the drive. drive() gives messages as main.js shows
// them: { center, toast, good, slowmo, splash (where), power, track (a go at the loop, for the numbers kept of it) }. And where a park stands (parkAt).
import * as THREE from 'three';
import { WorldK } from './worldK.js';
import { lent, happenings } from './flightK.js';
import { textAt } from './placeK.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Park k as it was built (kern/sitesBuild.h Park: 0 the stunt park, 1 the canyon jump, 2 the water park), or null. p: where it lies; its frame: x along its length, z across it (z = right when you face +x), y up from
// its origin O. World = O + (x cos yaw + z sin yaw, y, -x sin yaw + z cos yaw) (THREE's rotation.y = yaw). at: where a vehicle starts; signs: their style
export function parkAt(world, k) {
  const { E } = world.building, p = E.btPark(k) >>> 0; if (!p) return null; const d = new Float64Array(E.memory.buffer, p, 24).slice(), [signs, , , , palms, nPalms] = new Uint32Array(E.memory.buffer, p + 192, 6), [, yaw, cs, sn, , ox, oy, oz, sx, sy, sz, x0, x1, z0, z1, nBare] = d;
  const S = { p, E, box: [ox, oz, cs, sn, x0, x1, z0, z1], O: V(ox, oy, oz), yaw, cs, sn, at: V(sx, sy, sz), signs: textAt(E, signs),
    local: (x, z) => { const dx = x - ox, dz = z - oz; return [dx * cs - dz * sn, dx * sn + dz * cs]; }, inside(x, z, m = 0) { const [u, v] = S.local(x, z); return u > x0 - m && u < x1 + m && v > z0 - m && v < z1 + m; },
    heading: (dir = 1) => yaw + (dir > 0 ? -Math.PI / 2 : Math.PI / 2), // (the flight model's: 0 = -z, -pi/2 = +x) of its +x (dir 1) or -x (dir -1)
    line: (of) => (slot = 0) => { const [back, side] = of(slot); return V(sx - cs * back + sn * side, sy, sz + sn * back + cs * side); }, // (online: where the slot-th waits: so far behind the start, so far to its right)
    bare: Array.from({ length: nBare }, (_, i) => [ox, oz, cs, sn, ...d.subarray(16 + i * 4, 20 + i * 4)]), // (flora.js keepOff: nothing grows there)
    palms: Array.from({ length: nPalms / 3 }, (_, i) => { const [x, z, h] = new Float64Array(E.memory.buffer, palms + i * 24, 3); return { x, z, kind: 'palm', scale: h / 12 }; }) };
  return S;
}

const PHASES = ['idle', 'run', 'air', 'landed', 'done', 'rescue'], ENDS = ['destroyed', 'made', 'fell_off', 'rolled_back', 'left_deck', 'timeout'], at = (a, i = 0) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
const kmh = (v) => (v !== v ? null : Math.round(v * 3.6));
// what a trick is called: n times over (back: backwards), so many degrees round
export const trickName = (n, back, deg) => [n ? `${['', '', 'DOUBLE ', 'TRIPLE '][n] ?? `${n}x `}${back ? 'BACKFLIP' : 'FRONT FLIP'}` : '', deg ? `${deg}` : ''].filter(Boolean).join(' + ') + (n ? '' : ' SPIN');
export class ParksK {
  // water: 1 the water park, 0 the stunt park and the canyon jump
  constructor(world, water) { this.w = world; this.water = water; this.k = null; }
  K() { const W = WorldK.of(this.w); return this.k?.W === W ? this.k : (this.k = { W, E: W.E, P: W.E.btParks(this.water) >>> 0 }); }
  // which of the stunt park's features p is at (Stunt::where): [feature (0 none), x, z in the park, how far round the loop]
  where(p) { const { W, E, P } = this.K(); E.pkWhere(P, p.x, p.y, p.z); return Array.from(W.o.subarray(0, 4)); }
  // a vehicle, dt on, through them -> what's said, or null
  drive(ac, dt) { const { W, E, P } = this.K(), n = lent(ac, W, (d, c, id) => E.pkDrive(P, d, c, dt, this.water + 1, id)); return n ? this.said(happenings(W, n), ac) : null; }
  said(L, ac) {
    const out = []; for (const { kind, a } of L) switch (kind) {
      case 'boost': out.push({ center: a[0] < 0 ? 'BOOST!' : this.word(a[0]) }); break;
      case 'bigair': out.push({ toast: a[1] < 0 ? `BIG AIR! ${a[0].toFixed(1)} s` : `BIG AIR! ${a[0].toFixed(1)} s · ${a[1].toFixed(1)} m up`, good: true }); break;
      case 'loop': out.push({ center: 'LOOP THE LOOP!' }); break;
      case 'loopgo': out.push({ track: { event: 'loop_attempt', props: { outcome: ENDS[a[0]], progress: +a[1].toFixed(2), entry_kmh: kmh(a[2]), top_kmh: kmh(a[3]), min_kmh: kmh(a[4]), exit_kmh: kmh(a[5]), max_g: +a[6].toFixed(1), air_s: +a[7].toFixed(2), seconds: +a[8].toFixed(1), parts_lost: a[9], deep_pens: a[10], up_y: +a[11].toFixed(2) } } }); break;
      case 'overtop': out.push({ slowmo: 1.8, center: 'DAREDEVIL!' }); break;
      case 'jumped': out.push({ center: 'YOU MADE IT!' }, { toast: `DAREDEVIL! ${Math.round(a[0])} m over the canyon`, good: true }); break;
      case 'chute': out.push({ center: 'PARACHUTE!' }); break;
      case 'stopped': out.push({ toast: 'Stopped by the parachute. What a jump!', good: true }); break;
      case 'mega': out.push({ center: 'MEGA JUMP!', slowmo: 1.3 }); break;
      case 'splashdown': out.push({ center: a[4] ? 'SPLASHDOWN!' : 'SPLAT!', splash: at(a), power: a[3] }); break;
      case 'pushed': out.push({ toast: 'Pushed back into the water!' }); break;
      case 'hoop': out.push({ center: a[0] ? 'HOOP JUMP!' : 'THROUGH THE HOOP!' }); break;
      case 'falls': out.push({ center: 'SPLASH!', splash: at(a), power: 9 }, ...[3, 6, 9].map((i) => ({ splash: at(a, i), power: 6 }))); break;
      case 'trick': { const [n, back, deg, t] = a, w = trickName(n, back, deg); out.push({ center: `${w}!`, slowmo: n > 1 ? 1.2 : 0 }, { toast: `${w} · ${t.toFixed(1)} s in the air`, good: true }); break; }
      case 'fire': out.push({ center: 'RING OF FIRE!' }); break;
      case 'slalom': out.push(a[0] === a[1] ? { center: 'PERFECT SLALOM!', toast: `Slalom: all ${a[0]} gates!`, good: true } : { toast: `Slalom: ${a[0]} of ${a[1]} gates` }); break;
    } return out.length ? out : null;
  }
  // what boost pad k says
  word(k) { const { E, P } = this.K(); return textAt(E, E.pkSays(P, k)); }
  reset() { const { E, P } = this.K(); E.pkReset(P); }
  get state() { const { W, E, P } = this.K(); E.pkAt(P); return W.o; }
  // how the canyon jump's going (tests put it there too)
  get phase() { return PHASES[this.state[0]]; }
  set phase(s) { const { E, P } = this.K(); E.pkPhase(P, PHASES.indexOf(s)); }
}
