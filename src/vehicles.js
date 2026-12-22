// Road traffic, parked cars and airport ground vehicles (models: src/trafficModels.js, built by tools/traffic/build.mjs
// from CC BY models), plus the train (still built here from simple shapes).
//
// What moves them, and what they do to you and you to them, is compiled (kern/traffic.h, through trafficK.js): here is what
// a place has of them, and their models. Each is drawn as its type's level of detail for its distance (lod0 near, with its
// wheels apart, that spin; lod1 and lod2 farther, wheels merged in), many of a shape at once: the module writes where they
// stand straight into what the renderer takes (gfx/layers/traffic.js). The models load in the background: until they
// arrive the cars already drive (and sound), just unseen.
import * as THREE from 'three';
import { FIRE } from './airportBuildings.js';
import { mergeGeometries } from './shapes.js';
import { mulberry32, clamp } from './noise.js';
import { glowTexture } from './materials.js';
import { RoadLanes } from './roadLanes.js';
import { decodeLanes, lanesHeader } from './laneBake.js';
import { Signals } from './signals.js';
import { trafficModels, trafficModelsNow } from './trafficModels.js';
import { gunzipped } from './gunzip.js';
import { StreetK } from './trafficK.js';
import { lent } from './flightK.js';

// ---------- simple shapes (the train) ----------
function vcol(g, hex) {
  const geo = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.deleteAttribute('uv'); return geo;
}
// side profile (x = length, forward = -z later), extruded across the width
function sideExtrude(pts, width, bevel = 0.06) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(Math.PI / 2); // length now along -z ... +z
  return g;
}
const DARK = 0x14181d, GLASS = 0x1c2733;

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

// ---------- who drives where ----------
const PARK_CAP = { low: 300, medium: 500, high: 800 }; // (the parked cars drawn at most, the nearest)
const TALL = { citybus: 3.2, schoolbus: 3.1, firetruck: 3.2, garbage: 3.3, tanker: 3.2, postvan: 2.6, utility: 2.4, ambulance: 2.7, towtruck: 2.6, minivan: 1.9, suv: 1.9, pickup: 1.9, offroad: 1.9 }; // (m, roof; the rest 1.6)
const tallOf = (t) => TALL[t] || 1.6;
// relative odds of each model by lane kind; NYC adds its yellow cabs and buses
const MIX = {
  sedan: 14, hatch: 10, compact: 8, suv: 12, wagon: 6, minivan: 6, coupe: 4, sport: 1.5, pickup: 8, offroad: 4,
  taxi: 0.6, police: 1, postvan: 2, utility: 2, towtruck: 0.7, garbage: 0.8, ambulance: 0.5, firetruck: 0.3, citybus: 2, schoolbus: 0.8, tanker: 1.2,
};
const CITY = { taxi: 26, citybus: 4, police: 2, postvan: 3, garbage: 1.5, ambulance: 1 };
const PARK = { sedan: 10, hatch: 9, compact: 9, suv: 9, wagon: 5, minivan: 5, coupe: 3, sport: 0.6, pickup: 6, offroad: 3, postvan: 0.8, utility: 0.6 };
const NO_STREET = new Set(['tanker']); // (town streets: no fuel tankers)
const PAINT = [0xc8102e, 0xf2f2ee, 0x1d4e89, 0x202326, 0x8a9099, 0xd0d3d6, 0x2e6b3f, 0x6fb7e9, 0x7a2030, 0xe8a43c, 0x3b3f6b, 0xf2f2ee, 0x202326, 0xb0b4b8, 0x5a3a28, 0xe6dccb];
const PAINTED = new Set(['sedan', 'hatch', 'compact', 'suv', 'wagon', 'minivan', 'coupe', 'sport', 'pickup', 'offroad']); // (the rest wear their own livery)
function picker(r, odds) { const k = Object.keys(odds), w = k.map((t) => odds[t]), tot = w.reduce((a, b) => a + b, 0); return () => { let x = r() * tot; for (let i = 0; i < k.length; i++) if ((x -= w[i]) < 0) return k[i]; return k[0]; }; }
// distances (m) where a vehicle switches to lod1 and lod2, per quality
const LOD = { low: [35, 150], medium: [38, 170], high: [70, 320], ultra: [110, 450] }; // (Ultra: the full model further out, #564)
const DEFAULT = { L: 4.6, W: 1.9, head: [[-0.6, 0.7, -2.3], [0.6, 0.7, -2.3]], tail: [[-0.6, 0.8, 2.3], [0.6, 0.8, 2.3]], wheels: [] }; // (until the models arrive)

