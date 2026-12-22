// The streamed terrain tiles' draw side for the render core (#642 P1): world.tiles.group, the endless land round the
// core terrain (src/tiles.js), with the owned terrain material's layout variant (terrain_low_layout: Classic's
// terrainMaterial(maps, true) clipped by the layout, terrain3-real-lean|layout3), drawn since #642 ground adopt with its
// lean outputs, per tile (groundKit.js groundPick).
//
// Build side (shared): TerrainTiles.build meshes a tile and bakes its albedo / normal maps, time-sliced as before. In New
// mode it makes no three geometry, material or textures: it leaves the arrays on the tile (tile.draw: positions with
// the skirts, indices, the two RGBA maps), and this file hands them to the core when the tile is built (onTile, and
// the tiles already built when the flight starts), then drops them (tile.draw = null): nothing keeps a CPU copy of a
// tile's vertices or maps for drawing (its heights, tile.H, stay: physics and sampling read them). A dropped tile's
// core objects are destroyed.
// Per frame, what three's renderer and the layout did with the tiles' meshes:
//   - the layout's cover (layout/runtime.js cover: a mesh wholly under drawn layout chunks is not drawn): the same test
//     (Layout.drawnOver over the tile's square) whenever the layout's drawn chunks change (maskVer);
//   - the shared uniforms (satellite colour balance, layout window, tubes) as parameters when they change (groundKit.js).
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor, terrainParams, groundOutputs, groundPick, terrainNeed } from './groundKit.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other). warm: false: GROUND.old's
   outputs, the programs before, drawn only by that diagnostic switch: declared, not warmed */
export const OUTPUTS = {
  'world.tiles.group': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', warm: false }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', warm: false }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }, { output: 'terrain_low_layout', warm: false }],
};

const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); WHITE.needsUpdate = true; /* (no shadow map, no land cover: a tile's samplers for both) */
const NO_SKIP = new THREE.Vector4(1e9, 1e9, -1e9, -1e9), NO_COVER = new THREE.Vector3(0, 0, 0);
/* (readiness 3) the tiles whose mesh and maps are in the core outlive a flight while its World does, as the towns' chunks
   (towns.js HELD): a tile's arrays are dropped once uploaded, so a Fly again or a vehicle switch (the next flight's layer,
   the same World) had nothing to upload for the tiles already built and drew none of them until each was built again for
   a new detail: the land round the core terrain missing after every restart (from high up, the space view's pale patch
   over the city: 0 of 40 tiles drawn, Classic 38). Only the drawables and instances are made per flight. (#642 keep
   meshes: the layer itself is kept for the World now, life 'world', so this is only for a layer made again on a kept World:
   one that failed, or was still being made when its flight ended) */
const HELD = { T: null, gfx: null, recs: null }; /* T: a WeakRef to the TerrainTiles, recs: [[a WeakRef to the tile, { mesh, alb, nor, mat, box }]] (weak: what is held must not keep that World alive, readiness 3) */

registerLayer({
  id: 'world.tiles.group', views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.tiles; if (!T) return;
    /* (#642 ground adopt: each tile drawn with terrain_low_layout's cheapest lean output for its box, groundKit.js groundPick) */
    const kit = (ctx.kit = kitFor(ctx).acquire()), outs = groundOutputs('terrain_low_layout'), mats = await Promise.all(outs.map((o) => ctx.material(o)));
    ctx.M = Object.fromEntries(outs.map((o, i) => [o, mats[i]]));
    ctx.T = T; ctx.W = W; ctx.live = new Map(); /* tile -> { mesh, mi, draw, alb, nor, box, vis } */ ctx.mask = -1;
    // (the uniforms a tile's three material had: the World's detail uniforms, the tile's own maps' origin and span, no
    // shadow (white, off), no skip rectangle, no city paving)
    ctx.U = (d) => ({ ...W.detailU, tOrig: { value: new THREE.Vector2(...d.orig) }, tSpan: { value: d.span }, sOrig: { value: new THREE.Vector2(...d.orig) }, sSpan: { value: d.span },
      shadowOn: { value: 0 }, skipRect: { value: NO_SKIP }, shadowTex: { value: WHITE }, coverTex: { value: WHITE }, coverR: { value: NO_COVER } });
    const g = ctx.gfx;
    if (HELD.recs) { /* (a restart in the same World: the tiles still current drawn again from their core objects) */
      const same = HELD.T?.deref() === T && HELD.gfx === g;
      for (const [w, h] of HELD.recs) {
        const t = w.deref();
        if (HELD.gfx !== g) continue; /* (another core: its objects went with it) */
        if (!same || !t || T.tiles.get(T.key(t.i, t.j)) !== t || t.draw) { free(g, h); continue; } /* (replaced, or built again since: add() uploads it) */
        const r = { ...h, mi: 0, out: null, vis: false, cov: undefined }; ctx.live.set(t, r); dress(ctx, r);
      }
      HELD.T = null; HELD.gfx = null; HELD.recs = null;
    }
    for (const t of T.tiles.values()) add(ctx, t);
    ctx.sub = (t, on) => (on ? add(ctx, t) : drop(ctx, t)); T.onTile(ctx.sub);
  },
  update(ctx) {
    if (!ctx.live) return; const kit = ctx.kit, L = ctx.W.layout, g = ctx.gfx;
    const recover = L && L.maskVer !== ctx.mask; if (recover) ctx.mask = L.maskVer;
    for (const [t, r] of ctx.live) {
      if (ctx.T.tiles.get(ctx.T.key(t.i, t.j)) !== t) { drop(ctx, t); continue; } /* (replaced by a rebuild at another detail: TerrainTiles.update drops the old one without a note) */
      if (t.draw) upload(ctx, t, r); /* (a tile built again in place) */
      const out = groundPick('terrain_low_layout', terrainNeed(r.mat.userData.U, r.box));
      if (out !== r.out) { /* (a new instance of the output the tile needs now, its parameters, then the old one let go) */
        const old = r.mi; r.mi = g.createInstance(ctx.M[out]); r.out = out; terrainParams(kit, r.mi, r.mat); g.setMaterial(r.draw, r.mi);
        kit.forget(old); Promise.resolve().then(() => g.destroyInstance(old));
      }
      r.ok = terrainParams(kit, r.mi, r.mat);
      if (recover || r.cov === undefined) r.cov = !!L?.mats && L.drawnOver(t.x0, t.z0, t.x0 + ctx.T.size, t.z0 + ctx.T.size);
      const vis = ctx.on && r.ok && !r.cov; if (vis !== r.vis) { g.visibility([r.draw], vis); r.vis = vis; }
    }
  },
  dispose(ctx) {
    const S = ctx.T?.tileSubs, i = S ? S.indexOf(ctx.sub) : -1; if (i >= 0) S.splice(i, 1);
    if (ctx.live && !ctx.W.disposed) { /* (the World kept: the next flight's layer draws these, HELD) */
      const g = ctx.gfx, recs = [];
      for (const [t, r] of ctx.live) { g.destroyDrawable(r.draw); g.destroyInstance(r.mi); ctx.kit.forget(r.mi); recs.push([new WeakRef(t), { mesh: r.mesh, alb: r.alb, nor: r.nor, mat: r.mat, box: r.box }]); }
      ctx.live.clear(); HELD.T = new WeakRef(ctx.T); HELD.gfx = g; HELD.recs = recs;
    }
    if (ctx.live) for (const t of [...ctx.live.keys()]) drop(ctx, t);
    ctx.kit?.release();
  },
});

