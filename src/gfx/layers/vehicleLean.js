/* The paint bake for the lean vehicle programs (#642 vehicle lean adopt; gfx/materials/vehicle_lean.mat, CONVENTIONS.md "A
   cheap vehicle program"). Pure build-side code: no three, no core.

   A livery layer (liveries.js LIV_GLSL) is a function of the vehicle-space position (livPos), so over a triangle that no
   layer's edge crosses the paint is one colour: its corners carry it (CUSTOM0) and it draws with a program holding no
   livery code. A triangle a band's edge, a checker line, a flame or a decal crosses is an "edge" triangle: its corners
   carry the paint of the layers before the first one that varies over it (the base), and it draws with _e1 / _e2 / _e3,
   which evaluate per pixel only the layers from there on (their rows per vertex, CUSTOM2.w). Edge triangles with more
   than 3 such layers (the bikes' merged skins) are split further (MANY levels, #642 vehicles rest) until at most 3 cross
   each child; a child still crossed by more after them draws on _e3 with its first 3 (stats.trimTris: the layers
   above them lost over it). Such a triangle never split stays a FALLBACK triangle: today's mesh, today's program.
   The classification is conservative (vehicle_census.py's test): a triangle called plain is one colour for sure.

   The edge share is cut by subdividing edge triangles on the build side (SUB levels): each marked edge is split at its
   midpoint in every triangle that has it (found by position, across attribute seams), so no T-junction is made; the
   children are classified again, and the ones no edge crosses go to the plain range.

   src: one batch's (or one mesh's) source vertices, as flat arrays (vehicle.js leanSource):
     P (xyz, the geometry's), N (xyz, unit), T (uv1 for the skin's panel map, already through its transform and the part's
     size), L (livPos xyz), C (vertex colour rgb x the hangar light), R (roughness, metalness), part (row), mask (the
     livery's layer mask), cab (or none: 1 where the cabin's light changes anything: a fallback corner) */

export const LEAN = { on: true, sub: 2, subMin: 0.06, many: 2 }; /* (sub: subdivision levels of edge triangles; subMin: only edges longer than this, m; many: more levels for those more than 3 layers cross) */
const EPS = 1e-6;
/* the lean vertices' attributes (vehicle_lean.mat's) over the buffers: positions, tangents, uv, the three vec4s, and with win the second map's uv */
export const LEAN_ATTRS = (win) => [
  { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 },
  { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
  { slot: 'uv0', type: 'f32x2', buffer: win ? 4 : 2, offset: 0, stride: 8 },
  { slot: 'uv1', type: 'f32x2', buffer: 2, offset: 0, stride: 8 },
  ...[0, 1, 2].map((k) => ({ slot: 'custom' + k, type: 'f32x4', buffer: 3, offset: 16 * k, stride: 48 })),
];

/* one layer's record (liveries.js compile: 6 RGBA32F texels a row) */
export function layersOf(data, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = (k) => [0, 1, 2, 3].map((c) => data[(i * 6 + k) * 4 + c]);
    const t0 = r(0), t1 = r(1), A = r(2), B = r(3), bmin = r(4), bmax = r(5);
    out.push({ t0, t1, A, B, bmin, bmax, type: Math.round(t0[0]), fl: Math.round(t0[1]), proj: Math.round(t0[2]) });
  }
  return out;
}

/* a layer over a triangle (corners p0, p1, p2 in livPos; n its unit normal there):
   { s: 0 } paints nothing; { s: 1, c, k } one colour c at coverage k all over; { s: 2 } varies inside it */
