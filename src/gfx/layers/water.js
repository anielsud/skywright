// The water in New mode (#642 P5b): the sea plane, the core's shore mesh, the layout's water (its chunks and blocks) and
// the lakes, drawn by the core with gfx/materials/water_low.mat (src/shaders.js waterMaterial at Low, WATER_LITE).
//
//   build side   unchanged and shared: World.buildWater / buildShoreWater (src/world.js: the plane's grid, the shore mesh's
//                arrays, the normal map's canvas, the fine height grid), tiles.js updateWaterDepth (the streamed tiles'
//                depths), farfield.js writeMask (dry far cells), layout/runtime.js (its water arrays and window bits),
//                realBuildings.js buildLakes, World.applyLighting / update (the material's values: the water's one set of
//                uniforms, U, which every water material shares; a city's ponds copy it with their own colours)
//   Classic      unchanged: three ShaderMaterials on those meshes
//   New          this layer. One material instance per game water material (its program: plane, shore or depth-carrying,
//                reef or not; and its uniforms). Its numbers and the haze's go to the game's module (kern/air.h), which sends
//                what differs from what the instance has: with nothing changed, the waves' clock. The plane's transform goes
//                when World.update has moved it (every 2 km), the textures the game swaps or rewrites (outerTex, farMask: by
//                their version) when they change. The layout window's bits (layBits, 16 words) become a WIN x WIN R8 table
//                (layCut), rewritten when a word changes.
//                The layout's water meshes come and go as its chunks stream and change level (layout/runtime.js show,
//                blockWater), and it counts it (waterVer): the layer then looks through the layout's group for them and makes or
//                drops their core meshes, in the same frame (the sea is cut out under a chunk at once: a chunk's water
//                taken up later was a hole in the sea till then); what shows is asked again when it did so or a group was hidden or shown.
// Draw order: ORDER.water (the game's WATER_ORDER: after the opaque world, before the ground).
// Name: world.water, the Classic owner of the plane. Classic's world.shoreWater, the layout's water (inside
// world.layout.group) and the lakes (inside world.towns.group) are drawn by this layer too.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { air } from '../../airK.js';
import { HAZE } from './liteFog.js';
import { Shown } from './shown.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.water': [{ output: 'water_low', needs: ['!reef'] }, { output: 'water_low_reef', needs: ['reef'] }, { output: 'water_low_shore', needs: ['!reef', 'shore'] }, { output: 'water_low_shore_reef', needs: ['reef', 'shore'] }, { output: 'water_low_vdepth', needs: ['!reef'] }, { output: 'water_low_vdepth_reef', needs: ['reef'] }],
};

export const ID = 'world.water';
// an instance's own numbers (numbersOf writes them in this order), then the clock and the haze
let at = 0; const own = (name, type, n) => { const e = [name, type, at]; at += n; return e; };
export const WATER = [own('fineGrid', 'float4', 4), own('outer', 'float4', 4), own('farM', 'float4', 4), own('layWin', 'float4', 4), own('sunDir', 'float3', 3), own('sunCol', 'float3', 3), own('skyZen', 'float3', 3), own('skyHor', 'float3', 3), own('deepCol', 'float3', 3), own('shallowCol', 'float3', 3), own('sandCol', 'float3', 3), own('wat', 'float4', 4), ['uTime', 'float', 'sea'], ...HAZE];
export const WATER_OWN = at;
// u: a water material's uniforms, as World.applyLighting / update / tiles / farfield left them; lw: the layout's window; outer, mask: those textures are up
export function numbersOf(f, u, lw, outer, mask) {
  let k = 0; const v = (q) => { f[k++] = q.x; f[k++] = q.y; f[k++] = q.z; }, c = (q) => { f[k++] = q.r; f[k++] = q.g; f[k++] = q.b; }, fg = u.fineGrid.value, ow = u.outerOrigin.value, fo = u.farMaskOrigin.value;
  v(fg); f[k++] = fg.w; f[k++] = ow.x; f[k++] = ow.y; f[k++] = outer ? u.outerSize.value : 0; f[k++] = 0; f[k++] = fo.x; f[k++] = fo.y; f[k++] = mask ? u.farMaskSize.value : 0; f[k++] = u.farCell.value;
  if (lw) { v(lw); f[k++] = lw.w; } else { f[k++] = 0; f[k++] = 0; f[k++] = 1; f[k++] = 0; }
  v(u.sunDir.value); c(u.sunCol.value); c(u.skyZen.value); c(u.skyHor.value); c(u.deepCol.value); c(u.shallowCol.value); c(u.sandCol.value); f[k++] = u.amb.value; f[k++] = u.rough.value; f[k++] = u.foamAmt.value; f[k++] = u.reef.value; return k;
}
const NEAREST = SAMPLER.make({ min: 'nearest', mag: 'nearest' });

