// Running lights for any vehicle: red (left) / green (right) wingtip position lights, a white tail light, white
// anti-collision strobes (double flash) on the wingtips, red beacons pulsing on top of and under the fuselage, and
// landing lights with a faint beam (plus, for the player's plane at night, a real spot light that throws a pool of
// light on the runway). Helicopters get a searchlight, cars head- and tail-lights.
//
// Where the lamps go is worked out from the assembled model (lightLayout): the outermost points of the wings, the
// rearmost point near the centreline, the top and belly of the body over the wing, the wing's leading edge inboard.
// Every lamp of one vehicle is one THREE.Points draw (all vehicles share one material): additive glow sprites, depth
// tested, with a minimum size in pixels so they stay visible kilometres away like real position lights, and HDR
// brightness that blooms at night but stays a small coloured dot by day.
//
// The emissive lenses planeMaterials.js puts on wingtips and fins are kept as the physical lamp; the sprites here
// are the light coming out of them. The strobe and beacon timing matches theirs (same clock, same rates).
import * as THREE from 'three';
import { smoothstep } from './noise.js';
import { noWorld } from './worldK.js';
import { KeptK } from './keptK.js';
import { lent } from './flightK.js';
import { putIn } from './kernMod.js';

// mode: 0 steady (directional: brightest along dir, dimmer behind), 1 strobe (double flash), 2 beacon (red pulse),
// 3 landing / head light (a beam along dir: dazzling head-on, a soft dot from the side)
const L = { NAV: 0, STROBE: 1, BEACON: 2, LAND: 3 };
const RED = [1, 0.035, 0.02], GREEN = [0.05, 1, 0.32], WHITE = [1, 0.97, 0.92], LAMP = [1, 0.93, 0.8], TAIL = [1, 0.06, 0.03];

// Shared by every vehicle's lamps (and refreshed from the scene in onBeforeRender: no flight code has to drive it).
export const NAV_U = { time: { value: 0 }, night: { value: 0 }, vpH: { value: 720 }, pr: { value: 1 }, fogK: { value: 0 } };


let _mat = null;
function lampMaterial() {
  if (_mat) return _mat;
  _mat = new THREE.ShaderMaterial({ uniforms: NAV_U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  return _mat;
}
// Refresh the shared uniforms from what is being drawn (once a frame is plenty; it is cheap anyway).
const _sz = new THREE.Vector2();
function tick(renderer, scene) {
  NAV_U.time.value = performance.now() / 1000;
  const k = scene?.userData?.nightK;
  NAV_U.night.value = k ?? 1 - smoothstep(0.32, 0.6, scene?.environmentIntensity ?? 1);
  renderer.getDrawingBufferSize(_sz); NAV_U.vpH.value = _sz.y; NAV_U.pr.value = renderer.getPixelRatio();
  NAV_U.fogK.value = scene?.fog?.density ? scene.fog.density * 0.6 : 0;
}

// A faint cone of light in the air in front of a landing light / searchlight (fake volumetric: brightest along the
// axis and near the lamp, soft at the edges, gone where it would be seen end-on).
let _beamGeo = null;
export function beamGeometry() { // unit cone along +z: apex at the origin, 1 long, radius 1 at the far end
  if (_beamGeo) return _beamGeo;
  const g = new THREE.CylinderGeometry(1, 0.02, 1, 20, 1, true);
  // CylinderGeometry: uv.y 1 at the top (+y). Put the apex (top) at the origin and the open end at +z.
  g.translate(0, -0.5, 0); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  return (_beamGeo = g);
}

// ---------------- where the lamps go ----------------
// pts: flat [x, y, z, tag, ...]. Returns the stats of the points passing filter f.
function scan(pts, f) {
  const r = { n: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], sum: [0, 0, 0], at: { min: [], max: [] } };
  for (let i = 0; i < pts.length; i += 4) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2]; if (!f(x, y, z, pts[i + 3])) continue;
    r.n++; const v = [x, y, z];
    for (let k = 0; k < 3; k++) {
      r.sum[k] += v[k];
      if (v[k] < r.min[k]) { r.min[k] = v[k]; r.at.min[k] = [x, y, z, pts[i + 3]]; }
      if (v[k] > r.max[k]) { r.max[k] = v[k]; r.at.max[k] = [x, y, z, pts[i + 3]]; }
    }
  }
  r.mean = r.sum.map((s) => s / Math.max(1, r.n));
  return r;
}

