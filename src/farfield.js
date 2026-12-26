// Far terrain: one cheap camera-centred mesh that carries the land on from the streamed tiles out to the haze (~120 km),
// so from high up the world fades into the sky instead of ending at a straight edge. It is made by kern/outer.h, of cells aligned
// with the tile grid, coarser further out, coloured per vertex with the ground's own photos. A cell is hidden (collapsed in the vertex
// shader, by a small mask texture) wherever the core map or a streamed tile already draws that ground, so the two never overlap. Only
// for looks: physics never samples it. Here: how far it reaches, and its turn in the frame. The mask goes from there to where it is drawn (kern/farWater.h).
import { now } from './stepClock.js';
import { grant, spent } from './frameBudget.js';

export class FarField {
  constructor(world, tiles) {
    this.w = world; this.tiles = tiles; this.T = tiles.size;
    this.maxR = world.qName === 'low' ? 16 : 22; this.R = this.maxR; // radius in tiles
    this.M = 2 * (this.maxR + 3) + 1; this.at = [0, 0]; // (the mask of the cells: how many a side, its corner's)
    this.fresh = false; this.applyRadius(); // (fresh: a mesh its layer hasn't taken, src/gfx/layers/farfield.js)
  }
  // Auto quality: a smaller far field when the tablet is struggling (the cells there are stay)
  setPerfLevel(level) {
    const R = level >= 2 ? Math.min(this.maxR, 15) : this.maxR;
    if (R !== this.R) { this.R = R; this.applyRadius(); }
  }
  applyRadius() { this.w.fogEnd = this.fadeEnd(); }
  fadeEnd() { return (this.R - 1) * this.T; } // everything is fully hazed by here, inside the far field's ragged rim
  viewDist() { return (this.R + 1.5) * this.T; } // camera far plane
  // (the frame's share of streaming, frameBudget.js; budget: its old fixed one, under the test stepper: 4 slices a ms)
  update(cam, budget) {
    const K = this.tiles.k; K.reach(this.R); let r = K.far(cam.x, cam.z, now());
    if (r === 1) { K.budget(grant('far', budget), Math.round(budget * 4)); r = K.farRun(); spent('far'); }
    if (r === 2) this.fresh = true;
    this.at = K.mask() || this.at;
  }
  take() { return { ...this.tiles.K.mesh(), centre: this.at.map((a) => a + (this.M - 1) / 2) }; }
  taken() { this.fresh = false; this.tiles.K.taken(); }
  dispose() { this.w.fogEnd = 1e9; this.fresh = false; }
}
