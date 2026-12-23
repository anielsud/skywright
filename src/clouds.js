// Cumulus clouds as lit, depth-sorted sprites. Each puff carries a normal/thickness sprite so it shades
// like a lumpy ball, a precomputed "how much cloud is between me and the sun" factor so cloud bodies
// self-shadow (dark bases, bright sunny tops), a flat cut at the condensation level, and forward
// scattering for silver linings. Cheap enough for tablets: one instanced draw, no raymarching.
import * as THREE from 'three';
import { FOG } from './shaders.js';
import { makeNoise, mulberry32 } from './noise.js';
import { puffsK } from './paintK.js';

// 2x2 atlas of puff sprites. RG: normal xy, B: thickness, A: density.
const ST = 14; // floats per puff in the source array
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
  const t = new THREE.DataTexture(puffPixels(), PUFF * 2, PUFF * 2, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return (atlas = t);
}


export class CloudField {
  // lite (Low, #480): the haze per vertex (shaders.js fogLite)
  constructor(capacity = 2400, { lite = false } = {}) {
    this.capacity = capacity; this.count = 0;
    const g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
    this.aPos = new Float32Array(capacity * 3); this.aSRV = new Float32Array(capacity * 3); this.aLight = new Float32Array(capacity * 4); this.aCloud = new Float32Array(capacity * 4);
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.aPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iSRV', new THREE.InstancedBufferAttribute(this.aSRV, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iLight', new THREE.InstancedBufferAttribute(this.aLight, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iCloud', new THREE.InstancedBufferAttribute(this.aCloud, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0; this.geo = g;
    // litColor/shadeColor are read by the smoke particles so they match the clouds
    this.uniforms = {
      map: { value: puffAtlas() }, camRight: { value: new THREE.Vector3(1, 0, 0) }, camUp: { value: new THREE.Vector3(0, 1, 0) },
      fogColor: { value: new THREE.Color(0xbfd1e5) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) },
      ambTop: { value: new THREE.Color(0.4, 0.5, 0.65) }, ambBottom: { value: new THREE.Color(0.2, 0.22, 0.25) }, opacity: { value: 1 },
      litColor: { value: new THREE.Color(1, 1, 1) }, shadeColor: { value: new THREE.Color(0.6, 0.65, 0.72) },
      ...FOG,
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, defines: lite ? { FOG_LITE: 1 } : {} });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    // runs for whatever camera renders, so it is right even while the sim is paused
    this.mesh.onBeforeRender = (r, s, cam) => this.updateCamera(cam);
    this.src = new Float32Array(capacity * ST); // x y z size rot variant trans hfrac alpha base | cloud centre xyz, r/ry
    this.order = []; this.lastSort = new THREE.Vector3(1e9, 0, 0);
    this.list = []; // per cloud: {x,y,z,r,ry,first,count,base,top}
  }

  // weather: {clouds, storm, cover}; detail: 0.4..1 (fewer, bigger puffs on slow devices)
  layout(seed, W, base, detail) {
    const r = mulberry32(seed), n = Math.round(W.clouds * 70 * Math.min(1, detail + 0.2));
    this.list = []; let k = 0;
    const per = (big) => Math.round((18 + 30 * big) * detail);
    for (let c = 0; c < n && k < this.capacity - 8; c++) {
      const cx = (r() - 0.5) * 26000, cz = (r() - 0.5) * 26000;
      const big = 0.6 + r() * 1.1 * (W.storm ? 1.5 : 1);
      const R = 380 * big, H = R * (0.75 + r() * 0.5) * (W.storm ? 2.6 : 1) * (W.cover ? 0.6 : 1);
      const cb = base + (r() - 0.5) * 80;
      const cl = { x: cx, y: cb + H * 0.45, z: cz, r: R * 1.1, ry: H * 0.6, first: k, count: 0, base: cb, top: cb + H };
      const np = per(big), sizeK = 1 / Math.sqrt(detail);
      for (let p = 0; p < np && k < this.capacity; p++) {
        const f = Math.pow(r(), 1.4); // more puffs low down: a broad base, a narrower cauliflower top
        const rad = R * Math.sqrt(Math.max(0.04, 1 - f * f)) * Math.sqrt(r());
        const a = r() * Math.PI * 2;
        const size = R * (0.95 - 0.4 * f) * (0.75 + r() * 0.5) * sizeK * (W.storm ? 1.15 : 1);
        const px = cx + Math.cos(a) * rad * 1.3, pz = cz + Math.sin(a) * rad;
        const py = cb + f * H + size * 0.18;
        const o = k * ST; const s = this.src;
        s[o] = px; s[o + 1] = py; s[o + 2] = pz; s[o + 3] = size; s[o + 4] = r() * 6.283; s[o + 5] = Math.floor(r() * 4);
        s[o + 6] = 1; s[o + 7] = Math.min(1, Math.max(0, (py - cb) / H)); s[o + 8] = 0.85 + r() * 0.15; s[o + 9] = cb;
        s[o + 10] = cx; s[o + 11] = cb + H * 0.3; s[o + 12] = cz; s[o + 13] = R / H;
        k++;
      }
      cl.count = k - cl.first; this.list.push(cl);
    }
    this.count = k; this.geo.instanceCount = k;
    this.lastSort.set(1e9, 0, 0);
  }

  // per-puff transmittance towards the light: ray from the puff centre through its neighbours
  light(dir) {
    const s = this.src, dx = dir.x, dy = dir.y, dz = dir.z;
    for (const cl of this.list) {
      const sig = 2.8 / cl.r;
      for (let i = cl.first; i < cl.first + cl.count; i++) {
        const oi = i * ST, x = s[oi], y = s[oi + 1], z = s[oi + 2];
        let od = s[oi + 3] * 0.2;
        for (let j = cl.first; j < cl.first + cl.count; j++) {
          if (j === i) continue;
          const oj = j * ST, rr = s[oj + 3] * 0.4, ex = s[oj] - x, ey = s[oj + 1] - y, ez = s[oj + 2] - z;
          const t = ex * dx + ey * dy + ez * dz; if (t <= 0) continue;
          const d2 = ex * ex + ey * ey + ez * ez - t * t; if (d2 < rr * rr) od += 2 * Math.sqrt(rr * rr - d2) * 0.5;
        }
        s[oi + 6] = 0.12 + 0.88 * Math.exp(-od * sig);
      }
    }
    this.lastSort.set(1e9, 0, 0);
  }

  // clouds live in a 26 km square that wraps around the camera
  wrap(cp) {
    const S = 26000, wrap = (v, c) => c + ((((v - c + S / 2) % S) + S) % S) - S / 2, s = this.src;
    for (const cl of this.list) {
      const nx = wrap(cl.x, cp.x), nz = wrap(cl.z, cp.z), dx = nx - cl.x, dz = nz - cl.z;
      if (!dx && !dz) continue;
      cl.x = nx; cl.z = nz;
      for (let i = cl.first; i < cl.first + cl.count; i++) { const o = i * ST; s[o] += dx; s[o + 2] += dz; s[o + 10] += dx; s[o + 12] += dz; }
    }
    this.lastSort.set(1e9, 0, 0);
  }

  inCloud(p) {
    let best = 0;
    for (const c of this.list) { const d = Math.hypot(p.x - c.x, (p.y - c.y) * (c.r / c.ry), p.z - c.z); if (d < c.r) best = Math.max(best, 1 - d / c.r); }
    return best;
  }

  updateCamera(camera) {
    camera.updateMatrixWorld();
    this.uniforms.camRight.value.setFromMatrixColumn(camera.matrixWorld, 0);
    this.uniforms.camUp.value.setFromMatrixColumn(camera.matrixWorld, 1);
    const cp = camera.getWorldPosition(_v);
    if (cp.distanceToSquared(this.lastSort) > 25 * 25) { this.lastSort.copy(cp); this.sort(cp); }
  }

  // back-to-front so the lit tops and shadowed bases layer correctly
  sort(cp) {
    const n = this.count, s = this.src;
    if (this.order.length !== n) { this.order = Array.from({ length: n }, (_, i) => i); this.key = new Float32Array(n); }
    const key = this.key;
    for (let i = 0; i < n; i++) { const o = i * ST, x = s[o] - cp.x, y = s[o + 1] - cp.y, z = s[o + 2] - cp.z; key[i] = x * x + y * y + z * z; }
    this.order.sort((a, b) => key[b] - key[a]);
    const P = this.aPos, R = this.aSRV, L = this.aLight, C = this.aCloud;
    for (let k = 0; k < n; k++) {
      const o = this.order[k] * ST;
      P[k * 3] = s[o]; P[k * 3 + 1] = s[o + 1]; P[k * 3 + 2] = s[o + 2];
      R[k * 3] = s[o + 3]; R[k * 3 + 1] = s[o + 4]; R[k * 3 + 2] = s[o + 5];
      L[k * 4] = s[o + 6]; L[k * 4 + 1] = s[o + 7]; L[k * 4 + 2] = s[o + 8]; L[k * 4 + 3] = s[o + 9];
      C[k * 4] = s[o + 10]; C[k * 4 + 1] = s[o + 11]; C[k * 4 + 2] = s[o + 12]; C[k * 4 + 3] = s[o + 13];
    }
    for (const k of ['iPos', 'iSRV', 'iLight', 'iCloud']) { const at = this.geo.attributes[k]; at.clearUpdateRanges?.(); at.addUpdateRange?.(0, n * at.itemSize); at.needsUpdate = true; }
  }

  dispose() { this.geo.dispose(); this.mesh.material.dispose(); }
}
const _v = new THREE.Vector3();

// Overcast deck: a noise-textured layer. From below it is a lumpy grey ceiling, from above a sunlit sea of cloud.
export function deckMaterial(noiseTex) {
  const U = {
    noiseTex: { value: noiseTex }, off: { value: new THREE.Vector2() }, below: { value: new THREE.Color(0.5, 0.52, 0.55) }, lit: { value: new THREE.Color(1, 1, 1) },
    amb: { value: new THREE.Color(0.4, 0.45, 0.55) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, opacity: { value: 1 }, upper: { value: 0 }, fogColor: { value: new THREE.Color() },
    ...FOG,
  };
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
}
