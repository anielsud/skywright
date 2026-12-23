// Living world: cars on the road, bird flocks, boats, a helicopter and a pattern-flying light aircraft: what they look like, and where
// they start. Where they go is compiled (kern/traffic.h, kern/movers.h).
import * as THREE from 'three';
import { Place } from './place.js';
import { PARTS } from './parts.js';
import { partMatrix } from './design.js';
import { mulberry32 } from './noise.js';
import { M } from './materials.js';
import { mergeGeometries } from './shapes.js';
import { Vehicles } from './vehicles.js';
import { MoversK, HELI, PLANE } from './moversK.js';
import { assembleGen, kitify } from './planeDetail.js';
import { NavLights, lightLayout, heliLamps } from './navLights.js';
import { FarLOD, standIn, standInGen, standInMesh } from './farLod.js';
import { FB } from './frameBudget.js';
import { simplifyGeometry } from './meshSimplify.js';
import { joinK } from './vehicleK.js';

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
    const key = o.material.uuid; if (!buckets.has(key)) buckets.set(key, { mat: o.material, pieces: [], shadow: o.castShadow });
    buckets.get(key).pieces.push({ g, m: m.elements.slice(), nm: _n.getNormalMatrix(m).elements.slice(), flip: m.determinant() < 0 }); // (flip: mirrored, its outward winding put back)
  }
  const out = new THREE.Group();
  out.position.copy(root.position); out.quaternion.copy(root.quaternion); out.scale.copy(root.scale);
  for (const { mat, pieces, shadow } of buckets.values()) {
    const J = joinK(pieces) || joinPieces(pieces), g = new THREE.BufferGeometry(); for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['uv1', 2], ['livPos', 3]]) if (J[k]) g.setAttribute(k, new THREE.BufferAttribute(J[k], w));
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = shadow && !mat.transparent; mesh.receiveShadow = true; out.add(mesh);
    yield;
  }
  return out;
}
// vehicleK.js joinK in JavaScript: the pieces' triangles joined, unindexed, posed (uv1 and livPos only when every piece has them)
export function joinPieces(pieces) {
  const N = pieces.reduce((s, q) => s + (q.g.index || q.g.attributes.position).count, 0), v = new THREE.Vector3(), M = new THREE.Matrix4(), Nm = new THREE.Matrix3(), J = {}; let at = 0;
  for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['uv1', 2], ['livPos', 3]]) if (k === 'position' || k === 'normal' || k === 'uv' || pieces.every((q) => q.g.attributes[k])) J[k] = new Float32Array(N * w);
  for (const q of pieces) { const A = q.g.attributes, ix = q.g.index, n = (ix || A.position).count; M.fromArray(q.m); Nm.fromArray(q.nm);
    for (let k = 0; k < n; k++) { const s = q.flip && k % 3 ? k - (k % 3) + 3 - (k % 3) : k, i = ix ? ix.getX(s) : s, o = at + k;
      v.fromBufferAttribute(A.position, i).applyMatrix4(M).toArray(J.position, o * 3); v.fromBufferAttribute(A.normal, i).applyNormalMatrix(Nm).toArray(J.normal, o * 3);
      for (const c of ['uv', 'uv1']) if (J[c] && A[c]) { J[c][o * 2] = A[c].getX(i); J[c][o * 2 + 1] = A[c].getY(i); }
      if (J.livPos) v.fromBufferAttribute(A.livPos, i).toArray(J.livPos, o * 3); }
    at += n; }
  return J;
}
export const runGen = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
export const mergeByMaterial = (root, skip) => runGen(mergeByMaterialGen(root, skip));

