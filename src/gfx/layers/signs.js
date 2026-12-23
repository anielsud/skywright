// The city's signs in New mode (#642 Medium content): signs.js's meshes, Medium up (Low makes none: realCity.js builds no
// Signs there, so this layer makes nothing and does nothing a frame at Low). signs.js (the build side, both modes) paints its
// atlas once and makes a three mesh of plain quads per relief cell (its shops' lettered boards and blades with the relief's
// street level, billboards on low roofs, boards on street walls, ads painted on side walls, Times Square's screens) and per
// 250 m cell near the camera (street-name blades, one-way arrows, stop signs, the expressways' gantries), each with one of
// its three MeshStandardMaterials (map + emissiveMap on the one atlas: the shops' and billboards', lit at night; Times
// Square's, bright by day too; the street signs', catching the street light). This layer draws each mesh with
// inst_std_low (one instance, the airport's signs' output: map, emissive map, three's standard light; its _sh twin with
// the sun's shadow), so it adds no program: inst_std_low is warmed for the airport already, and above Low its twin.
// Per frame: five compares (signs.js's ver, its three materials' glow, whether the layer is on). Its meshes are looked at only
// when it made or dropped one (the new ones made here, the dropped ones destroyed), a material's night glow moved (the instances of that material
// sent again, changed values only), or the layer was hidden or shown. Nothing here for the game's module to do.
// The core culls each drawable by its box (its instance bounds).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { stdParams, whiteOf } from './traffic.js';
import { stdItem } from './airportArea.js';
import { Shown } from './shown.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): the one output, above Low, on a map with a city */
export const OUTPUTS = {
  'world.towns.signs': [{ output: 'inst_std_low', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }],
};
export const ID = 'world.towns.signs';
const BAND = 256; /* (rows of the atlas a texture record: 2 MB) */

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world | BITS.city,
  async create(ctx) {
    const S = ctx.flight?.world?.towns?.city?.signs; if (!S?.on) return; /* (Low, a map with no city: nothing) */
    ctx.signs = S; ctx.mat = await ctx.material('inst_std_low');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    /* the atlas (signs.js drawAtlas: one 2048 x 3072 canvas) uploaded here as bytes, rows bottom up as three's flipY uploads
       it, in bands of BAND rows (a packet record each), with its mips; every sign's map and emissive map is it (the kit
       binds a three texture carrying a coreId as that core texture: groundKit.js bind) */
    const cv = S.tex.image, W = cv.width, H = cv.height, px = cv.getContext('2d').getImageData(0, 0, W, H).data, levels = Math.floor(Math.log2(Math.max(W, H))) + 1;
    const t = (ctx.tAtlas = ctx.texture({ width: W, height: H, format: 'srgba8', levels })), row = W * 4;
    for (let y0 = 0; y0 < H; y0 += BAND) { const h = Math.min(BAND, H - y0), out = new Uint8Array(h * row); for (let y = 0; y < h; y++) out.set(px.subarray((H - 1 - (y0 + y)) * row, (H - (y0 + y)) * row), y * row); ctx.gfx.textureData(t, out, { y: y0, width: W, height: h }); }
    ctx.gfx.generateMipmaps(t); S.tex.coreId = t; ctx.atlasBytes = Math.round(W * H * 4 * 4 / 3);
    ctx.items = new Map(); ctx.ver = -1; ctx.glow = new Map(); ctx.wasOn = null; ctx.vis = new Shown();
    ctx.stats = { made: 0, dropped: 0, live: 0, tris: 0, ms: 0, sends: 0 };
  },
  update(ctx) {
    const S = ctx.signs; if (!S) return;
    const t0 = performance.now(), g = ctx.gfx, st = ctx.stats, I = ctx.items;
    const fresh = S.ver !== ctx.ver; if (fresh) { /* (meshes made or dropped since: signs.js's ver) */
      ctx.ver = S.ver; const now = new Set();
      for (const o of S.group.children) if (o.name === 'signs' && o.isMesh && o.geometry?.attributes.position?.count) now.add(o);
      for (const [o, it] of I) if (!now.has(o)) { drop(ctx, it); I.delete(o); st.dropped++; st.tris -= it.tris; }
      for (const o of now) if (!I.has(o)) { const it = stdItem(ctx, o, ctx.mat); I.set(o, it); st.made++; st.tris += it.tris; }
      st.live = I.size;
    }
    /* (a material's glow by the hour, signs.js update: its items' values again, the changed ones sent) */
    let all = false; for (const m of [S.mat, S.tsMat, S.stMat]) { const k = m.emissiveIntensity; if (ctx.glow.get(m) !== k) { ctx.glow.set(m, k); all = true; } }
    if (fresh || all || ctx.on !== ctx.wasOn) {
      const V = ctx.vis.begin(ctx); ctx.wasOn = ctx.on;
      for (const it of I.values()) { if (all || it.sent === null) { stdParams(ctx.kit, it.mi, it.o.material, ctx.white); st.sends++; } V.is(it, it.o.visible !== false); }
      V.end(g);
    }
    st.ms += performance.now() - t0;
  },
  dispose(ctx) { ctx.kit?.release(); },
});
/* an item's core objects destroyed now (its sign mesh dropped by signs.js), users first, and out of the layer's own lists
   (Layers.release destroys only what is left in them) */
function drop(ctx, it) {
  const g = ctx.gfx, own = ctx.own, out = (k, id) => { const L = own?.[k], i = L ? L.indexOf(id) : -1; if (i >= 0) L.splice(i, 1); };
  if (it.I.ins) { g.destroyInstances(it.I.ins); out('instances', it.I.ins); }
  g.destroyDrawable(it.d); out('drawable', it.d);
  g.destroyInstance(it.mi); out('mi', it.mi); ctx.kit.forget(it.mi); /* (its id is handed out again: the kit's record of what it sent goes) */
  g.destroyMesh(it.I.mesh); out('mesh', it.I.mesh);
}
