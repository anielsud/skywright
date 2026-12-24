// Signs (#564, quality ladder): lettering and pictures for a city's street level, Medium up (Low: none of this runs).
//  - storefronts (High up, with the building relief's sign boards, relief.js signBoard(): its sink): a lettered face on
//    each board (invented shop names: DELI, PIZZA, PHARMACY...), some of them neon (bright letters on black, lit at
//    night), and blade signs standing out from the wall over some shops;
//  - rooftop billboards (Medium up, on low buildings by a street: invented ads), more of them a tier up; round Times
//    Square, its facades covered in bright screens (High up: more of them, glowing at night);
//  - street-name blades at the junctions (the real names: tools/realworld/signs.py, assets/real/<id>/signs.json.gz),
//    one-way arrows on their posts, stop signs at the T junctions; green gantries over the expressways before their
//    exits (the real route numbers and destinations).
// One atlas texture (assets/pictures/signs.webp, painted by tools/bake/pictures/signs.js: every face, the street lettering's glyphs, a few flat colours for posts
// and frames), mipmapped; one material program (MeshStandardMaterial with map + emissiveMap, the airport signs' own:
// airportKit.js), three materials of it. The signs themselves are made in kern/signs.h, a group per relief cell (its shops,
// billboards) and per 250 m cell near the camera (street signs, gantries). No brands: every name and picture here is invented.
import * as THREE from 'three';
import { gunzipped } from './gunzip.js';
import { WorldK } from './worldK.js';

export const AW = 2048, AH = 3072; // (#600: 2048 tall until the billboards' 28 more designs; 3072 x 2048 RGBA, mipmapped: 32 MB)

// ---------------- the atlas ----------------
export const N_SHOP = 80, N_NEON = 24, N_BLADE = 24, N_BB = 16, N_BU = 8, N_PO = 12, N_PAINT = 4, N_TS = 8;
export const GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-&/\',()#';
export const GLYPH_ADV = [16, 33.51, 34.384, 36.086, 36.086, 31.808, 29.278, 36.914, 36.086, 15.57, 27.576, 35.212, 29.278, 38, 36.086, 37.788, 32.682, 37.788, 35.212, 31.854, 30.106, 36.086, 30.98, 38, 32.682, 32.682, 31.808, 28.404, 30.106, 28.404, 30.106, 28.404, 17.318, 30.106, 29.278, 13.868, 14.788, 28.404, 13.868, 38, 29.278, 30.106, 30.106, 30.106, 19.894, 26.702, 18.192, 29.278, 25.92, 38, 26.702, 25.874, 25.874, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 14.788, 20.722, 33.51, 19.066, 14.788, 14.788, 15.616, 15.616, 27.576]; // (each glyph's width in its cell, pixels: as the picture's bake measured them)
export const SIGN_GREEN = '#0b6a45';
// regions (pixels: x, y, w, h)
export const R_SHOP = (i) => [(i % 8) * 256, Math.floor(i / 8) * 64, 256, 64]; // 80: y 0..640
export const R_NEON = (i) => [(i % 8) * 256, 640 + Math.floor(i / 8) * 64, 256, 64]; // 24: y 640..832
export const R_BLADE = (i) => [i * 64, 832, 64, 256]; // 24: x 0..1536, y 832..1088
export const R_BB = (i) => [(i % 4) * 512, (i < 8 ? 1088 : 2048 - 512) + Math.floor(i / 4) * 256, 512, 256]; // 16 (2:1): y 1088..1600, 2048..2560
export const R_BU = (i) => [(i % 4) * 512, 2560 + Math.floor(i / 4) * 144, 512, 144]; // 8 bulletins (3.5:1): y 2560..2848
export const R_PO = (i) => [i * 168, 2848, 168, 224]; // 12 posters (3:4): y 2848..3072; the last N_PAINT painted on brick
export const R_TS = (i) => [i * 256, 1600, 256, 320]; // 8: y 1600..1920
export const R_GLYPH = (i) => [(i % 51) * 40, 1920 + Math.floor(i / 51) * 64, 40, 64]; // y 1920..2048
export const R_STOP = [1536, 832, 128, 128], R_ONEWAY = [[1664, 832, 256, 64], [1664, 896, 256, 64]]; // (one way: arrow right, arrow left)
export const PATCH = { green: [1536, 960, 32, 32], steel: [1568, 960, 32, 32], dark: [1600, 960, 32, 32], white: [1632, 960, 32, 32], grey: [1664, 960, 32, 32] };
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

