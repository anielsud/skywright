// A flight's frame, the page's side of kern/play.h (in the World's module: worldK.js). fly(): the stick and pedals go in, your vehicle and all it runs into are moved on, and what happened comes
// back; met(): the traffic it runs into in its new places; listen(): once the camera has moved, what there is to hear, and whether the flight is over.
// What C++ asks of the page meanwhile: what stands at a point (the trees and buildings are still the page's: World.treeHit), what a blow does to it, and how long the engines take to start.
import * as THREE from 'three';
import { WorldK, ASK } from './worldK.js';
import { frame, lent, happenings, handsOf, nowAt } from './flightK.js';

const F = (...a) => Float64Array.from(a.flat(2)), SOUNDS = ['splash', 'impact', 'chirp', 'crack', 'glass', 'bird', 'explosion']; // (S_*)
export const SURFS = ['runway', 'sand', 'rock', 'grass', 'slick', 'water', 'snow'], GEARS = ['wheel', 'skid', 'float']; const OVER = ['', 'pieces', 'crashed', 'landing', 'under'];
const BLADES = { e_turboprop: 4, e_radial: 3, e_electric: 6, r_main4: 4 }, IN = 16, EAR = 8, OUT = 13, HEARD = 19, VOICE = 16;
// which engine voice a part uses: main rotors get the helicopter rotor voice (tail rotors are part of it)
const engSound = (e) => (e.type === 'rotor' ? 'rotor' : e.sound);
export const engineKinds = (ac) => [...new Set(ac.parts.filter((p) => p.alive && p.engine && engSound(p.engine)).map((p) => engSound(p.engine)))];
export class PlayK {
  // started: asks the engines' start of the audio -> how long till they catch
  constructor({ world, ac, effects, traffic, running, started = () => 0 }) {
    this.world = world; this.ac = ac; this.traffic = traffic.vehicles.K; this.started = started; this.fx = effects; this.names = [...new Set(ac.parts.filter((p) => p.engine).map((p) => engSound(p.engine)).filter(Boolean))].slice(0, 12); this.v = new THREE.Vector3(); this.hits = []; this.pieces = [];
    const { E } = (this.W = WorldK.of(world)), facts = F(ac.parts.map((p) => { const s = p.smoke; return [p.engine ? this.names.indexOf(engSound(p.engine)) : -1, BLADES[p.p.id] || 2, s ? (p.d.cannon ? 2 : 1) : 0, /Canopy|Cockpit|Nose/.test(p.name) ? 1 : 0, p.d.wing && p.d.cat === 'wing' ? 1 : 0, p.gear?.skid ? 1 : 0, ...(s ? [s.pos.x, s.pos.y, s.pos.z, s.color.r, s.color.g, s.color.b] : [0, 0, 0, 0, 0, 0])]; }));
    E.areset(); const p = E.aalloc(facts.byteLength + 8) >>> 0; new Float64Array(E.memory.buffer, p, facts.length).set(facts); this.p = E.plNew(p, ac.parts.length, effects.p, running ? 1 : 0) >>> 0; this.at = [0, 1, 2, 3, 4].map((k) => E.plAt(this.p, k) >>> 0); this.look();
  }
  // its numbers in there, as the memory is now
  look() { const b = this.W.E.memory.buffer; if (b === this.b) return this; this.b = b; const f = (k, n) => new Float64Array(b, this.at[k], n); this.in = f(0, IN); this.ear = f(1, EAR); this.out = f(2, OUT); this.heard = f(3, HEARD); this.voices = f(4, VOICE * 12); return this; }
  get t() { return this.look().out[3]; } set t(v) { this.look().out[3] = v; } get scale() { return this.look().out[4]; } get on() { return this.look().out[10] !== 0; } set on(v) { this.look().out[10] = v ? 1 : 0; } get hold() { return this.look().out[11]; } get held() { return this.look().out[12] !== 0; }
  get tOff() { const t = this.look().out[8]; return t === t ? t : null; } get turn() { return this.look().out[9]; }
  // held on the launch pad as it stands
  clamp() { lent(this.ac, this.W, (d) => this.W.E.plClamp(this.p, d)); }
  // slow motion for s seconds, unless there was some less than `after` ago
  slow(s, after) { this.W.E.plSlow(this.p, s, after); }
  over(is) { this.W.E.plOver(this.p, is ? 1 : 0); }
  call(f) { const was = [ASK.play, ASK.street]; ASK.play = this; ASK.street = this.traffic; try { return f(); } finally { [ASK.play, ASK.street] = was; } }
  // dt on. c: the controls; o: { foot, high, arm, warns, led } (play.h In) -> what happened
  fly(dt, c, env, o) {
    const { ac, world } = this, E = this.W.E, P = (k) => k?.K.K().P || 0, a = P(world.stunts), b = P(world.waterParks); for (const e of ac.events) if (e.type === 'debris') this.piece(e.debris); /* (broken off since the last frame, not by it) */ E.plWith(this.p, a, b, this.traffic.S);
    this.look().in.set([dt, +!!o.foot, c.pitch || 0, c.roll || 0, c.yaw || 0, c.throttle || 0, c.gas || 0, c.rev || 0, c.hand || 0, c.brake || 0, +!!ac.smokeOn, +!!o.high, +!!o.arm, +!!o.warns, env.groundHeightAtSpawn || 0, +!!o.led]); ac.wallsNear(dt, env);
    const L = this.call(() => frame(ac, env, ac.walls, (E, d, n, B, nB, id) => { this.d = d; return E.plFly(this.p, d, n, B, nB, id); })); handsOf(ac); return L;
  }
  met() { return this.call(() => { const n = lent(this.ac, this.W, (d, c) => this.W.E.plMeet(this.p, d, c)); return happenings(this.W, n); }); }
  // cam: where it is, how fast it moves; inside: heard from the cockpit -> what happened; what there is to hear: this.sounds
  listen(dt, at, v, inside) {
    this.look().ear.set([at.x, at.y, at.z, v.x, v.y, v.z, +!!inside, dt]); const L = happenings(this.W, lent(this.ac, this.W, (d, c) => this.W.E.plListen(this.p, d, c))), H = this.look().heard, V = this.voices, n = (x) => (x === x ? x : null), engines = [];
    this.names.forEach((sound, k) => {
      const o = k * VOICE; if (!V[o]) return; const e = { sound, count: V[o], rpm: V[o + 1], spoolT: V[o + 2], idleRpm: V[o + 3], maxRpm: V[o + 4], vmax: V[o + 6], ab: V[o + 7] !== 0, burning: V[o + 8] !== 0, dmg: V[o + 9], blades: V[o + 10], pos: new THREE.Vector3(V[o + 13], V[o + 14], V[o + 15]), fwd: this.ac.forward };
      if (V[o + 5] >= 0) e.bite = V[o + 5]; if (sound === 'rotor') { e.load = V[o + 11]; e.tail = V[o + 12] !== 0; } engines.push(e);
    });
    this.sounds = { engines, doppler: H[0], groundSpeed: H[1], slip: n(H[2]), wheelV: n(H[3]), scrape: H[4], buffet: H[5], onGround: H[6] !== 0, gear: GEARS[H[7]], rattle: H[8], fire: H[9] ? { amt: H[10], pos: new THREE.Vector3(H[11], H[12], H[13]) } : null, surface: SURFS[H[16]] }; this.high = H[14] !== 0; this.agl = H[17]; this.water = H[18]; this.ended = OVER[H[15]]; return L;
  }
  // d: a piece the page has (another pilot's), moved on with the rest from now on; the first of them goes when there are too many, here as there (main.js)
  piece(d) { const { E } = this.W, n = d.hull.length / 3; E.areset(); const p = E.aalloc(136 + d.hull.byteLength) >>> 0, f = new Float64Array(E.memory.buffer, p, 16 + n * 3); f.set([d.x.x, d.x.y, d.x.z, d.v.x, d.v.y, d.v.z, d.q.x, d.q.y, d.q.z, d.q.w, d.wW.x, d.wW.y, d.wW.z, d.mass, d.radius, d.sleep]); f.set(d.hull, 16); E.plPiece(this.p, p, p + 128, n, d.burning); }
  // L: the pieces, in the order they came: put where they are now
  lay(L) {
    if (!L.length) return; const E = this.W.E, p = E.plAt(this.p, 5) >>> 0, z = 176 / 8, f = new Float64Array(E.memory.buffer, p, L.length * z);
    L.forEach((d, k) => { const o = k * z; d.x.set(f[o], f[o + 1], f[o + 2]); d.v.set(f[o + 3], f[o + 4], f[o + 5]); d.q.set(f[o + 6], f[o + 7], f[o + 8], f[o + 9]); d.wW.set(f[o + 10], f[o + 11], f[o + 12]); d.sleep = f[o + 15]; d.age = f[o + 20]; d.group.position.copy(d.x); d.group.quaternion.copy(d.q); });
  }
  drop(k) { this.W.E.plDrop(this.p, k); }
  // ---- what it asks (play.h AT_*). d: its numbers, here
  asked(what, d) {
    if (what === 2) return this.started(engineKinds(this.ac)); const { world, ac, v } = this, E = this.W.E, D = new Float64Array(E.memory.buffer, d >>> 0, 6);
    if (what === 0) {
      const n = D[0], trees = D[1] !== 0, P = new Float64Array(E.memory.buffer, (d >>> 0) + 16, n * 3).slice(), S = new Float64Array(n); let any = 0; this.pts = P;
      for (let k = 0; k < n; k++) { let t = world.treeHit(v.fromArray(P, k * 3), trees); if (t?.dk && world.destruct.passes(t, v)) t = null; /* (through a hole knocked in a building) */ this.hits[k] = t; if (t) { any = 1; S[k] = !t.solid ? 1 : t.dk ? 3 : 2; } }
      if (any) { const o = new Float64Array(E.memory.buffer, (d >>> 0) + 16, n * 3); for (let k = 0; k < n; k++) o[k * 3] = S[k]; } return any;
    }
    const k = D[0], part = ac.parts[D[1]], wall = k < 0, t = wall ? ac.walls[-1 - k].e : this.hits[k], at = wall ? new THREE.Vector3(D[2], D[3], D[4]) : new THREE.Vector3().fromArray(this.pts, k * 3); if (!t) return wall ? 1 : -1;
    if (!wall && !t.solid) { if (world.flat.has(t) && t[3] === 0) return -1; world.flatten(t); return 1; } /* (down, so that it isn't hit for ever; walls stay; a restart stands it up again) */
    if (!t.dk) return 1; nowAt(this.W, this.d, ac); return world.destruct.impact(t, at, ac, part);
  }
  end() { if (this.p && this.W.w) this.W.E.plEnd(this.p); this.p = 0; }
}
export const soundOf = (a) => [SOUNDS[a[0]], a[1], new THREE.Vector3(a[2], a[3], a[4])];
