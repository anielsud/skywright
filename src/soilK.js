// What a World's ground is drawn by, as the C++ has it (kern/scene.h Soil): its photographs, its rock, where the maps lie, the tunnels near, the light on it, told once a frame by
// whichever of the ground's layers comes first (src/gfx/layers/terrain.js, tiles.js, roads.js, layout.js, squares.js). What each layer makes of it is there.
import { TUBES } from './shaders.js';
import { WorldK, noWorld } from './worldK.js';
import { air } from './airK.js';
import { ROAD_U, REGION, tex } from './roadSurface.js';
import { kitFor, samplerOf, MISSING } from './gfx/layers/groundKit.js';
import { Pen } from './gfx/pen.js';

const NUMS = 388, PICS = 9, REGIONS = ['ch', 'us', 'fr'], GROUND = ['satSun', 'satCliff', 'satWB', 'satHiR', 'rockK', 'rockSun', 'rockRim', 'rockCliff', 'rockOpt', 'rockShd', 'rockLit', 'rockVeg', 'rockFace'];
const four = (F, o, v) => { if (!v) { F.fill(0, o, o + 4); return; } if (v.isColor) { F[o] = v.r; F[o + 1] = v.g; F[o + 2] = v.b; F[o + 3] = 0; return; } F[o] = v.x; F[o + 1] = v.y; F[o + 2] = v.z ?? 0; F[o + 3] = v.w ?? 0; };
let paves = null; export const paving = () => (paves ||= ['asphalt_d', 'gravel_d', 'sidewalk_d'].map((n) => ({ value: tex(n, true) }))); // (the tarmac's, the gravel's, the slabs')

export class SoilK {
  constructor(W) { this.W = new WeakRef(W); this.E = noWorld().E; this.p = this.E.soilNew() >>> 0; this.n = undefined; this.users = 0; }
  // the World's; the one before, once its World is gone, let go of: what its tiles left in the renderer (gfx) with it
  static of(W, gfx) { let s = OF.get(W); if (last && last !== s && (last.W.deref()?.disposed ?? true) && !last.users) last.end(gfx); if (!s) OF.set(W, (s = new SoilK(W))); return (last = s); }
  end(gfx) { const { E, p } = this, rest = E.soilRest(p) >>> 0; if (rest) new Pen({ gfx, def: {} }, E, rest, null).drop(); E.soilEnd(p); this.p = 0; const W = this.W.deref(); if (W) OF.delete(W); if (last === this) last = null; }
  // as it is now (n: the frame's number; none: a layer is being made). ctx: a layer's, its kit had (groundKit.js: the pictures as the renderer has them)
  tell(ctx, n) {
    if (n !== undefined && n === this.n && this.kit === ctx.kit) return this.p; this.n = n; this.kit = ctx.kit; const W = this.W.deref(), { E, p } = this, U = W.terrainMat.userData.U, L = W.layout, kit = ctx.kit, loc = W.loc, T = TUBES, at = WorldK.of(W).E.place;
    const pics = [U.albedoTex, U.normTex, U.shadowTex, U.satFar, U.coverTex, U.satHi, ...paving()].flatMap((h, k) => { const t = h?.value; if (t === undefined) MISSING.add('the ground\'s picture ' + k); /* (never comes: what wears it stays undrawn for good) */ const id = t ? kit.tex(t) || 0 : 0; return [id, t ? samplerOf(t, kit.aniso) : 0]; });
    const F = new Float64Array(E.memory.buffer, p, NUMS); for (let k = 0; k < 24; k++) { four(F, k * 4, T.tubeA.value[k]); four(F, 96 + k * 4, T.tubeB.value[k]); four(F, 192 + k * 4, U.rockBand?.value?.[k]); } let o = 288;
    for (const k of GROUND) { four(F, o, U[k]?.value); o += 4; } const { tOrig: a, sOrig: s } = U, off = (m) => m.userData.U.shadowOn.value; F.set([U.satGain?.value ?? 1, U.satDeshade?.value ?? 0, U.satDetail?.value ?? 0, 0], o); o += 4;
    four(F, o, U.satFarR?.value); four(F, o + 4, U.coverR.value); F[o + 7] = 0; F.set([a.value.x, a.value.y, U.tSpan.value, U.shadowOn.value, s.value.x, s.value.y, U.sSpan.value, T.tubeN.value], o + 8); four(F, o + 16, T.tubeBox.value); four(F, o + 20, T.tubeY.value); four(F, o + 24, U.skipRect.value); four(F, o + 28, W.patchMat.userData.U.skipRect.value); o += 32;
    F.set([ROAD_U.rLamp.value, off(W.detailMat), W.group.visible ? 1 : 0, U.satHi ? (U.satHi.value ? 1 : 2) : 0, Math.max(0, REGIONS.indexOf(REGION[loc.id])), loc.city ? 1 : 0, loc.desert ? 1 : 0, L?.mats ? 1 : 0, L ? L.sk.p : 0, air().p, at, W.disposed ? 0 : 1], o); new Uint32Array(E.memory.buffer, p + NUMS * 8, PICS * 2).set(pics); return p;
  }
}
const OF = new WeakMap(); let last = null;
// a layer of the ground (stageK.js drawn): what it is of, a(ctx, W, E) after its World's ground; null: it isn't on this flight. The kit and the ground are its own while it is there
export const onSoil = ({ a, there = () => true, feed = () => {}, made = null, over = null, on = (ctx) => ctx.on }) => ({ life: 'world',
  of(ctx) { const W = ctx.flight?.world; if (!W?.terrainMat || !there(ctx, W)) return false; ctx.world = W; ctx.kit = kitFor(ctx); ctx.soil = SoilK.of(W, ctx.gfx); const E = noWorld().E; return { E, a: (E_) => { const L = a ? a(ctx, W, E_) : []; return [ctx.soil.tell(ctx), ...L]; } }; },
  made(ctx, C) { ctx.kit.acquire(); ctx.soil.users++; made?.(ctx, C, ctx.world); },
  over(ctx, C) { over?.(ctx, C, ctx.world); ctx.soil.users--; ctx.kit.release(); ctx.kit = ctx.soil = ctx.world = null; },
  feed(ctx, v, frame) { ctx.soil.tell(ctx, frame?.n); return feed(ctx, v, ctx.world) === null ? null : on(ctx); } });
