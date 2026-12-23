// The order the ground and the water are drawn in (gfx/layers.js ORDER): both after what stands on them, so the depth test
// skips the ground and water hidden behind buildings, trees and the plane (#480: drawn first, every pixel a building then
// covered was shaded twice, 0.60-0.66 fragments a screen pixel low over Manhattan where 0.03-0.16 stay visible). The water
// just before the ground, so the ground under it is skipped too.
export const LATE = 0.5; // (between 0, the opaque world, and 1: things given an order of their own keep it)
export const WATER_ORDER = 0.4;
