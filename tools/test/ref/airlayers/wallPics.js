// The pictures the houses' and the city's walls are drawn with (kern/walls.h), the page's side: made from the facade atlas (src/buildings.js
// buildingAtlas), handed over by number, and uploaded again when their source changes (the photos in, a facade program made, a building damaged).
import { BLD_U, FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../../../src/buildings.js';
import { NCELL, NFAC, FACADES } from '../../../../src/facades.js';
import { leanAtlas, leanSize, LEAN_CELLS, LEAN_LAYERS } from '../leanatlas.js';

const PIC = { SOLID: 0, COLOURS: 1, DATA: 2, HOLES: 3, MEAN: 4, FACADES: 5, CODES: 6, LEAN: 7, LCODES: 8 }; // (kern/walls.h Walled::Pic)
// a tier's outputs: above Low the _r ones (gfx/materials/facade_lean.mat LEAN_ROOMS: a lit room shows the room baked into its window); the walls' own at Medium _m, without the High looks (LEAN_NEAR)
export const leanTier = (q) => (q && q !== 'low' ? '_r' : ''), wallTier = (q) => (q === 'medium' ? '_m' : leanTier(q));
// the facade programs' words (FAC_UTEX, RGBA32UI 1 x NFAC) as building_low's float table: texel 0 the low halves, 1 the high
export function facHalves() {
  const U = FAC_UTEX.image.data, out = new Float32Array(NFAC * 2 * 4);
  for (let r = 0; r < NFAC; r++) for (let c = 0; c < 4; c++) { const w = U[r * 4 + c]; out[r * 8 + c] = w & 0xffff; out[r * 8 + 4 + c] = w >>> 16; }
  return out;
}
// the hour's numbers (kern/walls.h hours; src/buildings.js updateBuildingLights); glow: how brightly a lit window shines
export const hourOf = (glow) => [glow, BLD_U.uDay.value, BLD_U.uDark.value, ...BLD_U.uLit.value.toArray(), ...BLD_U.uProf.value.toArray()];

// ctx: the layer's; A: the atlas; solid: the packed atlas too (High's roof furniture)
// the packed atlas (its colour, the window and tint masks in its alpha)
function packed(A) { if (A.packTex) return A.packTex; const { data: c, width, height } = A.map.image, d = A.data.image.data, o = new Uint8Array(c.length); for (let i = 0; i < c.length; i += 4) { o[i] = c[i]; o[i + 1] = c[i + 1]; o[i + 2] = c[i + 2]; o[i + 3] = Math.max(0, Math.min(255, Math.round(127.5 + 0.5 * d[i + 1] - 0.5 * d[i]))); } return (A.packTex = { version: 1, image: { data: o, width, height } }); }
export class WallPics {
  constructor(ctx, A, solid, tell) {
    packed(A); const g = ctx.gfx, W = A.map.image.width, H = A.map.image.height, mips = Math.floor(Math.log2(Math.max(W, H))) + 1, t = (k, o) => { const id = ctx.texture(o); tell(PIC[k], id); return id; };
    const plain = (k, of, format, width, height, levels = 1) => { const id = t(k, { width, height, format, levels }); return { v: -1, of, put: () => { g.textureData(id, this.data(k), { width, height }); if (levels > 1) g.generateMipmaps(id); } }; };
    this.A = A; this.bakes = 0; this.ms = 0; const { n, levels } = leanSize(A.packTex.image.width), lean = t('LEAN', { width: n, height: n, layers: LEAN_LAYERS, format: 'srgba8', levels }), lc = t('LCODES', { width: LEAN_CELLS, height: 2, format: 'rgba32f' });
    // (each: what it is made from, whose version says when it changed)
    this.all = [...(solid ? [plain('SOLID', A.packTex, 'srgba8', W, H, mips)] : []), { v: -1, of: A.packTex, put: () => this.bake(g, lean, lc) }, plain('MEAN', A.avg, 'rgba8', NCELL, A.avg.image.height), plain('COLOURS', A.map, 'srgba8', W, H, mips), plain('DATA', A.data, 'rgba8', W, H, mips),
      plain('HOLES', DMG.tex, 'rgba32f', 1 + DMG_HOLES, DMG_SLOTS), plain('FACADES', FAC_UTEX, 'rgba32f', 2, NFAC), plain('CODES', { version: 0 }, 'rgba32f', NCELL, 2)]; this.sync();
  }
  data(k) { const A = this.A; return k === 'SOLID' ? A.packTex.image.data : k === 'MEAN' ? A.avg.image.data : k === 'COLOURS' ? A.map.image.data : k === 'DATA' ? A.data.image.data : k === 'HOLES' ? DMG.data : k === 'FACADES' ? facHalves() : codeTable(); }
  sync() { FACADES.pull(); /* (the programs the C++ has given out since) */ for (const p of this.all) if (p.of.version !== p.v) { p.v = p.of.version; p.put(); } }
  // the lean atlas, baked from the packed one, with its own mips (leanAtlas.js: the windows' contrast kept)
  bake(g, lean, lc) {
    const A = this.A, p = A.packTex.image, t0 = performance.now(), B = leanAtlas(p.data, p.width, codeTable(), NCELL, A.map.image.data, p.width / 8 === 128 ? null : A.nrm.image.data); this.bakes++;
    g.textureData(lean, B.arr, { width: B.n, height: B.n, depth: LEAN_LAYERS }); g.textureData(lc, B.lc, { width: LEAN_CELLS, height: 2 }); B.mips.forEach((m, i) => g.textureData(lean, m.data, { level: i + 1, width: m.size, height: m.size, depth: LEAN_LAYERS })); this.ms += performance.now() - t0;
  }
}
