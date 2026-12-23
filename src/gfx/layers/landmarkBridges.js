// New York's landmark bridges at Low in New mode (#642 P3, road structures): src/realLandmarks.js Landmarks' Low bridges,
// children of world.towns.group (realBuildings.js), beside the road network's decks and piers (roadStructures.js).
// Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.towns.bridges  'bridgeLow:<name>' (8 in New York: the towers, the main cables as rods, the truss sides; one
//                        MeshW mesh each, int16 positions, the town building material, lean) -> building_low_ddn, as the
//                        airport's shell (airportArea.js bldMesh / bldInstance: one material instance, the atlas through
//                        the flight's kit); 'bridgeHangers' (every bridge's suspenders, one LineSegments, LineBasicMaterial
//                        0x3a3c40 at 0.7) -> struct_low_line, 1-px lines as three's
//   (#642 readiness) Medium up: 'bridge:<name>' (bridgeDetail.js: the four traced bridges, the same building material,
//                        their detail levels by distance as draw ranges BridgeDetail.update sets: followed each frame)
//                        -> building_low_ddn; 'bridgeCables' (their main cables, suspenders and stays: rods with vertex
//                        colours and a radius per vertex) -> struct_low_cable: each rod widened in the vertex stage
//                        to at least 0.7 px from its axis, blended with the alpha of what it really covers (as three's
//                        cableMaterial), front faces only, no depth write
//   world.towns.bridgeLights  'bridgeLights' (Ultra: bridgeDetail.js's necklace, lamp and tower lights, one THREE.Points
//                        with the runway lights' material, added once the World has it) -> lamp_pts_low, as the
//                        airfield's (airport.js pointsItem), shown while the material is lit
// Built once at the flight's start (Landmarks is made with the city). Per frame, compares only: the building material's
// numbers (night, the atlas: bldParams) against those last sent, whether they show (shown.js), and at most four bridges' detail
// levels; so this stays JavaScript: nothing here for the game's module to do. The core culls each by its box (DRAW_BOX).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { bldMesh, bldInstance, bldParams, bldFrame } from './airportArea.js';
import { pointsItem, pointsSync } from './airport.js';
import { Shown } from './shown.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.bridges': ['building_low_ddn', 'struct_low_line', { output: 'struct_low_cable', maps: ['nyc'], tiers: ['medium', 'high', 'ultra'] }],
  'world.towns.bridgeLights': [{ output: 'lamp_pts_low', maps: ['nyc'], tiers: ['ultra'] }],
};

