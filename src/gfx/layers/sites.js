// The places built into the World: the stunt parks, the canyon jump, the water parks, the launch complex, the marina, New York's rooftop helipads, the Statue of Liberty, the cable cars' cables and the ring
// race: set up and drawn by C++ from what the World's module keeps of them (kern/sited.h, setup.h). Handed over here: once, where that lies (the statue's and the cables': the World's own); a frame, the clock and the wind.
//
//   stuntPark, evelJump, waterPark   a park: its earth, paint, boards, lamps and (a stunt park's) the night's pools of light; not drawn from beyond `hide` (kern/sitesBuild.h Park)
//   evelJump-chute                   the canyon jump's parachute, where the jump has it (kern/parks.h Leap)
//   world.pad.group                  the launch complex, and its slab as it is for the stand on it now
//   world.pad.stand                  that stand, in vehicles' paint: a flight's (launchpad.js setStand). The page's, till vehicles' paints are read in C++ (src/thingsK.js)
//   world.marina.group, .boats       the marina; the boats moored at it (kern/standing.h), by how near they are
//   world.helipads.group             every pad joined, and their windsocks
//   world.towns.landmarks            the statue's three forms, each drawn from its distance to the next one's, her flame; the cables; the people, nets, screen and lamps beside the race circuit (kern/trackside.h)
//   F.chute                          your parachute, once you have jumped (kern/afoot.h Chute)
//   F.mission.group                  the ring race's twelve rings, as the race has them (kern/missions.h Race)
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil, ofPlace } from '../../soilK.js';
import { kitFor } from './groundKit.js';
import { noWorld, WorldK } from '../../worldK.js';
import { putIn } from '../../kernMod.js';
import { standing } from './airportArea.js';
import { ThingsK, matsOf, FIXED, STRUCT, VCOL, BLEND } from '../../thingsK.js';
import { floatsOf } from '../../threeFast.js';
import { lookKey } from '../../matLook.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'stuntPark': ['crowd_low', 'inst_std_low', 'struct_low', 'struct_low_vcol_em', { output: 'glow_quad_low', needs: ['lights'] }],
  'waterPark': ['crowd_low', 'inst_std_low', 'struct_low', 'struct_low_vcol_em'],
  'evelJump': ['crowd_low', 'inst_std_low', 'struct_low', 'struct_low_vcol_em', { output: 'glow_quad_low', needs: ['lights'] }],
  'evelJump-chute': ['struct_low_vcol_em'],
  'world.pad.group': ['building_low_ddn', 'lamp_pts_low'],
  'world.pad.stand': ['struct_low', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.marina.group': ['building_low_ddn', 'lamp_pts_low'],
  'world.marina.boats': ['struct_low', 'struct_low_vcol', 'inst_std_low_blend', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.track.bikes': ['struct_low', 'struct_low_vcol', 'inst_std_low_blend', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.helipads.group': [{ output: 'inst_std_low', maps: ['nyc'] }, { output: 'inst_std_low_mask', maps: ['nyc'] }, { output: 'struct_low_vcol', maps: ['nyc'] }, { output: 'struct_low_vcol_em', maps: ['nyc'] }, { output: 'lamp_pts_low', maps: ['nyc'] }, { output: 'glow_quad_low', maps: ['nyc'] }],
  'F.chute': ['struct_low_vcol'],
  'F.mission.group': [{ output: 'struct_low', needs: ['rings'] }],
  'world.towns.landmarks': [{ output: 'struct_low', maps: ['nyc'] }, { output: 'struct_low_vcol_em', maps: ['nyc'] }, { output: 'struct_low_line', maps: ['nyc', 'lauterbrunnen'] }, /* (the Roosevelt Island tram's cables, the cable cars') */
    { output: 'crowd_low', maps: ['nyc'] }, { output: 'inst_std_low', maps: ['nyc'] }, { output: 'inst_std_low_blend', maps: ['nyc'] }, { output: 'lamp_pts_low', maps: ['nyc'] } /* (beside the race circuit: kern/trackside.h) */],
};
// a site: what it is of, in its World's module (from; none: in the session's; made: the World says it, kern/cityShown.h); its clock and the wind that turns the socks, no gusts (kern/show.h D_SITED)
const site = (id, { of, a, made = false, from = null, now = 0, on = () => true, more = null, ...def }) => drawn(id, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx, W) => !!of(W, ctx.flight), from: from && ((ctx, W) => { const s = of(W, ctx.flight); return s ? from(s, W) : null; }), a: made ? ofPlace : (ctx, W, E) => a(of(W, ctx.flight), E, W),
  feed(ctx, v, W) { const w = W.windBase; v[0] = W.t; v[1] = w.x; v[2] = w.y; v[3] = w.z; v[4] = now ? now(of(W, ctx.flight)) : 0; }, on: (ctx) => ctx.on && shown(ctx.world.group) && on(ctx.world) }), more: more && ((ctx) => more(ctx.flight.world)), ...def });

