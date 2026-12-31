// A real airport's own buildings and paving (New York's LaGuardia; JFK's buildings: jfk.mjs), from its plan in airfields/<id>.json (tools/realworld/airfield.py: OpenStreetMap's outlines, the city's heights), kept in
// assets/models/places.bin.gz under `airfields` (bake.mjs) and put up by kern/placeBuilt.h, which adds what follows the ground (kern/airport.h). Heights above the field, x and z as in the plan.
// What the outlines don't say is traced from photos (Wikimedia Commons, 2022 to 2025): the control tower's stem, white collar, blue drum, cone and small cab; Terminal B's glass under an
// oversailing roof, its concourses' arched roofs and the two high bridges to them; Terminal C's dark metal over a light ground floor; the Marine Air Terminal's buff brick and its frieze of flying fish.
//   near: a shape a part of the field, each culled by itself; far: all of them, the faces big enough to be seen from afar (farToo); coll: what can be run into or landed on
//   paved: { asphalt, concrete, shoulder, blast: { xz, uv } }, three corners a triangle; lines: { xz, uv }, four corners each: the taxi lines and the hold lines
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Builder, C } from '../../src/buildings.js';
import { farToo } from '../../src/airportPlan.js';
import { CollisionMesh } from '../../src/collide.js';
import { shapeOf, tug, beltLoader, tractor } from './airport.mjs';
import { jfk, ZONES } from './jfk.mjs';

const PLAN = (id) => JSON.parse(readFileSync(new URL(`./airfields/${id}.json`, import.meta.url), 'utf8'));
const V = (x, y, z) => new THREE.Vector3(x, y, z), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---- outlines
const area = (R) => R.reduce((s, p, i) => { const q = R[(i + 1) % R.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const facing = (R, out = true) => ((area(R) < 0) === out ? R : [...R].reverse()); // (so that Builder.wall's faces look out; a hole's: in)
// corners that stand out less than tol from the line between their neighbours, left out
function simple(R, tol) {
  let P = R.filter((p, i) => dist(p, R[(i + 1) % R.length]) > 0.05);
  for (;;) {
    let best = tol, at = -1;
    if (P.length > 4) P.forEach((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], L = dist(a, b) || 1, d = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L; if (d < best) { best = d; at = i; } });
    if (at < 0) return P; P = P.filter((_, i) => i !== at);
  }
}
// moved out by d (in: d < 0), a corner staying a corner; no corner further than 2.5 d
function grown(R, d) {
  const F = facing(R); return F.map((p, i) => {
    const a = F[(i + F.length - 1) % F.length], b = F[(i + 1) % F.length], n = (u, v) => { const l = dist(u, v) || 1; return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; }, m = n(a, p), k = n(p, b), s = 1 + m[0] * k[0] + m[1] * k[1], t = Math.min(2.5, Math.hypot(m[0] + k[0], m[1] + k[1]) / Math.max(0.2, s)) / (Math.hypot(m[0] + k[0], m[1] + k[1]) || 1);
    return [p[0] + (m[0] + k[0]) * t * d, p[1] + (m[1] + k[1]) * t * d];
  });
}
const within = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > p[1]) !== (R[j][1] > p[1]) && p[0] < (R[j][0] - R[i][0]) * (p[1] - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };

// ---- one part of the field being built: its walls and roofs, and what of them is solid
class Part {
  constructor(cm) { this.A = new Builder(); this.F = farToo(this.A); this.cm = cm; this.A.setFrame(0, 0, 0, 0); this.A.seed = 11; }
  // walls round an outline from y0 to y1
  walls(R, y0, y1, cell, col, bay = 3, fl = 3, { out = true, solid = true, yf = 0 } = {}) {
    const P = facing(R, out); P.forEach((p, i) => { const q = P[(i + 1) % P.length]; this.A.wall(p[0], p[1], q[0], q[1], y0, y1, cell, col, bay, fl, 0, yf); if (solid) this.face([V(p[0], y0, p[1]), V(q[0], y0, q[1]), V(q[0], y1, q[1]), V(p[0], y1, p[1])], 1.2); });
  }
  face([a, b, c, d], depth) { this.cm.tri(a, b, c, 0, depth); if (d) this.cm.tri(a, c, d, 0, depth); }
  // a glass front: each floor (h) a pale panel at its foot and glass over it, so that it reads as the blue-grey it is from afar
  curtain(R, y0, y1, h, col = 0x6a8c9e, o = {}) { const n = Math.max(1, Math.round((y1 - y0) / h)), f = (y1 - y0) / n; for (let k = 0; k < n; k++) { const y = y0 + k * f; this.walls(R, y, y + f * 0.52, C.PLAIN, col, 6, 3, o); this.walls(R, y + f * 0.52, y + f, C.GLASS, BLUE, 3, f * 0.48, { ...o, yf: y + f * 0.52 }); } }
  // a level sheet over an outline (up: seen from above, else from below)
  sheet(R, holes, y, cell, col, { up = true, solid = up, s = 3 } = {}) {
    const P = [R, ...holes], all = P.flat(), T = THREE.ShapeUtils.triangulateShape(R.map((p) => new THREE.Vector2(...p)), holes.map((h) => h.map((p) => new THREE.Vector2(...p)))).map(([a, b, c]) => {
      const [p, q, r] = [all[a], all[b], all[c]], ny = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]); return (ny > 0) === up ? [a, b, c] : [a, c, b]; });
    this.A.fan(all.map((p) => [p[0], y, p[1]]), all.map((p) => [p[0] / s, p[1] / s]), T, cell, col);
    if (solid) for (const t of T) this.face(t.map((i) => V(all[i][0], y, all[i][1])), 1.2);
  }
  // a roof slab standing out past the walls by `over`, `th` thick
  slab(R, holes, y, th, over, col, top = C.ROOF_MEMBRANE, topCol = 0xe4e6e6) { const G = over ? grown(R, over) : facing(R); this.walls(G, y, y + th, C.PLAIN, col, 6); for (const h of holes) this.walls(h, y, y + th, C.PLAIN, col, 6, 3, { out: false }); if (over) this.sheet(G, holes, y, C.PLAIN, 0xc4c8ca, { up: false }); this.sheet(G, holes, y + th, top, topCol); }
  // a plain roof behind a parapet
  flat(R, holes, y, col, cell = C.PLAIN, h = 0.7, top = C.ROOF_MEMBRANE, topCol = 0xd4d6d6) { this.walls(R, y, y + h, cell, col); this.walls(R, y, y + h, C.PLAIN, col, 6, 3, { out: false, solid: false }); for (const q of holes) this.walls(q, y, y + h, cell, col, 3, 3, { out: false }); this.sheet(R, holes, y, top, topCol); }
  // a box from a to b (x, z), w wide; ends: both closed
  beam(a, b, w, y0, y1, cell, col, { ends = true, bottom = true, solid = true } = {}) {
    const L = dist(a, b); if (L < 0.05) return; const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1] * w / 2, u[0] * w / 2], R = [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], P = facing(R);
    P.forEach((p, i) => { const q = P[(i + 1) % 4]; if (!ends && Math.abs((q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1]) < 0.1) return; this.A.wall(p[0], p[1], q[0], q[1], y0, y1, cell, col); if (solid) this.face([V(p[0], y0, p[1]), V(q[0], y0, q[1]), V(q[0], y1, q[1]), V(p[0], y1, p[1])], 1); });
    this.sheet(P, [], y1, C.PLAIN, col, { solid }); if (bottom) this.sheet(P, [], y0, C.PLAIN, col, { up: false });
  }
  round(x, z, y0, y1, r0, r1, n, cell, col, o = {}) {
    this.A.cyl(x, z, y0, y1, r0, r1, n, cell, col, o); if (o.solid === false) return; const p = (k, r, y) => { const a = k / 10 * Math.PI * 2; return V(x + Math.sin(a) * r, y, z + Math.cos(a) * r); };
    for (let k = 0; k < 10; k++) { this.face([p(k, r0, y0), p(k + 1, r0, y0), p(k + 1, r1, y1), p(k, r1, y1)], 1.2); if (o.cap) this.face([p(k, r1, y1), p(k + 1, r1, y1), V(x, y1, z)], 1.2); }
  }
}

