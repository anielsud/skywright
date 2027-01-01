// Node suite: what a flight's frame draws, written in one call from the list in C++ (kern/show.h, src/showK.js). The same layers over one World on two pages: one frames each by itself, as the
// other suites do, the other has all of them say what is theirs and one call write it. What is drawn is the same, whatever order they were made in; it goes to the renderer once, in the layers' order;
// what throws isn't drawn and the rest is, from either module; what isn't up says nothing; nothing is left behind.
import { layerDefs } from '../../src/gfx/layers.js';
import * as THREE from 'three';
import * as Q from '../../src/gfx/quality.js';
import { FILES } from '../../src/gfx/stageK.js';
import { NavLights } from '../../src/navLights.js';
import { TUBES } from '../../src/shaders.js';
import { standIn } from './node/soilfill.mjs';
import { show, DRAWN } from '../../src/showK.js';
import { begun } from '../../src/gfx/pen.js';
import { idsFrom } from '../../src/penIds.js';
import { RingRace } from '../../src/missions.js';
import { Effects } from '../../src/effects.js';
import { mulberry32 } from '../../src/noise.js';
import { pageCore, inUse } from './node/pagecore.mjs';
import '../../src/gfx/layers/flora.js';
import { decodeCanopy, farCanopy } from './canopyfile.js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { drawn, beside, gone, cam, look, PAGE } from './node/beside.mjs';
for (const f of ['airport', 'airportArea', 'terrain', 'farfield', 'water', 'fx', 'flash', 'sky', 'clouds', 'space', 'precip', 'flare', 'screen', 'softShadow', 'hud', 'lights', 'sites']) await import(`../../src/gfx/layers/${f}.js`);
export const nodeSuite = { files: ['kern/show.h', 'kern/stage.h', 'kern/setup.h', 'src/gfx/stageK.js', 'kern/pen.h', 'kern/mem.h', 'kern/game.cpp', 'src/showK.js', 'src/gfx/pen.js', 'src/gfx/layers.js', 'src/gfx/gfx.js', 'src/worldK.js', 'src/thingsK.js', 'src/soilK.js', 'kern/scene.h', 'tools/test/node/pagecore.mjs', 'tools/test/node/beside.mjs', 'tools/test/onecall.js'], headless: true };
export const cases = () => [{ id: 'one call', place: 'islands', world: 'islands', cost: 3 }, { id: 'made and gone', place: 'islands', world: 'islands', whole: true, cost: 6 }];
const IDS = ['world.terrain', 'airport.ground', 'airport.lights', 'world.papi', 'world.airportLOD', 'world.parked', 'world.radar', 'world.beacon', 'world.sock', 'farfield', 'world.water', 'fx', 'fx.flash'];

