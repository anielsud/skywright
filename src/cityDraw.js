// New mode's draw side of the city's buildings (realCity.js; #642 P2): plain records of what the render core draws,
// in place of three's BufferGeometry / Mesh / Material. No three objects and no core calls here: realCity.js (the build
// side: its writers, levels, culling decisions) fills them, src/gfx/layers/buildings.js hands them to the core.
//   CoreAttr  one vertex attribute's (or the index list's) array as the writer made it, and the element ranges written
//             since it was uploaded: the fields three's BufferAttribute has that the city's code reads and writes
//             (array, itemSize, count, sent, addUpdateRange / updateRanges, needsUpdate, cut), so the far copies (cityBuild.js
//             farPut) and the damage flags (destruction.js setFlag) write into it exactly as into three's; the layer sends
//             the ranges as the core's in-place updates (MESH_DATA byte ranges)
//   CoreGeo   one core mesh: a writer's vertices (position, normal, uv, color, atl, dmg) and one index list. A tall group's
//             cells share its vertices, so its index list is the group mesh's followed by every cell's (CoreDraw.base)
//   CoreDraw  one core drawable: a range of its geo's index list, shown or not, its world box (frustum culled by the
//             layer: the core culls a drawable only by its mesh's box, the whole group's for a cell), its occlusion boxes
// Memory: a geo's arrays are dropped once uploaded (as the Classic meshes' onUpload does) unless kept (keep: a tall group's,
// till its far copies are written), so the CPU copy lives only until the core has it.
import { CLASSIC } from './gfx/mode.js';

export const CORE_CITY = !CLASSIC; // (New mode: the city draws through these records, not three)

export class CoreAttr {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.sent = false; this.updateRanges = []; this.needsUpdate = false; this.cut = false; }
  addUpdateRange(start, count) { this.updateRanges.push({ start, count }); }
  clearUpdateRanges() { this.updateRanges.length = 0; }
}

const ATTRS = [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['atl', 4], ['dmg', 1]];
export class CoreGeo {
  // a: { position Int16 n*3, normal Int8 n*3, uv Uint16 (halves) n*2, color Uint8 n*3, atl Uint8 n*4, dmg Uint8 n };
  // idx: Uint32Array or Uint16Array; m: world-from-object (column-major 16); box: object-space [x0,y0,z0,x1,y1,z1]
  constructor(n, a, idx, m, box, keep = false) {
    this.n = n; this.attributes = {}; for (const [k, s] of ATTRS) this.attributes[k] = new CoreAttr(a[k], s);
    this.index = new CoreAttr(idx, 1); this.m = m; this.box = box; this.keep = keep;
    this.id = 0; this.up = null; this.ready = false; this.dead = false; // (id: the core mesh; up: its upload under way, the layer's)
  }
}

// a drawable: index range base + drawRange.start .. + drawRange.count of geo's list
export class CoreDraw {
  constructor(geo, base, count, box) {
    this.geo = geo; this.base = base; this.cap = count; this.drawRange = { start: 0, count }; this.box = box; // (box: world [x0,y0,z0,x1,y1,z1])
    this.visible = false; this.occ = false; this.id = 0; this.sent = -1; this.sentS = -1; this.sentN = -1; this.dead = false;
    this.userData = {}; this.parent = true; this.isCoreDraw = true; // (occlusion.js: userData.occL / occB; parent: drawn while live)
    this.matrixWorld = { elements: geo.m }; // (occlusion.js worldBounds: its boxes through this)
  }
  updateWorldMatrix() {}
  setDrawRange(start, count) { this.drawRange.start = start; this.drawRange.count = count; }
}

// the city's records, as the layer reads them: every geo and drawable made (made: queued till the layer creates them)
export class CoreCity {
  constructor() { this.geos = new Set(); this.draws = new Set(); this.made = []; this.gone = []; this.emissiveK = 0; }
  geo(n, a, idx, m, box, keep) { const g = new CoreGeo(n, a, idx, m, box, keep); this.geos.add(g); return g; }
  draw(geo, base, count, box) { const d = new CoreDraw(geo, base, count, box); this.draws.add(d); this.made.push(d); return d; }
  // a geo and its drawables gone (a low tile dropped): destroyed by the layer, users first
  drop(geo, draws) { for (const d of draws) { d.dead = true; d.parent = null; this.draws.delete(d); } geo.dead = true; this.geos.delete(geo); this.gone.push(geo, ...draws); }
}

// box of positions P (n points, xyz) of the index list I[s .. s+c), object space
export function boxOf(P, I, s, c) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let q = s; q < s + c; q++) { const v = I[q] * 3, x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1];
}
// box of the first n points of P
export function posBox(P, n) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let v = 0; v < n * 3; v += 3) { const x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1];
}
// an object-space box through a scale-and-translate matrix m (the city's: 1/PQ, (cx, 0, cz)) into the world
export const boxToWorld = (b, m) => [b[0] * m[0] + m[12], b[1] * m[5] + m[13], b[2] * m[10] + m[14], b[3] * m[0] + m[12], b[4] * m[5] + m[13], b[5] * m[10] + m[14]];
export const cityMatrix = (cx, cz, s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, cx, 0, cz, 1];
