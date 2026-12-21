// A building's destruction in New mode (#642 P9): the debris chunks, glass shards, rubble mounds and scorch marks of
// src/destruction.js (World.destruct), and the toppling top section of a tall tower. The damaged wall itself is the
// buildings layer's (its damage program, building_low_dd); the dust, smoke and fires are effects.js's (layers/fx.js).
// Notes: src/gfx/layers/notes/effects.md.
//
//   build side   unchanged and shared: destruction.js simulates every piece (falling, tumbling, landing on the ground
//                it reads with heightAt, sleeping as rubble) and writes the pools' InstancedMesh matrices; the pieces'
//                looks (a building's wall or roof colour per chunk, a glass tint per shard) are its instance attributes
//   Classic      unchanged: those InstancedMeshes, the proxy mesh
//   New          this layer, reading those arrays: per pool ONE instanced drawable of inst_std_low (_blend for the
//                scorch marks), its records (the pool's instance matrices and colours) sent only when destruction.js
//                rewrote them (the attribute versions moved); the toppling top as building_low_ddn (airportArea.js's
//                building drawable), its transform when it moved
// Differences from Classic, by choice (lean programs, judged by looking: notes/effects.md): no facade texture on a chunk or a
// mound. A chunk's faces take the colours of the bits of its facade cell Classic's chunk shows (destruction.js chunkGeo: the
// bay's corners on five faces, a bit of window on the sixth): the cell's wall colour (buildings.js cellAverages) times the
// building's colour, mixed with the glass by how much of that bit is window (WINDOW_RECTS), a shade per face (vertex colours),
// and the window face glossy (its own material instance: the sky's glint); a mound is the wall colour, darkened by its windows. Programs: inst_std_low and _blend are the traffic's (linked at load); cavity_low (the burnt hollows) and
// building_low_ddn are in OUTPUTS: warm-drawn at the loading screen by the warm-up (src/gfx/LAYERS.md), so a crash links
// nothing.
// Name: world.destruct.group (the Classic owner).
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Inst } from './traffic.js';
import { bldInstance, bldMesh, bldParams, bldFrame } from './airportArea.js';
import { WINDOW_RECTS } from '../../buildings.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.destruct.group': ['inst_std_low', 'inst_std_low_blend', 'building_low_ddn', 'cavity_low'],
};

export const ID = 'world.destruct.group';
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const ROCK = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); // (a chunk's or a mound's surface: the building's colour, matte)
const SLAB = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 }); // (a chunk's wall faces: some of the sky's light on their shaded sides, as Classic's facade program gives them)
const PANE = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0 }); // (a chunk's window face: glossy)

/* a chunk (destruction.js chunkGeo, a box): the uv rect each face shows of its cell (faces 0-3, 5: a corner of the bay; 4: a
   bit of window), a shade per face (Classic's facade lights and textures each face differently), the glass's colour
   (buildings.js C.GLASS's pane gradient, linear, untinted as Classic's glass is, a little of the sky it shows by day) */
const FACE_UV = [0, 1, 2, 3, 4, 5].map((f) => (f === 4 ? [0.3, 0.35, 0.7, 0.75] : [0.01 + (f % 2) * 0.75, 0.02 + (f % 3 === 1 ? 0.78 : 0), 0.23 + (f % 2) * 0.75, 0.22 + (f % 3 === 1 ? 0.78 : 0)]));
const FACE_K = [1.0, 0.84, 1.1, 0.92, 1.0, 0.88], GLASS = [0.017, 0.028, 0.054];
const WALLS = 30; /* (indices: the five wall faces first, then the window face's 6) */
function chunkMeshGeo(g) {
  const A = g.attributes, n = A.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.fill(FACE_K[Math.min(5, (i / 4) | 0)], i * 3, i * 3 + 3);
  const I = g.index.array, ix = new Uint16Array(36); let k = 0;
  for (const f of [0, 1, 2, 3, 5, 4]) for (let j = 0; j < 6; j++) ix[k++] = I[f * 6 + j];
  return { geo: { attributes: { position: A.position, normal: A.normal, uv: A.uv, color: { array: col, itemSize: 3 } } }, ix };
}
/* per cell: [wall r, g, b (linear), the window share of the wall faces' bits, of the window face's] from the averages (row 0:
   the wall outside the window rect); the wall is tinted by the chunk's colour bytes, the glass is not */
