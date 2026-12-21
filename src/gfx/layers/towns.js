// The towns outside a city in New mode (#642 towns): the draw side of src/realBuildings.js RealScenery's buildings
// (buildBuildings: every building of a place with no city, its piers, porches, balconies, steeples, written by
// src/buildings.js Builder into one mesh per 1 km chunk, `chunkList`) and its railways (buildRails: ballast and steel per
// 2 km square, `railChunks`), the parts of Classic's world.towns.group the city, landmark, bridge and site layers leave.
// Notes: src/gfx/layers/notes/towns.md.
//
//   world.towns.chunks  each chunk's mesh, made in the city's vertex layout (buildings.js CITY: int16 positions about the
//                       piece's middle, the int8 normal's quaternion, uv halves, colour, atl, dmg; 28 B a vertex), cut in
//                       pieces of under 65,536 vertices (16-bit indices) along its vertex order (a building's vertices one
//                       run, Builder), uploaded once the chunk is within reach (Classic uploads a chunk the first time it
//                       draws it). The walls are plain pieces already (New mode's cut, Builder.cutWall), so each piece is
//                       drawn with facade_lean, and its cut-out cells' triangles (railings, frames: leanAtlas.js LEAN_CUT)
//                       with facade_lean_cut, a drawable each, the city's atlas pass (leanAtlas.js) over the same atlas; a
//                       piece with a damaged building (a slot in its dmg bytes) both with building_low_dd, the city's
//                       damage path. Each drawable's triangles are ordered by tile (PIECE m), so the core draws the tiles on
//                       their own, nearest first, near the camera (DRAW_PARTS within NEAR m; at street level a chunk
//                       drawn in build order shades far walls first); culled by the core past Classic's view (DRAW_BOX far:
//                       RealScenery.view, as its update's chunk distances). What the build side writes after: a building
//                       moved onto a baked layout chunk (relayout: positions) and damage (destruction.js setFlag: dmg
//                       bytes), sent as in-place ranges from the attributes' update ranges
//   world.towns.river   the canyon's river (buildRivers) -> river_low: the diffuse per vertex, the ripples (one read
//                       of the river's own normal map, drifting), the sky's reflection and the sun's glint per pixel
//   world.towns.rails   the railway squares: ballast (fine near, coarse far) and steel rails -> struct_low (Classic's
//                       MeshStandardMaterial: colour, roughness, metalness; polygon offset as Classic's), shown by Classic's
//                       own distances (RealScenery.update: again once the camera has moved 20 m). Inside a baked layout
//                       chunk Classic discards them per pixel (layout.clip: the layout lays its own rails there); here the
//                       triangles whose middle is in a chunk the layout's window has on are left out of the index (written
//                       again when the window's bits change: per triangle, no per-pixel test)
// Every drawable on BITS.world | BITS.city (the buildings' stats class).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { buildingAtlas, packAtlas, FAC_UTEX, DMG, DMG_SLOTS, DMG_HOLES, codeTable } from '../../buildings.js';
import { NCELL, NFAC } from '../../facades.js';
import { LOW_ANISO } from '../../aniso.js';
import { SAMPLER } from '../gfx.js';
import { CITY, ATTRS, quats, leanParams, instanceParams, setChanged, leanBake, leanTexture, leanTier, canvasRows, facHalves, NEAR_FIRST } from './buildings.js';
import { LEAN_CELLS, LEAN_CUT } from './leanAtlas.js';
import { toHalfFloat } from '../../math3.js';
import { CULL2 } from './pieces.js';
import { TOWN_FAR } from '../../buildings.js';

