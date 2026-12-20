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
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.sent = false; this.updateRanges = []; this.needsUpdate = false; this.cut = false; this.puts = null; }
  addUpdateRange(start, count) { this.updateRanges.push({ start, count }); }
  clearUpdateRanges() { this.updateRanges.length = 0; }
  // (#642 P2b) elements start .. start + src.length written from src, sent as they are (no whole-array copy kept: a tall
  // group's far cells' and far set's indices, the far skyline's draw index)
  put(start, src) { (this.puts ||= []).push([start, src]); this.needsUpdate = true; }
}

// the build side's attributes per kind of geo (name, items a vertex), the layer's vertex layout for each (buildings.js):
//   city  a writer's (MeshW): position Int16 (PQ a metre), normal Int8, uv Uint16 halves, color Uint8, atl Uint8, dmg Uint8
//   sky   a far skyline block's (skyline.js skyMerge): the same, position Float32 metres about the block's middle
//   far   the far city's (farCity.js BoxBuild / reliefGen): position Int16 (Q a metre), color Uint8, roof Uint8
//   unit  a roof furniture unit shape (realCity.js furnGeo): position, normal, uv, fe Float32; fv Uint8
export const LAYOUT = {
  city: [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['atl', 4], ['dmg', 1]],
  far: [['position', 3], ['color', 3], ['roof', 3]],
  unit: [['position', 3], ['normal', 3], ['uv', 2], ['fv', 4], ['fe', 2]],
};
LAYOUT.sky = LAYOUT.city;
export class CoreGeo {
  // a: the layout's arrays (LAYOUT; city: { position Int16 n*3, normal Int8 n*3, uv Uint16 (halves) n*2, color Uint8 n*3,
  // atl Uint8 n*4, dmg Uint8 n }); idx: Uint32Array or Uint16Array; m: world-from-object (column-major 16); box:
  // object-space [x0,y0,z0,x1,y1,z1]; layout: LAYOUT's key
  constructor(n, a, idx, m, box, keep = false, layout = 'city') {
    this.n = n; this.layout = layout; this.attributes = {}; for (const [k, s] of LAYOUT[layout]) this.attributes[k] = new CoreAttr(a[k], s);
    this.index = new CoreAttr(idx, 1); this.m = m; this.box = box; this.keep = keep;
    this.id = 0; this.up = null; this.ready = false; this.dead = false; // (id: the core mesh; up: its upload under way, the layer's)
    this.free = false; // (#642 P2b: kept arrays to drop once their ranges are sent: a tall group's, farFree)
  }
}

// a drawable: index range base + drawRange.start .. + drawRange.count of geo's list
export class CoreDraw {
  constructor(geo, base, count, box) {
    this.geo = geo; this.base = base; this.cap = count; this.drawRange = { start: 0, count }; this.box = box; // (box: world [x0,y0,z0,x1,y1,z1])
    this.visible = false; this.occ = false; this.id = 0; this.sent = -1; this.sentS = -1; this.sentN = -1; this.dead = false;
    this.userData = {}; this.parent = true; this.isCoreDraw = true; // (occlusion.js: userData.occL / occB; parent: drawn while live)
    this.occs = null; this.occLv = -1; /* (its occluders and the build-side visibility last sent for them: buildings.js; made here so every record has one shape for the layer's per-frame loop) */
    this.matrixWorld = { elements: geo.m }; // (occlusion.js worldBounds: its boxes through this)
  }
  updateWorldMatrix() {}
  setDrawRange(start, count) { this.drawRange.start = start; this.drawRange.count = count; }
}
// (#642 P2b) roof furniture: one instanced drawable of a unit shape (geo: shared by every drawable of its kind) per
// FurnK (a kind per tall group or low tile, as Classic's InstancedMesh, so one culling box each); rec: its instances
// as building_low_f's instance table (7 texels a record: 4 matrix columns, fi, (fcA, fl), (fcB, dmg)); lods: the unit
// shape's index ranges, near and far (a tank's far level: FURN_FAR), far: which; cut: its cut-out twin (fdd)
export class CoreInst extends CoreDraw {
  constructor(geo, rec, n, box, lods, m, cut) {
    super(geo, lods[0][0], lods[0][1], box);
    this.rec = rec; this.n = n; this.lods = lods; this.far = false; this.isInst = true; this.cut = cut;
    this.matrixWorld = { elements: m }; this.m = m;
  }
}

// the city's records, as the layer reads them: every geo and drawable made (made: queued till the layer creates them)
export class CoreCity {
  constructor() { this.geos = new Set(); this.draws = new Set(); this.made = []; this.gone = []; this.emissiveK = 0; this.occAgain = []; } /* (occAgain: drawables whose occlusion bounds or occluders were made since the layer made them, a far set's, a tall group's cells: the layer sends them again) */
  geo(n, a, idx, m, box, keep, layout) { const g = new CoreGeo(n, a, idx, m, box, keep, layout); this.geos.add(g); return g; }
  draw(geo, base, count, box) { const d = new CoreDraw(geo, base, count, box); this.draws.add(d); this.made.push(d); return d; }
  inst(geo, rec, n, box, lods, m, cut) { const d = new CoreInst(geo, rec, n, box, lods, m, cut); this.draws.add(d); this.made.push(d); return d; }
  // a drawable gone with its geo staying (a far skyline block's, a far city mesh's, roof furniture's): destroyed by the layer
  undraw(d) { d.dead = true; d.parent = null; this.draws.delete(d); this.gone.push(d); }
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