function cellLooks(av) {
  const NC = av.length / 12, out = new Float32Array(NC * 5);
  const over = (a, r) => (r ? Math.max(0, Math.min(a[2], r[2]) - Math.max(a[0], r[0])) * Math.max(0, Math.min(a[3], r[3]) - Math.max(a[1], r[1])) / ((a[2] - a[0]) * (a[3] - a[1])) : 0);
  for (let c = 0; c < NC; c++) {
    const r = WINDOW_RECTS[c]?.r, o = c * 5, w4 = over(FACE_UV[4], r); let ww = 0;
    for (const f of [0, 1, 2, 3, 5]) ww += over(FACE_UV[f], r) / 5;
    out[o] = av[c * 4] / 255; out[o + 1] = av[c * 4 + 1] / 255; out[o + 2] = av[c * 4 + 2] / 255; out[o + 3] = ww; out[o + 4] = w4;
  }
  return out;
}
// the chunks: three instanced drawables over one mesh: a chunk of a cell without a window drawn whole and matte; one with,
// its wall faces matte and its window face with the glossy instance
function chunkItem(ctx, o) {
  const g = o.geometry, A = g.attributes, { geo, ix } = chunkMeshGeo(g), L = stdLayout(geo);
  const mesh = ctx.mesh({ ...L, indexCount: 36, indexType: 'u16', indices: ix, aabb: boxOf(g) });
  const [mw, mb, mg] = [SLAB, SLAB, PANE].map((m) => { const mi = ctx.instance(ctx.M.std); stdParams(ctx.kit, mi, m, ctx.white, { instColor: true, vertexColors: true }); return mi; }); /* (one each: an instance set's table is its material instance's) */
  const sets = [new Inst(ctx, mesh, mw, { r: 8, tris: 12 }), new Inst(ctx, mesh, mb, { count: WALLS, r: 8, tris: 10 }), new Inst(ctx, mesh, mg, { offset: WALLS, count: 6, r: 8, tris: 2 })];
  for (const I of sets) { I.begin(); I.add(o.instanceMatrix.array, 0); I.send(); } /* (the pool's parked instance: every set exists from the start) */
  return { o, sets, look: 'chunk', col: A.color, atl: A.atl, mv: -1, cv: -1, sent: [true, true, true] };
}
function chunkUpdate(ctx, it, on) {
  const o = it.o, n = o.count, v = on && shown(o) && (o.layers.mask & 1) !== 0 && n > 1, [Iw, Ib, Ig] = it.sets;
  const mv = o.instanceMatrix.version, cv = it.col.version, dirty = v && (mv !== it.mv || cv !== it.cv);
  if (dirty) {
    for (const I of it.sets) I.begin();
    const a = o.instanceMatrix.array, c = it.col.array, at = it.atl.array, av = ctx.D.avg, T = (ctx.D.looks ||= av ? cellLooks(av) : null), NC = T ? T.length / 5 : 0;
    for (let i = 1; i < n; i++) {
      const cell = at[i * 4], q = cell * 5, jit = 0.86 + 0.24 * (at[i * 4 + 1] / 255); /* (a chunk's own shade: destruction.js's random atl.y) */
      const wall = [0, 1, 2].map((j) => (T && cell < NC ? T[q + j] : 0.75) * c[i * 3 + j] / 255 * jit);
      const mix = (w) => [0, 1, 2].map((j) => wall[j] + (GLASS[j] * jit - wall[j]) * w);
      const ww = T && cell < NC ? T[q + 3] : 0, w4 = T && cell < NC ? T[q + 4] : 0;
      if (w4 < 0.25) { const k = mix(ww); Iw.add(a, i * 16, k[0], k[1], k[2]); continue; }
      const kw = mix(ww), kg = mix(w4); Ib.add(a, i * 16, kw[0], kw[1], kw[2]); Ig.add(a, i * 16, kg[0], kg[1], kg[2]);
    }
    it.mv = mv; it.cv = cv;
  }
  let bytes = 0;
  it.sets.forEach((I, k) => { if (v) bytes += I.send(dirty); const show = v && I.n > 0; if (show !== it.sent[k]) { ctx.gfx.visibility([I.d], show); it.sent[k] = show; } });
  return bytes;
}

