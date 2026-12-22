// The hangar's High / Ultra looks in the core (#642): the floor's reflection, the sun shafts, the dust; and the flash an
// explosion throws on the ground in flight. Material: gfx/materials/hangar_fx.mat. Below High the hangar layers here
// load nothing and draw nothing (their outputs are made when first wanted).
//   hangar.reflection  the vehicle and the building (the drawables on REFLECTED) seen by the camera mirrored in the
//                      floor, into a half-size mipmapped target, then the floor mesh again over itself sampling it.
//                      Drawn only on the hangar's own drawn frames.
//   hangar.shafts, hangar.dust  hangarEnv.js shaftGeometry's prisms and motes, shown when hangarEnv.js shows its own
//   fx.flash           effects.js boom (a PointLight the core does not read): an additive glow quad draped on the ground
//                      round it (glow_quad_low), fading as the light does; Medium up
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';

/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up") */
export const OUTPUTS = {
  'hangar.reflection': [{ output: 'hangar_floor_refl', tiers: ['high', 'ultra'] }],
  'hangar.shafts': [{ output: 'hangar_shaft', tiers: ['high', 'ultra'] }],
  'hangar.dust': [{ output: 'hangar_dust', tiers: ['ultra'] }],
  'fx.flash': [{ output: 'glow_quad_low', tiers: ['medium', 'high', 'ultra'] }],
};

/* the drawables the mirrored view sees (hangar.js, people.js): the hangar has no ground, so its stats bit is free there */
export const REFLECTED = BITS.ground;
export const REFLECT_LOOK = { base: 0.07, graze: 0.45, lod: 1.3, streak: 0.004, scale: 0.5 };
export const SHAFT_LOOK = { gain: 3.5, dust: 2.0 }; /* (x hangarEnv.js's tints: those were added in linear light before tone mapping, these to display values) */

const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const POS = { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, C0 = { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 };
const widen = (a) => { const out = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) out[i * 3] = a.getX(i); return out; };

/* an output loaded when first wanted; the hangar draws on demand, so ask it for a frame once it is here */
function wanted(ctx, name) {
  if (ctx.mat) { /* (and warm-drawn: after a quality change inside the hangar it is still in the queue for a frame or two) */
    if (ctx.warm || !ctx.gfx.warmInfo()?.queued) return (ctx.warm = true);
    if (ctx.hangar) ctx.hangar.needsRender = true;
    return false;
  }
  if (!ctx.loading) ctx.loading = ctx.material(name).then((m) => { ctx.mat = m; if (ctx.hangar) ctx.hangar.needsRender = true; }, (e) => console.error(`render core ${name}: ${e.message || e}`));
  return false;
}