// Lamps for a vehicle built from parts. parts: [{ obj, d (the PARTS def), i (part index) }], all under root.
// kind: 'plane' | 'heli' | 'car' | 'bike' (default: guessed from the parts). Returns [{ mode, pos, dir, color, size, power, part }].
export function lightLayout(built, parts, kind) {
  const wing = [], body = [], all = [], eng = [], to = new Map(); // (each kind's points: flat [x, y, z, part])
  for (const p of parts) {
    const c = p.d?.cat, L = []; if (c === 'wing') L.push(wing); if (c === 'fuselage' || c === 'cockpit') L.push(body);
    if (c === 'wing' || c === 'tail' || c === 'fuselage' || c === 'cockpit' || (c === 'extra' && !p.d.light) || (c === 'bike' && !p.d.gear && !p.d.engine)) L.push(all); // (bike frames: a bike's lamps)
    else if (c === 'engine') L.push(eng);
    if (L.length) to.set(p.i, L);
  }
  const Q = built.shop.soup(built.V), step = Math.max(1, Math.floor(Q.n / 40000)); // (its triangles' corners, but no glass)
  for (let t = 0; t < Q.n; t += step) { if (Q.how[t] & 2) continue; const k = built.parts[Q.node[t]], L = to.get(k); if (L) for (let e = t * 9; e < t * 9 + 9; e += 3) for (const a of L) a.push(Q.p[e], Q.p[e + 1], Q.p[e + 2], k); }
  if (!all.length) return [];
  kind = kind || (parts.some((p) => p.d?.engine?.type === 'rotor') ? 'heli' : parts.some((p) => p.d?.engine?.type === 'drive') && !wing.length ? 'car' : 'plane');
  const A = scan(all, () => true), out = [];
  out.box = new THREE.Box3(new THREE.Vector3(...A.min), new THREE.Vector3(...A.max));
  if (eng.length) { const E = scan(eng, () => true); out.box.expandByPoint(new THREE.Vector3(...E.min)).expandByPoint(new THREE.Vector3(...E.max)); } // (props reach past the nose)
  const B = body.length ? scan(body, () => true) : A;
  const len = A.max[2] - A.min[2], add = (mode, pos, dir, color, size, power, part) => out.push({ mode, pos: new THREE.Vector3(...pos), dir: new THREE.Vector3(...dir).normalize(), color, size, power, part });
  const S = Math.max(1, Math.cbrt((A.max[0] - A.min[0]) * len * (A.max[1] - A.min[1]) / 30)); // ~1 for a light plane, ~3 for an airliner

  if (kind === 'bike') { // a motorbike: one headlight at the front of its nose and a tail light at the back, on the centreline
    const H = A.max[1] - A.min[1], mid = (x) => Math.abs(x - (A.max[0] + A.min[0]) / 2) < 0.12;
    const F = scan(all, (x, y) => mid(x) && y > A.min[1] + H * 0.35), R = scan(all, (x) => mid(x));
    if (F.n) { const p = F.at.min[2]; add(L.LAND, [p[0], p[1], p[2] - 0.03], [0, -0.03, -1], LAMP, 0.7, 6, p[3]); }
    if (R.n) { const p = R.at.max[2]; add(L.NAV, [p[0], p[1], p[2] + 0.03], [0, 0, 1], TAIL, 0.5, 2, p[3]); }
    return out;
  }
  if (kind === 'car') { // head- and tail-lights at the corners of the body
    const hw = (A.max[0] - A.min[0]) / 2, xc = (A.max[0] + A.min[0]) / 2, y = A.min[1] + (A.max[1] - A.min[1]) * 0.45;
    for (const s of [-1, 1]) {
      add(L.LAND, [xc + s * hw * 0.7, y, A.min[2] - 0.05], [0, -0.01, -1], LAMP, 0.9, 7, -1);
      add(L.NAV, [xc + s * hw * 0.7, y + 0.05, A.max[2] + 0.05], [0, 0, 1], TAIL, 0.7, 2.5, -1);
    }
    return out;
  }
  // position lights: the outermost points of the main wings (or of the body when there are no wings)
  const W = wing.length ? wing : body.length ? body : all, WS = scan(W, () => true);
  const span = WS.max[0] - WS.min[0];
  for (const s of [1, -1]) {
    const xe = s > 0 ? WS.max[0] : WS.min[0];
    const tip = scan(W, (x) => (s > 0 ? x > xe - span * 0.03 : x < xe + span * 0.03));
    const part = (s > 0 ? WS.at.max[0] : WS.at.min[0])[3];
    const chord = tip.max[2] - tip.min[2];
    const y = tip.mean[1], z = wing.length ? tip.min[2] + chord * 0.3 : tip.mean[2];
    add(L.NAV, [xe + s * 0.06 * S, y, z], [s, 0, -1.2], s > 0 ? GREEN : RED, 0.9 * S, 4.5, part);
    if (kind === 'plane') add(L.STROBE, [xe + s * 0.04 * S, y, Math.min(tip.max[2], z + chord * 0.35 + 0.1)], [0, 0, -1], WHITE, 1.4 * S, 10, part);
  }
  // tail light: the rearmost point near the centreline
  const cw = Math.max(0.35, (B.max[0] - B.min[0]) * 0.3);
  const T = scan(all, (x) => Math.abs(x) < cw);
  if (T.n) {
    const tail = scan(all, (x, y, z) => Math.abs(x) < cw && z > T.max[2] - 0.12 * S);
    add(L.NAV, [0, tail.mean[1], T.max[2] + 0.06 * S], [0, 0.1, 1], WHITE, 0.45 * S, 1.6, T.at.max[2][3]);
  }
  // beacons on top of and under the body, over the wing (or the middle of the body)
  if (body.length) {
    const zw = wing.length ? WS.mean[2] : B.mean[2], bl = B.max[2] - B.min[2], bw = Math.max(0.15, (B.max[0] - B.min[0]) * 0.18);
    const zr = THREE.MathUtils.clamp(zw + bl * 0.08, B.min[2] + bl * 0.2, B.max[2] - bl * 0.2);
    const win = scan(body, (x, y, z) => Math.abs(x) < bw && Math.abs(z - zr) < Math.max(0.3, bl * 0.06));
    if (win.n) {
      add(L.BEACON, [0, win.max[1] + 0.08 * S, win.at.max[1][2]], [0, 1, 0], RED, 1.4 * S, 6, win.at.max[1][3]);
      out.at(-1).phase = 0;
      add(L.BEACON, [0, win.min[1] - 0.08 * S, win.at.min[1][2]], [0, -1, 0], RED, 1.4 * S, 6, win.at.min[1][3]);
      out.at(-1).phase = 0.56;
    }
  }
  // landing lights: the wing's leading edge a quarter of the way out (or under the nose: helicopters' searchlight)
  if (wing.length && kind === 'plane') {
    for (const s of [1, -1]) {
      const x0 = WS.mean[0] + s * span * 0.16;
      const st = scan(wing, (x) => Math.abs(x - x0) < span * 0.025);
      if (!st.n) continue;
      const le = scan(wing, (x, y, z) => Math.abs(x - x0) < span * 0.025 && z < st.min[2] + 0.06 * S);
      add(L.LAND, [x0, le.mean[1] - 0.04 * S, st.min[2] - 0.05 * S], [0, -0.1, -1], LAMP, 1.3 * S, 7, st.at.min[2][3]);
    }
  } else {
    const nose = scan(B === A ? all : body, (x) => Math.abs(x) < cw), y = nose.min[1] + (nose.max[1] - nose.min[1]) * 0.15;
    const zf = scan(B === A ? all : body, (x, yy) => Math.abs(x) < cw && yy < y + 0.2 * S);
    add(L.LAND, [0, y - 0.05 * S, (zf.n ? zf.min[2] : nose.min[2]) + 0.3 * S], kind === 'heli' ? [0, -0.6, -1] : [0, -0.1, -1], LAMP, 1.3 * S, 7, nose.at.min[2]?.[3] ?? -1);
  }
  return out;
}

