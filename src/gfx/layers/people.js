// The people in New mode (#642 P7): the crew in and on the player's vehicle, the walker on foot, the pedestrian crowd
// and the pedestrians knocked over, drawn by the render core at Low. Notes: src/gfx/layers/notes/people.md.
//   build side   unchanged and shared: crew.js (the rig, outfits, poses), crewMerge.js (one skinned mesh per person),
//                crewLod.js + planeDetail.js DetailLOD (the levels and when each shows), walker.js, crowd.js (the
//                people's records per 50 m cell, the near / far split, the baked pose texture). Their three objects stay:
//                the game logic, the cabin light bake, picking and the tests read them.
//   Classic      unchanged: three draws those objects
//   New          this module. Per figure mesh (a SkinnedMesh): ONE core mesh (its vertices once, every detail level's
//                indices after one another, a draw range picks the level), one material instance (crew_low, with the
//                mesh's slot table), one drawable, and one skin per skeleton. Each frame: the skeleton's bones
//                (object-from-bind) when the pose changed, the drawable's transform and visibility, the level's range.
//                The crowd: per layout chunk with people in reach, one near and one far drawable, instanced from a
//                record table (crowd.js's 16 floats a person), posed in the vertex stage from the half-float pose texture.
// Work three's renderer did while drawing, done here in update(): the vehicle's DetailLOD.update(camera) (levels, the
// near items, the camera crewPose reads), the skeletons' bone matrices (Skeleton.update), the crowd's time.
import * as THREE from 'three';
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { crewLodAll } from '../../crewLod.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.ac.crew': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'], needs: ['crew:crew_low_glass'] }, { output: 'crew_low_clear', variants: ['skinned'], needs: ['crew:crew_low_clear'] }, { output: 'crew_low_gold', variants: ['skinned'], needs: ['crew:crew_low_gold'] }],
  'hangar.crew': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'] }, { output: 'crew_low_clear', variants: ['skinned'] }, { output: 'crew_low_gold', variants: ['skinned'] }],
  'walker': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'] }, { output: 'crew_low_clear', variants: ['skinned'], needs: ['crew:crew_low_clear'] }, { output: 'crew_low_gold', variants: ['skinned'], needs: ['crew:crew_low_gold'] }],
  'tunnel.crew': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'] }, { output: 'crew_low_clear', variants: ['skinned'] }, { output: 'crew_low_gold', variants: ['skinned'] }],
  'world.crowd.fallers': [{ output: 'crew_low', variants: ['skinned'], needs: ['crowd'] }, { output: 'crew_low_glass', variants: ['skinned'], needs: ['crowd'] }, { output: 'crew_low_clear', variants: ['skinned'], warm: false }, { output: 'crew_low_gold', variants: ['skinned'], warm: false }],
  'world.crowd.group': [{ output: 'crowd_low', needs: ['crowd'] }],
  'net.crew': [{ output: 'crew_low', variants: ['skinned'], needs: ['online'] }, { output: 'crew_low_glass', variants: ['skinned'], needs: ['online'] }, { output: 'crew_low_clear', variants: ['skinned'], needs: ['online'] }, { output: 'crew_low_gold', variants: ['skinned'], needs: ['online'] }],
};
/* (every figure is a SkinnedMesh (attachSkin): only the skinned variant is ever drawn. Warmed per flight: the pilot's own
   outfit (crew:<output>, from its materials' names as matOf), the walker's (the pilot's, else 'light': glasses), the
   fallers' ('light'), on maps with the crowd. The hangar and the tunnel can show any design: all four) */
registerFacts((G, add) => {
  const root = G.flight?.ac?.root; if (!root) return;
  const have = new Set(); root.traverse((o) => { if (!o.isSkinnedMesh || !o.material) return; const n = o.material.name; have.add(n === 'crew_glass' ? 'crew_low_glass' : n === 'crew_gold' ? 'crew_low_gold' : BLENDED.has(n) ? 'crew_low_clear' : 'crew_low'); });
  for (const k of ['crew_low', 'crew_low_glass', 'crew_low_clear', 'crew_low_gold']) add('crew:' + k, have.has(k));
});