// (a generator: a part a step, then the assembly: buildStatic runs it to its end)
export function* buildStaticGen(design, detail = 1) { // (detail: the parts' build detail, parts.js; the moored boats' 0: marina.js)
  const g = new THREE.Group(); const m = new THREE.Matrix4(), objs = [];
  let tq = performance.now();
  for (let i = 0; i < design.parts.length; i++) {
    const p = design.parts[i], d = PARTS[p.id]; if (!d) continue;
    const o = d.build(p.color, { detail }); partMatrix(p, m); m.decompose(o.position, o.quaternion, o.scale);
    g.add(o); objs[i] = o;
    if (performance.now() - tq > 4) { yield; tq = performance.now(); }
  }
  yield;
  yield* assembleGen(design, objs, g, { near: false, quick: true }); // fillets, pylons, wells and doors, a coarse skin blend (merged later, so no extra draw calls)
  kitify(g); // all small fittings share one material, so they merge into one mesh
  for (const o of objs) if (o) o.traverse((c) => { if (c.isMesh) { c.castShadow = !c.material.transparent; c.receiveShadow = true; } if (c.userData.isDisc || c.userData.planeLight) c.visible = false; }); // parked: lights off
  // rest on the ground: lowest point at y=0
  const box = new THREE.Box3().setFromObject(g);
  g.children.forEach((c) => (c.position.y -= box.min.y));
  g.userData.props = []; g.traverse((c) => { if (c.userData.prop) g.userData.props.push(c.userData.prop); });
  return g;
}
export const buildStatic = (design) => runGen(buildStaticGen(design));
// buildStatic merged into one mesh per material (the airport's parked planes). Each design is built once per session
// and later flights get a clone sharing its geometry and materials (World.dispose may dispose that geometry: three.js
// uploads it again when it is next drawn). Keyed by the whole design, so an edited copy of a stock design gets its own.
const HELI_FAR = 800; // m: the shuttle helicopter's stand-in from here (its rotor 11 m across, as the Kestrel's span)
const PATTERN_FAR = 800; // m: where the Kestrel (11 m span) is ~8 px across at 720p, its stand-in's error well under one
const _parked = new Map();
// (each design's pieces simplified to within PARKED_ERR m as they're merged, meshSimplify.js: a parked plane is seen from the apron, a
// few metres off at the nearest, where 5 mm is well under a pixel; its parts' detail builds were 27-46k triangles a plane,
// the six stands ~250k, and are ~8-18k after, #458)
const PARKED_ERR = 0.005;
// (a generator: World.later's parked planes a few ms a frame, sliced: one at once was ~0.4 s at 4x throttle)
export function* parkedStaticGen(design) {
  const k = JSON.stringify(design);
  let t = _parked.get(k);
  if (!t) { const g = yield* buildStaticGen(design), mm = yield* mergeByMaterialGen(g, undefined, PARKED_ERR); yield; const far = yield* standInGen(g.children, g, 1); t = _parked.get(k); if (!t) { if (_parked.size >= 16) _parked.delete(_parked.keys().next().value); _parked.set(k, (t = { m: mm, far })); } }
  const c = t.m.clone(); c.userData.far = t.far; return c; // (userData.far: its far stand-in's faces, standIn: World.addParked draws them from a distance)
}
export const parkedStatic = (design) => runGen(parkedStaticGen(design));
// a generator as a World.later job: the frame's share of it (FB.later), the rest put back first in L
export const sliced = (gen, L) => { const job = () => { const t = performance.now(); let r; do r = gen.next(); while (!r.done && performance.now() - t < FB.later); if (!r.done) L.unshift(job); }; return job; }; // (FB.later: the frame's share for World.later, frameBudget.js)


