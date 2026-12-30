// The small sites as C++ builds them into a World (kern/placeBuilt.h, sitesBuild.h), in every place at every quality tier: the launch complex, the marina, New York's helipads, the stunt park, the canyon jump and
// the water park. Each is where it should be and clear of what it should be clear of; what is stood on, met and run into is what the stored models hold, where the site stands; and what the page is told of it is so.
// With models that are missing, cut short or of another game no place is built: the error names the file.
import * as THREE from 'three';
import { World, LOCATIONS, RUNWAYS, RWY } from '../../src/world.js';
import { loadReal } from '../../src/realworld.js';
import { Stage } from '../../src/place.js';
import { placesReady } from '../../src/placeModels.js';
import { noWorld } from '../../src/worldK.js';
import { parkIds, parkModel, marinaModel, helipadModels, launchPieces } from '../models/placeModels.mjs';
import { N } from '../models/parks/plan.mjs';
import { picturesReady } from '../../src/pictures.js';
import { STOCK_FIT } from '../../src/launchpad.js';
import { analyze } from '../../src/design.js';
import { textAt } from '../../src/placeK.js';
import { padOf, deckOf, quayOf, parkOf, placed, shellOf, lotOf } from './built.js';

export const nodeSuite = { files: ['kern/sitesBuild.h', 'kern/sitePlans.h', 'kern/placeBuilt.h', 'kern/placeModels.h', 'kern/parks.h', 'kern/missions.h', 'kern/hits.h', 'kern/world.h', 'kern/game.cpp', 'src/placeModels.js', 'src/partModels.js', 'src/launchpad.js', 'src/helipad.js', 'src/marina.js', 'src/stuntPark.js', 'src/waterPark.js', 'src/parksK.js', 'src/buildingK.js', 'src/world.js', 'assets/models/places.bin.gz', 'tools/models/placeModels.mjs', 'tools/test/built.js', 'tools/test/sitesk.js'], headless: true };
const PLACES = ['lauterbrunnen', 'islands', 'canyon', 'nyc'], TIERS = ['low', 'medium', 'high', 'ultra'];
// (a World of each case's own, its data loaded at its quality, which lets go of what the place's shared World reads: so not in a worker that has that one, hence a name of their own)
export const cases = () => [...PLACES.flatMap((p) => TIERS.map((q) => ({ id: `${p} ${q}`, place: p, tier: q, world: `${p} sites`, cost: p === 'nyc' ? 30 : 8 }))), { id: 'the models missing or broken', broken: true, world: 'islands sites', cost: 6 }];

const V = (x, y, z) => new THREE.Vector3(x, y, z), DOWN = V(0, -1, 0);
class Check {
  constructor() { this.bad = []; this.n = 0; this.seen = {}; }
  ok(what, yes, why = '') { this.n++; if (!yes && this.bad.length < 8) this.bad.push(why === '' ? what : `${what}: ${why}`); }
  near(what, a, b, d = 1e-6) { this.ok(what, Math.abs(a - b) <= d, `${a}, not ${b}`); }
  saw(k, n = 1) { this.seen[k] = (this.seen[k] || 0) + n; }
}
const finite = (g) => Object.values(g.attributes).every((a) => a.array.every((v) => v === v && Math.abs(v) < 1e7)), solid = (W, p) => W.treeHit(p, false) === 2;
// the triangles you can stand on (A: 20 numbers each, in the World) met by a ray down onto each one's middle, or something over it: every one that faces up and isn't a sliver
function stoodOn(K, what, W, A) {
  let n = 0; for (let i = 0; i < A.length; i += 20) { const a = V(A[i], A[i + 1], A[i + 2]), b = V(A[i + 3], A[i + 4], A[i + 5]), c = V(A[i + 6], A[i + 7], A[i + 8]), m = a.clone().add(b).add(c).divideScalar(3), up = b.sub(a).cross(c.sub(a)); if (up.y < 0.5 * up.length() || up.length() < 0.2) continue;
    const r = W.surfRay(m.clone().setY(m.y + 0.5), DOWN, 1); K.ok(`${what}: met at triangle ${i / 20}`, r && r.t <= 0.5 + 1e-3, `${r?.t} at ${m.toArray().map((v) => v.toFixed(1))}`); n++; } K.saw(`${what}: met`, n);
}

