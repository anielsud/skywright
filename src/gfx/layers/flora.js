// The vegetation (#642 P4): src/flora.js's trees, shrubs, logs and rocks, their octahedral impostors (the atlas pictured
// here, by the core), the grass, and src/farCanopy.js's far canopy.
//   what there is to draw   kept in compiled code (kern/grove.h, src/groveK.js): this layer asks it each frame for what has changed and sends
//     that on as it is: the renderer's own records and blocks (instanceBlocksRaw), nothing rewritten on the way
//   world.flora.group  a drawable a variant and detail (veg_low, veg_low_rock), its trees in blocks round the camera where there are many
//     (High, Ultra). The impostors: within 700 m a drawable a 550 m square and form (octimp_low, the alpha-tested star, to 400 m, and
//     octimp_low_solid, the solid star; High and Ultra one form, alpha-tested), past that one a chunk of 6 x 6 cells (or a far block of 18 x 18),
//     a block a cell
//   canopy             one drawable per made block (canopy_low), shown as FarCanopy shows its block
// The impostor atlas: two offscreen views (albedo into an sRGB target, normals into an RGBA8 one) of the same capture
// drawables with the same orthographic camera, the material (impcap_low) switching on
// the per-view global slot 3; mipmaps generated after each; then the support table (impsup_low, a full-screen pass, the
// next frame). Their drawables are on a bit of their own (CAP_BIT, below). Then Flora.captured is set (the
// flight's start waits for it: World.waitingOn 'trees') and the capture's objects go.
// Per frame: the wind's time (FOG.uTime) and the hand-off distance per material instance, the
// terrain's sun shadow (re-uploaded when its texture changes). The frame-wide values (sun, sky light, envLite, fog,
// exposure) are the core's global slots (frameGlobals.js; the materials are SG_GLOBALS 1). Draw order (TREE_ORDER): after the ground and the
// buildings, which reject their fragments by depth first (a shader with discard can't write early depth itself), before the sky; the canopy's LATE + 0.05.
import { wbK } from '../../airK.js';
import { registerLayer, ORDER, BITS, orderOf3 } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { MOST, BLOCKS } from '../../groveK.js';
import { FOG } from '../../shaders.js';
import { STEP } from '../../stepClock.js';
import { LOW_ANISO } from '../../aniso.js';
import { LATE } from '../../drawOrder.js';
import { RISE } from '../../farCanopy.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.flora.group': ['veg_low', { output: 'veg_low_rock', needs: ['rockveg'] }, 'octimp_low', 'octimp_low_solid', { output: 'tree_far', tiers: ['low', 'medium'] }, 'impcap_low', 'impsup_low'],
  'canopy': ['canopy_low'],
  'world.flora.cover': [{ output: 'veg_low', tiers: ['medium', 'high', 'ultra'], twin: false }], /* (#642 Medium content: the ground cover, veg_low itself where it receives no shadow (Medium); High and Ultra draw it with the trees' veg_low twin, already warmed for them (#642 High looks: COVER.recv, cover())) */
};

export const ID = 'world.flora.group', CANOPY_ID = 'canopy';
const TREE_ORDER = orderOf3(100), CANOPY_ORDER = orderOf3(LATE + 0.05); /* (farCanopy.js CANOPY_ORDER) */
const IMP_K = 8, MID_D = 700, MID_K = 1.2, SOLID_D = 400; /* (an impostor is a tight star of IMP_K spokes round the tree as its captured view shows it; solid (no discard: early depth kept, Adreno's LRZ) past SOLID_D; past MID_D (kern/grove.h) a 4-spoke diamond, its spokes MID_K longer, #543, #566) */
const TRI_D = 2500; /* (m: from here a tree is a triangle: under 6 pixels tall on the tablet) */
const VT = 3, IT = 2; /* (texels a record: veg_low, octimp_low) */
/* (#642 High, Ultra) the far trees keep their picture: every stand-in is the alpha-tested one (the captured view, its leaves
   and gaps), near and in the far chunks. The solid forms are Low's and Medium's, for the tablet: from SOLID_D a leafy tree is a
   dark cone there, and with the full models ending at 380 m the change to it was plain to see */
const RICH = (fl) => fl.q >= 2;
/* (the capture's passes: no bit of its own (all 8 are taken, layers.js BITS). Its views see only what is in their own small
   orthographic box (40 x 32 x 10 m at most), so what matters is a bit no clip-space or camera-following drawable has (the
   offscreen bits have the sky's and clouds' bake quads, written straight to the screen; world has the sky dome round
   whatever camera draws it), and a place no other drawable on that bit reaches: the city stats bit (the buildings: world-
   space boxes, culled) 5 km under sea level. The screen's view draws that bit too, so it could see them there (under the
   ground, and only for the 3 frames of the capture, behind the loading screen: the flight's start waits for it, World.
   waitingOn); the city's draw counts take them for those frames. The core draws camera-relative, so the depth makes no
   difference to the atlas. (#642 P4 first found "5 km down: nothing drawn": the capture's steps running ahead of a frame
   the core skipped, see capture(), not the depth.) */
