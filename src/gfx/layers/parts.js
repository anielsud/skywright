// New York's placed parts (src/squares.js, kern/parts.h): elevated railways, piers, railings, lamps, signals, signs, hydrants, benches, tree pits, set up and drawn by
// C++ (kern/partsShown.h, partsDraw.h: all of them in one draw, those that throw a shadow in one more; gfx/materials/parts_low.mat: how they look), and the lamps' glow at
// night; and what is written on the signs (kern/boards.h), from one small picture. Here: where the letters are in that, handed over once, and the clock the signals go by.
import { registerFacts, ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { noWorld } from '../../worldK.js';
import { putIn } from '../../kernMod.js';
import { clockOf } from '../../trafficK.js';
import { letters } from '../../signText.js';
export const OUTPUTS = { 'world.parts': [{ output: 'parts_low', maps: ['nyc'] }, { output: 'lamp_pts_low', maps: ['nyc'], needs: ['lamps'] }, { output: 'sign_low', maps: ['nyc'], needs: ['signs'] }] };
export const ID = 'world.parts';
registerFacts((g, add) => { if (g.flight?.world) add('signs', g.flight.world.squares?.index.signs); });
// (the counts: tools and tests, kern/partsDraw.h pdCount)
const counts = (p) => (what, m = null) => { const { E } = noWorld(); let q = 0; if (m) { q = E.halloc(128) >>> 0; new Float64Array(E.memory.buffer, q, 16).set(m); } const v = E.pdCount(p, what, q); if (q) E.hfree(q); return v; };
drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx, W) => !!W.squares?.index.p?.length, a: (ctx, W, E) => [W.squares.index.signs > 0 ? putIn(E, letters(), E.aalloc) : 0],
  feed(ctx, v, W) { v[0] = clockOf(W); }, made(ctx, C, W) { W.squares.drawn = counts(C.p); }, over(ctx, C, W) { W.squares.drawn = null; } }) });
