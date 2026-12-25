// The workbench's page side (kern/bench.h): the design being built and all that's done to it is in there; here are its words, and its parts as the page has them.
//  - look(design): what any design amounts to (design.js analyze)
//  - Bench: the hangar's. Its design is a plain object (a name, a paint scheme, its parts); the parts are read anew after each change, and never written here
import { PARTS, partInfo } from './parts.js';
import { measuresOf } from './partModels.js';
import { noWorld } from './worldK.js';
import * as THREE from 'three';

const ENGINES = { prop: 0, jet: 1, rocket: 2, drive: 3, rotor: 4, tailrotor: 5, marine: 6 }, FITS = { wing: 1, fin: 2, gear: 3 }, KIND = { wing: 1, car: 2, bike: 2, fuselage: 3 }, ROLE = { flap: 1, fixed: 2, ctrl: 3 }, AIR = { gear: 1, fuselage: 2, cockpit: 2 };
// long round extras are sized as bodies are, and look the same turned about their own axis
export const ROUND_EXTRAS = new Set(['x_nosecone', 'x_tailcone', 'x_tank']);
const ROCKET_BODIES = new Set(['fus_rocket']); // (one of these makes the whole build a rocket: it steers like one and, with no main wings, launches standing up)
const PART = 112, FACT = 43, FACE = 16, COL = 10, GIST = 37; // (bytes; numbers each: kern/bench.h Part, Fact, Face, Col; kern/made.h Gist)
const numberOf = new Map(), names = [], number = (id) => { let k = numberOf.get(id); if (k === undefined) { numberOf.set(id, (k = names.length)); names.push(id); } return k; };

// what each part is, given once
function facts(E) {
  const F = [], S = [], C = [], G = [], H = [], y = (v) => (v ? 1 : 0), ids = Object.keys(PARTS); for (const id of ids) number(id);
  for (const id of names.slice(0, ids.length)) {
    const d = PARTS[id], I = partInfo(id), e = d.engine, g = d.gear, solid = new THREE.Box3().setFromPoints(I.hull), cols = measuresOf(id).columns || [];
    F.push(KIND[d.cat] || 0, FITS[d.attach] || 0, y(d.cat === 'fuselage' || ROUND_EXTRAS.has(id) || (e && !['drive', 'rotor', 'tailrotor'].includes(e.type))), d.color, d.mass, d.hp, e ? ENGINES[e.type] : -1, e?.thrust || 0, e?.ab || 0, e?.burn || 0, ...(e?.propAt || [0, 0, 0]),
      y(d.wing), y(d.wing?.flaps), y(g), y(g?.drive), y(g?.steer), y(g?.float), y(g?.skid), y(d.smoke), y(d.boatHull), y(ROCKET_BODIES.has(id)), ...I.box.min.toArray(), ...I.box.max.toArray(), ...I.centroid.toArray(), ...solid.min.toArray(), ...solid.max.toArray(),
      S.length / FACE, I.surfaces.length, C.length / COL, cols.length, Math.max(1, new Set(cols.map((c) => c[0].toFixed(4))).size));
    for (const s of I.surfaces) S.push(...s.pos, ...s.n, ...s.s, ...s.f, s.area, s.chord, s.ar ?? NaN, ROLE[s.role] || 0); for (const c of cols) C.push(...c.slice(0, 6), ...(c.length > 6 ? [c[6], c[7], c[8], 1] : [0, 0, 0, 0]));
    const w = d.wing, b = d.boatHull, at = (v) => v || [0, 0, 0]; G.push(w ? 3 : AIR[d.cat] || 0, d.frontal ?? 1, d.riderDrag || 0, y(d.rcs), w?.camber || 0, y((w?.ar || 9) < 2.6), y(e?.ram), y(e?.sound === 'electric'), e?.idleRpm || 0, e?.maxRpm || 0, e?.vmax || 0, ...at(e?.thrustAt), y(e?.rudderAt), ...at(e?.rudderAt), y(e?.kind === 'swivel'), e?.steer || 0, e?.rudderArea || 0,
      g?.len || 0, g?.r || 0, g?.flen || 0, g?.clen ?? 1, g?.cr ?? 0.3, y(g?.brake), g?.grip || 0, y(g?.retract), g?.limit || 4, b?.cp || 0, b?.lat || 0, b?.planing || 0, b?.turn || 0, b?.bank || 0, H.length / 3, I.hull.length); for (const h of I.hull) H.push(h.x, h.y, h.z);
  }
  E.areset(); const z = E.benchFacts(put(E, F), ids.length, put(E, S), S.length / FACE, put(E, C), C.length / COL), want = (FACT * 8) | ((FACE * 8) << 12) | ((COL * 8) << 20); if (z !== want || F.length !== ids.length * FACT) throw new Error(`the workbench's lists differ: ${z} / ${want}, ${F.length / ids.length} numbers a part`);
  if (E.madeGists(put(E, G), ids.length, put(E, H), H.length / 3) !== GIST || G.length !== ids.length * GIST) throw new Error('a part\'s list differs (kern/made.h Gist)');
}
const put = (E, A) => { const p = E.aalloc(A.length * 8 + 8) >>> 0; new Float64Array(E.memory.buffer, p, A.length).set(A); return p; };
let ready = null;
export const partNumber = number; // (the workbench's number for a part, once anything has been asked of it)
// (its room begun again: what's asked of it is read before the next thing is)
function mod() { const E = noWorld().E; if (ready !== E) { facts(E); ready = E; } E.areset(); return E; }
const nums = (E, p, n) => new Float64Array(E.memory.buffer, p >>> 0, n), ints = (E, p, n) => new Int32Array(E.memory.buffer, p >>> 0, n);
const given = (v) => v ?? NaN, ONE = [1, 1, 1];
function partsIn(E, L) {
  const p = E.aalloc(L.length * PART + 8) >>> 0, I = ints(E, p, L.length * 28), D = nums(E, p, L.length * 14);
  L.forEach((q, i) => { I.set([number(q.id), q.mirror ? 1 : 0, q.color ?? -1, q.parent ?? -1], i * 28); D.set([...q.pos, ...q.quat, ...(q.scale || ONE), given(q.power), given(q.burn)], i * 14 + 2); }); return p;
}
function partsOut(E, p, n) {
  const I = ints(E, p, n * 28), D = nums(E, p, n * 14); return Array.from({ length: n }, (_, i) => {
    const a = i * 28, d = i * 14 + 2, q = { id: names[I[a]], pos: [D[d], D[d + 1], D[d + 2]], quat: [D[d + 3], D[d + 4], D[d + 5], D[d + 6]], mirror: I[a + 1] === 1, color: I[a + 2] < 0 ? null : I[a + 2], parent: I[a + 3] };
    if (D[d + 7] !== 1 || D[d + 8] !== 1 || D[d + 9] !== 1) q.scale = [D[d + 7], D[d + 8], D[d + 9]]; if (!Number.isNaN(D[d + 10])) q.power = D[d + 10]; if (!Number.isNaN(D[d + 11])) q.burn = D[d + 11]; return q; });
}

