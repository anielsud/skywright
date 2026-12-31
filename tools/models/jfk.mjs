// New York's JFK: its own buildings, put together by airfield.mjs from the plan in airfields/jfk.json (the outlines OpenStreetMap's, the city's heights). The halls' outlines are traced from the aerial photo
// (USGS NAIP), what they look like from photos (Wikimedia Commons, 2018 to 2025): Terminal 4's leaning glass under a white wing of a roof, Terminal 7's great white fascia, Terminal 8's vault, Terminal 1's
// two white curves, the New Terminal One's facets, Saarinen's TWA building and the black glass hotel round it. Heights above the field; x and z New York's.
import * as THREE from 'three';
import { C } from '../../src/buildings.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), WHITE = 0xe9eae8, PALE = 0xd9dcdc, STEEL = 0xaab2b7, STONE = 0xb8b5ad, BLUE = 0xc4e2f2, UV = [0, 0, 1, 0, 1, 1, 0, 1];
// the parts of the field, each culled by itself: whatever is nearest to a middle is of that part
export const ZONES = { t8: [13800, 8400], t8c: [13510, 8260], t1: [14100, 8850], one: [14450, 8800], t4: [14700, 8380], t4a: [15000, 8290], t4b: [15000, 8720], t5: [15000, 7790], twa: [14860, 7960], t67: [14430, 7820], tower: [14804, 8480], west: [12450, 8300], cargo: [12900, 7800], north: [13750, 6900], north2: [14900, 6980], far: [11500, 8800] };

