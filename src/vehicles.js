// Road traffic, parked cars and airport ground vehicles (models: src/trafficModels.js, built by tools/traffic/build.mjs
// from CC BY models).
//
// Which there are and where they start (kern/cars.h), what moves them, and what they do to you and you to them (kern/traffic.h), is compiled, through trafficK.js: here is what
// a place hands over for it, the baked lanes' file, and their models. Each is drawn as its type's level of detail for its distance (lod0 near, with its
// wheels apart, that spin; lod1 and lod2 farther, wheels merged in; on the new roads lod3 last), many of a shape at once: the module writes where they
// stand straight into what the renderer takes (kern/things.h). The models load in the background: until they
// arrive the cars already drive (and sound), just unseen.
import * as THREE from 'three';
import { Place } from './place.js';
import { FIRE } from './airportPlan.js';
import { glowTexture } from './materials.js';
import { roadLanes, lanesIn, lanesOnly } from './roadLanes.js';
import { Signals, signalsOf } from './signals.js';
import { trafficModels, trafficModelsNow } from './trafficModels.js';
import { gunzip } from './gunzip.js';
import { siteBytes } from './packs.js';
import { stamped } from './stamps.js';
import { lanesHeader } from './laneBake.js';
import { StreetK } from './trafficK.js';
import { WorldK } from './worldK.js';
import { putIn } from './kernMod.js';
import { DRIVEN } from './squares.js';
import { lent } from './flightK.js';


// the contact shadow: a soft rounded rectangle (alpha), darkest under the middle of the car
let _blobTex = null;
function blobTexture() {
  if (_blobTex) return _blobTex;
  const W = 64, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.abs((x + 0.5) / W * 2 - 1), v = Math.abs((y + 0.5) / H * 2 - 1); // 0 centre .. 1 edge
    const d = Math.hypot(Math.max(0, u - 0.5) / 0.5, Math.max(0, v - 0.72) / 0.28); // rounded-rect distance past the core (the core ~ the car's footprint: the patch is 1.8 x its width, 1.3 x its length)
    const a = Math.max(0, 1 - d) ** 0.9;
    img.data.set([255, 255, 255, Math.round(a * 255)], (y * W + x) * 4);
  }
  g.putImageData(img, 0, 0);
  _blobTex = new THREE.CanvasTexture(cv); _blobTex.colorSpace = THREE.NoColorSpace;
  return _blobTex;
}

const DEFAULT = { L: 4.6, W: 1.9, head: [[-0.6, 0.7, -2.3], [0.6, 0.7, -2.3]], tail: [[-0.6, 0.8, 2.3], [0.6, 0.8, 2.3]], wheels: [] }; // (until the models arrive: kern/cars.h's too)
const BASE = { low: 0, medium: 1, high: 2 }, TIER = { low: 0, medium: 1, high: 2, ultra: 3 };

