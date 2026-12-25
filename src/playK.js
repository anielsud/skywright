// A flight's frame, the page's side of kern/play.h (in the World's module: worldK.js). fly(): the stick and pedals go in, your vehicle and all it runs into are moved on, and what happened comes
// back; met(): the traffic it runs into in its new places; listen(): once the camera has moved, what there is to hear, and whether the flight is over.
// What C++ asks of the page meanwhile: how long the engines take to start (and what hitsK.js answers).
import * as THREE from 'three';
import { WorldK, ASK } from './worldK.js';
import { frame, lent, happenings, handsOf } from './flightK.js';

const F = (...a) => Float64Array.from(a.flat(2)), SOUNDS = ['splash', 'impact', 'chirp', 'crack', 'glass', 'bird', 'explosion', 'rotate', 'move', 'step']; // (S_*)
export const SURFS = ['runway', 'sand', 'rock', 'grass', 'slick', 'water', 'snow'], GEARS = ['wheel', 'skid', 'float']; const OVER = ['', 'pieces', 'crashed', 'landing', 'under'];
const BLADES = { e_turboprop: 4, e_radial: 3, e_electric: 6, r_main4: 4 }, IN = 16, EAR = 8, OUT = 13, HEARD = 19, VOICE = 16;
// which engine voice a part uses: main rotors get the helicopter rotor voice (tail rotors are part of it)
const engSound = (e) => (e.type === 'rotor' ? 'rotor' : e.sound);
export const engineKinds = (ac) => [...new Set(ac.parts.filter((p) => p.alive && p.engine && engSound(p.engine)).map((p) => engSound(p.engine)))];
export class PlayK {
  // started: asks the engines' start of the audio -> how long till they catch
  constructor({ world, ac, effects, traffic, running, started = () => 0 }) {
    this.world = world; this.ac = ac; this.traffic = traffic.vehicles.K; this.started = started; this.names = [...new Set(ac.parts.filter((p) => p.engine).map((p) => engSound(p.engine)).filter(Boolean))].slice(0, 12);
    const { E } = (this.W = WorldK.of(world)), facts = F(ac.parts.map((p) => { const s = p.smoke; return [p.engine ? this.names.indexOf(engSound(p.engine)) : -1, BLADES[p.p.id] || 2, s ? (p.d.cannon ? 2 : 1) : 0, /Canopy|Cockpit|Nose/.test(p.name) ? 1 : 0, p.d.wing && p.d.cat === 'wing' ? 1 : 0, p.gear?.skid ? 1 : 0, /wing|tail|gear|prop|extra/.test(p.d.cat || '') ? 1 : 0, ...(s ? [s.pos.x, s.pos.y, s.pos.z, s.color.r, s.color.g, s.color.b] : [0, 0, 0, 0, 0, 0])]; }));
    E.areset(); const p = E.aalloc(facts.byteLength + 8) >>> 0; new Float64Array(E.memory.buffer, p, facts.length).set(facts); this.p = E.plNew(p, ac.parts.length, effects.p, running ? 1 : 0) >>> 0; this.at = [0, 1, 2, 3, 4].map((k) => E.plAt(this.p, k) >>> 0); this.look();
  }
  // its numbers in there, as the memory is now
  look() { const b = this.W.E.memory.buffer; if (b === this.b) return this; this.b = b; const f = (k, n) => new Float64Array(b, this.at[k], n); this.in = f(0, IN); this.ear = f(1, EAR); this.out = f(2, OUT); this.hear = f(3, HEARD); this.voices = f(4, VOICE * 12); return this; }
  get t() { return this.look().out[3]; } set t(v) { this.look().out[3] = v; } get scale() { return this.look().out[4]; } get on() { return this.look().out[10] !== 0; } set on(v) { this.look().out[10] = v ? 1 : 0; } get hold() { return this.look().out[11]; } get held() { return this.look().out[12] !== 0; }
  get tOff() { const t = this.look().out[8]; return t === t ? t : null; } get turn() { return this.look().out[9]; }
  // held on the launch pad as it stands
  clamp() { lent(this.ac, this.W, (d) => this.W.E.plClamp(this.p, d)); }
  // slow motion for s seconds, unless there was some less than `after` ago
  slow(s, after) { this.W.E.plSlow(this.p, s, after); }
  over(is) { this.W.E.plOver(this.p, is ? 1 : 0); }
  call(f) { const was = [ASK.play, ASK.street]; ASK.play = this; ASK.street = this.traffic; try { return f(); } finally { [ASK.play, ASK.street] = was; } }
  // what fly() needs, put in: the controls and the rest (c, o: as fly takes them)
  hands(dt, c, env, o) {
    const { ac, world } = this, E = this.W.E, P = (k) => k?.K.K().P || 0, a = P(world.stunts), b = P(world.waterParks); for (const e of ac.events) if (e.type === 'debris') this.piece(e.debris); /* (broken off since the last frame, not by it) */ E.plWith(this.p, a, b, this.traffic.S, ac.vessel.p);
    this.look().in.set([dt, +!!o.foot, c.pitch || 0, c.roll || 0, c.yaw || 0, c.throttle || 0, c.gas || 0, c.rev || 0, c.hand || 0, c.brake || 0, +!!ac.smokeOn, +!!o.high, +!!o.arm, +!!o.warns, env.groundHeightAtSpawn || 0, +!!o.led]); world.destruct?.here(); /* (what a blow does: ready for one, with the flight's effects) */
  }
  // dt on. c: the controls; o: { foot, high, arm, warns, led } (play.h In) -> what happened
  fly(dt, c, env, o) {
    const { ac } = this; this.hands(dt, c, env, o);
    const L = this.call(() => frame(ac, env, (E, d, n, id) => E.plFly(this.p, d, n, id))); handsOf(ac); return L;
  }
  met() { return this.call(() => { const n = lent(this.ac, this.W, (d, c) => this.W.E.plMeet(this.p, d, c)); return happenings(this.W, n); }); }
  // cam: where it is, how fast it moves; inside: heard from the cockpit -> what happened; what there is to hear: this.sounds
  listen(dt, at, v, inside) {
    this.look().ear.set([at.x, at.y, at.z, v.x, v.y, v.z, +!!inside, dt]); const L = happenings(this.W, lent(this.ac, this.W, (d, c) => this.W.E.plListen(this.p, d, c))); this.heard(); return L;
  }
  // what there is to hear, as listen left it: this.sounds, and the rest
  heard() {
    const H = this.look().hear, V = this.voices, n = (x) => (x === x ? x : null), engines = [];
    this.names.forEach((sound, k) => {
      const o = k * VOICE; if (!V[o]) return; const e = { sound, count: V[o], rpm: V[o + 1], spoolT: V[o + 2], idleRpm: V[o + 3], maxRpm: V[o + 4], vmax: V[o + 6], ab: V[o + 7] !== 0, burning: V[o + 8] !== 0, dmg: V[o + 9], blades: V[o + 10], pos: new THREE.Vector3(V[o + 13], V[o + 14], V[o + 15]), fwd: this.ac.forward };
      if (V[o + 5] >= 0) e.bite = V[o + 5]; if (sound === 'rotor') { e.load = V[o + 11]; e.tail = V[o + 12] !== 0; } engines.push(e);
    });
    this.sounds = { engines, doppler: H[0], groundSpeed: H[1], slip: n(H[2]), wheelV: n(H[3]), scrape: H[4], buffet: H[5], onGround: H[6] !== 0, gear: GEARS[H[7]], rattle: H[8], fire: H[9] ? { amt: H[10], pos: new THREE.Vector3(H[11], H[12], H[13]) } : null, surface: SURFS[H[16]] }; this.high = H[14] !== 0; this.agl = H[17]; this.water = H[18]; this.ended = OVER[H[15]];
  }
  // d: a piece the page has (another pilot's), moved on with the rest from now on; the first of them goes when there are too many
  piece(d) { const { E } = this.W, n = d.hull.length / 3; E.areset(); const p = E.aalloc(136 + d.hull.byteLength) >>> 0, f = new Float64Array(E.memory.buffer, p, 16 + n * 3); f.set([d.x.x, d.x.y, d.x.z, d.v.x, d.v.y, d.v.z, d.q.x, d.q.y, d.q.z, d.q.w, d.wW.x, d.wW.y, d.wW.z, d.mass, d.radius, d.sleep]); f.set(d.hull, 16); E.plPiece(this.p, p, p + 128, n, d.burning, d.id); }
  // the pieces that lie about, as they are now, in the order they came: [{ id, x, v, q, mass, radius, sleep, burning, age }]
  pieces() {
    const E = this.W.E, n = E.plBits(this.p); if (!n) return []; const p = E.plAt(this.p, 5) >>> 0, z = 176 / 8, f = new Float64Array(E.memory.buffer, p, n * z), u = new Uint32Array(E.memory.buffer, p, n * z * 2);
    return Array.from({ length: n }, (_, k) => { const o = k * z; return { id: u[o * 2 + 34], x: new THREE.Vector3(f[o], f[o + 1], f[o + 2]), v: new THREE.Vector3(f[o + 3], f[o + 4], f[o + 5]), q: new THREE.Quaternion(f[o + 6], f[o + 7], f[o + 8], f[o + 9]), mass: f[o + 13], radius: f[o + 14], sleep: f[o + 15], burning: f[o + 18], age: f[o + 20] }; });
  }
  // every part that has come off, put where its piece lies now (in a flight's frame: kern/round.h)
  lie() { this.W.E.plLie(this.p); }
  // what it asks (play.h AT_START): how long the engines take to catch
  asked() { return this.started(engineKinds(this.ac)); }
  end() { if (this.p && this.W.w) this.W.E.plEnd(this.p); this.p = 0; }
}
// a sound: which, how loud, where (none: anywhere), and a footstep's softness (kern/afoot.h)
export const soundOf = (a) => { const at = a[2] === a[2] ? new THREE.Vector3(a[2], a[3], a[4]) : null; if (SOUNDS[a[0]] === 'step') at.soft = a[5] !== 0; return [SOUNDS[a[0]], a[1], at]; };
