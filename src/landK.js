// The ground's drawing, the page's side of kern/land.h (and streets.h): what the ground layers (src/gfx/layers/terrain.js, tiles.js, roads.js, layout.js)
// tell it. A layer names its skins (what a kind of ground's parameters and textures are read from: the materials' uniforms), hands over arrays as they
// come, and asks for a frame. Each frame the numbers behind the skins are read once each, however many pieces wear them, into the C++'s memory; what
// changed, what is drawn with which program, shown, kept or dropped is decided there.
import { noWorld } from './worldK.js';
import { putIn, across } from './kernMod.js';
import { TUBES } from './shaders.js';
import { wbK, air } from './airK.js';
import { show, DRAWN } from './showK.js';
import { samplerOf, MISSING } from './gfx/layers/groundKit.js';
import { Pen } from './gfx/pen.js';

// (kern/land.h Kind)
export const KIND = Object.fromEntries(['core', 'detail', 'turned', 'plain', 'paving', 'ballast', 'marks', 'walk', 'track', 'tarmac', 'walkCut', 'shoulder', 'path'].map((k, i) => [k, i]));
export const FINE_SET = 0, BLOCK_SET = 1;
// every output a terrain kind can be drawn with (kern/land.h LADDERS; a layer's OUTPUTS lists them: warm-drawn at the loading screen)
const rungs = (o, ...s) => s.map((x) => o + x);
export const LADDER = { core: rungs('terrain_low_layout_lean', '_nc', '', '_m', '_s', '_f'), detail: rungs('terrain_low_detail_lean', '', '_m', '_s', '_f'), turned: rungs('terrain_low_rot_lean', '', '_m', '_s', '_f'), plain: rungs('terrain_low_lean', '_nc', '', '_m', '_s', '_f'), paved: rungs('terrain_low_rot_pave', '', '_m', '_s') };
const GROUND = [['satSun', 3], ['satCliff', 4], ['satWB', 4], ['satHiR', 4], ['rockK', 4], ['rockSun', 4], ['rockRim', 4], ['rockCliff', 4], ['rockOpt', 4], ['rockShd', 4], ['rockLit', 4], ['rockVeg', 4], ['rockFace', 4]];
const NO_WINDOW = [0, 0, 1, 0], WHITE = 0xffffffff, WORDS = 256, FREE_AT = 48 + WORDS / 2, BANDS = 24, SKIN = 36;

// a uniform's value v as n numbers at F[o]
function put(F, o, v, n) {
  if (typeof v === 'number' || typeof v === 'boolean') { F[o] = +v; for (let i = 1; i < n; i++) F[o + i] = 0; return; }
  if (!v) { for (let i = 0; i < n; i++) F[o + i] = 0; return; }
  if (v.isColor) { F[o] = v.r; F[o + 1] = v.g; F[o + 2] = v.b; if (n > 3) F[o + 3] = 0; return; }
  if (v.x !== undefined) { F[o] = v.x; if (n > 1) F[o + 1] = v.y; if (n > 2) F[o + 2] = v.z ?? 0; if (n > 3) F[o + 3] = v.w ?? 0; return; }
  for (let i = 0; i < n; i++) F[o + i] = v[i] ?? 0;
}
const N1 = (k) => ({ n: 1, key: '=' + k, get: () => k });

