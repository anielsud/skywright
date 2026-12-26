// The vegetation (#642 P4), set up and drawn by C++ (kern/setup.h greens; the trees, their pictures and the grass: kern/trees.h, the far canopy: kern/canopy.h). What is left here is the
// page's: the plants' forms handed over as they were stored, the photos (leaves, stones), the terrain's sun shadow, and Flora.captured (the flight's start waits for the trees' pictures:
// World.waitingOn 'trees').
import { registerLayer, BITS, orderOf3 } from '../layers.js';
import { drawn } from '../stageK.js';
import { noWorld } from '../../worldK.js';
import { putIn } from '../../kernMod.js';
import { PIC } from '../../groveK.js';
import { STEP } from '../../stepClock.js';
import { LATE } from '../../drawOrder.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.flora.group': ['veg_low', { output: 'veg_low_rock', needs: ['rockveg'] }, 'octimp_low', 'octimp_low_solid', { output: 'tree_far', tiers: ['low', 'medium'] }, 'impcap_low', 'impsup_low'],
  'canopy': ['canopy_low'],
  'world.flora.cover': [{ output: 'veg_low', tiers: ['medium', 'high', 'ultra'], twin: false }], /* (#642 Medium content: the ground cover, veg_low itself where it receives no shadow (Medium); High and Ultra draw it with the trees' veg_low twin, already warmed for them (#642 High looks: kern/setup.h greens)) */
};

export const ID = 'world.flora.group', CANOPY_ID = 'canopy';
const TREE_ORDER = orderOf3(100), CANOPY_ORDER = orderOf3(LATE + 0.05); /* (kern/setup.h has them) */
/* the ground cover (Medium up: src/flora.js GroundCover): at Medium it receives no shadow (veg_low itself, not its twin: kern/setup.h); at High and Ultra it does
   (#642 High looks: received, the tufts round the camera had pulled Filament's LiSPSM warp to the first metres and the trees' shadows beside them went
   faint and soft; those tiers' shadow maps start the warp at 20 m, quality.js SHADOWS nearHint) */
export const COVER = { on: true, ctx: null };
const levels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;

// what the C++ is given of a Flora (kern/setup.h Greens, PlantForm; trees.h Plant): its cells, its numbers, each form its plants and its grass have, once
function greens(E, fl) {
  const tmp = (A) => putIn(E, A, E.aalloc), forms = [], no = (f) => { let k = forms.indexOf(f); if (k < 0) k = forms.push(f) - 1; return k; }, near = !!fl.T.near, cover = fl.cover.P ? fl.cover : null;
  const D = new ArrayBuffer(fl.vars.length * 36), f = new Float32Array(D), u = new Uint32Array(D); fl.vars.forEach((V, i) => { f.set([V.bC.x, V.bC.y, V.bC.z, V.bR, V.model.sway || 0], i * 9); u.set([V.rock ? 1 : 0, V.cast ? 1 : 0, no(V.far), near ? no(V.near) : 0], i * 9 + 5); });
  const grass = [0, 1, 2].map((k) => (cover ? no(cover.forms[k]) : -1)), F = forms.flatMap((q) => { const a = q.arrays; return [a.n, a.tris * 3, ...['pos', 'uv', 'nor', 'col', 'wind', 'idx'].map((k) => tmp(a[k])), a.wide ? 1 : 0, ...a.box]; });
  return [fl.grove.p, cover?.lawn.p || 0, fl.vars.length, fl.q >= 2 ? 1 : 0, near ? 1 : 0, fl.impGX, fl.impGY, fl.oct, fl.impCell, fl.band, forms.length, tmp(Float64Array.from(F)), tmp(new Uint8Array(D)), ...grass];
}
drawn(ID, { life: 'world', order: TREE_ORDER, bits: BITS.world,
  of(ctx) { const fl = ctx.flight?.world?.flora; if (!fl) throw new Error('no World flora'); fl.captured = fl.rockCaptured = false; /* (the pictures are this layer's: taken again by the next one, a flight started again in the same World) */ return { E: noWorld().E, a: (E) => greens(E, fl) }; },
  made(ctx, { E, p, line }) {
    const world = ctx.flight.world, fl = world.flora; E.atrim(); fl.cover.drawn = true; const S = (ctx.flora = { world, fl, E, p, t0: 0, tufts: 0, shade: { tex: 0, src: null, ver: -1, v: null, w: 0, h: 0 }, ms: 0, frames: 0 }); S.cover = fl.cover.P ? { get n() { return S.tufts; } } : null;
    /* the photos, each once it has loaded: the foliage atlas, the stones' maps (three's flipY: the materials flip v) */
    const img = (k, src, srgb) => ({ k, src, srgb, tex: 0 }); S.pics = [img(PIC.leaf, () => fl.atlas.tex.image, true), img(PIC.stone, () => fl.rockTex.image, true), img(PIC.stoneN, () => world.detailU.rN.value.image, false)];
    // a frame drawn: whether the pictures of the trees are taken, with the stones; how far the models reach, how many; how much grass there is
    line.done = (o) => { const got = !!o[0]; if (got && !fl.captured) { fl.captureMs = performance.now() - S.t0; S.t0 = 0; } fl.captured = got; fl.rockCaptured = !!o[1]; fl.grove.cut = o[2]; fl.grove.nModels = o[3]; fl.cover.n = S.tufts = o[4]; };
  },
  feed(ctx, V, { camera }) {
    const S = ctx.flora, { fl } = S, t0 = performance.now(); if (ctx.flight?.world?.flora !== fl) return null; /* (a new Flora: the next flight's layer) */
    for (const T of S.pics) { const im = T.tex ? null : T.src(); if (im && im.width && im.complete !== false) photo(ctx, T, im); }
    shade(S, ctx); if (!fl.captured && S.pics[0].tex) S.t0 ||= t0; V = ctx.C.line.v;
    const e = camera.matrixWorld.elements, C = fl.cover; V[0] = e[12]; V[1] = e[13]; V[2] = e[14]; V[3] = fl.lo; V[4] = ctx.flight.world.t; V[5] = C.R || 0; V[6] = C.on && COVER.on && COVER.ctx?.on !== false ? 1 : 0; V[7] = ctx.gfx.stats().frame; V[8] = BITS.city; /* (the camera; how far the models may reach; the wind's clock; how far the grass does, and whether it is seen; the renderer's last frame; the atlas's layer) */
    S.ms += performance.now() - t0; S.frames++; return ctx.on && shown(fl.group);
  } });
