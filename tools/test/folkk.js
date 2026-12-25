// Node suite: people in C++ (kern/folk.cpp, src/crew.js) against the JavaScript they were ported from (tools/test/ref/crew.js, figure.js, people.js), and as the renderer ends up with them (tapecore.js):
//   seats     everyone in every stock vehicle: sat the same way (or one the old cost likes at least as well), the same bones every frame of a flight that throws the controls and the g about, a rider's
//             grips breaking off among it; and whoever is first aboard wears the same figure, every triangle's corners, colours and bones
//   on foot   the same walk, run, jump and bench, whoever walks; each outfit's figure standing
//   drawn     whoever is about is drawn where they are, as their bones are, lighter as they get smaller and never less light than was asked, whole in a cockpit; nothing the renderer would refuse, nothing left behind
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Crew, Shown } from '../../src/crew.js';
import { Pen } from '../../src/gfx/pen.js';
import { TapeCore } from './tapecore.js';
import { Rig as Ref, PEOPLE, updater } from './ref/crew.js';
import { sit } from './ref/aboard.js';
import { figureGeometry } from './ref/figure.js';
import { OUTFITS } from './ref/people.js';
export const nodeSuite = { files: ['kern/folk.cpp', 'kern/folk/*', 'kern/vec.h', 'kern/pen.h', 'kern/build/seats.h', 'kern/simplify.cpp', 'src/crew.js', 'src/shop.js', 'src/gfx/pen.js', 'vendor/kern/folk.js', 'assets/people/*', 'tools/test/tapecore.js', 'tools/test/ref/crew.js', 'tools/test/ref/aboard.js', 'kern/sitter.h', 'tools/test/ref/figure.js', 'tools/test/ref/body.js', 'tools/test/ref/people.js', 'tools/test/folkk.js'], headless: false };
const CTL = { airline: 'yoke', heli: 'cyclic', medic: 'none', driver: 'wheel', boat: 'wheel', mx: 'none', sport: 'none' }; // (what each holds: no seat, only the controls where they usually are)
const KINDS = Object.keys(OUTFITS), COATS = ['crew_low', 'crew_low_glass', 'crew_low_gold', 'crew_low_clear'];
export const cases = ({ presets }) => [...presets.map((d) => ({ id: d.name, key: 'crew:' + d.name, cost: 4 })), { id: 'on foot', walk: true, cost: 2 }, ...KINDS.flatMap((k, i) => [{ id: `${k} standing`, stand: k, seed: i, cost: 2 }, { id: `${k} at the controls`, hold: k, ctl: CTL[k] || 'stick', seed: i, cost: 2 }]), { id: 'drawn', draw: true, cost: 2 }];

