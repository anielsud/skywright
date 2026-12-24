// (tools/test/structk.js: the layer as it was in JavaScript: src/gfx/layers/landmarkBridges.js of 8112df832)
// New York's landmark bridges (#642 P3, road structures) and the Statue of Liberty's pedestal, beside the road network's decks and
// piers (roadStructures.js): models (src/bridges.js), each array sent as it lies in the file. Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.towns.bridges  a mesh a bridge, in the city's vertex layout but for finer normals -> building_low_ddn (one material
//                        instance, the atlas through the flight's kit); Medium up its detail levels by distance as draw ranges
//                        (Bridges.update). Low: every bridge's suspenders, 1-px lines -> struct_low_line. Medium up: the main cables,
//                        suspenders and stays, rods with a colour and a radius per vertex -> struct_low_cable: each widened in the
//                        vertex stage to at least 0.7 px from its axis, blended with the alpha of what it really covers, front
//                        faces only, no depth write
//   world.towns.bridgeLights  Ultra's necklace, lamp and tower lights, points with the runway lights' material, made once the
//                        World has it -> lamp_pts_low, as the airfield's (airport.js pointsItem), shown while the material is lit
// Built once at the flight's start. Per frame, compares only: the building material's numbers (night, the atlas: bldParams)
// against those last sent, whether they show (shown.js), and each bridge's level. The core culls each by its box (DRAW_BOX).
import * as THREE from 'three';
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { def } from './defs.js';
import { kitFor } from '../../../../src/gfx/layers/groundKit.js';
import { bldInstance, bldParams, bldFrame, pointsItem, pointsSync } from './threeKit.js';
import { Shown } from '../../../../src/gfx/layers/shown.js';

export const ID = 'world.towns.bridges', LIGHTS_ID = 'world.towns.bridgeLights';
const HANGER = new THREE.Color(0x3a3c40).toArray(); // the suspenders' colour
const IDENT = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
const VERTEX = [['position', 'i16x4', 8], ['tangents', 'i16x4', 8, true], ['uv0', 'f16x2', 4], ['custom0', 'u8x4', 4, true], ['custom1', 'u8x4', 4], ['custom2', 'u8x4', 4]].map(([slot, type, stride, normalized], buffer) => ({ slot, type, buffer, offset: 0, stride, ...(normalized ? { normalized } : {}) })); // (custom2: the city's damage, none here)
const wide = (b, by) => b.map((v, i) => v + (i < 3 ? -by : by)), aabb = (b) => ({ center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] });
const indexed = (ix) => ({ indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix });

