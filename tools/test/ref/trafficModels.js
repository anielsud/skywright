// (tools/test/thingsk.js, roadcheck.js: src/trafficModels.js as it was before the C++ read these files itself, kern/motors.h)
// The road traffic and airport ground vehicles' models (built by tools/traffic/build.mjs from CC BY models: credits in
// main.js and README): assets/traffic/vehicles.glb (every vehicle at three levels of detail, plus its wheels), one
// colour atlas and one data atlas (R paint mask, G roughness, B metalness).
// far.bin.gz: the same bodies once more, thinner still, for the new roads' far cars (tools/traffic/far.mjs).
//
// Everything is one material, so all the traffic on screen can be one THREE.BatchedMesh: one draw call. A car's own
// colour (the batch's per-instance colour) only tints where the paint mask says, so a taxi's chequers, the glass, the
// lights and the tyres keep their colours whatever the car's paint.
import * as THREE from 'three';
import { GLTFLoader } from '../../../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../../../vendor/addons/meshopt_decoder.module.js';
import { floatsOf } from '../../../src/threeFast.js';
import { setLook } from '../../../src/matLook.js';
import { gunzipNow } from '../../../src/gunzip.js';

const DIR = new URL('../../../assets/traffic/', import.meta.url).href;
let loading = null, loaded; // (loaded: the models once they're in, null if they failed: what trafficModelsNow returns)

// meta[id] = { kind, paint, L, W, H, wheels: [[x, y, z, r]...], head: [[x, y, z] x2], tail, tris }
// geo[id] = { lod: [lod0, lod1, lod2, lod3 (far.bin.gz)], wheels: [geometry centred on its axle...] }, all in the vehicle's frame
// (metres, forward -Z, standing on y = 0), plain Float32 attributes ready for a BatchedMesh.
export function trafficModels(quality = 'high') {
  if (loading) return loading;
  if (typeof createImageBitmap === 'undefined' || typeof fetch === 'undefined') return (loading = Promise.resolve((loaded = null))); // (Node tests: no pictures)
  loading = (async () => {
    const half = quality !== 'high'; // the atlas at half size below High (4096 x 3328 RGBA is ~70 MB of GPU memory with mipmaps)
    const pic = async (f, opt) => createImageBitmap(await (await fetch(DIR + f)).blob(), opt);
    const [glb, colour, data, far] = await Promise.all([
      fetch(DIR + 'vehicles.glb').then((r) => r.arrayBuffer()),
      pic('atlas.webp', half ? { resizeWidth: 2048, resizeHeight: 1664, resizeQuality: 'high', premultiplyAlpha: 'none' } : { premultiplyAlpha: 'none' }),
      pic('data.webp', half ? { resizeWidth: 1024, resizeHeight: 832, resizeQuality: 'high' } : {}),
      fetch(DIR + 'far.bin.gz').then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((z) => farBodies(gunzipNow(new Uint8Array(z)))).catch((e) => { console.warn('[traffic] no far models:', e?.message || e); return null; }), // (without them the far cars are lod2)
    ]);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');
    const geo = {};
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const [id, part] = o.name.split('_'), g = plain(o.geometry, o.matrixWorld), G = (geo[id] ??= { lod: [], wheels: [] });
      if (part.startsWith('lod')) G.lod[+part.slice(3)] = g; else G.wheels[+part.slice(5)] = g;
      o.geometry.dispose();
    });
    if (far) for (const id in far) if (geo[id]) geo[id].lod[3] = far[id];
    const meta = orient(gltf.scene.userData, geo);
    return { meta, geo, material: material(colour, data) };
  })().catch((e) => { console.warn('[traffic] models did not load', e); return null; }).then((M) => { loaded = M; if (!M) loading = null; /* (asked for again by the next flight: there may be a network then) */ return M; });
  return loading;
}
// Models a given build of vehicles.glb (tools/traffic/build.mjs REV, in the file; none: 1) has facing backwards (+Z),
// turned round here so everything after sees them the right way: geometry, wheels and lamps. A rebuilt file has them
// right and says so with its revision (#228: the first build's taxi drove in reverse).
export const BACKWARDS = { 1: ['taxi'] };
export function orient(extras, geo = null) {
  const meta = extras.vehicles, back = (v) => [-v[0], v[1], -v[2], ...v.slice(3)];
  for (const id of BACKWARDS[extras.rev ?? 1] || []) {
    const m = meta[id]; if (!m) continue;
    const head = m.head; m.head = m.tail.map(back); m.tail = head.map(back); m.wheels = m.wheels.map(back);
    if (geo?.[id]) for (const g of [...geo[id].lod, ...geo[id].wheels]) g?.rotateY(Math.PI);
  }
  return meta;
}
// the models if they have arrived (null: they failed), else undefined. main.js starts loading them with the place's
// data, so a World built after that gets its cars at once, and their shader compiles in the loading screen's warm-up
// rather than mid-flight when they turn up later (a slow device: the tablet, a CI runner)
export const trafficModelsNow = () => loaded;

// quantized glTF attributes (normalized ints, the dequantizing scale on the node) -> Float32 in the vehicle's frame
function plain(g, m) {
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const s = k === 'uv' ? 2 : 3; out.setAttribute(k, new THREE.BufferAttribute(floatsOf(g.attributes[k], s, g.attributes.position.count), s)); // (an all-zero attribute can come out of the compressor missing)
  }
  out.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
  out.applyMatrix4(m);
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

// far.bin.gz, unpacked (its layout: tools/traffic/far.mjs): { id: geometry }
export function farBodies(u) {
  const b = u.slice().buffer, n = new Uint32Array(b, 4, 1)[0]; if (String.fromCharCode(...u.subarray(0, 4)) !== 'SKV1') throw new Error('not a file of far bodies'); const out = {}; let at = 8 + n;
  const take = (A, k) => { const a = new A(b, at, k); at += (a.byteLength + 3) & ~3; return a; };
  for (const [id, nv, ni] of JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + n))).ids) {
    const P = take(Int16Array, nv * 3), N = take(Int8Array, nv * 4), U = take(Uint16Array, nv * 2), I = take(Uint16Array, ni), g = (out[id] = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, (v) => v / 1000), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from({ length: nv * 3 }, (_, i) => N[Math.floor(i / 3) * 4 + (i % 3)] / 127), 3)); g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(U, (v) => v / 65535), 2));
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(I), 1)); g.computeBoundingBox(); g.computeBoundingSphere();
  }
  return out;
}
function material(colour, data) {
  const map = new THREE.Texture(colour), rm = new THREE.Texture(data);
  for (const t of [map, rm]) { t.flipY = false; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; }
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1, alphaTest: 0.5 });
  setLook(m, 'traffic-paint', []);
  return m;
}
