// The towns outside a city in New mode (#642 towns): the draw side of src/realBuildings.js RealScenery's buildings
// (buildBuildings: every building of a place with no city, its piers, porches, balconies, steeples, written by
// kern/village.h (src/villageK.js) a 1 km chunk at a time) and its railways (buildRails: ballast and steel per
// 2 km square), the parts of Classic's world.towns.group the city, landmark, bridge and site layers leave.
// Notes: src/gfx/layers/notes/towns.md.
//
//   world.towns.chunks  the houses, drawn by C++ (kern/homes.h; src/homesK.js), one call a frame; here the materials, the pictures (wallPics.js)
//                       and the frame's numbers
//   world.towns.rails   the railway squares, world.towns.river the canyon's river: drawn by C++ (kern/tracks.h; src/tracksK.js)
// The houses are on BITS.world | BITS.city (the buildings' stats class).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { buildingAtlas, packAtlas, wallPx, TOWN_FAR } from '../../buildings.js';
import { LOW_ANISO } from '../../aniso.js';
import { SAMPLER } from '../gfx.js';
import { RiverK } from '../../tracksK.js';
import { matsOf } from '../../thingsK.js';
import { castersOf, shadowCfg } from '../quality.js';
import { NEAR_FIRST } from './buildings.js';
import { WallPics, wallTier, hourOf } from './wallPics.js';

export const ID = 'world.towns.chunks', RAILS = 'world.towns.rails', RIVER = 'world.towns.river';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data */
export const OUTPUTS = {
  'world.towns.chunks': [{ output: 'facade_lean', tiers: ['low'] }, { output: 'facade_lean_cut', tiers: ['low'] }, 'building_low_dd', { output: 'facade_lean_m', tiers: ['medium'] }, { output: 'facade_lean_r', tiers: ['high', 'ultra'] }, { output: 'facade_lean_cut_m', tiers: ['medium'] }, { output: 'facade_lean_cut_r', tiers: ['high', 'ultra'] }],
  'world.towns.rails': ['struct_low'],
  'world.towns.river': [{ output: 'river_low', maps: ['canyon'] }],
};
const UPLOAD = 6 << 20; /* (bytes of houses a frame) */
registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world | BITS.city,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns, K = T?.grid?.homes; if (!K?.live || T.city) return; /* (a city's place: no towns of their own, the city layer's) */
    const A = buildingAtlas(wallPx(W.qName)), q = wallTier(W.qName), names = ['facade_lean' + q, 'facade_lean_cut' + q, 'building_low_dd'], ids = await Promise.all(names.map((n) => ctx.material(n))); if (!A.packTex) packAtlas(A); if (!K.live) return;
    const pen = new Pen(ctx, K.E, K.p); K.hold(pen); K.casts(castersOf(W.qName).has(ID) && !!shadowCfg(W.qName)); pen.mats(Object.fromEntries(names.map((n, i) => [n, ids[i]]))); ctx.S = { W, T, K, A, pics: new WallPics(ctx, A, false, (k, id) => K.pic(k, id)), ms: 0 };
  },
  /* (every page frame, drawn or not: what's sent keeps its pace while the GPU is behind; a drawn one's call is update's) */
  stream(ctx, { camera, draw }) { if (!draw) homes(ctx, camera, false); },
  update(ctx, { camera }) { homes(ctx, camera, true); },
  dispose(ctx) { ctx.S?.K.leave(!!ctx.flight?.world?.disposed); }, /* (its meshes stay in the core as long as the World: a layer made again on it draws them) */
});
function homes(ctx, camera, drawn) {
  const S = ctx.S; if (!S?.K.live || !camera) return; const t0 = performance.now(), { W, T, K } = S, e = camera.matrixWorld.elements; S.pics.sync();
  const on = ctx.on && T.group.visible !== false && W.group?.visible !== false && !W.high; /* (World.highHide: not drawn from high up) */
  K.frame([e[12], e[14], on ? 1 : 0, NEAR_FIRST.on ? 1 : 0, T.view, TOWN_FAR.d, UPLOAD, ...hourOf(T.mat?.emissiveIntensity ?? 0)], drawn); ctx.pen.send(); S.ms += performance.now() - t0;
}
// ---------------- the railways and the river ----------------
const on_ = (ctx, W) => ctx.on && W.towns.group.visible !== false && W.group?.visible !== false && !W.high;
registerLayer({
  id: RAILS, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns; if (!T?.rails) return; const M = await matsOf(ctx, OUTPUTS[RAILS]), K = T.rails; if (!K.live) return; const pen = new Pen(ctx, K.E, K.p); pen.mats(M); K.hold(pen); ctx.K = K;
  },
  stream(ctx, { camera, draw }) { if (!draw) rails(ctx, camera, false); },
  update(ctx, { camera }) { rails(ctx, camera, true); },
  dispose(ctx) { ctx.K?.leave(!!ctx.flight?.world?.disposed); },
});
function rails(ctx, camera, drawn) { const K = ctx.K; if (!K?.live || !camera) return; const W = ctx.flight.world, e = camera.matrixWorld.elements; K.frame(e[12], e[14], on_(ctx, W), W.layout?.U, drawn); ctx.pen.send(); }
registerLayer({
  id: RIVER, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const o = ctx.flight?.world?.towns?.river; if (!o?.geometry) return; const M = await matsOf(ctx, ['river_low']), g = ctx.gfx, nm = o.material.normalMap, c = nm.image, tex = ctx.texture({ width: c.width, height: c.height, format: 'rgba8', levels: Math.floor(Math.log2(c.width)) + 1, webUpload: true });
    g.uploadImage(tex, c); g.generateMipmaps(tex); ctx.K = new RiverK(ctx, M, o, tex, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: LOW_ANISO }));
  },
  update(ctx) { if (ctx.K) ctx.K.frame(on_(ctx, ctx.flight.world)); },
  dispose(ctx) { ctx.K?.end(); },
});
