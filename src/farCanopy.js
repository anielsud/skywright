// The far forest canopy (#513): a real place's forests drawn past the reach of the tree impostors (flora.js), to the
// edge of its data square, from a baked file (tools/realworld/canopy.py: canopy.bin.gz), as the far city (farCity.js)
// draws its buildings. Each forest is a 'canopy skin': a grid of cells over the ground, its corners raised by the
// canopy's height where the forest is (crowns jittered), sloping down to the ground at the forest's edge, coloured
// from the aerial photo. A quadtree of 64 x 64-cell blocks: 62.5 m cells near, 125 m and 250 m farther off (a block
// splits into its four children nearer than SPLIT), so a frame draws ~10-25 small meshes whatever the place.
// Hand-off: past the impostors' ring (Flora.canopyR) the skin rises out of the ground over RISE m, in the vertex
// shader, and Flora makes no tree cells past it: no tree drawn twice, no ring without trees.
// One flat-shaded program (Lambert, normals from the screen derivatives, vertex colours, the fog as every material
// has it), no shadows. Meshes made when first wanted, a few a frame, nearest first. Settings > Whole city to the
// horizon (CANOPY_ON, with the far city's FAR_ON) turns it off: Flora's trees then reach as far as they did before.
import * as THREE from 'three';
import { FOG, LEAN_U, LEAN_SHEEN_GLSL } from './shaders.js';
import { freeze } from './freeze.js';
import { drawLate, LATE } from './drawOrder.js';
import { placeLook } from './placeLook.js';
const CANOPY_ORDER = LATE + 0.05; // (drawOrder.js: the ground's LATE, then the canopy)

export const RISE = 400; // (m) the skin rises over this past the hand-off radius
export const SPLIT = [0, 3500, 6000]; // (m) a block of level l splits into its children when its nearest point is nearer (62.5 m
// cells only for blocks reaching inside 3.5 km, 250 m past 6 km: NYC's views 33-43k -> 21-37k triangles)
// Settings > Whole city and forests to the horizon (main.js sets it with farCity.js FAR_ON): off, none drawn, Flora's trees as far as before
export const CANOPY_ON = { on: true };
const STEEP = 1.2; // (a cell's ground falling more than this x its width: a cliff, no skin)
const SIDE = 0.8; // (the slopes at a forest's edge: darker, crowns in their own shade)

let _mat = null;
export function canopyMaterial() {
  if (_mat) return _mat;
  const m = (_mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.userData.R = { value: new THREE.Vector2(3000, RISE) }; m.userData.WB = { value: new THREE.Vector4(1, 1, 1, 1) }; // (WB: the World's satWB, FarCanopy)
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FOG, LEAN_U, { uCanR: m.userData.R, satWB: m.userData.WB });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float canH; uniform vec2 uCanR;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 cw = modelMatrix * vec4(transformed, 1.0); float k = smoothstep(uCanR.x, uCanR.x + uCanR.y, length(cw.xz - cameraPosition.xz));
          transformed.y += mix(-60.0, canH - 0.7, k); } // (nearer than the hand-off: well under the ground, the far terrain's coarser mesh too, and an airport's graded ground: #565)`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLeanSky; uniform vec4 uLeanK; uniform vec4 satWB;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, satWB.w) * satWB.rgb; /* (the photo colours as the ground has them: its white balance and the place grade, World.groundWB) */')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance += uLeanK.w * uLeanSky; /* (the sky light the lean ground has, shaders.js terrainMaterial: the canopy in the colour of the ground under it) */\n' + LEAN_SHEEN_GLSL);
  };
  m.customProgramCacheKey = () => 'farCanopy3';
  return m;
}

// canopy.bin: 'SKN1', uint32 header length, JSON header, then the blocks (canopy.py)
export function decodeCanopy(bytes) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SKN1') throw new Error('canopy.bin: bad header');
  const hl = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true), hdr = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
  const body = bytes.slice(8 + hl); // (own buffer: 2-byte aligned views)
  return { hdr, body };
}
export async function loadCanopy(id) {
  try {
    const r = await fetch(`assets/real/${id}/canopy.bin.gz`); if (!r.ok) return null;
    const s = new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip'));
    return decodeCanopy(new Uint8Array(await new Response(s).arrayBuffer()));
  } catch (e) { console.warn('[canopy]', e); return null; }
}