// ---- what's round a seat, and who sits in it, out of the row a vehicle has it in (kern/build/seats.h), as the JavaScript was told it
const BODY = ['head', 'torso', 'arms', 'hands', 'legs', 'feet'];
function round(O) {
  let i = 0; const x = () => O.nums[i++], or = () => { const v = x(); return v === null || v !== v ? undefined : v; }, V = () => new THREE.Vector3(x(), x(), x()), many = (n, f) => Array.from({ length: n }, f);
  return many(O.n, () => {
    const kind = x(), bits = x(), d = { margin: or(), parts: bits === 63 ? null : BODY.filter((_, k) => bits & (1 << k)) };
    if (kind === 0) return { ...d, k: 'plane', n: V(), d: x() }; if (kind === 1) return { ...d, k: 'box', c: V(), h: V(), ax: many(3, V) }; if (kind === 2) return { ...d, k: 'cap', a: V(), b: V(), r: x() };
    if (kind === 3) { const nr = x(), n = x(); i += 4; return { ...d, well: many(nr, () => many(n, () => many(3, x))) }; }
    const n = x(), ex = x(), ey = x(), walls = x(), wBelow = x(), top = x(); return { ...d, inside: many(n, () => [x(), x(), x(), x(), or(), or()]), ex, ey, below: walls ? 'walls' : 'mirror', wBelow, top };
  });
}
function told(D, W) {
  let at = 0; const x = () => D[at++], or = () => { const v = D[at++]; return v === v ? v : null; }, w = () => W[D[at++]] || null, v3 = () => { const v = new THREE.Vector3(D[at], D[at + 1], D[at + 2]); at += 3; return v.x === v.x ? v : null; }, many = (k, f) => Array.from({ length: k }, f), two = () => { const a = or(), b = or(); return a === null ? null : [a, b]; };
  const part = x(), k = x(), kind = w(), ctl = w(), rider = w(), role = w(), harness = x(), color = x(); x(); const np = x(), pegs = np ? many(np, v3) : null, groundY = or() ?? undefined;
  const seat = x() ? { panTop: x(), backZ: x(), tilt: x(), backTop: x(), floor: or(), feet: w() } : null, helm = {}; for (const key of ['col', 'stickBase', 'collBase', 'thrBase', 'colBase']) { const v = v3(); if (v) helm[key] = v; } for (const key of ['tilt', 'stickLen', 'collLen', 'pedZ', 'pedY', 'thrLen', 'colLen', 'qr', 'toeBrakes']) { const v = or(); if (v !== null) helm[key] = v; } const grips = w(); if (grips) helm.grips = grips;
  const adjust = {}; for (const key of ['pedZ', 'seatZ', 'seatY']) { const v = two(); if (v) adjust[key] = v; } if (Object.keys(adjust).length) helm.adjust = adjust; const no = x(); if (no) { const m = x(), p = many(3, x), s = x(), O = { p, s, q: null, n: no - 1, nums: many(m, or) }; seat.obstacles = { ...O, list: round(O) }; }
  let ride = null; if (x()) { const secs = () => many(x(), () => ({ z: x(), hw: x(), top: x(), bot: x(), n: x(), cx: x() })); ride = { saddle: secs(), around: many(x(), secs), knees: w(), lean: x(), grips: x() ? many(2, () => many(3, x)) : null }; const hz0 = or(), hip = or(), knee = or(), stance = w(); if (hz0 !== null) ride.hz0 = hz0; if (hip !== null) ride.legs = { hip, knee }; if (stance) ride.stance = stance; }
  const bars = ctl === 'bars', outfit = bars ? rider || 'mx' : role === 'crew' && kind === 'heli' ? 'medic' : kind; let colors = bars ? { suit: color, helmet2: color } : kind === 'driver' ? { helmet: color === 0x15161a ? 0xe8601c : 0xf2b705, helmet2: 0x15161a } : null; if (harness && !bars && OUTFITS[outfit].harness === undefined) colors = { ...colors, harness: true }; // (in the bike's colours; a seat with its own harness: whoever sits in it wears it)
  return [outfit, ctl, { ...OUTFITS[outfit], ...colors }, part * 3 + k, { pegs, groundY, seat, helm: Object.keys(helm).length ? helm : null, ride }];
}
// ---- how far apart two of them are: [metres, radians]
function apart(a, b) { const B = b.bones; let d = 0, t = 0; for (let i = 0; i < 18; i++) { d = Math.max(d, Math.hypot(a.p[i].x - B[i * 3], a.p[i].y - B[i * 3 + 1], a.p[i].z - B[i * 3 + 2])); const q = a.q[i], o = 54 + i * 4; t = Math.max(t, 1 - Math.abs(q.x * B[o] + q.y * B[o + 1] + q.z * B[o + 2] + q.w * B[o + 3])); } return [d, Math.sqrt(8 * Math.max(0, t))]; }

