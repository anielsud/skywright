// A vehicle on the screen: the page's side of kern/build/show.h, which makes, changes and drops all that a vehicle is drawn with, in the works, from the works'
// own lists of it; where it is, how its loose pieces stand and what has become of it, it reads where the game's module has them (kern/vessel.h). What is left here: its pictures given to the renderer by number, and once a frame the view and the light on it.
//   Show              one vehicle (built.js Built), or a few of the page's own meshes without one (a stand), in one layer; made for it, dropped with it
//   Shown             the one a layer has now: made when there's another vehicle, its pictures handed on to the next that wears them
//   F.ac.root         the player's vehicle in flight (the layer; the hangar's, the tunnel's, the peers' and the pictures' are theirs)
// How a vehicle is drawn, and why: src/gfx/layers/notes/vehicle.md.
import * as THREE from 'three';
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { mipped, there } from '../wornPicture.js';
import { Pen } from '../pen.js';
import { MATS } from '../matNames.js';
import { put, dropWorks, holdWorks } from '../../worksK.js';
import { shop } from '../../built.js';
import { Vessel } from '../../vesselK.js';
import { CABIN } from '../../cabinLight.js';
import { LIVERIES, compile } from '../../liveries.js';
import { SOLO } from '../../solo.js';
import { NAV_U, lampLight } from '../../navLights.js';
import { shown } from '../../place.js';
import { PLANE_FX, tickFx } from '../../planeMaterials.js';

