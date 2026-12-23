// Test reference: the ground's drawing before kern/land.h (src/gfx/layers/groundKit.js terrainNeed; layout.js Sink's holding of a
// chunk's first drawing and of what it takes the place of), as it was in JavaScript.
import { TUBES } from '../../../src/shaders.js';
const NEED = { T: 1, R: 2, S: 4, E: 8, C: 16 }, NT = NEED.T, NE = NEED.E, NC = NEED.C;
// the features a terrain drawable needs: U, its material's uniforms (a three material's userData.U, or a tile's stand-in);
// b, its world box [x0, y0, z0, x1, y1, z1]. Each test is the fragment program's own condition taken over the box
export function terrainNeed(U, b) {
  let n = 0; const tb = TUBES.tubeBox.value, ty = TUBES.tubeY.value;
  if (TUBES.tubeN.value > 0 && b[0] < tb.z && b[3] > tb.x && b[2] < tb.w && b[5] > tb.y && b[1] < ty.y && b[4] > ty.x) n |= NT;
  if ((U.rockK?.value?.w ?? 0) > 0) n |= NEED.R;
  if ((U.shadowOn?.value ?? 0) > 0) n |= NEED.S;
  const s = U.satHiR?.value; /* (satColor: satHi alone where e >= 0.01, its uv 1% inside every edge) */
  if (!s || !(s.z > 0) || b[0] < s.x + 0.01 / s.z || b[3] > s.x + 0.99 / s.z || b[2] < s.y + 0.01 / s.z || b[5] > s.y + 0.99 / s.z) n |= NE;
  const c = U.coverR?.value; if (c && c.z > 0 && b[0] < c.x + 1 / c.z && b[3] > c.x && b[2] < c.y + 1 / c.z && b[5] > c.y) n |= NC;
  return n;
}
