// The street's cars as someone drives them (#875): the near model of a parked car (vehicles.glb), its windows apart from the rest so they can be seen through, and which bits of the traffic's
// pictures it wears, for the parts tools/models/parts/roadcars.mjs builds of it and the picture src/roadCar.js cuts out and paints.
//   node --import ./tools/test/node/setup.mjs tools/traffic/roadcars.mjs     again whenever vehicles.glb is built (tools/traffic/build.mjs), then tools/models/bake.mjs parts
// Writes tools/models/parts/roadcars.json: { car: { L, W, H, wheels: [x y z r], head, tail, body, glass, inner, wheel } }, each of the last four { v: base64 of int16 x y z in mm, n: of int8 x y z, u: of uint16 u v (1/65535,
// v from the bottom), i: of uint16 }; and src/roadCarCuts.js: { car: { size, cuts: [from x, y, w, h in the atlas, to x, y] } }. x across, y up from the ground, -z ahead; the wheel about its own middle
import { readFileSync, writeFileSync } from 'node:fs'; import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/addons/GLTFLoader.js'; import { MeshoptDecoder } from '../../vendor/addons/meshopt_decoder.module.js'; import { floatsOf } from '../../src/threeFast.js';

const CARS = ['sedan', 'hatch', 'compact', 'suv', 'wagon', 'coupe', 'sport', 'pickup', 'minivan', 'offroad', 'taxi', 'police', 'postvan', 'utility', 'towtruck', 'garbage', 'ambulance', 'firetruck', 'citybus', 'schoolbus', 'tanker', 'tug'], at = new URL('../../assets/traffic/', import.meta.url), b = readFileSync(new URL('vehicles.glb', at)), g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
g.scene.updateMatrixWorld(true); const { vehicles, atlas: [AW, AH] } = g.scene.userData, by = {}; g.scene.traverse((o) => { if (o.isMesh) by[o.name] = o; });
const read = (o) => { const A = o.geometry.attributes, n = A.position.count, P = floatsOf(A.position, 3, n).slice(), N = floatsOf(A.normal, 3, n).slice(), U = floatsOf(A.uv, 2, n).slice(), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
  for (let i = 0; i < n; i++) { v.fromArray(P, i * 3).applyMatrix4(o.matrixWorld).toArray(P, i * 3); v.fromArray(N, i * 3).applyMatrix3(nm).normalize().toArray(N, i * 3); U[i * 2] *= AW; U[i * 2 + 1] *= AH; } return { P, N, U, I: o.geometry.index.array }; };
