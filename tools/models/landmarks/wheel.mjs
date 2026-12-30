// The Wonder Wheel at Coney Island (1920): 45.7 m tall, sixteen spokes between two rims, twenty-four cars: eight white ones on the rim, sixteen red and blue that slide along curved rails between it and the hub as it turns
// (kern/sited.h places those); blue towers, its name in red neon at the hub. Its face looks at the sea, as in the photographs: the wheel's plane is across West 10th Street's direction.
import { Part, V, write, solid } from './kit.mjs';
export const HUB = 24, R = 20.6, ALONG = [0.893, -0.45], AXLE = [0.45, 0.893]; // (the hub's height, the rim, which way it goes across, the axle: x, z)
const GREEN = 0x3fae8f, RED = 0xd8382c, BLUE = 0x1f58b8, WHITE = 0xf2efe4;
// a place on the wheel as it stands: a round from straight right, r out, w along the axle; about its hub
const on = (a, r, w) => V(ALONG[0] * Math.cos(a) * r + AXLE[0] * w, Math.sin(a) * r, ALONG[1] * Math.cos(a) * r + AXLE[1] * w);
const at = (u, y, w) => V(ALONG[0] * u + AXLE[0] * w, y, ALONG[1] * u + AXLE[1] * w);
const TAU = Math.PI * 2;
function turning(level) {
  const P = new Part('PAINT', [0, 260, 900][level], [260, 900, 0][level], 'wheel'), D = 1.75, k = [1, 2.4, 6][level], N = 16;
  const ring = (r, w, c, side, n = 32) => P.line(Array.from({ length: n }, (_, i) => on((i / n) * TAU, r, side)), w * k, c, w * k, true);
  for (const s of level === 2 ? [0] : [-D, D]) {
    ring(R, 0.2, RED, s); if (level < 2) ring(R - 1.1, 0.13, RED, s); ring(13.4, 0.13, GREEN, s, 16); if (level < 2) { ring(8, 0.13, GREEN, s, 16); ring(2.2, 0.35, BLUE, s, 16); }
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, b = ((i + 1) / N) * TAU, m = (a + b) / 2; P.rod(on(a, 1.6, s * 1.3), on(a, R, s), 0.2 * k, RED); if (level === 2) continue;
      P.rod(on(a, 8, s), on(b, 13.4, s), 0.1 * k, GREEN); P.rod(on(b, 8, s), on(a, 13.4, s), 0.1 * k, GREEN); P.rod(on(a, 13.4, s), on(m, R, s), 0.11 * k, GREEN); P.rod(on(b, 13.4, s), on(m, R, s), 0.11 * k, GREEN);
      if (level) continue; P.rod(on(m, 2.2, s), on(m, 13.4, s), 0.1, GREEN);
      for (let j = 0; j < 4; j++) { const t = (j + 0.5) / 4, u = (j + 1) / 4, q = j / 4; P.rod(on(a + (b - a) * q, R, s), on(a + (b - a) * t, R - 1.1, s), 0.08, RED); P.rod(on(a + (b - a) * t, R - 1.1, s), on(a + (b - a) * u, R, s), 0.08, RED); } /* (the rim's own lattice) */
      /* the rail a sliding car runs on: out from the hub, bent round to the rim */
      const rail = Array.from({ length: 7 }, (_, j) => { const t = j / 6; return on(m - 0.13 + 0.26 * t * t * (3 - 2 * t), 10.6 + 7.4 * t, s * 0.8); }); P.line(rail, 0.12, WHITE);
    }
  }
  if (level < 2) for (let i = 0; i < N; i++) { const a = (i / N) * TAU; for (const r of level ? [R] : [R, R - 1.1, 13.4, 8]) P.rod(on(a, r, -D), on(a, r, D), 0.13 * k, r > 14 ? RED : GREEN); if (!level) { P.rod(on(a, R, -D), on(a + TAU / N, R, D), 0.08, GREEN); P.rod(on(a, 13.4, -D), on(a, R, D), 0.08, GREEN); } }
  return P;
}
// what glows as it goes round: tubes along the rims and the spokes, bulbs at the rim
function glowing(level) {
  const P = new Part('NEON', [0, 700][level], [700, 0][level], 'wheel'), w = [0.16, 0.9][level]; for (const s of level ? [0] : [-1.95, 1.95]) {
    P.line(Array.from({ length: 32 }, (_, i) => on((i / 32) * TAU, R + 0.15, s)), w, 0xff5a6e, w, true); for (let i = 0; i < 16; i++) P.rod(on((i / 16) * TAU, 3, s), on((i / 16) * TAU, R, s), w * 0.8, i % 2 ? 0x35ffb0 : 0xff4a3a);
    if (!level) for (let i = 0; i < 64; i++) P.rod(on((i / 64) * TAU, R + 0.2, s), on((i / 64) * TAU, R + 0.55, s), 0.3, 0xfff0c8);
  } return P;
}
function standing(level) {
  const P = new Part('PAINT', [0, 300, 900][level], [300, 900, 0][level]), k = [1, 1.8, 4][level]; for (const s of level === 2 ? [0] : [-1, 1]) {
    const w = s * 3.3, L = [[-9, 0], [9, 0], [-3.4, 0], [3.4, 0]], foot = (u, t, f = 1) => at(u * (1 - t) + Math.sign(u) * 0.7 * t, -1.2 + (HUB + 1.2) * t, w * (1 + (1 - t) * 0.45 * f)); for (const [u] of L) P.rod(foot(u, 0), foot(u, 1), 0.5 * k, BLUE);
    if (level === 2) continue; const T = level ? [0.2, 0.5, 0.8] : [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.92]; T.forEach((t, i) => { P.rod(foot(-9, t), foot(9, t), 0.25 * k, BLUE); const n = T[i + 1]; if (!n) return; for (const [a, b] of [[-9, -3.4], [3.4, 9]]) { P.rod(foot(a, t), foot(b, n), 0.16 * k, BLUE); P.rod(foot(b, t), foot(a, n), 0.16 * k, BLUE); } });
    P.rod(at(-1.6, HUB, w), at(1.6, HUB, w), 1.2, BLUE, 1.5);
  }
  P.rod(at(0, HUB, -3.6), at(0, HUB, 3.6), 1.1 * (level === 2 ? 2 : 1), BLUE); if (level < 2) { /* the platform you board from, its roof, its fence */
    const u = ALONG; P.box(0, 0, ...u, 11, 5.2, -1, 1.1, 0xd9a92a, 0x8a8680); P.box(0, 0, ...u, 4.2, 6.4, 4.1, 4.5, 0xe8c23a, 0xe04a34, true); for (const a of [-3.8, 3.8]) for (const b of [-6, 6]) P.rod(at(a, 1, b), at(a, 4.2, b), 0.3, WHITE); if (!level) for (const b of [-5.1, 5.1]) { P.rod(at(-11, 2.1, b), at(11, 2.1, b), 0.12, BLUE); for (let a = -11; a <= 11; a += 2.2) P.rod(at(a, 1.1, b), at(a, 2.1, b), 0.1, BLUE); } }
  return P;
}
// its name, to the sea and to the land: a frame, then the tubes
// the dark boards behind the names, so that one side's isn't seen through the other's
function boards() { const P = new Part('PAINT', 0, 1600); for (const s of [-1, 1]) { P.box(AXLE[0] * s * 4.25, AXLE[1] * s * 4.25, ...ALONG, 7.9, 0.08, HUB - 3.3, HUB + 3.6, 0x16305e); P.box(AXLE[0] * s * 6.25, AXLE[1] * s * 6.25, ...ALONG, 5, 0.08, 4.9, 9.6, 0x16305e); } return P; }
function sign() {
  const P = new Part('NEON', 0, 1600); for (const s of [-1, 1]) for (const [word, y] of [['WONDER', HUB + 0.5], ['WHEEL', HUB - 2.7]]) write(P, word, at(0, y, s * 4.6), V(ALONG[0] * s, 0, ALONG[1] * s), 2.5, 0.34, 0xff3a30, { wide: 0.72, gap: 0.3 });
  for (const s of [-1, 1]) write(P, 'WONDER', at(0, 7.6, s * 6.5), V(ALONG[0] * s, 0, ALONG[1] * s), 1.5, 0.22, 0xff4a30), write(P, 'WHEEL', at(0, 5.4, s * 6.5), V(ALONG[0] * s, 0, ALONG[1] * s), 1.5, 0.22, 0xff4a30); return P;
}
// a car, hung from its own top (0, 0, 0): a cage with a solid lower half
function car(paint, trim) {
  const P = new Part('PAINT', 0, 1500, 'car'), b = [...ALONG]; P.box(0, 0, ...b, 1.15, 1.05, -2.5, -1.45, paint, trim, true); P.box(0, 0, ...b, 1.25, 1.15, -0.35, -0.15, paint, paint, true); P.box(0, 0, ...b, 1.17, 1.07, -1.75, -1.45, trim, trim);
  const p = (a, c, y) => V(b[0] * a - b[1] * c, y, b[1] * a + b[0] * c); for (const a of [-1.1, 0, 1.1]) for (const c of [-1, 1]) P.rod(p(a, c, -1.45), p(a, c, -0.3), 0.1, paint); P.rod(p(0, -0.9, 0), p(0, 0.9, 0), 0.16, 0x4a4e54); P.rod(p(0, 0, 0), p(0, 0, -0.3), 0.16, 0x4a4e54); return P;
}
export default function wheel() {
  const cars = [car(0xf0ede2, 0xb8c4c8), car(0xc8281e, 0xf0b820), car(0x1c4fb0, 0xf0b820)];
  const solids = []; for (let k = 0; k < 9; k++) { const u = ((k + 0.5) / 9) * 2 * R - R, h = Math.sqrt(R * R - u * u); solids.push(solid(ALONG[0] * u, ALONG[1] * u, ...ALONG, R / 9, 2.3, Math.max(0, HUB - h), HUB + h + 1)); } solids.push(solid(0, 0, ...ALONG, 5, 4.6, -1, HUB + 3), solid(0, 0, ...ALONG, 11, 5.4, -1, 1.2));
  return { parts: [turning(0), turning(1), turning(2), glowing(0), glowing(1), standing(0), standing(1), standing(2), sign(), boards(), ...cars].map((p) => p.model()), solids, hub: [0, HUB, 0], axle: [AXLE[0], AXLE[1]], along: [...ALONG], rim: R };
}
