// The rocket's pitch ladder, drawn by C++ (kern/ladder.h) over the finished picture, so it never trails it. Here: whether it shows, and once a frame what it is drawn from.
// Only the views that fly the rocket have it (chase and cockpit: the camera says); not on foot, not once it's wrecked, not with the HUD off.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { link } from '../../link.js';
import { canvasOf } from '../canvasSize.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { 'F.ladder': ['mark_low'] };

// F: the flight; hidden: the HUD's off; V: where its numbers go (kern/ladder.h LadderIn) -> whether it's to be seen
export function ladderNumbers(F, camera, canvas, hidden, V) {
  const ac = F.ac;
  if (hidden || F.onFoot || ac.dead || !(ac.isRocket && ac.rocketK > 0.5) || camera.userData.ladder === false) return false;
  V[0] = camera.userData.cockpit ? 1 : 0; V[1] = canvas.clientWidth; V[2] = canvas.clientHeight; V[3] = canvas.width; V[4] = canvas.height;
  const q = camera.quaternion, v = ac.v, x = q.x, y = q.y, z = q.z, w = q.w;
  V[5] = x; V[6] = y; V[7] = z; V[8] = w; V.set(camera.projectionMatrix.elements, 9);
  const a = ac.q, p = a.x, r = a.y, s = a.z, t = a.w; // (the nose: (0, 0, -1) turned by its quaternion)
  V[25] = -2 * (p * s + t * r); V[26] = -2 * (r * s - t * p); V[27] = 2 * (p * p + r * r) - 1;
  V[28] = v.x; V[29] = v.y; V[30] = v.z; return true;
}
drawn('F.ladder', { order: ORDER.transparent, bits: BITS.hud,
  of(ctx) { const F = ctx.flight; if (!F?.ac || !F.effects) throw new Error('no vehicle'); return { E: F.effects.E }; }, /* (the flight's module) */
  feed(ctx, v, { camera }) { const c = canvasOf(); return !!c && ctx.on && ladderNumbers(ctx.flight, camera, c, !!link.set.readouts?.hidden, v); } });
