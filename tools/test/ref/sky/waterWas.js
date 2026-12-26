// A World's water as the JavaScript kept it (World.waterU, shoreWater; shaders.js waterValues, world.js buildWater, tiles.js seaFloor, farfield.js), read from where the C++ has it now
// (kern/waters.h WaterBed, kern/farWater.h): what the old layer beside the new (sky/water.js) and the old load beside the new (loadk.js) ask for. A value is what lies there when it is asked.
import * as THREE from 'three';
import { noWorld } from '../../../../src/worldK.js';
const heap = () => noWorld().E.memory.buffer;
// (the bed's doubles by name, then its addresses: kern/waters.h)
export const BED = { half: 0, step: 1, cells: 2, deep: 3, shallow: 6, sand: 9, foam: 12, reef: 13 };
export const bedOf = (W) => { const p = W.water.p, d = new Float64Array(heap(), p, 14), [waves, depth, shore, ix] = new Uint32Array(heap(), p + 112, 4), [nv, ni] = new Int32Array(heap(), p + 128, 2); return { d, waves, depth, shore, ix, nv, ni }; };
export const farOf = (p) => { const b = heap(), [sea] = new Uint32Array(b, p, 1), [x, z, span] = new Float64Array(b, p + 8, 3), [side, seaVer, mask] = new Int32Array(b, p + 32, 3), [T] = new Float64Array(b, p + 48, 1), [i, j, M, maskVer] = new Int32Array(b, p + 56, 4); return { sea, x, z, span, side, seaVer, mask: mask >>> 0, T, i, j, M, maskVer }; };
export function waterWas(W) {
  const live = (get) => Object.defineProperty({}, 'value', { get, enumerable: true }), bed = () => bedOf(W), at = () => (W.tiles?.water ? farOf(W.tiles.water) : null), kept = {}, colour = (k) => live(() => new THREE.Color(...bed().d.subarray(BED[k], BED[k] + 3)));
  // a picture the game wrote again now and then: the same one, its version moved
  const picture = (k, ver, side, from, T, a = at()) => { if (!a || !a[ver]) return null; const t = (kept[k] ||= { version: 0, isTexture: true, image: { data: null, width: a[side], height: a[side] } }); if (t.version !== a[ver]) { t.version = a[ver]; t.image.data = new T(heap(), a[from], a[side] ** 2).slice(); } return t; };
  const b = bed(), n = b.d[2] + 1, fine = { isTexture: true, version: 1, image: { data: new Float32Array(heap(), b.depth, n * n).slice(), width: n, height: n } }, nrm = { isTexture: true, version: 1, image: { width: 256, height: 256, data: new Uint8Array(heap(), b.waves, 256 * 256 * 4).slice() } };
  return { U: { fineTex: { value: fine }, nrm: { value: nrm }, fineGrid: live(() => { const { d } = bed(); return new THREE.Vector4(-d[0], -d[0], 1 / d[1], d[2]); }), deepCol: colour('deep'), shallowCol: colour('shallow'), sandCol: colour('sand'), foamAmt: live(() => bed().d[BED.foam]), reef: live(() => bed().d[BED.reef]),
    outerTex: live(() => picture('sea', 'seaVer', 'side', 'sea', Uint16Array)), outerOrigin: live(() => { const a = at(); return new THREE.Vector2(a?.x || 0, a?.z || 0); }), outerSize: live(() => at()?.span ?? 1),
    farMask: live(() => picture('mask', 'maskVer', 'M', 'mask', Uint8Array)), farMaskOrigin: live(() => { const a = at(); return new THREE.Vector2(a?.i || 0, a?.j || 0); }), farMaskSize: live(() => at()?.M || 0), farCell: live(() => at()?.T ?? 1) },
  shore: b.ni ? { pos: new Float32Array(heap(), b.shore, b.nv * 3).slice(), index: new Uint32Array(heap(), b.ix, b.ni).slice() } : null };
}
// the outer tiles' maps, as OuterK handed them over (tiles.js, farfield.js): into out; its corner and side; its corner's square, if it has changed
export const seaOf = (K, out) => { const a = farOf(K.water); out.set(new Uint16Array(heap(), a.sea, out.length)); return [a.x, a.z, a.span]; };
export const maskOf = (K, out) => { const at = K.mask(); if (at) out.set(new Uint8Array(heap(), farOf(K.water).mask, out.length)); return at; };
// the streams' or the falls' arrays (kern/waters.h Spilt)
export const spilt = (o) => { const b = heap(), [pos, st, more, ix] = new Uint32Array(b, o.p, 4), [nv, nMore, ni, nRiver] = new Int32Array(b, o.p + 16, 4), f = (p, n) => new Float32Array(b, p, n).slice(); return { pos: f(pos, nv * 3), st: f(st, nv * 4), more: f(more, nMore), index: new Uint32Array(b, ix, ni).slice(), nRiver, nAll: ni }; };
