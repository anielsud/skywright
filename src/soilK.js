// What a World is drawn by, as the C++ has it (kern/scene.h Soil): its ground's photographs, its rock, where the maps lie, the tunnels near, the light on it, filled by the World itself (kern/placeSoil.h), the pictures told once a frame by
// whichever of the ground's layers comes first (src/gfx/layers/terrain.js, tiles.js, roads.js, layout.js, squares.js). What each layer makes of it is there.
import { WorldK, noWorld } from './worldK.js';
import { air } from './airK.js';
import { tex } from './roadSurface.js';
import { putIn } from './kernMod.js';
import { floatsOf } from './threeFast.js';
import { boxOf } from './gfx/layers/threeKit.js';
import { kitFor, samplerOf, MISSING } from './gfx/layers/groundKit.js';
import { Pen } from './gfx/pen.js';
import { canvasOf, pixelRatio } from './gfx/canvasSize.js';

const PICS = 9, SOIL_PICS = 394 * 8; // (kern/scene.h Soil: how many pictures, where they are)
let paves = null; export const paving = () => (paves ||= ['asphalt_d', 'gravel_d', 'sidewalk_d'].map((n) => ({ value: tex(n, true) }))); // (the tarmac's, the gravel's, the slabs')

export class SoilK {
  constructor(W) { this.W = new WeakRef(W); this.E = noWorld().E; this.p = this.E.soilNew() >>> 0; this.q = this.E.halloc(40 + PICS * 8) >>> 0; this.n = undefined; this.users = 0; }
  // the World's; the one before, once its World is gone, let go of: what its tiles left in the renderer (gfx) with it
  static of(W, gfx) { let s = OF.get(W); if (last && last !== s && (last.W.deref()?.disposed ?? true) && !last.users) last.end(gfx); if (!s) OF.set(W, (s = new SoilK(W))); return (last = s); }
  end(gfx) { const { E, p } = this, rest = E.soilRest(p) >>> 0; if (rest) new Pen({ gfx, def: {} }, E, rest, null).drop(); E.soilEnd(p); E.hfree(this.q); this.p = 0; const W = this.W.deref(); if (W) OF.delete(W); if (last === this) last = null; }
  // as it is now (n: the frame's number; none: a layer is being made). ctx: a layer's, its kit had (groundKit.js: the pictures as the renderer has them)
  tell(ctx, n) {
    if (n !== undefined && n === this.n && this.kit === ctx.kit) return this.p; this.n = n; this.kit = ctx.kit; const W = this.W.deref(), U = W.terrainMat.userData.U, { kit } = ctx;
    const pics = [U.albedoTex, U.normTex, U.shadowTex, U.satFar, U.coverTex, U.satHi, ...paving()].flatMap((h, k) => { const t = h?.value; if (t === undefined) MISSING.add('the ground\'s picture ' + k); /* (never comes: what wears it stays undrawn for good) */ const id = t ? kit.tex(t) || 0 : 0; return [id, t ? samplerOf(t, kit.aniso) : 0]; });
    this.fill(W, pics); return this.p;
  }
  // the rest of it, by the World itself (kern/placeSoil.h). Of one that is over: what was last told
  fill(W, pics) {
    const { E, p, q } = this, b = E.memory.buffer, U = W.terrainMat.userData.U; if (W.disposed) { new Uint32Array(b, p + SOIL_PICS, PICS * 2).set(pics); E.soilOver(p, W.wx?.p || 0); return; }
    new Float64Array(b, q, 5).set([W.group.visible ? 1 : 0, U.satHi ? (U.satHi.value ? 1 : 2) : 0, canvasOf()?.height || 2, pixelRatio(), W.awnD2 || 0]); new Uint32Array(b, q + 40, PICS * 2).set(pics);
    W.building.E.soilTell(p, q, WorldK.of(W).E.place, W.destruct?.p || 0, W.near?.p || 0, air().p, q + 40);
  }
}
const OF = new WeakMap(); let last = null;
// a layer of the World's (stageK.js drawn): what it is of, a(ctx, W, E) after its World's ground; there: false, it isn't on this flight; null, not yet. from(ctx, W): the struct it draws, one the World's own
// module has ({ E, p }, null: none now): the layer is made there, and again when that is another. The kit and the ground are its own while it is there
export const onSoil = ({ a, there = () => true, from = null, feed = () => {}, made = null, over = null, on = (ctx) => ctx.on }) => ({ life: 'world',
  of(ctx) {
    const W = ctx.flight?.world, is = W?.terrainMat ? there(ctx, W) : false; if (!is) return is === null ? null : false; const q = from ? from(ctx, W) : { E: noWorld().E }; if (!q?.E || W.disposed) return null; ctx.world = W; ctx.from = q; ctx.kit = kitFor(ctx); ctx.soil = SoilK.of(W, ctx.gfx);
    return { E: q.E, a: (E) => { const L = a ? a(ctx, W, E) : []; return [ctx.soil.tell(ctx), ...L]; } };
  },
  still: from && ((ctx) => { const q = ctx.world.disposed ? null : from(ctx, ctx.world), o = ctx.from; return !!q && q.p === o.p && q.E?.place === o.E.place; }),
  made(ctx, C) { ctx.kit.acquire(); ctx.soil.users++; made?.(ctx, C, ctx.world); },
  over(ctx, C) { over?.(ctx, C, ctx.world); if (!--ctx.soil.users) ctx.soil.kit = null; /* (the kit has the World, and this may be kept till the next flight) */ ctx.kit.release(); ctx.kit = ctx.soil = ctx.world = ctx.from = null; },
  feed(ctx, v, frame) { ctx.soil.tell(ctx, frame?.n); return feed(ctx, v, ctx.world) === null ? null : on(ctx); } });
// a three geometry's lists where the C++ reads them (kern/stood.h Given; none: nothing of it): reach: how far it goes from its place
const put = (E, A) => putIn(E, A, E.aalloc);
const given = (E, { n, pos, nor, uv, col, ix, box, reach = 0 }) => [n, ix ? ix.length : 0, ix?.BYTES_PER_ELEMENT === 4 ? 1 : 0, ...[pos, nor, uv, col, ix, box].map((A) => (A ? put(E, A) : 0)), reach];
export function forms(E, G) {
  const L = G.flatMap(({ geometry: g, reach = 0 }) => { if (!g) return new Array(10).fill(0); const A = g.attributes, b = boxOf(g); return given(E, { n: A.position.count, pos: floatsOf(A.position, 3), nor: A.normal && floatsOf(A.normal, 3), uv: A.uv && floatsOf(A.uv, 2), col: A.color && floatsOf(A.color, 3), ix: g.index?.array, box: Float32Array.of(...b.center, ...b.half), reach }); });
  return [G.length, put(E, Float64Array.from(L))];
}
// lists the host has as they are: { n: corners, pos, nor, uv, col, ix, box }
export const lists = (E, L) => [L.length, put(E, Float64Array.from(L.flatMap((g) => given(E, g))))];
// a layer that draws what its World keeps (src/lastingK.js), of(W): that, or none
export const kept = (of) => ({ there: (ctx, W) => !!of(W)?.live, from: (ctx, W) => { const K = of(W); return K?.live ? K : null; }, a: (ctx) => [ctx.from.p],
  made(ctx) { const K = ctx.from; K.hold(new Pen({ gfx: ctx.gfx, def: ctx.def }, K.E, K.p, null)); }, over(ctx, C, W) { ctx.from.leave(!!W.disposed); } });
