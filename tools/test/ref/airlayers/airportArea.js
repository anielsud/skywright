// (tools/test/thingsk.js: the layer as it was in JavaScript, before kern/things.h: src/gfx/layers/airportArea.js of release 0abf6835b, but for what it asked of the compiled code: was.js)
// The rest of the airport (#642 P8b): the terminal area and its far form, the parked planes, the radar,
// the beacon, the windsock, the signs and the name board and the perimeter fence (the landside road: airport.road, roads.js).
// Notes: src/gfx/layers/notes/airport-area.md.
//
//   build side   unchanged and shared: world.js buildAirport (one Builder for every solid thing: hangars, terminal,
//                tower, fuel farm, car park, mast poles, ground equipment round the stands (tools/models/airport.mjs), fence
//                posts; a second Builder for its far form), addParked (scenery.js: one Bundle per shared
//                material; the planes' far stand-ins in one Builder mesh), airportGround.js and airportKit.js (read
//                only: NET_CODE)
//   draw side    this module, reading only the arrays and fields those objects hold (no scene-graph mirror):
//     world.airportLOD  World.airportLOD's subtree. The Builder meshes (the shell, 'airport far', 'parked mid',
//                       'parked far': the town building material, lean, no glass) as building_low_ddn, one drawable
//                       each, the build side's vertices laid out once. The parked planes (scenery.js's meshes and
//                       Bundles, vehicle materials: liveries, relief, heat, cabin) with vehicle.js's material
//                       harvest and vehicle_low: per material ONE mesh (each instance's vertices, tagged with its row)
//                       and ONE drawable, posed by ONE part table (a matrix per instance, written once: they never
//                       move). Which form is drawn (AIRPORT_FAR, PARKED_FAR: near, the planes' stand-ins, all of it far)
//                       is the game's module's (kern/airfield.h), sent when it changes
//     world.radar, world.beacon, world.sock (with its pole): one drawable each; the radar's and the sock's matrices and
//                       the beacon's colour are the module's finished records, sent when they change
//     world.airfield.signs  airportKit.js's sign mesh (the airfield's and the terminal's signs) and
//     airport.nameBoard     the terminal's name board: inst_std_low, map + emissive map; lit with the windows at night
//                           (World.windowMats)
//     airport.fence     airportGround.js's perimeter fence (inst_std_low_mask: alpha test, both sides)
// Not here: airportGround.js's landside road (roadSurface.js tarmacMaterial): airport.road in roads.js (#642 world rest).
// Materials: building_low_ddn (new output of building_low.mat: BLDG_NO_GLASS), inst_std_low(_mask), vehicle_low(_blend,
// _a). Frame-wide values from the core's global slots.
import * as THREE from 'three';
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { def } from './defs.js';
import { SAMPLER } from '../../../../src/gfx/gfx.js';
import { kitFor } from '../../../../src/gfx/layers/groundKit.js';
import { stdParams, whiteOf, bldMesh, bldInstance, bldParams, bldFrame, stdItem, vehItem } from '../../../../src/gfx/layers/threeKit.js';
import { setup as vehSetup, makeInstance, layout as vehLayout, meshOf as vehMesh, frameParams, leanOther } from '../../../../src/gfx/layers/vehicle.js';
import { CULL2 } from '../../../../src/gfx/layers/pieces.js';
import { Shown } from '../../../../src/gfx/layers/shown.js';
import { levelPieces } from './was.js';
import { nameBoard, sockPole } from '../../../../src/gfx/layers/airportArea.js';
import { AirfieldK, NEAR, PARKED, MID, FAR, NEVER, RADAR as RADAR_K, SOCK as SOCK_K, BEACON as BEACON_K, AREA as AREA_K } from './was.js';
import { shown } from '../../../../src/place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other); the vehicle_lean_*
   outputs: the lean vehicle family's (#642 vehicles rest: the parked planes, the windsock's pole) */

export const LOD = 'world.airportLOD', RADAR = 'world.radar', BEACON = 'world.beacon', SOCK = 'world.sock', SIGNS = 'world.airfield.signs', BOARD = 'airport.nameBoard', FENCE = 'airport.fence';
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const REC = 4, PER_ROW = 256; // (vehicle.js's part table: 4 texels a part, 256 parts a row)
const NEAREST = () => SAMPLER.make({ min: 'nearest', mag: 'nearest' });

