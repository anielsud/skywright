// The airfield's paint and lights (#642 P8). Notes: src/gfx/layers/notes/traffic-airports.md.
//
//   airport.ground   the paved surfaces with their markings, the World's direct children world.js buildRunway and
//                    airportGround.js make (runway strips with their numbers and bars, shoulders, taxiway, connectors with
//                    hold-short bars, apron with its stand markings and night glow, the shoulders and blast pads):
//                    MeshStandardMaterial decals, polygon offset (-1, -6 / -4) from the three material, one drawable each
//                    (inst_std_low, one instance: the shared material's record table holds the identity)
//   airport.lights   the airfield's point lights (world.js: runway, taxiway and approach lights, the apron floodlights;
//                    airportKit.js's fixtures' points): one points mesh each (lamp_pts_low)
//   world.papi, world.rabbit   the PAPI by the glide path you are on and the flashes running in along the approach lights: the
//                    game's module (kern/airfield.h) says which run of their points is drawn (a draw range); their colours never change
// The ground and the lights stay here: once made nothing of them moves, and a frame is their materials' numbers against those last
// sent (stdParams, lampParams) and whether they show (shown.js), sent when that changes.
// Which objects: airportParts(W) below, by what the World holds (its light materials, its PAPI) and by place (the airfield's
// footprint), not by a mirror of the scene: none of these is in a World property of its own, and world.js, airportGround.js
// and airportKit.js are not edited (the last two are NET_CODE: src/netBake.js).
// The rest of the airport: airportArea.js.
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Inst, lampParams } from './traffic.js';
import { floatsOf } from '../../threeFast.js';
import { Shown } from './shown.js';
import { AirfieldK, PAPI as PAPI_K, RABBIT as RABBIT_K } from '../../airfieldK.js';
import { ALS } from '../../airportKit.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'airport.ground': ['inst_std_low'],
  'airport.lights': ['lamp_pts_low'],
  'world.papi': ['lamp_pts_low'],
  'world.rabbit': ['lamp_pts_low'],
};

export const GROUND = 'airport.ground', LIGHTS = 'airport.lights', PAPI = 'world.papi', RABBIT = 'world.rabbit';
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// the airfield's objects among the World group's direct children: { ground: [Mesh], lights: [Points] }
export function airportParts(W) {
  const R = W?.runways; if (!R?.length || !W.group) return { ground: [], lights: [] };
  const len = R[0].len, x0 = Math.min(...R.map((r) => r.x)) - 400, x1 = Math.max(...R.map((r) => r.x)) + 500, z0 = -len / 2 - 300, z1 = len / 2 + 300;
  const inside = (o) => { const g = o.geometry; g.boundingBox || g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld); return c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1; };
  const lm = new Set([W.rwyLightsMat, W.rabbitMat, W.lightsMat, W.papi?.material].filter(Boolean)), out = { ground: [], lights: [] };
  W.group.updateMatrixWorld();
  for (const o of W.group.children) {
    if (o.isMesh && !o.isInstancedMesh && o.material?.isMeshStandardMaterial && o.material.polygonOffset && o.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile /* (not a patched program: the landside road's tarmac) */ && o.geometry?.attributes.position && inside(o)) out.ground.push(o);
    else if (o.isPoints && lm.has(o.material) && inside(o)) out.lights.push(o);
  }
  return out;
}

