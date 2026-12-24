// People up close: the page's side of kern/folk.cpp, where everyone's body, clothes, posture and drawing are: a vehicle's crew (seated, shop.js), whoever is on foot (walker.js), a pedestrian knocked over
// (crowd.js). Here: the files they are made from fetched and put in there once, the postures found kept on the device, and a Crew each to ask.
// A posture is searched for once for a person in a seat at its controls: the deploy does it for every stock vehicle's (tools/bake/boot.py -> assets/boot/postures.json) and a device keeps what it found itself
// (localStorage). Both count only while the search is the same one (SOLVER, a hash of its code and the people's files, stamped by the deploy).
//  Rig space: origin at the hip point on the seat, forward -z, up +y, metres for an adult (the seat's node has the scale).
import * as THREE from 'three';
import { WASM } from '../vendor/kern/folk.js';
import { KMOD, putIn } from './kernMod.js';
import { guest } from './lentK.js';
import { IDS } from './penIds.js';
import { works } from './worksK.js';
import { SOLVER } from './version.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), NB = 18;
const there = (f) => new URL('../assets/' + f, import.meta.url), got = (f, how) => fetch(there(f)).then((r) => (r.ok ? r[how]() : Promise.reject(new Error(`${f}: ${r.status}`))));
const all = (what, L) => Promise.all(L.map(([f, how]) => got(f, how))).catch((e) => { console.warn(`${what} unavailable`, e); return null; });
const [BODY, TARGETS, HELMETS, GAIT, FOUND] = await Promise.all([
  all('the people\'s mesh: seats with their controls only', [['people/body.json', 'json'], ['people/body.bin', 'arrayBuffer']]), all('body targets: one body for everyone', [['people/targets.bin', 'arrayBuffer']]),
  all('helmets', [['people/helmets.json', 'json'], ['people/helmets.bin', 'arrayBuffer']]), all('the walk', [['people/gait.json', 'json']]), SOLVER === 'dev' ? null : got('boot/postures.json', 'json').catch(() => null)]);