const LIN5 = Float32Array.from({ length: 32 }, (_, i) => Math.pow(i / 31, 2.2)), LIN6 = Float32Array.from({ length: 64 }, (_, i) => Math.pow(i / 63, 2.2)); // (565 channels -> linear)
// one block's geometry: positions about its corner (x along i, z along j), canH, colours (times gain: the place's imagery
// brightness, realworld.js RealData.gain, as the ground's photo has it); only the drawn cells' triangles
// tree: [r, g, b, k] (linear): the raised corners' colour taken k of the way to the trees' own (placeLook.js canopy)
export function blockGeometry(body, off, B, res, gain = 1, tree = null) {
  const V = B + 1, nv = V * V;
  let o = off; const mask = body.subarray(o, o + B * B); o += B * B; o += o & 1;
  const gr = new Int16Array(body.buffer, body.byteOffset + o, nv); o += nv * 2;
  const ch = body.subarray(o, o + nv); o += nv; o += o & 1;
  const cl = new Uint16Array(body.buffer, body.byteOffset + o, nv);
  const P = new Float32Array(nv * 3), H = new Float32Array(nv), C = new Float32Array(nv * 3);
  for (let j = 0, k = 0; j < V; j++) for (let i = 0; i < V; i++, k++) {
    P[k * 3] = i * res; P[k * 3 + 1] = gr[k] / 4; P[k * 3 + 2] = j * res; H[k] = ch[k] / 4;
    const c = cl[k], s = (ch[k] ? 1 : SIDE) * gain;
    C[k * 3] = LIN5[(c >> 11) & 31] * s; C[k * 3 + 1] = LIN6[(c >> 5) & 63] * s; C[k * 3 + 2] = LIN5[c & 31] * s;
    if (tree && ch[k]) for (let q = 0; q < 3; q++) C[k * 3 + q] += (tree[q] * s - C[k * 3 + q]) * tree[3];
  }
  // (a cell over a cliff (its ground falling more than STEEP x its width) isn't drawn: the skin's flat triangle stood out
  // of a sheer wall as black spikes (Lauterbrunnen's walls, #566), and no forest grows there)
  const steep = (a, b, c, d) => Math.max(gr[a], gr[b], gr[c], gr[d]) - Math.min(gr[a], gr[b], gr[c], gr[d]) > STEEP * res * 4;
  let n = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const a = j * V + i; if (mask[j * B + i] && !steep(a, a + 1, a + V, a + V + 1)) n++; }
  const I = new Uint16Array(n * 6); let t = 0;
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    if (!mask[j * B + i]) continue;
    const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
    if (steep(a, b, c, d)) continue;
    // (split along the diagonal whose ends differ least: the crowns' bumps keep their shape)
    if (Math.abs(H[a] - H[d]) <= Math.abs(H[b] - H[c])) { I[t++] = a; I[t++] = c; I[t++] = d; I[t++] = a; I[t++] = d; I[t++] = b; }
    else { I[t++] = a; I[t++] = c; I[t++] = b; I[t++] = b; I[t++] = c; I[t++] = d; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('canH', new THREE.BufferAttribute(H, 1)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingBox(); g.boundingBox.max.y += 40; g.computeBoundingSphere(); // (the canopy's height is added in the shader)
  { const s = g.boundingSphere; const bb = g.boundingBox; s.radius = bb.min.distanceTo(bb.max) / 2; bb.getCenter(s.center); }
  for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { this.array = new this.array.constructor(0); }); // (static: once on the GPU)
  return { g, tris: n * 2 };
}