// what it can be drawn with (gfx/materials): the whole program, by what it has to do; the lean ones; where a cabin has its finish (FINE_TIERS), and past Mach 1
const WHOLE = ['vehicle_low', 'vehicle_low_blend', 'vehicle_low_a', 'vehicle_low_clip', 'vehicle_lamp_low', 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0'];
const LEAN = ['px', 'cc', 'skin', 'grime', 'e1', 'e2', 'e3', 'glass', 'rmap', 'decal', 'unlit', 'skin_r', 'skin_w', 'grime_w', 'e1_w', 'e2_w', 'e3_w'].map((k) => 'vehicle_lean_' + k), FINE = 'vehicle_low_fin', HEAT = 'vehicle_lean_heat';
export const FINE_TIERS = ['high', 'ultra'];
export const OUTPUTS = {
  'F.ac.root': [{ output: 'vehicle_low', needs: ['veh:vehicle_low'] }, { output: 'vehicle_low_blend', needs: ['veh:vehicle_low_blend'] }, { output: 'vehicle_low_a', needs: ['veh:vehicle_low_a'] }, { output: 'vehicle_low_clip', needs: ['veh:vehicle_low_clip'] }, { output: 'vehicle_lamp_low', needs: ['veh:vehicle_lamp_low'] },
    { output: 'vehicle_low_l0', needs: ['veh:vehicle_low_l0'] }, { output: 'vehicle_low_fin', needs: ['veh:vehicle_low_fin'] }, { output: 'vehicle_low_l8', needs: ['veh:vehicle_low_l8'] }, { output: 'vehicle_low_blend_l0', needs: ['veh:vehicle_low_blend_l0'] },
    { output: 'vehicle_low_clip_l0', needs: ['veh:vehicle_low_clip_l0'] }, { output: 'vehicle_low_add_l0', needs: ['veh:vehicle_low_add_l0'] }, { output: 'vehicle_lean_px', needs: ['veh:vehicle_lean_px'] }, { output: 'vehicle_lean_cc', needs: ['veh:vehicle_lean_cc'] },
    { output: 'vehicle_lean_skin', needs: ['veh:vehicle_lean_skin'] }, { output: 'vehicle_lean_grime', needs: ['veh:vehicle_lean_grime'] }, { output: 'vehicle_lean_e1', needs: ['veh:vehicle_lean_e1'] }, { output: 'vehicle_lean_e2', needs: ['veh:vehicle_lean_e2'] },
    { output: 'vehicle_lean_e3', needs: ['veh:vehicle_lean_e3'] }, { output: 'vehicle_lean_glass', needs: ['veh:vehicle_lean_glass'] }, { output: 'vehicle_lean_rmap', needs: ['veh:vehicle_lean_rmap'] }, { output: 'vehicle_lean_decal', needs: ['veh:vehicle_lean_decal'] },
    { output: 'vehicle_lean_heat', needs: ['veh:vehicle_lean_heat'] }, { output: 'vehicle_lean_unlit', needs: ['veh:vehicle_lean_unlit'] }, { output: 'vehicle_lean_skin_r', needs: ['veh:vehicle_lean_skin_r'] }, { output: 'vehicle_lean_skin_w', needs: ['veh:vehicle_lean_skin_w'] },
    { output: 'vehicle_lean_grime_w', needs: ['veh:vehicle_lean_grime_w'] }, { output: 'vehicle_lean_e1_w', needs: ['veh:vehicle_lean_e1_w'] }, { output: 'vehicle_lean_e2_w', needs: ['veh:vehicle_lean_e2_w'] }, { output: 'vehicle_lean_e3_w', needs: ['veh:vehicle_lean_e3_w'] }]
};

export const FLIGHT = 0, BUILDER = 1, PICTURE = 2; // (whose it is: the builder's has its paints baked a few lots a frame, so an edit shows at once; a picture's all at once)
const MORE = 1, ASKS = 2;
const _m = new THREE.Matrix4();

// ---------------- its pictures ----------------
// a layer's pictures in the renderer (kern/build/album.h, which makes each one's texture), one each however many vehicles wear it; here what goes into them: a file's image, a panel's screens, letters
class Album {
  constructor(ctx, E) { this.ctx = ctx; this.E = E; this.p = E.albumNew() >>> 0; this.pen = new Pen(Object.create(ctx, { pen: { value: null, writable: true } }), E, this.p, null); this.of = new Map(); this.shows = 0; holdWorks(E); } // (of: a picture -> its texture, and its version there; shows: how many vehicles use it)
  put(k, t) {
    const { E, ctx: { gfx: g } } = this, im = t.image; E.penBegin(this.p); const id = E.albumRoom(this.p, k, im.width, im.height) >>> 0; this.pen.send(); if (!id) return; this.of.set(t, { id, k, ver: t.version }); const d = im.data; /* (looked at now: a memory may have grown) */
    if (d) g.textureData(id, new Uint8Array(d.buffer, d.byteOffset, d.byteLength), { width: im.width, height: im.height }); else { g.flush(); /* (the renderer has made it before its name there is asked for) */ g.uploadImage(id, im); } if (mipped(t) && Math.max(im.width, im.height) > 1) g.generateMipmaps(id); if (t.userData.rects) t.userData.rects.length = 0;
  }
  // drawn on since (a panel's screens): those parts of it again (userData.rects), or all of it
  again(t) {
    const e = this.of.get(t); if (!e || e.ver === t.version) return; e.ver = t.version; const g = this.ctx.gfx, im = t.image, W = im.width, H = im.height, d = im.data; if (d) { const B = new Uint8Array(d.buffer, d.byteOffset, d.byteLength), Z = t.userData.rects; if (Z?.length) for (const [, y, , h] of Z.splice(0)) g.textureData(e.id, B.subarray(y * W * 4, (y + h) * W * 4), { y, width: W, height: h }); /* (whole rows) */ else g.textureData(e.id, B, { width: W, height: H }); }
    else g.uploadImage(e.id, im); if (mipped(t) && (W > 1 || H > 1)) g.generateMipmaps(e.id);
  }
  sweep() { const E = this.E; E.penBegin(this.p); const n = E.albumSweep(this.p); for (const [t, e] of this.of) if (!E.albumHas(this.p, e.k)) this.of.delete(t); this.pen.send(); return n; } // (those nothing wears now, gone; -> how many are left)
  end() { this.pen.drop(); this.E.albumFree(this.p); this.p = 0; dropWorks(this.E); }
}
// one a works (they fill up and another takes over)
export class Pictures {
  constructor(ctx) { this.ctx = ctx; this.L = new Map(); }
  in(E) { let A = this.L.get(E); if (!A) this.L.set(E, (A = new Album(this.ctx, E))); return A; }
  sweep() { for (const [k, A] of this.L) if (!A.sweep() && !A.shows) { A.end(); this.L.delete(k); } }
  get of() { return new Map([...this.L.values()].flatMap((A) => [...A.of])); }
  end() { for (const A of this.L.values()) A.end(); this.L.clear(); }
}

// ---------------- one vehicle ----------------
const wide = (a, w, T = Float32Array) => { if (!a) return null; if (a.array instanceof T && a.itemSize === w && !a.isInterleavedBufferAttribute) return a; const F = new T(a.count * w); for (let i = 0; i < a.count; i++) for (let c = 0; c < w; c++) F[i * w + c] = a.getComponent(i, c); return F; };
export class Show {
  // M: the layer's materials ({ name: id }, loaded); pics: its Pictures; built: a vehicle, or null: only `loose`, the page's own meshes; room: FLIGHT...; key: a spot light laid into its paint (12 numbers, layers/hangar.js); lamps: a NavLights; fine: its cabins have their finish
  constructor(ctx, M, pics, { built = null, loose = [], room = FLIGHT, key = null, lamps = null, fine = false, root = null }) {
    this.ctx = ctx; this.built = built; const S = (this.shop = built ? built.shop : shop()), E = (this.E = S.E); this.V = built ? built.V : (this.bare = S.vehicle()); holdWorks(E); this.pics = pics.in(E); this.pics.shows++; this.late = new Map(); /* (late: pictures on their way) */ this.moves = [...(built?.panels || [])].map((p) => p.tex); this.ms = 0; this.root = root; this.hangs = built?.hangs; this.scheme = null; this.own = built ? null : new Vessel(null, null); /* (the page's own meshes: a vehicle of nothing else) */ this.loose = [];
    this.p = E.showNew(this.V, this.pics.p, room, built?.heat && room === FLIGHT ? 1 : 0, fine ? 1 : 0) >>> 0; this.pen = new Pen(ctx, E, this.p, ctx.caster); this.pen.mats(M); if (key) { E.areset(); E.showKey(this.p, put(E, Float64Array.from(key))); }
    for (const o of loose) this.hang(o); this.lamps = null; if (lamps?.n) this.lit(lamps);
    const id = built?.design.livery; if (id && LIVERIES[id]) { const L = compile(id), art = L.art?.image?.data ? 0 : S.paints.picture(L.art); /* (none: a texel) */ E.areset(); E.showScheme(this.p, art, L.n, put(E, L.data.image.data)); }
  }
  // a mesh of the page's own, drawn with it
  hang(o) {
    const E = this.E, g = o.geometry, A = g.attributes, [d, w] = this.shop.paints.record(o.material); o.updateWorldMatrix(true, false); const M = (this.root ? _m.copy(this.root.matrixWorld).invert() : _m.identity()).multiply(o.matrixWorld).elements; E.areset();
    const L = [wide(A.position, 3), wide(A.normal, 3), wide(A.uv, 2), wide(A.uv1, 2), wide(A.color, 3), null, null, null].map((a) => put(E, a)), ix = g.index; E.showLoose(this.p, put(E, d), put(E, w), A.position.count, ix ? ix.count : 0, ix ? ix.array.BYTES_PER_ELEMENT : 0, put(E, Uint32Array.from(L)), put(E, ix), put(E, Float64Array.from(M))); if (this.own) { this.own.hang(-1, null, [1, 1, 1, 1]); this.loose.push(o); }
  }
  lit(nav) { const E = this.E; E.areset(); E.showLamps(this.p, nav.n, put(E, nav.at), put(E, nav.col), put(E, nav.lam)); this.lamps = nav; }
  // picture k (paints.js) into the album, or a dark one worn till it has come
  give(k) { const t = this.shop.paints.pics[k]; if (there(t)) { this.pics.put(k, t); return true; } if (t) this.late.set(k, t); return false; }
  // a frame of it: on: to be drawn at all. S: the vehicle, all but the view of it said already where the show reads it (kern/build/seen.h Seen)
  frame(on, camera) {
    const B = this.built; if (B && !B.V) return; if (B && B.hangs !== this.hangs) this.stale = true; const t0 = performance.now(), E = this.E, p = this.p, S = B ? B.vessel : this.own, root = B ? B.root : this.root, L = this.lamps; root.updateWorldMatrix(true, false);
    for (const t of this.moves) this.pics.again(t); const came = []; for (const [k, t] of this.late) if (there(t)) { this.pics.put(k, t); this.late.delete(k); came.push(k); }
    if (S.led) S.root(root.matrixWorld); if (B) B.hungSeen(); if (L) { lampLight(this.ctx.scene); if (S.lit !== L.litAt || S.lamps !== L.n) S.told(L.litAt, L.n); }
    if (this.own) { root.updateMatrixWorld(true); const Q = S.say; this.loose.forEach((m, k) => { const o = k * 21, c = m.material.color; Q.set(m.matrixWorld.elements, o); Q[o + 16] = shown(m) ? 2 : 0; Q[o + 17] = c.r; Q[o + 18] = c.g; Q[o + 19] = c.b; Q[o + 20] = m.material.opacity; }); }
    tickFx(null, this.ctx.scene); const D = S.see, U = L && NAV_U, e = camera?.matrixWorld.elements, h = globalThis.document?.getElementById('c')?.height || 0, sun = CABIN.uCabinSunDir.value;
    D[0] = e ? e[12] : 0; D[1] = e ? e[13] : 0; D[2] = e ? e[14] : 0; D[3] = camera?.isPerspectiveCamera && h ? (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom || 1) / h : 0; /* (a pixel's size a metre off) */ D[4] = sun.x; D[5] = sun.y; D[6] = sun.z; D[7] = CABIN.uCabinSunBake.value; D[8] = CABIN.uCabinNight.value;
    if (U) { D[9] = U.time.value; D[10] = U.night.value; D[11] = U.vpH.value; D[12] = U.pr.value; D[13] = U.fogK.value; } D[14] = PLANE_FX.navTime.value; D[15] = PLANE_FX.navNight.value; D[16] = on && shown(root) ? 1 : 0;
    for (let k = 0; k < 4096; k++) { E.penBegin(p); for (const i of came.splice(0)) E.showCame(p, i); const r = E.showFrame(p, S.at[0]); let A = null; if (r === ASKS) { const a = E.showAsks(p) >>> 0, [n] = new Int32Array(E.memory.buffer, a, 1); A = new Int32Array(E.memory.buffer, a + 4, n).slice(); }
      this.pen.send(); if (A) { const no = [...A].filter((i) => !this.give(i)); if (no.length) { E.penBegin(p); for (const i of no) E.showLate(p, i); this.pen.send(); } continue; } if (r !== MORE) break; }
    this.ms += performance.now() - t0;
  }
  get counts() { const E = this.E; E.areset(); const p = E.showCounts(this.p) >>> 0, [tris, lean, whole, verts, things, left, rows, sent] = new Int32Array(E.memory.buffer, p, 8); return { tris, lean, whole, verts, things, left, rows, uploads: sent }; }
  // done with: all of it out of the renderer (keep: the layer's being let go, its pen is dropped for it)
  end(keep = false) { if (!this.p) return; if (!keep) { this.pen.drop(); if (this.ctx.pen === this.pen) this.ctx.pen = null; } this.E.showFree(this.p); this.p = 0; this.pics.shows--; this.own?.end(); if (this.bare) this.shop.end(this.bare); dropWorks(this.E); }
}

// ---------------- the one a layer has now ----------------
// heat: it may glow; fine: its cabins have their finish (FINE_TIERS)
export async function vehicleMats(ctx, { heat = false, fine = false } = {}) { const M = {}; for (const n of [...WHOLE, ...LEAN, ...(fine ? [FINE] : []), ...(heat ? [HEAT] : [])]) M[n] = await ctx.material(n); return M; }
export class Shown {
  constructor(ctx, M, how = {}) { this.ctx = ctx; this.M = M; this.how = how; this.pics = how.pics || new Pictures(ctx); this.now = null; this.of = null; this.builds = 0; this.frames = 0; }
  // of: what it is (another one: made again), with how to make it (Show): null: none; loose: those of the page's meshes to draw with it, now
  is(of, how) {
    const n = this.now; if (n && (this.of !== of || n.stale || (n.built && !n.built.V))) { n.end(); this.now = null; } if (of && !this.now) { this.now = new Show(this.ctx, this.M, this.pics, { ...this.how, ...how() }); this.of = of; this.builds++; } if (!of) this.of = null; if (n !== this.now) this.swept = false; return this.now;
  }
  frame(on, camera) { const n = this.now; if (n) { n.frame(on, camera); this.frames++; } if (!this.swept) { this.swept = true; this.pics.sweep(); } } // (the last one's pictures, those this one hasn't taken up)
  end() { this.now?.end(true); this.now = null; if (!this.how.pics) this.pics.end(); }
  get stats() { const n = this.now; return { builds: this.builds, frames: this.frames, msPerFrame: n ? n.ms / Math.max(1, this.frames) : 0, uploads: 0, drawables: n?.pen.drawables || 0, meshes: n?.pen.meshes || 0, pictures: this.pics.of.size, solo: n ? n.loose.length + (n.built?.solos.filter((q) => q.what !== SOLO.HUD).length || 0) : 0, ...(n ? n.counts : {}) }; }
}
// the page's own meshes under a root, drawn by themselves (a stand, a part): not a vehicle's, nor its people, nor what another layer draws
export const looseIn = (root, built = null) => { const out = []; const walk = (o) => { if (built && o === built.root) return; if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && (o.material.isMeshStandardMaterial || o.material.isMeshBasicMaterial) && o.geometry.attributes.position?.count && o.geometry.index?.count !== 0) out.push(o); o.children.forEach(walk); }; walk(root); return out; };
export const hungOn = (built) => built.hung.flatMap((h) => h.all);

