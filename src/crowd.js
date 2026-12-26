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
// All of that is compiled (kern/people.h, crowd.h, through peopleK.js): here are the figures' files, the layout's chunks told of as
// they come and go, and the knocked-over ones' own figures.
//
// Drawing (gfx/layers/people.js, furniture.js): two figures, near (the crew's human body simplified to about 1400 triangles)
// and far (about 260), posed from baked motion capture (PEOPLE below). Every person is a straight stretch of pavement walked
// back and forth (or a spot stood or sat on) worked out in the vertex shader from the time: nothing per person a frame. Which
// people get which figure is chosen again by 50 m cells only when the camera has moved.
//
// How many people, how far off, where the city is busy and what they wear: kern/crowd.h, by the picture's quality (#584: a level's cost measured in gpu_bench as the owners world.crowd.group /
// world.crowd.furn). Program-neutral: every level draws with the same program.
import * as THREE from 'three';
import { Place } from './place.js';
import { furnitureModels } from './placeModels.js';
import { STEP } from './stepClock.js';
import { sub } from './frameBudget.js';
import { Crew } from './crew.js';
import { WorldK } from './worldK.js';
import { CrowdK, FallersK } from './peopleK.js';
import { clockOf } from './trafficK.js';

const TIER = { low: 0, medium: 1, high: 2, ultra: 3 };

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
// Their figures are made ahead (while the place loads) in marker colours; a knocked person is one of them in their own
// clothes, skin and hair (making one at the moment of the hit would stall the frame). It tumbles, lies a moment, gets up,
// and goes back into the crowd where it stood up, walking on: kern/afoot.h Fallers, six down at once at most (about half a
// millisecond a frame each on the tablet).
const MARK = { head: 'bare', glasses: false, suit: 0xff0000, suit2: 0x00ff00, boot: 0x0000ff, trim: 0x2a2c2e };

// (told before a World is built, which makes its people: kern/placeRest.h crowd; 0: no figures, or nothing to draw them on)
export const strideOf = () => (PEOPLE && typeof document !== 'undefined' ? PEOPLE.meta.stride : 0);
export class Crowd {
  constructor(world, busy = null, own = 0) { // (busy: a hot spot more, [x, z, radius m, people per m], the first: the tests'; own: the World's own people, made with it)
    this.w = world; this.busy = busy; this.own = own; this.level = TIER[world.qName] ?? 0;
    this.on = !!PEOPLE && world.loc?.id === 'nyc' && !!world.layout && !!world.real?.meta && typeof document !== 'undefined';
    this.down = null; // (those knocked over, FallersK; none where there's no crowd)
    this.stats = { chunks: 0, people: 0, furn: 0, near: 0, far: 0, furnDrawn: 0, genMax: 0, gatherMax: 0, gathers: 0 };
    if (!this.on) return;
    this.t = 0; // (the crowd's clock, s: where everyone is follows from it)
    this.group = new Place('crowd'); world.group.add(this.group); // (nothing in it: shown or not, for all of them: gfx/layers/people.js, furniture.js)
    this.figures = PEOPLE;
    const fm = this.level >= 2 ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }) : null; this.furnKinds = fm ? furnitureModels().map((geometry) => ({ geometry, material: fm })) : [];
    this.down = new FallersK(world.group, () => Crew.of('light', 'none', { stand: true, seed: 0, over: MARK }));
    this.chunks = new Map(); this.k = null; // (the layout's chunks that are in, by name)
    world.layout.onChunk((c, on) => { if (on) this.come(c); else this.go(c.k); });
    for (const c of world.layout.active?.values?.() || []) this.come(c);
    world.squares?.join((all) => this.k?.roads(all)); /* (the new roads' squares: their people are worked out from what lies in the module) */
  }
  come(c) { if (!this.chunks.has(c.k)) { this.chunks.set(c.k, c); this.k?.come(c); } }
  go(k) { const c = this.chunks.get(k); if (this.chunks.delete(k)) this.k?.go(c); }
  // its people, in the World's module as it is now (made again: all of them again, the same ones)
  K(W = WorldK.of(this.w)) {
    if (this.k?.of === W) return this.k; this.down.clear(null); this.k = new CrowdK(W, { level: this.level, meta: this.w.real.meta, stride: PEOPLE.meta.stride, busy: this.busy, own: this.own }, (k) => this.chunks.get(k));
    this.own = 0; for (const c of this.chunks.values()) this.k.come(c); if (this.w.squares) this.k.roads(); return this.k;
  }
  // (where it is busiest: x, z)
  get ts() { return this.on ? this.K().busiest : null; }
  told() { const S = this.stats; [S.chunks, S.people, S.furn, S.near, S.far, S.gathers, S.genMax, S.gatherMax, S.ms] = this.k.said; }
  update(cam) { if (!this.on) return; this.t = clockOf(this.w); this.K().step(cam.position, this.w.t, STEP.on); this.told(); sub('crowd', this.stats.ms); } // (a long frame's share: diag.js)
  // outside a frame (tests): one more chunk in reach worked out (false: none left); who is drawn from here
  work(cp, ms) { return this.K().work(cp, ms); }
  gather(cp) { this.K().gather(cp, this.w.t); this.told(); }
  // people knocked over: [{ o (who), w: { root, rig }, rd: { state } }]
  get fallers() { return this.down?.list || []; }
  // everyone knocked over back in the crowd at once, as they were (a restart: World.reset)
  standAllUp() { if (this.down) this.down.clear(this.k); }
  // the people within r of (x, z) as they are now: [{ plot, i (which one), x, y, z, yaw, sp, h, ph, wears }]
  around(x, z, r) { return this.on ? this.K().around(this.t, x, z, r) : []; }
  // outside a flight's frame, which does it itself (kern/afoot.h; tests, tools): someone knocked over, hit { v (the vehicle's
  // velocity, world), y (the hit's height), hop } by the vehicle ac; false if too many are down already
  knock(o, hit, ac) { return this.down.knock(this.k, o, hit, !!ac); }
  // and a frame of a vehicle (ac) hitting them, the walker running into them, and those down tumbling and getting up -> how many were hit
  people(dt, { ac = null, walker = null, env } = {}) { return this.on ? this.down.step(this.K(), this.t, dt, ac, walker, env) : 0; }
}
