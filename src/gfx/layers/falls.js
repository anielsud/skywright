// Rivers, streams and waterfalls in New mode (#642 P5b): src/streams.js's ribbon mesh (gfx/materials/stream_low.mat) and
// src/waterfalls.js's ribbons and mist (gfx/materials/fall_low.mat; the mist, 3 puffs a fall, from the core's instance table).
//
//   build side   unchanged and shared: Streams / Waterfalls (their arrays, built with the World), their update(): the
//                light they're in (uK, the falls' colour), the least width in pixels (uPx), the level knob's draw range
//   Classic      unchanged: three MeshBasicMaterials patched by onBeforeCompile
//   New          this layer: their arrays once, then each frame the values the game left in their uniforms and the
//                streams' draw range (STREAMS.level)
// Draw order: the streams are opaque, renderOrder 0 (ORDER.world); the ribbons (renderOrder 2) and the mist (3) are blended,
// in the sky's channel, ordered by renderOrder (x 2; the falls were made before the clouds, so they win the tie at 2).
// Names: world.streams.group, world.falls.group (the Classic owners).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { FOG } from '../../shaders.js';
import { Hazed, cachedParams } from './liteFog.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.streams.group': [{ output: 'stream_low', needs: ['streams'] }],
  'world.falls.group': [{ output: 'fall_low', needs: ['falls'] }, { output: 'fall_low_mist', needs: ['falls'] }],
};

const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const f32 = (a) => (a instanceof Float32Array ? a : new Float32Array(a));
const idxOf = (a, n) => (n > 65535 ? Uint32Array.from(a) : Uint16Array.from(a));
function bbox(pos) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { const v = pos[i + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; } return { center: lo.map((l, a) => (l + hi[a]) / 2), half: lo.map((l, a) => Math.max(1, (hi[a] - l) / 2 + 100)) }; }
// one Layers.show-aware visibility per drawable, as the game shows its object
function syncVis(ctx, list) {
  const g = ctx.gfx; if (!ctx.on) { ctx.wasOn = false; return; }
  const ds = [], vs = []; for (const e of list) { const v = shown(e.o); if (v !== e.vis || !ctx.wasOn) { e.vis = v; ds.push(e.d); vs.push(v); } }
  if (ds.length) g.visibility(ds, vs); ctx.wasOn = true;
}

registerLayer({
  id: 'world.streams.group', views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const st = ctx.flight?.world?.streams, g = ctx.gfx; if (!st) return; /* (a place without streams) */
    const mat = await ctx.material('stream_low'), geo = st.mesh.geometry, a = geo.attributes, pos = a.position.array, n = pos.length / 3, I = geo.index.array;
    const mesh = ctx.mesh({ vertexCount: n, indexCount: I.length, indexType: n > 65535 ? 'u32' : 'u16', aabb: bbox(pos),
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x4', buffer: 1, offset: 0, stride: 16 }, { slot: 'custom1', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }],
      buffers: [f32(pos), f32(a.aSt.array), f32(a.aDir.array)], indices: idxOf(I, n) });
    const mi = ctx.instance(mat); g.setParam(mi, 'exposure', 'float', 1);
    ctx.st = { st, mi, haze: new Hazed(g, mi), list: [{ o: st.mesh, d: ctx.drawable({ mesh, mi, culling: false }), vis: true }], range: -1 };
    ctx.wasOn = true;
  },
  update(ctx, frame) {
    const S = ctx.st; if (!S) return; const g = ctx.gfx, st = S.st, P = (S.P ||= cachedParams(g)); /* (only what changed) */
    syncVis(ctx, S.list);
    const c = st.mesh.geometry.drawRange.count, n = Number.isFinite(c) ? c : 0xffffffff;
    if (n !== S.range) { S.range = n; g.drawRange(S.list[0].d, 0, n); }
    P(S.mi, 'st', 'float4', [st.uPx.value, st.uK.value, FOG.uTime.value, 0]);
    P(S.mi, 'uWater', 'float3', S.water ??= colorsOf(st, 'uWater')); P(S.mi, 'uBank', 'float3', S.bank ??= colorsOf(st, 'uBank'));
    S.haze.step(ctx, frame);
  },
  dispose(ctx) { ctx.st?.haze.end(); },
});
// Streams keeps its two colours only inside its onBeforeCompile closure: run that hook on a stand-in shader to read them
function colorsOf(st, k) { const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' }; st.mesh.material.onBeforeCompile(sh); const c = sh.uniforms[k].value; return [c.r, c.g, c.b]; }

registerLayer({
  id: 'world.falls.group', views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const wf = ctx.flight?.world?.falls, g = ctx.gfx; if (!wf || !wf.falls.length) return;
    const [mR, mM] = await Promise.all([ctx.material('fall_low'), ctx.material('fall_low_mist')]);
    const rg = wf.ribbon.geometry, pos = rg.attributes.position.array, n = pos.length / 3, I = rg.index.array;
    const rmesh = ctx.mesh({ vertexCount: n, indexCount: I.length, indexType: n > 65535 ? 'u32' : 'u16', aabb: bbox(pos),
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x4', buffer: 1, offset: 0, stride: 16 }],
      buffers: [f32(pos), f32(rg.attributes.aWf.array)], indices: idxOf(I, n) });
    const mg = wf.mist.geometry, mpos = mg.attributes.position.array, MI = mg.index.array;
    const mmesh = ctx.mesh({ vertexCount: mpos.length / 3, indexCount: MI.length, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [f32(mpos)], indices: Uint16Array.from(MI) });
    const ri = ctx.instance(mR), mi = ctx.instance(mM);
    const dummy = ctx.texture({ width: 1, height: 1, format: 'rgba32f' }); g.textureData(dummy, new Float32Array(4), { width: 1, height: 1 }); g.setTexture(ri, 'sgInstances', dummy);
    for (const m of [ri, mi]) g.setParam(m, 'exposure', 'float', 1);
    const dr = ctx.drawable({ mesh: rmesh, mi: ri, culling: false }), dm = ctx.drawable({ mesh: mmesh, mi, culling: false });
    g.drawOrder(dr, ORDER.transparent, { blendOrder: wf.ribbon.renderOrder * 2, globalBlend: true });
    g.drawOrder(dm, ORDER.transparent, { blendOrder: wf.mist.renderOrder * 2, globalBlend: true });
    const puffs = mg.attributes.aPuff.array, count = mg.instanceCount;
    const inst = ctx.instances({ drawable: dm, mi, capacity: count, texels: 1, count });
    g.instanceData(inst, 0, count, 1, f32(puffs));
    ctx.wf = { wf, ri, mi, haze: new Hazed(g, ri, mi), list: [{ o: wf.ribbon, d: dr, vis: true, m: ri }, { o: wf.mist, d: dm, vis: true, m: mi }] };
    ctx.wasOn = true;
  },
  update(ctx, frame) {
    const S = ctx.wf; if (!S) return; const g = ctx.gfx, P = (S.P ||= cachedParams(g)); /* (only what changed) */
    syncVis(ctx, S.list);
    for (const e of S.list) {
      const c = e.o.material.color; P(e.m, 'color', 'float3', [c.r, c.g, c.b]);
      P(e.m, 'uTime', 'float', FOG.uTime.value);
    }
    S.haze.step(ctx, frame);
  },
  dispose(ctx) { ctx.wf?.haze.end(); },
});
