// Which renderer draws the game (#642, workstream G1s): 'classic', three's WebGLRenderer (the game as it has always
// drawn), or 'new', the render core (a C++ core on Filament compiled to wasm). Read once as this module loads, before
// main.js makes anything (as pool.js reads Background threads), so a change applies after a restart: a session never
// switches renderer, whatever the quality does meanwhile.
// The rule (rendererChoice.js, tested by tools/test/rendererchoice.js; Settings > Developer > Renderer):
//   Automatic (nothing saved): New when the quality saved is Low, Classic otherwise (Medium and above stay Classic for now).
//     Auto quality is a device rule (Medium on touch screens, High on desktops) and never Low, so the tier is known here
//     with nothing to wait for; a first-ever launch is Classic until Low is chosen. 'new' and 'classic' saved are choices.
//   Safety nets: a core that does not start or dies (no WebGL 2, the wasm not loaded, a trap) makes the rest of that tab's
//     session Classic (main.js restarts the page into it) and counts as a failed launch (skywright.gfxFails); two in a row
//     on one game version and Automatic stays Classic until the version changes (one analytics event, main.js). A context
//     lost and restored restarts the page (main.js). A flight under way is never switched: nothing here runs after load.
// In New mode no three WebGLRenderer exists (the hangar's pictures are the core's too: thumbs.js, hangar.js
// thumbnailDrawer, layers/pictures.js; the hangar job checks none is made). Everything that reaches for the renderer gets nullRenderer.js's stand-in, which draws
// nothing and answers as a renderer with no GPU behind it; what each reach does then is listed in the PR for #642 G1s.
// Each layer's port to the core adds its drawing behind core.frame below.
import * as THREE from 'three';
import { nullRenderer } from './nullRenderer.js';
import { chooseRenderer } from './rendererChoice.js';
import { VERSION } from '../version.js';

export const RENDERERS = ['classic', 'new'];
export { chooseRenderer, explicitOf } from './rendererChoice.js';
/* (storage: the settings record; the core's launch record in localStorage { n: launches in a row in which the core did not
   start or died, ver: the game version they were on }; and in sessionStorage, skip: this tab's session is Classic after a
   core died. Reads and writes never throw) */
const SETTINGS_KEY = 'skywright.settings', FAILS_KEY = 'skywright.gfxFails', SKIP_KEY = 'skywright.gfxSkip';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
const skipped = () => { try { return sessionStorage.getItem(SKIP_KEY) === '1'; } catch { return false; } };
export const failsNow = () => ({ ...read(FAILS_KEY), skip: skipped() });
/* ({ renderer, auto, reason }: what this session runs and why, Settings > Developer. Read once, as this module loads) */
export const CHOICE = chooseRenderer(read(SETTINGS_KEY), failsNow(), VERSION);
export const RENDERER = CHOICE.renderer;
export const CLASSIC = RENDERER === 'classic';
export const setSkip = (on) => { try { if (on) sessionStorage.setItem(SKIP_KEY, '1'); else sessionStorage.removeItem(SKIP_KEY); } catch { /* storage unavailable */ } };

// The game's renderer: three's (Classic, made exactly as main.js always made it) or the stand-in (New), with the core
// started on the same canvas
export function makeRenderer(canvas, opts) {
  if (CLASSIC) return new THREE.WebGLRenderer({ canvas, ...opts });
  core.init(canvas, opts);
  return (core.renderer = nullRenderer(canvas)); // (kept: what the game set on it, e.g. toneMappingExposure, layers/frameGlobals.js)
}

