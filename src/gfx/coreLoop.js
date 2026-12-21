// The render core inside the game (#642 T1): New mode's frame. Loaded by mode.js's core.init by dynamic import, so
// Classic never fetches this, gfx.js or the WebAssembly. Each drawn frame (core.frame) writes the frame's state into
// the core's one packet, in this order, then sends it (sg_frame):
//   1. VIEWPORT, when the canvas's drawing-buffer size changed (the game's resolution scale is in that size: the
//      stand-in renderer sets canvas.width/height from setSize x setPixelRatio, as three does);
//   2. CAMERA: three's camera as the game left it this frame: worldFromCamera = camera.matrixWorld, projection =
//      camera.projectionMatrix (OpenGL clip conventions, as three builds it), with the camera's own near and far
//      (main.js fitNearPlane changes them per frame). The game has no floating origin: positions are world metres,
//      and the core takes the camera in f64;
//   3. CLEAR: the scene's background colour, else its fog colour (the sky's colour in a flight), sRGB-encoded as three
//      writes it to the canvas (the core writes the clear as given);
//   4. each live layer's per-frame records (layers.js: update hooks);
// and keeps the core's stats for flight_perf.
// Frames the core will not draw (G1): the core's frame policy (gfx/core/frame_policy.inl: its own fences at depth 2, with
// a time escape) is asked first (gfx.ready(), which the sg_frame after it keeps to); on a page frame it will not draw,
// the layers' update hooks are not run (they only prepare drawing: transforms, visibility, parameters, each catching up
// from the game's state on the next drawn frame), only their stream hooks (uploads on a budget) and the packet the game
// queued since. skipUndrawn = false runs every update anyway (a measurement: how much the skip saves).
import { createGfx } from './gfx.js';
import { Layers, BITS, WARM_MANIFEST } from './layers.js';
import './layers/index.js'; // (the layers' draw sides register themselves)
import { requestPicture, picturesBusy } from './layers/pictures.js';

export async function startCore(canvas, { antialias = true, onDead = null } = {}) {
  const errors = [];
  const gfx = await createGfx(canvas, { antialias, onDead, onError: (e) => { errors.push(e); console.warn(`render core: ${e.code} op 0x${e.op.toString(16)} #${e.record}: ${e.message}`); } });
  /* (the view draws every layer bit. The vendored core counts with a view mask of 0xFF but leaves Filament's View at
     its default, bit 1 only, until a VIEW_LAYERS record: without this, a drawable on any other bit is counted in the
     stats and never drawn. Harmless once the core sets the mask at create) */
  gfx.viewLayers(0xff & ~(BITS.offscreen | BITS.offscreenHigh)); /* (every bit but the offscreen passes': layers.js BITS) */
  const loop = new CoreLoop(canvas, gfx);
  loop.layers.antialias = !!antialias; /* (#642 Medium 2: Smooth edges: FXAA where post-processing is on, quality.js POST) */
  /* (#642 D1: the warm-up's manifest, tools/gfx/warm_manifest.mjs: without it every layer goes by the compatibility path) */
  loop.layers.manifest = await fetch(WARM_MANIFEST).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!loop.layers.manifest) console.warn('render core: no warm-up manifest (assets/gfx/materials/warm.json): outputs are warmed as layers obtain them');
  return loop;
}

const sRGB = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export class CoreLoop {
  constructor(canvas, gfx) {
    this.canvas = canvas; this.gfx = gfx; this.w = 0; this.h = 0; this.frames = 0;
    this.clear = [0, 0, 0, 1];
    this.layers = new Layers(gfx);
    this.skipUndrawn = true; this.undrawn = 0; /* (page frames the core was not going to draw, since the page loaded) */
  }

  // a picture drawn by the core (layers/pictures.js: the Vehicles window's and the part palette's, #642 H1)
  picture(job) { return requestPicture(job); }
  picturesBusy() { return picturesBusy(); }

  frame(camera, globals = {}) {
    const g = this.gfx, c = this.canvas;
    if (g.dead) return g.stats(); /* (a dead core: nothing is sent again, the layers are not run; mode.js reacts) */
    const draw = !this.skipUndrawn || g.ready(); if (!draw) this.undrawn++;
    if (c.width !== this.w || c.height !== this.h) { this.w = c.width; this.h = c.height; g.viewport(this.w, this.h); }
    if (camera) g.camera(camera.matrixWorld.elements, camera.projectionMatrix.elements, camera.near, camera.far);
    const bg = globals.background?.isColor ? globals.background : globals.fog?.color ?? null;
    if (bg) { this.clear[0] = sRGB(bg.r); this.clear[1] = sRGB(bg.g); this.clear[2] = sRGB(bg.b); this.clear[3] = 1; }
    else this.clear.fill(0, 0, 3);
    g.clear(this.clear);
    this.layers.frame(camera, globals, draw);
    g.frame(); this.frames++;
    return g.stats();
  }
}
