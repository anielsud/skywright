// The plants kept as models (assets/models/plants.bin.gz, opened as partModels.js has it; made by tools/models/plants.mjs): each real place's trees, bushes, logs
// and stones, and the grass round the camera, as the renderer takes them: nothing is worked out here, its arrays are handed on. Unpacked a place and a form at a time.
//   Header: plants: { place: [{ at: its group in floraBiome.js, v: which of the group's variants, name, sp, age, H: height, R: crown, sway, rock, small, hit, forms: { plain, lean, 1, 2, 3 } }] }, cover: { grass, flower, scrub, fern }
//   A form: { n: corners, idx, pos, uv, nor, col, wind: arrays by number, wide: its uv as f32 (a stone's), box: [least x y z, most x y z], ball: [x, y, z, radius] }
import { loadModels } from './partModels.js';

let FILE = null, coming = null;
export const plantsReady = () => (coming ||= (async () => { FILE = await loadModels('plants'); })().catch((e) => { coming = null; throw e; })); /* (failed: asked for again next time) */
plantsReady().catch((e) => console.warn(e));
const file = () => { if (!FILE) throw new Error('assets/models/plants.bin.gz is not here yet (plantsReady)'); return FILE; };
/* a form; mesh(): what gfx.createMesh is given (its arrays new each time: the renderer keeps its own copy) */
class Form {
  constructor(d) { this.d = d; this.tris = d.tris; }
  get ball() { return this.d.ball; }
  mesh() {
    const { d } = this, F = file(), a = (k) => F.array(d[k]), b = d.box;
    return { vertexCount: d.n, indexCount: d.tris * 3, indexType: 'u16', indices: a('idx'), buffers: [a('pos'), a('uv'), a('nor'), a('col'), a('wind')],
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, d.wide ? { slot: 'uv0', type: 'f32x2', buffer: 1, stride: 8 } : { slot: 'uv0', type: 'u16x2', normalized: true, buffer: 1, stride: 4 },
        { slot: 'custom0', type: 'i8x4', normalized: true, buffer: 2, stride: 4 }, { slot: 'custom1', type: 'f16x4', buffer: 3, stride: 8 }, { slot: 'custom2', type: 'u8x4', normalized: true, buffer: 4, stride: 4 }],
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] } };
  }
}
// variant v of group `at` of a place's plants, at quality q (0 Low - 3 Ultra): what it is, near: what's drawn by the camera, far: farther off, and its picture (the same at Low, and a stone's)
export function plantModel(place, at, v, q) {
  const P = file().H.plants[place]?.find((p) => p.at === at && p.v === v); if (!P) throw new Error(`no plant ${at}, ${v} of ${place} in assets/models/plants.bin.gz (tools/models/bake.mjs)`);
  const { forms: D, ...is } = P, plain = new Form(D.plain), near = q && !P.rock ? new Form(D[q]) : plain;
  return { ...is, near, far: q && D.lean ? new Form(D.lean) : plain };
}
export const coverForms = (desert) => ['grass', desert ? 'scrub' : 'flower', 'fern'].map((k) => new Form(file().H.cover[k]));
