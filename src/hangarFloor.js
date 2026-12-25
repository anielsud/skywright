// The hangar's pictures that are made on the page: its floor's, one picture of its paint and every light it gets (kern/pixel.cpp works the light out), and its walls' with their
// relief laid in. And the hangar's look: what stands for what a room's own reflections and shadows would do. The room itself: shedK.js, kern/shed.h.
import * as THREE from 'three';
import { HW, HD, EAVE, RIDGE } from './hangarEnv.js';
import { floatsOf } from './threeFast.js';
import { FloorLight, embossK } from './pixelK.js';
import { shown } from './place.js';
import { noWorld } from './worldK.js';
import { put } from './worksK.js';

const DOOR = { x0: -20, x1: 28, h: 15 }; // (hangarEnv.js DOOR: the open part of the door wall, z = -HD)
const SKYLIGHTS = [[-34, -30], [-14, -10], [10, 14], [30, 34]]; // (hangarEnv.js buildShell sky1: the roof's glazed strips)
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

// ---------------- the look (its reflections on a vehicle: kern/shed.h H_ENV) ----------------
// (tuned by looking, Classic | New side by side: tools/gfx/hangar_shots.py)
export const HANGAR_LOOK = {
  fill: [0.30, 0.31, 0.32],   // the hangar's reflection map's mean radiance (diffuse fill on everything; a metal's colour)
  fillNight: 0.75,            // the fill at night, relative (the lamps are on)
  keyAsSun: 1.0,              // the key spot as the vehicle's sun: its irradiance at the vehicle's centre x this
  relief: 0.55,               // the colour maps' baked relief (the normal map's slope towards up, as the hemisphere lights it)
  floorGain: 2.5,             // the floor composite stores light / this (8 bits: up to this much light)
  floorFill: 1.15,            // the floor's fill (diffuse and the polished concrete's reflection of the hangar), x fill
  floorTint: [0.95, 0.85, 0.72], // the colour of the floor's ambient (hemisphere and fill: Classic's reflection map of the hangar is warmer)
  floorKey: 0.55,             // the key's pool on the floor, x its irradiance
  keyRest: 4.5,               // the vehicle's light besides the key (hemisphere, fill), against the key's irradiance: its outer
                              // parts' colour x (key there + this) / (key at its centre + this), as Classic's spot falls off
  keyFall: 1,                 // 0: off (the key lights the whole vehicle as at its centre)
  floorSkySun: 0.8,           // the sun through the skylights' glazing on the floor, x (the trusses, purlins, mains and ducts
                              // shade it by themselves: roofShade)
  vehShadow: 0.85,            // the vehicle's own sun shadow on the floor (the share of the sun it takes away)
  keyShadow: 0.95,            // above Low (#642 Medium 2): the vehicle's shadow from the key spot on the floor (the share of the key's pool it takes away; Classic's Medium: the key's 512 shadow map)
};

// the colour map with its normal map's relief baked in (hangar_low reads no normal map): lit from above as the hemisphere
// and the key light the walls, the texel darker or lighter by its normal's slope along v (the batches' v runs up the
// walls). Once per pair of maps (a module cache: every hangar visit after the first reuses it).
const RELIEF = new WeakMap();
export function reliefOf(map, nrm) {
  if (!map?.image || !(map.image.width > 0)) return null;
  if (!nrm?.image || !(nrm.image.width > 0)) return map;
  let byN = RELIEF.get(map); if (!byN) RELIEF.set(map, (byN = new WeakMap()));
  let t = byN.get(nrm); if (t) return t;
  const w = map.image.width, h = map.image.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(map.image, 0, 0);
  const cd = g.getImageData(0, 0, w, h), n = document.createElement('canvas'); n.width = w; n.height = h;
  const ng = n.getContext('2d', { willReadFrequently: true }); ng.drawImage(nrm.image, 0, 0, w, h);
  const nd = ng.getImageData(0, 0, w, h).data, d = cd.data, k = HANGAR_LOOK.relief;
  /* (both images upright as decoded: hangarEnv.js loadBitmapTexture flips them on decode, flipY false; the normal map's
     green is +v, OpenGL's convention, which the batches' world uvs give as up on a wall) */
  embossK(d, nd, k);
  g.putImageData(cd, 0, 0);
  t = new THREE.CanvasTexture(c); t.flipY = map.flipY; t.colorSpace = map.colorSpace; t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.repeat.copy(map.repeat); t.anisotropy = map.anisotropy;
  byN.set(nrm, t); return t;
}