const CAP_BIT = BITS.city, CAP_Y = -5000, CAP_AT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, CAP_Y, 0, 1];
const ANISO = SAMPLER.make({ min: 'linearMipLinear', anisotropy: LOW_ANISO }), REPEAT = SAMPLER.make({ min: 'linearMipLinear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: LOW_ANISO });
const MIPS = SAMPLER.make({ min: 'linearMipLinear' }), NEAREST = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
const levels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: TREE_ORDER, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world, fl = world?.flora, g = ctx.gfx;
    if (!fl) throw new Error('no World flora');
    /* (#642 readiness: the impostor atlas is this layer's (S.atlas, its textures destroyed with the layer), the flag that
       it was captured the World's Flora's: a flight started again in the same World (a restart after a crash, a vehicle
       switch) found it set, captured nothing and drew no impostor, every tree past the near models missing. Captured again
       by each flight's layer) */
    fl.captured = false; fl.grove.fresh(); fl.cover.fresh(); /* (and everything sent again) */
    const names = ['veg_low', 'veg_low_rock', 'octimp_low', 'octimp_low_solid', 'impcap_low', 'impsup_low', ...(RICH(fl) ? [] : ['tree_far'])];
    const mats = Object.fromEntries(names.map((n, i) => [n, i]));
    (await Promise.all(names.map((n) => ctx.material(n)))).forEach((m, i) => (mats[names[i]] = m));
    const S = (ctx.flora = { hide: null, /* (a debugging aid: { models, near, chunks } hidden) */ world, fl, mats, models: new Map(), chunks: new Map(), near: new Map(), pool: [], place: null, cut: NaN, mis: new Set(), ms: 0, frames: 0, uploads: 0, bytes: 0, cap: null, captureMs: 0 });
    // textures: the foliage atlas (sRGB, mipmapped, filled when its picture has loaded), the rock maps (three's flipY: the
    // materials flip v), the terrain's sun shadow (a 193 x 193 RGBA8 DataTexture, R used)
    const img = (src, srgb) => ({ src, tex: 0, srgb, done: false });
    S.leaf = img(() => fl.atlas.tex.image, true); S.rockD = img(() => fl.rockTex.image, true); S.rockN = img(() => world.detailU.rN.value.image, false);
    for (const T of [S.leaf, S.rockD, S.rockN]) T.make = (im) => { T.tex = ctx.texture({ width: im.width, height: im.height, format: T.srgb ? 'srgba8' : 'rgba8', levels: levels(im.width, im.height), webUpload: true }); g.flush(); /* (the texture made now: uploadImage's GL path needs it, else it takes the canvas bytes path, whose premultiplied round trip darkened the leaves' edges 7%) */ T.path = g.uploadImage(T.tex, im); g.generateMipmaps(T.tex); T.done = true; };
    S.tsh = { tex: 0, src: null, ver: -1 };
    S.dummy = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(S.dummy, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 });
    // the impostor meshes: the star (IMP_K + 1 vertices numbered in x, a fan round vertex IMP_K) and the 4-spoke diamond
    // (its spokes lengthened by MID_K in y)
    const fan = (y, step) => { const p = new Float32Array((IMP_K + 1) * 3), ix = []; for (let k = 0; k <= IMP_K; k++) { p[k * 3] = k; p[k * 3 + 1] = y; } for (let k = 0; k < IMP_K; k += step) ix.push(IMP_K, k, (k + step) % IMP_K);
      return ctx.mesh({ vertexCount: IMP_K + 1, indexCount: ix.length, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [p], indices: new Uint16Array(ix) }); };
    S.star = fan(1, 1); S.diamond = fan(MID_K, 2);
    /* (Low, Medium) a far block's tree: the diamond, then past TRI_D one triangle (gfx/materials/tree_far.mat): an index range each */
    { const p = new Float32Array((IMP_K + 4) * 3), ix = []; for (let k = 0; k <= IMP_K; k++) { p[k * 3] = k; p[k * 3 + 1] = MID_K; } p.set([0, 1, 0, 1, -1, 0, -1, -1, 0], (IMP_K + 1) * 3);
      for (let k = 0; k < IMP_K; k += 2) ix.push(IMP_K, k, (k + 2) % IMP_K); ix.push(IMP_K + 1, IMP_K + 3, IMP_K + 2);
      S.far = ctx.mesh({ vertexCount: IMP_K + 4, indexCount: ix.length, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [p], indices: new Uint16Array(ix) }); }
    // the impostors' per-variant table (cell x, cell y, bounding radius, centre height)
    const nv = fl.vars.length, uv = new Float32Array(nv * 4); fl.vars.forEach((V, k) => uv.set([k % fl.impGX, Math.floor(k / fl.impGX), V.bR, V.bC.y], k * 4));
    S.impVar = ctx.texture({ width: nv, height: 1, format: 'rgba32f' }); g.textureData(S.impVar, uv, { width: nv, height: 1 });
    S.gmesh = new Map(); /* (a variant's model as a core mesh: the near draw and the capture share it) */
    if (fl.cover?.P) S.mats.cover = await ctx.material('veg_low', undefined, { twin: false }); /* (#642 Medium content: the ground cover's, Medium up: veg_low itself, cover()) */
  },

  update(ctx, { camera }) {
    const S = ctx.flora, g = ctx.gfx, fl = S.fl, t0 = performance.now();
    if (ctx.flight?.world?.flora !== fl) return; /* (a new Flora: the next flight's layer) */
    for (const T of [S.leaf, S.rockD, S.rockN]) { const im = T.src(); if (!T.done && im && im.width && (im.complete !== false)) T.make(im); }
    tshadow(S, ctx);
    if (!fl.captured && S.leaf.done) capture(S, ctx);
    else if (S.cap) capture(S, ctx);
    else if (fl.captured && !fl.rockCaptured && S.rockD.done) { fl.captured = false; capture(S, ctx); } /* (the rocks' map arrived late: again) */
    const on = ctx.on && shown(fl.group), D = (S.visD = []), V1 = (S.visV = []); /* (every drawable's visibility, sent each frame in one record: absolute state, LAYERS.md, so Layers.show showing all of them is undone the next frame) */
    const G = fl.grove, e = camera.matrixWorld.elements, eye = { x: e[12], y: e[13], z: e[14] }; G.look(eye, fl.lo);
    models(S, ctx, on, D, V1);
    if (fl.cover.P && S.leaf.done) cover(S, ctx, on, D, V1); /* (#642 Medium content: the ground cover, Medium up) */
    /* ---- the impostors (only once the atlas is in) */
    if (fl.captured && S.atlas) { stands(S, ctx, on, eye, D, V1); chunks(S, ctx, on, eye, D, V1); }
    else { for (const P of [...S.near.values(), ...S.pool]) for (const st of P.forms) { D.push(st.d); V1.push(false); } for (const st of S.chunks.values()) for (const u of st.subs) { D.push(u.d); V1.push(false); } } /* (a capture again: hidden meanwhile) */
    if (D.length) g.visibility(D, V1);
    S.ms += performance.now() - t0; S.frames++;
  },
  dispose(ctx) { const S = ctx.flora; if (S?.cap) dropCapture(S, ctx.gfx); },
});

