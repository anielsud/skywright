// src/gfx/layers/fx.js as it was in JavaScript, for tools/test/fxdraw.js.
// The flight's particles in New mode (#642 P9): smoke, dust, spray, splashes, condensation, fire, sparks, glints: the
// two pools of src/effects.js (Effects.smoke, Effects.fire). Notes: src/gfx/layers/notes/effects.md.
//
//   build side   every effect (an explosion, a burning wreck, a building's dust, a splash, a boat's spray) writes each particle's
//                start as ONE record into the pool's ring (kern/fx.h, FX_TEXELS texels); nothing moves a particle afterwards
//   this layer   per pool ONE sprite mesh (an octagon), ONE instanced drawable (instance table = the ring), gfx/materials/fx_low.mat
//                (fx_smoke_low: straight alpha as premultiplied; fx_fire_low: add). The vertex stage works out each particle's
//                place, size, spin and fade from the record and the clock.
// Per drawn frame: the records written since the last frame (only those: INSTANCES_DATA of that run), the count drawn
// (the ring's high-water mark) when it grows, the clock (one float4) while anything lives, the lit / shade colours when
// they change, visibility when it changes. Nothing lives: nothing is sent, and the drawable is out of the scene.
// Each pool's program is in OUTPUTS: linked behind the loading screen by the warm-up (src/gfx/LAYERS.md), never at the
// moment of a crash.
// Names: fx.smoke, fx.fire.
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { def as registerLayer } from '../airlayers/defs.js';
import { SAMPLER } from '../../../../src/gfx/gfx.js';
const FX_TEXELS = 5;
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'fx.smoke': ['fx_smoke_low'],
  'fx.fire': ['fx_fire_low'],
};

export const SMOKE = 'fx.smoke', FIRE = 'fx.fire';
// the sprite: an octagon round the unit quad's inscribed circle (the puff and glow textures are round: their corners are
// alpha 0), 17% fewer fragments than the quad for the same picture; corners on the quad's edges, uv as the quad's
const QUAD = (() => { const pos = [], uv = [], ix = [], R = 0.5 / Math.cos(Math.PI / 8);
  for (let k = 0; k < 8; k++) { const t = Math.PI / 8 + (k * Math.PI) / 4, x = R * Math.cos(t), y = R * Math.sin(t); pos.push(x, y, 0); uv.push(x + 0.5, y + 0.5); }
  for (let k = 1; k < 7; k++) ix.push(0, k, k + 1);
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), ix: new Uint16Array(ix) }; })();

// a canvas texture (the puff or the glow) in the core, mipmapped as three makes it
function canvasTexture(ctx, t) {
  if (!t.image) { const id = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); ctx.gfx.textureData(id, new Uint8Array(4), { width: 1, height: 1 }); return id; } /* (its download failed: nothing shows) */
  const im = t.image, srgb = t.colorSpace === 'srgb', levels = Math.floor(Math.log2(Math.max(im.width, im.height))) + 1;
  const id = ctx.texture({ width: im.width, height: im.height, format: srgb ? 'srgba8' : 'rgba8', levels, webUpload: true });
  ctx.gfx.uploadImage(id, im); ctx.gfx.generateMipmaps(id);
  return id;
}

const poolLayer = (id, key, output, renderOrder) => registerLayer({
  id, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const fx = ctx.flight?.effects, P = fx?.[key]; if (!P) throw new Error('no particles');
    const g = ctx.gfx, mat = await ctx.material(output);
    const mesh = ctx.mesh({ vertexCount: 8, indexCount: 18, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, offset: 0, stride: 8 }],
      buffers: [QUAD.pos, QUAD.uv], indices: QUAD.ix, aabb: { center: [0, 0, 0], half: [0.5, 0.5, 0.01] } });
    const mi = ctx.instance(mat);
    g.setTexture(mi, 'map', canvasTexture(ctx, P.tex), SAMPLER.make({ min: 'linearMipLinear', mag: 'linear' }));
    g.setParam(mi, 'fx', 'float4', [0, P.additive ? 0 : 0.6, 0, 0]);
    const d = ctx.drawable({ mesh, mi, culling: false });
    g.drawOrder(d, ORDER.transparent, { blendOrder: renderOrder * 2, globalBlend: true }); /* (smoke 2, fire 3; the clouds' 2 x 2 + 1 between) */
    const ins = ctx.instances({ drawable: d, mi, capacity: P.cap, texels: FX_TEXELS, count: 1 });
    g.instanceData(ins, 0, 1, FX_TEXELS, new Float32Array(FX_TEXELS * 4)); /* (a dead record: the set's first) */
    ctx.fx = { P, mi, d, ins, count: 1, vis: true, lit: '', first: true, frames: 0, ms: 0, bytes: 0, records: 0, live: 0 };
  },
  update(ctx) {
    const S = ctx.fx, P = S.P, g = ctx.gfx, t0 = performance.now();
    if (ctx.flight?.effects?.[key] !== P) return; /* (a new Effects without a new flight: never today) */
    if (!P.fx.p) return; /* (the flight is over) */
    const q = P.look(true), from = S.first ? 0 : q.from, to = S.first ? q.used : q.to; S.first = false;
    if (to > from) { const n = to - from; g.instanceData(S.ins, from, n, FX_TEXELS, P.starts(q.at), from * FX_TEXELS * 4); S.bytes += n * FX_TEXELS * 16; S.records += n; } /* (those since the last drawn frame) */
    const count = Math.max(1, q.used); if (count !== S.count) { g.instanceCount(S.ins, count); S.count = count; }
    const alive = q.t < q.end, on = ctx.on && alive;
    if (on !== S.vis) { g.visibility([S.d], on); S.vis = on; }
    if (on) {
      g.setParam(S.mi, 'fx', 'float4', [q.t, P.additive ? 0 : 0.6, 0, 0]);
      const l = P.lit, s = P.shade, k = `${l.r},${l.g},${l.b},${s.r},${s.g},${s.b}`;
      if (k !== S.lit) { S.lit = k; g.setParam(S.mi, 'lit', 'float3', [l.r, l.g, l.b]); g.setParam(S.mi, 'shade', 'float3', [s.r, s.g, s.b]); }
      S.live++;
    }
    S.alive = alive; S.spawns = q.spawns; S.frames++; S.ms += performance.now() - t0;
  },
});
poolLayer(SMOKE, 'smoke', 'fx_smoke_low', 2);
poolLayer(FIRE, 'fire', 'fx_fire_low', 3);

// what the layers hold and cost (tools, the measurements in notes/effects.md)
export function fxStats(layers) {
  const out = {};
  for (const id of [SMOKE, FIRE]) { const S = layers?.live?.get(id)?.ctx.fx; if (S) out[id] = { cap: S.P.cap, count: S.count, alive: !!S.alive, spawns: S.spawns || 0, records: S.records, bytes: S.bytes, frames: S.frames, liveFrames: S.live, msPerFrame: S.frames ? S.ms / S.frames : 0 }; }
  return out;
}
