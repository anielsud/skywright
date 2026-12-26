// The small sites as C++ builds them (kern/sitesBuild.h, src/sitesK.js) against the JavaScript they were (tools/test/ref/sites/): vertex by vertex, triangle by
// triangle and solid by solid, in every place at every quality tier. The launch complex (where it goes, what stands there, its slab and trench for a vehicle), New
// York's helipads, the stunt park's pad and what is said of a place in it, the marina (its shell, what drives onto it, where its boats lie) and every park's
// collision triangles. Each World is looked at as it was built (the baked layout not yet in) and again with the layout's chunks meshing as they are asked about.
import * as THREE from 'three';
import { World, LOCATIONS } from '../../src/world.js';
import { loadReal } from '../../src/realworld.js';
import { Stage } from '../../src/place.js';
import { placesReady, parkIds, parkModel } from '../../src/placeModels.js';
import { picturesReady } from '../../src/pictures.js';
import { LaunchPad, STOCK_FIT } from '../../src/launchpad.js';
import { Helipads } from '../../src/helipad.js';
import { Marina } from '../../src/marina.js';
import { placedMesh } from '../../src/sitesK.js';
import { analyze } from '../../src/design.js';
import { LaunchPad as LaunchPadRef } from './ref/sites/launchpad.js';
import { Helipads as HelipadsRef } from './ref/sites/helipad.js';
import { Marina as MarinaRef } from './ref/sites/marina.js';
import { StuntPark as StuntRef } from './ref/sites/stuntPark.js';
import { placed } from './ref/sites/placed.js';
import { lazyLayout } from './node/world.mjs';
import { shellOf, lotOf } from './ref/sites/was.js';

export const nodeSuite = { files: ['kern/sitesBuild.h', 'kern/parks.h', 'kern/missions.h', 'kern/village.h', 'kern/game.cpp', 'src/sitesK.js', 'src/launchpad.js', 'src/helipad.js', 'src/marina.js', 'src/stuntPark.js', 'src/stuntKit.js', 'src/parksK.js', 'src/world.js', ...['launchpad', 'helipad', 'marina', 'stuntPark', 'placed'].map((f) => `tools/test/ref/sites/${f}.js`), 'tools/test/ref/sites/was.js', 'tools/test/sitesk.js'], headless: true };
const PLACES = ['lauterbrunnen', 'islands', 'canyon', 'nyc'], TIERS = ['low', 'medium', 'high', 'ultra'];
// (a World of each case's own, its data loaded at its quality, which lets go of what the place's shared World reads: so not in a worker that has that one, hence a name of their own)
export const cases = () => PLACES.flatMap((p) => TIERS.map((q) => ({ id: `${p} ${q}`, place: p, tier: q, world: `${p} sites`, cost: p === 'nyc' ? 30 : 8 })));

class Check {
  constructor() { this.bad = []; this.n = 0; this.seen = {}; }
  same(what, a, b) { this.n++; if (a !== b && !(a !== a && b !== b) && this.bad.length < 6) this.bad.push(`${what}: ${a}, now ${b}`); }
  deep(what, a, b) { this.same(what, JSON.stringify(a), JSON.stringify(b)); }
  arr(what, a, b) { this.n++; if (a.length !== b.length) return void this.bad.push(`${what}: ${a.length} numbers, now ${b.length}`); for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) { this.bad.push(`${what}[${i}]: ${a[i]}, now ${b[i]}`); return; } }
  saw(k, n = 1) { this.seen[k] = (this.seen[k] || 0) + n; }
  geo(what, a, b) {
    this.same(`${what}: attributes`, Object.keys(a.attributes).sort().join(), Object.keys(b.attributes).sort().join());
    for (const k in a.attributes) { const A = a.attributes[k], B = b.attributes[k]; if (!B) continue; this.same(`${what} ${k}: kind`, `${A.array.constructor.name} ${A.itemSize} ${A.normalized}`, `${B.array.constructor.name} ${B.itemSize} ${B.normalized}`); this.arr(`${what} ${k}`, A.array, B.array); this.saw('numbers', A.array.length); }
    this.same(`${what}: indexed`, !!a.index, !!b.index); if (a.index && b.index) { this.same(`${what}: index kind`, a.index.array.constructor.name, b.index.array.constructor.name); this.arr(`${what} index`, a.index.array, b.index.array); }
    this.same(`${what}: cut`, !!a.attributes.dmg?.cut, !!b.attributes.dmg?.cut); this.saw('meshes');
  }
  // two Places' things, in order
  group(what, a, b) { this.same(`${what}: things`, a.children.length, b.children.length); a.children.forEach((m, i) => { const n = b.children[i]; if (!n) return; if (m.geometry) { this.same(`${what} ${i}: name, shadows`, `${m.type} ${m.name} ${!!m.castShadow} ${!!m.receiveShadow}`, `${n.type} ${n.name} ${!!n.castShadow} ${!!n.receiveShadow}`); this.geo(`${what} ${i} ${m.name}`, m.geometry, n.geometry); } else if (m.children?.length) this.saw('groups'); }); }
  // a site's walls and lamps, as C++ keeps them, against the first things of the group they were
  site(what, a, site) { const [m, l] = a.children, q = shellOf(site), L = l?.isPoints ? l : null; this.geo(`${what}, its walls`, m.geometry, q.geometry); this.same(`${what}: lamps`, !!L, !!q.lamps); if (L && q.lamps) this.geo(`${what}, its lamps`, L.geometry, q.lamps); }
  coll(what, a, b) { this.same(`${what}: triangles`, a.n, b.n); this.arr(`${what}: collision`, a.raw, b.raw); this.saw('triangles', a.n); }
}