// a pool's InstancedMesh as an instanced inst_std_low drawable. look: 'bld' (the pool's per-instance colour bytes,
// destruction.js P.col), 'inst' (three's instanceColor: the shards), null (white: the scorch marks' map)
function poolItem(ctx, o, look, blend = false) {
  const g = o.geometry, A = g.attributes;
  const geo = { attributes: { position: A.position, normal: A.normal || A.position, uv: A.uv }, index: g.index }; /* (not the pool's instanced atl / color: they are per instance) */
  const L = stdLayout(geo), ix = indexOf(geo);
  const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) });
  const mi = ctx.instance(blend ? ctx.M.blend : ctx.M.std), m = look === 'bld' ? ROCK : o.material;
  stdParams(ctx.kit, mi, m, ctx.white, { instColor: !!look, vertexColors: false });
  const I = new Inst(ctx, mesh, mi, { ...(blend ? { order: ORDER.transparent, blendOrder: 2 } : {}), r: 8, tris: ix.length / 3 });
  I.begin(); I.add(o.instanceMatrix.array, 0); I.send(); /* (the pool's parked instance, far below and tiny: the set exists from the start) */
  return { o, I, m, look, col: look === 'bld' ? A.color : null, atl: look === 'bld' ? A.atl : null, mv: -1, cv: -1, sent: true };
}
function poolUpdate(ctx, it, on) {
  const o = it.o, I = it.I, n = o.count, v = on && shown(o) && (o.layers.mask & 1) !== 0 && n > 1;
  const mv = o.instanceMatrix.version, cv = it.col ? it.col.version : (o.instanceColor?.version ?? 0);
  const dirty = v && (mv !== it.mv || cv !== it.cv);
  if (dirty) {
    I.begin(); const a = o.instanceMatrix.array;
    if (it.look === 'bld') { /* (the chunk's facade cell's average colour (buildings.js cellAverages: row 0 the wall's, linear, darkened by the window band's window share) x its colour bytes, as three reads them) */
      const c = it.col.array, at = it.atl.array, av = ctx.D.avg, NC = av ? av.length / 12 : 0;
      for (let i = 1; i < n; i++) { const cell = at[i * 4], w = av && cell < NC ? (av[(2 * NC + cell) * 4 + 3] >> 4) / 15 : 0, k = (j) => (av && cell < NC ? (av[cell * 4 + j] / 255) * (1 - 0.6 * w) : 0.75); /* (the wall's colour, darkened by the cell's window share in its window band (alpha's high nibble): Classic draws a chunk's window texels as dark glass) */
        I.add(a, i * 16, k(0) * c[i * 3] / 255, k(1) * c[i * 3 + 1] / 255, k(2) * c[i * 3 + 2] / 255); } }
    else if (it.look === 'inst') { const c = o.instanceColor.array; for (let i = 1; i < n; i++) I.add(a, i * 16, c[i * 3], c[i * 3 + 1], c[i * 3 + 2]); }
    else for (let i = 1; i < n; i++) I.add(a, i * 16);
    it.mv = mv; it.cv = cv;
  }
  let bytes = 0;
  if (v) bytes = I.send(dirty);
  const show = v && I.n > 0;
  if (show !== it.sent) { ctx.gfx.visibility([I.d], show); it.sent = show; }
  return bytes;
}

// the burnt cavities (destruction.js cavities: a BackSide sphere per hole, clipped to its building's box): cavity_low,
// one instanced drawable, records of 5 texels (the matrix's rows, the box: obA, obB), sent when destruction.js wrote them
const CAV_T = 5;
function cavItem(ctx, R) {
  const o = R.m, g = o.geometry, A = g.attributes, ix = indexOf(g), n = A.position.count;
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g),
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }],
    buffers: [Float32Array.from(A.position.array), Float32Array.from(A.normal.array)] });
  const mi = ctx.instance(ctx.M.cav), c = o.material.color;
  ctx.gfx.setParam(mi, 'diffuse', 'float4', [c.r, c.g, c.b, 1]);
  const d = ctx.drawable({ mesh, mi, culling: false });
  const ins = ctx.instances({ drawable: d, mi, capacity: R.n, texels: CAV_T, count: 1, sampler: 'inst' });
  const rec = new Float32Array(R.n * CAV_T * 4);
  ctx.gfx.instanceData(ins, 0, 1, CAV_T, rec); /* (the parked record: zero, a sphere of no size) */
  return { R, o, d, mi, ins, rec, ver: '', count: 1, sent: true };
}
function cavUpdate(ctx, it, on) {
  const o = it.o, R = it.R, n = o.count, v = on && shown(o) && (o.layers.mask & 1) !== 0 && n > 1;
  const ver = o.instanceMatrix.version + ',' + R.A.version + ',' + R.B.version; let bytes = 0;
  if (v && ver !== it.ver) {
    const a = o.instanceMatrix.array, A = R.A.array, B = R.B.array, r = it.rec;
    for (let i = 0; i < n; i++) { const q = i * CAV_T * 4, m = i * 16;
      r[q] = a[m]; r[q + 1] = a[m + 4]; r[q + 2] = a[m + 8]; r[q + 3] = a[m + 12]; r[q + 4] = a[m + 1]; r[q + 5] = a[m + 5]; r[q + 6] = a[m + 9]; r[q + 7] = a[m + 13];
      r[q + 8] = a[m + 2]; r[q + 9] = a[m + 6]; r[q + 10] = a[m + 10]; r[q + 11] = a[m + 14];
      for (let k = 0; k < 4; k++) { r[q + 12 + k] = A[i * 4 + k]; r[q + 16 + k] = B[i * 4 + k]; } }
    ctx.gfx.instanceData(it.ins, 0, n, CAV_T, r); bytes = n * CAV_T * 16; it.ver = ver;
    if (n !== it.count) { ctx.gfx.instanceCount(it.ins, n); it.count = n; }
  }
  const show = v;
  if (show !== it.sent) { ctx.gfx.visibility([it.d], show); it.sent = show; }
  return bytes;
}