// A group of signs is asked for here (todo) and made by src/gfx/layers/signs.js as it's sent (make): a relief cell's (its buildings' descriptors, its
// shops' boards) or a street cell's (its number, its level). Nothing of it is kept on the page
export class Signs {
  // meta: the place's (toLocal); q: the tier's name; solids: the city's (solidsK.js), what a board mustn't hang inside
  constructor(world, meta, q, solids) {
    const T = TIER[q]; this.w = world; this.solids = solids; this.on = !!T && typeof document !== 'undefined'; if (!this.on) return;
    const G = { adv: GLYPH_ADV, idx: new Map([...GLYPHS].map((c, i) => [c, i])) }, tex = (this.tex = new THREE.Texture()); /* (its picture, signs.webp, goes from the file to the render core: gfx/layers/signs.js) */ tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; // (mipmapped: the lettering blurs into its board's colour far off, no shimmer)
    // (the runs' materials, kern/signs.h's order: lit at night; the street's and the painted ads, just catching the street light; Times Square's, bright by day too)
    const mk = (name) => { const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 }); m.name = name; return m; }; this.mats = [mk('signs'), mk('signs.street'), mk('signs.ts')]; this.open(meta, T, G);
    if (meta && world.loc?.id && typeof fetch !== 'undefined') this.load(world.loc.id);
  }
  // the module's part (T: a tier, G: the lettering's { adv, idx })
  open(meta, T, G) {
    this.G = G; this.tsGlow = T.tsGlow; const { solids } = this, at = meta ? toLocal(meta, TIMES_SQ[0], TIMES_SQ[1]) : [1e9, 1e9], f = faces(G.adv), n = f.length, E = (this.E = solids.E), p = E.halloc((n + G.adv.length) * 8) >>> 0; new Float64Array(E.memory.buffer, p, n + G.adv.length).set([...f, ...G.adv]);
    this.p = E.snNew(this.in(E, Float64Array.of(T.bb, T.wall, T.paint, T.ts, T.tsAll ? 1 : 0, T.post, T.gantry, ...at)), p, p + n * 8) >>> 0;
    this.todo = []; this.gone = []; this.streets = new Map(); this.want = []; return this; // (todo, gone: for the layer; streets: the groups by street cell)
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
  // a relief cell's signs asked for (D: its buildings' descriptors, boards: the relief's, 9 numbers each, or none); let go of
  cell(x, z, D, boards) { const g = { x, z, D, boards }; this.todo.push(g); return g; }
  drop(g) { const i = this.todo.indexOf(g); if (i >= 0) this.todo.splice(i, 1); else this.gone.push(g); }
  // a group made, read where it lies, good until the module's next asked for anything: { x, z, vertices, indices, runs: [first, how many, box] a material }, or null
  make(g) { // (in the World's module, whose ground they stand on; what lasts is the session's, E: one heap has it all)
    const { E } = WorldK.of(this.w); let p; if (g.street !== undefined) p = E.snStreet(this.p, g.street, g.lv); else { const n = g.D.length, B = g.boards || [], A = new Float64Array(n + B.length); A.set(g.D); A.set(B, n); const a = this.in(E, A); p = E.snCell(this.p, g.x, g.z, a, n, a + n * 8, B.length / 9, this.solids.p); g.D = g.boards = null; }
    const b = E.memory.buffer, O = new Int32Array(b, p >>> 0, 8), box = new Float32Array(b, (p >>> 0) + 32, 18), nv = O[2]; if (!nv) return null;
    const [x, z] = new Float64Array(b, (p >>> 0) + 104, 2);
    return { x, z, nv, vertices: new Uint8Array(b, O[0] >>> 0, nv * 28), indices: new (nv > 65535 ? Uint32Array : Uint16Array)(b, O[1] >>> 0, O[3]), runs: [0, 1, 2].map((k) => [O[4 + k], O[5 + k] - O[4 + k], [...box.subarray(k * 6, k * 6 + 6)]]) }; /* (the boxes copied out: they're read once more is made, when the memory may have grown) */
  }
  // the street signs and gantries near the camera (asked for nearest first, as the frame's share allows: next), and the signs' glow by the hour
  update(cam) {
    if (!this.on) return; const k = this.w.lightsK ?? (this.w.night ? 1 : 0), lit = Math.min(1, k / 0.12); [1.1 * lit, 0.3 * lit, 0.5 + this.tsGlow * lit].forEach((v, i) => { this.mats[i].emissiveIntensity = v; });
    const { E, p } = this; if (!cam || !E.snStep(p, cam.x, cam.z)) return; const list = (q) => { const n = E.snCount(p, q); return n ? [...new Int32Array(E.memory.buffer, E.snOut(p, q) >>> 0, n)] : []; };
    for (const c of list(0)) { this.gone.push(this.streets.get(c)); this.streets.delete(c); } this.want = list(1);
  }
  next() { if (this.todo.length) return this.todo.shift(); if (!this.want.length) return null; const [street, lv] = this.want.splice(0, 2), g = { street, lv }; this.streets.set(street, g); return g; }
  // how many of each have been made (kern/signs.h ST_*)
  get stats() { const { E } = this, n = new Int32Array(E.memory.buffer, E.snOut(this.p, 2) >>> 0, 10); return Object.fromEntries(['shop', 'neon', 'blade', 'bb', 'wall', 'paint', 'ts', 'post', 'stop', 'gantry'].map((k, i) => [k, n[i]])); }
  free() { if (this.p) { this.E.snFree(this.p); this.p = 0; } this.on = false; }
}
// (realworld.js toLocal, without its module: three.js only)
function toLocal(meta, lat, lon) {
  const th = THREE.MathUtils.degToRad(meta.north || 0), d = Math.PI / 180, R = 6371008.8;
  const E = (lon - meta.lon0) * d * R * Math.cos(meta.lat0 * d), N = (lat - meta.lat0) * d * R;
  return [E * Math.cos(th) - N * Math.sin(th), -(E * Math.sin(th) + N * Math.cos(th))];
}
