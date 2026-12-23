// The game's renderer (#642): the render core, a C++ core on Filament compiled to wasm. (Until 1.413 three's WebGLRenderer,
// "Classic", could draw the game instead.) No three WebGLRenderer exists (the hangar's pictures are the core's too:
// thumbs.js, hangar.js thumbnailDrawer, layers/pictures.js; the hangar job checks none is made). Everything that reaches
// for "the renderer" gets nullRenderer.js's stand-in, which draws nothing and answers as a renderer with no GPU behind it.
// A core that does not start or dies (no WebGL 2, the wasm not loaded, a trap) is counted (skywright.gfxFails); main.js
// restarts the page, and after FAIL_LIMIT in a row shows a page that says so. A context lost and restored restarts it too.
// Each layer's port to the core adds its drawing behind core.frame below.
import { nullRenderer } from './nullRenderer.js';
import { VERSION } from '../version.js';

export const RENDERER = 'new'; // (what flight_ready and flight_perf say drew the flight: 'classic' in older records)
export const FAIL_LIMIT = 2; // (deaths in a row before the page stops restarting itself, main.js onDead)
/* (the launch record in localStorage, { n: launches in a row in which the core did not start or died, ver: the game version
   they were on }: a new version starts again at 0. Reads and writes never throw) */
const FAILS_KEY = 'skywright.gfxFails';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
export const failsNow = () => { const f = read(FAILS_KEY); return f.ver === VERSION ? f : { n: 0, ver: VERSION }; };

// The stand-in, with the core started on the same canvas
export function makeRenderer(canvas, opts) {
  core.init(canvas, opts);
  return (core.renderer = nullRenderer(canvas)); // (kept: what the game set on it, e.g. toneMappingExposure, layers/frameGlobals.js)
}

