// The city's signs (#642 Medium content), Medium up (Low makes none: realCity.js has no Signs there, so this layer makes nothing and does
// nothing a frame). signs.js says which groups of signs are wanted and which are gone; each is made here as it's sent (signs.js make,
// kern/signs.h: one mesh in the vertices drawn, read where it lies) with a drawable for each of its three materials: the shops' and
// billboards', lit at night; the street signs' and painted ads', catching the street light; Times Square's, bright by day too. Drawn with
// inst_std_low (one instance, the airport's signs' output: map, emissive map, three's standard light; its _sh twin with the sun's shadow), so
// this adds no program. Per frame: whether anything's wanted or gone, the three materials' glow, whether the layer is on. The core culls
// each drawable by its box (its instance bounds).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { stdParams, whiteOf, Inst } from './traffic.js';
import { STEP } from '../../stepClock.js';
import { Shown } from './shown.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): the one output, above Low, on a map with a city */
export const OUTPUTS = {
  'world.towns.signs': [{ output: 'inst_std_low', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }],
};
export const ID = 'world.towns.signs';
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/* (kern/signs.h Vtx) */
const LAYOUT = [['position', 'f32x3', 0], ['custom0', 'i8x4', 12, true], ['uv0', 'f32x2', 16], ['custom1', 'u8x4', 24, true]].map(([slot, type, offset, normalized = false]) => ({ slot, type, normalized, buffer: 0, offset, stride: 28 }));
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
    ctx.items = new Map(); ctx.glow = []; ctx.wasOn = null; ctx.vis = new Shown();
    ctx.stats = { made: 0, dropped: 0, live: 0, tris: 0, ms: 0, sends: 0 };
  },
  update(ctx) {
    const S = ctx.signs; if (!S) return;
    const t0 = performance.now(), g = ctx.gfx, st = ctx.stats, I = ctx.items;
    let fresh = false; for (const q of S.gone) { const it = I.get(q); if (it) { drop(ctx, it); I.delete(q); st.dropped++; st.tris -= it.tris; fresh = true; } } S.gone.length = 0;
    /* (the city's cells as they come, then the street's for a millisecond at most) */
    for (let q; (S.todo.length || STEP.on || performance.now() - t0 < 1) && (q = S.next());) { const m = S.make(q); if (!m) continue; const it = put(ctx, m); I.set(q, it); st.made++; st.tris += it.tris; fresh = true; } st.live = I.size;
    /* (a material's glow by the hour, signs.js update: its items' values again, the changed ones sent) */
    let all = false; S.mats.forEach((m, k) => { if (ctx.glow[k] !== m.emissiveIntensity) { ctx.glow[k] = m.emissiveIntensity; all = true; } });
    if (fresh || all || ctx.on !== ctx.wasOn) {
      const V = ctx.vis.begin(ctx); ctx.wasOn = ctx.on;
      for (const it of I.values()) for (const p of it.parts) { if (all || !p.lit) { stdParams(ctx.kit, p.mi, S.mats[p.k], ctx.white); p.lit = true; st.sends++; } V.is(p, true); }
      V.end(g);
    }
    st.ms += performance.now() - t0;
  },
  dispose(ctx) { ctx.kit?.release(); },
});
/* a group's mesh sent, a drawable for each of its runs, placed where it was made about */
function put(ctx, m) {
  const M = IDENT.slice(); M[12] = m.x; M[14] = m.z; const B = m.runs.filter((r) => r[1]).map((r) => r[2]), lim = (f, a) => f(...B.map((b) => b[a]));
  const bound = (b) => ({ center: [0, 1, 2].map((a) => (b[a] + b[a + 3]) / 2), half: [0, 1, 2].map((a) => (b[a + 3] - b[a]) / 2 + 1e-3) });
  const mesh = ctx.mesh({ attributes: LAYOUT, buffers: [m.vertices], vertexCount: m.nv, indexCount: m.indices.length, indexType: m.indices instanceof Uint32Array ? 'u32' : 'u16', indices: m.indices, aabb: bound([0, 1, 2, 3, 4, 5].map((a) => lim(a < 3 ? Math.min : Math.max, a))) });
  const parts = []; m.runs.forEach(([offset, count, box], k) => { if (!count) return; const mi = ctx.instance(ctx.mat), I = new Inst(ctx, mesh, mi, { offset, count, tris: count / 3 }); I.add(IDENT, 0); I.send(); ctx.gfx.instanceBounds(I.ins, bound(box)); ctx.gfx.xformList([I.d], M); parts.push({ d: I.d, mi, I, k, sent: null }); });
  return { mesh, parts, tris: m.indices.length / 3 };
}
/* a group's core objects destroyed now, users first, and out of the layer's own lists (Layers.release destroys only what is left in them) */
function drop(ctx, it) {
  const g = ctx.gfx, own = ctx.own, out = (k, id) => { const L = own?.[k], i = L ? L.indexOf(id) : -1; if (i >= 0) L.splice(i, 1); };
  for (const p of it.parts) { if (p.I.ins) { g.destroyInstances(p.I.ins); out('instances', p.I.ins); } g.destroyDrawable(p.d); out('drawable', p.d); g.destroyInstance(p.mi); out('mi', p.mi); ctx.kit.forget(p.mi); } /* (its id is handed out again: the kit's record of what it sent goes) */
  g.destroyMesh(it.mesh); out('mesh', it.mesh);
}
