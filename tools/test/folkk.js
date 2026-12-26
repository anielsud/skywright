// Node suite: people (kern/folk.cpp, kern/aboard.h, src/crew.js), as they sit in a flight and as the renderer ends up with them (tapecore.js). The walk and each outfit's figure: walker.js.
//   aboard    everyone in every stock vehicle flown hard: their bones finite and by their seats, moved by the g and the controls; a rider's hands on the grips
//   drawn     whoever is about is drawn where they are, as their bones are, lighter as they get smaller and never less light than was asked, whole in a cockpit; nothing the renderer would refuse, nothing left behind
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Crew, Shown } from '../../src/crew.js';
import { Pen } from '../../src/gfx/pen.js';
import { TapeCore } from './tapecore.js';
export const nodeSuite = { files: ['kern/folk.cpp', 'kern/folk/*', 'kern/aboard.h', 'kern/sitter.h', 'kern/vec.h', 'kern/pen.h', 'kern/build/seats.h', 'kern/simplify.cpp', 'src/crew.js', 'src/aboard.js', 'src/built.js', 'src/shop.js', 'src/gfx/pen.js', 'vendor/kern/folk.js', 'assets/people/*', 'tools/test/tapecore.js', 'tools/test/folkk.js'], headless: false };
const COATS = ['crew_low', 'crew_low_glass', 'crew_low_gold', 'crew_low_clear'];
export const cases = ({ presets }) => [...presets.map((d) => ({ id: d.name, key: 'crew:' + d.name, cost: 2 })), { id: 'drawn', draw: true, cost: 2 }];

// ---- a layer of them over a renderer of maps
function layer() { const C = new TapeCore(), c = C.ctx({ order: 8, bits: 1 }, true), S = new Shown(), pen = new Pen(c, S.E, S.p, true); pen.mats(TapeCore.mats(COATS)); return { C, S, pen, frame: (L, eye = { x: 0, y: 0, z: 2 }, px = 0, most = 1, sun = { x: 0, y: 1, z: 0 }, baked = 0) => { const r = S.frame(L, eye, px, most, sun, baked); pen.send(); return r; }, end() { pen.drop(); S.free(); return [...C.bad, ...C.left().map((x) => x + ' left')]; } }; }
const half = THREE.DataUtils.fromHalfFloat, SLOTS = ['fabric', 'skin', 'paint', 'glass', 'rubber', 'metal', 'hair', 'tint', 'gold'], K = 27;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), flat = { groundAt: () => ({ h: 0, n: V(0, 1, 0), type: 'runway' }), maxGround: () => 0, windAt: () => V(), night: false, groundHeightAtSpawn: 0, walls: (x, z, r, o = []) => { o.length = 0; return o; } };
export async function runCase(c, { presets }) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  if (c.draw) return drawn(add), out;
  const ac = new Aircraft(structuredClone(presets.find((p) => p.name === c.id)), REALISM.pilot), B = ac.built; if (!B.crew.length) { add('nobody aboard', true, ''); ac.end(); return out; }
  ac.spawn(flat, V(), 0.4, { air: true, alt: 900, speed: ac.isHeli ? 10 : 60 }); B.aboard.crewDetail({ pose: true, own: true });
  const first = B.crew.map((r) => Array.from(r.who.bones)), moved = B.crew.map(() => 0); let far = 0, bad = 0, on = 0;
  for (let f = 0; f < 120; f++) {
    const t = f / 60; ac.setControls({ pitch: Math.sin(t * 5), roll: Math.sin(t * 3), yaw: Math.sin(t * 2), throttle: 0.5 + 0.5 * Math.sin(t * 2) }); ac.step(1 / 60, flat); ac.events.length = 0; if (ac.dead) break;
    B.crew.forEach((r, i) => { const x = r.who.bones; for (let k = 0; k < x.length; k++) { if (!Number.isFinite(x[k])) bad++; moved[i] = Math.max(moved[i], Math.abs(x[k] - first[i][k])); } for (let k = 0; k < 54; k += 3) far = Math.max(far, Math.hypot(x[k], x[k + 1], x[k + 2])); if (r.ctl === 'bars') on = Math.max(on, ...r.who.hits().held); });
  }
  const bars = B.crew.some((r) => r.ctl === 'bars'), most = Math.max(...moved);
  add('every bone finite and by its seat', !bad && far < 4, `${bad} not finite, ${far.toFixed(2)} m at most`);
  add('they move with the flight', most > 0.01, `${B.crew.length} aboard, ${most.toFixed(3)} at most`);
  if (bars) add('a rider\'s hands on the grips', on > 0.9, on.toFixed(2));
  ac.end(); return out;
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
