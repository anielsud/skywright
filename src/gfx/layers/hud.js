// The fighter's head-up display in New mode (#642 P9): the collimated HUD of src/liveHud.js on the combiner glass of a
// jet cockpit (jetCockpit.js). Notes: src/gfx/layers/notes/effects.md.
//
//   build side   liveHud.js: the glass's quad in the cockpit's tree, its ShaderMaterial's uniforms (the cockpit's frame,
//                heading, pitch, bank, the flight path marker, the eye, the occluders) set by the mesh's onBeforeRender,
//                and the canvas of numbers redrawn about ten times a second (its texture's version moves)
//   Classic      unchanged: the mesh in the scene, or from the cockpit drawn after the scene (renderHudOverlay)
//   New          this layer: per HUD glass ONE drawable (hud_low), its transform; per drawn frame the mesh's own
//                onBeforeRender called (as three would) and its values sent when they changed; the ladder and tape
//                textures once, the canvas again when its version moved. From the cockpit (liveHud.js hudOverlayOn) it
//                draws last (the overlay channel) with the depth test off and the overlay's values, as renderHudOverlay
// Its program is in OUTPUTS (the warm-up, src/gfx/LAYERS.md). Name: F.hud (the glass is part of Classic's
// F.ac.root; the vehicle layer leaves ShaderMaterials out).
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { hudOverlayOn, HUD_GREEN_OUT } from '../../liveHud.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.hud': [{ output: 'hud_low', needs: ['hud'] }],
};

export const ID = 'F.hud';
const ZERO = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const isHud = (o) => o.isMesh && o.material?.isShaderMaterial && !!o.material.uniforms?.uLad;
const rendererStub = () => { const c = globalThis.document?.getElementById('c'); return { getDrawingBufferSize: (v) => v.set(c?.width || 1, c?.height || 1), getPixelRatio: () => (c && c.clientWidth ? c.width / c.clientWidth : 1) }; };

// an R8 data texture (the ladder, the tape) or the canvas, mipmapped, in the core
function tex(ctx, t) {
  const im = t.image, w = im.width, h = im.height, levels = Math.floor(Math.log2(Math.max(w, h))) + 1, g = ctx.gfx;
  if (im.data) { const id = ctx.texture({ width: w, height: h, format: 'r8', levels }); g.textureData(id, im.data, { width: w, height: h }); g.generateMipmaps(id); return id; }
  const id = ctx.texture({ width: w, height: h, format: 'rgba8', levels, webUpload: true }); g.uploadImage(id, im); g.generateMipmaps(id); return id;
}
const sampler = (t) => SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: t.wrapS === THREE.RepeatWrapping ? 'repeat' : 'clamp', anisotropy: 2 });

function item(ctx, o) {
  const g = ctx.gfx, G = o.geometry, n = G.attributes.position.count;
  const ix = G.index ? Uint16Array.from(G.index.array) : Uint16Array.from({ length: n }, (_, i) => i);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indices: ix, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [Float32Array.from(G.attributes.position.array)] });
  const mi = ctx.instance(ctx.mat), U = o.material.uniforms;
  const dyn = tex(ctx, U.uDyn.value);
  g.setTexture(mi, 'lad', ctx.texOf(U.uLad.value), sampler(U.uLad.value)); g.setTexture(mi, 'tape', ctx.texOf(U.uTape.value), sampler(U.uTape.value)); g.setTexture(mi, 'dyn', dyn, sampler(U.uDyn.value));
  const d = ctx.drawable({ mesh, mi, culling: false, transform: ZERO });
  return { o, mi, d, dyn, ver: U.uDyn.value.version, vis: true, k: new Map(), over: null };
}
function put(ctx, it, name, type, v) { const k = v.join(); if (it.k.get(name) === k) return; it.k.set(name, k); ctx.gfx.setParam(it.mi, name, type, v); }

registerLayer({
  id: ID, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const ac = ctx.flight?.ac; if (!ac) throw new Error('no vehicle');
    ctx.mat = await ctx.material('hud_low');
    const shared = new Map(); ctx.texOf = (t) => { let id = shared.get(t); if (!id) shared.set(t, (id = tex(ctx, t))); return id; };
    ctx.H = { ac, items: new Map(), frames: 0, ms: 0, uploads: 0 };
  },
  update(ctx, { camera }) {
    const H = ctx.H, g = ctx.gfx, ac = ctx.flight?.ac, t0 = performance.now();
    if (ac !== H.ac) return; /* (a new vehicle: a new flight, the layer made again) */
    if ((H.frames & 15) === 0) ac.root.traverse((o) => { if (isHud(o) && !H.items.has(o)) H.items.set(o, item(ctx, o)); });
    const rs = rendererStub(), ds = [], vs = [], xs = [], M = [];
    for (const [o, it] of H.items) {
      const on = ctx.on && !!o.parent && shown(o);
      if (on) {
        if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) o.onBeforeRender(rs, ctx.scene, camera, o.geometry, o.material, null);
        const U = o.material.uniforms, over = hudOverlayOn(o), c = over ? HUD_GREEN_OUT : U.uCol.value;
        put(ctx, it, 'hA', 'float4', [U.uHdgN.value, over ? 1 : U.uI.value, over ? 0.5 : U.uHalo.value, U.uTapeEl.value]);
        put(ctx, it, 'hB', 'float4', [U.uPitch.value, U.uRoll.value, U.uFpm.value.x, U.uFpm.value.y]);
        put(ctx, it, 'col', 'float3', [c.r, c.g, c.b]); put(ctx, it, 'eye', 'float3', U.uEye.value.toArray()); put(ctx, it, 'hudM', 'mat3', U.uM.value.elements);
        for (let k = 0; k < 3; k++) { put(ctx, it, 'bc' + k, 'float3', U.uBoxC.value[k].toArray()); put(ctx, it, 'bh' + k, 'float3', U.uBoxH.value[k].toArray()); }
        if (over !== it.over) { it.over = over; g.setState(it.mi, { depthTest: !over }); g.drawOrder(it.d, over ? ORDER.overlay : ORDER.transparent, { blendOrder: o.renderOrder * 2, globalBlend: true }); }
        const t = U.uDyn.value; if (t.version !== it.ver) { it.ver = t.version; g.uploadImage(it.dyn, t.image); g.generateMipmaps(it.dyn); H.uploads++; }
        o.updateMatrixWorld(); xs.push(it.d); M.push(...o.matrixWorld.elements);
      }
      const v = on; if (v !== it.vis) { ds.push(it.d); vs.push(v); it.vis = v; }
    }
    if (xs.length) g.xformList(xs, new Float32Array(M));
    if (ds.length) g.visibility(ds, vs);
    H.frames++; H.ms += performance.now() - t0;
  },
});