// ---- the buildings
const BLUE = 0xc4e2f2, GREY = 0xb4bcc0, WHITE = 0xe9eae8, STONE = 0xb8b5ad, DARK = 0x3a4248;
// Terminal B: a stone ground floor, two floors of blue glass, a long roof standing out past them, and a second storey of glass under a roof of its own
function headhouse(P, R) {
  P.walls(R, -0.5, 6.5, C.CONCRETE, STONE, 4, 3.4); P.walls(R, 6.5, 7.6, C.PLAIN, WHITE, 6); P.curtain(R, 7.6, 20.5, 4.3); P.slab(R, [], 20.5, 1.1, 3.2, GREY);
  const up = grown(R, -15); P.curtain(up, 21.6, 27.2, 2.8); P.slab(up, [], 27.2, 1.8, 4.5, GREY); const E = grown(up, 4.5), L = E.map((p, i) => [p, E[(i + 1) % E.length]]).filter(([p, q]) => (q[0] - p[0]) / dist(p, q) < -0.7).sort((a, b) => dist(...b) - dist(...a))[0];
  for (let k = 0; k < 9; k++) { const x = 560 + k * 26, z = 188 - k * 5, q = [[x, z], [x + 9, z], [x + 9, z + 5], [x, z + 5]]; if (q.every((p) => within(p, grown(up, -4)))) { P.walls(q, 29, 31.4, C.LOUVRE, 0xa8adb0); P.sheet(q, [], 31.4, C.METAL, 0x9aa0a4); } }
  const [p, q] = L, l = dist(p, q), n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; return { x: (p[0] + q[0]) / 2 + n[0] * 0.08, y: 28.1, z: (p[1] + q[1]) / 2 + n[1] * 0.08, w: 38, h: 1.6, yaw: Math.atan2(...n) }; /* (where its name stands) */
}
// a concourse: a light ground floor with its doors, a floor of glass, then a roof that curves up to its middle, a row of windows let into it
function concourse(P, R) {
  P.walls(R, -0.5, 4.6, C.PLAIN, 0xd6d8d6, 6); P.walls(R, 4.6, 5.4, C.PLAIN, 0x8b9398, 6); P.curtain(R, 5.4, 11.4, 3, 0x8fa3ad); P.slab(R, [], 11.4, 0.7, 1.4, WHITE);
  const T = [[0.6, 12.1], [2.4, 14.6], [7, 16.9], [12.5, 17.9]].map(([d, y]) => [grown(R, -d), y]);
  for (let k = 0; k + 1 < T.length; k++) { const [a, ya] = T[k], [b, yb] = T[k + 1]; a.forEach((p, i) => { const j = (i + 1) % a.length, q = [[p[0], ya, p[1]], [a[j][0], ya, a[j][1]], [b[j][0], yb, b[j][1]], [b[i][0], yb, b[i][1]]], L = Math.max(1, Math.round(dist(p, a[j]) / 3)); P.A.quad(...q, [0, 0, L, 0, L, 1, 0, 1], k ? C.SEAM : C.GLASS, k ? 0xe6e8e8 : 0xc0dcea); P.face(q.map((v) => V(...v)), 1.2); }); }
  P.sheet(T[3][0], [], 17.9, C.SEAM, 0xe6e8e8);
}
// one of the bridges passengers cross to it by, over the taxilane: glass between two decks, a truss showing through it, a stair tower where it lands
function bridge(P, R, y0, y1) {
  P.walls(R, y0, y0 + 1.6, C.PLAIN, 0xcdd3d6, 6); P.curtain(R, y0 + 1.6, y1 - 1.4, 3.2); P.walls(R, y1 - 1.4, y1, C.PLAIN, 0xcdd3d6, 6); P.sheet(R, [], y0, C.PLAIN, 0x9aa2a6, { up: false, solid: true }); P.sheet(R, [], y1, C.ROOF_MEMBRANE, 0xe4e6e6);
  facing(R).forEach((p, i, L) => { const q = L[(i + 1) % L.length], m = dist(p, q); if (m < 30) return; const n = Math.round(m / 9), at = (t, y) => [p[0] + (q[0] - p[0]) * t - (q[1] - p[1]) / m * 0.12, y, p[1] + (q[1] - p[1]) * t + (q[0] - p[0]) / m * 0.12];
    for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, w = 0.35 / m, [lo, hi] = [y0 + 1.6, y1 - 1.4], [s, e] = k % 2 ? [b, a] : [a, b]; const Q = [at(s - w, lo), at(s + w, lo), at(e + w, hi), at(e - w, hi)]; P.A.quad(...Q, [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xd8dcde); } });
}
// Terminal C: a light ground floor, a strip of windows, dark metal above
function terminalC(P, R, H) {
  P.walls(R, -0.5, 4.4, C.PLAIN, 0xc9cbc9, 6); P.walls(R, 4.4, 8, C.GLASS, 0xb0ccda, 3, 3.6, { yf: 4.4 }); P.walls(R, 8, 13.2, C.SEAM, 0x868e94); for (const h of H) { P.walls(h, -0.5, 13.2, C.GLASS, 0xb0ccda, 3, 4.4, { out: false }); } P.flat(R, H, 13.2, 0x868e94, C.PLAIN, 0.8);
  const hall = [[1436, 146], [1578, 167], [1633, 181], [1655, 194], [1608, 238], [1586, 246], [1488, 227], [1466, 222], [1436, 186]]; P.curtain(hall, 13.2, 21, 3.9); P.slab(hall, [], 21, 1.2, 4, GREY);
}
// the hangars: metal walls over tall doors along the field's side
function hangars(P, R, h) {
  const base = Math.min(12.5, h - 2), door = Math.min(11, h - 1.5); P.walls(R, -0.5, base, C.CONCRETE, 0xc6c2b8); P.walls(R, base, h, C.SEAM, 0xaab2b6); P.flat(R, [], h, 0xaab2b6, C.PLAIN, 0.8);
  const F = facing(R); F.forEach((p, i) => { const q = F[(i + 1) % F.length], m = dist(p, q); if (m < 40) return; const n = Math.floor(m / 13), u = [(q[0] - p[0]) / m, (q[1] - p[1]) / m], o = [-u[1] * 0.12, u[0] * 0.12], s = (m - n * 13) / 2; for (let k = 0; k < n; k++) { const a = s + k * 13 + 0.5, b = a + 12, at = (t) => [p[0] + u[0] * t + o[0], p[1] + u[1] * t + o[1]], [A, B] = [at(a), at(b)]; P.A.quad([A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], door, B[1]], [A[0], door, A[1]], [0, 0, 2, 0, 2, 1, 0, 1], C.HANGAR_DOOR, k % 3 ? 0xd8dcdc : 0xa9b8c2); } });
}
// the Marine Air Terminal (1940): two storeys of buff brick, a frieze of golden flying fish on blue under the parapet, a drum over its round hall
function marine(P, R) {
  const BUFF = 0xe0bd92; P.walls(R, -0.5, 1, C.PLAIN, 0xcdb28e, 6); P.walls(R, 1, 6.6, C.MASONRY_WIN, BUFF, 3.4, 2.8, { yf: 1 }); P.walls(R, 6.6, 7.9, C.PLAIN, 0x5b83a6, 6); P.flat(R, [], 7.9, BUFF, C.BRICK, 0.9, C.ROOF_GRAVEL, 0xb8b4aa);
  const F = facing(R); F.forEach((p, i) => { const q = F[(i + 1) % F.length], m = dist(p, q), n = Math.floor(m / 2.4), u = [(q[0] - p[0]) / m, (q[1] - p[1]) / m], at = (t, y) => [p[0] + u[0] * t - u[1] * 0.04, y, p[1] + u[1] * t + u[0] * 0.04]; for (let k = 0; k < n; k++) { const c = (k + 0.5) * m / n; P.A.quad(at(c - 0.95, 7.2), at(c - 0.1, 6.85), at(c + 0.95, 7.3), at(c + 0.05, 7.68), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xe8b93c); } });
  const [x, z] = [-379.2, 730.2]; P.round(x, z, 7.9, 12.4, 13.5, 13.5, 24, C.MASONRY_WIN, BUFF); P.round(x, z, 12.4, 13.4, 13.8, 13.8, 24, C.PLAIN, 0xd8c8a8, { cap: true, capCell: C.ROOF_GRAVEL, capCol: 0xb8b4aa }); P.round(x, z, 13.4, 14.6, 5, 4.6, 16, C.GLASS, 0x9fc0c8, { cap: true });
}
// the control tower, its measures from a photo against its outline's 13.3 m
function tower(P, [x, z]) {
  const STEEL = 0x6f9fbd; P.round(x, z, -0.5, 7, 9, 9, 20, C.CONCRETE, STONE, { cap: true }); P.round(x, z, 7, 35.5, 5.2, 5.2, 18, C.CONCRETE, 0xd2d0c8); P.round(x, z, 35.4, 35.5, 5.2, 7.7, 20, C.PLAIN, 0x6a6e72, { solid: false }); P.round(x, z, 35.5, 39.2, 7.7, 8, 24, C.PLAIN, 0xeceae4);
  P.round(x, z, 39.1, 39.2, 8, 11.1, 28, C.PLAIN, 0x54626c, { solid: false }); P.round(x, z, 39.2, 50.6, 11.1, 12.4, 28, C.PLAIN, STEEL); P.round(x, z, 50.6, 52.8, 11.6, 11.6, 28, C.GLASS, 0x9ab8c8); P.round(x, z, 52.8, 53, 11.6, 13.3, 28, C.PLAIN, 0x7fa9c4, { solid: false }); P.round(x, z, 53, 54, 13.3, 13.3, 28, C.PLAIN, 0x7fa9c4); P.round(x, z, 54, 56.9, 13.3, 7, 28, C.SEAM, 0x565e64);
  P.round(x, z, 56.9, 58.2, 7.2, 7.2, 20, C.PLAIN, 0x8fb6cc, { cap: true, capCell: C.CONCRETE }); P.round(x, z, 58.2, 62, 4.8, 6, 10, C.PLAIN, 0x1c252c); P.round(x, z, 62, 64, 6.2, 6.2, 10, C.PLAIN, 0x8a9296, { cap: true, capCell: C.GRAVEL }); P.round(x, z, 64, 65.6, 3.2, 3.2, 8, C.METAL, 0xaab0b4, { cap: true });
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, at = (r, y, d) => [x + Math.sin(a) * r + Math.cos(a) * d, y, z + Math.cos(a) * r - Math.sin(a) * d]; P.A.quad(at(4.85, 58.2, -0.1), at(4.85, 58.2, 0.1), at(6.05, 62, 0.1), at(6.05, 62, -0.1), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xdfe3e4); }
  for (const a of [0.4, 2, 3.6, 5.2]) { const o = Math.PI * 2 / 28; for (const y of [42.2, 44.2]) for (let k = 0; k < 3; k++) { const r = 11.2 + (y - 39.2) * 0.114, at = (t, yy) => [x + Math.sin(t) * (r + 0.12 + (yy - y) * 0.114), yy, z + Math.cos(t) * (r + 0.12 + (yy - y) * 0.114)], s = a + k * o; P.A.quad(at(s, y), at(s + o * 0.88, y), at(s + o * 0.88, y + 1.5), at(s, y + 1.5), [0, 0, 1, 0, 1, 1, 0, 1], C.GLASS, 0x33434c); } }
  for (const [dx, dz, h] of [[5, 0, 3], [-5, 0, 3], [0, 5, 2.4], [0, -5, 2.4]]) P.A.box(x + dx, 64, z + dz, 0.12, h, 0.12, C.PLAIN, 0xe8eaea);
}
// a garage: open decks, dark between them
function garage(P, R, n) { const h = 3.2; P.walls(grown(R, -1.5), -0.5, n * h, C.PLAIN, 0x50555a, 6, 3, { solid: false }); for (let k = 0; k <= n; k++) { P.walls(R, k * h - 0.5, k * h + 0.75, C.CONCRETE, 0xa8a49a, 3, 3, { solid: false }); if (k) P.sheet(facing(R), [], k * h - 0.5, C.CONCRETE, 0x8e8a82, { up: false }); } P.sheet(R, [], n * h, C.ASPHALT, 0x8a8a8a); const F = facing(R); F.forEach((p, i) => { const q = F[(i + 1) % F.length]; P.face([V(p[0], -0.5, p[1]), V(q[0], -0.5, q[1]), V(q[0], n * h + 0.7, q[1]), V(p[0], n * h + 0.7, p[1])], 1.4); }); }

