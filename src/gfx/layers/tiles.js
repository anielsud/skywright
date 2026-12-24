// The streamed terrain tiles' layer (#642 P1): world.tiles.group, the endless land round the core terrain (src/tiles.js),
// drawn by C++ (kern/land.h, src/landK.js) with terrain_low_layout's lean outputs, clipped by the layout, a tile at a time.
//
// Build side: TerrainTiles.build meshes a tile and bakes its albedo / normal maps, time-sliced, and leaves the arrays on it
// (tile.draw: positions with the skirts, indices, the two RGBA maps). Here they are handed over when the tile is built
// (onTile, and the tiles already built when the layer starts), then dropped (tile.draw = null): nothing keeps a CPU copy of
// them for drawing (its heights, tile.H, stay: physics and sampling read them). A tile wholly under drawn layout chunks
// is hidden (land.h, when what is drawn changes).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { LandK, KIND, LADDER } from '../../landK.js';
import { Pen } from '../pen.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.tiles.group': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', warm: false }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', warm: false }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
};


/* (readiness 3) a layer made again on a kept World (one that failed, or was still being made when its flight ended; else the
   layer itself is kept, life 'world') has nothing to upload for the tiles already built, their arrays gone: the land round the
   core terrain would be missing until each was built again. So their meshes and maps stay (land.h rest) for the next one */
const HELD = { T: null, K: null, live: null }; /* T: a WeakRef to the TerrainTiles, live: 'i,j' -> { t: a WeakRef to the tile, st } (weak: what is held must not keep that World alive) */

registerLayer({
  id: 'world.tiles.group', views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.tiles; if (!T) return;
    ctx.kit = kitFor(ctx).acquire(); const outs = LADDER.core, ids = await Promise.all(outs.map((o) => ctx.material(o))), M = Object.fromEntries(outs.map((o, i) => [o, ids[i]])), LY = W.layout?.mats ? W.layout : null;
    ctx.T = T; ctx.live = new Map(); /* 'i,j' -> { t, st: its set } */
    const old = HELD.K, same = old && HELD.T?.deref() === T && old.pen.ctx.gfx.raw === ctx.gfx.raw, was = HELD.live; HELD.T = HELD.K = HELD.live = null;
    if (old && !same) { new Pen(ctx, old.E, old.p).drop(); old.free(); }
    const K = (ctx.K = same ? old : new LandK(ctx.kit, LY?.sk));
    if (same) { K.kit = ctx.kit; K.wear(ctx, M); K.feed(); /* (this kit's textures: the last one's are gone) */ K.begin(); for (const [k, h] of was) { const t = h.t.deref(); if (t && T.tiles.get(T.key(t.i, t.j)) === t && !t.draw) ctx.live.set(k, { t, st: h.st }); else K.E.laGone(K.p, h.st); } /* (replaced, or built again since: add() has it) */ K.E.laWake(K.p); K.send(); }
    else { ctx.skin = K.terrain(KIND.core, W.detailU, null, { tile: true }); K.open(ctx, M); }
    ctx.skin ??= 0; const pen = ctx.pen, keep = () => !W.disposed; pen.drop = () => { if (!keep()) { Pen.prototype.drop.call(pen); return; } K.begin(); K.E.laRest(K.p); K.send(); HELD.T = new WeakRef(T); HELD.K = K; HELD.live = [...ctx.live].map(([k, r]) => [k, { t: new WeakRef(r.t), st: r.st }]); };
    for (const t of T.tiles.values()) add(ctx, t);
    ctx.sub = (t, on) => { const k = t.i + ',' + t.j, r = ctx.live.get(k); if (r && (r.t !== t || !on)) { ctx.live.delete(k); K.begin(); K.E.laGone(K.p, r.st); K.send(); } /* (built again at another detail: the one before goes) */ if (on) add(ctx, t); else t.draw = null; }; T.onTile(ctx.sub);
  },
  update(ctx) { const K = ctx.K; if (!K) return; K.feed(); K.begin(); K.frame(ctx.on); },
  dispose(ctx) { const S = ctx.T?.tileSubs, i = S ? S.indexOf(ctx.sub) : -1; if (i >= 0) S.splice(i, 1); if (HELD.K !== ctx.K) ctx.K?.free(); ctx.K = null; ctx.kit?.release(); },
});

// a built tile's arrays to the renderer, then let go (open water has nothing to draw: no tile.draw)
function add(ctx, t) {
  const d = t.draw, k = t.i + ',' + t.j, K = ctx.K, T = ctx.T.size; if (!d || ctx.live.has(k)) return; t.draw = null; K.begin();
  const st = K.E.laTile(K.p, ctx.skin, d.pos.length / 3, K.tmp(d.pos), K.tmp(d.idx), d.idx.length, d.idx instanceof Uint32Array ? 1 : 0, K.tmp(d.alb), K.tmp(d.nor), d.TW, K.tmp(Float32Array.of(d.orig[0], d.orig[1], d.span)), K.tmp(Float64Array.of(t.x0, t.z0, T))); K.send(); ctx.live.set(k, { t, st });
}
