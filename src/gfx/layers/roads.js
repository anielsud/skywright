// The road network's ribbons in New mode (#642 world rest): what src/roads.js buildRoadMeshes puts in world.roadGroup's
// tiles beside the structures (roadStructures.js): the roads outside the baked layout's chunks (at New York Low the few
// the layout's ground map does not cover; on the islands, the canyon and in Lauterbrunnen most of the place's roads).
// Notes: src/gfx/layers/notes/roads.md.
//
//   world.roadGroup.ribbons   per road tile (roads.js tiles, built nearest first as the camera nears: Classic's own
//                             streaming; the tile's meshes merged per material):
//     tarmac    the carriageway with its markings (roadSurface.js tarmacMaterial, `tarmac4-<region>-lean|layout3`), also
//               the junction boxes and an alley's (surface 0) way    -> street_low_tarmac_vl (day), _vl_lamp (night)
//     deck      the decks' and tubes' carriageway on a place with a layout (the same tarmac, rLay 1) -> the same outputs
//     shoulder  the gravel shoulders (shoulderMaterial)                                         -> street_low_shoulder_vl
//     walk      a city's pavements with their kerbs after them in the index (sidewalkMaterial; t.walks: the kerbs drawn
//               only within KERB_D, the pavements within WALK_D) -> street_low_walk_lean_cut (day), _lamp_cut (night)
//     path      the ways off the street network and the plazas (pathMaterial: paving, gravel)  -> path_low_vl
// Every output lights per vertex (light_vertex.glsl) and keeps Classic's layout cut (layout.clip: inside a baked chunk the
// layout draws the road): one texel fetch where the layout window is, none outside it. The patterns (markings, slabs,
// pavers, gravel) stay per pixel, as Classic's lean programs have them.
// Per frame the layer does only what the game's state changed: a tile built or its ribbons meshed again (restGen: what
// the layout covered, meshed once the camera has left), the lamps on or off (an instance swap per drawable), the group
// hidden (high up), the parameters (only those that moved: the layout window's bits). Draw distances are the core's
// (DRAW_BOX far from each drawable's own box, as roadStructures.js): a tile's ribbons within D, its pavements within
// WALK_D and kerbs within KERB_D.
// The embankment skirts off a city (`skirt`: the terrain patch's material, where the baked grid is too coarse; 21k
// triangles at Lauterbrunnen) -> terrain_low_layout's lean outputs, picked per mesh by its box (groundKit.js groundPick).
// Also here: airport.road (below), the airport's landside road. Not here: the rail line (no place has one today).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor, groundParams, vals, terrainParams, groundOutputs, groundPick, Watch } from './groundKit.js';
import { TUBES } from '../../shaders.js';
import { LandK, OTHER_SET } from '../../landK.js';
import { SAMPLER } from '../gfx.js';
import { ROAD_U } from '../../roadSurface.js';
import { floatsOf } from '../../threeFast.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.roadGroup.ribbons': [{ output: 'street_low_tarmac_vl', needs: ['unlit'] }, { output: 'street_low_tarmac_vl_lamp', needs: ['lamps'] }, { output: 'street_low_walk_lean_cut', needs: ['city', 'unlit'] }, { output: 'street_low_walk_lean_lamp_cut', needs: ['city', 'lamps'] }, 'street_low_shoulder_vl', 'path_low_vl', { output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean_f', needs: ['!city', 'rock'] }],
  'airport.road': [{ output: 'street_low_tarmac_vl', needs: ['unlit'] }, { output: 'street_low_tarmac_vl_lamp', needs: ['lamps'] }],
};

export const ID = 'world.roadGroup.ribbons';
const LAY = BITS.world | BITS.ground, NEAR = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
const OUT = { tarmac: ['street_low_tarmac_vl', 'street_low_tarmac_vl_lamp'], deck: ['street_low_tarmac_vl', 'street_low_tarmac_vl_lamp'], walk: ['street_low_walk_lean_cut', 'street_low_walk_lean_lamp_cut'], shoulder: ['street_low_shoulder_vl'], path: ['path_low_vl'] };
const KINDS = Object.keys(OUT);
const reach = (S, d) => d + 0.21 * S.TILE; /* (roadStructures.js: from the tile's circle to its box's nearest point) */

/* (a geometry's box: the worker's, or its positions') */
const boxOfGeo = (geo, P) => { const B = geo.boundingBox; return B ? [B.min.x, B.min.y, B.min.z, B.max.x, B.max.y, B.max.z] : boxOfArr(P); };
const boxOfArr = (P) => { let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i + 2 < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1]; };
const aabbOf = (b, pad = 1) => ({ center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + pad, (b[4] - b[1]) / 2 + pad, (b[5] - b[2]) / 2 + pad] });
const f32 = (a) => floatsOf(a);
const idxOf = (g) => { const n = g.attributes.position.count; if (g.index) { const a = g.index.array; return n > 65535 || a instanceof Uint32Array ? (a instanceof Uint32Array ? a : Uint32Array.from(a)) : (a instanceof Uint16Array ? a : Uint16Array.from(a)); } return n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i); };
/* (the ribbons' vertex layout, street_low.mat / path_low.mat: position, normal -> custom0, uv -> uv0, rinfo -> custom1, rjunc -> custom2) */
const SLOTS = [['position', 'position', 'f32x3', 3], ['normal', 'custom0', 'f32x3', 3], ['uv', 'uv0', 'f32x2', 2], ['rinfo', 'custom1', 'f32x3', 3], ['rjunc', 'custom2', 'f32x4', 4]];
function ribbonMesh(g, geo) {
  const A = SLOTS.map(([name, , , n]) => { const a = geo.attributes[name]; if (a) return f32(a); const z = new Float32Array(geo.attributes.position.count * n); if (name === 'normal') for (let i = 1; i < z.length; i += 3) z[i] = 1; /* (no normals: up, the airport's landside road) */ return z; });
  const ix = idxOf(geo), b = boxOfGeo(geo, A[0]), bytes = A.reduce((s, a) => s + a.byteLength, ix.byteLength);
  const id = g.createMesh({ vertexCount: A[0].length / 3, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: SLOTS.map(([, slot, type], i) => ({ slot, type, buffer: i, offset: 0, stride: 0 })), buffers: A, indices: ix, aabb: aabbOf(b) });
  return { id, box: b, tris: ix.length / 3, n: ix.length, bytes };
}
const u = (U, k, d) => U?.[k]?.value ?? d;

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.ground, bits: LAY,
  async create(ctx) {
    const W = ctx.flight?.world, G = W?.roadGroup, S = G?.userData.structs, RB = G?.userData.ribbonMats; if (!S || !RB) throw new Error('no road group ribbon materials');
    const g = ctx.gfx; ctx.kit = kitFor(ctx).acquire();
    const kinds = KINDS.filter((k) => RB[k]), names = [...new Set(kinds.flatMap((k) => OUT[k]))];
    const mats = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await ctx.material(n)])));
    const white = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(white, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 });
    /* (per kind its instances, day then night where it has a lamp output; the same three material behind them) */
    const M = {}; for (const k of kinds) M[k] = { mat: RB[k], mis: OUT[k].map((n) => { const mi = g.createInstance(mats[n]); if (RB[k].polygonOffset) g.setState(mi, { polygonOffset: [RB[k].polygonOffsetFactor, RB[k].polygonOffsetUnits] }); return mi; }) };
    const byMat = new Map(); for (const k of kinds) if (!byMat.has(RB[k])) byMat.set(RB[k], k); /* (an alley's tarmac is the tarmac: one kind a material) */
    ctx.R = { W, G, S, RB, M, byMat, white: { coreId: white }, tiles: new Map(), night: null, stats: { meshes: 0, draws: 0, tris: 0, bytes: 0 } };
    /* (what is shown: kern/land.h; slot 0: all but the skirts, whose outputs each have their own) */
    const K = (ctx.R.K = new LandK()); ctx.R.slot = K.slot(true); ctx.R.watch = new Watch(ctx.kit).hold(ROAD_U.rLamp); for (const k of kinds) ctx.R.watch.of(RB[k]); if (RB.skirt) ctx.R.watch.of(RB.skirt); K.look(TUBES, [RB.skirt?.userData.U]);
    for (const k of kinds) for (const mi of M[k].mis) params(ctx, k, mi);
    /* (the embankment skirts: the terrain patch's material (its uniforms), so its family's lean outputs, picked per mesh by
       its box as the patch's own (groundKit.js groundPick); meshed only off a city) */
    if (RB.skirt && !W.loc.city) { const outs = groundOutputs(SKIRT), sm = await Promise.all(outs.map((o) => ctx.material(o)));
      ctx.R.SK = { mis: new Map(outs.map((o, i) => { const mi = g.createInstance(sm[i]); g.setState(mi, { polygonOffset: [RB.skirt.polygonOffsetFactor ?? -1, RB.skirt.polygonOffsetUnits ?? -1] }); terrainParams(ctx.kit, mi, RB.skirt); return [o, mi]; })), used: new Set(), at: new Map() }; }
  },
  update(ctx) {
    const R = ctx.R, g = ctx.gfx;
    for (const t of R.G.userData.tiles) {
      if (!t.built) continue;
      let r = R.tiles.get(t);
      if (r && r.n === t.meshes.length) continue;
      if (!r) R.tiles.set(t, (r = { n: -1, items: new Map() }));
      sync(ctx, t, r);
    }
    const night = ROAD_U.rLamp.value > 0; ctx.kit.layBits(); /* (the shared cut table kept current: written in place, once a frame for every layer) */ for (const k in R.M) ctx.kit.gTables(R.M[k].mat.userData?.U); if (R.SK) ctx.kit.gTables(R.RB.skirt.userData.U);
    if (R.watch.dirty()) { /* (what the parameters are read from changed: the layout's window, the lamps, the tunnels near) */
      for (const k in R.M) { const m = R.M[k]; params(ctx, k, m.mis[night && m.mis.length > 1 ? 1 : 0]); }
      if (R.SK) { for (const i of R.K.look(TUBES, [R.RB.skirt.userData.U])) { const it = R.SK.at.get(i), out = groundPick(SKIRT, R.K.need(i)); R.SK.used.add(out); g.setMaterial(it.ds[0], R.SK.mis.get(out)); } for (const o of R.SK.used) terrainParams(ctx.kit, R.SK.mis.get(o), R.RB.skirt); }
    }
    if (night !== R.night) { for (const r of R.tiles.values()) for (const it of r.items.values()) { const mis = R.M[it.kind]?.mis; if (mis?.length > 1) for (const d of it.ds) g.setMaterial(d, mis[night ? 1 : 0]); } R.night = night; }
    R.K.step(ctx.on && R.G.visible !== false, g);
  },
  dispose(ctx) {
    const R = ctx.R; if (!R) { ctx.kit?.release(); return; }
    const g = ctx.gfx;
    for (const r of R.tiles.values()) for (const it of r.items.values()) drop(ctx, it);
    for (const k in R.M) for (const mi of R.M[k].mis) { ctx.kit.forget(mi); g.destroyInstance(mi); }
    if (R.SK) for (const mi of R.SK.mis.values()) { ctx.kit.forget(mi); g.destroyInstance(mi); }
    R.K.free(); ctx.kit.release();
  },
});