// ---------- world.airportLOD ----------
// the parked planes (scenery.js objects) as vehicle_low batches: per object ONE mesh of its instances' vertices
// (each instance a row of the part table), ONE drawable; the table one texture for all, written once. #642 cull2: an
// opaque batch's planes are its cull pieces (each instance's index range and world box, DRAW_PARTS cull): the core draws
// the planes in view, neighbours joined; before, a batch round the apron ran every plane's vertices (islands from the
// air: 45k of the parked planes' 67k triangles outside the frustum, vertcount.py)
export const PARKED_PIECES = { on: CULL2.on };
/* #642 vehicles rest: the parked planes on the lean family (vehicle.js leanOther: the paint baked once, they are never
   repainted), each plane a piece, drawn full to PARKED_FAR (800 m from the apron's middle), the stand-ins past it. err: with one, a second
   level beyond near m, each part simplified to within err m: 0, none, because a wheel cover's dark lining came through its paint even at 1 cm.
   on: false, today's programs (a diagnostics switch) */
export const PARKED_LV = { on: true, err: 0, near: 100 };
function parkedBuild(ctx, objs) {
  const g = ctx.gfx, own = new Set(), items = [], rows = [];
  const b = new THREE.Box3();
  for (const o of objs) {
    const G = o.geometry, ranges = o.ranges(rows.length), bb = new THREE.Box3(), own1 = o.shapes.map((_, k) => o.box(k, new THREE.Box3())), boxes = [];
    for (const r of ranges) { const M = new THREE.Matrix4().fromArray(o.at, r.id * 16); rows.push(M); bb.union(b.copy(own1[o.of[r.id]]).applyMatrix4(M)); boxes.push([b.min.x - 0.05, b.min.y - 0.05, b.min.z - 0.05, b.max.x + 0.05, b.max.y + 0.05, b.max.z + 0.05]); }
    { const c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5), aabb = { center: [c.x, c.y, c.z], half: [h.x + 0.05, h.y + 0.05, h.z + 0.05] };
      const rs = ranges.map((r) => rows[r.part]);
      const R = PARKED_LV.on ? leanOther(ctx, own, o.material, G, ranges, { lodErr: PARKED_LV.err, scales: rs.map((m) => m.getMaxScaleOnAxis()), skinM: rs.map((m) => m.elements.slice()), aabb, mode: 'b' }) : null;
      if (R) { if (PARKED_PIECES.on) levelPieces(ctx, R, boxes, PARKED_LV.near); items.push({ o, R, tris: R.tris, lodTris: R.lodTris, bytes: R.bytes, sent: null, kind: 'parked', lean: R.kind }); continue; } }
    const I = makeInstance(ctx, o.material, own, 'b');
    const lay = vehLayout(G, ranges, { partK: I.partK, liv: I.f.livery }), nI = lay.indices.length;
    const c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const mesh = vehMesh(ctx, lay, { aabb: { center: [c.x, c.y, c.z], half: [h.x + 0.05, h.y + 0.05, h.z + 0.05] } });
    const d = ctx.drawable({ mesh, mi: I.mi, order: I.blend ? ORDER.transparent : ORDER.world });
    if (I.blend) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    else if (PARKED_PIECES.on && boxes.length > 1) { /* (each instance's corners, in their order: its index count, or its vertex count unindexed) */
      let off = 0; const parts = ranges.map((r, k) => { const n = G.index ? r.ic : r.vc, p = { offset: off, count: n, box: boxes[k] }; off += n; return p; });
      g.drawParts(d, parts, 0, { cull: true });
    }
    items.push({ o, I, mesh, d, tris: nI / 3, verts: lay.n, sent: null, kind: 'parked' });
  }
  const n = rows.length, h = Math.max(1, Math.ceil(n / PER_ROW)), w = Math.max(1, Math.min(n, PER_ROW)) * REC, T = new Float32Array(w * h * 4);
  rows.forEach((m, p) => T.set(m.elements, ((p % PER_ROW) * REC + Math.floor(p / PER_ROW) * w) * 4));
  const table = ctx.texture({ width: w, height: h, format: 'rgba32f' }); g.textureData(table, T, { width: w, height: h });
  for (const it of items) { for (const x of it.R ? it.R.Is : [it.I]) g.setTexture(x.mi, 'parts', table, NEAREST()); if (it.I) frameParams(ctx, it.I); if (it.R?.fall) frameParams(ctx, it.R.fall.I); }
  return { items, rows: n, bytes: T.byteLength };
}
/* (#642: the airport's buildings are drawn lean at every tier: buildingMaterial gives every building material its atlas
   (m._A) since #642 Medium, the full one above Low too. A mesh without it (not a building material) is left out with one
   console warning, instead of the layer failing) */
