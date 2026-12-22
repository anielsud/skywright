// The vegetation in New mode (#642 P4): src/flora.js's trees, shrubs, logs and rocks (with a city's street trees, which
// are its cells' fixed trees), their octahedral impostors (the atlas captured here, by the core) and src/farCanopy.js's
// far canopy, at Low.
//
//   build side   unchanged and shared: Flora (placement, species, the variants' models, streaming in 275 m cells, the
//                worker's cell arrays, the LOD decisions: updateNear, updateNearImp, updateImpostors, placeImpostors) and
//                FarCanopy (the quadtree, the blocks' arrays: blockGeometry). In New mode (World.renderer is the null
//                renderer) they write into plain stand-ins (typed arrays and flags: flora.js coreAttr / coreMesh, the
//                canopy's block records) instead of three InstancedMeshes, geometries, materials and render targets
//   Classic      unchanged
//   New          this file, reading those arrays each frame:
//     world.flora.group  per variant with near models one instanced drawable of veg_low (veg_low_rock for rocks): the
//                        variant's "hi" instances (Low has no "near" ones), rewritten when Flora rewrote them (their
//                        version); one box over its instances. The impostors: Low's two near forms (octimp_low, the
//                        alpha-tested star to 400 m, and octimp_low_solid, the solid star to 700 m) from Flora's near
//                        buffer, and one drawable of octimp_low_solid (the 4-spoke diamond) per impostor chunk, its box
//                        the chunk's bounding sphere's. The same grain as Classic's draws.
//     canopy             one drawable per made block (canopy_low), shown as FarCanopy shows its block
// The impostor atlas: Flora.capture's one MRT render becomes two offscreen views (albedo into an sRGB target, normals into
// an RGBA8 one) of the same capture drawables with the same orthographic camera, the material (impcap_low) switching on
// the per-view global slot 3; mipmaps generated after each; then Low's support table (impsup_low, a full-screen pass, the
// next frame). Their drawables are on a bit of their own (CAP_BIT, below). Then Flora.captured is set (the
// flight's start waits for it: World.waitingOn 'trees') and the capture's objects go.
// Per frame (what three's renderer did): the wind's time (FOG.uTime) and the hand-off distance per material instance, the
// terrain's sun shadow (re-uploaded when its texture changes). The frame-wide values (sun, sky light, envLite, fog,
// exposure) are the core's global slots (frameGlobals.js; the materials are SG_GLOBALS 1). Draw order: renderOrder FLORA_ORDER (100) as Classic: after the ground, before
// the sky (orderOf3); the canopy's LATE + 0.05.
import { wbK } from './skyTone.js';
import { registerLayer, ORDER, BITS, orderOf3 } from '../layers.js';
import { SAMPLER, MAX_INSTANCES } from '../gfx.js';
import { FOG } from '../../shaders.js';
import { wedgeOf } from '../../flora.js';
import { LOW_ANISO } from '../../aniso.js';
import { LATE } from '../../drawOrder.js';
import { RISE } from '../../farCanopy.js';
import { CULL2 } from './pieces.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.flora.group': ['veg_low', { output: 'veg_low_rock', needs: ['rockveg'] }, 'octimp_low', 'octimp_low_solid', 'impcap_low', 'impsup_low'],
  'canopy': ['canopy_low'],
  'world.flora.cover': [{ output: 'veg_low', tiers: ['medium', 'high', 'ultra'], twin: false }], /* (#642 Medium content: the ground cover, veg_low itself where it receives no shadow (Medium); High and Ultra draw it with the trees' veg_low twin, already warmed for them (#642 High looks: COVER.recv, cover())) */
};

export const ID = 'world.flora.group', CANOPY_ID = 'canopy';
const TREE_ORDER = orderOf3(100), CANOPY_ORDER = orderOf3(LATE + 0.05); /* (flora.js FLORA_ORDER, farCanopy.js CANOPY_ORDER) */
const IMP_K = 8, MID_D = 700, MID_K = 1.2, SOLID_D = 400; /* (flora.js's Low impostor forms) */
const VT = 3, IT = 2; /* (texels a record: veg_low, octimp_low) */
/* (#642 High, Ultra) the far trees keep their picture: every stand-in is the alpha-tested one (the captured view, its leaves
   and gaps), near and in the far chunks. The solid forms are Low's and Medium's, for the tablet: from SOLID_D a leafy tree is a
   dark cone there, and with the full models ending at 380 m the change to it was plain to see */
const RICH = (fl) => fl.q >= 2;
const HI = ['hi'], HI_NEAR = ['hi', 'near']; /* (the model sets a variant draws: Low, Medium up) */
/* (Low's near impostor forms: Flora's one near buffer (updateNearImp, to MID_D + NEAR_PAD: 40,720 trees at Lauterbrunnen,
   over the core's MAX_INSTANCES a drawable) split by place into tiles of NEAR_TILE m (2 x 2 flora cells, on the world
   grid), each tile a drawable per form with a box over its own trees (Classic draws the buffer unculled: two draws); a
   tile over MAX_INSTANCES is split again by count. Each tile and form shown only when the tile's box reaches the form's
   distance band from the camera, the core frustum-culls the rest) */
