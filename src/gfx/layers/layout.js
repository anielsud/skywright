// The baked layout's draw side for the render core (#642 P3): world.layout.group, the streets and ground of the baked
// layout (src/layout/runtime.js), drawn with the owned materials (the lean outputs since #642 ground adopt: outOf, OUTS;
// the game's programs they replace in brackets):
//   the ground, cliff chunks (layoutGround)           terrain_low_rot_lean* (groundKit.js groundPick: per mesh and place)
//     in a city at Ultra (#642 ultra ground)          terrain_low_rot_pave* (lotPaving.js; quality.js GROUND_LOOK.pave)
//   alleys, gravel, pavers (layoutRoad|false|groundFade) road_low_vl, road_low_vl_fade on a fading chunk's steps
//   ballast (layoutRoad|false)                        road_low_vl
//   the carriageway and its markings                  ROAD_V, ROAD_FORM (layoutRoad|true|groundFade: two drawables a mesh,
//                                                     the triangles that keep every value in variables, then the rest)
//   pavements and kerbs (sidewalk3-lean|groundFade)   street_low_walk_lean (day), _lean_lamp (night), _lean_fade (fading)
//   gravel tracks (path3-<region>-lean|groundFade)    path_low_fade
//   the skirts (terrain3-detail-real-lean)            terrain_low_lean* (both sides)
// Build side (shared): the workers mesh each chunk and work out what it is drawn with (layout/layoutWork.js, draw.js); in
// New mode they also turn the carriageway's markings coordinates (aM0..aM9) into a record id per vertex and a record
// table (layout/roadRecords.js). runtime.js keeps a chunk's arrays (c.d: it draws a chunk again from them when it
// changes level, and merges a block's coarse chunks from them), as Classic does; in New mode it makes no three geometry,
// mesh or material for them and tells this side instead (Layout.sink): chunk(c, level) when a chunk is drawn at a level,
// block(B) when a block of coarse chunks is merged again (or emptied), skirts() when the skirts are, drop(c) when a chunk
// is dropped. Each call runs inside runtime.js's own budgeted stage (lay.show, lay.merge), so the uploads are counted
// in the frame's streaming budget as Classic's mesh making was. The core keeps the only copy of the merged arrays.
// Per frame (update), what three's renderer did with these meshes: a fine chunk fading in or out (#521) drawn with its
// fade step's material instance (runtime.js fadeStep's materials: L.fadeSet), the parameters from the game's material
// objects when they change, and every drawable's visibility (one record: the layer shown, its textures in).
// Not here (still three objects in New mode, drawn by their own layers): the layout's water (water.js), retaining walls,
// railways and tunnel portals (layoutStructures.js).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor, terrainParams, groundParams, vals, GROUND, groundOutputs, groundPick, terrainNeed, leanOutputs, NEED } from './groundKit.js';
import { lotPaving, snapAngles } from './lotPaving.js';
import { GROUND_LOOK, groundCfg } from '../quality.js';
import { SAMPLER } from '../gfx.js';
import { CULL2 } from './pieces.js';
import { boxOf, lay } from '../../layout/gpuParts.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other). warm: false: GROUND.old's
   outputs, the programs before, drawn only by that diagnostic switch: declared, not warmed */
export const OUTPUTS = {
  'world.layout.group': [{ output: 'terrain_low_rot_lean', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_m', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_s', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_f', needs: ['rock'] }, { output: 'terrain_low_rot', warm: false }, { output: 'terrain_low_rot_pave', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_m', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_s', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_lean', needs: ['!rock'] }, { output: 'terrain_low_lean_m', needs: ['!rock'] }, { output: 'terrain_low_lean_s', needs: ['!rock'] }, { output: 'terrain_low_lean_f', needs: ['rock'] }, { output: 'terrain_low', warm: false }, 'path_low_fade', { output: 'road_low', warm: false }, { output: 'road_low_fade', warm: false }, { output: 'road_low_marks', warm: false }, 'road_low_marks_vl', { output: 'road_low_marks_vlp', warm: false }, 'road_low_marks_vlp_vl', 'road_low_vl', 'road_low_vl_fade', { output: 'street_low_walk_lean', needs: ['unlit'] }, 'street_low_walk_lean_fade', { output: 'street_low_walk_lean_lamp', needs: ['lamps'] }, { output: 'street_low_walkfade', warm: false }],
};

// the carriageway's materials (road_low.mat; both read the reduced records roadRecords.js makes): road_low_marks_vlp, the
// variables-only program, for the triangles whose values all fit in variables (roadRecords.js vq: from part.vAt on in
// its index), road_low_marks (form d, with the record path) for the rest. On the Adreno the record path costs 15-19 ms
// a full screen even where no pixel takes it (#642 "Road markings, tablet bench"): the cheap program wherever it can
// (#642 ground adopt) both lit per vertex (light_vertex.glsl, S = s * A: the same light either side of the split), the
// ground fade kept in both (without its dead rock bands): one output for every fade step, so a tarmac mesh never
// changes material (road_low.mat requires uv0 / uv1 the tarmac's mesh doesn't have: 0x319 on every swap, STATUS.md)
export const ROAD_FORM = 'road_low_marks_vl', ROAD_V = 'road_low_marks_vlp_vl';
const ROAD_OLD = { [ROAD_FORM]: 'road_low_marks', [ROAD_V]: 'road_low_marks_vlp' }; /* (GROUND.old's: the game's before) */
const tarmacOut = (v) => (GROUND.old ? ROAD_OLD[v ? ROAD_V : ROAD_FORM] : v ? ROAD_V : ROAD_FORM);
/* (the carriageway's drawables shown: off only for the renderer diagnostics' "B hide roads" row, src/gfxDiag.js) */
/* (plain: the carriageway's triangles drawn with the alleys' instance (road_low_vl: the same triangles, no record reads in
   its vertex stage, no markings): the renderer diagnostics' 'roads plain' rows, #642 vertex cost) */