// ---- what a design amounts to
const LOOK = ['bike', 'boat', 'marine', 'waterline', 'car', 'rocket', 'vertical', 'grip', 'motors', 'driveWheels', 'wheels', 'heli', 'hover', 'rotors', 'tailRotors', 'mass', 'com', 'col', 'margin', 'stall', 'thrust', 'tw', 'wingArea', 'finArea', 'engines', 'props', 'jets', 'rockets', 'gear', 'floats', 'smoke', 'ctrl', 'says'];
const TRUTHS = new Set(['car', 'rocket', 'vertical', 'heli']), POINTS = new Set(['com', 'col', 'ctrl']), HOW = ['bad', 'warn', 'info', 'good'], PUSH = ['engines', 'rockets', 'jets'];
const SAYS = [ // (S_*)
  'Start by adding a body from the parts list.',
  'The rotor can’t lift this much. Use a bigger rotor, more Power, or a lighter build.', 'Only just enough rotor lift: it will be slow to climb.', 'No tail rotor: it will spin round and round! Put one at the end of the tail.', 'The rotor is below the middle of the helicopter. Mount it on top.',
  'The rotor isn’t over the middle, so it will tip. Move it over the yellow dot.', 'No skids: it will sit on its belly. Add Helicopter Skids from Gear.', 'Ready to hover! Throttle to the middle to hold height.',
  (k) => `Its ${PUSH[k]} push it along and the wheels just roll. Add an engine from the Bike tab to drive the wheels.`, 'No engine: it can only roll downhill. Add an engine from the Bike tab.', 'The engine needs a wheel to push on. Use a Swingarm Wheel at the back.', 'The front wheel doesn’t steer. Use a Fork Wheel at the front.',
  'Heavy for its engine: it will be slow. Add Power or a bigger engine.', 'Ready to ride! Gas to go, brake to stop, steer to lean into the turns. Full gas for a wheelie!',
  (k) => `Its ${PUSH[k]} push it along and the wheels just roll. Add a Car Engine from the Car tab to drive the wheels.`, 'No engine: it can only roll downhill. Add a Car Engine from the Car tab.', 'The Car Engine needs Car Wheels to push on. Add some from the Car tab.', 'Fewer than 3 wheels: it will tip over. Use 4.',
  'Nothing steers. Use Steering Wheels at the front.', 'Heavy for its engine: it will be slow. Add Power or another engine.', 'Ready to drive! Gas to go, brake to stop (keep holding it to reverse), stick to steer.',
  'No engines: it’s a glider. It will start in the air.', 'Too heavy for its hull: it will sink! Use a bigger hull or fewer heavy parts.', 'No motor. Add an Outboard Motor, a Prop & Rudder or a Water Jet from the Boat tab.', (k) => `The ${PARTS[names[k]].name}'s propeller is out of the water. Put it at the back, down low.`,
  'Amphibious! It floats: in the water its wheels paddle it along slowly. Add an Outboard Motor to go faster.', 'Amphibious! It drives on land and floats on the water.', 'Ready to go boating! Gas to go, brake to slow down (keep holding it to reverse), stick to steer.',
  'Rocket plane: it steers like a rocket when the nose is up or the rockets are burning, and like a plane when the wings carry it.', 'Rocket ready! It launches standing up: full throttle, keep the nose pointing at the sky.', 'Not enough thrust to lift off. Add rockets or more Power.',
  'No wings. Only Arcade mode will get this off the ground.', 'Tail-heavy: the centre of mass is behind the lift. Expect flips in Sim mode. Move wings back or add weight up front.', 'Very nose-heavy. It will be hard to lift the nose. Move wings forward.', 'No vertical fin: it will yaw around in Pilot and Sim modes.',
  'Underpowered. Add engines or lose weight.', 'Thrust-to-weight over 1: it can climb straight up!', 'No landing gear: it will belly-slide on take-off. Starting in the air is easier.', 'Lopsided! It will roll or yaw in Sim mode (Arcade forgives this).', 'Looks flyable. Have fun!'];
