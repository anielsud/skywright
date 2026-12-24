// The vegetation (#642 P4), drawn by C++: the trees, their pictures and the grass by kern/trees.h, the far canopy by kern/canopy.h, each its own records
// (kern/pen.h), one call a frame. What is left here is the page's: the materials, the photos (leaves, stones), the terrain's sun shadow, and
// Flora.captured (the flight's start waits for the trees' pictures: World.waitingOn 'trees').
// Draw order (TREE_ORDER): after the ground and the buildings, which reject their fragments by depth first (a shader with discard can't write early
// depth itself), before the sky; the canopy's LATE + 0.05.
import { wbK } from '../../airK.js';
import { registerLayer, BITS, orderOf3 } from '../layers.js';
import { Pen } from '../pen.js';
import { TreesK, PIC } from '../../groveK.js';
import { FOG } from '../../shaders.js';
import { STEP } from '../../stepClock.js';
import { LATE } from '../../drawOrder.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.flora.group': ['veg_low', { output: 'veg_low_rock', needs: ['rockveg'] }, 'octimp_low', 'octimp_low_solid', { output: 'tree_far', tiers: ['low', 'medium'] }, 'impcap_low', 'impsup_low'],
  'canopy': ['canopy_low'],
  'world.flora.cover': [{ output: 'veg_low', tiers: ['medium', 'high', 'ultra'], twin: false }], /* (#642 Medium content: the ground cover, veg_low itself where it receives no shadow (Medium); High and Ultra draw it with the trees' veg_low twin, already warmed for them (#642 High looks: COVER.recv, cover())) */
};

export const ID = 'world.flora.group', CANOPY_ID = 'canopy';
const TREE_ORDER = orderOf3(100), CANOPY_ORDER = orderOf3(LATE + 0.05);
/* the ground cover (Medium up: src/flora.js GroundCover): at Medium it receives no shadow (veg_low itself, not its twin); at High and Ultra it does
   (#642 High looks: received, the tufts round the camera had pulled Filament's LiSPSM warp to the first metres and the trees' shadows beside them went
   faint and soft; those tiers' shadow maps start the warp at 20 m, quality.js SHADOWS nearHint) */
