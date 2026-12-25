// Street life (#564, #625): people on New York's pavements, crossings, plazas, park paths and bridge promenades, and the
// street furniture they use (benches, hydrants, litter bins). At Low, fewer people and no furniture.
//
// Where: the baked layout's own streets (layout/format.js runs: half width, pavement width, kind, bridge decks) and
// plazas, read from each active fine chunk (Layout.onChunk) as it arrives: a pavement's middle line on each side of a
// street, a footway's centre line (Central Park's paths, the Mall, the Brooklyn Bridge promenade), each kept only where
// the layout says it's paved for walking (Layout.kindAt) and clear of the junctions (no one walks in the road).
// How many: people per metre of pavement from a few hand-placed hot spots (Times Square, Midtown, the Financial
// District...) over a residential base, times the level's density.
//
// Working them out, finding who is near something and choosing who is drawn is compiled (kern/people.h, through peopleK.js):
// here is what a place has of them, their figures and the knocked-over ones' own.
//
// Drawing (gfx/layers/people.js, furniture.js): two figures, near (the crew's human body simplified to about 1400 triangles)
// and far (about 260), posed from baked motion capture (PEOPLE below). Every person is a straight stretch of pavement walked
// back and forth (or a spot stood or sat on) worked out in the vertex shader from the time: nothing per person a frame. Which
// people get which figure is chosen again by 50 m cells only when the camera has moved.
//
// Level knob (#584: its cost measured per level in gpu_bench as the owners world.crowd.group / world.crowd.furn):
// LEVELS[0..3]; the tier picks one (TIER). Program-neutral: every level draws with the same program.
import * as THREE from 'three';
import { Place } from './place.js';
import { furnitureModels } from './placeModels.js';
import { KIND } from './layout/format.js';
import { toLocal } from './realworld.js';
import { STEP } from './stepClock.js';
import { sub } from './frameBudget.js';
import { Crew } from './crew.js';
import { Walker } from './walker.js';
import { Ragdoll } from './ragdoll.js';
import { WorldK } from './worldK.js';
import { CrowdK } from './peopleK.js';
import { clockOf } from './trafficK.js';

// reach: m (3D) people are drawn to; near: m (to a 50 m cell) the detailed figure is drawn to; dens: x the people per
// metre; walk: people walk (else they stand about); cross: people wait at the crossings; sit: people on the benches;
// furn: street furniture (0 none, 1 hydrants + bins + park benches, 2 + benches on wide pavements); furnR: m it's drawn to
export const LEVELS = [
  { reach: 120, near: 32, dens: 0.22, walk: true, cross: false, sit: false, furn: 0, furnR: 0 }, // (Low: fewer, closer; owner's call 2026-12-08: Niam plays Low)
  { reach: 160, near: 45, dens: 0.35, walk: true, cross: false, sit: false, furn: 0, furnR: 0 }, // (walking costs nothing more: the pose comes from the same texture)
  { reach: 320, near: 60, dens: 0.65, walk: true, cross: true, sit: false, furn: 1, furnR: 220 },
  { reach: 460, near: 85, dens: 1, walk: true, cross: true, sit: true, furn: 2, furnR: 320 },
];
export const TIER = { low: 0, medium: 1, high: 2, ultra: 3 };
const GEN_MS = 1.5; // (ms a frame for working out an arrived chunk's people)

