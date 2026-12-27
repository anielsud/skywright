// What everyone is made from, as one file the C++ reads (kern/folk.cpp fkOpen): the body's mesh and its targets, the helmets, the walk. The website lays it together from the stored files as it
// starts (crew.js), the app's build once (tools/native/app/vehicles.mjs).
//   Whole numbers first (HEAD of them): the mesh's counts and where each of its lists starts in the file (kern/folk/body.h Files), the helmets' (cloth.h Helmets), the walk's; nought: there is none
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HEAD = 40, letters = new TextEncoder();
// ---------- the walk and the run, one stride each as the body's directions (assets/people/gait.json, tools/people/mocap.mjs), and standing still: the walk's average stance, straight legs, the arms
// hanging, the feet as flat as the walk has them: [the strides' lengths, standing, the frames]
const KEYS = ['hips', 'hipAx', 'shAx', 'spine', 'head', 'thighR', 'shinR', 'footR', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'uArmL', 'fArmL'];
function gaitOf(g) {
  const F = g ? ['walk', 'run'].map((c) => g.clips[c].frames.map((f) => Object.fromEntries(KEYS.map((k) => [k, V(...f[k])])))) : null, out = [];
  const W = F?.[0], mean = (k, d) => (W ? W.reduce((a, f) => a.add(f[k]), V()).normalize() : d), flat = (k) => (W ? W.reduce((a, f) => (Math.abs(f[k].y) < Math.abs(a.y) ? f[k] : a), W[0][k]).clone().setX(0).normalize() : V(0, 0, -1));
  const arm = (k, s, d) => { const a = mean(k, d); return a.set(s > 0 ? Math.max(0.06, a.x) : Math.min(-0.06, a.x), a.y, a.z * 0.3).normalize(); };
  const rest = { hips: V(0, W ? W.reduce((a, f) => a + f.hips.y, 0) / W.length : 1, 0), hipAx: V(1, 0, 0), shAx: V(1, 0, 0), spine: mean('spine', V(0, 1, 0)).setX(0).normalize(), head: mean('head', V(0, 1, 0)).setX(0).normalize(),
    thighR: V(0.02, -1, 0).normalize(), shinR: V(0.02, -1, 0.02).normalize(), footR: flat('footR'), uArmR: arm('uArmR', 1, V(0.1, -1, 0)), fArmR: mean('fArmR', V(0.05, -1, -0.1)),
    thighL: V(-0.02, -1, 0).normalize(), shinL: V(-0.02, -1, 0.02).normalize(), footL: flat('footL'), uArmL: arm('uArmL', -1, V(-0.1, -1, 0)), fArmL: mean('fArmL', V(-0.05, -1, -0.1)) };
  out.push(g ? g.clips.walk.stride : 1, g ? g.clips.run.stride : 1, ...KEYS.flatMap((k) => rest[k].toArray())); for (const f of F ? F.flat() : [rest, rest]) for (const k of KEYS) out.push(...f[k].toArray()); // (no gait: it glides, standing)
  return Float64Array.from(out);
}
const SLOTS = ['fabric', 'skin', 'paint', 'glass', 'rubber', 'metal', 'hair', 'tint', 'gold']; // (cloth.h's materials)
// body: [body.json, body.bin], targets: [targets.bin], helmets: [helmets.json, helmets.bin], gait: gait.json, or null each
export function peopleFile({ body = null, targets = null, helmets = null, gait = null }) {
  const H = new Int32Array(HEAD), parts = []; let end = HEAD * 4; const put = (A) => { const at = end; parts.push([at, A]); end = (at + A.byteLength + 8) & ~7; return at; }, ints = (L) => put(Int32Array.from(L)), text = (L) => put(letters.encode(L.join('\n') + '\n\0')); H[0] = 0x46594b53;
  if (body) {
    const [meta, bin] = body, n = meta.verts, ni = meta.tris * 3, jn = meta.jointVerts, B = meta.bones, J = Object.keys(meta.joints), at = new Map(J.map((k, i) => [k, i])), no = new Map(B.map((b, i) => [b.name, i])), off = [0]; for (const k of J) off.push(off.at(-1) + meta.joints[k].length); let o = 0; const cut = (T, m) => { const p = put(new T(bin, o, m)); o += m * T.BYTES_PER_ELEMENT; return p; };
    const pos = cut(Float32Array, n * 3), ix = cut(Uint16Array, ni), bi = cut(Uint8Array, n * 4), bw = cut(Uint8Array, n * 4), eye = cut(Uint8Array, n); o = (o + 3) & ~3; const T = targets ? meta.targets : [];
    H.set([n, ni, B.length, jn, T.length, pos, cut(Float32Array, jn * 3), ix, bi, bw, eye, targets ? put(new Int8Array(targets[0])) : 0, text(B.map((b) => b.name)), text(T.map((t) => t.name)), ints(B.map((b) => no.get(b.parent) ?? -1)), ints(B.map((b) => at.get(b.hj))), ints(B.map((b) => at.get(b.tj))), ints(off), ints(J.flatMap((k) => meta.joints[k])), put(Float64Array.from(T, (t) => t.scale))], 1);
  }
  if (helmets) { // (positions stored as 16-bit fractions of posScale)
    const [meta, bin] = helmets, nv = meta.verts, q = new Int16Array(bin, 0, nv * 3), io = (nv * 9 + 3) & ~3, role = { shell: 0, accent: 1, visor: 2 }, L = ['road', 'mx', 'space'].map((k) => meta.helmets[k]), at = [0], P = []; for (const h of L) { for (const p of h.parts) P.push(role[p.role] ?? 3, SLOTS.indexOf(p.slot), p.v0, p.nv, p.i0, p.ni); at.push(P.length / 6); }
    const R = L[2].ring; H.set([put(Float32Array.from(q, (v) => (v / 32767) * meta.posScale)), put(new Uint8Array(bin, nv * 6, nv * 3)), put(new Uint16Array(bin, io, meta.indices)), ints(P), ...at, put(Float64Array.of(...L[0].eye, ...L[1].eye, ...R.c, ...R.n, R.r))], 21);
  }
  H.set([put(gaitOf(gait)), gait ? gait.n : 1], 30); const F = new Uint8Array(end); F.set(new Uint8Array(H.buffer)); for (const [at, A] of parts) F.set(new Uint8Array(A.buffer, A.byteOffset, A.byteLength), at); return F;
}