export const ID = 'world.towns.bridges', LIGHTS_ID = 'world.towns.bridgeLights';
const isBridge = (o) => /^bridge(Low)?:/.test(o.name || '') && o.isMesh;
const isCable = (o) => o.name === 'bridgeCables' && o.isMesh && !!o.geometry?.attributes.color;
const boxW = (o) => { const g = o.geometry; g.boundingBox || g.computeBoundingBox(); const b = g.boundingBox.clone().applyMatrix4(o.matrixWorld); return [b.min.x - 1, b.min.y - 1, b.min.z - 1, b.max.x + 1, b.max.y + 1, b.max.z + 1]; };

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns, LM = T?.landmarks; if (!LM || !T.group) throw new Error('no landmarks');
    ctx.kit = kitFor(ctx).acquire();
    const g = ctx.gfx, objs = T.group.children.filter(isBridge), hang = T.group.children.find((o) => o.name === 'bridgeHangers' && o.isLineSegments);
    const cables = T.group.children.filter(isCable);
    const [mB, mL, mC] = await Promise.all([objs.length ? ctx.material('building_low_ddn') : null, hang ? ctx.material('struct_low_line') : null, cables.length ? ctx.material('struct_low_cable') : null]);
    const B = ctx.B = { T, items: [], vis: new Shown(), tris: 0, lines: 0 };
    T.group.updateMatrixWorld(true);
    if (objs.length) {
      /* (one material instance per three material: the landmarks' building material, and the variants the city gives some
         of its meshes (the Brooklyn and Queensboro bridges': the same atlas); the three material first, then the core one) */
      B.bld = new Map();
      for (const o of objs) {
        if (!o.material?._A) continue;
        let I = B.bld.get(o.material); if (!I) B.bld.set(o.material, (I = bldInstance(ctx, o.material, mB)));
        const { mesh, tris } = bldMesh(ctx, o.geometry), d = ctx.drawable({ mesh, mi: I.mi, transform: o.matrixWorld.elements });
        g.drawBox(d, boxW(o), { cull: true }); B.items.push({ o, d, sent: null, dr: o.name.startsWith('bridge:') ? [-1, -1] : null, n: o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count }); B.tris += tris;
      }
    }
    for (const o of cables) { /* (position, its normal, colour and radius: struct_low_cable's layout) */
      const G = o.geometry, n = G.attributes.position.count, P = Float32Array.from(G.attributes.position.array), N = Float32Array.from(G.attributes.normal.array), C = G.attributes.color, R = G.attributes.crad, V = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { V[i * 4] = C.getX(i); V[i * 4 + 1] = C.getY(i); V[i * 4 + 2] = C.getZ(i); V[i * 4 + 3] = R.getX(i); }
      const ix = G.index.array instanceof Uint32Array || n > 65535 ? Uint32Array.from(G.index.array) : Uint16Array.from(G.index.array), cb = boxW(o);
      const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, buffers: [P, N, V],
        attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }, { slot: 'custom1', type: 'f32x4', buffer: 2, offset: 0, stride: 16 }],
        aabb: { center: [(cb[0] + cb[3]) / 2, (cb[1] + cb[4]) / 2, (cb[2] + cb[5]) / 2], half: [(cb[3] - cb[0]) / 2, (cb[4] - cb[1]) / 2, (cb[5] - cb[2]) / 2] } });
      const mi = ctx.instance(mC); ctx.kit.set(mi, [['albedo', [1, 1, 1, 0]], ['emis', [0, 0, 0, 1]]]);
      g.setState(mi, { cull: 'back', doubleSided: false, depthWrite: false, depthTest: true, polygonOffset: [0, 0] });
      const d = ctx.drawable({ mesh, mi, order: ORDER.transparent, transform: o.matrixWorld.elements });
      g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); g.drawBox(d, cb.map((v, i) => v + (i < 3 ? -8 : 8)), { cull: true }); /* (the box with room for the widening far off) */
      B.items.push({ o, d, sent: null }); B.tris += ix.length / 3;
    }
    if (hang) {
      const P = hang.geometry.attributes.position, n = P.count, pos = P.array instanceof Float32Array ? P.array.subarray(0, n * 3) : Float32Array.from(P.array), ix = n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i);
      const lb = boxW(hang), mesh = ctx.mesh({ vertexCount: n, indexCount: n, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: 'lines', indices: ix,
        attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }], buffers: [pos, new Float32Array(n * 3)],
        aabb: { center: [(lb[0] + lb[3]) / 2, (lb[1] + lb[4]) / 2, (lb[2] + lb[5]) / 2], half: [(lb[3] - lb[0]) / 2, (lb[4] - lb[1]) / 2, (lb[5] - lb[2]) / 2] } });
      const mi = ctx.instance(mL), m = hang.material, c = m.color;
      ctx.kit.set(mi, [['albedo', [1, 1, 1, m.opacity ?? 1]], ['emis', [c.r, c.g, c.b, 1]]]);
      const d = ctx.drawable({ mesh, mi, order: ORDER.transparent, transform: hang.matrixWorld.elements });
      g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); g.drawBox(d, lb, { cull: true });
      B.items.push({ o: hang, d, sent: null }); B.lines = n / 2;
    }
  },
  update(ctx) {
    const B = ctx.B, g = ctx.gfx;
    if (B.bld?.size) { for (const I of B.bld.values()) bldParams(ctx, I); bldFrame(ctx); }
    const on = B.T.group.visible !== false, V = B.vis.begin(ctx); for (const it of B.items) V.is(it, on); V.end(g);
    for (const it of B.items) if (it.dr) { /* (a traced bridge's detail level: BridgeDetail.update's draw range) */
      const r = it.o.geometry.drawRange, a = r.start, c = Math.min(it.n - a, r.count === Infinity ? it.n : r.count);
      if (a !== it.dr[0] || c !== it.dr[1]) { it.dr[0] = a; it.dr[1] = c; g.drawRange(it.d, a, c); }
    }
  },
  dispose(ctx) { ctx.kit?.release(); },
});

/* (BridgeDetail.update, run by the build side in both modes, adds the points once the World has its light material: looked
   for each frame until they are there; none below Ultra) */
registerLayer({
  id: LIGHTS_ID, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const LM = ctx.flight?.world?.towns?.landmarks; if (!LM?.detail?.lightGeo) return; /* (below Ultra, a map with no traced bridge: nothing) */
    ctx.kit = kitFor(ctx).acquire(); ctx.group = ctx.flight.world.towns.group;
    ctx.mat = await ctx.material('lamp_pts_low'); ctx.it = null; ctx.vis = new Shown();
  },
  update(ctx) {
    if (!ctx.mat) return;
    if (!ctx.it) { const o = ctx.group.children.find((c) => c.name === 'bridgeLights' && c.isPoints); if (!o) return; o.updateMatrixWorld(); ctx.it = pointsItem(ctx, ctx.mat, o, true); }
    ctx.vis.begin(ctx).is(ctx.it, pointsSync(ctx, ctx.it) && ctx.group.visible !== false); ctx.vis.end(ctx.gfx);
  },
  dispose(ctx) { ctx.kit?.release(); },
});

export function landmarkStats(layers) { const B = layers?.live?.get(ID)?.ctx.B; return B ? { drawables: B.items.length, tris: B.tris, lines: B.lines } : null; }
