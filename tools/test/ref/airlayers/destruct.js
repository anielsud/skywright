// (tools/test/structk.js: the layer as it was in JavaScript: src/gfx/layers/destruct.js of 8112df832)
// A building's destruction in New mode (#642 P9): the debris chunks, glass shards, rubble mounds and scorch marks of
// src/destruction.js (World.destruct), and the toppling top section of a tall tower. The damaged wall itself is the
// buildings layer's (its damage program, building_low_dd); the dust, smoke and fires are effects.js's (layers/fx.js).
// Notes: src/gfx/layers/notes/effects.md.
//
// What falls, tumbles and lies there is compiled code (kern/wreck.h), which writes this layer's records whole, and only in a frame in
// which something moved: per kind ONE instanced drawable of inst_std_low (_blend for the scorch marks); the burnt hollows, cavity_low;
// a toppling top, its own boxes as one mesh, building_low_ddn (airportArea.js's building drawable), its transform a frame.
// Lean by choice (notes/effects.md): no facade texture on a chunk or a mound. A chunk's faces take the colours of bits of its facade
// cell (chunkGeo: the bay's corners on five faces, a bit of window on the sixth): the cell's wall colour (buildings.js cellAverages) times
// the building's, mixed with the glass by how much of that bit is window (WINDOW_RECTS), a shade per face (vertex colours), and the window
// face glossy (its own material instance: the sky's glint); a mound is the wall colour, darkened by its windows. Every program is in
// OUTPUTS: warm-drawn at the loading screen (src/gfx/LAYERS.md), so a crash links nothing.
// Name: world.destruct.group.
import * as THREE from 'three';
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { def } from './defs.js';
import { kitFor } from '../../../../src/gfx/layers/groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Held, bldInstance, bldMesh, bldParams, bldFrame } from './threeKit.js';
import { WINDOW_RECTS, C, buildingMaterial, wallPx } from '../../../../src/buildings.js';
import { debrisDrawn, hollowsDrawn } from './drawn.js';
import { shown } from '../../../../src/place.js';
import { mulberry32 } from '../../../../src/noise.js';

export const ID = 'world.destruct.group';
const ROCK = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); // (a chunk's or a mound's surface: the building's colour, matte)
const SLAB = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 }); // (a chunk's wall faces: some of the sky's light on their shaded sides, as Classic's facade program gives them)
const GLINT = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.4, roughness: 0.06, side: THREE.DoubleSide, envMapIntensity: 1.6 }); // (glass shards: bright, tumbling)
const PANE = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0 }); // (a chunk's window face: glossy)

/* a chunk (destruction.js chunkGeo, a box): the uv rect each face shows of its cell (faces 0-3, 5: a corner of the bay; 4: a
   bit of window), a shade per face, the glass's colour (kern/wreck.h GLASS)
   (buildings.js C.GLASS's pane gradient, linear, untinted as Classic's glass is, a little of the sky it shows by day) */
const FACE_UV = [0, 1, 2, 3, 4, 5].map((f) => (f === 4 ? [0.3, 0.35, 0.7, 0.75] : [0.01 + (f % 2) * 0.75, 0.02 + (f % 3 === 1 ? 0.78 : 0), 0.23 + (f % 2) * 0.75, 0.22 + (f % 3 === 1 ? 0.78 : 0)]));
const FACE_K = [1.0, 0.84, 1.1, 0.92, 1.0, 0.88];
const WALLS = 30; /* (indices: the five wall faces first, then the window face's 6) */
function chunkMeshGeo(g) {
  const A = g.attributes, n = A.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.fill(FACE_K[Math.min(5, (i / 4) | 0)], i * 3, i * 3 + 3);
  const I = g.index.array, ix = new Uint16Array(36); let k = 0;
  for (const f of [0, 1, 2, 3, 5, 4]) for (let j = 0; j < 6; j++) ix[k++] = I[f * 6 + j];
  return { geo: { attributes: { position: A.position, normal: A.normal, uv: A.uv, color: { array: col, itemSize: 3 } } }, ix };
}
/* per cell, 8 numbers (kern/wreck.h draw): its wall's colour (linear), the window share of the wall faces' bits and of the window face's,
   its colour from afar (a mound's: the wall's, darkened by the cell's window share in its window band, alpha's high nibble) */