def({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const T = ctx.flight?.world?.towns, LM = T?.landmarks; if (!LM || !T.group) throw new Error('no landmarks');
    ctx.kit = kitFor(ctx).acquire(); const B = ctx.B = { T, items: [], vis: new Shown(), tris: 0, lines: 0 }, F = (B.F = LM.bridges); if (!F) return;
    const g = ctx.gfx, lines = F.lines(), cables = F.cables();
    const [mB, mL, mC] = await Promise.all([ctx.material('building_low_ddn'), lines ? ctx.material('struct_low_line') : null, cables.length ? ctx.material('struct_low_cable') : null]);
    B.bld = bldInstance(ctx, LM.mat, mB);
    for (const it of F.items) {
      const M = F.mesh(it), mesh = ctx.mesh({ vertexCount: M.vertices, ...indexed((M.indices = quads(M.vertices / 4, M.vertices > 65535 ? Uint32Array : Uint16Array))), attributes: VERTEX, buffers: [...M.buffers, new Uint8Array(M.vertices * 4)], aabb: aabb(M.local) }), d = ctx.drawable({ mesh, mi: B.bld.mi, transform: M.transform });
      g.drawBox(d, wide(M.box, 1), { cull: true }); B.items.push({ d, sent: null, b: { m: it.m, levels: it.levels, k: -1, count: it.m.n[0] * 6 }, count: -1 }); B.tris += M.indices.length / 3;
    }
    /* what is seen through: its own instance, in the World's own frame */
    const thin = (m, mesh, box, albedo, emis) => {
      const mi = ctx.instance(m); ctx.kit.set(mi, [['albedo', albedo], ['emis', emis]]); const d = ctx.drawable({ mesh, mi, order: ORDER.transparent, transform: IDENT });
      g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); g.drawBox(d, box, { cull: true }); B.items.push({ d, sent: null, b: null }); return mi;
    };
    for (const c of cables) {
      const mesh = ctx.mesh({ vertexCount: c.vertices, ...indexed(c.indices), buffers: [c.pos, c.nor, c.col], aabb: aabb(c.box),
        attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }, { slot: 'custom1', type: 'f32x4', buffer: 2, offset: 0, stride: 16 }] });
      const mi = thin(mC, mesh, wide(c.box, 9), [1, 1, 1, 0], [0, 0, 0, 1]); /* (the box with room for the widening far off) */
      g.setState(mi, { cull: 'back', doubleSided: false, depthWrite: false, depthTest: true, polygonOffset: [0, 0] }); B.tris += c.indices.length / 3;
    }
    if (lines) {
      const n = lines.pos.length / 3, ix = (n > 65535 ? Uint32Array : Uint16Array).from({ length: n }, (_, i) => i);
      const mesh = ctx.mesh({ vertexCount: n, ...indexed(ix), primitive: 'lines', buffers: [lines.pos, new Float32Array(n * 3)], aabb: aabb(lines.box),
        attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }] });
      thin(mL, mesh, wide(lines.box, 1), [1, 1, 1, 0.7], [...HANGER, 1]); B.lines = n / 2;
    }
  },
  update(ctx, { camera }) {
    const B = ctx.B, g = ctx.gfx; if (!B.bld) return; if (camera) levels(B, camera.position);
    bldParams(ctx, B.bld); bldFrame(ctx);
    const on = B.T.group.visible !== false, V = B.vis.begin(ctx); for (const it of B.items) V.is(it, on); V.end(g);
    for (const it of B.items) if (it.b && it.count !== it.b.count) g.drawRange(it.d, 0, (it.count = it.b.count));
  },
  dispose(ctx) { ctx.kit?.release(); },
});

def({
  id: LIGHTS_ID, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const T = ctx.flight?.world?.towns, at = T?.landmarks?.bridges?.lights(); if (!at) return; /* (below Ultra, a map with no traced bridge: nothing) */
    ctx.kit = kitFor(ctx).acquire(); ctx.at = at; ctx.group = T.group; ctx.mat = await ctx.material('lamp_pts_low'); ctx.it = null; ctx.vis = new Shown();
  },
  update(ctx) {
    if (!ctx.mat) return;
    if (!ctx.it) { const material = ctx.flight.world.rwyLightsMat; if (!material) return; ctx.it = pointsItem(ctx, ctx.mat, { material, visible: true, matrixWorld: { elements: IDENT } }, true, ctx.at); }
    ctx.vis.begin(ctx).is(ctx.it, pointsSync(ctx, ctx.it) && ctx.group.visible !== false); ctx.vis.end(ctx.gfx);
  },
  dispose(ctx) { ctx.kit?.release(); },
});

export function landmarkStats(layers) { const B = layers?.live?.get(ID)?.ctx.B; return B ? { drawables: B.items.length, tris: B.tris, lines: B.lines } : null; }

let QUADS = null; // (0 1 2 0 2 3 and so on: every mesh's corners in the one order)
const quads = (n, T) => { const k = T === Uint32Array ? 1 : 0; QUADS ||= [null, null]; if (!QUADS[k] || QUADS[k].length < n * 6) { const I = new T(n * 6); for (let q = 0, i = 0, v = 0; q < n; q++, v += 4) { I[i++] = v; I[i++] = v + 1; I[i++] = v + 2; I[i++] = v; I[i++] = v + 2; I[i++] = v + 3; } QUADS[k] = I; } return QUADS[k].subarray(0, n * 6); };

// each bridge's level by its distance (bridges.js Bridges.update, as it was)
function levels(B, cam) {
  const { reach } = B.F.tier; if (!reach.length) return;
  for (const { b: it } of B.items) {
    if (!it || it.levels < 2) continue; const { p0: a, p1: b, halfW, n } = it.m, dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((cam.x - a[0]) * dx + (cam.z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(a[0] + dx * t - cam.x, a[1] + (b[1] - a[1]) * t - cam.y, a[2] + dz * t - cam.z) - halfW; let k = 0; for (const [far, l] of reach) if (d < far) k = l;
    if (k !== it.k) { it.k = k; it.count = n[k] * 6; }
  }
}
