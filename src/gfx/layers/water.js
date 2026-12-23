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
//                reef or not; and its uniforms), each frame the uniforms copied to it (about 30 small records), the
//                plane's transform (World.update moves it with the camera), and the textures the game swaps or rewrites
//                (outerTex, farMask: by their version) uploaded again when they change. The layout window's bits
//                (layBits, 16 words) become a WIN x WIN R8 table (layCut), rewritten when a word changes.
//                The layout's water meshes come and go as its chunks stream and change level (layout/runtime.js show,
//                blockWater), and it counts it (waterVer): the layer then looks through the layout's group for them and makes or
//                drops their core meshes, in the same frame (the sea is cut out under a chunk at once: a chunk's water
//                taken up later was a hole in the sea till then); each frame it copies their visibility.
// Draw order: ORDER.water (the game's WATER_ORDER: after the opaque world, before the ground).
// Name: world.water, the Classic owner of the plane. Classic's world.shoreWater, the layout's water (inside
// world.layout.group) and the lakes (inside world.towns.group) are drawn by this layer too.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { FOG } from '../../shaders.js';
import { setLiteFogParams, cachedParams } from './liteFog.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.water': [{ output: 'water_low', needs: ['!reef'] }, { output: 'water_low_reef', needs: ['reef'] }, { output: 'water_low_shore', needs: ['!reef', 'shore'] }, { output: 'water_low_shore_reef', needs: ['reef', 'shore'] }, { output: 'water_low_vdepth', needs: ['!reef'] }, { output: 'water_low_vdepth_reef', needs: ['reef'] }],
};

export const ID = 'world.water';
const c3 = (c) => [c.r, c.g, c.b], v3 = (v) => [v.x, v.y, v.z];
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
    const S = (ctx.water = { world, U, mis: new Map(), mats: new Map(), meshes: new Map(), m16: new Float32Array(16), outerVer: -1, outerSrc: null, maskVer: -1, maskSrc: null, laySig: '', wasOn: true, ms: 0, frames: 0, scans: 0 });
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
      S.shore = { obj: world.shoreWater, d: ctx.drawable({ mesh: meshOf(ctx, pos, idx), mi: this.mi(ctx, sw[0].material), transform: world.shoreWater.matrixWorld.elements }) };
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
    return m;
  },

  // a game water mesh drawn by the core: its arrays as they are (they never change: a changed mesh is a new geometry)
  track(ctx, obj, fixed = true) {
    const a = obj.geometry.attributes, dep = a.aDepth?.array ?? null;
    const mesh = meshOf(ctx, a.position.array, obj.geometry.index.array, dep);
    obj.updateMatrixWorld();
    const d = ctx.drawable({ mesh, mi: this.mi(ctx, obj.material), transform: obj.matrixWorld.elements });
    return { obj, d, mesh, fixed, vis: true };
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

  update(ctx) {
    const S = ctx.water, g = ctx.gfx, U = S.U, W = S.world, t0 = performance.now();
    if (S.waterVer !== W.layout?.waterVer || S.lakes !== W.towns?.lakes) this.scan(ctx);
    S.m16.set(W.water.matrixWorld.elements); g.xformList([S.plane.d], S.m16);
    // what the game shows of them (Layers.show still hides the whole layer)
    if (ctx.on) {
      const ds = [], vs = [];
      if (!S.wasOn) for (const e of [S.plane, S.shore, ...S.meshes.values()]) if (e) e.vis = true; /* (Layers.show has just shown them all) */
      for (const e of [S.plane, S.shore, ...S.meshes.values()]) { if (!e) continue; const v = shown(e.obj); if (v !== e.vis) { e.vis = v; ds.push(e.d); vs.push(v); } }
      if (ds.length) g.visibility(ds, vs);
    }
    S.wasOn = ctx.on;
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
      const b = LU.layBits.value, sig = Array.prototype.join.call(b, ',');
      if (sig !== S.laySig) { S.laySig = sig; for (let k = 0; k < S.layBytes.length; k++) S.layBytes[k] = (b[k >> 5] >>> (k & 31)) & 1 ? 255 : 0; g.textureData(S.lay, S.layBytes, { width: S.WIN, height: S.WIN }); }
    }
    // the uniforms, as World.applyLighting / update / tiles / farfield left them this frame
    const lw = LU?.layWin.value, P = (S.P ||= cachedParams(g)); /* (only what changed) */
    for (const { mi: m, U: u } of S.mis.values()) {
      const fg = u.fineGrid.value, ow = u.outerOrigin.value, fo = u.farMaskOrigin.value;
      P(m, 'fineGrid', 'float4', [fg.x, fg.y, fg.z, fg.w]);
      P(m, 'outer', 'float4', [ow.x, ow.y, S.outerSrc ? u.outerSize.value : 0, 0]);
      P(m, 'farM', 'float4', [fo.x, fo.y, S.maskSrc ? u.farMaskSize.value : 0, u.farCell.value]);
      P(m, 'layWin', 'float4', lw ? [lw.x, lw.y, lw.z, lw.w] : [0, 0, 1, 0]);
      P(m, 'sunDir', 'float3', v3(u.sunDir.value)); P(m, 'sunCol', 'float3', c3(u.sunCol.value));
      P(m, 'skyZen', 'float3', c3(u.skyZen.value)); P(m, 'skyHor', 'float3', c3(u.skyHor.value));
      P(m, 'deepCol', 'float3', c3(u.deepCol.value)); P(m, 'shallowCol', 'float3', c3(u.shallowCol.value)); P(m, 'sandCol', 'float3', c3(u.sandCol.value));
      P(m, 'wat', 'float4', [u.amb.value, u.rough.value, u.foamAmt.value, u.reef.value]);
      P(m, 'uTime', 'float', FOG.uTime.value);
      setLiteFogParams(g, m, ctx.scene, P);
    }
    S.ms += performance.now() - t0; S.frames++;
  },
});

export const waterStats = (layers) => { const S = layers?.live?.get(ID)?.ctx.water; return S ? { msPerFrame: S.frames ? S.ms / S.frames : 0, frames: S.frames, tracked: S.meshes.size, instances: S.mis.size, scans: S.scans } : null; };