const MADE = ['world.sky', 'world.clouds.mesh', 'world.deck', 'world.space.sheet', 'world.rain', 'world.snow', 'post.flare', 'fx', 'fx.flash', 'post.screen', 'F.ac.softShadow', 'F.hud', 'F.nav', 'farfield', 'canopy', 'world.flora.group', 'airport.ground', 'airport.lights', 'airport.nameBoard', 'airport.fence', 'world.papi', 'world.rabbit', 'world.airfield.signs', 'world.airportLOD', 'world.radar', 'world.beacon', 'world.sock', 'world.water', 'stuntPark', 'waterPark', 'world.pad.group', 'world.marina.group', 'F.mission.group'], soon = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((f) => setImmediate(f)); };
// the layers made in C++, over the islands, by layers.js as in the game: up at every quality, a flight after a flight, a change of quality; nothing left after the last
async function whole(c, { ok, add }) {
  /* (only these: another suite in this worker may have had the rest of the game's registered, and the airport's lets go of its planes' shapes once they are made, which the World here is shared for) */
  const { Layers, registerLayer, registerFacts, layerDefs: mine } = await import('../../src/gfx/layers.js?made'); if (!mine().length) { registerFacts((g, add) => { add('boatfx', false); add('streaks', false); }); for (const d of layerDefs()) if (MADE.includes(d.id)) registerLayer(d); }
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('islands'); W.reset(); const had = W.flora.canopy, far = (W.flora.canopy = farCanopy(W, decodeCanopy(new Uint8Array(gunzipSync(readFileSync(new URL('../../assets/real/islands/canopy.bin.gz', import.meta.url))))), 3000)); const keep = { ...FILES }, B = await pageCore({}, false), L = new Layers(B.gfx), S = L.stage, X = new Effects({ flash: true, world: W }), err = console.error, told = []; FILES.picture = async () => ({ width: 8, height: 8, data: new Uint8Array(256) }); FILES.pixels = (im) => im.data; FILES.late = () => null; console.error = (m) => told.push(m);
  const left = () => { B.gfx.flush(); const C = B.C; return ['draw', 'mi', 'mesh', 'tex', 'target', 'view', 'set', 'skin'].filter((k) => C[k].size).map((k) => `${C[k].size} ${k}`).join(', '); }; let up = '', gone_ = '', n = 0, more = ''; const used = {};
  try {
    for (const tier of ['low', 'medium', 'high', 'ultra', 'low', 'ultra', 'low']) { /* (low last: the light the next case's ground is drawn by is as a page begins) */
      const race = new RingRace(W, { radius: 6 }, 'pilot'), root = new THREE.Object3D(), N = new NavLights(root, [{ mode: 3, pos: new THREE.Vector3(0, 0, -2), dir: new THREE.Vector3(0, -0.08, -1), color: [1, 1, 1], size: 1, power: 6, part: -1 }], { spot: true }), world = Object.create(W, { qName: { value: tier }, disposed: { value: false, writable: true } });
      const g = { view: 'flight', flight: { world, effects: X, nav: N, ac: { root, built: { solos: [] } }, cfg: { location: 'islands' }, mission: race }, scene: W.group }; const waits = () => { const r = L.report(); return MADE.some((id) => !r[id]?.ready && !r[id]?.failed); }; for (let i = 0; i < 8 || (i < 2000 && waits()); i++) { look(Math.min(i, 7) * 20, 90, 0, 100, 60, 0); L.frame(cam, g); B.gfx.flush(); await soon(3); } /* (till each has said it's ready: their pictures come when they come) */
      const want = MADE.filter((id) => !(id === 'post.flare' && !Q.postCfg(tier)) && !(id === 'fx.flash' && tier === 'low') && !(id === 'post.screen' && !Q.screenCfg(tier)) && !(id === 'F.ac.softShadow' && Q.shadowCfg(tier))), r = L.report(), at = MADE.filter((id) => L.live.get(id)?.ctx.C); n += at.length; if (at.join() !== want.join() || MADE.some((id) => !r[id].ready || r[id].failed)) up ||= `${tier}: ${at} | ${MADE.filter((id) => r[id].failed).map((id) => id + ' ' + r[id].failed)}`;
      world.disposed = true; L.frame(cam, {}); await soon(); L.frame(cam, {}); const l = left(); if (l) gone_ ||= `${tier}: ${l}`; race.dispose(); const u = inUse(); if (used[tier] && parseInt(u) > parseInt(used[tier])) /* (fewer: something the suites before let go of was collected) */ more ||= `${tier}: ${u}, ${used[tier]} before`; used[tier] = u;
    }
    add('each made at the qualities that have it', up, `${n} in all`); add('a flight over: nothing of theirs left', gone_); add('nor in the C++\'s memory: no more in use than after the last such flight', more, Object.values(used).join()); const S2 = S.warmed().length; ok('the materials left are the warmed ones', B.C.materials.size === S2 && S2 > 10, `${B.C.materials.size}, ${S2}`); ok('nothing refused, nothing thrown', !B.C.bad.length && !told.length, B.C.bad[0] || told[0]); ok('no table of the sky left', S.sky.size === 0, S.sky.size);
  } finally { Object.assign(FILES, keep); console.error = err; X.dispose?.(); W.flora.canopy = had; far.dispose(); }
}

