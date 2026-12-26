// A vehicle built in compiled code (kern/build/): the page's side of it. The stored parts are opened once into the works (their table, then each shape's numbers
// when a part with it is first wanted); a vehicle is a number, asked by that number.
import * as THREE from 'three';
import { works, put } from './worksK.js';
import { REST } from './liveDisplays.js';
import { PARTS } from './parts.js';
import { Crew, folk } from './crew.js';
import { CATS, ENGINES, Paints } from './paints.js';
import { fighterGlassLine } from './partDetail.js';
import { TC } from './supersonicParts.js';
import { FINISH, LIVERIES } from './liveries.js';
import { linear } from './vehicleK.js';
import { DIRS, K as RAYS, cabinE } from './cabinK.js';
import { Glass } from './liveGlass.js';
import { finish } from './lentK.js';
import { texLight } from './cabinLight.js';

const SIGNALS = Object.keys(REST);

// what each part is, as kern/build/defs.h Def has it (NaN: not said)
const DEF = (id, d, word) => { const n = (v) => (v === undefined || v === null ? NaN : +v), y = (v) => (v ? 1 : 0), w = d.wing, g = d.gear; return [word.get(id) ?? -1, CATS.indexOf(d.cat), y(d.attach === 'fin'), n(d.frontal), n(d.ramp?.z0), n(d.ramp?.z1), n(d.ramp?.door), ...(d.eye || [NaN, NaN, NaN]), y(d.allMoving), y(d.mudFlaps), y(d.axles === 'solid' || d.axle === 'solid'), y(d.smoke), d.light === 'nav' ? 1 : d.light ? 2 : 0, d.engine ? ENGINES.indexOf(d.engine.type) : 0, y(d.boatHull),
  y(w), n(w?.span), n(w?.root), n(w?.tip), n(w?.sweep), n(w?.dihedral), n(w?.thick), n(w?.camber), n(w?.hinge), n(w?.ar), y(w?.planform === 'ellipse'), y(w?.flaps), y(w?.slats), w?.strips?.length || 0, y(g), n(g?.len), n(g?.r), y(g?.retract), g?.wheels || 0, y(g?.float), y(g?.skid), y(g?.steer), n(g?.flen), n(g?.clen), n(g?.cr), y(g?.drive)]; };

// what the works are told once, before the first vehicle (the app's: tools/native/app/vehicles.mjs has it in a file)
export function facts(words) {
  const word = new Map(words.map((w, i) => [w, i])), defs = Float64Array.from(Object.entries(PARTS).flatMap(([id, d]) => { if (d.cat && !CATS.includes(d.cat)) throw new Error(`no kind ${d.cat}`); return DEF(id, d, word); }));
  const along = (f) => Float64Array.from({ length: 602 }, (_, i) => { const z = TC.z0 + (TC.z1 - TC.z0) * ((i >> 1) / 300); return i & 1 ? f(z) : z; });
  return { rest: Float64Array.from(Object.values(REST)), pitch: SIGNALS.indexOf('pitch'), roll: SIGNALS.indexOf('roll'), letters: new TextEncoder().encode(words.map((w) => w + '\0').join('')), defs, n: Object.keys(PARTS).length, line: Float64Array.from(fighterGlassLine().flat()), wide: along(TC.w), high: along(TC.h) };
}
// a paint scheme (liveries.js), as kern/build/looks.h has it: whose each layer and each finish is
export function schemeRows(def, word) {
  const D = [], on = (L) => { if (!L || L === 'all') { D.push(-1); return; } const P = L.flatMap((k) => (typeof k === 'number' ? [0, k] : k === 'body' ? [3, 0] : CATS.includes(k) ? [2, CATS.indexOf(k)] : [1, word.get(k) ?? -1])); D.push(P.length / 2, ...P); };
  const layers = def.layers.slice(0, 24), rules = def.finish || []; for (const l of layers) on(l.on); for (const f of rules) { on(f.on); const q = FINISH[f.kind] || {}; D.push(...['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness', 'envMapIntensity'].map((k) => q[k] ?? NaN)); } return { layers: layers.length, finishes: rules.length, roundels: def.roundels === false ? 0 : 1, rows: Float64Array.from(D) };
}

