// As src/farfield.js was before its running went into C++ (tools/test/farportk.js flies both): only its imports changed.
// Far terrain: one cheap camera-centred mesh that carries the land on from the streamed tiles out to the haze (~120 km),
// so from high up the world fades into the sky instead of ending at a straight edge. It is made by kern/outer.h, of cells aligned
// with the tile grid, coarser further out, coloured per vertex with the ground's own photos. A cell is hidden (collapsed in the vertex
// shader, by a small mask texture) wherever the core map or a streamed tile already draws that ground, so the two never overlap. Only
// for looks: physics never samples it. Here: how far it reaches, its turn in the frame, and the mask as a picture.
import * as THREE from 'three';
import { maskOf } from '../sky/waterWas.js';
import { now, slice } from '../../../../src/stepClock.js';
import { grant, spent } from '../../../../src/frameBudget.js';

export class FarField {
  constructor(world, tiles) {
    this.w = world; this.tiles = tiles; this.T = tiles.size;
    this.maxR = world.qName === 'low' ? 16 : 22; this.R = this.maxR; // radius in tiles
    const M = (this.M = 2 * (this.maxR + 3) + 1); // mask texture size (cells)
    this.maskData = new Uint8Array(M * M); this.mask = new THREE.DataTexture(this.maskData, M, M, THREE.RedFormat, THREE.UnsignedByteType);
    this.mask.magFilter = this.mask.minFilter = THREE.NearestFilter; this.mask.needsUpdate = true;
    // shared with the water, which skips cells that are dry land all over
    const wU = world.waterU;
    this.U = { farMask: wU.farMask, farMaskOrigin: wU.farMaskOrigin, farMaskSize: wU.farMaskSize, farCell: wU.farCell };
    this.U.farMask.value = this.mask; this.U.farMaskSize.value = M; this.U.farCell.value = this.T;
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
    if (r === 1) { const more = slice(grant('far', budget), Math.round(budget * 4)); while (r === 1 && more()) r = K.farSlice(); spent('far'); }
    if (r === 2) this.fresh = true;
    const at = maskOf(K, this.maskData); if (at) { this.mask.needsUpdate = true; this.U.farMaskOrigin.value.set(...at); }
  }
  take() { return { ...this.tiles.K.mesh(), centre: [this.U.farMaskOrigin.value.x + (this.M - 1) / 2, this.U.farMaskOrigin.value.y + (this.M - 1) / 2] }; }
  taken() { this.fresh = false; this.tiles.K.taken(); }
  dispose() { this.w.fogEnd = 1e9; this.mask.dispose(); this.fresh = false; }
}