// the light the floor gets, on a grid over it (W x H texels over its uv1), irradiance / pi / floorGain as sRGB bytes:
// the ambient (hemisphere + fill) and the lamps' and door's light map under the ambient occlusion, the key's pool, the
// sun patches through the door opening and the skylights. Classic draws these per pixel (the key, the hemisphere, its
// reflection map), from canvases (the AO and light maps) and from its sun bake (the shadow map drawn into a texture)
const LW = 768, LH = 640;
// (an hour's numbers for the kernel, kern/pixel.cpp: what depends on the hour only is worked out when it changes, the shadows when
// the vehicle does, then the bytes at each change of what stands on the floor)
export function floorHour(E) {
  const L = HANGAR_LOOK, { key, sun, hemi } = E, K = noWorld().E, c = (q) => [q.r, q.g, q.b], beam = (l) => [...l.position.toArray(), ...l.target.position.toArray(), ...c(l.color), l.intensity, l.angle || 0, l.penumbra || 0], lamps = E.floorMat.lightMapIntensity ?? 1; K.areset();
  const D = new Float64Array(K.memory.buffer, K.hgFloor(put(K, Float64Array.from([...beam(key), ...beam(sun), ...hemi.position.toArray(), ...c(hemi.color), ...c(hemi.groundColor), hemi.intensity, sun.visible ? 1 : 0, lamps, ...L.fill, L.fillNight, L.floorFill, ...L.floorTint, L.floorKey, L.floorGain]))) >>> 0, 19), at = (k) => [D[k], D[k + 1], D[k + 2]]; // (kern/hangar.h FloorAsk, FloorSun)
  return { floorSun: L.floorSkySun, sun: at(0), up: sun.visible, keyAt: at(3), keyDir: at(6), outer: D[9], inner: D[10], keyK: D[11], amb: at(12), lamps, sunC: at(15), keyC: c(key.color), g: D[18] };
}
// the vehicle's (and its stand's) sun shadow on the floor, on the composite's grid: its triangles projected along the sun onto
// y = 0 and filled (a stride over very big vehicles), blurred over 3 x 3 texels (the sun shadow map's PCF), x vehShadow.
// Classic's sun shadow map draws it; at Low the key casts none, so only the sun's patches lose light to it. Made again when
// the vehicle is built again or the hour changes (null: the sun is down, or no vehicle).
// Above Low (#642 Medium 2) the key spot casts too, as Classic's Medium key (a 512 shadow map, hangarEnv.js): the same
// fill with the triangles projected from the key's position (kp: a point light) onto the floor, into F.vk, blurred over
// 5 x 5 texels (a smaller, softer map than the sun's), x keyShadow; floorLight takes it from the key's pool (B). Stock
// Filament's shadow multiplier, what the flight's shadows use, receives only a directional light's map, so the key's
// shadow is this CPU fill, made when the vehicle or the hour changes (never a frame's work).
const IDENTITY = new THREE.Matrix4().elements;
function castShadow(H, F, k) { /* (k: 0 the sun's, 1 the key's) */
  const F_ = F.light; F_.begin(k);
  if (H.built) { const { n, p } = H.built.shape(); if (n) F_.cast(k, p, undefined, IDENTITY); for (const q of H.built.aboard?.shapes() || []) F_.cast(k, q.p, undefined, IDENTITY); }
  H.stand?.updateMatrixWorld(true); H.stand?.traverse((o) => { if (o.isMesh && o.geometry?.attributes.position && shown(o)) { const P = o.geometry.attributes.position; F_.cast(k, floatsOf(P, 3, P.count), o.geometry.index?.array, o.matrixWorld.elements); } });
  F_.end(k, k ? 2 : 1, k ? HANGAR_LOOK.keyShadow : HANGAR_LOOK.vehShadow);
}
// the floor's composite: its paint (base colour + decal) x its light, at the decal's size (an sRGB canvas: the core
// decodes it); made again when the hour, a footprint (the vehicle's included), the light map or the tier changes
const vehIds = new WeakMap(); let vehN = 0;
export const vehId = (o) => { if (!o) return 0; let k = vehIds.get(o); if (!k) vehIds.set(o, (k = ++vehN)); return k; };
export function floorComposite(F, E, H) {
  const dec = E.floorU.tDecal.value?.image, ao = E.floorMat.aoMap?.image, lm = E.floorMat.lightMap?.image; if (!dec || !ao || !lm) return false;
  const hour = [E.hour, E.floorMat.lightMap.version, E.sun.visible, E.sun.intensity, JSON.stringify(HANGAR_LOOK), E.tier === 'low' ? 'low' : 'key'].join(), veh = H?.holding && F.veh ? F.veh : [vehId(H?.built), vehId(H?.stand), H?.design?.parts.length].join(), key = [hour, E.floorMat.aoMap.version, E.floorU.tDecal.value.uuid, veh].join();
  if (F.key === key) return false;
  const t0 = performance.now();
  F.key = key;
  const grab = (img) => { const c = F.tmp ||= Object.assign(document.createElement('canvas'), { width: LW, height: LH }), g = c.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, LW, LH); g.drawImage(img, 0, 0, LW, LH); return g.getImageData(0, 0, LW, LH).data; };
  F.light ||= new FloorLight({ HW, HD, EAVE, RIDGE, door: [DOOR.x0, DOOR.x1, DOOR.h], skylights: SKYLIGHTS.flat() }, LW, LH);
  if (F.hour !== hour) { F.hour = hour; F.light.hour(floorHour(E), grab(lm)); F.veh = null; }
  if (F.veh !== veh) { F.veh = veh; const t1 = performance.now(); F.light.begin(0); F.light.begin(1); if (H) { if (E.sun.visible && E.sun.position.y > 0.02 * E.sun.position.length()) castShadow(H, F, 0); if (E.tier && E.tier !== 'low' && E.key.position.y > 1) castShadow(H, F, 1); } F.shadowMs = performance.now() - t1; } /* (#642 Medium 2: the key's shadow above Low) */
  const aoD = grab(ao), lc = F.lc ||= Object.assign(document.createElement('canvas'), { width: LW, height: LH }), lg = lc.getContext('2d'), id = (F.id ||= lg.createImageData(LW, LH));
  id.data.set(F.light.bytes(aoD)); lg.putImageData(id, 0, 0);
  const c = F.canvas ||= document.createElement('canvas'); if (c.width !== dec.width || c.height !== dec.height) { c.width = dec.width; c.height = dec.height; }
  const g = c.getContext('2d'), base = E.floorMat.color;
  g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgb(${Math.round(enc(base.r) * 255)},${Math.round(enc(base.g) * 255)},${Math.round(enc(base.b) * 255)})`; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(dec, 0, 0); /* (the decal over the concrete by its coverage, as patchFloor mixes it) */
  g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(lc, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over';
  if (!F.tex) { F.tex = new THREE.CanvasTexture(c); F.tex.flipY = false; F.tex.colorSpace = THREE.SRGBColorSpace; F.tex.anisotropy = 16; } else F.tex.needsUpdate = true;
  F.ms = performance.now() - t0; F.makes = (F.makes || 0) + 1;
  return true;
}
// the floor tile's mean (linear), divided out by the tint: the composite carries the floor's colour
export function meanOf(t) {
  if (!t?.image || !(t.image.width > 0)) return null; if (t.userData.hgMean) return t.userData.hgMean;
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t.image, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += lin(d[i + k] / 255) / 256;
  return (t.userData.hgMean = m);
}

