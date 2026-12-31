// A flight's own part of a frame, the page's side of kern/play.h (in the World's place: worldK.js), which the flight's step runs (kern/step.h): what of the vehicle it is to know, once; its numbers, to read; the pieces that lie about.
import * as THREE from 'three';
import { WorldK } from './worldK.js';
import { lent } from './flightK.js';
import { VOICES } from './soundClips.js';

const F = (...a) => Float64Array.from(a.flat(2));
const BLADES = { e_turboprop: 4, e_radial: 3, e_electric: 6, r_main4: 4 }, IN = 17, EAR = 8, OUT = 13, HEARD = 19, VOICE = 16;
// which engine voice a part uses: main rotors get the helicopter rotor voice (tail rotors are part of it)
const engSound = (e) => (e.type === 'rotor' ? 'rotor' : e.sound);
// what a part is to a flight's frame, whatever design it is on (kern/play.h Fact, its first seven): its engine's voice, its propeller's blades, its smoke, whether it is glass, a main wing, a skid, light
export const partFacts = (id, d) => [d.engine ? VOICES.indexOf(engSound(d.engine)) : -1, BLADES[id] || 2, d.smoke ? (d.cannon ? 2 : 1) : 0, +/Canopy|Cockpit|Nose/.test(d.name), +!!(d.wing && d.cat === 'wing'), +!!d.gear?.skid, +/wing|tail|gear|prop|extra/.test(d.cat || '')];
export class PlayK {
  constructor({ world, ac, effects, traffic, running }) {
    this.world = world; this.ac = ac; this.traffic = traffic.vehicles.K;
    const { E } = (this.W = WorldK.of(world)), facts = F(ac.parts.map((p) => { const s = p.smoke; return [...partFacts(p.p.id, p.d), ...(s ? [s.pos.x, s.pos.y, s.pos.z, s.color.r, s.color.g, s.color.b] : [0, 0, 0, 0, 0, 0])]; }));
    E.areset(); const p = E.aalloc(facts.byteLength + 8) >>> 0; new Float64Array(E.memory.buffer, p, facts.length).set(facts); this.p = E.plNew(p, ac.parts.length, effects.p, running ? 1 : 0) >>> 0; this.at = [0, 1, 2, 3, 4].map((k) => E.plAt(this.p, k) >>> 0); this.look();
  }
  // its numbers in there, as the memory is now
  look() { const b = this.W.E.memory.buffer; if (b === this.b) return this; this.b = b; const f = (k, n) => new Float64Array(b, this.at[k], n); this.in = f(0, IN); this.ear = f(1, EAR); this.out = f(2, OUT); this.hear = f(3, HEARD); this.voices = f(4, VOICE * VOICES.length); return this; }
  get t() { return this.look().out[3]; } set t(v) { this.look().out[3] = v; } get scale() { return this.look().out[4]; } get on() { return this.look().out[10] !== 0; } set on(v) { this.look().out[10] = v ? 1 : 0; } get hold() { return this.look().out[11]; } get held() { return this.look().out[12] !== 0; }
  get tOff() { const t = this.look().out[8]; return t === t ? t : null; } get turn() { return this.look().out[9]; }
  // held on the launch pad as it stands
  clamp() { lent(this.ac, this.W, (d) => this.W.E.plClamp(this.p, d)); }
  // what else its frames read: the stunt park's and the water park's things (0: none), the traffic, the vehicle's figure
  with(a, b) { const t = this.traffic.S, v = this.ac.vessel.p, w = this.has ||= []; if (w[0] !== a || w[1] !== b || w[2] !== t || w[3] !== v) { this.has = [a, b, t, v]; this.W.E.plWith(this.p, a, b, t, v); } }
  // d: a piece the page has (another pilot's), moved on with the rest from now on; the first of them goes when there are too many
  piece(d) { const { E } = this.W, n = d.hull.length / 3; E.areset(); const p = E.aalloc(152 + d.hull.byteLength) >>> 0, f = new Float64Array(E.memory.buffer, p, 18 + n * 3); f.set([d.x.x, d.x.y, d.x.z, d.v.x, d.v.y, d.v.z, d.q.x, d.q.y, d.q.z, d.q.w, d.wW.x, d.wW.y, d.wW.z, d.mass, d.radius, d.sleep, d.air, d.leak]); f.set(d.hull, 18); E.plPiece(this.p, p, p + 144, n, d.burning, d.id); }
  // the pieces that lie about, as they are now, in the order they came: [{ id, x, v, q, mass, radius, sleep, burning, age }]
  pieces() {
    const E = this.W.E, n = E.plBits(this.p); if (!n) return []; const p = E.plAt(this.p, 5) >>> 0, z = 192 / 8, f = new Float64Array(E.memory.buffer, p, n * z), u = new Uint32Array(E.memory.buffer, p, n * z * 2);
    return Array.from({ length: n }, (_, k) => { const o = k * z; return { id: u[o * 2 + 38], x: new THREE.Vector3(f[o], f[o + 1], f[o + 2]), v: new THREE.Vector3(f[o + 3], f[o + 4], f[o + 5]), q: new THREE.Quaternion(f[o + 6], f[o + 7], f[o + 8], f[o + 9]), mass: f[o + 13], radius: f[o + 14], sleep: f[o + 15], air: f[o + 16], burning: f[o + 20], age: f[o + 22] }; });
  }
  // every part that has come off, put where its piece lies now (in a flight's frame: kern/round.h)
  lie() { this.W.E.plLie(this.p); }
  end() { if (this.p && this.W.w) this.W.E.plEnd(this.p); this.p = 0; }
}