const own = (ctx, kind, id) => { const L = ctx.own[kind], i = L.indexOf(id); if (i >= 0) L.splice(i, 1); };
// room for n records in a drawable's set (st: d, mi, inst, cap, n): made bigger when it's short
function fit(ctx, st, n, texels, spare = 1.3) {
  if (n <= st.cap) return; const g = ctx.gfx; if (st.inst) { g.destroyInstances(st.inst); own(ctx, 'instances', st.inst); }
  st.cap = Math.min(MOST, Math.max(64, Math.ceil(n * spare))); st.inst = ctx.instances({ drawable: st.d, mi: st.mi, capacity: st.cap, texels, count: 0 }); st.n = 0;
}
// its records now (part: groveK.js: { n, rec, nb, blocks }), the blocks first: the core keeps the records from then on
function fill(S, ctx, st, part, box, texels) {
  const g = ctx.gfx; fit(ctx, st, part.n, texels); if (part.nb) g.instanceBlocksRaw(st.inst, part.blocks, part.nb);
  g.instanceData(st.inst, 0, part.n, texels, part.rec); if (part.n !== st.n) { g.instanceCount(st.inst, part.n); st.n = part.n; } g.instanceBounds(st.inst, box); S.uploads++; S.bytes += part.n * texels * 16;
}
// ---- the models: a set a variant and detail (near: the detailed one, which casts the sun's shadow where the flight has it; none at Low)
function models(S, ctx, on, D, V1) {
  const g = ctx.gfx, fl = S.fl, L = fl.grove.models();
  if (L) for (const d of L) {
    if (d.b && !fl.T.near) continue; const V = fl.vars[d.a], k = d.a * 2 + d.b; let st = S.models.get(k);
    if (!st) { const mi = mkMi(S, ctx, V.rock ? S.mats.veg_low_rock : S.mats.veg_low, V.rock ? 'rock' : 'leaf'); S.models.set(k, (st = { mi, sway: V.model.sway || 0, d: ctx.drawable({ mesh: vegMesh(S, ctx, d.b ? V.near : V.far), mi, order: TREE_ORDER, cast: !!d.b && !!V.cast }), inst: 0, cap: 0, n: 0 })); }
    if (d.n) fill(S, ctx, st, d, d.box, VT); else if (st.n) { g.instanceCount(st.inst, 0); st.n = 0; }
  }
  for (const st of S.models.values()) { D.push(st.d); V1.push(on && st.n > 0 && !S.hide?.models); if (st.n) g.setParam(st.mi, 'wind', 'float4', [FOG.uTime.value, st.sway, fl.reach, fl.band]); }
}

/* ---- the ground cover (#642 Medium content; src/flora.js GroundCover, Medium up: none at Low): its three
   sets (grass tufts in clumps, meadow flowers or desert scrub, ferns under the trees), drawn with veg_low as the trees' plain models are (the
   foliage atlas, alpha-tested, lit as the ground, the light through the leaves, the wind's flutter, its shadow twin where the flight has
   shadows). A 16 m cell's records sit in pages of the sets' buffers (kern/grove.h Lawn), sent once as it's made; what's drawn is the pages
   within reach, a block each, so that crossing a cell sends the new row's records and the blocks. veg_low's hand-off fades a tuft out between
   0.72 R and R. Its tufts' own geometry: the crossed cards with white vertex colour and a wind weight by height. At Medium it receives no
   shadow (veg_low itself, not its twin); at High and Ultra it does (COVER.recv, #642 High looks: received, the tufts
   round the camera had pulled Filament's LiSPSM warp to the first metres and the trees' shadows beside them went faint and soft;
   those tiers' shadow maps start the warp at 20 m, quality.js SHADOWS nearHint) */
