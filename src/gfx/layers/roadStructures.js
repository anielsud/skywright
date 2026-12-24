// The road network's structures in New mode (#642 P3, road structures): what src/roads.js buildRoadMeshes puts in
// world.roadGroup beside the road ribbons. Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.roadGroup.structures  per road tile (roads.js tiles: 2.5 km squares in New York, built nearest first as the
//                               camera comes near, a few ms a frame, Classic's own streaming):
//     bridges   the decks, parapets, girders and railings (by tier), pier caps, piers and abutments: `concrete`, one mesh
//               a tile -> struct_low (lit, toned and fogged per vertex: no texture read)
//     tunnels   the tubes' walls, vault, walkways, mouth plates and the portals' headwalls (`tubeMat`) -> struct_low;
//               the light strip along each crown (`tubeLight`, unlit, not tone mapped) -> struct_low_unlit
//     lamps     the posts (`poleMat`, an InstancedMesh a tile) -> struct_low_inst, one shared mesh and a 1-texel record a
//               post (x, y, z, yaw) from the tile's own list (t.lampPoles); the heads' glow at night (`lampMat`, additive
//               points with the glow map) -> lamp_pts_low, as the traffic's and the airfield's lights
// Per frame the layer does only what the game's state changed: a tile built, its lamps placed again over a layout chunk
// (relamp: the old ones go), the group hidden (high up), the lamps' opacity (World.update: dusk). The draw distances
// (roads.js update: a tile's meshes within D, its posts within POLE_D, both from the tile) are the core's: DRAW_BOX with
// SG_BOX_FAR, from each drawable's own box, every frame; nothing here looks at the camera.
// Not here: the road ribbons in the same tiles (tarmac, shoulders, pavements, kerbs, decks' and tubes' carriageway past
// the baked layout, paths, plazas, skirts): still Classic's only (the restricted comparison keeps them out of Classic too,
// tools/test/parity_layers/road_structures.py); the rail line (no place has one today).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { lampParams } from './threeKit.js';
import { pieces, CULL2 } from './pieces.js';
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
/* (#642 cull2) a tile's posts in blocks of LAMPS.block m squares (records sorted by block, row by row), each with its box:
   the core draws only the blocks in view and within LAMPS.far of the camera horizontally (INSTANCES_BLOCKS), still one
   draw a tile. Before, every post of a 2.5 km tile ran its 88 vertices while any of the tile was within reach: 42-74% of
   the posts' triangles were outside the frustum (vertcount.py). far: roads.js's own POLE_D, from the post's block rather
   than the tile's circle (a post past it is under 0.15 px wide). on: false (at run time: #642 cull2's tablet row 'A/B lamps whole', since replaced)
   the same records drawn whole, the tile's own distance */
export const LAMPS = { on: CULL2.on, block: 125, far: null };

const boxOfArr = (P, n = P.length / 3) => { let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1]; };
const aabbOf = (b, pad = 1) => ({ center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + pad, (b[4] - b[1]) / 2 + pad, (b[5] - b[2]) / 2 + pad] });
const f32 = (a) => floatsOf(a);
const idxOf = (g) => { const n = g.attributes.position.count; if (g.index) { const a = g.index.array; return n > 65535 || a instanceof Uint32Array ? (a instanceof Uint32Array ? a : Uint32Array.from(a)) : (a instanceof Uint16Array ? a : Uint16Array.from(a)); } return n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i); };
const LAY_PN = [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }];
/* (#642 cull2) a tile's bridge and tunnel meshes (one each a 2.5 km tile, drawn whole while the tile is within reach:
   57-77% of their triangles outside the frustum at street level, vertcount.py) as cull pieces of PIECE m squares (layout.js
   pieces: Z order, neighbours joined in one draw), the core drawing the squares in view and within the tile's draw
   distance, per square. 0: whole (the renderer diagnostics' row) */
export const STRUCT_PIECES = { size: CULL2.on ? STRUCT_PIECE : 0 };
/* (a mesh of positions and normals, as roads.js mergeAll makes the structures' (indexed, flat normals)); pieces: its index
   ordered by STRUCT_PIECES squares and their ranges */
