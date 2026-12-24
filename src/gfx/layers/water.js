// The water, drawn by C++ (kern/waters.h Sea): the sea about the camera, the core's shores, the baked layout's water and the lakes: one program for each way the ground's
// depth is known. The layout's pieces come and go as its chunks stream and change level (layout/runtime.js wet, counted by waterVer): taken up in the
// same frame (the sea is cut out under a chunk at once: a chunk's water a frame later was a hole in it till then). What is left here is the page's: the materials, the
// textures the game makes and rewrites (the fine heights, the ripples' canvas, the streamed tiles' depths, the far field's dry cells), the
// pieces' arrays, the World's numbers (World.waterU: applyLighting, tiles.js updateWaterDepth, farfield.js).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Aloft, lay } from '../../skyK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.water': [{ output: 'water_low', needs: ['!reef'] }, { output: 'water_low_reef', needs: ['reef'] }, { output: 'water_low_shore', needs: ['!reef', 'shore'] }, { output: 'water_low_shore_reef', needs: ['reef', 'shore'] }, { output: 'water_low_vdepth', needs: ['!reef'] }, { output: 'water_low_vdepth_reef', needs: ['reef'] }],
};

export const ID = 'world.water';
const PIC = { fine: 0, nrm: 1, outer: 2, mask: 3 }, KIND = { shore: 1, deep: 2, pond: 3 }, GROUP = { plane: 0, shore: 1, layout: 2, cliffs: 3, lakes: 4, squares: 5 }; // (kern/waters.h Sea)

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.water, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, g = ctx.gfx, U = W?.waterU; if (!U || !W.water) throw new Error('no World water');
    const reef = U.reef.value > 0 ? '_reef' : '', names = ['water_low', 'water_low_shore', 'water_low_vdepth'].map((n) => n + reef), ids = await Promise.all(names.map((n) => ctx.material(n)));
    const K = new Aloft(ctx, (E, A) => E.seaNew(A), Object.fromEntries(names.map((n, i) => [n, ids[i]])));
    ctx.water = { W, U, K, pics: {}, has: new Map(), ver: -1, lakes: null, open: false };
    const f = U.fineTex.value.image, fine = ctx.texture({ width: f.width, height: f.height, format: 'r32f' }); g.textureData(fine, f.data, { width: f.width, height: f.height }); K.E.seaPic(K.p, PIC.fine, fine);
    const c = U.nrm.value.image, nrm = ctx.texture({ width: c.width, height: c.height, format: 'rgba8', levels: Math.floor(Math.log2(c.width)) + 1, webUpload: true }); g.uploadImage(nrm, c); g.generateMipmaps(nrm); K.E.seaPic(K.p, PIC.nrm, nrm);
  },
  update(ctx, frame) {
    const S = ctx.water, { W, U, K } = S, E = K.E, L = W.layout; Aloft.air(ctx, frame);
    picture(ctx, S, 'outer', U.outerTex.value, 'r16f'); picture(ctx, S, 'mask', U.farMask.value, 'r8'); numbers(K.st, U, W.water, W.towns?.lakes?.pond, S.pics); E.seaBegin(K.p); pieces(S, L);
    const b = (o, k) => (o && o.visible && !o.high ? 1 << k : 0), on = ctx.on && shown(W.group) ? b(W.water, GROUP.plane) | b(W.shoreWater, GROUP.shore) | b(L?.group, GROUP.layout) | b(L?.cliffGroup, GROUP.cliffs) | (W.towns?.lakes && shown(W.towns.group) ? 1 << GROUP.lakes : 0) | (W.squares ? 1 << GROUP.squares : 0) : 0;
    E.seaFrame(K.p, on, L?.sk?.p || 0); K.pen.send();
  },
  dispose(ctx) { const K = ctx.water?.K; if (K) { K.E.seaFree(K.p); K.free(); } },
});
// a texture the game makes or rewrites in flight, by its version
function picture(ctx, S, k, t, format) {
  const P = S.pics[k], g = ctx.gfx; if (!t || (P && P.of === t && P.ver === t.version)) return; const im = t.image, tex = P && P.of === t ? P.tex : ctx.texture({ width: im.width, height: im.height, format });
  g.textureData(tex, im.data, { width: im.width, height: im.height }); if (tex !== P?.tex) S.K.E.seaPic(S.K.p, PIC[k], tex); S.pics[k] = { of: t, ver: t.version, tex };
}
// the World's numbers, in Sea.st's order
function numbers(s, U, plane, pond, pics) {
  let k = 0; const c = (q) => { s[k++] = q.r; s[k++] = q.g; s[k++] = q.b; }, f = U.fineGrid.value, o = U.outerOrigin.value, m = U.farMaskOrigin.value, d = U.sunDir.value;
  s[k++] = f.x; s[k++] = f.y; s[k++] = f.z; s[k++] = f.w; s[k++] = o.x; s[k++] = o.y; s[k++] = pics.outer ? U.outerSize.value : 0; s[k++] = m.x; s[k++] = m.y; s[k++] = pics.mask ? U.farMaskSize.value : 0; s[k++] = U.farCell.value; s[k++] = d.x; s[k++] = d.y; s[k++] = d.z;
  c(U.sunCol.value); c(U.skyZen.value); c(U.skyHor.value); c(U.deepCol.value); c(U.shallowCol.value); c(U.sandCol.value); s[k++] = U.amb.value; s[k++] = U.rough.value; s[k++] = U.foamAmt.value; s[k++] = U.reef.value;
  if (pond) { c(pond.deep); c(pond.shallow); c(pond.sand); s[k++] = pond.foam; } else k += 10; s[k++] = plane.x; s[k++] = plane.y; s[k++] = plane.z; s[k++] = plane.scale;
}
// the pieces that came and went: the shore once; the layout's chunks' and blocks'; the lakes
function pieces(S, L) {
  const { W, K, has } = S, E = K.E, lakes = W.towns?.lakes || null; if (S.open && S.ver === L?.waterVer && S.lakes === lakes) return; S.ver = L?.waterVer; S.lakes = lakes;
  if (!S.open && W.shoreWater) { const { pos, index } = W.shoreWater, [P, I] = lay(E, pos, index); E.seaPiece(K.p, KIND.shore, GROUP.shore, P, 0, pos.length / 3, I, index.length); } S.open = true;
  const want = new Map(L?.wet); if (lakes) want.set('lakes', lakes); for (const [k, e] of has) if (want.get(k) !== e.of) { E.seaLet(K.p, e.id); has.delete(k); }
  for (const [k, w] of want) if (!has.has(k)) has.set(k, { of: w, id: add(E, K.p, w, w === lakes ? (w.pond ? KIND.pond : KIND.deep) : KIND.deep, w === lakes ? GROUP.lakes : w.cliff ? GROUP.cliffs : GROUP.layout) });
}
// (a block's: its chunks' water end to end, one mesh)
function add(E, p, { parts }, kind, group) {
  let nv = 0, ni = 0; for (const w of parts) { nv += w.dep.length; ni += w.idx.length; } const at = [nv * 12, nv * 4, ni * 4].map((n) => E.aalloc(n) >>> 0), P = new Float32Array(E.memory.buffer, at[0], nv * 3), D = new Float32Array(E.memory.buffer, at[1], nv), I = new Uint32Array(E.memory.buffer, at[2], ni); let v = 0, i = 0;
  for (const w of parts) { P.set(w.pos, v * 3); D.set(w.dep, v); I.set(w.idx, i); if (v) for (let q = i; q < i + w.idx.length; q++) I[q] += v; v += w.dep.length; i += w.idx.length; } return E.seaPiece(p, kind, group, at[0], at[1], nv, at[2], ni);
}
