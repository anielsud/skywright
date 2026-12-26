// Node suite: the small sites as C++ builds them (kern/sitesBuild.h, src/sitesK.js), in every place at every quality tier: the launch complex (where it goes, what stands there,
// its slab and trench for a vehicle), New York's helipads, the stunt park's places and the marina: built, finite, the same where they are built again, their solids felt. Each
// World is looked at as it was built (the baked layout not yet in) and again with the layout's chunks meshing as they are asked about.
import { World, LOCATIONS } from '../../src/world.js';
import { loadReal } from '../../src/realworld.js';
import { Stage } from '../../src/place.js';
import { placesReady } from '../../src/placeModels.js';
import { picturesReady } from '../../src/pictures.js';
import { LaunchPad, STOCK_FIT } from '../../src/launchpad.js';
import { Helipads } from '../../src/helipad.js';
import { Marina } from '../../src/marina.js';
import { analyze } from '../../src/design.js';
import { lazyLayout } from './node/world.mjs';

export const nodeSuite = { files: ['kern/sitesBuild.h', 'kern/parks.h', 'kern/missions.h', 'kern/village.h', 'kern/game.cpp', 'src/sitesK.js', 'src/launchpad.js', 'src/helipad.js', 'src/marina.js', 'src/stuntPark.js', 'src/stuntKit.js', 'src/parksK.js', 'src/world.js', 'tools/test/sitesk.js'], headless: true };
const PLACES = ['lauterbrunnen', 'islands', 'canyon', 'nyc'], TIERS = ['low', 'medium', 'high', 'ultra'];
// (a World of each case's own, its data loaded at its quality, which lets go of what the place's shared World reads: so not in a worker that has that one, hence a name of their own)
export const cases = () => PLACES.flatMap((p) => TIERS.map((q) => ({ id: `${p} ${q}`, place: p, tier: q, world: `${p} sites`, cost: p === 'nyc' ? 20 : 6 })));

class Check {
  constructor() { this.bad = []; this.n = 0; this.seen = {}; }
  ok(what, good) { this.n++; if (!good && this.bad.length < 6) this.bad.push(what); }
  finite(what, ...v) { this.ok(`${what}: ${v}`, v.every(Number.isFinite)); }
  saw(k, n = 1) { this.seen[k] = (this.seen[k] || 0) + n; }
  coll(what, c) { this.ok(`${what}: collision`, c.n > 0 && c.raw.every(Number.isFinite)); this.saw('triangles', c.n); }
}

// ---- the launch complex, built on the World as it is: nothing of the ones after it in the way
function pad(K, W, presets, at) {
  const was = [W.pad, W.marina, W.waterParks]; W.pad = W.marina = W.waterParks = null;
  try {
    const B = at || new LaunchPad(W); K.finite('pad', B.x, B.z, B.yaw, B.lo, B.g0, B.top, B.floorY); K.ok('pad solids', B.solids.length > 0); K.saw('solids', B.solids.length);
    const tall = presets.filter((d) => analyze(d)?.vertical), stock = tall.find((d) => d.name === 'Rocket') || tall[0];
    for (const [d, fit] of [[stock, STOCK_FIT], [tall[0], null], [tall.at(-1), null]]) {
      W.pad = B; /* (as in a flight: the World's own pad as its stand is made) */ const b = B.setStand(JSON.parse(JSON.stringify(d)), fit); W.pad = null; if (!b) continue; K.finite(`${d.name}: stand at`, ...B.stand.position.toArray(), B.w, B.tower.top, B.tower.hw); K.saw('stand');
      // what is stood on: the slab, its trench, the ramp and the stand's deck
      { const spots = []; for (let i = -20; i <= 20; i += 1.7) for (let j = -30; j <= 24; j += 1.7) { const p = B.toWorld(i, j); for (const y of [B.top - 2, B.top + 30]) spots.push([p.x, p.z, y]); }
        W.pad = B; let n = 0; for (const [x, z, y] of spots) { const g = W.groundAt(x, z, y); if (!Number.isFinite(g.h) || !g.n.toArray().every(Number.isFinite)) n++; } W.pad = null; K.ok(`${d.name}: stood on, ${n} not finite`, !n); K.saw('stood', spots.length); }
      // what the Launch was told of it: the tower and the solids are felt
      for (let i = 0; i < 400; i++) { const s = i % 2 ? B.solids[i % B.solids.length] : null, T = B.tower, lx = s ? s.lx + ((i % 7) - 3) * 0.4 * s.r : T.lx + ((i % 7) - 3) * 0.29 * T.hw, lz = s ? s.lz + ((i % 5) - 2) * 0.4 * s.r : T.lz + ((i % 5) - 2) * 0.43 * T.hw, p = B.toWorld(lx, lz); p.y = B.top + (i % 11) * (T.top - B.top) / 9;
        const solid = (q) => Math.hypot(lx - q.lx, lz - q.lz) < q.r && p.y > q.y0 && p.y < q.y1, inside = B.solids.some(solid) || (Math.abs(lx - T.lx) < T.hw && Math.abs(lz - T.lz) < T.hw && p.y < T.top && p.y > B.top - 1);
        W.pad = B; const got = W.treeHit(p, false) === 2; W.pad = null; if (inside) { K.saw('felt'); K.ok(`${d.name}: solid at ${lx.toFixed(2)} ${lz.toFixed(2)} ${p.y.toFixed(2)} not felt`, got); } }
    }
    if (!at) { B.setStand(null); B.group.removeFromParent(); }
  } finally { [W.pad, W.marina, W.waterParks] = was; }
}