export class LandK {
  // kit: the textures (groundKit.js); sk: the streaming whose chunks these are (streamK.js), or none
  constructor(kit, sk = null) { this.E = noWorld().E; this.kit = kit; this.sk = sk; this.p = this.wbs = 0; this.pen = null; this.at = FREE_AT; this.fours = []; this.rows = []; this.pics = []; this.skins = []; this.had = new Map(); this.ids = new Map(); this.bytes = 0; this.whites = []; this.cut = -1; this.line = null; air(); } // (air: its white balance is what the C++ divides by)
  // ---- what a skin is made of. A part: how many numbers, where from, and its name (the same one is read once)
  id(o) { let i = this.ids.get(o); if (!i) this.ids.set(o, (i = this.ids.size + 1)); return i; }
  uni(U, k, n, d = null) { const h = U?.[k]; return { n, key: `${h ? this.id(h) : 'no' + k}/${n}/${d ?? ''}`, get: h ? () => h.value ?? d : () => d }; }
  own(o, k, n) { return { n, key: `${this.id(o)}.${k}/${n}`, get: () => o[k] }; }
  // four numbers of the bank, from up to four parts: its number
  four(...P) { P = P.map((p) => (typeof p === 'number' ? N1(p) : p)); const key = P.map((p) => p.key).join(); let i = this.had.get(key); if (i === undefined) { this.had.set(key, (i = this.at++)); this.fours.push({ at: i * 4, P }); if (key === 'window') this.cut = i * 4; } return i; }
  // a place's rock bands: BANDS fours (none: zeros)
  bands(U) { const h = U?.rockBand, key = 'bands' + (h ? this.id(h.value ?? h) : ''); let i = this.had.get(key); if (i === undefined) { this.had.set(key, (i = this.at)); this.at += BANDS; this.rows.push({ at: i * 4, get: () => h?.value }); } return i; }
  pic(U, k, white = false) { const h = U?.[k], key = 'pic' + (h ? this.id(h) : k) + white; let i = this.had.get(key); if (i === undefined) { this.had.set(key, (i = this.pics.length)); this.pics.push({ k, white, get: h ? () => h.value : () => undefined }); } return i; }
  get blank() { return this.pic(null, '', true); } // (one white dot)
  window() { const L = () => this.kit.w?.layout; return { n: 4, key: 'window', get: () => L()?.U?.layWin?.value ?? NO_WINDOW }; }
  ground(U) { return [...GROUND.map(([k, n]) => { const p = this.uni(U, k, n); if (k !== 'satWB') return this.four(p); /* (#642 ultra ground: the white balance of the light as drawn, airK.js; 1 at Low) */ const o = [0, 0, 0, 0], get = p.get, was = this.at, at = this.four({ n, key: p.key + 'wb', get() { put(o, 0, get(), 4); for (let i = 0; i < 3; i++) o[i] *= wbK[i]; return o; } }); if (at === was) this.whites.push({ at, get }); return at; }), this.four(this.uni(U, 'satGain', 1, 1), this.uni(U, 'satDeshade', 1, 0), this.uni(U, 'satDetail', 1, 0))]; }
  skin(kind, nums, pics, U, { both = false, paved = false, slope = 0, step = 0 } = {}) { this.skins.push({ kind, both, paved, band: this.bands(U), nums, pics, slope, step }); return this.skins.length - 1; }
  // ---- the skins, by their materials' source (the order: kern/land.h FAMILIES)
  // terrain. mat: its emissive; tile: its place and shadow are each tile's own (its maps too), with no city paving
  terrain(kind, U, mat, o = {}) {
    const T = TUBES, u = (k, n) => this.uni(U, k, n), em = mat?.emissive ? this.own(mat, 'emissive', 3) : 0, tile = !!o.tile, w = this.blank;
    return this.skin(kind, [this.four(em), tile ? this.four(0) : this.four(u('tOrig', 2), u('tSpan', 1), u('shadowOn', 1)), tile ? this.four(0, 0, 0, this.uni(T, 'tubeN', 1)) : this.four(u('sOrig', 2), u('sSpan', 1), this.uni(T, 'tubeN', 1)),
      tile ? this.four(1e9, 1e9, -1e9, -1e9) : this.four(u('skipRect', 4)), this.four(this.uni(T, 'tubeBox', 4)), this.four(this.uni(T, 'tubeY', 2)), this.four(u('satFarR', 4)), tile ? this.four(0) : this.four(u('coverR', 3)), this.four(this.window()), ...this.ground(U)],
    tile ? [w, w, w, this.pic(U, 'satFar'), w, this.pic(U, 'satHi')] : ['albedoTex', 'normTex', 'shadowTex', 'satFar', 'coverTex', 'satHi'].map((k) => this.pic(U, k)), U, o);
  }
  // street_low. em: its glow; tint, surf: which uniforms; cut: clipped by the streets drawn; white: no imagery of its own
  street(kind, U, { em, tint = 'rTint', surf, rough, cut = true, white = true, ...o }) {
    const u = (k, n, d) => this.uni(U, k, n, d);
    return this.skin(kind, [this.four(em), this.four(u('rRegion', 1, 0), u('rWear', 1, 0), u('rLay', 1, 0), u('rLW', 1, 0)), this.four(u('rYellow', 1, 0), u('rLit', 1, 0), u('rCity', 1, 0), u('rLamp', 1, 0)), this.four(u('rDash', 4)),
      U[tint]?.value || tint !== 'rTint' ? this.four(u(tint, 3)) : this.four(1, 1, 1), this.four(u('uGF', 1, 1)), cut ? this.four(this.window()) : this.four(...NO_WINDOW), this.four(...rough), ...this.ground(U)], [this.pic(U, surf), white ? this.blank : this.pic(U, 'satHi', true)], U, o);
  }
  path(kind, U, { em, cut = true, white = true, ...o }) {
    const u = (k, n, d) => this.uni(U, k, n, d);
    return this.skin(kind, [this.four(em), this.four(u('pTint', 3)), this.four(u('gTint', 3)), this.four(u('pSize', 2, [1, 1]), u('pVary', 1, 0), u('pJoint', 1, 0)), this.four(u('rLamp', 1, 0)), this.four(u('uGF', 1, 1)), cut ? this.four(this.window()) : -1, ...this.ground(U)],
      [this.pic(U, 'pD'), this.pic(U, 'gD'), white ? this.blank : this.pic(U, 'satHi', true)], U, o);
  }
  road(kind, U, mat, { em, ...o }) { return this.skin(kind, [this.four(this.own(mat, 'color', 3)), this.four(em), this.four(this.uni(U, 'uYellow', 1, 0)), this.four(this.uni(U, 'uGF', 1, 1)), this.four(this.own(mat, 'roughness', 1), this.own(mat, 'metalness', 1)), ...this.ground(U)], [this.pic(U, 'tDet'), this.pic(U, 'satHi', true)], U, o); }