function pad(K, W, presets) {
  const P = W.pad, Q = padOf(W), at = (lx, lz, y = 0) => V(P.x + lx * P.cs + lz * P.sn, y, P.z - lx * P.sn + lz * P.cs), pieces = Object.keys(launchPieces()).length;
  K.ok('pad: its pieces are in the file', pieces > 0); K.ok('pad: on the ground', Q.g0 >= Q.lo && P.top > Q.g0 && P.top - Q.g0 < 4 && P.floorY < P.top, `${[Q.lo, Q.g0, P.top, P.floorY]}`);
  for (const r of RUNWAYS) K.ok(`pad: clear of runway ${r.name}`, Math.abs(P.x - r.x) > RWY.width / 2 + N.HALF || Math.abs(P.z) > RWY.len / 2 + N.HALF, `${P.x}, ${P.z}`);
  for (let i = -N.HALF; i <= N.HALF; i += N.HALF / 4) for (let j = -N.HALF; j <= N.HALF; j += N.HALF / 4) { const p = at(i, j); K.ok('pad: clear of roads', !W.nearRoad(p.x, p.z, 1), `${p.x}, ${p.z}`); K.ok('pad: dry', !W.waterOver?.(p.x, p.z, W.heightAt(p.x, p.z)), `${p.x}, ${p.z}`); }
  { const { geometry, lamps } = shellOf({ E: P.E, p: P.site }); K.ok('pad: its walls', geometry.attributes.position.count > 1000 && finite(geometry)); K.ok('pad: its lamps', lamps && finite(lamps)); }
  K.ok('pad: its solids', Q.solids.length > 5, Q.solids.length); const felt = () => { for (const s of Q.solids) { const p = at(s.lx, s.lz, (s.y0 + s.y1) / 2); K.ok(`pad: solid at ${s.lx.toFixed(1)}, ${s.lz.toFixed(1)}`, solid(W, p)); K.ok('pad: nothing over it', !solid(W, p.setY(s.y1 + 60))); K.saw('solids'); } };
  { const E = P.E, f = new Float64Array(E.memory.buffer, E.btStockFit(), 8), S = STOCK_FIT; K.ok('pad: the stock rocket measured the same in both hosts', [S.c.x, 0, S.c.z, S.Rf, S.yRest, S.y0, S.y1, S.reach].every((v, k) => v === f[k])); }
  felt(); K.ok('pad: no stand yet', !P.stand && !P.slab && P.armClear); const none = W.groundAt(P.x, P.z, 1e4).h;
  const tall = presets.filter((d) => analyze(d)?.vertical), stock = tall.find((d) => d.name === 'Rocket') || tall[0];
  for (const [d, fit] of [[stock, STOCK_FIT], [tall[0], null], [tall.at(-1), null]]) {
    const up = P.setStand(structuredClone(d), fit); K.ok(`${d.name}: a stand`, up && P.stand && P.slab); if (!up) continue; K.saw('stand'); const I = up.info, q = padOf(W), T = q.tower, g = shellOf({ E: P.E, p: P.slab }).geometry; K.ok(`${d.name}: its slab`, g.attributes.position.count > 100 && finite(g));
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, r = (I.rIn + I.rOut) / 2, p = at(Math.cos(a) * r, Math.sin(a) * r); K.near(`${d.name}: its deck is stood on`, W.groundAt(p.x, p.z, P.deckY + 1).h, P.deckY); }
    K.near(`${d.name}: its trench under the hole`, W.groundAt(P.x, P.z, P.deckY + 1).h, P.floorY); { const p = at(N.HALF - 1, -N.HALF + 1); K.near(`${d.name}: its slab is stood on`, W.groundAt(p.x, p.z, P.top + 5).h, P.top); }
    K.ok(`${d.name}: its tower clear of the hole`, Math.hypot(T.lx, T.lz) > T.hw + I.rIn && T.top > P.deckY); K.ok(`${d.name}: its tower felt`, solid(W, at(T.lx, T.lz, (P.top + T.top) / 2)) && !solid(W, at(T.lx, T.lz, T.top + 1))); K.ok(`${d.name}: nothing in the rocket's way`, !solid(W, V(P.x, P.deckY + 3, P.z)) && !solid(W, V(P.x, P.deckY + 60, P.z)));
    const s = P.spawnPose(); K.ok(`${d.name}: stands over the hole`, Math.hypot(s.origin.x - P.x, s.origin.z - P.z) < 1 && s.origin.y > P.floorY); K.ok(`${d.name}: held till its arm has swung`, !P.armClear); felt();
  }
  P.setStand(null); K.ok('pad: its stand gone', !P.stand && !P.slab && P.armClear); K.near('pad: bare again', W.groundAt(P.x, P.z, 1e4).h, none);
}