const NEAR_TILE = 550;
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
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const ANISO = SAMPLER.make({ min: 'linearMipLinear', anisotropy: LOW_ANISO }), REPEAT = SAMPLER.make({ min: 'linearMipLinear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: LOW_ANISO });
const MIPS = SAMPLER.make({ min: 'linearMipLinear' }), NEAREST = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
const levels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: TREE_ORDER, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world, fl = world?.flora, g = ctx.gfx;
    if (!fl) throw new Error('no World flora');
    if (!fl.core) throw new Error('Flora was made for Classic (World.renderer is not the null renderer)');
    /* (#642 readiness: the impostor atlas is this layer's (S.atlas, its textures destroyed with the layer), the flag that
       it was captured the World's Flora's: a flight started again in the same World (a restart after a crash, a vehicle
       switch) found it set, captured nothing and drew no impostor, every tree past the near models missing. Captured again
       by each flight's layer) */
    fl.captured = false;
    const names = ['veg_low', 'veg_low_rock', 'octimp_low', 'octimp_low_solid', 'impcap_low', 'impsup_low'];
    const mats = Object.fromEntries(names.map((n, i) => [n, i]));
    (await Promise.all(names.map((n) => ctx.material(n)))).forEach((m, i) => (mats[names[i]] = m));
    const S = (ctx.flora = { hide: null, /* (a debugging aid: { models, near, chunks } hidden) */ world, fl, mats, vars: new Map(), chunks: new Map(), near: null, mis: new Set(), key: '', ms: 0, frames: 0, uploads: 0, bytes: 0, cap: null, captureMs: 0 });
    // textures: the foliage atlas (sRGB, mipmapped, filled when its picture has loaded), the rock maps (three's flipY: the
    // materials flip v), the terrain's sun shadow (a 193 x 193 RGBA8 DataTexture, R used)
    const img = (src, srgb) => ({ src, tex: 0, srgb, done: false });
    S.leaf = img(() => fl.atlas.tex.image, true); S.rockD = img(() => fl.rockTex.image, true); S.rockN = img(() => world.detailU.rN.value.image, false);
    for (const T of [S.leaf, S.rockD, S.rockN]) T.make = (im) => { T.tex = ctx.texture({ width: im.width, height: im.height, format: T.srgb ? 'srgba8' : 'rgba8', levels: levels(im.width, im.height), webUpload: true }); g.flush(); /* (the texture made now: uploadImage's GL path needs it, else it takes the canvas bytes path, whose premultiplied round trip darkened the leaves' edges 7%) */ T.path = g.uploadImage(T.tex, im); g.generateMipmaps(T.tex); T.done = true; };
    S.tsh = { tex: 0, src: null, ver: -1 };
    S.dummy = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(S.dummy, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 });
    // the impostor meshes: the star (IMP_K + 1 vertices numbered in x, a fan round vertex IMP_K) and the 4-spoke diamond
    // (its spokes lengthened by MID_K in y), flora.js impBuf's
    const fan = (y, step) => { const p = new Float32Array((IMP_K + 1) * 3), ix = []; for (let k = 0; k <= IMP_K; k++) { p[k * 3] = k; p[k * 3 + 1] = y; } for (let k = 0; k < IMP_K; k += step) ix.push(IMP_K, k, (k + step) % IMP_K);
      return ctx.mesh({ vertexCount: IMP_K + 1, indexCount: ix.length, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [p], indices: new Uint16Array(ix) }); };
    S.star = fan(1, 1); S.diamond = fan(MID_K, 2);
    // the impostors' per-variant table (uVar: cell x, cell y, bounding radius, centre height)
    const nv = fl.vars.length, uv = new Float32Array(nv * 4); fl.uVar.value.forEach((v, i) => uv.set([v.x, v.y, v.z, v.w], i * 4)); S.uVar = uv;
    S.impVar = ctx.texture({ width: nv, height: 1, format: 'rgba32f' }); g.textureData(S.impVar, uv, { width: nv, height: 1 });
    S.gmesh = new Map(); /* (a variant's model as a core mesh: the near draw and the capture share it) */
    if (fl.cover?.P) S.mats.cover = await ctx.material('veg_low', undefined, { twin: false }); /* (#642 Medium content: the ground cover's, Medium up: veg_low itself, cover()) */
  },

  update(ctx, { camera }) {
    const S = ctx.flora, g = ctx.gfx, fl = S.fl, W = S.world, t0 = performance.now();
    if (ctx.flight?.world?.flora !== fl) return; /* (a new Flora: the next flight's layer) */
    for (const T of [S.leaf, S.rockD, S.rockN]) { const im = T.src(); if (!T.done && im && im.width && (im.complete !== false)) T.make(im); }
    tshadow(S, ctx);
    if (!fl.captured && S.leaf.done) capture(S, ctx);
    else if (S.cap) capture(S, ctx);
    else if (fl.captured && !fl.rockCaptured && S.rockD.done) { fl.captured = false; capture(S, ctx); } /* (the rocks' map arrived late: again, as Classic) */
    const on = ctx.on && shown(fl.group), D = (S.visD = []), V1 = (S.visV = []); /* (every drawable's visibility, sent each frame in one record: absolute state, LAYERS.md, so Layers.show showing all of them is undone the next frame) */
    // ---- the near and mid models: per variant, its "hi" instances (Flora.updateNear); from Medium up (Flora's T.near > 0)
    // also its "near" ones: the detailed model within T.near m (twigs, layered crowns: SPECIES q), which cast the sun's
    // shadow where the flight has it (#642 Medium; Classic: V.near.castShadow). Low makes no near drawable at all.
    const withNear = (fl.T?.near || 0) > 0;
    for (const V of fl.vars) for (const which of withNear ? HI_NEAR : HI) {
      const m = V[which]; if (!m) continue;
      const map = which === 'hi' ? S.vars : (S.nearVars ||= new Map());
      let st = map.get(V);
      if (!st) { st = { mesh: vegMesh(S, ctx, m.geometry), mi: 0, d: 0, inst: 0, hi: null, ver: -1, cap: 0, n: -1, vis: null }; map.set(V, st); }
      if (st.hi && st.hi.geometry !== m.geometry && which === 'near') { st.mesh = vegMesh(S, ctx, m.geometry); if (st.d) { g.destroyDrawable(st.d); ctx.own.drawable.splice(ctx.own.drawable.indexOf(st.d), 1); st.d = 0; } }
      if (!st.mi) { st.mi = mkMi(S, ctx, V.rock ? S.mats.veg_low_rock : S.mats.veg_low, V.rock ? 'rock' : 'leaf'); st.sway = V.model.sway || 0; }
      if (!st.d) { st.d = ctx.drawable({ mesh: st.mesh, mi: st.mi, order: TREE_ORDER, cast: which === 'near' && !!V.cast }); if (st.inst) { g.destroyInstances(st.inst); ctx.own.instances.splice(ctx.own.instances.indexOf(st.inst), 1); st.inst = 0; st.hi = null; } }
      if (st.hi !== m) { if (st.inst) { g.destroyInstances(st.inst); ctx.own.instances.splice(ctx.own.instances.indexOf(st.inst), 1); } st.hi = m; st.cap = Math.min(m.instanceMatrix.count, MAX_INSTANCES); st.rec = new Float32Array(st.cap * VT * 4); st.inst = ctx.instances({ drawable: st.d, mi: st.mi, capacity: st.cap, texels: VT, count: 0 }); st.ver = -1; st.n = -1; }
      const ver = m.instanceMatrix.version;
      if (ver !== st.ver) { st.ver = ver; const n = Math.min(m.count, st.cap); if (n) { g.instanceBounds(st.inst, vegRecords(st, m, n, V)); if (fl.T.models) g.instanceBlocks(st.inst, which === 'hi' ? vegBlocks(st, n, V, fl.nearAt) : []); /* (before the records) */ g.instanceData(st.inst, 0, n, VT, st.rec); S.uploads++; S.bytes += n * VT * 16; } if (n !== st.n) { g.instanceCount(st.inst, n); st.n = n; } }
      D.push(st.d); V1.push(on && m.visible && st.n > 0 && !S.hide?.models);
      g.setParam(st.mi, 'wind', 'float4', [FOG.uTime.value, st.sway, fl.loCut.value, fl.band.value]);
    }
    if (fl.cover?.P && S.leaf.done) cover(S, ctx, on && COVER.ctx?.on !== false, D, V1); /* (#642 Medium content: the ground cover, Medium up) */
    // ---- the impostors (only once the atlas is in: Classic's this.imp group is hidden until then)
    if (fl.captured && S.atlas) {
      impNear(S, ctx, on, camera);
      impChunks(S, ctx, on);
    } else { for (const Pt of S.near ? [...S.near.parts.values(), ...S.near.pool] : []) for (const st of Pt.forms) { D.push(st.d); V1.push(false); } for (const st of S.chunks.values()) for (const u of st.subs) { D.push(u.d); V1.push(false); } } /* (a capture again: hidden meanwhile) */
    if (D.length) g.visibility(D, V1);
    S.ms += performance.now() - t0; S.frames++;
  },
  dispose(ctx) { const S = ctx.flora; if (S?.cap) dropCapture(S, ctx.gfx); },
});