const OFF = { s: 0 }, EDGE = { s: 2 };
function overTri(l, p3, n) {
  const fold = (l.fl & 1) !== 0;
  if (fold) { const sx = p3.map((p) => Math.sign(p[0])); if (sx.some((s) => s > 0) && sx.some((s) => s < 0)) return boxMiss(l, p3.map((p) => [Math.abs(p[0]), p[1], p[2]])) ? OFF : EDGE; }
  const q = fold ? p3.map((p) => [Math.abs(p[0]), p[1], p[2]]) : p3;
  if (boxMiss(l, q)) return OFF;
  if (q.some((x) => x.some((v, k) => v < l.bmin[k] || v > l.bmax[k]))) return EDGE; /* (the box's own side crosses it) */
  const { A, B, t0, t1 } = l, proj = l.proj;
  if (l.type === 1) {
    const g = Math.hypot(A[0], A[1], A[2]), vs = q.map((x) => x[0] * A[0] + x[1] * A[1] + x[2] * A[2] + A[3]);
    const wave = Math.abs(t0[3]), w = B[3] + 1e-4 * g + EPS;
    let lo = Math.min(...vs) - wave, hi = Math.max(...vs) + wave;
    if (B[2] > 0) { const P = B[2]; if (hi - lo >= P * 0.5) return EDGE; const s = P * Math.floor(lo / P); lo -= s; hi -= s; if (hi >= P - w || lo <= w) return EDGE; }
    const cross = (e) => lo <= e + w && hi >= e - w;
    if (cross(B[0]) || cross(B[1])) return EDGE;
    const m = (lo + hi) / 2; return m >= B[0] && m <= B[1] ? { s: 1, c: t1.slice(0, 3), k: Math.min(1, Math.max(0, t1[3])) } : OFF;
  }
  if (l.type === 2) {
    if (proj === 3) return EDGE;
    const cell = q.map((x) => { const uv = proj === 0 ? [x[2], x[1]] : proj === 1 ? [x[0], x[2]] : [x[0], x[1]]; return [Math.floor((uv[0] - A[1]) / A[0]), Math.floor((uv[1] - A[2]) / A[0])]; });
    if (cell.some((c) => c[0] !== cell[0][0] || c[1] !== cell[0][1])) return EDGE;
    const par = (((cell[0][0] + cell[0][1]) % 2) + 2) % 2;
    return { s: 1, c: par < 0.5 ? t1.slice(0, 3) : B.slice(0, 3), k: Math.min(1, Math.max(0, t1[3])) };
  }
  const lo = [0, 1, 2].map((k) => Math.min(q[0][k], q[1][k], q[2][k])), hi = [0, 1, 2].map((k) => Math.max(q[0][k], q[1][k], q[2][k]));
  if (l.type === 3) {
    const u0 = (lo[2] - A[0]) / A[1], u1 = (hi[2] - A[0]) / A[1], w0 = proj === 0 ? (lo[1] - A[2]) / A[3] : lo[0] / A[3], w1 = proj === 0 ? (hi[1] - A[2]) / A[3] : hi[0] / A[3];
    return Math.max(u0, u1) > -0.03 && Math.min(u0, u1) < 1.01 && Math.max(w0, w1) > -1.16 && Math.min(w0, w1) < 1.16 ? EDGE : OFF;
  }
  if (l.type === 4) {
    const face = Math.abs(proj === 0 ? n[0] : proj === 1 ? n[1] : n[2]); if (face <= 0.15 - 1e-3) return OFF;
    const ax = proj === 0 ? [2, 1] : proj === 1 ? [0, 2] : [0, 1], hs = [Math.abs(A[2]) / 2, Math.abs(A[3]) / 2];
    const c = [A[0], A[1]];
    return hi[ax[0]] >= c[0] - hs[0] - EPS && lo[ax[0]] <= c[0] + hs[0] + EPS && hi[ax[1]] >= c[1] - hs[1] - EPS && lo[ax[1]] <= c[1] + hs[1] + EPS ? EDGE : OFF;
  }
  return OFF;
}
function boxMiss(l, q) { for (let k = 0; k < 3; k++) { const a = Math.min(q[0][k], q[1][k], q[2][k]), b = Math.max(q[0][k], q[1][k], q[2][k]); if (b < l.bmin[k] || a > l.bmax[k]) return true; } return false; }

