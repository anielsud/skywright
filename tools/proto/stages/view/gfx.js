// GPU side: screen-space fat lines, pixel-size points, meshes, draped images, and the drape height grid.
import * as THREE from 'three';

// Shared uniforms: viewport size (for pixel widths) and the whisker scale.
const _c = new THREE.Color();
const lin = c => { _c.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; };   // sRGB hex -> linear for three's lit materials
export const U = { res: { value: new THREE.Vector2(1, 1) }, ws: { value: 1 } };

const LINE_VS = `
attribute vec2 corner; attribute vec3 iA; attribute vec3 iB; attribute vec3 cA; attribute vec3 cB;
uniform vec2 res; uniform float width; uniform float bias; uniform float ws; uniform float useWs;
varying vec3 vC;
void main() {
  vec3 b = mix(iB, iA + (iB - iA) * ws, useWs);
  vec4 pa = projectionMatrix * modelViewMatrix * vec4(iA, 1.0);
  vec4 pb = projectionMatrix * modelViewMatrix * vec4(b, 1.0);
  vec2 sa = pa.xy / max(pa.w, 1e-3) * res, sb = pb.xy / max(pb.w, 1e-3) * res;
  vec2 d = sb - sa; float l = length(d); vec2 dir = l > 1e-4 ? d / l : vec2(1.0, 0.0); vec2 n = vec2(-dir.y, dir.x);
  vec4 p = mix(pa, pb, corner.x);
  p.xy += (n * corner.y + dir * (corner.x * 2.0 - 1.0)) * width / res * p.w;
  p.z -= bias * p.w;
  vC = mix(cA, cB, corner.x);
  gl_Position = p;
}`;
const LINE_FS = `uniform float opacity; varying vec3 vC; void main() { gl_FragColor = vec4(vC, opacity); }`;

let QUAD = null;
function quad() {
  if (QUAD) return QUAD;
  QUAD = new Float32Array([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1]); return QUAD;
}

// segs: Float32Array (ax,ay,az,bx,by,bz) per segment; cols: Float32Array (rgb at a, rgb at b) per segment.
export function fatLines(segs, cols, { width = 2, bias = 0.0004, opacity = 1, whisker = false, overlay = false } = {}) {
  const g = new THREE.InstancedBufferGeometry(), n = segs.length / 6;
  g.setAttribute('corner', new THREE.BufferAttribute(quad(), 2));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
  const ib = new THREE.InstancedInterleavedBuffer(segs, 6, 1), ic = new THREE.InstancedInterleavedBuffer(cols, 6, 1);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 3, 3));
  g.setAttribute('cA', new THREE.InterleavedBufferAttribute(ic, 3, 0)); g.setAttribute('cB', new THREE.InterleavedBufferAttribute(ic, 3, 3));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: opacity < 1 || overlay, depthTest: !overlay, depthWrite: !overlay && opacity >= 1,
    uniforms: { res: U.res, ws: U.ws, width: { value: width * (window.devicePixelRatio || 1) }, bias: { value: bias }, opacity: { value: opacity }, useWs: { value: whisker ? 1 : 0 } },
  });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; if (overlay) o.renderOrder = 20; else if (opacity < 1) o.renderOrder = 5;
  return o;
}

const PT_VS = `
attribute vec3 p2; attribute vec3 color; uniform float size; uniform float ws; uniform float useWs; uniform float bias; varying vec3 vC;
void main() {
  vec3 p = mix(position, position + (p2 - position) * ws, useWs);
  vec4 c = projectionMatrix * modelViewMatrix * vec4(p, 1.0); c.z -= bias * c.w; gl_Position = c;
  gl_PointSize = size; vC = color;
}`;
const PT_FS = `uniform float opacity; uniform float ring; varying vec3 vC;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  if (ring > 0.5) { if (r < 0.35) discard; gl_FragColor = vec4(r < 0.6 ? vC : vec3(0.05), opacity); return; }
  gl_FragColor = vec4(vC, opacity); }`;

// pos: Float32Array xyz; col: Float32Array rgb; p2 (optional): whisker end points, then the point is drawn at the scaled end.
export function pointsObj(pos, col, { size = 3, p2 = null, opacity = 1, bias = 0.0004, overlay = false, ring = false } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('p2', new THREE.BufferAttribute(p2 || pos, 3));
  const m = new THREE.ShaderMaterial({
    vertexShader: PT_VS, fragmentShader: PT_FS, transparent: opacity < 1 || overlay, depthTest: !overlay, depthWrite: !overlay,
    uniforms: { size: { value: size * (window.devicePixelRatio || 1) }, ws: U.ws, useWs: { value: p2 ? 1 : 0 }, bias: { value: bias }, opacity: { value: opacity }, ring: { value: ring ? 1 : 0 } },
  });
  const o = new THREE.Points(g, m); o.frustumCulled = false; if (overlay) o.renderOrder = 21;
  return o;
}