/* ---- the ground cover (#642 Medium content; src/flora.js GroundCover, Medium up: none at Low, so nothing here then): its three
   sets (grass tufts in clumps, meadow flowers or desert scrub, ferns under the trees), each an InstancedMesh the build side fills
   with the tufts of the 16 m cells within GRASS.R of the camera (Medium 60 m, 16k tufts at most; High 110 m, 110k; Ultra 150 m,
   240k), drawn with veg_low as the trees' "hi" models are (the foliage atlas, alpha-tested, lit as the ground, the light through
   the leaves, the wind's flutter, its shadow twin where the flight has shadows): per set, its instances in drawables of at most
   MAX_INSTANCES (one draw each, unculled in Classic), each in blocks of COVER_BLOCK records with their boxes (a few 16 m cells:
   the core draws the blocks in view, INSTANCES_BLOCKS), rewritten when GroundCover rewrote them (its version: the camera crossed
   a cell). Classic shrinks a tuft to nothing between 0.72 R and R; here veg_low's hand-off fades it out over the same band
   (its dithered fade). Its tufts' own geometry: the crossed cards with white vertex colour and a wind weight by height
   (veg_low's flutter: about Classic's 0.12 m a metre of height at the top). At Medium it receives no shadow (veg_low itself, not
   its twin), as Classic's Medium grass; at High and Ultra it does, as Classic's (COVER.recv, #642 High looks: received, the tufts
   round the camera had pulled Filament's LiSPSM warp to the first metres and the trees' shadows beside them went faint and soft;
   those tiers' shadow maps start the warp at 20 m, quality.js SHADOWS nearHint) */
