// Node suite: a World made by its build in C++ (kern/place.h, placeStand.h) stands on the same as one told of it by the page, as the tools' Worlds are (src/worldK.js): its ground, the way along its roads,
// rivers, plazas and land cover, everywhere, to the bit
import { nodeWorld } from './node/world.mjs';
import { WorldK, noWorld, ownPlace, landE, heldPlace } from '../../src/worldK.js';
import { OuterK } from '../../src/fieldK.js';
import { skyHow } from '../../src/realCity.js';
import { textAt } from '../../src/placeK.js';
import { finish } from '../../src/lentK.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/placeWhole.h', 'kern/placeStand.h', 'kern/placeTowns.h', 'kern/placeSkyline.h', 'kern/placeRest.h', 'src/tiles.js', 'src/fieldK.js', 'kern/place.h', 'kern/placeSteps.h', 'kern/game.cpp', 'src/worldK.js', 'src/groundK.js', 'src/buildingK.js', 'src/world.js', 'src/mapped.js', 'tools/test/builtk.js'], headless: true };
export const cases = () => [['islands', 'low', 5], ['canyon', 'medium', 8], ['lauterbrunnen', 'low', 10], ['nyc', 'low', 40]].map(([place, tier, cost]) => ({ id: `${place} ${tier}`, place, tier, cost }));

export async function runCase({ id, place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: String(why) });
  const { world: W } = await nodeWorld(place, tier);
  const own = WorldK.of(W), R = mulberry32(3), P = []; ok('its build put it in', own.E === W.building.E && W.building.is.stands);
  const near = (x, z, r) => P.push([x + (R() - 0.5) * r, z + (R() - 0.5) * r]), { d } = W.roadHash; for (let k = 0; k < 4000; k++) near(0, 0, W.size * 1.05);
  for (let k = 0; k < 4000; k++) { const q = ((R() * d.length / 3) | 0) * 3; near(d[q], d[q + 1], 40); }
  for (const A of W.net.areas.slice(0, 500)) near((A.bb[0] + A.bb[2]) / 2, (A.bb[1] + A.bb[3]) / 2, 20); for (const Q of W.real.rivers) for (const q of Q.slice(0, 300)) near(q.x, q.z, 60); for (let k = 0; k < 500; k++) near(0, 0, 2200);
  const all = (K) => P.map(([x, z], k) => { const a = K.ground(x, z, k & 1 ? Infinity : W.loc.rwyH), b = K.E.top(x, z); return [a.h, a.n.x, a.n.y, a.n.z, a.type, b].join(); }), a = all(own); W.kern = null; const b = all(WorldK.of(W));
  let bad = 0, at = ''; const cut = (v) => [v.slice(0, v.lastIndexOf(',')), +v.slice(v.lastIndexOf(',') + 1)]; /* (what is built into the place stands in the build's own only: higher there, the ground the same) */ a.forEach((v, k) => { if (v !== b[k] && !(cut(v)[0] === cut(b[k])[0] && cut(v)[1] > cut(b[k])[1])) { bad++; at ||= `${P[k].map(Math.round)}: ${v} | ${b[k]}`; } }); ok('the ground and all on it, as the page tells it', !bad, `${bad} of ${P.length} differ, ${at}`); ok('of every kind', new Set(a.map((v) => v.split(',')[4])).size > 2); alone(W, tier, () => {}); /* (once round first: the session's own lists as long as they get) */ alone(W, tier, ok); whole(W, tier, ok); land(W, ok); W.dispose(); return out;
}

// the land past the core, as the World's build began it, and as the page would of the same numbers: what it is made of (kern/outer.h Outer's first), the finished heights, the rivers
function land(W, ok) {
  const T = W.tiles, a = T.k, b = new OuterK(W, T.texR, T.far.maxR), E = landE(), of = (k) => { const D = new Float64Array(E.memory.buffer, k.p, 11), I = new Int32Array(E.memory.buffer, k.p, 22), n = (I[13] + 1) ** 2; return [[I[0], I[1], ...D.slice(1, 4), ...I.slice(8, 12), I[13], I[14], D[8], D[9]].join(), new Float32Array(E.memory.buffer, I[12] >>> 0, n), new Float64Array(E.memory.buffer, I[20] >>> 0, I[14] * 8)]; }, A = of(a), B = of(b), same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  ok('the land past the core begun as the page would', T.own !== 0 && A[0] === B[0] && same(A[1], B[1]) && same(A[2], B[2]), `${A[0]}, the page ${B[0]}`); b.free();
}

