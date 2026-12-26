// The city (#642), drawn by C++ (kern/cityDraw.h: what shows and how, one call a frame): the near city's buildings, their roof furniture and relief, and
// the far city, as realCity.js and farCity.js hand them over (kern/cityStream.h). What is left here is the page's: the materials, the pictures
// (wallPics.js), and the frame's numbers. Which program draws what: kern/walls.h; gfx/materials/facade_lean.mat.
// Sub-layers (shown alone by their names): world.towns.city (cells, the groups' own levels, low tiles), .far (far cells and
// sets), .furn (roof furniture), farCity.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { FAR_ON } from '../../farCity.js';
import { OCC } from '../../cityShared.js';
import { castersOf, shadowCfg } from '../quality.js';
import { WallPics, leanTier, wallTier, hourOf } from './wallPics.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.city': [{ output: 'building_low_f', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'building_low_fdd', needs: ['city'] }, { output: 'furn_lean', needs: ['city'], tiers: ['low'] }, { output: 'furn_lean_cut', needs: ['city'], tiers: ['low'] }, { output: 'furn_lean_r', needs: ['city'], tiers: ['medium'] }, { output: 'furn_lean_cut_r', needs: ['city'], tiers: ['medium'] }, { output: 'far_city_low', needs: ['city'], tiers: ['low'] }, { output: 'far_city_low_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_p', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_gf', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_fu_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_cut', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_p_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_p_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_gf_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_gf_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_cut_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_cut_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'building_low_dd', needs: ['city'] }],
};

export const ID = 'world.towns.city';
export const SUBS = { far: 'world.towns.city.far', furn: 'world.towns.city.furn', farcity: 'farCity' };
/* switches of the tests and tools, read every frame. RELIEF: the buildings' relief above Low (realCity.js relPutCore: cornices, parapets, storefronts, sign
   boards, fire escapes; tools/test/jobs/hangar_new.js); NEAR_FIRST: off, every drawable at priority 0, Filament's own order (tools/gfx/fragcount.py) */
export const RELIEF = { on: true }, NEAR_FIRST = { on: true };
const SPLIT = 250, UPLOAD = 6 << 20; /* (SPLIT: m from a cell's box within which its pieces are drawn on their own; UPLOAD: bytes of mesh data a frame at most) */
const SUB_CTX = {}; /* (the sub-layers' contexts: shown or not; the main layer draws them) */
for (const id of Object.values(SUBS)) registerLayer({ id, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world, create(ctx) { SUB_CTX[id] = ctx; }, dispose(ctx) { if (SUB_CTX[id] === ctx) delete SUB_CTX[id]; } });
const shown = (id) => SUB_CTX[id]?.on ?? true;

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world | BITS.city,
  async create(ctx) {
    const W = ctx.flight?.world, city = W?.towns?.city, K = city?.core; if (!K?.live) return; /* (no city: nothing to draw) */
    const q = W.qName, lr = leanTier(q), wr = wallTier(q), light = q === 'low' || q === 'medium'; /* (light: the roof furniture's own program, furn_lean.mat) */
    const names = ['building_low_dd', 'building_low_fdd', 'far_city_low' + lr, ...(light ? ['furn_lean' + lr, 'furn_lean_cut' + lr] : ['building_low_f']), ...['', '_p', '_gf', '_cut', '_fu'].map((k) => 'facade_lean' + k + wr)], ids = await Promise.all(names.map((n) => ctx.material(n)));
    if (!K.live) return; K.casts(castersOf(q).has(ID) && !!shadowCfg(q)); const pen = new Pen(ctx, K.E, K.p); K.hold(pen); pen.mats(Object.fromEntries(names.map((n, i) => [n, ids[i]])));
    ctx.city = { K, city, pics: new WallPics(ctx, city.atlas, !light, (k, id) => K.pic(k, id)), ms: 0 };
  },
  /* (every page frame, drawn or not: the city's streaming keeps its pace while the GPU is behind; a drawn one's call is update's) */
  stream(ctx, { camera, draw }) { if (!draw) frame(ctx, camera, false); },
  update(ctx, { camera }) { frame(ctx, camera, true); },
  dispose(ctx) { ctx.city?.K.leave(!!ctx.flight?.world?.disposed); }, /* (its meshes stay in the core as long as the World: a layer made again on it draws them) */
});

function frame(ctx, camera, drawn) {
  const S = ctx.city; if (!S?.K.live || !camera) return; const t0 = performance.now(), { K, city } = S, W = ctx.flight.world, e = camera.matrixWorld.elements; S.pics.sync();
  /* (World.highHide: from high up the towns aren't drawn, the far city sinks into the ground and then isn't drawn either (farGone)) */
  const towns = city.group?.visible !== false && W.towns?.group?.visible !== false && !W.high, far = FAR_ON.on && W.group?.visible !== false && !(W.high && W.farGone);
  K.frame([e[12], e[13], e[14], drawn && OCC.on ? W.heightAt(e[12], e[14]) : 0, (towns && ctx.on ? 1 : 0) | (towns && shown(SUBS.far) ? 2 : 0) | (towns && shown(SUBS.furn) ? 4 : 0) | (far && shown(SUBS.farcity) ? 8 : 0), (RELIEF.on ? 1 : 0) | (NEAR_FIRST.on ? 2 : 0), SPLIT, city.far?.group?.sink || 0, UPLOAD,
    OCC.on ? 1 : 0, OCC.r, OCC.max, OCC.corners, OCC.h, ...hourOf(K.emissiveK)], drawn); S.ms += performance.now() - t0;
}
