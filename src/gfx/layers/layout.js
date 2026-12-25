// The baked layout's layer (#642 P3): world.layout.group, the streets and ground of the baked layout (src/layout/runtime.js),
// drawn by C++ (kern/land.h: what is worn, shown, held and let go; kern/streets.h: the meshes) with the lean outputs (the
// game's programs they replace in brackets):
//   the ground, cliff chunks (layoutGround)           terrain_low_rot_lean* (per mesh and place)
//     in a city at Ultra (#642 ultra ground)          terrain_low_rot_pave* (lotPaving.js; quality.js GROUND_LOOK.pave)
//   alleys, gravel, pavers (layoutRoad|false|groundFade) road_low_vl, road_low_vl_fade on a fading chunk's steps
//   ballast (layoutRoad|false)                        road_low_vl
//   the carriageway and its markings                  road_low_marks_vlp_vl, road_low_marks_vl (layoutRoad|true|groundFade:
//                                                     two drawables a mesh, streets.h)
//   pavements and kerbs (sidewalk3-lean|groundFade)   street_low_walk_lean (day), _lean_lamp (night), _lean_fade (fading)
//   gravel tracks (path3-<region>-lean|groundFade)    path_low_fade
//   the skirts (terrain3-detail-real-lean)            terrain_low_lean* (both sides)
// Build side: the workers mesh each chunk and work out what it is drawn with (layout/layoutWork.js, draw.js), the
// carriageway's markings as a record id per vertex and a record table (layout/roadRecords.js), long triangles cut and all in
// the order of the ground's squares (layout/gpuParts.js): one block of bytes a level, which lies in the game's module. Which chunks are drawn at which level, what is laid together, the
// skirts, a first drawing held till all of it is in: kern/chunks.h (layout/chunksK.js), which this layer's Land is handed to. Here: what the streets wear, a frame, its end.
// Not here (still three objects, drawn by their own layers): the layout's water (water.js), retaining walls, railways and
// tunnel portals (layoutStructures.js).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { LandK, KIND, LADDER, FINE_SET, BLOCK_SET } from '../../landK.js';
import { lotPaving } from './lotPaving.js';
import { GROUND_LOOK, groundCfg } from '../quality.js';
import { lookU } from '../../matLook.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.layout.group': [{ output: 'terrain_low_rot_lean', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_m', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_s', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_f', needs: ['rock'] }, { output: 'terrain_low_rot_pave', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_m', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_s', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_lean', needs: ['!rock'] }, { output: 'terrain_low_lean_m', needs: ['!rock'] }, { output: 'terrain_low_lean_s', needs: ['!rock'] }, { output: 'terrain_low_lean_f', needs: ['rock'] }, 'path_low_fade', 'road_low_marks_vl', 'road_low_marks_vlp_vl', 'road_low_vl', 'road_low_vl_fade', { output: 'street_low_walk_lean', needs: ['unlit'] }, 'street_low_walk_lean_fade', { output: 'street_low_walk_lean_lamp', needs: ['lamps'] }],
};


const ID = 'world.layout.group', LAY = BITS.world | BITS.ground; /* (the ground's stats class, as terrain and tiles: there is no BITS.layout) */
const NAMES = [...LADDER.turned, ...LADDER.plain, 'road_low_vl', 'road_low_vl_fade', 'road_low_marks_vl', 'road_low_marks_vlp_vl', 'street_low_walk_lean', 'street_low_walk_lean_lamp', 'street_low_walk_lean_fade', 'path_low_fade'];
// a material's live values: its userData.U and its look's (roadMat's tDet and uYellow, groundFade's imagery and uGF)
const uniOf = (m) => ({ ...(m.userData?.U || {}), ...lookU(m) });

// the skins of runtime.js's materials, in the order kern/streets.h has them
function skinsOf(K, L) {
  const M = L.mats, off = (m) => ({ slope: m.polygonOffset ? m.polygonOffsetFactor : 0, step: m.polygonOffset ? m.polygonOffsetUnits : 0 }), glow = (m) => ({ n: 3, key: K.id(m) + 'glow', o: [0, 0, 0], get() { const e = m.emissive, k = m.emissiveIntensity ?? 1; this.o[0] = e ? e.r * k : 0; this.o[1] = e ? e.g * k : 0; this.o[2] = e ? e.b * k : 0; return this.o; } });
  const ground = (m, U, kind, o) => K.terrain(kind, U, m, o), road = (m, kind) => K.road(kind, uniOf(m), m, { em: glow(m), ...off(m) }), C = L.matCliff;
  const g = ground(M.ground, M.ground.userData.U, KIND.turned, { paved: true, ...off(M.ground) });
  return [g, road(M.alley, KIND.paving), road(M.gravel, KIND.paving), road(M.pavers, KIND.paving), road(M.ballast, KIND.ballast), C ? ground(C, { ...C.userData.U, ...uniOf(C) }, KIND.turned, off(C)) : g, road(M.tarmac, KIND.marks),
    K.street(KIND.walk, uniOf(M.walk), { em: glow(M.walk), surf: 'sD', rough: [K.own(M.walk, 'roughness', 1), K.own(M.walk, 'metalness', 1)], white: false, ...off(M.walk) }), K.path(KIND.track, uniOf(M.track), { em: glow(M.track), cut: false, white: false, ...off(M.track) }), ground(M.skirt, M.skirt.userData.U, KIND.plain, { both: true })];
}

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.ground, bits: LAY,
  async create(ctx) {
    const W = ctx.flight?.world, L = W?.layout; if (!L?.mats) return; ctx.kit = kitFor(ctx).acquire();
    /* (#642 ultra ground: the lots' paving where the tier has it, in a city without rock bands: OUTPUTS' needs) */
    const paved = groundCfg(W.qName)?.pave && W.loc?.city && !(W.detailU?.rockK?.value?.w > 0), names = [...NAMES, ...(paved ? LADDER.paved : [])], ids = await Promise.all(names.map((n) => ctx.material(n)));
    if (paved) ctx.pave = await lotPaving(ctx).catch((e) => { console.warn('layout: no lot paving, the plain ground drawn', e); return null; });
    const K = new LandK(ctx.kit, L.sk), skins = skinsOf(K, L); K.open(ctx, Object.fromEntries(names.map((n, i) => [n, ids[i]]))); K.E.areset(); K.E.laStreet(K.p, K.tmp(Int32Array.from(skins))); if (ctx.pave) K.E.laPave(K.p, ctx.pave);
    ctx.L = L; ctx.K = K; L.ck.meet(K, () => !!ctx.flight && !ctx.flight.warm);
    /* (what's drawn, for tools) */ ctx.report = () => ({ fine: K.count(FINE_SET), blocks: K.count(BLOCK_SET), draws: ctx.pen.drawables, meshes: ctx.pen.meshes });
  },
  update(ctx) { ctx.L?.ck.frame(ctx.on, ctx.pave ? GROUND_LOOK.pave : 0); },
  dispose(ctx) { ctx.L?.ck.leave(ctx.K); ctx.K?.free(); ctx.kit?.release(); }, /* (what it held drawn from now on, for the next flight's layer in the same World) */
});
