// Node suite: the natural ground in compiled code (kern/field.cpp, src/fieldK.js) at each place: a whole grid of heights is what a point asked by itself gives (World.rawHeight),
// all finite; the terrain bake's normals and occlusion and its shadows on itself are made, the same twice. (The land past the core: suite outland.)
import { heightGrid, bakeNormals, fieldOf, shadowTracer } from '../../src/fieldK.js';

export const nodeSuite = { files: ['src/fieldK.js', 'src/kernMod.js', 'kern/field.cpp', 'kern/geo.h', 'kern/mem.h', 'kern/common.h', 'vendor/kern/game.js', 'kern/placeData.h', 'kern/airportPlan.h', 'src/realworld.js', 'src/airportGround.js', 'src/stuntPark.js', 'src/world.js', 'tools/test/field.js'] };
const PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export function cases() { return PLACES.map((id) => ({ id, world: id, cost: id === 'nyc' ? 3 : 2 })); }

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), w = (await worldAt(c.world)).world, D = w.real, out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) });
  const F = fieldOf(D), H = D.hi, R = D.far, n = 130;
  if (!F) return [{ name: `${c.id}: the compiled field starts`, ok: false, why: 'no instance' }];
  const G = { core: { x0: -w.half, z0: -w.half, sx: w.size / (n - 1) }, airport: { x0: -1500, z0: -1700, sx: 13.7 }, 'the detailed edge': { x0: H.x0 - 600, z0: H.z0 - 700, sx: 17.3 }, 'the coarse edge': { x0: R.x0 - 500, z0: R.z0 - 500, sx: 41 } };
  const bad = []; let pts = 0;
  for (const [name, g] of Object.entries(G)) { const a = { ...g, ni: n, nj: n }, K = heightGrid(w, new Float32Array(n * n), a); let off = 0;
    for (let j = 0; j < n; j += 3) for (let i = 0; i < n; i += 3) { const h = Math.fround(w.rawHeight(a.x0 + i * a.sx, a.z0 + j * a.sx)); if (!Object.is(K[j * n + i], h)) off++; pts++; }
    if (off || K.some((h) => !Number.isFinite(h) || h < -12000 || h > 9000)) bad.push(`${name}: ${off} not the point's`); }
  ok('heights over whole grids are the points\' own, and all finite', !bad.length, bad.join('; ') || `${pts} points looked at`);
  { const N = 200, pad = 6, PW = N + 1 + 2 * pad, Hp = new Float32Array(PW * PW); for (let j = 0; j < PW; j++) for (let i = 0; i < PW; i++) Hp[j * PW + i] = w.sampleHi(-3000 + i * 40, -3000 + j * 40);
    const n1 = N + 1, cs = w.size / w.coreK / w.q.bake, bake = () => { const K = { alb: new Uint8Array(n1 * n1 * 4), nor: new Uint8Array(n1 * n1 * 4) }; bakeNormals(Hp, N, pad, 40, Math.max(1, Math.round((2 * cs) / 40)), Math.max(1, Math.round((10 * cs) / 40)), K.nor, K.alb); return K; }, A = bake(), B = bake();
    ok('the terrain bake\'s normals and occlusion', new Set(A.nor).size > 20 && Buffer.from(A.nor).equals(Buffer.from(B.nor)) && Buffer.from(A.alb).equals(Buffer.from(B.alb)), `${new Set(A.nor).size} values`); }
  { const SR = 97, L = [0.8, 0.12, 0.35], hl = Math.hypot(L[0], L[2]), K = shadowTracer(w.Hh, w.hR, w.half, w.hStep, SR, w.size, L[0] / hl, L[2] / hl, L[1] / hl), A = new Uint8Array(SR * SR);
    for (let j = 0; j < SR; j += K.step) A.set(K.rows(j, Math.min(SR, j + K.step)), j * SR);
    const dark = A.filter((v) => v < 254).length; ok('the terrain\'s shadow on itself, under a low sun', dark > 0 && dark < A.length, `${dark} of ${A.length} shaded`); }
  return out;
}
