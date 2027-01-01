// The rocket's pitch ladder, drawn by C++ (kern/ladder.h) over the finished picture, so it never trails it. Here: whether it shows, and once a frame what it is drawn from.
// Only the views that fly the rocket have it (chase and cockpit: the camera says); not on foot, not once it's wrecked, not with the HUD off.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { link } from '../../link.js';
import { canvasOf } from '../canvasSize.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { 'F.ladder': ['mark_low'] };

// F: the flight; hidden: the HUD's off; V: where its numbers go, in E's memory (kern/ladder.h LadderIn) -> whether it's to be seen (LadderAsk)
export function ladderNumbers(E, F, camera, canvas, hidden, V) {
  const { ac } = F, q = camera.quaternion, a = ac.q, v = ac.v, to = V.byteOffset; /* (read first: if the memory grows below, V is of the old one and says 0) */ E.areset(); const at = E.aalloc(38 * 8) >>> 0, A = new Float64Array(E.memory.buffer, at, 38);
  A.set([+!!F.onFoot, +!!ac.dead, +!!ac.isRocket, ac.rocketK || 0, +!!hidden, +(camera.userData.ladder !== false), +!!camera.userData.cockpit, canvas.clientWidth, canvas.clientHeight, canvas.width, canvas.height, q.x, q.y, q.z, q.w]);
  A.set(camera.projectionMatrix.elements, 15); A.set([a.x, a.y, a.z, a.w, v.x, v.y, v.z], 31); return E.ladderFor(to, at) !== 0;
}
drawn('F.ladder', { order: ORDER.transparent, bits: BITS.hud,
  of(ctx) { const F = ctx.flight; if (!F?.ac || !F.effects) throw new Error('no vehicle'); return { E: F.effects.E }; }, /* (the flight's module) */
  feed(ctx, v, { camera }) { const c = canvasOf(); return !!c && ctx.on && ladderNumbers(ctx.C.E, ctx.flight, camera, c, !!link.set.readouts?.hidden, v); } });
