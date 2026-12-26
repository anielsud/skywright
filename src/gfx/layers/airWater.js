// Air and water traffic (#642 P8b), drawn by C++ (kern/things.h, src/thingsK.js): the birds, the boats, the plane in the circuit and the town helicopter (src/traffic.js
// makes what they look like; kern/traffic.h and kern/movers.h move them and write what is drawn of them). Notes: src/gfx/layers/notes/airport-area.md.
//   traffic.birds    one shape drawn many times
//   traffic.boats    one mesh of the boats' stretches of geometry, posed by a table (a matrix a boat), sent when one moved; the sails a shape drawn many times
//   traffic.pattern, a rig each (kern/movers.h): the near form's merged meshes and what spins on them, the far form's stand-in; the lamps
//   traffic.heli
import { registerLayer, ORDER, BITS } from '../layers.js';
import * as THREE from 'three';
import { kitFor } from './groundKit.js';
import { ThingsK, matsOf, reachOf, inFlight, STD, MASK, BLEND, BLD, BOATS as SAIL, RIG } from '../../thingsK.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { HELI as SHUTTLE, PLANE, NEAR, FAR } from '../../moversK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.birds': ['inst_std_low'],
  'traffic.boats': ['inst_std_low', 'vehicle_low_l0', 'vehicle_low_blend_l0', { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.pattern': ['inst_std_low', 'inst_std_low_blend', { output: 'inst_std_low_mask', warm: false }, 'building_low_ddn', 'vehicle_lamp_low', 'vehicle_low_a', 'vehicle_low_blend_l0', { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.heli': ['inst_std_low', 'inst_std_low_blend', { output: 'inst_std_low_mask', warm: false }, 'building_low_ddn', 'vehicle_lamp_low', 'vehicle_low_a', 'vehicle_low_blend_l0', { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

export const BIRDS = 'traffic.birds', BOATS = 'traffic.boats', PATTERN = 'traffic.pattern', HELI = 'traffic.heli', ERR = 0.02; // (ERR, m: the second level's, drawn while that is under half a pixel)
const hidden = (W, T) => W.high && (W.highHideExtra || []).includes(T.group); // (from high up none of it is drawn: World.highHide)
// a layer of them: of(T): what it is of (trafficK.js, moversK.js), made(N, T): its things
const layer = (id, what, which, of, made, paints = () => []) => registerLayer({
  id, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.flight?.traffic) throw new Error('no traffic'); ctx.kit = kitFor(ctx).acquire(); ctx.M = await matsOf(ctx, OUTPUTS[id]); },
  update(ctx, { camera }) {
    const { traffic: T, world: W } = ctx.flight, [K, at] = (T && of(T)) || [], N = inFlight(ctx, W, K, at, () => { const N = new ThingsK(ctx, K.E, what, ctx.M, { which, world: K.W }); N.paint(paints(T)); N.make(() => made(N, T)); return N; });
    N?.frame(ctx.on && !hidden(W, T), camera, { of: at });
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});
drawn(BIRDS, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx) => !!ctx.flight.traffic, from: (ctx) => { const T = ctx.flight.traffic, K = T?.vehicles.K; return K?.S ? { E: K.E, p: K.S } : null; }, a: (ctx) => [ctx.from.p, ctx.flight.traffic.flocks[0].seagull ? 1 : 0],
  feed(ctx, v) { v[4] = ctx.from.p; }, on: (ctx) => ctx.on && !hidden(ctx.world, ctx.flight.traffic) }) });
// all the boats one drawing, a row of the table each
layer(BOATS, SAIL, 0, (T) => T.boats && [T.movers, T.movers.p], (N, T) => {
  const B = T.boats, S = B.sail, M = T.movers.places(); N.rows(M); N.vehicle(B.geometry, B.material, B.parts, M, { err: ERR }); N.many(S.geometry, STD, S.material, reachOf(S.geometry, 1.5));
}, (T) => [T.boats.material]);

// ---------- the plane and the helicopter ----------
// which program draws a mesh: a building's, a plain one, or (null) a vehicle's
function skinOf(m) {
  if (m._A) return BLD; const plain = !m.look && !m.isMeshPhysicalMaterial && !m.bumpMap && !m.roughnessMap && !m.metalnessMap && !m.aoMap && !m.alphaMap && !(m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass);
  return !plain || !(m.isMeshStandardMaterial || m.isMeshBasicMaterial) ? null : m.transparent ? BLEND : m.alphaTest > 0 ? MASK : STD;
}
// every mesh under it (not the lamps' points, nor the landing-light beams, night only, not ported)
const meshesOf = (R) => { const L = []; R.obj.updateMatrixWorld(true); R.obj.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && !o.material?.isShaderMaterial && o.geometry?.attributes.position?.count) L.push(o); }); return L; };
const under = (o, g) => { for (; o; o = o.parent) if (o === g) return true; return false; };
// a rig: its meshes a piece each, then its lamps
function rig(N, k, T, R) {
  const L = [], lod = R.obj; for (const o of meshesOf(R)) {
    const m = o.material, s = skinOf(m), see = () => m.visible !== false, when = under(o, lod.near) ? NEAR : under(o, lod.far) ? FAR : NEAR | FAR; L.push({ o, when });
    const i = s === null ? N.alone(o, { err: o.geometry.userData.joined ? 0 : ERR, see }) /* (joined, traffic.js: the Kestrel's wing came out with specks of what's inside it) */ : s === BLD ? N.building(o, 0, see) : N.mesh(o, s, see, m.vertexColors && !o.geometry.attributes.color); N.form(i, when); } /* (three reads a missing colour attribute as GL's default, black: mergeByMaterial drops it from the balloons' envelopes) */
  const P = R.nav?.points; if (P?.geometry.attributes.position.count) { N.lamps(P); L.push({ o: P, when: NEAR | FAR }); } return () => T.movers.rig(k, L, R.spins, lod.dist);
}
const rigLayer = (id, k, of) => layer(id, RIG, k, (T) => of(T) && [T.movers, T.movers.p], (N, T) => rig(N, k, T, of(T)), (T) => meshesOf(of(T)).map((o) => o.material).filter((m) => skinOf(m) === null));
rigLayer(PATTERN, PLANE, (T) => T.pattern);
rigLayer(HELI, SHUTTLE, (T) => T.heli);