  // ---- the layer: made once its skins are named and its materials are in (M: { name: id })
  open(ctx, M) {
    const E = this.E, W = new ArrayBuffer(SKIN * 4), i = new Int32Array(W), f = new Float32Array(W); this.p = E.laNew(this.sk?.p || 0, this.at, this.pics.length, Math.log2(this.kit.aniso) | 0) >>> 0; this.bank = E.laBank(this.p) >>> 0; E.areset(); if (this.whites.length) this.wbs = E.halloc(this.whites.length * 40) >>> 0;
    for (const s of this.skins) { i.fill(-1); i.set([s.kind, s.both ? 1 : 0, s.paved ? 1 : 0, s.band]); i.set(s.nums, 4); i.set(s.pics, 28); f[34] = s.slope; f[35] = s.step; E.laSkin(this.p, this.tmp(new Uint8Array(W.slice(0)))); }
    this.wear(ctx, M); this.feed(); return this;
  }
  wear(ctx, M) { this.pen = new Pen(ctx, this.E, this.p); this.pen.mats(M); this.line?.end(); this.line = show().line(DRAWN.land, this.E, this.p, this.pen, ctx.def); }
  // the numbers behind the skins, and the textures as the renderer has them (uploaded now if they're new)
  feed() {
    const E = this.E, kit = this.kit, id = this.texs ||= new Uint32Array(this.pics.length * 2); let k = 0;
    for (const p of this.pics) { const t = p.get(); if (p.white && !t) { id[k++] = WHITE; id[k++] = 0; continue; } if (t === undefined) MISSING.add(p.k); /* (never comes: what wears it stays undrawn for good) */ id[k++] = kit.tex(t) || 0; id[k++] = t ? samplerOf(t, kit.aniso) : 0; }
    const at = this.bank, F = new Float32Array(E.memory.buffer, at, this.at * 4), rows = (o, A) => { for (let i = 0; i < BANDS; i++) put(F, o + i * 4, A?.[i], 4); }; new Uint32Array(E.memory.buffer, at + this.at * 16, id.length).set(id);
    rows(0, TUBES.tubeA.value); rows(BANDS * 4, TUBES.tubeB.value); for (const r of this.rows) rows(r.at, r.get());
    const B = kit.w?.layout?.U?.layBits?.value; for (let w = 0, o = BANDS * 8; w < WORDS; w++) { const x = B && w < B.length ? B[w] >>> 0 : 0; F[o++] = x & 0xffff; F[o++] = x >>> 16; } /* (the streets' window: its words as halves, layout_cut.glsl) */
    for (const q of this.fours) { let o = q.at; for (const p of q.P) { put(F, o, p.get(), p.n); o += p.n; } }
  }
  // ---- records: begun, arrays put where they're read from (once: an arena that lasts till the next begin), sent
  tmp(A) { this.bytes += A.byteLength; return putIn(this.E, A, this.E.aalloc); }
  // where A lies, if that's in the memory the renderer reads (it is, in the browser); put there if not
  lent(A) { return A.buffer === this.E.memory.buffer ? A.byteOffset : this.tmp(A); }
  // a road tile's ribbons (q: roadsK.js fresh, in the memory of `from`), each in its skin: skins as kern/roads.h's slots, -1 one not drawn
  roadTile(from, q, skins) { const at = across(this.E, from, q.at, q.bytes); if (at !== q.at) this.bytes += q.bytes; return this.E.laRoad(this.p, at, this.tmp(Int32Array.from(skins))); }
  begin() { this.E.penBegin(this.p); this.bytes = 0; }
  send() { this.pen.send(); if (this.bytes > 4 << 20) this.E.atrim(); } // (a big one's room isn't kept)
  // a frame of it asked for, with everything else's (showK.js; line: the streets', chunksK.js)
  frame(on, paving = 0, line = this.line) {
    this.feed(); const W = this.whites, V = line.v; V[0] = paving; V[1] = W.length; V[2] = this.wbs; const LY = this.kit.w?.layout; V[3] = LY?.ck ? LY.sk.p : 0; V[4] = LY?.ck ? LY.ck.ver : 0; V[5] = this.cut; /* (kern/show.h newer) */ if (W.length) { const F = new Float64Array(this.E.memory.buffer, this.wbs, W.length * 5); W.forEach((w, k) => { F[k * 5] = w.at * 4; put(F, k * 5 + 1, w.get(), 4); }); } line.go(on);
  }
  count(kind) { return this.p ? this.E.laCount(this.p, kind) : 0; }
  free() { if (this.p) { this.line?.end(); this.E.laFree(this.p); this.E.hfree(this.wbs); } this.p = 0; }
}