// Final / any mesh: flat shaded; per-triangle colours from tricat need non-indexed geometry.
export function meshObj(V, T, tricat, catRgb) {
  let g;
  if (tricat) {
    const nt = T.length / 3, P = new Float32Array(nt * 9), C = new Float32Array(nt * 9);
    for (let t = 0; t < nt; t++) {
      const c = lin(catRgb(tricat[t]));
      for (let k = 0; k < 3; k++) { const v = T[t * 3 + k] * 3, o = t * 9 + k * 3; P[o] = V[v]; P[o + 1] = V[v + 1]; P[o + 2] = V[v + 2]; C[o] = c[0]; C[o + 1] = c[1]; C[o + 2] = c[2]; }
    }
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  } else {
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(V, 3)); g.setIndex(new THREE.BufferAttribute(T, 1));
  }
  g.computeBoundingSphere();
  const m = new THREE.MeshLambertMaterial({ color: tricat ? 0xffffff : 0x9a9c98, vertexColors: !!tricat, flatShading: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  return new THREE.Mesh(g, m);
}

// An image layer: projected straight down onto the drape surface when there is one, else a flat plane at y0.
const IMG_VS = `uniform vec4 box; varying vec2 vUv; void main() { vUv = (position.xz - box.xy) / (box.zw - box.xy);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const IMG_FS = `uniform sampler2D map; uniform float opacity; varying vec2 vUv;
void main() { if (vUv.x < 0.0 || vUv.y < 0.0 || vUv.x > 1.0 || vUv.y > 1.0) discard; vec4 c = texture2D(map, vUv); if (c.a < 0.02) discard;
  gl_FragColor = vec4(c.rgb, c.a * opacity); }`;
export function imageObj(tex, box, drapeGeom, y0) {
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const g = drapeGeom || (() => { const p = new THREE.PlaneGeometry(box[2] - box[0], box[3] - box[1]); p.rotateX(-Math.PI / 2);
    p.translate((box[0] + box[2]) / 2, y0, (box[1] + box[3]) / 2); return p; })();
  const m = new THREE.ShaderMaterial({ vertexShader: IMG_VS, fragmentShader: IMG_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { map: { value: tex }, box: { value: new THREE.Vector4(...box) }, opacity: { value: 0.9 } },
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  const o = new THREE.Mesh(g, m); o.renderOrder = 2; return o;
}

// Filled polygons (triangulated in plan, heights per vertex), translucent.
export function polyFill(tris /* Float32Array xyz */, cols /* rgb per vertex */) {
  for (let i = 0; i < cols.length; i += 3) cols.set(lin(cols.subarray(i, i + 3)), i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(tris, 3)); g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const o = new THREE.Mesh(g, m); o.renderOrder = 3; return o;
}

// Height grid rasterised from a mesh (scene coords), used to drape layers that carry no heights. Where surfaces stack
// (bridges) it keeps the top one.
export class Drape {
  constructor(V, T, box, tricat = null) {
    const size = Math.max(box[2] - box[0], box[3] - box[1]); this.cell = Math.max(0.5, size / 1024);
    this.x0 = box[0]; this.z0 = box[1]; this.nx = Math.ceil((box[2] - box[0]) / this.cell) + 1; this.nz = Math.ceil((box[3] - box[1]) / this.cell) + 1;
    const nx = this.nx, nz = this.nz, c = this.cell, G = new Float32Array(nx * nz).fill(NaN), K = this.K = tricat ? new Uint8Array(nx * nz).fill(255) : null;
    let tc = 255;
    const put = (i, j, h) => { if (i >= 0 && j >= 0 && i < nx && j < nz) { const k = j * nx + i; if (!(G[k] >= h)) { G[k] = h; if (K) K[k] = tc; } } };
    for (let t = 0; t < T.length; t += 3) {
      if (K) tc = tricat[t / 3];
      const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3;
      const ax = (V[a] - this.x0) / c, az = (V[a + 2] - this.z0) / c, bx = (V[b] - this.x0) / c, bz = (V[b + 2] - this.z0) / c, dx = (V[d] - this.x0) / c, dz = (V[d + 2] - this.z0) / c;
      const ay = V[a + 1], by = V[b + 1], dy = V[d + 1];
      put(Math.round(ax), Math.round(az), ay); put(Math.round(bx), Math.round(bz), by); put(Math.round(dx), Math.round(dz), dy);
      const den = (bz - dz) * (ax - dx) + (dx - bx) * (az - dz); if (Math.abs(den) < 1e-9) continue;
      const i0 = Math.ceil(Math.min(ax, bx, dx)), i1 = Math.floor(Math.max(ax, bx, dx)), j0 = Math.ceil(Math.min(az, bz, dz)), j1 = Math.floor(Math.max(az, bz, dz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const l1 = ((bz - dz) * (i - dx) + (dx - bx) * (j - dz)) / den, l2 = ((dz - az) * (i - dx) + (ax - dx) * (j - dz)) / den, l3 = 1 - l1 - l2;
        if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) put(i, j, l1 * ay + l2 * by + l3 * dy);
      }
    }
    // fill holes from neighbours; whatever stays empty (outside the mesh) gets the low ground level
    const f = []; for (let k = 0; k < G.length; k++) if (Number.isFinite(G[k])) f.push(G[k]);
    f.sort((p, q) => p - q); this.base = f.length ? f[Math.floor(f.length * 0.02)] : 0;
    for (let pass = 0; pass < 24; pass++) {
      let left = 0; const H = G.slice();
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i; if (Number.isFinite(G[k])) continue; let s = 0, n = 0;
        if (i > 0 && Number.isFinite(G[k - 1])) { s += G[k - 1]; n++; } if (i < nx - 1 && Number.isFinite(G[k + 1])) { s += G[k + 1]; n++; }
        if (j > 0 && Number.isFinite(G[k - nx])) { s += G[k - nx]; n++; } if (j < nz - 1 && Number.isFinite(G[k + nx])) { s += G[k + nx]; n++; }
        if (n) H[k] = s / n; else left++;
      }
      G.set(H); if (!left) break;
    }
    for (let k = 0; k < G.length; k++) if (!Number.isFinite(G[k])) G[k] = this.base;
    this.G = G; let mx = -Infinity; for (const v of G) if (v > mx) mx = v; this.top = mx;
  }
  cat(x, z) {
    if (!this.K) return 255; const i = Math.round((x - this.x0) / this.cell), j = Math.round((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? 255 : this.K[j * this.nx + i];
  }
  inside(x, z) { return x >= this.x0 && z >= this.z0 && x <= this.x0 + (this.nx - 1) * this.cell && z <= this.z0 + (this.nz - 1) * this.cell; }
  // first hit of a ray (origin o, direction d, both in the surface's local coords) by marching the grid
  march(o, d) {
    let t = 0; if (d.y < 0 && o.y > this.top) t = (o.y - this.top) / -d.y;
    const hxz = Math.hypot(d.x, d.z), dt = hxz > 1e-9 ? this.cell * 0.5 / hxz : 1e9;
    if (hxz <= 1e-9) { return this.inside(o.x, o.z) ? { x: o.x, y: this.h(o.x, o.z), z: o.z } : null; }
    let prev = null;
    for (let n = 0; n < 20000; n++, t += dt) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < this.base - 50) return null;
      if (this.inside(x, z)) { const g = this.h(x, z); if (y <= g) return { x, y: g, z }; prev = 1; }
      else if (prev) return null;
    }
    return null;
  }
  // the grid as a surface (for draping images over the whole box, and as quiet ground context)
  geometry(maxN = 400) {
    const st = Math.max(1, Math.ceil(Math.max(this.nx, this.nz) / maxN)), nx = Math.floor((this.nx - 1) / st) + 1, nz = Math.floor((this.nz - 1) / st) + 1;
    const P = new Float32Array(nx * nz * 3), I = new Uint32Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3; P[k] = this.x0 + i * st * this.cell; P[k + 2] = this.z0 + j * st * this.cell; P[k + 1] = this.G[(j * st) * this.nx + i * st]; }
    let q = 0; for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; I.set([a, c, b, b, c, d], q); q += 6; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
  }
  h(x, z) {
    const fx = Math.max(0, Math.min(this.nx - 1.001, (x - this.x0) / this.cell)), fz = Math.max(0, Math.min(this.nz - 1.001, (z - this.z0) / this.cell));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * this.nx + i, G = this.G;
    return (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + this.nx] * (1 - u) + G[k + this.nx + 1] * u) * v;
  }
}