export const COVER = { on: true, ctx: null, recv: { medium: false, high: true, ultra: true } }; const COVER_WIND = 0.4;
function coverMesh(S, ctx, geo) {
  let m = S.gmesh.get(geo); if (m) return m;
  const A = geo.attributes, n = A.position.count, P = A.position.array, col = new Float32Array(n * 3).fill(1), wind = new Float32Array(n);
  for (let v = 0; v < n; v++) wind[v] = COVER_WIND * Math.max(0, P[v * 3 + 1]);
  const idx = geo.index ? geo.index.array : Uint16Array.from({ length: n }, (_, i) => i), bb = geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox);
  m = ctx.mesh({ vertexCount: n, indexCount: idx.length, indexType: 'u16',
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, stride: 8 }, { slot: 'custom0', type: 'f32x3', buffer: 2, stride: 12 }, { slot: 'custom1', type: 'f32x3', buffer: 3, stride: 12 }, { slot: 'custom2', type: 'f32x1', buffer: 4, stride: 4 }],
    buffers: [new Float32Array(P), new Float32Array(A.uv.array), new Float32Array(A.normal.array), col, wind], indices: Uint16Array.from(idx),
    aabb: { center: [(bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2], half: [(bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2, (bb.max.z - bb.min.z) / 2] } });
  S.gmesh.set(geo, m); return m;
}
function cover(S, ctx, on, D, V1) {
  const g = ctx.gfx, C = S.fl.cover, W = [FOG.uTime.value, 1, C.R, C.R * 0.28], T = (S.cover ||= { sets: C.geos.map((geo) => ({ mesh: coverMesh(S, ctx, geo), subs: [], n: 0, tri: geo.index.count / 3 })), n: 0, tris: 0 });
  const one = new Float32Array(8); new Uint32Array(one.buffer)[1] = 1; /* (a block of one record: sent first, it has the core keep the set's records) */
  for (const q of C.sends) { const st = T.sets[q.kind], w = C.lawn.size[q.kind], per = C.subs[q.kind], k = Math.floor(q.page / per); if (k >= 12) continue;
    while (st.subs.length <= k) { const mi = mkMi(S, ctx, COVER.recv[S.world.qName] ? S.mats.veg_low : S.mats.cover, 'leaf'), u = { mi, d: ctx.drawable({ mesh: st.mesh, mi, order: TREE_ORDER }), inst: 0, cap: 0, n: 0, nb: 0 }; fit(ctx, u, per * w, VT, 1); g.instanceBlocksRaw(u.inst, one, 1); g.instanceCount(u.inst, per * w); st.subs.push(u); }
    g.instanceData(st.subs[k].inst, (q.page % per) * w, q.n, VT, q.rec, q.from * VT * 4); S.uploads++; S.bytes += q.n * VT * 16; }
  C.sends.length = 0;
  if (C.lawn.dirty) { T.sets.forEach((st, k) => { const B = C.lawn.blocks(k); st.n = B.n; st.subs.forEach((u, s) => { const b = B.subs[s]; u.nb = b ? b.nb : 0; if (u.nb) { g.instanceBlocksRaw(u.inst, b.blocks, b.nb); g.instanceBounds(u.inst, B.box); } }); }); T.n = C.n = T.sets.reduce((t, st) => t + st.n, 0); T.tris = T.sets.reduce((t, st) => t + st.n * st.tri, 0); }
  const vis = on && C.on && COVER.on && COVER.ctx?.on !== false;
  for (const st of T.sets) for (const u of st.subs) { D.push(u.d); V1.push(vis && u.nb > 0); if (vis && u.nb) g.setParam(u.mi, 'wind', 'float4', W); }
}
/* (its sub-layer: shown or not, parity.py and the diagnostics' name; the flora layer draws it) */
registerLayer({ id: 'world.flora.cover', views: ['flight'], life: 'world', order: TREE_ORDER, bits: BITS.world, create(ctx) { COVER.ctx = ctx; }, dispose(ctx) { if (COVER.ctx === ctx) COVER.ctx = null; } });

