// The layers drawn by the render core in New mode (#642; the convention: src/gfx/layers.js, src/gfx/LAYERS.md). Each
// import registers one layer's draw side; a port adds its line here. Loaded by coreLoop.js only (New mode).
import './devGrid.js';
import './sky.js';
import './water.js'; /* (#642 P5b: water, clouds and weather) */
import './clouds.js';
import './precip.js';
import './falls.js';