// a kind's parameters from its three material's uniforms (roadSurface.js: userData.U), sent where they changed
function params(ctx, kind, mi) {
  const R = ctx.R, kit = ctx.kit, g = ctx.gfx, mat = R.M[kind].mat, U = mat.userData?.U || {}, sm = kit.sentOf(mi);
  const lb = kit.layBits(); if (sm.get('layBits') !== 't' + lb) { g.setTexture(mi, 'layBits', lb, NEAR); sm.set('layBits', 't' + lb); }
  const gt = kit.gTables(U); if (sm.get('gTables') !== 't' + gt) { g.setTexture(mi, 'gTables', gt, NEAR); sm.set('gTables', 't' + gt); }
  let ok = kit.bind(mi, 'satHi', R.white);
  const em = vals(mat.emissive || { r: 0, g: 0, b: 0 }, 3), base = [['emissive', em], ['uGF', [1]], ['layWin', R.noCut ? [0, 0, 1, 0] : kit.layWin()], ...groundParams(U)];
  if (kind === 'path') {
    const ps = u(U, 'pSize', { x: 1, y: 1 });
    kit.set(mi, [...base, ['pTint', vals(u(U, 'pTint', null), 3)], ['gTint', vals(u(U, 'gTint', null), 3)], ['pShape', [ps.x, ps.y, u(U, 'pVary', 0), u(U, 'pJoint', 0)]], ['rLamp', [u(U, 'rLamp', 0)]]]);
    ok = kit.bind(mi, 'pD', u(U, 'pD', null)) && ok; return kit.bind(mi, 'gD', u(U, 'gD', null)) && ok;
  }
  /* (street_low: the tarmac's look per region, the pavement's lamps; the shoulder's gravel as surfTex and its tint as rTint.
     rough.x is the light's roughness per vertex: the tarmac's per-pixel one is 0.96 off the wheel tracks, 0.84 on them) */
  const rough = kind === 'shoulder' ? [1, 0] : kind === 'walk' ? [mat.roughness ?? 0.85, 0] : [0.93, 0];
  kit.set(mi, [...base, ['rA', [u(U, 'rRegion', 0), u(U, 'rWear', 0), u(U, 'rLay', 0), u(U, 'rLW', 0)]], ['rB', [u(U, 'rYellow', 0), u(U, 'rLit', 0), u(U, 'rCity', 0), u(U, 'rLamp', 0)]],
    ['rDash', vals(u(U, 'rDash', null), 4)], ['rTint', kind === 'shoulder' ? vals(u(U, 'gTint', null), 3) : u(U, 'rTint', null) ? vals(U.rTint.value, 3) : [1, 1, 1]], ['rough', rough]]);
  return kit.bind(mi, 'surfTex', u(U, kind === 'shoulder' ? 'gD' : kind === 'walk' ? 'sD' : 'rD', null)) && ok;
}