// ---- the parks: { site, board }
const board = (P) => `pictures/stunt-${P.board}.webp`, park = (s) => [s.p];
site('stuntPark', { of: (W) => W.stunts?.park, a: park, more: (W) => board(W.stunts) });
site('evelJump', { of: (W) => W.stunts?.evel, a: park, more: (W) => board(W.stunts) });
site('waterPark', { of: (W) => W.waterParks?.park, a: park, more: (W) => board(W.waterParks) });
site('evelJump-chute', { of: (W) => W.stunts?.evel, from: (s, W) => { const { E, P } = W.stunts.K.K(); return { E, p: P }; }, a: (s, E, W) => [W.stunts.K.K().P, s.p] });

// ---- the launch complex, the marina, the helipads (World.highHide: not seen from high up)
site('world.pad.group', { of: (W) => W.pad, from: (P) => ({ E: P.E, p: P.site }), a: (P) => [P.site], now: (P) => P.slab, on: (W) => shown(W.pad.group) });
site('world.marina.group', { of: (W) => W.marina, from: (M, W) => ({ E: W.building.E, p: M.p }), a: (M) => [M.p], on: (W) => shown(W.marina.group) });
site('world.helipads.group', { of: (W) => W.helipads, on: (W) => !W.high, a: (H) => [H.p] });

// ---- the statue and her flame, the cables
export const LANDMARKS = 'world.towns.landmarks';
site(LANDMARKS, { of: (W) => (W.loc.city?.statue || W.towns?.cableLines ? W.towns : null), on: (W) => W.towns.group.visible !== false, made: true });

// ---- the rings
registerFacts((G, add) => add('rings', !!G.flight?.mission?.rings));
site('F.chute', { life: 'flight', of: (W, F) => (F?.round?.foot ? F.round : null), a: (R) => [noWorld().E.afChute(R.foot)] });
site('F.mission.group', { life: 'flight', of: (W, F) => (F?.mission?.rings && F.mission.S.p ? F.mission : null), from: (m, W) => m.S.in(W), a: (m, E, W) => [m.S.in(W).p] });

// ---- what wears vehicles' paint: the launch stand, the moored boats. at(W): where it is, if there is one; of(that): its three.js group, or none now: made again when it is another
// (a paint: with vehicles' own look; the plainest of them, a colour or one a corner: a structure's)
const painted = (m) => m.isMeshPhysicalMaterial || /^(cab2-|relief-)/.test(lookKey(m));
function hand(T, o) {
  const m = o.material, g = o.geometry, C = g.attributes.color, at = o.matrixWorld.elements, see = () => shown(o); if (painted(m)) return T.alone(o, { see }); if (m.transparent) return T.mesh(o, BLEND, see);
  if (!m.vertexColors) return T.built(g, STRUCT, m, { at, pad: 0, see }); const c = floatsOf(C, 3), n = C.count, V = new Float32Array(n * 4); for (let i = 0; i < n; i++) { V.set(c.subarray(i * 3, i * 3 + 3), i * 4); V[i * 4 + 3] = m.metalness; } return T.built(g, VCOL, m, { at, more: V, how: 2, pad: 0, see });
}
const worn = (id, life, at, of) => registerLayer({
  id, views: ['flight'], life, order: ORDER.world, bits: BITS.world,
  async create(ctx) { const W = ctx.flight?.world; ctx.T = ctx.root = ctx.mats = null; if (!W || !at(W)) return; ctx.W = W; ctx.kit = kitFor(ctx).acquire(); ctx.mats = await matsOf(ctx, OUTPUTS[id]); },
  update(ctx, { camera }) {
    if (!ctx.mats) return; const root = at(ctx.W) && of(at(ctx.W)); if (!root) return ctx.T?.frame(false, camera);
    if (root !== ctx.root) {
      ctx.T?.end(); const T = (ctx.T = new ThingsK(ctx, noWorld().E, FIXED, ctx.mats)); ctx.root = root; root.updateMatrixWorld(true); const L = []; root.traverse((o) => { if (o.isMesh) L.push(o); }); T.paint(L.map((o) => o.material).filter(painted));
      T.make(() => { ctx.items = L.map((o) => [hand(T, o), o, o.matrixWorld.elements.slice()]); return () => { for (const o of L) ctx.letGo(o.geometry); }; });
    }
    const went = []; for (const [i, o, m] of ctx.items) { const e = o.matrixWorld.elements; for (let k = 0; k < 16; k++) if (e[k] !== m[k]) { for (let j = 0; j < 16; j++) m[j] = e[j]; went.push([i, m]); break; } } if (went.length) ctx.T.move(went); ctx.T.frame(ctx.on, camera); /* (the stand's arm swings) */
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});
worn('world.pad.stand', 'flight', (W) => W.pad, (P) => P.stand);
standing('world.marina.boats', (W) => !!W.marina, (W) => ({ E: W.building.E, p: W.building.E.btQuay() >>> 0 }), (W) => W.marina.group);
const bikesOf = (W) => { const { E } = WorldK.of(W); return { E, p: E.stBikes() >>> 0 }; }; standing('world.track.bikes', (W) => W.loc.city && !!bikesOf(W).p, bikesOf, () => ({ visible: true })); // (the motorbikes before the race circuit's pits)