export const ROADS = { on: true, plain: false };
const FADE_N = 12; // (runtime.js FADE_N: a fading chunk's steps; c.gfStep >= FADE_N is its own look)
const ID = 'world.layout.group', LAY = BITS.world | BITS.ground; /* (the ground's stats class, as terrain and tiles: there is no BITS.layout) */
const NEAR = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
const SURF_KIND = ['ground', 'alley', 'gravel', 'pavers', 'ballast']; // (runtime.js matList, the surface's groups)
// the outputs (#642 ground adopt): the ground, cliffs and skirts by groundKit.js groundPick (per drawable: its box and
// the place); the rest by kind, fade step and the lamps (outOf). Every output a kind can switch to, loaded at create
// (the lean ones warm-drawn); the last of each list is the game's before (GROUND.old)
const FAM = { ground: 'terrain_low_rot', cliff: 'terrain_low_rot', skirt: 'terrain_low' };
const PAVE = new Set(leanOutputs('terrain_low_rot_pave')); /* (#642 ultra ground: lotPaving.js) */
const PAVED = ['road_low_vl', 'road_low_vl_fade', 'road_low_fade'];
const OUTS = { ground: groundOutputs('terrain_low_rot'), cliff: groundOutputs('terrain_low_rot'), skirt: groundOutputs('terrain_low'), alley: PAVED, gravel: PAVED, pavers: PAVED,
  ballast: ['road_low_vl', 'road_low'], walk: ['street_low_walk_lean', 'street_low_walk_lean_lamp', 'street_low_walk_lean_fade', 'street_low_walkfade'], track: ['path_low_fade'],
  tarmac: [ROAD_FORM, ROAD_V, ROAD_OLD[ROAD_FORM], ROAD_OLD[ROAD_V]] };
const oldOf = (kind) => OUTS[kind][OUTS[kind].length - 1];
const TARMAC_UV = [{ slot: 'uv0', type: 'f32x2', buffer: 1, offset: 0, stride: 12 }, { slot: 'uv1', type: 'f32x2', buffer: 1, offset: 0, stride: 12 }]; /* (Sink.mesh alias) */
const FADES = new Set(['alley', 'gravel', 'pavers', 'tarmac', 'walk', 'track']); // (fadeStep's: the ground and ballast keep theirs)

// the uniforms a three material's program takes: its userData.U and what its onBeforeCompile hooks add (roadMat's tDet and
// uYellow, groundFade's imagery and uGF, the fog): the same live { value } objects Classic's program reads
const UNI = new WeakMap();
function uniOf(m) {
  let U = UNI.get(m); if (U) return U;
  const sh = { uniforms: {}, vertexShader: '', fragmentShader: '', defines: {} };
  try { m.onBeforeCompile?.(sh, null); } catch { /* (a hook that needs a renderer: its userData.U only) */ }
  U = { ...(m.userData?.U || {}), ...sh.uniforms }; UNI.set(m, U); return U;
}
const col3 = (c, k = 1) => [c.r * k, c.g * k, c.b * k];
const u = (U, k, d) => U[k]?.value ?? d;

/* (#642 ground adopt) the fine chunks' pavements and carriageway are lit per vertex: their long triangles (a block's
   kerb strip, a lane's run between junctions) are cut by longest-edge bisection to edges of at most SPLIT.len m on the
   draw side, so the Gouraud sheen of a low sun follows the per-pixel one (every attribute is linear over a triangle and
   a midpoint takes the mean: nothing else in the picture moves; triangles are cheap, CONVENTIONS.md "Cheap ground
   programs"), where the chunk is meshed (layout/gpuParts.js SPLIT_LEN, kern/layout.cpp). Coarse blocks are seen from far: left as they
   are. on: false, at run time: the triangles as built, for chunks drawn from then */
export const SPLIT = { on: true };
/* (#642 cull2) cull pieces: each drawable's triangles ordered by 125 m (a fine chunk) or 250 m (a block of coarse chunks) squares
   of the ground (layout/gpuParts.js SQ_FINE, SQ_BLOCK: ordered where the chunk is meshed, a block's chunks' squares laid together here), in Z order (neighbouring squares next in the index), each square a piece with
   its box (DRAW_PARTS cull): the core draws the squares in view only, neighbours joined in one draw, runs at most
   PIECES.gap triangles apart joined too. Before, a chunk partly in view ran every vertex: 42-53% of the layout's
   triangles were outside the frustum (vertcount.py). on: false (at run time: #642 cull2's tablet row 'A/B ground whole', since replaced) the same
   reordered triangles drawn whole */
