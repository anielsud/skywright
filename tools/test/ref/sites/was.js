// The places built into the World as the page made and dressed them before the C++ did (kern/sited.h; launchpad.js, marina.js, stuntKit.js, stuntPark.js, waterPark.js, evelJump.js, realLandmarks.js, realBuildings.js and
// missions.js of 980997bf6): their three.js meshes and materials, hung in the World beside what it is now (oldSites), for the layers as they were (airlayers/sites.js); and a site's shapes read out of the module (shellOf, lotOf).
import * as THREE from 'three';
import { Place } from '../../../../src/place.js';
import { Builder, buildingMaterial, wallPx } from '../../../../src/buildings.js';
import { outOf } from '../../../../src/kernMod.js';
import { glowTexture } from '../../../../src/materials.js';
import { picture } from '../../../../src/pictures.js';
import { setLook } from '../../../../src/matLook.js';
import { Helipads } from './helipad.js';
import { cablesOf } from '../place/laid.js';
import { parkModel } from '../../../models/placeModels.mjs';

const listed = ({ E, p }) => { E.areset(); const o = E.aalloc(68) >>> 0; E.siteLists(p, o); return new Uint32Array(E.memory.buffer, o, 17).slice(); };
const geo = (L) => { const g = new THREE.BufferGeometry(); for (const [k, a, n] of L) g.setAttribute(k, new THREE.BufferAttribute(a, n)); return g; };
// a site's walls as a Builder's geometry, its lamps' points
export function shellOf(site) {
  const { E } = site, m = E.memory.buffer, [pos, nor, uv, col, atl, idx, n, ni, lp, lc, nl] = listed(site), B = new Builder(); if (!n) return { geometry: B.toGeometry(), lamps: null };
  B.n = n; B.ni = ni; B.pos = new Float32Array(m, pos, n * 3); B.nor = new Int8Array(m, nor, n * 3); B.uv = new Float32Array(m, uv, n * 2); B.col = new Uint8Array(m, col, n * 3); B.atl = new Uint8Array(m, atl, n * 4); B.idx = new Uint32Array(m, idx, ni);
  return { geometry: B.toGeometry(), lamps: nl ? geo([['position', outOf(E, Float32Array, lp, nl * 3), 3], ['color', outOf(E, Float32Array, lc, nl * 3), 3]]) : null };
}
// the stunt park's lot
export function lotOf(site) {
  const { E } = site, L = listed(site), n = L[15], N = new Float32Array(n * 3); for (let i = 1; i < N.length; i += 3) N[i] = 1;
  const g = geo([['position', outOf(E, Float32Array, L[11], n * 3), 3], ['normal', N, 3], ['color', outOf(E, Float32Array, L[12], n * 3), 3], ['uv', outOf(E, Float32Array, L[13], n * 2), 2]]); g.setIndex(Array.from(outOf(E, Uint32Array, L[14], L[16]))); return g;
}
const tiled = (name) => { const t = picture(name, { srgb: true, anisotropy: 8 }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
function stuntMaterials(board) {
  const atlas = tiled(`stunt-${board}`);
  return {
    earth: new THREE.MeshStandardMaterial({ map: tiled('stunt-dirt'), vertexColors: true, roughness: 0.97, metalness: 0 }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }),
    sign: new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff8e8, emissive: 0xfff2d0, emissiveIntensity: 0.4, roughness: 0.3 }),
    pool: new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(1.0, 0.92, 0.75), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
  };
}
function joined(a, b) {
  const g = new THREE.BufferGeometry(), n = a.attributes.position.count, m = n + b.attributes.position.count, I = new (m > 65535 ? Uint32Array : Uint16Array)(a.index.count + b.index.count);
  for (const k of Object.keys(b.attributes)) { const A = a.attributes[k], B = b.attributes[k], v = new Float32Array(m * B.itemSize); v.set(A.array); v.set(B.array, A.array.length); g.setAttribute(k, new THREE.BufferAttribute(v, B.itemSize)); }
  I.set(a.index.array); for (let i = 0, k = a.index.count; i < b.index.count; i++) I[k + i] = b.index.array[i] + n; g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
function park(site, mats, name) {
  const G = site.model.meshes(), g = new THREE.Group(), [ground] = new Uint32Array(site.E.memory.buffer, site.p + 196, 1); g.position.copy(site.O); g.rotation.y = site.yaw; g.name = name; if (ground) { const lot = lotOf({ E: site.E, p: ground }); G.earth = G.earth ? joined(lot, G.earth) : lot; }
  for (const k of ['earth', 'paint', 'sign', 'lamp', 'pool']) { if (!G[k]) continue; const m = new THREE.Mesh(G[k], mats[k]); m.name = name + '-' + k; g.add(m); if (k === 'pool') m.renderOrder = 2; } return g;
}
// the parachute as it hangs now: m, its mesh
export function chuteOf(K, m) { const o = K.state; m.visible = o[1] !== 0; if (!m.visible) return; m.position.set(o[2], o[3], o[4]); m.scale.setScalar(o[8]); m.lookAt(o[5], o[6], o[7]); }
// a race's rings
export function ringsOf(race) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff8a00, emissiveIntensity: 1.2, metalness: 0.2, roughness: 0.4 }), tor = new THREE.TorusGeometry(race.R, 1.3, 12, 48), g = new Place('mission');
  const L = race.rings.map(({ p, n }) => { const m = new THREE.Mesh(tor, mat.clone()); m.position.copy(p); m.lookAt(p.clone().add(n)); g.addMoving(m); return m; });
  g.sync = () => { const N = race.N; L.forEach((m, i) => { const o = 7 + i * 9; if (N[o + 6]) { m.material.color.set(0x40ff80); m.material.emissive.set(0x20c060); } m.material.emissiveIntensity = N[o + 7]; m.scale.setScalar(N[o + 8]); }); g.update(); }; g.sync(); return g;
}
// the statue where it stands, a form from each distance, and her flame
function statue({ model, at }) {
  const flood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.06, emissive: 0xffffff, emissiveIntensity: 0 }), lod = new THREE.LOD(); setLook(flood, 'liberty-flood', []);
  [0, 450, 1600].forEach((d, i) => { const src = model.getObjectByName('lod' + i); if (!src) return; const m = src.clone(); m.material = flood; lod.addLevel(m, d); }); at.decompose(lod.position, lod.quaternion, lod.scale); lod.name = 'liberty';
  const src = model.getObjectByName('flame'), flame = new THREE.MeshStandardMaterial({ color: 0xd8a640, metalness: 0.85, roughness: 0.28, emissive: 0xffb040, emissiveIntensity: 0 }); if (src) { const f = src.clone(); f.material = flame; lod.add(f); }
  return { lod, flood, flame };
}
// W as it was: a World like it (its clock, wind and weather W's), its sites' things in groups of their own among W's. sync(cam, dt): as the page had them, each frame; end(): out of W again
export function oldSites(W) {
  const q = W.qName, O = Object.create(W, Object.fromEntries(['group', 'helipads', 'towns', 'windowMats', 'lightsMat'].map((k) => [k, { value: undefined, writable: true }]))), G = (O.group = new Place('were')), hung = []; W.group.add(G); hung.push(G);
  O.lightsMat = new THREE.PointsMaterial({ size: 3.2, color: new THREE.Color(3, 3, 3), vertexColors: true, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }); O.windowMats = [buildingMaterial({ cellPx: wallPx(q), interiors: q !== 'low', lean: q === 'low' })];
  const built = (site, into, name) => { const { geometry, lamps } = shellOf(site), P = new Place(name), m = new THREE.Mesh(geometry, O.windowMats[0]); P.add(m); if (lamps) P.add(new THREE.Points(lamps, O.lightsMat)); into.add(P); hung.push(P); return P; };
  const parks = [], mats = [], seen = (P, L, water) => { const m = stuntMaterials(P.board); mats.push(m); for (const [s, name] of L) if (s) { const g = park(s, m, name); G.add(g); parks.push([g, s]); } }, of = (s, id) => s && { ...s, model: parkModel(id), hideAt: new Float64Array(s.E.memory.buffer, s.p, 5)[4] }, S = W.stunts, A = W.waterParks;
  if (S) seen(S, [[of(S.park, `stunt.${W.loc.stunts.theme || 'canyon'}`), 'stuntPark'], [of(S.evel, 'evel'), 'evelJump']]); if (A) seen(A, [[of(A.park, `water.${W.loc.waterPark.theme || 'tropical'}`), 'waterPark']]);
  let chute = null; if (S?.evel) { chute = new THREE.Mesh(parkModel('evel').meshes('chute').chute, mats[0].paint); chute.name = 'evelJump-chute'; G.addMoving(chute); }
  if (W.pad) built({ E: W.pad.E, p: W.pad.site }, W.pad.group, 'pad was'); let slab = null, slabOf = 0, standOf = null; if (W.marina) built({ E: W.building.E, p: W.marina.p }, W.marina.group, 'marina was');
  if (W.helipads) { O.helipads = new Helipads(Object.create(O, { group: { value: G } }), W.towns.city.helipads); }
  const T = new Place('towns was'), { scan } = W.towns?.landmarks || {}, st = scan && statue(scan); G.add(T); O.towns = { group: T }; if (st) T.add(st.lod);
  if (W.towns?.cableLines) { const ls = new THREE.LineSegments(geo([['position', cablesOf(W.towns.cableLines), 3]]), new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.8 })); ls.name = 'cableCars'; T.add(ls); }
  O.sync = (cam, dt) => {
    const f = (k) => W.wx.heap[W.wx.at(k, 1)], on = f('lights'), night = f('night') !== 0 || f('dark') > 0.55; O.lightsMat.opacity = on; O.lightsMat.visible = on > 0; O.windowMats[0].emissiveIntensity = 3.5 * f('windows');
    for (const m of mats) { m.lamp.emissiveIntensity = night ? 7 : 0.4; m.sign.emissiveIntensity = night ? 0.9 : 0.25; } for (const [g, s] of parks) { g.visible = Math.hypot(cam.position.x - s.O.x, cam.position.z - s.O.z) < s.hideAt; for (const m of g.children) if (m.renderOrder) m.visible = night; } if (chute) chuteOf(S.K, chute);
    const now = W.pad?.slab || 0; if (W.pad && (now !== slabOf || W.pad.stand !== standOf)) { if (slab) { W.pad.group.remove(slab); } slabOf = now; standOf = W.pad.stand; slab = now ? built({ E: W.pad.E, p: now }, W.pad.group, 'slab was') : null; }
    if (O.helipads) { O.helipads.group.high = W.high; O.helipads.sway = W.t - dt; /* (their own clock before: the World's now) */ O.helipads.update.call(O.helipads, dt, { night: f('night') !== 0, W: { dark: f('dark') }, lightsMat: O.lightsMat, windBase: W.windBase }); O.helipads.mats.small.visible = on > 0; }
    if (st) { const n = Math.min(1, Math.max(0, (f('lightsK') - 0.3) / 0.35)); st.flame.emissiveIntensity = 0.15 + 2.85 * n; st.flood.emissiveIntensity = 0.9 * n; } G.update();
  };
  G.traverse((o) => { if (o.isMesh && o.material.map && !o.material.vertexColors) o.geometry.deleteAttribute('color'); }); /* (its picture's colours are all it has: those of its corners aren't handed over any more) */
  O.end = () => { O.helipads?.group.removeFromParent(); for (const P of hung) P.removeFromParent(); if (slab) slab.removeFromParent(); }; return O;
}