// ---- a layer of them over a renderer of maps
function layer() { const C = new TapeCore(), c = C.ctx({ order: 8, bits: 1 }, true), S = new Shown(), pen = new Pen(c, S.E, S.p, true); pen.mats(TapeCore.mats(COATS)); return { C, S, pen, frame: (L, eye = { x: 0, y: 0, z: 2 }, px = 0, most = 1, sun = { x: 0, y: 1, z: 0 }, baked = 0) => { const r = S.frame(L, eye, px, most, sun, baked); pen.send(); return r; }, end() { pen.drop(); S.free(); return [...C.bad, ...C.left().map((x) => x + ' left')]; } }; }
const half = THREE.DataUtils.fromHalfFloat, SLOTS = ['fabric', 'skin', 'paint', 'glass', 'rubber', 'metal', 'hair', 'tint', 'gold'], K = 27;
// what is drawn of a figure by what it's made of: each triangle's corners, 27 numbers each (place, way it faces, colour, how much of each of 18 bones)
function drawnOf(who) {
  const Y = layer(); Y.frame([{ crew: who, on: true, all: true }]); const out = {}; for (const d of Y.C.shown()) {
    const M = Y.C.mesh.get(d.mesh), P = new Float32Array(M.bufs[0]), S = new DataView(M.bufs[1]), H = new Uint16Array(M.bufs[2]), at = (i, f, o) => { for (let k = 0; k < 3; k++) { f[o + k] = P[i * 3 + k]; f[o + 3 + k] = half(S.getUint16(i * 20 + k * 2, true)); f[o + 6 + k] = half(H[i * 4 + k]); } for (let k = 0; k < 4; k++) f[o + 9 + S.getUint8(i * 20 + 8 + k)] += S.getUint16(i * 20 + 12 + k * 2, true) / 65535; };
    for (let t = d.from; t < d.from + d.count; t += 3) { const f = new Float64Array(3 * K); for (let e = 0; e < 3; e++) at(M.ix[t + e], f, e * K); (out[SLOTS[Math.round(half(S.getUint16(M.ix[t] * 20 + 6, true)))]] ||= []).push(f); } }
  const bad = Y.end(); return { out: Object.fromEntries(Object.entries(out).map(([k, T]) => [k, T.filter((f) => !flat(f))])), bad };
}
const flat = (f) => [[0, 1], [1, 2], [2, 0]].some(([a, b]) => Math.abs(f[a * K] - f[b * K]) + Math.abs(f[a * K + 1] - f[b * K + 1]) + Math.abs(f[a * K + 2] - f[b * K + 2]) < 2e-7); // (no area: two corners in one place)
function cornersOf(g) {
  const { position: p, normal: n, color: c, skinIndex: b, skinWeight: w } = g.attributes, ix = g.index.array, o = []; for (let t = 0; t < ix.length; t += 3) { const f = new Float64Array(3 * K); for (let e = 0; e < 3; e++) { const i = ix[t + e]; for (let k = 0; k < 3; k++) { f[e * K + k] = p.array[i * 3 + k]; f[e * K + 3 + k] = n.array[i * 3 + k]; f[e * K + 6 + k] = c.array[i * 3 + k]; } for (let k = 0; k < 4; k++) f[e * K + 9 + b.array[i * 4 + k]] += w.array[i * 4 + k]; } if (!flat(f)) o.push(f); } return o;
}
const LIM = [2e-5, 0.02, 1e-3, 2e-4]; // (a point: 20 micrometres; a normal: a degree; a colour; a bone's share)
function differ(A, B) { // (whatever corner a triangle starts from) -> the worst of each, how many are over
  const worst = [0, 0, 0, 0]; let off = 0; for (let t = 0; t < B.length; t++) { let best = null, least = Infinity; for (let r = 0; r < 3; r++) { const m = [0, 0, 0, 0]; for (let e = 0; e < 3; e++) { const a = ((e + r) % 3) * K, b = e * K; for (let i = 0; i < K; i++) { const j = i < 3 ? 0 : i < 6 ? 1 : i < 9 ? 2 : 3, d = Math.abs(A[t][a + i] - B[t][b + i]); if (!(d <= m[j])) m[j] = d; } } const s = m.reduce((q, x, j) => Math.max(q, x / LIM[j]), 0); if (s < least) { least = s; best = m; } } if (least > 1) off++; best?.forEach((x, j) => { worst[j] = Math.max(worst[j], x); }); } return { worst, off };
}
function sameFigure(add, who, rig) {
  const { out: A, bad: no } = drawnOf(who), B = Object.fromEntries(Object.entries(figureGeometry(rig)).filter(([, g]) => g).map(([k, g]) => [k, cornersOf(g)])), bad = [...no], w = [0, 0, 0, 0]; let n = 0;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) { const a = A[k] || [], b = B[k] || []; n += b.length; if (a.length !== b.length) { bad.push(`${k}: ${a.length} triangles, not ${b.length}`); continue; } const { worst, off } = differ(a, b); worst.forEach((x, j) => { w[j] = Math.max(w[j], x); }); if (off) bad.push(`${k}: ${off} of ${b.length} triangles off, by ${worst.map((x) => x.toPrecision(2)).join(' / ')}`); }
  add('the figure is the JavaScript\'s', n > 1e4 && !bad.length, bad.slice(0, 5).join('; ') || `${n} triangles, off by ${w.map((x) => x.toPrecision(2)).join(' / ')}`);
}