// ======== RENDER CORE HOOK (New mode only) ========
// init(canvas, opts): once, before the game makes anything (opts: { antialias }, Settings > Smooth edges).
// frame(camera, globals): once per drawn frame, where Classic's renderer.render / post.render is (the hangar, a
//   flight, the wind tunnel); globals: { scene, background (THREE.Color), fog (THREE.Fog or null), view ('hangar',
//   'flight', 'tunnel'), flight (main.js's F, in a flight), hangar (main.js's Hangar, in the hangar) }.
// init takes the canvas's one WebGL 2 context at once, with exactly the attributes the core asks for
// (gfx/core/core_web.cpp sg_web_create), so main.js's synchronous reads (the GPU's name, the MSAA granted) have it.
// Then it loads the core (coreLoop.js -> gfx.js -> vendor/gfx/skygfx.wasm) by dynamic import: Classic never fetches
// them. The core's context is that same one (a canvas has one webgl2 context: Emscripten's getContext returns it),
// and nothing here touches its GL state (Filament tracks that state itself). Until the core is up (it loads
// while the game boots) frames draw nothing. Each layer's draw side plugs in through layers.js (src/gfx/LAYERS.md).
// Measurement: stats is the core's SgStats for the last frame (draws, triangles, cpuMs: flight_perf's calls_p50,
// tris_k_p50). HOOK (T1, pacing and GPU time): gpuMs and fence stay null until the core reports GPU time and frame
// fences (gfx/INTERFACE.md section 7, SPEC); main.js's Diag and Pacer read them from here then.
// A dead core (gfx.js: a WebAssembly trap or a failed Filament precondition throws out of a call): from that call on
// nothing is sent to it again and frames draw nothing new; dead holds gfx.js's report ({ message, records, tag, ... })
// and onDead(report) is called once (main.js: Classic from the next start, the player told, the page restarted).
export const CORE_CONTEXT = (antialias) => ({ alpha: false, antialias: !!antialias, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
export const core = {
  gl: null, renderer: null, loop: null, ready: null, failed: null, stats: null, gpuMs: null, fence: null, dead: null, onDead: null, contextRestored: false, onContextRestored: null,
  init(canvas, opts = {}) {
    try { this.gl = canvas.getContext('webgl2', CORE_CONTEXT(opts.antialias)); } catch { this.gl = null; }
    /* (a core that never started, #642 readiness: no context, the module or the wasm not loaded, sg_web_create refused.
       Every frame would draw nothing, the hangar and every flight a blank canvas: a dead core, so main.js's onDead takes
       the player to Classic as for a core that died in play) */
    const noStart = (why) => { this.failed = why; console.error('render core: ' + why); this.died({ message: 'did not start: ' + why, frame: null, sends: 0, records: [], tag: '', at: Date.now() }); return null; };
    if (!this.gl) { this.ready = Promise.resolve(noStart('no WebGL 2 context')); return; }
    this.ready = import('./coreLoop.js').then((m) => m.startCore(canvas, { antialias: !!opts.antialias, onDead: (d) => this.died(d) })).then((loop) => (this.loop = loop))
      .catch((e) => noStart(String(e?.message || e)));
    /* (#642 readiness: a restored context. The core cannot draw again on it (gfx/INTERFACE.md "Context loss"): Filament's
       GL objects died with the old context. Lost and not restored, the page shows the browser's blank canvas until the
       restore, as Classic does; restored, the core stays frozen, so onContextRestored (main.js) starts the game again) */
    canvas.addEventListener('webglcontextrestored', () => { if (!this.dead) { this.contextRestored = true; try { this.onContextRestored?.(); } catch (e) { console.error('render core onContextRestored', e); } } }, false);
  },
  frame(camera, globals) {
    // (as three's render does first: the scene's and camera's world matrices brought up to date. The core needs them,
    // and game code reads them after a frame: keep this)
    const scene = globals?.scene;
    if (scene?.matrixWorldAutoUpdate) scene.updateMatrixWorld();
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
  loading(on) { this.loop?.gfx.loadPhase(on); },
  async settle(limitMs = 60000, view = null) {
    await this.ready; const t0 = performance.now();
    while (this.loop && !this.dead && (!this.loop.layers.key || (view && this.loop.layers.globals?.view !== view) || this.warming) && performance.now() - t0 < limitMs) await new Promise((r) => requestAnimationFrame(r));
  },
  died(d) {
    if (this.dead) return; this.dead = d;
    /* (the launch record: this launch failed; FAIL_LIMIT in a row on one version turns Automatic off, rendererChoice.js; the tab's
       session is Classic from now on, so the restart that follows does not try New again) */
    const f = read(FAILS_KEY); write(FAILS_KEY, { n: (f.ver === VERSION ? f.n || 0 : 0) + 1, ver: VERSION }); setSkip(true);
    try { this.onDead?.(d); } catch (e) { console.error('render core onDead', e); } },
  /* the core came up and has run well (main.js: 60 s in, or the page leaving): the launches in a row that failed are over */
  alive() { if (this.dead || !this.loop) return; const f = read(FAILS_KEY); if (f.n) write(FAILS_KEY, { n: 0, ver: VERSION }); },
  get errors() { return this.loop ? this.loop.gfx.errors : []; },
  get layers() { return this.loop ? this.loop.layers : null; },
};
// ======== end RENDER CORE HOOK ========