// the place's baked lanes (#603 step 5, laneBake.js: assets/real/<id>/lanes.bin.gz, a place with its measured roads on), if
// they were baked from this World's network and layout; else null (none, or stale: the lanes sample the surface as before)
export async function bakedLanes(w) {
  const lay = w.layout, dir = lay?.dir; if (!dir || !lay.lanesBaked || !w.netKey || globalThis.SKY_BAKED_LANES === false) return null; /* (lanesBaked: the layout's index says the place has them) */
  try {
    const r = await fetch(dir.replace(/layout\/$/, '') + 'lanes.bin.gz'); if (!r.ok) return null;
    const u8 = new Uint8Array(await gunzipped(r));
    const H = lanesHeader(u8); if (H.key !== w.netKey || H.lay !== lay.layKey) { console.warn('[lanes] baked against another network or layout: the surface sampled as before'); return null; }
    return decodeLanes(u8);
  } catch { return null; }
}
export class Vehicles {
  constructor(scene, world, birds = []) { /* (birds: traffic.js's flocks, in the same module) */
    this.world = world; this.group = new THREE.Group(); scene.add(this.group);
    const r = (this.r = mulberry32(world.loc.seed + 77));
    const city = (this.city = world.loc.id === 'nyc'), mix = { ...MIX }; if (city) for (const t in CITY) mix[t] += CITY[t];
    const pick = picker(r, mix), pickStreet = picker(r, Object.fromEntries(Object.entries(mix).filter(([t]) => !NO_STREET.has(t))));
    const pickPark = picker(r, city ? { ...PARK, taxi: 6 } : PARK);
    const color = (type) => PAINTED.has(type) ? PAINT[Math.floor(r() * PAINT.length)] : 0xffffff;
    // traffic on the lanes
    // (the road graph, laneGraph.js: cars go from road to road at the junctions)
    this.graph = new RoadLanes(world.net, r);
    const lay = world.layout; if (lay) this.graph.surf = (x, z) => lay.placeY(x, z); // (the baked layout's surface where it's in, #294)
    this.lanesReady = lay ? bakedLanes(world).then((B) => { const ok = !!B && !this.disposed && this.graph.useBaked(B); if (ok) this.K.again(); return ok; }) : Promise.resolve(false); // (the lanes' heights baked, #603 step 5: until they come, and where there are none, the surface as before)
    this.signals = new Signals(this.graph, { city, layout: lay }); this.signals.build(this.group); // (a city's crossroads: traffic lights)
    const movers = [], on = []; // (every car that drives: its type and paint; its lane, where along it, its speed and the speed it likes)
    const want = ({ low: 70, medium: 140, high: 240 }[world.qBase] || 140) * (city ? 3 : 1); // (a city: busy streets; only the cars near the camera are drawn)
    const taken = new Map(); // (lane -> where cars are put down on it: not on top of each other)
    if (this.graph.n) for (let k = 0; k < want; k++) {
      let p, s0, t = 0;
      do { p = this.graph.ensure(this.graph.pick()); s0 = r() * p.total; } while (t++ < 8 && taken.get(p)?.some((x) => Math.abs(x - s0) < 12));
      if (!taken.has(p)) taken.set(p, []); taken.get(p).push(s0);
      const type = p.kind === 'street' ? pickStreet() : pick();
      on.push([p, s0, p.speed * 0.8, p.speed * (0.8 + r() * 0.35)]); movers.push({ type, color: color(type) });
    }
    // parked cars (towns + airport lot): static
    this.parked = [];
    const park = (p, yaw) => { const type = pickPark(); this.parked.push({ p, yaw, type, color: color(type) }); };
    // driveways / squares where the scenery lays them out; otherwise a few along each town's main street
    for (const sp of world.towns?.parkSpots || []) park(new THREE.Vector3(sp.x, 0, sp.z), sp.yaw);
    if (!world.towns?.parkSpots?.length) for (const t of world.net.towns) for (let k = 0; k < 26 * t.size; k++) {
      const side = new THREE.Vector3(-t.dir.z, 0, t.dir.x), along = (r() - 0.5) * 480 * t.size, off = (r() < 0.5 ? -1 : 1) * 5.6;
      park(t.c.clone().addScaledVector(t.dir, along).addScaledVector(side, off), Math.atan2(-t.dir.x, -t.dir.z) + (r() < 0.5 ? Math.PI : 0));
    }
    for (let row = 0; row < 4; row++) for (let k = 0; k < 16; k++) if (r() < 0.8) park(new THREE.Vector3(350 + row * 7, 0, 56 + k * 3.2), Math.PI / 2); // (the airport car park, x 346..376, z 52..112)
    // the fire station's crash tenders on its forecourt, facing out (airportBuildings.js FIRE: bays face -z)
    for (const dx of [-6.4, 6.4]) this.parked.push({ p: new THREE.Vector3(FIRE.x + dx, 0, FIRE.z - 15), yaw: 0, type: 'firetruck', color: 0xc8282e});
    // two spare baggage carts by the terminal
    for (let k = 0; k < 2; k++) this.parked.push({ p: new THREE.Vector3(268, 0, 88 + k * 3.3), yaw: 0, type: 'cart', color: 0xffffff});
    // airport ground vehicles driving around the apron: the fuel tanker, a yellow follow-me car and a tug pulling three
    // baggage carts (tow: the carts drawn along the path behind it)
    const apron = [[120, -128], [120, 128], [250, 128], [250, -128]].map(([x, z]) => new THREE.Vector3(x, 0, z)); // (between the stands' boxes: world.js STANDS)
    const ap = { pts: [], speed: 7, kind: 'apron' }; for (let i = 0; i < 4; i++) { const a = apron[i], b = apron[(i + 1) % 4]; for (let t = 0; t < 1; t += 0.02) ap.pts.push(a.clone().lerp(b, t)); }
    ap.len = []; let L = 0; ap.pts.forEach((q, i) => { if (i) L += q.distanceTo(ap.pts[i - 1]); ap.len.push(L); }); ap.total = L + ap.pts.at(-1).distanceTo(ap.pts[0]); ap.loop = true;
    movers.push({ type: 'tanker', color: 0xffffff }, { type: 'offroad', color: 0xf2b705 }, { type: 'tug', color: 0xffffff }); on.push([ap, 0, 6, 7], [ap, ap.total * 0.5, 6, 6], [ap, ap.total * 0.25, 4, 4.5]);
    for (const c of this.parked) c.p.y = world.sampleGrid(c.p.x, c.p.z) + 0.03;
    this.drawDist = { low: 1200, medium: 1800, high: 3000 }[world.qBase] || 1800; this.lod = LOD[world.qName] || LOD[world.qBase] || LOD.medium;
    this.models = {}; // type -> meta (L, wheels, lights), once loaded
    const types = [...new Set([...movers, ...this.parked].map((c) => c.type)), 'cart'].filter((t, i, a) => a.indexOf(t) === i);
    this.K = new StreetK(world, { movers, carts: 3, types, shapes: types.length * 11, /* (three levels of detail and up to eight wheels a type) */ parked: this.parked, cap: PARK_CAP[world.qBase] || PARK_CAP.medium, birds: birds.length * 20, flocks: birds.length, city, graph: this.graph,
      back: city ? Math.min(600, this.drawDist) : this.drawDist /* (cars far off come back this far from you: a city's streets are dense) */, drawDist: this.drawDist, lod: this.lod, rand: r, light: (L) => { const q = this.signals.nodes.get(L.to), g = q ? this.signals.group[L.i] : -1; return g >= 0 ? { group: g, off: q.off } : null; } });
    for (const t of types) this.K.model(t, DEFAULT, tallOf(t)); this.all = this.K.list; this.cars = this.all.slice(0, movers.length); /* (the towed carts after them) */
    on.forEach(([p, s0, v, want], i) => { const c = this.cars[i]; c.s = s0; c.v = v; c.want = want; this.K.start(c, p); }); this.K.tows(this.cars[movers.length - 1], movers.length, 3);
    // a baked layout chunk's surface arrived (#294): the lanes, turns, parked cars and signals in it onto it
    this.offActive = lay?.onActive((b) => { this.graph.relevel(b); this.K.again(b); this.signals.relayout(b); this.parked.forEach((c, i) => { if (c.p.x >= b.x0 && c.p.x < b.x1 && c.p.z >= b.z0 && c.p.z < b.z1) this.K.parkedAt(i, (c.p.y = world.sampleGrid(c.p.x, c.p.z) + 0.03)); }); });
    this.lamps = new THREE.PointsMaterial({ size: 1.4, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(3, 3, 3) }); // (the head and tail lights)
    this.buildTrain();
    this.t = 0;
    // (ready: the cars' models are in, or failed: main.js holds the loading screen until then: frame)
    const M = trafficModelsNow();
    if (M !== undefined) { if (M) this.buildBatch(M); this.ready = true; }
    else { this.ready = false; trafficModels(world.qBase).then((M) => { if (M && !this.disposed) this.buildBatch(M); this.ready = true; }); }
  }
  model(type) { return this.models[type] || DEFAULT; }
  // the models are in: every level of detail and wheel of every type there is, each a shape with its number, and the soft dark
  // patch under each car last (its contact with the road: without it a car on Low, with no shadows, seems to hover; on High it's
  // lighter, under the real shadow; 15 cm up: road meshes stand a little above the lane line the cars follow)
  buildBatch(M) {
    this.shapes = []; this.paint = M.material; const add = (g) => { g.boundingSphere || g.computeBoundingSphere(); const s = g.boundingSphere; this.K.shape(this.shapes.length, s.radius + s.center.length()); return this.shapes.push(g) - 1; };
    for (const t of this.K.types) { const g = M.geo[t]; if (!g) continue; this.models[t] = M.meta[t]; this.K.model(t, M.meta[t], tallOf(t), { lod: g.lod.map(add), wheels: g.wheels.map(add) }); }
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
  update(dt, camPos) {
    this.t += dt; const W = this.world; if (this.K.step(dt, camPos, W.night || W.W.dark > 0.5)) this.signals.update(camPos, this.t);
    this.updateTrain(dt);
  }
  // A frame of the traffic meeting you (main.js, after update; #625): your vehicle (ac) shoving cars aside, as if each weighed a
  // tenth of it; cars knocking the walker over or (slow) holding him back; and every near car told how far ahead of it something
  // is in its way. Returns { bump: the hardest shove's closing speed (m/s), knocked: the walker knocked over this frame }
  contacts(dt, { ac = null, walker = null, env = null } = {}) {
    const on = ac && !ac.dead, [bump, knocked] = this.K.contacts({ walker, env }, on ? (K, f) => lent(ac, K, f) : (K, f) => f(0, 0, 0)); return { bump, knocked };
  }
  // ---------- train ----------
  buildTrain() {
    const rail = this.world.net.rail; if (!rail) return;
    const path = { pts: [...rail.pts, ...rail.pts.slice().reverse()], bridge: [...rail.bridge, ...rail.bridge.slice().reverse()] };
    path.len = []; let L = 0; path.pts.forEach((q, i) => { if (i) L += q.distanceTo(path.pts[i - 1]); path.len.push(L); }); path.total = L + 1;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.4 });
    const car = (loco) => {
      const g = [];
      const body = sideExtrude(loco ? [[-9, 0.9], [9, 0.9], [9.1, 3.2], [8.2, 4.1], [-9, 4.1]] : [[-10, 0.9], [10, 0.9], [10, 3.8], [9.6, 4.15], [-9.6, 4.15], [-10, 3.8]], 2.9, 0.12);
      g.push(vcol(body, loco ? 0xc8102e : 0xd8dce0));
      g.push(vcol(new THREE.BoxGeometry(2.92, 0.9, loco ? 3 : 17).translate(0, 2.8, loco ? -7.4 : 0), GLASS));
      if (!loco) g.push(vcol(new THREE.BoxGeometry(2.94, 0.25, 19.6).translate(0, 1.6, 0), 0xc8102e));
      for (const z of loco ? [-6, 6] : [-7, 7]) { g.push(vcol(new THREE.BoxGeometry(2.4, 0.7, 3.2).translate(0, 0.6, z), DARK)); }
      return mergeGeometries(g);
    };
    this.train = { path, s: 0, v: 0, cars: [] };
    for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(car(k === 0), mat); m.castShadow = true; this.group.add(m); this.train.cars.push(m); }
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 5) })); hl.position.set(0, 3.4, -9.1); this.train.cars[0].add(hl);
  }
  updateTrain(dt) {
    const T = this.train; if (!T) return;
    const half = T.path.total / 2, inHalf = T.s % half;
    const remain = half - inHalf;
    const want = remain < 300 ? Math.max(2, remain / 300 * 30) : 30;
    T.v += clamp(want - T.v, -2 * dt, 0.8 * dt); T.s = (T.s + T.v * dt) % T.path.total;
    const p = new THREE.Vector3(), d = new THREE.Vector3(), p2 = new THREE.Vector3(), d2 = new THREE.Vector3();
    T.cars.forEach((m, k) => {
      const s = T.s - k * 20.6 - (k ? 1 : 0);
      this.pathPoint(T.path, s, p, d); p.y += 0.25;
      this.pathPoint(T.path, s - 8, p2, d2);
      m.position.copy(p);
      m.lookAt(p.clone().add(p.clone().sub(p2).setLength(10))); m.rotateY(Math.PI);
    });
  }
  dispose() { this.disposed = true; this.offActive?.(); this.offActive = null; /* (the kept World's layout lets go of this flight's traffic) */ this.group.parent?.remove(this.group); this.K.end(); this.blob?.geometry.dispose(); this.blob?.material.dispose(); this.lamps.dispose(); }
}
