// The World's things the old layers drew: what src/world.js, src/shaders.js, src/space.js and src/layout/runtime.js had when the sky, clouds, water and weather were
// JavaScript, built and moved as they did it, round a World of now (oldWorld(W) reads through to W for the rest: its places, the camera's), under the old weather (weather.js).
import * as THREE from 'three';
import { FOG, PLANET, weather } from './weather.js';
import { cloudNoiseTexture } from './pictures.js';
import { Place } from '../../../../src/place.js';
import { placeLook } from '../../../../src/placeLook.js';
import { shoreJS } from '../place/world.js';
import { mulberry32 } from '../../../../src/noise.js';
import { Streams } from './streams.js';
import { Waterfalls } from './waterfalls.js';

// the layout's cliff detail's lift at (x, z), as it was in layout/cliff.js: the falls and streams sit on the walls drawn
export function cliffSampler(cl) {
  if (!cl) return null;
  let { sub, sp, f, x0, z0, K, D, q, n } = cl; if (!K.length) { const b = noWorld().E.memory.buffer; K = new Int32Array(b, K, n * 2).slice(); D = new Int16Array(b, D, n * sub * sub).slice(); } /* (where the place's lie: src/storedK.js CliffFile) */ const cell = new Map(); for (let c = 0; c < n; c++) cell.set(K[c * 2] * 1e5 + K[c * 2 + 1], c);
  const at = (I, J) => { const c = cell.get(Math.floor(I / sub) * 1e5 + Math.floor(J / sub)); return c === undefined ? 0 : D[c * sub * sub + (J - Math.floor(J / sub) * sub) * sub + (I - Math.floor(I / sub) * sub)] * q; };
  return (x, z) => { const fi = (x - x0) / f, fj = (z - z0) / f, I = Math.floor(fi), J = Math.floor(fj), u = fi - I, v = fj - J;
    return (at(I, J) * (1 - u) + at(I + 1, J) * u) * (1 - v) + (at(I, J + 1) * (1 - u) + at(I + 1, J + 1) * u) * v; };
}
import { Fits } from './atmosphere.js';
import { noWorld } from '../../../../src/worldK.js';
import { lakesOf as lakeArrays } from '../place/laid.js';