// hot spots: [lat, lon, radius m, people per m of pavement at the middle] over 0.03; the ped ones count on footways only
const HOT = [
  [40.7580, -73.9855, 320, 0.26], // Times Square
  [40.7540, -73.9800, 1300, 0.07], // Midtown
  [40.7497, -73.9877, 350, 0.1], // Herald Square / 34th St
  [40.7587, -73.9787, 300, 0.08], // Rockefeller Center
  [40.7527, -73.9772, 250, 0.08], // Grand Central
  [40.7075, -74.0110, 750, 0.06], // the Financial District
  [40.7359, -73.9906, 400, 0.06], // Union Square
  [40.7233, -74.0020, 600, 0.045], // SoHo
  [40.7290, -73.9970, 450, 0.04], // Greenwich Village / Washington Square
  [40.7150, -73.9970, 400, 0.05], // Chinatown
  [40.7800, -73.9760, 1300, 0.02], // the Upper West Side (Columbus Avenue)
];
const PED_HOT = [
  [40.7718, -73.9722, 300, 0.3], // the Mall, Central Park
  [40.7740, -73.9708, 150, 0.12], // Bethesda Terrace
  [40.7061, -73.9969, 750, 0.14], // the Brooklyn Bridge's promenade
  [40.7308, -73.9973, 160, 0.1], // Washington Square Park
  [40.7480, -74.0048, 1400, 0.06], // the High Line
];

// sRGB colours (packed 0xRRGGBB): what people wear. No tans or browns: on the plain figures they read as bare skin (kern/people.h dress keeps trousers apart from the shirt)
const SHIRTS = [0x1d2a44, 0x111214, 0xe9e7e2, 0x7d8188, 0xa3262a, 0x2f5c9a, 0x7f9a86, 0x3c5a3a, 0x5a2f4f, 0xd9b23a, 0x3f7f86, 0x9fb4c9, 0x2a2c30, 0xdfe3ea, 0x8a2f52, 0x41657e];
const PANTS = [0x23314d, 0x1a1b1e, 0x3b3e45, 0x6b665a, 0x2e3a5a, 0x3a3f36, 0x5d6268, 0x13151a, 0x3a5070];
const SKIN = [0xf1c8a8, 0xe0ac86, 0xc68a62, 0xa36a45, 0x7d4c2e, 0x5a3520];
const HAIR = [0x16110e, 0x2c1d14, 0x4a3020, 0x8c6a3e, 0xb89a68, 0x9a9a9a, 0x1b1b1b];

// ---------- the figures: the crew's own human body, simplified, its poses baked (tools/people/crowd.mjs) ----------
// assets/people/crowd.json + .bin: per level of detail (near, far) the body's vertices' clothing (0 skin, 1 shirt, 2 trousers,
// 3 shoes, 4 hair), its triangles, and per pose (the motion-capture walk's frames, standing, sitting) each vertex's position and
// normal (half floats; model frame: 1 tall, feet on y = 0, facing +z): kern/throng.h, whose shader reads a pose by the vertex's number.
const PEOPLE = await (async () => {
  try {
    const base = new URL('../assets/people/', import.meta.url), [meta, file] = await Promise.all([fetch(new URL('crowd.json', base)).then((r) => r.json()), fetch(new URL('crowd.bin', base)).then((r) => r.arrayBuffer())]); return { meta, file };
  } catch (e) { console.warn('people unavailable: no crowd', e); return null; }
})();

// ---------- knocked over (#625): a person hit swaps out of the instanced crowd into a figure of their own ----------
// One figure is made ahead (while the place loads) in marker colours; a knocked person is the same one in their own
// clothes, skin and hair (making one at the moment of the hit would stall the frame). It tumbles
// (ragdoll.js), lies a moment, gets up, and goes back into the crowd where it stood up, walking on.
const MARK = { head: 'bare', glasses: false, suit: 0xff0000, suit2: 0x00ff00, boot: 0x0000ff, trim: 0x2a2c2e };
const MAX_FALLERS = 6; // (down at once, at most: about half a millisecond a frame each on the tablet)
let marked = null; // (held for the session: whoever goes down is made of the same figure, kern/folk/folk.h Look)
function warmFallers() { marked ||= Crew.of('light', 'none', { stand: true, seed: 0, over: MARK }); }

