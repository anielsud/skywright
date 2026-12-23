// The clouds in New mode (#642 P5b): the cumulus puffs (src/clouds.js CloudField) as one instanced draw of
// gfx/materials/cloud_low.mat.
//
//   build side   unchanged and shared: CloudField (layout, light, wrap, sort: its puff arrays), World.applyLighting /
//                update (its uniforms: sun, ambient, the light per puff)
//   Classic      unchanged: an InstancedBufferGeometry quad with four instanced attributes, sorted back to front by its
//                onBeforeRender (CloudField.updateCamera)
//   New          this layer. Its update does what that hook did: CloudField.updateCamera(camera) (the camera's axes, and
//                the back-to-front sort once the camera has moved 25 m), then, when the sort or the layout rewrote the
//                instanced arrays (their version), the puffs go to the core's instance table in that order (4 texels a
//                puff: cloud_low.mat's header) and the draw's count follows CloudField.count.
// Draw order: blended, so in the sky's channel (ORDER.transparent) after the sky, ordered among the blended draws by the
// game's renderOrder (2) as a global blend order (LAYERS.md, the sky's notes).
// Name: world.clouds.mesh, the Classic owner.
//
// The overcast decks (src/clouds.js deckMaterial: World.deck, deck2, 60 km planes kept under the camera, shown when the
// weather has cover) are the layer world.deck below, gfx/materials/deck_low.mat: per deck a drawable and its own material
// instance (its opacity, noise offset, upper flag), the plane's matrix each frame. Blended too: their renderOrder (1, or
// 3 seen from above: World.update) is their blend order. three breaks the tie between the two decks (one renderOrder)
// by distance, back to front; with a global blend order Filament has no distance, so the layer orders them itself:
// blend order = renderOrder x 2, + 1 for the nearer deck (the puffs: 2 x 2 + 1, after the waterfalls, made before them).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { Hazed, cachedParams } from './liteFog.js';
import { SKY_LUT } from '../../sky.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.clouds.mesh': ['cloud_low'],
  'world.deck': [{ output: 'deck_low', needs: ['cover'] }],
};

