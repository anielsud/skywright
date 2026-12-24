// A vehicle built in compiled code (kern/build/): the page's side of it. The stored parts are opened once into the works (their table, then each shape's numbers
// when a part with it is first wanted); a vehicle is a number, asked by that number.
import * as THREE from 'three';
import { works, put } from './worksK.js';
import { REST } from './liveDisplays.js';
import { PARTS } from './parts.js';
import { buildCrew, OUTFITS } from './crew.js';
import { CATS, ENGINES, Paints } from './paints.js';
import { fighterGlassLine } from './partDetail.js';
import { TC } from './supersonicParts.js';
import { FINISH, LIVERIES } from './liveries.js';
import { linear } from './vehicleK.js';

const SIGNALS = Object.keys(REST), numbersOf = (S) => Float64Array.from(SIGNALS, (k) => +S[k] || 0);

// what each part is, as kern/build/defs.h Def has it (NaN: not said)
const DEF = (id, d, word) => { const n = (v) => (v === undefined || v === null ? NaN : +v), y = (v) => (v ? 1 : 0), w = d.wing, g = d.gear; return [word.get(id) ?? -1, CATS.indexOf(d.cat), y(d.attach === 'fin'), n(d.frontal), n(d.ramp?.z0), n(d.ramp?.z1), n(d.ramp?.door), ...(d.eye || [NaN, NaN, NaN]), y(d.allMoving), y(d.mudFlaps), y(d.axles === 'solid' || d.axle === 'solid'), y(d.smoke), d.light === 'nav' ? 1 : d.light ? 2 : 0, d.engine ? ENGINES.indexOf(d.engine.type) : 0, y(d.boatHull),
  y(w), n(w?.span), n(w?.root), n(w?.tip), n(w?.sweep), n(w?.dihedral), n(w?.thick), n(w?.camber), n(w?.hinge), n(w?.ar), y(w?.planform === 'ellipse'), y(w?.flaps), y(w?.slats), w?.strips?.length || 0, y(g), n(g?.len), n(g?.r), y(g?.retract), g?.wheels || 0, y(g?.float), y(g?.skid), y(g?.steer), n(g?.flen), n(g?.clen), n(g?.cr), y(g?.drive)]; };

