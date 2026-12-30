// What stands in the stunt parks' paddock and is not built there: the tractor of a transporter (the airport's fuel tanker's, tools/traffic/build.mjs, without its tank) and two wheels of it, the game's own Dirt Bike
// and Dune Buggy as they come. Each thinned to what is seen from the lanes, a colour a triangle, the paint of its body left open: a team's (stunt.mjs team).
//   node --import ./tools/test/node/setup.mjs tools/models/parks/pitstock.mjs     writes pitstock.json, which the parks are built from; only when one of them should look different (needs python3 with Pillow, for the tanker's picture)
// pitstock.json: { name: { pal: [0xrrggbb, ...; the first: the team's], v: base64 of int16 x y z in mm, n: of int8 x y z, c: of uint8 a corner, i: of uint16 } }; x across, y up from the ground, -z ahead
import { readFileSync, writeFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import * as THREE from 'three';
const FILE = new URL('./pitstock.json', import.meta.url), T = { v: Int16Array, n: Int8Array, c: Uint8Array, i: Uint16Array };
let read = null;
// a piece by name: { v (m), n, c, i, pal }
export function stock(name) { read ||= JSON.parse(readFileSync(FILE, 'utf8')); const o = { pal: read[name].pal }; for (const k in T) { const b = Buffer.from(read[name][k], 'base64'); o[k] = new T[k](b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); } return o; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GLTFLoader } = await import('../../../vendor/addons/GLTFLoader.js'), { MeshoptDecoder } = await import('../../../vendor/addons/meshopt_decoder.module.js'), { MeshoptSimplifier: S } = await import('../../../vendor/addons/meshopt_simplifier.module.js'), { floatsOf } = await import('../../../src/threeFast.js');
  const { makePresets } = await import('../../../src/design.js'), { scenery } = await import('../../../src/scenery.js'); await S.ready; S.useExperimentalFeatures = true;
  const at = new URL('../../../assets/traffic/', import.meta.url), b = readFileSync(new URL('vehicles.glb', at)), g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); g.scene.updateMatrixWorld(true);
  const px = execFileSync('python3', ['-c', 'import sys;from PIL import Image;i=Image.open(sys.argv[1]).convert("RGB");sys.stdout.buffer.write(b"%d %d\\n"%i.size+i.tobytes())', fileURLToPath(new URL('atlas.webp', at))], { maxBuffer: 1 << 28 }), nl = px.indexOf(10), [W, H] = px.subarray(0, nl).toString().split(' ').map(Number);
  const hex = (r, g, b) => (r << 16) | (g << 8) | b, out = {}, v = new THREE.Vector3(), clamp = (x, n) => Math.min(n - 1, Math.max(0, x | 0));
  // tris: [{ p: 9 numbers, n: 9 numbers, c: a colour, 0xrrggbb, or -1: the team's }] -> kept, in about so many triangles
  function keep(name, tris, most) {
    const pal = [-1], P = [], N = [], C = [], I = [], seen = new Map(), near = (c) => { let k = pal.indexOf(c); if (k >= 0) return k; for (k = 1; k < pal.length; k++) { let d = 0; for (const s of [16, 8, 0]) d += Math.abs(((c >> s) & 255) - ((pal[k] >> s) & 255)); if (d < 36) return k; } return pal.push(c) - 1; };
    for (const t of tris) { const c = near(t.c); for (let q = 0; q < 3; q++) { const p = t.p.slice(q * 3, q * 3 + 3).map((x) => Math.round(x * 1000)), n = t.n.slice(q * 3, q * 3 + 3).map((x) => Math.round(x * 16)), key = `${p}|${n}|${c}`; if (!seen.has(key)) { seen.set(key, C.length); P.push(...p.map((x) => x / 1000)); N.push(...t.n.slice(q * 3, q * 3 + 3)); C.push(c); } I.push(seen.get(key)); } }
    const n = C.length, A = new Float32Array(n * 4); for (let i = 0; i < n; i++) A.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], C[i]], i * 4);
    const [X] = S.simplifyWithAttributes(Uint32Array.from(I), Float32Array.from(P), 3, A, 4, [0.03, 0.03, 0.03, 0.5], null, most * 3, 0.05, ['Permissive', 'Prune', 'ErrorAbsolute']), use = new Map(), i16 = Uint16Array.from(X, (i) => { if (!use.has(i)) use.set(i, use.size); return use.get(i); }), L = [...use.keys()], b64 = (a) => Buffer.from(a.buffer).toString('base64');
    out[name] = { pal, v: b64(Int16Array.from(L.flatMap((i) => [0, 1, 2].map((e) => Math.round(P[i * 3 + e] * 1000))))), n: b64(Int8Array.from(L.flatMap((i) => [0, 1, 2].map((e) => Math.round(N[i * 3 + e] * 127))))), c: b64(Uint8Array.from(L, (i) => C[i])), i: b64(i16) }; console.log(`${name}: ${tris.length} -> ${X.length / 3} triangles, ${L.length} corners, ${pal.length} colours`);
  }
  const from = (o) => { const A = o.geometry.attributes, n = A.position.count, P = floatsOf(A.position, 3, n).slice(), N = floatsOf(A.normal, 3, n).slice(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld); for (let i = 0; i < n; i++) { v.fromArray(P, i * 3).applyMatrix4(o.matrixWorld).toArray(P, i * 3); v.fromArray(N, i * 3).applyMatrix3(nm).normalize().toArray(N, i * 3); } return { P, N, I: o.geometry.index ? o.geometry.index.array : Uint32Array.from({ length: n }, (_, i) => i), A, n }; };
  const tri = (G, k, c) => { const t = { p: [], n: [], c }; for (let q = 0; q < 3; q++) { const i = G.I[k + q]; t.p.push(...G.P.subarray(i * 3, i * 3 + 3)); t.n.push(...G.N.subarray(i * 3, i * 3 + 3)); } return t; };
  // the tanker's tractor: the pieces of it that lie wholly ahead of its own back lamps, but for the ladder on the tank; its white, yellow and red are paint
  const part = (name) => { let o = null; g.scene.traverse((q) => { if (q.name === name) o = q; }); const G = from(o), U = floatsOf(G.A.uv, 2, G.n); G.colour = (k) => { let u = 0, w = 0; for (let q = 0; q < 3; q++) { u += U[G.I[k + q] * 2] / 3; w += U[G.I[k + q] * 2 + 1] / 3; } const a = nl + 1 + (clamp(w * H, H) * W + clamp(u * W, W)) * 3; return hex(px[a], px[a + 1], px[a + 2]); }; return G; };
  { const G = part('tanker_lod0'), up = new Map(), f = (k) => { while (up.get(k) !== k) k = up.get(k); return k; }, key = (i) => [0, 1, 2].map((e) => Math.round(G.P[i * 3 + e] * 1000)).join(), box = new Map(), L = [];
    for (let k = 0; k < G.I.length; k += 3) { const K = [0, 1, 2].map((q) => key(G.I[k + q])); for (const q of K) if (!up.has(q)) up.set(q, q); const r = f(K[0]); up.set(f(K[1]), r); up.set(f(K[2]), f(r)); }
    for (let i = 0; i < G.n; i++) { const k = key(i); if (!up.has(k)) continue; const r = f(k), B = box.get(r) || box.set(r, [Infinity, -Infinity, -Infinity]).get(r); B[0] = Math.min(B[0], G.P[i * 3 + 2]); B[1] = Math.max(B[1], G.P[i * 3 + 2]); B[2] = Math.max(B[2], G.P[i * 3 + 1]); }
    for (let k = 0; k < G.I.length; k += 3) { const B = box.get(f(key(G.I[k]))); if (B[1] > -1.85 || (B[0] > -4.9 && B[2] > 1.5)) continue; const c = G.colour(k), [r, a, l] = [c >> 16, (c >> 8) & 255, c & 255], high = [1, 4, 7].reduce((s, e) => s + G.P[G.I[k + (e - 1) / 3] * 3 + 1] / 3, 0) > 1.05; L.push(tri(G, k, high && r > 150 ? -1 : c)); }
    keep('tractor', L, 3000); }
  for (const [name, w] of [['front', 'tanker_wheel0'], ['twin', 'tanker_wheel2']]) { const G = part(w), L = []; for (let k = 0; k < G.I.length; k += 3) L.push(tri(G, k, G.colour(k))); keep(name, L, 260); }
  // the game's own: stood on their wheels
  for (const [name, who, paint, most] of [['bike', 'Dirt Bike', [0xe8601c], 2600], ['buggy', 'Dune Buggy', [0xd9a400, 0xe8601c], 4600]]) {
    const R = scenery(structuredClone(makePresets().find((p) => p.name === who)), { detail: 0, err: 0.012 }), L = [], C = new THREE.Color(); R.group.updateMatrixWorld(true);
    R.group.traverse((o) => { if (!o.isMesh || o.material.transparent) return; const G = from(o), K = G.A.color && floatsOf(G.A.color, 3, G.n), m = o.material.color; for (let k = 0; k < G.I.length; k += 3) { C.copy(m); if (K) { const i = G.I[k] * 3; C.r *= K[i]; C.g *= K[i + 1]; C.b *= K[i + 2]; } const h = C.getHex(), t = tri(G, k, paint.includes(h) ? -1 : h); for (let e = 1; e < 9; e += 3) t.p[e] -= R.box.min.y; L.push(t); } }); keep(name, L, most);
  }
  writeFileSync(FILE, JSON.stringify(out) + '\n'); process.exit(0);
}