export class Vehicles {
  constructor(scene, world, birds = []) { /* (birds: traffic.js's flocks, in the same module) */
    this.world = world; this.group = new Place('vehicles'); scene.add(this.group);
    const city = world.loc.id === 'nyc', lay = world.layout, S = world.squares, { E } = WorldK.of(world), base = BASE[world.qBase] ?? 1, tier = TIER[world.qName] ?? base;
    // the old roads as the traffic drives them, a city's crossroads with lights on them (nowhere else: the lanes' working memory given back), only where there are no new ones
    const L = roadLanes(world.net), lit = city ? signalsOf(L) : (L.K?.done(), null), G = lanesIn(L, lit); if (S) lanesOnly(E, G, L);
    this.signals = new Signals(lit, { laid: !!lay, fresh: !!S });
    const T = world.towns?.parkSpots || [], spots = Float64Array.from(T.flatMap((s) => [s.x, s.z, s.yaw])), towns = Float64Array.from(world.net.towns.flatMap((t) => [t.c.x, t.c.z, t.dir.x, t.dir.z, t.size]));
    E.areset(); const d = [Float64Array.of(world.loc.seed + 77, FIRE.x, FIRE.z), Int32Array.of(base, tier, city ? 1 : 0, birds.length * 20, birds.length, lay ? 1 : 0, S ? 1 : 0, T.length, world.net.towns.length), spots, towns].map((A) => putIn(E, A)), ask = { L, C: L.C, E, world, asked: StreetK.prototype.asked };
    const street = StreetK.prototype.call.call(ask, () => E.trPlace_(G, ...d, DRIVEN[world.qName] || DRIVEN.medium)); d.forEach((p) => E.hfree(p));
    this.K = new StreetK(world, street, { L, flocks: birds.length }); const { ends } = WorldK.of(world); ends.add(this.gone = () => { this.offActive?.(); this.offActive = null; /* (nor told of ground that comes: there is nothing of them left to put on it) */ this.K.end(); this.signals.dispose(); ends.delete(this.gone); }); // (a World that goes first lets go of them: afterwards nothing can be asked of its place in the module)
    // a baked layout chunk's surface arrived (#294): the lanes, turns, parked cars and signals in it onto it
    this.offActive = lay?.onActive((b) => this.K.laid(b, this.signals.p || 0));
    this.models = {}; // type -> meta (L, wheels, lights), once loaded
    this.lamps = new THREE.PointsMaterial({ size: 1.4, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(3, 3, 3) }); // (the head and tail lights)
    this.t = 0; this.lanesReady = Promise.resolve(false); this.after(null, 0, false);
    // (ready: the cars' models are in, or failed: main.js holds the loading screen until then: frame)
    const M = trafficModelsNow();
    if (M !== undefined) { if (M) this.buildBatch(M); this.ready = true; }
    else { this.ready = false; trafficModels(world.qBase).then((M) => { if (M && !this.disposed) this.buildBatch(M); this.ready = true; }); }
  }
  // every car as an object, those that drive, the parked ones (tests)
  get all() { return this.K.list; }
  get cars() { return (this._cars ||= this.all.slice(0, this.K.nMove)); }
  get parked() { return this.K.parked; }
  // the lanes' heights baked (#603 step 5, laneBake.js: assets/real/<id>/lanes.bin.gz, a place with its measured roads on), wanted at once, or with new roads once an old one that is left comes near
  // (kern/lanes.h older): in use if they were baked from this World's network and layout; else, and until they come, the surface as before. a file that is missing or isn't this game's is an error. lanesReady: whether they are in use
  async bakedLanes() {
    const w = this.world, lay = w.layout, dir = lay?.dir; if (!dir || !lay.lanesBaked || !w.netKey || globalThis.SKY_BAKED_LANES === false) return false; /* (lanesBaked: the layout's index says the place has them) */
    const at = dir.replace(/layout\/$/, '') + 'lanes.bin.gz';
    try {
      const u8 = await gunzip(await siteBytes(at)); if (this.disposed) return false; const H = lanesHeader(u8); stamped(at, w.loc.id, 'lanes', `${H.key} ${H.lay} ${H.code}`);
      const on = this.K.baked(u8, w.netKey, lay.layKey); if (on < 0) throw new Error(`${at}: of another network or layout than those beside it`); return on > 0;
    } catch (e) { if (this.disposed) return false; console.error('[lanes]', e.message); lay.broken ||= e.message.includes(at) ? e : new Error(`${at}: ${e.message}`); return false; } /* (the loading screen still up: the load is stopped by it, runK.js; in flight it is only said) */
  }
  model(type) { return this.models[type] || DEFAULT; }
  // the models are in: every level of detail and wheel of every type there is, each a shape with its number, and the soft dark
  // patch under each car last (its contact with the road: without it a car on Low, with no shadows, seems to hover; on High it's
  // lighter, under the real shadow; 15 cm up: road meshes stand a little above the lane line the cars follow)
  buildBatch(M) {
    this.shapes = []; this.paint = M.material; const add = (g) => { g.boundingSphere || g.computeBoundingSphere(); const s = g.boundingSphere; this.K.shape(this.shapes.length, s.radius + s.center.length()); return this.shapes.push(g) - 1; };
    for (const t of this.K.types) { const g = M.geo[t]; if (!g) continue; this.models[t] = M.meta[t]; this.K.model(t, M.meta[t], { lod: g.lod.map(add), wheels: g.wheels.map(add) }); }
    this.blob = { shape: this.K.nShapes - 1, geometry: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.15, 0),
      material: new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x000000, transparent: true, opacity: this.world.qBase === 'high' ? 0.5 : 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) }; this.K.shape(this.blob.shape, 4);
    this.K.parkedAgain();
  }
  // the point s metres along a path (a lane, the apron's loop, the railway) and the way it goes there; rough: the lane's own
  // heights, not the layout's surface's
  pathPoint(path, s, out, dir, rough = false) { this.K.point(path, s, out, dir, rough); }
  // where a car is now (its height at its wheels)
  where(c, out) { if (!c.path) return out.set(c.px, c.py, c.pz); this.K.point(c.path, c.s, out, (this._d ??= new THREE.Vector3())); return out; }
  carsOn(L) { return this.K.carsOn(L); }
  get near() { return this.K.near; } // (the cars near enough to be moved and drawn every frame)
  get loose() { return this.K.loose; } // (those knocked off their lanes, sliding)
  // car c put down on lane L at s; false: there's a car there
  place(c, L, s) { return this.K.place(c, L, s); }
  loosen(c) { return this.K.loosen(c); }
  // the flight's frame has driven them (kern/step.h); lanes: their baked heights are wanted
  drove(dt, lanes) { this.K.t += dt; this.t += dt; if (lanes) this.lanesReady = this.bakedLanes(); }
  after(cam, dt, did) { this.t += dt; if (this.K.after(cam, this.signals.p || 0, this.t, did)) this.lanesReady = this.bakedLanes(); }
  update(dt, camPos) { const W = this.world; this.after(camPos, dt, this.K.step(dt, camPos, W.night || W.W.dark > 0.5)); }
  // A frame of the traffic meeting you (main.js, after update; #625): your vehicle (ac) shoving cars aside, as if each weighed a
  // tenth of it; cars knocking the walker over or (slow) holding him back; and every near car told how far ahead of it something
  // is in its way. Returns { bump: the hardest shove's closing speed (m/s), knocked: the walker knocked over this frame }
  contacts(dt, { ac = null, walker = null, env = null } = {}) {
    const on = ac && !ac.dead, [bump, knocked] = this.K.contacts({ walker, env }, on ? (K, f) => lent(ac, K, f) : (K, f) => f(0, 0, 0)); return { bump, knocked };
  }
  dispose() { this.disposed = true; /* (gone: the kept World's layout lets go of this flight's traffic) */ this.group.parent?.remove(this.group); this.gone(); this.blob?.geometry.dispose(); this.blob?.material.dispose(); this.lamps.dispose(); }
}