export const CREW = 'F.ac.crew', WALKER = 'walker', CROWD = 'world.crowd.group';
export const PEOPLE_STATS = { crew: null, walker: null, crowd: null, fallers: null }; // (each layer's last frame: tools, the cost run)
const NEAREST = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
const OPAQUE = new Set(['crew_merged', 'crew_fabric', 'crew_skin', 'crew_paint', 'crew_rubber', 'crew_hair', 'crew_metal', 'crew_glass']); /* (crew_glass: crew_low_glass) */
/* the astronaut's blended slots (crew.js clearMaterial, tintMaterial: crew_low_clear; goldFilmMaterial: crew_low_gold),
   drawn after the opaque world in the blended channel, in three's renderOrder (bubble 0, gold film 1, its mirror 2) as
   the priority: three sorts blended draws by renderOrder before distance, Filament by priority before distance */
const BLENDED = new Set(['crew_clear', 'crew_tint', 'crew_gold']);
const crewMats = async (ctx) => { const [opaque, glass, clear, gold] = await Promise.all(['crew_low', 'crew_low_glass', 'crew_low_clear', 'crew_low_gold'].map((n) => ctx.material(n))); ctx.mats = { opaque, glass, clear, gold }; };
const matOf = (ctx, m) => { const n = m.material.name; return n === 'crew_glass' ? ctx.mats.glass : n === 'crew_gold' ? ctx.mats.gold : BLENDED.has(n) ? ctx.mats.clear : ctx.mats.opaque; };
const NONE = 99; // (crewMerge.js: the bump kind no branch takes: metal)

// ---------------- the material numbers of a slot (crewMerge.js fields / kindOf, read the same way) ----------------
function kindOf(m) {
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <color_fragment>\n#include <emissivemap_fragment>\n#include <lights_physical_fragment>' };
  try { m.onBeforeCompile(sh, null); } catch { return NONE; }
  return sh.uniforms.uCrewK ? sh.uniforms.uCrewK.value : NONE;
}
function fieldsOf(m) {
  const sheen = m.sheen > 0 ? m.sheen : 0, sc = m.sheenColor || new THREE.Color(0, 0, 0);
  return [m.roughness, m.metalness, m.specularIntensity ?? 1, 0, sc.r * sheen, sc.g * sheen, sc.b * sheen, m.sheenRoughness ?? 1, m.clearcoat || 0, m.clearcoatRoughness ?? 0, kindOf(m), 0];
}
// the uniforms the material's hook chain attaches (the plane's heat and cabin wrappers: live objects), on three's own text
function hookUniforms(m) {
  const L = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader, defines: {} };
  try { m.onBeforeCompile?.(sh, null); } catch { /* (a hook that needs a renderer: no wrappers read) */ }
  return sh.uniforms;
}