function meshPN(g, geo, cut = false) {
  const P = f32(geo.attributes.position), N = geo.attributes.normal ? f32(geo.attributes.normal) : new Float32Array(P.length), B = geo.boundingBox, b = B ? [B.min.x, B.min.y, B.min.z, B.max.x, B.max.y, B.max.z] : boxOfArr(P);
  let ix = idxOf(geo), parts = null, far = null; if (cut && STRUCT_PIECES.size === STRUCT_PIECE && geo.userData.parts) parts = geo.userData.parts; /* (its index ordered so by the worker, kern/roads.h) */ else if (cut && STRUCT_PIECES.size > 0) { if (ix === geo.index?.array) ix = ix.slice(); parts = pieces(ix, P, [0, ix.length], STRUCT_PIECES.size)[0]; }
  const tris = ix.length / 3, F = parts === geo.userData.parts && geo.userData.far; /* (the far form's index after its own, a range a piece: the same corners) */
  if (F && parts?.length) { const n = ix.length, a = new ix.constructor(n + F.index.length); a.set(ix); a.set(F.index, n); ix = a; far = parts.map((q, i) => ({ offset: n + F.runs[i * 2], count: F.runs[i * 2 + 1], box: q.box, level: 2 })).filter((q) => q.count); }
  return { parts, far, id: g.createMesh({ vertexCount: P.length / 3, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: LAY_PN, buffers: [P, N], indices: ix, aabb: aabbOf(b) }), box: b, tris, bytes: P.byteLength * 2 + ix.byteLength };
}
/* (Low, Medium) a bridge's square of STRUCT_PIECE m is drawn in its far form (corners within 3 m as one, kern/weld.h coarse) from here on:
   past it the full one was New York's bridges at 0.04 of a pixel a triangle */
const FAR_AT = 2500;
const colOf = (c, k = 1) => [c.r * k, c.g * k, c.b * k];

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, G = W?.roadGroup, S = G?.userData.structs; if (!S) throw new Error('no road group structures');
    const g = ctx.gfx; ctx.kit = kitFor(ctx).acquire();
    const [mS, mI, mU, mL] = await Promise.all(['struct_low', 'struct_low_inst', 'struct_low_unlit', 'lamp_pts_low'].map((n) => ctx.material(n)));
    const mi = (m) => { const id = g.createInstance(m); return id; };
    /* (one material instance per Classic material: concrete, tube, light strip, glow; the posts one per tile's set, since
       an instance table is bound to its material instance (the core refuses a second set on one): poleMi) */
    const M = { concrete: mi(mS), tube: mi(mS), light: mi(mU), lamp: mi(mL) };
    const std = (id, m) => ctx.kit.set(id, [['albedo', [...colOf(m.color), m.metalness ?? 0]], ['emis', [...colOf(m.emissive || { r: 0, g: 0, b: 0 }, m.emissiveIntensity ?? 1), m.roughness ?? 1]]]);
    std(M.concrete, S.concrete); std(M.tube, S.tubeMat);
    ctx.kit.set(M.light, [['albedo', [1, 1, 1, 0]], ['emis', [...colOf(S.tubeLight.color), 1]]]);
    ctx.kit.bind(M.lamp, 'map', S.lampMat.map); lampParams(ctx.kit, M.lamp, S.lampMat);
    /* (the posts' one shape, shared by every tile's set: 88 vertices, roads.js poleGeo) */
    const pg = meshPN(g, S.poleGeo);
    ctx.R = { W, G, S, M, mI, poleMi: () => { const id = mi(mI); std(id, S.poleMat); return id; }, pole: pg, tiles: new Map(), byMat: new Map([[S.concrete, 'concrete'], [S.tubeMat, 'tube'], [S.tubeLight, 'light']]), vis: null, lampOn: null, stats: { meshes: 0, tris: 0, posts: 0, lamps: 0, bytes: 0, sets: 0 } };
  },
  update(ctx) {
    const R = ctx.R, g = ctx.gfx, S = R.S;
    /* (each built tile: its structure meshes and lamps in once, again when roads.js swapped them: relamp, restGen) */
    for (const t of R.G.userData.tiles) {
      if (!t.built) continue;
      let r = R.tiles.get(t);
      if (r && r.n === t.meshes.length && r.lampObjs === t.lampObjs) continue;
      if (!r) R.tiles.set(t, (r = { n: -1, lampObjs: undefined, items: new Map(), lamps: null }));
      sync(ctx, t, r);
    }
    if (LAMPS.on !== (R.lampBlocks ?? CULL2.on)) { /* (switched at run time: every set's blocks and records again, or the blocks taken away) */
      R.lampBlocks = LAMPS.on;
      for (const r of R.tiles.values()) { const L = r.lamps; if (!L?.blocks) continue; if (LAMPS.on) { g.instanceBlocks(L.ins, L.blocks, LAMPS.far ?? S.POLE_D); g.instanceData(L.ins, 0, Math.min(L.n, 32767), 1, L.rec); } else g.instanceBlocks(L.ins, []); }
    }
    /* (shown: the layer on and the group shown (World hides it high up); the glow while the lamps' material is: dusk to dawn) */
    const on = ctx.on && shown(R.G), lampOn = on && S.lampMat.visible !== false && S.lampMat.opacity > 0;
    if (lampOn) lampParams(ctx.kit, R.M.lamp, S.lampMat);
    if (on !== R.vis || lampOn !== R.lampOn || R.dirty || ctx.on !== R.wasOn) { /* (wasOn: Layers.show sets every drawable a layer made through ctx; these are the layer's own, so a show or hide is caught up here) */
      const ids = [], vs = [];
      for (const r of R.tiles.values()) { for (const it of r.items.values()) { ids.push(it.d); vs.push(on); } if (r.lamps) { ids.push(r.lamps.pd); vs.push(on); if (r.lamps.gd) { ids.push(r.lamps.gd); vs.push(lampOn); } } }
      if (ids.length) g.visibility(ids, vs);
      R.vis = on; R.lampOn = lampOn; R.dirty = false; R.wasOn = ctx.on;
    }
  },
  dispose(ctx) {
    const R = ctx.R; if (!R) { ctx.kit?.release(); return; }
    for (const r of R.tiles.values()) { for (const it of r.items.values()) drop(ctx, it); lampsDrop(ctx, r); }
    const g = ctx.gfx; g.destroyMesh(R.pole.id);
    for (const id of Object.values(R.M)) { ctx.kit.forget(id); g.destroyInstance(id); }
    ctx.kit.release();
  },
});