// the owned output for a game water material: its defines (shaders.js waterMaterial) pick the program
const outputOf = (m) => { const d = m.defines || {}, reef = 'WATER_REEF' in d ? '_reef' : ''; return 'WATER_VDEPTH' in d ? 'water_low_vdepth' + reef : 'WATER_SHORE' in d ? 'water_low_shore' + reef : 'water_low' + reef; };
// shown as three would draw it: it and every parent up to the scene visible
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

// a core mesh from three BufferGeometry arrays (position, optional aDepth -> CUSTOM0), its index as u16 or u32
function meshOf(ctx, pos, idx, dep = null) {
  const u32 = idx instanceof Uint32Array || pos.length / 3 > 65535, I = u32 ? Uint32Array.from(idx) : Uint16Array.from(idx);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { const v = pos[i + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  const attributes = [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers = [pos instanceof Float32Array ? pos : new Float32Array(pos)];
  if (dep) { attributes.push({ slot: 'custom0', type: 'f32x1', buffer: 1, offset: 0, stride: 4 }); buffers.push(dep instanceof Float32Array ? dep : new Float32Array(dep)); }
  return ctx.mesh({ vertexCount: pos.length / 3, indexCount: I.length, indexType: u32 ? 'u32' : 'u16', attributes, buffers, indices: I,
    aabb: { center: lo.map((l, a) => (l + hi[a]) / 2), half: lo.map((l, a) => Math.max(0.5, (hi[a] - l) / 2)) } });
}
const unown = (list, id) => { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); };

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.water, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world, g = ctx.gfx;
    if (!world?.waterMat || !world.water) throw new Error('no World water');
    const U = world.waterMat.userData.U;
    const S = (ctx.water = { world, U, mis: new Map(), mats: new Map(), meshes: new Map(), m16: new Float32Array(16).fill(NaN), vis: new Shown(), groups: -1, layWas: new Uint32Array(16), outerVer: -1, outerSrc: null, maskVer: -1, maskSrc: null, ms: 0, frames: 0, scans: 0 });
    // every program the game's water can use here, loaded up front (a layout or lake mesh may need one mid-flight)
    const reef = (U.reef.value ?? 0) > 0 ? '_reef' : '';
    for (const o of ['water_low' + reef, 'water_low_shore' + reef, 'water_low_vdepth' + reef, 'water_low_vdepth']) S.mats.set(o, null); /* (the last: a city's ponds, realBuildings.js POND, no reef) */
    await Promise.all([...S.mats.keys()].map(async (k) => S.mats.set(k, await ctx.material(k))));
    // the textures: the fine heights (R32F, nearest), the normal map (the game's canvas, mipmapped, repeating), the
    // streamed tiles' depths and the far mask (when the game has made them), the layout's window bits
    const fine = U.fineTex.value.image;
    S.fine = ctx.texture({ width: fine.width, height: fine.height, format: 'r32f' });
    g.textureData(S.fine, fine.data, { width: fine.width, height: fine.height });
    const nc = U.nrm.value.image;
    S.nrm = ctx.texture({ width: nc.width, height: nc.height, format: 'rgba8', levels: Math.floor(Math.log2(nc.width)) + 1, webUpload: true });
    g.uploadImage(S.nrm, nc); g.generateMipmaps(S.nrm);
    S.dummy = ctx.texture({ width: 1, height: 1, format: 'r8' }); g.textureData(S.dummy, new Uint8Array(1), { width: 1, height: 1 });
    S.dummyF = ctx.texture({ width: 1, height: 1, format: 'r16f' }); g.textureData(S.dummyF, new Uint16Array(1), { width: 1, height: 1 });
    S.WIN = world.layout?.U ? 22 : 0; /* (layout/runtime.js WIN: WIN * WIN cells, a bit each in WIN_U = 16 words; not exported there) */
    const lw = Math.max(1, S.WIN);
    S.lay = ctx.texture({ width: lw, height: lw, format: 'r8' });
    S.layBytes = new Uint8Array(lw * lw); g.textureData(S.lay, S.layBytes, { width: lw, height: lw });
    // the sea plane (World.waterGrid's arrays, moved with the camera) and the core's shore (one vertex buffer, one index
    // list per square in Classic: here one mesh, one draw)
    S.plane = this.track(ctx, world.water, false);
    const sw = world.shoreWater?.children?.filter((o) => o.isMesh) || [];
    if (sw.length) {
      const pos = sw[0].geometry.attributes.position.array, idx = []; for (const o of sw) { const ix = o.geometry.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i]); }
      S.shore = { obj: world.shoreWater, sent: null, d: ctx.drawable({ mesh: meshOf(ctx, pos, idx), mi: this.mi(ctx, sw[0].material), transform: world.shoreWater.matrixWorld.elements }) };
    }
    this.scan(ctx);
  },

  // the material instance for a game water material (one per program and uniform set)
  mi(ctx, mat) {
    const S = ctx.water, g = ctx.gfx, out = outputOf(mat), U = mat.uniforms, key = out + '|' + (U === S.U ? 'U' : mat.uuid);
    let e = S.mis.get(key); if (e) return e.mi;
    const material = S.mats.get(out); if (material == null) throw new Error('water: no material ' + out);
    const m = ctx.instance(material); S.mis.set(key, (e = { mi: m, U }));
    g.setTexture(m, 'fineTex', S.fine, NEAREST);
    g.setTexture(m, 'nrm', S.nrm, SAMPLER.make({ min: 'linearMipLinear', wrapS: 'repeat', wrapT: 'repeat' }));
    g.setTexture(m, 'outerTex', S.outer || S.dummyF); g.setTexture(m, 'farMask', S.mask || S.dummy, NEAREST); g.setTexture(m, 'layCut', S.lay, NEAREST);
    g.setParam(m, 'exposure', 'float', 1); /* (three's toneMappingExposure, main.js: 1) */
    e.look = air().look(g, m, WATER, WATER_OWN); return m;
  },

  // a game water mesh drawn by the core: its arrays as they are (they never change: a changed mesh is a new geometry)
  track(ctx, obj, fixed = true) {
    const a = obj.geometry.attributes, dep = a.aDepth?.array ?? null;
    const mesh = meshOf(ctx, a.position.array, obj.geometry.index.array, dep);
    obj.updateMatrixWorld();
    const d = ctx.drawable({ mesh, mi: this.mi(ctx, obj.material), transform: obj.matrixWorld.elements });
    return { obj, d, mesh, fixed, sent: null };
  },

  // the layout's water meshes (chunks' 'layout water', blocks' 'layout water block') and the lakes: made, dropped
  scan(ctx) {
    const S = ctx.water, W = S.world, g = ctx.gfx, seen = new Set(); S.scans++; S.waterVer = W.layout?.waterVer; S.lakes = W.towns?.lakes;
    const add = (o) => { if (!o?.isMesh || !o.geometry?.attributes.aDepth) return; seen.add(o.geometry); if (!S.meshes.has(o.geometry)) S.meshes.set(o.geometry, this.track(ctx, o)); };
    for (const grp of [W.layout?.group, W.layout?.cliffGroup]) for (const o of grp?.children || []) { if (o.isMesh) { if (o.name.startsWith('layout water')) add(o); } else for (const k of o.children) if (k.name === 'layout water') add(k); }
    if (W.towns?.lakes) add(W.towns.lakes);
    for (const [geo, e] of S.meshes) if (!seen.has(geo)) {
      S.meshes.delete(geo); g.destroyDrawable(e.d); unown(ctx.own.drawable, e.d); g.destroyMesh(e.mesh); unown(ctx.own.mesh, e.mesh);
    }
  },

  update(ctx, { camera, n }) {
    const S = ctx.water, g = ctx.gfx, U = S.U, W = S.world, t0 = performance.now(), L = W.layout; let look = ctx.on !== S.vis.on;
    if (S.waterVer !== L?.waterVer || S.lakes !== W.towns?.lakes) { this.scan(ctx); look = true; }
    { const e = W.water.matrixWorld.elements, m = S.m16; let moved = false; for (let k = 0; k < 16; k++) if (m[k] !== Math.fround(e[k])) { m[k] = e[k]; moved = true; } if (moved) g.xformList([S.plane.d], m); }
    // what the game shows of them: looked at when one came or went, or a group of them was hidden or shown
    { const q = (o, b) => (o && o.visible === false ? b : 0), k = q(W.group, 1) + q(W.water, 2) + q(W.shoreWater, 4) + q(L?.group, 8) + q(L?.cliffGroup, 16) + q(W.towns?.group, 32) + q(W.towns?.lakes, 64); if (k !== S.groups) { S.groups = k; look = true; } }
    if (look) { const V = S.vis.begin(ctx), is = (e) => V.is(e, shown(e.obj)); is(S.plane); if (S.shore) is(S.shore); for (const e of S.meshes.values()) is(e); V.end(g); }
    // textures the game makes or rewrites in flight: the streamed tiles' depths (tiles.js), the far field's mask
    const ot = U.outerTex.value;
    if (ot && (ot !== S.outerSrc || ot.version !== S.outerVer)) {
      const im = ot.image;
      if (ot !== S.outerSrc) { S.outer = ctx.texture({ width: im.width, height: im.height, format: 'r16f' }); for (const e of S.mis.values()) g.setTexture(e.mi, 'outerTex', S.outer); }
      g.textureData(S.outer, im.data, { width: im.width, height: im.height }); S.outerSrc = ot; S.outerVer = ot.version;
    }
    const fm = U.farMask.value;
    if (fm && (fm !== S.maskSrc || fm.version !== S.maskVer)) {
      const im = fm.image;
      if (fm !== S.maskSrc) { S.mask = ctx.texture({ width: im.width, height: im.height, format: 'r8' }); for (const e of S.mis.values()) g.setTexture(e.mi, 'farMask', S.mask, NEAREST); }
      g.textureData(S.mask, im.data, { width: im.width, height: im.height }); S.maskSrc = fm; S.maskVer = fm.version;
    }
    // the layout window's bits: a byte per cell
    const LU = W.layout?.U;
    if (LU && S.WIN) {
      const b = LU.layBits.value, w = S.layWas; let cut = false; for (let k = 0; k < w.length; k++) if (w[k] !== b[k]) { w[k] = b[k]; cut = true; }
      if (cut) { for (let k = 0; k < S.layBytes.length; k++) S.layBytes[k] = (b[k >> 5] >>> (k & 31)) & 1 ? 255 : 0; g.textureData(S.lay, S.layBytes, { width: S.WIN, height: S.WIN }); }
    }
    // each instance's numbers in, and out what differs
    const A = air(), lw = LU?.layWin.value; A.step(ctx.flight, ctx.scene, camera, n); A.begin();
    for (const e of S.mis.values()) { numbersOf(A.own(e.look), e.U, lw, S.outerSrc, S.maskSrc); A.add(e.look); }
    A.end(g);
    S.ms += performance.now() - t0; S.frames++;
  },
  dispose(ctx) { for (const e of ctx.water?.mis.values() || []) air().free(e.look); },
});

export const waterStats = (layers) => { const S = layers?.live?.get(ID)?.ctx.water; return S ? { msPerFrame: S.frames ? S.ms / S.frames : 0, frames: S.frames, tracked: S.meshes.size, instances: S.mis.size, scans: S.scans } : null; };
