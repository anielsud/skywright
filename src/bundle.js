// What a vehicle is drawn from: pieces that share a material, their shapes in one set of arrays, so the renderer makes one
// drawable of them (acBatch.js: a vehicle's, each piece placed on its own; parkedBatch.js: the parked planes').
//  shapes  where each shape lies in the arrays: its first vertex and how many (vs, vc), its first index and how many (is, ic; none indexed: 0)
//  of      each piece's shape
//  at      each piece's matrix, 16 numbers
//  mask    the camera layers it's seen on
// Plain numbers, not an object of three's: nothing stands in a scene, the renderer's layers read it (gfx/layers/vehicle.js, airportArea.js).
import * as THREE from 'three';

const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export class Bundle {
  // geos: its shapes' geometries, all with the same attributes (materialMerge.js attrSig)
  constructor(material, geos, of, mask = 1) {
    this.material = material; this.of = of; this.mask = mask;
    this.at = new Float32Array(of.length * 16); for (let i = 0; i < of.length; i++) this.at.set(I4, i * 16);
    let nv = 0, ni = 0; this.shapes = geos.map((g) => { const s = { vs: nv, vc: g.attributes.position.count, is: ni, ic: g.index ? g.index.count : 0 }; nv += s.vc; ni += s.ic; return s; });
    this.own = geos.length > 1; this.geometry = this.own ? joined(geos, this.shapes, nv, ni) : geos[0]; // (one shape: its own arrays as they are)
  }
  // its pieces as ranges of the arrays, the first at row `base` of the renderer's table of parts
  ranges(base = 0) { return this.of.map((k, id) => ({ id, part: base + id, ...this.shapes[k] })); }
  // the box round a shape's vertices, into b
  box(k, b) { const { vs, vc } = this.shapes[k], P = this.geometry.attributes.position, p = P.array; b.makeEmpty(); for (let i = vs * 3, e = i + vc * 3; i < e; i += 3) { if (p[i] < b.min.x) b.min.x = p[i]; if (p[i] > b.max.x) b.max.x = p[i]; if (p[i + 1] < b.min.y) b.min.y = p[i + 1]; if (p[i + 1] > b.max.y) b.max.y = p[i + 1]; if (p[i + 2] < b.min.z) b.min.z = p[i + 2]; if (p[i + 2] > b.max.z) b.max.z = p[i + 2]; } return b; }
}
function joined(geos, shapes, nv, ni) {
  const out = new THREE.BufferGeometry(), A = geos[0].attributes;
  for (const k in A) { const a = A[k], z = a.itemSize, d = new a.array.constructor(nv * z); geos.forEach((g, i) => { const s = g.attributes[k].array, n = shapes[i].vc * z; d.set(s.length === n ? s : s.subarray(0, n), shapes[i].vs * z); }); out.setAttribute(k, new THREE.BufferAttribute(d, z, a.normalized)); }
  if (ni) { const d = new (nv > 65535 ? Uint32Array : Uint16Array)(ni); geos.forEach((g, i) => { const s = g.index.array, { vs, is, ic } = shapes[i]; for (let q = 0; q < ic; q++) d[is + q] = vs + s[q]; }); out.setIndex(new THREE.BufferAttribute(d, 1)); }
  return out;
}