// a jet bridge along its line, from the wall out to its cab
function jet(P, L) {
  const y0 = 3.9, y1 = 6.8; let D = [L[0]]; for (const p of L.slice(1)) if (dist(p, D.at(-1)) > 0.6) D.push(p); if (D.length < 2) return; const e = D.at(-1), b = D.at(-2), l = dist(b, e), u = [(e[0] - b[0]) / l, (e[1] - b[1]) / l];
  for (let k = 0; k + 1 < D.length; k++) { P.beam(D[k], D[k + 1], k + 2 === D.length ? 2.9 : 2.7, y0, y1, C.PLAIN, 0xd9dbd9, { ends: false }); if (k) P.round(D[k][0], D[k][1], y0 - 0.2, y1 + 0.3, 1.9, 1.9, 10, C.PLAIN, 0xc9ccca, { cap: true, solid: false }); if (k || D.length === 2) P.A.cyl(...(k ? D[k] : [b[0] + u[0] * l * 0.3, b[1] + u[1] * l * 0.3]), -0.3, y0, 0.45, 0.45, 6, C.PLAIN, 0x9aa0a2); }
  P.beam([e[0] - u[0] * 1.8, e[1] - u[1] * 1.8], [e[0] + u[0] * 1.6, e[1] + u[1] * 1.6], 3.7, y0 - 0.2, y1 + 0.2, C.PLAIN, 0xb9bdbd); P.beam([e[0] + u[0] * 1.6, e[1] + u[1] * 1.6], [e[0] + u[0] * 2, e[1] + u[1] * 2], 3.2, y0, y1, C.PLAIN, 0x2a2c30, { solid: false });
  const g = [e[0] - u[0] * 4, e[1] - u[1] * 4]; if (l > 6) { P.beam([g[0] - u[1] * 1.6, g[1] + u[0] * 1.6], [g[0] + u[1] * 1.6, g[1] - u[0] * 1.6], 0.9, 0.15, 0.75, C.PLAIN, 0x5a5e62, { solid: false }); P.A.cyl(g[0], g[1], 0.4, y0, 0.28, 0.28, 6, C.PLAIN, 0x8a8e92); }
}

