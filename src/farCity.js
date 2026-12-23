// The far city (#493): every building of a real city drawn past the reach of its detailed buildings (realCity.js), so
// the whole city stands to the horizon on every tier, from a baked file (tools/bake/farcity.mjs: farcity.bin.gz):
//  - boxes: each building a box (its footprint's min-area rectangle, ground to top), merged per city.bin tile (1 km),
//    in classes by height (low | tall < 35 | 35-70 | 70-150 | >= 150 m), so what a tile draws is one draw range: from
//    after its low buildings once its low tile is built (CityScenery's t.low), up to the height level its tall group
//    already draws (kern/town.h, from). Nothing is drawn twice, nothing left out.
//  - relief: past RELIEF_D, a group of G x G tiles' low buildings drawn as the city's 2.5D relief (cells of RES m: the
//    highest building's top in each, tops of one height merged into rectangles, walls between), coarser past MID_D,
//    once none of its tiles has its low buildings built (otherwise its tiles draw their boxes, made before the relief
//    gives way); its tall buildings then boxes per tall group, the classes below what that group draws (one range).
//    Levels with the tall buildings below 35, 70 and 150 m in them too (FAR_CITY.C), each drawn where the tall group
//    draws only what's above (boxes then only for the classes between, if any: #498, mid-rise boxes were most of the
//    layer's triangles).
// What draws what, which mesh is made next and the meshes themselves: kern/horizon.h, in the render core's own layout, one or a few a
// frame, nearest first; freed again far away. Here: the file, and each mesh as a record of the city's (cityDraw.js, layout far), drawn by
// src/gfx/layers/buildings.js as the layer 'farCity' with one flat-shaded program (far_city_low), no shadows.
import { cityMatrix, boxToWorld } from './cityDraw.js';
import { openWords } from './gunzip.js';
import { noWorld } from './worldK.js';

// (bake: tools/bake/farcity.mjs) G: tiles a relief group a side; RES: its cells (m) at each level; HQ: heights rounded to (m);
// FILL: a footprint filling less of its rectangle than this has the rectangle shrunk to its area. (kern/horizon.h has RES and C too)
export const FAR_CITY = { G: 2, RES: [31.25, 62.5, 62.5, 31.25, 62.5], HQ: [3, 6, 6, 3, 6], C: [1, 1, 4, 2, 3], FILL: 0.75 }; // (levels: the classes below C in cells of RES m: 0 fine and 1 coarse, the low buildings; 2 coarse, all below 150 m; 3 fine below 35 m; 4 coarse below 70 m)
// (m) relief past this from a group's square (else boxes); its coarser levels past MID_D
const RELIEF_D = { low: 1600, medium: 1900, high: 3200, ultra: 3600 }, MID_D = { low: 3000, medium: 3300, high: 5000, ultra: 5500 };
const SB = 4, Q = 8; // (relief groups a block a side; position units a metre)
// Settings > Whole city to the horizon (main.js): off, none of it drawn or made
export const FAR_ON = { on: true };

// farcity.bin: 'SKF1', uint32 header length, JSON header, int16 words
export async function decodeFarCity(z) { const F = await openWords(z, 'SKF1'); return { hdr: F.hdr, w: F.s, need: F.need, get W() { return F.S; } }; } // (z: the file; w: its words, those in that need(a, b) asked for; W: every one in)
// a place's far city, fetched and decoded (null: none baked, or it failed: the city as before)
export async function loadFarCity(id) {
  try {
    const r = await fetch(`assets/real/${id}/farcity.bin.gz`); if (!r.ok) return null;
    return await decodeFarCity(await r.arrayBuffer());
  } catch (e) { console.warn('[farCity]', e); return null; }
}