// ---------------- the floor's reflection ----------------
function reflTarget(ctx, w, h) {
  const g = ctx.gfx, T = ctx.target;
  if (T && T.w === w && T.h === h) return T;
  const color = ctx.texture({ width: w, height: h, format: 'rgba8', levels: Math.min(5, Math.floor(Math.log2(Math.min(w, h))) + 1), target: true });
  const depth = ctx.texture({ width: w, height: h, format: 'depth24', target: true });
  const id = g.createTarget({ color, depth }), view = g.createView({ target: id, mipmaps: true });
  g.viewLayers(REFLECTED, view); g.clear([0, 0, 0, 1], view);
  g.setTexture(ctx.mi, 'refl', color, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear' }));
  if (T) { /* (the old one only now that nothing samples it) */
    g.destroyView(T.view); g.destroyTarget(T.id);
    for (const t of [T.color, T.depth]) { g.destroyTexture(t); ctx.own.texture.splice(ctx.own.texture.indexOf(t), 1); }
  }
  return (ctx.target = { w, h, color, depth, id, view });
}
const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1), world = new THREE.Matrix4(), proj = new THREE.Matrix4();
registerLayer({
  id: 'hangar.reflection', views: ['hangar'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); },
  update(ctx, { camera }) {
    const H = ctx.hangar, E = H.env, g = ctx.gfx, canvas = H.renderer.domElement;
    const want = ctx.on && (E.tier === 'high' || E.tier === 'ultra') && camera.position.y > 0.02 && canvas.width > 8;
    if (!want || !wanted(ctx, 'hangar_floor_refl')) { if (ctx.vis) { g.visibility([ctx.d], false); ctx.vis = false; } return; }
    const L = REFLECT_LOOK;
    if (!ctx.d) {
      const geo = E.floor.geometry, P = geo.attributes.position, I = geo.index;
      const pos = Float32Array.from({ length: P.count * 3 }, (_, i) => P.getComponent((i / 3) | 0, i % 3));
      const ix = I ? Uint32Array.from(I.array) : Uint32Array.from({ length: P.count }, (_, i) => i);
      const mesh = ctx.mesh({ vertexCount: P.count, indexCount: ix.length, indexType: 'u32', indices: ix, attributes: [POS, C0], buffers: [pos, new Float32Array(P.count * 3)], aabb: { center: [0, 0, 0], half: [100, 1, 100] } });
      ctx.mi = ctx.instance(ctx.mat);
      g.setState(ctx.mi, { depthWrite: false, depthTest: true, polygonOffset: [-1, -1] });
      ctx.d = ctx.drawable({ mesh, mi: ctx.mi, transform: E.floor.matrixWorld.elements, culling: false });
      g.drawOrder(ctx.d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); /* (before the hills, the shafts and the overlays) */
      ctx.vis = true;
    }
    const T = reflTarget(ctx, Math.max(64, Math.round(canvas.width * L.scale)), Math.max(64, Math.round(canvas.height * L.scale)));
    g.setParam(ctx.mi, 'fx', 'float4', [L.base, L.graze, L.lod, L.streak]);
    g.setParam(ctx.mi, 'tint', 'float3', [0, 0, 0]);
    if (!ctx.vis) { g.visibility([ctx.d], true); ctx.vis = true; }
    /* the camera mirrored in the floor, its y axis turned back (still right-handed, so the faces keep their winding):
       a floor point lands where the camera sees it, upside down (an off-centre projection's y offset mirrored too) */
    world.multiplyMatrices(MIRROR, camera.matrixWorld).multiply(MIRROR);
    proj.copy(camera.projectionMatrix); proj.elements[9] = -proj.elements[9];
    g.camera(world.elements, proj.elements, camera.near, camera.far, T.view);
    g.renderView(T.view, 'once');
  },
  dispose(ctx) { const T = ctx.target; if (T) { ctx.gfx.destroyView(T.view); ctx.gfx.destroyTarget(T.id); } },
});

// ---------------- the sun shafts and the dust ----------------
function sunLayer(id, output, key, primitive, matKey) {
  registerLayer({
    id, views: ['hangar'], order: ORDER.transparent, bits: BITS.world,
    async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); },
    update(ctx) {
      const H = ctx.hangar, E = H.env, g = ctx.gfx, o = E[key], geo = o.geometry, P = geo.attributes.position;
      const want = ctx.on && shown(o) && !!P?.count;
      if (!want || !wanted(ctx, output)) { if (ctx.vis) { g.visibility([ctx.d], false); ctx.vis = false; } return; }
      if (ctx.geo !== geo) { /* (the sun moved: hangarEnv.js makes the geometry again) */
        if (ctx.d) { g.destroyDrawable(ctx.d); g.destroyMesh(ctx.meshId); ctx.own.drawable.splice(ctx.own.drawable.indexOf(ctx.d), 1); ctx.own.mesh.splice(ctx.own.mesh.indexOf(ctx.meshId), 1); }
        const ix = Uint32Array.from({ length: P.count }, (_, i) => i);
        ctx.meshId = ctx.mesh({ vertexCount: P.count, indexCount: P.count, indexType: 'u32', indices: ix, primitive, attributes: [POS, C0], buffers: [new Float32Array(P.array), widen(geo.attributes[matKey])], aabb: { center: [0, 0, 0], half: [200, 200, 200] } });
        if (!ctx.mi) { ctx.mi = ctx.instance(ctx.mat); g.setState(ctx.mi, { depthWrite: false, depthTest: true, cull: 'none' }); }
        ctx.d = ctx.drawable({ mesh: ctx.meshId, mi: ctx.mi, culling: false });
        g.drawOrder(ctx.d, ORDER.transparent, { blendOrder: primitive === 'points' ? 6 : 5, globalBlend: true }); /* (renderOrder 5, 6) */
        ctx.geo = geo; ctx.vis = true;
      }
      if (!ctx.vis) { g.visibility([ctx.d], true); ctx.vis = true; }
      if (primitive === 'points') {
        const t = E.dustMat.uniforms.tint.value, k = SHAFT_LOOK.dust;
        g.setParam(ctx.mi, 'tint', 'float3', [t.r * k, t.g * k, t.b * k]);
        g.setParam(ctx.mi, 'fx', 'float4', [E.dustMat.uniforms.time.value, H.renderer.domElement.height * 0.8, 0, 0]);
      } else {
        const t = E.shaftMat.uniforms.tint.value;
        g.setParam(ctx.mi, 'tint', 'float3', [t.r, t.g, t.b]);
        g.setParam(ctx.mi, 'fx', 'float4', [SHAFT_LOOK.gain, 0, 0, 0]);
      }
    },
  });
}
sunLayer('hangar.shafts', 'hangar_shaft', 'shafts', 'triangles', 'fade');
sunLayer('hangar.dust', 'hangar_dust', 'dust', 'points', 'seed');