// ---- an airliner at its gate, its nose towards local -z, about 35 m long at size 1; plain colours, nobody's
const TAILS = [0x1f4a8c, 0xa92c30, 0x23566e, 0xc87a28, 0x2c7358, 0x5a3c7a];
function airliner(P, x, z, yaw, k, tail) {
  const A = P.A, W = 0xf1f2f0, N = 10, S = [[-3, 3.35, 0.25], [-2.1, 3.4, 1], [-0.4, 3.55, 1.6], [2.2, 3.75, 1.98], [23.5, 3.75, 1.98], [29.5, 4.35, 1.2], [33.2, 4.8, 0.35]]; A.setFrame(x, 0, z, yaw);
  const at = (s, i) => { const a = i / N * Math.PI * 2; return [Math.sin(a) * s[2] * k, (s[1] + Math.cos(a) * s[2]) * k, s[0] * k]; }, U = [0, 0, 1, 0, 1, 1, 0, 1], Q = (a, b, c, d, col, cell = C.PLAIN) => A.quad(...[a, b, c, d].map((p) => p.map((v) => v * k)), U, cell, col);
  for (let j = 0; j + 1 < S.length; j++) for (let i = 0; i < N; i++) A.quad(at(S[j], i), at(S[j], i + 1), at(S[j + 1], i + 1), at(S[j + 1], i), U, C.PLAIN, i === 4 || i === 5 ? 0xc3c8ca : W);
  for (const s of [-1, 1]) {
    const q = (a, b, c, d, col) => (s > 0 ? Q(a, b, c, d, col) : Q(b, a, d, c, col)), X = (x_, y, z_) => [x_ * s, y, z_];
    q(X(1.97, 4.05, 25), X(1.97, 4.05, 3), X(1.93, 4.4, 3), X(1.93, 4.4, 25), 0x39434b); /* (its windows) */ q(X(1.55, 3.95, 0.4), X(0.35, 4.2, -1.5), X(0.3, 4.62, -0.9), X(1.35, 4.6, 0.6), 0x20282e);
    const r0 = X(1.6, 2.75, 9.6), r1 = X(1.6, 2.75, 17.4), t0 = X(16.6, 4, 18.2), t1 = X(16.6, 4, 19.9); q(r1, t1, t0, r0, 0xcdd1d3); q(r0, t0, t1, r1, 0xaab0b3); q(X(16.6, 4, 19.9), X(16.6, 4, 18.2), X(17, 6.1, 20.2), X(17, 6.1, 20.9), tail); q(X(16.6, 4, 18.2), X(16.6, 4, 19.9), X(17, 6.1, 20.9), X(17, 6.1, 20.2), tail);
    const h0 = X(0.6, 4.9, 28.4), h1 = X(0.6, 4.9, 32), g0 = X(6.1, 5.3, 31.6), g1 = X(6.1, 5.3, 33.1); q(h1, g1, g0, h0, 0xd8dbdc); q(h0, g0, g1, h1, 0xaab0b3); q(X(0.16, 5.4, 32.6), X(0.16, 5.6, 26.4), X(0.06, 11.6, 32), X(0.06, 11.6, 34.4), tail);
    for (let i = 0; i < 8; i++) { const p = (n, r, z_) => { const a = n / 8 * Math.PI * 2; return [5.6 * s + Math.sin(a) * r, 1.95 + Math.cos(a) * r, z_]; }; Q(p(i, 1.12, 8.6), p(i + 1, 1.12, 8.6), p(i + 1, 0.75, 12.6), p(i, 0.75, 12.6), 0xdfe2e2); A.tri(...[p(i + 1, 1.12, 8.6), p(i, 1.12, 8.6), [5.6 * s, 1.95, 8.9]].map((v) => v.map((e) => e * k)), [0, 0, 1, 0, 0.5, 0.5], C.PLAIN, 0x2c3034); }
    A.box(3 * s * k, 0, 15.6 * k, 0.7 * k, 1 * k, 1.1 * k, C.PLAIN, 0x1e1f21); A.box(3 * s * k, 0.9 * k, 15.6 * k, 0.25 * k, 1.6 * k, 0.25 * k, C.PLAIN, 0x9aa0a2);
  }
  A.box(0, 0, 1.4 * k, 0.6 * k, 0.75 * k, 0.75 * k, C.PLAIN, 0x1e1f21); A.box(0, 0.7 * k, 1.4 * k, 0.2 * k, 1.4 * k, 0.2 * k, C.PLAIN, 0x9aa0a2); A.setFrame(0, 0, 0, 0);
  /* solid: its body and its tail */
  const c = Math.cos(yaw), n = Math.sin(yaw), w = (a, y, b) => V(x + (a * c + b * n) * k, y * k, z + (-a * n + b * c) * k), box = (h, y0, y1, a, b) => { const q = [[-h, b], [h, b], [h, a], [-h, a]]; q.forEach((p, i) => { const e = q[(i + 1) % 4]; P.face([w(p[0], y0, p[1]), w(e[0], y0, e[1]), w(e[0], y1, e[1]), w(p[0], y1, p[1])], 1); }); P.face(q.map((p) => w(p[0], y1, p[1])), 1); };
  box(1.8, 1.8, 5.7, -2.4, 31); box(0.3, 5.7, 11.4, 29.5, 33.6);
}