export const ID = 'world.towns.chunks', RAILS = 'world.towns.rails', RIVER = 'world.towns.river';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data */
export const OUTPUTS = {
  'world.towns.chunks': [{ output: 'facade_lean', tiers: ['low'] }, { output: 'facade_lean_cut', tiers: ['low'] }, 'building_low_dd', { output: 'facade_lean_r', tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_cut_r', tiers: ['medium', 'high', 'ultra'] }],
  'world.towns.rails': ['struct_low'],
  'world.towns.river': [{ output: 'river_low', maps: ['canyon'] }],
};
const PQ = 16, PIECE = 125, NEAR = 250, REACH = 1000, UPLOAD = 6 << 20, MAXV = 65536, LIFT = 32; /* (PQ: position units a metre, as the city's; PIECE: a tile's size; NEAR: the core draws the tiles on their own within it (the city's NEAR_SPLIT.d); REACH: a chunk is uploaded within view + REACH; UPLOAD: bytes a frame; LIFT: a box's room up and down for relayout's moves, at most 30 m) */
const BITS_T = BITS.world | BITS.city;
const HELD = { T: null, gfx: null, chunks: null }; /* (the towns whose chunk meshes are in the core: they outlive a flight while its World does, as the city's; only the drawables are made per flight; #642 keep meshes: the layer is kept for the World, life 'world', so this serves only a layer made again on a kept World) */
const pad8 = (a, first, n) => { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 255; } return o; };
/* one vertex buffer of the city's layout (CITY order: position, tangents, uv, colour, atl, dmg) for vertices first .. first + n - 1 of a
   chunk's three geometry, the piece's middle c */
function conv(k, A, first, n, c, shR = null) {
  if (k === 0) { const P = A.position.array, o = new Int16Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = Math.round((P[i] - c[0]) * PQ); o[v * 4 + 1] = Math.round((P[i + 1] - c[1]) * PQ); o[v * 4 + 2] = Math.round((P[i + 2] - c[2]) * PQ); o[v * 4 + 3] = 1; } return o; }
  if (k === 1) return quats(A.normal.array, first, n, new Int8Array(n * 4));
  if (k === 2) { const U = A.uv.array, o = new Uint16Array(n * 2); for (let v = 0; v < n * 2; v++) o[v] = toHalfFloat(U[first * 2 + v]); return o; }
  if (k === 3) { /* (the colour, w the piece byte: Builder.cutWall's runs, 255 elsewhere; facade_lean.mat CUSTOM0) */
    const o = pad8(A.color.array, first, n); if (shR) for (const [a, m, b] of shR) for (let v = Math.max(a, first), e = Math.min(a + m, first + n); v < e; v++) o[(v - first) * 4 + 3] = b;
    return o; }
  if (k === 4) return A.atl.array.slice(first * 4, (first + n) * 4);
  const D = A.dmg.array, o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) o[v * 4] = D[first + v]; return o;
}
const box6 = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
const grow = (b, P, i) => { for (let k = 0; k < 3; k++) { const x = P[i + k]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; } };

/* a chunk's pieces: runs of its index list whose vertices span under MAXV (the Builder writes each primitive's triangles after its
   vertices, so a run's vertices are one range [vs, ve)), each with its triangles split by kind (cut-out cell or not) and ordered by
   tile, its box and its tiles' boxes */
/* (#642 vehicles rest: with the walls' far level (Builder.cutWall, userData.lv) each tile is up to three parts a kind: the
   triangles both levels share, the near level's (a cut wall's pieces) and the far level's (its whole quad), in that order
   in the index, each part with its level for the core (SG_PARTS_LEVELS: within / beyond TOWN_FAR.d of the tile's box)) */
