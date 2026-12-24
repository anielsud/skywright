// A building's destruction in New mode (#642 P9): the debris chunks, glass shards, rubble mounds and scorch marks of
// src/destruction.js (World.destruct), the burnt hollows and the toppling top section of a tall tower, drawn by C++ (kern/things.h, src/thingsK.js) out of what
// kern/wreck.h has fall, tumble and lie there. The damaged wall itself is the
// buildings layer's (its damage program, building_low_dd); the dust, smoke and fires are effects.js's (layers/fx.js).
// Notes: src/gfx/layers/notes/effects.md.
//
// Per kind ONE instanced drawable of inst_std_low (_blend for the scorch marks), its records sent only in a frame in which something moved; the hollows, cavity_low;
// a toppling top, its own boxes as one mesh, building_low_ddn. Here: the shapes and their materials, handed over once.
// Lean by choice (notes/effects.md): no facade texture on a chunk or a mound. A chunk's faces take the colours of bits of its facade
// cell (chunkGeo: the bay's corners on five faces, a bit of window on the sixth): the cell's wall colour (buildings.js cellAverages) times
// the building's, mixed with the glass by how much of that bit is window (WINDOW_RECTS), a shade per face (vertex colours), and the window
// face glossy (its own material instance: the sky's glint); a mound is the wall colour, darkened by its windows. Every program is in
// OUTPUTS: warm-drawn at the loading screen (src/gfx/LAYERS.md), so a crash links nothing.
// Name: world.destruct.group.
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { WINDOW_RECTS } from '../../buildings.js';
import { WorldK } from '../../worldK.js';
import { ThingsK, matsOf, inFlight, STD, BLEND, BLD, DEBRIS } from '../../thingsK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.destruct.group': ['inst_std_low', 'inst_std_low_blend', 'building_low_ddn', 'cavity_low'],
};
export const ID = 'world.destruct.group';
const mat = (o) => new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, ...o });
const ROCK = mat({ roughness: 1 }); // (a mound's surface: the building's colour, matte)
const SLAB = mat({ roughness: 0.6, vertexColors: true }); // (a chunk's wall faces: some of the sky's light on their shaded sides)
const PANE = mat({ roughness: 0.18, vertexColors: true }); // (a chunk's window face: glossy)
const GLINT = mat({ metalness: 0.4, roughness: 0.06, side: THREE.DoubleSide }); // (glass shards: bright, tumbling)
const BURNT = new THREE.MeshBasicMaterial({ color: 0x2a221c }); // (a hollow's inside)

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
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}
/* per cell, 8 numbers (kern/wreck.h draw): its wall's colour (linear), the window share of the wall faces' bits and of the window face's,
   its colour from afar (a mound's: the wall's, darkened by the cell's window share in its window band, alpha's high nibble) */
function cellLooks(av) {
  const NC = av.length / 12, out = new Float32Array(NC * 8);
  const over = (a, r) => (r ? Math.max(0, Math.min(a[2], r[2]) - Math.max(a[0], r[0])) * Math.max(0, Math.min(a[3], r[3]) - Math.max(a[1], r[1])) / ((a[2] - a[0]) * (a[3] - a[1])) : 0);
  for (let c = 0; c < NC; c++) {
    const r = WINDOW_RECTS[c]?.r, o = c * 8, w = (av[(2 * NC + c) * 4 + 3] >> 4) / 15; let ww = 0; for (const f of [0, 1, 2, 3, 5]) ww += over(FACE_UV[f], r) / 5;
    for (let k = 0; k < 3; k++) { out[o + k] = av[c * 4 + k] / 255; out[o + 5 + k] = out[o + k] * (1 - 0.6 * w); } out[o + 3] = ww; out[o + 4] = over(FACE_UV[4], r);
  }
  return out;
}
// a chunk: a box with its corners knocked about; each face shows part of one facade bay
function chunkGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position, uv = g.attributes.uv;
  const off = {}; const r = () => (Math.random() - 0.5) * 0.36;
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
function sootTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * 6.28, d = Math.random() * 38, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 14 + Math.random() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(14,11,8,0.7)'); gr.addColorStop(1, 'rgba(20,16,12,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}
// what each kind of record (kern/wreck.h R_*) is drawn as, in its order: the chunks three over one mesh (a chunk of a cell without a window
// whole and matt; one with, its wall faces matt and its window face glossy), mounds, glass, scorch marks (white: their map); then the hollows
function made(ctx, K) {
  const T = new ThingsK(ctx, K.E, DEBRIS, ctx.M, { world: K }), col = { instColor: true }, G = (ctx.shapes ||= { chunk: chunkMeshGeo(chunkGeo()), mound: moundGeo(), shard: shardGeo(), mark: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ball: new THREE.SphereGeometry(1, 18, 12),
    soot: new THREE.MeshBasicMaterial({ map: sootTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }) });
  T.make(() => { T.runs(G.chunk, [[SLAB, 0, 36], [SLAB, 0, WALLS], [PANE, WALLS, 6]], col); T.many(G.mound, STD, ROCK, 0, col); T.many(G.shard, STD, GLINT, 0, col); T.rank(T.many(G.mark, BLEND, G.soot, 0), 2); T.hollows(G.ball, BURNT); }); return T;
}
registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, X = W?.destruct; if (!X) throw new Error('no destruction'); ctx.kit = kitFor(ctx).acquire(); ctx.M = await matsOf(ctx, OUTPUTS[ID]); ctx.X = X; const K = WorldK.of(W); inFlight(ctx, W, K, 1, () => made(ctx, K));
  },
  update(ctx, { camera }) {
    const X = ctx.X, W = X.w, K = WorldK.of(W), T = inFlight(ctx, W, K, 1, () => made(ctx, K)); if (!T) return; const on = ctx.on && !!X.p && shown(X.group); /* (nothing hit yet: nothing there) */
    const av = ctx.looks ? null : X.bmat._A?.avg?.image?.data; if (av) ctx.looks = cellLooks(av); if (on) X.looks(ctx.looks);
    if (X.tops && !T.walls) { const m = [W.towns.mat, W.towns.city?.mat, X.bmat].find((m) => m?._A); if (m) { T.skin(BLD, m); T.walls = true; } } /* (a falling top's: the last skin) */
    T.frame(on && X.K === K, camera, { of: X.p });
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

// how many are drawn: the chunks' three kinds of record; mounds, shards, marks (tools)
export function destructStats(layers) { const T = layers?.live?.get(ID)?.ctx.T; if (!T) return null; const n = [0, 1, 2, 3, 4, 5].map((k) => ({ n: T.count(k) })); return { chunks: n.slice(0, 3), pools: n.slice(3) }; }
