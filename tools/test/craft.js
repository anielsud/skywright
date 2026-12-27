// For gearcheck.js and meshcheck.js (objects.js): a built vehicle's wheels and legs moved by the works' own numbers, one node at a time (the game's own frame is kern/vessel.h).
// A vehicle built in compiled code (shop.js), moving: what the works say moves on it (kern/build/motion.h) given to the flight's module (kern/craft.h), then a call
// a frame that drives, places and shows it all from the vehicle's own block of numbers, straight into the renderer's table of places. The page asks after a node of
// its tree by that node's number (who sits there, a lamp, a flame).
import * as THREE from 'three';
import { block, field } from '../../src/flightK.js';
import { SOLO } from '../../src/solo.js';

const ROW = 40, MAT = 28, ON = 2, SEEN = 1; // (a node there: ROW doubles, its matrix's three rows from MAT, whole numbers after the first 13)
const spent = new FinalizationRegistry(({ E, C, m }) => { E.craftEnd(C); E.hfree(m); });
// a row a part of the design: where its numbers are in the flight's block (motion.h Flown), and each strip's deflection's place
function flown(ac, n) {
  const F = new Float64Array(n * 9), S = [], all = ac.parts.flatMap((p) => p.gear?.wheels || []); for (let k = 0; k < n; k++) F.set([0, -1, 0, -1, -1, -1, 0, 0, -1], k * 9);
  for (const p of ac.parts) { const w = p.gear?.wheels[0], a = p.surfaces.find((s) => s.role === 'aileron'); F.set([p.alive === false ? 0 : 1, p.engine ? p.engine._o : -1, p.engine?.angle || 0, w ? w._o : -1, w ? all.indexOf(w) : -1, a ? field(a, 'surf', 'defl') : -1, S.length, p.surfaces.length, -1], p.i * 9); for (const s of p.surfaces) S.push(field(s, 'surf', 'defl')); }
  for (const m of ac.boat?.motors || []) F[m.part.i * 9 + 8] = m.e._o; return [F, S.length ? Float64Array.from(S) : new Float64Array(1)];
}
export class Craft {
  // shop, V: the vehicle, drawn (Shop.draw); ac: whose numbers it flies by; atOnce: its controls go straight to where they're put (a stand-in's)
  constructor(shop, V, ac, { atOnce = !ac.counts, across = 16 } = {}) {
    this.shop = shop; this.V = V; this.ac = ac; const W = shop.E, [F, S] = flown(ac, shop.parts(V)), nn = shop.nodes(V); W.areset(); const pf = shop.put(F), ps = shop.put(S), q = W.vehicleMotion(V, pf, ps, atOnce ? 1 : 0) >>> 0, b = W.memory.buffer, [nN, nD, nP, nL, nR, nK, nDiscs] = new Int32Array(b, q, 8), [d, n, K, D, PK, P, LK, L, R, kids, map, discs] = new Uint32Array(b, q + 32, 12);
    this.nN = nN; this.nR = nR; this.map = new Int32Array(b, map, nn).slice(); this.across = across; this.discs = Array.from({ length: nDiscs }, (_, i) => [...new Int32Array(b, discs + i * 8, 2)]);
    block(ac, (E) => {
      this.E = E; const lent = [], to = (p, bytes) => { if (E.memory.buffer === W.memory.buffer) return p; const o = E.halloc(bytes + 8) >>> 0; new Uint8Array(E.memory.buffer, o, bytes).set(new Uint8Array(W.memory.buffer, p, bytes)); lent.push(o); return o; }; // (one memory: read where it lies)
      const C = (this.C = E.craftNew(nN, nD, nP, nL, nR) >>> 0); E.craftNodes(C, to(d, nN * 104), to(n, nN * 16)); E.craftDrives(C, to(K, nD * 192), to(D, nD * 48)); E.craftPins(C, to(PK, nP * 32), to(P, nP * 16)); E.craftLinks(C, to(LK, nL * 24), to(L, nL * 16));
      this.floats = across * 16 * Math.ceil(Math.max(1, nR) / across); this.T = E.craftRows(C, to(R, nR * 16), across, across * 4, this.floats) >>> 0; this.m = E.halloc(192 + nK * 4) >>> 0; this.m2 = this.m + 48; this.kids = this.m + 176; if (nK) { const k = to(kids, nK * 4); new Uint8Array(E.memory.buffer, this.kids, nK * 4).set(new Uint8Array(E.memory.buffer, k, nK * 4).slice()); } for (const o of lent) E.hfree(o);
      this.N = E.craftAt(C, 0, 0) >>> 0; this.k = this.discs.map(([i]) => E.craftAt(C, 3, i) >>> 0); spent.register(this, { E, C, m: this.m }, this);
    }); this.changed = 1;
  }
  // its memory, as it is now (the module's can grow at any call)
  get f() { const b = this.E.memory.buffer; if (this.buf !== b) { this.buf = b; this.D = new Float64Array(b); this.I = new Int32Array(b); } return this.D; }
  // what is lit by the vehicle's state (kern/craft.h Glow), said once: its flames, their hot cores, its wingtip lamps. solos: Built's, each given what it is at each step
  glows(solos) {
    const G = [], of = []; for (const q of solos) { const k = this.ac.parts.findIndex((p) => p.i === q.part), p = this.ac.parts[k]; if (!p) continue; const how = q.what === SOLO.BULB ? (p.light?.type === 'nav' ? +(p.light.color === 0xffffff) : -1) : p.engine ? 0 : -1; if (how < 0 || q.what > SOLO.BULB) continue; G.push(q.what, k, how, 0); of.push(q); }
    const E = this.E, m = E.halloc(G.length * 4 + 8) >>> 0; new Int32Array(E.memory.buffer, m, G.length).set(G); this.G = E.craftGlows(this.C, m, of.length) >>> 0; E.hfree(m); this.lit = of;
  }
  // a frame on. glow: its flames and lamps as its state has them (a flight's; not where the page sets them)
  step(dt, glow = false) {
    const ac = this.ac; block(ac, (E, p, c) => { const f = this.f, g = this.m >> 3; f[g] = dt; f[g + 1] = ac.gearT; f[g + 2] = ac.flaps; f[g + 3] = ac.mach || 0; f[g + 4] = ac.onGround && (ac.ctl.throttle || 0) < 0.1 && (ac.v?.length?.() || 0) > 6 ? 1 : 0; f[g + 5] = ac.crewSteer || 0; this.changed += E.craftStep(this.C, p, c, this.m, this.kids); });
    if (!glow || !this.lit?.length) return;
    const f = this.f, o = this.G >> 3; this.lit.forEach((q, i) => { const a = o + i * 4; if (!f[a]) return; q.seen = f[a + 3] !== 0; if (q.what !== SOLO.BULB) q.clear = f[a + 1]; if (q.what === SOLO.FLAME) (q.scale ||= new THREE.Vector3()).set(1, f[a + 2], 1); });
  }
  // how clear prop i's disc is, and whose it is
  disc(i) { return [this.discs[i][1], this.f[(this.k[i] >> 3) + 1]]; }
  // the renderer's table, a row a row of the vehicle's (`across` to a line), as it is now
  table() { this.changed = 0; return new Float32Array(this.E.memory.buffer, this.T, this.floats); }
  // node i of the tree: its place in the vehicle into m (a Matrix4); false: out of sight, or it isn't kept
  at(i, m) { const k = this.map[i]; if (!(k >= 0)) return false; const f = this.f, a = (this.N >> 3) + k * ROW + MAT; m.set(f[a], f[a + 1], f[a + 2], f[a + 3], f[a + 4], f[a + 5], f[a + 6], f[a + 7], f[a + 8], f[a + 9], f[a + 10], f[a + 11], 0, 0, 0, 1); return this.I[(a - MAT + 13) * 2 + 3] !== 0; }
  // node i of the tree there or not (a part broken off, or back), shown or not
  set(i, { on, seen } = {}) { const k = this.map[i]; if (!(k >= 0)) return; void this.f; const at = ((this.N >> 3) + k * ROW + 13) * 2 + 2; if (on !== undefined) this.E.craftOn(this.C, k, on ? 1 : 0); if (seen !== undefined) this.I[at] = seen ? this.I[at] | SEEN : this.I[at] & ~SEEN; }
  // node i put at m (a Matrix4), on what it's on; away: broken off, at m in the vehicle's own space; m null: back where it was
  put(i, m, away = false) { const k = this.map[i]; if (!(k >= 0)) return; const E = this.E; void this.f; if (m) this.D.set(m.elements, this.m2 >> 3); E.craftPut(this.C, k, m ? this.m2 : 0, away ? 1 : 0); }
  // row r of the table drawn or not
  row(r, on) { this.E.craftRow(this.C, r, on ? 1 : 0); }
  // all of it placed again as it is now, nothing moved on
  again() { this.changed += this.E.craftAgain(this.C); }
  // its small pieces drawn too, or not (from afar)
  near(on) { this.E.craftNear(this.C, on ? 1 : 0); }
  settle() {}
  end() { spent.unregister(this); this.E.craftEnd(this.C); this.E.hfree(this.m); this.C = 0; }
}