export const COVER = { on: true, ctx: null, recv: { medium: false, high: true, ultra: true } }; const COVER_BLOCK = 256, COVER_WIND = 0.4;
/* (#642 High looks, COVER.recv: by tier, the cover drawn with veg_low's shadow twin (the trees' "hi" models' output, already warmed
   with them), so it receives the sun's shadow, as Classic's High and Ultra grass does; Medium as Classic's, not. A run-time switch:
   changed, the cover's drawables are made again with the other output. What had made the trees' shadows beside a received cover
   faint (#642 Medium content) was LiSPSM's warp, which started at the nearest receiver: High and Ultra start it at 20 m (quality.js
   SHADOWS nearHint)) */
function coverDrop(S, ctx, T) {
  const g = ctx.gfx, rm = (L, x) => { const i = L.indexOf(x); if (i >= 0) L.splice(i, 1); };
  for (const st of T.sets) { for (const u of st.subs) { if (u.inst) { g.destroyInstances(u.inst); rm(ctx.own.instances, u.inst); } g.destroyDrawable(u.d); rm(ctx.own.drawable, u.d); g.destroyInstance(u.mi); rm(ctx.own.mi, u.mi); S.mis.delete(u.mi); if (S.lateTex) S.lateTex = S.lateTex.filter((x) => x[0] !== u.mi); } st.subs = []; st.ver = -1; }
}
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
  const g = ctx.gfx, C = S.fl.cover, R = C.R.value, W = [FOG.uTime.value, 1, R, R * 0.28];
  const T = (S.cover ||= { sets: [], tris: 0, n: 0, recv: false });
  const recv = !!COVER.recv[S.world.qName] && S.mats.veg_low !== S.mats.cover; /* (the twin: only where the flight draws veg_low as one) */
  if (recv !== T.recv) { coverDrop(S, ctx, T); T.recv = recv; }
  [C.grass, C.extra, C.fern].forEach((m, k) => {
    let st = T.sets[k]; if (!st) st = T.sets[k] = { m, mesh: coverMesh(S, ctx, m.geometry), subs: [], ver: -1, n: 0, rec: null, tri: (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 };
    const ver = m.instanceMatrix.version, n = m.visible ? m.count : 0;
    if (ver !== st.ver || n !== st.n) {
      st.ver = ver; st.n = n; const np = Math.ceil(n / MAX_INSTANCES);
      if (!st.rec || st.rec.length < n * VT * 4) st.rec = new Float32Array(Math.max(n, 1024) * VT * 4);
      const e = m.instanceMatrix.array, c = m.instanceColor.array, r = st.rec;
      for (let i = 0; i < n; i++) { const b = i * 16, o = i * VT * 4; r[o] = e[b + 12]; r[o + 1] = e[b + 13]; r[o + 2] = e[b + 14]; r[o + 3] = e[b + 5]; r[o + 4] = e[b]; r[o + 5] = e[b + 8]; r[o + 6] = c[i * 3]; r[o + 7] = c[i * 3 + 1]; r[o + 8] = c[i * 3 + 2]; }
      while (st.subs.length < np) { const mi = mkMi(S, ctx, recv ? S.mats.veg_low : S.mats.cover, 'leaf'); st.subs.push({ mi, d: ctx.drawable({ mesh: st.mesh, mi, order: TREE_ORDER }), inst: 0, cap: 0, n: 0 }); }
      st.subs.forEach((u, p) => {
        const a = p * MAX_INSTANCES, cnt = Math.max(0, Math.min(MAX_INSTANCES, n - a));
        if (cnt > u.cap) { if (u.inst) { g.destroyInstances(u.inst); ctx.own.instances.splice(ctx.own.instances.indexOf(u.inst), 1); } u.cap = Math.min(MAX_INSTANCES, Math.max(1024, Math.ceil(cnt * 1.25))); u.inst = ctx.instances({ drawable: u.d, mi: u.mi, capacity: u.cap, texels: VT, count: 0 }); u.n = 0; }
        if (cnt > 0) {
          const B = [], all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
          for (let f = 0; f < cnt; f += COVER_BLOCK) { const bx = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], e2 = Math.min(cnt, f + COVER_BLOCK);
            for (let w = a + f; w < a + e2; w++) { const o = w * VT * 4, h = Math.abs(r[o + 3]) * 1.3 + 0.3; for (let q = 0; q < 3; q++) { const x = r[o + q], lo = q === 1 ? x - 0.2 : x - h, hi = q === 1 ? x + h : x + h; if (lo < bx[q]) bx[q] = lo; if (hi > bx[q + 3]) bx[q + 3] = hi; } }
            B.push({ first: f, count: e2 - f, box: bx }); for (let q = 0; q < 3; q++) { all[q] = Math.min(all[q], bx[q]); all[q + 3] = Math.max(all[q + 3], bx[q + 3]); } }
          g.instanceBlocks(u.inst, B); g.instanceData(u.inst, 0, cnt, VT, r, a * VT * 4); u.box = box(all[0], all[1], all[2], all[3], all[4], all[5], 0); g.instanceBounds(u.inst, u.box); S.uploads++; S.bytes += cnt * VT * 16;
        }
        if (u.inst && cnt !== u.n) { g.instanceCount(u.inst, cnt); u.n = cnt; }
      });
    }
    for (const u of st.subs) { D.push(u.d); V1.push(on && COVER.on && u.n > 0); if (u.w0 !== W[0] || u.w2 !== W[2]) { g.setParam(u.mi, 'wind', 'float4', W); u.w0 = W[0]; u.w2 = W[2]; } }
  });
  T.n = T.sets.reduce((t, st) => t + st.n, 0); T.tris = T.sets.reduce((t, st) => t + st.n * st.tri, 0);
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
    g.setTexture(mi, 'map', S.atlas.a, MIPS); g.setTexture(mi, 'tImpN', S.atlas.n, MIPS); g.setTexture(mi, 'tSup', S.atlas.sup, NEAREST); g.setTexture(mi, 'impVar', S.impVar, NEAREST);
    g.setParam(mi, 'dims', 'float2', [fl.impGX * fl.oct, fl.impGY * fl.oct]); g.setParam(mi, 'transl', 'float', 0.7); g.setParam(mi, 'views', 'float', fl.oct); g.setParam(mi, 'rough', 'float2', [0.85, 0]);
  }
  if (S.tsh.tex) g.setTexture(mi, 'tShadow', S.tsh.tex, SAMPLER.make()); else { g.setTexture(mi, 'tShadow', S.dummy); (S.lateTex ||= []).push([mi, 'tsh']); }
  g.setParam(mi, 'tsh', 'float4', S.tshV || [0, 0, 1, 0]);
  S.mis.add(mi);
  return mi;
}
// the terrain's baked sun shadow (World.terrainMat's shadowTex: flora.js terrainShadowed), again when it changes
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
// Flora.updateNear's instanceMatrix / instanceColor as veg_low records (the floats the shader reads), and the box over them
function vegRecords(st, m, n, V) {
  const e = m.instanceMatrix.array, c = m.instanceColor.array, r = st.rec;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, sMax = 0;
  for (let i = 0; i < n; i++) {
    const b = i * 16, o = i * VT * 4, x = e[b + 12], y = e[b + 13], z = e[b + 14], s = e[b + 5];
    r[o] = x; r[o + 1] = y; r[o + 2] = z; r[o + 3] = s; r[o + 4] = e[b]; r[o + 5] = e[b + 8]; r[o + 6] = c[i * 3]; r[o + 7] = c[i * 3 + 1]; r[o + 8] = c[i * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; if (s > sMax) sMax = s;
  }
  return box(x0, y0, z0, x1, y1, z1, (Math.abs(V.bC.y) + V.bR) * sMax * 1.2 + 2); /* (+ the wind's sway: a little) */
}
/* (High, Ultra: the full models reach far, all round the camera) a variant's trees in blocks of at most 64, by Flora.updateNear's
   order (its wedges round the camera, nearest first in each), each with its box: the core draws the blocks in view only */
function vegBlocks(st, n, V, at) {
  const r = st.rec, out = [], S0 = VT * 4; let b = null, wedge = -1;
  for (let i = 0; i < n; i++) {
    const o = i * S0, x = r[o], y = r[o + 1], z = r[o + 2], w = wedgeOf(x - at.x, z - at.z), R = V.bR * r[o + 3] * 1.2 + 2, cy = y + V.bC.y * r[o + 3];
    if (!b || w !== wedge || b.count >= 64) { wedge = w; out.push(b = { first: i, count: 0, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }); }
    const B = b.box; b.count++;
    if (x - R < B[0]) B[0] = x - R; if (cy - R < B[1]) B[1] = cy - R; if (z - R < B[2]) B[2] = z - R; if (x + R > B[3]) B[3] = x + R; if (cy + R > B[4]) B[4] = cy + R; if (z + R > B[5]) B[5] = z + R;
  }
  return out;
}
const box = (x0, y0, z0, x1, y1, z1, e) => ({ center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half: [(x1 - x0) / 2 + e, (y1 - y0) / 2 + e, (z1 - z0) / 2 + e] });

// ---- the impostors: Low's two near forms from Flora's near buffer (updateNearImp), then a drawable per chunk
/* (#642 cull2) an impostor chunk's trees (6 x 6 cells, ~1.6 km, one instanced draw) in blocks of IMP_BLOCKS.n records in
   Flora's own order (its cells': nothing moved, so its counts keep their meaning), each with its box over the crowns: the
   core draws the blocks in view only (INSTANCES_BLOCKS), still one draw. Before, ~45% of the impostors' triangles were
   outside the frustum (vertcount.py). 0: off (the diagnostics) */
export const IMP_BLOCKS = { n: CULL2.on ? 64 : 0 };
function impBlocks(S, rec, first, n) {
  const uv = S.uVar, out = [], K = IMP_BLOCKS.n;
  for (let a = 0; a < n; a += K) {
    const e = Math.min(n, a + K), b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let w = first + a; w < first + e; w++) { const o = w * IT * 4, s = Math.abs(rec[o + 3]), v = rec[o + 4] | 0, R = uv[v * 4 + 2] * s + 1, x = rec[o], y = rec[o + 1] + uv[v * 4 + 3] * s, z = rec[o + 2];
      if (x - R < b[0]) b[0] = x - R; if (y - R < b[1]) b[1] = y - R; if (z - R < b[2]) b[2] = z - R; if (x + R > b[3]) b[3] = x + R; if (y + R > b[4]) b[4] = y + R; if (z + R > b[5]) b[5] = z + R; }
    if (b[3] >= b[0]) out.push({ first: a, count: e - a, box: b });
  }
  return out;
}
const impRecords = (B, n, rec) => { const P = B.pos, D = B.data; for (let i = 0; i < n; i++) { const o = i * IT * 4; rec[o] = P[i * 4]; rec[o + 1] = P[i * 4 + 1]; rec[o + 2] = P[i * 4 + 2]; rec[o + 3] = P[i * 4 + 3]; rec[o + 4] = D[i * 2]; rec[o + 5] = D[i * 2 + 1]; rec[o + 6] = 0; rec[o + 7] = 0; } };
// an impostor chunk's table from Flora's buffers B: made again when Flora swapped in a bigger buffer, rewritten when Flora
// rewrote the arrays (their version), its count and box kept up. A chunk is a place already (its 6 x 6 cells, or a far
// block's), so it is one drawable, its box the chunk's sphere; one over MAX_INSTANCES trees (a far block in dense forest)
// is split by count over more drawables with the same box (st.subs), each its own material instance and table, instead of
// a set the core refuses (it then drew nothing).
function impSet(S, ctx, st, B, n, ver, sphere) {
  const g = ctx.gfx, own = ctx.own.instances;
  const m = Math.max(n, B.g.instanceCount, B.g4 ? B.g4.instanceCount : 0), np = Math.max(1, Math.ceil(m / MAX_INSTANCES));
  while (st.subs.length < np) { const mi = mkMi(S, ctx, st.mat, 'imp'); st.subs.push({ mi, d: ctx.drawable({ mesh: st.mesh, mi, order: TREE_ORDER }), inst: 0, B: null, n: 0, lo: null }); }
  if (st.B !== B) { st.B = B; st.rec = new Float32Array(B.cap * IT * 4); st.ver = -1; st.up = 0; st.r = null; }
  st.subs.forEach((u, p) => {
    if (u.B !== B && p < np) { if (u.inst) { g.destroyInstances(u.inst); own.splice(own.indexOf(u.inst), 1); } u.B = B; u.inst = ctx.instances({ drawable: u.d, mi: u.mi, capacity: Math.min(MAX_INSTANCES, Math.max(1, B.cap - p * MAX_INSTANCES)), texels: IT, count: 0 }); u.n = 0; u.r = null; }
  });
  if (ver !== st.ver || m > st.up) { /* (the arrays rewritten, or a count above what was sent: placeImpostors' far / near counts) */
    st.ver = ver;
    if (m > 0) { impRecords(B, m, st.rec); for (let p = 0; p < np; p++) { const c = Math.min(MAX_INSTANCES, m - p * MAX_INSTANCES); if (IMP_BLOCKS.n > 0) { g.instanceBlocks(st.subs[p].inst, impBlocks(S, st.rec, p * MAX_INSTANCES, c)); st.subs[p].blocked = true; } g.instanceData(st.subs[p].inst, 0, c, IT, st.rec, p * MAX_INSTANCES * IT * 4); } S.uploads++; S.bytes += m * IT * 16; } /* (the blocks before the records: IMP_BLOCKS) */
    st.up = m;
  }
  if (!IMP_BLOCKS.n) for (const u of st.subs) if (u.blocked && u.inst) { g.instanceBlocks(u.inst, []); u.blocked = false; } /* (switched off at run time: the records as written, whole) */
  st.subs.forEach((u, p) => {
    const c = p < np ? Math.max(0, Math.min(MAX_INSTANCES, n - p * MAX_INSTANCES)) : 0;
    if (u.inst && c !== u.n) { g.instanceCount(u.inst, c); u.n = c; }
  });
  if (sphere && sphere.radius > 0 && Number.isFinite(sphere.radius + sphere.center.x + sphere.center.y + sphere.center.z)) {
    const bx = { center: [sphere.center.x, sphere.center.y, sphere.center.z], half: [sphere.radius, sphere.radius, sphere.radius] };
    for (const u of st.subs) if (u.inst && (u.r !== sphere.radius || u.cx !== bx.center[0] || u.cy !== bx.center[1] || u.cz !== bx.center[2])) { u.r = sphere.radius; [u.cx, u.cy, u.cz] = bx.center; g.instanceBounds(u.inst, bx); }
  }
}
function impNear(S, ctx, on, camera) {
  const g = ctx.gfx, N = S.fl.nearImp; if (!N) return;
  const T = (S.near ||= { parts: new Map(), pool: [], B: null, ver: -1, n: -1, rec: null });
  const B = N.B, n = B.g.instanceCount, ver = B.g.attributes.iPos.version;
  if (B !== T.B || ver !== T.ver || n !== T.n) { T.B = B; T.ver = ver; T.n = n; nearTiles(S, ctx, T, B, n); }
  const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], vis = on && N.meshes[0].visible && n > 0 && !S.hide?.near;
  const lo = S.fl.loCut.value, band = S.fl.band.value;
  for (const P of T.parts.values()) {
    let dmin = 0, dmax = 0; /* (the camera to the box: nearest and farthest; the shaders' cDist is to a crown centre inside it) */
    for (const [c, k] of [[cx, 0], [cy, 1], [cz, 2]]) { const d = Math.abs(c - P.box.center[k]), h = P.box.half[k]; dmin += Math.max(0, d - h) ** 2; dmax += (d + h) ** 2; }
    dmin = Math.sqrt(dmin); dmax = Math.sqrt(dmax);
    P.forms.forEach((st, i) => {
      const [a, b] = st.range;
      S.visD.push(st.d); S.visV.push(vis && P.n > 0 && dmin < b && dmax >= a);
      if (st.lo !== lo || st.band !== band) { st.lo = lo; st.band = band; g.setParam(st.mi, 'imp', 'float4', [lo, band, a, b]); }
    });
  }
  for (const P of T.pool) for (const st of P.forms) { S.visD.push(st.d); S.visV.push(false); }
}
// the near buffer's n trees into tiles (stable: the buffer's front-to-back ring order kept within a tile), at most
// MAX_INSTANCES a part; each part's two drawables (the alpha-tested star to SOLID_D, the solid one to MID_D) made, or taken
// from the pool, and given its records, count and box. Parts no longer needed go back to the pool (hidden).
function nearTiles(S, ctx, T, B, n) {
  const g = ctx.gfx, P = B.pos, D = B.data, uv = S.uVar;
  const key = (T.key && T.key.length >= n) ? T.key : (T.key = new Float64Array(Math.ceil(n * 1.3) + 16));
  const cnt = new Map();
  for (let i = 0; i < n; i++) { const k = Math.floor(P[i * 4] / NEAR_TILE) * 65536 + Math.floor(P[i * 4 + 2] / NEAR_TILE); key[i] = k; cnt.set(k, (cnt.get(k) || 0) + 1); }
  // each tile's parts, in order: [tile key, part, first, count]
  const want = new Map(); let at = 0;
  for (const [k, c] of cnt) { for (let p = 0, f = 0; f < c; p++, f += MAX_INSTANCES) want.set(k + ':' + p, { first: at + f, n: Math.min(MAX_INSTANCES, c - f), box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }); cnt.set(k, at); at += c; }
  if (!T.rec || T.rec.length < n * IT * 4) T.rec = new Float32Array(Math.ceil(n * 1.3) * IT * 4 + 64);
  const rec = T.rec;
  for (let i = 0; i < n; i++) {
    const k = key[i], w = cnt.get(k); cnt.set(k, w + 1);
    const o = w * IT * 4; rec[o] = P[i * 4]; rec[o + 1] = P[i * 4 + 1]; rec[o + 2] = P[i * 4 + 2]; rec[o + 3] = P[i * 4 + 3]; rec[o + 4] = D[i * 2]; rec[o + 5] = D[i * 2 + 1]; rec[o + 6] = 0; rec[o + 7] = 0;
  }
  for (const W of want.values()) { /* (each part's box over its trees' crowns: impVar's bounding radius and centre height x scale) */
    const bx = W.box;
    for (let w = W.first; w < W.first + W.n; w++) {
      const o = w * IT * 4, s = Math.abs(rec[o + 3]), v = rec[o + 4] | 0, R = uv[v * 4 + 2] * s, x = rec[o], y = rec[o + 1] + uv[v * 4 + 3] * s, z = rec[o + 2];
      if (x - R < bx[0]) bx[0] = x - R; if (y - R < bx[1]) bx[1] = y - R; if (z - R < bx[2]) bx[2] = z - R; if (x + R > bx[3]) bx[3] = x + R; if (y + R > bx[4]) bx[4] = y + R; if (z + R > bx[5]) bx[5] = z + R;
    }
  }
  for (const [k, Pt] of T.parts) if (!want.has(k)) { for (const st of Pt.forms) if (st.n) { g.instanceCount(st.inst, 0); st.n = 0; } Pt.n = 0; T.pool.push(Pt); T.parts.delete(k); }
  for (const [k, W] of want) {
    let Pt = T.parts.get(k);
    if (!Pt) { Pt = T.pool.pop() || { forms: (RICH(S.fl) ? [[S.mats.octimp_low, 0, MID_D]] : [[S.mats.octimp_low, 0, SOLID_D], [S.mats.octimp_low_solid, SOLID_D, MID_D]]).map(([mat, a, b]) => { const mi = mkMi(S, ctx, mat, 'imp'); return { mi, range: [a, b], d: ctx.drawable({ mesh: S.star, mi, order: TREE_ORDER }), inst: 0, cap: 0, n: 0 }; }) }; T.parts.set(k, Pt); }
    const bx = W.box; Pt.n = W.n; Pt.box = box(bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], 1);
    for (const st of Pt.forms) {
      if (W.n > st.cap) { if (st.inst) { g.destroyInstances(st.inst); ctx.own.instances.splice(ctx.own.instances.indexOf(st.inst), 1); } st.cap = Math.min(MAX_INSTANCES, Math.max(256, Math.ceil(W.n * 1.3))); st.inst = ctx.instances({ drawable: st.d, mi: st.mi, capacity: st.cap, texels: IT, count: 0 }); st.n = 0; }
      g.instanceData(st.inst, 0, W.n, IT, rec, W.first * IT * 4); S.uploads++; S.bytes += W.n * IT * 16;
      if (W.n !== st.n) { g.instanceCount(st.inst, W.n); st.n = W.n; }
      g.instanceBounds(st.inst, Pt.box);
    }
  }
}
function impChunks(S, ctx, on) {
  const g = ctx.gfx, fl = S.fl;
  for (const [key, ch] of fl.impCh) {
    let st = S.chunks.get(key);
    if (st && st.ch !== ch) { dropChunk(S, ctx, st); st = null; }
    if (!st) { const rich = RICH(fl); st = { ch, mat: rich ? S.mats.octimp_low : S.mats.octimp_low_solid, mesh: rich ? S.star : S.diamond, subs: [] }; S.chunks.set(key, st); }
    const B = ch.B, n = (B.g4 || B.g).instanceCount; /* (New mode's Flora makes the lean impostor forms at every tier: the near forms and g4, #642 Medium) */
    impSet(S, ctx, st, B, n, B.g.attributes.iPos.version, B.g.boundingSphere);
    const lo = fl.loCut.value, band = fl.band.value;
    for (const u of st.subs) {
      S.visD.push(u.d); S.visV.push(on && ch.mesh.visible && u.n > 0 && !S.hide?.chunks);
      if (u.lo !== lo || u.band !== band) { u.lo = lo; u.band = band; g.setParam(u.mi, 'imp', 'float4', [lo, band, MID_D, 1e9]); }
    }
  }
  for (const [key, st] of S.chunks) if (fl.impCh.get(key) !== st.ch) { dropChunk(S, ctx, st); S.chunks.delete(key); }
}
// a chunk gone (or replaced): its instances, drawable and material instance, users first
function dropChunk(S, ctx, st) {
  const g = ctx.gfx, o = ctx.own, rm = (a, id) => { const i = a.indexOf(id); if (i >= 0) a.splice(i, 1); };
  for (const u of st.subs) {
    if (u.inst) { g.destroyInstances(u.inst); rm(o.instances, u.inst); }
    g.destroyDrawable(u.d); rm(o.drawable, u.d); g.destroyInstance(u.mi); rm(o.mi, u.mi); S.mis.delete(u.mi);
  }
}