// ---- material instances: one per drawable (an instanced drawable needs its own); every sampler bound
function mkMi(S, ctx, mat, kind) {
  const g = ctx.gfx, mi = ctx.instance(mat), fl = S.fl;
  if (kind === 'leaf' || kind === 'rock') {
    const T = kind === 'leaf' ? S.leaf : S.rockD;
    if (T.tex) g.setTexture(mi, 'map', T.tex, kind === 'leaf' ? ANISO : REPEAT); else { g.setTexture(mi, 'map', S.dummy); (S.lateTex ||= []).push([mi, kind]); }
    if (kind === 'rock' && S.rockN.tex) g.setTexture(mi, 'normalMap', S.rockN.tex, REPEAT); else { g.setTexture(mi, 'normalMap', S.dummy); if (kind === 'rock') (S.lateTex ||= []).push([mi, 'rockN']); } /* (leaves read no normal map: the core binds no dummy itself) */
    g.setParam(mi, 'transl', 'float', kind === 'leaf' ? 1 : 0); g.setParam(mi, 'rough', 'float2', [kind === 'leaf' ? 0.78 : 0.95, 0]);
  } else { /* (an impostor form: the atlas, support table, variant table) */
    g.setTexture(mi, 'map', S.atlas.a, MIPS); if (kind !== 'far') g.setTexture(mi, 'tImpN', S.atlas.n, MIPS); else g.setTexture(mi, 'sgInstances', S.dummy); /* (its slot known to the core before a drawable with trees is given it: DRAWABLE_SET_MI) */ g.setTexture(mi, 'tSup', S.atlas.sup, NEAREST); g.setTexture(mi, 'impVar', S.impVar, NEAREST);
    g.setParam(mi, 'dims', 'float2', [fl.impGX * fl.oct, fl.impGY * fl.oct]); g.setParam(mi, 'transl', 'float', 0.7); g.setParam(mi, 'views', 'float', fl.oct); if (kind !== 'far') g.setParam(mi, 'rough', 'float2', [0.85, 0]);
  }
  if (S.tsh.tex) g.setTexture(mi, 'tShadow', S.tsh.tex, SAMPLER.make()); else { g.setTexture(mi, 'tShadow', S.dummy); (S.lateTex ||= []).push([mi, 'tsh']); }
  g.setParam(mi, 'tsh', 'float4', S.tshV || [0, 0, 1, 0]);
  S.mis.add(mi);
  return mi;
}
// the terrain's baked sun shadow (World.terrainMat's shadowTex), again when it changes
function tshadow(S, ctx) {
  const g = ctx.gfx, U = S.world.terrainMat?.userData.U;
  const tex = U?.shadowTex?.value, v = U ? [U.sOrig.value.x, U.sOrig.value.y, U.sSpan.value, U.shadowOn.value] : [0, 0, 1, 0];
  if (tex?.image?.data && (tex !== S.tsh.src || tex.version !== S.tsh.ver)) {
    const im = tex.image;
    if (!S.tsh.tex || S.tsh.w !== im.width || S.tsh.h !== im.height) { S.tsh.tex = ctx.texture({ width: im.width, height: im.height, format: 'rgba8' }); S.tsh.w = im.width; S.tsh.h = im.height; for (const mi of S.mis) g.setTexture(mi, 'tShadow', S.tsh.tex, SAMPLER.make()); }
    g.textureData(S.tsh.tex, im.data, { width: im.width, height: im.height }); S.tsh.src = tex; S.tsh.ver = tex.version;
  }
  if (S.lateTex?.length) S.lateTex = S.lateTex.filter(([mi, k]) => {
    const T = k === 'leaf' ? S.leaf : k === 'rock' ? S.rockD : k === 'rockN' ? S.rockN : S.tsh; if (!T.tex) return true;
    g.setTexture(mi, k === 'tsh' ? 'tShadow' : k === 'rockN' ? 'normalMap' : 'map', T.tex, k === 'leaf' ? ANISO : k === 'tsh' ? SAMPLER.make() : REPEAT); return false; });
  if (!S.tshV || v.some((x, i) => x !== S.tshV[i])) { S.tshV = v; for (const mi of S.mis) ctx.gfx.setParam(mi, 'tsh', 'float4', v); }
}