// the search pushed off the spot it found: by a road laid through it, then by what stands there
function moved(K, W) {
  const was = [W.pad, W.marina, W.waterParks, W.roadHash]; W.pad = W.marina = W.waterParks = null;
  try {
    const at = was[0], C = 40, i0 = Math.floor(at.x / C), j0 = Math.floor(at.z / C);
    W.roadHash = { C, i0, j0, nI: 1, nJ: 1, start: Int32Array.of(0, 1), d: Float64Array.of(at.x, at.z, 30) };
    const B = new LaunchPad(W); if (B.x !== at.x || B.z !== at.z) K.saw('road'); B.group.removeFromParent();
    // and with what stands about: a complex left standing on the spot (its masts and buildings are solid), which it must keep off
    W.roadHash = was[3]; at.setStand(null); W.pad = at; const C2 = new LaunchPad(W); if (C2.x !== at.x || C2.z !== at.z) K.saw('kept off'); C2.group.removeFromParent();
  } finally { [W.pad, W.marina, W.waterParks, W.roadHash] = was; }
}

function marina(K, W, at) {
  const cfg = W.loc.marina; if (!cfg) return;
  const was = W.early; W.early = [];
  try {
    const B = at || Marina.create(W, cfg); if (!B) return;
    K.finite('marina', B.x, B.z, B.wl, B.yaw); K.coll('marina', B.cm); if (!B.mooredMesh) B.buildBoats(); K.saw('boats', B.moored.length); K.finite('marina start', ...B.start.pos.toArray(), B.start.heading);
    if (!at) B.group.removeFromParent(); K.saw(B.river ? 'river' : 'harbour');
  } finally { W.early = was; }
}

function helipads(K, W) {
  if (!W.helipads) return;
  const B = new Helipads(W, W.towns.city.helipads); K.ok('pads', B.pads.length === W.towns.city.helipads.length); K.saw('helipads', B.pads.length);
  for (const p of B.pads) { K.finite(p.name, p.cx, p.cz, p.back, p.heading, p.roofY, p.y, ...p.sockAt.toArray()); K.coll(p.name, p.cm); }
  /* (what is drawn of them: structk) */
}

// where a vehicle is said to be in the stunt park
function stunts(K, W) {
  const S = W.stunts?.park; if (!S) return;
  const spots = [], L = S.loopInfo, J = S.jumpAim;
  for (const f of L.guide) spots.push(f.p.clone());
  if (J) for (let x = J.x1 - 15; x <= J.x0 + 15; x += 7) spots.push(L.guide[0].p.clone().set(x, 3, -30 + (x % 3) * 9));
  for (let x = -S.L.pad[0] - 30; x <= S.L.pad[0] + 30; x += 9) for (let z = -S.L.pad[1] - 30; z <= S.L.pad[1] + 30; z += 9) spots.push(L.guide[0].p.clone().set(x, 0.2, z), L.guide[0].p.clone().set(x, 2.4, z));
  for (const l of spots) { const a = S.where({ x: S.W(l) }); K.saw(a ? a.feature : 'outside'); }
}

export async function runCase(c, { presets }) {
  const loc = LOCATIONS[c.place], K = new Check(), renderer = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => ({})) });
  const { log, warn } = console, fetch0 = globalThis.fetch; console.log = console.warn = () => {}; globalThis.fetch = (u, o) => (/^https?:/.test(String(u?.url ?? u)) ? Promise.reject(new Error('offline (tests)')) : fetch0(u, o));
  let W = null;
  try {
    await loadReal(loc, c.tier); await placesReady(); await picturesReady();
    W = new World(renderer, new Stage(), { location: c.place, quality: c.tier, time: 10, weather: 'clear' });
    // as built: the World's own launch pad and marina, before anything more is put in it
    pad(K, W, presets, W.pad); marina(K, W, W.marina); helipads(K, W); stunts(K, W);
    for (const s of [...(W.stunts?.sites || []), ...(W.waterParks?.sites || [])]) { K.coll('site', s.cm); K.saw('sites'); }
    while (W.later?.length) W.later.shift()(); lazyLayout(W); // (and on the baked layout's ground)
    pad(K, W, presets); moved(K, W); marina(K, W);
  } finally { globalThis.fetch = fetch0; console.log = log; console.warn = warn; }
  const need = ['road', 'kept off', ...{ lauterbrunnen: ['stand', 'harbour', 'boats', 'loop', 'sites'], islands: ['stand', 'harbour', 'mesa_jump', 'bowl', 'sites'], canyon: ['stand', 'river', 'loop', 'sites'], nyc: ['stand', 'helipads', 'sites'] }[c.place].filter((k) => k !== 'harbour' || loc.marina).filter((k) => k !== 'boats' || loc.marina)];
  W.kern?.end();
  return [{ name: `${c.id}: built, finite, solid where it stands (${K.n} checks)`, ok: !K.bad.length, why: K.bad.join(' | ') }, { name: `${c.id}: looked at all of it`, ok: need.every((k) => K.seen[k]), why: JSON.stringify(K.seen), seen: K.seen }];
}