// a tile's ribbon meshes against what the layer has for it: new meshes in, gone ones out
function sync(ctx, t, r) {
  const R = ctx.R, g = ctx.gfx, S = R.S, live = new Set(), night = ROAD_U.rLamp.value > 0;
  const walks = new Map((t.walks || []).map((k) => [k.m, k.split]));
  for (const m of t.meshes) {
    if (R.SK && m.isMesh && m.material === R.RB.skirt && !m.userData?.standIn && m.geometry.attributes.position.count) { live.add(m); if (!r.items.has(m)) skirtIn(ctx, r, m); continue; }
    const kind = m.isMesh && !m.isInstancedMesh ? R.byMat.get(m.material) : null; if (!kind) continue;
    live.add(m); if (r.items.has(m)) continue;
    const ms = ribbonMesh(g, m.geometry); ctx.letGo(m.geometry); /* (#642 keep meshes: kept for the World, its arrays let go: gpuFree.js coreSent) */
    const mis = R.M[kind].mis, mi = mis[night && mis.length > 1 ? 1 : 0], split = walks.get(m), ds = [];
    const mk = (offset, count, far) => { const d = g.createDrawable({ mesh: ms.id, mi, order: ORDER.ground + 1, layers: LAY, hidden: true, offset, count }); g.drawBox(d, ms.box, { cull: true, far: reach(S, far) }); ds.push(d); };
    /* (a pavement mesh: its slabs [0, split) within WALK_D, its kerbs after them within KERB_D, roads.js update) */
    if (split != null && split < ms.n) { mk(0, split, Math.min(S.D, R.RB.WALK_D)); mk(split, ms.n - split, Math.min(S.D, R.RB.KERB_D)); }
    else mk(0, ms.n, kind === 'walk' ? Math.min(S.D, R.RB.WALK_D) : S.D);
    const st = R.K.set(OTHER_SET); for (const d of ds) R.K.add(st, d, R.slot, -1);
    r.items.set(m, { ds, st, mesh: ms.id, kind, tris: ms.tris, bytes: ms.bytes }); R.stats.meshes++; R.stats.draws += ds.length; R.stats.tris += ms.tris; R.stats.bytes += ms.bytes;
  }
  for (const [m, it] of r.items) if (!live.has(m)) { drop(ctx, it); r.items.delete(m); }
  r.n = t.meshes.length;
}
// a skirt mesh: positions and its index (terrain_low_layout's slots: the normal from the baked map), the output its box needs
const SKIRT = 'terrain_low_layout';
function skirtIn(ctx, r, m) {
  const R = ctx.R, g = ctx.gfx, geo = m.geometry, n = geo.attributes.position.count, P = f32(geo.attributes.position), ix = idxOf(geo), b = boxOfGeo(geo, P);
  const id = g.createMesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [P], indices: ix, aabb: aabbOf(b) });
  ctx.letGo(geo); const st = R.K.set(OTHER_SET), i = R.K.add(st, 0, R.slot, 0, b), out = groundPick(SKIRT, R.K.need(i)); R.SK.used.add(out);
  const d = g.createDrawable({ mesh: id, mi: R.SK.mis.get(out), order: ORDER.ground + 1, layers: LAY, hidden: true }); g.drawBox(d, b, { cull: true, far: reach(R.S, R.S.D) });
  const it = { ds: [d], st, bit: i, mesh: id, kind: 'skirt', tris: ix.length / 3, bytes: P.byteLength + ix.byteLength }; R.K.draws(i, d); R.SK.at.set(i, it); r.items.set(m, it); R.stats.meshes++; R.stats.draws++; R.stats.tris += ix.length / 3; R.stats.bytes += P.byteLength + ix.byteLength;
}
function drop(ctx, it) { const g = ctx.gfx, R = ctx.R; R.K.gone(it.st); if (it.bit !== undefined) R.SK.at.delete(it.bit); for (const d of it.ds) g.destroyDrawable(d); g.destroyMesh(it.mesh); R.stats.meshes--; R.stats.draws -= it.ds.length; R.stats.tris -= it.tris; R.stats.bytes -= it.bytes; }

