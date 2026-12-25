// A vehicle on the screen: the page's side of kern/build/show.h, which makes, changes and drops all that a vehicle is drawn with, in the works, from the works'
// own lists of it. What is left here: its pictures given to the renderer by number, and once a frame where it is, the light on it, and how its loose pieces stand.
//   Show              one vehicle (built.js Built), or a few of the page's own meshes without one (a stand), in one layer; made for it, dropped with it
//   Shown             the one a layer has now: made when there's another vehicle, its pictures handed on to the next that wears them
//   F.ac.root         the player's vehicle in flight (the layer; the hangar's, the tunnel's, the peers' and the pictures' are theirs)
// How a vehicle is drawn, and why: src/gfx/layers/notes/vehicle.md.
import * as THREE from 'three';
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { Pen } from '../pen.js';
import { MATS } from '../matNames.js';
import { rendererStub } from '../canvasSize.js';
import { put, attr, dropWorks, holdWorks } from '../../worksK.js';
import { shop } from '../../built.js';
import { CABIN } from '../../cabinLight.js';
import { LIVERIES, compile } from '../../liveries.js';
import { SOLO } from '../../solo.js';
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
const NEAREST = SAMPLER.make({ min: 'nearest', mag: 'nearest' }), FLIPV = new THREE.Matrix3().fromArray([1, 0, 0, 0, -1, 0, 0, 1, 1]), MORE = 1, ASKS = 2; // (FLIPV: u, 1 - v)
const _m = new THREE.Matrix4(), _w = new THREE.Vector3();