// ---- the launch complex, built again by each on the World as it is: nothing of the ones after it in the way
function pad(K, W, presets, at) {
  const was = [W.pad, W.marina, W.waterParks]; W.pad = W.marina = W.waterParks = null;
  try {
    const A = new LaunchPadRef(W), B = at || new LaunchPad(W);
    for (const k of ['x', 'z', 'yaw', 'lo', 'g0', 'top', 'floorY']) K.same(`pad ${k}`, A[k], B[k]);
    K.deep('pad solids', A.solids, B.solids); K.saw('solids', A.solids.length); K.site('pad', A.group, B.site);
    const tall = presets.filter((d) => analyze(d)?.vertical), stock = tall.find((d) => d.name === 'Rocket') || tall[0];
    for (const [d, fit] of [[stock, STOCK_FIT], [tall[0], null], [tall.at(-1), null]]) {
      const a = A.setStand(JSON.parse(JSON.stringify(d)), fit); W.pad = B; /* (as in a flight: the World's own pad as its stand is made) */ const b = B.setStand(JSON.parse(JSON.stringify(d)), fit); W.pad = null; K.same(`${d.name}: a stand`, !!a, !!b); if (!a || !b) continue;
      K.same(`${d.name}: trench`, A.w, B.w); K.deep(`${d.name}: tower`, A.tower, B.tower); K.arr(`${d.name}: stand at`, A.stand.position.toArray(), B.stand.position.toArray()); K.geo(`${d.name}: slab`, A.slab.geometry, shellOf(B.slab).geometry); K.saw('stand');
      // what is stood on: the slab, its trench, the ramp and the stand's deck
      { const spots = []; for (let i = -20; i <= 20; i += 1.7) for (let j = -30; j <= 24; j += 1.7) { const p = B.toWorld(i, j); for (const y of [A.top - 2, A.top + 30]) spots.push([p.x, p.z, y]); }
        const stood = (q) => { W.pad = q; return spots.map(([x, z, y]) => { const g = W.groundAt(x, z, y); return `${g.h} ${g.type} ${g.n.toArray()}`; }); }, p1 = stood(B), p0 = stood(A); W.pad = null; p0.forEach((v, i) => K.same(`${d.name}: stood on at ${spots[i]}`, v, p1[i])); K.saw('stood', p0.length); }
      // what the Launch was told of it: the tower and the solids are felt
      for (let i = 0; i < 400; i++) { const s = i % 2 ? A.solids[i % A.solids.length] : null, T = A.tower, lx = s ? s.lx + ((i % 7) - 3) * 0.4 * s.r : T.lx + ((i % 7) - 3) * 0.29 * T.hw, lz = s ? s.lz + ((i % 5) - 2) * 0.4 * s.r : T.lz + ((i % 5) - 2) * 0.43 * T.hw, p = B.toWorld(lx, lz); p.y = A.top + (i % 11) * (T.top - A.top) / 9;
        const solid = (q) => Math.hypot(lx - q.lx, lz - q.lz) < q.r && p.y > q.y0 && p.y < q.y1, inside = A.solids.some(solid) || (Math.abs(lx - T.lx) < T.hw && Math.abs(lz - T.lz) < T.hw && p.y < T.top && p.y > A.top - 1);
        W.pad = B; const got = W.treeHit(p, false) === 2; W.pad = null; if (inside) { K.saw('felt'); K.same(`${d.name}: solid at ${lx.toFixed(2)} ${lz.toFixed(2)} ${p.y.toFixed(2)}`, true, got); } }
    }
    if (!at) B.setStand(null); A.group.removeFromParent(); if (!at) B.group.removeFromParent();
  } finally { [W.pad, W.marina, W.waterParks] = was; }
}

