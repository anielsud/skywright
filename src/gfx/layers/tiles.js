// The streamed terrain tiles' layer (#642 P1): world.tiles.group, the endless land round the core terrain (src/tiles.js), set up and drawn in C++ (kern/scene.h, land.h) with
// terrain_low_layout's lean outputs, clipped by the layout, a tile at a time.
//
// Build side: a tile is made by kern/outer.h, a slice at a time: its heights and its two baked maps (tile.draw). Here they are handed over when it is built (onTile, and the tiles
// already built when the layer starts), its mesh made from the heights by land.h, and the maps dropped (tile.draw = null): nothing keeps a copy of them (the heights, tile.H, stay:
// physics and sampling read them). A tile wholly under drawn layout chunks is hidden (land.h, when what is drawn changes).
// (readiness 3) a layer made again on a kept World has nothing to upload for the tiles already built, their arrays gone: so their meshes and maps stay with the World's ground (Soil
// rest) for the next one, but those replaced, or built again since.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { putIn } from '../../kernMod.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.tiles.group': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', warm: false }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', warm: false }, { output: 'terrain_low_layout_lean_l', needs: ['city', 'lamps'], warm: false }, { output: 'terrain_low_layout_lean_s_l', needs: ['city', 'lamps'] }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
};

const NO = new WeakMap(); let last = 0; const no = (t) => { let n = NO.get(t); if (!n) NO.set(t, (n = ++last)); return n; }; // (which tile, of all that ever were)
// a built tile's arrays to the renderer, then let go (open water has nothing to draw: no tile.draw)
function add({ E, p, pen }, t, T) {
  const d = t.draw; if (!d) return; t.draw = null; E.areset(); const put = (A) => putIn(E, A, E.aalloc);
  E.soilTile(p, t.i, t.j, no(t), t.n, put(t.H), put(d.alb), put(d.nor), d.TW, put(Float32Array.of(d.orig[0], d.orig[1], d.span)), put(Float64Array.of(t.x0, t.z0, T))); pen.send();
}
drawn('world.tiles.group', { order: ORDER.ground, bits: BITS.world | BITS.ground, ...onSoil({ there: (ctx, W) => !!W.tiles,
  made(ctx, C, W) {
    const T = W.tiles, { E, p, pen } = C, has = [...T.tiles.values()]; pen.drop = () => ctx.soil.tell(ctx); /* (what it made goes, or stays, as it ends: kern/setup.h) */
    E.areset(); E.soilKeep(p, putIn(E, Float64Array.from(has.filter((t) => !t.draw).flatMap((t) => [t.i, t.j, no(t)])), E.aalloc), has.filter((t) => !t.draw).length); pen.send(); for (const t of has) add(C, t, T.size);
    ctx.sub = (t, on) => { if (on && t.draw) add(C, t, T.size); else { t.draw = null; E.soilGone(p, t.i, t.j); pen.send(); } }; T.onTile(ctx.sub); /* (built again at another detail: the one before goes) */
  },
  over(ctx, C, W) { const S = W.tiles?.tileSubs, i = S ? S.indexOf(ctx.sub) : -1; if (i >= 0) S.splice(i, 1); } }) });
