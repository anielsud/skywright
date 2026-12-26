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
// frame, nearest first; freed again far away; drawn with the rest of the city (kern/cityDraw.h) as the layer 'farCity' with one
// flat-shaded program (far_city_low), no shadows. Here: the file, and the words of it the next mesh is made of.
import { openWords } from '../../../src/gunzip.js';
import { siteBytes } from '../../../src/packs.js';

// (bake: tools/bake/farcity.mjs) G: tiles a relief group a side; RES: its cells (m) at each level; HQ: heights rounded to (m);
// FILL: a footprint filling less of its rectangle than this has the rectangle shrunk to its area. (kern/horizon.h has RES and C too)
export const FAR_CITY = { G: 2, RES: [31.25, 62.5, 62.5, 31.25, 62.5], HQ: [3, 6, 6, 3, 6], C: [1, 1, 4, 2, 3], FILL: 0.75 }; // (levels: the classes below C in cells of RES m: 0 fine and 1 coarse, the low buildings; 2 coarse, all below 150 m; 3 fine below 35 m; 4 coarse below 70 m)
// (m) relief past this from a group's square (else boxes); its coarser levels past MID_D
const RELIEF_D = { low: 1600, medium: 1900, high: 3200, ultra: 3600 }, MID_D = { low: 3000, medium: 3300, high: 5000, ultra: 5500 };
const SB = 4; // (relief groups a block a side)
// Settings > Whole city to the horizon (main.js): off, none of it drawn or made
export const FAR_ON = { on: true };

// farcity.bin: 'SKF1', uint32 header length, JSON header, int16 words
export async function decodeFarCity(z) { const F = await openWords(z, 'SKF1'); return { hdr: F.hdr, w: F.s, need: F.need, get W() { return F.S; } }; } // (z: the file; w: its words, those in that need(a, b) asked for; W: every one in)
// a place's far city, fetched and decoded (null: none baked, or it failed: the city as before)
export async function loadFarCity(id, at = `assets/real/${id}/farcity.bin.gz`) { /* (at: the one of the buildings on the new streets, cityFits.js) */
  try {
    return await decodeFarCity(await siteBytes(at));
  } catch (e) { if (!e?.gone) console.warn('[farCity]', e); return null; }
}

export class FarCity {
  // city: the CityScenery (its tiles, tallGroups, core), data: decodeFarCity's, q: the tier's name
  constructor(city, data, q) {
    const H = data.hdr, gs = FAR_CITY.G * H.tile, E = (this.E = city.core.E); this.data = data; this.core = city.core; this.reliefD = RELIEF_D[q] ?? RELIEF_D.medium;
    this.group = { visible: true, sink: 0 }; /* (sink: metres down, from high up: World.highHide) */
    const num = (M, k) => { let i = M.get(k); if (i === undefined) M.set(k, (i = M.size)); return i; }, R = new Map(), G = new Map(), B = new Map(), of = (n) => (t) => Math.floor(t[0] / n) + ',' + Math.floor(t[1] / n), rk = of(FAR_CITY.G), gk = of(2);
    for (const r of H.relief) { num(R, r[1] + ',' + r[2]); num(B, Math.floor(r[1] / SB) + ',' + Math.floor(r[2] / SB)); } const nb = B.size; for (const t of H.tiles) { num(R, rk(t)); num(G, gk(t)); }
    this.p = E.hzNew(city.core.p, H.tiles.length, R.size, nb, G.size, H.tile, gs, this.reliefD, MID_D[q] ?? MID_D.medium) >>> 0; const at = (k) => k.split(',').map(Number), baked = new Set(H.relief.map((r) => r[1] + ',' + r[2]));
    for (const [k, i] of B) { const [x, z] = at(k); E.hzBlock(this.p, i, H.x0 + x * SB * gs, H.z0 + z * SB * gs); }
    for (const [k, i] of R) { const [x, z] = at(k); E.hzGroup(this.p, i, H.x0 + x * gs, H.z0 + z * gs, baked.has(k) ? B.get(Math.floor(x / SB) + ',' + Math.floor(z / SB)) : -1); }
    for (const r of H.relief) E.hzLevel(this.p, R.get(r[1] + ',' + r[2]), r[0], r[3], r[4], r[5]);
    H.tiles.forEach((t, i) => E.hzTile(this.p, i, t[2], t[3], t[4], t[5], t[6], t[7], G.get(gk(t)), R.get(rk(t)), H.x0 + (t[0] + 0.5) * H.tile, H.z0 + (t[1] + 0.5) * H.tile));
    this.tileN = new Map(H.tiles.map((t, i) => [t[0] + ',' + t[1], i])); this.tallN = G; for (const t of city.tiles.values()) if (t.low) this.low(t, true); for (const g of city.tallGroups) this.link(g);
    this.stats = { made: 0, ms: 0, maxMs: 0, n: 0 };
  }
  // a tile's low buildings built or dropped; a tall group known by its number here (what it draws is then left out here: kern/cityDraw.h tellFar)
  low(t, on) { const i = this.tileN.get(t.i + ',' + t.j); if (i !== undefined && this.core.live) this.E.hzLow(this.p, i, on ? 1 : 0); }
  link(g) { const i = this.tallN.get(g.k); if (i !== undefined && this.core.live) this.core.far(g.tw, i); }
  // each frame (CityScenery.update, after the tall groups' levels; budget: ms): what draws what, once there is a reason to look again, and the nearest wanted meshes (one at least)
  update(cam, budget) {
    this.group.visible = FAR_ON.on; if (!FAR_ON.on || !this.core.live) return;
    const t0 = performance.now(), E = this.E, p = this.core.p; for (;;) { const n = E.hzStep(p, cam.x, cam.z); if (n) this.make(n); if (!n || performance.now() - t0 > budget * 0.5) break; }
    const ms = performance.now() - t0, S = this.stats; S.ms += ms; S.maxMs = Math.max(S.maxMs, ms); S.n++;
  }
  // the next mesh: its n words in, and made
  make(n) {
    const E = this.E, S = this.data, p = this.core.p, L = new Int32Array(E.memory.buffer, E.hzSpans(p) >>> 0, E.hzSpanN(p)).slice(); for (let i = 0; i < L.length; i += 2) S.need(L[i], L[i] + L[i + 1]);
    const W = new Int16Array(E.memory.buffer, E.hzWords(p) >>> 0, n); for (let i = 0, o = 0; i < L.length; o += L[i + 1], i += 2) W.set(S.w.subarray(L[i], L[i] + L[i + 1]), o); E.hzMake(p); this.stats.made++;
  }
  info() { const S = this.core.stats; return { shown: S?.pre.farcity ?? 0, tris: Math.round(S?.preTris.farcity ?? 0), made: this.stats }; }
}