// F: { table: its bytes, words: every name in it, bytes(at, n): that many of the file's own (partModels.js) }
const SHOPS = new WeakMap();
// what makes a vehicle of its parts, in order
export const STEPS = ['vehicleJoin', 'vehicleFit', 'vehicleClear', 'vehicleSeats', 'vehicleLooks'];
export class Shop {
  // the works' own (one a memory: its parts, paints and pictures are kept there)
  static of(F) { const E = works(); let S = SHOPS.get(E); if (!S) SHOPS.set(E, (S = new Shop(F()))); return S; }
  constructor(F) { const E = (this.E = works()); this.F = F; this.word = new Map(F.words.map((w, i) => [w, i])); const p = E.halloc(F.table.length) >>> 0; new Uint8Array(E.memory.buffer, p, F.table.length).set(F.table); if (!E.modelOpen(p)) throw new Error('not a table of parts'); E.areset(); E.liveRest(put(E, numbersOf(REST)), SIGNALS.length, SIGNALS.indexOf('pitch'), SIGNALS.indexOf('roll'));
    const D = Object.entries(PARTS).flatMap(([id, d]) => { if (d.cat && !CATS.includes(d.cat)) throw new Error(`no kind ${d.cat}`); return DEF(id, d, this.word); }), n = Object.keys(PARTS).length, z = E.defsGiven(put(E, Float64Array.from(D)), n); if (z !== D.length / n * 8) throw new Error(`a part's definition is ${z} bytes, not ${D.length / n * 8}`);
    const G = fighterGlassLine().flat(); E.linesGiven(put(E, Float64Array.from(G)), G.length / 2); const along = (f) => put(E, Float64Array.from({ length: 602 }, (_, i) => { const z = TC.z0 + (TC.z1 - TC.z0) * ((i >> 1) / 300); return i & 1 ? f(z) : z; })); E.tandemGiven(along(TC.w), along(TC.h), 301); this.paints = new Paints(E, F.words); E.areset(); E.linearGiven(linear(E)); this.schemes = new Set(); }
  // a part's shapes there, fetched if they aren't
  ready(id, detail, colour) {
    const E = this.E, w = this.word.get(id) ?? -1; E.areset(); const q = E.modelWants(w, detail) >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q, 2); if (!n) return this.painted(w, detail, colour);
    const L = new Int32Array(E.memory.buffer, at, n * 3).slice(), P = Uint32Array.from({ length: n }, (_, k) => put(E, this.F.bytes(L[k * 3 + 1], L[k * 3 + 2]))); E.modelGiven(w, detail, put(E, L), put(E, P), n); return this.painted(w, detail, colour);
  }
  painted(w, detail, colour) { this.E.areset(); this.E.partPaints(w, detail, colour); this.paints.take(); return w; }
  // a paint scheme (liveries.js), as kern/build/looks.h has it: whose each layer and each finish is
  scheme(id) {
    const def = LIVERIES[id]; if (!def || this.schemes.has(id)) return; this.schemes.add(id); if (!this.word.has(id)) this.word.set(id, 1e6 + this.schemes.size); const w = this.word.get(id); const E = this.E, D = [], on = (L) => { if (!L || L === 'all') { D.push(-1); return; } const P = L.flatMap((k) => (typeof k === 'number' ? [0, k] : k === 'body' ? [3, 0] : CATS.includes(k) ? [2, CATS.indexOf(k)] : [1, this.word.get(k) ?? -1])); D.push(P.length / 2, ...P); };
    const layers = def.layers.slice(0, 24), rules = def.finish || []; for (const l of layers) on(l.on); for (const f of rules) { on(f.on); const q = FINISH[f.kind] || {}; D.push(...['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness', 'envMapIntensity'].map((k) => q[k] ?? NaN)); } E.areset(); E.schemeGiven(w, layers.length, rules.length, def.roundels === false ? 0 : 1, put(E, Float64Array.from(D)));
  }
  vehicle(livery = '') { if (livery) this.scheme(livery); return this.E.vehicleNew(this.word.get(livery) ?? -1) >>> 0; }
  part(V, id, detail, colour, { pos = [0, 0, 0], quat = [0, 0, 0, 1], scale = [1, 1, 1] } = {}, parent = -1, mirror = false) { const E = this.E, w = this.ready(id, detail, colour); E.areset(); const k = E.vehiclePart(V, w, detail, colour, put(E, Float64Array.of(...pos, ...quat, ...scale)), parent, mirror ? 1 : 0); if (k < 0) throw new Error(`no model of part ${id}`); return k; }
  // a design's parts, each where it goes, and all that joins them; quick: a slider is being dragged, full: its small pieces too
  build(parts, { livery = '', detail = 2, quick = false, full = true, steps = STEPS.length } = {}) { const V = this.vehicle(livery), E = this.E; for (const p of parts) if (!this.F.has(p.id)) this.E.vehicleGap(V); else this.part(V, p.id, detail, p.color, p, p.parent ?? -1, p.mirror); const step = (f) => { E.areset(); E[f](V, quick ? 1 : 0, full ? 1 : 0); this.paints.take(); }; for (const f of STEPS.slice(0, steps)) step(f); return V; }
  // who sits in it (kern/build/seats.h's rows, in its order), as buildCrew is asked for them; their seats slid to where they sit -> [{ part, seat, node, kind, ctl, role, root }]
  crew(V) {
    const E = this.E, W = this.F.words, out = [], n = E.sitters(V); for (let q = 0; q < n; q++) {
      const from = E.sitterAt(V, q) >>> 0, D = new Float64Array(E.memory.buffer, from); let at = 0; const x = () => D[at++], or = () => { const v = D[at++]; return v === v ? v : null; }, w = () => W[D[at++]] || null, v3 = () => { const v = new THREE.Vector3(D[at], D[at + 1], D[at + 2]); at += 3; return v.x === v.x ? v : null; }, many = (k, f) => Array.from({ length: k }, f), two = () => { const a = or(), b = or(); return a === null ? null : [a, b]; };
      const part = x(), k = x(), kind = w(), ctl = w(), rider = w(), role = w(), harness = x(), color = x(), node = x(), np = x(), pegs = np ? many(np, v3) : null, groundY = or() ?? undefined;
      const seat = x() ? { panTop: x(), backZ: x(), tilt: x(), backTop: x(), floor: or(), feet: w() } : null, helm = {}; for (const key of ['col', 'stickBase', 'collBase', 'thrBase', 'colBase']) { const v = v3(); if (v) helm[key] = v; } for (const key of ['tilt', 'stickLen', 'collLen', 'pedZ', 'pedY', 'thrLen', 'colLen', 'qr', 'toeBrakes']) { const v = or(); if (v !== null) helm[key] = v; } const grips = w(); if (grips) helm.grips = grips;
      const adjust = {}; for (const key of ['pedZ', 'seatZ', 'seatY']) { const v = two(); if (v) adjust[key] = v; } if (Object.keys(adjust).length) helm.adjust = adjust; const no = x(); if (no) { const m = x(), p = many(3, x), s = x(); seat.obstacles = { p, s, q: null, n: no - 1, nums: many(m, or) }; }
      let ride = null; if (x()) { const secs = () => many(x(), () => ({ z: x(), hw: x(), top: x(), bot: x(), n: x(), cx: x() })); ride = { saddle: secs(), around: many(x(), secs), knees: w(), lean: x(), grips: x() ? many(2, () => many(3, x)) : null }; const hz0 = or(), hip = or(), knee = or(), stance = w(); if (hz0 !== null) ride.hz0 = hz0; if (hip !== null) ride.legs = { hip, knee }; if (stance) ride.stance = stance; }
      const bars = ctl === 'bars', outfit = bars ? rider || 'mx' : role === 'crew' && kind === 'heli' ? 'medic' : kind; let colors = bars ? { suit: color, helmet2: color } : kind === 'driver' ? { helmet: color === 0x15161a ? 0xe8601c : 0xf2b705, helmet2: 0x15161a } : null; if (harness && !bars && OUTFITS[outfit].harness === undefined) colors = { ...colors, harness: true }; // (in the bike's colours; a seat with its own harness: whoever sits in it wears it)
      const root = buildCrew(outfit, ctl, { seed: part * 3 + k, colors, pegs, groundY, seat, helm: Object.keys(helm).length ? helm : null, ride }), v = root.userData.crewRig.rig.v; E.areset(); E.sitterSlid(V, q, v.seatZ || 0, v.seatY || 0); out.push({ part, seat: k, node, kind, ctl, role, root }); }
    return out;
  }
  // its needles, a frame on: S as liveDisplays.js signals() has them
  live(V, S, dt) { const E = this.E; E.areset(); E.liveStep(V, put(E, numbersOf(S)), dt); }
  // what it's drawn from (kern/build/drawn.h), made: err: how far its outside may move to save triangles; fittings: small ones as plain colours
  draw(V, { err = 0, fittings = true } = {}) { const E = this.E; E.areset(); E.vehicleDrawn(V, err, fittings ? 1 : 0); }
  // (what's in it, for tests: a copy of its records)
  see(V, what) { const E = this.E; E.areset(); const q = E.aalloc(8) >>> 0, p = E.vehicleSee(V, what, q) >>> 0, n = new Int32Array(E.memory.buffer, q, 1)[0], z = E.vehicleSizes(what); return { n, z, b: E.memory.buffer.slice(p, p + n * z) }; }
  end(V) { this.E.vehicleEnd(V); }
}