function marina(K, W) {
  const M = W.marina; K.ok('a marina where there is one', !!M === !!W.loc.marina); if (!M) return; const Q = quayOf(W), river = !!W.loc.marina.river, T = marinaModel(river ? 'landing' : 'harbour'); K.saw(river ? 'river' : 'harbour');
  { const { geometry, lamps } = shellOf({ E: M.p && W.building.E, p: M.p }); K.ok('marina: its walls', geometry.attributes.position.count > 1000 && finite(geometry)); K.ok('marina: its lamps', lamps?.attributes.position.count >= T.lamps.p.length / 3); }
  stoodOn(K, 'marina', W, placed(T.coll, { x: M.x, y: M.wl, z: M.z }, Q.cs, Q.sn).raw);
  for (const s of T.solids) K.ok(`marina: solid at ${s.lx}, ${s.lz}`, solid(W, Q.W(s.lx, s.lz, M.wl + (s.y0 + s.y1) / 2))); K.saw('solids', T.solids.length);
  { const p = M.start.pos, g = W.groundAt(p.x, p.z); K.ok('marina: its start is on water', g.type === 'water', g.type); K.ok('marina: and deep enough', g.h - W.heightAt(p.x, p.z) > 1, g.h - W.heightAt(p.x, p.z)); K.near('marina: at its own level', g.h, M.wl, river ? 0.6 : 0.05); const s = W.sites.find((q) => q.kind === 'marina'); K.ok('marina: boats start there', s?.fits({ boat: true }) && !s.fits({}) && s.at(0).distanceTo(p) < 1e-9 && Math.abs(s.at(2).distanceTo(p) - 14) < 1e-9); }
  K.ok('marina: moorings', river || Q.moorings.length > 0); K.ok('marina: boats lie there', M.boats.length > 0 && M.boats.every((b) => W.groundAt(b.x, b.z).type === 'water' && Math.abs(b.y - M.wl) < 1 && b.pick < 1), JSON.stringify(M.boats)); K.saw('boats', M.boats.length);
  const F = W.marinaSite, L = Q.L(M.x + F.s.x * 10, M.z + F.s.z * 10); K.ok('marina: along the shore', Math.abs(L[0]) < 1e-6 && Math.abs(L[1] - 10) < 1e-6 || Math.abs(Math.abs(L[0]) - 10) < 1e-6 && Math.abs(L[1]) < 1e-6, L.join());
}

function helipads(K, W) {
  const H = W.helipads; K.ok('helipads where there are some', !!H === !!W.loc.city?.helipads?.length); if (!H) return; const M = helipadModels(); K.ok('helipads: all of them', H.pads.length === W.loc.city.helipads.length);
  for (const p of H.pads) { const m = M.pads[p.name], q = deckOf(W, p), c = p.pos; K.near(`${p.name}: its deck over its roof`, p.y, p.roofY + m.y); K.near(`${p.name}: its size`, p.D, m.D); K.ok(`${p.name}: on its roof`, Math.abs(q.off) + p.D <= q.hl + 2.5 && p.D <= q.hw + 6, `${q.off} ${q.hl} ${q.hw}`);
    stoodOn(K, `helipad`, W, placed(m.coll, { x: c.x, y: p.roofY, z: c.z }, p.ux, -p.uz).raw); const r = W.surfRay(V(c.x, p.y + 2, c.z), DOWN, 4); K.near(`${p.name}: its H is stood on`, r?.t, 2, 1e-4); // (32-bit triangles, a few hundred metres up)
    for (const s of m.solids) { const w = q.W((s.u0 + s.u1) / 2, p.roofY + (s.y0 + s.y1) / 2, (s.w0 + s.w1) / 2); K.ok(`${p.name}: solid`, solid(W, w), `${w.toArray()}`); K.saw('solids'); } const s = q.W(m.sockAt[0], p.roofY + m.sockAt[1], m.sockAt[2]); K.ok(`${p.name}: its sock on its mast`, s.distanceTo(q.sockAt) < 1e-6); K.saw('helipads'); }
  const s = W.sites.find((q) => q.kind === 'helipad'), P = H.start; K.ok('helipads: helicopters start on the first', P && s?.fits({ heli: true }) && !s.fits({ boat: true }) && s.y === P.y && s.heading === P.heading);
}