// (the texture made now, by the flush: uploadImage's GL path needs it, else it takes the canvas bytes path, whose premultiplied round trip darkened the leaves' edges 7%)
function photo(ctx, T, im) { const g = ctx.gfx; T.tex = ctx.texture({ width: im.width, height: im.height, format: T.srgb ? 'srgba8' : 'rgba8', levels: levels(im.width, im.height), webUpload: true }); g.flush(); g.uploadImage(T.tex, im); if (Math.max(im.width, im.height) > 1) g.generateMipmaps(T.tex); ctx.flora.E.foPic(ctx.flora.p, T.k, T.tex); }
// the terrain's baked sun shadow (World.terrainMat's shadowTex: R of an RGBA8 table), again when it changes
function shade({ world, shade: Z, E, p }, ctx) {
  const g = ctx.gfx, U = world.terrainMat?.userData.U, tex = U?.shadowTex?.value, im = tex?.image, v = U ? [U.sOrig.value.x, U.sOrig.value.y, U.sSpan.value, U.shadowOn.value] : [0, 0, 1, 0];
  if (im?.data && (tex !== Z.src || tex.version !== Z.ver)) {
    if (!Z.tex || Z.w !== im.width || Z.h !== im.height) { Z.tex = ctx.texture({ width: im.width, height: im.height, format: 'rgba8' }); Z.w = im.width; Z.h = im.height; E.foPic(p, PIC.shade, Z.tex); }
    g.textureData(Z.tex, im.data, { width: im.width, height: im.height }); Z.src = tex; Z.ver = tex.version;
  }
  if (!Z.v || v.some((x, i) => x !== Z.v[i])) { Z.v = v; E.foShade(p, ...v); }
}
/* (the ground cover's sub-layer: shown or not, the diagnostics' name; the trees' layer draws it) */
registerLayer({ id: 'world.flora.cover', views: ['flight'], life: 'world', order: TREE_ORDER, bits: BITS.world, create(ctx) { COVER.ctx = ctx; }, dispose(ctx) { if (COVER.ctx === ctx) COVER.ctx = null; } });

// ---- the far canopy (in once its file is)
drawn(CANOPY_ID, { life: 'world', order: CANOPY_ORDER, bits: BITS.world,
  of(ctx) { const W = ctx.flight?.world; if (!W?.flora) throw new Error('no World flora'); const cp = W.flora.canopy; return cp && !cp.gone ? { E: cp.E, a: [cp.p] } : null; },
  made(ctx) { ctx.canopy = ctx.flight.world.flora.canopy; ctx.canopy.hold(); }, over(ctx) { ctx.canopy.let(); ctx.canopy = null; },
  feed(ctx, V, { camera }) { // (the camera; how far into the ground (m); meshes made in it; the ground's white balance, if it has one, as the light is drawn: kern/show.h)
    const W = ctx.flight.world, cp = ctx.canopy, e = camera.matrixWorld.elements, wb = W.detailU?.satWB?.value; if (cp.gone || W.flora?.canopy !== cp) return null; V[0] = e[12]; V[1] = e[14]; V[2] = cp.group.sink || 0; V[3] = STEP.on ? 1e9 : 4; if (wb) { V[4] = wb.x; V[5] = wb.y; V[6] = wb.z; V[7] = wb.w; } V[8] = wb ? 1 : 0; return ctx.on && cp.on && shown(cp.group) && !(W.high && W.farGone);
  } });
