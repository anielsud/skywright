// Cumulus clouds as lit, depth-sorted sprites. Each puff carries a normal/thickness sprite so it shades
// like a lumpy ball, a precomputed "how much cloud is between me and the sun" factor so cloud bodies
// self-shadow (dark bases, bright sunny tops), a flat cut at the condensation level, and forward
// scattering for silver linings. Cheap enough for tablets: one instanced draw, no raymarching.
import * as THREE from 'three';
import { makeNoise, mulberry32 } from './noise.js';
import { puffsK } from './paintK.js';
import { noWorld } from './worldK.js';

// 2x2 atlas of puff sprites. RG: normal xy, B: thickness, A: density.
let atlas = null;
const PUFF = 128; // texels a puff
export function puffPixels() {
  const r = mulberry32(5), all = Array.from({ length: 4 }, () => { // a few overlapping blobs make a cauliflower outline
    const blobs = [[0, -0.05, 0.36]]; for (let i = 0; i < 6; i++) { const a = r() * Math.PI * 2, d = 0.1 + r() * 0.17; blobs.push([Math.cos(a) * d, Math.sin(a) * d * 0.8 + 0.03, 0.14 + r() * 0.12]); } return blobs; });
  const k = puffsK(PUFF, all.flat(2)); if (k) return k; // (compiled; the rest: the same without)
  const T = PUFF, S = T * 2, data = new Uint8Array(S * S * 4), n = makeNoise(17);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * T, oy = Math.floor(v / 2) * T, blobs = all[v];
    const hgt = new Float32Array(T * T);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const px = (x + 0.5) / T - 0.5, py = (y + 0.5) / T - 0.5;
      let h = 0; const edge = Math.max(0, Math.min(1, (0.5 - Math.hypot(px, py)) * 12)); if (!edge) continue; // (nothing there: its noise not asked for)
      for (const [bx, by, br] of blobs) { const d2 = (px - bx) ** 2 + (py - by) ** 2; if (d2 < br * br) h = Math.max(h, Math.sqrt(br * br - d2) / 0.36); }
      const ns = n.fbm(px * 5 + v * 13, py * 5, 3) * 0.6 + n.fbm(px * 13 + v * 7, py * 13, 3) * 0.3;
      // eroded more at the rim than in the core: soft, wispy edges instead of a disc outline
      const rim = 1 - Math.min(1, h * 1.6);
      h = Math.max(0, h * 0.85 + ns * (0.18 + 0.4 * rim));
      h *= edge; // never touch the quad edge
      hgt[y * T + x] = h;
    }
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const h = hgt[y * T + x], g = (xx, yy) => hgt[Math.min(T - 1, Math.max(0, yy)) * T + Math.min(T - 1, Math.max(0, xx))];
      let nx = (g(x - 4, y) - g(x + 4, y)) * 5, ny = (g(x, y - 4) - g(x, y + 4)) * 5;
      const l = Math.hypot(nx, ny, 1); nx /= l; ny /= l;
      const i = ((oy + y) * S + ox + x) * 4;
      data[i] = (nx * 0.5 + 0.5) * 255; data[i + 1] = (ny * 0.5 + 0.5) * 255;
      data[i + 2] = Math.min(1, h) * 255;
      const a = Math.min(1, Math.max(0, (h - 0.03) * 1.9)); data[i + 3] = Math.pow(a * a * (3 - 2 * a), 1.2) * 255;
    }
  }
  return data;
}
function puffAtlas() {
  if (atlas) return atlas;
  return (atlas = { data: puffPixels(), width: PUFF * 2, height: PUFF * 2 });
}


// The cumulus: kept, laid out, lit, wrapped round the camera and drawn in C++ (kern/skies.h CloudField; gfx/layers/clouds.js), in the session's module. list: the clouds as
// the thermals under them read them ({ x, z, r, base }: World.layoutClouds).
export class CloudField {
  constructor(capacity = 2400) {
    const E = (this.E = noWorld().E); this.p = E.cloudsNew(capacity) >>> 0; this.capacity = capacity; this.visible = true; this.atlas = puffAtlas(); this.list = []; this.users = 1;
    /* (litColor, shadeColor: read by the smoke particles so they match the clouds) */
    this.uniforms = {
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, ambTop: { value: new THREE.Color(0.4, 0.5, 0.65) }, ambBottom: { value: new THREE.Color(0.2, 0.22, 0.25) }, opacity: { value: 1 },
      litColor: { value: new THREE.Color(1, 1, 1) }, shadeColor: { value: new THREE.Color(0.6, 0.65, 0.72) },
    };
  }
  get count() { return this.p ? this.E.cloudsCount(this.p) : 0; }
  // weather: {clouds, storm, cover}; detail: 0.4..1 (fewer, bigger puffs on slow devices)
  layout(seed, W, base, detail) { if (!this.p) return; const n = this.E.cloudsLay(this.p, seed, W.clouds, W.storm ? 1 : 0, W.cover ? 1 : 0, base, detail); this.list = Array.from({ length: n }, () => ({ x: 0, z: 0, r: 0, base: 0 })); this.tell(); }
  tell() { const n = this.list.length, A = new Float64Array(this.E.memory.buffer, this.E.cloudsAt(this.p) >>> 0, n * 8); this.list.forEach((c, i) => { c.x = A[i * 8]; c.z = A[i * 8 + 2]; c.r = A[i * 8 + 3]; c.base = A[i * 8 + 5]; }); }
  light(d) { if (this.p) this.E.cloudsLight(this.p, d.x, d.y, d.z); }
  // clouds live in a 26 km square that wraps around the camera
  wrap(at) { if (!this.p) return; this.E.cloudsWrap(this.p, at.x, at.z); this.tell(); }
  inCloud(p) { return this.p ? this.E.cloudsIn(this.p, p.x, p.y, p.z) : 0; }
  // kept while the World (one user) or a layer drawing it needs it
  hold() { this.users++; }
  let() { if (--this.users || !this.p) return; this.E.cloudsFree(this.p); this.p = 0; }
}

// Overcast deck: a noise-textured layer. From below it is a lumpy grey ceiling, from above a sunlit sea of cloud.
// upper: 1 for the higher of the two. A 60 km square at height y, kept under the camera; order: 1 under the clouds, 3 over them.
export class CloudDeck {
  constructor(y, upper) {
    this.visible = true; this.order = 1; this.x = 0; this.y = y; this.z = 0;
    this.u = {
      off: { value: new THREE.Vector2() }, below: { value: new THREE.Color(0.5, 0.52, 0.55) }, lit: { value: new THREE.Color(1, 1, 1) },
      amb: { value: new THREE.Color(0.4, 0.45, 0.55) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, opacity: { value: 1 }, upper: { value: upper },
    };
  }
}