export async function runCase(c) { const own = c.whole ? () => {} : standIn(); /* (a second terrain with rock of its own on the one World) */ try { return await run(c); } finally { own(); } }
async function run(c) {
  const get = document.getElementById, real = performance.now, out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why), R = mulberry32(3); let clock = 0;
  document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); performance.now = () => clock; if (c.whole) { try { await whole(c, { ok, add }); } finally { document.getElementById = get; performance.now = real; } return out; }
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.place); W.reset(); const X = new Effects({ flash: true, world: W }), F = { world: W, effects: X, warm: false }, X2 = new Effects({ flash: true, world: W }), G = W.terrainMat, U = G.userData.U, own = (value) => ({ value }), v4 = () => new THREE.Vector4(R(), R(), R(), R());
  /* (a second terrain with rock bands of its own, its tables made again whenever the first's are: what the first wrote must lie still while the second is written) */ const F2 = { ...F, effects: X2, world: Object.create(W, { terrainMat: own(Object.create(G, { userData: own({ ...G.userData, U: { ...U, rockBand: own(Array.from({ length: 10 }, v4)) } }) })) }) }, tube = TUBES.tubeA.value[0].clone();
  /* (the distant land's mesh is given out once, and two pages take it here: it is kept till both have. One is always waiting, wherever the suites before left it) */
  const far = W.tiles.far, taken = far.taken; let takes = 0, given = 0; far.taken = () => { if (++takes % 2) return; given++; taken.call(far); };
  for (let k = 0; k < 400 && !far.fresh; k++) far.update({ x: 270 + (k < 200 ? 0 : 3 * far.T), z: 0 }, 4);
  try {
    const A = await pageCore(), B = await pageCore(), S = show(), had = S.lines.size; idsFrom({ reserveIds(k, m) { for (;;) { const a = A.gfx.reserveIds(k, m), b = B.gfx.reserveIds(k, m); if (a === b) return a; (a < b ? A : B).gfx.reserveIds(k, Math.abs(a - b)); } } }); /* (numbers neither has) */
    /* (as in a browser: the renderer reads what a record points at where it lies, so none of it may be written over before the frame is sent) */
    for (const E of new Set([S.E, X.E])) { begun(E); E.penFresh(1); } for (const P of [A, B]) P.gfx.records = (m, at, words, n) => { P.gfx.flush(); P.C.apply(m, at, words, n); };
    const def = (id) => layerDefs().find((d) => d.id === id), LA = [], LB = []; for (const id of IDS) LA.push(await A.layer(def(id), F, {})); for (const id of [...IDS].reverse()) LB.push(await B.layer(def(id), F, {})); LB.reverse(); /* (made last to first) */ for (const [P, L] of [[A, LA], [B, LB]]) for (const id of ['world.terrain', 'fx']) L.push(await P.layer(def(id), F2, {}));
    const C = { x: 270, y: W.loc.rwyH + 10, z: 0 }, place = new Map(IDS.map((id) => [id, def(id).place])), was = B.gfx.records; let sends = 0, tapes = []; B.gfx.records = function (m, at, words, n, whose) { if (whose) { sends++; tapes.push(whose.filter((_, i) => i & 1)); } return was.call(this, m, at, words, n, whose); };
    let bad = '', order = '', often = '', idle = 0, seen = 0, homes = 0; const wrote = new Set(), failed = [], fail = (id, e) => failed.push([id, e]);
    const frame = (n, skip = null, also = null) => {
      const o = { camera: cam, n }; clock += 33; for (const l of LA) if (l.def.id !== skip) l.frame(o); sends = 0; tapes = []; for (const l of LB) if (l.def.id !== skip) l.def.update(l.ctx, o); also?.go(true); homes = Math.max(homes, new Set([...S.lines.values()].map((l) => l.E)).size); S.frame(B.gfx, o, fail); B.gfx.flush();
      const names = tapes.flat(), at = names.map((q) => place.get(q)); names.forEach((q) => wrote.add(q)); if (at.some((p, i) => i && p < at[i - 1])) order ||= `frame ${n}: ${names}`; const w = beside(drawn(A), drawn(B)); if (w) bad ||= `frame ${n}: ${w}`; seen = Math.max(seen, drawn(B).length); return names;
    };
    const fly = (n) => { TUBES.tubeA.value[0].x = n; const a = n / 9; look(C.x + Math.sin(a) * (80 + n * 20), C.y + 10 + n * 3, C.z + Math.cos(a) * (80 + n * 20), C.x, C.y, C.z); W.t += 0.033; W.gust.set(R() * 9, 0, R() * 9); if (n % 11 === 3) X.explosion(cam.position.clone().set(C.x, C.y + 5, C.z), 1.4); if (n % 13 === 5) X2.explosion(cam.position.clone().set(C.x + 40, C.y + 9, C.z), 2); for (const x of [X, X2]) x.update(0.033, { x: 1, z: 2 }); };
    fly(0); for (let i = 0; i < 20; i++) frame(0); /* (the sea's waves are worked out a few moments a frame, swell.h: there in both) */ bad = order = ''; /* (the light the ground's photographs are divided by, airK.js wbK, is there from the end of a page's first frame: one page's ground was written before that, the other's after, wherever this ran first (#933)) */
    for (let n = 1; n <= 90; n++) { fly(n); for (const L of [LA, LB]) L.forEach((l, i) => { l.ctx.on = (n + i) % 17 !== 16; }); frame(n); if (sends > 1) often ||= `frame ${n}: ${sends}`; if (n % 10 === 0) idle += (() => { const r = B.C.records; for (const l of LB) l.def.update(l.ctx, { camera: cam, n }); S.frame(B.gfx, { camera: cam, n }, fail); B.gfx.flush(); return B.C.records - r; })(); }
    ok('the distant land, in both', given === 1 && takes === 2, `taken ${takes} times`); add('drawn as each by itself', bad || failed[0]?.join(': '), `${seen} at most, ${wrote.size} layers of ${IDS.length} wrote`); add("in the layers' order, whatever order they were made in", order); add('sent once a frame', often, `${homes} places`); ok('from a World\'s place and the session\'s', homes > 1, homes); ok('nothing changed, nothing sent', !idle, idle); ok('most of them wrote something', wrote.size > 8, [...wrote]);
    // one not up: not a word of it, the rest as ever
    for (const L of [LA, LB]) for (const l of L) l.ctx.on = true; bad = ''; let word = 0; for (let n = 91; n < 100; n++) { fly(n); if (frame(n, 'world.radar').includes('world.radar')) word++; } fly(100); frame(100); add('one that is not up says nothing, and is right when it is again', word ? `${word} times` : bad);
    // what throws, in either module, between the others: told once, not drawn, the others all there
    for (const [what, E] of [['the session\'s', S.E], ["the World's", X.E]]) { const l = S.line(DRAWN.things, E, 0xfffffff0, null, { id: 'broken', place: place.get('world.airportLOD') + 0.5 }); bad = ''; failed.length = 0; for (let n = 101; n < 111; n++) { fly(n); frame(n, null, l); } add(`one that throws, in ${what} module: the rest drawn as ever`, bad, `${failed.length} times`); ok(`and its layer told, ${what}`, failed.length === 10 && failed.every(([id]) => id === 'broken'), failed.map((f) => f[0])); l.end(); }
    bad = ''; failed.length = 0; fly(120); frame(120); add('and as ever once it is gone', bad || failed[0]?.join(': '));
    for (const l of [...LA, ...LB]) l.end(); ok('out of the list with their layers', S.lines.size === had || S.lines.size === had + 1, `${S.lines.size}, ${had} before`); /* (the air's own: it stays) */ add('nothing refused, nothing left', (await gone(A)) || (await gone(B)));
  } finally { delete far.taken; idsFrom(null); TUBES.tubeA.value[0].copy(tube); X.dispose?.(); X2.dispose?.(); document.getElementById = get; performance.now = real; }
  return out;
}