export { drawnOf, cornersOf, differ };
export async function runCase(c, { presets }) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  if (c.walk) {
    let d = 0, t = 0, n = 0, tJ = 0, tC = 0; for (let k = 0; k < PEOPLE.length; k++) {
      const a = new Ref('light', 'none', { ...OUTFITS.light }, k, { stand: true }), b = Crew.of('light', 'none', { seed: k, stand: true });
      for (let f = 0; f < 150; f++) { const s = { phase: f * 0.037 - 1, speed: f < 20 ? 0 : (f % 50) / 9, air: f % 60 > 50 ? 0.7 : 0, lean: 0.2 * Math.sin(f / 9), sit: f > 135 ? 1 : 0, look: 0.3 * Math.cos(f / 7) }, t0 = performance.now(); a.pose(s); const t1 = performance.now(); b.walk(s); tC += performance.now() - t1; tJ += t1 - t0; const [x, y] = apart(a, b); d = Math.max(d, x); t = Math.max(t, y); n++; }
      d = Math.max(d, Math.abs(a.floorY - b.floorY), Math.abs(a.strideAt(1.7) - b.stride(1.7))); b.end();
    }
    add('the same steps', d < 1e-6 && t < 1e-5, `most apart ${d.toExponential(1)} m, ${t.toExponential(1)} rad over ${n} frames; ${(tJ / n * 1e3).toFixed(0)} us a frame, now ${(tC / n * 1e3).toFixed(0)}`); return out;
  }
  if (c.stand) { const over = c.stand === 'light' ? { head: 'bare', glasses: true } : {}, who = Crew.of(c.stand, 'none', { stand: true, seed: c.seed, over }); sameFigure(add, who, new Ref(c.stand, 'none', { ...OUTFITS[c.stand], ...over }, c.seed, { stand: true })); who.end(); return out; }
  if (c.hold) { const who = Crew.of(c.hold, c.ctl, { seed: c.seed }), a = new Ref(c.hold, c.ctl, { ...OUTFITS[c.hold] }, c.seed, {}), [x, y] = apart(a, who); add('holds them the same way', x < 1e-4 && y < 1e-3, `${x.toExponential(1)} m, ${y.toExponential(1)} rad`); sameFigure(add, who, a); who.end(); return out; }
  if (c.draw) return drawn(add), out;
  const ac = new Aircraft(structuredClone(presets.find((p) => p.name === c.id)), REALISM.pilot), { shop: S, V } = ac.built, E = S.E, W = S.F.words, N = E.sitters(V); if (!N) { add('nobody aboard', !ac.built.crew.length, ''); return out; }
  let sat = 0, turn = 0, worse = -Infinity, other = 0, d = 0, t = 0, n = 0, tJ = 0, tC = 0, at = '';
  for (let q = 0; q < N; q++) {
    const m = E.sitterLen(V, q), from = E.sitterAt(V, q) >>> 0, D = new Float64Array(E.memory.buffer, from, m).slice(), [kind, ctl, o, seed, opts] = told(D, W), a = new Ref(kind, ctl, o, seed, opts), b = Crew.seated(E, from, m, W), score = b.posture[18]; if (b.kind !== kind || b.ctl !== ctl || b.seed !== seed) add('who it is', false, `${b.kind} ${b.ctl} ${b.seed}, not ${kind} ${ctl} ${seed}`);
    const [x, y] = apart(a, b); if (x > 1e-3 && a.postureScore != null) { other++; worse = Math.max(worse, score - a.postureScore); b.end(); continue; } /* (it went down another way) */ sat = Math.max(sat, x); turn = Math.max(turn, y); if (a.postureScore != null) worse = Math.max(worse, score - a.postureScore); if (!q) sameFigure(add, b, a);
    const go = updater(a), sn = Math.sin, bars = ctl === 'bars', g = opts.ride?.grips?.map((v) => new THREE.Vector3(...v));
    for (let f = 0; f < 200; f++) {
      const c1 = { pitch: sn(f / 11), roll: sn(f / 17), yaw: sn(f / 23), throttle: 0.5 + 0.5 * sn(f / 31), steer: 1.2 * sn(f / 13), gf: f > 40 && f < 190 ? { x: sn(f / 7), y: 1 + 2 * sn(f / 15), z: sn(f / 9) } : undefined, ...(bars ? { lean: 0.5 * sn(f / 19), tuck: 0.5 + 0.5 * sn(f / 29), foot: f < 30 ? 1 : 0, bikeLean: 0.4 * sn(f / 19), shift: 0.5 * sn(f / 37), hands: g ? [f > 150 ? null : g[0].clone().add(new THREE.Vector3(0, 0.02 * sn(f / 13), 0)), g[1].clone()] : null } : null) };
      const t2 = performance.now(), mv = go(c1, 1 / 60), t3 = performance.now(), w = sit(b, c1, 1 / 60); tC += performance.now() - t3; tJ += t3 - t2; const [x1, y1] = apart(a, b); if (x1 > d) at = `frame ${f} of the ${ctl}'s`; d = Math.max(d, x1); t = Math.max(t, y1); n++; if (mv !== w) { add('it says when it moves', false, `frame ${f} of the ${ctl}'s: ${w}, not ${mv}`); break; }
    }
    b.end();
  }
  add('sat the same way', sat < 1e-4 && turn < 1e-3 && worse < 0.01, `${N} aboard, ${other} another way; most apart ${sat.toExponential(1)} m, ${turn.toExponential(1)} rad, scored ${worse.toExponential(1)} more`);
  if (n) add('the same bones in flight', d < 1e-3 && t < 1e-2, `most apart ${d.toExponential(1)} m (${at}), ${t.toExponential(1)} rad over ${n} frames; ${(tJ / n * 1e3).toFixed(0)} us a frame, now ${(tC / n * 1e3).toFixed(0)}`);
  return out;
}