// a tile's structure meshes and lamps against what the layer has for it: new meshes in, gone ones out
function sync(ctx, t, r) {
  const R = ctx.R, g = ctx.gfx, S = R.S, live = new Set();
  for (const m of t.meshes) {
    const k = m.isMesh && !m.isInstancedMesh ? R.byMat.get(m.material) : null; if (!k) continue;
    live.add(m); if (r.items.has(m)) continue;
    /* (the tubes and their strips after the ground (priority 1 of its channel, as Classic draws the whole group late): they
       lie under it, so the ground drawn first rejects them by depth; the bridges before it: they cover ground and water) */
    const ms = meshPN(g, m.geometry, true); ctx.letGo(m.geometry); /* (#642 keep meshes: kept for the World, its arrays let go: gpuFree.js coreSent) */
    const d = g.createDrawable({ mesh: ms.id, mi: R.M[k], order: k === 'concrete' ? ORDER.world : ORDER.ground + 1, layers: BITS.world, hidden: true });
    g.drawBox(d, ms.box, { cull: true, far: reach(S, S.D) });
    if (ms.far?.length) g.drawParts(d, [...ms.parts.map((q) => ({ ...q, level: 1 })), ...ms.far], 0, { cull: true, levels: FAR_AT }); /* (each square by its own distance: SG_PARTS_LEVELS) */
    else if (ms.parts?.length > 1) g.drawParts(d, ms.parts, 0, { cull: true });
    r.items.set(m, { d, mesh: ms.id, tris: ms.tris, bytes: ms.bytes }); R.stats.meshes++; R.stats.tris += ms.tris; R.stats.bytes += ms.bytes; R.dirty = true;
  }
  for (const [m, it] of r.items) if (!live.has(m)) { drop(ctx, it); r.items.delete(m); R.dirty = true; }
  if (r.lampObjs !== t.lampObjs) { lampsDrop(ctx, r); if (t.lampObjs && t.lampPoles?.length) lampsIn(ctx, t, r); r.lampObjs = t.lampObjs; R.dirty = true; }
  r.n = t.meshes.length;
}
function drop(ctx, it) { const g = ctx.gfx, R = ctx.R; g.destroyDrawable(it.d); g.destroyMesh(it.mesh); R.stats.meshes--; R.stats.tris -= it.tris; R.stats.bytes -= it.bytes; }