// the search pushed off the spot it found: by a road laid through it, then by what stands there
function moved(K, W) {
  const was = [W.pad, W.marina, W.waterParks, W.roadHash]; W.pad = W.marina = W.waterParks = null;
  try {
    const at = was[0], C = 40, i0 = Math.floor(at.x / C), j0 = Math.floor(at.z / C);
    W.roadHash = { C, i0, j0, nI: 1, nJ: 1, start: Int32Array.of(0, 1), d: Float64Array.of(at.x, at.z, 30) };
    const A = new LaunchPadRef(W), B = new LaunchPad(W); K.same('pad kept off a road: x', A.x, B.x); K.same('pad kept off a road: z', A.z, B.z); K.site('pad off a road', A.group, B.site); if (A.x !== at.x || A.z !== at.z) K.saw('road'); A.group.removeFromParent(); B.group.removeFromParent();
    // and with what stands about: a complex left standing on the spot (its masts and buildings are solid), which both must keep off
    W.roadHash = was[3]; at.setStand(null); W.pad = at; const C2 = new LaunchPad(W); W.pad = at; const D = new LaunchPadRef(W); K.same('pad kept off what stands there: x', D.x, C2.x); K.same('pad kept off what stands there: z', D.z, C2.z); if (C2.x !== at.x || C2.z !== at.z) K.saw('kept off'); C2.group.removeFromParent(); D.group.removeFromParent();
  } finally { [W.pad, W.marina, W.waterParks, W.roadHash] = was; }
}

function marina(K, W, at) {
  const cfg = W.loc.marina; if (!cfg) return;
  const was = W.early, site = W.marinaSite ?? at?.site; W.early = [];
  try {
    const A = MarinaRef.create(W, cfg), B = at || Marina.create(W, cfg); K.same('a marina', !!A, !!B); if (!A || !B) return;
    for (const k of ['x', 'z', 'wl', 'yaw']) K.same(`marina ${k}`, A[k], B[k]);
    K.deep('marina solids', A.solids, B.solids); K.saw('solids', A.solids.length); K.coll('marina', A.cm, B.cm); K.site('marina', A.group, B.built);
    A.buildBoats(); if (!B.mooredMesh) B.buildBoats(); K.deep('marina moorings', A.moorings, B.moorings); K.deep('marina moored', A.moored, B.moored); K.saw('boats', A.moored.length);
    K.group('moored', A.mooredMesh || A.group, B.mooredMesh || B.group); K.deep('marina start', [A.start.pos.toArray(), A.start.heading], [B.start.pos.toArray(), B.start.heading]); K.deep('what is solid', A.solidsAt(), B.solidsAt());
    A.group.removeFromParent(); if (!at) B.group.removeFromParent(); K.saw(A.river ? 'river' : 'harbour');
  } finally { W.early = was; }
}

function helipads(K, W) {
  const H = W.helipads; if (!H) return;
  const A = new HelipadsRef(Object.assign(Object.create(W), { lightsMat: new THREE.PointsMaterial() }), W.towns.city.helipads), B = new Helipads(W, W.towns.city.helipads); K.same('pads', A.pads.length, B.pads.length); K.saw('helipads', A.pads.length);
  A.pads.forEach((p, i) => { const q = B.pads[i]; for (const k of ['name', 'cx', 'cz', 'back', 'heading', 'roofY', 'y', 'off', 'D']) K.same(`${p.name} ${k}`, p[k], q[k]); K.deep(`${p.name} solids`, p.solidsAt(), q.solidsAt()); K.arr(`${p.name} sock`, p.sockAt.toArray(), q.sockAt.toArray()); K.coll(p.name, p.cm, q.cm); });
  K.same('collision triangles', A.stats.collTris, B.stats.collTris); A.group.removeFromParent(); A.dispose(); /* (what is drawn of them: structk) */
}

