// The fighter's head-up display on the combiner glass of the player's own aircraft, set up and drawn by C++ (kern/setup.h, hud.h; the glass and its numbers: src/liveHud.js). Here: which
// glasses there are, and once a frame where each is and what the aircraft tells it. Notes: src/gfx/layers/notes/effects.md.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { put } from '../../worksK.js';
import { hudWatched } from '../../liveHud.js';
import { SOLO } from '../../solo.js';
import { shown } from '../../place.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { 'F.hud': [{ output: 'hud_low', needs: ['hud'] }] };
const SEEN = 22; // (kern/hud.h GlassSeen)

// the aircraft's glasses, new ones (it has been built again)
function glasses(ctx, solos) {
  const { E, p, pen } = ctx.C; ctx.solos = solos; ctx.glass = solos.filter((q) => q.what === SOLO.HUD).map((q) => q.mesh); const N = ctx.glass.map((g) => g.numbers.p); E.penBegin(p); E.hudClear(p);
  ctx.glass.forEach((g, i) => { const P = g.geometry.attributes.position, ix = g.geometry.index, n = ix ? ix.count : P.count, a = put(E, Float32Array.from(P.array)), b = put(E, ix ? Uint16Array.from(ix.array) : Uint16Array.from({ length: n }, (_, k) => k)); E.hudGlass(p, a, P.count, b, n, put(E, g.boxes), N[i]); });
  pen.send(); ctx.seen = E.hudSeen(p) >>> 0;
}
drawn('F.hud', { order: ORDER.transparent, bits: BITS.world,
  of(ctx) { const F = ctx.flight; if (!F?.ac || !F.effects) throw new Error('no vehicle'); return { E: F.effects.E }; }, /* (the flight's module) */
  made(ctx) { ctx.ac = ctx.flight.ac; ctx.solos = null; ctx.glass = []; },
  feed(ctx, v, { camera }) {
    const { E } = ctx.C, B = ctx.ac.built; if (ctx.flight.ac !== ctx.ac || !B) return null; if (B.solos !== ctx.solos) glasses(ctx, B.solos); const G = ctx.glass, n = G.length; if (!n) return null;
    const V = new Float64Array(E.memory.buffer, ctx.seen, 3 + n * SEEN), e = camera.matrixWorld.elements; V[0] = e[12]; V[1] = e[13]; V[2] = e[14];
    for (let k = 0; k < n; k++) { const g = G[k], o = 3 + k * SEEN, on = ctx.on && !!g.parent && shown(g); V[o] = on ? 1 : 0; if (!on) continue; g.updateMatrixWorld(); V[o + 1] = hudWatched(g) ? 1 : 0; V.set(g.says, o + 2); V.set(g.matrixWorld.elements, o + 6); } return true;
  } });