// a tile's lamps: the posts as one instanced drawable (1-texel records), the heads as one points mesh
function lampsIn(ctx, t, r) {
  const R = ctx.R, g = ctx.gfx, S = R.S, P = t.lampPoles, n = P.length / 4;
  const rec = new Float32Array(n * 4), B = LAMPS.block, cell = (k) => [Math.floor(P[k * 4 + 2] / B), Math.floor(P[k * 4] / B)];
  const ord = Array.from({ length: n }, (_, k) => k);
  if (CULL2.on) ord.sort((a, b) => { const p = cell(a), q = cell(b); return p[0] - q[0] || p[1] - q[1] || a - b; }); /* (by block: rows of z, then x) */
  for (let j = 0; j < n; j++) { const k = ord[j]; rec[j * 4] = P[k * 4]; rec[j * 4 + 1] = P[k * 4 + 1] - 0.2; rec[j * 4 + 2] = P[k * 4 + 2]; rec[j * 4 + 3] = P[k * 4 + 3]; } /* (roads.js lampMeshes: the post 0.2 m into the ground) */
  const pb = boxOfArr(rec.filter((_, i) => i % 4 !== 3)), box = [pb[0] - 1.5, pb[1] - 0.2, pb[2] - 1.5, pb[3] + 1.5, pb[4] + 7.6, pb[5] + 1.5];
  const out = { pd: 0, ins: 0, gd: 0, gm: 0, n, m: 0 };
  /* (a set is at most 32,767 (gfx.js MAX_INSTANCES): a tile has a few hundred to a few thousand (New York at Ultra: 12,259 in 38 tiles); past that the rest would be left out) */
  out.mi = R.poleMi();
  out.pd = g.createDrawable({ mesh: R.pole.id, mi: out.mi, order: ORDER.world, layers: BITS.world, hidden: true });
  out.ins = g.createInstances({ drawable: out.pd, mi: out.mi, capacity: Math.min(n, 32767), texels: 1, sampler: 'inst', count: Math.min(n, 32767), aabb: aabbOf(box, 0) });
  if (CULL2.on) { /* (the blocks: before the records, the core keeps them from there) */
    const blocks = [], m = Math.min(n, 32767);
    for (let j = 0; j < m;) { const c = cell(ord[j]); let e = j + 1; while (e < m) { const d = cell(ord[e]); if (d[0] !== c[0] || d[1] !== c[1]) break; e++; }
      const b = boxOfArr(rec.subarray(j * 4, e * 4).filter((_, i) => i % 4 !== 3)); blocks.push({ first: j, count: e - j, box: [b[0] - 1.5, b[1] - 0.2, b[2] - 1.5, b[3] + 1.5, b[4] + 7.6, b[5] + 1.5] }); j = e; }
    if (LAMPS.on) g.instanceBlocks(out.ins, blocks, LAMPS.far ?? S.POLE_D); out.blocks = blocks; out.rec = rec;
  }
  g.instanceData(out.ins, 0, Math.min(n, 32767), 1, rec);
  g.drawBox(out.pd, box, { cull: true, far: reach(S, S.POLE_D) });
  const pts = t.lampObjs.find((o) => o.isPoints), L = pts?.geometry.attributes.position;
  if (L?.count) {
    const pos = f32(L), m = L.count, ix = m > 65535 ? Uint32Array.from({ length: m }, (_, i) => i) : Uint16Array.from({ length: m }, (_, i) => i), lb = boxOfArr(pos);
    out.gm = g.createMesh({ vertexCount: m, indexCount: m, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: 'points', indices: ix,
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }], buffers: [pos, new Float32Array(m * 3).fill(1)], aabb: aabbOf(lb, 3) });
    out.gd = g.createDrawable({ mesh: out.gm, mi: R.M.lamp, order: ORDER.transparent, layers: BITS.world, hidden: true, culling: false });
    g.drawOrder(out.gd, ORDER.transparent, { blendOrder: 1, globalBlend: true });
    g.drawBox(out.gd, [lb[0] - 3, lb[1] - 3, lb[2] - 3, lb[3] + 3, lb[4] + 3, lb[5] + 3], { cull: true, far: reach(S, S.D) });
    R.stats.lamps += m; out.m = m;
  }
  r.lamps = out; R.stats.posts += n; R.stats.sets++; R.stats.bytes += rec.byteLength + (out.gm ? out.m * 24 + out.m * (out.m > 65535 ? 4 : 2) : 0); out.bytes = rec.byteLength + (out.gm ? out.m * 24 + out.m * (out.m > 65535 ? 4 : 2) : 0);
}
function lampsDrop(ctx, r) {
  const L = r.lamps; if (!L) return; const g = ctx.gfx, R = ctx.R;
  g.destroyInstances(L.ins); g.destroyDrawable(L.pd); ctx.kit.forget(L.mi); g.destroyInstance(L.mi); if (L.gd) { g.destroyDrawable(L.gd); g.destroyMesh(L.gm); R.stats.lamps -= L.m; }
  R.stats.posts -= L.n; R.stats.sets--; R.stats.bytes -= L.bytes; r.lamps = null;
}

// what the layer draws (tools)
export function structStats(layers) { const R = layers?.live?.get(ID)?.ctx.R; return R ? { tiles: R.tiles.size, ...R.stats } : null; }
