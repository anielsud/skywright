// The player's landing lights at night in New mode (#642 P9): the beams in the air in front of the landing lamps and
// the pool of light the landing light throws on the ground (src/navLights.js NavLights: F.nav). The lamps themselves
// (point sprites) are the vehicle layer's. Notes: src/gfx/layers/notes/effects.md.
//
//   build side   navLights.js: NavLights.update decides each beam's strength (the lamp on, the night, the haze) and the
//                spot's intensity; the beams are meshes in the vehicle's tree, the spot a three SpotLight aimed at a
//                target in that tree
//   Classic      unchanged: the beam meshes; the SpotLight, which three adds to every lit program after dark
//   New          this layer: each beam one drawable (landing_beam_low, additive), its transform and strength while it
//                shows; the pool ONE decal quad lying on the ground under the spot's cone (landing_pool_low, added: a
//                VISUAL TRADE, landing_low.mat's header), placed every frame the spot is lit: on the drawn surface where
//                the cone's lower edge meets the ground (World.groundAt), over all the ground the cone lights (footprint;
//                #642 readiness 2: before, a square half of it, the hard wedge)
// Per frame with the lights off (every day flight): nothing but one visibility check. Both programs are in OUTPUTS:
// linked at the loading screen by the warm-up (src/gfx/LAYERS.md), not on approach.
// Name: F.nav (a flight property, not an Object3D: the beams are part of Classic's F.ac.root, the spot is a light).
import * as THREE from 'three';
import { beamGeometry } from '../../navLights.js';
import { registerLayer, ORDER, BITS } from '../layers.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.nav': [{ output: 'landing_beam_low', needs: ['beams', 'navnight'] }, { output: 'landing_pool_low', needs: ['spot', 'navnight'] }],
};

export const ID = 'F.nav';
const ZERO = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _lo = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4();

function meshOf(ctx, g) {
  const A = g.attributes, n = A.position.count, f = (a) => Float32Array.from(a.array);
  const ix = g.index ? Uint16Array.from(g.index.array) : Uint16Array.from({ length: n }, (_, i) => i);
  return ctx.mesh({ vertexCount: n, indexCount: ix.length, indices: ix, aabb: { center: [0, 0, 0.5], half: [1, 1, 0.5] },
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, offset: 0, stride: 8 }, { slot: 'custom0', type: 'f32x3', buffer: 2, offset: 0, stride: 12 }],
    buffers: [f(A.position), f(A.uv), f(A.normal)] });
}
const QUAD = () => { const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); return g; };

// where the spot's axis meets the ground (coarse steps, then halved), or null within its reach
function groundHit(W, o, d, reach) {
  let a = 0, h = o.y - W.heightAt(o.x, o.z); if (h <= 0) return null;
  for (let s = 8; s <= reach; s *= 1.25) {
    const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s, hy = y - W.heightAt(x, z);
    if (hy <= 0) { let b = s; for (let k = 0; k < 8; k++) { const m = (a + b) / 2, mx = o.x + d.x * m, mz = o.z + d.z * m; if (o.y + d.y * m - W.heightAt(mx, mz) > 0) a = m; else b = m; } return b; }
    a = s;
  }
  return null;
}

