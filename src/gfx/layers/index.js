// The layers drawn by the render core in New mode (#642; the convention: src/gfx/layers.js, src/gfx/LAYERS.md). Each
// import registers one layer's draw side; a port adds its line here. Loaded by coreLoop.js only (New mode).
import './devGrid.js';
import './sky.js';
import './frameGlobals.js'; // (#642 P1: the frame-wide fog, sun and sky values, the global slots every owned material reads)
import './terrain.js'; // (#642 P1: world.terrain, world.patch, world.detail)
import './tiles.js'; // (#642 P1: world.tiles.group, the streamed terrain tiles)
import './farfield.js'; // (#642 P1: farfield, the far terrain)
import './buildings.js';
