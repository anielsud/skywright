// The rest of the airport (#642 P8b): the terminal area and its far form, the parked planes, the radar, the beacon, the windsock, the signs and the name board and the perimeter fence (the landside road:
// airport.road, roads.js). Notes: src/gfx/layers/notes/airport-area.md. All but the parked planes set up and drawn by C++ from the World's airport (kern/airside.h):
//     world.airportLOD  what stands, near and far, and the parked planes' far stand-ins (building_low_ddn); which form is drawn: kern/airfield.h
//     world.radar, world.beacon, world.sock (with its pole): turned, lit and blown there
//     world.airfield.signs, airport.nameBoard   the airfield's and the terminal's signs, and the name board; lit with the windows at night
//     airport.fence     the perimeter fence (alpha test, both sides)
//     world.parked      the parked planes themselves (src/thingsK.js, till vehicles' paints are read in C++): vehicle materials (liveries, relief, cabin), per material one mesh and a drawable a
//                       program (kern/build/coats.h), posed by one table (a matrix a plane, written once: they never move), a plane a piece of it
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { airside } from './airport.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, AREA, PARKED } from '../../thingsK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.airportLOD': ['building_low_ddn'],
  'world.parked': ['vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', { output: 'vehicle_low', warm: false }, { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.radar': ['building_low_ddn'],
  'world.beacon': ['inst_std_low'],
  'world.sock': ['inst_std_low', 'vehicle_lean_skin_r'],
  'world.airfield.signs': ['inst_std_low'],
  'airport.nameBoard': ['inst_std_low'],
  'airport.fence': ['inst_std_low_mask'],
};

export const LOD = 'world.airportLOD', PLANES = 'world.parked', RADAR = 'world.radar', BEACON = 'world.beacon', SOCK = 'world.sock', SIGNS = 'world.airfield.signs', BOARD = 'airport.nameBoard', FENCE = 'airport.fence';
airside(LOD);

// ---------- world.parked ----------
// (which form of the area is drawn, as kern/airside.h make and planes have it: its middle, how far off only its big faces are, and the parked planes' stand-ins)
export const FORMS = { area: (W) => ({ centre: { x: 270, y: W.loc.rwyH + 10, z: 0 }, dist: 2500 }), planes: 800 };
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
  id: PLANES, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) { const W = ctx.flight?.world; if (!W?.air) throw new Error('no airport'); ctx.kit = kitFor(ctx).acquire(); const M = await matsOf(ctx, OUTPUTS[PLANES]); ctx.T = new ThingsK(ctx, noWorld().E, AREA, M, { area: FORMS.area(W) }); ctx.W = W; ctx.parked = null; },
  update(ctx, { camera }) {
    const { T, W } = ctx;
    if (W.parked && ctx.parked !== W.parked) { // (they arrive with addParked, World.early: made once)
      const P = (ctx.parked = W.parked).objects, at = new THREE.Vector3(); for (const o of W.parked.stands) at.add(o); at.divideScalar(W.parked.stands.length); T.paint(P.map((o) => o.material)); T.make(() => parked(T, P)); T.park({ dist: FORMS.planes, centre: at });
      for (const o of P) ctx.letGo(o.geometry); /* (#642 keep meshes: made once for the World; the batches' arrays let go, gpuFree.js coreSent) */
    }
    T.frame(ctx.on && shown(W.group), camera);
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

for (const id of [RADAR, BEACON, SOCK, SIGNS, BOARD, FENCE]) airside(id);
