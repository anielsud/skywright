// Road traffic, parked cars and airport ground vehicles (models: src/trafficModels.js, built by tools/traffic/build.mjs
// from CC BY models).
//
// Which there are and where they start (kern/cars.h), what moves them, and what they do to you and you to them (kern/traffic.h), is compiled, through trafficK.js: here is what
// a place hands over for it, and their models. Each is drawn as its type's level of detail for its distance (lod0 near, with its
// wheels apart, that spin; lod1 and lod2 farther, wheels merged in; on the new roads lod3 last), many of a shape at once: the module writes where they
// stand straight into what the renderer takes (kern/things.h). The models load in the background: until they
// arrive the cars already drive (and sound), just unseen.
import * as THREE from 'three';
import { Place } from './place.js';
import { FIRE } from './airportPlan.js';
import { Signals } from './signals.js';
import { trafficModels, trafficModelsNow } from './trafficModels.js';
import { StreetK } from './trafficK.js';
import { WorldK } from './worldK.js';
import { putIn } from './kernMod.js';
import { DRIVEN } from './squares.js';
import { lent } from './flightK.js';

const BASE = { low: 0, medium: 1, high: 2 }, TIER = { low: 0, medium: 1, high: 2, ultra: 3 };

export class Vehicles {
  constructor(scene, world, flocks = 0) { /* (flocks: how many of birds there's to be room for, 20 each: traffic.js) */
    this.world = world; this.group = new Place('vehicles'); scene.add(this.group);
    const city = world.loc.id === 'nyc', S = world.squares, { E } = WorldK.of(world), base = BASE[world.qBase] ?? 1, tier = TIER[world.qName] ?? base;
    this.signals = new Signals();
    const T = world.towns?.parkSpots || [], spots = Float64Array.from(T.flatMap((s) => [s.x, s.z, s.yaw])), towns = Float64Array.from(world.net.towns.flatMap((t) => [t.c.x, t.c.z, t.dir.x, t.dir.z, t.size]));
    E.areset(); const d = [Float64Array.of(world.loc.seed + 77, FIRE.x, FIRE.z), Int32Array.of(base, tier, city ? 1 : 0, flocks * 20, flocks, S.index.bed ? 1 : 0, T.length, world.net.towns.length), spots, towns].map((A) => putIn(E, A));
    const street = E.trPlace_(...d, DRIVEN[world.qName] || DRIVEN.medium); d.forEach((p) => E.hfree(p));
    this.K = new StreetK(world, street, { flocks }); const { ends } = WorldK.of(world); ends.add(this.gone = () => { this.offActive?.(); this.offActive = null; /* (nor told of ground that comes: there is nothing of them left to put on it) */ this.K.end(); this.signals.dispose(); ends.delete(this.gone); }); // (a World that goes first lets go of them: afterwards nothing can be asked of its place in the module)
    // a square's surface arrived: the parked cars on it, onto it
    this.offActive = world.onGround?.((b) => this.K.laid(b));
    this.after(null, false);
    // (ready: the cars' models are in, or failed: main.js holds the loading screen until then: frame)
    const M = trafficModelsNow();
    if (M !== undefined) { if (M) this.buildBatch(M); this.ready = true; }
    else { this.ready = false; trafficModels().then((M) => { if (M && !this.disposed) this.buildBatch(M); this.ready = true; }); }
  }
  // every car as an object, those that drive, the parked ones (tests)
  get all() { return this.K.list; }
  get cars() { return (this._cars ||= this.all.slice(0, this.K.nMove)); }
  get parked() { return this.K.parked; }
  model(type) { return this.K.measures(type); } // (how long and wide it is, m)
  // the models are in: every level of detail and wheel of every type there is, each a shape with its number (kern/motors.h), drawn from then on (src/gfx/layers/traffic.js)
  buildBatch(M) { this.K.motors(M.p); }
  // the point s metres along a path (a lane's number; 0 the apron's loop) and the way it goes there
  pathPoint(path, s, out, dir) { this.K.point(path, s, out, dir); }
  // where a car is now (its height at its wheels)
  where(c, out) { if (c.path === null) return out.set(c.px, c.py, c.pz); this.K.point(c.path, c.s, out, (this._d ??= new THREE.Vector3())); return out; }
  carsOn(L) { return this.K.carsOn(L); }
  get near() { return this.K.near; } // (the cars near enough to be moved and drawn every frame)
  get loose() { return this.K.loose; } // (those knocked off their lanes, sliding)
  // car c put down on lane L at s; false: there's a car there
  place(c, L, s) { return this.K.place(c, L, s); }
  loosen(c) { return this.K.loosen(c); }
  // the flight's frame has driven them (kern/step.h)
  drove(dt) { this.K.t += dt; }
  after(cam, did) { this.K.after(cam, this.signals.p, did); }
  update(dt, camPos) { const W = this.world; this.after(camPos, this.K.step(dt, camPos, W.night || W.W.dark > 0.5)); }
  // A frame of the traffic meeting you (main.js, after update; #625): your vehicle (ac) shoving cars aside, as if each weighed a
  // tenth of it; cars knocking the walker over or (slow) holding him back; and every near car told how far ahead of it something
  // is in its way. Returns { bump: the hardest shove's closing speed (m/s), knocked: the walker knocked over this frame }
  contacts(dt, { ac = null, walker = null, env = null } = {}) {
    const on = ac && !ac.dead, [bump, knocked] = this.K.contacts({ walker, env }, on ? (K, f) => lent(ac, K, f) : (K, f) => f(0, 0, 0)); return { bump, knocked };
  }
  dispose() { this.disposed = true; /* (gone: the kept World's squares let go of this flight's traffic) */ this.group.parent?.remove(this.group); this.gone(); }
}