export function cellLooks(av) {
  const NC = av.length / 12, out = new Float32Array(NC * 8);
  const over = (a, r) => (r ? Math.max(0, Math.min(a[2], r[2]) - Math.max(a[0], r[0])) * Math.max(0, Math.min(a[3], r[3]) - Math.max(a[1], r[1])) / ((a[2] - a[0]) * (a[3] - a[1])) : 0);
  for (let c = 0; c < NC; c++) {
    const r = WINDOW_RECTS[c]?.r, o = c * 8, w = (av[(2 * NC + c) * 4 + 3] >> 4) / 15; let ww = 0; for (const f of [0, 1, 2, 3, 5]) ww += over(FACE_UV[f], r) / 5;
    for (let k = 0; k < 3; k++) { out[o + k] = av[c * 4 + k] / 255; out[o + 5 + k] = out[o + k] * (1 - 0.6 * w); } out[o + 3] = ww; out[o + 4] = over(FACE_UV[4], r);
  }
  return out;
}
// each kind of record (kern/wreck.h R_*) as an instanced drawable of a mesh: the chunks three over one mesh (a chunk of a cell without a window
// whole and matt; one with, its wall faces matt and its window face glossy), mounds, glass, scorch marks (white: their map)
function sets(ctx) {
  const std = (m, blend, opt) => { const mi = ctx.instance(blend ? ctx.M.blend : ctx.M.std); stdParams(ctx.kit, mi, m, ctx.white, opt); return mi; }, col = { instColor: true, vertexColors: true }, one = { instColor: true, vertexColors: false }; /* (one each: an instance set's table is its material instance's) */
  const cg = chunkGeo(), { geo, ix } = chunkMeshGeo(cg), chunk = ctx.mesh({ ...stdLayout(geo), indexCount: 36, indexType: 'u16', indices: ix, aabb: boxOf(cg) });
  const pool = (g, mi, opt) => { const A = g.attributes, q = { attributes: { position: A.position, normal: A.normal, uv: A.uv }, index: g.index }, ix = indexOf(q); return new Held(ctx, ctx.mesh({ ...stdLayout(q), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) }), mi, { ...opt, tris: ix.length / 3 }); };
  const soot = new THREE.MeshBasicMaterial({ map: sootTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  return [new Held(ctx, chunk, std(SLAB, false, col), { r: 8, tris: 12 }), new Held(ctx, chunk, std(SLAB, false, col), { count: WALLS, r: 8, tris: 10 }), new Held(ctx, chunk, std(PANE, false, col), { offset: WALLS, count: 6, r: 8, tris: 2 }),
    pool(moundGeo(), std(ROCK, false, one), { r: 90 }), pool(shardGeo(), std(GLINT, false, one), { r: 8 }), pool(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), std(soot, true, { instColor: false, vertexColors: false }), { r: 90, order: ORDER.transparent, blendOrder: 2 })];
}

// the burnt hollows (a BackSide sphere per hole, clipped to its building's box): cavity_low, one instanced drawable, records of
// 5 texels (the matrix's rows, the box: x, z, ux, uz; hl, hw, y0, y1)
const CAV_T = 5, CAVS = 48;
function cavItem(ctx) {
  const g = new THREE.SphereGeometry(1, 18, 12), A = g.attributes, ix = indexOf(g), n = A.position.count, c = new THREE.Color(0x2a221c);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g),
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }],
    buffers: [Float32Array.from(A.position.array), Float32Array.from(A.normal.array)] });
  const mi = ctx.instance(ctx.M.cav); ctx.gfx.setParam(mi, 'diffuse', 'float4', [c.r, c.g, c.b, 1]);
  const d = ctx.drawable({ mesh, mi, culling: false }), ins = ctx.instances({ drawable: d, mi, capacity: CAVS, texels: CAV_T, count: 1, sampler: 'inst' });
  ctx.gfx.instanceData(ins, 0, 1, CAV_T, new Float32Array(CAV_T * 4)); /* (a blank record: a sphere of no size) */
  return { d, mi, ins, n: 0, count: 1, sent: true };
}
function cavUpdate(ctx, it, X, on) {
  let bytes = 0; if (on) { const h = hollowsDrawn(X, it); if (h.changed) { it.n = h.n; if (h.n) { ctx.gfx.instanceData(it.ins, 0, h.n, CAV_T, h.R); bytes = h.n * CAV_T * 16; if (h.n !== it.count) { ctx.gfx.instanceCount(it.ins, h.n); it.count = h.n; } } } }
  const show = on && it.n > 0; if (show !== it.sent) { ctx.gfx.visibility([it.d], show); it.sent = show; } return bytes;
}

