// The water, set up and drawn by C++ (kern/waters.h Sea): the sea about the camera, the core's shores, the baked layout's water, the lakes and the new ground's squares': one program for each way the
// ground's depth is known. The layout's pieces come and go as its chunks stream and change level: the C++ takes them from the chunks themselves (kern/chunks.h), in the same frame; the fine heights, the
// ripples and the shore from what the World's making left (WaterBed), the depths and the dry squares past the core from the outer tiles (kern/farWater.h). Its light is the weather's (kern/weather.h).
// Here: the lakes, handed over once, and which of it is to be seen.
import { ORDER, BITS } from '../layers.js';
import { drawn, inAir } from '../stageK.js';
import { air } from '../../airK.js';
import { putIn } from '../../kernMod.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.water': [{ output: 'water_low', needs: ['!reef'] }, { output: 'water_low_reef', needs: ['reef'] }, { output: 'water_low_shore', needs: ['!reef', 'shore'] }, { output: 'water_low_shore_reef', needs: ['reef', 'shore'] }, { output: 'water_low_vdepth', needs: ['!reef'] }, { output: 'water_low_vdepth_reef', needs: ['reef'] }],
};

export const ID = 'world.water';
const GROUP = { plane: 0, shore: 1, layout: 2, cliffs: 3, lakes: 4, squares: 5 }; // (kern/waters.h Sea)
const lakesOf = (ctx) => ctx.flight.world.towns?.lakes || null, bit = (o, k) => (o && o.visible && !o.high ? 1 << k : 0);
// the lakes as Sea::open takes them
function told(E, lakes) {
  if (!lakes) return [0, 0, 0, 0, 0, 0]; const { pos, dep, idx, pond } = lakes, put = (A) => putIn(E, A, E.aalloc); return [dep.length, idx.length, put(pos), put(dep), put(idx), pond ? 1 : 0];
}
drawn(ID, { life: 'world', order: ORDER.water, bits: BITS.world,
  of(ctx) { const W = ctx.flight?.world; if (!W?.water) return false; const A = air(), L = (ctx.lakes = lakesOf(ctx)); return { E: A.E, wx: W.wx, a: (E) => [A.p, W.water.p, ...told(E, L)] }; },
  still: (ctx) => ctx.lakes === lakesOf(ctx),
  feed(ctx, v, frame) {
    const W = ctx.flight.world, L = W.layout; inAir(ctx, frame);
    v[0] = ctx.on && shown(W.group) ? bit(W.water, GROUP.plane) | bit(W.shoreWater, GROUP.shore) | bit(L?.group, GROUP.layout) | bit(L?.cliffGroup, GROUP.cliffs) | (W.towns?.lakes && shown(W.towns.group) ? 1 << GROUP.lakes : 0) | (W.squares ? 1 << GROUP.squares : 0) : 0;
    v[1] = L?.ck?.p || 0; v[2] = W.tiles?.water || 0; return true;
  } });
