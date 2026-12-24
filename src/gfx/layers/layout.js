// The baked layout's layer (#642 P3): world.layout.group, the streets and ground of the baked layout (src/layout/runtime.js),
// drawn by C++ (kern/land.h: what is worn, shown, held and let go; kern/streets.h: the meshes) with the lean outputs (the
// game's programs they replace in brackets):
//   the ground, cliff chunks (layoutGround)           terrain_low_rot_lean* (per mesh and place)
//     in a city at Ultra (#642 ultra ground)          terrain_low_rot_pave* (lotPaving.js; quality.js GROUND_LOOK.pave)
//   alleys, gravel, pavers (layoutRoad|false|groundFade) road_low_vl, road_low_vl_fade on a fading chunk's steps
//   ballast (layoutRoad|false)                        road_low_vl
//   the carriageway and its markings                  road_low_marks_vlp_vl, road_low_marks_vl (layoutRoad|true|groundFade:
//                                                     two drawables a mesh, streets.h)
//   pavements and kerbs (sidewalk3-lean|groundFade)   street_low_walk_lean (day), _lean_lamp (night), _lean_fade (fading)
//   gravel tracks (path3-<region>-lean|groundFade)    path_low_fade
//   the skirts (terrain3-detail-real-lean)            terrain_low_lean* (both sides)
// Build side: the workers mesh each chunk and work out what it is drawn with (layout/layoutWork.js, draw.js), the
// carriageway's markings as a record id per vertex and a record table (layout/roadRecords.js), long triangles cut and all in
// the order of the ground's squares (layout/gpuParts.js). runtime.js keeps a chunk's arrays (c.d: it draws a chunk again from
// them when it changes level, and merges a block's coarse chunks from them) and tells this side (Layout.sink): chunk(c, level)
// when a chunk is drawn at a level, block(B) when a block of coarse chunks is merged again (or emptied), skirts() when the
// skirts are, drop(c) when a chunk is let go, hold(c) for its first drawing in flight.
// Not here (still three objects, drawn by their own layers): the layout's water (water.js), retaining walls, railways and
// tunnel portals (layoutStructures.js).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { LandK, KIND, LADDER, FINE_SET, BLOCK_SET } from '../../landK.js';
import { lotPaving } from './lotPaving.js';
import { GROUND_LOOK, groundCfg } from '../quality.js';
import { lookU } from '../../matLook.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.layout.group': [{ output: 'terrain_low_rot_lean', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_m', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_s', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_f', needs: ['rock'] }, { output: 'terrain_low_rot_pave', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_m', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_s', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_lean', needs: ['!rock'] }, { output: 'terrain_low_lean_m', needs: ['!rock'] }, { output: 'terrain_low_lean_s', needs: ['!rock'] }, { output: 'terrain_low_lean_f', needs: ['rock'] }, 'path_low_fade', 'road_low_marks_vl', 'road_low_marks_vlp_vl', 'road_low_vl', 'road_low_vl_fade', { output: 'street_low_walk_lean', needs: ['unlit'] }, 'street_low_walk_lean_fade', { output: 'street_low_walk_lean_lamp', needs: ['lamps'] }],
};


const ID = 'world.layout.group', LAY = BITS.world | BITS.ground; /* (the ground's stats class, as terrain and tiles: there is no BITS.layout) */
const NAMES = [...LADDER.turned, ...LADDER.plain, 'road_low_vl', 'road_low_vl_fade', 'road_low_marks_vl', 'road_low_marks_vlp_vl', 'street_low_walk_lean', 'street_low_walk_lean_lamp', 'street_low_walk_lean_fade', 'path_low_fade'];
const PARTS = [['tarmac', ['rid']], ['walk', ['uv', 'rinfo', 'rjunc']], ['track', ['uv', 'rinfo', 'rjunc']]]; /* (streets.h Streets::all's order) */
// a material's live values: its userData.U and its look's (roadMat's tDet and uYellow, groundFade's imagery and uGF)
const uniOf = (m) => ({ ...(m.userData?.U || {}), ...lookU(m) });

