// The renderer in New mode (#642 G1s, gfx/mode.js): a stand-in for three's WebGLRenderer that draws nothing. Every
// module that holds "the renderer" (the World, the hangar, the sky, flora, post-processing, the program pool...) gets
// this instead and goes its no-GPU way: compiles compile nothing (an empty set), draws draw nothing, render targets
// are never allocated, reads back fail (as an unsupported read does: sky.js keeps its estimate), and the counts
// (info) stay at zero. Its size and pixel ratio are kept as three keeps them, on the same canvas, so layout, input,
// telemetry and the core (which draws on that canvas) see the sizes Classic would.
//
// getContext() is NULL_GL: a context that has nothing, so the modules that use raw GL take their "not available" way
// (no fences: pacer.js, diag.js, sky.js readGround; not a WebGL2RenderingContext: programPool.js). It accepts buffer
// calls only, as no-ops (realCity.js's skyline uploads its blocks into GLBufferAttributes), with WebGL's constants.
//
// A property this doesn't know is answered with a no-op function and noted (MISSES, window.__sky.gfxMisses): a reach
// the inventory missed shows there instead of as a crash.
import * as THREE from 'three';

export const MISSES = new Map();
const noop = () => {};
const miss = (path) => { MISSES.set(path, (MISSES.get(path) || 0) + 1); return noop; };
// an object whose unknown properties are no-op functions, noted
const known = (path, o) => new Proxy(o, { get: (t, k) => (k in t || typeof k === 'symbol' || k === 'then' || k === 'toJSON' ? t[k] : miss(path + '.' + String(k))) });

export const NULL_GL = (() => {
  const gl = { isNullGL: true, createBuffer: () => ({}), bindBuffer: noop, bufferData: noop, bufferSubData: noop, deleteBuffer: noop };
  const C = typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext : null;
  if (C) for (const k of Object.keys(C)) if (/^[A-Z0-9_]+$/.test(k)) gl[k] = C[k];
  return gl;
})();

