// Node suite: every stock vehicle and some odd ones (oddbuilds.js), built whole in compiled code (kern/build/, src/built.js):
//   as told    what it's drawn from, standing and at two moments of a flight, is what vehicles.json has: each paint's triangles, where they are and what each corner
//              carries (its normal, colours, cabin light), as sums; and who is aboard. A change that's meant: node tools/test/vehicles.mjs writes it again
//   hurt       every part dented, half of them scorched, one broken off where it lay: each drawn from its own lists, and all of it mended as good as new
//   ordered    in new colours, and in others that the session met the other way round: its lists are in the same order (a paint's number is a name; in these tests they are handed out scrambled: kern/build/paint.h paintNew)
//   met        rays through it (clicks, crashes) meet what the plain way finds first, and it's as big as its triangles are
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Built } from '../../src/built.js';
import { again, dent, laid, mend, scorch, tableOf } from './knocks.js';
import { ODD } from './oddbuilds.js';
export const nodeSuite = { files: ['kern/build/*', 'kern/craft.h', 'kern/works.cpp', 'vendor/kern/works.js', 'vendor/kern/game.js', 'src/shop.js', 'src/built.js', 'src/vesselK.js', 'kern/vessel.h', 'src/aircraft.js', 'src/paints.js', 'src/design.js', 'assets/models/*', 'tools/test/oddbuilds.js', 'tools/test/vehicles.json', 'tools/test/wholek.js'] };
export const vehicles = (presets) => [...presets, ...ODD];
export const cases = ({ presets }) => vehicles(presets).map((p, k) => ({ id: p.name, k, cost: 2 }));
export const TOLD = new URL('./vehicles.json', import.meta.url);

// ---- every corner of every triangle, in lots alike in all but what a vertex can have of its own; each lot's corners as sums, whatever order they come in
const WIDE = [3, 3, 2, 2, 3, 2, 1, 1, 4, 1, 2], NORM = [1, 1, 1, 1, 1, 1, 1, 1, 65535, 127, 65535], LIT0 = [[1, 0, 1, 0], [1], [0, 0]], DIM = WIDE.reduce((a, b) => a + b);
class Sums {
  constructor() { this.n = 0; this.s = new Float64Array(DIM * 4); this.r = new Float64Array(DIM); }
  corner(A, i, m, flat) { const r = this.r; let at = 0; for (let k = 0; k < 11; k++) { const a = A[k], w = WIDE[k], z = k === 9 ? 4 : w; for (let c = 0; c < w; c++) r[at + c] = a ? a[i * z + c] / (a instanceof Float32Array ? 1 : NORM[k]) : flat[k] ? flat[k][c] : 0; at += w; }
    r[17] += r[19]; r[18] += r[20]; r[19] = r[20] = 0; /* (light on its two sides, together: a shell drawn twice had its front's on both) */ const [x, y, z, p, q, l] = r, X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14]; const N = this.N(m), a = N[0] * p + N[3] * q + N[6] * l, b = N[1] * p + N[4] * q + N[7] * l, c = N[2] * p + N[5] * q + N[8] * l, h = 1 / (Math.hypot(a, b, c) || 1); r[0] = X; r[1] = Y; r[2] = Z; r[3] = a * h; r[4] = b * h; r[5] = c * h;
    this.n++; for (let k = 0; k < DIM; k++) { const v = r[k]; this.s[k] += v; this.s[DIM + k] += v * X; this.s[DIM * 2 + k] += v * Y; this.s[DIM * 3 + k] += v * Z; } }
  N(m) { if (this.m !== m) { this.m = m; this.q = new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().fromArray(m)).elements; } return this.q; }
}
const BLANK = [7, 8]; /* (roughness and metal: the vertices') */
function lotName(d, i, pics, look, pictured) { const e = [...d].map((v) => +v.toFixed(4)); for (let k = 0; k < 3; k++) e[k] = 0; for (const k of BLANK) e[k] = 0; if (!e[6] || (!e[3] && !e[4] && !e[5])) e[3] = e[4] = e[5] = e[6] = 0; return JSON.stringify([e, i[0], i[1], i[2] & ~(8 | 64 | 512), i[3], i[4], i[5], pics, look]); }
function lotsIn(P, V, placed) {
  const E = P.E, G = P.see(V, 3), W = new Int32Array(P.see(V, 4).b), R = new Int32Array(P.see(V, 5).b), N = P.see(V, 0), f = new Float64Array(N.b), g = new Int32Array(G.b), L = new Map(), Z = E.paintSize(), mem = E.memory.buffer, T = [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Uint16Array, Int8Array, Uint16Array];
  for (let i = 0; i < G.n; i++) { const [paint, per, fold, first, n, nv, ni, w, ...a] = g.subarray((i * G.z) / 4, ((i + 1) * G.z) / 4), p = E.paintAt(paint) >>> 0, buf = E.memory.buffer, d = new Float64Array(buf, p, 24).slice(), q = new Int32Array(buf, p + 192, 32).slice(), did = q[24], look = did & 16 ? 'livery' : q[18] === 2 ? 'relief' : q[14] === 0 ? '' : [...P.paints.kinds].find(([, v]) => v === q[14])[0], name = lotName(d, q, [...q.slice(6, 14)].map((v) => +(v !== 0)), typeof look === 'string' ? look.replace('safe:', '') : 'own');
    const A = T.map((X, k) => (a[k] ? new X(buf, a[k] >>> 0, nv * (k === 9 ? 4 : WIDE[k])) : null)), ix = new (w === 4 ? Uint32Array : Uint16Array)(buf, a[11] >>> 0, ni), flat = [0, 0, 0, 0, [d[0], d[1], d[2]], [d[7], d[8]], [Math.max(0, q[17])], [q[29]], ...LIT0]; let S = L.get(name); if (!S) L.set(name, (S = new Sums()));
    for (let r = first; r < first + n; r++) { const [row, vs, vc, is, ic] = R.subarray(r * 7, r * 7 + 7), at = placed(row); if (!at) continue; for (let k = is; k < is + ic; k++) S.corner(A, ix[k], at, flat); } } return L;
}