export const PIECES = { on: CULL2.on, gap: 400 };
/* (#642 readiness 2) the hold (Sink.hold): off, a chunk's first drawing cuts today's ground at once, as before (a run-time
   switch for the before and after: tools/gfx/holes.py) */
export const HOLD = { on: true };
/* (#642 lod-far) the 6 m split only near the camera: a fine chunk's pavements and carriageway hold two levels over shared
   vertices (splitLong appends its midpoints after the chunk's own): its triangles as built (the far level) and the same
   triangles cut (the near level), each a set of cull pieces with the same boxes, the near level's drawn within LEVELS.d m
   of a piece's box and the far level's beyond (DRAW_PARTS levels, gfx/core/drawbox.inl). A piece is a square of the
   triangles as built; a cut triangle stays with its parent's square, so the two levels of a piece cover the same ground
   and the switch leaves no gap and no overlap. The levels differ only in where the per-vertex light is sampled (the
   Gouraud sheen of a low sun along a long kerb strip), which is sub-pixel past the ring; no hysteresis is needed for
   that. LEVELS.plain: the carriageway's far level drawn by the plain road program (road_low_vl, no record reads, no
   markings: the marked program's 15 texel fetches a vertex). d: a run-time switch (pieces sent again), Infinity: the
   split everywhere, as before (the diagnostics' rows, src/gfxDiag.js) */
export const LEVELS = { on: CULL2.on && globalThis.__skyLodFar !== false, d: 300, plain: globalThis.__skyRoadPlain === true }; /* (plain off: at 300 m the avenues' crossings and lane lines still show, pictures #642 lod-far) */
const boxArr = (a) => [a.center[0] - a.half[0], a.center[1] - a.half[1], a.center[2] - a.half[2], a.center[0] + a.half[0], a.center[1] + a.half[1], a.center[2] + a.half[2]];
const aabbOf = (boxes) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const q of boxes) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k + 3]); }
  if (!(b[3] >= b[0])) return { center: [0, -1e4, 0], half: [1, 1, 1] };
  return { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + 1, (b[4] - b[1]) / 2 + 1, (b[5] - b[2]) / 2 + 1] }; };
