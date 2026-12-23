// The sky in New mode (#642 P5a): the sky-view table, the dome at Low, and the atmosphere colours the rest of the game
// reads (the fog, the clear colour, Low's fog ring and envLite stand-in), with no three renderer.
//
//   build side   unchanged and shared: World.buildSky / applyLighting (src/world.js: sun and moon, weather, the
//                Atmosphere's parameters, the Classic sky material's uniforms, FOG), src/sky.js Atmosphere
//   Classic      unchanged: three bakes the table (Atmosphere.bake) and reads two rows back (Atmosphere.readBack)
//   New          this layer. The table is baked by the core: a full-screen triangle (gfx/materials/sky_lut.mat, the
//                same sums as sky.js LUT_FRAG) on the offscreen layer bit, drawn by a view of its own into a 192x320
//                RGBA16F target, once each time the light changes (Atmosphere.gGen: a new sun or haze). The two rows the
//                CPU side needs (sky.js READ_ROWS) come back through the core's readback (a frame later); they go
//                through the same sums as Classic's (Atmosphere.takeRows: horizon, zenith, the fog ring), and the
//                World's lighting is applied again with them (World.applyLighting: the fog colour, so the clear colour,
//                envLite, the water's, clouds' and deck's sky colours). The dome (gfx/materials/sky_low.mat) samples
//                the table per vertex, as Low's lean sky does. Its values, the camera's clip matrix, the planet's and the
//                melt sheet's are made in the game's module (kern/air.h, src/airK.js) and sent when they differ.
//                Up high (space.js) a second table is baked from the camera's height for the dome, and Low's haze from
//                high up (shaders.js LITE_SPACE) is read from it (Atmosphere.fitGround). From high up (space > 0) the dome
//                is drawn with sky_low_space instead (#642 world rest: the planet below the horizon, the Earth imagery and
//                the cloud sea on it; its program warm-drawn at create), with PLANET's values (sky.js) and the imagery
//                through the flight's kit; below 5 km with sky_low, which carries none of it.
// Name: world.sky, the Classic owner (the World's sky property), so parity.py shows and hides the same thing.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { SKY_LUT, READ_ROWS } from '../../sky.js';
import { MOON_U } from '../../moon.js';
import { FOG_RING, LITE_SPACE } from '../../shaders.js';
import { air } from '../../airK.js';
import { Shown } from './shown.js';
import { PLANET, cloudNoiseTexture } from '../../sky.js';
import { kitFor } from './groundKit.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.sky': ['sky_lut', 'sky_low', { output: 'sky_low_space', needs: ['air'] }, { output: 'sky_low_melt', needs: ['air'] }],
};

export const ID = 'world.sky';
/* (the table the dome reads now: from the ground, or from the camera's height up high; the sea of cloud reads it too,
   space.js; onDrop: what it does before the tables go, the sky layer disposed first: its binding moved off them) */
export const SKY_TABLE = { tex: 0, onDrop: null };
const W_LUT = SKY_LUT.width, H_LUT = SKY_LUT.height;
// what the dome takes (sky_low.mat), what the planet seen from high up adds (sky_low_space), and the melt sheet (sky_low_melt): cells of kern/air.h
const DOME_ = [['sunDir', 'float3'], ['sunDisc', 'float3'], ['stars', 'float'], ['grey', 'float'], ['greyCol', 'float3'], ['uTime', 'float'], ['space', 'float'], ['moonDir', 'float3'], ['moonLit', 'float3'], ['moonCol', 'float3'], ['moonGlow', 'float3'], ['moonSky', 'float3'], ['moonR', 'float'],
  ['fogSun', 'float4'], ['fogLSF', 'float4', 'skyLSF'], ...['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLGlow'].map((k) => [k, 'float3'])];