// ---------------- a figure mesh in the core ----------------
const f32 = (a, k, n) => (a.array instanceof Float32Array && a.itemSize === k && !a.isInterleavedBufferAttribute ? a.array : Float32Array.from({ length: n * k }, (_, i) => a.getComponent(Math.floor(i / k), i % k)));
const ATTRS = [
  { slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, { slot: 'custom0', type: 'f32x4', buffer: 1, stride: 16 },
  { slot: 'custom1', type: 'f32x3', buffer: 2, stride: 12 }, { slot: 'boneIndices', type: 'u16x4', buffer: 3, stride: 8 },
  { slot: 'boneWeights', type: 'f32x4', buffer: 4, stride: 16 }, { slot: 'custom2', type: 'f32x2', buffer: 5, stride: 8 },
  { slot: 'custom3', type: 'f32x4', buffer: 6, stride: 16 },
];
// the vertex buffers, the slot table and the level ranges of one SkinnedMesh (its detail levels: crewLod.js)
function figureData(m) {
  const g = m.geometry, A = g.attributes, n = A.position.count;
  const levels = crewLodAll(m).length ? crewLodAll(m) : [g];
  const P = f32(A.position, 3, n), N = f32(A.normal, 3, n), C = A.color ? f32(A.color, 3, n) : new Float32Array(n * 3).fill(1);
  const NS = new Float32Array(n * 4), slots = [], key = new Map();
  const slotOf = (v) => { const k = v.join(','); let s = key.get(k); if (s === undefined) { s = slots.length; key.set(k, s); slots.push(v.slice()); } return s; };
  if (A.crewA && A.crewS && A.crewC) { /* (crewMerge.js: the slot's numbers per vertex) */
    const a = A.crewA, s = A.crewS, c = A.crewC, v = new Array(12), VA = a.array, VS = s.array, VC = c.array, st4 = (a.itemSize - 4) | (s.itemSize - 4) | (c.itemSize - 4); let last = -1; /* (a piece's vertices run together: the slot of the one before, unless a number differs) */
    for (let i = 0; i < n; i++) {
      if (last >= 0 && !st4) { let q = i * 4, e = q + 4; while (q < e && VA[q] === VA[q - 4] && VS[q] === VS[q - 4] && VC[q] === VC[q - 4]) q++; if (q === e) { NS[i * 4 + 3] = last; continue; } }
      v[0] = a.getX(i); v[1] = a.getY(i); v[2] = a.getZ(i); v[3] = 0; v[4] = s.getX(i); v[5] = s.getY(i); v[6] = s.getZ(i); v[7] = s.getW(i); v[8] = c.getX(i); v[9] = c.getY(i); v[10] = c.getZ(i); v[11] = 0;
      NS[i * 4 + 3] = last = slotOf(v);
    }
  } else slotOf(fieldsOf(m.material)); /* (one slot: the mesh's material) */
  for (let i = 0; i < n; i++) { NS[i * 4] = N[i * 3]; NS[i * 4 + 1] = N[i * 3 + 1]; NS[i * 4 + 2] = N[i * 3 + 2]; }
  const SI = A.skinIndex, BI = SI.array instanceof Uint16Array && SI.itemSize === 4 && !SI.isInterleavedBufferAttribute ? SI.array : Uint16Array.from({ length: n * 4 }, (_, i) => SI.getComponent(Math.floor(i / 4), i % 4));
  const BW = f32(A.skinWeight, 4, n);
  const CL = new Float32Array(n * 2), CS = new Float32Array(n * 4);
  if (A.cabinLight) for (let i = 0; i < n; i++) { CL[i * 2] = A.cabinLight.getX(i); CL[i * 2 + 1] = A.cabinLight.getY(i); } else for (let i = 0; i < n; i++) CL[i * 2] = 1;
  if (A.cabinSun) CS.set(f32(A.cabinSun, 4, n)); else for (let i = 0; i < n; i++) CS[i * 4] = 1;
  let total = 0; const ranges = levels.map((l) => { const c = l.index ? l.index.count : n, r = { offset: total, count: c }; total += c; return r; });
  const I = n > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  levels.forEach((l, k) => { if (l.index) I.set(l.index.array.subarray(0, l.index.count), ranges[k].offset); else for (let i = 0; i < n; i++) I[ranges[k].offset + i] = i; });
  const table = new Float32Array(Math.max(1, slots.length) * 12); slots.forEach((v, i) => table.set(v, i * 12));
  return { n, buffers: [P, NS, C, BI, BW, CL, CS], indices: I, levels, ranges, table, slots: slots.length };
}

// one figure set (a vehicle's crew, the walker, a knocked-over person): its meshes, skins, instances in the core
class Figures {
  constructor(ctx) { this.ctx = ctx; this.items = []; this.skins = new Map(); this.bytes = { bones: 0, xform: 0 }; }
  add(m, mat) {
    const ctx = this.ctx, g = ctx.gfx, d = figureData(m), blend = BLENDED.has(m.material.name);
    const mesh = ctx.mesh({ vertexCount: d.n, indexCount: d.indices.length, indexType: d.n > 65535 ? 'u32' : 'u16', attributes: ATTRS, buffers: d.buffers, indices: d.indices, aabb: { center: [0, 0, 0], half: [4, 4, 4] } });
    const mi = ctx.instance(mat), tex = ctx.texture({ width: 3, height: Math.max(1, d.slots), format: 'rgba32f' });
    g.textureData(tex, d.table, { width: 3, height: Math.max(1, d.slots) }); g.setTexture(mi, 'kinds', tex, NEAREST);
    const M = m.material, col = M.color || new THREE.Color(1, 1, 1), em = M.emissive || new THREE.Color(0, 0, 0);
    g.setParam(mi, 'matA', 'float4', [col.r, col.g, col.b, M.ior ?? 1.5]);
    g.setParam(mi, 'emissive', 'float3', [em.r * (M.emissiveIntensity ?? 1), em.g * (M.emissiveIntensity ?? 1), em.b * (M.emissiveIntensity ?? 1)]);
    const ir = M.iridescenceThicknessRange; g.setParam(mi, 'irid', 'float4', [M.iridescence || 0, M.iridescenceIOR ?? 1.3, ir ? ir[1] : 0, M.opacity ?? 1]);
    if (M.side === THREE.DoubleSide) g.setState(mi, { cull: 'none' }); else if (M.side === THREE.BackSide) g.setState(mi, { cull: 'front' });
    const U = hookUniforms(M);
    const dr = ctx.drawable({ mesh, mi, culling: false, transform: m.matrixWorld.elements, ...(blend ? { order: ORDER.transparent + Math.min(7, m.renderOrder | 0) } : null) });
    const sk = this.skinOf(m); g.attachSkin(dr, sk.id);
    const it = { m, mesh, mi, tex, dr, d, U, sk, geo: m.geometry, pos: m.geometry.attributes.position, lv: -1, par: {} };
    this.items.push(it); return it;
  }
  skinOf(m) {
    const S = m.skeleton; let sk = this.skins.get(S);
    if (sk && !(sk.m.bindMatrix.equals(m.bindMatrix) && sk.m.parent === m.parent)) { /* (another frame of reference: a skin of its own) */
      const key = { S, m }; sk = null; for (const [k, v] of this.skins) if (k.S === S && v.m.bindMatrix.equals(m.bindMatrix) && v.m.parent === m.parent) sk = v; if (!sk) { sk = this.newSkin(m); this.skins.set(key, sk); } return sk;
    }
    if (!sk) { sk = this.newSkin(m); this.skins.set(S, sk); }
    return sk;
  }
  newSkin(m) { const nb = m.skeleton.bones.length; return { id: this.ctx.gfx.createSkin(nb), m, S: m.skeleton, mats: new Float32Array(nb * 16), last: new Float32Array(nb * 16).fill(NaN) }; }
  // the frame: bones when the pose changed, transforms, visibility, levels, parameters
  frame(camera, shown) {
    const g = this.ctx.gfx, _a = Figures._a ||= new THREE.Matrix4();
    let bones = 0;
    for (const sk of this.skins.values()) {
      const m = sk.m, S = sk.S, out = sk.mats;
      for (let i = 0; i < S.bones.length; i++) { _a.multiplyMatrices(S.bones[i].matrixWorld, S.boneInverses[i]).premultiply(m.bindMatrixInverse).multiply(m.bindMatrix); out.set(_a.elements, i * 16); }
      let same = true, ok = true; for (let i = 0; i < out.length; i++) { if (out[i] !== sk.last[i]) same = false; if (!Number.isFinite(out[i])) { ok = false; break; } }
      if (!same && ok) { /* (a pose with a non-finite bone, which the core refuses: the last good one stays) */ g.skinBones(sk.id, out); sk.last.set(out); bones += out.length * 4 + 20; }
    }
    const ds = [], vis = [], mats = new Float32Array(this.items.length * 16), cm = camera?.layers.mask ?? 1;
    this.items.forEach((it, k) => {
      const m = it.m; mats.set(m.matrixWorld.elements, k * 16); ds.push(it.dr);
      let on = shown && m.visible && (m.layers.mask & cm) !== 0; for (let o = m.parent; on && o; o = o.parent) if (!o.visible) on = false;
      vis.push(on);
      const lv = it.d.levels.indexOf(m.geometry);
      if (lv !== it.lv && lv >= 0) { it.lv = lv; const r = it.d.ranges[lv]; g.drawRange(it.dr, r.offset, r.count); }
      this.params(it);
    });
    if (ds.length) { g.xformList(ds, mats); g.visibility(ds, vis); }
    this.bytes = { bones, xform: ds.length * 72 };
  }
  params(it) {
    const U = it.U, g = this.ctx.gfx, p = it.par, set = (k, v) => { const o = p[k]; if (o && o.every((x, i) => x === v[i])) return; p[k] = v; g.setParam(it.mi, k, 'float4', v); };
    const sd = U.uCabinSunDir?.value; set('cabinSun', [sd?.x ?? 0, sd?.y ?? 1, sd?.z ?? 0, U.uCabinSunBake?.value ?? 0]);
    const f = U.uHeatFwd?.value, ax = U.uHeatAxis?.value, no = U.uHeatNose?.value;
    set('heatA', [f?.x ?? 0, f?.y ?? 0, f?.z ?? 1, U.uHeatLen?.value ?? 1]); set('heatB', [ax?.x ?? 0, ax?.y ?? 0, ax?.z ?? 1, U.uHeatC?.value ?? 0]); set('heatC', [no?.x ?? 0, no?.y ?? 0, no?.z ?? 0, U.uHeatAmb?.value ?? 0]);
  }
  // a mesh that changed under us (another geometry's attributes: the cabin bake replaced them; a geometry not one of the levels)
  /* (root: a mesh no longer under it is stale too. The hangar's root is its design group, the same object whatever is loaded:
     a vehicle loaded with as many crew meshes as the last one kept the last one's figures, which still have parents (their old
     parts), so the Viper showed no pilot and the Tempest after it a pilot standing on its wing) */
  stale(root) { return this.items.some((it) => !it.m.parent || !under(it.m, root) || it.m.geometry.attributes.position !== it.pos || (it.d.levels.indexOf(it.m.geometry) < 0)); }
  drop() {
    const ctx = this.ctx, g = ctx.gfx, own = ctx.own, rm = (list, id) => { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); };
    for (const it of this.items) { g.destroyDrawable(it.dr); rm(own.drawable, it.dr); }
    for (const sk of this.skins.values()) g.destroySkin(sk.id);
    for (const it of this.items) { g.destroyInstance(it.mi); rm(own.mi, it.mi); g.destroyTexture(it.tex); rm(own.texture, it.tex); g.destroyMesh(it.mesh); rm(own.mesh, it.mesh); }
    this.items = []; this.skins.clear();
  }
}