// F: { table: its bytes, words: every name in it, bytes(at, n): that many of the file's own (partModels.js), cones: which of its shapes are cones, how wide and long each }
const SHOPS = new WeakMap();
// what makes a vehicle of its parts, in order
export const STEPS = ['vehicleJoin', 'vehicleFit', 'vehicleClear', 'vehicleSeats', 'vehicleLooks'];
export class Shop {
  // the works' own (one a memory: its parts, paints and pictures are kept there)
  static of(F) { const E = works(); let S = SHOPS.get(E); if (!S) SHOPS.set(E, (S = new Shop(F()))); return S; }
  constructor(F) { const E = (this.E = works()); this.F = F; this.word = new Map(F.words.map((w, i) => [w, i])); const p = E.halloc(F.table.length) >>> 0, Q = facts(F.words); new Uint8Array(E.memory.buffer, p, F.table.length).set(F.table); if (!E.modelOpen(p)) throw new Error('not a table of parts'); E.areset(); E.liveRest(put(E, Q.rest), Q.rest.length, Q.pitch, Q.roll);
    { const at = E.halloc(Q.letters.length) >>> 0; new Uint8Array(E.memory.buffer, at, Q.letters.length).set(Q.letters); E.shopWords(at, F.words.length); }
    const z = E.defsGiven(put(E, Q.defs), Q.n); if (z !== Q.defs.length / Q.n * 8) throw new Error(`a part's definition is ${z} bytes, not ${Q.defs.length / Q.n * 8}`);
    E.linesGiven(put(E, Q.line), Q.line.length / 2); E.tandemGiven(put(E, Q.wide), put(E, Q.high), 301); E.conesGiven(put(E, F.cones), F.cones.length / 3); this.paints = new Paints(E, F.words); E.areset(); E.linearGiven(linear(E)); this.schemes = new Set(); }
  // a part's shapes there, fetched if they aren't
  ready(id, detail, colour) {
    const E = this.E, w = this.word.get(id) ?? -1; E.areset(); const q = E.modelWants(w, detail) >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q, 2); if (!n) return this.painted(w, detail, colour);
    const L = new Int32Array(E.memory.buffer, at, n * 3).slice(), P = Uint32Array.from({ length: n }, (_, k) => put(E, this.F.bytes(L[k * 3 + 1], L[k * 3 + 2]))); if (!E.modelGiven(w, detail, put(E, L), put(E, P), n)) throw new Error(`the model of part ${id} is broken`); return this.painted(w, detail, colour);
  }
  painted(w, detail, colour) { this.E.areset(); this.E.partPaints(w, detail, colour); this.paints.made(); return w; }
  scheme(id) {
    const def = LIVERIES[id]; if (!def || this.schemes.has(id)) return; this.schemes.add(id); if (!this.word.has(id)) this.word.set(id, 1e6 + this.schemes.size); const E = this.E, Q = schemeRows(def, this.word); E.areset(); E.schemeGiven(this.word.get(id), Q.layers, Q.finishes, Q.roundels, put(E, Q.rows));
  }
  put(A) { return put(this.E, A); }
  parts(V) { return this.E.vehicleCount(V, 0); }
  nodes(V) { return this.E.vehicleCount(V, 1); }
  vehicle(livery = '') { if (livery) this.scheme(livery); return this.E.vehicleNew(this.word.get(livery) ?? -1) >>> 0; }
  part(V, id, detail, colour, { pos = [0, 0, 0], quat = [0, 0, 0, 1], scale = [1, 1, 1] } = {}, parent = -1, mirror = false) { const E = this.E, w = this.ready(id, detail, colour); E.areset(); const k = E.vehiclePart(V, w, detail, colour, put(E, Float64Array.of(...pos, ...quat, ...scale)), parent, mirror ? 1 : 0); if (k < 0) throw new Error(`no model of part ${id}`); return k; }
  // a design's parts, each where it goes, and all that joins them; quick: a slider is being dragged, full: its small pieces too
  build(parts, { livery = '', detail = 2, quick = false, full = true, steps = STEPS.length } = {}) { const V = this.vehicle(livery), E = this.E; for (const p of parts) if (!this.F.has(p.id)) this.E.vehicleGap(V); else this.part(V, p.id, detail, p.color, p, p.parent ?? -1, p.mirror); const step = (f) => { E.areset(); E[f](V, quick ? 1 : 0, full ? 1 : 0); this.paints.made(); }; for (const f of STEPS.slice(0, steps)) step(f); return V; }
  // who sits in it, dressed for it and at its controls (crew.js), a row of kern/build/seats.h each, in their order; their seats slid to where they sit -> [{ part, seat, node, kind, ctl, role, who, grips }]
  crew(V) {
    const E = this.E, W = this.F.words, out = [], n = E.sitters(V); for (let q = 0; q < n; q++) {
      const m = E.sitterLen(V, q), at = E.sitterAt(V, q) >>> 0, D = new Float64Array(E.memory.buffer, at, 9).slice(), who = Crew.seated(E, at, m, W); E.areset(); E.sitterSlid(V, q, ...who.slid); E.areset(); const gp = E.sitterGrips(V, q) >>> 0, g = new Float64Array(E.memory.buffer, gp, 9);
      out.push({ part: D[0], seat: D[1], node: D[8], kind: W[D[2]], ctl: who.ctl, role: W[D[5]], who, grips: Array.from({ length: g[0] }, (_, i) => ({ node: g[1 + i * 4], p: new THREE.Vector3(g[2 + i * 4], g[3 + i * 4], g[4 + i * 4]) })) }); }
    return out;
  }
  // its cabins lit (kern/build/cabinlit.h), its people (crew(V)'s) in them, theirs put on them: the cabin's own module next to the works for the moment it takes, reading what lies there
  light(V, crew = []) {
    const E = this.E, N = crew.length ? this.see(V, 0) : null, F = N && new Float64Array(N.b), at3 = []; E.areset(); if (crew.length) folk().areset();
    const W = crew.map((c) => { const M = F.slice((c.node * N.z) / 8 + 10, (c.node * N.z) / 8 + 26), L = c.who.lent(E, M), b = at3.length / 3; at3.push(...L.bones); return { M, L, part: c.part, B: put(E, Int32Array.from({ length: L.nb }, (_, i) => b + i)) }; });
    const z = E.cabinSizes(3), w = E.aalloc(W.length * z + 8) >>> 0, pb = put(E, Float64Array.from(at3)), pd = put(E, DIRS); W.forEach(({ M, L, part, B }, i) => { new Float64Array(E.memory.buffer, w + i * z, 16).set(M); new Int32Array(E.memory.buffer, w + i * z + 128, 10).set([...L.at, B, L.n, L.ni, L.nb, part]); });
    const J = E.vehicleCabin(V, w, W.length, pb, at3.length / 3, pd, RAYS) >>> 0, M = new Uint32Array(E.memory.buffer, J + 8, 1)[0], no = new Int32Array(E.memory.buffer, J + 28, 1)[0]; if (!no) return; const C = cabinE(E); if (!C) return;
    const tell = (k) => { const x = this.paints.pics[k], t = texLight(x); (this.dim ||= new Set())[x && !x.image ? 'add' : 'delete'](k); E.pictureLight(k, t ? put(E, t.L) : 0, t?.w || 0, t?.h || 0, t?.wrapS || 0, (t?.wrapT || 0) + (t?.flip ? 4 : 0), put(E, Float64Array.from(t?.m || [1, 0, 0, 1, 0, 0]))); }; /* (dim: pictures still on their way when asked about: told again once they are in) */
    for (const k of [...(this.dim || [])]) if (this.paints.pics[k]?.image) tell(k); C.plan(J); for (;;) { const q = E.vehicleGlow(V, J) >>> 0, n = new Int32Array(E.memory.buffer, q, 1)[0], L = new Int32Array(E.memory.buffer, q + 4, n).slice(); if (!n) break; for (const k of L) tell(k);}
    C.bake(J); E.vehicleLit(V, J); const zm = E.cabinSizes(0), first = E.cabinSizes(4), at = E.cabinSizes(1);
    crew.forEach((c, i) => { const [l, s] = new Uint32Array(E.memory.buffer, M + (first + i) * zm + at, 2); if (l) c.who.lit(E, l, s); }); finish(C);
  }
  // its glass screens, one a panel that has any (liveGlass.js)
  glass(V) { return Array.from({ length: this.E.livePanels(V) }, (_, k) => Glass.of(this.E, V, k, this.F.words, this.paints)).filter(Boolean); }
  // its needles, a frame on: S: what they follow, numbers in REST's order (liveDisplays.js)
  live(V, S, dt) { const E = this.E; E.areset(); E.liveStep(V, S > 0 ? S : put(E, S), dt); }
  // what it's drawn from (kern/build/drawn.h), made: err: how far its outside may move to save triangles; fittings: small ones as plain colours
  // lump: one that's scenery, all of it in one place (2: what spins on a prop apart)
  draw(V, { err = 0, fittings = true, lump = 0 } = {}) { const E = this.E; E.areset(); E.vehicleDrawn(V, err, fittings ? 1 : 0, lump); }
  // (what's in it, for tests: a copy of its records)
  see(V, what) { const E = this.E; E.areset(); const q = E.aalloc(8) >>> 0, p = E.vehicleSee(V, what, q) >>> 0, n = new Int32Array(E.memory.buffer, q, 1)[0], z = E.vehicleSizes(what); return { n, z, b: E.memory.buffer.slice(p, p + n * z) }; }
  // it as something solid, in its own space (kern/build/solid.h): the box round it or round one part; its triangles, or those within R of c: { n, p: 9 numbers each, how: S_GLASS..., node }; what a ray meets first
  box(V, part = -1) { const E = this.E; E.areset(); const p = E.vehicleBox(V, part) >>> 0, b = new Float64Array(E.memory.buffer, p, 6); return new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); }
  soup(V, c = null, R = -1) { const E = this.E; E.areset(); const q = E.vehicleSoup(V, put(E, Float64Array.of(...(c || [0, 0, 0]))), R) >>> 0, [n, p, how, node] = new Uint32Array(E.memory.buffer, q, 4), b = E.memory.buffer; return { n, p: new Float32Array(b, p, n * 9), how: new Uint8Array(b, how, n), node: new Int32Array(b, node, n) }; }
  // where its running lights go (kern/build/lamps.h): kind: 0 a plane, 1 a helicopter, 2 a car, 3 a bike, -1 by its parts
  lamps(V, kind) { const E = this.E; E.areset(); const p = E.vehicleLamps(V, kind) >>> 0, n = new Float64Array(E.memory.buffer, p, 1)[0]; return new Float64Array(E.memory.buffer, p, 8 + n * 14).slice(); }
  // from above, without the parts broken off (gone(k)): { data: n x n rgba, its alpha the blurred outline, cx, cz, hx, hz }, or null
  outline(V, gone, n) { const E = this.E; E.areset(); const b = E.aalloc(32) >>> 0, p = E.vehicleOutline(V, put(E, Int32Array.from({ length: this.parts(V) + 1 }, (_, k) => (gone(k) ? 1 : 0))), n, b) >>> 0; if (!p) return null; const [cx, cz, hx, hz] = new Float64Array(E.memory.buffer, b, 4); return { data: new Uint8Array(E.memory.buffer, p, n * n * 4).slice(), cx, cz, hx, hz }; }
  ray(V, o, d) { const E = this.E; E.areset(); const q = E.vehicleRay(V, put(E, Float64Array.of(...o)), put(E, Float64Array.of(...d))) >>> 0, f = new Float64Array(E.memory.buffer, q, 8), [node, part] = new Int32Array(E.memory.buffer, q + 8, 2); return node < 0 ? null : { t: f[0], node, part, point: new THREE.Vector3(f[2], f[3], f[4]), normal: new THREE.Vector3(f[5], f[6], f[7]) }; }
  // what a knocked part is drawn from (a list as see() has it: lots, runs), made again: for tests (the knocks, and a flight's lists: kern/vessel.h)
  hurt(V, part, fittings = true) { const E = this.E; E.areset(); const q = E.vehicleHurt(V, part, fittings ? 1 : 0) >>> 0, zg = E.vehicleSizes(3), zr = E.vehicleSizes(5), b = E.memory.buffer, [G, R, n, runs] = new Uint32Array(b, q, 4), of = (p, k, z) => ({ n: k, z, b: b.slice(p, p + k * z) }); return { G: of(G, n, zg), R: of(R, runs, zr) }; }
  // a seat's view (kern/build/views.h). q: { eye, fwd, up, s, clear, box (its cockpit's, or null), all, extra: [{ p, how }], gone: parts not there from it } -> { eye, clear, los, shut, buried, linings: what opened() takes }
  view(V, q) {
    const E = this.E, b6 = (b) => (b ? [...b.min.toArray(), ...b.max.toArray()] : [0, 0, 0, 0, 0, 0]), nX = q.extra.reduce((s, x) => s + x.how.length, 0), P = new Float32Array(nX * 9), H = new Uint8Array(nX); let at = 0; for (const x of q.extra) { if (x.p.length !== x.how.length * 9) throw new Error('view: triangles and what they are, out of step'); P.set(x.p, at * 9); H.set(x.how, at); at += x.how.length; } E.areset();
    const r = E.vehicleView(V, put(E, Float64Array.of(...q.eye.toArray(), ...q.fwd.toArray(), ...q.up.toArray(), q.s, q.clear, ...b6(q.box), ...b6(q.all))), put(E, Int32Array.of(0, q.box ? 1 : 0, H.length, q.gone.length)), put(E, P), put(E, H), put(E, Int32Array.from(q.gone))) >>> 0;
    const b = E.memory.buffer, d = new Float64Array(b, r, 4), [los, shut, buried, n, lin, ins, nIn] = new Int32Array(b, r + 32, 7), I = (p, k) => new Int32Array(b, p >>> 0, k).slice(), N = I(nIn, n); return { eye: new THREE.Vector3(d[0], d[1], d[2]), clear: d[3], los, shut: !!shut, buried: !!buried, linings: { n, lin: I(lin, n), nIn: N, ins: I(ins, N.reduce((s, k) => s + k, 0)) } };
  }
  opened(V, L, on) { const E = this.E; E.areset(); E.vehicleOpened(V, put(E, L.lin), put(E, L.nIn), put(E, L.ins), L.n, on ? 1 : 0); }
  end(V) { this.E.vehicleEnd(V); }
}