// ---------------- the player's ----------------
/* the warm-up (src/gfx/LAYERS.md "Warm-up"): veh:<output> for each this vehicle can be drawn with (show.h showMats). No vehicle yet: no facts, every one warmed.
   Also what kind it is: air (wings, a rotor, jets or rockets: it can climb to space and dive past Mach 0.86), hud, streaks, boatfx, beams, spot */
registerFacts((G, add) => {
  const F = G.flight, ac = F?.ac; if (!ac?.root) return; const parts = ac.parts || [], eng = (k) => parts.some((p) => p.d?.engine?.type === k), B = ac.built;
  add('air', ac.isHeli || ac.isRocket || eng('jet') || eng('rocket') || parts.some((p) => p.d?.cat === 'wing') || !(ac.isCar || ac.isBoat || ac.isBike)); add('hud', B?.solos.some((q) => q.what === SOLO.HUD)); add('streaks', F.streaks); add('boatfx', F.boatFx); add('beams', F.nav?.beams?.length > 0); add('spot', F.nav?.spot);
  if (!B?.V) return; const E = B.shop.E, on = new Set(), fine = FINE_TIERS.includes(G.tier ?? F.world?.qName); for (const f of fine ? [0, 1] : [0]) { E.areset(); const p = E.showMats(B.V, B.heat ? 1 : 0, f, LIVERIES[B.design.livery] ? compile(B.design.livery).n : 0) >>> 0, n = new Int32Array(E.memory.buffer, p, 1)[0]; for (const k of new Int32Array(E.memory.buffer, p + 4, n)) on.add(MATS[k]); }
  if (B.hung.length) on.add('vehicle_low_add_l0'); if (ac.hasRetract) { on.add('vehicle_low_clip_l0'); on.add('vehicle_low_clip'); } for (const k of [...WHOLE, ...LEAN, FINE, HEAT]) add('veh:' + k, on.has(k));
});
export const ID = 'F.ac.root';
registerLayer({
  id: ID, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.flight) throw new Error('no flight'); const fine = FINE_TIERS.includes(ctx.flight.world?.qName); ctx.veh = new Shown(ctx, await vehicleMats(ctx, { heat: true, fine }), { fine }); },
  update(ctx, { camera }) { const F = ctx.flight, B = F?.ac?.built; ctx.veh.is(B?.V ? B : null, () => ({ built: B, loose: hungOn(B), lamps: F.nav?.root === F.ac.root ? F.nav : null })); ctx.veh.frame(ctx.on, camera); },
  dispose(ctx) { ctx.veh?.end(); },
});
// what the layer holds and costs (tools)
export const vehicleStats = (layers) => layers?.live?.get(ID)?.ctx.veh?.stats || null;