// the skins of runtime.js's materials, in the order kern/streets.h has them
function skinsOf(K, L) {
  const M = L.mats, off = (m) => ({ slope: m.polygonOffset ? m.polygonOffsetFactor : 0, step: m.polygonOffset ? m.polygonOffsetUnits : 0 }), glow = (m) => ({ n: 3, key: K.id(m) + 'glow', o: [0, 0, 0], get() { const e = m.emissive, k = m.emissiveIntensity ?? 1; this.o[0] = e ? e.r * k : 0; this.o[1] = e ? e.g * k : 0; this.o[2] = e ? e.b * k : 0; return this.o; } });
  const ground = (m, U, kind, o) => K.terrain(kind, U, m, o), road = (m, kind) => K.road(kind, uniOf(m), m, { em: glow(m), ...off(m) }), C = L.matCliff;
  const g = ground(M.ground, M.ground.userData.U, KIND.turned, { paved: true, ...off(M.ground) });
  return [g, road(M.alley, KIND.paving), road(M.gravel, KIND.paving), road(M.pavers, KIND.paving), road(M.ballast, KIND.ballast), C ? ground(C, { ...C.userData.U, ...uniOf(C) }, KIND.turned, off(C)) : g, road(M.tarmac, KIND.marks),
    K.street(KIND.walk, uniOf(M.walk), { em: glow(M.walk), surf: 'sD', rough: [K.own(M.walk, 'roughness', 1), K.own(M.walk, 'metalness', 1)], white: false, ...off(M.walk) }), K.path(KIND.track, uniOf(M.track), { em: glow(M.track), cut: false, white: false, ...off(M.track) }), ground(M.skirt, M.skirt.userData.U, KIND.plain, { both: true })];
}

// chunks as streets.h reads them: a list of 32-bit words, where the arrays lie among them
class Words {
  constructor(K) { this.K = K; this.b = new ArrayBuffer(1 << 16); this.i = new Int32Array(this.b); this.f = new Float32Array(this.b); this.n = 0; }
  put(...V) { this.room(V.length); for (const v of V) this.i[this.n++] = v; return this; }
  box(b) { this.room(6); for (let k = 0; k < 6; k++) this.f[this.n++] = b[k]; return this; }
  room(k) { if (this.n + k <= this.i.length) return; const i = this.i; this.b = new ArrayBuffer(i.byteLength * 2 + k * 4); this.i = new Int32Array(this.b); this.f = new Float32Array(this.b); this.i.set(i); }
  squares(L) { this.room(L.length * 10); for (const q of L) { this.i[this.n++] = q.offset; this.i[this.n++] = q.count; this.box(q.box); this.i[this.n++] = q.sq?.[0] ?? 0; this.i[this.n++] = q.sq?.[1] ?? 0; } }
  /* (one chunk's arrays as they are; more: end to end, their indices as 32-bit ones) */
  floats(L) { return this.K.cat(L, Float32Array); }
  index(L) { const one = L.length === 1 && !(L[0] instanceof Uint32Array); this.put(this.K.cat(L, one ? Uint16Array : Uint32Array), one ? 0 : 1); }
  done() { return this.K.tmp(this.i.slice(0, this.n)); }
}
function words(K, surf, parts) {
  const W = new Words(K), S = surf.filter((s) => s.groups.length); W.put(S.length);
  if (S.length) { W.put(...['pos', 'nrm', 'ang'].map((k) => W.floats(S.map((s) => s[k])))); W.index(S.map((s) => s.idx)); for (const s of S) { W.put(s.ang.length, s.idx.length).box(s.box).put(s.groups.length / 3); for (let q = 0; q < s.groups.length; q += 3) { const L = s.pc[q / 3]; W.put(s.groups[q], s.groups[q + 1], s.groups[q + 2], L.length); W.squares(L); } } }
  for (const [name, attrs] of PARTS) {
    const P = parts.map((p) => p?.[name]).filter(Boolean), marks = name === 'tarmac'; W.put(P.length); if (!P.length) continue;
    W.put(W.floats(P.map((p) => p.pos)), W.floats(P.map((p) => p.nrm)), ...attrs.map((a) => W.floats(P.map((p) => p.attrs[a][0])))); W.index(P.map((p) => p.idx)); if (marks) W.put(W.floats(P.map(({ rec: r }) => r.table.subarray(0, r.w * r.h * 4))));
    for (const p of P) { W.put(p.pos.length / 3, p.idx.length).box(p.box); if (marks) W.put(p.rec.w, p.rec.h); W.put(p.cut ? 1 : 0); for (const L of p.pc) { W.put(L.length); W.squares(L); } }
  }
  return W.done();
}

