// The page's canvas as the draw side asks after it each frame: its pixels, and how many of them a page pixel is. That
// ratio needs the page's layout (clientWidth), so it is asked for again only when the canvas has another size.
const CV = { c: null, w: 0, h: 0, pr: 1 };
export function canvasOf() { const c = (CV.c ||= globalThis.document?.getElementById('c')); if (c && (c.width !== CV.w || c.height !== CV.h)) { CV.w = c.width; CV.h = c.height; CV.pr = c.clientWidth ? c.width / c.clientWidth : 1; } return c; }
export const pixelRatio = () => { canvasOf(); return CV.pr; };
// what three's draw-time hooks read from the renderer (navLights.js tick, planeMaterials.js tickFx, the HUD's and the water's)
const STUB = { getDrawingBufferSize: (v) => { const c = canvasOf(); return v.set(c?.width || 1, c?.height || 1); }, getPixelRatio: pixelRatio };
export const rendererStub = () => STUB;