// Lamps for a hand-built helicopter (traffic.js): position lights on the cabin sides (side: half-width), red beacons
// on top and underneath, a white tail light and a searchlight under the nose. Positions in the model's frame.
export function heliLamps({ side, top, belly, tail, nose }) {
  const l = (mode, pos, dir, color, size, power, phase = 0) => ({ mode, pos: new THREE.Vector3(...pos), dir: new THREE.Vector3(...dir).normalize(), color, size, power, part: -1, phase });
  return [l(L.NAV, [side, 0, -0.3], [1, 0, -1.2], GREEN, 0.9, 4.5), l(L.NAV, [-side, 0, -0.3], [-1, 0, -1.2], RED, 0.9, 4.5),
    l(L.BEACON, top, [0, 1, 0], RED, 1.4, 6), l(L.BEACON, belly, [0, -1, 0], RED, 1.4, 6, 0.56), l(L.NAV, tail, [0, 0.1, 1], WHITE, 0.45, 1.6),
    l(L.LAND, nose, [0, -0.6, -1], LAMP, 1.3, 7)];
}

// ---------------- the lamps on one vehicle ----------------
// NavLights(root, lights, opts): lights from lightLayout (or hand-made). opts.phase: offsets this vehicle's flash
// timing (traffic shouldn't all blink in step); opts.spot: the landing lights light
// the ground too (the player's vehicle, after dark). Which of them are lit, and how strongly: kern/nightlamps.h Nav
// (S; the landing light and its beams are drawn from there, gfx/layers/lights.js).
const SPOT = 14, RAY = 21, HEAD = 2, RAYS = 8, NUMS = HEAD + SPOT + RAYS * RAY, V3 = (S, o) => ({ get x() { return S.view(NUMS)[o]; }, get y() { return S.view(NUMS)[o + 1]; }, get z() { return S.view(NUMS)[o + 2]; } }); // (Nav: land, shines, the light on the ground (Lamp), its beams (Ray))
const nums = (S, names) => { const out = {}; for (const [k, i] of Object.entries(names)) Object.defineProperty(out, k, { enumerable: true, get: () => S.view(NUMS)[i], set: (v) => { S.view(NUMS)[i] = +v; } }); return out; };
export class NavLights {
  constructor(root, lights, { phase = 0, spot = false, spotPower = 12000, car = false, partAt = (i) => i } = {}) {
    this.root = root; this.lights = lights;
    const n = lights.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), lamp = new Float32Array(n * 4), dir = new Float32Array(n * 3);
    lights.forEach((l, i) => {
      l.pos.toArray(pos, i * 3); l.dir.toArray(dir, i * 3); col.set(l.color, i * 3);
      lamp.set([l.mode, l.size, l.power, (l.phase || 0) + phase], i * 4);
    });
    // beams in front of the landing lights: each in the vehicle's frame, its colour
    const land = lights.map((l, i) => i).filter((i) => lights[i].mode === L.LAND), rays = land.flatMap((i) => { const l = lights[i], Lb = 70 * Math.sqrt(l.size), R = Lb * 0.2; return [0, ...l.color, 0, ...new THREE.Matrix4().compose(l.pos, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), l.dir), new THREE.Vector3(R, R, Lb)).elements]; });
    // the light they throw on the ground: one spot between them, from its place towards what it looks at (both in the vehicle's frame)
    let S = null; if (spot) {
      const c = land.reduce((a, i) => a.add(lights[i].pos), new THREE.Vector3()).divideScalar(Math.max(1, land.length)), d = land.length ? lights[land[0]].dir.clone() : new THREE.Vector3(0, -0.1, -1), color = new THREE.Color(0xfff0d8);
      if (lights.box) c.z = Math.min(c.z, lights.box.min.z - 0.5); // out in front of the nose: it must not light up its own plane
      S = [0, ...c.toArray(), ...c.clone().addScaledVector(d.setY(d.y - 0.03).normalize(), 50).toArray(), 1600, 1.6, 0.3, 0.6, color.r, color.g, color.b];
    }
    if (n > 24 || land.length > RAYS) throw new Error('more lamps than kern/nightlamps.h Nav has room for');
    const K = noWorld(), E = K.E, put = (A) => putIn(E, A, E.aalloc); this.S = new KeptK(K, E.nvSize()); E.areset();
    E.nvNew(this.S.p, put(Int32Array.from(lights.flatMap((l) => [l.mode, l.part >= 0 ? partAt(l.part) : -1]))), n, put(Int32Array.from(land)), put(Float64Array.from(rays)), land.length, S ? put(Float64Array.from(S)) : 0, spotPower, car ? 1 : 0); this.on = this.lit();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('lamp', new THREE.BufferAttribute(lamp, 4)); g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('on', new THREE.BufferAttribute(this.on, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // never culled (the lamps outshine the model's bounds)
    this.points = new THREE.Points(g, lampMaterial());
    this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.onBeforeRender = tick;
    root.add(this.points);
    // (their numbers there, for the tools and tests that look at them or set them)
    this.beams = land.map((_, k) => { const o = HEAD + SPOT + k * RAY, b = nums(this.S, { k: o + 4, visible: o }); Object.defineProperty(b, 'm', { get: () => new THREE.Matrix4().fromArray(this.S.view(NUMS), o + 5) }); Object.defineProperty(b, 'col', { get: () => new THREE.Color().fromArray(this.S.view(NUMS), o + 1) }); return b; });
    this.spot = spot ? Object.assign(nums(this.S, { intensity: HEAD, distance: HEAD + 7, decay: HEAD + 8, angle: HEAD + 9, penumbra: HEAD + 10 }), { pos: V3(this.S, HEAD + 1), at: V3(this.S, HEAD + 4) }) : null;
    if (spot) Object.defineProperty(this.spot, 'color', { get: () => { const o = HEAD + 11, N = this.S.view(NUMS); return { r: N[o], g: N[o + 1], b: N[o + 2], setRGB: (r, g_, b) => this.S.view(NUMS).set([r, g_, b], o) }; } });
  }
  get land() { return this.S.view(NUMS)[0]; } set land(v) { this.S.view(NUMS)[0] = v; }
  get shines() { return this.S.view(NUMS)[1] !== 0; } // (a beam, or the light on the ground)
  lit() { const { E, p } = this.S; return new Float32Array(E.memory.buffer, E.nvOn(p) >>> 0, this.lights.length).slice(); }
  // which lamps are on has changed: told the points
  told(is) { if (!is) return; this.on.set(this.lit()); this.points.geometry.attributes.on.needsUpdate = true; }
  // land: 0..1 landing lights; dead: all off; night: 0..1 (for the spot and beams)
  update(dt, { land = NaN, dead = false, night = NAV_U.night.value } = {}) { const { E, p } = this.S; this.told(E.nvFrame(p, dt, land, dead ? 1 : 0, night, NAV_U.fogK.value)); }
  dispose() {
    this.root.remove(this.points); this.points.geometry.dispose(); this.S.end();
  }
}

