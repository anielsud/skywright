// Which renderer draws the game (#642, workstream G1s): 'classic', three's WebGLRenderer (the game as it has always
// drawn, the default), or 'new', the render core in development (#642: a C++ core on Filament). Settings > Developer >
// Renderer; read once as this module loads, before main.js makes anything (as pool.js reads Background threads), so a
// change applies after a restart.
//
// In New mode no three WebGLRenderer exists for the game (the hangar's thumbnails still make their own: thumbs.js,
// hangar.js thumbnailDrawer). Everything that reaches for the renderer gets nullRenderer.js's stand-in, which draws
// nothing and answers as a renderer with no GPU behind it; what each reach does then is listed in the PR for #642 G1s.
// Each layer's port to the core adds its drawing behind core.frame below.
import * as THREE from 'three';
import { nullRenderer } from './nullRenderer.js';

export const RENDERERS = ['classic', 'new'];
export const rendererOf = (v) => (v === 'new' ? 'new' : 'classic');
export const RENDERER = rendererOf((() => { try { return JSON.parse(localStorage.getItem('skywright.settings') || '{}').renderer; } catch { return undefined; } })());
export const CLASSIC = RENDERER === 'classic';

// The game's renderer: three's (Classic, made exactly as main.js always made it) or the stand-in (New), with the core
// started on the same canvas
export function makeRenderer(canvas, opts) {
  if (CLASSIC) return new THREE.WebGLRenderer({ canvas, ...opts });
  core.init(canvas, opts);
  return nullRenderer(canvas);
}

// ======== RENDER CORE HOOK (New mode only) ========
// init(canvas, opts): once, before the game makes anything (opts: { antialias }, Settings > Smooth edges).
// frame(camera, globals): once per drawn frame, where Classic's renderer.render / post.render is (the hangar, a
//   flight, the wind tunnel); globals: { scene, background (THREE.Color), fog (THREE.Fog or null), view ('hangar',
//   'flight', 'tunnel') }.
// Today a placeholder: its own WebGL2 context on the game's canvas, cleared each frame to the scene's background (the
// sky colour in a flight). The core replaces both bodies (src/gfx/gfx.js); nothing else here changes.
const _c = new THREE.Color();
export const core = {
  gl: null,
  init(canvas, opts = {}) {
    try { this.gl = canvas.getContext('webgl2', { antialias: !!opts.antialias, alpha: false, depth: true, powerPreference: 'high-performance' }); } catch { this.gl = null; }
  },
  frame(camera, globals) {
    // (as three's render does first: the scene's and camera's world matrices brought up to date. The core needs them,
    // and game code reads them after a frame: keep this when the body is replaced)
    const scene = globals?.scene;
    if (scene?.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    if (camera && camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    const gl = this.gl; if (!gl) return;
    const bg = globals?.background?.isColor ? globals.background : globals?.fog?.color ?? null;
    if (bg) _c.copy(bg).convertLinearToSRGB(); else _c.setRGB(0, 0, 0);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(_c.r, _c.g, _c.b, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  },
};
// ======== end RENDER CORE HOOK ========
