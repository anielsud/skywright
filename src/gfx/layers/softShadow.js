// The vehicle's shadow at Low and Medium (#642), which have no shadow map (on the tablet the cheapest one cost 25-40 ms a
// frame): one small patch draped on the ground where the sun puts the vehicle's shadow, darkened by the vehicle's own
// outline seen from above, blurred. Material: gfx/materials/soft_shadow.mat.
//   the outline   drawn once into a small texture from the vehicle's meshes (outlineOf), again when parts come off
//   the patch     N x N cells of the outline's plane, placed by the vehicle's attitude and slid along the light to the
//                 ground each frame, so it turns and narrows with a bank and lies on slopes, decks and water. A corner of
//                 it past an edge (a bridge's, a cliff's) is not drawn: its height is another ground's
// Only near the ground (FADE), and weaker under cloud and at night, where it falls straight down. It lies on the ground only:
// nothing falls on roofs or walls, and nothing but the player's vehicle casts one.
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';

/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up") */
export const OUTPUTS = { 'F.ac.softShadow': [{ output: 'soft_shadow', tiers: ['low', 'medium'] }] };

const N = 8, TEX = 96, FADE = [120, 300]; /* (m above the ground: full to, gone at) */
export const SOFT_SHADOW = { sun: 0.5, dull: 0.22, lift: 0.06, minY: 0.3 }; /* (the darkness in sun, and under cloud or at night; m over the ground; the lowest light the shadow is stretched by) */

// the vehicle from above in its own frame: { data (RGBA, alpha the blurred outline), cx, cz, hx, hz }
export function outlineOf(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), p = new THREE.Vector3(), sets = [], drawn = (o) => { for (let q = o; q && q !== root; q = q.parent) if (!q.visible) return false; return true; };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  root.traverse((o) => {
    const A = o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry?.attributes?.position; if (!A || (Array.isArray(o.material) ? o.material[0] : o.material)?.transparent || !drawn(o)) return;
    m.multiplyMatrices(inv, o.matrixWorld); const xz = new Float32Array(A.count * 2);
    for (let i = 0; i < A.count; i++) { p.fromBufferAttribute(A, i).applyMatrix4(m); xz[i * 2] = p.x; xz[i * 2 + 1] = p.z; if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; }
    sets.push([xz, o.geometry.index?.array]);
  });
  if (!(x1 > x0)) return null;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) * 0.58 + 0.2, hz = (z1 - z0) * 0.58 + 0.2; let a = new Float32Array(TEX * TEX); /* (a margin for the blur) */
  const X = (x) => ((x - cx) / hx * 0.5 + 0.5) * TEX - 0.5, Z = (z) => ((z - cz) / hz * 0.5 + 0.5) * TEX - 0.5, at = (i, j) => { if (i >= 0 && j >= 0 && i < TEX && j < TEX) a[j * TEX + i] = 1; };
  for (const [xz, ix] of sets) for (let t = 0, n = ix ? ix.length : xz.length / 2; t + 2 < n; t += 3) {
    const [i, j, k] = ix ? [ix[t], ix[t + 1], ix[t + 2]] : [t, t + 1, t + 2], ax = X(xz[i * 2]), az = Z(xz[i * 2 + 1]), bx = X(xz[j * 2]), bz = Z(xz[j * 2 + 1]), ex = X(xz[k * 2]), ez = Z(xz[k * 2 + 1]);
    at(Math.round((ax + bx + ex) / 3), Math.round((az + bz + ez) / 3)); /* (thinner than a texel: its middle) */
    const D = (bx - ax) * (ez - az) - (ex - ax) * (bz - az); if (Math.abs(D) < 1e-6) continue;
    for (let y = Math.ceil(Math.min(az, bz, ez)); y <= Math.max(az, bz, ez); y++) for (let x = Math.ceil(Math.min(ax, bx, ex)); x <= Math.max(ax, bx, ex); x++) {
      const u = ((x - ax) * (ez - az) - (ex - ax) * (y - az)) / D, v = ((bx - ax) * (y - az) - (x - ax) * (bz - az)) / D; if (u >= 0 && v >= 0 && u + v <= 1) at(x, y);
    }
  }
  for (let pass = 0; pass < 4; pass++) { /* (a 3-texel box along each axis, twice) */
    const b = new Float32Array(TEX * TEX), s = pass & 1 ? TEX : 1;
    for (let j = 1; j < TEX - 1; j++) for (let i = 1; i < TEX - 1; i++) { const o = j * TEX + i; b[o] = (a[o - s] + a[o] + a[o + s]) / 3; }
    a = b;
  }
  const data = new Uint8Array(TEX * TEX * 4); for (let i = 0; i < a.length; i++) data[i * 4 + 3] = Math.round(a[i] * 255);
  return { data, cx, cz, hx, hz };
}

