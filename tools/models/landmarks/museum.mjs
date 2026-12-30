// The Guggenheim Museum on Fifth Avenue (1959, Frank Lloyd Wright): its outline from OpenStreetMap, its heights and shapes from photographs. The great spiral, wider as it rises, on a long low band along the avenue; the small round house at the other
// end of that; the plain stone slab of 1992 behind. Its middle here is the spiral's: x, z of the outline are from there.
import { Part, V, write, solid } from './kit.mjs';
const WHITE = 0xe9e4d8, SHADE = 0x9d998f, DARK = 0x1d2126, ROOF = 0xb4afa4, STONE = 0xcdc3b0, S = [0.0597, 0.998], W = [-0.998, 0.0597]; // (along the avenue to the south; out to it)
// the outline, round by the avenue (OpenStreetMap way 170149134), about (-6154, 3109.5)
const OUTLINE = [[-17.75, -40.78], [-16.83, -25.38], [-15.94, -11.28], [-17.7, -8.33], [-18.57, -6.21], [-19.18, -4.01], [-19.54, -1.75], [-19.63, 0.53], [-19.47, 2.82], [-18.72, 6.17], [-17.91, 8.31], [-18.73, 10.16], [-18.6, 10.86], [-17.5, 13.52], [-15.58, 15.65], [-13.07, 17.02], [-8.5, 17.32], [-5.46, 18.48], [-2.28, 19.14], [-0.12, 19.23], [15.86, 18.47], [16.7, 17.68], [17.2, 7], [1.5, 7], [1.5, -12.3], [1.38, -41.95]];
const BASE = 9.4, TOP = 27.6, TURN = 4.55, BAND = 3.7, wide = (y) => 15.4 + ((y - BASE) / (TOP - BASE)) * 3.9;
function near() {
  const P = new Part('BRIGHT'), out = (a, b, y = 0) => V(W[0] * a + S[0] * b, y, W[1] * a + S[1] * b);
  /* the ground floor, set back in the dark under the band; the band; its walls at the ground by the avenue */
  P.slab(OUTLINE.map(([x, z]) => [x * 0.9 + 0.6, z * 0.93]), -1.5, 4.4, 0x4a4d50, SHADE); P.slab(OUTLINE, 4.4, BASE + 0.6, WHITE, ROOF, SHADE); { const a = out(20.6, 21), b = out(20.6, -42); a.y = b.y = -0.7; P.rod(a, b, 0.5, WHITE, 3.4); }
  for (const [u, v] of [[14.5, -30], [15.5, -16], [15.8, 10], [6, 17]]) P.lathe(W[0] * u + S[0] * v, W[1] * u + S[1] * v, [[1, -1], [1, 4.5]], 14, WHITE);
  /* the spiral: one band that climbs as it goes round, cut level at its foot and its top, and the dark glass behind the gaps */
  const N = 72, R = (y) => wide(Math.max(BASE, Math.min(TOP, y))), p = (t, y, d = 0) => V(Math.cos(t) * (R(y) - d), y, Math.sin(t) * (R(y) - d)), clamp = (y) => Math.max(BASE, Math.min(TOP, y));
  P.lathe(0, 0, [[wide(BASE) - 1.5, BASE], [wide(TOP) - 1.5, TOP - 0.8]], N, DARK);
  for (let k = -1; k < 5; k++) for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2, foot = (t) => BASE - 0.6 + TURN * (k + t / (Math.PI * 2)), last = (t) => foot(t) + BAND, top = (t) => (foot(t) + TURN > TOP - 1.6 ? TOP : last(t)), a0 = clamp(foot(a)), a1 = clamp(top(a)), b0 = clamp(foot(b)), b1 = clamp(top(b)); if (a1 - a0 < 0.02 && b1 - b0 < 0.02) continue;
    const n = (t) => V(Math.cos(t), -0.2, Math.sin(t)).normalize(); P.tri(p(a, a0), p(b, b1), p(b, b0), WHITE, n(a), n(b), n(b)); P.tri(p(a, a0), p(a, a1), p(b, b1), WHITE, n(a), n(a), n(b)); P.quad(p(b, b0), p(b, b0, 1.6), p(a, a0, 1.6), p(a, a0), SHADE); P.quad(p(a, a1), p(a, a1, 1.6), p(b, b1, 1.6), p(b, b1), WHITE);
  }
  P.lathe(0, 0, [[wide(TOP) - 1.6, TOP], [wide(TOP) - 1.6, TOP - 1], [11, TOP - 0.9]], N, [WHITE, ROOF]); /* its roof behind a parapet, the glass dome and its twelve ribs */
  P.lathe(0, 0, [[11, TOP - 0.9], [11, TOP + 0.2], [7.5, TOP + 1.9], [2.5, TOP + 2.7], [0, TOP + 2.8]], 48, [WHITE, 0x7d97a6, 0x88a2b0, 0x93acb8]); for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, q = (r, y) => V(Math.cos(a) * r, y, Math.sin(a) * r); P.line([q(11, TOP + 0.3), q(7.5, TOP + 2), q(2.5, TOP + 2.8)], 0.35, WHITE); }
  /* the small round house: a drum, glass, a great square plate with its corners cut, glass, a dark roof */
  const mx = -8.2, mz = -30.6; P.lathe(mx, mz, [[8.6, BASE], [8.6, 13]], 40, WHITE); P.lathe(mx, mz, [[7.9, 13], [7.9, 14.3]], 40, 0x33424c); P.lathe(mx, mz, [[8.6, 13], [7.9, 13]], 40, WHITE);
  { const h = 9.9, c = 3.4, L = [[h, h - c], [h - c, h], [c - h, h], [-h, h - c], [-h, c - h], [c - h, -h], [h - c, -h], [h, c - h]].map(([a, b]) => [mx + W[0] * a + S[0] * b, mz + W[1] * a + S[1] * b]); P.slab(L, 14.3, 16.7, WHITE, ROOF, SHADE); }
  P.lathe(mx, mz, [[7.2, 16.7], [7.2, 18.1]], 40, 0x33424c); P.lathe(mx, mz, [[7.2, 18], [8.9, 18.1], [8.7, 18.9], [3, 19.9], [0, 20]], 40, [0x2f3a38, 0x2f3a38, 0x46524e, 0x46524e]);
  /* the slab behind, in pale stone with its joints and its row of slots; the stairs' round tower where it meets the spiral */
  const bx = 7.2, bz = -27, box = (u, v, hl, hw, y0, y1, side, top) => P.box(u, v, ...S, hl, hw, y0, y1, side, top); box(bx, bz, 15.3, 5.8, -1.5, 41.2, STONE, 0x9a948a); box(17, 5.4, 9.6, 2.8, -1.5, 30, WHITE, ROOF); P.lathe(9, -12.6, [[4, 4], [4, 31], [0, 31]], 28, [WHITE, ROOF]);
  const face = (v, y, o = 0) => V(bx + W[0] * (5.84 + o) + S[0] * v, y, bz + W[1] * (5.84 + o) + S[1] * v); for (let y = 12; y < 41; y += 3.6) P.rod(face(-15.2, y), face(15.2, y), 0.07, 0xa89e8c); for (let v = -12; v < 14; v += 4) P.rod(face(v, 10), face(v, 41), 0.07, 0xa89e8c); for (let k = 0; k < 5; k++) P.rod(face(-3, 23 + k * 2.6), face(9, 23 + k * 2.6), 0.5, 0x23282c, 0.55);
  /* its name along the band */
  { const x = OUTLINE[1], q = OUTLINE[0], m = V((x[0] + q[0]) / 2 - 0.12, 5.3, (x[1] + q[1]) / 2); write(P, 'GUGGENHEIM MUSEUM', m, V(x[0] - q[0], 0, x[1] - q[1]).normalize(), 0.75, 0.13, 0x3a3a3a, { wide: 0.6, gap: 0.45 }); }
  return P;
}
export default function museum() {
  const solids = []; for (const t of [0, Math.PI / 4]) for (const [r, y0, y1] of [[16.4, 4, 18], [18, 18, TOP + 0.3]]) solids.push(solid(0, 0, Math.cos(t), Math.sin(t), r * 0.92, r * 0.92, y0, y1)); solids.push(solid(-8, -14, ...S, 28, 9.8, -1, BASE + 0.6), solid(-1, 3, ...S, 16, 18, -1, BASE + 0.6), solid(-8.2, -30.6, ...S, 8.6, 8.6, BASE, 19.5), solid(7.2, -27, ...S, 15.3, 5.8, -1, 41.2), solid(17, 5.4, ...S, 9.6, 2.8, -1, 30), solid(0, 0, 1, 0, 9, 9, TOP, TOP + 2.8));
  return { parts: [near().model()], solids };
}
