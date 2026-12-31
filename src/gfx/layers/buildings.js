// The city, set up and drawn by C++ (kern/townFrames.h, cityDraw.h: what shows and how, one call a frame): the near city's buildings, their roof furniture and relief, and the far city, as
// realCity.js and farCity.js hand them over (kern/cityStream.h). Which program draws what: kern/walls.h; gfx/materials/facade_lean.mat. Here: whose it is, and whether it shows.
// Sub-layers (shown alone by their names): world.towns.city (cells, the groups' own levels, low tiles), .far (far cells and
// sets), .furn (roof furniture), farCity.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil, kept } from '../../soilK.js';
import { FAR_ON } from '../../farCity.js';
import { OCC } from '../../cityShared.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.city': [{ output: 'building_low_f', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'building_low_fdd', needs: ['city'] }, { output: 'furn_lean', needs: ['city'], tiers: ['low'] }, { output: 'furn_lean_cut', needs: ['city'], tiers: ['low'] }, { output: 'furn_lean_r', needs: ['city'], tiers: ['medium'] }, { output: 'furn_lean_cut_r', needs: ['city'], tiers: ['medium'] }, { output: 'far_city_low', needs: ['city'], tiers: ['low'] }, { output: 'far_city_low_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'far_city_low_n', needs: ['city', 'lamps'], tiers: ['low'] }, { output: 'far_city_low_r_n', needs: ['city', 'lamps'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_p', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_gf', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_fu_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_cut', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_p_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_p_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_gf_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_gf_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'facade_lean_cut_m', needs: ['city'], tiers: ['medium'] }, { output: 'facade_lean_cut_r', needs: ['city'], tiers: ['high', 'ultra'] }, { output: 'building_low_dd', needs: ['city'] }],
};

export const ID = 'world.towns.city';
export const SUBS = { far: 'world.towns.city.far', furn: 'world.towns.city.furn', farcity: 'farCity' };
/* switches of the tests and tools, read every frame. RELIEF: the buildings' relief above Low (kern/town.h: cornices, parapets, storefronts, sign
   boards, fire escapes; tools/test/jobs/hangar_new.js); NEAR_FIRST: off, every drawable at priority 0, Filament's own order (tools/gfx/fragcount.py) */
export const RELIEF = { on: true }, NEAR_FIRST = { on: true };
const SUB_CTX = {}; /* (the sub-layers' contexts: shown or not; the main layer draws them) */
for (const id of Object.values(SUBS)) registerLayer({ id, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world, create(ctx) { SUB_CTX[id] = ctx; }, dispose(ctx) { if (SUB_CTX[id] === ctx) delete SUB_CTX[id]; } });
const shown = (id) => SUB_CTX[id]?.on ?? true;

drawn(ID, { order: ORDER.world, bits: BITS.world | BITS.city, streams: true, ...onSoil({ ...kept((W) => W.towns?.city?.core), on: () => true,
  feed(ctx, v, W) { /* (World.highHide: from high up the towns aren't drawn, the far city sinks into the ground and then isn't drawn either (farGone)) */
    const city = W.towns.city, towns = city.group?.visible !== false && W.towns.group?.visible !== false && !W.high, far = FAR_ON.on && W.group?.visible !== false && !(W.high && W.farGone);
    v[0] = (towns && ctx.on ? 1 : 0) | (towns && shown(SUBS.far) ? 2 : 0) | (towns && shown(SUBS.furn) ? 4 : 0) | (far && shown(SUBS.farcity) ? 8 : 0); v[1] = (RELIEF.on ? 0 : 1) | (NEAR_FIRST.on ? 0 : 2) | (OCC.on ? 0 : 4); v[2] = city.far?.group?.sink || 0;
  } }) });