/* a triangle's paint: { plain: true, c } (the livery's colour over it, from the base colour), or { c (the base: the layers
   before the first that varies), rows: [layer...] (the layers from there on that paint anything) } */
export function triPaint(layers, mask, base, p3, n) {
  let c = base, rows = null;
  for (let i = 0; i < layers.length; i++) {
    if (!(mask & (1 << i))) continue;
    const r = overTri(layers[i], p3, n);
    if (r.s === 0) continue;
    if (r.s === 1 && r.k >= 1 - EPS) { c = r.c; rows = null; continue; } /* (opaque all over: what was under it is gone) */
    if (r.s === 1 && !rows) { c = [0, 1, 2].map((k) => c[k] + (r.c[k] - c[k]) * r.k); continue; }
    (rows ||= []).push(i);
  }
  return rows ? { plain: false, c, rows } : { plain: true, c };
}

/* the normal's shortest arc from +Z (CONVENTIONS.md), int16 */
function quat(nx, ny, nz, out, o) {
  let x, y, z, w;
  if (nz < -0.99999) { x = 1; y = 0; z = 0; w = 0; } else { x = -ny; y = nx; z = 0; w = 1 + nz; const s = 1 / Math.hypot(x, y, z, w); x *= s; y *= s; w *= s; }
  out[o] = Math.round(x * 32767); out[o + 1] = Math.round(y * 32767); out[o + 2] = Math.round(z * 32767); out[o + 3] = Math.round(w * 32767);
}

/* subdivision: one level over tris (flat array of source indices, growing src), splitting the edges of the triangles mark(t)
   says (longer than min); returns { tris, par: the old index of each triangle left whole, else -1 }, or null when nothing
   splits. Midpoints by position key so both sides of a seam split alike */
function subdivide(src, tris, mark, min) {
  const P = src.P, pid = src.pid, E = 67108864, key = (a, b) => { const x = pid[a], y = pid[b]; return x < y ? x * E + y : y * E + x; };
  const len = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  const marked = new Set(), nt = tris.length / 3;
  for (let t = 0; t < nt; t++) { if (mark(t) !== 1) continue; const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2]; if (len(a, b) > min) marked.add(key(a, b)); if (len(b, c) > min) marked.add(key(b, c)); if (len(c, a) > min) marked.add(key(c, a)); }
  for (let t = 0; t < nt; t++) { if (mark(t) !== 2) continue; const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2]; marked.delete(key(a, b)); marked.delete(key(b, c)); marked.delete(key(c, a)); } /* (a fallback triangle keeps its edges whole) */
  if (!marked.size) return null;
  const mids = new Map(), mid = (a, b) => { const k = a < b ? a * E + b : b * E + a; let m = mids.get(k); if (m === undefined) { m = addMid(src, a, b, key(a, b)); mids.set(k, m); } return m; };
  const out = [], par = [], own = []; /* (own: each new triangle's parent: its range, #642 vehicles rest) */
  for (let t = 0; t < nt; t++) {
    const v0 = tris[t * 3], v1 = tris[t * 3 + 1], v2 = tris[t * 3 + 2], e0 = marked.has(key(v0, v1)), e1 = marked.has(key(v1, v2)), e2 = marked.has(key(v2, v0));
    const n = e0 + e1 + e2;
    if (!n) { out.push(v0, v1, v2); par.push(t); own.push(t); continue; }
    const v = [v0, v1, v2], e = [e0, e1, e2];
    if (n === 3) { const m0 = mid(v0, v1), m1 = mid(v1, v2), m2 = mid(v2, v0); out.push(v0, m0, m2, m0, v1, m1, m2, m1, v2, m0, m1, m2); par.push(-1, -1, -1, -1); own.push(t, t, t, t); continue; }
    if (n === 1) { const i = e.indexOf(true), a = v[i], b = v[(i + 1) % 3], c = v[(i + 2) % 3], m = mid(a, b); out.push(a, m, c, m, b, c); par.push(-1, -1); own.push(t, t); continue; }
    par.push(-1, -1, -1); own.push(t, t, t);
    const i = e.indexOf(false), a = v[(i + 1) % 3], b = v[(i + 2) % 3], c = v[i]; /* (marked: a-b and b-c; whole: c-a) */
    const m1 = mid(a, b), m2 = mid(b, c); out.push(m1, b, m2, a, m1, m2, a, m2, c);
  }
  return { tris: out, par, own };
}
/* the position ids (one per distinct position: both sides of a seam are one) */
export function positionIds(src) {
  const ids = new Map(), P = src.P, pid = (src.pid = []);
  for (let i = 0; i < src.n; i++) { const k = P[i * 3] + ',' + P[i * 3 + 1] + ',' + P[i * 3 + 2]; let v = ids.get(k); if (v === undefined) { v = ids.size; ids.set(k, v); } pid[i] = v; }
  src.pidN = ids.size; src.pidOf = new Map();
}
function addMid(src, a, b, ek) {
  const i = src.n++;
  let q = src.pidOf.get(ek); if (q === undefined) { q = src.pidN++; src.pidOf.set(ek, q); } src.pid[i] = q; /* (the same midpoint on both sides of a seam) */
  for (const [k, w] of [['P', 3], ['L', 3], ['C', 3], ['T', 2], ['R', 2], ...(src.T2 ? [['T2', 2]] : [])]) { const A = src[k]; for (let c = 0; c < w; c++) A[i * w + c] = (A[a * w + c] + A[b * w + c]) * 0.5; }
  const N = src.N; let x = N[a * 3] + N[b * 3], y = N[a * 3 + 1] + N[b * 3 + 1], z = N[a * 3 + 2] + N[b * 3 + 2]; const s = 1 / (Math.hypot(x, y, z) || 1); N[i * 3] = x * s; N[i * 3 + 1] = y * s; N[i * 3 + 2] = z * s;
  src.part[i] = src.part[a]; src.mask[i] = src.mask[a]; if (src.cab) src.cab[i] = src.cab[a] || src.cab[b];
  return i;
}

