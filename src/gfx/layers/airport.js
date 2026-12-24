// The airfield's paint and lights (#642 P8), drawn by C++ (kern/things.h, src/thingsK.js). Notes: src/gfx/layers/notes/traffic-airports.md.
//
//   airport.ground   the paved surfaces with their markings, the World's direct children world.js buildRunway and
//                    airportGround.js make (runway strips with their numbers and bars, shoulders, taxiway, connectors with
//                    hold-short bars, apron with its stand markings and night glow, the shoulders and blast pads):
//                    MeshStandardMaterial decals, polygon offset (-1, -6 / -4) from the three material, one drawable each
//   airport.lights   the airfield's point lights (world.js: runway, taxiway and approach lights, the apron floodlights;
//                    airportKit.js's fixtures' points): one points mesh each (lamp_pts_low)
//   world.papi, world.rabbit   the PAPI by the glide path you are on and the flashes running in along the approach lights: a run of
//                    their points is drawn (kern/airfield.h); their colours never change
// Which objects: airportParts(W) below, by what the World holds (its light materials, its PAPI) and by place (the airfield's
// footprint), not by a mirror of the scene: none of these is in a World property of its own, and world.js, airportGround.js
// and airportKit.js are not edited (the last two are NET_CODE: src/netBake.js).
// The rest of the airport: airportArea.js.
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { floatsOf } from '../../threeFast.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, STD, FIXED, PAPI as GLIDE, RABBIT as RUNS } from '../../thingsK.js';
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

// the airfield's objects among the World group's direct children: { ground: [Mesh], lights: [Points] }
export function airportParts(W) {
  const R = W?.runways; if (!R?.length || !W.group) return { ground: [], lights: [] };
  const len = R[0].len, x0 = Math.min(...R.map((r) => r.x)) - 400, x1 = Math.max(...R.map((r) => r.x)) + 500, z0 = -len / 2 - 300, z1 = len / 2 + 300;
  const inside = (o) => { const g = o.geometry; g.boundingBox || g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld); return c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1; };
  const lm = new Set([W.rwyLightsMat, W.rabbitMat, W.lightsMat, W.papi?.material].filter(Boolean)), out = { ground: [], lights: [] };
  for (const o of W.group.children) {
    if (o.isMesh && !o.isInstancedMesh && o.material?.isMeshStandardMaterial && o.material.polygonOffset && !o.material.look /* (not a patched program: the landside road's tarmac) */ && o.geometry?.attributes.position && inside(o)) out.ground.push(o);
    else if (o.isPoints && lm.has(o.material) && inside(o)) out.lights.push(o);
  }
  return out;
}

registerLayer({
  id: GROUND, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W) throw new Error('no world'); ctx.kit = kitFor(ctx).acquire(); const M = { inst_std_low: await ctx.material('inst_std_low') };
    ctx.T = new ThingsK(ctx, noWorld().E, FIXED, M); ctx.T.make((T) => { for (const o of airportParts(W).ground) T.mesh(o, STD, () => o.visible && o.parent?.visible !== false && o.material.visible); });
  },
  update(ctx, { camera }) { ctx.T.frame(ctx.on, camera); },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

// the PAPI's lamps twice, white then red, and a run of four for each count of white ones; the rabbit's flashes a run for each row, every runway's in it
const PAPI_IX = Uint16Array.from([0, 1, 2, 3, 4].flatMap((w) => [0, 1, 2, 3].map((k) => (k < w ? k : 4 + k))));
const papiPoints = (o) => { const p = floatsOf(o.geometry.attributes.position, 3, 4), pos = new Float32Array(24); pos.set(p); pos.set(p, 12); return { pos, col: Float32Array.from({ length: 24 }, (_, i) => (i < 12 || i % 3 === 0 ? 1 : 0.1)), ix: PAPI_IX }; };
const rabbitPoints = (o) => { const a = o.geometry.attributes.position, k = a.count, R = ALS.rows, across = k / R; return { pos: floatsOf(a, 3, k), col: new Float32Array(k * 3).fill(1), ix: Uint16Array.from({ length: k }, (_, i) => (i % across) * R + Math.floor(i / across)) }; };
// (the PAPI and the rabbit are World properties, so the tools name them world.papi and world.rabbit: layers of their own, the rest of the airfield's lights airport.lights)
const lightsLayer = (id, what, pick, points = null) => registerLayer({
  id, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W) throw new Error('no world'); ctx.kit = kitFor(ctx).acquire(); const M = { lamp_pts_low: await ctx.material('lamp_pts_low') }, L = airportParts(W).lights.filter((o) => pick(o, W));
    ctx.T = new ThingsK(ctx, noWorld().E, what, M, { which: ALS.rows, across: what === RUNS && L.length ? L[0].geometry.attributes.position.count / ALS.rows : 0, at: what === GLIDE ? W.papiAt : null }); ctx.W = W;
    ctx.T.make((T) => { for (const o of L) { const m = o.material; T.points(o, () => o.visible && m.visible && (m.opacity ?? 1) > 0, { dim: m === W.rwyLightsMat || m === W.rabbitMat, ...points?.(o) }); } }); /* (dim: world.js rwyLightsMat, the rabbit's too: the colour dimmed with distance) */
  },
  update(ctx, { camera }) { ctx.T.frame(ctx.on, camera, { t: ctx.W.t }); },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});
lightsLayer(LIGHTS, FIXED, (o, W) => o !== W.papi && o !== W.rabbit);
lightsLayer(PAPI, GLIDE, (o, W) => o === W.papi, papiPoints);
lightsLayer(RABBIT, RUNS, (o, W) => o === W.rabbit, rabbitPoints);
