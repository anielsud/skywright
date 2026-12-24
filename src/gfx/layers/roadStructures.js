// The road network's structures in New mode (#642 P3, road structures): what src/roads.js buildRoadMeshes puts in
// world.roadGroup beside the road ribbons, drawn by C++ (kern/things.h, src/thingsK.js). Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.roadGroup.structures  per road tile (roads.js tiles: 2.5 km squares in New York, built nearest first as the
//                               camera comes near, a few ms a frame):
//     bridges   the decks, parapets, girders and railings (by tier), pier caps, piers and abutments: `concrete`, one mesh
//               a tile -> struct_low (lit, toned and fogged per vertex: no texture read)
//     tunnels   the tubes' walls, vault, walkways, mouth plates and the portals' headwalls (`tubeMat`) -> struct_low;
//               the light strip along each crown (`tubeLight`, unlit, not tone mapped) -> struct_low_unlit
//     lamps     the posts (`poleMat`) -> struct_low_inst, one shared mesh and a 1-texel record a
//               post (x, y, z, yaw) from the tile's own list (t.lampPoles); the heads' glow at night (`lampMat`, additive
//               points with the glow map) -> lamp_pts_low, as the traffic's and the airfield's lights
// Here: what a tile has now against what was handed over (a tile built, its lamps placed again over a layout chunk: relamp, the old ones go), whether the group
// shows (hidden high up) and the lamps' opacity (World.update: dusk). The draw distances
// (roads.js update: a tile's meshes within D, its posts within POLE_D, both from the tile) are the core's, from each drawable's own box, every frame.
// Not here: the road ribbons in the same tiles; the rail line (no place has one today).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, STRUCT, UNLIT, FIXED } from '../../thingsK.js';
import { STRUCT_PIECE } from '../../roadJobs.js';
import { floatsOf } from '../../threeFast.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.roadGroup.structures': ['struct_low', 'struct_low_inst', 'struct_low_unlit', 'lamp_pts_low'],
};
export const ID = 'world.roadGroup.structures';
/* (a drawable's draw distance from its own box, horizontally: roads.js shows a tile while the camera is within D of the
   tile's circle (its centre less 0.71 x TILE); its box's nearest point is at most about 0.21 x TILE nearer than that) */
const reach = (S, d) => d + 0.21 * S.TILE;
/* (a tile's posts in blocks of BLOCK m squares, each with its box: the core draws only the blocks in view and within POLE_D of the camera horizontally, still one
   draw a tile. Whole, 42-74% of the posts' triangles were outside the frustum (vertcount.py); a post past POLE_D is under 0.15 px wide) */
const BLOCK = 125;
/* (Low, Medium) a bridge's square of STRUCT_PIECE m is drawn in its far form (corners within 3 m as one, kern/weld.h coarse) from here on:
   past it the full one was New York's bridges at 0.04 of a pixel a triangle */
const FAR_AT = 2500;

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const G = ctx.flight?.world?.roadGroup, S = G?.userData.structs; if (!S) throw new Error('no road group structures'); ctx.kit = kitFor(ctx).acquire();
    const M = await matsOf(ctx, OUTPUTS[ID]), T = (ctx.T = new ThingsK(ctx, noWorld().E, FIXED, M)), under = { order: ORDER.ground + 1 };
    /* (the tubes and their strips after the ground: they lie under it, so the ground drawn first rejects them by depth; the bridges before it: they cover ground and water) */
    ctx.R = { G, S, tiles: new Map(), as: new Map([[S.concrete, [STRUCT, S.concrete, {}]], [S.tubeMat, [STRUCT, S.tubeMat, under]], [S.tubeLight, [UNLIT, { color: S.tubeLight.color, opacity: 0 }, under]]]), pole: 0 }; T.make(() => { ctx.R.pole = T.shape(S.poleGeo, 1); });
  },
  update(ctx, { camera }) {
    const { T, R } = ctx, m = R.S.lampMat;
    /* (each built tile: its structure meshes and lamps in once, again when roads.js swapped them: relamp, restGen) */
    for (const t of R.G.userData.tiles) { if (!t.built) continue; let r = R.tiles.get(t); if (r && r.n === t.meshes.length && r.lampObjs === t.lampObjs) continue; if (!r) R.tiles.set(t, (r = { n: -1, lampObjs: undefined, items: new Map(), lamps: [] })); sync(ctx, t, r); }
    T.frame(ctx.on && shown(R.G), camera);
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

// a tile's structure meshes and lamps against what was handed over: new ones in, gone ones out
function sync(ctx, t, r) {
  const { T, R } = ctx, S = R.S, L = t.meshes.filter((m) => m.isMesh && !m.isInstancedMesh && R.as.has(m.material)), live = new Set(L), m = S.lampMat;
  T.make(() => {
    for (const [o, i] of r.items) if (!live.has(o)) { T.drop(i); r.items.delete(o); }
    const fresh = L.filter((o) => !r.items.has(o)); for (const o of fresh) { const [kind, mat, how] = R.as.get(o.material), g = o.geometry, u = g.userData; r.items.set(o, T.built(g, kind, mat, { ...how, pad: 1, round: 0, far: reach(S, S.D), square: STRUCT_PIECE, parts: u.parts, coarse: u.far, beyond: FAR_AT })); }
    if (r.lampObjs !== t.lampObjs) {
      for (const i of r.lamps) T.drop(i); r.lamps = []; const P = t.lampPoles, pts = t.lampObjs?.find((o) => o.isPoints), at = pts?.geometry.attributes.position;
      if (t.lampObjs && P?.length) { r.lamps.push(T.posts(S.poleMat, R.pole, P, BLOCK, S.POLE_D, reach(S, S.POLE_D))); if (at?.count) { const pos = floatsOf(at, 3); r.lamps.push(T.points({ material: m }, () => m.visible !== false && m.opacity > 0, { pos, white: true, round: [...around(pos, 3), reach(S, S.D)] })); } }
      r.lampObjs = t.lampObjs;
    }
    return () => { for (const o of fresh) ctx.letGo(o.geometry); }; /* (#642 keep meshes: kept for the World, its arrays let go: gpuFree.js coreSent) */
  });
  r.n = t.meshes.length;
}
const around = (P, by) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i++) { const k = i % 3, x = P[i]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; } return b.map((v, k) => v + (k < 3 ? -by : by)); };
