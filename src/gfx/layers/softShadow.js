// The vehicle's painted shadow at Low and Medium, which have no shadow map, set up and drawn by C++ (kern/setup.h, softShadow.h): a patch on the ground, darkened by the vehicle's outline
// from above. Here: the outline, asked of the works once and again when parts come off (kern/build/solid.h vehicleOutline), and once a frame where the vehicle and the light are.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { WorldK } from '../../worldK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { 'F.ac.softShadow': [{ output: 'soft_shadow', tiers: ['low', 'medium'] }] };
const SIDE = 96, SEEN = 32, BOX = 28; // (kern/softShadow.h ShadowSeen)

// near the ground, and what is left of the vehicle another shape than the one the renderer has: its picture there, where it lies in the vehicle's space here, and the frame's records made with it
function again(ctx, { E, p, pen }) {
  const ac = ctx.flight.ac, B = ac.built, O = B ? B.shop.outline(B.V, (k) => ac.parts.some((q) => q.i === k && !q.alive), SIDE) : null, at = E.shadePic(p, O ? 1 : 0) >>> 0; if (O) new Uint8Array(E.memory.buffer, at, SIDE * SIDE * 4).set(O.data);
  new Float64Array(E.memory.buffer, ctx.seen, SEEN).set(O ? [O.cx, O.cz, O.hx, O.hz] : [0, 0, 0, 0], BOX); E.shadeFrame(p); pen.send();
}
drawn('F.ac.softShadow', { order: ORDER.transparent, bits: BITS.world,
  of(ctx) { const F = ctx.flight; return !!F?.ac?.root && { E: WorldK.of(F.world).E }; },
  made(ctx, C) { ctx.ac = null; ctx.acs = 0; ctx.seen = C.E.shadeSeen(C.p) >>> 0; C.line.done = (out) => { if (out[0]) again(ctx, C); }; },
  feed(ctx) {
    if (!ctx.flight.world.kern) return null; const F = ctx.flight, W = F.world, ac = F.ac, root = ac?.root, on = ctx.on && !!root && root.visible && !!root.parent;
    const V = new Float64Array(ctx.C.E.memory.buffer, ctx.seen, SEEN); V[0] = on ? 1 : 0;
    if (on) { if (ctx.ac !== ac) { ctx.ac = ac; ctx.acs++; } let left = 0; for (const q of ac.parts) if (q.alive) left++; root.updateMatrixWorld(); const x = ac.x, l = W.lightDir, c = W.sun.color; V[1] = x.x; V[2] = x.y; V[3] = x.z; V.set(root.matrixWorld.elements, 4); V[20] = l.x; V[21] = l.y; V[22] = l.z; V[23] = c.r; V[24] = c.g; V[25] = c.b; V[26] = W.sun.intensity; V[27] = ctx.acs * 1000 + left; }
    return true;
  } });