function drawn(add) {
  const Y = layer(), { C } = Y, a = Crew.of('light', 'none', { stand: true, seed: 1 }), b = Crew.of('space', 'stick', { seed: 2 }), L = [{ crew: a, on: true }, { crew: b, on: false }], tri = () => C.shown().reduce((s, d) => s + d.count / 3, 0), names = () => C.shown().map((d) => d.name).sort().join(' ');
  b.root.position.set(3, 0, 0); b.root.updateMatrixWorld(true); Y.frame(L); add('only who is shown is there', C.mesh.size === 1 && C.skin.size === 1 && names() === 'crew_low crew_low_glass', names());
  L[1].on = true; Y.frame(L); add('an astronaut in cloth, film and mirror, those after the world', names() === 'crew_low crew_low crew_low_clear crew_low_glass crew_low_gold' || names() === 'crew_low crew_low crew_low_clear crew_low_gold crew_low_glass', names());
  { const o = Object.fromEntries(C.shown().map((d) => [d.name, d.order])); add('the film before its mirror', o.crew_low_gold > o.crew_low && o.crew_low_clear > o.crew_low_gold, JSON.stringify(o)); }
  const D = (x) => C.shown().filter((d) => Math.abs((d.m || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])[12] - x) < 1e-6); add('each where they are', D(3).length === 3 && D(0).length === 2, `${D(3).length} at 3 m, ${D(0).length} at 0`);
  // the bones as sent put the mesh where the figure says its triangles are
  a.walk({ phase: 0.3, speed: 1.4 }); a.root.position.set(1, 2, 3); a.root.rotation.y = 0.7; a.root.updateMatrixWorld(true); const [, posed] = Y.frame(L); { const T = a.triangles(0, a.root.matrixWorld), d = C.shown().find((q) => q.name === 'crew_low' && Math.abs(q.m[12] - 1) < 1e-6), M = C.mesh.get(d.mesh), P = new Float32Array(M.bufs[0]), S = new DataView(M.bufs[1]), B = C.skin.get(d.skin).m; let far = 0;
    for (let t = 0; t < d.count; t += 97) { const i = M.ix[d.from + t], p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], r = [0, 0, 0]; for (let k = 0; k < 4; k++) { const w = S.getUint16(i * 20 + 12 + k * 2, true) / 65535, o = S.getUint8(i * 20 + 8 + k) * 16; for (let e = 0; e < 3; e++) r[e] += w * (B[o + e] * p[0] + B[o + 4 + e] * p[1] + B[o + 8 + e] * p[2] + B[o + 12 + e]); } const m = d.m, q = [0, 1, 2].map((e) => m[e] * r[0] + m[4 + e] * r[1] + m[8 + e] * r[2] + m[12 + e]); far = Math.max(far, Math.hypot(...q.map((x, e) => x - T[t * 3 + e]))); }
    add('posed as its bones are', far < 1e-4 && posed === 1, `${far.toExponential(1)} m; ${posed} posed`); }
  const [, still] = Y.frame(L); add('nothing sent for who stands still', still === 0, `${still} posed`);
  // lighter further off, by the size of its error
  L[1].on = false; Y.frame(L); const all = tri(), at = (z, px = 900, most = 1) => { Y.frame(L, { x: 1, y: 2, z: 3 + z }, px, most); return tri(); }, far = [0.3, 5, 12, 30, 80, 300].map((z) => at(z)); add('lighter as they get smaller, whole up close', far[0] === all && far.every((x, i) => !i || x <= far[i - 1]) && far[5] < all * 0.05, `${all}: ${far.join(', ')}`);
  add('asked for less, less is drawn', at(12, 900, 3) <= far[2], `${at(12, 900, 3)} of ${far[2]}`); at(300); L[0].all = L[1].all = true; add('whole in a cockpit, however far', at(300) === all, `${tri()} of ${all}`); L[0].all = L[1].all = false;
  // clothes and a cabin's light of their own
  L[1].on = true; { const suit = () => { const d = C.shown().find((q) => q.name === 'crew_low' && Math.abs(q.m[12] - 1) < 1e-6), M = C.mesh.get(d.mesh); return [new Uint8Array(M.bufs[2]).slice(), M.writes]; }; Y.frame(L); const [was, w0] = suit(); a.wears(0x112233, 0x445566, 0x778899, 0xaabbcc); Y.frame(L); const [is, w1] = suit(); let n = 0; for (let i = 0; i < is.length; i += 8) n += is[i] !== was[i] || is[i + 2] !== was[i + 2]; Y.frame(L); add('new clothes on the same body, sent once', n > is.length / 80 && w1 > w0 && suit()[1] === w1, `${n} of ${is.length / 8} points another colour, ${w1 - w0} writes, then ${suit()[1] - w1}`); } b.firstPerson(true); Y.frame(L); { const d = C.shown().find((q) => q.name === 'crew_low' && Math.abs(q.m[12] - 3) < 1e-6), B = C.skin.get(d.skin).m, k = (i) => Math.hypot(B[i * 16], B[i * 16 + 1], B[i * 16 + 2]); add('no head in the way of its own eyes, its hands still there', k(2) < 0.01 && k(1) < 0.01 && k(16) > 0.9 && k(17) > 0.9, [1, 2, 16, 17].map((i) => k(i).toFixed(3)).join(' ')); }
  { /* a cabin's light as the baker leaves it (kern/build/cabinlit.h: 4 shares of 65535 a point, 4 signed bytes) */ const n = C.mesh.get(C.shown().find((d) => d.name === 'crew_low' && Math.abs(d.m[12] - 3) < 1e-6).mesh).verts, l = new Uint16Array(n * 4), q = new Int8Array(n * 4), O = { memory: { buffer: new ArrayBuffer(n * 12 + 16) } }; for (let i = 0; i < n; i++) { l.set([(i * 7) % 65536, 65535 - ((i * 3) % 65536), 5, 6], i * 4); q.set([i % 127, -(i % 100), 3, 127], i * 4); } new Uint16Array(O.memory.buffer, 16, n * 4).set(l); new Int8Array(O.memory.buffer, 16 + n * 8, n * 4).set(q); b.lit(O, 16, 16 + n * 8); Y.frame(L);
    const M = C.mesh.get(C.shown().find((d) => d.name === 'crew_low' && Math.abs(d.m[12] - 3) < 1e-6).mesh), D = new DataView(M.bufs[3]); let off = 0, lit = 0, bare = 0; for (let i = 0; i < n; i++) { const sky = half(D.getUint16(i * 8, true)), glow = half(D.getUint16(i * 8 + 2, true)), s = [4, 5, 6, 7].map((k) => D.getInt8(i * 8 + k)); if (sky === 1 && !glow && s.join() === '127,0,0,0') { bare++; continue; } lit++; if (!(Math.abs(sky - l[i * 4] / 65535) < 1e-3 && Math.abs(glow - l[i * 4 + 1] / 65535) < 1e-3 && s.every((x, k) => x === q[i * 4 + k]))) off++; } add('in its cabin\'s light', lit > n / 2 && !off, `${off} of ${lit} points wrong, ${bare} in none`); }
  b.firstPerson(false); L[1].on = false; Y.frame(L); add('hidden', names() === 'crew_low crew_low_glass', names()); L.pop(); Y.frame(L); add('gone when they go', C.mesh.size === 1 && C.skin.size === 1, `${C.mesh.size} meshes`); L.push({ crew: b, on: true }); Y.frame(L); a.end(); L.shift(); Y.frame(L); add('someone else is theirs still', C.mesh.size === 1 && C.shown().every((d) => Math.abs(d.m[12] - 3) < 1e-6), names());
  const bad = Y.end(); add('nothing the renderer would refuse, nothing left behind', !bad.length, bad.slice(0, 5).join('; ') || `${C.records} records`); b.end();
}