// ---------------- the explosion's flash on the ground ----------------
const FLASH_N = 24; /* (cells a side) */
export const FLASH_LOOK = { radius: 90, day: 0.45, night: 0.9 };
function glowData(n = 64) {
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.min(1, Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2), e = 1 - r * r, v = Math.round(255 * (0.75 * e * e * e * e + 0.25 * e * e));
    out.set([255, 255, 255, v], (y * n + x) * 4);
  }
  return out;
}
registerLayer({
  id: 'fx.flash', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const F = ctx.flight, boom = F?.effects?.boom; if (!boom?.userData.flash) return; /* (Low: no flash) */
    const g = ctx.gfx, mat = await ctx.material('glow_quad_low'), n = FLASH_N + 1;
    const tex = ctx.texture({ width: 64, height: 64, format: 'rgba8' }); g.textureData(tex, glowData(), { width: 64, height: 64 });
    const uv = new Float32Array(n * n * 2), ix = new Uint16Array(FLASH_N * FLASH_N * 6), pos = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) uv.set([i / FLASH_N, j / FLASH_N], (j * n + i) * 2);
    for (let j = 0, k = 0; j < FLASH_N; j++) for (let i = 0; i < FLASH_N; i++, k += 6) { const a = j * n + i; ix.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], k); }
    const mesh = ctx.mesh({ vertexCount: n * n, indexCount: ix.length, indices: ix, aabb: { center: [0, 0, 0], half: [1e5, 1e4, 1e5] },
      attributes: [POS, C0, { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }], buffers: [pos, new Float32Array(n * n * 3).fill(1), uv] });
    const mi = ctx.instance(mat);
    g.setTexture(mi, 'map', tex, SAMPLER.make({ min: 'linear', mag: 'linear' }));
    g.setParam(mi, 'color', 'float3', [1.6, 0.62, 0.16]);
    g.setState(mi, { depthWrite: false, depthTest: true, polygonOffset: [-2, -4] });
    const d = ctx.drawable({ mesh, mi, culling: false, hidden: true });
    g.drawOrder(d, ORDER.transparent, { blendOrder: 1, globalBlend: true }); /* (before the smoke and the fire) */
    ctx.flash = { boom, mesh, mi, d, pos, at: null, vis: false, height: 0 };
  },
  update(ctx) {
    const S = ctx.flash; if (!S) return;
    const g = ctx.gfx, l = S.boom, u = l.userData, live = u.on ? Math.max(0, 1 - u.t / u.d) : 0, on = ctx.on && live > 0;
    if (on) {
      const W = ctx.flight.world, p = l.position, at = `${p.x},${p.y},${p.z}`;
      if (S.at !== at) { /* (a new blast: the sheet draped on the ground round it) */
        S.at = at;
        const ground = (x, z) => Math.max(W.heightAt(x, z), W.waterLevel ?? -1e9), R = FLASH_LOOK.radius, n = FLASH_N + 1;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = p.x + ((i / FLASH_N) * 2 - 1) * R, z = p.z + ((j / FLASH_N) * 2 - 1) * R; S.pos.set([x, ground(x, z) + 0.5, z], (j * n + i) * 3); }
        S.height = Math.max(0, p.y - 3 - ground(p.x, p.z));
        g.meshData(S.mesh, 0, S.pos);
      }
      /* (dimmer the higher the blast went off; a small one less than a big one: u.i is 2000 x its power) */
      const k = (W.night ? FLASH_LOOK.night : FLASH_LOOK.day) * Math.min(1, u.i / 2000) * live / (1 + (S.height / 35) ** 2);
      g.setParam(S.mi, 'pts', 'float4', [0, 0, k, 0]);
    }
    if (on !== S.vis) { g.visibility([S.d], on); S.vis = on; }
  },
});