// ======== RENDER CORE HOOK ========
// init(canvas, opts): once, before the game makes anything (opts: { antialias }, Settings > Smooth edges).
// frame(camera, globals): once per drawn frame, (the hangar, a flight, the wind tunnel); globals: { scene, background (THREE.Color), fog (THREE.Fog or null), view ('hangar',
//   'flight', 'tunnel'), flight (main.js's F, in a flight), hangar (main.js's Hangar, in the hangar) }.
// init takes the canvas's one WebGL 2 context at once, with exactly the attributes the core asks for
// (gfx/core/core_web.cpp sg_web_create), so main.js's synchronous reads (the GPU's name, the MSAA granted) have it.
// Then it loads the core (coreLoop.js -> gfx.js -> vendor/gfx/skygfx.wasm) by dynamic import. The core's context is that same one (a canvas has one webgl2 context: Emscripten's getContext returns it),
// and nothing here touches its GL state (Filament tracks that state itself). Until the core is up (it loads
// while the game boots) frames draw nothing. Each layer's draw side plugs in through layers.js (src/gfx/LAYERS.md).
// Measurement: stats is the core's SgStats for the last frame (draws, triangles, cpuMs: flight_perf's calls_p50,
// tris_k_p50). HOOK (T1, pacing and GPU time): gpuMs and fence stay null until the core reports GPU time and frame
// fences (gfx/INTERFACE.md section 7, SPEC); main.js's Diag and Pacer read them from here then.
// A dead core (gfx.js: a WebAssembly trap or a failed Filament precondition throws out of a call): from that call on
// nothing is sent to it again and frames draw nothing new; dead holds gfx.js's report ({ message, records, tag, ... })
// and onDead(report) is called once (main.js: the player told, the page restarted, or stopped after too many).
export const CORE_CONTEXT = (antialias) => ({ alpha: false, antialias: !!antialias, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
export const core = {
  gl: null, renderer: null, loop: null, ready: null, failed: null, stats: null, gpuMs: null, fence: null, dead: null, onDead: null, contextRestored: false, onContextRestored: null,
  init(canvas, opts = {}) {
    try { this.gl = canvas.getContext('webgl2', CORE_CONTEXT(opts.antialias)); } catch { this.gl = null; }
    /* (a core that never started, #642 readiness: no context, the module or the wasm not loaded, sg_web_create refused.
       Every frame would draw nothing, the hangar and every flight a blank canvas: a dead core, so main.js's onDead
       handles it as a core that died in play) */
    const noStart = (why) => { this.failed = why; console.error('render core: ' + why); this.died({ message: 'did not start: ' + why, frame: null, sends: 0, records: [], tag: '', at: Date.now() }); return null; };
    if (!this.gl) { this.ready = Promise.resolve(noStart('no WebGL 2 context')); return; }
    this.ready = import('./coreLoop.js').then((m) => m.startCore(canvas, { antialias: !!opts.antialias, onDead: (d) => this.died(d) })).then((loop) => (this.loop = loop))
      .catch((e) => noStart(String(e?.message || e)));
    /* (#642 readiness: a restored context. The core cannot draw again on it (gfx/INTERFACE.md "Context loss"): Filament's
       GL objects died with the old context. Lost and not restored, the page shows the browser's blank canvas; restored, the core stays frozen, so onContextRestored (main.js) starts the game again) */
    /* (lost and not back within 5 s of the page being looked at: the same new start, or the canvas stays blank for good) */
    canvas.addEventListener('webglcontextlost', () => { let t = 0; const id = setInterval(() => { if (this.dead || this.contextRestored) return clearInterval(id); if (document.hidden) t = 0; else if (++t >= 10) { clearInterval(id); this.contextRestored = true; try { this.onContextRestored?.(); } catch (e) { console.error('render core onContextRestored', e); } } }, 500); }, false);
    canvas.addEventListener('webglcontextrestored', () => { if (!this.dead) { this.contextRestored = true; try { this.onContextRestored?.(); } catch (e) { console.error('render core onContextRestored', e); } } }, false);
  },
  frame(camera, globals) {
    // (the world matrices of what moves brought up to date: the core needs them, and game code reads them after a frame.
    // A flight's scene is a Stage, place.js; the hangar's and the wind tunnel's are three.js scenes)
    const scene = globals?.scene;
    if (scene) scene.isPlace ? scene.update() : scene.updateMatrixWorld();
    if (camera && camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    if (this.loop) this.stats = this.loop.frame(camera, globals);
  },
  // a picture of a three object drawn by the core, offscreen (layers/pictures.js: thumbs.js, hangar.js thumbnailDrawer);
  // null if the core is not up. picturesBusy: one is waiting (main.js draws the hangar's frame meanwhile: they are drawn in it)
  picture(job) { return this.loop ? this.loop.picture(job) : Promise.resolve(null); },
  picturesBusy() { return !!this.loop?.picturesBusy(); },
  /* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): warming, while the loading screen should wait (outputs loading or
     warm draws queued); loading(on), the loading phase (a first draw outside it with no warm draw is counted by the core,
     gfx.warmInfo); settle(), a promise: the core up and the current view's warm-up done (at most limitMs; view: once that
     view's layers are made, e.g. the tunnel's) */
  get warming() { const L = this.loop?.layers; if (!L) return false; if (L.warming) return true; for (const l of L.live.values()) if (!l.ready && !l.failed) return true; return false; }, /* (low finish: also while a layer is still being made (its materials fetched, its meshes sent): the loading screen lifted on a loaded machine with the ground's layers not yet made, and the city had no ground for seconds) */
  get warmLine() { const w = this.loop?.gfx.warmInfo(); return w ? `(${w.drawn + w.skipped} of ${w.drawn + w.skipped + w.queued})` : ''; },
  get warmQueued() { return this.loop?.gfx.warmInfo()?.queued ?? 0; },
  loading(on) { this.loop?.gfx.loadPhase(on); },
  async settle(limitMs = 60000, view = null) {
    await this.ready; const t0 = performance.now();
    while (this.loop && !this.dead && (!this.loop.layers.key || (view && this.loop.layers.globals?.view !== view) || this.warming) && performance.now() - t0 < limitMs) await new Promise((r) => requestAnimationFrame(r));
  },
  died(d) {
    if (this.dead) return; this.dead = d;
    write(FAILS_KEY, { n: (failsNow().n || 0) + 1, ver: VERSION }); /* (the launch record: this launch failed) */
    try { this.onDead?.(d); } catch (e) { console.error('render core onDead', e); } },
  /* the core came up and has run well (main.js: 60 s in, or the page leaving): the launches in a row that failed are over */
  alive() { if (this.dead || !this.loop) return; const f = read(FAILS_KEY); if (f.n) write(FAILS_KEY, { n: 0, ver: VERSION }); },
  get errors() { return this.loop ? this.loop.gfx.errors : []; },
  get layers() { return this.loop ? this.loop.layers : null; },
};
// ======== end RENDER CORE HOOK ========
