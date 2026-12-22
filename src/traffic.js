// Living world: cars on the road, bird flocks, hot-air balloons, boats and a pattern-flying light aircraft.
import * as THREE from 'three';
import { PARTS } from './parts.js';
import { partMatrix } from './design.js';
import { mulberry32, clamp } from './noise.js';
import { M, glowTexture } from './materials.js';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import { Vehicles } from './vehicles.js';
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

function colored(geo, c) { const g = geo.index ? geo.toNonIndexed() : geo; const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }

const BIRD_FAR = 2000; // (m: past it a flock isn't steered bird by bird nor drawn: Traffic.updateBirds)
const BOAT_FAR = 1500; // (m: past it a boat goes on round its circle 4 times a second, no wake: Traffic.updateBoats)
export class Traffic {
  constructor(scene, world, presets) {
    this.scene = scene; this.world = world; this.group = new THREE.Group(); scene.add(this.group);
    this.r = mulberry32(world.loc.seed + 5);
    this.vehicles = new Vehicles(scene, world); this.buildBirds(); this.buildHeli();
    if (world.loc.balloons) this.buildBalloons();
    if (world.loc.boats) this.buildBoats();
    this.buildPatternPlane(presets);
  }
  // ---------- birds ----------
  buildBirds() {
    const g = new THREE.BufferGeometry();
    const v = [0, 0, -0.25, 0, 0, 0.3, -1.1, 1, 0.1, 0, 0, -0.25, 1.1, 1, 0.1, 0, 0, 0.3, 0, 0, -0.35, 0, 0.05, 0.35, 0, -0.1, 0.4];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    const n = 140;
    this.birdMesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x2a2a2a, side: THREE.DoubleSide, roughness: 1 }), n);
    this.birdMesh.frustumCulled = false;
    this.flocks = [];
    const W = this.world;
    for (let f = 0; f < 7; f++) {
      const cx = (this.r() - 0.5) * 7000, cz = (this.r() - 0.5) * 7000;
      const gh = Math.max(W.heightAt(cx, cz), W.waterLevel);
      const flock = { c: new THREE.Vector3(cx, gh + 60 + this.r() * 220, cz), birds: [], heading: this.r() * 6.28, t: this.r() * 100, seagull: W.loc.id === 'islands' };
      for (let b = 0; b < 20; b++) flock.birds.push({ p: flock.c.clone().add(new THREE.Vector3((this.r() - 0.5) * 30, (this.r() - 0.5) * 10, (this.r() - 0.5) * 30)), v: new THREE.Vector3(), phase: this.r() * 6.28, alive: true });
      this.flocks.push(flock);
    }
    this.group.add(this.birdMesh);
  }
  updateBirds(dt, cam) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    let k = 0;
    for (const f of this.flocks) {
      f.t += dt; f.heading += Math.sin(f.t * 0.13) * dt * 0.25;
      const target = f.c.clone().add(new THREE.Vector3(Math.cos(f.heading), Math.sin(f.t * 0.3) * 0.2, Math.sin(f.heading)).multiplyScalar(14 * dt));
      // (#469: a flock past BIRD_FAR, its birds well under a pixel: they go along with its middle as they are, not
      // steered one by one, nor drawn)
      if (cam && (f.c.x - cam.x) ** 2 + (f.c.z - cam.z) ** 2 > BIRD_FAR * BIRD_FAR) { const dx = target.x - f.c.x, dy = target.y - f.c.y, dz = target.z - f.c.z; for (const b of f.birds) { b.p.x += dx; b.p.y += dy; b.p.z += dz; } f.c.copy(target); if (f.c.length() > 9000) f.heading += Math.PI; continue; }
      f.c.copy(target);
      if (f.c.length() > 9000) f.heading += Math.PI;
      for (const b of f.birds) {
        if (!b.alive) continue;
        const toC = f.c.clone().sub(b.p);
        b.v.addScaledVector(toC, dt * 0.6).add(new THREE.Vector3(Math.cos(f.heading), 0, Math.sin(f.heading)).multiplyScalar(dt * 6));
        b.v.multiplyScalar(1 - dt * 0.6);
        if (b.v.length() > 16) b.v.setLength(16);
        b.p.addScaledVector(b.v, dt);
        b.phase += dt * (b.v.y > 0 ? 14 : 8);
        q.setFromUnitVectors(new THREE.Vector3(0, 0, -1), b.v.clone().normalize());
        const flap = Math.sin(b.phase);
        s.set(f.seagull ? 1.3 : 0.7, flap * (f.seagull ? 1.0 : 0.6), f.seagull ? 1.2 : 0.7);
        m.compose(b.p, q, s); this.birdMesh.setMatrixAt(k++, m);
      }
    }
    this.birdMesh.count = k; this.birdMesh.instanceMatrix.needsUpdate = true;
    this.birdMesh.material.color.setHex(this.flocks[0]?.seagull ? 0xe8e8e8 : 0x2a2a2a);
  }
  birdStrikes(pos, radius) {
    const hits = [];
    for (const f of this.flocks) {
      if (f.c.distanceToSquared(pos) > (radius + 60) ** 2) continue;
      for (const b of f.birds) if (b.alive && b.p.distanceToSquared(pos) < radius * radius) { b.alive = false; hits.push(b.p.clone()); }
    }
    return hits;
  }
  // ---------- balloons ----------
  buildBalloons() {
    this.balloons = [];
    const prof = []; for (let i = 0; i <= 16; i++) { const t = i / 16; const a = t * Math.PI; prof.push(new THREE.Vector2(Math.sin(a) * (t < 0.8 ? 9 : 9 * (1 - (t - 0.8) * 3.5)) + 0.6, -Math.cos(a) * 11)); }
    prof[0].x = 1.5; prof.reverse();
    const env = new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(Math.max(0.01, p.x), p.y)), 24);
    const palettes = [[0xc8102e, 0xf2b705], [0x1d4e89, 0xf2f2ee], [0x2e6b3f, 0xe8601c], [0x7b2d8b, 0x6fb7e9], [0xf2b705, 0x1b2a41]];
    for (let i = 0; i < 6; i++) {
      const pal = palettes[i % palettes.length];
      const g = env.clone(); const pos = g.attributes.position; const col = new Float32Array(pos.count * 3); const c1 = new THREE.Color(pal[0]), c2 = new THREE.Color(pal[1]);
      for (let v = 0; v < pos.count; v++) { const ang = Math.atan2(pos.getZ(v), pos.getX(v)); const c = Math.floor((ang + Math.PI) / (Math.PI * 2) * 12) % 2 ? c1 : c2; col.set([c.r, c.g, c.b], v * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      let b = new THREE.Group();
      const em = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); em.position.y = 16; b.add(em);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), new THREE.MeshStandardMaterial({ color: 0x7a5a36, roughness: 1 })); b.add(basket);
      const burner = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), M.light(0xffa040).clone()); burner.position.y = 3; b.add(burner);
      for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 4.5), M.black()); r.position.set(x * 1.5, 2.6, z * 1.5); b.add(r); }
      b.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      const bm = mergeByMaterial(b, (o) => o === burner); bm.add(burner); b = bm;
      const x = (this.r() - 0.5) * 6000, z = (this.r() - 0.5) * 6000;
      b.position.set(x, Math.max(this.world.heightAt(x, z), 0) + 250 + this.r() * 500, z);
      b.userData = { burner, t: this.r() * 10, base: b.position.y };
      this.group.add(b); this.balloons.push(b);
    }
  }
  updateBalloons(dt) {
    for (const b of this.balloons) {
      b.userData.t += dt;
      b.position.addScaledVector(this.world.windBase, dt * 0.6);
      b.position.y = b.userData.base + Math.sin(b.userData.t * 0.1) * 30;
      b.rotation.y += dt * 0.02;
      b.userData.burner.visible = Math.sin(b.userData.t * 0.8) > 0.6;
      if (b.position.length() > 9000) b.position.multiplyScalar(-0.9);
    }
  }
  // ---------- boats ----------
  buildBoats() {
    this.boats = [];
    const hull = new THREE.LatheGeometry([new THREE.Vector2(0.01, -5), new THREE.Vector2(1.6, -3), new THREE.Vector2(1.9, 0), new THREE.Vector2(1.7, 4), new THREE.Vector2(0.01, 5)], 12);
    hull.scale(1, 0.25, 1); hull.rotateX(Math.PI / 2); hull.scale(1, 1, 1);
    // (all the boats one batch, their paint as vertex colours, and the sails one instanced mesh: 2 draws, not 3-5 a boat,
    // #474. Each boat stays a Group, empty, that its batch instance follows: updateBoats)
    const part = (g, col, f) => { f(g); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([c.r, c.g, c.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const shape = (cab, mast) => mergeGeometries([
      part(new THREE.BoxGeometry(3.4, 1.4, 10), 0xf2f2ee, (g) => g.translate(0, 0.4, 0)),
      part(new THREE.ConeGeometry(1.7, 3, 4), 0xf2f2ee, (g) => { g.scale(1, 1, 0.45); g.rotateY(Math.PI / 4); g.rotateX(-Math.PI / 2); g.translate(0, 0.4, -6.4); }),
      part(new THREE.BoxGeometry(2.6, 1.6, 3.5), cab, (g) => g.translate(0, 1.8, 0.8)),
      ...(mast ? [part(new THREE.CylinderGeometry(0.08, 0.1, 12), 0xdddddd, (g) => g.translate(0, 7, 0))] : []),
    ]);
    const paint = M.paint(0xffffff).clone(); paint.vertexColors = true; // (its own: a material shared with plain meshes switches programs every draw, materialMerge.js)
    const shapes = new Map(), batch = (this.boatBatch = new THREE.BatchedMesh(8, 8 * 200, 8 * 400, paint)); batch.castShadow = true; batch.frustumCulled = false; batch.perObjectFrustumCulled = false; // (8 small boats: all drawn, the batch's draw list rebuilt only when one shows or hides, not each frame, #474)
    const sails = (this.boatSails = new THREE.InstancedMesh(new THREE.PlaneGeometry(5, 10).rotateY(Math.PI / 2).translate(0, 7, 1.5), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 3)); sails.castShadow = true; sails.count = 0; sails.frustumCulled = false;
    for (let i = 0; i < 8; i++) {
      let x, z, tries = 0;
      do { x = (this.r() - 0.5) * 12000; z = (this.r() - 0.5) * 12000; tries++; } while ((this.world.heightAt(x, z) > -8 || this.world.waterParks?.inside(x, z, 700)) && tries < 200); // (their circles keep clear of the water park)
      const b = new THREE.Group(), cab = i % 2 ? 0x1d4e89 : 0xc8102e, mast = i % 3 === 0, key = cab + '|' + mast;
      if (!shapes.has(key)) shapes.set(key, batch.addGeometry(shape(cab, mast)));
      b.position.set(x, this.world.waterLevel, z);
      b.userData = { c: new THREE.Vector3(x, 0, z), r: 150 + this.r() * 300, a: this.r() * 6.28, sp: (0.02 + this.r() * 0.03) * (this.r() < 0.5 ? 1 : -1), id: batch.addInstance(shapes.get(key)), sail: mast ? sails.count++ : -1 };
      this.group.add(b); this.boats.push(b); this.placeBoat(b);
    }
    this.group.add(batch, sails);
  }
  placeBoat(b) { // (its batch instance and sail where the Group is)
    b.updateMatrix(); this.boatBatch.setMatrixAt(b.userData.id, b.matrix);
    if (b.userData.sail >= 0) { this.boatSails.setMatrixAt(b.userData.sail, b.matrix); this.boatSails.instanceMatrix.needsUpdate = true; }
  }
  updateBoats(dt, fx, cam) {
    for (const b of this.boats) {
      const u = b.userData;
      // (#469: past BOAT_FAR from the camera a boat only goes on round its circle (a few metres a frame at most, under a
      // pixel there): no wake, no bob, and the shore looked for 4 times a second)
      const far = cam && (b.position.x - cam.x) ** 2 + (b.position.z - cam.z) ** 2 > BOAT_FAR * BOAT_FAR;
      let bdt = dt; if (far) { u.acc = (u.acc || 0) + dt; if (u.acc < 0.25) continue; bdt = u.acc; } u.acc = 0;
      u.a += u.sp * bdt;
      const nx = u.c.x + Math.cos(u.a) * u.r, nz = u.c.z + Math.sin(u.a) * u.r;
      if (this.world.heightAt(nx, nz) > -3) { u.sp *= -1; continue; }
      const d = new THREE.Vector3(nx - b.position.x, 0, nz - b.position.z);
      b.position.set(nx, this.world.waterLevel + Math.sin(performance.now() / 700 + u.a) * 0.15, nz);
      if (d.lengthSq() > 1e-6) b.rotation.y = Math.atan2(-d.x, -d.z);
      b.rotation.z = Math.sin(performance.now() / 900 + u.r) * 0.04;
      this.placeBoat(b);
      if (fx && !far && Math.random() < 0.5) { const back = new THREE.Vector3(0, 0, 5).applyEuler(b.rotation).add(b.position); fx.smoke.add(back.x, this.world.waterLevel + 0.3, back.z, (Math.random() - 0.5), 0.2, (Math.random() - 0.5), 6, 1.5, 5, 0.95, 0.97, 1, 0.5, 0.3, 0); }
    }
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
    this.pattern = { obj: lod, curve: new THREE.CatmullRomCurve3(pts, true), t: 0, speed: 52 };
    this.pattern.len = this.pattern.curve.getLength();
    this.pattern.nav = new NavLights(lod, lightLayout(obj, design.parts.map((p, i) => ({ obj: obj.children[i], d: PARTS[p.id], i })), 'plane'), { phase: 0.5 }); // running lights, landing lights on in the circuit
    this.group.add(lod);
  }
  updatePattern(dt) {
    const P = this.pattern; if (!P) return;
    P.t = (P.t + (P.speed * dt) / P.len) % 1;
    const p = P.curve.getPointAt(P.t), ahead = P.curve.getPointAt((P.t + 0.004) % 1), ahead2 = P.curve.getPointAt((P.t + 0.012) % 1);
    const fwd = ahead.clone().sub(p).normalize();
    const turn = new THREE.Vector3().crossVectors(fwd, ahead2.clone().sub(ahead).normalize()).y;
    P.obj.position.copy(p);
    P.obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), fwd);
    P.obj.rotateZ(clamp(turn * 25, -0.6, 0.6));
    for (const pr of P.obj.userData.props) pr.userData.spinner.rotation.z += dt * 120;
    P.nav.update(dt, { land: 1 });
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
    this.group.add(lod);
    const a = new THREE.Vector3(250, W.loc.rwyH, -60), b = t.c.clone().setY(W.sampleGrid(t.c.x, t.c.z));
    this.heli = { g: lod, rotor, tail, a, b, t: 0, phase: 0, nav: new NavLights(lod, heliLamps({ side: 1.45, top: [0, 1.25, 1.2], belly: [0, -1.45, 0.2], tail: [0, 1.05, 7.7], nose: [0, -1.1, -1.9] }), { phase: 0.9 }) };
  }
  updateHeli(dt) {
    const H = this.heli; if (!H) return;
    H.t += dt; const cycle = 120, u = (H.t % cycle) / cycle; // hover-climb-cruise-descend-sit, both ways
    const leg = u < 0.5 ? u * 2 : (u - 0.5) * 2, from = u < 0.5 ? H.a : H.b, to = u < 0.5 ? H.b : H.a;
    const k = Math.min(1, Math.max(0, (leg - 0.15) / 0.7)), e = k * k * (3 - 2 * k);
    const p = from.clone().lerp(to, e); const lift = Math.sin(Math.min(1, Math.max(0, (leg - 0.05) / 0.9)) * Math.PI);
    p.y = Math.max(this.world.sampleGrid(p.x, p.z), from.y + (to.y - from.y) * e) + 2 + lift * 160;
    const dir = to.clone().sub(from).setY(0).normalize();
    H.g.position.copy(p); H.g.rotation.set(0, Math.atan2(-dir.x, -dir.z), 0); H.g.rotateX(-0.15 * Math.sin(k * Math.PI));
    H.rotor.rotation.y += dt * (leg > 0.03 && leg < 0.97 ? 30 : 6); H.tail.rotation.x += dt * 50;
    H.nav.update(dt, { land: p.y - this.world.sampleGrid(p.x, p.z) < 250 ? 1 : 0 }); // searchlight on near the ground
  }
  update(dt, fx, cam) {
    this.vehicles.update(dt, cam); this.updateBirds(dt, cam); this.updateHeli(dt);
    if (cam) { this.world.flora.update(cam); this.world.towns.update(dt, this.world.t, fx, cam); }
    if (this.balloons) this.updateBalloons(dt);
    if (this.boats) this.updateBoats(dt, fx, cam);
    this.updatePattern(dt);
  }
  dispose() { this.scene.remove(this.group); this.vehicles.dispose(); }
}
