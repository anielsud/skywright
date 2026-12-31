// The water, set up and drawn by C++ (kern/waters.h Sea): the sea about the camera, the core's shores, the lakes and the squares': one program for each way the
// ground's depth is known. The fine heights, the
// ripples and the shore from what the World's making left (WaterBed), the depths and the dry squares past the core from the outer tiles (kern/farWater.h). Its light is the weather's (kern/weather.h).
// Here: the lakes, handed over once, and which of it is to be seen.
import { ORDER, BITS } from '../layers.js';
import { drawn, inAir } from '../stageK.js';
import { canvasOf } from '../canvasSize.js';
import { air } from '../../airK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.water': [{ output: 'sky_lut' }, { output: 'mirror_solid', tiers: ['high', 'ultra'] }, { output: 'mirror_streak', needs: ['city', 'rain'], tiers: ['medium', 'high', 'ultra'] }, { output: 'water_low', needs: ['!reef'] }, { output: 'water_low_reef', needs: ['reef'] }, { output: 'water_low_shore', needs: ['!reef', 'shore'] }, { output: 'water_low_shore_reef', needs: ['reef', 'shore'] }, { output: 'water_low_vdepth', needs: ['!reef'] }, { output: 'water_low_vdepth_reef', needs: ['reef'] }],
};

export const ID = 'world.water';
const GROUP = { plane: 0, shore: 1, lakes: 2, squares: 3 }; // (which bit each is: kern/farWater.h SeaPart)
const lakesOf = (ctx) => ctx.flight.world.towns?.lakes || null, bit = (o, k) => (o && o.visible && !o.high ? 1 << k : 0);
// the lakes as Sea::open takes them, where the World's build left them (kern/placeWaters.h Drapes)
const told = (E, lakes) => (lakes ? new Float64Array(E.memory.buffer, lakes.p, 6) : [0, 0, 0, 0, 0, 0]);
drawn(ID, { life: 'world', order: ORDER.water, bits: BITS.world,
  of(ctx) { const W = ctx.flight?.world; if (!W?.water) return false; const A = air(), L = (ctx.lakes = lakesOf(ctx)); return { E: A.E, wx: W.wx, a: (E) => [A.p, W.water.p, ...told(E, L), W.wx.p] }; },
  still: (ctx) => ctx.lakes === lakesOf(ctx),
  feed(ctx, v, frame) {
    const W = ctx.flight.world; inAir(ctx, frame);
    v[0] = ctx.on && shown(W.group) ? bit(W.water, GROUP.plane) | bit(W.shoreWater, GROUP.shore) | (W.towns?.lakes && shown(W.towns.group) ? 1 << GROUP.lakes : 0) | (W.squares ? 1 << GROUP.squares : 0) : 0;
    v[1] = W.building.E.cvCut() >>> 0; v[2] = W.tiles?.water || 0; v[3] = canvasOf()?.height || 0; return true;
  } });