// ---- the lines: a ribbon along each taxi line, across its picture's left half; the hold lines, its right (kern/airpaint.h lines)
const WIDE = 1.6;
function lines(D) {
  const xz = [], uv = [], put = (p, u, v) => { xz.push(p[0], p[1]); uv.push(u, v); };
  for (const L of [...D.lines, ...D.stands.map((s) => s.line)]) {
    const P = L.filter((p, i) => !i || dist(p, L[i - 1]) > 0.3); if (P.length < 2) continue; let v = 0; const side = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = dist(a, b) || 1; return [-(b[1] - a[1]) / l * WIDE / 2, (b[0] - a[0]) / l * WIDE / 2]; });
    for (let i = 0; i + 1 < P.length; i++) { const w = v + dist(P[i], P[i + 1]) / 4, o = (k, s) => [P[k][0] + side[k][0] * s, P[k][1] + side[k][1] * s]; put(o(i, -1), 0.02, v); put(o(i, 1), 0.48, v); put(o(i + 1, -1), 0.02, w); put(o(i + 1, 1), 0.48, w); v = w; }
  }
  for (const { a, b, way } of D.holds) { const L = dist(a, b), t = 1.9; let [p, q] = [a, b]; if ((q[0] - p[0]) * way[1] - (q[1] - p[1]) * way[0] < 0) [p, q] = [q, p]; /* (the solid pair on the side one comes from) */ const o = (e, s) => [e[0] + way[0] * s * t, e[1] + way[1] * s * t]; put(o(p, -1), 0.52, 0); put(o(p, 1), 0.98, 0); put(o(q, -1), 0.52, L / 4); put(o(q, 1), 0.98, L / 4); }
  /* (all of them the same way up: corner 1 on the left of corner 0 as one goes from it to corner 2) */
  for (let k = 0; k < xz.length; k += 8) { const [ax, az, bx, bz, cx, cz] = xz.slice(k, k + 6); if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) continue; for (const [L, n] of [[xz, 2], [uv, 2]]) { const at = k / 2 * n, one = L.slice(at, at + n), two = L.slice(at + n, at + 2 * n), three = L.slice(at + 2 * n, at + 3 * n), four = L.slice(at + 3 * n, at + 4 * n); L.splice(at, 4 * n, ...two, ...one, ...four, ...three); } }
  return { xz: Float32Array.from(xz), uv: Float32Array.from(uv) };
}
// the paving, seen from above; the overruns' chevrons run along their runway, the rest lies in tiles of 40 m, 30 m the concrete's
function paved(D) {
  const out = {}; for (const [kind, T] of Object.entries(D.tris)) {
    const xz = [], uv = []; for (let k = 0; k < T.length; k += 6) { let q = [[T[k], T[k + 1]], [T[k + 2], T[k + 3]], [T[k + 4], T[k + 5]]]; if ((q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) < 0) q = [q[0], q[2], q[1]];
      const mid = [0, 1].map((e) => (q[0][e] + q[1][e] + q[2][e]) / 3), on = (R, p) => { const t = R.turn * Math.PI / 180, x = p[0] - R.x, z = p[1] - R.z; return [x * Math.cos(t) - z * Math.sin(t), x * Math.sin(t) + z * Math.cos(t)]; }, R = D.strips.reduce((a, b) => (Math.abs(on(a, mid)[0]) < Math.abs(on(b, mid)[0]) ? a : b));
      for (const p of q) { xz.push(p[0], p[1]); if (kind === 'blast') { const [u, v] = on(R, p); uv.push(u / R.width + 0.5, (Math.abs(v) - R.len / 2) / 30); } else { const s = kind === 'concrete' ? 30 : 40; uv.push(p[0] / s, p[1] / s); } } }
    out[kind] = { xz: Float32Array.from(xz), uv: Float32Array.from(uv) };
  } return out;
}