export const DOME = [['clipFromDir', 'mat4', 'clip'], ...DOME_];
export const PLANET_OF = [['planetCam', 'float3'], ['planetC', 'float'], ['toEcef', 'mat3'], ['cloudCov', 'float'], ['cloudOff', 'float2'], ['sunLight', 'float3'], ['planetAmb', 'float3'], ['fogEnd', 'float']];
export const MELT = [...DOME_, ...PLANET_OF, ['melt', 'float2'], ['clipFromDir', 'mat4', 'meltClip'], ['scale', 'float3', 'meltScale']];

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.sky, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world, g = ctx.gfx;
    if (!world?.atmo || !world.sky) throw new Error('no World sky');
    const S = (ctx.sky = { world, gen: -1, taken: -1, bakeN: -1, primed: -1, gReads: 0, reads: 0, applied: 0, bakes: 0, moonSrc: null, ms: 0, frames: 0, disposed: false });
    const [lutMat, domeMat, spaceMat, meltMat] = await Promise.all([ctx.material('sky_lut'), ctx.material('sky_low'), ctx.material('sky_low_space'), ctx.material('sky_low_melt')]);
    // the table: a target of its own, drawn by a view that sees only its quad's offscreen bit. Two: the sky seen from the
    // ground (0.6 km: the CPU side's colours, and the dome's below 5 km) and from the camera's height when space.js
    // raises it (Atmosphere.setAlt / rebake: the dome's up high)
    const quad = ctx.mesh({ vertexCount: 3, indexCount: 3,
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, offset: 0, stride: 8 }],
      buffers: [new Float32Array([-1, 3, 0, -1, -1, 0, 3, -1, 0]), new Float32Array([0, 2, 0, 0, 2, 0])], indices: new Uint16Array([0, 1, 2]) });
    const table = (bit) => {
      const T = { tex: ctx.texture({ width: W_LUT, height: H_LUT, format: 'rgba16f', target: true }), mi: ctx.instance(lutMat) };
      T.target = g.createTarget({ color: T.tex }); T.view = g.createView({ target: T.target });
      g.viewLayers(bit, T.view); g.clear([0, 0, 0, 0], T.view);
      /* (not a ctx.drawable: Layers.show / only must not hide the bake quads, or with world.sky hidden a change of light
         bakes an empty table and every colour read from it goes dark (the fog, the clear colour, the water's and clouds'
         sky). Only the bake views draw their bits, so a shown quad never reaches the screen. Destroyed in dispose) */
      T.quad = g.createDrawable({ mesh: quad, mi: T.mi, layers: bit, culling: false, order: ORDER.sky });
      return T;
    };
    S.ground = table(BITS.offscreen); S.high = table(BITS.offscreenHigh);
    S.lutTex = S.ground.tex; S.target = S.ground.target; S.view = S.ground.view; S.lutMi = S.ground.mi;
    // the dome: the World's own sphere (its arrays), drawn from inside at the far plane
    const geo = world.sky.geometry, pos = geo.attributes.position.array, idx = geo.index.array;
    const dome = ctx.mesh({ vertexCount: pos.length / 3, indexCount: idx.length, indexType: idx instanceof Uint32Array ? 'u32' : 'u16',
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [new Float32Array(pos)], indices: idx instanceof Uint32Array ? new Uint32Array(idx) : new Uint16Array(idx),
      aabb: { center: [0, 0, 0], half: [1000, 1000, 1000] } });
    S.mi = ctx.instance(domeMat); S.domeLut = null; S.miSpace = ctx.instance(spaceMat); S.miMelt = ctx.instance(meltMat); S.kit = kitFor(ctx).acquire(); S.noise = cloudNoiseTexture();
    // the moon's face: a grey texel until the game's image has loaded (MOON_U.moonTex), then that image
    S.moonTex = ctx.texture({ width: 256, height: 256, format: 'srgba8', levels: 9, webUpload: true });
    g.textureData(S.moonTex, new Uint8Array(256 * 256 * 4).fill(150), { width: 256, height: 256 });
    g.generateMipmaps(S.moonTex);
    for (const mi of [S.mi, S.miSpace, S.miMelt]) {
      g.setTexture(mi, 'moonTex', S.moonTex, SAMPLER.make({ min: 'linearMipLinear', anisotropy: 4 }));
      g.setParam(mi, 'exposure', 'float', 1); /* (three's toneMappingExposure, main.js: 1) */
      for (const k of ['fogLin', 'fogMode', 'fogLH']) g.setParam(mi, k, 'float4', [0, 0, 0, 0]); /* (declared by fog.params, unread here) */
      g.setParam(mi, 'fogLExt', 'float3', [1, 1, 1]);
    }
    planetMaps(S, g, S.miSpace, true); planetMaps(S, g, S.miMelt, true);
    { const A = air(); S.looks = [A.look(g, S.mi, DOME), A.look(g, S.miSpace, [...DOME, ...PLANET_OF]), A.look(g, S.miMelt, MELT)]; }
    /* the melt sheet (sky_low.mat SKY_MELT): a unit square, scaled in the matrix to a plane between the camera and the land */
    const sheet = ctx.mesh({ vertexCount: 4, indexCount: 6, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }],
      buffers: [new Float32Array([-1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1])], indices: new Uint16Array([0, 2, 1, 0, 3, 2]), aabb: { center: [0, 0, 0], half: [1, 1, 1] } });
    S.melt = ctx.drawable({ mesh: sheet, mi: S.miMelt, order: ORDER.transparent, culling: false, hidden: true });
    g.drawOrder(S.melt, ORDER.transparent, { blendOrder: 1, globalBlend: true }); /* (over the land and the water, under the sea of cloud, space.js) */
    S.dome = ctx.drawable({ mesh: dome, mi: S.mi, culling: false }); S.domeMi = S.mi; S.vis = new Shown(); S.its = [{ d: S.dome, sent: null }, { d: S.melt, sent: null }];
    /* (the space program is in OUTPUTS: warm-drawn at the loading screen, so the first climb past 5 km does not stall) */
  },

  update(ctx, { camera, n }) {
    const S = ctx.sky, g = ctx.gfx, A = S.world.atmo, t0 = performance.now();
    // the table, again when the light changed: baked this frame, its two rows read back (they arrive a frame later)
    if (A.gGen !== S.gen) {
      S.gen = A.gGen; const gen = S.gen, u = A.mat.uniforms;
      g.setParam(S.lutMi, 'sunHaze', 'float4', [u.sunDir.value.x, u.sunDir.value.y, u.sunDir.value.z, u.haze.value]);
      g.setParam(S.lutMi, 'expAlt', 'float4', [u.exposure.value, 0.6, 0, 0]); /* (the CPU side's colours are the sky seen from the ground: Atmosphere.update) */
      g.renderView(S.view, 'once'); S.bakes++;
      const rows = [READ_ROWS.horizon, READ_ROWS.zenith];
      Promise.all(rows.map((y) => g.readback(S.target, 0, y, W_LUT, 1))).then((got) => {
        if (S.disposed || gen <= S.taken) return; /* (an older one arriving late) */
        S.taken = gen; S.reads++;
        const at = new Map(rows.map((y, k) => [y, got[k].data])), rowLen = W_LUT * 4;
        A.takeRows((i) => { const r = (i / rowLen) | 0; return at.get(r)[i - r * rowLen]; }, W_LUT);
        if (A.ring) for (const k in FOG_RING) FOG_RING[k].copy(A.ring[k]);
        /* the colours made from the table (the fog, so the clear colour, envLite, the water's, clouds' and deck's sky):
           the World's lighting again, with the key unchanged (no bake again). Only when the light has settled on this
           bake: while it keeps changing (a newer bake already out) the World's next applyLighting takes these, so a
           fast-running clock costs no extra applyLighting and the colours trail by the readback's two frames. */
        if (gen === S.gen) { S.world.applyLighting(); S.applied++; }
      });
    }
    // up high: the dome's table again from the camera's height whenever the World bakes one there (space.js). The same
    // table gives Low's haze from high up (shaders.js LITE_SPACE, Atmosphere.readGround / fitGround): one row looking
    // down, read back from each bake 4 km up or more, and after each change of light once from 20 km (while the dome
    // doesn't use this table: on the ground; up high the next bake there reads it)
    const highUp = A.bakedAlt !== 0.6, u = A.mat.uniforms, sun = u.sunDir.value;
    const bakeHigh = (alt) => {
      g.setParam(S.high.mi, 'sunHaze', 'float4', [sun.x, sun.y, sun.z, u.haze.value]);
      g.setParam(S.high.mi, 'expAlt', 'float4', [u.exposure.value, alt, 0, 0]);
      g.renderView(S.high.view, 'once'); S.bakes++;
      if (alt < 4) return;
      const gen = A.gGen, sa = Math.atan2(sun.z, sun.x);
      g.readback(S.high.target, 0, READ_ROWS.ground, W_LUT, 1).then((r) => {
        if (S.disposed || gen !== A.gGen) return; /* (the light has changed since: its own reading follows) */
        A.fitGround({ buf: r.data, w: W_LUT, alt, sa }, LITE_SPACE); S.gReads++;
      });
    };
    if (highUp && A.bakeN !== S.bakeN) bakeHigh(A.bakedAlt);
    else if (!highUp && A.gGen !== S.primed) bakeHigh(20);
    if (!highUp || A.bakeN !== S.bakeN) S.primed = A.gGen;
    S.bakeN = A.bakeN;
    const lut = highUp ? S.high : S.ground;
    if (S.domeLut !== lut) { S.domeLut = lut; SKY_TABLE.tex = lut.tex; for (const m of [S.mi, S.miSpace, S.miMelt]) g.setTexture(m, 'skyLUT', lut.tex, SAMPLER.make({ wrapS: 'repeat' })); }
    // the dome, and from high up the planet's program (1) and the land melting into it (2); each sent what differs from what it has
    const K = air(), up = K.step(ctx.flight, ctx.scene, camera, n), mi = up ? S.miSpace : S.mi;
    if (mi !== S.domeMi) { g.setMaterial(S.dome, mi); S.domeMi = mi; }
    if (up) planetMaps(S, g, S.miSpace); if (up > 1) planetMaps(S, g, S.miMelt);
    K.begin(); K.add(S.looks[up ? 1 : 0]); if (up > 1) K.add(S.looks[2]); K.end(g);
    const img = MOON_U.moonTex.value?.image;
    if (img !== S.moonSrc && img?.complete && img.naturalWidth === 256 && img.naturalHeight === 256) { S.moonSrc = img; g.uploadImage(S.moonTex, img); g.generateMipmaps(S.moonTex); }
    /* (the dome drawn when the World draws its own: World.sky is hidden in overcast, storm and the like, where the clear colour is the sky) */
    const V = S.vis.begin(ctx); V.is(S.its[0], S.world.sky.visible !== false && S.world.sky.parent?.visible !== false); V.is(S.its[1], up > 1); V.end(g);
    S.ms += performance.now() - t0; S.frames++;
  },

  dispose(ctx) {
    const S = ctx.sky; if (!S) return;
    S.disposed = true; for (const l of S.looks || []) air().free(l); SKY_TABLE.onDrop?.(); SKY_TABLE.onDrop = null; SKY_TABLE.tex = 0;
    S.kit?.forget(S.miSpace); S.kit?.forget(S.miMelt); S.kit?.release();
    for (const T of [S.ground, S.high]) if (T) { if (T.quad) ctx.gfx.destroyDrawable(T.quad); ctx.gfx.destroyView(T.view); ctx.gfx.destroyTarget(T.target); }
  },
});

// the planet's pictures: the Earth's (once loaded: a grey texel before) and the cloud noise, through the flight's kit (uploaded once)
function planetMaps(S, g, mi, first = false) {
  const kit = S.kit;
  if (!kit.bind(mi, 'earthDay', PLANET.earthDay.value) && first) g.setTexture(mi, 'earthDay', S.moonTex);
  if (!kit.bind(mi, 'earthLights', PLANET.earthLights.value) && first) g.setTexture(mi, 'earthLights', S.moonTex);
  kit.bind(mi, 'noiseTex', S.noise);
}

// what it has done (tools: bakes of the table, readbacks applied, update ms per frame)
export const skyStats = (layers) => { const L = layers?.live?.get(ID); const S = L?.ctx.sky; return S ? { bakes: S.bakes, reads: S.reads, applied: S.applied, groundReads: S.gReads, msPerFrame: S.frames ? S.ms / S.frames : 0, frames: S.frames } : null; };
