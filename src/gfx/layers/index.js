// The layers drawn by the render core in New mode (#642; the convention: src/gfx/layers.js, src/gfx/LAYERS.md). Each
// import registers one layer's draw side; a port adds its line here. Loaded by coreLoop.js only (New mode).
// One line per module, in alphabetical order, so parallel ports each add a line and do not collide. Layers update in
// this order; none depends on another's update in the same frame (frameGlobals reads World state set before
// core.frame; the sky's colours land asynchronously). A layer that ever must run after another says so here.
import './buildings.js'; // (#642 P2: world.towns.city, the city's buildings at Low)
import './devGrid.js'; // (dev.grid, the demonstration layer)
import './farfield.js'; // (#642 P1: farfield, the far terrain)
import './frameGlobals.js'; // (#642 P1: frame.globals, the frame-wide fog, sun and sky values: the global slots every owned material reads)
import './sky.js'; // (#642 P5a: world.sky, the sky table and the Low dome)
import './terrain.js'; // (#642 P1: world.terrain, world.patch, world.detail)
import './tiles.js'; // (#642 P1: world.tiles.group, the streamed terrain tiles)