// the toppling top (destruction.js topple: a Mesh of the town building material over its own boxes), drawn as the
// airport's buildings are (building_low_ddn), posed by its matrixWorld
function proxyItem(ctx, P) {
  const mat = P.mesh.material; if (!mat?._A) return null;
  const I = (ctx.D.bldI ||= bldInstance(ctx, mat, ctx.M.bld)), r = bldMesh(ctx, P.mesh.geometry);
  P.mesh.updateMatrixWorld();
  return { P, mesh: r.mesh, d: ctx.drawable({ mesh: r.mesh, mi: I.mi, transform: P.mesh.matrixWorld.elements }), m: new Float32Array(16).fill(NaN) };
}

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, X = W?.destruct; if (!X?.chunks) throw new Error('no destruction');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    const [std, blend, bld, cav] = await Promise.all(['inst_std_low', 'inst_std_low_blend', 'building_low_ddn', 'cavity_low'].map((n) => ctx.material(n)));
    ctx.M = { std, blend, bld, cav };
    ctx.D = { X, chunks: chunkItem(ctx, X.chunks.mesh), items: [poolItem(ctx, X.mounds.mesh, 'bld'), poolItem(ctx, X.shards.mesh, 'inst'), poolItem(ctx, X.scorch.m, null, true)],
      cav: cavItem(ctx, X.cav), avg: X.bmat?._A?.avg?.image?.data || null, proxies: new Map(), frames: 0, ms: 0, bytes: 0, bldI: null };
  },
  update(ctx) {
    const D = ctx.D, X = D.X, g = ctx.gfx, t0 = performance.now(), on = ctx.on && shown(X.group);
    D.bytes += chunkUpdate(ctx, D.chunks, on);
    for (const it of D.items) D.bytes += poolUpdate(ctx, it, on);
    D.bytes += cavUpdate(ctx, D.cav, on);
    if (X.proxies.length || D.proxies.size) { /* (a falling top: made when it appears, gone when it shatters) */
      for (const P of X.proxies) if (!D.proxies.has(P)) { const it = proxyItem(ctx, P); if (it) D.proxies.set(P, it); }
      const xs = [], M = [];
      for (const [P, it] of D.proxies) {
        if (!X.proxies.includes(P)) { g.destroyDrawable(it.d); g.destroyMesh(it.mesh); const o = ctx.own, rm = (l, id) => { const k = l.indexOf(id); if (k >= 0) l.splice(k, 1); }; rm(o.drawable, it.d); rm(o.mesh, it.mesh); D.proxies.delete(P); continue; }
        const e = P.mesh.matrixWorld.elements; if (e.some((x, k) => x !== it.m[k])) { it.m.set(e); xs.push(it.d); M.push(...e); }
      }
      if (xs.length) g.xformList(xs, new Float32Array(M));
      if (D.bldI) { bldParams(ctx, D.bldI); bldFrame(ctx); }
    }
    D.frames++; D.ms += performance.now() - t0;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

export function destructStats(layers) {
  const D = layers?.live?.get(ID)?.ctx.D; if (!D) return null;
  return { chunks: D.chunks.sets.map((I, k) => ({ n: I.n, cap: I.cap, shown: !!D.chunks.sent[k] })), pools: D.items.map((it) => ({ n: it.I.n, cap: it.I.cap, shown: !!it.sent })), proxies: D.proxies.size, bytes: D.bytes, frames: D.frames, msPerFrame: D.frames ? D.ms / D.frames : 0 };
}
