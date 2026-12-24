// The page's side of kern/crew.h: a figure's rig (how it sits, holds the controls, rides or walks), its numbers put in once and its
// bones read back. What the figure looks like, and dressing a vehicle's seats: crew.js.
// A posture is solved once for this person in this seat at these controls and kept, in memory and on the device: the deploy solves
// every stock vehicle's crew (tools/bake/boot.py -> assets/boot/postures.json), and each device keeps what it solved itself in
// localStorage. Both are only used while the solver is the same (SOLVER, a hash of its code and the people's meshes, stamped by the deploy).
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { SOLVER } from './version.js';
import { body, person, handModel, bodyDims, spinePose, armRest, headSize, limbRadii, segmentOf, frame } from './body.js';
import { prepObstacle } from './obstacles.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), NB = 18;
const read = (f) => (typeof f === 'string' ? fetch(new URL(f, import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null);
const postureBake = SOLVER === 'dev' ? null : read('../assets/boot/postures.json');

// ---- who each seed is (the body mesh's macro targets, body.js person()): ancestry loosely matching the skin tone (crew.js SKIN), sex, age,
// build and height, so two crew side by side are two different people
export const PEOPLE = [
  { anc: [0.1, 0.2, 0.7], male: 0.95, age: 0.12, muscle: 0.25, weight: 0.15, height: 0.25 },
  { anc: [0.15, 0.55, 0.3], male: 0.04, age: 0.05, muscle: 0.0, weight: -0.25, height: -0.45 },
  { anc: [0.85, 0.05, 0.1], male: 0.92, age: 0.28, muscle: 0.4, weight: 0.45, height: 0.45 },
  { anc: [0.0, 0.1, 0.9], male: 0.06, age: 0.18, muscle: 0.1, weight: 0.1, height: -0.1 },
];
// the proportions of a figure without the people's mesh (it didn't load)
const DIM = { lean: 0.2, spine: 0.5, shoulderW: 0.19, shoulderUp: 0.44, shoulderZ: 0.02, upper: 0.29, fore: 0.27, hand: 0.05, hipW: 0.1, thigh: 0.45, shin: 0.43, ankle: 0.07, ankleH: 0.07, thighTop: 0.075 };
// Where the controls are, per control kind (rig space, scale 1), where the vehicle doesn't say (seat.controls)
const CTL = {
  stick: { stickBase: V(0, -0.1, -0.44), stickLen: 0.36, thrBase: V(-0.3, 0.06, -0.12), thrLen: 0.17 }, // centre stick between the knees, throttle on the left console
  cyclic: { stickBase: V(0, -0.12, -0.42), stickLen: 0.42, collBase: V(-0.27, 0.02, 0.1), collLen: 0.42 }, // helicopter: cyclic between the knees, collective lever beside the seat (raised with the throttle)
  yoke: { colBase: V(0, -0.3, -0.62), colLen: 0.62, yokeR: 0.15 },
  wheel: { col: V(0, 0.28, -0.52), tilt: 0.42, wheelR: 0.19, spokes: [Math.PI / 2, Math.PI * 1.18, Math.PI * 1.82] }, // (spoke angles from 3 o'clock, anticlockwise)
  bars: {}, // a motorbike: hands on the fork's grips (given every frame), feet on the pegs, the body leans and tucks
  none: {},
};

// ---- the module, with the gait in it (#625): a walk and a run from motion capture (assets/people/gait.json, tools/people/mocap.mjs), one stride
// each as the body's directions; standing still: the walk's average stance, straight legs, the arms hanging, the feet as flat as the walk has them
const KEYS = ['hips', 'hipAx', 'shAx', 'spine', 'head', 'thighR', 'shinR', 'footR', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'uArmL', 'fArmL'];
const gait = await read('../assets/people/gait.json').then((g) => {
  const F = g ? ['walk', 'run'].map((c) => g.clips[c].frames.map((f) => Object.fromEntries(KEYS.map((k) => [k, V(...f[k])])))) : null, n = g ? g.n : 1, out = [];
  const W = F?.[0], mean = (k, d) => (W ? W.reduce((a, f) => a.add(f[k]), V()).normalize() : d), flat = (k) => (W ? W.reduce((a, f) => (Math.abs(f[k].y) < Math.abs(a.y) ? f[k] : a), W[0][k]).clone().setX(0).normalize() : V(0, 0, -1));
  const arm = (k, s, d) => { const a = mean(k, d); return a.set(s > 0 ? Math.max(0.06, a.x) : Math.min(-0.06, a.x), a.y, a.z * 0.3).normalize(); };
  const rest = { hips: V(0, W ? W.reduce((a, f) => a + f.hips.y, 0) / W.length : 1, 0), hipAx: V(1, 0, 0), shAx: V(1, 0, 0), spine: mean('spine', V(0, 1, 0)).setX(0).normalize(), head: mean('head', V(0, 1, 0)).setX(0).normalize(),
    thighR: V(0.02, -1, 0).normalize(), shinR: V(0.02, -1, 0.02).normalize(), footR: flat('footR'), uArmR: arm('uArmR', 1, V(0.1, -1, 0)), fArmR: mean('fArmR', V(0.05, -1, -0.1)),
    thighL: V(-0.02, -1, 0).normalize(), shinL: V(-0.02, -1, 0.02).normalize(), footL: flat('footL'), uArmL: arm('uArmL', -1, V(-0.1, -1, 0)), fArmL: mean('fArmL', V(-0.05, -1, -0.1)) };
  out.push(g ? g.clips.walk.stride : 1, g ? g.clips.run.stride : 1, ...KEYS.flatMap((k) => rest[k].toArray())); for (const f of F ? F.flat() : [rest, rest]) for (const k of KEYS) out.push(...f[k].toArray()); // (no gait: it glides, standing)
  return { n, d: Float64Array.from(out) };
});
let E = null, IN = 0, NAMES = null; const gone = new FinalizationRegistry((p) => E.crewFree(p));
function mod() {
  if (E) return E; E = noWorld().E; const g = putIn(E, gait.d); E.crewGait(g, gait.n); E.hfree(g); IN = E.halloc(23 * 8) >>> 0;
  const b = new Uint8Array(E.memory.buffer), a = E.crewNames() >>> 0; let e = a; while (b[e]) e++; NAMES = new TextDecoder().decode(b.slice(a, e)).trim().split(' '); return E;
}
const doubles = (p, n) => new Float64Array(E.memory.buffer, p, n);
// f with these arrays in the module for as long as it runs
function lent(arrays, f) { const at = arrays.map((a) => putIn(E, a)); try { return f(...at); } finally { at.forEach((p) => E.hfree(p)); } }

// ---- a body measured, in the module once: its lengths, hands and limbs, and its torso's skin with the bones that bend it
const bodies = new Map(), SCALE = 1.07;
function bodyIn(S) {
  const key = S ? S.id : null; let p = bodies.get(key); if (p) return p; const D = { ...DIM, ...(S ? bodyDims(S) : {}) }, q = (o) => [o.x, o.y, o.z], m = [S ? 1 : 0, D.lean, D.spine, D.shoulderW, D.shoulderUp, D.shoulderZ, D.upper, D.fore, D.hipW, D.thigh, D.shin, D.ankleH, D.thighTop];
  const hip = [], sp = [], spB = [], bones = [];
  if (!S) { for (const t of [-1, 1]) m.push(0, 0, 0, t, 0, 0, 0, 1, 0); m.push(0, 0.135, -0.01, 0, 0, 0, 0.045, 0, 0, 0.038, 0, 0, 0.075, 0, 0, 0.05, 0, 0, -0.19, 0.05, 0.07, 0.045); while (m.length < 77) m.push(0); }
  else {
    const H = handModel(S), A = armRest(S), h = headSize(S), L = limbRadii(S), { bones: SB, byName: N } = S, J = (n) => SB[N[n]].h.clone().multiplyScalar(SCALE), F = V(0, 0, -1);
    for (const s of ['R', 'L']) { const r = A[s].uInSpine.clone().invert(); m.push(H[s].gx, H[s].gy, H[s].palm, H[s].thumb, r.x, r.y, r.z, r.w, A[s].twist0); }
    m.push(...q(h.centre), ...q(h.radii)); for (const k of ['uArm', 'fArm', 'thigh', 'shin']) m.push(L[k].r, ...L[k].off); m.push(L.foot.toe, L.foot.heel, L.foot.sole, L.foot.r);
    // the torso's skin in its rig bones' frames: the hips' as they are, the spine's still in the mesh's own (each point's vertebra bends it first)
    const hc = J('upperleg01.L').add(J('upperleg01.R')).multiplyScalar(0.5), up = J('neck01').sub(hc), Lh = frame(hc, up, F).invert(), Ls = new THREE.Matrix4().makeScale(1, D.spine / (up.length() - 0.03), 1).multiply(frame(hc.clone().add(V(0, 0.03, 0)), up, F).invert());
    const seg = SB.map((b) => segmentOf(b.name)), order = [], at = new Map(), go = (i) => { if (at.has(i)) return at.get(i); const par = SB[i].parent != null && N[SB[i].parent] != null ? go(N[SB[i].parent]) : -1; at.set(i, order.length); order.push([i, par]); return at.get(i); }; SB.forEach((_, i) => { if (seg[i] === 'spine') go(i); }); // (parents first)
    for (const [i, par] of order) { const b = SB[i], c = b.h.clone().multiplyScalar(SCALE); bones.push(par, /^spine0[1-4]$/.test(b.name) ? 1 : /^clavicle\./.test(b.name) ? 2 : 0, c.x, c.y, c.z, Math.sign(b.t.x)); }
    for (let i = 0; i < S.n; i++) {
      let wh = 0, ws = 0; for (let k = 0; k < 4; k++) { const w = S.bw[i * 4 + k], g = seg[S.bi[i * 4 + k]]; if (g === 'hips') wh += w; else if (g === 'spine') ws += w; } if (wh + ws < 200) continue; // (mostly torso)
      const v = V(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).multiplyScalar(SCALE); if (wh >= ws) hip.push(...q(v.applyMatrix4(Lh))); else { sp.push(v.x, v.y, v.z); spB.push(at.get(S.bi[i * 4]) ?? -1); }
    }
    const e = Ls.elements; for (let r = 0; r < 3; r++) m.push(e[r], e[4 + r], e[8 + r], e[12 + r]); m.push(...q(J('neck01')), ...q(J('upperarm01.R')), ...q(J('upperarm01.L')), at.get(N.neck01), at.get(N['shoulder01.R']), at.get(N['shoulder01.L']));
  }
  p = lent([Float64Array.from(m), Float64Array.from(hip), Float64Array.from(sp), Int32Array.from(spB), Float64Array.from(bones)], (a, b, c, d, e) => E.crewPerson(a, b, hip.length / 3, c, d, spB.length, e, bones.length / 6) >>> 0);
  bodies.set(key, (p = { p, D })); return p;
}

// ---- what is asked of it, as the module takes it
const PARTS = { head: 1, torso: 2, arms: 4, hands: 8, legs: 16, feet: 32 }, CTLS = ['none', 'stick', 'cyclic', 'yoke', 'wheel', 'bars'], ADJ = ['pedZ', 'pedY', 'seatZ', 'seatY']; // (ADJ: what a vehicle may declare adjustable)
function obstaclesIn(list) {
  if (list.nums) return Float64Array.from(list.nums, (v) => v ?? NaN); /* (a vehicle's own, kern/build/seats.h: these numbers already) */ const out = []; for (const d of list.list) {
    const o = prepObstacle(d), a = (v) => [v.x, v.y, v.z]; out.push(['plane', 'box', 'cap', 'well', 'tube'].indexOf(o.k), o.parts ? o.parts.reduce((s, k) => s | PARTS[k], 0) : 63, o.margin ?? NaN);
    if (o.k === 'plane') out.push(...a(o.n), o.d); else if (o.k === 'box') out.push(...a(o.c), ...a(o.h), ...o.ax.flatMap(a)); else if (o.k === 'cap') out.push(...a(o.a), ...a(o.b), o.r);
    else if (o.k === 'well') out.push(o.rings.length, o.rings[0].length, o.y0, o.y1, o.cx, o.cz, ...o.rings.flat(2)); else out.push(o.rows.length, o.ex, o.ey, o.below === 'walls' ? 1 : 0, o.wBelow, o.top, ...o.rows.flatMap((r) => [r[0], r[1], r[2], r[3], r[4] ?? NaN, r[5] ?? NaN]));
  } return Float64Array.from(out);
}
const loft = (L) => [L.length, ...L.flatMap((s) => [s.z, s.hw, s.top, s.bot, s.n ?? 3, s.cx || 0])];
function setOf(R, eye) {
  const { o, C, opts: { seat: st, ride: r, stand } } = R, s = {}, v3 = (k, v) => { if (v) { s[k + 'x'] = v.x ?? v[0]; s[k + 'y'] = v.y ?? v[1]; s[k + 'z'] = v.z ?? v[2]; } }, on = (x) => (x ? 1 : 0);
  Object.assign(s, { ctl: CTLS.indexOf(R.ctl), stand: on(stand), eye: on(eye), bulk: o.bulk || 0, vest: on(o.vest), light: on(o.tee || o.shirt), shorts: on(o.shorts), hump: on(o.hump), bigBoots: on(o.bigBoots), helm: o.head === 'bubble' ? 2 : o.head === 'helmet' || o.head === 'fullface' ? 1 : 0, gloveT: R.body ? o.gloveT || 0 : 0,
    stickLen: C.stickLen, hasThr: on(C.thrBase), thrLen: C.thrLen, collLen: C.collLen, colLen: C.colLen, yokeR: C.yokeR, wheelR: C.wheelR, tilt: C.tilt, nSpoke: C.spokes?.length, pedZ: C.pedZ ?? -0.86, pedY: C.pedY ?? -0.34, groundY: R.groundY });
  v3('stick', C.stickBase); v3('thr', C.thrBase); v3('coll', C.collBase); v3('base', C.colBase); v3('col', C.col); C.spokes?.forEach((a, i) => { s['sp' + i] = a; }); ADJ.forEach((k, i) => { const a = C.adjust?.[k]; s['a' + i] = a ? a[0] : NaN; s['b' + i] = a ? a[1] : NaN; }); v3('peg0', R.pegs[0]); v3('peg1', R.pegs[1]);
  if (st) { Object.assign(s, { seat: 1, panTop: st.panTop, backTop: st.backTop, backZ: st.backZ, seatTilt: st.tilt, floor: st.floor ?? NaN, pedals: on(st.feet === 'pedals') }); const X = st.obstacles; if (X) { v3('o', X.p); s.os = X.s; const q = X.q || [0, 0, 0, 1]; s.oqx = q[0]; s.oqy = q[1]; s.oqz = q[2]; s.oqw = q[3]; } }
  if (r) { Object.assign(s, { ride: 1, attack: on(r.stance === 'attack'), grip: on(r.knees === 'grip'), rideLean: r.lean ?? 0.35, hz0: r.hz0 ?? 0, hip: r.legs?.hip ?? 1.66, knee: r.legs?.knee ?? 1.85, hasGrips: on(r.grips?.length === 2) }); if (s.hasGrips) { v3('gripL', r.grips[0]); v3('gripR', r.grips[1]); } }
  return Float64Array.from(NAMES, (k) => s[k] ?? 0);
}

// ---- postures solved already: person, seat and controls -> { v, g: where the hands hold a wheel's rim, score, tuck }
const LS = 'skywright.postures', POSTURES = new Map(), RIDES = new Map(), VAR = ['lean', 'flex', 'prot', 'slide', 'shin', 'splay', 'colZ', 'colY', 'pedZ', 'pedY', 'seatZ', 'seatY', 'hz', 'fwd', 'kOut', 'hy'], NV = VAR.length;
const keep = () => { if (SOLVER !== 'dev') try { localStorage.setItem(LS, JSON.stringify({ solver: SOLVER, list: [...POSTURES].slice(-60), rides: [...RIDES].slice(-30) })); } catch { /* full or unavailable */ } };
export const solvedPostures = () => ({ list: [...POSTURES], rides: [...RIDES] }); // (for the bake)
if (SOLVER !== 'dev') {
  const take = (s) => { if (s?.solver !== SOLVER) return; for (const [M, L] of [[POSTURES, s.list], [RIDES, s.rides]]) for (const [k, r] of L || []) if (!M.has(k)) M.set(k, r); };
  try { take(JSON.parse(localStorage.getItem(LS))); } catch { /* storage unavailable */ }
  take(await postureBake);
}
// A seat changed by an edit in the hangar (a part moved: the cockpit's tub, from the skin blend, shifts): the posture last solved for this
// person, controls and seat layout is kept if it scores no worse in this seat (REFIT_K): no solve. Compared with the posture last solved, not
// the last kept, so a run of edits can't drift. Only while the hangar rebuilds for an edit (setRefit): anywhere else every seat is solved for.
const LAST = new Map(), REFIT_K = 0.01; let REFIT = false;
export const setRefit = (on) => { REFIT = !!on; };

// A figure's rig. opts: { pegs, groundY, seat, helm (where the vehicle has its controls), ride (the bodywork round a rider: crew.js rideGeometry), stand }
export class Rig {
  constructor(kind, ctl, outfit, seed, opts = {}) {
    mod(); this.kind = kind; this.ctl = ctl; this.o = outfit; this.seed = seed; this.opts = opts; this.pegs = opts.pegs || [V(-0.24, -0.62, 0), V(0.24, -0.62, 0)]; this.groundY = opts.groundY ?? -1.1; this.standing = !!opts.stand;
    this.C = { ...(CTL[ctl] || CTL.none), ...(opts.helm || {}) }; this.body = body() ? person(PEOPLE[seed % PEOPLE.length]) : null; const who = bodyIn(this.body), r = opts.ride, st = opts.seat; this.D = who.D; // (proportions: the body mesh's own, so its limbs aren't stretched)
    const O = st?.obstacles, nO = O?.nums ? O.n : O?.list?.length || 0, X = nO ? obstaclesIn(O) : new Float64Array(0), L = Float64Array.from(r ? [r.saddle, ...r.around].flatMap(loft) : []);
    this.at = lent([setOf(this, opts.eye), X, L], (a, b, c) => E.crewNew(who.p, a, b, nO, X.length, c, L.length) >>> 0); gone.register(this, this.at); this.vAt = E.crewV(this.at) >>> 0;
    this.p = Array.from({ length: NB }, () => V()); this.q = Array.from({ length: NB }, () => new THREE.Quaternion());
    if (opts.stand) E.crewStand(this.at); else if (ctl === 'bars' && r) this.ride(r); else if (this.body && st) this.sit(st); else E.crewSit(this.at, 1); this.read();
  }
  // its numbers, as the module has them now (kern/crew.h Rig, from its posture on)
  get n() { const b = E.memory.buffer; if (this.buf !== b) { this.buf = b; this._n = new Float64Array(b, this.vAt, 47); this._b = new Float64Array(b, this.at, NB * 7); } return this._n; }
  read() { this.n; const b = this._b; for (let i = 0; i < NB; i++) { this.p[i].fromArray(b, i * 3); this.q[i].fromArray(b, NB * 3 + i * 4); } }
  get v() { const n = this.n; return Object.fromEntries(VAR.map((k, i) => [k, n[i]])); }
  get floorY() { const y = this.n[20]; return y === y ? y : null; } // (null: the feet are on pedals or pegs)
  get seatY() { return this.n[21]; } get rideSeatY() { return this.n[22]; } get armEvals() { return this.n[23]; } // (armEvals: arm placements tried, for tools/test/riders.js)
  get grips() { const n = this.n; return { R: { r: n[24] }, L: { r: n[25] } }; }
  get swing() { const n = this.n; return { at: V().fromArray(n, 26), q: new THREE.Quaternion().fromArray(n, 29) }; } // (the torso's swing about the hips under g)
  get held() { return [this.n[45], this.n[46]]; } // (how far onto its grip each hand is, right first)
  get spine() { if (!this.body) return null; const n = this.n; return spinePose(this.D, n[1], n[2], this.body); }
  given(r) { const n = this.n; n.set(r.v); n[16] = r.g?.[0] ?? NaN; n[17] = r.g?.[1] ?? NaN; n[18] = r.score; n[19] = r.tuck; }
  got() { const n = this.n; return { v: Array.from(n.subarray(0, NV)), g: n[16] === n[16] ? [n[16], n[17]] : null, score: n[18], tuck: n[19] }; }
  sit(st) {
    const who = [this.kind, this.ctl, this.seed % PEOPLE.length], helm = JSON.stringify(this.opts.helm || null), key = [...who, JSON.stringify(st), helm].join('|'), was = POSTURES.get(key); if (was) { this.given(was); return E.crewSit(this.at, 0); }
    const fam = [...who, helm].join('|'), sig = JSON.stringify(st, (k, x) => (typeof x === 'number' ? 0 : x)), last = LAST.get(fam);
    if (REFIT && last?.sig === sig) { this.given(last.r); const c = E.crewTry(this.at); if (c <= last.r.score + Math.abs(last.r.score) * REFIT_K + 1e-4) { this.n[18] = c; POSTURES.set(key, this.got()); return E.crewSit(this.at, 0); } this.n.fill(NaN, 16, 18); }
    E.crewSolve(this.at); const r = this.got(); POSTURES.set(key, r); keep(); LAST.set(fam, { sig, r });
  }
  ride(r) { const key = [this.kind, this.seed % PEOPLE.length, JSON.stringify(r), JSON.stringify(this.pegs)].join('|'), was = RIDES.get(key); if (was) { this.given(was); return E.crewRide(this.at); } E.crewSolveRide(this.at); RIDES.set(key, this.got()); keep(); }
  // a frame of it. c: { pitch, roll, yaw, throttle, steer } (stick back = +pitch, right = +roll and +yaw), gf: the specific force in the rig's frame, in g; a
  // rider's lean, tuck, foot, bikeLean, shift (its weight: + back, - forward) and hands: where the fork has its grips now, [left, right], null: broken off -> 1 still moving, 2 posed
  step(c, dt) {
    const i = doubles(IN, 23), h = c.hands, g = c.gf; i[0] = c.pitch || 0; i[1] = c.roll || 0; i[2] = c.yaw || 0; i[3] = c.throttle ?? 0.4; i[4] = c.steer || 0; i[5] = c.lean || 0; i[6] = c.tuck || 0; i[7] = c.foot || 0; i[8] = c.bikeLean || 0; i[9] = c.shift || 0; i[10] = g ? 1 : 0; if (g) { i[11] = g.x; i[12] = g.y; i[13] = g.z; }
    i[14] = h ? 1 : 0; if (h) for (let k = 0; k < 2; k++) { const a = h[k]; i[15 + k] = a ? 1 : 0; if (a) { i[17 + k * 3] = a.x; i[18 + k * 3] = a.y; i[19 + k * 3] = a.z; } } const r = E.crewStep(this.at, IN, dt || 0, this.coarse ? 1 : 0); if (r & 2) this.read(); return r;
  }
  // on foot, a moment of the gait: { phase (0..1 round one stride: the right foot planted at 0, the left at 0.5), speed (m/s), look (the head's turn), lean (into a turn), air (0..1: off the ground, legs tucked), sit (0..1: on a bench) }
  walk(s) { E.crewWalk(this.at, s.phase || 0, s.speed || 0, s.air || 0, s.lean || 0, s.sit || 0, s.look || 0); this.read(); }
  strideAt(speed) { return E.crewStride(this.at, speed); } // (the whole stride's length at a speed, in the rig's units: the walker moves the phase on by distance / stride)
  hits() { E.crewHits(this.at); const o = doubles(E.answer() >>> 0, 4); return { legs: o[0], torso: o[1], arms: o[2], head: o[3] }; } // (how deep a rider is in the bodywork: tools/test/riders.js)
}
