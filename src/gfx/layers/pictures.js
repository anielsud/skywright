// Pictures drawn by the render core in New mode (#642 H1): the Vehicles window's vehicle pictures (thumbs.js) and the part
// palette's pictures the deploy did not bake (hangar.js thumbnailDrawer), so that New mode makes no three WebGLRenderer.
//   build side   unchanged: the caller builds the three objects (buildDesign, a part's build) and frames its camera
//   New          this layer, in the hangar and the wind tunnel: one picture at a time, each a frame of the core's own:
//                the vehicle, or the object's meshes, drawn as in the hangar (vehicleShow.js) on
//                the offscreen layer bit, which only this layer's view draws (view 1 leaves it out: coreLoop.js); that view
//                renders once into a target of the picture's size (MSAA), with the picture's own sun in the view's own
//                global slots (0-3: per view); a READBACK in the same frame; the pixels arrive two core frames later and
//                the meshes go. The frame-wide slots (the hemisphere, envLite) are the scene's (the hangar's), as drawn
//                that frame: the picture's ambient (slot 2) makes up the studio's brighter fill.
// requestPicture({ root, built (a vehicle's, in root: built.js), camera, width, height, samples, sun: { dir, color }, ambient, exposure }) -> Promise<{ width,
// height, data (RGBA8, top row first, premultiplied by alpha over a clear of 0) } | null>. main.js draws the hangar's frame
// while one is pending (busy()).
import { registerLayer, BITS } from '../layers.js';
import { PICTURE, Shown, looseIn, vehicleMats } from './vehicleShow.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'pictures': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

export const PICTURES = 'pictures';
const queue = [];
export function requestPicture(job) { return new Promise((resolve) => { queue.push({ ...job, resolve, t0: performance.now() }); }); }
export const picturesBusy = () => queue.length > 0;
export const pictureStats = { made: 0, ms: [], frames: [] };

function targetFor(ctx, w, h, samples) {
  const T = ctx.T, g = ctx.gfx;
  if (T && T.w === w && T.h === h && T.s === samples) return T;
  if (T) { g.destroyView(T.view); g.destroyTarget(T.target); g.destroyTexture(T.color); g.destroyTexture(T.depth); }
  const color = g.createTexture({ width: w, height: h, format: 'rgba8', target: true }), depth = g.createTexture({ width: w, height: h, format: 'depth24', target: true });
  const target = g.createTarget({ color, depth, samples }), view = g.createView({ target });
  g.viewLayers(BITS.offscreen, view);
  return (ctx.T = { w, h, s: samples, color, depth, target, view });
}

registerLayer({
  id: PICTURES, views: ['hangar', 'tunnel'], bits: BITS.offscreen,
  async create(ctx) { const M = await vehicleMats(ctx); ctx.veh = new Shown(ctx, M, { room: PICTURE }); ctx.rest = Object.create(ctx, { pen: { value: null, writable: true } }); ctx.loose = new Shown(ctx.rest, M, { room: PICTURE, pics: ctx.veh.pics }); ctx.job = null; }, /* (loose: what stands round it, a stand; or all there is, a part) */
  update(ctx) {
    const g = ctx.gfx;
    let J = ctx.job;
    if (J?.pixels !== undefined && !J.dropped) { for (const S of [ctx.veh, ctx.loose]) { S.is(null); S.frame(false, null); } J.dropped = true; } /* (its meshes go: the next picture's are made) */
    if (J?.dropped) {
      ctx.job = null; queue.shift(); const ms = performance.now() - J.t0; pictureStats.made++; pictureStats.ms.push(ms); pictureStats.frames.push(ctx.n - J.n0);
      J.resolve(J.pixels); J = null;
    }
    ctx.n = (ctx.n || 0) + 1;
    if (J && J.pixels === undefined && ctx.n - J.sent > 40) J = null; /* (no answer: a readback lost to a context loss; drawn again) */
    if (J || !queue.length) return;
    J = ctx.job = queue[0]; J.n0 ??= ctx.n; J.dropped = false;
    if (J.pixels !== undefined) return; /* (drawn and read in a layer since disposed: given out next frame) */
    try {
      const T = targetFor(ctx, J.width, J.height, J.samples ?? 4), cam = J.camera, s = J.sun || {}, a = J.ambient ?? 0;
      J.root.updateMatrixWorld(true); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      const B = J.built, L = looseIn(J.root, B); ctx.veh.is(B || null, () => ({ built: B })); ctx.veh.frame(true, cam); ctx.loose.is(L.length ? J.root : null, () => ({ root: J.root, loose: L })); ctx.loose.frame(true, cam);
      g.camera(cam.matrixWorld.elements, cam.projectionMatrix.elements, cam.near, cam.far, T.view);
      g.clear([0, 0, 0, 0], T.view);
      g.globals({ 0: [...(s.dir || [0, 1, 0]), J.exposure ?? 1], 1: [...(s.color || [0, 0, 0]), 0], 2: [0, 0, 0, 0], 3: [0, a, 0, 0] }, T.view);
      g.renderView(T.view, 'once');
      J.sent = ctx.n;
      g.readback(T.target, 0, 0, J.width, J.height).then((r) => { J.pixels = r ? { width: r.width, height: r.height, data: r.data } : null; });
    } catch (e) { console.warn('picture', e); ctx.job = null; queue.shift(); J.resolve(null); }
  },
  dispose(ctx) {
    ctx.rest?.pen?.drop(); ctx.loose?.end(); ctx.veh?.end(); /* (last: its pictures are the other's too) */
    const T = ctx.T, g = ctx.gfx; if (T) { g.destroyView(T.view); g.destroyTarget(T.target); g.destroyTexture(T.color); g.destroyTexture(T.depth); ctx.T = null; }
    ctx.job = null; /* (a picture left half made stays first in the queue: the next scene's layer draws it again, or gives out its pixels) */
  },
});
