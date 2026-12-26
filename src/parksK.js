// The parks' side of what drives a vehicle through them (kern/parks.h, in the World's module: worldK.js): each park put in as its model says it stands, a call a step, and what is said
// of the drive. drive() gives messages as main.js shows them: { center, toast, good, slowmo, splash (where), power, track (a go at the loop, for the numbers kept of it) }.
import * as THREE from 'three';
import { WorldK } from './worldK.js';
import { lent, happenings } from './flightK.js';

const PHASES = ['idle', 'run', 'air', 'landed', 'done', 'rescue'], ENDS = ['destroyed', 'made', 'fell_off', 'rolled_back', 'left_deck', 'timeout'], F = (...a) => Float64Array.from(a.flat(3)), I = (...a) => Int32Array.from(a), at = (a, i = 0) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
const kmh = (v) => (v !== v ? null : Math.round(v * 3.6));
export const WAYS_IN = { stunts: 1, water: 2 };
export class ParksK {
  constructor(world) { this.w = world; this.add = []; this.words = []; this.k = null; }
  // a site (stuntKit.js Site), once it stands. put(E, P, its origin's place, its boost pads' place, how many, in(array))
  site(s, put) { this.add.push([s, put]); s.parks = this; this.k = null; }
  // the parks in the World's module as it is now
  K() {
    const W = WorldK.of(this.w); if (this.k?.W === W) return this.k; this.end(); const E = W.E; E.areset(); const P = E.pkNew() >>> 0, put = (A) => { const p = E.aalloc(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
    for (const [s, f] of this.add) f(E, P, put(F(s.O.toArray(), s.cs, s.sn)), put(F(s.boosts.map((b) => [b.a.toArray(), b.t.toArray(), b.r.toArray(), b.L, b.w, b.target, b.push, b.add || 0, +!!b.cap, +!!b.exact, +!!b.rumble, this.words.push(b.msg) - 1]))), s.boosts.length, put);
    return (this.k = { W, E, P });
  }
  // which of the stunt park's features p is at (Stunt::where): [feature (0 none), x, z in the park, how far round the loop]
  where(p) { const { W, E, P } = this.K(); E.pkWhere(P, p.x, p.y, p.z); return Array.from(W.o.subarray(0, 4)); }
  // a vehicle, dt on, through the parks of that kind it's in -> what's said, or null
  drive(ac, dt, which) { const { W, E, P } = this.K(), n = lent(ac, W, (d, c, id) => E.pkDrive(P, d, c, dt, which, id)); return n ? this.said(happenings(W, n), ac) : null; }
  said(L, ac) {
    const out = []; for (const { kind, a } of L) switch (kind) {
      case 'boost': out.push({ center: a[0] < 0 ? 'BOOST!' : this.words[a[0]] }); break;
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
      case 'slalom': out.push(a[0] === a[1] ? { center: 'PERFECT SLALOM!', toast: `Slalom: all ${a[0]} gates!`, good: true } : { toast: `Slalom: ${a[0]} of ${a[1]} gates` }); break;
    } return out.length ? out : null;
  }
  // the World goes
  end() { const k = this.k; this.k = null; if (k?.W.w) k.E.pkEnd(k.P); }
  reset() { if (this.k) this.k.E.pkReset(this.k.P); }
  get state() { const { W, E, P } = this.K(); E.pkAt(P); return W.o; }
  // how the canyon jump's going (tests put it there too)
  get phase() { return PHASES[this.state[0]]; }
  set phase(s) { const { E, P } = this.K(); E.pkPhase(P, PHASES.indexOf(s)); }
  // the canyon jump's parachute, as it hangs now: m, its mesh
  chute(m) { const o = this.state; m.visible = o[1] !== 0; if (!m.visible) return; m.position.set(o[2], o[3], o[4]); m.scale.setScalar(o[8]); m.lookAt(o[5], o[6], o[7]); }
}
export { F as nums, I as ints };
