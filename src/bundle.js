// What a vehicle is drawn from: pieces that share a material, their shapes in one set of arrays, so the renderer makes one
// drawable of them (acBatch.js: a vehicle's, each piece placed on its own; parkedBatch.js: the parked planes').
//  shapes  where each shape lies in the arrays: its first vertex and how many (vs, vc), its first index and how many (is, ic)
//  of      each piece's shape
//  at      each piece's matrix, 16 numbers
//  mask    the camera layers it's seen on
// Plain numbers, not an object of three's: nothing stands in a scene, the renderer's layers read it (gfx/layers/vehicle.js, airportArea.js).
import { gather } from './gather.js';

const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export class Bundle {
  // shapes: as gather.js has them, all with the same attributes (materialMerge.js attrSig)
  constructor(material, shapes, of, mask = 1) {
    this.material = material; this.of = of; this.mask = mask;
    this.at = new Float32Array(of.length * 16); for (let i = 0; i < of.length; i++) this.at.set(I4, i * 16);
    const G = gather(shapes); this.geometry = G.geometry; this.shapes = G.shapes; this.own = !G.lent;
  }
  // its pieces as ranges of the arrays, the first at row `base` of the renderer's table of parts
  ranges(base = 0) { return this.of.map((k, id) => ({ id, part: base + id, ...this.shapes[k] })); }
  // the box round a shape's vertices, into b
  box(k, b) { const { vs, vc } = this.shapes[k], P = this.geometry.attributes.position, p = P.array; b.makeEmpty(); for (let i = vs * 3, e = i + vc * 3; i < e; i += 3) { if (p[i] < b.min.x) b.min.x = p[i]; if (p[i] > b.max.x) b.max.x = p[i]; if (p[i + 1] < b.min.y) b.min.y = p[i + 1]; if (p[i + 1] > b.max.y) b.max.y = p[i + 1]; if (p[i + 2] < b.min.z) b.min.z = p[i + 2]; if (p[i + 2] > b.max.z) b.max.z = p[i + 2]; } return b; }
}