export const ID = 'world.clouds.mesh';
const TEX = 4;
const c3 = (c) => [c.r, c.g, c.b], v3 = (v) => [v.x, v.y, v.z];
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world, g = ctx.gfx, cf = world?.clouds;
    if (!cf) throw new Error('no World clouds');
    const S = (ctx.clouds = { world, cf, ver: -1, count: -1, rec: new Float32Array(cf.capacity * TEX * 4), vis: true, wasOn: true, uploads: 0, ms: 0, frames: 0 });
    const mat = await ctx.material('cloud_low');
    // the atlas: the game's DataTexture (RGBA8, rows as given: no flip either side), mipmapped as three does
    const im = cf.uniforms.map.value.image, lv = Math.floor(Math.log2(Math.max(im.width, im.height))) + 1;
    S.atlas = ctx.texture({ width: im.width, height: im.height, format: 'rgba8', levels: lv });
    g.textureData(S.atlas, im.data, { width: im.width, height: im.height }); g.generateMipmaps(S.atlas);
    // the quad: three's PlaneGeometry(1, 1), position and uv
    const base = cf.geo.attributes, idx = cf.geo.index.array;
    const mesh = ctx.mesh({ vertexCount: base.position.count, indexCount: idx.length, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, offset: 0, stride: 8 }],
      buffers: [new Float32Array(base.position.array), new Float32Array(base.uv.array)], indices: new Uint16Array(idx) });
    S.mi = ctx.instance(mat); S.haze = new Hazed(g, S.mi);
    g.setTexture(S.mi, 'map', S.atlas, SAMPLER.make({ min: 'linearMipLinear' }));
    g.setParam(S.mi, 'exposure', 'float', 1); /* (three's toneMappingExposure, main.js: 1) */
    S.d = ctx.drawable({ mesh, mi: S.mi, culling: false }); /* (frustumCulled false in Classic: the puffs ring the camera) */
    g.drawOrder(S.d, ORDER.transparent, { blendOrder: cf.mesh.renderOrder * 2 + 1, globalBlend: true });
    S.inst = ctx.instances({ drawable: S.d, mi: S.mi, capacity: cf.capacity, texels: TEX, count: 0 });
  },

  update(ctx, frame) {
    const { camera } = frame, S = ctx.clouds, g = ctx.gfx, cf = S.cf, U = cf.uniforms, t0 = performance.now();
    if (camera) cf.updateCamera(camera); /* (Classic's onBeforeRender: the camera's axes, and the sort) */
    const at = cf.geo.attributes, ver = at.iPos.version + at.iLight.version, n = cf.count;
    if (ver !== S.ver || n !== S.count) {
      const P = cf.aPos, R = cf.aSRV, L = cf.aLight, C = cf.aCloud, r = S.rec;
      for (let k = 0; k < n; k++) {
        const o = k * 16;
        r[o] = P[k * 3]; r[o + 1] = P[k * 3 + 1]; r[o + 2] = P[k * 3 + 2]; r[o + 3] = R[k * 3];
        r[o + 4] = R[k * 3 + 1]; r[o + 5] = R[k * 3 + 2]; r[o + 6] = 0; r[o + 7] = 0;
        r[o + 8] = L[k * 4]; r[o + 9] = L[k * 4 + 1]; r[o + 10] = L[k * 4 + 2]; r[o + 11] = L[k * 4 + 3];
        r[o + 12] = C[k * 4]; r[o + 13] = C[k * 4 + 1]; r[o + 14] = C[k * 4 + 2]; r[o + 15] = C[k * 4 + 3];
      }
      if (n) g.instanceData(S.inst, 0, n, TEX, r);
      if (n !== S.count) g.instanceCount(S.inst, n);
      S.ver = ver; S.count = n; S.uploads++;
    }
    if (ctx.on) { if (!S.wasOn) S.vis = true; const v = shown(cf.mesh); if (v !== S.vis) { S.vis = v; g.visibility([S.d], v); } }
    S.wasOn = ctx.on;
    if (S.order !== cf.mesh.renderOrder) { S.order = cf.mesh.renderOrder; g.drawOrder(S.d, ORDER.transparent, { blendOrder: S.order * 2 + 1, globalBlend: true }); }
    const m = S.mi, P = (S.P ||= cachedParams(g)); /* (only what changed) */
    P(m, 'camRight', 'float3', v3(U.camRight.value)); P(m, 'camUp', 'float3', v3(U.camUp.value));
    P(m, 'sunDir', 'float3', v3(U.sunDir.value)); P(m, 'sunCol', 'float3', c3(U.sunCol.value));
    P(m, 'ambTop', 'float3', c3(U.ambTop.value)); P(m, 'ambBottom', 'float3', c3(U.ambBottom.value));
    P(m, 'opacity', 'float', U.opacity.value);
    S.haze.step(ctx, frame);
    S.ms += performance.now() - t0; S.frames++;
  },
  dispose(ctx) { ctx.clouds?.haze?.end(); },
});