// ---------------- its pictures ----------------
const wrap = (w) => (w === THREE.RepeatWrapping ? 'repeat' : w === THREE.MirroredRepeatWrapping ? 'mirror' : 'clamp');
const MIN = { [THREE.NearestFilter]: 'nearest', [THREE.LinearFilter]: 'linear', [THREE.NearestMipmapNearestFilter]: 'nearestMipNearest', [THREE.LinearMipmapNearestFilter]: 'linearMipNearest', [THREE.NearestMipmapLinearFilter]: 'nearestMipLinear', [THREE.LinearMipmapLinearFilter]: 'linearMipLinear' };
const isData = (t) => t.isDataTexture || !!t.image?.data, mipped = (t) => t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter, there = (t) => t?.image?.width > 0, flipped = (t) => t.flipY && !isData(t);
const samplerOf = (t) => SAMPLER.make({ min: mipped(t) || isData(t) ? MIN[t.minFilter] || 'linear' : t.minFilter === THREE.NearestFilter ? 'nearest' : 'linear', mag: t.magFilter === THREE.NearestFilter ? 'nearest' : 'linear', wrapS: wrap(t.wrapS), wrapT: wrap(t.wrapT), anisotropy: Math.min(2, t.anisotropy || 1) });
// where it lies on what wears it, its rows as the renderer has them
const layOf = (t) => { if (t.matrixAutoUpdate) t.updateMatrix(); const m = new THREE.Matrix3().fromArray(t.matrix.elements); return (flipped(t) ? m.premultiply(FLIPV) : m).elements; };
const scr = globalThis.document?.createElement('canvas'), scrG = scr?.getContext('2d');
// a layer's pictures in the renderer, one each however many vehicles wear it: { id, ver, uses }
export class Pictures {
  constructor(ctx) { this.ctx = ctx; this.of = new Map(); this.dark = ctx.texture({ width: 1, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(this.dark, new Float32Array(4), { width: 1, height: 1 }); } // (dark: one still on its way)
  take(t) {
    let e = this.of.get(t); if (!e) { const { ctx } = this, g = ctx.gfx, im = t.image, d = im.data, srgb = t.colorSpace === THREE.SRGBColorSpace, float = d instanceof Float32Array, levels = mipped(t) && !float ? Math.floor(Math.log2(Math.max(im.width, im.height))) + 1 : 1;
      if (d && (t.format !== THREE.RGBAFormat || !(float || d instanceof Uint8Array || d instanceof Uint8ClampedArray))) throw new Error(`vehicle: a picture of format ${t.format}`);
      const id = ctx.texture({ width: im.width, height: im.height, format: float ? 'rgba32f' : srgb ? 'srgba8' : 'rgba8', levels, ...(d ? {} : { webUpload: true }) });
      if (d) g.textureData(id, float ? d : new Uint8Array(d.buffer, d.byteOffset, d.byteLength), { width: im.width, height: im.height }); else { g.flush(); /* (the renderer has made it before its name there is asked for) */ g.uploadImage(id, im); } if (levels > 1) g.generateMipmaps(id);
      this.of.set(t, (e = { id, ver: t.version, uses: 0 })); if (t.userData.rects) t.userData.rects.length = 0; } e.uses++; return e.id;
  }
  // drawn on since (a panel's screens): those parts of it again (userData.rects), or all of it
  again(t) {
    const e = this.of.get(t); if (!e || e.ver === t.version) return; e.ver = t.version; const g = this.ctx.gfx, im = t.image, W = im.width, H = im.height, d = im.data; if (d) { g.textureData(e.id, d instanceof Float32Array ? d : new Uint8Array(d.buffer, d.byteOffset, d.byteLength), { width: W, height: H }); return; }
    const R = t.userData.rects; for (const [x, y, w, h] of R?.length ? R.splice(0) : [[0, 0, W, H]]) { if (!x && !y && w === W && h === H) { g.uploadImage(e.id, im); continue; } if (scr.width !== w || scr.height !== h) { scr.width = w; scr.height = h; } else scrG.clearRect(0, 0, w, h); /* (a canvas of just that part: some browsers take part of one wrongly) */
      scrG.drawImage(im, x, y, w, h, 0, 0, w, h); g.uploadImage(e.id, scr, { x, y, width: w, height: h }); } if (mipped(t) && (W > 1 || H > 1)) g.generateMipmaps(e.id);
  }
  leave(t) { const e = this.of.get(t); if (e) e.uses--; }
  // how picture t is worn (kern/build/coats.h picture): its texture (a dark one till it has come), how it's read, whether its rows are the other way up, whether it changes nothing, where it lies
  worn(t) { const in_ = there(t); return [in_ ? this.take(t) : this.dark, in_ ? samplerOf(t) : NEAREST, t && flipped(t) ? 1 : 0, t?.userData.neutral ? 1 : 0, Float64Array.from(t ? layOf(t) : [1, 0, 0, 0, 1, 0, 0, 0, 1])]; }
  // those nothing wears now, gone
  sweep() { const own = this.ctx.own.texture; for (const [t, e] of this.of) if (e.uses <= 0) { this.of.delete(t); this.ctx.gfx.destroyTexture(e.id); const k = own.indexOf(e.id); if (k >= 0) own.splice(k, 1); } }
}

// ---------------- one vehicle ----------------
const wide = (a, w, T = Float32Array) => { if (!a) return null; if (a.array instanceof T && a.itemSize === w && !a.isInterleavedBufferAttribute) return a; const F = new T(a.count * w); for (let i = 0; i < a.count; i++) for (let c = 0; c < w; c++) F[i * w + c] = a.getComponent(i, c); return F; };
export class Show {
  // M: the layer's materials ({ name: id }, loaded); pics: its Pictures; built: a vehicle, or null: only `loose`, the page's own meshes; room: FLIGHT...; key: a spot light laid into its paint (12 numbers, layers/hangar.js); lamps: navLights.js's points; fine: its cabins have their finish
  constructor(ctx, M, pics, { built = null, loose = [], room = FLIGHT, key = null, lamps = null, fine = false, root = null }) {
    this.ctx = ctx; this.pics = pics; this.built = built; const S = (this.shop = built ? built.shop : shop()), E = (this.E = S.E); this.V = built ? built.V : (this.bare = S.vehicle()); holdWorks(E); this.heat = built?.heat || null; this.wears = new Map(); this.late = new Map(); this.ms = 0; this.uploads = 0; this.rows = []; this.root = root; this.hung = new Set(); this.scheme = null;
    this.p = E.showNew(this.V, room, this.heat && room === FLIGHT ? 1 : 0, fine ? 1 : 0) >>> 0; this.z = [E.showSize(0), E.showSize(1)]; this.pen = new Pen(ctx, E, this.p, ctx.caster); this.pen.mats(M); if (key) { E.areset(); E.showKey(this.p, put(E, Float64Array.from(key))); }
    this.rows = (built?.solos || []).map((q) => (q.what === SOLO.HUD ? null : q)); for (const o of loose) this.hang(o); this.lamps = null; if (lamps?.geometry.attributes.position.count) this.lit(lamps);
    const id = built?.design.livery; if (id && LIVERIES[id]) { const L = (this.scheme = compile(id)), art = there(L.art); E.areset(); E.showScheme(this.p, this.wear(L.data), art ? this.wear(L.art) : 0, art ? samplerOf(L.art) : 0, art && flipped(L.art) ? 1 : 0, L.n, put(E, L.data.image.data)); this.bareArt = !art; }
  }
  wear(t, k = -1) { this.wears.set(t, k); return this.pics.take(t); }
  // a mesh of the page's own, drawn with it
  hang(o) {
    const E = this.E, g = o.geometry, A = g.attributes, [d, w] = this.shop.paints.record(o.material); o.updateWorldMatrix(true, false); const M = (this.root ? _m.copy(this.root.matrixWorld).invert() : _m.identity()).multiply(o.matrixWorld).elements; E.areset();
    const L = [wide(A.position, 3), wide(A.normal, 3), wide(A.uv, 2), wide(A.uv1, 2), wide(A.color, 3), null, null, null].map((a) => put(E, a)), ix = g.index; const k = E.showLoose(this.p, put(E, d), put(E, w), A.position.count, ix ? ix.count : 0, ix ? ix.array.BYTES_PER_ELEMENT : 0, put(E, Uint32Array.from(L)), put(E, ix), put(E, Float64Array.from(M))); this.rows[k] = { mesh: o }; this.hung.add(o);
  }
  lit(pts) {
    const E = this.E, A = pts.geometry.attributes, n = A.position.count, lam = new Float32Array(n * 8), col = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) lam[i * 8 + k] = A.lamp.getComponent(i, k); for (let k = 0; k < 3; k++) { lam[i * 8 + 4 + k] = A.dir.getComponent(i, k); col[i * 4 + k] = A.color.getComponent(i, k); } col[i * 4 + 3] = A.on.getX(i); }
    E.areset(); E.showLamps(this.p, n, put(E, A.position), put(E, col), put(E, lam)); this.lamps = pts; this.lampVer = A.on.version;
  }
  // picture k (paints.js): given, or a dark one till it has come
  give(k) { const E = this.E, t = this.shop.paints.pics[k], in_ = there(t), id = in_ ? this.wear(t, k) : this.pics.dark; if (in_) this.late.delete(k); else if (t) this.late.set(k, t); E.showPicture(this.p, k, id, in_ ? samplerOf(t) : NEAREST, in_ && flipped(t) ? 1 : 0, t?.userData.neutral ? 1 : 0, put(E, Float64Array.from(in_ ? layOf(t) : [1, 0, 0, 0, 1, 0, 0, 0, 1]))); }
  // the frame's numbers (show.h Seen), in the works' room
  seen(on, camera, W, send) {
    const E = this.E, B = this.built, H = this.heat, C = B?.craft, folds = B ? B.folds() : [], at = E.aalloc(this.z[0] + 16) >>> 0, D = new Float64Array(56), F = folds.flat(), n = this.rows.length, z = this.z[1], Q = new Float64Array(n * z), L = this.lamps;
    this.rows.forEach((q, k) => { if (!q) return; const o = k * z; if (q.mesh) { const m = q.mesh, c = m.material.color; Q.set(m.matrixWorld.elements, o); Q[o + 16] = shown(m) ? 2 : 0; Q[o + 17] = c.r; Q[o + 18] = c.g; Q[o + 19] = c.b; Q[o + 20] = m.material.opacity; } else { Q.set(q.matrix.elements, o); Q[o + 16] = q.visible ? 1 : 0; Q.set(q.colour, o + 17); Q[o + 20] = q.clear; } });
    D.set(W); if (camera) { D.set(_w.setFromMatrixPosition(camera.matrixWorld).toArray(), 16); const h = globalThis.document?.getElementById('c')?.height || 0; D[19] = camera.isPerspectiveCamera && h ? (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom || 1) / h : 0; } /* (a pixel's size a metre off) */
    D.set([...CABIN.uCabinSunDir.value.toArray(), CABIN.uCabinSunBake.value, CABIN.uCabinNight.value], 20); if (H) D.set([...H.fwd.value.toArray(), H.len.value, ...H.axis.value.toArray(), H.c.value, ...H.nose.value.toArray(), H.amb.value], 25);
    const T = C && send ? put(E, C.table()) : 0, lampOn = L && L.geometry.attributes.on.version !== this.lampVer ? put(E, L.geometry.attributes.on) : 0, f = put(E, Float64Array.from(F)), s = put(E, Q), LU = new Float64Array(23); tickFx(null, this.ctx.scene); LU.set([PLANE_FX.navTime.value, PLANE_FX.navNight.value], 21); if (L) { const U = L.material.uniforms; LU.set([U.time.value, U.night.value, U.vpH.value, U.pr.value, U.fogK.value]); LU.set(L.matrixWorld.elements, 5); this.lampVer = L.geometry.attributes.on.version; }
    const b = E.memory.buffer, lampShown = !!L && shown(L); new Float64Array(b, at, 37).set(D.subarray(0, 37)); new Int32Array(b, at + 296, 6).set([on ? 1 : 0, H ? 1 : 0, T ? 1 : 0, folds.length, n, lampShown ? 1 : 0]); new Uint32Array(b, at + 320, 4).set([T, f, s, lampOn]); new Float64Array(b, at + 336, 23).set(LU); return at;
  }
  // a frame of it: on: to be drawn at all; root: where it is (a vehicle's own root unless said)
  frame(on, camera) {
    const B = this.built; if (B && !B.V) return; if (B?.hung?.some((h) => !this.hung.has(h.mesh))) { this.stale = true; } const t0 = performance.now(), E = this.E, p = this.p, root = B ? B.root : this.root, C = B?.craft; root.updateWorldMatrix(true, false); root.updateMatrixWorld(true); if (this.lamps) this.lamps.onBeforeRender(rendererStub(), this.ctx.scene, camera, this.lamps.geometry, this.lamps.material, null);
    for (const [t] of this.wears) if (t.version !== this.pics.of.get(t)?.ver) this.pics.again(t); if (this.bareArt && there(this.scheme.art) && this.scheme.art.image) this.stale = true; /* (its scheme's pictures are in: made again with them) */
    let send = !!C && (C !== this.craft || C.changed); this.craft = C; if (send) this.uploads++; on = on && shown(root);
    for (let k = 0; k < 4096; k++) { E.penBegin(p); for (const [i, t] of this.late) if (there(t)) this.give(i); const r = E.showFrame(p, this.seen(on, camera, root.matrixWorld.elements, send)); let L = null; if (r === ASKS) { const a = E.showAsks(p) >>> 0, [n] = new Int32Array(E.memory.buffer, a, 1); L = new Int32Array(E.memory.buffer, a + 4, n).slice(); }
      this.pen.send(); if (L) { E.areset(); for (const i of L) this.give(i); continue; } send = false; if (r !== MORE) break; }
    this.ms += performance.now() - t0;
  }
  get counts() { const E = this.E; E.areset(); const p = E.showCounts(this.p) >>> 0, [tris, lean, whole, verts, things, left, rows] = new Int32Array(E.memory.buffer, p, 7); return { tris, lean, whole, verts, things, left, rows }; }
  // done with: all of it out of the renderer (keep: the layer's being let go, its pen is dropped for it)
  end(keep = false) { if (!this.p) return; if (!keep) { this.pen.drop(); if (this.ctx.pen === this.pen) this.ctx.pen = null; } for (const [t] of this.wears) this.pics.leave(t); this.wears.clear(); this.E.showFree(this.p); this.p = 0; if (this.bare) this.shop.end(this.bare); dropWorks(this.E); }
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
  end() { this.now?.end(true); this.now = null; }
  get stats() { const n = this.now; return { builds: this.builds, frames: this.frames, msPerFrame: n ? n.ms / Math.max(1, this.frames) : 0, uploads: n?.uploads || 0, drawables: n?.pen.drawables || 0, meshes: n?.pen.meshes || 0, pictures: this.pics.of.size, solo: n?.rows.filter(Boolean).length || 0, ...(n ? n.counts : {}) }; }
}
// the page's own meshes under a root, drawn by themselves (a stand, a part): not a vehicle's, nor its people, nor what another layer draws
export const looseIn = (root, built = null) => { const out = []; const walk = (o) => { if (built && o === built.root) return; if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && (o.material.isMeshStandardMaterial || o.material.isMeshBasicMaterial) && o.geometry.attributes.position?.count && o.geometry.index?.count !== 0) out.push(o); o.children.forEach(walk); }; walk(root); return out; };
export const hungOn = (built) => (built.hung || []).map((h) => h.mesh);

