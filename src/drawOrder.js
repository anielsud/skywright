// The ground drawn after what stands on it (#480 ground pixels). The opaque draws are sorted by shader program (main.js
// setOpaqueSort, #474), which put the ground (the layout's surfaces, today's roads, the terrain and its patch, the far
// tiles) before most buildings: every ground pixel a building then covered was shaded twice. Counted with a fragment
// counter low over Manhattan (NYC Low, 380-600 m): the layout's ground shaded 0.60-0.66 fragments a screen pixel where
// only 0.03-0.16 stay visible. Drawn after the opaque world (and before the sky, renderOrder 1e4), the depth test skips
// the ground hidden behind buildings, far city, trees and the plane. Within the ground the order is unchanged.
// A root marked here (World: its ground groups) puts all of its meshes, present and future, late.
// The water (#480 water) just before the ground: drawn after the opaque world, the depth test skips the water hidden
// behind buildings (its shader runs on every pixel of the sea plane otherwise, land included, to find it's dry there);
// drawn before the ground, the ground under the water is skipped (the layout's own water was drawn after its ground:
// in the harbour 0.4 fragments a screen pixel of the layout's ground shaded and then covered).
// A marked object's nearest marked ancestor (or itself) gives the rank.
const roots = new WeakMap(), rank = new WeakMap();
export const LATE = 0.5; // (between renderOrder 0, the default, and 1: things given an order of their own keep it)
export const WATER_ORDER = 0.4;
export function drawLate(o, r = LATE) { if (o) roots.set(o, r); return o; }
// an opaque render item's order (three's renderOrder unless 0; then LATE under a marked root): main.js's sort
export function orderOf(item) {
  if (item.renderOrder) return item.renderOrder;
  const o = item.object; let r = rank.get(o);
  if (r === undefined) { r = 0; for (let p = o; p; p = p.parent) if (roots.has(p)) { r = roots.get(p); break; } rank.set(o, r); }
  return r;
}