// ---- a variant's model as a core mesh: position, uv, normal (custom0), color (custom1), wind (custom2), separate buffers
function vegMesh(S, ctx, geo) {
  let m = S.gmesh.get(geo); if (m) return m;
  const A = geo.attributes, n = A.position.count, f = (a) => (a.array instanceof Float32Array ? a.array : new Float32Array(a.array));
  const idx = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i), u32 = n > 65535 || idx instanceof Uint32Array;
  const bb = geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox);
  m = ctx.mesh({ vertexCount: n, indexCount: idx.length, indexType: u32 ? 'u32' : 'u16',
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, stride: 8 }, { slot: 'custom0', type: 'f32x3', buffer: 2, stride: 12 }, { slot: 'custom1', type: 'f32x3', buffer: 3, stride: 12 }, { slot: 'custom2', type: 'f32x1', buffer: 4, stride: 4 }],
    buffers: [f(A.position), f(A.uv), f(A.normal), f(A.color), f(A.wind)], indices: u32 ? Uint32Array.from(idx) : Uint16Array.from(idx),
    aabb: { center: [(bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2], half: [(bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2, (bb.max.z - bb.min.z) / 2] } });
  S.gmesh.set(geo, m); return m;
}
// ---- the impostors within MID_D: a drawable a square and form, each shown while its band of distances reaches the square
function stands(S, ctx, on, eye, D, V1) {
  const g = ctx.gfx, fl = S.fl, L = fl.grove.stands();
  if (L) {
    const was = S.near; S.near = new Map(); for (const d of L) { const k = `${d.a},${d.b},${d.c}`, P = was.get(k); if (P) { S.near.set(k, P); was.delete(k); } } S.pool.push(...was.values());
    for (const d of L) {
      const k = `${d.a},${d.b},${d.c}`; let P = S.near.get(k);
      if (!P) S.near.set(k, (P = S.pool.pop() || { forms: (RICH(fl) ? [[S.mats.octimp_low, 0, MID_D]] : [[S.mats.octimp_low, 0, SOLID_D], [S.mats.octimp_low_solid, SOLID_D, MID_D]]).map(([mat, a, b]) => { const mi = mkMi(S, ctx, mat, 'imp'); return { mi, range: [a, b], cut: NaN, d: ctx.drawable({ mesh: S.star, mi, order: TREE_ORDER }), inst: 0, cap: 0, n: 0 }; }) }));
      P.box = d.box; for (const st of P.forms) fill(S, ctx, st, d, d.box, IT);
    }
  }
  const lo = fl.reach, vis = on && !S.hide?.near, at = [eye.x, eye.y, eye.z];
  for (const P of S.near.values()) {
    let a2 = 0, b2 = 0; for (let k = 0; k < 3; k++) { const d = Math.abs(at[k] - P.box.center[k]), h = P.box.half[k]; a2 += Math.max(0, d - h) ** 2; b2 += (d + h) ** 2; } /* (the camera to the box: nearest and farthest) */
    for (const st of P.forms) { const [a, b] = st.range; D.push(st.d); V1.push(vis && a2 < b * b && b2 >= a * a); if (st.cut !== lo) { st.cut = lo; g.setParam(st.mi, 'imp', 'float4', [lo, fl.band, a, b]); } }
  }
  for (const P of S.pool) for (const st of P.forms) { D.push(st.d); V1.push(false); }
}
// ---- past it: a drawable a chunk (more where it has over MOST), the changed ones sent nearest first, about 3 MB and 2 ms a frame
function chunks(S, ctx, on, eye, D, V1) {
  const g = ctx.gfx, fl = S.fl, G = fl.grove, rich = RICH(fl), t0 = performance.now(); let sent = 0;
  const set = (k) => { const st = S.chunks.get(k); if (!st) return; const L = G.lumpIs(k); st.on = L.on; st.subs.forEach((u, s) => { const n = Math.max(0, Math.min(u.has, L.n - s * MOST)); if (n !== u.n) { g.instanceCount(u.inst, n); u.n = n; } }); };
  const drop = () => { for (const k of G.gone()) { const st = S.chunks.get(k); if (st) { dropChunk(S, ctx, st); S.chunks.delete(k); } } };
  while (sent < 3e6 && (STEP.on || !sent || performance.now() - t0 < 2)) {
    const c = G.lump(); if (!c) break; const d = c.d; drop(); let st = S.chunks.get(c.k); if (!st) S.chunks.set(c.k, (st = { subs: [], on: false })); const np = Math.ceil(d.n / MOST), far = !rich && c.k >= BLOCKS; st.box = far ? d.box : null;
    while (st.subs.length < np) { const mi = mkMi(S, ctx, rich ? S.mats.octimp_low : S.mats.octimp_low_solid, 'imp'); st.subs.push({ mi, tri: 0, other: 0, d: ctx.drawable({ mesh: rich ? S.star : far ? S.far : S.diamond, mi, order: TREE_ORDER, ...(far ? { offset: 0, count: 12 } : {}) }), inst: 0, cap: 0, n: 0, has: 0, cut: NaN }); }
    st.subs.forEach((u, s) => { const p = d.part(s); u.has = p.n; if (p.n) fill(S, ctx, u, p, d.box, IT); }); sent += d.n * IT * 16; set(c.k);
  }
  drop(); const P = S.place; if (!P || (eye.x - P.x) ** 2 + (eye.y - P.y) ** 2 + (eye.z - P.z) ** 2 > 400) { S.place = eye; for (const k of G.place()) set(k); }
  const lo = fl.reach, vis = on && !S.hide?.chunks;
  for (const st of S.chunks.values()) if (st.box) { /* (a far block: triangles once all of it is past TRI_D, 100 m either way) */
    const c = st.box.center, h = st.box.half, gap = Math.hypot(Math.max(0, Math.abs(eye.x - c[0]) - h[0]), Math.max(0, Math.abs(eye.y - c[1]) - h[1]), Math.max(0, Math.abs(eye.z - c[2]) - h[2])), tri = gap > TRI_D + (st.subs[0]?.tri ? -100 : 100) ? 1 : 0;
    for (const u of st.subs) if (tri !== u.tri && u.inst) { /* (mi: the one it is drawn with, other: its other form's, once it has been) */
      const mi = u.other || mkMi(S, ctx, S.mats.tree_far, 'far'); u.other = u.mi; u.mi = mi; u.tri = tri; g.setMaterial(u.d, mi); g.drawRange(u.d, tri ? 12 : 0, tri ? 3 : 12); u.cut = NaN; }
  }
  for (const st of S.chunks.values()) for (const u of st.subs) { D.push(u.d); V1.push(vis && st.on && u.n > 0); if (u.cut !== lo) { u.cut = lo; g.setParam(u.mi, 'imp', 'float4', [lo, fl.band, MID_D, 1e9]); } }
}
// a chunk gone: its instances, drawable and material instance, users first
function dropChunk(S, ctx, st) { const g = ctx.gfx; for (const u of st.subs) { if (u.inst) { g.destroyInstances(u.inst); own(ctx, 'instances', u.inst); } g.destroyDrawable(u.d); own(ctx, 'drawable', u.d); for (const m of [u.mi, u.other]) if (m) { g.destroyInstance(m); own(ctx, 'mi', m); S.mis.delete(m); } } }