// a toppling top (kern/wreck.h Top): its own boxes as one mesh, drawn as the airport's buildings are (building_low_ddn)
function topItem(ctx, X, P) {
  const q = ctx.flight.world.qName, mat = (ctx.D.walls ||= buildingMaterial({ cellPx: wallPx(q), interiors: false, lean: q === 'low' })); /* (the World's own as it would be at this quality) */
  const I = (ctx.D.bldI ||= bldInstance(ctx, mat, ctx.M.bld)), g = pieceGeo(P.boxes, P.B.look), mesh = bldMesh(ctx, g).mesh; g.dispose();
  return { mesh, d: ctx.drawable({ mesh, mi: I.mi, transform: P.m }), m: P.m };
}

// a chunk: a box with its corners knocked about; each face shows part of one facade bay
function chunkGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position, uv = g.attributes.uv;
  const off = {}, R = mulberry32(8), r = () => (R() - 0.5) * 0.36; /* (its chance: kern/debris.h's) */
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.sign(p.getX(i))}${Math.sign(p.getY(i))}${Math.sign(p.getZ(i))}`; off[k] ??= [r(), r(), r()];
    p.setXYZ(i, p.getX(i) + off[k][0], p.getY(i) + off[k][1], p.getZ(i) + off[k][2]);
    // most faces: the plain wall at the edge of a facade bay (beside and below the window); one face: a bit of window
    const f = Math.floor(i / 4), win = f === 4;
    uv.setXY(i, win ? 0.3 + uv.getX(i) * 0.4 : 0.01 + uv.getX(i) * 0.22 + (f % 2) * 0.75, win ? 0.35 + uv.getY(i) * 0.4 : 0.02 + uv.getY(i) * 0.2 + (f % 3 === 1 ? 0.78 : 0));
  }
  g.computeVertexNormals();
  return g;
}
function shardGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.4, 0, 0.5, -0.5, 0, 0.1, 0.6, 0, 0.5, -0.5, 0, 0.45, 0.3, 0, 0.1, 0.6, 0], 3));
  g.computeVertexNormals();
  return g;
}
// a lumpy low dome (unit radius, unit height), uv tiled so the gravel photo reads as rubble at any size
function moundGeo() {
  const g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv;
  const h = (x, z) => Math.sin(x * 7.3 + z * 3.1) * 0.5 + Math.sin(x * 2.7 - z * 8.9) * 0.5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.18 * h(x, z) * Math.sin(y * Math.PI);
    p.setXYZ(i, x * k, Math.max(0, y * (0.9 + 0.25 * h(z, x))), z * k);
    uv.setXY(i, (x + 1) * 3, (z + 1) * 3);
  }
  g.computeVertexNormals();
  return g;
}
/* blotchy soot, darkest in the middle */
// (its canvas's texels, as numbers: Node draws nothing; the chance as kern/skypics.h has it now)
function sootTexture() {
  const S = 128, R = mulberry32(40), B = Array.from({ length: 40 }, () => { const a = R() * 6.28, d = R() * 38; return [64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 14 + R() * 26]; }), out = new Uint8Array(S * S * 4), c0 = [14, 11, 8, 0.7], c1 = [20, 16, 12, 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let P = [0, 0, 0, 0]; for (const [bx, by, r] of B) { const t = Math.hypot(x + 0.5 - bx, y + 0.5 - by) / r; if (t >= 1) continue; const c = c0.map((v, k) => v + (c1[k] - v) * t); P = P.map((v, k) => (k < 3 ? c[k] * c[3] : c[3]) + v * (1 - c[3])); }
    out.set([...P.slice(0, 3).map((v) => (P[3] ? Math.round(v / P[3]) : 0)), Math.round(P[3] * 255)], (y * S + x) * 4);
  }
  const t = new THREE.DataTexture(out, S, S); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
def({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, X = W?.destruct; if (!X) throw new Error('no destruction');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    const [std, blend, bld, cav] = await Promise.all(['inst_std_low', 'inst_std_low_blend', 'building_low_ddn', 'cavity_low'].map((n) => ctx.material(n)));
    ctx.M = { std, blend, bld, cav };
    ctx.D = { X, sets: sets(ctx), cav: cavItem(ctx), looks: null, tops: new Map(), frames: 0, ms: 0, bytes: 0, bldI: null };
  },
  update(ctx) {
    const D = ctx.D, X = D.X, g = ctx.gfx, t0 = performance.now(), on = ctx.on && !!X.p && shown(X.group); /* (nothing hit yet: nothing there) */
    const av = D.looks ? null : X.bmat._A?.avg?.image?.data; if (av) D.looks = cellLooks(av);
    if (on) { const I = debrisDrawn(X); D.sets.forEach((s, k) => { D.bytes += s.give(X.K.E, I, k * 9); }); } else for (const s of D.sets) if (s.n) s.none();
    D.bytes += cavUpdate(ctx, D.cav, X, on);
    if (X.tops || D.tops.size) { /* (made when it appears, gone when it shatters) */
      const L = X.tops ? X.falling() : [], here = new Set(), xs = [], M = [];
      for (const P of L) { here.add(P.id); let it = D.tops.get(P.id); if (!it) { it = topItem(ctx, X, P); if (it) D.tops.set(P.id, it); } else { xs.push(it.d); M.push(...P.m); } }
      for (const [k, it] of D.tops) if (!here.has(k)) { g.destroyDrawable(it.d); g.destroyMesh(it.mesh); const o = ctx.own, rm = (l, id) => { const q = l.indexOf(id); if (q >= 0) l.splice(q, 1); }; rm(o.drawable, it.d); rm(o.mesh, it.mesh); D.tops.delete(k); }
      if (xs.length) g.xformList(xs, new Float32Array(M));
      if (D.bldI) { bldParams(ctx, D.bldI); bldFrame(ctx); }
    }
    D.frames++; D.ms += performance.now() - t0;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// chunks: how many records of each of their three kinds; mounds, shards, marks
export function destructStats(layers) {
  const D = layers?.live?.get(ID)?.ctx.D; if (!D) return null; const of = (s) => ({ n: s.n, cap: s.cap });
  return { chunks: D.sets.slice(0, 3).map(of), pools: D.sets.slice(3).map(of), hollows: D.cav.n, tops: D.tops.size, bytes: D.bytes, frames: D.frames, msPerFrame: D.frames ? D.ms / D.frames : 0 };
}

// the toppling top: its boxes ({ x, y, z, cu, cv, hl, hh, hw }, kern/wreck.h Slab3), each with the building's facade on its sides,
// roof on top, a broken base
function pieceGeo(boxes, L) {
  const pos = [], nor = [], uv = [], col = [], atl = [], idx = [];
  for (const b of boxes) proxyBox(b, L, pos, nor, uv, col, atl, idx);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(col.map((x) => x | 0)), 3, true));
  g.setAttribute('atl', new THREE.BufferAttribute(new Uint8Array(atl), 4, false)); g.setAttribute('dmg', new THREE.BufferAttribute(new Uint8Array(pos.length / 3), 1));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
// one box W x H x D, turned (cu, cv) and placed (x, y, z) in the piece
function proxyBox(b, L, pos, nor, uv, col, atl, idx) {
  const Wd = 2 * b.hl, H = 2 * b.hh, D = 2 * b.hw, hw = b.hl, hh = b.hh, hd = b.hw, bay = L.glass ? 6 : 3, fl = L.glass ? 4 : 3;
  const at = (p) => [b.x + p[0] * b.cu - p[2] * b.cv, b.y + p[1], b.z + p[0] * b.cv + p[2] * b.cu], dn = (n) => [n[0] * b.cu - n[2] * b.cv, n[1], n[0] * b.cv + n[2] * b.cu];
  const wc = L.wall.map((x) => x * 255), rcc = L.roof.map((x) => x * 255);
  const face = (P, n, u1, v1, cell, cc) => {
    const o = pos.length / 3;
    const N = dn(n); for (let k = 0; k < 4; k++) { pos.push(...at(P[k])); nor.push(...N); col.push(...cc); atl.push(cell, 77, 200, 0); }
    uv.push(0, 0, u1, 0, u1, v1, 0, v1);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const nb = (L2) => Math.max(1, Math.round(L2 / bay)), v1 = H / fl;
  face([[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]], [0, 0, 1], nb(Wd), v1, L.cell, wc);
  face([[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]], [0, 0, -1], nb(Wd), v1, L.cell, wc);
  face([[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]], [1, 0, 0], nb(D), v1, L.cell, wc);
  face([[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]], [-1, 0, 0], nb(D), v1, L.cell, wc);
  face([[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]], [0, 1, 0], Wd / 3, D / 3, L.glass ? C.SEAM : C.ASPHALT, rcc);
  face([[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]], [0, -1, 0], Wd / 3, D / 3, C.CONCRETE, [70, 64, 58]);
}