function waterGrid() {
  const c = [0]; for (let x = 200; x <= 1200; x += 200) c.push(x); while (c[c.length - 1] < 150000) c.push(Math.min(150000, c[c.length - 1] * 1.35));
  const t = [...c.slice(1).reverse().map((v) => -v), ...c], N = t.length - 1, g = new THREE.PlaneGeometry(1, 1, N, N), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { P.setX(i, t[i % (N + 1)]); P.setY(i, -t[Math.floor(i / (N + 1))]); }
  g.computeBoundingSphere(); return g;
}
const waterMaterial = (U, o) => { const m = new THREE.MeshBasicMaterial(); m.uniforms = U; m.defines = { ...(o.shore ? { WATER_SHORE: '' } : {}), ...(o.vdepth ? { WATER_VDEPTH: '' } : {}), WATER_LITE: '', ...(U.reef.value > 0 ? { WATER_REEF: '' } : {}) }; m.userData.U = U; return m; };
const wetGeo = ({ parts }) => { // (a chunk's arrays, or a block's: its chunks' laid end to end)
  const g = new THREE.BufferGeometry(), I = []; let v = 0; for (const w of parts) { for (const i of w.idx) I.push(i + v); v += w.dep.length; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(parts.flatMap((w) => [...w.pos])), 3)); g.setAttribute('aDepth', new THREE.BufferAttribute(new Float32Array(parts.flatMap((w) => [...w.dep])), 1)); g.setIndex(I); return g;
};
export const DROPS = 5000;
export function oldWorld(W, seeds = { rain: 1, snow: 2 }) {
  const B = weather(W, 5), O = Object.create(B), own = (o) => { for (const k in o) Object.defineProperty(O, k, { value: o[k], writable: true, configurable: true }); };
  // the water: one set of uniforms, the plane, the shore's squares, the layout's chunks and blocks, the lakes
  const U = { ...B.waterU, ...FOG }, group = new Place('world'), water = new THREE.Mesh(waterGrid(), waterMaterial(U, {})), shore = new Place('shore water'); water.rotation.x = -Math.PI / 2; group.addMoving(water); group.add(shore);
  { const R = W.hR, st = W.hStep, S = shoreJS(W.Hh, R, st, -W.half, W.waterLevel, Math.max(1, Math.round(12000 / st))), P = new THREE.BufferAttribute(S.P, 3), mat = waterMaterial(U, { shore: true });
    for (const { index } of S.chunks) { const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setIndex(new THREE.BufferAttribute(index, 1)); shore.add(new THREE.Mesh(g, mat)); } }
  const L = W.layout, lay = L && { U: L.U, group: new Place('layout'), cliffGroup: new Place('layoutCliff'), waterVer: 0 }, wet = new Map(), wetMat = waterMaterial(U, { shore: true, vdepth: true }); if (lay) group.add(lay.group, lay.cliffGroup);
  const towns = W.towns && Object.create(W.towns); let lakesOf = null; const townsGroup = new Place('towns'); group.add(townsGroup); if (towns) Object.defineProperties(towns, { lakes: { value: undefined, writable: true }, group: { value: townsGroup } });
  // the sky, the decks, the sheet
  const sky = { get visible() { return B.sky.visible; }, geometry: new THREE.SphereGeometry(1000, 96, 48), u: B.sky.u }, deckOf = (d) => ({ get visible() { return d.visible; }, get order() { return d.order; }, get x() { return d.x; }, get y() { return d.y; }, get z() { return d.z; }, u: { ...d.u, noiseTex: { value: cloudNoiseTexture() }, sunDir: { get value() { return B.sunDir; } }, fogColor: { value: new THREE.Color() }, ...FOG } });
  const s = B.space.sheet, sheet = { get visible() { return s.visible; }, get x() { return s.x; }, get y() { return s.y; }, get z() { return s.z; }, get size() { return s.size; }, u: { noiseTex: { value: cloudNoiseTexture() }, off: PLANET.cloudOff, cov: PLANET.cloudCov, alpha: { get value() { return s.alpha; } }, sunDir: { get value() { return B.sunDir; } }, sunLight: PLANET.sunLight, planetAmb: PLANET.planetAmb } };
  const atmo = B.atmo, F = new Fits(); for (const k of ['takeRows', 'fitRing', 'fitGround']) atmo[k] = F[k].bind(atmo); atmo.ring = null;
  // the drops: a line's two ends, a flake
  const drops = (seed) => { const r = mulberry32(seed), d = new Float32Array(DROPS * 3); for (let i = 0; i < DROPS; i++) { d[i * 3] = (r() - 0.5) * 120; d[i * 3 + 1] = (r() - 0.5) * 80; d[i * 3 + 2] = (r() - 0.5) * 120; } return d; }, dr = { rain: drops(seeds.rain), snow: drops(seeds.snow) };
  const see = (o, more) => Object.defineProperty({ ver: 0, ...more }, 'visible', { get: () => o.visible }), rain = see(B.rain, { pos: new Float32Array(DROPS * 6), color: new THREE.Color(0xaab4c0), opacity: 0.35 }), snow = see(B.snow, { pos: new Float32Array(DROPS * 3), color: new THREE.Color(0xffffff), opacity: 1, size: 0.25, map: W.snow.map });
  const keep = (d, i, a) => { const lim = a === 1 ? 40 : 60; if (d[i * 3 + a] < -lim) d[i * 3 + a] += lim * 2; else if (d[i * 3 + a] > lim) d[i * 3 + a] -= lim * 2; };
  const fall = (dt, cam, camVel) => {
    const w = B.W, wind = B.windBase, n = DROPS;
    if (rain.visible) {
      const d = dr.rain, P = rain.pos, f = new THREE.Vector3(wind.x, -14, wind.z), rel = f.clone().sub(camVel).multiplyScalar(0.025), count = (rain.count = Math.floor(n * Math.min(1, w.rain * 0.7)));
      for (let i = 0; i < n; i++) { d[i * 3] += (f.x - camVel.x) * dt; d[i * 3 + 1] += (f.y - camVel.y) * dt; d[i * 3 + 2] += (f.z - camVel.z) * dt; for (let a = 0; a < 3; a++) keep(d, i, a);
        const x = cam.position.x + d[i * 3], y = cam.position.y + d[i * 3 + 1], z = cam.position.z + d[i * 3 + 2], o = i * 6; if (i >= count) { P.fill(0, o, o + 6); continue; } P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = x - rel.x * 1.5; P[o + 4] = y - rel.y * 1.5; P[o + 5] = z - rel.z * 1.5; }
      rain.ver++; rain.color.copy(B.fogColor).multiplyScalar(1.15);
    }
    if (snow.visible) {
      const d = dr.snow, P = snow.pos;
      for (let i = 0; i < n; i++) { d[i * 3] += (wind.x + Math.sin(W.t + i) * 0.8 - camVel.x) * dt; d[i * 3 + 1] += (-1.5 - camVel.y) * dt; d[i * 3 + 2] += (wind.z + Math.cos(W.t * 0.7 + i) * 0.8 - camVel.z) * dt; for (let a = 0; a < 3; a++) keep(d, i, a);
        P[i * 3] = cam.position.x + d[i * 3]; P[i * 3 + 1] = cam.position.y + d[i * 3 + 1]; P[i * 3 + 2] = cam.position.z + d[i * 3 + 2]; }
      snow.ver++;
    }
  };
  // the streams and falls: built where they stand in the World, in a group of their own
  const place = Object.assign(Object.create(W), { group, cliffLift: W.layout?.clv ? cliffSampler(W.layout.cl) : null }), look = placeLook(W.loc.id), streams = W.streams ? new Streams(place, W.real.osm.streams, look.streams) : null, falls = W.falls ? new Waterfalls(place, look.falls) : null;
  own({ group, waterMat: { userData: { U }, uniforms: U }, water, shoreWater: shore, layout: lay || null, towns, sky, deck: deckOf(B.deck), deck2: deckOf(B.deck2), space: { sheet }, atmo, clouds: B.clouds, rain, snow, streams, falls, applied: 0, applyLighting() { O.applied++; B.applyLighting(); if (B.space.active) B.space.update(O.eye, 0); /* (up high the light was the ground's again till the next step) */ } });
  // the pieces that came and went (they arrive between frames too)
  O.wet = new Map(); /* (the layout's: key -> { parts, cliff }) */
  O.streamed = () => {
    if (rain.visible) rain.color.copy(B.fogColor).multiplyScalar(1.15); // (it was a frame behind when the sky's colours had just been read back)
    if (lay) { lay.group.visible = L.group.visible; lay.cliffGroup.visible = L.cliffGroup.visible; let ch = false; for (const [k, m] of wet) if (O.wet.get(k) !== m.of) { m.removeFromParent(); wet.delete(k); ch = true; } for (const [k, of] of O.wet) if (!wet.has(k)) { const m = new THREE.Mesh(wetGeo(of), wetMat); m.of = of; m.name = 'layout water'; (of.cliff ? lay.cliffGroup : lay.group).add(m); wet.set(k, m); ch = true; } if (ch) lay.waterVer++; }
    if (towns) { townsGroup.visible = W.towns.group.visible; const k = W.towns.lakes || null; if (k !== lakesOf) { lakesOf = k; towns.lakes?.removeFromParent(); towns.lakes = undefined; if (k) { const v = k.pos ? k : lakeArrays(k), p = v.pond, hex = (v) => ({ value: new THREE.Color(v) }), U2 = p ? { ...U, deepCol: hex(0x1b3329), shallowCol: hex(0x3a5440), sandCol: hex(0x3b3526), foamAmt: { value: 0.12 } } : U; townsGroup.add((towns.lakes = new THREE.Mesh(wetGeo({ parts: [{ ...v, idx: v.idx || v.index }] }), p ? waterMaterial(U2, { shore: true, vdepth: true }) : wetMat))); } } }
  };
  // after the World's own update: dt s, the camera and how fast it goes
  O.follow = (dt, camera, camVel) => {
    O.eye = camera; B.update(dt, camera, camVel, []);
    const w = W.water, snap = (v, g) => Math.round(v / g) * g, cp = camera.position; water.position.set(snap(cp.x, 2000), W.waterLevel, snap(cp.z, 2000)); water.scale.set(B.water.scale, 1, 1); water.scale.y = water.scale.x; water.visible = w.visible; water.updateMatrixWorld(); shore.visible = W.shoreWater?.visible ?? true; group.visible = W.group.visible;
    O.streamed();
    fall(dt, camera, camVel); falls?.update(W); streams?.update(W, camera, W.renderer.domElement.height); if (streams) streams.group.visible = W.streams.group.visible; if (falls) falls.group.visible = W.falls.group.visible;
  };
  return O;
}