let leanWarned = false;
const leanOk = (o) => { if (o?.material?._A) return true; if (!leanWarned) { leanWarned = true; console.warn('render core: an airport mesh without a building material\'s atlas (m._A): left out (#642)'); } return false; };
function lodBld(ctx, o, kind) {
  const m = ctx.L.bldMi ||= bldInstance(ctx, o.material, ctx.L.mat), { mesh, tris } = bldMesh(ctx, o.geometry);
  if (o.material !== m.mat) throw new Error('airport: a building mesh with another material'); /* (one material instance for the airport's material) */
  return { o, mesh, d: ctx.drawable({ mesh, mi: m.mi, transform: o.matrixWorld.elements }), tris, sent: null, kind };
}
// an item: its drawables given to the module with the form they belong to (a lean piece with nothing in it: to none)
const FORM = { shell: NEAR, parked: PARKED, parkedMid: MID, far: FAR, parkedFar: FAR };
function add(ctx, it) { const f = FORM[it.kind], F = ctx.field; ctx.L.items.push(it); if (it.R) for (const p of it.R.ps) F.add(p.d, p.n > 0 ? f : NEVER); else F.add(it.d, f); }
def({
  id: LOD, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, lod = W?.airportLOD; if (!lod) throw new Error('no airport');
    ctx.kit = kitFor(ctx).acquire();
    const [mat] = await Promise.all([ctx.material('building_low_ddn'), vehSetup(ctx, true, false)]);
    ctx.L = { W, lod, mat, items: [], parked: null, on: null, ms: 0, frames: 0, n: 0 }; ctx.field = AirfieldK.of(W); ctx.field.again(AREA_K);
    lod.updateMatrixWorld(true);
    const shell = lod.near.children.find((o) => o.isMesh && o.material === W.airportMat), far = lod.far.children.find((o) => o.name === 'airport far');
    if (shell && leanOk(shell)) add(ctx, lodBld(ctx, shell, 'shell'));
    if (far && leanOk(far)) add(ctx, lodBld(ctx, far, 'far'));
  },
  update(ctx, { camera }) {
    const L = ctx.L, W = L.W, t0 = performance.now(), g = ctx.gfx;
    if (W.airportLOD !== L.lod) return;
    // the parked planes and their stand-ins arrive with addParked (World.early): built once
    if (W.parked && L.parked !== W.parked) {
      L.parked = W.parked; const P = parkedBuild(ctx, W.parked.objects); if (W.parkedLOD) ctx.field.park(W.parkedLOD); for (const it of P.items) add(ctx, it); L.parkedRows = P.rows; L.tableBytes = P.bytes;
      for (const o of W.parked.objects) ctx.letGo(o.geometry); /* (#642 keep meshes: built once for the World; the batches' arrays let go once their bounds are in, gpuFree.js coreSent) */
      const mid = W.parkedLOD?.far.children.find((o) => o.name === 'parked mid'), pfar = L.lod.far.children.find((o) => o.name === 'parked far');
      if (mid && leanOk(mid)) add(ctx, lodBld(ctx, mid, 'parkedMid')); if (pfar && leanOk(pfar)) add(ctx, lodBld(ctx, pfar, 'parkedFar'));
    }
    if (L.bldMi) bldParams(ctx, L.bldMi); bldFrame(ctx);
    if (camera) ctx.field.area(g, camera, ctx.on && shown(W.group), ctx.on !== L.on); L.on = ctx.on;
    if ((L.n++ & 15) === 0) if (ctx.field.forms & PARKED) for (const it of L.items) { const I = it.I || it.R?.fall?.I; if (I) frameParams(ctx, I); } /* (the planes' patches' uniforms: cabin sun, heat; slow, sent when changed) */
    L.ms += performance.now() - t0; L.frames++;
  },
  dispose(ctx) { ctx.field?.release(); ctx.kit?.release(); },
});

