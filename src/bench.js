// Designs looked at in compiled code (kern/bench.h), and what each part is, given to it once. The words, and a design's parts as they lie in its memory: benchWords.js. The one being built: the hangar's
// session (kern/yard.h).
//  - look(design): what any design amounts to (design.js analyze)
import { PARTS, partInfo } from './parts.js';
import { measuresOf } from './partModels.js';
import { noWorld } from './worldK.js';
import { PART, names, number, partsAt, partsTo, lookAt, saysOf } from './benchWords.js';
import * as THREE from 'three';

const ENGINES = { prop: 0, jet: 1, rocket: 2, drive: 3, rotor: 4, tailrotor: 5, marine: 6 }, FITS = { wing: 1, fin: 2, gear: 3 }, KIND = { wing: 1, car: 2, bike: 2, fuselage: 3 }, ROLE = { flap: 1, fixed: 2, ctrl: 3, aileron: 4 }, AIR = { gear: 1, fuselage: 2, cockpit: 2 }, STANDS = { box: 1, paddock: 2 };
// long round extras are sized as bodies are, and look the same turned about their own axis
export const ROUND_EXTRAS = new Set(['x_nosecone', 'x_tailcone', 'x_tank']);
const ROCKET_BODIES = new Set(['fus_rocket']); // (one of these makes the whole build a rocket: it steers like one and, with no main wings, launches standing up)
const FACT = 43, FACE = 16, COL = 10, GIST = 40; // (numbers each: kern/bench.h Fact, Face, Col; kern/made.h Gist)
saysOf((id) => PARTS[id]?.name);