// the figure meshes under a root this module draws (opaque crew slots, glass, the astronaut's helmet), and what it leaves
function figureMeshes(root, inCrew) {
  const out = [], left = [];
  root?.traverse((o) => { if (!o.isSkinnedMesh || !(inCrew ? inCrew(o) : true)) return; if (!Array.isArray(o.material) && ((OPAQUE.has(o.material.name) && !o.material.transparent) || BLENDED.has(o.material.name))) out.push(o); else left.push(o); });
  return { out, left };
}
const under = (o, root) => { for (; o; o = o.parent) if (o === root) return true; return false; };
const inCrewOf = (root) => (o) => { for (let p = o.parent; p && p !== root.parent; p = p.parent) if (p.name === 'crew' || p.userData?.crewRig) return true; return !!o.userData?.crew; };

function figureLayer(id, rootOf, { lod = null, views = ['flight'], bits = BITS.world } = {}) {
  registerLayer({
    id, views, order: ORDER.world, bits,
    async create(ctx) { await crewMats(ctx); ctx.set = null; ctx.root = null; ctx.n = 0; },
    update(ctx, { camera }) {
      const t0 = performance.now(), F = ctx.flight, root = rootOf(F, ctx);
      lod?.(F, camera, ctx); /* (three ran this while drawing: isLOD objects' update(camera)) */
      if (PEOPLE_STATS.rebuild?.[id]) { PEOPLE_STATS.rebuild[id] = false; ctx.root = undefined; } /* (tools: make the figures again from their geometry now) */
      const gone = !!(ctx.set?.items.length && !under(ctx.set.items[0].m, root)); /* (every frame: one figure's parents, a few steps) */
      if (root !== ctx.root || gone || (ctx.set && (ctx.n++ % 15 === 0) && (ctx.set.stale(root) || ctx.count !== figureMeshes(root, inCrewOf(root)).out.length))) {
        ctx.set?.drop(); ctx.set = null; ctx.root = root;
        if (root) { const fs = new Figures(ctx), M = figureMeshes(root, inCrewOf(root)); for (const m of M.out) fs.add(m, matOf(ctx, m)); ctx.set = fs; ctx.count = M.out.length; ctx.left = M.left.map((m) => m.material.name); }
      }
      ctx.set?.frame(camera, ctx.on);
      PEOPLE_STATS[id === CREW ? 'crew' : id === HANGAR_CREW ? 'hangarCrew' : id === TUNNEL_CREW ? 'tunnelCrew' : 'walker'] = { ms: performance.now() - t0, figures: ctx.set?.items.length || 0, skins: ctx.set?.skins.size || 0, bytes: ctx.set?.bytes, left: ctx.left || [] }; /* (#642 readiness 2: no reference to the set itself: through it, a module-level object, the last flight's whole World stayed alive in New's hangar, #727) */
    },
    dispose(ctx) { ctx.set?.drop(); ctx.set = null; },
  });
}