export const COVER = { on: true, ctx: null, recv: { medium: false, high: true, ultra: true } };
const levels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: TREE_ORDER, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world, fl = world?.flora, g = ctx.gfx; if (!fl) throw new Error('no World flora');
    fl.captured = fl.rockCaptured = false; /* (the pictures are this layer's: taken again by the next one, a flight started again in the same World) */
    const rich = fl.q >= 2, names = ['veg_low', 'veg_low_rock', 'octimp_low', 'octimp_low_solid', 'impcap_low', 'impsup_low', ...(rich ? [] : ['tree_far'])], cover = fl.cover.P ? fl.cover : null;
    const ids = await Promise.all(names.map((n) => ctx.material(n))), plain = cover && !COVER.recv[world.qName] ? await ctx.material('veg_low', undefined, { twin: false }) : ids[0];
    /* a plant's form as a mesh (plantModels.js: as it was stored; position, uv, normal: custom0, colour: custom1, wind: custom2) */
    const made = new Map(), mesh = (form) => { let m = made.get(form); if (!m) made.set(form, (m = ctx.mesh(form.mesh()))); return m; }, detail = !!fl.T.near;
    const plants = fl.vars.map((V) => ({ x: V.bC.x, y: V.bC.y, z: V.bC.z, R: V.bR, sway: V.model.sway || 0, stone: V.rock, cast: V.cast, far: mesh(V.far), near: detail ? mesh(V.near) : 0 }));
    const K = new TreesK(fl.grove, cover?.lawn, plants, cover ? cover.forms.map(mesh) : [0, 0, 0], { rich, detail, gx: fl.impGX, gy: fl.impGY, oct: fl.oct, cell: fl.impCell, band: fl.band });
    const pen = new Pen(ctx, K.E, K.p); pen.mats(Object.fromEntries(names.map((n, i) => [n, ids[i]]))); K.cover(plain); fl.cover.drawn = true;
    const blank = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(blank, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 }); K.pic(PIC.blank, blank);
    /* the photos, each once it has loaded: the foliage atlas, the stones' maps (three's flipY: the materials flip v) */
    const img = (k, src, srgb) => ({ k, src, srgb, tex: 0 });
    ctx.flora = { world, fl, K, cover: cover && { get n() { return K.tufts; } }, t0: 0, shade: { tex: 0, src: null, ver: -1, v: null, w: 0, h: 0 }, ms: 0, frames: 0,
      pics: [img(PIC.leaf, () => fl.atlas.tex.image, true), img(PIC.stone, () => fl.rockTex.image, true), img(PIC.stoneN, () => world.detailU.rN.value.image, false)] };
  },
  update(ctx, { camera }) {
    const S = ctx.flora, { fl, K } = S, g = ctx.gfx, t0 = performance.now(); if (ctx.flight?.world?.flora !== fl) return; /* (a new Flora: the next flight's layer) */
    for (const T of S.pics) { const im = T.tex ? null : T.src(); if (im && im.width && im.complete !== false) photo(ctx, T, im); }
    shade(S, ctx); if (!fl.captured && S.pics[0].tex) S.t0 ||= t0;
    const e = camera.matrixWorld.elements, C = fl.cover;
    K.frame({ x: e[12], y: e[13], z: e[14] }, fl.lo, FOG.uTime.value, C.R || 0, ctx.on && shown(fl.group), C.on && COVER.on && COVER.ctx?.on !== false, g.stats().frame, BITS.city); ctx.pen.send();
    if (K.captured && !fl.captured) { fl.captureMs = t0 - S.t0; S.t0 = 0; } fl.captured = K.captured; fl.rockCaptured = K.stones; C.n = K.tufts;
    S.ms += performance.now() - t0; S.frames++;
  },
  dispose(ctx) { ctx.flora?.K.free(); },
});
// (the texture made now, by the flush: uploadImage's GL path needs it, else it takes the canvas bytes path, whose premultiplied round trip darkened the leaves' edges 7%)
function photo(ctx, T, im) { const g = ctx.gfx; T.tex = ctx.texture({ width: im.width, height: im.height, format: T.srgb ? 'srgba8' : 'rgba8', levels: levels(im.width, im.height), webUpload: true }); g.flush(); g.uploadImage(T.tex, im); g.generateMipmaps(T.tex); ctx.flora.K.pic(T.k, T.tex); }
// the terrain's baked sun shadow (World.terrainMat's shadowTex: R of an RGBA8 table), again when it changes
function shade({ world, shade: Z, K }, ctx) {
  const g = ctx.gfx, U = world.terrainMat?.userData.U, tex = U?.shadowTex?.value, im = tex?.image, v = U ? [U.sOrig.value.x, U.sOrig.value.y, U.sSpan.value, U.shadowOn.value] : [0, 0, 1, 0];
  if (im?.data && (tex !== Z.src || tex.version !== Z.ver)) {
    if (!Z.tex || Z.w !== im.width || Z.h !== im.height) { Z.tex = ctx.texture({ width: im.width, height: im.height, format: 'rgba8' }); Z.w = im.width; Z.h = im.height; K.pic(PIC.shade, Z.tex); }
    g.textureData(Z.tex, im.data, { width: im.width, height: im.height }); Z.src = tex; Z.ver = tex.version;
  }
  if (!Z.v || v.some((x, i) => x !== Z.v[i])) { Z.v = v; K.shade(...v); }
}
/* (the ground cover's sub-layer: shown or not, the diagnostics' name; the trees' layer draws it) */
registerLayer({ id: 'world.flora.cover', views: ['flight'], life: 'world', order: TREE_ORDER, bits: BITS.world, create(ctx) { COVER.ctx = ctx; }, dispose(ctx) { if (COVER.ctx === ctx) COVER.ctx = null; } });

// ---- the far canopy (in once its file is)
registerLayer({
  id: CANOPY_ID, views: ['flight'], life: 'world', order: CANOPY_ORDER, bits: BITS.world,
  async create(ctx) { const world = ctx.flight?.world; if (!world?.flora) throw new Error('no World flora'); ctx.canopy = { world, mat: await ctx.material('canopy_low'), of: null, key: '' }; },
  update(ctx, { camera }) {
    const C = ctx.canopy, W = C.world, cp = W.flora?.canopy; if (!cp || cp.gone || (C.of && C.of !== cp)) return;
    if (!C.of) { C.of = cp; cp.hold(); new Pen(ctx, cp.E, cp.p).mats({ canopy_low: C.mat }); }
    const B = W.detailU?.satWB?.value, wb = B ? [B.x * wbK[0], B.y * wbK[1], B.z * wbK[2], B.w] : [1, 1, 1, 1], key = wb.join(); if (key !== C.key) { C.key = key; cp.tint(...wb); } /* (the ground's white balance: World.groundWB) */
    const e = camera.matrixWorld.elements; cp.frame(e[12], e[14], ctx.on && cp.on && shown(cp.group) && !(W.high && W.farGone), cp.group.sink || 0, STEP.on ? 1e9 : 4); ctx.pen.send();
  },
  dispose(ctx) { ctx.canopy?.of?.let(); },
});
