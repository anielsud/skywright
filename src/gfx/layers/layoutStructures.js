// The baked layout's structures in New mode (#642 P3, road structures): what src/layout/runtime.js adds to the layout's
// group beside the ground the layout layer draws (layout.js: its sink), still as three meshes in New mode, drawn by C++ (kern/things.h, src/thingsK.js). Notes:
// src/gfx/layers/notes/road-structures.md.
//
//   world.layout.structures
//     'layout walls <chunk>', 'layout block <k> walls'   the retaining walls (walls.js; a block's merged when it has more
//                          than one chunk's, the chunks' own then hidden): mats.wall, MeshStandardMaterial with the paving
//                          texture -> struct_low_tex (light per vertex, one read)
//     'layout rails <chunk> near'   the rails and sleepers of a fine chunk (railPair: colour and metalness per vertex)
//                          -> struct_low_vcol
//     'layout rails <block> ballast' the railway's bed (roadMat gravel_d, no markings) -> struct_low_det
//     'layout rails <block> deck'    rail bridges' decks and their piers (MeshStandardMaterial) -> struct_low
//     'layout rails <block> tube'    rail tunnels' tubes (DoubleSide, lit from within) -> struct_low
// Which meshes: told by the layout's Place as they come and go (place.js onAdd, onRemove), filtered by the names
// above: each is handed over once when it is added and goes when it is removed (runtime.js makes a block's again when one of
// its chunks comes or goes). Per frame only the visibility runtime.js gives them (a chunk's walls hidden while its
// block's merged ones are drawn); the core culls each by its box, and in it the squares of PIECE m out of view.
// Not here: the layout's water (water.js), the cliff chunks' ground (layout.js).
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, STRUCT, VCOL, TEX, DET, FIXED } from '../../thingsK.js';
import { floatsOf } from '../../threeFast.js';
import { lookU } from '../../matLook.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.layout.structures': ['struct_low', 'struct_low_tex', 'struct_low_vcol', 'struct_low_det'],
};
export const ID = 'world.layout.structures';
const PIECE = 125;
/* (#642 vertex cost: a fine chunk's rails and sleepers past RAILS_FAR m (horizontally, to the mesh's box)
   are not drawn. From the diagnostics' street pose (B, 35 m over Sixth Avenue) the rail yard west of Penn Station, one
   mesh of 247k triangles and 529k vertices ~700 m off, was a fifth of the frame's vertex work (tools/gfx/vertcount.py)
   and drew no pixel: behind the towers, every triangle of it in the frustum under a pixel's area. A sleeper (0.25 m) is
   half a pixel wide at 400 m on a 934-pixel-high 60-degree view, a rail a seventh. Pictures at A, B and the route's 2 s
   with the rails hidden: no pixel changed past the frames' own noise (strobes, traffic, wind)) */
const RAILS_FAR = 400;
const KIND = [[/^layout (walls \S+|block \S+ walls)$/, 'wall'], [/^layout rails \S+ near$/, 'rails'], [/^layout rails \S+ ballast$/, 'ballast'], [/^layout rails \S+ deck$/, 'deck'], [/^layout rails \S+ tube$/, 'tube']];
const kindOf = (o) => { if (!o.isMesh || !o.geometry?.attributes.position) return null; for (const [re, k] of KIND) if (re.test(o.name || '')) return k; return null; };
const RAIL = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.7 }); /* (rails 0.4, sleepers 0.95: one roughness between) */
const shown = (o, root) => { for (; o && o !== root.parent; o = o.parent) if (!o.visible) return false; return true; };
/* (the rails' colour and metalness as 4 bytes a vertex, not 16: a fine chunk's rails and sleepers are the layer's biggest
   meshes, 485k triangles and 47 MB as floats round Midtown; two colours and two metalness values, exact enough in 8 bits) */
const bytesOf = (A) => { const n = A.position.count, c = A.color ? floatsOf(A.color, 3) : null, mr = A.aMR ? floatsOf(A.aMR, 2) : null, V = new Uint8Array(n * 4), q = (x) => Math.max(0, Math.min(255, Math.round(x * 255))); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) V[i * 4 + k] = c ? q(c[i * 3 + k]) : 255; V[i * 4 + 3] = mr ? q(mr[i * 2]) : 0; } return V; };

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const LY = ctx.flight?.world?.layout; if (!LY?.group || !LY.mats) throw new Error('no layout'); ctx.kit = kitFor(ctx).acquire(); const M = await matsOf(ctx, OUTPUTS[ID]), m = LY.mats, det = lookU(m.ballast).tDet?.value;
    ctx.T = new ThingsK(ctx, noWorld().E, FIXED, M); const here = (t) => () => !t || !!ctx.kit.tex(t); /* (its picture is there) */
    const S = (ctx.S = { LY, items: new Map(), pend: new Set(LY.group.children.filter(kindOf)), gone: new Set(), as: { wall: [TEX, m.wall, here(m.wall.map)], rails: [VCOL, RAIL], ballast: [DET, m.ballast, here(det)], deck: [STRUCT, m.deck], tube: [STRUCT, m.tube] } });
    S.add = (o) => { if (kindOf(o)) S.pend.add(o); }; S.rem = (o) => { S.pend.delete(o); S.gone.add(o); }; LY.group.onAdd = S.add; LY.group.onRemove = S.rem;
  },
  update(ctx, { camera }) {
    const { S, T } = ctx, root = S.LY.group;
    if (S.gone.size || S.pend.size) T.make(() => {
      for (const o of S.gone) { const i = S.items.get(o); if (i !== undefined) { T.drop(i); S.items.delete(o); } } S.gone.clear();
      for (const o of S.pend) { if (o.parent !== root || S.items.has(o)) continue; const kind = kindOf(o), [skin, m, there] = S.as[kind], A = o.geometry.attributes, wall = kind === 'wall', rails = kind === 'rails';
        S.items.set(o, T.built(o.geometry, skin, m, { pad: 0.5, round: 0.5, far: rails ? RAILS_FAR : 0, square: PIECE, order: kind === 'tube' ? ORDER.ground + 1 : -1, how: wall ? 1 : rails ? 3 : 0, more: wall ? (A.uv ? floatsOf(A.uv, 2) : new Float32Array(A.position.count * 2)) : rails ? bytesOf(A) : null, see: () => shown(o, root) && (!there || there()) })); } /* (a tube under the ground: after it, rejected by depth where covered) */
      S.pend.clear();
    });
    T.frame(ctx.on, camera);
  },
  dispose(ctx) { const g = ctx.S?.LY.group; if (g && g.onAdd === ctx.S.add) g.onAdd = g.onRemove = null; ctx.T?.end(); ctx.kit?.release(); },
});
