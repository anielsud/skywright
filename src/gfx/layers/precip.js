// Rain and snow in New mode (#642 P5b): World.buildPrecip's line segments and points, drawn by the core with
// gfx/materials/precip_low.mat (precip_low_rain: 1 px lines; precip_low_snow: size-attenuated points with the glow sprite).
//
//   build side   unchanged and shared: World.updatePrecip (src/world.js) moves the drops round the camera each frame and
//                writes their world positions into the geometries' arrays (rainPos, snowPos), the rain's colour (the fog's)
//   Classic      unchanged: three LineSegments (LineBasicMaterial) and Points (PointsMaterial)
//   New          this layer: while one is shown, its position array goes to the core each frame (MESH_DATA, 120 KB for the
//                rain's 5,000 segments, 60 KB for the snow's points), with its colour and the fog.
// Rain as 1 px lines: three's LineSegments are drawn with GL lines, which WebGL draws 1 px wide, so the core's 1 px lines
// are what Classic shows (no camera-facing quads needed at Low).
// Draw order: blended, in the sky's channel; three's renderOrder 0 for both (before the decks and the puffs), the rain
// before the snow (three's tie-break: the order they were made). Names: world.rain, world.snow (the Classic owners).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { Vector2 } from 'three';
import { Hazed, cachedParams } from './liteFog.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.rain': [{ output: 'precip_low_rain', needs: ['rain'] }],
  'world.snow': [{ output: 'precip_low_snow', needs: ['snow'] }],
};

const V2 = new Vector2();

const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

function precipLayer(id, key, output, prim, tie) {
  registerLayer({
    id, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
    async create(ctx) {
      const world = ctx.flight?.world, g = ctx.gfx, o = world?.[key];
      if (!o) throw new Error('no World ' + key);
      const mat = await ctx.material(output), pos = o.geometry.attributes.position.array, n = pos.length / 3;
      const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); for (let i = 0; i < n; i++) idx[i] = i;
      const mesh = ctx.mesh({ vertexCount: n, indexCount: n, indexType: n > 65535 ? 'u32' : 'u16', primitive: prim, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [pos], indices: idx });
      const mi = ctx.instance(mat);
      g.setParam(mi, 'exposure', 'float', 1); /* (three's toneMappingExposure, main.js: 1) */
      g.setState(mi, { depthWrite: !!o.material.depthWrite });
      const S = (ctx.precip = { world, o, mesh, mi, vis: null, wasOn: true, ver: -1, uploads: 0, haze: new Hazed(g, mi) });
      if (o.material.map) { /* (the snow's glow sprite: the game's canvas, mipmapped as three does) */
        const c = o.material.map.image, tex = ctx.texture({ width: c.width, height: c.height, format: 'rgba8', levels: Math.floor(Math.log2(c.width)) + 1, webUpload: true });
        g.uploadImage(tex, c); g.generateMipmaps(tex); g.setTexture(mi, 'map', tex, SAMPLER.make({ min: 'linearMipLinear' }));
      } else { const t = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(t, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 }); g.setTexture(mi, 'map', t); }
      S.d = ctx.drawable({ mesh, mi, culling: false, hidden: true }); S.vis = false;
      g.drawOrder(S.d, ORDER.transparent, { blendOrder: o.renderOrder * 2 + tie, globalBlend: true });
    },
    update(ctx, frame) {
      const S = ctx.precip, g = ctx.gfx, o = S.o, m = o.material, P = (S.P ||= cachedParams(g)); /* (only what changed) */
      const v = ctx.on && shown(o);
      if (ctx.on && (v !== S.vis || !S.wasOn)) { S.vis = v; g.visibility([S.d], v); }
      S.wasOn = ctx.on;
      if (!v) return;
      const at = o.geometry.attributes.position;
      if (at.version !== S.ver) { g.meshData(S.mesh, 0, at.array); S.ver = at.version; S.uploads++; }
      P(S.mi, 'color', 'float4', [m.color.r, m.color.g, m.color.b, m.opacity]);
      if (m.isPointsMaterial) { /* (three: size x pixel ratio x (CSS height / 2) / depth = size x (drawing-buffer height / 2) / depth; precip_low.mat attenuates always, as the snow's material does) */
        const h = S.world.renderer.getDrawingBufferSize(V2).y; P(S.mi, 'pointSize', 'float2', [m.size, h * 0.5]); }
      S.haze.step(ctx, frame);
    },
    dispose(ctx) { ctx.precip?.haze.end(); },
  });
}
precipLayer('world.rain', 'rain', 'precip_low_rain', 'lines', 0);
precipLayer('world.snow', 'snow', 'precip_low_snow', 'points', 1);