/* (#642 readiness 2) the decal's rectangle on the ground plane y0: along the spot's heading, from the nearest to the
   farthest ground its cone lights, out to where the light has faded below a 255th after the tone curve (the pool's own
   falloff: POOL_ALBEDO / pi * I * h / d^(decay + 1), landing_low.mat), so no edge of the decal cuts the light (#642
   readiness: a square cut where the cone runs on down a runway was the "hard white wedge"). The rim of the cone, 12 rays,
   met with the plane (a ray that never meets it within that distance: its point at that distance). null: the lamp under
   the plane. */
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Vector3(), _e = new THREE.Vector3(), _F = new THREE.Matrix4();
const POOL_K = 0.12 / Math.PI, POOL_MIN = 4e-4;
function footprint(p, d, sp, y0, reach) {
  const h = p.y - y0; if (h <= 0.05) return null;
  const far = Math.min(reach, (sp.intensity * POOL_K * h / POOL_MIN) ** (1 / (sp.decay + 1)));
  _f.set(d.x, 0, d.z); if (_f.lengthSq() < 1e-8) _f.set(0, 0, -1); _f.normalize(); _r.set(-_f.z, 0, _f.x);
  _q.set(0, 1, 0).addScaledVector(d, -d.y); if (_q.lengthSq() < 1e-6) _q.set(1, 0, 0); _q.normalize(); _e.crossVectors(d, _q);
  const ca = Math.cos(sp.angle), sa = Math.sin(sp.angle); let f0 = Infinity, f1 = -Infinity, r0 = Infinity, r1 = -Infinity;
  for (let k = 0; k < 12; k++) { const t = k * Math.PI / 6, c = Math.cos(t) * sa, s = Math.sin(t) * sa;
    const x = d.x * ca + _q.x * c + _e.x * s, y = d.y * ca + _q.y * c + _e.y * s, z = d.z * ca + _q.z * c + _e.z * s, hl = Math.hypot(x, z);
    let m = y < -1e-4 ? h / -y : Infinity; if (m * hl > far) m = hl > 1e-4 ? far / hl : 0; /* (along the ray to the plane, or to `far` across the ground) */
    const px = x * m, pz = z * m, a = px * _f.x + pz * _f.z, b = px * _r.x + pz * _r.z;
    f0 = Math.min(f0, a); f1 = Math.max(f1, a); r0 = Math.min(r0, b); r1 = Math.max(r1, b); }
  f0 = Math.max(0, f0) - 2; f1 += 2; r0 -= 2; r1 += 2; /* (a margin: the cone's rim is where its light is already 0) */
  const cf = (f0 + f1) / 2, cr = (r0 + r1) / 2, hf = (f1 - f0) / 2, hr = (r1 - r0) / 2, cx = p.x + _f.x * cf + _r.x * cr, cz = p.z + _f.z * cf + _r.z * cr;
  /* (QUAD is 2 x 2 in x and z: x along _r, z along _f) */
  return _F.set(_r.x * hr, 0, _f.x * hf, cx, 0, 1, 0, y0, _r.z * hr, 0, _f.z * hf, cz, 0, 0, 0, 1);
}