// what each part is, given once (and packed for the app: tools/native/app/parts.mjs)
export function facts(E) {
  const F = [], S = [], C = [], G = [], H = [], y = (v) => (v ? 1 : 0), ids = Object.keys(PARTS); for (const id of ids) number(id);
  for (const id of names.slice(0, ids.length)) {
    const d = PARTS[id], I = partInfo(id), e = d.engine, g = d.gear, solid = new THREE.Box3().setFromPoints(I.hull), cols = measuresOf(id).columns || [];
    F.push(KIND[d.cat] || 0, FITS[d.attach] || 0, y(d.cat === 'fuselage' || ROUND_EXTRAS.has(id) || (e && !['drive', 'rotor', 'tailrotor'].includes(e.type))), d.color, d.mass, d.hp, e ? ENGINES[e.type] : -1, e?.thrust || 0, e?.ab || 0, e?.burn || 0, ...(e?.propAt || [0, 0, 0]),
      y(d.wing), y(d.wing?.flaps), y(g), y(g?.drive), y(g?.steer), y(g?.float), y(g?.skid), y(d.smoke), y(d.boatHull), y(ROCKET_BODIES.has(id)), ...I.box.min.toArray(), ...I.box.max.toArray(), ...I.centroid.toArray(), ...solid.min.toArray(), ...solid.max.toArray(),
      S.length / FACE, I.surfaces.length, C.length / COL, cols.length, Math.max(1, new Set(cols.map((c) => c[0].toFixed(4))).size));
    for (const s of I.surfaces) S.push(...s.pos, ...s.n, ...s.s, ...s.f, s.area, s.chord, s.ar ?? NaN, ROLE[s.role] || 0); for (const c of cols) C.push(...c.slice(0, 6), ...(c.length > 6 ? [c[6], c[7], c[8], 1] : [0, 0, 0, 0]));
    const w = d.wing, b = d.boatHull, at = (v) => v || [0, 0, 0]; G.push(w ? 3 : AIR[d.cat] || 0, d.frontal ?? 1, d.riderDrag || 0, y(d.rcs), w?.camber || 0, y((w?.ar || 9) < 2.6), y(e?.ram), y(e?.sound === 'electric'), e?.idleRpm || 0, e?.maxRpm || 0, e?.vmax || 0, ...at(e?.thrustAt), y(e?.rudderAt), ...at(e?.rudderAt), y(e?.kind === 'swivel'), e?.steer || 0, e?.rudderArea || 0,
      g?.len || 0, g?.r || 0, g?.flen || 0, g?.clen ?? 1, g?.cr ?? 0.3, y(g?.brake), g?.grip || 0, y(g?.retract), g?.limit || 4, b?.cp || 0, b?.lat || 0, b?.planing || 0, b?.turn || 0, b?.bank || 0, H.length / 3, I.hull.length, measuresOf(id).axleHalf || 0, STANDS[d.stand] || 0, y(d.open)); for (const h of I.hull) H.push(h.x, h.y, h.z);
  }
  E.areset(); const z = E.benchFacts(put(E, F), ids.length, put(E, S), S.length / FACE, put(E, C), C.length / COL), want = (FACT * 8) | ((FACE * 8) << 12) | ((COL * 8) << 20); if (z !== want || F.length !== ids.length * FACT) throw new Error(`the workbench's lists differ: ${z} / ${want}, ${F.length / ids.length} numbers a part`);
  if (E.madeGists(put(E, G), ids.length, put(E, H), H.length / 3) !== GIST || G.length !== ids.length * GIST) throw new Error('a part\'s list differs (kern/made.h Gist)');
}
export const put = (E, A) => { const p = E.aalloc(A.length * 8 + 8) >>> 0; new Float64Array(E.memory.buffer, p, A.length).set(A); return p; };
let ready = null;
// (its room begun again: what's asked of it is read before the next thing is)
export function mod() { const E = noWorld().E; if (ready !== E) { facts(E); ready = E; } E.areset(); return E; }
const nums = (E, p, n) => new Float64Array(E.memory.buffer, p >>> 0, n), ints = (E, p, n) => new Int32Array(E.memory.buffer, p >>> 0, n);
// ---- what a design amounts to
export const partsIn = (E, L) => { const p = E.aalloc(L.length * PART + 8) >>> 0; partsTo(E.memory.buffer, p, L); return p; };
export const partsOut = (E, p, n) => partsAt(E.memory.buffer, p >>> 0, n);
export const lookOut = (E, p) => lookAt(E.memory.buffer, p >>> 0, (x, y, z) => new THREE.Vector3(x, y, z));
export function look(design) { const E = mod(); return lookOut(E, E.benchLook(partsIn(E, design.parts), design.parts.length, design.vertical ? 1 : 0)); }
// { rocket: it has a rocket's body; road: road wheels and no wings, a land vehicle whatever pushes it; wings }
export function kindOf(design) { const E = mod(), k = E.benchKind(partsIn(E, design.parts), design.parts.length); return { rocket: (k & 1) !== 0, road: (k & 2) !== 0, wings: (k & 4) !== 0 }; }
// the columns of hull of a list of parts, in the design's frame: [{ b, a, n, h, dA, side, part }] (src/boat.js)
export function hullsOf(parts) {
  const E = mod(), p = E.benchHulls(partsIn(E, parts), parts.length) >>> 0, n = nums(E, p, 1)[0], D = nums(E, p + 8, n * 14), v = (o) => new THREE.Vector3(D[o], D[o + 1], D[o + 2]);
  return Array.from({ length: n }, (_, i) => { const o = i * 14; return { b: v(o), a: v(o + 3), n: D[o + 13] ? v(o + 6) : null, h: D[o + 9], dA: D[o + 10], side: D[o + 11], part: D[o + 12] }; });
}
// a design as the block of numbers it flies by (kern/made.h): { n: its counts, f: the block, rows: which part of the design each of its is }. mode: 0 Arcade, 1 Pilot, 2 Simulator
export function madeOf(design, mode) { const E = mod(), p = E.made(partsIn(E, design.parts), design.parts.length, mode) >>> 0, n = ints(E, p, 7).slice(); return { n: n.subarray(0, 6), f: nums(E, p + 32, n[6]).slice(), rows: ints(E, p + 32 + n[6] * 8, n[0]).slice() }; }
// a part put where a tap met the vehicle (p, n: Vector3s, the design's space), not yet on it
export function placePart(id, p, n) { const E = mod(); return partsOut(E, E.benchLaid(number(id), put(E, p.toArray()), put(E, n.toArray())), 1)[0]; }
