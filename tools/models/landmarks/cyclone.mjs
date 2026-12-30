// The Coney Island Cyclone (1927), on its lot along West 10th Street: its two rounds of track in plan from OpenStreetMap (ways 376073239 and 656566282, run one after the other), its hills by hand from photographs and what is written of it (26 m to
// the sign over the lift, a first drop of 58 degrees, a turn of two levels at the sea end). White steel lattice, a dark wooden track with red rails, its name over the top of the lift. A train goes round it (kern/sited.h): `run`: every so many metres of
// the track, where it is; `clock`: how far along it is, every STEP seconds.
import { Part, V, write, solid } from './kit.mjs';
export const MID = [4781, 3590]; // (what kern/places.h has it at, less the thousands of z: x, z here are from there)
const A = [[4778.78, 3574.17, 13.5], [4783.39, 3581.98], [4788.14, 3592.78, 23], [4789.6, 3600.01, 24.6], [4792.4, 3618.7, 4], [4795.7, 3640.67], [4798.38, 3647.95, 17.5], [4800.56, 3650.59], [4804.11, 3652.64], [4809.41, 3653.87, 18.2], [4813.98, 3652.89], [4817.36, 3649.98], [4819.19, 3645.23], [4818.53, 3640.56, 17], [4816.91, 3636.9], [4802.71, 3618.65], [4799.33, 3613.03, 3.2], [4792.19, 3597.98], [4784, 3580.3, 14.5], [4773, 3556.6, 3.4], [4761.44, 3531.72, 12.4], [4757.75, 3528.15], [4754.38, 3527.45, 12.8], [4750.67, 3528.56], [4747.68, 3531.23], [4746.65, 3533.62], [4746.68, 3537.07, 12], [4746.97, 3539.03], [4752.55, 3549.26], [4755.3, 3552.79], [4761.65, 3559.76, 3.4]];
const B = [[4777.81, 3576.25], [4783.53, 3588.17], [4785.82, 3594.62, 11.4], [4786.71, 3603.28], [4787.4, 3614.6, 4.6], [4787.91, 3622.03], [4788.34, 3624.84], [4790.16, 3627.96, 9.2], [4792.67, 3630.28], [4796.28, 3631.37, 9.6], [4799.97, 3630.66], [4803.69, 3627.67, 8.8], [4805.18, 3623.67], [4804.54, 3618.59], [4801.47, 3611.55], [4793, 3593.7, 2.8], [4782, 3570.6, 7.6], [4771, 3547.5, 2.6], [4762.88, 3530.41, 5.8], [4759.1, 3526.9], [4755.31, 3525.53, 5.6], [4750.44, 3526.7], [4746.72, 3528.63], [4744.6, 3531.83], [4743.9, 3536.68, 3], [4745.38, 3540.55, 2.6], [4762, 3557.3, 5]];
const WHITE = 0xe6e4dc, WOOD = 0x4a3a2c, RED = 0xc0362c, STEPS = 2, STEP = 0.5;
// the track, a point every STEPS m: round the corners smoothly (a Catmull-Rom curve in plan), over the hills with no kink at a crest or a dip (a monotone one through the heights that are given)
function track() {
  const K = [...A, ...B].map(([x, z, y]) => ({ x: x - MID[0], z: z - MID[1], y })), n = K.length, fine = [], sub = 24, at = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); let s = 0;
  for (let k = 0; k < n; k++) for (let j = 0; j < sub; j++) { const [p, q, r, e] = [-1, 0, 1, 2].map((o) => K[(k + o + n) % n]), t = j / sub, g = { x: at(p.x, q.x, r.x, e.x, t), z: at(p.z, q.z, r.z, e.z, t) }, was = fine[fine.length - 1]; if (was) s += Math.hypot(g.x - was.x, g.z - was.z); g.s = s; if (!j) K[k].s = s; fine.push(g); }
  const all = s + Math.hypot(fine[0].x - fine[fine.length - 1].x, fine[0].z - fine[fine.length - 1].z), H = K.filter((k) => k.y !== undefined), m = H.length, gap = (k) => (H[(k + 1) % m].s - H[k].s + all) % all, rise = (k) => (H[(k + 1) % m].y - H[k].y) / gap(k), lean = H.map((_, k) => { const a = rise((k + m - 1) % m), b = rise(k); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  const high = (q) => { let k = m - 1; for (let i = 0; i < m; i++) if (H[i].s <= q) k = i; const L = gap(k), t = ((q - H[k].s + all) % all) / L, a = H[k].y, b = H[(k + 1) % m].y, u = t * t, w = u * t; return (2 * w - 3 * u + 1) * a + (w - 2 * u + t) * L * lean[k] + (3 * u - 2 * w) * b + (w - u) * L * lean[(k + 1) % m]; };
  const N = Math.round(all / STEPS), P = []; let i = 0; for (let k = 0; k < N; k++) { const q = (k / N) * all; while (i + 1 < fine.length && fine[i + 1].s <= q) i++; const a = fine[i], b = fine[(i + 1) % fine.length], L = (b.s - a.s + all) % all || 1, t = (q - a.s) / L; P.push(V(a.x + (b.x - a.x) * t, high(q), a.z + (b.z - a.z) * t)); } return P;
}
// each point's way along, across (leaning into the turn)
function frames(P) {
  const n = P.length; return P.map((p, k) => { const a = P[(k + n - 1) % n], b = P[(k + 1) % n], f = b.clone().sub(a).normalize(), flat = V(f.x, 0, f.z).normalize(), w = P[(k + n - 3) % n], v = P[(k + 3) % n], turn = V(p.x - w.x, 0, p.z - w.z).normalize().cross(V(v.x - p.x, 0, v.z - p.z).normalize()).y / (3 * STEPS), bank = Math.max(-0.42, Math.min(0.42, turn * 5)), side = V(-flat.z, 0, flat.x); return { p, f, flat, side, lean: side.clone().multiplyScalar(Math.cos(bank)).add(V(0, Math.sin(bank), 0)) }; });
}
function lattice(F, level) {
  const P = new Part('PAINT', [0, 220, 800][level], [220, 800, 0][level]), n = F.length, w = [0.17, 0.42, 1.3][level], step = [2, 4, 8][level], floor = [3.2, 5.5, 9][level], WIDE = 1.7, at = (g, s, y) => V(g.p.x + g.side.x * s * WIDE, y, g.p.z + g.side.z * s * WIDE), top = (g) => g.p.y - 0.35;
  for (let k = 0; k < n; k += step) {
    const g = F[k], h = F[(k + step) % n]; if (k + step > n + step / 2) break; for (const s of level === 2 ? [0] : [-1, 1]) {
      P.rod(at(g, s, -1), at(g, s, top(g)), w * 1.15, WHITE); for (let y = floor; y < top(g) + floor * 0.4; y += floor) { const a = Math.min(y, top(g)), b = Math.min(y, top(h)); P.rod(at(g, s, a), at(h, s, b), w * 0.8, WHITE); if ((k / step) % (level ? 1 : 2) === 0 && y <= top(g) && y <= top(h)) P.rod(at(g, s, y - floor), at(h, s, y), w * 0.7, WHITE); else if (level === 0 && y <= top(g) && y <= top(h)) P.rod(at(g, s, y), at(h, s, y - floor), w * 0.7, WHITE); }
    }
    if (level === 2) continue; for (let y = floor; y < top(g); y += floor) { P.rod(at(g, -1, y), at(g, 1, y), w * 0.8, WHITE); if (!level) P.rod(at(g, -1, y - floor), at(g, 1, y), w * 0.6, WHITE); }
    if (!level && top(g) > 9) for (const s of [-1, 1]) P.rod(at(g, s * 2.6, -1), at(g, s, top(g) * 0.62), w, WHITE); /* (the tall ones' props) */
  } return P;
}
function rails(F, level) {
  const P = new Part('PAINT', [0, 220, 800][level], [220, 800, 0][level]), n = F.length, j = [1, 2, 4][level], on = (g, s, y = 0) => g.p.clone().addScaledVector(g.lean, s).add(V(0, y, 0));
  for (let k = 0; k < n; k += j) {
    const g = F[k], h = F[(k + j) % n]; if (level) { P.rod(on(g, 0, -0.2), on(h, 0, -0.2), 2.4, WOOD, 0.35); if (level === 1) for (const s of [-1.5, 1.5]) P.rod(on(g, s, 0.8), on(h, s, 0.8), 0.35, RED); continue; }
    for (const s of [-0.55, 0.55]) P.rod(on(g, s, 0.05), on(h, s, 0.05), 0.16, 0x8a8f94); for (const s of [-1.2, 1.2]) P.rod(on(g, s, -0.1), on(h, s, -0.1), 0.65, WOOD, 0.1); for (const s of [-0.55, 0.55]) P.rod(on(g, s, -0.22), on(h, s, -0.22), 0.3, WOOD, 0.4);
    for (let i = 0; i < 2; i++) { const a = on(g, -1.6, -0.18).lerp(on(h, -1.6, -0.18), i / 2), b = on(g, 1.6, -0.18).lerp(on(h, 1.6, -0.18), i / 2); P.rod(a, b, 0.2, WOOD, 0.12); }
    for (const s of [-1.55, 1.55]) { P.rod(on(g, s, 0.95), on(h, s, 0.95), 0.1, RED); P.rod(on(g, s, 0.5), on(h, s, 0.5), 0.07, RED); P.rod(on(g, s, -0.15), on(g, s, 0.95), 0.09, RED); }
  } return P;
}
function top(F, near) { // the sign over the lift, and bulbs along the rails
  const g = F.reduce((a, b) => (b.p.y > a.p.y ? b : a)), P = new Part('NEON', 0, near ? 1400 : 900); if (near) { for (const s of [-1, 1]) write(P, 'CYCLONE', g.p.clone().addScaledVector(g.side, s * 2.2).add(V(0, -3.6, 0)), g.flat.clone().multiplyScalar(s), 2.6, 0.42, 0xff2f28, { wide: 0.75, gap: 0.3 }); return P; }
  for (let k = 0; k < F.length; k += 2) for (const s of [-1.55, 1.55]) { const p = F[k].p.clone().addScaledVector(F[k].lean, s); P.rod(p.clone().add(V(0, 0.98, 0)), p.clone().add(V(0, 1.2, 0)), 0.2, 0xffe2a8); } return P;
}
function board(F) { const g = F.reduce((a, b) => (b.p.y > a.p.y ? b : a)), P = new Part('PAINT', 0, 1400); for (const s of [-1, 1]) P.box(g.p.x + g.side.x * s * 1.95, g.p.z + g.side.z * s * 1.95, g.flat.x, g.flat.z, 10, 0.06, g.p.y - 4.1, g.p.y - 0.5, 0xe9e4d6); return P; }
function flags(F) { const g = F.reduce((a, b) => (b.p.y > a.p.y ? b : a)), P = new Part('PAINT', 0, 900); for (const s of [-1.6, 1.6]) { const p = g.p.clone().addScaledVector(g.side, s); P.rod(p, p.clone().add(V(0, 5, 0)), 0.14, WHITE); for (let i = 0; i < 4; i++) P.rod(p.clone().add(V(0.05, 4.8 - i * 0.28, 0)), p.clone().add(V(1.7, 4.7 - i * 0.28, 0.3)), 0.06, i % 2 ? 0xf4f4f0 : 0xc8202c, 0.28); } return P; }
// a car of the train: its middle between the rails, nose along -z
function car() { const P = new Part('PAINT', 0, 1200, 'train'), RED2 = 0xc8201c; P.box(0, 0, 0, 1, 1.75, 0.85, 0.15, 0.85, RED2, 0x241a16, true); P.box(0, -1.72, 0, 1, 0.12, 0.8, 0.3, 1.2, 0xf2b822); for (const z of [-0.8, 0.1, 1]) { P.box(0, z + 0.45, 0, 1, 0.1, 0.75, 0.8, 1.45, 0x2a2024); for (const x of [-0.38, 0.38]) { P.box(x, z + 0.1, 0, 1, 0.16, 0.2, 0.85, 1.35, [0x2f6fc0, 0xe8b030, 0x3a9a50, 0xd05080, 0xf0f0ea][(Math.round(z * 10 + x * 10) + 40) % 5]); P.box(x, z + 0.1, 0, 1, 0.12, 0.12, 1.37, 1.65, 0xc89878); } } return P; }
// how the train goes: drawn up the lift at 3.5 m/s, then as it falls, less what its wheels take
function ride(P) {
  const n = P.length, crest = P.reduce((a, p, k) => (p.y > P[a].y ? k : a), 0), len = (k) => P[k % n].distanceTo(P[(k + 1) % n]), foot = (crest + n - 38) % n, C = []; let k = foot, on = 0, v = 3.5, t = 0, E = 0; const at = [0]; /* (how long it takes to each point, from the lift's foot) */
  for (let i = 0; i < n; i++, k = (k + 1) % n) { if (i <= 38) { v = 3.5; E = P[crest].y * 9.81 + 12; } else { E -= len(k) * 0.16; v = Math.max(3.5, Math.sqrt(Math.max(0, 2 * (E - P[k].y * 9.81)))); } t += len(k) / v; at.push(t); }
  let i = 0; for (let s = 0; s < t; s += STEP) { while (at[i + 1] < s) i++; on = i + (s - at[i]) / (at[i + 1] - at[i]); C.push((foot + on) * STEPS); } return Float32Array.from(C); /* (never less than the one before: past the end it is on the next round) */
}
export default function cyclone() {
  const T = track(), F = frames(T), solids = []; for (let k = 0; k < T.length; k += 4) { const a = T[k], b = T[(k + 4) % T.length], d = b.clone().sub(a).setY(0), l = d.length(); d.normalize(); solids.push(solid((a.x + b.x) / 2, (a.z + b.z) / 2, d.x, d.z, l / 2 + 0.6, 2, -1, Math.max(a.y, b.y) + 1.1)); }
  return { parts: [lattice(F, 0), lattice(F, 1), lattice(F, 2), rails(F, 0), rails(F, 1), rails(F, 2), top(F, true), top(F, false), flags(F), board(F), car()].map((p) => p.model()), solids, run: Float32Array.from(T.flatMap((p) => p.toArray())), apart: STEPS, clock: ride(T), step: STEP };
}
