// A vehicle from being made to being gone, the page's hold on it: all it is lies in the game's module (kern/vessel.h), which moves it, breaks it, mends it and says how it's to be drawn.
//   Vessel   one: made of what the works say of it (built.js), or with nothing to see (physics alone), or for a few of the page's own meshes (a stand); its tree asked after by a node's number
//   Loose    a piece of it drawn by itself (a flame, a lamp, a prop's disc): its numbers there, read and set as if they were here
import * as THREE from 'three';
import { block, field, nth, seen } from './flightK.js';
import { noWorld } from './worldK.js';
import { SOLO } from './solo.js';

const ROW = 40, MAT = 28, SEEN = 1, ACROSS = 256, ONE = 8, WHO = 17; // (a node there: ROW doubles, its matrix's three rows from MAT, whole numbers after the first 13; the renderer's rows to a line of the table; vessel.h One in whole numbers, Who in doubles)
export const SOLO_N = 21, VIEW = 17, ROOT = 17; // (kern/build/seen.h Seen: the page's numbers of the view, then where it is)
const spent = new FinalizationRegistry(({ E, p }) => E.vsEnd(p));
// a row a part of the design: where its numbers are in the flight's block (motion.h Flown), and each strip's deflection's place
function flown(ac, n) {
  const F = new Float64Array(n * 9), S = []; for (let k = 0; k < n; k++) F.set([0, -1, 0, -1, -1, -1, 0, 0, -1], k * 9);
  for (const p of ac.parts) { const w = p.gear?.wheels[0], a = p.surfaces.find((s) => s.role === 'aileron'); F.set([p.alive === false ? 0 : 1, p.engine ? p.engine._o : -1, p.engine?.angle || 0, w ? w._o : -1, w ? nth(ac, w) : -1, a ? field(a, 'surf', 'defl') : -1, S.length, p.surfaces.length, -1], p.i * 9); for (const s of p.surfaces) S.push(field(s, 'surf', 'defl')); }
  for (const m of ac.boat?.motors || []) F[m.part.i * 9 + 8] = m.e._o; return [F, S.length ? Float64Array.from(S) : new Float64Array(1)];
}
export class Loose {
  constructor(S, k, kind) { this.S = S; this.k = k; Object.assign(this, kind); }
  get o() { return this.k * SOLO_N; }
  get matrix() { return new THREE.Matrix4().fromArray(this.S.say, this.o); }
  get visible() { return this.S.say[this.o + 16] !== 0; }
  get clear() { return this.S.say[this.o + 20]; } set clear(v) { this.S.say[this.o + 20] = v; }
  get colour() { return [...this.S.say.subarray(this.o + 17, this.o + 20)]; } set colour(c) { this.S.say.set(c, this.o + 17); }
  get seen() { return this.S.ones[this.k * ONE + 4] !== 0; } set seen(v) { this.S.ones[this.k * ONE + 4] = v ? 1 : 0; } // (shown when it's next placed)
}
export class Vessel {
  // built: what's seen of it, made by the works, or null; ac: whose numbers it goes by (null: it stands still); parts: how many the design has
  constructor(built, ac, parts = 0) {
    const E = (this.E = noWorld().E), who = ac ? ac.parts.map((p) => p.i) : []; this.ac = ac; this.led = true; /* (where it is is the page's to say: until it's next flown) */ this.C = 0; this.map = null; let about = 0, glow = [], crew = [], n = 1; this.built = built;
    if (built) {
      const { shop: S, V } = built, W = S.E; if (W.memory !== E.memory) throw new Error('a vehicle made in a memory of its own'); W.areset(); let F = 0, T = 0; if (ac) { const [f, t] = flown(ac, parts); F = S.put(f); T = S.put(t); }
      const nodes = S.nodes(V); about = W.vehicleAbout(V, F, T, ac && !ac.counts ? 1 : 0) >>> 0; const [m, , nRow] = new Int32Array(E.memory.buffer, about, 3); n = nRow * 2; if (m) { this.map = new Int32Array(E.memory.buffer, new Uint32Array(E.memory.buffer, (m >>> 0) + 72, 1)[0], nodes).slice(); n = new Int32Array(E.memory.buffer, m >>> 0, 5)[4]; }
      if (ac?.counts) built.solos.forEach((q, i) => { const k = who.indexOf(q.part), p = ac.parts[k]; if (!p) return; const how = q.what === SOLO.BULB ? (p.light?.type === 'nav' ? +(p.light.color === 0xffffff) : -1) : p.engine ? 0 : -1; if (how >= 0 && q.what <= SOLO.BULB) glow.push(q.what, k, how, i); }); /* (what is lit by its state: craft.h Glow) */
      crew = built.crew.map((c) => c.node); this.across = Math.max(1, Math.min(ACROSS, built.rows.length * 2));
    } else this.across = 1;
    this.floats = this.across * 16 * Math.ceil(Math.max(1, n) / this.across); E.areset(); const I = (A) => { const p = E.aalloc(A.length * 4 + 8) >>> 0; new Int32Array(E.memory.buffer, p, A.length).set(A); return p; };
    this.p = E.vsNew(built?.V || 0, built?.shop.E.nth || 0, about, I(who), who.length, parts, I(glow), glow.length / 4, I(crew), crew.length, this.across, this.floats, (Math.random() * 4294967296) >>> 0) >>> 0; spent.register(this, { E, p: this.p }, this);
    this.at = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => E.vsAt(this.p, k) >>> 0); this.C = this.at[3]; this.nSolo = built?.solos.length || 0; if (built && !this.C) this.still(); this.len = (ac?.radius || 1) * 2; this.told();
  }
  look() { const b = this.E.memory.buffer; if (this.b !== b) { this.b = b; this.f = new Float64Array(b); this.i = new Int32Array(b); this.u = null; } return this; }
  // its loose pieces' numbers, what they are; how it's to be drawn (Seen)
  get say() { const f = this.look().f, at = this.at[1] >> 3; return f.subarray(at, at + this.rows * SOLO_N); }
  get ones() { const i = this.look().i, at = this.at[7] >> 2; return i.subarray(at, at + this.nSolo * ONE); }
  get see() { const f = this.look().f, at = this.at[0] >> 3; return f.subarray(at, at + VIEW + 17); }
  get rows() { return this.nSolo + (this.nHung || 0); }
  // one that stands still: its table, with its small pieces or without
  still(far = false) { const { E, built: B } = this, W = B.shop.E, to = E.vsStill(this.p, this.floats) >>> 0; W.areset(); const p = W.vehicleStill(B.V, this.across, this.floats, far ? 1 : 0) >>> 0; new Uint8Array(E.memory.buffer, to, this.floats * 4).set(new Uint8Array(E.memory.buffer, p, this.floats * 4)); this.at[5] = to; }
  // it can glow or not, how long it is, which of its lamps are lit (at: where in the module, n of them); the air about it is worked out from now on by whoever flies it (sonic.js)
  told(at = this.lit || 0, n = this.lamps || 0, glows = 1) { this.lit = at; this.lamps = n; this.E.vsWith(this.p, (this.built ? this.built.heat : this.ac) ? glows : 0, this.len, at, n); }
  // the air about it, as it's drawn (kern/sonic.h out: which way it goes, which way it points, its nose, how hot, the coldest it looks)
  get air() { const p = this.look().i[(this.at[0] >> 2) + 68]; return p ? this.f.subarray(p >>> 3, (p >>> 3) + 11) : null; }
  // where it is, as the page has it (m: a Matrix4)
  root(m) { this.see.set(m.elements, ROOT); }
  // ---- its tree's node i (tree.h's number): its place in the vehicle into m; false: out of sight, or it isn't kept
  place(i, m) {
    if (!this.C) { const { shop: S, V } = this.built, W = S.E; W.areset(); const n = W.aalloc(8) >>> 0, N = (W.vehicleSee(V, 0, n) >>> 0) + i * W.vehicleSizes(0) + 80; m.fromArray(new Float64Array(W.memory.buffer, N, 16)); return true; }
    const k = this.map[i]; if (!(k >= 0)) return false; const f = this.look().f, a = this.nodeAt(k) + MAT; m.set(f[a], f[a + 1], f[a + 2], f[a + 3], f[a + 4], f[a + 5], f[a + 6], f[a + 7], f[a + 8], f[a + 9], f[a + 10], f[a + 11], 0, 0, 0, 1); return this.i[(a - MAT + 13) * 2 + 3] !== 0;
  }
  nodeAt(k) { return ((this.nodes ||= this.E.craftAt(this.C, 0, 0) >>> 0) >> 3) + k * ROW; }
  // node i shown or not
  show(i, seen) { const k = this.map?.[i]; if (!(k >= 0)) return; const I = this.look().i, at = this.nodeAt(k) * 2 + 28; I[at] = seen ? I[at] | SEEN : I[at] & ~SEEN; }
  // node i put at m (a Matrix4), on what it's on
  put(i, m) { const k = this.map?.[i]; if (!(k >= 0)) return; const { E } = this; E.areset(); const p = E.aalloc(128) >>> 0; new Float64Array(E.memory.buffer, p, 16).set(m.elements); E.craftPut(this.C, k, p, 0); }
  // ---- what has become of it (part: the design's)
  off(part) { return (this.E.vsPart(this.p, part) & 1) !== 0; }
  hurt(part) { return (this.E.vsPart(this.p, part) & 2) !== 0; }
  get nOff() { return this.E.vsMany(this.p, 0); } get dented() { return this.E.vsMany(this.p, 2) !== 0; }
  // moved on as a flight's, or by a stand-in's numbers, its flames and lamps left as they are
  turn(dt) {
    const { E, ac, p } = this; if (!this.C) return; if (ac.counts) { seen(ac, noWorld(), (d, n) => E.vsTurn(p, d, n, 0, dt)); return; }
    block(ac, (_, d, n) => { E.areset(); const g = E.aalloc(48) >>> 0; new Float64Array(E.memory.buffer, g, 6).set([dt, ac.gearT, ac.flaps, 0, 0, ac.crewSteer || 0]); E.vsTurn(p, d, n, g, dt); });
  }
  // a mesh of the page's own hung on it: on node (-1: at m), in flame k of its loose pieces, part `of` of those it flies with (-1: the page's to show) -> which it is
  hang(node, m, c, flame = -1, of = 0) { const { E } = this; E.areset(); const q = E.aalloc(160) >>> 0; new Float64Array(E.memory.buffer, q, 20).set([...(m || new THREE.Matrix4()).elements, ...c]); const k = E.vsHang(this.p, node >= 0 ? this.map?.[node] ?? -1 : -1, q, q + 128, flame, of); this.nHung = k + 1; this.at[1] = E.vsAt(this.p, 1) >>> 0; return k; }
  unhang(k) { this.E.vsUnhang(this.p, k); this.nHung--; }
  end() { if (!this.p) return; spent.unregister(this); this.E.vsEnd(this.p); this.p = this.C = 0; }
}