// ---------- the small things: one drawable each ----------
// per frame: the materials' values, what shows (each sent when it changes) and what moves of it: step (the module's: the radar, the sock, the beacon)
function smallUpdate(ctx, frame, step) {
  const S = ctx.S, g = ctx.gfx, t0 = performance.now(), V = S.vis.begin(ctx); let any = false;
  for (const it of S.items) {
    const o = it.o; if (it.std) stdParams(ctx.kit, it.mi, o.material, ctx.white); else if (it.bld) bldParams(ctx, it.bld);
    const v = shown(o) && o.material.visible !== false; V.is(it, v); any ||= v && ctx.on;
  }
  if (S.bld) bldFrame(ctx); V.end(g);
  if (step && any && S.items.length) step(ctx, S.items[0], frame.camera);
  S.ms += performance.now() - t0; S.frames++;
}
// a layer of small things: pick(W) gives [[object, 'std' | 'mask' | 'veh' | 'bld'], ...]
const small = (id, pick, step = null, again = 0, order = ORDER.world) => def({
  id, views: ['flight'], life: 'world', order, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W?.airportLOD) throw new Error('no airport');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    const list = pick(W).filter(([o, k]) => o?.geometry?.attributes.position?.count && (k !== 'bld' || leanOk(o))), kinds = new Set(list.map(([, k]) => k));
    const mats = {};
    for (const k of kinds) mats[k] = k === 'veh' ? await vehSetup(ctx, true, false) : await ctx.material({ std: 'inst_std_low', mask: 'inst_std_low_mask', bld: 'building_low_ddn' }[k]);
    ctx.S = { W, items: [], vis: new Shown(), ms: 0, frames: 0 }; if (step) { ctx.field = AirfieldK.of(W); ctx.field.again(again); }
    for (const [o, k] of list) {
      if (k === 'veh') ctx.S.items.push(vehItem(ctx, o));
      else if (k === 'bld') { const I = bldInstance(ctx, o.material, mats.bld), { mesh, tris } = bldMesh(ctx, o.geometry); o.updateMatrixWorld(); ctx.S.bld = true;
        ctx.S.items.push({ o, d: ctx.drawable({ mesh, mi: I.mi, transform: o.matrixWorld.elements }), bld: I, tris, sent: null, m: o.matrixWorld.elements.slice() }); }
      else ctx.S.items.push(stdItem(ctx, o, mats[k]));
    }
  },
  update(ctx, frame) { smallUpdate(ctx, frame, step); },
  dispose(ctx) { ctx.field?.release(); ctx.kit?.release(); },
});
// (the World group's direct children world.js made unnamed: found by what the World holds)
const child = (W, f) => W.group.children.find(f);
const groundMesh = (W, name) => W.airportGround?.meshes.find((o) => o.name === name);
small(RADAR, (W) => [[W.radar, 'bld']], (ctx, it, cam) => ctx.field.radar(ctx.gfx, it.d, cam), RADAR_K);
small(BEACON, (W) => [[W.beacon, 'std']], (ctx, it) => ctx.field.beacon(ctx.gfx, it.mi, (it.pid ??= ctx.gfx.paramIds(it.mi, ['diffuse'])[0])), BEACON_K);
small(SOCK, (W) => [[W.sock, 'std'], [sockPole(W), 'veh']], (ctx, it, cam) => ctx.field.sock(ctx.gfx, it.d, cam), SOCK_K);
small(SIGNS, (W) => [[W.airfield?.signs, 'std']]);
small(BOARD, (W) => [[nameBoard(W), 'std']]);
small(FENCE, (W) => [[groundMesh(W, 'perimeter fence'), 'mask']]);