// the crew in and on the player's vehicle (crewMerge.js's figures, and anything left per slot)
figureLayer(CREW, (F) => F?.ac?.root || null, { lod: (F, camera) => { const L = F?.ac?.root?.userData.detail?.lod; if (L && camera) L.update(camera); } });
// the crew of the vehicle on the hangar floor (#642 H1: the same figures under the hangar's design group; their detail
// levels as three switched them while drawing: the LOD objects' update(camera), hangar.js crewLod)
export const HANGAR_CREW = 'hangar.crew';
figureLayer(HANGAR_CREW, (F, ctx) => ctx.hangar?.designGroup || null, { views: ['hangar'], bits: BITS.world | BITS.ground /* (also in the floor's reflection: hangarFx.js REFLECTED) */, lod: (F, camera, ctx) => { if (camera) ctx.hangar?.designGroup.traverse((o) => { if (o.isLOD && o.autoUpdate) o.update(camera); }); } });
// the crew of the vehicle in the wind tunnel (#642 H1: the tunnel's Aircraft, windTunnel.js; its detail levels as the hangar's)
export const TUNNEL_CREW = 'tunnel.crew';
figureLayer(TUNNEL_CREW, (F, ctx) => ctx.tunnel?.ac?.root || null, { views: ['tunnel'], lod: (F, camera, ctx) => { if (camera) ctx.tunnel?.ac?.root.traverse((o) => { if (o.isLOD && o.autoUpdate) o.update(camera); }); } });
// the walker on foot (walker.js: crew.js's figure per slot, standing)
figureLayer(WALKER, (F) => F?.walker?.root || null);

