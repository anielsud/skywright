// What stands about in a World as the page found it before kern/hits.h (world.js treeHit, wallBoxes, tunnelWalls, flatten; flora.js hit, trunks; realLandmarks.js hit;
// solidsK.js hit, walls; helipad.js, marina.js hit; destruction.js passes, impact), word for word but for where the numbers come from: the reference for hitsk.js and
// for the other references (play.js, walker.js...). The trees and boxes are read where they are kept now, and gone through here.
import { padOf, deckOf, quayOf, site } from '../built.js';
import { helipadModels, marinaModel } from '../../models/placeModels.mjs';
import { inParts } from '../../../src/setback.js';
import { CELL, STRIDE } from '../../../src/woodsK.js';
import { noWorld } from '../../../src/worldK.js';

// the tunnels' walls, from where the build left them: [x, z, ux, uz, half length, half width, y0, y1] each
export const wallsOf = (w) => (w.tubes ? Array.from({ length: w.tubes.n }, (_, k) => [...new Float64Array(noWorld().E.memory.buffer, w.tubes.p + k * 64, 8)]) : []);

const LM_CELL = 200, all = new WeakMap(), PIECE = { solid: true, piece: true }, MARK = 1 << 28, TUBE = 1 << 29;
// what is solid on a helipad (in its roof's frame) and at the marina (in the shore's), as the stored models say
export const deckSolids = (q) => helipadModels().pads[q.name].solids.map((s) => ({ ...s, y0: s.y0 + q.roofY, y1: s.y1 + q.roofY }));
export const quaySolids = (W) => { const T = marinaModel(W.loc.marina.river ? 'landing' : 'harbour'), M = W.marina, base = site(W.building.E, M.p).nums[0], up = (s, y) => ({ ...s, y0: s.y0 + y, y1: s.y1 + y }); return [...T.solids.map((s) => up(s, M.wl)), up(T.house.solid, base)]; };
export class OldHits {
  static of(w) { let H = all.get(w); if (!H) all.set(w, (H = new OldHits(w))); return H; }
  constructor(w) { this.w = w; this.trees = new Map(); this.flat = new Map(); this.vehicles = 0; this.tubes = new Map(); this.trunkFlat = 0; }
  reset() { for (const [t, h] of this.flat) t[3] = h; this.flat.clear(); this.trees.clear(); this.again(); }
  flatten(t) { if (!this.flat.has(t)) this.flat.set(t, t[3]); t[3] = 0; }
  get grid() { const T = this.w.towns; return (T?.city || T)?.grid; }
  // ---- trees
  looks() { return (this.L ||= this.w.flora.vars.map((V) => ({ R: (V.model || V).R, H: (V.model || V).H, hit: V.hit }))); }
  // the cells as they are now (again: they have been made or let go of since)
  again() { this.cells = null; }
  cell(i, j) { if (!this.cells) this.cells = new Map([...this.w.flora.grove.cells()].map((c) => [c.key, { d: c.data, n: c.dense ? c.n : c.nBase }])); const c = this.cells.get(i + ',' + j); return c?.d ? c : null; }
  floraHit(p) {
    const i = Math.floor(p.x / CELL), j = Math.floor(p.z / CELL), c = this.w.flora ? this.cell(i, j) : null, L = c && this.looks(); if (!c) return null;
    for (let k = 0; k < c.n; k++) {
      const o = k * STRIDE, d = c.d, l = L[d[o + 4]]; if (!l.hit) continue; const a = p.x - d[o], b = p.z - d[o + 2], s = d[o + 3], r = Math.max(1.2, Math.fround(l.R) * s * 0.5), h = Math.fround(l.H) * s; if (a * a + b * b > r * r || !(p.y > d[o + 1] && p.y < d[o + 1] + h)) continue;
      const key = `${i},${j}:${k}`, t = this.trees.get(key); if (!t) { const q = [d[o], d[o + 1], d[o + 2], h, r]; q.key = key; this.trees.set(key, q); return q; } if (p.y < t[1] + t[3]) return t;
    } return null;
  }
  trunks(x, z, r) {
    const out = [], L = this.looks(); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const c = this.cell(i, j); if (c) for (let k = 0; k < c.n; k++) {
      const o = k * STRIDE, d = c.d, l = L[d[o + 4]]; if (!l.hit) continue; const a = d[o] - x, b = d[o + 2] - z, s = d[o + 3], t = Math.min(0.5, Math.max(0.12, Math.fround(l.R) * s * 0.07)), h = Math.fround(l.H) * s; if (a * a + b * b > (r + t) * (r + t) || h < 1) continue;
      const f = this.trees.get(`${i},${j}:${k}`); if (!f || f[3] >= 1) out.push([d[o], d[o + 1], d[o + 2], t, f ? f[3] : h]); } } return out;
  }
  // ---- buildings
  square(i, j) { const G = this.grid, n = G?.p ? G.E.soHere(G.p, i, j) : 0; if (!n) return []; const at = new Float64Array(G.E.memory.buffer, G.E.answer() >>> 0, 1)[0]; return Array.from(new Int32Array(G.E.memory.buffer, at, n), (k) => G.entry(k)); }
  near(x, z, r) { const out = new Set(); for (let i = Math.floor((x - r) / 50); i <= Math.floor((x + r) / 50); i++) for (let j = Math.floor((z - r) / 50); j <= Math.floor((z + r) / 50); j++) for (const e of this.square(i, j)) out.add(e); return [...out]; }
  box(e) { return e.ob || { x: e[0], z: e[2], ux: e[5], uz: e[6], hl: e[7], hw: e[8] }; }
  gridHit(p) {
    const G = this.grid; if (!G) return null; G.need?.(p.x, p.z, 0); const deep = G.need ? 2 : 0;
    for (const t of this.square(Math.floor(p.x / 50), Math.floor(p.z / 50))) { if (p.y > t[1] + t[3] || p.y < t[1] - deep) continue; const b = this.box(t), dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx * b.ux + dz * b.uz) < b.hl && Math.abs(-dx * b.uz + dz * b.ux) < b.hw && (!t.parts || inParts(t.parts, p.x, p.z))) return t; } return null;
  }
  landmarkHit(p) {
    const LM = this.w.towns?.landmarks; if (!LM) return null;
    if (!this.boxGrid || this.boxGridN !== LM.boxes.length) { const G = (this.boxGrid = new Map()); this.boxGridN = LM.boxes.length; for (const t of LM.boxes) { const r = t[4] + 2; for (let i = Math.floor((t[0] - r) / LM_CELL); i <= Math.floor((t[0] + r) / LM_CELL); i++) for (let j = Math.floor((t[2] - r) / LM_CELL); j <= Math.floor((t[2] + r) / LM_CELL); j++) { const k = i + ',' + j; let a = G.get(k); if (!a) G.set(k, (a = [])); a.push(t); } } }
    for (const t of this.boxGrid.get(Math.floor(p.x / LM_CELL) + ',' + Math.floor(p.z / LM_CELL)) || []) {
      if (p.y > t[1] + t[3] || p.y < t[1]) continue; const dx = p.x - t[0], dz = p.z - t[2]; if (dx * dx + dz * dz > (t[4] + 2) ** 2) continue; if (Math.abs(dx * t[5] + dz * t[6]) < t[7] && Math.abs(-dx * t[6] + dz * t[5]) < t[8]) { t.solid = true; return t; }
    }
    const d = LM.deckAt(p.x, p.z, Infinity); if (d !== null && p.y < d - 0.4 && p.y > d - 3) return Object.assign([p.x, d - 3, p.z, 3, 1], { solid: true, deck: true }); return null;
  }
  townHit(p) { return this.landmarkHit(p) || this.gridHit(p); }
  // ---- the small things that stand still
  padHit(p) {
    const at = this.w.pad; if (!at) return null; if (this.padAt !== at || this.slabAt !== at.slab) { this.padAt = at; this.slabAt = at.slab; this.pad = { ...padOf(this.w), x: at.x, z: at.z, cs: at.cs, sn: at.sn, top: at.top, stand: at.stand }; } const P = this.pad; const dx = p.x - P.x, dz = p.z - P.z; if (dx * dx + dz * dz > 64 * 64) return null; const lx = dx * P.cs - dz * P.sn, lz = dx * P.sn + dz * P.cs, T = P.stand && P.tower;
    if (T && Math.abs(lx - T.lx) < T.hw && Math.abs(lz - T.lz) < T.hw && p.y > P.top - 1 && p.y < T.top) return Object.assign([0, P.top, 0, T.top - P.top, T.hw], { solid: true, tower: true });
    for (const s of P.solids) if ((lx - s.lx) ** 2 + (lz - s.lz) ** 2 < s.r * s.r && p.y > s.y0 && p.y < s.y1) return Object.assign([0, s.y0, 0, s.y1 - s.y0, s.r], { solid: true }); return null;
  }
  decks() { return (this.deckL ||= (this.w.helipads?.pads || []).map((q) => ({ pos: q.pos, roofY: q.roofY, ...deckOf(this.w, q), solids: deckSolids(q) }))); }
  quay() { return this.w.marina && (this.quayL ||= { x: this.w.marina.x, z: this.w.marina.z, ...quayOf(this.w), solids: quaySolids(this.w) }); }
  helipadHit(p) {
    for (const H of this.decks()) { const dx = p.x - H.pos.x, dz = p.z - H.pos.z; if (dx * dx + dz * dz > (H.hl + H.hw + 20) ** 2 || p.y < H.roofY - 2 || p.y > H.roofY + 12) continue; const [u, w] = H.local(p.x, p.z);
      for (const s of H.solids) if (u > s.u0 && u < s.u1 && w > s.w0 && w < s.w1 && p.y > s.y0 && p.y < s.y1) return Object.assign([0, s.y0, 0, s.y1 - s.y0, 1], { solid: true }); } return null;
  }
  marinaHit(p) {
    const M = this.quay(); if (!M) return null; const dx = p.x - M.x, dz = p.z - M.z; if (dx * dx + dz * dz > 120 * 120) return null; const [lx, lz] = M.L(p.x, p.z);
    for (const s of M.solids) if (Math.abs(lx - s.lx) < s.hx && Math.abs(lz - s.lz) < s.hz && p.y > s.y0 && p.y < s.y1) return Object.assign([0, s.y0, 0, s.y1 - s.y0, 1], { solid: true }); return null;
  }
  treeHit(p, trees = true) { return (trees && this.floraHit(p)) || this.townHit(p) || (this.w.destruct?.pieceHit(p) ? PIECE : null) || this.padHit(p) || this.helipadHit(p) || this.marinaHit(p); }
  // what hitsK.js says of the same: 0 nothing, 1 a tree, 2 something solid, 3 a building that can be knocked about
  what(p, trees) { const t = this.treeHit(p, trees); return !t ? 0 : !t.solid ? 1 : t.dk ? 3 : 2; }
  // ---- walls
  tunnelWalls(x, z, r, out = []) {
    out.length = 0; const R = r + 12, B = this.w.tubes, T = B?.n ? B : null; if (this.tubesOf !== T) { this.tubesOf = T; this.tubes.clear(); for (const [bx, bz, ux, uz, hl, hw, y0, y1] of T ? wallsOf(this.w) : []) { const k = Math.floor(bx / 50) + ',' + Math.floor(bz / 50); let c = this.tubes.get(k); if (!c) this.tubes.set(k, (c = [])); c.push({ x: bx, z: bz, ux, uz, hl, hw, y0, y1, e: {} }); } }
    for (let i = Math.floor((x - R) / 50); i <= Math.floor((x + R) / 50); i++) for (let j = Math.floor((z - R) / 50); j <= Math.floor((z + R) / 50); j++) for (const b of this.tubes.get(i + ',' + j) || []) if ((b.x - x) ** 2 + (b.z - z) ** 2 < (R + b.hl) ** 2) out.push(b);
    return out;
  }
  wallBoxes(x, z, r, out = []) {
    out.length = 0; const seen = new Set(), T = this.w.towns;
    const add = (e) => {
      if (seen.has(e) || !(e[3] > 0.3)) return; seen.add(e); const b = this.box(e); if ((b.x - x) ** 2 + (b.z - z) ** 2 > (r + Math.hypot(b.hl, b.hw)) ** 2) return;
      if (!e.parts) { out.push({ x: b.x, z: b.z, ux: b.ux, uz: b.uz, hl: b.hl, hw: b.hw, y0: e[1], y1: e[1] + e[3], e }); return; }
      for (const q of e.parts) if ((q.x - x) ** 2 + (q.z - z) ** 2 <= (r + Math.hypot(q.hl, q.hw)) ** 2) out.push({ x: q.x, z: q.z, ux: q.ux, uz: q.uz, hl: q.hl, hw: q.hw, y0: e[1], y1: e[1] + e[3], e });
    };
    this.grid?.need?.(x, z, r); for (const e of this.near(x, z, r)) add(e); for (const e of T?.landmarks?.boxes || []) add(e); if (this.w.layout) laidWalls(this.w.layout, x, z, r, out); return out;
  }
  // whose the wall of a 'wall' event is (Upright.id)
  whose(id) { return id < MARK ? this.grid.entry(id) : id < TUBE ? this.w.towns.landmarks.boxes[id - MARK] : {}; }
  // ---- a building's own (what a blow does is kern/wreck.h's, held to ref/destruction.js by wreckk.js)
  passes(e, p) { const D = this.w.destruct, B = e.dk && D?.states.get(e.dk); return !!B && D.here().wrOpen(D.p, B.id, p.x, p.y, p.z) !== 0; }
  impact(e, wp, ac, part) {
    if (!e.dk) return 1; const D = this.w.destruct, B = D.get(e), E = D.here(), v = ac.v, x = ac.x; E.areset(); const d = E.aalloc(96) >>> 0; new Float64Array(E.memory.buffer, d, 12).set([wp.x, wp.y, wp.z, v.x, v.y, v.z, x.x, x.y, x.z, ac.radius || 6, ac.mass, part?.mass || 50]);
    const give = E.wrImpact(D.p, B.id, d, /wing|tail|gear|prop|extra/.test(part?.d?.cat || '') ? 1 : 0, (ac.wreckId ||= ++this.vehicles)); return give;
  }
}
// walls for a stand-in with no World (the module of worldK.js noWorld): L: the boxes env.walls gives, { x, z, ux, uz, hl, hw, y0, y1, e }; none: taken away
export async function standing(L = []) {
  const { noWorld } = await import('../../../src/worldK.js'), { E } = noWorld(), of = new Map(), id = (e) => { let k = of.get(e); if (k === undefined) of.set(e, (k = of.size)); return k; }, d = new Float64Array(L.length * 10 + 1);
  L.forEach((b, k) => d.set([b.x, b.z, b.ux, b.uz, b.hl, b.hw, b.y0, b.y1 - b.y0, id(b.e), b.e?.parts ? 1 : 0], k * 10)); const p = E.halloc(d.byteLength) >>> 0; new Float64Array(E.memory.buffer, p, d.length).set(d); E.hiMarks(p, L.length); E.hfree(p);
}