class Sink {
  constructor(ctx, L) {
    this.ctx = ctx; this.g = ctx.gfx; this.kit = ctx.kit; this.L = L;
    this.fine = new Map(); /* chunk -> { meshes, draws: [{ id, kind }], tmi, tex, step } */ this.blocks = new Map(); /* block -> the same */ this.skirt = null;
    this.shared = new Map(); /* kind:step -> { mi, mat, ok } */ this.recSt = []; this.seen = new WeakSet();
    this.held = new Set(); /* (chunks drawn by runtime.js whose first drawing waits on this side: hold) */ this.retired = []; /* (blocks merged again, drawn till their chunks are drawable again elsewhere: update) */
  }
  // ---- material instances ----
  // the three material Classic draws a kind with at a fade step (FADE_N: its own)
  matOf(kind, step) {
    const L = this.L; if (kind === 'skirt') return L.mats.skirt; if (kind === 'cliff') return L.matCliff;
    if (step < FADE_N && FADES.has(kind)) return L.fadeSet(step)[kind];
    return L.mats[kind];
  }
  // the output a drawable of a kind is drawn with at a step (#642 ground adopt): box, its world box (the terrain kinds)
  outOf(kind, step, box) {
    if (FAM[kind]) { const mat = this.matOf(kind, FADE_N), need = terrainNeed(kind === 'cliff' ? uniOf(mat) : mat.userData.U, box); return groundPick(kind === 'ground' && this.ctx.pave && GROUND_LOOK.pave && !(need & NEED.R) ? 'terrain_low_rot_pave' : FAM[kind], need); }
    if (GROUND.old) return oldOf(kind);
    const fade = FADES.has(kind) && step < FADE_N;
    if (kind === 'walk') return fade ? 'street_low_walk_lean_fade' : u(uniOf(this.matOf(kind, FADE_N)), 'rLamp', 0) > 0 ? 'street_low_walk_lean_lamp' : 'street_low_walk_lean';
    if (kind === 'track') return 'path_low_fade';
    return fade ? 'road_low_vl_fade' : 'road_low_vl'; /* (alleys, gravel, pavers; ballast, which never fades) */
  }
  // the shared instance of a kind at a step drawn with an output (made once)
  inst(kind, step, out) {
    if (!FADES.has(kind)) step = FADE_N; const k = kind + ':' + step + ':' + out; let r = this.shared.get(k); if (r) return r;
    const mat = this.matOf(kind, step), mi = this.ctx.instance(this.ctx.M[out]); r = { mi, mat, kind, out, step, ok: false }; this.shared.set(k, r);
    this.state(mi, mat, kind); if (PAVE.has(out)) this.g.setTexture(mi, 'paveA', this.ctx.pave, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: this.kit.aniso })); r.ok = this.params(mi, mat, kind); return r;
  }
  state(mi, mat, kind) {
    if (kind === 'skirt') this.g.setState(mi, { cull: 'none' });
    else if (mat.polygonOffset) this.g.setState(mi, { polygonOffset: [mat.polygonOffsetFactor, mat.polygonOffsetUnits] });
  }
  // every parameter and sampler of a kind's owned material from its three material; false while a texture is not in
  params(mi, mat, kind, rec = null) {
    const kit = this.kit;
    if (kind === 'ground' || kind === 'cliff' || kind === 'skirt') return terrainParams(kit, mi, kind === 'cliff' ? { ...mat, userData: { U: { ...mat.userData.U, ...uniOf(mat) } } } : mat);
    const U = uniOf(mat), gp = groundParams(U), gt = kit.gTables(U), sm = kit.sentOf(mi);
    if (sm.get('gTables') !== 't' + gt) { this.g.setTexture(mi, 'gTables', gt, NEAR); sm.set('gTables', 't' + gt); }
    let ok = kit.bind(mi, 'satHi', u(U, 'satHi', null) || this.ctx.white);
    const em = col3(mat.emissive || { r: 0, g: 0, b: 0 }, mat.emissiveIntensity ?? 1), uGF = [u(U, 'uGF', 1)];
    if (kind === 'walk') {
      kit.set(mi, [['emissive', em], ['rA', [u(U, 'rRegion', 0), u(U, 'rWear', 0), u(U, 'rLay', 0), u(U, 'rLW', 0)]], ['rB', [u(U, 'rYellow', 0), u(U, 'rLit', 0), u(U, 'rCity', 0), u(U, 'rLamp', 0)]],
        ['rDash', vals(u(U, 'rDash', null), 4)], ['rTint', u(U, 'rTint', null) ? vals(U.rTint.value, 3) : [1, 1, 1]], ['uGF', uGF], ['layWin', kit.layWin()], ['rough', [mat.roughness, mat.metalness]], ...gp]);
      const lb = kit.layBits(); if (sm.get('layBits') !== 't' + lb) { this.g.setTexture(mi, 'layBits', lb, NEAR); sm.set('layBits', 't' + lb); }
      return kit.bind(mi, 'surfTex', u(U, 'sD', null)) && ok;
    }
    if (kind === 'track') {
      const ps = u(U, 'pSize', { x: 1, y: 1 });
      kit.set(mi, [['emissive', em], ['pTint', vals(u(U, 'pTint', null), 3)], ['gTint', vals(u(U, 'gTint', null), 3)], ['pShape', [ps.x, ps.y, u(U, 'pVary', 0), u(U, 'pJoint', 0)]], ['rLamp', [u(U, 'rLamp', 0)]], ['uGF', uGF], ...gp]);
      ok = kit.bind(mi, 'pD', u(U, 'pD', null)) && ok; return kit.bind(mi, 'gD', u(U, 'gD', null)) && ok;
    }
    // (the roads: road_low*)
    kit.set(mi, [['diffuse', col3(mat.color)], ['emissive', em], ['uYellow', [u(U, 'uYellow', 0)]], ['uGF', uGF], ['rough', [mat.roughness, mat.metalness]], ...gp]);
    const rt = rec || this.ctx.zero; if (sm.get('roadRec') !== 't' + rt) { this.g.setTexture(mi, 'roadRec', rt, NEAR); sm.set('roadRec', 't' + rt); }
    return kit.bind(mi, 'tDet', u(U, 'tDet', null)) && ok;
  }
  // a tarmac part's two instances (form d, variables only): the same parameters, its record table
  tparams(R) { const a = this.params(R.tmi, R.tmat, 'tarmac', R.tex), f = R.fmi ? this.params(R.fmi, R.tmat, 'tarmac', R.tex) : true; return this.params(R.vmi, R.tmat, 'tarmac', R.tex) && a && f; }
  // ---- meshes ----
  // a core mesh from arrays: attrs [[slot, type, array]], idx; its bytes counted as an upload
  /* (alias: attributes declared over another's bytes, no memory: the carriageway's uv0 and uv1, which road_low_marks* require only
     as interpolants their vertex stage writes before any use (road_low.mat), over its normals; Filament formatted 'missing required
     attributes' for every tarmac drawable made, #642 cull2) */
  mesh(attrs, idx, box, alias = []) {
    let bytes = idx.byteLength; for (const [, , A] of attrs) bytes += A.byteLength;
    const n = attrs[0][2].length / 3, id = this.g.createMesh({ vertexCount: n, indexCount: idx.length, indexType: idx instanceof Uint32Array ? 'u32' : 'u16',
      attributes: [...attrs.map(([slot, type], i) => ({ slot, type, buffer: i, offset: 0, stride: 0 })), ...alias], buffers: attrs.map((a) => a[2]), indices: idx, aabb: box });
    this.kit.note(bytes); return id;
  }
  // a drawable of a mesh's range; box: the mesh's world box (groundPick's, the terrain kinds). tarmac: its instance mi
  draw(R, mesh, kind, box, offset = 0, count = 0xffffffff, mi = 0, parts = null, level = null) {
    const r = kind === 'tarmac' ? null : this.inst(kind, R.step ?? FADE_N, this.outOf(kind, R.step ?? FADE_N, box));
    const id = this.g.createDrawable({ mesh, mi: r ? r.mi : mi, offset, count, order: ORDER.ground, layers: LAY, hidden: true });
    const pc = level ? parts : parts && parts.length > 1 ? parts : null;
    if (level) this.levelParts(id, pc, level); else if (pc && PIECES.on) this.g.drawParts(id, pc, 0, { cull: true, gap: PIECES.gap });
    R.draws.push({ id, kind, r, box, sent: false, pc, level, lvD: LEVELS.d }); return id; /* (r: its shared instance's record, for its ok and output) */
  }
  /* (#642 lod-far) a level drawable's pieces: within / beyond LEVELS.d; d Infinity: the near level everywhere, the far one
     a piece of no triangles (drawn nowhere) */
  levelParts(id, pc, level) {
    if (Number.isFinite(LEVELS.d)) this.g.drawParts(id, pc, LEVELS.d, { cull: true, gap: PIECES.gap, level });
    else this.g.drawParts(id, level === 'within' ? pc : [{ offset: pc[0].offset, count: 0, box: pc[0].box }], 0, { cull: true, gap: PIECES.gap });
  }
  // a part (tarmac, walk, track) of one fine chunk, its arrays as the worker made them, or of a block's coarse ones, laid end to end
  part(R, name, list, step) {
    if (!list.length) return; const one = list.length === 1, tarmac = name === 'tarmac'; let pos, nrm, idx, A = {}, tab = null, pc;
    if (one) { const p = list[0]; ({ pos, nrm, idx, pc } = p); for (const k in p.attrs) A[k] = p.attrs[k][0]; tab = p.rec; }
    else {
      let nv = 0, ni = 0, rows = 0, o = 0, row = 0; for (const p of list) { nv += p.pos.length / 3; ni += p.idx.length; rows += p.rec?.h || 0; }
      pos = new Float32Array(nv * 3); nrm = new Float32Array(nv * 3); idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni); for (const k in list[0].attrs) A[k] = new Float32Array(nv * list[0].attrs[k][1]);
      if (tarmac) tab = { table: new Float32Array(2040 * rows * 4), w: 2040, h: rows }; /* (the record tables stacked row by row; each chunk's ids moved past the rows before it) */
      const base = []; for (const p of list) { const n = p.pos.length / 3; base.push(o); pos.set(p.pos, o * 3); nrm.set(p.nrm, o * 3);
        for (const k in A) { const [X, size] = p.attrs[k]; if (k === 'rid' && row) { const b = row * 102, D = A.rid; for (let i = 0; i < n; i++) D[o + i] = X[i] + b; } else A[k].set(X, o * size); }
        if (tarmac) { const r = p.rec; for (let y = 0; y < r.h; y++) tab.table.set(r.table.subarray(y * r.w * 4, (y + 1) * r.w * 4), (row + y) * 2040 * 4); row += r.h; }
        o += n; }
      const a = lay(list.map((p, i) => ({ idx: p.idx, base: base[i], pc: p.pc[0] })), idx, 0), b = lay(list.map((p, i) => ({ idx: p.idx, base: base[i], pc: p.pc[1] })), idx, a.end); pc = [a.pc, b.pc, [], []]; /* (the parts' form d triangles first, then their variables-only ones: one range each) */
    }
    for (const p of list) if (p.rec?.table && p.st && !this.seen.has(p.rec.table)) { this.seen.add(p.rec.table); this.recSt.push(p.st); if (this.recSt.length > 2000) this.recSt.shift(); }
    const attrs = [['position', 'f32x3', pos], ['custom0', 'f32x3', nrm]];
    if (tarmac) attrs.push(['custom1', 'f32x1', A.rid]); else attrs.push(['uv0', 'f32x2', A.uv], ['custom1', 'f32x3', A.rinfo], ['custom2', 'f32x4', A.rjunc]);
    const bx = aabbOf(list.map((p) => p.box)), m = this.mesh(attrs, idx, bx, tarmac ? TARMAC_UV : []), box = boxArr(bx), at = (L) => [L[0].offset, L[L.length - 1].offset + L[L.length - 1].count - L[0].offset]; R.meshes.push(m);
    /* (#642 lod-far: a fine part's index holds two levels: the near one, drawn only within the ring, and the far one beyond it; one of them alone where the switches say so) */
    const cut = one && list[0].cut, lv = cut && SPLIT.on && LEVELS.on && CULL2.on, [a0, a1] = cut && !SPLIT.on ? [pc[2], pc[3]] : [pc[0], pc[1]], [f0, f1] = lv ? [pc[2], pc[3]] : [[], []];
    const put = (L, mi, level) => { if (!L.length) return 0; const [o, n] = at(L); return this.draw(R, m, name, box, o, n, mi, CULL2.on ? L : null, lv ? level : null); };
    if (!tarmac) { put(a0, 0, 'within'); put(f0, 0, 'beyond'); return; }
    const g = this.g, t = g.createTexture({ width: tab.w || 1, height: tab.h || 1, format: 'rgba32f' }); g.textureData(t, tab.table.length ? tab.table : new Float32Array(4), { width: tab.w || 1, height: tab.h || 1 }); this.kit.note(tab.table.byteLength); R.tex = t;
    R.tmat = this.matOf('tarmac', step); R.told = GROUND.old; R.tmi = g.createInstance(this.ctx.M[tarmacOut(false)]); R.vmi = g.createInstance(this.ctx.M[tarmacOut(true)]);
    if (lv && LEVELS.plain) R.fmi = g.createInstance(this.ctx.M['road_low_vl']);
    R.tok = this.tparams(R); R.tdraw = put(a0, R.tmi, 'within'); R.vdraw = put(a1, R.vmi, 'within');
    if (R.fmi) R.fdraw = put([...f0, ...f1], R.fmi, 'beyond'); else { R.tfar = put(f0, R.tmi, 'beyond'); R.vfar = put(f1, R.vmi, 'beyond'); }
  }
  // a surface (ground, alleys, gravel, pavers, ballast) of one fine chunk or a block's coarse ones: one mesh, a drawable per material group
  surf(R, list, cliff, step) {
    list = list.filter((s) => s.groups.length); if (!list.length) return; let pos, nrm, ang, idx, groups, pc;
    if (list.length === 1) ({ pos, nrm, ang, idx, groups, pc } = list[0]);
    else { /* (the chunks' triangles by material, a group per material for all of them) */
      let nv = 0, ni = 0, o = 0, at = 0; for (const s of list) { nv += s.ang.length; for (let q = 0; q < s.groups.length; q += 3) ni += s.groups[q + 1]; }
      pos = new Float32Array(nv * 3); nrm = new Float32Array(nv * 3); ang = new Float32Array(nv); idx = new Uint32Array(ni); groups = []; pc = []; const base = [];
      for (const s of list) { base.push(o); pos.set(s.pos, o * 3); nrm.set(s.nrm, o * 3); ang.set(s.ang, o); o += s.ang.length; }
      for (let mi = 0; mi < SURF_KIND.length; mi++) { const L = []; list.forEach((s, k) => { for (let q = 0; q < s.groups.length; q += 3) if (s.groups[q + 2] === mi) L.push({ idx: s.idx, base: base[k], pc: s.pc[q / 3] }); }); if (!L.length) continue;
        const r = lay(L, idx, at); groups.push(at, r.end - at, mi); pc.push(r.pc); at = r.end; } }
    if (this.ctx.pave) ang = snapAngles(ang, pos, idx);
    const bx = aabbOf(list.map((s) => s.box)), box = boxArr(bx), m = this.mesh([['position', 'f32x3', pos], ['custom0', 'f32x3', nrm], ['custom1', 'f32x1', ang]], idx, bx); R.meshes.push(m);
    for (let q = 0; q < groups.length; q += 3) { let kind = SURF_KIND[groups[q + 2]]; if (kind === 'ground' && cliff) kind = 'cliff';
      this.draw(R, m, kind, box, groups[q], groups[q + 1], 0, CULL2.on ? pc[q / 3] : null); }
  }
  free(R) {
    if (!R) return; const g = this.g; for (const d of R.draws) g.destroyDrawable(d.id); for (const mi of [R.tmi, R.vmi, R.fmi]) if (mi) { g.destroyInstance(mi); this.kit.forget(mi); } if (R.tex) g.destroyTexture(R.tex); for (const m of R.meshes) g.destroyMesh(m);
  }
  // ---- runtime.js's notes ----
  chunk(c, level) {
    const R0 = this.fine.get(c);
    /* (a fine chunk turning coarse: its fine drawing kept till its block is drawable with it, update) */
    if (level !== 'fine' && R0 && HOLD.on) { R0.leaving = true; return; }
    this.free(R0); this.fine.delete(c); if (level !== 'fine') return; /* (a coarse chunk is drawn with its block: block) */
    const d = c.d?.fine; if (!d) return;
    const step = Math.min(FADE_N, c.gfStep ?? FADE_N), R = { meshes: [], draws: [], step: step < 0 ? 0 : step, fine: true };
    this.surf(R, [d.surf], !!(c.cliff && this.L.matCliff), R.step);
    for (const name of ['tarmac', 'walk', 'track']) if (d.parts[name]) this.part(R, name, [d.parts[name]], R.step);
    this.fine.set(c, R);
  }
  block(B) {
    { const old = this.blocks.get(B); if (old && HOLD.on && old.ready) this.retired.push(old); else this.free(old); } this.blocks.delete(B); /* (the old merge drawn till what replaces it is: update) */
    const cs = [...B.cs].filter((c) => c.d?.coarse); if (!cs.length || this.L.blocks.get(B.k) !== B) return;
    const R = { meshes: [], draws: [], step: FADE_N, cs: new Set(cs) };
    this.surf(R, cs.map((c) => c.d.coarse.surf), false, FADE_N);
    for (const name of ['tarmac', 'walk', 'track']) this.part(R, name, cs.map((c) => c.d.coarse.parts?.[name]).filter(Boolean), FADE_N);
    this.blocks.set(B, R);
  }
  skirts() {
    this.free(this.skirt); this.skirt = null; const S = [...this.L.skirts.values()]; if (!S.length) return;
    let n = 0; for (const s of S) n += s.pos.length; const P = new Float32Array(n), N = new Float32Array(n), I = new Uint32Array(S.reduce((a, s) => a + s.idx.length, 0)); let o = 0, oi = 0;
    for (const s of S) { P.set(s.pos, o); N.set(s.nrm, o); for (let i = 0; i < s.idx.length; i++) I[oi + i] = s.idx[i] + o / 3; o += s.pos.length; oi += s.idx.length; }
    const bx = aabbOf([boxOf(P)]), R = { meshes: [], draws: [], step: FADE_N }, m = this.mesh([['position', 'f32x3', P], ['custom0', 'f32x3', N]], I, bx); R.meshes.push(m);
    this.draw(R, m, 'skirt', boxArr(bx)); this.skirt = R;
  }
  drop(c) { this.free(this.fine.get(c)); this.fine.delete(c); this.held.delete(c); }
  /* (#642 readiness 2) hold-the-old-until-the-new-is-ready: runtime.js show() hands a chunk's first drawing in flight to
     this side (hold), and its mask, cover and skirts start (runtime.js markDrawn: today's ground cut away there) only once
     what is drawn there here is drawable: its block merged with it, or its fine meshes, every drawable's program and
     textures in (ready). A fine chunk turning coarse keeps its fine drawing the same way (chunk, update). Before, the cut
     came at once and the block's merge after it (runtime.js: one a frame within the layout's share, and a fine chunk's
     upload here spends that share), so the city's far ground had holes for seconds with the water under them */
  hold(c, level) { if (HOLD.on) this.held.add(c); else this.L.markDrawn(c, level); }
  /* (readiness 3) the flight shown (its loading screen gone): runtime.js holds then even while its eager() start rule lasts */
  inFlight() { return !!this.ctx.flight && !this.ctx.flight.warm; }
  ready(c) {
    if (c.shown === 'fine') return !!this.fine.get(c)?.ready;
    for (const [B, R] of this.blocks) if (R.cs.has(c)) return R.ready && B.cs.has(c);
    return false;
  }
  // everything already drawn when the layer starts (behind the loading screen, before the first core frame)
  catchUp() { for (const c of this.L.chunks.values()) if (c.shown === 'fine') this.chunk(c, 'fine'); for (const B of this.L.blocks.values()) this.block(B); this.skirts(); }
  // ---- per frame ----
  update(on) {
    const g = this.g, L = this.L;
    for (const r of this.shared.values()) r.ok = this.params(r.mi, r.mat, r.kind);
    const ids = this.ids || (this.ids = []), vis = this.vis || (this.vis = []); ids.length = vis.length = 0;
    /* (visibility sent only where it changed (all of it again when the layer is shown or hidden): its drawables are not
       ctx.drawables, so Layers.show never touches them; it was ~700 drawables, 2.7 KB, every frame) */
    if (PIECES.on !== (this.piecesOn ?? CULL2.on)) { /* (switched at run time: every drawable's pieces sent, or taken away) */
      this.piecesOn = PIECES.on;
      for (const R of [...this.fine.values(), ...this.blocks.values()]) for (const d of R.draws) if (d.pc && !d.level) g.drawParts(d.id, PIECES.on ? d.pc : [], 0, { cull: true, gap: PIECES.gap });
    }
    if (LEVELS.d !== this.lvD) { this.lvD = LEVELS.d; for (const R of this.fine.values()) for (const d of R.draws) if (d.level && d.lvD !== LEVELS.d) { d.lvD = LEVELS.d; this.levelParts(d.id, d.pc, d.level); } } /* (#642 lod-far: switched at run time) */
    const okOf = (d, R) => (d.kind === 'tarmac' ? R.tok && ROADS.on : d.r.ok), okAll = (R) => R.draws.every((d) => okOf(d, R)), all = on !== this.lastOn || ROADS.on !== this.lastRoads; this.lastOn = on; this.lastRoads = ROADS.on;
    const each = (R, c) => {
      if (c) { /* (a fine chunk fading: its step's materials, runtime.js fadeStep) */
        let s = c.gfStep ?? FADE_N; s = s < 0 ? 0 : Math.min(FADE_N, s);
        if (s !== R.step) { R.step = s; if (R.tmi) { R.tmat = this.matOf('tarmac', s); R.tok = false; } }
      }
      /* (#642 ground adopt: each drawable's output for its step, box and the state now: the fade, the lamps, the tubes...) */
      for (const d of R.draws) { if (!d.r) continue; const out = this.outOf(d.kind, R.step, d.box); if (out !== d.r.out || (FADES.has(d.kind) && d.r.step !== R.step)) {
        const r = this.inst(d.kind, R.step, out); if (r !== d.r) { d.r = r; g.setMaterial(d.id, r.mi); } } }
      if (R.tmi && R.told !== GROUND.old) { /* (the diagnostics' old ground: the tarmac's two instances made again with the other outputs) */
        const old = [R.tmi, R.vmi]; R.told = GROUND.old; R.tmi = g.createInstance(this.ctx.M[tarmacOut(false)]); R.vmi = g.createInstance(this.ctx.M[tarmacOut(true)]); R.tok = this.tparams(R);
        if (R.tdraw) g.setMaterial(R.tdraw, R.tmi); if (R.vdraw) g.setMaterial(R.vdraw, R.vmi); if (R.tfar) g.setMaterial(R.tfar, R.tmi); if (R.vfar) g.setMaterial(R.vfar, R.vmi);
        for (const mi of old) { this.kit.forget(mi); Promise.resolve().then(() => g.destroyInstance(mi)); } }
      if (R.tmi && !!R.tplain !== ROADS.plain) { /* (ROADS.plain: the diagnostics' plain program on the carriageway, and back) */
        R.tplain = ROADS.plain; const pm = ROADS.plain ? this.inst('alley', R.step, this.outOf('alley', R.step, null)).mi : null;
        if (R.tdraw) g.setMaterial(R.tdraw, pm || R.tmi); if (R.vdraw) g.setMaterial(R.vdraw, pm || R.vmi); if (R.tfar) g.setMaterial(R.tfar, pm || R.tmi); if (R.vfar) g.setMaterial(R.vfar, pm || R.vmi); if (R.fdraw) g.setMaterial(R.fdraw, pm || R.fmi); }
      if (R.tmi && !R.tok) R.tok = this.tparams(R);
      else if (R.tmi && (this.n & 31) === 0) this.tparams(R); /* (now and then: a uniform the game changed) */
      for (const d of R.draws) { const v = !!(on && okOf(d, R)); if (all || v !== d.sent) { ids.push(d.id); vis.push(v); d.sent = v; } }
      R.ready = okAll(R); /* (drawable whether or not the layer is shown: hold) */
    };
    this.n = (this.n || 0) + 1;
    for (const [c, R] of this.fine) { if (L.chunks.get(c.k) !== c || (c.shown !== 'fine' && !(R.leaving && !this.ready(c)))) { this.drop(c); continue; } each(R, c); }
    for (const R of this.blocks.values()) each(R, null);
    for (const R of this.retired) each(R, null);
    if (this.skirt) each(this.skirt, null);
    if (ids.length) g.visibility(ids, vis);
    for (const c of this.held) { if (L.chunks.get(c.k) !== c || !c.shown) this.held.delete(c); else if (this.ready(c)) { this.held.delete(c); L.markDrawn(c, c.shown); } }
    if (this.retired.length) this.retired = this.retired.filter((R) => { if ([...R.cs].some((c) => L.chunks.get(c.k) === c && c.shown && !this.ready(c))) return true; this.free(R); return false; });
  }
  /* (the layer going: what it held drawn as runtime.js would have, for the next flight's layer in the same World) */
  release() { for (const c of this.held) if (this.L.chunks.get(c.k) === c && c.shown) this.L.markDrawn(c, c.shown); this.held.clear(); }
  destroyAll() { for (const R of this.retired) this.free(R); this.retired = []; for (const R of this.fine.values()) this.free(R); for (const R of this.blocks.values()) this.free(R); this.free(this.skirt); this.fine.clear(); this.blocks.clear(); this.skirt = null; }
  // what's drawn, for tools: drawables, meshes, the record conversions' figures
  report() {
    let draws = 0, meshes = 0; for (const R of [...this.fine.values(), ...this.blocks.values(), this.skirt].filter(Boolean)) { draws += R.draws.length; meshes += R.meshes.length; }
    return { fine: this.fine.size, blocks: this.blocks.size, draws, meshes, records: this.recSt.slice() };
  }
}

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.ground, bits: LAY,
  async create(ctx) {
    const L = ctx.flight?.world?.layout; if (!L?.mats) return;
    ctx.kit = kitFor(ctx).acquire();
    const names = [...new Set(Object.values(OUTS).flat())], ids = await Promise.all(names.map((n) => ctx.material(n)));
    ctx.M = Object.fromEntries(names.map((n, i) => [n, ids[i]]));
    /* (#642 ultra ground: the lots' paving where the tier has it, in a city without rock bands: OUTPUTS' needs) */
    const W = ctx.flight.world; if (groundCfg(W.qName)?.pave && W.loc?.city && !(W.detailU?.rockK?.value?.w > 0)) {
      const on = [...PAVE], pid = await Promise.all(on.map((n) => ctx.material(n))); on.forEach((n, i) => { ctx.M[n] = pid[i]; }); ctx.pave = await lotPaving(ctx).catch((e) => { console.warn('layout: no lot paving, the plain ground drawn', e); return null; }); }
    ctx.white = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); ctx.gfx.textureData(ctx.white, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 });
    ctx.white = { coreId: ctx.white };
    ctx.zero = ctx.texture({ width: 1, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(ctx.zero, new Float32Array(4), { width: 1, height: 1 });
    ctx.L = L; ctx.S = new Sink(ctx, L); L.sink = ctx.S; ctx.S.catchUp();
  },
  update(ctx) { ctx.S?.update(ctx.on); },
  dispose(ctx) { if (ctx.L?.sink === ctx.S) ctx.L.sink = null; ctx.S?.release(); ctx.S?.destroyAll(); ctx.kit?.release(); },
});