const c = new THREE.Vector3(), L = new THREE.Vector3(), q = new THREE.Vector3();
registerLayer({
  id: 'F.ac.softShadow', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const F = ctx.flight; if (!F?.ac?.root || F.world.q.shadows) return; /* (High, Ultra: the real one) */
    const g = ctx.gfx, mat = await ctx.material('soft_shadow'), n = N + 1;
    const tex = ctx.texture({ width: TEX, height: TEX, format: 'rgba8' }), uv = new Float32Array(n * n * 2), ix = new Uint16Array(N * N * 6), pos = new Float32Array(n * n * 3), k = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) uv.set([i / N, j / N], (j * n + i) * 2);
    for (let j = 0, t = 0; j < N; j++) for (let i = 0; i < N; i++, t += 6) { const a = j * n + i; ix.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], t); }
    const mesh = ctx.mesh({ vertexCount: n * n, indexCount: ix.length, indices: ix, aabb: { center: [0, 0, 0], half: [1e5, 1e4, 1e5] },
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }], buffers: [pos, k, uv] });
    const mi = ctx.instance(mat);
    g.setTexture(mi, 'map', tex, SAMPLER.make({ min: 'linear', mag: 'linear' }));
    g.setState(mi, { depthWrite: false, depthTest: true, polygonOffset: [-2, -4] });
    const d = ctx.drawable({ mesh, mi, culling: false, hidden: true });
    g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); /* (first of the see-through things: it is on the ground) */
    ctx.soft = { tex, mesh, mi, d, pos, k, vis: false, O: null, ac: null, parts: -1 };
  },
  update(ctx) {
    const S = ctx.soft; if (!S) return;
    const g = ctx.gfx, F = ctx.flight, W = F.world, ac = F.ac, root = ac?.root;
    let on = ctx.on && !!root && root.visible && !!root.parent, k = 0, h = 0;
    if (on) {
      c.copy(ac.x); h = c.y - Math.max(W.groundAt(c.x, c.z, c.y).h, -1e3);
      k = 1 - THREE.MathUtils.smoothstep(h, FADE[0], FADE[1]); on = k > 0.01 && h > -5;
    }
    if (on) {
      let parts = 0; for (const p of ac.parts) if (p.alive) parts++;
      if (S.ac !== ac || S.parts !== parts) { S.ac = ac; S.parts = parts; S.O = outlineOf(root); if (S.O) g.textureData(S.tex, S.O.data, { width: TEX, height: TEX }); }
      on = !!S.O;
    }
    if (on) {
      const O = S.O, sun = W.sun, e = (0.2126 * sun.color.r + 0.7152 * sun.color.g + 0.0722 * sun.color.b) * sun.intensity * Math.max(0, W.lightDir.y), lit = THREE.MathUtils.smoothstep(e, 0.05, 0.8), n = N + 1;
      L.copy(W.lightDir); L.y = Math.max(L.y, SOFT_SHADOW.minY); L.x *= lit; L.z *= lit; L.multiplyScalar(1 / L.y); /* (straight down as the sun goes) */
      root.updateMatrixWorld(); const tol = 1.5 + 0.6 * Math.max(O.hx, O.hz); let base = null;
      for (let t = -1; t < n * n; t++) { /* (-1: its middle, whose ground is the one it lies on) */
        const i = t < 0 ? N / 2 : t % n, j = t < 0 ? N / 2 : Math.floor(t / n);
        q.set(O.cx + (i / N * 2 - 1) * O.hx, 0, O.cz + (j / N * 2 - 1) * O.hz).applyMatrix4(root.matrixWorld);
        const drop = Math.max(0, q.y - (base ?? c.y - h)), x = q.x - L.x * drop, z = q.z - L.z * drop, y = W.groundAt(x, z, c.y).h;
        if (t < 0) { base = y; continue; }
        const o = t * 3; S.pos[o] = x; S.pos[o + 1] = y + SOFT_SHADOW.lift; S.pos[o + 2] = z; S.k[o] = Math.abs(y - base) < tol ? 1 : 0;
      }
      g.meshData(S.mesh, 0, S.pos); g.meshData(S.mesh, 1, S.k);
      g.setParam(S.mi, 'k', 'float', k * (SOFT_SHADOW.dull + (SOFT_SHADOW.sun - SOFT_SHADOW.dull) * lit));
    }
    if (on !== S.vis) { g.visibility([S.d], on); S.vis = on; }
  },
});