function levelsOf(geo, nt) {
  const L = geo.userData.lv; if (!L || !L.near.length) return null;
  const lv = new Uint8Array(nt);
  for (const [R, v] of [[L.near, 1], [L.far, 2]]) for (let k = 0; k < R.length; k += 2) for (let t = R[k] / 3, e = (R[k] + R[k + 1]) / 3; t < e; t++) lv[t] = v;
  return lv;
}
function piecesOf(geo) {
  const I = geo.index.array, P = geo.attributes.position.array, atl = geo.attributes.atl.array, nt = I.length / 3, out = [], LV = levelsOf(geo, nt);
  let t0 = 0;
  while (t0 < nt) {
    let vs = Infinity, vm = -1, t = t0;
    for (; t < nt; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], lo = Math.min(a, b, c), hi = Math.max(a, b, c); if (Math.max(vm, hi) - Math.min(vs, lo) >= MAXV) break; vs = Math.min(vs, lo); vm = Math.max(vm, hi); }
    out.push({ t0, t1: t, vs, ve: vm + 1 }); t0 = t;
  }
  for (const p of out) {
    const b = box6(); for (let v = p.vs; v < p.ve; v++) grow(b, P, v * 3);
    p.box = [b[0] - 1, b[1] - LIFT, b[2] - 1, b[3] + 1, b[4] + LIFT, b[5] + 1]; p.c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    const nx = Math.max(1, Math.ceil((b[3] - b[0]) / PIECE)), nz = Math.max(1, Math.ceil((b[5] - b[2]) / PIECE)), nt1 = nx * nz, nk = nt1 * 3; /* (nk: tiles x the three levels) */
    const cnt = new Uint32Array(nk * 2), key = new Uint32Array(p.t1 - p.t0);
    for (let t = p.t0; t < p.t1; t++) {
      const a = I[t * 3], bb = I[t * 3 + 1], c = I[t * 3 + 2], cut = LEAN_CUT.has(atl[a * 4]) || LEAN_CUT.has(atl[bb * 4]) || LEAN_CUT.has(atl[c * 4]);
      const x = (P[a * 3] + P[bb * 3] + P[c * 3]) / 3, z = (P[a * 3 + 2] + P[bb * 3 + 2] + P[c * 3 + 2]) / 3;
      const k = (cut ? nk : 0) + (LV ? LV[t] : 0) * nt1 + Math.min(nz - 1, Math.max(0, Math.floor((z - b[2]) / PIECE))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - b[0]) / PIECE)));
      key[t - p.t0] = k; cnt[k]++;
    }
    const at = new Uint32Array(nk * 2 + 1); for (let k = 0; k < nk * 2; k++) at[k + 1] = at[k] + cnt[k];
    const ix = new Uint16Array((p.t1 - p.t0) * 3), fill = at.slice(0, nk * 2), tb = [];
    for (let k = 0; k < nk * 2; k++) tb.push(cnt[k] ? box6() : null);
    for (let t = p.t0; t < p.t1; t++) { const k = key[t - p.t0], o = fill[k]++ * 3; for (let j = 0; j < 3; j++) { const v = I[t * 3 + j]; ix[o + j] = v - p.vs; grow(tb[k], P, v * 3); } }
    p.ix = ix; p.nMain = at[nk] * 3; p.nCut = (at[nk * 2] - at[nk]) * 3;
    /* (a level's part takes its tile's box over every level, so the two levels of a tile switch at the same distance) */
    const tbox = (k) => { const t = k % nt1, base = k - (k % nk); let o = null; for (let l = 0; l < 3; l++) { const q = tb[base + l * nt1 + t]; if (!q) continue; o ||= box6(); for (let j = 0; j < 3; j++) { o[j] = Math.min(o[j], q[j]); o[j + 3] = Math.max(o[j + 3], q[j + 3]); } } return o; };
    p.parts = [[], []]; p.lv = false;
    for (let k = 0; k < nk * 2; k++) if (cnt[k]) { const q = LV ? tbox(k) : tb[k], level = Math.floor((k % nk) / nt1); if (level) p.lv = true; p.parts[k < nk ? 0 : 1].push({ offset: at[k] * 3, count: cnt[k] * 3, level, box: [q[0] - 1, q[1] - 1, q[2] - 1, q[3] + 1, q[4] + 1, q[5] + 1] }); }
    p.box = p.box.map((x) => Math.round(x * 100) / 100);
  }
  return out;
}

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS_T,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns; if (!T || T.city || !T.chunkList) return; /* (a city's place: no towns of their own, the city layer's) */
    const g = ctx.gfx, cellPx = { low: 128, medium: 192, ultra: 384 }[W.qName] ?? 256, A = buildingAtlas(cellPx); if (!A.packTex) packAtlas(A);
    const lr = leanTier(W.qName), [mL, mK, mD] = await Promise.all(['facade_lean' + lr, 'facade_lean_cut' + lr, 'building_low_dd'].map((n) => ctx.material(n))); /* (#642 Medium content: above Low the _r outputs, buildings.js leanTier) */
    if (HELD.T !== T || HELD.gfx !== g) { if (HELD.chunks && HELD.gfx === g) for (const ch of HELD.chunks.values()) for (const s of ch.subs || []) g.destroyMesh(s.mesh); HELD.T = T; HELD.gfx = g; HELD.chunks = new Map(); }
    const S = (ctx.S = { W, T, A, chunks: HELD.chunks, live: [], ms: 0, uploads: 0, uploadBytes: 0, ranges: 0, rangeBytes: 0, verts: 0, tris: 0, meshes: 0, vBytes: 0, iBytes: 0, shown: null, seen: new Map(), freed: 0 });
    ctx.MI = { l: ctx.instance(mL), k: ctx.instance(mK), d: ctx.instance(mD) };
    const tex = (w, h, format, data, levels = 1) => { const id = ctx.texture({ width: w, height: h, format, levels }); g.textureData(id, data, { width: w, height: h }); return id; };
    const near = SAMPLER.make({ min: 'nearest', mag: 'nearest' }), lvOf = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
    /* the lean atlas (the city layer's pass, leanAtlas.js, over the same packed atlas) and the facade words */
    ctx.tLean = leanTexture(ctx, A); ctx.tLc = tex(LEAN_CELLS, 2, 'rgba32f', new Float32Array(LEAN_CELLS * 8));
    leanBake(ctx, A); S.leanVer = A.packTex.version;
    ctx.tFac = tex(2, NFAC, 'rgba32f', facHalves()); S.facVer = FAC_UTEX.version; ctx.one8 = tex(1, 1, 'rgba8', new Uint8Array(4)); ctx.one = tex(1, 1, 'rgba32f', new Float32Array(4));
    const sLean = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: 2 });
    for (const m of [ctx.MI.l, ctx.MI.k]) { g.setTexture(m, 'atlasA', ctx.tLean, sLean); g.setTexture(m, 'atlas2', ctx.one8, near); g.setTexture(m, 'lcodes', ctx.tLc, near); g.setTexture(m, 'tFacU', ctx.tFac, near); }
    /* the damage program's (building_low_dd: the colour and data atlases, the damage table, as the city layer binds its cut twin) */
    const W0 = A.map.image.width, H0 = A.map.image.height, m = ctx.MI.d, an = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: W.qName === 'low' ? LOW_ANISO : 8 });
    ctx.tCol = tex(W0, H0, 'srgba8', canvasRows(A.map.image), lvOf(W0, H0)); ctx.tDat = tex(W0, H0, 'rgba8', canvasRows(A.data.image), lvOf(W0, H0)); g.generateMipmaps(ctx.tCol); g.generateMipmaps(ctx.tDat);
    S.colVer = A.map.version; S.datVer = A.data.version;
    ctx.tDmg = tex(1 + DMG_HOLES, DMG_SLOTS, 'rgba32f', DMG.data); S.dmgVer = DMG.tex.version;
    ctx.tAvg = tex(NCELL, A.avg.image.height, 'rgba8', A.avg.image.data); S.avgVer = A.avg.version; ctx.codes = tex(NCELL, 2, 'rgba32f', codeTable());
    g.setTexture(m, 'map', ctx.tCol, an); g.setTexture(m, 'tData', ctx.tDat, an); g.setTexture(m, 'tDmg', ctx.tDmg, near); g.setTexture(m, 'tAvg', ctx.tAvg, near); g.setTexture(m, 'tFacU', ctx.tFac, near);
    g.setTexture(m, 'codes', ctx.codes, near); g.setTexture(m, 'inst', ctx.one, near); g.setParam(m, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    S.up = []; for (const ch of S.chunks.values()) if (ch.subs) { S.up.push(ch); for (const s of ch.subs) makeDraw(ctx, s); } /* (a next flight on the same World: its meshes are in) */
  },
  /* (every page frame: the atlas repainted, the chunks to upload on a budget, what the build side wrote since) */
  stream(ctx, { camera }) {
    const S = ctx.S; if (!S || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, A = S.A, T = S.T;
    if (A.packTex.version !== S.leanVer) { leanBake(ctx, A); S.leanVer = A.packTex.version; }
    if (A.map.version !== S.colVer) { g.textureData(ctx.tCol, canvasRows(A.map.image), { width: A.map.image.width, height: A.map.image.height }); g.generateMipmaps(ctx.tCol); S.colVer = A.map.version; }
    if (A.data.version !== S.datVer) { g.textureData(ctx.tDat, canvasRows(A.data.image), { width: A.data.image.width, height: A.data.image.height }); g.generateMipmaps(ctx.tDat); S.datVer = A.data.version; }
    if (A.avg.version !== S.avgVer) { g.textureData(ctx.tAvg, A.avg.image.data, { width: NCELL, height: A.avg.image.height }); S.avgVer = A.avg.version; }
    if (DMG.tex.version !== S.dmgVer) { g.textureData(ctx.tDmg, DMG.data, { width: 1 + DMG_HOLES, height: DMG_SLOTS }); S.dmgVer = DMG.tex.version; }
    if (FAC_UTEX.version !== S.facVer) { g.textureData(ctx.tFac, facHalves(), { width: 2, height: NFAC }); S.facVer = FAC_UTEX.version; }
    const L = T.chunkList, e = camera.matrixWorld.elements, cx = e[12], cz = e[14], reach = T.view + REACH;
    let added = false; for (let i = S.chunks.size; i < L.length; i++) { S.chunks.set(L[i].m, { c: L[i], subs: null, posV: -1, dmgV: -1 }); added = true; } /* (chunks are only ever added, in order) */
    for (const ch of S.up || []) sync(ctx, ch);
    /* (the chunks within reach looked for again when some were added, the camera moved 50 m, or the budget ran out) */
    if (added || S.more || !S.at || (cx - S.at[0]) ** 2 + (cz - S.at[1]) ** 2 > 2500) {
      S.at = [cx, cz]; S.more = false; let budget = UPLOAD; S.up ||= [];
      for (const ch of S.chunks.values()) {
        if (ch.subs || Math.hypot(ch.c.x - cx, ch.c.z - cz) > reach + ch.c.r) continue;
        if (budget <= 0) { S.more = true; break; }
        budget -= upload(ctx, ch); S.up.push(ch);
      }
    }
    S.ms += performance.now() - t0;
  },
  update(ctx) {
    const S = ctx.S; if (!S) return;
    const t0 = performance.now(), g = ctx.gfx, W = S.W, MI = ctx.MI;
    const nk = S.T.mat?.emissiveIntensity ?? 0, LP = leanParams(nk), IP = instanceParams(nk, 0.5), sm = S.seen;
    for (const mi of [MI.l, MI.k]) setChanged(g, mi, sm.get(mi) || sm.set(mi, {}).get(mi), LP);
    setChanged(g, MI.d, sm.get(MI.d) || sm.set(MI.d, {}).get(MI.d), IP);
    /* (World.highHide: the towns not drawn from high up, three's scene.onBeforeRender in Classic) */
    const on = ctx.on && S.T.group.visible !== false && W.group?.visible !== false && !W.high, nf = NEAR_FIRST.on;
    if (TOWN_FAR.d !== S.lvD) { S.lvD = TOWN_FAR.d; for (const s of S.live) if (s.lv) boxes(ctx, s); } /* (the level distance changed at run time: a diagnostic, the popping check) */
    if (on !== S.shown || nf !== S.nf) { S.shown = on; S.nf = nf; const ids = []; for (const s of S.live) { ids.push(s.d); if (s.dc) ids.push(s.dc); if (nf !== s.nf) boxes(ctx, s); } if (ids.length) g.visibility(ids, on); }
    S.ms += performance.now() - t0;
  },
  dispose(ctx) { for (const s of ctx.S?.live || []) { s.d = 0; s.dc = 0; } /* (the drawables are ctx's, destroyed for it; the meshes stay: HELD) */
    /* (#642 readiness 2: the World gone, back to the hangar: its chunks' meshes go too, as the city's, buildings.js dispose) */
    if (ctx.S && ctx.flight?.world?.disposed && HELD.T === ctx.S.T && HELD.chunks) { const g = HELD.gfx, cs = HELD.chunks; HELD.T = null; HELD.chunks = null;
      Promise.resolve().then(() => { for (const ch of cs.values()) for (const s of ch.subs || []) if (s.mesh) g.destroyMesh(s.mesh); }); } }, /* (after ctx's drawables, destroyed for it once this returns: a mesh is destroyed after its users) */
});