// what the layer draws (tools)
export function ribbonStats(layers) { const R = layers?.live?.get(ID)?.ctx.R; return R ? { tiles: R.tiles.size, ...R.stats } : null; }

// airport.road: the airport's landside road (airportGround.js 'landside road': the network's tarmac, tarmacMaterial
// without lean: its noise is the lean program's constant here), drawn as one ribbon with the same outputs
registerLayer({
  id: 'airport.road', views: ['flight'], life: 'world', order: ORDER.ground, bits: LAY,
  async create(ctx) {
    const W = ctx.flight?.world, o = W?.airportGround?.meshes.find((m) => m.name === 'landside road'); ctx.R = null; if (!o?.geometry) return;
    const g = ctx.gfx; ctx.kit = kitFor(ctx).acquire();
    const mats = await Promise.all(OUT.tarmac.map((n) => ctx.material(n))), m = o.material;
    const white = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(white, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 });
    const mis = mats.map((mt) => { const mi = ctx.instance(mt); if (m.polygonOffset) g.setState(mi, { polygonOffset: [m.polygonOffsetFactor, m.polygonOffsetUnits] }); return mi; });
    ctx.R = { o, M: { tarmac: { mat: m, mis } }, white: { coreId: white }, night: null, noCut: true }; /* (Classic's isn't clipped by the layout: layWin empty, no cell cut) */
    for (const mi of mis) params(ctx, 'tarmac', mi);
    o.updateMatrixWorld(); const ms = ribbonMesh(g, o.geometry);
    ctx.R.d = ctx.drawable({ mesh: ms.id, mi: mis[0], order: ORDER.ground + 1, layers: LAY, transform: o.matrixWorld.elements });
    g.drawBox(ctx.R.d, ms.box, { cull: true });
  },
  update(ctx) {
    const R = ctx.R; if (!R) return;
    const night = ROAD_U.rLamp.value > 0, mi = R.M.tarmac.mis[night ? 1 : 0];
    if ((R.n = (R.n || 0) + 1) % 8 === 1 || ROAD_U.rLamp.value !== R.lamp) { R.lamp = ROAD_U.rLamp.value; params(ctx, 'tarmac', mi); } /* (every 8th frame, at once when the lamps change) */
    if (night !== R.night) { ctx.gfx.setMaterial(R.d, mi); R.night = night; }
    const on = ctx.on && R.o.visible !== false && R.o.parent?.visible !== false; if (on !== R.vis) { ctx.gfx.visibility([R.d], on); R.vis = on; }
  },
  dispose(ctx) { ctx.kit?.release(); },
});
