// A vehicle as the works put it together (src/built.js), as three.js objects a check can walk: each part's stored model (partModels.js) with every
// piece where the works have it, of the shape and paint it has there, and what the works added (joints, struts, links) hung on them.
//   const { root, parts, routes, pipes, wheels, end } = objects(design, { near, quick, keep })      keep: its wheels will be moved; end() then
//   parts[i]     the design's part i (undefined: no such part): its userData as the model says it (controls, wheels, trim...)
//   routes, pipes  by part: the way its gear legs went ({ legs, braces, free }: gearcheck.js), its exhausts' ways (meshcheck.js)
//   wheels(up, steer)  its wheels pushed up by a share of their travel, and steered: all that follows them moved; wheels(0, 0) back
import * as THREE from 'three';
import { Built } from '../../src/built.js';
import { Aircraft, HEADLESS, REALISM } from '../../src/aircraft.js';
import { Craft } from './ref/vessel/craftV.js';
import { EXHAUST_ROUTES } from '../../src/partDetail.js';
import { PARTS } from '../../src/parts.js';

const OFF = 1, SEEN = 2, JOINT = 16, OPENED = 32, LOOSE = 64, YES = { cosmetic: 1, decal: 2, planeLight: 4, near: 8, isDisc: 16 }, ROUTE = 1, PIPES = 3, V = (a, o = 0) => new THREE.Vector3(a[o], a[o + 1], a[o + 2]); // (kern/build/tree.h, tags.h, kern/fit.h)
const allOf = (o) => { const L = []; o.traverse((q) => L.push(q)); return L; };

export function objects(design, { near = true, quick = false, keep = false } = {}) {
  const built = new Built(structuredClone(design), { crew: false, lit: false, full: near, quick, draw: false }), S = built.shop, N = S.see(built.V, 0), P = S.see(built.V, 2), H = S.see(built.V, 1), I = new Int32Array(N.b), D = new Float64Array(N.b), Q = new Int32Array(P.b), U = new Uint32Array(H.b), z = N.z / 4;
  const root = new THREE.Group(), parts = [], obj = new Array(N.n), at = (i) => new THREE.Matrix4().fromArray(D, (i * N.z) / 8 + 10), shapes = new Map(), M = [];
  for (let k = 0; k < P.n; k++) { const [, first, n] = Q.subarray((k * P.z) / 4), p = design.parts[k]; if (first < 0) continue; const o = (parts[k] = PARTS[p.id].build(p.color, { detail: 2 })), L = allOf(o); if (L.length > n) throw new Error(`${p.id}: ${L.length} objects, ${n} in the works`); let q = 0; for (let i = first; i < first + n; i++) { const kind = I[i * z + 54]; if (q < L.length && (kind === 1 || kind === 3) === !!L[q].isMesh) obj[i] = L[q++]; } if (q !== L.length) throw new Error(`${p.id}: its objects aren't the works' (${q} of ${L.length})`); }
  const lists = [['position', 3], ['normal', 3], ['uv', 2], ['uv1', 2], ['color', 3]], shape = (k) => { let g = shapes.get(k); if (g) return g; shapes.set(k, (g = new THREE.BufferGeometry())); const s = (k * H.z) / 4, buf = S.E.memory.buffer, nv = U[s + 9]; lists.forEach(([n, w], i) => { if (U[s + i]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(buf, U[s + i], nv * w).slice(), w)); }); if (U[s + 8]) g.setIndex(new THREE.BufferAttribute(new (U[s + 11] === 2 ? Uint16Array : Uint32Array)(buf, U[s + 8], U[s + 10]).slice(), 1)); return g; };
  for (let i = 0; i < N.n; i++) {
    const [up, , , sh, paint, how, yes] = I.subarray(i * z + 52, i * z + 60), mesh = sh >= 0 && paint >= 0; let o = obj[i]; if (!o) { o = obj[i] = mesh ? new THREE.Mesh() : new THREE.Object3D(); if (how & JOINT) o.userData.joint = true; }
    if (sh >= 0 && o.isMesh) o.geometry = shape(sh); if (mesh && o.isMesh) o.material = built.material(paint); /* (a head-up display's paint is the page's) */ for (const k in YES) if (yes & YES[k]) o.userData[k] ??= true; if (how & OPENED) o.userData.openOk ??= 'cut for a canopy';
    o.visible = (how & SEEN) !== 0; const on = up >= 0 ? obj[up] : root, gone = how & (OFF | LOOSE); if (gone) o.removeFromParent(); else if (o.parent !== on) on.add(o); M.push([i, o, on]);
  }
  const place = (of) => { for (const [i, o, on] of M) { o.matrixAutoUpdate = false; const W = of(i) || at(i); o.matrixWorld.copy(W); o.matrix.copy(on.matrixWorld).invert().multiply(W); } root.updateMatrixWorld(true); }; place(at);
  // what the fitting said it did
  const routes = new Map(), pipes = new Map(), T = S.see(built.V, 7), L = new Float64Array(T.b);
  for (let a = 0; a < T.n; a += L[a + 1] + 2) {
    const k = L[a + 2]; let q = a + 3; if (L[a] === ROUTE) { const [nl, nb, nf] = L.subarray(q, (q += 3)), legs = Array.from({ length: nl }, () => { const l = { a: V(L, q), knee: L[q + 3] ? V(L, q + 4) : null, top: V(L, q + 7), n: L[q + 10] ? V(L, q + 11) : null }; q += 14; return l; }), two = (n) => Array.from({ length: n }, () => { const s = { a: V(L, q), b: V(L, q + 3) }; q += 6; return s; }); routes.set(k, { legs, braces: two(nb), free: two(nf) }); }
    if (L[a] === PIPES) { const way = EXHAUST_ROUTES[L[q]]; pipes.set(k, way ? [1, -1].map((s) => way.pts.map(([x, y, z]) => new THREE.Vector3(s * x, y, z).applyMatrix4(parts[k].matrixWorld).toArray())) : []); }
  }
  if (!keep) built.end(); let ac = null, craft = null; const wheels = (up, steer) => {
    if (!craft) { const was = HEADLESS.on; HEADLESS.on = true; try { ac = new Aircraft(structuredClone(design), REALISM.pilot); } finally { HEADLESS.on = was; } craft = new Craft(S, built.V, ac, { atOnce: true }); }
    for (const p of ac.parts) for (const w of p.gear?.wheels || []) w.comp = up * w.len; ac.ctl.yaw = ac.ctl.roll = steer; craft.step(1 / 30); craft.step(1 / 30); const m = new THREE.Matrix4(); const W = []; place((i) => { const up = I[i * z + 52]; return (W[i] = craft.at(i, m) || craft.map[i] >= 0 ? m.clone() : up >= 0 ? at(up).invert().premultiply(W[up]).multiply(at(i)) : at(i)); }); /* (one that doesn't move by itself: with what it's on) */
  };
  return { root, parts, routes, pipes, wheels, end() { craft?.end(); built.end(); } };
}