/* a piece's draw boxes (the core's frustum test, Classic's view as far, near-first rank) and its tiles (DRAW_PARTS: the near
   split within NEAR; #642 cull2: past it the same tiles as cull pieces, SG_PARTS_FAR, TILES_FAR) */
export const TILES_FAR = { on: CULL2.on, gap: 300 };
/* (#642 vehicles rest: a piece with the walls' far level always sends its parts, with their levels: ranked near split and
   cull pieces (TILES_FAR) or cull pieces alone (NEAR_FIRST off), never drawn whole, which would draw both levels) */
function boxes(ctx, s) {
  const g = ctx.gfx, far = ctx.S.T.view, nf = NEAR_FIRST.on, lv = s.lv ? TOWN_FAR.d : 0;
  const o = lv ? (nf ? { far: true, gap: TILES_FAR.gap, levels: lv } : { cull: true, gap: TILES_FAR.gap, levels: lv }) : TILES_FAR.on ? { far: true, gap: TILES_FAR.gap } : undefined; s.nf = nf;
  g.drawBox(s.d, s.box, { cull: true, nearFirst: nf, far }); if ((nf || lv) && (s.parts[0].length > 1 || lv)) g.drawParts(s.d, s.parts[0], NEAR, o);
  if (s.dc) { g.drawBox(s.dc, s.box, { cull: true, nearFirst: nf, far }); if ((nf || lv) && (s.parts[1].length > 1 || lv)) g.drawParts(s.dc, s.parts[1], NEAR, o); }
}
/* a piece's drawables (its main triangles, its cut-out cells' triangles), shown as the layer is */
function makeDraw(ctx, s) {
  const q = 1 / PQ, M = [q, 0, 0, 0, 0, q, 0, 0, 0, 0, q, 0, s.c[0], s.c[1], s.c[2], 1], S = ctx.S;
  s.d = ctx.drawable({ mesh: s.mesh, mi: s.dmgd ? ctx.MI.d : ctx.MI.l, transform: M, order: ORDER.world, layers: BITS_T, hidden: true, offset: 0, count: s.nMain || 0 });
  s.dc = s.nCut ? ctx.drawable({ mesh: s.mesh, mi: s.dmgd ? ctx.MI.d : ctx.MI.k, transform: M, order: ORDER.world, layers: BITS_T, hidden: true, offset: s.nMain, count: s.nCut }) : 0;
  boxes(ctx, s); S.live.push(s); const ids = [s.d]; if (s.dc) ids.push(s.dc); ctx.gfx.visibility(ids, !!S.shown);
}
/* a chunk's pieces made and uploaded (returns the bytes); the uv and index arrays dropped after (only the draw side reads them) */
function upload(ctx, ch) {
  const S = ctx.S, g = ctx.gfx, geo = ch.c.m.geometry, A = geo.attributes; let bytes = 0;
  ch.subs = piecesOf(geo);
  for (const s of ch.subs) {
    const n = s.ve - s.vs, b = s.box, bufs = CITY.map((_, k) => conv(k, A, s.vs, n, s.c, geo.userData.shR));
    const mesh = g.createMesh({ vertexCount: n, indexCount: s.ix.length, indexType: 'u16', attributes: ATTRS.city, buffers: bufs, indices: s.ix,
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] } });
    const vb = bufs.reduce((t, x) => t + x.byteLength, 0); bytes += vb + s.ix.byteLength; s.vb = vb; s.ib = s.ix.byteLength; s.nv = n; s.nt = s.ix.length / 3;
    s.mesh = mesh; s.dmgd = false; s.ix = null;
    for (let v = 0; v < n; v++) { const x = A.dmg.array[s.vs + v]; if (x > 0 && x < 255) { s.dmgd = true; break; } }
    makeDraw(ctx, s);
  }
  ch.posV = A.position.version; ch.dmgV = A.dmg.version; A.position.clearUpdateRanges(); A.dmg.clearUpdateRanges();
  A.uv.array = new Float32Array(0); geo.index.array = new geo.index.array.constructor(0); S.freed += n0(geo); S.uploads++; S.uploadBytes += bytes;
  return bytes;
}
const n0 = (geo) => geo.attributes.position.count;
/* what the build side wrote into a chunk since it was sent: positions (relayout) and dmg bytes (destruction.js setFlag), each by its
   update ranges (in elements) or whole, to the pieces they fall in */