export class Crowd {
  constructor(world, busy = null) { // (busy: a hot spot more, [x, z, radius m, people per m], the first: the tests')
    this.w = world; const lv = TIER[world.qName] ?? 0;
    this.level = lv; this.L = LEVELS[lv];
    this.on = !!this.L && !!PEOPLE && world.loc?.id === 'nyc' && !!world.layout && !!world.real?.meta && typeof document !== 'undefined';
    this.fallers = []; // (people knocked over: their own figures, ragdolls; empty where there's no crowd)
    this.stats = { chunks: 0, people: 0, furn: 0, near: 0, far: 0, furnDrawn: 0, genMax: 0, gatherMax: 0, gathers: 0 };
    if (!this.on) return;
    const meta = world.real.meta, ll = (a) => { const [x, z] = toLocal(meta, a[0], a[1]); return [x, z, a[2], a[3]]; };
    this.hot = [...(busy ? [busy] : []), ...HOT.map(ll)]; this.pedHot = PED_HOT.map(ll); this.ts = this.hot[0];
    this.t = 0; // (the crowd's clock, s: where everyone is follows from it)
    this.group = new Place('crowd'); world.group.add(this.group); // (nothing in it: shown or not, for all of them: gfx/layers/people.js, furniture.js)
    this.figures = PEOPLE; this.frames = { ...PEOPLE.meta.frames, stride: PEOPLE.meta.stride }; // (near and far)
    const fm = this.L.furn ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }) : null; this.furnKinds = fm ? furnitureModels().map((geometry) => ({ geometry, material: fm })) : [];
    if (typeof document !== 'undefined') warmFallers(); // (the knocked-over people's figure, built while the place loads)
    this.slots = new Map(); this.k = null; this.at = null; this.lastT = -1; // (slots: a layout chunk's key -> { c, its number in there })
    world.layout.onChunk((c, on) => { if (on) this.come(c); else this.go(c.k); });
    for (const c of world.layout.active?.values?.() || []) this.come(c);
    world.squares?.join((all) => this.k?.roads(all)); /* (the new roads' squares: their people are worked out from what lies in the module) */
  }
  come(c) { if (!this.slots.has(c.k)) this.slots.set(c.k, { c, n: this.k ? this.k.add(c.L) : -1 }); }
  go(k) { const s = this.slots.get(k); this.slots.delete(k); if (s && s.n >= 0) this.k?.drop(s.n); }
  // its people, in the World's module as it is now (made again: all of them again, the same ones)
  K(W = WorldK.of(this.w)) {
    if (this.k?.of === W) return this.k; this.fallers.forEach((f) => f.w.dispose()); this.fallers.length = 0; const L = this.L, kinds = (...k) => k.reduce((b, n) => b | (1 << KIND[n]), 0);
    this.k = new CrowdK(W, { looks: [L.reach, L.near, L.dens, +L.walk, +L.cross, +L.sit, L.furn, L.furnR, this.frames.stride], hot: this.hot, ped: this.pedHot, cloth: [SHIRTS, PANTS, SKIN, HAIR], walkable: kinds('pave', 'pavers'), footway: kinds('pave', 'pavers', 'verge', 'gravel', 'alley', 'kerb', 'tarmac') });
    for (const s of this.slots.values()) s.n = this.k.add(s.c.L); this.at = null; if (this.w.squares) this.k.roads(); return this.k;
  }
  // the next chunk in reach begun, if none is being worked out; ms: how long to go on with it
  work(cp, ms) {
    const K = this.K(), t0 = performance.now(); if (!K.busy) { const n = K.wanted(cp); if (n === -1) return false; let c; if (n >= 0) for (const s of this.slots.values()) if (s.n === n) c = s.c; if (c) K.feed(n, c.L, (c.ix * 73856093) ^ (c.iz * 19349663) ^ 0x5eed); }
    while (!K.work()) if (performance.now() - t0 > ms) return true; this.stats.chunks++; return true;
  }
  update(cam) {
    if (!this.on) return;
    const t0 = performance.now(), cp = cam.position, K = this.K(); this.t = clockOf(this.w);
    if (this.work(cp, STEP.on ? Infinity : GEN_MS)) this.stats.genMax = Math.max(this.stats.genMax, performance.now() - t0);
    if (K.dirty || ((!this.at || this.at.distanceTo(cp) > 8) && (STEP.on || this.w.t - this.lastT > 0.2))) this.gather(cp);
    this.stats.ms = performance.now() - t0; sub('crowd', this.stats.ms); // (a long frame's share: diag.js)
  }
  // who is drawn from here, and as which figure (their rows: K.runs)
  gather(cp) { const t0 = performance.now(), K = this.K(), S = this.stats; K.gather(cp); (this.at ||= new THREE.Vector3()).copy(cp); this.lastT = this.w.t; S.gathers++; S.near = K.near; S.far = K.far; S.people = K.people; S.furn = K.things; S.gatherMax = Math.max(S.gatherMax, performance.now() - t0); }
  // everyone knocked over back in the crowd at once, as they were (a restart: World.reset)
  standAllUp() { for (const fl of this.fallers) { this.k.show(fl.o); fl.w.dispose(); fl.rd.dispose(); } this.fallers.length = 0; }
  // the people within r of (x, z) as they are now: [{ plot, i (which one), x, y, z, yaw, sp, h, ph, wears }]
  around(x, z, r) { return this.on ? this.K().around(this.t, x, z, r) : []; }
  // knock someone over: hit { v (the vehicle's velocity, world), y (the hit's height), hop }, ac: the vehicle; their own
  // figure takes over (false if too many are down already)
  knock(o, hit, ac, env) {
    if (this.fallers.length >= MAX_FALLERS) return false;
    const w = new Walker({ outfit: 'light', colors: MARK, seed: 0, tall: o.h }); w.rig.wears(...o.wears);
    w.root.position.set(o.x, o.y, o.z); w.root.rotation.set(0, o.yaw + Math.PI, 0); w.rig.walk({ phase: o.ph, speed: o.sp });
    this.w.group.addMoving(w.root); this.k.hide(o); // (out of the crowd while down)
    this.fallers.push({ o, w, rd: new Ragdoll(w.rig, hit, { ac, env, world: this.w }) }); return true;
  }
  // a frame of the people's reactions (main.js): a vehicle (ac) hitting them, the walker running into them, and the
  // knocked-over ones tumbling and getting up. Returns how many were hit this frame.
  people(dt, { ac = null, walker = null, env } = {}) {
    if (!this.on) return 0;
    let hits = 0; const K = this.K();
    if (ac && !ac.dead && ac.v.length() > 2) for (const o of K.hits(this.t, ac)) if (this.knock(o, { v: ac.v.clone().clampLength(0, 20), /* (a plane's 100 m/s would throw someone out of sight) */ y: o.y + Math.min(1.2, 0.5 + Math.max(0, ac.x.y - o.y) * 0.5), hop: 1.5 + Math.min(3, ac.v.length() * 0.15) }, ac, env)) hits++;
    if (walker && walker.speed > 3.6) for (const o of K.hits(this.t, null, walker)) if (this.knock(o, { v: walker.v.clone().multiplyScalar(0.8), y: o.y + 1.1, hop: 1.2 }, null, env)) hits++; // (running into someone knocks them down; walking, you bump them aside: kern/people.h collide)
    for (let k = this.fallers.length - 1; k >= 0; k--) {
      const fl = this.fallers[k], r = fl.w.root; if (fl.rd.update(dt)) continue;
      K.show(fl.o, [r.position.x, r.position.y, r.position.z, r.rotation.y, this.t]); fl.rd.dispose(); fl.w.dispose(); this.fallers.splice(k, 1); // (up again: back into the crowd where they stood up, walking on the way they face)
    }
    return hits;
  }
}