// a lot's sums in six numbers: where its middle is, and everything a corner carries, evenly and by where it is, each number weighed by a share of its own
const SHARE = Array.from({ length: DIM * 4 }, (_, i) => ((i * 0.6180339887) % 1) * 2 - 1), few = ({ n, s }) => { const o = [n, s[0] / n, s[1] / n, s[2] / n, 0, 0, 0]; for (let i = 3; i < DIM * 4; i++) o[i < DIM ? 4 : i % DIM < 13 ? 5 : 6] += (SHARE[i] * s[i]) / n; return o.map((v) => +v.toFixed(4)); };
const short = (t) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36); };
const flat = { groundAt: () => ({ h: 0, n: new THREE.Vector3(0, 1, 0), type: 'grass' }), maxGround: () => 0, windAt: () => new THREE.Vector3(), night: false };
// a frame of a made-up flight: what the physics would have left in the vehicle's numbers
function pose(ac, f, dt) {
  const t = f * dt, s = Math.sin; ac.time = t; ac.x.set(20 * t, 30 + s(t), -5 * t); ac.q.setFromEuler(new THREE.Euler(0.2 * s(t), t * 0.3, 0.4 * s(t * 1.3))); ac.v.set(3 * t, 0, -40); ac.airspeed = f < 150 ? 60 : 900; ac.flaps = f < 60 ? 0 : 2; ac.gearDown = f < 40 || f > 170; ac.onGround = f < 30 || f > 200;
  Object.assign(ac.ctl, { pitch: s(t), roll: s(t * 2), yaw: s(t * 3), throttle: f > 200 ? 0 : 0.7 }); ac.crewSteer = s(t * 2); ac.groundSpeed = 12;
  let i = 0; for (const p of ac.parts) { for (const q of p.surfaces) q.delta = 0.3 * s(t * 2 + i++); if (p.engine) { p.engine.rpm = f < 90 ? 900 : 1300; p.engine.spoolT = f < 90 ? 0.4 : 0.8; p.engine.swing = 0.3 * s(t + i++); } for (const w of p.gear?.wheels || []) { w.comp = Math.max(0, w.len * 0.3 * s(t * 5 + i++)); w.spin = t * 9 + i; } }
}
const inFlight = (d) => { const ac = new Aircraft(structuredClone(d), REALISM.pilot); ac.spawn(flat, new THREE.Vector3(), 0); return ac; };
const flown = (d, see) => { const ac = inFlight(d), rnd = Math.random; Math.random = () => 0.5; /* (not before it's built: three.js names its materials by it) */ try { return see(ac); } finally { Math.random = rnd; ac.end(); } };
// what's to be told of one -> { said: vehicles.json's of it, names: a lot's name in full }
export function tell(d) {
  return flown(d, (ac) => {
    const B = ac.built, C = B.vessel, at = (r) => { const T = tableOf(B), o = (Math.floor(r / C.across) * C.across + (r % C.across)) * 16; return T[o + 15] ? [...T.subarray(o, o + 16)] : null; }, names = {}, said = { aboard: B.crew.map((c) => `${c.kind} ${c.ctl} ${c.role || ''} ${c.grips.length}`.trim()), loose: B.solos.map((q) => q.what).sort().join('') };
    for (let f = 0; f < 100; f++) { const dt = f % 17 === 16 ? 0.2 : 1 / 30; pose(ac, f, 1 / 30); ac.gearT += Math.max(-dt / 3, Math.min(dt / 3, (ac.gearDown ? 1 : 0) - ac.gearT)); /* (the legs' travel: kern/flight.h age) */ ac.seen(dt); if (f !== 0 && f !== 45 && f !== 99) continue; const L = said[f] = {}; for (const [k, S] of lotsIn(B.shop, B.V, at)) if (S.n) { names[short(k)] = k; L[short(k)] = few(S); } } return { said, names };
  });
}
function asTold(c, d) {
  const all = existsSync(TOLD) ? JSON.parse(readFileSync(TOLD, 'utf8')) : {}, was = all[c.id], { said, names } = tell(d), bad = []; if (!was) return { name: `${c.id}: as told`, ok: false, why: 'not in vehicles.json: node tools/test/vehicles.mjs' };
  for (const k of ['aboard', 'loose']) if (JSON.stringify(was[k]) !== JSON.stringify(said[k])) bad.push(`${k}: ${JSON.stringify(said[k])} not ${JSON.stringify(was[k])}`); let n = 0;
  for (const f of [0, 45, 99]) for (const k of new Set([...Object.keys(was[f]), ...Object.keys(said[f])])) { const a = was[f][k], b = said[f][k], what = `frame ${f}, ${names[k] || k}`; n++; if (!a || !b) { bad.push(`${what}: ${b ? 'new' : 'gone'} (${(a || b)[0] / 3} triangles)`); continue; } if (a[0] !== b[0]) { bad.push(`${what}: ${b[0] / 3} triangles not ${a[0] / 3}`); continue; } const w = Math.max(...a.map((v, i) => Math.abs(v - b[i]) / (1 + Math.abs(v)))); if (!(w < 1e-3)) bad.push(`${what}: ${w.toExponential(1)} out`); }
  return { name: `${c.id}: as told`, ok: n > 0 && !bad.length, why: bad.length ? `${bad.length} of ${n}: ${bad.slice(0, 5).join('; ')}` : `${n} lots` };
}
const tris = (L) => L.reduce((s, b) => s + b.ranges().reduce((q, r) => q + r.ic, 0), 0) / 3;
function hurt(c, d) {
  return flown(d, (ac) => {
    const b = ac.built, S = b.shop, bad = [], soup = () => S.soup(b.V).p.slice(), alike = (p, q) => p.length === q.length && p.every((v, i) => v === q[i]), T0 = tableOf(b), P0 = soup(), n = b.rows.length; let hit = 0;
    const shown = (r) => { const a = b.vessel.across; return tableOf(b)[(Math.floor(r / a) * a + (r % a)) * 16 + 15] === 1; };
    for (const p of ac.parts) { if (!dent(b, p.i, p.center.clone().add(new THREE.Vector3(0, 0.3, 0)), new THREE.Vector3(0, -1, 0), 0.3)) continue; if (p.i % 2) scorch(b, p.i); again(b, 9); b.step(0); hit++; const L = b.hurtLots(p.i), was = b.batch.batches.reduce((s, x) => s + x.ranges().filter((r) => b.rows[r.id] === p.i).reduce((q, r) => q + r.ic, 0), 0) / 3;
      if (tris(L) < was * 0.999) bad.push(`${p.p.id}: ${tris(L)} triangles of ${was}`); for (const x of L) for (const r of x.ranges()) { if (b.rows[r.id - n] !== p.i) bad.push(`${p.p.id}: another part's row`); else if (shown(r.id - n)) bad.push(`${p.p.id}: drawn twice`); } }
    if (alike(P0, soup())) bad.push('nothing dented');
    const k0 = b.tops.findIndex((t) => t >= 0), g = new THREE.Group(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4(); b.root.position.set(100, 50, 20); b.root.updateMatrixWorld(true); b.vessel.root(b.root.matrixWorld); b.at(b.tops[k0], m0); m0.premultiply(b.root.matrixWorld); g.position.set(5, 3, 2); g.updateMatrixWorld(true);
    laid(b, k0, 9, g.position, g.quaternion); b.root.position.x += 30; b.root.updateMatrixWorld(true); b.vessel.root(b.root.matrixWorld); b.vessel.E.vsLie(b.vessel.p); if (!b.at(b.tops[k0], m1)) bad.push('what broke off is out of sight'); m1.premultiply(b.root.matrixWorld); if (!m1.elements.every((v, i) => Math.abs(v - m0.elements[i]) < 1e-6)) bad.push('what broke off went along');
    for (const p of ac.parts) mend(b, p.i); b.step(0); if (!alike(P0, soup())) bad.push('not mended as it was'); const T = tableOf(b); let w = 0; for (let i = 0; i < T0.length; i++) w = Math.max(w, Math.abs(T0[i] - T[i])); if (!(w < 1e-3)) bad.push(`mended, its places are ${w.toFixed(3)} off`);
    return { name: `${c.id}: hurt, and mended`, ok: hit > 0 && !bad.length, why: bad.slice(0, 5).join('; ') || `${hit} of ${ac.parts.length} parts dented` };
  });
}
function met(c, d) {
  return flown(d, (ac) => {
    const b = ac.built, { n, p, how } = b.shop.soup(b.V), P = p.slice(), H = how.slice(), box = new THREE.Box3(), v = new THREE.Vector3(), A = [0, 0, 0].map(() => new THREE.Vector3()), bad = []; for (let i = 0; i < n * 3; i++) box.expandByPoint(v.fromArray(P, i * 3)); let hits = 0;
    if (!b.box.clone().expandByScalar(1e-4).containsBox(box) || !box.clone().expandByScalar(0.5).containsBox(b.box)) bad.push('its box is not its size'); /* (made of its shapes' own boxes, turned: a little roomy) */
    const size = box.getSize(new THREE.Vector3()), at = (i, k) => box.min.getComponent(k) + size.getComponent(k) * ((0.5 + i * [0.7548776662, 0.5698402910, 0.4567][k]) % 1);
    for (let i = 0; i < 24; i++) { const to = new THREE.Vector3(at(i, 0), at(i, 1), at(i, 2)), o = new THREE.Vector3(Math.sin(i * 2.4), 0.6 * Math.cos(i * 1.7), Math.cos(i * 2.4)).multiplyScalar(60).add(to), r = new THREE.Ray(o, to.clone().sub(o).normalize()); let t = Infinity; for (let k = 0; k < n; k++) { A.forEach((a, e) => a.fromArray(P, k * 9 + e * 3)); const h = H[k], back = ((h & 4) !== 0) !== ((h & 16) !== 0); /* (seen from behind; its mesh mirrored) */ if (back ? r.intersectTriangle(A[2], A[1], A[0], true, v) : r.intersectTriangle(A[0], A[1], A[2], !(h & 8), v)) t = Math.min(t, o.distanceTo(v)); }
      const h = b.shop.ray(b.V, o.toArray(), r.direction.toArray()), q = h ? h.t : Infinity; if (t < Infinity) hits++; if (t !== q && !(Math.abs(t - q) < 1e-3)) bad.push(`ray ${i} meets it ${q} m on, not ${t}`); }
    return { name: `${c.id}: rays meet it where it is`, ok: hits > 0 && !bad.length, why: bad.slice(0, 4).join('; ') || `${hits} of 24 meet it, ${n} triangles` };
  });
}
function ordered(c, d) {
  const n = d.parts.length, dress = (base, back) => ({ ...d, parts: d.parts.map((p, i) => ({ ...p, color: base + (back ? n - 1 - i : i) * 0x010100 + c.k })) }), lists = (q) => { const B = new Built(q, {}), L = B.batch.batches.map((b) => b.geometry.attributes.position.array.slice()); B.end(); return L; };
  const A = lists(dress(0x112233, false)); lists(dress(0x112277, true)); const B = lists(dress(0x112277, false)), off = A.findIndex((a, k) => a.length !== B[k]?.length || a.some((v, i) => v !== B[k][i]));
  return { name: `${c.id}: in the same order whenever its paints were first met`, ok: off < 0 && A.length === B.length, why: off < 0 ? `${A.length} lists` : `list ${off} of ${A.length}` };
}
export function runCase(c, { presets }) { const d = vehicles(presets)[c.k]; return [asTold(c, d), hurt(c, d), met(c, d), ordered(c, d)]; }