// the stunt park's pad, and where a vehicle is said to be in it
function stunts(K, W) {
  const S = W.stunts?.park; if (!S) return;
  const T = W.stunts.plan.theme; K.geo('stunt pad', StuntRef.prototype.pad.call(S, T), lotOf(S.ground)); K.saw('stunt pad');
  const spots = [], L = S.loopInfo, J = S.jumpAim;
  for (const f of L.guide) spots.push(f.p.clone(), f.p.clone().add(new THREE.Vector3(0.7, 0.4, -1.1)));
  if (J) for (let x = J.x1 - 15; x <= J.x0 + 15; x += 7) spots.push(new THREE.Vector3(x, 3, -30 + (x % 3) * 9));
  for (let x = -S.L.pad[0] - 30; x <= S.L.pad[0] + 30; x += 9) for (let z = -S.L.pad[1] - 30; z <= S.L.pad[1] + 30; z += 9) spots.push(new THREE.Vector3(x, 0.2, z), new THREE.Vector3(x, 2.4, z));
  for (const l of spots) { const ac = { x: S.W(l) }, a = StuntRef.prototype.where.call(S, ac), b = S.where(ac); K.deep(`where at ${l.toArray().map((v) => v.toFixed(1))}`, a, b); K.saw(a ? a.feature : 'outside'); }
}

// every stored park's triangles stood somewhere, and what the World's own sites stand on
function parks(K, W) {
  let i = 0;
  for (const id of parkIds()) { const M = parkModel(id), yaw = 0.3 + i++ * 1.7, O = { x: 1234.5 - i * 977, y: 3.25 + i, z: -88.75 + i * 431 }; K.coll(id, placed(M.coll(), O, Math.cos(yaw), Math.sin(yaw)), placedMesh(M.coll(), O, Math.cos(yaw), Math.sin(yaw))); }
  for (const s of [...(W.stunts?.sites || []), ...(W.waterParks?.sites || [])]) { K.coll('site', placed(s.model.coll(), s.O, s.cs, s.sn), s.cm); K.saw('sites'); }
}

export async function runCase(c, { presets }) {
  const loc = LOCATIONS[c.place], K = new Check(), renderer = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => ({})) });
  const { log, warn } = console, fetch0 = globalThis.fetch; console.log = console.warn = () => {}; globalThis.fetch = (u, o) => (/^https?:/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : fetch0(u, o));
  let W = null;
  try {
    await loadReal(loc, c.tier); await placesReady(); await picturesReady();
    W = new World(renderer, new Stage(), { location: c.place, quality: c.tier, time: 10, weather: 'clear' });
    // as built: the World's own launch pad and marina against the JavaScript's, before anything more is put in it
    pad(K, W, presets, W.pad); marina(K, W, W.marina); helipads(K, W); stunts(K, W); parks(K, W);
    while (W.later?.length) W.later.shift()(); lazyLayout(W); // (and on the baked layout's ground)
    pad(K, W, presets); moved(K, W); marina(K, W); helipads(K, W);
  } finally { globalThis.fetch = fetch0; console.log = log; console.warn = warn; }
  const need = ['road', 'kept off', ...{ lauterbrunnen: ['stand', 'harbour', 'boats', 'stunt pad', 'loop', 'sites'], islands: ['stand', 'harbour', 'stunt pad', 'mesa_jump', 'bowl', 'sites'], canyon: ['stand', 'river', 'stunt pad', 'loop', 'sites'], nyc: ['stand', 'helipads', 'stunt pad', 'sites'] }[c.place].filter((k) => k !== 'harbour' || loc.marina).filter((k) => k !== 'boats' || loc.marina)];
  W.kern?.end();
  return [{ name: `${c.id}: as the JavaScript built it (${K.n} comparisons)`, ok: !K.bad.length, why: K.bad.join(' | ') }, { name: `${c.id}: looked at all of it`, ok: need.every((k) => K.seen[k]), why: JSON.stringify(K.seen), seen: K.seen }];
}