// ---------- the walk and the run, one stride each as the body's directions (assets/people/gait.json, tools/people/mocap.mjs), and standing still: the walk's average stance, straight legs, the arms
// hanging, the feet as flat as the walk has them: [the strides' lengths, standing, the frames]
const KEYS = ['hips', 'hipAx', 'shAx', 'spine', 'head', 'thighR', 'shinR', 'footR', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'uArmL', 'fArmL'];
function gaitOf(g) {
  const F = g ? ['walk', 'run'].map((c) => g.clips[c].frames.map((f) => Object.fromEntries(KEYS.map((k) => [k, V(...f[k])])))) : null, out = [];
  const W = F?.[0], mean = (k, d) => (W ? W.reduce((a, f) => a.add(f[k]), V()).normalize() : d), flat = (k) => (W ? W.reduce((a, f) => (Math.abs(f[k].y) < Math.abs(a.y) ? f[k] : a), W[0][k]).clone().setX(0).normalize() : V(0, 0, -1));
  const arm = (k, s, d) => { const a = mean(k, d); return a.set(s > 0 ? Math.max(0.06, a.x) : Math.min(-0.06, a.x), a.y, a.z * 0.3).normalize(); };
  const rest = { hips: V(0, W ? W.reduce((a, f) => a + f.hips.y, 0) / W.length : 1, 0), hipAx: V(1, 0, 0), shAx: V(1, 0, 0), spine: mean('spine', V(0, 1, 0)).setX(0).normalize(), head: mean('head', V(0, 1, 0)).setX(0).normalize(),
    thighR: V(0.02, -1, 0).normalize(), shinR: V(0.02, -1, 0.02).normalize(), footR: flat('footR'), uArmR: arm('uArmR', 1, V(0.1, -1, 0)), fArmR: mean('fArmR', V(0.05, -1, -0.1)),
    thighL: V(-0.02, -1, 0).normalize(), shinL: V(-0.02, -1, 0.02).normalize(), footL: flat('footL'), uArmL: arm('uArmL', -1, V(-0.1, -1, 0)), fArmL: mean('fArmL', V(-0.05, -1, -0.1)) };
  out.push(g ? g.clips.walk.stride : 1, g ? g.clips.run.stride : 1, ...KEYS.flatMap((k) => rest[k].toArray())); for (const f of F ? F.flat() : [rest, rest]) for (const k of KEYS) out.push(...f[k].toArray()); // (no gait: it glides, standing)
  return Float64Array.from(out);
}
// ---------- the module, with all that in it (kern/folk/body.h Files, cloth.h Helmets: addresses and counts as they lie there)
let E = null, IN = 0, WORDS = null; const NAMES = {};
const put = (A) => putIn(E, A), text = (L) => put(new TextEncoder().encode(L.join('\n') + '\n\0'));
function bodyIn([meta, bin], tb) {
  const n = meta.verts, ni = meta.tris * 3, jn = meta.jointVerts, B = meta.bones, J = Object.keys(meta.joints), at = new Map(J.map((k, i) => [k, i])), no = new Map(B.map((b, i) => [b.name, i])), off = [0]; for (const k of J) off.push(off.at(-1) + meta.joints[k].length); let o = 0; const cut = (T, m) => { const p = put(new T(bin, o, m)); o += m * T.BYTES_PER_ELEMENT; return p; }, ints = (L) => put(Int32Array.from(L));
  const pos = cut(Float32Array, n * 3), ix = cut(Uint16Array, ni), bi = cut(Uint8Array, n * 4), bw = cut(Uint8Array, n * 4), eye = cut(Uint8Array, n); o = (o + 3) & ~3; const T = tb ? meta.targets : [];
  E.fkFiles(ints([n, ni, B.length, jn, T.length, pos, cut(Float32Array, jn * 3), ix, bi, bw, eye, tb ? put(new Int8Array(tb[0])) : 0, text(B.map((b) => b.name)), text(T.map((t) => t.name)), ints(B.map((b) => no.get(b.parent) ?? -1)), ints(B.map((b) => at.get(b.hj))), ints(B.map((b) => at.get(b.tj))), ints(off), ints(J.flatMap((k) => meta.joints[k])), put(Float64Array.from(T, (t) => t.scale))]));
}
const SLOTS = ['fabric', 'skin', 'paint', 'glass', 'rubber', 'metal', 'hair', 'tint', 'gold']; // (cloth.h's materials)
function helmetsIn([meta, bin]) { // (positions stored as 16-bit fractions of posScale)
  const nv = meta.verts, q = new Int16Array(bin, 0, nv * 3), io = (nv * 9 + 3) & ~3, role = { shell: 0, accent: 1, visor: 2 }, H = ['road', 'mx', 'space'].map((k) => meta.helmets[k]), at = [0], P = []; for (const h of H) { for (const p of h.parts) P.push(role[p.role] ?? 3, SLOTS.indexOf(p.slot), p.v0, p.nv, p.i0, p.ni); at.push(P.length / 6); }
  const a = [Float32Array.from(q, (v) => (v / 32767) * meta.posScale), new Uint8Array(bin, nv * 6, nv * 3), new Uint16Array(bin, io, meta.indices), Int32Array.from(P)].map(put), R = H[2].ring, b = new ArrayBuffer(32 + 13 * 8); new Int32Array(b, 0, 8).set([...a, ...at]); new Float64Array(b, 32).set([...H[0].eye, ...H[1].eye, ...R.c, ...R.n, R.r]); E.fkHelmets(put(new Uint8Array(b)));
}
const names = (k) => { const a = E.fkNames(k) >>> 0, b = new Uint8Array(E.memory.buffer); let e = a; while (b[e]) e++; return new TextDecoder().decode(b.slice(a, e)).trim().split(' '); };
export function folk() {
  if (E) return E; const on = KMOD.on; KMOD.on = true; try { E = guest('folk', WASM, { ids: IDS.take }, works()); } finally { KMOD.on = on; } if (!E) throw new Error('no WebAssembly');
  if (works.shaken) for (const k in E) if (typeof E[k] === 'function') { const f = E[k]; E[k] = (...a) => { const r = f(...a); E.memory.grow(0); return r; }; }
  if (BODY) bodyIn(BODY, TARGETS); if (HELMETS) helmetsIn(HELMETS); const g = GAIT?.[0], p = put(gaitOf(g)); E.fkGait(p, g ? g.n : 1); E.hfree(p); IN = E.halloc(32 * 8) >>> 0; NAMES.word = names(0); NAMES.outfit = names(1); take(); return E;
}
const doubles = (p, n) => new Float64Array(E.memory.buffer, p >>> 0, n), lay = (A) => { const p = E.aalloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
// numbers another module has: where they are, where they lie in this one's memory too (a browser), else copied (Node)
const from = (O, T, p, n) => (O.memory.buffer === E.memory.buffer ? p : lay(new T(O.memory.buffer, p >>> 0, n).slice()));

// ---------- postures found already: [two words of their key as hex, their numbers]
const LS = 'skywright.postures'; let kept = 0, wide = 0;
const rows = () => { const [n, , z, at] = doubles(folk().fkKept(), 4), out = []; wide = z / 8 - 2; for (let i = 0; i < n; i++) { const p = at + i * z, k = new BigUint64Array(E.memory.buffer, p, 2); out.push([k[0].toString(16) + '-' + k[1].toString(16), Array.from(new Float64Array(E.memory.buffer, p + 16, wide), (v) => (v === v ? v : null))]); } return out; };
export const solvedPostures = () => ({ list: rows() }); // (for the bake)
function take() {
  if (SOLVER === 'dev') return; const z = doubles(E.fkKept(), 3)[2], give = (s) => { if (s?.solver !== SOLVER) return; for (const [k, v] of s.list || []) { if (v.length !== z / 8 - 2) continue; E.areset(); const b = new ArrayBuffer(z); new BigUint64Array(b, 0, 2).set(k.split('-').map((h) => BigInt('0x' + h))); new Float64Array(b, 16).set(v.map((x) => x ?? NaN)); E.fkKeep(lay(new Uint8Array(b))); } };
  try { give(JSON.parse(localStorage.getItem(LS))); } catch { /* storage unavailable */ } give(FOUND);
}
function keep() { if (SOLVER === 'dev') return; const n = doubles(E.fkKept(), 2)[1]; if (n === kept) return; kept = n; try { localStorage.setItem(LS, JSON.stringify({ solver: SOLVER, list: rows().slice(-90) })); } catch { /* full or unavailable */ } }
// While the hangar builds a vehicle again after an edit: whoever still fits their seat as well as before stays as they sit (folk/folk.h REFIT)
export const setRefit = (on) => { folk().fkRefit(on ? 1 : 0); };

// ---------- someone. root: a group that goes where their seat, or their feet, are
const CTL = ['none', 'stick', 'cyclic', 'yoke', 'wheel', 'bars'], ASK = { eye: 0, g: 3, now: 6, floor: 9, top: 10, seatZ: 11, seatY: 12, kind: 13, ctl: 14, seed: 15, thigh: 16, shin: 17, tris: 18, verts: 19, evals: 20, fore: 21 }, N_ASK = 22;
const gone = new FinalizationRegistry((p) => E.fkFree(p));
export class Crew {
  constructor(p) {
    this.p = p >>> 0; this.root = new THREE.Group(); this.root.name = 'crew'; this.root.userData.crew = this; gone.register(this, this.p, this); const a = this.ask(); keep();
    this.kind = NAMES.word[a[ASK.kind]]; this.ctl = CTL[a[ASK.ctl]]; this.seed = a[ASK.seed]; this.eye = V().fromArray(a, ASK.eye); /* (between the eyes, sat still, the head straight) */ this.floorY = a[ASK.floor] === a[ASK.floor] ? a[ASK.floor] : null; /* (the soles' height; null: on pedals or pegs) */ this.top = a[ASK.top]; this.slid = [a[ASK.seatZ], a[ASK.seatY]]; this.legs = [a[ASK.thigh], a[ASK.shin]]; this.fore = a[ASK.fore]; this.posed = false; /* (posed: whether its last step moved it) */
  }
  // whoever sits in the seat whose row lies at p in the works (O: that module; kern/build/seats.h sitterAt), n numbers of it
  static seated(O, p, n, words) { folk(); if (WORDS !== words) { WORDS = words; const at = new Map(NAMES.word.map((w, i) => [w, i])); E.areset(); E.fkWords(lay(Int32Array.from(words, (w) => at.get(w) ?? -1)), words.length); } E.areset(); return new Crew(E.fkSeat(from(O, Float64Array, p, n))); }
  // or by what they wear and hold. over: { colours, headgear } other than their outfit's (outfit.h OUTFITSET), or another's (their .outfit)
  static of(kind = 'light', ctl = 'none', { seed = 0, over = null, stand = false } = {}) {
    folk(); E.areset(); const k = NAMES.word.indexOf(kind), o = over && Float64Array.from(NAMES.outfit, (w) => (over[w] === undefined ? NaN : over[w] === null ? -1 : w === 'head' && typeof over[w] === 'string' ? HEADS[over[w]] : +over[w])); return new Crew(E.fkNew(k, CTL.indexOf(ctl), seed, o ? lay(o) : 0, stand ? 1 : 0, 0));
  }
  get coats() { return E.fkCoats(this.p); } // (which of the renderer's materials: 1 cloth, skin and the rest, 2 glasses and visors, 4 a gold film, 8 a clear bubble)
  get outfit() { const a = doubles(E.fkWorn(this.p), NAMES.outfit.length); return Object.fromEntries(NAMES.outfit.map((w, i) => [w, a[i]])); }
  ask() { return doubles(E.fkAsk(this.p), N_ASK).slice(); }
  // how far the g has swung the eyes (rig space, from where they rest): the torso's swing about the hips, not the head turning to look
  gEye(out = V()) { return out.fromArray(doubles(E.fkAsk(this.p), N_ASK), ASK.g); }
  // where the eyes are now: a rider bends over the tank and leans into turns
  eyeNow(out = V()) { return out.fromArray(doubles(E.fkAsk(this.p), N_ASK), ASK.now); }
  // first person: the head and torso, and all they wear, aren't there to see: the camera is in the head. Hands, legs and what they hold stay
  firstPerson(on) { E.fkBlind(this.p, on ? 1 : 0); }
  // a frame in the seat. c: { pitch, roll, yaw, throttle, steer } (stick back = +pitch, right = +roll and +yaw), gf: the specific force in the rig's frame, in g; a rider's lean, tuck, foot, bikeLean, shift
  // (its weight: + back, - forward) and hands: where the fork has its grips now, [left, right], null: broken off; coarse: without the arms' search -> still moving
  step(c, dt, coarse = false) {
    const i = doubles(IN, 23), h = c.hands, g = c.gf; i[0] = c.pitch || 0; i[1] = c.roll || 0; i[2] = c.yaw || 0; i[3] = c.throttle ?? 0.4; i[4] = c.steer || 0; i[5] = c.lean || 0; i[6] = c.tuck || 0; i[7] = c.foot || 0; i[8] = c.bikeLean || 0; i[9] = c.shift || 0; i[10] = g ? 1 : 0; if (g) { i[11] = g.x; i[12] = g.y; i[13] = g.z; }
    i[14] = h ? 1 : 0; if (h) for (let k = 0; k < 2; k++) { const a = h[k]; i[15 + k] = a ? 1 : 0; if (a) { i[17 + k * 3] = a.x; i[18 + k * 3] = a.y; i[19 + k * 3] = a.z; } } const r = E.fkStep(this.p, IN, dt || 0, coarse ? 1 : 0); this.posed = !!(r & 2); return !!(r & 1);
  }
  // on foot, a moment of the gait: { phase (0..1 round one stride: the right foot planted at 0, the left at 0.5), speed (m/s), look (the head's turn), lean (into a turn), air (0..1: off the ground, legs tucked), sit (0..1: on a bench) }
  walk(s) { E.fkWalk(this.p, s.phase || 0, s.speed || 0, s.air || 0, s.lean || 0, s.sit || 0, s.look || 0); }
  stride(speed) { return E.fkStride(this.p, speed); } // (a whole stride's length at a speed, in the rig's units: the walker moves the phase on by distance / stride)
  // its bones in rig space, where they lie: 18 places, then 18 turns; written by whoever drives it another way (ragdoll.js), then moved()
  get bones() { return doubles(E.fkBones(this.p), NB * 7); }
  moved() { E.fkMoved(this.p); }
  get posture() { return doubles(E.fkPosture(this.p), 47); } // (rig.h Rig, from its posture on: tests)
  // someone else's clothes, skin and hair on the marks it was made in (0xrrggbb: crowd.js)
  wears(shirt, trousers, skin, hair) { E.fkWears(this.p, shirt, trousers, skin, hair); }
  // its triangles at a level (0 all, 4 the fewest), by the matrix M: 9 numbers each
  triangles(level, M) { E.areset(); const n = E.aalloc(8) >>> 0, p = E.fkTris(this.p, level, lay(Float64Array.from(M.elements)), n) >>> 0; return new Float32Array(E.memory.buffer, p, new Int32Array(E.memory.buffer, n, 1)[0] * 9).slice(); }
  // what a ray in M's space meets of it first: { t, normal }, or null
  ray(M, o, d) { E.areset(); const a = doubles(E.fkRay(this.p, lay(Float64Array.from(M.elements)), lay(Float64Array.of(o.x, o.y, o.z)), lay(Float64Array.of(d.x, d.y, d.z))), 4); return a[0] > 0 ? { t: a[0], normal: V(a[1], a[2], a[3]) } : null; }
  // its body alone, no clothes on, as its bones are now: { pos, part (kern/folk/body.h S_), along, eye, index, head (its middle, on its bone) } (tools/people/crowd.mjs)
  bare() { E.areset(); const p = E.fkBare(this.p) >>> 0, w = new Uint32Array(E.memory.buffer, p, 7).slice(), [n, ni] = w.slice(5), B = E.memory.buffer; return { pos: new Float32Array(B, w[0], n * 3).slice(), part: new Uint8Array(B, w[1], n).slice(), along: new Float32Array(B, w[2], n).slice(), eye: new Uint8Array(B, w[3], n).slice(), index: new Uint32Array(B, w[4], ni).slice(), head: V(...new Float64Array(B, p + 32, 3)) }; }
  // for its cabin's light (shop.js light), by M (the vehicle from its rig), where O can read it: kern/build/cabinlit.h Worn's numbers, and its bones' places. There till this module's room is next given back
  lent(O, M) {
    const at = E.fkLent(this.p, lay(Float64Array.from(M))) >>> 0, w = new Uint32Array(E.memory.buffer, at, 9).slice(), [n, ni, nb] = w.slice(6), same = O.memory.buffer === E.memory.buffer;
    const to = (T, p, m) => { if (same) return p; const A = new T(E.memory.buffer, p, m).slice(), q = O.aalloc(A.byteLength + 8) >>> 0; new T(O.memory.buffer, q, m).set(A); return q; };
    return { at: [to(Float32Array, w[0], n * 3), to(Float32Array, w[1], n * 3), to(Uint32Array, w[2], ni), to(Uint16Array, w[3], n * 4), to(Float32Array, w[4], n * 4)], n, ni, nb, bones: new Float64Array(E.memory.buffer, w[5], nb * 3).slice() };
  }
  lit(O, L, S) { const n = this.ask()[ASK.verts]; E.areset(); E.fkLit(this.p, from(O, Uint16Array, L, n * 4), from(O, Int8Array, S, n * 4)); }
  hits() { const a = doubles(E.fkHits(this.p), 6); return { legs: a[0], torso: a[1], arms: a[2], head: a[3], held: [a[4], a[5]] }; } // (how deep a rider is in the bodywork, how far onto its grip each hand is: tools/test/riders.js)
  get evals() { return this.ask()[ASK.evals]; }
  end() { if (!this.p) return; gone.unregister(this); E.fkFree(this.p); this.p = 0; this.root.removeFromParent(); }
}
const HEADS = { none: 0, helmet: 1, bubble: 4, headset: 5, bare: 6, cap: 7, leather: 8 }; // (cloth.h H_)

// ---------- a layer of them on the screen (kern/folk/show.h, src/gfx/layers/people.js). list: [{ crew, on, all }], shown where their roots are
export class Shown {
  constructor() { this.E = folk(); this.p = E.fkShow() >>> 0; }
  frame(list, eye, px, most, sun, baked) {
    const n = list.length, D = doubles(n ? E.fkHere(this.p, n) : 0, n * 19); list.forEach(({ crew, on, all }, i) => { const o = i * 19; D[o] = crew.p; D[o + 1] = on ? 1 : 0; D[o + 2] = all ? 1 : 0; D.set(crew.root.matrixWorld.elements, o + 3); });
    return doubles(E.fkFrame(this.p, n, eye.x, eye.y, eye.z, px, most, sun.x, sun.y, sun.z, baked), 3).slice();
  }
  free() { if (this.p) E.fkHide(this.p); this.p = 0; }
}