const SYNC = [['position', 0, 3, 'posV'], ['dmg', 5, 1, 'dmgV']];
function sync(ctx, ch) {
  const A = ch.c.m.geometry.attributes; if (A.position.version === ch.posV && A.dmg.version === ch.dmgV) return;
  for (const [name, k, item, vk] of SYNC) {
    const a = A[name]; if (a.version === ch[vk]) continue;
    ch[vk] = a.version;
    const R = a.updateRanges.length ? a.updateRanges.map((r) => [r.start / item, r.count / item]) : [[0, a.count]];
    for (const [v0, n] of R) send(ctx, ch, k, v0, n);
    a.clearUpdateRanges();
  }
}
function send(ctx, ch, k, v0, n) {
  const S = ctx.S, g = ctx.gfx, A = ch.c.m.geometry.attributes, stride = CITY[k].stride, e = v0 + n;
  for (const s of ch.subs) {
    const a = Math.max(v0, s.vs), b = Math.min(e, s.ve); if (b <= a) continue;
    const bytes = conv(k, A, a, b - a, s.c); g.meshData(s.mesh, k, bytes, (a - s.vs) * stride); S.ranges++; S.rangeBytes += bytes.byteLength;
    if (k === 5 && !s.dmgd) for (let v = 0; v < b - a; v++) { const x = bytes[v * 4]; if (x > 0 && x < 255) { s.dmgd = true; if (s.d) g.setMaterial(s.d, ctx.MI.d); if (s.dc) g.setMaterial(s.dc, ctx.MI.d); break; } } /* (a damage slot: the carving program for both, as the city's geo.dmgd) */
  }
}
// ---------------- the railways ----------------
const colOf = (c) => [c.r, c.g, c.b];
registerLayer({
  id: RAILS, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns; if (!T?.railMats) return;
    const g = ctx.gfx, [mS] = await Promise.all(OUTPUTS[RAILS].map((n) => ctx.material(n)));
    const R = (ctx.R = { W, T, items: [], at: null, sig: '', shown: null, ms: 0, tris: 0, bytes: 0, made: 0 });
    R.mi = new Map();
    for (const [k, m, po] of [['ballast', T.railMats.ballast, [-1, -4]], ['steel', T.railMats.steelM, [-1, -6]]]) {
      const mi = ctx.instance(mS); g.setParam(mi, 'albedo', 'float4', [...colOf(m.color), m.metalness ?? 0]); g.setParam(mi, 'emis', 'float4', [0, 0, 0, m.roughness ?? 1]);
      g.setState(mi, { polygonOffset: po }); R.mi.set(m, mi);
    }
  },
  stream(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), L = R.T.railChunks || [], e = camera.matrixWorld.elements, cx = e[12], cz = e[14], V = R.T.railView || { steel: 600, ballast: 4000 };
    let added = false; for (let i = R.items.length; i < L.length; i++) { R.items.push({ c: L[i], d: 0, n: 0, v: false, sig: -1 }); added = true; }
    /* (uploaded once within its distance + REACH, as Classic uploads a square the first time it draws it: looked at again when
       squares were added or the camera moved 50 m) */
    if (added || !R.upAt || (cx - R.upAt[0]) ** 2 + (cz - R.upAt[1]) ** 2 > 2500) { R.upAt = [cx, cz]; for (const it of R.items) if (!it.d && Math.hypot(it.c.x - cx, it.c.z - cz) - it.c.r < (it.c.steel ? V.steel : V.ballast) + REACH) railItem(ctx, it); }
    clip(ctx);
    R.ms += performance.now() - t0;
  },
  update(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, T = R.T, W = R.W, e = camera.matrixWorld.elements, cx = e[12], cz = e[14];
    const on = ctx.on && T.group.visible !== false && W.group?.visible !== false && !W.high;
    const moved = !R.at || (cx - R.at[0]) ** 2 + (cz - R.at[1]) ** 2 >= 400, all = on !== R.shown;
    if (moved || all || R.fresh) {
      if (moved) R.at = [cx, cz]; R.shown = on; R.fresh = false;
      const ids = [], vs = [], V = T.railView || { steel: 600, ballast: 4000 };
      for (const it of R.items) {
        if (!it.d) continue;
        const c = it.c, d = Math.hypot(c.x - cx, c.z - cz) - c.r, v = on && it.n > 0 && d < (c.steel ? V.steel : V.ballast) && (!c.coarse || (c.coarse > 0) === d >= RAIL_COARSE_D);
        if (v !== it.v || all) { it.v = v; ids.push(it.d); vs.push(v); }
      }
      if (ids.length) g.visibility(ids, vs);
    }
    R.ms += performance.now() - t0;
  },
});
const RAIL_COARSE_D = 1500; /* (realBuildings.js: the coarse ballast past it, the fine one within) */
const RATTR = [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }];
function railItem(ctx, it) {
  const R = ctx.R, g = ctx.gfx, c = it.c, geo = c.m.geometry, P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array, nv = P.length / 3, nt = I.length / 3;
  geo.boundingBox || geo.computeBoundingBox(); const bb = geo.boundingBox, b = [bb.min.x - 1, bb.min.y - 1, bb.min.z - 1, bb.max.x + 1, bb.max.y + 1, bb.max.z + 1];
  const mesh = ctx.mesh({ vertexCount: nv, indexCount: I.length, indexType: I.BYTES_PER_ELEMENT === 4 ? 'u32' : 'u16', attributes: RATTR, buffers: [P, N], indices: I,
    aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] } });
  /* (each triangle's middle, for the layout's window: clip) */
  const mid = new Float32Array(nt * 2); for (let t = 0; t < nt; t++) { let x = 0, z = 0; for (let j = 0; j < 3; j++) { const v = I[t * 3 + j]; x += P[v * 3]; z += P[v * 3 + 2]; } mid[t * 2] = x / 3; mid[t * 2 + 1] = z / 3; }
  const d = ctx.drawable({ mesh, mi: R.mi.get(c.m.material), transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], order: ORDER.world, layers: BITS.world, hidden: true, offset: 0, count: I.length });
  g.drawBox(d, b, { cull: true }); R.tris += nt; R.bytes += P.byteLength + N.byteLength + I.byteLength; R.fresh = true;
  Object.assign(it, { mesh, d, I, mid, n: I.length, v: false, sig: '' }); R.made = (R.made || 0) + 1;
  ctx.letGo(geo); /* (#642 keep meshes: kept for the World; the chunk's arrays let go (gpuFree.js coreSent): its index stays here, it.I, for clip) */
}
/* the layout window's bits (layout/runtime.js U: layBits, layWin): a rail triangle whose middle is in a chunk it has on is left out
   (Classic discards those pixels: layout.clip); the index written again where that changes */