// ---------------- hooks ----------------
// The lamps for an Aircraft (the player's, or another player's). spot: give it a real landing light (night flights).
export function aircraftLights(ac, { spot = false, phase = 0 } = {}) {
  const parts = ac.parts;
  const kind = ac.isHeli ? 'heli' : ac.isBike ? 'bike' : ac.isCar && !parts.some((p) => p.d.cat === 'wing') ? 'car' : 'plane';
  const lights = ac.built ? lightLayout(ac.built, parts, kind) : [], car = kind === 'car' || kind === 'bike';
  // (low lamps light the ground close by: a car's headlights and a helicopter's searchlight are much weaker than an airliner's)
  const nl = new NavLights(ac.root, lights, { phase, spot, car, partAt: (i) => parts.findIndex((p) => p.i === i), spotPower: car ? 900 : kind === 'heli' ? 1500 : 12000 });
  nl.ac = ac; nl.kind = kind;
  return nl;
}
// Per frame for an Aircraft: landing lights on with the gear down (retractable gear) or low (below ~300 m), headlights
// on a car after dark; everything off on a wreck. env: its World (env.world)
export function updateAircraftLights(nl, dt, env) {
  if (!nl?.ac || !env?.world) return; const S = nl.S.in(env.world); nl.told(lent(nl.ac, S.K, (d, n) => S.E.nvFly(S.p, d, n, dt, NAV_U.night.value, NAV_U.fogK.value)));
}
