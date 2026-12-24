// The cabin light's bake through the compiled module (kern/cabin.cpp; cabinLight.js says what it is): a vehicle's meshes, crewed
// parts and crew put in at once, each lit mesh's values out. Two calls: plan says which meshes reach an interior, so only
// those give their normals and skin, and only their display pictures are read back (the dear part); bake does the rest.
import * as THREE from 'three';
import { WASM } from '../vendor/kern/cabin.js';
import { KMOD } from './kernMod.js';
import { finish, guest } from './lentK.js';
import { interiorOf, numbersOf } from './interior.js';

const NEAR = 0.5; // the cabin air is flooded out to this far round the interior (the deck in front of and above the crew)
const SOLID = 1, CLEAR = 2, LIT = 4, CREW = 8, NEARM = 16, BACK = 32, DOUBLE = 64, GLOWS = 1, LIT_IN = 2, WORN = 4; // (cabin.cpp's)
const V = (a) => new THREE.Vector3(...a);

// No interior (an open boat): the space round its seats, part space (none for a rider's saddle: open air)
function seatBox(seats) {
  if (!seats.length || seats.some((st) => st.pegs || st.ctl === 'bars')) return null;
  const b = new THREE.Box3(); for (const st of seats) { const p = V(st.p), k = st.s || 1; b.expandByPoint(p.clone().add(V([-0.7 * k, -0.6 * k, -0.9 * k]))); b.expandByPoint(p.clone().add(V([0.7 * k, 1.1 * k, 0.9 * k]))); }
  return [...b.min.toArray(), ...b.max.toArray()];
}
// an attribute's numbers as T, w a vertex (as they lie where they already are)
function plain(a, w, T = Float32Array) {
  if (a.array instanceof T && a.itemSize === w && !a.normalized && !a.isInterleavedBufferAttribute) return a.array;
  const o = new T(a.count * w); for (let i = 0; i < a.count; i++) for (let k = 0; k < w; k++) o[i * w + k] = a.getComponent(i, k); return o;
}

