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
import { openWords } from './gunzip.js';
import { putIn } from './kernMod.js';
import { siteBytes } from './packs.js';
import { stamped } from './stamps.js';

// (bake: tools/bake/farcity.mjs) G: tiles a relief group a side; RES: its cells (m) at each level; HQ: heights rounded to (m);
// FILL: a footprint filling less of its rectangle than this has the rectangle shrunk to its area. (kern/horizon.h has RES and C too)
export const FAR_CITY = { G: 2, RES: [31.25, 62.5, 62.5, 31.25, 62.5], HQ: [3, 6, 6, 3, 6], C: [1, 1, 4, 2, 3], FILL: 0.75 }; // (levels: the classes below C in cells of RES m: 0 fine and 1 coarse, the low buildings; 2 coarse, all below 150 m; 3 fine below 35 m; 4 coarse below 70 m)
// (m) relief past this from a group's square (else boxes); its coarser levels past MID_D
const RELIEF_D = { low: 1600, medium: 1900, high: 3200, ultra: 3600 }, MID_D = { low: 3000, medium: 3300, high: 5000, ultra: 5500 };
const SB = 4; // (relief groups a block a side)
// Settings > Whole city to the horizon (main.js): off, none of it drawn or made
export const FAR_ON = { on: true };

// farcity.bin: 'SKF2', uint32 header length, JSON header, then in pieces int16 words, each piece as columns (tools/bake/farPack.mjs) and made into words as it is opened (kern/farPack.h).
// Its pieces, in order: a tile's low boxes, its tall ones; a relief group. { of: boxes a class } or { rg: the relief's row in the header }, size: bytes in the file (unzipped), words: how many come of them
export const FAR_PACK = { v: 2, tag: 'SKF2', BOX: 21, TOP: 9, WALL: 5 };
export function farPieces(H) {
  const box = (of) => { const n = of.reduce((a, b) => a + b, 0); return n ? [{ of, size: n * FAR_PACK.BOX, words: n * 10 }] : []; };
  return [...H.tiles.flatMap((t) => [...box([t[3]]), ...box(t.slice(4, 8))]), ...H.relief.map((rg) => ({ rg, size: rg[4] * FAR_PACK.TOP + rg[5] * FAR_PACK.WALL, words: rg[4] * 6 + rg[5] * 7 }))];
}
// (a level's cells along a group's side, and its steps of height in the file's quarter metres)
export const reliefGrid = (H, lv) => [Math.round((FAR_CITY.G * H.tile) / FAR_CITY.RES[lv]), FAR_CITY.HQ[lv] * 4];
function opened(H) {
  if (H.v !== FAR_PACK.v) throw new Error(`format ${H.v}, this game reads ${FAR_PACK.v}`); const wall = Uint16Array.from(H.wall);
  const put = (p) => (K, b, c) => { const w = putIn(K, wall), of = p.of ? putIn(K, Int32Array.from(p.of)) : 0, ok = p.of ? K.farBoxes(b, of, p.of.length, w, wall.length, c) : K.farRelief(b, p.rg[4], p.rg[5], ...reliefGrid(H, p.rg[0]), w, wall.length, c); K.hfree(w); if (of) K.hfree(of); return ok; };
  return farPieces(H).map((p) => ({ size: p.size, bytes: p.words * 2, put: put(p) }));
}
export async function decodeFarCity(z) { const F = await openWords(z, FAR_PACK.tag, opened); return { hdr: F.hdr, w: F.s, need: F.need, get W() { return F.S; } }; } // (z: the file; w: its words, those in that need(a, b) asked for; W: every one in)
// a city's far city with the place's data (D.farCity), as its buildings are: those on the new streets, where there are any (cityFits.js). A file that isn't there, or isn't of this city: an error that names it
const fileOf = (loc, squares) => squares?.fits?.far || `assets/real/${loc.id}/farcity.bin.gz`;
// its bytes asked for as soon as the squares' index says which file it is (squares: a promise), beside all else a place needs; whatever goes wrong is told by withFar
export function farBytes(loc, squares) { if (!loc?.real || !loc.city) return null; const z = squares.then((s) => siteBytes(fileOf(loc, s))); z.catch(() => {}); return z; }
export async function withFar(D, loc, bytes = null) {
  if (!D?.city || D.farCity) return D; const at = fileOf(loc, D.squares);
  try { const F = await decodeFarCity(await (bytes || siteBytes(at))), n = D.city.hdr.tiles.reduce((s, t) => s + t[3] + t[4], 0); if (F.hdr.city !== n) throw new Error(`of ${F.hdr.city} buildings, this city has ${n}`); stamped(at, loc.id, 'farcity', F.hdr.key); D.farCity = F; } catch (e) { throw new Error(`${at} is missing or was not made for this game: ${e?.message || e}`); }
  return D;
}