registerLayer({
  id: ID, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const N = ctx.flight?.nav; if (!N) throw new Error('no landing lights');
    const [beamM, poolM] = await Promise.all(['landing_beam_low', 'landing_pool_low'].map((n) => ctx.material(n)));
    let cone = null; const g = ctx.gfx, beams = (N.beams || []).map((b) => {
      const mi = ctx.instance(beamM), mesh = (cone ||= meshOf(ctx, beamGeometry())), d = ctx.drawable({ mesh, mi, culling: false, transform: ZERO });
      g.drawOrder(d, ORDER.transparent, { blendOrder: 8, globalBlend: true });
      return { b, mi, d, vis: true, k: '' };
    });
    const pmi = ctx.instance(poolM), pmesh = meshOf(ctx, QUAD()), pd = ctx.drawable({ mesh: pmesh, mi: pmi, culling: false, transform: ZERO });
    g.drawOrder(pd, ORDER.transparent, { blendOrder: 0, globalBlend: true }); /* (before the other blended draws: it lights the ground, not what is in the air) */
    /* (#642 readiness 2: past the runway's markings, airportGround.js's decals 0.05 m over the ground at polygon offset (-1,
       -4): at the same height and offset the pool lost the depth test or won it by the rounding of the pixel, so a night
       start drew it or not by where the vehicle stood, "one start in three without the pool") */
    g.setState(pmi, { polygonOffset: [-2, -8] });
    for (const [n, v] of [['spotP', [0, 0, 0, 0]], ['spotD', [0, -1, 0, 1]], ['spotC', [0.9, 0.95, 1.6, 0]]]) g.setParam(pmi, n, 'float4', v);
    g.setParam(pmi, 'spotCol', 'float3', [1, 1, 1]);
    for (const it of beams) { g.setParam(it.mi, 'beam', 'float4', [0, 0, 0, 0]); for (const n of ['spotP', 'spotD', 'spotC']) g.setParam(it.mi, n, 'float4', [0, 0, 0, 1]); g.setParam(it.mi, 'spotCol', 'float3', [0, 0, 0]); }
    ctx.L = { N, beams, pool: { mi: pmi, d: pd, vis: true }, frames: 0, ms: 0, live: 0 };
  },
  update(ctx) {
    const L = ctx.L, N = L.N, g = ctx.gfx, W = ctx.flight?.world, t0 = performance.now();
    if (ctx.flight?.nav !== N) return;
    const ds = [], vs = [], xs = [], M = [], seen = shown(N.root);
    for (const it of L.beams) {
      const b = it.b, on = ctx.on && b.visible && seen;
      if (on) { const c = b.col, v = [c.r, c.g, c.b, b.k]; const k = v.join(); if (k !== it.k) { it.k = k; g.setParam(it.mi, 'beam', 'float4', v); } xs.push(it.d); M.push(..._m.multiplyMatrices(N.root.matrixWorld, b.m).elements); }
      const v = on; if (v !== it.vis) { ds.push(it.d); vs.push(v); it.vis = v; }
    }
    const sp = N.spot, P = L.pool; let pv = false;
    if (sp && sp.intensity > 0 && ctx.on && W && seen) {
      _p.copy(sp.pos).applyMatrix4(N.root.matrixWorld); _t.copy(sp.at).applyMatrix4(N.root.matrixWorld); _d.copy(_t).sub(_p).normalize();
      const reach = sp.distance || 1600, s = groundHit(W, _p, _d, reach);
      /* (the cone's lower edge: where the brightest, nearest ground is) */
      _u.set(0, 1, 0).addScaledVector(_d, -_d.y); if (_u.lengthSq() < 1e-6) _u.set(1, 0, 0); _u.normalize();
      _lo.copy(_d).multiplyScalar(Math.cos(sp.angle)).addScaledVector(_u, -Math.sin(sp.angle)).normalize();
      const sl = groundHit(W, _p, _lo, reach);
      if (s != null || sl != null) {
        const a = sl != null ? _a.copy(_p).addScaledVector(_lo, sl) : null, b = s != null ? _b.copy(_p).addScaledVector(_d, s) : null;
        /* (the drawn surface there: World.groundAt, the water's top over the sea or a river, a deck, the layout's ground;
           heightAt is the terrain's grid, the sea bed under the water: the pool was drawn 12 m under the bay, #642 readiness 2) */
        const hit = a || b, y0 = W.groundAt ? W.groundAt(hit.x, hit.z, _p.y).h : W.heightAt(hit.x, hit.z), F = footprint(_p, _d, sp, y0, reach);
        if (F) { F.elements[13] = y0 + 0.05; xs.push(P.d); M.push(...F.elements);
          g.setParam(P.mi, 'spotP', 'float4', [_p.x, _p.y, _p.z, sp.intensity]); g.setParam(P.mi, 'spotD', 'float4', [_d.x, _d.y, _d.z, sp.distance || 1600]);
          g.setParam(P.mi, 'spotC', 'float4', [Math.cos(sp.angle), Math.cos(sp.angle * (1 - sp.penumbra)), sp.decay, 0]); g.setParam(P.mi, 'spotCol', 'float3', [sp.color.r, sp.color.g, sp.color.b]);
          pv = true; }
      }
    }
    const v = pv; if (v !== P.vis) { ds.push(P.d); vs.push(v); P.vis = v; }
    if (xs.length) g.xformList(xs, new Float32Array(M));
    if (ds.length) g.visibility(ds, vs);
    if (pv || xs.length) L.live++;
    L.frames++; L.ms += performance.now() - t0;
  },
});