export class FarCity {
  // city: the CityScenery (its tiles, tallGroups, core), data: decodeFarCity's, q: the tier's name
  constructor(city, data, q) {
    const H = data.hdr, gs = FAR_CITY.G * H.tile, E = (this.E = noWorld().E); this.city = city; this.data = data; this.core = city.core; this.reliefD = RELIEF_D[q] ?? RELIEF_D.medium;
    this.group = { visible: true, position: { y: 0 }, updateMatrix() {}, updateMatrixWorld() {} }; /* (World.highHide sinks it from high up: the layer reads its y) */
    const num = (M, k) => { let i = M.get(k); if (i === undefined) M.set(k, (i = M.size)); return i; }, R = new Map(), G = new Map(), B = new Map(), of = (n) => (t) => Math.floor(t[0] / n) + ',' + Math.floor(t[1] / n), rk = of(FAR_CITY.G), gk = of(2);
    for (const r of H.relief) { num(R, r[1] + ',' + r[2]); num(B, Math.floor(r[1] / SB) + ',' + Math.floor(r[2] / SB)); } const nb = B.size; for (const t of H.tiles) { num(R, rk(t)); num(G, gk(t)); }
    this.p = E.hzNew(H.tiles.length, R.size, nb, G.size, H.tile, gs, this.reliefD, MID_D[q] ?? MID_D.medium) >>> 0; const at = (k) => k.split(',').map(Number), baked = new Set(H.relief.map((r) => r[1] + ',' + r[2]));
    for (const [k, i] of B) { const [x, z] = at(k); E.hzBlock(this.p, i, H.x0 + x * SB * gs, H.z0 + z * SB * gs); }
    for (const [k, i] of R) { const [x, z] = at(k); E.hzGroup(this.p, i, H.x0 + x * gs, H.z0 + z * gs, baked.has(k) ? B.get(Math.floor(x / SB) + ',' + Math.floor(z / SB)) : -1); }
    for (const r of H.relief) E.hzLevel(this.p, R.get(r[1] + ',' + r[2]), r[0], r[3], r[4], r[5]);
    H.tiles.forEach((t, i) => E.hzTile(this.p, i, t[2], t[3], t[4], t[5], t[6], t[7], G.get(gk(t)), R.get(rk(t)), H.x0 + (t[0] + 0.5) * H.tile, H.z0 + (t[1] + 0.5) * H.tile));
    this.tileN = new Map(H.tiles.map((t, i) => [t[0] + ',' + t[1], i])); this.tallN = G; for (const t of city.tiles.values()) if (t.low) this.low(t, true); for (const g of city.tallGroups) this.from(g.k, g.from); this.draws = []; this.late = []; /* (draws: by the module's numbers; late: those not in the render core yet) */
    this.stats = { made: 0, ms: 0, maxMs: 0, n: 0 };
  }
  // a tile's low buildings built or dropped; the class of height tall group k draws from (5: none)
  low(t, on) { const i = this.tileN.get(t.i + ',' + t.j); if (i !== undefined && this.p) this.E.hzLow(this.p, i, on ? 1 : 0); }
  from(k, c) { const i = this.tallN.get(k); if (i !== undefined && this.p) this.E.hzFrom(this.p, i, c); }
  free() { if (this.p) { this.E.hzFree(this.p); this.p = 0; } }
  // each frame (CityScenery.update, after the tall groups' levels; budget: ms): what draws what, once there is a reason to look again, and the nearest wanted meshes (one at least)
  update(cam, budget) {
    this.group.visible = FAR_ON.on; if (!FAR_ON.on || !this.p) return;
    const t0 = performance.now(), E = this.E, p = this.p;
    for (let i = this.late.length - 1; i >= 0; i--) { const m = this.late[i], d = this.draws[m]; if (d && !d.geo.ready) continue; this.late.splice(i, 1); if (d) E.hzIn(p, m); }
    for (;;) { const n = E.hzStep(p, cam.x, cam.z); this.told(); if (n) this.make(n); this.gone(); if (!n || performance.now() - t0 > budget * 0.5) break; }
    const ms = performance.now() - t0, S = this.stats; S.ms += ms; S.maxMs = Math.max(S.maxMs, ms); S.n++;
  }
  list(q) { const n = this.E.hzCount(this.p, q); return n ? new Int32Array(this.E.memory.buffer, this.E.hzList(this.p, q) >>> 0, n) : NONE; }
  told() { for (const m of this.list(0)) { const a = this.E.hzMesh(this.p, m) >>> 0, d = this.draws[m], u = new Uint8Array(this.E.memory.buffer, a, 4), n = new Int32Array(this.E.memory.buffer, a + 4, 2); if (u[1]) d.setDrawRange(n[0], n[1]); d.visible = !!u[1]; } }
  gone() { for (const m of this.list(1)) { const d = this.draws[m]; if (d) { this.core.drop(d.geo, [d]); this.draws[m] = null; } } }
  // the next mesh: its words in (n), made, a record of the city's
  make(n) {
    const E = this.E, S = this.data, L = this.list(2), at = E.hzWords(this.p) >>> 0; for (let i = 0; i < L.length; i += 2) S.need(L[i], L[i] + L[i + 1]);
    const W = new Int16Array(E.memory.buffer, at, n); for (let i = 0, o = 0; i < L.length; o += L[i + 1], i += 2) W.set(S.w.subarray(L[i], L[i] + L[i + 1]), o);
    const o = E.hzMake(this.p) >>> 0, b = E.memory.buffer, [slot, nv, ni, wide, P, Cl, Rf, I, run, nr] = new Uint32Array(b, o, 10), [x, z, ...box] = new Float64Array(b, o + 40, 8), col = new Uint8Array(b, Cl, nv * 4).slice(), mx = cityMatrix(x, z, 1 / Q);
    const g = this.core.geo(nv, { position: new Int16Array(b, P, nv * 4).slice(), color: col, roof: Rf === Cl ? col : new Uint8Array(b, Rf, nv * 4).slice() }, wide ? new Uint32Array(b, I, ni).slice() : new Uint16Array(b, I, ni).slice(), mx, box, 'far');
    const r = new Int16Array(b, run, nr * 6); g.runs = Array.from({ length: nr }, (_, i) => ({ offset: i * PIECE, count: Math.min(PIECE, ni - i * PIECE), box: Array.from(r.subarray(i * 6, i * 6 + 6)) })); /* (its cull pieces) */
    const d = (this.draws[slot] = this.core.draw(g, 'farcity', 0, ni, boxToWorld(box, mx))); this.late.push(slot); this.stats.made++;
  }
  info() { let n = 0, shown = 0, tris = 0; for (const d of this.draws) if (d) { n++; if (d.visible) { shown++; tris += d.drawRange.count / 3; } } return { meshes: n, shown, tris: Math.round(tris), made: this.stats }; }
}
const NONE = new Int32Array(0), PIECE = 480 * 3; /* (a cull piece's indices: horizon.h HZ_PIECE) */