export function nullRenderer(canvas) {
  let pr = 1, w = canvas.width || 300, h = canvas.height || 150, target = null, scissorTest = false;
  const viewport = new THREE.Vector4(0, 0, w, h), scissor = new THREE.Vector4(0, 0, w, h), clear = new THREE.Color(0x000000);
  let clearAlpha = 1;
  const props = new WeakMap();
  const info = {
    autoReset: true, memory: { geometries: 0, textures: 0 }, render: { frame: 0, calls: 0, triangles: 0, points: 0, lines: 0 }, programs: [],
    reset() { this.render.calls = 0; this.render.triangles = 0; this.render.points = 0; this.render.lines = 0; },
  };
  const r = {
    isNullRenderer: true, domElement: canvas, debug: { checkShaderErrors: false, onShaderError: null },
    autoClear: true, autoClearColor: true, autoClearDepth: true, autoClearStencil: true, sortObjects: true,
    clippingPlanes: [], localClippingEnabled: false, toneMapping: THREE.NoToneMapping, toneMappingExposure: 1,
    outputColorSpace: THREE.SRGBColorSpace, coordinateSystem: THREE.WebGLCoordinateSystem, info,
    capabilities: known('capabilities', { isWebGL2: true, precision: 'highp', logarithmicDepthBuffer: false, reverseDepthBuffer: false, maxTextures: 16, maxVertexTextures: 16,
      maxTextureSize: 4096, maxCubemapSize: 4096, maxAttributes: 16, maxVertexUniforms: 1024, maxVaryings: 15, maxFragmentUniforms: 1024, vertexTextures: true, maxSamples: 4,
      getMaxAnisotropy: () => 1, getMaxPrecision: () => 'highp', textureFormatReadable: () => false, textureTypeReadable: () => false }),
    extensions: known('extensions', { has: () => false, get: () => null, init: noop }),
    properties: known('properties', { get: (o) => { let p = props.get(o); if (!p) props.set(o, (p = {})); return p; }, remove: (o) => props.delete(o), update: noop, dispose: noop }),
    renderLists: known('renderLists', { get: () => ({ opaque: [], transmissive: [], transparent: [], init: noop, finish: noop, sort: noop }), dispose: noop }),
    shadowMap: known('shadowMap', { enabled: false, autoUpdate: true, needsUpdate: false, type: THREE.PCFShadowMap, render: noop, occWrapped: false, floraSwap: false }), // (occlusion.js's and flora.js's marks, read before each wraps render)
    state: known('state', { bindTexture: noop, unbindTexture: noop, activeTexture: noop, reset: noop, buffers: { color: { setClear: noop, setMask: noop }, depth: { setTest: noop, setMask: noop, setClear: noop }, stencil: { setTest: noop, setMask: noop, setClear: noop } } }),
    xr: known('xr', { enabled: false, isPresenting: false, cameraAutoUpdate: true, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, getSession: () => null, setAnimationLoop: noop, dispose: noop, updateCamera: noop }),
    getContext: () => NULL_GL, getContextAttributes: () => ({ alpha: false, antialias: false, depth: true, stencil: false }),
    forceContextLoss: noop, forceContextRestore: noop, dispose: noop, resetState: noop,
    getPixelRatio: () => pr,
    setPixelRatio(v) { if (v === undefined) return; pr = v; this.setSize(w, h, false); },
    getSize: (v) => v.set(w, h),
    setSize(width, height, updateStyle = true) { w = width; h = height; canvas.width = Math.floor(width * pr); canvas.height = Math.floor(height * pr); if (updateStyle !== false) { canvas.style.width = width + 'px'; canvas.style.height = height + 'px'; } this.setViewport(0, 0, width, height); },
    getDrawingBufferSize: (v) => v.set(w * pr, h * pr).floor(),
    setDrawingBufferSize(width, height, ratio) { w = width; h = height; pr = ratio; canvas.width = Math.floor(width * ratio); canvas.height = Math.floor(height * ratio); this.setViewport(0, 0, width, height); },
    getCurrentViewport: (v) => v.copy(viewport).multiplyScalar(pr).floor(),
    getViewport: (v) => v.copy(viewport),
    setViewport: (x, y, vw, vh) => { if (x.isVector4) viewport.copy(x); else viewport.set(x, y, vw, vh); },
    getScissor: (v) => v.copy(scissor),
    setScissor: (x, y, sw, sh) => { if (x.isVector4) scissor.copy(x); else scissor.set(x, y, sw, sh); },
    getScissorTest: () => scissorTest, setScissorTest: (b) => { scissorTest = b; },
    setOpaqueSort: noop, setTransparentSort: noop,
    getClearColor: (v) => v.copy(clear), setClearColor: (c, a = 1) => { clear.set(c); clearAlpha = a; },
    getClearAlpha: () => clearAlpha, setClearAlpha: (a) => { clearAlpha = a; },
    clear: noop, clearColor: noop, clearDepth: noop, clearStencil: noop,
    setAnimationLoop: (fn) => { /* (main.js drives its own requestAnimationFrame) */ if (fn) miss('setAnimationLoop'); },
    // nothing drawn: Classic's render also brings the scene's and camera's world matrices up to date, which gfx/mode.js core.frame does for the frame's own
    render: noop, renderBufferDirect: noop, renderBufferImmediate: noop,
    compile: () => new Set(), compileAsync: (scene) => Promise.resolve(scene),
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    getRenderTarget: () => target, setRenderTarget: (t) => { target = t ?? null; },
    setRenderTargetTextures: noop, setRenderTargetFramebuffer: noop, initRenderTarget: noop, initTexture: noop,
    // (no pixels to read: as a read three can't do, sky.js's readBack keeps its estimate)
    readRenderTargetPixels: () => { throw new Error('no renderer (New mode)'); },
    readRenderTargetPixelsAsync: () => Promise.reject(new Error('no renderer (New mode)')),
    copyFramebufferToTexture: noop, copyTextureToTexture: noop, copyTextureToTexture3D: noop,
  };
  return known('renderer', r);
}