const triNormal = (L, a, b, c) => {
  const ux = L[b * 3] - L[a * 3], uy = L[b * 3 + 1] - L[a * 3 + 1], uz = L[b * 3 + 2] - L[a * 3 + 2], vx = L[c * 3] - L[a * 3], vy = L[c * 3 + 1] - L[a * 3 + 1], vz = L[c * 3 + 2] - L[a * 3 + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, s = Math.hypot(x, y, z); return [x / (s || 1), y / (s || 1), z / (s || 1), s / 2];
};
const pt = (L, i) => [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]];

/* the bake: src (above), mat { diffuse [r, g, b], rough, metal, cc, w (grime k, or the glass's opacity) }, livery
   { layers, n } or null, full / lod triangle lists in source indices (lod may be null). Returns the lean vertex buffers
   and per index list the ranges by program slot (0 plain, 1-3 the edge programs, 4 fallback: source indices, today's
   mesh), plus counts */
/* the bake run at once (the flight's build, the hangar's meshes drawn by themselves) */
export function bake(src, mat, liv, full, lod, rt) { const g = bakeSteps(src, mat, liv, full, lod, rt); let r; while (!(r = g.next()).done); return r.value; }
/* the bake in steps (the hangar's repaint: vehicle.js leanStep runs it a few ms a frame): it yields every STEP triangles */
const STEP = 2048;
/* rt (optional, #642 vehicles rest): { full, lod } the triangle count of each range in full / lod (a parked plane's, a
   boat's): the result's runs then hold per program slot each range's triangle count, in the slot's order */