function lookOut(E, p) {
  p >>>= 0; const D = nums(E, p, LOOK.length + POINTS.size * 2), o = {}; let k = 0; for (const n of LOOK) { if (POINTS.has(n)) { o[n] = new THREE.Vector3(D[k], D[k + 1], D[k + 2]); k += 3; } else { o[n] = TRUTHS.has(n) ? D[k] !== 0 : D[k]; k++; } }
  const c = o.ctrl, S = ints(E, p + k * 8, o.says * 3); o.ctrl = { pitch: c.x, yaw: c.y, roll: c.z }; o.warnings = Array.from({ length: o.says }, (_, i) => { const t = SAYS[S[i * 3 + 1]]; return [HOW[S[i * 3]], typeof t === 'function' ? t(S[i * 3 + 2]) : t]; }); delete o.says;
  if (o.bike) o.bike = true; else delete o.bike; if (o.boat) o.boat = true; else { delete o.boat; delete o.marine; delete o.waterline; } return o;
}
export function look(design) { const E = mod(); return lookOut(E, E.benchLook(partsIn(E, design.parts), design.parts.length, design.vertical ? 1 : 0)); }
// { rocket: it has a rocket's body; road: road wheels and no wings, a land vehicle whatever pushes it; wings }
export function kindOf(design) { const E = mod(), k = E.benchKind(partsIn(E, design.parts), design.parts.length); return { rocket: (k & 1) !== 0, road: (k & 2) !== 0, wings: (k & 4) !== 0 }; }
// the columns of hull of a list of parts, in the design's frame: [{ b, a, n, h, dA, side, part }] (src/boat.js)
export function hullsOf(parts) {
  const E = mod(), p = E.benchHulls(partsIn(E, parts), parts.length) >>> 0, n = nums(E, p, 1)[0], D = nums(E, p + 8, n * 14), v = (o) => new THREE.Vector3(D[o], D[o + 1], D[o + 2]);
  return Array.from({ length: n }, (_, i) => { const o = i * 14; return { b: v(o), a: v(o + 3), n: D[o + 13] ? v(o + 6) : null, h: D[o + 9], dA: D[o + 10], side: D[o + 11], part: D[o + 12] }; });
}
// a design as the block of numbers it flies by (kern/made.h): { n: its counts, f: the block, rows: which part of the design each of its is }. mode: 0 Arcade, 1 Pilot, 2 Simulator
export function madeOf(design, mode) { const E = mod(), p = E.made(partsIn(E, design.parts), design.parts.length, mode) >>> 0, n = ints(E, p, 7).slice(); return { n: n.subarray(0, 6), f: nums(E, p + 32, n[6]).slice(), rows: ints(E, p + 32 + n[6] * 8, n[0]).slice() }; }
// a part put where a tap met the vehicle (p, n: Vector3s, the design's space), not yet on it
export function placePart(id, p, n) { const E = mod(); return partsOut(E, E.benchLaid(number(id), put(E, p.toArray()), put(E, n.toArray())), 1)[0]; }

