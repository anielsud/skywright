// The vehicle's painted shadow at Low and Medium, which have no shadow map, drawn by C++ (kern/softShadow.h): a patch on the ground, darkened by the vehicle's outline from above.
// Here: the outline's picture, drawn by the works once and again when parts come off (kern/build/solid.h vehicleOutline), and once a frame where the vehicle and the light are.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { show, DRAWN } from '../../showK.js';
import { keep, letGo } from '../../lentK.js';
import { WorldK } from '../../worldK.js';
import { matsOf } from '../../thingsK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { 'F.ac.softShadow': [{ output: 'soft_shadow', tiers: ['low', 'medium'] }] };
const SIDE = 96, SEEN = 32, BOX = 28; // (kern/softShadow.h ShadowSeen)

// the outline of what is left of the vehicle: its picture to the renderer, where it lies in the vehicle's space to the C++
function outline(ctx, ac) { const B = ac.built, O = B ? B.shop.outline(B.V, (k) => ac.parts.some((p) => p.i === k && !p.alive), SIDE) : null; if (O) ctx.gfx.textureData(ctx.tex, O.data, { width: SIDE, height: SIDE }); return O ? [O.cx, O.cz, O.hx, O.hz] : [0, 0, 0, 0]; }
// near the ground, and its outline another than the one the renderer has: drawn, and the frame's records made with it
function again(ctx) { const { E, p } = ctx, O = outline(ctx, ctx.flight.ac); new Float64Array(E.memory.buffer, ctx.seen, SEEN).set(O, BOX); E.penBegin(p); E.shadeFrame(p); ctx.pen.send(); }
registerLayer({
  id: 'F.ac.softShadow', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const F = ctx.flight; if (!F?.ac?.root || F.world.q.shadows) return; /* (High, Ultra: the real one) */ const M = await matsOf(ctx, ['soft_shadow']), E = (ctx.E = WorldK.of(F.world).E); keep(E); ctx.tex = ctx.texture({ width: SIDE, height: SIDE, format: 'rgba8' }); ctx.ac = null; ctx.acs = 0;
    ctx.p = E.shadeNew(ctx.tex) >>> 0; ctx.seen = E.shadeSeen(ctx.p) >>> 0; (ctx.pen = new Pen(ctx, E, ctx.p)).mats(M); ctx.line = show().line(DRAWN.shade, E, ctx.p, ctx.pen, ctx.def); ctx.line.done = (out) => { if (out[0]) again(ctx); };
  },
  update(ctx) {
    const { E, p } = ctx; if (!p || !ctx.flight.world.kern) return; const F = ctx.flight, W = F.world, ac = F.ac, root = ac?.root, on = ctx.on && !!root && root.visible && !!root.parent;
    const V = new Float64Array(E.memory.buffer, ctx.seen, SEEN); V[0] = on ? 1 : 0;
    if (on) { if (ctx.ac !== ac) { ctx.ac = ac; ctx.acs++; } let left = 0; for (const q of ac.parts) if (q.alive) left++; root.updateMatrixWorld(); const x = ac.x, l = W.lightDir, c = W.sun.color; V[1] = x.x; V[2] = x.y; V[3] = x.z; V.set(root.matrixWorld.elements, 4); V[20] = l.x; V[21] = l.y; V[22] = l.z; V[23] = c.r; V[24] = c.g; V[25] = c.b; V[26] = W.sun.intensity; V[27] = ctx.acs * 1000 + left; }
    ctx.line.go(true);
  },
  dispose(ctx) { if (ctx.p) { ctx.line.end(); ctx.E.shadeFree(ctx.p); letGo(ctx.E); } },
});
