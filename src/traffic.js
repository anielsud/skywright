// Living world: cars on the road, bird flocks, boats, a helicopter and a pattern-flying light aircraft: what they look like, and where
// they start. Where they go is compiled (kern/traffic.h, kern/movers.h).
import * as THREE from 'three';
import { Place } from './place.js';
import { Vehicles } from './vehicles.js';
import { MoversK, HELI, PLANE } from './moversK.js';
import { sceneryGen } from './scenery.js';
import { kitMaterial, kitSlot, kitSpot } from './partDetail.js';
import { RigLamps } from './navLights.js';
import { FB } from './frameBudget.js';
import { simplifyGeometry } from './meshSimplify.js';
import { gather, same } from './gather.js';

// Merge a static object tree into one mesh per material (huge draw-call saving for parked planes etc.).
// (a generator: a piece's geometry a slice, ~4 ms, and a material's merge a step: mergeByMaterial runs it to its end)
// (err: each piece simplified first to within err metres, meshSimplify.js; 0: as built)
export function* mergeByMaterialGen(root, skip = () => false, err = 0) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4();
  const buckets = new Map(), skipped = new Set();
  const list = []; root.traverse((o) => {
    if (skip(o)) { o.traverse((c) => skipped.add(c)); return; }
    if (skipped.has(o) || !o.isMesh || !o.visible || o.isInstancedMesh) return;
    list.push(o);
  });
  let tq = performance.now(); const _n = new THREE.Matrix3();
  for (const o of list) {
    if (performance.now() - tq > 4) { yield; tq = performance.now(); }
    m.multiplyMatrices(inv, o.matrixWorld);
    let g = err ? simplifyGeometry(o.geometry, err / m.getMaxScaleOnAxis()) : o.geometry; // (its own units: err in the root's metres)
    if (!g.attributes.normal) { g = g.index ? g.toNonIndexed() : g.clone(); g.computeVertexNormals(); }
    const slot = kitSlot(o.material), mat = slot < 0 ? o.material : kitMaterial(), key = mat.id; if (!buckets.has(key)) buckets.set(key, { mat, pieces: [] }); // (all small fittings share one material, so they merge into one mesh)
    buckets.get(key).pieces.push({ A: slot < 0 ? g.attributes : { ...g.attributes, uv: kitSpot(slot) }, ix: g.index, thin: true, m: m.elements.slice(), nm: _n.getNormalMatrix(m).elements.slice(), turn: m.determinant() < 0 }); // (flip: mirrored, its outward winding put back)
  }
  const out = new THREE.Group();
  out.position.copy(root.position); out.quaternion.copy(root.quaternion); out.scale.copy(root.scale);
  for (const { mat, pieces } of buckets.values()) {
    const has = ['position', 'normal', 'uv', ...['uv1', 'color', 'pvRM', 'livMaskA', 'livPos'].filter((k) => pieces.every((q) => q.A[k]))]; for (const q of pieces) q.A = Object.fromEntries(has.map((k) => [k, q.A[k] || same([0, 0])]));
    const g = gather(pieces).geometry; g.userData.joined = true; // (many shapes in one, in one another's way: never thinned out again, kern/things.h)
    const mesh = new THREE.Mesh(g, mat); out.add(mesh);
    yield;
  }
  return out;
}
export const runGen = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
export const mergeByMaterial = (root, skip) => runGen(mergeByMaterialGen(root, skip));

// A design as one mesh per material, standing on the ground (the airport's parked planes). Each design is built once per session
// and later flights get a clone sharing its geometry and materials (World.dispose may dispose that geometry: three.js
// uploads it again when it is next drawn). Keyed by the whole design, so an edited copy of a stock design gets its own.
const _parked = new Map();
// (each design's pieces simplified to within PARKED_ERR m as they're merged, meshSimplify.js: a parked plane is seen from the apron, a
// few metres off at the nearest, where 5 mm is well under a pixel; its parts' detail builds were 27-46k triangles a plane,
// the six stands ~250k, and are ~8-18k after, #458)
const PARKED_ERR = 0.005;
// (a generator: World.later's parked planes a few ms a frame, sliced: one at once was ~0.4 s at 4x throttle)
export function* parkedStaticGen(design) {
  const k = JSON.stringify(design);
  let t = _parked.get(k);
  if (!t) { const S = yield* sceneryGen(design, { err: PARKED_ERR, far: 1 }), dy = -S.box.min.y; S.group.position.y = dy; for (const [f] of S.far) for (const v of f) v[1] += dy; t = _parked.get(k); if (!t) { if (_parked.size >= 16) _parked.delete(_parked.keys().next().value); _parked.set(k, (t = { m: S.group, far: S.far })); } }
  const c = t.m.clone(); c.userData.far = t.far; return c; // (userData.far: its far stand-in's faces, standIn: World.addParked draws them from a distance)
}
export const parkedStatic = (design) => runGen(parkedStaticGen(design));
// a generator as a World.later job: the frame's share of it (FB.later), the rest put back first in L
export const sliced = (gen, L) => { const job = () => { const t = performance.now(); let r; do r = gen.next(); while (!r.done && performance.now() - t < FB.later); if (!r.done) L.unshift(job); }; return job; }; // (FB.later: the frame's share for World.later, frameBudget.js)


const FLOCKS = 7; // (kern/abroad.h)
// a flock, for what listens to it (worldsound.js): its middle, how many are left of it, and where one of those is
class Flock {
  constructor(T, k) { this.T = T; this.k = k; this.seagull = T.vehicles.K.gulls(k); this.at = new THREE.Vector3(); this.one = new THREE.Vector3(); }
  get c() { return this.T.vehicles.K.flockAt(this.k, this.at); }
  get left() { return this.T.vehicles.K.left(this.k, this.one); }
}
export class Traffic {
  // (where they start and how the plane's circuit goes: kern/abroad.h; how they move, traffic.h and movers.h; what they look like, and the two aircraft's lamps: roam.h, assets/traffic/rigs.bin.gz)
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.group = new Place('traffic'); scene.add(this.group); this.vehicles = new Vehicles(scene, world, FLOCKS); const K = this.vehicles.K, M = (this.movers = new MoversK(world, K.S)), [t] = world.net.towns;
    this.flocks = Array.from({ length: FLOCKS }, (_, k) => new Flock(this, k)); const one = (k) => ({ pos: M.at[k], nav: RigLamps.of(world, k) }); if (t) this.heli = one(HELI); this.pattern = one(PLANE);
  }
  birdStrikes(pos, radius) { return this.vehicles.K.strike(pos, radius); } // (where the birds were that it hit: they're gone)
  // it moves in the flight's one call (kern/round.h, roundK.js): before it, all of it in the module the World has now; after it, what the page keeps of it (O: Out); then what is built round the camera
  ready() { this.vehicles.K.ready(); this.movers.here(); }
  moved(O) { this.movers.put(O.subarray(2, 5), O[5], O.subarray(6, 9)); this.did = O[1] !== 0; }
  // (lanes: their baked heights are wanted: vehicles.js)
  stream(dt, fx, cam, lanes) { this.vehicles.drove(dt, lanes); this.world.flora.update(cam); this.world.towns.update(dt, this.world.t, fx, cam); }
  dispose() { this.scene.remove(this.group); this.vehicles.dispose(); this.movers.end(); }
}