export class Bench {
  constructor() { this.design = { name: 'My Vehicle', parts: [] }; this.on = false; this.back = this.fwd = this.ver = 0; this._sel = -1; this._sym = 2; }
  // (begun when it's first asked for anything: the page makes its hangar before there's a memory for the module to live in, main.js boot)
  mod() { if (!this.on) { this.on = true; mod().benchNew(); this.load(this.design); } return mod(); }
  // its design read again, once something was done to it
  read() { const E = this.mod(), [p, n, sel, sym, back, fwd, ver] = ints(E, E.benchState(), 7); this.back = back; this.fwd = fwd; this.ver = ver; this._sel = sel; this._sym = sym; this.design.parts = partsOut(E, p, n); return true; }
  load(design) { this.design = design; const E = this.mod(); E.benchLoad(partsIn(E, design.parts), design.parts.length, design.vertical ? 1 : 0); this.read(); }
  get sel() { return this._sel; }
  set sel(i) { this.mod().benchChoose((this._sel = i ?? -1)); }
  chose(i) { this._sel = i; } // (it was chosen in there: kern/hangar.h)
  get sym() { return this._sym; }
  set sym(n) { this.mod().benchSym((this._sym = n)); }
  // fn(E, put) -> whether it did anything
  do(fn) { const E = this.mod(); return fn(E, (A) => put(E, A)) ? this.read() : false; }
  undo() { return this.do((E) => E.benchBack(0)); }
  redo() { return this.do((E) => E.benchBack(1)); }
  stats() { const E = this.mod(); return lookOut(E, E.benchNow()); }
  // the symmetric set part i is in: { sym: 2 mirrored, 3 or 4 round the long axis; copies: which parts }
  set(i) { const E = this.mod(), [sym, n, ...j] = ints(E, E.benchSet(i), 5); return { sym, copies: j.slice(0, n) }; }
  angles() { const E = this.mod(); return [...nums(E, E.benchAngles(), 3)]; }
  allows(n) { return this.mod().benchAllows(n) !== 0; }
  move(pos, first) { return this.do((E, P) => E.benchMove(P(pos), first)); }
  turn(quat, first) { return this.do((E, P) => E.benchTurn(P(quat), first)); }
  spin(quat, axis, deg, stood, first) { return this.do((E, P) => E.benchSpin(P(quat), axis, deg, P(stood), first)); }
  tune(burn, v, stock, first) { return this.do((E) => E.benchTune(burn, v, stock, first)); }
  size(axes, v, first) { return this.do((E) => E.benchSize(axes.reduce((m, k) => m | (1 << k), 0), v, first)); }
  flip() { return this.do((E) => E.benchFlip()); }
  paint(c) { return this.do((E) => E.benchPaint(c)); }
  align(axis, all, stood) { return this.do((E, P) => E.benchAlign(axis, all, P(stood))); }
  cut() { return this.do((E) => E.benchCut()); }
  clear() { return this.do((E) => { E.benchClear(); return 1; }); }
  // at: { p, n, part } (the design's space), or null: the first part
  place(id, at) { return this.do((E, P) => E.benchPlace(number(id), at ? P(at.p.toArray()) : 0, at ? P(at.n.toArray()) : 0, at ? at.part : -1)); }
  apply(n) { const did = this.do((E) => E.benchApply(n)); this.read(); return did; }
  // the vehicle was built as the design is now; and what's moved since: [[part, how it moved (a Matrix4)]], or null when more than that changed
  built() { this.mod().benchBuilt(); }
  moved(one = -1) { const E = this.mod(), p = E.benchMoved(one) >>> 0; if (!p) return null; const n = nums(E, p, 1)[0], D = nums(E, p + 8, n * 13); return Array.from({ length: n }, (_, i) => { const m = D.subarray(i * 13 + 1, i * 13 + 13); return [D[i * 13], new THREE.Matrix4().set(...m, 0, 0, 0, 1)]; }); }
  // the control check (controlCheck.js)
  aim(again) { this.mod().checkAim(again); }
  play() { this.mod().checkPlay(); }
  key(flaps) { this.mod().checkKey(flaps); }
  step(dt, held) { const E = this.mod(), p = E.checkStep(dt, held) >>> 0, [moving, pitch, yaw, roll, flaps, n] = nums(E, p, 6); return { moving: moving !== 0, pitch, yaw, roll, flaps, deltas: nums(E, p + 48, n) }; }
}
