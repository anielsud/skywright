// Node suite: the natural ground in compiled code (kern/field.cpp, src/fieldK.js) is the JavaScript's, every bit, at each
// place: World.rawHeight over the core, across the detailed square's edge, round the airport and out past the streamed
// ground's edge; World.height; the layout's lattices; the terrain bake's normals, occlusion and shadows. (Its colours, and all the land past the core: suite outland.)
import { heightGrid, bakeNormals, rawHeights, latticeK, fieldOf, shadowTracer } from '../../src/fieldK.js';
import { groundGrid, latticeHeights } from '../../src/layout/rules.js';
import { bakeRef } from './ref/outland.js';
import { rawHeight } from './ref/place/netWork.js';
import { lent } from './node/place.mjs';

export const nodeSuite = { files: ['src/fieldK.js', 'src/kernMod.js', 'kern/field.cpp', 'kern/geo.h', 'kern/mem.h', 'kern/common.h', 'vendor/kern/field.js', 'kern/placeData.h', 'kern/airportPlan.h', 'src/realworld.js', 'src/airportGround.js', 'src/stuntPark.js', 'src/world.js', 'tools/test/field.js'] };
const PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export function cases() { return PLACES.map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 })); }
const diff = (A, B) => { let n = 0, first = -1; for (let k = 0; k < A.length; k++) if (!Object.is(A[k], B[k])) { n++; if (first < 0) first = k; } return n ? `${n} of ${A.length} differ, first at ${first}: ${A[first]} / ${B[first]}` : ''; };

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), w = (await worldAt(c.world)).world, D = w.real, out = [];
  const F = fieldOf(D), H = D.hi, R = D.far, n = 260, P = w.stuntPlan?.pads?.[0];
  if (!F) return [{ name: `${c.id}: the compiled field starts`, ok: false, why: 'no instance' }];
  const G = { core: { x0: -w.half, z0: -w.half, sx: w.size / (n - 1) }, airport: { x0: -1500, z0: -1700, sx: 13.7 }, gate: { x0: 380, z0: (w.gate?.z ?? 0) - 200, sx: 1.9 }, 'the detailed edge': { x0: H.x0 - 600, z0: H.z0 - 700, sx: 17.3 }, 'the coarse edge': { x0: R.x0 - 500, z0: R.z0 - 500, sx: 41 }, 'the hi grid': { x0: H.x0, z0: H.z0, sx: H.sp, i0: 900, j0: 700 }, ...(P ? { 'the stunt pad': { x0: P.x - 420, z0: P.z - 420, sx: 3.3 } } : {}) };
  const jh = (x, z) => rawHeight(w, x, z), js = (f) => lent(D, D.stream, f); /* (the JavaScript that was: a point's height, and its place's data) */ const bad = []; let pts = 0;
  for (const [name, g] of Object.entries(G)) for (const o of [{}, { snap: true }, { raw: true, snap: true }]) {
    const a = { ...g, ...o, ni: n, nj: n }, K = heightGrid(w, new Float32Array(n * n), a), J = new Float32Array(n * n);
    js(() => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = a.x0 + ((a.i0 || 0) + i) * a.sx, z = a.z0 + ((a.j0 || 0) + j) * a.sx, h = a.raw ? w.height(x, z) : jh(x, z); J[j * n + i] = a.snap ? w.shoreSnap(h) : h; } });
    const d = diff(J, K); pts += n * n; if (d) bad.push(`${name}${JSON.stringify(o)}: ${d}`);
  }
  out.push({ name: `${c.id}: heights over whole grids are rawHeight's and height's, bit for bit`, ok: !bad.length, why: bad.join('; ') || `${pts} heights in ${Object.keys(G).length} areas` });
  { const n2 = 40000, P2 = new Float64Array(n2 * 2), J = new Float64Array(n2); for (let k = 0; k < n2; k++) { const r = k % 4 ? w.half * 1.1 : 2500; P2[k * 2] = Math.sin(k * 1.7) * r; P2[k * 2 + 1] = Math.cos(k * 2.3) * r; J[k] = js(() => jh(P2[k * 2], P2[k * 2 + 1])); } const d = diff(J, rawHeights(w, P2)) || diff(J, Float64Array.from(J, (_, k) => w.rawHeight(P2[k * 2], P2[k * 2 + 1]))); out.push({ name: `${c.id}: heights at points are rawHeight's, bit for bit`, ok: !d, why: d || `${n2} points` }); }
  { const g = groundGrid(w), b = []; for (const [i0, j0] of [[1000, 900], [1300, 700], [600, 1100]]) { const lat = { i0, j0, ni: 48, nj: 45 }, d = diff(js(() => latticeHeights(Object.create(w, { rawHeight: { value: jh } }), g, lat)), latticeK(w, g, lat)); if (d) b.push(d); } out.push({ name: `${c.id}: the layout's lattices are latticeHeights', bit for bit`, ok: !b.length, why: b.join('; ') || `3 lattices, fine ${g.f || 0}` }); }
  { const N = 200, pad = 6, PW = N + 1 + 2 * pad, Hp = new Float32Array(PW * PW); for (let j = 0; j < PW; j++) for (let i = 0; i < PW; i++) Hp[j * PW + i] = w.sampleHi(-3000 + i * 40, -3000 + j * 40);
    const n1 = N + 1, cs = w.size / w.coreK / w.q.bake, K = { alb: new Uint8Array(n1 * n1 * 4), nor: new Uint8Array(n1 * n1 * 4) }, J = bakeRef(w, Hp, N, pad, -3000, -3000, 40, false); bakeNormals(Hp, N, pad, 40, Math.max(1, Math.round(2 * cs / 40)), Math.max(1, Math.round(10 * cs / 40)), K.nor, K.alb); const d = diff(J.nor, K.nor) || diff(J.alb, K.alb);
    out.push({ name: `${c.id}: the terrain bake's normals and occlusion are the JavaScript's`, ok: !d, why: d || `${n1 * n1} texels` }); }
  { const SR = 97, st = w.size / (SR - 1), L = [0.8, 0.12, 0.35], hl = Math.hypot(L[0], L[2]), K = shadowTracer(w.Hh, w.hR, w.half, w.hStep, SR, w.size, L[0] / hl, L[2] / hl, L[1] / hl), A = new Uint8Array(SR * SR), B = new Uint8Array(SR * SR);
    for (let j = 0; j < SR; j += K.step) { const e = Math.min(SR, j + K.step); A.set(K.rows(j, e), j * SR); }
    for (let j = 0; j < SR; j++) for (let i = 0; i < SR; i++) { const x = -w.half + i * st, z = -w.half + j * st, h0 = w.sampleHi(x, z) + 2; let sh = 1, t = st * 0.7; for (let s = 0; s < 48 && t < 9000; s++) { const d = h0 + t * (L[1] / hl) - w.sampleHi(x + (L[0] / hl) * t, z + (L[2] / hl) * t); sh = Math.min(sh, (d / t) * 14 + 0.5); if (sh <= 0) break; t += st * (0.6 + s * 0.12); } B[j * SR + i] = Math.min(1, Math.max(0, sh)) * 255; }
    const d = diff(B, A); out.push({ name: `${c.id}: the terrain's shadow on itself is the JavaScript's`, ok: !d, why: d || `${SR * SR} points, ${B.filter((v) => v < 254).length} shaded` }); }
  return out;
}