// the same place's World again, by the C++ alone, the page having no part in any step: it comes to its end, makes what the other's build did, and gives all of it back. (A city up to its buildings: they are the page's workers' to make)
function alone(W, tier, ok) {
  const S = noWorld().E, use = () => { S.areset(); S.atrim(); const u = new Float64Array(S.memory.buffer, S.worldUse(0) >>> 0, 5); return [u[2], u[3]]; }, count = S.worldCount(), was = use(), E = ownPlace(), d = E.halloc(48) >>> 0, q = ['low', 'medium', 'high', 'ultra'].indexOf(tier), city = !!W.loc.city; new Float64Array(E.memory.buffer, d, 6).set([10, 5, 0, 7, 0, 0]);
  E.vlHow(skyHow(W.real)); E.plOpen(W.real.p, d, q, 8 | 128, 0); E.hfree(d); E.plHas(15); const steps = []; let k; while ((k = E.plStep()) > 0) { steps.push(textAt(E, E.plName(k))); if (city && steps.at(-1) === 'buildTowns') break; }
  ok('made by the C++ alone', city ? k > 0 : k === 0, `${steps.length} steps, ${k} ${textAt(E, E.plWhy())}`); const n = (W.N + 1) ** 2, A = new Float32Array(E.memory.buffer, new Float64Array(E.memory.buffer, E.plSay() >>> 0, 7)[6], n), B = W.building.view(Float32Array, W.building.is._H, n); let off = 0; for (let i = 0; i < n; i++) off += A[i] !== B[i]; ok('the same ground', !off, `${off} of ${n} heights differ`);
  const T = E.vlTowns() >>> 0, U = W.building.E, open = (F, t) => (t ? new Float64Array(F.memory.buffer, F.vlParts(t) >>> 0, 6)[2] : -1); if (!city) ok('the same houses', T && (E.vlStep(T, 0, 0, 1e9, Infinity), U.vlStep(U.vlTowns() >>> 0, 0, 0, 1e9, Infinity), open(E, T) === open(U, U.vlTowns() >>> 0)), `${open(E, T)} pieces of them; the page's ${open(U, U.vlTowns() >>> 0)}`); else ok('its city begun', E.skOwn() !== 0);
  if (!city && T) { const most = E.hmMost(new Float64Array(E.memory.buffer, E.vlParts(T) >>> 0, 6)[1]); ok('no piece of its houses has a vertex 65,535 (WebGL ends a strip there: triangles hundreds of metres long)', most > 0 && most <= 65535, most); }
  const [m0, h0] = was, [m1, h1] = use(); ok('something of it is in the memory all share', m1 > m0, `${m1 - m0} blocks, ${h1 - h0} bytes`); E.plGone(); finish(E); const [m2, h2] = use(); ok('all of it given back', m2 === m0 && h2 === h0 && S.worldCount() === count, `${m2 - m0} blocks, ${h2 - h0} bytes left, ${S.worldCount() - count} places`);
}

// a whole World by one call (kern/placeWhole.h), as the app has it: a slice at a time and at one go, the same ground; its houses solid with nobody asked; made again for another flight; given up half-way; nothing left
function whole(W, tier, ok) {
  const S = noWorld().E, use = () => { S.areset(); S.atrim(); const u = new Float64Array(S.memory.buffer, S.worldUse(0) >>> 0, 5); return `${u[2]} blocks, ${u[3]} bytes, ${S.worldCount()} places`; }, q = ['low', 'medium', 'high', 'ultra'].indexOf(tier), d = S.halloc(40) >>> 0; new Float64Array(S.memory.buffer, d, 5).set([10, 5, 0, 0, 0]);
  const make = (ms) => { const p = S.wmNew(W.real.p, q, 7, d, 1) >>> 0; let n = 1, k, far = S.wmFar(p), back = far > 0.05; while ((k = S.wmMore(p, ms)) === 1) { n++; const f = S.wmFar(p); if (f < far || f > 1) back = true; far = f; } return { p, n, k, on: !back && S.wmFar(p) === 1, /* (what the loading bar goes by: from nothing to all of it, never back) */ why: textAt(S, S.wmWhy(p)) }; }, heights = (E) => { const s = new Float64Array(E.memory.buffer, E.plSay() >>> 0, 7), n = (s[0] + 1) ** 2; return new Float32Array(E.memory.buffer, s[6], n).slice(); }; S.wmEnd(make(0).p); const was = use(); /* (once round first: the session's own lists as long as they get) */
  const a = make(1), b = make(0); ok('one call makes it, a slice at a time or at one go', !a.k && !b.k && a.n > 3 && b.n === 1, `${a.n} slices, ${b.n}; ${a.k} ${a.why}, ${b.k} ${b.why}`); ok('...and how far it is goes from nothing to all of it, never back', a.on && b.on); const A = heldPlace(a.p), B = heldPlace(b.p), HA = heights(A), HB = heights(B); ok('...the same ground, every height a number', HA.length === HB.length && HA.every((h, i) => h === HB[i]) && HA.every(Number.isFinite), HA.length);
  const G = W.towns?.city ? [] : [...W.towns.grid.values()].flat().filter((e) => Math.hypot(e[0], e[2]) < 3000 && e[3] > 3 && !e.through && !e.parts).slice(0, 200), at = (e, y) => A.hiAt(e.ob.x, A.top(e.ob.x, e.ob.z) + y, e.ob.z, 0), hit = G.filter((e) => at(e, 1) === 3).length, over = G.filter((e) => at(e, e[3] + 200)).length; /* (over this World's own ground) */
  if (!W.towns?.city) ok('its houses are there to run into', G.length > 10 && hit > G.length * 0.95 && !over, `${hit} of ${G.length}, ${over} in the air over them`); S.wmAgain(a.p, 9); const h2 = heights(A); ok('another flight in it: the same ground', h2.every((h, i) => h === HA[i]), '');
  for (const E of [A, B]) { E.plGone(); finish(E); } { const c = make(0); S.wmEnd(c.p); const p = S.wmNew(W.real.p, q, 7, d, 1) >>> 0; S.wmMore(p, 0.001); S.wmMore(p, 0.001); S.wmEnd(p); } S.areset(); const now = use(); ok('ended, or given up half-way: nothing left', now === was, `${was}; ${now}`); S.hfree(d);
}