// a park: stood where it is pinned, all its model's triangles there; nothing grows on it; its start in it
function park(K, W, S, id, name) {
  const M = parkModel(id), Q = parkOf(S), what = name; stoodOn(K, what, W, placed(M.coll(), S.O, S.cs, S.sn).raw); K.saw(what); const ground = new Uint32Array(S.E.memory.buffer, S.p + 196, 1)[0];
  K.ok(`${what}: its start is in it`, S.inside(S.start.pos.x, S.start.pos.z)); K.ok(`${what}: others wait behind it`, S.start.at(0).distanceTo(S.start.pos) < 1e-9 && S.start.at(3).distanceTo(S.start.pos) > 5); { const p = Q.W(V(3, 1, -7)), l = Q.Lp(p); K.ok(`${what}: its frame`, l.distanceTo(V(3, 1, -7)) < 1e-6); }
  K.ok(`${what}: bare`, S.bare.every((b) => W.flora.none.some((o) => b.every((v, i) => Math.abs(v - o[i]) < 1e-9))) && (name === 'water park' || S.bare.length > 0), S.bare.length);
  if (name === 'stunt park') { const g = lotOf({ E: S.E, p: ground }); g.computeBoundingBox(); K.ok('stunt park: its lot', finite(g) && Math.abs(g.boundingBox.max.x / N.PAD0 - 1) < 0.15 && Math.abs(g.boundingBox.min.x / N.PAD0 + 1) < 0.15 && Math.abs(g.boundingBox.max.z / N.PAD1 - 1) < 0.2 && Math.abs(g.boundingBox.max.y) < 0.5, JSON.stringify(g.boundingBox)); }
  else K.ok(`${what}: no lot`, !ground);
  return M;
}
function parks(K, W) {
  const S = W.stunts, A = W.waterParks, { theme = 'canyon' } = W.loc.stunts || {}; K.ok('a stunt park where there is one', !!S === !!W.loc.stunts); K.ok('a water park where there is one', !!A === !!W.loc.waterPark);
  if (S) {
    const id = `stunt.${theme}`; K.ok('stunt park: there is a model of it', parkIds().includes(id), id); const M = park(K, W, S.park, id, 'stunt park'), P = W.stuntPlan.park; K.ok('stunt park: where it is planned', Math.abs(S.park.O.x - P.x) < 1e-9 && Math.abs(S.park.O.z - P.z) < 1e-9 && S.park.yaw === P.yaw);
    K.ok('canyon jump where there is one', !!S.evel === !!W.loc.stunts.evel); if (S.evel) { park(K, W, S.evel, 'evel', 'canyon jump'); K.ok('canyon jump: idle', S.K.phase === 'idle'); }
    for (const k of ['park', 'evel']) K.ok(`a car's start, ${k}`, W.landStart(k)?.id === (k === 'evel' && S.evel ? 'evel' : 'park')); const { K: G } = S, { E, P: p } = G.K(); E.pkReset(p); M.boosts?.forEach((b, i) => { if (b.say) K.ok(`stunt park: what boost ${i} says`, G.word(i) === b.say, `${G.word(i)}, not ${b.say}`); K.saw('boosts'); });
    const seen = new Set(); const L = S.park; for (let u = -N.PAD0; u <= N.PAD0; u += 4) for (let v = -N.PAD1; v <= N.PAD1; v += 4) for (const y of [0.3, 4]) { const w = S.where({ x: parkOf(L).W(V(u, y, v)) }); if (w) seen.add(w.feature); } for (const f of ['ramp', 'track', 'bus_jump', 'wall_ride', 'loop_entry']) K.ok(`stunt park: somewhere is its ${f}`, seen.has(f), [...seen].join());
  }
  if (A) { const M = park(K, W, A.park, `water.${W.loc.waterPark.theme || 'tropical'}`, 'water park'); K.ok('water park: on the water', W.groundAt(A.start.pos.x, A.start.pos.z).type === 'water'); K.ok('water park: its boards', A.board === `water-${A.park.signs}`); void M; }
}