// => what kern/placeBuilt.h airfield() puts up
export function airfield(id) {
  const D = PLAN(id), J = id === 'jfk' ? jfk({ facing, simple, grown, dist, garage, hangars }) : null, cm = new CollisionMesh(), parts = Object.fromEntries((J ? Object.keys(ZONES) : ['west', 'b', 'c', 'east']).map((k) => [k, new Part(cm)])), signs = [], lamps = { p: [], c: [] };
  const by = J ? (p) => parts[Object.keys(ZONES).reduce((a, b) => (dist(ZONES[a], p) <= dist(ZONES[b], p) ? a : b))] : (p) => (p[0] < 240 ? parts.west : p[0] < 1030 ? parts.b : p[0] < 1500 ? parts.c : parts.east);
  const HOUSE = []; let top = null, nameBoard = null;
  for (const b of D.buildings) {
    const R = facing(simple(b.ring, b.kind === 'tower' ? 0 : 0.7)), H = b.holes.map((h) => facing(simple(h, 0.7), false)), c = [0, 1].map((e) => R.reduce((s, p) => s + p[e], 0) / R.length), P = by(c); HOUSE.push(b.ring); if (J) { nameBoard = J.build(P, b, R) || nameBoard; continue; }
    if (b.kind === 'tower') { tower(P, (top = c)); continue; } if (b.kind === 'hangar') { hangars(P, R, b.h); continue; } if (b.kind === 'bridge') { bridge(P, R, b.low, b.h); continue; } if (b.kind === 'parking') { garage(P, R, b.levels || 4); continue; }
    if (b.name === 'Terminal B') nameBoard = headhouse(P, R); else if (/Concourse/.test(b.name)) concourse(P, R); else if (b.name === 'Terminal C') terminalC(P, R, H); else if (/^Marine/.test(b.name)) marine(P, R);
    else if (b.kind === 'terminal') { const h = b.h || 9; P.walls(R, -0.5, h, C.APT, 0xd8d2c6, 3, 3.3); P.flat(R, H, h, 0xd8d2c6); } else { P.walls(R, -0.5, b.h, C.SEAM, 0xc4c8c4); P.flat(R, H, b.h, 0xb0b4b4, C.PLAIN, 0.3); }
  }
  if (J) { top = J.tower(parts.tower, D.tower); HOUSE.push([[-13, -13], [13, -13], [13, 13], [-13, 13]].map(([x, z]) => [top[0] + x, top[1] + z])); for (const R of D.spans) J.span(by(R[0]), R); for (const [t, x, z, yaw, base, h] of J.names) signs.push({ x, z, yaw, base, h, frame: false, front: [['info', t]] }); }
  const inside = (p, m = 0) => HOUSE.some((R) => within(p, m ? grown(R, m) : R));
  for (const L of D.jets) jet(by(L[0]), L);
  /* where the high bridges land on the concourses: a glass tower for the stairs, to the bridge's roof */
  if (!J) for (const b of D.buildings) if (b.kind === 'bridge') { const e = b.ring.reduce((a, p) => (p[1] < a[1] ? p : a)), q = [[e[0] - 11, e[1] - 6], [e[0] + 11, e[1] - 6], [e[0] + 11, e[1] + 9], [e[0] - 11, e[1] + 9]].map((p) => [p[0] + (b.name.includes('East') ? 6 : 14), p[1]]); parts.b.curtain(q, 11, b.h, 4.2); parts.b.flat(q, [], b.h, GREY); }
  /* airliners: at a gate where there is room for one, some gates left free */
  const gates = D.stands.filter((s) => s.gate), taken = []; let n = 0;
  const middle = (s) => [s.at[0] + Math.sin(s.yaw) * 16, s.at[1] + Math.cos(s.yaw) * 16], used = []; if (J) gates.forEach((s, i) => { if (i % 6 !== 3 && !used.some((q) => dist(middle(q), middle(s)) < 32)) used.push(s); }); /* (JFK's: as big as the room to the next lets it be, up to a wide-body) */
  gates.forEach((s, i) => { const near = Math.min(99, ...(J ? used.filter((q) => q !== s).map(middle) : taken.map((t) => t.mid)).map((m) => dist(m, middle(s)))); if (J ? !used.includes(s) : near < 31 || i % 5 === 3) return; const k = J ? Math.max(0.82, Math.min(1.65, (near - 2) / 36)) : near < 38 ? 0.8 : 1; taken.push({ mid: [s.at[0] + Math.sin(s.yaw) * 16, s.at[1] + Math.cos(s.yaw) * 16] });
    const P = by(s.at); airliner(P, s.at[0], s.at[1], s.yaw, k, TAILS[(n * 5 + 1) % TAILS.length]); const f = [-Math.sin(s.yaw), -Math.cos(s.yaw)], r = [Math.cos(s.yaw), -Math.sin(s.yaw)], put = (make, a, b, yaw) => { const p = [s.at[0] + f[0] * a + r[0] * b, s.at[1] + f[1] * a + r[1] * b]; if (inside(p, 2)) return; P.A.setFrame(p[0], 0, p[1], yaw); make(P.A); P.A.setFrame(0, 0, 0, 0); };
    if (n % 3 === 0) put(tug, 7, 0, s.yaw); if (n % 4 === 1) put(beltLoader, -21 * k, 6.5, s.yaw - Math.PI / 2); if (n % 4 === 2) put(tractor, -7, 7, s.yaw + 0.4); n++; });
  /* a gate's number, on the wall by its bridge */
  for (const g of D.gates) { let best = null; D.buildings.filter((b) => b.kind === 'terminal').forEach((b) => { const R = facing(b.ring); R.forEach((p, i) => { const q = R[(i + 1) % R.length], l = dist(p, q); if (l < 3) return; const t = Math.max(1.5 / l, Math.min(1 - 1.5 / l, ((g.at[0] - p[0]) * (q[0] - p[0]) + (g.at[1] - p[1]) * (q[1] - p[1])) / l / l)), m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], d = dist(m, g.at); if (!best || d < best.d) best = { d, m, n: [-(q[1] - p[1]) / l, (q[0] - p[0]) / l] }; }); });
    if (best && best.d < 12) signs.push({ x: best.m[0] + best.n[0] * 0.15, z: best.m[1] + best.n[1] * 0.15, yaw: Math.atan2(...best.n), base: 7.3, h: 1.3, frame: false, front: [['loc', g.ref]] }); }
  /* before each hold line, on its left: which taxiway one is on, which runway is ahead; from behind, the taxiway */
  const T = [...D.tris.asphalt, ...D.tris.concrete, ...D.tris.shoulder], onPaving = (p) => { for (let k = 0; k < T.length; k += 6) { const s = [0, 2, 4].map((i) => { const j = (i + 2) % 6; return (T[k + j] - T[k + i]) * (p[1] - T[k + i + 1]) - (T[k + j + 1] - T[k + i + 1]) * (p[0] - T[k + i]); }); if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return true; } return false; };
  for (const h of D.holds) { const S = D.strips[h.run], l = dist(h.a, h.b), side = [h.way[1], -h.way[0]], e = (h.b[0] - h.a[0]) * side[0] + (h.b[1] - h.a[1]) * side[1] > 0 ? h.b : h.a; if (l < 1) continue; /* (as near as it stands clear of all paving, its own width too; none where there is no grass) */ let at = null; for (let d = 4; d <= 24 && !at; d++) if ([-2.2, 0, 2.2].every((u) => [-1, 0, 1].every((v) => !onPaving([e[0] + side[0] * (d + u) + h.way[0] * v, e[1] + side[1] * (d + u) + h.way[1] * v])))) at = [e[0] + side[0] * d, e[1] + side[1] * d]; if (!at) continue; signs.push({ x: at[0], z: at[1], yaw: Math.atan2(-h.way[0], -h.way[1]), base: 0, h: 0, frame: true, front: [...(h.ref ? [['loc', h.ref]] : []), ['hold', `${S.name}-${S.back}`]], back: h.ref ? [['loc', h.ref]] : [['info', 'EXIT']] }); }
  /* tall floodlights round the terminals, clear of the buildings and the planes */
  const poles = []; for (const s of gates) for (const o of [-19, 19]) { const p = [s.at[0] + Math.cos(s.yaw) * o - Math.sin(s.yaw) * 2, s.at[1] - Math.sin(s.yaw) * o - Math.cos(s.yaw) * 2]; if (inside(p, 1.5) || poles.some((q) => dist(p, q) < 75) || taken.some((t) => dist(t.mid, p) < 18)) continue; poles.push(p); const P = by(p); P.A.cyl(p[0], p[1], -0.3, 24, 0.42, 0.24, 6, C.PLAIN, 0xb4b8bb); P.A.box(p[0], 23.6, p[1], 5, 0.5, 0.5, C.PLAIN, 0x9a9ea2, { bottom: true }); for (const d of [-2, 0, 2]) { P.A.box(p[0] + d, 23, p[1], 0.9, 0.6, 0.9, C.PLAIN, 0xd8dadb, { bottom: true }); lamps.p.push(p[0] + d, 22.8, p[1]); lamps.c.push(1, 0.94, 0.82); } }
  /* lamps along the terminals' walls */
  for (const b of D.buildings) if (b.kind === 'terminal' && b.name !== 'Terminal B') { const R = facing(simple(b.ring, 0.7)); R.forEach((p, i) => { const q = R[(i + 1) % R.length], l = dist(p, q), n = Math.floor(l / 13); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, o = [-(q[1] - p[1]) / l * 0.4, (q[0] - p[0]) / l * 0.4]; lamps.p.push(p[0] + (q[0] - p[0]) * t + o[0], 4.9, p[1] + (q[1] - p[1]) * t + o[1]); lamps.c.push(1, 0.82, 0.55); } }); }
  /* the ground radar on the tower's roof: a bar turning on its post */
  const B = new Builder(); B.seed = 7; B.cyl(0, 0, 0, 0.9, 0.4, 0.3, 8, C.METAL, 0xb8bcc0, { cap: true }); B.box(0, 0.9, 0, 5.2, 0.45, 0.5, C.PLAIN, 0xf0f2f2, { bottom: true });
  const far = new Builder(); far.setFrame(0, 0, 0, 0); for (const P of Object.values(parts)) far.append(shapeOf(P.F)); const near = Object.values(parts).filter((P) => P.A.ni).map((P) => shapeOf(P.A)), list = (L) => Float32Array.from(L.flat());
  return { near, far: shapeOf(far), coll: cm.build().raw, radar: { at: [top[0], J ? D.tower[2] - 1.6 : 65.6, top[1]], shape: shapeOf(B) }, beacon: [top[0], J ? D.tower[2] + 0.4 : 67.6, top[1]], nameBoard, title: { lga: 'LaGuardia Airport', jfk: 'John F. Kennedy International Airport' }[id], signs, lamps,
    paved: paved(D), lines: lines(D), blue: list(D.blue), green: list(D.green), fence: { xz: list(D.fence.flat()), runs: D.fence.map((F) => F.length) }, planes: taken.length };
}