// ---- the impostor atlas, over three frames: the two capture views, then the support table, then done
function capture(S, ctx) {
  const g = ctx.gfx, fl = S.fl, C = S.cap;
  if (!C) {
    const t0 = performance.now(), Wt = fl.impW, Ht = fl.impH, N = fl.oct, gx = fl.impGX, gy = fl.impGY, NV = fl.vars.length, lv = levels(Wt, Ht);
    if (!S.atlas) S.atlas = { a: ctx.texture({ width: Wt, height: Ht, format: 'srgba8', levels: lv, target: true }), n: ctx.texture({ width: Wt, height: Ht, format: 'rgba8', levels: lv, target: true }),
      sup: ctx.texture({ width: IMP_K, height: NV * N * N, format: 'rgba8', target: true }) };
    const rockReady = S.rockD.done, c = (S.cap = { step: 0, t0, rockReady, own: { d: [], mi: [], inst: [] } });
    c.depth = g.createTexture({ width: Wt, height: Ht, format: 'depth24', target: true });
    c.tA = g.createTarget({ color: S.atlas.a, depth: c.depth }); c.tN = g.createTarget({ color: S.atlas.n, depth: c.depth });
    c.vA = g.createView({ target: c.tA, mipmaps: true }); c.vN = g.createView({ target: c.tN, mipmaps: true });
    // three's OrthographicCamera(0, gx N 2, gy N 2, 0, 0.01, 10) at the origin looking down -z; cleared as three's
    // setClearColor(0x2a3a22, 0) clears (with premultiplied alpha: rgb x 0)
    const r = gx * N * 2, t = gy * N * 2, n0 = 0.01, f0 = 10, proj = [2 / r, 0, 0, 0, 0, 2 / t, 0, 0, 0, 0, -2 / (f0 - n0), 0, -1, -1, -(f0 + n0) / (f0 - n0), 1], I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    I[13] = CAP_Y;
    [c.vA, c.vN].forEach((v, i) => { g.viewLayers(CAP_BIT, v); g.clear([0, 0, 0, 0], v); g.camera(I, proj, n0, f0, v); g.globals({ viewParams: [i, 0, 0, 0] }, v); });
    // every view of every variant an instance (its matrix: the view's tile, 1 / radius, the view's rotation, the
    // bounding centre to the origin)
    const lin = (s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4), stone = [0x8a, 0x85, 0x80].map((x) => lin(x / 255));
    fl.vars.forEach((V, i) => {
      const bx = (i % gx) * N, by = Math.floor(i / gx) * N, Rb = V.bR, rec = new Float32Array(N * N * 16);
      for (let fi = 0; fi < N; fi++) for (let fj = 0; fj < N; fj++) rec.set(capMatrix(fi / (N - 1) * 2 - 1, fj / (N - 1) * 2 - 1, (bx + fi) * 2 + 1, (by + fj) * 2 + 1, Rb, V.bC), (fi * N + fj) * 16);
      const mi = g.createInstance(S.mats.impcap_low); c.own.mi.push(mi);
      if (V.rock) { if (rockReady) { g.setTexture(mi, 'map', S.rockD.tex, REPEAT); g.setParam(mi, 'capt', 'float4', [1, 1, 1, 2]); } else g.setParam(mi, 'capt', 'float4', [...stone, 0]); }
      else { g.setTexture(mi, 'map', S.leaf.tex, ANISO); g.setParam(mi, 'capt', 'float4', [1, 1, 1, 1]); }
      const d = g.createDrawable({ mesh: vegMesh(S, ctx, V.far), mi, layers: CAP_BIT, transform: CAP_AT }); c.own.d.push(d); /* (the records about it: impcap_low) */
      const inst = g.createInstances({ drawable: d, mi, capacity: N * N, texels: 4, count: N * N, aabb: { center: [(bx + N / 2) * 2, (by + N / 2) * 2, -5], half: [N + 1, N + 1, 2] } }); c.own.inst.push(inst);
      g.instanceData(inst, 0, N * N, 4, rec);
    });
    g.renderView(c.vA, 'once'); g.renderView(c.vN, 'once'); c.f = g.stats().frame;
    return;
  }
  /* (each step waits for a frame the core really drew: a 'once' view stays pending through a frame the core skipped
     (Renderer::beginFrame false, the GPU behind: a heavily loaded machine), so the next step's changes would land in the
     same packet as the pending views' render, the capture's drawables hidden before they were drawn: an empty atlas, no
     impostors for the whole flight) */
  if (g.stats().frame <= C.f) return;
  if (C.step === 0) { // the support table from the mipmapped albedo (levels 1 and 2), the capture drawables hidden
    C.step = 1; g.visibility(C.own.d, false);
    const N = fl.oct;
    /* (a quad filling the support view's own orthographic camera, under the world as the capture: impsup_low works per
       target texel from gl_FragCoord) */
    C.tS = g.createTarget({ color: S.atlas.sup }); C.vS = g.createView({ target: C.tS }); g.viewLayers(CAP_BIT, C.vS); g.clear([0, 0, 0, 0], C.vS);
    g.camera([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, CAP_Y, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -2 / 9.99, 0, 0, 0, -10.01 / 9.99, 1], 0.01, 10, C.vS);
    C.quad = g.createMesh({ vertexCount: 4, indexCount: 6, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [new Float32Array([-2, CAP_Y - 2, -5, 2, CAP_Y - 2, -5, 2, CAP_Y + 2, -5, -2, CAP_Y + 2, -5])], indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
      aabb: { center: [0, CAP_Y, -5], half: [2, 2, 0.1] } });
    const mi = g.createInstance(S.mats.impsup_low); C.own.mi.push(mi);
    g.setTexture(mi, 'tA', S.atlas.a, MIPS); g.setParam(mi, 'sup', 'float4', [fl.impCell, fl.impGX, N, 0]);
    C.own.d.push(g.createDrawable({ mesh: C.quad, mi, layers: CAP_BIT }));
    g.renderView(C.vS, 'once'); C.f = g.stats().frame;
    return;
  }
  // done: Flora's flags (the flight's start waits on them), and the capture's objects released
  fl.captured = true; fl.rockCaptured = C.rockReady; fl.captureMs = performance.now() - C.t0; S.captures = (S.captures || 0) + 1;
  dropCapture(S, g);
}
function dropCapture(S, g) {
  const C = S.cap; if (!C) return; S.cap = null;
  for (const id of C.own.inst) g.destroyInstances(id);
  for (const id of C.own.d) g.destroyDrawable(id);
  for (const id of C.own.mi) g.destroyInstance(id);
  if (C.quad) g.destroyMesh(C.quad);
  for (const v of [C.vA, C.vN, C.vS]) if (v) g.destroyView(v);
  for (const t of [C.tA, C.tN, C.tS]) if (t) g.destroyTarget(t);
  g.destroyTexture(C.depth);
}
// Flora.capture's instance matrix for one view (hemiOctDec(ex, ey), frameBasis): T(tile) S(1 / R) rot T(-centre), column-major
function capMatrix(ex, ey, tx, ty, R, bC) {
  const px = (ex + ey) / 2, pz = (ex - ey) / 2, py = 1 - Math.abs(px) - Math.abs(pz), dl = Math.hypot(px, py, pz), d = [px / dl, py / dl, pz / dl];
  const up = Math.abs(d[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nz = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
  const fx = nz(cr(up, d)), fy = cr(d, fx), k = 1 / R, rows = [fx, fy, d], m = new Float32Array(16); /* (rot = makeBasis(fx, fy, d) transposed: rows fx, fy, d) */
  for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) m[c * 4 + r] = rows[r][c] * k; m[12 + r] = -(rows[r][0] * bC.x + rows[r][1] * bC.y + rows[r][2] * bC.z) * k; }
  m[12] += tx; m[13] += ty; m[14] += -5; m[15] = 1;
  return m;
}