// a flock, for what listens to it (worldsound.js): its middle, how many are left of it, and where one of those is
class Flock {
  constructor(T, k, gull) { this.T = T; this.k = k; this.seagull = gull; this.at = new THREE.Vector3(); this.one = new THREE.Vector3(); }
  get c() { return this.T.vehicles.K.flockAt(this.k, this.at); }
  get left() { return this.T.vehicles.K.left(this.k, this.one); }
}
export class Traffic {
  constructor(scene, world, presets) {
    this.scene = scene; this.world = world; this.group = new Place('traffic'); scene.add(this.group);
    this.r = mulberry32(world.loc.seed + 5);
    const flocks = this.buildBirds(); this.vehicles = new Vehicles(scene, world, flocks); flocks.forEach((f, k) => this.vehicles.K.flock(k, f, f.birds)); this.movers = new MoversK(world); this.buildHeli();
    if (world.loc.boats) this.buildBoats();
    this.buildPatternPlane(presets);
  }
  // ---------- birds ----------
  // (flocks that wander, each bird steering for its flock's middle: kern/traffic.h fly, in the traffic's module; what they look
  // like, and where they start, is here)
  buildBirds() {
    const g = new THREE.BufferGeometry(), W = this.world, gull = W.loc.id === 'islands';
    const v = [0, 0, -0.25, 0, 0, 0.3, -1.1, 1, 0.1, 0, 0, -0.25, 1.1, 1, 0.1, 0, 0, 0.3, 0, 0, -0.35, 0, 0.05, 0.35, 0, -0.1, 0.4];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    this.birds = { geometry: g, material: new THREE.MeshStandardMaterial({ color: gull ? 0xe8e8e8 : 0x2a2a2a, side: THREE.DoubleSide, roughness: 1 }) };
    const flocks = []; this.flocks = [];
    for (let k = 0; k < 7; k++) {
      const x = (this.r() - 0.5) * 7000, z = (this.r() - 0.5) * 7000, y = Math.max(W.heightAt(x, z), W.waterLevel) + 60 + this.r() * 220, f = { x, y, z, heading: this.r() * 6.28, t: this.r() * 100, gull, birds: [] };
      for (let b = 0; b < 20; b++) f.birds.push({ x: x + (this.r() - 0.5) * 30, y: y + (this.r() - 0.5) * 10, z: z + (this.r() - 0.5) * 30, phase: this.r() * 6.28 });
      flocks.push(f); this.flocks.push(new Flock(this, k, gull));
    }
    return flocks;
  }
  birdStrikes(pos, radius) { return this.vehicles.K.strike(pos, radius); } // (where the birds were that it hit: they're gone)
  // ---------- boats ----------
  // (boats: { geometry: the kinds of boat there are, one after another, parts: each boat's stretch of it, material, sail }: a boat's place is its row of the movers' table)
  buildBoats() {
    const part = (g, col, f) => { f(g); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([c.r, c.g, c.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const shape = (cab, mast) => mergeGeometries([
      part(new THREE.BoxGeometry(3.4, 1.4, 10), 0xf2f2ee, (g) => g.translate(0, 0.4, 0)),
      part(new THREE.ConeGeometry(1.7, 3, 4), 0xf2f2ee, (g) => { g.scale(1, 1, 0.45); g.rotateY(Math.PI / 4); g.rotateX(-Math.PI / 2); g.translate(0, 0.4, -6.4); }),
      part(new THREE.BoxGeometry(2.6, 1.6, 3.5), cab, (g) => g.translate(0, 1.8, 0.8)),
      ...(mast ? [part(new THREE.CylinderGeometry(0.08, 0.1, 12), 0xdddddd, (g) => g.translate(0, 7, 0))] : []),
    ]);
    const paint = M.paint(0xffffff).clone(); paint.vertexColors = true; // (its own: a material shared with plain meshes switches programs every draw, materialMerge.js)
    const shapes = new Map(), kinds = [], parts = []; let vs = 0, is = 0;
    for (let i = 0; i < 8; i++) {
      let x, z, tries = 0;
      do { x = (this.r() - 0.5) * 12000; z = (this.r() - 0.5) * 12000; tries++; } while ((this.world.heightAt(x, z) > -8 || this.world.waterParks?.inside(x, z, 700)) && tries < 200); // (their circles keep clear of the water park)
      const cab = i % 2 ? 0x1d4e89 : 0xc8102e, mast = i % 3 === 0, key = cab + '|' + mast; let s = shapes.get(key);
      if (!s) { const g = shape(cab, mast); shapes.set(key, (s = { vs, vc: g.attributes.position.count, is, ic: g.index.count })); vs += s.vc; is += s.ic; kinds.push(g); }
      parts.push({ part: i, ...s }); this.movers.boat(x, z, 150 + this.r() * 300, this.r() * 6.28, (0.02 + this.r() * 0.03) * (this.r() < 0.5 ? 1 : -1), mast);
    }
    this.boats = { geometry: mergeGeometries(kinds), parts, material: paint, sail: { geometry: new THREE.PlaneGeometry(5, 10).rotateY(Math.PI / 2).translate(0, 7, 1.5), material: new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }) } };
  }
  // ---------- pattern plane ----------
  buildPatternPlane(presets) {
    const d = presets.find((p) => p.name === 'Kestrel'); if (!d) return;
    const design = JSON.parse(JSON.stringify(d)); design.parts.forEach((p, i) => { if (p.id === 'fus_light') p.color = 0x1d4e89; });
    const obj = new THREE.Group(); const m = new THREE.Matrix4();
    for (const p of design.parts) { const o = PARTS[p.id].build(p.color); partMatrix(p, m); m.decompose(o.position, o.quaternion, o.scale); o.traverse((c) => { if (c.isMesh) c.castShadow = true; }); obj.add(o); }
    const props = []; obj.traverse((c) => { if (c.userData.prop) props.push(c.userData.prop); });
    const merged = mergeByMaterial(obj, (o) => props.includes(o));
    obj.updateMatrixWorld(true);
    for (const pr of props) { const mw = pr.matrixWorld.clone(); merged.add(pr); mw.decompose(pr.position, pr.quaternion, pr.scale); }
    merged.userData.props = props;
    // from PATTERN_FAR on, a stand-in of a few hundred triangles instead (farLod.js); the lights stay on either way
    const lod = new FarLOD(PATTERN_FAR); lod.near.add(merged); lod.far.add(standInMesh(standIn(obj.children, obj, 0.4), this.world.windowMats[0])); lod.userData.props = props;
    const h = this.world.loc.rwyH + 320;
    const pts = [[-700, -1400], [-700, 1400], [-450, 1900], [0, 2050], [450, 1900], [700, 1400], [700, -1400], [450, -1900], [0, -2050], [-450, -1900]].map(([x, z]) => new THREE.Vector3(x - 600, h, z));
    this.movers.circuit(new THREE.CatmullRomCurve3(pts, true)); this.pattern = { obj: lod, pos: this.movers.at[PLANE], spins: props.slice(0, 1).map((pr) => ({ o: pr.userData.spinner, axis: 2 })) };
    this.pattern.nav = new NavLights(lod, lightLayout(obj, design.parts.map((p, i) => ({ obj: obj.children[i], d: PARTS[p.id], i })), 'plane'), { phase: 0.5 }); // running lights, landing lights on in the circuit
    this.group.addMoving(lod);
  }
  // ---------- helicopter shuttling between town and airport ----------
  buildHeli() {
    const W = this.world, t = W.net.towns[0]; if (!t) return;
    const g = new THREE.Group(), paint = M.paint(0xc8102e), dark = M.darkMetal();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), paint); body.scale.set(1, 1, 1.6); g.add(body);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), M.glass()); glass.rotation.x = -Math.PI / 2.4; glass.position.set(0, 0.2, -1.2); g.add(glass);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 6, 8), paint); boom.rotation.x = Math.PI / 2; boom.position.set(0, 0.3, 4.4); g.add(boom);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.9), paint); fin.position.set(0, 1, 7.2); g.add(fin);
    for (const s2 of [-0.9, 0.9]) { const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 6), dark); skid.rotation.x = Math.PI / 2; skid.position.set(s2, -1.6, 0); g.add(skid); }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // (one draw a material: the body's pieces merged, the rotor's blades too; past HELI_FAR a stand-in of a few hundred
    // triangles instead, one draw, as the circuit's Kestrel has: a draw is the cost on a tablet, #474. Lights stay on.)
    const lod = new FarLOD(HELI_FAR); lod.near.add(mergeByMaterial(g)); lod.far.add(standInMesh(standIn(g.children, g, 0.4), this.world.windowMats[0]));
    const blades = new THREE.Group(); for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 11), dark); b.rotation.y = k * Math.PI / 2; blades.add(b); }
    const rotor = mergeByMaterial(blades); rotor.position.y = 1.7; lod.near.add(rotor);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5.5, 32), M.propDisc()); disc.rotation.x = -Math.PI / 2; disc.position.y = 1.72; lod.near.add(disc);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2, 0.2), dark); tail.position.set(0.3, 1, 7.3); lod.near.add(tail);
    for (const o of [rotor, tail]) o.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    this.group.addMoving(lod);
    const a = new THREE.Vector3(250, W.loc.rwyH, -60), b = t.c.clone().setY(W.sampleGrid(t.c.x, t.c.z));
    this.movers.heli(a, b); this.heli = { obj: lod, pos: this.movers.at[HELI], spins: [{ o: rotor, axis: 1 }, { o: tail, axis: 0 }], nav: new NavLights(lod, heliLamps({ side: 1.45, top: [0, 1.25, 1.2], belly: [0, -1.45, 0.2], tail: [0, 1.05, 7.7], nose: [0, -1.1, -1.9] }), { phase: 0.9 }) };
  }
  update(dt, fx, cam) {
    this.vehicles.update(dt, cam); this.vehicles.K.fly(dt, cam);
    const puffs = this.movers.step(dt, cam), wl = this.world.waterLevel + 0.3; if (puffs && fx) for (let k = 0; k < puffs.length; k += 4) fx.smoke.add(puffs[k], wl, puffs[k + 1], puffs[k + 2], 0.2, puffs[k + 3], 6, 1.5, 5, 0.95, 0.97, 1, 0.5, 0.3, 0); // (the boats' wakes)
    this.heli?.nav.update(dt, { land: this.movers.land }); this.pattern?.nav.update(dt, { land: 1 }); // (the helicopter's searchlight on near the ground)
    if (cam) { this.world.flora.update(cam); this.world.towns.update(dt, this.world.t, fx, cam); }
  }
  dispose() { this.scene.remove(this.group); this.vehicles.dispose(); this.movers.end(); this.birds.geometry.dispose(); this.birds.material.dispose(); }
}
