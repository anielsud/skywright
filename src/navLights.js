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
// Lamps for a vehicle built from parts (kern/build/lamps.h). parts: [{ d (the PARTS def), i (part index) }]. kind: 'plane' | 'heli' | 'car' | 'bike' (default: guessed
// from the parts). Returns [{ mode, pos, dir, color, size, power, part }], .box round the points they were placed by.
const KINDS = ['plane', 'heli', 'car', 'bike'], COLORS = [RED, GREEN, WHITE, LAMP, TAIL];
export function lightLayout(built, parts, kind) {
  const flags = new Uint8Array(parts.reduce((m, p) => Math.max(m, p.i + 1), 0)); // (what each part's points count in: LAMP_*)
  for (const p of parts) {
    const c = p.d?.cat, e = p.d?.engine?.type, all = c === 'wing' || c === 'tail' || c === 'fuselage' || c === 'cockpit' || (c === 'extra' && !p.d.light) || (c === 'bike' && !p.d.gear && !p.d.engine); // (bike frames: a bike's lamps)
    flags[p.i] = (c === 'wing' ? 1 : 0) | (c === 'fuselage' || c === 'cockpit' ? 2 : 0) | (all ? 4 : c === 'engine' ? 8 : 0) | (e === 'rotor' ? 16 : 0) | (e === 'drive' ? 32 : 0);
  }
  const L = built.shop.lamps(built.V, flags, KINDS.indexOf(kind)), out = [], V = (o) => new THREE.Vector3(L[o], L[o + 1], L[o + 2]);
  if (!L[1]) return out;
  out.box = new THREE.Box3(V(2), V(5));
  for (let o = 8; o < L.length; o += 12) { const l = { mode: L[o], pos: V(o + 1), dir: V(o + 4), color: COLORS[L[o + 7]], size: L[o + 8], power: L[o + 9], part: L[o + 10] }; if (L[o + 11] === L[o + 11]) l.phase = L[o + 11]; out.push(l); }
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
    const land = lights.map((l, i) => i).filter((i) => lights[i].mode === L.LAND);
    if (n > 24 || land.length > RAYS) throw new Error('more lamps than kern/nightlamps.h Nav has room for');
    // (the beams in front of the landing lights and the light they throw on the ground: placed there, kern/nightlamps.h nvNew)
    const K = noWorld(), E = K.E, color = new THREE.Color(0xfff0d8); this.S = new KeptK(K, E.nvSize()); E.areset();
    E.nvNew(this.S.p, putIn(E, Float64Array.from(lights.flatMap((l) => [l.mode, l.part >= 0 ? partAt(l.part) : -1, l.pos.x, l.pos.y, l.pos.z, l.dir.x, l.dir.y, l.dir.z, l.size, ...l.color])), E.aalloc), n, spot ? 1 : 0, lights.box ? lights.box.min.z : NaN, color.r, color.g, color.b, spotPower, car ? 1 : 0); this.on = this.lit();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('lamp', new THREE.BufferAttribute(lamp, 4)); g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('on', new THREE.BufferAttribute(this.on, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // never culled (the lamps outshine the model's bounds)
    this.points = new THREE.Points(g, lampMaterial());
    this.points.userData.nav = this; this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.onBeforeRender = tick;
    root.add(this.points);
    // (their numbers there, for the tools and tests that look at them or set them)
    this.beams = land.map((_, k) => { const o = HEAD + SPOT + k * RAY, b = nums(this.S, { k: o + 4, visible: o }); Object.defineProperty(b, 'm', { get: () => new THREE.Matrix4().fromArray(this.S.view(NUMS), o + 5) }); Object.defineProperty(b, 'col', { get: () => new THREE.Color().fromArray(this.S.view(NUMS), o + 1) }); return b; });
    this.spot = spot ? Object.assign(nums(this.S, { intensity: HEAD, distance: HEAD + 7, decay: HEAD + 8, angle: HEAD + 9, penumbra: HEAD + 10 }), { pos: V3(this.S, HEAD + 1), at: V3(this.S, HEAD + 4) }) : null;
    if (spot) Object.defineProperty(this.spot, 'color', { get: () => { const o = HEAD + 11, N = this.S.view(NUMS); return { r: N[o], g: N[o + 1], b: N[o + 2], setRGB: (r, g_, b) => this.S.view(NUMS).set([r, g_, b], o) }; } });
  }
  get land() { return this.S.view(NUMS)[0]; } set land(v) { this.S.view(NUMS)[0] = v; }
  get shines() { return this.S.view(NUMS)[1] !== 0; } // (a beam, or the light on the ground)
  // where they are said in the module (n of them): what draws them reads them there (gfx/layers/vehicleShow.js)
  get litAt() { const { E, p } = this.S; if (this.of !== p) { this.of = p; this.where = E.nvOn(p) >>> 0; } return this.where; }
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