// ---------------- the player's ----------------
/* the warm-up (src/gfx/LAYERS.md "Warm-up"): veh:<output> for each this vehicle can be drawn with (show.h showMats). No vehicle yet: no facts, every one warmed.
   Also what kind it is: air (wings, a rotor, jets or rockets: it can climb to space and dive past Mach 0.86), hud, streaks, boatfx, beams, spot */
registerFacts((G, add) => {
  const F = G.flight, ac = F?.ac; if (!ac?.root) return; const parts = ac.parts || [], eng = (k) => parts.some((p) => p.d?.engine?.type === k), B = ac.built;
  add('air', ac.isHeli || ac.isRocket || eng('jet') || eng('rocket') || parts.some((p) => p.d?.cat === 'wing') || !(ac.isCar || ac.isBoat || ac.isBike)); add('hud', B?.solos.some((q) => q.what === SOLO.HUD)); add('streaks', F.streaks); add('boatfx', F.boatFx); add('beams', F.nav?.beams?.length > 0); add('spot', F.nav?.spot);
  if (!B?.V) return; const E = B.shop.E, on = new Set(), fine = FINE_TIERS.includes(G.tier ?? F.world?.qName); for (const f of fine ? [0, 1] : [0]) { E.areset(); const p = E.showMats(B.V, B.heat ? 1 : 0, f, LIVERIES[B.design.livery] ? compile(B.design.livery).n : 0) >>> 0, n = new Int32Array(E.memory.buffer, p, 1)[0]; for (const k of new Int32Array(E.memory.buffer, p + 4, n)) on.add(MATS[k]); }
  if (B.hung?.length) on.add('vehicle_low_add_l0'); if (ac.hasRetract) { on.add('vehicle_low_clip_l0'); on.add('vehicle_low_clip'); } for (const k of [...WHOLE, ...LEAN, FINE, HEAT]) add('veh:' + k, on.has(k));
});
export const ID = 'F.ac.root';
registerLayer({
  id: ID, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.flight) throw new Error('no flight'); const fine = FINE_TIERS.includes(ctx.flight.world?.qName); ctx.veh = new Shown(ctx, await vehicleMats(ctx, { heat: true, fine }), { fine }); },
  update(ctx, { camera }) { const F = ctx.flight, B = F?.ac?.built; ctx.veh.is(B?.V ? B : null, () => ({ built: B, loose: hungOn(B), lamps: F.nav?.root === F.ac.root ? F.nav.points : null })); ctx.veh.frame(ctx.on, camera); },
  dispose(ctx) { ctx.veh?.end(); },
});
// what the layer holds and costs (tools)
export const vehicleStats = (layers) => layers?.live?.get(ID)?.ctx.veh?.stats || null;
