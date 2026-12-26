// A city as the checks look at it. known: what its builds counted (kern/cityStream.h csRead), by the names the JavaScript had them under; oldCity: the JavaScript's own city
// (ref/realCity.js) on the same World, for the checks that read its meshes, tiles and lines, or feed the builder itself. Nothing holds it to the C++ city any more: what is checked through it is checked of this copy
import { WorldK } from '../../src/worldK.js';
import { FACADE_CUT } from '../../src/cityBuild.js';
export const RS = ['flat', 'tanks', 'bulkheads', 'plant', 'units', 'hatches', 'cake', 'screen', 'copper', 'flood', 'crownBox', 'rParapet', 'rCornice', 'rBracket', 'rLedge', 'rSill', 'rSign', 'rAwning', 'rCanopy', 'rBulk', 'rCrown', 'rStoop', 'rEscape', 'rEscBox', 'rTower'];
export function known(C) {
  if (!C.read) return { setbacks: C.setbacks, footStats: C.footStats, roofStats: C.roofStats, gf: C.gf, grounded: C.grounded, nested: C.nested, kiosks: C.kiosks, passages: C.passages, ovStats: C.ovStats, made: C.furnMade };
  const s = C.read(1), r = C.read(2), of = (L, n) => Array.from({ length: L.length / n }, (_, k) => [...L.slice(k * n, k * n + n)]), c = C.read(0);
  return { setbacks: { cut: s[0], dropped: s[1], through: s[2], ms: C.msTall }, footStats: C.footStats, roofStats: { ...Object.fromEntries(RS.map((k, i) => [k, r[i]])), cells: Object.fromEntries([...C.read(3)].map((n, k) => [k, n]).filter(([, n]) => n)), cols: new Set(C.read(9)) }, gf: { front: s[10], ground: s[11], parts: s[12], miss: of(C.read(6), 4) }, grounded: s[7], nested: s[8], kiosks: s[9], passages: of(C.read(7), 3), ovStats: { used: s[13], miss: s[14], left: s[15] }, made: { box: c[24], tank: c[25] } };
}
// every tile's building lines in (its irregular buildings' boxes are worked out against them: src/realCity.js lazyBoxes)
export async function lined(C) { for (const k of C.tiles.values()) for (let n = 0; !C.linesOf(k); n++) { if (n > 5000) throw new Error(`the lines about tile ${k} never came`); await new Promise((f) => setTimeout(f, 1)); } }
const made = new WeakMap(), own = (value) => ({ value, writable: true, configurable: true });
export async function oldCity(W, composed = false) {
  let C = made.get(W); if (C) return C; const { CityScenery } = await import('./ref/realCity.js'), cut = FACADE_CUT.on, w = Object.create(W, { later: own([]), startAt: own(null), destruct: own(null) }), yields = W.layout?.yieldFar; if (composed) FACADE_CUT.on = false;
  try { C = new CityScenery(w, W.real, W.group); } finally { FACADE_CUT.on = cut; if (W.layout) W.layout.yieldFar = yields; } made.set(W, C); WorldK.of(W).ends.add(() => { made.delete(W); C.free(); }); return C;
}
// a low tile (its number in city.bin) brought in by flying to it, and let go of by flying off: the middle of it, and whether it is in
export const middle = (C, k) => { const H = C.city.hdr, t = H.tiles[k]; return [H.x0 + (t[0] + 0.5) * H.tile, H.z0 + (t[1] + 0.5) * H.tile]; };
export const isIn = (C, k) => !!C.read(17, k)[0];
export function bring(C, k, stepping) { const [x, z] = middle(C, k); stepping(() => { for (let n = 0; !isIn(C, k); n++) { if (n > 3000) throw new Error(`tile ${k} never came in`); C.update(1 / 60, { x, y: 60, z }); } }); }
export function away(C, stepping) { stepping(() => { for (let n = 0; n < 4; n++) C.update(1 / 60, { x: 4e5, y: 60, z: 4e5 }); }); }
