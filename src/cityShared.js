// What the running game needs of the city's builder (cityBuild.js and tallAssemble.js: the bake's and the tests' now; the game builds its cities compiled, kern/cityBuild.h): its numbers, its
// switches, and the boxes of an irregular building asked for after load. Both those files have them from here.
import { C } from './facades.js';
import { footBoxes, fitBox, fillBare } from './setback.js';

export const PQ = 16; // GPU position units per metre: int16 positions relative to each mesh's centre (+-2 km, 6 cm steps)
// occlusion culling (occlude(), occlusion.js): with the camera within h m of the ground, the occluders within r m, at most
// max of them (the biggest on screen first) and about `corners` pixel corners' worth of rays a frame; low buildings
// occlude from lowA m2 of footprint (tall ones whatever their size)
export const OCC = { on: true, h: 150, r: 1000, max: 64, corners: 40000, lowA: 300 };
export const LEVELS = [150, 70, 35, 0]; // tall meshes, sorted by height: a far mesh draws only buildings >= LEVELS[k] m (realCity.js)
export const FAR_NP = 24; // (farRec: numbers kept per building)
export const FACADE_CUT = { on: globalThis.__skyFacadeCut !== false, lean: false }; /* (a page global a tool sets before the game loads: tools/gfx/fragcount.py --cut-off) */
/* (#642 lod-far) New mode's far level of a tall group's walls (MeshW.farOn): the far cells and far sets (past FAR.d, realCity.js)
   draw each cut wall as its quad before the cut, written with the upper code (as Classic's far copies write a composed wall),
   4 vertices of its own after the pieces (in the building's vertex run), every other triangle shared with the near list. The
   writer keeps a second index stream (fidx) of each building's far triangles: its main triangles but the cut walls' pieces,
   then those walls' quads; tallRecords keeps each building's range in it (fr). on: false (a page global a tool sets before
   the game loads) the far cells draw their near lists, as before */
export const FAR_WALLS = { on: globalThis.__skyFarWalls !== false && globalThis.__skyLodFar !== false }; /* (__skyLodFar false: every #642 lod-far level off, src/gfx/layers/layout.js LEVELS too: the build before, for picture pairs) */
// the cells whose colour carries alpha (cut out by alphaTest: tools/bake/walls/paint.js's FRAME, RAIL_WOOD, RAIL_IRON)
const CUT_CELLS = new Set([C.FRAME, C.RAIL_WOOD, C.RAIL_IRON]);
export function cutCells(atl, n) { for (let i = 0; i < n * 4; i += 4) if (CUT_CELLS.has(atl[i])) return true; return false; }
// an irregular building's boxes (setback.js footBoxes), each kept off the street (fitBox) unless a road runs through
// the building (fit: false); null if footBoxes has none. quick: the boxes beside a passage, at load (footBoxes quick)
export function cityParts(city, Q, H, q, fit, quick = false, I = null) { /* (I: the lines to fit to; null: city.roads) */
  const FS = city.footStats, t0 = performance.now(), B = footBoxes(Q, H, q.ux, q.uz, true, null, quick), out = B && fit ? (quick ? B.map((f) => fitBox(I || city.roads, f)) : fillBare(Q, H, q.ux, q.uz, B, (f) => fitBox(I || city.roads, f))) : B;
  if (out && B.refine) out.refine = true; // (a huge one under FOOT.retry: cut into squares after load, CityScenery.refiner)
  FS.irr++; if (B) { FS.boxes += B.length; FS.max = Math.max(FS.max, B.length); } FS.ms += performance.now() - t0;
  return out;
}