// the pictures it wears: triangles whose places in the atlas lie together (a car's paint, its lamps and its wheels are tiles of their own, its windows a small flat one)
const GAP = 24, box = (G, k) => { const o = [Infinity, Infinity, -Infinity, -Infinity]; for (let q = 0; q < 3; q++) { const i = G.I[k + q], x = G.U[i * 2], y = G.U[i * 2 + 1]; o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], y); } return o; };
function tiles(L) { const T = []; for (const G of L) for (let k = 0; k < G.I.length; k += 3) { let c = box(G, k); for (let j = T.length - 1; j >= 0; j--) { const t = T[j]; if (c[0] < t[2] + GAP && c[2] > t[0] - GAP && c[1] < t[3] + GAP && c[3] > t[1] - GAP) { c = [Math.min(c[0], t[0]), Math.min(c[1], t[1]), Math.max(c[2], t[2]), Math.max(c[3], t[3])]; T.splice(j, 1); } } T.push(c); } return T; }
// what each of its triangles is: 'body', 'glass', 'inner' (the roof's and the pillars' faces that look into it) or 'blind': what stands in for an inside in the parked one, a black plate across it at
// the windows' foot and black shapes of seats, a wheel and a mirror over that. H: how high it is
function sorted(G, isGlass, H, back) {
  const n = G.I.length / 3, kind = Array(n).fill('body'), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], at = (k, q, e) => G.P[G.I[k * 3 + q] * 3 + e], pane = (k) => isGlass(box(G, k * 3)) && [0, 1, 2].every((q) => at(k, q, 2) < back);
  { let top = 0; for (let k = 0; k < n; k++) if (pane(k)) for (let q = 0; q < 3; q++) if (Math.abs(at(k, q, 0)) > 0.4) top = Math.max(top, at(k, q, 1)); if (top) H = Math.min(H, top + 0.1); } /* (the cab's roof: not a lamp bar on it, nor the box behind it) */
  for (let k = 0; k < n; k++) if (isGlass(box(G, k * 3))) { kind[k] = 'glass'; if (!pane(k) || [0, 1, 2].some((q) => at(k, q, 1) < 0.45 * H) /* (a glass door) */ || (at(k, 0, 1) + at(k, 1, 1) + at(k, 2, 1)) / 3 < 0.6 * H) continue; /* (over its lamps: no window) */ for (let q = 0; q < 3; q++) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], at(k, q, e)); hi[e] = Math.max(hi[e], at(k, q, e)); } }
  // its loose pieces: corners in the same 2 mm are one
  const up = new Map(), root = (a) => { while (up.get(a) !== a) { up.set(a, up.get(up.get(a))); a = up.get(a); } return a; }, key = (k, q) => { const a = [0, 1, 2].map((e) => Math.round(at(k, q, e) * 500)).join(); if (!up.has(a)) up.set(a, a); return a; };
  const own = []; for (let k = 0; k < n; k++) { const a = root(key(k, 0)); for (let q = 1; q < 3; q++) up.set(root(key(k, q)), a); own.push(key(k, 0)); }
  const B = new Map(); for (let k = 0; k < n; k++) { if (kind[k] === 'glass') continue; const r = root(own[k]), b = B.get(r) || [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let q = 0; q < 3; q++) for (let e = 0; e < 3; e++) { b[e] = Math.min(b[e], at(k, q, e)); b[e + 3] = Math.max(b[e + 3], at(k, q, e)); } B.set(r, b); }
  const mid = [0, lo[1] - 0.1, (lo[2] + hi[2]) / 2], foot = lo[1];
  for (let k = 0; k < n; k++) {
    if (kind[k] === 'glass') continue; const b = B.get(root(own[k])); if (b[0] > lo[0] - 0.02 && b[3] < hi[0] + 0.02 && b[2] > lo[2] && b[5] < hi[2] && b[1] > foot - 0.25 && b[4] < H - 0.04) { kind[k] = 'blind'; continue; }
    const c = [0, 1, 2].map((e) => (at(k, 0, e) + at(k, 1, e) + at(k, 2, e)) / 3), u = [0, 1, 2].map((e) => at(k, 1, e) - at(k, 0, e)), v = [0, 1, 2].map((e) => at(k, 2, e) - at(k, 0, e)), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...N) || 1;
    if (Math.abs(c[0]) > hi[0] || c[2] < lo[2] || c[2] > hi[2] || c[1] < foot - 0.12) continue;
    if (N[1] / l > 0.9 && c[1] < foot + (l > 0.12 ? 0.3 : 0.12)) /* (a school bus's side windows start higher than its windscreen: its plate too) */ kind[k] = 'blind'; else if (N.reduce((t, x, e) => t + (x / l) * (mid[e] - c[e]), 0) > 0.05) kind[k] = 'inner';
  }
  return kind;
}
const CAB = { ambulance: -0.7, firetruck: -1.2, towtruck: -1.9 }; // (how far back the cab goes where there are windows, or lamps, behind it too)
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), out = {}, cutsOf = {};
for (const id of CARS) {
  const M = vehicles[id], body = read(by[`${id}_lod0`]), wheel = read(by[`${id}_wheel0`]), T = tiles([body, wheel]), of = (G, t) => { let a = 0; for (let k = 0; k < G.I.length; k += 3) { const c = box(G, k); if (c[0] < t[0] || c[1] < t[1] || c[2] > t[2] || c[3] > t[3]) continue; const [p, q, r] = [0, 1, 2].map((e) => new THREE.Vector3().fromArray(G.P, G.I[k + e] * 3)); a += q.sub(p).cross(r.sub(p)).length() / 2; } return a; },
    by_ = T.map((t) => [of(body, t), t]).sort((p, q) => q[0] - p[0]).slice(1).filter(([a]) => a > 0.3), flat = (by_.find(([, t]) => t[2] - t[0] < 32 && t[3] - t[1] < 32) || by_[0] || []).slice(1), worn = T.filter((t) => !flat.includes(t)).sort((p, q) => q[3] - q[1] - (p[3] - p[1]));
  /* (its windows: the flat tile it wears most of, or what it wears most of after its paint; the airport's tug has none, they are painted on) */
  const cuts = []; let x = 0, high = 0; for (const t of worn) { const X = Math.max(0, Math.floor(t[0]) - 3), Y = Math.max(0, Math.floor(t[1]) - 3), w = Math.ceil(t[2]) + 3 - X, h = Math.ceil(t[3]) + 3 - Y; cuts.push([X, Y, w, h, x, 0]); x += w; high = Math.max(high, h); }
  const size = [Math.ceil(x / 16) * 16, Math.ceil(high / 16) * 16];
  const K = sorted(body, (c) => flat.length && c[0] >= flat[0][0] - 1 && c[2] <= flat[0][2] + 1 && c[1] >= flat[0][1] - 1 && c[3] <= flat[0][3] + 1, M.H, CAB[id] ?? Infinity);
  const keep = (G, kinds, want, off = [0, 0, 0]) => {
    const P = [], N = [], U = [], I = [], seen = new Map(); for (let k = 0; k < G.I.length; k += 3) { const c = box(G, k); if (kinds && kinds[k / 3] !== want) continue; const cut = want === 'glass' ? null : cuts.find((q) => c[0] >= q[0] && c[1] >= q[1] && c[2] <= q[0] + q[2] && c[3] <= q[1] + q[3]);
      for (let q = 0; q < 3; q++) { const i = G.I[k + q]; if (!seen.has(i)) { seen.set(i, seen.size); for (let e = 0; e < 3; e++) { P.push(Math.round((G.P[i * 3 + e] - off[e]) * 1000)); N.push(Math.round(G.N[i * 3 + e] * 127)); } U.push(...(cut ? [(G.U[i * 2] - cut[0] + cut[4]) / size[0], 1 - (G.U[i * 2 + 1] - cut[1] + cut[5]) / size[1]] : [0, 0]).map((f) => Math.round(f * 65535))); } I.push(seen.get(i)); } }
    return { v: b64(Int16Array.from(P)), n: b64(Int8Array.from(N)), u: b64(Uint16Array.from(U)), i: b64(Uint16Array.from(I)), tris: I.length / 3 }; };
  out[id] = { L: M.L, W: M.W, H: M.H, wheels: M.wheels, head: M.head, tail: M.tail, cab: CAB[id], body: keep(body, K, 'body'), glass: keep(body, K, 'glass'), inner: keep(body, K, 'inner'), wheel: keep(wheel, null, '') }; cutsOf[id] = { size, cuts };
  { const ax = []; for (const [x, , z, r] of M.wheels) { const a = ax.find((o) => Math.abs(o.z / o.n - z) < 0.5); if (a) { a.z += z; a.x += Math.abs(x); a.n++; a.r += r; } else ax.push({ z, x: Math.abs(x), n: 1, r }); } ax.sort((a, b) => a.z / a.n - b.z / b.n); const r = ax.reduce((t, a) => t + a.r, 0) / M.wheels.length, f = (v) => +v.toFixed(3); console.log(`  {cars::${id}, "${id}", ${f(r - 0.236)}, ${ax.length}, {${ax.map((a) => `{${f(a.z / a.n)}, ${f(a.x / a.n)}}`).join(', ')}}, 0.45}, // r ${f(r)}`); } // (kern/roadcar.h's row)
  console.log(`${id}: body ${out[id].body.tris}, windows ${out[id].glass.tris}, roof and pillars inside ${out[id].inner.tris}, left out ${K.filter((k) => k === 'blind').length}, a wheel ${out[id].wheel.tris} triangles; picture ${size.join(' x ')} of ${cuts.length}`);
}
writeFileSync(new URL('../models/parts/roadcars.json', import.meta.url), JSON.stringify(out) + '\n');
writeFileSync(new URL('../../src/roadCarCuts.js', import.meta.url), `// Made by tools/traffic/roadcars.mjs: which bits of the traffic's pictures (assets/traffic/atlas.webp, 4096 wide; data.webp, half that) each car someone can drive wears: [from x, y, w, h, to x, y] in a picture of its own\nexport const CUTS = ${JSON.stringify(cutsOf)};\n`);
process.exit(0);