const renderer = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => ({})) }), make = (place, tier) => new World(renderer, new Stage(), { location: place, quality: tier, time: 10, weather: 'clear' });
async function broken() {
  const out = [], { E } = noWorld(), FILE = 'assets/models/places.bin.gz', real = globalThis.fetch, bytes = new Uint8Array(await (await real(FILE)).arrayBuffer()), put = (b) => { const p = E.fileRoom(b.length) >>> 0; new Uint8Array(E.memory.buffer, p, b.length).set(b); const why = E.pmOpen(p, b.length) >>> 0; return why && textAt(E, why); };
  const ok = (name, bad, why) => out.push({ name, ok: !bad, why: String(bad || why || '') }), built = () => { try { const w = make('islands', 'low'); w.dispose(); return 'the place was built'; } catch (e) { return e.message; } };
  const T = new DataView(bytes.buffer), n = T.getUint16(14, true) / 12, at = [0]; for (let i = 0; i < n; i++) at.push(at[i] + T.getUint32(16 + i * 12, true)); /* (its pieces: kern/packed.h) */
  const other = bytes.slice(); other.fill(7, 0, 4); const head = bytes.slice(); head[(at[1] + at[2]) >> 1] ^= 255; const models = bytes.slice(); for (let i = 2; i < n; i++) models[(at[i] + at[i + 1]) >> 1] ^= 255;
  for (const [k, b] of Object.entries({ 'cut short': bytes.slice(0, bytes.length >> 1), 'another file': other, empty: new Uint8Array(8), 'its header broken': head })) { const why = put(b); ok(`${k}: not taken`, why ? '' : 'it was opened', why); } { const said = built(); ok('the one there was is still read', said === 'the place was built' ? '' : said); }
  { const why = put(models), said = built(); ok('its models broken: no place is built, and the file is named', !why && said.startsWith(FILE) ? '' : why || said, said); } { const why = put(bytes), said = built(); ok('the right one after them: it is built', !why && said === 'the place was built' ? '' : why || said); }
  // as the page fetches it: a release's file may be the one before's, so what isn't this game's is asked for again past the device's copy; one that never comes right is an error that names it
  let k = 0; const load = async (f) => { const asked = []; globalThis.fetch = (u, o) => { const s = String(u?.url ?? u); if (!s.includes(FILE)) return real(u, o); asked.push(s); return f(s); }; try { await (await import(`../../src/placeModels.js?again=${k++}`)).placesReady(); return ['', asked]; } catch (e) { return [e.message, asked]; } finally { globalThis.fetch = real; } };
  { const [e, asked] = await load(async (s) => new Response(s.includes('sky-dl=1') ? bytes : other)); ok('the release before\'s: asked for again from the network', !e && asked.length === 2 && asked[1].endsWith('?sky-dl=1') ? '' : e || asked.join(' ')); }
  for (const [what, f] of [['missing', async () => new Response('', { status: 404 })], ['never this game\'s', async () => new Response(other)]]) { const [e, asked] = await load(f); ok(`${what}: said by its name`, e.startsWith(`${FILE}: `) && asked.length === 3 ? '' : `${e || 'it loaded'}, asked ${asked.length} times`, e); } return out;
}

export async function runCase(c, { presets }) {
  const { log, warn } = console, fetch0 = globalThis.fetch; console.log = console.warn = () => {}; globalThis.fetch = (u, o) => (/^https?:/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : fetch0(u, o)); const K = new Check();
  try {
    await loadReal(LOCATIONS[c.place || 'islands'], c.tier || 'low'); await placesReady(); await picturesReady(); if (c.broken) return await broken();
    const W = make(c.place, c.tier); pad(K, W, presets); marina(K, W); helipads(K, W); parks(K, W); W.dispose();
  } finally { globalThis.fetch = fetch0; console.log = log; console.warn = warn; }
  const need = ['stand', 'solids', 'stunt park', 'stunt park: met', 'boosts', ...{ lauterbrunnen: ['harbour', 'boats', 'water park'], islands: ['harbour', 'water park: met'], canyon: ['river', 'canyon jump', 'canyon jump: met'], nyc: ['helipads', 'helipad: met', 'harbour', 'water park'] }[c.place]];
  return [{ name: `${c.id}: as it should stand (${K.n} checks)`, ok: !K.bad.length, why: K.bad.join(' | ') }, { name: `${c.id}: looked at all of it`, ok: need.every((k) => K.seen[k]), why: JSON.stringify(K.seen), seen: K.seen }];
}