// a built tile in (open water has nothing to draw: no tile.draw)
function add(ctx, t) {
  if (!t.draw || ctx.live.has(t)) return;
  const r = { mi: 0, out: null, vis: null, cov: undefined };
  ctx.live.set(t, r); upload(ctx, t, r);
}
// the tile's arrays to the core, then let go
function upload(ctx, t, r) {
  const g = ctx.gfx, kit = ctx.kit, d = t.draw; t.draw = null;
  if (r.draw) { g.destroyDrawable(r.draw); g.destroyMesh(r.mesh); g.destroyTexture(r.alb); g.destroyTexture(r.nor); }
  const n = d.pos.length / 3; let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < d.pos.length; i += 3) { const x = d.pos[i], y = d.pos[i + 1], z = d.pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  r.mesh = g.createMesh({ vertexCount: n, indexCount: d.idx.length, indexType: d.idx instanceof Uint32Array ? 'u32' : 'u16', attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }],
    buffers: [d.pos], indices: d.idx, aabb: { center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half: [(x1 - x0) / 2 + 1, (y1 - y0) / 2 + 1, (z1 - z0) / 2 + 1] } });
  // (the maps as World.dataTex makes them: RGBA8, the albedo sRGB, linear mips, anisotropy 8 capped as Low caps it)
  const levels = Math.floor(Math.log2(d.TW)) + 1, mk = (data, fmt) => { const id = g.createTexture({ width: d.TW, height: d.TW, format: fmt, levels }); g.textureData(id, data, { width: d.TW, height: d.TW }); g.generateMipmaps(id); return id; };
  r.alb = mk(d.alb, 'srgba8'); r.nor = mk(d.nor, 'rgba8');
  kit.note(d.pos.byteLength + d.idx.byteLength + d.alb.byteLength + d.nor.byteLength);
  // a stand-in material: what terrainParams reads (userData.U), with the tile's maps as three textures it binds by id
  const U = ctx.U(d); U.albedoTex = { value: { coreId: r.alb } }; U.normTex = { value: { coreId: r.nor } };
  r.mat = { userData: { U }, emissive: null }; r.box = [x0, y0, z0, x1, y1, z1];
  dress(ctx, r);
}
// the tile's instance (the output its box needs) and drawable, over its mesh and maps in the core
function dress(ctx, r) {
  const g = ctx.gfx, kit = ctx.kit;
  const out = groundPick('terrain_low_layout', terrainNeed(r.mat.userData.U, r.box)); if (out !== r.out || !r.mi) { if (r.mi) { const old = r.mi; kit.forget(old); Promise.resolve().then(() => g.destroyInstance(old)); } r.mi = g.createInstance(ctx.M[out]); r.out = out; } else kit.forget(r.mi);
  r.draw = g.createDrawable({ mesh: r.mesh, mi: r.mi, order: ORDER.ground, layers: BITS.world | BITS.ground, hidden: true }); r.vis = false;
}
function drop(ctx, t) {
  const r = ctx.live.get(t); if (!r) return; ctx.live.delete(t); t.draw = null;
  const g = ctx.gfx; g.destroyDrawable(r.draw); g.destroyInstance(r.mi); ctx.kit.forget(r.mi); free(g, r);
}
const free = (g, h) => { g.destroyMesh(h.mesh); g.destroyTexture(h.alb); g.destroyTexture(h.nor); };