function clip(ctx) {
  const R = ctx.R, L = R.W.layout, U = L?.U; if (!U) return;
  const B = U.layBits.value, w = U.layWin.value, K = (R.layK ||= { B: new Uint32Array(B.length), w: [NaN, 0, 0, 0], ver: 0 });
  let same = w.x === K.w[0] && w.y === K.w[1] && w.z === K.w[2] && w.w === K.w[3]; for (let i = 0; same && i < B.length; i++) same = B[i] === K.B[i];
  if (!same) { K.B.set(B); K.w = [w.x, w.y, w.z, w.w]; K.ver++; }
  const sig = K.ver; if (sig === R.sig && !R.fresh) return; /* (the window's bits as last seen; R.fresh: a square uploaded since) */
  R.sig = sig;
  const inLay = (x, z) => { const i = Math.floor((x - w.x) / w.z), j = Math.floor((z - w.y) / w.z); if (i < 0 || j < 0 || i >= w.w || j >= w.w) return false; const b = j * w.w + i; return ((B[b >>> 5] >>> (b & 31)) & 1) !== 0; };
  const g = ctx.gfx;
  for (const it of R.items) {
    if (!it.d || it.sig === sig) continue; it.sig = sig;
    const I = it.I, nt = I.length / 3, out = new I.constructor(I.length); let n = 0;
    for (let t = 0; t < nt; t++) if (!inLay(it.mid[t * 2], it.mid[t * 2 + 1])) { out[n++] = I[t * 3]; out[n++] = I[t * 3 + 1]; out[n++] = I[t * 3 + 2]; }
    if (n === it.n && n === I.length) continue;
    g.meshData(it.mesh, 'index', out.subarray(0, Math.max(n, 3)), 0); g.drawRange(it.d, 0, n); it.n = n; R.fresh = true;
  }
}