class Sink {
  constructor(ctx, L, K) { this.ctx = ctx; this.L = L; this.K = K; this.drawn = new Map(); /* a chunk's number -> the arrays its fine drawing was made of */ }
  // records of their own, outside the frame's
  hand(f) { this.K.begin(); f(this.K, this.K.E, this.K.p); this.K.send(); }
  chunk(c, level) {
    const E = this.K.E, p = this.K.p; if (level !== 'fine') { E.laLeave(p, c.n); return; } /* (its fine drawing kept till its block is drawable with it; a coarse chunk is drawn with its block) */
    const d = c.d?.fine; if (d && this.drawn.get(c.n) === d && E.laBack(p, c.n)) return; /* (fine again before its block had it: what is drawn stays) */
    this.drawn.delete(c.n); this.hand((K) => { if (d) E.laFine(p, c.n, c.cliff && this.L.matCliff ? 1 : 0, words(K, [d.surf], [d.parts])); else E.laDrop(p, c.n); }); if (d) this.drawn.set(c.n, d);
  }
  block(B) {
    const cs = this.L.blocks.get(B.k) === B ? [...B.cs].filter((c) => c.d?.coarse) : [], [i, j] = B.k.split(',').map(Number);
    this.hand((K, E, p) => E.laBlock(p, (i << 16) ^ (j & 0xffff), K.tmp(Int32Array.from(cs, (c) => c.n)), cs.length, cs.length ? words(K, cs.map((c) => c.d.coarse.surf), cs.map((c) => c.d.coarse.parts)) : 0));
  }
  skirts() { const S = [...this.L.skirts.values()]; this.hand((K, E, p) => E.laSkirts(p, S.length, K.cat(S.map((s) => s.pos), Float32Array), K.cat(S.map((s) => s.nrm), Float32Array), K.cat(S.map((s) => s.idx), Uint32Array), K.tmp(Int32Array.from(S.flatMap((s) => [s.pos.length / 3, s.idx.length]))))); }
  drop(c) { this.drawn.delete(c.n); this.hand((K, E, p) => E.laDrop(p, c.n)); }
  /* (#642 readiness 2) hold-the-old-until-the-new-is-ready: runtime.js show() hands a chunk's first drawing in flight to
     this side, and its mask, cover and skirts start (runtime.js markDrawn: today's ground cut away there) only once what
     is drawn there here is drawable: its block merged with it, or its fine meshes, every program and texture in. Before,
     the cut came at once and the block's merge after it (one a frame within the layout's share, and a fine chunk's upload
     spends that share), so the city's far ground had holes for seconds with the water under them */
  hold(c) { this.K.E.laHold(this.K.p, c.n); }
  /* (readiness 3) the flight shown (its loading screen gone): runtime.js holds then even while its eager() start rule lasts */
  inFlight() { return !!this.ctx.flight && !this.ctx.flight.warm; }
  // everything already drawn when the layer starts (behind the loading screen, before the first core frame)
  catchUp() { for (const c of this.L.chunks.values()) if (c.shown === 'fine') this.chunk(c, 'fine'); for (const B of this.L.blocks.values()) this.block(B); this.skirts(); }
  mark(N) { for (const n of N) { const c = this.L.byNum[n]; if (c?.shown) this.L.markDrawn(c, c.shown); } }
  update(on) { const K = this.K; K.feed(); K.begin(); if (K.frame(on, this.ctx.pave ? GROUND_LOOK.pave : 0)) this.mark(K.marks()); }
  /* (the layer going: what it held drawn as runtime.js would have, for the next flight's layer in the same World) */
  release() { this.mark(this.K.held()); this.K.free(); }
  // what's drawn, for tools
  report() { return { fine: this.K.count(FINE_SET), blocks: this.K.count(BLOCK_SET), draws: this.ctx.pen.drawables, meshes: this.ctx.pen.meshes }; }
}

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.ground, bits: LAY,
  async create(ctx) {
    const W = ctx.flight?.world, L = W?.layout; if (!L?.mats) return; ctx.kit = kitFor(ctx).acquire();
    /* (#642 ultra ground: the lots' paving where the tier has it, in a city without rock bands: OUTPUTS' needs) */
    const paved = groundCfg(W.qName)?.pave && W.loc?.city && !(W.detailU?.rockK?.value?.w > 0), names = [...NAMES, ...(paved ? LADDER.paved : [])], ids = await Promise.all(names.map((n) => ctx.material(n)));
    if (paved) ctx.pave = await lotPaving(ctx).catch((e) => { console.warn('layout: no lot paving, the plain ground drawn', e); return null; });
    const K = new LandK(ctx.kit, L.sk), skins = skinsOf(K, L); K.open(ctx, Object.fromEntries(names.map((n, i) => [n, ids[i]]))); K.E.areset(); K.E.laStreet(K.p, K.tmp(Int32Array.from(skins))); if (ctx.pave) K.E.laPave(K.p, ctx.pave);
    ctx.L = L; ctx.S = new Sink(ctx, L, K); L.sink = ctx.S; ctx.S.catchUp();
  },
  update(ctx) { ctx.S?.update(ctx.on); },
  dispose(ctx) { if (ctx.L?.sink === ctx.S && ctx.S) ctx.L.sink = null; ctx.S?.release(); ctx.kit?.release(); },
});