// The page's part: the file's header put in, and the words the next mesh is made of (which, and when: kern/cityStream.h horizon)
export class FarCity {
  // C: { core (the city's drawing), E, S (the city's stream) }, data: decodeFarCity's, q: the tier's name
  constructor(C, data, q, tiles) {
    const H = data.hdr, gs = FAR_CITY.G * H.tile, E = C.core.E; this.data = data; this.core = C.core;
    this.group = { visible: true, sink: 0 }; /* (sink: metres down, from high up: World.highHide) */
    const num = (M, k) => { let i = M.get(k); if (i === undefined) M.set(k, (i = M.size)); return i; }, R = new Map(), G = new Map(), B = new Map(), of = (n) => (t) => Math.floor(t[0] / n) + ',' + Math.floor(t[1] / n), rk = of(FAR_CITY.G), gk = of(2);
    for (const r of H.relief) { num(R, r[1] + ',' + r[2]); num(B, Math.floor(r[1] / SB) + ',' + Math.floor(r[2] / SB)); } const nb = B.size; for (const t of H.tiles) { num(R, rk(t)); num(G, gk(t)); }
    this.p = E.hzNew(C.core.p, H.tiles.length, R.size, nb, G.size, H.tile, gs, RELIEF_D[q] ?? RELIEF_D.medium, MID_D[q] ?? MID_D.medium) >>> 0; const at = (k) => k.split(',').map(Number), baked = new Set(H.relief.map((r) => r[1] + ',' + r[2]));
    for (const [k, i] of B) { const [x, z] = at(k); E.hzBlock(this.p, i, H.x0 + x * SB * gs, H.z0 + z * SB * gs); }
    for (const [k, i] of R) { const [x, z] = at(k); E.hzGroup(this.p, i, H.x0 + x * gs, H.z0 + z * gs, baked.has(k) ? B.get(Math.floor(x / SB) + ',' + Math.floor(z / SB)) : -1); }
    for (const r of H.relief) E.hzLevel(this.p, R.get(r[1] + ',' + r[2]), r[0], r[3], r[4], r[5]);
    H.tiles.forEach((t, i) => E.hzTile(this.p, i, t[2], t[3], t[4], t[5], t[6], t[7], G.get(gk(t)), R.get(rk(t)), H.x0 + (t[0] + 0.5) * H.tile, H.z0 + (t[1] + 0.5) * H.tile));
    // (which of its tiles and groups are the city's: what they draw is left out here, kern/cityDraw.h tellFar)
    const N = new Map(H.tiles.map((t, i) => [t[0] + ',' + t[1], i])), I = (A) => { const p = C.E.halloc(A.length * 4 + 8) >>> 0; new Int32Array(C.E.memory.buffer, p, A.length).set(A); return p; }, a = I(tiles.map((t) => N.get(t[0] + ',' + t[1]) ?? -1)), g = I([...G].flatMap(([k, i]) => [...at(k), i])); C.E.csHorizon(C.S, a, g, G.size); C.E.hfree(a); C.E.hfree(g);
  }
  // L: spans of its words, [first, how many] after each other; put in to, one after another
  words(L, to) { const S = this.data; let o = 0; for (let i = 0; i < L.length; i += 2) { S.need(L[i], L[i] + L[i + 1]); to.set(S.w.subarray(L[i], L[i] + L[i + 1]), o); o += L[i + 1]; } }
  info() { const S = this.core.stats; return { shown: S?.pre.farcity ?? 0, tris: Math.round(S?.preTris.farcity ?? 0) }; }
}