// knocked-over pedestrians (crowd.js knock: a Walker each, in the World's group, its figure posed by ragdoll.js while they
// tumble, lie and get up; crowd.js fallers lists them): one figure set per person down, made when they go down (their own
// recoloured figure: built once ahead, crowd.js warmFallers), dropped when they're back in the instanced crowd
export const FALLERS = 'world.crowd.fallers';
registerLayer({
  id: FALLERS, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) { await crewMats(ctx); ctx.sets = new Map(); },
  update(ctx, { camera }) {
    const t0 = performance.now(), down = ctx.flight?.world?.crowd?.fallers || [], now = new Set(down.map((f) => f.w.root));
    for (const [r, fs] of ctx.sets) if (!now.has(r)) { fs.drop(); ctx.sets.delete(r); }
    const S = { ms: 0, figures: 0, skins: 0, bytes: { bones: 0, xform: 0 }, people: now.size };
    for (const r of now) {
      let fs = ctx.sets.get(r);
      if (!fs) { fs = new Figures(ctx); for (const m of figureMeshes(r).out) fs.add(m, matOf(ctx, m)); ctx.sets.set(r, fs); }
      fs.frame(camera, ctx.on); S.figures += fs.items.length; S.skins += fs.skins.size; S.bytes.bones += fs.bytes.bones; S.bytes.xform += fs.bytes.xform;
    }
    S.ms = performance.now() - t0; PEOPLE_STATS.fallers = S;
  },
  dispose(ctx) { for (const fs of ctx.sets.values()) fs.drop(); ctx.sets.clear(); },
});

