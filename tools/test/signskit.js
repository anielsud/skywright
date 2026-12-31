// A city's signs made by hand, for the tests (kern/placeSkyline.h makes a World's): any survey, any letters' widths, cells asked for one at a time. The faces' rectangles are worked out here from what the
// picture's bake paints by (src/signs.js); suite signsk holds the game's own, and its reading of the survey, to these.
import * as THREE from 'three';
import { gunzipped } from '../../src/gunzip.js';
import { Signs as Page, AW, AH, GLYPHS, GLYPH_ADV, N_SHOP, N_NEON, N_BLADE, N_BB, N_BU, N_PO, N_TS, R_SHOP, R_NEON, R_BLADE, R_BB, R_BU, R_PO, R_TS, R_GLYPH, R_STOP, R_ONEWAY, PATCH } from '../../src/signs.js';

// a region's uv rectangle [u0, v0 (bottom), u1, v1 (top)], inset half a texel (a patch: its middle)
// where each face is in the picture, in kern/signs.h's order (F_*): u0, v0, u1, v1, in from its edges by some of a pixel; a flat colour is its middle's
const uvOf = ([x, y, w, h], inset) => [(x + inset) / AW, 1 - (y + h - inset) / AH, (x + w - inset) / AW, 1 - (y + inset) / AH], uvMid = ([x, y, w, h]) => uvOf([x + w / 2, y + h / 2, 0, 0], 0);
const run = (n, R) => Array.from({ length: n }, (_, i) => uvOf(R(i), 1.5));
const faces = (adv) => Float64Array.from([...run(N_SHOP, R_SHOP), ...run(N_NEON, R_NEON), ...run(N_BLADE, R_BLADE), ...run(N_BB, R_BB), ...run(N_BU, R_BU), ...run(N_PO, R_PO), ...run(N_TS, R_TS), ...['green', 'steel', 'dark', 'white', 'grey'].map((k) => uvMid(PATCH[k])),
  uvOf(R_STOP, 1), ...R_ONEWAY.map((r) => uvOf(r, 1)), ...adv.map((a, i) => { const [x, y] = R_GLYPH(i); return [(x + 1) / AW, 1 - (y + 63) / AH, (x + 1 + a) / AW, 1 - (y + 1) / AH]; })].flat());

// tier: storefront faces with the relief's level 2; billboards (share of low buildings by a street), Times Square's
// screens (how high up its walls, every wall or one) with level 1; street signs and gantries within these of the camera
export const TIER = {
  medium: { bb: 0.04, wall: 0.03, paint: 0.02, ts: 22, tsAll: false, tsGlow: 1.0, post: 260, gantry: 1100 },
  high: { bb: 0.07, wall: 0.05, paint: 0.035, ts: 55, tsAll: true, tsGlow: 1.8, post: 360, gantry: 1600 },
  ultra: { bb: 0.1, wall: 0.07, paint: 0.05, ts: 70, tsAll: true, tsGlow: 2.2, post: 460, gantry: 2000 },
};
const TIMES_SQ = [40.7580, -73.9855]; // (Times Square: the bowtie between 42nd and 47th Streets, Broadway and 7th Avenue)
export class Signs extends Page {
  // meta: the place's (toLocal); q: the tier's name; solids: the city's (solidsK.js), what a board mustn't hang inside
  constructor(world, meta, q, solids) {
    super(q in TIER, 0); this.w = world; this.solids = solids; const T = TIER[q]; if (!this.on) return; this.open(meta, T, { adv: GLYPH_ADV, idx: new Map([...GLYPHS].map((c, i) => [c, i])) });
    if (meta && world.loc?.id && typeof fetch !== 'undefined') this.load(world.loc.id);
  }
  // the module's part (T: a tier, G: the lettering's { adv, idx })
  open(meta, T, G) {
    this.G = G; this.tsGlow = T.tsGlow; const { solids } = this, at = meta ? toLocal(meta, TIMES_SQ[0], TIMES_SQ[1]) : [1e9, 1e9], f = faces(G.adv), n = f.length, E = (this.E = solids.E), p = E.halloc((n + G.adv.length) * 8) >>> 0; new Float64Array(E.memory.buffer, p, n + G.adv.length).set([...f, ...G.adv]);
    this.p = E.snNew(this.in(E, Float64Array.of(T.bb, T.wall, T.paint, T.ts, T.tsAll ? 1 : 0, T.post, T.gantry, ...at)), p, p + n * 8) >>> 0;
    return this;
  }
  in(E, A) { E.areset(); const p = E.aalloc(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; }
  async load(id) {
    try { const r = await fetch(`assets/real/${id}/signs.json.gz`); if (r.ok) this.survey(JSON.parse(new TextDecoder().decode(await gunzipped(r)))); } catch (e) { console.warn('[signs]', e); }
  }
  // the place's survey in, in one block of whole numbers: its posts, stops and gantries, its names by their letters
  survey(D) {
    if (!this.p) return; const { E } = this, at = [0], text = []; for (const t of D.names) { for (const c of t || '') text.push(this.G.idx.get(c) ?? 0); at.push(text.length); }
    const L = [[D.posts.length / 10, D.stops.length / 5, D.gantries.length / 7], D.posts, D.stops, D.gantries, at, text], p = E.halloc(L.reduce((s, a) => s + a.length * 4, 8)) >>> 0; let q = p; const ps = L.map((a) => { new Int32Array(E.memory.buffer, q, a.length).set(a); const o = q; q += a.length * 4; return o; });
    E.snSurvey(this.p, ...ps, p);
  }
  // a relief cell's signs asked for (D: its buildings' descriptors, boards: the relief's, 9 numbers each, or none) -> their number; let go of
  cell(x, z, D, boards) { const { E } = this, B = boards || [], n = D.length, p = E.halloc((n + B.length) * 8 + 8) >>> 0, A = new Float64Array(E.memory.buffer, p, n + B.length); A.set(D); A.set(B, n); return E.snAsk(this.p, x, z, p, n, B.length / 10 /* (signs.h BOARD) */, this.solids.p); }
  drop(id) { if (this.p) this.E.snDrop(this.p, id); }
  free() { if (this.p) { this.E.snFree(this.p); this.p = 0; } this.on = false; }
}
// (realworld.js toLocal, without its module: three.js only)
function toLocal(meta, lat, lon) {
  const th = THREE.MathUtils.degToRad(meta.north || 0), d = Math.PI / 180, R = 6371008.8;
  const E = (lon - meta.lon0) * d * R * Math.cos(meta.lat0 * d), N = (lat - meta.lat0) * d * R;
  return [E * Math.cos(th) - N * Math.sin(th), -(E * Math.sin(th) + N * Math.cos(th))];
}