registerLayer({
  id: GROUND, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W) throw new Error('no world');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    const mat = await ctx.material('inst_std_low');
    ctx.A = { W, shown: new Shown(), items: airportParts(W).ground.map((o) => {
      const L = stdLayout(o.geometry), ix = indexOf(o.geometry);
      const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(o.geometry) });
      const mi = ctx.instance(mat); stdParams(ctx.kit, mi, o.material, ctx.white);
      const I = new Inst(ctx, mesh, mi, { tris: ix.length / 3 }); I.add(IDENT, 0); I.send(); ctx.gfx.instanceBounds(I.ins, boxOf(o.geometry)); /* (its culling box: the geometry's) */
      ctx.gfx.xformList([I.d], new Float32Array(o.matrixWorld.elements));
      return { o, I, d: I.d, sent: null };
    }) };
  },
  update(ctx) {
    const A = ctx.A, S = A.shown.begin(ctx);
    for (const it of A.items) { stdParams(ctx.kit, it.I.mi, it.o.material, ctx.white); S.is(it, it.o.visible && it.o.parent?.visible !== false && it.o.material.visible); }
    S.end(ctx.gfx);
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// (the PAPI and the rabbit are World properties, so the tools name them world.papi and world.rabbit: layers of
// their own, the rest of the airfield's lights airport.lights)
/* a three Points with a PointsMaterial drawn with lamp_pts_low (dim: the runway lights' distance dimming); also the
   bridges' lights (landmarkBridges.js). ctx.kit: the layer's. made: other points than its own: { pos, col, ix } */
export function pointsItem(ctx, mat, o, dim = false, made = null) {
  const A = o.geometry.attributes, k = A.position.count, pos = made?.pos || floatsOf(A.position, 3, k), col = made?.col || floatsOf(A.color, 3, k), n = pos.length / 3, ix = made?.ix || (n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i));
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: 'points', indices: ix,
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }], buffers: [pos, col] });
  const mi = ctx.instance(mat), d = ctx.drawable({ mesh, mi, culling: false, transform: o.matrixWorld.elements });
  ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 1, globalBlend: true });
  ctx.kit.bind(mi, 'map', o.material.map);
  return { o, mesh, mi, d, dim, sent: null };
}
/* per frame: the material's values; returns whether it shows */
export function pointsSync(ctx, it) { const o = it.o, m = o.material; lampParams(ctx.kit, it.mi, m, it); return o.visible && m.visible && (m.opacity ?? 1) > 0; }
// the PAPI's lamps twice, white then red, and a run of four for each count of white ones; the rabbit's flashes a run for each row, every runway's in it
const PAPI_IX = Uint16Array.from([0, 1, 2, 3, 4].flatMap((w) => [0, 1, 2, 3].map((k) => (k < w ? k : 4 + k))));
const papiPoints = (o) => { const p = floatsOf(o.geometry.attributes.position, 3, 4), pos = new Float32Array(24); pos.set(p); pos.set(p, 12); return { pos, col: Float32Array.from({ length: 24 }, (_, i) => (i < 12 || i % 3 === 0 ? 1 : 0.1)), ix: PAPI_IX }; };
const rabbitPoints = (o) => { const a = o.geometry.attributes.position, k = a.count, R = ALS.rows, across = k / R; return { pos: floatsOf(a, 3, k), col: new Float32Array(k * 3).fill(1), ix: Uint16Array.from({ length: k }, (_, i) => (i % across) * R + Math.floor(i / across)) }; };
const lightsLayer = (id, pick, points = null, step = null, again = 0) => registerLayer({
  id, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W) throw new Error('no world');
    ctx.kit = kitFor(ctx).acquire();
    const mat = await ctx.material('lamp_pts_low');
    /* (world.js rwyLightsMat's onBeforeCompile, shared by the rabbit's clone: the colour dimmed with distance) */
    ctx.A = { W, shown: new Shown(), items: airportParts(W).lights.filter((o) => pick(o, W)).map((o) => pointsItem(ctx, mat, o, o.material === W.rwyLightsMat || o.material === W.rabbitMat, points?.(o))) };
    if (step) { ctx.field = AirfieldK.of(W); ctx.field.again(again); }
  },
  update(ctx, { camera }) {
    const A = ctx.A, S = A.shown.begin(ctx);
    if (step) for (const it of A.items) step(ctx, S, it, pointsSync(ctx, it), camera); else for (const it of A.items) S.is(it, pointsSync(ctx, it));
    S.end(ctx.gfx);
  },
  dispose(ctx) { ctx.field?.release(); ctx.kit?.release(); },
});
lightsLayer(LIGHTS, (o, W) => o !== W.papi && o !== W.rabbit);
lightsLayer(PAPI, (o, W) => o === W.papi, papiPoints, (ctx, S, it, v, camera) => { S.is(it, v); if (v) ctx.field.papi(ctx.gfx, it.d, camera); }, PAPI_K);
lightsLayer(RABBIT, (o, W) => o === W.rabbit, rabbitPoints, (ctx, S, it, v) => { ctx.field.rabbit(ctx.gfx, it.d, v && ctx.on, S.fresh); it.sent = v; }, RABBIT_K); /* (between its runs it is dark: the module shows and hides it) */

// what the layers draw (tools; notes/traffic-airports.md)
export function airportStats(layers) {
  const G = layers?.live?.get(GROUND)?.ctx.A, Ls = [LIGHTS, PAPI, RABBIT].map((id) => layers?.live?.get(id)?.ctx.A?.items || []).flat();
  return { ground: G && { drawables: G.items.length, tris: G.items.reduce((s, it) => s + it.I.tris, 0) }, lights: { drawables: Ls.length, points: Ls.reduce((s, it) => s + it.o.geometry.attributes.position.count, 0), shown: Ls.filter((it) => it.o.material.visible && it.o.material.opacity > 0).length } };
}