/* (#642 readiness 2) the other players' crew in multiplayer: remote.js RemotePlane's Aircraft has its pilot and passengers
   under its root as the player's (crewMerge.js), drawn here a figure set per peer as the player's crew (CREW above), their
   detail levels by distance as three switched them (the root's DetailLOD); made when a peer appears (or is built again:
   a respawn), dropped when it goes. Its vehicle is layers/peers.js's. Warmed with every outfit on an online flight (a
   peer's outfit is not known when the flight's layers are made) */
export const PEER_CREW = 'net.crew';
registerLayer({
  id: PEER_CREW, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { await crewMats(ctx); ctx.sets = new Map(); },
  update(ctx, { camera }) {
    const t0 = performance.now(), now = new Set(); for (const p of ctx.flight?.net?.players?.values() || []) { const r = p.remote?.ac?.root; if (r) now.add(r); }
    for (const [r, e] of ctx.sets) if (!now.has(r)) { e.fs.drop(); ctx.sets.delete(r); }
    let figures = 0;
    for (const r of now) {
      const L = r.userData.detail?.lod; if (L && camera) L.update(camera);
      let e = ctx.sets.get(r);
      if (e && (e.n++ % 15 === 0) && (e.fs.stale(r) || e.count !== figureMeshes(r, inCrewOf(r)).out.length)) { e.fs.drop(); ctx.sets.delete(r); e = null; }
      if (!e) { const fs = new Figures(ctx), M = figureMeshes(r, inCrewOf(r)); for (const m of M.out) fs.add(m, matOf(ctx, m)); e = { fs, count: M.out.length, n: 1 }; ctx.sets.set(r, e); }
      e.fs.frame(camera, ctx.on); figures += e.fs.items.length;
    }
    PEOPLE_STATS.peers = { ms: performance.now() - t0, peers: now.size, figures };
  },
  dispose(ctx) { for (const e of ctx.sets.values()) e.fs.drop(); ctx.sets.clear(); },
});