export function* bakeSteps(src, mat, liv, full, lod, rt) {
  const n0 = src.n, stats = { srcTris: full.length / 3, plainArea: 0, edgeArea: 0, fallbackTris: 0, subTris: 0, trimTris: 0, trimArea: 0 };
  const base = mat.diffuse, layers = liv?.layers || null;
  const paintOf = (a, b, c) => {
    if (!layers) return { plain: true, c: base };
    const m = src.mask[a] | 0; if (!m) return { plain: true, c: base };
    const L = src.L, n = triNormal(L, a, b, c);
    return triPaint(layers, m, base, [pt(L, a), pt(L, b), pt(L, c)], n);
  };
  /* the grey of a corner's colour (an edge triangle's corners multiply after the slots: one scalar) */
  const grey = (i) => { const C = src.C, r = C[i * 3], g = C[i * 3 + 1], b = C[i * 3 + 2]; return Math.abs(r - g) < 1e-3 && Math.abs(r - b) < 1e-3 ? r : -1; };
  const classify = function* (tris, par, old) { const out = []; for (let t = 0; t < tris.length / 3; t++) { if (t % STEP === STEP - 1) yield; if (par && par[t] >= 0) { out.push(old[par[t]]); continue; } const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2], p = paintOf(a, b, c);
    if (!p.plain && (grey(a) < 0 || grey(b) < 0 || grey(c) < 0)) p.fall = true;
    else if (!p.plain && p.rows.length > 3) p.fall = p.many = true; /* (split further: MANY) */
    if (src.cab && (src.cab[a] || src.cab[b] || src.cab[c])) { p.fall = true; p.many = false; } /* (inside the cabin: its light is today's program's) */
    out.push(p); } return out; };
  /* (each triangle's range: rt's counts, carried through the subdivision) */
  const rangesOf = (counts) => { const g = []; counts.forEach((c, k) => { for (let j = 0; j < c; j++) g.push(k); }); return g; };
  let tris = Array.from(full), cls = yield* classify(tris), rg = rt ? rangesOf(rt.full) : null;
  /* subdivision of the edge triangles (not in a glass or an unliveried batch); then the ones more than 3 layers cross, alone */
  const many = mat.many ?? LEAN.many, sub = mat.sub ?? LEAN.sub; /* (another layer's vehicle: 0, leanOther: a merged parked plane's skin split that far grew 10-fold; its many-layer triangles stay fallback, #642 vehicles rest) */
  if (layers && sub + many > 0 && cls.some((p) => !p.plain && (!p.fall || (p.many && many)))) { positionIds(src); yield; }
  for (let lv = 0; layers && src.pid && lv < sub + many; lv++) {
    const mark = lv < sub ? (t) => (cls[t].fall && (!cls[t].many || !many) ? 2 : cls[t].plain ? 0 : 1) : (t) => (cls[t].many ? 1 : cls[t].fall ? 2 : 0);
    if (lv >= sub && !cls.some((p) => p.many)) break;
    const r = subdivide(src, tris, mark, LEAN.subMin);
    yield; if (!r) { if (lv < sub) continue; break; } tris = r.tris; if (rg) rg = r.own.map((t) => rg[t]); cls = yield* classify(tris, r.par, cls);
  }
  stats.tris = tris.length / 3;
  /* the lean vertices: a plain copy of a source vertex (its full paint: the triangles' colour at it), an edge copy per
     (vertex, base, rows) */
  const V = { n: 0, P: [], N: [], T: [], T2: [], L: [], c0: [], c1: [], c2: [] }, plainOf = new Map(), edgeOf = new Map();
  const put = (i, c, packed) => {
    const o = V.n++; V.P.push(src.P[i * 3], src.P[i * 3 + 1], src.P[i * 3 + 2]); V.N.push(src.N[i * 3], src.N[i * 3 + 1], src.N[i * 3 + 2]); V.T.push(src.T[i * 2], src.T[i * 2 + 1]); if (src.T2) V.T2.push(src.T2[i * 2], src.T2[i * 2 + 1]);
    V.c0.push(c[0], c[1], c[2], src.part[i]); V.c1.push(src.R[i * 2], src.R[i * 2 + 1], mat.cc, mat.w); V.c2.push(src.L[i * 3], src.L[i * 3 + 1], src.L[i * 3 + 2], packed); return o;
  };
  /* (a vertex's copies: a short list per source vertex, its colours compared, no string keys: a repaint's bake is in the
     hangar's frame) */
  const plainV = (i, c) => { let l = plainOf.get(i); if (l) for (const e of l) if (e[0] === c[0] && e[1] === c[1] && e[2] === c[2]) return e[3];
    const C = src.C, o = put(i, [c[0] * C[i * 3], c[1] * C[i * 3 + 1], c[2] * C[i * 3 + 2]], 128 * 32768); if (!l) plainOf.set(i, (l = [])); l.push([c[0], c[1], c[2], o]); return o; };
  const edgeV = (i, p) => { const r = p.rows, rw = r[0] + 32 * (r[1] ?? r[0]) + 1024 * (r[2] ?? r[1] ?? r[0]), c = p.c; let l = edgeOf.get(i);
    if (l) for (const e of l) if (e[3] === rw && e[0] === c[0] && e[1] === c[1] && e[2] === c[2]) return e[4];
    const kq = Math.min(255, Math.round(grey(i) * 128)), o = put(i, c, rw + kq * 32768); if (!l) edgeOf.set(i, (l = [])); l.push([c[0], c[1], c[2], rw, o]); return o; };
  const L = src.L;
  const emit = function* (tris, cls, area, rg, nr) {
    const R = [[], [], [], [], []], C = rg ? R.map(() => new Array(nr).fill(0)) : null;
    for (let t = 0; t < tris.length / 3; t++) {
      if (t % STEP === STEP - 1) yield;
      const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2], ar = area ? triNormal(L, a, b, c)[3] : 0; let p = cls[t];
      /* (a triangle more than 3 layers cross that was split: its corners are not all today's, so it takes _e3 with its first 3) */
      if (p.fall && p.many && (a >= n0 || b >= n0 || c >= n0)) { p = { plain: false, c: p.c, rows: p.rows.slice(0, 3) }; if (area) { stats.trimTris++; stats.trimArea += ar; } }
      const k = p.fall ? 4 : p.plain ? 0 : p.rows.length; if (C) C[k][rg[t]]++;
      if (p.fall) { R[4].push(a, b, c); if (area) stats.fallbackTris++; continue; }
      if (p.plain) { R[0].push(plainV(a, p.c), plainV(b, p.c), plainV(c, p.c)); if (area && src.mask[a]) stats.plainArea += ar; continue; }
      R[p.rows.length].push(edgeV(a, p), edgeV(b, p), edgeV(c, p)); if (area) stats.edgeArea += ar;
    }
    if (C) R.runs = C;
    return R;
  };
  /* (subdivided midpoints are never in today's mesh: a fallback triangle was never split, its corners are source vertices < n0) */
  const nr = rt ? rt.full.length : 0, fullR = yield* emit(tris, cls, true, rg, nr), lodR = lod ? yield* emit(Array.from(lod), yield* classify(Array.from(lod)), false, rt?.lod ? rangesOf(rt.lod) : null, nr) : null;
  yield;
  stats.subTris = stats.tris - stats.srcTris; stats.n0 = n0; stats.verts = V.n;
  /* the buffers (vehicle_lean.mat's attributes) */
  const n = V.n, pos = new Float32Array(V.P), tan = new Int16Array(n * 4), uv = new Float32Array(V.T), cu = new Float32Array(n * 12), uv2 = src.T2 ? new Float32Array(V.T2) : null; /* (T2: a second map's uv, the windows) */
  for (let i = 0; i < n; i++) { quat(V.N[i * 3], V.N[i * 3 + 1], V.N[i * 3 + 2], tan, i * 4); for (let k = 0; k < 4; k++) { cu[i * 12 + k] = V.c0[i * 4 + k]; cu[i * 12 + 4 + k] = V.c1[i * 4 + k]; cu[i * 12 + 8 + k] = V.c2[i * 4 + k]; } }
  return { buffers: [pos, tan, uv, cu, ...(uv2 ? [uv2] : [])], attributes: LEAN_ATTRS(!!uv2), n, full: fullR, lod: lodR, stats };
}
