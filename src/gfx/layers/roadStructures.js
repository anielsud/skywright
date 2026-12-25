// The road network's structures in New mode (#642 P3, road structures): what world.roadGroup's tiles (src/roadsK.js,
// kern/roadTiles.h) have beside the road ribbons, drawn by C++ (kern/things.h, src/thingsK.js). Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.roadGroup.structures  per road tile (2.5 km squares in New York, built nearest first as the
//                               camera comes near, a few ms a frame):
//     bridges   the decks, parapets, girders and railings (by tier), pier caps, piers and abutments: `concrete`, one mesh
//               a tile -> struct_low (lit, toned and fogged per vertex: no texture read)
//     tunnels   the tubes' walls, vault, walkways, mouth plates and the portals' headwalls (`tubeMat`) -> struct_low;
//               the light strip along each crown (`tubeLight`, unlit, not tone mapped) -> struct_low_unlit
//     lamps     the posts (`poleMat`) -> struct_low_inst, one shared mesh and a 1-texel record a
//               post (x, y, z, yaw) from the tile's own list; the heads' glow at night (`lampMat`, additive
//               points with the glow map) -> lamp_pts_low, as the traffic's and the airfield's lights
// Here: what a tile has that wasn't handed over yet (a tile built, its lamps placed again over a layout chunk: the old ones go), whether the group
// shows (hidden high up) and the lamps' opacity (World.update: dusk). The draw distances
// (roadsK.js: a tile's meshes within D, its posts within POLE_D, both from the tile) are the core's, from each drawable's own box, every frame.
// Not here: the road ribbons in the same tiles; the rail line (no place has one today).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, STRUCT, UNLIT, FIXED } from '../../thingsK.js';
import { STRUCT_PIECE, STRUCTURES } from '../../roadsK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.roadGroup.structures': ['struct_low', 'struct_low_inst', 'struct_low_unlit', 'lamp_pts_low'],
};
export const ID = 'world.roadGroup.structures';
/* (a drawable's draw distance from its own box, horizontally: a tile is seen while the camera is within D of the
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
    const M = await matsOf(ctx, OUTPUTS[ID]), T = (ctx.T = new ThingsK(ctx, noWorld().E, FIXED, M));
    /* (the tubes and their strips after the ground: they lie under it, so the ground drawn first rejects them by depth; the bridges before it: they cover ground and water) */
    ctx.R = { G, S, as: [[STRUCT, S.concrete], [STRUCT, S.tubeMat], [UNLIT, { color: S.tubeLight.color, opacity: 0 }]], how: { far: reach(S, S.D), beyond: FAR_AT, under: ORDER.ground + 1, square: STRUCT_PIECE }, lamps: new Map(), pole: 0 }; T.make(() => { ctx.R.pole = T.shape(S.poleGeo, 1); });
  },
  update(ctx, { camera }) {
    const { T, R } = ctx, { S } = R, U = R.G.userData, m = S.lampMat, L = U.fresh(STRUCTURES);
    if (L.length) T.make(() => {
      for (const q of L) {
        if (q.at) { T.road(U.E, q, R.as, R.how); continue; } for (const i of R.lamps.get(q.tile) || []) T.drop(i); R.lamps.delete(q.tile);
        if (q.n) R.lamps.set(q.tile, T.roadLamps(U.E, q, S.poleMat, R.pole, m, () => m.visible !== false && m.opacity > 0, { block: BLOCK, near: S.POLE_D, far: reach(S, S.POLE_D), glow: reach(S, S.D) }));
      }
      return () => U.took(STRUCTURES);
    });
    T.frame(ctx.on && shown(R.G), camera);
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