// ---------------- the river ----------------
/* the Colorado's ribbon (realBuildings.js buildRivers: a place's rivers above the World's water level; MeshStandardMaterial,
   its colour, roughness 0.3, a drifting normal map of ripples, envMapIntensity 0.5) -> river_low: the diffuse light per
   vertex, the ripples from one read of the same normal map (uploaded once, mipmapped: flat far off as Classic's), the sky's
   reflection and the sun's glint on them per pixel; the drift (realBuildings.js update: the map's offset) sent while shown */
const RVATTR = [...RATTR, { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }];
registerLayer({
  id: RIVER, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns, o = T?.river; if (!o?.geometry) return;
    const g = ctx.gfx, [mS] = await Promise.all(['river_low'].map((n) => ctx.material(n))), geo = o.geometry, m = o.material, nm = m.normalMap;
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, UV = geo.attributes.uv.array, I0 = geo.index.array, I = I0.length > 0 && P.length / 3 <= 65535 ? Uint16Array.from(I0) : Uint32Array.from(I0);
    geo.boundingBox || geo.computeBoundingBox(); const bb = geo.boundingBox, b = [bb.min.x - 1, bb.min.y - 1, bb.min.z - 1, bb.max.x + 1, bb.max.y + 1, bb.max.z + 1];
    const mesh = ctx.mesh({ vertexCount: P.length / 3, indexCount: I.length, indexType: I.BYTES_PER_ELEMENT === 4 ? 'u32' : 'u16', attributes: RVATTR, buffers: [Float32Array.from(P), Float32Array.from(N), Float32Array.from(UV)], indices: I,
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] } });
    const mi = ctx.instance(mS); g.setParam(mi, 'albedo', 'float4', [...colOf(m.color), m.metalness ?? 0]); g.setParam(mi, 'emis', 'float4', [0, 0, 0, m.roughness ?? 1]);
    const c = nm.image, tex = ctx.texture({ width: c.width, height: c.height, format: 'rgba8', levels: Math.floor(Math.log2(c.width)) + 1, webUpload: true });
    g.uploadImage(tex, c); g.generateMipmaps(tex);
    g.setTexture(mi, 'map', tex, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: LOW_ANISO }));
    o.updateMatrixWorld(); ctx.V = { W, T, o, nm, mi, d: ctx.drawable({ mesh, mi, transform: o.matrixWorld.elements, order: ORDER.world, layers: BITS.world, hidden: true }), shown: null, tris: I.length / 3, off: NaN };
    g.drawBox(ctx.V.d, b, { cull: true });
  },
  update(ctx) {
    const V = ctx.V; if (!V) return;
    const on = ctx.on && V.o.visible !== false && V.T.group.visible !== false && V.W.group?.visible !== false && !V.W.high;
    if (on !== V.shown) { V.shown = on; ctx.gfx.visibility([V.d], on); }
    if (on && V.nm.offset.y !== V.off) { /* (the drift: v flipped, as the canvas's rows are the core's) */
      V.off = V.nm.offset.y; ctx.gfx.setParam(V.mi, 'uvT', 'float4', [V.nm.repeat.x, -V.nm.repeat.y, V.nm.offset.x, -V.off]); }
  },
});

/* what the towns' meshes hold in the core (tools: the PR's memory figures) */
export function townsStats() {
  const o = { chunks: 0, meshes: 0, verts: 0, tris: 0, vBytes: 0, iBytes: 0 };
  for (const ch of HELD.chunks?.values() || []) if (ch.subs) { o.chunks++; for (const s of ch.subs) { o.meshes++; o.verts += s.nv; o.tris += s.nt; o.vBytes += s.vb; o.iBytes += s.ib; } }
  return o;
}