// list: { mesh, solid, clear, lit, crew, who (the crewed part whose crew it is), light() -> { k, map } or null } a mesh
// -> { meshes: [{ i, L, S, Lm }], stats }
export function bakeK(list, owners, rootInv, lampMax) {
  const E = cabinE();
  const J = E.job() >>> 0, SM = E.sizes(0), SMP = E.sizes(1), SMI = E.sizes(2), SO = E.sizes(3), SOP = E.sizes(4), SOI = E.sizes(5), laid = new Map();
  const put = (A, T = A?.constructor) => { if (!A) return 0; let p = laid.get(A); if (p === undefined) { p = E.aalloc(A.length * T.BYTES_PER_ELEMENT) >>> 0; new T(E.memory.buffer, p, A.length).set(A); laid.set(A, p); } return p; }; // (an array two meshes share: once)
  const F = (at, v) => new Float64Array(E.memory.buffer, at, v.length).set(v), I = (at, v) => new Int32Array(E.memory.buffer, at, v.length).set(v), nums = (v) => put(Float64Array.from(v));
  const m4 = new THREE.Matrix4(), m3 = new THREE.Matrix3(), v = new THREE.Vector3(), nm = list.length, no = owners.length, M = E.aalloc(nm * SM) >>> 0, O = E.aalloc(no * SO) >>> 0;
  list.forEach((q, i) => {
    const g = q.mesh.geometry, ix = g.index?.array, side = q.mesh.material.side, at = M + i * SM, A = g.attributes, skin = q.crew && q.mesh.isSkinnedMesh && A.skinIndex && A.skinWeight && A.normal; m4.multiplyMatrices(rootInv, q.mesh.matrixWorld);
    const pos = put(plain(A.position, 3)), pix = put(ix, Uint32Array), f = (q.solid ? SOLID : 0) | (q.clear ? CLEAR : 0) | (q.lit && (!q.crew || skin) ? LIT : 0) | (q.crew ? CREW : 0) | (q.mesh.userData.near ? NEARM : 0) | (side === THREE.BackSide ? BACK : side === THREE.DoubleSide ? DOUBLE : 0);
    F(at, [...m4.elements, ...m4.clone().invert().elements, 0, 0, 0, 0, 0, 0, ...m3.getNormalMatrix(m4).elements, 0, 0, 0, 0, 0, 0, 0]);
    I(at + SMP, [pos, 0, 0, pix, 0, 0, 0, 0, 0, 0, 0, A.position.count, ix?.length || 0, 0, f, 0, q.who, 0, 0, 0, 0, 0]);
  });
  owners.forEach((o, j) => {
    const at = O + j * SO, seats = o.userData.seats || [], P = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld), sc = o.getWorldScale(new THREE.Vector3()), box = seatBox(seats), lamps = o.userData.cabinLamps || [];
    let N = null; try { const In = interiorOf(o); if (In) N = numbersOf(In); } catch (e) { console.warn('cabinLight interior', e); }
    const rec = N ? nums(N.d) : 0, sp = nums(seats.flatMap((st) => V(st.p).add(v.set(0, 0.45 * (st.s || 1), 0)).applyMatrix4(P).toArray())); // (where the crew sit: the seats' points, a little up)
    const lp = nums(lamps.flatMap((l) => [...V(l.p).applyMatrix4(P).toArray(), ...(l.d ? V(l.d).transformDirection(P).toArray() : [0, 0, 0]), l.cone ? l.cone[0] : -2, l.cone ? l.cone[1] : -1, l.k, (l.r ?? 0.2) ** 2, l.d ? 1 : 0, 0])); // (r: the fitting's size, softening 1/d^2 close to it)
    F(at, [...P.elements, ...(N ? N.bx : [0, 0, 0, 0, 0, 0, 0, 0]), ...(box || [0, 0, 0, 0, 0, 0]), NEAR * Math.max(0.5, (sc.x + sc.y + sc.z) / 3), 0, 0]);
    I(at + SOP, [rec, sp, lp, N ? N.d.length : 0, seats.length, lamps.length, o.userData.cabinDeep ? 1 : 0, box ? 1 : 0, 0, 0, 0, 0, 0]);
  });
  const dirs = put(DIRS); F(J, [lampMax]); I(J + 8, [M, O, dirs, 0, nm, no, DIRS.length / 3, 0]); E.plan(J);
  // what the plan asks for
  const need = list.map((_, i) => new Int32Array(E.memory.buffer, M + i * SM + SMI + 40, 1)[0]), bones = new Map(), at3 = [];
  list.forEach((q, i) => {
    const m = q.mesh, g = m.geometry, A = g.attributes, at = M + i * SM, b = new Float64Array(E.memory.buffer, at + 256, 6); (g.boundingBox ??= new THREE.Box3()).min.set(b[0], b[1], b[2]); g.boundingBox.max.set(b[3], b[4], b[5]);
    if (need[i] & (LIT_IN | WORN) && A.normal) { const p = put(plain(A.normal, 3)); I(at + SMP + 4, [p]); }
    if (need[i] & GLOWS) { const e = q.light(); if (e) { F(at + 376, [e.k]); if (e.map && A.uv) { const t = e.map, uv = put(plain(A.uv, 2)), L = put(t.L); F(at + 384, t.m); I(at + SMP + 8, [uv]); I(at + SMP + 28, [L]); I(at + SMI + 24, [t.w, t.h, t.wrapS, t.wrapT + (t.flip ? 4 : 0)]); } } }
    if (need[i] & WORN) {
      const B = m.skeleton.bones.map((o) => { let k = bones.get(o); if (k === undefined) { bones.set(o, k = bones.size); at3.push(...o.getWorldPosition(v).applyMatrix4(rootInv).toArray()); } return k; });
      const p = [put(plain(A.skinIndex, 4, Uint16Array)), put(plain(A.skinWeight, 4)), put(Int32Array.from(B))]; I(at + SMP + 16, p); I(at + SMI + 16, [B.length]);
    }
  });
  const bp = nums(at3); I(J + 20, [bp]); I(J + 36, [bones.size]); E.bake(J);
  const buf = E.memory.buffer, meshes = [], stats = { interiors: 0, verts: 0, samples: 0, probes: 0, open: 0, seatsOnly: 0 };
  list.forEach((q, i) => { const [l, s, lm, n] = new Int32Array(buf, M + i * SM + SMP + 32, 4); if (l) meshes.push({ i, L: new Uint16Array(buf, l >>> 0, n * 4).slice(), S: new Int8Array(buf, s >>> 0, n * 4).slice(), Lm: lm ? new Uint16Array(buf, lm >>> 0, n * 2).slice() : null }); });
  owners.forEach((_, j) => { const [h, avg] = new Float64Array(buf, O + j * SO + SOP - 16, 2), [samples, probes, state, leak] = new Int32Array(buf, O + j * SO + SOI + 20, 4); if (!state) return; stats.interiors++; stats.samples += samples; stats.probes += probes; stats.h = +h.toFixed(3); stats.avg = +avg.toFixed(3); stats.open += leak; stats.seatsOnly += state === 2 ? 1 : 0; });
  finish(E); return { meshes, stats };
}
// the module, a new one each time (25-40 MB of voxels: given back at once, finish()); beside: in the same memory as that one
export function cabinE(beside = null) { const on = KMOD.on; KMOD.on = true; try { return guest('cabin', WASM, {}, beside); } finally { KMOD.on = on; } }
// the rays' directions: a Fibonacci sphere, even, the same for every point (no noise between neighbours)
export const K = 48, DIRS = new Float32Array(K * 3);
for (let i = 0; i < K; i++) { const y = 1 - (2 * (i + 0.5)) / K, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653; DIRS[i * 3] = Math.cos(a) * r; DIRS[i * 3 + 1] = y; DIRS[i * 3 + 2] = Math.sin(a) * r; }