// ---- the impostor atlas (Flora.capture), over three frames: the two capture views, then the support table, then done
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
    // every view of every variant an instance (Classic's matrices: the view's tile, 1 / radius, the view's rotation, the
    // bounding centre to the origin)
    const lin = (s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4), stone = [0x8a, 0x85, 0x80].map((x) => lin(x / 255));
    fl.vars.forEach((V, i) => {
      const bx = (i % gx) * N, by = Math.floor(i / gx) * N, Rb = V.bR, rec = new Float32Array(N * N * 16);
      for (let fi = 0; fi < N; fi++) for (let fj = 0; fj < N; fj++) rec.set(capMatrix(fi / (N - 1) * 2 - 1, fj / (N - 1) * 2 - 1, (bx + fi) * 2 + 1, (by + fj) * 2 + 1, Rb, V.bC), (fi * N + fj) * 16);
      const mi = g.createInstance(S.mats.impcap_low); c.own.mi.push(mi);
      if (V.rock) { if (rockReady) { g.setTexture(mi, 'map', S.rockD.tex, REPEAT); g.setParam(mi, 'capt', 'float4', [1, 1, 1, 2]); } else g.setParam(mi, 'capt', 'float4', [...stone, 0]); }
      else { g.setTexture(mi, 'map', S.leaf.tex, ANISO); g.setParam(mi, 'capt', 'float4', [1, 1, 1, 1]); }
      const d = g.createDrawable({ mesh: vegMesh(S, ctx, V.hi.geometry), mi, layers: CAP_BIT, transform: CAP_AT }); c.own.d.push(d); /* (the records about it: impcap_low) */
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
    const on = ctx.on && shown(cp.group), D = [], V1 = []; /* (absolute state each frame, as the trees') */
    for (const B of cp.blocks.values()) {
      const m = B.m; if (!m) continue;
      let st = C.blocks.get(B);
      if (!st) {
        const geo = m.geometry, A = geo.attributes, bb = geo.boundingBox;
        const mesh = ctx.mesh({ vertexCount: A.position.count, indexCount: geo.index.count, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, { slot: 'custom0', type: 'f32x1', buffer: 1, stride: 4 }, { slot: 'custom1', type: 'f32x3', buffer: 2, stride: 12 }],
          buffers: [A.position.array, A.canH.array, A.color.array], indices: geo.index.array,
          aabb: { center: [(bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2 - 30, (bb.min.z + bb.max.z) / 2], half: [(bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2 + 30, (bb.max.z - bb.min.z) / 2] } }); /* (down to 60 m under: the skin inside the hand-off) */
        st = { d: ctx.drawable({ mesh, mi: C.mi, order: CANOPY_ORDER, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, m.position.x, 0, m.position.z, 1] }), vis: null };
        C.blocks.set(B, st); C.made++;
      }
      D.push(st.d); V1.push(on && m.visible);
    }
    if (D.length) g.visibility(D, V1);
  },
});

export const floraStats = (layers) => {
  const S = layers?.live?.get(ID)?.ctx.flora, C = layers?.live?.get(CANOPY_ID)?.ctx.canopy;
  return S ? { msPerFrame: S.frames ? S.ms / S.frames : 0, frames: S.frames, uploads: S.uploads, bytes: S.bytes, variants: S.vars.size, chunks: S.chunks.size, captures: S.captures || 0, captureMs: S.fl.captureMs, canopyBlocks: C ? C.blocks.size : 0, nearParts: S.near ? S.near.parts.size : 0 } : null;
};
