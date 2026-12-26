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
// flat-shaded program (far_city_low), no shadows. Here: the file's header handed on (the file: kern/placeExtra.h FarFile).

// (bake: tools/bake/farcity.mjs) G: tiles a relief group a side; RES: its cells (m) at each level; HQ: heights rounded to (m);
// FILL: a footprint filling less of its rectangle than this has the rectangle shrunk to its area. (kern/horizon.h has RES and C too; how far off relief begins, by tier: kern/placeSkyline.h)
export const FAR_CITY = { G: 2, RES: [31.25, 62.5, 62.5, 31.25, 62.5], HQ: [3, 6, 6, 3, 6], C: [1, 1, 4, 2, 3], FILL: 0.75 }; // (levels: the classes below C in cells of RES m: 0 fine and 1 coarse, the low buildings; 2 coarse, all below 150 m; 3 fine below 35 m; 4 coarse below 70 m)
// Settings > Whole city to the horizon (main.js): off, none of it drawn or made
export const FAR_ON = { on: true };

// farcity.bin: 'SKF2', uint32 header length, JSON header, then in pieces int16 words, each piece as columns (tools/bake/farPack.mjs) and made into words as it is opened (kern/farPack.h), by the game (kern/placeExtra.h FarFile), by the bake and the tests (tools/bake/farRead.mjs).
// Its pieces, in order: a tile's low boxes, its tall ones; a relief group. { of: boxes a class } or { rg: the relief's row in the header }, size: bytes in the file (unzipped), words: how many come of them
export const FAR_PACK = { v: 2, tag: 'SKF2', BOX: 21, TOP: 9, WALL: 5 };
export function farPieces(H) {
  const box = (of) => { const n = of.reduce((a, b) => a + b, 0); return n ? [{ of, size: n * FAR_PACK.BOX, words: n * 10 }] : []; };
  return [...H.tiles.flatMap((t) => [...box([t[3]]), ...box(t.slice(4, 8))]), ...H.relief.map((rg) => ({ rg, size: rg[4] * FAR_PACK.TOP + rg[5] * FAR_PACK.WALL, words: rg[4] * 6 + rg[5] * 7 }))];
}
// (a level's cells along a group's side, and its steps of height in the file's quarter metres)
export const reliefGrid = (H, lv) => [Math.round((FAR_CITY.G * H.tile) / FAR_CITY.RES[lv]), FAR_CITY.HQ[lv] * 4];

// The page's part: whether it shows, and what there is of it. It is made with its city, of its file's header (kern/placeSkyline.h farCity)
export class FarCity {
  constructor(core) { this.core = core; this.group = { visible: true, sink: 0 }; } // (core: the city's drawing; sink: metres down, from high up: World.highHide)
  info() { const S = this.core.stats; return { shown: S?.pre.farcity ?? 0, tris: Math.round(S?.preTris.farcity ?? 0) }; }
}