// the baked layout's retaining walls, as src/layout/runtime.js had them (cellsOf, wallBoxes): the chunks that are in, none brought in by asking
const CELLS = new WeakMap(), REACH = 30, SEG_N = 13;
function cellsOf(S) {
  let cells = CELLS.get(S); if (cells) return cells; CELLS.set(S, (cells = new Map())); const e = { layoutWall: true };
  for (let o = 0; o < S.length; o += SEG_N) { const ax = S[o], az = S[o + 1], bx = S[o + 2], bz = S[o + 3], nx = S[o + 4], nz = S[o + 5], o0 = S[o + 10], o1 = S[o + 11], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue;
    const mx = (ax + bx) / 2 + nx * (o0 + o1) / 2, mz = (az + bz) / 2 + nz * (o0 + o1) / 2, b = { x: mx, z: mz, ux: (bx - ax) / l, uz: (bz - az) / l, hl: l / 2 + 0.05, hw: (o1 - o0) / 2, y0: Math.min(S[o + 7], S[o + 9]), y1: Math.max(S[o + 6], S[o + 8]), e }, k = Math.floor(mx / 50) + ',' + Math.floor(mz / 50); (cells.get(k) || cells.set(k, []).get(k)).push(b); }
  return cells;
}
export function laidWalls(L, x, z, r, out) {
  const R = r + REACH, S = L.size, near = [...L.chunks.values()].filter((c) => c.wallSeg && c.L.x0 < x + R + 50 && c.L.x0 + S > x - R - 50 && c.L.z0 < z + R + 50 && c.L.z0 + S > z - R - 50);
  for (let i = Math.floor((x - R) / 50); i <= Math.floor((x + R) / 50); i++) for (let j = Math.floor((z - R) / 50); j <= Math.floor((z + R) / 50); j++) for (const c of near) for (const b of cellsOf(c.wallSeg).get(i + ',' + j) || []) if ((b.x - x) ** 2 + (b.z - z) ** 2 <= (r + b.hl + b.hw) ** 2) out.push(b);
  return out;
}