export function jfk({ facing, simple, grown, dist, garage, hangars }) {
  // a row of windows: pale panels under the glass (all glass is nearly black when the sun is low)
  const band = (P, R, y0, y1, col = 0x86a7b8) => { const m = y0 + (y1 - y0) * 0.45; P.walls(R, y0, m, C.PLAIN, col, 6); P.walls(R, m, y1, C.GLASS, BLUE, 3, 3, { yf: m }); };
  // a pier, or the low part of a terminal: a pale ground floor with doors, a floor of glass, a white edge, a flat roof
  const low = (P, R, h, wall = PALE, edge = WHITE) => { P.walls(R, -0.6, 4.4, C.PLAIN, 0xc4c8c8, 6); P.walls(R, 4.4, 5.6, C.PLAIN, wall, 6); band(P, R, 5.6, h - 2.2); P.walls(R, h - 2.2, h, C.PLAIN, edge, 6); P.flat(R, [], h, edge, C.PLAIN, 0.5); };
  // a roof that rises towards its middle in steps [how far in, how high]
  const vault = (P, R, steps, col = WHITE) => { const T = steps.map(([d, y]) => [d ? grown(R, -d) : facing(R), y]);
    for (let k = 0; k + 1 < T.length; k++) { const [a, ya] = T[k], [b, yb] = T[k + 1]; a.forEach((p, i) => { const j = (i + 1) % a.length, q = [[p[0], ya, p[1]], [a[j][0], ya, a[j][1]], [b[j][0], yb, b[j][1]], [b[i][0], yb, b[i][1]]], L = Math.max(1, Math.round(dist(p, a[j]) / 4)); P.A.quad(...q, [0, 0, L, 0, L, 1, 0, 1], C.SEAM, col); P.face(q.map((v) => V(...v)), 1.2); }); }
    P.sheet(T.at(-1)[0], [], T.at(-1)[1], C.SEAM, col); };
  // walls of glass that lean out by `out` as they go up
  const leaning = (P, R, y0, y1, out, col = 0x9fc4d4) => { const a = facing(R), b = grown(R, out), n = 3; for (let k = 0; k < n; k++) a.forEach((p, i) => { const j = (i + 1) % a.length, at = (q, r, t) => [q[0] + (r[0] - q[0]) * t, y0 + (y1 - y0) * t, q[1] + (r[1] - q[1]) * t], t = k / n, u = (k + 1) / n, L = Math.max(1, Math.round(dist(p, a[j]) / 4)); const q = [at(p, b[i], t), at(a[j], b[j], t), at(a[j], b[j], u), at(p, b[i], u)]; P.A.quad(...q, [0, 0, L, 0, L, 1, 0, 1], k === 1 ? C.GLASS : C.PLAIN, k ? col : 0x7f9fae); P.face(q.map((v) => V(...v)), 1.2); }); };
  const post = (P, x, z, y, r = 0.5) => P.round(x, z, -0.6, y, r, r, 8, C.PLAIN, 0xd0d4d6);

  const T4 = [[14593, 8391], [14666, 8259], [14790, 8287], [14684, 8500], [14642, 8446]], T8 = [[13818, 8301], [13927, 8362], [13853, 8506], [13834, 8446], [13800, 8342]], T1 = [[14008, 8722], [14057, 8699], [14212, 8781], [14212, 8828], [14152, 8838], [14092, 8818], [14036, 8768]];
  const make = {
    'Terminal 4'(P, R) {
      low(P, R, 12); leaning(P, T4, 12, 23, 4); P.slab(grown(T4, 4), [], 23, 1.3, 7, WHITE); vault(P, grown(T4, -8), [[0, 24.3], [6, 26.6], [18, 28.6], [30, 29.4]]);
      for (let k = 0; k < 4; k++) { const x = 14650 + k * 14, z = 8395 - k * 26; P.beam([x, z], [x + 62, z + 22], 5, 27, 30.4, C.LOUVRE, 0x59636a); }
      /* the front down to the road, and the long wing over it */ const wing = [[14548, 8392], [14620, 8262], [14648, 8236], [14652, 8262], [14590, 8386]]; P.slab(wing, [], 16, 0.9, 0, WHITE); for (const [x, z] of [[14562, 8380], [14588, 8332], [14613, 8286], [14640, 8248]]) post(P, x, z, 16);
      const [a, b] = [T4[0], T4[1]], l = dist(a, b), n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; return { x: (a[0] + b[0]) / 2 + n[0] * 11.2, y: 25.4, z: (a[1] + b[1]) / 2 + n[1] * 11.2, w: 74, h: 3, yaw: Math.atan2(...n) }; /* (the airport's name along its roof, towards the roads) */
    },
    'Terminal 8'(P, R) { low(P, R, 12.5, STEEL, 0xc3c9cc); P.walls(T8, 12.5, 14, C.PLAIN, STEEL, 6); P.curtain(T8, 14, 21, 3.5, 0x8296a0); P.slab(T8, [], 21, 1, 3, 0xc9ced0); vault(P, T8, [[0, 22], [6, 25.6], [14, 28.4], [22, 30.1]], 0xd3d8da); },
    'Terminal 8 Concourse C'(P, R) { low(P, R, 11.7, STEEL, 0xc3c9cc); },
    'Terminal 1'(P, R) { low(P, R, 11.5); P.curtain(T1, 11.5, 17, 2.75, 0xb6c4ca); P.slab(T1, [], 17, 0.9, 4, WHITE); vault(P, T1, [[1, 17.9], [6, 20.6], [13, 22.4], [20, 23.1]], 0xf2f4f3); for (let k = 0; k < 9; k++) { const t = (k + 0.5) / 9; post(P, 14057 + 155 * t + 3, 8699 + 82 * t - 6, 17, 0.4); } },
    'New Terminal One'(P, R) {
      low(P, R, 13); const [x0, x1, z0, z1] = [14264, 14545, 8702, 8806], N = [3, 2], hall = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; P.curtain(hall, 13, 19, 3); P.slab(hall, [], 19, 1, 6, WHITE);
      for (let i = 0; i < N[0]; i++) for (let j = 0; j < N[1]; j++) { const w = (x1 - x0) / N[0], d = (z1 - z0) / N[1], a = x0 + i * w, b = z0 + j * d, Q = facing([[a, b], [a + w, b], [a + w, b + d], [a, b + d]]), top = [a + w * (j ? 0.35 : 0.65), 27, b + d / 2]; Q.forEach((p, k) => { const q = Q[(k + 1) % 4], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], glass = k % 2; P.A.tri([p[0], 20, p[1]], [q[0], 20, q[1]], top, [0, 0, 8, 0, 4, 4], glass ? C.PLAIN : C.SEAM, glass ? 0x6f90a2 : 0xeef0ef); P.face([V(p[0], 20, p[1]), V(q[0], 20, q[1]), V(...top)], 1.2); void m; }); }
    },
    'Terminal 5'(P, R) { low(P, R, 10.6, 0xc9ced1); const S = [[14722, 7790], [14862, 7788], [15000, 7808], [15060, 7824], [15046, 7950], [14990, 7950], [14964, 7884], [14904, 7830], [14852, 7814], [14746, 7812]]; band(P, S, 11.1, 13.6); P.slab(S, [], 13.6, 0.7, 2, WHITE); },
    'Terminal 6'(P, R) { low(P, R, 13); const S = grown(simple(R, 8), -16); P.curtain(S, 13.5, 18, 2.3); P.slab(S, [], 18, 1, 4, WHITE); },
    'Terminal 7'(P, R) { low(P, R, 9, 0xb9bdbb, 0xcdd0cf); const S = [[14250, 7866], [14263, 7909], [14373, 7874], [14357, 7824]]; leaning(P, grown(S, -4), 0, 9.2, 3, 0x6f98a2); /* its fascia: higher at the corners */ const a = facing(grown(S, 5)), b = grown(S, 8); a.forEach((p, i) => { const j = (i + 1) % 4, h = [12.6, 16.8, 16.8, 12.6]; const q = [[p[0], 8.6, p[1]], [a[j][0], 8.6, a[j][1]], [b[j][0], h[j], b[j][1]], [b[i][0], h[i], b[i][1]]]; P.A.quad(...q, UV, C.PLAIN, 0xeceeed); P.face(q.map((v) => V(...v)), 1.2); }); P.sheet(a, [], 8.6, C.PLAIN, 0xc9cccc, { up: false }); P.sheet(b, [], 12.7, C.ROOF_MEMBRANE, 0xe8eaea); },
    TWA(P, R) {
      const [cx, cz] = [14858, 7966]; P.walls(R, -0.6, 3.4, C.PLAIN, 0xeceae2, 6); P.sheet(R, [], 3.4, C.ROOF_MEMBRANE, 0xe6e4dc); const S = grown(simple(R, 6), -9); band(P, S, 3.4, 8, 0x7d9aa3); P.sheet(S, [], 8, C.ROOF_MEMBRANE, 0xe6e4dc);
      /* four shells from the middle out: [which way, how long, how wide, how high at its crown, at its tip]; each an arch along and a gentler one across */
      const shell = (to, wide, crown, tip) => { const L = Math.hypot(to[0] - cx, to[1] - cz), u = [(to[0] - cx) / L, (to[1] - cz) / L], n = [-u[1], u[0]], N = 10, M = 6, at = (i, j) => { const t = i / N, s = j / M * 2 - 1, w = wide * (0.28 + 0.72 * Math.sin(Math.PI * Math.min(1, t * 0.78 + 0.06))) * (t > 0.85 ? 1 - (t - 0.85) * 4 : 1), y = 7.2 + (crown - 7.2) * Math.sin(Math.PI * Math.min(1, t / 1.24)) + (tip - 7.2) * Math.max(0, t - 0.7) / 0.3 * 0.4 - (1 - Math.abs(s)) * -0.5 - s * s * 1.6; return [cx + u[0] * L * t + n[0] * w * s, y, cz + u[1] * L * t + n[1] * w * s]; };
        for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]; P.A.quad(...q, UV, C.PLAIN, 0xf1efe8); P.A.quad(q[3], q[2], q[1], q[0], UV, C.PLAIN, 0xc9c6bd); P.face(q.map((v) => V(...v)), 0.6); } };
      shell([14789, 7913], 19, 15.4, 9); shell([14876, 8036], 19, 15.4, 9); shell([14826, 7990], 13, 12.6, 8); shell([14893, 7934], 16, 12.8, 9);
    },
    Hotel(P, R) { P.walls(R, -0.6, 1.2, C.PLAIN, 0x2b2f33, 6); P.walls(R, 1.2, 21.2, C.GLASS, 0x4a565e, 3, 3.3, { yf: 1.2 }); P.flat(R, [], 21.2, 0x2f3438, C.PLAIN, 0.8); },
  };
  // the control tower: a slender shaft that opens into a crown of three rings with the cab on it
  const tower = (P, [x, z, h]) => {
    P.round(x, z, -0.6, 6, 13, 13, 20, C.CONCRETE, STONE, { cap: true }); P.round(x, z, 6, h - 27, 4.6, 4.2, 16, C.CONCRETE, 0xd9d5ca); for (const s of [-1, 1]) P.A.box(x + s * 4.6, 6, z, 1.6, h - 34, 3, C.PLAIN, 0xc7c3b8); P.round(x, z, h - 27, h - 19, 4.2, 9.5, 20, C.PLAIN, 0xe2dfd5); P.round(x, z, h - 19, h - 15.6, 9.5, 9.5, 20, C.GLASS, 0x6b8896); P.round(x, z, h - 15.6, h - 14, 10.6, 10.6, 20, C.PLAIN, 0xe2dfd5, { cap: true });
    P.round(x, z, h - 14, h - 9.6, 7.4, 7.4, 20, C.PLAIN, 0xcfccc2); P.round(x, z, h - 9.6, h - 8.8, 8.6, 9.4, 20, C.PLAIN, 0xe2dfd5, { cap: true }); P.round(x, z, h - 8.8, h - 4.6, 6.6, 7.9, 14, C.PLAIN, 0x1c252c); P.round(x, z, h - 4.6, h - 3.4, 8.6, 8.6, 20, C.PLAIN, 0xe2dfd5, { cap: true }); P.round(x, z, h - 3.4, h - 1.6, 3.4, 3.4, 10, C.METAL, 0xaab0b4, { cap: true });
    for (const [dx, dz, t] of [[5.5, 0, 6], [-5.5, 0, 4], [0, 5.5, 5]]) P.A.box(x + dx, h - 3.4, z + dz, 0.14, t, 0.14, C.PLAIN, 0xe8eaea); return [x, z];
  };
  // a taxiway's bridge over the expressway: its deck's edges and underside, a kerb along both; what one rolls on is the field's own paving, solid here
  const span = (P, R) => { P.walls(R, -1.5, 0.02, C.CONCRETE, 0xb4b1a8, 6); P.sheet(R, [], -1.5, C.CONCRETE, 0x8b8880, { up: false, solid: true }); for (const t of THREE.ShapeUtils.triangulateShape(R.map((p) => new THREE.Vector2(...p)), [])) { const [a, b, c] = t.map((i) => R[i]), up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0, q = up ? [a, b, c] : [a, c, b]; P.face(q.map((p) => V(p[0], 0.02, p[1])), 1.4); } };
  // one of its buildings; what it gives back: where the airport's name stands
  const build = (P, b, R) => { if (b.kind === 'hangar') { hangars(P, R, b.h); return null; } if (b.kind === 'parking') { garage(P, R, b.levels || 4); return null; } return make[b.name](P, R) || null; };
  // each terminal's number, on its front: x, z, which way it looks (yaw), how high, how big
  const NAMES = [['TERMINAL 1', 14137, 8729, -2.654, 12.4, 3], ['TERMINAL 5', 14862, 7815.4, 0, 6.6, 2.4], ['TERMINAL 7', 14319.6, 7896.5, 0.308, 10.2, 3.2], ['TERMINAL 8', 13893.6, 8435.6, 1.1, 16, 3.2], ['TERMINAL 4', 14623, 8318, -2.074, 13.2, 3.2]];
  return { build, tower, span, names: NAMES };
}