// ---- the overcast decks ----
// an object origin's z after view and projection (three's projectObject sort key)
function ndcZ(camera, m) {
  const V = camera.matrixWorldInverse.elements, P = camera.projectionMatrix.elements, x = m[12], y = m[13], zz = m[14];
  const vx = V[0] * x + V[4] * y + V[8] * zz + V[12], vy = V[1] * x + V[5] * y + V[9] * zz + V[13], vz = V[2] * x + V[6] * y + V[10] * zz + V[14], vw = V[3] * x + V[7] * y + V[11] * zz + V[15];
  const cz = P[2] * vx + P[6] * vy + P[10] * vz + P[14] * vw, cw = P[3] * vx + P[7] * vy + P[11] * vz + P[15] * vw;
  return cz / cw;
}
registerLayer({
  id: 'world.deck', views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world, g = ctx.gfx;
    if (!world?.deck || !world.deck2) throw new Error('no World decks');
    const mat = await ctx.material('deck_low');
    const nt = world.deck.material.uniforms.noiseTex.value, im = nt.image;
    const tex = ctx.texture({ width: im.width, height: im.height, format: 'rgba8', levels: Math.floor(Math.log2(im.width)) + 1 });
    g.textureData(tex, im.data, { width: im.width, height: im.height }); g.generateMipmaps(tex);
    const geo = world.deck.geometry, pos = geo.attributes.position.array, idx = geo.index.array;
    const mesh = ctx.mesh({ vertexCount: pos.length / 3, indexCount: idx.length, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [new Float32Array(pos)], indices: new Uint16Array(idx),
      aabb: { center: [0, 0, 0], half: [30000, 30000, 1] } });
    // the sky-view table their fog reads (FOG.skyLUT: Classic's one table, baked from the camera's height up high): a copy
    // of the sky layer's, made by a view of this layer's own that draws the sky layer's bake quad (the offscreen layer
    // bits) into its own target whenever the sky bakes, so no texture is shared between the two layers
    const lutTex = ctx.texture({ width: SKY_LUT.width, height: SKY_LUT.height, format: 'rgba16f', target: true }), lut = lutTex;
    const lutTarget = g.createTarget({ color: lutTex }), lutView = g.createView({ target: lutTarget });
    g.clear([0, 0, 0, 0], lutView);
    ctx.lutGfx = { lutTarget, lutView };
    ctx.decks = { world, m16: new Float32Array(32), list: [world.deck, world.deck2].map((o) => {
      const mi = ctx.instance(mat); g.setTexture(mi, 'noiseTex', tex, SAMPLER.make({ min: 'linearMipLinear', wrapS: 'repeat', wrapT: 'repeat' })); g.setParam(mi, 'exposure', 'float', 1);
      g.setTexture(mi, 'skyLUT', lut, SAMPLER.make({ wrapS: 'repeat' }));
      return { o, mi, d: ctx.drawable({ mesh, mi, transform: o.matrixWorld.elements }), vis: true }; }), wasOn: true, lutKey: '', lutView, bakes: 0 };
  },
  update(ctx, { camera }) {
    const D = ctx.decks, g = ctx.gfx, A = D.world.atmo;
    if (A) { /* (as the sky layer picks its dome's table: src/gfx/layers/sky.js) */
      const high = A.bakedAlt !== 0.6, key = (high ? 'h' : 'g') + A.gGen + '|' + (high ? A.bakeN : '');
      if (key !== D.lutKey) { D.lutKey = key; g.viewLayers(high ? BITS.offscreenHigh : BITS.offscreen, D.lutView); g.renderView(D.lutView, 'once'); D.bakes++; }
    }
    const ds = D.list.map((e) => e.d);
    D.list.forEach((e, i) => D.m16.set(e.o.matrixWorld.elements, i * 16));
    g.xformList(ds, D.m16);
    if (ctx.on) { const vs = []; let ch = false; for (const e of D.list) { const v = shown(e.o); if (!D.wasOn || v !== e.vis) ch = true; e.vis = v; vs.push(v); } if (ch) g.visibility(ds, vs); }
    D.wasOn = ctx.on;
    /* (the nearer of the two draws last: three's back-to-front tie-break within one renderOrder, by the object's origin's
       depth after the camera's projection, as WebGLRenderer's projectObject) */
    const z = D.list.map((e) => (camera ? ndcZ(camera, e.o.matrixWorld.elements) : 0)), near = z[0] <= z[1] ? 0 : 1;
    D.list.forEach((e, i) => g.drawOrder(e.d, ORDER.transparent, { blendOrder: e.o.renderOrder * 2 + (i === near ? 1 : 0), globalBlend: true }));
    const P = (D.P ||= cachedParams(g)); /* (only what changed) */
    for (const { o, mi } of D.list) {
      const u = o.material.uniforms;
      P(mi, 'deck', 'float4', [u.off.value.x, u.off.value.y, u.opacity.value, u.upper.value]);
      P(mi, 'below', 'float3', c3(u.below.value)); P(mi, 'lit', 'float3', c3(u.lit.value)); P(mi, 'amb', 'float3', c3(u.amb.value));
      P(mi, 'sunDir', 'float3', v3(u.sunDir.value));
      P(mi, 'hfog', 'float4', [u.fogBase.value, u.fogFalloff.value, u.fogLin.value, u.fogEnd.value]);
      P(mi, 'fogSunDir', 'float3', v3(u.fogSunDir.value)); P(mi, 'fogSunColor', 'float3', c3(u.fogSunColor.value)); P(mi, 'fogColor', 'float3', c3(u.fogColor.value));
      P(mi, 'fogExtMix', 'float4', [u.fogExt.value.x, u.fogExt.value.y, u.fogExt.value.z, u.fogSkyMix.value]);
    }
  },
  dispose(ctx) { const L = ctx.lutGfx; if (L) { ctx.gfx.destroyView(L.lutView); ctx.gfx.destroyTarget(L.lutTarget); } },
});

export const cloudStats = (layers) => { const S = layers?.live?.get(ID)?.ctx.clouds; return S ? { msPerFrame: S.frames ? S.ms / S.frames : 0, frames: S.frames, puffs: S.count, uploads: S.uploads } : null; };