// ---- the far canopy: a drawable per block FarCanopy has made, shown as it shows the block
registerLayer({
  id: CANOPY_ID, views: ['flight'], life: 'world', order: CANOPY_ORDER, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world; if (!world?.flora) throw new Error('no World flora');
    ctx.canopy = { world, mat: await ctx.material('canopy_low'), mi: 0, blocks: new Map(), key: '', made: 0 };
  },
  update(ctx) {
    const C = ctx.canopy, g = ctx.gfx, cp = C.world.flora?.canopy; if (!cp) return;
    if (!C.mi) { C.mi = ctx.instance(C.mat); g.setParam(C.mi, 'canR', 'float2', [cp.startR, RISE]); }
    const W0 = C.world.detailU?.satWB?.value, WB = W0 && { x: W0.x * wbK[0], y: W0.y * wbK[1], z: W0.z * wbK[2], w: W0.w }, key = WB ? [WB.x, WB.y, WB.z, WB.w].join() : ''; /* (the ground's white balance: World.groundWB) */
    if (key !== C.key) { C.key = key; g.setParam(C.mi, 'satWB', 'float4', WB ? [WB.x, WB.y, WB.z, WB.w] : [1, 1, 1, 1]); }
    const sink = cp.group.sink || 0, on = ctx.on && shown(cp.group) && !(C.world.high && C.world.farGone), D = [], V1 = [], moved = sink !== (C.sink || 0), at = (p) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x, -sink, p.z, 1]; C.sink = sink; /* (sunk into the ground from high up, then gone: World.highHide) */ /* (absolute state each frame, as the trees') */
    for (const B of cp.blocks.values()) {
      const m = B.m; if (!m) continue;
      let st = C.blocks.get(B);
      if (!st) {
        const geo = m.geometry, A = geo.attributes, bb = geo.boundingBox;
        const mesh = ctx.mesh({ vertexCount: A.position.count, indexCount: geo.index.count, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, { slot: 'custom0', type: 'f32x1', buffer: 1, stride: 4 }, { slot: 'custom1', type: 'f32x3', buffer: 2, stride: 12 }],
          buffers: [A.position.array, A.canH.array, A.color.array], indices: geo.index.array,
          aabb: { center: [(bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2 - 30, (bb.min.z + bb.max.z) / 2], half: [(bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2 + 30, (bb.max.z - bb.min.z) / 2] } }); /* (down to 60 m under: the skin inside the hand-off) */
        st = { d: ctx.drawable({ mesh, mi: C.mi, order: CANOPY_ORDER, transform: at(m.position) }), vis: null };
        C.blocks.set(B, st); C.made++;
      }
      if (moved) g.xformList([st.d], new Float32Array(at(m.position)));
      D.push(st.d); V1.push(on && m.visible);
    }
    if (D.length) g.visibility(D, V1);
  },
});
