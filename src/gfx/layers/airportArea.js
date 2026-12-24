// The rest of the airport (#642 P8b), drawn by C++ (kern/things.h, src/thingsK.js): the terminal area and its far form, the parked planes, the radar,
// the beacon, the windsock, the signs and the name board and the perimeter fence (the landside road: airport.road, roads.js).
// Notes: src/gfx/layers/notes/airport-area.md.
//     world.airportLOD  World.airportLOD's subtree. The Builder meshes (the shell, 'airport far', 'parked mid',
//                       'parked far': the town building material, lean, no glass) as building_low_ddn, one drawable each. The parked planes
//                       (scenery.js's Bundles, vehicle materials: liveries, relief, cabin): per material one mesh and a drawable a program
//                       (kern/build/coats.h), posed by one table (a matrix a plane, written once: they never move), a plane a piece of it.
//                       Which form is drawn (AIRPORT_FAR, PARKED_FAR: near, the planes' stand-ins, all of it far): kern/airfield.h
//     world.radar, world.beacon, world.sock (with its pole): turned, lit and blown there
//     world.airfield.signs  airportKit.js's sign mesh (the airfield's and the terminal's signs) and
//     airport.nameBoard     the terminal's name board: inst_std_low, map + emissive map; lit with the windows at night (World.windowMats)
//     airport.fence     airportGround.js's perimeter fence (inst_std_low_mask: alpha test, both sides)
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, STD, MASK, BLD, FIXED, RADAR as TURNS, SOCK as BLOWN, BEACON as BLINKS, AREA, NEAR, PARKED, MID, FAR } from '../../thingsK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.airportLOD': ['building_low_ddn', 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', { output: 'vehicle_low', warm: false }, { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.radar': ['building_low_ddn'],
  'world.beacon': ['inst_std_low'],
  'world.sock': ['inst_std_low', 'vehicle_low_a', 'vehicle_low_blend_l0', { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.airfield.signs': ['inst_std_low'],
  'airport.nameBoard': ['inst_std_low'],
  'airport.fence': ['inst_std_low_mask'],
};

export const LOD = 'world.airportLOD', RADAR = 'world.radar', BEACON = 'world.beacon', SOCK = 'world.sock', SIGNS = 'world.airfield.signs', BOARD = 'airport.nameBoard', FENCE = 'airport.fence';
/* (#642: the airport's buildings are drawn lean at every tier: buildingMaterial gives every building material its atlas
   (m._A) since #642 Medium, the full one above Low too. A mesh without it (not a building material) is left out with one
   console warning, instead of the layer failing) */
let leanWarned = false;
const leanOk = (o) => { if (o?.material?._A) return true; if (o && !leanWarned) { leanWarned = true; console.warn('render core: an airport mesh without a building material\'s atlas (m._A): left out (#642)'); } return false; };
const named = (lod, name) => lod?.far.children.find((o) => o.name === name);

// ---------- world.airportLOD ----------
// the parked planes (scenery.js): a plane a range of its material's lists, each its own piece, so only those in view are drawn; full to PARKED_FAR (800 m from the
// apron's middle), the stand-ins past it (never thinned: a wheel cover's dark lining came through its paint even at 1 cm)
function parked(T, L) {
  const M = []; for (const o of L) for (const x of o.at) M.push(x); T.rows(Float32Array.from(M)); let row = 0; const b = new THREE.Box3(), at = new THREE.Matrix4();
  for (const o of L) {
    const own = o.shapes.map((_, k) => o.box(k, new THREE.Box3())), R = o.ranges(row), all = new THREE.Box3(), c = new THREE.Vector3(), h = new THREE.Vector3(); row += R.length; for (const r of R) all.union(b.copy(own[o.of[r.id]]).applyMatrix4(at.fromArray(o.at, r.id * 16))); all.getCenter(c); all.getSize(h).multiplyScalar(0.5);
    T.vehicle(o.geometry, o.material, R, o.at, { form: PARKED, boxes: R.flatMap((r) => { const q = own[o.of[r.id]]; return [...q.min.toArray(), ...q.max.toArray()]; }), round: [c.x, c.y, c.z, h.x + 0.05, h.y + 0.05, h.z + 0.05] });
  }
}
registerLayer({
  id: LOD, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, lod = W?.airportLOD; if (!lod) throw new Error('no airport'); ctx.kit = kitFor(ctx).acquire(); const M = await matsOf(ctx, OUTPUTS[LOD]);
    lod.updateMatrixWorld(true); const shell = lod.near.children.find((o) => o.isMesh && o.material === W.airportMat), far = named(lod, 'airport far');
    ctx.T = new ThingsK(ctx, noWorld().E, AREA, M, { area: lod }); ctx.L = { W, lod, parked: null }; ctx.T.make((T) => { if (leanOk(shell)) T.building(shell, NEAR); if (leanOk(far)) T.building(far, FAR); });
  },
  update(ctx, { camera }) {
    const { T, L } = ctx, W = L.W; if (W.airportLOD !== L.lod) return;
    // the parked planes and their stand-ins arrive with addParked (World.early): made once
    if (W.parked && L.parked !== W.parked) {
      const P = (L.parked = W.parked).objects, mid = named(W.parkedLOD, 'parked mid'), far = named(L.lod, 'parked far'); T.paint(P.map((o) => o.material)); T.make(() => { parked(T, P); if (leanOk(mid)) T.building(mid, MID); if (leanOk(far)) T.building(far, FAR); });
      if (W.parkedLOD) T.park(W.parkedLOD); for (const o of P) ctx.letGo(o.geometry); /* (#642 keep meshes: made once for the World; the batches' arrays let go, gpuFree.js coreSent) */
    }
    T.frame(ctx.on && shown(W.group), camera);
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

// ---------- the small things ----------
// a layer of them: pick(W): [[object, the program's skin, or null: a vehicle's paint], ...]; what: what the first of them does, of: where, its colours
const small = (id, pick, what = FIXED, of = null) => registerLayer({
  id, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W?.airportLOD) throw new Error('no airport'); ctx.kit = kitFor(ctx).acquire(); const M = await matsOf(ctx, OUTPUTS[id]), L = pick(W).filter(([o, k]) => o?.geometry?.attributes.position?.count && (k !== BLD || leanOk(o)));
    const T = (ctx.T = new ThingsK(ctx, noWorld().E, what, M, of?.(W))); ctx.W = W; T.paint(L.filter(([, k]) => k === null).map(([o]) => o.material));
    T.make(() => { for (const [o, k] of L) { const see = () => shown(o) && o.material.visible !== false; if (k === null) T.alone(o, { see }); else if (k === BLD) T.building(o, 0, see); else T.mesh(o, k, see); } });
  },
  update(ctx, { camera }) { const W = ctx.W, a = W.windBase, b = W.gust; ctx.T.frame(ctx.on, camera, { t: W.t, wind: what === BLOWN ? { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z } : null }); },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});
// (the World group's direct children world.js made unnamed: found by what the World holds)
const child = (W, f) => W.group.children.find(f);
export const nameBoard = (W) => { const sm = W.windowMats?.find((m) => m !== W.airportMat && m !== W.apronMat && m !== W.airfield?.signMat); return sm && child(W, (o) => o.isMesh && o.material === sm); };
export const sockPole = (W) => child(W, (o) => o.isMesh && o.geometry?.type === 'CylinderGeometry' && Math.abs(o.position.x + 45) < 0.01 && Math.abs(o.position.z - 600) < 0.01);
const BLINK = [0xffffff, 0x40ff80].flatMap((h) => new THREE.Color(h).multiplyScalar(5).toArray());
small(RADAR, (W) => [[W.radar, BLD]], TURNS, (W) => ({ at: W.radar.position }));
small(BEACON, (W) => [[W.beacon, STD]], BLINKS, () => ({ blink: BLINK }));
small(SOCK, (W) => [[W.sock, STD], [sockPole(W), null]], BLOWN, (W) => ({ at: W.sock.position }));
small(SIGNS, (W) => [[W.airfield?.signs, STD]]);
small(BOARD, (W) => [[nameBoard(W), STD]]);
small(FENCE, (W) => [[W.airportGround?.meshes.find((o) => o.name === 'perimeter fence'), MASK]]);