// ---------------- the crowd (crowd.js) ----------------
// Tiles: per layout chunk, its near cells and its far cells (crowd.js gather's own split, by the same camera position),
// each an instanced drawable of the near or far figure with its people's records (crowd.js's 16 floats) and one culling
// box (the core culls an instanced drawable by one box). Made again whenever crowd.js gathers (the camera moved 8 m, or
// people arrived or were knocked over).
const CELL_R = 50 * 0.71;
function crowdUniforms(m) { const sh = { uniforms: {}, vertexShader: '#include <beginnormal_vertex>\n#include <begin_vertex>', fragmentShader: '#include <color_fragment>' }; m.onBeforeCompile(sh, null); return sh.uniforms; }
function crowdMesh(ctx, geo) {
  const A = geo.attributes, n = A.position.count;
  return ctx.mesh({ vertexCount: n, indexCount: geo.index.count, indexType: 'u16', attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, { slot: 'custom0', type: 'f32x1', buffer: 1, stride: 4 }],
    buffers: [f32(A.position, 3, n), f32(A.aMat, 1, n)], indices: geo.index.array.subarray(0, geo.index.count), aabb: { center: [0, 0.5, 0], half: [1, 1, 1] } });
}
registerLayer({
  id: CROWD, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) { ctx.mat = await ctx.material('crowd_low'); ctx.C = null; ctx.tiles = new Map(); ctx.gathers = -1; },
  update(ctx, { camera }) {
    const t0 = performance.now(), F = ctx.flight, C = F?.world?.crowd, g = ctx.gfx;
    if (!C?.on) return;
    if (ctx.C !== C) { /* (once per World's crowd: the two figures and their pose textures) */
      ctx.C = C; ctx.figs = [C.near, C.far].map((m) => {
        const U = crowdUniforms(m.material), img = U.uCrVat.value.image;
        const vt = ctx.texture({ width: img.width, height: img.height, format: 'rgba16f' }); g.textureData(vt, img.data, { width: img.width, height: img.height });
        return { m, U, vt, mesh: crowdMesh(ctx, m.geometry) };
      });
    }
    /* (the crowd's clock, crowd.js uCrT, is global slot 7 x: it changes every frame, so frameGlobals.js sends it per view,
       in slot 1's w, and sgGlobal(7) reads it from there: CONVENTIONS.md "Global slots") */
    let bytes = 0;
    if (C.stats.gathers !== ctx.gathers && C.at) { /* crowd.js gathered: the same cells, split into tiles */
      ctx.gathers = C.stats.gathers; const cp = C.at, Lv = C.L, want = new Map();
      for (const e of C.chunks.values()) if (e.cells) for (const q of e.cells.values()) {
        const d = Math.max(0, Math.hypot(q.x - cp.x, q.y - cp.y, q.z - cp.z) - CELL_R);
        if (d > Lv.reach || !q.p.length) continue;
        const k = e.c.k + (d < Lv.near ? '|n' : '|f'); let w = want.get(k); if (!w) want.set(k, (w = { near: d < Lv.near, lists: [], n: 0 })); w.lists.push(q.p); w.n += q.p.length / 16;
      }
      for (const [k, w] of want) {
        let t = ctx.tiles.get(k); const fig = ctx.figs[w.near ? 0 : 1];
        if (t && t.cap < w.n) { g.destroyInstances(t.inst); ctx.own.instances.splice(ctx.own.instances.indexOf(t.inst), 1); t.inst = 0; }
        if (!t) {
          const mi = ctx.instance(ctx.mat), U = fig.U; g.setTexture(mi, 'vat', fig.vt, NEAREST);
          g.setParam(mi, 'vatK', 'float4', [U.uCrStride.value, U.uCrWalkN.value, U.uCrStand.value, U.uCrSit.value]); g.setParam(mi, 'reach', 'float', C.U.uCrReach.value);
          t = { mi, dr: ctx.drawable({ mesh: fig.mesh, mi }), inst: 0, cap: 0, n: 0 }; ctx.tiles.set(k, t);
        }
        const rec = new Float32Array(w.n * 16); let o = 0; for (const p of w.lists) { rec.set(p, o); o += p.length; }
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < rec.length; i += 16) for (let s = 0; s < 2; s++) { const L = rec[i + 3] * s, x = rec[i] + rec[i + 4] * L, y = rec[i + 1] + rec[i + 6] * s, z = rec[i + 2] + rec[i + 5] * L; if (x < lo[0]) lo[0] = x; if (y < lo[1]) lo[1] = y; if (z < lo[2]) lo[2] = z; if (x > hi[0]) hi[0] = x; if (y > hi[1]) hi[1] = y; if (z > hi[2]) hi[2] = z; }
        const aabb = { center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2 + 1, (lo[2] + hi[2]) / 2], half: [(hi[0] - lo[0]) / 2 + 1, (hi[1] - lo[1]) / 2 + 1.5, (hi[2] - lo[2]) / 2 + 1] };
        if (!t.inst) { t.cap = Math.ceil(w.n * 1.3); t.inst = ctx.instances({ drawable: t.dr, mi: t.mi, capacity: t.cap, texels: 4, count: w.n, aabb }); }
        else { g.instanceCount(t.inst, w.n); g.instanceBounds(t.inst, aabb); }
        g.instanceData(t.inst, 0, w.n, 4, rec); bytes += rec.byteLength + 12;
        t.n = w.n;
      }
      for (const [k, t] of ctx.tiles) if (!want.has(k) && t.n) { g.instanceCount(t.inst, 0); t.n = 0; }
    }
    const on = ctx.on && C.group.visible && (C.group.layers.mask & (camera?.layers.mask ?? 1)) !== 0, ds = [], vis = [];
    for (const t of ctx.tiles.values()) { ds.push(t.dr); vis.push(on && t.n > 0); }
    if (ds.length) g.visibility(ds, vis);
    let near = 0, far = 0, tn = 0; for (const [k, t] of ctx.tiles) if (t.n) { tn++; if (k.endsWith('|n')) near += t.n; else far += t.n; }
    PEOPLE_STATS.crowd = { ms: performance.now() - t0, tiles: tn, near, far, bytes };
  },
});