export class FarCanopy {
  // world: its group to draw in; data: decodeCanopy's; startR: the hand-off radius (m) (Flora.canopyR)
  constructor(world, data, startR) {
    this.gain = world.real?.gain ?? 1; const H = (this.H = data.hdr);
    const t = placeLook(world.loc?.id).canopy; this.tree = t ? [...new THREE.Color(t.tree).toArray(), t.mix] : null;
    this.core = !!world.renderer?.isNullRenderer; // (New mode: the render core draws the blocks, src/gfx/layers/flora.js; make() keeps their arrays, no three mesh or material)
    this.mat = this.core ? null : canopyMaterial(); if (this.mat && world.detailU?.satWB) this.mat.userData.WB.value = world.detailU.satWB.value; /* (the same Vector4: World.groundWB keeps it) */ this.body = data.body; if (this.mat) this.mat.userData.R.value.x = startR; this.startR = startR;
    this.group = new THREE.Group(); this.group.name = 'canopy'; world.group.add(this.group); freeze(this.group, true);
    drawLate(this.group, CANOPY_ORDER); // (after the ground: inside the hand-off ring the skin is under it, and the depth test skips it unshaded; #565 item 5)
    this.blocks = new Map(); for (const [lv, bi, bj, off] of H.blocks) this.blocks.set(lv + ',' + bi + ',' + bj, { lv, bi, bj, off, m: undefined, x0: H.x0 + bi * H.block * H.res[lv], z0: H.z0 + bj * H.block * H.res[lv], s: H.block * H.res[lv] });
    this.top = H.res.length - 1; this.want = []; this.shown = new Set(); this.at = null;
    this.stats = { blocks: 0, tris: 0, made: 0, ms: 0 }; this.off = false; // (off: this one hidden, whatever the setting: a test's A/B)
  }
  get on() { return CANOPY_ON.on && !this.off; }
  // the blocks to draw from (cx, cz): the quadtree, each block at the coarsest level its nearest point allows
  pick(cx, cz) {
    const H = this.H, out = [], R0 = this.startR;
    const visit = (lv, bi, bj) => {
      const s = H.block * H.res[lv], x0 = H.x0 + bi * s, z0 = H.z0 + bj * s;
      const dx = Math.max(x0 - cx, 0, cx - x0 - s), dz = Math.max(z0 - cz, 0, cz - z0 - s), near = Math.hypot(dx, dz);
      const far = Math.hypot(Math.max(Math.abs(cx - x0), Math.abs(cx - x0 - s)), Math.max(Math.abs(cz - z0), Math.abs(cz - z0 - s)));
      if (far < R0) return; // (all of it inside the impostors' ring)
      if (lv > 0 && near < SPLIT[lv]) { for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) visit(lv - 1, bi * 2 + a, bj * 2 + b); return; }
      const B = this.blocks.get(lv + ',' + bi + ',' + bj); if (B) out.push([B, near]);
    };
    for (let bj = 0; bj < H.nb; bj++) for (let bi = 0; bi < H.nb; bi++) visit(this.top, bi, bj);
    return out.sort((a, b) => a[1] - b[1]).map((e) => e[0]);
  }
  make(B) {
    const t0 = performance.now(), { g, tris } = blockGeometry(this.body, B.off, this.H.block, this.H.res[B.lv], this.gain, this.tree);
    const m = this.core ? { isCoreStandIn: true, geometry: g, position: new THREE.Vector3(B.x0, 0, B.z0), visible: false, userData: {} } : new THREE.Mesh(g, this.mat); if (this.core) { B.m = m; m.userData.tris = tris; this.stats.made++; this.stats.ms += performance.now() - t0; return; } m.position.set(B.x0, 0, B.z0); m.castShadow = m.receiveShadow = false; m.visible = false; m.userData.tris = tris;
    this.group.add(m); B.m = m; this.stats.made++; this.stats.ms += performance.now() - t0;
  }
  // cam: the camera's position; budget: ms this frame for making meshes (one always allowed)
  update(cam, budget = 2) {
    this.group.visible = this.on; if (!this.on) return;
    if (!this.at || Math.hypot(cam.x - this.at.x, cam.z - this.at.z) > 200) { this.at = { x: cam.x, z: cam.z }; this.want = this.pick(cam.x, cam.z); }
    const t0 = performance.now(); let made = 0;
    for (const B of this.want) if (B.m === undefined && (!made || performance.now() - t0 < budget)) { this.make(B); made++; }
    // shown: the wanted blocks that are made; a block not made yet keeps what it replaces (its parent or children) shown
    const show = new Set();
    for (const B of this.want) {
      if (B.m) { show.add(B); continue; }
      for (const o of this.shown) if (o.m && overlaps(o, B)) show.add(o);
    }
    for (const B of this.shown) if (!show.has(B)) B.m.visible = false;
    let tris = 0; for (const B of show) { B.m.visible = true; tris += B.m.userData.tris; }
    this.shown = show; this.stats.blocks = show.size; this.stats.tris = tris;
  }
  dispose() { for (const B of this.blocks.values()) if (B.m) B.m.geometry.dispose(); this.group.removeFromParent(); }
}
const overlaps = (a, b) => a.x0 < b.x0 + b.s && b.x0 < a.x0 + a.s && a.z0 < b.z0 + b.s && b.z0 < a.z0 + a.s;
